import * as T from '../vendor/three.module.js';
import { surfaces } from './radiance.js';
import { COLS, ROWS, PALETTE, light as stage } from './court.js';

// The simulation sends only the occupied cells. Reconstruct a liquid edge,
// a normal for the raised rim and little bubbles on the GPU at screen scale.
export function coatCourt(material, field, relief, cutAway) {
  material.userData.mappedSurface=true;
  const seconds={value:0};
  material.onBeforeCompile=shader=>{
    cutAway(shader);
    shader.uniforms.concrete={value:surfaces.apron};
    shader.uniforms.slopes={value:surfaces['apron-surface']};
    shader.uniforms.wear={value:surfaces.salt};
    shader.uniforms.inkField={value:field};
    shader.uniforms.wakes={value:relief};
    shader.uniforms.mintColor={value:new T.Color(PALETTE[0])};
    shader.uniforms.peachColor={value:new T.Color(PALETTE[1])};
    shader.uniforms.seconds=seconds;
    shader.uniforms.sunset={value:stage===1?1:0};
    shader.uniforms.evening={value:stage===2?1:0};
    shader.fragmentShader=`
      uniform sampler2D inkField,concrete,slopes,wear,wakes;
      uniform vec3 mintColor;
      uniform vec3 peachColor;
      uniform float seconds;
      uniform float sunset;
      uniform float evening;
      float hashPoint(vec2 p) {
        vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
        q+=dot(q,q.yzx+33.33);
        return fract((q.x+q.y)*q.z);
      }
    `+shader.fragmentShader;
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      #include <map_fragment>
      float cavity=diffuseColor.a;
      diffuseColor.a=1.;
      vec2 units=vec2(${COLS}.0,${ROWS}.0);
      vec2 p=vMapUv*units;
      // Sample the survey in metres. A second rotated octave breaks up
      // long stretches of repeated aggregate and controls the damp patches.
      vec2 metres=p*.25;
      vec2 slab=metres*.233;
      vec2 strata=mat2(.628,.778,-.778,.628)*metres*.079;
      vec3 weather=texture2D(wear,strata).rgb;
      vec3 mineral=texture2D(concrete,slab).rgb;
      vec3 bumps=texture2D(slopes,slab).rgb;
      float pit=texture2D(wear,metres*.33).r;
      float coarse=clamp(.45*weather.r+.43*pit+.14*weather.b,0.,1.);
      float stain=1.-smoothstep(.223,.513,coarse);
      float wetPatch=smoothstep(.50,.608,coarse+.067*weather.g);
      vec3 rock=min(vec3(1.82),mineral*vec3(4.69,6.54,9.37));
      vec3 tint=mix(vec3(1.),vec3(.98,.916,.808),stain*.72);
      float faded=step(.35,max(diffuseColor.r,max(diffuseColor.g,diffuseColor.b)));
      float sand=clamp((.13-mineral.g)*10.+.31*stain,0.,1.);
      diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.128,.145,.139),sand*faded*.84);
      diffuseColor.rgb*=rock*tint*(1.-.58*stain-.39*wetPatch);
      float phase=seconds*.86;
      vec2 distort=vec2(sin(p.y*1.87+p.x*.32+.24*sin(phase)),cos(p.x*1.86-p.y*.53));
      vec2 splinter=texture2D(wear,metres*.097).rg-vec2(.51,.241);
      vec2 warp=.112*distort+.075*vec2(sin(3.9*p.y),sin(3.4*p.x));
      vec2 uv=vMapUv+(warp+clamp(vec2(.73,1.86)*splinter,vec2(-.17),vec2(.17)))/units;
      vec2 dx=vec2(.71/units.x,0.);
      vec2 dz=vec2(0.,.71/units.y);
      vec2 mx=texture2D(inkField,uv-dx).rg,px=texture2D(inkField,uv+dx).rg;
      vec2 mz=texture2D(inkField,uv-dz).rg,pz=texture2D(inkField,uv+dz).rg;
      vec2 mask=texture2D(inkField,uv).rg*.40+.15*(mx+px+mz+pz);
      // Disconnected squeeze-out at the perimeter. Use a second, wider
      // stencil only in the unpainted pixels. Drops are anchored in world
      // space and never feed back into the territory simulation.
      float amount=mask.x+mask.y;
      vec2 fleckUV=p*1.412;
      vec2 fleckID=floor(fleckUV);
      vec2 fleckPos=fract(fleckUV)-.26-.48*vec2(hashPoint(fleckID),hashPoint(fleckID+16.));
      float fleckR=hashPoint(fleckID+122.);
      float fleckSize=.037+.175*pow(fleckR,3.);
      float widthAA=clamp(fwidth(fleckUV.x)*.45,.007,.15);
      vec2 stretch=vec2(.92+.24*sin(fleckID.x),1.09);
      float beadDist=length(fleckPos*stretch);
      float spatter=(1.-smoothstep(fleckSize-widthAA,fleckSize+widthAA,beadDist))*step(.36,hashPoint(fleckID+3.));
      if(amount<.64 && spatter>.001) {
        vec2 halo=texture2D(inkField,uv-2.02*dx).rg+texture2D(inkField,uv+2.02*dx).rg+
          texture2D(inkField,uv-2.02*dz).rg+texture2D(inkField,uv+2.02*dz).rg;
        vec2 sideDrop=halo.x>=halo.y?vec2(1.,0.):vec2(0.,1.);
        mask=mix(mask,sideDrop,spatter*smoothstep(.12,1.04,halo.x+halo.y));
      }
      float strength=mask.x+mask.y;
      float aa=clamp(fwidth(strength)*.61,.026,.29);
      float wetness=smoothstep(.413-aa,.413+aa,strength);
      float side=smoothstep(-.036,.036,mask.g-mask.r);
      float own=mix(mask.r,mask.g,side);
      vec2 selector=mix(vec2(1.,0.),vec2(0.,1.),side);
      vec2 slope=vec2(dot(mx-px,selector),dot(mz-pz,selector));
      float seam=1.-smoothstep(.024,.32,abs(mask.g-mask.r));
      float lip=1.-smoothstep(.44,.91,own);
      float meniscus=smoothstep(.43,.61,own)*(1.-smoothstep(.61,.88,own));
      vec3 impulse=texture2D(wakes,vMapUv).rgb-vec3(128./255.);
      vec2 crest=slope*(.66*lip-.093*meniscus)+impulse.xy*.97;
      crest+=fleckPos/max(.067,fleckSize)*spatter*.69*(1.-smoothstep(.3,.63,amount));
      vec2 wave=vec2(sin(p.x*.56+sin(p.y*.59)+phase),cos(p.y*.91-p.x*.28+phase*.81));
      vec3 soda=mix(mintColor,peachColor,side);
      float swirl=sin(p.x*.41+p.y*.33+wave.y*1.4)+sin(p.y*.6-wave.x*1.2);
      float ripples=.186*impulse.b+.144*(pit-.5)+.035*swirl+.027*(weather.r-.5);
      // Pigment absorbs more light along the thick rounded edge.
      vec3 absorption=exp(-(1.-soda)*(.081+.22*lip+.09*seam));
      vec3 liquid=soda*absorption*(.585+ripples-.134*lip-.071*seam+.036*evening);
      liquid+=vec3(.003,.007,.009)*smoothstep(.4,1.8,swirl);
      liquid*=.91+.064*smoothstep(.05,.18,mineral.r)+.066*weather.g;
      // Paired specular dots with a faint shadow imply trapped air.
      vec2 cell=floor(p*.61);
      float seed=hashPoint(cell);
      vec2 offset=fract(p*.61)-.23-.54*vec2(hashPoint(cell+1.),hashPoint(cell+3.));
      float r=(.026+.049*hashPoint(cell+9.))*(1.+.14*sin(seconds*2.+seed*356.));
      float fw=clamp(fwidth(p.x)*.28,.002,.085);
      vec2 bead=offset*vec2(.89,1.04);
      float bd=length(bead);
      float spot=(1.-smoothstep(r-fw,r+fw,bd))*step(.72,seed)*smoothstep(.51,.88,own);
      float sparkle=1.-smoothstep(.08*r,.54*r+fw,length(bead+vec2(.32,-.38)*r));
      float contour=smoothstep(.57*r,.96*r,bd);
      liquid+=spot*(vec3(.78,.83,.85)*sparkle+vec3(.14,.18,.19)*(1.-contour)-.20*contour*soda);
      liquid+=meniscus*(.019+.106*max(0.,dot(slope,vec2(-.59,.81))))*vec3(.77,.95,1.);
      diffuseColor.rgb*=1.-.235*smoothstep(.08,.50,strength);
      diffuseColor.rgb=mix(diffuseColor.rgb,liquid,wetness);
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
      #include <roughnessmap_fragment>
      float dry=mix(.88*bumps.z,.209+.16*bumps.z,wetPatch);
      roughnessFactor=mix(dry,.144+swirl*.017+.074*pit+.033*meniscus,wetness);
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <normal_fragment_maps>',`
      #include <normal_fragment_maps>
      vec2 profile=(bumps.xy-.5)*1.55;
      vec2 tilt=mix(profile,crest*1.06+wave*.047+distort*.016+profile*.087,wetness);
      normal=normalize(normal+mat3(viewMatrix)*vec3(tilt.x,0.,-tilt.y));
    `);
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      vec3 gaze=normalize(vViewPosition);
      float f=pow(1.-clamp(dot(gaze,normal),0.,1.),4.);
      // Clear liquid over dense pigment, reflecting the same source as the sky.
      vec3 spec=reflectedLight.directSpecular+reflectedLight.indirectSpecular;
      float strengthSpec=max(max(spec.r,spec.g),spec.b);
      vec3 highlight=spec/(1.+strengthSpec*.53);
      vec3 litInk=outgoingLight-spec+highlight*mix(vec3(1.),soda,.16)+liquid*(.027+.145*evening);
      #if defined(USE_ENVMAP) && defined(ENVMAP_TYPE_CUBE_UV)
        if(wetness>.0){
          vec3 sheen=getIBLRadiance(gaze,normal,.105+.021*swirl);
          litInk=mix(litInk,min(sheen,vec3(3.2)),.025+.324*f);
        }
      #endif
      litInk=mix(litInk,litInk*.684+liquid*.372,sunset);
      outgoingLight=mix(outgoingLight,litInk,wetness);
      outgoingLight*=mix(vec3(.19,.27,.41),vec3(1.),cavity);
      #include <opaque_fragment>
    `);
  };
  return seconds;
}
