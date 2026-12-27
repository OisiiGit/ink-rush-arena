import { district,districtFloor,stageId,venue } from './venues.js';
export { COURTS } from './venues.js';

// World coordinates are metres. The two starts face each other along the z axis.
export const WIDTH = 30;
export const LENGTH = 42;
export const CELL = 0.25;
export const COLS = WIDTH / CELL;
export const ROWS = LENGTH / CELL;
export const RADIUS = 0.43;
export const ROUND_TIME = 90;
export const PALETTE = ['#12d6c4', '#ff5277'];
export const NAMES = ['ミント', 'ピーチ'];
export let light=0;
export let stage = 0;
export const springs=[];
export const SPRING_RADIUS=1.02;
export const clamp = (value, low, high) => Math.max(low, Math.min(value, high));
export const lerp = (a, b, weight) => a + (b - a) * weight;
export function angleDiff(a, b) {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}

export const CELLS=COLS*ROWS;
export const BODY_HEIGHT=1.58;
export const SLAB=.46;
export const covers=[];
export const decks=[];

// The apron remains a continuous height field. Bridges are separate slabs:
// two players can occupy the same XZ at different heights.
export function elevation(x,z) {
  if(stage>=3)return districtFloor(stage,x,z);
  const ax=Math.abs(x),az=Math.abs(z);
  if(stage===2){
    const outer=clamp(Math.min((ax-7.5)/4,(13-az)/5.5),0,1)*3.30;
    const sill=clamp(Math.min((ax-2.75)/2.5,(az-1.75)/3,(10.25-az)/3),0,1)*1.17;
    return Math.max(outer,sill);
  }
  if(stage===1) {
    const wharf=clamp(Math.min((ax-3.25)/3.75,(az-7.25)/3.5,(17.75-az)/4.5),0,1)*2.42;
    const podium=clamp(Math.min((3.75-ax)/2.75,(1.75-az)/1.50),0,1)*1.08;
    return Math.max(wharf,podium);
  }
  const ledge=clamp(Math.min((ax-7.25)/4.25,(13-az)/5.25),0,1)*2.9;
  const hump=clamp(Math.min((5-ax)/2.25,(5.75-az)/2.5),0,1)*1.12;
  return Math.max(ledge,hump);
}

// A ramp is a solid wedge. A horizontal span has open space below.
// All edges line up with the 25 cm paint lattice.
function deck(x,z,w,d,y,dx=0,dz=0) {
  decks.push({x,z,w,d,y,dx,dz,ramp:Boolean(dx||dz)});
}
export function deckAt(x,z) {
  for(const d of decks)if(Math.abs(x-d.x)<=d.w*.5&&Math.abs(z-d.z)<=d.d*.5)return d;
}
export function deckHeight(d,x,z) {
  return d.y+(x-d.x)*d.dx+(z-d.z)*d.dz;
}
export function upperAt(x,z,y) {
  const d=deckAt(x,z);
  return !!d&&y>=deckHeight(d,x,z)-.135;
}
export function road(x,z,y=Infinity) {
  const d=deckAt(x,z);
  if(d) {
    const h=deckHeight(d,x,z);
    if(h<=y+.135)return h;
  }
  return elevation(x,z);
}
function pair(x,z,w,d,h,kind,upper=false) {
  for(const sign of [1,-1]) {
    const y=upper?road(x*sign,z*sign):elevation(x,z);
    covers.push({x:x*sign,z:z*sign,w,d,h,y,kind,upper});
  }
}

// One arena is active per page. Select it before constructing a match or its renderer.
export function setStage(value) {
  stage=stageId(value);
  light=venue(stage).light;
  covers.length=springs.length=decks.length=0;
  if(stage>=3){
    district(stage,deck,pair,springs);
  }else if(stage===2){
    // Lantern rig. The launch pads can reach both wings or the narrow spine.
    for(const side of [1,-1]) {
      deck(0,side*5.875,16.5,5.75,5.15);
      for(const x of [-1.54,1.54])springs.push({x,z:side*12.45});
      springs.push({x:side*5.35,z:0});
    }
    deck(0,0,6.5,6,5.15);
    pair(-5.3,14.65,2.76,1.6,1.82,'cooler');
    pair(5.5,12.55,2.04,2.06,1.7,'stall');
    pair(1.84,5.75,1.2,1.45,4.69,'pylon');
    pair(-1.84,5.75,1.2,1.45,4.69,'pylon');
    pair(-12.94,5.15,2.06,2.4,1.8,'cooler');
    pair(13.12,1.1,1.29,2.6,.81,'rail');
    pair(1.54,.94,1.30,1.30,1.04,'rail');
    pair(4.7,5.46,2.18,1.42,1.43,'cooler',true);
    pair(-6.84,3.88,1.94,1.02,.77,'rail',true);
    pair(2.06,1.09,1.18,1.91,.73,'rail',true);
  }else if(stage===1){
    // Twin cross-quay bridges. A running jump clears the 3.5 m centre gap.
    for(const side of [1,-1]){
      const z=side*4.25;
      deck(0,z,12,5,4.05);
      for(const x of [1,-1])deck(x*9,z,6,5,2.025,-x*4.05/6);
    }
    pair(0,14.45,1.68,1.45,1.68,'cooler');
    pair(-2.73,10.26,.91,1.97,1.04,'rail');
    pair(-9.86,12.17,2.56,1.39,1.45,'stall');
    pair(11.42,11.9,2.09,1.08,.78,'rail');
    pair(4.9,5.43,1.17,1.29,3.59,'pylon');
    pair(-4.9,5.43,1.17,1.29,3.59,'pylon');
    pair(4.72,.04,1.51,1.38,1.74,'stall');
    pair(1.73,5.53,2.02,1.20,1.29,'cooler',true);
    pair(-3.95,3.82,1.29,2.57,.78,'rail',true);
  }else{
    // Straight up the viaduct from spawn or flank through the lower bowl.
    deck(0,0,5.5,12,4.60);
    for(const side of [-1,1])deck(0,10.5*side,5.5,9,2.3,0,-side*4.60/9);
    pair(-5.32,14.35,3.2,2.15,1.8,'cooler');
    pair(5.8,15.1,3.1,1.3,.82,'rail');
    pair(4.75,10.67,2.19,1.4,1.54,'stall');
    pair(-5.1,7.44,2.25,1.13,.79,'rail');
    pair(12.85,5.3,1.96,2.07,1.69,'stall');
    pair(-6.35,2.2,1.17,2.01,1.44,'cooler');
    pair(12.75,.5,1.64,2.05,.78,'rail');
    pair(1.93,2.52,1.04,1.22,3.02,'pylon');
    pair(1.91,.96,1.26,1.4,.89,'rail',true);
    pair(1.64,4.38,1.46,1.37,1.39,'cooler',true);
  }
}
setStage(0);

export function inside(box,x,z,margin=0) {
  return Math.abs(x-box.x)<box.w/2+margin&&Math.abs(z-box.z)<box.d/2+margin;
}

export function surface(x,z,upTo=Infinity) {
  const d=deckAt(x,z);
  let floor=elevation(x,z);
  if(d){
    const top=deckHeight(d,x,z);
    if(top<=upTo)floor=top;
  }
  for(const box of covers) {
    const top=box.y+box.h;
    if(top<=upTo&&inside(box,x,z))floor=Math.max(floor,top);
  }
  return floor;
}

// Used by bullets and line of sight. A height-only query would block all
// fire below a bridge and let shots through the lower face of its deck.
export function solidAt(x,y,z,margin=0) {
  if(y<=elevation(x,z)+margin)return true;
  const d=deckAt(x,z);
  if(d){
    const top=deckHeight(d,x,z);
    if(y<=top+margin&&(d.ramp||y>=top-SLAB-margin))return true;
  }
  for(const b of covers){
    if(y>=b.y-margin&&y<=b.y+b.h+margin&&inside(b,x,z,margin))return true;
  }
  return false;
}

export function cellIndex(x, z) {
  const col = Math.floor((x + WIDTH / 2) / CELL);
  const row = Math.floor((z + LENGTH / 2) / CELL);
  return col >= 0 && row >= 0 && col < COLS && row < ROWS ? row * COLS + col : -1;
}

export function spawnFor(id,size=2) {
  // Fan out to the two outer lanes, keeping the first pair lined up with the pads.
  const side=id<size?1:-1;
  const lane=id%size;
  const x=[-1.54,1.54,-4.33,4.33,-7.32,7.32][lane];
  return {x:x*side,z:(lane<2?17.75:lane<4?18.18:18.52)*side,yaw:side===1?0:Math.PI};
}

function canEnter(x,z,y) {
  const d=deckAt(x,z);
  if(!d)return true;
  const h=deckHeight(d,x,z);
  return y>=h-.135||(!d.ramp&&y+BODY_HEIGHT<=h-SLAB+.001);
}

export function resolveMovement(actor,dx,dz) {
  let x=clamp(actor.x+dx,-WIDTH/2+RADIUS,WIDTH/2-RADIUS);
  let z=clamp(actor.z+dz,-LENGTH/2+RADIUS,LENGTH/2-RADIUS);
  // Resolve the two axes separately so a diagonal input slides along a wall.
  if(!canEnter(x,actor.z,actor.y))x=actor.x;
  if(!canEnter(x,z,actor.y))z=actor.z;
  for(const box of covers) {
    if(actor.y>=box.y+box.h-.048||actor.y+BODY_HEIGHT<=box.y)continue;
    const gapX=box.w/2+RADIUS-Math.abs(x-box.x);
    const gapZ=box.d/2+RADIUS-Math.abs(z-box.z);
    if(gapX<=0||gapZ<=0)continue;
    if(gapX<gapZ)x+=Math.sign(x-box.x||1)*gapX;
    else z+=Math.sign(z-box.z||1)*gapZ;
  }
  if(canEnter(x,z,actor.y)){actor.x=x;actor.z=z;}
}

export function occluded(x,y,z,targetX,targetY,targetZ) {
  const steps=Math.ceil(Math.hypot(targetX-x,targetY-y,targetZ-z)/.22);
  for(let i=1;i<steps;i++){
    const t=i/steps;
    if(solidAt(lerp(x,targetX,t),lerp(y,targetY,t),lerp(z,targetZ,t)))return true;
  }
  return false;
}

export function hash(a, b = 0) {
  let v = Math.imul(a + 37, 741103597) ^ Math.imul(b + 3, 1597334677);
  v = Math.imul(v ^ (v >>> 16), 2246822507);
  return ((v ^ (v >>> 13)) >>> 0) / 4294967296;
}
