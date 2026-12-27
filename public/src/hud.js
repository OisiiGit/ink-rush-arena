import { venue } from './venues.js';
import { PALETTE, COURTS, WIDTH, LENGTH, COLS, ROWS, CELLS, elevation, covers, clamp, springs, stage, decks, upperAt } from './court.js';
import { BOMB_RELOAD,RUSH_TIME } from './match.js';
import { sound } from './effects.js';
import { validSeat, playerName, seats } from './squads.js';
import { icon } from './brand.js';
import { viewTeam,ruleFor,sizeLabel } from './rules.js';
import { scoreHud,mapGoals } from './hudscore.js';
import { GUNS } from './gear.js';

const $=id=>document.getElementById(id);

export class Hud {
  constructor(id,touch,size=2,mode=0) {
    this.id=id;
    this.size=size;
    const rule=ruleFor(mode);
    this.second=!rule.solo&&id>=size;
    $('game').classList.toggle('individual',!!rule.solo);
    $('game').classList.toggle('sniper',!!rule.sniper);
    $('game').classList.toggle('artillery',!!rule.bombs);
    $('game').classList.remove('zoomed');
    $('bomb').setAttribute('aria-label',rule.sniper?'スコープ切替':'ソーダボム');
    $('bomb').querySelector('svg').outerHTML=icon(rule.sniper?'aim':'bomb');
    $('crews').hidden=!!rule.solo;
    $('rush').hidden=!!(rule.sniper||rule.bombs);
    $('bomb').hidden=!!rule.bombs;
    $('zone-status').hidden=rule.goal!=='zone';
    $('viewfinder').hidden=true;
    $('rule-note').textContent=rule.name;
    this.chain=0;
    this.tagTime=-Infinity;
    this.finishUntil=this.comboUntil=0;
    this.feed=[];
    this.pips=seats(2*size).map(i=>{
      const el=document.createElement('i');
      if(i===id)el.className='me';
      return el;
    });
    $('crews').replaceChildren(...[0,1].map(team=>{
      const row=document.createElement('div');
      row.append(...this.pips.slice(team*size,(team+1)*size));
      return row;
    }));
    $('feed').replaceChildren();
    $('combo').hidden=$('finish-call').hidden=$('velocity').hidden=true;
    $('game').classList.remove('final-push');
    this.speedCanvas=$('velocity');
    this.lines=this.speedCanvas.getContext('2d');
    this.motion=0;
    this.touch=touch;
    this.map=$('map');
    this.ctx=this.map.getContext('2d');
    this.floor=document.createElement('canvas');
    this.floor.width=COLS;
    this.floor.height=ROWS;
    this.tiles=this.floor.getContext('2d');
    this.pixels=this.tiles.createImageData(COLS,ROWS);
    this.fills=[[53,71,83],[16,213,193],[255,85,123]];
    this.relief=new Uint8Array(COLS*ROWS);
    for(let i=0;i<this.relief.length;i++) {
      const x=((i%COLS+.5)/COLS-.5)*WIDTH;
      const z=((Math.floor(i/COLS)+.5)/ROWS-.5)*LENGTH;
      this.relief[i]=Math.round(elevation(x,z)*16);
    }
    this.saved=-1;
    this.nextMap=0;
    this.lastCount=null;
    this.still=matchMedia('(prefers-reduced-motion: reduce)');
    $('shout').dataset.stage=rule.short+'　'+COURTS[stage]+'　'+sizeLabel(size,mode);
    this.lastSec=-1;
    this.hitUntil=0;
    this.hurtUntil=0;
    this.tipUntil=0;
    this.instructions=touch?'左で移動　右で視点操作　照準ボタンで連射':'マウスで狙い、左クリックで連射';
    $('game').classList.toggle('touch',touch);
    $('game').classList.toggle('second',this.second);
    $('shout').hidden=$('toast').hidden=true;
    $('danger').hidden=true;
  }
  hit(now) { this.hitUntil=now+155; }
  hurt(source,now) {
    if(!validSeat(source,this.size*2))return;
    this.threat=source;
    this.hurtUntil=now+910;
  }
  knockout(match,event,now){
    const {id,source}=event;
    const entry=document.createElement('div');
    entry.className=source===this.id||id===this.id?'involved':'';
    const label=i=>{
      const name=document.createElement('strong');
      name.textContent=playerName(match.players[i],this.id,true);
      name.className=viewTeam(match.players[i],this.id)?'peach':'mint';
      return name;
    };
    const mark=document.createElement('span');
    mark.textContent='KO';
    entry.append(label(source),mark,label(id));
    this.feed.push({entry,until:now+2800});
    if(this.feed.length>3)this.feed.shift().entry.remove();
    $('feed').prepend(entry);
    if(id===this.id){this.chain=0;this.comboUntil=0;}
    if(source!==this.id)return;
    this.chain=match.time-this.tagTime<=5.5?this.chain+1:1;
    this.tagTime=match.time;
    this.comboUntil=now+1450;
    const combo=$('combo');
    combo.hidden=false;
    combo.textContent=this.chain>1?this.chain+' 連続 KO！':'KO！';
    if(!this.still.matches)combo.animate([
      {scale:'.64',rotate:'-11deg',opacity:0},{scale:'1.17',rotate:'-3deg',offset:.34},
      {scale:'1',rotate:'0deg',opacity:1}],{duration:275,easing:'ease-out'});
    sound.play(this.chain>1?'combo':'tag',1,0,this.chain);
  }

  // Leave the middle 60 percent clear, including the reticle. The streaks
  // run outwards from the centre without changing mouse aim or camera pose.
  streaks(me,now){
    const c=this.speedCanvas;
    const desired=me.dead>0||this.still.matches?0:Math.min(1,
      Math.max(0,me.speed-7)*.17+Math.max(0,Math.abs(me.vy)-5)*.071+(me.rush>0?.65:0));
    this.motion+=(desired-this.motion)*.32;
    if(this.still.matches||this.motion<.025){c.hidden=true;return;}
    c.hidden=false;
    const w=960,h=Math.max(260,Math.round(w*innerHeight/Math.max(innerWidth,1)));
    if(c.width!==w||c.height!==h){c.width=w;c.height=h;}
    const g=this.lines;
    g.clearRect(0,0,w,h);
    g.save();g.translate(w/2,h/2);g.scale(w/2,h/2);
    for(let i=0;i<52;i++){
      const a=i*2.39996,x=Math.cos(a),y=Math.sin(a);
      const d=1/Math.max(Math.abs(x),Math.abs(y));
      const t=(now*.0017+i*.755+(i%5)*now*.000194)%1;
      const r=d*(.65+t*.57),span=d*(.117+.027*(i%5));
      g.fillStyle=i%4===0?PALETTE[viewTeam(me,this.id)]:'#f4fffe';
      g.globalAlpha=(.22+.11*(i%3))*this.motion*Math.sin(t*Math.PI);
      const thick=.0018+.001*(i%3);
      g.beginPath();g.moveTo(x*r,y*r);
      g.lineTo(x*(r+span)+y*thick,y*(r+span)-x*thick);
      g.lineTo(x*(r+span)-y*thick,y*(r+span)+x*thick);
      g.closePath();g.fill();
    }
    g.restore();
  }

  notify(text, now, duration=1400) {
    $('toast').hidden=false;
    $('toast').textContent=text;
    this.tipUntil=now+duration;
  }
  drawMap(match,now) {
    if(this.nextMap>now&&!match.finished)return;
    this.nextMap=now+107;
    const me=match.players[this.id];
    const upper=upperAt(me.x,me.z,me.y);
    if(this.saved!==match.paint.version||this.high!==upper||match.finished) {
      this.high=upper;
      this.saved=match.paint.version;
      const data=this.pixels.data, grid=match.paint.grid;
      const levels=match.paint.layout.levels;
      for(let i=0;i<CELLS;i++){
        const height=levels[i+CELLS],low=grid[i],high=grid[i+CELLS];
        // Solid slopes have a single surface. On overlaps show the local
        // level, with fine hatching to represent the other route.
        const both=height>=0&&levels[i]>=0;
        const stripe=(i%COLS+Math.floor(i/COLS))%5;
        const focus=both?(match.finished?stripe<3:(upper?stripe!==0:stripe===0)):height>=0;
        const owner=focus?high:low;
        const rgb=this.fills[owner&&me.individual?(owner===me.id+1?1:2):owner],j=i*4;
        const hill=owner?0:focus?28+Math.round(height*8):this.relief[i];
        data[j]=rgb[0]+hill;data[j+1]=rgb[1]+hill;data[j+2]=rgb[2]+hill;data[j+3]=255;
      }
      this.tiles.putImageData(this.pixels,0,0);
    }
    const g=this.ctx, w=this.map.width,h=this.map.height;
    g.save();g.translate(w/2,h/2);
    if(this.second)g.rotate(Math.PI);
    g.drawImage(this.floor,-w/2,-h/2,w,h);
    g.scale(w/WIDTH,h/LENGTH);
    g.lineWidth=.13;
    g.strokeStyle='#ffda86';
    for(const b of decks)g.strokeRect(b.x-b.w*.5,b.z-b.d*.5,b.w,b.d);
    g.strokeStyle='#12212a';
    for(const b of covers) {
      g.globalAlpha=b.upper===upper?.96:.61;
      g.fillStyle=b.h<1?'#a3adb1':'#cfdae0';
      g.fillRect(b.x-b.w*.5,b.z-b.d*.5,b.w,b.d);
      g.strokeRect(b.x-b.w*.5,b.z-b.d*.5,b.w,b.d);
    }
    g.globalAlpha=1;
    if(!match.finished)for(const pad of springs){
      g.fillStyle='#ffcf3b';g.strokeStyle='#2a2320';g.lineWidth=.25;
      g.beginPath();g.arc(pad.x,pad.z,.89,0,Math.PI*2);g.fill();g.stroke();
    }
    if(!match.finished)mapGoals(g,match,this.second);
    if(!match.finished)for(const p of match.players) {
      if(p.dead>0||(p.diving&&p.colorId!==me.colorId))continue;
      g.save();g.translate(p.x,p.z);g.rotate(p.yaw);
      g.beginPath();
      if(p.id===this.id) {
        g.moveTo(0,-2.2);g.lineTo(1.53,1.39);g.lineTo(0,.87);g.lineTo(-1.53,1.39);g.closePath();
      } else g.arc(0,0,this.size>2?.79:1.04,0,Math.PI*2);
      g.fillStyle=p.id===this.id?'#fffbe7':PALETTE[viewTeam(p,this.id)];g.fill();
      g.strokeStyle='#142d4a';g.lineWidth=.47;g.stroke();
      g.restore();
    }
    g.restore();
  }

  draw(match, now) {
    const me=match.players[this.id];
    const seconds=match.remaining;
    this.streaks(me,now);
    for(const p of match.players){
      const el=this.pips[p.id];
      el.classList.toggle('out',p.dead>0);
      el.classList.toggle('powered',p.rush>0&&p.dead<=0);
    }
    while(this.feed.length&&this.feed[0].until<=now)this.feed.shift().entry.remove();
    $('combo').hidden=now>=this.comboUntil||me.dead>0;
    if(seconds!==this.lastSec) {
      this.lastSec=seconds;
      $('clock').textContent=Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
      $('clock').classList.toggle('last',seconds<=10);
      if(seconds<=30&&!this.finishUntil&&seconds>0){
        this.finishUntil=now+1580;
        $('game').classList.add('final-push');
        $('finish-call').hidden=false;
        sound.play('final');
        if(!this.still.matches)$('clock').animate([{scale:'1.24',color:'#ffe36a'},{scale:'1'}],{duration:590});
      }
      if(seconds>0&&seconds<=5)sound.play('tick');
    }
    if(now>=this.finishUntil)$('finish-call').hidden=true;
    this.drawMap(match,now);
    scoreHud(match,me);
    $('game').classList.toggle('zoomed',!!this.scoped);
    $('viewfinder').hidden=!this.scoped;
    $('hp').style.transform='scaleX('+clamp(me.hp/100,0,1)+')';
    $('ink').style.transform='scaleX('+clamp(me.ink/100,0,1)+')';
    $('hit-edge').style.opacity=String(Math.min(1,me.hurt*.93));
    const danger=$('danger');
    danger.hidden=me.dead>0||now>=this.hurtUntil;
    if(!danger.hidden) {
      const opp=match.players[this.threat];
      const direction=Math.atan2(opp.x-me.x,me.z-opp.z)-me.yaw;
      danger.style.transform='translate(-50%,-50%) rotate('+direction+'rad)';
      danger.style.opacity=String(Math.min(1,(this.hurtUntil-now)*.003));
    }
    $('bomb-ready').textContent=match.rule.sniper?(this.scoped?'解除':'ズーム'):me.cooldown>0?Math.ceil(me.cooldown)+'s':'ボム';
    $('bomb').style.setProperty('--ready',(1-me.cooldown/BOMB_RELOAD)*360+'deg');
    $('bomb').classList.toggle('reloading',me.cooldown>0);
    const charged=me.charge>=100,active=me.rush>0;
    if(charged&&!this.charged&&me.dead<=0){
      this.notify(this.touch?'雷マークでソーダラッシュ！':this.nintendo?'X でソーダラッシュ！':this.pad?'Y でソーダラッシュ！':'E でソーダラッシュ！',now,1790);
      sound.play('refill');
    }
    this.charged=charged;
    $('rush').classList.toggle('charged',charged);
    $('rush').classList.toggle('active',active);
    $('rush').style.setProperty('--charge',360*(active?me.rush/RUSH_TIME:me.charge/100)+'deg');
    $('rush-ready').textContent=active?Math.ceil(me.rush)+'s':charged?'MAX':Math.floor(me.charge)+'%';
    $('ink-amount').textContent=active?'∞':Math.round(me.ink)+'%';
    $('reticle').hidden=me.diving||me.dead>0||match.time<0;
    $('reticle').classList.toggle('empty',match.rule.sniper?me.reload>0:match.rule.bombs?me.cooldown>0:me.ink<GUNS[me.gun].cost);
    $('reticle').classList.toggle('tagged',now<this.hitUntil);
    $('reticle').classList.toggle('wide',me.gun===1);
    $('reticle').classList.toggle('jet',me.gun===2);
    const countdown=Math.ceil(-match.time);
    let text='';
    if(match.time<0) {
      text=String(Math.max(1,countdown));
      if(countdown!==this.lastCount){
        sound.play('tick');this.lastCount=countdown;
      }
    } else if(match.time<.75) {
      text='GO!';
      if(this.lastCount!==0) {
        sound.play('go');this.lastCount=0;
        if(match.rule.sniper)this.notify(this.touch?'ズームで拡大　照準ボタンで一撃':this.nintendo?'R で拡大　ZR で一撃':this.pad?'RB で拡大　RT で一撃':'右クリック長押し / Q で拡大　左クリックで一撃',now,3600);
        else if(match.mode)this.notify(match.rule.detail,now,3700);
        else this.notify(stage>=3?venue(stage).hint:stage===2?'星で空中デッキへ！ 潜ると通過できます':stage===1?'左右の坂から橋へ！ 隣の橋にはジャンプで移動':this.nintendo?'ジャイロか右スティックで狙い、ZR で連射':this.pad?'右スティックで狙い、RT 長押しで連射':this.instructions,now,3000);
      }
    } else if(me.dead>0)text='復活まで '+Math.ceil(me.dead);
    $('shout').hidden=!text;
    if(text!==$('shout').textContent) {
      $('shout').textContent=text;
      $('shout').classList.toggle('respawn',me.dead>0);
      $('shout').classList.toggle('opening',match.time<0);
      if(text&&!me.dead&&!this.still.matches) {
        $('shout').animate([{scale:'.71',rotate:'-7deg'},{scale:'1.09',rotate:'2deg'},{scale:'1',rotate:'0deg'}],
          {duration:275,easing:'ease-out'});
      }
    }
    if(!match.rule.sniper&&!match.rule.bombs&&me.ink<Math.max(6,GUNS[me.gun].cost) && me.dead<=0 && !me.diving) {
      this.notify(this.touch?'自分の色でしずくボタンを長押し':this.nintendo?'自分の色で ZL を長押ししてインク補充':this.pad?'自分の色で LT を長押ししてインク補充':'自分の色で Shift を長押ししてインク補充',now,450);
    }
    if(now>=this.tipUntil || me.dead>0 || now<this.finishUntil)$('toast').hidden=true;
  }
}
