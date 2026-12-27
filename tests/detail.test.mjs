import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {BoxGeometry,Group,Matrix4,Mesh,MeshStandardMaterial,PerspectiveCamera,Scene} from '../public/vendor/three.module.js';
import {CrowdDraw} from '../public/src/parade.js';
import {MODES} from '../public/src/rules.js';
import {chooserButton} from '../public/src/rule-menu.js';

const asset=name=>readFile(new URL('../public/assets/'+name,import.meta.url));
const glb=async name=>{
  const file=await asset(name);
  assert.equal(file.readUInt32LE(8),file.length);
  return JSON.parse(file.subarray(20,20+file.readUInt32LE(12)).toString());
};

test('the 4 by 3 atlas has transparency and an independent tile for each rule',async()=>{
  const bytes=await asset('badges.webp');
  assert.equal(bytes.readUInt32LE(4)+8,bytes.length);
  assert.equal(bytes.toString('ascii',8,16),'WEBPVP8X');
  assert(bytes[20]&16);
  const w=bytes.readUIntLE(24,3)+1,h=bytes.readUIntLE(27,3)+1;
  assert.equal(w/4,h/3);assert(w/4>=192);
  const slots=MODES.map((_,i)=>chooserButton(i).match(/--col:[^"]+/)[0]);
  assert.equal(new Set(slots).size,12);
});

test('both Blender attachments keep their pivot and finish in distant views',async()=>{
  const g=await glb('nozzles.glb');
  for(const name of ['Shower','Jet']){
    const [near,far]=[name,name+'Far'].map(key=>g.nodes.find(n=>n.name===key));
    const count=n=>g.meshes[n.mesh].primitives.reduce((a,p)=>a+g.accessors[p.indices].count/3,0);
    assert.deepEqual(near.translation,far.translation);
    assert(count(far)<count(near)*.25&&count(far)>0);
    for(const n of [near,far])for(const p of g.meshes[n.mesh].primitives){
      assert(p.attributes.COLOR_0!==undefined);
      assert.equal(g.accessors[p.attributes.NORMAL].count,g.accessors[p.attributes.POSITION].count);
    }
  }
  assert(g.materials.some(m=>m.name==='Optic'));
  for(const key of ['mochi.glb','mochi-distance.glb']){
    const m=await glb(key);
    assert(m.materials.some(m=>m.name==='ChargeCells'));
  }
});

test('the eleven remote poses share buffers without leaking hidden players or stale transforms',()=>{
  const scene=new Scene(),camera=new PerspectiveCamera(55,1.4,.1,220),batch=new CrowdDraw(scene,12);
  camera.updateMatrixWorld();
  const common=new BoxGeometry(),material=new MeshStandardMaterial();
  const rig=x=>{
    const root=new Group(),puppet=new Group(),part=new Mesh(common,material);
    part.castShadow=true;part.position.x=.35;
    root.position.set(x,1,-16);root.add(puppet);puppet.add(part);
    return {root,puppet,part,far:true};
  };
  const actors=Array.from({length:11},(_,i)=>rig(i-5));
  const frame=budget=>{
    batch.begin();
    for(const actor of actors){actor.root.visible=true;batch.pose(actor,camera,budget);}
    batch.end();
  };
  frame(true);
  assert.equal(batch.batches.size,1);
  const mesh=[...batch.batches.values()][0],matrix=new Matrix4();
  assert.equal(mesh.count,11);assert.equal(batch.shadows.count,11);
  assert.equal(mesh.castShadow,false);
  actors.forEach((a,i)=>{
    mesh.getMatrixAt(i,matrix);
    assert(Math.abs(matrix.elements[12]-a.root.position.x-.35)<1e-5);
  });
  actors[0].puppet.visible=false;
  actors[1].root.position.x=65;
  actors[2].root.position.x=-1.7;
  frame(false);
  assert.equal(mesh.count,9);assert(mesh.castShadow);assert.equal(batch.shadows.count,1);
  mesh.getMatrixAt(0,matrix);
  assert(Math.abs(matrix.elements[12]+1.35)<1e-5);
  for(const a of actors)a.puppet.visible=false;
  frame(true);
  assert.equal(mesh.count,0);assert(!mesh.visible&&!batch.shadows.visible);
  batch.dispose();
  assert.equal(scene.children.length,0);
  common.dispose();material.dispose();
});
