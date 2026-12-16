// node tools/test_mapsites.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','kits','avenue','inks','striping','contacts','roadjoins','sidecorners',
 'lots','forecourt','access','ground','constraints','cornercuts','frontage','modulerow','extrude',
 'facility','daylight','buildings','mounts','scene','haebangchon','mapdata','maplayout',
 'mapshapes','mapclearance','mapjoins','mapedits','mapassets','mappresets','mapzebra','mapfittings','mapcontacts','mapwalkart','mapmarkings'])require('../app/'+name)
for(const name of ['mapblocks','mapsites','maporient','mapart'])require('../app/'+name)
const scene=shapes=>AtlasScene.decode({...ATLAS.scene,objects:[],mapShapes:shapes})
const road=(...points)=>({kind:'road',points,widthMm:4000})
const ring=(w,h)=>road([-w,-h],[w,-h],[w,h],[-w,h],[-w,-h])
const S=AtlasMapSites
const survey=scene([ring(40000,29000),ring(13000,15000)])
const draw=(data,pos,end)=>S.plan(data.mapShapes,S.trace(data,pos),150,end,true)
const tile=draw(survey,[-24000,-4000]).shape
assert.equal(tile.holes.length,1)
assert.equal(tile.axisDeg,0)
assert.equal(S.area(tile),3860000000)
assert.ok(draw(survey,[39000,0]).issue)
const saved=scene([...survey.mapShapes,tile])
assert.equal(draw(saved,[-24000,-4000]).index,2)
assert.equal(AtlasMapOrient.surface(saved.mapShapes,[0,0]),null)
assert.equal(AtlasMapOrient.surface(saved.mapShapes,[-24000,0]).z,150)
assert.equal(AtlasMapOrient.surface(saved.mapShapes,[12900,0]).z,0)
const moved=AtlasMapEdits.modify(saved.mapShapes,2,{type:'move',dx:1000,dy:600})
assert.ok(!moved[2].seed)
assert.deepEqual(moved[2].holes[0][0],[-12000,-14400])
const turned=AtlasMapEdits.modify(moved,2,{type:'rotate',degrees:33.88})
const resized=AtlasMapEdits.modify(turned,2,{type:'resize',widthMm:55000,depthMm:73000})
const look=scene(resized)
const serialize=data=>AtlasMapPresets.save(structuredClone(data))
for(const input of [saved,look]){
 const doc=serialize(input)
 assert.deepEqual(serialize(AtlasScene.decode(doc)),doc)
 const pad=doc.objects.at(-1)
 assert.equal(pad.code,'sidewalk.paving')
 assert.ok(pad.options.site)
 assert.equal(pad.sha256,ATLAS.items[pad.code].sha256)
 for(const view of [45,135,225,315]){
  const art=AtlasMapArt.parts(input.mapShapes,view,input.style,input.ink).at(-1)
  assert.ok(art.ground<0)
  assert.match(art.html,/fill-rule="evenodd"/)
  assert.doesNotMatch(art.html,/NaN|undefined|Infinity/)
 }
 for(const damage of [
  (o,p)=>o.site=false,(o,p)=>o.walkHeightMm=201,(o,p)=>o.widthMm++,
  (o,p)=>p.seed=[0,0],(o,p)=>p.angleDeg=360,(o,p)=>p.holes=[p.points],
  (o,p)=>p.holes=[[['<g>',2]]],(o,p)=>p.points.reverse().splice(1,1),
 ]){
  const copy=structuredClone(doc),o=copy.objects.at(-1).options
  damage(o,o.mapPreset)
  assert.throws(()=>AtlasScene.decode(copy))
 }
}
assert.throws(()=>AtlasScene.decode({...serialize(saved),mapBounds:[4,5,1,1]}))
const after=S.follow(saved.mapShapes,AtlasMapEdits.modify(saved.mapShapes,0,{type:'move',dx:1000,dy:0}))
assert.deepEqual(after[2].points[0],[-39000,-29000])
assert.deepEqual(after[2].holes,tile.holes)
const opened=S.follow(saved.mapShapes,saved.mapShapes.slice(1))
assert.equal(opened[1].seed,undefined)
assert.deepEqual(opened[1].points,tile.points)
const partial=scene([road([-55000,-11000],[55000,11000])])
const cut=draw(partial,[-12000,5000],[15000,-8000]).shape
assert.ok(cut.points.every(([x,y])=>y>=x*.2-1))
assert.ok(Math.abs(cut.axisDeg-11.31)<.01)
const prior=scene([road([-30000,-18000],[30000,18000]),road([-30000,18000],[30000,-18000])])
prior.mapSource='OpenStreetMap'
const restored=draw(prior,[0,12000])
assert.deepEqual(restored.bounds,[-30000,-18000,30000,18000])
assert.equal(restored.shape.points.length,3)
console.log('PASS · clipped lots, legacy crop, angle, joins, editable holes, all views, validation and save/reopen')
