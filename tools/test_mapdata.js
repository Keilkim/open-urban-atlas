// node tools/test_mapdata.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
require('../app/haebangchon')
require('../app/mapdata')
const {parse,parseXML,sample}=AtlasMapData
function near(pair,expected){
 pair.forEach((n,i)=>assert.ok(Math.abs(n-expected[i])<1e-7,n+' != '+expected[i]))
}

const hbc=sample()
assert.equal(hbc.osm,true)
near([hbc.w,hbc.h],[415.48,399.564])
near(hbc.lonLat(0,0),[126.9823,37.5467])
near(hbc.lonLat(hbc.w,hbc.h),[126.987,37.5431])
assert.equal(hbc.buildings.length,620)
assert.equal(hbc.roads.length,97)
assert.equal(hbc.roads.filter(r=>r.tags.highway==='steps').length,4)
assert.equal(hbc.features.filter(f=>f.tags.highway==='bus_stop').length,8)
assert.ok(hbc.features.some(f=>f.tags.amenity==='marketplace'))
const stop=hbc.features.find(f=>f.id==='node/357840324')
near(hbc.lonLat(...stop.point),[126.9857453,37.5463265])
for(const [,tags] of ATLAS_HAEBANGCHON.rows)
 assert.ok(!Object.keys(tags).some(k=>/name|addr|user|contact|phone|website/.test(k)))

const bbox=[126.98,37.54,126.99,37.55]
const line=[[126.982,37.548],[126.983,37.547]]
const geometry=line.map(([lon,lat])=>({lon,lat}))
const way={type:'way',id:42,tags:{highway:'service',width:'6',name:'ignore'},geometry}
const geom=parse({elements:[way]},bbox)
assert.equal(geom.osm,true)
assert.equal(geom.roads[0].id,'way/42')
assert.deepEqual(geom.roads[0].tags,{highway:'service',width:'6'})
near(geom.lonLat(0,0),[bbox[0],bbox[3]])
near(geom.lonLat(geom.w,geom.h),[bbox[2],bbox[1]])
const [a,b]=geom.roads[0].points
assert.ok(b[0]>a[0]&&b[1]>a[1])
near(geom.lonLat(...a),line[0])
near(geom.lonLat(...b),line[1])
const elements=[
 {...way,geometry:undefined,nodes:[1,2]},
 {...way,id:43,geometry:undefined,nodes:[1,99,2]}, // incomplete geometry
 {...way,id:44,geometry:[geometry[0],null,geometry[1]]},
 {type:'node',id:2,...geometry[1]},
 {type:'node',id:1,...geometry[0],tags:{traffic_calming:'hump'}}
]
const body=parse({elements},bbox)
assert.deepEqual(body.roads,geom.roads)
assert.equal(body.features[0].tags.traffic_calming,'hump')
near(body.features[0].point,a)

const ring=[...line,[126.983,37.548],line[0]]
const feature=(type,coordinates,properties={})=>({type:'Feature',properties,geometry:{type,coordinates}})
const geo=parse({type:'FeatureCollection',features:[
 feature('MultiLineString',[line,line]),feature('MultiPolygon',[[ring],[ring]]),
 feature('Polygon',[ring],{leisure:'park'}),feature('Point',line[0],{natural:'tree'}),
 feature('LineString',line,{waterway:'stream'}),feature('Polygon',[ring],{building:'no'})
]})
assert.equal(geo.osm,false)
assert.equal(geo.roads.length,2)
assert.equal(geo.buildings.length,2)
assert.ok(geo.features.some(f=>f.tags.leisure==='park'))
assert.ok(geo.features.some(f=>f.tags.natural==='tree'))
const tagged=parse(feature('Polygon',[ring],{'@id':'way/100',tags:{building:'house','building:levels':2}}))
assert.equal(tagged.osm,true)
assert.equal(tagged.buildings[0].tags['building:levels'],'2')
assert.equal(parse(feature('LineString',line,{source:'OpenStreetMap'})).osm,true)
const single=parse(feature('Point',line[0],{amenity:'bench'}))
assert.ok(single.w>0&&single.h>0)
near(single.lonLat(...single.features[0].point),line[0])

assert.throws(()=>parse({elements:[way],remark:'timeout'}),/OSM/)
assert.throws(()=>parse({elements:[]}),/위치/)
for(const p of [[NaN,37],[127,Infinity],[127,95],[181,37],['127',37],null])
 assert.throws(()=>parse(feature('LineString',[p,line[0]])),/위치/)
assert.throws(()=>parse(feature('LineString',line),[126,37,128,39]),/20 km/)
assert.throws(()=>parse(feature('LineString',line),[128,37,126,39]),/위치/)
assert.throws(()=>parse(feature('LineString',Array(4001).fill(line[0]))),/작은 구역/)
assert.throws(()=>parse({elements:Array(50001).fill(way)}),/작은 구역/)
assert.throws(()=>parseXML('<!DOCTYPE osm><osm/>'),/OSM XML/)
console.log('PASS · Haebangchon bounds and tags, Overpass geometry and references, GeoJSON, map limits')
