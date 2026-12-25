// node tools/test_mounts.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','kits','avenue','inks','striping','contacts','roadjoins','sidecorners',
 'lots','forecourt','access','ground','constraints','cornercuts','frontage','modulerow',
 'extrude','facility','daylight','civic','civicplans','buildings','mounts','scene','analysis'])require('../app/'+name)
const M=AtlasMounts,G=AtlasGround,signal='traffic_control.signal.',post='utility.pole'
function item(id,code,x=0,y=0,r=0,z=0,options={}){
 const {version,sha256}=ATLAS.items[code]
 return {...R.create(id,code,x,y,r,z,options),version,sha256}
}
function mount(id,code,host,point=host.position,objects=[host],view=45){
 const m=M.contact(code,host,point,view,objects)
 assert.ok(m,code)
 const o=item(id,code,0,0,0,0,{mount:m})
 return Object.assign(o,M.pose(code,m,host,objects.find(o=>o.instanceId===m.end)))
}
const read=objects=>AtlasScene.decode({...ATLAS.scene,objects})
const sapling=item('tree','landscape.sapling',700,800,90,150)
const drain=mount('inlet','drainage.tree_pit',sapling)
assert.deepEqual(drain.position,sapling.position)
assert.deepEqual(read([sapling,drain]).objects,[sapling,drain])
assert.equal(M.accepts(drain.code,item('bench','street_furniture.bench')),false)
const pole=item('pole',signal+'pole',1200,800,270,150)
const devices=['head','button','audible','countdown'].map(c=>mount(c,signal+c,pole))
const objects=[...devices,pole]
for(const turn of [0,90,180,270]){
 pole.rotation=turn
 pole.position=[-2040,2580,200]
 G.settleMany(objects,[pole])
 const standard=R.expand({...pole,code:signal+'assembly'}).parts
 for(const expected of standard){
  const actual=objects.find(o=>o.code===expected.code)
  assert.equal(actual.rotation,turn)
  assert.deepEqual(actual.position,expected.position)
 }
 assert.deepEqual(read(objects).objects,objects)
 assert.equal(AtlasAnalysis.build(read(objects)).edges.filter(e=>e.type==='attached').length,4)
}
const wrong=item('pole','street_furniture.bench')
assert.throws(()=>read([...devices,wrong]),/대상/)
assert.throws(()=>read(devices),/대상/)
const legacy=item('old',signal+'head',100,500,90,777)
assert.deepEqual(read([legacy]).objects,[legacy])
const junction=item('junction',R.junction)
// The nearer and farther signals must face one another, including at a
// corner where both poles move outside the diagonal pedestrian landing.
for(const crossingMode of ['standard','scramble'])for(const rotation of [0,90,180,270]){
 const {parts}=G.expand({...junction,rotation,options:{crossingMode}})
 const heads=parts.filter(p=>p.code===signal+'head')
 assert.equal(heads.length,8)
 for(const head of heads){
  const support=parts.find(p=>p.instanceId===head.instanceId.replace(/head$/,'pole'))
  const actual=mount('attached',signal+'head',support)
  assert.deepEqual(actual.position,head.position)
  assert.equal(actual.rotation,head.rotation)
  const [x,y]=R.rot([0,1],head.rotation)
  assert.ok(x*head.position[0]+y*head.position[1]<0)
 }
}
const arm=G.expand(junction).parts.find(p=>p.code===pole.code)
const button=mount('pedestrian',signal+'button',arm)
assert.deepEqual(read([junction,button]).objects[1].position,button.position)
assert.equal(AtlasAnalysis.build(read([junction,button])).edges.find(e=>e.a==='pedestrian').b,arm.instanceId)
const removed=objects.slice(0,-1)
G.settle(removed,pole,null)
assert.equal(removed.length,0)
const a=item('a',post,0,0),b=item('b',post,3200,4400),c=item('c',post,8000,-5000)
assert.equal(M.contact(M.wire,a,a.position,45,[a]),undefined)
const wire=mount('wire',M.wire,a,a.position,[a,c,b])
assert.equal(wire.options.mount.end,'b')
assert.deepEqual(wire.position,[1600,2200,5650])
assert.equal(AtlasAnalysis.build(read([a,b,wire])).edges.length,2)
const connections=[a,wire,c]
G.settle(connections,b,null)
assert.deepEqual(connections,[a,c])
for(const type of Object.keys(AtlasLots.types)){
 const o=AtlasLots.preset(type),building=item('house',AtlasLots.types[type].code,0,0,0,150,o)
 // Nothing stands on a vault, on tiles or on a thin slab.
 if(AtlasCivic.bareRoof(type))continue
 const roof=block=>AtlasBuildings.host(o)[block].top,top=roof(0)
 const tank=mount('tank','building.rooftop.tank',building,[-top,-top,150])
 assert.equal(tank.position[2],top+150)
 const block=AtlasBuildings.host(o)[tank.options.mount.block]
 for(const q of AtlasBuildings.equipment(o,block)){
  assert.ok(2*Math.abs(tank.position[0]-q.x)>=q.w+2050||2*Math.abs(tank.position[1]-q.y)>=q.d+2050)
 }
 const sign=mount('sign','signage.store',building,[-2800,o.depthMm/2-2800,150])
 const editable=[building,tank,sign]
 assert.deepEqual(read(editable).objects,editable)
 building.rotation=90
 if(o.floors<AtlasLots.types[type].limits.floors[1])o.floors++
 G.settleMany(editable,[building])
 assert.equal(editable[1].position[2],roof(tank.options.mount.block)+150)
 assert.equal(editable[2].rotation,(sign.rotation+90)%360)
 assert.deepEqual(read(editable).objects,editable)
}
const deck=item('deck','road.straight'),arrow=mount('mark','traffic_control.marking.arrow',deck,[800,1000,0])
const extended=item('long','road.straight',3600,0,0,0,{repeat:2}),street=[extended,arrow]
M.rebindRoads(street,[deck],[extended])
G.settleMany(street,[deck,extended])
assert.deepEqual(street[1].position,arrow.position)
assert.equal(street[1].options.mount.id,'long')
assert.ok(M.sizeIssue(street,{...extended,options:{lengthMm:400}}))
assert.equal(M.contact(arrow.code,junction,[12000,12000,0],45,[junction]),undefined)
// An L stroke can replace an existing horizontal run while adding an
// overlapping vertical one. Keep the old marking's axis, level and line.
const cross=item('cross','road.straight',0,0,90),parallel=item('parallel','road.straight',0,100)
const above=item('above','road.straight',0,0,0,150)
const added=[cross,parallel,above,extended],overlap=[...added,arrow]
M.rebindRoads(overlap,[deck],added)
G.settleMany(overlap,[deck,...added])
assert.deepEqual(overlap.at(-1).position,arrow.position)
assert.equal(overlap.at(-1).rotation,arrow.rotation)
assert.equal(overlap.at(-1).options.mount.id,'long')
for(const turn of [0,90,180,270]){
 const main=item('main','road.straight',...R.rot([-7200,0],turn).slice(0,2),turn,0,{lengthMm:21600})
 const side=item('side','road.straight',...R.rot([0,7200],turn).slice(0,2),(turn+90)%360,0,{lengthMm:21600})
 const paint=mount('paint',arrow.code,main,R.rot([2000,-2550],turn))
 const world=[main,paint,side]
 G.settleMany(world,[side])
 const adjusted=world[1]
 assert.equal(adjusted.rotation,paint.rotation)
 for(const x of [-1350,1350])for(const y of [-650,650]){
  const corner=R.rot([x,y],turn).map((n,i)=>n+adjusted.position[i])
  assert.equal(G.surface(world,corner).id,'main')
 }
 assert.deepEqual(read(world).objects,world)
 world.pop()
 G.settleMany(world,[side])
 assert.deepEqual(world[1].position,paint.position)
}
console.log('PASS · sockets, orientation, terrace clearance, generated poles, two-ended wires, road merges and validated mounts')
