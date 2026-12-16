// node tools/test_mapedits.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
for(const file of ['maplayout','mapshapes','mapedits','haebangchon','mapdata'])require('../app/'+file)
const {modify}=AtlasMapEdits,{read,maxPoints}=AtlasMapShapes
const road=points=>({kind:'road',widthMm:4000,points})
const building=points=>({kind:'building',style:'villa',floors:3,points})
function freeze(value){
 if(value&&typeof value==='object'){
  for(const item of Object.values(value))freeze(item)
  Object.freeze(value)
 }
 return value
}
const source=freeze(read([
 road([[-8000,0],[0,0],[8000,0]]),
 road([[0,0],[0,8000]]),
 road([[-8000,-7000],[0,0],[8000,-7000]]),
 road([[0,-5000],[0,0]]),
 road([[0,0],[3000,1000],[4000,2500],[0,0]]),
 road([[8000,0],[10000,5000]]),
 building([[0,0],[8000,0],[8000,6000],[0,6000]]),
 road([[100000,8000],[100000,14000]])
]))
const original=JSON.stringify(source)
const edit=(index,action)=>modify(source,index,action)

// The edit propagates through starts, ends, internal junctions and road
// loops. Buildings can share map coordinates without joining a road.
const calls=[]
globalThis.AtlasMapShapes={...AtlasMapShapes,read(items){calls.push(items.length);return read(items)}}
const drag=edit(0,{type:'vertex',vertex:1,dx:321,dy:-102})
for(const [i,v] of [[0,1],[1,0],[2,1],[3,1],[4,0],[4,3]])assert.deepEqual(drag[i].points[v],[321,-102])
for(const i of [5,6,7])assert.equal(drag[i],source[i])
assert.deepEqual(read(drag),drag)
const resized=edit(0,{type:'set',widthMm:4620})
assert.equal(resized[0].widthMm,4620)
assert.equal(resized[1],source[1])
assert.deepEqual(calls,[5,1],'only changed shapes should be validated')
globalThis.AtlasMapShapes.read=read

const shifted=edit(0,{type:'move',dx:1200,dy:-370.4})
assert.deepEqual(shifted[0].points,[[-6800,-370],[1200,-370],[9200,-370]])
assert.deepEqual(shifted[5].points,[[9200,-370],[10000,5000]])
assert.equal(shifted[6],source[6])
const reverse=edit(0,{type:'rotate',degrees:180})
assert.deepEqual(reverse[0].points,[[8000,0],[0,0],[-8000,0]])
assert.deepEqual(reverse[5].points[0],[-8000,0])
assert.deepEqual(edit(0,{type:'rotate',degrees:30})[0].points,[[-6928,-4000],[0,0],[6928,4000]])
assert.deepEqual(edit(6,{type:'rotate',degrees:-90})[6].points,[[1000,7000],[1000,-1000],[7000,-1000],[7000,7000]])
const moved=edit(6,{type:'move',dx:100,dy:200})
assert.deepEqual(moved[6].points,[[100,200],[8100,200],[8100,6200],[100,6200]])
assert.equal(moved[0],source[0])
const facade=edit(6,{type:'set',style:'retail',floors:5})
assert.deepEqual(facade[6],{...source[6],style:'retail',floors:5})
assert.equal(edit(6,{type:'set',floors:1})[6].style,'villa')
assert.equal(edit(6,{type:'set',style:'house'})[6].floors,3)

for(const [i,edge,midpoint] of [[1,0,[0,4000]],[6,3,[0,3000]]]){
 const inserted=edit(i,{type:'insert',edge})
 assert.deepEqual(inserted[i].points[edge+1],midpoint)
 assert.deepEqual(modify(inserted,i,{type:'remove',vertex:edge+1}),source)
}
const triangle=edit(6,{type:'remove',vertex:1})
const fail=/[가-힣]/
assert.throws(()=>modify(triangle,6,{type:'remove',vertex:1}),fail)
assert.deepEqual(edit(6,{type:'delete'}),source.filter((_,i)=>i!==6))
assert.deepEqual(modify([source[0]],0,{type:'delete'}),[])
for(const [i,action] of [
 [0,{type:'vertex',vertex:1,dx:0,dy:8000}], // would collapse another road
 [6,{type:'vertex',vertex:0,dx:12000,dy:3000}], // self-intersection
 [0,{type:'insert',edge:2}],[6,{type:'insert',edge:4}],[1,{type:'remove',vertex:1}],
 [0,{type:'vertex',vertex:-1,dx:0,dy:1}],[0,{type:'move',dx:1e9,dy:1}],
 [0,{type:'move',dx:NaN,dy:1}],[0,{type:'rotate',degrees:Infinity}],
 [6,{type:'set',floors:0}],[6,{type:'set',style:'__proto__'}],[6,{type:'set',widthMm:7200}],
 [0,{type:'set',widthMm:20000}],[0,{type:'set',floors:1}],[0,{type:'set'}],
 [-1,{type:'delete'}],[0,{}],[0,null]
])assert.throws(()=>edit(i,action),fail)
// An insertion can violate the global budget even when the road itself fits.
const full=Array.from({length:maxPoints/100},(_,y)=>road(Array.from({length:100},(_,x)=>[x*1000,y*5000])))
assert.throws(()=>modify(full,0,{type:'insert',edge:0}),fail)
assert.equal(JSON.stringify(source),original)

// Moving each original sloped street and moving it back must preserve every
// recorded angle and all building outlines across the full sample.
const map=AtlasMapData.sample(),{shapes}=AtlasMapShapes.convert(map,{x:0,y:0,w:map.w,h:map.h})
let joined=false
for(const [i,shape] of shapes.entries())if(shape.kind==='road'){
 const moved=modify(shapes,i,{type:'move',dx:121,dy:-233})
 if(moved.some((s,j)=>j!==i&&s!==shapes[j]))joined=true
 assert.deepEqual(modify(moved,i,{type:'move',dx:-121,dy:233}),shapes)
}
assert(joined)
console.log('Free-angle outline edits and shared road vertices passed')
