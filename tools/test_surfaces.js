// node tools/test_surfaces.js
// The blocks of a sidewalk and the stones of a stream's walls: they cover their
// place and nothing beside it, carry on from piece to piece and never change.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','sizes','bearing','kits','levels','overpass','streams','avenue','contacts','striping','pavers','ground','slabs','junction','snapping','lots',
 'inks','extrude','facility','daylight','buildings','forecourt','access','constraints','plots','terraces','openings','streamart'])require('../app/'+file)
const P=AtlasPavers
const area=list=>list.reduce((n,[l,t,r,b])=>n+(r-l)*(b-t),0)

assert.equal(P.of({}),'mixed')
assert.equal(P.of({paver:'marble'}),'mixed')
for(const kind of P.kinds){
 assert.equal(P.of({paver:kind}),kind)
 const box=[-3000,-3000,3000,3000],found=P.blocks(kind,box),all=Object.values(found).flat()
 assert.ok(all.length>5,kind)
 for(const [l,t,r,b] of all)assert.ok(l>=box[0]&&t>=box[1]&&r<=box[2]&&b<=box[3]&&r>l&&b>t)
 for(const [i,a] of all.entries())for(const b of all.slice(0,i))
  assert.ok(Math.min(a[2],b[2])-Math.max(a[0],b[0])<1e-6||Math.min(a[3],b[3])-Math.max(a[1],b[1])<1e-6,'two blocks in one place')
 for(const [x0,y0,x1,y1] of P.joints(kind,box))assert.ok(Math.min(x0,x1)>=box[0]&&Math.max(x0,x1)<=box[2]&&Math.min(y0,y1)>=box[1]&&Math.max(y0,y1)<=box[3])
 // The same again, however often it is asked for.
 assert.deepEqual(P.blocks(kind,box),found)
}
// Mixed grey: about half of it in the colour of the ground, the rest in three tones.
{
 const box=[-18000,-18000,18000,18000],found=P.blocks('mixed',box),share=k=>area(found[k])/area([box])
 for(const [tone,n] of [['dark',.2],['light',.2],['white',.12]])assert.ok(Math.abs(share(tone)-n)<.03,tone+' '+share(tone))
}
// Two walks side by side carry on the same rows: what one shows left of the line
// and the other right of it is what a single one would show.
{
 const rows=(item,[l,t,r,b])=>{
  const [x,y]=item.position,from=P.start(item)
  return Object.entries(P.blocks('mixed',[l,t,r,b].map((n,i)=>n-(i%2?y:x)),from)).flatMap(([tone,list])=>list.map(q=>tone+q.map((n,i)=>Math.round(n+(i%2?y:x))))).sort()
 }
 const one={position:[0,0,0],rotation:0},two={position:[3000,0,0],rotation:0},far={position:[1200,600,0],rotation:0}
 assert.deepEqual(rows(two,[1500,-1500,4500,1500]),rows(one,[1500,-1500,4500,1500]))
 assert.deepEqual(rows(far,[0,0,2400,1200]),rows(one,[0,0,2400,1200]))
}
// Black and white has the joints only. The other styles tell the four kinds apart.
for(const kind of P.kinds)assert.deepEqual(P.colours(kind,'#e6e4e0',{mode:'mono'},false),{ground:'#e6e4e0'})
for(const original of [true,false])
 assert.equal(new Set(P.kinds.map(kind=>JSON.stringify(P.colours(kind,'#e6e4e0',{},original)))).size,4)

// Three kinds of wall along a stream.
{
 const S=AtlasStreams,eye=[-1,-1,.8],bed=(stone,x=0)=>{
  const {version,sha256}=ATLAS.items['water.stream'],item={...R.create('s','water.stream',x,0,0,0,stone?{stone}:{}),version,sha256}
  return S.expand(S.attach(item,[item])).parts.find(p=>p.bed)
 }
 const wall=(stone,x)=>S.faces(bed(stone,x),eye).filter(f=>f.stones?.length)
 assert.equal(bed().bed.face,'cut')
 const seen=new Set()
 for(const kind of ['cut','natural','diamond']){
  const faces=wall(kind)
  assert.ok(faces.length,kind)
  for(const f of faces){
   const [lo,hi]=[0,1,2].map(i=>f.ring.map(p=>p[i])).reduce(([a,b],v)=>[[...a,Math.min(...v)],[...b,Math.max(...v)]],[[],[]])
   assert.ok(f.stones.length>8)
   for(const q of f.stones.flatMap(s=>s.ring).concat(f.lines.flat()))assert.ok(q.every((n,i)=>n>=lo[i]-1e-6&&n<=hi[i]+1e-6),kind+' '+q)
  }
  seen.add(JSON.stringify(faces.map(f=>f.stones.length)))
  assert.deepEqual(wall(kind),faces)
 }
 assert.equal(seen.size,3)
}
console.log('ok surfaces: paving blocks and stream walls')
