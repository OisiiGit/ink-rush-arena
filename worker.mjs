import {DurableObject} from 'cloudflare:workers';
import {makeRelay} from './relay-core.mjs';
import {DailyBudget,LobbyCredits} from './daily-budget.mjs';
import {readLane} from './public/src/lanes.js';

const ORIGIN='https://oisiigit.github.io';
const PROTOCOL='soda-v1';
const reply=(status,body='{}')=>new Response(body,{status,headers:{
  'Content-Type':'application/json','Cache-Control':'no-store',
  'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
  'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"
}});

export default {
  async fetch(request,env){
    const url=new URL(request.url);
    if(request.method!=='GET')return reply(404);
    if(url.search)return reply(403);
    if(url.pathname==='/health')return reply(200,'{"service":"soda-relay","protocol":1}');
    const h=request.headers;
    const lane=readLane(h.get('Sec-WebSocket-Protocol'));
    if(url.pathname!=='/soda/v1'||h.get('Upgrade')?.toLowerCase()!=='websocket'||
       h.get('Origin')!==ORIGIN||!lane)return reply(403);
    // Keep the random queue together. Private games, mode-specific queues
    // and controller pairs use separate objects. No identifying headers pass through.
    const lobby=env.LOBBY.getByName(lane,{locationHint:'apac-ne'});
    try{
      return await lobby.fetch('https://game.internal/connect',{headers:{Upgrade:'websocket','X-Game-Lane':lane}});
    }catch{
      return reply(503);
    }
  }
};

// The only durable game record is the daily allowance. One counter coordinates
// credit reservations across lobbies without receiving any player data.
export class SodaMeter extends DurableObject {
  constructor(ctx,env){
    super(ctx,env);
    this.budget=new DailyBudget(ctx.storage.kv);
  }
  reserve(){
    if(!this.budget.consume(1200))return null;
    return {day:this.budget.day,units:1200};
  }
}

// Game data is disposable. A worker update ends rounds and clears all seats.
// Each lobby stays awake while players are connected and drops its last timer
// as soon as they leave. WebSocket upgrades require a fetch handler.
export class SodaLobby extends DurableObject {
  constructor(ctx,env){
    super(ctx,env);
    this.credits=new LobbyCredits(
      ()=>this.env.METER.getByName('soda-daily',{locationHint:'apac-ne'}).reserve(),
      promise=>this.ctx.waitUntil(promise)
    );
    this.relay=makeRelay({maxClients:32,consume:units=>this.credits.consume(units)});
  }
  async fetch(request){
    if(request.headers.get('Upgrade')?.toLowerCase()!=='websocket')return reply(403);
    await this.credits.prepare();
    const [client,server]=Object.values(new WebSocketPair());
    server.accept();
    this.relay.connect(server,request.headers.get('X-Game-Lane'));
    return new Response(null,{status:101,webSocket:client,headers:{'Sec-WebSocket-Protocol':PROTOCOL}});
  }
}
