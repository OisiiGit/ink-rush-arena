import { WIDTH,LENGTH,solidAt } from './court.js';
import { GUNS } from './gear.js';

export const BOMB_SPLASH=3.55;

// Use the same semi-implicit integration for the host and the landing guide.
// This test only knows the stage. A moving opponent can intercept the bomb.
export function fly(b,dt){
  const x=b.x,y=b.y,z=b.z;
  b.life-=dt;
  b.vy-=(b.bomb?17.5:GUNS[b.gun].gravity)*dt;
  b.x+=b.vx*dt;
  b.y+=b.vy*dt;
  b.z+=b.vz*dt;
  if(Math.abs(b.x)>WIDTH/2||Math.abs(b.z)>LENGTH/2||b.life<=0)return false;
  if(!solidAt(b.x,b.y,b.z,.075))return true;
  // Refine the first contact so a fast downward hit doesn't end inside
  // a beam and get classified as a shot against the underside.
  const dx=b.x-x,dy=b.y-y,dz=b.z-z;
  let low=0,high=1;
  for(let i=0;i<6;i++){
    const f=(low+high)*.5;
    if(solidAt(x+f*dx,y+f*dy,z+f*dz,.075))high=f;
    else low=f;
  }
  b.x=x+high*dx;b.y=y+high*dy;b.z=z+high*dz;
  return false;
}

export function landing(shot,step){
  const to={...shot};
  for(let count=0;count<90;count++)if(!fly(to,step))break;
  return to;
}
