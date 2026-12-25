// Scramble paint belongs to the road pair and follows its current geometry.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','inks','contacts','striping','ground','constraints','roadjoins','sidecorners','scramble'])require('../app/'+name)
const S=AtlasScramble,preset=AtlasInks.preset('diagram')
const road=(id,x,y,rot,w=7200,lengthMm=86400)=>R.create(id,'road.straight',x,y,rot,120,{lengthMm,roadWidthMm:w})
const project=(p,view)=>{
 const [x,y,z]=R.rot(p,view-45)
 return [(x-y)*.8660254,(x+y)/2-z]
}
function plan(objects){
 const network=AtlasRoadJoins.resolve(objects)
 assert.deepEqual(S.plan(objects,{network}),[])
 for(const node of network.nodes)node.scramble=true
 return {network,paint:S.plan(objects,{network})}
}
const widths=AtlasGround.allowed('road.straight','roadWidthMm')
for(const w of widths)for(const d of widths){
 const objects=[road('a',500,2400,0,w),road('b',5300,-1600,90,d)]
 const before=JSON.stringify(objects)
 const {network,paint}=plan(objects)
 assert.equal(paint.length,1)
 const [o]=paint,[n]=network.nodes
 assert.equal(o.arms.length,4)
 assert.equal(o.owner,'a')
 assert.ok(o.diagonals.length>=4)
 const reached=new Set()
 for(const bar of o.diagonals){
  const quadrant=bar.map(([x,y])=>[Math.sign(x-n.x),Math.sign(y-n.y)].join('/'))
  assert.equal(new Set(quadrant).size,1)
  for(const [x,y,z] of bar){
   const dx=d/2+n.radius-Math.abs(x-n.x),dy=w/2+n.radius-Math.abs(y-n.y)
   assert.equal(z,n.z)
   assert.ok(Math.min(dx,dy)>=-.001&&Math.hypot(dx,dy)>=n.radius,'paint stays on asphalt')
  }
  const x=Math.abs((bar[1][0]+bar[2][0])/2-n.x),y=Math.abs((bar[1][1]+bar[2][1])/2-n.y)
  const inset=n.radius*(1-Math.SQRT1_2)
  if(Math.hypot(x-d/2-inset,y-w/2-inset)<320)reached.add(quadrant[0])
 }
 assert.equal(reached.size,4,'diagonals reach all four curb bisectors')
 for(const a of o.arms){
  assert.equal(a.lo,(a.axis?w:d)/2+n.radius+300)
  assert.equal(a.hi-a.lo,3000)
  assert.equal(a.depth,a.axis?d:w)
  for(const p of a.points.flat()){
   const delta=a.sign*(p[a.axis]-o.position[a.axis])
   assert.ok(delta===a.lo||delta===a.hi)
   assert.ok(Math.abs(p[1-a.axis]-o.position[1-a.axis])<=a.depth/2)
  }
 }
 for(const view of [45,135,225,315]){
  const part=S.draw(o,project,view,preset.style,AtlasInks.effective(preset,R.crossing))
  assert.ok(part.mesh&&part.generated)
  assert.equal(part.checks.length,4)
  assert.doesNotMatch(part.html,/NaN|undefined|Infinity/)
  assert.equal(part.html.match(/data-ground="diagonal"/g).length,o.diagonals.length)
  assert.equal(part.html.match(/data-ground="zebra"/g).length,o.arms.reduce((n,a)=>n+a.points.length,0))
  const [l,t,b,h]=part.box
  for(const p of [...o.diagonals,...o.arms.flatMap(a=>a.points)].flat()){
   const [x,y]=project(p,view)
   assert.ok(x>=l&&x<=l+b&&y>=t&&y<=t+h)
  }
 }
 assert.equal(JSON.stringify(objects),before)
}

const a=road('a',0,0,0),b=road('b',0,0,90)
const end=road('b',0,43200,90)
for(const pair of [[a,end],[road('a',39600,0,0),end]]){
 const {network,paint}=plan(pair)
 assert.equal(network.nodes.length,1)
 assert.deepEqual(paint,[])
 assert.deepEqual(S.arms(pair,network.nodes[0]),[])
}
{
 // When a road ends just beyond a crossing, there is no room for a
 // straight zebra on that arm. The diagonals still meet the sharp corners.
 const {network,paint}=plan([road('a',0,0,0,7200,7300),b])
 assert.equal(network.nodes[0].radius,0)
 assert.deepEqual(paint[0].arms.map(o=>o.axis),[1,1])
 for(const [x,y] of paint[0].diagonals.flat())assert.ok(Math.max(Math.abs(x),Math.abs(y))<=3600)
}
for(const gap of [21000,24000,27000]){
 const {paint:[left,right]}=plan([a,b,road('c',gap,0,90)])
 const exit=left.arms.find(o=>o.axis===0&&o.sign===1)
 const entry=right.arms.find(o=>o.axis===0&&o.sign===-1)
 if(gap===21000)assert.ok(!exit&&!entry)
 else{
  assert.ok(exit.hi+entry.hi<gap)
  assert.equal(exit.hi-exit.lo===3000,gap===27000)
 }
}

for(const turn of [0,180]){
 const objects=[road('a',-400,0,turn),road('b',0,600,90+turn),
  R.create('m',R.crossing,11500,5,turn,125),
  R.create('n','crossing.zebra',0,-11500,90+turn,120),
  R.create('off',R.crossing,-11500,0,turn,0),
  R.create('far',R.crossing,0,29500,90+turn,120)]
 const {network,paint:[o]}=plan(objects),[node]=network.nodes
 assert.deepEqual(o.arms.map(a=>[a.axis,a.sign]),[[0,-1],[1,1]])
 const roads=objects.slice(0,2).map(r=>({id:r.instanceId,p:r.position,h:3600,dir:turn?-1:1}))
 S.cutPaint(roads,network.byId,node,o.arms)
 for(const arm of o.arms){
  const road=roads[arm.axis],join=network.byId.get(road.id)
  const station=(arm.center[arm.axis]-road.p[arm.axis])*road.dir
  const cut=c=>c.from<station&&station<c.to
  assert.ok(join.centers.some(cut))
  assert.equal(join.edges.filter(cut).length,2)
  assert.ok(join.arcs.every(c=>c.scramble))
 }
}
// A house at one corner makes it sharper. The stripes there end at its kerb, the
// others stay, and so do the crossings in front of all four arms.
{
 const objects=[road('a',0,0,0),road('b',0,0,90)],house=R.create('h','building.villa',9100,8100,0,150,{widthMm:8000,depthMm:6000})
 const paint=list=>{
  const network=AtlasRoadJoins.resolve(list)
  network.nodes[0].scramble=true
  return {network,o:S.plan(list,{network})[0]}
 }
 const free=paint(objects),{network,o}=paint([...objects,house]),[n]=network.nodes
 const near=bars=>bars.filter(bar=>bar[0][0]>0&&bar[0][1]>0),rest=bars=>bars.filter(bar=>!near([bar]).length)
 const {r}=network.corners.find(c=>c.sx>0&&c.sy>0)
 assert.ok(r>0&&r<n.radius)
 assert.deepEqual(rest(o.diagonals),rest(free.o.diagonals))
 assert.deepEqual(o.arms,free.o.arms)
 assert.notDeepEqual(near(o.diagonals),near(free.o.diagonals))
 for(const [x,y] of near(o.diagonals).flat())
  assert.ok(Math.min(3600+r-x,3600+r-y)>=-.001&&Math.hypot(3600+r-x,3600+r-y)>=r-.001,'paint stays on asphalt')
}
console.log('Scramble crossings passed for all road widths, views, close junctions and existing markings.')
