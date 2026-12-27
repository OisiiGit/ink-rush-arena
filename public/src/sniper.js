import {WIDTH,LENGTH,RADIUS,road,solidAt,clamp} from './court.js';

export const BOLT_TIME=1.12;
export const SNIPER_EYE=1.02;
const botDelay=[2.15,1.55,1.19];
export const boltDelay=(bot,level=1)=>BOLT_TIME*(bot?botDelay[level]:1);

// Trace the same eye ray used to place the reticle. Fixed-distance samples
// are finer than the thinnest slab and independent of render and network rate.
export function trace(match,p,yaw=p.yaw,pitch=p.pitch){
  const dx=Math.sin(yaw)*Math.cos(pitch),dz=-Math.cos(yaw)*Math.cos(pitch),dy=Math.sin(pitch);
  const y0=p.y+SNIPER_EYE;
  let x=p.x,y=y0,z=p.z;
  let target=null,range=54;
  for(const q of match.players){
    if(q.colorId===p.colorId||q.dead>0||q.shield>0)continue;
    // Intersect a vertical hit cylinder, including diving opponents.
    const a=dx*dx+dz*dz,b=(q.x-p.x)*dx+(q.z-p.z)*dz;
    const c=(q.x-p.x)**2+(q.z-p.z)**2-(RADIUS+.085)**2;
    const disc=b*b-a*c;
    if(disc<0)continue;
    const s=Math.sqrt(disc);
    let enter=Math.max(.04,(b-s)/a),exit=(b+s)/a;
    const low=q.y-.065,high=q.y+(q.diving?.36:1.63);
    if(Math.abs(dy)<1e-5){if(y0>high||y0<low)continue;}
    else{
      const f=(low-y0)/dy,h=(high-y0)/dy;
      enter=Math.max(enter,Math.min(f,h));
      exit=Math.min(exit,Math.max(f,h));
    }
    if(enter>exit||enter>=range)continue;
    range=enter;target=q;
  }
  const steps=Math.ceil(range/.08);
  for(let i=1;i<=steps;i++){
    const t=range*i/steps;
    x=p.x+dx*t;y=y0+dy*t;z=p.z+dz*t;
    if(Math.abs(x)>WIDTH*.5||Math.abs(z)>LENGTH*.5||solidAt(x,y,z,.012)){
      target=null;break;
    }
  }
  return {x,y,z,target};
}

export function snipe(match,p) {
  const level=match.options?.difficulty??1;
  const spread=p.bot?[.13,.072,.036][level]:0;
  const {x,y,z,target}=trace(match,p,p.yaw+(Math.random()-.5)*2*spread,p.pitch+(Math.random()-.5)*spread);
  p.reload=boltDelay(p.bot,level);
  p.fired++;
  p.ink=0;
  match.emit('snipe',x,y,z,p.team,p.id);
  const h=road(x,z,y);
  if(y-h<1.62)match.splash(p,x,z,1.06,h);
  match.splash(p,p.x,p.z,.72);
  if(target)match.hit(target,p,100);
}
export function boltCharge(p){return clamp(1-p.reload/BOLT_TIME,0,1);}
