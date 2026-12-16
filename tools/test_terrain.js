// node tools/test_terrain.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','bearing','inks','buildings','striping','ground','constraints','slabs','junction',
 'roadjoins','mapclearance','mapjoins','mapmarkings','mapcrossing','mapzebra','mapfittings','mapshapes',
 'mapwalkart','maplayout','mapedits','mappresets','mapart','mapsites','terrain','suncast','avenue'])
 require('../app/'+name)
const T=AtlasTerrain,bounds=[-30000,-20000,30000,20000]
const near=(a,b,eps=.01)=>assert.ok(Math.abs(a-b)<eps,[a,b])
const ascii='ncols 3\nnrows 3\nxllcorner 324\nyllcorner -52\ncellsize 20\nNODATA_value -9999\n'+
 '10 12 15\n11 15 16\n12 11 10'
const hill=T.parse(ascii,bounds)
assert.deepEqual(hill,T.parse('{"heights":[[10,12,15],[11,15,16],[12,11,10]]}',bounds))
assert.equal(hill.originM,15)
for(const [x,y,z] of [[0,0,0],[-30000,-20000,-5000],[30000,0,1000],[15000,10000,-2000],[50000,50000,-5000]])
 near(T.height(hill,[x,y]),z)
for(const text of ['',ascii.replace('10 12','-9999 12'),ascii.replace('10 12','1e99999 12'),
 ascii+' 1','[[1,2],[3,null]]','[[1,2],[3]]','[[1],[]]','[[1,"2"],[3,4]]','[[0,2],[1,30000]]',
 '1'.repeat(T.maxBytes+1)])assert.throws(()=>T.parse(text,bounds))
for(const bad of [{rows:513},{bounds:[20,0,10,1]},{values:[1,3]},{originM:false},{percent:8},
 {values:[...hill.values.slice(1),NaN]},{values:[...hill.values.slice(1),1.01]}])
 assert.throws(()=>T.read({...hill,...bad}))
for(const p of [NaN,-1,61,Infinity,'10'])assert.throws(()=>T.slope(bounds,p,0))
const east=T.slope(bounds,10,90)
near(T.height(east,[10000,700]),1000)
near(T.height(T.slope(bounds,20,0),[5000,10000]),-2000)
near(T.height(null,[3300,5100]),0)
const road={kind:'road',widthMm:7200,points:[[-24000,0],[24000,0]],
 walks:{left:{walkWidthMm:2400,walkHeightMm:150}},crossings:[
  {at:.25,widthMm:3000,assembly:true},{at:.75,widthMm:3000}]}
const building={kind:'building',style:'house',floors:2,points:[[-14000,6000],[-4000,6000],[-4000,14000],[-14000,14000]]}
const site={kind:'site',axisDeg:0,walkHeightMm:100,points:[[4000,6000],[14000,6000],[14000,14000],[4000,14000]]}
const shapes=[road,building,site],{style,ink}=AtlasInks.preset('diagram')
const render=(view,t)=>AtlasMapArt.parts(shapes,view,style,ink,()=> 'fixture',null,t)
const before=structuredClone(shapes)
for(const view of [0,45,75,135,180,225,315]){
 const flat=render(view)
 for(const terrain of [east,hill,T.slope(bounds,60,225)]){
  assert.deepEqual(T.read(JSON.parse(JSON.stringify(terrain))),terrain)
  const bed=T.part(terrain,view)
  assert.match(bed.html,/data-contour-mm=/)
  assert.ok(bed.box.every(Number.isFinite))
  const position=[11000,-5500,150]
  const [sx,sy]=AtlasBearing.camera(view)
  const [u,v]=T.project(terrain,position,view)
  const q=AtlasBearing.rot([v+150+u/1.7320508,v+150-u/1.7320508,150],45-view)
  T.unproject(terrain,q,view).forEach((n,i)=>near(n,position[i]))
  const item={...Recipes.create('bench','street_furniture.bench',...position.slice(0,2),0,150),
   x:u,y:v+T.height(terrain,position),ground:5,angle:view,box:[u-100,v-200,200,400],trans:'translate(0 0)'}
  const bench=T.place(terrain,item,view)
  near(bench.y,v)
  assert.ok(!bench.trans.includes('matrix'))
  assert.deepEqual(bench.position,position)
  const car=T.place(terrain,{...item,code:'vehicle.car'},view)
  assert.ok(car.vehicleMatrix.every(Number.isFinite))
  const paving=T.place(terrain,{...item,ground:0,code:'sidewalk.paving'},view)
  assert.ok(paving.trans.includes('matrix'))
  const list=render(view,terrain)
  assert.notEqual(list[0].html,flat[0].html)
  assert.match(list[0].html,/data-ground="asphalt"/)
  assert.match(list[0].html,/data-map-walk="left"/)
  assert.match(list[0].html,/data-map-crossing="1"/)
  assert.match(list[1].html,/data-foundation=/)
  assert.equal(list[1].depth,flat[1].depth)
  assert.ok(list.every(p=>p.box.every(Number.isFinite)&&!/NaN|Infinity|undefined/.test(p.html)))
  const shadow=AtlasSunCast.draw([...list,car,bench],view,.5,.2,()=>0,terrain)
  assert.ok(shadow.box.every(Number.isFinite))
 }
 assert.deepEqual(render(view),flat)
}
assert.deepEqual(shapes,before)
console.log('PASS · DEM validation, interpolation, slope, pointer, upright furniture, roads, building foundations and shadows')
