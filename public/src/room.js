import { teamSize, seats, validSeat, SIZES, MAX_PLAYERS } from './squads.js';
import { modeId } from './rules.js';
import { Traffic,envelope,allowed } from './wire.js';
export { playerFor } from './squads.js';

const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const prefix = 'soda-pier-v12-';
const HEARTBEAT = 2800;
const codeOf = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), n => alphabet[n % 32]).join('');
let localCheck, peerScript;

function localServer() {
  if (!localCheck) {
    localCheck = location.hostname.endsWith('.github.io') ? Promise.resolve(false)
      : fetch(location.href, {method:'HEAD'}).then(r => r.headers.get('X-Soda-LAN') === '1').catch(()=>false);
  }
  return localCheck;
}

export function loadPeer() {
  if (window.Peer) return Promise.resolve();
  if (!peerScript) {
    peerScript = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = new URL('../vendor/peerjs.min.js', import.meta.url);
      script.onload = resolve;
      script.onerror = () => { peerScript=null; reject(new Error('通信ライブラリを読み込めませんでした。')); };
      document.head.appendChild(script);
    });
  }
  return peerScript;
}

async function lanRequest(data) {
  let result;
  try {
    const response = await fetch('/room',{method:'POST', headers:{'Content-Type':'application/json'},
      body:JSON.stringify(data), signal:AbortSignal.timeout(10000)});
    result = await response.json();
    if (!response.ok && !result.error) result.error = 'ルームを開けませんでした。';
  } catch {
    throw new Error('対戦サーバーに接続できませんでした。');
  }
  if (result.error) throw new Error(result.error);
  return result;
}

// The transport assigns seats. Guests cannot choose which player their input controls.
async function lanConnect(room) {
  const info=await lanRequest({action:room.quick?'match':room.host?'open':'join',code:room.code,teamSize:room.size,mode:room.mode,random:room.random});
  room.code=info.code;
  room.seat=info.seat;
  room.host=room.seat===0;
  room.size=teamSize(info.teamSize);
  room.mode=modeId(info.mode);
  room.lanHost=info.lanHost||'';
  // Keep the session capability out of request URLs, browser history and
  // routine access logs. SSE framing is retained over a streaming fetch.
  const stop=new AbortController();
  async function listen(){
    const response=await fetch('/room',{cache:'no-store',signal:stop.signal,
      headers:{Accept:'text/event-stream',Authorization:'Bearer '+info.token}});
    if(response.status!==200||!response.body)throw new Error('stream');
    const reader=response.body.getReader(),decoder=new TextDecoder();
    let data='';
    while(!room.closed){
      const {done,value}=await reader.read();
      if(done)break;
      data+=decoder.decode(value,{stream:true});
      let end;
      while((end=data.indexOf('\n\n'))!==-1){
        const line=data.slice(0,end);
        data=data.slice(end+2);
        if(!line.startsWith('data: '))continue;
        const {action,from,packet}=JSON.parse(line.slice(6));
        if(action==='joined')room.arrive(from);
        else if(action==='left')room.drop(from);
        else room.accept(packet,from);
        if(room.closed)return;
      }
      if(data.length>51000)throw new Error('oversize');
    }
    if(!room.closed)throw new Error('closed');
  }
  let retries=0;
  async function receive(){
    try{await listen();}
    catch{
      if(room.closed)return;
      if(++retries>3)room.fail('ルームへの接続が切れました。');
      else setTimeout(()=>{if(!room.closed)void receive();},700*retries);
    }
  }
  let sending=false;
  const queue=[];
  async function flush() {
    if(sending)return;
    sending=true;
    try {
      while(queue.length && !room.closed)await lanRequest({key:info.token,...queue.shift()});
    }catch(e){room.fail(e.message);}
    finally{sending=false;}
  }
  room.write=(packet,to)=>{
    if(['frame','input'].includes(packet.type)) {
      const index=queue.findIndex(item=>item.to===to&&item.packet.type===packet.type);
      if(index!==-1) {
        const old=queue.splice(index,1)[0].packet;
        if(old.map&&!packet.map){packet.map=old.map;packet.mv=old.mv;packet.base=old.base;}
        if(old.fx?.length)packet.fx=old.fx.concat(packet.fx||[]).slice(-64);
      }
    }
    if(queue.length>280){room.fail('送信が追いつかないため接続を終了しました。');return;}
    queue.push({packet,to});
    void flush();
  };
  room.shutdown=()=>{
    stop.abort();
    const body=new Blob([JSON.stringify({action:'leave',key:info.token})],{type:'application/json'});
    if (!navigator.sendBeacon('/room',body))void fetch('/room',{method:'POST',body,keepalive:true}).catch(()=>{});
  };
  void receive();
}

function errorText(e) {
  if (e?.type === 'peer-unavailable') return 'ルームが見つかりません。コードと、ホストの入室状況を確認してください。';
  if (e?.type === 'unavailable-id') return 'コードが重なりました。もう一度作成してください。';
  if (e?.type === 'webrtc') return '相手と接続できませんでした。別の回線でお試しください。';
  return '接続サービスに届きませんでした。ネットワークを確認してください。';
}
async function webConnect(room,signal) {
  await loadPeer();
  if(!window.RTCPeerConnection)throw new Error('オンライン対戦にはWebRTC対応のブラウザーが必要です。');
  await new Promise((resolve,reject)=>{
    const options={secure:true,debug:0};
    const address=prefix+(room.quick?'pool-'+(room.random?'shuffle':room.mode)+'-'+room.size+'-'+room.pool:room.code);
    const peer=room.host?new window.Peer(address,options):new window.Peer(options);
    room.rtc=peer.options?.config;
    const links=new Map();
    const available=seats(room.capacity).slice(1);
    let opened=false;
    const timeout=setTimeout(()=>fail('接続がタイムアウトしました。もう一度お試しください。'),19000);
    const cancel=()=>fail('マッチングを中止しました。','cancel');
    signal?.addEventListener('abort',cancel,{once:true});
    function fail(message,reason){
      if(room.closed)return;
      if(opened){room.fail(message);return;}
      clearTimeout(timeout);
      room.closed=true;
      peer.destroy();
      signal?.removeEventListener('abort',cancel);
      reject(Object.assign(new Error(message),{reason}));
    }
    function ready(){
      clearTimeout(timeout);
      opened=true;
      signal?.removeEventListener('abort',cancel);
      resolve();
    }
    function rejectGuest(link,reason) {
      const refuse=()=>{
        try{link.send({type:'reject',reason});}catch{}
        setTimeout(()=>link.close(),620);
      };
      if(link.open)refuse();
      else link.on('open',refuse);
      link.on('error',()=>{});
    }
    function attach(link) {
      if(room.closed||link.serialization&&link.serialization!=='json'){link.close();return;}
      const seat=room.host?available.find(i=>!links.has(i)):0;
      if(seat===undefined||room.locked){rejectGuest(link,room.locked?'playing':'full');return;}
      links.set(seat,link);
      const wait=setTimeout(()=>{if(!link.open){lost();link.close();}},14500);
      function lost(){
        clearTimeout(wait);
        if(links.get(seat)!==link)return;
        links.delete(seat);
        if(room.closed)return;
        if(room.host)room.drop(seat);
        else if(room.quick&&!opened)fail('相手の待機が終了しました。','peer-unavailable');
        else fail('ホストがルームを退出しました。');
      }
      link.on('close',lost);
      link.on('error',e=>{if(room.host)lost();else fail(errorText(e));});
      link.on('data',packet=>{
        if(room.closed||links.get(seat)!==link)return;
        if(!room.host&&!opened) {
          if(packet?.type==='reject'){
            fail(packet.reason==='playing'?'対戦中です。次の試合までお待ちください。':'このルームは満員です。','busy');return;
          }
          if(packet?.type!=='hello'||!SIZES.includes(packet.size)||!packet.seat||!validSeat(packet.seat,packet.size*2))return;
          if(room.quick&&(packet.size!==room.size||Boolean(packet.random)!==room.random||
              packet.mode!==modeId(packet.mode)||!room.random&&packet.mode!==room.mode)){fail('ルールが一致しません。','busy');return;}
          room.size=packet.size;
          room.mode=modeId(packet.mode);
          room.seat=packet.seat;
          ready();
        }
        room.accept(packet,seat);
      });
      link.on('open',()=>{
        clearTimeout(wait);
        if(!room.host||links.get(seat)!==link)return;
        if(room.locked){links.delete(seat);rejectGuest(link,'playing');return;}
        link.send({type:'hello',seat,size:room.size,mode:room.mode,random:room.random});
        room.arrive(seat);
      });
    }
    room.write=(packet,to)=>{
      for(const [seat,channel] of links) {
        if(!channel.open||to!==undefined&&to!==seat)continue;
        if(channel.dataChannel?.bufferedAmount>105000&&['input','frame'].includes(packet.type))continue;
        try{channel.send(packet);}catch{channel.close();}
      }
    };
    // Releasing the signalling ID leaves established RTC links intact.
    room.releasePool=()=>{if(room.quick&&room.host&&!peer.disconnected)peer.disconnect();};
    room.disconnect=seat=>links.get(seat)?.close();
    room.shutdown=()=>{
      clearTimeout(timeout);
      room.write({type:'bye'});
      setTimeout(()=>peer.destroy(),160);
    };
    peer.on('error',e=>{
      if(room.host&&opened&&['peer-unavailable','webrtc','negotiation-failed'].includes(e.type))return;
      if(links.size&&opened&&peer.disconnected)return;
      fail(errorText(e),e.type);
    });
    peer.on('connection',link=>{if(room.host)attach(link);else link.close();});
    peer.on('open',()=>{
      if(opened)return;
      if(room.host)ready();
      else attach(peer.connect(address,{reliable:true,serialization:'json'}));
    });
    peer.on('disconnected',()=>{
      if(room.closed||room.quick&&room.locked)return;
      if(!room.joined)fail('ルームの接続が切れました。');
      else if(room.host)setTimeout(()=>{if(!room.closed&&peer.disconnected&&!peer.destroyed)peer.reconnect();},3000);
    });
    if(signal?.aborted)cancel();
  });
}

export async function openRoom(code='',size=2,pool=-1,signal,mode=0,random=false) {
  const host=!code;
  if(!host&&!/^[A-HJ-NP-Z2-9]{6}$/.test(code))throw new Error('英数字6文字のルームコードを入力してください。');
  const pending=[],seen=new Map(),limits=new Map();
  let listener,interval;
  function publish(packet,from){
    if(listener)listener(packet,from);
    else if(pending.length<24)pending.push([packet,from]);
  }
  function onPageHide(){room.close();}
  const room={
    host,quick:pool>=0,random:pool>=0&&random===true,pool,size:pool>=0&&random===true?MAX_PLAYERS/2:teamSize(size),mode:modeId(mode),code:code||codeOf(),closed:false,locked:false,seat:0,members:[0],
    get capacity(){return 2*this.size;},
    get joined(){return !this.host||this.members.length>1;},
    connect(fn){
      listener=fn;
      for(const [packet,from] of pending.splice(0))listener(packet,from);
    },
    arrive(seat) {
      if(!this.host||this.closed||!seat||!validSeat(seat,this.capacity)||seen.has(seat))return;
      if(this.locked){this.write({type:'bye'},seat);return;}
      seen.set(seat,Date.now());
      this.members.push(seat);
      publish({type:'joined'},seat);
    },
    drop(seat){
      if(this.closed)return;
      if(!this.host){this.fail('ホストがルームを退出しました。');return;}
      if(!seen.delete(seat))return;
      limits.delete(seat);
      this.members=this.members.filter(i=>i!==seat);
      this.disconnect?.(seat);
      publish({type:'left'},seat);
    },
    accept(packet,from) {
      if(this.closed||!seen.has(from))return;
      if(!limits.has(from))limits.set(from,new Traffic());
      if(!allowed(this,packet,from,limits.get(from),performance.now()))return;
      seen.set(from,Date.now());
      if(packet.type==='ping')return;
      if(packet.type==='bye'){this.drop(from);return;}
      if(packet.type==='voice'){
        this.voice?.relay(packet,from);
        return;
      }
      if(!this.host&&['roster','start','again'].includes(packet.type)){
        this.members=packet.members.slice();
        this.locked=packet.type==='start';
        if(this.locked)this.round=packet.round;
      }
      publish(packet,from);
    },
    send(packet,to){
      if(this.closed||!this.joined&&packet.type!=='again')return;
      if(!this.host&&['start','again','roster','frame','final','drop'].includes(packet.type))return;
      this.write(envelope(this,packet),to);
      if(this.host&&packet.type==='start')this.releasePool?.();
    },
    fail(reason) {
      if(this.closed)return;
      this.close();
      publish({type:'error',reason},0);
    },
    close() {
      if(this.closed)return;
      this.voice?.close();
      this.closed=true;
      clearInterval(interval);
      window.removeEventListener('pagehide',onPageHide);
      this.shutdown?.();
    }
  };
  if(await localServer()){
    await lanConnect(room);
    if(!room.host)seen.set(0,Date.now());
  }else{
    if(!host)seen.set(0,Date.now());
    try{await webConnect(room,signal);}
    catch(e){
      if(!room.quick||e.reason!=='unavailable-id'||signal?.aborted)throw e;
      // The occupied public rendezvous belongs to the first player waiting.
      room.closed=false;room.host=false;
      seen.set(0,Date.now());
      await webConnect(room,signal);
    }
  }
  if(signal?.aborted){room.close();throw new Error('マッチングを中止しました。');}
  interval=setInterval(()=>{
    for(const [seat,time] of seen) {
      if(Date.now()-time>27000)room.drop(seat);
      else room.send({type:'ping'},seat);
    }
  },HEARTBEAT);
  window.addEventListener('pagehide',onPageHide);
  return room;
}

export async function findMatch(size,signal,mode=0,random=false){
  // Public and private rooms never share an address. Skip a busy pool if
  // it filled up between the ID claim and our handshake.
  for(const pool of [0,0,1,2,3,4,5]){
    if(signal?.aborted)break;
    try{return await openRoom('',size,pool,signal,mode,random);}
    catch(e){
      if(signal?.aborted||!['busy','peer-unavailable'].includes(e.reason))throw e;
    }
  }
  throw new Error('マッチングが混み合っています。もう一度お試しください。');
}
