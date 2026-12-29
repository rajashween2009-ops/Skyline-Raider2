"use strict";
/* Port of GameEngine.kt. Coordinates match the original: x right, y up (ground at -4.2), z forward; camera at z=0, drone at z=8.4.
   The player drone is now a thrust-and-tilt quadcopter instead of a spring. */
const GY=-4.2,GRAV=9.81,DZ=8.4;
const clamp=(v,a,b)=>v<a?a:v>b?b:v,lerp=(a,b,t)=>a+(b-a)*t;
const rand=()=>Math.random(),ease=(r,dt)=>1-Math.exp(-r*dt);
let E=null;

function newGame(cfg){
  const st=stats();
  E={cfg,st,phase:'play',t:0,dist:0,score:0,coins:0,xp:0,kills:0,combo:0,comboT:0,bestCombo:1,bosses:0,crits:0,bossSpawned:false,bossDown:false,wave:0,spawnT:.65,obT:3,puT:4.8,nextBoss:55,hitStop:0,slow:0,shake:0,intro:0,introName:'',gear:null,
    enemies:[],obstacles:[],shots:[],parts:[],pops:[],ups:[],wrecks:[],flying:[],tut:cfg.tutorial?1:0,tutDrag:0,id:1,regen:0,endT:0,
    p:{x:0,y:.65,z:DZ,vx:0,vy:0,roll:0,pitch:-.2,wr:0,wp:0,T:GRAV,aimX:0,aimY:0,tx:0,ty:0,camX:0,camY:3.1,hp:st.maxHp,max:st.maxHp,flash:0,grace:0,cool:0,side:false,lock:null,boostA:0,boostC:0,blend:0,shield:0,rapid:0,magnet:0,charge:.25,emp:0,hitX:0,hitF:0,rollT:0,rollC:0,rollDir:1,spin:0,rotor:0}};
  if(!cfg.tutorial)spawnWave();
  return E;
}
const cue=(k,v,rate)=>SND.play(k,v,rate);
const buzz=ms=>{if(P.vib)try{navigator.vibrate?.(ms)}catch(e){}};
const activeBoss=()=>E.enemies.find(e=>e.kind==='boss');
const speedNow=()=>(E.phase==='play'?E.cfg.speed:E.cfg.speed*.35)*(1+E.p.blend*.85);
const endlessWave=()=>E.cfg.endless?1+Math.floor(E.t/30):1;
const comboMult=()=>E.combo<=0?1:Math.min(E.combo,5);

/* ---- actions ---- */
function drag(dx,dy){
  if(!E||E.phase!=='play')return;const p=E.p;
  p.tx=clamp(p.tx+dx,-.56,.56);p.ty=clamp(p.ty+dy,-.24,.28);
  if(E.tut===1&&(E.tutDrag+=Math.hypot(dx,dy))>=.16){E.tut=2;E.enemies=[mkEnemy({kind:'scout',pattern:'weave',x:0,y:1.6,z:56,ax:0,ay:1.6,hz:24,ws:.8,wx:1.2,wy:.25,hp:24,fire:999,stay:999,r:1.85,score:150,coin:15,crash:0})]}
}
function boost(){const p=E.p;if(E.phase!=='play'||p.boostA>0||p.boostC>0)return;p.boostA=E.st.boostDur;p.boostC=E.st.boostCd;if(E.st.tr.boostShield)p.shield=Math.max(p.shield,E.st.boostDur);E.shake=Math.min(1,E.shake+.25);cue('boost');buzz(30);
  if(E.tut===3){E.tut=4;E.phase='win';E.stars=3}}
function barrel(){
  const p=E.p;if(E.phase!=='play'||p.rollT>0||p.rollC>0)return;
  const dir=Math.abs(p.vx)>.6?Math.sign(p.vx):p.x>4.2?-1:1;
  p.rollDir=dir;p.rollT=.44;p.rollC=E.st.tr.roll;p.grace=Math.max(p.grace,.52);p.vx+=dir*13.5;p.tx=clamp(p.tx+dir*.12,-.56,.56);E.shake=Math.min(1,E.shake+.3);sparks(p.x,p.y,p.z,10);pop(p.x,p.y+1.25,p.z+2,'ROLL!');cue('boost',.7);buzz(25);
}
function emp(){
  const p=E.p;if(E.phase!=='play'||p.charge<1)return;p.charge=0;p.emp=1;E.hitStop=.055;E.shake=Math.min(1,E.shake+.85);cue('boom',1);buzz(80);
  let n=0;for(const s of E.shots)if(!s.mine&&s.life>0){sparks(s.x,s.y,s.z,4);s.life=0;n++}
  E.score+=n*35;E.coins+=n*2;
  for(const e of[...E.enemies]){e.hp-=75+E.st.dmg*2;e.flash=1;e.charge=0;sparks(e.x,e.y,e.z,8);if(e.hp<=0)destroy(e,false)}
  pop(p.x,p.y+1.8,p.z+6,'EMP PULSE!');
}

/* ---- spawning ---- */
function mkEnemy(o){return{id:E.id++,age:0,bob:rand()*6.28,flash:0,charge:0,retreat:false,state:'approach',vx:0,vy:0,vz:0,bank:0,pitch:0,orbit:rand()*6.28,rad:4.6,dirX:1,dirY:1,ws:1.6,wx:2,wy:1,spin:rand()*6,weak:null,weakPh:0,...o,max:o.hp}}
function spawnWave(){
  const c=E.cfg;E.wave++;
  const n=E.bossSpawned?1:E.wave===1&&c.number===1?1:c.breather?2:rand()<.5?2:3,spread=n===1?0:n===2?4.8:6.4;
  const aceHp=c.ace?1.45:1,aceF=c.ace?.82:1;
  const hpScale=(c.daily?2.05:(1+c.world*.45)*(1+Math.max(c.wl-1,0)*.14))*aceHp;
  const squad=!E.bossSpawned&&!c.breather&&E.wave%3===0&&n>=2,pincer=squad&&E.wave%6===0;
  if(squad)pop(0,3.2,34,pincer?'PINCER SQUAD!':'V-FORMATION!');
  for(let i=0;i<n;i++){
    const slot=n===1?0:i/(n-1)*2-1,mid=n===3&&i===1;
    const ax=pincer?(mid?0:slot<0?-6.8:6.8):squad?clamp(slot*4.4,-8.2,8.2):clamp(slot*spread+(rand()-.5)*2.2,-8.2,8.2);
    const ay=pincer?(mid?3.4:1.7):squad?1.6+Math.abs(slot)*1.45:clamp(.5+rand()*3.6,.2,4.3);
    const zo=pincer?(mid?12:0):squad?Math.abs(slot)*10:i*7,roll=rand(),flank=slot>=0?1:-1;
    const kind=squad&&c.interceptors&&i!==1?'interceptor':squad?'scout':c.interceptors&&roll<.34?'interceptor':c.turrets&&!E.bossSpawned&&roll>=.34&&roll<=.58?'turret':'scout';
    const fc=(a,b)=>(a+rand()*b)*c.fireScale*aceF;
    if(kind==='turret'){const x=flank*(5.2+rand()*4.4);E.enemies.push(mkEnemy({kind,pattern:'anchored',x,y:-2.55,z:92+i*8,ax:x,ay:-2.55,hz:34,hp:Math.floor(105*hpScale),fire:fc(1.55,.85),stay:12,r:1.75,score:280,coin:22,crash:24}));continue}
    const inter=kind==='interceptor';
    let pattern,over;
    if(inter){over=squad?pincer:rand()<.48;pattern=pincer?'flank':squad?'swoop':over?'overtake':rand()<.5?'circle':'swoop'}
    else{pattern=pincer?'flank':squad?'swoop':['swoop','circle','weave','overtake','flank'][(E.wave+i)%5];over=!squad&&pattern==='overtake'&&E.wave>1;if(pattern==='overtake'&&!over)pattern='circle'}
    E.enemies.push(mkEnemy({kind,pattern,state:over?'overtake':'approach',
      x:over?flank*(5.6+rand()*2.6):ax*(inter?1.15:1.1),y:over?(inter?ay:.8+rand()*2.4):ay+(inter?1.8:1.4),z:over?2.2+(inter?zo*.25:i*2):(inter?88:86)+zo,
      ax,ay,hz:squad?(inter?21+zo*.4:22+zo*.35):inter?18+rand()*10:20+rand()*14,bob:squad?0:rand()*6.28,
      ws:squad?1.65:inter?2.45+rand():1.55+rand()*.85,wx:squad?(inter?2.1:1.9):inter?3.5+rand()*1.6:1.9+rand()*1.6,wy:squad?(inter?.85:.65):inter?1.45+rand()*.7:.7+rand()*.7,
      hp:Math.floor((inter?58:68)*hpScale),fire:inter?fc(1.15,.75):fc(1.65,1.1),stay:inter?8.4+rand()*2.4:10.5+rand()*3,dirX:flank,dirY:rand()<.5?1:inter?-.45:.35,rad:inter?4.2+rand()*1.8:4+rand()*2.2,
      r:inter?1.45:1.55,score:inter?340:190,coin:inter?26:15,crash:inter?28:22}));
  }
}
function spawnBoss(){
  const c=E.cfg,hp=Math.floor(Math.max(c.bossHp,400)*(c.ace?1.45:1));
  E.enemies.push(mkEnemy({kind:'boss',pattern:'boss',x:0,y:6.5,z:92,ax:0,ay:2,hz:27,bob:0,ws:.82+c.world*.14,wx:5.4,wy:1.25,hp,fire:1.75*(c.ace?.82:1),stay:999,r:4.2,score:1500,coin:150,crash:28,weak:[0,0],phase:0}));
  E.intro=2.1;E.introName=c.bossName||'SECTOR GUARDIAN';cue('charge',1);E.shake=Math.min(1,E.shake+.55);
}

/* ---- effects ---- */
function part(o){if(E.parts.length<700){o.max=o.life;E.parts.push(o)}}
function sparks(x,y,z,n){for(let i=0;i<n;i++)part({x,y,z,vx:(rand()-.5)*16,vy:(rand()-.5)*13,vz:(rand()-.5)*10-4,life:.2+rand()*.16,size:.3,c:[1,.6+rand()*.4,.2],add:true,g:GRAV})}
function boom(x,y,z,big){
  const s=big?2.2:1;
  part({x,y,z,vx:0,vy:0,vz:0,life:.25*s,size:5*s,c:[1,.85,.5],add:true,grow:14});
  for(let i=0;i<16*s;i++)part({x,y,z,vx:(rand()-.5)*14*s,vy:(rand()-.5)*11*s,vz:(rand()-.5)*10,life:.35+rand()*.35,size:1.1*s,c:[1,.35+rand()*.45,.05],add:true,grow:2});
  for(let i=0;i<22*s;i++){const a=rand()*6.28,v=6+rand()*19;part({x,y,z,vx:Math.cos(a)*v,vy:Math.sin(a)*v+4,vz:(rand()-.5)*14,life:.5+rand()*.7,size:.3,c:[1,.75,.3],add:true,g:GRAV*1.5})}
  for(let i=0;i<10*s;i++)part({x:x+(rand()-.5)*2*s,y:y+(rand()-.5)*s,z,vx:(rand()-.5)*5,vy:1.5+rand()*4,vz:-4+rand()*4,life:.8+rand()*.5,size:1.6*s,c:[.09,.08,.08],grow:3});
}
function pop(x,y,z,text){E.pops.push({x,y,z:Math.max(z,10),life:.85,text});if(E.pops.length>14)E.pops.shift()}
function powerUp(x,y,z){E.ups.push({kind:['shield','rapid','magnet'][rand()*3|0],x:clamp(x,-7.2,7.2),y:clamp(y,-1.2,3.2),z,ph:rand()*6})}
function wreck(e){E.wrecks.push({...e,vx:e.vx*.5+(rand()-.5)*8,vy:e.vy+3,vz:e.vz*.3-speedNow()*.25,wr:(rand()-.5)*14,wp:(rand()-.5)*10,life:3})}

/* ---- damage & kills ---- */
function hurt(amount,srcX){
  const p=E.p;if(amount<=0||E.phase!=='play')return;
  if(p.rollT>0){pop(p.x,p.y+1.2,p.z,'EVADE!');return}
  if(p.grace>0)return;
  p.hitX=clamp((srcX-p.x)/5,-1,1);p.hitF=1;
  if(p.shield>0){p.shield=0;p.grace=.65;pop(p.x,p.y+1.2,p.z,'BLOCKED!');cue('hit');return}
  p.hp=Math.max(0,p.hp-Math.max(1,Math.floor(amount*E.st.taken)));p.flash=1;p.grace=.42+E.st.grace;E.combo=0;E.comboT=0;E.shake=Math.min(1,E.shake+.8);cue('hurt');buzz(70);
  if(p.hp<=0){E.phase='lose';boom(p.x,p.y,p.z,false);p.fall={vx:p.vx,vy:p.vy}}
}
function destroy(e,charge=true){
  const i=E.enemies.indexOf(e);if(i<0)return;E.enemies.splice(i,1);
  const p=E.p,c=E.cfg,isBoss=e.kind==='boss';E.kills++;E.combo=E.comboT>0?E.combo+1:1;E.comboT=4;
  const m=comboMult();E.bestCombo=Math.max(E.bestCombo,m);E.score+=e.score*m;
  E.coins+=Math.max(1,Math.floor(e.coin*E.st.coin*(p.magnet>0?2:1)*(c.ace?2:1)));
  if(charge)p.charge=clamp(p.charge+(isBoss?.45:.11)*E.st.tr.emp,0,1);
  if(E.st.tr.leech)p.hp=Math.min(p.max,p.hp+E.st.tr.leech);
  E.xp+=Math.max(1,Math.floor(({boss:240,interceptor:42,turret:36,scout:24})[e.kind]*E.st.xp*(c.ace?2:1)));
  if(!c.tutorial&&!E.gear&&rand()<(isBoss?1:.14)){E.gear=pickGear(c.world,isBoss,rand()).id;pop(e.x,e.y+1.9,e.z,'GEAR DROP!')}
  if(!c.tutorial&&(isBoss||rand()<.22))powerUp(e.x,e.y,Math.max(e.z,26));
  boom(e.x,e.y,e.z,isBoss);wreck(e);
  for(let k=0;k<(isBoss?9:3);k++)E.flying.push({x:e.x,y:e.y,z:e.z,t:-k*.05});
  pop(e.x,e.y+.9,e.z,m>1?`+${e.score*m} x${m}`:`+${e.score*m}`);
  E.shake=Math.min(1,E.shake+(isBoss?.95:.44));if(isBoss){E.hitStop=.08;E.slow=1.25;E.bossDown=true;E.bosses++}
  cue('boom',isBoss?1:.6);buzz(isBoss?90:30);
  if(E.tut===2){E.tut=3;p.boostC=0}
}

/* ---- firing ---- */
function eShot(u,off,heavy){
  const p=E.p,x=u.x+off,y=u.y-.2,z=u.z-.8,dx=p.x-x,dy=p.y-y,dz=p.z-z,l=Math.max(.01,Math.hypot(dx,dy,dz));
  const v=(heavy?35:u.kind==='interceptor'?38:30)*(E.cfg.ace?1.25:1);
  E.shots.push({x,y,z,vx:dx/l*v,vy:dy/l*v,vz:dz/l*v,mine:false,dmg:heavy?20:15,heavy,life:3.2});
}
function volley(b){
  b.phase=(b.phase+1)%3;const ph=b.phase,all=(xs,h)=>xs.forEach(x=>eShot(b,x,h(x)));
  switch(E.cfg.world){
    case 2:all(ph===1?[-4.2,-2.5,-.8,.8,2.5,4.2]:[-3.4,-1.7,0,1.7,3.4],x=>Math.abs(x)<2);break;
    case 4:all([-1,0,1],()=>true);if(ph===2)all([-3.5,3.5],()=>false);break;
    case 1:ph===0?all([-3.8,-1.2,1.2,3.8],x=>Math.abs(x)>2):all([-2.8,0,2.8],()=>true);break;
    case 3:all([-4.4,-2.2,0,2.2,4.4].filter(x=>(x>0&&ph===0)||(x<0&&ph===1)||ph===2),()=>true);break;
    default:if(ph===0)all([-3.6,0,3.6],()=>true);else if(ph===1)all([-4,-1.8,1.8,4],x=>Math.abs(x)<2);else all([-3,-1,1,3],x=>Math.abs(x)>2);
  }
}
function telegraph(e,dt,heavy){
  e.fire-=dt/E.st.tr.slowFire;const win=e.kind==='interceptor'?.45:.62;
  if(e.fire<win&&e.fire>0){if(!e.charge)cue('charge',.4);e.charge=clamp(1-e.fire/win,.01,1)}else e.charge=0;
  if(e.fire>0)return;const c=E.cfg,aceF=c.ace?.82:1;e.charge=0;
  if(e.kind==='boss'){volley(e);e.fire=Math.max(1.55-c.world*.16,1.05)*aceF;return}
  if(e.kind==='interceptor'&&(c.world>0||c.wl>=5||c.daily)){eShot(e,-.85,false);eShot(e,.85,false)}else eShot(e,0,heavy);
  e.fire=(e.kind==='interceptor'?1.55+rand()*.65:e.kind==='turret'?1.95+rand()*.85:2.05+rand()*1.1)*c.fireScale*aceF;
}
function autoFire(dt){
  const p=E.p;p.cool=Math.max(0,p.cool-dt);let best=null,bd=1e9;
  const rx=(p.x-p.camX)/28+p.aimX*.42,ry=(p.y-p.camY)/28+p.aimY*.25;
  for(const e of E.enemies){if(e.z<=p.z+1.8||e.z>90)continue;const d=Math.hypot((e.x-p.camX)/e.z-rx,(e.y-p.camY)/e.z-ry);if(d<=e.r/e.z+.125+E.st.lock&&d<bd){bd=d;best=e}}
  p.lock=best;if(!best||p.cool>0||E.phase!=='play')return;
  const tr=E.st.tr;p.side=!p.side;
  const guns=tr.mode==='pair'?[[-1.7,-.05],[1.7,-.05]]:tr.mode==='center'?[[0,-.3]]:tr.mode==='quad'?[[-1,.3],[1,.3],[-1,-.5],[1,-.5]]:[[(p.side?-1:1)*tr.gun,-.1]];
  let tx=best.x,ty=best.y;
  if(best.weak){const wx=best.x+best.weak[0],wy=best.y+best.weak[1];if(Math.hypot(rx-(wx-p.camX)/best.z,ry-(wy-p.camY)/best.z)<=.22){tx=wx;ty=wy}}
  for(const[ox,oy]of guns){
    const x=p.x+ox*Math.cos(p.roll),y=p.y+ox*Math.sin(p.roll)+oy,z=p.z+.85,dx=tx-x,dy=ty-y,dz=best.z-z,l=Math.max(.01,Math.hypot(dx,dy,dz)),v=tr.speed;
    E.shots.push({x,y,z,vx:dx/l*v,vy:dy/l*v,vz:dz/l*v,mine:true,dmg:Math.max(1,Math.round(E.st.dmg*tr.dmg)),size:tr.size,homing:tr.homing?best:null,pierce:tr.pierce,slow:tr.slow,life:tr.homing?1.4:1});
  }
  cue('laser',.5,tr.pitch);
  p.cool=.135*E.st.fire*tr.cool*(p.rapid>0?.52:1)*(p.boostA>0?.85:1);
}

function fly(dt){
  const p=E.p,boosting=p.boostA>0;
  const feel=E.st.tr.agi,follow=ease((boosting?20:15)*feel,dt);p.aimX+=(p.tx-p.aimX)*follow;p.aimY+=(p.ty-p.aimY)*follow;
  const gx=clamp(p.aimX*13.8,-9,9),gy=clamp(.65+p.aimY*9.2,-2.1,3.6);
  const k=(boosting?44:34)*E.st.agi,d=(boosting?7.8:6.8)*Math.sqrt(feel);
  p.vx+=((gx-p.x)*k-p.vx*d)*dt;p.vy+=((gy-p.y)*k-p.vy*d)*dt;
  p.x=clamp(p.x+p.vx*dt,-9,9);p.y=clamp(p.y+p.vy*dt,-2.1,3.6);
  p.z+=(DZ+p.blend*3-p.z)*ease(7.5,dt);
  /* visual lean only; negative roll leans to the right in the renderer */
  p.roll+=(clamp(-p.vx*.052-p.aimX*.22,-.62,.62)-p.roll)*ease(9.5,dt);
  p.pitch+=(clamp(p.vy*.038-p.blend*.14,-.28,.28)-.14-p.pitch)*ease(8,dt);
  p.camX+=(p.x*.62-p.camX)*ease(4.1,dt);p.camY+=(p.y+2.45-p.blend*.28-p.camY)*ease(4.5,dt);
}

function director(dt){
  const c=E.cfg;
  if(c.endless){if(!activeBoss()&&E.t>=E.nextBoss){spawnBoss();E.nextBoss=E.t+60}}
  else if(c.rush&&!E.bossSpawned&&E.t>=.85){spawnBoss();E.bossSpawned=true;E.spawnT=7.5}
  else if(c.hasBoss&&!E.bossSpawned&&E.t>=c.duration*.48){spawnBoss();E.bossSpawned=true;E.spawnT=6.5}
  if(c.obstacles){const open=c.endless||c.hasBoss||c.duration-E.t>6;E.obT-=dt;
    if(open&&E.obT<=0&&E.obstacles.length<3){const v=rand()<.35,off=(rand()-.5)*6;
      E.obstacles.push({x:off,y:v?.8:.5,z:144,bx:off,by:v?1:.5,hw:v?3.4:1.55,hh:v?.95:3.2,amp:v?2.2:4.2,sp:c.breather?1.15:1.55+rand()*.55,ph:rand()*6.28,v,cool:0,hd:1.25});
      E.obT=c.obstacleInt*(c.endless?Math.max(1-(endlessWave()-1)*.06,.62):1)+rand()*1.4}}
  const boss=activeBoss(),max=boss?2:c.endless?Math.min(c.maxEnemies+Math.floor((endlessWave()-1)/2),8):c.maxEnemies;
  E.spawnT-=dt;const allow=c.endless?true:c.hasBoss?!E.bossDown:c.duration-E.t>4;
  if(allow&&(E.spawnT<=0||(!boss&&!E.enemies.length))&&E.enemies.length<max){spawnWave();E.spawnT=boss?6.5:c.spawnInt*(c.endless?Math.max(1-(endlessWave()-1)*.08,.58):1)+rand()*.55}
}

function moveEnemies(frameDt,spd){
  const p=E.p;
  const crash=e=>{if(Math.hypot(e.x-p.x,e.y-p.y)<e.r+1.25){boom(e.x,e.y,p.z,e.kind==='boss');hurt(e.crash,e.x);return true}return false};
  const gone=e=>{const i=E.enemies.indexOf(e);if(i>=0)E.enemies.splice(i,1)};
  for(const e of[...E.enemies]){
    const dt=e.slowT>0?frameDt*.55:frameDt;if(e.slowT>0)e.slowT-=frameDt; /* frozen drones move and aim slowly */
    const px=e.x,py=e.y,pz=e.z,pvx=e.vx,pvz=e.vz;e.age+=dt;e.bob+=dt*e.ws;e.flash=Math.max(0,e.flash-dt*7);
    if(e.kind==='turret'){e.z-=spd*.56*dt;if(e.z>=12&&e.z<=64)telegraph(e,dt,true);if(Math.abs(e.z-p.z)<=1.4){crash(e);gone(e);continue}if(e.z<1.2)gone(e);continue}
    if(!e.retreat&&e.age>=e.stay)e.retreat=true;
    if(e.retreat){
      if(e.id%2===0){e.z-=spd*(e.kind==='interceptor'?1.38:1.15)*dt;e.x+=e.dirX*8.5*dt;e.y+=(e.dirY>0?4.2:-1.8)*dt}else{e.z+=spd*.85*dt;e.x+=e.dirX*11.2*dt;e.y+=5.4*dt}
      if(Math.abs(e.z-p.z)<=1.8&&crash(e)){gone(e);continue}
      if(e.z<1.2||e.z>112||Math.abs(e.x)>28){gone(e);continue}
    }else if(e.state==='overtake'){
      e.z+=(e.kind==='interceptor'?34:26)*dt;e.x+=(e.dirX*5.2+Math.sin(e.bob*1.4)*1.5-e.x)*Math.min(1,dt*3.8);e.y+=(e.ay-e.y)*Math.min(1,dt*3.2);
      if(e.z>=e.hz){e.state='circle';e.orbit=e.dirX>=0?0:3.14159}
    }else{
      let tx,ty,tz=e.hz;
      if(e.state==='circle'||e.pattern==='circle'){e.state='circle';e.orbit+=dt*(e.kind==='interceptor'?1.75:1.25)*(e.id%2===0?1:-1);tx=clamp(e.ax*.45+Math.cos(e.orbit)*e.rad,-8.6,8.6);ty=clamp(e.ay+Math.sin(e.orbit)*(e.wy*1.35+.6),-.6,4.9);tz=clamp(e.hz+Math.sin(e.orbit)*7.5,15.5,40)}
      else if(e.pattern==='swoop'){tx=clamp(e.ax+Math.sin(e.bob)*e.wx*1.25,-8.6,8.6);ty=clamp(e.ay+Math.sin(e.bob*2)*e.wy,-.6,4.9)}
      else if(e.pattern==='flank'){tx=clamp(e.ax+(e.ax>=0?-1:1)*(1-Math.cos(e.bob*.65))*2.6,-8.8,8.8);ty=clamp(e.ay+Math.cos(e.bob)*e.wy,-.4,4.6)}
      else if(e.pattern==='boss'){tx=Math.sin(e.bob)*e.wx;ty=e.ay+Math.cos(e.bob*1.6)*e.wy;e.weakPh+=dt*(1.25+E.cfg.world*.12);e.weak=[Math.sin(e.weakPh*1.35)*2.15,Math.cos(e.weakPh*2)*.55]}
      else{tx=clamp(e.ax+Math.sin(e.bob)*e.wx,-8.6,8.6);ty=clamp(e.ay+Math.cos(e.bob*1.3)*e.wy,-.4,4.9)}
      const rate=e.kind==='interceptor'?5.2:e.kind==='boss'?2.1:3.5;
      e.x+=(tx-e.x)*Math.min(1,dt*rate);e.y+=(ty-e.y)*Math.min(1,dt*rate);e.z+=(tz-e.z)*Math.min(1,dt*(e.kind==='boss'?1.15:2.2));
      if(!E.cfg.tutorial&&e.z>=(e.kind==='boss'?16:14)&&e.z<=(e.kind==='boss'?42:56))telegraph(e,dt,e.kind==='boss');
    }
    if(dt>1e-6){
      e.vx=(e.x-px)/dt;e.vy=(e.y-py)/dt;e.vz=(e.z-pz)/dt;
      /* quadcopters lean the way they accelerate */
      e.bank+=(clamp(Math.atan(((e.vx-pvx)/dt)/GRAV*.5+e.vx*.05),-.8,.8)-e.bank)*Math.min(1,dt*6);
      e.pitch+=(clamp(((e.vz-pvz)/dt)*.01-e.vz*.012,-.5,.5)-e.pitch)*Math.min(1,dt*5);
    }
    if(e.z<1.3)gone(e);
  }
}

function shotsStep(dt){
  const p=E.p;
  for(const s of E.shots){
    const pz=s.z;
    if(s.homing&&E.enemies.includes(s.homing)){const t=s.homing,dx=t.x-s.x,dy=t.y-s.y,dz=t.z-s.z,l=Math.max(.01,Math.hypot(dx,dy,dz)),v=E.st.tr.speed,k=Math.min(1,dt*9);
      s.vx+=(dx/l*v-s.vx)*k;s.vy+=(dy/l*v-s.vy)*k;s.vz+=(dz/l*v-s.vz)*k}
    s.x+=s.vx*dt;s.y+=s.vy*dt;s.z+=s.vz*dt;s.life-=dt;if(s.z>106||s.z<-2)s.life=0;
    if(s.life<=0)continue;
    if(s.mine){for(let i=E.enemies.length-1;i>=0;i--){const e=E.enemies[i];if(s.hits&&s.hits.includes(e.id))continue;const dx=s.x-e.x,dy=s.y-e.y,r=e.r+.95;
      if(Math.abs(s.z-e.z)<4.6&&dx*dx+dy*dy<=r*r){
        const crit=e.weak&&Math.hypot(s.x-e.x-e.weak[0],s.y-e.y-e.weak[1])<=2.25;e.hp-=crit?Math.floor(s.dmg*2.2):s.dmg;e.flash=1;if(s.slow)e.slowT=1.4;sparks(s.x,s.y,s.z,crit?10:5);
        if(crit){E.crits++;p.charge=clamp(p.charge+.055,0,1);pop(s.x,s.y+1.15,s.z,'CRIT!')}
        if(e.hp<=0)destroy(e);else{E.score+=crit?45:15;cue('tick',.4)}
        if(s.pierce)(s.hits||(s.hits=[])).push(e.id);else s.life=0;
        break}}}
    else if(s.z<=p.z+1.1&&pz>=p.z-1.1&&Math.hypot(s.x-p.x,s.y-p.y)<1.85&&p.grace<=0){hurt(s.dmg,s.x);s.life=0}
  }
  E.shots=E.shots.filter(s=>s.life>0);
}

function step(raw){
  if(!E)return;const cdt=clamp(raw,0,.05);if(!cdt)return;
  E.intro=Math.max(0,E.intro-cdt);let dt=cdt;if(E.slow>0){E.slow-=cdt;dt=cdt*.38}
  if(E.hitStop>0){E.hitStop-=cdt;E.shake=Math.max(0,E.shake-cdt*2.2);return}
  const p=E.p,c=E.cfg;
  if(p.boostA>0)p.boostA=Math.max(0,p.boostA-dt);if(p.boostC>0)p.boostC=Math.max(0,p.boostC-dt);
  p.blend+=((p.boostA>0&&E.phase==='play'?1:0)-p.blend)*ease(7.5,dt);
  const spd=speedNow();E.dist+=spd*dt;p.rotor+=dt*47*(1+p.blend*.3);
  for(const k of['flash','hitF','emp','shield','rapid','magnet','grace','rollC'])p[k]=Math.max(0,p[k]-dt*(k==='flash'?2.8:k==='hitF'?2.2:k==='emp'?1.9:1));
  if(p.rollT>0){p.rollT=Math.max(0,p.rollT-dt);p.spin=p.rollT>0?-(1-p.rollT/.44)*6.2832*p.rollDir:0}else p.spin=0;
  E.shake=Math.max(0,E.shake-cdt*2.2);
  for(const q of E.parts){q.life-=dt;q.x+=q.vx*dt;q.y+=q.vy*dt;q.z+=(q.vz-spd*.25)*dt;if(q.g)q.vy-=q.g*dt;if(q.grow)q.size+=q.grow*dt;if(q.y<GY){q.y=GY;q.vy*=-.4}}
  E.parts=E.parts.filter(q=>q.life>0&&q.z>-2);
  for(const q of E.pops){q.life-=dt;q.y+=2.8*dt}E.pops=E.pops.filter(q=>q.life>0);
  for(const q of E.flying)q.t+=dt/.65;E.flying=E.flying.filter(q=>q.t<1);
  for(const w of E.wrecks){w.life-=dt;w.vy-=GRAV*dt*(w.kind==='boss'?.6:1.4);w.x+=w.vx*dt;w.y+=w.vy*dt;w.z+=(w.vz-spd*.3)*dt;w.bank+=w.wr*dt;w.pitch+=w.wp*dt;
    if(w.y<GY+.3){w.y=GY+.3;if(w.vy<-5){boom(w.x,w.y,w.z,false)}w.vy*=-.3;w.vx*=.7;w.wr*=.6;w.wp*=.6}
    if(rand()<dt*14)part({x:w.x,y:w.y,z:w.z,vx:0,vy:2,vz:0,life:.9,size:1.2,c:[.1,.09,.09],grow:2})}
  E.wrecks=E.wrecks.filter(w=>w.life>0&&w.z>0);
  if(E.phase!=='play'){
    E.endT+=cdt;if(E.phase==='lose'){p.vy-=GRAV*dt*1.3;p.y=Math.max(GY+.4,p.y+p.vy*dt);p.x+=p.vx*dt*.3;if(p.y>GY+.5){p.roll+=6*dt;p.pitch+=3*dt;part({x:p.x,y:p.y,z:p.z,vx:0,vy:3,vz:0,life:.8,size:1,c:[.1,.09,.09],grow:2})}}
    return;
  }
  E.t+=dt;p.charge=clamp(p.charge+dt*.032*E.st.tr.emp,0,1);
  if(E.st.regen>0&&p.hp<p.max){E.regen+=E.st.regen*dt;if(E.regen>=1){const h=Math.floor(E.regen);E.regen-=h;p.hp=Math.min(p.max,p.hp+h)}}
  if(E.comboT>0){E.comboT-=dt;if(E.comboT<=0)E.combo=0}
  fly(dt);
  if(!c.tutorial){
    director(dt);
    for(const o of E.obstacles){o.z-=spd*.92*dt;o.ph+=dt*o.sp;o.cool=Math.max(0,o.cool-dt);
      if(o.v)o.y=clamp(o.by+Math.sin(o.ph)*o.amp,-2.2,3.8);else o.x=clamp(o.bx+Math.sin(o.ph)*o.amp,-8.6,8.6);
      if(o.cool<=0&&o.z-o.hd<=p.z+.55&&o.z+o.hd>=p.z-.55&&Math.abs(p.x-o.x)<o.hw+.65&&Math.abs(p.y-o.y)<o.hh+.38){o.cool=.8;sparks(p.x,p.y,p.z,12);p.vx+=(p.x<o.x?-1:1)*7;hurt(20,o.x)}}
    E.obstacles=E.obstacles.filter(o=>o.z+o.hd>=1);
    E.puT-=dt;if(E.puT<=0){powerUp((rand()*2-1)*6.4,clamp(rand()*3-.6,-1.2,3),78+rand()*18);E.puT=11.5+rand()*5}
    for(const u of E.ups){u.ph+=dt*4.5;u.z-=spd*.62*dt;
      if(p.magnet>0&&u.z<36){u.x+=(p.x-u.x)*Math.min(1,dt*4.8);u.y+=(p.y-u.y)*Math.min(1,dt*4.8)}
      if(Math.abs(u.z-p.z)<2.2&&Math.hypot(u.x-p.x,u.y-p.y)<2.4){
        if(u.kind==='shield')p.shield=9;else if(u.kind==='rapid')p.rapid=7;else p.magnet=8.5;
        pop(u.x,u.y+1,u.z,{shield:'SHIELD!',rapid:'RAPID FIRE!',magnet:'2x MAGNET!'}[u.kind]);p.charge=clamp(p.charge+.14,0,1);cue('boost',.6);buzz(20);u.z=-9}}
    E.ups=E.ups.filter(u=>u.z>1.2);
  }
  moveEnemies(dt,spd);
  autoFire(dt);shotsStep(dt);
  if(!c.tutorial&&!c.endless&&(c.hasBoss?E.bossDown&&E.slow<=0:E.t>=c.duration)){
    E.phase='win';E.score+=p.hp*10;p.lock=null;
    E.stars=1+(p.hp>p.max/2)+(E.score>=c.target);E.rank=rankOf(p.hp,p.max,E.score,c.target,E.bestCombo,E.crits);cue('win',1);
  }
}
