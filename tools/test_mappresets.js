// node tools/test_mappresets.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['bearing','catalog','kits','avenue','inks','striping','contacts','roadjoins','sidecorners',
 'lots','forecourt','access','ground','constraints','cornercuts','frontage','modulerow','extrude',
 'facility','daylight','buildings','mounts','scene','haebangchon','mapdata','maplayout',
 'mapshapes','mapclearance','mapjoins','mapedits','maporient','mapassets','mappresets','mapzebra','mapfittings','mapcontacts','mapwalkart','mapmarkings'])require('../app/'+name)

const {decode}=AtlasScene
const copy=value=>JSON.parse(JSON.stringify(value))
const disk=scene=>copy(AtlasMapPresets.save(copy(scene)))
function native(id,code,rotation){
 const {version,sha256}=ATLAS.items[code]
 return {...Recipes.create(id,code,-2000,8000+rotation*35,rotation),version,sha256}
}
const ordinary=['road.straight','street_furniture.bench','vehicle.taxi','building.office']
 .map((code,i)=>native('map-'+(i+1),code,i*90))
const base={...ATLAS.scene,sceneId:'SC-LOCAL',mapSource:'OpenStreetMap'}
function roundTrip(mapShapes,objects){
 const previous={...base,mapShapes,objects},before=JSON.stringify(previous)
 const migrated=decode(previous)
 assert.equal(JSON.stringify(previous),before)
 const stored=disk(migrated)
 assert.equal(stored.mapSource,'OpenStreetMap')
 assert.ok(!Object.hasOwn(stored,'mapShapes'))
 assert.equal(stored.objects.length,mapShapes.length+objects.length)
 assert.equal(new Set(stored.objects.map(o=>o.instanceId)).size,stored.objects.length)
 const saved=stored.objects.filter(o=>o.options.mapPreset)
 assert.equal(saved.length,mapShapes.length)
 for(const [i,o] of saved.entries()){
  const shape=migrated.mapShapes[i]
  const {mapPreset:p}=o.options
  assert.equal(o.instanceId,shape.assetId)
  assert.equal(o.version,ATLAS.items[o.code].version)
  assert.equal(o.sha256,ATLAS.items[o.code].sha256)
  assert.equal(o.rotation,0)
  assert.equal(p.points.length,shape.points.length)
  assert.ok(p.angleDeg>=0&&p.angleDeg<360)
  assert.equal(p.angleDeg,AtlasMapEdits.frame(shape).angle)
  assert.equal(p.sourceAngleDeg,shape.sourceAngleDeg)
 }
 const loaded=decode(stored)
 assert.deepEqual(loaded.objects,migrated.objects)
 // A legacy building first gets a stable sizing axis on export. Every
 // original integer vertex and every shared street point must survive.
 assert.deepEqual(loaded.mapShapes,migrated.mapShapes.map(shape=>shape.kind==='road'?shape:
  {...shape,axisDeg:AtlasMapEdits.frame(shape).angle}))
 assert.deepEqual(disk(loaded),stored)
 return stored
}
const sample=AtlasMapData.sample()
for(const [box,n] of [[{x:160,y:100,w:145,h:130},119],[{x:0,y:0,w:sample.w,h:sample.h},679]]){
 const {shapes}=AtlasMapShapes.convert(sample,box)
 assert.equal(shapes.length,n)
 roundTrip(shapes,AtlasMapAssets.place(sample,box,shapes))
}

const road={kind:'road',points:[[-12347,7403],[88,43],[1003,2705],[14444,11277]],
 widthMm:4367,roadClass:'collector',centerLine:false,edgeLines:'right',ink:{innerWidth:0,fill:'#eeffaa'}}
const branch={kind:'road',points:[[88,43],[9803,-4214]],widthMm:3200}
const loop={kind:'road',points:[[0,0],[-444,3000],[703,2100],[0,0]],widthMm:2000}
const styles=['house','villa','retail','office','officetel','apartment']
const buildings=styles.map((style,i)=>({
 kind:'building',style,floors:i+1,assetId:'lot-'+i,ink:{outerStroke:'#123456',outerWidth:90},
 axisDeg:(i*123.4567)%360,points:[[13,17],[5107,41],[5314,2312],[1105,2102],[1717,8976],[46,8111]]
}))
const mixed=roundTrip([road,branch,loop,...buildings],ordinary)
assert.deepEqual(mixed.objects.slice(0,4).map(o=>o.rotation),[0,90,180,270])
assert.ok(mixed.objects.slice(0,4).every(o=>!o.options.mapPreset))
const [street,spur,ring,...lots]=mixed.objects.slice(4)
assert.deepEqual([street.code,spur.code,ring.code],Array(3).fill('road.straight'))
assert.deepEqual(lots.map(o=>o.code),['building.house','building.villa','building.commercial',
 'building.office','building.office','building.apartment'])
assert.equal(street.options.centerLines,false)
assert.equal(street.options.edgeLines,'right')
assert.equal(street.options.roadWidthMm,4367)
assert.equal(street.options.roadClass,'collector')
assert.deepEqual(lots.map(o=>o.instanceId),buildings.map(o=>o.assetId))
assert.deepEqual(decode(mixed).mapShapes[0].points[1],decode(mixed).mapShapes[1].points[0])
// Subsequent changes to bearing and size leave the recorded survey angle
// intact, including when two road placements still share a moved point.
const edited=decode(mixed)
const originals=edited.mapShapes.map(o=>o.sourceAngleDeg)
edited.mapShapes=AtlasMapEdits.modify(edited.mapShapes,0,{type:'rotate',degrees:25})
edited.mapShapes=AtlasMapEdits.modify(edited.mapShapes,3,{type:'rotate',degrees:-15})
edited.mapShapes=AtlasMapEdits.modify(edited.mapShapes,3,{type:'resize',widthMm:9200,depthMm:6400})
const reopened=decode(disk(edited))
assert.deepEqual(reopened.mapShapes,edited.mapShapes)
assert.deepEqual(reopened.mapShapes.map(o=>o.sourceAngleDeg),originals)
assert.notEqual(AtlasMapEdits.frame(reopened.mapShapes[0]).angle,originals[0])
assert.notEqual(reopened.mapShapes[3].axisDeg,originals[3])
assert.deepEqual(reopened.mapShapes[0].points[1],reopened.mapShapes[1].points[0])
const curb={walkWidthMm:2800,walkHeightMm:150,ink:{fill:'#bbccee'}}
const crossing={at:.24,widthMm:3000}
const fitted={kind:'road',points:[[-42000,0],[0,0],[40000,-11000]],widthMm:7200,
 walks:{left:curb,right:{walkWidthMm:3000,walkHeightMm:0}},crossings:[crossing]}
const attached=roundTrip([fitted],ordinary).objects.at(-1)
const F=AtlasMapFittings
// The nearest kerb, also from well beside the street. Its own asphalt comes first.
const side=(pos,reach,last,shapes=[fitted])=>F.kerb(shapes,pos,reach,last)
assert.equal(side([-18000,-4200],10000).key,'left')
assert.equal(side([-18000,-12000],10000).key,'left')
assert.equal(side([20000,-3500],10000).key,'right')
assert.equal(side([-18000,22000],10000),null)
const alley={kind:'road',points:[[-42000,-6000],[0,-6000]],widthMm:2400}
assert.equal(side([-18000,-3000],10000,null,[fitted,alley]).index,0)
assert.equal(side([-18000,-4400],10000,null,[fitted,alley]).index,1)
assert.equal(side([-18000,300],10000,{index:0,key:'left'}).key,'left')
assert.equal(side([-18000,1500],10000,{index:0,key:'left'}).key,'right')
// A walk that leaves out what stands at the kerb is saved with its gaps.
const gaps=[[0,.125],[.4,.55]],partly={...fitted,walks:{left:{...curb,gaps}}}
const kept=roundTrip([partly],ordinary).objects.at(-1)
assert.deepEqual(kept.options.walks.left.gaps,gaps)
assert.equal(F.walkAt(partly,'left',.5),undefined)
assert.equal(F.walkAt(partly,'left',.39,.02),undefined)
assert.equal(F.walkAt(partly,'left',.3).walkWidthMm,2800)
const short=AtlasMapEdits.modify([fitted],0,{type:'resize',lengthMm:4000})
assert.throws(()=>AtlasMapPresets.identify(short,[]),/횡단보도/)
const house={kind:'building',points:[[-32000,-5400],[-24000,-5400],[-24000,-9000],[-32000,-9000]]}
assert.deepEqual(AtlasMapContacts.prepare([fitted,house]).buildings,[{index:1,road:0,side:'left'}])
assert.deepEqual(AtlasMapContacts.prepare([{...fitted,walks:undefined},house]).buildings,[])
const clone=AtlasMapEdits.modify([fitted],0,{type:'duplicate',dx:0,dy:18000})
assert.deepEqual(clone[0].walks,clone[1].walks)
assert.notEqual(clone[0].walks.left.ink,clone[1].walks.left.ink)
const normal=decode({...ATLAS.scene,objects:ordinary})
assert.deepEqual(disk(normal),normal)

// Invalid mixed documents are rejected before any partial replacement.
function rejects(source,mutate){
 const item=copy(source)
 mutate(item,item.options,item.options.mapPreset)
 assert.throws(()=>decode({...base,objects:[...ordinary,item]}),Error)
}
for(const row of [null,{},[],{other:curb},{left:null},{left:{...curb,walkWidthMm:1760}},
 {left:{...curb,walkHeightMm:145}},{left:{...curb,ink:{fill:'red'}}},...[null,[],[[.2]],[[.3,.2]],[[0,.4],[.3,.5]],[[.5,1.1]],[[-.1,.2]],
  [['0',.2]],Array(129).fill([0,.1])].map(gaps=>({left:{...curb,gaps}}))])
 rejects(attached,(o,t)=>t.walks=row)
for(const rows of [null,{},[null],[crossing,crossing],[{at:.01,widthMm:3000}],
 [{at:.5,widthMm:7000}],[{...crossing,ink:{fill:'<b>'}}]])
 rejects(attached,(o,t)=>t.crossings=rows)
for(const value of [-1,360,NaN,Infinity,'90',null])
 rejects(street,(o,options,p)=>p.angleDeg=value)
for(const value of [-1,360,NaN,Infinity,'90'])
 rejects(street,(o,options,p)=>p.sourceAngleDeg=value)
for(const points of [null,[],[[0,0]],[[0,0],[0,0]],[[1,2],[3,NaN]],[[1,3,4],[2,4]],
 [[0,0],[4e7,3]],Array.from({length:257},(_,i)=>[i,0])])
 rejects(street,(o,options,p)=>p.points=points)
for(const change of [
 o=>o.position[2]=100, o=>o.rotation=45, o=>o.sha256='wrong',o=>o.instanceId='map-1',
 (o,t)=>t.mapPreset=null,(o,t)=>t.lengthMm++, (o,t)=>t.roadWidthMm=1199,
 (o,t)=>t.edgeLines='outer', (o,t)=>t.centerLines=0,(o,t)=>t.roadClass='invalid',
 o=>o.ink.fill='javascript:bad',o=>Object.assign(o,native('alien','street_furniture.bench',0),{options:o.options})
])rejects(street,change)
for(const change of [
 (o,t)=>t.widthMm++, (o,t)=>t.depthMm++, (o,t)=>t.floors=25,
 (o,t)=>t.buildingType='apartment', (o,t,p)=>p.points=[[0,0],[5000,5000],[5000,0],[0,5000]]
])rejects(lots[0],change)
assert.throws(()=>decode({...mixed,mapShapes:[road]}))
assert.throws(()=>decode({...base,objects:ordinary,mapShapes:[{...road,assetId:'map-1'}]}))
assert.throws(()=>decode({...base,objects:[],mapShapes:[buildings[0],buildings[0]]}))
// A map bearing is local numeric data. Never let scene options index
// arbitrary catalogue views, mount a road, or keep a dangling host.
const angled=(options,code='vehicle.car')=>decode({...base,objects:[street,{...native('vehicle',code,270),options}]}).objects[0]
const pose={mapAngleDeg:-28.47,mapRoadId:street.instanceId}
const car=angled(pose)
assert.equal(AtlasBearing.angle(car),241.53)
assert.deepEqual(car.options,pose)
assert.deepEqual(angled({...pose,directionLocked:true}).options,{mapAngleDeg:-28.47,directionLocked:true})
assert.deepEqual(angled({...pose,mapRoadId:'missing'}).options,{mapAngleDeg:-28.47})
for(const bad of [NaN,Infinity,-45.1,45.1,'33',null,[],{}])assert.throws(()=>angled({mapAngleDeg:bad}))
for(const bad of [null,0,{},[],'.','road 1','<path>'])assert.throws(()=>angled({mapRoadId:bad}))
assert.throws(()=>angled(pose,'road.straight'))
const copies=(o,n)=>Array.from({length:n},(_,i)=>({...o,instanceId:'test-'+i}))
assert.throws(()=>decode({...base,objects:copies(street,AtlasMapShapes.maxShapes+1)}))
const long=AtlasMapPresets.placement({...road,assetId:'long',points:Array.from({length:256},(_,i)=>[i*30,i*40])})
assert.throws(()=>decode({...base,objects:copies(long,Math.ceil(AtlasMapShapes.maxPoints/256))}))
assert.throws(()=>decode({...base,objects:copies(ordinary[1],3001)}))
console.log('PASS · catalogue presets, legacy migration, exact full sample, four native rotations and invalid inputs')
