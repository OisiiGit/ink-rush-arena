import { MODES, modeId, ruleFor } from './rules.js';
import { icon } from './brand.js';

const $=id=>document.getElementById(id);
const tints=['#31edce','#ff7282','#a4c7ff','#ffd758','#ff984b','#81e8ff','#fbd860','#ee8aff','#7cffca','#ff9cba','#c8abff','#8de8e2'];
const order=[0,1,2,3,5,6,7,11,4,8,9,10];

// Fallback pictograms stay visible if the optional atlas was blocked or is still loading.
const paint=i=>'--tint:'+tints[i]+';--col:'+(i%4)*100/3+'%;--row:'+Math.floor(i/4)*50+'%';
if(typeof Image!=='undefined'){
  const sheet=new Image();
  sheet.onload=()=>document.documentElement.classList.add('badges-ready');
  sheet.src=new URL('../assets/badges.webp',import.meta.url).href;
}

export function weaponLabel(rule,gun){
  return rule.sniper?'スナイパー':rule.relay?'武器リレー':rule.bombs?'ソーダボム':gun;
}

export function modeOptions(mode){
  return order.map(i=>'<option value="'+i+'"'+(i===mode?' selected':'')+'>'+
    (MODES[i].solo?'個人 ・ ':'チーム ・ ')+MODES[i].name+'</option>').join('');
}

export function chooserButton(mode){
  const rule=ruleFor(mode);
  return '<span class="mode-badge" style="'+paint(mode)+'">'+icon(rule.icon)+'</span>'+
    '<span class="chosen-mode"><small>モード変更</small><strong>'+rule.short+'</strong></span>'+
    '<span class="format-tag">'+(rule.solo?'個人戦':'チーム戦')+'</span><i aria-hidden="true"></i>';
}

export function chooseMode(show,initial,done){
  let selected=modeId(initial);
  const item=i=>{
    const r=ruleFor(i);
    return '<button data-mode="'+i+'" data-rule="'+r.key+'" style="'+paint(i)+'" aria-label="'+r.name+'">'+
      '<span class="mode-badge">'+icon(r.icon)+'</span><span class="eyebrow">'+r.tag+'</span>'+
      '<strong>'+r.short+'</strong></button>';
  };
  show('modes','バトルモード <small class="format">12 MODES</small>',
    '<div class="rule-grid">'+
    '<h3>'+icon('friends')+'チーム戦</h3>'+order.slice(0,8).map(item).join('')+
    '<h3>'+icon('bolt')+'個人戦<span>自分以外は全員が敵</span></h3>'+order.slice(8).map(item).join('')+'</div>'+
    '<div class="rule-bottom"><div aria-live="polite"><strong id="mode-title"></strong><p id="mode-help"></p></div>'+
    '<button id="apply-mode" class="chunky yellow">決定</button></div>');
  const cards=$('panel').querySelectorAll('[data-mode]');
  const update=i=>{
    selected=i;
    for(const el of cards)el.setAttribute('aria-pressed',String(Number(el.dataset.mode)===i));
    const rule=ruleFor(i);
    $('mode-title').textContent=rule.name;
    $('mode-help').textContent=rule.detail;
  };
  for(const el of cards)el.onclick=()=>update(Number(el.dataset.mode));
  $('apply-mode').onclick=()=>done(selected);
  update(selected);
}
