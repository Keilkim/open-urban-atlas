// 산. Ground of the same rank as a lot: tiles that touch are one mountain, the
// higher the further its middle is from the edge. Nothing stands on it, so all that
// is worked out here is where its trees and rocks are. That follows from the tiles
// alone and is not saved.
(function(root){
'use strict'
const code='landscape.mountain',supports=o=>(o?.code??o)===code
// Trees stand 2.3 m apart, on a large tile a little further. A tile is drawn in pieces of two trees each way, so that a
// house beside it is hidden by those in front of it only. `REACH` is how far away a
// tree can still lie behind the outline of another one.
const STEP=2300,WIDE=2600,LARGE=30000,PIECE=6000,REACH=9000,TOUCH=10,MESH=4,HEM=600
const LEAF=0,PINE=1,ROCK=2
// How steep it is near the edge and further in, in height for each step inwards.
const FOOT=8000,steep=.98,flat=.62
const kept=new Map(),looks=new Map(),MOST=4000
function chance(a,b,c=0){
 let n=Math.imul(a|0,374761393)^Math.imul(b|0,668265263)^Math.imul((c|0)+11,1274126177)
 n=Math.imul(n^n>>>15,2246822519)
 n=Math.imul(n^n>>>13,3266489917)
 return ((n^n>>>16)>>>0)/4294967296
}
function digest(text,seed=0){
 let a=0xdeadbeef^seed,b=0x41c6ce57^seed
 for(let i=0;i<text.length;i++){
  const c=text.charCodeAt(i)
  a=Math.imul(a^c,2654435761)
  b=Math.imul(b^c,1597334677)
 }
 return [a^b>>>16,b^a>>>13].map(n=>(n>>>0).toString(36)).join('')
}
const seedOf=id=>parseInt(digest(String(id)).slice(0,6),36)
// Smooth between 0 and 1, hills and hollows about `wide` apart.
function swell(x,y,wide,seed){
 const u=x/wide,v=y/wide,i=Math.floor(u),j=Math.floor(v),s=t=>t*t*(3-2*t),a=s(u-i),b=s(v-j)
 const at=(k,l)=>chance(i+k,j+l,seed)
 return (at(0,0)*(1-a)+at(1,0)*a)*(1-b)+(at(0,1)*(1-a)+at(1,1)*a)*b
}
const size=o=>root.AtlasSizes?.of(code,o.options)||{widthMm:12000,depthMm:12000,wood:'mixed',...o.options}
const turnOf=o=>((o.rotation||0)+(o.options?.mapAngleDeg||0))*Math.PI/180
function turned([x,y],t){
 const c=Math.round(Math.cos(t)*1e9)/1e9,s=Math.round(Math.sin(t)*1e9)/1e9
 return [x*c-y*s,x*s+y*c]
}
function boxOf(o){
 const {widthMm:w,depthMm:d}=size(o),[u,v]=(o.rotation||0)%180?[d,w]:[w,d],[x,y]=o.position
 return [x-u/2,y-v/2,x+u/2,y+v/2]
}
// Tiles that share a stretch of their sides, at one height.
const meets=(a,b)=>{
 const x=Math.min(a[2],b[2])-Math.max(a[0],b[0]),y=Math.min(a[3],b[3])-Math.max(a[1],b[1])
 return x>-TOUCH&&y>-TOUCH&&Math.max(x,y)>TOUCH
}
function groups(objects){
 const rows=objects.filter(supports).map((o,i)=>({o,i,free:!!o.options?.mapAngleDeg,box:o.options?.mapAngleDeg?null:boxOf(o)})),out=[]
 const left=new Set(rows)
 for(const first of rows)if(left.delete(first)){
  const group=[first]
  if(!first.free)for(const p of group)for(const q of left)
   if(!q.free&&Math.abs((p.o.position[2]||0)-(q.o.position[2]||0))<=TOUCH&&meets(p.box,q.box)){left.delete(q);group.push(q)}
  out.push(group.sort((a,b)=>a.i-b.i))
 }
 return out
}
// The sides of rectangles that lie against no other one, as lines.
function edges(boxes){
 return boxes.flatMap((b,n)=>[0,1,2,3].flatMap(k=>{
  const j=1-k%2,at=b[k]
  let runs=[[b[j],b[j+2]]]
  for(const [m,c] of boxes.entries())if(m!==n&&c[k%2]<at+TOUCH&&c[k%2+2]>at-TOUCH&&(k<2?c[k%2]<at-TOUCH:c[k%2+2]>at+TOUCH))
   runs=runs.flatMap(([lo,hi])=>[[lo,Math.min(hi,c[j])],[Math.max(lo,c[j+2]),hi]].filter(([a,z])=>z-a>TOUCH))
  return runs.map(([lo,hi])=>k%2?[[lo,at],[hi,at]]:[[at,lo],[at,hi]])
 }))
}
const away=([x,y],[[a,b],[c,d]])=>Math.hypot(x-Math.max(a,Math.min(c,x)),y-Math.max(b,Math.min(d,y)))
const rise=d=>d<FOOT?d*steep:FOOT*steep+(d-FOOT)*flat

// Everything on one mountain, in the frame of its first tile, which stays where it
// is when others are added.
function grow(tiles){
 const boxes=tiles.map(t=>t.box),border=edges(boxes),trees=[]
 const inside=p=>border.reduce((n,e)=>Math.min(n,away(p,e)),Infinity)
 // The ground below the trees. A meadow runs around the foot of it.
 const height=(x,y,d=inside([x,y]))=>rise(Math.max(0,d-HEM))*(.72+.56*swell(x,y,13000,7))
 for(const [n,{box:[l,t,r,b],seed,wood}] of tiles.entries()){
  const step=Math.max(r-l,b-t)>LARGE?WIDE:STEP,across=Math.max(2,Math.round((r-l)/step)),down=Math.max(2,Math.round((b-t)/step)),[u,v]=[(r-l)/across,(b-t)/down]
  for(let i=0;i<across;i++)for(let j=0;j<down;j++){
   const any=k=>chance(i*7+k,j*13+k*3,seed)
   const x=l+u*(i+.5+(any(1)-.5)*.5+(j%2?.12:-.12)),y=t+v*(j+.5+(any(2)-.5)*.5)
   const d=inside([x,y]),h=height(x,y,d)
   trees.push({n,x,y,d,h,wood,a:any(3),b:any(4),c:any(5),grove:swell(x,y,9000,31)})
  }
 }
 const top=trees.reduce((m,q)=>Math.max(m,q.h),0)
 // Bare granite shows near the top of a higher one, and a boulder here and there.
 for(const q of trees){
  const bare=top>6500&&q.h>top*.84?.8:q.d>3500&&q.h>3000?.05:0
  const pine=q.wood==='pine'?.9:q.wood==='autumn'?.16:q.grove>.6?.72:.1
  q.kind=q.c<bare?ROCK:q.a<pine?PINE:LEAF
  q.r=Math.min(q.kind===PINE?1650+q.b*350:1750+q.b*600,650+q.d*.95)
 }
 return {boxes,border,trees,height}
}
// The heights of the ground at the corners of a grid over a piece, row by row.
const grid=(u,v,at)=>Array.from({length:(MESH+1)**2},(_,k)=>Math.round(at([u*(k%(MESH+1)/MESH-.5),v*(Math.floor(k/(MESH+1))/MESH-.5)])))
const whole=q=>[q.x,q.y,q.h,q.r].map(Math.round).concat(q.kind,Math.floor(q.a*97)%4+4*(q.wood==='autumn'?1:0),Math.round(q.b*99))
function remember(look){
 const key=digest(JSON.stringify(look))
 looks.delete(key)
 looks.set(key,look)
 while(looks.size>MOST)looks.delete(looks.keys().next().value)
 return key
}
// The pieces of every tile: `at` in the tile itself, and the key of what is on it.
function pieces(group){
 const base=group[0].o.position,free=group[0].free
 const tiles=group.map(({o,box})=>{
  const {widthMm:w,depthMm:d,wood}=size(o)
  return {box:free?[-w/2,-d/2,w/2,d/2]:box.map((v,i)=>Math.round(v-base[i%2])),seed:seedOf(o.instanceId??'card'),wood}
 })
 const key=JSON.stringify([free,tiles,group.map(({o})=>o.rotation||0)]),old=kept.get(key)
 if(old){kept.delete(key);kept.set(key,old);return old}
 const {boxes,border,trees,height}=grow(tiles),out=group.map(({o},n)=>{
  const {widthMm:w,depthMm:d}=size(o),nx=Math.max(1,Math.round(w/PIECE)),ny=Math.max(1,Math.round(d/PIECE)),[u,v]=[w/nx,d/ny]
  const t=free?0:turnOf(o),[cx,cy]=free?[0,0]:[0,1].map(i=>o.position[i]-base[i])
  const local=([x,y])=>turned([x-cx,y-cy],-t),outer=p=>turned(p,t).map((c,i)=>c+[cx,cy][i]),own=trees.filter(q=>q.n===n)
  const placed=own.map(q=>{const [x,y]=local([q.x,q.y]);return {q,i:Math.min(nx-1,Math.max(0,Math.floor((x+w/2)/u))),j:Math.min(ny-1,Math.max(0,Math.floor((y+d/2)/v)))}})
  const list=[]
  for(let i=0;i<nx;i++)for(let j=0;j<ny;j++){
   const at=[-w/2+u*(i+.5),-d/2+v*(j+.5)],here=new Set(placed.filter(p=>p.i===i&&p.j===j).map(p=>p.q))
   const mine=q=>{const [x,y]=local([q.x,q.y]);return whole({...q,x:x-at[0],y:y-at[1]})}
   const shift=p=>local(p).map((c,k)=>Math.round(c-at[k]))
   const close=(x,y)=>Math.max(Math.abs(x)-u/2,Math.abs(y)-v/2)<REACH
   const plate=[-u/2,-v/2,u/2,v/2].map(Math.round)
   const near=trees.filter(q=>!here.has(q)).map(mine).filter(([x,y])=>close(x,y))
   const ground=boxes.map(([l,t,r,b])=>{const [p,q]=[shift([l,t]),shift([r,b])];return [Math.min(p[0],q[0]),Math.min(p[1],q[1]),Math.max(p[0],q[0]),Math.max(p[1],q[1])]})
    .filter(b=>b[0]<u/2+REACH&&b[2]>-u/2-REACH&&b[1]<v/2+REACH&&b[3]>-v/2-REACH)
   // The part of the outer edge that belongs to this piece.
   const rim=border.map(e=>e.map(shift)).flatMap(([p,q])=>{
    const k=Math.abs(p[0]-q[0])<Math.abs(p[1]-q[1])?1:0,m=1-k,[lo,hi]=[Math.min(p[k],q[k]),Math.max(p[k],q[k])],half=[u/2,v/2]
    if(Math.abs(Math.abs(p[m])-half[m])>TOUCH)return []
    const [a,z]=[Math.max(lo,-half[k]),Math.min(hi,half[k])].map(Math.round)
    return z-a>TOUCH?[[a,z].map(c=>k?[p[0],c]:[c,p[1]])]:[]
   })
   const hill=grid(u,v,([x,y])=>height(...outer([x+at[0],y+at[1]])))
   list.push({at,widthMm:u,depthMm:v,key:remember({plate,hill,trees:[...here].map(mine),near,ground,rim})})
  }
  return list
 })
 kept.set(key,out)
 while(kept.size>400)kept.delete(kept.keys().next().value)
 return out
}
// For each tile what R.expand needs to take it apart, see recipes.js.
function plan(objects){
 const found=new Map()
 for(const group of groups(objects)){
  let list=pieces(group)
  // A picture of long ago may have pushed a piece out of the memory.
  if(list.some(row=>row.some(p=>!looks.has(p.key)))){kept.clear();list=pieces(group)}
  group.forEach(({o},n)=>found.set(o.instanceId,list[n]))
 }
 return found
}
// A tile by itself, for its card and the saved pictures.
function alone(options){
 const {widthMm:w,depthMm:d,wood}=size({options}),box=[-w/2,-d/2,w/2,d/2],{border,trees,height}=grow([{box,seed:seedOf('card'),wood}])
 return {plate:box,hill:grid(w,d,p=>height(...p)),trees:trees.map(whole),near:[],ground:[box],rim:border}
}
const look=(joined,options)=>joined&&looks.get(joined.pattern)||alone(options)
// Where a tile goes on from a mountain next to it: right against it, and in one line
// with its sides or its middle if that is near. Over a mountain it goes to its side.
const PULL=3000
function beside(item,objects,pull=PULL){
 const tiles=objects.filter(o=>supports(o)&&o.instanceId!==item.instanceId&&!o.options?.mapAngleDeg&&Math.abs((o.position[2]||0)-(item.position[2]||0))<=TOUCH).map(boxOf)
 if(!tiles.length||item.options?.mapAngleDeg)return null
 const a=boxOf(item),over=b=>[0,1].every(i=>Math.min(a[i+2],b[i+2])-Math.max(a[i],b[i])>TOUCH),spots=[]
 for(const b of tiles){
  const inside=over(b)
  for(const i of [0,1])for(const step of [b[i]-a[i+2],b[i+2]-a[i]]){
   const j=1-i,away=Math.max(b[j]-a[j+2],a[j]-b[j+2])
   if(!inside&&(Math.abs(step)>pull||away>pull))continue
   const lines=[b[j]-a[j],b[j+2]-a[j+2],(b[j]+b[j+2]-a[j]-a[j+2])/2].filter(n=>Math.abs(n)<=pull)
   for(const across of lines.length?lines:away<-1000?[0]:[])spots.push(i?[across,step]:[step,across])
  }
 }
 const free=([x,y])=>!tiles.some(b=>Math.min(a[2]+x,b[2])-Math.max(a[0]+x,b[0])>TOUCH&&Math.min(a[3]+y,b[3])-Math.max(a[1]+y,b[1])>TOUCH)
 const best=spots.sort((p,q)=>Math.hypot(...p)-Math.hypot(...q)).find(free)
 return best?[Math.round(item.position[0]+best[0]),Math.round(item.position[1]+best[1]),item.position[2]||0]:null
}
// A corner that is drawn near the side of a mountain lies on it.
function corner([x,y,z=0],objects,pull=PULL/2){
 const near=[[],[]]
 for(const o of objects)if(supports(o)&&!o.options?.mapAngleDeg){
  const b=boxOf(o),p=[x,y]
  for(const i of [0,1])if(p[1-i]>=b[1-i]-pull&&p[1-i]<=b[3-i]+pull)for(const n of [b[i],b[i+2]])if(Math.abs(n-p[i])<=pull)near[i].push(n)
 }
 const at=[x,y].map((n,i)=>near[i].sort((a,b)=>Math.abs(a-n)-Math.abs(b-n))[0])
 return {position:[at[0]??Math.round(x/100)*100,at[1]??Math.round(y/100)*100,z],exact:at.map(n=>n!==undefined)}
}
root.AtlasMountains={code,supports,groups,plan,alone,look,edges,beside,corner,LEAF,PINE,ROCK}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasMountains
})(globalThis)
