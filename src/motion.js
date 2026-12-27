import { clamp } from './court.js';

const RAD=Math.PI/180;
const valid=n=>Number.isFinite(n)&&Math.abs(n)<2100;
// All adapters use the same right-handed frame: X across the screen to the
// right, Y towards its upper edge and Z out through the face. Rates in deg/s.
// DeviceMotion.rotationRate uses a different axis order from deviceorientation.
export function tabletSample(event,angle=0,alternate=false){
  const rate=event.rotationRate;
  if(!rate||![rate.alpha,rate.beta,rate.gamma].every(valid))return null;
  const [x,y,z]=alternate?[rate.beta,rate.gamma,rate.alpha]:[rate.alpha,rate.beta,rate.gamma];
  const s=Math.sin(angle*RAD),c=Math.cos(angle*RAD);
  const g=event.accelerationIncludingGravity;
  const gravity=g&&[g.x,g.y,g.z].every(valid)&&Math.hypot(g.x,g.y,g.z)>2;
  // Core Motion reports downward gravity. Other device APIs report the
  // opposing specific force. Choose the normal facing the screen/upper edge.
  const u=gravity?g.x*s+g.y*c:1,v=gravity?g.z:0,sign=u+v<0?-1:1;
  return {x:x*c-y*s,y:x*s+y*c,z,up:u*sign,out:v*sign};
}

const stillThreshold=.54;
const quiet=v=>Math.sign(v)*Math.max(0,Math.abs(v)-stillThreshold)*clamp((Math.abs(v)-stillThreshold)/1.2,.09,1);

// Integrate at the input rate, drain once per rendered frame. No accumulated
// motion survives a hidden tab, a dialog, a missing report or a device swap.
export class MotionFilter {
  constructor(){
    this.up=.707;this.out=.707;
    this.calibrate();
  }
  calibrate(){
    this.bias=[0,0,0];
    this.calibrated=false;
    this.clear();
  }
  clear(){
    if(!this.calibrated){this.stable=0;this.totals=[0,0,0];}
    this.last=null;this.deltaX=0;this.deltaY=0;
    this.prevX=0;this.prevY=0;
  }
  push(s,now){
    if(!s||![s.x,s.y,s.z,s.up,s.out,now].every(Number.isFinite))return false;
    if(![s.x,s.y,s.z].every(valid))return false;
    const last=this.last;
    this.last=now;
    const dt=(now-last)/1000;
    if(last===null||dt<=0||dt>.10){
      if(!this.calibrated&&dt>.10){this.stable=0;this.totals.fill(0);}
      this.deltaX=this.deltaY=this.prevX=this.prevY=0;
      return true;
    }
    const n=Math.hypot(s.up,s.out);
    if(n>.03){
      const blend=this.calibrated?Math.min(1,dt*8):.42;
      this.up+=(s.up/n-this.up)*blend;
      this.out+=(s.out/n-this.out)*blend;
    }
    const {x,y,z}=s;
    if(!this.calibrated){
      if(Math.hypot(x,y,z)<5.7){
        this.stable+=dt;
        this.totals[0]+=x*dt;this.totals[1]+=y*dt;this.totals[2]+=z*dt;
        if(this.stable>=.68){
          this.bias=this.totals.map(v=>v/this.stable);
          this.calibrated=true;
        }
      }else{this.stable=0;this.totals.fill(0);}
      return true;
    }
    const pitch=x-this.bias[0],a=y-this.bias[1],b=z-this.bias[2];
    if(Math.hypot(pitch,a,b)<.47){
      this.bias[0]+=pitch*dt*.23;this.bias[1]+=a*dt*.23;this.bias[2]+=b*dt*.23;
    }
    // Project onto gravity instead of assuming a rigid vertical or flat grip.
    const yaw=-(a*this.up+b*this.out)/Math.max(.5,Math.hypot(this.up,this.out));
    const k=1-Math.exp(-dt*105);
    this.prevX+=(clamp(quiet(yaw),-520,520)-this.prevX)*k;
    this.prevY+=(clamp(quiet(pitch),-520,520)-this.prevY)*k;
    this.deltaX+=this.prevX*dt*RAD;
    this.deltaY+=this.prevY*dt*RAD;
    return true;
  }
  drain(now){
    const fresh=this.calibrated&&this.last!==null&&now-this.last<=130;
    const v=fresh?[clamp(this.deltaX,-.38,.38),clamp(this.deltaY,-.35,.35)]:[0,0];
    this.deltaX=this.deltaY=0;
    return v;
  }
}

export function applyMotion(control,[yaw,pitch],gain=1.6,flipX=false,flipY=false){
  const scale=clamp(gain,.3,4)*(control.scoped?.35:1);
  if(!Number.isFinite(yaw+pitch+scale))return;
  control.yaw+=clamp(yaw*scale*(flipX?-1:1),-.40,.40);
  control.pitch=clamp(control.pitch+clamp(pitch*scale*(flipY?-1:1),-.32,.32),-.83,.5);
}
