import { openChannel } from './gateway.js';

const alphabet='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const cleanMotionCode=value=>String(value||'').toUpperCase().replace(/[-\s]/g,'').slice(0,14);
export const validMotionCode=code=>/^[A-HJ-NP-Z2-9]{14}$/.test(code);
const randomCode=()=>Array.from(crypto.getRandomValues(new Uint8Array(14)),v=>alphabet[v%32]).join('');
export function pairingURL(code){
  const u=new URL(location.href);
  u.search='';u.hash='motion='+code;
  return u.href;
}

export function decodeInput(data){
  if(!Array.isArray(data)||data.length!==9||!data.every(Number.isFinite))return null;
  const [seq,x,y,mask,ax,ay,bx,by,ready]=data;
  const axes=[ax,ay,bx,by];
  if(!Number.isSafeInteger(seq)||seq<1||Math.abs(x)>1e5||Math.abs(y)>1e5||
    !Number.isInteger(mask)||mask<0||mask>65535||axes.some(v=>Math.abs(v)>1)||![0,1].includes(ready))return null;
  return {seq,x,y,state:{axes,mask},ready:!!ready};
}

// A dedicated relay channel carries only nine numeric controls per sample.
// The full pairing code never appears in the socket URL or the access log.
export class MotionLink{
  constructor(changed,receive){
    this.changed=changed;this.receive=receive;
    this.connected=false;this.closed=false;
    this.seq=0;this.x=0;this.y=0;
  }
  async open(code){
    this.sending=!code;
    this.code=code||randomCode();
    if(!validMotionCode(this.code))throw new Error('14文字の接続コードを入力してください。');
    this.abort=new AbortController();
    const failed=message=>{
      if(!this.closed){this.close();this.changed(message);}
    };
    this.fail=failed;
    const lost=()=>failed('コントローラーの中継が切れました。もう一度接続してください。');
    const {channel}=await openChannel({action:this.sending?'pad':'pair',code:this.code},
      this.abort.signal,data=>{
        if(this.closed)return;
        if(data.action==='paired'&&!this.connected){
          this.connected=true;this.last=performance.now();clearTimeout(this.timeout);
          this.changed();return;
        }
        if(this.sending||!this.connected||data.action!=='input')return;
        const row=decodeInput(data.control);
        if(!row||row.seq<=this.seq)return;
        const now=performance.now(),fresh=this.seq&&now-this.last<180&&row.ready;
        const dx=fresh?row.x-this.x:0,dy=fresh?row.y-this.y:0;
        this.last=now;this.x=row.x;this.y=row.y;this.seq=row.seq;
        this.receive(row.state,dx,dy,row.ready,now);
      },lost);
    if(this.closed){channel.close();return;}
    this.conn=channel;
    this.listening=this.sending;
    this.timeout=setTimeout(()=>failed('接続時間を過ぎました。新しいコードでやり直してください。'),this.sending?180000:23000);
    this.changed();
    this.watch=setInterval(()=>{
      if(!this.sending&&this.connected&&performance.now()-this.last>5600)lost();
    },1100);
  }
  send(state,[x,y],ready){
    if(!this.sending||!this.connected||!this.conn||this.closed)return;
    this.x+=x;this.y+=y;
    if(this.conn.buffered>1024)return;
    const axes=state?.axes||[0,0,0,0];
    const cut=v=>Math.round(v*1e5)/1e5;
    try{this.conn.send({action:'input',control:[++this.seq,cut(this.x),cut(this.y),state?.mask||0,...axes.map(cut),+!!ready]});}
    catch{this.fail('接続が切れました。再度ペアリングしてください。');}
  }
  close(){
    if(this.closed)return;
    this.closed=true;this.connected=false;
    clearInterval(this.watch);clearTimeout(this.timeout);
    this.abort?.abort();this.conn?.close();
  }
}
