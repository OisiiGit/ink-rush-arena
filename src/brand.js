const marks = {
  gyro:'<ellipse cx="12" cy="12" rx="10" ry="4.6" transform="rotate(-30 12 12)"/><ellipse cx="12" cy="12" rx="10" ry="4.6" transform="rotate(55 12 12)"/><circle cx="12" cy="12" r="1.7" fill="currentColor"/>',
  tablet:'<rect x="2" y="5" width="20" height="14" rx="2"/><path d="M18.5 11v2"/>',
  center:'<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/><circle cx="12" cy="12" r="3.4"/>',
  cross:'<path d="M4 3l5 2 10 11-3 3L5 9zM3 20l3-3m10-1 4-4m-8 8 4-4M8 14l-3-3m7-3 4-4 5-1-2 6-3 3m4 8-3-3M4 13l7 7"/>',
  scope:'<circle cx="12" cy="12" r="9"/><path d="M12 2v6m0 8v6M2 12h6m8 0h6"/><circle cx="12" cy="12" r="1"/>',
  crown:'<path d="m2 6 5 5 5-8 5 8 5-5-3 12H5Zm4 15h12"/>',
  tiles:'<path d="m12 2 5 5-5 5-5-5zM7 11l5 5-5 5-5-5zm10 0 5 5-5 5-5-5Z"/>',
  star:'<path d="m12 2 3.1 6.3 7 1-5.1 5 1.2 7-6.2-3.4-6.2 3.4 1.2-7-5.1-5 7-1Z"/>',
  swap:'<path d="M3 8h17l-5-5m6 13H4l5 5"/>',
  gem:'<path d="M2 9l5-6h10l5 6-10 12ZM2 9h20M9 9l3-6 3 6-3 12z"/>',
  trophy:'<path d="M6 4h12v5a6 6 0 0 1-12 0zm0 2H2c0 5 2 7 5 7m11-7h4c0 5-2 7-5 7M12 15v5m-5 1h10"/>',
  shirt:'<path d="m8 3-6 4 3 5 2-1v10h10V11l2 1 3-5-6-4a4 4 0 0 1-8 0Z"/>',
  mic:'<rect x="8.6" y="2" width="6.8" height="13" rx="3.4"/><path d="M5 11a7 7 0 0 0 14 0m-7 7v4m-3 0h6"/>',
  listen:'<path d="M3 14v-2a9 9 0 1 1 18 0v2"/><rect x="2" y="12" width="6" height="9" rx="3"/><rect x="16" y="12" width="6" height="9" rx="3"/>',
  globe:'<circle cx="12" cy="12" r="9.5"/><ellipse cx="12" cy="12" rx="4.2" ry="9.5"/><path d="M2.5 12h19M5.5 5.5q6.5 3 13 0M5.5 18.5q6.5-3 13 0"/>',
  qr: '<path d="M3 3h6v6H3zM15 3h6v6h-6zM3 15h6v6H3zM15 15h2v2h-2zM21 15v3m-6 3h6"/>',
  bow: '<path d="M9 10 4 6.8Q2 6 2 8.7v6.1Q2 17 4 16l5-3m6-3 5-3.2q2-.8 2 2v6.1q0 2.2-2 1.1l-5-3M10 14l-2.7 5.8m6.6-5.8 2.8 5.8"/><circle cx="12" cy="11.4" r="3"/>',
  turn: '<path d="M5.7 7.5C3.5 8.6 2 10.1 2 12c0 3.3 4.5 6 10 6s10-2.7 10-6-4.5-6-10-6H9m3-3L9 6l3 3"/>',
  adjust: '<path d="M3 7h4m5 0h9M3 17h9m5 0h4"/><circle cx="9" cy="7" r="2.5"/><circle cx="15" cy="17" r="2.5"/>',
  fizz: '<path d="M3 12h7M4 8h3M4 16h3"/><circle cx="15" cy="12" r="3.1"/><circle cx="20" cy="6" r="1"/>',
  fan: '<path d="M3 12h5m2-2 6-6m-4 8h8m-10 2 6 6"/><circle cx="5" cy="12" r="2"/>',
  jet: '<path d="M2 10h10l-4 4h14M4 15h1M19 9l1-3"/>',
  bolt: '<path d="m14 2-10 12h7l-1 8 10-12h-7z" stroke-linejoin="round"/>',
  help: '<circle cx="12" cy="12" r="9.3"/><path d="M9.2 9a2.8 2.8 0 1 1 4.7 2.1c-1.1.8-1.9 1.1-1.9 2.6m0 3h.01"/>',
  sound: '<path d="M11 4 6 9H3v6h3l5 5zM15 8a5 5 0 0 1 0 8M18 5a10 10 0 0 1 0 14"/>',
  muted: '<path d="M11 4 6 9H3v6h3l5 5zM16 9l6 6m0-6-6 6"/>',
  full: '<path d="M4 9V4h5m6 0h5v5M4 15v5h5m6 0h5v-5"/>',
  pad: '<path d="M7 6c-3 .2-4 2.8-4.7 6.3-.8 3.4-1.2 6.7 1 6.9 1.7.2 3.5-1.8 4.9-3.4h7.6c1.4 1.6 3.2 3.6 4.9 3.4 2.2-.2 1.8-3.5 1-6.9C21 8.8 20 6.2 17 6c-2.5-.2-3.2.6-5 .6S9.5 5.8 7 6Z"/><path d="M7.5 9.1v4.2m-2.1-2.1h4.2m5.3.9h.16m2.74-2.16h.16"/>',
  friends: '<circle cx="8.5" cy="8" r="3.4"/><path d="M2 19c0-3.4 2.7-5.6 6.5-5.6S15 15.6 15 19zM15 5c4.7-.2 4.9 6.4.3 6.3m2.3 2.6c2.5.7 4.3 2.3 4.4 5.1h-3.5"/>',
  pin: '<path d="M19.4 9.5C19.4 14 12 21 12 21S4.6 14 4.6 9.5a7.4 7.4 0 1 1 14.8 0Z"/><circle cx="12" cy="9.5" r="2.4"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  pause: '<path stroke-width="4" d="M8 5v14m8-14v14"/>',
  bomb: '<circle cx="10" cy="14" r="7"/><path d="m13 7 2-3 3 2-2 3m2-6 1-1m2 4 1-1M6 13l1-2"/>',
  jump: '<path d="M5 13 12 5l7 8m-7-8v13M5 21h14"/>',
  drop: '<path d="M19 14a7 7 0 1 1-14 0c0-3 4-8 7-12 3 4 7 9 7 12Zm-10 1c.3 1.3 1 2 2.4 2.4"/>',
  aim: '<circle cx="12" cy="12" r="7"/><path d="M12 1v5m11 6h-5M12 23v-5M1 12h5"/><circle cx="12" cy="12" r="1.25"/>',
  copy: '<rect x="8" y="8" width="12" height="13" rx="2"/><path d="M15 8V3H3v13h5"/>'
};
export function icon(name) {
  return '<svg aria-hidden="true" class="icon" viewBox="0 0 24 24">' + marks[name] + '</svg>';
}
export function drawIcons() {
  document.querySelectorAll('[data-icon]').forEach(el => el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon)));
}

// Hand-cut lettering follows the three diagonal stripes printed on the
// freight cases. Geometry is in a 100-unit cap height, before the shear.
const letters={
  S:[73,'M72 0H22Q1 0 1 21V36Q1 52 16 57L43 65Q47 66 47 70V74Q47 78 41 78H2V100H51Q72 100 72 80V63Q72 48 58 43L31 35Q26 34 26 30V26Q26 22 32 22H72Z'],
  O:[77,'M26 0H51Q76 0 76 25V75Q76 100 51 100H26Q1 100 1 75V25Q1 0 26 0ZM33 22Q26 22 26 30V70Q26 78 33 78H44Q51 78 51 70V30Q51 22 44 22Z'],
  D:[77,'M2 0H49Q76 0 76 26V74Q76 100 49 100H2ZM27 22V78H42Q51 78 51 69V31Q51 22 42 22Z'],
  A:[85,'M-1 100 23 0H62L86 100H59L55 82H29L25 100ZM33 62H51L42 21Z'],
  P:[75,'M2 0H51Q74 0 74 24V48Q74 70 51 70H27V100H2ZM27 22V49H42Q49 49 49 42V29Q49 22 42 22Z'],
  L:[60,'M2 0H27V77H64L58 100H2Z'],
  H:[77,'M2 0H27V38H50V0H75V100H50V60H27V100H2Z'],
  '!':[31,'M0 0H31L27 69H4ZM3 76H28V100H3Z']
};

export async function drawLogo(canvas) {
  await document.fonts.load('1000 25px Nunito');
  const g=canvas.getContext('2d');
  g.setTransform(2,0,0,2,0,0);
  g.clearRect(0,0,576,310);
  g.save();
  g.translate(90,20);
  g.transform(1,0,-.199,1,0,0);
  function line(word,y,w,h,start,end,base) {
    const paths=[...word].map(k=>[letters[k][0],new Path2D(letters[k][1])]);
    const full=paths.reduce((n,[advance])=>n+advance+5,0)-5;
    g.save();g.translate(0,y);g.scale(w/full,h/100);
    const coating=g.createLinearGradient(0,0,0,100);
    coating.addColorStop(0,start);coating.addColorStop(.63,start);coating.addColorStop(1,end);
    for(const [width,glyph] of paths){
      for(const [dy,paint] of [[5,'#061720e0'],[2.7,base],[0,coating]]){
        g.save();g.translate(0,dy);
        g.fillStyle=paint;g.fill(glyph,'evenodd');g.restore();
      }
      g.translate(width+5,0);
    }
    g.restore();
  }
  line('SODA',0,372,108,'#fffef8','#e1edef','#70949c');
  for(let i=0;i<3;i++){
    g.save();g.translate(386+32*i,0);g.transform(1,0,-.14,1,0,0);
    g.fillStyle=['#00bcb1','#1adfca','#69f9d4'][i];
    g.fillRect(13,0,23,108);g.restore();
  }
  line('SPLASH!',118,486,109,'#ffe264','#ffbd25','#b95b0f');
  g.restore();
  // Fine pinholes and the occasional scrape in the printed finish.
  let seed=483;
  const rnd=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
  g.save();
  g.globalCompositeOperation='source-atop';
  for(let i=0;i<8700;i++) {
    const a=rnd(),x=rnd()*556,y=rnd()*249;
    g.fillStyle=a>.986?'#122e3772':'#24333920';
    g.fillRect(x,y,.26+rnd()*(a>.986?4.8:1.41),.26+.96*rnd());
  }
  g.restore();
  g.save();g.translate(278,288);
  g.fillStyle=g.strokeStyle='#f9fcfc';g.lineWidth=.68;
  g.textAlign='center';g.textBaseline='middle';
  g.font='1000 23.5px Nunito,"Yu Gothic UI",system-ui,sans-serif';
  g.letterSpacing='4px';
  const jp='ソーダスプラッシュ！';
  g.strokeText(jp,2,0);g.fillText(jp,2,0);
  const side=g.measureText(jp).width/2+19;
  for(const sign of [-1,1])g.fillRect(sign*side,-1,sign*(217-side),2);
  g.restore();
}
