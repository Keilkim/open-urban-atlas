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

// Rectangles are [minX,minY,maxX,maxY]. Exact edge contact has zero area.
function rect([x,y],w,d){
  return [x-w/2,y-d/2,x+w/2,y+d/2]
}
function bounds(o){
  const opt=o.options||{},m=meta(o)
  let [w,d]=m?.design?.dimensions||[0,0]
  if(o.code===ROAD){w=opt.lengthMm??7200*repeat(o);d=width(o)}
  else if(o.code===JUNCTION){w=d=width(o)+30000}
  else if(o.code===PAVING){w=3000*repeat(o);d=3000}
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
const padded=(b,p)=>[b[0]-p,b[1]-p,b[2]+p,b[3]+p]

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
function junctionArea(j,b){
  const h=width(j)/2,end=h+15000,p=j.position,style=j.options?.cornerStyle||'round'
  // The four plateau blocks can hold buildings. Count the two crossing
  // strips once and add only the asphalt outside each corner return.
  let total=area(b,rect(p,2*h,2*end))+area(b,rect(p,2*end,2*h))-area(b,rect(p,2*h,2*h))
  if(style==='square')return total
  const r=j.options?.cornerRadiusMm||1800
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
function check(objects,before,after){
  if(!after||!building(after)&&!ground(after))return null
  const movingBuilding=building(after)
  // A strip placed or widened with the inspector bypasses the single-tile
  // brush. Do not stack the new cells over a neighbour or the carriageway.
  // A new road may still cut through paving to form a junction.
  const extending=after.code===PAVING&&repeat(after)>repeat(before||{})
  const box=extending&&bounds(after)
  const old=extending&&before&&bounds(before)
  if(extending)for(const other of objects){
    if(other.instanceId===after.instanceId||other.code!==PAVING&&!street(other)||!sameLevel(other,after))continue
    if(occupied(other,box)>(old?occupied(other,old):0)+.001)
      return fail(other,label(other)+'와 겹쳐 바닥을 더 늘릴 수 없습니다.')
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
  return null
}

const branch=o=>fail(o,label(o)+'와 연결된 구간입니다. 분기나 폭이 다른 구간을 분리한 뒤 차도 폭을 바꾸세요.')
const movable=code=>!!global.AtlasKits?.items[code]||/^(people\.|street_furniture\.|landscape\.|sidewalk\.tactile\.|transit\.bus_stop\.|transit\.subway_|traffic_control\.signal\.|micro_detail\.|drainage\.)/.test(code)||
  ['traffic_control.sign','signage.wayfinding','utility.pole','utility.cabinet','utility.hydrant','transit.taxi_stand'].includes(code)

function planWidth(objects,before,after){
  const blocked=check(objects,before,after)
  if(blocked)return blocked
  const changes=[copy(after)]
  if(!before||width(before)===width(after))return {changes}
  const others=objects.filter(o=>o.instanceId!==after.instanceId)
  if(after.code===JUNCTION){
    // Moving an exit would require lengthening the entire adjoining arm.
    for(const o of others)if(o.code===ROAD&&sameLevel(before,o)){
      const b=padded(bounds(o),EPS)
      if(junctionArea(before,b)>0||junctionArea(after,b)>0)return branch(o)
    }
    return {changes}
  }
  if(after.code!==ROAD)return {changes}
  const u=along(before),v=1-u,center=before.position[v],half=width(before)/2
  const shift=width(after)/2-half
  const initial=bounds(before)
  let lo=initial[u],hi=initial[u+2]
  const roads=others.filter(o=>street(o)&&sameLevel(o,before))
  const follow=roads.filter(o=>o.code===ROAD&&along(o)===u&&near(o.position[v],center))
  const connected=new Set()
  // Grow a single contiguous, collinear, constant-width chain in either
  // direction. Do not infer which exit a branch or an overlapping road owns.
  let grew
  do{
    grew=false
    for(const o of follow){
      if(connected.has(o))continue
      const b=bounds(o)
      if(b[u]>hi+EPS||b[u+2]<lo-EPS)continue
      if(width(o)!==width(before)||!(near(b[u],hi)||near(b[u+2],lo)))return branch(o)
      lo=Math.min(lo,b[u]);hi=Math.max(hi,b[u+2])
      connected.add(o)
      const next=copy(o)
      next.options.roadWidthMm=width(after)
      changes.push(next)
      grew=true
    }
  }while(grew)
  const fixedRoads=roads.filter(o=>!connected.has(o))
  const corridor=[]
  corridor[u]=lo;corridor[u+2]=hi
  corridor[v]=center-Math.max(half,width(after)/2)
  corridor[v+2]=center+Math.max(half,width(after)/2)
  for(const o of fixedRoads)if(occupied(o,padded(corridor,EPS))>0)return branch(o)

  const moved=new Map(),tiles=[]
  const inRange=x=>x>=lo-EPS&&x<=hi+EPS
  function move(o,side){
    const next=copy(o)
    next.position[v]+=side*shift
    moved.set(o,next)
    changes.push(next)
  }
  for(const o of others){
    const d=o.position[v]-center,side=Math.sign(d)
    if(crossing(o)&&along(o)===u&&near(d,0)&&inRange(o.position[u])&&sameLevel(o,before)){
      const next=copy(o)
      next.options.roadWidthMm=width(after)
      changes.push(next)
    }else if(o.code===RAMP&&along(o)===u&&inRange(o.position[u])&&near(Math.abs(d),half+1050)){
      const low=[0,270].includes(o.rotation||0)?1:-1
      if(low===-side)move(o,side)
    }else if(o.code===PAVING||o.code==='sidewalk.border'||/^curb\.(straight|transition)\./.test(o.code)){
      const b=bounds(o)
      if(overlap(b,corridor,u)<=0)continue
      const inner=side>0?b[v]:b[v+2],outer=side>0?b[v+2]:b[v]
      if(o.code===PAVING)tiles.push({o,b,side,inner,outer})
      else if(near(inner,center+side*half))move(o,side)
    }
  }
  // Parallel rows touching the outside of a moved pavement follow it too.
  // This keeps a two-tile-deep sidewalk from folding into its own second row.
  tiles.sort((a,b)=>Math.abs(a.inner-center)-Math.abs(b.inner-center))
  const attached=[]
  for(const tile of tiles){
    const {o,b,inner,side}=tile
    if(near(inner,center+side*half)||attached.some(t=>t.side===side&&near(t.outer,inner)&&overlap(t.b,b,u)>0)){
      move(o,side)
      attached.push(tile)
    }
  }
  for(const o of others)if(movable(o.code)){
    const support=attached.find(({b})=>o.position[0]>=b[0]&&o.position[0]<=b[2]&&o.position[1]>=b[1]&&o.position[1]<=b[3])
    if(support)move(o,support.side)
  }
  const previous=new Map(others.map(o=>[o.instanceId,o]))
  for(const next of changes.slice(1)){
    const issue=check(objects,previous.get(next.instanceId),next)
    if(issue)return issue
  }
  // A shared pavement cannot be assigned to either of two roads implicitly.
  for(const {o,b} of attached){
    const dest=bounds(moved.get(o))
    for(const other of fixedRoads)
      if(occupied(other,padded(b,EPS))>0||occupied(other,dest)>0)return branch(other)
    for(const tile of tiles)
      if(!moved.has(tile.o)&&area(tile.b,dest)>area(tile.b,b))return branch(tile.o)
  }
  return {changes}
}

global.AtlasConstraints={check,planWidth,bounds,occupied,isBuilding:building,isFixture:movable}
if(typeof module!=='undefined'&&module.exports)module.exports=global.AtlasConstraints
})(typeof window!=='undefined'?window:globalThis)
