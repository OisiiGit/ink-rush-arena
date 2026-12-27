import * as T from '../vendor/three.module.js';
import { hash } from './court.js';
import { skySample,solarHeading } from './radiance.js';

const uniforms=()=>({
  sky:{value:null}, turn:{value:0}, night:{value:0}, dusk:{value:0}, clock:{value:0}
});

// Both passes use exactly the same radiance at the far edge of the water.
// Shift the modelled shoreline just below eye level; the moving water
// fades into it in world metres, including at oblique camera headings.
const shoreLight=`
  ${skySample}
  uniform float night;
  uniform float dusk;
  float eyeHeight(){return .006;}
  vec3 distantCoast(vec3 d) {
    vec3 source=d;
    source.y+=eyeHeight();
    vec3 c=portSample(source,0.)*mix(.93,.42,night);
    vec3 sunset=normalize(vec3(sin((${solarHeading[1]}-.25-turn)*6.2831853),.085,-cos((${solarHeading[1]}-.25-turn)*6.2831853)));
    float cosine=max(0.,dot(d,sunset));
    c+=dusk*(vec3(2.,1.16,.49)*pow(cosine,3400.)+vec3(.16,.060,.017)*pow(cosine,150.));
    vec3 haze=mix(vec3(.37,.49,.62),vec3(.75,.44,.28),dusk);
    haze=mix(haze,vec3(.036,.059,.115),night);
    return mix(c,haze,.045*(1.-smoothstep(-.005,.097,d.y)));
  }
`;

export function skyDome() {
  const mesh=new T.Mesh(new T.SphereGeometry(165,40,24),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,fog:false,uniforms:uniforms(),
    vertexShader:`
      varying vec3 direction;
      void main(){
        direction=position;
        gl_Position=projectionMatrix*viewMatrix*vec4(position+cameraPosition,1.);
      }`,
    fragmentShader:`
      ${shoreLight}
      varying vec3 direction;
      void main(){
        gl_FragColor=vec4(distantCoast(normalize(direction)),1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  }));
  mesh.frustumCulled=false;
  mesh.renderOrder=-4;
  return mesh;
}

let seaMap;
function waveTexture() {
  if (!seaMap) {
    const n=256, tile=document.createElement('canvas');
    tile.width=tile.height=n;
    const ctx=tile.getContext('2d');
    const img=ctx.createImageData(n,n);
    const h=new Float32Array(n*n);
    const mix=(a,b,t)=>a+(b-a)*t;
    const blend=t=>t*t*(3-2*t);
    for(const [freq,gain] of [[5,.56],[11,.26],[23,.134],[47,.062]]) {
      const grid=new Float32Array(freq*freq);
      for(let i=0;i<grid.length;i++)grid[i]=hash(i,freq);
      for(let j=0;j<n;j++){
        const y=j*freq/n, iy=Math.floor(y), fy=blend(y-iy);
        const a=iy*freq,b=((iy+1)%freq)*freq;
        for(let i=0;i<n;i++){
          const x=i*freq/n, ix=Math.floor(x), fx=blend(x-ix), k=(ix+1)%freq;
          h[i+j*n]+=gain*mix(mix(grid[a+ix],grid[a+k],fx),mix(grid[b+ix],grid[b+k],fx),fy);
        }
      }
    }

    for(let j=0;j<n;j++)for(let i=0;i<n;i++) {
      const k=i+j*n;
      img.data[4*k]=128+1630*(h[j*n+(i+1)%n]-h[j*n+(i+n-1)%n]);
      img.data[4*k+1]=128+1630*(h[i+((j+1)%n)*n]-h[i+((j+n-1)%n)*n]);
      img.data[4*k+2]=h[k]*255;
      img.data[4*k+3]=255;
    }
    ctx.putImageData(img,0,0);
    seaMap=tile;
  }
  const waves=new T.CanvasTexture(seaMap);
  waves.wrapS=waves.wrapT=T.RepeatWrapping;
  waves.anisotropy=2;
  return waves;
}

export function waterPlane(lobby) {
  const waves=waveTexture();
  const material=new T.ShaderMaterial({
    defines:{MIRROR_SHORE:1},
    uniforms:{...uniforms(), priorClock:{value:0}, waves:{value:waves}, shore:{value:null}, mirror:{value:new T.Matrix4()}},
    vertexShader:`
      uniform float clock;
      varying vec3 surface;
      varying vec2 gradient;
      #ifdef MIRROR_SHORE
        uniform mat4 mirror;
        varying vec4 projection;
      #endif
      #ifdef PRIOR_WAVES
        uniform float priorClock;
        vec3 priorSurface;
      #endif
      // A deep-water gravity wave has angular frequency sqrt(g * k).
      void wave(inout vec3 p,vec2 seed,vec2 heading,float lengthM,float amp,float phase){
        float k=6.2831853/lengthM;
        float a=k*dot(heading,seed)-sqrt(9.81*k)*clock+phase;
        p.y+=amp*sin(a);
        p.xz+=.49*amp*cos(a)*heading;
        gradient+=k*amp*cos(a)*heading;
        #ifdef PRIOR_WAVES
          float oldPhase=a+sqrt(9.81*k)*(clock-priorClock);
          priorSurface.y+=amp*sin(oldPhase);
          priorSurface.xz+=.49*amp*cos(oldPhase)*heading;
        #endif
      }
      void main() {
        vec3 p=(modelMatrix*vec4(position,1.)).xyz;
        #ifdef PRIOR_WAVES
          priorSurface=p;
        #endif
        vec2 xz=p.xz;
        gradient=vec2(0.);
        wave(p,xz,vec2(.8,-.6),9.4,.065,1.3);
        wave(p,xz,vec2(.447,.894),5.32,.042,2.7);
        wave(p,xz,vec2(-.28,.96),3.65,.023,0.);
        surface=p;
        #ifdef PRIOR_WAVES
          priorPosition=previousClip*vec4(priorSurface,1.);
        #endif
        #ifdef MIRROR_SHORE
          projection=mirror*vec4(p,1.);
        #endif
        gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
        // The far water converges on the true horizon beyond the playable
        // depth range. Keep it just inside the far clipping plane.
        gl_Position.z=min(gl_Position.z,gl_Position.w*.999993);
      }`,
    fragmentShader:`
      ${shoreLight}
      uniform float clock;
      varying vec3 surface;
      varying vec2 gradient;
      uniform sampler2D waves;
      #ifdef MIRROR_SHORE
        uniform sampler2D shore;
        varying vec4 projection;
      #endif
      void main(){
        vec3 incident=surface-cameraPosition;
        float dist=length(incident);
        incident/=dist;
        vec2 xz=surface.xz;
        vec2 drift=vec2(.059,.097)*clock;
        vec2 curl=texture2D(waves,xz*.109-drift*.19).xy-.5;
        vec2 wave1=texture2D(waves,xz*vec2(.44,.56)+drift*.77+curl*.052).xy-.5;
        vec2 wave2=texture2D(waves,mat2(.78,-.62,.62,.78)*xz*1.84-drift*1.41+wave1*.071).xy-.5;
        float far=1.-smoothstep(18.,120.,dist);
        vec2 slope=(gradient+.18*curl+.18*wave1+.13*wave2)*(.27+.73*far);
        vec3 n=normalize(vec3(-slope.x,1.,-slope.y));
        vec3 ray=reflect(incident,n);
        ray.y=abs(ray.y)+eyeHeight();
        vec3 reflected=portSample(ray,1.15+1.59*(1.-far))*mix(.91,.5,night);
        #ifdef MIRROR_SHORE
          vec2 uv=projection.xy/projection.w*.5+.5;
          uv+=slope*.145;
          if(all(greaterThan(uv,vec2(.004)))&&all(lessThan(uv,vec2(.996)))){
            vec4 land=texture2D(shore,uv);
            float edge=min(min(uv.x,uv.y),min(1.-uv.x,1.-uv.y));
            reflected=mix(reflected,land.rgb,smoothstep(.004,.041,edge)*clamp(land.a,0.,1.));
          }
        #endif
        // Unpolarized dielectric Fresnel at an air / seawater interface.
        float ni=1.339;
        float ca=clamp(dot(n,-incident),.0,1.);
        float cb=sqrt(1.-(1.-ca*ca)/(ni*ni));
        float rs=(ca-ni*cb)/(ca+ni*cb);
        float rp=(ni*ca-cb)/(ni*ca+cb);
        float fresnel=.5*(rs*rs+rp*rp);
        vec3 deep=mix(vec3(.008,.071,.082),vec3(.047,.066,.075),dusk);
        deep=mix(deep,vec3(.002,.008,.017),night);
        deep*=.81+.32*curl.y+.43*dot(n,vec3(-.4,.32,.87));
        vec3 water=mix(deep,reflected,fresnel);
        float az=(mix(${solarHeading[0]},${solarHeading[1]},dusk)-.25-turn)*6.2831853;
        vec3 sun=normalize(vec3(sin(az),mix(1.04,.085,dusk),-cos(az)));
        float fire=max(0.,dot(sun,ray));
        water+=mix(vec3(1.),vec3(1.,.56,.24),dusk)*(1.-night)*
          (.14*pow(fire,270.)+4.5*pow(fire,1780.));
        if(dist>148.)water=mix(water,distantCoast(incident),smoothstep(148.,690.,dist));
        gl_FragColor=vec4(water,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  material.userData.ocean=true;
  const divisions=lobby?158:78;
  const plane=new T.PlaneGeometry(1,1,divisions,divisions);
  const pos=plane.getAttribute('position');
  const bend=q=>q*((lobby?17+Math.abs(q)*153:63+Math.abs(q)*107)+650*Math.abs(q)**16);
  for(let i=0;i<pos.count;i++)pos.setXY(i,bend(2*pos.getX(i)),bend(2*pos.getY(i)));
  const mesh=new T.Mesh(plane,material);
  mesh.rotation.x=-Math.PI/2;
  mesh.position.y=lobby?-.74:-1.54;
  material.addEventListener('dispose',()=>waves.dispose());
  return mesh;
}

// Render only the objects above the water. A separate sky lookup preserves
// small details on the waves, even with a low-resolution reflection target.
export function shoreReflection(scene,water,lobby) {
  const plane=water.position.y, reflected=new T.PerspectiveCamera();
  const small=!lobby||matchMedia('(pointer:coarse)').matches;
  const target=new T.WebGLRenderTarget(small?384:768,small?240:480);
  const look=new T.Vector3();
  const u=water.material.uniforms;
  u.shore.value=target.texture;
  let last=-Infinity,configured=false;
  const update=(time,renderer,camera,lite)=>{
    if(time>=last && time-last<(lobby?(lite?.6:.09):lite?.125:.048))return;
    last=time;
    if(!configured){
      const gl=renderer.getContext();
      if(gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float')){
        target.texture.type=T.HalfFloatType;
      }
      configured=true;
    }
    reflected.copy(camera,false);
    reflected.layers.set(1);
    reflected.position.y=2*plane-camera.position.y;
    camera.getWorldDirection(look);
    look.y=-look.y;
    reflected.lookAt(look.add(reflected.position));
    reflected.projectionMatrix.elements[9]*=-1;
    reflected.updateMatrixWorld();
    u.mirror.value.multiplyMatrices(reflected.projectionMatrix,reflected.matrixWorldInverse);
    const prev=renderer.getRenderTarget();
    const automatic=renderer.shadowMap.autoUpdate;
    const alpha=renderer.getClearAlpha();
    renderer.shadowMap.autoUpdate=false;
    renderer.setRenderTarget(target);
    renderer.setClearAlpha(0);
    try {
      renderer.render(scene,reflected);
    } finally {
      renderer.setClearAlpha(alpha);
      renderer.setRenderTarget(prev);
      renderer.shadowMap.autoUpdate=automatic;
    }
  };
  update.refresh=()=>{last=-Infinity;};
  water.material.addEventListener('dispose',()=>target.dispose());
  return update;
}
