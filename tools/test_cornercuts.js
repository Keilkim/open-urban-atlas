// node tools/test_cornercuts.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','inks','striping','contacts','ground','slabs','junction','cornercuts','parts'])require('../app/'+file)
const G=AtlasGround,C=AtlasCornerCuts,scene=AtlasInks.preset('diagram')
const junction=(o,rotation=0)=>R.create('hub',R.junction,820,-640,rotation,80,o)
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' != '+b)
const world=(j,i,q)=>R.rot(q,j.rotation+90*i).map((v,k)=>v+j.position[k])
const draw=(j,angle)=>AtlasJunction.draw(j,angle,scene.style,AtlasInks.effective(scene,j.code)).html
let cases=0
for(const rotation of [0,90,180,270])for(const i of [0,1,2,3])
for(const cornerStyle of G.choices.cornerStyle)for(const option of [
 ...G.choices.cornerRadiusMm.map(cornerRadiusMm=>({cornerRadiusMm})),{roadWidthMm:13200},{roadWidthMm:19200}
]){
 const j=junction({cornerStyle,...option,lowering:'off'},rotation)
 const saved=JSON.stringify(j)
 const g=G.settings(j),{h,r}=g
 const mid=AtlasStriping.entry(h,r,cornerStyle)
 const central=world(j,i,[mid,mid])
 const at=(s,d=0)=>world(j,i,C.point(g,s,d))
 const lip=C.hit(j,central,1)
 assert.equal(lip.i,i)
 approx(lip.station,0)
 approx(lip.distance,0)
 assert.equal(lip.point[2],230)
 const click=C.apply(j,lip)
 assert.equal(JSON.stringify(j),saved)
 assert.deepEqual(click.options.cuts,[{i,lo:-900,hi:900}])
 assert.deepEqual(G.read(j.code,click.options),click.options)
 assert.equal(C.hit(click,central,60),null)
 assert.equal(C.hit(click,central,60,true).point[2],80)
 assert.equal(G.support(click,central).z,80)
 assert.equal(G.support(click,world(j,(i+1)%4,[mid,mid])).z,230)
 for(const s of [-900,-460,0,730,900]){
  for(const [d,z] of [[0,0],[300,0],[600,30],[1050,75],[1650,135],[1800,150]]){
   const p=at(s,d)
   assert.equal(G.support(click,p).z,z+80)
   const local=R.rot(p.map((v,k)=>v-j.position[k]),-rotation)
   approx(G.level(local,G.settings(click)),z)
  }
 }
 for(const s of [-1,1]){
  assert.equal(G.support(click,at(s*1500,300)).z,155)
  assert.equal(G.support(click,at(s*2100,300)).z,230)
  const tip=C.hit(j,at(s*C.limit(g)),1)
  const last=C.apply(j,tip,tip,2400).options.cuts[0]
  assert.equal(last.hi-last.lo,2400)
  assert.equal(s>0?last.hi:last.lo,s*C.limit(g))
 }
 // Drag from the first straight, past the corner and down the other arm.
 const first=h+Math.max(3400,r+1000),far=h+Math.max(4900,r+1000)
 const a=C.hit(j,world(j,i,[first,h-90]),100),b=C.hit(j,world(j,i,[h+120,far]),130)
 assert.ok(a.station>0&&b.station<0)
 approx(a.distance,90);approx(b.distance,120)
 const stroke=C.apply(j,a,b)
 assert.deepEqual(C.apply(j,b,a),stroke)
 assert.deepEqual(C.apply(stroke,lip),stroke)
 for(const q of C.guide(j,a,b))assert.equal(G.support(stroke,q).z,80)
 assert.equal(G.support(stroke,world(j,i,[first,h+1050])).z,155)
 assert.equal(G.support(stroke,world(j,i,[h+1050,far])).z,155)
 const model=G.expand(stroke)
 assert.ok(model.parts[0].members.includes('curb.ramp'))
 for(const p of model.parts.filter(p=>p.code==='traffic_control.signal.pole'))
  assert.equal(G.support(stroke,p.position).z,p.position[2])
 const angle=45+rotation,html=draw(stroke,angle)
 assert.doesNotMatch(html,/NaN|Infinity|undefined/)
 assert.equal(html.split('data-ground="manual-slope"').length,2)
 // Confirm that the first ramp vertex coincides with the visual low curb.
 const cut=stroke.options.cuts[0]
 const [x,y]=R.rot(C.point(g,cut.lo,300),angle-45+90*i)
 const xy=[(x-y)*.8660254,(x+y)/2].map(n=>+n.toFixed(2)).join(' ')
 assert.ok(html.split('data-ground="manual-slope"')[0].split('<path d="M').pop().startsWith(xy+' '))
 assert.equal(C.hit(j,world(j,i,[far+100,h+1200]),900),null)
 assert.equal(C.hit(j,world(j,i,[far+100,h-1200]),900),null)
 assert.equal(C.hit(j,j.position,900),null)
 cases++
}

const j=junction({crossingMode:'scramble',arms:{1:{walkHeightMm:0},2:{walkHeightMm:200}}})
const g=G.settings(j),{h,center}=g
const at=(i,s,d=0)=>world(j,i,C.point(g,s,d))
assert.equal(C.hit(j,at(1,10000),200),null)
assert.equal(C.hit(j,at(2,0),200),null)
assert.equal(C.hit(j,world(j,2,[center,h]),100),null)
const start=C.hit(j,at(2,-10000),10),end=C.hit(j,at(2,10000),10)
assert.equal(C.range(j,start,C.hit(j,at(0,10000),10)),null)
const wide=C.apply(j,start,end)
assert.equal(G.support(wide,at(2,8200,1050)).z,180)
for(const i of [0,1,2,3]){
 for(const d of [0,150,300,1050,1800]){
  for(const p of [[center,h+d],[h+d,center],G.diagonalRamp(0,(Math.max(300,d)-300)/1500,g)]){
   const q=world(j,i,p)
   assert.ok(G.support(wide,q).z<=G.support(j,q).z)
  }
 }
}
assert.equal(draw(wide,45).split('data-ground="zebra"').length,draw(j,45).split('data-ground="zebra"').length)
assert.equal(draw(wide,45).split('data-ground="diagonal"').length,draw(j,45).split('data-ground="diagonal"').length)
for(const i of [0,1,2,3]){
 const selection={kind:'paving',i,side:1}
 const {controls,hint}=AtlasParts.geometry(wide,selection)
 assert.equal(controls.includes('data-choice="clearCuts"'),i===2)
 assert.equal(hint.includes('직접 그린 턱낮춤'),i===2)
}
const walker=R.create('test','people.walking',...at(2,9200,1050).slice(0,2),0,280)
G.settle([walker,wide],j,wide)
assert.equal(walker.position[2],180)
G.settle([walker,j],wide,j)
assert.equal(walker.position[2],280)
const pair={i:2,lo:1000,hi:2000}
const merged=G.read(j.code,{cuts:[pair,{...pair,lo:1500,hi:3100},{i:0,lo:-50000,hi:-12000}]})
assert.deepEqual(merged.cuts,[{i:0,lo:-C.limit(g),hi:-12000},{...pair,hi:3100}])
for(const cuts of [null,{},[{}],[null],[{...pair,i:4}],[{...pair,lo:'0'}],[{...pair,hi:0}],[{...pair,hi:2000.5}]])
 assert.throws(()=>G.read(j.code,{cuts}))
assert.equal(C.hit(R.create('r','road.straight',0,0),[0,0],500),null)
assert.equal(C.hit(junction({walkHeightMm:0}),at(0,11000),500),null)
console.log('PASS · '+cases+' corner strokes, profiles, rotated starts, partial and full returns, automatic crossings and JSON')
