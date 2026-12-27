import * as T from '../vendor/three.module.js';
import { PALETTE,clamp } from './court.js';

const SAMPLES=20,LIFE=.32;
const sideOffsets=[-1,1];

// A pair of tapered wakes follows each runner's actual trajectory. The
// samples are in world space, so turning the camera never moves the trail.
export class Wakes {
  constructor(scene,count=4){
    this.tracks=Array.from({length:count},()=>[]);
    const g=new T.BufferGeometry();
    const max=count*2*(SAMPLES-1)*6;
    this.xyz=new T.BufferAttribute(new Float32Array(max*3),3).setUsage(T.DynamicDrawUsage);
    this.style=new T.BufferAttribute(new Float32Array(max*3),3).setUsage(T.DynamicDrawUsage);
    g.setAttribute('position',this.xyz);
    g.setAttribute('wake',this.style);
    const m=new T.ShaderMaterial({
      transparent:true,depthWrite:false,side:T.DoubleSide,
      uniforms:{mint:{value:new T.Color(PALETTE[0])},peach:{value:new T.Color(PALETTE[1])}},
      vertexShader:`
        attribute vec3 wake;
        varying vec3 trail;
        void main(){
          trail=wake;
          gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
        }`,
      fragmentShader:`
        uniform vec3 mint,peach;
        varying vec3 trail;
        void main(){
          float edge=abs(trail.x);
          float center=(1.-smoothstep(.03,.6,edge));
          vec3 tint=mix(mint,peach,trail.z);
          vec3 foam=mix(tint,vec3(.95,1.,1.),center*.59);
          gl_FragColor=vec4(foam,trail.y*(1.-smoothstep(.43,1.,edge))*(.46+.45*center));
          #include <colorspace_fragment>
        }`
    });
    this.mesh=new T.Mesh(g,m);
    this.mesh.frustumCulled=false;
    this.mesh.renderOrder=1;
    this.mesh.visible=false;
    scene.add(this.mesh);
  }
  update(players,time,localId=0) {
    let count=0;
    const vertex=(q,side,edge,team)=>{
      const f=clamp(1-(time-q.time)/LIFE,0,1);
      const spread=q.diving?.24+(1-f)*.44:.225;
      const width=(q.diving?.118:.088)*f;
      const u=side*spread+edge*width;
      const y=q.y+(q.diving?.07:.235+edge*width);
      this.xyz.setXYZ(count,q.x+u*q.cos,y,q.z+u*q.sin);
      this.style.setXYZ(count++,edge,f*f,team);
    };
    for(const p of players){
      const color=p.individual?Number(p.id!==localId):p.team;
      const track=this.tracks[p.id],last=track.at(-1);
      if(p.dead>0||last&&Math.hypot(p.x-last.x,p.y-last.y,p.z-last.z)>3.4)track.length=0;
      while(track.length&&track[0].time<time-LIFE)track.shift();
      const fast=p.diving&&p.speed>4||!p.grounded&&(p.speed>5||Math.abs(p.vy)>7)||p.rush>0&&p.speed>2;
      if(p.dead<=0&&fast&&(!last||time-last.time>.013)){
        const moved=last&&Math.hypot(p.x-last.x,p.z-last.z)>.025;
        const a=moved?Math.atan2(p.x-last.x,last.z-p.z):p.yaw;
        if(last&&(time-last.time>.099||Math.cos(a)*last.cos+Math.sin(a)*last.sin<-.2))track.length=0;
        if(track.length>=SAMPLES)track.shift();
        track.push({x:p.x,y:p.y,z:p.z,time,cos:Math.cos(a),sin:Math.sin(a),diving:p.diving});
      }
      for(let i=1;i<track.length;i++)for(const side of sideOffsets){
        const prev=track[i-1],next=track[i];
        vertex(prev,side,-1,color);vertex(next,side,-1,color);vertex(prev,side,1,color);
        vertex(prev,side,1,color);vertex(next,side,-1,color);vertex(next,side,1,color);
      }
    }
    this.mesh.visible=count>0;
    if(count>0){
      this.mesh.geometry.setDrawRange(0,count);
      this.xyz.needsUpdate=this.style.needsUpdate=true;
    }
  }
}
