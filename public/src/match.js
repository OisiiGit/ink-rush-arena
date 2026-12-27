import {
  WIDTH, LENGTH, ROUND_TIME, RADIUS, clamp, resolveMovement, road, surface, deckAt, SLAB, BODY_HEIGHT,
  angleDiff, occluded, springs, SPRING_RADIUS
} from './court.js';
import { GUNS, aimScale } from './gear.js';
import { Paint } from './paint.js';
import { seats, effectiveSize } from './squads.js';
import { modeId, ruleFor, weaponFor, owner } from './rules.js';
import { startPoint, initGoals, advanceGoals, awardKO } from './goals.js';
import { boltCharge, snipe } from './sniper.js';
import { botInput } from './bots.js';
import { BOMB_SPLASH, fly } from './flight.js';

export const INTRO = 2.8;
export const BOMB_RELOAD = 8;
export const RUSH_TIME = 5;
export const RUSH_TURF = 3200; // 200 m² per full gauge, including repainted enemy turf.
export const STEP = 1 / 60;
const GRAVITY = 20;

export function idle(yaw = 0) {
  return { x: 0, z: 0, yaw, pitch: -.115, jump: false, dive: false, shoot: false, bomb: false, rush:false };
}

function newPlayer(id, bot, match) {
  const {teamSize:size,rule}=match;
  const team=Math.floor(id/size);
  const start=startPoint(match,id);
  return {
    id, team, bot, gun:weaponFor(rule,0), ...start, spawnYaw:start.yaw,
    individual:!!rule.solo, colorId:rule.solo?id:team, objective:0, streak:0, vy: 0, airSpeed: 0, pitch: -.115, grounded: true, speed: 0, diving: false, onPad:false,
    hp: 100, ink: 100, cooldown: 0, reload: 0, shield: 1.2, dead: 0, hurt: 0, rush:0, charge:0,
    points: 0, tags: 0, deaths: 0, fired: 0, step: 0, respawnSerial: 0,
    mind: { goal: { x: clamp(start.x * 2,-12,12), z: -Math.sign(start.z) * 3 },
      goalTime: rule.solo?0:4.2, routeTime: 0, thinkTime: 0, refilling: false }
  };
}

function onOwnPaint(p, paint) {
  return paint.at(p.x, p.z, p.y) === owner(p) && Math.abs(p.y - road(p.x, p.z, p.y)) < .10;
}

// Shared movement prediction keeps a guest responsive between host snapshots.
export function move(p, input, paint, dt) {
  p.yaw = input.yaw;
  p.pitch = clamp(input.pitch, -.83, .52);
  const own = onOwnPaint(p, paint);
  const tile=paint.at(p.x,p.z,p.y);
  const enemy=tile!==-1&&tile!==owner(p)&&p.grounded;
  const swim=own&&p.grounded&&(input.dive||p.diving);
  p.diving=input.dive&&own&&p.grounded&&!input.jump;
  const len=Math.hypot(input.x,input.z);
  const pace=p.diving?10.2:enemy?3.95:p.rush>0?7.35:6.25;
  if(input.jump&&p.grounded){
    p.vy=swim?7.58:7.12;
    p.airSpeed=swim?10.2:pace;
    p.grounded=false;
  }
  // Carry dive speed across a gap or off the side of a bridge with air control.
  const speed=(p.grounded?pace:(p.airSpeed||pace))*Math.min(1,len);
  p.speed=speed;
  if(len>0)resolveMovement(p,input.x/len*speed*dt,input.z/len*speed*dt);
  const ground=surface(p.x,p.z,p.y+.135);
  const d=deckAt(p.x,p.z);
  const roof=d&&!d.ramp?d.y-SLAB-BODY_HEIGHT:Infinity;
  const below=p.y<=roof+.001;
  const follow=p.grounded&&Math.abs(p.y-ground)<.155;
  p.vy-=GRAVITY*dt;
  p.y+=p.vy*dt;
  if(below&&p.y>roof){p.y=roof;p.vy=0;}
  // Near the apex of an uphill jump the ramp may rise faster than the
  // remaining vertical velocity. Never place the feet below the tread.
  if(p.vy>0&&p.y<ground)p.y=ground;
  if(follow||(p.y<ground+.012&&p.vy<=0)){
    p.y=ground;p.vy=0;p.grounded=true;p.airSpeed=0;
  }else{
    if(p.grounded)p.airSpeed=pace;
    p.grounded=false;p.diving=false;
  }
  p.step+=speed*dt*2.47;
  const onPad=p.grounded&&p.y<.10&&springs.some(pad=>(p.x-pad.x)**2+(p.z-pad.z)**2<=SPRING_RADIUS**2);
  const launch=onPad&&!p.onPad&&!p.diving;
  if(p.grounded)p.onPad=onPad;
  if(launch){
    p.vy=16.2;
    p.airSpeed=6.6;
    p.grounded=false;
    p.y+=.045;
  }
  return launch;
}

export class Match {
  constructor(online = false, size = 2, mode = 0) {
    this.online = online;
    this.mode=modeId(mode);
    this.rule=ruleFor(this.mode);
    this.teamSize=effectiveSize(size);
    this.paint=new Paint(this.rule.solo?2*this.teamSize:2);
    this.players=seats(2*this.teamSize).map(id=>newPlayer(id,id!==0&&(!online||id!==this.teamSize),this));
    this.time = -INTRO;
    this.shots = [];
    this.events = [];
    this.nextId = 1;
    initGoals(this);
    this.spawnInk();
  }

  spawnInk() {
    for (const p of this.players) this.paint.stamp(p.x, p.z, 1.58, owner(p),p.y);
  }

  get finished() { return this.time >= ROUND_TIME; }
  get remaining() { return Math.ceil(ROUND_TIME - Math.max(0, this.time)); }

  emit(type, x, y, z, team, id, source=id, value=0) {
    this.events.push({ type, x, y, z, team, id, source, value, serial: this.nextId++ });
    if (this.events.length > 180) this.events.shift();
  }

  splash(player, x, z, radius, y=road(x,z,player.y)) {
    if (Math.abs(x) > WIDTH / 2 + radius || Math.abs(z) > LENGTH / 2 + radius) return;
    this.painter=player;
    const gained=this.paint.stamp(x,z,radius,owner(player),y,this.countRegion);
    player.points+=gained;
    if(!this.rule.sniper&&!this.rule.bombs&&player.rush<=0&&player.dead<=0)player.charge=Math.min(100,player.charge+gained*100/RUSH_TURF);
  }

  hit(p, shooter, amount) {
    if (owner(p) === owner(shooter) || p.shield > 0 || p.dead > 0) return;
    p.hp = Math.max(0, p.hp - amount);
    p.hurt = 1;
    this.emit('hit', p.x, p.y + .9, p.z, shooter.team, p.id, shooter.id);
    if (p.hp > 0) return;
    p.dead = 2.45;
    p.rush=0;
    p.deaths++;
    p.diving = false;
    shooter.tags++;
    awardKO(this,p,shooter);
    if(this.rule.relay){
      shooter.gun=weaponFor(this.rule,0,shooter.tags);
      shooter.ink=100;
      shooter.reload=.15;
    }
    this.splash(shooter,p.x,p.z,1.85,road(p.x,p.z,p.y));
    this.emit('pop', p.x, p.y + .8, p.z, shooter.team, p.id, shooter.id);
  }

  respawn(p) {
    const start=startPoint(this,p.id,true);
    Object.assign(p, start, { spawnYaw:start.yaw, vy: 0, airSpeed: 0, pitch: -.115, hp: 100, ink: 100, grounded: true,
      speed: 0, diving: false, dead: 0, shield: 2, hurt: 0, reload: 0, onPad:false });
    p.respawnSerial++;
    p.mind.goalTime = 0;
    this.paint.stamp(p.x,p.z,1.45,owner(p),p.y);
    this.emit('spawn', p.x, p.y, p.z, p.team, p.id);
  }

  fire(p, bomb) {
    if(this.rule.sniper){if(!bomb&&!p.reload)snipe(this,p);return;}
    if(this.rule.bombs)bomb=true;
    const gun=GUNS[p.gun];
    let yaw = p.yaw, pitch = p.pitch*aimScale(p.gun);
    // A small aim cone helps thumb controls track a moving target.
    if (!bomb) {
      let best = p.bot ? .045 : p.gun===2?.09:.14;
      for (const enemy of this.players) {
        if (owner(enemy) === owner(p) || enemy.dead > 0 || enemy.diving) continue;
        const dx = enemy.x - p.x, dz = enemy.z - p.z, distance = Math.hypot(dx, dz);
        if (distance > gun.range || distance < .01) continue;
        const targetYaw = Math.atan2(dx, -dz);
        const travel = distance / gun.speed;
        const rise = .5 * gun.gravity * travel * travel - gun.loft * travel;
        const targetPitch = Math.atan2(enemy.y - p.y + rise, distance);
        const error = Math.hypot(angleDiff(p.yaw, targetYaw), (targetPitch - p.pitch*aimScale(p.gun)) * .61);
        if (error < best && !occluded(p.x, p.y + .9, p.z, enemy.x, enemy.y + .73, enemy.z)) {
          best = error;
          yaw = targetYaw;
          pitch = targetPitch;
        }
      }
    }
    const speed=bomb?11.2:gun.speed;
    const speedXZ=bomb?speed:Math.cos(pitch)*speed;
    const offsets=bomb?[0]:gun.fan;
    const spread=p.bot?[.17,.11,.055][this.options?.difficulty??1]:gun.spread;
    for(const offset of offsets) {
      const direction=yaw+offset+(bomb?0:(Math.random()-.5)*spread);
      const dx=Math.sin(direction),dz=-Math.cos(direction);
      const id=this.nextId++;
      this.shots.push({id,owner:p.id,team:p.team,bomb,gun:p.gun,
        x:p.x+dx*.40,y:p.y+(bomb?1.23:.84),z:p.z+dz*.40,
        vx:dx*speedXZ,vz:dz*speedXZ,
        vy:bomb?clamp(5.3+p.pitch*8,1.3,8.6):Math.sin(pitch)*speed+gun.loft-Math.abs(offset)*.94,
        life:bomb?1.3:gun.life});
    }
    if(bomb)p.cooldown=this.rule.bombs?1.06:BOMB_RELOAD;
    else {
      if(!p.rush)p.ink=Math.max(0,p.ink-gun.cost);
      p.reload=gun.delay*(p.rush?.78:1);
      p.fired++;
      this.splash(p,p.x,p.z,.53);
    }
    this.emit(bomb?'throw':'fire',p.x+Math.sin(yaw)*.4,p.y+.86,p.z-Math.cos(yaw)*.4,p.team,p.id);
  }

  burst(b) {
    const player = this.players[b.owner];
    const radius = b.bomb ? BOMB_SPLASH : GUNS[b.gun].splash;
    const d=deckAt(b.x,b.z);
    const height=road(b.x,b.z,b.y);
    const ceiling=d&&!d.ramp&&b.y>=d.y-SLAB-.1&&b.y<d.y-.135;
    if(!ceiling)this.splash(player,b.x,b.z,radius,height);
    this.emit(b.bomb ? 'blast' : 'splash', b.x, Math.max(height + .085, b.y), b.z, player.team, b.owner);
    if (!b.bomb) return;
    for (const p of this.players) {
      const range = Math.hypot(p.x - b.x, p.z - b.z, p.y - b.y);
      if (range < 3.8 && !occluded(b.x, ceiling?d.y-SLAB-.08:b.y+.54, b.z, p.x, p.y + .82, p.z)) {
        this.hit(p, player, range < 1.85 ? 108 : 56);
      }
    }
  }

  stepShot(b, dt) {
    if (!fly(b,dt)) return false;
    for (const player of this.players) {
      if (owner(player) === owner(this.players[b.owner]) || player.dead > 0 || player.shield > 0) continue;
      if (b.y < player.y - .1 || b.y > player.y + (player.diving ? .37 : 1.56)) continue;
      if (Math.hypot(b.x - player.x, b.z - player.z) < RADIUS + .18) {
        if (!b.bomb) this.hit(player, this.players[b.owner], GUNS[b.gun].damage);
        return false;
      }
    }
    // Low droplets fall from the main stream to make a continuous swim lane.
    const height=road(b.x,b.z,b.y);
    if(!b.bomb&&b.y-height<1.9) {
      this.splash(this.players[b.owner],b.x,b.z,GUNS[b.gun].trail,height);
    }
    return true;
  }

  step(dt, inputs) {
    if (this.finished) return;
    this.time = Math.min(ROUND_TIME, this.time + dt);
    if (this.time < 0) return;
    for (const p of this.players) {
      p.cooldown = Math.max(0, p.cooldown - dt);
      p.reload = Math.max(0, p.reload - dt);
      p.rush = Math.max(0,p.rush-dt);
      p.shield = Math.max(0, p.shield - dt);
      p.hurt = Math.max(0, p.hurt - dt * .85);
      if (p.dead > 0) {
        p.dead -= dt;
        if (p.dead <= 0) this.respawn(p);
        continue;
      }
      const input = p.bot ? botInput(this, p, dt) : inputs[p.id] || idle(p.yaw);
      if(!this.rule.sniper&&!this.rule.bombs&&input.rush&&p.charge>=100&&!p.rush){
        p.charge=0;
        p.rush=RUSH_TIME;
        p.ink=100;
        p.reload=0;
        this.emit('rush',p.x,p.y+.42,p.z,p.team,p.id);
      }
      if(move(p, input, this.paint, dt))this.emit('spring',p.x,p.y,p.z,p.team,p.id);
      if(this.rule.sniper||this.rule.bombs){
        if(!p.diving){
          if(this.rule.sniper&&input.shoot&&!p.reload)this.fire(p,false);
          if(this.rule.bombs&&(input.shoot||input.bomb)&&!p.cooldown)this.fire(p,true);
        }
        p.ink=100*(this.rule.sniper?boltCharge(p):1-p.cooldown/1.06);
        if(!p.hurt)p.hp=Math.min(100,p.hp+dt*(p.diving?37:12));
      }else if (p.diving) {
        p.ink = Math.min(100, p.ink + 50 * dt);
        if (!p.hurt) p.hp = Math.min(100, p.hp + 37 * dt);
      } else {
        if (input.bomb && !p.cooldown) this.fire(p, true);
        if (input.shoot && p.ink >= GUNS[p.gun].cost && !p.reload) this.fire(p, false);
        if (!input.shoot || p.ink < GUNS[p.gun].cost) p.ink = Math.min(100, p.ink + dt * (onOwnPaint(p, this.paint) ? 13 : 6));
        if (!p.hurt) p.hp = Math.min(100, p.hp + dt * 12);
      }
    }
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const b = this.shots[i];
      const steps=b.gun===2&&!b.bomb?2:1;
      let flying=true;
      for(let i=0;i<steps&&flying;i++)flying=this.stepShot(b,dt/steps);
      if (!flying) {
        this.burst(b);
        this.shots.splice(i, 1);
      }
    }
    advanceGoals(this,dt);
  }
}
