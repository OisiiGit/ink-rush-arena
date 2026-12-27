import { clamp } from './court.js';

function stick(x=0,y=0){
  const magnitude=Math.hypot(x,y);
  if(!Number.isFinite(magnitude)||magnitude<=.16)return [0,0];
  const factor=clamp((magnitude-.16)/.84,0,1)/magnitude;
  return [x*factor,y*factor];
}
const edge=(mask,previous,index)=>(mask&(1<<index))!==0&&(previous&(1<<index))===0;
const held=(pad,index)=>Boolean(pad.buttons[index]?.pressed||pad.buttons[index]?.value>.27);

export class StandardPad {
  constructor(){
    this.previous=0;
    this.index=-1;
  }
  sample(pads){
    let device,active=false;
    for(const pad of pads){
      if(!pad||pad.connected===false||pad.mapping!=='standard')continue;
      const live=Math.hypot(pad.axes[0],pad.axes[1])>.16||Math.hypot(pad.axes[2],pad.axes[3])>.16||
        pad.buttons.some(button=>button.pressed||button.value>.27);
      if(live||pad.index===this.index||!device)device=pad;
      if(live){active=true;break;}
    }
    if(!device){
      this.index=-1;
      this.previous=0;
      return null;
    }
    let mask=0;
    for(let i=0;i<16;i++)if(held(device,i))mask|=(1<<i);
    const prev=this.index===device.index?this.previous:0;
    this.index=device.index;this.previous=mask;
    const [right,down]=stick(device.axes[0],device.axes[1]);
    const [yaw,pitch]=stick(device.axes[2],device.axes[3]);
    const nintendo=device.index===1001||/Nintendo|Joy-Con|Switch Pro|057e/i.test(device.id||'');
    return {active,nintendo,right,forward:-down,yaw,pitch,shoot:held(device,7),dive:held(device,6),
      jump:edge(mask,prev,0),back:edge(mask,prev,1),recenter:edge(mask,prev,2),rush:edge(mask,prev,3),bomb:edge(mask,prev,5),
      menu:edge(mask,prev,9),up:edge(mask,prev,12),down:edge(mask,prev,13),
      left:edge(mask,prev,14),next:edge(mask,prev,15)};
  }
  read(){
    if(document.hidden)return null;
    try{return this.sample(navigator.getGamepads?.()||[]);}catch{return null;}
  }
}

// D-pad navigation stays inside the current view, including scrollable dialogs.
export function navigatePad(pad,modal,dialog,dismiss) {
  if(!pad?.active)return;
  if(pad.back||pad.menu) {
    if(dialog)dismiss();
    return;
  }
  if(!pad.up&&!pad.down&&!pad.left&&!pad.next&&!pad.jump)return;
  document.body.classList.add('pad-nav');
  if(dialog==='help'){
    if(pad.jump)dismiss();
    else modal.scrollBy({top:Math.max(90,modal.clientHeight*.65)*(pad.up||pad.left?-1:1),behavior:'smooth'});
    return;
  }
  const byId=id=>document.getElementById(id);
  const nodes=dialog?Array.from(modal.querySelectorAll('#panel button,#panel input,#panel select')):
    ['match','friends','solo','rules','mint','peach','custom','rank','dress','help','sound','full','gyro','gyro-more'].map(byId);
  const buttons=nodes.filter(el=>el&&!el.disabled&&!el.hidden&&el.getClientRects().length);
  if(!buttons.length)return;
  const current=buttons.indexOf(document.activeElement);
  const focus=buttons[current]||(dialog==='pause'?byId('resume'):buttons[0]);
  const horizontal=Number(pad.next)-Number(pad.left),vertical=Number(pad.down)-Number(pad.up);
  if(focus.type==='range'&&horizontal){
    if(horizontal<0)focus.stepDown();else focus.stepUp();
    focus.dispatchEvent(new Event('input',{bubbles:true}));
    return;
  }
  if(focus.tagName==='SELECT'&&(horizontal||pad.jump)){
    focus.selectedIndex=(focus.selectedIndex+(horizontal||1)+focus.length)%focus.length;
    focus.dispatchEvent(new Event('change',{bubbles:true}));
    return;
  }
  if(pad.jump){
    focus.focus({preventScroll:true});focus.click();return;
  }
  const n=current<0?0:(current+(vertical||horizontal)+buttons.length)%buttons.length;
  buttons[n].focus({preventScroll:true});
  buttons[n].scrollIntoView({block:'nearest'});
}
