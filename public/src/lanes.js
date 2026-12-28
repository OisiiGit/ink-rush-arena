// The second offered WebSocket protocol is a non-secret lobby selector.
// No nickname, invitation or device pairing code belongs in a URL or header.
const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const pick=()=>crypto.getRandomValues(new Uint8Array(1))[0]&31;
const bucket=code=>[...code].reduce((acc,c)=>acc^alphabet.indexOf(c),0)&31;
export function laneFor(p){
  if(p.action==='open')return 'f'+pick();
  if(p.action==='join'&&typeof p.code==='string')return 'f'+bucket(p.code);
  if((p.action==='pad'||p.action==='pair')&&typeof p.code==='string')return 'c'+bucket(p.code);
  if(p.action==='match')return p.random===true?'random':'m'+p.mode+'-'+p.teamSize;
  return '';
}
export const protocolsFor=p=>['soda-v1','lane-'+laneFor(p)];
export function readLane(header){
  if(typeof header!=='string'||header.length>42)return '';
  const m=/^soda-v1,\s*lane-(random|[fc](?:[0-9]|[12]\d|3[01])|m(?:[0-9]|1[01])-[246])$/.exec(header);
  return m?.[1]||'';
}
export function fitsLane(lane,p){
  if(!lane)return false;
  if(p.action==='open')return lane[0]==='f';
  return lane===laneFor(p);
}
export function newRoomCode(lane){
  const chars=crypto.getRandomValues(new Uint8Array(6));
  const code=Array.from(chars,n=>alphabet[n&31]).join('');
  if(lane?.[0]!=='f')return code;
  const prefix=code.slice(0,5);
  return prefix+alphabet[bucket(prefix)^Number(lane.slice(1))];
}
