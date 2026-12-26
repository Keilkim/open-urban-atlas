// Mapped streets supply a local bearing and support level for independent
// catalogue objects. Their anchors stay in the east/south world frame.
globalThis.AtlasMapOrient=(()=>{
'use strict'
const parallel=new Set(['transit.subway_vent','landscape.green_strip','landscape.hedge','street_furniture.fence',
 'transit.bus_stop.platform','drainage.trench','drainage.gutter','drainage.grate','drainage.catch_basin'])
const entrances=new Set(['transit.subway_entrance','transit.subway_stairs','transit.subway_elevator'])
function supports(item){
 const code=item?.code
 return !!code&&!item.options?.mount&&!item.options?.mapPreset&&
  (AtlasConstraints.isBuilding(item)||AtlasFrontage.supports(item)||AtlasConstraints.roadside(item)||
   code.startsWith('people.')||code.startsWith('landscape.')||/^drawing\.[1-9]\d{0,5}$/.test(code)||
   code==='street_furniture.bollard'||code==='drainage.manhole'||parallel.has(code))
}

// Recipes still use quarter turns to assemble their parts. Keep the rest of
// the turn on the placement, including when crossing zero or an exact 45°.
function split(degrees,previous){
 const angle=Math.round(degrees%360*100)/100
 let base=Math.round(angle/90)*90
 if(Math.abs(base-angle)===45&&previous!=null&&(base-previous)%180!==0)base+=2*(angle-base)
 return {rotation:(base+360)%360,mapAngleDeg:Math.round((angle-base)*100)/100+0}
}
const delta=(a,b)=>((a-b)%360+540)%360-180
function parallelTo(degrees,previous,lane=false){
 const d=delta(degrees,previous)
 // At a perpendicular tie neither end of an undivided lane is closer.
 // Choose a stable half-plane independently of the surveyed point order.
 if(lane&&Math.abs(d)===90)return (degrees%180+180)%180
 return Math.abs(d)>90||d===-90?degrees+180:degrees
}

// On the outside of a bend, a range of anchors project to the same vertex.
// Follow the round edge through this interval instead of picking the first
// or last segment depending on the order of the OSM way.
function tangent(road,position){
 const q=AtlasMapFittings.nearest(road,position)
 if(q.at<=0||q.at>=1)return q
 const dx=position[0]-q.x,dy=position[1]-q.y
 if(q.distance>.001&&Math.abs(dx*q.u+dy*q.v)<.001)return q
 const i=road.points.findIndex(([x,y])=>Math.hypot(x-q.x,y-q.y)<.001)
 if(i<=0||i>=road.points.length-1)return q
 const [a,b]=road.points[i-1],[c,d]=road.points[i+1]
 const ax=q.x-a,ay=q.y-b,bx=c-q.x,by=d-q.y
 const side=Math.sign(ay*bx-ax*by)
 if(!side)return q
 if(q.distance>.001)return {...q,u:side*dy/q.distance,v:-side*dx/q.distance,offset:side*q.distance}
 const angle=Math.atan2(ay,ax)+Math.atan2(ax*by-ay*bx,ax*bx+ay*by)/2
 return {...q,u:Math.cos(angle),v:Math.sin(angle)}
}
function orient(item,shapes,options={}){
 if(!shapes?.length||!supports(item)||(options.locked??item.options?.directionLocked))return null
 const {code,position}=item,previous=options.previous??item.rotation??0
 const current=previous+(item.options?.mapAngleDeg||0)
 const lane=code.startsWith('vehicle.')||code==='road.lane.bike',building=AtlasConstraints.isBuilding(item)
 const entrance=entrances.has(code),fits=new Map()
 const pose=angle=>split(angle,previous)
 let best=null,score=Infinity
 for(const road of shapes){
  if(road.kind!=='road')continue
  const {x,y,u,v,at,offset,distance}=tangent(road,position)
  const over=Math.abs((position[0]-x)*u+(position[1]-y)*v)
  if(over>(lane? .001:building?2400:650))continue
  const half=road.widthMm/2,side=offset<0?-1:1
  const walk=AtlasMapFittings.walkAt(road,side<0?'left':'right',at)
  const bearing=Math.atan2(v,u)*180/Math.PI
  let heading,edge=0,gap=0,label='지도 차도 진행 방향'
  if(lane){
   if(distance>half)continue
   heading=road.widthMm>=6000&&Math.abs(offset)>150?(side>0?bearing:bearing+180):parallelTo(bearing,current,true)
   // Two approaches can share a catalogue quadrant at a shallow crossing.
   if(best&&Math.abs(delta(best.rotation+best.mapAngleDeg,heading))>.01)return null
  }else{
   if(distance<half-10)continue
   if(entrance||parallel.has(code)||code.startsWith('people.')){
    heading=parallelTo(bearing+(entrance?90:0),current)
    label='지도 차도와 나란히'
   }else{
    // The shop front, open side of a shelter and seat of a bench face +Y.
    heading=side>0?bearing+180:bearing
    label=walk?'지도 보도 쪽 정면':'지도 차도 쪽 정면'
   }
   edge=half+(walk?.walkWidthMm||0)
   gap=distance-edge
   if(building){
    const {rotation,mapAngleDeg}=pose(heading)
    const key=rotation+mapAngleDeg
    if(!fits.has(key))fits.set(key,options.fitAt?.(rotation,mapAngleDeg))
    const fit=fits.get(key)
    // An undersized drag still has a real plan. Keep its local axis so
    // the editor reports the right dimensions before accepting the lot.
    if(fit?.message&&!fit.entry)continue
    // Project all four corners including the private forecourt onto the
    // street normal. An axis-aligned envelope would reject long façades.
    const o=fit?.entry||item
    const corners=AtlasConstraints.footprint({...o,rotation,options:{...o.options,mapAngleDeg}})
    gap-=Math.max(...corners.map(([a,b])=>side*((a-position[0])*v-(b-position[1])*u)))
    if(gap<-(options.reach??350)||gap>12000)continue
   }else if(gap>6200)continue
  }
  const rank=Math.max(0,gap)+over*2+Math.abs(delta(heading,current))*200/180
  const {rotation,mapAngleDeg}=pose(heading)
  if(rank>score||rank===score&&best&&rotation+mapAngleDeg>=best.rotation+best.mapAngleDeg)continue
  const guide=[-1500,1500].map(d=>[x+u*d-side*v*edge,y+v*d+side*u*edge,lane?0:walk?.walkHeightMm??0])
  score=rank
  best={rotation,mapAngleDeg,guide,label,roadId:road.assetId}
 }
 if(best)return best
 // Within an interior site, follow its own paving axis when no street
 // provides a useful direction. Never borrow an axis through a courtyard hole.
 for(const site of shapes){
  if(site.kind!=='site'||!Number.isFinite(site.axisDeg)||!AtlasMapShapes.contains(site.points,position)||
    site.holes?.some(h=>AtlasMapShapes.contains(h,position)))continue
  const {rotation,mapAngleDeg}=pose(parallelTo(site.axisDeg+(entrance?90:0),current))
  const fit=building&&options.fitAt?.(rotation,mapAngleDeg)
  if(fit?.message&&!fit.entry)continue
  const t=site.axisDeg*Math.PI/180
  const guide=[-1500,1500].map(d=>[position[0]+Math.cos(t)*d,position[1]+Math.sin(t)*d,site.walkHeightMm??150])
  return {rotation,mapAngleDeg,guide,label:'지도 대지와 나란히',roadId:site.assetId}
 }
 return null
}

// Prepare actual pavement outlines (including rounded corners) once for
// each immutable editor map. Ignore holes when looking up a site's level.
const cache=new WeakMap()
function area(shape,points,z,label,priority=2){
 const box=AtlasMapLayout.envelope(points)
 return {points,box,holes:shape.holes,support:{id:shape.assetId,z,label,priority}}
}
function prepare(shapes){
 const joins=AtlasMapJoins.cached(shapes)
 const roads=[],corners=[],banks=[],sites=[]
 for(const [i,s] of shapes.entries()){
  if(s.kind==='site')sites.push(area(s,s.points,s.walkHeightMm??150,'지도 대지'))
  if(s.kind!=='road')continue
  const box=AtlasMapLayout.envelope(s.points)
  roads.push({road:s,box,cuts:joins.cuts.get(i)})
  // Before the entrance of a building site the walk is as low as the street, see access.js.
  for(const way of s.ways||[])corners.push(area(s,AtlasAccess.wayRing(s,way),0,'지도 차도',1))
  const ramps=[]
  for(const crossing of s.crossings||[])if(crossing.assembly&&s.walks){
   const f=AtlasMapZebra.frame(s,crossing)
   if(f)ramps.push({frame:f,root:AtlasMapCrossing.entry(s,crossing,f)})
  }
  for(const [side,walk] of Object.entries(s.walks||{})){
   const bank=(points,heightAt)=>({...area(s,points,walk.walkHeightMm,'지도 보도'),ramps,heightAt})
   banks.push(...AtlasMapWalkArt.footprints(shapes,i,side,walk,joins,bank))
  }
 }
 for(const {ids,p,arc} of joins.corners)corners.push(area(shapes[ids[0]],[p,...arc],0,'지도 차도',1))
 const plan={roads,layers:[...corners,...banks,...sites]}
 cache.set(shapes,plan)
 return plan
}
const near=({x,y,w,h},p,d=0)=>Math.abs(p[0]-x)*2<=w+d&&Math.abs(p[1]-y)*2<=h+d
function surface(shapes,point){
 if(!shapes?.length)return null
 const inside=AtlasMapShapes.contains
 const {roads,layers}=cache.get(shapes)||prepare(shapes)
 for(const {road,box,cuts} of roads){
  if(!near(box,point,road.widthMm))continue
  const q=AtlasMapFittings.nearest(road,point)
  if(q.distance>road.widthMm/2)continue
  // A shared branch end has a flat cap, unlike a free street end.
  if(cuts){
   const beyond=(point[0]-q.x)*q.u+(point[1]-q.y)*q.v
   if(q.at===0&&beyond<0&&cuts.has(0)||q.at===1&&beyond>0&&cuts.has(road.points.length-1))continue
  }
  return {id:road.assetId,z:0,priority:1,label:'지도 차도'}
 }
 for(const {box,points,holes,support,ramps,heightAt} of layers){
  if(!near(box,point)||!inside(points,point)||holes?.some(h=>inside(h,point)))continue
  for(const {frame:{x,y,c,s},root} of ramps||[]){
   const u=point[0]-x,v=point[1]-y
   const ramp=AtlasGround.support(root,[u*c+v*s,v*c-u*s])
   if(ramp)return {...ramp,id:support.id}
  }
  return heightAt?{...support,z:heightAt(point)}:support
 }
 return null
}
return {split,orient,supports,surface}
})()
