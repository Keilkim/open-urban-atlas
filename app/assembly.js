// Determine the group at pointer-down. Each frame transforms those original
// anchors, so passing another sidewalk mid-drag cannot capture its furniture.
(function(root){
'use strict'
const ROAD='road.straight',PAVING='sidewalk.paving',JUNCTION='road.intersection.four_way'
const CROSS='crossing.assembly',RAMP='curb.ramp',EPS=10
const crossing=code=>code===CROSS||code==='crossing.zebra'
const width=o=>o.options?.roadWidthMm||7200
const z=o=>o.position[2]||0
const near=(a,b)=>Math.abs(a-b)<=EPS
const linked=o=>o.code===ROAD||o.code===PAVING||o.code===JUNCTION||o.code==='road.alley'
const contains=(b,[x,y])=>x>=b[0]&&x<=b[2]&&y>=b[1]&&y<=b[3]
const overlap=(a,b,i)=>Math.min(a[i+2],b[i+2])>Math.max(a[i],b[i])
const edge=code=>code==='sidewalk.border'||/^curb\.(straight|transition)\./.test(code)

// A manual lowering belongs to the pavement carrying its centre.
function includeRamps(objects,ids){
  if(!objects.some(o=>o.code===RAMP))return
  for(const [id,pad] of root.AtlasGround.context(objects).ramps)if(ids.has(pad.id))ids.add(id)
}

function roadMembers(objects,road,ids){
  const {bounds}=root.AtlasConstraints
  const deck=bounds(road),u=road.rotation%180?1:0,v=1-u,mid=road.position[v],h=width(road)/2
  const rows=[]
  for(const o of objects){
    const code=o.code,p=o.position
    const d=p[v]-mid,side=Math.sign(d)
    if(crossing(code)||code===RAMP){
      // A crossing is centred on this deck. A ramp's low end faces it
      // across a 300 mm curb. Neither can bind to a perpendicular road.
      if((o.rotation-road.rotation)%180||!near(z(o),z(road))||p[u]<deck[u]-EPS||p[u]>deck[u+2]+EPS)continue
      if(crossing(code)){
        if(near(d,0))ids.add(o.instanceId)
      }else{
        const low=[0,270].includes(o.rotation||0)?1:-1
        if(low===-side&&near(Math.abs(d),h+1050))ids.add(o.instanceId)
      }
    }else if(code==='drainage.trench'){
      if((o.rotation-road.rotation)%180===0&&near(z(o),z(road))&&contains(deck,p))ids.add(o.instanceId)
    }else if(code===PAVING||edge(code)){
      const b=bounds(o)
      if(!overlap(b,deck,u))continue
      const inner=side>0?b[v]:b[v+2],outer=side>0?b[v+2]:b[v]
      if(code===PAVING)rows.push({o,b,side,inner,outer})
      else if(near(inner,mid+side*h))ids.add(o.instanceId)
    }
  }
  // Follow a second paving row only across an actual shared edge, never
  // along a loose extension beyond the selected road's two ends.
  const attached=[],groups=new Set()
  rows.sort((a,b)=>Math.abs(a.inner-mid)-Math.abs(b.inner-mid))
  for(const row of rows){
    const {o,b,inner,side}=row
    if(!near(inner,mid+side*h)&&!attached.some(t=>t.side===side&&near(t.outer,inner)&&overlap(t.b,b,u)))continue
    ids.add(o.instanceId)
    attached.push(row)
    if(o.options?.pavingGroup&&!o.options.site)groups.add(o.options.pavingGroup)
  }
  const tiles=attached.map(t=>t.b)
  // A grouped strip can extend beyond this road. Include the entire stroke
  // after resolving contacts so its far end never captures unrelated rows.
  if(groups.size){
    for(const o of objects){
      if(o.code!==PAVING||!groups.has(o.options?.pavingGroup)||o.options.site||ids.has(o.instanceId))continue
      ids.add(o.instanceId)
      tiles.push(bounds(o))
    }
    includeRamps(objects,ids)
  }
  return tiles
}

function pavingGroup(objects,item){
  if(item?.code!==PAVING||!item.options?.pavingGroup)return []
  return objects.filter(o=>o.code===PAVING&&!!o.options.site===!!item.options.site&&o.options.pavingGroup===item.options.pavingGroup)
}
function members(objects,before){
  const ids=new Set([before.instanceId])
  if(!linked(before))return ids
  const rules=root.AtlasConstraints,junction=before.code===JUNCTION
  for(const item of rules.trafficOn(objects,before))ids.add(item.instanceId)
  if(before.code==='road.alley')return ids
  const group=pavingGroup(objects,before)
  for(const tile of group)ids.add(tile.instanceId)
  const tiles=before.code===ROAD?roadMembers(objects,before,ids):group.length?group.map(rules.bounds):[rules.bounds(before)]
  if(!tiles.length)return ids
  if(before.code===PAVING)includeRamps(objects,ids)
  // A junction's square also contains its carriageway and private lots.
  const lots=junction?objects.filter(rules.isBuilding).map(rules.bounds):[]
  for(const o of objects){
    if(!rules.isFixture(o.code)||!tiles.some(b=>contains(b,o.position)))continue
    if(junction){
      const support=root.AtlasGround?.support(before,o.position)
      if(!support||support.priority<2||lots.some(b=>contains(b,o.position)))continue
    }
    ids.add(o.instanceId)
  }
  return ids
}

// Test the entire orbit for every quarter-turn, including turns from a
// previously rotated scene. Otherwise the group would lose a fixture each
// time its centre disappeared under a building or its private forecourt.
function crossesLot(item,xy,pivot,boxes,lots){
  for(const angle of [0,90,180,270]){
    const [x,y]=root.Recipes.rot(xy,angle)
    const position=[pivot[0]+x,pivot[1]+y,z(item)]
    if(boxes.some(b=>contains(b,position)))return true
    // The anchor may clear a facade while the base still cuts through it.
    // Leave that fixture fixed for the full orbit, including the first turn.
    if(root.AtlasConstraints.isFixture(item.code)&&
      root.AtlasConstraints.check(lots,item,{...item,position,rotation:(item.rotation+angle)%360}))return true
  }
  return false
}

function plan(objects,before,after,memberIds){
  const rules=root.AtlasConstraints
  if(!before||!linked(before)||before.code!==after.code||before.instanceId!==after.instanceId||
    before.options?.lengthMm!==after.options?.lengthMm||
    (before.options?.repeat||1)!==(after.options?.repeat||1)||
    (!memberIds&&before.rotation===after.rotation&&before.position.every((n,i)=>n===after.position[i]))){
    return rules.check(objects,before,after)||{changes:[after]}
  }
  const ids=memberIds||members(objects,before)
  // Check lots member by member. Street fixtures need the group's final
  // geometry because their own street can move with them.
  const lots=objects.filter(rules.isBuilding)
  const blocked=rules.check(lots,before,after)
  if(blocked)return blocked
  const changes=[after]
  const turn=((after.rotation||0)-(before.rotation||0)+360)%360
  const boxes=before.code===JUNCTION?lots.map(rules.bounds):[]
  const translated=before.position[0]!==after.position[0]||before.position[1]!==after.position[1]
  const v=before.rotation%180?0:1
  const offset=before.code===ROAD?(width(after)-width(before))/2:0
  for(const o of objects){
    if(o.instanceId===before.instanceId||!ids.has(o.instanceId)||rules.isBuilding(o))continue
    const xy=[o.position[0]-before.position[0],o.position[1]-before.position[1]]
    if(boxes.length&&!translated&&turn&&crossesLot(o,xy,before.position,boxes,lots))continue
    const options={...o.options}
    // Apply a snap-induced change of carriageway width in the old plane
    // before rotating. The crossing stays on the centreline of the deck.
    if(crossing(o.code)){
      if(width(o)!==width(after))options.roadWidthMm=width(after)
    }else if(offset&&rules.traffic(o)&&Math.abs(xy[v])<width(before)/2){
      const fit=rules.trafficFit(before,o,width(after))
      if(fit.message)return fit
      xy[v]=fit.offset
    }else if(offset)xy[v]+=Math.sign(xy[v])*offset
    const [x,y]=root.Recipes.rot(xy,turn)
    const position=[after.position[0]+x,after.position[1]+y,z(o)+z(after)-z(before)]
    if(boxes.length&&translated){
      const index=boxes.findIndex(b=>contains(b,position))
      if(index>=0){
        const name=root.ATLAS?.items?.[o.code]?.nameKo||o.code
        return {message:'함께 이동할 '+name+'의 중심이 건물 부지와 겹쳐 사거리를 이동할 수 없습니다.',
          blockerId:lots[index].instanceId}
      }
    }
    const next={...o,position,options,rotation:((o.rotation||0)+turn)%360}
    const issue=rules.check(lots,o,next)
    if(issue)return issue
    changes.push(next)
  }
  if(before.code===PAVING&&(before.options.pavingGroup||before.options.site)){
    const fixed=objects.filter(o=>!ids.has(o.instanceId))
    for(const item of changes){
      if(item.code!==PAVING)continue
      // Legacy sites may be single ungrouped strips. A building can
      // stand on one, but another ground surface cannot occupy it.
      if(item.options.site){
        const box=rules.bounds(item)
        const hit=fixed.find(o=>(o.code===PAVING||o.code.startsWith('road.'))&&
          near(z(o),z(item))&&rules.occupied(o,box)>.001)
        if(hit)return {message:'다른 대지나 보도, 차도와 겹쳐요. 빈 곳으로 옮겨 주세요.',blockerId:hit.instanceId}
        continue
      }
      const issue=rules.check(fixed,null,item)
      if(issue)return issue
    }
  }
  return rules.roadsideIssue(objects,changes)||{changes}
}

root.AtlasAssembly={members,plan,pavingGroup}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasAssembly
})(globalThis)
