// Build offline so one audible attack needs just one AudioBufferSourceNode.
// Input is the six unmodified 48 kHz stereo recordings for this game.
import {readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {CUES,PACK_TIME} from '../public/src/fizz.js';

const folder=process.argv[2],dest=process.argv[3];
if(!folder||!dest)throw Error('Usage: node tools/mix-fizz.mjs <recording folder> <new WAV>');
const rate=48000,frames=t=>Math.round(t*rate),tau=Math.PI*2;
const source={};
for(const [key,start,end] of [
 ['Cannon',.022,1.084],['Rail',.025,1.46],['Burst',.082,.699],
 ['Surge',.035,1.248],['Spray',.259,.955],['Popper',.222,.377]
]){
  const b=readFileSync(join(folder,key+'.wav'));
  if(b.readUInt32LE(24)!==rate||b.readUInt16LE(22)!==2||b.readUInt16LE(34)!==16)throw Error(key+' format');
  const offset=b.indexOf('data')+8+frames(start)*4,n=frames(end-start);
  const samples=new Float32Array(n*2);
  let pk=.001;
  for(let i=0;i<n*2;i++){
    samples[i]=b.readInt16LE(offset+2*i)/32768;
    pk=Math.max(pk,Math.abs(samples[i]));
  }
  for(let i=0;i<n*2;i++)samples[i]/=pk;
  source[key]=samples;
}
let seed=9147;
const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
const mix=new Float32Array(frames(PACK_TIME)*2);
let cue,s;
function layer(name,at=0,speed=1,gain=1,pan=0,off=0,cut=2){
  const src=source[name],p=frames(at),delay=frames(off);
  const n=Math.min(s.length/2-p,frames(cut),Math.floor((src.length/2-delay-1)/speed));
  const L=gain*Math.sqrt(1-pan),R=gain*Math.sqrt(1+pan);
  for(let i=0;i<n;i++){
    const t=i*speed+delay,a=Math.floor(t),f=t-a,k=2*a;
    const fade=Math.min(1,i/22,(n-i)/Math.min(800,n*.20));
    s[2*(p+i)]+=(src[k]*(1-f)+src[k+2]*f)*L*fade;
    s[2*(p+i)+1]+=(src[k+1]*(1-f)+src[k+3]*f)*R*fade;
  }
}
// Exponential chirps and damped metallic resonances give hits a sharp
// attack on small speakers and enough low-end weight in headphones.
function chirp(at,dur,from,to,level,pan=0,harm=0,decay=4){
  const k=frames(at),n=Math.min(frames(dur),s.length/2-k);
  let phase=0,hz=from;
  const step=Math.pow(to/from,1/n);
  for(let i=0;i<n;i++) {
    phase+=tau*hz/rate;hz*=step;
    const gain=level*Math.min(1,i/53,(n-i)/136)*Math.exp(-i*decay/n);
    const a=gain*(Math.sin(phase)+harm*Math.sin(2.014*phase)+harm*.48*Math.sin(3.03*phase));
    s[2*(i+k)]+=a*Math.sqrt(1-pan);s[2*(i+k)+1]+=a*Math.sqrt(1+pan);
  }
}
function body(f,volume=1,tail=.14,at=0){
  chirp(at,.038,f*3.4,f,.6*volume,0,.18,2.8);
  chirp(at+.006,tail,f,f*.43,volume,0,.26,3.35);
}
function ping(at,f,gain,duration=.18,pan=0){
  chirp(at,duration,f,f*.989,gain,pan,.12,4.9);
  chirp(at+.001,duration*.77,f*2.63,f*2.39,gain*.36,-pan,.1,6.8);
}
function drops(at,duration,count,level=1){
  for(let j=0;j<count;j++){
    const q=(j+random())/count,f=(.8+random()*.6)*(720-380*q);
    chirp(at+duration*q,.026+random()*.04,f,f*(1.28+random()),(.35+random()*.28)*level*(1-.82*q),random()*1.67-.84,.14);
  }
}
// A few fixed early reflections for spatial definition. None of the taps
// are recursive, so later sounds in the sprite are completely independent.
function space(amount){
  const dry=s.slice();
  for(const [d,a,l,r] of [[.016,.79,.5,1],[.033,.6,1,.1],[.062,.48,.22,1],[.104,.36,1,.41],[.165,.25,.67,.86],[.254,.16,1,.18],[.33,.115,.3,1]]){
    for(let i=frames(d)*2;i<s.length;i+=2){
      const j=i-2*frames(d);
      s[i]+=dry[j+1]*a*l*amount;s[i+1]+=dry[j]*a*r*amount;
    }
  }
}
const design={
  spray(){
    layer('Popper',0,1.21,1.33);layer('Burst',.004,1.64,.36,0,0,.105);
    body(157,.51,.115);chirp(.008,.064,522,160,.25);drops(.034,.09,3,.28);
  },
  fan(){
    layer('Spray',0,1.13,1);layer('Popper',.003,.86,1.1,-.44);
    layer('Burst',.012,1.05,.72,.46);body(136,.78,.22);
    drops(.055,.26,8,.47);space(.23);
  },
  jet(){
    layer('Rail',0,2.07,.91,0,0,.38);layer('Popper',.006,1.08,.93);
    body(153,.83,.2);chirp(.003,.17,732,98,.45,0,.18,3.4);space(.21);
  },
  snipe(){
    layer('Rail',0,1,1.22);layer('Cannon',.006,1.75,.45);
    body(120,.94,.4);chirp(.001,.116,1780,138,.44,0,.21);
    layer('Popper',.782,.97,.25,.25);ping(.81,869,.098,.065,.26);ping(.948,1471,.17,.092,.17);
    space(.42);
  },
  bomb(){
    layer('Cannon',0,.89,1.04);layer('Spray',.024,.81,.68,.25);
    layer('Burst',.09,.73,.86,-.48);layer('Burst',.149,.64,.54,.64);
    body(108,1.05,.44);chirp(.038,.72,69,31,.54,0,.4,3.1);
    drops(.088,.68,22,.65);space(.52);
  },
  pop(){
    layer('Burst',0,.87,1.4);layer('Spray',.015,1.61,.55);body(149,.62,.16);
    chirp(.006,.18,496,53,.48);drops(.026,.38,12,.84);space(.25);
  },
  hit(){
    layer('Burst',0,1.88,1.22,0,0,.103);chirp(0,.042,2180,493,.62,0,.33);
    ping(.002,1450,.44,.1);body(262,.4,.064);
  },
  hurt(){
    layer('Spray',0,1.36,.74);layer('Burst',.009,.78,.85);body(123,1,.225);
    chirp(.006,.183,279,70,.59,0,.42);space(.12);
  },
  tag(){
    layer('Popper',.013,1.51,.51);body(207,.38,.19);
    ping(.007,853,.61,.16,-.15);ping(.075,1433,.81,.26,.19);
    chirp(.017,.095,560,1240,.34);space(.27);
  },
  combo(){
    layer('Cannon',0,1.52,.58);body(158,.84,.24);drops(.012,.28,10,.53);
    chirp(0,.193,560,1790,.31);ping(.015,913,.7,.19,-.31);
    ping(.076,1352,.84,.25,.32);ping(.15,1802,.71,.31);
    space(.33);
  },
  rush(){
    layer('Surge',0,1.15,1);layer('Cannon',.226,1.32,.72);body(110,.73,.35,.218);
    chirp(.005,.35,188,1127,.34,0,.18,2);drops(.222,.38,19,.72);space(.35);
  },
  toss(){layer('Popper',0,.8,.74);layer('Surge',0,2.09,.81,0,.05,.153);chirp(.035,.153,224,647,.45);},
  dive(){layer('Burst',0,.72,1);layer('Spray',.008,.82,.47);chirp(0,.28,485,72,.6);drops(.027,.311,12,1);space(.16);},
  spring(){
    layer('Surge',0,1.86,.9);layer('Spray',.004,1.48,.61);body(142,.64,.198);
    chirp(.007,.302,139,1070,.65,0,.17,2.3);drops(.08,.32,9,.77);space(.39);
  },
  land(){layer('Burst',0,.85,.88);body(112,.93,.158);drops(.022,.119,4,.57);},
  spawn(){layer('Surge',0,2.26,.74);drops(.071,.36,11,.58);chirp(.019,.35,167,1067,.37,0,.18,2);ping(.185,1467,.34,.26);space(.29);},
  go(){
    layer('Cannon',0,1.45,.86);body(143,.87,.31);
    ping(.006,826,.5,.28);chirp(.008,.32,439,973,.45,0,.25,3.9);drops(.08,.29,10,.54);space(.38);
  },
  final(){layer('Surge',0,1.57,.8);layer('Cannon',.173,1.85,.71);body(112,.84,.39,.164);chirp(.032,.49,107,551,.49,0,.4,2);ping(.201,944,.45,.22);space(.39);},
  win(){layer('Cannon',0,1.69,.74);layer('Burst',.08,.81,.66);chirp(.021,.41,172,1307,.39,0,.23,2.8);drops(.063,.71,27,1);ping(.126,1157,.37,.47,-.3);ping(.23,1725,.42,.53,.36);space(.46);},
  lose(){layer('Burst',.013,.5,.98);chirp(0,.442,379,72,.59,0,.29);body(116,.9,.28);drops(.054,.47,7,.53);space(.39);},
  pass(){layer('Surge',0,2,.88,0,.153,.21);chirp(.008,.16,1520,349,.18,0,0,1.69);space(.12);},
  jump(){layer('Popper',0,.96,.85);chirp(.005,.145,215,564,.52,0,.13);drops(.015,.12,3,.47);},
  collect(){layer('Popper',0,1.45,.71);ping(.006,927,.49,.16);ping(.068,1612,.48,.22);drops(.043,.14,4,.48);},
  scope(){layer('Popper',0,1.54,.74);chirp(.003,.049,1330,830,.27,0,.18);},
  refill(){layer('Popper',0,1.8,.65);chirp(.009,.139,410,1090,.48);drops(.01,.18,5,.69);ping(.107,1263,.32,.138);},
  tick(){ping(.002,743,.51,.103);body(173,.36,.066);},
  tap(){layer('Popper',0,1.76,.86);chirp(.001,.067,485,764,.47,0,.17);}
};
for(const key of Object.keys(CUES)){
  cue=CUES[key];s=new Float32Array(frames(cue.length)*2);
  design[key]();
  // DC blocking, a soft transient bend and cosine end fades.
  let peak=.00001;
  for(const c of [0,1]){
    let last=0,x=0;
    for(let i=c;i<s.length;i+=2){
      x=.9969*x+s[i]-last;last=s[i];
      const fade=Math.min(1,(i-c)/55,(s.length-i)/Math.min(3550,s.length/3));
      s[i]=Math.tanh(1.08*x)*(.5-.5*Math.cos(fade*Math.PI));
      peak=Math.max(peak,Math.abs(s[i]));
    }
  }
  for(let i=0;i<s.length;i++)mix[frames(cue.at)*2+i]=s[i]*.845/peak;
}
const b=Buffer.alloc(44+mix.length*2);
b.write('RIFF',0);b.writeUInt32LE(b.length-8,4);b.write('WAVEfmt ',8);b.writeUInt32LE(16,16);
b.writeUInt16LE(1,20);b.writeUInt16LE(2,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*4,28);
b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(mix.length*2,40);
for(let i=0;i<mix.length;i++)b.writeInt16LE(Math.round(mix[i]*32767),44+i*2);
writeFileSync(dest,b,{flag:'wx'});console.log('Effects',Object.keys(CUES).length,PACK_TIME,'s');
