// Match metadata shared by the menu, the host's roster and the music decoder.
// Relative playback levels compensate for the measured integrated loudness.
export const SONGS=[
  {name:'Breakwater',file:'breakwater',kind:'ギター × ブレイクビーツ',gain:1},
  {name:'Lime Riot',file:'lime-riot',kind:'ブラス × スカ',gain:1.54},
  {name:'Afterglow',file:'afterglow',kind:'シンセ × エレクトロ',gain:1.27},
  {name:'Jetstream',file:'jetstream',kind:'マリンバ × ドラムンベース',gain:1.07}
];
export const songId=value=>Number.isInteger(value)&&SONGS[value]?value:0;
export const songFile=id=>new URL(`../assets/${SONGS[songId(id)].file}.mp3`,import.meta.url);

// Draw without replacement. An incoming guest follows the actual choice
// made by the room, so a later solo round also avoids the last played song.
export function rotation(count,last=-1,random=Math.random){
  let left=[];
  function refill(){
    left=Array.from({length:count},(_,i)=>i);
    for(let i=count-1;i>0;i--){
      const j=Math.floor(random()*(i+1));
      [left[i],left[j]]=[left[j],left[i]];
    }
    if(count>1&&left[0]===last){
      const j=1+Math.floor(random()*(count-1));
      [left[0],left[j]]=[left[j],left[0]];
    }
  }
  return {
    next(){if(!left.length)refill();return left[0];},
    played(id){
      if(!Number.isInteger(id)||id<0||id>=count)return;
      if(!left.length)refill();
      left=left.filter(v=>v!==id);
      last=id;
    }
  };
}
