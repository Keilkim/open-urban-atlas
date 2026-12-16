// Find the bounded faces of the visible survey in the original mm plane.
// Virtual splits here never connect roads in the editor or move a vertex.
globalThis.AtlasMapBlocks=(()=>{
'use strict'
const cache=new WeakMap(),cropped=new WeakMap(),eps=1e-5
const cross=(x,y,u,v)=>x*v-y*u
const order=([x,y],[u,v])=>x-u||y-v
const spans=([x,y],s)=>x>=s.left-eps&&x<=s.right+eps&&y>=s.top-eps&&y<=s.bottom+eps
const bounds=([x,y],[u,v])=>({left:Math.min(x,u),right:Math.max(x,u),top:Math.min(y,v),bottom:Math.max(y,v)})
function onLine([x,y],[a,b],[u,v]){
 return Math.abs(cross(x-a,y-b,u-a,v-b))<=eps*(Math.abs(u-a)+Math.abs(v-b))
}
function inside(points,[x,y]){
 let yes=false
 for(let i=0,j=points.length-1;i<points.length;j=i++){
  const [u,v]=points[j],[a,b]=points[i]
  if((v>y)!==(b>y)&&x<u+(a-u)*(y-v)/(b-v))yes=!yes
 }
 return yes
}

// Split the flat drawing at true intersections, including a T that ends
// partway along a segment and coincident stretches of two surveyed ways.
// Only round computed crossings to the precision of a map angle preset.
function graph(shapes,clip){
 const nodes=new Map(),lines=[],unique=new Set()
 function node(p){
  const key=p.join(',')
  if(!nodes.has(key))nodes.set(key,{p,id:nodes.size,out:new Map()})
  return nodes.get(key)
 }
 let costX=0,costY=0
 for(const {kind,points} of shapes)if(kind==='road')for(let j=1;j<points.length;j++){
  let a=node(points[j-1]),b=node(points[j])
  if(a===b)continue
  if(order(a.p,b.p)>0)[a,b]=[b,a]
  const key=a.id+'/'+b.id
  if(unique.has(key))continue
  unique.add(key)
  const x=b.p[0]-a.p[0],y=b.p[1]-a.p[1]
  costX+=Math.abs(x);costY+=Math.abs(y)
  lines.push({...bounds(a.p,b.p),a,b,x,y,synthetic:points===clip?.points,split:new Set([a,b])})
 }
 const [low,high]=costX<=costY?['left','right']:['top','bottom']
 lines.sort((a,b)=>a[low]-b[low]||order(a.a.p,b.a.p)||order(a.b.p,b.b.p))
 let checks=0,splits=0
 function add(s,v){
  if(!s.split.has(v)){s.split.add(v);splits++}
 }
 for(const [i,s] of lines.entries())for(let j=i+1;j<lines.length;j++){
  const q=lines[j]
  if(q[low]>s[high])break
  // Adversarial files can have millions of pairwise crossings. Never
  // half-build a subdivision and offer a fill across a missing boundary.
  if(++checks>2000000||splits>30000)return null
  if(s.top>q.bottom||s.bottom<q.top||s.right<q.left||s.left>q.right)continue
  const [x,y]=s.a.p,dx=q.a.p[0]-x,dy=q.a.p[1]-y
  const det=cross(s.x,s.y,q.x,q.y),u=cross(dx,dy,s.x,s.y)
  if(!det){
   if(!u){
    for(const v of [q.a,q.b])if(spans(v.p,s))add(s,v)
    for(const v of [s.a,s.b])if(spans(v.p,q))add(q,v)
   }
   continue
  }
  const t=cross(dx,dy,q.x,q.y)/det,k=u/det
  if(t<0||t>1||k<0||k>1)continue
  const v=t===0?s.a:t===1?s.b:k===0?q.a:k===1?q.b:
   node([x+t*s.x,y+t*s.y].map(n=>Math.round(n*1e5)/1e5+0))
  add(s,v);add(q,v)
 }
 for(const s of lines){
  const column=Math.abs(s.y)>Math.abs(s.x)?1:0
  const path=[...s.split].sort((a,b)=>a.p[column]-b.p[column]||order(a.p,b.p))
  for(let i=1;i<path.length;i++){
   const a=path[i-1],b=path[i],prev=a.out.get(b),synthetic=s.synthetic
   if(prev){
    if(!synthetic)prev.synthetic=prev.back.synthetic=false
    continue
   }
   const angle=(a,b)=>Math.atan2(b.p[1]-a.p[1],b.p[0]-a.p[0])
   const f={to:b,angle:angle(a,b),synthetic},r={to:a,angle:angle(b,a),synthetic}
   a.out.set(b,f);b.out.set(a,r)
   f.back=r;r.back=f
  }
 }
 // Follow the preceding ray at each vertex. The interior then has
 // positive signed area in east/south coordinates, the exterior negative.
 for(const v of nodes.values()){
  const rays=[...v.out.values()].sort((a,b)=>a.angle-b.angle)
  for(let i=0;i<rays.length;i++)rays[i].back.next=rays.at(i-1)
 }
 return {nodes,lines}
}

function contour(loop){
 if(loop.length<3)return
 // Collinear survey points must not break a frontage into many short
 // candidates when deciding the alignment of the land's paving grid.
 const ring=loop.map((v,i)=>({p:v.p,synthetic:v.out.get(loop[(i+1)%loop.length]).synthetic}))
  .filter(({p,synthetic},i,a)=>synthetic!==a.at(i-1).synthetic||!onLine(p,a.at(i-1).p,a[(i+1)%a.length].p))
 if(ring.length<3)return
 let start=0
 for(let i=1;i<ring.length;i++)if(order(ring[i].p,ring[start].p)<0)start=i
 const chain=ring.slice(start).concat(ring.slice(0,start)),points=chain.map(s=>s.p)
 const [x,y]=points[0],box=bounds(points[0],points[0])
 let area=0,longest=0,angleDeg=0,street=false
 for(const [i,[a,b]] of points.entries()){
  const [u,v]=points[(i+1)%points.length]
  area+=cross(a-x,b-y,u-x,v-y)/2
  box.left=Math.min(box.left,a);box.top=Math.min(box.top,b)
  box.right=Math.max(box.right,a);box.bottom=Math.max(box.bottom,b)
  const length=Math.hypot(u-a,v-b)
  const angle=(Math.atan2(v-b,u-a)*180/Math.PI+180)%180
  // A temporary drag edge may be longer than the actual frontage.
  // Use its angle only where no real road bounds this particular face.
  const {synthetic}=chain[i]
  if(synthetic&&street)continue
  if(!synthetic&&!street){street=true;longest=0}
  if(length>longest+eps||Math.abs(length-longest)<=eps&&angle<angleDeg){
   longest=length
   angleDeg=angle
  }
 }
 if(Math.abs(area)>=1)return {points,area,box,angleDeg,holes:[],street}
}

function subdivision(shapes,ring){
 const clip=ring&&{kind:'road',points:[...ring,ring[0]]}
 const graphData=graph(clip?[...shapes,clip]:shapes,clip)
 if(!graphData)return {faces:[],edges:[]}
 const {nodes,lines}=graphData,inner=[],outer=[]
 for(const v of nodes.values())for(const first of v.out.values()){
  if(first.used)continue
  // Peel off loops when a point is visited twice. Dead ends and bridges
  // come back over themselves and contribute no area to either face.
  const stack=[v],seen=new Map([[v,0]])
  for(let edge=first;!edge.used;edge=edge.next){
   edge.used=true
   const vertex=edge.to
   if(!seen.has(vertex)){
    seen.set(vertex,stack.length);stack.push(vertex)
    continue
   }
   const at=seen.get(vertex),cycle=contour(stack.slice(at))
   if(cycle)(cycle.area>0?inner:outer).push(cycle)
   while(stack.length>at+1)seen.delete(stack.pop())
  }
 }
 inner.sort((a,b)=>a.area-b.area||order(a.points[0],b.points[0]))
 // A disconnected loop within another block is a hole in that block.
 // Its first edge's midpoint avoids a shared vertex at a tangent.
 for(const hole of outer){
  const [[a,b],[u,v]]=hole.points,p=[(a+u)/2,(b+v)/2]
  const {left,right,top,bottom}=hole.box
  const host=inner.find(f=>f.area>Math.abs(hole.area)+eps&&f.box.left<=left&&f.box.right>=right&&
   f.box.top<=top&&f.box.bottom>=bottom&&inside(f.points,p))
  if(host)host.holes.push(hole)
 }
 const faces=inner.map(({points,holes,angleDeg,area})=>({
  points,holes:holes.map(h=>h.points),angleDeg,areaMm2:holes.reduce((a,h)=>a+h.area,area)
 }))
 return {faces,boxes:inner.map(f=>f.box),streets:inner.map(f=>f.street),
  edges:lines.map(({a,b})=>({...bounds(a.p,b.p),a:a.p,end:b.p}))}
}
function current(shapes){
 if(!cache.has(shapes))cache.set(shapes,subdivision(shapes))
 return cache.get(shapes)
}
function faces(shapes){return current(shapes).faces}
function locate({faces,boxes,edges,streets},pos,requireStreet=false){
 if(edges.some(s=>spans(pos,s)&&onLine(pos,s.a,s.end)))return null
 const i=faces.findIndex((f,i)=>spans(pos,boxes[i])&&inside(f.points,pos)&&!f.holes.some(h=>inside(h,pos)))
 return i<0||requireStreet&&!streets[i]?null:faces[i]
}
function face(shapes,pos,optionalRing){
 if(!Number.isFinite(pos?.[0])||!Number.isFinite(pos?.[1]))return null
 // An open crop may be bounded by the user's drag. Compute this one
 // subdivision on release without changing or caching the survey.
 if(optionalRing&&(!Array.isArray(optionalRing)||optionalRing.length<3||
   !optionalRing.every(p=>Number.isFinite(p?.[0])&&Number.isFinite(p?.[1]))||
   !inside(optionalRing,pos)))return null
 return locate(optionalRing?subdivision(shapes,optionalRing):current(shapes),pos)
}
function atCrop(shapes,pos,rect){
 if(!Number.isFinite(pos?.[0])||!Number.isFinite(pos?.[1])||
   !Array.isArray(rect)||rect.length!==4||!rect.every(Number.isFinite))return null
 const [x,y,u,v]=rect
 if(!(x<pos[0]&&pos[0]<u&&y<pos[1]&&pos[1]<v))return null
 let prev=cropped.get(shapes)
 if(!prev||rect.some((n,i)=>n!==prev.rect[i])){
  prev={rect:rect.slice(),plan:subdivision(shapes,[[x,y],[u,y],[u,v],[x,v]])}
  cropped.set(shapes,prev)
 }
 return locate(prev.plan,pos,true)
}

// Site vertices are rounded to whole millimetres on import. Allow only
// the diagonal of the half-millimetre rounding error on each axis.
const snap=Math.SQRT1_2+eps
function match([x,y],[u,v],edges){
 const dx=u-x,dy=v-y,length=Math.hypot(dx,dy),c=dx/length,s=dy/length
 const parts=[]
 for(const {a,b,sign} of edges){
  if(Math.abs(cross(a[0]-x,a[1]-y,c,s))>snap||Math.abs(cross(b[0]-x,b[1]-y,c,s))>snap)continue
  const start=(a[0]-x)*c+(a[1]-y)*s,end=(b[0]-x)*c+(b[1]-y)*s
  const lo=Math.min(start,end),hi=Math.max(start,end)
  if(hi<=eps||lo>=length-eps)continue
  parts.push({lo,hi,side:start<end?sign:-sign})
 }
 let covered=0,side=0
 for(const span of parts.sort((a,b)=>a.lo-b.lo)){
  if(span.lo>covered+snap||side&&side!==span.side)return
  covered=Math.max(covered,span.hi)
  side=span.side
 }
 if(side&&covered>=length-snap)return side>0?'right':'left'
}
function banks(shapes,site){
 const edges=[],out=[]
 for(const [j,ring] of [site.points,...(site.holes||[])].entries()){
  let area=0
  for(const [i,[x,y]] of ring.entries()){
   const [a,b]=ring.at(i-1),[u,v]=ring[0]
   area+=cross(a-u,b-v,x-u,y-v)
  }
  const sign=Math.sign(area)*(j?-1:1)
  if(sign)for(const [i,b] of ring.entries())edges.push({a:ring.at(i-1),b,sign})
 }
 // The brush covers the complete source way. A partial match would
 // pave past a T, around the wrong side, or down another city block.
 for(const [index,{kind,points}] of shapes.entries())if(kind==='road'){
  let key
  for(let i=1;i<points.length;i++){
   const side=match(points[i-1],points[i],edges)
   if(!side||key&&side!==key){key=null;break}
   key=side
  }
  if(key)out.push({index,key})
 }
 return out
}
return {face,faces,atCrop,banks}
})()
