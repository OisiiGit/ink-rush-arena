import * as T from '../vendor/three.module.js';
import { WIDTH, LENGTH, COLS, ROWS, CELL } from './court.js';

// Two samples per owned cell in each direction. H is height in metres.
// This is a visual field only. Its waves have no influence on ownership,
// movement, projectiles, score, or packets sent to the other players.
const W=COLS*2,H=ROWS*2,DX=CELL*.5;
const step=1/48;
const speed=3.46;
const courant2=(speed*step/DX)**2; // < 1/2 for the five-point stencil
const decay=.882;

export class LiquidWaves {
  constructor() {
    this.height=new Float32Array(W*H);
    this.previous=new Float32Array(W*H);
    this.pixels=new Uint8Array(4*W*H);
    this.texture=new T.DataTexture(this.pixels,W,H);
    this.texture.magFilter=this.texture.minFilter=T.LinearFilter;
    this.time=0;
    this.life=0;
    this.clear();
  }
  clear() {
    this.previous.fill(0);
    this.height.fill(0);
    this.pixels.fill(128);
    this.texture.needsUpdate=true;
    this.life=0;
  }
  impact(x,z,size=.34,depth=.016) {
    const col=(x+WIDTH*.5)/DX-.5,row=(z+LENGTH*.5)/DX-.5;
    const radius=size/DX,inv=1/(radius*radius);
    const x0=Math.max(1,Math.ceil(col-radius)),x1=Math.min(W-2,Math.floor(col+radius));
    const y0=Math.max(1,Math.ceil(row-radius)),y1=Math.min(H-2,Math.floor(row+radius));
    // A depression surrounded by a low raised rim. Adding impulses rather
    // than replacing them lets intersecting waves interfere.
    for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++) {
      const t=((i-col)**2+(j-row)**2)*inv;
      if(t>=1)continue;
      this.previous[j*W+i]+=depth*(1-t)**2*(1-4*t);
    }
    this.life=1.42;
  }
  update(dt,ownership) {
    if(this.life<=0)return;
    this.life-=dt;
    if(this.life<=0){this.clear();return;}
    this.time+=Math.min(dt,.095);
    if(this.time<step)return;
    while(this.time>=step) {
      this.time-=step;
      const p=this.height,q=this.previous;
      for(let j=1;j<H-1;j++) {
        const cell=(j>>1)*COLS;
        for(let x=1,i=j*W+1;x<W-1;x++,i++) {
          if(!ownership[cell+(x>>1)]){q[i]=0;continue;}
          const h=p[i];
          const lap=p[i+1]+p[i-1]+p[i+W]+p[i-W]-4*h;
          const next=h+(h-q[i])*decay+courant2*lap;
          q[i]=Math.max(-.081,Math.min(.081,next));
        }
      }
      this.previous=p;
      this.height=q;
    }
    const p=this.height,buf=this.pixels;
    // Match the UV origin of the ground. Only write packed derivatives
    // once per displayed frame, even after multiple integration steps.
    for(let j=1;j<H-1;j++)for(let i=j*W+1,k=4*((H-1-j)*W+1);i<(j+1)*W-1;i++,k+=4){
      buf[k]=Math.max(0,Math.min(255,128+(p[i-1]-p[i+1])*1536));
      buf[k+1]=Math.max(0,Math.min(255,128+(p[i+W]-p[i-W])*1536));
      buf[k+2]=Math.max(0,Math.min(255,128+p[i]*3100));
    }
    this.texture.needsUpdate=true;
  }
  dispose(){this.texture.dispose();}
}
