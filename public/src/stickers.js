import * as T from '../vendor/three.module.js';
import { venue } from './venues.js';
import { stage,light } from './court.js';

// Paint masks, registration stencils and printed plates share one draw.
function artwork() {
  const canvas=document.createElement('canvas');
  canvas.width=2048;canvas.height=1024;
  const c=canvas.getContext('2d');
  const ivory='#ebece5',dark='#172129',amber='#ffc037';
  const rect=(x,y,w,h,color)=>{c.fillStyle=color;c.fillRect(x,y,w,h);};
  const text=(word,x,y,w,h,ink=ivory,weight=900)=>{
    c.save();c.translate(x,y);
    c.textBaseline='middle';c.textAlign='left';
    c.font=weight+' '+h+'px Arial, sans-serif';
    c.scale(w/c.measureText(word).width,1);
    c.fillStyle=ink;c.fillText(word,0,0);c.restore();
  };
  const emblem=(x,y,scale,ink)=>{
    c.save();c.translate(x,y);c.scale(scale,scale);
    c.fillStyle=ink;
    for(let i=0;i<3;i++){
      const left=i*39;
      c.beginPath();c.moveTo(left,88);c.lineTo(left+33,0);
      c.lineTo(left+61,0);c.lineTo(left+28,88);c.closePath();c.fill();
    }
    c.restore();
  };
  for(let tile=0;tile<16;tile++){
    const x=512*(tile%4),y=256*Math.floor(tile/4);
    c.save();c.translate(x+8,y+8);
    c.beginPath();c.rect(0,0,496,240);c.clip();
    const alt=(tile%2)===1;
    if(tile<2){
      text(alt?'02':'01',12,106,230,224);
      rect(267,32,6,171,ivory);
      emblem(302,38,1.12,ivory);
      text('S O D A',304,174,158,46);
    }else if(tile===2||tile===3){
      rect(8,8,480,224,ivory);rect(15,15,466,210,dark);
      rect(23,23,450,193,ivory);rect(25,25,446,44,alt?'#db5321':amber);
      text(alt?'IN TRANSIT':'KEEP DRY',42,49,335,43,dark);
      text('SSP   •   MARINE EQUIP.',36,102,278,36,dark);
      let left=36;
      for(let k=0;k<50;k++){
        const d=2+(k*7%5);
        rect(left,130,d,62,dark);
        left+=d+(k%4)+1;
      }
      text(alt?'13':'08',376,155,78,106,dark);
    }else if(tile<7){
      rect(5,5,486,230,ivory);rect(11,11,474,218,dark);
      const place=venue(stage);
      const band=stage>=3?place.accent:['#21bcbb','#eb772f','#638bdb'][tile-4];
      rect(18,18,460,12,band);
      text(stage>=3?place.code:['SODA PIER','SUNSET','LAGOON'][tile-4],25,108,442,127);
      text(stage>=3?'A S T E R   B A Y':['M A R I N E','M A R I N A','N I G H T'][tile-4],28,198,201,37);
      emblem(359,174,.53,band);text(String(stage+1).padStart(2,'0'),267,200,62,43);
    }else if(tile===7){
      emblem(22,64,1.19,ivory);
      text('SODA',210,122,262,122);
      rect(19,187,453,9,ivory);
    }else if(tile===8){
      rect(0,0,496,240,'#202322');
      c.transform(1,0,-.57,1,0,0);
      for(let i=0;i<6;i++)rect(i*121,0,61,240,amber);
    }else if(tile===9){
      rect(6,7,481,221,dark);rect(11,14,471,207,amber);
      text('CAUTION',32,89,409,127,dark);
      text('TIE DOWN BEFORE TRANSIT',34,181,407,45,dark);
    }else if(tile===10){
      for(let j=0;j<2;j++){
        const x=55+j*222;
        rect(x+43,67,48,119,ivory);
        c.beginPath();c.moveTo(x,95);c.lineTo(x+67,17);c.lineTo(x+134,95);
        c.fillStyle=ivory;c.fill();
      }
      rect(20,198,443,18,ivory);
    }else if(tile===11||tile===12){
      text('SSCU '+(alt?'384012':'761930'),18,67,427,86);
      text('RV  2  /  '+String(stage+1).padStart(2,'0'),18,148,269,57);
      text('MAX   1,980  KG',17,203,264,39);
      c.strokeStyle=ivory;c.lineWidth=6;c.strokeRect(334,119,86,99);
      text(alt?'7':'5',355,175,44,89);
    }else {
      rect(0,0,496,240,'#283238');
      for(let j=0;j<10;j++){
        rect(5,6+j*23,486,14,'#101417');
        rect(5,6+j*23,486,3,'#7d898e');
      }
    }
    c.restore();
  }
  // Tiny breaks in painted markings expose the shell beneath.
  c.globalCompositeOperation='destination-out';
  for(let i=1;i<15300;i++){
    const x=(i*19489.233)%2048,y=(i*i*.01281+i*30.72)%1024;
    rect(x,y,(i%7)+.5,(i%3)+.5,'rgba(0,0,0,.68)');
  }
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;texture.anisotropy=8;
  return texture;
}

export class Stickers {
  constructor() { this.pieces=[]; }
  add(index,x,y,z,w,h,yaw=0,pitch=0,roll=0) {
    const patch=new T.PlaneGeometry(w,h);
    patch.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(pitch,yaw,roll,'YXZ')));
    patch.translate(x,y,z);
    const uv=patch.getAttribute('uv');
    const left=index%4, bottom=3-Math.floor(index/4);
    for(let i=0;i<uv.count;i++) {
      uv.setXY(i,(left+uv.getX(i))/4,(bottom+uv.getY(i))/4);
    }
    this.pieces.push(patch);
  }
  mount(scene,cutAway) {
    const map=artwork();
    const material=new T.MeshStandardMaterial({
      map,roughness:.594,alphaTest:.48,emissive:0xffffff,
      emissiveMap:map,emissiveIntensity:light===2?.136:.012,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1
    });
    material.onBeforeCompile=cutAway;
    const decals=new T.Mesh(T.mergeGeometries(this.pieces),material);
    decals.receiveShadow=true;
    for(const piece of this.pieces)piece.dispose();
    scene.add(decals);
  }
}
