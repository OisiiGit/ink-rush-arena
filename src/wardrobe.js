import { seats } from './squads.js';
// Only numeric accessory IDs are exchanged. The models are already on both clients.
export const HATS=[
  {key:null,name:'そのまま'},
  {key:'Sprout',name:'ふたば'},
  {key:'Ribbon',name:'リボン'},
  {key:'Crown',name:'おうかん'},
  {key:'Sailor',name:'マリン帽'},
  {key:'Pipi',name:'ひよこ'}
];
export function hatId(value){
  return Number.isInteger(value)&&value>=0&&value<HATS.length?value:0;
}
export function hatList(list,capacity=4){
  return seats(capacity).map(i=>hatId(Array.isArray(list)?list[i]:0));
}

// Use each style before repeating it in larger teams.
export function chooseHats(players,list){
  // A short random battle can still contain a high transport seat after
  // other people have left the queue.
  const humans=hatList(list,Math.max(players.length,...players.map(p=>(p.seat??0)+1))),usage=HATS.map(()=>0);
  for(const p of players){
    if(!p.bot){p.hat=humans[p.seat]||0;usage[p.hat]++;}
  }
  for(const p of players){
    if(!p.bot)continue;
    p.hat=[1,4,2,5,3,0].find(id=>usage[id]===Math.min(...usage));
    usage[p.hat]++;
  }
}

export const OUTFITS = [
  {key:null,name:'ソーダスーツ'},
  {key:'SailorSuit',name:'セーラー'},
  {key:'Raincoat',name:'レインコート'},
  {key:'Starlight',name:'星のケープ'},
  {key:'Racing',name:'レーサー'},
  {key:'Strawberry',name:'いちごドレス'}
];

export const suitId=n=>Number.isInteger(n)&&n>=0&&n<OUTFITS.length?n:0;
export function chooseSuits(players,selection){
  for(const p of players)p.suit=p.bot?(p.id+1+p.team*2)%OUTFITS.length:suitId(selection?.[p.seat]);
}
