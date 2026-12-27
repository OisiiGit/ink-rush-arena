import * as T from '../vendor/three.module.js';

// Render the 3D image in linear light. All controls, text and the reticle
// are drawn separately by the browser and stay at native screen resolution.
const vertexShader=`
  varying vec2 screenUV;
  void main(){
    screenUV=uv;
    gl_Position=vec4(position.xy,0.,1.);
  }
`;

const soften=`
  varying vec2 screenUV;
  uniform sampler2D source;
  uniform vec2 stride;
  void main(){
    vec2 s=stride;
    vec3 sum=texture2D(source,screenUV).rgb*4.;
    sum+=texture2D(source,screenUV+s).rgb+texture2D(source,screenUV-s).rgb;
    sum+=texture2D(source,screenUV+vec2(s.x,-s.y)).rgb;
    sum+=texture2D(source,screenUV+vec2(-s.x,s.y)).rgb;
    sum+=2.*(texture2D(source,screenUV+vec2(s.x,0.)).rgb+
             texture2D(source,screenUV-vec2(s.x,0.)).rgb+
             texture2D(source,screenUV+vec2(0.,s.y)).rgb+
             texture2D(source,screenUV-vec2(0.,s.y)).rgb);
    gl_FragColor=vec4(sum*(1./16.),1.);
  }
`;

const grade=`
  varying vec2 screenUV;
  uniform sampler2D frame;
  uniform sampler2D zBuffer;
  uniform sampler2D soft;
  uniform sampler2D halfSoft;
  uniform vec2 nearFar;
  uniform vec2 pixel;
  uniform vec4 lens;
  uniform float portraitFocus;
  uniform float blueHour;
  float depth(vec2 st){
    float r=texture2D(zBuffer,st).r;
    return (nearFar.x*nearFar.y)/(nearFar.y-r*(nearFar.y-nearFar.x));
  }
  vec3 viewPoint(vec2 st,float z) {
    return vec3((2.*st-1.+lens.zw)*lens.xy*z,-z);
  }
  // A short view-space contact pass. Reject unrelated foreground geometry
  // and use a fixed disc to keep the image stable as the camera moves.
  float contact(float z,out vec3 surfaceNormal){
    vec3 surf=viewPoint(screenUV,z);
    vec3 n=cross(dFdx(surf),dFdy(surf));
    n*=inversesqrt(max(dot(n,n),1.e-16));
    surfaceNormal=n;
    float reach=portraitFocus>0. ? .285 : .66;
    float radius=clamp(reach/(2.*z*lens.y*pixel.y),4.,54.);
    vec2 turn=vec2(.996,.088);
    float sum=0.;
    for(int i=0;i<12;i++) {
      float stepSize=float(i+1)/12.;
      vec2 q=screenUV+turn*pixel*max(1.7,stepSize*radius);
      vec3 v=viewPoint(q,depth(q))-surf;
      float r2=dot(v,v)+.00001;
      float angle=max(dot(n,v)*inversesqrt(r2)-.062,0.);
      sum+=angle*(1.-smoothstep(.0,reach*reach,r2));
      turn=mat2(-.73737,.67549,-.67549,-.73737)*turn;
    }
    return min(.48,sum*.115)*(1.-smoothstep(14.,37.,z));
  }
  // Only pixels tagged by the wet surface take this branch. Trace in eye
  // space against the resolved depth image. Screen edges and grazing misses
  // fade to the sky highlight already evaluated by the liquid shader.
  vec3 reflectTurf(vec3 color, float z, vec3 surfaceNormal, float amount) {
    vec3 p=viewPoint(screenUV,z);
    vec3 ray=reflect(normalize(p),surfaceNormal);
    float fade=(1.-smoothstep(13.,30.,z))*amount;
    if(ray.z>-.035 || fade<=.01)return color;
    float distanceAlong=.085;
    vec2 hit;
    float strength=0.;
    for(int i=0;i<15;i++) {
      float advance=.08+.056*float(i);
      distanceAlong+=advance;
      vec3 q=p+ray*distanceAlong;
      vec2 st=.5+.5*(q.xy/(-q.z*lens.xy)-lens.zw);
      if(min(st.x,st.y)<.002 || max(st.x,st.y)>.998)break;
      float delta=-q.z-depth(st);
      if(delta>.0 && delta<.19+advance*1.9) {
        hit=st;
        float edge=min(min(st.x,st.y),min(1.-st.x,1.-st.y));
        strength=smoothstep(.0,.075,edge)*(1.-smoothstep(1.,5.6,distanceAlong));
        break;
      }
    }
    if(strength<=.0)return color;
    vec3 reflected=mix(texture2D(frame,hit).rgb,texture2D(soft,hit).rgb,portraitFocus>0.?.89:.72);
    float fresnel=1.-clamp(dot(-normalize(p),surfaceNormal),0.,1.);
    vec3 tint=vec3(.37)+.67*color;
    float shine=portraitFocus>0. ? .17+.27*fresnel : .205+.235*fresnel;
    return mix(color,reflected*tint+color*.21,shine*strength*fade);
  }
  // Out-of-focus highlights should keep the size of the aperture. Reject
  // the in-focus subject on every tap to avoid a halo around the silhouette.
  vec3 defocus(vec3 centre,float z){
    float blur=clamp(1.-portraitFocus/max(portraitFocus,z-1.15),0.,1.);
    if(blur<.07)return centre;
    vec2 blade=vec2(.76,.65);
    float radius=clamp(.0067/pixel.y,2.7,11.)*blur;
    vec3 sum=centre*.34;
    float weight=.34;
    for(int i=0;i<14;i++) {
      vec2 tap=screenUV+blade*pixel*radius*sqrt((float(i)+.68)/14.);
      float w=smoothstep(portraitFocus+.90,portraitFocus+1.86,depth(tap));
      vec3 value=texture2D(halfSoft,tap).rgb;
      // Suppress isolated overexposed texels as the lens passes a lamp.
      sum+=min(value,vec3(4.4))*w;
      weight+=w;
      blade=mat2(-.73737,.67549,-.67549,-.73737)*blade;
    }
    vec3 disc=sum/weight;
    return mix(centre,disc,smoothstep(.03,.45,blur));
  }
  // Compress very bright glints as a colour, followed by a little film-like
  // desaturation. Independent channel clipping turns sunset clouds yellow.
  vec3 expose(vec3 c){
    c=max(c,vec3(0.));
    float y=dot(c,vec3(.2126,.7152,.0722));
    c=mix(vec3(y),c,.979);
    c*=.86+.194*smoothstep(.0,.196,y);
    float peak=max(max(c.r,c.g),c.b);
    if(peak>.52){
      float d=peak-.52;
      float shoulder=.52+.48*d/(d+.48);
      c*=shoulder/peak;
      c=mix(c,vec3(shoulder),1.-1./(1.+.331*d));
    }
    return c;
  }
  void main(){
    float z=depth(screenUV);
    vec4 sampleColor=texture2D(frame,screenUV);
    vec3 sharp=sampleColor.rgb;
    vec3 haze=texture2D(soft,screenUV).rgb;
    vec3 n;
    float ao=contact(z,n);
    if(sampleColor.a<.95) {
      sharp=reflectTurf(sharp,z,n,1.-sampleColor.a);
    }
    vec3 c=sharp*(1.-ao*vec3(1.,.88,.68));
    if(portraitFocus>0.)c=defocus(c,z);
    float high=max(haze.r,max(haze.g,haze.b));
    vec3 bloom=max(haze-vec3(.54),vec3(0.))*smoothstep(.62,1.72,high);
    c+=bloom/(1.+.39*high)*(.18+.18*blueHour);
    vec2 p=2.*screenUV-1.;
    float corners=dot(p,p);
    float falloff=1.-.16*smoothstep(.03,2.,corners);
    c=expose(c*falloff*mix(1.057,.99,blueHour));
    float grain=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711,.005837))))-.5;
    c+=grain*mix(.001,.008,smoothstep(.0,.38,c.g));
    gl_FragColor=vec4(c,1.);
    #include <colorspace_fragment>
  }
`;

export class Lens {
  constructor(renderer) {
    this.renderer=renderer;
    const gl=renderer.getContext();
    const hdr=!!gl.getExtension('EXT_color_buffer_float');
    const msaa=gl.getInternalformatParameter(gl.RENDERBUFFER,hdr?gl.RGBA16F:gl.RGBA8,gl.SAMPLES);
    const samples=Array.from(msaa||[]).filter(n=>n<=4).sort((a,b)=>b-a)[0]||0;
    const format=hdr ? {type:T.HalfFloatType} : {};
    this.frame=new T.WebGLRenderTarget(1,1,{...format,samples,
      depthTexture:new T.DepthTexture(1,1,T.UnsignedIntType)});
    this.small=new T.WebGLRenderTarget(1,1,{...format,depthBuffer:false});
    this.blurred=new T.WebGLRenderTarget(1,1,{...format,depthBuffer:false});
    this.blur=new T.ShaderMaterial({
      vertexShader,fragmentShader:soften,depthTest:false,depthWrite:false,
      uniforms:{source:{value:null},stride:{value:new T.Vector2()}}
    });
    this.final=new T.ShaderMaterial({
      vertexShader,fragmentShader:grade,depthTest:false,depthWrite:false,
      uniforms:{
        frame:{value:this.frame.texture},zBuffer:{value:this.frame.depthTexture},
        halfSoft:{value:this.small.texture},soft:{value:this.blurred.texture},nearFar:{value:new T.Vector2()},
        pixel:{value:new T.Vector2()},lens:{value:new T.Vector4()},
        portraitFocus:{value:0},blueHour:{value:0}
      }
    });
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),this.blur);
    this.quad.frustumCulled=false;
    this.camera=new T.OrthographicCamera(-1,1,1,-1,0,1);
    this.scene=new T.Scene();
    this.scene.add(this.quad);
  }
  resize(w,h) {
    this.frame.setSize(w,h);
    const x=Math.ceil(w/4),y=Math.ceil(h/4);
    this.small.setSize(x,y);
    this.blurred.setSize(x,y);
    this.final.uniforms.pixel.value.set(1/w,1/h);
  }
  draw(scene,camera,w=this.renderer.domElement.width,h=this.renderer.domElement.height) {
    const r=this.renderer;
    if(this.frame.width!==w||this.frame.height!==h)this.resize(w,h);
    const previous=r.getRenderTarget();
    const u=this.final.uniforms;
    const m=camera.projectionMatrix.elements;
    u.nearFar.value.set(camera.near,camera.far);
    u.lens.value.set(1/m[0],1/m[5],m[8],m[9]);
    u.portraitFocus.value=scene.userData.lobby?camera.position.z:0;
    u.blueHour.value=scene.userData.timeOfDay===2?1:0;
    try {
      r.setRenderTarget(this.frame);
      r.render(scene,camera);
      this.quad.material=this.blur;
      this.blur.uniforms.source.value=this.frame.texture;
      this.blur.uniforms.stride.value.set(1.47/w,1.47/h);
      r.setRenderTarget(this.small);
      r.render(this.scene,this.camera);
      this.blur.uniforms.source.value=this.small.texture;
      this.blur.uniforms.stride.value.set(4.71/w,4.71/h);
      r.setRenderTarget(this.blurred);
      r.render(this.scene,this.camera);
      this.quad.material=this.final;
      r.setRenderTarget(previous);
      r.render(this.scene,this.camera);
    } finally {
      if(r.getRenderTarget()!==previous)r.setRenderTarget(previous);
    }
  }
  dispose() {
    this.quad.geometry.dispose();
    this.blur.dispose();
    this.final.dispose();
    this.frame.dispose();
    this.small.dispose();
    this.blurred.dispose();
  }
}
