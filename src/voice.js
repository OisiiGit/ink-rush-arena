// Voice is opt-in for the current match. Only the SDP and ICE handshake goes
// through the game host. Each audio track travels directly to the other listener.
export const VOICE_MODES = ['off','listen','hold','open'];
const stop=stream=>stream?.getTracks().forEach(track=>track.stop());
const live=mode=>mode==='hold'||mode==='open';

export function permitted(list,quick,from,to){
  const a=list.indexOf(from),b=list.indexOf(to);
  return a!==-1&&b!==-1&&a!==b&&(!quick||a%2===b%2);
}

function validSignal(p){
  if(!p||!Number.isSafeInteger(p.sid)||p.sid<0||p.sid>0xffffffff||!Number.isInteger(p.to))return false;
  if(p.op!=='hello'&&p.op!=='bye'&&(!Number.isSafeInteger(p.reply)||p.reply<0||p.reply>0xffffffff))return false;
  if(['hello','ready','bye'].includes(p.op))return true;
  if(p.op==='offer'||p.op==='answer'){
    return typeof p.sdp==='string'&&p.sdp.length<14000&&
      (p.sdp.match(/^m=/gm)||[]).length===1&&/^m=audio /m.test(p.sdp);
  }
  if(p.op==='ice')return typeof p.ice?.candidate==='string'&&p.ice.candidate.length<1600&&
    Number.isInteger(p.ice.sdpMLineIndex)&&p.ice.sdpMLineIndex===0&&
    (p.ice.sdpMid==null||typeof p.ice.sdpMid==='string'&&p.ice.sdpMid.length<24);
  return false;
}

function micMessage(e){
  if(['NotFoundError','DevicesNotFoundError'].includes(e?.name))return 'マイクが見つかりません。接続を確認してください。';
  if(['NotAllowedError','SecurityError'].includes(e?.name))return 'マイクが許可されていません。ブラウザーのサイト設定を確認してください。';
  return 'マイクを使えませんでした。ほかのアプリの使用状況を確認してください。';
}

export class Voice {
  constructor(room,notify,allAgainstAll=false){
    this.teamOnly=room.quick&&!allAgainstAll;
    this.room=room;
    this.seat=room.seat;
    // Team assignments stay fixed across departures, just as in the simulation.
    this.seats=room.members.slice();
    this.departed=new Set();
    this.muted=new Set();
    this.links=new Map();
    this.mode='off';
    this.closed=false;
    this.pending=false;
    this.generation=0;
    this.level=.8;
    this.notify=notify;
    this.error='';
    this.sid=0;
    room.voice=this;
  }

  allowed(from,to){
    return !this.departed.has(from)&&!this.departed.has(to)&&permitted(this.seats,this.teamOnly,from,to);
  }

  get others(){return this.seats.filter(seat=>this.allowed(this.seat,seat));}
  get talking(){return !!this.mic?.enabled&&this.mic.readyState==='live';}
  get connected(){return [...this.links.values()].filter(l=>l.pc.connectionState==='connected').length;}
  send(to,op,data={}){
    if(this.closed||!this.allowed(this.seat,to))return;
    this.room.send({type:'voice',from:this.seat,to,op,sid:this.sid,...data},this.room.host?to:0);
  }
  relay(packet,transportSeat){
    if(this.closed||!validSignal(packet))return;
    const {room}=this;
    const from=room.host?transportSeat:packet.from,to=packet.to;
    if(!this.allowed(from,to))return;
    if(room.host&&to!==0){
      // Relay the small allowlisted signalling envelope, never arbitrary fields
      // or an identity supplied by the remote browser.
      if(room.members.includes(to)&&room.members.includes(from)){
        const {op,sid,reply}=packet;
        const signal={type:'voice',op,sid,to,from};
        if(reply!==undefined&&op!=='hello'&&op!=='bye')signal.reply=reply;
        if(op==='answer'||op==='offer')signal.sdp=packet.sdp;
        if(op==='ice'){
          const {candidate,sdpMid,sdpMLineIndex}=packet.ice;
          signal.ice={candidate,sdpMid,sdpMLineIndex};
        }
        room.send(signal,to);
      }
      return;
    }
    if(to!==this.seat||this.mode==='off')return;
    const old=this.links.get(from);
    if(packet.op==='bye'){
      if(old?.sid===packet.sid)this.disconnect(from);
      this.notify();return;
    }
    if(packet.op==='hello'||packet.op==='ready'){
      if(packet.op==='ready'&&packet.reply!==this.sid)return;
      if(old&&old.sid!==packet.sid)this.disconnect(from);
      if(packet.op==='hello')this.send(from,'ready',{reply:packet.sid});
      if(!this.links.has(from))this.open(from,packet.sid);
      return;
    }
    if(!old||old.sid!==packet.sid||packet.reply!==this.sid)return;
    // ICE may arrive before setRemoteDescription finishes on slower devices.
    old.steps=old.steps.then(async()=>{
      if(old!==this.links.get(from))return;
      const pc=old.pc;
      if(packet.op==='ice'){
        const {candidate,sdpMid,sdpMLineIndex}=packet.ice;
        const ice={candidate,sdpMid,sdpMLineIndex};
        if(pc.remoteDescription)await pc.addIceCandidate(ice);
        else if(old.buffer.length<40)old.buffer.push(ice);
        return;
      }
      if(pc.remoteDescription||(packet.op==='offer')!==(from<this.seat))return;
      await pc.setRemoteDescription({type:packet.op,sdp:packet.sdp});
      if(old!==this.links.get(from))return;
      if(packet.op==='offer'){
        const radio=pc.getTransceivers()[0];
        if(!radio||pc.getTransceivers().length!==1)throw new Error('Only one audio track is allowed');
        radio.direction='sendrecv';
        old.sender=radio.sender;
        await old.sender.replaceTrack(this.mic||null);
        await pc.setLocalDescription(await pc.createAnswer());
        if(old===this.links.get(from))this.send(from,'answer',{sdp:pc.localDescription.sdp,reply:old.sid});
      }
      for(const ice of old.buffer.splice(0))await pc.addIceCandidate(ice);
    }).catch(()=>this.failed(from,old));
  }

  open(to,sid){
    const config=this.room.rtc?.iceServers?{iceServers:this.room.rtc.iceServers}:{};
    let pc;
    try{pc=new RTCPeerConnection(config);}
    catch{this.error='このブラウザーでは音声接続を開始できません。';this.notify();return;}
    const link={pc,sid,buffer:[],steps:Promise.resolve(),speaking:false};
    this.links.set(to,link);
    const current=()=>this.links.get(to)===link;
    pc.onicecandidate=e=>{
      if(e.candidate&&current()){
        const {candidate,sdpMLineIndex,sdpMid}=e.candidate;
        this.send(to,'ice',{ice:{candidate,sdpMLineIndex,sdpMid},reply:sid});
      }
    };
    pc.onconnectionstatechange=()=>{
      if(!current())return;
      if(pc.connectionState==='failed')this.failed(to,link);
      else this.notify();
    };
    pc.ontrack=event=>{
      if(!current()||event.track.kind!=='audio'||link.source)return;
      const ctx=this.audio;
      link.stream=new MediaStream([event.track]);
      // Chromium may receive packets without pulling the remote jitter buffer
      // for a WebAudio-only graph. A silent media sink keeps playout active.
      // Only the graph below reaches the speakers, including per-seat mutes.
      link.sink=new Audio();
      link.sink.muted=true;
      link.sink.autoplay=true;
      link.sink.srcObject=link.stream;
      link.sink.play().catch(()=>{});
      link.source=ctx.createMediaStreamSource(link.stream);
      link.gain=ctx.createGain();
      link.meter=ctx.createAnalyser();link.meter.fftSize=512;
      link.samples=new Float32Array(512);
      link.gain.gain.value=this.muted.has(to)?0:1;
      link.source.connect(link.gain).connect(link.meter).connect(this.output);
      this.notify();
    };
    if(this.seat<to){
      link.steps=link.steps.then(async()=>{
        if(!current())return;
        const radio=pc.addTransceiver('audio',{direction:'sendrecv'});
        link.sender=radio.sender;
        await link.sender.replaceTrack(this.mic||null);
        await pc.setLocalDescription(await pc.createOffer());
        if(current())this.send(to,'offer',{sdp:pc.localDescription.sdp,reply:sid});
      }).catch(()=>this.failed(to,link));
    }
    this.notify();
  }

  failed(seat,link){
    if(this.links.get(seat)!==link)return;
    this.disconnect(seat);
    this.error='一部の音声を接続できません。オフにしてから参加し直せます。';
    this.notify();
  }
  disconnect(seat){
    const link=this.links.get(seat);
    if(!link)return;
    this.links.delete(seat);
    link.pc.onconnectionstatechange=link.pc.ontrack=link.pc.onicecandidate=null;
    link.gain?.disconnect();link.source?.disconnect();link.meter?.disconnect();
    if(link.sink){link.sink.pause();link.sink.srcObject=null;}
    stop(link.stream);
    link.pc.close();
  }
  drop(seat){
    this.departed.add(seat);
    this.disconnect(seat);
    this.notify();
  }
  mute(seat,mute){
    if(mute)this.muted.add(seat);else this.muted.delete(seat);
    const gain=this.links.get(seat)?.gain;
    if(gain)gain.gain.setTargetAtTime(mute?0:1,this.audio.currentTime,.012);
    this.notify();
  }
  volume(level){
    this.level=Math.min(1,Math.max(0,level));
    if(this.audio)this.output.gain.setTargetAtTime(this.level,this.audio.currentTime,.012);
  }
  hold(value){
    if(this.mode!=='hold'||!this.mic)return;
    this.mic.enabled=!!value&&!document.hidden;
    this.notify();
  }
  meter(){
    let change=false;
    for(const l of this.links.values()){
      if(!l.meter)continue;
      l.meter.getFloatTimeDomainData(l.samples);
      let sum=0;
      for(const sample of l.samples)sum+=sample*sample;
      if(sum/l.samples.length>.00011)l.until=performance.now()+330;
      const speaking=performance.now()<l.until;
      if(speaking!==l.speaking){l.speaking=speaking;change=true;}
    }
    if(change)this.notify();
  }

  releaseMic(){
    if(this.mic){
      this.mic.enabled=false;
      this.mic.onended=null;
      this.mic.stop();
      this.mic=null;
    }
  }

  // Called only by a local voice-panel action. An inbound invitation cannot
  // request, enable or replace a microphone.
  async setMode(mode){
    if(this.closed||!VOICE_MODES.includes(mode))return;
    const token=++this.generation;
    this.error='';this.pending=false;
    if(mode==='off'){this.disable();this.notify();return;}
    if(!window.RTCPeerConnection||!window.AudioContext){
      this.error='音声通話に対応したブラウザーを使ってください。';this.notify();return;
    }
    const starting=this.mode==='off';
    try{
      if(!this.audio){
        this.audio=new AudioContext({latencyHint:'interactive'});
        this.output=this.audio.createGain();
        this.output.gain.value=this.level;
        this.output.connect(this.audio.destination);
      }
      if(this.audio.state!=='running')await this.audio.resume();
      if(token!==this.generation||this.closed)return;
      if(live(mode)&&!this.mic){
        if(!navigator.mediaDevices?.getUserMedia){
          this.error='マイクにはHTTPSの公開版またはlocalhostを使ってください。';
          this.notify();return;
        }
        this.pending=true;this.notify();
        const stream=await navigator.mediaDevices.getUserMedia({video:false,
          audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
        if(token!==this.generation||this.closed||document.hidden){stop(stream);return;}
        this.mic=stream.getAudioTracks()[0];
        if(!this.mic){stop(stream);throw new Error('No audio track');}
        this.mic.enabled=false;
        this.mic.onended=()=>{
          this.releaseMic();void this.setMode('listen');
        };
      }
      if(!live(mode))this.releaseMic();
      if(this.mic)this.mic.enabled=mode==='open'&&!document.hidden;
      this.mode=mode;
      if(starting){
        this.sid=crypto.getRandomValues(new Uint32Array(1))[0];
        for(const seat of this.others)this.send(seat,'hello');
        this.poll=setInterval(()=>this.meter(),120);
      }
      for(const [seat,link] of this.links){
        link.sender?.replaceTrack(this.mic||null).catch(()=>this.failed(seat,link));
      }
    }catch(e){
      if(token===this.generation){
        if(starting)this.disable();
        this.error=micMessage(e);
      }
    }finally{
      if(token===this.generation){
        this.pending=false;
        this.notify();
      }
    }
  }
  disable(){
    this.releaseMic();
    if(this.mode!=='off')for(const seat of this.others)this.send(seat,'bye');
    this.mode='off';
    clearInterval(this.poll);
    for(const seat of this.links.keys())this.disconnect(seat);
    this.output?.disconnect();this.output=null;
    this.audio?.close().catch(()=>{});this.audio=null;
  }
  close(){
    if(this.closed)return;
    this.generation++;
    this.disable();
    this.closed=true;
    if(this.room.voice===this)this.room.voice=null;
    this.notify();
  }
}
