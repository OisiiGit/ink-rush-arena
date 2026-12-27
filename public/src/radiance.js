import * as T from '../vendor/three.module.js';

// All game scenes reuse the same texture objects. The visible sky keeps its
// full resolution; rough metal and the painted shell use a smaller PMREM.
const charts=['aster-day','aster-sunset','aster-night'];
const files=['apron','apron-surface','salt','timber','timber-surface'];
const textureURLs={
  'aster-day-mobile':new URL('../assets/harbour/aster-day-mobile.webp',import.meta.url),
  'aster-sunset-mobile':new URL('../assets/harbour/aster-sunset-mobile.webp',import.meta.url),
  'aster-night-mobile':new URL('../assets/harbour/aster-night-mobile.webp',import.meta.url),
  'aster-day':new URL('../assets/harbour/aster-day.webp',import.meta.url),
  'aster-sunset':new URL('../assets/harbour/aster-sunset.webp',import.meta.url),
  'aster-night':new URL('../assets/harbour/aster-night.webp',import.meta.url),
  'apron':new URL('../assets/harbour/apron.webp',import.meta.url),
  'apron-surface':new URL('../assets/harbour/apron-surface.webp',import.meta.url),
  'salt':new URL('../assets/harbour/salt.webp',import.meta.url),
  'timber':new URL('../assets/harbour/timber.webp',import.meta.url),
  'timber-surface':new URL('../assets/harbour/timber-surface.webp',import.meta.url)
};
const panoramas=[];
export const surfaces=Object.create(null);
const TAU=2*Math.PI;
let pending;

// Decode log radiance *before* the final 2x2 reduction so a hot lamp
// contributes its energy to a rough surface even when it is subpixel.
const radiance=Float32Array.from({length:256},(_,i)=>(2**(i/25.5)-1)/64);
export function filterRadiance(pixels,width){
  const linear=new Uint16Array(4*width*(width/2));
  const stride=8*width;
  let dst=0;
  for(let y=0;y<width/2;y++){
    const v=Math.PI/width;
    const areaA=Math.sin((y*2+.5)*v),areaB=Math.sin((y*2+1.5)*v);
    const a=.5*areaA/(areaA+areaB),b=.5-a;
    for(let x=0;x<width;x++){
      const offset=2*y*stride+x*8;
      for(let c=0;c<3;c++){
        const i=offset+c,j=i+stride;
        const value=a*(radiance[pixels[i]]+radiance[pixels[i+4]])+
          b*(radiance[pixels[j]]+radiance[pixels[j+4]]);
        linear[dst++]=T.DataUtils.toHalfFloat(value);
      }
      linear[dst++]=0x3c00;
    }
  }
  return linear;
}

function lightingMap(source,width){
  const canvas=document.createElement('canvas');
  const side=2*width;
  canvas.width=side;canvas.height=width;
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  const w=source.width,h=source.height;
  ctx.imageSmoothingQuality='high';
  ctx.drawImage(source,0,0,w,h*3/8,0,0,side,side*3/16);
  ctx.drawImage(source,0,h*3/8,w,h/2,0,side*3/16,side,side/16);
  ctx.drawImage(source,0,h*7/8,w,h/8,0,side/4,side,side/4);
  const linear=filterRadiance(ctx.getImageData(0,0,side,width).data,width);
  canvas.width=canvas.height=1;
  const t=new T.DataTexture(linear,width,width/2,T.RGBAFormat,T.HalfFloatType);
  t.mapping=T.EquirectangularReflectionMapping;
  t.colorSpace=T.LinearSRGBColorSpace;
  t.flipY=true;
  t.magFilter=t.minFilter=T.LinearFilter;
  t.needsUpdate=true;
  return t;
}

export function preparePort(renderer) {
  if(pending)return pending;
  const loader=new T.TextureLoader();
  const gl=renderer.getContext();
  const reflections=gl.getExtension('EXT_color_buffer_float')||gl.getExtension('EXT_color_buffer_half_float');
  const small=matchMedia('(pointer:coarse)').matches || renderer.capabilities.maxTextureSize<8192;
  const load=key=>loader.loadAsync(textureURLs[key].href);
  pending=Promise.all([
    ...files.map(async key=>{
      const t=await load(key);
      t.wrapS=t.wrapT=T.RepeatWrapping;
      t.anisotropy=key==='salt'?2:6;
      if(key==='apron'||key==='timber')t.colorSpace=T.SRGBColorSpace;
      surfaces[key]=t;
    }),
    ...charts.map(async(key,i)=>{
      const t=await load(small?key+'-mobile':key);
      t.wrapS=T.RepeatWrapping;
      const width=renderer.capabilities.maxTextureSize;
      if(width<t.image.width) {
        const c=document.createElement('canvas');
        c.width=width;c.height=width/8;
        c.getContext('2d').drawImage(t.image,0,0,c.width,c.height);
        t.image=c;
      }
      panoramas[i]={sky:t,env:reflections?lightingMap(t.image,small?512:1024):null};
    })
  ]);
  return pending;
}

export const solarHeading=[.735,.666,.6];
export const panoramaFront=(index,lobby)=>(lobby?[.303,.699,.495]:[.477,.584,.537])[index];
export function coastLight(scene,index,lobby){
  const tex=panoramas[index];
  const aim=panoramaFront(index,lobby);
  const turn=aim-.25;
  scene.environment=tex.env;
  scene.environmentRotation.set(0,TAU*turn,0);
  scene.environmentIntensity=[1.01,1.02,.84][index];
  return {tex:tex.sky,turn};
}

// Scene linear light in the 0..16 range, encoded into a compact WebP texture.
// The centre band keeps full 8K horizon detail. Latitude remapping mirrors
// the three ranges used by the packer and by lightingMap above.
export const skySample=`
  uniform sampler2D sky;
  uniform float turn;
  vec3 portSample(vec3 ray, float lod) {
    vec3 d=normalize(ray);
    float u=atan(d.z,d.x)*.159154943+.5+turn;
    float y=asin(clamp(d.y,-1.,1.))*.318309886;
    float v=.125+min(y,0.)*.25+clamp(y,0.,.125)*4.+max(y-.125,0.);
    // Use an angular footprint as well as the material's reflection
    // LOD. The panorama has a higher texel density near the horizon.
    vec2 chart=vec2(u,v);
    vec2 footprint=fwidth(chart);
    footprint.x=min(footprint.x,abs(1.-footprint.x));
    footprint*=vec2(textureSize(sky,0));
    float level=.5*log2(max(1.,dot(footprint,footprint)))-.39;
    vec3 enc=textureLod(sky,chart,max(lod,level)).rgb;
    return (exp2(enc*10.)-1.)/64.;
  }
`;

// Small fluctuations measured on scuffed painted metal are shared by every
// batch. Local coordinates keep the finish attached to moving parts.
export function weatherShader(shader,objectSpace=false){
  shader.uniforms.weatherTex={value:surfaces.salt};
  shader.vertexShader='varying vec3 buildPoint;varying vec3 buildNormal;\n'+shader.vertexShader;
  shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`
    #include <begin_vertex>
    buildPoint=position;
    buildNormal=normal;
  `);
  shader.fragmentShader=`
    varying vec3 buildPoint;
    varying vec3 buildNormal;
    uniform sampler2D weatherTex;
    vec3 coating(vec3 pos){
      vec3 axis=pow(abs(normalize(buildNormal)),vec3(6.));
      axis/=max(.001,dot(axis,vec3(1.)));
      return texture2D(weatherTex,pos.yz).rgb*axis.x+
             texture2D(weatherTex,pos.xz).rgb*axis.y+
             texture2D(weatherTex,pos.xy).rgb*axis.z;
    }
  `+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',`
    #include <color_fragment>
    vec3 dirt=coating(buildPoint*${objectSpace?'1.05':'0.276'});
    float salt=clamp((.49-dirt.r)*3.9,-.39,.97);
  `);
}
