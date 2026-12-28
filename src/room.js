import { teamSize, seats, validSeat, SIZES, MAX_PLAYERS } from './squads.js';
import { modeId } from './rules.js';
import { Traffic,envelope,allowed } from './wire.js';
import { openChannel } from './gateway.js';
export { playerFor } from './squads.js';

const HEARTBEAT = 2800;
let localCheck;

function localServer() {
  if (!localCheck) {
    localCheck = location.hostname.endsWith('.github.io') ? Promise.resolve(false)
      : fetch(location.href, {method:'HEAD'}).then(r=>({
          http:r.headers.get('X-Soda-LAN')==='1'&&r.headers.get('X-Soda-Relay')!=='1',
          host:r.headers.get('X-Soda-Link')||''
        })).catch(()=>false);
  }
  return localCheck;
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
        else if(action==='left')room.drop(from,true);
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

// Links on the same simulation tick share their position, projectile and
// score arrays. Only merge paint deltas and events that are identical too.
// The relay restores the input acknowledgement for each individual seat.
function sameFrame(a,b){
  return a.type===b.type&&a.round===b.round&&a.time===b.time&&a.seq===b.seq&&
    a.p===b.p&&a.b===b.b&&a.g===b.g&&a.map===b.map&&a.base===b.base&&a.mv===b.mv&&
    (a.fx===b.fx||a.fx?.length===b.fx?.length&&a.fx?.every((row,i)=>
       row.length===b.fx[i].length&&row.every((value,j)=>value===b.fx[i][j])));
}
export function relayWriter(channel){
  let groups=[];
  const pending=new Set();
  function flush(){
    const batch=groups;
    groups=[];pending.clear();
    for(const {packet,targets} of batch){
      if(targets.length===1)channel.send({action:'data',packet,to:targets[0][0]});
      else channel.send({action:'world',packet,targets});
    }
  }
  return (packet,to)=>{
    // Discard stale updates first. Always deliver match results and control messages.
    if(channel.buffered>160000&&(['frame','input'].includes(packet.type)||packet.op==='clip'))return;
    if(packet.type!=='frame'&&packet.type!=='final'){
      if(groups.length)flush();
      channel.send({action:'data',packet,to});return;
    }
    if(pending.has(to))flush();
    if(!groups.length)queueMicrotask(flush);
    pending.add(to);
    const group=groups.find(item=>sameFrame(item.packet,packet));
    const pair=[to,packet.ack];
    if(group)group.targets.push(pair);
    else groups.push({packet,targets:[pair]});
  };
}

async function webConnect(room,signal){
  const request={action:room.quick?'match':room.host?'open':'join',code:room.code,
    teamSize:room.size,mode:room.mode,random:room.random};
  const {channel,info}=await openChannel(request,signal,packet=>{
    if(room.closed)return;
    const {action,from}=packet;
    if(!validSeat(from,room.capacity))return;
    if(action==='joined')room.arrive(from);
    else if(action==='left')room.drop(from,true);
    else if(action==='data')room.accept(packet.packet,from);
  },reason=>room.fail(reason));
  if(!SIZES.includes(info.teamSize)||!validSeat(info.seat,info.teamSize*2)||
      info.mode!==modeId(info.mode)||!/^([A-HJ-NP-Z2-9]{6})$/.test(info.code)||
      (!room.quick&&(room.host!==(info.seat===0)||!room.host&&info.code!==room.code))||
      (room.quick&&(info.teamSize!==room.size||!room.random&&info.mode!==room.mode))){
    channel.close();throw new Error('中継サーバーの応答を確認できませんでした。');
  }
  room.host=info.seat===0;
  room.code=info.code;
  room.seat=info.seat;
  room.size=info.teamSize;
  room.mode=info.mode;
  room.relayed=true;
  room.write=relayWriter(channel);
  room.audio=clips=>{
    if(room.closed||channel.buffered>160000||!clips.length)return;
    if(clips.length===1)room.send(clips[0],clips[0].to);
    else channel.send({action:'audio',clips:clips.map(p=>envelope(room,p))});
  };
  room.disconnect=seat=>channel.send({action:'drop',seat});
  room.shutdown=()=>channel.close();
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
    host,quick:pool>=0,random:pool>=0&&random===true,pool,size:pool>=0&&random===true?MAX_PLAYERS/2:teamSize(size),mode:modeId(mode),code,closed:false,locked:false,seat:0,members:[0],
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
    drop(seat,departed=false){
      if(this.closed)return;
      if(!this.host){this.fail('ホストがルームを退出しました。');return;}
      if(!seen.delete(seat))return;
      limits.delete(seat);
      this.members=this.members.filter(i=>i!==seat);
      if(!departed)this.disconnect?.(seat);
      publish({type:'left'},seat);
    },
    accept(packet,from) {
      if(this.closed)return;
      if(this.relayed&&packet?.type==='voice'){
        // The relay authenticates the sending socket. Voice data does not
        // have to pass through a third player's browser.
        if(!this.locked||packet.round!==this.round||packet.to!==this.seat||
           from===this.seat||!this.members.includes(from))return;
        if(!limits.has(from))limits.set(from,new Traffic());
        if(!limits.get(from).allow('voice',performance.now()))return;
        this.voice?.relay({...packet,from},from);return;
      }
      if(!seen.has(from))return;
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
  const local=await localServer();
  if(local?.http)await lanConnect(room);
  else {
    await webConnect(room,signal);
    if(local?.host)room.lanHost=local.host;
  }
  if(!room.host)seen.set(0,Date.now());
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
  return openRoom('',size,0,signal,mode,random);
}
