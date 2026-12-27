import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile} from 'node:fs/promises';
import {ARENAS,stageId,homeStage,venue} from '../public/src/venues.js';
import {rotation,SONGS,songFile,songId} from '../public/src/playlist.js';
import {BattleMusic} from '../public/src/music.js';
import {shot} from '../public/src/venue-menu.js';
import {MODES} from '../public/src/rules.js';
import {advanceGoals} from '../public/src/goals.js';
import {Match} from '../public/src/match.js';
import {setStage,solidAt,CELL,SLAB,WIDTH,LENGTH,BODY_HEIGHT,covers,decks,springs,SPRING_RADIUS,inside,deckAt,deckHeight,road,elevation,RADIUS} from '../public/src/court.js';

test('the 12 modes each have a distinct playable topology in addition to three classic maps',()=>{
  assert.equal(ARENAS.length,15);
  const names=new Set(),shapes=new Set();
  for(const [id] of MODES.entries()){
    const a=venue(homeStage(id));
    assert.equal(a.mode,id);assert(a.light>=0&&a.light<3);
    names.add(a.name);setStage(a.id);
    shapes.add(JSON.stringify(decks.map(d=>[d.x,d.z,d.w,d.d])));
    assert(decks.length>0&&covers.length>=10&&a.hint);
  }
  assert.equal(names.size,MODES.length);
  assert.equal(shapes.size,MODES.length);
  for(const v of [-1,NaN,15,999,2.2,null,'3'])assert.equal(stageId(v),0);
  setStage(0);
});

test('all 15 previews and all four songs are served from the game subdirectory',async()=>{
  for(const {id} of ARENAS){
    const path=new URL(shot(id),new URL('../public/',import.meta.url));
    const data=await readFile(path);
    assert(data.length>3000);
    assert.equal(data.toString('ascii',8,12),'WEBP');
    assert.equal(data.readUInt32LE(4)+8,data.length);
  }
  assert.equal(SONGS.length,4);
  const paths=new Set();
  for(let i=0;i<SONGS.length;i++){
    const file=songFile(i);
    assert(file.pathname.endsWith('/public/assets/'+SONGS[i].file+'.mp3'));
    const data=await readFile(file);assert(data.length>1200000&&data.length<4000000);
    assert(data[0]===255||data.toString('ascii',0,3)==='ID3');
    paths.add(file.pathname);
  }
  assert.equal(paths.size,4);
});

test('shuffle bags are stable during a search, exhaust the pool and avoid adjacent repeats',()=>{
  for(const n of [4,12]){
    for(const rand of [()=>0,()=>.52,()=>.99999]){
      let last=0;
      const bag=rotation(n,last,rand);
      for(let loop=0;loop<8;loop++){
        const seen=new Set();
        for(let k=0;k<n;k++){
          const id=bag.next();
          assert.equal(bag.next(),id);
          assert.notEqual(id,last);
          bag.played(id);
          seen.add(id);last=id;
        }
        assert.equal(seen.size,n);
      }
      bag.played(2);assert.notEqual(bag.next(),2);
    }
  }
});

test('a slower audio decode cannot silently replace the selected song',async t=>{
  const music=new BattleMusic();
  const decoded=[];
  t.mock.method(globalThis,'fetch',async url=>({ok:true,arrayBuffer:async()=>String(url)}));
  const ctx={decodeAudioData:src=>new Promise(done=>decoded.push(()=>done(src)))};
  music.prepare(ctx);const first=music.loading;
  await new Promise(setImmediate);
  music.select(2);music.prepare(ctx);const second=music.loading;
  await new Promise(setImmediate);assert.equal(decoded.length,2);
  decoded[1]();await second;decoded[0]();await first;
  assert.equal(music.buffer,songFile(2).href);assert.equal(music.track,2);
  music.select(2);assert(music.buffer);
  music.select(-9);assert.equal(music.buffer,null);assert.equal(music.track,0);
  assert.equal(songId('3'),0);
});

for(const a of ARENAS.slice(3))test(a.name+' has two clear layers, safe spawns and reachable launch targets',()=>{
  setStage(a.id);
  try{
    for(const d of decks){
      assert(Math.abs(d.x)+d.w/2<=WIDTH/2&&Math.abs(d.z)+d.d/2<=LENGTH/2);
      for(const side of [-1,1]){
        assert(Number.isInteger((d.x+side*d.w/2)/CELL));
        assert(Number.isInteger((d.z+side*d.d/2)/CELL));
      }
      for(const b of decks)if(d!==b)
        assert(Math.abs(d.x-b.x)>=(d.w+b.w)/2||Math.abs(d.z-b.z)>=(d.d+b.d)/2);
      for(let x=d.x-d.w/2;x<=d.x+d.w/2;x+=CELL)for(let z=d.z-d.d/2;z<=d.z+d.d/2;z+=CELL)
        assert(deckHeight(d,x,z)-elevation(x,z)>=(d.ramp?-1e-6:BODY_HEIGHT+SLAB));
    }
    for(const b of covers){
      for(const x of [b.x-b.w/2,b.x+b.w/2])for(const z of [b.z-b.d/2,b.z+b.d/2]){
        assert(Math.abs((b.upper?road:elevation)(x,z)-b.y)<.11);
        assert(!deckAt(x,z)?.ramp);
      }
      assert(covers.some(c=>c.x===-b.x&&c.z===-b.z&&c.upper===b.upper&&c.w===b.w&&c.d===b.d));
    }
    for(const p of springs){
      assert(!deckAt(p.x,p.z)&&elevation(p.x,p.z)===0);
      assert(deckAt(p.toX,p.toZ));
      assert(!covers.some(c=>c.upper?inside(c,p.toX,p.toZ,RADIUS):inside(c,p.x,p.z,SPRING_RADIUS)));
    }
    for(const mode of [0,4])for(const size of [2,4,6]){
      const m=new Match(true,size,mode);
      for(const p of m.players){
        assert(!deckAt(p.x,p.z)?.ramp);
        assert(!covers.some(b=>!b.upper&&inside(b,p.x,p.z,RADIUS+.1)));
        assert(!springs.some(j=>Math.hypot(j.x-p.x,j.z-p.z)<SPRING_RADIUS+RADIUS));
        assert.equal(p.y,elevation(p.x,p.z));
      }
    }
    const m=new Match(true,6,a.mode);
    for(const g of [...m.zones,...m.stars]){
      assert(!covers.some(c=>inside(c,g.x,g.z,RADIUS+.2)&&Math.abs(c.y-g.y)<.3));
      if(g.indices)assert(g.indices.length>180);
    }
  }finally{setStage(0);}
});

test('custom mode objectives stay clear of cover and all seven stars can be picked up on every court',()=>{
  try{
    for(const arena of ARENAS){
      setStage(arena.id);
      for(const mode of [3,5,6]){
        const m=new Match(true,2,mode);
        for(const g of [...m.zones,...m.stars]){
          const description=arena.name+' at '+g.x+', '+g.z;
          assert(!solidAt(g.x,g.y+.2,g.z),description);
          assert(!covers.some(c=>inside(c,g.x,g.z,RADIUS+.25)&&
            c.y<g.y+BODY_HEIGHT&&c.y+c.h>g.y+.08),description);
          assert(!springs.some(p=>Math.hypot(p.x-g.x,p.z-g.z)<SPRING_RADIUS+RADIUS&&g.y<.6),description);
          if(g.indices)assert(g.indices.length>180,description);
          if(g.worth){
            const p=m.players[0],before=p.objective;
            Object.assign(p,{x:g.x,y:g.y,z:g.z});
            advanceGoals(m,1/60);
            assert.equal(p.objective,before+g.worth,description);
          }
        }
        if(mode===6)assert.equal(m.players[0].objective,9,arena.name);
      }
    }
  }finally{setStage(0);}
});
