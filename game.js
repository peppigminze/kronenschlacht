'use strict';
/* =====================================================================
   KRONENSCHLACHT — Echtzeit-Kartenduell (Singleplayer vs KI)
   Ein-Datei-Spiellogik, Canvas 2D, keine externen Assets.
===================================================================== */

/* ---------------------------------------------------------------------
   0. FELD-GEOMETRIE
--------------------------------------------------------------------- */
const W = 360, H = 640;
const RIVER_TOP = 300, RIVER_BOTTOM = 326, RIVER_MID = 313;
const BRIDGE_L_X = 85, BRIDGE_R_X = 275, BRIDGE_HALF_W = 30;

const TOWER_DEFS = [
  { id:'kingA',   type:'king',     side:'ai',     lane:null,  x:180, y:40,  hp:2600, dmg:150, range:172, hitSpeed:1.0, hw:30, hh:26 },
  { id:'leftA',   type:'princess', side:'ai',     lane:'left',  x:76,  y:112, hp:1500, dmg:110, range:155, hitSpeed:0.85, hw:22, hh:22 },
  { id:'rightA',  type:'princess', side:'ai',     lane:'right', x:284, y:112, hp:1500, dmg:110, range:155, hitSpeed:0.85, hw:22, hh:22 },
  { id:'kingP',   type:'king',     side:'player', lane:null,  x:180, y:600, hp:2600, dmg:150, range:172, hitSpeed:1.0, hw:30, hh:26 },
  { id:'leftP',   type:'princess', side:'player', lane:'left',  x:76,  y:528, hp:1500, dmg:110, range:155, hitSpeed:0.85, hw:22, hh:22 },
  { id:'rightP',  type:'princess', side:'player', lane:'right', x:284, y:528, hp:1500, dmg:110, range:155, hitSpeed:0.85, hw:22, hh:22 },
];

function freshTowers(){
  return TOWER_DEFS.map(d=>({
    ...d, maxHp:d.hp, cd:Math.random()*0.4,
    active: d.type==='princess', destroyed:false, hitFlash:0, shake:0,
  }));
}

/* ---------------------------------------------------------------------
   1. KARTEN-DATENBANK
--------------------------------------------------------------------- */
const CARDS = {
  knight:    { name:'Ritter',            icon:'\u2694\uFE0F', cost:3, hp:660,  dmg:88,  hitSpeed:1.2, speed:62,  range:24,  count:1, flying:false, targets:['ground'],          radius:13, color:'#7d93c9' },
  archers:   { name:'Bogenschützinnen',  icon:'\uD83C\uDFF9', cost:3, hp:120,  dmg:78,  hitSpeed:1.15,speed:62,  range:138, count:2, flying:false, targets:['ground','air'],    radius:9,  color:'#5fae7a', proj:320 },
  giant:     { name:'Riese',             icon:'\uD83D\uDC4A', cost:5, hp:2450, dmg:118, hitSpeed:1.5, speed:40,  range:24,  count:1, flying:false, targets:['building'],        radius:18, color:'#c98a4b' },
  minions:   { name:'Vasallen',          icon:'\uD83E\uDD87', cost:3, hp:88,   dmg:56,  hitSpeed:1.0, speed:92,  range:74,  count:3, flying:true,  targets:['ground','air'],    radius:8,  color:'#a370d6', proj:380 },
  musketeer: { name:'Musketierin',       icon:'\uD83D\uDD2B', cost:4, hp:330,  dmg:98,  hitSpeed:1.1, speed:62,  range:148, count:1, flying:false, targets:['ground','air'],    radius:11, color:'#4d7fc2', proj:340 },
  goblins:   { name:'Goblins',           icon:'\uD83D\uDDE1\uFE0F',cost:2, hp:86, dmg:76, hitSpeed:1.0, speed:100, range:20, count:3, flying:false, targets:['ground'],          radius:8,  color:'#5ea644' },
  dragon:    { name:'Babydrache',        icon:'\uD83D\uDC09', cost:4, hp:1000, dmg:95,  hitSpeed:1.3, speed:58,  range:104, count:1, flying:true,  targets:['ground','air'],    radius:14, color:'#e08a3a', proj:300, splash:44 },
  fireball:  { name:'Feuerball',         icon:'\uD83D\uDD25', cost:4, spell:true, dmg:560, radius:76, color:'#e0592a' },
};
const CARD_KEYS = Object.keys(CARDS);

/* ---------------------------------------------------------------------
   2. STATE
--------------------------------------------------------------------- */
let towers = [], troops = [], projectiles = [], particles = [];
let player, ai;
let matchPhase = 'pre';   // pre | battle | overtime | ended
let timeLeft = 180, otLeft = 60, doubleElixir = false;
let crowns = { player:0, ai:0 };
let idCounter = 1;
let shakeTime = 0, shakeMag = 0;
let selectedCard = null; // slot index selected by player
let lastTs = 0;
let toastTimer = null;

function shuffled(arr){
  const a = arr.slice();
  for(let i=a.length-1;i>0;i--){ const j=(Math.random()*(i+1))|0; [a[i],a[j]]=[a[j],a[i]]; }
  return a;
}

function makeDeckState(){
  const order = shuffled(CARD_KEYS);
  return { hand:[order[0],order[1],order[2],order[3]], queue:[order[4],order[5],order[6],order[7]] };
}

function newMatch(){
  towers = freshTowers();
  troops = [];
  projectiles = [];
  particles = [];
  crowns = { player:0, ai:0 };
  matchPhase = 'battle';
  timeLeft = 180; otLeft = 60; doubleElixir = false;
  selectedCard = null;
  const pd = makeDeckState(), ad = makeDeckState();
  player = { side:'player', elixir:5, elixirAcc:0, ...pd, thinkTimer:0 };
  ai     = { side:'ai',     elixir:5, elixirAcc:0, ...ad, thinkTimer:1.4, aggro: 0.4+Math.random()*0.35 };
  renderHand();
  updateElixirUI();
  updateCrownsUI();
}

/* ---------------------------------------------------------------------
   3. CANVAS SETUP
--------------------------------------------------------------------- */
const canvas = document.getElementById('field');
const ctx = canvas.getContext('2d');
const wrap = document.getElementById('canvasWrap');

function resizeCanvas(){
  const availW = wrap.clientWidth - 8;
  const availH = wrap.clientHeight - 8;
  const scale = Math.max(0.1, Math.min(availW / W, availH / H));
  canvas.style.width = (W*scale)+'px';
  canvas.style.height = (H*scale)+'px';
  const dpr = window.devicePixelRatio || 1;
  canvas.width = Math.round(W*scale*dpr);
  canvas.height = Math.round(H*scale*dpr);
  ctx.setTransform(scale*dpr, 0, 0, scale*dpr, 0, 0);
}
window.addEventListener('resize', resizeCanvas);
window.addEventListener('orientationchange', ()=>setTimeout(resizeCanvas,80));

/* ---------------------------------------------------------------------
   4. HELPERS
--------------------------------------------------------------------- */
function dist(a,b){ const dx=a.x-b.x, dy=a.y-b.y; return Math.sqrt(dx*dx+dy*dy); }
function clamp(v,lo,hi){ return v<lo?lo:v>hi?hi:v; }
function enemyOf(side){ return side==='player'?'ai':'player'; }

function aliveTowers(side){ return towers.filter(t=>t.side===side && !t.destroyed); }
function laneTower(side, lane){
  const p = towers.find(t=>t.side===side && t.type==='princess' && t.lane===lane && !t.destroyed);
  if(p) return p;
  return towers.find(t=>t.side===side && t.type==='king');
}
function kingOf(side){ return towers.find(t=>t.side===side && t.type==='king'); }

function inRect(x,y,r){ return x>=r.x1 && x<=r.x2 && y>=r.y1 && y<=r.y2; }

function playerDeployZones(){
  const zones = [{x1:14,x2:346,y1:344,y2:612}];
  if(towers.find(t=>t.id==='leftA').destroyed)  zones.push({x1:14,x2:172,y1:30,y2:298});
  if(towers.find(t=>t.id==='rightA').destroyed) zones.push({x1:188,x2:346,y1:30,y2:298});
  return zones;
}
function aiDeployZones(){
  const zones = [{x1:14,x2:346,y1:28,y2:296}];
  if(towers.find(t=>t.id==='leftP').destroyed)  zones.push({x1:14,x2:172,y1:342,y2:610});
  if(towers.find(t=>t.id==='rightP').destroyed) zones.push({x1:188,x2:346,y1:342,y2:610});
  return zones;
}
function inZone(x,y,zones){ return zones.some(r=>inRect(x,y,r)); }

/* ---------------------------------------------------------------------
   5. SOUND (WebAudio, keine Dateien -> volle Offline/PWA-Fähigkeit)
--------------------------------------------------------------------- */
const Sound = (()=>{
  let actx = null, muted = false;
  function ctxOn(){ if(!actx){ try{ actx = new (window.AudioContext||window.webkitAudioContext)(); }catch(e){} } return actx; }
  function tone(freq, dur, type, vol, when=0, slideTo=null){
    if(muted) return;
    const c = ctxOn(); if(!c) return;
    const t0 = c.currentTime + when;
    const osc = c.createOscillator(); const g = c.createGain();
    osc.type = type; osc.frequency.setValueAtTime(freq, t0);
    if(slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0+dur);
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0+0.008);
    g.gain.exponentialRampToValueAtTime(0.001, t0+dur);
    osc.connect(g); g.connect(c.destination);
    osc.start(t0); osc.stop(t0+dur+0.02);
  }
  function noise(dur, vol, when=0){
    if(muted) return;
    const c = ctxOn(); if(!c) return;
    const t0 = c.currentTime + when;
    const buf = c.createBuffer(1, c.sampleRate*dur, c.sampleRate);
    const d = buf.getChannelData(0);
    for(let i=0;i<d.length;i++) d[i] = (Math.random()*2-1) * (1-i/d.length);
    const src = c.createBufferSource(); src.buffer = buf;
    const g = c.createGain(); g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0+dur);
    src.connect(g); g.connect(c.destination); src.start(t0);
  }
  return {
    deploy(){ tone(340,0.12,'triangle',0.10); tone(500,0.09,'triangle',0.06,0.05); },
    hit(){ tone(180,0.06,'square',0.05); },
    shoot(){ tone(700,0.05,'sine',0.03); },
    towerHit(){ tone(120,0.14,'sawtooth',0.08,0,80); noise(0.08,0.05); },
    destroy(){ noise(0.35,0.16); tone(220,0.4,'sawtooth',0.10,0,50); },
    invalid(){ tone(160,0.12,'square',0.05); },
    win(){ [523,659,784,1047].forEach((f,i)=>tone(f,0.28,'triangle',0.11,i*0.11)); },
    lose(){ [400,340,280,220].forEach((f,i)=>tone(f,0.3,'sawtooth',0.09,i*0.12)); },
    toggle(){ muted=!muted; return muted; },
    isMuted(){ return muted; },
    unlock(){ ctxOn(); if(actx && actx.state==='suspended') actx.resume(); }
  };
})();

/* ---------------------------------------------------------------------
   6. TRUPPEN
--------------------------------------------------------------------- */
function spreadPositions(x,y,count){
  x = clamp(x,20,W-20); y = clamp(y,20,H-20);
  if(count===1) return [{x,y}];
  if(count===2) return [{x:x-15,y:y+3},{x:x+15,y:y-3}];
  return [{x,y:y-11},{x:x-17,y:y+9},{x:x+17,y:y+9}];
}

function makeTroop(owner, key, x, y){
  const d = CARDS[key];
  return {
    id:idCounter++, owner, key, x, y,
    hp:d.hp, maxHp:d.hp, dmg:d.dmg, hitSpeed:d.hitSpeed, cd:Math.random()*0.25,
    speed:d.speed, range:d.range, radius:d.radius, flying:!!d.flying,
    targets:d.targets, proj:d.proj||0, splash:d.splash||0, color:d.color,
    lane: x<180 ? 'left':'right', dead:false, hitFlash:0, bob:Math.random()*Math.PI*2,
    facing: owner==='player' ? -1 : 1,
  };
}

function findAttackTarget(t){
  let best=null, bestD=Infinity;
  if(t.targets.includes('ground') || t.targets.includes('air')){
    for(const o of troops){
      if(o.owner===t.owner || o.dead) continue;
      if(o.flying && !t.targets.includes('air')) continue;
      if(!o.flying && !t.targets.includes('ground')) continue;
      const d = dist(t,o);
      if(d <= t.range + o.radius + 2 && d < bestD){ best={kind:'troop', ref:o}; bestD=d; }
    }
  }
  if(!best){
    const tw = laneTower(enemyOf(t.owner), t.lane);
    if(tw && !tw.destroyed){
      const d = dist(t, tw);
      if(d <= t.range + Math.max(tw.hw,tw.hh) + 4) best = {kind:'tower', ref:tw};
    }
  }
  return best;
}

function troopSide(y){ return y < RIVER_TOP ? 'top' : y > RIVER_BOTTOM ? 'bottom' : 'bridge'; }

function getWaypoint(t){
  const tw = laneTower(enemyOf(t.owner), t.lane);
  const dest = tw ? {x:tw.x, y:tw.y} : {x:180, y: t.owner==='player'?40:600};
  if(t.flying) return dest;
  const targetSide = dest.y < RIVER_TOP ? 'top' : 'bottom';
  const mySide = troopSide(t.y);
  const bx = t.lane==='left' ? BRIDGE_L_X : BRIDGE_R_X;
  if(mySide === targetSide) return dest;
  if(mySide === 'bridge') return { x:bx, y: targetSide==='top' ? RIVER_TOP-14 : RIVER_BOTTOM+14 };
  return { x:bx, y: mySide==='bottom' ? RIVER_BOTTOM-6 : RIVER_TOP+6 };
}

function moveToward(t, wp, dt){
  const dx = wp.x - t.x, dy = wp.y - t.y;
  const d = Math.sqrt(dx*dx+dy*dy);
  if(d < 1) return;
  const step = Math.min(d, t.speed*dt);
  t.x += (dx/d)*step; t.y += (dy/d)*step;
  t.facing = dx===0 ? t.facing : (dx<0?-1:1);
  t.x = clamp(t.x, 10, W-10); t.y = clamp(t.y, 10, H-10);
}

function applyDamage(target, dmg, isSpellVsTower){
  if(target.kind==='troop'){
    const o = target.ref; if(o.dead) return;
    o.hp -= dmg; o.hitFlash = 0.12;
    if(o.hp <= 0){ o.dead = true; o.hp = 0; spawnDeathBurst(o.x,o.y,o.color); }
  } else {
    const tw = target.ref; if(tw.destroyed) return;
    const d = isSpellVsTower ? dmg*0.62 : dmg;
    tw.hp -= d; tw.hitFlash = 0.15; tw.shake = 0.18;
    Sound.towerHit();
    if(tw.hp <= 0){ destroyTower(tw); }
  }
}

function performAttack(t, target){
  Sound.shoot();
  if(t.proj){
    projectiles.push({
      x:t.x, y:t.y-8, ownerSide:t.owner, targetKind:target.kind, targetRef:target.ref,
      dmg:t.dmg, speed:t.proj, splash:t.splash, color: t.key==='dragon' ? '#ff8a3d' : (t.owner==='player'?'#bcd6ff':'#ffc9c0'),
      startX:t.x, startY:t.y, dead:false,
    });
  } else {
    t.facing = ( (target.ref.x||0) - t.x ) < 0 ? -1 : 1;
    applyDamage(target, t.dmg);
    spawnHitSpark((target.ref.x!==undefined?target.ref.x:t.x), (target.ref.y!==undefined?target.ref.y:t.y));
  }
}

function updateTroops(dt){
  for(const t of troops){
    if(t.dead) continue;
    if(t.hitFlash>0) t.hitFlash -= dt;
    t.bob += dt*6;
    t.cd -= dt;
    const target = findAttackTarget(t);
    if(target){
      if(target.kind==='troop'){ t.facing = target.ref.x < t.x ? -1 : 1; }
      else { t.facing = target.ref.x < t.x ? -1 : 1; }
      if(t.cd <= 0){ performAttack(t, target); t.cd = t.hitSpeed; }
    } else {
      const wp = getWaypoint(t);
      moveToward(t, wp, dt);
    }
  }
  troops = troops.filter(t=>!t.dead);
}

/* ---------------------------------------------------------------------
   7. TÜRME
--------------------------------------------------------------------- */
function destroyTower(tw){
  tw.destroyed = true; tw.hp = 0;
  spawnExplosion(tw.x, tw.y);
  shakeTime = 0.35; shakeMag = 7;
  Sound.destroy();
  if(tw.type==='princess'){
    if(tw.side==='ai') crowns.player++; else crowns.ai++;
    const k = kingOf(tw.side); if(k) k.active = true;
    updateCrownsUI();
    if(matchPhase==='overtime'){ endGame(tw.side==='ai' ? 'player' : 'ai'); return; }
  } else {
    endGame(tw.side==='ai' ? 'player' : 'ai');
  }
}

function updateTowers(dt){
  for(const tw of towers){
    if(tw.destroyed) continue;
    if(tw.hitFlash>0) tw.hitFlash -= dt;
    if(tw.shake>0) tw.shake -= dt;
    if(!tw.active) continue;
    tw.cd -= dt;
    if(tw.cd > 0) continue;
    let best=null, bestD=Infinity;
    for(const o of troops){
      if(o.owner===tw.side || o.dead) continue;
      const d = dist(tw,o);
      if(d<=tw.range && d<bestD){ best=o; bestD=d; }
    }
    if(best){
      projectiles.push({
        x:tw.x, y:tw.y-14, ownerSide:tw.side, targetKind:'troop', targetRef:best,
        dmg:tw.dmg, speed:420, splash:0, color: tw.side==='player'?'#bcd6ff':'#ffc9c0',
        startX:tw.x, startY:tw.y, dead:false, isTowerShot:true,
      });
      tw.cd = tw.hitSpeed;
      Sound.shoot();
    }
  }
}

/* ---------------------------------------------------------------------
   8. PROJEKTILE & PARTIKEL
--------------------------------------------------------------------- */
function updateProjectiles(dt){
  for(const p of projectiles){
    if(p.dead) continue;
    let tx, ty, alive;
    if(p.targetKind==='troop'){ alive = !p.targetRef.dead; tx=p.targetRef.x; ty=p.targetRef.y-6; }
    else { alive = !p.targetRef.destroyed; tx=p.targetRef.x; ty=p.targetRef.y-10; }
    if(!alive){
      if(p.splash){ /* explodiere an letzter Position */ } else { p.dead=true; continue; }
    }
    const dx=tx-p.x, dy=ty-p.y, d=Math.sqrt(dx*dx+dy*dy);
    const step = p.speed*dt;
    if(d <= step+4 || !alive){
      p.dead = true;
      if(p.splash>0){
        const targets = enemyEntitiesNear(tx,ty,p.splash,p.ownerSide);
        for(const en of targets) applyDamage(en, p.dmg);
      } else if(alive){
        applyDamage(p.targetKind==='troop'?{kind:'troop',ref:p.targetRef}:{kind:'tower',ref:p.targetRef}, p.dmg);
      }
      spawnHitSpark(tx,ty, p.splash>0);
    } else {
      p.x += (dx/d)*step; p.y += (dy/d)*step;
    }
  }
  projectiles = projectiles.filter(p=>!p.dead);
}

function enemyEntitiesNear(x,y,r,ownerSide){
  const res=[];
  for(const o of troops){ if(o.owner!==ownerSide && !o.dead && dist({x,y},o)<=r+o.radius) res.push({kind:'troop',ref:o}); }
  for(const tw of towers){ if(tw.side!==ownerSide && !tw.destroyed && dist({x,y},tw)<=r+Math.max(tw.hw,tw.hh)) res.push({kind:'tower',ref:tw}); }
  return res;
}

function spawnHitSpark(x,y,big){
  const n = big?10:5;
  for(let i=0;i<n;i++){
    const a = Math.random()*Math.PI*2, sp = 40+Math.random()*(big?120:60);
    particles.push({x,y,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,life:0,maxLife:0.25+Math.random()*0.15,size:big?3:2,color:'#ffe9a8',grav:120});
  }
  if(big){
    particles.push({x,y,vx:0,vy:0,life:0,maxLife:0.3,size:big?38:0,color:'#ff9d4d',ring:true,grav:0});
  }
}
function spawnDeathBurst(x,y,color){
  for(let i=0;i<12;i++){
    const a = Math.random()*Math.PI*2, sp = 30+Math.random()*90;
    particles.push({x,y,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp-30,life:0,maxLife:0.35+Math.random()*0.2,size:2.5,color,grav:220});
  }
}
function spawnDeployPuff(x,y,color){
  for(let i=0;i<8;i++){
    const a = Math.random()*Math.PI*2, sp=20+Math.random()*40;
    particles.push({x,y:y+6,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp*0.5-10,life:0,maxLife:0.3,size:3,color:color||'#ffffff',grav:0,fade:true});
  }
}
function spawnExplosion(x,y){
  for(let i=0;i<26;i++){
    const a = Math.random()*Math.PI*2, sp=50+Math.random()*160;
    particles.push({x,y,vx:Math.cos(a)*sp,vy:Math.sin(a)*sp,life:0,maxLife:0.4+Math.random()*0.3,size:3+Math.random()*3,color: i%2?'#f2cd76':'#ff7a4d',grav:180});
  }
}
function updateParticles(dt){
  for(const p of particles){
    p.life += dt;
    if(p.ring) continue;
    p.vy += (p.grav||0)*dt;
    p.x += p.vx*dt; p.y += p.vy*dt;
  }
  particles = particles.filter(p=>p.life < p.maxLife);
}

/* ---------------------------------------------------------------------
   9. ELIXIER & KARTEN
--------------------------------------------------------------------- */
function updateElixir(dt, who){
  const rate = doubleElixir ? 1/1.4 : 1/2.8;
  who.elixirAcc += dt*rate;
  while(who.elixirAcc >= 1 && who.elixir < 10){ who.elixirAcc -= 1; who.elixir++; }
  if(who.elixir>=10) who.elixirAcc = 0;
}

function playCard(who, slotIndex, x, y){
  const key = who.hand[slotIndex];
  const def = CARDS[key];
  if(who.elixir < def.cost) return false;
  who.elixir -= def.cost;
  who.hand[slotIndex] = who.queue.shift();
  who.queue.push(key);
  if(def.spell){ castSpell(who, key, x, y); }
  else {
    for(const p of spreadPositions(x,y,def.count)) troops.push(makeTroop(who.side, key, p.x, p.y));
    spawnDeployPuff(x,y, who.side==='player' ? 'rgba(120,170,255,.9)' : 'rgba(255,140,120,.9)');
    Sound.deploy();
  }
  if(who.side==='player'){ renderHand(); updateElixirUI(); }
  return true;
}

function castSpell(who, key, x, y){
  const def = CARDS[key];
  Sound.hit();
  spawnExplosion(x,y);
  const targets = enemyEntitiesNear(x,y,def.radius,who.side);
  for(const en of targets) applyDamage(en, def.dmg, true);
}

/* ---------------------------------------------------------------------
   10. KI
--------------------------------------------------------------------- */
function aiDangerNear(tower, radius){
  return troops.some(o=>o.owner==='player' && !o.dead && dist(tower,o)<=radius);
}

function updateAI(dt){
  ai.thinkTimer -= dt;
  if(ai.thinkTimer > 0) return;
  ai.thinkTimer = doubleElixir ? (0.7+Math.random()*1.1) : (1.4+Math.random()*1.8);

  const playable = ai.hand.map((k,i)=>({k,i,c:CARDS[k].cost})).filter(c=>ai.elixir>=c.c);
  if(!playable.length) return;

  // 1) Notverteidigung: Gegner nah an einem Turm
  for(const tw of towers){
    if(tw.side!=='ai' || tw.destroyed) continue;
    if(aiDangerNear(tw, 175)){
      const defenders = playable.filter(c=>!CARDS[c.k].spell).sort((a,b)=>CARDS[b.k].dmg*(CARDS[b.k].count||1) - CARDS[a.k].dmg*(CARDS[a.k].count||1));
      if(defenders.length){
        const c = defenders[0];
        const px = clamp(tw.x + (Math.random()*70-35), 30, W-30);
        const py = clamp(tw.y + (tw.side==='ai'?55:-55) + (Math.random()*30-15), 30, H-30);
        playCard(ai, c.i, px, py);
        return;
      }
    }
  }

  // 2) Fireball auf Gruppen oder schwache Türme
  const fb = playable.find(c=>c.k==='fireball');
  if(fb){
    let bestSpot=null, bestScore=0;
    for(const o of troops){
      if(o.owner!=='player' || o.dead) continue;
      let score=0;
      for(const o2 of troops) if(o2.owner==='player' && !o2.dead && dist(o,o2)<=70) score += CARDS[o2.key].cost;
      if(score>bestScore){ bestScore=score; bestSpot={x:o.x,y:o.y}; }
    }
    const weakTower = towers.find(t=>t.side==='player' && !t.destroyed && t.hp < CARDS.fireball.dmg*0.62*1.05 && t.type==='princess');
    if(weakTower){ playCard(ai, fb.i, weakTower.x, weakTower.y); return; }
    if(bestSpot && bestScore>=6){ playCard(ai, fb.i, bestSpot.x, bestSpot.y); return; }
  }

  // 3) Offensive, wenn genug Elixier gebankt ist
  const bankThreshold = doubleElixir ? 5 : (6 + (1-ai.aggro)*3);
  if(ai.elixir >= bankThreshold){
    const attackers = playable.filter(c=>!CARDS[c.k].spell).sort((a,b)=>CARDS[b.k].cost-CARDS[a.k].cost);
    if(attackers.length){
      const c = attackers[Math.random()<ai.aggro?0:(attackers.length-1)];
      const lane = Math.random()<0.5?'left':'right';
      const bx = lane==='left'?BRIDGE_L_X:BRIDGE_R_X;
      const px = clamp(bx + (Math.random()*50-25), 30, W-30);
      const py = clamp(60 + Math.random()*140, 30, 290);
      playCard(ai, c.i, px, py);
    }
  }
}

/* ---------------------------------------------------------------------
   11. SPIEL-SCHLEIFE / PHASEN
--------------------------------------------------------------------- */
function totalHp(side){ return towers.filter(t=>t.side===side && !t.destroyed).reduce((s,t)=>s+t.hp,0); }

function endGame(winner){
  matchPhase = 'ended';
  const title = document.getElementById('resultTitle');
  const sub = document.getElementById('resultSub');
  if(winner==='draw'){ title.textContent='UNENTSCHIEDEN'; title.style.color='#c7d6e8'; sub.textContent='Beide Seiten waren gleich stark.'; }
  else if(winner==='player'){ title.textContent='SIEG!'; title.style.color='var(--gold-bright)'; sub.textContent='Du hast den Gegner bezwungen.'; Sound.win(); }
  else { title.textContent='NIEDERLAGE'; title.style.color='#ff8a7a'; sub.textContent='Der Gegner war diesmal stärker.'; Sound.lose(); }
  renderResultCrowns();
  document.getElementById('gameOverScreen').classList.remove('hidden');
}

function crownIconSvg(lit){
  return `<svg viewBox="0 0 24 24" fill="none"><path d="M3 8l3 3 3-6 3 6 3-6 3 6 3-3-2 11H5L3 8z" fill="${lit?'#f2cd76':'#3a4a5f'}" stroke="${lit?'#7a591c':'#1c2735'}" stroke-width="0.7"/></svg>`;
}

function updateCrownsUI(){
  const aiBox = document.getElementById('crownsAI');
  const pBox = document.getElementById('crownsPlayer');
  aiBox.innerHTML=''; pBox.innerHTML='';
  for(let i=0;i<2;i++){
    const d=document.createElement('div'); d.className='crownIcon'+(i<crowns.ai?' lit':''); d.innerHTML=crownIconSvg(i<crowns.ai); aiBox.appendChild(d);
  }
  for(let i=0;i<2;i++){
    const d=document.createElement('div'); d.className='crownIcon'+(i<crowns.player?' lit':''); d.innerHTML=crownIconSvg(i<crowns.player); pBox.appendChild(d);
  }
}
function renderResultCrowns(){
  const box = document.getElementById('resultCrowns');
  const mk = (label,n)=>`<div class="resultSide"><div class="cwrow">${crownIconSvg(true).repeat(0)}${[0,1].map(i=>crownIconSvg(i<n)).join('')}</div><div class="tag">${label}</div></div>`;
  box.innerHTML = mk('GEGNER', crowns.ai) + '<div id="resultVs">VS</div>' + mk('DU', crowns.player);
}

function formatTime(t){
  t = Math.max(0,Math.ceil(t));
  const m = Math.floor(t/60), s = t%60;
  return m+':'+String(s).padStart(2,'0');
}

function updatePhase(dt){
  if(matchPhase==='battle'){
    timeLeft -= dt;
    doubleElixir = timeLeft <= 60;
    document.getElementById('doubleTag').textContent = doubleElixir ? '2X ELIXIER' : '';
    const tb = document.getElementById('timerBox');
    tb.textContent = formatTime(timeLeft);
    tb.classList.toggle('warn', timeLeft<=60);
    if(timeLeft <= 0){
      if(crowns.player === crowns.ai){ matchPhase='overtime'; otLeft=60; doubleElixir=true; }
      else endGame(crowns.player>crowns.ai ? 'player':'ai');
    }
  } else if(matchPhase==='overtime'){
    otLeft -= dt;
    doubleElixir = true;
    document.getElementById('doubleTag').textContent = 'VERLÄNGERUNG';
    const tb = document.getElementById('timerBox');
    tb.textContent = formatTime(otLeft);
    tb.classList.add('warn');
    if(otLeft <= 0){
      const hpP = totalHp('player'), hpA = totalHp('ai');
      if(hpP===hpA) endGame('draw'); else endGame(hpP>hpA?'player':'ai');
    }
  }
}

/* ---------------------------------------------------------------------
   12. RENDERING
--------------------------------------------------------------------- */
function drawField(t){
  ctx.clearRect(0,0,W,H);
  ctx.save();
  if(shakeTime>0){
    const m = shakeMag*(shakeTime/0.35);
    ctx.translate((Math.random()*2-1)*m, (Math.random()*2-1)*m);
  }
  // Gras
  const g = ctx.createLinearGradient(0,0,0,H);
  g.addColorStop(0,'#3f6a35'); g.addColorStop(0.5,'#355a2c'); g.addColorStop(1,'#2c4d24');
  ctx.fillStyle = g; ctx.fillRect(0,0,W,H);
  // Rasenmuster
  ctx.globalAlpha = 0.06;
  for(let y=0;y<H;y+=18){ ctx.fillStyle = ((y/18)|0)%2? '#000':'#fff'; ctx.fillRect(0,y,W,9); }
  ctx.globalAlpha = 1;
  // Deploy-Zonen Markierungen (dezent)
  drawZoneHint();
  // Seitenlinien
  ctx.strokeStyle='rgba(255,255,255,.10)'; ctx.lineWidth=2;
  ctx.strokeRect(10,10,W-20,H-20);
  // Fluss
  const rg = ctx.createLinearGradient(0,RIVER_TOP,0,RIVER_BOTTOM);
  rg.addColorStop(0,'#3a92c9'); rg.addColorStop(0.5,'#2a75ac'); rg.addColorStop(1,'#1f5c8c');
  ctx.fillStyle = rg;
  ctx.fillRect(6,RIVER_TOP,W-12,RIVER_BOTTOM-RIVER_TOP);
  ctx.strokeStyle='rgba(255,255,255,.18)'; ctx.lineWidth=1.4;
  for(let i=0;i<5;i++){
    ctx.beginPath();
    const yy = RIVER_TOP+6+i*4;
    for(let x=10;x<W-10;x+=14){
      ctx.moveTo(x,yy+Math.sin((x*0.09)+t*2+i)*1.6);
      ctx.lineTo(x+7,yy+Math.sin((x*0.09+0.5)+t*2+i)*1.6);
    }
    ctx.stroke();
  }
  // Brücken
  drawBridge(BRIDGE_L_X);
  drawBridge(BRIDGE_R_X);
  ctx.restore();
}

function drawZoneHint(){
  if(!selectedCard) return;
  const def = CARDS[player.hand[selectedCard]];
  const zones = def.spell ? [{x1:14,x2:346,y1:26,y2:614}] : playerDeployZones();
  ctx.save();
  ctx.fillStyle = 'rgba(90,220,140,.16)';
  ctx.strokeStyle = 'rgba(140,255,180,.55)'; ctx.lineWidth=1.5; ctx.setLineDash([5,4]);
  for(const z of zones){
    ctx.fillRect(z.x1,z.y1,z.x2-z.x1,z.y2-z.y1);
    ctx.strokeRect(z.x1,z.y1,z.x2-z.x1,z.y2-z.y1);
  }
  ctx.restore();
}

function drawBridge(cx){
  ctx.save();
  ctx.fillStyle = '#8a6339';
  ctx.fillRect(cx-BRIDGE_HALF_W, RIVER_TOP-6, BRIDGE_HALF_W*2, (RIVER_BOTTOM-RIVER_TOP)+12);
  ctx.strokeStyle = 'rgba(0,0,0,.28)'; ctx.lineWidth=1.5;
  for(let x=cx-BRIDGE_HALF_W+4;x<cx+BRIDGE_HALF_W;x+=7){
    ctx.beginPath(); ctx.moveTo(x,RIVER_TOP-6); ctx.lineTo(x,RIVER_BOTTOM+6); ctx.stroke();
  }
  ctx.strokeStyle = '#5c4022'; ctx.lineWidth=2.5;
  ctx.strokeRect(cx-BRIDGE_HALF_W, RIVER_TOP-6, BRIDGE_HALF_W*2, (RIVER_BOTTOM-RIVER_TOP)+12);
  ctx.restore();
}

function drawShadow(x,y,r){
  ctx.save();
  ctx.fillStyle='rgba(0,0,0,.32)';
  ctx.beginPath(); ctx.ellipse(x,y+r*0.75,r*0.9,r*0.36,0,0,Math.PI*2); ctx.fill();
  ctx.restore();
}

function healthBar(x,y,w,h,ratio,color){
  ctx.save();
  ctx.fillStyle='rgba(10,10,10,.55)';
  roundRect(x-w/2,y,w,h,h/2); ctx.fill();
  const fw = Math.max(0,w*ratio);
  if(fw>0){
    ctx.fillStyle=color;
    roundRect(x-w/2,y,fw,h,h/2); ctx.fill();
  }
  ctx.strokeStyle='rgba(0,0,0,.5)'; ctx.lineWidth=1;
  roundRect(x-w/2,y,w,h,h/2); ctx.stroke();
  ctx.restore();
}
function roundRect(x,y,w,h,r){
  ctx.beginPath();
  ctx.moveTo(x+r,y); ctx.arcTo(x+w,y,x+w,y+h,r); ctx.arcTo(x+w,y+h,x,y+h,r);
  ctx.arcTo(x,y+h,x,y,r); ctx.arcTo(x,y,x+w,y,r); ctx.closePath();
}

function drawTower(tw){
  ctx.save();
  if(tw.shake>0){ ctx.translate((Math.random()*2-1)*3,(Math.random()*2-1)*3); }
  const isKing = tw.type==='king';
  const w = tw.hw*2, h = tw.hh*2;
  const x = tw.x - tw.hw, y = tw.y - tw.hh;
  if(tw.destroyed){
    ctx.globalAlpha = 0.55;
    ctx.fillStyle = '#3a3128';
    roundRect(x, y+h*0.4, w, h*0.6, 4); ctx.fill();
    ctx.globalAlpha = 1;
    drawShadow(tw.x, tw.y+tw.hh, tw.hw);
    ctx.restore(); return;
  }
  drawShadow(tw.x, tw.y+tw.hh*0.9, tw.hw*1.05);
  const sideColor = tw.side==='player' ? '#3f7fd6' : '#d6483f';
  const sideColorDark = tw.side==='player' ? '#1c3f6e' : '#7a231d';
  const stone = ctx.createLinearGradient(x,y,x,y+h);
  stone.addColorStop(0, tw.hitFlash>0 ? '#fff' : (isKing?'#c9c2ae':'#b8b0a0'));
  stone.addColorStop(1, isKing?'#8f8875':'#8a8272');
  ctx.fillStyle = stone;
  roundRect(x,y+h*0.16,w,h*0.84,5); ctx.fill();
  ctx.strokeStyle='rgba(0,0,0,.35)'; ctx.lineWidth=1.5;
  roundRect(x,y+h*0.16,w,h*0.84,5); ctx.stroke();
  // Zinnen
  ctx.fillStyle = isKing?'#a39c86':'#a29a89';
  const merlonN = isKing?6:4;
  const mw = w/merlonN;
  for(let i=0;i<merlonN;i++){
    if(i%2===0) ctx.fillRect(x+i*mw, y+h*0.16-6, mw-2, 8);
  }
  // Banner
  ctx.fillStyle = sideColor;
  ctx.fillRect(tw.x-3, y-2, 6, h*0.32);
  ctx.beginPath();
  ctx.moveTo(tw.x-3, y+h*0.30-2); ctx.lineTo(tw.x+3, y+h*0.30-2); ctx.lineTo(tw.x, y+h*0.30+6); ctx.closePath();
  ctx.fill();
  ctx.fillStyle = sideColorDark;
  ctx.beginPath(); ctx.arc(tw.x, y-2, 3, 0, Math.PI*2); ctx.fill();
  // Krone-Symbol bei König
  if(isKing){
    ctx.fillStyle='#f2cd76';
    ctx.save(); ctx.translate(tw.x, y+h*0.16-4); ctx.scale(0.55,0.55);
    ctx.beginPath();
    ctx.moveTo(-12,4); ctx.lineTo(-12,-4); ctx.lineTo(-6,2); ctx.lineTo(0,-8); ctx.lineTo(6,2); ctx.lineTo(12,-4); ctx.lineTo(12,4); ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  if(!tw.active && isKing){ ctx.globalAlpha=0.5; }
  healthBar(tw.x, y-14, w+6, 6, tw.hp/tw.maxHp, sideColor);
  ctx.globalAlpha=1;
  ctx.restore();
}

function drawTroopShape(t){
  const s = 1;
  ctx.save();
  ctx.translate(t.x, t.y + Math.sin(t.bob)*1.3);
  ctx.scale(t.facing<0?-1:1, 1);
  const flash = t.hitFlash>0;
  const base = flash ? '#ffffff' : t.color;
  const dark = flash ? '#ddd' : shade(t.color,-35);
  if(t.flying){ ctx.translate(0,-10); }
  // Körper
  const grd = ctx.createRadialGradient(-t.radius*0.3,-t.radius*0.3,1, 0,0,t.radius*1.3);
  grd.addColorStop(0, lighten(base,25)); grd.addColorStop(1, base);
  ctx.fillStyle = grd;
  ctx.beginPath(); ctx.arc(0,0,t.radius,0,Math.PI*2); ctx.fill();
  ctx.strokeStyle = dark; ctx.lineWidth=1.6; ctx.stroke();
  // Typ-spezifische Silhouette
  ctx.fillStyle = dark;
  switch(t.key){
    case 'knight':
      ctx.fillRect(-1.5,-t.radius*1.15,3,t.radius*0.7); // Schwert
      ctx.beginPath(); ctx.ellipse(-t.radius*0.55,2,4,6,0,0,Math.PI*2); ctx.fill(); // Schild
      break;
    case 'archers':
      ctx.beginPath(); ctx.arc(6,0,7,-1.0,1.0); ctx.stroke();
      break;
    case 'giant':
      ctx.fillRect(t.radius*0.4,-4,10,6);
      break;
    case 'minions':
      ctx.beginPath(); ctx.moveTo(-t.radius,-2); ctx.lineTo(-t.radius-7,2); ctx.lineTo(-t.radius,4); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(t.radius,-2); ctx.lineTo(t.radius+7,2); ctx.lineTo(t.radius,4); ctx.closePath(); ctx.fill();
      break;
    case 'musketeer':
      ctx.fillRect(2,-3,12,3.4);
      ctx.fillStyle=dark; ctx.beginPath(); ctx.arc(0,-t.radius*0.9,4,0,Math.PI*2); ctx.fill();
      break;
    case 'goblins':
      ctx.beginPath(); ctx.moveTo(0,-t.radius-4); ctx.lineTo(-3,-t.radius+2); ctx.lineTo(3,-t.radius+2); ctx.closePath(); ctx.fill();
      break;
    case 'dragon':
      ctx.beginPath(); ctx.moveTo(-t.radius,0); ctx.lineTo(-t.radius-9,-8); ctx.lineTo(-t.radius-3,2); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(t.radius,0); ctx.lineTo(t.radius+9,-8); ctx.lineTo(t.radius+3,2); ctx.closePath(); ctx.fill();
      break;
  }
  // Auge
  ctx.fillStyle='#1a1a1a';
  ctx.beginPath(); ctx.arc(t.radius*0.35, -2, 1.7, 0, Math.PI*2); ctx.fill();
  ctx.restore();
  if(t.flying){
    drawShadow(t.x, t.y+t.radius+9, t.radius*0.7);
  } else {
    drawShadow(t.x, t.y+t.radius*0.55, t.radius*0.8);
  }
  healthBar(t.x, t.y - t.radius - (t.flying?18:11), t.radius*2.4, 4, t.hp/t.maxHp, t.owner==='player'?'#4d8fe0':'#e05a4d');
}

function shade(hex, amt){
  const c = parseInt(hex.slice(1),16);
  let r=(c>>16)+amt, g=((c>>8)&255)+amt, b=(c&255)+amt;
  r=clamp(r,0,255); g=clamp(g,0,255); b=clamp(b,0,255);
  return '#'+((1<<24)+(r<<16)+(g<<8)+b).toString(16).slice(1);
}
function lighten(hex,amt){ return shade(hex,amt); }

function drawProjectile(p){
  ctx.save();
  ctx.fillStyle = p.color;
  ctx.shadowColor = p.color; ctx.shadowBlur = 6;
  ctx.beginPath(); ctx.arc(p.x,p.y,p.isTowerShot?3.4:3,0,Math.PI*2); ctx.fill();
  ctx.restore();
}

function drawParticle(p){
  const lifeRatio = 1 - p.life/p.maxLife;
  ctx.save();
  if(p.ring){
    ctx.strokeStyle = p.color; ctx.globalAlpha = lifeRatio*0.7; ctx.lineWidth=3;
    ctx.beginPath(); ctx.arc(p.x,p.y, p.size*(1-lifeRatio)+4, 0, Math.PI*2); ctx.stroke();
  } else {
    ctx.globalAlpha = p.fade ? lifeRatio : Math.min(1,lifeRatio*1.6);
    ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x,p.y,p.size*lifeRatio+1,0,Math.PI*2); ctx.fill();
  }
  ctx.restore();
}

function render(t){
  drawField(t);
  const drawables = [
    ...towers.filter(tw=>!tw.destroyed),
    ...troops,
  ].sort((a,b)=>a.y-b.y);
  for(const d of drawables){
    if(d.hp!==undefined && d.maxHp!==undefined && d.type){ drawTower(d); }
    else drawTroopShape(d);
  }
  for(const tw of towers) if(tw.destroyed) drawTower(tw);
  for(const p of projectiles) drawProjectile(p);
  for(const p of particles) drawParticle(p);
}

/* ---------------------------------------------------------------------
   13. UI: HAND, ELIXIER, TOAST
--------------------------------------------------------------------- */
function renderHand(){
  const row = document.getElementById('cardsRow');
  row.innerHTML='';
  player.hand.forEach((key,i)=>{
    const def = CARDS[key];
    const el = document.createElement('div');
    el.className = 'card ' + (player.elixir>=def.cost?'affordable':'unaffordable') + (selectedCard===i?' selected':'');
    el.innerHTML = `<span class="ico">${def.icon}</span><span class="nm">${def.name}</span><span class="cost">${def.cost}</span>`;
    el.addEventListener('pointerdown', (e)=>{ e.preventDefault(); onCardTap(i); });
    row.appendChild(el);
  });
  const nextDef = CARDS[player.queue[0]];
  document.getElementById('nextCardIcon').textContent = nextDef.icon;
}

function updateElixirUI(){
  const pct = clamp(player.elixir/10*100,0,100);
  document.getElementById('elixirBarFill').style.width = pct+'%';
  document.getElementById('elixirNum').textContent = Math.floor(player.elixir);
  const seg = document.getElementById('elixirSegments');
  if(!seg.childElementCount){ for(let i=0;i<10;i++) seg.appendChild(document.createElement('div')); }
}

function showToast(msg){
  const el = document.getElementById('toast');
  el.textContent = msg; el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(()=>el.classList.remove('show'), 1200);
}

function onCardTap(i){
  Sound.unlock();
  if(matchPhase!=='battle' && matchPhase!=='overtime') return;
  const def = CARDS[player.hand[i]];
  if(player.elixir < def.cost){ Sound.invalid(); showToast('Nicht genug Elixier'); return; }
  selectedCard = (selectedCard===i) ? null : i;
  renderHand();
}

function onFieldTap(clientX, clientY){
  if(selectedCard===null) return;
  if(matchPhase!=='battle' && matchPhase!=='overtime') return;
  const rect = canvas.getBoundingClientRect();
  const x = (clientX-rect.left) / rect.width * W;
  const y = (clientY-rect.top) / rect.height * H;
  const def = CARDS[player.hand[selectedCard]];
  const valid = def.spell ? (x>16&&x<W-16&&y>16&&y<H-16) : inZone(x,y,playerDeployZones());
  if(!valid){ Sound.invalid(); showToast('Ungültige Zone'); return; }
  playCard(player, selectedCard, x, y);
  selectedCard = null;
  renderHand();
}

canvas.addEventListener('pointerdown', (e)=>{ onFieldTap(e.clientX, e.clientY); });

/* ---------------------------------------------------------------------
   14. HAUPT-SCHLEIFE
--------------------------------------------------------------------- */
function tick(ts){
  requestAnimationFrame(tick);
  if(!lastTs) lastTs = ts;
  let dt = (ts - lastTs)/1000;
  lastTs = ts;
  dt = Math.min(dt, 0.05);
  if(shakeTime>0) shakeTime -= dt;

  if(matchPhase==='battle' || matchPhase==='overtime'){
    updatePhase(dt);
    updateElixir(dt, player); updateElixir(dt, ai);
    updateElixirUI();
    if(player.elixir!==player._lastShown){ renderHand(); player._lastShown = player.elixir; }
    updateAI(dt);
    updateTroops(dt);
    updateTowers(dt);
    updateProjectiles(dt);
  }
  updateParticles(dt);
  render(ts/1000);
}

/* ---------------------------------------------------------------------
   15. SCREENS / EVENTS
--------------------------------------------------------------------- */
function showScreen(id){ document.getElementById(id).classList.remove('hidden'); }
function hideScreen(id){ document.getElementById(id).classList.add('hidden'); }

document.getElementById('startBtn').addEventListener('click', ()=>{
  Sound.unlock();
  hideScreen('startScreen');
  newMatch();
});
document.getElementById('howtoBtn').addEventListener('click', ()=>{
  // Einheitliche Anleitung der peppigminze-Leiste; ohne Kit bleibt der alte Regel-Screen
  if(window.pmKit){ window.pmKit.openInfo(); return; }
  hideScreen('startScreen'); showScreen('howtoScreen');
});
document.getElementById('backBtn').addEventListener('click', ()=>{ hideScreen('howtoScreen'); showScreen('startScreen'); });
document.getElementById('restartBtn').addEventListener('click', ()=>{
  hideScreen('gameOverScreen');
  newMatch();
});
document.getElementById('muteBtn').addEventListener('click', (e)=>{
  const m = Sound.toggle();
  e.target.textContent = m ? '\uD83D\uDD07' : '\uD83D\uDD0A';
});

resizeCanvas();
requestAnimationFrame(tick);

if('serviceWorker' in navigator){
  window.addEventListener('load', ()=>{
    navigator.serviceWorker.register('sw.js').catch(()=>{});
  });
}
