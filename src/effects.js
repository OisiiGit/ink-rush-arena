import { BattleMusic } from './music.js';
import { FizzKit, CUES } from './fizz.js';

const score=new BattleMusic();
// The small synthesized fallback plays on the first tap, during slow
// downloads and on devices where the sound pack could not be decoded.
const kit=new FizzKit();
let audio,bus,fxBus,musicBus,noise,enabled=true,fxLevel=.80;
const critical=new Set(['bomb','rush','tag','combo','snipe','go','final']);
const unit=(value,fallback)=>Number.isFinite(value)?Math.max(0,Math.min(value,1)):fallback;
const cooldown=new Map();
// pitch sweep (Hz), length, level, filter sweep for water/air, splash level
const presets={
  snipe:[1350,53,.28,.12,6210,320,.18],
  collect:[846,1790,.24,.065,4100,2550,.060],
  tap:[475,744,.069,.043,1800,520,.025],
  spray:[255,74,.093,.061,2700,640,.049],
  fan:[225,54,.16,.087,3900,670,.10],
  jet:[460,74,.18,.073,1900,180,.073],
  jump:[234,576,.14,.049,650,2400,.026],
  spring:[172,931,.26,.069,630,3400,.094],
  land:[127,53,.10,.041,830,265,.052],
  pop:[480,48,.306,.089,1980,280,.137],
  bomb:[176,34,.416,.131,3300,180,.204],
  toss:[375,733,.129,.049,620,2250,.053],
  rush:[125,779,.385,.056,450,4400,.138],
  hurt:[134,43,.178,.081,1950,335,.088],
  dive:[318,87,.226,.067,2200,170,.10],
  tick:[741,460,.105,.048,920,350,.013],
  tag:[272,1150,.15,.066,3800,1150,.064],
  combo:[412,1500,.268,.074,2700,6100,.092],
  final:[88,330,.59,.096,470,2700,.116],
  go:[447,881,.30,.051,650,2160,.036],
  win:[222,910,.56,.062,560,2350,.063],
  lose:[310,117,.461,.057,1150,235,.034],
  hit:[870,233,.118,.061,3740,910,.064],
  refill:[347,1042,.145,.041,1350,2040,.018]
};
function envelope(start,length,level,destination) {
  const e=audio.createGain();
  e.gain.setValueAtTime(.0001,start);
  e.gain.exponentialRampToValueAtTime(Math.max(.0002,level),start+.006);
  e.gain.exponentialRampToValueAtTime(.0001,start+length);
  e.connect(destination);
  return e;
}
function voice(start,from,to,duration,volume,target,type='sine') {
  const source=audio.createOscillator();
  const env=envelope(start,duration,volume,target);
  source.type=type;
  source.frequency.setValueAtTime(from,start);
  source.frequency.exponentialRampToValueAtTime(to,start+duration);
  source.connect(env);
  source.start(start);
  source.stop(start+duration+.006);
}
export const sound={
  get sfx(){return fxLevel;},
  set sfx(value){
    fxLevel=unit(value,.8);
    if(fxBus)fxBus.gain.setTargetAtTime(fxLevel,audio.currentTime,.012);
    if(enabled&&audio&&fxLevel)kit.prepare(audio);
  },
  get music(){return score.volume;},
  set music(value){
    score.volume=unit(value,.65);
    if(!score.volume)score.stop();
    else if(enabled&&audio)score.prepare(audio);
  },
  prepareMusic(id){
    if(id!==undefined)score.select(id);
    if(enabled){
      score.prepare(audio);
      if(fxLevel)kit.prepare(audio);
    }
  },
  get track(){return score.track;},
  updateMusic(clock,diving,menu){
    if(!enabled||document.hidden)score.stop();
    else score.update(audio,musicBus,clock,diving,menu);
  },
  stopMusic(){score.stop();},
  get on(){return enabled;},
  set on(value){
    enabled=Boolean(value);
    if(!enabled)score.stop();
    else if(audio){score.prepare(audio);if(fxLevel)kit.prepare(audio);}
    if(bus)bus.gain.setTargetAtTime(enabled?.91:0,audio.currentTime,.012);
  },
  unlock(){
    if(!enabled)return;
    try{
      if(!audio){
        audio=new AudioContext({latencyHint:'interactive'});
        bus=audio.createGain();
        bus.gain.value=.91;
        fxBus=audio.createGain();
        fxBus.gain.value=fxLevel;
        fxBus.connect(bus);
        musicBus=audio.createGain();
        musicBus.connect(bus);
        // Keep stacked volleys and the score within the same mix headroom.
        const limiter=audio.createDynamicsCompressor();
        limiter.threshold.value=-6;
        limiter.knee.value=5;
        limiter.ratio.value=9;
        limiter.attack.value=.003;
        limiter.release.value=.16;
        bus.connect(limiter).connect(audio.destination);
        score.prepare(audio);
        if(fxLevel)kit.prepare(audio);
        noise=audio.createBuffer(1,audio.sampleRate,audio.sampleRate);
        const samples=noise.getChannelData(0);
        for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
      }
      if(audio.state==='suspended'||audio.state==='interrupted')void audio.resume().catch(()=>{});
    }catch{}
  },
  play(name,level=1,pan=0,streak=1){
    if(!enabled||!fxLevel||!fxBus||audio.state!=='running'||document.hidden||level<.016||!CUES[name])return;
    const now=audio.currentTime;
    const distant=level<.75;
    const key=name+(distant?'-remote':'');
    if(now<(cooldown.get(key)||0))return;
    cooldown.set(key,now+(distant?.112:name==='spray'?.055:.046));
    const output=audio.createGain();
    output.gain.value=unit(level,0);
    if(Math.abs(pan)>.015&&audio.createStereoPanner){
      const panner=audio.createStereoPanner();
      panner.pan.value=Math.max(-1,Math.min(1,pan));
      output.connect(panner).connect(fxBus);
    }else output.connect(fxBus);
    if(!distant&&critical.has(name)){
      // Momentarily make space for a nearby blast or a KO confirmation.
      const g=musicBus.gain;
      g.cancelScheduledValues(now);
      g.setTargetAtTime(1-.34*fxLevel,now,.008);
      g.setTargetAtTime(1,now+.083,.116);
    }
    if(kit.play(audio,output,name,streak)||!presets[name])return;
    const [from,to,duration,volume,f0,f1,splash]=presets[name];
    const vary=.94+Math.random()*.12;
    voice(now,from*vary,to,duration,volume,output,['hurt','bomb','jet'].includes(name)?'triangle':'sine');
    if(name==='snipe'){
      voice(now,219,38,.31,.19,output,'triangle');
      voice(now+.128,620,96,.21,.052,output);
      voice(now+.78,950,480,.06,.045,output,'triangle');
      voice(now+.93,1360,670,.053,.059,output,'triangle');
    }
    if(name==='bomb'||name==='rush'||name==='combo'||name==='final'){
      // Short pressure transient, followed by a slower low-end tail.
      const bomb=name==='bomb';
      voice(now,bomb?168:112,bomb?41:55,.23,bomb?.19:.09,output);
      voice(now+.036,bomb?76:122,bomb?32:46,bomb?.60:.38,bomb?.123:.074,output,'triangle');
      const spray=audio.createBufferSource(),low=audio.createBiquadFilter();
      spray.buffer=noise;low.type='lowpass';
      low.frequency.setValueAtTime(bomb?1460:2300,now);
      low.frequency.exponentialRampToValueAtTime(105,now+.41);
      spray.connect(low).connect(envelope(now+.021,.58,bomb?.32:.135,output));
      spray.start(now+.021,.12,.6);
      spray.onended=()=>{spray.disconnect();low.disconnect();};
    }
    const bubbleCount={dive:4,pop:5,bomb:6,fan:3,refill:2,win:8,rush:9}[name]||0;
    for(let j=0;j<bubbleCount;j++){
      const f=340+Math.random()*590;
      voice(now+Math.random()*duration*.83,f,f*1.68,.05+Math.random()*.045,volume*.32,output);
    }
    const water=audio.createBufferSource(),filter=audio.createBiquadFilter();
    water.buffer=noise;
    filter.type='bandpass';
    filter.Q.value=.81;
    filter.frequency.setValueAtTime(f0*vary,now);
    filter.frequency.exponentialRampToValueAtTime(f1,now+duration);
    water.connect(filter).connect(envelope(now,duration,splash,output));
    water.start(now,Math.random()*.25,duration);
    water.onended=()=>{water.disconnect();filter.disconnect();};
  }
};
