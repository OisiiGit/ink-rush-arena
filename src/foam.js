import * as T from '../vendor/three.module.js';
import { PALETTE, road } from './court.js';

export function bubbleShield(team) {
  const sphere=new T.SphereGeometry(1,30,20);
  const material=new T.ShaderMaterial({
    uniforms:{tint:{value:new T.Color(PALETTE[team])},time:{value:0}},
    transparent:true,depthWrite:false,
    vertexShader:`
      varying vec3 n;
      varying vec3 eye;
      void main(){
        n=normalMatrix*normal;
        vec4 pos=modelViewMatrix*vec4(position,1.);
        eye=-pos.xyz;
        gl_Position=projectionMatrix*pos;
      }`,
    fragmentShader:`
      uniform vec3 tint;
      uniform float time;
      varying vec3 n;
      varying vec3 eye;
      void main() {
        vec3 N=normalize(n);
        float edge=pow(1.-max(0.,dot(N,normalize(eye))),2.);
        float shine=smoothstep(.979,.985,dot(N,normalize(vec3(-.49,.55,.61))));
        shine+=smoothstep(.995,.997,dot(N,normalize(vec3(-.18,.76,.71))));
        float line=smoothstep(.975,.99,sin(N.y*8.+time*2.1));
        vec3 c=mix(tint,vec3(.81,1.,.98),edge*.86+.06*line);
        c=mix(c,vec3(1.),shine);
        gl_FragColor=vec4(c,clamp(.043+edge*.92+shine*.74+line*.065,0.,.94));
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(sphere,material);
  mesh.renderOrder=3;
  return mesh;
}

// Expanding outlines drape over the real ramps instead of intersecting them.
const STEPS=42;
const sin=[],cos=[];
for(let i=0;i<=STEPS;i++){
  sin.push(Math.sin(i*Math.PI*2/STEPS));
  cos.push(Math.cos(i*Math.PI*2/STEPS));
}
export class FoamRings {
  constructor(scene){
    this.next=0;
    this.items=Array.from({length:18},()=>{
      const geometry=new T.RingGeometry(.68,1,STEPS);
      const pos=geometry.attributes.position;
      pos.setUsage(T.DynamicDrawUsage);
      const material=new T.MeshBasicMaterial({transparent:true,depthWrite:false,side:T.DoubleSide});
      const mesh=new T.Mesh(geometry,material);
      mesh.visible=false;
      mesh.frustumCulled=false;
      scene.add(mesh);
      return {mesh,pos,time:0,duration:0};
    });
  }
  emit(x,z,team,radius,duration,thin=false,y=0){
    const item=this.items[this.next];
    this.next=(this.next+1)%this.items.length;
    Object.assign(item,{x,z,y:road(x,z,y),radius,thin,duration,time:0});
    item.mesh.visible=true;
    item.mesh.material.color.set(PALETTE[team]).lerp(new T.Color(0xffffed),thin?.6:.37);
  }
  update(dt){
    for(const p of this.items){
      if(!p.mesh.visible)continue;
      p.time+=dt;
      if(p.time>=p.duration){p.mesh.visible=false;continue;}
      const t=p.time/p.duration;
      const size=p.radius*(1-.78*(1-t)**2);
      const width=(p.thin?.055:.204)*(1-.68*t);
      p.mesh.material.opacity=(1-t)*(p.thin?.83:.94);
      for(let band=0;band<2;band++)for(let k=0;k<=STEPS;k++) {
        const r=band?size:Math.max(.02,size-width);
        const x=p.x+r*cos[k],z=p.z+r*sin[k];
        let y=road(x,z,p.y+.88*r);
        if(Math.abs(y-p.y)>.92*r+.12)y=p.y;
        p.pos.setXYZ(band*(STEPS+1)+k,x,y+.033,z);
      }
      p.pos.needsUpdate=true;
    }
  }
}
