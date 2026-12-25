// Imported streets share exact world-space vertices. Preserve their centre
// lines, and construct the kerb returns separately, in the same mm plane.
globalThis.AtlasMapJoins=(()=>{
'use strict'
const dot=(a,b)=>a.x*b.x+a.y*b.y
const cross=(a,b)=>a.x*b.y-a.y*b.x
const turn=(a,b)=>Math.atan2(cross(a,b),dot(a,b))
const step=(p,u,d,h=0)=>[p[0]+u.x*d-u.y*h,p[1]+u.y*d+u.x*h]
// Use one tolerance for merging nearly parallel lanes, skipping straight
// continuations and deciding whether paint has to stop at a branch.
const tolerance=.24,parallel=Math.cos(tolerance)
function graph(shapes){
 const points=new Map()
 function end(i,j,sign){
  const road=shapes[i],p=road.points[j],q=road.points[j+sign],key=p.join(',')
  if(!points.has(key))points.set(key,{p,arms:[]})
  const at=points.get(key),dx=q[0]-p[0],dy=q[1]-p[1],len=Math.hypot(dx,dy)
  const arm={at,i,j,sign,x:dx/len,y:dy/len,len,h:road.widthMm/2,angle:Math.atan2(dy,dx)}
  at.arms.push(arm)
  return arm
 }
 for(const [i,road] of shapes.entries())if(road.kind==='road'){
  for(let j=1;j<road.points.length;j++){
   const a=end(i,j-1,1),b=end(i,j,-1)
   a.back=b;b.back=a
  }
 }
 return points.values()
}
// Measure the straight run through survey points and opposite-bank tees.
// A centre line can use the whole run. Returns share their bank with the
// next facing corner. Stop at a change of width or bearing.
function room(ray,side=0,offset=0){
 if(!side&&ray.reach!=null)return ray.reach
 let a=ray,d=0
 while(a){
  d+=a.len
  const b=a.back,near=side>0?b.left:side<0?b.right:null
  if(near)return (d-offset-near.offset)/2
  if(d>200000)break
  a=null
  let best=.99995
  for(const u of b.at.arms)if(u.h===ray.h&&dot(u,ray)>best){
   best=dot(u,ray);a=u
  }
 }
 if(!side)ray.reach=d
 return d-offset
}
// Last point on a's centre (h=0) or facing edge (h=a.h) covered by b.
// The intersection of the infinite lines can be far beyond a short arm.
// Outside b's straight run, intersect its actual round end instead.
function covered(a,b,h=0){
 const sin=Math.abs(cross(a,b)),cos=dot(a,b)
 const along=(h+cos*b.h)/sin
 const cap=y=>Math.abs(y)>b.h?null:Math.sqrt(Math.max(0,b.h*b.h-y*y))
 if(along<=0)return cap(h)??0
 const length=room(b)
 if(along<=length)return Math.max(0,(b.h+cos*h)/sin)
 const end=cap(h-sin*length)
 return end==null?0:Math.max(0,cos*length+end)
}
// Group neighbouring bearings on a circle, including the group that
// straddles ±π. For a split approach of equal width, its two exposed edges
// belong to different arms. Picking one by array order flips the returns
// when the survey direction or the coordinate axes are reversed.
function approaches(arms){
 arms.sort((a,b)=>a.angle-b.angle||b.h-a.h||room(b)-room(a))
 const groups=[]
 for(const a of arms){
  const last=groups.at(-1)?.at(-1)
  if(!last||dot(last,a)<=parallel)groups.push([a])
  else if(Math.abs(cross(last,a))>1e-10)groups.at(-1).push(a)
 }
 if(groups.length>1&&dot(groups[0][0],groups.at(-1).at(-1))>parallel){
  groups[0]=groups.pop().concat(groups[0])
 }
 return groups.map(group=>{
  const h=Math.max(...group.map(a=>a.h))
  const wide=group.filter(a=>a.h===h)
  return {left:wide[0],right:wide.at(-1)}
 })
}
function curve(q,a,angle,k,r){
 const start=step(q,a,r*k),c=step(start,a,0,r)
 const span=angle-Math.PI
 const count=Math.max(4,Math.ceil(-span*20))
 return Array.from({length:count+1},(_,i)=>{
  const t=a.angle-Math.PI/2+span*i/count
  return [c[0]+r*Math.cos(t),c[1]+r*Math.sin(t)]
 })
}
function plan(shapes){
 const {design,classes}=AtlasRoadJoins
 const cuts=new Map(),edges=new Map(),nodes=[],corners=[],pairs=[]
 function trim(a,side,d){
  const bank=edges.get(a.i)[side*a.sign]
  if(!bank.has(a.j))bank.set(a.j,{before:0,after:0})
  bank.get(a.j)[a.sign<0?'before':'after']=Math.min(room(a),Math.max(0,d))
 }
 const blocked=AtlasMapClearance.prepare(shapes)
 for(const {p,arms} of graph(shapes)){
  if(arms.length<2||arms.length>12)continue
  // A bend within one survey line belongs to the original geometry.
  if(arms.length===2&&(arms[0].i===arms[1].i||dot(...arms)<-parallel))continue
  const rays=approaches(arms)
  if(rays.length<2||rays.length===2&&rays.every((g,i)=>dot(g.right,rays[1-i].left)<-parallel))continue
  const kind=({2:'bend',3:'tee',4:'cross'})[rays.length]||'multi'
  const wide=Math.max(...arms.map(a=>a.h))
  const base=Math.max(...arms.map(a=>classes[shapes[a.i].roadClass||'local'][1]))
  const node={p,kind,ids:[...new Set(arms.map(a=>a.i))],corners:[],...design(kind,base,wide)}
  nodes.push(node)
  for(const a of arms){
   if(!edges.has(a.i))edges.set(a.i,{'-1':new Map(),1:new Map()})
   if(kind==='bend')continue
   let cut=0
   for(const b of arms)if(Math.abs(dot(a,b))<=parallel)cut=Math.max(cut,covered(a,b))
   if(!cuts.has(a.i))cuts.set(a.i,new Map())
   const marks=cuts.get(a.i)
   if(!marks.has(a.j))marks.set(a.j,{before:0,after:0})
   marks.get(a.j)[a.sign<0?'before':'after']=Math.min(room(a),cut)
  }
  for(let i=0;i<rays.length;i++){
   const a=rays[i].right,b=rays[(i+1)%rays.length].left,angle=turn(a,b)
   if(angle<=0||angle>Math.PI-tolerance)continue
   // Intersect the two offset straight edges. Their tangent setback
   // scales by cot(angle/2); a right angle gives exactly the native R.
   const sin=cross(a,b),cos=dot(a,b)
   const u=(b.h+a.h*cos)/sin,v=(a.h+b.h*cos)/sin
   a.right={offset:covered(a,b,a.h)};b.left={offset:covered(b,a,b.h)}
   pairs.push({a,b,u,v,angle,node})
  }
 }
 for(const {a,b,u,v,angle,node} of pairs){
  const k=1/Math.tan(angle/2),q=step(node.p,a,u,a.h)
  // A near-parallel fork can put the tangent a whole block away. Limit
  // its total setback to the same design's 45° return. If the straight
  // edges already meet beyond that point, leave their natural junction.
  const limit=angle<Math.PI/4?(node.preferred+Math.max(a.h,b.h))*(1+Math.SQRT2):Infinity
  const available=Math.min(room(a,1,u),room(b,-1,v),limit-Math.max(u,v))/k
  const max=Math.min(node.preferred,100*Math.floor(available/100+1e-7))
  trim(a,1,a.right.offset);trim(b,-1,b.left.offset)
  if(max<=0||Math.min(u,v)+k*max<0)continue
  // Shrink only the obstructed corner. Search in native 100 mm steps;
  // the unrounded pavement is already checked by AtlasMapShapes.overlaps.
  const fits=r=>!blocked([q,...curve(q,a,angle,k,r)])
  let r=max
  if(!fits(r)){
   let lo=0,hi=Math.ceil(max/100)
   while(hi-lo>1){
    const mid=Math.floor((hi+lo)/2)
    if(fits(mid*100))lo=mid
    else hi=mid
   }
   r=lo*100
  }
  if(!r||Math.min(u,v)+k*r<0)continue
  trim(a,1,u+k*r);trim(b,-1,v+k*r)
  const arc=curve(q,a,angle,k,r)
  const center=step(arc[0],a,0,r)
  const corner={p:node.p,ids:[a.i,b.i],ends:[a.j,b.j],sides:[a.sign,-b.sign],r,arc,center}
  node.corners.push(corner)
  corners.push(corner)
 }
 return {nodes,corners,cuts,edges}
}
// Editor edits replace the shape array, including changes to buildings
// that constrain a return. Share its plan across drawing and hit checks.
// Call plan() for mutable input or if the result needs to be modified.
const plans=new WeakMap()
// Walks, crossings and paint do not bear on a return. While a brush shows what
// it would lay, one array after another differs in nothing else.
let recent=[]
const alike=(a,b)=>a===b||a.kind===b.kind&&a.widthMm===b.widthMm&&a.roadClass===b.roadClass&&(a.points===b.points||
 a.points.length===b.points.length&&a.points.every(([x,y],i)=>x===b.points[i][0]&&y===b.points[i][1]))
function cached(shapes){
 if(!plans.has(shapes)){
  const twin=recent.find(list=>list.length===shapes.length&&list.every((s,i)=>alike(s,shapes[i])))
  plans.set(shapes,twin?plans.get(twin):plan(shapes))
  recent=[shapes,...recent.filter(s=>s!==twin)].slice(0,4)
 }
 return plans.get(shapes)
}
return {plan,cached}
})()
