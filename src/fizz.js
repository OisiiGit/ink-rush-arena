// One gapless sprite keeps the sound of rapid shots consistent on phones.
// Times refer to the decoded track in seconds. Leave a guard between sounds.
export const IMPACTS={
  spray:[.16,.30], fan:[.44,.47], jet:[.42,.44], snipe:[1.32,.61],
  bomb:[1.30,.66], pop:[.54,.48], hit:[.135,.37], hurt:[.30,.43],
  tag:[.38,.38], combo:[.55,.41], rush:[1.12,.51], toss:[.25,.27],
  dive:[.47,.29], spring:[.58,.39], land:[.19,.21], spawn:[.60,.37],
  go:[.70,.45], final:[.87,.47], win:[1.08,.44], lose:[.79,.34],
  pass:[.29,.38], jump:[.22,.24], collect:[.35,.30], scope:[.12,.17],
  refill:[.27,.21], tick:[.15,.22], tap:[.095,.14]
};
export const CUES={};
let t=.08;
for(const [key,[length,peak]] of Object.entries(IMPACTS)){
  CUES[key]={at:t,length,peak};
  t=Math.round((t+length+.08)*1000)/1000;
}
export const PACK_TIME=t;
export const PACK_FILE=new URL('../assets/fizz-kit.mp3',import.meta.url);
const varied=new Set(['spray','fan','jet','bomb','pop','land','pass','jump','toss','hit','hurt']);
export class FizzKit {
  prepare(context){
    if(this.buffer||this.loading||this.failed)return;
    if(!context){
      try{context=new OfflineAudioContext(2,1,48000);}catch{return;}
    }
    this.loading=fetch(PACK_FILE).then(res=>{
      if(!res.ok)throw Error('FX '+res.status);
      return res.arrayBuffer();
    }).then(data=>context.decodeAudioData(data)).then(buffer=>{
      if(Math.abs(buffer.duration-PACK_TIME)>.08)throw Error('Incomplete effect pack');
      this.buffer=buffer;
    }).catch(()=>{this.failed=true;}).finally(()=>{this.loading=null;});
    return this.loading;
  }
  play(context,output,key,streak=1){
    const cue=CUES[key];
    if(!cue||!this.buffer)return false;
    const src=context.createBufferSource(),gain=context.createGain();
    src.buffer=this.buffer;
    const rise=key==='combo'?Math.min(5,Math.max(0,streak-2))*.058:0;
    src.playbackRate.value=1+rise+(varied.has(key)?(Math.random()-.5)*.116:0);
    gain.gain.value=cue.peak;
    src.connect(gain).connect(output);
    src.onended=()=>{src.disconnect();gain.disconnect();};
    const now=context.currentTime;
    const lag=key==='tag'||key==='combo'?.058:0;
    // Some platforms include the encoder priming frames in the duration.
    const padding=Math.max(0,this.buffer.duration-PACK_TIME);
    const lead=padding>.02?.027:.005;
    src.start(now+lag,cue.at-lead,cue.length+lead+Math.min(.045,padding+.005));
    return true;
  }
}

// Distance to a sniper shot segment, including height. A bolt stopped by
// cover behind the shooter must not make a fly-by noise at the listener.
export function nearPass(origin,end,me,yaw){
  const dx=end.x-origin.x,dz=end.z-origin.z,dy=end.y-origin.y-1.02;
  const x=me.x-origin.x,z=me.z-origin.z,y=me.y-origin.y-.13;
  const q=(x*dx+z*dz+y*dy)/(dx*dx+dz*dz+dy*dy);
  if(!(q>.04&&q<.999))return null;
  const sx=q*dx-x,sz=q*dz-z;
  const d=Math.hypot(sx,sz,q*dy-y);
  if(d<.5||d>2.95)return null;
  const side=sx*Math.cos(yaw)+sz*Math.sin(yaw);
  return {pan:Math.max(-1,Math.min(1,side/.82)),level:.22+.73*(1-d/2.95)};
}
