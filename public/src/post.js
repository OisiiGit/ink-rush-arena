// These passes run on scene-linear HDR. Screen text, controls and the
// reticle are DOM layers and never enter the temporal buffers.
export const fullscreen=`
  varying vec2 st;
  void main(){st=uv;gl_Position=vec4(position.xy,0.,1.);}
`;

const film=`
  varying vec2 st;
  uniform vec2 pixel;
  uniform vec4 lens;
  uniform vec2 planes;
  uniform sampler2D motionTex;
  uniform mat4 backProject;
  uniform vec2 jitterDelta;
  uniform float focus;
  uniform float phase;
  uniform float valid;
  float luma(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
  vec3 pointAt(vec2 uv,float z){return vec3((uv*2.-1.+lens.zw)*lens.xy*z,-z);}
  vec2 projectTo(vec3 p){return .5+.5*(p.xy/(-p.z*lens.xy)-lens.zw);}
  float margin(vec2 uv){return min(min(uv.x,1.-uv.x),min(uv.y,1.-uv.y));}
  // Geometry without a tracked transform uses camera reprojection.
  // Ignore translation at infinity. Moving solids use per-vertex velocity.
  vec3 reproject(vec2 uv,float z){
    vec4 motion=texture2D(motionTex,uv);
    if(abs(motion.a)>.0)return motion.xyz;
    vec4 old=backProject*vec4(pointAt(uv,z),float(z<planes.y*.997));
    return vec3(.5+.5*old.xy/max(.001,old.w)-uv,z<planes.y*.997?old.w:planes.y);
  }
`;

export const illuminate=film+`
  uniform sampler2D sceneColor;
  uniform sampler2D depthTex;
  uniform sampler2D surfaceTex;
  uniform vec3 solar;
  uniform float premium;
  float depthAt(vec2 uv){
    float d=texture2D(depthTex,uv).x;
    return planes.x*planes.y/(planes.y-d*(planes.y-planes.x));
  }
  vec3 unpackAxis(vec2 q){
    vec2 xy=q*2.-1.;
    vec3 n=vec3(xy,1.-abs(xy.x)-abs(xy.y));
    n.xy-=clamp(-n.z,0.,1.)*mix(vec2(-1.),vec2(1.),step(vec2(0.),n.xy));
    return normalize(n);
  }
  float noiseAt(vec2 p){
    return fract(52.982*fract(dot(p,vec2(.06711056,.00583715)))+phase*.618034);
  }
  // Hemisphere integral with a world-space falloff. The low discrepancy
  // rotation changes with the subpixel sequence, then resolves in history.
  float visibility(vec3 p,vec3 n,float noise,out vec3 reflectedDiffuse){
    float reach=focus>.0?.34:.72;
    float radius=clamp(reach/(-2.*p.z*lens.y*pixel.y),3.,62.);
    vec2 axis=vec2(cos(noise*6.283185),sin(noise*6.283185));
    float sum=0.;
    vec3 irradiance=vec3(0.);
    float taps=mix(8.,14.,premium);
    for(int i=0;i<14;i++){
      if(float(i)>=taps)break;
      float ring=(float(i)+.62)/taps;
      vec2 uv=st+axis*pixel*(1.3+ring*ring*radius);
      vec3 v=pointAt(uv,depthAt(uv))-p;
      float d2=dot(v,v)+.00001;
      float wedge=max(0.,dot(n,v)*inversesqrt(d2)-.078);
      float form=wedge*max(0.,1.-d2/(reach*reach))*step(.0,margin(uv));
      sum+=form;
      // Reuse the same taps for one short diffuse bounce. A bright patch
      // of paint can tint the underside of a nearby shoe or a crate.
      if(premium>.5 && form>.043){
        vec3 emitter=unpackAxis(texture2D(surfaceTex,uv).rg);
        float front=max(.0,-dot(emitter,v)*inversesqrt(d2));
        vec3 incident=texture2D(sceneColor,uv).rgb;
        irradiance+=incident*(front*form)/(1.+.45*luma(incident));
      }
      axis=mat2(-.737369,.675490,-.675490,-.737369)*axis;
    }
    reflectedDiffuse=irradiance*(1.84/taps);
    return 1.-min(.48,1.87*sum/taps);
  }
  // Narrow gaps (shoe soles, handrails and cover edges) can be smaller
  // than one texel of the full sun shadow map. March towards the key.
  float penumbra(vec3 p,vec3 n,float noise){
    float facing=dot(n,solar);
    if(facing<.06||premium<.5)return 1.;
    float reach=focus>.0?.245:.67;
    float bias=max(.0035,-p.z*pixel.y*lens.y*1.26);
    vec3 start=p+n*bias;
    float shadow=0.;
    for(int i=0;i<7;i++){
      float t=(float(i)+.41+noise*.71)/7.25;
      vec3 v=start+solar*(reach*t*t+bias);
      vec2 uv=projectTo(v);
      if(margin(uv)<.0)break;
      float behind=-v.z-depthAt(uv);
      float hit=smoothstep(bias,2.7*bias,behind)*(1.-smoothstep(.048,.146+2.*bias,behind));
      shadow=max(shadow,hit*(1.-t*t));
    }
    return 1.-.30*shadow*smoothstep(.04,.44,facing);
  }
  // Trace against the physical shading normal. Only replace the IBL
  // specular lobe when a depth crossing is found. Its response comes from
  // the same split-sum GGX integral that shaded the surface.
  vec3 reflected(vec4 c,vec3 p,vec3 n,float rough,float metal,float brdf,float noise){
    float weight=(1.-smoothstep(.235,.515,rough))*(1.-smoothstep(13.,31.,-p.z));
    if(weight<.005||brdf<.007)return c.rgb;
    vec3 ray=reflect(normalize(p),n);
    float bias=max(.014,-p.z*pixel.y*lens.y*2.86);
    vec3 start=p+n*bias;
    float stepLen=(.052+bias)*mix(1.54,1.,premium);
    float t=stepLen*(.37+.63*noise),lo=0.;
    float gap=-1.;
    vec2 uv=vec2(0.);
    bool hit=false;
    int taps=premium>.5?20:12;
    for(int i=0;i<20;i++){
      if(i>=taps||t>10.5)break;
      vec3 q=start+ray*t;
      if(q.z>-.15)break;
      uv=projectTo(q);
      if(margin(uv)<.001)break;
      float dz=-q.z-depthAt(uv);
      if(dz>.0 && gap<.0 && dz<.13+stepLen*1.45){
        hit=true;
        break;
      }
      lo=t;
      gap=dz;
      stepLen*=1.204;
      t+=stepLen;
    }
    if(!hit)return c.rgb;
    for(int i=0;i<4;i++){
      float m=.5*(lo+t);
      vec3 q=start+ray*m;
      if(-q.z>depthAt(projectTo(q)))t=m;
      else lo=m;
    }
    vec3 q=start+ray*t;
    uv=projectTo(q);
    float z=depthAt(uv);
    weight*=1.-smoothstep(.043,.19+stepLen*.225,abs(-q.z-z));
    weight*=smoothstep(.0,.079,margin(uv))*(1.-smoothstep(4.,10.,t));
    weight*=smoothstep(bias*1.65,bias*5.0,t);
    vec3 hitNormal=unpackAxis(texture2D(surfaceTex,uv).rg);
    weight*=1.-smoothstep(.06,.43,dot(hitNormal,ray));
    float size=clamp(rough*rough*.56*t/(-q.z*pixel.y*lens.y),.0,8.);
    vec3 light=texture2D(sceneColor,uv).rgb*2.;
    float divisor=2.;
    if(size>.44){
      vec2 axis=vec2(cos(noise*6.283185),sin(noise*6.283185));
      for(int i=0;i<4;i++){
        vec2 tap=uv+pixel*axis*size;
        float w=1.-smoothstep(.04+.05*z,.16+.23*z,abs(depthAt(tap)-z));
        light+=texture2D(sceneColor,tap).rgb*w;
        divisor+=w;
        axis=vec2(-axis.y,axis.x);
      }
    }
    vec3 tint=mix(vec3(1.),clamp(c.rgb/(.001+luma(c.rgb)),vec3(.2),vec3(2.4)),metal);
    vec3 original=min(c.rgb*.95,max(.0,1.-c.a)*tint);
    vec3 glossy=light*(brdf/divisor)*tint;
    return c.rgb+weight*(glossy-original);
  }
  void main(){
    float z=depthAt(st);
    vec4 color=texture2D(sceneColor,st);
    vec4 data=texture2D(motionTex,st);
    vec3 lit=color.rgb;
    if(data.a>.0 && data.z>=.0 && z<45.){
      vec4 surface=texture2D(surfaceTex,st);
      vec3 n=unpackAxis(surface.xy),p=pointAt(st,z);
      float noise=noiseAt(gl_FragCoord.xy);
      vec3 indirect;
      float occ=visibility(p,n,noise,indirect)*penumbra(p,n,noise);
      lit=reflected(color,p,n,surface.z,surface.w,data.w,noise);
      float fade=1.-smoothstep(18.,45.,z);
      float shaded=fade*(1.-smoothstep(.93,3.8,luma(color.rgb)));
      vec3 diffuse=min(vec3(.94),color.rgb*1.14)*(1.-surface.w);
      lit*=vec3(1.)-vec3(1.,.94,.81)*((1.-occ)*shaded);
      lit+=diffuse*indirect*shaded;
    }
    gl_FragColor=vec4(clamp(lit,vec3(0.),vec3(48.)),z);
  }
`;

// Reconstruct in bounded luminance/chroma space. Rapid motion and a
// bright muzzle flash should not pull an old colour over a clean pixel.
export const resolve=film+`
  uniform sampler2D current;
  uniform sampler2D history;
  uniform float historyWeight;
  uniform vec2 currentJitter;
  vec3 encode(vec3 c){
    c/=1.+dot(c,vec3(.25,.5,.25));
    return vec3(dot(c,vec3(.25,.5,.25)),.5*(c.r-c.b),dot(c,vec3(-.25,.5,-.25)));
  }
  vec3 decode(vec3 v){
    vec3 c=vec3(v.x+v.y-v.z,v.x+v.z,v.x-v.y-v.z);
    return max(c,vec3(0.))/max(.01,1.-v.x);
  }
  vec3 catmull(vec2 uv){
    vec2 xy=uv/pixel;
    vec2 anchor=floor(xy-.5)+.5;
    vec2 f=xy-anchor;
    vec2 a=f*(-.5+f*(1.-.5*f));
    vec2 b=1.+f*f*(-2.5+1.5*f);
    vec2 c=f*(.5+f*(2.-1.5*f));
    vec2 d=f*f*(-.5+.5*f);
    vec2 w=b+c;
    vec2 centre=(anchor+c/w)*pixel;
    vec2 left=(anchor-1.)*pixel;
    vec2 right=(anchor+2.)*pixel;
    vec3 result=texture2D(history,centre).rgb*w.x*w.y;
    result+=texture2D(history,vec2(left.x,centre.y)).rgb*a.x*w.y;
    result+=texture2D(history,vec2(right.x,centre.y)).rgb*d.x*w.y;
    result+=texture2D(history,vec2(centre.x,left.y)).rgb*w.x*a.y;
    result+=texture2D(history,vec2(centre.x,right.y)).rgb*w.x*d.y;
    return max(vec3(.0),result/(w.x*w.y+w.x*(a.y+d.y)+w.y*(a.x+d.x)));
  }
  void main(){
    vec4 src=texture2D(current,st);
    vec3 v=reproject(st,src.a);
    vec2 motion=v.xy-jitterDelta;
    vec2 uv=st+motion;
    if(valid<.5||margin(uv)<.0||v.z<=.0){
      gl_FragColor=src;
      return;
    }
    // Preserve a thin foreground edge on sub-pixel pans. Reject the
    // history completely if none of the four texels has matching depth.
    vec2 at=(floor(uv/pixel-.5)+.5)*pixel;
    vec4 z=vec4(texture2D(history,at).a,texture2D(history,at+vec2(pixel.x,0.)).a,
                texture2D(history,at+vec2(0.,pixel.y)).a,texture2D(history,at+pixel).a);
    vec4 dz=abs(z-v.z);
    float closest=min(min(dz.x,dz.y),min(dz.z,dz.w));
    float limit=.013+.012*v.z;
    float speed=length(motion/pixel);
    float locked=1.-smoothstep(.075,.8,speed);
    if(closest>limit*2.&&locked<.01){
      gl_FragColor=src;
      return;
    }
    vec3 now=encode(src.rgb);
    vec4 reconstruction=vec4(0.);
    vec3 lo=now,hi=now,sum=vec3(0.),second=vec3(0.);
    for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
      vec3 a=encode(texture2D(current,st+vec2(float(x),float(y))*pixel).rgb);
      // Reconstruct at the unjittered pixel centre. Thin edges seen by
      // just one subpixel contribute coverage instead of a binary flash.
      vec2 distanceTap=vec2(float(x),float(y))-currentJitter;
      float cover=exp2(-3.65*dot(distanceTap,distanceTap));
      reconstruction+=vec4(a,1.)*cover;
      sum+=a;second+=a*a;
      lo=min(lo,a);hi=max(hi,a);
    }
    now=mix(now,reconstruction.xyz/reconstruction.w,.74+.22*locked);
    float fast=smoothstep(.18,19.,speed);
    vec3 avg=sum/9.;
    vec3 radius=sqrt(max(vec3(0.),second/9.-avg*avg))*mix(1.42,1.04,fast);
    const vec3 slack=vec3(.003,.002,.002);
    lo=max(lo,avg-radius)-slack;
    hi=min(hi,avg+radius)+slack;
    vec3 old=encode(catmull(uv));
    vec3 box=.5*(hi+lo);
    vec3 extent=.5*(hi-lo);
    vec3 d=abs((old-box)/extent);
    vec3 clipped=box+(old-box)/max(1.,max(d.x,max(d.y,d.z)));
    float reactive=smoothstep(.028,.19,length(old-clipped));
    // A stationary subpixel silhouette may have no depth hit last
    // frame. Its colour must still fit the current neighbourhood.
    float depthConfidence=max(locked*.895,1.-smoothstep(limit*.52,limit*2.,closest));
    float weight=historyWeight*depthConfidence*(1.-.31*fast)*(1.-.82*reactive);
    gl_FragColor=vec4(decode(mix(now,clipped,weight)),src.a);
  }
`;

// Separate the highlights before wide filtering. A soft knee prevents
// the dawn skyline and the little battery lamps from popping on and off.
export const downsample=`
  varying vec2 st;
  uniform sampler2D source;
  uniform vec2 stride;
  uniform float threshold;
  vec3 tap(vec2 uv){
    vec3 v=texture2D(source,uv).rgb;
    if(threshold<=.0)return v;
    float peak=max(v.r,max(v.g,v.b));
    float knee=.48*threshold;
    float k=clamp(peak-threshold+knee,.0,2.*knee);
    float light=max(peak-threshold,k*k/(4.*knee));
    return v*(light/max(.001,peak))/(1.+.126*light);
  }
  void main(){
    vec2 s=stride;
    vec3 c=4.*tap(st);
    c+=2.*(tap(st+vec2(s.x,0.))+tap(st-vec2(s.x,0.))+tap(st+vec2(0.,s.y))+tap(st-vec2(0.,s.y)));
    c+=tap(st+s)+tap(st-s)+tap(st+vec2(s.x,-s.y))+tap(st-vec2(s.x,-s.y));
    gl_FragColor=vec4(c/16.,1.);
  }
`;

export const finish=film+`
  uniform sampler2D clean;
  uniform sampler2D halo;
  uniform sampler2D glow;
  uniform sampler2D veil;
  uniform float bloom;
  uniform float shutter;
  uniform float sharpness;
  vec3 defocus(vec3 center,float z){
    float coc=1.-focus/max(focus,z-.97);
    if(coc<.038)return center;
    vec3 sum=center*.53;
    float weights=.53;
    vec2 axis=vec2(.71,.704);
    float radius=coc*clamp(.0083/pixel.y,2.9,13.);
    for(int i=0;i<16;i++){
      vec2 uv=st+pixel*axis*radius*sqrt((float(i)+.47)/16.);
      vec4 sampleTap=texture2D(clean,uv);
      float w=smoothstep(focus+.84,focus+1.67,sampleTap.a);
      sum+=min(sampleTap.rgb,vec3(4.))*w;
      weights+=w;
      axis=mat2(-.737369,.67549,-.67549,-.737369)*axis;
    }
    return mix(center,sum/weights,smoothstep(.038,.36,coc));
  }
  vec3 blurMotion(vec3 center,float z){
    vec3 v=reproject(st,z);
    if(v.z<=.0)return center;
    vec2 motion=(v.xy-jitterDelta)/pixel*shutter;
    // Keep the line of fire sharp. A short shutter leaves a clear silhouette
    // of opponents, even when turning quickly with the mouse or gyro.
    float radial=length((st-.5)/pixel)*pixel.y;
    float amount=mix(.082,1.,smoothstep(.036,.38,radial));
    float distancePx=min(length(motion)*amount,clamp(.0095/pixel.y,4.5,12.));
    if(distancePx<.68)return center;
    vec2 trail=normalize(motion)*pixel*distancePx;
    vec3 sum=center;
    float weights=1.;
    for(int i=1;i<=6;i++){
      float t=float(i)/6.;
      vec2 uv=st+trail*(t-.44);
      vec4 p=texture2D(clean,uv);
      float gate=1.-smoothstep(.026+.014*z,.09+.051*z,abs(z-p.a));
      float weight=gate*(1.-.73*abs(t*2.-1.));
      sum+=p.rgb*weight;
      weights+=weight;
    }
    return mix(center,sum/weights,smoothstep(.68,2.,distancePx));
  }
  vec3 detail(vec3 center){
    vec3 l=texture2D(clean,st-vec2(pixel.x,0.)).rgb;
    vec3 r=texture2D(clean,st+vec2(pixel.x,0.)).rgb;
    vec3 b=texture2D(clean,st-vec2(0.,pixel.y)).rgb;
    vec3 t=texture2D(clean,st+vec2(0.,pixel.y)).rgb;
    vec3 delta=center-.25*(l+r+b+t);
    vec3 low=min(center,min(min(l,r),min(b,t)));
    vec3 high=max(center,max(max(l,r),max(b,t)));
    float adaptive=sharpness/(1.+2.*luma(high-low));
    return clamp(center+delta*adaptive,low,high);
  }
  void main(){
    vec4 source=texture2D(clean,st);
    vec3 c=detail(source.rgb);
    if(focus>.0)c=defocus(c,source.a);
    else if(shutter>.0&&valid>.5)c=blurMotion(c,source.a);
    vec3 light=texture2D(halo,st).rgb*.33+texture2D(glow,st).rgb*.42+texture2D(veil,st).rgb*.25;
    vec2 p=st*2.-1.;
    c+=light*bloom;
    c*=1.-.119*smoothstep(.061,1.96,dot(p,p));
    gl_FragColor=vec4(max(c,vec3(0.)),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
    // Static sub-code-value dither after encoding, before the 8-bit canvas.
    float dither=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
    gl_FragColor.rgb+=(dither-.5)/255.;
  }
`;
