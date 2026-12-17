const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const { randomUUID } = require('crypto');
const PORT = Number(process.env.PORT || 3000), ROOT = __dirname;
const queues = { '1v1': [], '2v2': [] };
const clients = new Map();
const rooms = new Map();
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
function lobbyBroadcast(data,except){for(const [ws] of clients)if(ws!==except)send(ws,data);}
function lobbySnapshot(ws){const me=clients.get(ws);send(ws,{type:'lobby_state',selfId:me.id,players:[...clients.values()].map(({id,name,level,x,y,color,initials})=>({id,name,level,x,y,color,initials}))});}
function broadcastQueue(mode){const count=queues[mode].length;queues[mode].forEach(p=>send(p.ws,{type:'queued',players:count,mode}));}
function removeFromQueues(ws){for(const mode of Object.keys(queues)){queues[mode]=queues[mode].filter(p=>p.ws!==ws);broadcastQueue(mode);}}
function roomPlayers(room){return room.members.map(p=>({id:p.id,name:p.name,level:p.level,team:p.team||null}));}
function publishRoom(room){const payload={type:'matched',mode:room.mode,roomId:room.id,players:roomPlayers(room)};room.members.forEach(p=>{p.roomId=room.id;p.mode=room.mode;send(p.ws,payload);});}
function makeMatch(mode,group){
 const room={id:randomUUID().slice(0,8).toUpperCase(),mode,members:group};
 if(mode==='2v2')group.forEach((p,i)=>p.team=i<2?'A':'B');
 else group.forEach(p=>p.team=null);
 rooms.set(room.id,room);publishRoom(room);
}
function joinFfa(p){
 let room=[...rooms.values()].find(r=>r.mode==='ffa'&&r.members.length<24);
 if(!room){room={id:randomUUID().slice(0,8).toUpperCase(),mode:'ffa',members:[]};rooms.set(room.id,room);}
 if(!room.members.includes(p))room.members.push(p);
 publishRoom(room);
}
function tryMatch(mode){const q=queues[mode],size=mode==='1v1'?2:4;while(q.length>=size)makeMatch(mode,q.splice(0,size));}
function leaveRoom(p){if(!p.roomId)return;const room=rooms.get(p.roomId);if(room){room.members=room.members.filter(x=>x!==p);if(room.members.length)publishRoom(room);else rooms.delete(room.id);}p.roomId=null;p.mode=null;p.team=null;}
wss.on('connection',ws=>{
 const p={id:randomUUID(),name:'Player',level:1,x:0,y:0,color:'#a78bfa',initials:'P',ws,roomId:null,mode:null,team:null};clients.set(ws,p);lobbySnapshot(ws);lobbyBroadcast({type:'lobby_player',player:{id:p.id,name:p.name,level:p.level,x:p.x,y:p.y,color:p.color,initials:p.initials},selfId:p.id},ws);
 ws.on('message',raw=>{let m;try{m=JSON.parse(raw.toString());}catch{return;}
  if(m.type==='queue'){
   const mode=m.mode;if(!['1v1','2v2','ffa'].includes(mode))return send(ws,{type:'error',message:'Unknown game mode.'});
   removeFromQueues(ws);leaveRoom(p);p.name=String(m.name||'Player').trim().slice(0,24)||'Player';p.level=Math.max(1,Math.min(9999,Number(m.level)||1));
   if(mode==='ffa'){joinFfa(p);return;}
   queues[mode].push(p);broadcastQueue(mode);tryMatch(mode);
  }
  else if(m.type==='lobby_move'){p.x=Math.max(-10000,Math.min(10000,Number(m.x)||0));p.y=Math.max(-10000,Math.min(10000,Number(m.y)||0));p.name=String(m.name||p.name).trim().slice(0,24)||p.name;p.level=Math.max(1,Math.min(9999,Number(m.level)||1));p.color=/^#[0-9a-f]{6}$/i.test(m.color||'')?m.color:p.color;p.initials=String(m.initials||'P').slice(0,4);lobbyBroadcast({type:'lobby_player',player:{id:p.id,name:p.name,level:p.level,x:p.x,y:p.y,color:p.color,initials:p.initials},selfId:p.id},ws);}
  else if(m.type==='leave'){removeFromQueues(ws);leaveRoom(p);}
 });
 const cleanup=()=>{removeFromQueues(ws);leaveRoom(p);clients.delete(ws);lobbyBroadcast({type:'lobby_leave',id:p.id});};ws.on('close',cleanup);ws.on('error',cleanup);
});
server.listen(PORT,'0.0.0.0',()=>console.log(`Anime Nexus server listening on port ${PORT}`));
