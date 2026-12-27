// Pack the original Aster Sound render and CC0 scanned materials for WebGL.
// See ASSETS.md for the source file names. Usage: node tools/pack-coast.mjs PATH
import { createRequire } from 'node:module';
import { readFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const require = createRequire(import.meta.url);
const sharp = require('sharp');
const { FloatType } = require('three');
const { HDRLoader } = await import(pathToFileURL(require.resolve('three/addons/loaders/HDRLoader.js')));
const input = process.argv[2];
const dest = fileURLToPath(new URL('../public/assets/harbour/',import.meta.url));
if(!input)throw Error('Pass a directory containing the source assets.');
await mkdir(dest,{recursive:true});
const encode = x=>Math.min(255,Math.round(Math.log2(1+64*Math.max(0,x))*25.5));
async function save(buf,w,h,name,quality=94) {
  const {size}=await sharp(buf,{raw:{width:w,height:h,channels:3}})
    .webp({quality,effort:5,smartSubsample:true}).toFile(join(dest,name+'.webp'));
  console.log(name,w,h,size);
}

// Keep every source pixel between the sea and 22.5 degrees above it.
// The cloud cover takes a quarter of the rows. The lower hemisphere is
// seen only in rough reflections, where sixteen rows share one sample.
async function sky(name,slug,exposure) {
  const file=await readFile(join(input,slug+'_8k.hdr'));
  const {width:w,height:h,data}=new HDRLoader().setDataType(FloatType)
    .parse(file.buffer.slice(file.byteOffset,file.byteOffset+file.byteLength));
  if(w!==8192 || h!==4096)throw Error('Expected an 8K equirectangular panorama');
  const output=Buffer.alloc(w*1024*3);
  for(let y=0;y<1024;y++) {
    const stride=y<384?4:y<896?1:16;
    const row=y<384?y*4:y<896?1536+y-384:2048+16*(y-896);
    for(let x=0;x<w;x++){
      const i=4*(row*w+x),k=3*(y*w+x);
      for(let c=0;c<3;c++) {
        let v=data[i+c];
        for(let j=1;j<stride;j++)v+=data[i+c+j*w*4];
        output[k+c]=encode(v*exposure/stride);
      }
    }
  }
  await save(output,w,1024,name,93);
  // Small screens should not have to decode a 32 MiB panorama to resize it.
  const compact=await sharp(output,{raw:{width:w,height:1024,channels:3}})
    .resize(4096,512).raw().toBuffer();
  await save(compact,4096,512,name+'-mobile',90);
}

async function pixels(slug,channel,resolution,width=1024) {
  return sharp(join(input,slug+'_'+channel+'_'+resolution+'k.jpg'))
    .removeAlpha().toColourspace('srgb').resize(width,width).raw().toBuffer();
}

// R/G = tangent normal, B = roughness. Reconstruct Z in the shader.
async function slab(name,slug,src,width) {
  const base=await pixels(slug,'diff',src,width);
  const n=await pixels(slug,'nor_gl',src,width);
  const r=await pixels(slug,'rough',src,width);
  for(let k=0;k<n.length;k+=3)n[k+2]=r[k];
  await save(base,width,width,name,87);
  await save(n,width,width,name+'-surface',92);
}

async function weather() {
  const a=await pixels('dirty_concrete','diff',1);
  const b=await pixels('blue_metal_plate','diff',1);
  const r=await pixels('blue_metal_plate','rough',1);
  for(let i=0;i<a.length;i+=3) {
    a[i]=a[i+1];
    a[i+1]=b[i+1];
    a[i+2]=r[i];
  }
  await save(a,1024,1024,'salt',90);
}

const pick=process.argv[3]??'all';
for(const [name,gain] of [['day',1.04],['sunset',1.08],['night',1.49]]){
  if(['all','skies',name].includes(pick))await sky('aster-'+name,name,gain);
}
if(pick==='materials'||pick==='all'){
  await slab('apron','concrete_floor_worn_02',2,1536);
  await slab('timber','wood_planks_grey',1,1024);
  await weather();
}
