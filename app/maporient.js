// Mapped streets supply a bearing and support level for independent
// catalogue objects. Leave their anchor and four authored views intact.
globalThis.AtlasMapOrient=(()=>{
'use strict'
const signs=new Set(['street_furniture.streetlight','street_furniture.bin','street_furniture.bike_rack',
 'transit.bus_stop.sign','transit.taxi_stand','traffic_control.sign','signage.wayfinding','utility.cabinet'])
const parallel=new Set(['transit.subway_vent','landscape.green_strip','street_furniture.fence','transit.bus_stop.platform'])
const entrances=new Set(['transit.subway_entrance','transit.subway_stairs','transit.subway_elevator'])
function supports(item){
 return !!item&&!item.options?.mount&&!item.options?.mapPreset&&
  (AtlasConstraints.isBuilding(item)||AtlasFrontage.supports(item)||signs.has(item.code))
}

// A vehicle's +X follows the lane, a shop's +Y faces the road. At an
// exact diagonal, retain the previous axis to avoid flipping at a tie.
function orient(item,shapes,options={}){
 if(!shapes?.length||!supports(item)||(options.locked??item.options?.directionLocked))return null
 const {code,position}=item,previous=options.previous??item.rotation??0
 const lane=code.startsWith('vehicle.')||code==='road.lane.bike',building=AtlasConstraints.isBuilding(item)
 const entrance=entrances.has(code),fits=new Map()
 let best=null,score=Infinity
 for(const road of shapes){
  if(road.kind!=='road')continue
  const q=AtlasMapFittings.nearest(road,position),{x,y,u,v,offset,distance}=q
  const over=Math.abs((position[0]-x)*u+(position[1]-y)*v)
  if(over>(lane? .001:building?2400:650))continue
  const half=road.widthMm/2,side=offset<0?-1:1
  const walk=road.walks?.[side<0?'left':'right']
  const horizontal=Math.abs(u)===Math.abs(v)?previous%180===(entrance?90:0):Math.abs(u)>Math.abs(v)
  const bearing=horizontal?(u>0?0:180):(v>0?90:270)
  let rotation=bearing,edge=0,gap=0,label='지도 차도 진행 방향'
  if(lane){
   if(distance>half)continue
   if(road.widthMm>=6000&&Math.abs(offset)>150)rotation=side>0?bearing:(bearing+180)%360
   else if(previous%180===bearing%180)rotation=previous
   // At overlapping approaches no single lane owns the anchor.
   if(best&&best.rotation!==rotation)return null
  }else{
   if(distance<half-10)continue
   if(entrance||parallel.has(code)){
    rotation=(previous%180===bearing%180)!==entrance?previous:(previous+90)%360
    label='지도 도로와 나란히'
   }else{
    rotation=side>0?(bearing+180)%360:bearing
    label=walk?'지도 보도 쪽 정면':'지도 도로 쪽 정면'
   }
   edge=half+(walk?.walkWidthMm||0)
   gap=distance-edge
   if(building){
    if(!fits.has(rotation))fits.set(rotation,options.fitAt?.(rotation))
    const fit=fits.get(rotation)
    if(fit?.message)continue
    // Dragged lots include a private forecourt. Measure the fitted
    // rectangle from the original probe along the actual street normal.
    const [l,t,r,b]=AtlasConstraints.bounds(fit?.entry||{...item,rotation})
    const dx=side*v,dy=-side*u
    gap-=dx*((dx>0?r:l)-position[0])+dy*((dy>0?b:t)-position[1])
    if(gap<-(options.reach??350)||gap>12000)continue
   }else if(gap>6200)continue
  }
  const rank=Math.max(0,gap)+over*2+(rotation===previous?0:200)
  if(rank>score||rank===score&&best&&rotation>=best.rotation)continue
  const guide=[-1500,1500].map(d=>[x+u*d-side*v*edge,y+v*d+side*u*edge,lane?0:walk?.walkHeightMm??0])
  score=rank
  best={rotation,guide,label}
 }
 return best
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
return {orient,supports,surface}
})()
