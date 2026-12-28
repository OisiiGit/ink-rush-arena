// Usage is documented in RELAY.md. The client accepts a pinned deployment,
// never a relay URL received from another player or invitation.
import assert from 'node:assert/strict';
import {once} from 'node:events';
import {createHash} from 'node:crypto';
import {readFile,writeFile} from 'node:fs/promises';
import {WebSocket} from 'ws';
import {protocolsFor} from '../public/src/lanes.js';

const [action,host]=process.argv.slice(2);
if(!['--check','--set','--disable'].includes(action)||
    (action==='--disable'?host!==undefined:!/^https:\/\/soda-splash-relay\.[a-z0-9][a-z0-9-]{0,61}[a-z0-9]\.workers\.dev$/.test(host||''))){
  throw new Error('Specify --check or --set with your verified HTTPS Workers origin, or --disable alone.');
}

const endpoint=host?'wss://'+new URL(host).hostname:'';
const path=endpoint?endpoint+'/soda/v1':'';
if(path){
  const result=await fetch(host+'/health',{redirect:'error',signal:AbortSignal.timeout(85000)});
  assert.equal(result.status,200);
  const check=await result.json();
  assert.equal(check.service,'soda-relay');assert.equal(check.protocol,1);
  const open=[];
  try{
    for(let seat=0;seat<=1;seat++){
      const join={action:seat?'join':'open',teamSize:2,mode:0,code:open[0]?.roomCode};
      const socket=new WebSocket(path,protocolsFor(join),{
        origin:'https://oisiigit.github.io',maxPayload:65536,handshakeTimeout:15000,followRedirects:false
      });
      open.push(socket);
      socket.on('error',()=>{});
      await once(socket,'open',{signal:AbortSignal.timeout(16000)});
      const read=once(socket,'message',{signal:AbortSignal.timeout(12000)});
      const joined=seat===1?once(open[0],'message',{signal:AbortSignal.timeout(12000)}):null;
      socket.send(JSON.stringify(join));
      const [response,arrival]=await Promise.all([read,joined]);
      const welcome=JSON.parse(response[0]);
      assert.equal(welcome.action,'welcome');assert.equal(welcome.seat,seat);
      assert.match(welcome.code,/^[A-HJ-NP-Z2-9]{6}$/);
      if(seat===0)socket.roomCode=welcome.code;
      else{
        assert.equal(welcome.code,open[0].roomCode);
        assert.deepEqual(JSON.parse(arrival[0]),{action:'joined',from:1});
      }
    }
    const read=once(open[0],'message',{signal:AbortSignal.timeout(12000)});
    open[1].send(JSON.stringify({action:'data',packet:{type:'ping'},to:0}));
    assert.deepEqual(JSON.parse((await read)[0]),{action:'data',from:1,packet:{type:'ping'}});
  }finally{for(const socket of open)socket.terminate();}
  console.log('Health, origin, private handshake and message routing passed.');
}

if(action!=='--check'){
  const gateway=new URL('../public/src/gateway.js',import.meta.url);
  const page=new URL('../public/index.html',import.meta.url);
  const read=async file=>(await readFile(file,'utf8')).replace(/\r\n/g,'\n');
  const oldClient=await read(gateway);
  const oldHtml=await read(page);
  const digest=(data,enc)=>createHash('sha256').update(data).digest(enc);
  const current=/^const published='[^']*';$/m;
  assert(current.test(oldClient),'Unrecognised gateway');
  const client=oldClient.replace(current,"const published='"+path+"';");
  const pattern=/connect-src 'self'(?: wss:\/\/soda-splash-relay\.[a-z0-9-]+\.workers\.dev)?;/;
  assert(pattern.test(oldHtml),'Review the connection policy first');
  const asset=/"\.\/src\/gateway\.js\?v=[a-z0-9-]+"/;
  assert(asset.test(oldHtml),'Missing gateway import');
  const updated=oldHtml.replace(pattern,"connect-src 'self'"+(endpoint?' '+endpoint:'')+';')
    .replace(asset,'"./src/gateway.js?v=relay-'+digest(client,'hex').slice(0,12)+'"');
  const importMap=text=>text.match(/<script type="importmap">([\s\S]*?)<\/script>/)[1];
  const hash=text=>"'sha256-"+digest(importMap(text),'base64')+"'";
  assert(oldHtml.includes(hash(oldHtml)),'Review the import map integrity first');
  const html=updated.replace(hash(oldHtml),hash(updated));
  await writeFile(gateway,client);
  await writeFile(page,html);
  console.log('Local gateway and browser policy updated. Test and review before publishing.');
}
