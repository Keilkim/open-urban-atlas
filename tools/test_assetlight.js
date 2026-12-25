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

const settings=[{color:'#ff8040',intensity:125,aimDeg:30,reachMm:3200},null,{intensity:0}]
const directed={...scaled,lightSettings:settings}
assert.deepEqual(F.parse(F.serialize(directed)),directed)
assert.deepEqual(F.library({'drawing.1':directed})['drawing.1'],directed)
assert.deepEqual(F.read({...scaled,lightSettings:[null,null,null]}),scaled)
assert.throws(()=>F.read({...plain,lightSettings:settings}))
for(const invalid of [null,false,3,{},[],[null],[null,null,null,null]])assert.throws(()=>F.read({...scaled,lightSettings:invalid}))
for(const bad of [false,[],{color:'#f0f'},{color:'<svg>'},{color:'#ff2233" onload="'},{intensity:-1},
 {intensity:201},{intensity:1.25},{aimDeg:91},{aimDeg:NaN},{reachMm:-100},{reachMm:12100},
 {reachMm:123},{reachMm:'400'},{bad:'property'}]){
 assert.throws(()=>F.read({...scaled,lightSettings:[null,bad,null]}))
}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-8,[a,b])
for(const angle of [45,135,225,315]){
 const [a,b,c]=D.drawingLights(directed,angle)
 assert.equal(a.color,'#ff8040')
 assert.equal(a.gain,1.25)
 assert.equal(b.directed,false)
 assert.equal(c.gain,0)
 const target=project([-2100+1600,600+3200*Math.cos(Math.PI/6),0],angle)
 close(a.pool[0],target[0]);close(a.pool[1],target[1])
 const item={x:0,y:0,angle,code:'drawing.1',instanceId:'light',options:F.sizes(directed),html:''}
 const fx=D.lighting({...scene,drawings:{'drawing.1':directed},view:angle},[item],project)
 assert.match(fx.gradients,/stop-color="#ff8040"/)
 assert.match(fx.floor,/url\(#lightPoolff8040\)/)
 assert.equal(fx.floor.match(/<ellipse /g).length,2)
 if(a.front)assert.equal(fx.halos.get('light').match(/data-facility-light/g).length,2)
}
async function checkBeam(){
 const blob=AtlasExtrude.glb(directed)
 const data=Buffer.from(await blob.arrayBuffer())
 const json=JSON.parse(data.toString('utf8',20,20+data.readUInt32LE(12)))
 const [spot,plain,off]=json.extensions.KHR_lights_punctual.lights
 assert.equal(spot.type,'spot')
 assert.equal(spot.intensity,1.25)
 close(spot.color[1],((128/255+.055)/1.055)**2.4)
 assert.ok(spot.range>4&&spot.spot.outerConeAngle>0&&spot.spot.outerConeAngle<=Math.PI/2)
 assert.deepEqual(plain,{type:'point'})
 assert.deepEqual(off,{type:'point',intensity:0})
 // Transform the local -Z unit vector by the emitted quaternion.
 const [x,y,z,w]=json.nodes[json.nodes[0].children[0]].rotation
 close(Math.hypot(x,y,z,w),1)
 close(-2*(x*z+w*y),.4)
 close(-2*(y*z-w*x),-.6)
 close(2*(x*x+y*y)-1,.8*Math.cos(Math.PI/6))
 console.log('PASS · per-light presets, scene gain, aim, floor target, muted lamps and GLB spot rotation')
}
checkBeam().catch(error=>{console.error(error);process.exitCode=1})
