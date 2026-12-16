// node tools/test_mapassets.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','kits','avenue','inks','striping','contacts','roadjoins','sidecorners',
 'lots','forecourt','access','ground','constraints','cornercuts','frontage','modulerow','extrude',
 'facility','daylight','buildings','mounts','scene','haebangchon','mapdata','maplayout',
 'mapshapes','mapclearance','mapjoins','mapcontacts','mapedits','mappresets','mapzebra','mapfittings','maporient','mapassets'])require('../app/'+name)

const {place,maxObjects}=AtlasMapAssets
const crop={x:37,y:12,w:100,h:100}
const point=(x,y,tags,id)=>({id,isPoint:true,point:[87+x,62+y],tags})
function validate(data,box,shapes){
 const original=JSON.stringify({data,box,shapes})
 const objects=place(data,box,shapes)
 assert.deepEqual(AtlasScene.decode({...ATLAS.scene,objects,mapShapes:shapes}).objects,objects)
 assert.deepEqual(AtlasMapContacts.prepare(shapes).assets(objects),[])
 assert.deepEqual(place(data,box,shapes),objects)
 assert.equal(JSON.stringify({data,box,shapes}),original)
 return objects
}

// No virtual stops from a line or polygon centre, and no leaked source IDs.
const geo=AtlasMapData.parse({type:'FeatureCollection',bbox:[127,37,127.001,37.001],features:[
 {type:'Feature',geometry:{type:'Point',coordinates:[127.0005,37.0005]},id:'private-source-id',
  properties:{highway:'bus_stop',public_transport:'platform',bus:'yes',name:'Private'}},
 {type:'Feature',geometry:{type:'Polygon',coordinates:[[[127,37],[127.0001,37],[127.0001,37.0001],[127,37]]]},
  properties:{amenity:'bicycle_parking'}},
 {type:'Feature',geometry:{type:'LineString',coordinates:[[127,37],[127.0002,37.0002]]},
  properties:{barrier:'bollard'}}
]})
assert.deepEqual(geo.features.map(f=>f.isPoint),[true,false,false])
const stops=validate(geo,{x:0,y:0,w:geo.w,h:geo.h},[])
assert.deepEqual(stops.map(o=>o.code),['transit.bus_stop.sign'])
assert.deepEqual(stops[0].position,[0,0,0])
assert.doesNotMatch(JSON.stringify(stops),/private|platform|bus_stop.assembly/i)

const road=(...points)=>({kind:'road',points,widthMm:7200})
const through=road([-50000,0],[0,0],[50000,0])
const leg=road([0,0],[0,50000])
const corner=point(4.25,4.25,{amenity:'waste_basket'})
assert.equal(place({features:[corner]},crop,[through]).length,1)
assert.equal(place({features:[corner]},crop,[leg]).length,1)
const house={kind:'building',style:'retail',floors:2,
 points:[[10000,12000],[24000,12000],[24000,23000],[10000,23000]]}
const tree={natural:'tree'}
const features=[
 point(-15,4.2,tree,'node/1'), // Tree crown above the road, trunk clear.
 point(-32,12,tree,'node/1'),point(-15,4.2,tree,'node/2'),point(-15.2,4.2,{power:'pole'}),
 point(12,15,{barrier:'bollard'}),point(9.9,18,tree), // Within and crossing a wall.
 point(15,0,tree),point(15,3.7,{highway:'street_lamp'}),corner,
 point(50.1,24,tree),point(49.9,24,tree),point(NaN,0,tree),
 point(25,-16,{highway:'traffic_signals'}),point(-31,-20,{amenity:'cafe'}),
 point(18,-9,{public_transport:'stop_position',bus:'yes',highway:'bus_stop'}),
 point(9,28,{man_made:'surveillance'}),point(9,33,{amenity:'bench',layer:'-1'}),
 point(13,32,{amenity:'bench',indoor:'yes'}),point(35.1234,-8.8086,{amenity:'bench'}),
 point(6,28,{public_transport:'platform',bus:'yes',shelter:'yes'}),
 point(-7,28,{highway:'street_lamp'})
]
const placed=validate({features},crop,[through,leg,house])
assert.deepEqual(placed.map(o=>[o.code,o.position,o.rotation]),[
 ['landscape.tree',[-15000,4200,0],180],
 ['street_furniture.bench',[35123,-8809,0],0],
 ['transit.bus_stop.shelter',[6000,28000,0],90],
 ['street_furniture.streetlight',[-7000,28000,0],270]
])
const directions=['N','91','S','W'].map((direction,i)=>point(10*i,-12,{amenity:'bench',direction}))
assert.deepEqual(place({features:directions},crop,[through]).map(o=>o.rotation),[180,270,0,90])
// Preserve fractions and intercardinal directions relative to true north,
// and keep these observed directions locked independently of the nearest road.
const observed=validate({features:['91.25','sse','NE','0','360'].map((direction,i)=>
 point(7*i,-12,{amenity:'bench',direction}))},crop,[through])
assert.deepEqual(observed.map(o=>(360+o.rotation+(o.options.mapAngleDeg||0))%360),[271.25,337.5,225,180,180])
assert.ok(observed.every(o=>o.options.directionLocked&&!o.options.mapRoadId))

// A rotated bench fits just 80 mm from the road. Another can stand behind
// it even though the axis-aligned boxes overlap. A third overlapping one
// and one straddling the road must still be rejected.
const incline={...road([-32000,-24000],[32000,24000]),assetId:'street'}
const seats=[4,4.8,4.4,3.8].map(d=>point(-.6*d,.8*d,{amenity:'bench'}))
for(const path of [incline,{...incline,points:incline.points.slice().reverse()}]){
 const benches=validate({features:seats},crop,[path])
 assert.deepEqual(benches.map(o=>o.position),[[-2400,3200,0],[-2880,3840,0]])
 for(const o of benches){
  assert.equal(o.rotation,180)
  assert.deepEqual(o.options,{mapAngleDeg:36.87,mapRoadId:'street'})
 }
}
const survey=AtlasMapData.parse({elements:[
 {type:'node',id:1,lon:127,lat:37,tags:{emergency:'fire_hydrant',direction:'280'}},
 {type:'node',id:2,lon:127.0002,lat:37,tags:{amenity:'waste_basket',level:'2'}},
 {type:'node',id:3,lon:127.0004,lat:37,tags:{highway:'street_lamp',location:'underground'}},
 {type:'node',id:4,lon:127.0006,lat:37,tags:{power:'pole',indoor:'yes'}}
]},[126.9999,36.9999,127.0007,37.0001])
const actual=validate(survey,{x:0,y:0,w:survey.w,h:survey.h},[])
assert.deepEqual(actual.map(o=>[o.code,o.rotation]),[['utility.hydrant',90]])
assert.deepEqual(actual[0].options,{mapAngleDeg:10,directionLocked:true})
const many=Array.from({length:10000},(_,i)=>point(i%100-49.5,Math.floor(i/100)-49.5,{barrier:'bollard'}))
assert.equal(validate({features:many},crop,[]).length,maxObjects)

// In the bundled sample only five of eight stop points clear the road.
const data=AtlasMapData.sample()
for(const [box,n] of [[{x:160,y:100,w:145,h:130},0],[{x:0,y:0,w:data.w,h:data.h},5],
 [{x:335,y:202,w:80,h:60},2]]){
 const {shapes}=AtlasMapShapes.convert(data,box)
 const objects=validate(data,box,shapes)
 assert.equal(objects.length,n)
 for(const o of objects){
  assert.equal(o.code,'transit.bus_stop.sign')
  assert.ok(data.features.some(({point:[x,y],tags,isPoint})=>isPoint&&tags.highway==='bus_stop'&&
   Math.round((x-box.x-box.w/2)*1000)===o.position[0]&&Math.round((y-box.y-box.h/2)*1000)===o.position[1]))
 }
}
console.log('PASS · real point facilities, direction, clearance, bounded placements, round trip and Haebangchon')
