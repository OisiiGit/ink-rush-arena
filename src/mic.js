import { RATE, SAMPLES, compress } from './speech.js';

// No feedback path. The output stays silent and partial speech is cleared
// on every push-to-talk edge before the next buffer can be sent.
class Mic extends AudioWorkletProcessor {
  constructor(){
    super();
    this.active=false;
    this.clear();
    this.port.onmessage=({data})=>{this.clear();this.active=data.active;this.epoch=data.epoch;};
  }
  clear(){
    this.index=0;this.phase=0;this.total=0;this.count=0;this.peak=0;this.tail=0;
    this.frame=new Uint8Array(SAMPLES);
  }
  process(inputs){
    const samples=inputs[0]?.[0];
    if(!this.active||!samples)return true;
    for(const sample of samples){
      this.total+=sample;this.count++;this.phase+=RATE;
      if(this.phase<sampleRate)continue;
      this.phase-=sampleRate;
      const avg=this.total/this.count;this.total=0;this.count=0;
      this.peak=Math.max(this.peak,Math.abs(avg));
      this.frame[this.index++]=compress(avg);
      if(this.index!==SAMPLES)continue;
      if(this.peak>.006)this.tail=6;
      if(this.tail>0){
        this.tail--;
        this.port.postMessage({bytes:this.frame,epoch:this.epoch},[this.frame.buffer]);
        this.frame=new Uint8Array(SAMPLES);
      }
      this.index=0;this.peak=0;
    }
    return true;
  }
}
registerProcessor('soda-mic',Mic);
