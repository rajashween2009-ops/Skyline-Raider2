"use strict";
/* WebGL2 renderer: endless 3D corridor built from chunks, quadcopter meshes, sun shadows, sky and particles. */
const R=(()=>{
const glc=document.getElementById('gl'),gl=glc.getContext('webgl2',{antialias:true,powerPreference:'high-performance'});
if(!gl)return{ok:false,solidsNear:()=>[],render(){}};
const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],mul=(a,s)=>[a[0]*s,a[1]*s,a[2]*s];
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],norm=a=>mul(a,1/(Math.hypot(...a)||1)),cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
function mm(a,b){const o=new Float32Array(16);for(let c=0;c<4;c++)for(let r=0;r<4;r++)o[c*4+r]=a[r]*b[c*4]+a[4+r]*b[c*4+1]+a[8+r]*b[c*4+2]+a[12+r]*b[c*4+3];return o}
function model(p,yaw=0,pitch=0,roll=0,s=1){
  const cy=Math.cos(yaw),sy=Math.sin(yaw),cp=Math.cos(pitch),sp=Math.sin(pitch),cr=Math.cos(roll),sr=Math.sin(roll);
  return new Float32Array([(cy*cr+sy*sp*sr)*s,cp*sr*s,(-sy*cr+cy*sp*sr)*s,0,(-cy*sr+sy*sp*cr)*s,cp*cr*s,(sy*sr+cy*sp*cr)*s,0,sy*cp*s,-sp*s,cy*cp*s,0,p[0],p[1],p[2],1]);
}
const scaled=(p,x,y,z)=>new Float32Array([x,0,0,0,0,y,0,0,0,0,z,0,p[0],p[1],p[2],1]);
function persp(f,a,n,fa){const t=1/Math.tan(f/2);return new Float32Array([t/a,0,0,0,0,t,0,0,0,0,(fa+n)/(n-fa),-1,0,0,2*fa*n/(n-fa),0])}
function ortho(s,n,f){return new Float32Array([1/s,0,0,0,0,1/s,0,0,0,0,-2/(f-n),0,0,0,-(f+n)/(f-n),1])}
function lookAt(e,t,up=[0,1,0]){const z=norm(sub(e,t)),x=norm(cross(up,z)),y=cross(z,x);return{m:new Float32Array([x[0],y[0],z[0],0,x[1],y[1],z[1],0,x[2],y[2],z[2],0,-dot(x,e),-dot(y,e),-dot(z,e),1]),x,y,z}}
function hash(x,y){let h=Math.imul(x|0,374761393)+Math.imul(y|0,668265263)|0;h=Math.imul(h^(h>>>13),1274126177);return((h^(h>>>16))>>>0)/4294967296}
function noise(x,y){const i=Math.floor(x),j=Math.floor(y),f=x-i,g=y-j,u=f*f*(3-2*f),v=g*g*(3-2*g);return lerp(lerp(hash(i,j),hash(i+1,j),u),lerp(hash(i,j+1),hash(i+1,j+1),u),v)}
function fbm(x,y,o=4){let s=0,a=.5;for(let i=0;i<o;i++){s+=a*noise(x,y);x=x*2.03+11.7;y=y*2.03+5.3;a*=.5}return s}
const sm=(a,b,x)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};

const THEMES=[
 {sun:norm([.55,.45,-.7]),sunCol:[3.1,2.35,1.6],amb:[.34,.38,.52],zen:[.10,.26,.55],hor:[.86,.58,.38],fog:.0042,cloud:.45},
 {sun:norm([.35,.5,.79]),sunCol:[.6,.7,1.2],amb:[.20,.17,.38],zen:[.008,.010,.045],hor:[.20,.07,.26],fog:.0055,cloud:.55},
 {sun:norm([-.6,.4,-.7]),sunCol:[2.7,2.2,1.9],amb:[.36,.46,.68],zen:[.07,.22,.55],hor:[.70,.68,.78],fog:.0045,cloud:.55},
 {sun:norm([-.5,.5,.3]),sunCol:[2.9,2.4,1.7],amb:[.36,.46,.60],zen:[.03,.23,.40],hor:[.95,.62,.30],fog:.0035,cloud:.55},
 {sun:norm([.6,.35,-.72]),sunCol:[2.6,2.5,2.7],amb:[.16,.14,.30],zen:[.004,.005,.025],hor:[.09,.04,.20],fog:.0028,cloud:0}];

function Geo(){this.v=[]}
Geo.prototype.tri=function(a,b,c,col,mat){const n=norm(cross(sub(b,a),sub(c,a)));for(const p of[a,b,c])this.v.push(p[0],p[1],p[2],n[0],n[1],n[2],col[0],col[1],col[2],mat)};
Geo.prototype.quad=function(a,b,c,d,col,mat=1){this.tri(a,b,c,col,mat);this.tri(a,c,d,col,mat)};
Geo.prototype.box=function(cx,cy,cz,sx,sy,sz,col,mat=1,ry=0){
  const c=Math.cos(ry),s=Math.sin(ry),p=(x,y,z)=>[cx+(x*sx*c+z*sz*s)/2,cy+y*sy/2,cz+(-x*sx*s+z*sz*c)/2];
  const q=(a,b,d,e)=>this.quad(p(...a),p(...b),p(...d),p(...e),col,mat);
  q([-1,-1,1],[1,-1,1],[1,1,1],[-1,1,1]);q([1,-1,-1],[-1,-1,-1],[-1,1,-1],[1,1,-1]);q([1,-1,1],[1,-1,-1],[1,1,-1],[1,1,1]);q([-1,-1,-1],[-1,-1,1],[-1,1,1],[-1,1,-1]);q([-1,1,1],[1,1,1],[1,1,-1],[-1,1,-1]);q([-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1]);
};
Geo.prototype.cyl=function(x,y,z,r0,r1,h,n,col,mat=1,jit=0){
  const ring=(r,yy,i)=>{const a=(i%n)/n*6.2832,k=1+jit*(hash((i%n)+(x*7|0),(yy*3|0)+(z*5|0))-.5);return[x+Math.cos(a)*r*k,yy,z-Math.sin(a)*r*k]};
  for(let i=0;i<n;i++){const a=ring(r0,y,i),b=ring(r0,y,i+1),c=ring(r1,y+h,i+1),d=ring(r1,y+h,i);this.tri(a,b,c,col,mat);if(r1>0){this.tri(a,c,d,col,mat);this.tri([x,y+h,z],d,c,col,mat)}}
};
function mesh(data){
  const vao=gl.createVertexArray(),buf=gl.createBuffer();gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,buf);
  const f=data instanceof Float32Array?data:new Float32Array(data);gl.bufferData(gl.ARRAY_BUFFER,f,gl.STATIC_DRAW);
  [[0,3,0],[1,3,12],[2,3,24],[3,1,36]].forEach(([l,n,o])=>{gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,n,gl.FLOAT,false,40,o)});
  gl.bindVertexArray(null);return{vao,buf,n:f.length/10};
}
const drop=m=>{gl.deleteBuffer(m.buf);gl.deleteVertexArray(m.vao)};

/* ---------- corridor chunks. d is distance along the route; ground is y=0 here ---------- */
const L=96;
function height(w,x,d){
  const a=Math.abs(x);
  if(w===0){const side=sm(15,34,a),m=fbm(x*.022+3,d*.018,4);return fbm(x*.07,d*.07,3)*1.3*sm(8,16,a)+side*(sm(.42,.48,m)*13+sm(.55,.59,m)*12+sm(.66,.69,m)*9+fbm(x*.09,d*.09,3)*3)}
  if(w===1)return 0;
  if(w===2){const rg=1-Math.abs(fbm(x*.014,d*.011,5)*2-1);return fbm(x*.06,d*.06,3)*1.6*sm(8,16,a)+sm(15,75,a)*(Math.pow(rg,3)*52+a*.12)}
  if(w===3)return sm(22,60,a)*(fbm(x*.02,d*.016,4)*24-5);
  let h=fbm(x*.05,d*.05,3)*2*sm(6,14,a)+sm(30,120,a)*fbm(x*.02,d*.02,4)*26;
  const cs=34,ix=Math.floor(x/cs),id=Math.floor(d/cs);
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++){const gx=ix+i,gd=id+j,r=4+hash(gx,gd+91)*10,cx=(gx+hash(gx,gd))*cs,cd=(gd+hash(gd,gx+7))*cs,q=Math.hypot(x-cx,d-cd)/r;
    if(q<1.5)h+=q<1?-(1-q*q)*r*.22+q*q*q*q*r*.12:r*.12*(1.5-q)*2}
  return h;
}
function buildChunk(w,idx){
  const g=new Geo(),solids=[],d0=idx*L;let s=(idx+1000)*7919+w*104729;
  const rnd=()=>(s=(s*48271)%2147483647)/2147483647;rnd();rnd();
  const xs=[];for(let i=-34;i<=34;i++){const t=i/34;xs.push(Math.sign(t)*(Math.abs(t)*55+Math.pow(Math.abs(t),3)*140))}
  const NZ=40,tv=[];
  /* one height sample per grid point; normals come from the neighbours (5x cheaper than sampling around each point) */
  const H=[];for(let j=-1;j<=NZ+1;j++)H[j+1]=xs.map(x=>height(w,x,d0+j*L/NZ));
  const last=xs.length-1,rows=[];
  for(let j=0;j<=NZ;j++)rows.push(xs.map((x,i)=>{const a=Math.max(i-1,0),b=Math.min(i+1,last),h=H[j+1][i],
    n=norm([(H[j+1][a]-H[j+1][b])/(xs[b]-xs[a]),1,(H[j+2][i]-H[j][i])/(2*L/NZ)]);return[x,h,-(j*L/NZ),n[0],n[1],n[2],1,0,0,0]}));
  for(let j=0;j<NZ;j++)for(let i=0;i<xs.length-1;i++){const a=rows[j][i],b=rows[j][i+1],c=rows[j+1][i],e=rows[j+1][i+1];tv.push(...a,...b,...c,...b,...e,...c)}
  /* z is negative going forward */
  const solid=(x0,x1,z0,z1,top)=>solids.push({x0,x1,d0:d0+z0,d1:d0+z1,top:top+GY,cool:0});
  const at=(d,x)=>height(w,x,d0+d);
  for(let side=-1;side<=1;side+=2){
    for(let d=rnd()*10;d<L;d+=10+rnd()*9){
      const inner=10.8+rnd()*5;
      if(w===0){
        const kind=rnd();
        if(kind<.42){const r=1.6+rnd()*2.2,h=5+rnd()*11,x=side*(inner+r);let y=-.5,rr=r;for(let k=0;k<4;k++){g.cyl(x,y,-d,rr,rr*(.8+rnd()*.25),h/4+.1,9,k%2?[.34,.12,.05]:[.48,.21,.08],1,.35);y+=h/4;rr*=.87}solid(x-r*.85,x+r*.85,d-r,d+r,h)}
        else if(kind<.85){const h=2.2+rnd()*3.2,x=side*(inner+.6),c=[.08,.22,.08],y=at(d,x)-.3;g.cyl(x,y,-d,.42,.36,h,8,c);g.cyl(x,y+h,-d,.36,0,.35,8,c);
          for(const k of[-1,1])if(rnd()<.8){const by=y+h*(.35+rnd()*.25);g.box(x+k*.55,by,-d,1.1,.32,.32,c);g.cyl(x+k*1.05,by-.1,-d,.24,.2,h*.3,7,c)}solid(x-.5,x+.5,d-.5,d+.5,y+h)}
        else{const r=.6+rnd()*1.4,x=side*(inner+r);g.cyl(x,at(d,x)-r*.4,-d,r,r*.4,r*1.2,7,[.32,.14,.07],1,.7)}
      }else if(w===1){
        const wd=7+rnd()*7,dp=7+rnd()*5,h=9+Math.pow(rnd(),2)*30,x=side*(inner+1.5+wd/2),t=.05+rnd()*.07,col=[t,t*1.05,t*1.4],neon=[[.1,1.7,1.9],[1.9,.2,1.3],[1.9,.9,.1]][rnd()*3|0];
        g.box(x,h/2,-d,wd,h,dp,col,2);g.box(x,h+.2,-d,wd+.3,.4,dp+.3,neon,3);
        if(rnd()<.5)g.box(x-side*(wd/2+.15),3+rnd()*(h-6),-d,.2,2+rnd()*3,.9,neon,3);
        if(h>26){g.box(x,h+3,-d,.4,6,.4,[.1,.1,.12]);g.box(x,h+6.2,-d,.7,.7,.7,[2.5,.1,.1],3)}
        solid(x-wd/2,x+wd/2,d-dp/2,d+dp/2,h);
      }else if(w===2){
        if(rnd()<.75){const h=4+rnd()*7,r=h*.27,x=side*(inner+r),y=at(d,x)-.4;g.cyl(x,y,-d,.3,.26,h*.3,6,[.12,.07,.04]);
          for(let l=0;l<3;l++){const yy=y+h*(.18+l*.24),rr=r*(1-l*.22);g.cyl(x,yy,-d,rr,0,h*.38,9,[.025,.10,.07]);g.cyl(x,yy+h*.2,-d,rr*.52,0,h*.19,9,[.68,.75,.85])}solid(x-r*.55,x+r*.55,d-r*.55,d+r*.55,y+h)}
        else{const h=3+rnd()*7,r=1+rnd()*1.6,x=side*(inner+r);g.cyl(x,-.5,-d,r,r*.25,h,6,[.25,.55,.85],1,.5);solid(x-r*.7,x+r*.7,d-r,d+r,h)}
      }else if(w===3){
        const k=rnd();
        if(k<.3){const x=side*(inner+.5);g.cyl(x,0,-d,.16,.12,6.5,6,[.2,.22,.25]);g.box(x-side*1,6.5,-d,2.2,.18,.3,[.2,.22,.25]);g.box(x-side*1.9,6.35,-d,.7,.14,.45,[2.2,1.7,.8],3);solid(x-.3,x+.3,d-.3,d+.3,6.6)}
        else if(k<.75){const x=side*(inner+2+rnd()*6),h=2.5+rnd()*3,y=at(d,x)-.2;g.cyl(x,y,-d,.3,.24,h*.45,6,[.2,.1,.05]);g.cyl(x,y+h*.35,-d,h*.34,h*.22,h*.4,9,[.10,.28,.07],1,.4);g.cyl(x,y+h*.75,-d,h*.22,0,h*.35,9,[.13,.34,.08],1,.4);solid(x-h*.28,x+h*.28,d-h*.28,d+h*.28,y+h)}
        else{const wd=5+rnd()*5,h=3+rnd()*9,x=side*(inner+5+wd/2);g.box(x,h/2,-d,wd,h,6,[.55,.42,.3],2);g.box(x,h+.2,-d,wd+.4,.4,6.4,[.45,.1,.05]);solid(x-wd/2,x+wd/2,d-3,d+3,h)}
      }else{
        const k=rnd();
        if(k<.35){const h=5+rnd()*9,x=side*(inner+1),y=at(d,x)-.5;g.box(x,y+h/2,-d,1.4,h,1.4,[.04,.04,.07],1,rnd());g.box(x,y+h+.3,-d,.5,.5,.5,[.4,2.2,1.3],3,.8);solid(x-.8,x+.8,d-.8,d+.8,y+h)}
        else if(k<.7){const r=.8+rnd()*2.2,x=side*(inner+r);g.cyl(x,at(d,x)-r*.5,-d,r,r*.35,r*1.3,7,[.14,.13,.2],1,.8)}
        else{const x=side*(12+rnd()*24),y=6+rnd()*18,r=1+rnd()*3,c=[.17,.15,.19];g.cyl(x,y,-d,r*.4,r,r*.7,8,c,1,.8);g.cyl(x,y+r*.7,-d,r,r*.35,r*.8,8,c,1,.8);g.cyl(x,y,-d,r*.4,0,-r*.7,8,c,1,.8)}
      }
    }
  }
  if(w===0&&hash(idx,5)<.3){/* natural rock arch high over the route */const d=L*.5;for(let i=0;i<=12;i++){const a=i/12*3.1416;g.cyl(Math.cos(a)*17,Math.sin(a)*15-2,-d,2.6,2.3,3.4,7,i%2?[.36,.13,.05]:[.48,.21,.08],1,.6)}}
  if(w===3&&idx%2===0){const d=L*.4;for(const k of[-1,1])g.box(k*12,6,-d,1,12,1,[.6,.1,.04]);g.box(0,12,-d,25,1.1,1.1,[.6,.1,.04]);g.box(0,10.9,-d+.1,9,1.5,.2,[.02,.16,.08])}
  if(w===1&&idx%3===0){const d=L*.6;for(const k of[-1,1])g.box(k*11.5,6,-d,.8,12,.8,[.08,.08,.12]);g.box(0,12,-d,23.8,.5,.8,[1.9,.2,1.3],3)}
  return{terrain:mesh(tv),props:mesh(g.v),solids};
}
let chunks=new Map(),curWorld=-1;
function chunk(w,i){
  if(w!==curWorld){for(const c of chunks.values()){drop(c.terrain);drop(c.props)}chunks=new Map();curWorld=w}
  let c=chunks.get(i);if(!c){c=buildChunk(w,i);chunks.set(i,c)}return c;
}
function solidsNear(w,d){const i=Math.floor(d/L);return[...chunk(w,i).solids,...chunk(w,i+1).solids,...(i>0?chunk(w,i-1).solids:[])]}

/* ---------- drones ---------- */
/* enemy drones: a plain frame with any number of arms (nose points to -z) */
function droneGeo(body,accent,led,arms){
  const g=new Geo(),dark=[.03,.03,.035],metal=[.35,.37,.4];
  g.box(0,0,.02,.34,.13,.52,body);g.box(0,.085,.04,.24,.07,.34,dark);g.box(0,.13,.08,.16,.03,.2,accent);g.box(0,.02,-.3,.22,.09,.14,body);g.box(0,-.11,-.27,.15,.13,.13,dark);g.box(0,-.11,-.345,.08,.08,.03,[.05,.25,.5]);g.box(0,-.09,.02,.2,.06,.24,metal);
  const pos=[];
  for(let i=0;i<arms;i++){const a=(i+.5)/arms*6.2832,x=Math.sin(a)*.6,z=Math.cos(a)*.6;pos.push([x,0,z,1]);g.box(x/2,0,z/2,.075,.05,.6,dark,1,a);g.cyl(x,-.05,z,.085,.085,.13,10,metal);g.cyl(x,.08,z,.03,.02,.05,6,dark);g.box(x,-.08,z,.08,.05,.08,z<0?led:accent,3)}
  for(const s of[-1,1]){g.box(s*.2,-.2,.02,.03,.2,.03,dark);g.box(s*.24,-.3,.02,.035,.035,.52,dark);g.box(s*.11,-.06,-.42,.035,.035,.26,metal)}
  return{body:mesh(g.v),pos};
}
/* store drones: each is built from scratch with its own body, rotor layout and landing gear */
const DARK=[.03,.03,.035],METAL=[.35,.37,.4];
function parts(){
  const g=new Geo(),pos=[];
  const beam=(x0,z0,x1,z1,y,w,h,col,mat=1)=>g.box((x0+x1)/2,y,(z0+z1)/2,w,h,Math.hypot(x1-x0,z1-z0),col,mat,Math.atan2(x1-x0,z1-z0));
  const rotor=(x,y,z,r=1,motor=METAL)=>{pos.push([x,y,z,r]);g.cyl(x,y-.05,z,.085*r,.085*r,.13,10,motor);g.cyl(x,y+.08,z,.03,.02,.05,6,DARK)};
  const guard=(x,y,z,R,col,mat=1)=>{for(let i=0;i<16;i++){const a=i/16*6.2832,b=(i+1)/16*6.2832;beam(x+Math.cos(a)*R,z+Math.sin(a)*R,x+Math.cos(b)*R,z+Math.sin(b)*R,y,.03,.06,col,mat)}};
  /* a pointed nose or tail: four faces from a rectangle to one point */
  const spike=(x,y,z,w,h,len,col)=>{const a=[x-w/2,y-h/2,z],b=[x+w/2,y-h/2,z],c=[x+w/2,y+h/2,z],d=[x-w/2,y+h/2,z],t=[x,y,z-len],f=len>0?[[b,a],[c,b],[d,c],[a,d]]:[[a,b],[b,c],[c,d],[d,a]];for(const[p,q]of f)g.tri(p,q,t,col,1)};
  /* a flat plate with any outline, given as [x,z] points in order around it */
  const plate=(pts,y,th,col)=>{const up=p=>[p[0],y+th/2,p[1]],dn=p=>[p[0],y-th/2,p[1]];
    let area=0;pts.forEach((p,i)=>{const q=pts[(i+1)%pts.length];area+=p[0]*q[1]-q[0]*p[1]});const o=area<0?pts:[...pts].reverse();
    for(let i=1;i<o.length-1;i++){g.tri(up(o[0]),up(o[i]),up(o[i+1]),col,1);g.tri(dn(o[0]),dn(o[i+1]),dn(o[i]),col,1)}
    o.forEach((p,i)=>{const q=o[(i+1)%o.length];g.quad(up(p),dn(p),dn(q),up(q),col,1)})};
  return{g,pos,beam,rotor,guard,spike,plate,done:()=>({body:mesh(g.v),pos})};
}
const FRAMES={
  /* round camera drone on an X of four arms */
  vanguard(body,accent,led){const{g,beam,rotor,spike,done}=parts();
    g.box(0,0,0,.36,.14,.5,body);g.cyl(0,.07,0,.19,.07,.11,12,body);g.box(0,.19,0,.09,.03,.14,accent);spike(0,0,-.25,.36,.14,.14,body);
    g.box(0,-.13,-.24,.17,.14,.14,DARK);g.box(0,-.13,-.32,.09,.09,.03,[.05,.3,.6],3);
    for(const x of[-1,1])for(const z of[-1,1]){beam(x*.1,z*.14,x*.5,z*.48,0,.08,.05,DARK);rotor(x*.5,0,z*.48);g.box(x*.5,-.08,z*.48,.08,.05,.08,z<0?led:accent,3)}
    for(const s of[-1,1]){g.box(s*.19,-.19,0,.03,.22,.03,DARK);g.box(s*.23,-.3,0,.035,.035,.56,DARK)}
    return done()},
  /* long dart with three rotors: two in front, one at the tail */
  solar_viper(body,accent,led){const{g,beam,rotor,spike,done}=parts();
    g.box(0,0,0,.2,.13,.8,body);spike(0,0,-.4,.2,.13,.62,accent);spike(0,0,.4,.2,.13,-.16,body);spike(0,.065,.1,.14,.08,.34,[.05,.2,.3]);g.box(0,.09,.21,.14,.07,.22,[.05,.2,.3]);
    for(const s of[-1,1]){beam(s*.08,.08,s*.66,-.2,0,.07,.045,DARK);rotor(s*.66,0,-.2,1.18);g.box(s*.66,-.085,-.2,.09,.05,.09,led,3);
      beam(s*.09,.28,s*.36,.62,.05,.12,.025,accent);g.box(s*.14,.17,.36,.03,.24,.18,body,1,s*.25);g.box(s*.14,-.13,-.12,.03,.18,.03,DARK);g.box(s*.15,-.22,-.02,.03,.03,.4,DARK)}
    beam(0,.34,0,.72,0,.06,.045,DARK);rotor(0,0,.74,1.05);g.box(0,-.08,.74,.09,.05,.09,led,3);g.box(0,0,.47,.1,.07,.06,led,3);
    return done()},
  /* flat forward-swept wing with four ringed fans and no skids */
  neon_phantom(body,accent,led){const{g,beam,rotor,guard,spike,plate,done}=parts(),P=[.11,.04,.2];
    for(const s of[-1,1]){plate([[0,-.2],[s*1.16,-.72],[s*1.12,-.38],[s*.16,.4],[0,.34]],0,.07,body);beam(s*.05,-.2,s*1.14,-.69,.045,.035,.025,led,3);beam(s*.2,.38,s*1.08,-.34,.045,.02,.02,accent,3);
      for(const[x,z,r]of[[.64,-.26,.8],[.25,.18,.7]]){rotor(s*x,.03,z,r,DARK);guard(s*x,.14,z,.31*r,accent,3)}
      g.box(s*1.13,.11,-.58,.035,.24,.22,accent);g.box(s*.14,-.13,.24,.025,.18,.22,P)}
    g.box(0,.06,.02,.3,.1,.5,P);spike(0,.06,-.23,.3,.1,.36,P);g.box(0,.125,-.02,.13,.04,.24,led,3);
    return done()},
  /* armoured gunship: two booms, six guarded rotors */
  frost_edge(body,accent,led){const{g,beam,rotor,guard,spike,done}=parts(),steel=[.2,.3,.42];
    g.box(0,0,0,.52,.24,.66,body);g.box(0,.16,.02,.34,.1,.4,accent);spike(0,0,-.33,.52,.24,.2,steel);g.box(0,.22,-.08,.2,.04,.14,[.05,.15,.25]);
    g.box(0,-.16,-.3,.1,.1,.62,METAL);g.box(0,-.16,-.63,.14,.14,.08,led,3);
    for(const s of[-1,1]){g.box(s*.37,0,.05,.17,.17,1.5,steel);spike(s*.37,0,-.7,.17,.17,.22,accent);g.box(s*.37,0,.82,.11,.11,.05,led,3);g.box(s*.37,.25,.72,.04,.34,.24,accent);
      for(const[x,z]of[[.78,-.58],[.9,.02],[.78,.62]]){beam(s*.37,z*.75,s*x,z,.02,.09,.07,DARK);rotor(s*x,.03,z,.92,body);guard(s*x,.1,z,.3,body)}
      g.box(s*.37,-.19,-.3,.05,.22,.06,DARK);g.box(s*.37,-.19,.4,.05,.22,.06,DARK);g.box(s*.4,-.31,.05,.1,.05,1.1,steel)}
    g.box(0,.42,.74,.78,.035,.18,body);
    return done()},
  /* crescent with horns forward, five rotors and a plasma core between them */
  venom_pulse(body,accent,led){const{g,beam,rotor,spike,plate,done}=parts(),N=14,A=2.15,pt=(i,r)=>{const a=-A+2*A*i/N;return[Math.sin(a)*r,Math.cos(a)*r*.78]};
    for(let i=0;i<N;i++){const t=Math.abs(i+.5-N/2)/(N/2),w=.26-t*.15;plate([pt(i,.86+w/2),pt(i+1,.86+w/2),pt(i+1,.86-w/2),pt(i,.86-w/2)],0,.1-t*.05,i%2?body:[.05,.16,.09]);
      const u=pt(i,.86),v=pt(i+1,.86);beam(u[0],u[1],v[0],v[1],.065,.03,.02,led,3)}
    for(const i of[0,N]){const[x,z]=pt(i,.86);spike(x,0,z,.1,.06,.26,accent)}
    for(const i of[0,3.5,7,10.5,14]){const[x,z]=pt(i,.86);rotor(x,.07,z,.9,accent);beam(x*.25,z*.25,x,z,-.02,.06,.04,DARK)}
    g.cyl(0,-.08,0,.13,.24,.1,10,body);g.cyl(0,.02,0,.24,.1,.14,10,accent);
    g.cyl(0,-.1,-.34,.02,.13,.12,10,led,3);g.cyl(0,.02,-.34,.13,.02,.12,10,led,3);g.box(0,-.02,-.17,.08,.04,.22,METAL);
    for(const s of[-1,1]){g.box(s*.17,-.17,.04,.03,.2,.03,DARK);g.box(s*.19,-.27,.04,.035,.035,.4,DARK)}
    return done()},
  /* arrow body, four arms with a rotor above and below each, and four tall fins */
  crimson_apex(body,accent,led){const{g,beam,rotor,spike,done}=parts();
    g.box(0,0,.05,.32,.2,.66,body);spike(0,0,-.28,.32,.2,.56,body);spike(0,0,-.72,.06,.05,.3,accent);g.box(0,.12,-.02,.16,.05,.34,accent);spike(0,.14,-.19,.16,.04,.22,[.06,.06,.1]);
    for(const x of[-1,1]){g.box(x*.09,0,.41,.1,.1,.08,led,3);for(const z of[-1,1]){
      beam(x*.12,z*.18,x*.66,z*.62,0,.13,.08,body);beam(x*.2,z*.24,x*.6,z*.57,.05,.04,.025,accent);
      rotor(x*.66,.04,z*.62,1.05,accent);rotor(x*.66,-.24,z*.62,1.05,DARK);
      g.box(x*.3,.25,z*.3,.04,.4,.2,accent,1,x*z*.75);g.box(x*.3,.47,z*.3,.055,.05,.11,led,3,x*z*.75)}
      g.box(x*.22,-.3,.04,.04,.4,.05,DARK);g.box(x*.26,-.5,.04,.045,.045,.7,DARK)}
    return done()}
};
const bg=new Geo();bg.box(.14,0,0,.27,.008,.05,[.09,.09,.1]);bg.box(-.14,0,0,.27,.008,.05,[.09,.09,.1]);bg.box(.26,.002,0,.03,.009,.052,[.9,.6,.1]);bg.box(-.26,.002,0,.03,.009,.052,[.9,.6,.1]);
const blade=mesh(bg.v);
const dg=new Geo();for(let i=0;i<20;i++){const a=i/20*6.2832,b=(i+1)/20*6.2832;dg.tri([0,0,0],[Math.cos(a)*.29,0,-Math.sin(a)*.29],[Math.cos(b)*.29,0,-Math.sin(b)*.29],[.5,.55,.6],4)}
const disc=mesh(dg.v);
const simple=f=>{const g=new Geo();f(g);return mesh(g.v)};
const boltMesh=simple(g=>g.box(0,0,0,.12,.12,2.4,[1,1,1],5));
const orb=simple(g=>{g.cyl(0,-.3,0,0,.3,.3,8,[3,.5,.12],3);g.cyl(0,0,0,.3,0,.3,8,[3,.5,.12],3)});
const cube=simple(g=>g.box(0,0,0,1,1,1,[.05,.05,.07]));
const stripe=simple(g=>g.box(0,0,0,1,1,1,[2.6,.35,.2],3));
const cubeI=simple(g=>g.box(0,0,0,1,1,1,[.35,.7,1]));
const ring=(col)=>simple(g=>{for(let i=0;i<16;i++){const a=i/16*6.2832;g.box(Math.cos(a)*1.1,Math.sin(a)*1.1,0,.34,.34,.34,col,3)}g.box(0,0,0,.6,.6,.6,col,3)});
const RINGS={shield:ring([.2,1.4,2.4]),rapid:ring([2.4,.5,.15]),magnet:ring([2.2,1.6,.1])};
const turret=simple(g=>{g.cyl(0,-1.65,0,1.5,1.2,.7,10,[.2,.16,.13]);g.cyl(0,-.95,0,.5,.5,.8,8,[.1,.09,.09]);g.cyl(0,-.15,0,1,.55,.8,8,[.3,.24,.2]);for(const s of[-.35,.35])g.box(s,.15,-1,.2,.2,1.5,[.05,.05,.05]);g.box(0,.72,0,.3,.2,.3,[2.5,.3,.1],3)});
const carMesh=[[.55,.05,.03],[.03,.14,.4],[.8,.55,.05],[.6,.62,.65]].map(c=>simple(g=>{g.box(0,.55,0,1.8,.6,3.8,c);g.box(0,1.05,.2,1.6,.5,1.9,[.05,.08,.12]);for(const x of[-.9,.9])for(const z of[-1.2,1.2])g.box(x,.3,z,.3,.6,.7,[.02,.02,.02]);for(const x of[-.6,.6])g.box(x,.6,1.92,.35,.2,.05,[2,.15,.1],3)}));
const playerModels={};
function playerModel(k){return playerModels[k.id]||(playerModels[k.id]=FRAMES[k.id](k.body,k.accent,k.laser.map(v=>v*2.2)))}
const ENEMY={scout:droneGeo([.10,.02,.02],[.7,.03,.02],[2.5,.1,.05],4),interceptor:droneGeo([.16,.07,.02],[1,.45,.02],[2.5,1.2,.05],6),turret:null,
  boss:[[.07,.04,.05],[.05,.03,.10],[.08,.15,.22],[.3,.06,.04],[.05,.08,.08]].map((b,i)=>droneGeo(b,[[1,.08,.05],[1,.1,.6],[.3,.8,1],[1,.7,.1],[.2,1,.5]][i],[[2.5,.3,.2],[2.4,.2,1.6],[.6,1.8,2.4],[2.4,1.6,.2],[.3,2.4,1.2]][i],8))};

/* ---------- shaders ---------- */
function prog(vs,fs){const p=gl.createProgram();for(const[t,s]of[[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]){const sh=gl.createShader(t);gl.shaderSource(sh,'#version 300 es\nprecision highp float;\n'+s);gl.compileShader(sh);if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(sh));gl.attachShader(p,sh)}
  gl.linkProgram(p);if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p));
  const u={};for(let i=gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS)-1;i>=0;i--){const n=gl.getActiveUniform(p,i).name;u[n]=gl.getUniformLocation(p,n)}return{p,u}}
const COMMON=`
uniform vec3 sun,sunCol,amb,zen,hor,eye;uniform float fogK,cloud,time,theme,scroll;
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y);}
float fb(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.03+17.1;a*=.5;}return s;}
vec3 skyBase(vec3 d){float y=max(d.y,0.);vec3 c=mix(hor,zen,pow(y,.45));float s=max(dot(d,sun),0.);return c+sunCol*(pow(s,8.)*.09+pow(s,64.)*.12);}
vec3 sky(vec3 d){vec3 c=skyBase(d);float s=max(dot(d,sun),0.);c+=sunCol*smoothstep(.9994,.9997,s)*4.;
  if((theme==1.||theme==4.)&&d.y>-.02){vec2 q=d.xz/(d.y+.6)*220.;float st=step(theme==4.?.99:.996,h21(floor(q)));c+=st*smoothstep(0.,.3,d.y+.05)*vec3(.9);}
  if(theme==4.){vec2 q=d.xy*2.3+vec2(4.,1.);float n=fb(q+fb(q*1.7));c+=mix(vec3(.02,.30,.38),vec3(.45,.08,.30),fb(q*.7+9.))*smoothstep(.45,.85,n)*.6;
    vec3 pc=normalize(vec3(-.45,.3,-.84));vec3 o=d-pc;float r=length(o)/.2;
    if(r<1.){vec3 n3=normalize(vec3(o.x/.2,o.y/.2,sqrt(max(1.-r*r,0.))));vec3 alb=mix(vec3(.75,.35,.12),vec3(.25,.4,.65),smoothstep(-.3,.6,sin(n3.y*11.+fb(n3.xy*3.)*3.)));c=alb*(max(dot(n3,normalize(vec3(.7,.35,.6))),0.)*1.3+.03);}
    vec2 rg=vec2(dot(o,vec3(.96,.22,.15)),dot(o,vec3(-.2,.97,.0))*3.6);float rr=length(rg)/.2;if(rr>1.35&&rr<2.1&&(r>1.||rg.y<0.))c=mix(c,vec3(.6,.5,.4),.75*(.5+.5*sin(rr*40.)));}
  if(cloud>0.&&d.y>.015){vec2 q=d.xz/(d.y+.09)*1.3+vec2(time*.006,scroll*.0006);float m=smoothstep(1.-cloud,1.-cloud+.32,fb(q)+fb(q*3.1)*.25-.1);
    vec3 cc=mix(hor*1.15,sunCol*.45+amb,fb(q*1.7+4.));if(theme==1.)cc=vec3(.09,.05,.14);c=mix(c,cc,m*smoothstep(.015,.16,d.y)*.9);}
  return c;}
vec3 finish(vec3 c){c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(1./2.2));}`;
const scene=prog(`
layout(location=0) in vec3 p;layout(location=1) in vec3 n;layout(location=2) in vec3 c;layout(location=3) in float m;
uniform mat4 vp,M,lvp;out vec3 wp,wn,col,op;out float mat;out vec4 lp;
void main(){vec4 w=M*vec4(p,1.);wp=w.xyz;wn=mat3(M)*n;col=c;mat=m;op=p;lp=lvp*vec4(wp+normalize(wn)*.05,1.);gl_Position=vp*w;}`,
`in vec3 wp,wn,col,op;in float mat;in vec4 lp;out vec4 o;uniform highp sampler2DShadow sm;uniform float tint,px,soft;uniform vec3 bolt;`+COMMON+`
float shadow(){vec3 q=lp.xyz/lp.w*.5+.5;if(q.x<0.||q.x>1.||q.y<0.||q.y>1.||q.z>1.)return 1.;float s=0.;
  float e=max(abs(q.x-.5),abs(q.y-.5))*2.;if(soft<.5)return mix(texture(sm,vec3(q.xy,q.z-.0015)),1.,smoothstep(.8,1.,e));
  for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++)s+=texture(sm,vec3(q.xy+vec2(i,j)*px,q.z-.0015));
  return mix(s/9.,1.,smoothstep(.8,1.,e));}
void main(){
  vec3 N=normalize(wn),alb=col,emit=vec3(0),V=normalize(eye-wp);float dist=length(eye-wp),spec=.04,gloss=16.;
  vec2 g=vec2(wp.x,wp.z-scroll);
  if(mat<.5){
    float near=1.-smoothstep(40.,160.,dist),n1=fb(g*.06),n2=fb(g*.6),slope=1.-N.y;vec2 q=g*.45,e=vec2(.35,0);
    if(theme!=1.)N=normalize(N+vec3(fb(q)-fb(q+e),0.,fb(q)-fb(q+e.yx))*near*2.);
    if(theme==0.){
      float band=vn(vec2(wp.y*.75+n1*2.,3.))*.65+vn(vec2(wp.y*2.6,9.))*.35;
      vec3 sand=mix(vec3(.50,.26,.11),vec3(.68,.43,.20),n1)*(.82+.36*n2);sand*=1.+.08*sin(g.x*2.1+g.y*.5+n1*14.)*near;
      vec3 rock=mix(vec3(.20,.055,.025),vec3(.58,.26,.10),band)*(.8+.4*n2);alb=mix(sand,rock,smoothstep(.08,.26,slope));
      alb=mix(alb,vec3(.10,.12,.045),smoothstep(.67,.76,fb(g*.22+31.))*(1.-smoothstep(.03,.1,slope))*.7);
    }else if(theme==1.){
      float ax=abs(wp.x);alb=vec3(.035,.038,.052)*(.8+.4*n2);spec=.35;gloss=50.;
      if(ax>10.){alb=vec3(.07,.065,.085)*(.85+.3*n2)*(1.-.3*step(.92,fract(g.x*.5)));spec=.05;}
      emit+=vec3(1.1,.75,.15)*step(abs(ax-.2),.09)*.6+vec3(.8)*step(abs(ax-5.),.09)*step(.5,fract(g.y*.14))*.45+vec3(.1,.9,1.1)*step(abs(ax-10.),.14)*.8;
      emit+=vec3(.55,.1,.8)*step(.985,fract(g.y/24.))*step(ax,10.)*.25;
    }else if(theme==2.){
      vec3 rock=mix(vec3(.055,.06,.075),vec3(.19,.17,.17),fb(vec2((g.x+g.y)*.14,wp.y*.45)))*(.8+.4*n2);
      vec3 snow=vec3(.76,.82,.93)*(.9+.14*n1);alb=mix(snow,rock,smoothstep(.20,.36,slope+(n2-.5)*.3));spec=.12;gloss=32.;
      if(abs(wp.x+sin(g.y*.02)*6.)<3.6+n1*2.&&wp.y<2.){alb=mix(vec3(.10,.30,.45),vec3(.4,.6,.75),smoothstep(.45,.75,fb(g*.35)));spec=.8;gloss=120.;N=vec3(0,1,0);}
    }else if(theme==3.){
      float ax=abs(wp.x);
      alb=mix(vec3(.08,.19,.04),vec3(.22,.30,.07),n1)*(.8+.4*n2);
      if(ax<11.){alb=vec3(.055,.06,.07)*(.85+.3*n2);spec=.15;gloss=30.;alb=mix(alb,vec3(.85,.6,.08),step(abs(ax-.22),.1));alb=mix(alb,vec3(.8),step(abs(ax-5.2),.1)*step(.5,fract(g.y*.12))+step(abs(ax-10.2),.14));}
      else if(ax<13.)alb=vec3(.28,.26,.23)*(.85+.3*n2);
    }else{
      alb=mix(vec3(.11,.10,.17),vec3(.27,.25,.35),n1)*(.75+.5*n2);
      float cr=step(.93,fb(g*.11+5.)+fb(g*.5)*.2);emit+=vec3(.05,.5,.4)*cr*.35;
      emit+=vec3(.1,.7,.9)*step(abs(abs(wp.x)-11.),.1)*step(.6,fract(g.y*.1))*.6;
    }
  }else if(mat>1.5&&mat<2.5){
    spec=.35;gloss=60.;
    if(abs(N.y)<.5){vec2 q=vec2(abs(N.x)>.5?g.y:g.x,wp.y);vec2 c=floor(q/vec2(1.7,2.2)),f=fract(q/vec2(1.7,2.2));
      float win=step(.16,f.x)*step(f.x,.84)*step(.24,f.y)*step(f.y,.8),r=h21(mod(c,97.));
      vec3 lc=r>.86?vec3(.25,.9,1.25):r>.8?vec3(1.25,.3,.85):vec3(1.2,.78,.38);
      if(theme==1.)emit=lc*win*step(.55,r)*(.45+.6*h21(c*1.7));alb=mix(alb,vec3(.02,.04,.07),win);}
  }else if(mat>2.5&&mat<3.5){emit=col;alb=vec3(0);}
  else if(mat>3.5&&mat<4.5){o=vec4(finish(col*(amb+sunCol*.25)),.22);return;}
  else if(mat>4.5){o=vec4(finish(tint<.5?bolt:vec3(3.,.45,.1)),1.);return;}
  else{alb*=.92+.16*vn(op.xz*(length(op)<2.?40.:1.3)+op.y*2.);if(length(col)>.6){spec=.35;gloss=48.;}else spec=.12;}
  float nl=max(dot(N,sun),0.),sh=shadow();
  vec3 c=alb*(sunCol*nl*sh+amb*(.6+.4*N.y)+hor*max(-N.y,0.)*.2);
  c+=sunCol*pow(max(dot(N,normalize(sun+V)),0.),gloss)*spec*sh*step(0.,dot(N,sun));
  if(theme==1.)c+=alb*vec3(.55,.18,.7)*(1.-smoothstep(0.,14.,wp.y))*.9;
  if(tint>1.5)emit+=vec3(1.3);
  c+=emit;
  vec3 d=-V;float fg=(1.-exp(-max(dist-12.,0.)*fogK*(1.-.4*smoothstep(8.,45.,wp.y))))*(mat>2.5&&mat<3.5?.6:1.);
  o=vec4(finish(mix(c,skyBase(normalize(vec3(d.x,max(d.y,.03),d.z))),fg)),1.);
}`);
const depth=prog(`layout(location=0) in vec3 p;uniform mat4 lvp,M;void main(){gl_Position=lvp*M*vec4(p,1.);}`,`void main(){}`);
const skyP=prog(`out vec2 uv;void main(){uv=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(uv,.9999,1.);}`,
`in vec2 uv;out vec4 o;uniform vec3 cx,cy,cz;`+COMMON+`void main(){vec3 d=normalize(cx*uv.x+cy*uv.y-cz);o=vec4(finish(sky(d)),1.);}`);
const pts=prog(`layout(location=0) in vec3 p;layout(location=1) in vec4 c;layout(location=2) in float s;uniform mat4 vp;uniform float scale;out vec4 col;
void main(){col=c;gl_Position=vp*vec4(p,1.);gl_PointSize=clamp(s*scale/gl_Position.w,1.,300.);}`,
`in vec4 col;out vec4 o;void main(){float r=length(gl_PointCoord-.5)*2.;o=vec4(col.rgb,col.a*(1.-smoothstep(.2,1.,r)));}`);
const ptVao=gl.createVertexArray(),ptBuf=gl.createBuffer();gl.bindVertexArray(ptVao);gl.bindBuffer(gl.ARRAY_BUFFER,ptBuf);
[[0,3,0],[1,4,12],[2,1,28]].forEach(([l,n,o])=>{gl.enableVertexAttribArray(l);gl.vertexAttribPointer(l,n,gl.FLOAT,false,32,o)});gl.bindVertexArray(null);
const SM=matchMedia('(pointer:coarse)').matches?1024:2048;
const smTex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,smTex);gl.texStorage2D(gl.TEXTURE_2D,1,gl.DEPTH_COMPONENT24,SM,SM);
for(const[k,v]of[[gl.TEXTURE_MIN_FILTER,gl.LINEAR],[gl.TEXTURE_MAG_FILTER,gl.LINEAR],[gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE],[gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE],[gl.TEXTURE_COMPARE_MODE,gl.COMPARE_REF_TO_TEXTURE]])gl.texParameteri(gl.TEXTURE_2D,k,v);
const fbo=gl.createFramebuffer();gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.TEXTURE_2D,smTex,0);gl.bindFramebuffer(gl.FRAMEBUFFER,null);

/* ---------- frame ---------- */
let VP=new Float32Array(16),scaleRes=1;const I=model([0,0,0]);
const pos=(x,y,z)=>[x,y-GY,-z];
const amb=[];for(let i=0;i<90;i++)amb.push([Math.random(),Math.random(),Math.random()]);
/* menu: the chosen drone hovers while the world scrolls past */
function render(view){
  const high=P.hq,dpr=Math.min(devicePixelRatio||1,high?1.6:1.15)*scaleRes,W=view.size?view.size[0]:Math.round(APP.w*dpr),H=view.size?view.size[1]:Math.round(APP.h*dpr);
  if(glc.width!==W||glc.height!==H){glc.width=W;glc.height=H}
  const G=view.game,w=view.world,T=THEMES[w],t=performance.now()/1000,p=G?G.p:null;
  const dist=G?G.dist:view.dist,asp=W/H,fov=(asp<1?78:58)*Math.PI/180+(p?p.blend*.14:0);
  let eye,target,up=[0,1,0];
  if(G){
    const s=G.shake*G.shake*.5,sx=(Math.random()-.5)*s,sy=(Math.random()-.5)*s,cx=asp<1?p.x*.9:p.camX;
    eye=[cx+sx,p.camY-GY+sy,0];target=[cx*.92+p.x*.08+sx,p.camY-GY-1.7+sy,-16];const bank=clamp(-p.roll*.12,-.08,.08);up=[Math.sin(bank),Math.cos(bank),0];
  }else if(view.still){eye=[0,6.4,0];target=[0,4.8,-16]}
  else{const a=Math.sin(t*.2)*.5+.45;eye=[Math.sin(a)*5.4,6.3,-8.4+Math.cos(a)*5.4];target=[0,4.9,-8.4]}
  const V=lookAt(eye,target,up),VPm=mm(persp(fov,asp,.4,1200),V.m);VP=VPm;
  const i0=Math.floor(dist/L),list=[];for(let i=Math.max(i0-1,-1);i<i0+7;i++)list.push([chunk(w,i),i]);
  for(const[k,c]of chunks)if(k<i0-2){drop(c.terrain);drop(c.props);chunks.delete(k)}
  const chunkM=i=>model([0,0,-(i*L-dist)]);
  const drones=[];
  if(G){
    for(const e of G.enemies)drones.push({e,kind:e.kind,p:pos(e.x,e.y,e.z),yaw:Math.PI,pitch:e.pitch,roll:e.bank,s:e.r*1.55,flash:e.flash});
    for(const e of G.wrecks)drones.push({e,kind:e.kind,p:pos(e.x,e.y,e.z),yaw:Math.PI,pitch:e.pitch,roll:e.bank,s:e.r*1.55,flash:0,dead:true});
    drones.push({kind:'player',p:pos(p.x,p.y+Math.sin(t*3.4)*.08,p.z),yaw:-p.vx*.012,pitch:p.pitch,roll:p.roll+p.spin,s:1.95,flash:0,spin:p.rotor});
  }else if(!view.still)drones.push({kind:'player',p:[0,5+Math.sin(t*1.7)*.15,-8.4],yaw:.15,pitch:-.12,roll:Math.sin(t*.9)*.08,s:2.3,flash:0,spin:t*47});
  const PM=playerModel(skin());
  const modelFor=d=>d.kind==='player'?PM:d.kind==='boss'?ENEMY.boss[w]:ENEMY[d.kind];
  function drawDrones(pr,shadowPass,alphaPass){
    for(const d of drones){
      const u=pr.u;if(d.kind==='turret'){if(alphaPass)continue;gl.uniformMatrix4fv(u.M,false,model(d.p,0,0,d.dead?d.roll:0,1));if(!shadowPass)gl.uniform1f(u.tint,d.flash>0?2:0);gl.bindVertexArray(turret.vao);gl.drawArrays(gl.TRIANGLES,0,turret.n);continue}
      const M=modelFor(d),m=model(d.p,d.yaw,d.pitch,d.roll,d.s);
      if(alphaPass){if(d.dead)continue;gl.bindVertexArray(disc.vao);for(const[x,y,z,r]of M.pos){gl.uniformMatrix4fv(u.M,false,mm(m,model([x,y+.115,z],0,0,0,r)));gl.drawArrays(gl.TRIANGLES,0,disc.n)}continue}
      gl.uniformMatrix4fv(u.M,false,m);if(!shadowPass)gl.uniform1f(u.tint,d.flash>0?2:0);gl.bindVertexArray(M.body.vao);gl.drawArrays(gl.TRIANGLES,0,M.body.n);
      if(shadowPass)continue;gl.bindVertexArray(blade.vao);const spin=d.spin!==undefined?d.spin:t*44+(d.e?d.e.spin:0);
      M.pos.forEach(([x,y,z,r],i)=>{gl.uniformMatrix4fv(u.M,false,mm(m,model([x,y+.12,z],spin*(i&1?-1:1)+i,0,0,r)));gl.drawArrays(gl.TRIANGLES,0,blade.n)});
    }
  }
  /* shadows */
  const c=[0,4,-24],LV=lookAt(add(c,mul(T.sun,160)),c),LVP=mm(ortho(44,20,340),LV.m);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.viewport(0,0,SM,SM);gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.clear(gl.DEPTH_BUFFER_BIT);
  gl.useProgram(depth.p);gl.uniformMatrix4fv(depth.u.lvp,false,LVP);
  for(const[ch,i]of list){if(Math.abs(i*L-dist)>150)continue;gl.uniformMatrix4fv(depth.u.M,false,chunkM(i));for(const m of high?[ch.props,ch.terrain]:[ch.props]){gl.bindVertexArray(m.vao);gl.drawArrays(gl.TRIANGLES,0,m.n)}}
  drawDrones(depth,true);
  gl.bindFramebuffer(gl.FRAMEBUFFER,null);gl.viewport(0,0,W,H);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
  const common=pr=>{gl.useProgram(pr.p);const u=pr.u;for(const n of['sun','sunCol','amb','zen','hor'])if(u[n])gl.uniform3fv(u[n],T[n]);
    gl.uniform3fv(u.eye||null,eye);gl.uniform1f(u.fogK||null,T.fog);gl.uniform1f(u.cloud||null,T.cloud);gl.uniform1f(u.time||null,t);gl.uniform1f(u.theme||null,w);gl.uniform1f(u.scroll||null,dist%20000)};
  common(scene);const u=scene.u;gl.uniformMatrix4fv(u.vp,false,VP);gl.uniformMatrix4fv(u.lvp,false,LVP);gl.uniform1f(u.tint,0);gl.uniform1f(u.px,1/SM);gl.uniform1f(u.soft,high?1:0);gl.uniform3fv(u.bolt,skin().laser.map(v=>v*2.6));
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,smTex);gl.uniform1i(u.sm,0);
  const draw=(m,M)=>{gl.uniformMatrix4fv(u.M,false,M);gl.bindVertexArray(m.vao);gl.drawArrays(gl.TRIANGLES,0,m.n)};
  for(const[ch,i]of list){draw(ch.terrain,chunkM(i));draw(ch.props,chunkM(i))}
  if(w===3)for(let k=0;k<12;k++){const lane=[-7.8,-2.6,2.6,7.8][k%4],z=((k*37+t*(lane<0?-16:14)-dist)%220+220)%220-10;draw(carMesh[k%4],model([lane,0,-z],lane<0?Math.PI:0))}
  drawDrones(scene,false);gl.uniform1f(u.tint,0);
  if(G){
    for(const o of G.obstacles){if(o.z+o.hd<G.p.z-.55)continue; /* passed the drone: don't block the camera */
      const at=pos(o.x,o.y,o.z),ice=w===2||w===4;draw(ice?cubeI:cube,scaled(at,o.hw*2,o.hh*2,o.hd*2));
      for(const k of[-.62,0,.62])draw(stripe,scaled([at[0]+(o.v?0:0),at[1]+k*o.hh,at[2]+o.hd],o.hw*2.02,o.v?.2:.35,.1))}
    for(const q of G.ups)if(q.z>G.p.z-1.5)draw(RINGS[q.kind],model(pos(q.x,q.y,q.z),Math.sin(q.ph*.5)*.8,0,0,1));
    for(const s of G.shots){if(s.mine){const d=norm([s.vx,s.vy,-s.vz]);gl.uniform1f(u.tint,0);draw(boltMesh,model(pos(s.x,s.y,s.z),Math.atan2(-d[0],-d[2]),Math.asin(d[1]),0,s.size||1))}else draw(orb,model(pos(s.x,s.y,s.z),t*6,0,t*4,s.heavy?1.5:1.1))}
  }
  common(skyP);const th=Math.tan(fov/2);gl.uniform3fv(skyP.u.cx,mul(V.x,th*asp));gl.uniform3fv(skyP.u.cy,mul(V.y,th));gl.uniform3fv(skyP.u.cz,V.z);
  gl.depthFunc(gl.LEQUAL);gl.bindVertexArray(null);gl.drawArrays(gl.TRIANGLES,0,3);gl.depthFunc(gl.LESS);
  gl.enable(gl.BLEND);gl.depthMask(false);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  common(scene);gl.uniform1f(u.tint,0);drawDrones(scene,false,true);
  gl.useProgram(pts.p);gl.uniformMatrix4fv(pts.u.vp,false,VP);gl.uniform1f(pts.u.scale,H/(2*th));gl.bindVertexArray(ptVao);gl.bindBuffer(gl.ARRAY_BUFFER,ptBuf);
  for(const additive of[false,true]){
    const a=[],push=(q,col,al,size)=>a.push(q[0],q[1],q[2],col[0],col[1],col[2],al,size);
    if(!additive){/* drifting dust, snow, rain or motes */
      const col=[[.95,.7,.45],[.5,.8,1],[1,1,1],[1,.95,.8],[.8,.85,1]][w],fall=w===2?3:w===1?14:.3;
      for(const[rx,ry,rz]of amb){const z=((rz*90-dist*1.4)%90+90)%90,y=((ry*16-t*fall)%16+16)%16;push([rx*36-18+(w===2?Math.sin(t+rz*9):0),y,-z],col,.45,w===2?.2:.09)}
    }
    if(G){
      for(const q of G.parts)if(!!q.add===additive){const f=q.life/q.max;push(pos(q.x,q.y,q.z),q.c,Math.min(1,f*1.6)*(additive?.9:.5),q.size)}
      if(additive){
        for(const s of G.shots)push(pos(s.x,s.y,s.z),s.mine?skin().laser:[1,.3,.1],.6,s.mine?.9*(s.size||1):s.heavy?2.2:1.6);
        for(const e of G.enemies){if(e.slowT>0)push(pos(e.x,e.y,e.z-.5),[.6,.9,1],.45,e.r*2.6);if(e.charge>0)push(pos(e.x,e.y-.2,e.z-1),[1,.25,.1],e.charge,1+e.charge*e.r*1.2);if(e.weak)push(pos(e.x+e.weak[0],e.y+e.weak[1],e.z-e.r),[1,.8,.2],.9,1.8)}
        if(p.shield>0)push(pos(p.x,p.y,p.z),[.2,.7,1],.3,4.2);
        if(p.blend>.1)for(let k=1;k<9;k++)push(pos(p.x-p.vx*k*.012,p.y,p.z-k*.45),skin().laser,p.blend*(1-k/9),.8);
        if(p.emp>0)for(let k=0;k<44;k++){const an=k/44*6.2832,r=(1-p.emp)*26;push(pos(p.x+Math.cos(an)*r,p.y+Math.sin(an)*r*.6,p.z+(1-p.emp)*20),[.3,.9,1],p.emp,2.4)}
      }
    }
    if(!a.length)continue;gl.blendFunc(gl.SRC_ALPHA,additive?gl.ONE:gl.ONE_MINUS_SRC_ALPHA);gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(a),gl.STREAM_DRAW);gl.drawArrays(gl.POINTS,0,a.length/8);
  }
  gl.depthMask(true);gl.disable(gl.BLEND);gl.bindVertexArray(null);
}
/* engine coordinates to screen pixels */
function project(x,y,z){const q=pos(x,y,z),X=VP[0]*q[0]+VP[4]*q[1]+VP[8]*q[2]+VP[12],Y=VP[1]*q[0]+VP[5]*q[1]+VP[9]*q[2]+VP[13],W=VP[3]*q[0]+VP[7]*q[1]+VP[11]*q[2]+VP[15];return{x:(X/W*.5+.5)*APP.w,y:(.5-Y/W*.5)*APP.h,w:W}}
/* one store drone alone, seen from any side; used for thumbnails and the 360 view */
function studio(id,W,H,yaw,pitch,dist,shift){
  const T=THEMES[0],M=playerModel(SKINS.find(k=>k.id===id)),eye=[Math.sin(yaw)*Math.cos(pitch)*dist,Math.sin(pitch)*dist,-Math.cos(yaw)*Math.cos(pitch)*dist];
  const V=lookAt(eye,[0,-.03,0],[0,1,0]),P4=persp(.72,W/H,.1,50);P4[8]=-shift;const vp=mm(P4,V.m),u=scene.u;
  if(glc.width!==W||glc.height!==H){glc.width=W;glc.height=H}
  gl.enable(gl.DEPTH_TEST);gl.depthMask(true);
  gl.bindFramebuffer(gl.FRAMEBUFFER,fbo);gl.clear(gl.DEPTH_BUFFER_BIT);gl.bindFramebuffer(gl.FRAMEBUFFER,null);
  gl.viewport(0,0,W,H);gl.clearColor(.075,.085,.135,1);gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);gl.clearColor(0,0,0,0);
  gl.useProgram(scene.p);for(const k of['sun','sunCol','amb','zen','hor'])if(u[k])gl.uniform3fv(u[k],T[k]);
  gl.uniform3fv(u.eye||null,eye);for(const k of['fogK','cloud','time','theme','scroll','tint','soft'])gl.uniform1f(u[k]||null,0);
  gl.uniformMatrix4fv(u.vp,false,vp);gl.uniformMatrix4fv(u.lvp,false,I);gl.uniform1f(u.px,1/SM);
  gl.activeTexture(gl.TEXTURE0);gl.bindTexture(gl.TEXTURE_2D,smTex);gl.uniform1i(u.sm,0);
  const draw=(m,mat)=>{gl.uniformMatrix4fv(u.M,false,mat);gl.bindVertexArray(m.vao);gl.drawArrays(gl.TRIANGLES,0,m.n)};
  const spin=shift?performance.now()/1000*38:.4;
  draw(M.body,I);M.pos.forEach(([x,y,z,r],i)=>draw(blade,model([x,y+.12,z],spin*(i&1?-1:1)+i*1.3,0,0,r)));
  gl.enable(gl.BLEND);gl.depthMask(false);gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
  for(const[x,y,z,r]of M.pos)draw(disc,model([x,y+.115,z],0,0,0,r));
  gl.depthMask(true);gl.disable(gl.BLEND);gl.bindVertexArray(null);
}
function showroom(id,yaw,pitch){
  const dpr=Math.min(devicePixelRatio||1,1.6),W=Math.round(APP.w*dpr),H=Math.round(APP.h*dpr);
  studio(id,W,H,yaw,pitch,W/H<1.6?5:4.1,.36);
}
/* store thumbnails: the real 3D drone or world, drawn once and copied into the card */
function preview(kind,id,cv){
  const W=cv.width,H=cv.height;
  if(kind==='scene')render({game:null,world:+id,dist:40,still:true,size:[W,H]});
  else studio(id,W,H,.6,.45,3.1,0);
  cv.getContext('2d').drawImage(glc,0,0,W,H,0,0,W,H);
}
return{ok:true,render,preview,showroom,project,solidsNear,slower(){if(scaleRes>.6)scaleRes-=.15}};
})();
