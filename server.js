const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const { randomUUID } = require('crypto');
const PORT = Number(process.env.PORT || 3000), ROOT = __dirname;
const queues = { '1v1': [], ffa: [] };
const clients = new Map();
const server = http.createServer((req,res)=>{
  if(req.url==='/health'||req.url==='/healthz'){res.writeHead(200,{'content-type':'application/json'});return res.end(JSON.stringify({ok:true,service:'playanimecards'}));}
  const pathname=decodeURIComponent((req.url||'/').split('?')[0]);
  const requested=pathname==='/'?'index.html':pathname.replace(/^\/+/, '');
  const filePath=path.resolve(ROOT,requested);
  if(!filePath.startsWith(ROOT+path.sep)&&filePath!==path.join(ROOT,'index.html')){res.writeHead(403);return res.end('Forbidden');}
  fs.readFile(filePath,(err,data)=>{if(err){res.writeHead(404);return res.end('Not found');}const ext=path.extname(filePath).toLowerCase();const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json'};res.writeHead(200,{'content-type':types[ext]||'application/octet-stream','cache-control':ext==='.html'?'no-cache':'public, max-age=3600'});res.end(data);});
});
const wss=new WebSocket.Server({server});
const send=(ws,data)=>{if(ws.readyState===WebSocket.OPEN)ws.send(JSON.stringify(data));};
function lobbyBroadcast(data,except){for(const [ws,p] of clients)if(ws!==except)send(ws,data);}
function lobbySnapshot(ws){const me=clients.get(ws);send(ws,{type:'lobby_state',selfId:me.id,players:[...clients.values()].map(({id,name,level,x,y,color,initials})=>({id,name,level,x,y,color,initials}))});}
function broadcastQueue(mode){const count=queues[mode].length;queues[mode].forEach(p=>send(p.ws,{type:'queued',players:count,mode}));}
function removeFromQueues(ws){for(const mode of Object.keys(queues)){queues[mode]=queues[mode].filter(p=>p.ws!==ws);broadcastQueue(mode);}}
function makeMatch(mode,group){const roomId=randomUUID().slice(0,8).toUpperCase();const players=group.map(p=>({id:p.id,name:p.name,level:p.level}));const payload={type:'matched',mode,roomId,players};group.forEach(p=>{p.roomId=roomId;p.mode=mode;send(p.ws,payload);});}
function tryMatch(mode){const q=queues[mode];if(mode==='1v1'){while(q.length>=2)makeMatch(mode,q.splice(0,2));}else if(q.length>=2)makeMatch(mode,q.splice(0,Math.min(8,q.length)));}
wss.on('connection',ws=>{
 const p={id:randomUUID(),name:'Player',level:1,x:0,y:0,color:'#a78bfa',initials:'P',ws,roomId:null,mode:null};clients.set(ws,p);lobbySnapshot(ws);lobbyBroadcast({type:'lobby_player',player:{id:p.id,name:p.name,level:p.level,x:p.x,y:p.y,color:p.color,initials:p.initials},selfId:p.id},ws);
 ws.on('message',raw=>{let m;try{m=JSON.parse(raw.toString());}catch{return;}
  if(m.type==='queue'){const mode=m.mode;if(!['1v1','ffa'].includes(mode))return send(ws,{type:'error',message:'Unknown queue mode.'});removeFromQueues(ws);p.name=String(m.name||'Player').slice(0,24);p.level=Math.max(1,Math.min(9999,Number(m.level)||1));queues[mode].push(p);broadcastQueue(mode);tryMatch(mode);}
  else if(m.type==='lobby_move'){p.x=Math.max(-10000,Math.min(10000,Number(m.x)||0));p.y=Math.max(-10000,Math.min(10000,Number(m.y)||0));p.name=String(m.name||p.name).slice(0,24);p.level=Math.max(1,Math.min(9999,Number(m.level)||1));p.color=/^#[0-9a-f]{6}$/i.test(m.color||'')?m.color:p.color;p.initials=String(m.initials||'P').slice(0,4);lobbyBroadcast({type:'lobby_player',player:{id:p.id,name:p.name,level:p.level,x:p.x,y:p.y,color:p.color,initials:p.initials},selfId:p.id},ws);}
  else if(m.type==='leave'){removeFromQueues(ws);p.roomId=null;p.mode=null;}
 });
 const cleanup=()=>{removeFromQueues(ws);clients.delete(ws);lobbyBroadcast({type:'lobby_leave',id:p.id});};ws.on('close',cleanup);ws.on('error',cleanup);
});
server.listen(PORT,'0.0.0.0',()=>console.log(`Anime Card Arena listening on port ${PORT}`));
