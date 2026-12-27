import { labels, rankOf, scores, resultUnit } from './rules.js';
import { PALETTE } from './court.js';
import { GUNS } from './gear.js';

const $=id=>document.getElementById(id);
function update(id,text){
  const el=$(id);
  if(el.textContent!==text)el.textContent=text;
}
export function scoreHud(match,me){
  const {rule}=match;
  const values=scores(match);
  const line=labels(match),unit=resultUnit(rule);
  let note=rule.short;
  if(rule.solo){
    const {rank,mine,best,tied}=rankOf(values,me.id);
    const delta=rule.goal==='ko'?best-mine:+((best-mine)/16).toFixed(2);
    update('mint-score',rank+'位 / '+values.length);
    update('peach-score',line[me.id]+' '+unit);
    $('mint-line').style.width=(best?mine/best*100:0)+'%';
    $('peach-line').style.width=(best?(best-mine)/best*100:0)+'%';
    note+='　'+(rank===1?(tied?'同率トップ':'トップ！'):'首位まで '+delta+unit);
    if(rule.relay)note+='　'+GUNS[me.gun].name;
  }else{
    for(const team of [0,1]){
      const prefix=team?'peach':'mint';
      const width=rule.goal==='turf'?match.paint.percent(team):values[team]*100/Math.max(1,values[0]+values[1]);
      update(prefix+'-score',line[team]+unit);
      $(prefix+'-line').style.width=width.toFixed(2)+'%';
    }
    if(rule.goal==='hold'){
      const setting=match.zones[0].control;
      note='王座　'+(['空席','ミントが占拠中','ピーチが占拠中','争奪中・時計停止'][setting+1]);
    }
    if(rule.goal==='stars')note+='　自分 '+me.objective+' ★';
    if(rule.goal==='bounty')note+='　自分の賞金 '+Math.min(5,me.streak+1)+' pt';
    if(rule.goal==='ko')note+='　自分 '+me.tags+' KO';
  }
  update('rule-note',note);
  if(rule.goal==='zone'){
    const g=$('zone-status');
    if(g.childElementCount!==3){
      g.replaceChildren(...match.zones.map(()=>document.createElement('b')));
    }
    match.zones.forEach((z,i)=>{
      const el=g.children[i];
      el.textContent=z.label;
      el.style.backgroundColor=PALETTE[z.control]||'#b6c8d1';
    });
  }
}
export function mapGoals(g,match,second){
  for(const z of match.zones){
    g.save();
    g.translate(z.x,z.z);if(second)g.rotate(Math.PI);
    g.fillStyle='#112431c7';
    g.lineWidth=.48;
    g.strokeStyle=PALETTE[z.control]||'#ffe053';
    g.beginPath();g.arc(0,0,z.radius,0,Math.PI*2);g.fill();g.stroke();
    g.font='1000 2.95px Nunito, sans-serif';g.textBaseline='middle';g.textAlign='center';
    g.fillStyle='white';g.fillText(z.label==='王座'?'♛':z.label,0,.25);
    g.restore();
  }
  for(const star of match.stars){
    if(star.cool>0)continue;
    g.save();g.translate(star.x,star.z);
    g.fillStyle=star.worth===3?'#ffda18':'#c2fff4';g.strokeStyle='#132f3f';g.lineWidth=.25;
    g.beginPath();
    for(let i=0;i<10;i++){
      const a=i*Math.PI/5,r=(i%2?.61:1.29)*(star.worth===3?1.39:1);
      g.lineTo(Math.sin(a)*r,-Math.cos(a)*r);
    }
    g.closePath();g.fill();g.stroke();g.restore();
  }
}
