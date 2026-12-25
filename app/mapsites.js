// Sites share the street survey's millimetre plane. A click binds the
// outline to a face. A drag makes an independent, editable local lot.
globalThis.AtlasMapSites=(()=>{
'use strict'
const integer=p=>p.slice(0,2).map(n=>Math.round(n)+0)
const contour=ring=>ring.map(integer).filter(([x,y],i,r)=>x!==r.at(i-1)[0]||y!==r.at(i-1)[1])
const contains=(s,p)=>AtlasMapShapes.contains(s.points,p)&&!s.holes?.some(h=>AtlasMapShapes.contains(h,p))
const deg=angle=>angle*Math.PI/180
const hint='블록 안을 누르면 전체를 채워요. 일부만 깔려면 원하는 만큼 끄세요.'
function face(shapes,seed,bounds){
 return AtlasMapBlocks.face(shapes,seed)||(bounds&&AtlasMapBlocks.atCrop(shapes,seed,bounds))
}
function fromFace(block){
 const holes=block.holes.map(contour)
 return {points:contour(block.points),...(holes.length?{holes}:{})}
}
// Older survey files did not store the crop. Recover its boundary only
// when the retained geometry still reaches both mirrored extents.
function legacyBounds(shapes){
 let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity
 for(const s of shapes)if(s.kind!=='site')for(const [x,y] of s.points){
  l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)
 }
 if(l<0&&t<0&&Math.abs(l+r)<=1&&Math.abs(t+b)<=1)return [l,t,r,b]
}
// Where the map ends, or nothing for streets that were drawn on their own.
const extent=scene=>scene.mapBounds||(scene.mapSource==='OpenStreetMap'?legacyBounds(scene.mapShapes):undefined)
// Two lots share a piece of ground if it is larger than the hairline that
// whole millimetres leave along a common side.
const SHARED=1e6
// Any point inside a face, a little off the middle of one of its sides.
function within({points,holes}){
 for(const [i,[x,y]] of points.entries()){
  const [u,v]=points[(i+1)%points.length],length=Math.hypot(u-x,v-y)
  for(const d of [100,10,1]){
   const p=[(x+u)/2-(v-y)/length*d,(y+v)/2+(u-x)/length*d]
   if(contains({points,holes},p))return p
  }
 }
}
// Lots side by side at an angle miss each other by a millimetre. Give them the
// same points along the side they share, so that no hairline stays between them.
function weld(lots){
 const known=[],near=([x,y],[u,v])=>Math.hypot(u-x,v-y)<5
 const rings=lots.flatMap(s=>[s.points,...s.holes||[]]).map(ring=>contour(contour(ring).map(p=>{
  const q=known.find(q=>near(p,q))
  if(!q)known.push(p)
  return q||p
 })))
 return rings.map(ring=>{
  const points=ring.flatMap((a,i)=>{
   const b=ring[(i+1)%ring.length],u=b[0]-a[0],v=b[1]-a[1],length=Math.hypot(u,v)
   const between=known.map(p=>({p,t:((p[0]-a[0])*u+(p[1]-a[1])*v)/length,d:Math.abs((p[0]-a[0])*v-(p[1]-a[1])*u)/length}))
    .filter(({p,t,d})=>d<5&&t>0&&t<length&&!near(p,a)&&!near(p,b)).sort((p,q)=>p.t-q.t)
   return [a,...between.map(q=>q.p)]
  })
  return {kind:'road',points:[...points,points[0]]}
 })
}
const look=s=>JSON.stringify([s.walkHeightMm,s.surface,s.ink,s.spacePlan])
// Lots that overlap are one piece of ground. Answers the outline of this one with
// all it lies on, and which lots those are. With `like` only lots of its own look.
function union(shapes,shape,skip=-1,like=false){
 const L=AtlasMapLayout,box=L.envelope(shape.points)
 const near=shapes.map((s,i)=>({s,i,share:0})).filter(({s,i})=>{
  if(i===skip||s.kind!=='site'||like&&look(s)!==look(shape))return false
  const q=L.envelope(s.points)
  return Math.abs(q.x-box.x)*2<q.w+box.w&&Math.abs(q.y-box.y)*2<q.h+box.h
 })
 if(!near.length)return null
 // Lots reach below the streets beside them. What lies there is no overlap.
 const streets=shapes.filter(s=>s.kind==='road')
 const hidden=({points})=>streets.some(road=>points.every(p=>AtlasMapFittings.nearest(road,p).distance<=road.widthMm/2+1))
 for(const f of AtlasMapBlocks.faces(weld([shape,...near.map(n=>n.s)]))){
  const p=within(f)
  if(!p||!contains(shape,p))continue
  const own=near.filter(n=>contains(n.s,p))
  if(own.length&&!hidden(f))for(const n of own)n.share+=f.areaMm2
 }
 const over=near.filter(n=>n.share>SHARED)
 if(!over.length)return null
 // Seen from outside, all of them together are the hole in the land around.
 const lots=[shape,...over.map(n=>n.s)],plan=weld(lots),{x,y,w,h}=L.envelope(plan.flatMap(r=>r.points))
 const [l,t,r,b]=[x-w/2-1000,y-h/2-1000,x+w/2+1000,y+h/2+1000]
 const outside=AtlasMapBlocks.face(plan,[l+500,t+500],[[l,t],[r,t],[r,b],[l,b]])
 if(outside?.holes.length!==1)return null
 const holes=AtlasMapBlocks.faces(plan).filter(f=>f.areaMm2>SHARED&&!lots.some(s=>contains(s,within(f)||f.points[0]))).map(f=>smooth(f.points))
 for(const outline of [{points:smooth(outside.holes[0]),...(holes.length?{holes}:{})},{points:smooth(outside.holes[0])}])try{
  AtlasMapShapes.read([{kind:'site',axisDeg:0,walkHeightMm:0,...outline}])
  return {...outline,over:over.map(n=>n.i)}
 }catch{/* Rings that touch each other are no outline. */}
 return null
}
// Two sides that were meant to be one leave a step of a few millimetres.
function smooth(ring){
 let points=contour(ring)
 for(let i=0;i<points.length&&points.length>3;){
  const [a,b]=points.at(i-1),[x,y]=points[i],[u,v]=points[(i+1)%points.length],length=Math.hypot(u-a,v-b)
  const between=(x-a)*(u-a)+(y-b)*(v-b)>0&&(x-u)*(a-u)+(y-v)*(b-v)>0
  if(Math.hypot(u-x,v-y)<20||between&&Math.abs((x-a)*(v-b)-(y-b)*(u-a))/length<20)points=points.filter((_,k)=>k!==i)
  else i++
 }
 return points
}
// This lot together with those it lies on, as one of them: the one it was drawn
// from or the largest.
function join(shapes,shape,from=-1){
 const all=union(shapes,shape)
 if(!all)return {shape}
 const {over,...outline}=all,index=over.includes(from)?from:over.reduce((a,b)=>area(shapes[b])>area(shapes[a])?b:a)
 const old=shapes[index],whole=area(outline)
 if(over.length===1&&whole-area(old)<SHARED)return {index,shape:old}
 const {holes,seed,...kept}=old
 // A whole block is still one with the lots that were in it.
 if(shape.seed&&whole-area(shape)<SHARED)return {joined:over,index,shape:{...kept,...shape,walkHeightMm:old.walkHeightMm}}
 return {joined:over,index,shape:{...kept,...outline}}
}
// All shapes with a lot as `join` made it.
const merge=(shapes,{joined,index,shape})=>shapes.map((s,i)=>i===index?shape:s).filter((_,i)=>i===index||!joined.includes(i))
// The same for a lot that is there and was moved or pulled over others. It stays
// the selected one, but a small one put on a lawn does not pave all of that: the
// largest gives its height and surface.
function fuse(shapes,index,like){
 const lot=shapes[index],all=lot?.kind==='site'?union(shapes,lot,index,like):null
 if(!all)return null
 const {over,...outline}=all,{assetId}=lot
 const {holes,seed,assetId:_,...kept}=over.map(i=>shapes[i]).reduce((a,b)=>area(b)>area(a)?b:a,lot)
 const shape={...kept,...(assetId?{assetId}:{}),...outline}
 const next=merge(shapes,{joined:over,index,shape})
 return {shapes:next,index:next.indexOf(shape),shape}
}
function trace(scene,pos){
 const shapes=scene.mapShapes,seed=integer(pos)
 const index=shapes.findIndex(s=>s.kind==='site'&&contains(s,seed))
 const support=AtlasMapOrient.surface(shapes,seed),paved=!!support&&(index<0||support.id!==shapes[index].assetId)
 const own=index<0||paved?null:{index,shape:shapes[index]},bounds=extent(scene)
 const block=paved?null:face(shapes,seed,bounds)
 const building=shapes.find(s=>s.kind==='building'&&contains(s,seed))
 const frame=building&&AtlasMapEdits.frame(building)
 let nearest,gap=Infinity
 for(const s of shapes)if(s.kind==='road'){
  const q=AtlasMapFittings.nearest(s,seed),d=q.distance-s.widthMm/2
  if(d<gap){nearest=q;gap=d}
 }
 const angle=own?AtlasMapEdits.frame(own.shape).angle:frame?.angle??(nearest?(Math.atan2(nearest.v,nearest.u)*180/Math.PI+180)%180:block?.angleDeg??0)
 // Which way the land lies from the nearest street.
 const away=nearest?[seed[0]-nearest.x,seed[1]-nearest.y]:[1,1]
 // A drag may begin on a street, a press there fills nothing.
 return {seed,angle,frame,block,bounds,away,own,issue:paved?'차도와 보도 위에는 대지를 깔 수 없어요. 길 안쪽을 눌러 주세요.':''}
}
// A side that nearly falls in line with that of a lot takes its place, so that no
// narrow strip or step stays between them. `at` turns a point into the frame of
// the drag. One that began on a lot may not lose touch with it.
function level(shapes,at,sides,thin,own){
 const best=sides.map(pair=>pair.map(()=>null))
 for(const s of shapes)if(s.kind==='site')for(const ring of [s.points,...s.holes||[]]){
  const row=ring.map(at)
  for(const [i,q] of row.entries()){
   const p=row.at(i-1)
   for(const k of [0,1]){
    const long=Math.abs(p[1-k]-q[1-k]),[lo,hi]=sides[1-k].slice().sort((a,b)=>a-b)
    if(long<1000||Math.abs(p[k]-q[k])>long*.003||Math.max(p[1-k],q[1-k])<lo-thin||Math.min(p[1-k],q[1-k])>hi+thin)continue
    const value=(p[k]+q[k])/2
    sides[k].forEach((v,j)=>{
     const d=Math.abs(v-value)
     if(own&&!j&&(value-v)*(sides[k][1]-v)>0)return
     if(d<thin&&!(best[k][j]&&best[k][j].d<=d))best[k][j]={value,d}
    })
   }
  }
 }
 return sides.map((pair,k)=>{
  const next=pair.map((v,j)=>best[k][j]?.value??v)
  return Math.abs(next[1]-next[0])<1000?pair:next
 })
}
// A lot dragged over streets lies on both sides of them, below the asphalt. A strip
// beyond a street that is narrower than `least` is only a hand that went too far.
function spread(shapes,ring,least){
 const e=AtlasMapLayout.envelope(ring),streets=shapes.filter(s=>{
  if(s.kind!=='road')return false
  const q=AtlasMapLayout.envelope(s.points)
  return Math.abs(q.x-e.x)*2<q.w+e.w+4e4&&Math.abs(q.y-e.y)*2<q.h+e.h+4e4
 })
 const rect={points:ring},parts=AtlasMapBlocks.faces(streets,ring).filter(f=>{
  const p=within(f)
  return p&&contains(rect,p)
 })
 const rows=streets.map(s=>({s,free:s.widthMm/2+Math.max(0,...Object.values(s.walks||{}).map(w=>w.walkWidthMm))}))
 if(parts.length<2&&!rows.some(({s,free})=>AtlasMapFittings.nearest(s,[e.x,e.y]).distance<free+500))return rect
 // How far the ground of a piece reaches away from the asphalt and the walks, as
 // far as that matters, and the same spot on the other side of the street there.
 function depth(f){
  let deep=-Infinity,across=null
  for(const p of [within(f),...grid(f)]){
   let room=Infinity,by=null
   for(const {s,free} of rows){
    const near=AtlasMapFittings.nearest(s,p)
    if(near.distance-free<room){room=near.distance-free;by=near}
    if(room<=deep)break
   }
   if(room>deep){deep=room;across=by&&[2*by.x-p[0],2*by.y-p[1]]}
   if(deep>=least)break
  }
  return {deep,across}
 }
 // Only a piece at a corner can be such a strip, and only if the lot goes on across
 // its street. Beside a street that the hand went along it was meant.
 const [m,n]=[0,1].map(k=>(ring[0][k]+ring[2][k])/2)
 const corners=ring.map(([x,y])=>[x+(m-x)*1e-4,y+(n-y)*1e-4])
 const outer=new Set(parts.filter(f=>corners.some(p=>contains(f,p)))),short=new Map()
 let most=0
 for(const f of outer){
  const {deep,across}=depth(f)
  if(deep<least)short.set(f,across)
  most=Math.max(most,deep)
 }
 const strips=[...short.keys()].filter(f=>parts.some(g=>!short.has(g)&&contains(g,short.get(f))))
 if(!strips.length){
  for(const f of parts)if(most<500&&!outer.has(f))most=depth(f).deep
  return most<500?null:rect
 }
 const rest=AtlasMapBlocks.faces(weld([rect,...strips])).filter(f=>{
  const p=within(f)
  return p&&contains(rect,p)&&!strips.some(s=>contains(s,p))
 })
 return rest.length?fromFace(rest.reduce((a,b)=>b.areaMm2>a.areaMm2?b:a)):rect
}
// `thin` is how far a hand strays from a line that it means to be straight.
function plan(shapes,state,height,end,finish,thin=500){
 if(state.issue&&!end)return {issue:state.issue}
 const {angle,frame,seed,block,away,own}=state
 if(own&&!end)return own
 const base={kind:'site',walkHeightMm:height,axisDeg:angle}
 if(block&&!end)return {bounds:state.bounds,...join(shapes,{...base,...fromFace(block),axisDeg:block.angleDeg,seed})}
 const c=Math.cos(deg(angle)),s=Math.sin(deg(angle))
 const [x,y]=end||!frame?seed:[frame.x,frame.y]
 const point=(a,b)=>integer([x+a*c-b*s,y+a*s+b*c])
 let w=(frame?.widthMm??3000)+3000,h=(frame?.depthMm??3000)+3000
 if(end){
  const u=end[0]-x,v=end[1]-y
  w=Math.round((c*u+s*v)/100)*100
  h=Math.round((c*v-s*u)/100)*100
  const flat=Math.abs(w)<thin,low=Math.abs(h)<thin
  if(flat&&low)return plan(shapes,state,height,null,finish)
  // A drag along a street or straight away from it says nothing about the
  // other side. Give it the depth of a small lot, away from the street.
  if(flat)w=c*away[0]+s*away[1]<0?-6000:6000
  if(low)h=c*away[1]-s*away[0]<0?-6000:6000
 }
 let xs=end?[0,w]:[-w/2,w/2],ys=end?[0,h]:[-h/2,h/2]
 if(end)[xs,ys]=level(shapes,([u,v])=>[(u-x)*c+(v-y)*s,(v-y)*c-(u-x)*s],[xs,ys],thin,own)
 const points=[point(xs[0],ys[0]),point(xs[1],ys[0]),point(xs[1],ys[1]),point(xs[0],ys[1])]
 if(!finish)return {shape:{...base,points}}
 // A press lays its lot on the side of the street that it was made on.
 const laid=end?spread(shapes,points,Math.max(3000,thin*2)):AtlasMapBlocks.face(shapes,seed,points)
 if(!laid)return {issue:'길에 막혀 대지를 깔 자리가 없어요. 조금 안쪽에서 끌어 보세요.'}
 return {...join(shapes,{...base,...(end?laid:fromFace(laid))},own?.index),...(end?{box:points}:{})}
}
// A piece of ground as a grid of points.
function grid(part){
 const {x,y,w,h}=AtlasMapLayout.envelope(part.points)
 return Array.from({length:256},(_,i)=>[x+w*((i%16+.5)/16-.5),y+h*((Math.floor(i/16)+.5)/16-.5)]).filter(p=>contains(part,p))
}
// How much of one piece of ground lies in some others.
function share(part,others){
 const e=AtlasMapLayout.envelope(part.points),points=grid(part),near=others.filter(s=>{
  const q=AtlasMapLayout.envelope(s.points)
  return Math.abs(q.x-e.x)*2<q.w+e.w&&Math.abs(q.y-e.y)*2<q.h+e.h
 })
 return points.length?points.filter(p=>near.some(s=>contains(s,p))).length/points.length:0
}
// A point well inside of a block. Right beside a street the next small move of
// that would put it on the other side.
function heart(block,seed){
 const edges=[block.points,...block.holes].map(ring=>({points:[...ring,ring[0]]}))
 const room=p=>Math.min(...edges.map(ring=>AtlasMapFittings.nearest(ring,p).distance))
 return grid(block).reduce((best,p)=>room(p)>room(best)?p:best,seed)
}
// Whether a lot fills this very block already.
function fills(lot,block){
 const {points,holes}=fromFace(block)
 return String(points)===String(lot.points)&&String(holes||'')===String(lot.holes||'')
}
// The filled lots in each block of these streets.
function residents(shapes,at){
 const blocks=new Map()
 for(const s of shapes)if(s.seed){
  const block=at(s.seed)
  if(block)blocks.set(block,[...blocks.get(block)||[],s])
 }
 return blocks
}
// The lot in the outline of a block, or nothing where that is too small or narrow
// for one. No street is held back by that.
function fill(lot,block,seed){
 try{return AtlasMapShapes.read([{...lot,...fromFace(block),axisDeg:block.angleDeg,seed}])[0]}
 catch{return null}
}
// It keeps its outline as a lot of its own.
const settled=({seed,...lot})=>lot
// Filled lots go with the streets around them. What was filled stays filled, on
// both sides of a street laid across it, and closes again when that street goes.
const followed=new WeakSet()
function follow(before,next,bounds){
 if(followed.has(next)||!next.some(s=>s.kind==='site'))return next
 const old=before.filter(s=>s.kind==='road'),roads=next.filter(s=>s.kind==='road')
 const [was,is]=[old,roads].map(list=>new Set(list.map(s=>String(s.points))))
 const moved=old.filter(s=>!is.has(String(s.points))).concat(roads.filter(s=>!was.has(String(s.points))))
 if(!moved.length)return next
 const streets=next,at=seed=>face(streets,seed,bounds),lots=new Map(),had=before.filter(s=>s.seed)
 next=divide(before,next,at)
 for(const [block,list] of residents(next,at)){
  const [first,...rest]=list.slice().sort((a,b)=>area(b)-area(a))
  if(!rest.length&&fills(first,block)){lots.set(first,list);continue}
  // Bare ground stays bare: a street that moves takes a lot along no further than
  // to twice its size, and beyond one that is gone it does not spread at all.
  if(rest.some(s=>look(s)!==look(first))||share(block,had)<(old.length>roads.length?.98:.5))continue
  const {holes,seed,...other}=first,filled=fill(other,block,seed)
  if(!filled)continue
  for(const s of rest)lots.set(s,[])
  lots.set(first,[filled])
 }
 let result=next.flatMap(s=>lots.get(s)||[s.seed?settled(s):s])
 // Under a street two lots may overlap. In the open they are one.
 const boxes=moved.map(s=>AtlasMapLayout.envelope(s.points))
 for(const lot of result.filter(s=>s.kind==='site')){
  const e=AtlasMapLayout.envelope(lot.points)
  if(!boxes.some(b=>Math.abs(b.x-e.x)*2<=b.w+e.w&&Math.abs(b.y-e.y)*2<=b.h+e.h))continue
  const all=fuse(result,result.indexOf(lot),true)
  if(all)result=all.shapes
 }
 followed.add(result)
 return result
}
// A street drawn or moved across a filled block leaves several blocks. The lot
// itself stays in one of them and every other part gets a lot of its own.
function divide(before,next,at){
 const lots=before.filter(s=>s.seed&&next.includes(s)),added=[]
 next=next.slice()
 // The street may have come to or over the very spot a lot was filled from. Of two
 // lots that are now in one block the one with more ground outside makes way.
 const known=new Set(before),astray=new Set(lots.filter(s=>{
  const block=at(s.seed)
  return !block||!fills(s,block)&&share(s,[block])<.5
 })),lost=new Set(astray)
 for(const [block,list] of residents(lots.filter(s=>!lost.has(s)),at))if(list.length>1){
  const [,...rest]=list.map(s=>({s,part:share(s,[block])})).sort((a,b)=>b.part-a.part)
  for(const {s} of rest)lost.add(s)
 }
 for(const road of next)if(road.kind==='road'&&!known.has(road))for(let i=1;i<road.points.length;i++){
  const {points}=road
  const [x,y]=points[i-1],[u,v]=points[i],length=Math.hypot(u-x,v-y)
  for(const side of [-10,10]){
   const seed=integer([(x+u)/2-side*(v-y)/length,(y+v)/2+side*(u-x)/length])
   const lot=lots.find(s=>contains(s,seed)),block=lot&&at(seed)
   // A strip that a street leaves behind does not fill the block beside it.
   if(!block||next.concat(added).some(s=>s.seed&&!lost.has(s)&&contains(block,s.seed))||share(block,lots)<.5)continue
   const inner=integer(heart(block,seed))
   if(lost.delete(lot)){next[next.indexOf(lot)]={...lot,seed:inner};astray.delete(lot);continue}
   const part={kind:'site',walkHeightMm:lot.walkHeightMm}
   for(const k of ['surface','ink'])if(lot[k])part[k]=lot[k]
   const filled=fill(part,block,inner)
   if(filled)added.push(filled)
  }
 }
 for(const lot of astray)next[next.indexOf(lot)]=settled(lot)
 return added.length?next.concat(added):next
}
function area(shape){
 function ring(points){
  return Math.abs(points.reduce((sum,[x,y],i)=>sum+x*points.at(i-1)[1]-y*points.at(i-1)[0],0))/2
 }
 return ring(shape.points)-(shape.holes||[]).reduce((sum,h)=>sum+ring(h),0)
}
// The asphalt and the walks around a piece of ground, as rings in plan. Every lot
// lies below them.
const paved=new WeakMap()
function above(shapes,ground){
 if(!paved.has(shapes))paved.set(shapes,[])
 const rows=paved.get(shapes),joins=AtlasMapJoins.cached(shapes),e=AtlasMapLayout.envelope(ground)
 return shapes.flatMap((s,i)=>{
  if(s.kind!=='road')return []
  const row=rows[i]??={e:AtlasMapLayout.envelope(s.points)}
  if(Math.abs(row.e.x-e.x)*2>row.e.w+e.w+4e4||Math.abs(row.e.y-e.y)*2>row.e.h+e.h+4e4)return []
  if(!row.list){
   const r=s.widthMm/2,cuts=joins.cuts.get(i),last=s.points.length-1,rings=joins.corners.filter(c=>c.ids[0]===i).map(({p,arc})=>[p,...arc])
   for(const [j,[x,y]] of s.points.entries()){
    if(j&&j<last||!cuts?.has(j))rings.push(Array.from({length:24},(_,k)=>[x+r*Math.cos(k*Math.PI/12),y+r*Math.sin(k*Math.PI/12)]))
    if(!j)continue
    const [u,v]=s.points[j-1],k=r/Math.hypot(x-u,y-v),a=(y-v)*k,b=(x-u)*k
    rings.push([[u+a,v-b],[x+a,y-b],[x-a,y+b],[u-a,v+b]])
   }
   const walks=Object.entries(s.walks||{}).flatMap(([side,walk])=>
    AtlasMapWalkArt.footprints(shapes,i,side,walk,joins).map(ring=>({ring,z:walk.walkHeightMm})))
   // All rings turn the same way, so that together they fill as one.
   row.list=rings.map(ring=>({ring,z:0})).concat(walks).map(({ring,z})=>({z,e:AtlasMapLayout.envelope(ring),
    ring:ring.reduce((sum,[x,y],i)=>sum+x*ring.at(i-1)[1]-y*ring.at(i-1)[0],0)<0?ring.slice().reverse():ring}))
  }
  return row.list.filter(c=>Math.abs(c.e.x-e.x)*2<c.e.w+e.w&&Math.abs(c.e.y-e.y)*2<c.e.h+e.h)
 })
}
// The part of a lot that is seen, added up in narrow rows.
function open(shape,shapes){
 const over=above(shapes,shape.points)
 if(!over.length)return area(shape)
 const {y,h}=AtlasMapLayout.envelope(shape.points),n=200,step=h/n,top=y-h/2+step/2
 // Where every row runs inside of some rings, in pairs.
 function rows(rings,into){
  const hits=[]
  for(const ring of rings)for(const [i,[x,v]] of ring.entries()){
   const [a,b]=ring.at(i-1),[low,high]=v>b?[b,v]:[v,b]
   for(let k=Math.max(0,Math.ceil((low-top)/step));k<n&&top+k*step<high;k++)(hits[k]??=[]).push(a+(x-a)*(top+k*step-b)/(v-b))
  }
  hits.forEach((xs,k)=>{
   xs.sort((a,b)=>a-b)
   for(let j=1;j<xs.length;j+=2)(into[k]??=[]).push([xs[j-1],xs[j]])
  })
  return into
 }
 const taken=over.reduce((into,{ring})=>rows([ring],into),[])
 let sum=0
 rows([shape.points,...shape.holes||[]],[]).forEach((spans,k)=>{
  const gone=(taken[k]||[]).sort((a,b)=>a[0]-b[0])
  for(let [from,to] of spans){
   for(const [a,b] of gone){
    if(a>=to)break
    if(a>from)sum+=a-from
    from=Math.max(from,b)
   }
   sum+=Math.max(0,to-from)
  }
 })
 return sum*step
}
// What a lot will look like: the ground beside the streets, and as a dashed line
// the rectangle that the hand spans.
function guide({shape,box},shapes,view,project,scale){
 const path=(rings,z)=>rings.map(r=>'M'+r.map(([x,y])=>project([x,y,z],view).join(' ')).join('L')+'Z').join('')
 const z=shape.walkHeightMm,pen='stroke="#087964" stroke-width="',lot=path([shape.points,...shape.holes||[]],z)
 const over=above(shapes,shape.points).map(({ring,z})=>path([ring],z)).join('')
 const ground='<path data-site="preview" d="'+lot+'" '+pen+2/scale+'" fill="#087964" fill-rule="evenodd" fill-opacity=".18"/>'
 if(!over)return ground
 const at=shape.points.map(([x,y])=>project([x,y,z],view)),[l,t,r,b]=[0,1].map(k=>Math.min(...at.map(p=>p[k]))-9/scale).concat([0,1].map(k=>Math.max(...at.map(p=>p[k]))+9/scale))
 return '<clipPath id="lotArea"><path d="'+lot+'" clip-rule="evenodd"/></clipPath>'+
  '<mask id="lotOpen" maskUnits="userSpaceOnUse" x="'+l+'" y="'+t+'" width="'+(r-l)+'" height="'+(b-t)+'"><path d="M'+l+' '+t+'H'+r+'V'+b+'H'+l+'Z" fill="#fff"/><path d="'+over+'"/></mask>'+
  (box?'<path d="'+path([box],z)+'" '+pen+1.6/scale+'" stroke-dasharray="'+6/scale+' '+3/scale+'" fill="none"/>':'')+
  '<g mask="url(#lotOpen)">'+ground+'<path d="'+over+'" clip-path="url(#lotArea)" '+pen+4/scale+'" fill="none"/></g>'
}
// Clip the catalogue's 3 m paving joints to the rings by scanline, in
// the lot frame. No per-tile objects or global SVG clip IDs are needed.
function draw(shape,project,p,budget,terrain){
 const {x,y,angle,widthMm,depthMm}=AtlasMapEdits.frame(shape)
 const c=Math.cos(deg(angle)),s=Math.sin(deg(angle)),h=shape.walkHeightMm*(globalThis.AtlasBearing?.h??1)
 const rings=[shape.points,...shape.holes||[]]
 const pt=(q,z=h)=>{const [u,v]=project(q);return Math.round(u)+' '+Math.round(v-z)}
 let faces='',top='',joints=''
 for(const outline of rings){
  const ring=terrain?AtlasTerrain.sample(terrain,outline,true):outline
  top+='M'+ring.map(q=>pt(q)).join('L')+'Z'
  if(h)for(const [i,q] of ring.entries()){
   const a=ring.at(i-1)
   faces+='M'+[pt(a),pt(q),pt(q,0),pt(a,0)].join('L')+'Z'
  }
 }
 const plan=shape.spacePlan
 const material=plan?.color||shape.surface&&AtlasMapShapes.surfaces[shape.surface][1]
 const fill=p.pen.fill||(p.pen.mode==='mono'?p.colors.sidewalkFill:material||'#ece6d9')
 const attr=shape.surface?' data-map-surface="'+shape.surface+'"':''
 const local=rings.map(r=>r.map(([u,v])=>[(u-x)*c+(v-y)*s,(v-y)*c-(u-x)*s]))
 const point=(a,b)=>[x+c*a-s*b,y+s*a+c*b]
 if(plan){
  let pattern=''
  for(const d of plan.details){
   const left=(d.x-.5)*widthMm,top=(d.y-.5)*depthMm
   const rect=[left,top,left+d.w*widthMm,top+d.h*depthMm]
   let clipped=''
   for(const ring of local){
    const path=AtlasMapShapes.clipRing(ring,rect).map(([u,v])=>point(u,v))
    if(path.length<3)continue
    const outline=terrain?AtlasTerrain.sample(terrain,path,true,16):path
    clipped+='M'+outline.map(q=>pt(q)).join('L')+'Z'
   }
   if(clipped)pattern+=p.draw(clipped,d.color,p.pen.mode==='mono'?.5:0,false,' fill-rule="evenodd" data-space-patch=""')
  }
  return '<g data-map-site="" data-space-plan="" data-angle="'+angle+'">'+p.draw(faces,p.colors.curbFill,.65)+
   p.draw(top,fill,1,true,' fill-rule="evenodd"')+pattern+'</g>'
 }
 if(material)return '<g data-map-site="" data-angle="'+angle+'"'+attr+'>'+p.draw(faces,p.colors.curbFill,.65)+
  p.draw(top,fill,1,true,' fill-rule="evenodd"')+'</g>'
 for(const k of [0,1]){
  const span=k?depthMm:widthMm
  const stride=3000*Math.max(1,Math.ceil(span/(3000*budget)))
  for(let t=-span/2+stride;t<span/2-1;t+=stride){
   const cuts=[]
   for(const ring of local)for(const [i,a] of ring.entries()){
    const b=ring.at(i-1)
    if((a[k]>t)===(b[k]>t))continue
    cuts.push(a[1-k]+(t-a[k])*(b[1-k]-a[1-k])/(b[k]-a[k]))
   }
   cuts.sort((a,b)=>a-b)
   for(let j=1;j<cuts.length;j+=2){
    const at=u=>k?point(u,t):point(t,u)
    const line=[at(cuts[j-1]),at(cuts[j])]
    joints+='M'+(terrain?AtlasTerrain.sample(terrain,line,false,16):line).map(q=>pt(q)).join('L')
   }
  }
 }
 return '<g data-map-site="" data-angle="'+angle+'">'+p.draw(faces,p.colors.curbFill,.65)+
  p.draw(top,fill,1,true,' fill-rule="evenodd"')+p.draw(joints,'none',.55,false,' stroke-opacity=".42"')+'</g>'
}
return {extent,trace,plan,merge,fuse,follow,guide,draw,area,open,hint}
})()
