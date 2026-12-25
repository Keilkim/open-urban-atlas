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
// With a ring also the pieces that this cuts out of the land.
function faces(shapes,ring){return (ring?subdivision(shapes,ring):current(shapes)).faces}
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
// The plan follows the outer ring, then the holes. Clipping a long source
// way to each frontage avoids paving the next block on the same street.
function boundaries(site){
 const edges=[]
 for(const [j,ring] of [site.points,...(site.holes||[])].entries()){
  let area=0
  for(const [i,[x,y]] of ring.entries()){
   const [a,b]=ring.at(i-1),[u,v]=ring[0]
   area+=cross(a-u,b-v,x-u,y-v)
  }
  const sign=Math.sign(area)*(j?-1:1)
  if(sign)for(const [i,a] of ring.entries()){
   const b=ring[(i+1)%ring.length]
   edges.push({a,b,sign,order:edges.length})
  }
 }
 return edges
}
function matches([x,y],[u,v],edges){
 const dx=u-x,dy=v-y,length=Math.hypot(dx,dy),c=dx/length,s=dy/length
 const spans=[]
 for(const {a,b,sign,order} of edges){
  if(Math.abs(cross(a[0]-x,a[1]-y,c,s))>snap||Math.abs(cross(b[0]-x,b[1]-y,c,s))>snap)continue
  const start=(a[0]-x)*c+(a[1]-y)*s,end=(b[0]-x)*c+(b[1]-y)*s
  const lo=Math.min(start,end),hi=Math.max(start,end)
  if(hi<=snap||lo>=length-snap||hi-lo<=eps)continue
  const first=lo<snap?0:lo,last=hi>length-snap?length:hi
  const station=(Math.max(0,lo)+Math.min(length,hi))/2
  spans.push({first,last,key:(start<end?sign:-sign)>0?'right':'left',
   order:order+(station-start)/(end-start),from:start<end?a:b,to:start<end?b:a})
 }
 return {length,spans:spans.sort((a,b)=>a.first-b.first)}
}
const integer=p=>p.map(x=>Math.round(x)+0)
// Gentle bends and extra survey points are one continuous walk. Keep a
// break at a real corner so both approaches have independent width grips.
function straight([x,y],[u,v],[a,b]){
 const dx=u-x,dy=v-y,da=a-u,db=b-v
 return dx*da+dy*db>Math.cos(.24)*Math.hypot(dx,dy)*Math.hypot(da,db)
}
function roadParts({points},edges,index){
 const pieces=[]
 let distance=0
 function add(a,b,start,end,span){
  if(order(a,b)===0)return
  const last=pieces.at(-1),key=span?.key
  if(last&&last.key===key&&(!key||straight(last.points.at(-2),a,b))){
   last.points.push(b)
   last.length=end-last.start
   if(key)last.order=Math.min(last.order,span.order)
  }else pieces.push({index,key,points:[a,b],order:span?.order,start,length:end-start})
 }
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],{length,spans}=matches(a,b,edges)
  let cursor=0,p=a
  for(const span of spans){
   const {first,last,from,to}=span
   if(last<=cursor)continue
   if(first>cursor+snap){
    const q=integer(from)
    add(p,q,distance+cursor,distance+first)
    cursor=first;p=q
   }
   const q=last===length?b:integer(to)
   add(p,q,distance+cursor,distance+last,span)
   p=q;cursor=last
  }
  if(cursor<length)add(p,b,distance+cursor,distance+length)
  distance+=length
 }
 return pieces
}
const plans=new WeakMap()
function frontages(shapes,site){
 const prev=plans.get(site)
 if(prev?.shapes===shapes)return prev
 const edges=boundaries(site),ways=new Map(),sections=[]
 for(const [i,road] of shapes.entries())if(road.kind==='road'){
  const pieces=roadParts(road,edges,i)
  if(!pieces.some(p=>p.key))continue
  ways.set(i,pieces)
  for(const p of pieces)if(p.key)sections.push(p)
 }
 const plan={shapes,ways,sections:sections.sort((a,b)=>a.order-b.order)}
 plans.set(site,plan)
 return plan
}
function sections(shapes,site){return frontages(shapes,site).sections}
// Legacy query for the subset that needs no clipping along a source way.
function banks(shapes,site){
 const out=[]
 for(const [index,parts] of frontages(shapes,site).ways){
  const key=parts[0].key
  if(key&&parts.every(p=>p.key===key))out.push({index,key})
 }
 return out
}

// Keep the original road ID on its first section and preserve the opposite
// bank. Crossing positions are fractions of a way, so rebase them in mm, and
// the gaps of a walk with them.
function split(road,parts){
 const last=parts.at(-1),total=last.start+last.length
 const rotation=road.sourceAngleDeg!=null?road.sourceAngleDeg-AtlasMapEdits.frame(road).angle:0
 const rows=parts.map(({points,start,length},i)=>{
  const row={...road,points}
  if(i)delete row.assetId
  if(road.sourceAngleDeg!=null)row.sourceAngleDeg=(360+rotation+AtlasMapEdits.frame(row).angle)%360
  delete row.crossings
  if(road.walks){
   row.walks={}
   for(const [side,{gaps,...walk}] of Object.entries(road.walks)){
    const own=(gaps||[]).map(g=>g.map(t=>Math.max(0,Math.min(1,(t*total-start)/length)))).filter(([a,b])=>(b-a)*length>1)
    if(own.length!==1||own[0][1]-own[0][0]<1)row.walks[side]=own.length?{...walk,gaps:own}:walk
   }
   if(!Object.keys(row.walks).length)delete row.walks
  }
  return row
 })
 for(const crossing of road.crossings||[]){
  const d=crossing.at*total
  const i=parts.findLastIndex(p=>p.start<=d)
  const {start,length}=parts[i]
  const list=rows[i].crossings??=[]
  list.push({...crossing,at:Math.min(1,(d-start)/length)})
 }
 return rows
}
// Several blocks lie along one long way. Cut it wherever a side of one of them
// ends. A cut keeps the point of the block it comes from.
function cut(road,lists){
 if(lists.length===1)return lists[0]
 const stops=[],{points}=road
 for(const parts of lists)for(const {start,length,points:p} of parts)stops.push({at:start,p:p[0]},{at:start+length,p:p.at(-1)})
 stops.sort((a,b)=>a.at-b.at)
 const ends=stops.filter((s,i)=>!i||s.at-stops[i-1].at>1),along=[0]
 for(const [i,[x,y]] of points.entries())if(i)along.push(along[i-1]+Math.hypot(x-points[i-1][0],y-points[i-1][1]))
 return ends.slice(1).map((end,i)=>({start:ends[i].at,length:end.at-ends[i].at,
  points:[ends[i].p,...points.filter((_,k)=>along[k]>ends[i].at+1&&along[k]<end.at-1),end.p]}))
}
// The whole bank of a way as one section, for a street beside no block.
const wholes=new WeakMap()
function whole(shapes,index,key){
 if(!wholes.has(shapes))wholes.set(shapes,new Map())
 const plan=wholes.get(shapes),id=index+key
 if(!plan.has(id)){
  const part={index,key,points:shapes[index].points,order:0,start:0,length:AtlasMapEdits.frame(shapes[index]).lengthMm}
  plan.set(id,{source:index,parts:[part],part})
 }
 return plan.get(id)
}
// A block ends at the streets or, where they run off the map, at its edge.
const land=(shapes,pos,bounds)=>face(shapes,pos)||(bounds?atCrop(shapes,pos,bounds):null)
function ring(shapes,pos,bounds){
 const site=land(shapes,pos,bounds),wants=[]
 if(site)for(const [source,parts] of frontages(shapes,site).ways)for(const part of parts)if(part.key)wants.push({source,parts,part,site})
 return wants
}
// The side of the block that begins at this kerb.
function side(shapes,{index,key,x,y,u,v},bounds){
 const deep=(shapes[index].widthMm/2+100)*(key==='left'?-1:1),p=[x-v*deep,y+u*deep]
 let best=null,d=Infinity
 for(const want of ring(shapes,p,bounds))if(want.source===index&&want.part.key===key){
  const {distance}=AtlasMapFittings.nearest(want.part,p)
  if(distance<d){best=want;d=distance}
 }
 return best||whole(shapes,index,key)
}
// The sidewalk brush. A press means the nearest kerb or, with `round`, every
// side of the block. A drag means the sides that it ran along. `px` is a pixel
// in mm.
function brush(shapes,pos,{bounds,reach,px,round}){
 return {shapes,bounds,reach,px,round,pos,from:pos,last:null,sides:new Map(),run:0,way:0}
}
function extend(state,pos){
 const {shapes,bounds,reach,px,from,sides}=state
 const dx=pos[0]-from[0],dy=pos[1]-from[1],length=Math.hypot(dx,dy)
 state.pos=pos
 // Leave the tremor of a hand at rest out of it.
 if(length<5*px)return
 state.from=pos
 state.way+=length
 const n=Math.ceil(length/(8*px))
 for(let i=0;i<n;i++){
  const t=(i+.5)/n,kerb=AtlasMapFittings.kerb(shapes,[from[0]+dx*t,from[1]+dy*t],reach,state.last)
  state.last=kerb
  if(!kerb||Math.abs(dx*kerb.u+dy*kerb.v)<.75*length)continue
  const want=side(shapes,kerb,bounds),old=sides.get(want.part)
  if(old)old.run+=length/n
  else sides.set(want.part,{want,run:length/n})
  state.run+=length/n
 }
}
function wanted({shapes,bounds,reach,px,round,pos,sides,run,way}){
 if(run>=40*px&&(!round||run>way/2)){
  const list=[...sides.values()],least=Math.min(Math.max(24*px,run*.12),Math.max(...list.map(s=>s.run)))
  return list.filter(s=>s.run>=least).map(s=>s.want)
 }
 const all=round?ring(shapes,pos,bounds):[]
 if(all.length)return all
 const kerb=AtlasMapFittings.kerb(shapes,pos,reach)
 return kerb?[side(shapes,kerb,bounds)]:[]
}
// Lay the wanted banks that have no walk yet, and close the gaps of a walk where
// a house is gone. Each stays clear of the houses: `narrowed` counts the ones
// that had to be narrower, `lost` the places left out, `blocked` those with a
// house, and `fresh` marks the banks that changed. The caller commits the entire
// result as a single undoable edit.
function pave(shapes,wants,value,{changeSurface=false,solids}={}){
 const next=shapes.slice(),splits=new Map(),banks=[],missing=[],used=new Set()
 const old=({source,part})=>shapes[source].walks?.[part.key]
 let repainted=0
 for(const source of new Set(wants.map(w=>w.source))){
  const road=shapes[source],list=wants.filter(w=>w.source===source)
  const work=list.filter(w=>!old(w)||changeSurface&&old(w).surface!==value.surface)
  // A street with nothing to do stays in one piece.
  const parts=work.length?cut(road,[...new Set(work.map(w=>w.parts))]):[{points:road.points,start:0,length:Infinity}]
  const rows=parts.length===1?[{...road}]:split(road,parts),indices=rows.map((_,j)=>j?next.length+j-1:source)
  if(next.length+rows.length-1>AtlasMapShapes.maxShapes)throw Error('지도 도형이 너무 많아요. 구역을 줄이거나 한 구간에만 보도를 놓으세요.')
  for(const want of list)for(const [j,{points,start,length}] of parts.entries()){
   const {part,site}=want,{key}=part
   if(Math.min(start+length,part.start+part.length)-Math.max(start,part.start)<=1)continue
   const bank={...part,...(parts.length>1?{points,start,length}:{}),index:indices[j],source,site}
   const own=rows[j].walks?.[key]
   if(own&&work.includes(want)){
    const patch={...own}
    if(value.surface)patch.surface=value.surface
    else delete patch.surface
    rows[j].walks={...rows[j].walks,[key]:patch}
    used.add(source)
    repainted++
   }
   if(own){bank.own=rows[j].walks[key];bank.fresh=bank.own!==own}
   if(own&&!own.gaps)banks.push(bank)
   else if(!missing.some(b=>b.index===bank.index&&b.key===key))missing.push(bank)
  }
  rows.forEach((row,j)=>{next[indices[j]]=work.length?AtlasMapShapes.read([row])[0]:road})
  if(rows.length>1)splits.set(road.assetId,indices)
 }
 const {shapes:laid,plans}=AtlasMapWalkFit.lay(next,missing,value,{solids})
 let added=0,filled=0
 const failed=[]
 for(const {bank,walk} of plans){
  const {own}=bank
  if(own){
   // Put it back as it was unless there is less to leave out now.
   const share=w=>(w?.gaps||[]).reduce((n,[a,b])=>n+b-a,0)
   if(!walk||share(walk)>share(own)-1e-4)laid[bank.index]={...laid[bank.index],walks:{...laid[bank.index].walks,[bank.key]:own}}
   else{filled++;used.add(bank.source);bank.fresh=true}
  }else if(walk){added++;used.add(bank.source);bank.fresh=true}
  else{failed.push(bank);continue}
  banks.push(bank)
 }
 const idle=new Set(failed.map(b=>b.source).filter(i=>!used.has(i)&&splits.has(shapes[i].assetId)))
 if(idle.size){
  // No walk came of cutting these streets, so leave them whole.
  const rest=pave(shapes,wants.filter(w=>!idle.has(w.source)||old(w)),value,{changeSurface,solids})
  const mine=plans.filter(p=>!p.walk&&idle.has(p.bank.source))
  return {...rest,lost:rest.lost+mine.length,blocked:rest.blocked+mine.filter(p=>p.blocked).length}
 }
 banks.sort((a,b)=>a.order-b.order)
 return {shapes:added||filled||repainted?laid:shapes,splits,banks,added,filled,repainted,
  lost:plans.reduce((n,{walk})=>n+(walk?walk.gaps?.length||0:1),0),blocked:plans.reduce((n,p)=>n+p.blocked,0),
  narrowed:plans.filter(p=>p.walk&&!p.bank.own&&p.walk.walkWidthMm<value.walkWidthMm).length}
}
// Every inward bank of a block, or just one selected section.
function perimeter(shapes,site,value,only,changeSurface=false,solids){
 const wants=[]
 for(const [source,parts] of frontages(shapes,site).ways)for(const part of parts)
  if(part.key&&(!only||part===only))wants.push({source,parts,part,site})
 return pave(shapes,wants,value,{changeSurface,solids})
}
return {face,faces,atCrop,banks,sections,whole,ring,brush,extend,wanted,pave,perimeter}
})()
