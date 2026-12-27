import test from 'node:test';
import assert from 'node:assert/strict';
import { Match,STEP,idle,move } from '../public/src/match.js';
import { Paint } from '../public/src/paint.js';
import { Link } from '../public/src/sync.js';
import { setStage,deckAt,decks,deckHeight,surface,elevation,road,upperAt,solidAt,
  occluded,SLAB,BODY_HEIGHT,CELLS } from '../public/src/court.js';
import { upperSurface } from '../public/src/viaduct.js';

function round(i){
  setStage(i);
  const m=new Match(true);
  for(const p of m.players){p.bot=false;p.shield=0;}
  m.time=0;
  return m;
}
function walk(m,p,ticks,input) {
  let top=p.y;
  for(let i=0;i<ticks;i++){
    move(p,{...idle(),...input,jump:!!input.jump&&i===0},m.paint,STEP);
    top=Math.max(top,p.y);
    assert(Number.isFinite(p.y)&&p.y>=-.001&&p.y<8);
  }
  return top;
}

test('painted bridge and underpass score separately, sync, overwrite and refill separately',()=>{
  for(const [stage,z] of [[0,0],[1,4.25],[2,0]]){
    const m=round(stage),{paint}=m,low=elevation(0,z),high=road(0,z);
    const counts=paint.counts.slice();
    const area=paint.stamp(0,z,.93,1,low);
    assert(area>20);
    assert.equal(paint.at(0,z,high),-1);
    const own=paint.stamp(0,z,.93,0,high);
    assert(own>20);
    assert.equal(paint.at(0,z,high),0);
    assert.equal(paint.at(0,z,low),1);
    assert.equal(paint.layout.blocked.length,CELLS*2);
    assert.deepEqual(paint.counts,[counts[0]+own,counts[1]+area]);
    assert.equal(paint.percent(0),paint.counts[0]/paint.layout.floorArea*100);
    const guest=new Paint();
    assert(guest.unpack(paint.pack()));
    assert.deepEqual(guest.grid,paint.grid);
    assert.deepEqual(guest.counts,paint.counts);
    const player=m.players[0];
    Object.assign(player,{x:0,z,y:high,ink:36});
    m.step(STEP,[{...idle(),dive:true}]);assert(player.diving&&player.ink>36);
    player.y=low;
    m.step(STEP,[{...idle(),dive:true}]);assert(!player.diving);
    paint.stamp(0,z,1.6,1,high);
    assert.equal(paint.at(0,z,high),1);assert.equal(paint.at(0,z,low),1);
    assert.equal(guest.at(0,z,high),0);
  }
});

test('all ramps and flat decks match the rendered elevations and their mirrored mates',()=>{
  for(const stage of [0,1,2]){
    setStage(stage);
    const mesh=upperSurface(),vertices=mesh.getAttribute('position');
    for(let i=0;i<vertices.count;i++){
      const x=vertices.getX(i),z=vertices.getZ(i),y=vertices.getY(i);
      assert(Math.abs(road(x,z)-y)<1e-5);
      assert(Math.abs(road(-x,-z)-y)<1e-5);
      assert(y>=elevation(x,z)-1e-5);
    }
    mesh.dispose();
    for(const d of decks)assert.equal(deckHeight(d,d.x,d.z),d.y);
  }
});

test('day route climbs continuously, permits underpass, blocks the solid approach wall',()=>{
  const m=round(0),[p]=m.players;
  let prev=0;
  for(let i=0;i<130;i++){
    move(p,{...idle(),z:-1},m.paint,STEP);
    assert(p.grounded&&Math.abs(p.y-prev)<.06);
    prev=p.y;
  }
  assert.equal(p.y,4.60);
  Object.assign(p,{x:-4,z:0,y:elevation(-4,0)});
  walk(m,p,78,{x:1});
  assert(p.x>3.7&&p.y<1.12);
  Object.assign(p,{x:-4,z:9,y:0});
  walk(m,p,55,{x:1});assert(p.x<=-2.75&&p.y===0);
  Object.assign(p,{x:0,z:0,y:elevation(0,0)});
  const top=walk(m,p,50,{jump:true});
  assert(top>p.y+.8&&top+BODY_HEIGHT<=road(0,0)-SLAB+.001);
});

test('the marina keeps all four routes straight out of spawn open',()=>{
  const m=round(1);
  for(const p of m.players){
    walk(m,p,110,{z:p.team?1:-1});
    assert(Math.abs(p.z)<6.75&&p.grounded&&p.y===0);
  }
});

test('a rising jump cannot clip a steep slope near the apex',()=>{
  const m=round(1),p=m.players[0];
  Object.assign(p,{x:6.55,z:4.5,y:3.608,vy:.8,grounded:false,airSpeed:6.25});
  for(let i=0;i<30;i++){
    move(p,{...idle(),x:-1},m.paint,STEP);
    assert(p.y>=road(p.x,p.z)-1e-6);
  }
});

test('marina has distinct outcomes for running jump, dive jump and dropping into the gap',()=>{
  for(const action of ['drop','jump','dive']){
    const m=round(1),p=m.players[0];
    Object.assign(p,{x:0,y:4.05,z:2.12});
    if(action==='dive')m.paint.stamp(0,2.12,1.5,0,p.y);
    const h=walk(m,p,48,{z:-1,jump:action!=='drop',dive:action==='dive'});
    if(action==='drop')assert(p.y<1.6);
    else{
      assert(h>5.2&&p.grounded&&p.y===4.05);
      if(action==='dive')assert(p.z< -4.8);
      else assert(p.z> -3.5);
    }
  }
});

test('the six night pads include a clear straight launch and 5.15 m landing for each player',()=>{
  const m=round(2);
  for(const p of m.players){
    const peak=walk(m,p,121,{z:p.team?1:-1});
    assert(peak>6.35&&peak<6.65);
    assert(p.grounded&&p.y===5.15&&upperAt(p.x,p.z,p.y));
    assert.equal(surface(p.x,p.z,2),elevation(p.x,p.z));
  }
});

test('line of sight, steep shots and bombs distinguish a ceiling from a floor',()=>{
  const m=round(1),z=4.25,high=road(0,z);
  assert(deckAt(0,z));
  assert(occluded(0,.9,z,0,high+.9,z));
  assert(!occluded(-2,1,z,2,1,z));
  assert(solidAt(0,high-.2,z));
  for(const dir of [1,-1]){
    const b={x:0,z,y:dir>0?high-SLAB-.14:high+.1,vx:0,vy:dir*24,vz:0,life:1,bomb:false,gun:0,team:0,owner:0};
    assert.equal(m.stepShot(b,STEP),false);
    m.burst(b);
    assert.equal(m.paint.at(0,z,0),-1);
    assert.equal(m.paint.at(0,z,high),dir>0?-1:0);
  }
  const rival=m.players[2];
  Object.assign(rival,{x:0,z,y:0});
  m.burst({x:0,y:high+.07,z,owner:0,bomb:true,team:0});
  assert.equal(rival.hp,100);
  assert.equal(m.paint.at(0,z,0),-1);
});

test('guest snapshots retain launch speed, high platform and independent paint layers',()=>{
  const a=round(2),b=round(2),messages=[];
  const host=new Link({host:true,send:p=>messages.push(p)},a,0,2);
  const remote=new Link({host:false,send(){}},b,2,0);
  walk(a,a.players[2],63,{z:1});
  host.send(1000,null,[]);
  remote.accept(messages.shift(),1010);
  assert.equal(b.players[2].airSpeed,6.6);
  assert.equal(b.players[2].onPad,true);
  assert(!b.players[2].grounded);
  walk(a,a.players[2],60,{z:1});
  for(let i=0;i<60;i++)remote.predict({...idle(),z:1},STEP);
  assert.equal(b.players[2].y,a.players[2].y);
  a.paint.stamp(0,0,2,0,0);a.paint.stamp(0,0,2,1,5.15);
  host.send(2100,null,[]);
  remote.accept(messages.shift(),2120);
  assert.equal(b.paint.at(0,0,5.15),1);
  assert.equal(b.paint.at(0,0,0),0);
  assert.deepEqual(a.paint.counts,b.paint.counts);
});
