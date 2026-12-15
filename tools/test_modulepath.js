'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','striping','contacts','ground'])require('../app/'+name)
const {supports,start,extend}=require('../app/modulepath')
const LINE='sidewalk.tactile.line',DOT='sidewalk.tactile.dot'
const seed=(x=0,y=0,code=LINE)=>R.create('pending',code,x,y,270,150,{liftMm:20})
const positions=result=>result.items.map(o=>o.position)
assert.ok(supports(LINE)&&supports(DOT)&&!supports('sidewalk.paving'))

for(const grid of [100,300,600,1200])for(const angle of [0,90,180,270]){
 const first=seed(-grid,grid)
 first.ink={fill:'#324789'}
 const at=(x,y=0)=>R.rot([x,y],angle).map((n,i)=>n+first.position[i])
 const stroke=start([],first)
 assert.equal(extend(stroke,at(0)).items[0].rotation,270)
 assert.equal(extend(stroke,at(299)).items.length,1)
 assert.equal(extend(stroke,at(300)).items.length,2)
 // A single event can cross 40 modules regardless of the scene grid.
 const long=extend(stroke,at(24000))
 assert.deepEqual(positions(long),Array.from({length:41},(_,i)=>at(i*600)))
 for(const item of long.items){
  assert.equal(item.code,LINE)
  assert.equal(item.rotation,angle%180?0:90)
  assert.deepEqual(item.options,{liftMm:20,repeat:1})
  assert.ok(!Object.hasOwn(item,'instanceId'))
 }
 long.items[0].options.liftMm=0
 long.items[0].ink.fill='#eeeeee'
 long.items[0].position[2]=0
 assert.equal(long.items[1].options.liftMm,20)
 assert.equal(first.ink.fill,'#324789')
 const bend=extend(stroke,at(24000,1800))
 assert.equal(bend.items.length,44)
 assert.equal(bend.items[40].code,DOT)
 assert.ok(bend.items.slice(41).every(o=>o.code===LINE&&o.rotation===(angle%180?90:0)))
 assert.deepEqual(bend.items[0].position,first.position)
 const reverse=extend(stroke,at(1200))
 assert.deepEqual(positions(reverse),[at(0),at(600),at(1200)])
 assert.ok(reverse.items.every(o=>o.code===LINE))
 assert.deepEqual(positions(extend(stroke,at(-600))),[at(0),at(-600)])

 // Legacy repeats place the block centres along local X. Starting off-centre
 // inside a repeated cell must reuse its grid and keep the original owner.
 const old=R.create('old',DOT,0,0,angle,150,{repeat:4})
 const point=x=>R.rot([x,0,150],angle).map(n=>n||0)
 const tap=seed(...point(-200).slice(0,2)),continued=start([old],tap)
 const hit=extend(continued,tap.position)
 assert.equal(hit.existing,'old')
 assert.deepEqual(hit.items,[])
 assert.deepEqual(positions(extend(continued,point(2200))),[point(1500),point(2100)])
 const dots=start([],seed(0,0,DOT))
 extend(dots,[0,0])
 assert.ok(extend(dots,point(1800)).items.every(o=>o.code===DOT))
}

// Completing a loop uses one block per location. Retracing the closure
// restores its initial direction, and backtracking over a reused cell is safe.
const loop=start([],seed())
for(const p of [[1200,0],[1200,1200],[0,1200]])extend(loop,p)
const closed=extend(loop,[0,0])
assert.equal(closed.items.length,8)
assert.equal(closed.items.filter(o=>o.code===DOT).length,4)
assert.equal(extend(loop,[0,1200]).items[0].code,LINE)
const mid=R.create('mid',DOT,600,0)
const passing=start([mid],seed())
assert.deepEqual(positions(extend(passing,[1200,0])),[[0,0,150],[1200,0,150]])
assert.equal(extend(passing,[0,0]).items.length,1)
const skew=R.create('skew',DOT,1600,100)
const clipped=extend(start([skew],seed()),[3000,0])
assert.equal(clipped.issue.blockerId,'skew')
assert.equal(clipped.items.length,2)

// Automatic crossing parts must not be drawn over by the manual brush.
const hub=R.create('junction',R.junction,0,0)
const road=R.create('road','road.straight',0,0)
const cross=R.create('cross',R.crossing,0,0)
const walk=R.create('walk','sidewalk.paving',0,5100)
for(const objects of [[hub],[cross,road,walk]]){
 const owner=objects[0],active=AtlasGround.attach(owner,AtlasGround.context(objects))
 const guide=AtlasGround.expand(active).parts.find(o=>o.code===LINE)
 const onGuide=extend(start(objects,seed(...guide.position.slice(0,2))),guide.position)
 assert.equal(onGuide.existing,owner.instanceId)
 assert.equal(onGuide.items.length,0)
}

// The user can retreat from either capacity limit without losing the stroke.
for(const [count,repeat,limit] of [[2998,1,/3,000/],[909,11,/10,000/]]){
 const prior=R.create('walk','sidewalk.paving',0,0,0,0,{repeat})
 const stroke=start(Array(count).fill(prior),seed())
 const capped=extend(stroke,[120000,0])
 assert.match(capped.issue.message,limit)
 assert.equal(capped.items.length,Math.min(3000-count,10000-count*repeat))
 assert.ok(!extend(stroke,[0,0]).issue)
}
const walks=Array(908).fill(R.create('paving','sidewalk.paving',0,0,0,0,{repeat:11}))
const tree=R.create('tree','landscape.tree',0,0,0,0,{guard:true,grate:true})
const limited=extend(start([...walks,tree],seed()),[12000,0])
assert.match(limited.issue.message,/10,000/)
assert.equal(limited.items.length,9)
console.log('PASS · tactile blocks, 4 grid steps × 4 turns, ribs, long drags, bends, retracing, prior and generated blocks, capacity')
