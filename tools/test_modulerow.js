// node tools/test_modulerow.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
require('../app/catalog')
require('../app/bearing')
require('../app/constraints')
const {supports,plan,bike,bikeMarks}=require('../app/modulerow')
for(const name of ['snapping','modulepath','modules'])require('../app/'+name)
const fence='street_furniture.fence',hedge='landscape.hedge',strip='landscape.green_strip'
const trench='drainage.trench',high='curb.straight.high',low='curb.straight.low'
const seed=(code,angle=0,options={})=>R.create('pending',code,170,-210,angle,150,options)
const at=(o,x,y=0)=>[o.position[0]+x,o.position[1]+y,o.position[2]]
for(const code of ['road.straight','street_furniture.bench','__proto__'])assert(!supports(code))

for(const [code,length,tile] of [[fence,3600,false],['street_furniture.construction_fence',2400,true],
 [hedge,2200,false],[strip,6000,true],['road.lane.bike',4800,false],
 [trench,1800,true],[high,1200,true],[low,1200,true]]){
 assert(supports(code))
 for(const angle of [0,90,180,270]){
  const first=seed(code,angle,{walkHeightMm:100})
  const before=structuredClone(first),vertical=angle%180!==0
  const point=(a,b)=>vertical?at(first,b,a):at(first,a,b)
  const single=plan([],first,point(0,200))
  assert.equal(single.items.length,1)
  assert.equal(single.items[0].rotation,angle)
  for(const sign of [-1,1]){
   const distance=sign*length*25
   for(const turn of [false,true]){
    const end=turn?point(60,distance):point(distance,60)
    const row=plan([],first,end)
    assert.deepEqual(row,plan([],first,end))
    assert.equal(row.issue,null)
    assert.equal(row.items.length,tile?3:26)
    if(tile)assert.deepEqual(row.items.map(o=>o.options.repeat),[12,12,2])
    const cells=[]
    for(const item of row.items){
     assert.deepEqual(Object.keys(item).sort(),['code','options','position','rotation'])
     assert.equal(item.rotation,(angle+(turn?90:0))%360)
     assert.equal(item.options.walkHeightMm,100)
     if(!tile)assert(!('repeat' in item.options))
     const n=item.options.repeat||1
     for(let i=0;i<n;i++){
      const d=sign*length*(i-(n-1)/2)
      cells.push(item.rotation%180?at(item,0,d):at(item,d))
     }
    }
    assert.deepEqual(cells,Array.from({length:26},(_,i)=>turn?point(0,i*sign*length):point(i*sign*length,0)))
    row.items[0].options.walkHeightMm=0
    row.items[0].position[2]=22
    assert.equal(row.items[1].options.walkHeightMm,100)
    assert.deepEqual(first,before)
   }
   const locked={...first,options:{directionLocked:true}}
   const row=plan([],locked,point(sign*length,distance))
   assert.equal(row.items.reduce((n,o)=>n+(o.options.repeat||1),0),2)
   assert(row.items.every(o=>o.rotation===angle&&o.options.directionLocked))
  }
 }
}
// A single coarse pointer event must not pack dozens of parallel fence panels.
const first=seed(fence),end=at(first,-50,19500)
assert.equal(plan([],first,end).items.length,6)
const existing=R.create('old',fence,...at(first,3600).slice(0,2),180,150)
assert.equal(plan([existing],existing).existing,'old')
assert.equal(plan([existing],first).items.length,1) // shared end
assert.deepEqual(plan([existing],first,at(first,7200)).items.map(o=>o.position),[at(first,0),at(first,7200)])
const overlap={...existing,position:at(first,3500)}
assert.equal(plan([overlap],first).issue.blockerId,'old')
assert.equal(plan([{...overlap,position:[...overlap.position.slice(0,2),0]}],first).issue,null)
const planted=seed(strip)
const old=R.create('planted',strip,15170,-210,180,150,{repeat:2})
assert.equal(plan([old],{...old,options:{}}).existing,'planted')
for(const reverse of [false,true]){
 const start=reverse?{...planted,position:at(planted,30000)}:planted
 const row=plan([old],start,at(start,reverse?-30000:30000))
 const expected=[at(planted,3000),at(planted,27000)]
 assert.deepEqual(row.items.map(o=>o.position),reverse?expected.reverse():expected)
 assert.deepEqual(row.items.map(o=>o.options.repeat),[2,2])
}
const kerb=seed(high)
assert.equal(plan([seed(low)],kerb).issue.blockerId,'pending')
assert.equal(plan([R.create('house','building.commercial',170,-210)],kerb).issue.blockerId,'house')
assert(plan([],first,at(first,3600*3000)).issue)
assert(plan([],planted,at(planted,6000*10000)).issue)
const busy=Array.from({length:833},(_,i)=>R.create('p'+i,'sidewalk.paving',0,i*3000,0,0,{repeat:12}))
// A fence running through the protected tree must fail even below the cap.
const tree=R.create('tree','landscape.ginkgo',0,0,0,0,{guard:true,grate:true})
assert.equal(plan([tree],first).issue.blockerId,'tree')
// Keep the same part count clear of the test row for the exact limit.
busy.push({...tree,position:[-6000,0,0]})
assert.equal(plan(busy,first).issue,null)
assert(plan(busy,first,at(first,3600)).issue)

// A slanted map host defines the row axis. A large cross-track movement
// must neither rotate it to the next quadrant nor inflate the repeat count.
const {outline,join,conflict}=AtlasModules
const close=(p,q)=>assert(Math.hypot(p[0]-q[0],p[1]-q[1])<1e-6,[p,q].join(' vs '))
for(const [rotation,mapAngleDeg] of [[0,22.12],[90,-45],[180,0],[270,-13.68],[0,-32.01]]){
 const options={mapAngleDeg,mapRoadId:'survey'}
 const t=(rotation+mapAngleDeg)*Math.PI/180,c=Math.cos(t),s=Math.sin(t)
 const pos=(u,v=0)=>[170+c*u-s*v,-210+s*u+c*v,150]
 for(const sign of [-1,1]){
  const seedStrip=seed(strip,rotation,options)
  const row=plan([],seedStrip,pos(sign*6000*25,200000))
  assert.equal(row.issue,null)
  assert.deepEqual(row.items.map(o=>o.options.repeat),[12,12,2])
  row.items.forEach((o,i)=>{
   assert.equal(o.rotation,rotation)
   assert.equal(o.options.mapAngleDeg,mapAngleDeg)
   assert.equal(o.options.mapRoadId,'survey')
   close(o.position,pos(sign*6000*[5.5,17.5,24.5][i]))
   o.instanceId='strip'+i
  })
  const retrace=plan([row.items[1]],seedStrip,pos(sign*6000*25))
  assert.equal(retrace.issue,null)
  assert.deepEqual(retrace.items.map(o=>o.options.repeat),[12,2])
  assert(!conflict(row.items[0],row.items.slice(1)))
  const overlap={...row.items[0],position:pos(sign*6000*5.5+sign*10)}
  assert.equal(conflict(overlap,row.items.slice(1)).blockerId,'strip1')
  const probe={...seed(strip),position:pos(sign*6000*26+88,120)}
  const snap=join(probe,row.items,300)
  assert.equal(snap.rotation,rotation)
  assert.equal(snap.options.mapRoadId,'survey')
  assert.equal(snap.options.mapAngleDeg||0,mapAngleDeg)
  assert.equal(snap.options.repeat,undefined)
  close(snap.position,pos(sign*6000*26))
  const lane=plan([],seed(bike,rotation,options),pos(sign*4800*9,323)).items
  assert.equal(lane.length,10)
  lane.forEach((o,i)=>{o.instanceId='bike'+i;close(o.position,pos(sign*4800*i))})
  assert.deepEqual([...bikeMarks(lane)],sign>0?['bike0','bike4','bike8']:['bike9','bike5','bike1'])
 }
 const panel=seed(fence,rotation,options),width=ATLAS.items[fence].design.dimensions[1]
 const points=[]
 outline(panel,p=>{points.push(p);return p},45,1)
 assert.equal(points.length,12)
 close(points[0],pos(-5400,-width/2))
 close(points[8],pos(-1800,-width/2))
 close(points[10],pos(1800,width/2))
 const rotated={...panel,rotation:(rotation+90)%360,instanceId:'turned',position:pos(3400)}
 assert.equal(plan([rotated],panel,pos(7200)).issue.blockerId,'turned')
 assert.equal(join({...panel,options:{...options,directionLocked:true}},[rotated],900),undefined)
}
console.log('PASS · 8 module rows, 4 directions, map bearings, lock, joins, repeat, bike marks, retracing and limits')
