// Architecture beyond the playable rail. The two sides share a silhouette,
// with a large landmark on the left and a low service dock to its right.
// All parts are welded into the existing vertex-coloured prop batch.
const steel='#3a5664',iron='#172a38',milk='#e9e6cf',chrome='#afc0cb',sea='#209097',
  amber='#ffb72c',pearl='#fbfbef',red='#c94632',glass='#285468',gold='#cd8020';
const tau=Math.PI*2;
export function venueDetails(t,signs,place){
  if(place.mode<0)return;
  const hue=place.accent,lit=place.light===2?'#f9d475':'#7acadb';
  for(const s of [1,-1]){
    const yaw=s>0?0:Math.PI;
    const P=(x,y,z)=>[x*s,y,z*s];
    const add=(type,c,x,y,z,w,h,d,rx=0,ry=0,rz=0)=>t.add(type,c,...P(x,y,z),w,h,d,rx,yaw+ry,rz);
    const box=(...a)=>add('box',...a);
    const rod=(...a)=>add('rod',...a);
    const cyl=(...a)=>add('drum',...a);
    const link=(c,a,b,r)=>t.beam(c,P(...a),P(...b),r);
    const tube=(x,z,y,h,r,c)=>{
      cyl(c,x,y+h*.5,z,r*2,h,r*2);
      for(const u of [.05,.92])cyl(chrome,x,y+h*u,z,r*2+.091,.13,r*2+.091);
    };
    const ring=(c,x,y,z,d,rx=0,rz=0)=>add('hoop',c,x,y,z,d,d,d*.66,rx,0,rz);
    const sign=(x,y,z,w)=>signs.add(4+place.light,...P(x,y,z),w,w*.41,yaw);
    const frame=(x,y,z,w,h,colour)=>{
      box(iron,x,y,z,w+.19,h+.17,.23);box(colour,x,y,z+.14,w,h,.09);
      for(const i of [-1,0,1])box(steel,x+i*w*.32,y,z+.197,.048,h,.039);
      box(chrome,x,y-.5*h,z+.202,w+.25,.083,.18);
    };
    const dome=(x,y,z,r,c)=>add('ball',c,x,y,z,r*2,r*1.3,r*2);
    // The sail line and boardwalk are kept clear directly behind each spawn.
    const X=-10,Z=-31;
    box(steel,X,-.19,Z,10.3,1.85,6.47);
    box(chrome,X,.74,Z,10.5,.23,6.62);
    for(let i=-2;i<=2;i++)cyl(iron,X+i*2,-.22,Z+3.25,.55,2.74,.55);
    box(hue,X,.91,Z+3.23,10.2,.18,.2);
    for(const side of [-1,1]){
      const x=side*17.32,z=-7.9;
      box(steel,x,-.49,z,2.92,1.65,11.27);
      box(chrome,x,.39,z,3.12,.21,11.44);
      for(const k of [-1,1]){
        rod(iron,x,.96,z+k*4.86,.18,4.17,.18);
        cyl(hue,x,3.84,z+k*4.86,.42,1.71,.42);
        cyl(milk,x,4.84,z+k*4.86,.34,.39,.34);
      }
    }
    switch(place.mode){
      case 0:{ // Striped canvas awnings, citrus crates and a peel-shaped sign.
        const orange=(x,y,z,d)=>{
          add('drum','#ec8210',x,y,z,d,.32,d,Math.PI/2);
          add('drum','#ffe9af',x,y,z+.171,d*.88,.033,d*.88,Math.PI/2);
          add('drum','#ffaf15',x,y,z+.199,d*.77,.031,d*.77,Math.PI/2);
          for(let i=0;i<4;i++)box(pearl,x,y,z+.222,.052,d*.827,.036,0,0,i*tau/8);
          add('nut','#189048',x-.31*d,y+.49*d,z,d*.52,d*.18,.32,0,0,-.43);
        };
        box('#f1b94b',X,3,Z,9.74,4.2,5);
        for(const k of [-1,1])frame(X+k*2.32,3.16,Z+2.5,3.48,2.45,glass);
        for(let i=-7;i<=7;i++){
          const c=i%2?milk:hue;
          box(c,X+i*.684,5.02,Z+1.05,.687,.18,5.39,.26);
          add('strip',c,X+i*.684,4.19,Z+3.64,.692,.57,.146);
        }
        orange(X,7.11,Z+1.86,4.15);
        for(const [x,z] of [[-17.19,-6.9],[17.19,-9.2]]){
          for(let i=-2;i<=2;i++)box(i%2?hue:milk,x,3.69,z+.96*i,3.38,.22,.96,0,0,-Math.sign(x)*.18);
          for(const k of [-1,1]){
            rod(steel,x,2.07,z+k*2.05,.135,3.14,.135);
            box('#946031',x,1.11,z+k*1.04,2.1,1.2,1.84);
            for(let j=-1;j<=1;j++)add('nut',j?amber:'#61a53c',x-Math.sign(x)*.48,1.84,z+k*1.04+j*.53,.54,.58,.52);
          }
        }
        break;
      }
      case 1:{ // Brick sawtooth roof and banded stacks.
        for(const [x,z,w] of [[X,Z,9.65],[17.98,-7.9,4.1]]){
          const brick='#9c4535';
          box(brick,x,4,z,w,6.4,5);
          for(let k=0;k<8;k++)box(k===6?milk:'#bb6551',x,1.42+k*.794,z,w+.08,.086,5.11);
          for(let j=-1;j<=1;j++){
            frame(x+j*w*.31,4.25,z+2.56,w*.23,2.79,glass);
            box(steel,x+j*w*.33,7.65,z,w*.389,.24,5.38,0,0,.46);
            box(lit,x+(j*.33+.14)*w,7.62,z,.144,1.51,4.98);
          }
        }
        for(const [x,h] of [[X-2.78,13.5],[X-.35,10.7]]){
          add('cap','#903c29',x,h/2,Z-1,1.83,h,1.83);
          for(const k of [0,1,2])cyl(k===1?milk:iron,x,h-k*.57,Z-1,1.42,.27,1.42);
        }
        sign(X,6.55,Z+2.78,3.65);break;
      }
      case 2:{ // A deep ribbed parabolic receiving dish.
        tube(X,Z,1,4.27,2.1,hue);
        frame(X,2.95,Z+2.02,2.71,1.1,lit);
        const q=(r,a)=>[X+r*Math.cos(a),7.58+r*Math.sin(a),Z+.106*r*r-.53*r*Math.sin(a)];
        for(let i=0;i<28;i++){
          const a=i*tau/28,b=(i+1)*tau/28;
          link(i%2?chrome:milk,q(.12,a),q(3.97,a),.16);
          for(const r of [2.3,3.97])link(r>3?hue:chrome,q(r,a),q(r,b),r>3?.136:.079);
          if(i%7===0)link(iron,q(3.97,a),[X,9.39,Z+3.84],.06);
        }
        add('ball',amber,X,9.39,Z+3.84,.75,.74,.7);
        for(const x of [-17.38,17.38]){
          tube(x,-8,.5,3.24,1.1,steel);dome(x,4.72,-8,1.52,milk);
          rod(red,x,6.79,-8,.12,2.6,.12);
        }
        break;
      }
      case 3:{ // Garden conservatory and gold coronet.
        box(milk,X,3,Z,9.5,4.35,5.54);
        for(let k=-2;k<=2;k++)frame(X+1.82*k,3.21,Z+2.8,1.41,3.25,glass);
        dome(X,5.31,Z,3.9,hue);
        for(let i=0;i<10;i++){
          const a=i*tau/10,x=X+Math.cos(a)*2.12,z=Z+Math.sin(a)*2.12;
          add('pennant',amber,x,8.29,z,1.65,1.94,1.38,0,-a);
          add('nut',i%2?milk:amber,x,9.24,z,.34,.34,.34);
        }
        for(const y of [7.19,7.72])cyl(gold,X,y,Z,5.24,.42,5.24);
        for(const x of [-17.34,17.34])for(let i=-1;i<=1;i++){
          const z=-7.9+i*2.95;
          add('cap',milk,x,1.13,z,1.84,1.32,1.84);rod('#694233',x,2.13,z,.38,2.48,.38);
          dome(x,3.16,z,1.45,'#217446');dome(x,4.12,z,1.17,'#4c9d3e');
        }
        break;
      }

      case 4:{ // The loop line's elevated night train with bright windows.
        for(const x of [-17.78,17.78]){
          for(const z of [-11.23,-3.4])box(steel,x,2.65,z,.74,4.67,1.06);
          box(iron,x,4.98,-7.59,3.31,.54,14.27);
          for(const side of [-1,1])box(hue,x+side*1.63,5.06,-7.59,.12,.22,14.22);
          for(let i=0;i<2;i++){
            const z=-11+i*6.6;
            add('round',milk,x,6.46,z,2.63,2.57,6.55);
            box(iron,x,6.78,z,2.67,1.12,6.15);
            box(hue,x,6.04,z,2.72,.38,6.44);
            for(let k=-2;k<=2;k++)box(k%2?lit:sea,x,6.78,z+k*1.09,2.73,.88,.85);
            box(steel,x,7.88,z,1.73,.31,3.15);
          }
        }
        for(let k=0;k<3;k++){
          ring(k===1?'#ef4278':'#56ece2',X,5.74,Z+k*.26,9.35-k*1.21,0,k*.48);
        }
        sign(X,5.74,Z+1,5.01);break;
      }
      case 5:{ // Three colour-coded cargo berths and a harbour crane.
        const paint=['#e7921a','#386ea9','#08a98f'];
        for(let j=-1;j<=1;j++){
          const x=X+j*3.08;
          for(let k=0;k<3-Math.abs(j);k++){
            const y=2.11+k*2.58;
            box(paint[j+1],x,y,Z,2.96,2.49,5.27);
            for(let u=-1;u<=1;u++)box(chrome,x+u*1.16,y,Z+2.68,.092,2.3,.09);
            box(milk,x+.57,y+.4,Z+2.69,.82,.37,.13);
          }
        }
        for(const x of [16.97,18.28]){
          box(amber,x,6.18,-7.59,.45,11,.76);
          box(amber,x,11.54,-7.59,.45,.53,12.22);
          for(const d of [-1,1])link(amber,[x,8.18,-7.59],[x,11.49,-7.59+d*4.9],.14);
        }
        for(const dz of [-1,1])link(iron,[17.62,11.52,-3.08+dz*.88],[17.62,7.66,-3.08],.049);
        box(steel,17.62,7.24,-3.08,1.88,.78,3.32);
        box('#ed7027',17.62,5.91,-3.08,1.78,1.86,4.17);break;
      }
      case 6:{ // The planetarium's brass armillary and twin observatories.
        tube(X,Z,1,2.45,3.43,glass);
        add('ball','#ec8254',X,6.81,Z,4.91,4.91,4.91);
        for(const [i,c] of [amber,'#62e0f0',milk].entries())ring(c,X,6.81,Z,7.8+i*.97,.96-i*.86,.43+i*.45);
        add('ball',pearl,X-3.4,9.78,Z,.94,.94,.94);
        for(const x of [-17.47,17.47]){
          tube(x,-7.9,.55,2.1,1.61,steel);dome(x,2.71,-7.9,1.84,milk);
          box(iron,x,3.18,-7.9,.78,1.12,3.63);
          add('rod',hue,x,4.1,-6.82,.73,3.9,.73,.76);
          add('drum',lit,x,5.48,-5.49,1.05,.36,1.05,.76);
        }
        break;
      }
      case 7:{ // Pressure vessels with service valves and paired return lines.
        for(const [x,z,d,h] of [[X-2.3,Z,2.11,7.97],[X+2.2,Z,2.03,5.2],[-17.33,-7.7,1.52,4.1],[17.43,-9,1.55,5.4]]){
          tube(x,z,.72,h,d,hue);dome(x,h+.72,z,d,amber);
          for(let j=0;j<3;j++)cyl(j===1?milk:steel,x,h*.5+j*.34,z,2*d+.1,.21,2*d+.1);
          rod(steel,x,h+2.67,z,.44,2.37,.44);
          ring(red,x,h+3.92,z,1.28,Math.PI/2);
          for(const u of [-1,1]){
            const px=x+u*d*.41;
            link(chrome,[px,h+.89,z+d+.19],[px,1.35,z+d+.19],.113);
            link(chrome,[px,h+.89,z+d+.19],[px,h+.89,z+.15],.113);
          }
        }
        break;
      }
      case 8:{ // Timing gantry with a chequered header and racing tyres.
        for(const k of [-1,1]){
          add('case',hue,X+k*3.61,4.24,Z,.96,7.19,1.26,0,0,k*.125);
          for(let i=0;i<4;i++){
            const z=-11+i*2.11;
            for(let j=0;j<3;j++)add('tire',j===1?hue:iron,17.4*k,.86+j*.56,z,1.91,1.91,2.41,Math.PI/2);
          }
        }
        for(let i=0;i<12;i++)for(let j=0;j<3;j++)box((i+j)%2?iron:milk,X+(i-5.5)*.8,8+j*.79,Z,.81,.8,.98);
        for(let i=-2;i<=2;i++){
          box(iron,X+i*1.09,6.88,Z,.98,1.22,1);
          add('drum',i===2?amber:sea,X+i*1.09,6.88,Z+.56,.68,.16,.68,Math.PI/2);
        }
        break;
      }

      case 9:{ // Art festival, oversized paint tins and rounded drips.
        const pigments=['#21b79a','#efab26','#ba4586','#317dc2','#e45739'];
        for(const [i,c] of pigments.entries()){
          const x=i<3?X+(i-1)*3.22:i===3?17.38:-17.38,z=i<3?Z:-8.19;
          const h=[5.62,8.23,4.31,5.26,4.35][i];
          tube(x,z,.75,h,1.53,c);
          cyl(chrome,x,h+.74,z,3.17,.39,3.17);cyl(c,x,h+.95,z,3.07,.33,3.07);
          for(let k=-2;k<=2;k++){
            const l=1.12+.55*((i+k+3)%3);
            const px=x+1.48*Math.sin(k*.45),pz=z+1.48*Math.cos(k*.45);
            rod(milk,px,h+.76-l*.5,pz,.46,l,.46);add('nut',milk,px,h+.76-l,pz,.455,.52,.455);
          }
          ring(chrome,x,h+.46,z,3.82);
        }
        break;
      }
      case 10:{ // Striped lighthouse, glazed lantern room and gallery.
        add('cap',milk,X,6.2,Z,5.1,11.1,5.1);
        for(const j of [0,1,2]){
          const w=4.91-j*.51;
          add('drum',hue,X,3.18+j*3.17,Z,w,1.24,w);
        }
        cyl(iron,X,11.74,Z,5.19,.4,5.19);cyl(lit,X,13.02,Z,3.02,2.38,3.02);
        for(let i=0;i<14;i++){
          const u=Math.cos(i*tau/14),v=Math.sin(i*tau/14);
          rod(steel,X+1.53*u,13.02,Z+1.53*v,.092,2.41,.092);
          rod(chrome,X+2.35*u,12.39,Z+2.35*v,.063,.98,.063);
        }
        ring(chrome,X,12.85,Z,5.24,Math.PI/2);
        add('cone',iron,X,14.93,Z,4.3,1.61,4.3);
        rod(milk,X,16.1,Z,.13,1.27,.13);add('nut',red,X,16.82,Z,.38,.4,.38);
        for(const x of [-17.36,17.36]){
          tube(x,-7,.51,2.98,1.23,hue);dome(x,3.66,-7,1.25,lit);
        }
        break;
      }
      case 11:{ // A bank vault with a recessed combination wheel.
        add('case',steel,X,5.38,Z,9.16,9.12,5.22);
        add('case',iron,X,5.57,Z+2.68,8.5,8.1,.59);
        for(const [n,c] of [chrome,iron,gold,steel].entries()){
          const d=7.44-n*1.01;
          add('drum',c,X,5.59,Z+3.05+n*.19,d,.26,d,Math.PI/2);
        }
        for(let j=0;j<12;j++){
          const u=Math.sin(j*tau/12),v=Math.cos(j*tau/12);
          add('hex',iron,X+u*3.47,5.59+v*3.47,Z+3.23,.26,.16,.26,Math.PI/2);
          if(j%2===0)link(milk,[X,5.59,Z+3.87],[X+u*1.73,5.59+v*1.73,Z+3.87],.094);
        }
        ring(chrome,X,5.59,Z+3.88,3.73);
        add('drum',amber,X,5.59,Z+4.06,.88,.34,.88,Math.PI/2);
        for(const x of [-17.41,17.41])for(let j=0;j<4;j++)for(let k=0;k<4-j;k++)
          add('strip',j%2?gold:amber,x,.97+j*.86,-8+(k-(3-j)/2)*1.33,2.51,.88,1.32);
        break;
      }
    }
  }
}
