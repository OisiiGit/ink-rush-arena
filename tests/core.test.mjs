import test from 'node:test';
import assert from 'node:assert/strict';
import { Paint } from '../public/src/paint.js';
import { Match, STEP, idle, move, INTRO, BOMB_RELOAD } from '../public/src/match.js';
import { spawnFor, covers, CELL, ROUND_TIME, WIDTH, LENGTH, RADIUS, inside } from '../public/src/court.js';
import { Link } from '../public/src/sync.js';
import { playerFor } from '../public/src/room.js';

function quiet() {
  const m=new Match(true);
  for(const p of m.players){p.bot=false;p.shield=0;}
  m.time=0;
  return m;
}
function advance(m,seconds,control={}) {
  for(let i=0;i<Math.round(seconds/STEP);i++)m.step(STEP,control);
}

test('one ownership map controls score, overwritten turf and guest recovery',()=>{
  const floor=new Paint();
  const original=floor.stamp(0,0,2.2,0);
  assert(original>180);
  assert.equal(floor.at(0,0),0);
  assert.equal(floor.stamp(0,0,2.2,0),0);
  floor.stamp(0,0,1,1);
  assert.deepEqual(floor.counts.reduce((a,b)=>a+b),original);
  assert.equal(floor.at(0,0),1);
  assert.equal(floor.at(WIDTH,LENGTH),-1);
  const b=covers[0];
  floor.stamp(b.x,b.z,.25,0);
  assert.equal(floor.at(b.x,b.z),-1);
  const packet=floor.pack();
  const copy=new Paint();
  assert(copy.unpack(packet));
  assert.deepEqual(copy.grid,floor.grid);
  assert.deepEqual(copy.counts,floor.counts);
  assert.equal(copy.unpack('bad data'),false);
  assert.equal(copy.unpack('/'.repeat(packet.length)),false);
  assert.deepEqual(copy.grid,floor.grid);
  copy.stamp(-2,2,2,1);
  assert.notEqual(copy.pack(),packet);
  assert(copy.unpack(packet));
  assert.deepEqual(copy.counts,floor.counts);
  floor.stamp(0,0,100,0);
  assert.equal(floor.percent(0),100);
  assert.equal(floor.percent(1),0);
  const covered=floor.layout.blocked.reduce((sum,tile)=>sum+tile,0);
  assert.equal(floor.counts[0]+covered,2*WIDTH*LENGTH/CELL**2);
  assert(floor.upper.some(cell=>cell===1));
});

test('countdown locks actions, exact round freezes score and stats',()=>{
  const m=quiet();m.time=-INTRO;
  const control={0:{...idle(),shoot:true,z:-1}};
  advance(m,2,control);
  assert.equal(m.players[0].z,spawnFor(0).z);
  assert.equal(m.players[0].fired,0);
  assert.equal(m.remaining,ROUND_TIME);
  advance(m,1,control);
  assert(m.players[0].fired>0);
  assert(m.players[0].ink<100);
  advance(m,ROUND_TIME);
  assert(m.finished);
  assert.equal(m.remaining,0);
  const snapshot=[m.paint.pack(),m.time,m.players[0].z];
  advance(m,.5,control);
  assert.deepEqual([m.paint.pack(),m.time,m.players[0].z],snapshot);
});

test('own colour allows diving, healing and filling. Enemy turf slows and prevents diving',()=>{
  const m=quiet(),p=m.players[0];
  p.ink=10;p.hp=45;
  const dive={...idle(),dive:true};
  advance(m,1,{0:dive});
  assert(p.diving && p.ink>=59 && p.hp>=81);
  m.paint.stamp(p.x,p.z,2,1);
  move(p,{...dive,z:-1},m.paint,STEP);
  assert(!p.diving && p.speed<4);
  m.paint.stamp(p.x,p.z,2,0);
  move(p,{...dive,z:-1},m.paint,STEP);
  assert(p.diving&&p.speed>8);
  move(p,{...dive,z:-1,jump:true},m.paint,STEP);
  assert(!p.diving&&!p.grounded&&p.vy>0);
});

test('a jump clears a short rail, while movement cannot pass tall cover or the arena edge',()=>{
  const m=quiet(),p=m.players[0];
  const run={...idle(),z:-1};
  const wall=covers.find(b=>b.kind==='cooler');
  Object.assign(p,{x:wall.x,z:wall.z+wall.d*.5+RADIUS+.06});
  for(let i=0;i<60;i++)move(p,{...run,jump:i===0},m.paint,STEP);
  assert(p.z>=wall.z+wall.d*.5+RADIUS-.001);
  assert(!inside(wall,p.x,p.z));
  const rail=covers.find(b=>b.kind==='rail');
  Object.assign(p,{x:rail.x,z:rail.z+rail.d*.5+RADIUS+1.05});
  for(let i=0;i<60;i++)move(p,{...run,jump:i===0},m.paint,STEP);
  assert(p.z<rail.z-rail.d*.5);
  p.x=WIDTH/2-RADIUS;
  for(let i=0;i<5;i++)move(p,{...idle(),x:1},m.paint,STEP);
  assert.equal(p.x,WIDTH/2-RADIUS);
});

test('friendly fire, shield, tag, respawn and bomb recharge',()=>{
  const m=quiet(),[p,friend,other]=m.players;
  m.hit(friend,p,100);
  assert.equal(friend.hp,100);
  other.shield=.4;
  m.hit(other,p,100);
  assert.equal(other.hp,100);
  other.shield=0;
  m.hit(other,p,100);
  assert(other.dead>0&&p.tags===1);
  m.hit(other,p,100);
  assert.equal(p.tags,1);
  advance(m,2.5);
  assert(other.hp===100&&other.shield>1&&other.respawnSerial===1);
  const bomb={...idle(),bomb:true};
  m.step(STEP,{0:bomb});
  assert.equal(p.cooldown,BOMB_RELOAD);
  advance(m,.35,{0:bomb});
  assert.equal(m.events.filter(e=>e.type==='throw').length,1);
  advance(m,BOMB_RELOAD);
  assert.equal(p.cooldown,0);
  assert(m.events.some(e=>e.type==='blast'));
});

test('2–4 humans are allocated to alternating teams, regardless of who left the room',()=>{
  assert.deepEqual([0,1,2,3].map(i=>playerFor(i,[0,1,2,3],0)),[0,2,1,3]);
  assert.deepEqual([0,3,1].map(i=>playerFor(i,[0,3,1],1)),[2,0,3]);
  assert.equal(playerFor(1,[0,2],0),-1);
});

test('rush requires fresh territory, cannot recharge itself and expires after five seconds',()=>{
  const m=quiet(),p=m.players[0];
  m.step(STEP,{0:{...idle(),rush:true}});
  assert.equal(p.rush,0);
  m.splash(p,0,0,1.4);
  const initial=p.charge;
  m.splash(p,0,0,1.4);
  assert.equal(p.charge,initial);
  m.splash(p,0,0,10);
  assert.equal(p.charge,100);
  m.step(STEP,{0:{...idle(),rush:true}});
  assert.equal(p.rush,5);
  advance(m,4,{0:{...idle(),shoot:true}});
  assert.equal(p.charge,0);
  assert.equal(p.ink,100);
  advance(m,1.4,{0:{...idle(),shoot:true}});
  assert.equal(p.rush,0);
  assert(p.ink<100);
});

test('guest controls are bounded and edge events survive network coalescing',()=>{
  const m=quiet(),link=new Link({host:true,send(){}},m,2,1,3);
  const packet={type:'input',seq:1,control:[9,-5,0,-99,1,0],jump:1,bomb:1};
  link.accept(packet,10);
  link.accept({...packet,seq:2},13);
  const input=link.remoteInput(17);
  assert(input.x===1&&input.z===-1&&input.pitch>=-.84);
  assert(input.jump&&input.bomb&&input.shoot);
  link.accept({...packet,seq:3,control:[NaN]},30);
  assert(!link.remoteInput(32).bomb);
  assert(!link.remoteInput(700).shoot);
  assert.equal(link.other,1);
});

test('a final snapshot repairs a missed update and is resent until acknowledged',()=>{
  const a=quiet(),b=quiet(),sent=[],out=[];
  const host=new Link({host:true,send:(pkt,id)=>sent.push([pkt,id])},a,0,3,3);
  const client=new Link({host:false,send:pkt=>out.push(pkt)},b,3,0);
  a.paint.stamp(0,0,3,0);
  host.send(0,null,[]);
  a.paint.stamp(0,0,1,1);
  a.players[3].tags=4;
  a.time=ROUND_TIME;
  host.send(100,null,[]);
  assert.equal(sent[1][1],3);
  client.accept(sent[1][0],130);
  client.accept(sent[0][0],145);
  assert.deepEqual(b.paint.grid,a.paint.grid);
  assert.equal(b.players[3].tags,4);
  assert(b.finished);
  host.send(700,null,[]);
  client.accept(sent[2][0],730);
  assert.equal(out.length,2);
  host.accept(out[1],750);
  host.send(1400,null,[]);
  assert.equal(sent.length,3);
});
