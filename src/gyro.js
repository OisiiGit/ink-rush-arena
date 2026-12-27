import { clamp } from './court.js';
import { tabletSample,MotionFilter,applyMotion } from './motion.js';
import { SwitchInput,gamepadOf } from './switch-input.js';
import { StandardPad } from './pad.js';
import { MotionLink,pairingURL,cleanMotionCode,validMotionCode } from './motion-link.js';
import { icon } from './brand.js';

const $=id=>document.getElementById(id);
const preferTablet=()=>navigator.maxTouchPoints>0&&matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>1&&/Macintosh|iPad|iPhone/.test(navigator.userAgent);
const hidAvailable=()=>!!navigator.hid?.requestDevice&&isSecureContext;
const motionAvailable=()=>!!window.DeviceMotionEvent&&isSecureContext;
const readable=err=>err?.name==='NotAllowedError'?'センサーが許可されていません。ブラウザーの設定を確認してください。':
  err?.name==='NotFoundError'?'接続するコントローラーを選択してください。':
  err instanceof Error&&err.message?.match(/[ぁ-ヶ一-龯]/u)?err.message:'接続できません。機器とブラウザーを確認してやり直してください。';

export class Gyro {
  constructor({show,hide,read,save}){
    this.show=show;this.hide=hide;this.save=save;
    this.filter=new MotionFilter();
    this.source='off';
    this.pending=false;
    this.session=0;
    this.angle=null;
    this.reader=new StandardPad();
    this.gain=clamp(Number(read('gyro-gain',1.6))||1.6,.3,4);
    this.flipX=read('gyro-x','0')==='1';
    this.flipY=read('gyro-y','0')==='1';
    this.alternate=read('gyro-axis','0')==='1';
    this.receiveDevice=e=>{
      if(this.source!=='tablet'||document.hidden)return;
      const angle=Number(screen.orientation?.angle??window.orientation??0)||0;
      if(this.angle!==angle){
        this.clearAim();
        if(this.angle!==null){
          // A landscape change swaps the sensor-frame bias. Rotate it along
          // with the screen so a 90° turn does not leave an aiming drift.
          const d=(angle-this.angle)*Math.PI/180,c=Math.cos(d),v=Math.sin(d);
          for(const values of [this.filter.bias,this.filter.totals]){
            const [x,y]=values;values[0]=x*c-y*v;values[1]=x*v+y*c;
          }
        }
        this.angle=angle;
      }
      this.push(tabletSample(e,angle,this.alternate),performance.now());
    };
    this.btn=$('gyro');
    this.btn.onclick=()=>this.on||this.pending?this.off():this.enable(preferTablet()||!hidAvailable()?'tablet':'switch');
    $('gyro-more').onclick=()=>this.settings();
    window.addEventListener('pagehide',()=>this.off());
    document.addEventListener('visibilitychange',()=>{
      this.reset();
      if(!document.hidden&&this.on)this.lastSeen=performance.now();
      if(document.hidden&&this.link?.sending)this.endRelay('タブを離れたため中継を終了しました。');
    });
    window.addEventListener('blur',()=>this.reset());
    this.update();
  }
  get on(){return this.source!=='off';}
  get ready(){return this.source==='remote'?this.link?.connected&&this.inReady:this.on&&this.filter.calibrated;}
  get sending(){return !!this.link?.sending;}
  get label(){
    if(this.source==='remote')return 'PCのコントローラー';
    if(this.source==='tablet')return '端末のジャイロ';
    if(this.source==='switch')return this.hid?.description||'Switch';
    return 'オフ';
  }
  get status(){
    if(this.notice)return this.notice;
    if(this.pending)return '接続を待っています…';
    if(!this.on)return preferTablet()?'端末を傾けて照準を動かせます。':'機器を選ぶとジャイロで狙えます。';
    if(!this.ready)return this.source==='remote'?'PC側で静止して補正してください。':'そのまま約1秒、機器を動かさずにお待ちください。';
    return this.label+'　・　使用中';
  }
  update(){
    this.btn.setAttribute('aria-pressed',String(this.on));
    $('gyro-state').textContent=this.on?'ON':this.pending?'…':'OFF';
    $('gyro-tip').hidden=!this.notice&&!this.pending&&(!this.on||!!this.ready);
    $('gyro-tip').textContent=this.status;
    $('gyro-center').hidden=!this.on;
    if($('gyro-status')){
      $('gyro-status').textContent=this.status;
      $('gyro-status').classList.toggle('warning',!!this.notice);
      $('gyro-off').disabled=!(this.on||this.pending);
      $('gyro-calibrate').disabled=!this.on||this.source==='remote';
      $('gyro-second').hidden=!this.hid?.canPair;
      $('gyro-transmit').hidden=this.source!=='switch';
      $('gyro-transmit').disabled=!this.ready;
      $('gyro-tablet').setAttribute('aria-pressed',String(this.source==='tablet'));
      $('gyro-switch').setAttribute('aria-pressed',String(this.source==='switch'));
      $('gyro-tablet').disabled=!motionAvailable()||this.pending;
      $('gyro-switch').disabled=!hidAvailable()||this.pending;
      $('gyro-device-axes').hidden=this.source!=='tablet';
      $('gyro-incoming').hidden=this.source==='remote';
    }
  }
  help(msg){
    this.notice=msg;this.update();
    clearTimeout(this.statusTimer);
    if(msg)this.statusTimer=setTimeout(()=>{this.notice='';this.update();},6000);
  }
  clearAim(){
    this.filter.clear();
    this.turn=null;this.dx=this.dy=0;
  }
  reset(){
    this.clearAim();
    this.raw=null;
  }
  push(s,now){
    if(document.hidden)return;
    const was=this.ready;
    if(!this.filter.push(s,now))return;
    this.lastSeen=now;
    if(this.ready!==was)this.update();
  }
  off(msg=''){
    this.session++;
    this.pending=false;
    window.removeEventListener('devicemotion',this.receiveDevice);
    clearInterval(this.guard);
    this.link?.close();this.link=null;
    void this.hid?.close();this.hid=null;
    this.source='off';this.reset();this.filter.calibrate();
    if($('link-state'))this.settings();
    this.help(msg);
  }
  async enable(type){
    if(this.pending)return;
    this.off();
    const version=this.session;
    this.pending=true;this.update();
    try{
      if(type==='tablet'){
        if(!motionAvailable())throw Error('端末ジャイロにはHTTPSで開いた対応端末が必要です。右の設定からPC中継も選べます。');
        // Call the permission API directly from the button's trusted gesture.
        if(typeof DeviceMotionEvent.requestPermission==='function'){
          const result=await DeviceMotionEvent.requestPermission();
          if(version!==this.session)return;
          if(result!=='granted')throw new DOMException('permission denied','NotAllowedError');
        }
        window.addEventListener('devicemotion',this.receiveDevice,{passive:true});
      }else{
        if(!hidAvailable())throw Error('Switch接続にはPCのChromeかEdgeを使ってください。');
        const hid=new SwitchInput((s,t)=>{if(this.hid===hid)this.push(s,t);},
          msg=>{if(this.hid===hid)this.off(msg);});
        this.hid=hid;
        if(!await hid.choose()){
          if(version===this.session)this.off();
          return;
        }
      }
      if(version!==this.session)return;
      this.source=type;this.pending=false;this.lastSeen=performance.now();
      this.guard=setInterval(()=>{
        if(document.hidden){this.lastSeen=performance.now();return;}
        if(performance.now()-this.lastSeen>3500)this.off('ジャイロ信号がありません。端末の許可またはコントローラー接続を確認してください。');
      },650);
      this.update();
    }catch(e){if(version===this.session)this.off(readable(e));}
  }
  async second(){
    const hid=this.hid;
    if(!hid?.canPair||this.pending)return;
    this.pending=true;this.update();
    try{if(await hid.choose()&&this.hid===hid)this.filter.calibrate();}
    catch(e){if(this.hid===hid)this.help(readable(e));}
    finally{if(this.hid===hid){this.pending=false;this.update();}}
  }
  poll(now,playing){
    const remote=this.source==='remote';
    const state=remote?(now-this.receivedAt<190?this.raw:null):this.hid?.controls(now);
    const angles=remote?[this.dx,this.dy]:this.filter.drain(now);
    this.dx=this.dy=0;
    if(this.sending){this.link.send(state,angles,this.ready);return null;}
    if(!playing||!this.ready||document.hidden)this.turn=[0,0];
    else this.turn=angles;
    if($('gyro-preview')){
      this.testX=clamp((this.testX||0)+angles[0]*190*this.gain*(this.flipX?-1:1),-83,83)*.962;
      this.testY=clamp((this.testY||0)-angles[1]*150*this.gain*(this.flipY?-1:1),-25,25)*.962;
      $('gyro-preview').style.transform='translate('+this.testX+'px,'+this.testY+'px)';
    }
    // Keep button edges current through pause and recenter. A held Y or +
    // must be released before it can trigger another action.
    const pad=this.reader.sample(state&&!document.hidden?[gamepadOf(state)]:[]);
    return playing?pad:null;
  }
  aim(control){
    if(this.on&&this.ready&&control.active&&this.turn){
      applyMotion(control,this.turn,this.gain,this.flipX,this.flipY);
    }
    this.turn=null;
  }
  settings(prefill=''){
    const switchOnly=hidAvailable()&&!preferTablet();
    this.show('gyro',icon('gyro')+' ジャイロ設定',
      '<p id="gyro-status" role="status"></p>'+
      '<div class="gyro-layout"><section class="gyro-left"><h3>入力機器</h3>'+
      '<div class="gyro-choice"><button id="gyro-tablet">'+icon('tablet')+'端末本体</button>'+
      '<button id="gyro-switch">'+icon('pad')+'Switch</button><button id="gyro-off">OFF</button></div>'+
      '<p class="privacy">'+(switchOnly?'ProコントローラーまたはJoy-ConをPCにつないでから「Switch」を押してください。':
      'iPadは「端末本体」で照準を操作。Switchのジャイロを使うときはPCで「Switch」を選んで中継します。')+'</p>'+
      '<button id="gyro-second" class="pill" hidden>もう片方のJoy-Conを接続</button>'+
      '<button id="gyro-transmit" class="pill" hidden>'+icon('qr')+'iPadに操作を送る</button>'+
      '<div id="gyro-incoming"><h3>PCから受け取る</h3>'+
      '<div class="gyro-pair enter"><input id="motion-code" aria-label="PCの接続コード" placeholder="14文字の接続コード" maxlength="17" autocapitalize="characters" autocomplete="off" spellcheck="false">'+
      '<button class="pill" id="gyro-connect">接続</button></div></div></section>'+
      '<section class="gyro-right"><h3>照準テスト</h3><div class="gyro-preview">'+
      '<span id="gyro-preview">'+icon('aim')+'</span></div>'+
      '<div class="sensitivity"><label for="gyro-speed">感度</label><input type="range" id="gyro-speed" min="3" max="40" value="'+Math.round(this.gain*10)+'">'+
      '<output id="gyro-read">'+this.gain.toFixed(1)+'×</output></div>'+
      '<div class="gyro-choice gyro-flips"><button id="flip-x">左右反転</button><button id="flip-y">上下反転</button>'+
      '<button id="gyro-device-axes" hidden>軸切替</button></div>'+
      '<button id="gyro-calibrate" class="pill">静止して再補正</button>'+
      '<p class="privacy">試合中は Y ボタン、R キー、画面の照準リセットで正面に戻せます。</p></section></div>'+
      '<button class="chunky yellow" id="gyro-done">ロビーに戻る</button>');
    $('gyro-tablet').onclick=()=>this.enable('tablet');
    $('gyro-switch').onclick=()=>this.enable('switch');
    $('gyro-second').onclick=()=>this.second();
    $('gyro-transmit').onclick=()=>this.transmit();
    $('gyro-off').onclick=()=>this.off();
    $('gyro-done').onclick=()=>this.closeMenu();
    $('motion-code').value=validMotionCode(prefill)?prefill:'';
    $('gyro-connect').onclick=()=>this.receive(cleanMotionCode($('motion-code').value));
    $('gyro-speed').oninput=e=>{
      this.gain=Number(e.target.value)/10;this.save('gyro-gain',this.gain);
      $('gyro-read').textContent=this.gain.toFixed(1)+'×';
    };
    for(const [id,key,pref] of [['flip-x','flipX','gyro-x'],['flip-y','flipY','gyro-y'],['gyro-device-axes','alternate','gyro-axis']]){
      $(id).setAttribute('aria-pressed',String(this[key]));
      $(id).onclick=()=>{
        this[key]=!this[key];this.save(pref,Number(this[key]));
        $(id).setAttribute('aria-pressed',String(this[key]));
        if(key==='alternate'){this.filter.calibrate();this.update();}
      };
    }
    $('gyro-calibrate').onclick=()=>{this.filter.calibrate();this.reset();this.update();};
    this.update();
    if(prefill)$('gyro-connect').focus({preventScroll:true});
  }
  closeMenu(){
    if(this.sending)this.endRelay();
    else{this.reset();this.hide();}
  }
  async receive(code){
    if(!validMotionCode(code)){
      this.help('PCに表示された14文字のコードを入力してください。');
      return;
    }
    this.off();
    this.pending=true;this.inReady=false;
    const link=this.link=new MotionLink(error=>{
      if(this.link!==link)return;
      if(error){this.off(error);return;}
      if(link.connected){
        this.source='remote';this.pending=false;
        this.update();
      }
    },(raw,x,y,ready,now)=>{
      if(this.link!==link||document.hidden)return;
      this.receivedAt=now;this.raw=raw;
      this.dx=clamp(this.dx+x,-.38,.38);
      this.dy=clamp(this.dy+y,-.35,.35);
      if(ready!==this.inReady){this.inReady=ready;this.update();}
    });
    this.update();
    try{await link.open(code);}
    catch(e){if(this.link===link)this.off(readable(e));}
  }
  async transmit(){
    if(this.source!=='switch'||!this.ready||this.link)return;
    this.show('transmit',icon('qr')+' iPadに操作を送る',
      '<div class="transmission"><canvas id="motion-qr" aria-label="iPad接続用のQRコード" hidden></canvas>'+
      '<div><p id="link-state" role="status">コードを準備中…</p><strong id="link-code"></strong>'+
      '<p id="link-details">iPadのカメラで読み取り「接続」を押すか、ジャイロ設定でコードを入力してください。</p>'+
      '<p class="privacy">接続中はこの画面を開いてください。コントローラーの入力だけを送ります。接続コードは人に見せないでください。</p></div></div>'+
      '<button id="end-link" class="chunky yellow">中継を終了</button>');
    $('end-link').onclick=()=>this.endRelay();
    const link=this.link=new MotionLink(async error=>{
      if(this.link!==link||!$('link-state'))return;
      if(error){this.endRelay(error);return;}
      if(link.connected){
        $('link-code').hidden=$('motion-qr').hidden=true;
        $('link-state').textContent='接続しました';
        $('link-details').textContent='iPadでゲームを始めてください。タブを切り替えると中継を終了します。';
      }else if(link.listening){
        $('link-state').textContent='iPadから接続できます';
        $('link-code').textContent=link.code.slice(0,7)+'-'+link.code.slice(7);
        try{
          const {drawInvite}=await import('./invite.js');
          if(this.link!==link||link.connected||!$('motion-qr'))return;
          drawInvite($('motion-qr'),pairingURL(link.code));
          $('motion-qr').hidden=false;
        }catch{/* The manual code works without the QR renderer. */}
      }
    });
    try{await link.open();}
    catch(e){if(this.link===link)this.endRelay(readable(e));}
  }
  endRelay(reason=''){
    this.link?.close();this.link=null;
    this.reset();
    if($('link-state'))this.settings();
    this.help(reason);
  }
}

export function takeMotionCode(){
  const code=cleanMotionCode(new URLSearchParams(location.hash.slice(1)).get('motion'));
  if(!validMotionCode(code))return '';
  history.replaceState(null,'',location.pathname+location.search);
  return code;
}
