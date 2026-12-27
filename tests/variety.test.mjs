import test from 'node:test';
import assert from 'node:assert/strict';
import {Match, STEP} from '../public/src/match.js';
import {Paint} from '../public/src/paint.js';
import {GUNS} from '../public/src/gear.js';
import {covers,inside,elevation,road,spawnFor,setStage,WIDTH,LENGTH,RADIUS,springs,SPRING_RADIUS} from '../public/src/court.js';

test('switching stages switches collision and scoring while preserving past results',()=>{
  setStage(0);
  const beach=new Paint();
  const spot={x:covers[0].x,z:covers[0].z};
  beach.stamp(0,0,100,0);
  assert.equal(beach.at(spot.x,spot.z),-1);
  const total=beach.counts[0];
  assert.equal(elevation(0,0),1.12);
  assert.equal(road(0,0),4.60);
  setStage(1);
  assert(road(0,4)>road(0,0));
  const sunset=new Paint();
  sunset.stamp(0,0,100,1);
  assert.equal(sunset.at(spot.x,spot.z),1);
  assert.notEqual(total,sunset.counts[1]);
  assert.equal(beach.percent(0),100);
  assert.equal(sunset.percent(1),100);
  setStage(0);
  const again=new Paint();
  again.stamp(0,0,100,0);
  assert.deepEqual(again.counts,beach.counts);
});

test('the three courses have mirrored cover, clear starts and stable walkable platforms',()=>{
  for(const layer of [0,1,2]) {
    setStage(layer);
    for(let id=0;id<4;id++){
      const start=spawnFor(id);
      assert.equal(elevation(start.x,start.z),0);
      assert(!covers.some(b=>inside(b,start.x,start.z,RADIUS+1.1)));
    }
    covers.forEach((box,i)=>{
      const mate=covers[i^1];
      assert.equal(box.x,-mate.x);
      assert.equal(box.z,-mate.z);
      for(const sign of [-1,1])for(const edge of [-1,1]){
        const height=(box.upper?road:elevation)(box.x+sign*box.w/2,box.z+edge*box.d/2);
        assert(Math.abs(height-box.y)<.07,'camp '+layer+' cover '+i+' has a large step');
      }
    });
    for(const pad of springs)assert(!covers.some(box=>inside(box,pad.x,pad.z,SPRING_RADIUS)));
  }
  setStage(0);
});

test('three profiles have different shot counts, range and ink use',()=>{
  const reach=[];
  for(const [i,gear] of GUNS.entries()) {
    const match=new Match(true),p=match.players[0];
    p.gun=i;p.pitch=0;p.y=4;
    const z=p.z;
    match.fire(p,false);
    assert.equal(match.shots.length,i===1?5:1);
    assert.equal(p.ink,100-gear.cost);
    const b=match.shots[Math.floor(match.shots.length/2)];
    while(match.stepShot(b,STEP)){}
    reach.push(z-b.z);
  }
  assert(reach[1]<reach[0]&&reach[0]<reach[2]);
});

test('bots navigate all arenas, use supplies and finish without leaving the board',()=>{
  const original=Math.random;
  let seed=72;
  Math.random=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
  try{
    for(const stage of [0,1,2]){
      setStage(stage);
      const m=new Match();
      m.options={difficulty:stage===0?1:2};
      m.players.forEach(p=>{p.bot=true;p.gun=p.id%3;});
      while(!m.finished) {
        m.step(STEP,{});
        for(const p of m.players) {
          assert(p.y>=0&&p.y<8&&Number.isFinite(p.yaw));
          assert(Math.abs(p.x)<=WIDTH/2&&Math.abs(p.z)<=LENGTH/2);
          assert(p.ink>=0&&p.ink<=100&&p.hp>=0&&p.hp<=100);
        }
        m.events.length=0;
      }
      for(const team of [0,1])assert(m.paint.percent(team)>7);
      assert(m.players.every(p=>p.fired>40&&p.points>100));
      assert(m.paint.percent(0)+m.paint.percent(1)<100.01);
    }
  }finally{setStage(0);Math.random=original;}
});

test('a lagoon star launches once, can be bypassed while diving and stays unique to that arena',()=>{
  setStage(2);
  assert.equal(springs.length,6);
  for(const dive of [true,false]){
    const match=new Match(true);
    match.players.forEach(p=>{p.bot=false;});
    match.time=0;
    const p=match.players[0],pad=springs[0];
    Object.assign(p,{x:pad.x,z:pad.z});
    match.paint.stamp(pad.x,pad.z,1.8,p.team);
    let peak=0;
    for(let tick=0;tick<160;tick++){
      match.step(STEP,{0:{x:0,z:0,yaw:0,pitch:0,dive,shoot:false}});
      peak=Math.max(peak,p.y);
    }
    assert.equal(match.events.filter(e=>e.type==='spring').length,dive?0:1);
    assert(dive?peak===0:peak>6);
    assert(p.grounded);
  }
  setStage(0);assert.equal(springs.length,0);
});
