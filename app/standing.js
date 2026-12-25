// Where a drawing that was just made stands: in the middle of what is in view,
// on free ground beside a street, with its front to the street and, where there
// is a choice, to the person who looks. Plan millimetres, nothing is changed.
(function(root){
'use strict'
const PAVING='sidewalk.paving'
const house=o=>o.options.drawingKind==='building'
const far=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
const meet=(a,b,c,d)=>cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0
// Do two outlines share ground?
function overlap(a,b){
 const inside=root.AtlasMapShapes.contains
 return a.some((p,i)=>b.some((q,j)=>meet(p,a.at(i-1),q,b.at(j-1))))||a.some(p=>inside(b,p))||b.some(p=>inside(a,p))
}
function reach([x,y],[a,b],[c,d]){
 const dx=c-a,dy=d-b,t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)))
 return Math.hypot(x-a-dx*t,y-b-dy*t)
}
// A mapped street, its sidewalks or a mapped building under the outline.
function blocked(ring,shapes,walks){
 return shapes.some(s=>{
  if(s.kind==='building')return overlap(ring,s.points)
  if(s.kind!=='road')return false
  const wide=s.widthMm/2+(walks?Math.max(0,...Object.values(s.walks||{}).map(w=>w?.walkWidthMm||0)):0)-20
  return s.points.slice(1).some((b,i)=>{
   const a=s.points[i]
   return ring.some((p,j)=>reach(p,a,b)<wide||reach(a,p,ring.at(j-1))<wide||reach(b,p,ring.at(j-1))<wide||meet(a,b,p,ring.at(j-1)))
  })
 })
}
// The rotation from which the front is seen best, first.
function turns(view){
 const [cx,cy]=root.AtlasBearing.camera(view)
 return [0,90,180,270].map(rotation=>{const [x,y]=root.AtlasBearing.rot([0,1,0],rotation);return {rotation,seen:x*cx+y*cy>0}})
  .sort((a,b)=>b.seen-a.seen)
}
const UNSEEN=9000
// `issue(entry)` tells what is wrong with a place, `settle(entry)` gives it the
// height of the ground there and `height(x,y)` that of any spot. Small things may
// stand in one another, so nobody complains when a kiosk lands on a tree, on the
// kiosk before it or at the end of a crossing. Look for clear, level ground first.
function find(item,scene){
 if(house(item))return search(item,scene,{})
 return scene.height&&search(item,scene,{clear:true,even:true})||search(item,scene,{clear:true})||search(item,scene,{})
}
// Where people step off the kerb.
function landing(o){
 const Rules=root.AtlasConstraints,wider=([l,t,r,b],n)=>[l-n,t-n,r+n,b+n]
 if(o.code==='road.intersection.four_way'){const n=(o.options.roadWidthMm||7200)/2+7500,[x,y]=o.position;return [[x-n,y-n,x+n,y+n]]}
 if(root.AtlasRoundabout?.is(o))return root.AtlasRoundabout.expand(o).parts[0].checks.filter(q=>q.code==='curb.ramp').map(q=>wider(Rules.bounds(q),2000))
 return o.code.startsWith('crossing.')||o.code==='curb.ramp'?[wider(Rules.bounds(o),2000)]:[]
}
const flat=o=>o.options.mount||o.options.drawingKind==='space'||/^(road|crossing|curb|sidewalk|drainage)\./.test(o.code)
function search(item,{objects,shapes=[],at,view,issue,settle=o=>o,height},{clear,even}){
 const Spot=root.AtlasFreeSpot,Front=root.AtlasFrontage,Rules=root.AtlasConstraints
 const until=performance.now()+300,late=()=>performance.now()>until
 const things=clear?objects.filter(o=>o.instanceId!==item.instanceId&&!flat(o)&&!Rules.isBuilding(o)).sort((a,b)=>far(a.position,at)-far(b.position,at)).slice(0,60):[]
 const landings=clear?objects.flatMap(landing):[],boxes=[...things.map(o=>Rules.bounds(o)),...landings]
 const put=(rotation,[x,y],angle)=>{
  const options={...item.options}
  if(angle)options.mapAngleDeg=angle
  return settle({...item,rotation,position:[x,y,0],options})
 }
 const level=o=>{
  const ring=Rules.footprint(o),heights=[...ring,...ring.map((p,i)=>[0,1].map(k=>(p[k]+ring.at(i-1)[k])/2)),o.position].map(p=>height(p[0],p[1]))
  return Math.max(...heights)-Math.min(...heights)<=20
 }
 const free=o=>!issue(o)&&!things.some(q=>Rules.overlapArea(o,q)>1)&&!landings.some(b=>Spot.meets(b,Rules.bounds(o)))&&!(shapes.length&&blocked(Rules.footprint(o),shapes,house(o)))&&(!even||level(o))
 let best=null
 const offer=(entry,seen)=>{const cost=far(entry.position,at)+(seen?0:UNSEEN);if(!best||cost<best.cost)best={entry,cost}}
 if(shapes.length)onMap()
 else if(item.options.drawingKind!=='space')besideStreet()
 if(best)return best.entry
 // No street in reach. Any free ground will do.
 const like=house(item)?item:{...item,options:{...item.options,drawingKind:'building'}}
 for(const {rotation} of turns(view)){
  const entry=put(rotation,at),step=Spot.beside([Rules.bounds(entry)],[...Spot.taken(objects,{...like,rotation}),...boxes],[60000,60000],by=>!late()&&free(put(rotation,[at[0]+by[0],at[1]+by[1]])))
  if(step)return put(rotation,[at[0]+step[0],at[1]+step[1]])
 }
 return null

 function besideStreet(){
  // Things of the street stand on the sidewalk, houses behind it.
  const like=house(item)?item:{...item,options:{...item.options,drawingKind:'building'}}
  const walls=[...Spot.taken(house(item)?objects:objects.filter(o=>o.code!==PAVING),like),...boxes]
  if(!objects.some(o=>o.code.startsWith('road.')))return
  for(const {rotation,seen} of turns(view)){
   if(best&&best.cost<(seen?0:UNSEEN))break
   const faces=o=>(house(o)?Front.orient(o,objects,{reach:350,previous:rotation}):
    Front.orient({...o,code:'street_furniture.bench',options:{}},objects,{reach:350,previous:rotation}))?.rotation===rotation
   const spot=by=>put(rotation,[at[0]+by[0],at[1]+by[1]])
   const step=Spot.beside([Rules.bounds(put(rotation,at))],walls,[45000,45000],by=>!late()&&free(spot(by))&&faces(spot(by)))
   if(step)offer(spot(step),seen)
  }
 }
 // Streets of a map run at any angle: look around in widening circles and pull
 // the front up to the edge of the street.
 function onMap(){
  const [cx,cy]=root.AtlasBearing.camera(view)
  for(let r=0;r<=70000&&!late();r+=r<20000?2000:3500){
   if(best&&best.cost<r-6000)break
   const n=Math.max(1,Math.round(2*Math.PI*r/3500))
   for(let i=0;i<n;i++){
    const p=[at[0]+r*Math.cos(2*Math.PI*i/n),at[1]+r*Math.sin(2*Math.PI*i/n)]
    const face=root.AtlasMapOrient.orient({...item,rotation:0,position:[...p,0]},shapes,{reach:item.options.depthMm})
    if(!face)continue
    let entry=put(face.rotation,p,face.mapAngleDeg)
    const [x,y]=root.AtlasBearing.rot([0,1,0],face.rotation+(face.mapAngleDeg||0)),gap=Math.min(...Rules.footprint(entry).map(q=>(face.guide[0][0]-q[0])*x+(face.guide[0][1]-q[1])*y))
    if(Math.abs(gap)<20000)entry=put(face.rotation,[p[0]+x*gap,p[1]+y*gap].map(Math.round),face.mapAngleDeg)
    if(free(entry))offer(entry,x*cx+y*cy>0)
   }
  }
 }
}
root.AtlasStanding={find}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasStanding
})(globalThis)
