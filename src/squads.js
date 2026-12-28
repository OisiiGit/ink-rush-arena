// Keep transport limits and team assignment identical in LAN, relayed and offline games.
export const SIZES = Object.freeze([2,4,6]);
export const MAX_PLAYERS = 2*SIZES.at(-1);
export const teamSize = value=>SIZES.includes(value)?value:2;
// Room capacity stays at 12 in shuffle. Only the roster at kick-off
// determines the actual line-up. A 5th or 9th arrival need not add 3 bots.
export const effectiveSize=value=>Number.isInteger(value)&&value>=2&&value<=MAX_PLAYERS/2?value:2;
export function roundSize(room){
  return room.random?Math.max(2,Math.min(MAX_PLAYERS/2,Math.ceil(room.members.length/2))):teamSize(room.size);
}
export const seats = capacity=>Array.from({length:capacity},(_,i)=>i);
export const validSeat = (seat,capacity)=>Number.isInteger(seat)&&seat>=0&&seat<capacity;

export function playerFor(seat, members, hostTeam, size=2) {
  const index=members.indexOf(seat);
  if(index<0||index>=size*2)return -1;
  return ((hostTeam+index)%2)*size+Math.floor(index/2);
}

const nicknames=['ライム','ユズ','ベリー','モモ','キウイ','メロン','レモン','ウメ','サクラ','ミカン','ラムネ','カリン'];
export function playerName(player,localId,compact=false){
  if(player.id===localId)return 'あなた';
  if(player.bot)return nicknames[player.id]+(compact?'':' CPU');
  if(player.card?.name)return player.card.name;
  return player.seat===0?'ホスト':'ゲスト '+player.seat;
}
