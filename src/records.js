import { playerName } from './squads.js';
import { personal, ruleFor, outcome, modeId, metricLabel, sizeLabel, metric } from './rules.js';
import { COURTS } from './court.js';

const boardKey='soda:records-1',profileKey='soda:profile-1';
const alpha='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const adjectives=['アクア','ラムネ','ゆき','ナギ','そら','うみ','ルナ','サン','みかん','あお','ココ','もも'];
const figures=['ねこ','ペンギン','ロボ','ラッコ','うさぎ','クラゲ','イルカ','マリン','クジラ','もち','シロクマ','リス'];
const read=key=>{try{return JSON.parse(localStorage.getItem(key));}catch{return null;}};
const write=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}};
export function nickname(name){
  return typeof name==='string'?name.slice(0,48).normalize('NFKC')
    .replace(/[^a-zA-Z0-9ぁ-ゖァ-ヺー一-龯々_-]/gu,'').slice(0,6):'';
}
export function cleanCard(input){
  const name=nickname(input?.name);
  if(!name||typeof input?.id!=='string'||!/^[A-HJ-NP-Z2-9]{8}$/.test(input.id))return null;
  return {id:input.id,name};
}

function newCard(){
  const r=crypto.getRandomValues(new Uint8Array(10));
  const name=adjectives[r[0]%adjectives.length]+figures[r[1]%figures.length];
  return {id:Array.from(r.slice(2),v=>alpha[v%32]).join(''),name:nickname(name)};
}

const order=(a,b)=>(b.score??b.points)-(a.score??a.points)||
  (ruleFor(a.mode).solo?0:b.tags-a.tags||a.deaths-b.deaths);
export function standings(rows){
  let position=0;
  return rows.slice().sort(order).map((r,i,list)=>{
    if(!i||order(r,list[i-1])!==0)position=i+1;
    return {...r,position};
  });
}
const valid=r=>r&&[r.points,r.tags,r.deaths].every(v=>Number.isSafeInteger(v)&&v>=0&&v<1000000)&&
  (r.mode===undefined||modeId(r.mode)===r.mode)&&(r.score===undefined||Number.isSafeInteger(r.score)&&r.score>=0)&&[0,1].includes(r.team)&&typeof r.name==='string'&&r.name.length<=12&&COURTS[r.stage]!==undefined;
const items=data=>Array.isArray(data)?data.filter(valid):[];

export class Records {
  constructor(){
    this.profile=cleanCard(read(profileKey))||newCard();
    this.saved=write(profileKey,this.profile);
    const db=read(boardKey);
    this.latest=items(db?.latest).slice(0,12);
    this.rivals=items(db?.rivals).slice(0,1200);
    this.personal=items(db?.personal).slice(0,360);
  }
  rename(value){
    const name=nickname(value);
    if(!name)return false;
    this.profile={...this.profile,name};
    this.saved=write(profileKey,this.profile);
    return true;
  }
  finish(match,id){
    const me=match.players[id],mode=match.mode;
    const online=match.online;
    const state=outcome(match,me);
    const result=state==='draw'?2:state==='win'?me.team:1-me.team;
    const date=Date.now(),stage=match.options.stage;
    const board=standings(match.players.map(p=>{
      const who=p.id===id?this.profile:cleanCard(p.card);
      return {name:who?.name||playerName(p,-1,true),code:who?.id||'',
        me:p.id===id,bot:p.bot,team:p.team,tags:p.tags,deaths:p.deaths,points:p.points,
        stage,result,date,online,size:match.teamSize,player:p.id,mode,score:personal(match,p),state:outcome(match,p)};
    }));
    const own=board.find(row=>row.player===me.id);
    this.latest=board;
    const same=row=>modeId(row.mode)===mode;
    this.personal=[own,...this.personal.filter(same).slice(0,29),...this.personal.filter(r=>!same(r))];
    if(online){
      const best=new Map(this.rivals.filter(same).map(row=>[row.code,row]));
      for(const row of board){
        if(!row.code||row.bot)continue;
        const old=best.get(row.code);
        if(!old||order(row,old)<0)best.set(row.code,row);
      }
      this.rivals=[...standings([...best.values()]).slice(0,100),...this.rivals.filter(r=>!same(r))];
    }
    this.saved=write(boardKey,{latest:this.latest,personal:this.personal,rivals:this.rivals});
    return board;
  }
  list(which,mode=modeId(this.latest[0]?.mode)){
    const same=row=>modeId(row.mode)===mode;
    if(which==='rivals')return standings(this.rivals.filter(same));
    if(which==='personal')return standings(this.personal.filter(same));
    return standings(this.latest);
  }
}

export function drawRecordList(target,records,tab,mode){
  const list=records.list(tab,mode);
  const rule=ruleFor(list[0]?.mode??mode);
  target.replaceChildren();
  const make=(tag,text,cls='')=>{
    const e=document.createElement(tag);
    e.className=cls;e.textContent=text;return e;
  };
  if(!list.length){
    target.append(make('p',tab==='rivals'?'オンライン対戦を終えると、対戦した人の記録がここに並びます。':'このルールで最後まで遊ぶと、ここに記録が残ります。','no-scores'));
    return;
  }
  const heading=make('div','','ranking-row heading');
  heading.append(make('span','順位'),make('span',tab==='personal'?'ステージ':'プレイヤー'),make('span',metricLabel(rule)),make('span',rule.goal==='ko'?'ダウン':'KO'));
  target.append(heading);
  for(const row of list){
    const place=make('div','','ranking-row team-'+row.team);
    if(row.me&&tab!=='personal')place.classList.add('local');
    const label=tab==='personal'?COURTS[row.stage]:row.me?records.profile.name:row.name;
    const name=make('strong',label);
    if(tab==='personal'){
      name.append(make('small',(row.result===2?'引分':row.result===row.team?'勝利':'敗北')+' · '+sizeLabel(row.size,row.mode)+(row.online?' · 通信':' · ひとり')));
    }else if(row.me||row.bot)name.append(make('small',row.me?'あなた':'CPU'));
    else if(row.code)name.append(make('small','#'+row.code.slice(-4)));
    const number=make('b',row.position);
    if(row.position<=3)number.dataset.medal=String(row.position);
    place.append(number,name,make('strong',metric(row.score??row.points,rule.goal)),make('span',rule.goal==='ko'?row.deaths:row.tags));
    target.append(place);
  }
}
