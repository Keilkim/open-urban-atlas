// node tools/test_mapjoins.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['roadjoins','maplayout','mapshapes','mapedits','mapclearance','mapjoins','haebangchon','mapdata'])require('../app/'+file)
const {plan}=AtlasMapJoins,{modify}=AtlasMapEdits
const road=(points,widthMm=7200,roadClass='local')=>({kind:'road',points,widthMm,roadClass})
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b)
const distance=([x,y],[u,v])=>Math.hypot(x-u,y-v)
const radii=({corners})=>corners.map(c=>c.r).sort((a,b)=>a-b)
const length=40000
const trunk=road([[-length,0],[0,0],[length,0]])
const branch=(x,side=1,cls)=>road([[x,0],[x,side*length]],7200,cls)

// In a native junction, the deck of a terminating arm extends across
// the mouth. In the map, its centre line ends at the shared vertex.
for(const kind of ['tee','cross','bend']){
 for(const cls of ['local','collector','minor','major']){
  for(const [w,h] of [[6000,6000],[7200,7200],[9600,3600],[6000,13200],[19200,7200]]){
   const arms=[road(trunk.points,w),road(trunk.points.map(([x])=>[0,x]),h,cls)]
   const native=arms.map(({points,widthMm,roadClass},i)=>{
    const through=i?kind==='cross':kind!=='bend'
    if(!through)arms[i].points=points.slice(1)
    const low=through?-length:-arms[1-i].widthMm/2,mid=(low+length)/2
    return R.create(String(i),'road.straight',i?0:mid,i?mid:0,i*90,0,
     {lengthMm:length-low,roadWidthMm:widthMm,roadClass})
   })
   const reference=AtlasRoadJoins.resolve(native),map=plan(arms)
   const [node]=map.nodes,[ref]=reference.nodes
   assert.equal(map.nodes.length,1)
   assert.equal(node.kind,kind)
   assert.equal(node.target,kind==='bend'?6000:ref.target)
   assert.equal(node.preferred,ref.preferred)
   assert.equal(map.corners.length,reference.corners.length)
   for(const {x,y,sx,sy,r} of reference.corners){
    const corner=map.corners.find(({arc})=>arc.every(([u,v])=>sx*u>0&&sy*v>0))
    assert.ok(corner)
    assert.equal(corner.r,r)
    assert.ok(corner.arc.length>=3)
    const center=[x+sx*r,y+sy*r],ends=[corner.arc[0],corner.arc.at(-1)]
    for(const p of [[center[0],y],[x,center[1]]])near(Math.min(...ends.map(q=>distance(p,q))),0)
    for(const p of corner.arc)near(distance(p,center),r)
   }
   if(kind!=='bend')assert.deepEqual(map.cuts.get(0).get(1),{before:h/2,after:h/2})
  }
 }
}

// A diagonal branch has both acute and obtuse returns. Each arc must
// touch the two actual road edges and have the same centre at both ends.
{
 const {corners,cuts}=plan([trunk,road([[0,0],[30000,40000]],9600)])
 assert.equal(corners.length,2)
 near(cuts.get(0).get(1).after,4800/.8)
 for(const {arc,r} of corners){
  const [x,y]=arc[0],[u,v]=arc.at(-1)
  const right=x>0&&Math.abs(y-3600)<1e-6
  const [a,b]=right?[x,y]:[u,v],[c,d]=right?[u,v]:[x,y]
  near(b,3600)
  const side=right?1:-1
  near(.8*c-.6*d,side*4800)
  const center=[a,b+r]
  near(distance(center,[c+side*.8*r,d-side*.6*r]),0)
  for(const p of arc)near(distance(p,center),r)
 }
}

// Keep the opposite corner intact when a building limits the first
// return. A setback of 1 m on each axis permits R <= 1000/(1-cos(45°)).
for(const [gap,expected] of [[0,[6000]],[1000,[3400,6000]],[1800,[6000,6000]]]){
 const a=3600+gap,b=a+2000
 const shapes=[trunk,branch(0),{kind:'building',floors:2,style:'house',points:[[a,a],[b,a],[b,b],[a,b]]}]
 const map=plan(shapes),blocked=AtlasMapClearance.prepare(shapes)
 assert.deepEqual(radii(map),expected)
 for(const {p,arc} of map.corners)assert.ok(!blocked([p,...arc]))
}

// Every facing pair shares available space, even across survey vertices
// or a third tee on the opposite side of the through road.
for(const side of [-1,1]){
 const main=road([[-length,0],[-5500,0],[0,0],[5500,0],[length,0]])
 assert.deepEqual(radii(plan([main,branch(-5500,side),branch(5500,side)])),[1900,1900,6000,6000])
 assert.deepEqual(radii(plan([main,branch(-5500,side),branch(5500,-side)])),[6000,6000,6000,6000])
 const outer=x=>branch(x,side,'collector')
 const long=road([[-length,0],[-11000,0],[0,0],[11000,0],[length,0]])
 assert.deepEqual(radii(plan([long,outer(-11000),branch(0,-side),outer(11000)])),
  [6000,6000,7400,7400,10000,10000])
}

// A crossing without a shared vertex, survey bends on a continuous
// street, and two nearly straight sections have no intersection fill.
for(const shapes of [
 [trunk,road([[0,-length],[0,length]])],
 [trunk,branch(1)],
 [road([[-length,0],[0,0],[0,length]])],
 [road([[-500000,0],[0,0]]),road([[0,0],[500000,50000]])]
]){
 const {nodes,corners,cuts}=plan(shapes)
 assert.deepEqual([nodes.length,corners.length,cuts.size],[0,0,0])
}

// Around the merge threshold, a shallow fork can count as a single
// approach. If it does produce a tee, stop both sets of markings there.
for(const y of [20000,23000,26000]){
 const main=road([[-120000,0],[0,0],[120000,0]])
 const {nodes,cuts}=plan([main,road([[0,0],[100000,y]])])
 if(nodes[0]?.kind==='tee'){
  const crossing=cuts.get(0).get(1)
  assert.ok(crossing.before>0&&crossing.after>0&&cuts.get(1).get(0).after>0,
   'missing marking cuts at a shallow tee, y='+y)
 }
}

// At a short, shallow tee the centre and edge on the main road meet
// the branch's round cap. Extrapolating the two banks would remove
// 26.7 m of stripe for a branch only 2.1 m long.
{
 const main=road([[-100000,0],[0,0],[100000,0]])
 const short=plan([main,road([[0,0],[2000,550]])])
 const cut=short.cuts.get(0).get(1)
 near(cut.before,3600)
 near(cut.after,2000+Math.sqrt(3600**2-550**2))
 near(short.edges.get(0)[1].get(1).after,2000+Math.sqrt(3600**2-3050**2))
 near(short.cuts.get(1).get(0).after,Math.hypot(2000,550))
 assert.equal(short.edges.get(0)[-1].size,0)

 // On a long fork, the same angle would put a 6 m return more than
 // 70 m away. Stop at the natural intersection if even R=0 is too far.
 const fork=plan([main,road([[0,0],[100000,27500]])])
 assert.deepEqual(radii(fork),[6000])
 assert.ok(fork.corners[0].center[0]<0)
 const diagonal=plan([main,road([[0,0],[90000,50000]])])
 assert.deepEqual(radii(diagonal),[2400,6000])
 assert.ok(diagonal.edges.get(0)[1].get(1).after<=9600*(1+Math.SQRT2))
 assert.deepEqual(radii(plan([main,road([[0,0],[100000,100000]])])),[6000,6000])
}

// Short survey steps on both streets do not shorten either approach.
// Preserve the diagonal tangencies and the extent of the centre cuts.
{
 const main=road([[-40000,0],[-500,0],[0,0],[300,0],[40000,0]])
 const arm=road([[0,0],[300,400],[600,800],[30000,40000]])
 const full=plan([trunk,road([[0,0],[30000,40000]])]),split=plan([main,arm])
 assert.deepEqual(radii(split),radii(full))
 assert.deepEqual(split.cuts.get(0).get(2),full.cuts.get(0).get(1))
 for(const side of [1,-1]){
  assert.deepEqual(split.edges.get(0)[side].get(2),full.edges.get(0)[side].get(1))
 }
}

// Two equal-width rays share an approach across the ±π bearing seam.
// Reversing the survey, rotating or mirroring must not swap which bank
// supplies the tangent. Check a tee and a four-way junction.
for(const cross of [false,true]){
 const ends=[[40000,2000],[40000,-2000],[-40000,0],[0,40000]]
 if(cross)ends.push([0,-40000])
 let reference
 for(const sx of [-1,1])for(const sy of [-1,1])for(const reverse of [false,true]){
  const flip=([x,y])=>[sx*x,sy*y]
  const arms=ends.map(end=>road(reverse?[flip(end),[0,0]]:[[0,0],flip(end)]))
  const result=plan(reverse?arms.reverse():arms)
  assert.equal(result.nodes[0].kind,cross?'cross':'tee')
  assert.equal(result.corners.length,cross?4:2)
  const centers=result.corners.map(c=>flip(c.center).map(Math.round)).sort()
  reference??=centers
  assert.deepEqual(centers,reference)
 }
}

// Re-plan from the editor's immutable shapes on a width/class change
// and on moving a vertex shared by both streets.
const source=AtlasMapShapes.read([trunk,branch(0)])
const original=JSON.stringify(source)
const wider=modify(source,1,{type:'set',widthMm:13200})
assert.deepEqual(radii(plan(wider)),[9000,9000])
assert.deepEqual(plan(wider).cuts.get(0).get(1),{before:6600,after:6600})
const raised=modify(wider,0,{type:'set',roadClass:'minor'})
assert.deepEqual(radii(plan(raised)),[15000,15000])
const moved=modify(raised,0,{type:'vertex',vertex:1,dx:3000,dy:0})
const updated=plan(moved)
assert.equal(updated.nodes.length,1)
assert.deepEqual(updated.nodes[0].p,[3000,0])
assert.equal(updated.corners.length,2)
assert.deepEqual(radii(plan(source)),[6000,6000])
assert.equal(JSON.stringify(source),original)

// Reuse the same immutable plan for drawing and collision checks. A
// building move can open a corner even though neither road has changed.
{
 const {cached}=AtlasMapJoins
 const lot={kind:'building',floors:2,style:'house',points:[[3600,3600],[5600,3600],[5600,5600],[3600,5600]]}
 const blocked=[...source,lot],previous=cached(blocked)
 assert.equal(cached(blocked),previous)
 assert.deepEqual(radii(previous),[6000])
 const clear=modify(blocked,2,{type:'move',dx:2100,dy:2100})
 assert.equal(blocked[0],clear[0])
 assert.deepEqual(radii(cached(clear)),[6000,6000])
 assert.deepEqual(radii(cached(wider)),[9000,9000])
 assert.deepEqual(cached(moved),updated)
 assert.equal(cached(blocked),previous)
 // Walks and paint do not bear on a return. An array that differs in nothing
 // else shares the plan, any other gets its own.
 const paved=clear.map((s,i)=>i?s:{...s,points:s.points.map(p=>[...p]),ink:{fill:'#123456'},walks:{left:{walkWidthMm:3000,walkHeightMm:150}}})
 assert.equal(cached(paved),cached(clear))
 assert.deepEqual(plan(paved),cached(clear))
 assert.notEqual(cached(paved.slice(0,2)),cached(clear))
 assert.deepEqual(radii(cached(paved.map((s,i)=>i?s:{...s,roadClass:'minor'}))),radii(plan(paved.map((s,i)=>i?s:{...s,roadClass:'minor'}))))
}

const data=AtlasMapData.sample()
const {shapes}=AtlasMapShapes.convert(data,{x:0,y:0,w:data.w,h:data.h})
const before=JSON.stringify(shapes),map=plan(shapes)
assert.ok(map.corners.length&&map.cuts.size)
for(const {r,arc} of map.corners){
 assert.ok(Number.isFinite(r)&&r>0&&arc.length>=3)
 for(const p of arc)assert.ok(p.every(Number.isFinite))
}
for(const marks of map.cuts.values())for(const {before,after} of marks.values()){
 assert.ok(Number.isFinite(before)&&before>=0&&Number.isFinite(after)&&after>=0)
}
assert.equal(JSON.stringify(shapes),before)
console.log('PASS · native and oblique map returns, clearance, shared banks, edits and Haebangchon')
