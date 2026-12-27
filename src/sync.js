import { WIDTH, LENGTH, ROUND_TIME, clamp, angleDiff } from './court.js';
import { move, idle } from './match.js';
import { validSeat } from './squads.js';
import { fly } from './flight.js';
import { boltDelay } from './sniper.js';

const fields = ['x','y','z','yaw','pitch','vy','airSpeed','speed','step','ink','hp','shield','hurt','dead','cooldown','points','tags','deaths','respawnSerial','gun','charge','rush','objective','streak','reload','spawnYaw'];
const shotFields = ['id','owner','team','x','y','z','vx','vy','vz','life','gun'];
const compact = n=>Math.round(n*1000)/1000;
const values = (item,order)=>order.map(key=>compact(item[key]));
const valid = (arr,n)=>Array.isArray(arr) && arr.length===n && arr.every(Number.isFinite);
const vector = (arr,n)=>valid(arr,n)&&arr.every(v=>Math.abs(v)<1000000);
const makeObject = (row, keys) => Object.fromEntries(keys.map((key,i)=>[key,row[i]]));

const uint=(v,max=1_000_000)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
const bit=v=>v===0||v===1;
const inRange=(v,lo,hi)=>v>=lo&&v<=hi;
const maxFalls=1+Math.floor(ROUND_TIME/2.45);

function possiblePlayer(p,count,maxReload){
  return Math.abs(p.x)<=WIDTH/2+.5&&Math.abs(p.z)<=LENGTH/2+.5&&inRange(p.y,-.1,8)&&
    inRange(p.pitch,-.84,.53)&&Math.abs(p.vy)<32&&inRange(p.speed,0,10.21)&&
    inRange(p.airSpeed,0,10.21)&&inRange(p.ink,0,100)&&inRange(p.hp,0,100)&&
    inRange(p.hurt,0,1)&&inRange(p.shield,0,2.01)&&inRange(p.dead,0,2.46)&&
    inRange(p.cooldown,0,8.01)&&inRange(p.reload,0,maxReload)&&inRange(p.rush,0,5.01)&&
    inRange(p.charge,0,100)&&uint(p.respawnSerial,maxFalls)&&
    uint(p.points)&&uint(p.objective)&&uint(p.tags,maxFalls*(count-1))&&
    uint(p.deaths,maxFalls)&&uint(p.streak,p.tags)&&[0,1,2].includes(p.gun);
}

function possibleShot(b,count){
  return uint(b.id)&&validSeat(b.owner,count)&&b.team===Number(b.owner>=count/2)&&
    [0,1,2].includes(b.gun)&&Math.abs(b.x)<=WIDTH/2+1&&Math.abs(b.z)<=LENGTH/2+1&&
    inRange(b.y,-2,24)&&inRange(b.life,0,1.31)&&Math.hypot(b.vx,b.vz)<39&&Math.abs(b.vy)<60;
}

function packPlayers(match) {
  return match.players.map(p=>[...values(p,fields),+p.onPad,+p.diving,+p.grounded]);
}
function packShots(match) {
  return match.shots.map(b=>[...values(b,shotFields),+b.bomb]);
}

function parseInput(packet) {
  if (!vector(packet.control,6)) return null;
  const [x,z,yaw,pitch,shoot,dive] = packet.control;
  if(!bit(shoot)||!bit(dive))return null;
  return {x:clamp(x,-1,1),z:clamp(z,-1,1),yaw:clamp(yaw,-20,20),pitch:clamp(pitch,-.83,.52),
    shoot:Boolean(shoot),dive:Boolean(dive),jump:false,bomb:false};
}

const effectNames=['fire','throw','pop','hit','spawn','splash','blast','rush','spring','snipe','collect','cash'];
const packEffect=e=>[effectNames.indexOf(e.type), compact(e.x),compact(e.y),compact(e.z),e.team,e.id,e.source,e.serial,e.value||0];
const snapshots=new WeakMap();
function snapshot(match,now){
  let frame=snapshots.get(match);
  if(!frame||frame.now!==now||frame.time!==match.time){
    frame={now,time:match.time,p:packPlayers(match),b:packShots(match),
      g:[match.mode,...match.score,match.zones.map(z=>[z.control,...z.ratio.map(compact)]),
        match.stars.map(t=>values(t,['x','y','z','worth','cool','life']))]};
    snapshots.set(match,frame);
  }
  return frame;
}

function parseFrame(data,count,match) {
  const g=data.g;
  if(!uint(data.seq,10_000)||!uint(data.ack,10_000)||!Number.isFinite(data.time)||
    !inRange(data.time,-3,ROUND_TIME)||(data.type==='final'&&data.time!==ROUND_TIME)||
    (data.fx!==undefined&&(!Array.isArray(data.fx)||data.fx.length>80))||
    (data.map!==undefined&&(typeof data.map!=='string'||data.map.length>match.paint.limit||!uint(data.mv,100_000_000))))return null;
  if(!Array.isArray(g)||g.length!==5||g[0]!==match.mode||
    !uint(g[1],6000)||!uint(g[2],6000)||!Array.isArray(g[3])||g[3].length!==match.zones.length||
    !g[3].every(r=>vector(r,3)&&[-1,0,1,2].includes(r[0])&&inRange(r[1],0,1)&&inRange(r[2],0,1)&&r[1]+r[2]<=1.002)||
    !Array.isArray(g[4])||g[4].length>(match.rule.goal==='stars'?24:0)||
    !g[4].every(r=>vector(r,6)&&Math.abs(r[0])<=WIDTH/2&&Math.abs(r[2])<=LENGTH/2&&[1,3].includes(r[3])&&
      inRange(r[1],0,8)&&inRange(r[4],0,10)&&inRange(r[5],-1,10)))return null;
  if (!Array.isArray(data.p) || data.p.length!==count || !data.p.every(row=>vector(row,fields.length+3)&&bit(row.at(-1))&&bit(row.at(-2))&&bit(row.at(-3))) ||
      !Array.isArray(data.b) || data.b.length>count*22 || !data.b.every(row=>vector(row,shotFields.length+1)&&bit(row.at(-1))))return null;
  const players=data.p.map(row=>({...makeObject(row,fields),onPad:!!row.at(-3),diving:!!row.at(-2),grounded:!!row.at(-1)}));
  // A bot can inherit a seat during play. Use the round's longest legal reload.
  const maxReload=match.rule.sniper?compact(boltDelay(true,match.options?.difficulty)):1.2;
  if(!players.every(p=>possiblePlayer(p,count,maxReload)))return null;
  const shots=data.b.map(row=>({...makeObject(row,shotFields),bomb:!!row.at(-1)}));
  if(!shots.every(b=>possibleShot(b,count)))return null;
  return {players,shots,g};
}

// Only the host can change paint ownership, award tags or advance the round.
// Guests replay unacknowledged movement on each snapshot, then ease visual corrections.
export class Link {
  constructor(room, match, id, otherId=id===0?match.teamSize:0, target=undefined) {
    this.room=room;
    this.host=room.host;
    this.match=match;
    this.id=id;
    this.other=otherId;
    this.target=target;
    this.seq=0;
    this.received=0;
    this.jumpId=0;
    this.bombId=0;
    this.rushId=0;
    this.triggered=false;
    this.lastReceived=0;
    this.lastSent=-1000;
    this.lastMap=-1000;
    this.latest=-1;
    this.lastFull=-Infinity;
    this.ackVersion=-1;
    this.mapVersion=-1;
    this.history=[];
    this.remote=idle(match.players[this.other].yaw);
    this.goals=[];
    this.correction={x:0,y:0,z:0};
    this.eventLog=[];
    this.finalAck=false;
    this.lastEffect=0;
  }

  input(input) {
    this.triggered ||= input.shoot;
    if (input.jump)this.jumpId++;
    if (input.bomb)this.bombId++;
    if (input.rush)this.rushId++;
  }

  remoteInput(now) {
    if(now-this.lastReceived>650){
      // A network stall cancels previously held fire and pending edge actions.
      this.remote=idle(this.remote.yaw);
      return {...this.remote};
    }
    const input={...this.remote};
    this.remote.jump=false;
    this.remote.bomb=false;
    this.remote.rush=false;
    return input;
  }

  accept(packet,now) {
    if(!packet||typeof packet.type!=='string'||!Number.isFinite(now))return;
    if(this.host) {
      if(packet.type==='ack') { if(this.match.finished)this.finalAck=true;return; }
      if(packet.type!=='input'||this.match.finished||!uint(packet.seq,10_000)||packet.seq<=this.received)return;
      const remote=parseInput(packet);
      const rush=packet.rush===undefined?0:packet.rush;
      if(!remote||!uint(packet.jump,15_000)||!uint(packet.bomb,15_000)||!uint(rush,15_000)||
         packet.jump<this.jumpId||packet.bomb<this.bombId||rush<this.rushId)return;
      remote.jump=packet.jump>this.jumpId||this.remote.jump;
      remote.bomb=packet.bomb>this.bombId||this.remote.bomb;
      remote.rush=rush>this.rushId||this.remote.rush;
      this.rushId=rush;
      this.jumpId=packet.jump;this.bombId=packet.bomb;
      if(packet.mv===-1||uint(packet.mv,this.latest))this.ackVersion=packet.mv;
      this.remote=remote;this.received=packet.seq;this.lastReceived=now;
      return;
    }
    if(!['frame','final'].includes(packet.type)||!uint(packet.seq,10_000)||packet.seq<=this.received)return;
    const count=this.match.players.length;
    const state=parseFrame(packet,count,this.match);
    if(!state||this.received&&packet.time+.002<this.match.time)return;
    if(packet.type==='final'&&!this.match.finished){
      if(packet.base!==undefined||!this.match.paint.unpack(packet.map))return;
    }
    if(packet.type==='final')this.room.send({type:'ack'});
    if(this.match.finished)return;
    const first=this.received===0;
    this.lastReceived=now;
    this.received=packet.seq;
    this.match.time=packet.type==='final'?ROUND_TIME:clamp(packet.time,-3,ROUND_TIME-.001);
    if(packet.map&&packet.type!=='final'){
      const applied=packet.base===undefined?this.match.paint.unpack(packet.map):
        packet.base===this.mapVersion&&this.match.paint.applyChanges(packet.map);
      this.mapVersion=applied&&Number.isSafeInteger(packet.mv)?packet.mv:-1;
    }
    this.match.score=state.g.slice(1,3);
    this.match.zones.forEach((z,i)=>{
      const row=state.g[3][i];z.control=row[0];z.ratio=row.slice(1);
    });
    this.match.stars=state.g[4].map(row=>makeObject(row,['x','y','z','worth','cool','life']));
    this.goals=state.players;
    this.match.shots=state.shots;
    this.history=this.history.filter(h=>h.seq>packet.ack);
    for(const p of this.match.players) {
      const goal=state.players[p.id];
      const snap=first||this.match.finished||p.dead>0||goal.dead>0||p.respawnSerial!==goal.respawnSerial;
      if(snap) {
        Object.assign(p,goal);
        if (p.id===this.id){this.history=[];this.correction={x:0,y:0,z:0};}
        continue;
      }
      const before={x:p.x,y:p.y,z:p.z,yaw:p.yaw,step:p.step};
      Object.assign(p,goal);
      if(p.id===this.id) {
        for(const h of this.history)move(p,h.input,this.match.paint,h.dt);
        this.correction={x:p.x-before.x,y:p.y-before.y,z:p.z-before.z};
      }
      Object.assign(p,before);
    }
    if(Array.isArray(packet.fx)){
      for(const row of packet.fx.slice(-80)) {
        if(!vector(row,9))continue;
        const [index,x,y,z,team,id,source,serial,value]=row,type=effectNames[index];
        if(!type||!uint(serial,10_000_000)||serial<=this.lastEffect||!validSeat(source,count)||
            Math.abs(x)>WIDTH/2+4||Math.abs(z)>LENGTH/2+4||!inRange(y,-2,24)||Math.abs(value)>10_000||
            !validSeat(id,count)||team!==this.match.players[source].team)continue;
        this.lastEffect=serial;
        if(this.match.events.length<180)this.match.events.push({type,x,y,z,team,id,source,serial,value});
      }
    }
  }

  predict(input,dt) {
    if(this.match.finished || this.match.time<0 || !this.received)return;
    const f=1-Math.exp(-dt*17);
    for(const p of this.match.players) {
      const target=this.goals[p.id];
      if(!target||p.dead>0)continue;
      if(p.id===this.id) {
        move(p,input,this.match.paint,dt);
        for(const axis of ['x','y','z']) {
          const delta=this.correction[axis]*f;
          p[axis]+=delta;
          this.correction[axis]-=delta;
        }
        this.history.push({seq:this.seq+1,input,dt});
        if(this.history.length>36)this.history.shift();
      } else {
        for(const axis of ['x','y','z'])p[axis]+=(target[axis]-p[axis])*f;
        p.yaw+=angleDiff(p.yaw,target.yaw)*f;
        p.step+=p.speed*dt*2.47;
      }
    }
    // Match local flight arcs between snapshots without awarding paint or damage.
    const shots=this.match.shots;
    for(let i=shots.length-1;i>=0;i--){
      const b=shots[i];
      const keep=b.gun===2&&!b.bomb?(fly(b,dt/2)&&fly(b,dt/2)):fly(b,dt);
      if(!keep)shots.splice(i,1);
    }
  }

  send(now,localInput,events) {
    if(this.room.closed)return;
    const match=this.match;
    if(!this.host) {
      if(now-this.lastSent<49||match.finished)return;
      this.lastSent=now;
      this.room.send({type:'input',seq:++this.seq,mv:this.mapVersion,jump:this.jumpId,bomb:this.bombId,rush:this.rushId,
        control:[localInput.x,localInput.z,localInput.yaw,localInput.pitch,+(localInput.shoot||this.triggered),+localInput.dive].map(compact)});
      this.triggered=false;
      return;
    }
    this.eventLog.push(...events);
    if(match.finished) {
      if(this.finalAck || (this.sentFinal && now-this.lastSent<400))return;
      this.sentFinal=true;
    } else if(now-this.lastSent<61)return;
    this.lastSent=now;
    const state=snapshot(match,now);
    const frame={type:match.finished?'final':'frame',seq:++this.seq,ack:this.received,time:compact(match.time),
      p:state.p,b:state.b,g:state.g,fx:this.eventLog.splice(0).slice(-64).map(packEffect)};
    const elapsed=now-this.lastMap, paint=match.paint;
    const confirmed=this.ackVersion===this.latest;
    if(match.finished || now-this.lastFull>=3200 ||
       (elapsed>=(confirmed?145:460) && (!confirmed||this.latest!==paint.version))) {
      const full=paint.pack();
      const diff=!match.finished&&confirmed&&now-this.lastFull<3200&&paint.changesSince(this.base);
      if(diff){
        frame.map=diff;
        frame.base=this.latest;
      }else{
        frame.map=full;
        this.lastFull=now;
      }
      this.lastMap=now;
      this.base=paint.snapshot;
      this.latest=frame.mv=paint.version;
    }
    this.room.send(frame,this.target);
  }
}
