// node tools/test_stopbase.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','striping','contacts','lots','forecourt','access','ground'])require('../app/'+name)
const G=AtlasGround,platform='transit.bus_stop.platform',assembly='transit.bus_stop.assembly',shelter='transit.bus_stop.shelter'

// In the editor's sample the shelter sits directly on the junction sidewalk.
// Pointer height and roof height must never affect the passenger's footing.
const sample=require('../scenes/scramble.json').objects
const roof=sample.find(o=>o.code===shelter)
assert.equal(G.support(roof,roof.position),undefined)
for(const z of [0,150,2850]){
 const point=[...roof.position.slice(0,2),z]
 assert.equal(G.surface(sample,point).z,150)
 assert.equal(G.surface([roof],point).z,0)
}

for(const code of [platform,assembly])for(const rotation of [0,90,180,270]){
 const at=(u,v)=>R.rot([u,v],rotation).slice(0,2).map((n,i)=>n+[6000,-4200][i])
 const stop=R.create('stop',code,...at(0,0),rotation,0,{liftMm:35})
 const paving=R.create('p','sidewalk.paving',...at(0,0),rotation,0,{walkHeightMm:150})
 const person=(id,x,y,liftMm=0)=>R.create(id,'people.standing',...at(x,y),0,0,{liftMm})
 const inner=person('centre',-440,-240,20),end=person('end',2500,0),other=person('after',0,2500)
 const far=person('far',10000,0,45)
 const scene=[inner,end,other,far,paving,stop]
 // A passenger may be earlier in the file than either supporting surface.
 G.settle(scene,null,stop)
 const parts=R.expand(stop).parts
 const slab=parts.find(o=>o.code===platform)
 assert.equal(slab.position[2],185)
 if(code===assembly){
  const child=parts.find(o=>o.code===shelter)
  assert.deepEqual(child.position,[...inner.position.slice(0,2),335])
  assert.equal(G.surface(scene,child.position).z,child.position[2])
 }
 assert.equal(inner.position[2],355)
 assert.equal(end.position[2],335)
 assert.equal(G.surface(scene,stop.position,stop.instanceId).z,150)
 for(const [x,y] of [[3000,1300],[-3000,-1300],[3001,0],[0,-1301]]){
  const point=at(x,y),support=G.support(stop,point)
  assert.equal(support?.z,G.support(slab,point)?.z)
  assert.equal(support?.id,Math.abs(x)<=3000&&Math.abs(y)<=1300?'stop':undefined)
 }
 // Changing the tile moves the whole platform, even outside the tile.
 const before=structuredClone(paving)
 paving.options.walkHeightMm=200
 G.settle(scene,before,paving)
 assert.equal(inner.position[2],405)
 assert.equal(end.position[2],385)
 const old=structuredClone(stop)
 stop.rotation=(rotation+90)%360
 G.settleMany(scene,[old,stop])
 assert.equal(end.position[2],0)
 assert.equal(other.position[2],385)
 const here=structuredClone(stop)
 stop.position.splice(0,2,...at(10000,0))
 G.settle(scene,here,stop)
 assert.equal(other.position[2],0)
 assert.equal(inner.position[2],220)
 assert.equal(far.position[2],230)
 scene.pop()
 G.settle(scene,stop,null)
 assert.equal(far.position[2],45)
}
console.log('PASS · shelter on the sample sidewalk, separate and assembled platforms, rotations, lift and re-settling')
