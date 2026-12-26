// node tools/test_frontage.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','striping','contacts','lots','access','constraints','plots','ground','frontage'])require('../app/'+name)
const {orient,supports}=AtlasFrontage
const road=(id,x,y,r=0,repeat=5,roadWidthMm=7200)=>R.create(id,'road.straight',x,y,r,0,{repeat,roadWidthMm})
const walk=(id,x,y,r=0,repeat=5)=>R.create(id,'sidewalk.paving',x,y,r,0,{repeat})
const lot=(x,y,r=0,frontage='none')=>R.create('lot','building.commercial',x,y,r,0,AtlasLots.preset('retail',{frontage}))
const pose=(item,r)=>({...item,position:R.rot(item.position,r),rotation:(item.rotation+r)%360})
const around=(distance,repeat)=>[0,90,180,270].map(r=>pose(road('side'+r,0,distance,0,repeat),r))
const stationCodes=['transit.subway_entrance','transit.subway_stairs','transit.subway_elevator']
const linear=['transit.subway_vent','landscape.green_strip']

// Every recommendation is in the world frame, independent of camera and
// insertion order. Never change the caller's pose or initial snap point.
function verify(item,objects,rotation,targetId,options={}){
 const before=JSON.stringify([item,objects,options])
 const result=orient(item,objects,options)
 assert.deepEqual(result,orient(item,[...objects].reverse(),options))
 assert.equal(JSON.stringify([item,objects,options]),before)
 assert(result,JSON.stringify([item,objects]))
 assert.equal(result.rotation,rotation)
 assert.equal(result.targetId,targetId)
 assert.deepEqual(result.guide.map(v=>v.length),[3,3])
 assert(result.guide.flat().every(Number.isFinite))
 assert.notDeepEqual(result.guide[0],result.guide[1])
 assert.match(result.label,/[가-힣]/)
 assert.equal(orient(item,objects,{locked:true}),null)
 return result
}

const block=around(18000,6)
const intersection=R.create('hub',R.junction,0,0,90)
const stationRoad=road('street',0,0),pavement=walk('walk',0,5100,0,8)
const crossing=R.create('cross',R.crossing,-7000,0)
for(const r of [0,90,180,270]){
 const rotate=o=>pose(o,r)
 verify(rotate(lot(0,7000,90)),block,r,'side'+r)
 verify(lot(0,0),block,r,'side'+r,{previous:r})
 verify(rotate(lot(13700,-9700)),[rotate(intersection)],r,'hub')
 const near=rotate(lot(100,-9360,180))
 const objects=[stationRoad,walk('bank',0,-5100)].map(rotate)
 const result=verify(near,objects,r,'bank',{reach:300})
 const snapped=AtlasAccess.snap({...near,rotation:result.rotation},objects,300)
 assert.equal(snapped.rotation,r)
 assert.deepEqual(snapped.position,R.rot([100,-9600,0],r))
 // Draw a 9.6 × 9 m parcel against a pavement. Its 3 m private court is
 // inside the dragged rectangle and shifts the anchor towards the rear.
 const start=R.rot([-4500,-4800,0],r),end=R.rot([4500,4800,0],r)
 const fitAt=angle=>AtlasLots.fit(start,end,R.create('villa','building.villa',0,0,angle,0,AtlasLots.preset('piloti')))
 const probe={...fitAt((r+90)%360).entry,position:[0,0,0]}
 const bank=rotate(walk('front',0,6300))
 const guide=verify(probe,[bank],r,'front',{fitAt,reach:160}).guide
 assert.deepEqual(guide,[R.rot([-4500,4800,150],r),R.rot([4500,4800,150],r)].sort((a,b)=>a[r/90%2]-b[r/90%2]))
 assert.equal(AtlasConstraints.check([bank],null,fitAt(r).entry),null)
 for(const code of ['transit.bus_stop.shelter','transit.bus_stop.assembly','street_furniture.bench',
  'traffic_control.signal.pole','traffic_control.signal.assembly']){
  verify(rotate(R.create('stop',code,0,5100)),[rotate(stationRoad),rotate(pavement)],(r+180)%360,'street')
  verify(rotate(R.create('stop',code,0,-5100)),[rotate(stationRoad)],r,'street')
 }
 // An arm of a lamp and the lettering of a stop look to the street as well.
 for(const code of ['street_furniture.streetlight','transit.bus_stop.sign','transit.bus_stop.display','transit.taxi_stand','street_furniture.bike_rack']){
  verify(rotate(R.create('stop',code,0,5100)),[rotate(stationRoad),rotate(pavement)],(r+180)%360,'street')
  verify(rotate(R.create('stop',code,0,-5100)),[rotate(stationRoad)],r,'street')
 }
 // A traffic sign is read by those who come towards it in the lane beside it.
 {
  const [near,far]=[5100,-5100].map(y=>verify(rotate(R.create('stop','traffic_control.sign',0,y)),[rotate(stationRoad)],
   orient(rotate(R.create('stop','traffic_control.sign',0,y)),[rotate(stationRoad)]).rotation,'street').rotation)
  assert.equal((near-r+360)%180,90)
  assert.equal((near-far+360)%360,180)
 }
 for(const code of stationCodes){
  const asset=rotate(R.create('item',code,0,5100,270))
  verify(asset,[stationRoad,pavement].map(rotate),(r+270)%360,'walk')
  verify(asset,[stationRoad,pavement,crossing].map(rotate),(r+90)%360,'walk')
  verify(rotate(R.create('item',code,0,5500)),[rotate(stationRoad)],(r+90)%360,'street')
 }
 for(const code of linear){
  const asset=rotate(R.create('item',code,0,5100,180))
  verify(asset,[rotate(stationRoad)],(r+180)%360,'street')
 }
}

// A set of four short, unconnected roads does not form a block. A closed
// block can give a direction even far outside the range of a loose road.
assert.equal(orient(lot(0,0),around(30000,1)),null)
assert.equal(orient(lot(0,0),[road('distant',0,30000)]),null)
verify(lot(0,0,90),around(30000,9),90,'side90')
assert.equal(orient(lot(0,0),[road('outside',9000,10000,0,1)]),null)
verify(lot(0,0),[road('partial',4400,9000,0,1)],0,'partial')
const pad=walk('site',0,-4500)
pad.options.site=true
assert.equal(orient(lot(0,0),[pad]),null)
assert.equal(orient(R.create('s',stationCodes[0],0,-4500),[pad]),null)
verify(lot(0,0),[pad,road('opposite',0,11500)],0,'opposite')
const tile=walk('square',-4500,0,0,1)
verify(lot(0,0),[tile,pad],90,'square')
assert.equal(AtlasAccess.snap(lot(0,0,90),[tile,pad],350).targetId,'square')
assert.equal(orient(lot(0,0),[]),null)
assert.equal(orient(R.create('p','people.standing',0,5100),block),null)
assert(!supports(R.create('tree','landscape.tree',0,5100)))

// Use the road edge, not just its centre. Avoid a façade or forecourt that
// would intersect an existing site or overlap the nearer road.
const wide=road('wide',-11200,0,90,4,9600),narrow=road('alley',0,10100,0,4,3000)
verify(lot(0,0),[wide,narrow],90,'wide')
verify(lot(0,0,0,'drive'),[road('close',0,8500),wide],90,'wide')
const blocker={...lot(0,7440),instanceId:'other'}
verify(lot(0,0),[road('hidden',0,14300),road('visible',-16000,0,90),blocker],90,'visible')
verify(lot(0,0),[road('first',0,9000),road('outer',0,16000),walk('opposite',0,10900)],0,'first')
const local=lot(0,0)
verify(local,[local,R.create('lane','road.alley',0,-5800)],180,'lane')
local.options.directionLocked=true
assert.equal(orient(local,[wide,narrow]),null)
verify(local,[wide,narrow],90,'wide',{locked:false})

// The same opening should face an active pedestrian approach in an integral
// junction. Disabling that crossing restores the original parallel direction.
const stairs=R.create('s','transit.subway_stairs',14600,5600,270)
const hub=R.create('j',R.junction,0,0)
verify(stairs,[hub],90,'j')
AtlasGround.editArm(hub,0,{enabled:false})
verify(stairs,[hub],270,'j')
// Vehicle headings agree with the two-way arrows even when the street
// itself was drawn backwards. The sidewalk and crossing core have no lane.
require('../app/roadjoins')
for(const suffix of ['car','taxi','bus','truck','motorcycle','bicycle']){
 const vehicle=(x,y)=>R.create('ride','vehicle.'+suffix,x,y)
 for(const r of [0,90,180,270]){
  const item=pose(vehicle(3100,1450),r)
  for(const direction of [r,(r+180)%360])verify(item,[road('lane',0,0,direction)],r,'lane')
  verify(pose(vehicle(12500,1450),r),[hub],r,'j')
 }
 assert.equal(orient(vehicle(0,0),[stationRoad,road('other',0,0,90)]),null)
 assert.equal(orient(vehicle(0,0),[hub]),null)
 assert.equal(orient(vehicle(0,5100),[stationRoad,pavement]),null)
 assert.equal(orient(vehicle(7200,7200),[hub]),null)
}
const car=R.create('vehicle','vehicle.car',16550,-2977)
verify(car,[road('street',18000,23,90)],90,'street')
car.options.directionLocked=true
assert.equal(orient(car,[road('street',18000,23,90)]),null)
const bend=[road('a',-7200,0,0,3),road('b',0,-7200,90,3)]
assert.equal(orient(R.create('ride','vehicle.bus',-5700,1600),bend),null)
const path=R.create('path','road.lane.bike',-1800,0,90)
verify(path,[road('street',0,0,90)],90,'street')
verify({...path,position:[1800,0,0]},[road('street',0,0,90)],270,'street')
verify(R.create('bike','vehicle.bicycle',-1800,0),[{...path,rotation:270}],270,'path')
assert.equal(orient(path,[walk('walk',-1800,0)]),null)
console.log('PASS · block bounds, four orientations, junctions, approach, isolated pads, constraints and manual override')
