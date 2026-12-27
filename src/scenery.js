import * as T from '../vendor/three.module.js';
import { marina } from './festival.js';
import { skyDome, waterPlane, shoreReflection } from './horizon.js';
import { coastLight,weatherShader,solarHeading,panoramaFront } from './radiance.js';

const TAU=Math.PI*2;
// Bake stage decorations into a single draw call per material, independent of object count.
const primitives = new Map();
function shape(type) {
  if (primitives.has(type)) return primitives.get(type);
  const create = {
    box: () => new T.BoxGeometry(),
    nut: () => new T.SphereGeometry(.5, 9, 6),
    bead: () => new T.SphereGeometry(.5, 6, 4),
    rod: () => new T.CylinderGeometry(.5,.5,1,8),
    pennant: () => new T.ConeGeometry(.52,1,3),
    case: () => new T.RoundedBoxGeometry(1,1,1,1,.024),
    strip: () => new T.RoundedBoxGeometry(1,1,1,1,.059),
    hex: () => new T.CylinderGeometry(.5,.5,1,6),
    tire: () => new T.TorusGeometry(.383,.117,10,32),
    disc: () => new T.CylinderGeometry(.5,.5,1,96),
    round: () => new T.RoundedBoxGeometry(1, 1, 1, 1, .112),
    ball: () => new T.SphereGeometry(.5, 16, 10),
    drum: () => new T.CylinderGeometry(.5, .5, 1, 24),
    cap: () => new T.CylinderGeometry(.34, .5, 1, 20),
    cone: () => new T.ConeGeometry(.5, 1, 20),
    hoop: () => new T.TorusGeometry(.445, .055, 8, 36)
  };
  const g = create[type]();
  primitives.set(type, g);
  return g;
}

export class Toys {
  constructor() { this.pieces = []; }

  add(type, color, x, y, z, w, h, d, rx = 0, ry = 0, rz = 0) {
    const primitive = shape(type);
    const g = primitive.index ? primitive.toNonIndexed() : primitive.clone();
    g.clearGroups();
    g.deleteAttribute('uv');
    const rgb = new T.Color(color);
    const count = g.attributes.position.count;
    const flat = new Float32Array(count * 3);
    for(let i=0;i<count;i++){
      flat[i*3]=rgb.r;
      flat[i*3+1]=rgb.g;
      flat[i*3+2]=rgb.b;
    }
    g.setAttribute('color', new T.BufferAttribute(flat, 3));
    g.scale(w, h, d);
    g.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, ry, rz, 'YXZ')));
    g.translate(x, y, z);
    this.pieces.push(g);
  }

  beam(color, a, b, radius) {
    const p = new T.Vector3(...a), q = new T.Vector3(...b);
    const axis = q.clone().sub(p);
    const length = axis.length();
    const rotation = new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0), axis.normalize());
    this.add('rod', color, 0, 0, 0, radius * 2, length, radius * 2);
    const mid = p.add(q).multiplyScalar(.5);
    this.pieces.at(-1).applyQuaternion(rotation).translate(mid.x, mid.y, mid.z);
  }

  build(cast = true, unlit = false) {
    const g = T.mergeGeometries(this.pieces);
    for (const p of this.pieces) p.dispose();
    this.pieces.length = 0;
    const m = unlit ? new T.MeshBasicMaterial({vertexColors:true}) :
      new T.MeshStandardMaterial({vertexColors:true,roughness:.72});
    const mesh = new T.Mesh(g, m);
    mesh.castShadow = cast;
    mesh.receiveShadow = cast;
    return mesh;
  }
}

// Painted steel with a rough, salty waterline and scuffs along the edges.
export function marineCoat(shader) {
  weatherShader(shader);
  shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
    #include <roughnessmap_fragment>
    vec3 flecks=coating(buildPoint*.745+vec3(.19,.03,.8));
    float acid=clamp((dirt.g-.253)*9.,0.,1.);
    float grime=clamp(salt*.72+.34*acid+.93*(.49-flecks.r),-.08,.75);
    vec3 nW=normalize(buildNormal);
    float face=max(0.,nW.y);
    float heel=(1.-smoothstep(-.13,.31,buildPoint.y))*.38;
    float patina=smoothstep(.295,.377,dirt.g)*.59;
    patina=max(patina,.56*smoothstep(.345,.435,flecks.g));
    vec3 iron=mix(vec3(.21,.20,.175),vec3(.176,.061,.016),grime);
    diffuseColor.rgb=mix(diffuseColor.rgb,iron,patina);
    diffuseColor.rgb*=max(.17,1.-grime*.68-heel+.065*face+(.269-dirt.b)*.98);
    diffuseColor.rgb+=vec3(.033,.024,.018)*smoothstep(.54,.62,dirt.r);
    roughnessFactor=clamp(.33+grime*.36+.29*dirt.b+heel,.21,.87);
  `).replace('#include <metalnessmap_fragment>',`
    #include <metalnessmap_fragment>
    float matte=length(diffuseColor.rgb);
    metalnessFactor=.16+.43*patina+.18*step(.2,matte);
  `);
}

export function addCoast(scene,lobby) {
  scene.userData.lobby=lobby;
  const sky=skyDome(), water=waterPlane(lobby);
  scene.add(sky,water);
  scene.fog=new T.Fog('#b7ccda',lobby?8:20,lobby?125:354);
  const port=marina(scene,Toys,lobby);
  const mirror=shoreReflection(scene,water,lobby);
  const run=(time,renderer,camera,lite=false)=>{
    const ocean=water.material.uniforms;
    ocean.priorClock.value=ocean.clock.value;
    sky.material.uniforms.clock.value=ocean.clock.value=time;
    port.tick(time);
    if(renderer)mirror(time,renderer,camera,lite);
  };
  run.refresh=()=>mirror.refresh();
  run.setTime=mode=>{
    run.refresh();
    const {tex,turn}=coastLight(scene,mode,lobby);
    scene.userData.timeOfDay=mode;
    for(const o of [sky,water]){
      const u=o.material.uniforms;
      u.sky.value=tex;
      u.turn.value=turn;
      u.dusk.value=+(mode===1);
      u.night.value=+(mode===2);
    }
    scene.fog.color.set(['#b7ccda','#dba889','#414e76'][mode]);
    port.setTime(mode);
  };
  return run;
}

// The key follows the azimuth of the sun in each HDR panorama. After dark
// the four tall floodlights around the floating court take its place.
export function lighting(scene,lobby) {
  const sun=new T.DirectionalLight();
  sun.castShadow=true;
  scene.userData.keyLight=sun;
  const span=lobby?3.02:28;
  Object.assign(sun.shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:.12,far:lobby?30:140});
  const small=matchMedia('(pointer:coarse)').matches;
  const resolution=small?(lobby?1024:1536):(lobby?1536:2048);
  sun.shadow.mapSize.set(resolution,resolution);
  sun.shadow.bias=lobby?-.000078:-.00016;
  sun.shadow.normalBias=lobby?.004:.017;
  const fill=new T.HemisphereLight(0xf2f8ff,0xffe0c0);
  const bounce=new T.DirectionalLight();
  const rim=new T.DirectionalLight();
  scene.add(fill,sun,sun.target,rim,bounce);
  for(const source of [fill,sun,rim,bounce])source.layers.enable(1);
  sun.setTime=index=>{
    const day=index===0,night=index===2;
    const az=TAU*(solarHeading[index]-panoramaFront(index,lobby));
    const p=night?new T.Vector3(-.83,1.18,.51):new T.Vector3(Math.sin(az),day?1.054:.23,-Math.cos(az));
    sun.position.copy(p.normalize().multiplyScalar(lobby?12:62));
    sun.color.set([0xfff3df,0xffb367,0xadcaff][index]);
    sun.intensity=[3.04,2.82,lobby?2.24:1.63][index];
    fill.color.set([0xc0d9ff,0xc3cbec,0x98baff][index]);
    fill.groundColor.set([0xd3bda1,0xe09b78,0xb396b8][index]);
    fill.intensity=(scene.environment?.405:1.33)*(night?.96:1.);
    bounce.position.set(-3.9,4.4,6.9);
    bounce.color.set([0xfff9f5,0xe6f0ff,0xe2eaff][index]);
    bounce.intensity=lobby?[.69,1.33,.95][index]:[.19,.72,.74][index];
    rim.position.set(5.2,3.4,-6);
    rim.color.set(night?0x7dc8ff:0xcfdffc);
    rim.intensity=night?1.26:lobby?.50:day?.085:.26;
  };
  return sun;
}
