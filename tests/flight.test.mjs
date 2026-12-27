import test from 'node:test';
import assert from 'node:assert/strict';
import { Match,STEP } from '../public/src/match.js';
import { setStage } from '../public/src/court.js';
import { landing } from '../public/src/flight.js';

test('bomb forecasts match 72 actual throws across ramps, barriers and arena edges',()=>{
  for(const stage of [0,1,2]){
    setStage(stage);
    for(const yaw of [0,.55,-.62,1.4,-1.2,Math.PI]){
      for(const pitch of [-.72,-.115,.13,.47]){
        const game=new Match(true);
        const p=game.players[0];
        Object.assign(p,{yaw,pitch});
        game.fire(p,true);
        const b=game.shots[0],copy={...b};
        const target=landing(b,STEP);
        assert.deepEqual(b,copy);
        let frames=0;
        while(game.stepShot(b,STEP))assert(++frames<85);
        assert.deepEqual(b,target);
        assert(!game.players.some(p=>p.hp<100));
      }
    }
  }
  setStage(0);
});
