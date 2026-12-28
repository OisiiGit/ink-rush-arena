// Local preview and optional LAN server. Public games use the isolated relay.
import { teamSize, seats, MAX_PLAYERS, validSeat } from './public/src/squads.js';
import { Traffic } from './public/src/wire.js';
import { modeId } from './public/src/rules.js';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { join, extname, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, randomInt } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { spawn } from 'node:child_process';

const assets = fileURLToPath(new URL('./public/', import.meta.url));
const formats = {
  '.js':'text/javascript; charset=utf-8', '.html':'text/html; charset=utf-8', '.css':'text/css; charset=utf-8',
  '.mp3':'audio/mpeg', '.glb':'model/gltf-binary', '.jpg':'image/jpeg', '.webp':'image/webp', '.png':'image/png',
  '.svg':'image/svg+xml', '.ttf':'font/ttf', '.woff2':'font/woff2', '.txt':'text/plain; charset=utf-8'
};
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const clients = new Map();
const rooms = new Map();

function reply(res, status, data) {
  res.writeHead(status, { 'Content-Type':'application/json', 'Cache-Control':'no-store' });
  res.end(JSON.stringify(data));
}
function notify(client, packet) {
  if (!client) return;
  if (client.stream && !client.stream.destroyed) {
    if(client.stream.writableLength>480000){client.stream.end();return;}
    if(client.stream.writableLength<150000||!['frame','input'].includes(packet.packet?.type)){
      client.stream.write('data: '+JSON.stringify(packet)+'\n\n');
    }
  } else if (client.pending.length < 15) client.pending.push(packet);
}
function leave(client) {
  const room = rooms.get(client.code);
  if (!room) return;
  if(client.seat!==0) {
    const i=room.findIndex(c=>c.token===client.token);
    if(i<0)return;
    room.splice(i,1);
    notify(room[0],{action:'left',from:client.seat});
    client.stream?.end();
    clients.delete(client.token);
    return;
  }
  rooms.delete(client.code);
  for (const member of room) {
    if (member !== client) notify(member, {action:'left',from:0});
    member.stream?.end();
    clients.delete(member.token);
  }
}
async function relay(req, res) {
  if(req.headers['sec-fetch-site']==='cross-site'||
     (req.headers.origin&&req.headers.origin!=='http://'+req.headers.host&&req.headers.origin!=='https://'+req.headers.host))return reply(res,403,{});
  if (req.method === 'GET') {
    const key=/^Bearer ([a-f0-9]{48})$/.exec(req.headers.authorization||'');
    const member=key&&clients.get(key[1]);
    if (!member) { res.writeHead(204); res.end(); return; }
    member.stream?.end();
    member.stream = res;
    member.seen = Date.now();
    res.writeHead(200, { 'Content-Type':'text/event-stream', 'Connection':'keep-alive', 'Cache-Control':'no-store' });
    res.write(': connected\n\n');
    for (const packet of member.pending.splice(0)) notify(member, packet);
    res.on('close', () => {
      if (member.stream === res) { member.stream = null; member.seen = Date.now(); }
    });
    return;
  }
  if (req.method !== 'POST') return reply(res, 405, {});
  if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))return reply(res,415,{});
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 50000) return reply(res, 413, {});
    chunks.push(chunk);
  }
  let data;
  try { data = JSON.parse(Buffer.concat(chunks).toString()); } catch { return reply(res, 400, {}); }
  if (['open','join','match'].includes(data?.action)) {
    let code = String(data.code || '').toUpperCase();
    const quick=data.action==='match',mode=modeId(data.mode);
    const random=quick&&data.random===true;
    const size=random?MAX_PLAYERS/2:teamSize(data.teamSize);
    if(quick){
      const found=[...rooms.entries()].find(([,room])=>
        room.quick&&!room.locked&&room.random===random&&(random||room.mode===mode)&&room.size===size&&room.length<room.size*2);
      code=found?.[0]||'';
    }
    if (data.action === 'open'||quick&&!code) {
      if (rooms.size >= 120) return reply(res, 503, { error:'ルームが混み合っています。' });
      do { code = Array.from({length:6}, () => alphabet[randomInt(alphabet.length)]).join(''); } while (rooms.has(code));
      rooms.set(code, Object.assign([],{size,quick,mode,random}));
    }
    const room = rooms.get(code);
    if (!room||room.quick!==quick) return reply(res, 404, {error:'ルームが見つかりません。コードを確認してください。'});
    if (room.locked) return reply(res, 409, {error:'対戦中です。次の試合までお待ちください。'});
    if (room.length >= room.size*2) return reply(res, 409, {error:'このルームは満員です。'});
    const seat=seats(room.size*2).find(n=>room.every(member=>member.seat!==n));
    const token = randomBytes(24).toString('hex');
    const member = { code, seat, token, seen:Date.now(), pending:[], stream:null, budgets:new Map() };
    clients.set(token, member);
    room.push(member);
    if (seat!==0) notify(room[0], {action:'joined',from:seat});
    const lanHost=localLink(req);
    return reply(res, 200, {code, token, seat, lanHost, teamSize:room.size, mode:room.mode});
  }
  const member = clients.get(data?.key);
  // A final input and the unload beacon can be in flight when the host leaves.
  if (!member) return reply(res, 200, data?.action==='leave'?{}:{error:'ルームは終了しました。'});
  member.seen = Date.now();
  if (data.action === 'leave') leave(member);
  else if (data.packet?.type) {
    const room=rooms.get(member.code);
    const packet=data.packet;
    if(!room||typeof packet.type!=='string'||packet.type.length>10||
       data.to!==undefined&&!validSeat(data.to,room.size*2))return reply(res,400,{});
    const target=member.seat===0?data.to:0;
    if(member.seat!==0&&data.to!==undefined&&data.to!==0)return reply(res,403,{});
    const guest=['input','gear','ack','ping','bye','voice'];
    if(member.seat!==0&&!guest.includes(packet.type))return reply(res,403,{});
    if(!member.budgets.has(target))member.budgets.set(target,new Traffic());
    if(packet.type!=='bye'&&!member.budgets.get(target).allow(packet.type,performance.now()))return reply(res,200,{});
    if(member.seat===0) {
      if(packet.type==='start')room.locked=true;
      if(packet.type==='again')room.locked=false;
      for(const other of room) {
        if(other.seat===0||data.to!==undefined&&other.seat!==data.to)continue;
        notify(other,{from:0,packet});
      }
    } else notify(room[0],{from:member.seat,packet});
  }
  return reply(res, 200, {});
}
setInterval(() => {
  for (const client of clients.values()) {
    if (client.stream) client.stream.write(': ping\n\n');
    else if (Date.now() - client.seen > 16000) leave(client);
  }
}, 5000).unref();

const server = createServer(async (req, res) => {
  res.setHeader('Referrer-Policy','no-referrer');
  res.setHeader('X-Content-Type-Options','nosniff');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('Cross-Origin-Resource-Policy','same-origin');
  res.setHeader('Permissions-Policy','camera=(), geolocation=(), microphone=(self)');
  try {
    const url = new URL(req.url, 'http://localhost');
    if (url.pathname === '/room') return await relay(req,res);
    const path = decodeURIComponent(url.pathname);
    if (path === '/ping') return reply(res, 200, {app:'Soda Splash'});
    if (!['GET','HEAD'].includes(req.method)) return reply(res, 405, {});
    const filename = resolve(join(assets, path === '/' ? 'index.html' : path));
    if (!filename.startsWith(resolve(assets) + sep) || !Object.hasOwn(formats,extname(filename)) || !(await stat(filename)).isFile()) return reply(res, 404, {});
    res.writeHead(200, {
      'Content-Type': formats[extname(filename)] || 'application/octet-stream',
      ...(withRelay?{'X-Soda-Relay':'1'}:{}),
      ...(req.method==='HEAD'&&canShareAddress(req)?{'X-Soda-Link':localLink(req)||''}:{}),
      'X-Soda-LAN':'1', 'Cache-Control':'no-cache', 'X-Content-Type-Options':'nosniff'
    });
    if (req.method === 'HEAD') res.end();
    else createReadStream(filename).on('error', () => res.destroy()).pipe(res);
  } catch (error) {
    if (res.headersSent) res.end();
    else reply(res, error.code === 'ENOENT' ? 404 : 400, {});
  }
});
function flag(name, fallback) {
  const index = process.argv.indexOf(name);
  return index === -1 ? fallback : process.argv[index + 1];
}
function localAddresses() {
  const nets=Object.entries(networkInterfaces()).flatMap(([name,list])=>
    (list||[]).filter(item=>item.family==='IPv4'&&!item.internal&&
      /^(192\.168\.|10\.|172\.(1[6-9]|2\d|3[01])\.)/.test(item.address)).map(item=>({
        ip:item.address,
        rank:(/virtual|^vEthernet|VMware|WSL|VPN|Tailscale|Hyper-V/i.test(name)?10:0)+
          (item.address.startsWith('192.168.')?0:1)
      })));
  return nets.sort((a,b)=>a.rank-b.rank).map(item=>item.ip);
}
const host = flag('--host', process.env.HOST || '127.0.0.1');
const port = Number(flag('--port', process.env.PORT || 4173));
const shareLAN=host==='0.0.0.0'&&process.argv.includes('--share-lan');
function canShareAddress(req){
  if(!shareLAN||!['127.0.0.1','::ffff:127.0.0.1'].includes(req.socket.remoteAddress))return false;
  const target=req.headers.host||'';
  if(!/^(?:127\.0\.0\.1|localhost)(?::\d{1,5})?$/i.test(target))return false;
  if(req.headers.origin&&req.headers.origin!=='http://'+target)return false;
  const context=req.headers['sec-fetch-site'];
  return !context||context==='same-origin'||context==='none';
}
function localLink(req){
  return canShareAddress(req)?localAddresses()[0]:undefined;
}
server.on('error', e => { console.error(e.code === 'EADDRINUSE' ? 'ポートが使用中です。--port 4174 などを指定してください。' : '起動できませんでした。ホスト名またはポート番号を確認してください。'); process.exitCode = 1; });
let withRelay=false;
try{
  const {attachRelay}=await import('./broker.mjs');
  attachRelay(server,{allowOrigin:(origin,name)=>!!name&&origin==='http://'+name});
  withRelay=true;
}catch(e){
  // A standalone download can still play offline or through the HTTP LAN room.
  if(e.code!=='ERR_MODULE_NOT_FOUND'||!e.message.includes("'ws'"))throw e;
}
server.listen(port, host, () => {
  const p = server.address().port;
  const local = 'http://127.0.0.1:' + p + '/';
  console.log('SODA SPLASH!  ' + local);
  if(shareLAN){
    const ip=localAddresses()[0];
    if(ip)console.log('同じネットワーク専用  http://'+ip+':'+p+'/  外部には共有しないでください。');
  }
  if (process.argv.includes('--open') && process.platform === 'win32') {
    const child = spawn('rundll32.exe', ['url.dll,FileProtocolHandler',local], {detached:true,stdio:'ignore',windowsHide:true});
    child.on('error', () => console.log(local));
    child.unref();
  }
});
