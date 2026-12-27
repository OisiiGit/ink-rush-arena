// Gameplay uses Pointer Events. A native long-press can also start text selection,
// drag a label or open the touch callout and cancel a held pointer.
export function protectControls(doc) {
  const game=doc.getElementById('game');
  const cancel=event=>event.preventDefault();
  for(const id of ['world','home','loading','game']){
    const surface=doc.getElementById(id);
    for(const type of ['selectstart','dragstart','contextmenu']){
      surface.addEventListener(type,cancel,true);
    }
  }

  // Menu, voice and gyro reset rely on the browser's synthetic click after a tap.
  game.addEventListener('touchstart',event=>{
    if(event.cancelable&&!event.target.closest('#menu')&&!event.target.closest('#voice-hud,#gyro-center'))event.preventDefault();
  },{passive:false,capture:true});

  // Some engines start a selection without a cancelable selectstart event.
  // Never clear selection in the room dialog or its text fields.
  doc.addEventListener('selectionchange',()=>{
    if(game.hidden)return;
    const selection=doc.getSelection();
    if(selection&&!selection.isCollapsed&&game.contains(selection.anchorNode))selection.removeAllRanges();
  });
}
