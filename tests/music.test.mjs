import test from 'node:test';
import assert from 'node:assert/strict';
import { BattleMusic } from '../public/src/music.js';
import { readFile } from 'node:fs/promises';

function mixer(){
  const starts=[],stops=[],param=()=>({setTargetAtTime(v){this.value=v;}});
  const wire={connect(target){return target;},disconnect(){}};
  const context={
    currentTime:4,state:'running',
    createBufferSource(){return {...wire,context:this,playbackRate:param(),start:(now,t)=>starts.push([now,t]),stop:now=>stops.push(now)};},
    createGain(){return {...wire,gain:param()};},
    createBiquadFilter(){return {...wire,Q:param(),frequency:param()};},
  };
  const music=new BattleMusic();music.buffer={duration:91};
  const update=(time,dive=false,menu=false)=>music.update(context,wire,time,dive,menu);
  return {context,music,update,starts,stops};
}

test('race soundtrack is bundled for local play and for GitHub Pages',async()=>{
  const data=await readFile(new URL('../public/assets/breakwater.mp3',import.meta.url));
  assert(data.length>1_000_000&&data.length<4_000_000);
  assert.equal(data.toString('ascii',0,3),'ID3');
  assert(data.includes('Breakwater'));
});

test('the countdown is silent and a late start follows the match clock',()=>{
  const {music,context,starts,stops,update}=mixer();
  update(-2.5);assert.equal(starts.length,0);
  update(.05);assert.deepEqual(starts,[[4,.05]]);
  context.currentTime=8;update(4.13);
  assert.equal(starts.length,1);
  music.stop();music.stop();
  assert.equal(stops.length,1);assert.equal(music.voice,null);
  context.currentTime=79;update(4.13);
  assert.deepEqual(starts.at(-1),[79,4.13]);
  context.currentTime=85;update(64);
  assert.equal(starts.length,3);assert.equal(stops.length,2);
  assert.deepEqual(starts.at(-1),[85,64]);
  update(91);assert.equal(music.voice,null);
});

test('BGM volume, dive filter and online menu ducking preserve a single voice',()=>{
  const {music,context,starts,update}=mixer();
  update(0);
  const v=music.voice,normal=v.gain.gain.value;
  assert(normal>0);
  update(0,true);assert.equal(v.filter.frequency.value,1100);
  assert(v.gain.gain.value<normal);
  update(0,false,true);assert(v.gain.gain.value<normal*.5);
  assert(v.filter.frequency.value>16000);
  music.volume*=.5;update(0);
  assert.equal(v.gain.gain.value,normal*.5);
  assert.equal(starts.length,1);
  music.volume=0;update(0);assert(!music.voice);
  music.volume=.6;update(0);assert(music.voice);
  context.state='suspended';update(.1);assert(!music.voice);
});

test('network stalls keep one continuous track and never replay the final chord',()=>{
  const {music,context,starts,stops,update}=mixer();
  update(.02);
  for(let t=1;t<90;t++){
    context.currentTime=4+t+(t%7===0?.63:0);
    update(t+(t%5===0?-.44:0));
    assert(music.voice.rate>=.99&&music.voice.rate<=1.01);
  }
  assert.equal(starts.length,1);
  assert.equal(stops.length,0);
  music.voice.source.onended();
  update(89.5);assert.equal(starts.length,1);
  music.stop();update(-2);update(.02);assert.equal(starts.length,2);
});
