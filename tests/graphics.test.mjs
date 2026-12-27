import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {GLTFLoader, Scene, Vector3} from '../public/vendor/three.module.js';
import {Splashes} from '../public/src/splashes.js';
import {LiquidWaves} from '../public/src/waves.js';
import {COLS, ROWS, covers, setStage} from '../public/src/court.js';

test('the exported mascot carries smooth colour and normal data on every joint',async()=>{
  const file=await readFile(new URL('../public/assets/mochi.glb',import.meta.url));
  const bytes=file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength);
  const {scene}=await new GLTFLoader().parseAsync(bytes,'');
  const helmet=scene.getObjectByName('Helmet');
  assert(helmet);
  const materials=new Set();
  let shaded=false;
  scene.traverse(node=>{
    if(!node.isMesh)return;
    const {position,normal,color}=node.geometry.attributes;
    assert.equal(position.count,normal.count);
    assert.equal(position.count,color.count);
    assert.equal(node.material.vertexColors,true);
    assert(node.geometry.index);
    if(node.parent===helmet)materials.add(node.material.name);
    const m=node.material;
    if(m.name==='Brass'||m.name==='Steel')assert(m.metalness>.65&&m.roughness<.35,m.name);
    if(m.name==='Gasket'||m.name==='Rubber')assert(m.metalness<.15&&m.roughness>.55,m.name);
    for(let i=0;i<color.count;i++) {
      if(color.getX(i)<.86)shaded=true;
    }
  });
  assert(shaded);
  for(const name of ['Visor','Porcelain','DeepSoda','Soda','Steel','Gasket'])assert(materials.has(name),name);
});

test('bursts use a bounded pool and slide off scenery after a few seconds',()=>{
  setStage(0);
  const scene=new Scene(), wet=new Splashes(scene);
  const {x,y,z,d}=covers[0];
  const instance=wet.spray;
  const fire=(team,type,x0=x)=>wet.burst({type,x:x0,y:y+.54,z:z+d/2,team});
  fire(0,'splash');
  fire(1,'blast');
  wet.update(.03);
  assert.equal(wet.spray.count,2);
  assert.equal(wet.count.value,2);
  assert(wet.center[0].w>0 && wet.center[1].w<0);
  for(let i=0;i<100;i++)fire(i%2,'splash',x+Math.sin(i)*.09);
  wet.update(.06);
  assert.equal(wet.spray,instance);
  assert(wet.spray.count<=instance.instanceMatrix.count);
  assert(wet.count.value<=wet.center.length);
  assert.equal(scene.children.length,1);
  for(let i=0;i<205;i++)wet.update(.016);
  assert.equal(wet.spray.count,0);
  assert.equal(wet.count.value,0);
  assert.equal(wet.crowns.length+wet.wall.length,0);
});

test('floor splashes use the bank normal and do not leave wall decals',()=>{
  setStage(0);
  const wet=new Splashes(new Scene());
  wet.burst({type:'splash',x:0,z:5,y:.38,team:0});
  wet.update(.01);
  assert.equal(wet.count.value,0);
  assert.equal(wet.crowns.length,1);
  assert(wet.crowns[0].n.angleTo(new Vector3(0,1,0))>.1);
});

test('the packed skies and paired surface maps match the shader projections',async()=>{
  const sizes=[
    [['aster-day','aster-night','aster-sunset'],8192,1024],
    [['aster-day-mobile','aster-night-mobile','aster-sunset-mobile'],4096,512],
    [['apron','apron-surface'],1536,1536],
    [['timber','timber-surface','salt'],1024,1024]
  ];
  for(const [keys,w,h] of sizes)for(const key of keys) {
    const data=await readFile(new URL('../public/assets/harbour/'+key+'.webp',import.meta.url));
    assert.equal(data.readUInt32LE(4)+8,data.length,key);
    assert.equal(data.toString('ascii',8,16),'WEBPVP8 ',key);
    assert.equal(data.readUInt16LE(26)&0x3fff,w,key);
    assert.equal(data.readUInt16LE(28)&0x3fff,h,key);
  }
});

test('impact waves propagate on paint without crossing a dry gap or changing ownership',()=>{
  const waves=new LiquidWaves();
  const wet=new Uint8Array(COLS*ROWS).fill(1);
  for(let j=0;j<ROWS;j++)wet[j*COLS+COLS/2]=0;
  const before=wet.slice();
  waves.impact(-.75,0);
  let left=0,right=0;
  for(let n=0;n<28;n++){
    waves.update(1/48,wet);
    for(let j=0;j<2*ROWS;j++) {
      left=Math.max(left,Math.abs(waves.height[j*COLS*2+COLS-14]));
      for(let x=COLS;x<2*COLS;x++)right=Math.max(right,Math.abs(waves.height[j*COLS*2+x]));
    }
  }
  assert(left>.0001,'an expanding wave front reaches another wet cell');
  assert.equal(right,0);
  assert.deepEqual(wet,before);
  for(let n=0;n<36;n++)waves.update(1/24,wet);
  assert(waves.height.every(v=>v===0));
  assert(waves.pixels.every(v=>v===128));
  waves.dispose();
});

test('repeated impacts at arena edges stay finite during long frame intervals',()=>{
  const field=new LiquidWaves(),wet=new Uint8Array(COLS*ROWS).fill(2);
  for(let n=0;n<35;n++){
    field.impact(-14.85,-20.9,1.78,.076);
    field.impact(14.97,20.82,1.78,.076);
    field.update(.15,wet);
  }
  assert(field.height.every(h=>Number.isFinite(h)&&Math.abs(h)<.082));
  assert(field.pixels.some(v=>v!==128));
  field.dispose();
});
