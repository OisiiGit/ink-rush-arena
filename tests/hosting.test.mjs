import {test,before,after} from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {once} from 'node:events';
import {readFile,readdir} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';

let child,url;
before(async()=>{
  child=spawn(process.execPath,['local-server.mjs','--host','127.0.0.1','--port','0'],{
    stdio:['ignore','pipe','inherit'],windowsHide:true,cwd:fileURLToPath(new URL('../',import.meta.url))
  });
  const [data]=await once(child.stdout,'data',{signal:AbortSignal.timeout(45000)});
  url=data.toString().match(/http:\/\/127\.0\.0\.1:\d+\//)[0];
});
after(async()=>{
  if(child?.exitCode===null){const exit=once(child,'exit');child.kill();await exit;}
});
async function request(data) {
  const r=await fetch(url+'room',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
  return {status:r.status,...await r.json()};
}

test('the release serves its static assets and never exposes source outside public/',async()=>{
  const res=await fetch(url,{method:'HEAD'});
  assert.equal(res.headers.get('x-soda-lan'),'1');
  assert.equal(res.status,200);
  assert.equal(res.headers.has('x-soda-link'),false);
  for(const [path,mime] of [['src/main.js','text/javascript'],['assets/mochi.glb','model/gltf-binary'],
    ['assets/breakwater.mp3','audio/mpeg'],['assets/share.jpg','image/jpeg'],['assets/nunito.ttf','font/ttf'],['assets/court-1.webp','image/webp']]) {
    const response=await fetch(url+path,{method:'HEAD'});
    assert.equal(response.status,200);
    assert(response.headers.get('content-type').startsWith(mime));
  }
  for(const name of ['README.md','local-server.mjs','models/Mochi.blend'])assert.equal((await fetch(url+name)).status,404);
  const files=await readdir(new URL('../public/src/',import.meta.url));
  for(const name of files){
    if(!name.endsWith('.js'))continue;
    const base=new URL('../public/src/'+name,import.meta.url);
    const source=await readFile(base,'utf8');
    for(const [,path] of source.matchAll(/(?:from |import\(|new URL\()'([.][^']+)'/g)){
      const relative=new URL(path,base);
      assert((await readFile(relative)).length>0,name+' refers to '+path);
    }
  }
});

test('sharing network addresses requires an explicit LAN launch',async()=>{
  const exec=await readFile(new URL('../PLAY.cmd',import.meta.url),'utf8');
  const lan=await readFile(new URL('../PLAY-LAN.cmd',import.meta.url),'utf8');
  assert(exec.includes('if /i "%~1"=="lan"'));
  assert(exec.includes('node local-server.mjs --host 127.0.0.1 --open'));
  assert(exec.includes('node local-server.mjs --host 0.0.0.0 --share-lan --open'));
  assert(lan.includes('PLAY.cmd" lan'));
  const room=await request({action:'match',random:true});
  try{assert.equal(Object.hasOwn(room,'lanHost'),false);}
  finally{await request({key:room.token,action:'leave'});}
});

test('the GLB includes the moving parts of the Blender mascot',async()=>{
  const data=await readFile(new URL('../public/assets/mochi.glb',import.meta.url));
  assert.equal(data.subarray(0,4).toString(),'glTF');
  assert.equal(data.readUInt32LE(4),2);
  assert.equal(data.readUInt32LE(8),data.length);
  const gltf=JSON.parse(data.subarray(20,20+data.readUInt32LE(12)).toString());
  for(const name of ['BootL','BootR','Paw','Blaster','Coat','Eyes','Helmet'])assert(gltf.nodes.some(n=>n.name===name),name);
});

test('four LAN seats, lock while playing, open on rematch and clean close',async()=>{
  const host=await request({action:'open'});
  assert.equal(host.seat,0);
  assert.equal(Object.hasOwn(host,'lanHost'),false);
  assert.match(host.code,/^[A-HJ-NP-Z2-9]{6}$/);
  const join=()=>request({action:'join',code:host.code});
  const clients=[];
  for(let i=1;i<4;i++){const c=await join();assert.equal(c.seat,i);clients.push(c);}
  assert.equal((await join()).status,409);
  await request({key:host.token,packet:{type:'start'}});
  await request({key:clients[1].token,action:'leave'});
  assert.equal((await join()).status,409);
  await request({key:host.token,packet:{type:'again'}});
  assert.equal((await join()).seat,2);
  await request({key:host.token,action:'leave'});
  assert.equal((await join()).status,404);
  assert.equal((await request({key:clients[0].token,action:'leave'})).status,200);
});

test('eight and twelve person LAN rooms validate capacity and reuse the actual freed seat',async()=>{
  for(const size of [4,6]){
    const host=await request({action:'open',teamSize:size});
    assert.equal(host.teamSize,size);
    const join=()=>request({action:'join',code:host.code,teamSize:2});
    const guests=await Promise.all(Array.from({length:size*2-1},join));
    assert(guests.every(g=>g.seat>0&&g.teamSize===size));
    assert.equal(new Set(guests.map(g=>g.seat)).size,2*size-1);
    assert.equal((await join()).status,409);
    const last=guests.find(g=>g.seat===2*size-1);
    await request({key:host.token,packet:{type:'start'}});
    await request({key:last.token,action:'leave'});
    assert.equal((await join()).status,409);
    await request({key:host.token,packet:{type:'again'}});
    assert.equal((await join()).seat,last.seat);
    await request({key:host.token,action:'leave'});
    assert.equal((await join()).status,404);
  }
});

test('automatic matches segregate individual, team, and one-shot sessions',async()=>{
  const queue=mode=>request({action:'match',mode,teamSize:4});
  const a=await queue(4),b=await queue(1),c=await queue(10),d=await queue(4);
  assert.equal(a.code,d.code);assert.equal(d.mode,4);
  assert.equal(new Set([a.code,b.code,c.code]).size,3);
  assert.equal(b.mode,1);assert.equal(c.mode,10);
});

test('shuffle seats share a mode and stay separate from fixed-rule searches',async()=>{
  const join=(mode,n=6,random=true)=>request({action:'match',random,mode,teamSize:n});
  const a=await join(3),b=await join(10),c=await join(3,6,false),d=await join(4,2);
  assert.equal(a.code,b.code);
  assert.equal(b.mode,3);
  assert.equal(a.code,d.code);
  assert.equal(d.teamSize,6);
  assert.notEqual(a.code,c.code);
  assert.equal(b.seat,1);
  const extra=await Promise.all(Array.from({length:9},(_,i)=>join(i,i%2?2:4)));
  assert(extra.every(p=>p.code===a.code));
  assert.equal(new Set([a,b,d,...extra].map(p=>p.seat)).size,12);
  const next=await join(7);
  assert.notEqual(next.code,a.code);
  assert.equal(next.seat,0);
  for(const p of [...extra,b,d,a,c,next])await request({key:p.token,action:'leave'});
});

test('the LAN stream authenticates in a header, rejects other origins and keeps guest roles separate',async()=>{
  const [page,missing,blocked]=await Promise.all([
    fetch(url,{method:'HEAD'}),
    fetch(url+'room?key=unused'),
    fetch(url+'room',{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://other.example'},body:'{}'})
  ]);
  assert.equal(page.headers.get('referrer-policy'),'no-referrer');
  assert.equal(page.headers.get('x-frame-options'),'DENY');
  assert.equal(blocked.status,403);
  assert.equal(missing.status,204);
  const host=await request({action:'open',teamSize:2});
  const stop=new AbortController();
  try{
    const stream=await fetch(url+'room',{headers:{Authorization:'Bearer '+host.token},signal:stop.signal});
    assert.equal(stream.status,200);
    assert.equal(stream.headers.get('cache-control'),'no-store');
    const guest=await request({action:'join',code:host.code});
    assert.equal((await request({key:guest.token,packet:{type:'start'}})).status,403);
    assert.equal((await request({key:guest.token,packet:{type:'frame'}})).status,403);
    assert.equal((await request({key:guest.token,to:2,packet:{type:'gear',gun:0}})).status,403);
    assert.equal((await request({key:guest.token,packet:{type:'gear',gun:0}})).status,200);
  }finally{
    stop.abort();
    await request({key:host.token,action:'leave'});
  }
});
