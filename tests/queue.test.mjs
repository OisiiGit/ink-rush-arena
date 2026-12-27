import test from 'node:test';
import assert from 'node:assert/strict';
import { MAX_PLAYERS,playerFor,roundSize,seats } from '../public/src/squads.js';
import { queueSummary,launchAt,searchTime,SEARCH_LIMIT } from '../public/src/queue.js';
import { Match } from '../public/src/match.js';
import { setStage } from '../public/src/court.js';
import { homeStage } from '../public/src/venues.js';
import { chooseHats } from '../public/src/wardrobe.js';

const randomRoom=n=>({random:true,capacity:MAX_PLAYERS,size:6,members:seats(n)});

test('an open lobby counts down from 3 minutes with a hard deadline',()=>{
  assert.equal(SEARCH_LIMIT,180000);
  assert.equal(searchTime(SEARCH_LIMIT),'3:00');
  assert.equal(searchTime(179978),'3:00');
  assert.equal(searchTime(179000),'2:59');
  assert.equal(searchTime(810),'0:01');
  assert.equal(searchTime(-3500),'0:00');
  const a=randomRoom(2);
  const t=102000,deadline=t+SEARCH_LIMIT;
  assert.equal(launchAt(a,1,t,deadline),0);
  const first=launchAt(a,2,t+3400,deadline);
  assert.equal(first,t+16900);
  assert.equal(launchAt(a,8,t+6000,deadline,first),first);
  assert.equal(launchAt(a,12,t+6500,deadline,first),t+9700);
  assert.equal(launchAt(a,1,t+7100,deadline,first),0);
  assert.equal(launchAt(a,2,deadline-500,deadline),deadline);
  assert.equal(launchAt(a,2,deadline,deadline),deadline);
});

test('two real players get two bots, one real player can never start a random room',()=>{
  const room=randomRoom(1),loadout=Array(12).fill(null);
  loadout[0]=1;
  assert(!queueSummary(room,loadout).canStart);
  room.members.push(11);
  assert(!queueSummary(room,loadout).canStart);
  loadout[11]=0;
  assert.deepEqual(queueSummary(room,loadout),{count:2,ready:2,total:4,bots:2,canStart:true});
  const p=new Match(true,roundSize(room)).players;
  for(const person of p){person.seat=room.members.find(n=>playerFor(n,room.members,1,2)===person.id);person.bot=person.seat===undefined;}
  const hats=seats(12).map(i=>i%6);chooseHats(p,hats);
  assert.equal(p[0].hat,5);
  assert.equal(p[2].hat,0);
  assert.equal(p.filter(v=>v.bot).length,2);
  assert.notEqual(p[0].team,p[2].team);
});

test('random games start with evenly sized sides from 4 to 12 across all twelve arenas',()=>{
  for(let count=2;count<=MAX_PLAYERS;count++){
    const room=randomRoom(count);
    const n=roundSize(room);
    const info=queueSummary(room,seats(12).map(i=>i%3));
    assert.equal(info.total,Math.max(4,count+count%2));
    assert.equal(info.total,count+info.bots);
    assert(info.canStart);
    for(const host of [0,1]){
      const ids=room.members.map(s=>playerFor(s,room.members,host,n));
      assert.equal(new Set(ids).size,count);
      assert(ids.every((id,i)=>Math.floor(id/n)===(host+i)%2));
    }
    for(let mode=0;mode<12;mode++){
      setStage(homeStage(mode));
      const game=new Match(true,n,mode);
      assert.equal(game.players.length,info.total);
      for(const player of game.players)assert([player.x,player.y,player.z].every(Number.isFinite));
    }
  }
  const fixed={...randomRoom(2),random:false};
  assert.equal(roundSize(fixed),6);
});
