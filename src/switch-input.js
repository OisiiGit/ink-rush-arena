// Nintendo Switch (first generation), full 0x30 report. The WebHID data
// view omits the report ID. No flash writes, pairing or firmware operations.
const PRODUCTS=new Map([[0x2009,'Proコントローラー'],[0x2006,'Joy-Con (L)'],[0x2007,'Joy-Con (R)']]);
const JOYL=0x2006,JOYR=0x2007;
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
const neutral=[0,1,64,64,0,1,64,64];
const axis=n=>Math.max(-1,Math.min(1,(n-2048)/1640));
const stick=(v,j)=>[axis(v.getUint8(j)|((v.getUint8(j+1)&15)<<8)),
  -axis((v.getUint8(j+1)>>4)|(v.getUint8(j+2)<<4))];

export function decodeSwitch(data,id){
  if(!PRODUCTS.has(id)||!(data instanceof DataView)||data.byteLength<48)return null;
  let gx=0,gy=0,gz=0,up=0,out=0,gravity=0;
  const mirror=id===JOYR?-1:1;
  // Average the three little-endian IMU samples in a report. Y and Z on
  // Joy-Con (R) are reversed relative to the Pro and left-hand controller.
  for(let off=12;off<48;off+=12){
    const a=data.getInt16(off,true),b=data.getInt16(off+2,true),c=data.getInt16(off+4,true);
    up+=a;out+=mirror*c;gravity+=Math.hypot(a,b,c);
    gx+=data.getInt16(off+6,true);
    gy+=data.getInt16(off+8,true)*mirror;
    gz+=data.getInt16(off+10,true)*mirror;
  }
  const factor=.070/3;
  const sample=gravity>100?{x:-gy*factor,y:gx*factor,z:gz*factor,up,out}:null;
  const r=id===JOYL?0:data.getUint8(2),extra=data.getUint8(3),l=id===JOYR?0:data.getUint8(4);
  // Canonical Gamepad layout B/A/Y/X, L/R, ZL/ZR, minus/plus, sticks, d-pad.
  const fields=[r&4,r&8,r&1,r&2,l&64,r&64,l&128,r&128,extra&1,extra&2,extra&8,extra&4,l&2,l&1,l&8,l&4];
  let mask=0;
  for(let i=0;i<16;i++)if(fields[i])mask|=1<<i;
  const axes=[...(id===JOYR?[0,0]:stick(data,5)),...(id===JOYL?[0,0]:stick(data,8))];
  return {sample,mask,axes};
}

function lengthFor(device,report,fallback){
  const todo=Array.from(device.collections||[]);
  while(todo.length){
    const c=todo.pop();
    todo.push(...(c.children||[]));
    const r=c.outputReports?.find(v=>v.reportId===report);
    if(!r)continue;
    const bits=(r.items||[]).reduce((n,x)=>n+x.reportSize*x.reportCount,0);
    return bits>=88&&bits<=1024?Math.ceil(bits/8):fallback;
  }
  return 0;
}

export class SwitchInput {
  constructor(tick,disconnect){
    this.tick=tick;
    this.disconnect=disconnect;
    this.entries=new Map();
    this.closed=false;
    this.detached=e=>{
      if(!this.closed&&this.entries.has(e.device))this.disconnect('コントローラーの接続が切れました。');
    };
    navigator.hid?.addEventListener('disconnect',this.detached);
  }
  get description(){return [...this.entries.keys()].map(d=>PRODUCTS.get(d.productId)).join(' + ');}
  get canPair(){
    return this.entries.size===1&&[JOYL,JOYR].includes([...this.entries.keys()][0].productId);
  }
  async choose(){
    const other=this.canPair?([...this.entries.keys()][0].productId===JOYL?JOYR:JOYL):0;
    const filters=(other?[other]:[...PRODUCTS.keys()]).map(productId=>({vendorId:0x057e,productId}));
    const result=await navigator.hid.requestDevice({filters});
    const device=result.find(d=>d.vendorId===0x057e&&PRODUCTS.has(d.productId)&&(!other||other===d.productId));
    if(!device||this.closed)return false;
    if(this.entries.has(device))return true;
    if(!device.opened)await device.open();
    if(this.closed){await device.close();return false;}
    const entry={seq:0,closed:false,controls:null,last:0};
    const len=lengthFor(device,1,48)||48;
    const usbLength=lengthFor(device,128,63);
    const write=(id,data,n)=>{
      const buffer=new Uint8Array(n);buffer.set(data);
      return device.sendReport(id,buffer);
    };
    entry.send=(sub,value)=>write(1,[entry.seq++&15,...neutral,sub,value],len);
    const usb=async cmd=>{
      if(entry.closed)return;
      await write(128,[cmd],usbLength||63);
      await pause(55);
    };
    entry.onReport=e=>{
      if(entry.closed||this.closed)return;
      if(e.reportId===0x3f&&!entry.sawFull)entry.simple=true;
      if(e.reportId!==0x30&&e.reportId!==0x31)return;
      entry.sawFull=true;
      const packet=decodeSwitch(e.data,device.productId);
      if(!packet)return;
      entry.controls=packet;
      entry.last=performance.now();
      if(!packet.sample)return;
      entry.imu=true;
      // Use a single IMU. Buttons and sticks still come from both halves.
      if(device.productId!==JOYL||![...this.entries].some(([d,a])=>d.productId===JOYR&&a.imu))
        this.tick(packet.sample,entry.last);
    };
    device.addEventListener('inputreport',entry.onReport);
    this.entries.set(device,entry);
    try{
      await pause(55);
      if(entry.closed)return false;
      if(usbLength&&!entry.sawFull&&device.productId===0x2009){
        try{
          for(const cmd of [2,3,2,4])await usb(cmd);
          entry.usb=true;
        }catch{/* Bluetooth and already initialized HID interfaces need no USB setup. */}
      }
      for(let attempt=0;attempt<2&&!entry.imu;attempt++){
        if(entry.closed)return false;
        await entry.send(3,0x30);
        await pause(90);
        if(entry.closed)return false;
        await entry.send(0x40,1);
        entry.enabled=true;
        for(let i=0;i<25&&!entry.imu&&!entry.closed;i++)await pause(45);
      }
      if(entry.closed)return false;
      if(!entry.imu)throw new Error('ジャイロ信号が届きません。接続を確認し、ほかのコントローラー用アプリを閉じてください。');
      return true;
    }catch(e){await this.release(device,entry);throw e;}
  }
  controls(now){
    let active=false,mask=0;
    const axes=[0,0,0,0];
    for(const e of this.entries.values()){
      if(!e.controls||now-e.last>180)continue;
      active=true;mask|=e.controls.mask;
      e.controls.axes.forEach((v,i)=>{if(v)axes[i]=v;});
    }
    return active?{mask,axes}:null;
  }
  async release(device,e){
    if(e.closed)return;
    e.closed=true;
    device.removeEventListener('inputreport',e.onReport);
    this.entries.delete(device);
    try{
      if(device.opened&&e.enabled)await e.send(0x40,0);
      if(device.opened&&e.simple)await e.send(3,0x3f);
    }catch{}
    if(device.opened)try{await device.close();}catch{}
  }
  close(){
    this.closed=true;
    navigator.hid?.removeEventListener('disconnect',this.detached);
    return Promise.all([...this.entries].map(([d,e])=>this.release(d,e)));
  }
}

export function gamepadOf(state){
  if(!state)return null;
  return {connected:true,index:1001,mapping:'standard',axes:state.axes,
    buttons:Array.from({length:16},(_,i)=>({pressed:Boolean(state.mask&(1<<i)),value:(state.mask>>i)&1}))};
}
