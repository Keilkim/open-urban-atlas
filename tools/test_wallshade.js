// node tools/test_wallshade.js
// Shadows on walls and roofs, checked in another way than they are drawn: from points
// all over the picture of a building a ray goes back to the wall or roof seen there,
// and from there another one towards the light.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['sizes','mountains','catalog','avenue','inks','bearing','lots','civic','civicplans','buildings','mounts','suncast','extrude','wallshade'])require('../app/'+name)
const {AtlasBearing:Bearing,AtlasWallShade:Shade,AtlasLots:Lots,AtlasBuildings:Buildings}=globalThis
const iso=.8660254,dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],away=(p,d,t)=>p.map((n,i)=>n+d[i]*t)
const place=(id,type,x,y,rotation,extra={},z=0)=>{
 const options=Lots.preset(type,{frontage:'none',...extra})
 return {instanceId:id,code:Lots.types[type].code,position:[x,y,z],rotation,ground:5,options,
  ...type==='complex'?{sitePlan:Buildings.courtyard(options).plan}:{}}
}
// Where a ray runs inside a solid with flat sides, or null.
function through(faces,from,to){
 let near=-Infinity,far=Infinity,face=null
 for(const f of faces){
  const over=dot(f.n,from)-f.d,speed=dot(f.n,to)
  if(Math.abs(speed)<1e-9){if(over>0)return null;continue}
  const t=-over/speed
  if(speed<0){if(t>near){near=t;face=f}}else far=Math.min(far,t)
 }
 return near<far?{near,far,face}:null
}
// Every solid of the scene as planes in the world.
const models={}
const minus=(p,q)=>p.map((v,i)=>v-q[i]),times=([a,b,c],[d,e,f])=>[b*f-c*e,c*d-a*f,a*e-b*d]
function planes(at){
 const list=[]
 for(const [i,p] of at.entries())for(const [j,q] of at.entries())for(const [k,r] of at.entries())if(i<j&&j<k){
  const n=times(minus(q,p),minus(r,p)),long=Math.hypot(...n)
  if(long<1)continue
  for(const s of [1,-1]){
   const u=n.map(v=>v*s/long),d=dot(u,p)
   if(at.every(q=>dot(u,q)<d+.5))list.push({n:u,d})
  }
 }
 const flat=list[0]&&at.every(q=>Math.abs(dot(list[0].n,q)-list[0].d)<1)&&list[0].n
 if(flat)for(const p of at)for(const q of at){
  const u=times(minus(q,p),flat),long=Math.hypot(...u),n=u.map(v=>v/long),d=long>1?dot(n,p):0
  if(long>1&&at.every(q=>dot(n,q)<d+.5))list.push({n,d})
 }
 return list
}
function world(list,toward){
 return list.flatMap(p=>Shade.solids(p,toward,models[p.code]).map(s=>{
  const turn=q=>{const [a,b]=Bearing.rot([q[0],q[1]],Bearing.angle(p));return [p.position[0]+a,p.position[1]+b,p.position[2]+q[2]]}
  const faces=(s.faces||[]).map(f=>{
   const long=Math.hypot(...f.n),[a,b]=Bearing.rot([f.n[0],f.n[1]],Bearing.angle(p)),n=[a/long,b/long,f.n[2]/long]
   return {n,d:dot(n,turn(f.at[0]))}
  })
  // A roof half is a sheet and a gable has only its ends to be seen. All their planes follow from the corners.
  if(faces.length&&faces.length<5)return {p,faces:planes(s.at.map(turn))}
  // The underside is never drawn, but light may pass below.
  return {p,faces:faces.length?[...faces,{n:[0,0,-1],d:-p.position[2]-Math.min(...s.at.map(q=>q[2]))}]:[]}
 }).filter(s=>s.faces.length))
}
const inside=(pieces,[x,y])=>pieces.some(s=>{
 let turns=0
 for(let i=0,j=s.length-1;i<s.length;j=i++){
  const [a,b]=s[j],[c,d]=s[i]
  if((b>y)!==(d>y)&&x<a+(c-a)*(y-b)/(d-b))turns+=d>b?1:-1
 }
 return turns
})
const pieces=d=>d.split('Z').filter(Boolean).map(s=>{const n=s.slice(1).split(' ').map(Number);return n.filter((_,i)=>i%2===0).map((x,i)=>[x,n[2*i+1]])})
// The share of points where the drawing differs from the rays, beside the count of each kind.
function compare(list,view,dx,dy,step=700){
 const shade=Shade.cast(list,view,dx,dy,undefined,null,models),count={lit:0,cast:0,turned:0,wrong:0,all:0},{g,h}=Bearing
 const light=[-dx,-dy,1],eye=[...Bearing.rot([1,1],45-view).slice(0,2),g/h],wrong=[]
 for(const p of list){
  const own=world([p],Bearing.rot([1,1],45-view-Bearing.angle(p))),all=own.concat(world(list.filter(q=>q!==p),[1,1]))
  const known=shade.get(p.instanceId)||{cast:'',turned:''},cast=pieces(known.cast),turned=pieces(known.turned)
  const o=p.options,[w,d,e]=ATLAS.items[p.code]?.design.dimensions||[]
  const reach=Math.hypot(o.widthMm||w,o.depthMm||d)/2,high=o.heightMm||Buildings.height(o)||e
  for(let x=-reach*1.3;x<reach*1.3;x+=step)for(let y=-high*h-reach;y<reach;y+=step){
   // A point of the picture, as a point on the ground below it.
   const a=x/iso/2+y/g,b=y/g-x/iso/2,[u,v]=Bearing.rot([a,b],45-view),from=away([p.position[0]+u,p.position[1]+v,p.position[2]],eye,1e6)
   const back=eye.map(n=>-n),hits=own.map(s=>({s,hit:through(s.faces,from,back)})).filter(q=>q.hit)
   if(!hits.length)continue
   const {s,hit}=hits.reduce((p,q)=>q.hit.near<p.hit.near?q:p),spot=away(from,back,hit.near),n=hit.face.n
   // Close to an edge either answer is right.
   const nudge=[[90,0],[-90,0],[0,90],[0,-90]],here=[x,y],known=inside(cast,here)?'cast':inside(turned,here)?'turned':'lit'
   if(nudge.some(([i,j])=>(inside(cast,[x+i,y+j])?'cast':inside(turned,[x+i,y+j])?'turned':'lit')!==known))continue
   const lean=dot(n,light)
   if(Math.abs(lean)<.05)continue
   const truth=lean<0?'turned':all.some(q=>{if(q===s)return false;const t=through(q.faces,spot,light);return t&&t.far>30&&t.far-Math.max(0,t.near)>30})?'cast':'lit'
   count.all++;count[truth]++
   if(truth!==known){count.wrong++;wrong.push([p.instanceId,Math.round(x),Math.round(y),truth,known])}
  }
 }
 return {...count,examples:wrong.slice(0,4)}
}
// Every kind of building with a tall one beside it, from all sides.
const types=Object.keys(Lots.types),total={all:0,cast:0,turned:0,lit:0,wrong:0},poor=[]
for(const [i,type] of types.entries()){
 const o=Lots.preset(type,{frontage:'none'})
 for(const [j,view] of [45,135,225,315,17].entries()){
  const turn=[0,90,180,270][(i+j)%4],wide=(turn%180?o.depthMm:o.widthMm)/2
  const list=[place('a',type,0,0,turn),place('b','office',-wide-9500,-2500,0,{widthMm:14000,depthMm:11000,floors:5+i%6})]
  const far=type==='complex'
  const r=compare(list,view,.6+.1*(i%5),(j%3-1)*.45,far?2300:900)
  for(const k in total)total[k]+=r[k]
  if(r.wrong>r.all*.01)poor.push([type,view,r])
 }
}
assert(total.all>40000&&total.cast>2000&&total.turned>2000&&total.lit>2000,JSON.stringify(total))
assert.deepEqual(poor,[],poor.length+' pictures differ: '+JSON.stringify(poor.slice(0,12)))
// Own buildings: a step, a wide upper floor over an open bay, and a pitched roof.
for(const [i,profile] of [[[0,0],[.5,0],[.5,.45],[1,.45],[1,1],[0,1]],[[0,0],[1,0],[1,.5],[.75,.5],[.75,1],[.45,1],[.45,.5],[0,.5]],[[0,.35],[.5,0],[1,.35],[1,1],[0,1]]].entries()){
 const code='drawing.'+i,options={widthMm:15000,heightMm:11000,depthMm:9000}
 models[code]={kind:'building',...options,profile}
 for(const [j,view] of [45,135,225,315,17].entries()){
  const r=compare([{instanceId:'own',code,position:[0,0,0],rotation:90*((i+j)%4),ground:5,options},place('b','office',-15500,-2500,0,{widthMm:12000,depthMm:9000,floors:6})],view,.7,.3*(j%3-1),700)
  for(const k in total)total[k]+=r[k]
  assert(r.cast+r.turned>40&&r.wrong<=r.all*.01,code+' from '+view+' '+JSON.stringify(r))
 }
}
// The buildings that have one drawing: a detached house, a school and so on, also pulled larger.
for(const [code,options] of [['building.house'],['building.house',{widthMm:14360,heightMm:10090}],['building.industrial'],['building.school',{widthMm:30900}],['building.construction'],
 ['building.commercial'],['building.villa'],['building.apartment'],['building.office'],['building.public']]){
 const [w]=ATLAS.items[code].design.dimensions,x=-(options?.widthMm||w)/2-7800
 for(const [j,view] of [45,135,225,315,17].entries()){
  const r=compare([{instanceId:'still',code,position:[0,0,0],rotation:180*(j%2),ground:5,options:options||{}},place('b','office',x,-2500,0,{widthMm:12000,depthMm:9000,floors:5})],view,.7,.4*(j%3-1),700)
  for(const k in total)total[k]+=r[k]
  assert(r.cast+r.turned>30&&r.wrong<=r.all*.01,code+' from '+view+' '+JSON.stringify(r))
 }
}
// The view may lean over as well.
Bearing.setPitch(55)
const leaning=compare([place('a','library',0,0,0),place('b','office',-26000,0,0,{floors:9})],45,.8,.2,900)
Bearing.setPitch()
assert(leaning.cast>50&&leaning.wrong<=leaning.all*.01,JSON.stringify(leaning))
// The check sees a mistake: with the light from elsewhere the same drawing does not fit.
const real=Shade.cast
Shade.cast=(list,view,dx,dy,...more)=>real(list,view,-dx,dy,...more)
const blind=compare([place('a','retail',0,0,0),place('b','office',-20000,0,0,{floors:9})],45,.8,.2,900)
Shade.cast=real
assert(blind.wrong>blind.all*.1,'a wrong light goes unnoticed '+JSON.stringify(blind))
// By hand one house moves. What is kept of the others is what a new drawing gives.
const street=[place('a','retail',0,0,0),place('b','office',-20000,0,0,{floors:9}),place('c','library',34000,0,90),{instanceId:'t',code:'landscape.tree',position:[-3000,9500,0],rotation:0,ground:5,options:{}}]
Shade.cast(street,45,.8,.2)
for(const [i,to] of [[1,[-17000,0,0]],[3,[2500,9500,0]],[0,[600,900,150]]]){
 street[i]={...street[i],position:to}
 const kept=[...Shade.cast(street,45,.8,.2)]
 Shade.cast(street,45,.7,.2)
 assert.deepEqual(kept,[...Shade.cast(street,45,.8,.2)])
}
street[3]={...street[3],position:[1500,900+street[0].options.depthMm/2+1700,0]}
assert(Shade.cast(street.slice(0,3),45,.2,-.8).get('a').cast!==Shade.cast(street,45,.2,-.8).get('a').cast,'a tree throws no shadow on the wall behind it')
// Alone and lit from above nothing is dark but what its own roof carries.
const alone=Shade.cast([place('a','retail',0,0,0)],45,0,0)
assert(!alone.get('a')?.turned||pieces(alone.get('a').turned).length<=8)
console.log('wall shade ok: '+total.all+' points, '+total.cast+' in a cast shadow, '+total.turned+' turned away, '+(total.wrong/total.all*100).toFixed(2)+' % different')
