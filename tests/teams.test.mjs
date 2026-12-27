import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {MAX_PLAYERS,SIZES,playerFor,playerName,seats,teamSize} from '../public/src/squads.js';
import {Match,idle,STEP} from '../public/src/match.js';
import {Paint} from '../public/src/paint.js';
import {Link} from '../public/src/sync.js';
import {setStage,covers,inside,spawnFor,RADIUS,elevation,ROUND_TIME} from '../public/src/court.js';
import {chooseHats} from '../public/src/wardrobe.js';
import {Scene,PerspectiveCamera} from '../public/vendor/three.module.js';
import {Surge} from '../public/src/surge.js';
import {Bombs} from '../public/src/bombs.js';
import {Wakes} from '../public/src/wake.js';

test('joins alternate teams with a full or sparse room, even after reusing a seat',()=>{
  assert.equal(MAX_PLAYERS,12);
  for(const n of [0,1,-1,5,7,9,18,NaN,'6'])assert.equal(teamSize(n),2);
  for(const size of SIZES)for(const host of [0,1]){
    const list=seats(2*size);
    list.push(...list.splice(1,2));
    for(let n=1;n<=list.length;n++){
      const members=list.slice(0,n);
      const ids=members.map(seat=>playerFor(seat,members,host,size));
      assert.equal(new Set(ids).size,n);
      assert(ids.every((id,i)=>Math.floor(id/size)===(host+i)%2));
      assert.equal(playerFor(90,members,host,size),-1);
    }
    const players=new Match(true,size).players;
    list.forEach(seat=>{
      const p=players[playerFor(seat,list,host,size)];
      p.bot=false;p.seat=seat;
    });
    chooseHats(players,seats(size*2).map(seat=>seat%6));
    for(const p of players)assert.equal(p.hat,p.seat%6);
    assert.equal(new Set(players.map(p=>playerName(p,host*size))).size,players.length);
  }
});

test('all six mirrored start pairs have clear space and respawn on their own paint',()=>{
  for(const stage of [0,1,2]){
    setStage(stage);
    for(const size of SIZES){
      const m=new Match(false,size);
      assert.equal(m.players.length,size*2);
      for(const p of m.players){
        const start=spawnFor(p.id,size);
        assert.equal(p.team,Number(p.id>=size));
        assert.equal(elevation(start.x,start.z),0);
        assert(!covers.some(b=>inside(b,start.x,start.z,RADIUS+1)));
        assert.equal(m.paint.at(p.x,p.z,p.y),p.team);
        const mirror=m.players[(p.id+size)%(size*2)];
        assert.equal(p.x,-mirror.x);
        assert.equal(p.z,-mirror.z);
        for(const q of m.players)if(q!==p)assert(Math.hypot(p.x-q.x,p.z-q.z)>2.5);
        p.x=0;p.z=0;p.hp=1;m.respawn(p);
        assert.deepEqual([p.x,p.z,p.yaw],[start.x,start.z,start.yaw]);
      }
    }
  }
});

test('12 real player slots can fire 60 fan pellets and 12 bombs in the same tick',()=>{
  setStage(0);
  const m=new Match(true,6),guest=new Match(true,6),frames=[];
  const host=new Link({host:true,send:f=>frames.push(f)},m,0,11,11);
  const other=new Link({host:false,send(){}},guest,11,0);
  m.players.forEach(p=>{p.bot=false;p.gun=1;});
  m.time=0;
  m.step(STEP,m.players.map(p=>({...idle(p.yaw),shoot:true,bomb:true})));
  assert.equal(m.shots.length,72);
  host.send(0,null,m.events.splice(0));
  const frame=frames[0];
  assert(JSON.stringify(frame).length<50000);
  other.accept(frame,3);
  assert.equal(guest.shots.length,72);
  const bombs=new Bombs(new Scene(),6);
  bombs.begin();
  for(const b of guest.shots.filter(b=>b.bomb))bombs.draw(b,0);
  assert.equal(bombs.items.filter(i=>i.bottle.visible).length,12);
  assert.equal(guest.events.filter(e=>e.id===11).length,2);
  assert(guest.shots.filter(b=>b.owner===11).every(b=>b.team===1));
  const before=guest.time;
  other.accept({...frame,seq:2,time:30,p:frame.p.slice(0,4)},5);
  assert.equal(guest.time,before);
});

test('small map changes are acknowledged, atomically validated and repaired after a missed packet',()=>{
  setStage(2);
  const h=new Match(true,6),c=new Match(true,6);
  let frame;
  const host=new Link({host:true,send:f=>frame=f},h,0,11,11);
  const client=new Link({host:false,send:p=>host.accept(p,1000)},c,11,0);
  const send=now=>host.send(now,null,[]);
  const accept=now=>{client.accept(frame,now);client.send(now,idle(Math.PI),[]);};
  send(0);accept(0);
  const base=frame.mv;
  h.paint.stamp(0,0,1.3,1,5.15);
  send(175);
  assert.equal(frame.base,base);
  assert(frame.map.length<h.paint.pack().length);
  accept(175);
  assert.deepEqual(c.paint.grid,h.paint.grid);
  h.paint.stamp(0,0,.82,0,0);
  send(355); // deliberately lost
  assert(Number.isInteger(frame.base));
  h.paint.stamp(2,4,1,1,5.15);
  send(565);assert(!frame.map);
  accept(565);
  send(870);assert.equal(frame.base,undefined);
  accept(870);
  assert.deepEqual(h.paint.grid,c.paint.grid);
  const before=c.paint.pack();
  for(const corrupt of ['-',btoa('\x00\x00\x02\x10\xff'),btoa('\xff\xff\x01\x01'),btoa('\x00\x05\x00')]){
    assert.equal(c.paint.applyChanges(corrupt),false);
    assert.equal(c.paint.pack(),before);
  }
  h.time=ROUND_TIME;
  h.paint.stamp(0,0,2,0,5.15);
  h.players[11].tags=13;
  send(890);
  assert.equal(frame.base,undefined);
  client.accept({...frame,map:'broken'},891);
  assert(!c.finished);
  accept(892);
  assert(host.finalAck&&c.finished);
  assert.deepEqual(c.paint.grid,h.paint.grid);
  assert.equal(c.players[11].tags,13);
});

test('successive compressed patches replay mixed floor and deck coverage exactly',()=>{
  let seed=9031;
  const rnd=()=>((seed=(1664525*seed+1013904223)>>>0)/4294967296);
  for(const stage of [0,1,2]){
    setStage(stage);
    const h=new Paint(),c=new Paint();
    for(let turn=0;turn<125;turn++){
      h.pack();const base=h.snapshot;
      for(let j=0;j<9;j++)h.stamp(30*rnd()-15,42*rnd()-21,rnd()*2+.4,rnd()<.5?0:1,rnd()<.6?0:5);
      const patch=h.changesSince(base);
      assert(patch?c.applyChanges(patch):c.unpack(h.pack()));
      assert.deepEqual(c.counts,h.counts);
      assert.deepEqual(c.grid,h.grid);
    }
  }
});

test('Blender LOD has matching joints, pivots, colours and fewer than 25% of the triangles',async()=>{
  const read=async path=>{
    const file=await readFile(new URL('../public/assets/'+path,import.meta.url));
    return JSON.parse(file.subarray(20,20+file.readUInt32LE(12)).toString());
  };
  const near=await read('mochi.glb'),far=await read('mochi-distance.glb');
  const total=g=>g.meshes.flatMap(m=>m.primitives).reduce((n,p)=>n+g.accessors[p.indices].count/3,0);
  assert(total(far)<total(near)/4);
  assert.deepEqual(near.nodes.map(n=>[n.name,n.translation]),far.nodes.map(n=>[n.name,n.translation]));
  assert(far.meshes.every(m=>m.primitives.every(p=>p.attributes.COLOR_0!==undefined)));
});

test('burst pool and wakes remain bounded during concurrent KOs, reduced motion clears bursts',()=>{
  setStage(2);
  const scene=new Scene(),surge=new Surge(scene),camera=new PerspectiveCamera(),wakes=new Wakes(scene,12);
  const m=new Match(true,6);
  for(let i=0;i<55;i++)surge.emit({x:0,y:1,z:0,type:'blast',team:i%2,serial:i});
  surge.update(.055,camera);
  assert.equal(surge.jets.count,16);
  assert.equal(surge.front.count,16);
  assert(surge.light.w>0);
  assert(surge.events.every(p=>p.height*3.53+p.y<=5.15-.46+.001));
  for(let i=0;i<80;i++){
    for(const p of m.players){p.diving=true;p.speed=10;p.x+=.05;}
    wakes.update(m.players,i/60);
  }
  assert.equal(wakes.tracks.length,12);
  assert(wakes.mesh.geometry.drawRange.count>0);
  assert(wakes.mesh.geometry.drawRange.count<=wakes.xyz.count);
  surge.update(.032,camera,true);
  assert.equal(surge.jets.count+surge.front.count+surge.light.w,0);
  surge.dispose();
});

test('both flanks of the marina lead to free navigation nodes for large bot teams',()=>{
  setStage(1);
  for(const size of [4,6]){
    const match=new Match(false,size);
    match.time=0;
    for(const p of match.players)p.bot=true;
    match.step(STEP,{});
    for(const p of match.players.filter(p=>[1,2].includes(p.id%size))){
      const q=p.mind.goal;
      assert(q.upper);
      assert(!covers.some(box=>box.upper&&inside(box,q.x,q.z,RADIUS)));
    }
  }
});
