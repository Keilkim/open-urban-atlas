// node tools/test_roadlength.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','contacts','striping','lots','forecourt','access','ground',
 'constraints','plots','snapping','assembly','avenue','cornercuts','buildings','mounts','analysis','handles','strokepath','roadstroke'])require('../app/'+name)

const road='road.straight'
for(const turn of [0,90,180,270]){
 const at=(x,y,z=0)=>R.rot([x,y,z],turn).map(n=>n||0)
 function item(id,code,x,y,r=0,options={},z=0){
  const [a,b]=at(x,y)
  return R.create(id,code,a,b,(r+turn)%360,z,options)
 }
 const main=item('a',road,0,0,0,{lengthMm:21000})
 const tile=item('b','sidewalk.paving',10200,5100)
 const [w,d]=turn%180?[7200,21000]:[21000,7200]
 assert.deepEqual(AtlasSnap.size(main),[w,d])
 assert.deepEqual(AtlasConstraints.bounds(main),[-w/2,-d/2,w/2,d/2])
 const aim=item('next',road,14110,5)
 const snap=AtlasSnap.resolve(aim,[main])
 assert.deepEqual(snap.position,at(14100,0))
 assert.equal(snap.targetId,'a')
 const contacts=AtlasContacts.resolve([tile,main]).paving.get('b')
 assert.deepEqual(contacts,[{axis:'y',sign:-1,from:-1500,to:300,baseZ:0,cuts:[]}])

 // Changing length must keep the fixed end and the old sidewalk in place.
 const info=AtlasHandles.spans(main)[0]
 assert.equal(info.key,'lengthMm')
 const longer=AtlasHandles.resized(main,info,1,612,0)
 assert.equal(longer.options.lengthMm,21600)
 assert(!('repeat' in longer.options))
 assert.deepEqual(longer.position,at(300,0))
 assert.deepEqual(AtlasAssembly.plan([main,tile],main,longer).changes,[longer])
 for(const [delta,length] of [[90000,86400],[-90000,100]])
  assert.equal(AtlasHandles.resized(main,info,1,delta,0).options.lengthMm,length)
 const odd=item('odd',road,0,0,0,{lengthMm:10321})
 assert.deepEqual(AtlasHandles.resized(odd,AtlasHandles.spans(odd)[0],-1,0,0),odd)
 // Whole modules are pulled just as freely, and stay modules when they fit.
 const modules=item('whole',road,0,0,0,{repeat:3}),free=AtlasHandles.spans(modules)[0]
 assert.equal(free.key,'lengthMm');assert.equal(free.length,21600)
 assert.equal(AtlasHandles.resized(modules,free,1,1000,0).options.lengthMm,22600)
 assert.deepEqual(AtlasHandles.resized(modules,free,1,7190,0).options,{repeat:4})
 assert.equal(AtlasHandles.measure(AtlasHandles.resized(modules,free,1,7190,0),free).length,28800)
 // A pulled end meets the street ahead, across it, or the next one in line.
 const ahead=item('x',road,20100,0,90,{lengthMm:40000}),pull=AtlasRoadStroke.pull
 for(const [travel,met] of [[2000,null],[4000,13200],[7000,13200],[13200,13200],[14000,13200],[15500,null]])
  assert.equal(pull(main,1,travel,[main,ahead]),met,'street ahead '+travel)
 assert.equal(pull(main,-1,-4000,[main,ahead]),null)
 const inLine=item('l',road,24000,0,0,{lengthMm:20000}),higher=item('h',road,24000,0,0,{lengthMm:20000},300)
 for(const travel of [1500,3000,3500,5000])assert.equal(pull(main,1,travel,[main,inLine]),3500)
 assert.equal(pull(main,1,900,[main,inLine]),null)
 assert.equal(pull(main,1,3000,[main,higher]),null)
 const alley=item('alley',road,0,0,0,{lengthMm:21000,roadWidthMm:3000})
 const lot=x=>item('lot','building.villa',x,-5500,0,{depthMm:8000})
 assert.equal(AtlasAccess.contact(lot(9200),[alley]).p,alley)
 assert.equal(AtlasAccess.contact(lot(10600),[alley]),null)

 function expect(x,y,rotation,type,z=0){
  const other=item('c',road,x,y,rotation,{lengthMm:14400},z)
  for(const objects of [[main,other],[other,main]]){
   const graph=AtlasAnalysis.build({...ATLAS.scene,objects})
   const links=graph.edges.filter(e=>e.basis==='geometry')
   assert.deepEqual(links,type?[{a:'a',b:'c',type,basis:'geometry'}]:[])
  }
 }
 expect(10000,0,180,'connected')     // collinear overlap
 expect(17700,0,0,'connected')       // exact end
 expect(17711,0,0,null)
 expect(0,7200,0,'adjacent')         // parallel side
 expect(0,0,90,'connected')          // crossroads
 expect(6900,3600,270,'connected')   // overlapping elbow
 expect(0,10800,90,'connected')      // T at road edge
 expect(0,10811,90,null)
 expect(14100,10800,90,null)         // corner only
 expect(0,0,90,null,100)             // other elevation
}
console.log('PASS · exact road length, grips, pulled ends, driveway contact, snapping and road links at four angles')
