import qrcode from '../vendor/qr.js';

// Render the exact invite locally. No QR service receives the private room code.
export function drawInvite(canvas,url) {
  const qr=qrcode(0,'M');
  qr.addData(url);
  qr.make();
  const count=qr.getModuleCount(), size=count+8;
  const step=Math.max(4,Math.ceil(465/size));
  canvas.width=canvas.height=step*size;
  const context=canvas.getContext('2d');
  context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
  context.fillStyle='#102d49';
  for(let y=0;y<count;y++)for(let x=0;x<count;x++)if(qr.isDark(y,x)){
    context.fillRect((x+4)*step,(y+4)*step,step,step);
  }
}
