const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');
const { randomUUID } = require('crypto');

const PORT = Number(process.env.PORT || 3000), ROOT = __dirname;
const queues = { '1v1': [], '2v2': [] };
let ffaRoom = null;
const clients = new Map(), rooms = new Map(), lobbyPlayers = new Map(), waveRooms = new Map();
const send = (ws, data) => { if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data)); };
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, Number(n) || 0));
const publicPlayer = p => ({ id:p.id, name:p.name, level:p.level, character:p.character, color:p.color, x:p.x, y:p.y, hp:p.hp, maxHp:p.maxHp, alive:p.alive, team:p.team });

const server = http.createServer((req,res) => {
  if (req.url === '/health' || req.url === '/healthz') {
    res.writeHead(200, {'content-type':'application/json'});
    return res.end(JSON.stringify({ok:true,service:'anime-card-arena',rooms:rooms.size,players:clients.size}));
  }
  const pathname = decodeURIComponent((req.url || '/').split('?')[0]);
  const requested = pathname === '/' ? 'index.html' : pathname.replace(/^\/+/, '');
  const filePath = path.resolve(ROOT, requested);
  if (!filePath.startsWith(ROOT + path.sep) && filePath !== path.join(ROOT,'index.html')) { res.writeHead(403); return res.end('Forbidden'); }
  fs.readFile(filePath, (err,data) => {
    if (err) { res.writeHead(404); return res.end('Not found'); }
    const ext = path.extname(filePath).toLowerCase();
    const types = {'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json','.mp3':'audio/mpeg','.mp4':'video/mp4'};
    res.writeHead(200, {'content-type':types[ext] || 'application/octet-stream','cache-control':ext==='.html' || ext==='.js' ? 'no-cache' : 'public, max-age=3600'});
    if (path.basename(filePath) === 'index.html') {
      const html = data.toString('utf8').replace('</script></body></html>', '</script><script src="/realtime-combat.js"></script></body></html>');
      data = Buffer.from(html, 'utf8');
    }
    res.end(data);
  });
});
const wss = new WebSocket.Server({server});
function broadcastRoom(room, data, except) {
  for (const p of room.players.values()) if (p.ws !== except) send(p.ws, data);
}
function removeFromQueues(ws) {
  for (const mode of Object.keys(queues)) queues[mode] = queues[mode].filter(p => p.ws !== ws);
  for (const mode of Object.keys(queues)) {
    const q = queues[mode];
    q.forEach(p => send(p.ws,{type:'queued',mode,players:q.length}));
  }
}
function finishRoom(room, winnerTeam, reason) {
  if (!room || room.finished) return;
  room.finished = true;
  broadcastRoom(room,{type:'match_over',winnerTeam,winnerId:room.mode==='1v1'?winnerTeam:null,mode:room.mode,reason});
  setTimeout(() => rooms.delete(room.id), 30000);
}
function makeMatch(mode, group) {
  const id = randomUUID().slice(0,8).toUpperCase();
  const room = {id,mode,players:new Map(),createdAt:Date.now(),finished:false,lastDomain:null,clashTimer:null};
  group.forEach((p,i) => {
    p.roomId=id; p.mode=mode; p.team=mode==='2v2' ? (i<2?'A':'B') : null;
    p.x = mode==='2v2' ? (p.team==='A'?180:720) : (i%2?700:200);
    p.y = mode==='2v2' ? (i%2?360:160) : 260+(i%3)*70;
    p.hp=p.maxHp; p.alive=true; p.lastAttack=0; p.lastAbility=0; p.lastState=0; p.domain=null;
    room.players.set(p.id,p);
  });
  rooms.set(id,room);
  for (const p of group) send(p.ws,{type:'matched',mode,roomId:id,selfId:p.id,team:p.team,players:[...room.players.values()].map(publicPlayer)});
  broadcastRoom(room,{type:'room_state',players:[...room.players.values()].map(publicPlayer)});
}
function tryMatch(mode) {
  const q=queues[mode];
  if (mode==='1v1') while(q.length>=2) makeMatch(mode,q.splice(0,2));
  else if (mode==='2v2') while(q.length>=4) makeMatch(mode,q.splice(0,4));
}
function joinFfa(p) {
  if (!ffaRoom || ffaRoom.finished || !rooms.has(ffaRoom.id)) {
    const id=randomUUID().slice(0,8).toUpperCase();
    ffaRoom={id,mode:'ffa',players:new Map(),createdAt:Date.now(),finished:false,lastDomain:null,clashTimer:null};
    rooms.set(id,ffaRoom);
  }
  const room=ffaRoom;
  p.roomId=room.id; p.mode='ffa'; p.team=null;
  const n=room.players.size;
  p.x=clamp(100+(n%8)*95,40,860); p.y=clamp(90+(Math.floor(n/8)%4)*105,40,480);
  p.hp=p.maxHp; p.alive=true; p.lastAttack=0; p.lastAbility=0; p.lastState=0; p.domain=null;
  room.players.set(p.id,p);
  send(p.ws,{type:'matched',mode:'ffa',roomId:room.id,selfId:p.id,team:null,players:[...room.players.values()].map(publicPlayer)});
  broadcastRoom(room,{type:'room_state',players:[...room.players.values()].map(publicPlayer)});
}
function enemiesOf(room, attacker, target) {
  if (!target || target.id===attacker.id || !target.alive) return false;
  return room.mode!=='2v2' || target.team!==attacker.team;
}
function applyDamage(room, attacker, target, amount) {
  if (!enemiesOf(room,attacker,target)) return;
  const damage=clamp(amount,1,100);
  target.hp=Math.max(0,target.hp-damage);
  broadcastRoom(room,{type:'player_hit',attackerId:attacker.id,targetId:target.id,damage,hp:target.hp,maxHp:target.maxHp});
  if (target.hp<=0) {
    target.alive=false;
    broadcastRoom(room,{type:'player_down',playerId:target.id,attackerId:attacker.id});
    const living=[...room.players.values()].filter(p=>p.alive);
    const teams=new Set(living.map(p=>p.team || p.id));
    if (room.mode !== 'ffa' && (living.length<=1 || (room.mode==='2v2' && teams.size<=1))) finishRoom(room,living[0]?.team || living[0]?.id || null,'elimination');
  }
}
function findAimTarget(room, attacker, x, y, radius=46) {
  return [...room.players.values()].filter(p=>enemiesOf(room,attacker,p))
    .map(p=>({p,d:Math.hypot(p.x-x,p.y-y)})).filter(v=>v.d<=radius).sort((a,b)=>a.d-b.d)[0]?.p;
}
function handleAttack(room,p,m) {
  const now=Date.now(); if(now-p.lastAttack<130 || !p.alive) return; p.lastAttack=now;
  const x=clamp(m.x,0,900), y=clamp(m.y,0,520);
  const target=findAimTarget(room,p,x,y,52);
  if(target) applyDamage(room,p,target,clamp(m.damage,5,22));
  broadcastRoom(room,{type:'attack_fx',playerId:p.id,x:p.x,y:p.y,aimX:x,aimY:y,kind:'basic',color:p.color,at:now},p.ws);
}
function handleAbility(room,p,m) {
  const now=Date.now(); if(now-p.lastAbility<450 || !p.alive) return; p.lastAbility=now;
  const kind=String(m.kind||'').slice(0,32), x=clamp(m.x,0,900), y=clamp(m.y,0,520);
  const definitions={
    gojo_1:{radius:185,damage:26},gojo_3:{radius:210,damage:46},gojo_4:{radius:100,damage:78},
    gojo_5:{radius:420,damage:34},skill_0:{radius:155,damage:26},skill_1:{radius:185,damage:32},
    skill_2:{radius:330,damage:38},skill_3:{radius:260,damage:44},skill_4:{radius:420,damage:52},domain:{radius:420,damage:42},ultimate:{radius:360,damage:62},rct:{radius:0,damage:0}
  };
  const def=definitions[kind]||definitions.skill_0;
  if(kind==='rct') { p.hp=Math.min(p.maxHp,p.hp+Math.min(30,p.maxHp-p.hp)); broadcastRoom(room,{type:'player_state',player:publicPlayer(p)}); return; }
  const cx=Math.hypot(x-p.x,y-p.y)<620?x:p.x, cy=Math.hypot(x-p.x,y-p.y)<620?y:p.y;
  const targets=[...room.players.values()].filter(t=>enemiesOf(room,p,t)&&Math.hypot(t.x-cx,t.y-cy)<=def.radius);
  targets.forEach(t=>applyDamage(room,p,t,def.damage));
  broadcastRoom(room,{type:'attack_fx',playerId:p.id,x:p.x,y:p.y,aimX:cx,aimY:cy,kind,color:p.color},p.ws);
}
function domainKind(player, domain) {
  const character=String(player.character||'').toLowerCase(), name=String(domain?.name||'').toLowerCase();
  if(character==='gojo'||/unlimited void/.test(name)) return 'gojo';
  if(character.startsWith('sukuna-')&&/malevolent shrine/.test(name)) return 'sukuna';
  return 'other';
}
function handleDomain(room,p,m) {
  if(!p.alive)return;
  const now=Date.now();
  p.domain={at:now,strength:clamp(m.strength,1,999),name:String(m.name||'Domain').slice(0,40),kind:domainKind(p,{name:m.name})};
  broadcastRoom(room,{type:'domain_opened',playerId:p.id,name:p.domain.name,at:now,kind:p.domain.kind});
  if(!room.domainTick)room.domainTick=setInterval(()=>{
    for(const caster of room.players.values()){
      if(!caster.alive||!caster.domain||caster.domain.kind!=='sukuna')continue;
      for(const target of room.players.values()){
        if(target.id===caster.id||!target.alive||!enemiesOf(room,caster,target)||Math.hypot(target.x-caster.x,target.y-caster.y)>460)continue;
        if(String(target.character||'').toLowerCase()==='gojo'){
          target.hp=Math.min(target.maxHp,target.hp+5);
          broadcastRoom(room,{type:'player_state',player:publicPlayer(target)});
        }else applyDamage(room,caster,target,8);
        broadcastRoom(room,{type:'domain_slash',casterId:caster.id,targetId:target.id,x:target.x,y:target.y});
      }
    }
    if(![...room.players.values()].some(q=>q.domain)){clearInterval(room.domainTick);room.domainTick=null;}
  },600);
  const other=[...room.players.values()].find(q=>q.id!==p.id&&q.alive&&q.domain&&Math.abs(now-q.domain.at)<=3000&&((p.domain.kind==='gojo'&&q.domain.kind==='sukuna')||(p.domain.kind==='sukuna'&&q.domain.kind==='gojo')));
  if(other&&!room.clashTimer){
    const gojo=p.domain.kind==='gojo'?p:other,sukuna=p.domain.kind==='sukuna'?p:other;
    broadcastRoom(room,{type:'domain_clash_start',playerA:gojo.id,playerB:sukuna.id,gojoName:gojo.domain.name,sukunaName:sukuna.domain.name,endsAt:now+3000});
    room.clashTimer=setTimeout(()=>{
      if(!gojo.domain||!sukuna.domain){room.clashTimer=null;return;}
      broadcastRoom(room,{type:'domain_clash',winnerId:gojo.id,loserId:sukuna.id});
      applyDamage(room,gojo,sukuna,Math.min(sukuna.hp,65));
      gojo.domain=null;sukuna.domain=null;room.clashTimer=null;
    },3000);
  }
}
wss.on('connection',ws=>{
  const p={id:randomUUID(),ws,name:'Player',level:1,character:'',color:'#8bd5ff',x:450,y:260,hp:110,maxHp:110,alive:true,team:null,roomId:null,mode:null,lastAttack:0,lastAbility:0,lastState:0,domain:null};
  clients.set(ws,p);
  ws.on('message',raw=>{
    let m; try{m=JSON.parse(raw.toString());}catch{return;}
    if(m.type==='lobby_join') {
      p.name=String(m.name||'Player').slice(0,24);p.level=clamp(m.level,1,9999);
      p.character=String(m.character||'').slice(0,32);p.color=/^#[0-9a-f]{6}$/i.test(m.color||'')?m.color:p.color;
      p.lobby={x:clamp(m.x,-900,900),y:clamp(m.y,-600,600),name:p.name,initials:String(m.initials||'P').slice(0,4),color:p.color,level:p.level};
      lobbyPlayers.set(p.id,p);
      send(ws,{type:'lobby_state',selfId:p.id,players:[...lobbyPlayers.values()].map(q=>({id:q.id,...q.lobby}))});
      for(const q of lobbyPlayers.values())if(q.id!==p.id)send(q.ws,{type:'lobby_player',selfId:q.id,player:{id:p.id,...p.lobby}});
    } else if(m.type==='lobby_move') {
      p.name=String(m.name||p.name||'Player').slice(0,24);p.level=clamp(m.level,1,9999);
      p.character=String(m.character||p.character||'').slice(0,32);p.color=/^#[0-9a-f]{6}$/i.test(m.color||'')?m.color:p.color;
      p.lobby={x:clamp(m.x,-900,900),y:clamp(m.y,-600,600),name:p.name,initials:String(m.initials||'P').slice(0,4),color:p.color,level:p.level};
      lobbyPlayers.set(p.id,p);
      for(const q of lobbyPlayers.values())if(q.id!==p.id)send(q.ws,{type:'lobby_player',selfId:q.id,player:{id:p.id,...p.lobby}});
    } else if(m.type==='queue') {
      const mode=m.mode;
      if(!['1v1','2v2','ffa'].includes(mode)) return send(ws,{type:'error',message:'Unknown matchmaking mode.'});
      if (p.roomId) { const old=rooms.get(p.roomId); if(old){old.players.delete(p.id);broadcastRoom(old,{type:'player_left',playerId:p.id});} p.roomId=null; }
      removeFromQueues(ws);
      p.name=String(m.name||'Player').slice(0,24); p.level=clamp(m.level,1,9999);
      p.character=String(m.character||'').slice(0,32); p.color=/^#[0-9a-f]{6}$/i.test(m.color||'')?m.color:p.color;
      p.maxHp=clamp(m.maxHp,80,500)||110; p.hp=p.maxHp;
      if (mode==='ffa') { joinFfa(p); return; }
      queues[mode].push(p); queues[mode].forEach(q=>send(q.ws,{type:'queued',mode,players:queues[mode].length})); tryMatch(mode);
    } else if(m.type==='wave_host') {
      if(p.roomId)return send(ws,{type:'error',message:'Leave your current match first.'});
      const id=randomUUID().slice(0,6).toUpperCase(), maxPlayers=clamp(m.maxPlayers,1,5)||5;
      const room={id,mode:'wave',hostId:p.id,maxPlayers,difficulty:['easy','normal','hard','nightmare'].includes(m.difficulty)?m.difficulty:'normal',players:new Map(),createdAt:Date.now(),finished:false};
      p.name=String(m.name||'Player').slice(0,24);p.character=String(m.character||'').slice(0,32);p.color=/^#[0-9a-f]{6}$/i.test(m.color||'')?m.color:p.color;p.maxHp=clamp(m.maxHp,80,500)||110;p.hp=p.maxHp;p.roomId=id;p.mode='wave';p.team=null;p.alive=true;p.x=450;p.y=260;room.players.set(p.id,p);waveRooms.set(id,room);rooms.set(id,room);
      send(ws,{type:'wave_room_created',roomId:id,selfId:p.id,hostId:p.id,maxPlayers,difficulty:room.difficulty,players:1});
    } else if(m.type==='wave_join') {
      const room=waveRooms.get(String(m.roomId||'').toUpperCase());
      if(!room||room.started||room.players.size>=room.maxPlayers)return send(ws,{type:'error',message:'Wave room is unavailable or full.'});
      if(p.roomId)return send(ws,{type:'error',message:'Leave your current match first.'});
      p.name=String(m.name||'Player').slice(0,24);p.character=String(m.character||'').slice(0,32);p.color=/^#[0-9a-f]{6}$/i.test(m.color||'')?m.color:p.color;p.maxHp=clamp(m.maxHp,80,500)||110;p.hp=p.maxHp;p.roomId=room.id;p.mode='wave';p.team=null;p.alive=true;p.x=450;p.y=260;room.players.set(p.id,p);
      for(const q of room.players.values())send(q.ws,{type:'wave_lobby_update',roomId:room.id,selfId:q.id,hostId:room.hostId,maxPlayers:room.maxPlayers,difficulty:room.difficulty,players:[...room.players.values()].map(publicPlayer)});
    } else if(m.type==='wave_start') {
      const room=waveRooms.get(String(m.roomId||'').toUpperCase());
      if(!room||room.hostId!==p.id||room.started)return send(ws,{type:'error',message:'Only the host can start this Wave.'});
      room.started=true;
      for(const [i,q] of [...room.players.values()].entries()){q.alive=true;q.hp=q.maxHp;q.x=450+(i%2?80:-80);q.y=260+(i%3)*35;send(q.ws,{type:'matched',mode:'wave',roomId:room.id,selfId:q.id,team:null,difficulty:room.difficulty,players:[...room.players.values()].map(publicPlayer)});}
    } else if(m.type==='wave_list') {
      send(ws,{type:'wave_rooms',rooms:[...waveRooms.values()].filter(r=>!r.started&&r.players.size<r.maxPlayers).map(r=>({roomId:r.id,players:r.players.size,maxPlayers:r.maxPlayers,difficulty:r.difficulty}))});
    } else if(m.type==='state') {
      if(!p.roomId)return;
      const room=rooms.get(p.roomId); if(!room||room.finished)return;
      const now=Date.now(); if(now-p.lastState<35)return; p.lastState=now;
      p.x=clamp(m.x,15,885); p.y=clamp(m.y,15,505);
      p.alive=p.alive&&p.hp>0;
      broadcastRoom(room,{type:'player_state',player:publicPlayer(p)},ws);
    } else if(m.type==='attack') {
      const room=rooms.get(p.roomId); if(room&&!room.finished)handleAttack(room,p,m);
    } else if(m.type==='ability') {
      const room=rooms.get(p.roomId); if(room&&!room.finished)handleAbility(room,p,m);
    } else if(m.type==='domain_open') {
      const room=rooms.get(p.roomId); if(room&&!room.finished)handleDomain(room,p,m);
    } else if(m.type==='domain_close') {
      const room=rooms.get(p.roomId);
      if(room&&p.domain){
        p.domain=null;
        if(room.domainTick&&![...room.players.values()].some(q=>q.domain)){clearInterval(room.domainTick);room.domainTick=null;}
        if(room.clashTimer){clearTimeout(room.clashTimer);room.clashTimer=null;broadcastRoom(room,{type:'domain_clash_cancelled'});}
        broadcastRoom(room,{type:'domain_closed',playerId:p.id});
      }
    } else if(m.type==='leave') {
      removeFromQueues(ws);
      const room=rooms.get(p.roomId);
      if(room){room.players.delete(p.id);broadcastRoom(room,{type:'player_left',playerId:p.id});if(!room.finished&&room.mode==='1v1'&&room.players.size===1){const survivor=[...room.players.values()][0];finishRoom(room,survivor.id,'opponent_left');}if(room.players.size===0){rooms.delete(room.id);if(ffaRoom===room)ffaRoom=null;if(room.mode==='wave')waveRooms.delete(room.id);}}
      p.roomId=null;p.mode=null;
    }
  });
  const cleanup=()=>{removeFromQueues(ws);if(lobbyPlayers.delete(p.id))for(const q of lobbyPlayers.values())send(q.ws,{type:'lobby_leave',id:p.id});const room=rooms.get(p.roomId);if(room){room.players.delete(p.id);broadcastRoom(room,{type:'player_left',playerId:p.id});if(!room.finished&&room.mode==='1v1'&&room.players.size===1){const survivor=[...room.players.values()][0];finishRoom(room,survivor.id,'opponent_left');}if(room.players.size===0){rooms.delete(room.id);if(ffaRoom===room)ffaRoom=null;if(room.mode==='wave')waveRooms.delete(room.id);}}clients.delete(ws);};
  ws.on('close',cleanup); ws.on('error',cleanup);
});
server.listen(PORT,'0.0.0.0',()=>console.log('Anime Card Arena realtime server listening on '+PORT));
