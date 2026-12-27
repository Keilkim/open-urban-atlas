// node tools/test_mapcontacts.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','constraints','buildings','roadjoins','maplayout','mapshapes','mapedits',
 'mapclearance','mapjoins','mapcontacts'])require('../app/'+file)
const road=(widthMm,...points)=>({kind:'road',points,widthMm})
const item=(code,x,y,rotation=0,options={})=>({instanceId:'a',code,position:[x,y,0],rotation,options})
const main=road(7200,[-30000,0],[0,0],[30000,0])
const branch=road(7200,[0,0],[0,30000])
const source=[main,branch]
const tree=item('landscape.tree',-15000,4200)
const bin=item('street_furniture.bin',4250,4250)
const taxi=item('vehicle.taxi',-16000,2300)
const cycle=item('vehicle.motorcycle',-15000,3000)
const paving=item('sidewalk.paving',-15000,5100)
const original=JSON.stringify({source,tree,bin,taxi,cycle,paving})
const deck=AtlasMapContacts.prepare(source)
assert.equal(deck.check(tree),undefined) // The crown overhangs the road.
assert.equal(deck.check({...tree,options:{grate:true}}).road,0)
assert.equal(deck.check(paving),undefined) // Tangent edges have no area.
assert.equal(deck.check(taxi),undefined)
assert.equal(deck.check(cycle),undefined)
assert.equal(deck.check({...taxi,rotation:90}).issue,'차도 경계에 걸침')
assert.equal(deck.check({...cycle,rotation:90}).issue,'차도 경계에 걸침')
assert.equal(deck.check(item('vehicle.bicycle',-18000,10000)),undefined)
assert.equal(deck.check(item('drainage.manhole',0,0)),undefined)
assert.equal(deck.check(item('people.walking',0,0)),undefined)
// A bollard keeps cars off the sidewalk, so it does not stand on the street.
assert.equal(deck.check(item('street_furniture.bollard',0,0)).issue,'차도와 겹침')
assert.equal(deck.check({...bin,position:[4250,4250,3000]}),undefined)
assert.equal(deck.check({...bin,options:{mount:{}}}),undefined)
assert.equal(AtlasMapContacts.prepare([main]).check(bin),undefined)
assert.equal(AtlasMapContacts.prepare([branch]).check(bin),undefined)
assert.equal(deck.check(bin).issue,'차도와 겹침') // Only in the fillet.
// A large footprint can touch a return with its centre far beyond the
// corner box. An overlapping box alone cannot prove a collision either.
const surface=AtlasMapShapes.surface(source,AtlasMapJoins.cached(source))
const lot=start=>[[start,start],[24000,start],[24000,24000],[start,24000]]
assert.equal(surface.contact(lot(4250)),0)
assert.equal(surface.contact(lot(6500)),undefined)
const widen=AtlasMapEdits.modify(source,0,{type:'set',widthMm:13200})
const updated=AtlasMapContacts.prepare(widen)
assert.equal(updated.assets([paving,tree,taxi]).length,2)
assert.equal(JSON.stringify({source,tree,bin,taxi,cycle,paving}),original)
// A wider branch must not report a fictitious circular end through the far kerb.
const narrow=road(2000,...main.points)
const home={kind:'building',points:[[-2000,-3500],[2000,-3500],[2000,-1600],[-2000,-1600]],style:'house',floors:2}
const junction=AtlasMapContacts.prepare([narrow,branch,home])
assert.deepEqual(junction.buildings,[])
assert.equal(junction.check(item('street_furniture.bin',0,-2500)).issue,'지도 건물과 겹침')
assert.equal(junction.check(item('vehicle.car',0,-2500)).issue,'지도 건물과 겹침')
assert.deepEqual(AtlasMapContacts.prepare([main,branch,home]).buildings,[{index:2,road:0}])
// All four corners, four side centres and the centre of this car are on
// asphalt. A gap between two streets still cuts across its body.
const split=AtlasMapContacts.prepare([road(2800,[-1200,-12000],[-1200,12000]),
 road(1500,[1800,-12000],[1800,12000])])
assert.equal(split.check(item('vehicle.car',0,0)).issue,'차도 경계에 걸침')
const gap=AtlasMapContacts.prepare([road(3200,[-1200,-12000],[-1200,12000]),
 road(2700,[1800,-12000],[1800,12000])])
assert.equal(gap.check(item('vehicle.car',0,0)).issue,'차도 경계에 걸침')
// What the app itself lets stand there is no conflict: a landmark and a building of
// one's own cannot get smaller, so they may touch a house. A drawn one may not.
require('../app/maproom')
const beside=AtlasMapContacts.prepare([main,{kind:'building',points:[[-2000,9000],[2000,9000],[2000,14000],[-2000,14000]],style:'house',floors:2}])
const gate=item('landmark.gwanghwamun',0,0),[l,,r]=AtlasConstraints.bounds(gate)
assert.equal(beside.check({...gate,position:[1900+(r-l)/2,12000,0]}),undefined)
assert.equal(beside.check({...gate,position:[0,6000,0]}),undefined)
const villa=item('building.villa',5400,12000,0,{buildingType:'piloti',widthMm:7600,depthMm:6000,floors:3,frontage:'none',frontDepthMm:0})
assert.equal(beside.check(villa).issue,'지도 건물과 겹침')
console.log('PASS · installed bases, corner-only clashes, width and vehicle rotation, parked cycles, gaps and landmarks between houses')
