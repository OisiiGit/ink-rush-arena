import * as T from '../vendor/three.module.js';
import { PALETTE, deckAt, SLAB, light as stage } from './court.js';

// One tube per jet. Vertices store tube coordinates rather than positions.
// All blasts and KOs share one mesh and a second pass for the thin pressure front.
const LIMIT=16;
function fountain(){
  const xyz=[],indices=[],steps=11,segments=7;
  for(let i=0;i<26;i++){
    const start=xyz.length/3;
    for(let j=0;j<=steps;j++)for(let k=0;k<segments;k++){
      xyz.push(i,j/steps,k*Math.PI*2/segments);
      if(j===steps)continue;
      const a=start+j*segments+k,b=start+j*segments+(k+1)%segments;
      indices.push(a,b,a+segments,b,b+segments,a+segments);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  geo.setIndex(indices);
  return geo;
}
function bothTeams(){
  return {mint:{value:new T.Color(PALETTE[0])},peach:{value:new T.Color(PALETTE[1])}};
}
const head=`
  uniform vec3 mint,peach;
  varying vec3 ink,eye,axis;
  varying vec2 phase;
`;
const jetVertex=head+`
  void main(){
    float i=position.x;
    float t=instanceColor.g;
    float seed=instanceColor.b;
    float g=fract(sin(i*135.1+seed*34.93)*182.41);
    float h=fract(sin(i*42.1-seed*13.23)*681.49);
    float a=2.39996*i+seed*6.28+.46*g;
    vec3 radial=vec3(cos(a),0.,sin(a));
    vec3 side=vec3(-radial.z,0.,radial.x);
    vec3 up=vec3(0.,1.,0.);
    float trail=position.y;
    float age=t*1.32;
    float u=clamp(age*(.2+.8*trail)+age*age*(1.-trail)*.66,0.,1.2);
    float high=mod(i,3.)<.5?1.:0.;
    float range=mix(2.95+1.36*g,.62+1.5*g,high);
    float height=1.03+1.12*h+high*1.18;
    float lift=4.*u*(1.-u);
    vec3 centre=radial*(range*u+.09)+up*height*lift+side*(g-.5)*lift*.38;
    vec3 tangent=normalize(radial*range+up*height*(4.-8.*u));
    vec3 broad=normalize(cross(tangent,side));
    vec3 norm=cos(position.z)*broad+sin(position.z)*side;
    float lip=.78+.47*smoothstep(.78,.89,trail);
    float taper=pow(max(.0,sin(trail*3.14159)),.31)*lip;
    float r=(.082+h*.171)*taper*(1.-smoothstep(.16,.87,t));
    r*=.91+.13*cos(8.1*trail+g*13.)+.076*sin(3.*position.z);
    vec4 pos=modelViewMatrix*instanceMatrix*vec4(centre+r*norm,1.);
    axis=normalMatrix*norm;
    eye=-pos.xyz;
    ink=mix(mint,peach,instanceColor.r);
    phase=vec2(t,trail);
    gl_Position=projectionMatrix*pos;
  }
`;
const jetFragment=head+`
  void main(){
    vec3 n=normalize(axis);
    vec3 v=normalize(eye);
    float edge=pow(1.-abs(dot(n,v)),2.34);
    vec3 R=reflect(-v,n);
    float lit=.77+.22*dot(n,normalize(vec3(.33,.76,.45)));
    float sun=pow(max(0.,dot(R,normalize(vec3(.24,.53,.65)))),24.);
    float sky=smoothstep(.015,.58,R.y);
    float foam=smoothstep(.82,.99,phase.y);
    vec3 c=ink*(lit+.12+sky*.26)+vec3(.76,.96,1.)*(edge*.47+.89*sun+.27*foam);
    float alpha=(1.-smoothstep(.37,.78,phase.x))*smoothstep(1.0,3.5,eye.z);
    gl_FragColor=vec4(c,alpha*.89);
    #include <colorspace_fragment>
  }
`;
const frontVertex=head+`
  void main(){
    float t=instanceColor.g;
    float seed=instanceColor.b;
    vec3 p=normal;
    float ripples=sin(p.x*9.+seed+4.*t)*cos(p.z*11.-t*6.)*cos(p.y*10.+seed);
    float r=.24+3.86*(1.-pow(max(0.,1.-t),3.5));
    vec3 balloon=p*(r+.112*ripples);
    balloon.y=balloon.y*.68+.11;
    vec4 pos=modelViewMatrix*instanceMatrix*vec4(balloon,1.);
    axis=normalMatrix*vec3(p.x,p.y*1.46,p.z);
    eye=-pos.xyz;
    ink=mix(mint,peach,instanceColor.r);
    phase=vec2(t,ripples);
    gl_Position=projectionMatrix*pos;
  }
`;
const frontFragment=head+`
  void main(){
    float t=phase.x;
    float silhouette=1.-abs(dot(normalize(eye),normalize(axis)));
    float rim=pow(clamp(silhouette+.092*phase.y,0.,1.),3.6);
    float life=1.-smoothstep(.092,.5,t);
    float alpha=(.031+rim*.84)*life*smoothstep(1.,3.4,eye.z);
    vec3 c=mix(ink*1.24,vec3(.93,1.,.93),rim*.63);
    gl_FragColor=vec4(c,alpha);
    #include <colorspace_fragment>
  }
`;

export class Surge {
  constructor(scene){
    const batch=(geo,vertexShader,fragmentShader,shell)=>{
      const m=new T.ShaderMaterial({vertexShader,fragmentShader,uniforms:bothTeams(),transparent:true,
        depthWrite:false,side:shell?T.FrontSide:T.DoubleSide,blending:shell?T.AdditiveBlending:T.NormalBlending});
      m.forceSinglePass=true;
      const mesh=new T.InstancedMesh(geo,m,LIMIT);
      mesh.frustumCulled=false;mesh.count=0;
      mesh.setColorAt(0,new T.Color());
      mesh.instanceColor.setUsage(T.DynamicDrawUsage);
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.renderOrder=shell?3:2;
      scene.add(mesh);
      return mesh;
    };
    this.jets=batch(fountain(),jetVertex,jetFragment,false);
    this.front=batch(new T.SphereGeometry(1,40,22),frontVertex,frontFragment,true);
    this.events=[];
    this.matrix=new T.Matrix4();
    this.state=new T.Color();
    this.light=new T.Vector4(0,0,0,0);
    this.lightColor=new T.Color();
    this.origin=new T.Vector3();
  }

  // Blend the nearest bright splash into materials already being drawn.
  // No point-light variants or shadow maps are created during a detonation.
  coat(shader){
    shader.uniforms.splashLight={value:this.light};
    shader.uniforms.splashRGB={value:this.lightColor};
    shader.fragmentShader='uniform vec4 splashLight; uniform vec3 splashRGB;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      if(splashLight.w>0.){
        vec3 lightDelta=splashLight.xyz+vViewPosition;
        float radius2=dot(lightDelta,lightDelta);
        float falloff=(1.-smoothstep(.15,18.,radius2))/(1.+.27*radius2);
        outgoingLight+=(.32+.68*diffuseColor.rgb)*splashRGB*falloff*splashLight.w;
      }
      #include <opaque_fragment>
    `);
  }

  emit(event){
    const {type,x,y,z,team,serial}=event;
    const size=type==='blast'?1:type==='pop'?.61:.54;
    const deck=deckAt(x,z);
    // Keep the tall columns under the overhead deck when it blocks the blast.
    const ceiling=deck&&!deck.ramp&&deck.y>y+.13?Math.max(.06,deck.y-SLAB-y):Infinity;
    const height=Math.min(size,ceiling/3.53);
    if(this.events.length===LIMIT)this.events.shift();
    this.events.push({x,y,z,size,height,team,seed:((serial||1)*.618034)%1,age:0,
      duration:type==='blast'?.81:.59});
  }
  update(dt,camera,reduced=false){
    this.light.w=0;
    let count=0,best=0;
    for(let j=this.events.length-1;j>=0;j--){
      const p=this.events[j];
      p.age+=dt;
      if(p.age>=p.duration||reduced){this.events.splice(j,1);continue;}
      const t=p.age/p.duration;
      const matrix=this.matrix.makeScale(p.size,p.height,p.size).setPosition(p.x,p.y,p.z);
      this.state.setRGB(p.team,t,p.seed);
      this.jets.setMatrixAt(count,matrix);
      this.front.setMatrixAt(count,matrix);
      this.jets.setColorAt(count,this.state);
      this.front.setColorAt(count,this.state);
      count++;
      const strength=p.size*Math.max(0,1-t*2.45)**2;
      this.origin.set(p.x,p.y+p.height,p.z).applyMatrix4(camera.matrixWorldInverse);
      const weight=strength/(4+this.origin.lengthSq());
      if(weight>best){
        best=weight;
        this.light.set(this.origin.x,this.origin.y,this.origin.z,strength*(stage===2?2.5:1.54));
        this.lightColor.set(PALETTE[p.team]);
      }
    }
    for(const mesh of [this.jets,this.front]){
      mesh.count=count;
      if(count)mesh.instanceMatrix.needsUpdate=mesh.instanceColor.needsUpdate=true;
    }
  }
  dispose(){this.jets.dispose();this.front.dispose();}
}
