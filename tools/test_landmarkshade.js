// node tools/test_landmarkshade.js
// The shadows on the walls and roofs of the landmarks, checked against the drawing itself:
// every solid of app/landmarks.js has the faces that art/landmark.js draws, and rays from the
// picture to the drawn faces and on towards the light say where shade belongs.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['sizes','mountains','catalog','avenue','inks','bearing','lots','civic','civicplans','buildings','mounts','suncast','extrude','landmarks','wallshade'])require('../app/'+name)
const models=require('../art/landmark')
const {AtlasBearing:Bearing,AtlasWallShade:Shade,AtlasLandmarks:Landmarks}=globalThis
const iso=.8660254,dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],minus=(p,q)=>p.map((v,i)=>v-q[i]),times=([a,b,c],[d,e,f])=>[b*f-c*e,c*d-a*f,a*e-b*d]
const some=process.argv[2],codes=Object.keys(models).filter(code=>!some||code.includes(some))
function newell(at){
 let n=[0,0,0]
 for(let i=1;i+1<at.length;i++){const u=times(minus(at[i],at[0]),minus(at[i+1],at[0]));n=n.map((v,j)=>v+u[j])}
 return n
}
// What the drawing paints, seen from one side. Panes and seams lie within the wall painted before them.
function painted(code,dx,dy,g=1,h=1){
 const list=[],pen={dx,dy,groundScale:g,lift:h,line(){},poly(at){
  const n=newell(at),long=Math.hypot(...n)
  if(long<1)return
  const face={at,n:n.map(v=>v/long)}
  const last=list.at(-1),bent=last&&Math.max(20,...last.at.map(q=>Math.abs(dot(last.n,minus(q,last.at[0])))*2))
  if(last&&at.every(q=>Math.abs(dot(last.n,minus(q,last.at[0])))<bent&&last.at.every((a,i)=>{
   const b=last.at[(i+1)%last.at.length],out=times(minus(b,a),last.n),l=Math.hypot(...out)
   return l<1||dot(out,minus(q,a))/l<60
  })))return
  list.push(face)
 }}
 models[code](pen)
 return list
}
const key=at=>at.map(q=>q.map(v=>Math.round(v)).join()).sort().join(' ')
const around=Array.from({length:16},(_,i)=>[Math.SQRT2*Math.cos((i+.5)*Math.PI/8),Math.SQRT2*Math.sin((i+.5)*Math.PI/8)])
const drawings={}
for(const code of codes){
 assert(Landmarks.has(code),code+' has no solids')
 const whole=new Map(),mine=new Map(Landmarks.solids(code,[1,1]).flatMap(s=>s.faces).map(f=>[key(f.at),f]))
 for(const [dx,dy] of around)for(const f of painted(code,dx,dy))whole.set(key(f.at),f)
 // Painted boards that hang on a gate are no solid of their own, and neither is a stone arch.
 const strange=[...whole].filter(([k,f])=>!mine.has(k)&&!(f.at.length===13||code.match(/mun$/)&&f.at.every(q=>Math.abs(q[0])<=1200)))
 assert.equal(strange.length,0,code+' draws '+strange.length+' faces that have no solid, such as '+strange[0]?.[0])
 const unseen=[...mine].filter(([k,f])=>!whole.has(k)&&around.some(([dx,dy])=>dot(f.n,[dx,dy,1])>1e-3*Math.hypot(...f.n)))
 assert.equal(unseen.length,0,code+' has '+unseen.length+' faces that are never drawn, such as '+unseen[0]?.[0])
 drawings[code]=[...whole.values()]
}
// The dome of the assembly hall is drawn as one round body, so the light meets its curve and not its facets.
const curve=([x,y,z])=>{const n=[x/32**2,y/32**2,(z-48000)/20**2],long=Math.hypot(...n);return n.map(v=>v/long)}
// Triangles for the rays, both sides, as the thing stands beside `origin`.
function standing(p,origin){
 const angle=Bearing.angle(p),away=p.position.map((v,i)=>v-origin[i]),turn=([x,y,z])=>{const [u,v]=Bearing.rot([x,y],angle);return [u+away[0],v+away[1],z+away[2]]}
 const faces=drawings[p.code]||Shade.solids(p,[1,1]).flatMap(s=>s.faces||[])
 return faces.flatMap(({at,n})=>{const q=at.map(turn),[u,v]=Bearing.rot(n.slice(0,2),angle),long=Math.hypot(...n);const dome=p.code==='landmark.national_assembly'&&at.every(q=>q[2]>47999);return q.slice(2).map((c,i)=>({dome,a:q[0],u:minus(q[i+1],q[0]),v:minus(c,q[0]),n:[u/long,v/long,n[2]/long]}))})
}
// Where a ray first meets the drawing beyond `least`.
function first(tris,from,to,least){
 let near=Infinity,found=null
 for(const t of tris){
  const p=times(to,t.v),det=dot(t.u,p)
  if(Math.abs(det)<1e-6)continue
  const s=minus(from,t.a),u=dot(s,p)/det
  if(u<-1e-9||u>1+1e-9)continue
  const q=times(s,t.u),v=dot(to,q)/det
  if(v<-1e-9||u+v>1+1e-9)continue
  const k=dot(t.v,q)/det
  if(k>least&&k<near){near=k;found=t}
 }
 return found&&{near,n:found.n,dome:found.dome}
}
const inside=(pieces,[x,y])=>pieces.some(s=>{
 let turns=0
 for(let i=0,j=s.length-1;i<s.length;j=i++){
  const [a,b]=s[j],[c,d]=s[i]
  if((b>y)!==(d>y)&&x<a+(c-a)*(y-b)/(d-b))turns+=d>b?1:-1
 }
 return turns
})
const pieces=d=>(d||'').split('Z').filter(Boolean).map(s=>{const n=s.slice(1).split(' ').map(Number);return n.filter((_,i)=>i%2===0).map((x,i)=>[x,n[2*i+1]])})
// Compares the shade that is drawn on the first thing of the list with the rays.
function compare(list,view,dx,dy,rows=36,lamp=[-dx,-dy,1]){
 const [p]=list,o=p.options,[w,d,e]=drawings[p.code]?ATLAS.items[p.code].design.dimensions:[o.widthMm,o.depthMm,AtlasBuildings.height(o)],{g,h}=Bearing
 const shade=Shade.cast(list,view,dx,dy).get(p.instanceId)||{},cast=pieces(shade.cast),turned=pieces(shade.turned)
 const eye=[...Bearing.rot([1,1],45-view).slice(0,2),g/h],light=lamp,count={all:0,cast:0,turned:0,lit:0,wrong:0},wrong=[]
 const own=standing(p,p.position),tris=own.concat(list.slice(1).flatMap(q=>standing(q,p.position)))
 const facing=own.filter(t=>dot(t.n,eye)>0),reach=Math.hypot(w,d)/2,step=Math.min(Math.max(reach*2,e+reach)/rows,(e*h+reach*g)/22)
 // An edge of the shade is allowed to lie a little beside its place, by the size of the thing.
 const slack=Math.max(90,reach*.006)
 for(let x=-reach;x<reach;x+=Math.min(step,reach/14))for(let y=-e*h-reach*g;y<reach*g;y+=step){
  const here=[x,y],a=x/iso/2+y/g,b=y/g-x/iso/2,from=[...Bearing.rot([a,b],45-view).slice(0,2),0].map((v,i)=>v+eye[i]*1e6)
  const hit=first(facing,from,eye.map(v=>-v),0)
  if(!hit)continue
  const state=q=>inside(cast,q)?'cast':inside(turned,q)?'turned':'lit',known=state(here)
  if([[slack,0],[-slack,0],[0,slack],[0,-slack]].some(([i,j])=>state([x+i,y+j])!==known))continue
  const spot=from.map((v,i)=>v-eye[i]*hit.near)
  const n=hit.dome?curve(spot):hit.n
  const lean=dot(n,light)
  if(Math.abs(lean)<.06)continue
  const truth=lean<0?'turned':first(hit.dome?tris.filter(t=>!t.dome):tris,spot,light,slack)?'cast':'lit'
  count.all++;count[truth]++
  if(truth!==known){count.wrong++;wrong.push([Math.round(x),Math.round(y),truth,known])}
 }
 return {...count,examples:wrong.slice(0,4)}
}
const place=(id,code,x,y,rotation,options={})=>({instanceId:id,code,position:[x,y,0],rotation,ground:5,options})
const total={all:0,cast:0,turned:0,lit:0,wrong:0},poor=[],from={alone:0,house:0,landmark:0}
function check(kind,name,list,view,dx,dy){
 const t=performance.now(),r=compare(list,view,dx,dy)
 for(const k in total)total[k]+=r[k]
 from[kind]+=r.cast
 if(process.env.SHOW)console.log(kind,name,view,JSON.stringify(r),Math.round(performance.now()-t)+' ms')
 if(r.wrong>r.all*.02)poor.push([kind,name,view,r])
}
for(const [i,code] of codes.entries()){
 const [w,d,e]=ATLAS.items[code].design.dimensions
 for(const [j,view] of [45,135,225,315,17].entries())check('alone',code,[place('a',code,0,0,[0,90,180,270][(i+j)%4])],view,.6+.25*((i+j)%5),(j%3-1)*.45)
 // A tall house on the side of the light, and then the same two with a house in the shade of the landmark.
 const high=Math.min(24,Math.max(5,Math.round(e/6000))),options=AtlasLots.preset('office',{frontage:'none',widthMm:18000,depthMm:16000,floors:high}),type=AtlasLots.types.office.code
 for(const [j,view] of [45,225,17].entries()){
  const at=place('b',type,-w/2-11000,d*.1,0,options),mark=place('a',code,0,0,j===2?0:180)
  check('house',code,[mark,at],view,1.1,.1)
  check('landmark',code,[at,mark],view,-Math.max(.1,Math.min(1.1,3e4/e)),-.05)
 }
}
assert.deepEqual(poor,[],poor.length+' pictures differ: '+JSON.stringify(poor.slice(0,8)))
if(!some){
 assert(total.all>25000&&total.cast>3000&&total.turned>5000&&total.lit>5000,JSON.stringify(total))
 assert(Math.min(...Object.values(from))>400,JSON.stringify(from))
 // The rays do see a difference: with the light from elsewhere the same pictures are wrong.
 const other=compare([place('a','landmark.gwanghwamun',0,0,0)],45,.8,.3,36,[.8,-.3,1])
 assert(other.wrong>other.all*.2,JSON.stringify(other))
}
console.log('landmark shade ok: '+total.all+' points, '+total.cast+' in a cast shadow ('+from.house+' beside a house, '+from.landmark+' on a house), '+total.turned+' turned away, '+(total.wrong/total.all*100).toFixed(2)+' % different')
