// node tools/test_mapmarkings.js
'use strict'
const assert=require('node:assert/strict')
require('../app/striping')
require('../app/mapmarkings')
for(const name of ['roadjoins','mapclearance','mapjoins'])require('../app/'+name)
const {draw}=AtlasMapMarkings
const palette={stripe:'#fffdf1',yellow:'#ffc555',I:22,inside:'#344854'}
const road=(widthMm,points=[[0,0],[27000,0]])=>({kind:'road',points,widthMm})
const paint=(shape,cuts,colors=palette)=>draw(shape,cuts,colors)
const paths=(html,kind)=>[...html.matchAll(/<path d="([^"]+)"[^>]* data-map-mark="([^"]+)"\/>/g)]
 .filter(m=>m[2]===kind).map(m=>m[1])

// The same centre and edge offsets, coverage threshold and lane count as
// straight streets. The 3 m dashes repeat at an 8 m interval.
assert.equal(paint(road(5999)),'')
assert.equal(paint({kind:'building'}),'')
for(const [width,count] of [[6000,0],[12800,0],[13200,2],[19200,4]]){
 const html=paint(road(width))
 assert.deepEqual(paths(html,'center-line'),['M0 -93L27000 -93','M0 93L27000 93'])
 const edge=width/2-300
 assert.deepEqual(paths(html,'edge-left'),[`M0 -${edge}L27000 -${edge}`])
 assert.deepEqual(paths(html,'edge-right'),[`M0 ${edge}L27000 ${edge}`])
 assert.equal(paths(html,'lane-divider').length,count)
 assert.match(html,/stroke="#ffc555" stroke-width="94" data-map-mark="center-line"/)
 assert.match(html,/stroke="#fffdf1" stroke-width="90" data-map-mark="edge-left"/)
 if(count)assert.match(html,/stroke-dasharray="3000 5000" stroke="#fffdf1" stroke-width="110"/)
}
assert.doesNotMatch(paint(road(6000),null,{stripe:'#ffffff',I:0}),/#ffc555|undefined/)
assert.deepEqual(paths(paint(road(13200)),'lane-divider'),['M0 -3300L27000 -3300','M0 3300L27000 3300'])

// The cut begins on an earlier segment. Overlapping gaps must be merged,
// even if supplied out of order. No painted bridge across a junction.
const street=road(13200,[[0,0],[8000,0],[13000,0],[16000,0],[26000,0]])
const cuts=new Map([[3,{before:500,after:5000}],[2,{before:8000,after:6000}]])
const before=structuredClone([street,cuts])
const marked=paint(street,cuts)
assert.deepEqual([street,cuts],before)
for(const kind of ['center-line','edge-left','edge-right','lane-divider']){
 for(const d of paths(marked,kind))assert.match(d,/^M0 (-?\d+)L5000 \1M21000 \1L26000 \1$/)
}
assert.equal(paint(street,new Map([[1,{before:20000,after:20000}]])),'')

// On a 90° turn the outer stripe traces a quarter-circle. The two inner
// tangents intersect at (8700,3300) without a bevel across the corner.
const bend=road(7200,[[0,0],[12000,0],[12000,13000]])
assert.deepEqual(paths(paint(bend),'edge-left'),['M0 -3300L12000 -3300A3300 3300 0 0 1 15300 0L15300 13000'])
assert.deepEqual(paths(paint(bend),'edge-right'),['M0 3300L8700 3300L8700 13000'])
const diagonal=road(6600,[[0,0],[3000,4000],[13000,4000]])
const clipped=paint(diagonal,new Map([[1,{before:2000,after:4000}]]))
assert.deepEqual(paths(clipped,'edge-left'),['M2400 -1800L4200 600M7000 1000L13000 1000'])
const loop=road(7200,[[0,0],[20000,0],[20000,20000],[0,20000],[0,0]])
const loopPath=paths(paint(loop,new Map([[0,{before:3000,after:1000}]])),'edge-left')[0]
assert.match(loopPath,/^M1000 -3300.*L-3300 3000$/)
const hairpin=road(19200,[[0,0],[8000,0],[0,1],[37000,17000]])
assert.doesNotMatch(paint(hairpin),/NaN|Infinity|undefined/)
const folded=road(19200,Array.from({length:256},(_,i)=>[(-1)**i*10000000,i*200]))
assert.doesNotMatch(paint(folded),/stroke-dasharray/)
assert.doesNotMatch(paint(road(19200),null,{...palette,dashes:false}),/stroke-dasharray/)
// At a tee the continuous bank keeps its line. The two white returns
// are tangent to the other bank, 300 mm inside the pavement edge.
const tee=[road(7200,[[-30000,0],[0,0],[30000,0]]),road(7200,[[0,0],[0,30000]])]
const plan=AtlasMapJoins.plan(tee)
const deck=draw(tee[0],plan.cuts.get(0),palette,plan.edges.get(0))
assert.deepEqual(paths(deck,'edge-left'),['M-30000 -3300L0 -3300L30000 -3300'])
assert.deepEqual(paths(deck,'edge-right'),['M-30000 3300L-9600 3300M9600 3300L30000 3300'])
const turns=paths(AtlasMapMarkings.returns(plan.corners,tee,palette),'edge-curve')
assert.equal(turns.length,1)
for(const point of ['-9600 3300','9600 3300','3300 9600','-3300 9600'])assert.ok(turns[0].includes(point))
// Match the controls on a catalogue straight. Turning off the centre
// also removes its dashed dividers, but each bank remains independent.
for(const edgeLines of ['none','both','left','right']){
 const styled={...road(19200),centerLine:false,edgeLines}
 const html=paint(styled)
 assert.doesNotMatch(html,/center-line|lane-divider|stroke-dasharray/)
 for(const side of ['left','right'])
  assert.equal(paths(html,'edge-'+side).length,Number(edgeLines==='both'||edgeLines===side))
}
const one=paint({...bend,edgeLines:'left'})
assert.doesNotMatch(one,/edge-right/)
assert.deepEqual(paths(one,'edge-left'),paths(paint(bend),'edge-left'))
assert.equal(paths(paint({...bend,edgeLines:'none'}),'center-line').length,2)
assert.equal(paint({...road(4100),edgeLines:'none'}),'')
assert.equal(paths(paint({...road(4100),edgeLines:'right'}),'edge-right').length,1)
function turnParts(roads){
 const joins=AtlasMapJoins.plan(roads)
 return paths(AtlasMapMarkings.returns(joins.corners,roads,palette),'edge-curve')
}
const bare={...tee[1],edgeLines:'none'}
assert.deepEqual(turnParts([{...tee[0],edgeLines:'left'},bare]),[])
assert.deepEqual(turnParts([{...tee[0],edgeLines:'none'},bare]),[])
const reverse={...tee[0],points:tee[0].points.slice().reverse()}
assert.deepEqual(turnParts([{...reverse,edgeLines:'right'},bare]),[])
for(const bank of [{...tee[0],edgeLines:'right'},{...reverse,edgeLines:'left'}]){
 const [half]=turnParts([bank,bare])
 assert.ok(half.includes('-9600 3300')&&half.includes('9600 3300'))
 assert.ok(!half.includes('3300 9600'))
}
const colors=AtlasMapMarkings.returns(plan.corners,tee,i=>i?{...palette,stripe:'#456789'}:palette)
const segments=paths(colors,'edge-curve')
assert.equal(segments.length,2)
assert.match(colors,/stroke="#456789"/)
assert.match(colors,/stroke="#fffdf1"/)
console.log('PASS · imported road stripes, directional banks, curved offsets, cuts and dash budget')
