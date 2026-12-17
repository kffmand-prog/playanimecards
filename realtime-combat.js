/* Anime Card Arena: authoritative room relay + client presentation. */
(() => {
  if (window.__acaRealtimeInstalled) return;
  window.__acaRealtimeInstalled = true;
  if(!window.PVP_SERVER_URL) window.PVP_SERVER_URL=(location.protocol==='https:'?'wss://':'ws://')+location.host;
  let active=false, selfId=null, team=null, lastState=0, remote=new Map(), remoteShots=[], messageHook=null, sukunaVideo=null, sukunaVoice=null, judasAudio=null, clashOverlay=null, domainStopTimer=null;
  const originalStartBattle=window.startBattle, originalReturn=window.returnToLobby;
  const originalUpdate=window.update, originalDraw=window.draw, originalShoot=window.shoot;
  const socket=()=>{try{return pvpSocket && pvpSocket.readyState===1 ? pvpSocket : null;}catch(_){return null;}};
  const send=(data)=>{const ws=socket();if(ws)ws.send(JSON.stringify(data));};
  const maxHp=()=>card().hp+save.stats.vitality*10;
  function drawRemoteShots(){const now=performance.now();remoteShots=remoteShots.filter(s=>now-s.at<s.life);for(const s of remoteShots){const t=Math.min(1,(now-s.at)/s.life),x=s.x+(s.aimX-s.x)*t,y=s.y+(s.aimY-s.y)*t;ctx.save();ctx.strokeStyle=s.color;ctx.fillStyle=s.color;ctx.shadowBlur=18;ctx.shadowColor=s.color;ctx.lineWidth=s.kind==='basic'?4:8;ctx.beginPath();ctx.moveTo(x-(s.aimX-s.x)*.035,y-(s.aimY-s.y)*.035);ctx.lineTo(x,y);ctx.stroke();ctx.beginPath();ctx.arc(x,y,s.kind==='basic'?5:9,0,Math.PI*2);ctx.fill();ctx.restore();}}
  function drawRemote(){
    for(const p of remote.values()){
      if(!p.alive)continue;
      const x=p.renderX??p.x, y=p.renderY??p.y, col=p.color||'#8bd5ff';
      ctx.save();ctx.shadowBlur=18;ctx.shadowColor=col;ctx.fillStyle=col;
      ctx.beginPath();ctx.arc(x,y,14,0,Math.PI*2);ctx.fill();ctx.shadowBlur=0;
      ctx.strokeStyle='#ffffff';ctx.lineWidth=2;ctx.stroke();
      ctx.fillStyle='#08111f';ctx.fillRect(x-25,y-29,50,5);
      ctx.fillStyle='#65f0a8';ctx.fillRect(x-25,y-29,50*Math.max(0,p.hp/p.maxHp),5);
      ctx.fillStyle='#f4f8ff';ctx.font='bold 11px system-ui';ctx.textAlign='center';
      ctx.fillText((p.name||'Player').slice(0,18),x,y-36);
      if(team==='A'||team==='B'){ctx.font='9px system-ui';ctx.fillStyle=p.team===team?'#8af5b1':'#ff9ba8';ctx.fillText(p.team===team?'ALLY':'ENEMY',x,y+29);}
      ctx.restore();
    }
  }
  const sukunaMp3='/domain-expansion-sukuna.mp3';
  const judasMp3='/'+encodeURIComponent('GOJO VS SUKUNA FULL FIGHT AMV + ENDING SCENE 4K  LADY GAGA - JUDAS - LuciferDevV.mp3');
  const shrineMp4='/rapidsave.com_malevolent_shrine_made_in_blender-h13btifawfwc1.mp4';
  function playSukunaVoice(){try{if(!sukunaVoice)sukunaVoice=new Audio(sukunaMp3);sukunaVoice.currentTime=0;sukunaVoice.play().catch(()=>{});}catch(_){}}
  function playGojoVoiceRemote(){try{const a=document.getElementById('gojoVoice');if(a){a.currentTime=0;a.play().catch(()=>{});}}catch(_){}}
  function shrineVideo(on){
    if(!sukunaVideo){
      sukunaVideo=document.createElement('video');sukunaVideo.src=shrineMp4;sukunaVideo.playsInline=true;sukunaVideo.preload='auto';sukunaVideo.muted=true;
      Object.assign(sukunaVideo.style,{position:'fixed',inset:'0',width:'100vw',height:'100vh',objectFit:'cover',zIndex:'10000',display:'none',pointerEvents:'none',background:'#05030a'});
      sukunaVideo.onended=()=>{try{sukunaVideo.pause();sukunaVideo.currentTime=Math.max(0,sukunaVideo.duration-.05);}catch(_){}};
      document.body.appendChild(sukunaVideo);
    }
    if(on){sukunaVideo.style.display='block';sukunaVideo.currentTime=0;sukunaVideo.play().catch(()=>{});}
    else{sukunaVideo.pause();sukunaVideo.style.display='none';}
  }
  function showClash(text){
    if(!clashOverlay){clashOverlay=document.createElement('div');Object.assign(clashOverlay.style,{position:'fixed',inset:'0',zIndex:'10001',display:'none',alignItems:'center',justifyContent:'center',flexDirection:'column',background:'radial-gradient(circle,#321018bb,#02030eee)',color:'#fff',font:'900 clamp(24px,5vw,64px) system-ui',letterSpacing:'.12em',textAlign:'center',textShadow:'0 0 25px #ff334f'});document.body.appendChild(clashOverlay);}
    clashOverlay.textContent=text;clashOverlay.style.display='flex';
  }
  function hideClash(){if(clashOverlay)clashOverlay.style.display='none';if(judasAudio){judasAudio.pause();judasAudio.currentTime=0;}shrineVideo(false);try{const v=document.getElementById('gojoDomainVideo');if(v){v.pause();v.classList.remove('active');}const rings=document.getElementById('gojoDomainRings');if(rings)rings.classList.remove('active');}catch(_){}}

  function onMessage(ev){
    let m;try{m=JSON.parse(ev.data);}catch(_){return;}
    if(m.type==='room_state'){(m.players||[]).forEach(p=>{if(p.id!==selfId)remote.set(p.id,{...p,renderX:p.x,renderY:p.y});});}
    if(m.type==='player_state'&&m.player){const p=m.player;if(p.id===selfId){P.hp=p.hp;}else{const old=remote.get(p.id)||{};remote.set(p.id,{...old,...p});}}
    if(m.type==='player_hit'&&m.targetId===selfId){P.hp=m.hp;P.invuln=.18;if(P.hp<=0){playing=false;say('YOU WERE DEFEATED · Match over.');}}
    if(m.type==='player_down'){const p=remote.get(m.playerId);if(p)p.alive=false;if(m.playerId===selfId){playing=false;say('YOU WERE DEFEATED.');}}
    if(m.type==='player_left'){remote.delete(m.playerId);say('A player left the match.');}
    if(m.type==='attack_fx'&&m.playerId!==selfId){remoteShots.push({x:Number(m.x)||0,y:Number(m.y)||0,aimX:Number(m.aimX)||0,aimY:Number(m.aimY)||0,color:m.color||'#ff7896',kind:m.kind||'basic',at:performance.now(),life:m.kind==='basic'?360:520});}
    if(m.type==='domain_opened'){
      if(m.playerId!==selfId){if(/sukuna|shrine/i.test(m.name||'')){playSukunaVoice();shrineVideo(true);}else if(/void/i.test(m.name||'')){playGojoVoiceRemote();}say((m.name||'Domain')+' opened by an opponent!');}
    }
    if(m.type==='domain_clash_start'){
      try{if(!judasAudio)judasAudio=new Audio(judasMp3);judasAudio.currentTime=0;judasAudio.loop=true;judasAudio.play().catch(()=>{});}catch(_){}
      showClash('DOMAIN CLASH · 3');let count=3;const tick=()=>{if(count>1){count--;showClash('DOMAIN CLASH · '+count);window.__acaClashTick=setTimeout(tick,1000);}};window.__acaClashTick=setTimeout(tick,1000);
    }
    if(m.type==='domain_clash'){clearTimeout(window.__acaClashTick);hideClash();say('DOMAIN CLASH · '+(m.winnerId===selfId?'YOUR DOMAIN PREVAILED':'YOUR DOMAIN SHATTERED'));}
    if(m.type==='domain_closed'){if(m.playerId!==selfId)shrineVideo(false);}
    if(m.type==='domain_clash_cancelled'){clearTimeout(window.__acaClashTick);hideClash();say('DOMAIN CLASH CANCELLED');}
    if(m.type==='match_over'){active=false;playing=false;say(m.winnerTeam===team&&team?'YOUR TEAM WINS!':'MATCH OVER · '+(m.reason||'round ended'));}
  }
  function attachSocket(){
    const ws=socket();if(!ws||ws.__acaHooked)return;
    ws.__acaHooked=true;ws.addEventListener('message',onMessage);
  }
  window.startBattle=function(){
    if(!pvpRoom)return originalStartBattle();
    active=true;selfId=pvpRoom.selfId||null;team=pvpRoom.team||null;remote.clear();remoteShots=[];
    showScreen('battle');playing=true;enemies=[];shots=[];summons=[];effects=[];
    P.x=team==='A'?190:team==='B'?710:450;P.y=260;P.hp=maxHp();P.energy=maxEnergy();P.ult=0;P.invuln=0;
    waveTarget=1;spawned=0;$('waveLabel').textContent='PVP · '+String(pvpRoom.mode||'FFA').toUpperCase();
    attachSocket();
    (pvpRoom.players||[]).forEach(p=>{if(p.id!==selfId)remote.set(p.id,{...p,renderX:p.x,renderY:p.y});});
    say('REAL-TIME MATCH · '+String(pvpRoom.mode||'FFA').toUpperCase());
  };
  window.update=function(dt){
    originalUpdate(dt);
    if(!active||!playing)return;
    const now=performance.now();
    if(now-lastState>50){lastState=now;send({type:'state',x:P.x,y:P.y,hp:P.hp});}
    for(const p of remote.values()){
      p.renderX+=(p.x-p.renderX)*Math.min(1,dt*14);
      p.renderY+=(p.y-p.renderY)*Math.min(1,dt*14);
    }
    $('waveLabel').textContent='PVP · '+String(pvpRoom?.mode||'FFA').toUpperCase();
  };
  window.draw=function(){originalDraw();if(active){drawRemoteShots();drawRemote();}};
  window.shoot=function(x,y,d=10,color='#a9eaff',speed=430,r=5){
    const result=originalShoot(x,y,d,color,speed,r);
    if(active&&mouseDown)send({type:'attack',x,y,damage:Math.min(22,d)});
    return result;
  };
  const originalUseSkill=window.useSkill;
  if(originalUseSkill)window.useSkill=function(i){
    const before=P.energy;originalUseSkill(i);
    if(active&&card().id!=='gojo'&&P.energy<before){
      if(i===2&&(card().id==='sukuna'||card().id==='megumi'))return;
      send({type:'ability',kind:'skill_'+i,x:mouse.x,y:mouse.y});
    }
  };
  const originalGojo=window.gojoSkillKey;
  if(originalGojo)window.gojoSkillKey=function(k){
    const before=P.energy;originalGojo(k);
    if(active&&k!==2&&k!==6&&P.energy<=before)send({type:'ability',kind:'gojo_'+k,x:mouse.x,y:mouse.y});
  };
  const originalUltimate=window.ultimate;
  if(originalUltimate)window.ultimate=function(){
    const ready=P.ult>=100;originalUltimate();
    if(active&&ready)send({type:'ability',kind:'ultimate',x:mouse.x,y:mouse.y});
  };
  const originalDomain=window.domain;
  if(originalDomain)window.domain=function(name,desc,duration){
    originalDomain(name,desc,duration);
    if(active){
      if(/sukuna|shrine/i.test(name||'')){playSukunaVoice();shrineVideo(true);}
      send({type:'ability',kind:'domain',x:mouse.x,y:mouse.y});
      send({type:'domain_open',name,strength:card().id==='gojo'?95:card().id==='sukuna'?100:70});
      clearTimeout(domainStopTimer);domainStopTimer=setTimeout(()=>{send({type:'domain_close'});shrineVideo(false);},Math.max(4,Number(duration)||6)*1000);
    }
  };
  const originalActivate=window.activateGojoDomain;
  if(originalActivate)window.activateGojoDomain=function(){
    originalActivate();
    if(active){send({type:'ability',kind:'domain',x:mouse.x,y:mouse.y});send({type:'domain_open',name:'Unlimited Void',strength:95});clearTimeout(domainStopTimer);domainStopTimer=setTimeout(()=>send({type:'domain_close'}),30000);}
  };
  window.returnToLobby=function(){
    if(active){send({type:'leave'});active=false;remote.clear();selfId=null;team=null;clearTimeout(domainStopTimer);hideClash();}
    return originalReturn();
  };
  const NativeWebSocket=window.WebSocket;
  if(NativeWebSocket&&!NativeWebSocket.prototype.__acaSendWrapped){
    const nativeSend=NativeWebSocket.prototype.send;
    NativeWebSocket.prototype.send=function(raw){
      try{const m=JSON.parse(raw);if(m.type==='queue'){m.character=card().id;m.color=card().color;m.maxHp=maxHp();raw=JSON.stringify(m);}}catch(_){}
      return nativeSend.call(this,raw);
    };
    NativeWebSocket.prototype.__acaSendWrapped=true;
  }
  const originalGate=window.openPvpArenaGate;
  if(originalGate)window.openPvpArenaGate=function(){
    originalGate();
    const ffaButton=document.querySelector('.queueBtns button[onclick*="ffa"]');
    if(ffaButton)ffaButton.textContent='🌐 JOIN OPEN FFA ARENA';
    const queueHeading=document.querySelector('.pvpQueue h3');
    if(queueHeading)queueHeading.textContent='⚔ OPEN ARENA + MATCHMAKING';
    const queueIntro=document.querySelector('#worldInteract #interactText > div');
    if(queueIntro)queueIntro.textContent='Join the open FFA arena instantly — no queue and no player limit. 1v1 and 2v2 still use matchmaking.';
    const row=document.querySelector('.queueBtns');
    if(row&&!row.querySelector('[data-mode="2v2"]')){
      const b=document.createElement('button');b.dataset.mode='2v2';b.textContent='🛡️ 2v2 QUEUE';b.onclick=()=>joinPvpQueue('2v2');row.appendChild(b);
    }
  };
  window.addEventListener('beforeunload',()=>{if(active)send({type:'leave'});});
})();
