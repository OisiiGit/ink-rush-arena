// The first three IDs are the original free-pick courts. They remain valid
// in existing results and friend rooms. Each rule also owns a distinct venue.
const rows=[
  ['ソーダピア','PIER',0,'#ce692d','橋の上と下から中央を攻めよう。'],
  ['夕凪マリーナ','PORT',1,'#1c8290','左右から上がり、並ぶ橋を跳び移ろう。'],
  ['星降るラグーン','BAY',2,'#4f64b6','星で空中デッキへ。潜ると通過できるよ。'],
  ['シトラス市場','CITRUS',0,'#dd6d18','２本の大通りを塗り、中央の連絡橋で合流。'],
  ['赤レンガ倉庫','BRICK',1,'#b54327','段違いの通路から倉庫の裏を狙おう。'],
  ['潮風レーダー基地','RADAR',2,'#2d8fa1','対岸と撃ち合うか、低い通路から背後へ。'],
  ['クラウン庭園','ROYAL',1,'#a54975','４本の坂が集まる中央の高台を取ろう。'],
  ['ネオン環状線','ORBIT',2,'#7e51d2','環状の高架を回り、相手の背後に出よう。'],
  ['トリコロール埠頭','TRIAD',0,'#216fbd','両岸のＡ・Ｃと、橋の上のＢを押さえよう。'],
  ['彗星プラネタリウム','COMET',2,'#455fec','星型のジャンプ台から十字の空中回廊へ。'],
  ['ボンベ工場','BOOM',1,'#c85022','交互に並ぶ壁を越えてボムを投げ込もう。'],
  ['ターボサーキット','TURBO',0,'#d34544','Ｓ字のコースと内側の近道を使い分けよう。'],
  ['パレットパーク','PALETTE',0,'#159774','４つの高台を順番に塗るか、中央広場を狙おう。'],
  ['月影灯台','LUNAR',2,'#407dbe','４つの見張り台から対角線上の敵を狙おう。'],
  ['サンセット金庫街','VAULT',1,'#bf7919','金庫の間を抜け、狙われている相手を追おう。']
];
export const ARENAS=rows.map(([name,code,light,accent,hint],id)=>({id,name,code,light,accent,hint,mode:id-3}));
export const COURTS=ARENAS.map(r=>r.name);
export const stageId=value=>Number.isInteger(value)&&ARENAS[value]?value:0;
export const homeStage=mode=>Number.isInteger(mode)&&mode>=0&&mode<rows.length-3?mode+3:3;
export const venue=id=>ARENAS[stageId(id)];

// Continuous shoulders leave the feet of ramps and both spawn bays flat.
// Each route is invariant under a half turn, including the staggered ones.
const rise=(edge,height)=>Math.min(height,Math.max(0,edge)*.62);
export function districtFloor(id,x,z){
  const a=Math.abs(x),b=Math.abs(z);
  switch(id){
    case 3:return rise(Math.min(a-8.1,13-b),1.68);
    case 4:return rise(Math.min(a-6,2.75-b),1.12);
    case 5:return rise(Math.min(4.1-a,3.8-b),.98);
    case 6:return rise(Math.min(a-4.4,b-4.4,13-b),1.57);
    case 7:return rise(Math.min(4-a,6-b),1.06);
    case 8:return rise(Math.min(a-3.75,9.5-b),2.13);
    case 9:return rise(Math.min(a-9.6,b-4,15.5-b),1.76);
    case 10:return rise(Math.min(a-7.25,12-b),1.51);
    case 11:return rise(Math.min(a-8,4-b),1.58);
    case 12:return rise(Math.min(4-a,6-b),1.12);
    case 13:return rise(Math.min(3.8-a,4.5-b),1.18);
    case 14:return rise(Math.min(a-8.6,12-b),1.36);
    default:return 0;
  }
}

// Deck rectangles meet exactly along 25 cm paint-grid edges. No two upper
// rectangles share a cell. The subways below horizontal spans stay playable.
export function district(id,deck,pair,springs){
  const both=fn=>{fn(1);fn(-1);};
  const north=(x,z,w,run,h,s)=>deck(x,z+s*run/2,w,run,h/2,0,-s*h/run);
  const east=(x,z,d,run,h,s)=>deck(x+s*run/2,z,run,d,h/2,-s*h/run,0);
  const post=(x,z,h)=>pair(x,z,.98,.98,h-.46,'pylon');
  const crate=(x,z,w,d,h=1.76)=>pair(x,z,w,d,h,'cooler');
  const stand=(x,z,w=2,d=2,h=1.67)=>pair(x,z,w,d,h,'stall');
  const wall=(x,z,w,d,h=.79)=>pair(x,z,w,d,h,'rail');
  const parapet=(x,z,w,d,h=.82)=>pair(x,z,w,d,h,'rail',true);
  const trunk=(x,z,w,d,h=1.42)=>pair(x,z,w,d,h,'cooler',true);
  const jump=(x,z,toX,toZ)=>springs.push({x,z,toX,toZ});
  switch(id){
    case 3: // Market: paired promenades joined by a single crossover.
      both(s=>{
        deck(s*6,0,4,14,3.8);
        for(const d of [-1,1])north(6*s,7*d,4,7,3.8,d);
      });
      deck(0,0,8,4,3.8);
      post(6.9,5.55,3.8);post(-6.9,5.55,3.8);
      crate(1.92,11.8,2.1,1.6);stand(-2.43,6.5,1.8,1.88);
      stand(11.96,4.05,2.1,1.96);wall(-12.26,1.02,2.5,.93);
      wall(1.86,1.4,1.34,1.78);wall(-10.12,14.32,1.22,2.63);
      trunk(-7.05,3.55,1.24,1.74);parapet(4.99,4.66,1.29,1.73);
      parapet(2.2,-.97,1.66,1.04);break;

    case 4: // Offset warehouse catwalk with a short transverse link.
      both(s=>{
        deck(0,5*s,12,4,4.12);
        east(-6*s,5*s,4,7,4.12,-s);
        jump(8.7*s,5*s,4.7*s,4.67*s);
      });
      deck(0,0,4,6,4.12);
      post(4.82,5.87,4.12);post(-4.81,4.1,4.12);
      crate(0,12.83,2.25,2.1,2.39);crate(4.43,10.32,2.33,1.65);
      stand(-6.32,11.44,2.05,3.21);wall(10.97,11.17,3.62,1.11);
      crate(-2.25,1.31,3.3,1.48,2.1);stand(12.74,0,2.54,1.74);
      wall(5.24,3.49,1.87,.88);trunk(2.92,4.16,1.55,1.65);
      parapet(-2.63,6.05,2.05,1.03);break;

    case 5: // Opposing sniper galleries above a screened ground crossing.
      both(s=>{
        deck(-2*s,9*s,14,6,4.5);
        east(5*s,9*s,6,8,4.5,s);
        jump(-6.25*s,14.88*s,-6*s,10.5*s);
      });
      post(3.73,10.76,4.5);post(-7.67,7.3,4.5);
      wall(-.88,14.6,3.1,1.08,1.07);crate(6.35,14.7,2.06,1.38,1.97);
      crate(-11.45,8.01,2.3,3.75,2.4);stand(-5.55,3.55,2.37,1.36);
      crate(7.08,.28,1.39,4.73,2.36);wall(11.94,3.01,2.91,.92);
      wall(1.8,.27,1.15,2.74,.98);
      parapet(-6.32,6.81,3.08,1.05,.68);parapet(2.17,6.86,2.73,1.09,.68);
      trunk(-2.12,8.93,1.96,1.64,1.76);break;

    case 6: // Four independent royal stairways and a defendable crown.
      deck(0,0,9,9,4.08);
      both(s=>{north(0,4.5*s,5,8.5,4.08,s);east(4.5*s,0,5,8.5,4.08,s);});
      post(3.54,3.54,4.08);post(-3.54,3.54,4.08);
      crate(-5.18,14.75,2.65,1.53);wall(5.19,14.59,3.03,1.25);
      stand(-8.76,9.5,2.38,2.23);stand(11.32,9.51,2.31,2.2);
      wall(8.31,9.16,1.28,2.15);wall(-10.57,7.71,2.65,.91);
      parapet(3.42,3.47,1.38,1.21,.99);parapet(-3.42,3.47,1.38,1.21,.99);
      break;

    case 7: // Continuous elevated ring, two ramp entries and two shortcuts.
      both(s=>{
        deck(0,8*s,16,4,3.68);
        deck(6*s,0,4,12,3.68);
        north(4.5*s,10*s,5,6.5,3.68,s);
        jump(-11.35*s,3.88*s,-6.5*s,3.6*s);
      });
      post(6.58,8.58,3.68);post(-6.58,8.58,3.68);
      crate(-4.52,13.5,2.55,1.43,2.05);stand(10.56,12.79,2.25,2.33);
      wall(-1.48,8.05,3.09,1.11);wall(12.16,6.65,1.04,1.55);
      crate(6.15,1.66,1.39,2.31);crate(1.41,1.52,1.61,1.37,1.81);
      parapet(-3.05,8.98,2.43,1.12);trunk(6.92,3.08,1.3,1.8,1.39);
      parapet(3.69,7.07,1.82,1.17);break;

    case 8: // A and C sit on broad banks. The B platform is a separate layer.
      deck(0,0,7,7,3.81);
      both(s=>north(0,3.5*s,5,8.5,3.81,s));
      post(2.7,2.69,3.81);post(-2.7,2.69,3.81);
      wall(0,14.5,2.76,1.18);crate(6.79,11.59,2.25,1.76);
      stand(-8.91,12.41,2.47,2.23);wall(-10.25,4.52,2.92,1.27);
      crate(9.32,4.28,2.11,1.52);wall(13.38,1.1,1.02,2.61);
      wall(7.83,-4.15,.91,1.11);parapet(2.83,2.85,.95,.95);
      break;

    case 9: // Observatory. Six launch pads reach both arms of the skywalk.
      deck(0,0,23,5,5.15);
      both(s=>{
        deck(0,5*s,7,5,5.15);
        for(const x of [-1.54,1.54])jump(x,s*11.12,x,s*5.44);
        for(const x of [-8.82,8.82])jump(x,6.07*s,x,.63*s);
      });
      post(-2.68,6.24,5.15);post(2.68,6.24,5.15);
      post(6.2,1.44,5.15);post(-6.2,1.44,5.15);
      stand(-5.17,14.38,2.68,1.73);crate(5.28,13.95,2.19,1.86);
      wall(13.04,1.03,1.12,2.44);stand(-13.38,10.84,1.74,2.1);
      crate(-5.27,4.83,1.81,1.31);wall(4.85,9.25,1.35,2.92);
      trunk(4.66,1.05,1.4,1.71);parapet(1.47,3.97,1.73,1.32);
      break;

    case 10: // Boiler banks alternate with exposed throwing alleys.
      both(s=>{
        deck(-5*s,3*s,4,10,4.24);
        north(-5*s,8*s,4,7,4.24,s);
        deck(-5*s,-3.5*s,4,3,4.24);
        jump(-5*s,-8.32*s,-5*s,-3.34*s);
      });
      post(-5.96,6.85,4.24);post(-4.13,-4,4.24);
      crate(3.27,14.05,3.26,1.68);stand(-10.85,6.65,2.12,2.21);
      wall(11.9,2.77,1.34,3.48);crate(2.47,6.99,1.1,3.1);
      crate(-1.19,3.51,2.54,1.44,2.26);wall(5.03,.92,2.15,1.1);
      wall(1.55,.19,1.05,1.59);stand(-9.89,13.95,2.08,1.91);
      parapet(-6.01,3.22,1.04,1.82);trunk(-4.18,.91,1.04,1.34,1.31);
      break;

    case 11: // S bends, underpasses and a fast inside line to change guns.
      deck(0,0,12,4,3.51);
      both(s=>{
        deck(-4*s,4*s,4,4,3.51);
        deck(0,8*s,12,4,3.51);
        north(4*s,10*s,4,6,3.51,s);
      });
      post(-5.12,7.26,3.51);post(-4.88,1.03,3.51);
      crate(-3.88,13.93,2.95,1.48);stand(9.04,12.48,2.51,2.08);
      wall(-11.39,5.41,1.97,1.09);crate(4.78,4.51,1.81,1.74);
      stand(1.93,.13,1.46,1.87);wall(-7.66,9.03,1.13,2.73);
      parapet(-.64,8.88,2.32,1.28);trunk(2.79,1.07,1.93,1.21,1.12);
      break;

    case 12: // Four independent canvases, separated by a low paint plaza.
      both(s=>{for(const x of [-6.5,6.5]){
        deck(x,6*s,7,6,3.36);
        north(x,9*s,5,6,3.36,s);
      }});
      post(8.78,4.38,3.36);post(-8.78,4.38,3.36);
      post(4.25,7.86,3.36);post(-4.25,7.86,3.36);
      crate(-1.67,12.14,2.09,1.35);wall(1.79,8.23,1.67,2.27);
      stand(12.19,4.14,2.05,1.82);crate(-11.78,12.6,2.1,1.52);
      wall(1.61,.72,1.05,2.17);wall(7.14,1.2,1.61,.99);
      trunk(8.59,5.42,1.55,1.45);parapet(-4.45,4.11,1.37,1.17);
      break;

    case 13: // Watchtowers. Crossfire through two diagonals, sanctuary below.
      both(s=>{for(const t of [-1,1]){
        deck(5.5*t,8*s,5,6,4.36);
        east(8*t,8*s,4,6,4.36,t);
        jump(5.5*t,14.41*s,5.5*t,9*s);
      }});
      post(-4.11,9.67,4.36);post(4.11,9.67,4.36);
      post(-6.95,6.38,4.36);post(6.95,6.38,4.36);
      wall(0,13.1,3,1.26,1.1);crate(-10.99,13.51,2.15,1.76);
      stand(11.87,3.54,2.28,1.7);crate(4.68,1.16,1.4,2.29,1.86);
      crate(-1.55,7.1,1.39,3.43,2.24);wall(1.37,.48,1.06,1.71);
      parapet(4.62,5.77,2.39,1.05,.69);parapet(-6.46,5.77,2.11,1.05,.69);
      break;

    case 14: // Symmetric L-shaped vault balconies overlooking the chase.
      both(s=>{
        deck(-6*s,0,5,12,4.21);
        deck(-2.5*s,8*s,12,4,4.21);
        north(-6*s,10*s,4,6.5,4.21,s);
        jump(-6*s,-9.34*s,-6*s,-4*s);
      });
      post(-6.84,4.69,4.21);post(-6.84,-4.69,4.21);post(2.21,8.83,4.21);
      crate(4.84,13.22,3.06,2.11);wall(-1.36,14.53,2.9,1.24);
      stand(-12.1,5.22,2.31,2.79);wall(12.31,.21,1.12,3.43);
      crate(-1.93,3.1,1.67,3.6,2.3);wall(1.62,.27,1.24,2.12);
      trunk(-6.81,2.56,1.71,2.14);parapet(-.93,7.31,2.57,1.04);
      break;
  }
}
