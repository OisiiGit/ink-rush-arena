import { MAX_PLAYERS,roundSize } from './squads.js';

export const SEARCH_LIMIT=180000;
export const JOIN_DELAY=13500;
export const FULL_DELAY=3200;

export function searchTime(ms){
  const s=Math.max(0,Math.ceil(ms/1000));
  return Math.floor(s/60)+':'+String(s%60).padStart(2,'0');
}

// Use an absolute deadline so losing the host, a browser stall or a
// background tab cannot give a player a fresh three-minute wait.
export function launchAt(room,ready,now,deadline,scheduled=0){
  if(ready<2)return 0;
  const delay=ready===room.capacity?FULL_DELAY:JOIN_DELAY;
  return Math.min(scheduled||Infinity,now+delay,room.random?deadline:Infinity);
}

export function queueSummary(room,loadout){
  const count=room.members.length;
  const ready=room.members.reduce((n,seat)=>n+Number(Number.isInteger(loadout[seat])),0);
  const total=roundSize(room)*2;
  return {count,ready,total,bots:total-count,canStart:ready>=2&&ready===count&&count<=MAX_PLAYERS};
}
