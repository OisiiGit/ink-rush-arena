import * as T from '../vendor/three.module.js';
import { PALETTE,road } from './court.js';
import { Toys } from './scenery.js';
import { SNIPER_EYE } from './sniper.js';

const tau=2*Math.PI;
const silver='#fff5e5',gold='#ffc133',edge='#ffe595',ruby='#e53867';
function crown(){
  const group=new T.Group(),t=new Toys();
  // Fold the lip into six points, down to a full rounded enamel band.
  const points=[],uv=[],indices=[];
  for(let i=0;i<=96;i++){
    const a=tau*i/96,s=Math.sin(a),c=Math.cos(a);
    const tip=Math.pow(.5+.5*Math.cos(a*6),2.1);
    points.push(.395*s,-.16,.395*c,(.435+.082*tip)*s,.04+.25*tip,(.435+.082*tip)*c);
    uv.push(i/96,0,i/96,1);
    if(i<96){const l=i*2;indices.push(l,l+2,l+1,l+1,l+2,l+3);}
  }
  const lip=new T.BufferGeometry();
  lip.setAttribute('position',new T.Float32BufferAttribute(points,3));
  lip.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  lip.setIndex(indices);lip.computeVertexNormals();
  const mesh=new T.Mesh(lip,new T.MeshStandardMaterial({color:gold,side:T.DoubleSide,metalness:.73,roughness:.22,emissive:'#6c3003'}));
  group.add(mesh);
  t.add('drum','#9a4c17',0,-.158,0,.8,.147,.8);
  t.add('drum',ruby,0,-.139,0,.81,.097,.81);
  for(const y of [-.216,-.089])t.add('hoop',edge,0,y,0,.88,.88,.6,Math.PI/2);
  for(let i=0;i<6;i++){
    const a=tau*i/6,x=Math.sin(a),z=Math.cos(a);
    t.add('ball',edge,.515*x,.266,.515*z,.113,.113,.113);
    t.add('round',silver,.421*x,.024,.421*z,.137,.137,.056,0,a,Math.PI/4);
    t.add('case',i%2?ruby:'#00bfde',.445*x,.025,.445*z,.095,.095,.061,0,a,Math.PI/4);
    t.add('nut',silver,.409*Math.sin(a+.52),-.14,.409*Math.cos(a+.52),.056,.056,.056);
  }
  const trim=t.build(false);
  trim.material.metalness=.35;trim.material.roughness=.24;
  group.add(trim);
  return group;
}

function jewelPool(scene){
  // Twin faceted caps and a three-band bevel. Duplicate the corners to
  // keep hard edges so each facet catches a different piece of the sky.
  const vertices=[];
  const point=(i,k,z)=>{
    const a=i*tau/10,r=i%2?.23:.46;
    return [Math.sin(a)*r*k,Math.cos(a)*r*k,z];
  };
  for(const sign of [1,-1])for(let i=0;i<10;i++){
    const face=(a,b,c)=>vertices.push(...a,...(sign===1?c:b),...(sign===1?b:c));
    const cap=point(i,.835,.089*sign),next=point(i+1,.835,.089*sign);
    face([0,0,.178*sign],cap,next);
    for(const [k1,k2,z1,z2] of [[.835,.97,.089,.062],[.97,1,.062,.032],[1,1,.032,0]]){
      const a=point(i,k1,z1*sign),b=point(i+1,k1,z1*sign);
      const c=point(i+1,k2,z2*sign),d=point(i,k2,z2*sign);
      face(a,d,c);face(a,c,b);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(vertices,3));g.computeVertexNormals();
  const m=new T.MeshStandardMaterial({roughness:.215,metalness:.58,emissive:'#46220c'});
  const jewels=new T.InstancedMesh(g,m,24),dummy=new T.Object3D(),color=new T.Color();
  jewels.userData.poseKeys=[];
  const halo=new T.InstancedMesh(new T.TorusGeometry(.56,.022,6,44),
    new T.MeshBasicMaterial({color:0xffffff,transparent:true,opacity:.95}),24);
  for(const obj of [jewels,halo]){
    obj.count=0;obj.frustumCulled=false;
    obj.instanceMatrix.setUsage(T.DynamicDrawUsage);
    scene.add(obj);
  }
  return (stars,t)=>{
    let n=0;
    for(const [i,a] of stars.entries()){
      if(a.cool>0)continue;
      const phase=t*2+i*5,scale=(a.worth===3?1.33:1)*(a.life>=0&&a.life<1?.84+.16*Math.sin(t*20):1);
      color.set(a.worth===3?'#ffb817':'#affffc').multiplyScalar(1.46);
      dummy.position.set(a.x,a.y+.84+.106*Math.cos(phase*1.8),a.z);
      dummy.scale.setScalar(scale);
      dummy.rotation.set(.12*Math.sin(phase),phase,.12,'YXZ');
      jewels.userData.poseKeys[n]=Math.round(a.x*1000)*65536+Math.round(a.z*1000);
      dummy.updateMatrix();jewels.setMatrixAt(n,dummy.matrix);jewels.setColorAt(n,color);
      dummy.rotation.set(.13*Math.cos(phase),phase*.6,.4,'YXZ');dummy.updateMatrix();
      halo.setMatrixAt(n,dummy.matrix);halo.setColorAt(n,color);n++;
    }
    for(const obj of [jewels,halo]){
      obj.count=n;obj.instanceMatrix.needsUpdate=true;
      if(obj.instanceColor)obj.instanceColor.needsUpdate=true;
    }
  };
}

function dial(zone,isThrone,scene){
  const segments=140,pos=[],indices=[],uv=[];
  for(let i=0;i<=segments;i++){
    const a=tau*i/segments;
    const x=zone.x+Math.cos(a)*zone.radius,z=zone.z+Math.sin(a)*zone.radius;
    const y=road(x,z,zone.y+.5)+.045;
    for(const [k,h] of [[.872,0],[1,0],[1,.95]]){
      const u=zone.x+(x-zone.x)*k,v=zone.z+(z-zone.z)*k;
      pos.push(u,k===1?y+h:road(u,v,zone.y+.5)+.068,v);
      uv.push(i/segments,k<1?-.52:h);
    }
    if(i<segments)for(const j of [i*3,i*3+1])indices.push(j,j+1,j+3,j+3,j+1,j+4);
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  geometry.setIndex(indices);
  const tint=new T.Color(gold);
  const material=new T.ShaderMaterial({
    uniforms:{tint:{value:tint},time:{value:0}},
    transparent:true,depthWrite:false,side:T.DoubleSide,
    vertexShader:`varying vec2 coord; void main(){coord=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      varying vec2 coord;
      uniform vec3 tint;
      uniform float time;
      void main(){
        float u=coord.x,y=coord.y;
        float line=1.-smoothstep(.055,.095,abs(y));
        float band=step(.22,fract(u*36.-time*.39))*smoothstep(-.52,-.42,y)*(1.-smoothstep(-.35,-.29,y));
        float shaft=pow(1.-clamp(y,0.,1.),2.)*(.32+.066*cos(24.*y-time*5.));
        float arrow=1.-smoothstep(.06,.105,abs(fract(u*12.)-.5));
        float opacity=y<0.?max(max(line,band),.13):min(.98,shaft+line+arrow*(1.-smoothstep(.05,.44,y)));
        gl_FragColor=vec4(tint*1.36+line*.33,opacity);
        #include <colorspace_fragment>
      }`
  });
  scene.add(new T.Mesh(geometry,material));
  let marker;
  if(isThrone){
    marker=crown();
    marker.scale.setScalar(1.48);
  }else{
    const c=document.createElement('canvas');c.width=c.height=192;
    const g=c.getContext('2d');
    g.beginPath();g.arc(96,96,87,0,tau);
    g.fillStyle='#092236';g.fill();g.lineWidth=10;g.strokeStyle='#fff';g.stroke();
    g.font='1000 126px Nunito, sans-serif';g.textAlign='center';g.fillStyle='white';
    g.fillText(zone.label,96,141);
    const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;
    marker=new T.Sprite(new T.SpriteMaterial({map,transparent:true,depthWrite:false}));
    marker.scale.set(1.19,1.19,1);
  }
  scene.add(marker);
  return (z,t)=>{
    tint.set(PALETTE[z.control]||(z.control===2?silver:gold));
    material.uniforms.time.value=t;
    if(isThrone)marker.rotation.set(.09,t*1.23,.12,'YXZ');
    else marker.material.color.copy(tint);
    marker.position.set(z.x,z.y+2.77+.13*Math.sin(t*2.9),z.z);
  };
}

function beams(scene,id,solo){
  const pool=[],dummy=new T.Object3D(),tint=new T.Color(),start=new T.Vector3(),end=new T.Vector3();
  const mesh=new T.InstancedMesh(new T.CylinderGeometry(1,1,1,8,1,true).rotateX(Math.PI/2),
    new T.MeshBasicMaterial({transparent:true,opacity:.93,depthWrite:false,blending:T.AdditiveBlending}),48);
  mesh.frustumCulled=false;mesh.count=0;
  scene.add(mesh);
  return {
    fire(e,p){
      if(!p)return;
      pool.push({x:p.x,y:p.y+SNIPER_EYE,z:p.z,team:solo?Number(p.id!==id):p.team,e,ttl:.22});
      if(pool.length>16)pool.shift();
    },
    tick(dt){
      let n=0;
      for(let i=pool.length-1;i>=0;i--){
        const b=pool[i];b.ttl-=dt;
        if(b.ttl<=0){pool.splice(i,1);continue;}
        const ratio=b.ttl/.22;
        start.set(b.x,b.y,b.z);
        end.set(b.e.x,b.e.y,b.e.z);
        const length=start.distanceTo(end);
        if(length<.05)continue;
        start.lerp(end,Math.min(.58,.69/length));
        dummy.position.copy(start).lerp(end,.5);dummy.lookAt(end);
        for(const [width,strength] of [[.018,1],[.051,.55],[.093,.16]]){
          const r=width*ratio;
          dummy.scale.set(r,r,start.distanceTo(end));dummy.updateMatrix();
          mesh.setMatrixAt(n,dummy.matrix);
          mesh.setColorAt(n++,tint.set(strength===1?'white':PALETTE[b.team]).multiplyScalar(strength*ratio));
        }
      }
      mesh.count=n;mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;
    }
  };
}

export class Beacons {
  constructor(scene,rule,id){
    this.scene=scene;
    if(rule.goal==='stars')this.gems=jewelPool(scene);
    if(rule.sniper)this.rays=beams(scene,id,rule.solo);
  }
  draw(match,t,dt){
    if(!this.dials)this.dials=match.zones.map(zone=>dial(zone,match.rule.goal==='hold',this.scene));
    this.dials.forEach((animate,i)=>animate(match.zones[i],t));
    this.gems?.(match.stars,t);
    this.rays?.tick(dt);
  }
}
