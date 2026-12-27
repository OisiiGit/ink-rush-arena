import * as T from '../vendor/three.module.js';
import { CameraHistory, PoseHistory, sampleOffset } from './temporal.js';
import { fullscreen, illuminate, resolve, downsample, finish } from './post.js';

const target=()=>new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false});
const uniform=value=>({value});
const pass=(fragmentShader,uniforms)=>new T.ShaderMaterial({
  vertexShader:fullscreen,fragmentShader,depthTest:false,depthWrite:false,uniforms
});

// WebGL 2 can light and capture the surface/velocity data in one geometry
// pass. Use temporal coverage instead of allocating three multisample MRTs.
export class Lens {
  static supported(renderer){
    const gl=renderer.getContext();
    return !!(gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float'))&&
      gl.getParameter(gl.MAX_DRAW_BUFFERS)>=3&&gl.getParameter(gl.MAX_COLOR_ATTACHMENTS)>=3;
  }
  constructor(renderer,finishes){
    this.renderer=renderer;
    this.finishes=finishes;
    this.frame=new T.WebGLRenderTarget(1,1,{
      type:T.HalfFloatType,count:3,depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)
    });
    const [color,surface,velocity]=this.frame.textures;
    color.name='Scene radiance + indirect specular';
    surface.name='Octahedral normal, roughness, metallic';
    surface.type=T.UnsignedByteType;
    velocity.name='Reprojection UV, old eye depth, specular response';
    for(const t of [surface,velocity])t.minFilter=t.magFilter=T.NearestFilter;
    this.lit=target();
    this.history=[target(),target()];
    this.bloom=[target(),target(),target()];
    this.read=0;
    this.poses=new PoseHistory();
    this.temporal=new CameraHistory();
    this.offset=new T.Vector2();
    this.original=new T.Matrix4();
    this.inverse=new T.Matrix4();
    this.common={
      pixel:uniform(new T.Vector2()),planes:uniform(new T.Vector2()),lens:uniform(new T.Vector4()),
      motionTex:uniform(velocity),backProject:uniform(new T.Matrix4()),jitterDelta:uniform(new T.Vector2()),
      phase:uniform(0),focus:uniform(0),valid:uniform(0)
    };
    this.light=pass(illuminate,{...this.common,sceneColor:uniform(color),
      depthTex:uniform(this.frame.depthTexture),surfaceTex:uniform(surface),
      solar:uniform(new T.Vector3()),premium:uniform(1)});
    this.resolve=pass(resolve,{...this.common,current:uniform(this.lit.texture),
      history:uniform(null),historyWeight:uniform(0),currentJitter:uniform(new T.Vector2())});
    this.blur=pass(downsample,{source:uniform(null),stride:uniform(new T.Vector2()),threshold:uniform(1)});
    this.final=pass(finish,{...this.common,clean:uniform(null),halo:uniform(this.bloom[0].texture),
      glow:uniform(this.bloom[1].texture),veil:uniform(this.bloom[2].texture),
      bloom:uniform(.16),shutter:uniform(0),sharpness:uniform(.42)});
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),this.light);
    this.quad.frustumCulled=false;
    this.camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
    this.scene=new T.Scene();
    this.scene.add(this.quad);
  }
  resize(w,h){
    for(const target of [this.frame,this.lit,...this.history])target.setSize(w,h);
    let scale=4;
    for(const t of this.bloom){
      t.setSize(Math.ceil(w/scale),Math.ceil(h/scale));
      scale*=2;
    }
    this.common.pixel.value.set(1/w,1/h);
    this.temporal.reset();
  }
  present(material,output){
    this.quad.material=material;
    this.renderer.setRenderTarget(output);
    this.renderer.render(this.scene,this.camera);
  }
  draw(scene,camera,w,h,dt,high,blurScale){
    const r=this.renderer,previous=r.getRenderTarget();
    const u=this.common,history=this.temporal,film=this.finishes.uniforms;
    const changed=this.frame.width!==w||this.frame.height!==h;
    if(changed)this.resize(w,h);
    camera.updateMatrixWorld();
    this.original.copy(camera.projectionMatrix);
    this.inverse.copy(camera.projectionMatrixInverse);
    const valid=history.accepts(scene,camera,w,h,dt);
    if(!valid)history.reset();
    this.valid=valid;
    const step=history.sequence%8+1;
    const offset=this.offset.set(valid?(sampleOffset(step,2)+.0546875)/w:0,valid?sampleOffset(step,3)/h:0);
    const m=camera.projectionMatrix.elements;
    const sky=scene.userData.timeOfDay||0;
    try{
      r.setRenderTarget(this.frame);
      if(changed){
        const gl=r.getContext();
        if(gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)return false;
      }
      // Camera projection (including an asymmetric lobby view offset) is
      // restored bit-for-bit before any gameplay or input code can use it.
      m[8]-=2*offset.x;m[9]-=2*offset.y;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      if(!valid)history.clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      film.clip.value.copy(history.clip);
      film.frame.value.set(1/w,1/h,1,step);
      u.valid.value=+valid;
      u.planes.value.set(camera.near,camera.far);
      u.lens.value.set(1/m[0],1/m[5],m[8],m[9]);
      u.phase.value=step;
      u.focus.value=scene.userData.lobby?camera.position.z:0;
      u.jitterDelta.value.subVectors(history.jitter,offset);
      u.backProject.value.multiplyMatrices(history.clip,camera.matrixWorld);
      this.light.uniforms.solar.value.copy(film.sun.value).transformDirection(camera.matrixWorldInverse);
      this.light.uniforms.premium.value=+high;
      this.poses.begin(scene,valid);
      // Pose capture has already updated the hierarchy. Skip Three's
      // second traversal without changing how the next pass sees the scene.
      const update=scene.matrixWorldAutoUpdate;
      scene.matrixWorldAutoUpdate=false;
      try{r.render(scene,camera);}
      finally{scene.matrixWorldAutoUpdate=update;}
      film.frame.value.z=0;
      this.present(this.light,this.lit);
      const write=1-this.read;
      const clean=this.history[write];
      this.resolve.uniforms.history.value=this.history[this.read].texture;
      this.resolve.uniforms.currentJitter.value.set(offset.x*w,offset.y*h);
      this.resolve.uniforms.historyWeight.value=Math.min(history.sequence/(history.sequence+1),
        Math.min(.924,Math.exp(-Math.max(.001,dt)*6.75)));
      this.present(this.resolve,clean);
      // Bloom and shutter are intentionally downstream of temporal AA.
      // Feeding them back into the next frame would leave light trails.
      let source=clean;
      for(let i=0;i<this.bloom.length;i++){
        const b=this.blur.uniforms;
        const spread=i===0?1.33:i===1?1.41:1.63;
        b.source.value=source.texture;
        b.threshold.value=i===0?[.99,.94,.72][sky]:0;
        b.stride.value.set(spread/source.width,spread/source.height);
        this.present(this.blur,this.bloom[i]);
        source=this.bloom[i];
      }
      const out=this.final.uniforms;
      out.bloom.value=[.165,.178,.246][sky];
      out.sharpness.value=valid?.66:.12;
      out.shutter.value=valid?blurScale*Math.min(.88,.0066/Math.max(dt,.001)):0;
      out.clean.value=clean.texture;
      this.present(this.final,previous);
      this.read=write;
      history.save(scene,camera,w,h,this.original,offset);
      this.sequence=history.sequence;
      return true;
    }finally{
      film.frame.value.z=0;
      camera.projectionMatrix.copy(this.original);
      camera.projectionMatrixInverse.copy(this.inverse);
      if(r.getRenderTarget()!==previous)r.setRenderTarget(previous);
    }
  }
  dispose(){
    this.temporal.reset();
    this.quad.geometry.dispose();
    for(const resource of [this.light,this.resolve,this.blur,this.final,this.frame,this.lit,...this.history,...this.bloom])resource.dispose();
  }
}
