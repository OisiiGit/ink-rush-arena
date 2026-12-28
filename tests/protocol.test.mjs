import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {Traffic,envelope,allowed} from '../public/src/wire.js';
import {Match,STEP,idle} from '../public/src/match.js';
import {ROUND_TIME} from '../public/src/court.js';
import {GUNS} from '../public/src/gear.js';
import {Link} from '../public/src/sync.js';
import {Voice} from '../public/src/voice.js';
import {publicCard,cleanCard,plausibleResult,rosterCards,Records} from '../public/src/records.js';
import {invitation} from '../public/src/private-links.js';

const lobby=(host=true)=>({host,seat:host?0:1,capacity:4,members:[0,1],quick:true,mode:0,locked:false});
const start=()=>({type:'start',members:[0,1],mode:0,stage:0,team:0,song:0,wait:0,difficulty:1,
  guns:[1,2,null,null],hats:[0,1,0,0],suits:[1,2,0,0],cards:[null,null,null,null]});
const message=(r,p,from=r.host?1:0)=>allowed(r,p,from,new Traffic(),1000);

test('only the host coordinates the lineup and a transport seat cannot claim another role',()=>{
  const a=lobby(),b=lobby(false),packet=envelope(a,start());
  assert(message(b,packet));
  for(const members of [[0],[0,0,1],[0,2],[1,0],[0,1,4],[0,1,'2']]){
    assert(!message(b,{...packet,members}));
  }
  for(const extra of [{mode:1},{suits:[0]},{team:3},{song:900},{stage:99},{wait:Infinity},
      {cards:[]},{round:'unknown'},{guns:[0,null,null,null]}])assert(!message(b,{...packet,...extra}));
  assert(!message(a,packet));
  assert(!message(b,packet,3));
  assert(!message(a,{type:'gear',gun:0}));
  assert(!message(b,{type:'frame',round:packet.round}));
  assert(message(a,{type:'input',round:packet.round}));
  for(const type of ['frame','final','drop','roster','again','joined','left','start','error']){
    assert(!message(a,{...packet,type,from:0}));
  }
});

test('fresh rematch IDs exclude delayed controls, voice and results',()=>{
  const a=lobby(),first=envelope(a,start());
  const b={...lobby(false),locked:true,round:first.round};
  assert(!message(b,first));
  assert(!message(b,{type:'drop',seat:1,round:first.round}));
  const previous=envelope(a,{type:'input'});
  assert(message(a,previous));
  assert(message(b,envelope(a,{type:'final'})));
  const reset=envelope(a,{...start(),type:'again'});
  assert(message(b,reset));
  assert(!message(a,previous));
  b.locked=false;
  const second=envelope(a,start());
  assert.notEqual(second.round,first.round);
  assert(!message(a,previous));
  assert(!message(a,{...previous,type:'voice',op:'hello',to:0}));
  assert(message(b,second));
  Object.assign(b,{locked:true,round:second.round});
  assert(!message(b,{type:'final',round:first.round}));
  assert(!message(b,{type:'roster'}));
});

test('channel budgets stay independent and recover by elapsed time',()=>{
  const traffic=new Traffic();
  for(let i=0;i<90;i++)assert(traffic.allow('input',10));
  assert(!traffic.allow('input',10));
  assert(!traffic.allow('input',0));
  assert(traffic.allow('ping',10));
  assert(traffic.allow('input',45));
  assert(!traffic.allow('unknown',50));
  const other=new Traffic();
  for(let t=0;t<93_000;t+=50)assert(other.allow('input',t));
});

test('movement, ink, hit points and fire cadence remain on the simulation clock',()=>{
  const m=new Match(true);
  m.time=0;
  for(const p of m.players)p.bot=false;
  const guest=m.players[2],host=m.players[0];
  const link=new Link({host:true,send(){}},m,0,2,1);
  const control={type:'input',seq:1,jump:0,bomb:0,rush:0,control:[1,1,0,0,1,0]};
  const x=guest.x,z=guest.z,home=host.x;
  for(let i=1;i<=60;i++){
    link.accept({...control,seq:i,points:12345,ink:108,hp:120,seat:0,x:0,z:0,gun:2,tags:100},i*16);
    const inputs=[];inputs[2]=link.remoteInput(i*16);
    m.step(STEP,inputs);
  }
  assert.equal(host.x,home);
  assert(Math.hypot(guest.x-x,guest.z-z)<=6.26);
  assert.equal(guest.gun,0);
  assert(guest.fired>0&&guest.fired<=Math.ceil(1/GUNS[0].delay));
  assert.equal(guest.hp,100);
  assert.equal(guest.tags,0);
  assert.notEqual(guest.points,12345);
  assert(Math.abs(100-guest.ink-guest.fired*GUNS[0].cost)<.001);
});

test('reordered triggers and invalid inputs do not duplicate actions or poison sequence numbers',()=>{
  const m=new Match(true),link=new Link({host:true},m,0,2);
  const p={type:'input',seq:1,jump:1,bomb:1,rush:1,control:[0,0,1,0,1,0]};
  link.accept(p,40);assert(link.remoteInput(41).bomb);
  for(const edit of [{seq:1},{seq:2,bomb:0},{seq:2,rush:-1},{seq:2,jump:1.3},{seq:3,control:[0,0,0,0,2,1]},
    {seq:4,control:[0,NaN,0,0,1,0]},{seq:Number.MAX_SAFE_INTEGER}]){
    link.accept({...p,...edit},45);assert.equal(link.received,1);
    const d=link.remoteInput(46);assert(!d.bomb&&!d.jump&&!d.rush);
  }
  link.accept({...p,seq:2,bomb:2},50);
  assert(!link.remoteInput(901).shoot);
  link.accept({...p,seq:3,bomb:2},912);
  assert(!link.remoteInput(913).bomb);
});

test('bad snapshots leave player state, scores, paint and acknowledgement untouched',()=>{
  const h=new Match(true),c=new Match(true);
  let frame;
  const server=new Link({host:true,send:p=>frame=p},h,0);
  const client=new Link({host:false,send(){}},c,2);
  h.time=1;h.players.forEach(p=>p.bot=false);
  h.step(STEP,[{...idle(),shoot:true}]);server.send(20,null,[]);
  const paint=c.paint.pack();
  for(const corrupt of [f=>f.p[0][9]=102,f=>f.p[1][10]=-2,f=>f.p[1][7]=19,
    f=>f.p[0][15]=-1,f=>f.p[0][16]=50000,f=>f.p[0][17]=.5,
    f=>f.p[1][19]=3,f=>f.p[1][23]=3,f=>f.p[1][24]=1.3,f=>f.b[0][9]=80,
    f=>f.b[0][1]=5,f=>f.g[1]=-1,f=>f.time=Infinity,f=>f.fx=Array(81).fill([]),
    f=>f.ack='1',f=>f.seq=Number.MAX_SAFE_INTEGER]){
    const f=structuredClone(frame);corrupt(f);client.accept(f,54);
    assert.equal(client.received,0);
    assert.equal(c.paint.pack(),paint);assert.equal(c.players[0].ink,100);
    assert.equal(c.players[0].hp,100);assert(!c.finished);
  }
  client.accept(frame,59);assert.equal(client.received,1);
});

test('sniper reloads reach guests on every difficulty, including the last shot of a round',()=>{
  for(const mode of [2,10])for(const difficulty of [0,1,2]){
    const host=new Match(true,6,mode),guest=new Match(true,6,mode);
    host.options={difficulty};guest.options={difficulty};
    const bot=host.players[1];
    let frame;
    const server=new Link({host:true,send:p=>frame=p},host,0);
    const client=new Link({host:false,send:p=>server.accept(p,300)},guest,6);
    host.time=ROUND_TIME-1;
    host.fire(bot,false);
    assert(bot.reload>1.2);
    server.send(100,null,host.events);
    const invalid=structuredClone(frame);
    invalid.p[1][24]=bot.reload+.01;
    client.accept(invalid,105);
    assert.equal(client.received,0);
    client.accept(frame,110);
    assert.equal(client.received,1);
    assert.equal(guest.players[1].reload,Math.round(bot.reload*1000)/1000);
    host.time=ROUND_TIME;
    server.send(205,null,[]);
    client.accept(frame,210);
    assert.equal(guest.finished,true);
    assert.equal(server.finalAck,true);
  }
});

test('a room identifier is temporary, and old or duplicate cards do not join a new roster',()=>{
  const local={id:'ABCDEFGH',name:'あおネコ'};
  const a=publicCard(local),b=publicCard(local);
  assert.notEqual(a.id,b.id);assert.notEqual(a.id,local.id);assert.equal(a.name,local.name);
  assert.deepEqual(Object.keys(a).sort(),['id','name']);
  assert(cleanCard(publicCard(local,true)));
  assert.equal(cleanCard({name:'<>',id:local.id}),null);
  const user={...lobby(false),members:[0,1,2]};
  assert.deepEqual(rosterCards(user,[b,null,b,local],a),[b,a,null,null]);
  assert.deepEqual(rosterCards(user,[a,b,null,null],a),[null,a,null,null]);
});

test('invite codes stay in the URL fragment and unrelated parameters are discarded',()=>{
  const u=invitation('https://game.example/play/?v=preview#motion=discard','ABCD34');
  assert.equal(u.search,'');assert.equal(u.hash,'#room=ABCD34');
  assert.equal(u.origin+u.pathname,'https://game.example/play/');
});

test('an incomplete or inconsistent finish cannot replace an existing local record',()=>{
  const m=new Match(true);m.options={stage:0};m.time=ROUND_TIME;
  const r=new Records();
  assert(!plausibleResult(m,2300));
  assert(plausibleResult(m,93_000));
  m.players[0].tags=4;
  assert(!plausibleResult(m,93_000));
  const rows=r.finish(m,0,false);
  assert.equal(rows.length,4);
  assert.equal(r.latest.length,0);assert.equal(r.rivals.length,0);assert.equal(r.personal.length,0);
  m.players[1].deaths=4;m.players[1].respawnSerial=3;
  assert(plausibleResult(m,93_000));
});

test('voice is opt-in and relayed signalling contains no unrecognised payloads',()=>{
  const sent=[],room={...lobby(),members:[0,1,2,3],send:(p,to)=>sent.push([p,to])};
  const v=new Voice(room,()=>{});
  assert.equal(v.mode,'off');
  const key='A'.repeat(87)+'=';
  const signal={type:'voice',op:'hello',sid:7,from:0,to:3,key,note:'ignored'};
  v.relay(signal,1);assert.deepEqual(sent,[[{type:'voice',op:'hello',sid:7,from:1,to:3,key,round:undefined},3]]);
  v.relay({...signal,to:2},1);
  v.relay({...signal,op:'offer',reply:4,sdp:'m=video 0'},1);
  v.relay({...signal,op:'offer',reply:4,sdp:'m=audio 0\nm=audio 1'},1);
  v.relay({...signal,sid:-1},1);
  v.relay({...signal,to:0},2);
  assert.equal(sent.length,1);
  assert.equal(v.links.size,0);assert(!v.mic);
  v.close();
});

test('browser policy authorises the exact local import map and only selected network endpoints',async()=>{
  const page=(await readFile(new URL('../public/index.html',import.meta.url),'utf8')).replace(/\r\n/g,'\n');
  const raw=page.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1];
  const policy=page.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)[1];
  const hash=createHash('sha256').update(raw).digest('base64');
  assert(policy.includes("script-src 'self' 'sha256-"+hash+"';"));
  const {relayURL,waitingForRelay}=await import('../public/src/gateway.js');
  const site={hostname:'oisiigit.github.io',protocol:'https:'};
  let target='';
  if(!waitingForRelay(site)){
    const relay=new URL(relayURL(site));
    assert.match(relay.href,/^wss:\/\/soda-splash-relay\.[a-z0-9][a-z0-9-]{0,61}[a-z0-9]\.workers\.dev\/soda\/v1$/);
    target=' '+relay.origin;
  }
  assert.deepEqual(policy.split(';').map(x=>x.trim()).filter(x=>x.startsWith('connect-src')),["connect-src 'self'"+target]);
  assert(!policy.includes('peerjs.com'));
  assert(policy.includes("object-src 'none'"));
  assert(!policy.includes("'unsafe-eval'"));
  assert(page.includes('name="referrer" content="no-referrer"'));
  assert.equal((page.match(/<script\b/g)||[]).length,2);
});
