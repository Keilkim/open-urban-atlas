// node tools/test_modulerow.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
require('../app/catalog')
require('../app/bearing')
require('../app/constraints')
const {supports,plan,bike,bikeMarks,markOf}=require('../app/modulerow')
for(const name of ['snapping','modulepath','modules'])require('../app/'+name)
const fence='street_furniture.fence',hedge='landscape.hedge',strip='landscape.green_strip'
const trench='drainage.trench',high='curb.straight.high',low='curb.straight.low'
const seed=(code,angle=0,options={})=>R.create('pending',code,170,-210,angle,150,options)
const at=(o,x,y=0)=>[o.position[0]+x,o.position[1]+y,o.position[2]]
for(const code of ['road.straight','street_furniture.bench','__proto__'])assert(!supports(code))

// Every one of these is one object that gets longer, up to twelve pieces each.
for(const [code,length] of [[fence,3600],['street_furniture.construction_fence',2400],
 [hedge,2200],[strip,6000],['road.lane.bike',4800],['street_furniture.bike_rack',2430],
 ['drainage.gutter',1500],['drainage.grate',900],[trench,1800],[high,1200],[low,1200]]){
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
    assert.equal(row.items.length,3)
    assert.deepEqual(row.items.map(o=>o.options.repeat),[12,12,2])
    const cells=[]
    for(const item of row.items){
     assert.deepEqual(Object.keys(item).sort(),['code','options','position','rotation'])
     assert.equal(item.rotation,(angle+(turn?90:0))%360)
     assert.equal(item.options.walkHeightMm,100)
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
assert.deepEqual(plan([],first,end).items.map(o=>o.options.repeat),[6])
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
// Three thousand panels are 250 objects now. The limit is on the pieces drawn, and on the objects of a scene.
assert.equal(plan([],first,at(first,3600*2999)).items.length,250)
assert(plan([],first,at(first,3600*10000)).issue)
assert(plan(Array.from({length:3000},(_,i)=>R.create('n'+i,'street_furniture.bench',0,99000+i*3000)),first).issue)
assert(plan([],planted,at(planted,6000*10000)).issue)
const busy=Array.from({length:833},(_,i)=>R.create('p'+i,'sidewalk.paving',0,i*3000,0,0,{repeat:12}))
// A fence running through the protected tree must fail even below the cap.
const tree=R.create('tree','landscape.ginkgo',0,0,0,0,{guard:true,grate:true})
assert.equal(plan([tree],first).issue.blockerId,'tree')
// Keep the same part count clear of the test row for the exact limit.
busy.push({...tree,position:[-6000,0,0]})
assert.equal(plan(busy,first).issue,null)
assert(plan(busy,first,at(first,3600)).issue)

// A row leaves out what stands in its way and goes on behind it. A strip in one
// piece is parted there. Kerbs and lanes are of no use with holes in them.
{
 const ground=(code,x=0,y=0,angle=0,options={})=>R.create('seed',code,x,y,angle,0,options)
 const things=[R.create('tree','landscape.tree',9000,0),R.create('road','road.straight',30000,0,90)]
 for(const code of [fence,hedge,strip,'street_furniture.construction_fence']){
  const step=ATLAS.items[code].design.dimensions[0],to=[45000,200,0]
  for(const back of [false,true]){
   const row=back?plan(things,ground(code,45000),[0,200,0]):plan(things,ground(code),to)
   assert.equal(row.issue,null)
   const boxes=row.items.map(o=>AtlasConstraints.bounds(o)).sort((a,b)=>a[0]-b[0])
   for(const [l,,r] of boxes)assert(r<=26400||l>=33600,code+' stands in the street')
   for(const o of row.items)assert.equal(AtlasConstraints.check(things,null,o),null)
   assert.deepEqual([...new Set(row.left.map(l=>l.blockerId))].sort(),['road','tree'])
   const cells=row.items.reduce((n,o)=>n+(o.options.repeat||1),0)
   assert.equal(cells+row.left.length,1+Math.round(45000/step),code)
   assert(boxes[0][0]<3600&&boxes.at(-1)[2]>42000,code+' does not reach both ends')
  }
  assert.equal(plan(things,ground(code,9000)).issue.blockerId,'tree')
  assert.equal(plan(things,ground(code,30000,0,90),[30000,step/2,0]).issue.blockerId,'road')
 }
 const house=[R.create('house','building.house',12000,0)]
 assert.equal(plan(house,ground(high),[24000,0,0]).issue.blockerId,'house')
}
// Turning off from another row it starts at the side of that row. On the last
// piece it closes the corner, further in it goes to the nearest joint.
for(const code of [fence,hedge,'street_furniture.construction_fence']){
 const [step,depth]=ATLAS.items[code].design.dimensions
 const row=plan([],R.create('seed',code,0,0),[step*4,0,0]).items.map((o,i)=>({...o,instanceId:'row'+i})),far=step*4.5
 const from=(hand,to,extra)=>plan(row,{...R.create('seed',code,...hand)},[...to,0],null,{hand:[...hand,0],reach:900,...extra})
 const cells=({items})=>items.flatMap(o=>{
  const [l,t,r,b]=AtlasConstraints.bounds(o)
  return [[l,t,r,b].map(Math.round)]
 })
 for(const side of [1,-1]){
  for(const x of [far,far-step*.6,far+500]){
   const turned=from([x,60],[x+40,side*step*2.9])
   assert.equal(turned.issue,null)
   const all=cells(turned),span=i=>all.map(b=>b[i])
   assert(all.every(b=>b[0]===far-depth&&b[2]===far),code+' leaves the corner open')
   assert.equal(side>0?Math.min(...span(1)):Math.max(...span(3)),side*depth/2)
   assert.equal(Math.max(...span(3))-Math.min(...span(1)),step*3)
   for(const o of turned.items)assert.equal(AtlasConstraints.check(row,null,o),null)
  }
  const branch=cells(from([step*1.6,0],[step*1.6,side*step*2]))
  assert(branch.every(b=>(b[0]+b[2])/2===step*1.5),code+' misses the joint')
 }
 // In line it goes on, drawing back changes nothing, and Alt leaves it alone.
 const on=cells(from([far-200,60],[far+step*2,90]))
 assert.equal(Math.min(...on.map(b=>b[0])),far)
 assert(on.every(b=>b[1]===-depth/2))
 const back=from([far-200,0],[step,30])
 assert(!back.items.length,'drawing back lays '+back.items.length)
 // Released a little off its last piece, the next stroke still turns there.
 const corner=cells(from([far-step*.4,step*.7],[far-step*.4,step*3],{last:[far,0,0]}))
 assert(corner.every(b=>b[2]===far)&&Math.min(...corner.map(b=>b[1]))===depth/2)
}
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
  assert.deepEqual(lane.map(o=>o.options.repeat),[10])
  close(lane[0].position,pos(sign*4800*4.5))
  lane[0].instanceId='lane'
  assert.deepEqual([...bikeMarks(lane)],['lane/0','lane/4','lane/8'])
  assert.deepEqual(markOf(bikeMarks(lane),lane[0]),Array.from({length:10},(_,i)=>i%4===0))
  // Lanes of earlier scenes are ten pieces side by side. They keep their marks.
  const old=Array.from({length:10},(_,i)=>({...seed(bike,rotation,options),instanceId:'bike'+i,position:pos(sign*4800*i)}))
  assert.deepEqual([...bikeMarks(old)],sign>0?['bike0','bike4','bike8']:['bike9','bike5','bike1'])
  assert.equal(markOf(bikeMarks(old),old[sign>0?4:5]),true)
  assert.equal(markOf(bikeMarks(old),old[3]),false)
  // A longer lane goes on with the count of the pieces before it.
  const next={...lane[0],instanceId:'next',position:pos(sign*4800*(10+1)),options:{...lane[0].options,repeat:3}}
  const both=bikeMarks([next,lane[0]])
  assert.equal(both.size,4)
  assert.equal(markOf(both,next).filter(Boolean).length+markOf(both,lane[0]).filter(Boolean).length,4)
 }
 const panel=seed(fence,rotation,options),width=ATLAS.items[fence].design.dimensions[1]
 const points=[]
 outline(panel,p=>{points.push(p);return p},45,1)
 assert.equal(points.length,12)
 close(points[0],pos(-5400,-width/2))
 close(points[8],pos(-1800,-width/2))
 close(points[10],pos(1800,width/2))
 const rotated={...panel,rotation:(rotation+90)%360,instanceId:'turned',position:pos(3400)}
 // One piece would stand in the other fence. The rest of the row stays.
 const past=plan([rotated],panel,pos(7200))
 assert.equal(past.issue,null)
 assert.equal(past.items.length,2)
 past.items.forEach((o,i)=>close(o.position,pos(7200*i)))
 assert.deepEqual(past.left.map(l=>l.blockerId),['turned'])
 assert.equal(plan([{...rotated,position:pos(100)}],panel).issue.blockerId,'turned')
 assert.equal(join({...panel,options:{...options,directionLocked:true}},[rotated],900),undefined)
}
// The edge of a raised lot. Every row leaves out the piece that it runs through
// and goes on behind it, also a kerb or a drain, which otherwise has no gaps.
{
 const edge=at=>(item,row)=>{
  const half=ATLAS.items[item.code].design.dimensions[0]*(item.options.repeat||1)/2,x=item.position[0]
  return row&&x-half<at-1&&x+half>at+1?{edge:true,message:'edge',name:'edge'}:null
 }
 const laid=(code,to,at)=>{
  const row=plan([],{...seed(code),position:[0,0,150]},[to,0,150],undefined,undefined,edge(at)),step=ATLAS.items[code].design.dimensions[0]
  assert.equal(row.issue,null)
  const cells=row.items.flatMap(o=>Array.from({length:o.options.repeat||1},(_,i)=>Math.round((o.position[0]-step*((o.options.repeat||1)-1)/2)/step+i)))
  for(const o of row.items)assert.equal(edge(at)(o,true),null)
  return [cells,row.left?.length||0]
 }
 for(const code of ['street_furniture.fence','landscape.hedge','drainage.trench']){
  const step=ATLAS.items[code].design.dimensions[0]
  assert.deepEqual(laid(code,step*5,step*2),[[0,1,3,4,5],1],code)
  // Between two pieces nothing is lost, whatever the strips are stored as.
  assert.deepEqual(laid(code,step*5,step*2.5),[[0,1,2,3,4,5],0],code)
 }
 // One piece alone is no row. It stands where the hand puts it.
 assert.equal(plan([],seed('street_furniture.fence'),undefined,undefined,undefined,edge(0)).items.length,1)
}
console.log('PASS · 11 module rows, 4 directions, map bearings, lock, joins, corners, gaps, repeat, bike marks, retracing, limits and the edge of a raised lot')
