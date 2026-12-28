import {createServer} from 'node:http';
import {attachRelay} from './broker.mjs';

// Serve just the WebSocket endpoint and one health response. Game files
// are served by GitHub Pages. No account data or room list is exposed here.
const server=createServer((req,res)=>{
  const ok=req.method==='GET'&&req.url==='/health';
  res.writeHead(ok?200:404,{'Content-Type':'application/json','Cache-Control':'no-store',
    'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
    'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'"});
  res.end(ok?'{"service":"soda-relay","protocol":1}':'{}');
});
const relay=attachRelay(server,{allowOrigin:origin=>origin==='https://oisiigit.github.io'});
server.listen(Number(process.env.PORT||8080),'0.0.0.0',()=>console.log('Soda relay ready'));
function stop(){relay.close();server.close();}
process.once('SIGINT',stop);process.once('SIGTERM',stop);
