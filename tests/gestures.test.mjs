import test from 'node:test';
import assert from 'node:assert/strict';
import {protectControls} from '../public/src/gestures.js';

function fixture(){
  const doc=new EventTarget();
  const el=Object.fromEntries(['game','world','loading','home','room-code','code'].map(id=>[id,new EventTarget()]));
  const selection={isCollapsed:true,anchorNode:null,removeAllRanges(){this.isCollapsed=true;}};
  doc.getElementById=id=>el[id];
  doc.getSelection=()=>selection;
  el.game.contains=node=>node===el.game;
  el.game.closest=()=>null;
  protectControls(doc);
  return {doc,el,selection};
}

const allowed=(target,type)=>target.dispatchEvent(new Event(type,{cancelable:true}));

test('presses on the play surfaces cannot select, drag or open a menu',()=>{
  const {el}=fixture();
  for(const type of ['selectstart','dragstart','contextmenu']){
    for(const key of ['game','world','home','loading'])assert.equal(allowed(el[key],type),false);
    for(const key of ['room-code','code'])assert.equal(allowed(el[key],type),true);
  }
});

test('touch holds go to pointer controls and a tap on the pause button can click',()=>{
  const {el}=fixture();
  assert.equal(allowed(el.game,'touchstart'),false);
  el.game.closest=selector=>selector==='#menu'?{}:null;
  assert.equal(allowed(el.game,'touchstart'),true);
  assert.equal(allowed(el.code,'touchstart'),true);
});

test('a late browser selection is removed only when anchored in a visible game',()=>{
  const {doc,el,selection}=fixture();
  const select=(key)=>{
    selection.anchorNode=el[key];selection.isCollapsed=false;
    doc.dispatchEvent(new Event('selectionchange'));
    return !selection.isCollapsed;
  };
  assert.equal(select('game'),false);
  assert.equal(select('room-code'),true);
  assert.equal(select('code'),true);
  el.game.hidden=true;
  assert.equal(select('game'),true);
});
