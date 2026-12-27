// A single catalogue drives lobby, matchmaking, scoring and saved records.
// IDs are stable on disk and on the wire.
export const MODES=[
  {key:'turf',name:'カラーバトル',short:'塗り合い',tag:'TURF',icon:'drop',goal:'turf',
   detail:'最後に自分たちの色が広いチームの勝ち。上の橋も塗ろう。'},
  {key:'team',name:'チームKO',short:'チームKO',tag:'KNOCKOUT',icon:'cross',goal:'ko',
   detail:'チームの合計KO数で勝負。仲間と挟み撃ちを狙おう。'},
  {key:'sniper',name:'スナイパーワンショット',short:'一撃スナイパー',tag:'ONE SHOT',icon:'scope',goal:'ko',sniper:true,
   detail:'全員が一撃必殺のスナイパー。スコープで狙ってチームのKOを稼ごう。'},
  {key:'crown',name:'王座争奪戦',short:'王座',tag:'CROWN',icon:'crown',goal:'hold',
   detail:'中央の王冠の下を独占した時間で勝負。敵が入ると時計が止まる。'},
  {key:'ffa',name:'全員が敵',short:'全員が敵',tag:'FREE FOR ALL',icon:'bolt',goal:'ko',solo:true,
   detail:'自分以外は全員ライバル。時間切れまでに一番多くKOした人が勝利。'},
  {key:'trio',name:'トライエリア',short:'３拠点',tag:'ZONES',icon:'tiles',goal:'zone',
   detail:'A・B・Cを塗って各エリアの過半数を確保。持っている数だけ毎秒得点。'},
  {key:'star',name:'スターコレクト',short:'スター集め',tag:'STARS',icon:'star',goal:'stars',
   detail:'星を拾ってチームに得点。中央の金の星は３点。KOした相手からも星が出る。'},
  {key:'bomb',name:'ボムフェス',short:'ボムフェス',tag:'BOMB RUSH',icon:'bomb',goal:'ko',bombs:true,
   detail:'投げ放題のボムだけでチームKOを競う。射撃ボタンを長押しして連続で投げよう。'},
  {key:'relay',name:'ウェポンリレー',short:'武器リレー',tag:'GUN RUN',icon:'swap',goal:'ko',solo:true,relay:true,
   detail:'全員が敵。１KOごとに武器が切り替わり、インク全回復。最多KOを目指そう。'},
  {key:'canvas',name:'ひとり塗り合い',short:'個人塗り',tag:'MY COLOUR',icon:'drop',goal:'turf',solo:true,
   detail:'全員が敵。自分の色だけがミント色に見える。最後に一番広い面積を確保しよう。'},
  {key:'snipeffa',name:'個人スナイパー',short:'個人狙撃',tag:'LONE SHOT',icon:'scope',goal:'ko',solo:true,sniper:true,
   detail:'全員が敵の一撃スナイパー戦。どの方向からも狙われるので移動しながら戦おう。'},
  {key:'bounty',name:'バウンティハント',short:'賞金戦',tag:'BOUNTY',icon:'gem',goal:'bounty',
   detail:'倒すと１点に加えて相手の連続KO数も得点。最大５点の大物を狙おう。'}
];
export const modeId=n=>Number.isInteger(n)&&n>=0&&n<MODES.length?n:0;
export const ruleFor=n=>MODES[modeId(n)];
export const sizeLabel=(n,mode)=>ruleFor(mode).solo?n*2+'人':n+' vs '+n;
export const weaponFor=(rule,chosen,tags=0)=>rule.sniper?2:rule.bombs?0:rule.relay?[0,1,2][tags%3]:chosen;
export const owner=p=>p.colorId??p.team;
export const viewTeam=(p,id)=>p.individual?Number(p.id!==id):p.team;
export const scopePitch=pitch=>Math.max(-.96,Math.min(.62,pitch));
export const UNIT={ko:'KO',zone:'pt',stars:'★',bounty:'pt',hold:'秒',turf:'%'};
export const PRECISION=60; // seconds are counted in simulation ticks

export function personal(match,p) {
  switch(match.rule.goal){
    case 'turf':return match.rule.solo?match.paint.counts[p.id]:p.points;
    case 'ko':return p.tags;
    default:return p.objective;
  }
}
export function scores(match) {
  if(match.rule.goal==='turf')return match.paint.counts;
  if(match.rule.solo)return match.players.map(p=>personal(match,p));
  if(match.rule.goal==='hold'||match.rule.goal==='zone')return match.score;
  const totals=[0,0];
  for(const p of match.players)totals[p.team]+=personal(match,p);
  return totals;
}
export function rankOf(list,id){
  const mine=list[id],best=Math.max(...list);
  return {rank:1+list.filter(v=>v>mine).length,best,mine,tied:list.filter(v=>v===mine).length>1};
}
export function outcome(match,p){
  const status=rankOf(scores(match),owner(p));
  return status.rank>1?'lose':status.tied?'draw':'win';
}
export function labels(match){
  const a=scores(match);
  if(match.rule.goal==='turf'){
    if(!match.rule.solo)return match.paint.resultLabels();
    return a.map(n=>String(+(n/16).toFixed(2)));
  }
  if(match.rule.goal==='hold'){
    let digits=1;
    while(digits<3&&a[0]!==a[1]&&(a[0]/PRECISION).toFixed(digits)===(a[1]/PRECISION).toFixed(digits))digits++;
    return a.map(x=>(x/PRECISION).toFixed(digits));
  }
  return a.map(String);
}
export const resultUnit=rule=>rule.solo&&rule.goal==='turf'?'m²':UNIT[rule.goal];
export const metricLabel=rule=>({ko:'KO',zone:'エリア塗り',stars:'スター',bounty:'賞金',hold:'占拠時間',turf:rule.solo?'確保面積':'塗った面積'}[rule.goal]);
export function metric(value,goal){
  if(goal==='turf'||goal==='zone')return +(value/16).toFixed(2)+' m²';
  if(goal==='hold')return +(value/PRECISION).toFixed(2)+' 秒';
  return value+' '+UNIT[goal];
}
