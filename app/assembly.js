// Determine the group at pointer-down. Each frame transforms those original
// anchors, so passing another sidewalk mid-drag cannot capture its furniture.
(function(root){
'use strict'
const ROAD='road.straight',PAVING='sidewalk.paving',JUNCTION='road.intersection.four_way'
const CROSS='crossing.assembly',RAMP='curb.ramp',EPS=10
const crossing=code=>code===CROSS||code==='crossing.zebra'||!!root.AtlasOverpass?.supports(code)
const width=o=>o.options?.roadWidthMm||7200
const z=o=>o.position[2]||0
const near=(a,b)=>Math.abs(a-b)<=EPS
const hub=o=>o.code===JUNCTION||!!root.AtlasRoundabout?.is(o)
const linked=o=>o.code===ROAD||o.code===PAVING||hub(o)||o.code==='road.alley'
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
  // All pieces of the street go. The sidewalks along the streets across it stay.
  const Runs=root.AtlasStreetRuns,line=Runs?.chain(objects,road)||[road],joined=Runs?.read(objects,road)
  for(const o of line)ids.add(o.instanceId)
  const u=road.rotation%180?1:0,v=1-u
  const rows=[],stays=o=>!!joined?.stays.has(o.instanceId)
  // Each part of the street has the kerbs of its own width.
  const parts=(Runs?.parts(line)||[line]).map(part=>({mid:part[0].position[v],h:width(part[0])/2,deck:Runs?.ground(part)||bounds(road)}))
  for(const {mid,h,deck} of parts)for(const o of objects){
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
      // A lot stays where it is, with the houses on it. The street cuts it or runs
      // beside it, whichever strips it is stored in. See follow() in plotedges.js.
      if(o.options?.site||stays(o))continue
      const b=bounds(o)
      if(!overlap(b,deck,u))continue
      const inner=side>0?b[v]:b[v+2],outer=side>0?b[v+2]:b[v]
      if(code===PAVING)rows.push({o,b,side,inner,outer,off:Math.abs(inner-mid),touches:near(inner,mid+side*h)})
      else if(near(inner,mid+side*h))ids.add(o.instanceId)
    }
  }
  // Follow a second paving row only across an actual shared edge, never
  // along a loose extension beyond the selected road's two ends.
  const attached=[],groups=new Set()
  rows.sort((a,b)=>a.off-b.off)
  for(const row of rows){
    const {o,b,inner,side}=row
    if(!row.touches&&!attached.some(t=>t.side===side&&near(t.outer,inner)&&overlap(t.b,b,u)))continue
    ids.add(o.instanceId)
    attached.push(row)
    if(o.options?.pavingGroup)groups.add(o.options.pavingGroup)
  }
  const tiles=attached.map(t=>t.b),take=o=>{ids.add(o.instanceId);tiles.push(bounds(o))}
  for(const o of objects)if(joined?.goes.has(o.instanceId)&&!ids.has(o.instanceId))take(o)
  // A grouped strip can extend beyond this road. Include the entire stroke
  // after resolving contacts so its far end never captures unrelated rows.
  // Of one that turns into another street only the strips along this one go.
  if(groups.size){
    const cells=objects.filter(o=>o.code===PAVING&&groups.has(o.options?.pavingGroup)&&!o.options.site)
    const turning=new Set(cells.filter(stays).map(o=>o.options.pavingGroup))
    for(const o of cells)if(!ids.has(o.instanceId)&&!stays(o)&&
      (!turning.has(o.options.pavingGroup)||attached.some(t=>overlap(t.b,bounds(o),v))))take(o)
    includeRamps(objects,ids)
  }
  return tiles
}

function pavingGroup(objects,item){
  if(item?.code!==PAVING||!item.options?.pavingGroup)return []
  return objects.filter(o=>o.code===PAVING&&!!o.options.site===!!item.options.site&&o.options.pavingGroup===item.options.pavingGroup)
}
// People on a deck travel with the bridge, never with the ground below it.
function members(objects,before){
  const ids=grounded(objects,before),L=root.AtlasLevels
  if(L)for(const o of objects)if(L.has(o))for(const {instanceId} of L.riders(objects,o)){
    if(ids.has(o.instanceId))ids.add(instanceId)
    else if(instanceId!==before.instanceId)ids.delete(instanceId)
  }
  return ids
}
function grounded(objects,before){
  const ids=new Set([before.instanceId])
  if(!linked(before))return ids
  const rules=root.AtlasConstraints,junction=hub(before)
  const line=before.code===ROAD&&root.AtlasStreetRuns?.chain(objects,before)||[before]
  for(const road of line)for(const item of rules.trafficOn(objects,road))ids.add(item.instanceId)
  if(before.code==='road.alley')return ids
  const group=pavingGroup(objects,before)
  for(const tile of group)ids.add(tile.instanceId)
  const tiles=before.code===ROAD?roadMembers(objects,before,ids):group.length?group.map(rules.bounds):[rules.bounds(before)]
  if(!tiles.length)return ids
  // What stands on a walk or a street across a lot does not belong to the lot.
  const above=before.options?.site?objects.filter(o=>o.code===ROAD||o.code===PAVING&&!o.options.site).map(rules.bounds):[]
  if(before.code===PAVING)includeRamps(objects,ids)
  // A junction's square also contains its carriageway and private lots.
  const lots=junction?objects.filter(rules.isBuilding).map(rules.bounds):[]
  // A car parked on a lot stays where it is, unless the lot stands above the street.
  const G=root.AtlasGround,parked=G?.raised(before)?o=>o.code.startsWith('vehicle.')&&!o.options?.mount:()=>false
  for(const o of objects){
    if(!rules.isFixture(o.code)&&!parked(o)||!tiles.some(b=>contains(b,o.position))||above.some(b=>contains(b,o.position)))continue
    if(junction){
      const support=G?.support(before,o.position)
      if(!support||support.priority<2||lots.some(b=>contains(b,o.position)))continue
    }
    ids.add(o.instanceId)
  }
  // A building goes with the lot that carries most of it, like the trees do.
  if(before.options?.site)for(const o of objects)if(rules.isBuilding(o)){
    const b=rules.bounds(o),half=(b[2]-b[0])*(b[3]-b[1])/2
    const carried=tiles.reduce((sum,t)=>sum+(overlap(t,b,0)&&overlap(t,b,1)?
      (Math.min(t[2],b[2])-Math.max(t[0],b[0]))*(Math.min(t[3],b[3])-Math.max(t[1],b[1])):0),0)
    if(carried>half)ids.add(o.instanceId)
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

// `join` lets a lot that is dropped on other lots become one with them.
function plan(objects,before,after,memberIds,{join=false}={}){
  const rules=root.AtlasConstraints
  if(!before||!linked(before)&&!root.AtlasLevels?.has(before)||before.code!==after.code||before.instanceId!==after.instanceId||
    before.options?.lengthMm!==after.options?.lengthMm||
    (before.options?.repeat||1)!==(after.options?.repeat||1)||
    (!memberIds&&before.rotation===after.rotation&&before.position.every((n,i)=>n===after.position[i]))){
    // A curve takes the place of trees and benches as every other street does.
    return rules.check(objects,before,after)||after.code==='road.curve'&&rules.roadsideIssue(objects,[after])||{changes:[after]}
  }
  const ids=memberIds||members(objects,before)
  // Check lots member by member. Street fixtures need the group's final
  // geometry because their own street can move with them.
  const site=before.options?.site,around=objects.filter(o=>!ids.has(o.instanceId))
  const lots=(site?around:objects).filter(rules.isBuilding)
  const blocked=rules.check(lots,before,after)
  if(blocked)return blocked
  const changes=[after]
  const turn=((after.rotation||0)-(before.rotation||0)+360)%360
  const boxes=hub(before)?lots.map(rules.bounds):[]
  const translated=before.position[0]!==after.position[0]||before.position[1]!==after.position[1]
  const v=before.rotation%180?0:1
  const offset=before.code===ROAD?(width(after)-width(before))/2:0
  for(const o of objects){
    if(o.instanceId===before.instanceId||!ids.has(o.instanceId)||rules.isBuilding(o)&&!site)continue
    const xy=[o.position[0]-before.position[0],o.position[1]-before.position[1]]
    if(boxes.length&&!translated&&turn&&crossesLot(o,xy,before.position,boxes,lots))continue
    const options={...o.options}
    // Apply a snap-induced change of carriageway width in the old plane
    // before rotating. The crossing stays on the centreline of the deck.
    if(crossing(o.code)){
      if(width(before)!==width(after))options.roadWidthMm=width(after)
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
        const name=rules.nameOf(o)
        return {message:'함께 옮길 '+rules.josa(name,'가','이')+' 건물과 겹쳐요. 조금 덜 옮겨 보세요.',
          blockerId:lots[index].instanceId}
      }
    }
    const next={...o,position,options,rotation:((o.rotation||0)+turn)%360}
    const house=rules.isBuilding(o),issue=rules.check(house?around:lots,o,next)
    if(issue&&house){
      const hit=around.find(t=>t.instanceId===issue.blockerId)
      const name=rules.nameOf(o),other=hit?rules.nameOf(hit):'물체',what=hit&&other!==name?other:'다른 '+other
      return {...issue,message:'대지 위 '+rules.josa(name,'가','이')+' '+what+'에 닿아요. 조금 덜 옮겨 보세요.'}
    }
    if(issue)return issue
    changes.push(next)
  }
  let joined=null
  if(before.code===PAVING&&(before.options.pavingGroup||before.options.site)){
    // Streets and walks cut a lot. Two lots on the same ground are one lot.
    const tiles=site?changes.filter(o=>o.code===PAVING&&o.options.site):[]
    const hosts=site?root.AtlasPlots.hosts(tiles.map(rules.bounds),around,z(after)):[]
    if(hosts.length&&!join)return {message:'옆 대지에 닿았어요. 끌어서 겹치면 하나로 합쳐져요.',blockerId:hosts[0].instanceId}
    if(hosts.length)joined=hosts
    for(const item of changes){
      if(item.code!==PAVING||item.options.site)continue
      const issue=rules.check(around,null,item,{from:objects.find(o=>o.instanceId===item.instanceId)})
      if(issue)return issue
    }
  }
  const issue=rules.roadsideIssue(joined?objects.filter(o=>ids.has(o.instanceId)||!root.AtlasPlots.isLot(o)):objects,changes)
  return issue||(joined?{changes,lots:joined}:{changes})
}

root.AtlasAssembly={members,plan,pavingGroup}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasAssembly
})(globalThis)
