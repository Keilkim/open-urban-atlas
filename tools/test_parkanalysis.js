// node tools/test_parkanalysis.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','ground','constraints','maplayout','haebangchon','mapdata','mapshapes','terrain','parkimport','parkanalysis'])
 require('../app/'+name)
require('../app/parks')
const {rule,types,check,analyze}=AtlasParkAnalysis
const pt=([x,y])=>[x*1000,y*1000]
const rect=(x,y,w,d)=>[[x,y],[x+w,y],[x+w,y+d],[x,y+d]].map(pt)
const park=(id,x,y,w=10,d=10,proposed=false)=>({kind:'park',type:'소공원',id,points:rect(x,y,w,d),proposed})
const way=(kind,points,props={})=>({kind,points:points.map(pt),widthMm:2000,...props})
const house=(id,x,y)=>({kind:'building',assetId:id,points:rect(x,y,4,4)})
const scene=(mapShapes,areas,paths,entrances=[])=>({mapShapes,parkPlan:{areas,paths,entrances:entrances.map(pt)}})
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' != '+b)
{
 const clearings=[{kind:'wood',id:'strip',points:rect(0,0,60,100)},
  {kind:'wood',id:'main',points:rect(100,0,200,100),holes:[rect(140,20,40,50)]}]
 const test={...scene([],clearings,[]),objects:[]}
 const trees=AtlasParks.forest(test)
 assert.equal(trees.length,120)
 assert.equal(trees.filter(t=>t.position[0]<100000).length,30)
 assert(trees.every(t=>clearings.some(a=>AtlasParkImport.contains(a,t.position))))
 assert.deepEqual(AtlasParks.forest(test),trees)
}
const control=[['소공원',null,null,20],['어린이공원',1500,250,60],
 ['근린생활권 근린공원',10000,500,40],['도보권 근린공원',30000,1000,40],
 ['도시지역권 근린공원',100000,null,40],['광역권 근린공원',1000000,null,40]]
for(const [type,m,r,p] of control){
 const {minM2,reachM,maxPct}=rule(type)
 assert.deepEqual([minM2,reachM,maxPct],[m,r,p])
}
assert.equal(rule('묘지공원').minPct,20)
assert.equal(rule('묘지공원').maxPct,null)
assert.equal(rule('국가도시공원').minM2,1000000)
assert.equal(rule('근린공원').reachM,null)
assert.equal(rule('constructor').minM2,null)
assert(types.every(t=>rule(t).guide&&rule(t).type===t))
assert.equal(new Set(types).size,16)

// Combine overlapping mapped amenities inside a clipped site, excluding
// both the park's hole and the one cut out of a facility polygon.
const site={...park('p',0,0),holes:[rect(2,2,2,2)]}
const facilities=[{kind:'facility',points:rect(-1,1,6,4),holes:[rect(1,2,.5,.5)]},
 {kind:'playground',points:rect(4,2,2,2)},{kind:'pitch',points:rect(5,2,1,1)},
 {kind:'water',points:rect(0,0,8,8)}]
const local=scene([],facilities,[])
const report=check(site,local)
assert.equal(report.areaM2,96)
assert.equal(report.facilityM2,17.75)
near(report.pct,17.75/96*100)
assert.match(report.warnings.join(' '),/겹친/)
assert.match(report.warnings.join(' '),/경계/)
assert.equal(check(site).facilityM2,null)
assert.equal(check({...site,facilityMm2:0},local).pct,0)
const over={...site,facilityMm2:20e6,type:'소공원'}
assert.match(check(over,local).warnings.join(' '),/상한/)
assert.doesNotMatch(check({...over,clipped:true},local).warnings.join(' '),/상한/)
assert.match(check({...site,type:'어린이공원'}).warnings.join(' '),/면적 기준/)
assert.match(check({...site,type:'묘지공원',facilityMm2:0}).warnings.join(' '),/하한/)
const triangles=[[[0,0],[10,0],[0,10]],[[0,0],[10,0],[10,10]]].map(r=>({kind:'facility',points:r.map(pt)}))
near(check(park('t',0,0),scene([],triangles,[])).facilityM2,75)
const apex={kind:'facility',points:[[0,0],[10,5],[0,10]].map(pt)}
near(check({...apex,kind:'park'},scene([],[apex],[])).facilityM2,50)

// The same buildings and graph are used in both scenarios. At a right
// angle, the actual path is longer than straight-line distance to a park.
const buildings=[house('a',-4,-4),house('b',25,-4),house('far',0,-100)]
const paths=[way('path',[[0,0],[100,0]]),way('footway',[[25,0],[25,30]])]
const areas=[park('old',100,-5),park('new',20,30,10,10,true)]
const data=scene(buildings,areas,paths,[[100,0],[25,30]])
const before=structuredClone(data)
const a=analyze(data,{limitM:40})
assert.deepEqual(data,before)
assert.deepEqual([a.total,a.existing,a.covered,a.gained,a.missing,a.unlinked],[3,0,1,1,2,1])
assert.equal(a.buildings[0].distanceM,55)
assert.equal(a.buildings[0].beforeM,100)
assert.equal(a.buildings[1].parkId,'new')
assert.equal(a.buildings[1].distanceM,30)
assert.deepEqual(a.buildings[0].route,[[0,0],[25000,0],[25000,30000]])
assert.equal(a.buildings[2].distanceM,null)
assert.equal(a.estimated,0)
assert.equal(analyze(data,{limitM:55}).covered,2)
assert.equal(analyze({...data,mapBounds:[0,0,100000,100000]}).warnings.some(s=>s.includes('범위 밖')),true)
const inferred=analyze(scene([buildings[0]],[areas[0]],paths))
assert.equal(inferred.estimated,1)
assert.equal(inferred.buildings[0].distanceM,100)
assert.equal(analyze({parkPlan:data.parkPlan}).total,0)
const clipped=scene([house('outer',1,1)],[{...park('outer-park',0,0,100,100),clipped:true}],
 [way('path',[[0,3],[60,3]])])
clipped.mapBounds=[0,0,100000,100000]
assert.equal(analyze(clipped).estimated,0)
clipped.parkPlan.areas[0].holes=[rect(20,3,10,10)]
clipped.parkPlan.entrances=[[20000,3000]]
assert.equal(analyze(clipped).entrances,1)

// A two-sided road can only be crossed via a marked crossing. The gate
// and building are close in plan but the crossing requires a detour.
const walk={walkWidthMm:2000,walkHeightMm:150}
const rd=way('road',[[0,0],[100,0]],{widthMm:8000,walks:{left:walk,right:walk}})
const banks=scene([house('b',0,-9),rd],[park('garden',0,5)],[],[[4,5]])
assert.equal(analyze(banks).unlinked,1)
rd.crossings=[{at:.5,widthMm:3000}]
const cross=analyze(banks)
assert.equal(cross.covered,1)
assert(cross.buildings[0].distanceM>=102)
assert(cross.buildings[0].route.some(([x])=>x===50000))
rd.crossings=[]
banks.parkPlan.paths.push(way('footway',[[50,-5],[50,5]]))
assert.equal(analyze(banks).unlinked,1)
banks.parkPlan.paths[0].crossing=true
assert.equal(analyze(banks).covered,1)

const from=house('start',-4,-4)
const route=(paths,areas=[])=>scene([from],[park('end',100,-5),...areas],paths,[[100,0]])
const stepFree={stepFree:true}
const main=way('path',[[0,0],[100,0]])
const flight=way('steps',[[0,0],[100,0]])
const detour=way('path',[[0,0],[0,10],[100,10],[100,0]])
assert.equal(analyze(route([flight,detour])).buildings[0].distanceM,100)
assert.equal(analyze(route([flight,detour]),stepFree).buildings[0].distanceM,120)
assert.equal(analyze(route([flight]),stepFree).unlinked,1)
assert.equal(analyze(route([{...main,incline:'-9%'}]),stepFree).unlinked,1)
assert.equal(analyze(route([{...main,incline:'5°'}]),stepFree).unlinked,1)
assert.equal(analyze(route([{...main,incline:'8%'}]),stepFree).covered,1)
assert.equal(analyze(route([{...main,incline:'up'}]),stepFree).covered,1)
const slope={...route([main]),terrain:AtlasTerrain.slope([0,0,100000,100000],10,90)}
assert.equal(analyze(slope,stepFree).covered,0)
assert.equal(analyze(slope).buildings[0].distanceM,100.499)
const ridge={...route([main]),terrain:AtlasTerrain.parse('[[0,10,0],[0,10,0]]',[0,0,100000,100000])}
assert.equal(analyze(ridge,stepFree).covered,0)
const brook={kind:'water',points:rect(40,-5,20,10)}
assert.equal(analyze(route([main],[brook])).covered,0)
const bridge=way('footway',[[30,0],[70,0]],{bridge:true})
const banksPath=[way('path',[[0,0],[30,0]]),bridge,way('path',[[70,0],[100,0]])]
assert.equal(analyze(route(banksPath,[brook])).covered,1)
const gradeSeparated=scene([from],[park('end',45,50)],[
 way('path',[[0,0],[20,0]]),way('path',[[20,0],[80,0]],{bridge:true}),
 way('path',[[50,-10],[50,50]])],[[50,50]])
assert.equal(analyze(gradeSeparated).covered,0)
delete gradeSeparated.parkPlan.paths[1].bridge
assert.equal(analyze(gradeSeparated).covered,1)
assert.equal(analyze(route([way('cycleway',[[0,0],[100,0]])])).covered,0)
const shared=route([])
shared.mapShapes.push(way('road',[[0,0],[100,0]],{widthMm:4000}))
assert.equal(analyze(shared).covered,1)

// Native catalogue streets, sidewalk tiles, zebra, and house footprints.
const obj=(code,x,y,options={})=>Recipes.create(code,code,x,y,0,0,options)
const plan=scene([],[{kind:'playground',points:rect(1,1,2,2)}],[])
plan.objects=[obj('vehicle.car',0,0),obj('people.sitting',2000,1000),
 obj('street_furniture.shade',3000,3000),obj('street_furniture.streetlight',15000,10000)]
const kids={...site,type:'어린이공원',facilityMm2:2e6}
const advice=()=>check(kids,plan).warnings.join(' ')
assert.match(advice(),/보호자용 벤치/)
assert.match(advice(),/가로등/)
assert.doesNotMatch(advice(),/그늘막|주차장/)
plan.objects.push(obj('street_furniture.bench',1000,5000),obj('street_furniture.streetlight',8000,4000),
 obj('street_furniture.shade',2000,6000))
assert.doesNotMatch(advice(),/보호자용 벤치|가로등/)
assert.match(advice(),/그늘막/)
plan.parkPlan.areas.push({kind:'facility',name:'공영 주차장',points:rect(9,9,4,4)},
 {kind:'pitch',points:rect(4,0,1,2)})
assert.match(advice(),/주차장/)
assert.match(check(site,plan).warnings.join(' '),/체력단련시설/)
assert.equal(check(kids,plan).facilityM2,2)
assert.equal(analyze({...plan,objects:[...plan.objects,obj('building.rooftop.tank',0,0)]}).total,0)
const native=scene([],[park('p',5,5.1)],[],[[5,5.1]])
native.objects=[obj('building.house',-5000,-7100,{widthMm:4000,depthMm:4000}),
 obj('sidewalk.paving',0,-5100,{repeat:6}),obj('sidewalk.paving',0,5100,{repeat:6}),
 obj('road.straight',0,0,{lengthMm:18000,roadWidthMm:7200})]
assert.equal(analyze(native).unlinked,1)
native.objects.push(obj('crossing.zebra',0,0))
assert.equal(analyze(native).covered,1)
assert.equal(analyze(native).buildings[0].id,'building.house')
assert.equal(analyze({...native,objects:[obj('road.straight',0,0,{lengthMm:18000,roadWidthMm:4000}),native.objects[0]]}).covered,1)

// Real bundled neighbourhood and a pathological overlapping input.
const sample=AtlasMapData.sample()
const crop={x:0,y:0,w:sample.w,h:sample.h}
const mapPlan=AtlasParkImport.convert(sample,crop)
const mapped=AtlasMapShapes.convert(sample,crop)
const stats=analyze({mapShapes:mapped.shapes,parkPlan:mapPlan})
assert.equal(stats.total,mapped.stats.buildings)
assert.equal(stats.missing,stats.total)
assert.equal(analyze(route(Array(800).fill(main))).incomplete,true)
console.log('PASS · Korean park standards, facility union, graph scenarios, crossings, grade and stairs')
