// 40 ms of 16 kHz mono speech per packet. Logarithmic companding keeps
// quiet speech audible while bounding the cost of an eleven-listener room.
export const RATE=16000, SAMPLES=640;

export function compress(sample){
  const magnitude=Math.log1p(255*Math.min(1,Math.abs(sample)))/Math.log(256);
  return Math.round(magnitude*127)|(sample<0?128:0);
}
const wave=Float32Array.from({length:256},(_,n)=>
  (Math.expm1((n&127)*Math.log(256)/127)/255)*(n>127?-1:1));

export function expand(bytes,samples){
  for(let i=0;i<samples.length;i++)samples[i]=wave[bytes[i]];
}
const encode=data=>btoa(String.fromCharCode(...new Uint8Array(data)));
const decode=value=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
const base64=(v,n)=>typeof v==='string'&&v.length===n&&/^[A-Za-z0-9+/]+={0,2}$/.test(v);
const number=n=>Number.isInteger(n)&&n>=0&&n<=0xffffffff;
export function validSignal(p){
  if(!p||!number(p.sid)||!Number.isInteger(p.to))return false;
  if(p.op==='bye')return true;
  if(p.op==='hello'||p.op==='ready')return base64(p.key,88)&&(p.op==='hello'||number(p.reply));
  return p.op==='clip'&&number(p.reply)&&number(p.seq)&&p.seq>0&&base64(p.data,892);
}
export function cleanSignal(p,from){
  if(!validSignal(p))return null;
  const {to,sid,op,round}=p;
  const clean={type:'voice',from,to,op,sid,round};
  if(op==='hello'||op==='ready')clean.key=p.key;
  if(op==='ready'||op==='clip')clean.reply=p.reply;
  if(op==='clip'){clean.data=p.data;clean.seq=p.seq;}
  return clean;
}

// A fresh, non-exportable private key is created on every opt-in.
// The TLS relay carries public keys and authenticated ciphertext. Users
// do not verify each other's identity out of band.
const algorithm={name:'ECDH',namedCurve:'P-256'};
export async function identity(){
  const pair=await crypto.subtle.generateKey(algorithm,false,['deriveKey']);
  return {privateKey:pair.privateKey,key:encode(await crypto.subtle.exportKey('raw',pair.publicKey))};
}
export async function sessionKey(identity,key){
  const remote=await crypto.subtle.importKey('raw',decode(key),algorithm,false,[]);
  return crypto.subtle.deriveKey({name:'ECDH',public:remote},identity.privateKey,
    {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
function params(iv,p){
  const context=JSON.stringify(['soda-voice-1',p.round,p.from,p.to,p.sid,p.reply,p.seq]);
  return {name:'AES-GCM',iv,additionalData:new TextEncoder().encode(context)};
}
export async function seal(key,bytes,p){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const audio=await crypto.subtle.encrypt(params(iv,p),key,bytes);
  const buffer=new Uint8Array(iv.length+audio.byteLength);
  buffer.set(iv);buffer.set(new Uint8Array(audio),iv.length);
  return encode(buffer);
}
export async function unseal(key,p){
  const buffer=decode(p.data);
  if(buffer.length!==12+SAMPLES+16)throw new Error('Invalid speech length');
  const audio=await crypto.subtle.decrypt(params(buffer.subarray(0,12),p),key,buffer.subarray(12));
  return new Uint8Array(audio);
}
