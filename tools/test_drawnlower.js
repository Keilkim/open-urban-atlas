// node tools/test_drawnlower.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','contacts','striping','ground','constraints','roadjoins','sidecorners','slabs','paving',
 'cornercuts','intersections','scramble','snapping','curbbrush'])
 require('../app/'+name)
const C=AtlasSideCorners,H=150
const style={sidewalkFill:'#f1f0ee',curbFill:'#ffffff'}
const ink={innerWidth:15,outerWidth:30,innerStroke:'#777',outerStroke:'#222',mode:'original'}
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`)
const tile=(x,y,turn=0,options={},z=0)=>R.create('t','sidewalk.paving',x,y,turn,z,options)
const corner={x:0,y:0,sx:1,sy:1,r:6000,z:0,lowered:true,extendX:3300,extendY:0}
const raised={...corner,lowered:false}
assert.equal(C.height([6000,300],[raised],H),undefined)
assert.equal(C.height([0,0],[corner],H),undefined)
assert.equal(C.height([6000,1800],[corner],H),undefined)
assert.deepEqual(C.local(tile(7500,1500),[raised]),[])
assert.deepEqual(C.local(tile(7500,1500,0,{site:true}),[corner]),[])
assert.deepEqual(C.local(tile(7500,1500,0,{},100),[corner]),[])
assert.deepEqual(C.local(tile(12000,1500),[corner]),[])
assert.deepEqual(C.local(tile(1500,9000),[corner]),[])
assert.deepEqual(C.local(tile(7500,4500),[corner]),[])

// The two straight ends support different crossing widths. A rotated row
// must carry the same terrain as an unrotated one in all four quadrants.
let views=0
for(const sx of [-1,1])for(const sy of [-1,1]){
 const x=200,y=-700,z=250,r=6000
 const c={...corner,x,y,sx,sy,z,extendY:700}
 const at=(u,v)=>[x+sx*u,y+sy*v]
 const h=(u,v)=>C.height(at(u,v),[c],H)??H
 for(const a of [0,.19,Math.PI/4,1.23,Math.PI/2]){
  for(const [d,start] of [[0,0],[150,0],[300,0],[1050,75],[1800,H],[2000,H]]){
   const u=r-(r-d)*Math.cos(a),v=r-(r-d)*Math.sin(a)
   close(h(u,v),start)
  }
 }
 for(const turn of [0,90,180,270]){
  for(const [u,v,expected] of [[r+3300,0,0],[r+3900,0,75],[r+4500,0,H],
    [r+3600,1050,112.5],[300,r+700,0],[300,r+1300,75],[300,r+1900,H]]){
   const p=at(u,v),o=tile(...p,turn,{},z)
   const curves=C.local(o,[c])
   assert.equal(curves.length,1)
   assert.equal(curves[0].extendX,turn%180?700:3300)
   close(C.height([0,0],curves,H)??H,expected)
   assert.equal(AtlasGround.support({...o,curves},p).z,Math.round(z+expected))
  }
  const o=tile(...at(1500,1500),turn,{},z)
  const curves=C.local(o,[c])
  const point=at(6000-4950*Math.SQRT1_2,6000-4950*Math.SQRT1_2)
  assert.equal(AtlasGround.support({...o,curves},point).z,z+75)
  for(const angle of [45,135,225,315]){
   const {html,box}=AtlasSlabs.draw({...o,curves},angle,style,ink)
   assert.ok(box.every(Number.isFinite))
   assert.doesNotMatch(html,/NaN|Infinity|curved-curb/)
   assert.match(html,/data-ground="lowered-curb"/)
   assert.match(html,/data-ground="corner-slope"/)
   views++
  }
 }
}

// A single long edge and two shorter tiles must use the same profile on
// their shared boundary. In particular, keep the start and end of a wing.
assert.deepEqual(C.drape([[6000,0,H],[18000,0,H]],[corner],H),
 [[6000,0,0],[9300,0,0],[10500,0,H],[18000,0,H]])
assert.deepEqual(C.drape([[7500,3000,H],[7500,0,H]],[corner],H),
 [[7500,3000,H],[7500,1800,H],[7500,300,0],[7500,0,0]])
assert.deepEqual(C.drape([[9600,0,H],[9600,3000,H]],[corner],H),
 [[9600,0,37.5],[9600,300,37.5],[9600,1425,H],[9600,3000,H]])
const seam=[[3000,900,H],[3000,3000,H]]
assert.deepEqual(C.drape(seam,[corner],H),C.drape(seam.slice().reverse(),[corner],H).reverse())
const pad=tile(7500,1500)
const contacts=[{axis:'y',sign:-1,from:-1500,to:1500,baseZ:0}]
const draw=o=>AtlasSlabs.draw({...o,curves:C.local(o,[corner])},225,style,ink,contacts).html
assert.doesNotMatch(draw(pad),/curb-face/)
assert.match(draw(tile(10500,1500)),/curb-face/)
assert.doesNotMatch(draw({...tile(1500,1500),mask:{panels:[]}}),/corner-slope|lowered-curb/)
assert.doesNotMatch(draw({...tile(1500,1500),gaps:[{from:-1500,to:1500}]}),/corner-slope|lowered-curb/)
assert.doesNotMatch(draw(tile(7500,1500,0,{walkHeightMm:0})),/corner-slope/)
for(const r of [100,300,600,1600,1800,2400,6000,15000]){
 const c={...corner,r}
 const slope=C.apron(c,H)
 for(const p of slope.rear)close(C.height(p,[c],H)??H,H)
 assert.ok(slope.top.flat().every(Number.isFinite))
}

// Real road joins derive a corner on a repeated strip. Switching to a
// scramble extends the lowered portion to the end of the zebra bars.
const road=(id,turn)=>R.create(id,'road.straight',0,0,turn,0,{lengthMm:48000})
const h=road('h',0),v=road('v',90),walk=tile(8100,5100,0,{repeat:3})
const node=AtlasRoadJoins.resolve([h,v]).nodes[0]
const one=AtlasIntersections.edit(h,node,[0],true)
const scramble=AtlasIntersections.edit(h,node,[],true,'scramble')
for(const lead of [h,one,scramble,h]){
 const objects=[lead,v,walk],G=AtlasGround
 const active=G.attach(walk,G.context(objects))
 const {html}=AtlasSlabs.draw(active,225,style,ink,active.contacts)
 assert.equal(G.surface(objects,[5400,5400]).z,lead===h?H:0)
 assert.equal(G.surface(objects,[11000,3700]).z,lead===scramble?0:H)
 assert.equal(html.includes('data-ground="curved-curb-face"'),lead===h)
 assert.equal(html.includes('data-ground="curb-face"'),lead!==scramble)
}

// Brush strokes must not lay another ramp across a scramble landing, even
// within snapping distance of its end. The next raised section stays usable.
const B=AtlasCurbBrush
for(const axis of [0,1])for(const sx of [-1,1])for(const sy of [-1,1])for(const flip of [0,180]){
 const at=(u,v=3600)=>axis?[sx*v,sy*u]:[sx*u,sy*v]
 const row=tile(...at(12600,5100),axis*90+flip,{repeat:6})
 const plain=[h,v,row],active=[scramble,v,row]
 const state=B.prepare(active),pick=(s,u)=>B.hit(s,at(u),600)
 const elevated=tile(...at(12600,5100),axis*90+flip,{repeat:6},100)
 assert.ok(pick(B.prepare([scramble,v,elevated]),11200))
 for(const t of [9600,11200,12800]){
  assert.ok(pick(B.prepare(plain),t))
  assert.equal(pick(state,t),null)
  assert.ok(B.hit(state,at(t),600,100,null,{includeOccupied:true}).occupied)
 }
 const after=pick(state,13000)
 const next=B.plan(after,after).parts[0].entry
 assert.deepEqual(next.position,[...at(13800,4650),0])
 assert.ok(B.valid(active,next))
 const start=pick(B.prepare(plain),12800)
 const old={...B.plan(start,start).parts[0].entry,instanceId:'old'}
 const snapshot=JSON.stringify(old)
 assert.equal(B.snap(old,active,100,600),null)
 assert.ok(!B.valid(active,old))
 // A previous cut straddles the end of the automated stretch. Its tail
 // must not be double-painted, dropped, or moved while this mode is on.
 const scene=[...active,old]
 assert.equal(pick(B.prepare(scene),13300),null)
 assert.ok(B.valid(scene,old))
 const restored=[...plain,old],bank=B.prepare(restored)
 assert.deepEqual(B.snap(old,restored,0,600).position,old.position)
 const handle=pick(bank,14500)
 const over=B.hit(bank,at(12800),600,100,handle)
 assert.deepEqual(B.plan(handle,over).parts[0].replace,[old])
 assert.equal(JSON.stringify(old),snapshot)
}
// A crossing can run through three differently oriented tiles. Only the
// selected bank is lowered and the next contact keeps its snap origin.
const row=[9900,12900,15900].map((x,i)=>({...tile(x,5100,i*90),instanceId:'p'+i}))
const opposite={...tile(12000,-5100),instanceId:'opposite'}
const zebra=R.create('mark','crossing.zebra',11900,0,0,0,{widthMm:3600})
const split=B.prepare([one,v,zebra,...row,opposite])
assert.equal(B.hit(split,[10500,3600],100),null)
assert.equal(B.hit(split,[13500,3600],600),null)
assert.ok(B.hit(split,[11500,-3600],100))
const adjacent=B.hit(split,[14000,3600],600)
assert.equal(adjacent.edge.lo,13700)
assert.deepEqual(B.plan(adjacent,adjacent).ids,['p1','p2'])
console.log('PASS ·',views,'lowered corner views, rotated extensions, cross-tile slopes, support and brush protection')
