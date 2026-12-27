import * as T from '../vendor/three.module.js';
import { hash } from './court.js';
import { panoramaFront,weatherShader } from './radiance.js';

const black='#252c2e', steel='#738287', white='#e0dfcf', cable='#414240', rust='#b64927';
const yellow='#d69222';

// Portal crane, with a triangulated boom, a counterweight and a doubled
// hoist line. All the spars are baked into the same mesh as the quay.
function crane(t,lamps,x,sign,k) {
  const point=(a,b,c=0)=>[x+sign*a*k,2.04+b*k,-7+c*k];
  const box=(color,a,b,c,w,h,d)=>t.add('box',color,...point(a,b,c),w*k,h*k,d*k);
  const strut=(color,p,q,r)=>t.beam(color,point(...p),point(...q),r*k);
  for(const j of [-1,1])for(const m of [-1,1]){
    box(black,3.17*j,.69,2.75*m,2.53,1.38,1.38);
    box(rust,3.17*j,1.9,2.75*m,1.67,1.16,1.31);
    strut(rust,[3.17*j,2.18,2.75*m],[1.5*j,8.91,1.48*m],.72);
  }
  box(rust,0,8.6,0,6.8,1.15,5.62);
  t.add('rod',black,...point(0,9.58),4.88*k,1.17*k,4.88*k);
  box(white,-1,11.24,0,9.16,2.36,4.66);
  box(steel,-3.64,12.75,0,3.45,.89,4.58);
  box(black,-4.35,11.2,2.35,2.08,1.15,.12);
  box(yellow,2.8,12.61,2.43,2.19,2.9,1.76);
  box('#263f49',2.9,13.02,2.84,1.97,1.51,1.14);
  box(rust,2.8,14.1,2.43,2.45,.19,1.91);

  for(const side of [-1,1]) {
    strut(rust,[-4,12.9,side*1.77],[-1.9,20.72,side*.64],.26);
    strut(rust,[1.9,12.91,side*1.77],[-1.9,20.72,side*.64],.26);
    strut(cable,[-1.9,20.72,side*.59],[13.7,20.68,side*.67],.066);
    strut(cable,[-1.9,20.72,side*.59],[24.3,24.91,side*.68],.073);
    strut(black,[24.12+side*.195,24.,.1],[24.12+side*.195,12.19,.1],.049);
  }
  box(black,24.12,12.1,.1,1.11,1.45,.8);
  box(yellow,24.12,11.58,.1,1.19,.55,.86);
  box(black,24.12,10.92,.1,.38,.88,.47);
  const edge=(i,h)=>[2.53+i*1.82,12.36+i*.926+h*1.52,h?.0:.94];
  for(const side of [-1,1]){
    const p=(i,h)=>{const q=edge(i,h);q[2]*=side;return q;};
    strut(yellow,p(0,0),p(12,0),.19);
    for(let i=0;i<12;i++){
      strut(yellow,p(i,i%2),p(i+1,(i+1)%2),.105);
      if(i%2===0)strut(white,p(i,0),p(i,1),.066);
    }
  }
  strut(yellow,edge(0,1),edge(12,1),.24);
  box(rust,24.38,24.07,0,1.21,1.29,1.75);
  lamps.add('bead','#ff432c',...point(24.3,25.21),.46,.52,.46);
  lamps.add('bead','#ff4625',...point(-1.92,21.02),.49,.51,.49);
}

function freight(t,x,level,z,seed) {
  const colors=['#923d29','#656453','#254758','#9d9e93','#983a21','#286464'];
  const tint=colors[Math.floor(hash(31,seed)*colors.length)];
  const middle=3.35+level*2.58;
  t.add('box',tint,x,middle,z,11.98,2.56,2.45);
  for(const i of [-1,1]){
    t.add('box','#3a4140',x,middle+i*1.199,z+1.207,12,.161,.16);
    t.add('box',tint,x+i*5.93,middle,z+1.204,.18,2.57,.21);
  }
  for(let k=-7;k<=7;k++)t.add('box',tint,x+.733*k,middle,z+1.252,.34,2.27,.12);
  if(hash(seed,8)>.54)for(let i=0;i<3;i++)t.add('box',white,x-4.44+.37*i,middle,z+1.358,.22,1.21,.05,0,0,-.381);
}

function shed(t,lights,x,z,width) {
  const roof='#5f747a', siding='#979b92';
  t.add('box',siding,x,5.17,z,width,6.43,11.8);
  t.add('box',roof,x,8.45,z,width+.5,.37,12.71);
  t.add('box',steel,x,8.9,z,4,.77,3.4);
  t.add('box',black,x,9.33,z,4.08,.12,3.52);
  for(let j=-1;j<=1;j++){
    const bay=x+j*width*.32;
    t.add('box',black,bay,4.1,z+5.921,width*.248,4.08,.151);
    t.add('box',steel,bay,4.22,z+6.0,width*.223,3.85,.107);
    t.add('box',roof,bay,6.28,z+6.41,width*.281,.12,1.22);
    for(let i=0;i<5;i++){
      const q=bay+width*.052*(i-2);
      t.add('box',black,q,7.33,z+5.919,width*.05,1.04,.12);
      if(hash(i,45+j)>.42)lights.add('box','#ffc689',q,7.33,z+6.034,width*.043,.846,.064);
    }
  }
}

// The skyline is at infinity, while the breakwater is real geometry at
// 60 metres. This gives the harbour parallax as players move along the pier.
export function dockyard(scene,Toys) {
  const root=new T.Group();
  const t=new Toys(),lamps=new Toys();
  for(let section=-1;section<=1;section++){
    const dist=66;
    const arc=section*.904;
    const block=new Toys();
    block.add('box','#555a59',0,-.17,-6.2,65,4.16,12.4);
    block.add('box','#333a3c',0,-1.02,0,65,.825,.19);
    block.add('box','#b1ada1',0,1.87,0,65,.36,.61);
    for(let i=-7;i<=7;i++){
      const x=i*4;
      block.add('box','#464846',x,.4,.06,.099,2.92,.072);
      block.add('box',steel,x,2.625,-.39,.078,1.22,.078);
      if(i%2===0) {
        block.add('box',black,x,.22,.21,.65,2.87,.48);
        block.add('box',yellow,x,1.42,.472,.642,.206,.057);
        block.add('rod',black,x,2.19,-.78,.417,.45,.417);
        block.add('rod',yellow,x,2.413,-.78,.49,.1,.49);
      }
      if(i===-5||i===3){
        block.add('rod',steel,x,6.27,-2.9,.194,8.52,.194);
        block.add('box',black,x,10.54,-2.9,2.38,.153,.646);
        for(const j of [-1,1])block.add('box',white,x+j*.845,10.395,-2.9,.678,.235,.555);
      }
    }
    for(const y of [2.65,3.22])block.add('box',steel,0,y,-.39,60,.07,.07);
    const local=new Toys(),glow=new Toys();
    if(section===0) {
      crane(local,glow,3,1,.762);
      shed(local,glow,-16,-12,21.84);
      for(const [x,n] of [[-20,0],[-7.7,0],[17,0],[17,1]])freight(local,x,n,-2.81,8+x+n);
    } else if(section===1) {
      shed(local,glow,13,-11,28);
      for(const [x,n] of [[-22,0],[-22,1],[-9.8,0],[-9.8,1],[2.4,0]])freight(local,x,n,-3.1,27+x+n);
    } else {
      crane(local,glow,-4,-1,.526);
      for(const x of [-19,10,22.12])freight(local,x,0,-3.8,x+16);
    }
    for(const [batch,out] of [[block,t],[local,t],[glow,lamps]])for(const geo of batch.pieces) {
      geo.translate(0,0,-dist).rotateY(-arc);
      out.pieces.push(geo);
    }
  }
  const wall=t.build(false);
  wall.material.roughness=.62;wall.material.metalness=.18;
  wall.material.onBeforeCompile=shader=>{
    weatherShader(shader);
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      vec3 worn=coating(buildPoint*.099);
      float waterline=smoothstep(-.64,1.32,buildPoint.y);
      float wear=clamp((worn.r-.51)*2.95,-.53,.24);
      float overhang=1.-.32*(1.-smoothstep(.0,.98,abs(buildPoint.y-2.03)));
      diffuseColor.rgb*=max(.19,.91+wear-.31*salt)*mix(.35,1.,waterline)*overhang;
      roughnessFactor=.26+waterline*.39;
    `);
  };
  const bulbs=lamps.build(false,true);
  root.add(wall,bulbs);
  root.traverse(o=>o.layers.enable(1));
  scene.add(root);
  return index=>{
    root.rotation.y=2*Math.PI*(panoramaFront(index,false)-[.336,.122,.075][index]);
    bulbs.material.color.setScalar([.29,.99,2.64][index]);
  };
}
