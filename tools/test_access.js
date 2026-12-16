// Check the same geometry on all four street sides, and after changing public grades.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const f of ['catalog','inks','lots','buildings','forecourt','access','contacts','striping','ground','constraints','section'])require('../app/'+f)
const G=AtlasGround,L=AtlasLots,C=AtlasConstraints,A=AtlasAccess
const scene=L.example()
for(const b of scene.objects)assert.equal(C.check(scene.objects,null,b),null)
for(const rot of [0,90,180,270]){
 const objects=scene.objects.map(o=>({...o,position:Recipes.rot(o.position,rot),rotation:(o.rotation+rot)%360,options:{...o.options}}))
 const garage=objects.find(o=>o.instanceId==='site-garage')
 const bank=objects.find(o=>o.instanceId==='public')
 const road=objects.find(o=>o.instanceId==='street')
 const at=(x,y)=>G.surface(objects,Recipes.rot([x,y],rot)).z
 assert.equal(garage.options.passage,'cut')
 const cut=G.context(objects)
 assert.equal(cut.gaps.get('public').length,1)
 assert.equal(cut.gaps.get('street').length,1)
 assert.equal(cut.entries.get('site-garage').ramp.through,true)
 for(const y of [-6600,-6000,-5500,-4200,-3050,-3000])assert.equal(at(13200,y),0)
 assert.equal(at(11200,-5350),150)
 assert.equal(at(15200,-5350),150)
 assert.equal(at(13200,-12000),-1620)
 garage.options.passage='over'
 assert.equal(G.context(objects).ramps.size,3)
 assert.equal(G.context(objects).entries.get('site-alley').ramp,undefined)
 const snap=A.snap({...garage,position:A.world(garage,0,-410,150)},objects,600)
 assert.deepEqual(snap.position,garage.position)
 assert.equal(snap.rotation,garage.rotation)
 assert.equal(at(13200,-12000),-1620)
 assert.equal(at(13200,-6000),150)
 assert.equal(at(13200,-5150),150)
 assert.equal(at(13200,-4050),75)
 assert.equal(at(13200,-3300),0)
 assert.equal(at(16600,-3300),150)
 assert.equal(at(-4800,-3300),150)
 const walkers=[-11000,-5300,-4050].map((y,i)=>{
  const [a,b]=Recipes.rot([13200,y],rot)
  return Recipes.create('w'+i,'people.walking',a,b,0,at(13200,y))
 })
 objects.push(...walkers)
 const before=structuredClone(bank)
 bank.options.walkHeightMm=0
 G.settle(objects,before,bank)
 assert.equal(garage.position[2],0)
 assert.equal(at(13200,-12000),-1770)
 assert.deepEqual(walkers.map(w=>w.position[2]),[-11000,-5300,-4050].map(y=>at(13200,y)))
 assert.equal(at(13200,-4050),0)
 assert.equal(G.context(objects).ramps.size,0)
 const flat=structuredClone(bank)
 bank.options.walkHeightMm=150
 G.settle(objects,flat,bank)
 assert.equal(G.context(objects).ramps.size,3)
 assert.equal(garage.position[2],150)
 const change=C.planWidth(objects,road,{...road,options:{...road.options,roadWidthMm:7200}})
 assert.ok(change.changes,change.message)
 const widened=objects.map(o=>change.changes.find(t=>o.instanceId===t.instanceId)||o)
 const moved=widened.find(o=>o.instanceId==='site-garage')
 assert.deepEqual(moved.position,Recipes.rot([13200,-16350,150],rot))
 assert.equal(G.context(widened).ramps.size,3)
 assert.deepEqual(moved.options,garage.options)
 for(const walkWidthMm of [1800,3000,4700,12000]){
  const delta=walkWidthMm-3000
  const tile={...bank,position:Recipes.rot([0,-4500-delta/2],rot),options:{...bank.options,walkWidthMm}}
  const house={...garage,position:Recipes.rot([13200,-15750-delta,150],rot)}
  const list=[road,tile,house]
  for(const mode of ['cut','over']){
   const p=AtlasSection.profile(list,house,mode)
   assert.ok(!p.error,p.error)
   assert.equal(p.road,6000+walkWidthMm)
   assert.equal(p.end,p.road+1200)
   assert.equal(p.z(0,p.road-1050),mode==='over'?75:0)
   assert.equal(p.z(0,p.road+100),0)
   assert.equal(p.level,mode==='cut'?0:walkWidthMm===1800?80:150)
  }
 }
 const old=structuredClone(garage)
 garage.options.curbAccess=false
 G.settle(objects,old,garage)
 assert.equal(G.context(objects).ramps.size,2)
 assert.equal(walkers[2].position[2],150)
 garage.options.curbAccess=true
 const xy=Recipes.rot([13200,0],rot)
 const crossing=Recipes.create('conflict',Recipes.crossing,...xy.slice(0,2),rot,0,{roadWidthMm:6000,widthMm:3000})
 objects.push(crossing)
 assert.equal(G.context(objects).ramps.size,2)
 assert.match(G.context(objects).entries.get(garage.instanceId).status,/겹쳐/)
 objects.pop()
 const detached=objects.filter(o=>o!==road)
 assert.equal(G.context(detached).ramps.size,0)
 G.settle(detached,road,null)
 assert.equal(walkers[2].position[2],150)
 G.settle(objects,null,road)
 assert.equal(walkers[2].position[2],75)
 for(const b of objects.filter(o=>o.options.buildingType)){
  assert.deepEqual(L.read(b.code,b.options),b.options)
  const o=b.options
  const p=Recipes.rot([-o.widthMm/2,-o.depthMm/2],rot)
  const q=Recipes.rot([o.widthMm/2,A.front(o)],rot)
  for(const [start,finish] of [[p,q],[q,p]]){
   const r=L.fit(start,finish,b)
   assert.equal(r.message,'')
   assert.deepEqual(r.entry.options,o)
   assert.ok(r.entry.position.every(n=>Math.abs(n)<1e-5))
  }
 }
}
assert.throws(()=>L.read('building.villa',{...L.preset('piloti'),frontDepthMm:13000}))
assert.throws(()=>L.read('building.office',L.preset('piloti')))
assert.throws(()=>L.read('building.villa',{...L.preset('piloti'),passage:'wrong'}))
for(const roadWidthMm of [3000,4500]){
 const alley=Recipes.create('a','road.straight',0,0,0,0,G.read('road.straight',{roadWidthMm}))
 const villa=Recipes.create('b','building.villa',0,-roadWidthMm/2-6000,0,0,L.preset('piloti'))
 assert.equal(C.check([alley],null,villa),null)
 const plan=G.context([alley,villa])
 assert.match(plan.entries.get('b').status,/골목/)
 assert.equal(plan.ramps.size,0)
}
console.log('PASS · 4 street rotations, private yard and basement height, sidewalk level, conflicts and drag bounds')
