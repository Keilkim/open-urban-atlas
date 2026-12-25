// node tools/test_street_overlap.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','contacts','striping','ground','constraints','plots','assembly','roadjoins'])require('../app/'+file)
const C=AtlasConstraints,road='road.straight',walk='sidewalk.paving'
const blocked=(plan,id)=>{
 assert.equal(plan?.blockerId,id)
 assert.match(plan.message,/[가-힣]/u)
}
for(const angle of [0,90,180,270]){
 const at=(x,y,z=0)=>R.rot([x,y,z],angle)
 const item=(id,code,x,y,options={},turn=0)=>R.create(id,code,...at(x,y).slice(0,2),(angle+turn)%360,0,options)
 const main=item('main',road,-778,13,{repeat:3})
 const parallel=item('parallel',road,-778,9213,{repeat:3},180)
 const drag={...parallel,position:at(-778,4200)}
 const objects=[main,parallel],before=structuredClone(objects)
 blocked(AtlasAssembly.plan(objects,parallel,drag),'main')
 blocked(C.check([main],null,drag),'main')
 assert.deepEqual(objects,before)
 assert.equal(C.check([main],null,{...drag,position:at(-778,7213)}),null)
 assert.equal(C.check([main],null,{...drag,position:at(-778,4200,150)}),null)
 assert.equal(C.check([main],drag,{...drag,position:at(-778,4700)}),null)
 blocked(C.check([main],drag,{...drag,position:at(-778,2300)}),'main')
 const first=item('tile',walk,27,7415,{walkHeightMm:150,repeat:1})
 const onto={...first,position:at(200,13)}
 blocked(AtlasAssembly.plan([main,first],first,onto),'main')
 blocked(C.check([main],null,onto),'main')
 assert.equal(C.check([main],null,{...onto,options:{site:true}}),null)
 const row=Array.from({length:7},(_,i)=>item('w'+i,walk,-7978+i*3000,13,{pavingGroup:'row',repeat:1}))
 const over=item('over',road,-778,2113,{repeat:3})
 blocked(C.check(row,null,over),'w0')
 const tile=item('bank',walk,0,5113,{repeat:6})
 const branch=item('branch',road,0,7213,{repeat:3},90)
 assert.equal(C.check([main,tile],null,branch),null)
 // A T's shared area is 7.2 × 7.2 m. Turning a short arm around
 // its centre would overlap less, but now the two runs are parallel.
 for(const offset of [3600,3800,6800]){
  const arm=item('arm',road,0,13+offset,{lengthMm:7200+offset*2},90)
  const turned={...arm,rotation:(angle+180)%360}
  assert.equal(C.check([main],null,arm),null)
  blocked(C.check([main],arm,turned),'main')
  blocked(AtlasAssembly.plan([main,arm],arm,turned),'main')
  assert.equal(C.check([main],arm,{...turned,position:at(0,7213)}),null)
 }
 const wide=item('wide',road,0,0,{repeat:4,roadWidthMm:19200})
 const short=item('short',road,0,0,{},90)
 const outside={...short,position:at(0,13600)}
 blocked(C.check([wide],outside,short),'wide')
 blocked(C.check([short],null,wide),'short')
 assert.equal(C.check([wide],short,outside),null)
 assert.equal(C.check([wide],null,{...short,position:at(0,6500)}),null)
 assert.equal(C.check([wide],null,{...short,position:at(0,0,150)}),null)
 const narrow=item('narrow',road,0,-5600,{repeat:4,roadWidthMm:3000})
 blocked(C.planWidth([narrow,short],narrow,{...wide,instanceId:'narrow',position:narrow.position}),'short')
 const square=item('square',walk,0,5113)
 assert.equal(C.check([main,square],null,branch),null)
 blocked(C.check([square],null,branch),'square')
 blocked(C.check([square],null,{...branch,rotation:angle}),'square')
 assert.equal(C.check([main],null,{...branch,position:at(0,13)}),null)
 const cut=item('cut','curb.ramp',0,4663,{widthMm:1800},180)
 blocked(C.check([main,tile,cut],null,branch),'cut')
 assert.equal(C.check([{...onto,options:{site:true}}],null,over),null)
 assert.equal(C.check([tile],null,main),null)
 const attached=AtlasAssembly.plan([main,tile],main,{...main,position:at(0,5300)})
 assert.equal(attached.changes.length,2)
}
console.log('PASS · parallel roads, paving, ramps, shared kerbs, T/X branches and legacy edits')
