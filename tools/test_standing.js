// node tools/test_standing.js — where a drawing that was just made stands
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','bearing','kits','avenue','contacts','striping','ground','slabs','junction','snapping','lots',
 'inks','extrude','facility','daylight','buildings','forecourt','access','constraints','plots','islands','assembly','cornercuts','intersections','frontage','mounts','roadjoins',
 'sidecorners','scene','strokepath','roadstroke','setfit','freespot','maplayout','mapshapes','mapjoins','mapclearance','mapmarkings','mapwalkart','mapzebra','mapcrossing','mapfittings','maporient','standing'])require('../app/'+file)
const C=AtlasConstraints,road='road.straight',walk='sidewalk.paving'
let n=0
const make=(code,x,y,rotation=0,options={})=>R.create('o'+n++,code,x,y,rotation,0,options)
const house=(widthMm=9000,depthMm=7000)=>make('drawing.1',0,0,0,{widthMm,depthMm,heightMm:12000,drawingKind:'building'})
const kiosk=(widthMm=3600,depthMm=1800)=>make('drawing.2',0,0,0,{widthMm,depthMm,heightMm:2600})
function find(item,objects,more={}){
 const before=JSON.stringify([item,objects,more.shapes])
 const place=AtlasStanding.find(item,{objects,at:[0,0],view:45,issue:o=>C.check(objects,null,o),...more})
 assert.equal(JSON.stringify([item,objects,more.shapes]),before,'nothing is changed on the way')
 return place
}
const box=o=>C.bounds(o)
const apart=(a,b)=>C.overlapArea(a,b)<=1
// The front looks along this vector.
const facing=o=>AtlasBearing.rot([0,1,0],o.rotation+(o.options.mapAngleDeg||0))

// Nothing there yet: in the middle, with its front to the person who looks.
for(const item of [house(),kiosk()]){
 const place=find(item,[])
 assert.deepEqual(place.position,[0,0,0])
 const [cx,cy]=AtlasBearing.camera(45),[x,y]=facing(place)
 assert.ok(x*cx+y*cy>0)
}

// A street with a sidewalk on either side. Houses stand behind the sidewalk,
// things of the street on it, both look at the street.
const street=()=>[make(road,0,0,0,{repeat:6}),make(walk,0,5100,0,{repeat:12}),make(walk,0,-5100,0,{repeat:12})]
{
 const objects=street(),place=find(house(),objects),side=Math.sign(place.position[1])
 assert.equal(C.check(objects,null,place),null)
 assert.equal(facing(place)[1],-side)
 assert.ok(Math.abs(Math.min(...box(place).filter((_,i)=>i%2).map(Math.abs))-6600)<2,'flush with the sidewalk')
}
{
 const objects=street()
 for(let i=0;i<5;i++){
  const place=find(kiosk(),objects),side=Math.sign(place.position[1])
  assert.ok(Math.min(...box(place).filter((_,i)=>i%2).map(Math.abs))>=3599,'never on the street')
  assert.equal(facing(place)[1],-side)
  assert.ok(objects.every(o=>o.code!=='drawing.2'||apart(o,place)),'not in the one before')
  objects.push({...place,instanceId:'k'+i})
 }
}
// Trees, people and the end of a crossing are not where it goes.
{
 const spot=find(kiosk(),street()),[x,y]=spot.position
 for(const other of [make('landscape.tree',x,y),make('people.standing',x+400,y),make('crossing.zebra',x,0)]){
  const place=find(kiosk(),[...street(),other]),[l,t,r,b]=box(other),wide=other.code==='crossing.zebra'?1990:0
  assert.ok(!AtlasFreeSpot.meets([l-wide,t-wide,r+wide,b+wide],box(place)),other.code)
  assert.notDeepEqual(place.position,spot.position)
 }
}
// Level ground first, but a slope is better than nothing.
{
 const step=x=>x>0?150:0,place=find(kiosk(),street(),{height:step}),[l,,r]=box(place)
 assert.ok(l>=0||r<=0)
 assert.ok(find(kiosk(),street(),{height:x=>x/10}))
}
// A full crossing: houses on the free arms, kiosks beyond the corners.
{
 const objects=[make('road.intersection.four_way',0,0)]
 const shop=find(house(7000,6000),objects),stand=find(kiosk(),objects)
 assert.equal(C.check(objects,null,shop),null)
 assert.ok(Math.max(...stand.position.slice(0,2).map(Math.abs))>11100)
}
// A street of a map runs at any angle. The house turns with it and leaves it free.
{
 const turn=a=>([x,y])=>[Math.round(x*Math.cos(a)-y*Math.sin(a)),Math.round(x*Math.sin(a)+y*Math.cos(a))]
 for(const a of [0,.4,1.1]){
  const shapes=[{kind:'road',points:[[-40000,0],[40000,0]].map(turn(a)),widthMm:7200,assetId:'street'}]
  const place=find(house(),[],{shapes}),[u,v]=turn(-a)(place.position)
  assert.ok(Math.abs(v)>=3600+3500-60,JSON.stringify(place))
  assert.ok(Math.abs(u)<40000)
  const [fx,fy]=facing(place),across=-Math.sin(a)*fx+Math.cos(a)*fy
  assert.ok(across*Math.sign(v)<-.99,'the front looks at the street')
 }
}
console.log('PASS · in the middle, behind or on the sidewalk, front to the street, clear of trees, people, crossings and each other, level first, mapped streets')
