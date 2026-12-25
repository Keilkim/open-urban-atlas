// All editable curb intervals are expressed on a world axis, in mm.
// A street supplies the low elevation, its adjacent pavement the high one.
(function(root){
'use strict'
const R=root.Recipes,G=root.AtlasGround,C=root.AtlasCornerCuts
const PAVING='sidewalk.paving',RAMP='curb.ramp',EPS=10,INSET=1050,MAX=G.rampWidth.max
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(x,hi))
const point=(edge,s,d=0,z=edge.top)=>edge.u?[edge.line-edge.sign*d,s,z]:[s,edge.line-edge.sign*d,z]
const direction=(u,sign)=>u?(sign>0?270:90):(sign>0?0:180)
const inside=(a,s)=>a.lo-EPS<=s&&s<=a.hi+EPS
const runs=(edges,lo,hi)=>edges.flatMap(e=>{
 if(hi<=e.lo||lo>=e.hi)return [e]
 return [...(lo>e.lo?[{...e,hi:lo}]:[]),...(hi<e.hi?[{...e,lo:hi}]:[])]
})

function prepare(objects,skipId){
 const layout=G.context(objects),junctions=objects.filter(o=>o.code===R.junction)
 const bare=!objects.some(o=>o.code.startsWith('road.'))
 const tiles=objects.filter(o=>o.code===PAVING).map(o=>({o,b:root.AtlasConstraints.bounds(o)}))
 const groups=new Map()
 for(const {o,b} of tiles){
  if(layout.network?.covered.has(o.instanceId))continue
  const top=o.position[2]+(o.options.walkHeightMm??150)
  function add(u,sign,lo,hi,z,extensions=[]){
   if(top<=z||hi<=lo)return
   const v=1-u,line=b[v+(sign>0?2:0)],rotation=direction(u,sign)
   let parts=[{u,v,line,sign,lo,hi,z,top,rotation,id:o.instanceId,origin:o.position[u],extensions}]
   // A lone raised sidewalk also has exposed lips. Never use an internal
   // joint, even when an adjacent tile covers only part of the edge.
   if(bare)for(const other of tiles){
    if(other.o===o||Math.abs(other.b[v+(sign>0?0:2)]-line)>EPS)continue
    parts=runs(parts,other.b[u],other.b[u+2])
   }
   const key=[rotation,line,z,top].join('/')
   if(!groups.has(key))groups.set(key,[])
   groups.get(key).push(...parts)
  }
  if(bare&&!o.options.site){
   for(const u of [0,1])for(const sign of [-1,1])add(u,sign,b[u],b[u+2],o.position[2])
  }else for(const c of layout.paving.get(o.instanceId)||[]){
   const localX=c.axis==='x',normal=R.rot(localX?[c.sign,0]:[0,c.sign],o.rotation)
   const u=normal[0]?1:0,dir=R.rot(localX?[0,1]:[1,0],o.rotation)[u]
   // A road drawn after the sidewalk can hide part of a continuous strip.
   // Only offer straight curb strokes on the remaining visible stretches.
   const panels=layout.network?.masks?.get(o.instanceId)?.panels,curves=layout.curves?.get(o.instanceId)
   const point=s=>localX?[c.sign*(o.options.lengthMm||3000*(o.options.repeat||1))/2,s]:[s,c.sign*(o.options.walkWidthMm||3000)/2]
   const edge=[point(c.from),point(c.to)]
   const spans=panels||curves?root.AtlasSideCorners.fragments(edge,panels,curves||[]):[edge]
   // Use this tile's local returns: a raised tile on another level can
   // touch the same road in plan without inheriting its lowered corner.
   const extensions=[]
   for(const k of curves||[]){
    const reach=localX?k.extendY:k.extendX
    if(!k.lowered||!reach||k.z!==c.baseZ||(localX?k.sx:k.sy)!==-c.sign||
       Math.abs((localX?k.x:k.y)-edge[0][localX?0:1])>EPS)continue
    const along=dir*(localX?k.sy:k.sx)
    const a=o.position[u]+dir*(localX?k.y:k.x)+along*k.r,b=a+along*reach
    extensions.push({lo:Math.min(a,b),hi:Math.max(a,b)})
   }
   for(const span of spans)if(span.length===2){
    // A tangent such as 9600.00000000001 must not cost a 300 mm module.
    const [a,d]=span.map(p=>o.position[u]+dir*Math.round(p[localX?1:0]*1e6)/1e6)
    add(u,normal[1-u],Math.min(a,d),Math.max(a,d),o.position[2]+c.baseZ,extensions)
   }
  }
 }
 const edges=[]
 for(const rows of groups.values()){
  const merged=[]
  for(const e of rows.sort((a,b)=>a.lo-b.lo)){
   const prev=merged.at(-1)
   if(prev&&e.lo<=prev.hi+EPS){
    prev.hi=Math.max(prev.hi,e.hi)
    prev.spans.push(e)
   }else merged.push({...e,spans:[e]})
  }
  edges.push(...merged)
 }
 // Automatic crossings and driveways already own their landings. Manual
 // strokes can extend each other and are coalesced into one editable ramp.
 const manual=objects.filter(o=>o.code===RAMP&&o.instanceId!==skipId),fixed=[]
 for(const entry of layout.entries?.values()||[])if(entry.ramp)fixed.push({...entry.ramp,options:{widthMm:entry.ramp.options.widthMm+4800}})
 for(const o of objects)if(o.code===R.crossing){
  const active=G.attach(o,layout)
  for(const side of [-1,1])if(G.landing(active,side)){
   const shift=R.rot([0,side*((o.options.roadWidthMm||7200)/2+INSET)],o.rotation)
   fixed.push({...o,position:o.position.map((n,i)=>n+shift[i]),rotation:(o.rotation+(side===1?180:0))%360})
  }
 }
 const free=[],lowered=[]
 const current=skipId&&objects.find(o=>o.code===RAMP&&o.instanceId===skipId)
 for(const e of edges){
  function covers(o){
   return o.rotation===e.rotation&&Math.abs(o.position[e.v]+e.sign*INSET-e.line)<=EPS&&Math.abs(o.position[2]-e.z)<=EPS
  }
  let parts=[e]
  for(const o of fixed)if(covers(o)){
   const a=o.position[e.u],w=(o.options.widthMm||3000)/2
   parts=runs(parts,a-w,a+w)
  }
  const span=o=>{
   const a=o.position[e.u],w=(o.options.widthMm||1800)/2
   return {lo:a-w,hi:a+w,o}
  }
  const occupied=manual.filter(covers).map(span)
  const own=current&&covers(current)&&span(current)
  // The curved part has already been clipped from the pavement. Reserve
  // just the flat extension on its own bank, leaving the raised end usable.
  for(const s of e.spans)for(const range of s.extensions){
   let lo=Math.max(s.lo,range.lo),hi=Math.min(s.hi,range.hi)
   if(hi<=lo)continue
   // Never merge away part of an old manual cut covered by this mode.
   // When validating that same cut, keep its original footprint editable.
   for(const old of occupied)if(old.lo<hi&&old.hi>lo){
    lo=Math.min(lo,old.lo)
    hi=Math.max(hi,old.hi)
   }
   const blocks=own?runs([{lo,hi}],own.lo,own.hi):[{lo,hi}]
   for(const {lo,hi} of blocks){
    parts=runs(parts,lo,hi)
    lowered.push({u:e.u,v:e.v,line:e.line,sign:e.sign,lo,hi})
   }
  }
  for(const p of parts)if(p.hi-p.lo>=600){
   p.occupied=occupied.filter(r=>r.lo>=p.lo-EPS&&r.hi<=p.hi+EPS)
   free.push(p)
  }
 }
 return {edges:free,junctions,bare,lowered}
}
function hit(state,p,reach,step=100,start=null,{straightOnly=false,includeOccupied=false,insideReach=0}={}){
 let best=null,occupied=null
 const inset=Math.max(INSET+Math.min(220,reach),insideReach)
 const rounded=s=>root.AtlasSnap.grid(s,step)
 // Don't snap a click inside an automatic landing to the next raised
 // section just because the pointer is within the usual snap distance.
 if(!start)for(const e of state.lowered){
  const d=(e.line-p[e.v])*e.sign
  if(d>=-reach&&d<=inset&&inside(e,p[e.u]))return includeOccupied?{occupied:true}:null
 }
 for(const e of state.edges){
  if(start?.junction)break
  const d=(e.line-p[e.v])*e.sign,gap=Math.max(0,e.lo-p[e.u],p[e.u]-e.hi)
  if(d>inset||d < -reach||gap>reach)continue
  if(state.bare&&d>reach&&Math.min(Math.abs(e.lo-p[e.u]),Math.abs(e.hi-p[e.u]))<EPS)continue
  const station=clamp(rounded(p[e.u]),e.lo,e.hi)
  if(!start&&e.occupied.some(o=>inside(o,station))){
   if(includeOccupied)occupied={occupied:true}
   continue
  }
  const distance=Math.hypot(d,gap)+(start&&e!==start.edge?60:0)
  if(!best||distance<best.distance)best={edge:e,station,distance}
 }
 if(!straightOnly&&!start?.edge)for(const junction of state.junctions){
  if(start&&start.junction!==junction)continue
  const pick=C.hit(junction,p,reach,!!start)
  if(!pick||start&&pick.i!==start.i||best&&pick.distance>=best.distance)continue
  best={...pick,station:rounded(pick.station),junction}
 }
 return best||occupied
}
function segment(edge,a,b,width,merge){
 const {lo,hi,rotation,z,top}=edge
 const click=a===b
 let length=click?width:Math.abs(b-a)
 length=clamp(Math.round(length/300)*300,600,Math.min(MAX,Math.floor((hi-lo)/300)*300))
 let left=clamp(click?a-length/2:b<a?a-length:a,lo,hi-length)
 let right=left+length
 const replace=[]
 // Expanding to a width increment may meet a second cut. Re-evaluate
 // until neither bank moves, independent of the order of scene objects.
 let more
 do{
  more=false
  for(const old of edge.occupied){
   if(old.hi<left-EPS||old.lo>right+EPS||replace.includes(old.o))continue
   if(!merge)return null
   left=Math.min(left,old.lo)
   right=Math.max(right,old.hi)
   replace.push(old.o)
   more=true
  }
  length=Math.ceil((right-left)/300)*300
  if(length>MAX||length>hi-lo)return null
  left=Math.min(left,hi-length)
  right=left+length
 }while(more)
 const mid=left+length/2,position=point(edge,mid,INSET,z)
 const ids=edge.spans.filter(s=>s.hi>left&&s.lo<left+length).map(s=>s.id)
 const entry=R.create('',RAMP,position[0],position[1],rotation,z,{widthMm:length})
 if(G.choices.walkHeightMm.includes(top-z))entry.options.walkHeightMm=top-z
 return {entry,replace,ids,guide:[point(edge,left),point(edge,left+length)],length}
}
function plan(start,end,width=1800,merge=true){
 if(!start||!end)return null
 if(start.junction){
  const j=start.junction
  if(end.junction!==j||end.i!==start.i)return null
  const {lo,hi}=C.range(j,start,end,width)
  if(hi<=lo||j.options.cuts?.length>=512)return null
  return {before:j,after:C.apply(j,start,end,width),paths:[C.guide(j,start,end,width)],ids:[j.instanceId],length:hi-lo}
 }
 const a=start.edge,b=end.edge
 if(!b)return null
 const parts=[]
 if(a===b)parts.push(segment(a,start.station,end.station,width,merge))
 else{
  // Two raised straight runs can share a square corner. Traverse only
  // incident ends, never jump across the road or a break in the sidewalk.
  if(a.u===b.u||a.z!==b.z||a.top!==b.top)return null
  const s=b.line,t=a.line
  if(Math.min(Math.abs(a.lo-s),Math.abs(a.hi-s))>EPS||Math.min(Math.abs(b.lo-t),Math.abs(b.hi-t))>EPS)return null
  if(s!==start.station)parts.push(segment(a,s,start.station,width,merge))
  if(t!==end.station)parts.push(segment(b,t,end.station,width,merge))
 }
 if(!parts.length||parts.some(p=>!p))return null
 return {parts,paths:parts.map(p=>p.guide),ids:parts.flatMap(p=>p.ids),length:parts.reduce((n,p)=>n+p.length,0)}
}
// Relocating an existing ramp requires room for its entire width. One that is moved
// off its kerb goes to the nearest spot within `far` that has it, beside another cut
// or on another kerb.
function snap(candidate,objects,step,reach,far=0){
 const state=prepare(objects,candidate.instanceId),p=candidate.position,width=candidate.options?.widthMm||1800
 function settle(e,station){
  if(step>0)station=clamp(e.origin+root.AtlasSnap.grid(station-e.origin,step),e.lo,e.hi)
  const part=segment(e,station,station,width,false)
  if(!part||part.length!==width)return null
  const {rotation,position}=part.entry
  return {position,rotation,options:{...candidate.options},ids:part.ids,targetId:e.id,
   label:state.bare?'보도 턱낮춤':'경계석 턱낮춤',guide:part.guide.map(([x,y])=>[x,y,e.z])}
 }
 const h=hit(state,p,reach,0,null,{straightOnly:true}),here=h&&settle(h.edge,h.station)
 if(here||!far)return here||null
 const spots=[]
 for(const e of state.edges){
  // It lies on the walk behind the line of the kerb.
  const d=(e.line-p[e.v])*e.sign,aside=Math.max(0,-d,d-2*INSET)
  const beside=e.occupied.flatMap(o=>[o.lo-width/2-600,o.hi+width/2+600])
  for(const s of [p[e.u],...beside]){
   const station=clamp(s,e.lo+width/2,e.hi-width/2),way=Math.hypot(aside,station-p[e.u])
   if(e.hi-e.lo>=width&&way<=far)spots.push({e,station,way})
  }
 }
 for(const {e,station} of spots.sort((a,b)=>a.way-b.way)){
  const spot=settle(e,station)
  if(spot)return spot
 }
 return null
}
// The inspector preserves the centre. A grip preserves the opposite end.
// In either case, stop at the nearest occupied cut or end of the same curb.
function maxWidth(objects,item,side=0){
 // A manual cut already serving a crossing suppresses its automatic
 // landing. Ignore this cut as an obstacle but keep that contact intact.
 const state=prepare(objects,item.instanceId)
 const w=(item.options.widthMm||1800)/2
 const direction=side*(item.rotation>=180?-1:1),step=G.rampWidth.step
 for(const e of state.edges){
  const center=item.position[e.u]
  if(item.rotation!==e.rotation||Math.abs(item.position[2]-e.z)>EPS||
   Math.abs(item.position[e.v]+e.sign*INSET-e.line)>EPS||!inside(e,center-w)||!inside(e,center+w))continue
  let left=center-e.lo,right=e.hi-center
  for(const row of e.occupied){
   if(row.hi<=center-w)left=Math.min(left,center-row.hi)
   else if(row.lo>=center+w)right=Math.min(right,row.lo-center)
   else return 0
  }
  const room=direction<0?w+left:direction>0?w+right:2*Math.min(left,right)
  return Math.min(MAX,Math.max(2*w,Math.floor((room+1e-6)/step)*step))
 }
 return 0
}
const valid=(objects,item)=>maxWidth(objects,item)>0
root.AtlasCurbBrush={prepare,hit,plan,snap,valid,maxWidth}
})(globalThis)
