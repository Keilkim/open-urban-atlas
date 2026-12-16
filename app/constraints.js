// Pure plan checks. Coordinates and contact tolerances are in mm. A change
// never writes through to the editor's objects or its undo snapshot.
(function(global){
'use strict'
const ROAD='road.straight',JUNCTION='road.intersection.four_way',CROSS='crossing.assembly'
const PAVING='sidewalk.paving',RAMP='curb.ramp',EPS=10
const solids=new Set(['villa','office','apartment','commercial','house','school','industrial'].map(s=>'building.'+s))
const building=o=>solids.has(o?.code)
const street=o=>o.code.startsWith('road.')
const crossing=o=>o.code===CROSS||o.code==='crossing.zebra'
const ground=o=>street(o)||crossing(o)||o.code.startsWith('curb.')||
  [PAVING,'sidewalk.border','sidewalk.driveway','sidewalk.corner_cut','crossing.raised_deck'].includes(o.code)
const meta=o=>global.ATLAS?.items?.[o.code]
const width=o=>o.options?.roadWidthMm||7200
const repeat=o=>Math.min(12,Math.max(1,Math.trunc(o.options?.repeat)||1))
const along=o=>o.rotation%180?1:0
const near=(x,y)=>Math.abs(x-y)<=EPS
const sameLevel=(a,b)=>near(a.position[2]||0,b.position[2]||0)
const fail=(o,message)=>({message,blockerId:o.instanceId})
const label=o=>(meta(o)?.nameKo||o.code)+' ('+o.instanceId+')'
const copy=o=>({...o,options:{...o.options},position:[...o.position]})
function partCount(objects){
  let count=0
  for(const o of objects){
    const m=meta(o)
    count+=m?.recipeId?(m.layout?.length??global.Recipes.expand(o).parts.length):
      repeat(o)+Number(!!o.options?.guard)+Number(!!o.options?.grate)
  }
  return count
}

// Rectangles are [minX,minY,maxX,maxY]. Exact edge contact has zero area.
function rect([x,y],w,d){
  return [x-w/2,y-d/2,x+w/2,y+d/2]
}
function bounds(o){
  const opt=o.options||{},m=meta(o)
  let [w,d]=m?.design?.dimensions||[0,0]
  if(o.code===ROAD){w=opt.lengthMm??7200*repeat(o);d=width(o)}
  else if(o.code===JUNCTION){w=d=width(o)+30000}
  else if(o.code===PAVING){w=3000*repeat(o);d=opt.walkWidthMm||3000}
  else if(crossing(o)){w=opt.widthMm||3000;d=width(o)}
  else if(o.code===RAMP){w=opt.widthMm||1800;d=1500}
  else {
    w=opt.widthMm||w
    d=opt.depthMm||d
    if(m?.stretchPolicy?.mode==='tile')w*=repeat(o)
  }
  const b=along(o)?rect(o.position,d,w):rect(o.position,w,d)
  // The private court spans the entire frontage. Extend only the edge
  // facing local +Y. The structure and its scene anchor stay in place.
  if(building(o)&&opt.frontDepthMm>0){
    const front=Math.min(12000,opt.frontDepthMm)
    const angle=(((o.rotation||0)%360)+360)%360,axis=1-along(o)
    if(angle===90||angle===180)b[axis]-=front
    else b[axis+2]+=front
  }
  return b
}
const overlap=(a,b,i)=>Math.min(a[i+2],b[i+2])-Math.max(a[i],b[i])
const area=(a,b)=>Math.max(0,overlap(a,b,0))*Math.max(0,overlap(a,b,1))

// Infer ownership from the original plan. An independent move onto or off
// the asphalt changes the next drag, without adding IDs to old scene files.
const traffic=o=>o.code==='road.lane.bike'||o.code.startsWith('vehicle.')
const trafficHost=o=>o.code===ROAD||o.code===JUNCTION||o.code==='road.alley'
function trafficOn(objects,road){
  if(!trafficHost(road))return []
  const box=bounds(road),axis=along(road),hub=road.code===JUNCTION
  const G=global.AtlasGround
  let shaped
  return objects.filter(o=>{
    if(!traffic(o)||o.options?.mount||!sameLevel(road,o))return false
    const p=o.position
    // At a seam, the segment starting here owns the anchor. Two crossing
    // roads only carry traffic aligned to their own direction.
    if(p[0]<box[0]||p[0]>=box[2]||p[1]<box[1]||p[1]>=box[3])return false
    if(!hub&&along(o)!==axis)return false
    if(road.code==='road.alley')return true
    if(!G?.support)return !hub||Math.min(Math.abs(p[0]-road.position[0]),Math.abs(p[1]-road.position[1]))<width(road)/2
    shaped??=road.code===ROAD&&global.AtlasRoadJoins?G.attach(road,G.context(objects)):road
    return G.support(shaped,p)?.priority===1
  })
}
function lostTraffic(objects,removed){
  const attached=trafficOn(objects,removed)
  if(!attached.length)return []
  const remaining=objects.filter(o=>o.instanceId!==removed.instanceId&&trafficHost(o))
  return attached.filter(item=>!remaining.some(host=>{
    if(!sameLevel(item,host)||!contains(bounds(host),item.position))return false
    return host.code!==JUNCTION||global.AtlasGround.support(host,item.position)?.priority===1
  }))
}
// Keep traffic in world space as long as it fits. On a narrower roadway,
// move only what would protrude and never push one lane into another.
function trafficOffset(road,item,mm){
  const v=1-along(item),b=bounds(item),distance=item.position[v]-road.position[v]
  const limit=(mm-(b[v+2]-b[v]))/2
  return Math.sign(distance)*Math.min(Math.abs(distance),Math.max(0,limit))
}
function trafficCollision(objects,changes){
  const moved=changes.filter(traffic)
  if(!moved.length)return null
  const updated=new Map(moved.map(o=>[o.instanceId,o]))
  const original=new Map(objects.filter(traffic).map(o=>[o.instanceId,o]))
  for(const item of moved){
    const prev=original.get(item.instanceId)
    if(!prev)continue
    const b=bounds(item)
    for(const old of original.values()){
      if(old===prev)continue
      const next=updated.get(old.instanceId)||old
      if(!sameLevel(item,next))continue
      if(item.code==='road.lane.bike'&&old.code==='vehicle.bicycle'||old.code==='road.lane.bike'&&item.code==='vehicle.bicycle')continue
      const hit=area(b,bounds(next))
      if(hit>.001&&hit>area(bounds(prev),bounds(old))+.001)
        return fail(old,'차량이나 자전거 통행로가 겹쳐요. 위치를 옮기거나 차도 폭을 늘려 주세요.')
    }
  }
}

// Area of a first-quadrant rectangle inside a quarter disk, or under the
// straight bevel x+y=r. Integrate only the part between the two crossings.
function sector(x1,x2,y1,y2,r,bevel=false){
  const x=Math.max(0,x1),X=Math.min(r,x2),y=Math.max(0,y1),Y=Math.min(r,y2)
  if(x>=X||y>=Y)return 0
  const edge=t=>bevel?r-t:Math.sqrt(Math.max(0,r*r-t*t))
  const integral=t=>bevel?r*t-t*t/2:(t*edge(t)+r*r*Math.asin(t/r))/2
  const a=Math.max(x,Math.min(X,edge(Y))),b=Math.max(a,Math.min(X,edge(y)))
  return (a-x)*(Y-y)+integral(b)-integral(a)-(b-a)*y
}
function radius(j){
  return global.AtlasGround?.cornerRadius?.(j.options)??j.options?.cornerRadiusMm??Math.min(4000,Math.max(1800,width(j)/4))
}
function junctionArea(j,b){
  const h=width(j)/2,end=h+15000,p=j.position,style=j.options?.cornerStyle||'round'
  // The four plateau blocks can hold buildings. Count the two crossing
  // strips once and add only the asphalt outside each corner return.
  let total=area(b,rect(p,2*h,2*end))+area(b,rect(p,2*end,2*h))-area(b,rect(p,2*h,2*h))
  if(style==='square')return total
  const r=radius(j)
  for(const s of [-1,1])for(const t of [-1,1]){
    const x=Math.max(0,s*(b[s>0?0:2]-p[0])-h),X=Math.min(r,s*(b[s>0?2:0]-p[0])-h)
    const y=Math.max(0,t*(b[t>0?1:3]-p[1])-h),Y=Math.min(r,t*(b[t>0?3:1]-p[1])-h)
    if(X<=x||Y<=y)continue
    total+=style==='bevel'?sector(x,X,y,Y,r,true):(X-x)*(Y-y)-sector(r-X,r-x,r-Y,r-y,r)
  }
  return Math.max(0,total)
}
function occupied(o,b){
  if(o.code===JUNCTION)return junctionArea(o,b)
  if(o.code.startsWith('road.intersection.')&&global.Recipes){
    const parts=global.Recipes.expand(o).parts.filter(p=>p.code===ROAD)
    return parts.reduce((sum,p)=>sum+area(bounds(p),b),0)
  }
  if(o.code==='road.curve'){
    // Quarter ring in art/more-ground.js. Reflect the bounding box so
    // the centre of curvature always lies at the lower-left corner.
    const [x,y,X,Y]=bounds(o),r=X-x,angle=(o.rotation||0)%360
    const u=angle===90||angle===180?X-b[2]:b[0]-x
    const v=angle===180||angle===270?Y-b[3]:b[1]-y
    const band=radius=>sector(u,u+b[2]-b[0],v,v+b[3]-b[1],radius)
    return band(r)-band(r-7200)
  }
  return area(bounds(o),b)
}
// Check the installed base. A lamp arm, signal head or tree crown may
// extend above a lane. The platform and signal kits have no catalogue box.
const bases={
  'traffic_control.signal.pole':372,'traffic_control.signal.assembly':372,
  'street_furniture.streetlight':388,'utility.pole':318,
  'landscape.tree':960,'landscape.zelkova':1800,'landscape.plane':1800,
  'landscape.cherry':1500,'landscape.ginkgo':1600,'landscape.sapling':1600
}
// Bollards can deliberately restrict traffic. The existing pedestrian
// conflict warning, like that for drains, must still work at a crossing.
const roadsideCodes=new Set([...Object.keys(bases),'traffic_control.sign','signage.wayfinding',
  'utility.cabinet','utility.hydrant','utility.vent','landscape.tree_guard','landscape.tree_grate',
  'landscape.hedge','landscape.green_strip','street_furniture.bench','street_furniture.fence',
  'street_furniture.bike_rack','street_furniture.bin','street_furniture.planter','street_furniture.shade'])
const roadside=o=>!o.options?.mount&&(!!global.AtlasKits?.items[o.code]||
  o.code.startsWith('transit.')||roadsideCodes.has(o.code))
const carriageway=o=>street(o)&&o.code!=='road.island'&&!o.options?.mount
function base(o){
  if(o.code==='transit.bus_stop.assembly')return bounds({...o,code:'transit.bus_stop.platform'})
  // The shade is anchored at its canopy centre, but has an offset mast.
  // Allow the canopy to overhang the kerb while keeping the foot clear.
  if(o.code==='street_furniture.shade'){
    const [dx,dy]=global.Recipes.rot([-2350,0],o.rotation)
    return rect([o.position[0]+dx,o.position[1]+dy],400,400)
  }
  let d=bases[o.code]
  if(!d)return bounds(o)
  if(o.options?.heightMm&&o.code.startsWith('landscape.'))d*=o.options.heightMm/meta(o).design.dimensions[2]
  d=Math.max(d,o.options?.grate?1600:0,o.options?.guard?1300:0)
  return rect(o.position,d,d)
}
function streetPlan(roads){
  const straight=roads.filter(o=>o.code===ROAD)
  const joins=straight.some(o=>along(o)!==along(straight[0]))&&global.AtlasRoadJoins?.resolve(straight)
  return b=>{
    for(const road of roads){
      if(occupied(road,b)<=.001)continue
      // At a bend the outer corner has been trimmed off both rectangles.
      // Test the point in their overlap nearest the centre of the turn.
      const arcs=joins?.byId?.get(road.instanceId)?.arcs
      if(arcs?.some(a=>a.kind==='bend')){
        const r=bounds(road),u=along(road),v=1-u,dir=road.rotation>=180?-1:1
        const near=(i,s)=>s>0?Math.min(b[i+2],r[i+2]):Math.max(b[i],r[i])
        const x=dir,y=u?-dir:dir,h=width(road)/2
        if(arcs.some(a=>a.kind==='bend'&&global.AtlasRoadJoins.outside({arcs:[a]},
          x*(near(u,a.along*x)-road.position[u]),y*(near(v,a.sign*y)-road.position[v]),h)))continue
      }
      return road
    }
    // The inner fillet of a drawn bend, T or cross lies outside both strips.
    for(const {x,y,sx,sy,r,ids} of joins?.corners||[]){
      if(sx*(b[sx>0?2:0]-x)<=0||sy*(b[sy>0?3:1]-y)<=0)continue
      const dx=r-Math.max(0,sx*(b[sx>0?0:2]-x)),dy=r-Math.max(0,sy*(b[sy>0?1:3]-y))
      if(dx>0&&dy>0&&Math.hypot(dx,dy)>r+.001)return straight.find(o=>o.instanceId===ids[0])
    }
  }
}
const asphalt=objects=>streetPlan(objects.filter(carriageway))
// The renderer clips paving at junctions. Do not use that clipping to
// conceal a misplaced slab, a parallel carriageway or an existing ramp.
function streetOverlap(objects,before,after){
  const paving=after.code===PAVING&&!after.options?.site
  if(!paving&&after.code!==ROAD)return null
  const box=bounds(after),old=before&&bounds(before),u=along(after),v=1-u
  for(const o of objects){
    if(o.instanceId===after.instanceId||!sameLevel(o,after))continue
    if(o.code===ROAD){
      if(!paving&&along(o)!==u)continue
    }else if(!paving&&o.code===PAVING&&!o.options?.site){
      // A perpendicular branch may pass through a bank. A moving street
      // may graze a paving edge, but cannot consume the row's centreline.
      if(before&&(o.position[v]<=box[v]||o.position[v]>=box[v+2]))continue
      if(along(o)!==u&&(repeat(o)>1||o.options?.pavingGroup))continue
    }else if(paving||o.code!==RAMP)continue
    const fixed=bounds(o),hit=area(box,fixed)
    if(hit<=.001||old&&sameLevel(o,before)&&area(old,fixed)+.001>=hit)continue
    if(paving){
      // Existing strips can turn across a road around a fixed sidewalk
      // anchor. The clipped portion is restored on the next rotation.
      const normal=1-along(o)
      if(before&&before.position.every((n,i)=>n===after.position[i])&&along(o)!==u&&
        (after.position[normal]<=fixed[normal]||after.position[normal]>=fixed[normal+2]))continue
      return fail(o,'보도가 차도와 겹쳐요. 차도 가장자리에 맞춰 주세요.')
    }
    if(o.code===RAMP)return fail(o,'차도가 턱낮춤과 겹쳐요. 턱낮춤을 먼저 옮기거나 지워 주세요.')
    if(o.code===PAVING){
      // A lone square has no reliable direction. Only allow a branch
      // through it if the square actually borders the through street.
      if(repeat(o)===1&&!o.options?.pavingGroup&&objects.some(r=>{
        if(r.code!==ROAD||along(r)===u||!sameLevel(o,r))return false
        const b=bounds(r)
        return overlap(b,fixed,v)>0&&overlap(b,box,u)>=-EPS&&near(overlap(b,fixed,u),0)
      }))continue
      return fail(o,'차도가 보도를 덮어요. 보도 옆에 그리거나 보도를 먼저 옮겨 주세요.')
    }
    return fail(o,'나란한 차도가 겹쳐요. 두 길을 떨어뜨리거나 끝을 이어 주세요.')
  }
  return null
}
// Reserve the foot of a tree or pole, not its crown or projecting lights.
// A bench and passengers may use a shelter. A mast cannot pierce it.
const fixedBase=o=>!o.options?.mount&&(Object.hasOwn(bases,o.code)||o.code==='street_furniture.shade')
const stopOrSeat=o=>['transit.bus_stop.assembly','transit.bus_stop.shelter','street_furniture.bench'].includes(o.code)
const obstacle=o=>fixedBase(o)||stopOrSeat(o)
// Compare the actual posts and benches, not the kit's empty space.
// Expanded IDs are stable across moves. Keep the owning record as the
// blocker so the warning can highlight an editable object.
function fixtureParts(o){
  if(obstacle(o))return [o]
  if(global.AtlasKits?.items[o.code])return global.AtlasKits.expand(o).parts.filter(obstacle)
  return []
}
function fixtureOverlap(objects,changes){
  const moving=changes.flatMap(fixtureParts)
  if(!moving.length)return null
  const ids=new Set(changes.map(o=>o.owner||o.instanceId))
  const fixed=[],previous=new Map()
  for(const root of objects){
    if(!obstacle(root)&&!global.AtlasKits?.items[root.code])continue
    const changed=ids.has(root.owner||root.instanceId)
    for(const part of fixtureParts(root)){
      if(changed)previous.set(part.instanceId,part)
      else fixed.push({root,part})
    }
  }
  if(!fixed.length)return null
  for(const next of moving){
    const box=base(next),prev=previous.get(next.instanceId)
    for(const {root,part:other} of fixed){
      if(!fixedBase(next)&&!fixedBase(other))continue
      if(Math.abs(next.position[2]-other.position[2])>200)continue
      const footprint=base(other),hit=area(box,footprint)
      if(hit<=.001||prev&&area(base(prev),footprint)+.001>=hit)continue
      return fail(root,(meta(other)?.nameKo||'시설물')+' 자리에 겹쳐요. 조금 옆에 놓으세요.')
    }
  }
  return null
}
function roadsideIssue(objects,changes){
  const trafficIssue=trafficCollision(objects,changes)
  if(trafficIssue)return trafficIssue
  const collision=fixtureOverlap(objects,changes)
  if(collision)return collision
  // Group moves carry their own bank and ramps. Only compare with surfaces
  // outside the moving group, using the original pose for legacy overlaps.
  if(changes.some(o=>o.code===ROAD||o.code===PAVING)){
    const moved=new Set(changes.map(o=>o.instanceId))
    const fixed=objects.filter(o=>!moved.has(o.instanceId)&&[ROAD,PAVING,RAMP].includes(o.code))
    const previous=new Map(objects.map(o=>[o.instanceId,o]))
    for(const o of changes){
      const issue=streetOverlap(fixed,previous.get(o.instanceId),o)
      if(issue)return issue
    }
  }
  const fixtures=changes.filter(roadside),changedRoads=changes.filter(carriageway)
  if(!fixtures.length&&!changedRoads.length)return null
  const roads=objects.filter(carriageway)
  if(!roads.length&&!changedRoads.length)return null
  const ids=new Set(changes.map(o=>o.instanceId).filter(id=>id!=null))
  if(changedRoads.length)for(const o of objects)if(roadside(o)&&!ids.has(o.instanceId))fixtures.push(o)
  if(!fixtures.length)return null
  const plan=streetPlan(roads.filter(o=>!ids.has(o.instanceId)).concat(changedRoads))
  for(const item of fixtures){
    const b=base(item),road=plan(b)
    if(!road)continue
    // Preserve an old overhang carried with a widening, provided it
    // doesn't grow. New placements still need the whole base off the road.
    if(changedRoads.length){
      const prev=objects.find(o=>o.instanceId===item.instanceId),old=roads.find(o=>o.instanceId===road.instanceId)
      if(prev&&old&&occupied(road,b)>.001&&occupied(road,b)<=occupied(old,base(prev))+.001)continue
    }
    const name=meta(item)?.nameKo||'시설물'
    if(!changes.includes(item)){
      return fail(item,'차도가 '+name+'와 겹쳐요. 시설물을 옮기거나 다른 곳에 그려 주세요.')
    }
    return fail(road,name+' 위치가 차도와 겹쳐요. 보도나 차도 밖에 놓으세요.')
  }
  return null
}
function check(objects,before,after){
  if(!after)return null
  if(before?.code===ROAD&&after.code===ROAD&&(after.options?.lengthMm!==before.options?.lengthMm||repeat(after)!==repeat(before))){
    const axis=along(before),from=bounds(before),to=bounds(after)
    if(to[axis]>from[axis]||to[axis+2]<from[axis+2]){
      for(const item of trafficOn(objects,before)){
        const b=bounds(item)
        if(overlap(b,to,axis)<overlap(b,from,axis)-.001)
          return fail(item,'차도를 줄이면 '+(meta(item)?.nameKo||'차량')+'이 밖에 남아요. 먼저 옮겨 주세요.')
      }
    }
  }
  const conflict=streetOverlap(objects,before,after)
  if(conflict)return conflict
  if(roadside(after))return roadsideIssue(objects,[after])
  if(!building(after)&&!ground(after))return null
  const movingBuilding=building(after)
  // A strip placed or widened with the inspector bypasses the single-tile
  // brush. Do not stack the new cells over a neighbour or the carriageway.
  // A new road may still cut through paving to form a junction.
  const extending=after.code===PAVING&&(!before&&after.options?.pavingGroup||repeat(after)>repeat(before||{}))
  const box=extending&&bounds(after)
  const old=extending&&before&&bounds(before)
  if(extending)for(const other of objects){
    if(other.instanceId===after.instanceId||other.code!==PAVING&&!street(other)||!sameLevel(other,after))continue
    if(occupied(other,box)>(old?occupied(other,old):0)+.001)
      return fail(other,after.options?.pavingGroup&&!before?'보도 묶음이 다른 보도나 차도와 겹쳐요.':label(other)+'와 겹쳐 바닥을 더 늘릴 수 없습니다.')
  }
  if(after.code===PAVING&&after.options?.site)return null
  for(const other of objects){
    if(other.code===PAVING&&other.options?.site)continue
    if(other.instanceId===after.instanceId||!building(other)&&!(movingBuilding&&ground(other)))continue
    const intersection=o=>movingBuilding?occupied(other,bounds(o)):occupied(o,bounds(other))
    const next=intersection(after)
    if(next>0.001&&next>(before?intersection(before):0)+0.001)
      return fail(other,label(other)+'와 겹치는 면적이 늘어납니다. 위치나 크기를 조정하세요.')
  }
  if(carriageway(after)&&(!before||after.options?.lengthMm!==before.options?.lengthMm||repeat(after)!==repeat(before))){
    // Standalone road templates and repeated lane pieces do not pass
    // through the freehand road brush's full surface validation.
    if(!before&&after.code!==ROAD){
      const tile=objects.find(o=>o.options?.mount&&global.AtlasMounts?.walk(o.code)&&occupied(after,bounds(o))>.001)
      if(tile)return fail(tile,'점자블록이 차도와 겹쳐요. 먼저 점자블록을 옮겨 주세요.')
    }
    return roadsideIssue(objects,[after])
  }
  return null
}

const movable=code=>!!global.AtlasKits?.items[code]||/^(people\.|street_furniture\.|landscape\.|sidewalk\.tactile\.|transit\.bus_stop\.|transit\.subway_|traffic_control\.signal\.|micro_detail\.|drainage\.)/.test(code)||
  ['traffic_control.sign','signage.wayfinding','utility.pole','utility.cabinet','utility.hydrant','transit.taxi_stand'].includes(code)

const contains=(b,p)=>p[0]>=b[0]&&p[0]<=b[2]&&p[1]>=b[1]&&p[1]<=b[3]
const fixture=o=>!o.options?.mount&&(movable(o.code)||o.code.startsWith('vehicle.')||o.code===RAMP)
const border=o=>o.code==='sidewalk.border'||/^curb\.(straight|transition)\./.test(o.code)

// Objects translated by the same vector cannot begin to overlap one
// another. Compare a row of buildings only with the groups outside it.
function conflicts(objects,updates,edited){
  const groups=new Map(),houses=[]
  for(const old of objects){
    if(!(building(old)||ground(old))||old.code===PAVING&&old.options?.site)continue
    const next=updates.get(old.instanceId)||old
    const key=edited.has(old.instanceId)?null:next===old?'fixed':
      [next.position[0]-old.position[0],next.position[1]-old.position[1]].join('/')
    if(!groups.has(key))groups.set(key,[])
    groups.get(key).push({old,next})
    if(building(old))houses.push({old,next,key})
  }
  for(const house of houses){
    const b=bounds(house.old),dest=bounds(house.next)
    for(const [key,items] of groups){
      if(key!==null&&house.key===key)continue
      for(const {old,next} of items){
        if(old===house.old)continue
        const hit=occupied(next,dest)
        if(hit>.001&&hit>occupied(old,b)+.001)
          return fail(next,label(house.next)+'을 옮기면 '+label(next)+'와 겹칩니다. 폭을 조금 줄여 보세요.')
      }
    }
  }
}

// All edge coordinates refer to the original scene. The edited rows are
// already in changes. Propagate their signed displacement outwards through
// neighbouring rows and frontages, carrying the entire private courtyard.
// A widening reaches across a small gap only if it would consume that gap.
function reflow(objects,changes,pushes,fixed){
  const updates=new Map(changes.map(o=>[o.instanceId,o]))
  const edited=new Set(updates.keys())
  const bodies=objects.filter(o=>!updates.has(o.instanceId)&&!fixed?.has(o.instanceId)&&(building(o)||o.code===PAVING||border(o)))
    .map(o=>({o,b:bounds(o),offset:[0,0]}))
  const queue=pushes.slice(),moved=[]
  for(const {axis,sign,from,delta,lo,hi,reach=0,source} of queue){
    if(!delta)continue
    const u=1-axis,inner=sign>0?axis:axis+2,outer=sign>0?axis+2:axis
    for(const body of bodies){
      const {o,b,offset}=body
      if(Math.abs(offset[axis])>=Math.abs(delta)||b[u]>=hi||b[u+2]<=lo)continue
      const gap=sign*(b[inner]-from)
      // A site tile can be *under* the building it supports. This is
      // intentional overlap and both representations must travel together.
      const linked=source&&(o.options?.site||source.o.options?.site)&&area(b,source.b)>0
      if(!linked&&(gap < -EPS||gap>Math.max(EPS,reach)&&gap>=sign*delta))continue
      if(!offset[0]&&!offset[1])moved.push(body)
      offset[axis]=delta
      if(!border(o))queue.push({axis,sign,from:b[outer],delta,lo:b[u],hi:b[u+2],source:body})
    }
  }
  for(const {o,offset} of moved){
    const next=copy(o)
    for(const i of [0,1])next.position[i]+=offset[i]
    updates.set(o.instanceId,next)
  }
  for(const o of objects)if(!updates.has(o.instanceId)&&fixture(o)){
    const support=moved.find(({b})=>contains(b,o.position))
    if(!support)continue
    const next=copy(o)
    for(const i of [0,1])next.position[i]+=support.offset[i]
    updates.set(o.instanceId,next)
  }
  // Check the final layout, not the transient overlap with a neighbour's
  // previous position. Never push a building into a second fixed street.
  return conflicts(objects,updates,edited)||{changes:[...updates.values()]}
}

// A perpendicular branch may end at either edge of the selected road.
// Preserve the far ends unless the entire exposed arm would disappear.
function adjustArm(o,center,half,shift){
  const axis=along(o),b=bounds(o),low=b[axis],high=b[axis+2]
  if(low>center+half+EPS||high<center-half-EPS)return
  const limit=global.AtlasGround?.roadLength||{min:100,max:86400}
  const edge=x=>{
    const gap=Math.abs(x-center)-half,side=Math.sign(x-center)
    if(near(gap,0))return x+side*shift
    if(gap>EPS&&gap<=shift+EPS)return center+side*(half+shift+limit.min)
    return x
  }
  const a=edge(low),z=edge(high)
  if(a===low&&z===high)return
  const len=Math.round(z-a)
  if(len<limit.min||len>limit.max)return fail(o,label(o)+'의 연결 길이를 먼저 조정하세요.')
  const next=copy(o)
  next.position[axis]=(a+z)/2
  next.options.lengthMm=len
  delete next.options.repeat
  return next
}
function planWidth(objects,before,after,{section=false}={}){
  const changes=[copy(after)]
  if(!before||width(before)===width(after)||![ROAD,JUNCTION].includes(after.code))
    return check(objects,before,after)||{changes}
  const junction=before.code===JUNCTION
  const half=width(before)/2,shift=width(after)/2-half
  const others=objects.filter(o=>o.instanceId!==before.instanceId)
  const roads=others.filter(o=>o.code===ROAD&&sameLevel(o,before))
  const u=along(before),v=1-u,center=before.position[v],initial=bounds(before)
  const pushes=[],armOffsets=new Map()
  let lo=initial[u],hi=initial[u+2]
  if(junction){
    // Each plateau block translates diagonally with its two kerbs.
    // A growing return can also reach into the innermost property. Give
    // only those lots additional clearance along the two corner axes.
    const reserve=Math.ceil((radius(after)-radius(before))/2)
    if(reserve>0)for(const o of others)if(building(o)){
      const box=bounds(o),sx=Math.sign(o.position[0]-before.position[0]),sy=Math.sign(o.position[1]-before.position[1])
      const dest=box.map((v,i)=>v+(i%2?sy:sx)*shift)
      if(junctionArea(after,dest)<=junctionArea(before,box)+.001)continue
      for(const axis of [0,1]){
        const sign=axis?sy:sx
        pushes.push({axis,sign,delta:sign*(shift+reserve),from:box[sign>0?axis:axis+2],
          lo:box[1-axis],hi:box[3-axis]})
      }
    }
    for(const axis of [0,1])for(const sign of [-1,1]){
      pushes.push({axis,sign,delta:sign*shift,from:before.position[axis]+sign*half,
        lo:initial[1-axis],hi:initial[3-axis],reach:15000})
    }
  }else{
    const follow=section?[]:roads.filter(o=>along(o)===u&&near(o.position[v],center)&&width(o)===width(before))
    const connected=new Set()
    let grew
    do{
      grew=false
      for(const o of follow){
        if(connected.has(o))continue
        const b=bounds(o)
        if(b[u]>hi+EPS||b[u+2]<lo-EPS)continue
        lo=Math.min(lo,b[u]);hi=Math.max(hi,b[u+2])
        connected.add(o)
        const next=copy(o)
        next.options.roadWidthMm=width(after)
        changes.push(next)
        grew=true
      }
    }while(grew)
    for(const sign of [-1,1])pushes.push({axis:v,sign,from:center+sign*half,delta:sign*shift,lo,hi})
    for(const o of others){
      if(along(o)!==u||o.position[u]<lo-EPS||o.position[u]>hi+EPS)continue
      const d=o.position[v]-center,side=Math.sign(d)
      if(crossing(o)&&near(d,0)&&sameLevel(o,before)){
        const next=copy(o)
        next.options.roadWidthMm=width(after)
        changes.push(next)
      }else if(o.code===RAMP&&near(Math.abs(d),half+1050)&&([0,270].includes(o.rotation||0)?1:-1)===-side){
        const next=copy(o)
        next.position[v]+=side*shift
        changes.push(next)
      }
    }
  }
  for(const o of roads){
    const axis=along(o),t=o.position[1-axis]
    if(junction?!near(t,before.position[1-axis]):axis!==v||t<lo-EPS||t>hi+EPS)continue
    const next=adjustArm(o,before.position[axis],half+(junction?15000:0),shift)
    if(!next)continue
    if(next.message)return next
    changes.push(next)
    armOffsets.set(o.instanceId,(next.position[axis]-o.position[axis])*(o.rotation>=180?-1:1))
  }
  // A shorter or longer arm has a different local origin. Keep its markings
  // and attached crossings in world space until the usual mount fit runs.
  for(const o of others){
    const mount=o.options?.mount,dx=armOffsets.get(mount?.id)
    if(!dx||!Number.isFinite(mount.x))continue
    const next=copy(o)
    next.options.mount={...mount,x:mount.x-dx}
    changes.push(next)
  }
  if(shift<0){
    // Connected runs can share one width edit. Use the old run under
    // each anchor, not just the one the user happened to select.
    const edited=new Set(changes.map(o=>o.instanceId))
    for(const host of objects){
      if(!edited.has(host.instanceId)||armOffsets.has(host.instanceId)||!trafficHost(host))continue
      for(const item of trafficOn(objects,host)){
        const axis=1-along(item),offset=trafficOffset(host,item,width(after))
        const value=host.position[axis]+offset
        if(value===item.position[axis])continue
        const next=copy(item)
        next.position[axis]=value
        changes.push(next)
      }
    }
  }
  const block=!junction&&global.AtlasPaving?.fitBlock(objects,before,shift,changes)
  if(block?.message)return block
  const plan=reflow(objects,changes,pushes,block?.fixed)
  if(junction&&plan.changes){
    const moved=new Set(plan.changes.map(o=>o.instanceId))
    for(const o of others)if(!moved.has(o.instanceId)&&fixture(o)&&contains(initial,o.position)){
      const dx=o.position[0]-before.position[0],dy=o.position[1]-before.position[1]
      if(Math.abs(dx)<half||Math.abs(dy)<half)continue
      const next=copy(o)
      next.position[0]+=Math.sign(dx)*shift
      next.position[1]+=Math.sign(dy)*shift
      plan.changes.push(next)
    }
  }
  return plan.changes&&roadsideIssue(objects,plan.changes)||plan
}

// Split in the original world plane, even for a reversed street. The picked
// length retains its ID. All dependent edits settle on a private copy so a
// failed fit or a cancelled preview cannot modify the original document.
function splitWidth(objects,road,a,b,widthMm,ids=[]){
  const G=global.AtlasGround,M=global.AtlasMounts
  const index=objects.findIndex(o=>o.instanceId===road?.instanceId)
  road=objects[index]
  if(road?.code!==ROAD||![a,b].every(Number.isFinite)||!G.allowed(ROAD,'roadWidthMm').includes(widthMm))
    return {message:'구간과 차도 폭을 확인하세요.'}
  if(widthMm===width(road))return {message:'현재와 다른 차도 폭을 고르세요.'}
  const u=along(road),v=1-u,box=bounds(road),start=box[u],end=box[u+2]
  const station=x=>Math.max(start,Math.min(end,start+Math.round(x-start)))
  const lo=station(Math.min(a,b)),hi=station(Math.max(a,b))
  const cuts=[lo,hi].filter(x=>x>start&&x<end)
  if(hi-lo<G.roadLength.min||cuts.some(x=>Math.min(end-x,x-start)<G.roadLength.min))
    return {message:'나뉘는 차도는 각각 10cm 이상이어야 해요.'}
  if(objects.length+cuts.length>3000)return {message:'한 장면에는 물체를 3,000개까지 놓을 수 있습니다.'}
  for(const other of objects)if(other.code===ROAD&&along(other)===v&&sameLevel(road,other)){
    const arm=bounds(other)
    if(overlap(box,arm,v)>=-EPS&&cuts.some(x=>x>=arm[u]-EPS&&x<=arm[u+2]+EPS))
      return fail(other,'교차로를 가로질러 나눌 수 없어요. 교차로 바깥에서 구간을 정하세요.')
  }
  // A return extends beyond the intersecting road's rectangular footprint.
  // Cutting its arc would silently reduce the radius to the remaining stub.
  // The exact tangent is safe. Edge stations are local to the original run.
  const edges=cuts.length&&G.context(objects).network?.byId.get(road.instanceId)?.edges
  if(edges&&cuts.some(x=>{
    const t=(x-road.position[u])*(road.rotation>=180?-1:1)
    return edges.some(edge=>t>edge.from&&t<edge.to)
  }))return fail(road,'코너의 곡선이 잘려요. 구간 양 끝을 차도의 직선 부분에 맞춰 주세요.')
  const runs=[]
  if(widthMm<width(road))for(const item of trafficOn(objects,road)){
    const b=bounds(item)
    if((b[v]<road.position[v]-widthMm/2||b[v+2]>road.position[v]+widthMm/2)&&
       cuts.some(x=>x>b[u]&&x<b[u+2]))
      return fail(item,'차량이나 자전거 통행로가 두 폭에 걸쳐요. 구간 끝을 조금 옮겨 주세요.')
  }
  for(const [x,y,id] of [[start,lo,ids[0]],[lo,hi,road.instanceId],[hi,end,ids[1]]]){
    if(x===y)continue
    if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(id)||runs.some(r=>r.instanceId===id)||
      (x!==lo&&objects.some(o=>o.instanceId===id)))return {message:'차도 구간 ID가 중복되었거나 잘못되었습니다.'}
    const run=copy(road)
    run.instanceId=id
    run.position[u]=(x+y)/2
    run.options.lengthMm=Math.round(y-x)
    delete run.options.repeat
    runs.push(run)
  }
  const split=objects.map(copy)
  split.splice(index,1,...runs)
  if(runs.length>repeat(road)&&partCount(split)>10000)return {message:'장면의 부품 수가 10,000개를 넘습니다.'}
  global.AtlasIntersections?.rebind(objects,split,[road])
  const parts=split.slice(index,index+runs.length)
  const seam=M.splitSupport(split,road,parts)
  if(seam)return seam
  const mid=parts.find(o=>o.instanceId===road.instanceId),after=copy(mid)
  after.options.roadWidthMm=widthMm
  const plan=planWidth(split,mid,after,{section:true})
  if(plan.message)return plan
  const issue=M.surfaceIssue(split,plan.changes)
  if(issue)return issue
  const updates=new Map(plan.changes.map(o=>[o.instanceId,o]))
  const next=split.map(o=>updates.get(o.instanceId)||o)
  const [lost]=global.AtlasSnap.lostCrossings(objects,next)
  if(lost)return fail(lost,'횡단보도가 두 폭에 걸쳐요. 횡단보도 바깥에서 구간을 정하세요.')
  // A slab straddling a cut can move into the unchanged road on the
  // other side. Never introduce new overlaps with that run or its paving.
  const surfaces=split.filter(o=>o.code===PAVING||o.code===ROAD)
    .map(o=>({o,prev:bounds(o),dest:bounds(updates.get(o.instanceId)||o)}))
  for(const {o:old,prev,dest} of surfaces){
    if(!updates.has(old.instanceId))continue
    for(const {o,prev:from,dest:to} of surfaces){
      if(o===old||!sameLevel(old,o)||old.code===ROAD&&o.code===ROAD&&along(o)!==along(old))continue
      const hit=area(dest,to)
      if(hit>.001&&hit>area(prev,from)+.001)
        return fail(o,'차도나 보도가 겹쳐요. 보도 칸의 경계에 맞춰 구간을 조정하세요.')
    }
  }
  G.settleMany(next,[road,...parts,...split.filter(o=>updates.has(o.instanceId)),...plan.changes])
  if(next.length!==split.length)return {message:'연결된 부품을 놓을 공간이 부족해요. 구간이나 폭을 조정하세요.'}
  return {objects:next,selected:mid.instanceId}
}

global.AtlasConstraints={check,planWidth,splitWidth,partCount,reflow,bounds,occupied,asphalt,roadsideIssue,isBuilding:building,isFixture:movable,
  traffic,trafficOn,lostTraffic,trafficOffset}
if(typeof module!=='undefined'&&module.exports)module.exports=global.AtlasConstraints
})(typeof window!=='undefined'?window:globalThis)
