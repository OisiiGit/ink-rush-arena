import { SONGS,songId,songFile } from './playlist.js';

// One decoded track per page. The host's game clock is the playhead, even
// for late loads and guest tabs returning from the background.
export class BattleMusic {
  constructor(){
    this.volume=.65;
    this.track=0;this.version=0;
    this.voice=null;
    this.loading=null;
    this.buffer=null;
  }

  select(value){
    const next=songId(value);
    if(next===this.track)return;
    this.stop();
    this.version++;
    this.request?.abort();
    this.track=next;
    this.buffer=this.loading=this.request=null;
  }

  prepare(context) {
    if(!this.volume||this.loading||this.buffer)return;
    // Decoding in the lobby doesn't need an audible context or a click.
    // A live context can take over in browsers without an offline decoder.
    if(!context){
      try{context=new OfflineAudioContext(2,1,48000);}catch{return;}
    }
    const version=this.version;
    this.request=new AbortController();
    this.loading=fetch(songFile(this.track),{signal:this.request.signal}).then(res=>{
      if(!res.ok)throw Error('BGM '+res.status);
      return res.arrayBuffer();
    }).then(bytes=>version===this.version?context.decodeAudioData(bytes):null).then(buffer=>{
        if(version===this.version)this.buffer=buffer;
      })
      .catch(()=>{ /* A failed music download should never stop a match. */ })
      .finally(()=>{if(version===this.version)this.loading=this.request=null;});
  }

  stop() {
    this.ended=false;
    const v=this.voice;
    if(!v)return;
    this.voice=null;
    const now=v.source.context.currentTime;
    v.gain.gain.setTargetAtTime(0,now,.012);
    v.source.stop(now+.065);
  }

  update(context,bus,clock,diving,menu=false) {
    if(!context||context.state!=='running'||!this.buffer||!this.volume||clock<0||clock>=this.buffer.duration){
      this.stop();return;
    }
    const now=context.currentTime;
    // Keep the phrase continuous through dropped video frames or irregular
    // host packets. Only an actual clock seek should create a new voice.
    if(this.ended)return;
    if(this.voice&&Math.abs(clock-this.voice.clock)>8&&Math.abs(now-this.voice.zero-clock)>4)this.stop();
    if(!this.voice){
      const source=context.createBufferSource();
      const gain=context.createGain(),filter=context.createBiquadFilter();
      source.buffer=this.buffer;
      filter.type='lowpass';
      filter.Q.value=-3;
      filter.frequency.value=19500;
      gain.gain.value=0;
      source.connect(filter).connect(gain).connect(bus);
      source.onended=()=>{
        source.disconnect();filter.disconnect();gain.disconnect();
        if(this.voice?.source===source){this.voice=null;this.ended=true;}
      };
      source.start(now,clock);
      this.voice={source,gain,filter,zero:now-clock,clock,position:clock,last:now,rate:1,check:now+.6};
    }
    const v=this.voice;
    v.clock=clock;
    v.position+=(now-v.last)*v.rate;
    v.last=now;
    // Ease a sustained drift back into sync at most 1% faster or slower.
    // Brief stalls never repeat a beat or cut off a guitar phrase.
    if(now>=v.check){
      const offset=clock-v.position;
      v.check=now+.6;
      const rate=1+(Math.abs(offset)<.18?0:Math.max(-.01,Math.min(.01,offset*.012)));
      if(Math.abs(rate-v.rate)>.0002){
        v.source.playbackRate.setTargetAtTime(rate,now,.4);
        v.rate=rate;
      }
    }
    // Roll off the treble underwater and leave headroom for the hit sounds.
    const hz=diving?1100:19500;
    const target=this.volume*.24*SONGS[this.track].gain*(diving?.85:1)*(menu?.38:1);
    if(v.hz!==hz){
      v.hz=hz;
      v.filter.frequency.setTargetAtTime(hz,now,diving?.063:.033);
    }
    if(v.level!==target){
      v.gain.gain.setTargetAtTime(target,now,v.level==null?.006:.052);
      v.level=target;
    }
  }
}
