// Both the public RTC channel and the optional LAN relay terminate here.
// The transport owns the sender's seat. Fields in a packet never reassign it.
import {validSeat} from './squads.js';
import {modeId} from './rules.js';
import {stageId} from './venues.js';
import {songId} from './playlist.js';
import {hatId,suitId} from './wardrobe.js';

const battle=new Set(['input','ack','frame','final','drop','voice']);
const lobby=new Set(['gear','roster','start','again']);
const guest=new Set(['gear','input','ack']);
const host=new Set(['roster','start','again','drop','frame','final']);
const limits={
  gear:[8,16],roster:[24,60],input:[42,90],frame:[38,80],
  ping:[3,6],ack:[8,20],final:[6,10],drop:[12,15],
  voice:[120,420],hello:[18,44],start:[1,3],again:[1,3]
};

// A short burst is normal when a background tab, mobile radio, or ICE
// collector wakes up. Tokens refill by real time, never by packet count.
export class Traffic {
  constructor(){this.pools=new Map();}
  allow(kind,now){
    if(!Object.hasOwn(limits,kind)||!Number.isFinite(now))return false;
    const [rate,capacity]=limits[kind];
    let entry=this.pools.get(kind);
    if(!entry){entry={tokens:capacity,last:now};this.pools.set(kind,entry);}
    const dt=Math.max(0,now-entry.last);
    entry.tokens=Math.min(capacity,entry.tokens+rate*dt/1000);
    entry.last+=dt;
    if(entry.tokens<1)return false;
    entry.tokens--;
    return true;
  }
}

export const newRound=()=>Array.from(crypto.getRandomValues(new Uint32Array(2)),
  n=>n.toString(16).padStart(8,'0')).join('');

export function envelope(room,packet){
  if(packet.type==='start'){
    room.round=newRound();
    room.locked=true;
  }
  if(packet.type==='again')room.locked=false;
  return battle.has(packet.type)||packet.type==='again'||packet.type==='start'?
    {...packet,round:room.round}:packet;
}

function lineup(room,p){
  const ids=p.members,n=room.capacity;
  if(!Array.isArray(ids)||ids.length>n||ids.length<2||ids[0]!==0||!ids.includes(room.seat)||
     new Set(ids).size!==ids.length||!ids.every(i=>validSeat(i,n)))return false;
  if(p.mode!==modeId(p.mode)||(room.quick&&p.mode!==room.mode)||![0,1].includes(p.team))return false;
  if(stageId(p.stage)!==p.stage||![0,1,2].includes(p.difficulty)||
     songId(p.song)!==p.song||!Number.isFinite(p.wait)||p.wait<0)return false;
  if(![p.guns,p.hats,p.suits,p.cards].every(a=>Array.isArray(a)&&a.length===n))return false;
  if(!p.guns.every(g=>g===null||[0,1,2].includes(g))||
      !p.hats.every(v=>v===hatId(v))||!p.suits.every(v=>v===suitId(v)))return false;
  return p.type!=='start'||ids.every(id=>Number.isInteger(p.guns[id]));
}

// The round token is a freshness check, not proof that a host is trustworthy.
// A delayed packet from a prior match must not affect reused seats.
export function allowed(room,p,from,traffic,now){
  if(!p||typeof p!=='object'||Array.isArray(p)||!validSeat(from,room.capacity)||
     room.host!==(from!==0)||typeof p.type!=='string'||p.type.length>10)return false;
  const kind=p.type;
  if(kind==='bye')return true;
  if(kind==='ping')return traffic.allow(kind,now);
  if(kind!=='voice'&&!(room.host?guest:host).has(kind))return false;
  if(!traffic.allow(kind,now))return false;
  if(battle.has(kind)||kind==='again'){
    if(!room.locked||!room.round||p.round!==room.round)return false;
  }else if(room.locked)return false;
  if(kind==='voice'){
    if(!validSeat(p.to,room.capacity)||!room.members.includes(p.to))return false;
    if(['hello','ready','bye'].includes(p.op)&&!traffic.allow('hello',now))return false;
  }
  if(kind==='drop'&&(!room.members.includes(p.seat)||p.seat===0||p.seat===room.seat))return false;
  if(lobby.has(kind)){
    if(kind==='gear')return [0,1,2].includes(p.gun)&&
      (p.hat===undefined||p.hat===hatId(p.hat))&&(p.suit===undefined||p.suit===suitId(p.suit));
    if(kind==='start'&&(typeof p.round!=='string'||!/^[0-9a-f]{16}$/.test(p.round)||p.round===room.round))return false;
    if(!lineup(room,p))return false;
  }
  return true;
}
