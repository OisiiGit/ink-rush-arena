import { CELL, COLS, ROWS, CELLS, WIDTH, LENGTH, clamp, covers, hash, inside, cellIndex, stage, deckAt, deckHeight, elevation } from './court.js';

const layouts = new Map();
function layout() {
  if(layouts.has(stage))return layouts.get(stage);
  const blocked=new Uint8Array(CELLS*2);
  const levels=new Float32Array(CELLS*2).fill(-1);
  let floorArea = 0;
  for (let i = 0; i < CELLS; i++) {
    const x = ((i % COLS + .5) * CELL) - WIDTH / 2;
    const z = ((Math.floor(i / COLS) + .5) * CELL) - LENGTH / 2;
    const d=deckAt(x,z);
    if(!d?.ramp)levels[i]=elevation(x,z);
    if(d)levels[i+CELLS]=deckHeight(d,x,z);
    for(const j of [i,i+CELLS]){
      const upper=j>=CELLS;
      blocked[j]=Number(levels[j]<0||covers.some(box=>box.upper===upper&&inside(box,x,z)));
      if(!blocked[j])floorArea++;
    }
  }
  layouts.set(stage,{blocked,levels,floorArea});
  return layouts.get(stage);
}

// The same cells drive the map, the 3D material, the swim check and the result.
export class Paint {
  constructor(owners=2) {
    this.owners=owners;
    this.bits=owners>2?4:2;
    this.stride=8/this.bits;
    this.byteLength=CELLS*2/this.stride;
    this.mask=(1<<this.bits)-1;
    this.limit=Math.ceil(this.byteLength/3)*4;
    this.layout=layout();
    this.grid=new Uint8Array(CELLS*2);
    this.upper=this.grid.subarray(CELLS);
    this.counts = Array(owners).fill(0);
    this.version = 0;
    this.changed = new Set();
  }

  at(x,z,y=0) {
    const i=cellIndex(x,z);
    if(i<0)return -1;
    const high=this.layout.levels[i+CELLS];
    return this.grid[high>=0&&y>=high-.17?i+CELLS:i]-1;
  }

  validByte(b){
    return this.stride===4?!(b&(b>>1)&0x55):(b&15)<=this.owners&&(b>>4)<=this.owners;
  }

  writeByte(index,b){
    for(let k=0;k<this.stride;k++)this.update(index*this.stride+k,b>>(k*this.bits)&this.mask);
  }

  update(i, value) {
    const old = this.grid[i];
    if (this.layout.blocked[i] || value === old || value>this.owners) return false;
    if (old) this.counts[old - 1]--;
    if (value) this.counts[value - 1]++;
    this.grid[i] = value;
    this.changed.add(i);
    this.version++;
    return true;
  }

  stamp(x,z,radius,team,y=elevation(x,z),counter) {
    // Follow the slope but never bleed through a concrete slab.
    const levels=this.layout.levels,range=Math.max(.45,radius*.88);
    const centerX = (x + WIDTH / 2) / CELL - .5;
    const centerZ = (z + LENGTH / 2) / CELL - .5;
    const reach = radius / CELL;
    const left = Math.max(0, Math.floor(centerX - reach - 1));
    const right = Math.min(COLS - 1, Math.ceil(centerX + reach + 1));
    const top = Math.max(0, Math.floor(centerZ - reach - 1));
    const bottom = Math.min(ROWS - 1, Math.ceil(centerZ + reach + 1));
    let gained = 0;
    for (let row = top; row <= bottom; row++) {
      for (let col = left; col <= right; col++) {
        const i = row * COLS + col;
        const r = Math.max(.65, reach + (hash(i, team) - .5) * Math.min(1.5, reach * .5));
        if((col-centerX)**2+(row-centerZ)**2>=r*r)continue;
        if(Math.abs(levels[i]-y)<=range&&this.update(i,team+1)){gained++;counter?.(i);}
        if(Math.abs(levels[i+CELLS]-y)<=range&&this.update(i+CELLS,team+1)){gained++;counter?.(i+CELLS);}
      }
    }
    return gained;
  }

  percent(team) {
    return clamp(this.counts[team] / this.layout.floorArea * 100, 0, 100);
  }

  // The last painted tile can decide a round. Never round a win into a tie.
  resultLabels() {
    const score=[this.percent(0),this.percent(1)];
    let digits=1;
    while(digits<3 && this.counts[0]!==this.counts[1] &&
          score[0].toFixed(digits)===score[1].toFixed(digits))digits++;
    return score.map(value=>value.toFixed(digits));
  }

  // One byte holds four team cells or two individual player IDs. Full maps allow recovery from missed frames.
  pack() {
    if(this.packedVersion===this.version)return this.packed;
    const bytes = new Uint8Array(this.byteLength);
    if(this.stride===2){
      for(let i=0;i<this.grid.length;i+=2)bytes[i/2]=this.grid[i]|this.grid[i+1]<<4;
    }else for (let i = 0; i < this.grid.length; i += 4) {
      bytes[i / 4] = this.grid[i] | this.grid[i + 1] << 2 | this.grid[i + 2] << 4 | this.grid[i + 3] << 6;
    }
    // Large swathes of one colour usually outweigh the irregular shoreline.
    // Use short runs only if they reduce total bandwidth for this particular frame.
    const runs=[];
    for(let i=0;i<bytes.length;) {
      let end=i+1;
      while(end<bytes.length&&end-i<255&&bytes[end]===bytes[i])end++;
      runs.push(end-i,bytes[i]);
      i=end;
    }
    this.packedVersion=this.version;
    this.snapshot={version:this.version,bytes};
    this.packed=runs.length+3<bytes.length?'~'+btoa(String.fromCharCode(...runs)):btoa(String.fromCharCode(...bytes));
    return this.packed;
  }

  // Reuse packed rows across all recipients. Changes reference one exact,
  // acknowledged state, so missing a frame never corrupts the next update.
  changesSince(base) {
    this.pack();
    const next=this.snapshot;
    if(!base||base.version>=next.version)return null;
    if(next.basis===base.version)return next.delta;
    const data=next.bytes,prev=base.bytes,runs=[];
    for(let i=0;i<data.length;){
      if(data[i]===prev[i]){i++;continue;}
      const start=i++;
      let end=i;
      // A gap of up to three bytes is cheaper than another run header.
      while(i<data.length&&i-start<255&&i-end<3){
        if(data[i]!==prev[i])end=i+1;
        i++;
      }
      runs.push(start>>8,start&255,end-start);
      for(let j=start;j<end;j++)runs.push(data[j]);
    }
    next.basis=base.version;
    next.delta=runs.length?btoa(String.fromCharCode(...runs)):'.';
    if(next.delta.length>=this.packed.length)next.delta=null;
    return next.delta;
  }

  applyChanges(encoded){
    if(encoded==='.')return true;
    if(typeof encoded!=='string'||!encoded.length||encoded.length>this.limit)return false;
    let data;
    try{data=atob(encoded);}catch{return false;}
    const spans=[];
    let last=0;
    for(let i=0;i<data.length;){
      if(i+3>data.length)return false;
      const start=data.charCodeAt(i)*256+data.charCodeAt(i+1);
      const length=data.charCodeAt(i+2);
      i+=3;
      if(!length||start<last||start+length>this.byteLength||i+length>data.length)return false;
      last=start+length;
      for(let j=i;j<i+length;j++){
        const bits=data.charCodeAt(j);
        if(!this.validByte(bits))return false;
      }
      spans.push([start,i,length]);
      i+=length;
    }
    for(const [start,offset,count] of spans)for(let j=0;j<count;j++){
      const bits=data.charCodeAt(offset+j);
      this.writeByte(start+j,bits);
    }
    return true;
  }

  unpack(encoded) {
    if (typeof encoded !== 'string' || !encoded.length || encoded.length > this.limit) return false;
    let bytes;
    try {
      if(encoded.startsWith('~')) {
        const runs=atob(encoded.slice(1));
        if(runs.length%2)return false;
        bytes='';
        for(let i=0;i<runs.length;i+=2) {
          const length=runs.charCodeAt(i);
          if(!length||bytes.length+length>this.byteLength)return false;
          bytes+=runs[i+1].repeat(length);
        }
      } else bytes=atob(encoded);
    } catch { return false; }
    if (bytes.length !== this.byteLength) return false;
    for (let i = 0; i < bytes.length; i++) {
      const b=bytes.charCodeAt(i);
      if(!this.validByte(b))return false;
    }
    for (let i = 0; i < bytes.length; i++) {
      this.writeByte(i,bytes.charCodeAt(i));
    }
    return true;
  }
}
