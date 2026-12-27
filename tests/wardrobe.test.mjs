import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {HATS,hatId,hatList,chooseHats} from '../public/src/wardrobe.js';

test('costumes match real GLB parts and have an attachment origin',()=>{
  const file=readFileSync(new URL('../public/assets/hats.glb',import.meta.url));
  assert.equal(file.subarray(0,4).toString(),'glTF');
  assert.equal(file.readUInt32LE(8),file.length);
  const doc=JSON.parse(file.subarray(20,20+file.readUInt32LE(12)));
  for(const {key} of HATS.slice(1)){
    const node=doc.nodes.find(node=>node.name===key);
    assert(node);
    assert(doc.meshes[node.mesh].primitives.length>0);
    assert.deepEqual(node.translation||[0,0,0],[0,0,0]);
  }
});

test('guest hats follow seats through team assignment and the CPUs use other hats',()=>{
  const players=[{bot:false,seat:3},{bot:true},{bot:false,seat:0},{bot:true}];
  chooseHats(players,[5,3,2,1]);
  assert.equal(players[2].hat,5);
  assert.equal(players[0].hat,1);
  assert.equal(new Set(players.map(p=>p.hat)).size,4);
  chooseHats(players,[4,0,0,4]);
  assert.deepEqual([players[0].hat,players[2].hat],[4,4]);
  assert.equal(new Set(players.map(p=>p.hat)).size,3);
});

test('unknown hat IDs fall back to the standard helmet',()=>{
  assert.equal(hatId(5),5);
  assert.equal(hatId(6),0);
  assert.deepEqual(hatList(['5',2,-1,NaN,4]),[0,2,0,0]);
  assert.deepEqual(hatList({}),[0,0,0,0]);
});
