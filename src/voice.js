// Audio is opt-in and relay-only. No player receives peer network candidates.
import {RATE,SAMPLES,expand,identity,sessionKey,seal,unseal,validSignal,cleanSignal} from './speech.js';
export const VOICE_MODES = ['off','listen','hold','open'];
const stop=stream=>stream?.getTracks().forEach(track=>track.stop());
const live=mode=>mode==='hold'||mode==='open';

export function permitted(list,quick,from,to){
  const a=list.indexOf(from),b=list.indexOf(to);
  return a!==-1&&b!==-1&&a!==b&&(!quick||a%2===b%2);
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
    this.sid=0;this.epoch=0;this.outgoing=0;
    room.voice=this;
  }

  allowed(from,to){
    return !this.departed.has(from)&&!this.departed.has(to)&&permitted(this.seats,this.teamOnly,from,to);
  }

  get others(){return this.seats.filter(seat=>this.allowed(this.seat,seat));}
  get talking(){return !!this.mic?.enabled&&this.mic.readyState==='live';}
  get connected(){return [...this.links.values()].filter(l=>l.ready).length;}
  send(to,op,data={}){
    if(this.closed||!this.allowed(this.seat,to))return;
    this.room.send({type:'voice',from:this.seat,to,op,sid:this.sid,...data},
      this.room.host||this.room.relayed?to:0);
  }
  relay(packet,transportSeat){
    if(this.closed||!validSignal(packet))return;
    const {room}=this;
    const from=room.host||room.relayed?transportSeat:packet.from,to=packet.to;
    if(!this.allowed(from,to))return;
    if(room.host&&to!==0&&!room.relayed){
      if(room.members.includes(to)&&room.members.includes(from))room.send(cleanSignal(packet,from),to);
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
      if(!this.links.has(from))void this.open(from,packet.sid,packet.key);
      if(packet.op==='hello')this.send(from,'ready',{reply:packet.sid,key:this.keys.key});
      return;
    }
    if(!old?.ready||old.sid!==packet.sid||packet.reply!==this.sid||this.muted.has(from)||
       packet.seq<=old.played||old.decoding>=4)return;
    void this.play(from,old,packet);
  }

  async open(seat,sid,remote){
    const link={sid,ready:false,speaking:false,played:0,decoding:0,inFlight:0,next:0};
    this.links.set(seat,link);
    try{
      const key=await sessionKey(this.keys,remote);
      if(this.links.get(seat)!==link)return;
      link.key=key;
      link.gain=this.audio.createGain();
      link.gain.gain.value=this.muted.has(seat)?0:1;
      link.gain.connect(this.output);
      link.ready=true;
      this.notify();
    }catch{
      if(this.links.get(seat)!==link)return;
      this.disconnect(seat);
      this.error='通話の接続を確認できません。参加し直してください。';this.notify();
    }
  }
  async play(from,link,packet){
    link.decoding++;
    try{
      const bytes=await unseal(link.key,{...packet,from});
      if(this.links.get(from)!==link||this.muted.has(from)||packet.seq<=link.played)return;
      link.played=packet.seq;
      const ctx=this.audio,now=ctx.currentTime;
      if(ctx.state!=='running'||link.next>now+.23)return;
      const buffer=ctx.createBuffer(1,SAMPLES,RATE);
      expand(bytes,buffer.getChannelData(0));
      const source=ctx.createBufferSource();
      source.buffer=buffer;source.connect(link.gain);
      source.onended=()=>source.disconnect();
      const at=link.next>now?link.next:now+.055;
      source.start(at);
      link.next=at+SAMPLES/RATE;
      link.until=performance.now()+290;
    }catch{/* Missing, stale or unauthenticated audio is never played. */}
    finally{link.decoding--;}
  }
  capture({bytes,epoch}){
    if(epoch!==this.epoch||!this.talking||document.hidden||bytes?.length!==SAMPLES)return;
    const seq=++this.outgoing;
    const tasks=[];
    for(const [to,link] of this.links){
      if(!link.ready||link.inFlight>=3)continue;
      const meta={round:this.room.round,from:this.seat,to,sid:this.sid,reply:link.sid,seq};
      link.inFlight++;
      tasks.push(seal(link.key,bytes,meta)
        .then(data=>({link,clip:{...meta,type:'voice',op:'clip',data}}))
        .catch(()=>null).finally(()=>link.inFlight--));
    }
    if(!tasks.length)return;
    // One upload per microphone sample, still one ciphertext per listener.
    void Promise.all(tasks).then(results=>{
      if(epoch!==this.epoch||!this.talking||document.hidden||this.closed)return;
      const clips=results.filter(entry=>entry&&this.links.get(entry.clip.to)===entry.link&&
        this.allowed(this.seat,entry.clip.to)).map(entry=>entry.clip);
      if(this.room.audio)this.room.audio(clips);
      else for(const clip of clips)this.send(clip.to,'clip',clip);
    });
  }
  enable(value){
    if(this.mic)this.mic.enabled=!!value&&!document.hidden;
    this.tap?.port.postMessage({active:this.talking,epoch:++this.epoch});
  }
  disconnect(seat){
    const link=this.links.get(seat);
    if(!link)return;
    this.links.delete(seat);link.gain?.disconnect();
    link.key=null;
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
    this.enable(value);
    this.notify();
  }
  meter(){
    let change=false;
    for(const l of this.links.values()){
      const speaking=performance.now()<l.until;
      if(speaking!==l.speaking){l.speaking=speaking;change=true;}
    }
    if(change)this.notify();
  }
  releaseMic(){
    this.enable(false);
    if(this.tap){this.tap.port.onmessage=null;this.tap.disconnect();this.tap=null;}
    this.source?.disconnect();this.source=null;
    if(this.mic){
      this.mic.onended=null;this.mic.stop();this.mic=null;
    }
  }

  // Called only by a local voice-panel action. An inbound invitation cannot
  // request, enable or replace a microphone.
  async setMode(mode){
    if(this.closed||!VOICE_MODES.includes(mode))return;
    const token=++this.generation;
    this.error='';this.pending=false;
    if(mode==='off'){this.disable();this.notify();return;}
    if(!window.isSecureContext||!window.crypto?.subtle||!window.AudioContext){
      this.error='通話にはHTTPSと音声処理に対応したブラウザーが必要です。';this.notify();return;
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
      if(!this.keys){
        const keys=await identity();
        if(token!==this.generation||this.closed)return;
        this.keys=keys;
      }
      if(live(mode)&&!this.mic){
        if(!navigator.mediaDevices?.getUserMedia){
          this.error='マイクにはHTTPSの公開版またはlocalhostを使ってください。';
          this.notify();return;
        }
        this.pending=true;this.notify();
        if(!this.worklet){
          await this.audio.audioWorklet.addModule(new URL('./mic.js?v=privacy1',import.meta.url));
          if(token!==this.generation||this.closed)return;
          this.worklet=true;
        }
        const stream=await navigator.mediaDevices.getUserMedia({video:false,
          audio:{channelCount:1,echoCancellation:true,noiseSuppression:true,autoGainControl:true}});
        if(token!==this.generation||this.closed||document.hidden){stop(stream);return;}
        this.mic=stream.getAudioTracks()[0];
        if(!this.mic){stop(stream);throw new Error('No audio track');}
        this.mic.enabled=false;
        this.source=this.audio.createMediaStreamSource(stream);
        this.tap=new AudioWorkletNode(this.audio,'soda-mic',{channelCount:1,channelCountMode:'explicit'});
        this.tap.port.onmessage=e=>this.capture(e.data);
        this.source.connect(this.tap);this.tap.connect(this.audio.destination);
        this.mic.onended=()=>{
          this.releaseMic();void this.setMode('listen');
        };
      }
      if(!live(mode))this.releaseMic();
      if(this.mic)this.enable(mode==='open');
      this.mode=mode;
      if(starting){
        this.sid=crypto.getRandomValues(new Uint32Array(1))[0];
        for(const seat of this.others)this.send(seat,'hello',{key:this.keys.key});
        this.poll=setInterval(()=>this.meter(),120);
      }
    }catch(e){
      if(token===this.generation){
        if(starting)this.disable();
        else if(!live(this.mode))this.releaseMic();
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
    this.mode='off';this.keys=null;this.worklet=false;this.outgoing=0;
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
