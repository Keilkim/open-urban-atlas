// Exercise the same reader as submitted facilities, scene files and the owner CLI.
'use strict'
const assert=require('node:assert/strict')
globalThis.Recipes=require('../app/recipes')
require('../app/extrude')
require('../app/facility')
require('../app/daylight')
const F=globalThis.AtlasFacility,D=globalThis.AtlasDaylight
const plain={nameKo:'매점',color:'#317765',widthMm:2400,heightMm:1800,depthMm:600,
 profile:[[0,0],[1,0],[1,1],[.7,1],[.7,.5],[.5,.5],[.5,1],[0,1]],details:[]}
const original=JSON.parse(F.serialize(plain))
assert.deepEqual(F.parse(JSON.stringify(original)),plain)
assert.ok(!Object.hasOwn(F.read({...plain,lights:[]}),'lights'))
const lit={...plain,lights:[[.125,.25],[.5,.5],[.875,.75]],stretch:{axis:'x',startMm:300,endMm:2100,baseMm:2400}}
assert.deepEqual(F.parse(F.serialize(lit)),lit)
assert.deepEqual(F.library({'drawing.1':lit})['drawing.1'],lit)
for(const lights of [null,false,'',{},[null],[1],[[1,0,'x']],[[.2]],[[NaN,.1]],[[.5,'1']],[[0,Infinity]],
  [[0,-.1]],[[1.1,0]],[[.6,.7]],[[0,0],[0,0]],Array.from({length:13},(_,i)=>[i/13,0])]){
 const invalid={...plain,lights}
 assert.throws(()=>F.read(invalid))
 assert.throws(()=>F.parse(JSON.stringify({...original,drawing:invalid})))
}
assert.throws(()=>F.parse(JSON.stringify({...original,drawing:{...lit,extra:'bad'}})))
// The fixed ends remain 300 mm wide after the sample shop gets wider.
const scaled={...lit,widthMm:4800,depthMm:1200,heightMm:3200}
const anchors=[[-2100,600,2400],[0,600,1600],[2100,600,800]]
const project=([x,y,z],angle)=>{
 const [u,v]=Recipes.rot([x,y],angle-45)
 return [(u-v)*.8660254,(u+v)*.5-z]
}
globalThis.AtlasInks={current:()=>({mode:'original'})}
const scene={style:{windowFill:'#445566'},drawings:{'drawing.1':lit},
 environment:{...D.presets.night,shadow:0}}
for(const view of [45,135,225,315])for(const rotation of [0,90,180,270]){
 const angle=(view+rotation)%360,front=angle===45||angle===315
 const lamps=D.drawingLights(scaled,angle)
 assert.equal(lamps.length,3)
 lamps.forEach(({source,front:visible},i)=>{
  assert.deepEqual(source,project(anchors[i],angle))
  assert.equal(visible,front)
 })
 const item={x:1300,y:-100,code:'drawing.1',instanceId:'test',angle,html:'',options:F.sizes(scaled)}
 const fx=D.lighting({...scene,view},[item],project)
 assert.equal(fx.halos.has('test'),front)
 assert.equal(fx.floor.match(/url\(#lightPool\)/g).length,3)
 assert.equal(fx.boxes.length,front?6:3)
 if(front)for(const {source:[x,y]} of lamps)assert.ok(fx.halos.get('test').includes('translate('+(item.x+x)+' '+(item.y+y)+')'))
 const off=D.lighting({...scene,view,environment:{...scene.environment,lamps:0}},[item],project)
 assert.equal(off.floor,'')
 assert.equal(off.halos.size,0)
}
console.log('PASS · facility light validation, fixed ends, 16 rotations, mounting offset, rear occlusion, lamp power')
