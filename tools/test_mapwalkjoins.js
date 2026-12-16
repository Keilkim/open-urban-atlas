// node tools/test_mapwalkjoins.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','bearing','inks','striping','ground','constraints','buildings','roadjoins',
 'mapclearance','mapjoins','mapmarkings','mappresets','mapwalkart','mapwalkjoins','mapart','maplayout',
 'mapshapes','mapcontacts'])require('../app/'+name)
const {plan,snap}=AtlasMapWalkJoins
const walk=(walkWidthMm=3000,walkHeightMm=150)=>({walkWidthMm,walkHeightMm})
const road=(points,walks)=>({kind:'road',points,walks,widthMm:4000})
const main=road([[0,0],[24000,0]],{right:walk()})
const facing=(y,height)=>road([[6000,y],[18000,y]],{left:walk(3000,height)})
const edge=[[0,5000],[24000,5000],[0,2000],150]
const exposed=(shapes,objects,layout)=>plan(shapes,objects,layout).exposed(...edge)
const raw=[main],paired=[main,facing(10000)]
const initial=structuredClone(paired)
const two=[[[0,5000],[6000,5000]],[[18000,5000],[24000,5000]]]
assert.equal(exposed(raw),null)
assert.deepEqual(exposed(paired),two)
assert.deepEqual(exposed([main,facing(9000)]),two)
assert.equal(exposed([main,facing(10001)]),null)
assert.equal(exposed([main,facing(9000,100)]),null)
assert.deepEqual(plan(paired).exposed([18000,5000],[6000,5000],[12000,8000],150),[])
assert.deepEqual(plan(paired).exposed([24000,5000],[0,5000],[0,2000],150),
 two.slice().reverse().map(p=>p.slice().reverse()))
// On a skewed bank the hidden interval is bounded by actual crossings,
// not by the corners of the axis-aligned bounding box.
const skew=road([[6000,8000],[18000,11000]],{left:walk()})
const [[,a],[b]]=exposed([main,skew])
assert.ok(Math.abs(a[0]-6750)<.001,a)
assert.ok(Math.abs(b[0]-(5000*Math.sqrt(17)-6000))<.001,b)
const item={position:[12000,2900,0],options:walk(1800)}
const match=(shapes,width,objects=[])=>snap(shapes,0,'right',walk(width),item,[0,1],objects,300)
assert.equal(match(paired,2800),3000)
assert.equal(match([main,facing(10004)],2900),3100)
assert.equal(match(paired,3400),null)
assert.equal(match([main,facing(10000,0)],2800),null)
assert.equal(match([main,facing(19001)],12000),null)
assert.equal(match(raw,2800),null)

// Both edges must lose their outline. The catalogue mask is expressed in
// tile coordinates. Moving or deleting the tile restores the original.
const tile={instanceId:'p',code:'sidewalk.paving',position:[12000,6500,0],options:{},rotation:0}
const source=structuredClone(tile)
const tileRuns=[[[0,5000],[10500,5000]],[[13500,5000],[24000,5000]]]
for(const [rotation,axis,sign] of [[0,'y',-1],[90,'x',-1],[180,'y',1],[270,'x',1]]){
 const block={...tile,rotation}
 assert.deepEqual(exposed(raw,[block]),tileRuns)
 assert.deepEqual(plan(raw,[block]).tiles.get('p'),[{axis,sign,from:-1500,to:1500,draw:false}])
}
const overlap={...tile,position:[12000,6000,0]}
const step={...overlap,options:walk(3000,100)}
assert.deepEqual(exposed(raw,[overlap]),tileRuns)
assert.equal(exposed(raw,[step]),null)
assert.equal(exposed(raw),null)
assert.equal(match(raw,2800,[tile]),3000)
assert.equal(match(raw,2800,[step]),null)
const clipped={network:{covered:new Set(['p'])}}
assert.equal(exposed(raw,[tile],clipped),null)
assert.equal(match(raw,2800,[tile]),null)
const contacts=AtlasMapContacts.prepare(raw)
assert.equal(contacts.check(overlap),undefined)
assert.equal(contacts.check(step).issue,'보도와 겹침')
assert.equal(contacts.check({...overlap,position:[12000,3000,0]}).issue,'차도와 겹침')
assert.equal(contacts.check({...tile,code:'vehicle.car',position:[12000,4000,0]}).issue,'보도와 겹침')
assert.deepEqual(tile,source)
assert.deepEqual(paired,initial)

// With a reduced arc budget, a bank must never hide its own curved outline.
const district=Array.from({length:400},(_,i)=>{
 const d=i*50000
 return road([[d,0],[d+20000,0],[d+20000,18000]],{left:walk()})
})
assert.ok(AtlasMapWalkArt.detail(district)<20)
const scene=AtlasInks.preset('diagram')
function firstOutline(contacts){
 const [part]=AtlasMapArt.parts(district,45,scene.style,scene.ink,undefined,contacts)
 const group=part.html.match(/<g data-map-walk="left".*?<\/g>/)[0]
 return group.match(/<path [^>]*data-stroke="outerStroke"[^>]*>/)[0]
}
assert.equal(firstOutline(plan(district)),firstOutline(null))
console.log('PASS · touching, overlapping and slanted walks, snap, native tile seams, collision review and dense curves')
