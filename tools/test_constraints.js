// Run with node tools/test_constraints.js. All tests use world millimetres.
'use strict'
const assert=require('node:assert/strict')
global.window=globalThis
require('../app/catalog')
const R=global.Recipes=require('../app/recipes')
const contacts=require('../app/contacts')
const {check,planWidth,bounds,isBuilding}=require('../app/constraints')
assert.equal(AtlasConstraints.planWidth,planWidth)
const road='road.straight',paving='sidewalk.paving',shop='building.commercial'
const make=(id,code,x=0,y=0,options={},angle=0)=>R.create(id,code,x,y,angle,0,options)
const options=(o,opts)=>({...o,options:{...o.options,...opts}})
const resize=(o,roadWidthMm)=>options(o,{roadWidthMm})
const id=(objects,key)=>objects.find(o=>o.instanceId===key)
const move=(o,x,y)=>({...o,position:[x,y,o.position[2]]})
const apply=(objects,changes)=>objects.map(o=>id(changes,o.instanceId)||o)
function blocked(result,object){
  assert.equal(result?.blockerId,object.instanceId)
  assert.match(result.message,/[가-힣]/u)
  assert.equal(result.changes,undefined)
}
function freeze(o){
  if(o&&typeof o==='object'){
    Object.freeze(o)
    for(const v of Object.values(o))freeze(v)
  }
  return o
}

// A shared property line is fine. One additional millimetre of encroachment
// is not. Rotation and custom structural dimensions use the same footprint.
const r=make('r',road),house=make('house',shop,0,6600),lot=make('lot',paving,0,5100)
assert.equal(check([r],null,house),null)
blocked(check([r],null,move(house,0,6599)),r)
blocked(check([r,house],house,{...house,rotation:90}),r)
blocked(check([house,r],r,resize(r,8400)),house)
blocked(check([house],null,move(r,0,1)),house)
blocked(check([house],null,lot),house)
blocked(check([lot],null,house),lot)
assert.equal(check([r,house],house,options(house,{widthMm:8500,depthMm:6000})),null)
blocked(check([r,house],house,options(house,{depthMm:6002})),r)
const second=make('second',shop,8000,6600)
assert.equal(check([house],null,second),null)
blocked(check([house],second,options(second,{widthMm:8100})),house)
const overlapping=move(house,0,6500)
assert.equal(check([overlapping,r],r,move(r,100,0)),null)
assert.equal(check([overlapping,r],r,move(r,0,-20)),null)
blocked(check([overlapping,r],r,move(r,0,1)),overlapping)
const out=move(house,10000,0)
blocked(check([out],r,options(r,{repeat:2})),out)
const north=move(house,0,9200),twin=options(r,{repeat:2})
blocked(check([north],twin,{...twin,rotation:90}),north)
for(const suffix of ['villa','office','apartment','commercial','house','school','industrial']){
  const b=make(suffix,'building.'+suffix)
  blocked(check([b],null,r),b)
  blocked(check([r],null,b),r)
}
for(const suffix of ['storefront','rooftop.tank','awning','air_conditioner'])
  assert.equal(check([make(suffix,'building.'+suffix)],null,r),null)

// The asphalt outside the two strips depends on the corner return.
const junction=make('junction',R.junction)
const square=options(junction,{cornerStyle:'square'}),bevel=options(junction,{cornerStyle:'bevel'})
for(const sx of [-1,1])for(const sy of [-1,1]){
  const lot=make('small',shop,sx*4550,sy*4550,{widthMm:1000,depthMm:1000})
  const farther=move(lot,sx*4800,sy*4800)
  blocked(check([junction],null,lot),junction)
  assert.equal(check([square],null,lot),null)
  assert.equal(check([junction],null,farther),null)
  blocked(check([farther],junction,bevel),farther)
  blocked(check([bevel],null,farther),bevel)
  assert.equal(check([farther],bevel,junction),null)
}
const sample=require('../scenes/intersection.json').objects
for(const o of sample.filter(o=>o.code.startsWith('building.')))
  assert.equal(check([junction],null,o),null)
assert.equal(planWidth(sample,sample[0],resize(sample[0],9600)).changes.length,1)
const cornerRoad=make('curve','road.curve')
const small=make('small',shop,-5000,-5000,{widthMm:500,depthMm:500})
assert.equal(check([cornerRoad],null,small),null)
blocked(check([cornerRoad],null,move(small,4000,-5000)),cornerRoad)

// The actual Layers demo has two different sidewalk levels, a separate
// ramp, two benches and several figures. Two people and one car are on the road.
const original=require('../scenes/layers.json').objects
const turn=(o,a)=>({...o,position:R.rot(o.position,a).map(v=>v||0),rotation:(o.rotation+a)%360})
let cases=0
for(const angle of [0,90,180,270])for(const w of [6000,8400,9600]){
  const objects=freeze(original.map(o=>turn(o,angle)))
  const before=id(objects,'layer-3'),after=freeze(resize(before,w)),save=JSON.stringify(objects)
  const {changes}=planWidth(objects,before,after)
  assert.deepEqual(changes[0],after)
  assert.equal(changes.length,11)
  const scene=apply(objects,changes)
  for(const o of original){
    const next=id(scene,o.instanceId)
    if(['layer-3','layer-4'].includes(o.instanceId)){
      assert.deepEqual(next,turn(resize(o,w),angle))
    }else if(['layer-12','layer-13','layer-14'].includes(o.instanceId)){
      assert.equal(next,id(objects,o.instanceId))
    }else{
      const [x,y]=o.position
      assert.deepEqual(next,turn(move(o,x,y+Math.sign(y)*(w-7200)/2),angle))
    }
  }
  const layout=contacts.resolve(scene)
  assert.equal(layout.ramps.get('layer-5').height,150)
  assert.equal(layout.crossings.get('layer-4').positive.height,0)
  assert.equal(layout.crossings.get('layer-4').negative.height,150)
  assert.equal(layout.paving.size,2)
  const reversed=planWidth(scene,changes[0],before)
  assert.deepEqual(apply(scene,reversed.changes),objects)
  assert.equal(JSON.stringify(objects),save)
  cases++
}

const wall=make('wall',shop,0,9700)
const fixed=freeze([...original,wall]),primary=id(fixed,'layer-3')
blocked(planWidth(fixed,primary,resize(primary,8400)),wall)
assert.equal(planWidth(fixed,primary,resize(primary,6000)).changes.length,11)
assert.deepEqual(wall.position,[0,9700,0])
const left=make('left',road,-10800,0,{},180),right=make('right',road,10800,0)
const long=options(r,{repeat:2})
const front=make('front',paving,9900,6600,{repeat:2},90)
const outside=make('outside',paving,9900,11100)
const row=make('row','curb.straight.high',-11000,-3750)
const crossing=make('walk',R.crossing,-7200,0,{widthMm:2400},180)
const seat=make('seat','street_furniture.bench',9900,11000)
const unrelated=make('unrelated',road,26000,0)
const group=freeze([right,front,seat,unrelated,outside,left,long,row,crossing])
const edits=planWidth(group,long,resize(long,9600)).changes
assert.equal(edits.length,8)
assert.equal(id(edits,'unrelated'),undefined)
for(const key of ['r','left','right','walk'])assert.equal(id(edits,key).options.roadWidthMm,9600)
assert.equal(id(edits,'walk').options.widthMm,2400)
assert.deepEqual(id(edits,'front').position,[9900,7800,0])
assert.deepEqual(id(edits,'outside').position,[9900,12300,0])
assert.deepEqual(id(edits,'seat').position,[9900,12200,0])
assert.deepEqual(id(edits,'row').position,[-11000,-4950,0])
const end=move(junction,22200,0)
blocked(planWidth([r,end],end,resize(end,6000)),r)
for(const other of [end,make('branch',road,0,7200,{},90),make('parallel',road,20,0),
                    make('mismatch',road,7200,0,{roadWidthMm:8400})])
  blocked(planWidth([r,other],r,resize(r,8400)),other)
const shared=make('shared',road,0,10200)
blocked(planWidth([r,lot,shared],r,resize(r,6000)),shared)

// Local +Y is the driveway side. The body ends at y=-9300, the court
// ends at -6600, and the public sidewalk extends from -6600 to -3600.
const garage=make('garage',shop,1200,-12300,{widthMm:8400,depthMm:6000,frontDepthMm:2700})
assert.equal(isBuilding(garage),true)
assert.equal(isBuilding(make('shade','building.awning')),false)
assert.equal(isBuilding(r),false)
assert.deepEqual(bounds(options(garage,{frontDepthMm:0})),[-3000,-15300,5400,-9300])
assert.deepEqual(bounds(options(garage,{frontDepthMm:12000})),[-3000,-15300,5400,2700])
for(const angle of [0,90,180,270]){
  const rotated=o=>turn(o,angle)
  const building=freeze(rotated(garage)),body=options(building,{frontDepthMm:0})
  const corners=[[-3000,-15300],[5400,-6600]].map(p=>R.rot(p,angle))
  const [[x1,y1],[x2,y2]]=corners
  assert.deepEqual(bounds(building),[Math.min(x1,x2),Math.min(y1,y2),Math.max(x1,x2),Math.max(y1,y2)])
  assert.deepEqual(building.position,rotated(garage).position)
  const publicTile=rotated(make('public',paving,1200,-5100,{repeat:3}))
  const main=rotated(r),scene=freeze([main,publicTile,building])
  assert.equal(check([publicTile],null,building),null)
  assert.equal(check([building],null,publicTile),null)
  blocked(check(scene,body,options(building,{frontDepthMm:2701})),publicTile)
  blocked(planWidth(scene,main,resize(main,8400)),building)
  assert.equal(planWidth([main,publicTile,body],main,resize(main,8400)).changes.length,2)
  const direct=rotated(move(r,0,-3000))
  assert.equal(check([building],null,direct),null)
  blocked(check([building],direct,rotated(move(r,0,-3001))),building)
  blocked(planWidth([building,direct],direct,resize(direct,8400)),building)
  const opposite=rotated({...move(garage,1200,-900),instanceId:'opposite',rotation:180})
  assert.equal(check([building],null,opposite),null)
  blocked(check([building],opposite,options(opposite,{frontDepthMm:2701})),building)
  const neighbor=rotated(make('neighbor',shop,1200,-3600))
  assert.equal(check([building],null,neighbor),null)
  blocked(check([building],neighbor,rotated(move(make('neighbor',shop),1200,-3601))),building)
  // The derived ramp belongs entirely to the public tile. It is not stored
  // alongside the building and must not extend the private reservation.
  const ramp=rotated(make('virtual','curb.ramp',1200,-4650,{widthMm:3000}))
  assert.equal(check(scene,null,ramp),null)
  assert.equal(contacts.resolve([...scene,ramp]).ramps.get('virtual').id,'public')
  assert.equal(scene.length,3)
}
console.log('PASS • 건물·도로·보도 평면 충돌, 정면 마당 4방향, 사거리 모서리, 분기 보호, 실제 장면 '+cases+'건 폭 변경 및 복원')
