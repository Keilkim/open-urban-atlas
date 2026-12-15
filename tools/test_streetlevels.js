// node tools/test_streetlevels.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','avenue','shelterparts','shelter','striping','contacts','lots','forecourt','access','ground','snapping'])
 require('../app/'+file)
const A=AtlasAvenue,G=AtlasGround
function projected(item,view){
 const [a,b,h]=R.rot(item.position,view-45)
 return {...item,x:(a-b)*.8660254,y:(a+b)/2-h,angle:(item.rotation+view)%360,
   depth:(a+b)/2,key:item.code,box:[-10000,-10000,20000,20000]}
}
for(const rotation of [0,90,180,270]){
 function at(id,code,x=0,y=0,options={}){
  const [a,b]=R.rot([x,y],rotation)
  return R.create(id,code,1600+a,-850+b,rotation,0,options)
 }
 const walk=at('base','sidewalk.paving',0,0,{walkHeightMm:150})
 const lift=at('elevator',A.lift),stairs=at('flight',A.stairs)
 const wheel=at('wheel','people.wheelchair',0,2050)
 const shade=at('shade',A.shade)
 const person=at('passenger','people.walking',0,1050)
 const scene=[wheel,lift,walk]
 G.settleMany(scene,scene)
 assert.equal(lift.position[2],150)
 assert.equal(wheel.position[2],300)
 for(const [y,z] of [[-1551,undefined],[-1550,450],[50,450],[2050,300],[4050,150],[4051,undefined]])
   assert.equal(G.support(lift,at('p','people.walking',0,y).position)?.z,z)
 const old=structuredClone(walk)
 walk.options.walkHeightMm=200
 G.settle(scene,old,walk)
 assert.equal(wheel.position[2],350)
 assert.equal(G.support(lift,at('p','people.walking',1100,0).position),undefined)
 assert.equal(G.support(shade,person.position),undefined)
 assert.equal(G.support(at('grille',A.vent),person.position),undefined)
 G.settleMany([person,walk,stairs],[stairs,walk])
 assert.equal(stairs.position[2],200)
 assert.equal(person.position[2],-400)
 assert.equal(G.support(stairs,at('p','people.walking',0,2100).position).z,200)
 const tree=at('tree','landscape.ginkgo',0,0,{guard:true,heightMm:8400})
 const parts=G.expand(tree).parts
 assert.equal(parts.length,2)
 assert.deepEqual(AtlasSnap.resolve(at('rail',A.guard,200,-100),[tree],100,500).position,tree.position)
 for(const view of [45,135,225,315]){
  function stack(pair){
   const list=pair.map(x=>projected(x,view)).sort((a,b)=>a.depth-b.depth)
   return AtlasShelter.order(list)
  }
  for(const [structure,inside] of [[lift,wheel],[stairs,person],[parts[1],parts[0]]]){
   const layers=stack([structure,inside])
   assert.deepEqual(layers.map(x=>x.key),[structure.code+'-rear',inside.code,structure.code+'-front'])
   if(structure===stairs)assert.match(layers[1].html,/clip-path="url\(#stair-cut-passenger\)"/)
  }
  const parasol=stack([person,shade])
  assert.equal(parasol.at(-1).code,shade.code)
  assert.equal(parasol.filter(p=>p.code.startsWith('people.')).length,1)
 }
}
console.log('PASS · station stairs, elevator landing and incline, guard snap, tree trunk, shade and passenger ordering at all rotations')
