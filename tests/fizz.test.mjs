import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {CUES,PACK_FILE,PACK_TIME,FizzKit,nearPass} from '../public/src/fizz.js';
import {sound} from '../public/src/effects.js';

test('the stereo pack is shared and each effect fits inside its own guarded interval',async()=>{
  const mp3=await readFile(PACK_FILE);
  assert.equal(mp3.toString('ascii',0,3),'ID3');
  assert(mp3.length>100000&&mp3.length<650000);
  assert.equal(Object.keys(CUES).length,27);
  const kit=new FizzKit();
  for(const padding of [0,.053]){
    kit.buffer={duration:PACK_TIME+padding};
    let end=0;
    for(const [name,cue] of Object.entries(CUES)){
      let start,disconnected=0;
      const node={connect(n){return n;},disconnect(){disconnected++;}};
      const src={...node,start(...values){start=values;},playbackRate:{}};
      const context={currentTime:0,
        createBufferSource(){return src;},
        createGain(){return {...node,gain:{}};}
      };
      assert(kit.play(context,node,name,4));
      assert.equal(src.buffer,kit.buffer);
      assert(start[1]>end&&start[1]<=cue.at);
      assert(start[1]+start[2]<=cue.at+cue.length+.061);
      assert(cue.peak>0&&cue.peak<.8);
      if(name==='combo')assert(src.playbackRate.value>1);
      end=cue.at+cue.length;
      src.onended();assert.equal(disconnected,2);
    }
    assert(end<PACK_TIME);
  }
});

test('one fetch per kit and a damaged recording safely falls back to the live mixer',async t=>{
  let loads=0;
  t.mock.method(globalThis,'fetch',async()=>({ok:true,arrayBuffer(){loads++;return new ArrayBuffer(1);}}));
  const a=new FizzKit(),ctx={decodeAudioData:async()=>({duration:PACK_TIME})};
  const decoding=a.prepare(ctx);
  a.prepare(ctx);await decoding;a.prepare(ctx);
  assert.equal(loads,1);
  assert.equal(a.buffer.duration,PACK_TIME);
  const bad=new FizzKit();
  await bad.prepare({decodeAudioData:async()=>({duration:1})});
  assert.equal(bad.play({},null,'bomb'),false);
  assert.equal(bad.failed,true);
});

test('effects volume is independent of BGM and has bounded defaults',()=>{
  sound.music=.45;sound.sfx=0;
  assert.equal(sound.music,.45);assert.equal(sound.sfx,0);
  sound.sfx=2;assert.equal(sound.sfx,1);
  sound.sfx=NaN;assert.equal(sound.sfx,.8);
  sound.music=0;assert.equal(sound.sfx,.8);
});

test('only a sniper bolt passing nearby makes a left or right fly-by',()=>{
  const ear={x:0,y:0,z:0};
  const shot=(x,z=-12,y=0,yaw=0)=>nearPass({x,z:12,y},{x,z,y:y+1.02},ear,yaw);
  assert(shot(-1).pan<0&&shot(1).pan>0);
  assert(shot(1,-12,0,Math.PI).pan<0);
  assert(shot(1).level>shot(2.1).level);
  assert.equal(shot(4),null);
  assert.equal(shot(1,2),null);
  assert.equal(shot(1,-12,4),null);
  assert.equal(shot(0),null);
  assert.equal(shot(1,12),null);
});
