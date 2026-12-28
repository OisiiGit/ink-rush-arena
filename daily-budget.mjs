// Cloudflare counts each upgrade as a Durable Object request and 20 incoming
// WebSocket messages as one request. Leave 10% of the free daily allocation
// unused. This is a service cutoff, not a substitute for a Free account.
const DAY=86400000;
export const DAILY_UNITS=90_000*20;
export class DailyBudget {
  constructor(kv,clock=Date.now,limit=DAILY_UNITS) {
    this.kv=kv;this.clock=clock;this.limit=limit;
    this.day=-1;this.left=0;
  }
  consume(units) {
    if(!Number.isSafeInteger(units)||units<1)return false;
    const day=Math.floor(this.clock()/DAY);
    if(this.day!==day){this.day=day;this.left=0;}
    if(this.left<units){
      // Reserve blocks in SQLite before using them. A restart may spend a
      // partial block, but cannot give a previous block back to this process.
      const prev=this.kv.get('daily');
      const spent=prev?.day===day?prev.spent:0;
      if(!Number.isSafeInteger(spent)||spent<0||spent>this.limit)return false;
      const next=Math.min(this.limit-spent,Math.max(1200,units-this.left));
      if(next+this.left<units)return false;
      this.kv.put('daily',{day,spent:spent+next});
      this.left+=next;
    }
    this.left-=units;
    return true;
  }
}

// A lobby reserves a small batch over RPC. Only the shared meter touches
// persistent storage. Refill early without stalling a running game tick.
export class LobbyCredits {
  constructor(reserve,keepAlive,clock=Date.now) {
    this.reserve=reserve;this.keepAlive=keepAlive;this.clock=clock;
    this.day=-1;this.left=0;this.pending=null;this.blocked=false;
  }
  rollover(){
    const day=Math.floor(this.clock()/DAY);
    if(this.day===day)return;
    this.day=day;this.left=0;this.blocked=false;this.pending=null;
  }
  async refill(){
    this.rollover();
    if(this.pending)return this.pending;
    if(this.blocked)return;
    const day=this.day;
    this.pending=Promise.resolve().then(()=>this.reserve()).then(grant=>{
      if(this.day!==day)return;
      if(grant?.day===day&&grant.units===1200)this.left+=grant.units;
      else this.blocked=true;
    }).catch(()=>{}).finally(()=>{
      if(this.day===day)this.pending=null;
    });
    return this.pending;
  }
  async prepare(){
    this.rollover();
    if(this.left<40)await this.refill();
  }
  consume(units){
    const newDay=this.day!==Math.floor(this.clock()/DAY);
    this.rollover();
    if(units===1&&this.left<units&&(newDay||this.pending)){
      return this.refill().then(()=>this.left>=units&&this.consume(units));
    }
    if(this.left<units)return false;
    this.left-=units;
    if(this.left<=320&&!this.pending&&!this.blocked)this.keepAlive(this.refill());
    return true;
  }
}
