import {test} from 'node:test';
import assert from 'node:assert/strict';
import * as T from '../public/vendor/three.module.js';
import {detailField,Finishes,authoredShader} from '../public/src/finishes.js';
import {filterRadiance} from '../public/src/radiance.js';
import {CameraHistory,PoseHistory,sampleOffset} from '../public/src/temporal.js';
import {Lens} from '../public/src/lens.js';
import {Display} from '../public/src/studio.js';

const near=(a,b,error=.0001)=>assert(Math.abs(a-b)<error,a+' vs '+b);
const unit=()=>new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial());

test('encoded horizon lamps are filtered as linear radiance, with latitude weighting',()=>{
  const width=4,pixels=new Uint8Array(width*2*width*4);
  // One complete channel is white. Another contains a half-width stripe.
  // Only the top row contributes blue in the first output band.
  for(let y=0;y<width;y++)for(let x=0;x<width*2;x++){
    const p=(y*width*2+x)*4;
    pixels[p]=255;
    pixels[p+1]=x%2?255:0;
    pixels[p+2]=y===0?255:0;
  }
  const out=filterRadiance(pixels,width);
  assert.equal(out.length,width*width*2);
  const read=i=>T.DataUtils.fromHalfFloat(out[i]);
  near(read(0),1023/64,.01);
  near(read(1),1023/128,.01);
  near(read(2),1023/64/(2+Math.SQRT2),.01);
  near(read(3),1);near(read(18),0);
});

test('microfinish maps contain signed XY normals, roughness and cavities with stable seeds',()=>{
  const kinds=['polymer','alloy','thread'];
  const signatures=kinds.map(name=>{
    const data=detailField(name);
    assert.deepEqual(data,detailField(name));
    const min=[255,255,255,255],max=[0,0,0,0];
    for(let i=0;i<data.length;i++){
      min[i%4]=Math.min(min[i%4],data[i]);
      max[i%4]=Math.max(max[i%4],data[i]);
    }
    for(const k of [0,1])assert(min[k]<125&&max[k]>131);
    assert(max[2]-min[2]>60);
    assert(min[3]<250&&max[3]===255);
    return data.subarray(0,32).join(',');
  });
  assert.equal(new Set(signatures).size,3);
});

test('the eight subpixel samples have zero drift and stay within one pixel',()=>{
  for(const base of [2,3]){
    const sequence=Array.from({length:8},(_,i)=>sampleOffset(i+1,base)+(base===2?.0546875:0));
    near(sequence.reduce((a,b)=>a+b,0),0);
    assert.equal(new Set(sequence).size,8);
    assert(sequence.every(a=>Math.abs(a)<.5));
  }
});

test('history follows identities during compaction and rejects re-entry, teleport and duplicate meshes',()=>{
  const scene=new T.Scene(),pose=new PoseHistory();
  const local=unit(),mesh=new T.InstancedMesh(local.geometry,local.material,12);
  mesh.frustumCulled=false;scene.add(local,mesh);
  local.position.x=-4;mesh.position.x=2;
  function frame(ids,offsets){
    mesh.userData.poseKeys=ids;mesh.count=ids.length;
    offsets.forEach((x,i)=>mesh.setMatrixAt(i,new T.Matrix4().makeTranslation(x,0,0)));
    pose.begin(scene,true);
    return local.geometry.getAttribute('priorInstance').array;
  }
  const first=frame([12,29,41],[.2,.7,1.2]);
  assert.equal(first[15],0);
  local.position.x=-3.94;
  const second=frame([41,12],[1.25,.31]);
  assert.equal(first,second);
  near(second[12],3.2);near(second[28],2.2);
  near(local.geometry.getAttribute('priorObject').array[12],-4);
  const next=frame([41,29],[11,.8]);
  assert.equal(next[15],0);assert.equal(next[31],0);
  frame([],[]);assert.equal(frame([29],[.89])[15],0);
  scene.add(local.clone());
  pose.begin(scene,true);
  assert.equal(local.geometry.getAttribute('priorObject').array[15],0);
});

test('cuts invalidate TAA on scope, respawn, time, resize, tab suspension and large view changes',()=>{
  const scene=new T.Scene(),c=new T.PerspectiveCamera(58,1.64,.06,220);
  const h=new CameraHistory(),valid=()=>h.accepts(scene,c,1280,720,1/60);
  assert(!valid());
  c.updateMatrixWorld();
  h.save(scene,c,1280,720,c.projectionMatrix,new T.Vector2());
  assert(valid());
  c.rotation.y=.03;c.position.x=.11;assert(valid());
  c.rotation.y=1.52;assert(!valid());
  c.rotation.y=0;c.position.x=4;assert(!valid());
  c.position.x=0;c.fov=22;c.updateProjectionMatrix();assert(!valid());
  c.fov=58;c.updateProjectionMatrix();assert(valid());
  scene.userData.cut=1;assert(!valid());
  delete scene.userData.cut;scene.userData.timeOfDay=2;assert(!valid());
  delete scene.userData.timeOfDay;
  assert(!h.accepts(scene,c,720,1280,1/60));
  assert(!h.accepts(scene,c,1280,720,.3));
  assert(!h.accepts(new T.Scene(),c,1280,720,.01));
});

test('shared finishing preserves authored material hooks and native vs MRT program identity',()=>{
  const scene=new T.Scene(),object=unit();
  const effects=new Finishes();
  const hook=shader=>shader.tag='author';
  object.material.onBeforeCompile=hook;
  scene.add(object);
  const compile=extended=>{
    effects.prepare(scene,extended);
    const shader={vertexShader:'#include <project_vertex>',fragmentShader:'#include <normal_fragment_maps>\n#include <tonemapping_fragment>\n}',uniforms:{}};
    object.material.onBeforeCompile(shader);
    assert.equal(shader.tag,'author');
    assert.equal(authoredShader(object.material),hook);
    assert.equal(shader.uniforms.grainField.value.generateMipmaps,true);
    assert.equal((shader.fragmentShader.match(/vec3 grainLookup/g)||[]).length,1);
    assert.equal(shader.fragmentShader.includes('location=2'),extended);
    return object.material.customProgramCacheKey();
  };
  const first=compile(false),second=compile(true);
  assert.notEqual(first,second);assert.equal(compile(true),second);assert.equal(compile(false),first);
});

function setup(){
  let output=null;
  const visits=[];
  const scene=new T.Scene(),c=new T.PerspectiveCamera(36,16/9,.058,220);
  c.setViewOffset(1280,720,-250,10,1280,720);
  c.position.set(0,2.9,8);c.lookAt(0,1,0);
  scene.add(unit());
  const gl={FRAMEBUFFER_COMPLETE:1,checkFramebufferStatus:()=>1};
  const renderer={getRenderTarget:()=>output,setRenderTarget:t=>{output=t;},
    getContext:()=>gl,render:()=>visits.push(output)};
  const finishes=new Finishes();
  finishes.prepare(scene,true);
  const lens=new Lens(renderer,finishes);
  const draw=()=>lens.draw(scene,c,1280,720,1/60,true,1);
  return {scene,c,renderer,lens,draw,visits,gl};
}

test('two history targets never alias. Bloom and shutter cannot contaminate the next frame',()=>{
  const {renderer,c,draw,lens,visits}=setup();
  const before=c.projectionMatrix.clone(),inv=c.projectionMatrixInverse.clone();
  assert(draw());assert(!lens.valid);
  const first=lens.history[lens.read];
  assert.equal(lens.frame.textures.length,3);
  assert.equal(lens.frame.textures[1].type,T.UnsignedByteType);
  assert.equal(lens.frame.samples,0);
  assert.equal(lens.final.uniforms.shutter.value,0);
  assert.deepEqual(visits,[lens.frame,lens.lit,first,...lens.bloom,null]);
  assert.deepEqual(lens.bloom.map(t=>[t.width,t.height]),[[320,180],[160,90],[80,45]]);
  assert(draw());assert(lens.valid);
  assert.equal(lens.resolve.uniforms.history.value,first.texture);
  assert.notEqual(lens.history[lens.read],first);
  assert(lens.final.uniforms.shutter.value>0);
  assert(c.projectionMatrix.equals(before));assert(c.projectionMatrixInverse.equals(inv));
  assert.equal(renderer.getRenderTarget(),null);
  lens.dispose();
});

test('projection, HDR metadata and render target are restored after draw failure or unavailable MRT',()=>{
  const {renderer,c,draw,lens,gl}=setup();
  const before=c.projectionMatrix.clone(),inv=c.projectionMatrixInverse.clone(),prior={};
  renderer.setRenderTarget(prior);
  gl.checkFramebufferStatus=()=>0;
  assert.equal(draw(),false);assert.equal(renderer.getRenderTarget(),prior);
  gl.checkFramebufferStatus=()=>1;
  draw();
  renderer.render=()=>{throw Error('interrupted');};
  assert.throws(draw,/interrupted/);
  assert(c.projectionMatrix.equals(before));assert(c.projectionMatrixInverse.equals(inv));
  assert.equal(renderer.getRenderTarget(),prior);
  assert.equal(lens.finishes.uniforms.frame.value.z,0);
  lens.dispose();
});

test('touch auto, lightweight mode and operating system motion preferences keep gameplay clear',()=>{
  const screen=Object.assign(Object.create(Display.prototype),{touch:true,preset:0,hasHDR:true,still:{matches:false}});
  const scene=new T.Scene();
  assert(!screen.usesLens(scene));assert(!screen.motionAvailable());
  screen.preset=1;assert(screen.usesLens(scene));assert(screen.motionAvailable());
  screen.still.matches=true;assert(!screen.motionAvailable());
  screen.preset=2;assert(!screen.usesLens(scene));
  screen.touch=false;screen.preset=0;assert(screen.usesLens(scene));
  screen.hasHDR=false;assert(!screen.usesLens(scene));
});
