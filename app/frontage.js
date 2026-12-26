// Quarter-turn recommendations in plan coordinates. The caller owns snapping
// and collision checks at the final position. No scene objects are modified.
(function(root){
'use strict'
const road='road.straight',walk='sidewalk.paving',junction='road.intersection.four_way'
const bike='road.lane.bike',trench='drainage.trench',rack='street_furniture.bike_rack'
const entrances=new Set(['transit.subway_entrance','transit.subway_stairs','transit.subway_elevator'])
const strips=new Set([trench,'transit.subway_vent','landscape.green_strip','street_furniture.fence','transit.bus_stop.platform'])
// The signal lenses, open side of a shelter, seat of a bench, arm of a lamp and
// lettering of a stop face +Y.
const roadFacing=new Set([rack,'transit.bus_stop.shelter','transit.bus_stop.assembly','street_furniture.bench',
 'street_furniture.construction_fence','street_furniture.construction_gate','building.construction',
 'street_furniture.streetlight','transit.bus_stop.sign','transit.bus_stop.display','transit.taxi_stand',
 'traffic_control.signal.pole','traffic_control.signal.assembly'])
// A traffic sign is read by drivers. It looks along the street, at those who come
// towards it in the lane beside it: a quarter turn from the street itself.
const readByDrivers=new Set(['traffic_control.sign'])
const laneAligned=new Set(['vehicle.car','vehicle.taxi','vehicle.bus','vehicle.truck','vehicle.motorcycle','vehicle.bicycle',bike])
const crossings=new Set(['crossing.assembly','crossing.zebra','curb.ramp','sidewalk.tactile.dot','sidewalk.tactile.line'])
const facesStreet=code=>roadFacing.has(code)||readByDrivers.has(code)||!!root.AtlasKits?.items[code]&&!root.AtlasKits.isYard(code)
const facade=item=>!!item?.options?.buildingType||item?.options?.drawingKind==='building'
const supports=item=>facade(item)||laneAligned.has(item?.code)||entrances.has(item?.code)||strips.has(item?.code)||facesStreet(item?.code)
const turn=(angle,delta=0)=>(angle+delta+360)%360
const axis=o=>o.rotation%180?1:0
const eps=10
const contains=(b,p)=>p[0]>=b[0]&&p[0]<=b[2]&&p[1]>=b[1]&&p[1]<=b[3]

// A vehicle follows only the lane under its anchor. Match the two-way
// arrows in striping.js regardless of which way the street was drawn.
function laneDirection(item,objects,previous){
 const p=item.position
 // A manually reversed cycle path carries its own traffic direction, even
 // where the wider street underneath it has arrows in the opposite sense.
 if(item.code==='vehicle.bicycle'){
  const path=objects.find(o=>o.code===bike&&Math.abs(o.position[2]-p[2])<=eps&&contains(root.AtlasConstraints.bounds(o),p))
  if(path){
   const u=axis(path),b=root.AtlasConstraints.bounds(path)
   const guide=[b[u],b[u+2]].map(n=>{const q=[...path.position];q[u]=n;return q})
   const position=[...path.position]
   position[u]=p[u]
   return {rotation:path.rotation,position,targetId:path.instanceId,guide,label:'자전거 통행로 진행 방향'}
  }
 }
 let match
 for(const o of objects){
  const c=o.code
  // Round the island the heading turns with the place, so it is no quarter turn.
  if(root.AtlasRoundabout?.is(o)&&item.code!==bike&&item.code!==trench){
   if(root.AtlasGround.support(o,p)?.priority!==1)continue
   const {ring,heading,guide}=root.AtlasRoundabout.lane(o,p)
   return {...root.AtlasMapOrient.split(heading,previous),targetId:o.instanceId,guide,label:ring?'회전교차로 진행 방향':'차도 진행 방향'}
  }
  const lane=c==='road.lane.bus'&&!o.options?.mount&&item.code!==bike
  if(c!==road&&c!==junction&&c!=='road.alley'&&!lane)continue
  const b=root.AtlasConstraints.bounds(o)
  if(!contains(b,p))continue
  let u=axis(o)
  if(c===junction){
   const half=(o.options?.roadWidthMm||7200)/2
   const x=Math.abs(p[0]-o.position[0]),y=Math.abs(p[1]-o.position[1])
   if(x<=half&&y<=half)return null
   if(x>half&&y>half)continue // corner sidewalk
   u=x>half?0:1
  }else if(c===road&&root.AtlasRoadJoins){
   const join=root.AtlasGround?.context(objects).network?.byId.get(o.instanceId)
   const along=(p[u]-o.position[u])*(o.rotation>=180?-1:1)
   if(join?.trims.some(t=>along>=t.from&&along<=t.to))return null
  }
  const v=1-u,offset=p[v]-o.position[v]
  const divided=(c===road||c===junction)&&(o.options?.roadWidthMm||7200)>=6000
  // In the centre stripe or an undivided alley, keep a compatible
  // heading, otherwise use the street's own drawing direction.
  const forward=u?offset<0:offset>0
  let rotation=c===junction?u*90:o.rotation
  if(divided&&Math.abs(offset)>150)rotation=u*90+(forward?0:180)
  else if(!lane&&previous%180===u*90)rotation=previous
  if(item.code===trench)rotation=previous%180===u*90?previous:turn(previous,90)
  if(match&&match.rotation!==rotation)return null
  if(!match||String(o.instanceId)<String(match.targetId)){
   const guide=[b[u],b[u+2]].map(n=>{
    const q=[...p];q[u]=n;q[2]=o.position[2]||0
    return q
   })
   match={rotation,targetId:o.instanceId,guide,label:'차도 진행 방향'}
   if(item.code===trench||item.code===bike){
    const half=(c===junction?(o.options?.roadWidthMm||7200):b[v+2]-b[v])/2
    match.band=[o.position[v]-half,o.position[v]+half]
   }
  }
 }
 return match||null
}

// A street contributes only its long sides. The square surrounding a four-way
// junction includes buildable land, so measure its two roadways separately.
function mapEdges(item,objects,defaultSpan,fits){
 const p=item.position,edges=[],roads=[],limits=[Infinity,Infinity,Infinity,Infinity]
 const sidewalks=[],approaches=[],lots=[],rules=root.AtlasConstraints
 function add(target,u,b,paved=false){
  const v=1-u,a=p[u],lo=b[u],hi=b[u+2]
  const offset=Math.max(0,lo-a,a-hi)
  const sign=p[v]<(b[v]+b[v+2])/2?1:-1
  const edge=sign===1?b[v]:b[v+2]
  const d=sign*(edge-p[v])
  if(d<-eps&&!paved)return
  // Local +Y is a building's front. Cardinal indices increase clockwise.
  const side=u===0?(sign>0?0:2):(sign>0?3:1)
  if(!paved){
   roads.push({side,d,lo,hi})
   if(offset<=eps)limits[side]=Math.min(limits[side],d)
  }
  const fit=fits?.[side]
  if(fit?.message)return
  const span=fit?fit.entry.options.widthMm/2:defaultSpan
  const overlap=Math.min(hi,a+span)-Math.max(lo,a-span)
  if(overlap<Math.min(span,500)||offset>Math.min(2400,span*.6))return
  edges.push({target,u,v,lo,hi,edge,side,sign,d,offset,overlap,paved,span})
 }
 for(const o of objects){
  if(o===item||item.instanceId!=null&&o.instanceId===item.instanceId)continue
  const c=o.code
  if(c===road||c==='road.alley'||c==='road.lane.bus'&&!o.options?.mount)add(o,axis(o),rules.bounds(o))
  else if(c===walk&&!o.options?.site){
   const b=rules.bounds(o)
   sidewalks.push(b)
   add(o,axis(o),b,true)
   // Individually painted tiles are square. AtlasAccess accepts either
   // outer edge for a door, regardless of the orientation of the grout.
   if(item.options?.buildingType&&!(o.options?.repeat>1))add(o,1-axis(o),b,true)
  }else if(c===junction){
   const [x,y]=o.position,h=(o.options.roadWidthMm||7200)/2,end=h+15000
   add(o,0,[x-end,y-h,x+end,y+h])
   add(o,1,[x-h,y-end,x+h,y+end])
  }else if(root.AtlasRoundabout?.is(o)){
   for(const arm of root.AtlasSetFit.streets([o]))add(o,axis(arm),rules.bounds(arm))
  }else if(c.startsWith('road.intersection.')){
   for(const part of root.Recipes.expand(o).parts)if(part.code===road)add(o,axis(part),rules.bounds(part))
  }else if(crossings.has(c))approaches.push(o)
  else if(rules.isBuilding(o))lots.push(rules.bounds(o))
 }
 // Cast four rays from this lot only. Further parallel streets in a different
 // block cannot compete, even if they have more frontage or a wider sidewalk.
 // Four disconnected road fragments do not close a block. Trace each
 // boundary between its two perpendicular neighbours, joining tiled runs.
 const bounded=limits.every(Number.isFinite)&&limits.every((distance,side)=>{
  const u=side%2,lo=p[u]-limits[u?2:1],hi=p[u]+limits[u?0:3]
  let end=lo
  const runs=roads.filter(r=>r.side===side&&Math.abs(r.d-distance)<=eps).sort((a,b)=>a.lo-b.lo)
  for(const r of runs){
   if(r.lo>end+eps)break
   end=Math.max(end,r.hi)
  }
  return end>=hi-eps
 })
 const visible=edges.filter(e=>e.d<=limits[e.side]+eps)
 return {edges:visible,bounded,sidewalks,approaches,lots}
}

// The station door, first stair and canopy opening are all on local +Y.
// Prefer an unobstructed approach along the walk, near a crossing if present.
function entranceRotation(e,point,length,previous,map){
 const {u,v,target}=e
 // For an integral junction the crosswalk is part of an arm, not a
 // separate scene object. Its setback and enabled state can be edited.
 let crossingAt
 if(target.code===junction&&root.AtlasGround){
  const direction=point[u]<target.position[u]?-1:1
  const angle=u*90+(direction<0?180:0)
  const arm=root.AtlasGround.arm(target,turn(angle,-target.rotation)/90)
  if(arm.enabled)crossingAt=target.position[u]+direction*arm.center
 }
 function score(sign){
  const mouth=point[u]+sign*length/2
  const probe=[...point]
  probe[u]=mouth+sign*900
  let s=map.sidewalks.some(b=>contains(b,probe))?2:0
  if(map.lots.some(b=>contains(b,probe)))s-=8
  for(const other of map.edges){
   if(other.paved||other.v!==u||other.sign!==sign||other.offset>eps)continue
   if(other.d<length/2+600)s-=8
  }
  const bonus=ahead=>ahead>=-500&&ahead<8500?3-ahead/4000:0
  let access=crossingAt==null?0:bonus(sign*(crossingAt-mouth))
  for(const target of map.approaches){
   const cross=target.code.startsWith('crossing.')
   if(cross&&axis(target)!==u)continue
   const lateral=Math.abs(point[v]-target.position[v])-(cross?(target.options?.roadWidthMm||7200)/2:0)
   const ahead=sign*(target.position[u]-mouth)
   if(lateral<=3600)access=Math.max(access,bonus(ahead))
  }
  return s+access
 }
 const rotations=u===0?[270,90]:[0,180]
 const preferred=rotations.includes(previous)?previous:turn(previous,90)
 const sign=preferred===270||preferred===0?1:-1
 return score(-sign)>score(sign)+1?turn(preferred,180):preferred
}

function orient(item,objects,options={}){
 if(!supports(item)||(options.locked??item.options?.directionLocked))return null
 const building=facade(item),entrance=entrances.has(item.code)
 const previous=options.previous??item.rotation??0,p=item.position
 if(laneAligned.has(item.code)||item.code===trench){
  const lane=laneDirection(item,objects,previous)
  if(lane||item.code!==bike&&item.code!==trench)return lane
 }
 const run=[bike,trench,rack,'kit.bike'].includes(item.code)&&root.AtlasSnap?.walkRun(p,objects)
 if(item.code===bike&&!run)return null
 const facing=facesStreet(item.code)
 const footprint=item.code==='transit.bus_stop.assembly'?'transit.bus_stop.platform':
  item.code==='traffic_control.signal.assembly'?'traffic_control.signal.pole':item.code
 const size=building?item.options.widthMm:root.ATLAS.items[footprint].design.dimensions[entrance?1:0]
 const reach=options.reach??350
 // During a drag the probe is the centre of a fixed rectangle. Re-fitting
 // each direction shifts the building anchor by half the forecourt depth
 // and can swap the width and depth allowed for the building body.
 const fits=building&&options.fitAt?[0,90,180,270].map(angle=>options.fitAt(angle)):null
 const map=mapEdges(item,objects,size/2,fits)
 const choices=[]
 for(const e of map.edges){
  const {u,v,target,offset,d,sign,side,paved,span}=e
  const pose=fits?.[side].entry??item
  const front=building?root.AtlasAccess.front(pose.options)+sign*(pose.position[v]-p[v]):0
  const gap=d-front
  const limit=building?(paved?4200:map.bounded?36000:12000):paved?2000:6200
  if(gap>limit||building&&gap < -reach)continue
  const track=paved&&run&&run.axis!=null?run.axis:u
  const aligned=building||facing&&!paved?turn(side*90,readByDrivers.has(item.code)?-90:0):turn(previous,(previous/90%2===(entrance?1-track:track))?0:90)
  let score=Math.max(0,gap)+offset*2+(1-e.overlap/(2*span))*400
  if(building){
   // Do not recommend a frontage that opens through a neighbouring lot.
   if(map.lots.some(b=>b[u]<p[u]+300&&b[u+2]>p[u]-300&&
     (sign>0?b[v]<e.edge&&b[v+2]>p[v]+front:b[v+2]>e.edge&&b[v]<p[v]-front)))continue
   if(paved){
    // A pavement against the chosen street provides the real property edge.
    // A lone square tile is weaker evidence unless the front touches it.
    const box=root.AtlasConstraints.bounds(target),depth=box[v+2]-box[v]
    const backed=map.edges.some(r=>!r.paved&&r.side===side&&Math.abs(r.d-d-depth)<=eps)
    if(!backed&&Math.abs(gap)>reach)score+=2400
   }
  }else if(paved){
   // Single tiles are square. Their drawing rotation does not prove the
   // direction of travel when an actual street runs beside them.
   score+=facing?8000:target.options?.repeat>1?1100:7000
  }
  if(aligned===previous)score-=200
  choices.push({e,aligned,score})
 }
 choices.sort((a,b)=>a.score-b.score||turn(a.aligned,-previous)-turn(b.aligned,-previous)||
   String(a.e.target.instanceId).localeCompare(String(b.e.target.instanceId)))
 const checked=new Map()
 for(const {e,aligned} of choices){
  const {target,u,v,edge,paved,span}=e
  const rotation=entrance?entranceRotation(e,p,size,previous,map):aligned
  if(run){
   const a=rotation%180?1:0,b=1-a,box=run.bounds
   const guide=[box[a],box[a+2]].map(n=>{const q=[...p];q[a]=n;q[2]=run.top;return q})
   return {rotation,targetId:paved?run.host.instanceId:target.instanceId,guide,band:[box[b],box[b+2]],
     label:facing&&!paved?'차도 쪽 정면':'보도와 나란히'}
  }
  if(building){
   if(!checked.has(rotation)){
    const facing=fits?.[e.side].entry??{...item,rotation}
    const snap=reach>0&&root.AtlasAccess.snap(facing,objects,reach)
    const next=snap&&snap.rotation===rotation?{...facing,position:snap.position}:facing
    checked.set(rotation,!root.AtlasConstraints.check(objects,null,next))
   }
   if(!checked.get(rotation))continue
  }
  const z=target.position[2]+(paved?target.options?.walkHeightMm??150:0)
  const guide=[Math.max(e.lo,p[u]-span),Math.min(e.hi,p[u]+span)].map(n=>{
   const q=[0,0,z];q[u]=n;q[v]=edge
   return q
  })
  const label=building?(paved?'보도 쪽 정면':map.bounded?'블록 경계 쪽 정면':'차도 쪽 정면'):
    (paved?'보도와 나란히':readByDrivers.has(item.code)?'오는 차를 마주 보게':facing?'차도 쪽 정면':'차도와 나란히')
  return {rotation,targetId:target.instanceId,guide,label}
 }
 return null
}
root.AtlasFrontage={orient,supports}
})(globalThis)
