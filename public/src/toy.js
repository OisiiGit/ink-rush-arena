import * as T from '../vendor/three.module.js';
import { clamp } from './court.js';
import { weatherShader } from './radiance.js';
import { HATS,hatId,OUTFITS,suitId } from './wardrobe.js';

const palettes = [
  { Soda: '#00b5aa', DeepSoda: '#026476', Foam: '#a6ffeb' },
  { Soda: '#ed4160', DeepSoda: '#ab243f', Foam: '#ffd0c2' }
];

let template,hats,clothes;
const distanceMeshes=new WeakMap();
const materials = [new Map(), new Map()];
const tools=Object.create(null);
// The live helmet has its own material per team. The scene shares all other
// geometry and finishes, including a full meter on spectators' helmets.
const meters=new WeakMap();
function metered(material){
  if(meters.has(material))return meters.get(material);
  const copy=material.clone();
  const tank={value:1};
  copy.onBeforeCompile=shader=>{paintwork(shader);shader.uniforms.charge=tank;};
  copy.customProgramCacheKey=()=>material.customProgramCacheKey()+'/charge';
  const entry={copy,tank};
  meters.set(material,entry);
  return entry;
}

function nozzlePiece(gun,team){
  const index=gun===1?'Shower':'Jet',near=tools[index],far=tools[index+'Far'];
  const part=near.clone();
  part.geometry=teamMeshes.get(near.geometry)[team];
  distanceMeshes.set(part.geometry,teamMeshes.get(far.geometry)[team]);
  part.material=finish(near.material,team);
  part.castShadow=part.receiveShadow=true;
  return part;
}

// Keep Blender's material slots editable in the source file. At run time
// pack the enamel into one vertex-coloured mesh per joint. Both teams share
// the positions, normals and indices, including the baked crevice shading.
const teamMeshes = new WeakMap();
function packEnamel(root) {
  const keep = new Set(['Visor','EyeLight','Spark']);
  const material = new T.MeshStandardMaterial({vertexColors:true,roughness:.34});
  material.name = 'Glaze';
  // Gather the folded scarf, woven hems and slider into one removable draw.
  const scarf=material.clone();
  scarf.name='Canvas';
  for(const joint of root.children){
    const shell=[],cloth=[];
    for(const child of joint.children){
      if(!child.isMesh||keep.has(child.material.name))continue;
      const target=joint.name==='Coat'&&child.material.name.startsWith('Canvas')?cloth:shell;
      target.push(child);
    }
    if(shell.length)pack(joint,shell,material);
    if(cloth.length)pack(joint,cloth,scarf);
  }

  function pack(joint,shells,material){
    const g = T.mergeGeometries(shells.map(child => child.geometry));
    const shade = g.getAttribute('color');
    const profile = new Uint8Array(g.getAttribute('position').count*3);
    const properties = new T.BufferAttribute(profile,3,true);
    const variants = palettes.map((palette,team) => {
      const mesh = team ? new T.BufferGeometry() : g;
      mesh.setIndex(g.getIndex());
      mesh.setAttribute('position',g.getAttribute('position'));
      mesh.setAttribute('normal',g.getAttribute('normal'));
      mesh.setAttribute('finishData',properties);
      const pixels = new Uint8Array(g.getAttribute('position').count*3);
      let i=0;
      for (const child of shells) {
        const enamel = palette[child.material.name];
        const rgb = enamel ? new T.Color(enamel) : child.material.color;
        const end = i+child.geometry.getAttribute('position').count;
        const mat=child.material;
        const type=mat.name==='ChargeCells'?196:mat.name==='Optic'?160:
          mat.name==='GaugeFace'?107:mat.name.startsWith('Canvas')&&mat.roughness>.56?255:
          mat.roughness>.49||mat.metalness>.45?128:0;
        for (;i<end;i++) {
          if(!team){
            profile[i*3]=Math.round(255*mat.roughness);
            profile[i*3+1]=Math.round(255*mat.metalness);
            profile[i*3+2]=type;
          }
          pixels[i*3] = Math.round(255*rgb.r*(shade?.getX(i)??1));
          pixels[i*3+1] = Math.round(255*rgb.g*(shade?.getY(i)??1));
          pixels[i*3+2] = Math.round(255*rgb.b*(shade?.getZ(i)??1));
        }
      }
      mesh.setAttribute('color',new T.BufferAttribute(pixels,3,true));
      return mesh;
    });
    for (const mesh of variants) teamMeshes.set(mesh,variants);
    for (const child of shells) {
      joint.remove(child);
      child.geometry.dispose();
    }
    joint.add(new T.Mesh(g,material));
  }
}

export async function loadMochi() {
  const url = new URL('../assets/mochi.glb?v=prism1', import.meta.url);
  const hatUrl=new URL('../assets/hats.glb', import.meta.url);
  const loader=new T.GLTFLoader();
  const lowUrl=new URL('../assets/mochi-distance.glb?v=prism1',import.meta.url);
  const suitUrl=new URL('../assets/outfits.glb',import.meta.url);
  const partsUrl=new URL('../assets/nozzles.glb?v=prism1',import.meta.url);
  const [body,styles,far,garments,nozzles]=await Promise.all([loader.loadAsync(url.href),loader.loadAsync(hatUrl.href),
    loader.loadAsync(lowUrl.href).catch(()=>null),loader.loadAsync(suitUrl.href),loader.loadAsync(partsUrl.href)]);
  packEnamel(nozzles.scene);
  for(const name of ['Shower','Jet','ShowerFar','JetFar']){
    const group=nozzles.scene.getObjectByName(name);
    const piece=group?.children.find(el=>el.material?.name==='Glaze');
    if(!piece)throw new Error('Missing nozzle attachment: '+name);
    tools[name]=piece;
  }
  template=body.scene;
  packEnamel(template);
  // Swap only vertex buffers, preserving all animations, shaders and hats.
  if(far){
    packEnamel(far.scene);
    for(const joint of template.children){
      const low=far.scene.getObjectByName(joint.name);
      for(const mesh of joint.children){
        const alt=low?.children.find(part=>part.material.name===mesh.material.name);
        if(!alt)continue;
        const near=teamMeshes.get(mesh.geometry)||[mesh.geometry];
        const distant=teamMeshes.get(alt.geometry)||[alt.geometry];
        near.forEach((g,i)=>distanceMeshes.set(g,distant[i]));
      }
    }
  }
  packEnamel(garments.scene);
  clothes=OUTFITS.map(({key})=>key?garments.scene.getObjectByName(key):null);
  if(clothes.slice(1).some(item=>!item))throw new Error('Missing outfit');
  packEnamel(styles.scene);
  hats=HATS.map(({key})=>key?styles.scene.getObjectByName(key):null);
  if(hats.slice(1).some(hat=>!hat))throw new Error('Missing wearable');
  for (const child of template.children) {
    if (!child.name) throw new Error('Missing mascot part');
  }
}

// The packed draw keeps the Blender roughness/metalness per vertex. The
// extra lobe is the transparent varnish above the coloured base coat.
function paintwork(shader){
  weatherShader(shader,true);
  shader.uniforms.charge={value:1};
  shader.vertexShader='attribute vec3 finishData; varying vec3 varnish;\n'+shader.vertexShader
    .replace('#include <begin_vertex>',`#include <begin_vertex>
      varnish=finishData;`);
  shader.fragmentShader='uniform float charge; varying vec3 varnish;\n'+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    float wear=clamp((dirt.g-.264)*5.,0.,1.);
    float grain=clamp((dirt.b-.27)*1.65,-.24,.39);
    roughnessFactor=clamp(varnish.r+grain+.093*salt+wear*.15,.123,.88);
    float fabric=step(.85,varnish.b);
    // Thread normals and cavities are mipmapped in the shared surface pass.
    diffuseColor.rgb*=1.-.112*salt+.064*wear-.096*fabric;
  `).replace('#include <metalnessmap_fragment>',`
    #include <metalnessmap_fragment>
    metalnessFactor=varnish.g;
  `).replace('#include <opaque_fragment>',`
    float lacquer=1.-step(.28,varnish.b);
    float cosA=clamp(dot(normal,normalize(vViewPosition)),0.,1.);
    float edge=pow(1.-cosA,4.75);
    #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
      vec3 highlight=getIBLRadiance(normalize(vViewPosition),normal,.108+wear*.125);
      float dielectric=(.042+.84*edge)*lacquer;
      outgoingLight=mix(outgoingLight,highlight,dielectric);
    #endif
    // Indicators and optics are tagged in the same packed material table as enamel.
    // Use the reflected view angle for the coated binocular lenses.
    if(varnish.b>.39&&varnish.b<.45){
      // The pressure needle sweeps 256 degrees around the local tank's
      // turned brass spindle. Use the actual radius in metres in Coat space.
      vec2 dial=buildPoint.xy-vec2(0.,.2);
      float angle=(.5-charge)*4.47;
      vec2 axis=vec2(sin(angle),cos(angle));
      float along=dot(dial,axis);
      float perp=dot(dial,vec2(axis.y,-axis.x));
      float w=max(.0008,min(.014,fwidth(perp)*.61));
      float sdf=max(abs(perp)+.055*along-.012,max(-along-.029,along-.109));
      float needle=1.-smoothstep(-w,w,sdf);
      outgoingLight=mix(outgoingLight,charge<.25?vec3(1.6,.035,.012):vec3(.012,.046,.093),needle);
    }else if(varnish.b>.57&&varnish.b<.69){
      float film=.5+.5*cos(15.*cosA+buildPoint.x*13.);
      outgoingLight+=mix(vec3(.014,.22,.26),vec3(.2,.027,.235),film)*(.6+.68*edge);
    }else if(varnish.b>.72&&varnish.b<.83){
      // Eight lenses wrap around the back of the helmet. The charge drops
      // towards the left side of the screen, independently of camera yaw.
      float slot=clamp(floor((.172-buildPoint.x)/.043),0.,7.);
      float lit=smoothstep(slot,slot+.37,charge*8.);
      vec3 light=charge>.25?vec3(.15,1.62,1.24):vec3(2.7,.40,.03);
      outgoingLight=outgoingLight*.14+mix(vec3(.007,.024,.036),light,lit);
    }
    #include <opaque_fragment>
  `);
}

function glass(shader) {
  shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
    vec3 gaze=normalize(vViewPosition);
    float fresnel=pow(1.-clamp(dot(gaze,normal),0.,1.),3.9);
    vec3 glassTint=mix(vec3(.002,.007,.013),vec3(.004,.027,.045),smoothstep(-.7,.28,-normal.y));
    vec3 outer=outgoingLight;
    #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
      outer=getIBLRadiance(gaze,normal,.058);
    #endif
    vec3 ar=mix(vec3(.44,.76,.97),vec3(.59,.53,.91),fresnel);
    float gain=(.165+.67*fresnel)*(.74+.35*smoothstep(-.38,.4,normal.y));
    outgoingLight=glassTint+.115*outgoingLight+ar*outer*gain;
    #include <opaque_fragment>
  `);
}

function lightUp(shader) {
  shader.vertexShader='varying vec2 led;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    led=position.xy*134.;
  `);
  shader.fragmentShader='varying vec2 led;\n'+shader.fragmentShader.replace('#include <opaque_fragment>',`
    float glow = smoothstep(-.77,.29,normal.y);
    float dots=1.-smoothstep(.27,.5,length(fract(led)-.5));
    float matrix=mix(.66+.43*dots,1.,smoothstep(.23,.94,length(fwidth(led))));
    outgoingLight = mix(vec3(.018,.66,.88),vec3(.42,1.6,1.74),glow)*matrix;
    #include <opaque_fragment>
  `);
}

function finish(material, team) {
  const cache = materials[team];
  if (cache.has(material)) return cache.get(material);
  const m = material.clone();
  const color = palettes[team][m.name];
  if (color) m.color.set(color);
  m.metalness = Math.min(m.metalness, .08);
  if(m.name==='Glaze'||m.name==='Canvas')m.onBeforeCompile=paintwork;
  if (m.name === 'EyeLight') {
    m.onBeforeCompile = lightUp;
  } else if (m.name === 'Spark') {
    m.emissive.set('#ffffff');
    m.emissiveIntensity = .94;
  } else if (m.name === 'Visor') {
    m.roughness = .105;
    m.onBeforeCompile = glass;
  } else if (m.name !== 'Rubber') {
    m.roughness = m.name === 'Canvas' ? .68 : m.name === 'Glaze' ? .325 : .36;
  }
  if(m.name==='Citrus gold') {m.metalness=.50;m.roughness=.237;}
  if(m.name==='Glacier') {m.metalness=.19;m.roughness=.146;}
  if(m.name==='Sailor'||m.name==='Raspberry')m.roughness=.61;
  cache.set(material, m);
  return m;
}

export class Mochi {
  constructor(team = 0, local = false) {
    this.local=local;
    this.root = new T.Group();
    this.puppet = template.clone(true);
    this.root.add(this.puppet);
    this.parts = {};
    for (const name of ['BootL', 'BootR', 'Paw', 'Blaster', 'Coat', 'Eyes', 'Helmet']) {
      const node = this.puppet.getObjectByName(name);
      if (!node) throw new Error('Mochi part missing: ' + name);
      this.parts[name] = node;
    }
    const { Helmet, Eyes } = this.parts;
    Helmet.attach(Eyes);
    this.home = Object.fromEntries(Object.entries(this.parts).map(([key, node]) => [key, node.position.clone()]));
    this.puppet.traverse(node => {
      if (!node.isMesh) return;
      node.userData.base = node.material;
      node.castShadow = true;
      node.receiveShadow = true;
    });
    this.setTeam(team);
    this.kick = 0;
    this.bounce = 0;
    this.gunTip = new T.Vector3();
  }

  distanceModel(far){
    if(this.far===far)return;
    this.far=far;
    if(this.extra)this.extra.geometry=far?this.tipFar:this.tipNear;
    for(const part of this.lods)part.node.geometry=far?part.far:part.near;
  }

  setTeam(team) {
    if(this.far)this.distanceModel(false);
    this.far=false;
    this.lods=[];
    const previous=this.gun||0;
    this.extra?.removeFromParent();
    this.accessory?.removeFromParent();
    this.garment?.removeFromParent();
    this.team = team;
    this.puppet.traverse(node => {
      if (!node.isMesh) return;
      const variants = teamMeshes.get(node.geometry);
      if (variants) node.geometry = variants[team];
      const far=distanceMeshes.get(node.geometry);
      if(far)this.lods.push({node,near:node.geometry,far});
      node.material = finish(node.userData.base, team);
      if(this.local&&(node.parent===this.parts.Helmet||node.parent===this.parts.Coat)&&node.material.name==='Glaze'){
        const {tank,copy}=metered(node.material);
        this.meter=tank;
        node.material=copy;
      }
    });
    this.setGun(previous);
    if(this.accessory)this.parts.Helmet.add(this.accessory);
    this.setSuit(this.suit);
  }

  setHat(value) {
    this.accessory?.removeFromParent();
    this.hat=hatId(value);
    this.accessory=hats[this.hat]?.clone(true);
    if(!this.accessory)return;
    this.accessory.position.set(0,2.032-this.home.Helmet.y,.018);
    this.accessory.traverse(node=>{if(node.isMesh){node.castShadow=true;node.material=finish(node.material,this.team);}});
    this.parts.Helmet.add(this.accessory);
  }

  setSuit(value){
    this.garment?.removeFromParent();
    this.suit=suitId(value);
    for(const part of this.parts.Coat.children)if(part.material?.name==='Canvas')part.visible=!this.suit;
    this.garment=clothes[this.suit]?.clone(true);
    if(!this.garment)return;
    this.garment.position.copy(this.home.Coat).negate();
    this.garment.traverse(node=>{
      if(!node.isMesh)return;
      const variants=teamMeshes.get(node.geometry);
      if(variants)node.geometry=variants[this.team];
      node.castShadow=node.receiveShadow=true;
      node.material=finish(node.material,this.team);
    });
    this.parts.Coat.add(this.garment);
  }

  setGun(gun) {
    this.extra?.removeFromParent();
    this.gun=gun;
    this.extra=null;
    if(!gun)return;
    const p=this.home.Blaster;
    this.extra=nozzlePiece(gun,this.team);
    this.tipNear=this.extra.geometry;
    this.tipFar=distanceMeshes.get(this.tipNear);
    if(this.far)this.extra.geometry=this.tipFar;
    this.extra.position.set(-.612-p.x,.836-p.y,.949-p.z);
    this.parts.Blaster.add(this.extra);
  }

  animate(time, motion = {}) {
    const { BootL, BootR, Helmet, Paw, Blaster, Eyes } = this.parts;
    const { step = 0, speed = 0, grounded = true, pitch = 0, idle = false, diving = false } = motion;
    if(this.meter)this.meter.value=motion.rush?1:clamp((motion.ink??100)/100,0,1);
    this.puppet.visible = !diving;
    if (diving) return;
    const walk = Math.min(1, speed / 3);
    const stride=grounded?Math.sin(step)*walk:0;
    const rise=grounded?0:clamp((motion.vy||0)/9,-1,1);
    const tuck=grounded?0:1-.55*Math.abs(rise);
    const bob = Math.sin(time * 2.6);
    const blinkAt = (time + this.team * .6) % 4.9;
    const blink = Math.max(0,1-Math.abs(blinkAt-3.34)/.103,
      blinkAt>3.42 && idle ? 1-Math.abs(blinkAt-3.61)/.089 : 0);
    Eyes.scale.y = 1 - .96*blink;
    Eyes.position.x = idle ? .015*Math.sin(time*1.85) : 0;
    Eyes.position.y = this.home.Eyes.y + (idle ? .008*Math.sin(time*1.61) : clamp(pitch,-.44,.45)*.024);
    Eyes.scale.x = 1+blink*.045 + (motion.rush?.039:0);
    const lift=Math.abs(stride)*.057+(idle?.021:.014)*(1+bob);
    this.puppet.position.y=lift+this.bounce;
    this.puppet.rotation.z = -.075*stride-.11*tuck + (idle ? Math.sin(time * 1.75) * .031 : 0);
    this.puppet.rotation.x=walk*.138-(grounded?0:.106+rise*.19);
    Helmet.rotation.z = idle ? -.078 + .046 * Math.sin(time * 1.5) : -.04 * stride;
    Helmet.rotation.x = idle ? -.06 + bob * .018 : -pitch * .45;
    Helmet.rotation.y = idle ? Math.sin(time * .9) * .061 : 0;
    if(this.accessory){
      const sway=this.hat===1||this.hat===5?.104:.037;
      this.accessory.rotation.z=sway*(idle?.61*Math.sin(time*3.3):walk*Math.sin(step-.7));
      this.accessory.rotation.x=.05*walk*Math.cos(step*2);
    }
    for (const [side, boot] of [[1, BootL], [-1, BootR]]) {
      boot.rotation.z=idle?-this.puppet.rotation.z:0;
      boot.rotation.x=grounded?side*.74*stride:side*(.56+.32*tuck)+rise*.23;
      const plant=idle?lift+side*.235*this.puppet.rotation.z+.003:0;
      boot.position.y = this.home[side === 1 ? 'BootL' : 'BootR'].y + Math.max(0,side*stride*.122)+tuck*(side>0?.20:.11)-plant;
    }
    Paw.rotation.x=idle?-.09+bob*.08:.67*stride-.39*rise;
    const wave = Math.max(0, Math.sin(time * 1.17 - .68)) ** 4;
    Paw.rotation.z = idle ? .24 + wave * (1.20 + .29 * Math.sin(time * 14)) : .12+.81*tuck;
    Paw.position.z = this.home.Paw.z + (idle ? .155*wave : 0);
    Blaster.rotation.x = idle ? -.105 + bob * .045 : -clamp(pitch, -.48, .62) - this.kick * .26;
    Blaster.position.z = this.home.Blaster.z - this.kick * .11;
    if(this.extra)this.extra.position.z=.949-this.home.Blaster.z-this.kick*(this.gun===1?.036:.078);
  }

  followSlope(dx,dz) {
    // Rotate the terrain slope into the animated toy's local axes.
    const a=this.root.rotation.y,c=Math.cos(a),s=Math.sin(a);
    const across=dx*c-dz*s,forward=dx*s+dz*c;
    for(const boot of [this.parts.BootL,this.parts.BootR]) {
      boot.position.y+=clamp(boot.position.x*across+.038*forward,-.14,.14);
      boot.rotation.z=.50*Math.atan(across);
      boot.rotation.x-=.75*Math.atan(forward);
    }
  }

  nozzle() {
    const p = this.home.Blaster;
    return this.parts.Blaster.localToWorld(this.gunTip.set(-.612 - p.x, .836 - p.y, [.995,1.245,1.631][this.gun]-p.z));
  }
}
