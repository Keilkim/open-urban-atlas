// Run with node tools/test_constraints.js. All tests use world millimetres.
'use strict'
const assert=require('node:assert/strict')
global.window=globalThis
require('../app/catalog')
const R=global.Recipes=require('../app/recipes')
const contacts=require('../app/contacts')
require('../app/roadjoins')
const {check,planWidth,reflow,bounds,occupied,isBuilding}=require('../app/constraints')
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
  const farther=move(lot,sx*4800,sy*4800),paved=(j,o)=>occupied(j,bounds(o))>.001
  blocked(check([junction],null,lot),junction)
  assert.deepEqual([paved(junction,lot),paved(square,lot),paved(junction,farther)],[true,false,false])
  blocked(check([farther],junction,bevel),farther)
  blocked(check([bevel],null,farther),bevel)
  assert.equal(check([farther],bevel,junction),null)
  const scene=planWidth([junction,farther],junction,resize(junction,19200))
  assert.ok(scene.changes,scene.message)
  assert.equal(paved(scene.changes[0],id(scene.changes,'small')),false)
  // The ramps, the tactile tiles and the signals stand on the three metres along
  // the kerbs. A building goes behind them, and so does the crossing in its turn.
  const behind=move(lot,sx*7100,sy*7100),inside=move(lot,sx*7000,sy*9000)
  assert.equal(check([junction],null,behind),null)
  assert.equal(check([behind],null,junction),null)
  blocked(check([junction],null,inside),junction)
  blocked(check([junction],null,move(lot,sx*9000,sy*7000)),junction)
  blocked(check([junction],behind,inside),junction)
  blocked(check([inside],null,junction),inside)
  // An old drawing may have one there. It can be changed and moved off, not in.
  const old=move(lot,sx*6800,sy*9000)
  assert.equal(check([junction],old,options(old,{floors:3})),null)
  assert.equal(check([junction],old,move(old,sx*6900,sy*9000)),null)
  assert.equal(check([junction],old,behind),null)
  blocked(check([junction],old,move(old,sx*6700,sy*9000)),junction)
}
const sample=require('../scenes/intersection.json').objects
for(const o of sample.filter(o=>o.code.startsWith('building.')))
  assert.equal(check([junction],null,o),null)
const enlarged=planWidth(sample,sample[0],resize(sample[0],9600)).changes
assert.deepEqual(id(enlarged,'i-2').position,[-13000,-13700,150])
assert.deepEqual(id(enlarged,'i-3').position,[12200,-14400,150])
assert.deepEqual(id(enlarged,'i-4').position,[-15100,6850,150])
assert.equal(id(enlarged,'i-6'),undefined)
const intersection=apply(sample,enlarged)
assert.deepEqual(apply(intersection,planWidth(intersection,intersection[0],sample[0]).changes),sample)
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
assert.deepEqual(id(planWidth(fixed,primary,resize(primary,8400)).changes,'wall').position,[0,10300,0])
assert.equal(planWidth(fixed,primary,resize(primary,6000)).changes.length,11)
assert.deepEqual(wall.position,[0,9700,0])

// A lot behind a strip of bare ground is met by the edge first. Only then it
// moves along, with its house, and the strip does not open again.
{
  const walk=make('walk',paving,0,5100,{pavingGroup:'w'})
  const yard=[8500,11500].map((y,i)=>make('yard'+i,paving,0,y,{site:true,pavingGroup:'y'}))
  const home=make('home',shop,0,10500),far=freeze([r,walk,...yard,home])
  const front=scene=>bounds(id(scene,'yard0'))[1]-bounds(id(scene,'walk'))[3]
  assert.equal(front(far),400)
  for(const [mm,gap,step] of [[7800,100,0],[8000,0,0],[8200,0,100],[9600,0,800]]){
    const scene=apply(far,planWidth(far,r,resize(r,mm)).changes)
    assert.equal(front(scene),gap,mm)
    for(const o of [...yard,home])assert.equal(id(scene,o.instanceId).position[1],o.position[1]+step,mm)
  }
}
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
const exit=planWidth([r,end],end,resize(end,6000)).changes
assert.deepEqual(bounds(id(exit,'r')),[-3600,-3600,4200,3600])
for(const other of [end,make('branch',road,0,7200,{},90),make('parallel',road,20,0),
                    make('mismatch',road,7200,0,{roadWidthMm:8400})])
  assert.equal(planWidth([r,other],r,resize(r,8400)).changes[0].options.roadWidthMm,8400)
const shared=make('shared',road,0,10200)
assert.deepEqual(id(planWidth([r,lot,shared],r,resize(r,6000)).changes,'lot').position,[0,4500,0])

// Widen first one arm, then the perpendicular one. Both ends of a through
// street stay fixed, whereas a corner cap tracks the other road's width.
for(const kind of ['bend','tee','cross'])for(const angle of [0,90,180,270]){
  const arm=(id,through,rotation)=>turn(make(id,road,...R.rot([through?0:-7200,0],rotation).slice(0,2),
    {lengthMm:through?36000:21600},rotation),angle)
  let layout=[arm('a',kind!=='bend',0),arm('b',kind==='cross',90)]
  for(const [key,w] of [['a',13200],['b',19200],['a',4500],['b',6000]]){
    const prev=id(layout,key)
    const result=planWidth(freeze(layout),prev,resize(prev,w))
    assert.ok(result.changes,result.message)
    layout=apply(layout,result.changes)
    const nodes=AtlasRoadJoins.resolve(layout).nodes
    assert.equal(nodes.length,1)
    assert.equal(nodes[0].kind,kind)
    assert.equal(nodes[0].x,0)
    assert.equal(nodes[0].y,0)
    const horizontal=turn(layout[0],360-angle),vertical=turn(layout[1],360-angle)
    assert.equal(bounds(horizontal)[0],-18000)
    assert.equal(bounds(horizontal)[2],kind==='bend'?(vertical.options.roadWidthMm||7200)/2:18000)
    assert.equal(bounds(vertical)[1],-18000)
    assert.equal(bounds(vertical)[3],kind==='cross'?18000:horizontal.options.roadWidthMm/2)
  }
}

// A very wide main street still leaves an exposed end on a short leg.
const turnIn=make('turnIn',road,-7200,0,{lengthMm:21600})
const short=make('short',road,0,-1800,{lengthMm:10800},90)
const bend=planWidth([turnIn,short],turnIn,resize(turnIn,19200))
assert.equal(AtlasRoadJoins.resolve(bend.changes).nodes[0].kind,'bend')
// Edit either street, including short ends which only reach the near
// half of the other street. Preserve the original type of each connection.
let checkedJoints=0
for(const tip of [-3600,-2570,0,2400,3600]){
  for(const far of [4200,6000,8800,10300,14200,16500,20200]){
    for(const end of [3600,3910,6100,9900,13200,20000]){
      const list=[make('main',road,(end-18000)/2,0,{lengthMm:end+18000}),
        make('side',road,0,(tip+far)/2,{lengthMm:far-tip},90)]
      const [joint]=AtlasRoadJoins.resolve(list).nodes
      assert.equal(joint.kind,end===3600?'bend':'tee')
      for(const source of list)for(const w of [3000,4500,6000,8400,9600,13200,19200]){
        const result=planWidth(list,source,resize(source,w))
        assert.ok(result.changes,result.message)
        const [next,extra]=AtlasRoadJoins.resolve(apply(list,result.changes)).nodes
        assert.equal(extra,undefined)
        assert.equal(next?.kind,joint.kind,JSON.stringify({tip,far,end,source:source.instanceId,w}))
        checkedJoints++
      }
    }
  }
}
assert.equal(checkedJoints,2940)
// Rebase a mounted marking when a longer arm acquires a new local origin.
const perpendicular=make('spur',road,0,-7200,{lengthMm:21600},270)
const arrow=make('arrow','traffic_control.marking.arrow',0,-13000,{mount:{id:'spur',x:5800,y:0,face:0}},270)
const marked=planWidth([turnIn,perpendicular,arrow],turnIn,resize(turnIn,9600)).changes
assert.equal(id(marked,'spur').position[1]-id(marked,'arrow').options.mount.x,-13000)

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
  const shifted=rotated(move(garage,1200,-12900))
  assert.deepEqual(id(planWidth(scene,main,resize(main,8400)).changes,'garage'),shifted)
  assert.equal(planWidth([main,publicTile,body],main,resize(main,8400)).changes.length,2)
  const direct=rotated(move(r,0,-3000))
  assert.equal(check([building],null,direct),null)
  blocked(check([building],direct,rotated(move(r,0,-3001))),building)
  assert.deepEqual(id(planWidth([building,direct],direct,resize(direct,8400)).changes,'garage'),shifted)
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

// The same edge operation works for a width grip on a sidewalk. Keep the
// street edge fixed. Translate both the lot and structures behind the court.
const site=make('site',paving,1200,-8100,{site:true,repeat:3})
const rear=make('rear',shop,1200,-18300)
const parked=make('parked','vehicle.car',0,-7450)
const garden=make('garden','landscape.tree',5200,-7300)
const publicRow=make('public',paving,1200,-5100,{repeat:3})
const wideRow=options(move(publicRow,1200,-5700),{walkWidthMm:4200})
assert.deepEqual(bounds(wideRow),[-3300,-7800,5700,-3600])
assert.deepEqual(bounds(turn(wideRow,90)),[3600,-3300,7800,5700])
const block=freeze([r,publicRow,garage,site,parked,garden,rear])
const pushes=[{axis:1,sign:-1,from:-6600,delta:-1200,lo:-3300,hi:5700}]
const expanded=reflow(block,freeze([wideRow]),freeze(pushes))
assert.ok(expanded.changes,expanded.message)
assert.equal(expanded.changes.length,6)
for(const o of [garage,site,parked,garden,rear])
  assert.deepEqual(id(expanded.changes,o.instanceId),move(o,o.position[0],o.position[1]-1200))
const fixedStreet=make('fixed',road,0,-24900)
blocked(reflow([...block,fixedStreet],[wideRow],pushes),fixedStreet)
console.log('PASS • 건물·도로·보도 평면 충돌, 정면 마당 4방향, 교차로·분기별 폭 변경, 연속 대지와 실제 장면 '+cases+'건 복원')
