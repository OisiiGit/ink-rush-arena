import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MotionFilter,applyMotion,tabletSample } from '../public/src/motion.js';
import { decodeSwitch,gamepadOf } from '../public/src/switch-input.js';
import { StandardPad } from '../public/src/pad.js';
import { cleanMotionCode,validMotionCode,decodeInput } from '../public/src/motion-link.js';

const near=(a,b,d=.0001)=>assert.ok(Math.abs(a-b)<d,a+' vs '+b);
const still={x:1,y:-1.2,z:.8,up:1,out:0};
function settled(frame=still){
  const filter=new MotionFilter();
  for(let t=0;t<=850;t+=10)filter.push(frame,t);
  assert.ok(filter.calibrated);
  return filter;
}
test('iPad uses rotationRate XYZ and remaps pitch, gravity and yaw for both landscape holds',()=>{
  for(const angle of [0,90,180,270,-90]){
    const a=angle*Math.PI/180,s=Math.sin(a),c=Math.cos(a);
    const e={rotationRate:{alpha:11*c+26*s,beta:26*c-11*s,gamma:1},
      accelerationIncludingGravity:{x:-8*s,y:-8*c,z:-5}};
    const p=tabletSample(e,angle);
    near(p.x,11);near(p.y,26);near(p.z,1);near(p.up,8);near(p.out,5);
  }
  assert.deepEqual(tabletSample({rotationRate:{alpha:8,beta:10,gamma:4}},0,true),
    {x:10,y:4,z:8,up:1,out:0});
  assert.equal(tabletSample({rotationRate:null}),null);
  assert.equal(tabletSample({rotationRate:{alpha:null,beta:0,gamma:2}}),null);
});
test('movement postpones calibration and a quiet nonzero bias never creeps',()=>{
  const f=new MotionFilter();
  for(let t=0;t<950;t+=10)f.push({...still,y:t%300===0?9:still.y},t);
  assert.equal(f.calibrated,false);
  assert.deepEqual(f.drain(950),[0,0]);
  for(let t=950;t<=4000;t+=10)f.push(still,t);
  assert.equal(f.calibrated,true);
  near(f.bias[1],still.y);
  assert.deepEqual(f.drain(4000),[0,0]);
  f.calibrate();
  assert.equal(f.calibrated,false);
});
test('angular motion projects to gravity at every grip, integrates once, and cannot jump after a gap',()=>{
  for(const [up,out] of [[1,0],[0,1],[.8,.6]]){
    const bias={...still,up,out},f=settled(bias);
    const moving={...bias,x:bias.x+25,y:bias.y-50*up,z:bias.z-50*out};
    for(let t=860;t<=950;t+=10)f.push(moving,t);
    const [turn,pitch]=f.drain(950);
    near(turn,5*Math.PI/180,.009);near(pitch,2.5*Math.PI/180,.005);
    assert.deepEqual(f.drain(950),[0,0]);
    f.push(moving,960);
    assert.deepEqual(f.drain(1200),[0,0]);
    f.push(moving,2500);
    assert.deepEqual(f.drain(2500),[0,0]);
    assert.equal(f.push({...moving,z:Infinity},2510),false);
    f.push(moving,2520);f.clear();
    assert.deepEqual(f.drain(2520),[0,0]);
  }
});
test('sensitivity, reversal, scoped aiming and vertical limits agree with mouse and stick input',()=>{
  const c={yaw:0,pitch:0,scoped:true};
  applyMotion(c,[.1,.1],2,true,false);
  near(c.yaw,-.07);near(c.pitch,.07);
  c.scoped=false;applyMotion(c,[4,3],3);
  near(c.yaw,.33);near(c.pitch,.39);
  applyMotion(c,[0,.5]);near(c.pitch,.5);
  for(let i=0;i<10;i++)applyMotion(c,[0,.45],2,false,true);
  near(c.pitch,-.83);
  applyMotion(c,[NaN,1]);near(c.pitch,-.83);near(c.yaw,.33);
});
function report(mirror=1){
  const d=new DataView(new ArrayBuffer(48));
  d.setUint8(2,0xc7);d.setUint8(3,2);d.setUint8(4,0x82);
  for(const i of [5,8]){d.setUint8(i,0);d.setUint8(i+1,8);d.setUint8(i+2,128);}
  d.setUint8(7,224);
  for(let i=0;i<3;i++){
    const n=12+i*12;
    d.setInt16(n,1500,true);d.setInt16(n+4,3200*mirror,true);
    d.setInt16(n+6,-100*(1+i),true);
    d.setInt16(n+8,-60*mirror,true);d.setInt16(n+10,100*mirror,true);
  }
  return d;
}
test('Switch report averages all three IMU samples, mirrors Joy-Con (R) and preserves 12-bit sticks',()=>{
  const pro=decodeSwitch(report(),0x2009);
  const left=decodeSwitch(report(),0x2006),right=decodeSwitch(report(-1),0x2007);
  assert.deepEqual(pro.sample,left.sample);assert.deepEqual(left.sample,right.sample);
  near(pro.sample.x,4.2);near(pro.sample.y,-14);near(pro.sample.z,7);
  near(pro.sample.up,4500);near(pro.sample.out,9600);
  near(pro.axes[0],0);near(pro.axes[1],-1536/1640);
  assert.equal(pro.mask,right.mask|left.mask);
  assert.equal(decodeSwitch(report(),0x123),null);
  assert.equal(decodeSwitch(new DataView(new ArrayBuffer(47)),0x2009),null);
  assert.equal(decodeSwitch(new DataView(new ArrayBuffer(48)),0x2006).sample,null);
});
test('Switch Y resets once, X rushes, ZR shoots and ZL dives even when a second sample arrives',()=>{
  const p=gamepadOf(decodeSwitch(report(),0x2009)),r=new StandardPad();
  const a=r.sample([p]),b=r.sample([p]);
  assert.ok(a.nintendo&&a.active&&a.jump&&a.rush&&a.bomb&&a.recenter&&a.menu&&a.dive&&a.shoot&&a.forward>.85);
  assert.ok(b.shoot&&b.dive&&!b.jump&&!b.menu&&!b.recenter&&!b.rush&&!b.bomb);
  assert.equal(r.sample([]),null);
  assert.ok(r.sample([p]).recenter);
});
test('iPad relay accepts only a pairing code and bounded numeric controller frames',()=>{
  const code=cleanMotionCode(' aBCDEFG-HJKL234 ');
  assert.ok(validMotionCode(code));
  assert.ok(!validMotionCode('ABCDEF')&&!validMotionCode('AAAAAAAAAAAAAO'));
  const frame=[1,.02,-.01,255,-1,1,0,0,1];
  const parsed=decodeInput(frame);
  assert.deepEqual(parsed.state,{axes:[-1,1,0,0],mask:255});
  assert.equal(parsed.ready,true);
  for(const [i,v] of [[0,0],[0,1.1],[1,Infinity],[2,NaN],[3,65536],[4,-2],[7,2],[8,true],[8,3]]){
    const bad=[...frame];bad[i]=v;
    assert.equal(decodeInput(bad),null);
  }
  assert.equal(decodeInput({menu:true}),null);
  assert.equal(decodeInput([...frame,1]),null);
});
