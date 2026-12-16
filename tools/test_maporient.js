// node tools/test_maporient.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','kits','lots','ground','constraints','frontage','roadjoins','maplayout','mapshapes',
 'mapjoins','mapclearance','mapmarkings','mapwalkart','mapzebra','mapcrossing','mapfittings','maporient'])
 require('../app/'+name)
const {orient,supports,surface}=AtlasMapOrient
const item=(code,x,y,rotation=0,options={})=>R.create('fixture',code,x,y,rotation,0,options)
const road=(points,widthMm=7200)=>({kind:'road',points,widthMm,assetId:'street'})
const main=road([[-30000,0],[30000,0]])
const right={walkWidthMm:3000,walkHeightMm:150}
const paved={...main,walks:{right}}
const shop=item('building.commercial',0,12000,0,AtlasLots.preset('retail'))
const bench=item('street_furniture.bench',0,5100)
const car=item('vehicle.car',0,1500)
const original=structuredClone([paved,shop,bench,car])

// The street turns by 22° relative to each of the four catalogue
// directions. Reversing its survey order must preserve the actual pose.
for(const angle of [22,112,202,292]){
 const r=angle-22,t=angle*Math.PI/180
 const rotate=([x,y])=>[Math.round(x*Math.cos(t)-y*Math.sin(t)),Math.round(x*Math.sin(t)+y*Math.cos(t))]
 const points=main.points.map(rotate)
 const shapes=[{...paved,points}]
 const opposite=[{...paved,points:points.slice().reverse(),walks:{left:right}}]
 function verify(o,expected){
  const candidate={...o,position:[...rotate(o.position),0]}
  for(const map of [shapes,opposite]){
   const result=orient(candidate,map)
   assert.equal(result.rotation,(expected+r)%360,o.code)
   assert.ok(result.guide.flat().every(Number.isFinite))
   assert.equal(result.guide[0].length,3)
   assert.equal(orient(candidate,map,{locked:true}),null)
   assert.equal(orient({...candidate,options:{...o.options,directionLocked:true}},map),null)
  }
 }
 verify(shop,180)
 verify(item('building.house',0,-9600),0)
 verify(bench,180)
 verify(item('kit.bus',0,-5600),0)
 verify(car,0)
 verify(item('vehicle.bus',0,-1500),180)
 assert.equal(surface(shapes,rotate([0,5100])).z,150)
 assert.equal(surface(shapes,rotate([0,-5100])),null)
}
assert.deepEqual([paved,shop,bench,car],original)
assert.equal(orient(shop,undefined),null)
assert.equal(orient(item('building.house',0,60000),[main]),null)
assert.equal(orient(item('building.house',44000,-8000),[main]),null)
assert.equal(orient(item('vehicle.taxi',0,5200),[paved]),null)
assert.equal(orient(car,[main,road([[0,-30000],[0,30000]])]),null)
assert.equal(orient({...bench,options:{mount:{id:'host'}}},[paved]),null)
assert.ok(!supports(item('people.standing',0,4400)))
assert.ok(!supports(item('building.storefront',0,4400)))
assert.ok(supports(item('building.school',0,12000)))

// Use the nearby leg of the bend rather than the diagonal chord. A
// rotated drag can have different limits from a single click.
const bend=road([[-30000,0],[0,0],[0,30000]])
assert.equal(orient(item('vehicle.car',-1200,14500),[bend]).rotation,90)
assert.equal(orient(item('vehicle.car',-1200,14500,180),[road(bend.points,4000)]).rotation,90)
assert.equal(orient(item('transit.subway_stairs',-5100,14500,180),[bend]).rotation,180)
assert.equal(orient(item('street_furniture.fence',-5100,14500,90),[bend]).rotation,90)
const fitAt=rotation=>AtlasLots.fit([-4600,6000],[4600,13800],{...shop,rotation})
assert.equal(orient({...shop,position:[0,9900,0]},[main],{fitAt}).rotation,180)
assert.equal(orient(shop,[main],{fitAt:()=>({message:'깊이 확인'})}),null)

// A ground fill must never raise a vehicle lane, a rounded return or
// the pavement beside it. A later walk edit must update the lookup.
const site={kind:'site',assetId:'site',walkHeightMm:200,
 points:[[-24000,-24000],[24000,-24000],[24000,24000],[-24000,24000]],
 holes:[[[10000,10000],[15000,10000],[15000,15000],[10000,15000]]]}
const map=[site,paved]
assert.equal(surface(map,[0,0]).z,0)
assert.equal(surface(map,[0,5500]).z,150)
assert.equal(surface(map,[0,8000]).z,200)
assert.equal(surface(map,[11500,11500]),null)
assert.equal(surface(map,[0,30000]),null)
assert.equal(surface([site,{...paved,walks:{right:{...right,walkHeightMm:0}}}],[0,5500]).z,0)
assert.equal(surface(map,[0,5500]).z,150)
const junction=[site,{...paved,points:[[-30000,0],[0,0],[30000,0]]},road([[0,0],[0,30000]])]
assert.equal(surface(junction,[4200,4200]).z,0)
assert.equal(surface(junction,[6300,6300]).z,150)
assert.equal(surface(junction,[9000,9000]).z,200)
assert.equal(surface([site,road(junction[1].points,2000),junction[2]],[0,-2200]).z,200)
// A return from a flush walk to a raised one must not step at mid-arc.
const mixed=[{...junction[1],walks:{right:{...right,walkHeightMm:0}}},
 {...junction[2],walks:{left:{...right,walkHeightMm:200}}}]
const {center,arc,r}=AtlasMapJoins.cached(mixed).corners.find(c=>c.center[0]>0)
const atArc=i=>arc[i].map((n,j)=>n+(center[j]-n)*750/r)
assert.deepEqual([8,16,24].map(i=>surface(mixed,atArc(i)).z),[31,100,169])
const raised=[site,{...paved,crossings:[{at:.5,widthMm:3000,assembly:true}]}]
assert.equal(surface(raised,[0,3700]).z,0)
assert.equal(surface(raised,[0,4650]).z,75)
assert.equal(surface(raised,[0,6000]).z,150)
assert.equal(surface(raised,[0,-4650]).z,200)
console.log('PASS · map frontage, vehicle lanes, manual direction and walk, road and site levels')
