// node tools/test_openshade.js
// The shadow of a house on what is no house: the walls of a high lot, the slopes of a mountain and
// a footbridge. Rays from the picture to their own shapes and on towards the light say where shade
// belongs, without the code that draws it. Small things have solids that are not larger than they are.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','sizes','mountains','bearing','kits','levels','overpass','roundabout','avenue','contacts','striping','ground','slabs','junction','snapping','lots','inks','extrude','facility',
 'suncast','daylight','civic','civicplans','buildings','forecourt','access','constraints','plots','terraces','roadjoins','sidecorners','bendwalks','mounts','wallshade'])require('../app/'+name)
const {AtlasBearing:Bearing,AtlasWallShade:Shade,AtlasMountains:Mountains,AtlasOverpass:Overpass,AtlasTerraces:Terraces,AtlasGround:Ground,AtlasLots:Lots}=globalThis
const iso=.8660254,dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],minus=(p,q)=>p.map((v,i)=>v-q[i]),times=([a,b,c],[d,e,f])=>[b*f-c*e,c*d-a*f,a*e-b*d]
const unit=n=>n.map(v=>v/Math.hypot(...n))
const fan=(at,more={})=>at.slice(2).map((q,i)=>{const u=minus(at[i+1],at[0]),v=minus(q,at[0]);return {a:at[0],u,v,n:unit(times(u,v)),...more}})
const quads=[[0,1,3,2],[4,5,7,6],[0,1,5,4],[2,3,7,6],[0,2,6,4],[1,3,7,5]]
// Eight corners, the last axis running fastest.
const block=([x,X],[y,Y],[z,Z],more)=>{
 const at=[x,X].flatMap(a=>[y,Y].flatMap(b=>[z,Z].map(c=>[a,b,c]))),mid=[(x+X)/2,(y+Y)/2,(z+Z)/2]
 return quads.flatMap(q=>fan(q.map(i=>at[i]),more)).map(t=>dot(t.n,minus(t.a,mid))<0?{...t,n:t.n.map(v=>-v)}:t)
}
// A solid with flat sides: every plane through three corners that has all the others behind it.
function crust(points,more){
 const mid=[0,1,2].map(i=>points.reduce((s,q)=>s+q[i],0)/points.length),seen=new Set(),out=[]
 for(let i=0;i<points.length;i++)for(let j=i+1;j<points.length;j++)for(let k=j+1;k<points.length;k++){
  let n=times(minus(points[j],points[i]),minus(points[k],points[i]))
  if(Math.hypot(...n)<1)continue
  n=unit(n)
  if(dot(n,minus(points[i],mid))<0)n=n.map(v=>-v)
  const d=dot(n,points[i]),name=n.map(v=>v.toFixed(3)).concat(d.toFixed(0)).join()
  if(seen.has(name)||points.some(q=>dot(n,q)>d+1))continue
  seen.add(name)
  const on=points.filter(q=>dot(n,q)>d-1),c=[0,1,2].map(i=>on.reduce((s,q)=>s+q[i],0)/on.length),u=unit(minus(on[0],c)),v=times(n,u)
  const turn=q=>Math.atan2(dot(minus(q,c),v),dot(minus(q,c),u))
  out.push(...fan(on.slice().sort((p,q)=>turn(p)-turn(q)),more).map(t=>({...t,n})))
 }
 return out
}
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
 return found&&{near,t:found}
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
// `seen` are the triangles that are looked at, each with the `id` of its drawing and the place of
// that; `high` are those of the houses, and `self` tells whether the thing shades itself.
function compare(list,seen,high,view,dx,dy,{self=true,away=true,skip=()=>false,step=500,light=[-dx,-dy,1]}={}){
 const shade=Shade.cast(list,view,dx,dy),{g,h}=Bearing,eye=[...Bearing.rot([1,1],45-view).slice(0,2),g/h]
 const screen=([x,y,z])=>{const [a,b]=Bearing.rot([x,y],view-45);return [iso*(a-b),(a+b)/2*g-z*h]}
 const known=new Map(list.map(p=>{const s=shade.get(p.instanceId)||{};return [p.instanceId,{at:screen(p.position),cast:pieces(s.cast),turned:pieces(s.turned)}]}))
 const all=seen.flatMap(t=>[t.a,t.a.map((v,i)=>v+t.u[i]),t.a.map((v,i)=>v+t.v[i])]).map(screen),[l,r]=[Math.min(...all.map(q=>q[0])),Math.max(...all.map(q=>q[0]))],[top,foot]=[Math.min(...all.map(q=>q[1])),Math.max(...all.map(q=>q[1]))]
 const count={all:0,cast:0,turned:0,lit:0,wrong:0},wrong=[]
 for(let x=l+step/2;x<r;x+=step)for(let y=top+step/2;y<foot;y+=step){
  const a=x/iso/2+y/g,b=y/g-x/iso/2,from=[...Bearing.rot([a,b],45-view).slice(0,2),0].map((v,i)=>v+eye[i]*1e6)
  const hit=first(seen,from,eye.map(v=>-v),0)
  if(!hit||skip(hit.t))continue
  const {at,cast,turned}=known.get(hit.t.id),state=([x,y])=>inside(cast,[x-at[0],y-at[1]])?'cast':inside(turned,[x-at[0],y-at[1]])?'turned':'lit',mine=state([x,y])
  // Close to an edge either answer is right.
  if([[90,0],[-90,0],[0,90],[0,-90]].some(([i,j])=>state([x+i,y+j])!==mine||first(seen,from.map((v,k)=>v+[...Bearing.rot([i/iso/2+j/g,j/g-i/iso/2],45-view).slice(0,2),0][k]),eye.map(v=>-v),0)?.t.n.some((v,k)=>Math.abs(v-hit.t.n[k])>.01)))continue
  const spot=from.map((v,i)=>v-eye[i]*hit.near),lean=dot(hit.t.n,light)
  if(Math.abs(lean)<.06)continue
  const truth=away&&lean<0?'turned':first(self?seen.concat(high):high,spot,light,60)?'cast':'lit'
  count.all++;count[truth]++
  if(truth!==mine){count.wrong++;wrong.push([Math.round(x),Math.round(y),truth,mine,hit.t.id])}
 }
 return {...count,examples:wrong.slice(0,4)}
}
// Houses without a forecourt. The parts on their roofs throw a shadow as well.
const office=(id,x,y,w,d,floors)=>({instanceId:id,code:Lots.types.office.code,position:[x,y,0],rotation:0,ground:5,options:Lots.preset('office',{frontage:'none',widthMm:w,depthMm:d,floors})})
const walls=p=>Shade.solids(p,[1,1]).flatMap(s=>crust(s.at.map(q=>q.map((v,i)=>v+p.position[i])),{id:p.instanceId}))
const suns=[[.84,.21],[.5,-.4],[1.1,.05]],total={lot:{},hill:{},bridge:{}},poor=[]
function check(kind,name,...rest){
 const r=compare(...rest)
 for(const k in r)if(k!=='examples')total[kind][k]=(total[kind][k]||0)+r[k]
 if(r.wrong>r.all*.02)poor.push([kind,name,r])
}
const west=[office('high',-22000,-3000,9000,14000,6),office('low',-20000,14000,8000,9000,3)],rays=west.flatMap(walls)
// A high lot, also turned and beside a lower one.
for(const [n,sizes] of [[[18000,12000,3000]],[[18000,12000,6000]],[[12000,12000,4500],[9000,12000,1500]]].entries()){
 let x=-9000
 const items=sizes.map(([w,d,z],i)=>{const o={instanceId:'lot'+i,code:'sidewalk.paving',position:[x+w/2,0,0],rotation:0,options:{site:true,walkHeightMm:z,lengthMm:w,walkWidthMm:d}};x+=w;return o})
 const blocks=[...Ground.context(items).terraces.values()].flat().map(b=>({...b,ground:5}))
 Terraces.order(blocks,45,()=>null)
 const seen=blocks.flatMap(b=>block([b.position[0]-b.options.lengthMm/2,b.position[0]+b.options.lengthMm/2],[b.position[1]-b.options.walkWidthMm/2,b.position[1]+b.options.walkWidthMm/2],[0,b.options.walkHeightMm],{id:b.instanceId}))
 for(const [i,view] of [45,135,225,315,17].entries())check('lot',n+' '+view,[...blocks,...west],seen,rays,view,...suns[(i+n)%3],{skip:t=>t.n[2]>.5,step:260})
}
// A mountain without its trees, alone and pulled larger. Its own slopes are toned by art/mountain.js.
const look=Mountains.look,bare=new Map()
let shaded
Mountains.look=(...a)=>{const q=look(...a),key=JSON.stringify(q.hill);if(!bare.has(key))bare.set(key,{...q,trees:[]});return bare.get(key)}
for(const [n,options] of [{},{widthMm:24000,depthMm:18000}].entries())for(const [i,view] of [45,135,225,315,17].entries()){
 const p={instanceId:'hill',code:Mountains.code,position:[0,0,0],rotation:90*(i%2),ground:5,options},q=Mountains.look(undefined,options),k=Math.round(Math.sqrt(q.hill.length)),[l,t,r,b]=q.plate
 const at=(i,j)=>{const [u,v]=q.off?.[j*k+i]||[0,0];return [...Bearing.rot([l+(r-l)*i/(k-1)+u,t+(b-t)*j/(k-1)+v],Bearing.angle(p)).slice(0,2),Math.max(0,q.hill[j*k+i])]},seen=[]
 for(let i=0;i+1<k;i++)for(let j=0;j+1<k;j++){
  const c=[at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1)]
  if(c.every(q=>!q[2]))continue
  // Folded along the diagonal whose ends are nearer to each other in height.
  const rings=Math.abs(c[0][2]-c[2][2])<=Math.abs(c[1][2]-c[3][2])?[[0,1,2],[0,2,3]]:[[0,1,3],[1,2,3]]
  seen.push(...rings.flatMap(ring=>fan(ring.map(i=>c[i]),{id:'hill'})).map(t=>t.n[2]<0?{...t,n:t.n.map(v=>-v)}:t))
 }
 if(!n&&view===225)shaded={list:[p,...west],seen}
 check('hill',n+' '+view,[p,...west],seen,rays,view,...suns[(i+n)%3],{self:false,away:false,step:300})
}
// A footbridge: every part is a drawing of its own, and the others lie over it. Rails are too thin to compare.
for(const [n,options] of [{},{widthMm:5000,roadWidthMm:13200,lift:true}].entries()){
 const {version,sha256}=ATLAS.items[Overpass.code],{parts}=Overpass.expand({...Recipes.create('bridge',Overpass.code,0,0,0,0,options),version,sha256})
 const solid=parts.filter(p=>p.solid).map(p=>({...p,ground:5})),seen=solid.filter(p=>!['rail','tile'].includes(p.art.kind)).flatMap(p=>crust(p.solid.points,{id:p.instanceId}))
 for(const [i,view] of [45,135,225,315,17].entries())check('bridge',n+' '+view,[...solid,...west],seen,rays,view,...suns[(i+n)%3],{step:260})
}
assert.deepEqual(poor,[],poor.length+' pictures differ: '+JSON.stringify(poor.slice(0,8)))
for(const [kind,r] of Object.entries(total))assert(r.all>15000&&r.cast>2500&&r.lit>5000&&r.wrong<r.all*.005,kind+' '+JSON.stringify(r))
// The check sees a mistake: with the light from the other side the same drawing does not fit.
{
 const {list,seen}=shaded,other=compare(list,seen,rays,225,.84,.21,{self:false,away:false,light:[.84,.21,1]})
 assert(other.wrong>other.all*.5,JSON.stringify(other))
}
// What is slim throws a slim shadow. The solids of these stay inside their size and fill little of it.
const parts=code=>{
 const list=[],put=(w,d,h,x,y,z,round)=>list.push({x:[x-w/2,x+w/2],y:[y-d/2,y+d/2],z:[z,h],size:w*d*(h-z)*(round?Math.PI/4:1)})
 AtlasSunCast.draw([{instanceId:'t',code,position:[0,0,0],rotation:0,ground:5,options:{}}],45,0,0,()=>0,null,{place(){},box:(x,y,w,d,h,z=0)=>put(w,d,h,x,y,z),drum:(x,y,r,h,z=0)=>put(2*r,2*r,h,x,y,z,true),rod(){},crown(){},house(){},part(){}})
 return list
}
for(const [code,most] of [['building.rooftop.antenna',.1],['building.rooftop.tank',.8],['street_furniture.bollard',.6],['utility.hydrant',.65],['transit.bus_stop.display',.6],['street_furniture.bike_rack',.1],['vehicle.motorcycle',.3]]){
 const [w,d,h]=ATLAS.items[code].design.dimensions,list=parts(code)
 assert(list.length>1&&list.reduce((s,q)=>s+q.size,0)<most*w*d*h,code+' throws the shadow of a box')
 assert(list.every(q=>q.x[0]>=-w/2-1&&q.x[1]<=w/2+1&&q.y[0]>=-d/2-1&&q.y[1]<=d/2+1&&q.z[1]<=h+1),code+' throws a larger shadow than itself')
}
const sum=k=>Object.values(total).reduce((s,r)=>s+r[k],0)
console.log('open shade ok: '+sum('all')+' points on lots, mountains and footbridges, '+sum('cast')+' in a cast shadow, '+(sum('wrong')/sum('all')*100).toFixed(2)+' % different')
