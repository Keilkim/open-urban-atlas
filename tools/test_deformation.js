// Orthogonal fixed ends and repeated bays use the same geometry in every view.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
require('../app/extrude')
require('../app/facility')
require('../app/blueprint')
const E=AtlasExtrude,F=AtlasFacility
const band=axis=>({axis,startMm:1000,endMm:3000,baseMm:4000,repeatDetails:true})
const pane={x:.3,y:.3,w:.4,h:.4,color:'#de4331'}
const door={x:.82,y:.55,w:.14,h:.45,color:'#73582a'}
const box={nameKo:'창이 있는 건물',color:'#777777',profile:[[0,0],[1,0],[1,1],[0,1]],
 widthMm:8000,heightMm:6000,depthMm:2000,stretch:band('x'),crossStretch:band('y'),
 details:[pane,door],faces:{back:{color:'#dddddd',details:[pane]}},lights:[[.125,.125],[.875,.875]]}
const model=F.parse(F.serialize(box))
assert.deepEqual(model,box)
assert.deepEqual(F.library({'drawing.1':box})['drawing.1'],box)
for(const value of [{widthMm:2000},{heightMm:2000},{crossStretch:band('x')},
 {stretch:{...band('x'),repeatDetails:1}},{crossStretch:{...band('y'),unknown:true}},
 {crossStretch:{...band('y'),endMm:4100}}])assert.throws(()=>F.read({...box,...value}))
const {stretch,crossStretch,...legacy}=box
assert.throws(()=>F.read({...legacy,crossStretch}))
assert.deepEqual(F.parse(F.serialize(legacy)),legacy)
assert.deepEqual(E.map(model,box.lights[0]),[500,500])
assert.deepEqual(E.map(model,box.lights[1]),[7500,5500])
assert.deepEqual(E.map(model,[.5,.5]),[4000,3000])
assert.deepEqual(E.repeatLayout(model).map(b=>b.count),[3,2])
assert.equal(E.patches(model).length,7)
assert.equal(E.patches(model,'back').length,6)
const origins=E.patches(model).map(({lo,hi,color})=>{
 const toMm=([x,y])=>[Math.round(x*8000),Math.round(y*6000)]
 const [l,t]=toMm(lo),[r,b]=toMm(hi)
 if(color===pane.color)assert.deepEqual([r-l,b-t],[1600,1600])
 return [l,t]
})
assert.deepEqual(origins,[[1200,1200],[1200,3200],[3200,1200],[3200,3200],[5200,1200],[5200,3200],[7280,3400]])
for(const angle of [45,135,225,315]){
 const html=E.draw(model,angle).html
 assert.equal(html.split(pane.color).length-1,6)
 assert.equal(html.split(door.color).length-1,[45,315].includes(angle)?1:0)
}
const narrow={...model,widthMm:2100,heightMm:2100}
assert.equal(E.patches(narrow).length,2)
assert.deepEqual(E.map(narrow,[.75,.75]),[1100,1100])
// A diagonal crosses both pairs of guides at the exact same two points.
const diagonal={...model,profile:[[0,0],[1,1],[0,1]]}
assert.deepEqual(E.splitEdge(diagonal,0),[[0,0],[1000,1000],[7000,5000],[8000,6000]])
assert.equal(E.mesh(diagonal).triangles.length,4*E.contour(diagonal).length-4)
// Repetition on the back uses its outside view. The asymmetric window
// lies inside the left band when seen from the front.
const rear={...legacy,stretch:{...stretch,startMm:0,endMm:1000},details:[],
 faces:{back:{color:box.color,details:[{...pane,x:.8,w:.15}]}}}
assert.equal(E.patches(rear,'back').length,5)
const dense={...model,widthMm:120000,heightMm:120000,details:Array(48).fill(pane)}
assert.ok(E.patches(dense).length<=384)
AtlasBlueprint(model).text().then(svg=>{
 assert.equal(svg.split(pane.color).length-1,12)
 assert.match(svg,/무늬 3칸/)
 assert.match(svg,/무늬 2줄/)
 assert.doesNotMatch(svg,/NaN|Infinity|undefined/)
 console.log('PASS · dual-axis ends, front and mirrored rear bays, diagonal cuts, export, limits and old files')
})
