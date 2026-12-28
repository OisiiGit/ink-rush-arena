import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {once} from 'node:events';
import {readFile,readdir} from 'node:fs/promises';
import {WebSocket} from 'ws';
import {attachRelay} from '../broker.mjs';
import {laneFor,newRoomCode,readLane,protocolsFor,fitsLane} from '../public/src/lanes.js';
import {DailyBudget,DAILY_UNITS,LobbyCredits} from '../daily-budget.mjs';
import {identity,sessionKey,seal,unseal,compress,expand,SAMPLES,cleanSignal} from '../public/src/speech.js';
import {relayURL,waitingForRelay} from '../public/src/gateway.js';
import {Match,idle} from '../public/src/match.js';
import {Link} from '../public/src/sync.js';
import {relayWriter} from '../public/src/room.js';
import {ROUND_TIME} from '../public/src/court.js';
import {envelope} from '../public/src/wire.js';

const site='https://oisiigit.github.io';
async function setup(t,consume){
  const port=!consume&&process.env.SODA_TEST_WORKER_PORT;
  if(port)assert(/^[1-9][0-9]{0,4}$/.test(port)&&+port<65536);
  const app=createServer();
  const relay=attachRelay(app,{allowOrigin:o=>o===site,consume});
  app.listen(0,'127.0.0.1');await once(app,'listening');
  const url='ws://127.0.0.1:'+(port||app.address().port)+'/soda/v1';
  const sockets=[];
  t.after(async()=>{
    for(const sock of sockets)sock.terminate();
    relay.close();
    await new Promise(done=>app.close(done));
  });
  const open=async(action='open',args={})=>{
    const request={action,teamSize:6,mode:4,...args};
    const socket=new WebSocket(url,protocolsFor(request),{origin:site});
    sockets.push(socket);
    const messages=[];
    const send=obj=>socket.send(JSON.stringify(obj));
    const post=(packet,to)=>send({action:'data',packet,to});
    const next=async()=>{
      if(messages.length)return messages.shift();
      await once(socket,'message',{signal:AbortSignal.timeout(port?12000:3500)});
      return messages.shift();
    };
    socket.on('message',data=>messages.push(JSON.parse(data.toString())));
    await once(socket,'open');
    send(request);
    const info=await next();
    return {socket,messages,send,post,next,info};
  };
  return {open,url};
}

function roster(seats,mode=4){
  return {type:'start',members:seats,mode,stage:mode+3,team:0,song:0,wait:0,difficulty:1,
    guns:Array.from({length:12},(_,i)=>seats.includes(i)?0:null),
    hats:Array(12).fill(0),suits:Array(12).fill(0),cards:Array(12).fill(null)};
}

test('published client has one pinned relay or stays closed, with no active direct peer API',async()=>{
  const app=new URL('../public/src/',import.meta.url);
  for(const file of await readdir(app)){
    if(!file.endsWith('.js'))continue;
    const script=await readFile(new URL(file,app),'utf8');
    assert.doesNotMatch(script,/RTCPeerConnection|window\.Peer\b|[.]peerjs[.]com|onicecandidate|iceServers|['"](?:stun|turn)s?:/i,file);
  }
  const request=new URL(site+'/ink-rush-arena/?relay=ws://example.invalid/#relay=ws://example.invalid');
  if(waitingForRelay(request))assert.throws(()=>relayURL(request),/IP保護/);
  else assert.match(relayURL(request),/^wss:\/\/soda-splash-relay\.[a-z0-9-]+\.workers\.dev\/soda\/v1$/);
  assert.equal(relayURL(new URL('http://localhost:4000/?server=other')),'ws://localhost:4000/soda/v1');
  assert.throws(()=>relayURL(new URL('file:///index.html')),/IP保護/);
});

test('relay isolates seats, accepts only its own route and origin, forwards no connection metadata',async t=>{
  const {open,url}=await setup(t);
  for(const [address,origin,protocol] of [[url,'https://example.invalid',['soda-v1','lane-f0']],[url+'?join=1',site,['soda-v1','lane-f0']],[url,site,'unknown']]){
    const socket=new WebSocket(address,protocol,{origin});
    const [err]=await once(socket,'error');
    assert.match(err.message,/403/);
  }
  const a=await open(),b=await open('join',{code:a.info.code});
  assert.deepEqual(Object.keys(a.info).sort(),['action','code','mode','seat','teamSize']);
  assert.equal(a.info.seat,0);assert.equal(b.info.seat,1);
  assert.deepEqual(await a.next(),{action:'joined',from:1});
  b.post({type:'final',seq:999},0);
  b.post({type:'gear',gun:1,hat:2,suit:1,from:0,ip:'ignored',card:{name:'Mint',id:'ABC23344',address:'ignored'}},0);
  const value=await a.next();
  assert.deepEqual(value,{action:'data',from:1,packet:{type:'gear',gun:1,hat:2,suit:1,card:{name:'Mint',id:'ABC23344'}}});
  assert(!JSON.stringify(value).includes('127.0.0.1'));
});

test('12-player relay supports large FFA maps, acknowledgements and reusable private rooms',async t=>{
  const {open}=await setup(t);
  const host=await open(),guests=[];
  for(let n=1;n<12;n++){
    const g=await open('join',{code:host.info.code});
    assert.equal(g.info.seat,n);
    assert.deepEqual(await host.next(),{action:'joined',from:n});guests.push(g);
  }
  assert.equal((await open('join',{code:host.info.code})).info.reason,'full');
  const members=Array.from({length:12},(_,i)=>i),room={};
  const start=envelope(room,roster(members));
  host.post(start);
  for(const g of guests)assert.deepEqual((await g.next()).packet,start);
  const h=new Match(true,6,4),c=new Match(true,6,4),guest=guests.at(-1);
  let frame;
  const authority=new Link({host:true,send:p=>{frame=envelope(room,p);host.post(frame,11);}},h,0,11,11);
  const viewer=new Link({host:false,send:p=>guest.post(envelope(room,p),0)},c,11,0);
  for(let i=0;i<h.paint.grid.length;i++)h.paint.update(i,i%12+1);
  h.time=58;
  authority.send(1,idle(),[]);
  assert(JSON.stringify(frame).length>16300);
  const message=await guest.next();
  assert.equal(message.from,0);
  viewer.accept(message.packet,2);assert.equal(viewer.received,1);
  assert.equal(c.paint.grid.findIndex((value,i)=>value!==h.paint.grid[i]),-1);
  assert.deepEqual(c.paint.counts,h.paint.counts);
  h.time=ROUND_TIME;authority.send(100,idle(),[]);
  viewer.accept((await guest.next()).packet,101);
  assert(c.finished);
  authority.accept((await host.next()).packet,103);
  assert(authority.finalAck);
  assert.deepEqual(guests[0].messages,[]);
  host.post(envelope(room,{...roster(members),type:'again'}));
  for(const g of guests)assert.equal((await g.next()).packet.type,'again');
  const restart=envelope(room,roster(members));
  host.post(restart);assert.notEqual(start.round,restart.round);
  for(const g of guests)assert.deepEqual((await g.next()).packet,restart);
  guest.post({type:'ack',round:start.round},0);
  guest.post({type:'ack',round:restart.round},0);
  assert.deepEqual((await host.next()).packet,{type:'ack',round:restart.round});
});

test('random queue shares the mode, with a separate pool after a match has started',async t=>{
  const {open}=await setup(t);
  const a=await open('match',{random:true,mode:0}),b=await open('match',{random:true,mode:8});
  assert.equal(a.info.code,b.info.code);assert.equal(b.info.mode,0);
  assert.equal((await a.next()).from,1);
  const p=envelope({},roster([0,1],0));a.post(p);
  assert.deepEqual((await b.next()).packet,p);
  const c=await open('match',{random:true});
  assert.notEqual(a.info.code,c.info.code);assert.equal(c.info.seat,0);
  assert.equal((await open('join',{code:c.info.code})).info.reason,'missing');
});

test('controller link pairs once, supports only numeric controls and closes with either side',async t=>{
  const {open}=await setup(t),code='ABCDEFGH234567';
  const pad=await open('pad',{code}),target=await open('pair',{code});
  assert.equal((await target.next()).action,'paired');
  assert.equal((await pad.next()).action,'paired');
  assert.equal((await open('pair',{code})).info.reason,'pair');
  target.send({action:'input',control:[1,0,0,1,0,0,0,0,1]});
  const control=[1,0,0,1,0,0,0,0,1];
  pad.send({action:'input',control:['bad']});pad.send({action:'input',control,extra:'ignored'});
  assert.deepEqual(await target.next(),{action:'input',control});
  assert.deepEqual(pad.messages,[]);
  const closed=once(target.socket,'close');pad.socket.close();await closed;
});

test('speaker keys are ephemeral, clips play only in the intended room and chair',async()=>{
  const a=await identity(),b=await identity();
  assert(!a.privateKey.extractable);assert.notEqual(a.key,b.key);
  const ka=await sessionKey(a,b.key),kb=await sessionKey(b,a.key);
  const clear=Uint8Array.from({length:SAMPLES},(_,i)=>compress(.48*Math.sin(i*.03)));
  const meta={type:'voice',op:'clip',from:1,to:2,sid:2,reply:3,seq:1,round:'0011223344556677'};
  const data=await seal(ka,clear,meta),packet=cleanSignal({...meta,data,address:'hidden'},1);
  assert.equal(packet.data.length,892);assert(!('address' in packet));
  const bytes=await unseal(kb,packet);
  assert.deepEqual(bytes,clear);
  const wave=new Float32Array(SAMPLES);expand(bytes,wave);
  assert(wave.every((n,i)=>Math.abs(n-.48*Math.sin(i*.03))<.015));
  for(const change of [{round:'aabbccdd00112233'},{seq:2},{to:1},{from:2},{sid:1},{reply:4}])
    await assert.rejects(unseal(kb,{...packet,...change}));
  for(const op of ['ice','offer','answer'])assert.equal(cleanSignal({...packet,op},1),null);
});

test('in shuffle rooms only teammates receive clips, with real seats and no signalling addresses',async t=>{
  const {open}=await setup(t);
  const host=await open('match',{random:true,mode:0});
  const opponent=await open('match',{random:true}),ally=await open('match',{random:true});
  assert.deepEqual([(await host.next()).from,(await host.next()).from],[1,2]);
  const start=envelope({},roster([0,1,2],0));host.post(start);
  for(const other of [opponent,ally])assert.equal((await other.next()).packet.type,'start');
  const {key}=await identity();
  const packet={type:'voice',op:'hello',key,sid:20,to:0,from:0,round:start.round};
  opponent.post(packet,0);
  ally.post({...packet,op:'offer',sdp:'ignored'},0);
  ally.post({...packet,op:'ice',address:'ignored'},0);
  ally.post({...packet,key:'invalid'},0);
  ally.post({...packet,extra:'ignored'},0);
  assert.deepEqual(await host.next(),{action:'data',from:2,packet:{...packet,from:2}});
  assert.equal(opponent.messages.length,0);
});

test('removing a participant frees one seat and invalidates the old input channel',async t=>{
  const {open}=await setup(t);
  const host=await open(),first=await open('join',{code:host.info.code});
  await host.next();
  const removed=once(first.socket,'close');
  host.send({action:'drop',seat:first.info.seat});
  assert.deepEqual(await host.next(),{action:'left',from:1});
  await removed;
  const second=await open('join',{code:host.info.code});
  assert.equal(second.info.seat,first.info.seat);
  assert.deepEqual(await host.next(),{action:'joined',from:1});
  second.post({type:'gear',gun:2,seat:0},0);
  assert.deepEqual(await host.next(),{action:'data',from:1,packet:{type:'gear',gun:2,card:null}});
});

test('invalid payloads end just their own connection and disclose no address or stack',async t=>{
  const {open}=await setup(t);
  const host=await open(),guest=await open('join',{code:host.info.code});
  await host.next();
  guest.socket.send('not JSON');
  assert.deepEqual(await guest.next(),{action:'error',reason:'missing'});
  assert.deepEqual(await host.next(),{action:'left',from:1});
  const replacement=await open('join',{code:host.info.code});
  assert.equal(replacement.info.seat,1);
});

test('one upstream state for 11 peers retains acknowledgements and separates distinct map and effect streams',async()=>{
  const out=[],channel={buffered:0,send:data=>out.push(data)};
  const write=relayWriter(channel);
  const frame={type:'frame',seq:29,time:7,p:[Array(29).fill(0)],b:[],g:[4,0,0,[],[]],mv:58,
    map:'X'.repeat(1500),base:57,round:'abcd0123456789ef'};
  const pairs=Array.from({length:11},(_,i)=>[i+1,30+i]);
  for(const [to,ack] of pairs)write({...frame,fx:[[1,0,0,0]],ack},to);
  await Promise.resolve();
  assert.equal(out.length,1);assert.equal(out[0].action,'world');
  assert.deepEqual(out[0].targets,pairs);
  assert(JSON.stringify(out[0]).length<2*JSON.stringify(frame).length);
  out.length=0;
  write({...frame,ack:2,fx:[]},1);
  write({...frame,ack:1,fx:[[3,1]]},2);
  write({...frame,ack:4,fx:[],map:'other'},3);
  write({...frame,ack:0,fx:[],base:39},4);
  write({...frame,ack:12,fx:[],round:'abcdef0123456789'},5);
  write({type:'ping'},5);
  assert.deepEqual(out.map(v=>v.to),[1,2,3,4,5,5]);
  assert.equal(out[2].packet.map,'other');
  assert.equal(out[5].packet.type,'ping');
  channel.buffered=170000;
  write({...frame,ack:15},1);write({type:'input'},0);write({type:'voice',op:'clip'},3);
  write({...frame,ack:15,type:'final'},1);
  await Promise.resolve();
  assert.equal(out.length,7);assert.equal(out.at(-1).packet.type,'final');
});

test('only a running host can batch frames, with unique seats and a private acknowledgement per player',async t=>{
  const {open}=await setup(t);
  const host=await open(),a=await open('join',{code:host.info.code}),b=await open('join',{code:host.info.code});
  await host.next();await host.next();
  const state={},start=envelope(state,roster([0,1,2]));
  const data={action:'world',targets:[[1,12],[2,22]],packet:envelope(state,
    {type:'frame',seq:9,time:3,ack:8,p:[],b:[],g:[4,0,0,[],[]]})};
  host.send(data);
  host.post(start);
  for(const c of [a,b])assert.equal((await c.next()).packet.type,'start');
  a.send({...data,packet:{...data.packet,seq:10}});
  for(const targets of [[[1,0],[1,1]],[[1,1],[0,3]],[[1,0],[2,-1]],[[1,0],[2,10001]],[[1,0],[2,'x']],[[1,1],[12,8]]]){
    host.send({...data,targets,packet:{...data.packet,seq:11}});
  }
  host.send({...data,packet:{...data.packet,type:'ping'}});
  host.send({...data,packet:{...data.packet,round:'expired'}});
  host.send(data);
  for(const [c,ack] of [[a,12],[b,22]]){
    assert.deepEqual(await c.next(),{action:'data',from:0,packet:{...data.packet,ack}});
  }
  assert.deepEqual(host.messages,[]);
});

test('daily limit counts sockets and messages, survives restarts and reopens at midnight UTC',()=>{
  let now=Date.UTC(2026,11,28,23,59,59);
  const memory=new Map();
  const kv={get:k=>memory.get(k),put:(k,v)=>memory.set(k,v)};
  const day=new DailyBudget(kv,()=>now,2450);
  assert(!day.consume(-1));assert(!day.consume(1.5));
  assert(day.consume(20));assert(day.consume(1));assert.equal(memory.size,1);
  assert.deepEqual(Object.keys(memory.get('daily')).sort(),['day','spent']);
  assert.equal(memory.get('daily').spent,1200);
  const restarted=new DailyBudget(kv,()=>now,2450);
  assert(restarted.consume(20));assert(restarted.consume(1229));
  assert.equal(restarted.consume(20),false);
  assert(restarted.consume(1));assert(!restarted.consume(1));
  now+=1000;
  assert(restarted.consume(20));
  assert.equal(memory.get('daily').spent,1200);
  assert.equal(DAILY_UNITS,1800000);
});

test('daily cutoff rejects new sockets, closes active rooms and never changes transport',async t=>{
  let left=42;
  const {open}=await setup(t,units=>{if(left<units)return false;left-=units;return true;});
  const host=await open(),guest=await open('join',{code:host.info.code});
  await host.next();assert.equal(left,0);
  guest.post({type:'ping'},0);
  for(const client of [guest,host])assert.deepEqual(await client.next(),{action:'error',reason:'daily'});
  assert.deepEqual((await open()).info,{action:'error',reason:'daily'});
  left=42;
  assert.equal((await open()).info.action,'welcome');
});

test('grouped speech is split by listener without sharing another ciphertext',async t=>{
  const {open}=await setup(t);
  const host=await open(),a=await open('join',{code:host.info.code}),b=await open('join',{code:host.info.code});
  await host.next();await host.next();
  const start=envelope({},roster([0,1,2]));host.post(start);
  for(const client of [a,b])await client.next();
  const clip=(to,c)=>({type:'voice',op:'clip',round:start.round,sid:8,reply:18,from:0,to,seq:1,data:c.repeat(892)});
  host.send({action:'audio',clips:[clip(1,'X'),clip(1,'Y')]});
  host.send({action:'audio',clips:[clip(1,'X'),clip(2,'!')]});
  host.send({action:'audio',clips:[clip(1,'A'),clip(2,'B')]});
  assert.deepEqual(await a.next(),{action:'data',from:0,packet:clip(1,'A')});
  assert.deepEqual(await b.next(),{action:'data',from:0,packet:clip(2,'B')});
});

test('private room codes route to the right lobby without a room or controller code in the transport header',()=>{
  for(let n=0;n<32;n++){
    const lane='f'+n;
    const code=newRoomCode(lane),request={action:'join',code};
    assert.match(code,/^[A-HJ-NP-Z2-9]{6}$/);
    assert.equal(readLane(protocolsFor(request).join(', ')),lane);
    assert(!protocolsFor(request).join(',').includes(code));
    assert(!fitsLane('f'+((n+1)%32),request));
    const pad={action:'pair',code:code+code+'AA'};
    assert(!protocolsFor(pad).join(',').includes(pad.code));
    assert.equal(laneFor(pad),laneFor({...pad,action:'pad'}));
    assert(!fitsLane(lane,pad));
  }
  for(const bad of ['soda-v1','soda-v1, lane-m12-6','soda-v1, lane-c33','soda-v1, lane-f150','soda-v1, lane-random, evil'])
    assert.equal(readLane(bad),'');
  assert.equal(laneFor({action:'match',random:true}),'random');
  assert.notEqual(laneFor({action:'match',mode:0,teamSize:2}),laneFor({action:'match',mode:1,teamSize:2}));
});

test('all lobbies share a ceiling, coalesce refills and recover across the UTC day boundary',async()=>{
  let time=Date.UTC(2026,11,28,15),grants=2,calls=0;
  const reserve=async()=>{calls++;return grants-->0?{day:Math.floor(time/86400000),units:1200}:null;};
  const alive=[];
  const create=()=>new LobbyCredits(reserve,p=>alive.push(p),()=>time);
  const a=create(),b=create(),c=create();
  await Promise.all([a.prepare(),a.prepare(),b.prepare(),c.prepare()]);
  assert.equal(calls,3);assert.equal(a.consume(20),true);assert.equal(b.consume(20),true);
  assert.equal(c.consume(20),false);
  for(let i=0;i<1180;i++)assert.equal(await a.consume(1),true);
  await Promise.all(alive);assert.equal(await a.consume(1),false);
  time+=86400000;grants=3;
  assert.equal(await b.consume(1),true);assert.equal(b.left,1199);
  await c.prepare();assert.equal(c.consume(20),true);
});

test('a failed budget reservation cannot start a session',async()=>{
  const c=new LobbyCredits(async()=>{throw Error('offline')},()=>{});
  await c.prepare();
  assert.equal(c.consume(20),false);
});
