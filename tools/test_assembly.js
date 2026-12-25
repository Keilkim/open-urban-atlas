// node tools/test_assembly.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','sizes','kits','levels','streams','contacts','striping','lots','forecourt','access','ground','constraints','plots','snapping','setfit','streamplan'])require('../app/'+name)
const {members,plan}=require('../app/assembly')
assert.equal(AtlasAssembly.plan,plan)
const road='road.straight',paving='sidewalk.paving',cross=R.crossing
const get=(items,id)=>items.find(o=>o.instanceId===id)
const replace=(objects,changes)=>objects.map(o=>get(changes,o.instanceId)||o)
const make=(id,code,x,y,r=0,o={})=>R.create(id,code,x,y,r,0,o)
function freeze(o){
  if(o&&typeof o==='object'){
    Object.freeze(o)
    for(const child of Object.values(o))freeze(child)
  }
  return o
}
function pose(o,rotation,shift){
  const position=R.rot(o.position,rotation).map((n,i)=>n+shift[i])
  return {...o,position,rotation:(o.rotation+rotation)%360}
}
function blocked(result,blocker){
  assert.equal(result.changes,undefined)
  assert.match(result.message,/[가-힣]/u)
  assert.equal(result.blockerId,blocker)
}

// The Layers sample has two people on the crossing and a car in the lane.
// The car follows the lane. Pedestrians crossing the road remain independent.
const layers=freeze(require('../scenes/layers.json').objects)
const ids=layers.filter(o=>!['layer-12','layer-13'].includes(o.instanceId)).map(o=>o.instanceId)
let cases=0
for(const start of [0,90,180,270]){
  const objects=freeze(layers.map(o=>pose(o,start,[1100,-3250,25])))
  const original=JSON.stringify(objects)
  const before=get(objects,'layer-3'),group=members(objects,before)
  assert.deepEqual(group,new Set(ids))
  for(const end of [0,90,180,270])for(const roadWidthMm of [3000,4500,6000,7200,8400,9600]){
    const target=[21000,16400,25]
    const after=freeze({...before,position:target,rotation:end,options:{...before.options,roadWidthMm}})
    const result=plan(objects,before,after,group)
    assert.equal(result.changes.length,12)
    assert.deepEqual(result.changes[0],after)
    const applied=replace(objects,result.changes)
    for(const o of layers){
      const actual=get(applied,o.instanceId)
      if(!group.has(o.instanceId)){
        assert.equal(actual,get(objects,o.instanceId))
        continue
      }
      const [x,y,z]=o.position
      const dy=o.code==='vehicle.car'?Math.min(y,roadWidthMm/2-900)-y:Math.sign(y)*(roadWidthMm-7200)/2
      const adjusted={...o,position:[x,y+dy,z],options:{...o.options}}
      if(o.code===road||o.code===cross)adjusted.options.roadWidthMm=roadWidthMm
      assert.deepEqual(actual,pose(adjusted,end,target),o.instanceId)
    }
    const layout=AtlasContacts.resolve(applied)
    assert.equal(layout.paving.size,2)
    assert.equal(layout.ramps.get('layer-5').height,150)
    assert.equal(layout.crossings.get('layer-4').negative.height,150)
    assert.equal(layout.crossings.get('layer-4').positive.height,0)
    // Returning to pointer-down coordinates restores all members in one frame.
    const back=plan(objects,before,before,group)
    assert.deepEqual(replace(applied,back.changes),objects)
    cases++
  }
  assert.equal(JSON.stringify(objects),original)
}

// Snap to an existing perpendicular street of a different width, excluding
// the selected road's own members from snap targets.
const before=get(layers,'layer-3'),group=members(layers,before)
const target=make('target',road,30000,0,90,{roadWidthMm:4500})
const foreign=make('foreign','street_furniture.bench',26700,14400)
const env=[...layers,target,foreign]
const moving={...before,position:[30010,14410,0]}
const snapped={...before,...AtlasSnap.resolve(moving,env.filter(o=>!group.has(o.instanceId)),100,300)}
assert.deepEqual(snapped.position,[30000,14400,0])
assert.equal(snapped.rotation,90)
assert.equal(snapped.options.roadWidthMm,4500)
const edits=plan(env,before,snapped,group).changes
assert.deepEqual(get(edits,'layer-1').position,[33750,14400,0])
assert.equal(get(edits,'target'),undefined)
assert.equal(get(edits,'foreign'),undefined)
assert.equal(get(edits,'layer-4').options.roadWidthMm,4500)

// Selecting only the sidewalk leaves the road and the crossing in place.
const tile=get(layers,'layer-1')
assert.deepEqual(members(layers,tile),new Set(['layer-1','layer-5','layer-6','layer-7','layer-9']))
// This 21 m strip would land on the opposite sidewalk. Check that it is
// blocked there, and still carries its own fixtures when the bank is clear.
blocked(plan(layers,tile,{...tile,rotation:90}),'layer-2')
const turn=plan(layers.filter(o=>o.instanceId!=='layer-2'),tile,{...tile,rotation:90}).changes
assert.deepEqual(get(turn,'layer-5').position,[-450,-900,0])
assert.equal(get(turn,'layer-5').rotation,90)
assert.deepEqual(get(turn,'layer-6').position,[0,3300,150])
assert.equal(get(turn,'layer-9').rotation,90)
assert.equal(get(turn,'layer-4'),undefined)

// Exact side contacts, a stacked paving row and a rotated repeat. A corner
// point, an 11 mm gap, a reversed ramp and a detached crossing do not bind.
const r=make('road',road,0,0)
// Deleting one arm of a junction must not remove traffic still supported
// by the other road. A road at a different elevation cannot take its place.
const onRoad=make('moving','vehicle.car',0,1200)
const onCross=make('turning','vehicle.taxi',-1200,0,90)
const across=make('across',road,0,0,90)
const elevated={...across,position:[0,0,4000]}
assert.deepEqual(AtlasConstraints.lostTraffic([r,onRoad,onCross,across],r),[])
assert.deepEqual(AtlasConstraints.trafficOn([r,onRoad,onCross,across],across),[onCross])
assert.deepEqual(AtlasConstraints.trafficOn([onRoad,onCross,across],across),[onRoad,onCross])
assert.deepEqual(AtlasConstraints.trafficOn([elevated,onRoad,across],elevated),[])
blocked(AtlasConstraints.planWidth([across,onRoad],across,{...across,options:{roadWidthMm:3000}}),'moving')
// Snapping an entire street to a narrower end must apply the same width
// limit as the inspector, even when that move also turns the street.
const shortDeck=make('short',road,0,0,0,{repeat:2})
const narrowDeck=make('narrow',road,22000,0,0,{repeat:2,roadWidthMm:3000})
const sideways=make('sideways','vehicle.car',0,0,90)
for(const rotation of [0,90]){
  const dest={...narrowDeck,rotation}
  const position=rotation?[22000,-14400,0]:[7600,0,0]
  const next={...shortDeck,...AtlasSnap.resolve({...shortDeck,position},[dest],100,300)}
  assert.equal(next.options.roadWidthMm,3000)
  assert.equal(next.rotation,rotation)
  blocked(plan([shortDeck,sideways,dest],shortDeck,next),'sideways')
  assert.equal(plan([shortDeck,onRoad,dest],shortDeck,next).changes.length,2)
}
assert.deepEqual(AtlasConstraints.lostTraffic([r,onRoad,onCross,elevated],r),[onRoad])
assert.deepEqual(AtlasConstraints.lostTraffic([r,onRoad,onCross],r),[onRoad])
const samples=[r,make('tile',paving,0,5100,0,{repeat:2}),make('outer',paving,0,8100),
  make('turned',paving,0,-6600,90,{repeat:2}),make('pole','street_furniture.bollard',0,8300),
  make('high','curb.straight.high',0,3750),make('low','curb.straight.low',0,-3750,180),
  make('left','curb.transition.left',1200,3750,180),make('ramp','curb.ramp',0,4650,180),
  make('wrong','curb.ramp',0,4650),make('off',cross,0,11),make('normal',cross,0,0,90),
  make('gap',paving,0,5111),make('corner',paving,5100,5100),make('next',road,7200,0),
  make('outside','people.walking',2000,6601),make('loose','people.walking',0,3599),
  make('traffic','vehicle.car',0,5100)]
assert.deepEqual(members(samples,r),new Set(samples.slice(0,9).map(o=>o.instanceId)))
assert.deepEqual(members(samples,samples[4]),new Set(['pole']))
const detached=make('detached','people.standing',0,15100)
blocked(plan([...samples,detached],r,{...r,position:[0,10000,0]}),'gap')
const clear=samples.filter(o=>o.instanceId!=='gap')
assert.equal(get(plan([...clear,detached],r,{...r,position:[0,10000,0]}).changes,'detached'),undefined)

// The road itself still clears all four private lots. Moving its sidewalk
// one millimetre into the forecourts must veto the entire group.
const frontage=freeze(require('../scenes/frontage.json').objects),street=get(frontage,'street')
const attached=members(frontage,street)
assert.equal(attached.size,19)
assert.ok(attached.has('car'))
for(const o of frontage)if(o.code.startsWith('building.')||o.instanceId==='parked')
  assert.ok(!attached.has(o.instanceId))
const into={...street,position:[0,-1,0]}
assert.equal(AtlasConstraints.check(frontage,street,into),null)
blocked(plan(frontage,street,into,attached),'site-drive')
const away=plan(frontage,street,{...street,position:[0,900,0]},attached).changes
assert.deepEqual(get(away,'bench').position,[-11500,5600,0])
assert.equal(get(away,'site-garage'),undefined)
const building=get(frontage,'site-drive')
assert.deepEqual(members(frontage,building),new Set(['site-drive']))
blocked(plan(frontage,building,{...building,position:[-13800,-12299,150]}),'public')
const single=plan(layers,before,{...before,options:{...before.options,repeat:2}})
blocked(single,'layer-14')

const scramble=freeze(require('../scenes/scramble.json').objects)
const hub=get(scramble,'i-1'),rotated=plan(scramble,hub,{...hub,rotation:90}).changes
assert.deepEqual(get(rotated,'i-6').position,[-1660,-15100,0])
assert.deepEqual(get(rotated,'i-4').position,[-5400,-14800,150])
for(const key of ['i-2','i-3','i-11','i-12'])assert.equal(get(rotated,key),undefined)

// Test the same repeated gesture with the origin translated as well. The
// editor recomputes membership after each release and settles all supports.
const C=AtlasConstraints
for(const shift of [[0,0,0],[3100,-8200,0]]){
  const initial=scramble.map(o=>pose(o,0,shift))
  let scene=structuredClone(initial)
  const lots=initial.filter(C.isBuilding).map(C.bounds)
  // i-21 clears the wall by 100 mm at 270°, but its base extends 480 mm.
  const fixed=['i-16','i-18','i-19','i-20','i-21','i-33','i-35','i-38','i-39','i-40','i-41','i-42','i-46']
  for(let i=0;i<4;i++){
    const current=get(scene,'i-1'),group=members(scene,current)
    const next={...current,rotation:(current.rotation+90)%360}
    const {changes}=plan(scene,current,next,group)
    assert.equal(changes.length,28)
    const edited=changes.flatMap(o=>[get(scene,o.instanceId),o])
    scene=replace(scene,changes)
    AtlasGround.settleMany(scene,edited)
    for(const key of fixed)assert.deepEqual(get(scene,key),get(initial,key))
    for(const o of scene.filter(o=>C.isFixture(o.code))){
      const [x,y]=o.position
      assert.ok(!lots.some(([l,t,r,b])=>l<=x&&x<=r&&t<=y&&y<=b),o.instanceId)
    }
  }
  assert.deepEqual(scene,initial)
}
// The asphalt still clears both sites. A walking figure would enter the
// shop on a northward move, and a tree would enter the villa's front court
// on a westward move. Neither change can be accepted partially.
for(const [x,y,key] of [[0,-500,'i-2'],[-1000,0,'i-3']]){
  const next={...hub,position:[x,y,0]}
  assert.equal(C.check(scramble,hub,next),null)
  const veto=plan(scramble,hub,next)
  blocked(veto,key)
  assert.match(veto.message,/^함께 옮길 .+[이가] 건물과 겹쳐요\. 조금 덜 옮겨 보세요\.$/)
}
// Farther north the villa would stand on the walk along the kerbs of the crossing.
{
  const next={...hub,position:[0,-1000,0]}
  assert.equal(C.check(scramble,hub,next).blockerId,'i-3')
  blocked(plan(scramble,hub,next),'i-3')
}
// What stands on a lot is called by its name, and so is what it comes against.
{
  const lot=make('lot',paving,0,0,0,{site:true,lengthMm:12000,walkWidthMm:12000}),villa=(id,x,y)=>make(id,'building.villa',x,y,0,{buildingType:'piloti',widthMm:8000,depthMm:8000})
  const said=(guest,other)=>plan([lot,guest,other],lot,{...lot,position:[20000,0,0]},new Set(['lot',guest.instanceId])).message
  const play=make('play','kit.playground',0,0),street=make('street',road,20000,0,90,{lengthMm:30000}),river=make('river','water.stream',20000,0,90)
  assert.match(said(play,river)||'',/^대지 위 어린이놀이터가 하천에 닿아요/)
  assert.match(said(play,street)||'',/^대지 위 어린이놀이터가 차도에 닿아요/)
  assert.match(said(villa('home',0,0),villa('next',20000,0))||'',/^대지 위 (.+)[이가] 다른 \1에 닿아요/)
}
const free=plan(scramble,hub,{...hub,position:[0,1000,0]})
assert.equal(free.changes.length,41)
assert.deepEqual(get(free.changes,'i-18').position,[-14500,15700,150])
console.log('PASS · '+cases+' road transforms, snap, attached surfaces, pavement selection, private courts and four-turn junction restoration')
