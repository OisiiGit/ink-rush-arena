// An in-memory relay for one instance. The socket determines the sender.
// Do not forward HTTP headers, socket metadata, or objects from the request.
import {Traffic,allowed} from './public/src/wire.js';
import {SIZES,seats,validSeat,MAX_PLAYERS} from './public/src/squads.js';
import {modeId,ruleFor} from './public/src/rules.js';
import {cleanCard} from './public/src/records.js';
import {permitted} from './public/src/voice.js';
import {cleanSignal} from './public/src/speech.js';
import {validMotionCode,decodeInput} from './public/src/motion-link.js';

import {fitsLane,newRoomCode} from './public/src/lanes.js';
const utf8=new TextEncoder();
const byteLength=text=>/[^\x00-\x7f]/.test(text)?utf8.encode(text).length:text.length;
const OPEN=1;
function disconnect(ws,code=1000){
  try{if(ws.readyState===OPEN)ws.close(code);}catch{/* Gone during delivery. */}
}
const highPriority=2_000_000, softLimit=180_000;
const MAX_ROOMS=96;
const isFrame=p=>p?.type==='frame'||p?.type==='final';

function send(client,envelope,volatile=false){
  const ws=client?.ws;
  if(!ws||ws.readyState!==OPEN)return;
  if(ws.bufferedAmount>highPriority){disconnect(ws,4001);return;}
  if(volatile&&ws.bufferedAmount>softLimit)return;
  try{ws.send(JSON.stringify(envelope));}catch{disconnect(ws,4001);}
}
function error(client,reason){
  send(client,{action:'error',reason});
  disconnect(client.ws,4008);
}
function allowVolume(c,bytes,now){
  const elapsed=Math.max(0,now-c.tick)/1000;
  c.tick=now;
  const host=c.room&&c.seat===0;
  const perSecond=host?2_400_000:480_000;
  const messages=host?900:480;
  c.fuel=Math.min(2*perSecond,c.fuel+elapsed*perSecond)-bytes;
  c.events=Math.min(2*messages,c.events+elapsed*messages)-1;
  return c.fuel>=0&&c.events>=0;
}

function clean(p){
  const {type,round}=p;
  switch(type){
    case 'gear':return {type,gun:p.gun,hat:p.hat,suit:p.suit,card:cleanCard(p.card)};
    case 'roster':case 'start':case 'again':{
      const {members,team,guns,hats,suits,mode,stage,song,difficulty,wait}=p;
      const cards=Array.isArray(p.cards)?p.cards.slice(0,MAX_PLAYERS).map(c=>cleanCard(c)):[];
      return {type,members,team,guns,hats,suits,mode,stage,song,difficulty,wait,cards,round};
    }
    case 'drop':return {type,round,seat:p.seat};
    case 'input':{
      if(!Array.isArray(p.control)||p.control.length!==6||!p.control.every(Number.isFinite))return;
      const {control,seq,mv,jump,bomb,rush}=p;
      return {type,round,control,seq,mv,jump,bomb,rush};
    }
    case 'frame':case 'final':{
      const {p:players,b,g,fx,seq,ack,mv,map,base,time}=p;
      if(!Array.isArray(players)||players.length>MAX_PLAYERS||!Array.isArray(b)||b.length>MAX_PLAYERS*22||
        !Array.isArray(g)||g.length!==5||(map!==undefined&&(typeof map!=='string'||map.length>26880)))return;
      return {type,round,p:players,b,g,fx,seq,ack,mv,map,base,time};
    }
    case 'ack':case 'ping':return {type,round};
  }
}

export function makeRelay({maxClients=240,consume=()=>true}={}){
  const rooms=new Map(),pads=new Map(),clients=new Set();
  let timer,handshakes=48,last=performance.now();
  function leave(c){
    if(!clients.delete(c))return;
    if(!clients.size){clearInterval(timer);timer=undefined;}
    if(c.pad&&pads.get(c.pad)===c)pads.delete(c.pad);
    if(c.partner){
      c.partner.partner=null;disconnect(c.partner.ws);c.partner=null;
    }
    const room=c.room;
    if(!room||room.members.get(c.seat)!==c)return;
    c.room=null;
    room.members.delete(c.seat);
    if(c.seat===0){
      rooms.delete(room.code);
      for(const other of room.members.values()){
        other.room=null;
        send(other,{action:'left',from:0});
        disconnect(other.ws);
      }
      room.members.clear();
    }else send(room.members.get(0),{action:'left',from:c.seat});
  }
  function pairing(c,p){
    if(typeof p.code!=='string'||!validMotionCode(p.code))return error(c,'pair');
    if(p.action==='pad'){
      if(pads.has(p.code)||pads.size>=MAX_ROOMS)return error(c,'busy');
      pads.set(p.code,c);c.pad=p.code;c.sender=true;
      send(c,{action:'welcome'});return;
    }
    const source=pads.get(p.code);
    if(!source||source.partner||source.ws.readyState!==OPEN)return error(c,'pair');
    pads.delete(p.code);
    source.pad=null;
    source.partner=c;c.partner=source;
    send(c,{action:'welcome'});
    send(c,{action:'paired'});send(source,{action:'paired'});
  }
  function join(c,p){
    if(!fitsLane(c.lane,p))return error(c,'missing');
    if(p.action==='pad'||p.action==='pair')return pairing(c,p);
    if(!['open','join','match'].includes(p.action)||!SIZES.includes(p.teamSize)||
       modeId(p.mode)!==p.mode)return error(c,'missing');
    const quick=p.action==='match',random=quick&&p.random===true;
    const size=random?MAX_PLAYERS/2:p.teamSize;
    let room;
    if(p.action==='join'){
      if(typeof p.code!=='string'||!/^[A-HJ-NP-Z2-9]{6}$/.test(p.code))return error(c,'missing');
      room=rooms.get(p.code);
      if(!room||room.quick)return error(c,'missing');
    }else if(quick){
      room=[...rooms.values()].find(r=>r.quick&&r.random===random&&!r.locked&&r.size===size&&
        (random||r.mode===p.mode)&&r.members.size<size*2);
    }
    if(!room){
      if(rooms.size>=MAX_ROOMS)return error(c,'busy');
      let code;
      do{code=newRoomCode(c.lane);}while(rooms.has(code));
      room={code,size,quick,random,mode:p.mode,locked:false,members:new Map(),round:null,slots:[]};
      rooms.set(code,room);
    }
    if(room.locked)return error(c,'playing');
    if(room.members.size>=room.size*2)return error(c,'full');
    const seat=seats(room.size*2).find(n=>!room.members.has(n));
    c.room=room;c.seat=seat;room.members.set(seat,c);
    send(c,{action:'welcome',seat,teamSize:room.size,mode:room.mode,code:room.code});
    if(seat!==0)send(room.members.get(0),{action:'joined',from:seat});
  }
  function route(c,p,bytes,now){
    const room=c.room;
    const from=c.seat;
    if(p.action==='drop'&&from===0&&Number.isInteger(p.seat)&&p.seat>0){
      const guest=room.members.get(p.seat);
      if(guest){leave(guest);disconnect(guest.ws);}
      return;
    }
    const shared=p.action==='world';
    if((!shared&&p.action!=='data')||!p.packet||typeof p.packet!=='object'||Array.isArray(p.packet))return;
    const raw=p.packet,voice=raw.type==='voice';
    const capacity=room.size*2;
    let receipts;
    if(shared){
      if(from!==0||!room.locked||!isFrame(raw)||p.to!==undefined||
         !Array.isArray(p.targets)||p.targets.length<2||p.targets.length>=capacity)return;
      receipts=new Map();
      for(const pair of p.targets){
        if(!Array.isArray(pair)||pair.length!==2)return;
        const [seat,ack]=pair;
        if(!validSeat(seat,capacity)||seat===0||receipts.has(seat)||
           !Number.isInteger(ack)||ack<0||ack>10000)return;
        receipts.set(seat,ack);
      }
      // Charge the same bandwidth budget as separate sends.
      if(!allowVolume(c,bytes*(receipts.size-1),now))return error(c,'busy');
    }
    if(p.to!==undefined&&!validSeat(p.to,capacity)||p.to===from)return;
    if(from!==0&&!voice&&p.to!==undefined&&p.to!==0)return;
    if(isFrame(raw)){
      if(from!==0||(!shared&&!validSeat(p.to,capacity)))return;
    }else if(bytes>(voice?1500:4608))return;
    if(voice){
      if(!room.locked||raw.to!==p.to||!permitted(room.slots,room.quick&&!ruleFor(room.mode).solo,from,p.to))return;
    }
    if(raw.type==='bye'){leave(c);disconnect(c.ws);return;}
    const packet=voice?cleanSignal(raw,from):clean(raw);
    if(!packet)return;
    const to=from===0||voice?p.to:0;
    const roster=['roster','again','start'].includes(packet.type);
    if(roster){
      if(to!==undefined||from!==0||!Array.isArray(packet.members)||
         packet.members.some(seat=>!room.members.has(seat)))return;
    }
    const targets=receipts?[...receipts.keys()].map(seat=>room.members.get(seat)):
      to===undefined?[...room.members.values()].filter(m=>m.seat!==0):[room.members.get(to)];
    let delivered=false;
    for(const target of targets){
      if(!target)continue;
      if(!c.budgets.has(target.seat))c.budgets.set(target.seat,new Traffic());
      const receiver={host:from!==0,capacity,mode:room.mode,seat:target.seat,
        members:room.locked?room.slots:[...room.members.keys()],locked:room.locked,quick:room.quick,round:room.round};
      const outgoing=receipts?{...packet,ack:receipts.get(target.seat)}:packet;
      if(!allowed(receiver,outgoing,from,c.budgets.get(target.seat),now))continue;
      send(target,{action:'data',from,packet:outgoing},
        packet.type==='input'||packet.type==='frame'||packet.op==='clip');
      delivered=true;
    }
    if(!delivered)return;
    if(packet.type==='start'){
      room.locked=true;room.round=packet.round;room.slots=packet.members.slice();room.mode=packet.mode;
      // A late joiner can arrive between a host's last roster update and
      // kick-off. Never attach it to an already running match.
      for(const other of [...room.members.values()]){
        if(!room.slots.includes(other.seat)){leave(other);error(other,'playing');}
      }
    }else if(packet.type==='again'){
      room.locked=false;
    }else if(packet.type==='roster'&&!room.quick)room.mode=packet.mode;
  }
  function connect(ws,lane){
    const now=performance.now();
    handshakes=Math.min(48,handshakes+Math.max(0,now-last)*.012);last=now;
    if(!consume(20))return error({ws},'daily');
    if(clients.size>=maxClients||handshakes<1)return error({ws},'busy');
    handshakes--;
    const client={ws,lane,began:now,seen:now,tick:now,events:160,fuel:64000,budgets:new Map(),lastPad:0};
    clients.add(client);
    if(!timer){
      timer=setInterval(watchdog,12000);
      timer.unref?.();
    }
    ws.addEventListener('close',()=>leave(client));
    ws.addEventListener('error',()=>{leave(client);disconnect(ws,4001);});
    ws.addEventListener('message',async({data})=>{
      if(!clients.has(client)||ws.readyState!==OPEN)return;
      if(!await consume(1)){
        for(const c of clients)error(c,'daily');
        return;
      }
      const now=performance.now();
      client.seen=now;
      if(typeof data!=='string'||data.length>65536)return error(client,'busy');
      const bytes=byteLength(data);
      if(bytes>65536||!allowVolume(client,bytes,now)||!client.room&&bytes>640)return error(client,'busy');
      try{
        const p=JSON.parse(data);
        if(!p||typeof p!=='object'||Array.isArray(p))return error(client,'missing');
        if(client.room){
          if(p.action==='audio'){
            const clips=p.clips;
            if(!client.room.locked||!Array.isArray(clips)||clips.length<2||clips.length>=client.room.size*2||
                bytes>clips.length*1500)return;
            const destinations=new Set();
            for(const clip of clips){
              if(clip?.type!=='voice'||clip.op!=='clip'||destinations.has(clip.to)||
                 !validSeat(clip.to,client.room.size*2)||!client.room.members.has(clip.to)||
                 !permitted(client.room.slots,client.room.quick&&!ruleFor(client.room.mode).solo,client.seat,clip.to)||
                 clip.round!==client.room.round||!cleanSignal(clip,client.seat))return;
              destinations.add(clip.to);
            }
            for(const clip of clips)route(client,{action:'data',packet:clip,to:clip.to},byteLength(JSON.stringify(clip)),now);
            return;
          }
          return route(client,p,bytes,now);
        }
        if(client.pad||client.partner){
          if(client.sender&&client.partner&&p.action==='input'&&now-client.lastPad>=5&&decodeInput(p.control)){
            client.lastPad=now;
            send(client.partner,{action:'input',control:p.control},true);
          }
          return;
        }
        join(client,p);
      }catch{error(client,'missing');}
    });
  }

  function watchdog(){
    const now=performance.now();
    for(const c of clients){
      if(!c.room&&!c.pad&&!c.partner&&now-c.began>15000){disconnect(c.ws,4001);continue;}
      if(c.room&&now-c.seen>60000||c.partner&&now-Math.max(c.seen,c.partner.seen)>30000||
         c.pad&&now-c.began>180000||now-c.began>4*3600_000)error(c,'expired');
    }
  }
  function close(){
    clearInterval(timer);timer=undefined;
    for(const c of clients)disconnect(c.ws,4001);
    clients.clear();rooms.clear();pads.clear();
  }
  return {connect,close};
}
