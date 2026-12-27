import {test} from 'node:test';
import assert from 'node:assert/strict';
import {StandardPad} from '../public/src/pad.js';
import {Paint} from '../public/src/paint.js';
import {setStage} from '../public/src/court.js';

function device(index=0){
  const buttons=Array.from({length:16},()=>({pressed:false,value:0}));
  return {index,connected:true,mapping:'standard',axes:[0,0,0,0],buttons};
}
test('standard pads ignore stick noise and normalize diagonals',()=>{
  const reader=new StandardPad(),d=device();
  d.axes=[.09,-.12,.05,-.02];
  const rest=reader.sample([d]);
  assert(!rest.active && !rest.forward && !rest.right && !rest.yaw && !rest.pitch);
  d.axes=[1,-1,.5,-.3];
  const move=reader.sample([d]);
  assert(move.active&&move.right>0&&move.forward>0&&move.yaw>0&&move.pitch<0);
  assert(Math.abs(Math.hypot(move.right,move.forward)-1)<1e-6);
});
test('buttons latch once and triggers stay held until release',()=>{
  const reader=new StandardPad(),d=device();
  for(const i of [0,3,5,9,12])d.buttons[i].pressed=true;
  d.buttons[6].value=d.buttons[7].value=.4;
  const first=reader.sample([null,d]);
  assert(first.jump&&first.bomb&&first.rush&&first.menu&&first.up&&first.shoot&&first.dive);
  const held=reader.sample([d]);
  assert(!held.jump&&!held.bomb&&!held.rush&&!held.menu&&!held.up&&held.shoot&&held.dive);
  d.buttons[0].pressed=false;
  reader.sample([d]);
  d.buttons[0].pressed=true;
  assert(reader.sample([d]).jump);
});
test('disconnect clears the old mask and nonstandard devices never control the match',()=>{
  const reader=new StandardPad(),d=device(),second=device(1);
  d.buttons[0].pressed=true;
  d.mapping='';
  assert.equal(reader.sample([d,null]),null);
  second.buttons[0].pressed=true;
  assert(reader.sample([d,second]).jump);
  second.connected=false;
  assert.equal(reader.sample([d,second]),null);
  second.connected=true;
  assert(reader.sample([d,second]).jump);
});
test('one floor cell can decide the displayed winner in all three arenas',()=>{
  for(const stage of [0,1,2]){
    setStage(stage);
    const paint=new Paint();
    assert.deepEqual(paint.resultLabels(),['0.0','0.0']);
    const end=Math.floor(paint.layout.floorArea/2);
    for(let i=0;i<end;i++){
      paint.counts=[i,i+1];
      const [low,high]=paint.resultLabels();
      assert(Number(low)<Number(high));
    }
    paint.counts=[4000,2000];
    assert(paint.resultLabels().every(label=>/^[0-9]+\.[0-9]$/.test(label)));
  }
  setStage(0);
});
