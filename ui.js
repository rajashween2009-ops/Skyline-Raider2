"use strict";
const $=id=>document.getElementById(id),ov=$('ov'),ctx=ov.getContext('2d');
const n=v=>Math.floor(v).toLocaleString('en-US');

/* ---------- sound: your WAV files ---------- */
const SND=(()=>{
  let ac=null,music=null,mg=null;const buf={},last={};
  const files={laser:'sfx_laser_shot',tick:'sfx_enemy_hit',boom:'sfx_enemy_explode',charge:'sfx_enemy_charge',hurt:'sfx_player_hit',hit:'sfx_enemy_hit',win:'sfx_level_clear',boost:'sfx_boost',bgm:'bgm_skyline_pulse'};
  function init(){
    if(ac){ac.resume();return}
    try{ac=new(window.AudioContext||window.webkitAudioContext)()}catch(e){return}
    for(const[k,f]of Object.entries(files))fetch(f+'.wav').then(r=>r.arrayBuffer()).then(a=>ac.decodeAudioData(a)).then(b=>{buf[k]=b;if(k==='bgm')startMusic()}).catch(()=>{});
  }
  function startMusic(){music=ac.createBufferSource();music.buffer=buf.bgm;music.loop=true;mg=ac.createGain();mg.gain.value=P.music?.35:0;music.connect(mg);mg.connect(ac.destination);music.start()}
  function play(k,v=1,rate=1){
    if(!ac||!P.sfx||!buf[k])return;const now=ac.currentTime;if(now-(last[k]||0)<.06)return;last[k]=now;
    const s=ac.createBufferSource(),g=ac.createGain();s.buffer=buf[k];s.playbackRate.value=rate;g.gain.value=v*.6;s.connect(g);g.connect(ac.destination);s.start();
  }
  return{init,play,apply(){if(mg)mg.gain.value=P.music?.35:0},pause(){ac?.suspend()},resume(){ac?.resume()}};
})();

/* ---------- screens ---------- */
let screen='home',tab='drones',world=0,branch=0,badgeCat='stars',game=null,paused=false,result=null,menuDist=0,toastT=0,rushSec=0,recorded=false;
const sc=$('screen'),hud=$('hud');
const btn=(a,label,cls='',off=false)=>`<button class="b ${cls}" data-a="${a}"${off?' disabled':''}>${label}</button>`;
const PATHS={play:'M8 5l11 7-11 7z',cal:'M4 6h16v14H4zM4 10h16M8 3v4M16 3v4',boss:'M12 3l8 5v8l-8 5-8-5V8zM12 9v6M9 12h6',inf:'M7 8a4 4 0 100 8c3 0 7-8 10-8a4 4 0 110 8c-3 0-7-8-10-8z',
  learn:'M2 9l10-5 10 5-10 5zM6 11v5c4 3 8 3 12 0v-5',store:'M5 8h14l-1 12H6zM9 8a3 3 0 016 0',set:'M4 7h10M18 7h2M4 17h2M10 17h10M16 4v6M8 14v6',back:'M15 5l-7 7 7 7'};
const ic=k=>`<svg class="ic${k==='play'?' solidic':''}" viewBox="0 0 24 24" aria-hidden="true"><path d="${PATHS[k]}"/></svg>`;
const chips=()=>{const p=pilot();return`<div class="chips"><span>LV <b>${p.level}</b></span><span>SP <b>${p.sp}</b></span><span>★ <b>${totalStars()}</b>/150</span><span class="gold">● <b>${n(P.coins)}</b></span></div>`};
const head=title=>`<div class="head">${btn('go:home',ic('back'),'sq')}<h2>${title}</h2>${chips()}</div>`;
const shopItem=(prev,title,sub,action,extra='')=>`<div class="item ${extra}">${prev.startsWith('skin:')?`<button class="look" data-a="look:${prev.slice(5)}" aria-label="View in 360 degrees"><canvas class="prev" width="400" height="240" data-prev="${prev}"></canvas><span>360°</span></button>`:`<canvas class="prev" width="400" height="240" data-prev="${prev}" role="img" aria-label="Preview"></canvas>`}<b>${title}</b><small>${sub}</small>${action}</div>`;
const skinButton=k=>{const own=P.skins.includes(k.id),on=P.skin===k.id;return btn('skin:'+k.id,on?'Equipped':own?'Equip':'● '+n(k.cost),on?'tl':'yl',!own&&P.coins<k.cost)};
const BARS=['Handling','Armour','Firepower','Boost'];
const card=(title,sub,action,extra='')=>`<div class="card ${extra}"><div><b>${title}</b><small>${sub}</small></div>${action}</div>`;
const tile=(a,icon,label,sub)=>btn(a,`${ic(icon)}<span><b>${label}</b><small>${sub}</small></span>`,'tile');

const VIEWS={
  home:()=>{const next=LEVELS.filter(l=>levelOpen(l)&&!P.stars[l.number])[0];return`<div class="home"><header><div class="brand"><img src="logo.jpg" alt=""><h1>SKYLINE RAIDER <i>3D</i></h1></div>${chips()}</header>
    <div class="sides"><nav class="lf">${tile('daily','cal','Daily',P.dailyDate===todayKey()?'Done today':'New challenge')}${tile('rush','boss','Boss rush',P.rushBest?`Best stage ${P.rushBest}/5`:'5 bosses')}${tile('go:endless','inf','Endless',P.endSec?`Best ${P.endSec}s`:'Survive')}${tile('tutorial','learn','Tutorial','Learn to fly')}</nav>
    <nav class="rt">${tile('go:store','store','Store','Drones and gear')}${tile('go:settings','set','Settings','Sound, graphics')}
      ${btn('play',`<span><b>Play</b><small>${!P.tutorial?'Start with training':next?`Next: ${next.wl} · ${next.title}`:'All missions cleared'}</small></span>${ic('play')}`,'play')}</nav></div></div>`},
  hangar:()=>{const i=SKINS.findIndex(k=>k.id===look.id),k=SKINS[i],t=TRAITS[k.id],step=d=>'look:'+SKINS[(i+d+SKINS.length)%SKINS.length].id;
    return`<div class="hangar"><aside><div class="head">${btn('go:store',ic('back'),'sq')}<h2>${k.name} <i>${k.tier}</i></h2></div><p>${k.tag} · ${k.arms} rotors</p>
      <p><b>${t.weapon.split(':')[0]}</b>${t.weapon.includes(':')?': '+t.weapon.split(':')[1].trim():''}</p><p>${t.power}</p>
      ${BARS.map((b,j)=>`<div class="spec"><span>${b}</span>${'<i class="on"></i>'.repeat(t.bars[j])}${'<i></i>'.repeat(5-t.bars[j])}</div>`).join('')}
      <p class="dim">+${k.hp} HP · +${k.dmg} DMG</p></aside>
      <div id="spin" aria-label="Drag to turn the drone"><small>Drag to see every side</small></div>
      <footer>${btn(step(-1),ic('back'),'sq')}${skinButton(k)}${btn(step(1),ic('back'),'sq next')}</footer></div>`},
  levels:()=>{const w=WORLDS[world];return head('Missions')+`<div class="tabs">${WORLDS.map(x=>btn('world:'+x.i,(worldOpen(x.i)?'':'🔒 ')+x.short,x.i===world?'on':'')).join('')}${btn('ace','Ace '+(P.ace?'on':'off'),P.ace?'ace on':'ace')}</div>
    <div class="banner" style="background-image:url(w${world}.jpg)"><b>${w.chapter}</b>${worldOpen(world)?'':`<small>Earn ${w.stars} stars to unlock</small>`}</div>
    <div class="grid">${LEVELS.filter(l=>l.world===world).map(l=>{const open=levelOpen(l),s=P.stars[l.number]||0;return`<button class="lv" data-a="brief:${l.number}"${open?'':' disabled'}><b>${l.wl}</b><span>${l.title}</span><em>${open?'★'.repeat(s)+'☆'.repeat(3-s):'🔒'} ${P.ranks[l.number]||''}</em></button>`}).join('')}</div>`},
  brief:()=>{const c=pending,w=WORLDS[c.world];return`<div class="panel"><small>${c.daily?'Daily challenge':c.tutorial?'Training':c.endless?'Endless':c.rush?'Boss rush':w.chapter}</small><h2>${c.title}</h2><p>${briefing(c)}</p>${c.tutorial?'':`<p class="dim">Target score ${n(c.target)}${c.ace?' · ACE mode':''}</p>`}
    <p class="dim">Drag anywhere to fly. Guns fire by themselves when an enemy is in your sights.</p>${btn('launch','TAKE OFF','or big')}${btn('go:'+(c.wl&&!c.rush?'levels':'home'),'Back','cr big')}</div>`},
  endless:()=>head('Endless mode')+WORLDS.map(w=>card(w.name,worldOpen(w.i)?`Best ${n(P.endBest[w.i]||0)}`:`Needs ${w.stars} stars`,btn('endless:'+w.i,'Fly','or',!worldOpen(w.i)))).join(''),
  settings:()=>head('Settings')+card('Sound effects','',btn('toggle:sfx',P.sfx?'ON':'OFF',P.sfx?'tl':'cr'))+card('Music','',btn('toggle:music',P.music?'ON':'OFF',P.music?'tl':'cr'))+card('Vibration','',btn('toggle:vib',P.vib?'ON':'OFF',P.vib?'tl':'cr'))+
    card('Graphics',P.hq?'Sharper picture and soft shadows':'Fastest, best for phones',btn('toggle:hq',P.hq?'HIGH':'SMOOTH',P.hq?'cr':'tl'))+card('Steering sensitivity',`<input id="sens" type="range" min="0.7" max="2.2" step="0.05" value="${P.sens}">`,'')+card('Progress','Saved only in this browser. It does not carry over from the Android app.',btn('reset','Reset','rd')),
  store:()=>{
    let body='';
    if(tab==='drones')body='<div class="shop">'+SKINS.map(k=>{const own=P.skins.includes(k.id);return shopItem('skin:'+k.id,`${k.name} <i>${k.tier}</i>`,`${k.tag} · ${k.arms} rotors<br>${TRAITS[k.id].weapon.split(':')[0]}`,skinButton(k),P.skin===k.id?'sel':'')}).join('')+'</div>';
    if(tab==='upgrades')body=UPGRADES.map(([id,name,d])=>{const l=P.up[id],c=UP_COSTS[l-1];return card(name,`${d}<br>${'▮'.repeat(l)}${'▯'.repeat(5-l)}`,btn('up:'+id,l>=5?'MAXED':'● '+n(c),'yl',l>=5||P.coins<c))}).join('');
    if(tab==='scenery')body='<div class="shop">'+WORLDS.map(w=>{const own=P.owned.includes(w.i)||worldOpen(w.i);return shopItem('scene:'+w.i,w.name,'Menu backdrop',btn('scene:'+w.i,P.scenery===w.i?'Selected':own?'Select':'● '+n(w.cost),P.scenery===w.i?'tl':'yl',!own&&P.coins<w.cost))}).join('')+'</div>';
    if(tab==='skills'){const have=SKILLS.filter(s=>s.b===branch&&P.skills.includes(s.id)).length,sp=pilot().sp;
      body=`<div class="tabs">${BRANCHES.map((b,i)=>btn('branch:'+i,b,i===branch?'on':'')).join('')}</div><p class="note">${have}/70 unlocked · ${sp} skill points (1 per pilot level)</p>`+
        SKILLS.filter(s=>s.b===branch&&s.t>=have-1&&s.t<=have+6).map(s=>{const own=P.skills.includes(s.id);return card(`T${s.t} ${s.name}`,s.text,btn('skill:'+s.id,own?'✓':s.cost?'● '+n(s.cost):'1 SP',own?'tl':'yl',own||s.t!==have+1||sp<1||P.coins<s.cost))}).join('')}
    if(tab==='gear')body=SLOTS.map((sl,i)=>`<h3>${sl}</h3>`+GEAR.filter(g=>g.slot===i).map(g=>{const own=P.gear.includes(g.id),on=P.load[i]===g.id;return card(`${g.name} <i>${RARITY[g.rar][0]}</i>`,g.line,btn('gear:'+g.id,on?'Equipped':own?'Equip':'Find in missions',on?'tl':'yl',!own),on?'sel':'')}).join('')).join('');
    if(tab==='badges'){const cats=[['stars','Stars'],['combo','Combos'],['boss','Bosses'],['endless','Endless'],['skills','Skills'],['eng','Upgrades']],eng=['drones','maxup','upsum','mastery'];
      const list=BADGES.filter(b=>badgeCat==='eng'?eng.includes(b.cat):b.cat===badgeCat),open=list.filter(b=>!P.claimed.includes(b.id)).sort((a,b)=>(badgeValue(b)>=b.target)-(badgeValue(a)>=a.target)||a.target-b.target);
      body=`<div class="tabs">${cats.map(([k,v])=>btn('badgecat:'+k,v,k===badgeCat?'on':'')).join('')}</div><p class="note">${P.claimed.length}/300 claimed</p>`+open.slice(0,8).map(b=>{const v=Math.min(badgeValue(b),b.target);return card(b.title,`${b.desc}<br>${n(v)}/${n(b.target)} · ● ${n(b.coins)} · ${n(b.xp)} XP`,btn('claim:'+b.id,'Claim','yl',v<b.target))}).join('')}
    return head('Store')+`<div class="tabs">${['drones','scenery','upgrades','skills','gear','badges'].map(t=>btn('tab:'+t,t,t===tab?'on':'')).join('')}</div>${body}`},
  pause:()=>`<div class="panel"><h2>Paused</h2>${btn('resume','RESUME','or big')}${btn('retry','Restart','yl big')}${btn('toggle:sfx','Sound '+(P.sfx?'on':'off'),'cr big')}${btn('quit','Main menu','cr big')}</div>`,
  result:()=>{const r=result;return`<div class="panel"><h2>${r.title}</h2>${r.stars?`<div class="stars">${'★'.repeat(r.stars)}${'☆'.repeat(3-r.stars)}</div>`:''}${r.rank?`<div class="rank">Rank ${r.rank}</div>`:''}<p>${r.lines.join('<br>')}</p>
    ${r.next?btn('brief:'+r.next,'NEXT MISSION','or big'):''}${btn('retry','Retry','yl big')}${btn('go:store','Store','tl big')}${btn('quit','Main menu','cr big')}</div>`}
};
let pending=null;
const look={id:'vanguard',yaw:.7,pitch:.4,held:false};
function show(name){
  const keep=screen===name?sc.scrollTop:0;if(screen!==name)delete sc.dataset.sure;screen=name;
  sc.innerHTML=name==='game'?'':VIEWS[name]();sc.style.display=name==='game'?'none':'flex';sc.scrollTop=keep;
  sc.classList.toggle('solid',['levels','store','endless','settings'].includes(name));
  hud.style.display=name==='game'||name==='pause'?'block':'none';
}

/* ---------- runs and rewards ---------- */
function start(cfg,carry){
  game=newGame(cfg);recorded=false;paused=false;world=cfg.world;
  if(carry){game.p.hp=clamp(carry.hp,1,game.p.max);game.score=carry.score;game.coins=carry.coins;game.xp=carry.xp;game.crits=carry.crits}else rushSec=0;
  SND.init();SND.resume();show('game');
}
function record(){
  const g=game,c=g.cfg;recorded=true;
  const milestones=()=>{P.combo=Math.max(P.combo,g.bestCombo);P.bosses+=g.bosses};
  if(g.phase==='win'&&c.rush&&c.rush<5){milestones();P.rushBest=Math.max(P.rushBest,c.rush);save();rushSec+=g.t;
    const carry={hp:Math.min(g.p.max,g.p.hp+Math.floor(g.p.max*.25)),score:g.score,coins:g.coins,xp:g.xp,crits:g.crits};start(rushLevel(c.rush+1,c.ace),carry);return}
  const lv0=pilot().level,lines=[`Score ${n(g.score)}`];let coins=g.coins,xp=0,stars=0,rank='',next=0;
  if(c.tutorial){if(g.phase==='win'){P.tutorial=true;coins=50;xp=100}}
  else if(g.phase==='win'){
    milestones();stars=c.rush?0:g.stars;rank=g.rank;
    const drop_=GEAR.find(x=>x.id===g.gear)||pickGear(c.world,c.hasBoss,(g.score%97)/97);
    if(P.gear.includes(drop_.id)){coins+=RARITY[drop_.rar][1];lines.push(`Duplicate ${drop_.name} salvaged`)}else{P.gear.push(drop_.id);lines.push(`New gear: ${drop_.name}`)}
    const brief=c.daily?200:90+c.number*18+(c.hasBoss?180:0);
    /* the Android build applies the XP multiplier twice to kill XP; here it is applied once */
    xp=Math.floor(g.xp+brief*g.st.xp);
    if(c.rush){coins+=c.ace?1000:500;xp+=c.ace?800:400;P.rushBest=5}
    else if(c.daily){
      if(P.dailyDate!==todayKey()){const y=new Date();y.setDate(y.getDate()-1);P.streak=P.dailyDate===todayKey(y)?(P.streak>=7?1:P.streak+1):1;P.dailyDate=todayKey();coins+=DAILY_COINS[P.streak-1];xp+=DAILY_XP[P.streak-1];lines.push(`Daily streak day ${P.streak}`)}
    }else{
      const prev=P.stars[c.number]||0;let bonus=Math.max(0,g.stars-prev)*50+25;if(c.ace){bonus*=2;xp+=brief}
      coins+=bonus;P.stars[c.number]=Math.max(prev,g.stars);
      if(g.score>(P.best[c.number]||0)){P.best[c.number]=g.score;lines.push('New best score!')}
      const ord='CBAS';if(!P.ranks[c.number]||ord.indexOf(rank)>ord.indexOf(P.ranks[c.number]))P.ranks[c.number]=rank;
      const w=WORLDS[c.world],nx=Math.min(c.number+1,w.first+9);P.unlocked[c.world]=Math.max(P.unlocked[c.world]||w.first,nx);if(c.wl<10)next=nx;
    }
  }else{
    if(c.endless){milestones();xp=g.xp;if(g.score>(P.endBest[c.world]||0)){P.endBest[c.world]=g.score;lines.push('New endless record!')}P.endSec=Math.max(P.endSec,Math.floor(g.t));lines.push(`Survived ${Math.floor(g.t)}s · wave ${endlessWave()}`)}
    else if(c.rush){milestones();xp=g.xp;lines.push(`Reached stage ${c.rush}/5`)}
  }
  P.coins+=coins;addXp(xp);save();
  lines.push(`+${n(coins)} coins · +${n(xp)} XP`);if(pilot().level>lv0)lines.push(`Level up! Pilot level ${pilot().level}`);
  result={title:g.phase==='win'?(c.tutorial?'Training complete':c.rush?'Boss rush cleared!':'Mission complete'):'Drone down',stars,rank,lines,next};show('result');
}

/* ---------- menu actions ---------- */
function act(a){
  const[k,v]=a.split(':');
  if(k==='go'){if(v==='levels')world=world||0;show(v)}
  else if(k==='play'){if(!P.tutorial){pending=tutorialLevel();show('brief')}else show('levels')}
  else if(k==='world'){world=+v;show('levels')}
  else if(k==='brief'){const c=LEVELS[v-1];pending={...c,ace:P.ace};world=c.world;game=null;show('brief')}
  else if(k==='daily'){pending=dailyLevel();game=null;show('brief')}
  else if(k==='rush'){pending=rushLevel(1,P.ace);game=null;show('brief')}
  else if(k==='tutorial'){pending=tutorialLevel();game=null;show('brief')}
  else if(k==='endless'){pending={...endlessLevel(+v),ace:P.ace};show('brief')}
  else if(k==='launch')start(pending);
  else if(k==='look'){look.id=v;show('hangar')}
  else if(k==='resume'){paused=false;SND.resume();show('game')}
  else if(k==='retry'){const c=game.cfg;start(c.rush?rushLevel(1,c.ace):c)}
  else if(k==='quit'){game=null;paused=false;SND.resume();show('home')}
  else{
    if(k==='tab')tab=v;else if(k==='branch')branch=+v;else if(k==='badgecat')badgeCat=v;
    else if(k==='ace')P.ace=!P.ace;
    else if(k==='toggle'){P[v]=!P[v];SND.apply()}
    else if(k==='reset'){if(sc.dataset.sure){P=JSON.parse(JSON.stringify(DEF));delete sc.dataset.sure}else{sc.dataset.sure=1;const b=sc.querySelector('[data-a=reset]');b.textContent='Tap again';return}}
    else if(k==='skin'){const s=SKINS.find(x=>x.id===v);if(!P.skins.includes(v)){if(P.coins<s.cost)return;P.coins-=s.cost;P.skins.push(v)}P.skin=v}
    else if(k==='up'){const l=P.up[v],c=UP_COSTS[l-1];if(l<5&&P.coins>=c){P.coins-=c;P.up[v]=l+1}}
    else if(k==='scene'){const w=WORLDS[v];if(!P.owned.includes(w.i)&&!worldOpen(w.i)){if(P.coins<w.cost)return;P.coins-=w.cost}if(!P.owned.includes(w.i))P.owned.push(w.i);P.scenery=w.i}
    else if(k==='skill'){const s=SKILLS.find(x=>x.id===v);if(pilot().sp<1||P.coins<s.cost)return;P.coins-=s.cost;P.skills.push(v)}
    else if(k==='gear'){const g=GEAR.find(x=>x.id===v);if(P.gear.includes(v))P.load[g.slot]=v}
    else if(k==='claim'){const b=BADGES.find(x=>x.id===v);if(!P.claimed.includes(v)&&badgeValue(b)>=b.target){P.claimed.push(v);P.coins+=b.coins;addXp(b.xp)}}
    save();show(screen);
  }
}
sc.addEventListener('click',e=>{const b=e.target.closest('[data-a]');if(b&&!b.disabled){SND.init();act(b.dataset.a)}});
sc.addEventListener('input',e=>{if(e.target.id==='sens'){P.sens=+e.target.value;save()}});

/* ---------- flight input: drag to steer, like the Android build ---------- */
const over=$('ov');let finger=null,fx=0,fy=0;
over.addEventListener('pointerdown',e=>{if(screen!=='game'||!game||finger!==null)return;finger=e.pointerId;fx=e.clientX;fy=e.clientY;try{over.setPointerCapture(finger)}catch(_){}});
over.addEventListener('pointermove',e=>{if(e.pointerId!==finger||screen!=='game'||!game)return;let dx=e.clientX-fx,dy=e.clientY-fy;if(APP.rot)[dx,dy]=[dy,-dx];const k=P.sens/(APP.h*(1.12-game.p.blend*.24));drag(dx*k,-dy*k);fx=e.clientX;fy=e.clientY});
addEventListener('resize',()=>{if(window.R&&R.resize)R.resize()});
for(const t of['pointerup','pointercancel','lostpointercapture'])over.addEventListener(t,e=>{if(e.pointerId===finger)finger=null});
for(const[id,f]of[['boost',boost],['roll',barrel],['emp',emp]])$(id).addEventListener('pointerdown',e=>{e.preventDefault();if(game&&!paused)f()});
function pause(){if(screen==='game'&&game&&game.phase==='play'){paused=true;SND.pause();show('pause')}}
$('pause').onclick=pause;
const keys={};
addEventListener('keydown',e=>{keys[e.code]=true;if(screen!=='game')return;if(e.code==='Space'){e.preventDefault();boost()}if(e.code==='KeyR')barrel();if(e.code==='KeyE')emp();if(e.code==='Escape')pause()});
addEventListener('keyup',e=>keys[e.code]=false);addEventListener('blur',()=>{for(const k in keys)keys[k]=false});
document.addEventListener('visibilitychange',()=>{if(document.hidden)pause()});
addEventListener('contextmenu',e=>e.preventDefault());

/* ---------- HUD and 2D overlay ---------- */
const hudSeen={};
const put=(key,v,fn)=>{if(hudSeen[key]!==v){hudSeen[key]=v;fn(v)}};
const txt=(id,v)=>put('t'+id,v,x=>$(id).textContent=x);
const width=(id,f)=>put('w'+id,Math.round(f*200)/2,x=>$(id).style.width=x+'%');
const fill=(id,f)=>put('f'+id,Math.round(f*50)/50,x=>$(id).style.setProperty('--f',x));
function drawHud(){
  const g=game,p=g.p,c=g.cfg,boss=activeBoss();
  width('hpf',p.hp/p.max);txt('hpt',`${p.hp}/${p.max}`);
  txt('score',n(g.score));txt('mult',comboMult()>1?'x'+comboMult():'');txt('coin','● '+n(g.coins));
  width('prog',c.endless?0:c.hasBoss?(boss?1-boss.hp/boss.max:g.bossDown?1:Math.min(g.t/(c.duration*.48),1)*.5):Math.min(g.t/c.duration,1));
  txt('lvl',c.endless?'Wave '+endlessWave():c.title);
  put('boss',boss?'block':'none',v=>$('boss').style.display=v);if(boss){txt('bossn',c.bossName||'SECTOR GUARDIAN');width('bossf',Math.max(0,boss.hp/boss.max))}
  fill('boost',p.boostA>0?p.boostA/g.st.boostDur:p.boostC>0?1-p.boostC/g.st.boostCd:1);fill('roll',p.rollC>0?1-p.rollC/g.st.tr.roll:1);fill('emp',p.charge);
  put('ready',p.charge>=1,v=>$('emp').classList.toggle('ready',v));
  txt('buffs',[p.shield>0&&`Shield ${Math.ceil(p.shield)}`,p.rapid>0&&`Rapid ${Math.ceil(p.rapid)}`,p.magnet>0&&`Magnet ${Math.ceil(p.magnet)}`].filter(Boolean).join(' · '));
  txt('tut',g.tut===1?'Drag your finger to fly':g.tut===2?'Line up with the drone. Your guns fire on lock.':g.tut===3?'Tap BOOST':APP.rot&&g.t<5?'Hold your phone sideways':'');
}
function overlay(){
  const d=Math.min(devicePixelRatio||1,1.25),w=APP.w,h=APP.h;
  if(ov.width!==Math.round(w*d)||ov.height!==Math.round(h*d)){ov.width=Math.round(w*d);ov.height=Math.round(h*d)}
  ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,w,h);if(!game||screen!=='game')return;
  const g=game,p=g.p;ctx.textAlign='center';ctx.lineWidth=2.5;
  for(const e of g.enemies){const s=R.project(e.x,e.y+e.r*.85,e.z);if(s.w<=0)continue;
    if(e.kind!=='boss'&&e.hp<e.max){ctx.fillStyle='#0009';ctx.fillRect(s.x-18,s.y-8,36,4);ctx.fillStyle='#ff5a43';ctx.fillRect(s.x-18,s.y-8,36*Math.max(0,e.hp)/e.max,4)}
    if(e===p.lock){const q=R.project(e.x,e.y,e.z),r=16+e.r*4;ctx.strokeStyle='#ff8f3f';ctx.beginPath();ctx.arc(q.x,q.y,r,0,6.29);for(let i=0;i<4;i++){const a=i*1.571;ctx.moveTo(q.x+Math.cos(a)*(r-5),q.y+Math.sin(a)*(r-5));ctx.lineTo(q.x+Math.cos(a)*(r+7),q.y+Math.sin(a)*(r+7))}ctx.stroke()}}
  /* aim marker */
  const aim=R.project(p.camX+((p.x-p.camX)/28+p.aimX*.42)*34,p.camY+((p.y-p.camY)/28+p.aimY*.25)*34,34);
  if(!p.lock&&g.phase==='play'&&aim.w>0){ctx.strokeStyle='#39d9e8cc';ctx.beginPath();ctx.arc(aim.x,aim.y,11,0,6.29);ctx.stroke()}
  ctx.font='700 17px Fredoka,system-ui';ctx.lineWidth=4;ctx.strokeStyle='#2a140a';
  const text=(t,x,y,col)=>{ctx.strokeText(t,x,y);ctx.fillStyle=col;ctx.fillText(t,x,y)};
  for(const q of g.pops){const s=R.project(q.x,q.y,q.z);ctx.globalAlpha=Math.min(1,q.life*2);if(s.w>0)text(q.text,s.x,s.y,q.text[0]==='+'?'#ffe066':'#fff')}
  ctx.globalAlpha=1;
  const cr=g.flying.length?$('coin').getBoundingClientRect():null,to=cr&&toApp(cr.x+cr.width/2,cr.y+cr.height/2);
  for(const q of g.flying){if(q.t<0)continue;const s=R.project(q.x,q.y,q.z),k=q.t*q.t;ctx.fillStyle='#ffc845';ctx.beginPath();ctx.arc(s.x+(to[0]-s.x)*k,s.y+(to[1]-s.y)*k-Math.sin(q.t*3.14)*50,5,0,6.29);ctx.fill()}
  if(g.intro>0){ctx.font='700 26px Fredoka,system-ui';text('WARNING',w/2,h*.3,'#ff5a43');text(g.introName,w/2,h*.3+30,'#fff')}
  if(p.hitF>0){const x=p.hitX>=0?w:0,gr=ctx.createLinearGradient(x,0,w/2,0);gr.addColorStop(0,`rgba(255,40,20,${p.hitF*.55})`);gr.addColorStop(1,'rgba(255,40,20,0)');ctx.fillStyle=gr;ctx.fillRect(0,0,w,h)}
}

/* turning the drone in the 360 view */
let grab=null;
sc.addEventListener('pointerdown',e=>{if(!e.target.closest('#spin'))return;grab={id:e.pointerId,x:e.clientX,y:e.clientY};look.held=true;try{sc.setPointerCapture(e.pointerId)}catch(_){}});
sc.addEventListener('pointermove',e=>{if(!grab||e.pointerId!==grab.id)return;let dx=e.clientX-grab.x,dy=e.clientY-grab.y;if(APP.rot)[dx,dy]=[dy,-dx];look.yaw-=dx*.012;look.pitch=clamp(look.pitch+dy*.008,-1.2,1.45);grab.x=e.clientX;grab.y=e.clientY});
for(const t of['pointerup','pointercancel','lostpointercapture'])sc.addEventListener(t,e=>{if(grab&&e.pointerId===grab.id){grab=null;look.held=false}});

/* ---------- loop ---------- */
const thumbs=new Map();
function paintPreviews(){
  for(const cv of sc.querySelectorAll('canvas[data-prev]:not([data-done])')){
    const key=cv.dataset.prev,have=thumbs.get(key);cv.dataset.done=1;
    if(have){cv.getContext('2d').drawImage(have,0,0);continue}
    R.preview(...key.split(':'),cv);thumbs.set(key,cv);return;
  }
}
let lastT=0,slow=0;
function frame(t){
  const dt=Math.min((t-lastT)/1000||.016,.1);lastT=t;
  if(game&&!paused&&screen!=='pause'){
    const kx=(keys.ArrowRight||keys.KeyD?1:0)-(keys.ArrowLeft||keys.KeyA?1:0),ky=(keys.ArrowUp||keys.KeyW?1:0)-(keys.ArrowDown||keys.KeyS?1:0);
    if((kx||ky)&&screen==='game')drag(kx*dt*.9,ky*dt*.55);
    for(let left=Math.min(dt,.05);left>0;left-=1/120)step(Math.min(left,1/120));
    if(screen==='game'&&!recorded&&game.phase!=='play'&&game.endT>(game.phase==='win'?1.2:1.8))record();
  }else menuDist+=dt*14;
  if(R.ok&&screen==='hangar'){if(!look.held)look.yaw+=dt*.55;R.showroom(look.id,look.yaw,look.pitch);overlay()}
  else if(R.ok){if(screen==='store')paintPreviews();R.render({game,world:game?game.cfg.world:screen==='levels'?world:screen==='brief'&&pending?pending.world:P.scenery,dist:menuDist});if(screen==='game'&&game)drawHud();overlay()}
  slow=dt>.022?slow+1:Math.max(0,slow-1);if(slow>35){R.slower?.();slow=0}
  requestAnimationFrame(frame);
}
function boot(d){
  if(!R.ok){sc.innerHTML='<div class="panel"><h2>Cannot run here</h2><p>This device or browser does not support WebGL 2.</p></div>';sc.style.display='flex';return}
  if(d.tab)tab=d.tab;show(['home','levels','store','endless','settings'].includes(d.screen)?d.screen:'home');requestAnimationFrame(frame);
}
window.claude?.hot?.snapshot(()=>({screen,tab}));
window.claude?.hot?.ready?window.claude.hot.ready(boot):boot(window.claude?.hot?.data??{});
