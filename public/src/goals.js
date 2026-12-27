import {CELL,CELLS,COLS,LENGTH,WIDTH,stage,road,elevation,spawnFor,occluded,hash} from './court.js';
import {PRECISION} from './rules.js';

// Both halves are rotationally symmetric. Individual players never spawn on
// top of the two team pads. A respawn can move to a safer, uncamped position.
const starts=[[0,18],[10.45,0],[-10.3,18],[10.3,18],[-13.2,8.8],[13.2,8.8]];
function initial(i){
  const slot=i%6,s=i<6?1:-1;
  // Avoid the royal east/west ramps and the four lighthouse stairways
  // when these venues are selected manually for an individual battle.
  const [sx,sz]=stage===6&&slot===1?[14.02,0]:
    stage===13&&slot>=4?[starts[slot][0],11.68]:starts[slot];
  const x=sx*s,z=sz*s;
  return {x,z,y:elevation(x,z),yaw:Math.atan2(-x,z)};
}
export function startPoint(match,id,again=false){
  const n=match.teamSize;
  if(!match.rule.solo)return {...spawnFor(id,n),y:0};
  const slot=(id%n)+(id<n?0:6);
  if(!again)return initial(slot);
  let best=-Infinity,point;
  for(let i=0;i<12;i++){
    const a=initial((slot+i)%12);
    let space=16;
    for(const p of match.players){
      if(p.id===id||p.dead>0)continue;
      const r=Math.hypot(p.x-a.x,p.y-a.y,p.z-a.z);
      if(r<space)space=Math.min(space,r+(occluded(a.x,a.y+.9,a.z,p.x,p.y+.9,p.z)?2.2:0));
    }
    const weight=space+hash(i+match.players[id].respawnSerial*12,id)*1.1;
    if(weight>best){best=weight;point=a;}
  }
  return point;
}

function pad(x,z,radius,label){
  return {x,z,y:road(x,z),radius,label,control:-1,ratio:[0,0]};
}

const station=(x,z,worth=1)=>({x,z,y:road(x,z),worth,cool:0,life:-1});
export function initGoals(m){
  m.score=[0,0];
  m.zones=[];m.stars=[];m.goalTicks=0;
  switch(m.rule.goal){
    case 'hold':
      m.zones=[pad(0,0,stage===1?2.15:2.52,'王座')];
      break;
    case 'zone':{
      m.zones=[pad(-9.4,0,2.65,'A'),pad(0,0,stage===1?2.15:2.62,'B'),pad(9.4,0,2.65,'C')];
      const region=new Uint8Array(CELLS*2);
      const {levels,blocked}=m.paint.layout;
      for(const [n,zone] of m.zones.entries()){
        zone.indices=[];
        for(let i=0;i<levels.length;i++){
          if(blocked[i])continue;
          const x=(i%COLS+.5)*CELL-WIDTH/2,z=(Math.floor(i%CELLS/COLS)+.5)*CELL-LENGTH/2;
          if((x-zone.x)**2+(z-zone.z)**2>zone.radius**2||Math.abs(zone.y-levels[i])>2.4)continue;
          region[i]=n+1;
          zone.indices.push(i);
        }
      }
      m.countRegion=(i)=>{if(region[i])m.painter.objective++;};
      break;
    }
    case 'stars':{
      // On the garden's terraces and beside the S bends the usual
      // corner stations would land inside stalls or railings.
      const x=stage===11?9.53:7.75,z=stage===6?7.05:9;
      m.stars=[station(0,0,3),station(-9,0),station(9,0),station(-x,z),
        station(x,-z),station(-x,-z),station(x,z)];
      break;
    }
  }
}

export function awardKO(m,victim,p){
  const value=Math.min(5,1+victim.streak);
  victim.streak=0;
  p.streak++;
  if(m.rule.goal==='bounty'){
    p.objective+=value;
    m.emit('cash',victim.x,victim.y+.8,victim.z,p.team,victim.id,p.id,value);
  }
  if(m.rule.goal==='stars'&&m.stars.length<24){
    m.stars.push({x:victim.x,z:victim.z,y:road(victim.x,victim.z,victim.y),
      cool:.22,worth:1,life:9});
  }
}

export const inZone=(p,z)=>p.dead<=0&&p.grounded&&
  (p.x-z.x)**2+(p.z-z.z)**2<=z.radius*z.radius&&Math.abs(p.y-z.y)<1.55;

export function advanceGoals(m,dt){
  m.goalTicks++;
  if(m.rule.goal==='hold'){
    const zone=m.zones[0];
    let bits=0;
    for(const p of m.players)if(inZone(p,zone))bits|=1<<p.team;
    zone.control=[-1,0,1,2][bits]; // 2 is contested
    if(zone.control===0||zone.control===1){
      m.score[zone.control]++;
      for(const p of m.players)if(inZone(p,zone))p.objective++;
    }
  }else if(m.rule.goal==='zone'){
    // Count only paint on the level of this zone. The underpass cannot steal the bridge.
    if(m.goalTicks%5===0||m.finished)for(const zone of m.zones){
      let a=0,b=0;
      for(const i of zone.indices){
        const v=m.paint.grid[i];
        if(v===1)a++;
        if(v===2)b++;
      }
      const k=zone.indices.length;
      zone.ratio[0]=a/k;zone.ratio[1]=b/k;
      zone.control=a>k/2?0:b>k/2?1:-1;
      if(m.goalTicks%PRECISION===0&&zone.control>=0)m.score[zone.control]++;
    }
  }else if(m.rule.goal==='stars'){
    for(let i=m.stars.length-1;i>=0;i--){
      const star=m.stars[i];
      if(star.life>0&&(star.life-=dt)<=0){m.stars.splice(i,1);continue;}
      star.cool=Math.max(0,star.cool-dt);
      if(star.cool>0)continue;
      let best=null,dist=1.16;
      for(const p of m.players){
        if(p.dead>0)continue;
        const d=Math.hypot(p.x-star.x,p.z-star.z,(p.y-star.y)*.8);
        if(d<dist){best=p;dist=d;}
      }
      if(!best)continue;
      best.objective+=star.worth;
      m.emit('collect',star.x,star.y+.6,star.z,best.team,best.id,best.id,star.worth);
      if(star.life>0)m.stars.splice(i,1);
      else star.cool=star.worth===3?9.5:6.5;
    }
  }
}

export function botGoal(m,p){
  const lane=p.id%m.teamSize;
  if(m.rule.goal==='hold'){
    if(m.teamSize<=2||lane%3!==2){
      const angle=p.id*2.4,offset=lane%2?.86:.56;
      return {...m.zones[0],x:Math.cos(angle)*offset,z:Math.sin(angle)*offset};
    }
  }else if(m.rule.goal==='zone'){
    const index=(lane+1+Math.floor(m.time/18))%3;
    let want=m.zones[index],best=-Infinity;
    for(const zone of m.zones){
      const score=(zone===m.zones[index]?3.5:0)+(zone.control===p.team?-6:0)
        -Math.hypot(p.x-zone.x,p.z-zone.z)*.12;
      if(score>best){best=score;want=zone;}
    }
    const angle=m.time*.74+p.id*2.6;
    return {...want,x:want.x+Math.cos(angle)*1.08,z:want.z+Math.sin(angle)*1.08};
  }else if(m.rule.goal==='stars'){
    let best=-Infinity,want;
    for(const star of m.stars){
      const d=Math.hypot(p.x-star.x,p.z-star.z,p.y-star.y);
      const score=star.worth*2.8-d-Math.max(0,star.cool-d/6)*6;
      if(score>best){want=star;best=score;}
    }
    if(best>-14)return want;
  }
  return null;
}
