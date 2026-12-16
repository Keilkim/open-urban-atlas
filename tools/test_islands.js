// Corner channelization follows the road, with no saved or orphaned geometry.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','inks','contacts','striping','ground','constraints','roadjoins','sidecorners','slabs','junction','islands'])require('../app/'+name)
const G=AtlasGround,I=AtlasIslands,preset=AtlasInks.preset('diagram')
const road=(id,x=0,y=0,r=0,options={})=>R.create(id,'road.straight',x,y,r,0,{roadWidthMm:19200,lengthMm:86400,...options})
const hub=(opts={},r=0)=>R.create('j',R.junction,2200,-1500,r,120,{roadWidthMm:19200,...opts})
const plan=objects=>I.plan(objects,G.context(objects))
const markup=o=>AtlasJunction.draw(o,45,preset.style,AtlasInks.effective(preset,o.code)).html
const project=(p,view)=>{
 const [x,y,z]=R.rot(p,view-45)
 return [(x-y)*.8660254,(x+y)/2-z]
}
function clear(island,[cx,cy,z],r){
 for(const [x,y,h] of island.points){
  const u=Math.abs(x-cx)-9600,v=Math.abs(y-cy)-9600
  assert.equal(z,h)
  assert.ok(Math.min(u,v)>=-2700,'two inside lanes plus clearance')
  assert.ok(Math.hypot(r-u,r-v)>=r+3600-.001,'outside turning channel')
 }
}
for(const opts of [{cornerRadiusMm:2400},{cornerStyle:'square'},{cornerStyle:'bevel'},
 {trafficIslands:false},{crossingMode:'scramble'},{crossingMode:'diagonal'},
 {arms:{1:{diagonalEnabled:true}}},...G.choices.roadWidthMm.filter(w=>w<19200).map(roadWidthMm=>({roadWidthMm}))]){
 assert.deepEqual(plan([hub(opts)]),[])
}
for(const r of [0,90,180,270]){
 const j=hub({},r),g=G.settings(j),before=JSON.stringify(j),islands=plan([j])
 assert.equal(islands.length,4)
 assert.equal(new Set(islands.map(o=>o.instanceId)).size,4)
 assert.equal(markup(I.attach(j,islands)).match(/data-ground="arrow-right"/g).length,4)
 assert.doesNotMatch(markup(I.attach(j,islands)),/arrow-straight-right/)
 assert.equal(JSON.stringify(j),before)
 for(const island of islands){
  clear(island,j.position,g.r)
  assert.ok(island.points.every(p=>p.slice(0,2).every((v,i)=>Math.abs(v-j.position[i])<g.center-g.w/2)))
  const unit=I.draw(island,project,r+45,preset.style,AtlasInks.effective(preset,'road.island'))
  assert.match(unit.html,/data-ground="traffic-island"/)
  assert.doesNotMatch(unit.html,/NaN|undefined|Infinity/)
  const [x,y,w,h]=unit.box
  for(const p of island.points){
   const [u,v]=project(p,r+45)
   assert.ok(x<=u&&u<=x+w&&y<=v-150&&v<=y+h)
  }
 }
}
const h=road('h'),v=road('v',0,0,90)
for(const opt of [{roadWidthMm:13200},{lengthMm:24000},{trafficIslands:false}]){
 assert.equal(plan([h,road('v',0,0,90,opt)]).length,0)
}
const stem=road('stem',0,16800,90,{lengthMm:52800})
assert.equal(plan([h,stem]).length,2)
const walkAtT=R.create('walk',R.crossing,0,25400,90,0,{roadWidthMm:19200})
const tee=[walkAtT,h,stem],teeApproach=G.attach(walkAtT,G.context(tee))
const paint=markup(I.attach(teeApproach,plan(tee)))
assert.equal(paint.match(/data-ground="arrow-left"/g).length,2)
assert.equal(paint.match(/data-ground="arrow-right"/g).length,1)
assert.doesNotMatch(paint,/arrow-left-right/)
assert.equal(plan([road('arm',16800,0,0,{lengthMm:52800}),stem]).length,0)
const four=plan([h,v])
assert.equal(four.length,4)
const scaled=plan([road('h',0,0,0,{islandLengthPct:60,islandWidthPct:80}),v])
for(const [i,island] of scaled.entries()){
 clear(island,[0,0,0],G.context([h,v]).network.nodes[0].radius)
 for(const k of [0,1]){
  const length=o=>Math.max(...o.points.map(p=>Math.abs(p[k])))-Math.min(...o.points.map(p=>Math.abs(p[k])))
  assert.ok(Math.abs(length(island)/length(four[i])-(k ? .8 : .6))<.02)
 }
}
for(const tag of ['islandLengthPct','islandWidthPct']){
 assert.throws(()=>G.read(h.code,{[tag]:39}))
 assert.deepEqual(G.read(h.code,{[tag]:80}),{[tag]:80})
}
for(const rotation of [0,90,180,270]){
 const item=R.create('oval','road.island',0,0,rotation,0,{widthMm:9700,depthMm:2200})
 assert.deepEqual(G.read(item.code,item.options),item.options)
 assert.equal(G.support(item,R.rot([4800,0],rotation)).z,150)
 assert.equal(G.support(item,R.rot([4800,900],rotation)),null)
 const shape=I.capsule(item,project,45,preset.style,AtlasInks.effective(preset,item.code))
 assert.doesNotMatch(shape.html,/NaN|undefined|Infinity/)
}
require('../app/analysis')
const graph=AtlasAnalysis.build({objects:[h,v]})
assert.equal(graph.nodes.filter(n=>n.code==='road.island'&&n.kind==='part').length,4)
assert.equal(graph.edges.filter(e=>e.type==='supported-by'&&e.basis==='generated').length,8)
const radius=G.context([h,v]).network.nodes[0].radius
for(const island of four)clear(island,[0,0,0],radius)
const pavement=R.create('p','sidewalk.paving',11100,11100)
assert.equal(plan([h,v,pavement]).length,4,'paving clipped to corner remains clear')
const overlap=R.create('z','crossing.zebra',9000,0,0,0,{roadWidthMm:19200,widthMm:3000})
assert.equal(plan([h,v,overlap]).length,2,'suppress only overlapping corners')
for(const r of [0,90,180,270]){
 const [x,y]=R.rot([9600+radius+3800,0],r)
 const [bx,by]=R.rot([9000,-9000],r)
 const blocker=R.create('b','road.island',bx,by)
 for(const rotation of [r,(r+180)%360]){
  const walk=R.create('w',R.crossing,x,y,rotation,0,{roadWidthMm:19200})
  const objects=[h,v,walk],base=G.attach(walk,G.context(objects))
  assert.match(markup(I.attach(base,plan(objects))),/data-ground="arrow-right"/)
  const reduced=plan([...objects,blocker])
  assert.equal(reduced.length,3)
  assert.match(markup(I.attach(base,reduced)),/data-ground="arrow-straight-right"/)
  assert.equal(base.approaches[0].rightOnly,undefined)
 }
}
console.log('PASS · channelized corners, clear lanes and crossings, T/X and arrow direction, opt-out and projection')
