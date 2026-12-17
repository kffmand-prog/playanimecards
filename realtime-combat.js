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
  const localSlashes=[];
  let blackFlashAt=0,blackFlashOrigin=null,blackFlashTarget=null;
  function drawBlackFlash(s,now){const t=Math.min(1,(now-s.at)/520),fade=Math.sin(Math.PI*t);if(fade<=0)return;const dx=s.aimX-s.x,dy=s.aimY-s.y,len=Math.hypot(dx,dy)||1,nx=-dy/len,ny=dx/len,x=s.x+dx*Math.min(1,t*1.18),y=s.y+dy*Math.min(1,t*1.18);ctx.save();ctx.globalAlpha=fade;ctx.globalCompositeOperation='lighter';ctx.fillStyle='#fff';ctx.shadowBlur=36;ctx.shadowColor='#ff174d';ctx.beginPath();ctx.arc(x,y,18+42*t,0,Math.PI*2);ctx.fill();for(let b=-1;b<=1;b++){ctx.strokeStyle=b===0?'#fff':'#ff174d';ctx.lineWidth=b===0?5:3;ctx.shadowBlur=24;ctx.shadowColor='#ff174d';ctx.beginPath();ctx.moveTo(s.x,s.y);let px=s.x,py=s.y;for(let j=1;j<=8;j++){const q=j/8,tx=s.x+dx*q+nx*Math.sin(j*17+b*5+Math.floor(s.at))*18,ty=s.y+dy*q+ny*Math.sin(j*17+b*5+Math.floor(s.at))*18;ctx.lineTo(tx,ty);px=tx;py=ty;}ctx.stroke();}ctx.restore();}
  function triggerYujiBlackFlash(){blackFlashAt=performance.now();blackFlashOrigin={x:P.x,y:P.y,aimX:mouse.x,aimY:mouse.y,at:blackFlashAt};try{const a=new Audio('/yujis-black-flash-aka-kokusen.mp3');a.volume=.9;a.play().catch(()=>{});}catch(_){}if(active)send({type:'attack',x:mouse.x,y:mouse.y,damage:22,kind:'black_flash'});}

  function drawSlash(s,now){const t=Math.min(1,(now-s.at)/s.life),dx=s.aimX-s.x,dy=s.aimY-s.y,len=Math.hypot(dx,dy)||1,nx=-dy/len,ny=dx/len,x=s.x+dx*t,y=s.y+dy*t;ctx.save();ctx.globalAlpha=Math.sin(Math.PI*t)*.95;ctx.lineCap='round';ctx.shadowBlur=22;ctx.shadowColor='#ff315e';for(let k=-1;k<=1;k++){const ox=nx*k*13,oy=ny*k*13,half=15;ctx.strokeStyle=k===0?'#fff2f5':'#ff416d';ctx.lineWidth=k===0?4:2.5;ctx.beginPath();ctx.moveTo(x+ox-nx*half-dx/len*12,y+oy-ny*half-dy/len*12);ctx.lineTo(x+ox+nx*half+dx/len*12,y+oy+ny*half+dy/len*12);ctx.stroke();}ctx.strokeStyle='#ff9ab0';ctx.lineWidth=1.5;ctx.beginPath();ctx.moveTo(s.x+dx*Math.max(0,t-.13),s.y+dy*Math.max(0,t-.13));ctx.lineTo(x,y);ctx.stroke();ctx.restore();}
  function drawRemoteShots(){const now=performance.now();remoteShots=remoteShots.filter(s=>now-s.at<s.life);for(const s of remoteShots){if(s.kind==='sukuna_dismantle'){drawSlash(s,now);continue;}if(s.kind==='black_flash'){drawBlackFlash(s,now);continue;}const t=Math.min(1,(now-s.at)/s.life),x=s.x+(s.aimX-s.x)*t,y=s.y+(s.aimY-s.y)*t;ctx.save();ctx.strokeStyle=s.color;ctx.fillStyle=s.color;ctx.shadowBlur=18;ctx.shadowColor=s.color;ctx.lineWidth=s.kind==='basic'?4:8;ctx.beginPath();ctx.moveTo(x-(s.aimX-s.x)*.035,y-(s.aimY-s.y)*.035);ctx.lineTo(x,y);ctx.stroke();ctx.beginPath();ctx.arc(x,y,s.kind==='basic'?5:9,0,Math.PI*2);ctx.fill();ctx.restore();}localSlashes.splice(0,localSlashes.length,...localSlashes.filter(s=>now-s.at<s.life));for(const s of localSlashes)drawSlash(s,now);}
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
      if(p.infinity){ctx.strokeStyle='#8ceaff';ctx.lineWidth=3;ctx.shadowBlur=18;ctx.shadowColor='#55dfff';ctx.beginPath();ctx.arc(x,y,25+Math.sin(performance.now()/130)*3,0,Math.PI*2);ctx.stroke();ctx.shadowBlur=0;ctx.fillStyle='#8ceaff';ctx.font='bold 9px system-ui';ctx.fillText('INFINITY',x,y-44);}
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
    const arena=document.getElementById('arena');
    const stage=arena&&arena.parentElement;
    if(!sukunaVideo){
      sukunaVideo=document.createElement('video');
      sukunaVideo.id='sukunaDomainVideo';
      sukunaVideo.src=shrineMp4;
      sukunaVideo.playsInline=true;
      sukunaVideo.setAttribute('playsinline','');
      sukunaVideo.preload='auto';
      sukunaVideo.muted=true;
      sukunaVideo.loop=true;
      sukunaVideo.autoplay=true;
      sukunaVideo.disablePictureInPicture=true;
      Object.assign(sukunaVideo.style,{position:'absolute',inset:'0',width:'100%',height:'100%',objectFit:'cover',zIndex:'1',display:'none',opacity:'0',transition:'opacity 900ms ease',pointerEvents:'none',background:'#05030a',filter:'saturate(1.35) contrast(1.08)'});
    }
    if(stage&&arena){
      stage.style.position='relative';
      stage.style.isolation='isolate';
      stage.style.background='transparent';
      arena.style.position='relative';
      arena.style.zIndex='2';
      arena.style.background='transparent';
      if(sukunaVideo.parentElement!==stage)stage.insertBefore(sukunaVideo,arena);
    }else if(!sukunaVideo.isConnected)document.body.appendChild(sukunaVideo);
    if(on){
      sukunaVideo.style.display='block';
      sukunaVideo.style.opacity='0';
      try{sukunaVideo.currentTime=0;}catch(_){}
      const playback=sukunaVideo.play();
      if(playback&&playback.catch)playback.catch(()=>{});
      requestAnimationFrame(()=>{if(sukunaVideo)sukunaVideo.style.opacity='1';});
    }else{
      sukunaVideo.style.opacity='0';
      setTimeout(()=>{if(sukunaVideo&&sukunaVideo.style.opacity==='0'){sukunaVideo.pause();sukunaVideo.style.display='none';try{sukunaVideo.currentTime=0;}catch(_){}}},950);
    }
  }
  let remoteDomainOverlay=null,remoteDomainPlayer=null;
  function remoteDomainVisual(name,kind,on){
    const arena=document.getElementById('arena');
    const gojoVideo=document.getElementById('gojoDomainVideo');
    if(!on){
      shrineVideo(false);
      if(gojoVideo){gojoVideo.pause();gojoVideo.classList.remove('active');}
      const rings=document.getElementById('gojoDomainRings');if(rings)rings.classList.remove('active');
      if(remoteDomainOverlay){remoteDomainOverlay.remove();remoteDomainOverlay=null;}
      remoteDomainPlayer=null;return;
    }
    remoteDomainPlayer=true;
    if(kind==='sukuna'||/sukuna|shrine/i.test(name||'')){shrineVideo(true);return;}
    if(kind==='gojo'||/void/i.test(name||'')){
      if(gojoVideo){gojoVideo.loop=true;gojoVideo.currentTime=0;gojoVideo.classList.add('active');gojoVideo.play().catch(()=>{});}
      const rings=document.getElementById('gojoDomainRings');if(rings)rings.classList.add('active');
      return;
    }
    if(!remoteDomainOverlay){
      remoteDomainOverlay=document.createElement('div');
      Object.assign(remoteDomainOverlay.style,{position:'absolute',inset:'0',zIndex:'5',display:'flex',alignItems:'center',justifyContent:'center',flexDirection:'column',background:'radial-gradient(circle at center,#17132dcc,#02030dcc)',color:'#fff',font:'900 clamp(20px,4vw,48px) system-ui',letterSpacing:'.12em',textAlign:'center',textShadow:'0 0 24px #a98cff',pointerEvents:'none',whiteSpace:'pre-line'});
      const stage=arena&&arena.parentElement||document.body;
      if(stage!==document.body){stage.style.position='relative';stage.style.isolation='isolate';}
      stage.appendChild(remoteDomainOverlay);
    }
    remoteDomainOverlay.textContent='DOMAIN EXPANSION\n'+String(name||'DOMAIN').toUpperCase();
  }
  function showClash(text){
    if(!clashOverlay){clashOverlay=document.createElement('div');Object.assign(clashOverlay.style,{position:'fixed',inset:'0',zIndex:'10001',display:'none',alignItems:'center',justifyContent:'center',flexDirection:'column',background:'radial-gradient(circle,#321018bb,#02030eee)',color:'#fff',font:'900 clamp(24px,5vw,64px) system-ui',letterSpacing:'.12em',textAlign:'center',textShadow:'0 0 25px #ff334f'});document.body.appendChild(clashOverlay);}
    clashOverlay.textContent=text;clashOverlay.style.display='flex';
  }
  function hideClash(){if(clashOverlay)clashOverlay.style.display='none';if(judasAudio){judasAudio.pause();judasAudio.currentTime=0;}shrineVideo(false);try{const v=document.getElementById('gojoDomainVideo');if(v){v.pause();v.classList.remove('active');}const rings=document.getElementById('gojoDomainRings');if(rings)rings.classList.remove('active');}catch(_){}}

  function showPvpResult(won,reason,mode){let box=document.getElementById('acaPvpResult');if(!box){box=document.createElement('div');box.id='acaPvpResult';Object.assign(box.style,{position:'fixed',inset:'0',zIndex:'30010',display:'grid',placeItems:'center',background:'rgba(2,6,17,.88)',backdropFilter:'blur(12px)',color:'#fff',fontFamily:'system-ui',textAlign:'center',padding:'20px'});document.body.appendChild(box);}box.innerHTML='<div style="width:min(460px,94vw);padding:32px;border:1px solid '+(won?'#69e5b2':'#ef718b')+';border-radius:20px;background:linear-gradient(145deg,#172440,#080e1d);box-shadow:0 20px 80px #000b"><div style="font-size:12px;letter-spacing:.3em;color:#8bd5ff">'+String(mode).toUpperCase()+' MATCH COMPLETE</div><h1 style="font-size:clamp(32px,7vw,58px);margin:16px 0">'+(won?'VICTORY':'DEFEAT')+'</h1><p style="color:#aabbd8">'+(reason==='opponent_left'?'Your opponent left the match.':'The round has ended.')+'</p><button id="acaPvpReturn" style="margin-top:18px;padding:13px 24px;border:0;border-radius:10px;background:linear-gradient(110deg,#17618a,#6245a4);color:white;font-weight:900;cursor:pointer">RETURN TO LOBBY</button></div>';box.style.display='grid';document.getElementById('acaPvpReturn').onclick=()=>{box.style.display='none';window.returnToLobby();};}
  function showDomainClashScene(){
    let el=document.getElementById('aca-domain-split');
    if(!el){el=document.createElement('div');el.id='aca-domain-split';el.innerHTML='<div class="aca-domain-half aca-gojo-half"><b>UNLIMITED VOID</b><small>GOJO · LIMITLESS · RCT</small></div><div class="aca-domain-half aca-sukuna-half"><b>MALEVOLENT SHRINE</b><small>SUKUNA · DISMANTLE · CLEAVE</small><div class="aca-shrine-slashes"></div></div>';document.body.appendChild(el);const st=document.createElement('style');st.textContent='#aca-domain-split{position:fixed;inset:0;z-index:9998;pointer-events:none;display:flex;overflow:hidden;background:#080611}.aca-domain-half{width:50%;height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;color:white;font:900 clamp(18px,3vw,42px) system-ui;text-shadow:0 3px 18px #000}.aca-domain-half small{font-size:clamp(10px,1.2vw,16px);letter-spacing:3px}.aca-gojo-half{background:radial-gradient(circle,#e8f6ff,#486fbb 30%,#111c4d 75%,#050815);border-right:3px solid white}.aca-sukuna-half{position:relative;background:radial-gradient(circle,#8c1c24,#3a0812 48%,#090308)}.aca-shrine-slashes{position:absolute;inset:0;opacity:.8;background:repeating-linear-gradient(125deg,transparent 0 24px,#fff 25px,#ff6574 27px,transparent 29px 52px);animation:aca-slash .16s steps(2) infinite}.aca-sukuna-half b,.aca-sukuna-half small{z-index:1}@keyframes aca-slash{0%{transform:translateX(-18px)}100%{transform:translateX(18px)}}';document.head.appendChild(st);}el.style.display='flex';clearTimeout(window.__acaDomainSceneTimer);window.__acaDomainSceneTimer=setTimeout(()=>el.style.display='none',3000);
  }
    function onMessage(ev){
    let m;try{m=JSON.parse(ev.data);}catch(_){return;}
    if(m.type==='wave_state'&&pvpRoom?.mode==='wave'){
      pvpRoom.difficulty=m.difficulty||pvpRoom.difficulty;
      wave=Number(m.wave)||1;
      enemies=(m.enemies||[]).map(e=>({...e,maxHp:e.maxHp||e.max,hp:e.hp,r:e.r||18,flash:e.flash||0,dead:!!e.dead,trainingBot:false}));
      (m.players||[]).forEach(p=>{if(p.id===selfId){P.hp=p.hp;}else{const old=remote.get(p.id)||{};remote.set(p.id,{...old,...p,renderX:old.renderX??p.x,renderY:old.renderY??p.y});}});
      const label=document.getElementById('waveLabel');if(label)label.textContent='CO-OP WAVE '+wave+' · '+String(m.difficulty||'NORMAL').toUpperCase()+' · '+(m.spawned||0)+'/'+(m.target||0);
    }
    if(m.type==='wave_enemy_hit'&&pvpRoom?.mode==='wave'){
      const enemy=enemies.find(e=>e.id===m.enemyId);if(enemy){enemy.hp=m.hp;enemy.flash=.12;if(m.dead)enemies=enemies.filter(e=>e.id!==m.enemyId);}
      if(m.attackerId===selfId)spawnEffect(m.x,m.y,22,'#ffe28a',.16);
    }
    if(m.type==='wave_reward'&&pvpRoom?.mode==='wave'){
      const coins=Math.max(0,Number(m.coins)||0);save.coins=(save.coins||0)+coins;persist();if(typeof renderHUD==='function')renderHUD();say('WAVE '+m.wave+' CLEARED · +'+coins+' COINS');
    }
    if(m.type==='wave_cleared'&&pvpRoom?.mode==='wave')say('WAVE '+m.wave+' CLEARED · NEXT WAVE INCOMING');
    if(m.type==='wave_over'&&pvpRoom?.mode==='wave'){playing=false;active=false;say('CO-OP WAVE ENDED · '+(m.reason==='party_defeated'?'PARTY DEFEATED':'ROOM ENDED'));}
    if(m.type==='room_state'){(m.players||[]).forEach(p=>{if(p.id!==selfId)remote.set(p.id,{...p,renderX:p.x,renderY:p.y});});}
    if(m.type==='player_state'&&m.player){const p=m.player;if(p.id===selfId){P.hp=p.hp;}else{const old=remote.get(p.id)||{};remote.set(p.id,{...old,...p});}}
    if(m.type==='ult_charge'){P.ult=clamp(P.ult+(Number(m.amount)||0),0,100);renderBattleUI();}
    if(m.type==='player_hit'){if(m.targetId===selfId){P.hp=m.hp;P.invuln=.18;}else{const q=remote.get(m.targetId);if(q)q.hp=m.hp;}}
    if(m.type==='player_down'){const p=remote.get(m.playerId);if(p)p.alive=false;if(m.playerId===selfId){playing=false;say('YOU WERE DEFEATED.');}}
    if(m.type==='player_left'){remote.delete(m.playerId);say('A player left the match.');}
    if(m.type==='attack_fx'&&m.playerId!==selfId){remoteShots.push({x:Number(m.x)||0,y:Number(m.y)||0,aimX:Number(m.aimX)||0,aimY:Number(m.aimY)||0,color:m.color||'#ff7896',kind:m.kind||'basic',at:performance.now(),life:m.kind==='basic'?360:520});}
    if(m.type==='domain_opened'){
      if(m.playerId!==selfId){
        if(m.kind==='sukuna'||/sukuna|shrine/i.test(m.name||''))playSukunaVoice();
        else if(m.kind==='gojo'||/void/i.test(m.name||''))playGojoVoiceRemote();
        remoteDomainVisual(m.name,m.kind,true);
        say((m.name||'Domain')+' opened by an opponent!');
      }
    }
    if(m.type==='wave_domain_visual'&&m.playerId!==selfId){
      if(m.kind==='sukuna'||/sukuna|shrine/i.test(m.name||''))playSukunaVoice();
      else if(m.kind==='gojo'||/void/i.test(m.name||''))playGojoVoiceRemote();
      remoteDomainVisual(m.name,m.kind,true);
      say((m.name||'Domain')+' opened by a teammate!');
    }
    if(m.type==='domain_clash_start'){
      try{if(!judasAudio)judasAudio=new Audio(judasMp3);judasAudio.currentTime=0;judasAudio.loop=true;judasAudio.play().catch(()=>{});}catch(_){}
      showDomainClashScene();showClash('GOJO VS SUKUNA · DOMAIN CLASH · 3');let count=3;const tick=()=>{if(count>1){count--;showClash('GOJO VS SUKUNA · DOMAIN CLASH · '+count);window.__acaClashTick=setTimeout(tick,1000);}};window.__acaClashTick=setTimeout(tick,1000);
    }
    if(m.type==='domain_clash'){clearTimeout(window.__acaClashTick);clearTimeout(window.__acaDomainSceneTimer);const scene=document.getElementById('aca-domain-split');if(scene)scene.style.display='none';if(typeof domainState!=='undefined'&&domainState&&typeof endDomain==='function')endDomain();hideClash();say('DOMAIN CLASH · '+(m.winnerId===selfId?'YOUR DOMAIN PREVAILED':'YOUR DOMAIN SHATTERED'));}
    if(m.type==='domain_closed'){if(m.playerId!==selfId)remoteDomainVisual('', '', false);}
    if(m.type==='domain_slash'&&m.targetId===selfId){spawnEffect(m.x,m.y,42,'#ff526c',.18);}
    if(m.type==='domain_clash_cancelled'){clearTimeout(window.__acaClashTick);hideClash();say('DOMAIN CLASH CANCELLED');}
    if(m.type==='match_over'){const won=m.winnerId?m.winnerId===selfId:(m.winnerTeam===team&&!!team);const mode=m.mode||pvpRoom?.mode||'1v1';active=false;playing=false;send({type:'leave'});pvpRoom=null;showPvpResult(won,m.reason||'elimination',mode);}
  }
  function attachSocket(){
    const ws=socket();if(!ws||ws.__acaHooked)return;
    ws.__acaHooked=true;ws.addEventListener('message',onMessage);
  }
  window.startBattle=function(){
    if(!pvpRoom)return originalStartBattle();
    const resultBox=document.getElementById('acaPvpResult');if(resultBox)resultBox.style.display='none';active=true;window.__acaPvpActive=true;selfId=pvpRoom.selfId||null;team=pvpRoom.team||null;remote.clear();remoteShots=[];
    showScreen('battle');playing=true;enemies=[];enemies.push(newTrainingBot());shots=[];summons=[];effects=[];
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
      p.renderX+=(p.x-p.renderX)*Math.min(1,dt*26);
      p.renderY+=(p.y-p.renderY)*Math.min(1,dt*14);
    }
    $('waveLabel').textContent='PVP · '+String(pvpRoom?.mode||'FFA').toUpperCase();
  };
  window.draw=function(){originalDraw();if(active){drawRemoteShots();drawRemote();}};
  window.shoot=function(x,y,d=10,color='#a9eaff',speed=430,r=5){
    const result=originalShoot(x,y,d,color,speed,r);
    if(active)send({type:'attack',x,y,damage:Math.min(22,d),color});
    return result;
  };
  const originalUseSkill=window.useSkill;
  if(originalUseSkill)window.useSkill=function(i){
    const before=P.energy;originalUseSkill(i);
    if(P.sukunaPossessed&&card().id.startsWith('sukuna-')&&i===0&&P.energy<before){
      localSlashes.push({x:P.x,y:P.y,aimX:mouse.x,aimY:mouse.y,at:performance.now(),life:430});
      if(active)send({type:'ability',kind:'sukuna_dismantle',x:mouse.x,y:mouse.y});
      return;
    }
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
  if(originalActivate)window.activateGojoDomain=function(){originalActivate();};
  const gojoKeyWithDomain=window.gojoSkillKey;
  if(gojoKeyWithDomain)window.gojoSkillKey=function(k){const before=domainState;gojoKeyWithDomain(k);if(active&&k===5&&domainState&&domainState!==before){send({type:'domain_open',name:'Unlimited Void',strength:95});clearTimeout(domainStopTimer);domainStopTimer=setTimeout(()=>send({type:'domain_close'}),30000);}};
  window.returnToLobby=function(){
    if(active)send({type:'leave'});
    active=false;window.__acaPvpActive=false;remote.clear();remoteShots=[];selfId=null;team=null;pvpRoom=null;
    clearTimeout(domainStopTimer);hideClash();
    try{if(pvpSocket&&pvpSocket.readyState<2)pvpSocket.close();}catch(_){}
    pvpSocket=null;pvpQueueMode=null;
    return originalReturn();
  };
  const NativeWebSocket=window.WebSocket;
  if(NativeWebSocket&&!NativeWebSocket.prototype.__acaSendWrapped){
    const nativeSend=NativeWebSocket.prototype.send;
    NativeWebSocket.prototype.send=function(raw){
      try{const m=JSON.parse(raw);if(m.type==='queue'||m.type==='lobby_move'){m.name=window.acaPlayerName||m.name;m.character=card().id;m.color=card().color;m.maxHp=maxHp();raw=JSON.stringify(m);}}catch(_){}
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

// --- Training dojo, player identity, full-screen HUD and Sukuna vessels ---
  const acaStyle=document.createElement('style');
  acaStyle.textContent=`
    html,body{width:100%;height:100%;margin:0;overflow:hidden}
    body.immersive{overflow:hidden;overscroll-behavior:none}
    #worldBattle{position:fixed;inset:0;overflow:hidden!important;touch-action:none}
    #worldBattle #battle{position:fixed;inset:0;width:100vw;height:100dvh;min-height:0;padding:0;overflow:hidden}
    #worldBattle #battle .layout{display:block;width:100%;height:100%;margin:0}
    #worldBattle #battle .panel{position:absolute;inset:0;padding:0;border:0;border-radius:0;background:transparent;box-shadow:none;overflow:hidden}
    #worldBattle #battle .panel>div:first-child{position:absolute;z-index:8;top:10px;left:12px;right:12px;pointer-events:none}
    #worldBattle #battle .panel>div[style*="position:relative"]{position:absolute!important;inset:0;overflow:hidden;border-radius:0!important}
    #worldBattle #arena{position:absolute;inset:0;width:100%;height:100%;min-height:0;max-height:none;border:0;border-radius:0}
    #worldBattle .hud{position:absolute;z-index:8;top:54px;right:12px;width:min(230px,30vw);display:grid;grid-template-columns:1fr;margin:0;pointer-events:none}
    #worldBattle .panel>.row.between:not(:first-child){position:absolute;z-index:8;left:12px;bottom:10px;max-width:35%;pointer-events:none}
    #worldBattle .toast{position:absolute;z-index:8;right:12px;bottom:145px;max-width:40%;text-align:right;pointer-events:none}
    #worldBattle #combatDock{bottom:max(10px,env(safe-area-inset-bottom));width:min(680px,calc(100% - 24px))}
    #worldBattle #battle aside{display:none!important}
    #acaNameGate{position:fixed;inset:0;z-index:30000;display:grid;place-items:center;padding:20px;background:radial-gradient(circle at 50% 35%,#1a3158f5,#020611fa 72%);backdrop-filter:blur(12px)}
    #acaNameGate.hidden{display:none}
    #acaNameGate .acaNameCard{width:min(440px,94vw);padding:28px;border:1px solid #6bbde8;border-radius:20px;background:linear-gradient(145deg,#172440,#080e1d);box-shadow:0 20px 80px #000b;text-align:center}
    #acaNameGate input{width:100%;margin:14px 0;padding:14px;border:1px solid #45638c;border-radius:10px;background:#070e1c;color:white;font:inherit;font-size:18px;text-align:center}
    #acaNameGate button{width:100%;padding:13px;background:linear-gradient(110deg,#17618a,#6245a4);font-weight:900}
    #acaNameEdit{pointer-events:auto;margin-top:8px;padding:5px 9px;font-size:11px}
    @media(max-width:700px){#worldBattle .hud{top:50px;right:7px;width:145px}#worldBattle #combatDock{bottom:max(5px,env(safe-area-inset-bottom));width:calc(100% - 12px)}#worldBattle #skills{grid-template-columns:repeat(3,minmax(0,1fr));gap:4px}#worldBattle #combatDock .skill{min-height:36px;padding:4px;font-size:10px}#worldBattle .toast{bottom:130px;right:7px;max-width:45%}}
  `;
  document.head.appendChild(acaStyle);
  window.acaPlayerName=localStorage.getItem('aca-username')||'';
  const nameGate=document.createElement('div');nameGate.id='acaNameGate';
  nameGate.innerHTML='<div class="acaNameCard"><div style="font-size:12px;letter-spacing:.3em;color:#78dfff;font-weight:900">ANIME CARD ARENA</div><h1 style="margin:12px 0">CHOOSE YOUR NAME</h1><p style="color:#aabbd8">This is the name other fighters will see above your character.</p><input id="acaNameInput" maxlength="18" autocomplete="nickname" placeholder="Enter username"><button id="acaNameSave">ENTER THE ARENA</button><p style="font-size:11px;color:#9aa9c9">2–18 characters · You can change it later in the lobby.</p></div>';
  document.body.appendChild(nameGate);
  function saveAcaName(){const v=(document.getElementById('acaNameInput').value||'').trim().replace(/[^a-zA-Z0-9 _-]/g,'').slice(0,18);if(v.length<2){document.getElementById('acaNameInput').focus();return;}window.acaPlayerName=v;localStorage.setItem('aca-username',v);nameGate.classList.add('hidden');const tag=document.getElementById('worldPlayer');if(tag)tag.textContent=v.toUpperCase();}
  document.getElementById('acaNameSave').onclick=saveAcaName;
  document.getElementById('acaNameInput').addEventListener('keydown',e=>{if(e.key==='Enter')saveAcaName();});
  if(window.acaPlayerName){nameGate.classList.add('hidden');}else setTimeout(()=>document.getElementById('acaNameInput').focus(),100);
  const lobbyPanel=document.querySelector('#worldHud .worldPanel');
  if(lobbyPanel){const edit=document.createElement('button');edit.id='acaNameEdit';edit.textContent='EDIT USERNAME';edit.onclick=()=>{document.getElementById('acaNameInput').value=window.acaPlayerName;nameGate.classList.remove('hidden');document.getElementById('acaNameInput').focus();};lobbyPanel.appendChild(edit);}
  const oldLobbyDraw=window.drawLobby;
  if(oldLobbyDraw)window.drawLobby=function(t){oldLobbyDraw(t);if(window.acaPlayerName){lctx.save();lctx.fillStyle='#fff';lctx.font='bold 13px system-ui';lctx.textAlign='center';lctx.fillText(window.acaPlayerName.toUpperCase(),innerWidth/2+lobbyPos.x,innerHeight/2+lobbyPos.y-50);lctx.restore();}};
  const oldInteract=window.interactWorld;
  if(oldInteract)window.interactWorld=function(){oldInteract();if(worldInteract==='npc'){const actions=document.getElementById('interactActions');if(actions&&!actions.querySelector('[data-training-dojo]')){const b=document.createElement('button');b.dataset.trainingDojo='1';b.className='primary';b.textContent='🎯 TRAINING DOJO';b.onclick=()=>{closeWorldInteract();window.startTraining();};actions.appendChild(b);}}};
  let trainingMode=false,trainingRespawnTimer=null;
  function newTrainingBot(){return {x:Math.min(840,P.x+180),y:Math.max(50,Math.min(470,P.y)),r:23,hp:1200,max:1200,speed:0,damage:0,type:'training',cd:0,flash:0,trainingBot:true};}
  window.startTraining=function(){trainingMode=true;active=false;pvpRoom=null;try{if(pvpSocket&&pvpSocket.readyState<2)pvpSocket.close();}catch(_){}pvpSocket=null;remote.clear();remoteShots=[];showScreen('battle');playing=true;enemies=[];shots=[];summons=[];effects=[];spawned=0;waveTarget=Infinity;wave=0;P.x=W/2;P.y=H/2;P.hp=maxHp();P.energy=maxEnergy();P.ult=0;P.sukunaPossessed=false;P.sukunaFormTime=0;enemies.push(newTrainingBot());$('waveLabel').textContent='TRAINING · INFINITE RESPAWNS';say('TRAINING DOJO · Practice on the dummy. It respawns forever.');renderBattleUI();};
  const priorDamage=window.damageEnemy;
  if(priorDamage)window.damageEnemy=function(e,d,color){if(e&&e.trainingBot){if(e.dead)return;e.hp-=Math.max(1,d*(1+save.stats.power*.15+save.stats.magic*.1));P.ult=clamp(P.ult+(e.hp<=0?12:3),0,100);e.flash=.12;spawnEffect(e.x,e.y,Math.max(12,d),color||'#75ddff',.22);renderBattleUI();if(e.hp<=0){e.dead=true;say('TRAINING DUMMY DOWN · Respawning…');clearTimeout(trainingRespawnTimer);trainingRespawnTimer=setTimeout(()=>{if(playing&&(trainingMode||active&&pvpRoom))enemies.push(newTrainingBot());else trainingRespawnTimer=null;},850);}return;}return priorDamage(e,d,color);};
  const priorHitForTraining=window.hitPlayer;
  if(priorHitForTraining)window.hitPlayer=function(d){if(trainingMode){if(P.invuln>0)return;P.hp-=d;P.invuln=.45;if(P.hp<=0){P.hp=maxHp();P.x=W/2;P.y=H/2;say('TRAINING RESPAWN · Keep practicing!');}return;}return priorHitForTraining(d);};
  const priorUpdateForTraining=window.update;
  window.update=function(dt){priorUpdateForTraining(dt);if((trainingMode||active&&pvpRoom)&&playing){if(!enemies.some(e=>e.trainingBot&&!e.dead)&&!trainingRespawnTimer)trainingRespawnTimer=setTimeout(()=>{trainingRespawnTimer=null;if(playing&&(trainingMode||active&&pvpRoom))enemies.push(newTrainingBot());},850);if(enemies.some(e=>e.trainingBot&&!e.dead)){clearTimeout(trainingRespawnTimer);trainingRespawnTimer=null;}}};
  const priorReturnForTraining=window.returnToLobby;
  window.returnToLobby=function(){trainingMode=false;clearTimeout(trainingRespawnTimer);P.sukunaPossessed=false;P.sukunaFormTime=0;return priorReturnForTraining();};
  const priorStartForTraining=window.startBattle;
  window.startBattle=function(){trainingMode=false;clearTimeout(trainingRespawnTimer);return priorStartForTraining();};

  const yujiVariant={id:'sukuna-yuji',name:'Sukuna · Yuji Vessel',anime:'Jujutsu Kaisen',rarity:'MYTHICAL · 100 COINS',unlockCost:100,color:'#ef6b78',glow:'#a72d42',initials:'宿',hp:118,damage:14,passive:'Yuji vessel · fast close-range pressure. Sukuna awakens only on Ultimate.',skills:[['Divergent Fist','A fast double-impact punch.',18],['Cleave','A cursed close-range cut.',24],['Black Flash','A high-speed cursed strike.',32]],ultimate:'Sukuna Awakening',toggle:'Cursed Energy',domain:'Malevolent Shrine'};
  const megumiVariant={id:'sukuna-megumi',name:'Sukuna · Megumi Vessel',anime:'Jujutsu Kaisen',rarity:'MYTHICAL · 600 COINS',unlockCost:600,color:'#b18be8',glow:'#633a9b',initials:'宿',hp:126,damage:16,passive:'Megumi vessel · Ten Shadows, Mahoraga and Chimera Shadow Garden. Sukuna awakens only on Ultimate.',skills:[['Divine Dogs','Summon shadow hounds.',22],['Nue','Lightning strike at your target.',28],['Mahoraga','Summon the adapting shikigami.',45],['Chimera Shadow Garden','Expand Megumi’s shadow domain.',55]],ultimate:'Sukuna Possession',toggle:'Ten Shadows',domain:'Chimera Shadow Garden'};
  if(!roster.some(c=>c.id===yujiVariant.id))roster.push(yujiVariant);
  if(!roster.some(c=>c.id===megumiVariant.id))roster.push(megumiVariant);
  const priorRenderCards=window.renderCards;
  window.renderCards=function(){priorRenderCards();const target=document.getElementById('worldCards')||document.getElementById('cardGrid');if(!target)return;[yujiVariant,megumiVariant].forEach(c=>{const owned=save.owned.includes(c.id);if(owned)return;const el=document.createElement('div');el.className='card';el.style.setProperty('--card',c.color);el.style.setProperty('--glow',c.glow);el.innerHTML='<div class="row between"><span class="rarity">'+c.rarity+'</span><span class="pill">JUJUTSU KAISEN</span></div><div class="row"><div class="portrait">宿</div><b>'+c.name+'</b></div><div class="muted" style="font-size:11px">'+c.passive+'</div><button '+(owned?'disabled':'')+'>'+(owned?'UNLOCKED · EQUIP IN ARCHIVE':'UNLOCK · '+c.unlockCost+' COINS')+'</button>';const b=el.querySelector('button');b.onclick=()=>{if(owned){save.equipped=c.id;P.hp=c.hp;P.energy=maxEnergy();P.ult=0;P.sukunaPossessed=false;P.sukunaFormTime=0;persist();renderCards();renderBattleUI();say(c.name+' equipped.');}else if(save.coins>=c.unlockCost){save.coins-=c.unlockCost;save.owned.push(c.id);persist();renderCards();say(c.name+' unlocked!');}else say('You need '+c.unlockCost+' coins to unlock this vessel.');};target.appendChild(el);});};
  const priorBattleUI=window.renderBattleUI;
  function sukunaSkills(){return P.sukunaPossessed?(card().id==='sukuna-megumi'?[['Dismantle','Long-range invisible slashes.',18],['Furnace','A devastating fire projectile.',32],['Rush','Rush down and strike nearby foes.',25],['Mahoraga Wheel','Summon Mahoraga’s adaptation wheel.',38],['Malevolent Shrine','Sukuna’s slashing domain.',60]]:[['Dismantle','Long-range invisible slashes.',18],['Furnace','A devastating fire projectile.',32],['Rush','Rush down and strike nearby foes.',25],['Malevolent Shrine','Open Sukuna’s slashing domain.',60]]):card().skills;}
  window.renderBattleUI=function(){priorBattleUI();const c=card();if(!c.id.startsWith('sukuna-'))return;const list=sukunaSkills();$('battleCharacter').textContent='Equipped: '+c.name+(P.sukunaPossessed?' · SUKUNA AWAKENED':'');$('skills').innerHTML=list.map((sk,i)=>'<button class="skill" onclick="useSkill('+i+')"><b>'+(i+1)+' · '+sk[0]+'</b><small>'+sk[1]+'</small><small>Cost '+sk[2]+' energy</small></button>').join('')+'<button class="skill" onclick="ultimate()"><b>G · '+(P.sukunaPossessed?'AWAKENED':'SUKUNA AWAKENING')+'</b><small>'+(P.sukunaPossessed?'Possession active':'Requires full ultimate meter')+'</small></button>';$('modeLabel').textContent=P.sukunaPossessed?'SUKUNA POSSESSION · '+Math.ceil(P.sukunaFormTime)+'s':c.name.toUpperCase()+' · BASE FORM';};
  const priorEquip=window.equip;if(priorEquip)window.equip=function(id){P.sukunaPossessed=false;P.sukunaFormTime=0;return priorEquip(id);};
  const priorSkill=window.useSkill;
  window.useSkill=function(i){const c=card();if(!c.id.startsWith('sukuna-'))return priorSkill(i);const list=sukunaSkills(),sk=list[i];if(!playing||!sk||P.energy<sk[2]){say('Not enough energy.');return;}P.energy-=sk[2];questTick('skills');const a=angle(P,mouse);if(P.sukunaPossessed){if(i===0){localSlashes.push({x:P.x,y:P.y,aimX:mouse.x,aimY:mouse.y,at:performance.now(),life:430});if(active)send({type:'ability',kind:'sukuna_dismantle',x:mouse.x,y:mouse.y});}else if(i===1)shoot(mouse.x,mouse.y,78,'#ff9b42',390,18);else if(i===2){P.x=clamp(P.x+Math.cos(a)*150,15,W-15);P.y=clamp(P.y+Math.sin(a)*150,15,H-15);enemies.filter(e=>dist(e,P)<105).forEach(e=>damageEnemy(e,55,'#ff557d'));spawnEffect(P.x,P.y,100,'#ff557d',.4);}else if(i===3&&c.id==='sukuna-megumi'){P.mahoragaWheelUntil=performance.now()+16000;P.mahoragaAdaptations=0;mahWheel=1;say('MAHORAGA ADAPTATION WHEEL ACTIVATED ABOVE YOUR HEAD.');}else if(i===3&&c.id==='sukuna-yuji')domain('Malevolent Shrine','Sukuna unleashes his slashing domain.',30);else if(i===4&&c.id==='sukuna-megumi')domain('Malevolent Shrine','Sukuna unleashes his slashing domain.',30);}else if(c.id==='sukuna-yuji'){if(i===0){P.x=clamp(P.x+Math.cos(a)*55,15,W-15);P.y=clamp(P.y+Math.sin(a)*55,15,H-15);enemies.filter(e=>dist(e,P)<85).forEach(e=>damageEnemy(e,32,'#ff7b87'));}else if(i===1)enemies.filter(e=>dist(e,P)<145).forEach(e=>damageEnemy(e,42,'#ff557d'));else{triggerYujiBlackFlash();originalShoot(mouse.x,mouse.y,58,'#ffcbcb',540,12);}}else{if(i===0){summons.push({x:P.x-8,y:P.y-20,t:10,cd:0,kind:'dog'},{x:P.x+8,y:P.y-20,t:10,cd:0,kind:'dog'});}else if(i===1){enemies.filter(e=>dist(e,mouse)<165).forEach(e=>damageEnemy(e,38,'#b7eaff'));spawnEffect(mouse.x,mouse.y,130,'#9eeaff');}else if(i===2){say('Mahoraga is not part of Megumi’s base kit. Awaken Sukuna to use the wheel.');}else domain('Chimera Shadow Garden','Megumi expands his shadow domain.',5);}if(active&&!(i===4&&P.sukunaPossessed)&&!(c.id==='sukuna-megumi'&&i===3))send({type:'ability',kind:'skill_'+i,x:mouse.x,y:mouse.y});say(sk[0]+' activated!');renderBattleUI();};
  const priorUltimate=window.ultimate;
  window.ultimate=function(){const c=card();if(c.id==='megumi'){if(!playing||P.ult<100){say('Ultimate requires a full 100% meter.');return;}P.ult=0;questTick('skills');domain('Chimera Shadow Garden','Megumi expands his ultimate shadow domain.',12);renderBattleUI();return;}if(!c.id.startsWith('sukuna-'))return priorUltimate();if(!playing||P.ult<100||P.sukunaPossessed){say(P.sukunaPossessed?'Sukuna is already possessing this vessel.':'Ultimate requires a full 100% meter.');return;}P.ult=0;P.sukunaPossessed=true;P.sukunaFormTime=30;P.mode=true;questTick('skills');say('SUKUNA POSSESSES THE '+(c.id==='sukuna-megumi'?'MEGUMI':'YUJI')+' VESSEL!');if(active)send({type:'ability',kind:'ultimate',x:mouse.x,y:mouse.y});renderBattleUI();};
  const beforeSukunaUpdate=window.update;
  window.update=function(dt){beforeSukunaUpdate(dt);if(P.sukunaPossessed&&playing){P.sukunaFormTime-=dt;if(P.sukunaFormTime<=0){P.sukunaPossessed=false;P.sukunaFormTime=0;P.mode=false;say('SUKUNA’S POSSESSION HAS ENDED.');renderBattleUI();}}};
  const beforeSukunaDraw=window.draw;
  const drawForTraining=window.draw;
  window.draw=function(){drawForTraining();if(trainingMode||active&&pvpRoom){for(const b of enemies.filter(e=>e.trainingBot&&!e.dead)){ctx.save();ctx.fillStyle='#fff';ctx.font='bold 12px system-ui';ctx.textAlign='center';ctx.fillText('TRAINING BOT',b.x,b.y-b.r-16);ctx.restore();}}};

  window.draw=function(){beforeSukunaDraw();if(window.acaPlayerName&&playing){ctx.save();ctx.fillStyle='#fff';ctx.font='bold 11px system-ui';ctx.textAlign='center';ctx.fillText(window.acaPlayerName.slice(0,18),P.x,P.y-25);ctx.restore();}};

  // Always start a clean survival run; stale playing/enemy state could skip wave-one setup.
  const finalStartBattle=window.startBattle;
  window.startBattle=function(){
    if(pvpRoom&&pvpRoom.roomId)return finalStartBattle();
    pvpRoom=null;active=false;remote.clear();remoteShots=[];
    trainingMode=false;clearTimeout(trainingRespawnTimer);
    const modal=document.getElementById('modal');if(modal)modal.classList.remove('show');
    showScreen('battle');
    playing=false;enemies=[];shots=[];summons=[];effects=[];
    wave=0;spawned=0;waveTarget=0;killsThisWave=0;
    P.x=W/2;P.y=H/2;P.hp=maxHp();P.energy=maxEnergy();P.ult=0;P.invuln=0;
    P.sukunaPossessed=false;P.sukunaFormTime=0;
    beginWave();playing=true;renderBattleUI();
    say('Rift entered. Survive the wave!');
  };
  // Keep the battle canvas sharp on high-DPI displays instead of stretching a 900x520 bitmap.
  function acaFitBattleCanvas(){
    const arena=document.getElementById('arena');if(!arena)return;
    const w=Math.max(1,Math.round(arena.clientWidth||window.innerWidth));
    const h=Math.max(1,Math.round(arena.clientHeight||window.innerHeight));
    const dpr=Math.min(1.5,Math.max(1,window.devicePixelRatio||1));
    const bw=Math.max(1,Math.round(w*dpr)),bh=Math.max(1,Math.round(h*dpr));
    arena.style.width=w+'px';arena.style.height=h+'px';
    if(arena.width!==bw)arena.width=bw;
    if(arena.height!==bh)arena.height=bh;
    if(typeof ctx!=='undefined'&&ctx&&ctx.setTransform)ctx.setTransform(bw/900,0,0,bh/520,0,0);
    if(typeof draw==='function')draw();
  }
  let acaCanvasResizeQueued=false;
  window.addEventListener('resize',()=>{
    if(acaCanvasResizeQueued)return;acaCanvasResizeQueued=true;
    requestAnimationFrame(()=>{acaCanvasResizeQueued=false;if(document.getElementById('battle')?.classList.contains('show')){try{acaFitBattleCanvas();}catch(e){console.error('Battle canvas resize:',e);}}});
  });
  // Keep the immersive battle layer visible after it is moved out of <main>.
  const priorShowScreen=window.showScreen;
  if(priorShowScreen)window.showScreen=function(id){
    const result=priorShowScreen(id);
    if(id==='battle'){
      const world=document.getElementById('worldBattle'),battle=document.getElementById('battle'),arena=document.getElementById('arena');
      if(world){world.classList.add('active');world.style.setProperty('display','block','important');world.style.setProperty('visibility','visible','important');world.style.setProperty('z-index','25','important');}
      if(battle){battle.classList.add('show');battle.style.setProperty('display','block','important');battle.style.setProperty('visibility','visible','important');}
      const layout=battle&&battle.querySelector('.layout'),panel=battle&&battle.querySelector('.panel');
      if(layout)layout.style.setProperty('display','grid','important');
      if(panel)panel.style.setProperty('display','block','important');
      if(arena){arena.style.setProperty('display','block','important');arena.style.setProperty('visibility','visible','important');arena.style.setProperty('position','absolute','important');arena.style.setProperty('inset','0','important');arena.style.setProperty('width','100%','important');arena.style.setProperty('height','100%','important');arena.style.setProperty('min-height','0','important');arena.style.setProperty('max-height','none','important');}
      requestAnimationFrame(()=>{try{acaFitBattleCanvas();}catch(e){console.error('Battle render recovery:',e);}});
    }
    return result;
  };
  // Restore the lobby layer and undo battle-only inline styles on exit.
  const priorReturnAfterBattleFix=window.returnToLobby;
  window.returnToLobby=function(){
    const result=priorReturnAfterBattleFix();
    const world=document.getElementById('worldBattle'),battle=document.getElementById('battle'),main=document.querySelector('body>main');
    if(world){
      world.classList.remove('active');
      ['display','visibility','z-index'].forEach(k=>world.style.removeProperty(k));
    }
    if(battle&&main){
      main.appendChild(battle);
      battle.classList.remove('show');
      ['display','visibility','position','inset','width','height','min-height','padding','overflow'].forEach(k=>battle.style.removeProperty(k));
      const layout=battle.querySelector('.layout'),panel=battle.querySelector('.panel'),arena=document.getElementById('arena');
      if(layout)['display','width','height','margin'].forEach(k=>layout.style.removeProperty(k));
      if(panel)['display','position','inset','padding','border','border-radius','background','box-shadow','overflow'].forEach(k=>panel.style.removeProperty(k));
      if(arena)['display','visibility','width','height','min-height','max-height','position','inset','border','border-radius'].forEach(k=>arena.style.removeProperty(k));
    }
    document.body.classList.add('immersive');
    const lobby=document.getElementById('immersiveLobby');
    if(lobby){lobby.style.display='block';lobby.style.visibility='visible';lobby.style.zIndex='20';}
    if(world)world.style.display='none';
    if(typeof keys!=='undefined')Object.keys(keys).forEach(k=>keys[k]=false);
    if(typeof playing!=='undefined')playing=false;
    requestAnimationFrame(()=>{try{if(typeof drawLobby==='function')drawLobby(performance.now());}catch(e){console.error('Lobby restore:',e);}});
    return result;
  };

  // Dedicated always-on connection for the shared lobby.
  let sharedLobbySocket=null,sharedLobbyRetry=null;
  function lobbyProfile(){
    let chosen=roster.find(c=>c.id===save.equipped);
    if(!chosen){chosen=roster.find(c=>save.owned.includes(c.id))||roster[0];if(chosen){save.equipped=chosen.id;persist();}}
    let lobbyKey='';try{lobbyKey=localStorage.getItem('aca-lobby-key')||'';if(!lobbyKey){lobbyKey='aca-'+Math.random().toString(36).slice(2)+Date.now().toString(36);localStorage.setItem('aca-lobby-key',lobbyKey);}}catch(_){}return {clientKey:lobbyKey,name:window.acaPlayerName||'Player',level:save.level,character:chosen?.id||'gojo',color:chosen?.color||'#8bd5ff',initials:chosen?.initials||'P',x:lobbyPos.x,y:lobbyPos.y};
  }
  function connectSharedLobby(){
    if(sharedLobbySocket&&(sharedLobbySocket.readyState===WebSocket.OPEN||sharedLobbySocket.readyState===WebSocket.CONNECTING))return;
    try{sharedLobbySocket=new WebSocket(window.PVP_SERVER_URL);}catch(e){sharedLobbyRetry=setTimeout(connectSharedLobby,2500);return;}
    sharedLobbySocket.onopen=()=>sharedLobbySocket.send(JSON.stringify({type:'lobby_join',...lobbyProfile()}));
    sharedLobbySocket.onmessage=e=>{
      let m;try{m=JSON.parse(e.data);}catch(_){return;}
      if(m.type==='lobby_state'){remoteLobbyPlayers.clear();(m.players||[]).forEach(p=>{if(p.id!==m.selfId)remoteLobbyPlayers.set(p.id,p);});}
      else if(m.type==='lobby_player'&&m.player&&m.player.id!==m.selfId)remoteLobbyPlayers.set(m.player.id,m.player);
      else if(m.type==='lobby_leave')remoteLobbyPlayers.delete(m.id);
    };
    sharedLobbySocket.onclose=()=>{sharedLobbySocket=null;clearTimeout(sharedLobbyRetry);sharedLobbyRetry=setTimeout(connectSharedLobby,1800);};
    sharedLobbySocket.onerror=()=>{try{sharedLobbySocket.close();}catch(_){}};
  }
  connectSharedLobby();
  const sharedLobbyDraw=window.drawLobby;
  if(sharedLobbyDraw)window.drawLobby=function(t){
    sharedLobbyDraw(t);
    if(sharedLobbySocket&&sharedLobbySocket.readyState===WebSocket.OPEN&&performance.now()-(window.__acaSharedLobbyAt||0)>250){
      window.__acaSharedLobbyAt=performance.now();
      try{sharedLobbySocket.send(JSON.stringify({type:'lobby_move',...lobbyProfile()}));}
      catch(err){console.warn('Lobby position sync paused:',err);}
    }
  };


  // Gojo domain hotkey: capture before legacy listeners so the 5 key cannot be swallowed.
  window.addEventListener('keydown',e=>{
    if(e.repeat||e.key!=='5'||!playing||card().id!=='gojo')return;
    e.preventDefault();e.stopImmediatePropagation();
    if(typeof domainState!=='undefined'&&domainState)return;
    try{
      if(typeof window.gojoSkillKey==='function')window.gojoSkillKey(5);
      if((typeof domainState==='undefined'||!domainState)&&typeof window.activateGojoDomain==='function')window.activateGojoDomain();
      if((typeof domainState==='undefined'||!domainState)&&typeof window.domain==='function')window.domain('Unlimited Void','Gojo expands Unlimited Void.',8);
    }catch(err){console.error('Gojo domain hotkey:',err);}
  },true);

  // Capture Sukuna's domain/wheel hotkeys before the legacy 1-3-only handler.
  window.addEventListener('keydown',e=>{
    if(e.repeat||!playing||!P.sukunaPossessed||!card().id.startsWith('sukuna-'))return;
    const key=e.key;
    if(key==='4'){
      e.preventDefault();e.stopImmediatePropagation();
      if(card().id==='sukuna-yuji')window.useSkill(3);else window.useSkill(3);
    }else if(key==='5'&&card().id==='sukuna-megumi'){
      e.preventDefault();e.stopImmediatePropagation();window.useSkill(4);
    }
  },true);

  // Mobile movement stick and touch combat buttons.
  const mobile=document.createElement('div');mobile.id='acaMobileControls';
  mobile.innerHTML='<div id="acaStick"><i></i></div><div id="acaMobileActions"><button data-act="attack">ATTACK</button><button data-act="skill0">1</button><button data-act="skill1">2</button><button data-act="skill2">3</button><button data-act="skill3">4</button><button data-act="domain">DOMAIN</button><button data-act="ult">ULT</button></div>';
  document.body.appendChild(mobile);
  const mobileCss=document.createElement('style');
  mobileCss.textContent=`
    #acaMobileControls{display:none;position:fixed;inset:0;z-index:10020;pointer-events:none;touch-action:none}
    #acaStick{position:absolute;left:max(18px,env(safe-area-inset-left));bottom:max(24px,env(safe-area-inset-bottom));width:128px;height:128px;border:2px solid #ffffff70;border-radius:50%;background:#08152c66;pointer-events:auto;touch-action:none}
    #acaStick i{position:absolute;left:39px;top:39px;width:46px;height:46px;border-radius:50%;background:#a8dfffbb;border:2px solid white;box-shadow:0 0 20px #57b9ff88}
    #acaMobileActions{position:absolute;right:max(12px,env(safe-area-inset-right));bottom:max(20px,env(safe-area-inset-bottom));display:grid;grid-template-columns:repeat(3,54px);gap:7px;pointer-events:auto}
    #acaMobileActions button{height:46px;border:1px solid #a9dfff88;border-radius:12px;background:#102544dd;color:white;font:900 10px system-ui;touch-action: manipulation}
    #acaMobileActions button:active{background:#286aa5}
    @media(pointer:coarse),(max-width:800px){#acaMobileControls{display:block}}
    #worldCards{max-height:calc(100dvh - 150px)!important;overflow-y:auto!important;overscroll-behavior:contain!important;padding-bottom:24px}
    #worldCards .cardGrid,#worldCards .grid{max-height:none}
    .archive,.characterArchive,.archivePanel,#characterArchive,#archiveModal{max-height:calc(100dvh - 24px)!important;overflow-y:auto!important;overscroll-behavior:contain!important}
  `;
  document.head.appendChild(mobileCss);
  const stick=document.getElementById('acaStick'),nub=stick.querySelector('i');
  let stickPointer=null,stickX=0,stickY=0;
  function stickMove(e){const r=stick.getBoundingClientRect(),dx=e.clientX-(r.left+r.width/2),dy=e.clientY-(r.top+r.height/2),len=Math.hypot(dx,dy),scale=Math.min(1,52/(len||1));stickX=dx*scale/52;stickY=dy*scale/52;nub.style.transform='translate('+dx*scale+'px,'+dy*scale+'px)';}
  stick.addEventListener('pointerdown',e=>{stickPointer=e.pointerId;stick.setPointerCapture(e.pointerId);stickMove(e);});
  stick.addEventListener('pointermove',e=>{if(e.pointerId===stickPointer)stickMove(e);});
  function stickEnd(e){if(e.pointerId!==stickPointer)return;stickPointer=null;stickX=stickY=0;nub.style.transform='';}
  stick.addEventListener('pointerup',stickEnd);stick.addEventListener('pointercancel',stickEnd);
  function mobileLoop(){if(typeof keys!=='undefined'&&playing){keys.w=stickY<-.22;keys.s=stickY>.22;keys.a=stickX<-.22;keys.d=stickX>.22;keys.ArrowUp=keys.w;keys.ArrowDown=keys.s;keys.ArrowLeft=keys.a;keys.ArrowRight=keys.d;}requestAnimationFrame(mobileLoop);}
  mobileLoop();
  document.getElementById('acaMobileActions').addEventListener('pointerdown',e=>{
    const b=e.target.closest('button[data-act]');if(!b||!playing)return;e.preventDefault();
    const a=b.dataset.act;
    if(a==='attack'){const target=enemies.find(q=>!q.dead)||{x:P.x+100,y:P.y};mouse.x=target.x;mouse.y=target.y;if(typeof window.shoot==='function')window.shoot(mouse.x,mouse.y,card().damage||12,card().color||'#a9eaff');}
    else if(a==='ult')window.ultimate();
    else if(a==='domain'){if(card().id==='gojo'){if(typeof window.gojoSkillKey==='function')window.gojoSkillKey(5);if(typeof domainState==='undefined'||!domainState)window.domain('Unlimited Void','Gojo expands Unlimited Void.',8);}else if(card().id.startsWith('sukuna-')&&P.sukunaPossessed)window.domain('Malevolent Shrine','Sukuna expands Malevolent Shrine.',30);else window.useSkill(4);}
    else window.useSkill(Number(a.slice(5)));
  });

  // Show Mahoraga's wheel above the shikigami and rotate it on R.
  let acaWheelAngle=0,acaAdaptations=0;
  window.addEventListener('keydown',e=>{
    if(e.repeat||e.key.toLowerCase()!=='r'||!playing||card().id!=='sukuna-megumi'||!P.sukunaPossessed||!(P.mahoragaWheelUntil>performance.now()))return;
    e.preventDefault();acaAdaptations++;acaWheelAngle+=Math.PI/2;P.mahoragaAdaptations=acaAdaptations;
    say('MAHORAGA ADAPTS · '+acaAdaptations);
  },true);
  const wheelDraw=window.draw;
  window.draw=function(){
    wheelDraw();if(blackFlashOrigin&&performance.now()-blackFlashAt<540)drawBlackFlash(blackFlashOrigin,performance.now());
    if(!playing||card().id!=='sukuna-megumi'||!P.sukunaPossessed||!(P.mahoragaWheelUntil>performance.now()))return;
    {
      const x=P.x,y=P.y-48;ctx.save();ctx.translate(x,y);ctx.rotate(acaWheelAngle);
      ctx.shadowBlur=14;ctx.shadowColor='#ffd66e';ctx.strokeStyle='#ffe39a';ctx.fillStyle='#7b4b22';ctx.lineWidth=4;
      ctx.beginPath();ctx.arc(0,0,14,0,Math.PI*2);ctx.fill();ctx.stroke();
      for(let i=0;i<8;i++){ctx.rotate(Math.PI/4);ctx.fillStyle='#fff0b0';ctx.fillRect(-2,-23,4,10);}
      ctx.restore();
    }
  };

  // Also play the verified Sukuna expansion clip in solo/survival, not only network matches.
  const domainBeforeSukunaClip=window.domain;
  window.domain=function(name,desc,duration){
    const result=domainBeforeSukunaClip(name,desc,duration);
    if(card().id.startsWith('sukuna-')&&P.sukunaPossessed&&/sukuna|malevolent shrine/i.test(String(name||''))){playSukunaVoice();shrineVideo(true);}
    return result;
  };
  // Sukuna's 5 key opens Malevolent Shrine only after the vessel's ultimate awakens Sukuna.
  window.addEventListener('keydown',e=>{
    if(e.repeat||e.key!=='5'||!playing||!card().id.startsWith('sukuna-')||!P.sukunaPossessed)return;
    e.preventDefault();e.stopImmediatePropagation();
    if(typeof domainState!=='undefined'&&domainState)return;
    window.domain('Malevolent Shrine','Sukuna expands Malevolent Shrine.',30);
  },true);

  // Survival difficulty applies a matching enemy-health multiplier and per-wave coin bonus.
  const difficultyDefs={easy:{hp:.75,reward:5},normal:{hp:1,reward:12},hard:{hp:1.35,reward:25},nightmare:{hp:1.8,reward:45}};
  let acaDifficulty=localStorage.getItem('aca-wave-difficulty')||'normal';
  function addDifficultyPicker(){
    if(document.getElementById('acaDifficultyPicker'))return;
    const el=document.createElement('label');el.id='acaDifficultyPicker';
    el.innerHTML='WAVE DIFFICULTY <select><option value="easy">Easy · lower rewards</option><option value="normal">Normal</option><option value="hard">Hard · better rewards</option><option value="nightmare">Nightmare · best rewards</option></select>';
    Object.assign(el.style,{position:'fixed',left:'16px',bottom:'16px',zIndex:'9990',padding:'10px 12px',border:'1px solid #6ca8d8',borderRadius:'12px',background:'#09152bea',color:'#fff',font:'bold 11px system-ui'});
    const sel=el.querySelector('select');sel.value=acaDifficulty;sel.style.cssText='display:block;margin-top:6px;max-width:190px;padding:7px;background:#142a49;color:white;border:1px solid #527ba5;border-radius:7px';sel.onchange=()=>{acaDifficulty=sel.value;localStorage.setItem('aca-wave-difficulty',acaDifficulty);};
    document.body.appendChild(el);
  }
  addDifficultyPicker();
  const difficultyBeginWave=window.beginWave;
  if(difficultyBeginWave)window.beginWave=function(){
    const result=difficultyBeginWave();
    const mode=pvpRoom?.mode==='wave'?pvpRoom.difficulty:acaDifficulty,def=difficultyDefs[mode]||difficultyDefs.normal;
    if(Array.isArray(enemies))enemies.forEach(e=>{if(e&&!e.dead){if(typeof e.hp==='number')e.hp=Math.max(1,Math.round(e.hp*def.hp));if(typeof e.maxHp==='number')e.maxHp=Math.max(1,Math.round(e.maxHp*def.hp));}});
    if(typeof save!=='undefined'&&save&&typeof save.coins==='number'){save.coins+=def.reward;persist();if(typeof renderHUD==='function')renderHUD();}
    return result;
  };

  // Wave room panel: host configures a capped party; players join by room code.
  let wavePending=[];
  function waveSocket(){return typeof pvpSocket!=='undefined'&&pvpSocket&&pvpSocket.readyState===1?pvpSocket:null;}
  function sendWave(data){let ws=waveSocket();const payload={...data,name:window.acaPlayerName||'Player',character:card().id,color:card().color,maxHp:maxHp()};if(!ws){if(!pvpSocket||pvpSocket.readyState>1){try{pvpSocket=new WebSocket(window.PVP_SERVER_URL||((location.protocol==='https:'?'wss://':'ws://')+location.host));}catch(_){say('Could not connect to the wave server.');return false;}}wavePending.push(payload);pvpSocket.addEventListener('open',()=>{const activeSocket=pvpSocket;while(wavePending.length&&activeSocket.readyState===1)activeSocket.send(JSON.stringify(wavePending.shift()));waveMessages();},{once:true});say('Connecting to Co-op Waves…');return true;}ws.send(JSON.stringify(payload));return true;}
  const wavePanel=document.createElement('div');wavePanel.id='acaWavePanel';
  wavePanel.innerHTML='<div style="display:flex;align-items:center;justify-content:space-between;font-weight:900;letter-spacing:.12em">CO-OP WAVE QUEUE<button id="acaWaveClose" aria-label="Close">✕</button></div><div style="display:flex;gap:8px;flex-wrap:wrap;margin:10px 0"><label>Players <select id="acaWaveLimit"><option>1</option><option>2</option><option>3</option><option>4</option><option selected>5</option></select></label><label>Difficulty <select id="acaWaveDifficulty"><option value="easy">Easy</option><option value="normal" selected>Normal</option><option value="hard">Hard</option><option value="nightmare">Nightmare</option></select></label></div><div style="display:flex;gap:6px;flex-wrap:wrap"><button id="acaWaveHost">HOST WAVE</button><input id="acaWaveCode" maxlength="6" placeholder="ROOM CODE" style="width:100px;text-transform:uppercase"><button id="acaWaveJoin">JOIN</button><button id="acaWaveRefresh">REFRESH</button><button id="acaWaveStart" disabled>START WAVE</button></div><div id="acaWaveInfo" style="margin-top:9px;font-size:11px;color:#a9c6e7">Host a room or enter a room code to join.</div><div id="acaWaveRooms" style="margin-top:8px"></div>';
  Object.assign(wavePanel.style,{display:'none',position:'fixed',left:'50%',top:'50%',transform:'translate(-50%,-50%)',zIndex:'30020',width:'min(520px,94vw)',maxHeight:'80dvh',overflowY:'auto',padding:'18px',border:'1px solid #69b7eb',borderRadius:'16px',background:'#081426f5',color:'white',font:'13px system-ui',boxShadow:'0 20px 80px #000b'});
  document.body.appendChild(wavePanel);
  document.getElementById('acaWaveClose').onclick=()=>wavePanel.style.display='none';
  const waveStyle=document.createElement('style');waveStyle.textContent='#acaWavePanel button,#acaWavePanel select,#acaWavePanel input{padding:8px;border-radius:8px;border:1px solid #5986ad;background:#142a49;color:#fff}#acaWavePanel button{font-weight:900;cursor:pointer}';document.head.appendChild(waveStyle);
  function refreshWaveRooms(){sendWave({type:'wave_list'});}
  document.getElementById('acaWaveHost').onclick=()=>sendWave({type:'wave_host',maxPlayers:Number(document.getElementById('acaWaveLimit').value),difficulty:document.getElementById('acaWaveDifficulty').value});
  document.getElementById('acaWaveJoin').onclick=()=>sendWave({type:'wave_join',roomId:document.getElementById('acaWaveCode').value.trim().toUpperCase()});
  document.getElementById('acaWaveRefresh').onclick=refreshWaveRooms;
  document.getElementById('acaWaveStart').onclick=()=>sendWave({type:'wave_start',roomId:window.__acaWaveRoomId});
  window.openCoopWavePanel=function(){wavePanel.style.display='block';refreshWaveRooms();};
  const baseRiftMenu=window.openRiftMenu;
  if(baseRiftMenu)window.openRiftMenu=function(){const r=baseRiftMenu();const actions=document.getElementById('interactActions');if(actions&&!document.getElementById('acaOpenWaves')){const b=document.createElement('button');b.id='acaOpenWaves';b.textContent='CO-OP WAVES';b.onclick=window.openCoopWavePanel;actions.appendChild(b);}return r;};
  const waveMessages=()=>{const ws=waveSocket();if(ws&&!ws.__acaWaveHooked){ws.__acaWaveHooked=true;ws.addEventListener('message',ev=>{let m;try{m=JSON.parse(ev.data);}catch(_){return;}
    if(m.type==='wave_host_changed'){document.getElementById('acaWaveStart').disabled=m.hostId!==selfId;document.getElementById('acaWaveInfo').textContent='Host changed · '+(m.players||[]).length+'/'+(m.maxPlayers||5)+' · '+(m.difficulty||'normal');}
    if(m.type==='wave_room_created'){selfId=m.selfId||selfId;window.__acaWaveRoomId=m.roomId;document.getElementById('acaWaveCode').value=m.roomId;document.getElementById('acaWaveStart').disabled=false;document.getElementById('acaWaveInfo').textContent='Room '+m.roomId+' · Host · 1/'+m.maxPlayers+' · '+m.difficulty;}
    if(m.type==='wave_lobby_update'){selfId=m.selfId||selfId;window.__acaWaveRoomId=m.roomId;document.getElementById('acaWaveInfo').textContent='Room '+m.roomId+' · '+m.players.length+'/'+m.maxPlayers+' · '+m.difficulty;document.getElementById('acaWaveStart').disabled=m.hostId!==pvpRoom?.selfId&&m.hostId!==selfId;}
    if(m.type==='wave_rooms'){const root=document.getElementById('acaWaveRooms');root.innerHTML='';m.rooms.forEach(r=>{const b=document.createElement('button');b.textContent=r.roomId+' · '+r.players+'/'+r.maxPlayers+' · '+r.difficulty;b.onclick=()=>{document.getElementById('acaWaveCode').value=r.roomId;sendWave({type:'wave_join',roomId:r.roomId});};root.appendChild(b);});}
    if(m.type==='error')document.getElementById('acaWaveInfo').textContent=m.message;
  });}};
  const waveHookTimer=setInterval(()=>{waveMessages();if(waveSocket()?.__acaWaveHooked)clearInterval(waveHookTimer);},500);

  const waveStartBattle=window.startBattle;
  window.startBattle=function(){
    if(pvpRoom?.mode==='wave'){
      const result=waveStartBattle();active=true;window.__acaPvpActive=true;selfId=pvpRoom.selfId||null;team=null;remote.clear();remoteShots=[];
      showScreen('battle');playing=false;enemies=[];shots=[];summons=[];effects=[];wave=0;spawned=0;waveTarget=0;killsThisWave=0;
      P.x=W/2;P.y=H/2;P.hp=maxHp();P.energy=maxEnergy();P.ult=0;P.invuln=0;enemies=[];playing=true;
      $('waveLabel').textContent='CO-OP WAVE · '+String(pvpRoom.difficulty||'normal').toUpperCase();
      wavePanel.style.display='none';return result;
    }
    return waveStartBattle();
  };

  // In co-op Wave mode the server owns enemy AI and health. Keep local physics from mutating them.
  const coopPriorUpdate=window.update;
  window.update=function(dt){
    const sharedWave=active&&pvpRoom?.mode==='wave';
    const serverEnemies=sharedWave?enemies:null;
    if(sharedWave)enemies=[];
    coopPriorUpdate(dt);
    if(sharedWave)enemies=serverEnemies;
  };
  // Final PvP overlay: draw the dummy after every other draw wrapper so it cannot be hidden by later wrappers.
  const drawWithDummyOverlay=window.draw;
  window.draw=function(){
    drawWithDummyOverlay();
    if(!active||!pvpRoom||!playing||pvpRoom.mode==='wave')return;
    const bot=enemies.find(e=>e.trainingBot&&!e.dead);
    if(!bot)return;
    ctx.save();
    ctx.shadowBlur=22;ctx.shadowColor='#42e8ff';
    ctx.fillStyle='#17364b';ctx.strokeStyle='#9cf4ff';ctx.lineWidth=4;
    ctx.beginPath();ctx.arc(bot.x,bot.y,bot.r,0,Math.PI*2);ctx.fill();ctx.stroke();
    ctx.shadowBlur=0;ctx.fillStyle='#dffaff';
    ctx.fillRect(bot.x-8,bot.y-10,16,20);
    ctx.fillRect(bot.x-17,bot.y-5,34,7);
    ctx.fillStyle='#fff';ctx.font='bold 12px system-ui';ctx.textAlign='center';
    ctx.fillText('TRAINING DUMMY',bot.x,bot.y-bot.r-18);
    ctx.fillStyle='#18202b';ctx.fillRect(bot.x-32,bot.y-bot.r-12,64,6);
    ctx.fillStyle='#4de6ff';ctx.fillRect(bot.x-32,bot.y-bot.r-12,64*Math.max(0,bot.hp/bot.max),6);
    ctx.restore();
  };
  window.addEventListener('beforeunload',()=>{if(active)send({type:'leave'});if(sharedLobbySocket&&sharedLobbySocket.readyState<2)sharedLobbySocket.close();});
})();
