// node tools/test_paving.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
require('../app/catalog')
require('../app/constraints')
const {start,extend,rectangle}=require('../app/paving')
const paving='sidewalk.paving'
const square=(x=0,y=0,options={},rotation=0)=>R.create('pending',paving,x,y,rotation,0,options)
const points=batch=>batch.tiles.map(o=>o.position)

// One event can skip more than the 12 modules supported by a single strip.
// Each cell remains individually selectable and has its own editable options.
for(const angle of [0,90,180,270]){
 const origin=square(100,-200,{walkHeightMm:100,repeat:7},angle)
 const at=(x,y)=>R.rot([x,y],angle).map((d,i)=>origin.position[i]+d)
 const state=start([],origin)
 const first=extend(state,at(0,0))
 assert.deepEqual(points(first),[origin.position])
 assert.deepEqual(extend(state,at(1450,0)).tiles,[])
 const fast=extend(state,at(42000,0))
 assert.deepEqual(points(fast),Array.from({length:14},(_,i)=>at((i+1)*3000,0)))
 const turn=extend(state,at(42000,6000))
 assert.deepEqual(points(turn),[at(42000,3000),at(42000,6000)])
 assert.deepEqual(extend(state,at(42000,0)).tiles,[])
 assert.deepEqual(extend(state,at(0,0)).tiles,[])
 for(const tile of [...first.tiles,...fast.tiles,...turn.tiles]){
  assert.ok(!Object.hasOwn(tile,'instanceId'))
  assert.equal(tile.rotation,angle)
  assert.deepEqual(tile.options,{repeat:1,walkHeightMm:100})
 }
 fast.tiles[0].options.walkHeightMm=0
 assert.equal(fast.tiles[1].options.walkHeightMm,100)
 assert.deepEqual(origin.options,{walkHeightMm:100,repeat:7})
}

// A horizontal or vertical screen drag can cross exact grid corners in
// the underlying isometric plane. Connect all squares along a full edge.
for(const x of [-4,-3,0,3,4])for(const y of [-4,-3,0,3,4]){
 const state=start([],square())
 const path=points(extend(state,[x*3000,y*3000,0]))
 assert.equal(path.length,1+Math.abs(x)+Math.abs(y))
 for(let i=1;i<path.length;i++)assert.equal(Math.hypot(path[i][0]-path[i-1][0],path[i][1]-path[i-1][1]),3000)
 assert.deepEqual(extend(state,[0,0,0]).tiles,[])
}

const prior=R.create('old',paving,0,0,90,0,{walkHeightMm:0,repeat:3})
const crossing=extend(start([prior],square(0,-6000)),[0,6000,0])
assert.deepEqual(points(crossing),[[0,-6000,0],[0,6000,0]])
const continuation=start([prior],square(160,120))
assert.deepEqual(extend(continuation,[160,120]).tiles,[])
const batch=extend(continuation,[160,6000])
assert.deepEqual(points(batch),[[0,6000,0]])
assert.equal(batch.tiles[0].options.walkHeightMm,0)
assert.equal(extend(start([prior],square(2999,0)),[2999,0]).issue.blockerId,'old')

// Never skip an obstruction on a long move. Shares an exact edge with the
// building's private yard and stops before the first blocked square.
const house=R.create('house','building.villa',13500,0,90,0,{widthMm:8000,depthMm:6000,frontDepthMm:3000})
const bounded=start([house],square())
const partial=extend(bounded,[30000,0,0])
assert.deepEqual(points(partial),[[0,0,0],[3000,0,0],[6000,0,0]])
assert.equal(partial.issue.blockerId,'house')
assert.deepEqual(points(extend(bounded,[6000,6000,0])),[[6000,3000,0],[6000,6000,0]])
function attempt(code,x,y){
 return extend(start([R.create('obstacle',code,0,0)],square(x,y)),[x,y,0])
}
for(const [code,x,y] of [['road.straight',0,5099],[R.junction,10500,10500],['road.curve',4000,-4000],['road.intersection.three_way',7200,0]]){
 const blocked=attempt(code,x,y)
 assert.equal(blocked.issue.blockerId,'obstacle')
 assert.deepEqual(blocked.tiles,[])
}
for(const [code,x,y] of [['road.straight',0,5100],[R.junction,20100,5100],['road.curve',-4500,-4500],['people.walking',0,0],['curb.ramp',0,0]]){
 assert.deepEqual(points(attempt(code,x,y)),[[x,y,0]])
}
const capped=start(Array(2998).fill(house),square())
const filled=extend(capped,[0,9000])
assert.equal(filled.tiles.length,2)
assert.match(filled.issue.message,/3,000/)
assert.equal(extend(capped,[0,12000]).tiles.length,0)

const site=(x=0,y=0,repeat=1,rotation=0)=>square(x,y,{site:true,walkHeightMm:0,repeat},rotation)
const initial=site(150,-225,7,270)
initial.ink={fill:'#bdd6c5'}
initial.position[2]=150
const state=start([],initial)
const snapshot=JSON.stringify(state)
// Every preview starts from the original press. Check both sides of each
// half-cell threshold, strip centres, and splitting a run after 12 squares.
for(const sx of [-1,1])for(const sy of [-1,1]){
 const preview=(x,y)=>rectangle(state,[150+sx*x,-225+sy*y,0])
 assert.deepEqual(points(preview(1499,1499)),[initial.position])
 const two=preview(1500,1500)
 assert.equal(two.tiles.length,2)
 assert.ok(two.tiles.every(t=>t.options.repeat===2))
 const rows=preview(39000,6000)
 const x=150+Math.min(0,sx*39000),y=-225+Math.min(0,sy*6000)
 assert.deepEqual(points(rows),[0,1,2].flatMap(i=>[[x+16500,y+3000*i,150],[x+37500,y+3000*i,150]]))
 rows.tiles.forEach((t,i)=>{
  assert.equal(t.rotation,0)
  assert.deepEqual(t.options,{site:true,walkHeightMm:0,repeat:i%2?2:12})
  assert.ok(!Object.hasOwn(t,'instanceId'))
  assert.deepEqual(t.ink,initial.ink)
  assert.notEqual(t.ink,initial.ink)
 })
 rows.tiles[0].ink.fill='#ffffff'
 rows.tiles[0].options.repeat=3
 assert.deepEqual(points(preview(0,0)),[initial.position])
 assert.equal(JSON.stringify(state),snapshot)
 assert.equal(state.visited.size,0)
}

// Continue only on paving of the same purpose. In either direction a
// mismatch must not even borrow the other surface's grid or height.
for(const [old,first] of [[prior,site(70,50)],[site(),square(70,50)]]){
 const stroke=start([old],first)
 assert.deepEqual(stroke.origin,first.position)
 assert.equal(stroke.tile.options.walkHeightMm,first.options.walkHeightMm)
 const result=extend(stroke,[6000,0])
 assert.equal(result.issue.blockerId,old.instanceId)
 assert.deepEqual(result.tiles,[])
 assert.equal(rectangle(stroke,[6000,0]).issue.blockerId,old.instanceId)
}
const existing=site(6000,3000,3,90)
const continued=start([existing],site(5990,3230))
assert.deepEqual(continued.origin,[6000,3000,0])
assert.deepEqual(rectangle(continued,[6000,6000]).tiles,[])
const around=rectangle(start([existing],site()),[12000,6000])
assert.deepEqual(points(around),[0,3000,6000].flatMap(y=>[[1500,y,0],[10500,y,0]]))
assert.ok(around.tiles.every(t=>t.options.repeat===2))
assert.deepEqual(points(extend(continued,[9000,3000])),[[9000,3000,0]])
assert.equal(rectangle(start([site(6100,0)],site()),[9000,0]).issue.blockerId,'pending')

// Obstacles anywhere in a large rectangle block the complete preview.
// Shrinking the same drag back to shared-edge contact is legal.
for(const code of [paving,'road.straight','sidewalk.border','curb.ramp','crossing.zebra']){
 const obstacle=R.create('blocked',code,9000,6000)
 const area=start([obstacle],site())
 const blocked=rectangle(area,[18000,12000])
 assert.deepEqual(blocked.tiles,[])
 assert.equal(blocked.issue.blockerId,'blocked')
 assert.equal(rectangle(area,[0,12000]).tiles.length,5)
}
const adjacentRoad=R.create('road','road.straight',0,-5100)
assert.equal(rectangle(start([adjacentRoad,house],site()),[24000,6000]).tiles.length,3)
assert.equal(extend(start([house],site(13500,0)),[13500,0]).tiles.length,1)
const room=start(Array(2999).fill(house),site())
assert.equal(rectangle(room,[33000,0]).tiles[0].options.repeat,12)
const over=rectangle(room,[36000,0])
assert.match(over.issue.message,/3,000/)
assert.deepEqual(over.tiles,[])
assert.match(rectangle(state,[300000,300000]).issue.message,/10,000/)
console.log('PASS · individual paving, rectangular sites, four directions, continuous fast drags, turns, retracing, prior strips, obstructions and capacity')
