import * as T from '../vendor/three.module.js';
import { addCoast, lighting, Toys } from './scenery.js';
import { Mochi, loadMochi } from './toy.js';
import { clamp } from './court.js';
import { preparePort } from './radiance.js';
import { podium } from './podium.js';
import { venue } from './venues.js';
import { Finishes } from './finishes.js';
import { Lens } from './lens.js';

export class Display {
  constructor(canvas) {
    this.canvas = canvas;
    // Some WebKit compositors detach a presented WebGL surface after a
    // backing-store resize. Allocate once and crop to a changing viewport.
    // Let the camera use the visible screen's aspect ratio in either orientation.
    this.stableSurface=navigator.vendor==='Apple Computer, Inc.'||/AppleWebKit/.test(navigator.userAgent)&&!/Chrome\/|Chromium\/|Edg\//.test(navigator.userAgent);
    this.side=0;
    this.renderer = new T.WebGLRenderer({canvas, alpha:false, antialias:true, powerPreference:'high-performance'});
    this.renderer.outputColorSpace = T.SRGBColorSpace;
    // On the direct (mobile) path apply a highlight shoulder in the
    // material shaders. Offscreen scene passes stay in linear light.
    this.renderer.toneMapping=T.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure=.88;
    this.finishes=new Finishes();
    this.hasHDR=Lens.supported(this.renderer);
    this.still=matchMedia('(prefers-reduced-motion:reduce)');
    this.blur=.65;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = T.PCFSoftShadowMap;
    this.renderer.info.autoReset = false;
    this.touch=matchMedia('(pointer:coarse)').matches;
    this.preset=0;
    this.lens=null;
    this.autoLite=false;
    this.size = { w:0, h:0, dpr:1 };
    this.quality = 1;
    this.renderTime = 0;
    this.samples = 0;
    this.resize();
  }
  setGraphics(value) {
    const preset=value===1||value===2?value:0;
    if(preset===this.preset)return;
    this.preset=preset;
    this.lens?.temporal.reset();
    this.quality=1;
    this.good=this.samples=this.renderTime=0;
    this.autoLite=false;
    this.renderer.shadowMap.enabled=preset!==2;
    if(preset===2 || (!preset&&this.touch)){
      this.lens?.dispose();
      this.lens=null;
    }
    this.resize();
  }
  resize() {
    const frame=this.stableSurface?this.canvas.parentElement:this.canvas;
    const w=frame.clientWidth,h=frame.clientHeight;
    if(!w||!h)return;
    const high=this.preset===1, lite=this.preset===2;
    const limit=high?(this.touch?1750000:3200000):lite?1120000:2280000;
    const pixels=high?Math.max(devicePixelRatio,1.2):devicePixelRatio;
    let dpr = Math.max(.55,Math.min(pixels,lite?1:high?2:1.65,Math.sqrt(limit/(w*h)))*this.quality);
    if(this.stableSurface) {
      if(!this.side) {
        this.side=Math.min(1856,Math.ceil(Math.max(w,h)*Math.min(1.65,Math.max(1.2,devicePixelRatio))));
        this.renderer.setSize(this.side,this.side,false);
      }
      dpr=Math.min(dpr,this.side/Math.max(w,h));
    }
    if (w === this.size.w && h === this.size.h && this.size.dpr === dpr) return;
    const pw=Math.max(1,Math.floor(w*dpr)),ph=Math.max(1,Math.floor(h*dpr));
    if(this.stableSurface) {
      this.renderer.setViewport(0,0,pw,ph);
      this.renderer.setScissor(0,0,pw,ph);
      this.renderer.setScissorTest(true);
      // WebGL's origin is bottom left. Position that corner at the bottom
      // left of the display and let the page clip unused pixels above/right.
      Object.assign(this.canvas.style,{top:'auto',right:'auto',width:w*this.side/pw+'px',height:h*this.side/ph+'px'});
    }else{
      this.renderer.setPixelRatio(dpr);
      this.renderer.setSize(w,h,false);
    }
    this.size = {w,h,dpr,pw,ph};
  }
  sample(dt) {
    if(dt<=0||dt>.5)return;
    this.samples++;
    this.renderTime += dt;
    if (this.samples < 16 && this.renderTime<1.6) return;
    const average=this.renderTime/this.samples;
    const minimum=this.preset===1?.84:.60;
    if(average>(this.preset===1?.035:.027)&&this.quality>minimum){
      this.good=0;
      this.quality = Math.max(minimum,this.quality - (average>.075?.26:.126));
      if(!this.preset&&!this.autoLite&&this.quality<.77){
        this.autoLite=true;
        this.lens?.dispose();
        this.lens=null;
      }
      this.resize();
    } else if(average<.0195&&this.quality<1) {
      if((this.good=(this.good||0)+1)>=12){
        this.good=0;
        this.quality=Math.min(1,this.quality+.075);
        // A long spell of fast frames lets auto recover once any loading
        // spike has passed. Hysteresis avoids rapid quality switches.
        if(this.autoLite&&this.quality>=.97)this.autoLite=false;
      }
      this.resize();
    }else this.good=0;
    if(this.quality===1&&!this.preset)this.autoLite=false;
    this.samples = this.renderTime = 0;
  }
  usesLens(scene) {
    return this.hasHDR&&(this.preset===1||(!this.preset&&!this.touch&&(scene.userData.lobby||!this.autoLite)));
  }
  motionAvailable(){
    return this.hasHDR&&!this.still.matches&&(this.preset===1||(!this.preset&&!this.touch&&!this.autoLite));
  }
  draw(scene,camera,elapsed) {
    const r=this.renderer;
    r.info.reset();
    const sun=r.shadowMap,now=performance.now();
    const dt=elapsed??(now-(this.lastFrame??now))*.001;
    this.lastFrame=now;
    // Keep the lighting budget independent of input and simulation ticks.
    const budget=!this.preset&&!scene.userData.lobby&&(this.touch||this.autoLite);
    sun.autoUpdate=!budget||this.lightScene!==scene||now-(this.shadowTime||0)>=32;
    if(sun.autoUpdate){this.shadowTime=now;this.lightScene=scene;}
    const effects=this.usesLens(scene);
    r.toneMappingExposure=[.893,.868,1.124][scene.userData.timeOfDay||0];
    this.finishes.prepare(scene,effects);
    try{
      if(effects){
        this.lens??=new Lens(r,this.finishes);
        const shutter=this.motionAvailable()&&!scene.userData.scoped?this.blur*1.5:0;
        if(this.lens.draw(scene,camera,this.size.pw,this.size.ph,dt,this.preset===1||!!scene.userData.lobby,shutter))return;
        // Some mobile GPUs advertise half float but reject a mixed MRT.
        this.hasHDR=false;
        this.lens.dispose();this.lens=null;
        this.finishes.prepare(scene,false);
      }
      this.lens?.temporal.reset();
      r.render(scene,camera);
    }finally{sun.autoUpdate=true;}
  }
}

function daisFinish() {
  const sheet=document.createElement('canvas');
  sheet.width=sheet.height=1024;
  const c=sheet.getContext('2d');
  c.translate(512,512);
  const circle=(r,paint,width=0)=>{
    c.beginPath();c.arc(0,0,r,0,Math.PI*2);
    if(width){c.strokeStyle=paint;c.lineWidth=width;c.stroke();}
    else {c.fillStyle=paint;c.fill();}
  };
  circle(516,'#293535');circle(503,'#b8beb8');circle(498,'#25292b');
  circle(489,'#c88f2e');circle(478,'#353638');circle(449,'#1d2223');
  circle(441,'#404847');
  for(let i=-21;i<=21;i++)for(let j=-24;j<=24;j++){
    const x=i*21+10.5*(j&1),y=j*18;
    if(x*x+y*y>=424*424)continue;
    c.save();c.translate(x,y);c.rotate(Math.PI/4);
    c.fillStyle='#363b39';c.fillRect(-7,-3,14,6);
    c.fillStyle='#505856';c.fillRect(-7,-3,14,2);
    c.restore();
  }
  for(let i=0;i<96;i++){
    c.save();c.rotate(i*Math.PI/48);
    if(i%8===0){
      c.translate(0,465);circle(11,'#101c22');circle(7,'#969b9a');circle(4,'#202326');
    }else{
      c.fillStyle=i%4===0?'#e7ab35':'#bec2b8';c.fillRect(-2,457,4,i%4===0?18:10);
    }
    c.restore();
  }
  circle(350,'#9c9d91',2);
  const tex=new T.CanvasTexture(sheet);
  tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8;
  return tex;
}

const deckHeight=.164;
function pedestal() {
  const t=new Toys();
  for(const [color,r,y,h] of [
    ['#18272a',1.645,-.144,.057],['#767f80',1.68,-.106,.036],
    ['#1d2325',1.662,-.079,.061],['#c99546',1.674,-.046,.017],
    ['#2b3339',1.687,-.027,.025],['#a6abb0',1.665,-.013,.018]
  ])t.add('disc',color,0,y,0,r*2,h,r*2);
  for(let i=0;i<64;i++) {
    const a=Math.PI*i/32;
    t.add('box',i%8===0?'#fac058':'#101719',Math.sin(a)*1.665,-.073,Math.cos(a)*1.665,
      .075,.042,.017,0,a);
  }
  const base=t.build(true);
  base.material.roughness=.31;base.material.metalness=.53;
  const plate=new T.Mesh(new T.CircleGeometry(1.65,96),
    new T.MeshStandardMaterial({map:daisFinish(),roughness:.52,metalness:.24}));
  plate.receiveShadow=true;
  plate.rotation.x=-Math.PI/2;
  base.add(plate);

  const contact=new T.Mesh(new T.PlaneGeometry(2.24,1.74),new T.ShaderMaterial({
    transparent:true,depthWrite:false,uniforms:{rise:{value:0}},
    vertexShader:`
      varying vec2 sheet;
      void main(){
        sheet=uv*2.-1.;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }`,
    fragmentShader:`
      varying vec2 sheet;
      uniform float rise;
      void main(){
        vec2 foot=vec2((abs(sheet.x)-.21)*4.4,(sheet.y+.073)*3.25);
        float shoe=1.-smoothstep(.18,1.21,length(foot));
        float base=1.-smoothstep(.0,.94,length(sheet));
        gl_FragColor=vec4(.015,.056,.105,(.20*base+.41*shoe)*exp(-6.*rise));
        #include <colorspace_fragment>
      }`
  }));
  contact.rotation.x=-Math.PI/2;
  contact.position.y=.004;
  base.position.y=deckHeight;
  return {base, contact, tick(time,yaw,rise) {
    plate.rotation.z=-time*.031;
    contact.rotation.set(-Math.PI/2,yaw,0,'YXZ');
    contact.material.uniforms.rise.value=rise;
  }};
}

// Foil confetti is one batched draw. Each strip drifts sideways with a
// rolling motion, leaving a clear space in front of the winning players.
function foil() {
  const count=96;
  const mesh=new T.InstancedMesh(new T.PlaneGeometry(1,1),new T.MeshStandardMaterial({
    side:T.DoubleSide,roughness:.34,metalness:.53
  }),count);
  mesh.frustumCulled=false;
  const palette=['#f9c13a','#ff637e','#12d3b6','#d4edff','#ffa442'];
  const piece=new T.Object3D();
  for(let i=0;i<count;i++)mesh.setColorAt(i,new T.Color(palette[i%5]));
  const still=matchMedia('(prefers-reduced-motion:reduce)');
  mesh.visible=false;
  return {mesh,update(t){
    if(still.matches)t=2.8;
    for(let i=0;i<count;i++){
      const side=i%2?-1:1;
      const a=1.83*i+t*(3.54+.242*(i%7));
      const y=4.91-(t*(.8+.101*(i%8))+i*1.637)%5.;
      const x=side*(.19+(i%11)*.254+.24*Math.sin(a*.7));
      const z=Math.abs(x)>1.96?.74-.61*(i%6):-1.26-.26*(i%5);
      piece.position.set(x,y,z+.11*Math.cos(a*.72));
      piece.rotation.set(a,.63*a,.124*a);
      piece.scale.set(.027,.078,1);
      piece.updateMatrix();
      mesh.setMatrixAt(i,piece.matrix);
    }
    mesh.instanceMatrix.needsUpdate=true;
  }};
}

export async function studio(display) {
  await Promise.all([loadMochi(),preparePort(display.renderer)]);
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(36, 1, .058, 220);
  const updateCoast = addCoast(scene,true);
  const light=lighting(scene,true);
  const actor=new Mochi();
  const plinth=pedestal(),confetti=foil();
  scene.add(plinth.base,plinth.contact,actor.root,confetti.mesh);
  plinth.base.visible=false;
  let yaw = -.34, target = -.34, action = -100, last = 0, dressing=false;
  let awards=null, resultsPanel=null;
  function resize() {
    display.resize();
    const {w,h}=display.size;
    if(!w||!h)return;
    if(resultsPanel) {
      // Compose the two winners in the area beside (or above) the scorecard.
      const rect=resultsPanel.getBoundingClientRect();
      const side=rect.left+rect.width*.5>w*.56;
      const width=side?rect.left:w,height=side?h:rect.top;
      const scale=Math.min(Math.max(1,width)/5.30,Math.max(1,height)/3.48);
      const distance=h/(2*scale*Math.tan(Math.PI/10));
      camera.position.set(0,deckHeight+1.14+distance*.155,distance);
      camera.lookAt(0,deckHeight+1.16,0);
      camera.setViewOffset(w,h,Math.round(.5*(w-width)),Math.round(.5*h-.51*height),w,h);
      camera.updateProjectionMatrix();
      updateCoast.refresh();
      return;
    }
    const portrait = matchMedia('(max-width:719px) and (orientation:portrait), (max-aspect-ratio:9/10)').matches;
    const wide = w / h;
    const normal = portrait ? clamp(.42 * wide / .48,.31,h<710?.378:.413) : clamp(wide * .53,.44,.628);
    const ratio = dressing ? (portrait?Math.min(.404,wide*.91):Math.min(.652,wide*.52)):normal*(actor.hat?.946:1);
    const shiftX = portrait ? .5 : clamp(.74 - (wide-1.32)*.018,.69,.755);
    const shiftY = dressing ? (portrait?.265:.52) : (portrait ? (h<710?.488:.477) : .47)+(actor.hat?.015:0);
    const distance = 2.27 / ratio / (2 * Math.tan(18 * Math.PI / 180));
    camera.position.set(0,1.16+distance*.122,distance);
    camera.lookAt(0,1.15,0);
    camera.aspect = wide;
    camera.setViewOffset(w,h,Math.round(w*(.5-shiftX)),Math.round(h*(.5-shiftY)),w,h);
    camera.updateProjectionMatrix();
    updateCoast.refresh();
  }
  resize();
  return {
    resize,
    present(panel,players,stage) {
      resultsPanel=panel;
      if(panel) {
        awards??=podium(scene,plinth.contact);
        awards.group.position.y=deckHeight;
        awards.setPlayers(players);
      }
      if(awards)awards.group.visible=!!panel;
      plinth.base.scale.set(panel?1.48:1,1,panel?1.24:1);
      plinth.contact.visible=actor.root.visible=!panel;
      plinth.base.visible=confetti.mesh.visible=!!panel;
      this.setStage(stage);
      resize();
    },
    dressing(value) { dressing=value;target=-.34+Math.PI*2*Math.round(target/(2*Math.PI));resize(); },
    setSuit(value) { if(value!==actor.suit){actor.setSuit(value);action=last;} },
    setHat(value) { if(value!==(actor.hat||0)){actor.setHat(value);action=last;resize();} },
    setGun(value) { if(value!==actor.gun){actor.setGun(value);action=last;} },
    setStage(value) {
      const time=venue(value).light;
      updateCoast.setTime(time);
      light.setTime(time);
    },
    setTeam(value) { actor.setTeam(value); action = last; target = -.36; },
    spin(amount) { target += amount; },
    greet() { action = last; target = -.34 + Math.PI*2*Math.round(target/(Math.PI*2)); },
    draw(time) {
      const dt = clamp(time-last,0,.1);
      last = time;
      updateCoast(time,display.renderer,camera,display.preset===2);
      yaw += (target-yaw)*(1-Math.exp(-dt*11));
      const hop = clamp((time-action)*1.9, 0,1);
      if(resultsPanel)awards.pose(time);
      else {
        actor.root.rotation.y = yaw + Math.sin(time*.88)*.065;
        actor.bounce = Math.sin(hop*Math.PI)*(dressing?.078:actor.hat?.12:.22);
        actor.animate(time, {idle:true});
      }
      plinth.tick(time,actor.root.rotation.y,actor.bounce);
      if(resultsPanel)confetti.update(time);
      display.draw(scene,camera);
    }
  };
}
