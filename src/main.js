import { drawLogo, drawIcons, icon } from './brand.js';
import { Display, studio } from './studio.js';
import { sound } from './effects.js';
import { NAMES, PALETTE, COURTS, clamp } from './court.js';
import { GUNS, DIFFICULTIES } from './gear.js';
import { Gyro,takeMotionCode } from './gyro.js';
import { StandardPad,navigatePad } from './pad.js';
import { protectControls } from './gestures.js';
import { HATS,hatId,hatList,OUTFITS,suitId } from './wardrobe.js';
import { Voice } from './voice.js';
import { Records, cleanCard, drawRecordList, publicCard, rosterCards, plausibleResult } from './records.js';
import { invitation,takeInvite } from './private-links.js';
import { homeStage,stageId,ARENAS } from './venues.js';
import { rotation,SONGS,songId } from './playlist.js';
import { gallery,bindGallery,musicOptions,bindMusic,stopPreview,queueOptions,queueBanner,queuePreview } from './venue-menu.js';
import { MODES,ruleFor,modeId,sizeLabel,personal,scores,labels,metric,metricLabel,viewTeam,resultUnit,weaponFor,outcome } from './rules.js';
import { chooseMode,modeOptions,chooserButton,weaponLabel } from './rule-menu.js';
import { openRoom,findMatch } from './room.js';
import { waitingForRelay, pendingRelay, limitReached, unavailable } from './gateway.js';
import { SEARCH_LIMIT,JOIN_DELAY,queueSummary,launchAt,searchTime } from './queue.js';
import { SIZES, MAX_PLAYERS, playerFor, playerName, seats, roundSize } from './squads.js';

const $ = id => document.getElementById(id);
const modal = $('modal'), home = $('home'), panel = $('panel');
const padReader=new StandardPad();
let touch = matchMedia('(pointer: coarse)').matches;
let display, showroom, gameplay, room, gyro;
const records=new Records();
let searchController,searchTick,startAt=0,searchBegan=0;
let suits=[],cards=[];
let randomQueue=true,preferredSong=-1,practice=null;
const modesBag=rotation(MODES.length,Number(read('last-random',-1)));
const songsBag=rotation(SONGS.length,Number(read('last-song',-1)));
const nextSong=()=>preferredSong<0?songsBag.next():preferredSong;
function selectSong(id){
  preferredSong=id===-1?-1:songId(id);
  save('song',preferredSong);
  sound.prepareMusic(nextSong());
}
let settings={mode:0,size:6,suit:0,stage:0,difficulty:1,gun:0,hat:0,sensitivity:1,graphics:0,blur:.65};
let matchSettings={},loadout=[],outfits=[];
let team=0, hostTeam=0, dialog='', lastFrame=0, session=0, gameModule;
let runtimeFailure=false;
let previousHomeTime=0;
const invite=takeInvite();
let maskName=read('temporary','1')!=='0';
let beganRound=0;
function read(key, fallback) {
  try { return localStorage.getItem('soda:'+key) ?? fallback; } catch { return fallback; }
}
function save(key,value) { try { localStorage.setItem('soda:'+key, String(value)); } catch {} }

function audioUI() {
  $('sound').innerHTML=icon(sound.on?'sound':'muted');
  $('sound').setAttribute('aria-pressed',String(sound.on));
  $('sound').setAttribute('aria-label',sound.on?'サウンドをオフ':'サウンドをオン');
}
let prepareTimer=0;
function prepareCourt(){
  clearTimeout(prepareTimer);
  prepareTimer=setTimeout(()=>{
    if(!gameModule||gameplay||runtimeFailure||document.hidden)return;
    const size=room?roundSize(room):settings.size;
    const id=room?playerFor(room.seat,room.members,hostTeam,size):size*team;
    gameModule.warmup(display,room?matchSettings.stage:settings.stage,id,size,room?matchSettings.mode:settings.mode);
  },360);
}
function teamUI(next, animate = true) {
  team=next;
  $('mint').setAttribute('aria-pressed',String(team===0));
  $('peach').setAttribute('aria-pressed',String(team===1));
  if(animate || team)showroom.setTeam(ruleFor(settings.mode).solo?0:next);
  save('team',team);
  prepareCourt();
}

function syncSettings() {
  const rule=ruleFor(settings.mode);
  $('rules').innerHTML=chooserButton(settings.mode);
  $('rules').setAttribute('aria-label','モード変更　'+rule.name);
  $('current-size').textContent=sizeLabel(settings.size,settings.mode);
  document.body.classList.toggle('individual-home',!!rule.solo);
  showroom.setTeam(rule.solo?0:team);
  $('current-stage').textContent=COURTS[settings.stage];
  $('current-gun').textContent=weaponLabel(rule,GUNS[settings.gun].name);
  display.setGraphics(settings.graphics);
  display.blur=settings.blur;
  refreshShutter();
  showroom.setGun(weaponFor(rule,settings.gun));
  showroom.setHat(settings.hat);
  showroom.setSuit(settings.suit);
  showroom.setStage(settings.stage);
  prepareCourt();
}
function refreshShutter(){
  const control=$('shutter');
  if(!control)return;
  control.disabled=!display.motionAvailable();
  const value=control.disabled||!settings.blur?'OFF':Math.round(100*settings.blur)+'%';
  control.setAttribute('aria-valuetext',value);
  control.title=display.still.matches?'端末の視差効果を減らす設定が有効です':
    !display.hasHDR?'この端末では使えません':control.disabled?'高画質で使えます':'0%でオフにできます';
  $('shutter-read').textContent=value;
}
function controlFields(){
  return '<div class="control-fields"><div class="sensitivity"><label for="speed">視点の感度</label>'+
    '<input id="speed" type="range" min="40" max="200" step="5" value="'+Math.round(settings.sensitivity*100)+'">'+
    '<output for="speed" id="speed-read">'+Math.round(settings.sensitivity*100)+'%</output></div>'+
    '<div class="sensitivity shutter"><label for="shutter">モーションブラー</label>'+
    '<input id="shutter" type="range" min="0" max="100" step="5" value="'+Math.round(settings.blur*100)+'">'+
    '<output for="shutter" id="shutter-read"></output></div>'+
    '<div class="sensitivity"><label for="music">BGM音量</label>'+
    '<input id="music" type="range" min="0" max="100" step="5" value="'+Math.round(sound.music*100)+'">'+
    '<output for="music" id="music-read">'+Math.round(sound.music*100)+'%</output></div>'+
    '<div class="sensitivity"><label for="sfx">効果音量</label>'+
    '<input id="sfx" type="range" min="0" max="100" step="5" value="'+Math.round(sound.sfx*100)+'">'+
    '<output for="sfx" id="sfx-read">'+Math.round(sound.sfx*100)+'%</output></div></div>';
}
function bindControls(){
  refreshShutter();
  $('shutter').oninput=e=>{
    display.blur=settings.blur=Number(e.target.value)*.01;
    save('blur',settings.blur);refreshShutter();
  };
  $('sfx').oninput=e=>{
    sound.sfx=Number(e.target.value)*.01;
    $('sfx-read').textContent=e.target.value+'%';
    save('sfx',sound.sfx);
  };
  $('sfx').onchange=()=>{sound.unlock();sound.play('hit');};
  $('music').oninput=e=>{
    sound.music=Number(e.target.value)*.01;
    $('music-read').textContent=e.target.value+'%';
    save('music',sound.music);
  };
  $('speed').oninput=e=>{
    settings.sensitivity=Number(e.target.value)*.01;
    $('speed-read').textContent=e.target.value+'%';
    save('sensitivity',settings.sensitivity);
    gameplay?.sensitivity(settings.sensitivity);
  };
}
function dressUp(){
  document.body.classList.add('dressing');
  showroom.dressing(true);
  const swatches=(list,key)=>list.map((item,i)=>
    '<button data-'+key+'="'+i+'" aria-pressed="'+(i===settings[key])+'">'+
    '<span class="mini" style="background-position:'+i*20+'% 50%"></span>'+item.name+'</button>').join('');
  show('wardrobe','モチのきせかえ',
    '<div class="ward-tabs"><button id="show-hats" aria-pressed="true">'+icon('bow')+'あたま</button>'+
    '<button id="show-suits" aria-pressed="false">'+icon('shirt')+'服</button></div>'+
    '<div id="hats" class="outfits'+(team?' peach':'')+'">'+swatches(HATS,'hat')+'</div>'+
    '<div id="suits" class="outfits garments'+(team?' peach':'')+'" hidden>'+swatches(OUTFITS,'suit')+'</div>'+
    '<div class="try-actions"><button class="pill" id="spin">'+icon('turn')+'回す</button>'+
    '<button class="chunky yellow" id="wear">決定</button></div>');
  for(const key of ['hat','suit']){
    $('show-'+key+'s').onclick=()=>{
      $('hats').hidden=key!=='hat';$('suits').hidden=key!=='suit';
      for(const item of ['hat','suit'])$('show-'+item+'s').setAttribute('aria-pressed',String(key===item));
      showroom.greet();
    };
    for(const el of panel.querySelectorAll('[data-'+key+']'))el.onclick=()=>{
      settings[key]=Number(el.dataset[key]);
      for(const button of el.parentElement.children)button.setAttribute('aria-pressed',String(el===button));
      save(key,settings[key]);
      showroom.setHat(settings.hat);
      showroom.setSuit(settings.suit);
      showroom.greet();
    };
  }
  $('spin').onclick=()=>showroom.spin(Math.PI*.5);
  $('wear').onclick=dismiss;
}

function nameField(network=false){
  return '<div class="player-alias"><label for="alias">表示名</label>'+
    '<input id="alias" name="soda-nick" autocomplete="off" maxlength="6" placeholder="6文字まで" spellcheck="false">'+
    (network?'<button type="button" id="temporary" title="入室するたびに別のニックネームを使います">一時名</button>':
      '<button type="button" id="forget" aria-label="名前と戦績を消去する">記録の消去</button>')+'</div>';
}
function bindName(){
  const field=$('alias'),temporary=$('temporary');
  function refresh(){
    const hidden=!!temporary&&maskName;
    field.readOnly=hidden;
    field.value=hidden?'おまかせ':records.profile.name;
    if(temporary){
      temporary.setAttribute('aria-pressed',String(hidden));
      temporary.textContent=hidden?'一時名 ON':'一時名 OFF';
    }
  }
  if(temporary)temporary.onclick=()=>{maskName=!maskName;save('temporary',+maskName);refresh();};
  refresh();
  field.onchange=()=>{
    if(field.readOnly)return;
    records.rename(field.value);
    field.value=records.profile.name;
    for(const name of panel.querySelectorAll('.ranking-row.local strong:first-of-type')){
      if(name.firstChild)name.firstChild.textContent=records.profile.name;
    }
  };
  field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)field.blur();};
}

function eraseMenu(){
  show('erase','名前と戦績の消去',
    '<p>このブラウザーの表示名、ゲームID、ランキングと自己ベストを消去し、新しい名前を作ります。元には戻せません。</p>'+
    '<p class="privacy">衣装や操作設定はそのままです。対戦相手の端末に残った記録は消せません。</p>'+
    '<div class="actions"><button class="pill" id="erase-back">キャンセル</button>'+
    '<button class="pill" id="erase-now">消去する</button></div>');
  $('erase-back').onclick=rankings;
  $('erase-now').onclick=()=>{
    if(records.clear())rankings();
    else message('端末の保存領域を変更できませんでした。ブラウザーのサイトデータを確認してください。');
  };
  $('erase-back').focus();
}
function rankings(){
  const tabs=[['latest','直近の試合'],['rivals','対戦した人'],['personal','自己記録']];
  show('ranking',icon('trophy')+'ランキング',nameField()+
    '<div class="rank-tabs">'+tabs.map(([key,label])=>'<button data-board="'+key+'">'+label+'</button>').join('')+'</div>'+
    '<div class="board-info"><select aria-label="記録のモード" id="board-rule">'+modeOptions(settings.mode)+'</select>'+
    '<p id="board-intro"></p></div><div class="rank-list" id="board" tabindex="0"></div>'+
    '<p class="privacy" id="board-notes"></p>');
  bindName();
  $('forget').onclick=eraseMenu;
  let page;
  const select=tab=>{
    page=tab;
    for(const el of panel.querySelectorAll('[data-board]'))el.setAttribute('aria-pressed',String(tab===el.dataset.board));
    const last=records.latest[0],latest=tab==='latest';
    $('board-rule').hidden=latest;
    const mode=latest?modeId(last?.mode):modeId(Number($('board-rule').value));
    const rule=ruleFor(mode);
    $('board-intro').textContent=latest?(last?rule.short+'　'+COURTS[last.stage]+'　'+
      sizeLabel(last.size,mode)+(rule.solo?'':'　'+(last.result===2?'引き分け':NAMES[last.result]+'の勝ち')):'直近の試合の全員の順位'):
      tab==='personal'?'直近30試合の自分の記録':'ルームごとの最高記録（上位100件）';
    $('board-notes').textContent=metricLabel(rule)+'で順位を決めます。'+
      (rule.solo?'同点なら同じ順位です。':'同点ならKOが多く、ダウンが少ない順です。')+
      (records.saved?'記録はこのブラウザーに保存されます。':'保存できないため、このページを開いている間のみ表示します。');
    drawRecordList($('board'),records,tab,mode);
    $('board').scrollTop=0;
  };
  $('board-rule').onchange=()=>select(page);
  for(const el of panel.querySelectorAll('[data-board]'))el.onclick=()=>select(el.dataset.board);
  select('latest');
}

let previousMenu;
function modes(back=null){
  previousMenu=back;
  chooseMode(show,settings.mode,selected=>{
    settings.mode=selected;
    settings.stage=homeStage(selected);save('stage',settings.stage);
    save('mode',selected);
    syncSettings();
    dismiss();
  });
}

function sizes(online=false){
  return '<div class="team-sizes" role="group" aria-label="参加人数">'+SIZES.map(n=>
    '<button data-size="'+n+'" aria-pressed="'+(settings.size===n)+'">'+sizeLabel(n,settings.mode)+
      (online?'<small>最大'+(n*2)+'人</small>':'')+'</button>').join('')+'</div>';
}
function bindSizes(){
  for(const el of panel.querySelectorAll('[data-size]'))el.onclick=()=>{
    settings.size=Number(el.dataset.size);
    for(const option of el.parentElement.children)option.setAttribute('aria-pressed',String(option===el));
    save('size',settings.size);
    syncSettings();
  };
}
function customize(){
  const options=(key,labels)=>labels.map((label,index)=>
    '<button data-pref="'+key+'" data-value="'+index+'" aria-pressed="'+(settings[key]===index)+'">'+label+'</button>').join('');
  const guns=GUNS.map((item,i)=>icon(['fizz','fan','jet'][i])+'<strong>'+item.name+'</strong><small>'+item.detail+'</small>');
  show('custom','カスタム','<div class="custom-tabs"><button id="round-tab" aria-pressed="true">バトル</button><button id="device-tab" aria-pressed="false">画質・操作・音</button></div>'+sizes()+
    gallery(settings)+
    '<h3>シューター</h3><div class="prefs guns">'+options('gun',guns)+'</div>'+
    '<h3>ボットの強さ</h3><div class="prefs levels">'+options('difficulty',DIFFICULTIES)+'</div>'+
    '<h3>画質</h3><div class="prefs levels graphics">'+options('graphics',['自動','高画質','軽量'])+'</div>'+
    controlFields()+musicOptions()+'<button class="chunky yellow" id="save-gear">決定</button>');
  for(const el of panel.querySelectorAll('[data-pref]'))el.onclick=()=>{
    const key=el.dataset.pref;
    settings[key]=Number(el.dataset.value);
    for(const option of el.parentElement.children)option.setAttribute('aria-pressed',String(option===el));
    save(key,settings[key]);syncSettings();
  };
  bindSizes();
  if(ruleFor(settings.mode).sniper||ruleFor(settings.mode).relay||ruleFor(settings.mode).bombs){
    const guns=panel.querySelector('.guns');
    guns.innerHTML='<div class="fixed-gear">'+icon(ruleFor(settings.mode).icon)+weaponLabel(ruleFor(settings.mode))+'　・　モード固定</div>';
  }
  for(const button of [$('round-tab'),$('device-tab')])button.onclick=()=>{
    for(const other of button.parentElement.children)other.setAttribute('aria-pressed',String(button===other));
    stopPreview();
  };
  bindGallery(settings);
  bindMusic(sound,preferredSong,nextSong,selectSong);
  $('save-gear').onclick=dismiss;
  bindControls();
}

function closePodium(){
  if(dialog!=='results')return;
  resultsResize.disconnect();
  showroom.present(null,null,settings.stage);
}
const resultsResize=new ResizeObserver(()=>{
  if(dialog==='results')showroom.resize();
});
function show(name, title, body, canClose=true) {
  closePodium();
  dialog=name;
  modal.dataset.view=name;
  $('close-form').hidden=!canClose;
  panel.innerHTML='<h2 id="modal-title">'+title+'</h2>'+body;
  if(!modal.open)modal.showModal();
  modal.scrollTop=0;
  panel.scrollTop=0;
}
function hide() {
  stopPreview();
  closePodium();
  if(dialog==='wardrobe'){
    document.body.classList.remove('dressing');
    showroom.dressing(false);
  }
  dialog='';
  if (modal.open) modal.close();
}
function leave() {
  session++;
  stopSearch();
  closeVoice();
  hide();
  const oldRoom=room;
  room=null;
  oldRoom?.close();
  gameplay?.dispose();
  gameplay=null;
  practice=null;
  $('game').hidden=true;
  home.hidden=false;
  document.body.classList.remove('playing');
  prepareCourt();
  showroom.resize();
  previousHomeTime=0;
  $('solo').focus({preventScroll:true});
}
function relayNotice(text){
  leave();
  show('notice',text===limitReached?'本日のオンライン上限':'中継に接続できません',
    '<p id="explanation" role="status"></p><button class="chunky yellow" id="practice-instead">ボット戦で遊ぶ</button>'+
    '<div class="actions"><button class="pill" id="ok">ロビーに戻る</button></div>');
  $('explanation').textContent=text;
  $('practice-instead').onclick=practiceRound;
  $('ok').onclick=leave;
}
function message(text) {
  show('notice','お知らせ','<p id="explanation"></p><button class="chunky yellow" id="ok">ロビーに戻る</button>');
  $('explanation').textContent=text;
  $('ok').onclick=leave;
}
function dismiss() {
  if(dialog==='transmit'||dialog==='gyro'){gyro.closeMenu();return;}
  if(dialog==='modes'){
    const back=previousMenu;previousMenu=null;
    if(back)back();else hide();
    return;
  }
  if (dialog==='scan' && room) {waiting();return;}
  if (dialog==='pause'||dialog==='voice') { hide();gameplay?.resume();return; }
  if (['results','waiting','online','notice','connecting','search'].includes(dialog)) { leave();return; }
  hide();
}
function instructions() {
  const desktop = [
    ['動く・狙う','WASDで移動。マウスで視点を回し、左クリック長押しで連射します。'],
    ['ジャンプ','Spaceでジャンプ。低い柵を飛び越えられます。'],
    ['潜る','自分の色の上でShiftを長押し。高速移動しながらインクを補充します。'],
    ['ソーダボム','Qで投げます。8秒ごとに使えます。'],
    ['ラッシュ','200 m²塗るとチャージ完了。Eを押すと5秒間インクを使わず連射速度もアップ！'],
    ['メニュー','Escまたは右上のボタン。マウスを使わないときは矢印キーで照準を動かし、Fで撃てます。']
  ];
  const mobile = [
    ['動く','画面左のスティックで移動します。横向きにすると広く見渡せます。'],
    ['狙って撃つ','画面右をドラッグして視点を回します。照準ボタンを押したままドラッグすると連射できます。'],
    ['潜る','自分の色の上でしずくボタンを長押し。高速移動しながらインクを補充します。'],
    ['ジャンプ','上向きのボタンで低い柵を飛び越えます。'],
    ['ソーダボム','ボムボタンで投げます。8秒ごとに使えます。'],
    ['ラッシュ','200 m²塗るとチャージ完了。雷マークを押すと5秒間インクを使わず連射速度もアップ！']
  ];
  const rows=touch?mobile:desktop;
  show('help','あそびかた','<p>90秒で勝負！ ロビーの「モード変更」からチーム戦と個人戦を選べます。個人戦ではミント色が自分、ピーチ色は全員ライバルです。</p><dl class="how">'+
    rows.map(([title,info])=>'<div><dt>'+title+'</dt><dd>'+info+'</dd></div>').join('')+
    '</dl><p class="note">橋の上も下も別々に塗れます。各ステージの坂や星の発射台を使って上へ。自分の色に潜ってからジャンプすると、助走を生かして遠くまで飛べます。</p>'+
    '<p class="note">ジャイロはロビー左上でONにし、約1秒静止すると照準を動かせます。隣の設定から感度・反転・再補正を調整できます。照準リセットは画面の「リセット」かキーボードのRです。</p>'+
    '<p class="note">SwitchのProコントローラーはZRで射撃、ZLで潜水、Bでジャンプ、Rでボムかズーム、Xでラッシュ、Yで照準リセット、＋で一時停止。コントローラーのジャイロはPCで接続し、iPadでも設定の「iPadに操作を送る」から使えます。</p>'+
    '<p class="note">標準ゲームパッドは左右スティックで移動・照準、RTで射撃、LTで潜水。Aでジャンプ、RBでボム、Yでラッシュ、メニューボタンで一時停止。</p>'+
    '<p class="note">スナイパーは右クリック長押し、または Q・RB・ズームボタンで拡大。一撃でKOできます。ボムフェスでは射撃でボムを連投できます。</p>'+
    '<p class="note">オンラインでは C でボイス設定を開き、聞くだけ・押して話す・常に話すを選択。押して話す場合は V キーかマイクを長押しします。</p>'+
    '<p class="note">ランダム戦は最長3分で相手を探し、2人そろえば開始できます。BOTを含め4〜12人で対戦。人数やステージを自分で決めるときはカスタムや友だちルームで。</p>');
}

function online(code='') {
  show('online','友だちと対戦',
    (code?'<p>招待が届いています。表示名を確認して「参加する」で入室！</p>':
      '<p>2〜'+MAX_PLAYERS+'人で対戦。空いた枠はボットが埋めます。</p>')+
    nameField(true)+(code?'':'<button class="rule-switch" id="room-picker">'+chooserButton(settings.mode)+'</button>'+sizes(true))+
    '<button class="chunky yellow" id="create">'+icon('friends')+'ルームを作る</button>'+
    '<hr class="line"><form id="entry"><label for="code">ルームコードで参加</label>'+
    '<div class="enter"><input id="code" maxlength="6" minlength="6" autocomplete="off" placeholder="英数字6文字" spellcheck="false" autocapitalize="characters" required>'+
    '<button id="join" class="pill">参加する</button></div></form><p class="error" id="error" role="status"></p>'+networkNote());
  bindName();bindSizes();
  if($('room-picker'))$('room-picker').onclick=()=>modes(()=>online());
  $('code').value=code;
  $('entry').onsubmit=e=>{e.preventDefault();void connect($('code').value.trim().toUpperCase());};
  $('create').hidden=!!code;
  $('create').onclick=()=>connect();
  if(waitingForRelay()){
    $('create').disabled=$('join').disabled=true;
    $('error').textContent=pendingRelay;
  }else if(code)$('join').focus();
}

function networkNote(){
  return '<p class="privacy">本名は避けてね。名前と戦績は相手の端末に残ります。対戦は中継経由、マイクは初期オフ。<a href="./privacy.html?v=cloud1" target="_blank" rel="noreferrer noopener">通信と記録</a></p>';
}

function matchmaking(random=true){
  randomQueue=random;
  const select=random?queueBanner():'<button id="match-picker" class="rule-switch">'+chooserButton(settings.mode)+'</button>';
  const info=random?'2人で始めると、BOTが2人加わって4人戦になります。':
    '同じモードと人数を選んだ人を探します。空き枠にはボットが入ります。';
  show('match','オンライン対戦',nameField(true)+queueOptions(random)+select+(random?'<div class="queue-stats"><div><strong>4〜12人</strong>対戦人数</div><div><strong>2人</strong>開始に必要</div><div><strong>3分</strong>最長待機</div></div>':sizes(true))+
    (random?'':'<div class="match-plan">'+icon('pin')+'<span>'+COURTS[homeStage(settings.mode)]+'</span><span>'+
      weaponLabel(ruleFor(settings.mode),GUNS[settings.gun].name)+'</span></div>')+
    '<p>'+(waitingForRelay()?pendingRelay:info)+'</p><button id="find" class="chunky yellow">'+
      (waitingForRelay()?icon('pad')+'ボット戦で遊ぶ':icon('globe')+'相手を探す')+'</button>'+
    networkNote());
  bindName();
  bindSizes();
  $('random-queue').onclick=()=>matchmaking(true);
  $('fixed-queue').onclick=()=>matchmaking(false);
  if($('match-picker'))$('match-picker').onclick=()=>modes(()=>matchmaking(false));
  $('find').onclick=()=>waitingForRelay()?practiceRound():connect('',true);
}

function stopSearch(){
  clearInterval(searchTick);searchTick=null;
  searchController?.abort();searchController=null;
  startAt=0;
}
function drawSearch(){
  if(dialog!=='search')return;
  const n=room?.members.length||1;
  const cap=room?.capacity||(randomQueue?MAX_PLAYERS:settings.size*2);
  const plan=room&&queueSummary(room,loadout);
  $('match-count').textContent=n+' / '+cap;
  $('seeking').hidden=n>1;
  $('match-slots').innerHTML=seats(cap).map(i=>'<i class="'+(i<n?'joined':randomQueue&&plan?.canStart&&i<plan.total?'bot':'empty')+'"></i>').join('');
  $('match-list').replaceChildren();
  const start=$('start-quick');
  start.hidden=!(room?.random&&room.host&&plan.canStart);
  if(room&&room.members.includes(room.seat)){
    prepareCourt();
    const size=roundSize(room);
    const side=Math.floor(playerFor(room.seat,room.members,hostTeam,size)/size);
    const preview=$('queue-preview');
    if(preview&&preview.dataset.game!==String(matchSettings.mode)){
      preview.innerHTML=queuePreview(matchSettings.mode,matchSettings.stage,matchSettings.song);
      preview.dataset.game=String(matchSettings.mode);
    }
    const info=ruleFor(matchSettings.mode).solo?'個人戦':NAMES[side];
    const lineup=room.random&&!room.joined?'4〜12人':sizeLabel(size,matchSettings.mode);
    $('queue-team').textContent=ruleFor(matchSettings.mode).short+'　'+info+'　／　'+lineup;
    for(const seat of room.members){
      const el=document.createElement('span');
      el.className=(ruleFor(matchSettings.mode).solo?seat!==room.seat:(room.members.indexOf(seat)+hostTeam)%2)?'peach':'mint';
      el.textContent=seat===room.seat?'あなた':cards[seat]?.name||'接続中…';
      $('match-list').append(el);
    }
    if(room.random&&room.joined&&plan.bots){
      const bot=document.createElement('span');
      bot.className='bot';
      bot.textContent='BOT × '+plan.bots;
      $('match-list').append(bot);
    }
  }
  if(!startAt)$('queue-clock').textContent=!room?'対戦ルームに接続中…':n>1?'参加者の準備を確認中…':'あと1人で対戦を開始できます';
}
function practiceRound(){
  const mode=room?.mode??(randomQueue?modesBag.next():settings.mode);
  const song=room?matchSettings.song:nextSong();
  const size=randomQueue&&room?roundSize(room):randomQueue?2:settings.size;
  leave();
  practice={mode,stage:homeStage(mode),song,size,random:randomQueue};
  startBattle();
}
function searchFinished(){
  const mode=room?.mode??modesBag.next(),song=room?matchSettings.song:songsBag.next();
  leave();
  show('notice','マッチング終了','<p>3分以内に相手が見つかりませんでした。</p>'+
    '<button class="chunky yellow" id="retry-search">もう一度探す</button>'+
    '<div class="actions"><button class="pill" id="cancel-queue">ロビーに戻る</button>'+
    '<button class="pill" id="practice-instead">ボット戦で遊ぶ</button></div>');
  $('retry-search').onclick=()=>{hide();void connect('',true);};
  $('cancel-queue').onclick=leave;
  $('practice-instead').onclick=()=>{
    practice={mode,stage:homeStage(mode),song,random:true,size:2};
    startBattle();
  };
}
function startQuickly(){
  if(dialog!=='search'||!room?.host||!queueSummary(room,loadout).canStart)return;
  room.send(roster('start'));startBattle();
}
function updateSearch(){
  if(dialog!=='search')return;
  const now=Date.now(),elapsed=now-searchBegan;
  const remaining=SEARCH_LIMIT-elapsed;
  const clock=randomQueue?'残り '+searchTime(remaining):searchTime(Math.floor(elapsed/1000)*1000);
  $('search-elapsed').textContent=randomQueue&&startAt&&room?.joined?roundSize(room)*2+'人戦':clock;
  if(randomQueue&&remaining<=0){
    if(!room?.host||!room.joined||queueSummary(room,loadout).ready<2){searchFinished();return;}
    startAt=now;
  }
  if(!room||!startAt||!room.joined)return;
  const sec=Math.max(0,Math.ceil((startAt-now)/1000));
  $('queue-clock').textContent=sec?'あと '+sec+' 秒で対戦開始':'全員の準備を確認中…';
  if(sec||!room.host)return;
  // A guest who has not submitted equipment cannot hold up a ready room.
  if(randomQueue&&(remaining<=0||now-startAt>=3200)){
    const pending=room.members.find(seat=>!Number.isInteger(loadout[seat]));
    if(pending!==undefined){room.drop(pending);return;}
  }
  startQuickly();
}
function syncSearch(){
  const now=Date.now();
  const {ready}=queueSummary(room,loadout);
  startAt=launchAt(room,ready,now,searchBegan+SEARCH_LIMIT,startAt);
  room.send(roster('roster'));
  drawSearch();updateSearch();
}
function searching(began){
  show('search',randomQueue?'ランダム戦':'マッチング中',
    '<div id="queue-preview"></div>'+
    '<div class="search-status"><span class="search-spinner" id="seeking"></span><strong id="match-count" aria-label="接続人数"></strong><small id="search-elapsed"></small></div>'+
    '<div id="match-slots"></div><p id="queue-team"></p><div id="match-list"></div>'+
    '<p id="queue-clock" role="status"></p>'+
    '<button id="start-quick" class="chunky yellow" hidden>今すぐ開始</button>'+
    '<div class="actions"><button class="pill" id="cancel-queue">キャンセル</button>'+
    '<button class="pill" id="practice-instead">ボット戦に切り替え</button></div>');
  $('cancel-queue').onclick=leave;
  $('practice-instead').onclick=practiceRound;
  $('start-quick').onclick=startQuickly;
  searchBegan=began;startAt=0;
  searchController=new AbortController();
  drawSearch();
  searchTick=setInterval(updateSearch,165);
  updateSearch();
}

async function connect(code,quick=false,began=Date.now()) {
  if(quick){
    searching(began);
    if(dialog!=='search')return;
  }
  else if(dialog!=='online')return;
  const current=++session;
  const joinCode=code || '';
  if(!quick){
    $('error').textContent=joinCode?'ルームに接続中…':'ルームを作成中…';
    $('create').disabled=$('join').disabled=true;
    for(const el of panel.querySelectorAll('[data-size],#room-picker'))el.disabled=true;
  }
  try {
    const opened=quick?await findMatch(settings.size,searchController.signal,randomQueue?modesBag.next():settings.mode,randomQueue):await openRoom(joinCode,settings.size,-1,undefined,settings.mode);
    if(current!==session) { opened.close();return; }
    room=opened;
    hostTeam=ruleFor(room.mode).solo?0:room.random?Math.floor(Math.random()*2):team;
    loadout=Array(room.capacity).fill(null);
    outfits=Array(room.capacity).fill(0);
    suits=Array(room.capacity).fill(0);
    cards=Array(room.capacity).fill(null);
    suits[room.seat]=settings.suit;
    const identity=publicCard(records.profile,maskName);
    cards[room.seat]=identity;
    loadout[room.seat]=settings.gun;
    outfits[room.seat]=settings.hat;
    matchSettings={mode:room.mode,stage:quick?homeStage(room.mode):settings.stage,
      difficulty:quick?1:settings.difficulty,song:quick?songsBag.next():nextSong()};
    if(room.host)sound.prepareMusic(matchSettings.song);
    if(quick)drawSearch();else waiting();
    room.connect((packet,from)=>{
      if(room!==opened)return;
      if(packet.type==='error') {
        if(dialog!=='results'&&(packet.reason===limitReached||packet.reason===unavailable)){
          relayNotice(packet.reason);return;
        }
        if(quick&&dialog==='search'){
          leave();void connect('',true,began);return;
        }
        if(dialog==='results') {
          if(opened.quick)return;
          $('result-info').textContent='相手が退出しました。';
          if ($('again')) $('again').hidden=true;
        } else { leave();message(packet.reason); }
        return;
      }
      if(opened.host) {
        if(packet.type==='joined' && !gameplay) {
          loadout[from]=null;
          outfits[from]=0;suits[from]=0;cards[from]=null;
          publishRoster();
        }else if(packet.type==='gear' && !gameplay && [0,1,2].includes(packet.gun)){
          loadout[from]=packet.gun;
          outfits[from]=hatId(packet.hat);
          suits[from]=suitId(packet.suit);
          const previous=cards[from];
          const card=cleanCard(packet.card);
          if(card&&!previous&&!cards.some(c=>c?.id===card.id))cards[from]=card;
          if(quick)syncSearch();
          else {
            if($('start-room'))$('start-room').disabled=!opened.members.every(seat=>Number.isInteger(loadout[seat]));
            if(previous?.name!==cards[from]?.name||previous?.id!==cards[from]?.id){
              updateSeatNames();
              opened.send(roster('roster'));
            }
          }
        }else if(packet.type==='left') {
          loadout[from]=cards[from]=null;
          outfits[from]=suits[from]=0;
          if(!gameplay)publishRoster();
          else {
            voice?.drop(from);
            gameplay.drop(from);
            room.send({type:'drop',seat:from});
            if(gameplay.over)updateRematch();
          }
        }else gameplay?.accept(packet,from);
      }else if(['start','again','roster'].includes(packet.type)){
        if(gameplay&&packet.type!=='again')return;
        hostTeam=packet.team===1?1:0;
        if(opened.quick&&packet.mode!==opened.mode)return;
        opened.mode=modeId(packet.mode);
        matchSettings={mode:opened.mode,stage:opened.quick?homeStage(opened.mode):stageId(packet.stage),
          difficulty:[0,1,2].includes(packet.difficulty)?packet.difficulty:1,song:songId(packet.song)};
        sound.prepareMusic(matchSettings.song);
        if(Array.isArray(packet.guns))loadout=seats(opened.capacity).map(i=>[1,2].includes(packet.guns[i])?packet.guns[i]:0);
        outfits=hatList(packet.hats,opened.capacity);
        suits=seats(opened.capacity).map(i=>suitId(packet.suits?.[i]));
        cards=rosterCards(opened,packet.cards,identity);
        if(packet.type==='start')startBattle();
        else if(quick){
          startAt=packet.wait>0?Date.now()+clamp(packet.wait,0,JOIN_DELAY):0;
          drawSearch();updateSearch();
        }else {
          if(gameplay)returnToRoom();
          else waiting();
        }
      }else if(packet.type==='drop'){voice?.drop(packet.seat);gameplay?.drop(packet.seat);}
      else gameplay?.accept(packet,from);
    });
    if(!opened.host)opened.send({type:'gear',gun:settings.gun,hat:settings.hat,suit:settings.suit,card:identity});
  } catch(e) {
    if(current!==session)return;
    if(e.message===limitReached||e.message===unavailable){relayNotice(e.message);return;}
    if(quick){leave();message(e.message);return;}
    if(dialog!=='online')return;
    $('error').textContent=e.message;
    $('create').disabled=$('join').disabled=false;
    for(const el of panel.querySelectorAll('[data-size],#room-picker'))el.disabled=false;
  }
}

function roster(type) {
  return {type,members:room.members.slice(),team:hostTeam,guns:loadout.slice(),hats:outfits.slice(),suits:suits.slice(),cards:cards.slice(),
    wait:startAt?Math.max(1,startAt-Date.now()):0,...matchSettings};
}
function publishRoster() {
  if(room.quick){syncSearch();return;}
  room.send(roster('roster'));
  waiting();
}
function returnToRoom() {
  gameplay?.dispose();gameplay=null;
  gyro?.reset();
  $('game').hidden=true;home.hidden=false;
  document.body.classList.remove('playing');
  showroom.resize();waiting();
}
function updateRematch() {
  if(!room?.host||room.quick||!$('again'))return;
  $('again').textContent=room.joined?'再戦の準備をする':'ルームに戻る';
  if(!room.joined)$('result-info').textContent='友だちが退出しました。ルームに戻ると、もう一度招待できます。';
}
function updateSeatNames(){
  if(dialog!=='waiting'||!room)return;
  for(const item of panel.querySelectorAll('.roster [data-seat]')){
    const seat=Number(item.dataset.seat);
    const card=cards[seat];
    item.textContent=seat===room.seat?'あなた':card?.name||(seat===0?'ホスト':'ゲスト '+seat);
    item.title=(seat===0?'ホスト　':'')+(card?card.name+' #'+card.id.slice(-4):item.textContent);
    item.setAttribute('aria-label',item.title+(seat===room.seat?'　あなた':''));
  }
}
function waiting() {
  prepareCourt();
  const host=room.host,ready=room.joined;
  const slots=room.members,size=room.size;
  const rule=ruleFor(matchSettings.mode);
  const myId=playerFor(room.seat,slots,hostTeam,size);
  const mySide=myId>=0?NAMES[Math.floor(myId/size)]:'';
  const teams=NAMES.map((name,teamId)=>{
    const members=seats(size).map(partner=>{
      const seat=slots.find(seat=>playerFor(seat,slots,hostTeam,size)===teamId*size+partner);
      if(seat===undefined)return '<span class="cpu">ボット</span>';
      return '<span class="'+(seat===room.seat?'you':'')+'" data-seat="'+seat+'"></span>';
    }).join('');
    return '<div><b>'+(rule.solo?'参加者 '+(1+teamId*size)+'〜'+((teamId+1)*size):name)+'</b>'+members+'</div>';
  }).join('');
  const status=host?(ready?'対戦を開始できます。':'友だちの参加を待っています…'):'ホストの開始を待っています。';
  const rules=host?
    '<div class="room-outfit room-rules"><label class="rule-select">'+icon(rule.icon)+'<select id="room-mode" aria-label="バトルモード">'+modeOptions(matchSettings.mode)+'</select></label><label>'+icon('pin')+'<select id="room-stage" aria-label="ステージ">'+
      COURTS.map((s,i)=>'<option value="'+i+'">'+s+'</option>').join('')+'</select></label>'+
      '<label><small>CPU</small><select id="room-level" aria-label="ボットの強さ">'+
      DIFFICULTIES.map((s,i)=>'<option value="'+i+'">'+s+'</option>').join('')+'</select></label></div>':
    '<div class="room-map">'+rule.short+'　'+icon('pin')+COURTS[matchSettings.stage]+'<small>CPU '+DIFFICULTIES[matchSettings.difficulty]+'</small></div>';
  const canScan=host&&slots.length<room.capacity&&!['127.0.0.1','localhost'].includes(inviteURL().hostname);
  show('waiting','対戦ルーム <small class="format">'+sizeLabel(size,matchSettings.mode)+'</small>',
    rules+
    '<div class="room-outfit"><label>'+icon('fizz')+'<select id="room-gear" aria-label="シューターを選択">'+
    GUNS.map((g,i)=>'<option value="'+i+'">'+g.name+'</option>').join('')+'</select></label>'+
    '<label>'+icon('bow')+'<select id="room-hat" aria-label="きせかえを選択">'+
    HATS.map((hat,i)=>'<option value="'+i+'">'+hat.name+'</option>').join('')+'</select></label>'+
    '<label>'+icon('shirt')+'<select id="room-suit" aria-label="服を選択">'+
    OUTFITS.map((item,i)=>'<option value="'+i+'">'+item.name+'</option>').join('')+'</select></label></div>'+
    '<div class="code-line"><strong id="room-code"></strong>'+
    (canScan?'<button class="pill" id="scan" aria-label="招待用QRコードを表示">'+icon('qr')+'QR</button>':'')+
    '<small>参加 '+slots.length+' / '+room.capacity+'人</small></div>'+
    (myId>=0?'<div class="roster'+(size>2?' large':'')+'">'+teams+'</div>':'')+
    '<p id="room-status" aria-live="polite"></p><div class="actions">'+
    (host&&ready?'<button class="chunky yellow" id="start-room">対戦を開始</button>':'')+
    (host&&slots.length<room.capacity?'<button class="'+(ready?'pill':'chunky yellow')+'" id="share">'+icon('copy')+'招待リンクをコピー</button>':'')+
    '<button class="pill" id="leave">ルームを出る</button></div><p id="copy-info" class="note"></p>');
  $('room-code').textContent=room.code;
  updateSeatNames();
  if(host){
    $('room-mode').onchange=()=>{
      settings.mode=room.mode=matchSettings.mode=modeId(Number($('room-mode').value));
      settings.stage=matchSettings.stage=homeStage(settings.mode);
      save('stage',settings.stage);
      hostTeam=ruleFor(settings.mode).solo?0:team;
      save('mode',settings.mode);syncSettings();
      publishRoster();
    };
    $('room-stage').value=String(matchSettings.stage);
    $('room-level').value=String(matchSettings.difficulty);
    $('room-stage').onchange=$('room-level').onchange=()=>{
      settings.stage=Number($('room-stage').value);
      settings.difficulty=Number($('room-level').value);
      matchSettings={...matchSettings,mode:room.mode,stage:settings.stage,difficulty:settings.difficulty};
      save('stage',settings.stage);save('difficulty',settings.difficulty);
      syncSettings();
      room.send(roster('roster'));
    };
    if($('scan'))$('scan').onclick=scanRoom;
  }
  if(rule.sniper||rule.bombs||rule.relay){
    $('room-gear').disabled=true;
    $('room-gear').innerHTML='<option value="'+settings.gun+'">'+weaponLabel(rule)+'</option>';
  }
  $('room-gear').value=String(settings.gun);
  $('room-hat').value=String(settings.hat);
  $('room-suit').value=String(settings.suit);
  $('room-gear').onchange=$('room-hat').onchange=$('room-suit').onchange=()=>{
    settings.gun=Number($('room-gear').value);
    settings.hat=hatId(Number($('room-hat').value));
    settings.suit=suitId(Number($('room-suit').value));
    save('gun',settings.gun);save('hat',settings.hat);save('suit',settings.suit);
    syncSettings();
    if(room.host){loadout[0]=settings.gun;outfits[0]=settings.hat;suits[0]=settings.suit;}
    else room.send({type:'gear',gun:settings.gun,hat:settings.hat,suit:settings.suit,card:cards[room.seat]});
  };
  $('room-status').textContent=rule.solo?'自分以外は全員が敵です。'+status:mySide?'あなたは'+mySide+'チームです。'+status:'チームを確認しています…';
  $('leave').onclick=leave;
  if($('share'))$('share').onclick=shareRoom;
  if($('start-room'))$('start-room').disabled=!slots.every(seat=>Number.isInteger(loadout[seat]));
  if($('start-room'))$('start-room').onclick=()=>{
    $('start-room').disabled=true;
    room.send(roster('start'));
    startBattle();
  };
}
function inviteURL(){
  return invitation(location.href,room.code,room.lanHost);
}
async function scanRoom(){
  const url=inviteURL(),current=room;
  show('scan','スマホで参加',
    '<canvas id="invite-qr" aria-label="対戦ルームの招待QRコード"></canvas>'+
    '<p id="scan-note">カメラで読み取って「参加する」を押してね。</p>'+
    '<button id="scan-return" class="chunky yellow">ルームに戻る</button>');
  const canvas=$('invite-qr');
  $('scan-return').onclick=dismiss;
  try{
    const {drawInvite}=await import('./invite.js');
    if(room===current&&canvas.isConnected)drawInvite(canvas,url.href);
  }catch{
    if(room===current&&canvas.isConnected){
      canvas.hidden=true;
      $('scan-note').textContent='QRコードを表示できません。ルームで招待リンクをコピーしてください。';
    }
  }
}
async function shareRoom() {
  const url=inviteURL();
  const label=$('copy-info');
  label.classList.remove('manual-copy');
  label.textContent='';
  if (['127.0.0.1','localhost'].includes(url.hostname)) {
    label.textContent='このリンクはこのPC専用です。別の端末で遊ぶときは公開版かPLAY-LAN.cmdを使ってください。';
  }
  try {
    if (navigator.clipboard?.writeText) await navigator.clipboard.writeText(url.href);
    else {
      const field=document.createElement('textarea');
      field.value=url.href;
      panel.append(field);field.select();
      const copied=document.execCommand('copy');field.remove();
      if(!copied)throw Error();
    }
    if(label.isConnected) label.textContent='コピーしました。'+label.textContent.replace(/^コピーしました。/,'');
  } catch {
    label.textContent='招待リンク　'+url.href;label.classList.add('manual-copy');
  }
}

let voice;
function closeVoice(){
  voice?.close();
  voice=null;
  $('voice-hud').hidden=$('talk').hidden=$('speaking').hidden=true;
}

function updateVoice(){
  const live=voice&&!voice.closed;
  $('voice-hud').hidden=!live;
  $('talk').hidden=!live||voice.mode!=='hold';
  if(!live){$('speaking').hidden=true;return;}
  const {mode,talking,connected,muted}=voice;
  const title=voice.pending?'許可待ち':mode==='off'?'ボイス OFF':talking?'送信中':mode==='listen'?'聞くだけ':'待機中';
  $('voice-hud').classList.toggle('active',talking);
  $('voice-hud').classList.toggle('joined',mode!=='off');
  $('voice-state').textContent=title;
  $('talk').classList.toggle('active',talking);
  const people=voice.others;
  const tag=seat=>cards[seat]?.name||(seat===0?'ホスト':'ゲスト '+seat);
  const speakers=people.filter(seat=>!muted.has(seat)&&voice.links.get(seat)?.speaking);
  $('speaking').hidden=!speakers.length;
  $('speaking').textContent=speakers.slice(0,2).map(tag).join(' · ')+(speakers.length>2?' ほか':'');
  if(dialog!=='voice')return;
  for(const el of panel.querySelectorAll('[data-voice]')){
    el.setAttribute('aria-pressed',String(mode===el.dataset.voice));
    el.disabled=voice.pending&&el.dataset.voice!=='off';
  }
  const hint=mode==='hold'?'V キーか画面のマイクを押している間だけ送信します。':mode==='open'?'マイクの音声を送信中です。':'マイクはオフです。';
  $('voice-tip').textContent=voice.error||(voice.pending?'マイクの許可を待っています…':hint);
  $('voice-tip').classList.toggle('error',!!voice.error);
  $('voice-count').textContent=mode==='off'?'未参加':'通話相手 '+connected+' 人';
  $('voice-mix').disabled=mode==='off';
  const list=$('listeners');
  for(const el of [...list.children])if(!people.includes(Number(el.dataset.seat)))el.remove();
  for(const seat of people){
    let el=list.querySelector('[data-seat="'+seat+'"]');
    if(!el){
      el=document.createElement('button');el.dataset.seat=seat;
      el.onclick=()=>voice.mute(seat,!voice.muted.has(seat));
      list.append(el);
    }
    const link=voice.links.get(seat);
    el.classList.toggle('speaking',!!link?.speaking&&!muted.has(seat));
    el.setAttribute('aria-pressed',String(muted.has(seat)));
    el.disabled=mode==='off';
    const label=muted.has(seat)?'消音中':link?.ready?'接続中':'未接続';
    el.textContent=tag(seat)+' · '+label;
    el.setAttribute('aria-label',tag(seat)+(muted.has(seat)?'の消音を解除':'を消音'));
  }
  list.hidden=mode==='off'||people.length===0;
}

function voiceMenu(){
  if(!voice||voice.closed||!gameplay||gameplay.over||dialog&&dialog!=='pause')return;
  if(!dialog)gameplay.pause();
  voice.hold(false);
  const scope=voice.teamOnly?'味方だけ':'参加者全員';
  show('voice',icon('mic')+'ボイスチャット',
    '<div class="voice-title"><b>'+scope+'</b><span id="voice-count"></span></div>'+
    '<p class="privacy">この試合だけの通話です。音声は暗号化して中継します。通話を切るには「オフ」を選んでください。</p>'+
    '<div class="voice-modes">'+[['off','オフ'],['listen','聞くだけ'],['hold','押して話す'],['open','常に話す']].map(([key,text])=>
    '<button data-voice="'+key+'">'+text+'</button>').join('')+'</div>'+
    '<p id="voice-tip" role="status"></p>'+
    '<div class="sensitivity"><label for="voice-mix">通話音量</label><input id="voice-mix" type="range" min="0" max="100" step="5" value="'+Math.round(voice.level*100)+'">'+
    '<output id="voice-read">'+Math.round(voice.level*100)+'%</output></div>'+
    '<div id="listeners" aria-label="相手ごとの消音切り替え"></div>'+
    '<button id="close-voice" class="chunky yellow">バトルに戻る</button>');
  for(const el of panel.querySelectorAll('[data-voice]'))el.onclick=()=>void voice?.setMode(el.dataset.voice);
  $('voice-mix').oninput=e=>{
    voice.volume(Number(e.target.value)*.01);
    $('voice-read').textContent=e.target.value+'%';
  };
  $('close-voice').onclick=dismiss;
  updateVoice();
}
function bindVoice(){
  $('voice-hud').onclick=voiceMenu;
  $('talk').onpointerdown=e=>{
    if(!voice||dialog||voice.mode!=='hold')return;
    e.preventDefault();$('talk').setPointerCapture(e.pointerId);voice.hold(true);
  };
  const release=()=>voice?.hold(false);
  for(const type of ['pointerup','pointercancel','lostpointercapture'])$('talk').addEventListener(type,release);
  window.addEventListener('keydown',e=>{
    if(!voice||dialog||e.repeat||e.altKey||e.metaKey||e.ctrlKey)return;
    if(e.code==='KeyC'){e.preventDefault();voiceMenu();}
    if(e.code==='KeyV')voice.hold(true);
  });
  window.addEventListener('keyup',e=>{if(e.code==='KeyV')release();});
  window.addEventListener('blur',release);
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden&&voice)void voice.setMode('off');
  });
}

function pause() {
  if(!gameplay || gameplay.over || dialog) return;
  gameplay.pause();voice?.hold(false);
  show('pause',room?'対戦メニュー':'ひとやすみ',
    '<p>'+(room?'メニューを開いている間も試合は進みます。'+(room.host?'ホストが退出すると全員の対戦が終了します。':'退出後はボットが引き継ぎます。'):'バトルを一時停止しています。')+'</p>'+
    '<div class="playing-track">♪ '+SONGS[sound.track].name+'</div>'+controlFields()+(voice?'<button class="pill" id="voice-select">'+icon('mic')+'ボイスチャット　C</button>':'')+
    '<div class="actions"><button id="resume" class="chunky yellow">バトルに戻る</button><button id="mute-match" class="pill"></button><button id="quit" class="pill">ロビーに戻る</button></div>');
  bindControls();
  const update=()=>{$('mute-match').textContent=sound.on?'サウンドをオフにする':'サウンドをオンにする';};
  $('mute-match').onclick=()=>{toggleSound();update();};
  update();
  if($('voice-select'))$('voice-select').onclick=voiceMenu;
  $('resume').onclick=dismiss;
  $('quit').onclick=leave;
}

function results(match, playerId) {
  if (!gameplay) return;
  closeVoice();
  const me=match.players[playerId],mine=me.team,rule=match.rule;
  const values=scores(match),displayed=labels(match),unit=resultUnit(rule);
  const state=outcome(match,me),won=state==='win',draw=state==='draw';
  sound.play(won?'win':'lose');
  const quick=room?.quick;
  const canRepeat=!room||room.host||quick;
  const keep=plausibleResult(match,performance.now()-beganRound);
  const table=records.finish(match,playerId,keep);
  const place=table.find(row=>row.player===playerId).position;
  const ranking=new Map(table.map(row=>[row.player,row.position]));
  const bestKey=(room?'multi':'solo')+'-record-'+rule.key;
  const best=Number(read(bestKey,0))||0,myscore=personal(match,me);
  const high=keep&&myscore>best;
  if(high)save(bestKey,myscore);
  const expanded=match.teamSize>2;
  const sorted=table.map(row=>match.players[row.player]);
  const teams=rule.solo?[sorted.slice(0,match.teamSize),sorted.slice(match.teamSize)]:
    [0,1].map(t=>sorted.filter(p=>p.team===t));
  const title=rule.solo?(won?'あなたが優勝！':draw?'同率１位！':'あなたは '+place+' 位'):
    draw?'引き分け！':NAMES[won?mine:1-mine]+'の勝ち！';
  const ko=rule.goal==='ko';
  const card=p=>{
    const name=playerName(p,playerId,expanded);
    const rank=ranking.get(p.id);
    const value=metric(personal(match,p),rule.goal);
    return '<div class="score-player side-'+viewTeam(p,playerId)+(p.id===playerId?' mine':'')+'"><b><i data-place="'+rank+'">'+rank+'</i><em>'+name+'</em></b>'+
      '<strong>'+value+'</strong><span>'+(ko?p.deaths:p.tags)+'</span></div>';
  };
  const cards=(expanded?teams:[teams.flat()]).map(list=>
    '<div class="lines"><div class="score-player score-head"><span>'+
      (expanded&&!rule.solo?NAMES[list[0].team]:'プレイヤー')+'</span><span>'+metricLabel(rule)+'</span><span>'+(ko?'ダウン':'KO')+'</span></div>'+
    list.map(card).join('')+'</div>').join('');
  const label=draw?'DRAW!':won?'WIN!':rule.solo?'#'+place:'LOSE…';
  const lead=sorted[0].id;
  const left=rule.solo?playerId:0,right=rule.solo?lead:1;
  const [a,b]=[displayed[left],displayed[right]];
  const pct=i=>!rule.solo&&rule.goal==='turf'?match.paint.percent(i):values[i]*100/Math.max(1,values[left]+values[right]);
  show('results',title,'<div class="end-title '+(won?'victory':'')+'">'+label+'</div>'+
    '<div class="result-row'+(a.length>4||b.length>4?' close-score':'')+'"><strong>'+(rule.solo?'自分':'ミント')+' '+a+unit+'</strong><strong>'+b+unit+' '+(rule.solo?'首位':'ピーチ')+'</strong></div>'+
    '<div class="result-bar"><i style="width:'+pct(left)+'%"></i><i style="width:'+pct(right)+'%"></i></div>'+
    '<div class="stats'+(expanded?' squads':'')+'"><canvas id="result-map" width="180" height="252" aria-label="最終マップ"></canvas>'+
    cards+'</div><div class="best-line"><div class="best">'+rule.short+'　'+place+'位 / '+match.players.length+'人　'+(!keep?'未保存':(high?'★ 新記録':'ベスト')+' '+metric(Math.max(best,myscore),rule.goal))+'</div>'+
    (expanded?'<button id="switch-map" aria-pressed="false">マップを見る</button>':'')+'</div>'+
    '<p id="result-info" class="note" role="status"></p><div class="actions">'+
    (canRepeat?'<button class="chunky yellow" id="again">'+(quick?'次のマッチへ':'もう一度遊ぶ')+'</button>':'')+
    '<button id="back" class="pill">ロビーに戻る</button></div>',false);
  $('result-map').getContext('2d').drawImage($('map'),0,0);
  if($('switch-map'))$('switch-map').onclick=()=>{
    const map=$('result-map').parentElement.classList.toggle('map-mode');
    $('switch-map').textContent=map?'成績を見る':'マップを見る';
    $('switch-map').setAttribute('aria-pressed',String(map));
  };
  const pair=rule.solo?sorted.slice(0,2).map(p=>({...p,team:viewTeam(p,playerId)})):
    draw?teams.map(side=>side[0]):teams[won?mine:1-mine].slice(0,2);
  showroom.present(modal,pair,match.options.stage);
  resultsResize.observe(modal);
  previousHomeTime=0;
  $('back').onclick=dismiss;
  if (!canRepeat) $('result-info').textContent='ホストが再戦を選ぶと対戦ルームに戻ります。';
  updateRematch();
  if(!keep)$('result-info').textContent='試合時間または成績を確認できず、記録を保存しませんでした。';
  if($('again')) $('again').onclick=()=>{
    if(quick){leave();void connect('',true);return;}
    if (room?.closed) { leave();return; }
    if(room) {
      room.locked=false;
      matchSettings.song=nextSong();
      sound.prepareMusic(matchSettings.song);
      room.send(roster('again'));
      returnToRoom();
    }else{
      gameplay.dispose();gameplay=null;
      if(practice){
        const mode=practice.random?modesBag.next():practice.mode;
        practice={...practice,mode,stage:homeStage(mode),song:nextSong()};
      }
      startBattle();
    }
  };
}

function startBattle() {
  if (gameplay || !gameModule)return;
  beganRound=performance.now();
  stopSearch();
  clearTimeout(prepareTimer);
  hide();
  document.getSelection()?.removeAllRanges();
  home.hidden=true;
  $('game').hidden=false;
  document.body.classList.add('playing');
  const size=room?roundSize(room):settings.size;
  const chosen=room?Math.floor(playerFor(room.seat,room.members,hostTeam,size)/size):team;
  const options=room?{...matchSettings,size,loadout:loadout.slice(),hats:outfits.slice(),suits:suits.slice(),cards:cards.slice(),sensitivity:settings.sensitivity}:
    {...settings,song:nextSong(),...practice,loadout:[settings.gun],hats:[settings.hat],suits:[settings.suit],cards:[records.profile]};
  sound.prepareMusic(options.song);
  $('shout').dataset.track='♪  '+SONGS[options.song].name;
  songsBag.played(options.song);save('last-song',options.song);
  if(room?.random||practice?.random){
    modesBag.played(options.mode);save('last-random',options.mode);
  }
  gyro.reset();
  document.documentElement.style.setProperty('--team',PALETTE[ruleFor(options.mode).solo?0:chosen]);
  try {
    gameplay=gameModule.start({display,room,gyro,team:room?hostTeam:chosen,options,onPause:pause,onResult:results,touch});
    if(room){voice=new Voice(room,updateVoice,!!ruleFor(options.mode).solo);updateVoice();}
  } catch(e) { console.error(e);leave();message('バトルを開始できませんでした。ページを再読み込みしてください。'); }
}

function toggleSound() {
  sound.on=!sound.on;save('sound',sound.on?'1':'0');audioUI();
  sound.unlock();sound.play('tap');
}
function bind() {
  protectControls(document);
  bindVoice();
  gyro=new Gyro({show,hide,read,save});
  $('rules').onclick=()=>modes();
  $('rank').onclick=rankings;
  $('match').onclick=()=>matchmaking(true);
  $('dress').onclick=dressUp;
  $('custom').onclick=customize;
  $('location').onclick=customize;
  $('solo').onclick=startBattle;
  $('friends').onclick=()=>online();
  $('menu').onclick=pause;
  $('help').onclick=instructions;
  $('sound').onclick=toggleSound;
  $('mint').onclick=()=>teamUI(0);
  $('peach').onclick=()=>teamUI(1);
  $('full').hidden=!document.fullscreenEnabled;
  $('full').onclick=async()=>{
    try {
      if(document.fullscreenElement)await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { $('full').hidden=true; }
  };
  document.addEventListener('fullscreenchange',()=>$('full').setAttribute('aria-label',document.fullscreenElement?'全画面を終了':'全画面表示'));
  $('close-form').onsubmit=e=>{e.preventDefault();dismiss();};
  modal.addEventListener('cancel',e=>{e.preventDefault();dismiss();});
  modal.addEventListener('click',e=>{if(e.target===modal&&dialog!=='results')dismiss();});
  document.addEventListener('pointerdown',e=>{
    document.body.classList.remove('pad-nav');
    if(!gameplay)touch=e.pointerType==='touch'||e.pointerType==='pen';
    sound.unlock();
    if(e.target.closest('button') && !e.target.closest('#game'))sound.play('tap');
  },{passive:true,capture:true});
  document.addEventListener('keydown',()=>sound.unlock());
  let drag=null;
  const pet=$('pet');
  pet.onpointerdown=e=>{pet.setPointerCapture(e.pointerId);drag={id:e.pointerId,x:e.clientX,total:0};};
  pet.onpointermove=e=>{
    if(!drag || drag.id!==e.pointerId)return;
    const delta=e.clientX-drag.x;drag.x=e.clientX;drag.total+=Math.abs(delta);
    showroom.spin(delta*.018);
  };
  pet.onpointerup=()=>{if(drag && drag.total<6){showroom.greet();sound.play('jump');}drag=null;};
  pet.onpointercancel=()=>{drag=null;};
  pet.onkeydown=e=>{
    if(['ArrowLeft','ArrowRight'].includes(e.key))showroom.spin(e.key==='ArrowLeft'?-.52:.52);
    if(['Enter',' '].includes(e.key)){showroom.greet();sound.play('jump');}
  };
  addEventListener('resize',()=>{showroom.resize();gameplay?.resize();});
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden){sound.stopMusic();stopPreview();}
    if(document.hidden && gameplay && !room && !gameplay.over)pause();
    lastFrame=0;
  });
  $('world').addEventListener('webglcontextlost',e=>{
    e.preventDefault();
    failure('3D表示が中断されました。ページを再読み込みしてください。');
  });
}

function loop(now) {
  if(runtimeFailure)return;
  const dt=lastFrame?Math.max(0,(now-lastFrame)*.001):0;
  lastFrame=now;
  const play=!!gameplay&&!dialog&&!gameplay.over;
  // A media-query notification may arrive before a renderer preset has
  // settled. Keep this open panel in sync with the active render path.
  if(dialog==='custom'||dialog==='pause'){
    const shutter=$('shutter');
    if(shutter&&shutter.disabled===display.motionAvailable())refreshShutter();
  }
  const extra=gyro.poll(now,play);
  const localPad=gyro.sending?null:padReader.read();
  const pad=extra?.active?extra:localPad?.active?localPad:extra||localPad;
  if(pad?.active&&navigator.userActivation?.hasBeenActive)sound.unlock();
  if(dialog||!gameplay)navigatePad(pad,modal,dialog,dismiss);
  else if(pad?.menu)pause();
  else gameplay.setPad(pad);
  if(gameplay)gameplay.frame(now,dt);
  if(!gyro.sending&&(!gameplay||dialog==='results') && !document.hidden && now-previousHomeTime>30) {
    previousHomeTime=now;
    showroom.draw(now*.001);
  }
  requestAnimationFrame(loop);
}
function failure(text) {
  runtimeFailure=true;
  room?.close();gameplay?.dispose();hide();
  home.hidden=$('game').hidden=true;$('loading').hidden=false;
  $('load-message').textContent=text;
  $('reload').hidden=false;$('reload').onclick=()=>location.reload();
}
async function boot() {
  drawIcons();
  sound.music=Number(read('music',.65));
  sound.sfx=Number(read('sfx',.80));
  sound.on=read('sound','1')!=='0';
  audioUI();
  display=new Display($('world'));
  const [stage, module] = await Promise.all([studio(display),import('./battle.js'),drawLogo($('title-art'))]);
  showroom=stage;
  gameModule=module;
  bind();
  teamUI(read('team','0')==='1'?1:0,false);
  for(const key of ['difficulty','gun','graphics']) {
    const v=Number(read(key,settings[key]));
    if(Number.isInteger(v)&&v>=0&&v<=2)settings[key]=v;
  }
  const shutter=Number(read('blur',.65));
  if(Number.isFinite(shutter))settings.blur=clamp(shutter,0,1);
  display.still.addEventListener?.('change',refreshShutter);
  settings.mode=modeId(Number(read('mode',0)));
  const chosenStage=Number(read('stage',homeStage(settings.mode)));
  settings.stage=ARENAS[chosenStage]?chosenStage:homeStage(settings.mode);
  const savedSong=Number(read('song',-1));
  preferredSong=SONGS[savedSong]?savedSong:-1;
  const size=Number(read('size',settings.size));
  if(SIZES.includes(size))settings.size=size;
  settings.sensitivity=clamp(Number(read('sensitivity',1))||1,.4,2);
  settings.hat=hatId(Number(read('hat',0)));
  settings.suit=suitId(Number(read('suit',0)));
  syncSettings();
  showroom.draw(performance.now()*.001);
  $('loading').hidden=true;
  home.hidden=false;
  sound.prepareMusic(nextSong());
  window.addEventListener('hashchange',()=>{
    if(gameplay||room||dialog&&dialog!=='gyro'||gyro.sending)return;
    const code=takeMotionCode();
    if(code)gyro.settings(code);
    else {
      const next=takeInvite();
      if(next&&!dialog)online(next);
    }
  });
  const motionCode=takeMotionCode();
  if(motionCode)gyro.settings(motionCode);
  else if(invite && /^[A-Z0-9]{6}$/.test(invite))online(invite);
  requestAnimationFrame(loop);
}
boot().catch(error=>{
  console.error(error);
  failure('3Dデータを読み込めませんでした。WebGL 2が有効なブラウザーで再読み込みしてください。');
});
