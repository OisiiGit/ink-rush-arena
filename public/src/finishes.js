import * as T from '../vendor/three.module.js';

// A periodic height field in object space. Pack the signed tangent normal
// (RG), perceptual roughness (B) and cavity mask (A) in one linear texture.
// Using mipmaps keeps brushed lines and threads stable at a distance.
const finishes=new Map();
export function detailField(kind,size=256){
  const thread=kind==='thread',alloy=kind==='alloy';
  const height=new Float32Array(size*size),data=new Uint8Array(size*size*4);
  let seed=thread?1867:alloy?2451:3663;
  const noise=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296)-.5;
  // Cache separable harmonics. All three maps can be built on the client
  // without running trigonometric functions at every texel.
  const harmonic=fn=>Float32Array.from({length:size},(_,i)=>fn(2*Math.PI*i/size));
  const seam=harmonic(x=>Math.cos(16*x)),rib=harmonic(x=>Math.cos(32*x));
  const c3=harmonic(x=>Math.cos(3*x)),s3=harmonic(x=>Math.sin(3*x));
  const c11=harmonic(x=>Math.cos(11*x)),s11=harmonic(x=>Math.sin(11*x));
  const sArc=harmonic(x=>Math.sin(Math.sin(3*x))),cArc=harmonic(x=>Math.cos(Math.sin(3*x)));
  for(let y=0;y<size;y++){
    const v=2*Math.PI*y/size,line=noise(),mix=Math.sin(v*2);
    const p0=Math.sin(v*93),p1=Math.cos(v*93);
    const a0=.036*Math.cos(9*v)*Math.cos(mix),a1=.036*Math.cos(9*v)*Math.sin(mix);
    const c=Math.cos(v),s=Math.sin(v);
    for(let x=0;x<size;x++){
      const i=y*size+x;
      const cut=alloy?(line*.22+.034*(p0*cArc[x]+p1*sArc[x])):0;
      const fibres=thread?.25*seam[x]*seam[y]+.081*(rib[x]+rib[y]):0;
      const ripple=a0*s11[x]+a1*c11[x];
      const grain=noise();
      height[i]=cut+fibres+ripple+grain*(alloy?.066:thread?.18:.22);
      const rough=128+grain*92+height[i]*138+12*(c3[x]*c-s3[x]*s);
      data[i*4+2]=Math.max(0,Math.min(255,Math.round(rough)));
      data[i*4+3]=Math.round(255-87*Math.max(0,-height[i]));
    }
  }
  const sample=(x,y)=>height[((y+size)%size)*size+(x+size)%size];
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const dx=sample(x-1,y)-sample(x+1,y),dy=sample(x,y-1)-sample(x,y+1);
    const scale=127.5/Math.sqrt(dx*dx+dy*dy+1),j=(y*size+x)*4;
    data[j]=Math.round(127.5+dx*scale);
    data[j+1]=Math.round(127.5+dy*scale);
  }
  return data;
}

function texture(kind){
  if(!finishes.has(kind)){
    const map=new T.DataTexture(detailField(kind),256,256);
    map.name=kind+' / normal, roughness, cavity';
    map.wrapS=map.wrapT=T.RepeatWrapping;
    map.minFilter=T.LinearMipmapLinearFilter;
    map.magFilter=T.LinearFilter;
    map.generateMipmaps=true;
    map.anisotropy=2;
    map.needsUpdate=true;
    finishes.set(kind,map);
  }
  return finishes.get(kind);
}

function microStructure(shader,material){
  // Decks and liquid use their own surveyed slope/roughness or wave maps.
  if(material.userData.mappedSurface||material.name==='EyeLight'||material.name==='Spark')return;
  const packed=material.name==='Glaze',visor=material.name==='Visor';
  const fabric=material.name==='Canvas',metal=material.metalness>.4;
  const type=fabric?'thread':(metal||!material.name?'alloy':'polymer');
  shader.uniforms.grainField={value:texture(type)};
  if(packed)shader.uniforms.weaveField={value:texture('thread')};
  shader.uniforms.finishScale={value:new T.Vector3(
    fabric?9.5:packed?2.14:visor?1.45:.625,
    fabric?1.2:visor?.041:packed?.145:metal?.24:.36,
    fabric?.32:visor?.036:packed?.175:.31
  )};
  shader.vertexShader='varying vec3 grainPoint; varying vec3 grainAxis;\n'+shader.vertexShader.replace(
    '#include <project_vertex>',`
      grainPoint=position;
      grainAxis=normal;
      #include <project_vertex>
    `);
  shader.fragmentShader=`
    varying vec3 grainPoint;
    varying vec3 grainAxis;
    uniform sampler2D grainField;
    ${packed?'uniform sampler2D weaveField;':''}
    uniform vec3 finishScale;
    vec3 grainLookup(sampler2D atlas,vec3 p,vec3 w,out vec2 finishRA){
      vec4 sx=texture2D(atlas,p.yz),sy=texture2D(atlas,p.xz),sz=texture2D(atlas,p.xy);
      finishRA=sx.ba*w.x+sy.ba*w.y+sz.ba*w.z;
      return vec3(0.,2.*sx.rg-1.)*w.x+
        vec3(2.*sy.r-1.,0.,2.*sy.g-1.)*w.y+vec3(2.*sz.rg-1.,0.)*w.z;
    }
  `+shader.fragmentShader;
  shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`
    #include <normal_fragment_maps>
    vec3 planeWeight=grainAxis*grainAxis;
    planeWeight*=planeWeight;
    planeWeight/=max(dot(planeWeight,vec3(1.)),.0001);
    vec2 roughCavity;
    vec3 slopeDetail=grainLookup(grainField,grainPoint*finishScale.x,planeWeight,roughCavity);
    vec2 factor=finishScale.yz;
    ${packed?`
      if(varnish.b>.86){
        slopeDetail=grainLookup(weaveField,grainPoint*7.8,planeWeight,roughCavity);
        factor=vec2(1.04,.25);
      }else if(varnish.g>.5)factor=vec2(.24,.27);
    `:''}
    // Surface-gradient normal mapping. Differentiate in view space so the
    // local texture rotates with the skeleton, including mirrored instances.
    vec3 posX=dFdx(-vViewPosition),posY=dFdy(-vViewPosition);
    vec3 tangentX=cross(posY,normal),tangentY=cross(normal,posX);
    float detFine=dot(posX,tangentX);
    vec2 dh=vec2(dot(dFdx(grainPoint),slopeDetail),dot(dFdy(grainPoint),slopeDetail));
    vec3 gradientFine=(tangentX*dh.x+tangentY*dh.y)*(sign(detFine)/max(1.e-10,abs(detFine)));
    normal=normalize(normal+factor.x*gradientFine*inversesqrt(1.+dot(gradientFine,gradientFine)));
    roughnessFactor=clamp(roughnessFactor+factor.y*(roughCavity.x-.5),.052,1.);
    diffuseColor.rgb*=mix(.42,1.,roughCavity.y);
  `);
}

// The exponential vertical density is integrated analytically along the
// camera ray. The forward lobe follows the same sun as the HDR panorama.
function atmosphere(shader,uniforms){
  shader.uniforms.airLight=uniforms.sun;
  shader.uniforms.airMist=uniforms.air;
  shader.uniforms.airSun=uniforms.tint;
  shader.fragmentShader=`
    uniform vec3 airLight;
    uniform vec4 airMist;
    uniform vec3 airSun;
  `+shader.fragmentShader.replace('#include <fog_fragment>','').replace('#include <tonemapping_fragment>',`
    vec3 viewRay=-vViewPosition*mat3(viewMatrix);
    float airDistance=max(.01,length(viewRay));
    float riseAir=clamp(viewRay.y*.065,-2.,4.);
    float integral=abs(riseAir)<.002?1.-.5*riseAir:(1.-exp(-riseAir))/riseAir;
    float path=exp(-.065*max(-1.,cameraPosition.y))*integral*max(.0,airDistance-3.6);
    float hazeT=exp(-airMist.a*path);
    float solarCos=max(0.,dot(viewRay/airDistance,airLight));
    vec3 aerial=airMist.rgb+airSun*(.28*pow(solarCos,7.)+.62*pow(solarCos,64.));
    gl_FragColor.rgb=mix(aerial,gl_FragColor.rgb,hazeT);
    #include <tonemapping_fragment>
  `);
}

// Two extra attachments. View-space normals are octahedrally encoded in
// RG8. Motion is in UV units, with positive eye depth in metres. Store the
// previous depth, not the current depth, to reject disocclusions on dolly.
const attachments=`
  layout(location=1) out highp vec4 surfaceOut;
  layout(location=2) out highp vec4 motionOut;
`;

function output(shader,material,uniforms){
  const wave=material.userData.ocean;
  const solid=(material.isMeshStandardMaterial||material.isMeshBasicMaterial)&&!material.transparent&&material.colorWrite;
  let header=attachments;
  let write;
  if(solid||wave){
    shader.uniforms.previousClip=uniforms.clip;
    shader.uniforms.sampleFrame=uniforms.frame;
    if(wave)shader.vertexShader='#define PRIOR_WAVES\nuniform mat4 previousClip; varying vec4 priorPosition;\n'+shader.vertexShader;
    else shader.vertexShader=`
      #define PRIOR_POSE
      uniform mat4 previousClip;
      varying vec4 priorPosition;
      #ifdef USE_INSTANCING
        attribute mat4 priorInstance;
      #else
        attribute mat4 priorObject;
      #endif
    `+shader.vertexShader.replace('#include <project_vertex>',`
      #include <project_vertex>
      #ifdef USE_INSTANCING
        mat4 pose=priorInstance;
        mat4 currentPose=modelMatrix*instanceMatrix;
      #else
        mat4 pose=priorObject;
        mat4 currentPose=modelMatrix;
      #endif
      #ifndef PREVIOUS_VERTEX
        #define PREVIOUS_VERTEX transformed
      #endif
      vec4 oldWorld=pose[3][3]>.5 ? pose*vec4(PREVIOUS_VERTEX,1.) : currentPose*vec4(transformed,1.);
      priorPosition=previousClip*oldWorld;
    `);
    header+=`
      varying vec4 priorPosition;
      #define TEMPORAL_CAMERA
      uniform vec4 sampleFrame;
      vec2 encodeAxis(vec3 v){
        v/=max(.00001,abs(v.x)+abs(v.y)+abs(v.z));
        vec2 n=v.xy;
        if(v.z<0.)n=(1.-abs(n.yx))*mix(vec2(-1.),vec2(1.),step(vec2(0.),n));
        return .5+.5*n;
      }
    `;
    write=`
      vec2 previousUV=.5+.5*priorPosition.xy/max(.001,priorPosition.w);
      vec2 velocity=previousUV-gl_FragCoord.xy*sampleFrame.xy;
    `;
    if(wave||material.isMeshBasicMaterial){
      // A negative response marks emissive / planar-reflected pixels.
      // These have tracked velocity but do not receive another reflection.
      write+=`
        surfaceOut=vec4(.5,.5,1.,0.);
        motionOut=vec4(clamp(velocity,-2.,2.),min(220.,max(.0,priorPosition.w)),-1.);
      `;
    }else write+=`
      vec3 response=EnvironmentBRDF(normal,normalize(vViewPosition),material.specularColor,1.,material.roughness);
      float f0=dot(response,vec3(.2126,.7152,.0722));
      surfaceOut=vec4(encodeAxis(normal),clamp(material.roughness,.052,1.),metalnessFactor);
      motionOut=vec4(clamp(velocity,-2.,2.),max(.0,priorPosition.w),max(f0,.002));
      // The planar sea reflection renders to a single RGBA surface. Keep
      // alpha intact there and on the native, single-pass path.
      // Source-over alpha multiplies (1-alpha) by transmittance. Encoding
      // the complement preserves the specular term under soft footprints.
      if(sampleFrame.z>.5)gl_FragColor.a=1.-hazeT*dot(reflectedLight.indirectSpecular,vec3(.2126,.7152,.0722));
    `;
  }else if(material.transparent){
    // Alpha-blended spray, glows and contact decals keep the underlying
    // opaque data. Name sprites explicitly reject history and blur.
    write=material.isSpriteMaterial?`
      surfaceOut=vec4(.5,.5,1.,gl_FragColor.a);
      motionOut=vec4(0.,0.,-1000.,gl_FragColor.a);
    `:`
      surfaceOut=vec4(0.);
      motionOut=vec4(0.);
    `;
  }else{
    // Sky uses camera rotation only.
    write='surfaceOut=vec4(.5,.5,1.,0.);motionOut=vec4(0.);';
  }
  shader.fragmentShader=header+shader.fragmentShader.replace(/}\s*$/,write+'\n}');
}

// Keep each object's authored shader (seat colours, coat, ink waves, signs)
// in front of the shared physical finishing and output stages.
const patches=new WeakMap();
export function authoredShader(m){
  const installed=patches.get(m);
  return installed?.author||m.onBeforeCompile;
}
function bind(m,state){
  let patch=patches.get(m);
  if(!patch){
    const author=m.onBeforeCompile;
    const key=m.customProgramCacheKey();
    patch={author,extended:state.extended,uniforms:state.uniforms};
    patches.set(m,patch);
    m.onBeforeCompile=(shader,renderer)=>{
      author.call(m,shader,renderer);
      if(m.isMeshStandardMaterial){
        microStructure(shader,m);
        atmosphere(shader,patch.uniforms);
      }
      if(patch.extended)output(shader,m,patch.uniforms);
    };
    const layer=m.userData.mappedSurface?'mapped':m.name==='Glaze'?'paint':
      m.name==='Spark'||m.name==='EyeLight'?'emissive':'detail';
    m.customProgramCacheKey=()=>key+'/harbor/'+layer+(patch.extended?'/multi':'/direct');
    m.needsUpdate=true;
  }else if(patch.extended!==state.extended || patch.uniforms!==state.uniforms){
    patch.extended=state.extended;
    patch.uniforms=state.uniforms;
    m.needsUpdate=true;
  }
}

export class Finishes {
  constructor(){
    this.uniforms={
      frame:{value:new T.Vector4()},clip:{value:new T.Matrix4()},
      sun:{value:new T.Vector3()},tint:{value:new T.Vector3()},air:{value:new T.Vector4()}
    };
    this.visit=node=>{
      if(!node.material)return;
      if(Array.isArray(node.material))for(const m of node.material)bind(m,this);
      else bind(node.material,this);
    };
  }
  prepare(scene,extended,warmup=false){
    this.extended=extended;
    if(warmup)scene.traverse(this.visit);
    else scene.traverseVisible(this.visit);
    if(warmup)return;
    const u=this.uniforms,index=scene.userData.timeOfDay||0;
    const sun=scene.userData.keyLight;
    if(sun)u.sun.value.copy(sun.position).normalize();
    const color=scene.fog?.color;
    if(color)u.air.value.set(color.r,color.g,color.b,[.0054,.0064,.0056][index]);
    const glow=index===1?.48:index===2?.032:.29;
    if(sun)u.tint.value.set(sun.color.r,sun.color.g,sun.color.b).multiplyScalar(glow);
  }
}
