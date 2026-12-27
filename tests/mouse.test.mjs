import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MouseLook } from '../public/src/controller.js';

const aim=()=>({yaw:0,pitch:0});
const near=(v,goal)=>assert(Math.abs(v-goal)<1e-8,`${v} differs from ${goal}`);

test('lock, long rest and regular movement all reject discontinuous mouse deltas',()=>{
  const mouse=new MouseLook(),player=aim();
  mouse.add(800,0,.00275,0);
  mouse.add(0,-390,.00275,1);
  mouse.add(5,-6,.00275,2);
  mouse.add(352,180,.00275,3);
  mouse.add(-1,3,.00275,4);
  mouse.add(NaN,3,.00275,5);
  mouse.add(97,10,.00275,200);
  mouse.apply(player,1/60);
  near(player.yaw,.00275*4);near(player.pitch,.00275*3*.8);
  mouse.add(20,36,.00275,210);mouse.reset();mouse.apply(player,1/30);
  near(player.yaw,.00275*4);near(player.pitch,.00275*3*.8);
});

test('mouse aim remains additive at 30, 60 and 144 Hz, including fast turns',()=>{
  for(const hz of [30,60,144]){
    const mouse=new MouseLook(),player=aim();
    for(let i=0;i<hz;i++){
      for(let j=0;j<8;j++)mouse.add(3400/hz/8,-.125,.00275,(i+j/8)*1000/hz);
      mouse.apply(player,1/hz);
    }
    near(player.yaw,3400*.00275);near(player.pitch,hz*.00275*.8);
  }
});

test('a stalled frame cannot bank movement that turns the next frame',()=>{
  const mouse=new MouseLook(),player=aim();
  for(let i=0;i<500;i++)mouse.add(10,-10,.00550,i);
  mouse.apply(player,.1);
  near(Math.hypot(player.yaw,player.pitch/.8),.53);
  const saved={...player};
  mouse.apply(player,1/60);
  assert.deepEqual(player,saved);
  mouse.add(-2,3,.006,502);mouse.apply(player,1/60);
  near(player.yaw-saved.yaw,-.012);near(player.pitch-saved.pitch,-.0144);
});
