// Evaluate shared edges on the ground plane, before any camera rotation.
// A contact is derived, like a seam between catalogue tiles. Each side
// keeps its own dimensions, ID, ink and undo history.
globalThis.AtlasMapWalkJoins=(()=>{
'use strict'
const eps=1e-5
const plans=new WeakMap()
function tile(o,layout){
 const id=o.instanceId
 if(layout?.network?.covered?.has(id)||layout?.network?.masks?.get(id)?.panels||layout?.curves?.has(id))return false
 return o.code==='sidewalk.paving'&&!o.options.site&&!o.options.mount
}
function patch(points,z,owner){
 let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity
 for(const [x,y] of points){l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)}
 return {points,z,owner,l,t,r,b}
}
function survey(shapes){
 let plan=plans.get(shapes)
 if(plan)return plan
 const joins=AtlasMapJoins.cached(shapes),parts=[],steps=AtlasMapWalkArt.detail(shapes)
 for(const [index,road] of shapes.entries())for(const [side,walk] of Object.entries(road.walks||{})){
  AtlasMapWalkArt.footprints(shapes,index,side,walk,joins,(points,heightAt)=>{
   if(!heightAt)parts.push(patch(points,walk.walkHeightMm,index+side))
  },steps)
 }
 plan={parts,index:tree(parts.slice())}
 plans.set(shapes,plan)
 return plan
}
// Intersections on the positive ray from (x,y) along the unit vector
// (u,v). The half-open test counts a vertex on just one incident edge.
function spans(ring,x,y,u,v,visit){
 let a=ring.at(-1),h=u*(a[1]-y)-v*(a[0]-x)
 const cuts=[]
 for(const b of ring){
  const k=u*(b[1]-y)-v*(b[0]-x)
  if((h>0)!==(k>0)){
   const t=h/(h-k)
   cuts.push(u*(a[0]-x+t*(b[0]-a[0]))+v*(a[1]-y+t*(b[1]-a[1])))
  }
  a=b;h=k
 }
 cuts.sort((a,b)=>a-b)
 for(let i=1;i<cuts.length;i+=2)visit(cuts[i-1],cuts[i])
}
function snap(shapes,index,side,walk,item,[u,v],objects,tolerance){
 // Use the exact normal held by the grip, including next to hairpins.
 const half=item.options.walkWidthMm/2
 const x=item.position[0]-half*u,y=item.position[1]-half*v
 const {min,max,step}=AtlasGround.walkWidth
 const w=walk.walkWidthMm,z=walk.walkHeightMm
 let width=null,best=tolerance+eps
 function consider(d,end){
  if(end-d<step||d<min-eps||d>max+eps)return
  // Round outwards, so the joined strip cannot leave a sub-grid sliver.
  const n=Math.ceil((d-eps)/step)*step
  if(Math.abs(n-w)>=best||Math.abs(d-w)>tolerance+eps)return
  width=n;best=Math.abs(n-w)
 }
 const plan=survey(shapes),a=x+w*u,b=y+w*v
 query(plan.index,a-tolerance,b-tolerance,a+tolerance,b+tolerance,p=>{
  if(p.z===z&&p.owner!==index+side)spans(p.points,x,y,u,v,consider)
 })
 for(const o of objects)if(tile(o,plan.layout)&&o.position[2]+(o.options.walkHeightMm??AtlasGround.defaults.walkHeightMm)===z)
  spans(AtlasConstraints.footprint(o),x,y,u,v,consider)
 return width
}
// Index the actual strips, including the rounded returns. Query only the
// neighbourhood of the edge in question, also for a full district import.
function tree(parts){
 if(!parts.length)return null
 const box={l:Infinity,t:Infinity,r:-Infinity,b:-Infinity}
 for(const p of parts){
  box.l=Math.min(p.l,box.l);box.t=Math.min(p.t,box.t)
  box.r=Math.max(p.r,box.r);box.b=Math.max(p.b,box.b)
 }
 if(parts.length<=8)return {...box,parts}
 const horizontal=box.r-box.l>=box.b-box.t
 parts.sort(horizontal?(a,b)=>a.l+a.r-b.l-b.r:(a,b)=>a.t+a.b-b.t-b.b)
 const half=parts.length>>1
 return {...box,left:tree(parts.slice(0,half)),right:tree(parts.slice(half))}
}
function query(node,l,t,r,b,visit){
 if(!node||node.l>r||node.t>b||node.r<l||node.b<t)return
 if(node.parts){
  for(const p of node.parts)if(p.l<=r&&p.t<=b&&p.r>=l&&p.b>=t)visit(p)
 }else{
  query(node.left,l,t,r,b,visit)
  query(node.right,l,t,r,b,visit)
 }
}

// Clip the outside stroke, not the editable bank. Test immediately outside
// the edge: coincident opposing edges vanish, aligned outer edges remain.
// Return distances in world mm so partial overlaps stop exactly at the join.
function covered(index,a,b,inside,z){
 const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)
 if(len<eps)return []
 const u=dx/len,v=dy/len
 const side=u*(inside[1]-a[1])-v*(inside[0]-a[0])>0?-1:1
 const x=a[0]-side*v*eps,y=a[1]+side*u*eps
 const cuts=[]
 query(index,Math.min(a[0],b[0])-eps,Math.min(a[1],b[1])-eps,
  Math.max(a[0],b[0])+eps,Math.max(a[1],b[1])+eps,p=>{
   if(p.z!==z)return
   spans(p.points,x,y,u,v,(lo,hi)=>{
    lo=Math.max(0,lo);hi=Math.min(len,hi)
    if(hi-lo>.01)cuts.push([lo,hi])
   })
  })
 const ranges=[]
 for(const [lo,hi] of cuts.sort((a,b)=>a[0]-b[0])){
  const last=ranges.at(-1)
  if(last&&last[1]>=lo-.01)last[1]=Math.max(last[1],hi)
  else ranges.push([lo,hi])
 }
 return ranges
}
function exposed(index,a,b,inside,z){
 const ranges=covered(index,a,b,inside,z)
 if(!ranges.length)return null
 const dx=b[0]-a[0],dy=b[1]-a[1],len=Math.hypot(dx,dy)
 const point=t=>[a[0]+t*dx/len,a[1]+t*dy/len]
 const runs=[]
 let start=0
 for(const [lo,hi] of ranges){
  if(lo>start+.01)runs.push([point(start),point(lo)])
  start=hi
 }
 if(start<len-.01)runs.push([point(start),b])
 return runs
}

// Catalogue tiles still use their own bond and handles. Supply only the
// shared spans in local coordinates, alongside the existing tile seams.
function shared(tile,index){
 const {options,position}=tile,angle=AtlasBearing.angle(tile)
 const half=[(options.lengthMm||3000*(options.repeat||1))/2,(options.walkWidthMm??3000)/2]
 const z=position[2]+(options.walkHeightMm??AtlasGround.defaults.walkHeightMm),seams=[]
 const world=(x,y)=>AtlasBearing.rot([x,y],angle).slice(0,2).map((v,i)=>v+position[i])
 for(const axis of ['x','y'])for(const sign of [-1,1]){
  const x=axis==='x',h=half[x?1:0]
  const at=t=>x?world(sign*half[0],t):world(t,sign*half[1])
  for(const [a,b] of covered(index,at(-h),at(h),position,z))
   seams.push({axis,sign,from:a-h,to:b-h,draw:false})
 }
 return seams
}
function plan(shapes,objects=[],layout){
 const surveyPlan=survey(shapes)
 const cacheable=!!layout||!objects.length
 if(cacheable&&surveyPlan.result&&surveyPlan.layout===layout)return surveyPlan.result
 const parts=surveyPlan.parts
 const tiles=new Map(),native=[]
 const mapped=surveyPlan.index
 if(mapped)for(const o of objects){
  if(!tile(o,layout))continue
  const id=o.instanceId
  const z=o.position[2]+(o.options.walkHeightMm??AtlasGround.defaults.walkHeightMm)
  const points=AtlasConstraints.footprint(o)
  const p=patch(points,z)
  let near=false
  query(mapped,p.l-eps,p.t-eps,p.r+eps,p.b+eps,other=>{if(other.z===z)near=true})
  if(!near)continue
  native.push(p)
  const seams=shared(o,mapped)
  if(seams.length)tiles.set(id,seams)
 }
 const index=native.length?tree(parts.concat(native)):mapped
 const result={exposed:(a,b,inside,z)=>exposed(index,a,b,inside,z),tiles}
 if(cacheable){
  surveyPlan.layout=layout
  surveyPlan.result=result
 }
 return result
}
return {snap,plan}
})()
