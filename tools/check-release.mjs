// Verify the actual index using git's batch reader, including ignored files
// someone added explicitly. Never print matched content or a developer's name.
import {execFileSync} from 'node:child_process';
import {homedir,hostname} from 'node:os';
import {isIP} from 'node:net';
import {basename} from 'node:path';
import {fileURLToPath} from 'node:url';

const cwd=fileURLToPath(new URL('../',import.meta.url));
const git=(args,input='')=>execFileSync('git',args,{cwd,input,maxBuffer:256*1024*1024});
const entries=git(['ls-files','--stage','-z']).toString().split('\0').filter(Boolean).map(line=>{
  const [mode,id,stage]=line.slice(0,line.indexOf('\t')).split(' ');
  if(stage!=='0'||!/^100(?:644|755)$/.test(mode))throw Error('Review the selected paths and file modes.');
  return {id,path:line.slice(line.indexOf('\t')+1)};
});
const blobs=git(['cat-file','--batch'],entries.map(({id})=>id+'\n').join(''));
const local=[homedir(),process.env.USERPROFILE,process.env.LOCALAPPDATA,process.env.APPDATA,cwd]
  .filter(name=>name&&name.length>=7);
const blocked=/(?:^|\/)(?:\.env[^/]*|\.dev\.vars[^/]*|\.wrangler(?:\.env[^/]*)?|\.agents|\.codex|\.npmrc|\.git-credentials|\.sites-runtime|node_modules|\.ssh|\.aws|__pycache__|\.vscode|\.idea|\.DS_Store|Thumbs\.db|id_rsa|id_ed25519)(?:$|\/)|\.(?:blend\d*|blend@|bak|dump|key|pfx|p12|pem|pcap|db|sqlite3?|log|zip|rar|7z|map|wav|pyc)$/i;
const secrets=/(?:gh[pousr]_[0-9a-zA-Z]{30,}|github_pat_[\w]{40,}|AKIA[A-Z0-9]{16}|AIza[A-Za-z0-9_-]{35}|sk-(?:proj-)?[0-9a-zA-Z_-]{30,}|xox[baprs]-[\w-]{20,}|-----BEGIN (?:RSA |OPENSSH |EC |DSA )?PRIVATE KEY-----|eyJ[A-Za-z0-9_-]{25,}\.eyJ[A-Za-z0-9_-]{25,}\.[A-Za-z0-9_-]{10,})/;
const pathHint=/(?:[a-z]:[\\/]+(?:Users|Documents and Settings)[\\/]+|\/(?:Users|home)\/[a-z0-9_-]+\/|file:\/\/\/[a-z]:)/i;
const credentialURL=/(?:https?|ssh):\/\/[^/\s]{1,48}:[^/\s@]{2,50}@/i;
const secretSetting=/\b(?:api[-_]?key|secret|authToken|accessToken|password|private_key|clientSecret|oauth_token|auth_token|refresh_token|access_token|client_secret|CLOUDFLARE_API_TOKEN)\b["']?\s*[:=]\s*["'][^"'\r\n]{8,}/i;
const personalPhone=/(?:^|[^A-Za-z0-9_])(?:\+81[- \u3000]?|0)(?:[789]0[- \u3000]\d{4}[- \u3000]\d{4}|[1-9]\d{0,3}[- \u3000]\d{1,4}[- \u3000]\d{4})(?![a-zA-Z0-9])/;
const street=/(?:〒|郵便番号\s*)\s*\d{3}[-ー ]?\d{4}|(?:東京都|北海道|京都府|大阪府|[\u4e00-\u9fff]{2,3}県)[\u4e00-\u9fff]{1,10}[市区郡町村][^\n<]{0,35}(?:丁目|番地|\d+-\d+)/;
function includesAddress(s){
  for(const [,ip] of s.matchAll(/(?:^|[^\w.])((?:[0-9]{1,3}\.){3}\d{1,3})(?![\w.])/g)){
    if(isIP(ip)!==4)continue;
    if(!/^(?:127\.|0\.0\.0\.0$|192\.0\.2\.|198\.51\.100\.|203\.0\.113\.)/.test(ip))return true;
  }
  for(const [ip] of s.matchAll(/(?<![\w.:])(?:[0-9a-f]{0,4}:){2,7}[\da-f]{0,4}(?![\w.:])/ig)){
    if(isIP(ip)===6&&!/^(?:::1?$|2001:db8:)/i.test(ip))return true;
  }
  return false;
}
const localLabels=[basename(homedir()),process.env.USERNAME,hostname()]
  .filter(v=>v&&v.length>=5&&!/^(?:admin|root|guest|runner|ubuntu|coder|developer|user|administrator|default|system|desktop|localhost|oisiigit)$/i.test(v));
const localName=s=>localLabels.some(n=>s.toLowerCase().includes(n.toLowerCase()));
const metadata=/Exif\x00\x00|http:\/\/ns\.adobe\.com\/xap|iTXtXML:com\.adobe|tEXt(?:Author|Copyright|Location|Source)|GPSLatitude|Iptc4xmpCore/;
const editor=b=>b.toString('ascii',0,7)==='BLENDER'||b.length>4&&b.readUInt32LE(0)===0xfd2fb528;
const paths=local.flatMap(value=>[value,value.replaceAll('\\','/'),value.replaceAll('/','\\')]);
const reports=[];
function inspect({path},b){
  const reasons=[];
  if(localName(path)||localLabels.some(n=>b.includes(Buffer.from(n))||b.includes(Buffer.from(n,'utf16le'))))reasons.push('local machine or user name');
  if(blocked.test(path)||editor(b))reasons.push('local workspace or archive');
  if(path.startsWith('public/')&&!/^(?:public\/\.nojekyll|.+\.(?:css|html|js|txt|glb|mp3|ttf|png|jpg|svg|webp))$/.test(path))reasons.push('unexpected public file type');
  const binary=b.toString('latin1');
  if(paths.some(name=>b.includes(Buffer.from(name))||b.includes(Buffer.from(name,'utf16le')))||pathHint.test(binary))reasons.push('local path');
  if(secrets.test(binary)||credentialURL.test(binary)||secretSetting.test(binary)||/\bBearer\s+[\w_.=+-]{30,}/i.test(binary))reasons.push('credential-like content');
  if(/\.(?:png|jpg|webp)$/i.test(path)&&metadata.test(binary))reasons.push('photo metadata');
  if(!b.subarray(0,4096).includes(0)&&!path.startsWith('public/vendor/')){
    const source=b.toString('utf8').normalize('NFKC');
    if(localName(source))reasons.push('local machine or user name');
    if(personalPhone.test(source)||street.test(source))reasons.push('possible phone or street address');
    if(includesAddress(source))reasons.push('network address');
    const email=/[A-Z0-9._%+-]{1,48}@[A-Z0-9.-]{2,48}\.[A-Z]{2,16}/ig;
    if([...binary.matchAll(email)].some(m=>!m[0].endsWith('@users.noreply.github.com')))reasons.push('email address');
  }
  if(path.endsWith('.mp3')){
    const id3=b.toString('ascii',0,3)==='ID3';
    if(id3){
      const n=10+b.subarray(6,10).reduce((v,w)=>128*v+w,0);
      if(n>b.length||n>8192||b[3]!==4||b[5]!==0)reasons.push('unreviewed ID3 header');
      else for(let i=10;i<n&&b[i];){
        const key=b.toString('ascii',i,i+4);
        if(!['TIT2','TALB','TSSE'].includes(key)){reasons.push('unreviewed ID3 tag');break;}
        i+=10+b.subarray(i+4,i+8).reduce((v,w)=>128*v+w,0);
        if(i>n)reasons.push('invalid ID3 length');
      }
    }
    if(b.toString('ascii',b.length-128,b.length-125)==='TAG')reasons.push('legacy audio tags');
  }
  if(path.endsWith('.glb')){
    if(b.length<20||b.toString('ascii',0,4)!=='glTF'||b.readUInt32LE(8)!==b.length)reasons.push('GLB header');
    else{
      const gltf=JSON.parse(b.toString('utf8',20,20+b.readUInt32LE(12)));
      if([...(gltf.buffers||[]),...(gltf.images||[])].some(asset=>asset.uri))reasons.push('external GLB reference');
    }
  }
  if(reasons.length)reports.push([blocked.test(path)||localName(path)?'local file':basename(path),...new Set(reasons)]);
}
let pos=0;
for(const entry of entries){
  const end=blobs.indexOf(10,pos);
  const [id,type,len]=blobs.toString('ascii',pos,end).split(' ');
  if(type!=='blob'||id!==entry.id||!Number.isSafeInteger(+len))throw Error('Unexpected Git entry');
  inspect(entry,blobs.subarray(end+1,end+1+Number(len)));
  pos=end+Number(len)+2;
}
if(pos!==blobs.length||!entries.length)throw Error('Incomplete Git index');
console.log('Checked',entries.length,'tracked files including',entries.filter(e=>e.path.startsWith('public/')).length,'release paths.');
if(reports.length){
  for(const [file,...reasons] of reports)console.error(file,reasons.join(', '));
  process.exitCode=1;
}else console.log('No flagged files or metadata in the index.');
