import * as T from '../vendor/three.module.js';
import { Toys } from './scenery.js';
import { WIDTH,LENGTH,PALETTE,clamp,road } from './court.js';
import { BOMB_SPLASH,landing } from './flight.js';
import { STEP } from './match.js';

function sodaBottle(team){
  const t=new Toys(),body=PALETTE[team],navy='#123959',white='#fff9d9',sun='#ffcc28';
  t.add('ball',body,0,0,0,.588,.608,.588);
  t.add('drum',navy,0,-.012,0,.582,.168,.582);
  t.add('drum',white,0,-.002,0,.598,.104,.598);
  t.add('drum',white,0,.277,0,.304,.093,.304);
  t.add('drum',navy,0,.324,0,.257,.083,.257);
  t.add('drum',sun,0,.397,0,.325,.099,.325);
  t.add('hoop',sun,0,.502,0,.166,.182,.142);
  for(const s of [-1,1]){
    t.add('drum',navy,0,0,s*.292,.258,.045,.258,Math.PI/2);
    t.add('drum',sun,0,0,s*.319,.197,.018,.197,Math.PI/2);
    t.add('round',white,0,0,s*.334,.049,.121,.013);
    t.add('round',white,0,0,s*.334,.122,.046,.013);
  }
  return t.build(true);
}

// Dashes mark the expected splash on the actual slope under the shot.
function forecast(team){
  const geometry=new T.BufferGeometry(),segments=28;
  const pos=new T.BufferAttribute(new Float32Array(segments*6*3),3);
  geometry.setAttribute('position',pos);
  const material=new T.MeshBasicMaterial({color:PALETTE[team],transparent:true,depthWrite:false,side:T.DoubleSide});
  const ring=new T.Mesh(geometry,material);
  ring.frustumCulled=false;
  ring.renderOrder=2;
  const offsets=[];
  for(let i=0;i<segments;i++){
    for(const [f,w] of [[0,0],[.68,0],[0,.16],[.68,0],[.68,.16],[0,.16]]){
      const a=(i+f)*Math.PI*2/segments;
      offsets.push([Math.cos(a)*(BOMB_SPLASH-w),Math.sin(a)*(BOMB_SPLASH-w)]);
    }
  }
  function place(target){
    const height=road(target.x,target.z,target.y);
    for(let k=0;k<offsets.length;k++){
      const x=clamp(target.x+offsets[k][0],-WIDTH/2,WIDTH/2);
      const z=clamp(target.z+offsets[k][1],-LENGTH/2,LENGTH/2);
      const h=road(x,z,height+BOMB_SPLASH*.86);
      pos.setXYZ(k,x,Math.abs(h-height)>BOMB_SPLASH*.9?height+.049:h+.049,z);
    }
    pos.needsUpdate=true;
  }
  return {ring,place};
}

export class Bombs {
  constructor(scene,size=2,individualId=-1,rapid=false){
    this.stride=rapid?2:1;
    this.items=Array.from({length:size*2*this.stride},(_,i)=>{
      const owner=Math.floor(i/this.stride);
      const team=individualId<0?Number(owner>=size):Number(owner!==individualId);
      const bottle=sodaBottle(team),guide=forecast(team);
      scene.add(bottle,guide.ring);
      bottle.visible=guide.ring.visible=false;
      return {bottle,...guide,id:-1};
    });
  }
  begin(){
    for(const {bottle,ring} of this.items)bottle.visible=ring.visible=false;
  }
  draw(shot,time){
    const i=shot.owner*this.stride;
    let item=this.items[i];
    if(this.stride===2&&item&&item.bottle.visible)item=this.items[i+1];
    if(!item)return;
    if(item.id!==shot.id){
      item.id=shot.id;
      item.impact=landing(shot,STEP);
      item.place(item.impact);
    }
    const {bottle,ring,impact}=item;
    const remaining=shot.life-impact.life;
    bottle.visible=true;
    bottle.position.set(shot.x,shot.y,shot.z);
    bottle.rotation.set((1.3-shot.life)*8.4,Math.atan2(shot.vx,shot.vz),.29,'YXZ');
    const pulse=.5+.5*Math.cos(20*time);
    bottle.scale.setScalar(1+.09*pulse);
    ring.visible=remaining<.65;
    ring.material.opacity=clamp(1-remaining,.38,.93)*(.78+.22*pulse);
  }
}
