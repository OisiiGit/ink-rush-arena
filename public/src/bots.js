import {
  WIDTH,LENGTH,RADIUS,clamp,angleDiff,covers,inside,occluded,stage,
  deckAt,deckHeight,elevation,springs,SPRING_RADIUS
} from './court.js';

import { owner } from './rules.js';
import { botGoal } from './goals.js';

// Two one-metre navigation grids share the same world positions. Edges
// represent walking a slope, dropping off a ledge, or using a launch pad.
const area=WIDTH*LENGTH;
const nodes=new Array(area*2);
const available=[];
const queue=new Int16Array(nodes.length),parent=new Int16Array(nodes.length);
const tile=(x,z)=>clamp(Math.floor(z+LENGTH/2),0,LENGTH-1)*WIDTH+clamp(Math.floor(x+WIDTH/2),0,WIDTH-1);
let currentStage=-1;
function buildGrid(){
  currentStage=stage;
  nodes.fill(null);available.length=0;
  for(let i=0;i<area;i++){
    const x=i%WIDTH+.5-WIDTH/2,z=Math.floor(i/WIDTH)+.5-LENGTH/2,d=deckAt(x,z);
    for(const upper of [false,true]){
      if(upper?!d:d?.ramp)continue;
      if(covers.some(b=>b.upper===upper&&inside(b,x,z,RADIUS+.035)))continue;
      const id=i+(upper?area:0);
      nodes[id]={x,z,y:upper?deckHeight(d,x,z):elevation(x,z),upper,id,edges:[]};
      available.push(id);
    }
  }
  for(const id of available){
    const n=nodes[id],i=id%area;
    for(const j of [i-WIDTH,i+WIDTH,i-1,i+1]){
      if(j<0||j>=area||Math.abs(i%WIDTH-j%WIDTH)>1)continue;
      const low=nodes[j],high=nodes[j+area];
      if(high){
        const ramp=deckAt(high.x,high.z);
        const uphill=(high.x-n.x)*ramp.dx+(high.z-n.z)*ramp.dz;
        // Approach a ramp at its foot, never by the side wall.
        if((n.upper||high.y<.36&&uphill>0)&&high.y-n.y<.89)n.edges.push(high.id);
      }
      if(low&&(!n.upper||!deckAt(low.x,low.z))&&low.y-n.y<.89)n.edges.push(j);
    }
    if(!n.upper)for(const pad of springs){
      if(Math.hypot(n.x-pad.x,n.z-pad.z)>SPRING_RADIUS)continue;
      const to=pad.toX!==undefined?tile(pad.toX,pad.toZ):pad.z?tile(n.x,Math.sign(pad.z)*6.4):tile(0,n.z);
      if(nodes[to+area])n.edges.push(to+area);
    }
  }
}
function closest(p){
  const i=tile(p.x,p.z);
  let best=null,dist=Infinity;
  for(const d of [0,-1,1,-WIDTH,WIDTH,1-WIDTH,1+WIDTH,-1-WIDTH,-1+WIDTH]){
    for(const k of [i+d,i+d+area]){
      const n=nodes[k];
      if(!n||n.upper&&n.y>p.y+.135&&!deckAt(p.x,p.z))continue;
      const r=(n.x-p.x)**2+(n.z-p.z)**2+(n.y-p.y)**2;
      if(r<dist){best=n;dist=r;}
    }
  }
  if(!best)for(const k of available){
    const n=nodes[k],r=(n.x-p.x)**2+(n.z-p.z)**2+(n.y-p.y)**2;
    if(r<dist){best=n;dist=r;}
  }
  return best;
}
function waypoint(from,target) {
  const start=closest(from).id;
  queue[0]=start;parent.fill(-1);parent[start]=start;
  let best=start,dist=Infinity,end=1;
  for(let cursor=0;cursor<end;cursor++){
    const i=queue[cursor],n=nodes[i];
    const r=(n.x-target.x)**2+(n.z-target.z)**2+(n.y-(target.y??n.y))**2;
    if(r<dist){best=i;dist=r;}
    if(i===target.id||r<.21)break;
    for(const next of n.edges)if(parent[next]===-1){
      parent[next]=i;queue[end++]=next;
    }
  }
  while(parent[best]!==start&&parent[best]!==best)best=parent[best];
  return nodes[best];
}
function destination(match,actor){
  const team=owner(actor);
  let chosen,best=-Infinity;
  for(let i=0;i<36;i++){
    const p=nodes[available[Math.floor(Math.random()*available.length)]];
    const range=Math.hypot(actor.x-p.x,actor.z-p.z,actor.y-p.y);
    if(range<3)continue;
    const owner=match.paint.at(p.x,p.z,p.y);
    const enemyBase=!actor.individual&&p.z*(team===0?-1:1)>15.5;
    let crowd=0;
    if(!actor.individual&&match.teamSize>2)for(const ally of match.players){
      if(ally.team!==team||ally===actor||ally.dead>0)continue;
      const q=ally.bot?ally.mind.goal:ally;
      if((p.x-q.x)**2+(p.z-q.z)**2+(p.y-(q.y??ally.y))**2<12)crowd+=2.8;
    }
    const score=-crowd+(owner===team?-5:owner<0?2:4)+Math.random()*3-range*.19-(enemyBase?5:0)+(p.upper?.72:0);
    if(score>best){chosen=p;best=score;}
  }
  return chosen||closest(actor);
}
export function botInput(match, actor, dt) {
  if(currentStage!==stage)buildGrid();
  const level=match.options?.difficulty??1;
  const mind = actor.mind;
  mind.routeTime -= dt;
  mind.thinkTime -= dt;
  mind.goalTime -= dt;
  const lane=actor.id%match.teamSize;
  if(mind.objectiveTime===undefined||mind.objectiveTime<=match.time){
    mind.objectiveTime=match.time+.45+Math.random()*.22;
    const focus=botGoal(match,actor);
    mind.hold=!!focus;
    if(focus){
      mind.goal=focus;
      mind.goalTime=1.1;
      mind.routeTime=0;
    }
  }
  if(!mind.hold&&!actor.individual&&stage===1&&(lane===1||lane===2)&&mind.raid!==actor.respawnSerial){
    const s=actor.team?-1:1;
    mind.raid=actor.respawnSerial;
    // The railing blocks the mirror of the right lane. Pick a walkable
    // node at the head of each ramp instead of assuming a free grid cell.
    mind.goal=closest({x:s*(lane===1?4.5:-5.5),y:4.05,z:s*4.5});
    mind.goalTime=10.5;mind.routeTime=0;
  }
  if(!mind.mark||Math.hypot(mind.mark.x-actor.x,mind.mark.z-actor.z)>.38){
    mind.mark={x:actor.x,z:actor.z};mind.still=0;
  }else if(actor.grounded)mind.still+=dt;
  if(mind.still>.95){
    mind.goalTime=mind.routeTime=0;
    mind.still=0;
  }
  if (!mind.hold&&(mind.goalTime <= 0 || Math.hypot(mind.goal.x-actor.x,mind.goal.z-actor.z,(mind.goal.y??actor.y)-actor.y)<1.1)) {
    mind.goal = destination(match, actor);
    mind.goalTime=(mind.goal.upper?7.5:4)+Math.random()*2.6;
    mind.routeTime = 0;
  }
  if (mind.thinkTime <= 0) {
    mind.thinkTime = [.45,.21,.105][level] + Math.random() * .19;
    mind.enemy = null;
    let nearest = match.rule.sniper?[15,23,34][level]:match.rule.bombs?10:actor.gun===1?6.5:[7.4,9.8,11.7][level];
    for (const other of match.players) {
      if (owner(actor) === owner(other) || other.dead > 0 || other.shield > 0) continue;
      const dist = Math.hypot(other.x - actor.x, other.z - actor.z);
      const priority=match.rule.goal==='bounty'?dist/(1+Math.min(other.streak,4)*.14):dist;
      if (priority > nearest || (other.diving && dist > 3.3)) continue;
      if (occluded(actor.x, actor.y + .91, actor.z, other.x, other.y + .75, other.z)) continue;
      mind.enemy = other;
      nearest = priority;
    }
  }
  const launched=!actor.grounded&&actor.onPad&&springs.length>0;
  if(mind.routeTime<=0&&(!launched||!mind.air)){
    if(!launched)mind.air=null;
    if(launched){
      const side=Math.sign(actor.z);
      const target=springs.find(pad=>pad.toX!==undefined&&Math.hypot(actor.x-pad.x,actor.z-pad.z)<1.45);
      mind.air=target?{x:target.toX,z:target.toZ}:Math.abs(actor.z)>8?{x:actor.x,z:side*5.5}:{x:0,z:actor.z};
    }
    mind.routeTime = .15;
    mind.next=mind.air||waypoint(actor,mind.goal);
  }
  if(launched&&mind.air)mind.next=mind.air;
  const enemy=mind.enemy?.dead<=0&&mind.enemy.shield<=0?mind.enemy:null;
  const dx = mind.next.x - actor.x, dz = mind.next.z - actor.z;
  const distance = Math.hypot(dx, dz) || 1;
  const sweep = Math.sin(match.time * 2.2 + actor.id * 3);
  const desired = enemy
    ? Math.atan2(enemy.x - actor.x, actor.z - enemy.z) + sweep * (match.rule.sniper?.02:[.198,.112,.064][level])
    : Math.atan2(dx, -dz) + sweep * .49;
  const turn=dt*[3.1,4.3,6.8][level];
  const yaw = actor.yaw + clamp(angleDiff(actor.yaw, desired), -turn, turn);
  if (!match.rule.sniper&&!match.rule.bombs&&actor.ink < 12) mind.refilling = true;
  if (actor.ink > 68) mind.refilling = false;
  const own = match.paint.at(actor.x,actor.z,actor.y) === owner(actor);
  const dive = mind.refilling && own;
  const holding=mind.hold&&Math.hypot(mind.goal.x-actor.x,mind.goal.z-actor.z,mind.goal.y-actor.y)<.88;
  const pace=holding?0:launched?1:[.68,.80,.94][level];
  const aim=enemy&&match.rule.bombs?clamp((Math.hypot(enemy.x-actor.x,enemy.z-actor.z)-6)*.071-.06+(enemy.y-actor.y)*.083,-.48,.36):enemy?Math.atan2(enemy.y-actor.y-.03,Math.hypot(enemy.x-actor.x,enemy.z-actor.z)):
    clamp(((mind.next.y??actor.y)-actor.y)*.52-.17,-.57,.26);
  const aligned = Math.abs(angleDiff(yaw, desired)) < (match.rule.sniper?.035:.55);
  const permitted=!match.rule.sniper||!!enemy&&Math.abs(aim)<.66;
  return {
    x: dx / distance * pace, z: dz / distance * pace,
    yaw, pitch: aim, dive,
    shoot: permitted && !mind.refilling && aligned && Math.sin(match.time * 2.8 + actor.id) > [-.33,-.69,-.94][level],
    bomb: !match.rule.sniper&&Boolean(enemy && aligned && actor.cooldown <= 0 && Math.random() < [.003,.007,.017][level]),
    rush: actor.charge>=100&&Boolean(enemy||actor.ink<34),
    jump: !holding&&actor.grounded&&!dive&&!actor.onPad&&(mind.still>.39||Boolean(level===2&&enemy&&Math.random()<.009))
  };
}
