"use strict";
/* Game data ported from Skyline-Raider4 (LevelCatalog, RpgCatalog, AchievementCatalog, DroneSkinCatalog, LevelProgressStore). */
const WORLDS=[
 {i:0,name:'Desert Canyon',short:'DESERT',stars:0,first:1,cost:0,boss:'REDLINE DREADNOUGHT',base:[38,1700,.96,1050],chapter:'Ch. 1 · Sunbleached Outpost',endSpeed:41,rush:950},
 {i:1,name:'Neon City',short:'NEON',stars:12,first:11,cost:40000,boss:'CYBER AEGIS',base:[43,2700,.80,1550],chapter:'Ch. 2 · Midnight Overdrive',endSpeed:46,rush:1300},
 {i:2,name:'Snow Land',short:'SNOW',stars:28,first:21,cost:90000,boss:'GLACIER TITAN',base:[47,3800,.68,2200],chapter:'Ch. 3 · Snow Land Citadel',endSpeed:49,rush:1650},
 {i:3,name:'Sky Roadways',short:'ROADS',stars:44,first:31,cost:160000,boss:'HIGHWAY COLOSSUS',base:[50,4800,.62,2600],chapter:'Ch. 4 · Grand Sky Roadways',endSpeed:52,rush:2000},
 {i:4,name:'Deep Space',short:'SPACE',stars:60,first:41,cost:250000,boss:'ORBITAL OVERLORD',base:[54,6000,.56,3100],chapter:'Ch. 5 · Deep Space Frontier',endSpeed:56,rush:2400}];
const TITLES=[
 'Redrock Entry|Heatwave Run|Shifting Gates|Dust Corridor|Sunset Drift|Turret Ridge|Crossfire Gorge|Razor Wind|Scorched Spire|Canyon Sovereign',
 'Skyline Gate|Pulse Avenue|Holo Barriers|Laser District|Midnight Glide|Tower Defense|Chrome Overpass|Grid Runners|Signal Storm|Neon Citadel',
 'Frost Pass|Whiteout Run|Ice Slabs|Glacier Rift|Aurora Drift|Alpine Sentry|Crystal Basin|Blizzard Wing|Summit Fury|Frozen Crown',
 'Coastal Highway|Overpass Dash|Expressway Run|Bridge Crossing|Sunset Cruise|Tollbooth Siege|Metro Interchange|Skyway Sprint|Grand Tour|Highway Colossus',
 'Lunar Approach|Crater Rim|Asteroid Belt|Ringed Horizon|Starlight Drift|Saucer Squadron|Alien Outpost|Nebula Breach|Deep Orbit|Orbital Overlord'].map(s=>s.split('|'));
const BASE_CFG={hasBoss:false,bossHp:0,obstacles:false,obstacleInt:5.5,turrets:false,interceptors:false,breather:false,daily:false,endless:false,rush:0,ace:false,tutorial:false};
const LEVELS=[];
for(const w of WORLDS)for(let wl=1;wl<=10;wl++){
  const [spd,ts,fire,boss]=w.base,breather=wl===5,isBoss=wl===10;
  LEVELS.push({...BASE_CFG,number:w.first+wl-1,world:w.i,wl,title:TITLES[w.i][wl-1],
    duration:breather?60:isBoss?105:Math.min(60+(wl-1)*4.5,100),
    target:Math.floor(breather?ts*1.15:isBoss?ts*3.8:ts+(wl-1)*ts*.3),
    speed:spd+wl*1.4,maxEnemies:breather?3:isBoss?5:Math.min(3+Math.floor((wl+1)/2),7),
    spawnInt:Math.max(breather?2.8:2.85-wl*.13,1.55),fireScale:Math.max(breather?fire*1.18:fire-wl*.035,.48),
    obstacles:wl>=3,obstacleInt:Math.max(breather?6:5-wl*.18,2.9),turrets:wl>=6,interceptors:wl>=8,breather,hasBoss:isBoss,bossHp:isBoss?boss:0,bossName:isBoss?w.boss:''});
}
const todayKey=(d=new Date())=>d.getFullYear()*10000+(d.getMonth()+1)*100+d.getDate();
function dailyLevel(){
  let s=(todayKey()*31+9973)%2147483647;const r=n=>(s=(s*48271)%2147483647)%n;
  const w=r(5),dur=70+r(4)*10,title=['Vanguard Run','Blitz Corridor','Iron Gauntlet','Apex Trial'][r(4)];
  return{...BASE_CFG,number:900,world:w,wl:0,title:'Daily: '+title,duration:dur,target:4400+r(5)*450,speed:[45,49,52,54,58][w],maxEnemies:6,spawnInt:1.95,fireScale:.72,obstacles:true,obstacleInt:4,turrets:true,interceptors:true,daily:true,bossName:''};
}
const endlessLevel=w=>({...BASE_CFG,number:950+w,world:w,wl:0,title:'Endless: '+WORLDS[w].short,duration:9999,target:5000,speed:WORLDS[w].endSpeed,maxEnemies:6,spawnInt:2,fireScale:.78,obstacles:true,obstacleInt:4.4,turrets:true,interceptors:true,endless:true,bossHp:1100+w*320,bossName:WORLDS[w].boss});
const rushLevel=(st,ace)=>({...BASE_CFG,number:980+st,world:st-1,wl:st,title:`Boss Rush ${st}/5`,duration:999,target:2500*st,speed:42+st*3.5,maxEnemies:3,spawnInt:4.5,fireScale:Math.max(.85-st*.05,.58),obstacles:st>=2,obstacleInt:5.4,interceptors:st>=3,hasBoss:true,bossHp:WORLDS[st-1].rush,bossName:WORLDS[st-1].boss,rush:st,ace});
const tutorialLevel=()=>({...BASE_CFG,number:0,world:0,wl:0,title:'Flight Training',duration:999,target:300,speed:34,maxEnemies:1,spawnInt:999,fireScale:99,tutorial:true,bossName:''});

const SKINS=[
 ['vanguard','Vanguard',0,'Classic camera quadcopter','MK-I',[.72,.74,.78],[1,.45,.02],[.22,.85,.91],4,0,0,1,0,1],
 ['solar_viper','Solar Viper',25000,'Needle-nosed tricopter','MK-II',[.55,.3,.07],[1,.72,.1],[1,.72,.3],3,20,4,.93,.35,1.07],
 ['neon_phantom','Neon Phantom',75000,'Forward-swept flying wing','MK-III',[.2,.07,.34],[1,.1,.75],[1,.25,.78],4,35,7,.87,.65,1.14],
 ['frost_edge','Frost Edge',150000,'Twin-boom six-rotor gunship','MK-IV',[.32,.55,.72],[.8,.97,1],[.66,.95,1],6,55,10,.84,.9,1.18],
 ['venom_pulse','Venom Pulse',300000,'Crescent five-rotor raider','MK-V',[.07,.24,.13],[.2,.95,.45],[.29,.89,.55],5,75,14,.79,1.2,1.24],
 ['crimson_apex','Crimson Apex',500000,'Stacked eight-rotor prototype','APEX',[.52,.04,.07],[1,.75,.2],[1,.36,.35],8,105,19,.74,1.55,1.3]
].map(([id,name,cost,tag,tier,body,accent,laser,arms,hp,dmg,fire,boost,agi])=>({id,name,cost,tag,tier,body,accent,laser,arms,hp,dmg,fire,boost,agi}));

const UPGRADES=[['armour','Armour','+25 hull per level'],['firepower','Firepower','more bolt damage'],['firerate','Fire Rate','7% faster per level'],['boost','Boost','longer, quicker recharge'],['handling','Handling','8% more agile per level']];
const UP_COSTS=[5000,18000,55000,150000];

const RARITY=[['Common',35],['Rare',85],['Epic',175]],SLOTS=['Weapon','Wings','Core'];
const GEAR=[
 ['wpn_pulse',0,0,'Pulse Twin-Guns','Standard blasters',{}],['wpn_repeater',0,0,'Twin Repeater','+3 DMG · +12% ROF',{dmg:3,fire:.89}],['wpn_rail',0,1,'Rail Lance','+7 DMG · Piercing punch',{dmg:7,fire:.96}],['wpn_plasma',0,1,'Plasma Scatter','+5 DMG · +20% ROF',{dmg:5,fire:.83}],['wpn_sunfire',0,2,'Sunfire Nova','+11 DMG · +18% ROF',{dmg:11,fire:.85}],
 ['wing_scout',1,0,'Scout Fins','Balanced airframe',{}],['wing_glider',1,0,'Glider Vanes','+0.4s Boost · -6% CD',{boost:.4,cd:.94}],['wing_viper',1,1,'Viper Sweeps','+0.7s Boost · -12% CD',{boost:.7,cd:.88}],['wing_storm',1,2,'Stormfoil','+1.1s Boost · -20% CD',{boost:1.1,cd:.8}],
 ['core_basic',2,0,'Basic Cell','Standard reactor',{}],['core_cap',2,0,'Capacitor Core','+20 HP · +10% XP',{hp:20,xp:.1}],['core_titan',2,1,'Titan Reactor','+45 HP · +15% Coins',{hp:45,coin:.15}],['core_phoenix',2,2,'Phoenix Matrix','+70 HP · +20% XP/Coins',{hp:70,xp:.2,coin:.2}]
].map(([id,slot,rar,name,line,b])=>({id,slot,rar,name,line,b}));
const STARTER_GEAR=['wpn_pulse','wing_scout','core_basic'];

/* 210 skills, 70 per branch */
const BRANCHES=['Striker','Guardian','Ace'];
const skillCost=t=>t<=3?0:Math.floor((2000+(t-3)*(t-3)*140+(t-3)*1650)/500)*500;
const SKILLS=[];
{
  const PRE=['Solar Plasma Hyper Ion Vortex Thermal Pulse Nova Fusion Apex Crimson Radiant Photon Arc Comet Rail Vector Volt Meteor Blaze Titan Omega Quantum Nitro Stellar Fury Magnetar Pulsefire Obsidian Zenith',
    'Alloy Titanium Carbon Aegis Bastion Crystal Kinetic Fortress Reactive Sentinel Nano Diamond Ceramic Ironclad Reflective Shielded Hardened Bulwark Adamant Steel Prism Obsidian Magnetic Gilded Vanguard Stalwart Phoenix Horizon Citadel Immortal',
    'Glide Aero Drift Mach Turbo Jet Sky Sonic Falcon Tempest Stratos Cyclone Zephyr Slipstream Vector Thrust Flash Mirage Kestrel Valkyrie Comet Nebula Rift Gale Hawk Swift Pulse Apex Astro Hyper'].map(s=>s.split(' '));
  const NOUN=['Salvo Lance Core Bolts Barrage Breaker Focus Edge Trigger Payload Array Driver Capacitor Overload Cannon Striker Coil Shredder Ignitor Chamber',
    'Hull Plate Weave Frame Barrier Shell Mesh Matrix Buffer Core Suture Carapace Deflector Bulkhead Patcher Mantle Ribs Aegis Reinforce Skin',
    'Vanes Thruster Fins Intake Nozzle Rudder Sweeps Trim Turbine Booster Roll Gyro Bank Vent Stabilizer Spoiler Track Aileron Sight Vector'].map(s=>s.split(' '));
  const add=(b,t,name,text,type,val)=>SKILLS.push({id:`${b}_${t}`,b,t,name,text,type,val,cost:skillCost(t)});
  add(0,1,'Rapid Bolts','+15% fire rate','rapid');add(0,2,'Overcharge','+22% bolt damage','core');add(0,3,'Bounty Hunter','+25% coins & XP','bounty3');
  add(1,1,'Alloy Frame','+25 max hull HP','frame');add(1,2,'Nano Repair','Slowly repairs hull','nano');add(1,3,'Shield Buffer','-18% damage taken','shield');
  add(2,1,'Afterburner','+25% boost duration','after');add(2,2,'Quick Vent','-22% boost cooldown','vent');add(2,3,'Smart Lock','Wider lock & sharper turn','magnet');
  for(let t=4;t<=70;t++){
    const i=t-4,sc=1+Math.floor(t/12),nm=b=>PRE[b][i%30]+' '+NOUN[b][(i*3+Math.floor(t/7))%20];
    const s=[['dmg',2+sc,`+${2+sc} bolt DMG`],['fire',.012,'+1.2% fire rate'],['bounty',.04,'+4% coins & XP']][i%3];
    const g=[['hp',10+sc*4,`+${10+sc*4} max hull HP`],['regen',.25,'+0.25 HP/s repair'],['resist',.008,'-0.8% dmg taken']][i%3];
    const a=[['boostdur',.12,'+0.12s boost dur'],['boostcd',.01,'-1% boost cooldown'],['agi',.015,'+1.5% turn agility'],['lock',.002,'Wider auto-lock']][i%4];
    add(0,t,nm(0),s[2],s[0],s[1]);add(1,t,nm(1),g[2],g[0],g[1]);add(2,t,nm(2),a[2],a[0],a[1]);
  }
}

/* save data (kept in this browser) */
const SAVE_KEY='skyline_raider_3d';
const DEF={coins:0,stars:{},best:{},ranks:{},unlocked:{},up:{armour:1,firepower:1,firerate:1,boost:1,handling:1},skins:['vanguard'],skin:'vanguard',skills:[],gear:[...STARTER_GEAR],load:['wpn_pulse','wing_scout','core_basic'],xp:0,claimed:[],combo:0,bosses:0,endSec:0,endBest:{},rushBest:0,dailyDate:0,streak:0,tutorial:false,ace:false,scenery:0,owned:[0],sfx:true,music:true,vib:true,hq:false,sens:1.45};
let P=JSON.parse(JSON.stringify(DEF));
try{const s=JSON.parse(localStorage.getItem(SAVE_KEY)||'null');if(s&&typeof s==='object'){P={...P,...s,up:{...P.up,...(s.up||{})}};if(!Array.isArray(P.skins)||!P.skins.length)P.skins=['vanguard'];if(!Array.isArray(P.load)||P.load.length!==3)P.load=[...STARTER_GEAR];if(!Array.isArray(P.gear)||!P.gear.length)P.gear=[...STARTER_GEAR];if(!Array.isArray(P.owned))P.owned=[0];if(!Array.isArray(P.skills))P.skills=[];if(!Array.isArray(P.claimed))P.claimed=[]}}catch(e){}
const save=()=>{try{localStorage.setItem(SAVE_KEY,JSON.stringify(P))}catch(e){}};
const totalStars=()=>Object.values(P.stars).reduce((a,b)=>a+b,0);
const worldOpen=w=>totalStars()>=WORLDS[w].stars;
const levelOpen=c=>worldOpen(c.world)&&c.number<=(P.unlocked[c.world]||WORLDS[c.world].first);
/* Each drone's own weapon, handling and power. Vanguard flies exactly like the Android build.
   cool/dmg multiply the gun; agi the steering; bars are [handling, armour, firepower, boost] out of 5. */
const TRAIT_BASE={cool:1,dmg:1,mode:'alt',gun:1,speed:138,size:1,pitch:1,agi:1,roll:2.6,boostDur:1,boostCd:1,taken:1,emp:1,slowFire:1};
const TRAITS=Object.fromEntries(Object.entries({
  vanguard:{weapon:'Twin blasters',power:'All-rounder. Easy to fly, nothing to learn.',bars:[3,2,2,2]},
  solar_viper:{weapon:'Needle repeater: very fast, light shots',power:'Quick reflexes: snappy steering, Roll and Boost recharge sooner.',bars:[5,2,2,4],cool:.65,dmg:.72,gun:.35,size:.7,pitch:1.35,agi:1.3,roll:1.7,boostCd:.72},
  neon_phantom:{weapon:'Wingtip lances: paired shots that pierce',power:'Stealth: enemies fire less often and EMP charges faster.',bars:[4,2,3,2],cool:1.9,mode:'pair',pierce:true,size:1.3,pitch:.85,agi:1.1,emp:1.4,slowFire:1.3},
  frost_edge:{weapon:'Frost cannon: heavy shots that slow enemies',power:'Heavy armour: takes 30% less damage, but turns slowly.',bars:[1,5,3,2],cool:2.3,dmg:2.4,mode:'center',slow:true,size:2.6,speed:115,pitch:.6,agi:.75,taken:.7},
  venom_pulse:{weapon:'Homing plasma: shots chase the target',power:'Leech: every kill repairs 3 hull.',bars:[3,3,4,3],cool:1.7,dmg:1.7,mode:'center',homing:true,size:2,speed:92,pitch:.75,leech:3},
  crimson_apex:{weapon:'Quad burst: four guns at once',power:'Overdrive: longer Boost that also raises a shield.',bars:[4,4,5,5],cool:2.4,dmg:.65,mode:'quad',pitch:1.1,agi:1.1,boostDur:1.35,boostShield:true}
}).map(([id,t])=>[id,{...TRAIT_BASE,...t}]));
const skin=()=>SKINS.find(s=>s.id===P.skin)||SKINS[0];
const xpNeed=l=>200+(l-1)*140;
function pilot(){let x=P.xp,l=1;while(x>=xpNeed(l)&&l<250){x-=xpNeed(l);l++}return{level:l,into:x,need:xpNeed(l),sp:Math.max(0,l-1-P.skills.length)}}
function addXp(n){const a=pilot().level;P.xp+=Math.max(0,Math.floor(n));return pilot().level>a}
function stats(){
  const u=P.up,k=skin(),g=P.load.map((id,i)=>(GEAR.find(x=>x.id===id)||GEAR.find(x=>x.slot===i)||GEAR[0]).b),[w,wg,c]=g,has=new Set(P.skills);
  let hp=100+(u.armour-1)*25+(c.hp||0)+k.hp,dmg=[12,15,19,23,28][u.firepower-1]+(w.dmg||0)+k.dmg;
  let fire=Math.max(1-(u.firerate-1)*.07,.72)*(w.fire||1)*k.fire,dur=2.4+(u.boost-1)*.525+(wg.boost||0)+k.boost,cd=Math.max(6-(u.boost-1)*.625,3.5)*(wg.cd||1);
  let regen=0,taken=1,grace=0,lock=0,agi=(1+(u.handling-1)*.08)*k.agi,xp=1+(c.xp||0),coin=1+(c.coin||0);
  if(has.has('0_1'))fire*=.85;if(has.has('0_2'))dmg=Math.floor(dmg*1.22);if(has.has('0_3')){xp+=.25;coin+=.25}
  if(has.has('1_1'))hp+=25;if(has.has('1_2'))regen+=2.2;if(has.has('1_3')){taken*=.82;grace+=.22}
  if(has.has('2_1'))dur*=1.25;if(has.has('2_2'))cd*=.78;if(has.has('2_3')){lock+=.045;agi*=1.22}
  for(const s of SKILLS){if(!has.has(s.id))continue;const v=s.val;switch(s.type){case'dmg':dmg+=v;break;case'fire':fire*=1-v;break;case'bounty':xp+=v;coin+=v;break;case'hp':hp+=v;break;case'regen':regen+=v;break;case'resist':taken*=1-v;break;case'boostdur':dur+=v;break;case'boostcd':cd*=1-v;break;case'agi':agi+=v;break;case'lock':lock+=v}}
  const cl=(v,a,b)=>Math.max(a,Math.min(b,v));
  const t=TRAITS[k.id],o={maxHp:cl(hp,100,2500),dmg:cl(dmg,12,320),fire:cl(fire,.28,1.1),boostDur:cl(dur,2,14),boostCd:cl(cd,1.4,6.5),regen:cl(regen,0,25),taken:cl(taken,.35,1),grace:cl(grace,0,.85),lock:cl(lock,0,.14),agi:cl(agi,.9,2.5),xp:cl(xp,1,5),coin:cl(coin,1,5),tr:t};
  o.boostDur*=t.boostDur;o.boostCd*=t.boostCd;o.taken*=t.taken;o.agi*=t.agi;return o;
}

/* 300 badges */
const BADGES=[];
{
  const add=(id,title,desc,coins,xp,target,cat)=>BADGES.push({id,title,desc,coins,xp,target,cat});
  add('first_clear','First Sortie','Earn your first mission star',500,80,1,'stars');add('neon_unlock','City Raider','Earn 12 stars (Neon City)',2500,150,12,'stars');add('snow_unlock','Frost Pilot','Earn 28 stars (Snow Land)',6000,220,28,'stars');add('space_unlock','Star Captain','Earn 60 stars (Deep Space)',15000,350,60,'stars');
  add('combo_king','Combo Ace','Reach a 5x kill combo',1500,120,5,'combo');add('boss_slayer','Boss Hunter','Defeat a sector boss',3000,180,1,'boss');add('drone_3','Squad Leader','Own 3 different drones',10000,250,3,'drones');add('drone_all','Full Hangar','Collect all 6 drones',120000,1500,6,'drones');add('endless_90','Survivor','Last 90s in Endless Mode',4500,220,90,'endless');add('max_upgrade','Maxed Out','Upgrade any stat to level 5',12000,300,5,'maxup');
  const pool=[];for(let i=2;i<=150;i++)if(![12,28,60].includes(i))pool.push(i);
  const picked=[];for(let i=0;i<46;i++){let c=pool[Math.floor(i*(pool.length-1)/45)];while(picked.includes(c)||[1,12,28,60].includes(c))c++;picked.push(Math.min(c,150))}
  const st=[...new Set(picked)].sort((a,b)=>a-b);for(let f=3;st.length<46&&f<=150;f++)if(!st.includes(f)&&![1,12,28,60].includes(f))st.push(f);st.sort((a,b)=>a-b);
  st.slice(0,46).forEach((t,i)=>{const n=i+1;add('stars_tier_'+n,'Star Vanguard '+n,`Earn ${t} total mission stars`,800+n*n*40+n*350,100+n*35,t,'stars')});
  for(let n=1;n<=49;n++)add('combo_tier_'+n,'Chain Striker '+n,`Reach a ${5+n*3}x kill combo`,1000+n*n*45+n*400,110+n*40,5+n*3,'combo');
  for(let n=1;n<=49;n++){const t=n<=10?n+1:11+(n-10)*6;add('boss_tier_'+n,'Titan Breaker '+n,`Defeat ${t} sector bosses`,2000+n*n*80+n*700,160+n*65,t,'boss')}
  for(let n=1;n<=49;n++){const t=n===1?30:n===2?60:90+(n-2)*30;add('endless_tier_'+n,'Horizon Runner '+n,`Survive ${t}s in Endless Mode`,1200+n*n*55+n*450,120+n*45,t,'endless')}
  for(let n=1;n<=50;n++){const t=n===50?210:Math.min(1+n*4,209);add('skills_tier_'+n,'Tactical Scholar '+n,`Unlock ${t} pilot skills`,1500+n*n*75+n*600,140+n*55,t,'skills')}
  for(let n=1;n<=20;n++)add('upgrade_sum_'+n,'Chief Engineer '+n,`Reach ${5+n} total upgrade levels`,2500+n*n*150+n*1000,180+n*60,5+n,'upsum');
  for(let n=1;n<=27;n++)add('mastery_rank_'+n,'Skyline Legend '+n,`Reach ${n*15} Mastery (Stars+Skills+Bosses)`,3500+n*n*180+n*1200,220+n*80,n*15,'mastery');
}
function badgeValue(b){const u=Object.values(P.up);return{stars:totalStars(),combo:P.combo,boss:P.bosses,endless:P.endSec,skills:P.skills.length,drones:P.skins.length,maxup:Math.max(...u),upsum:u.reduce((a,c)=>a+c,0),mastery:totalStars()+P.skills.length+P.bosses}[b.cat]}

const rankOf=(hp,max,score,target,combo,crits)=>{const h=hp/max,s=score/target;let p=(h>=.75?3:h>=.5?2:h>=.25?1:0)+(s>=1.35?3:s>=1?2:s>=.7?1:0)+(combo>=5?2:combo>=3?1:0)+(crits>=3?1:0);return p>=7?'S':p>=5?'A':p>=3?'B':'C'};
const DAILY_COINS=[250,300,360,420,500,620,850],DAILY_XP=[180,210,250,300,360,440,600];
function pickGear(world,boss,roll){const r=Math.min(Math.max(roll,0),.9999);
  const rar=boss&&r>.45?2:boss?1:world===4&&r>.58?2:(world===2||world===3)&&r>.72?2:world!==0&&r>.5?1:r>.84?1:0;
  const pool=GEAR.filter(g=>!STARTER_GEAR.includes(g.id)&&g.rar===rar);return pool[Math.floor(r*100)%pool.length]}
function briefing(c){
  if(c.tutorial)return'Learn to steer, shoot and boost.';if(c.hasBoss)return`Command alert: ${c.bossName} blocks the corridor. Break its volley and clear the sector!`;
  if(c.breather)return'Supply run through calm skies. Grab bonus coins, XP, and salvage gear before the next push.';
  if(c.world===4)return c.interceptors?'Alien saucers and raiders sweep past the craters. Dodge their beams and clear orbit!':'Navigate lunar craters, drifting UFOs, and monolith spires across the cosmic frontier.';
  if(c.world===3)return'Fly low above bustling highways and iconic world wonders. Watch the traffic below!';
  if(c.interceptors)return'Fast interceptors are overtaking from behind. Watch your flanks and bank sharply!';
  if(c.turrets)return'Ground turrets have locked onto the flight path. Weave wide and clear their firing arcs.';
  if(c.obstacles)return'Patrol barriers now slide across the lane. Drift early and use boost to punch through.';
  return c.wl===1?'Launch out of base camp, master your chase rig, and intercept the first scout patrol.':'Enemy drones are circling ahead. Stay sharp, chain combos, and bring back fresh salvage.';
}

/* Always landscape: on an upright phone the whole game is turned a quarter turn. */
const APP={w:innerWidth,h:innerHeight,rot:false};
function fit(){
  const w=innerWidth,h=innerHeight,rot=h>w&&matchMedia('(pointer:coarse)').matches,a=document.getElementById('app');
  Object.assign(APP,{rot,w:rot?h:w,h:rot?w:h});
  a.style.width=APP.w+'px';a.style.height=APP.h+'px';a.style.transform=rot?`translateX(${w}px) rotate(90deg)`:'';
  a.classList.toggle('rot',rot);a.classList.toggle('short',APP.h<=500);a.classList.toggle('tiny',APP.h<=380);
}
addEventListener('resize',fit);fit();
/* screen point to game point */
const toApp=(x,y)=>APP.rot?[y,innerWidth-x]:[x,y];
