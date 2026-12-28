// The local server uses the same game protocol as the Cloudflare Worker.
import {WebSocketServer} from 'ws';
import {makeRelay} from './relay-core.mjs';
import {readLane} from './public/src/lanes.js';

export function attachRelay(server,{allowOrigin,consume}={}){
  const relay=makeRelay({consume});
  const wss=new WebSocketServer({noServer:true,maxPayload:65536,perMessageDeflate:{
    clientNoContextTakeover:true,serverNoContextTakeover:true,concurrencyLimit:4,
    zlibDeflateOptions:{level:1,memLevel:6},threshold:1024
  },handleProtocols:protocols=>protocols.has('soda-v1')?'soda-v1':false});
  function upgrade(req,socket,head){
    const lane=readLane(req.headers['sec-websocket-protocol']);
    if(req.url!=='/soda/v1'||!lane||
       !allowOrigin?.(req.headers.origin,req.headers.host)||wss.clients.size>=240){
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }
    wss.handleUpgrade(req,socket,head,ws=>relay.connect(ws,lane));
  }
  server.on('upgrade',upgrade);
  let closed=false;
  function close(){
    if(closed)return;
    closed=true;
    server.off('upgrade',upgrade);
    relay.close();
    for(const ws of wss.clients)ws.terminate();
    wss.close();
  }
  server.once('close',close);
  return {close};
}
