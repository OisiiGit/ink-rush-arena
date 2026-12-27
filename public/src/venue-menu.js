import { ARENAS,homeStage,venue } from './venues.js';
import { SONGS,songFile } from './playlist.js';
import { MODES } from './rules.js';

const $=id=>document.getElementById(id);
export const shot=id=>'./assets/court-'+id+'.webp?v=harbor1';
export function gallery(settings){
  const recommended=homeStage(settings.mode);
  const order=[recommended,...ARENAS.map(a=>a.id).filter(id=>id!==recommended)];
  return '<h3 class="arena-title">ステージ<select id="stage-list" aria-label="ステージ一覧">'+order.map(id=>{
    const a=venue(id);
    return '<option value="'+id+'"'+(id===settings.stage?' selected':'')+'>'+a.name+(id===recommended?'　★ おすすめ':'')+'</option>';
  }).join('')+'</select></h3><div class="stage-column"><div class="prefs stages" id="stage-strip">'+order.map(id=>{
    const a=venue(id);
    return '<button data-pref="stage" data-value="'+id+'" aria-pressed="'+(id===settings.stage)+'" title="'+a.hint+'">'+
      '<img class="vista" alt="" src="'+shot(id)+'">'+
      (id===recommended?'<b class="recommended">おすすめ</b>':'')+'<strong>'+a.name+'</strong></button>';
  }).join('')+'</div>'+
  '<div class="stage-tools"><button id="prev-stage" aria-label="前のステージ">‹</button><small id="stage-hint"></small><button id="next-stage" aria-label="次のステージ">›</button></div></div>';
}
export function bindGallery(settings){
  const strip=$('stage-strip'),list=$('stage-list');
  function select(id){
    const target=strip.querySelector('[data-value="'+id+'"]');
    if(!target)return;
    list.value=String(id);
    $('stage-hint').textContent=venue(id).hint;
    const align=getComputedStyle(target).scrollSnapAlign;
    strip.scrollLeft=target.offsetLeft+(align==='start'?0:(target.offsetWidth-strip.clientWidth)/2);
  }
  function step(direction){
    const n=(list.selectedIndex+direction+list.options.length)%list.options.length;
    list.selectedIndex=n;list.onchange();
  }
  $('prev-stage').onclick=()=>step(-1);
  $('next-stage').onclick=()=>step(1);
  list.onchange=()=>strip.querySelector('[data-value="'+list.value+'"]').click();
  strip.addEventListener('click',e=>{
    const el=e.target.closest('[data-pref]');
    if(el)select(Number(el.dataset.value));
  });
  select(settings.stage);
  const update=()=>{if(strip.isConnected&&strip.offsetWidth)select(settings.stage);};
  const observer=new ResizeObserver(update);observer.observe(strip);
  $('modal').addEventListener('close',()=>observer.disconnect(),{once:true});
}

let player=null,stopTimer;
export function stopPreview(){
  clearTimeout(stopTimer);
  if(player){player.pause();player.removeAttribute('src');player.load();player=null;}
  if($('preview-song')){$('preview-song').textContent='試聴';$('preview-song').setAttribute('aria-pressed','false');}
}
export function musicOptions(){
  return '<div class="music-tools"><label for="soundtrack">♪ BGM</label><select id="soundtrack"><option value="-1">シャッフル</option>'+
    SONGS.map((s,i)=>'<option value="'+i+'">'+s.name+'　'+s.kind+'</option>').join('')+
    '</select><button id="preview-song" aria-pressed="false">試聴</button></div>';
}
export function bindMusic(sound,choice,next,set){
  const list=$('soundtrack'),play=$('preview-song');
  list.value=String(choice);
  list.onchange=()=>{stopPreview();set(Number(list.value));};
  play.onclick=()=>{
    if(player){stopPreview();return;}
    const id=next();
    const clip=player=new Audio(songFile(id).href);
    play.textContent='停止';play.setAttribute('aria-pressed','true');
    // Audition only on explicit request. The battle mute preference is unchanged.
    clip.volume=Math.min(1,Math.max(.12,sound.music*.27)*SONGS[id].gain);
    clip.onended=()=>{if(player===clip)stopPreview();};
    clip.play().catch(()=>{if(player===clip){stopPreview();play.textContent='再試行';}});
    stopTimer=setTimeout(stopPreview,15000);
  };
}

export function queueOptions(random){
  return '<div class="queue-choice" role="group" aria-label="マッチング方法">'+
   '<button id="random-queue" aria-pressed="'+random+'">ランダム戦</button>'+
   '<button id="fixed-queue" aria-pressed="'+!random+'">モード指定</button></div>';
}
export function queueBanner(){
  return '<div class="shuffle-banner"><div class="shuffle-fan">'+[2,3,0].map(i=>
    '<i style="background-position:'+((i%4)*100/3)+'% '+Math.floor(i/4)*50+'%"></i>').join('')+'</div>'+
    '<div><strong>'+MODES.length+'モードから抽選</strong><small>チーム戦 ＆ 個人戦</small></div></div>';
}
export function queuePreview(mode,stage,song){
  const a=venue(stage);
  const tip=MODES[mode];
  return '<div class="queue-stage"><img alt="" src="'+shot(stage)+'"><div><b>'+tip.short+'</b><strong>'+a.name+
    '</strong><small>♪ '+SONGS[song].name+'</small></div></div><div class="target-note">'+tip.detail+'</div>';
}
