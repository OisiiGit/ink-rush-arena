import * as T from '../vendor/three.module.js';
import { CELL,WIDTH,LENGTH,decks,deckHeight,hash,SLAB,stage,light } from './court.js';

const iron='#25323b',dark='#152229',aluminium='#afb7b5',amber='#edab2c',white='#eeeada';
import { venue } from './venues.js';

// Project both surfaces into the same world coordinates. Their ink maps and
// simulation buffers are independent, even in a vertically overlapping cell.
export function upperSurface() {
  const pieces=[];
  for(const d of decks){
    const g=new T.PlaneGeometry(d.w,d.d,d.w/CELL,d.d/CELL);
    g.rotateX(-Math.PI/2);g.translate(d.x,0,d.z);
    const {position:p,uv}=g.attributes;
    for(let i=0;i<p.count;i++){
      const x=p.getX(i),z=p.getZ(i);
      p.setY(i,deckHeight(d,x,z));uv.setXY(i,.5+x/WIDTH,.5-z/LENGTH);
    }
    g.computeVertexNormals();
    pieces.push(g);
  }
  const surface=T.mergeGeometries(pieces);
  pieces.forEach(g=>g.dispose());
  return surface;
}

export function upperMarkings(g) {
  const line=(x,z,w,d,c)=>{g.fillStyle=c;g.fillRect(x,z,w,d);};
  line(-15,-21,30,42,'#717674');
  for(const b of decks){
    const cross=b.ramp?!!b.dx:b.w>b.d&&stage!==2;
    const len=cross?b.w:b.d,w=cross?b.d:b.w;
    const count=Math.ceil(len/2.1),stride=len/count;
    const cols=Math.ceil(w/2.8);
    g.save();g.translate(b.x,b.z);
    if(cross)g.rotate(Math.PI/2);
    if((cross?-b.x:b.z)<0)g.rotate(Math.PI);
    g.beginPath();g.rect(-w/2,-len/2,w,len);g.clip();
    for(let j=0;j<count;j++)for(let i=0;i<cols;i++){
      const x=-w/2+i*w/cols,z=-len/2+j*stride;
      const v=Math.round(119+hash(i*5,j+stage)*23);
      line(x,z,w/cols,stride,'rgb('+(v+3)+','+v+','+(v-4)+')');
      line(x,z,.015,stride,'#2b3437');line(x,z,w/cols,.021,'#343f41');
      line(x,z+.021,w/cols,.016,'#bfbfb8');
      for(const side of [.11,w/cols-.11])for(const t of [.10,stride-.1]){
        line(x+side-.03,z+t-.03,.06,.06,'#494c4b');
      }
    }
    for(const side of [-1,1]){
      const edge=side*(w/2-.19);
      line(edge-.168,-len/2,.336,len,'#242d33');
      line(edge-.121,-len/2,.242,len,light===2?'#fad03a':'#edaf3a');
      line(edge-side*.353-.034,-len/2,.068,len,'#f9f5e7');
      for(let j=0;j<len*1.55;j++){
        const z=-len/2+j*.65;
        line(edge-.14,z,.28,.12,'#34393a');
        if(j%3===0)line(edge-side*.287-.05,z,.10,.27,'#e3e9e6');
      }
    }
    if(b.ramp) {
      const tone=stage>=3?venue(stage).accent:cross?'#116c76':'#c76021';
      for(const side of [-1,1]){
        line(side*(w*.5-.81)-.085,-len/2,.17,len,tone);
      }
      // Directional grip tape. Leave a wide unmarked shot lane.
      for(let j=0;j<2;j++)for(let k=0;k<3;k++){
        const z=(j-.5)*len*.47+(k-1)*.48;
        g.beginPath();g.moveTo(-.88,z+.29);g.lineTo(0,z-.11);g.lineTo(.88,z+.29);
        g.lineWidth=.27;g.strokeStyle='#666560';g.stroke();
        g.lineWidth=.207;g.strokeStyle=k===0?'#ffd64a':'#fff9e6';g.stroke();
      }
    }else{
      if(stage===0){
        g.beginPath();g.arc(0,0,1.9,0,Math.PI*2);g.strokeStyle='#fff6db';g.lineWidth=.068;g.stroke();
      }
      g.fillStyle='#f7f3df';g.font='900 1.20px Arial';g.textAlign='center';g.textBaseline='middle';
      g.fillText(String(stage+1).padStart(2,'0'),0,-.32);
      g.font='900 .38px Arial';g.fillText(stage>=3?venue(stage).code.split('').join(' '):['H I G H   L I N E','T W I N   S P A N','S K Y   D O C K'][stage],0,.55,w-.9);
      if(stage===1){
        for(let i=-4;i<=4;i++)line(2.05,i*1.13-.23,.29,.46,'#ffd331');
      }
      if(stage===2&&w>10)for(const side of [-1,1]){
        g.strokeStyle='#f3df8e';g.lineWidth=.062;
        g.beginPath();g.arc(3.15*side,0,1.67,0,Math.PI*2);g.stroke();
        for(let k=0;k<16;k++){
          const a=k*Math.PI/8;
          line(3.15*side+Math.cos(a)*1.50-.06,Math.sin(a)*1.5-.055,.12,.11,'#fff8cd');
        }
      }
    }
    g.restore();
  }
}

export function pylon(t,decals,b) {
  const {x,y,z,w,d,h}=b,accent=venue(stage).accent;
  const cy=y+h/2;
  t.add('case',iron,x,cy,z,w*.94,h,d*.94);
  for(const sign of [-1,1]){
    for(const other of [-1,1]){
      t.add('box',aluminium,x+sign*(w/2-.055),cy,z+other*(d/2-.055),.095,h,.095);
    }
    for(const axis of [0,1]){
      const len=axis?d:w;
      const yaw=axis?sign*Math.PI/2:sign<0?Math.PI:0;
      const coord=(v,q)=>[x+(axis?sign*(w/2+q):0),y+v,z+(axis?0:sign*(d/2+q))];
      t.add('box',accent,...coord(h*.56,-.029),len-.19,h-.93,.084,0,yaw);
      for(const v of [.43,h-.45])t.add('box',iron,...coord(v,0),len-.1,.08,.088,0,yaw);
      decals.add(8,...coord(.75,.018),len-.17,.27,yaw);
      decals.add(13,...coord(h-.84,.017),len*.52,.26,yaw);
      t.add('case',dark,...coord(1.31,.021),len*.541,.167,.052,0,yaw);
      t.add('box',white,...coord(1.31,.053),len*.442,.068,.012,0,yaw);
    }
  }
  for(const v of [.158,h-.159]){
    t.add('case','#596469',x,y+v,z,w+.057,.31,d+.06);
    t.add('box',amber,x,y+v,z,w+.07,.085,d+.068);
  }
}

function rampPanels(t,b) {
  const cross=!!b.dx;
  const w=cross?b.w:b.d,depth=cross?b.d:b.w;
  // Vertical structural fins sit just inside a continuous sloped steel skin.
  const count=Math.ceil(w/.37);
  for(let i=0;i<count;i++){
    const step=w/count,u=(i+.5)*step-w*.5;
    const x=b.x+(cross?u:0),z=b.z+(cross?0:u);
    const h=Math.max(.02,deckHeight(b,x,z)-.17);
    t.add('box',i%2?'#586368':'#566065',x,h/2-.05,z,cross?step+.007:depth-.06,h+.1,cross?depth-.06:step+.007);
    if(i%3===1&&h>.33)for(const side of [-1,1]){
      const px=x+(cross?0:side*depth*.5),pz=z+(cross?side*depth*.5:0);
      t.add('box',iron,px,h/2,pz,.088,h,.088);
      t.add('box',amber,px,.25,pz,.10,.16,.10);
      t.add('box',aluminium,px,h-.07,pz,.135,.12,.135);
    }
  }
}

// These meshes share the same marine-grade material and draw call as cargo.
export function trusses(t,decals) {
  for(const b of decks) {
    const accent=venue(stage).accent;
    const slope=Math.hypot(b.dx,b.dz);
    const pitch=-Math.atan(b.dz),roll=Math.atan(b.dx);
    const correction=Math.hypot(1,slope);
    const h=SLAB-.085;
    const w=b.w*Math.hypot(1,b.dx),d=b.d*Math.hypot(1,b.dz);
    t.add('box',iron,b.x,b.y-SLAB*.5,b.z,w,h/correction,d,pitch,0,roll);
    if(b.ramp)rampPanels(t,b);
    for(const axis of [0,1]){
      const run=axis?b.d:b.w,width=axis?b.w:b.d;
      if(b.ramp&&(axis?b.dx:b.dz))continue;
      const many=Math.ceil(run/1.56),step=run/many;
      for(const sign of [-1,1]){
        const point=(along,down,out)=>{
          const x=b.x+(axis?sign*(width/2+out):along);
          const z=b.z+(axis?along:sign*(width/2+out));
          return [x,deckHeight(b,x,z)-down,z];
        };
        const strip=(c,u,v,q,len,thick,deep)=>{
          const full=len*(b.ramp?correction:1);
          t.add('box',c,...point(u,v,q),axis?deep:full,thick,axis?full:deep,pitch,0,roll);
        };
        strip(dark,0,.235,0,run,.394,.115);
        strip(accent,0,.221,.065,run-.015,.281,.063);
        strip(aluminium,0,.046,0,run,.074,.177);
        strip(iron,0,.405,0,run,.074,.145);
        for(let i=0;i<many;i++){
          const u=(i+.5)*step-run*.5;
          strip(iron,u-step*.5,.224,.095,.073,.34,.055);
          strip('#13191b',u,.216,.10,step*.49,.124,.018);
          strip(i%2===0?amber:white,u,.214,.117,step*.422,.067,.016);
          if(!b.ramp) {
            const s=i%2?1:-1;
            t.beam(aluminium,point(u-.43*step,.237+s*.134,.13),point(u+.43*step,.237-s*.134,.13),.026);
          }
        }
        if(!b.ramp&&run>9){
          const yaw=axis?sign*Math.PI/2:sign>0?0:Math.PI;
          decals.add(8,...point(-run*.31,.215,.171),1.84,.251,yaw);
          decals.add(8,...point(run*.31,.215,.171),1.84,.251,yaw);
        }
      }
    }
    if(!b.ramp){
      for(let j=0;j<=b.d-1;j+=1.4){
        const z=b.z-b.d*.5+j+.45;
        t.add('box',iron,b.x,b.y-.431,z,b.w,.08,.192);
        for(const s of [-1,1]){
          t.add('box',aluminium,b.x+s*b.w*.296,b.y-.468,z,.63,.033,.103);
        }
      }
    }
  }
}
