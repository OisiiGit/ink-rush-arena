import * as T from '../vendor/three.module.js';
import { Toys } from './scenery.js';
import { springs, SPRING_RADIUS } from './court.js';

const TAU=2*Math.PI;

// Silk-screened steel insert. The same mark is cut out of the emissive
// mask, so only the amber enamel lights up when the pad pulses.
function jumpMark(){
  const c=document.createElement('canvas');
  c.width=c.height=512;
  const g=c.getContext('2d');
  g.translate(256,256);
  g.lineJoin='round';
  g.fillStyle='#191f27';g.fillRect(-256,-256,512,512);
  g.fillStyle='#343c45';
  for(let i=-22;i<23;i++)for(let j=-19;j<20;j++){
    g.beginPath();g.arc(i*12+(j%2)*6,j*13,3.8,0,TAU);g.fill();
  }
  for(let i=0;i<60;i++) {
    g.save();g.rotate(i*TAU/60);
    g.fillStyle=i%5===0?'#ffb01d':'#718798';
    g.fillRect(-2.36,-234,4.72,i%5===0?27:14);
    g.restore();
  }
  g.beginPath();
  for(let i=0;i<10;i++){
    const a=i*Math.PI/5,r=i%2?95:176;
    g[i?'lineTo':'moveTo'](Math.sin(a)*r,-Math.cos(a)*r);
  }
  g.closePath();
  g.lineWidth=35;g.strokeStyle='#121617';g.stroke();
  g.lineWidth=25;g.strokeStyle='#886027';g.stroke();
  g.lineWidth=15;g.strokeStyle='#fff4bb';g.stroke();
  g.fillStyle='#ffac12';g.fill();
  g.clip();
  g.fillStyle='#c9830c';
  for(let i=-15;i<=15;i++)g.fillRect(-178,i*12,356,2);
  const tex=new T.CanvasTexture(c);
  tex.colorSpace=T.SRGBColorSpace;
  tex.anisotropy=8;
  return tex;
}

export function addLagoon(scene){
  if(!springs.length)return ()=>{};
  const t=new Toys(), markers=new Toys();
  const mat=new T.MeshStandardMaterial({map:jumpMark(),roughness:.33,metalness:.44});
  mat.emissiveMap=mat.map;
  mat.emissive.set('#ffc045');
  const plate=new T.CircleGeometry(SPRING_RADIUS*.784,80);
  plate.rotateX(-Math.PI/2);
  // All launch pads sit on the flat, zero-elevation landings. The rim never
  // extends outside the physical launch circle.
  for(const pad of springs){
    const {x,z}=pad;
    const base=new T.Mesh(plate,mat);
    base.position.set(x,.034,z);
    base.rotation.y=z<0?Math.PI:0;
    base.receiveShadow=true;
    scene.add(base);
    for(const [color,r,y] of [['#17191c',1,.014],['#879092',.95,.019],['#29323b',.892,.023],['#b7ac86',.823,.026]]){
      t.add('disc',color,x,y-.025,z,SPRING_RADIUS*2*r,.05,SPRING_RADIUS*2*r);
    }
    for(let j=0;j<32;j++) {
      const a=j*TAU/32,dx=Math.sin(a)*SPRING_RADIUS,dz=Math.cos(a)*SPRING_RADIUS;
      if(j%4===0){
        t.add('hex','#1d2529',x+.913*dx,.024,z+.913*dz,.075,.012,.075,0,a);
        t.add('hex','#bec0ba',x+.913*dx,.034,z+.913*dz,.05,.016,.05,0,a);
      } else {
        markers.add('box','#ffae22',x+.858*dx,.033,z+.858*dz,.148,.016,.039,0,a);
      }
    }
  }
  const bases=t.build(false),strips=markers.build(false,true);
  bases.material.roughness=.29;bases.material.metalness=.65;bases.receiveShadow=true;
  scene.add(bases,strips);
  return time=>{
    const pulse=(.5+.5*Math.cos(time*6.2))**2;
    mat.emissiveIntensity=.94+.48*pulse;
    strips.material.color.setScalar(1.15+1.8*pulse);
  };
}
