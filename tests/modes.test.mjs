import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Match,idle,move,STEP} from '../public/src/match.js';
import {setStage,road,solidAt,covers,inside,RADIUS} from '../public/src/court.js';
import {MODES,viewTeam,labels,ruleFor,personal,outcome,rankOf,scores,weaponFor} from '../public/src/rules.js';
import {advanceGoals} from '../public/src/goals.js';
import {Paint} from '../public/src/paint.js';
import {Link} from '../public/src/sync.js';
import {Records,nickname,cleanCard} from '../public/src/records.js';
import {permitted} from '../public/src/voice.js';
import {trace} from '../public/src/sniper.js';

function setup(mode,stage=0,n=6){
  setStage(stage);const m=new Match(true,n,mode);m.options={stage,difficulty:1};m.time=0;
  for(const p of m.players){p.bot=false;p.shield=0;}
  return m;
}
test('catalogue assigns twelve distinct rule IDs with safe fallback',()=>{
  assert.equal(new Set(MODES.map(r=>r.key)).size,12);
  for(const i of [-1,12,Infinity,'4',{},undefined])assert.equal(ruleFor(i).key,'turf');
  assert.equal(MODES.filter(r=>r.solo).length,4);
});
test('individual spawns are clear, separated, and look into the court',()=>{
  for(const stage of [0,1,2])for(const size of [2,4,6]){
    const m=setup(4,stage,size);
    for(const p of m.players){
      assert(!solidAt(p.x,p.y+.05,p.z));
      assert(!covers.some(box=>inside(box,p.x,p.z,RADIUS)));
      assert.equal(m.paint.at(p.x,p.z,p.y),p.id);
      assert.equal(p.team,Math.floor(p.id/size));
      assert(p.z*Math.cos(p.yaw)-p.x*Math.sin(p.yaw)>0);
      for(const q of m.players)if(p!==q){
        assert(Math.hypot(p.x-q.x,p.z-q.z)>6);
        assert.equal(viewTeam(q,p.id),1);
      }
      assert.equal(viewTeam(p,p.id),0);
    }
  }
});
test('two network seats on the same side are enemies in a free-for-all, including ink and bombs',()=>{
  const m=setup(4),[a,b]=m.players;
  const dive={...idle(),dive:true};
  move(a,dive,m.paint,STEP);assert(a.diving);
  m.paint.stamp(a.x,a.z,1,b.id,a.y);
  move(a,dive,m.paint,STEP);assert(!a.diving);
  m.burst({x:b.x,y:b.y+.05,z:b.z,owner:a.id,gun:0,bomb:true});
  assert.equal(a.tags,1);assert.equal(b.deaths,1);assert.equal(a.hp,100);
  assert.equal(outcome(m,a),'win');assert.equal(outcome(m,b),'lose');
  m.players[8].tags=1;
  assert.equal(outcome(m,a),'draw');assert.equal(rankOf(scores(m),b.id).rank,3);
  assert.equal(outcome(m,b),'lose');
  const team=setup(1);team.hit(team.players[1],team.players[0],100);
  assert.equal(team.players[0].tags,0);
});
test('individual paint snapshots and sparse changes preserve all twelve owners on both decks',()=>{
  for(const s of [0,1,2]){
    const m=setup(9,s),p=new Paint(12);
    assert(p.unpack(m.paint.pack()));
    const initial=m.paint.snapshot;
    m.paint.stamp(0,0,1.2,11,road(0,0));
    m.paint.stamp(0,0,1.1,10,0);
    const delta=m.paint.changesSince(initial);
    assert(delta);assert(p.applyChanges(delta));
    assert.deepEqual(p.grid,m.paint.grid);assert.deepEqual(p.counts,m.paint.counts);
    const before=p.grid.slice();
    assert(!p.applyChanges(btoa(String.fromCharCode(0,0,1,0x04,0,2,1,0x0d))));
    assert(!p.unpack(btoa(String.fromCharCode(255).repeat(p.byteLength))));
    assert.deepEqual(p.grid,before);
    assert.equal(personal(m,m.players[11]),m.paint.counts[11]);
  }
});
test('single-shot hitscan stops at the first enemy and at cover, with no rush or bomb bypass',()=>{
  const m=setup(2,0,2);
  const [a,ally,b,c]=m.players;
  for(const [i,p] of m.players.entries())Object.assign(p,{x:7.8,y:0,z:[18,10,-10,-18][i],yaw:0,pitch:0});
  assert.equal(trace(m,a).target,b);
  m.fire(a,false);
  assert.equal(ally.hp,100);assert.equal(b.hp,0);assert.equal(c.hp,100);
  assert.equal(a.tags,1);assert(a.reload>=1);assert.equal(a.gun,2);
  a.charge=100;
  m.step(STEP,[{...idle(),shoot:true,bomb:true,rush:true,pitch:0}]);
  assert.equal(c.hp,100);assert.equal(m.shots.length,0);assert.equal(a.rush,0);
  a.x=c.x=0;
  assert.equal(trace(m,a).target,null);
  const f=setup(10);assert(f.players.every(p=>p.gun===2));
});
test('king of the hill ignores the underpass, counts allies once and freezes when contested',()=>{
  for(const stage of [0,1,2]){
    const m=setup(3,stage,2),[a,b,c]=m.players;
    const pos={x:0,y:road(0,0),z:0};
    Object.assign(a,pos);Object.assign(b,pos);
    if(stage!==1)Object.assign(c,{...pos,y:0});
    for(let i=0;i<60;i++)advanceGoals(m,STEP);
    assert.deepEqual(scores(m),[60,0]);assert.deepEqual(labels(m),['1.0','0.0']);
    assert.equal(a.objective,60);assert.equal(b.objective,60);
    Object.assign(c,pos);advanceGoals(m,STEP);
    assert.equal(m.zones[0].control,2);assert.equal(scores(m)[0],60);
    a.dead=2;b.grounded=false;advanceGoals(m,STEP);
    assert.deepEqual(scores(m),[60,1]);
  }
});
test('three paint areas pay only for a strict majority on the correct surface',()=>{
  const m=setup(5);const [a,b,c]=m.zones;const player=m.players[0];
  m.splash(player,a.x,a.z,3.4,a.y);m.splash(player,c.x,c.z,3.4,c.y);
  m.splash(m.players[6],b.x,b.z,3.4,0);
  for(let k=0;k<60;k++)advanceGoals(m,STEP);
  assert.deepEqual(scores(m),[2,0]);assert(player.objective>0);
  m.splash(m.players[6],b.x,b.z,3.4,b.y);
  for(let k=0;k<60;k++)advanceGoals(m,STEP);
  assert.deepEqual(scores(m),[4,1]);
});
test('gold stars pay once per cooldown, and knockouts leave a temporary pickup',()=>{
  const m=setup(6),[p]=m.players;
  Object.assign(p,{x:0,y:road(0,0),z:0});
  advanceGoals(m,STEP);advanceGoals(m,STEP);
  assert.equal(p.objective,3);assert(m.stars[0].cool>0);
  m.hit(m.players[6],p,100);assert.equal(m.stars.length,8);
  advanceGoals(m,10);
  assert.equal(m.stars.length,7);
});
test('rapid bombs, the weapon relay and streak bounties all have distinct economies',()=>{
  const bombs=setup(7);
  const fire={...idle(),shoot:true};
  bombs.step(STEP,[fire]);assert(bombs.shots.length>0&&bombs.shots.every(s=>s.bomb));
  assert(bombs.players[0].cooldown<1.1);
  const m=setup(8),p=m.players[0];
  p.ink=3;
  for(let i=1;i<=3;i++){
    m.hit(m.players[i],p,100);assert.equal(p.gun,weaponFor(m.rule,0,i));assert.equal(p.ink,100);
  }
  const v=setup(11);v.players[6].streak=15;
  v.hit(v.players[6],v.players[1],100);assert.equal(v.players[1].objective,5);
  assert.equal(v.players[6].streak,0);
});
test('every match mode replicates complete objectives and scores and rejects foreign mode frames',()=>{
  for(let i=0;i<MODES.length;i++){
    const m=setup(i),guest=setup(i),wrong=setup((i+1)%MODES.length);
    let frame;
    const from=new Link({host:true,send:p=>frame=p},m,0);
    const to=new Link({host:false,send(){}},guest,6);
    m.hit(m.players[7],m.players[0],110);
    for(let tick=0;tick<60;tick++)m.step(STEP,[]);
    m.time=90;from.send(1000,null,m.events);
    const alien=new Link({host:false,send(){}},wrong,6);
    alien.accept(frame,1010);assert(!wrong.finished);
    to.accept(frame,1010);
    assert(guest.finished);assert.deepEqual(scores(m),scores(guest));
    assert.deepEqual(m.paint.grid,guest.paint.grid);
    assert.equal(m.stars.length,guest.stars.length);
    assert.equal(guest.players[0].tags,1);
    assert.equal(m.players[0].objective,guest.players[0].objective);
  }
});
test('individual leaderboards keep ties, separate modes and filter aliases',()=>{
  const r=new Records();
  assert.equal(nickname('猫<>🐈&R!'),'猫R');
  assert.equal(cleanCard({name:'a',id:'<img>'}),null);
  for(const mode of [0,4,9]){
    const m=setup(mode);
    m.players[2].points=918;m.players[2].tags=11;m.players[0].tags=11;
    r.finish(m,0);
    assert.equal(r.list('personal',mode).length,1);
    if(mode===4){
      const places=r.list('latest').map(it=>it.position);
      assert.deepEqual(places.slice(0,3),[1,1,3]);
    }
  }
  assert.equal(r.list('personal',4)[0].score,11);
});
test('voice channels isolate party sides in quick play, with all-player rooms opt-in',()=>{
  const seats=[0,1,5,2,8];
  assert(!permitted(seats,true,1,5));assert(permitted(seats,true,1,2));
  assert(permitted(seats,false,1,5));assert(!permitted(seats,false,1,1));
  assert(!permitted(seats,false,1,9));
});
