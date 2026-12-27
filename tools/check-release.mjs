// Verify the actual index using git's batch reader, including ignored files
// someone added explicitly. Never print matched content or a developer's name.
import {execFileSync} from 'node:child_process';
import {homedir} from 'node:os';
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
const blocked=/(?:^|\/)(?:\.env[^/]*|\.sites-runtime|node_modules|\.ssh|\.aws|__pycache__|\.vscode|\.idea|\.DS_Store|Thumbs\.db|id_rsa|id_ed25519)(?:$|\/)|\.(?:blend\d*|blend@|bak|dump|key|pfx|p12|pem|pcap|db|sqlite3?|log|zip|rar|7z|map|wav|pyc)$/i;
const secrets=/(?:gh[pousr]_[0-9a-zA-Z]{30,}|github_pat_[\w]{40,}|AKIA[A-Z0-9]{16}|AIza[A-Za-z0-9_-]{35}|sk-(?:proj-)?[0-9a-zA-Z_-]{30,}|xox[baprs]-[\w-]{20,}|-----BEGIN (?:RSA |OPENSSH |EC |DSA )?PRIVATE KEY-----|eyJ[A-Za-z0-9_-]{25,}\.eyJ[A-Za-z0-9_-]{25,}\.[A-Za-z0-9_-]{10,})/;
const pathHint=/(?:[a-z]:[\\/]+(?:Users|Documents and Settings)[\\/]+|\/(?:Users|home)\/[a-z0-9_-]+\/|file:\/\/\/[a-z]:)/i;
const credentialURL=/(?:https?|ssh):\/\/[^/\s]{1,48}:[^/\s@]{2,50}@/i;
const secretSetting=/\b(?:api[-_]?key|secret|authToken|accessToken|password|private_key|clientSecret)\b["']?\s*[:=]\s*["'][^"'\r\n]{8,}/i;
const metadata=/Exif\x00\x00|http:\/\/ns\.adobe\.com\/xap|iTXtXML:com\.adobe|tEXt(?:Author|Copyright|Location|Source)|GPSLatitude|Iptc4xmpCore/;
const editor=b=>b.toString('ascii',0,7)==='BLENDER'||b.length>4&&b.readUInt32LE(0)===0xfd2fb528;
const paths=local.flatMap(value=>[value,value.replaceAll('\\','/'),value.replaceAll('/','\\')]);
const reports=[];
function inspect({path},b){
  const reasons=[];
  if(blocked.test(path)||editor(b))reasons.push('local workspace or archive');
  if(path.startsWith('public/')&&!/^(?:public\/\.nojekyll|.+\.(?:css|html|js|txt|glb|mp3|ttf|png|jpg|svg|webp))$/.test(path))reasons.push('unexpected public file type');
  const binary=b.toString('latin1');
  if(paths.some(name=>b.includes(Buffer.from(name))||b.includes(Buffer.from(name,'utf16le')))||pathHint.test(binary))reasons.push('local path');
  if(secrets.test(binary)||credentialURL.test(binary)||secretSetting.test(binary))reasons.push('credential-like content');
  if(/\.(?:png|jpg|webp)$/i.test(path)&&metadata.test(binary))reasons.push('photo metadata');
  if(/\.(?:cmd|js|mjs|json|txt|md|py|html|css|svg)$/i.test(path)&&!path.startsWith('public/vendor/')){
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
  if(reasons.length)reports.push([blocked.test(path)?'local file':basename(path),...new Set(reasons)]);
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
