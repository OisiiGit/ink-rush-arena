import {protocolsFor} from './lanes.js';

// Only a verified deployment is pinned here. Invitations, query strings,
// local storage and messages from another player cannot select a server.
const published='wss://soda-splash-relay.soda-splash-play.workers.dev/soda/v1';
export const pendingRelay='IP保護用の中継サーバーを準備中です。今はボット戦で遊べます。';
export function relayURL(site=location){
  if(site.hostname.endsWith('.github.io')){
    if(!published)throw new Error(pendingRelay);
    return published;
  }
  // Other deployments must serve their relay on their own origin.
  if(!['https:','http:'].includes(site.protocol))throw new Error(pendingRelay);
  return (site.protocol==='https:'?'wss://':'ws://')+site.host+'/soda/v1';
}
export function waitingForRelay(site=location){
  return site.hostname.endsWith('.github.io')&&!published;
}

export const limitReached='今日はオンライン対戦の利用上限に達しました。日本時間の午前9時にリセットされます。';
const warnings={
  daily:limitReached,
  missing:'ルームが見つかりません。コードを確認してください。',
  playing:'対戦中です。試合が終わってからお試しください。',
  full:'このルームは満員です。',
  busy:'中継が混み合っています。少し待ってからお試しください。',
  pair:'PCの接続画面とコードを確認してください。',
  expired:'接続時間を過ぎました。新しいコードでやり直してください。'
};
export const unavailable='中継サーバーに接続できません。直接接続は行いません。しばらくしてからお試しください。';

// A failed or cancelled relay is always a closed connection. In particular
// there is no second transport which could disclose the user's address.
export function openChannel(request,signal,receive,closed){
  return new Promise((resolve,reject)=>{
    if(signal?.aborted){reject(new Error('接続を中止しました。'));return;}
    const socket=new WebSocket(relayURL(),protocolsFor(request));
    let ready=false,done=false;
    const timeout=setTimeout(()=>finish(unavailable),70000);
    const cancel=()=>finish('接続を中止しました。',true);
    const release=()=>{
      clearTimeout(timeout);
      signal?.removeEventListener('abort',cancel);
    };
    function finish(reason,silent=false){
      if(done)return;
      done=true;release();
      socket.onclose=socket.onmessage=socket.onopen=socket.onerror=null;
      socket.close();
      if(!ready)reject(new Error(reason));
      else if(!silent)closed(reason);
    }
    const channel={
      get buffered(){return socket.bufferedAmount;},
      send(data){
        if(done||socket.readyState!==WebSocket.OPEN)return;
        if(socket.bufferedAmount>2_000_000){finish('中継との通信が滞ったため接続を終了しました。');return;}
        socket.send(JSON.stringify(data));
      },
      close(){finish('接続を終了しました。',true);}
    };
    signal?.addEventListener('abort',cancel,{once:true});
    socket.onopen=()=>channel.send(request);
    socket.onclose=socket.onerror=()=>finish(ready?'中継サーバーとの接続が切れました。':unavailable);
    socket.onmessage=e=>{
      let data;
      if(typeof e.data!=='string'||e.data.length>65536){finish(unavailable);return;}
      try{data=JSON.parse(e.data);}catch{finish(unavailable);return;}
      if(!data||typeof data!=='object')return;
      if(data.action==='error'){
        finish(Object.hasOwn(warnings,data.reason)?warnings[data.reason]:unavailable);
      }else if(!ready){
        if(data.action!=='welcome'){finish(unavailable);return;}
        ready=true;release();resolve({channel,info:data});
      }else receive(data);
    };
  });
}
