// node tools/test_maplayout.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','kits','avenue','inks','striping','contacts','roadjoins','sidecorners',
 'lots','forecourt','access','ground','constraints','cornercuts','frontage','modulerow','extrude',
 'facility','daylight','buildings','mounts','scene','haebangchon','mapdata','maplayout'])require('../app/'+name)

const {convert}=AtlasMapLayout
const box={x:0,y:0,w:100,h:100}
const road=(points,tags={})=>({points,tags})
const lot=(x,y,w,h,tags={})=>({points:[[x,y],[x+w,y],[x+w,y+h],[x,y+h],[x,y]],tags})
const roads=(...lines)=>({roads:lines,buildings:[]})
function validate({objects,stats,skippedBuildings}){
 assert.equal(objects.length,stats.roads+stats.buildings)
 assert.equal(stats.skipped,skippedBuildings.length)
 assert.deepEqual(AtlasScene.decode({...ATLAS.scene,objects}).objects,objects)
 const asphalt=AtlasConstraints.asphalt(objects)
 for(const o of objects){
  assert.equal(AtlasConstraints.check(objects,null,o),null,o.instanceId)
  if(o.code!=='road.straight')assert.ok(!asphalt(AtlasConstraints.bounds(o)),o.instanceId)
 }
}

// Both ends are outside. Split the 100 m road away from its T junction.
// Repeated roads, walkways, closed areas and tunnels do not create decks.
const tee=convert(roads(
 road([[-10,50],[25,50],[50,50],[120,50]]),
 road([[50,50],[50,110]]),
 road([[10,50],[75,50]]),
 ...['steps','path','footway','cycleway'].map(highway=>road([[0,0],[100,100]],{highway})),
 road([[10,10],[20,10]],{area:'yes'}),road([[10,10],[10,20]],{tunnel:'yes'})
),box)
validate(tee)
assert.deepEqual(tee.stats,{roads:3,buildings:0,skipped:0})
assert.equal(tee.angle,0)
const join=AtlasRoadJoins.resolve(tee.objects).nodes
assert.deepEqual(join.map(n=>[n.kind,n.x,n.y,n.radius]),[['tee',0,0,6000]])
const through=tee.objects.filter(o=>o.rotation===0)
assert.equal(through.reduce((sum,o)=>sum+o.options.lengthMm,0),100000)
assert.equal(AtlasConstraints.bounds(through[0])[2],AtlasConstraints.bounds(through[1])[0])

// The same world rotation applies to all objects. Turning alignment off
// approximates a diagonal with right angles, without severing the path.
const diagonal=roads(road([[10,30],[50,50],[90,70]],{width:'4.56 m'}))
const aligned=convert(diagonal,box),north=convert(diagonal,box,{align:false})
for(const l of [aligned,north])validate(l)
assert.equal(aligned.angle,26.57)
assert.equal(aligned.stats.roads,2) // longer than a single 86.4 m run
assert.ok(aligned.objects.every(o=>o.rotation===0&&o.position[1]===0&&o.options.roadWidthMm===4600))
assert.equal(north.angle,0)
assert.ok(north.stats.roads>2)
assert.equal(AtlasRoadJoins.resolve(north.objects).nodes.length,north.stats.roads-1)

// A small jog is removed, but a shared node stays available to its branch.
const jog=convert(roads(road([[20,50],[35,51],[50,50],[80,50]]),
 road([[50,50],[50,90]],{lanes:'2'})),box,{width:2,align:false})
validate(jog)
assert.deepEqual(jog.objects.map(o=>o.options.roadWidthMm),[6400,3000])
assert.equal(AtlasRoadJoins.resolve(jog.objects).nodes[0].kind,'tee')

// A precedence rule for overlapping parallel strips must not leave a
// second copy of the same asphalt. A disconnected stretch stays separate.
const near=convert(roads(road([[10,30],[60,30]]),road([[25,31],[75,31]]),
 road([[80,30],[90,30]])),box)
validate(near)
assert.equal(near.objects.reduce((sum,o)=>sum+o.options.lengthMm,0),75000)

const blocked=lot(45,47,10,6)
const tiny=lot(15,10,2,1)
const scene={
 roads:[road([[-1,50],[102,50]])],
 buildings:[
  lot(5,20,12,8,{building:'retail','building:levels':'4'}),
  lot(5,70,22,12,{building:'apartments','building:levels':'10'}),
  lot(62,20,10,8,{building:'house'}),lot(75,70,15,11,{building:'office'}),
  tiny,blocked,lot(120,40,10,10)
 ]
}
const original=JSON.stringify(scene)
const layout=convert(scene,box)
assert.deepEqual(layout,convert(scene,box))
assert.equal(JSON.stringify(scene),original)
validate(layout)
assert.deepEqual(layout.stats,{roads:2,buildings:4,skipped:2})
assert.deepEqual(layout.skippedBuildings,[blocked,tiny])
for(const [code,floors,rotation] of [['commercial',4,0],['apartment',10,180],['house',undefined,0],['office',7,180]]){
 const o=layout.objects.find(o=>o.code==='building.'+code)
 assert.equal(o.options.floors,floors)
 assert.equal(o.rotation,rotation)
}
assert.equal(convert({roads:[],buildings:[tiny]},box).objects.length,0)
const shops=convert({roads:[],buildings:[lot(10,10,12,8,{building:'yes'}),lot(42,10,12,8,{building:'yes'}),
 lot(70,10,12,8,{building:'house'})],features:[{point:[13,15],tags:{shop:'convenience'}},
 {point:[43,20],tags:{shop:'supermarket'}},{point:[75,15],tags:{amenity:'cafe'}}]},box)
validate(shops)
assert.deepEqual(shops.objects.map(o=>o.code),['building.commercial','building.villa','building.house'])
assert.throws(()=>convert(scene,{...box,h:0}),/영역/)
assert.throws(()=>convert({roads:[],buildings:Array(1501).fill(tiny)},box),/좁혀/)
assert.throws(()=>convert(roads(road([[0,0],[100,100]])),{...box,w:20000,h:20000}),/범위/)

// The distributed sample exercises dense alleys, rounded turns and cropped
// building outlines. Neither the map file nor network access is required.
const sample=AtlasMapData.sample()
for(const align of [true,false]){
 const layout=convert(sample,{x:0,y:0,w:sample.w,h:sample.h},{align,width:align?4:3})
 validate(layout)
 assert.ok(layout.stats.roads>100&&layout.stats.buildings>350)
 assert.ok(layout.stats.buildings+layout.stats.skipped<=sample.buildings.length)
 console.log(align?'Aligned':'North up',layout.stats)
}
console.log('PASS · map crop, shared junctions, supported rotations, overlaps and scene reload')
