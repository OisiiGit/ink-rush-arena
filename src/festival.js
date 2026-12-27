import * as T from '../vendor/three.module.js';
import { hash } from './court.js';
import { surfaces } from './radiance.js';
import { dockyard } from './dockyard.js';
import { waterbus } from './waterbus.js';

const black='#181f24', white='#e2e3df', steel='#909b9e', orange='#e46724', rope='#c1af8d';
const TAU=Math.PI*2;

function chain(t,a,b,r,sag,color=rope,span=17){
  let last=a;
  for(let i=1;i<=span;i++){
    const k=i/span;
    const p=a.map((v,j)=>v+(b[j]-v)*k-(j===1?4*sag*k*(1-k):0));
    t.beam(color,last,p,r);last=p;
  }
}

// A small moored boat. Each station defines the half beam and height of
// the sheer from the waterline. The coloured strakes follow the hull.
function yacht(Toys,paint){
  const group=new T.Group();
  const stations=[[-3.8,.87,.814],[-3.21,1.09,.76],[-1.84,1.225,.705],
    [-.43,1.26,.717],[1.5,1.09,.78],[2.96,.556,.912],[4.1,.012,1.07]];
  const profile=[[.0,-.44,black],[.79,-.23,black],[.91,.035,paint],
    [.939,.14,white],[.945,.176,paint],[.99,.862,white],[1,.95,black],[1,1,white],[0,1.008,white]];
  const position=[],color=[];
  for(const side of [-1,1])for(let i=1;i<stations.length;i++)for(let j=1;j<profile.length;j++){
    const ink=new T.Color(profile[j][2]);
    for(const [a,b] of [[i-1,j-1],[i,j-1],[i,j],[i-1,j-1],[i,j],[i-1,j]]){
      const [x,width,h]=stations[a], [q,k]=profile[b];
      position.push(x*(.902+.098*k),k*h,side*q*width);
      color.push(ink.r,ink.g,ink.b);
    }
  }
  const hull=new T.BufferGeometry();
  hull.setAttribute('position',new T.Float32BufferAttribute(position,3));
  hull.setAttribute('color',new T.Float32BufferAttribute(color,3));
  hull.computeVertexNormals();
  group.add(new T.Mesh(hull,new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.28,metalness:.17})));
  const t=new Toys();
  t.add('box',paint,-3.553,.35,0,.336,.67,1.61,0,0,.20);
  t.add('case',white,-.06,.829,0,3.12,.36,1.76);
  t.add('case','#223642',-.271,1.078,0,2.43,.27,1.64);
  t.add('case',white,-.271,1.216,0,2.6,.084,1.79);
  t.add('drum',steel,.46,4.9,0,.114,8.39,.131);
  t.add('drum',steel,-.93,2.06,0,.11,3.1,.115,0,0,Math.PI/2);
  t.add('strip',paint,-.996,2.23,0,2.996,.29,.236);
  t.add('box',steel,.46,5.58,0,.08,.06,2.51);
  t.beam(steel,[.46,9,0],[4.08,1,0],.018);
  t.beam(steel,[.46,9,0],[-3.68,.82,0],.014);
  t.beam(black,[.46,8.3,0],[-2.48,2.3,0],.015);
  for(const side of [-1,1]){
    t.beam(steel,[.46,9,0],[.46,5.58,side*1.24],.012);
    t.beam(steel,[.46,5.58,side*1.24],[.46,.762,side*1.2],.012);
    t.beam(black,[.46,5.6,side*1.24],[-.77,.72,side*1.2],.012);
    let previous;
    for(const [x,width,y] of stations){
      const top=[x,y+.435,side*width];
      t.beam(steel,[x,y,side*width],top,.018);
      if(previous)t.beam(steel,previous,top,.014);
      previous=top;
    }
    for(let i=-1;i<=1;i++){
      const x=i*1.23,z=1.255*side;
      t.add('box',white,x-.26,1.079,side*.824,.075,.299,.03);
      t.add('rod',black,x,.93,z,.013,.48,.013);
      t.add('ball',white,x,.517,z,.213,.625,.213);
      t.add('ball',paint,x,.775,z,.149,.139,.149);
    }
    t.add('rod',steel,-3.57,1.74,side*.786,.034,1.98,.034);
  }
  t.add('box',paint,-2.88,2.66,0,1.522,.06,1.72);
  t.add('box',white,-2.88,2.625,0,1.52,.042,1.73);
  t.add('ball',orange,.46,9.09,0,.13,.12,.13);
  const rig=t.build(false);
  rig.material.roughness=.42;
  group.add(rig);
  return group;
}

// Wood planks with dark, wet end grain, weathering and a worn safety line.
function jetty(scene,Toys){
  const floor=new T.MeshStandardMaterial({roughness:.56});
  floor.onBeforeCompile=shader=>{
    shader.uniforms.timber={value:surfaces.timber};
    shader.uniforms.woodMicro={value:surfaces['timber-surface']};
    shader.uniforms.wear={value:surfaces.salt};
    shader.vertexShader='varying vec3 deck;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      deck=(modelMatrix*vec4(position,1.)).xyz;
    `);
    shader.fragmentShader='varying vec3 deck; uniform sampler2D timber,woodMicro,wear;\n'+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      vec2 uvWood=deck.zx*vec2(.45,.32)+vec2(.041,.0);
      vec3 color=texture2D(timber,uvWood).rgb;
      vec3 grain=texture2D(woodMicro,uvWood).xyz;
      float salt=texture2D(wear,deck.xz*.25).r;
      float wash=texture2D(wear,deck.zx*.37).r;
      float wet=smoothstep(.438,.599,.59*wash+.41*salt);
      vec3 lumber=color*vec3(2.44,1.78,1.265)*(1.02-.38*wet);
      float border=1.-smoothstep(.047,.056,abs(deck.z+2.51));
      float scratches=1.-smoothstep(.30,.59,salt);
      vec2 mochi=deck.xz-vec2(0.,.024);
      float ring=1.-smoothstep(.022,.028,abs(length(mochi)-1.148));
      float breaks=step(.085,fract(atan(mochi.y,mochi.x)*1.91+.28));
      vec3 cream=vec3(.53,.52,.443);
      float glyph=max(border,ring*breaks);
      diffuseColor.rgb=mix(lumber,cream,glyph*(1.-scratches)*.61);
      diffuseColor.rgb*=.91+.28*(salt-.42);
    `).replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      roughnessFactor=mix(grain.z*.82,.205,wet);
    `).replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec2 d=(grain.xy-.5)*mix(1.24,.51,wet);
      normal=normalize(normal+mat3(viewMatrix)*vec3(d.y,0.,d.x));
    `).replace('#include <opaque_fragment>',`
      #include <opaque_fragment>
      gl_FragColor.a=1.-.87*wet*wet;
    `);
  };
  const deck=new T.Mesh(new T.PlaneGeometry(29,18),floor);
  deck.rotation.x=-Math.PI/2;deck.position.z=6.0;
  deck.receiveShadow=true;
  scene.add(deck);
  const t=new Toys();
  t.add('box','#443933',0,-.21,-2.7,29,.398,.65);
  t.add('box',steel,0,.004,-2.944,29,.019,.115);
  for(const x of [-9,-5.75,-2.72,2.77,5.95,9.24]) {
    const z=-2.822;
    t.add('drum','#564433',x,.087,z,.28,1.66,.28);
    t.add('drum',steel,x,.192,z,.296,.106,.296);
    t.add('drum','#493c30',x,.5,z,.29,.089,.29);
    t.add('drum','#a89c84',x,.923,z,.29,.044,.29);
    for(let i=0;i<4;i++)t.add('hoop',rope,x,.639+i*.045,z,.35,.35,.35,Math.PI/2);
    if(x!==-9){
      const px=x===-5.75?-9:x===-2.72?-5.75:x===2.77?-2.72:x===5.95?2.77:5.95;
      chain(t,[px,.697,z],[x,.697,z],.024,x===2.77?.48:.33);
    }
  }
  for(let i=-15;i<=15;i++){
    t.add('hex',steel,i*.43,.013,-2.94,.058,.02,.058);
  }
  const quay=t.build();
  quay.material.roughness=.6;
  quay.layers.enable(1);
  scene.add(quay);
}

function stadium(scene,Toys){
  const t=new Toys(), bulbs=new Toys();
  for(const i of [-1,1])for(const j of [-1,1]) {
    const x=i*17.8,z=j*19.9;
    t.add('case','#3c5358',x,-.61,z,2.33,1.78,2.33);
    t.add('drum','#dfbc6d',x,.27,z,.97,.57,.97);
    t.add('drum',steel,x,4.44,z,.306,8.22,.306);
    for(let r=0;r<4;r++) {
      t.add('drum',r%2?black:'#d99526',x,1.03+.38*r,z,.319,.381,.319);
      t.add('rod',black,x,3.34+r*1.119,z,.338,.05,.338);
    }
    const yaw=i*j*Math.PI*.22;
    const fixture=(w,h,d)=>[x+Math.cos(yaw)*w+Math.sin(yaw)*d,8.055+h,z+Math.cos(yaw)*d-Math.sin(yaw)*w];
    for(const y of [-.33,.33]){
      t.add('box',black,...fixture(0,y,0),3.37,.18,.21,0,yaw);
      for(const k of [-1.5,-.5,.5,1.5]){
        t.add('case',steel,...fixture(k*.821,y,-j*.208),.727,.566,.26,-j*.20,yaw);
        bulbs.add('box','#ffeac4',...fixture(k*.821,y-.027,-j*.338),.63,.456,.043,-j*.20,yaw);
      }
    }
    t.add('ball',orange,x,8.73,z,.18,.24,.18);
    for(let k=0;k<4;k++){
      const a=k*TAU/4;
      t.beam(steel,[x,.49,z],[x+Math.cos(a)*.86,.37,z+Math.sin(a)*.86],.059);
    }
  }
  const beams=t.build(false);
  beams.material.roughness=.42;beams.material.metalness=.38;
  const lamps=bulbs.build(false,true);
  scene.add(beams,lamps);
  const lights=[];
  for(const i of [-1,1])for(const j of [-1,1]){
    const light=new T.PointLight(j===1?0xffe4bc:0xbce1ff,184,25,2);
    light.position.set(i*17.8,8.04,j*19.9);
    lights.push(light);
  }
  return index=>{
    lamps.material.color.setScalar([.43,.76,2.94][index]);
    for(const light of lights)if(index===2)scene.add(light);else light.removeFromParent();
  };
}

export function marina(scene,Toys,lobby){
  if(lobby)jetty(scene,Toys);
  const lamps=lobby?null:stadium(scene,Toys);
  const quay=lobby?null:dockyard(scene,Toys);
  const liner=waterbus(scene,Toys,lobby);
  const spots=lobby?[[-7.3,-15,.43,1.04],[6.7,-24,-.7,.9],[-16,-30,1.15,.86]]:
    [[-14.2,-38,.5,1.06],[16,37,-.28,1.21],[26,-7,.97,.81],[-22,9,-1.27,1]];
  const fleet=spots.map(([x,z,angle,size],i)=>{
    const boat=yacht(Toys,['#194563','#913322','#294848','#3c5c72'][i]);
    boat.position.set(x,lobby?-.74:-1.54,z);
    boat.scale.setScalar(size);
    boat.traverse(o=>o.layers.enable(1));
    scene.add(boat);
    return {boat,angle,x,z,seed:hash(i,27)*13};
  });
  return {
    tick(t){
      liner.tick(t);
      for(const {boat,angle,x,z,seed} of fleet){
        boat.position.set(x+.127*Math.sin(t*.13+seed),(lobby?-.74:-1.54)+.074*Math.sin(1.42*t+seed),z+.122*Math.cos(t*.27+seed));
        boat.rotation.set(.039*Math.sin(t*1.06+seed),angle+.042*Math.sin(t*.31+seed),.014*Math.cos(t*1.63+seed),'YXZ');
      }
    },
    setTime(i){
      liner.setTime(i);
      quay?.(i);
      lamps?.(i);
    }
  };
}
