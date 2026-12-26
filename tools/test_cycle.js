// node tools/test_cycle.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','kits','striping','contacts','constraints','ground','snapping','frontage',
 'alignment','assembly','modulepath','modulerow','modules','paving','slabs'])require('../app/'+file)
const {orient}=AtlasFrontage,{bike,bikeMarks}=AtlasModuleRow
const trench='drainage.trench',rack='street_furniture.bike_rack',walk='sidewalk.paving'
const item=(id,code,x,y,r=0,z=0,options={})=>R.create(id,code,x,y,r,z,options)
for(const angle of [0,90,180,270]){
 const pose=o=>({...o,position:R.rot(o.position,angle),rotation:(o.rotation+angle)%360})
 const road=pose(item('street','road.straight',0,0,0,0,{repeat:5}))
 // A vertical stroke made of square paving cells can have horizontal grout.
 const strip=Array.from({length:7},(_,i)=>pose(item('p'+i,walk,3000*(i-3),5100,90,0,{pavingGroup:'bank'})))
 const scene=[road,...strip]
 const group=AtlasSnap.walkRun(R.rot([1450,5100,150],angle),scene)
 assert.equal(group.axis,angle%180?1:0)
 assert.equal(group.bounds[group.axis+2]-group.bounds[group.axis],21000)
 for(const code of [trench,rack,'kit.bike',bike]){
  const asset=pose(item('new',code,1507,5000,90,150))
  const face=orient(asset,scene)
  assert.equal(face.rotation%180,angle%180)
  if(code===rack||code==='kit.bike')assert.equal(face.rotation,(angle+180)%360)
  assert.equal(orient(asset,strip).rotation%180,angle%180)
  assert.equal(orient({...asset,options:{directionLocked:true}},scene),null)
 }
 const path=Array.from({length:10},(_,i)=>pose(item('s'+i,bike,-21600+i*4800,5100,0,150)))
 assert.deepEqual([...bikeMarks([...path].reverse())],['s0','s4','s8'])
 assert.deepEqual([...bikeMarks(path.filter(o=>o.instanceId!=='s3'))],['s0','s4','s8'])
 assert.deepEqual([...bikeMarks(path.filter(o=>o.instanceId!=='s5'))],['s0','s4','s6'])
 const end=path.at(-1)
 for(const reach of [180,920]){
  const next=pose(item('new',bike,24400,5750,0,150))
  const joined=AtlasModules.join(next,path,reach)
  assert.deepEqual(joined.position,R.rot([26400,5100,150],angle))
  assert.equal(joined.rotation,angle)
  assert.equal(AtlasModuleRow.plan(path,{...next,...joined}).issue,null)
  assert.equal(AtlasModules.join({...next,position:[...end.position]},path,reach).targetId,end.instanceId)
 }
 const lane=pose(item('lane',bike,0,1800,180))
 const cyclist=pose(item('rider','vehicle.bicycle',1000,2200))
 const facing=orient(cyclist,[road,lane])
 assert.equal(facing.rotation,(angle+180)%360)
 assert.deepEqual(facing.position,R.rot([1000,1800,0],angle))
 const drain=pose(item('drain',trench,0,3280,0))
 assert.equal(orient({...drain,rotation:(angle+90)%360},scene).rotation%180,angle%180)
 assert(AtlasAssembly.members([...scene,drain],road).has('drain'))
 const laid=AtlasModuleRow.plan(scene,path[4],path[6].position,AtlasGround.context(scene))
 assert.deepEqual(laid.items.map(o=>o.options.repeat),[3])
 assert(laid.items.every(o=>o.position[2]===150))
 const edge=AtlasPaving.roadEdge(strip[3],scene)
 assert.equal(edge.side,1)
 assert.equal(edge.road,road)
 assert.equal(AtlasPaving.roadEdge(strip[3],strip),undefined)
 const asset=pose(item('new','drawing.custom',1520,5000,0,150,{widthMm:2800,depthMm:2500}))
 assert.equal(AtlasAlignment.resolve(asset,strip,100,220),null)
}
console.log('PASS · directional paving, smart rack and trench, cycle lane joins, markings, elevation and manual lock')
