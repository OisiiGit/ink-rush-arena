import * as T from '../vendor/three.module.js';

// A small electric twin-hull passenger ferry. Stay outside the moorings and
// inside the breakwater. Local +X is the bow, +Z the starboard side.
const navy='#193445',foam='#ede8d8',black='#141d27',jade='#098484',orange='#ef662f';
function ferry(Toys){
  const solid=new Toys(),lights=new Toys(),root=new T.Group();
  const metal='#b3bbc2',glass='#204452';
  for(const side of [-1,1]){
    const z=1.43*side;
    solid.add('round',navy,-.94,.292,z,11.5,1.61,1.32);
    solid.add('ball',navy,4.43,.246,z,5.2,1.69,1.309);
    solid.add('round',jade,-.76,.683,z,11.901,.471,1.339);
    solid.add('ball',jade,4.49,.648,z,5.07,.54,1.363);
    solid.add('box',foam,-.836,.487,2.118*side,11.435,.088,.033);
    solid.add('ball',foam,4.24,.932,z,5.76,.517,1.436);
    // Rub rail, fold-away ladder and round life rings.
    solid.add('box',black,-.49,1.052,2.197*side,12.31,.123,.113);
    for(const x of [-5.68,-5.39])solid.add('rod',metal,x,.943,2.281*side,.056,1.154,.056);
    for(let i=0;i<4;i++)solid.add('box',metal,-5.532,.56+.261*i,2.295*side,.332,.052,.056);
    for(const x of [-4.3,3.5]){
      solid.add('hoop',orange,x,1.729,2.022*side,.786,.786,.686);
      for(const sign of [-1,1])solid.add('box',foam,x+sign*.344,1.729,2.022*side,.123,.128,.118);
    }
    // Panoramic saloon, framed doors and the tapered front windshield.
    for(let i=0;i<9;i++){
      const x=-4.18+i*1.004;
      const panel=i===0||i===7;
      solid.add('box',panel?jade:foam,x,1.984,1.91*side,1.006,1.686,.118);
      solid.add('box',glass,x,2.223,1.986*side,.849,.857,.056);
      solid.add('box',jade,x,1.47,1.986*side,1.008,.19,.053);
      if(i%3!==1)lights.add('box',i%3===2?'#ffd899':'#e5f8ff',x,2.231,2.026*side,.778,.724,.019);
      if(panel)solid.add('box',metal,x+.33,1.685,2.029*side,.061,.28,.046);
    }
    // Railings on the open stern and the upper viewing deck.
    for(const [a,b,h,d] of [[-6.35,-4.68,1.266,2.037],[-4.61,1.201,3.063,1.828],[4.435,6.21,1.286,1.816]]){
      for(const v of [.324,.681])solid.beam(metal,[a,h+v,side*d],[b,h+v,side*d],.026);
      const n=Math.ceil(b-a);
      for(let i=0;i<=n;i++)solid.add('rod',foam,a+i*(b-a)/n,h+.333,side*d,.049,.692,.049);
    }
    for(let k=0;k<5;k++)solid.add('box',k===1?orange:navy,-2.68+k*.7,3.49,1.257*side,.219,.694,.645);
    for(const x of [1.449,2.253,3.057,3.861]){
      solid.add('box',glass,x,3.984,1.598*side,.749,.653,.074);
      lights.add('box','#f6b763',x,3.766,1.644*side,.715,.058,.045);
    }
    solid.add('round',orange,-2.583,3.262,.551*side,2.455,.456,.881);
    for(let k=0;k<2;k++)solid.add('box',foam,-3.129+1.106*k,3.275,.551*side,.141,.493,.887);
    solid.add('box',navy,3.411,4.486,1.72*side,.368,.21,.169);
    lights.add('nut',side===1?'#33ffa4':'#ff503b',3.411,4.604,1.72*side,.135,.19,.139);
  }
  solid.add('case',foam,-.313,1.166,0,12.82,.27,4.449);
  solid.add('round',navy,-.082,2.808,0,9.56,.381,3.846);
  solid.add('case',foam,-.093,2.989,0,9.641,.2,4.192);
  solid.add('case',foam,-.166,1.579,0,9.422,.676,3.826);
  for(const side of [-1,1]){
    solid.add('box',glass,side*4.576-.066,2.27,0,.086,.826,3.756,0,0,side*.138);
    for(let k=-1;k<=1;k++)solid.add('box',foam,side*4.612-.07,2.27,k*.992,.094,.912,.072,0,0,side*.138);
  }
  solid.add('strip',foam,2.671,3.681,0,3.201,1.371,3.181);
  solid.add('box',glass,4.288,3.961,0,.094,.695,3.085,0,0,-.12);
  solid.add('box',jade,2.704,3.339,0,3.277,.169,3.243);
  solid.add('strip',foam,2.718,4.421,0,3.748,.215,3.653);
  solid.add('box',navy,2.721,4.551,0,2.947,.055,2.549);
  for(let i=0;i<5;i++)solid.add('box','#48626e',1.56+i*.57,4.588,0,.038,.024,2.51);
  for(const x of [-4.287,.769])solid.beam(metal,[x,3.016,0],[x+.173,5.823,0],.071);
  solid.add('nut',foam,.918,5.462,0,.563,.35,.563);
  solid.add('rod',navy,.964,5.859,0,.049,.746,.049);
  lights.add('nut','#fffde7',.956,6.241,0,.148,.177,.148);
  const body=solid.build(false),hot=lights.build(false,true);
  body.material.roughness=.337;body.material.metalness=.196;
  hot.material.color.setScalar(1.31);
  body.layers.enable(1);hot.layers.enable(1);
  root.add(body,hot);
  return {root,hot};
}

// Distances are in metres. The centre of the wake follows the path travelled
// by the stern over the last few seconds, with two spreading wave fronts.
function wash(radius){
  const geometry=new T.PlaneGeometry(1,1,27,8);
  const points=geometry.attributes.position,uv=geometry.attributes.uv;
  for(let i=0;i<points.count;i++){
    const t=uv.getX(i),length=1.5+t*22,span=(uv.getY(i)-.5)*(4+t*13),a=length/radius;
    points.setXYZ(i,-(radius-span)*Math.sin(a),.051,radius-(radius-span)*Math.cos(a));
  }
  const material=new T.ShaderMaterial({
    side:T.DoubleSide,transparent:true,depthWrite:false,
    uniforms:{clock:{value:0},tint:{value:new T.Color()}},
    vertexShader:`
      varying vec2 pos;
      void main(){
        pos=uv;
        gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);
      }
    `,
    fragmentShader:`
      varying vec2 pos;
      uniform float clock;
      uniform vec3 tint;
      void main(){
        float t=pos.x, y=2.*pos.y-1.;
        float a=abs(y)+sin(38.*y+clock*4.3+30.*t)*.037;
        float crest=smoothstep(.47,.84,a)*(1.-smoothstep(.84,.99,a));
        float swell=sin(76.*t-4.8*clock+28.*y)*cos(55.*y-19.*t+2.86*clock);
        float wash=crest*(.64+.32*swell)+(1.-smoothstep(.0,.93,a))*(.2+.116*swell);
        gl_FragColor=vec4(tint,wash*smoothstep(.0,.18,t)*(1.-smoothstep(.15,.96,t)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `
  });
  const mesh=new T.Mesh(geometry,material);
  return mesh;
}

export function waterbus(scene,Toys,lobby){
  const {root,hot}=ferry(Toys);
  const radius=lobby?49:53.5,trail=wash(radius),rig=new T.Group();
  rig.add(root,trail);scene.add(rig);
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  let origin;
  return {
    setTime(i){
      hot.visible=i!==0;
      trail.material.uniforms.tint.value.set(['#e5fcff','#e7c3a6','#607899'][i]);
    },
    tick(time){
      if(origin===undefined)origin=time;
      const t=reduced.matches?0:time-origin;
      const a=(lobby?-.881:-.414)+t*(lobby?.058:.083);
      rig.position.set(Math.sin(a)*radius,lobby?-.74:-1.54,-Math.cos(a)*radius);
      rig.rotation.y=-a;
      root.position.y=.044*Math.sin(1.394*t);
      root.rotation.set(.02*Math.cos(t*1.27),0,.012*Math.cos(t*.83));
      trail.material.uniforms.clock.value=t%1200;
    }
  };
}
