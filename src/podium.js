import * as T from '../vendor/three.module.js';
import { Toys } from './scenery.js';
import { Mochi } from './toy.js';

// Rotate a continuous rim, bowl and stem around the vertical axis. Weld the
// seam so that the moving reflection crosses the front without a hard edge.
function spunGold() {
  const section=[
    [0,.13],[.23,.13],[.25,.15],[.25,.19],[.234,.21],[.15,.22],[.083,.25],
    [.068,.29],[.069,.36],[.088,.394],[.141,.412],[.191,.447],[.228,.498],
    [.254,.562],[.269,.63],[.28,.735],[.29,.763],[.3,.776],[.3,.796],
    [.292,.805],[.265,.805],[.253,.788],[.246,.74],[.22,.635],[.20,.58],
    [.167,.526],[.09,.493],[0,.48]
  ];
  const pos=[],indices=[],sides=64;
  for(let row=0;row<section.length;row++){
    const [r,y]=section[row];
    for(let i=0;i<sides;i++){
      const a=i*Math.PI*2/sides;
      pos.push(r*Math.sin(a),y,r*Math.cos(a));
      if(!row)continue;
      const p=row*sides+i,q=row*sides+(i+1)%sides;
      indices.push(p-sides,q-sides,p,p,q-sides,q);
    }
  }
  const body=new T.BufferGeometry();
  body.setAttribute('position',new T.Float32BufferAttribute(pos,3));
  body.setIndex(indices);
  body.computeVertexNormals();
  return body;
}

function cup(){
  const metal=new T.MeshStandardMaterial({
    color:'#ffcd60',metalness:.89,roughness:.184,emissive:'#4b2b0a',emissiveIntensity:.31
  });
  const bowl=spunGold().toNonIndexed();
  const goldParts=[bowl];
  for(const side of [-1,1]) {
    const path=new T.CatmullRomCurve3([
      [.26,.708],[.402,.737],[.439,.685],[.423,.606],[.34,.536],[.22,.51]
    ].map(([x,y])=>new T.Vector3(side*x,y,0)));
    const handle=new T.TubeGeometry(path,28,.031,10,false).toNonIndexed();
    handle.deleteAttribute('uv');
    goldParts.push(handle);
  }
  const prize=new T.Mesh(T.mergeGeometries(goldParts),metal);
  prize.castShadow=true;
  const base=new Toys();
  base.add('disc','#293451',0,.071,0,.56,.138,.56);
  base.add('disc','#ffd049',0,.023,0,.575,.035,.575);
  base.add('round','#ffcf54',0,.088,.273,.243,.086,.023);
  base.add('drum','#fffce5',0,.626,.261,.237,.04,.237,Math.PI/2);
  base.add('drum','#12999b',0,.626,.283,.208,.02,.208,Math.PI/2);
  for(let i=0;i<5;i++){
    const a=Math.PI*i*.4;
    base.add('pennant','#ffdd65',.038*Math.sin(a),.626+.038*Math.cos(a),.30,.083,.104,.03,0,0,-a);
  }
  const enamel=base.build();
  enamel.material.metalness=.39;
  enamel.material.roughness=.31;
  prize.add(enamel);
  prize.position.set(0,0,.74);
  return prize;
}

export function podium(scene,contact) {
  const group=new T.Group();
  scene.add(group);
  const trophy=cup();
  group.add(trophy);
  const pair=[-1,1].map(side=>{
    const pet=new Mochi();
    const shade=contact.clone();
    shade.material=contact.material.clone();
    pet.root.position.x=side*.93;
    shade.position.x=pet.root.position.x;
    group.add(shade,pet.root);
    return {side,pet,shade};
  });
  const still=matchMedia('(prefers-reduced-motion:reduce)');
  let start;
  return {
    group,
    setPlayers(list){
      start=performance.now()*.001;
      trophy.visible=list[0].team===list[1].team;
      pair.forEach(({pet},i)=>{
        pet.setTeam(list[i].team);
        pet.setGun(list[i].gun);
        pet.setHat(list[i].hat);
        pet.setSuit(list[i].suit);
      });
    },
    pose(time){
      const age=still.matches?2.26:Math.max(0,time-start);
      for(const {side,pet,shade} of pair){
        const t=age+(side>0 ? .88 : 0);
        const phase=Math.max(0,age-(side>0 ? .37 : .13))%4.8;
        const leap=phase<.62?4*(phase/.62)*(1-phase/.62):0;
        const face=(side>0 ? .44 : -.145)+.044*Math.sin(2.4*t);
        pet.root.rotation.y=face;
        pet.bounce=leap*.216;
        pet.animate(t+.54,{idle:true,grounded:!leap});
        pet.parts.Helmet.rotation.y-=face*.89;
        pet.parts.Helmet.rotation.z=side*(.057+.068*Math.sin(2*t)+.14*leap);
        pet.parts.Paw.rotation.z+=leap*1.08;
        pet.parts.Blaster.rotation.x-=leap*.21;
        shade.rotation.set(-Math.PI/2,face,0,'YXZ');
        shade.material.uniforms.rise.value=pet.bounce;
      }
      trophy.rotation.y=.065*Math.sin(age*2.25);
    }
  };
}
