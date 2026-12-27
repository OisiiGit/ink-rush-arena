import { Match, STEP } from './match.js';
import { Pier } from './pier.js';
import { Hud } from './hud.js';
import { modeId, weaponFor } from './rules.js';
import { Controller } from './controller.js';
import { Link } from './sync.js';
import { sound } from './effects.js';
import { nearPass } from './fizz.js';
import { playerFor,teamSize,roundSize } from './squads.js';
import { setStage,stage } from './court.js';
import { chooseHats, chooseSuits } from './wardrobe.js';

// Keep at most one unopened court ready. Submit shader compilation while
// the lobby is showing. The match clock and network stay entirely idle.
let ready=null;
export function warmup(display,index,id,size=2,mode=0) {
  const r=display.renderer;
  if(id<0||!r.extensions.has('KHR_parallel_shader_compile'))return;
  if(ready&&ready.area.mode===mode&&ready.index===index&&ready.area.localId===id&&ready.area.runners.length===size*2&&ready.quality===display.preset)return;
  const previous=stage, target=r.getRenderTarget();
  let area;
  try {
    setStage(index);
    area=new Pier(display,id,null,size,mode);
    const temporal=display.usesLens(area.scene);
    display.finishes.prepare(area.scene,temporal,true);
    if(display.lens&&temporal)r.setRenderTarget(display.lens.frame);
    // compile() queues the jobs without waiting for GL completion. The
    // WebGL extension lets other frames render until we need these programs.
    r.compile(area.scene,area.camera);
    ready?.area.dispose();
    ready={area,index,quality:display.preset};
  }catch(err){
    area?.dispose();
    console.warn('Court preparation deferred',err);
  }finally{
    r.setRenderTarget(target);
    setStage(previous);
  }
}

function openCourt(display,id,players,mode) {
  const cached=ready;
  ready=null;
  if(cached){
    const {area,index}=cached;
    if(area.mode===mode && index===stage && area.localId===id && area.runners.length===players.length && area.display===display){
      area.equip(players);
      area.resize();
      return area;
    }
    area.dispose();
  }
  return new Pier(display,id,players,players.length/2,mode);
}

export function start({display, room, gyro, team, onPause, onResult, touch, options={}}) {
  const seats=room?room.members.slice():[0];
  const size=room?roundSize(room):teamSize(options.size);
  const player=seat=>playerFor(seat,seats,team,size);
  const id=player(room?.seat||0);
  setStage(options.stage);
  const match=new Match(Boolean(room),size,modeId(options.mode));
  for(const p of match.players) {
    const seat=seats.find(s=>player(s)===p.id);
    p.bot=seat===undefined;
    p.seat=seat;
    p.card=p.bot?null:options.cards?.[seat];
    p.gun=weaponFor(match.rule,p.bot?[0,1,2,0,1,2][p.id%size]:(options.loadout?.[seat]||0));
  }
  chooseHats(match.players,options.hats);
  chooseSuits(match.players,options.suits);
  match.options=options;
  const me=match.players[id];
  const pier=openCourt(display,id,match.players,match.mode);
  const hud=new Hud(id,touch,size,match.mode);
  const control=new Controller(document.getElementById('game'),me.yaw,touch,onPause);
  control.sniper=!!match.rule.sniper;
  control.pitch=me.pitch=control.sniper?(stage===0&&!me.individual?.195:0):-.115;
  control.homePitch=control.pitch;
  control.sensitivity=options.sensitivity||1;
  const guest=Boolean(room && !room.host);
  const links=new Map();
  if(guest)links.set(0,new Link(room,match,id,player(0)));
  else if(room)for(const seat of seats.slice(1))links.set(seat,new Link(room,match,id,player(seat),seat));
  const link=links.get(0);
  let active=true, paused=false, over=false;
  let last=performance.now(), accrued=0, lastHud=0;
  let respawns=0, wasDiving=false, onGround=true, filled=true;
  sound.prepareMusic();
  control.capture();
  function animate(now, visible) {
    if(!active)return;
    const raw=(now-last)/1000;
    if(raw<0)return;
    last=now;
    const dt=Math.min(raw,room?1.35:.32);
    if ((paused && !room) || over) {
      if(over&&!guest)for(const target of links.values())target.send(now,null,[]);
      return;
    }
    if(control.sniper&&control.bomb){
      control.scopeToggle=!control.scopeToggle;
      control.bomb=0;
    }
    control.scoped=control.sniper&&(control.scopeHeld||control.scopeToggle)&&me.dead<=0&&!me.diving&&match.time>=0;
    if(visible&&control.scoped&&!hud.scoped)sound.play('scope');
    hud.scoped=control.scoped;
    if(visible&&!paused&&me.dead<=0&&match.time>-.55)gyro?.aim(control);
    if(control.recenter){
      control.recenter=false;
      control.pitch=control.homePitch;
      // Align to travel while moving. At rest keep the horizontal heading.
      if(control.lastHeading!==undefined&&me.speed>.25)control.yaw=control.lastHeading;
      control.mouse.reset();gyro?.clearAim();
    }
    control.updateAngles(Math.min(.1,dt));
    hud.touch=control.touch;
    hud.pad=control.padActive;
    hud.nintendo=control.nintendo;
    accrued+=dt;
    const input=control.read();
    if(Math.hypot(input.x,input.z)>.24)control.lastHeading=Math.atan2(input.x,-input.z);
    if (accrued>=STEP) {
      if(input.jump && me.grounded && me.dead<=0 && match.time>=0)sound.play('jump');
      if(guest)link.input(input);
      control.consume();
    }
    let first=true;
    while(accrued>=STEP && !match.finished) {
      const tickInput=first?input:{...input,jump:false,bomb:false,rush:false};
      if(guest)link.predict(tickInput,STEP);
      else {
        const inputs=[];
        inputs[id]=tickInput;
        for(const target of links.values())inputs[target.other]=target.remoteInput(now);
        match.step(STEP,inputs);
      }
      first=false;
      accrued-=STEP;
    }
    if(respawns!==me.respawnSerial){
      respawns=me.respawnSerial;
      if(visible)sound.play('spawn');
      control.mouse.reset();
      control.yaw=me.spawnYaw;
      control.scopeToggle=false;
      control.pitch=control.homePitch;
      pier.first=true;
    }
    if(me.diving && !wasDiving)sound.play('dive');
    if(me.grounded&&!onGround&&me.dead<=0)sound.play('land');
    if(me.diving&&!filled&&me.ink>=99)sound.play('refill');
    if(me.ink<82)filled=false;
    if(me.ink>=99)filled=true;
    onGround=me.grounded;
    wasDiving=me.diving;
    const effects=match.events.splice(0);
    for(const target of links.values())target.send(now,input,effects);
    if(visible) {
      for(const event of effects) {
        pier.effect(event,match.players[event.source]);
        if(event.type==='snipe'){
          const p=match.players[event.source];
          const dx=p.x-me.x,dz=p.z-me.z,d=Math.hypot(dx,dz);
          sound.play('snipe',p===me?1:Math.max(.08,.56-d/52),(dx*Math.cos(control.yaw)+dz*Math.sin(control.yaw))/Math.max(1,d));
          if(p!==me&&me.dead<=0){
            const pass=nearPass(p,event,me,control.yaw);
            if(pass)sound.play('pass',pass.level,pass.pan);
          }
        }
        if((event.type==='collect'||event.type==='cash')&&event.source===id){
          hud.notify((event.type==='collect'?'スター +':'賞金 +')+event.value,now,870);
          sound.play('collect');
        }
        if(event.type==='hit'&&event.source===id){hud.hit(now);sound.play('hit');}
        if(event.type==='fire'||event.type==='blast') {
          const dx=event.x-me.x,dz=event.z-me.z,distance=Math.hypot(dx,dz);
          const pan=(dx*Math.cos(control.yaw)+dz*Math.sin(control.yaw))/Math.max(1,distance);
          const gun=match.players[event.id]?.gun||0;
          if(event.type==='blast')sound.play('bomb',Math.max(event.source===id?.79:.14,1-distance/26),pan*.78);
          else if(event.id===id)sound.play(['spray','fan','jet'][gun]);
          else if(distance<12)sound.play(['spray','fan','jet'][gun],.28*(1-distance/12),pan);
        }
        if(event.type==='throw'&&event.id===id)sound.play('toss');
        if(event.type==='spring'&&event.id===id)sound.play('spring');
        if(event.type==='rush'&&event.id===id){
          hud.notify('ソーダラッシュ！ 5秒間インク使い放題',now,1630);
          sound.play('rush');
        }
        if(event.type==='pop') {
          const distance=Math.hypot(event.x-me.x,event.z-me.z);
          const pan=((event.x-me.x)*Math.cos(control.yaw)+(event.z-me.z)*Math.sin(control.yaw))/Math.max(1,distance);
          sound.play('pop',event.id===id||event.source===id?1:Math.max(0,.56-distance/34),pan*.68);
          hud.knockout(match,event,now);
        }
        if(event.type==='hit' && event.id===id) {
          hud.hurt(event.source,now);
          const enemy=match.players[event.source],dx=enemy.x-me.x,dz=enemy.z-me.z;
          const side=(dx*Math.cos(control.yaw)+dz*Math.sin(control.yaw))/Math.max(1,Math.hypot(dx,dz));
          sound.play('hurt',1,side*.71);
        }
      }
      if(now-lastHud>=46 || match.finished) {hud.draw(match,now);lastHud=now;}
      display.sample(raw);
      if(!display.stableSurface&&display.canvas.width!==display.size.pw)pier.resize();
      pier.draw(match,control,now,Math.min(dt,.15));
    }
    if(visible&&!match.finished)sound.updateMusic(match.time,me.diving,paused);
    if(match.finished) {
      sound.stopMusic();
      over=true;
      if(!visible)hud.drawMap(match,now);
      control.suspend();
      onResult(match,id);
    }
  }
  const background=room?setInterval(()=>{
    if(document.hidden)animate(performance.now(),false);
  },150):0;
  return {
    get over(){return over;},
    setPad(pad){control.setPad(pad);},
    sensitivity(value){control.sensitivity=value;},
    accept(packet,from){links.get(from)?.accept(packet,performance.now());},
    drop(seat){
      const ally=match.players[player(seat)];
      if(!ally||ally.id===id)return;
      if(!guest)links.delete(seat);
      ally.bot=true;
      ally.mind.goalTime=0;
      hud.notify('友だちが退出しました。ボットが引き継ぎます。',performance.now(),2300);
    },
    resize(){
      pier.resize();
      if(paused||over)pier.draw(match,control,performance.now(),0);
    },
    frame(now){animate(now,true);},
    pause(){paused=true;control.suspend();if(!room)sound.stopMusic();},
    resume(){paused=false;last=performance.now();control.resume();},
    dispose(){
      active=false;
      sound.stopMusic();
      if(background)clearInterval(background);
      control.dispose();pier.dispose();
    }
  };
}
