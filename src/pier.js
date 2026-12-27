import * as T from '../vendor/three.module.js';
import { authoredShader } from './finishes.js';
import { CrowdDraw } from './parade.js';
import { addCoast, lighting, Toys, marineCoat } from './scenery.js';
import { WIDTH, LENGTH, COLS, ROWS, CELLS, covers, decks, elevation, surface, upperAt, road, PALETTE, hash, clamp, stage, light } from './court.js';
import { venue } from './venues.js';
import { venueDetails } from './landmarks.js';
import { upperSurface,upperMarkings,trusses,pylon } from './viaduct.js';
import { Mochi } from './toy.js';
import { GUNS, aimScale } from './gear.js';
import { bubbleShield, FoamRings } from './foam.js';
import { addLagoon } from './lagoon.js';
import { Bombs } from './bombs.js';
import { coatCourt } from './ink.js';
import { Wakes } from './wake.js';
import { LiquidWaves } from './waves.js';
import { Stickers } from './stickers.js';
import { Surge } from './surge.js';
import { Beacons } from './beacons.js';
import { ruleFor,viewTeam } from './rules.js';
import { playerName } from './squads.js';
import { SNIPER_EYE } from './sniper.js';
import { Splashes } from './splashes.js';

const TAU = Math.PI * 2;
const foamTint=new T.Color('#f7fff9');

// The floor texture also carries stationary contact shadows in its alpha.
// A fresh coat of soda takes the same shading as the uncovered tiles.
function contactShadows(g,raised) {
  g.save();
  g.globalCompositeOperation='destination-out';
  g.fillStyle='#000';
  if(!raised)for(const b of decks){
    for(let i=0;i<8;i++){
      const r=.08+i*.155;
      g.globalAlpha=b.ramp?.067:.031;
      g.fillRect(b.x-b.w/2-r,b.z-b.d/2-r,b.w+2*r,b.d+2*r);
    }
  }
  for(const {x,z,w,d,h,upper} of covers) {
    if(upper!==raised)continue;
    for(let j=1;j<=11;j++) {
      const reach=.006*j*j*(.60+h*.25);
      g.globalAlpha=.079-.0051*j;
      g.beginPath();
      g.roundRect(x-w/2-reach,z-d/2-reach,w+2*reach,d+2*reach,.135+reach);
      g.fill();
    }
  }
  for(let j=0;j<10;j++){
    const k=.034*j;
    g.strokeStyle='#000';
    g.globalAlpha=.064-.0051*j;
    g.lineWidth=.06+2*k;
    g.strokeRect(-WIDTH*.5,-LENGTH*.5,WIDTH,LENGTH);
  }
  g.restore();
}

// Painted markings, sealant and shoe wear are baked once per match. The
// scanned albedo and the tangent normal stay sharp independently of this atlas.
function courtTexture(raised) {
  const c=document.createElement('canvas');
  const unit=48;
  c.width=WIDTH*unit;
  c.height=LENGTH*unit;
  const g=c.getContext('2d');
  g.scale(unit,unit);
  g.translate(WIDTH/2,LENGTH/2);
  g.fillStyle='#333832';
  g.fillRect(-15,-21,30,42);
  const size=3;
  for(let iz=0;iz<14;iz++) for(let ix=0;ix<10;ix++){
    const x=-15+ix*size,z=-21+iz*size;
    const ridge=elevation(x+1.5,z+1.5)>.62;
    const tone=111+Math.round((hash(ix,iz)-.5)*18)+(ridge?14:0)+(light===2?17:0);
    const warm=light===1?7:0;
    g.fillStyle='rgb('+(tone+warm)+','+(tone+1)+','+(tone+2-warm)+')';
    g.fillRect(x+.011,z+.011,size-.022,size-.022);
    g.fillStyle='#ffffff39';
    g.fillRect(x+.016,z+.027,size-.041,.016);
    g.fillRect(x+.016,z+.017,.016,size-.041);
  }

  const line=(x,z,w,h,c)=>{g.fillStyle=c;g.fillRect(x,z,w,h);};
  g.textAlign='center';
  g.textBaseline='middle';
  const gold='#df9d2e', white='#dbddda';
  const xTeam=['#039b95','#ce3656'];
  for(let half=0;half<2;half++){
    g.save();if(half)g.rotate(Math.PI);
    const team=xTeam[half];
    line(-14.78,20.12,29.56,.13,white);
    line(-14.78,-20.22,.12,40.44,gold);
    line(-14.47,-20.22,.044,40.44,gold);
    for(let i=0;i<37;i++){
      const z=19.85-i*1.103;
      line(-14.73,z,.37,.074,gold);
      line(-13.79,z,.085,.462,white);
    }
    for(let i=0;i<9;i++){
      line(-14.1+i*3.19,19.72,2.7,.114,white);
    }
    for(const side of [-1,1]){
      const x=6.85*side;
      for(let i=0;i<3;i++){
        const z=11.15+.45*i;
        g.strokeStyle=white;g.lineWidth=.167;
        g.beginPath();g.moveTo(x-.58,z+.24);g.lineTo(x,z);g.lineTo(x+.58,z+.24);g.stroke();
      }
      line(x-.62,12.69,1.24,.056,white);
      line(x-.62,12.895,1.24,.275,team);
      line(x-.62,13.22,1.24,.065,team);
      line(10.5*side-.064,9.5,.128,9.2,white);
    }
    g.font='900 1.4px Arial, sans-serif';
    g.fillStyle=white;
    g.fillText(half?'02':'01',-8.68,17.61);
    line(-10.02,18.48,2.81,.096,white);
    g.save();
    g.translate(-12.92,9.1);g.rotate(Math.PI/2);
    g.font='bold .44px Arial';
    g.fillText('WATCH   YOUR   STEP       //       QUAY    '+String(stage+1).padStart(2,'0'),0,0);g.restore();
    g.strokeStyle=team;g.lineWidth=.13;
    g.beginPath();g.roundRect(-3.74,15.98,7.48,3.77,.22);g.stroke();
    for(let i=0;i<11;i++)line(-3.37+i*.656,15.588,.23,.13,team);
    g.restore();
  }
  for(let i=0;i<28;i++)line(i-13.75,-.048,.56,.096,white);
  for(const r of [2.74,2.89]){
    g.strokeStyle=white;g.lineWidth=.062;
    g.beginPath();g.arc(0,0,r,0,TAU);g.stroke();
  }
  g.fillStyle=white;g.font='900 1.22px Arial';
  g.fillText(venue(stage).code,0,-.82,4.8);
  g.font='bold .62px Arial';g.fillText('S   /   '+String(stage+1).padStart(2,'0'),0,.754);

  if(raised)upperMarkings(g);
  // Two imperfect, curved tyre prints at each end of the loading area.
  g.save();
  for(let i=0;i<7;i++){
    const x=(hash(49,i)-.5)*26,z=(hash(63,i)-.5)*38;
    const start=hash(i,14)*6;
    for(let k=0;k<2;k++)for(let j=0;j<5;j++){
      g.beginPath();g.arc(x,z,3.86+k*1.5+j*.05,start,start+1.31);
      g.lineWidth=.04;g.strokeStyle='rgba(22,19,16,'+(.045+hash(i,j)*.048)+')';
      g.stroke();
    }
  }
  g.restore();
  contactShadows(g,raised);
  const texture=new T.CanvasTexture(c);
  texture.colorSpace=T.SRGBColorSpace;
  texture.anisotropy=6;
  return texture;
}

function courtFloor(scene,lower,upper,cutAway,localId) {
  const plane=new T.PlaneGeometry(WIDTH,LENGTH,COLS,ROWS);
  plane.rotateX(-Math.PI/2);
  const pos=plane.getAttribute('position');
  for(let i=0;i<pos.count;i++)pos.setY(i,elevation(pos.getX(i),pos.getZ(i)));
  plane.computeVertexNormals();
  const layers=[lower,upper].map((waves,index)=>{
    const data=new Uint8Array(CELLS*4);
    const field=new T.DataTexture(data,COLS,ROWS);
    field.minFilter=T.LinearFilter;field.magFilter=T.LinearFilter;
    field.needsUpdate=true;
    const material=new T.MeshStandardMaterial({map:courtTexture(index===1),roughness:.81});
    const seconds=coatCourt(material,field,waves.texture,cutAway);
    const ground=new T.Mesh(index?upperSurface():plane,material);
    ground.receiveShadow=true;
    ground.castShadow=index===1;
    scene.add(ground);
    material.addEventListener('dispose',()=>field.dispose());
    return {seconds,field,data,dirty:false};
  });
  return (paint,time=0)=>{
    for(const layer of layers)layer.seconds.value=time;
    if(!paint.changed.size)return;
    for(const i of paint.changed) {
      const k=i%CELLS,row=Math.floor(k/COLS),col=k%COLS;
      const layer=layers[i>=CELLS?1:0];
      const j=((ROWS-1-row)*COLS+col)*4;
      const value=paint.grid[i],mine=paint.owners>2?localId+1:1;
      layer.data[j]=value===mine?255:0;
      layer.data[j+1]=value&&value!==mine?255:0;
      layer.dirty=true;
    }
    paint.changed.clear();
    for(const layer of layers)if(layer.dirty){layer.field.needsUpdate=true;layer.dirty=false;}
  };
}

const black='#141b1e', rubber='#242b2c',steel='#9dabad',plate='#62747b',gold='#db9c2c', bone='#d5d5c7';

function obstacle(t,decals,box) {
  const {x,y,z,w,d,h,kind}=box,mid=y+h/2;
  if(kind==='pylon')return pylon(t,decals,box);
  const flip=z>0?0:1;
  const accent=flip?'#994231':'#176571';
  if(kind==='rail') {
    // Collision stays rectangular. Alternating reflectors on the broad
    // faces indicate a low, jumpable lane divider.
    const wide=w>d,len=wide?w:d,r=wide?d:w;
    const angle=wide?0:Math.PI/2;
    const unit=(shape,col,u,v,q,l,b,e)=>t.add(shape,col,x+(wide?u:q),y+v,z+(wide?q:u),l,b,e,0,angle);
    unit('case','#8d897b',0,.141,0,len,.26,r);
    unit('strip','#979488',0,h*.5,0,len-.035,h-.036,r*.79);
    unit('case','#c69c50',0,h-.086,0,len-.045,.135,r*.797);
    for(const side of [-1,1]){
      const yaw=wide?(side<0?Math.PI:0):side*Math.PI/2;
      const f=r*.40+.005;
      decals.add(8,x+(wide?0:side*f),y+h*.59,z+(wide?side*f:0),len*.915,.295,yaw);
      for(const a of [-1,1]){
        unit('box',rubber,a*len*.311,.12,side*(r*.5+.007),.236,.14,.017);
        unit('case',steel,a*len*.304,h+.005,0,.12,.023,.154);
        unit('hex',plate,a*len*.304,h+.028,0,.046,.036,.046);
      }
      unit('box',black,side*(len*.5-.01),h*.55,0,.028,.263,r*.422);
      unit('case',gold,side*(len*.5+.007),h*.55,0,.012,.155,r*.302);
    }
    return;
  }

  const container=kind==='stall';
  const tint=container? (light===1?'#486371':light===2?'#425266':'#c38536'):accent;
  const edge=container?'#35434a':'#293238';
  const lane=container?steel:plate;
  t.add('case',edge,x,mid,z,w*.966,h*.995,d*.969);
  t.add('case',tint,x,mid-.008,z,w-.11,h-.163,d-.107);
  t.add('case',black,x,y+.088,z,w+.008,.157,d+.008);
  t.add('case',lane,x,y+h-.062,z,w+.024,.127,d+.02);
  t.add('case',container?'#62675d':'#454e50',x,y+h-.009,z,w-.141,.067,d-.142);
  const label=Math.min(.803,Math.min(w,d)*.51);
  decals.add(7,x,y+h+.026,z,label*1.49,label*.745,flip*Math.PI,-Math.PI/2);
  // Footings, cast corners and inset tie-down plates.
  for(const i of [-1,1])for(const j of [-1,1]){
    const u=x+i*(w*.5-.077),v=z+j*(d*.5-.077);
    t.add('strip',edge,u,mid,v,.146,h-.164,.146);
    for(const level of [.102,h-.091]){
      t.add('case',container?plate:rubber,u,y+level,v,.182,.218,.183);
    }
    t.add('hex',steel,u,y+h+.021,v,.088,.021,.088);
    t.add('hex',black,u,y+h+.035,v,.043,.013,.043);
  }
  for(let axis=0;axis<2;axis++)for(const side of [-1,1]){
    const len=axis?d:w,r=(axis?w:d)*.5;
    const yaw=axis?side*Math.PI/2:side===1?0:Math.PI;
    const right=axis?-side:side;
    const world=(u,v,q)=>[x+(axis?side*(r+q):right*u),y+v,z+(axis?right*u:side*(r+q))];
    const add=(shape,col,u,v,q,sx,sy,sz)=>t.add(shape,col,...world(u,v,q),sx,sy,sz,0,yaw);
    const decal=(index,u,v,q,sx,sy)=>decals.add(index,...world(u,v,q),sx,sy,yaw);
    const usable=len-.276;
    add('box',tint,0,h*.507,-.046,usable,h-.267,.082);
    if(container) {
      if(axis){
        const n=Math.max(5,Math.floor(usable/.24));
        for(let k=0;k<n;k++)add('box',tint,((k+.5)/n-.5)*usable,h*.50,.022,usable/n*.55,h-.274,.06);
        add('box',edge,0,h*.62,.053,usable*.69,h*.314,.02);
        decal(7,0,h*.62,.065,usable*.62,h*.282);
        decal(9,usable*.211,h*.224,.054,.28,.126);
      }else{
        add('box',edge,0,mid-y,.001,.038,h-.232,.038);
        for(const sign of [-1,1]){
          const u=sign*usable*.335;
          add('rod',steel,u,h*.50,.047,.044,h-.18,.044);
          for(const v of [h*.18,h*.82]){
            add('box',lane,u,v,.052,.144,.068,.073);
            add('box',edge,sign*usable*.47,v,.027,.151,.084,.068);
          }
          add('box',steel,u-sign*.106,h*.311,.085,.24,.035,.042);
          add('box',rubber,u-sign*.15,h*.311,.093,.136,.039,.046);
        }
        decal(11+flip,-usable*.157,h*.697,.001,usable*.27,h*.177);
        decal(10,usable*.166,h*.70,.001,.312,.162);
        decal(9,-usable*.169,h*.50,.001,usable*.245,.126);
      }
    }else{
      const tag=Math.min(usable*.50,.952);
      if(!axis){
        decal(flip,0,h*.548,.001,tag,tag*.50);
        decal(2+flip,-usable*.21,h*.234,.002,.31,.15);
        for(const a of [-1,1]){
          const u=usable*.33*a;
          add('case',black,u,h-.251,.023,.193,.293,.068);
          add('case',steel,u,h-.228,.066,.163,.228,.042);
          add('box',plate,u,h-.24,.094,.123,.101,.028);
          add('box',gold,u,h-.322,.103,.111,.035,.045);
          add('box',edge,u,h*.32,.018,.088,h*.267,.035);
        }
      }else{
        const span=Math.min(usable*.69,.728);
        add('case',rubber,0,h*.609,.005,span,.294,.044);
        add('box',steel,0,h*.632,.051,span*.804,.062,.067);
        add('case',black,0,h*.628,.076,span*.59,.077,.078);
        decal(13,0,h*.262,.002,span,.22);
      }
      for(const i of [-1,1]){
        add('box',plate,i*usable*.435,h*.482,.013,.041,h*.757,.032);
        add('box',bone,i*usable*.423,h*.735,.035,.059,.158,.016);
      }
    }
  }
}

function props(scene,centre,splashes,surge) {
  const t=new Toys();
  const decals=new Stickers();
  t.add('box','#3b535d',0,-.84,0,WIDTH+1,1.45,LENGTH+1);
  t.add('box',plate,0,-.20,0,WIDTH+1.11,.14,LENGTH+1.04);
  // Follow the banks along the long sides of the pontoon.
  for(const side of [-1,1]){
    const colour=side>0?'#0b8285':'#b23952';
    const x=side*(WIDTH*.5+.176);
    for(let i=0;i<LENGTH;i++) {
      const z=i-LENGTH*.5+.5;
      const a=elevation(x,z-.50),b=elevation(x,z+.50);
      const low=(a+b)/2,rot=-Math.atan2(b-a,1);
      t.add('box',steel,x,low/2-.422,z,.555,low+.836,1.003);
      t.add('box','#aaa596',x,low-.16,z,.62,.494,Math.hypot(b-a,1),rot);
      t.add('box',i%5===0?bone:gold,x,low+.103,z,.56,.058,Math.hypot(b-a,1),rot);
      if(i%3===0){
        t.add('box',black,x,low+.163,z,.272,.117,.44);
        t.add('rod',plate,x,low+.598,z,.079,1.099,.079);
        t.add('rod',gold,x,low+.94,z,.089,.153,.089);
        const z2=z+3,top=elevation(x,z2);
        for(const h of [.584,1.116])t.beam(h>.7?steel:black,[x,low+h,z],[x,top+h,z2],h>.7?.036:.017);
      }
    }
    const gate=side*(LENGTH/2+6.4);
    const end=side*(LENGTH/2+.13);
    t.add('box',black,0,.013,end,30.3,.33,.525);
    t.add('box',colour,0,.199,end,30.3,.083,.525);
    for(let j=-7;j<=7;j++) {
      t.add('box','#96968c',j*2,.074,end,1.94,.247,.553);
      t.add('box',steel,j*2,.227,end,1.696,.037,.395);
      t.add('rod',plate,j*2,.648,end+.095*side,.076,.87,.076);
      t.add('rod',gold,j*2,.912,end+.095*side,.088,.12,.088);
    }
    for(const y of [.53,1.066])t.beam(y>.6?steel:black,[-15,y,end+.095*side],[15,y,end+.095*side],y>.6?.037:.016);
    t.add('box','#344c50',0,-.78,gate,26,1.33,3.36);
    t.add('case','#ada89b',0,-.042,gate,26.15,.18,3.46);
    t.add('box',black,0,-.156,gate-side*1.68,26.1,.178,.18);

    // Rolled-steel gantry, diagonal bracing and mooring fenders.
    for(const k of [-1,1]){
      const u=k*4.42;
      t.add('case','#70797a',u,.232,gate,.686,.402,.67);
      for(const dx of [-.18,.18])t.add('box',steel,u+dx,2.16,gate,.116,4.16,.244);
      for(let j=0;j<7;j++){
        const p=j%2?1:-1;
        t.beam(plate,[u+p*.154,.377+j*.529,gate],[u-p*.154,.906+j*.529,gate],.036);
      }
      t.add('case',black,u,1.026,gate,.572,1.22,.485);
      for(const y of [.668,1.279])t.add('box',colour,u,y,gate,.575,.235,.49);
      t.add('rod',plate,u,4.582,gate,.064,1.245,.064);
      t.add('rod','#b63721',u,5.262,gate,.14,.148,.14);
    }
    for(const y of [3.655,4.191])t.add('box',steel,0,y,gate,8.92,.12,.236);
    for(let i=0;i<17;i++)t.beam(plate,[-4.42+.52*i,i%2?3.672:4.197,gate],[-3.9+.52*i,i%2?4.197:3.672,gate],.042);
    t.add('case',black,0,3.919,gate-side*.212,4.577,1.59,.204);
    decals.add(4+light,0,3.92,gate-side*.32,4.504,1.529,side===1?Math.PI:0);
    for(let i=-5;i<=5;i++){
      const u=i*2.30;
      t.add('tire',rubber,u,-.47,gate-side*1.831,.837,.835,.861);
      t.add('rod',plate,u,.326,gate-side*1.513,.116,.614,.116);
      t.add('cap',gold,u,.674,gate-side*1.513,.231,.138,.231);
    }
    for(const i of [-1,1])for(const j of [0,1]){
      const u=(7.3+2.87*j)*i;
      t.add('case',j?plate:'#9b5b39',u,.719,gate+.46,2.58,1.353,1.97);
      for(const m of [-1,1])t.add('box',black,u+.901*m,.737,gate+.46,.167,1.396,1.994);
      t.add('box','#b9b8b0',u,1.391,gate+.46,2.631,.073,2.025);
      decals.add(7,u,.803,gate+.46-side*.994,1.172,.547,side===1?Math.PI:0);
    }
  }
  venueDetails(t,decals,venue(stage));
  trusses(t,decals);
  for(const box of covers)obstacle(t,decals,box);
  const fixtures=t.build();
  // Keep the local player in view behind cover or another mascot. Only geometry
  // between the camera and the player's centre is cut away.
  const cutAway=shader=>{
    surge.coat(shader);
    shader.uniforms.playerView={value:centre};
    shader.fragmentShader='uniform vec3 playerView;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <clipping_planes_fragment>',`
      #include <clipping_planes_fragment>
      float pattern=fract(52.982 * fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))));
      #ifdef TEMPORAL_CAMERA
        pattern=fract(pattern+sampleFrame.w*.618034);
      #endif
      // Restrict the see-through window to the local silhouette. A ramp
      // beside the player and the surface below their boots stay solid.
      if(playerView.z>.03){
        vec3 deltaWorld=(playerView-vViewPosition)*mat3(viewMatrix);
        vec2 offset=vViewPosition.xy*playerView.z/max(vViewPosition.z,.03)-playerView.xy;
        float behind=vViewPosition.z-playerView.z;
        float nearSpan=(1.-smoothstep(1.18,1.87,abs(offset.x)))*
          (1.-smoothstep(1.04,1.92,abs(offset.y)));
        float overhead=smoothstep(1.18,1.68,deltaWorld.y)*
          (1.-smoothstep(1.42,3.18,behind))*nearSpan;
        float radius=length(offset*vec2(1.12,.76));
        float fade=(1.-smoothstep(.66,.94,radius))*smoothstep(.13,.4,-behind)*
          smoothstep(-.61,-.31,deltaWorld.y);
        if(max(overhead,fade)>pattern)discard;
      }
    `);
  };
  fixtures.material.roughness=.43;
  fixtures.material.onBeforeCompile=shader=>{
    cutAway(shader);
    marineCoat(shader);
    splashes.coat(shader);
  };
  scene.add(fixtures);
  decals.mount(scene,shader=>{cutAway(shader);splashes.coat(shader);});
  return cutAway;
}

function runnerLabel(text,color) {
  const c=document.createElement('canvas');c.width=224;c.height=72;
  const g=c.getContext('2d');
  const draw=label=>{
  g.clearRect(0,0,c.width,c.height);
  g.fillStyle='#0a1c27e8';
  g.beginPath();g.roundRect(14,3,196,50,9);g.fill();
  g.strokeStyle='#ffffff55';g.lineWidth=1.65;g.stroke();
  g.fillStyle=color;g.beginPath();g.moveTo(31,18);g.lineTo(50,18);g.lineTo(46,38);g.lineTo(27,38);g.fill();
  g.beginPath();g.moveTo(102,54);g.lineTo(122,54);g.lineTo(112,68);g.fill();
  g.font='1000 30px Nunito, "Yu Gothic UI", sans-serif';g.textAlign='center';g.textBaseline='middle';
  g.fillStyle='#fff';g.fillText(label,126,30,145);
  };
  draw(text);
  const tag=new T.CanvasTexture(c);tag.colorSpace=T.SRGBColorSpace;
  const sprite=new T.Sprite(new T.SpriteMaterial({map:tag,transparent:true,depthWrite:false}));
  sprite.scale.set(1.41,.45,1);
  sprite.rename=label=>{
    if(label===text)return;
    text=label;draw(text);tag.needsUpdate=true;
  };
  return sprite;
}

// Project the ring onto the ramp mesh. A horizontal disc would disappear
// into the uphill half of each bank. The same draw carries a soft footprint.
function footprint(team) {
  const geometry=new T.PlaneGeometry(1.35,1.35,10,10);
  geometry.rotateX(-Math.PI/2);
  const pos=geometry.getAttribute('position');
  pos.setUsage(T.DynamicDrawUsage);
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,
    uniforms:{color:{value:new T.Color(PALETTE[team])},flight:{value:0},size:{value:1}},
    vertexShader:`
      varying vec2 disc;
      void main(){
        disc=(uv*2.-1.)*.675;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      uniform vec3 color;
      uniform float flight;
      uniform float size;
      varying vec2 disc;
      void main(){
        float r=length(disc)/size;
        float aa=clamp(fwidth(r)*.85,.006,.047);
        float band=1.-smoothstep(.021-aa,.021+aa,abs(r-.487));
        float edge=1.-smoothstep(.031-aa,.031+aa,abs(r-.487));
        float shade=(1.-smoothstep(.05,.5+flight*.09,r))*.52;
        vec3 c=mix(vec3(.012,.035,.085),color+vec3(.018),band);
        gl_FragColor=vec4(c,max(.77*edge*(1.-flight),shade*(1.-.71*flight)));
        #include <colorspace_fragment>
      }`
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.frustumCulled=false;
  function place(p,actor) {
    const ground=road(p.x,p.z,p.y);
    const height=p.grounded?p.y:surface(p.x,p.z,p.y+.04);
    const box=height>ground+.115;
    const above=box?.076:.031;
    const airborne=Math.max(0,p.y-height);
    material.uniforms.flight.value=clamp(airborne*1.6,0,1);
    material.uniforms.size.value=p.diving?.72:1.;
    const level=(x,z)=>{
      const h=road(x,z,ground+.17);
      return Math.abs(h-ground)>.68?ground:h;
    };
    const dx=(level(p.x+.19,p.z)-level(p.x-.19,p.z))/.38;
    const dz=(level(p.x,p.z+.19)-level(p.x,p.z-.19))/.38;
    if(!box && p.grounded && !p.diving)actor.followSlope(dx,dz);
    for(let i=0;i<pos.count;i++) {
      const y=box?height:level(p.x+pos.getX(i),p.z+pos.getZ(i));
      pos.setY(i,y-p.y+above);
    }
    pos.needsUpdate=true;
  }
  return {mesh,place};
}

function avatar(id,localId,size,individual) {
  const team=individual?Number(id!==localId):Number(id>=size);
  const group = new T.Group(), actor = new Mochi(team,id===localId);
  actor.root.scale.setScalar(.715);
  group.add(actor.root);
  const foot=footprint(team);
  group.add(foot.mesh);
  const swimmer = new T.Group();
  const drops = new Toys();
  drops.add('ball',PALETTE[team],0,.105,0,.79,.32,1.04);
  for(const side of [-1,1])drops.add('cone',PALETTE[team],.19*side,.27,0,.22,.23,.24);
  swimmer.add(drops.build(false));
  group.add(swimmer);
  const friend=!individual&&(localId<size)===(id<size);
  const tag=id===localId?null:runnerLabel(friend?'なかま':'ライバル', PALETTE[team]);
  if(tag){ tag.position.y=2.10;group.add(tag); }
  const shield=bubbleShield(team);
  shield.position.y=.88;
  group.add(shield);
  return {group,actor,foot,swimmer,tag,shield,wake:0};
}

export class Pier {
  constructor(display,localId,players,size=players?players.length/2:2,mode=0) {
    this.mode=mode;
    this.rule=ruleFor(mode);
    this.display=display;
    this.scene=new T.Scene();
    this.camera=new T.PerspectiveCamera(58,1,.06,220);
    this.scenery=addCoast(this.scene,false);
    this.sun=lighting(this.scene,false);
    this.scenery.setTime(light);
    this.sun.setTime(light);
    this.waves=new LiquidWaves();
    this.upperWaves=new LiquidWaves();
    this.playerView=new T.Vector3();
    this.splashes=new Splashes(this.scene);
    this.surge=new Surge(this.scene);
    const cutAway=props(this.scene,this.playerView,this.splashes,this.surge);
    this.transfer=courtFloor(this.scene,this.waves,this.upperWaves,cutAway,localId);
    this.crowd=new CrowdDraw(this.scene,size*2);
    this.foreground=new Map();
    this.lagoon=addLagoon(this.scene);
    this.localId=localId;
    this.runners=Array.from({length:size*2},(_,id)=>avatar(id,localId,size,this.rule.solo));
    for(const runner of this.runners)this.scene.add(runner.group);
    const faded=new WeakSet();
    const prepareActor=(r,id)=>{
      if(id===localId)return;
      r.actor.root.traverse(node=>{
        if(!node.isMesh||!node.material.isMeshStandardMaterial||faded.has(node.material))return;
        if(!this.foreground.has(node.material)){
          const copy=node.material.clone();
          const surface=authoredShader(node.material);
          const key=node.material.customProgramCacheKey();
          copy.onBeforeCompile=(shader,renderer)=>{
            surface(shader,renderer);
            cutAway(shader);
          };
          copy.customProgramCacheKey=()=>key+'/occluder';
          faded.add(copy);
          this.foreground.set(node.material,copy);
        }
        node.material=this.foreground.get(node.material);
      });
    };
    this.prepareActor=prepareActor;
    this.equip=list=>this.runners.forEach((r,id)=>{
      const gun=list?.[id]?.gun||0,hat=list?.[id]?.hat||0;
      if(list?.[id]&&r.tag)r.tag.rename(playerName(list[id],localId,true));
      if(r.actor.gun!==gun)r.actor.setGun(gun);
      if(r.actor.hat!==hat)r.actor.setHat(hat);
      if(r.actor.suit!==(list?.[id]?.suit||0))r.actor.setSuit(list?.[id]?.suit);
      prepareActor(r,id);
    });
    this.equip(players);
    this.wakes=new Wakes(this.scene,size*2);
    this.spots=[];
    this.ripples=new FoamRings(this.scene);
    this.bombs=new Bombs(this.scene,size,this.rule.solo?localId:-1,this.rule.bombs);
    this.beacons=new Beacons(this.scene,this.rule,localId);
    const liquid=new T.MeshStandardMaterial({roughness:.23});
    liquid.userData.mappedSurface=true;
    liquid.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
        vec3 view=normalize(vViewPosition);
        float fade=pow(1.-clamp(dot(normal,view),0.,1.),3.18);
        vec3 shine=vec3(.43,.55,.62);
        #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
          shine=getIBLRadiance(view,normal,.087);
        #endif
        vec3 wet=outgoingLight+diffuseColor.rgb*.119;
        outgoingLight=mix(wet,shine,.086+.57*fade);
        #include <opaque_fragment>
      `);
    };
    this.drops=new T.InstancedMesh(new T.SphereGeometry(1,11,8),liquid,480+size*96);
    this.drops.frustumCulled=false;
    this.drops.userData.poseKeys=[];
    this.drops.count=0;
    // Create the colour attribute before shader warmup, so the first shot
    // does not request a new instancing variant in the middle of a frame.
    this.drops.setColorAt(0,foamTint);
    this.drops.instanceColor.setUsage(T.DynamicDrawUsage);
    this.drops.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.scene.add(this.drops);
    this.matrix=new T.Object3D();
    this.tint=new T.Color();
    this.aim=new T.Vector3();
    this.follow=new T.Vector3();
    this.speedFov=0;
    this.first=true;
    this.still=matchMedia("(prefers-reduced-motion: reduce)");
    this.resize();
  }

  resize() {
    this.display.resize();
    const {w,h}=this.display.size;
    this.camera.aspect=w/h;
    this.baseFov=w/h<.9?69:57;
    this.camera.fov=this.baseFov+this.speedFov;
    this.camera.updateProjectionMatrix();
  }

  effect(event,source) {
    if(this.rule.solo)event={...event,team:Number(event.source!==this.localId)};
    const actor=this.runners[event.id]?.actor;
    if(event.type==='snipe'){
      if(actor)actor.kick=1;
      this.beacons.rays?.fire(event,source);
      this.splashes.burst({...event,type:'splash'});
    }
    if(event.type==='fire') { if(actor)actor.kick=1;return; }
    if(!this.still.matches&&(event.type==='blast'||event.type==='pop'||event.type==='rush'))this.surge.emit(event);
    if(event.type==='blast'||event.type==='splash')this.splashes.burst(event);
    const waves=upperAt(event.x,event.z,event.y)?this.upperWaves:this.waves;
    if(event.type==='splash'&&event.y<road(event.x,event.z,event.y)+.46)waves.impact(event.x,event.z);
    if(event.type==='blast') {
      waves.impact(event.x,event.z,1.78,.076);
      this.ripples.emit(event.x,event.z,event.team,3.63,.39,false,event.y);
      this.ripples.emit(event.x,event.z,event.team,2.85,.48,true,event.y);
    }
    if(event.type==='spawn'||event.type==='pop')this.ripples.emit(event.x,event.z,event.team,1.82,.41,false,event.y);
    if(event.type==='rush')this.ripples.emit(event.x,event.z,event.team,2.1,.56,false,event.y);
    if(event.type==='spring')this.ripples.emit(event.x,event.z,event.team,1.72,.34,false,event.y);
    const size={collect:13,cash:14,snipe:16,pop:32,splash:5,blast:44,hit:9,spawn:14,rush:28,spring:17}[event.type]||0;
    for(let i=0;i<size && this.spots.length<350;i++) {
      const a=Math.random()*TAU, wide=size>20;
      const v=(.9+Math.random()*2.1)*(wide?2.45:1);
      const life=.21+Math.random()*(wide?.47:.19);
      this.spots.push({x:event.x,y:event.y,z:event.z,team:event.team,life,max:life,
        dx:Math.sin(a)*v,dz:Math.cos(a)*v,dy:1+Math.random()*(wide?5.5:2.6),
        r:(.04+Math.random()*.087)*(wide?1.47:1)});
    }
  }

  placeCamera(me, aim, dt, time) {
    const camera=this.camera;
    const x=me.x,z=me.z;
    this.scene.userData.scoped=!!(this.rule.sniper&&aim.scoped);
    this.scene.userData.cut=Number(this.scene.userData.scoped)+2*Number(me.dead>0);
    if(this.scene.userData.scoped){
      // Aiming down sights uses the exact first-person simulation ray.
      const {yaw,pitch}=aim;
      camera.fov=this.baseFov*.37;
      camera.updateProjectionMatrix();
      camera.position.set(x,me.y+SNIPER_EYE,z);
      camera.lookAt(x+Math.sin(yaw),me.y+SNIPER_EYE+Math.tan(pitch),z-Math.cos(yaw));
      camera.updateMatrixWorld();
      this.playerView.set(0,0,0);
      this.first=true;
      return;
    }
    // Speed changes the field of view, never the heading or reticle.
    const flight=me.grounded?0:Math.abs(me.vy)*.36;
    const boost=this.still.matches||me.dead>0?0:Math.min(8,
      Math.max(0,me.speed-3)*.62+flight+(me.rush>0?1.42:0));
    this.speedFov+=(boost-this.speedFov)*(1-Math.exp(-dt*(boost>this.speedFov?6.6:4.3)));
    if(Math.abs(camera.fov-this.baseFov-this.speedFov)>.006){
      camera.fov=this.baseFov+this.speedFov;camera.updateProjectionMatrix();
    }
    const heading=aim.yaw, pitch=aim.pitch;
    const fx=Math.sin(heading), fz=-Math.cos(heading);
    const focusY=me.y+(me.diving?.76:1.02);
    const target=this.aim.set(x,focusY,z);
    if (this.first || this.follow.distanceTo(target)>5) {
      this.follow.copy(target);
      this.first=false;
    } else this.follow.lerp(target,1-Math.exp(-dt*21));
    this.follow.x=x;this.follow.z=z;
    const distance=camera.aspect<.85?5.95:5.46;
    const vertical=clamp(.43-pitch*aimScale(me.gun)*.85,.095,1.15);
    const height=distance*Math.sin(vertical),back=distance*Math.cos(vertical);
    // Finish the establishing shot before the last half-second of the
    // countdown. From there the gun trajectory alone determines the view.
    const intro=this.still.matches?0:T.MathUtils.smoothstep(-time,.56,2.78);
    const travelBack=back+intro*3.45,truck=intro*2.24;
    const cx=x-fx*travelBack-fz*truck,cz=z-fz*travelBack+fx*truck;
    camera.position.set(cx,Math.max(elevation(cx,cz)+.52,this.follow.y+height+intro*5.51),cz);
    // Aim at the middle of the actual spray trajectory at its usual combat range.
    const gun=GUNS[me.gun];
    const slope=this.rule.sniper?pitch:pitch*aimScale(me.gun);
    const travel=[.282,.249,.285][me.gun];
    const reach=this.rule.sniper?13:.4+Math.cos(slope)*gun.speed*travel;
    const targetY=this.rule.sniper?me.y+SNIPER_EYE+Math.tan(slope)*reach:this.follow.y-.18+Math.sin(slope)*gun.speed*travel+gun.loft*travel-.5*gun.gravity*travel*travel;
    camera.lookAt(x+fx*(reach+intro*5.),targetY+intro*.56,z+fz*(reach+intro*5.));
    camera.updateMatrixWorld();
    this.playerView.set(x,me.y+(me.diving?.24:.83),z).applyMatrix4(camera.matrixWorldInverse).negate();
  }

  draw(match, aim, now, dt) {
    const time=now*.001, me=match.players[this.localId];
    this.lagoon(time);
    this.transfer(match.paint,time);
    this.placeCamera(me,aim,dt,match.time);
    this.scenery(time,this.display.renderer,this.camera,this.display.preset===2||this.display.touch);
    this.crowd.begin();
    const budget=this.display.preset===2||this.display.touch||this.display.autoLite;
    this.beacons.draw(match,this.still.matches?0:time,dt);
    if(!this.still.matches)this.wakes.update(match.players,time,this.localId);
    else this.wakes.mesh.visible=false;
    for (const p of match.players) {
      const r=this.runners[p.id],color=viewTeam(p,this.localId);
      if(r.tag&&this.rule.goal==='bounty'){
        const value=Math.min(5,p.streak+1);
        if(value!==r.bounty){r.tag.rename(value+' pt');r.bounty=value;}
      }
      const ghost=p.dead>0;
      r.group.visible=!(p.id===this.localId&&aim.scoped)&&(!ghost||p.dead>.54);
      if(!r.group.visible)continue;
      const yaw=p.id===this.localId?aim.yaw:p.yaw;
      r.group.position.set(p.x,p.y,p.z);
      r.actor.root.visible=!ghost;
      if(p.id!==this.localId){
        const radius=(budget?7.6:this.display.preset===1?14.5:11.3)+(r.actor.far?-.75:.75);
        const far=r.group.position.distanceToSquared(this.camera.position)>radius*radius;
        r.actor.distanceModel(far);
      }
      if(r.actor.gun!==p.gun){
        r.actor.setGun(p.gun);this.prepareActor(r,p.id);
      }
      r.actor.root.rotation.y=Math.PI-yaw;
      r.actor.kick=Math.max(0,r.actor.kick-dt*8.7);
      r.actor.animate(time+p.id,p);
      r.swimmer.visible=p.diving||ghost;
      r.swimmer.rotation.y=Math.PI-yaw;
      r.shield.visible=ghost||p.shield>0&&match.time>0;
      r.shield.material.uniforms.time.value=time;
      if(ghost) {
        const rise=2.45-p.dead;
        const scale=Math.min(.61,Math.max(.01,p.dead-.54)*1.65);
        r.shield.position.y=.99+rise*1.09;
        r.shield.scale.setScalar(scale);
        r.swimmer.position.y=r.shield.position.y-.19*scale;
        r.swimmer.scale.setScalar(scale*1.4);
      } else {
        r.shield.position.y=.88;r.shield.scale.setScalar(1+.017*Math.sin(8.4*time));
        r.swimmer.position.y=.023*Math.sin(time*16);
        r.swimmer.scale.set(1,1+.086*Math.sin(time*16),1+.1*Math.sin(time*12));
      }
      // Heel spray is visual only. Score changes come from the simulation.
      if(!ghost&&p.grounded&&r.fall<-5.5&&!this.still.matches){
        const force=Math.min(1,-r.fall/12);
        this.ripples.emit(p.x,p.z,color,.62+force*.92,.28,true,p.y);
        const waves=upperAt(p.x,p.z,p.y)?this.upperWaves:this.waves;
        waves.impact(p.x,p.z,.48+force*.52,force*.05);
        for(let j=0;j<16&&this.spots.length<390;j++){
          const angle=(j+Math.random()*.55)*TAU/16;
          const speed=force*(2+Math.random()*2.83),life=.2+Math.random()*.18;
          this.spots.push({x:p.x,y:p.y+.17,z:p.z,team:color,life,max:life,
            dx:speed*Math.cos(angle),dy:1.3+Math.random()*1.8,dz:speed*Math.sin(angle),r:.067+force*Math.random()*.075});
        }
      }
      r.fall=ghost?0:p.vy;
      if(p.diving && time>r.wake){
        r.wake=time+(p.speed>1?.107:.42);
        const waves=upperAt(p.x,p.z,p.y)?this.upperWaves:this.waves;
        waves.impact(p.x,p.z,.49,p.speed>1?.024:.008);
        if(p.id===this.localId)this.ripples.emit(p.x,p.z,color,p.speed>1?.82:.68,.43,true,p.y);
      }
      if(p.rush>0&&!ghost&&time>(r.surge||0)){
        r.surge=time+.085;
        if(time>(r.fizz||0)){
          r.fizz=time+.39;
          this.ripples.emit(p.x,p.z,color,1.33,.45,true,p.y);
        }
        for(let i=0;i<3&&this.spots.length<400;i++){
          const a=Math.random()*TAU;
          this.spots.push({x:p.x+Math.sin(a)*.59,y:p.y+.13,z:p.z+Math.cos(a)*.59,team:color,
            life:.34,max:.34,dx:.4*Math.sin(a),dy:4+Math.random()*1.9,dz:.4*Math.cos(a),r:.086});
        }
      }
      r.foot.mesh.visible=!ghost;
      if(!ghost)r.foot.place(p,r.actor);
      if(p.id!==this.localId)this.crowd.pose(r.actor,this.camera,budget&&this.display.preset!==1);
      if(r.tag){
        const view=this.aim.set(p.x,p.y+2.1,p.z).applyMatrix4(this.camera.matrixWorldInverse);
        r.tag.visible=!p.diving&&!ghost&&view.z<-3.6;
      }
    }
    this.crowd.end();
    this.waves.update(dt,match.paint.grid);
    this.upperWaves.update(dt,match.paint.upper);
    this.surge.update(dt,this.camera,this.still.matches);
    this.ripples.update(dt);
    this.splashes.update(dt);
    let n=0;
    const keys=this.drops.userData.poseKeys;
    const droplet=(key,x,y,z,sx,sy,sz,team,yaw=0,pitch=0,foam=0)=>{
      if(n>=this.drops.instanceMatrix.count)return;
      const m=this.matrix;
      m.position.set(x,y,z);m.scale.set(sx,sy,sz);m.rotation.set(-pitch,yaw,0,'YXZ');m.updateMatrix();
      this.drops.setMatrixAt(n,m.matrix);
      keys[n]=key;
      this.tint.set(PALETTE[team]);
      if(foam)this.tint.lerp(foamTint,foam);
      this.drops.setColorAt(n++,this.tint);
    };
    this.bombs.begin();
    for(const shot of match.shots) {
      if(shot.bomb)this.bombs.draw(shot,time);
      else {
        const grip=clamp(1-(GUNS[shot.gun].life-shot.life)/.066,0,1);
        const tip=grip>0?this.runners[shot.owner].actor.nozzle():shot;
        const x=shot.x+(tip.x-shot.x)*grip;
        const y=shot.y+(tip.y-shot.y)*grip;
        const z=shot.z+(tip.z-shot.z)*grip;
        const yaw=Math.atan2(shot.vx,shot.vz);
        const pitch=Math.atan2(shot.vy,Math.hypot(shot.vx,shot.vz));
        const length=shot.gun===2?.50:shot.gun===1?.183:.30;
        droplet(shot.id*3,x,y,z,.123,.127,length,viewTeam(match.players[shot.owner],this.localId),yaw,pitch);
        if(grip<.56){
          const tail=(1-grip)*length/Math.max(.1,Math.hypot(shot.vx,shot.vy,shot.vz));
          for(let j=1;j<=2;j++) {
            const d=(.56+j*.67)*tail;
            const r=j===1?.072:.036;
            droplet(shot.id*3+j,x-shot.vx*d,y-shot.vy*d,z-shot.vz*d,r,r,length*(j===1?.72:.36),
              viewTeam(match.players[shot.owner],this.localId),yaw,pitch,j===1?.07:.39);
          }
        }
      }
    }
    for(let i=this.spots.length-1;i>=0;i--) {
      const p=this.spots[i];p.life-=dt;
      if(p.life<=0) { this.spots.splice(i,1);continue; }
      p.dy-=dt*15;p.x+=p.dx*dt;p.y+=p.dy*dt;p.z+=p.dz*dt;
      const r=p.r*p.life/p.max;
      const tall=Math.min(.91,Math.abs(p.dy)*.16);
      droplet(p,p.x,p.y,p.z,r,r*(1.05+tall),r,p.team,0,0,i%6===1?.38:0);
    }
    this.drops.count=keys.length=n;
    this.drops.instanceMatrix.needsUpdate=true;
    if(this.drops.instanceColor)this.drops.instanceColor.needsUpdate=true;
    this.display.draw(this.scene,this.camera);
  }

  dispose() {
    // Mascot geometry and its shared materials live for the lifetime of the application.
    for(const r of this.runners)r.group.remove(r.actor.root);
    this.crowd.dispose();
    for(const material of this.foreground.values())material.dispose();
    this.drops.dispose();
    this.waves.dispose();this.upperWaves.dispose();
    this.surge.dispose();
    this.splashes.spray.dispose();
    this.sun.shadow.dispose();
    this.scene.traverse(o=>{
      if(o.geometry && !o.isSprite)o.geometry.dispose();
      if(o.material) {
        o.material.map?.dispose();
        o.material.dispose();
      }
    });
    this.scene.clear();
  }
}
