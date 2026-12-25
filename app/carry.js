// What is moved makes room where it comes to lie, as something new does. Small
// things go, a crossing slides along its street, and a sidewalk loses the ground
// that a street covers. Houses and other streets keep their place.
(function(root){
'use strict'
const ROAD='road.straight',PAVING='sidewalk.paving',CROSS='crossing.assembly',MOST=3000,EPS=10
const walk=o=>o.code===PAVING&&!o.options.site
const deck=o=>o.code.startsWith('road.')&&o.code!=='road.island'
const axis=o=>o.rotation%180?1:0
const wide=o=>o.options.roadWidthMm||7200
const level=o=>!o.options.mapAngleDeg
const span=(a,b,i)=>Math.min(a[i+2],b[i+2])-Math.max(a[i],b[i])
const meets=(a,b)=>span(a,b,0)>EPS&&span(a,b,1)>EPS
const shared=(a,b)=>Math.max(0,span(a,b,0))*Math.max(0,span(a,b,1))
const inside=(a,b)=>a.every((n,i)=>i<2?n>=b[i]-EPS:n<=b[i]+EPS)

// Where a piece that travels along with `before` comes to lie. A street whose end
// is pulled has another length there.
function motion(before,after){
 const turn=(after.rotation-before.rotation+360)%360
 return o=>{
  if(before.code===ROAD&&o.instanceId===before.instanceId)return {...o,position:[...after.position],rotation:after.rotation,options:after.options}
  const [x,y]=root.Recipes.rot([o.position[0]-before.position[0],o.position[1]-before.position[1]],turn)
  return {...o,position:[after.position[0]+x,after.position[1]+y,o.position[2]+after.position[2]-before.position[2]],rotation:(o.rotation+turn)%360}
 }
}
// `plan(objects,before,after,ids)` has the last word on every attempt. The answer
// counts from `base`, the objects without what had to go. `cuts` tells whether a
// sidewalk in the hand may lose ground to something, `fixed` what never goes.
function lay(objects,before,after,ids,{plan,fresh,fixed=()=>false,cuts=()=>true}){
 const first=plan(objects,before,after,ids),street=before.code===ROAD
 // A street that takes on another width moves its own sidewalks sideways.
 if(first.message?first.blockerId==null||first.existing:!street&&!walk(before))return first
 if(wide(before)!==wide(after))return first
 const rules=root.AtlasConstraints,{bounds}=rules,go=motion(before,after),back=motion(after,before)
 const own=new Set(ids),pieces=new Set(),cleared=[],sliced=[],shifted=new Map()
 // What a cut left over that is no slab of its own, and what it was cut with.
 const lost=[],covers=[]
 const mine=o=>own.has(o.instanceId),now=o=>mine(o)?go(o):o
 const find=(list,id)=>list.find(o=>o.instanceId===id)
 // A rectangle at the new place, as it lies in the drawing before the move.
 const home=b=>{
  const [p,q]=[b.slice(0,2),b.slice(2)].map(position=>back({position:[...position,0],rotation:0}).position)
  return [0,1].map(i=>Math.min(p[i],q[i])).concat([0,1].map(i=>Math.max(p[i],q[i])))
 }
 let rest=objects,from=before
 const take=o=>{
  rest=rest.filter(q=>q!==o)
  own.delete(o.instanceId)
 }
 const clear=o=>{
  if(!o||o.instanceId===before.instanceId)return false
  take(o)
  shifted.delete(o.instanceId)
  // What is left of a cut strip is no loss of its own.
  if(!pieces.has(o.instanceId))cleared.push(find(objects,o.instanceId))
  return true
 }
 const trim=(o,cover)=>{
  const box=bounds(o),carried=mine(o)
  cover=cover.filter(b=>meets(b,box))
  if(!cover.length||!level(o))return false
  const crumbs=[],parts=root.AtlasSetFit.trim(o,cover,fresh,crumbs)
  lost.push(...crumbs.map(c=>({...c,carried})))
  covers.push(...cover.map(b=>({b,carried})))
  // The parts of a strip in the hand go on together.
  if(o.instanceId===before.instanceId&&parts.length>1&&!o.options.pavingGroup){
   const pavingGroup=fresh()
   for(const part of parts)part.options.pavingGroup=pavingGroup
  }
  own.delete(o.instanceId)
  rest=rest.flatMap(q=>q===o?parts:[q])
  if(!pieces.has(o.instanceId))(parts.length||carried?sliced:cleared).push(o)
  for(const {instanceId} of parts){
   pieces.add(instanceId)
   if(carried)own.add(instanceId)
  }
  for(let seam;(seam=root.AtlasMounts.splitSupport(rest,o,parts))&&clear(find(rest,seam.blockerId)););
  return true
 }
 // The strip under the hand can be gone altogether. The nearest one that is left
 // goes on in its name, so that the selection stays with what is moved.
 const hold=()=>{
  const id=before.instanceId
  if(!find(rest,id)){
   const far=o=>Math.hypot(...[0,1].map(i=>o.position[i]-before.position[i]))
   const next=rest.filter(o=>mine(o)&&walk(o)).sort((a,b)=>far(a)-far(b))[0]
   if(!next)return false
   own.delete(next.instanceId)
   for(const set of [own,pieces])set.add(id)
   rest=rest.map(o=>o===next?{...o,instanceId:id}:o.options.mount?.id===next.instanceId?
    {...o,options:{...o.options,mount:{...o.options.mount,id}}}:o)
  }
  from=find(rest,id)
  return true
 }
 // Out of the junction, along its own street, and only once. A bridge takes the
 // people on it along.
 const slide=o=>{
  if(shifted.has(o.instanceId))return false
  if(root.AtlasOverpass?.supports(o)){
   const there=rest.map(now),way=root.AtlasOverpass.giveWay(there,there,[bounds(now(o))])
   if(way.lost.length||!way.moved.length)return false
   const next=new Map(way.objects.map(q=>[q.instanceId,q]))
   rest=rest.map((q,i)=>{
    const to=next.get(q.instanceId)||there[i]
    return to===there[i]?q:mine(q)?back(to):to
   })
   for(const q of way.cleared)clear(find(rest,q.instanceId))
   shifted.set(o.instanceId,find(rest,o.instanceId))
   return true
  }
  if(o.code!==CROSS)return false
  const at=now(o),v=1-axis(at),others=rest.filter(q=>q!==o).map(now)
  // Beside the next crossing as well, when two streets are put together.
  const spot=root.AtlasSnap.crossingSpot(at,others,{slide:25000,on:r=>axis(r)===axis(at)&&Math.abs(r.position[v]-at.position[v])<=EPS})
  if(!spot)return false
  const there={...at,position:spot.position.map(Math.round)}
  const next={...o,position:(mine(o)?back(there):there).position,options:spot.options}
  shifted.set(o.instanceId,next)
  rest=rest.map(q=>q===o?next:q)
  return true
 }
 // The sidewalks in the hand end at what they come up against, except at a street
 // they run across. What would be left in the middle of a street goes as well.
 const shorten=thing=>{
  // What still reaches across a stream is a bridge.
  const wrong=water(thing)&&root.AtlasStreams.misfits(thing,rest.map(now)).map(o=>o.instanceId)
  let cut=false
  for(const o of rest)if(mine(o)&&walk(o)&&cuts(go(o),thing)&&!(wrong&&!wrong.includes(o.instanceId))){
   const at=go(o)
   if(thing.code===ROAD&&axis(thing)!==axis(at))continue
   cut=trim(o,root.AtlasFreeSpot.taken([thing],at).map(home))||cut
  }
  if(!cut)return false
  const streets=rest.filter(o=>!mine(o)&&deck(o)).flatMap(rules.pieces)
  for(const o of rest)if(mine(o)&&pieces.has(o.instanceId)&&streets.some(b=>inside(bounds(go(o)),b)))take(o)
  return hold()
 }
 // The trees and lamps that would stand in a street or in a house.
 const uproot=thing=>{
  const asphalt=deck(thing)&&rules.asphalt(rest.map(now))
  let gone=false
  for(const o of rest)if(mine(o)&&rules.roadside(o)){
   const at=go(o)
   const stands=asphalt?!asphalt(rules.base(at)):
    !rules.feet(at).some(f=>rules.inWay(thing,at).some(w=>rules.overlapArea(f.item,w.item,f.box,w.box)>1))
   if(!stands)gone=clear(o)||gone
  }
  return gone
 }
 // The rules let a street in the hand cover the edge of a sidewalk that runs along
 // it. A street that is drawn takes that edge, so here it goes as well.
 const graze=()=>{
  let cut=false
  for(const road of street?rest.filter(o=>mine(o)&&o.code===ROAD&&level(o)):[]){
   const old=bounds(road),now=bounds(go(road)),u=axis(go(road))
   for(const o of rest)if(!mine(o)&&walk(o)&&axis(o)===u&&shared(now,bounds(o))>(axis(road)===u?shared(old,bounds(o)):0)+1)cut=trim(o,[now])||cut
  }
  return cut
 }
 // A sidewalk may run across a street. It does not end a hand's breadth behind it.
 const crumbs=()=>{
  const seen=o=>({o,held:mine(o),b:bounds(now(o))})
  const list=rest.filter(o=>walk(o)&&level(o)).map(seen),streets=rest.filter(o=>o.code===ROAD&&level(o)).map(seen)
  let cut=false
  for(const {o,held,b} of list)for(const road of streets)if(held!==road.held){
   const s=road.b,u=axis(now(o)),v=1-u
   if(s[v]>b[v]+EPS||s[v+2]<b[v+2]-EPS||s[u]>=b[u+2]||s[u+2]<=b[u])continue
   const goesOn=end=>list.some(q=>q.o!==o&&q.b[u]<end+EPS&&q.b[u+2]>end-EPS&&Math.min(q.b[v+2],b[v+2])-Math.max(q.b[v],b[v])>EPS)
   for(const [from,to,end,other] of [[b[u],s[u],b[u],b[u+2]],[s[u+2],b[u+2],b[u+2],b[u]]]){
    if(to-from<=EPS||to-from>=root.AtlasPlots.SLIVER||goesOn(end))continue
    // The only part of it that can be seen stays.
    if(!goesOn(other)&&(end===b[u]?b[u+2]<=s[u+2]+EPS:b[u]>=s[u]-EPS))continue
    const c=[...b]
    c[u]=from
    c[u+2]=to
    cut=trim(o,[held?home(c):c])||cut
    break
   }
  }
  return cut&&hold()
 }
 const water=o=>root.AtlasStreams?.supports(o)
 const small=o=>!rules.isBuilding(o)&&!water(o)&&o.code!==PAVING&&!o.code.startsWith('road.')&&!fixed(o)
 // People, trees and lamps in the hand do not push a bridge away, they go themselves.
 const spare=bridge=>{
  if(!root.AtlasOverpass?.supports(bridge)||mine(bridge))return false
  const hit=rest.filter(o=>mine(o)&&rules.stands(o)&&rules.inBridge(bridge,go(o)))
  return hit.length>0&&hit.every(o=>small(o)&&!root.AtlasOverpass.supports(o))&&hit.map(clear).some(Boolean)
 }
 // Of two crossings that come too close the one in the hand makes way first.
 const rival=thing=>thing.code===CROSS&&!mine(thing)&&rest.find(o=>mine(o)&&root.AtlasSnap.isCrossing(o.code)&&root.AtlasSnap.crossingTaken(now(o),[thing]))
 // A house or a second bridge does not push a bridge away.
 const firm=o=>root.AtlasOverpass?.supports(o)&&(rules.isBuilding(before)||root.AtlasOverpass.supports(before))
 const room=thing=>{
  if(!thing||firm(thing))return false
  const mate=rival(thing)
  if(mate&&slide(mate)||slide(thing))return true
  if(spare(thing))return true
  if(small(thing)||mine(thing)&&walk(thing))return clear(thing)
  if(mine(thing)||!level(thing))return false
  if(water(thing))return shorten(thing)
  const streets=walk(thing)?rest.filter(o=>mine(o)&&o.code===ROAD&&level(o)).map(go).filter(o=>axis(o)===axis(thing)||!rules.isStrip(thing)):[]
  if(trim(thing,streets.map(bounds)))return true
  const gone=uproot(thing)
  return shorten(thing)||gone
 }
 let found=first
 for(let n=objects.length;n>=0&&(found.message?room(find(rest,found.blockerId)):graze()||crumbs());n--)
  found=plan(rest,from,from===before?after:go(from),own)
 if(found.message)return find(objects,found.blockerId)?found:first
 if(rest===objects)return found
 // The rests beside a house join the slab next to them, if nothing speaks against it.
 for(const carried of lost.length?[true,false]:[]){
  const mates=rest.filter(o=>mine(o)===carried)
  const taken=covers.filter(c=>c.carried===carried).map(c=>c.b).concat(rest.filter(deck).flatMap(o=>
   mine(o)===carried?rules.pieces(o):carried?rules.pieces(o).map(home):rules.pieces(go(o))))
  const done=root.AtlasSetFit.join(mates,lost.filter(c=>c.carried===carried),taken,fresh)
  if(!done)continue
  const kept=rest,next=new Map(mates.map((o,i)=>[o,done.objects[i]])),more=done.objects.slice(mates.length)
  if(carried)for(const o of more)own.add(o.instanceId)
  rest=rest.map(o=>next.get(o)||o).concat(more)
  const start=find(rest,before.instanceId),then=plan(rest,start,start===before?after:go(start),own)
  if(then.message){
   rest=kept
   for(const o of more)own.delete(o.instanceId)
   continue
  }
  from=start;found=then
  for(const [old,o] of done.edited){
   if(old&&!pieces.has(old.instanceId))sliced.push(old)
   pieces.add(o.instanceId)
  }
 }
 // Without the end of a bridge that the other half has left.
 if(found.base)rest=found.base
 // Beside a kerb a hand's breadth of paving is a leftover, not a sidewalk.
 const updates=new Map(found.changes.map(o=>[o.instanceId,o])),then=rest.map(o=>updates.get(o.instanceId)||o)
 const thin=new Set(root.AtlasPlots.slivers(then.filter(o=>walk(o)&&level(o)),pieces).map(o=>o.instanceId))
 thin.delete(before.instanceId)
 rest=rest.filter(o=>!thin.has(o.instanceId))
 if(rest.length>Math.max(objects.length,MOST))return {message:'한 장면에는 물체를 3,000개까지 놓을 수 있어요.'}
 const paved=list=>list.filter(walk).map(bounds).reduce((sum,[l,t,r,b])=>sum+(r-l)*(b-t),0)
 return {...found,changes:found.changes.filter(o=>!thin.has(o.instanceId)),base:rest,cleared,slabs:sliced.length,
  lost:cleared.map(o=>ids.has(o.instanceId)?go(o):o),
  sliced:sliced.concat(rest.filter(o=>pieces.has(o.instanceId))),shifted:[...shifted].map(([id,next])=>[find(objects,id),next]),
  // How much is left of the sidewalk in the hand.
  kept:walk(before)?paved(rest.filter(mine))/paved(objects.filter(o=>ids.has(o.instanceId))):1}
}
root.AtlasCarry={lay,motion}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasCarry
})(globalThis)
