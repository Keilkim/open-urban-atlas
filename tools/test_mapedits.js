// node tools/test_mapedits.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','inks','striping','contacts','roadjoins','ground','slabs','junction','maplayout','mapshapes','mapclearance','mapjoins',
 'mapmarkings','mapedits','mapzebra','mapfittings','haebangchon','mapdata'])require('../app/'+file)
const {modify,frame}=AtlasMapEdits,{read,maxPoints,maxShapes}=AtlasMapShapes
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
const near=(a,b,epsilon=1e-8)=>assert.ok(Math.abs(a-b)<=epsilon,a+' != '+b)
const load=items=>read(JSON.parse(JSON.stringify(items)))
const ink={fill:'#24568b',outerWidth:32,innerStroke:'#111111'}
// Resize a skewed L about its oriented centre. Width starts out longer
// than depth, then becomes shorter. The recess and local axes survive.
{
 const corners=[[-5000,-3000],[5000,-3000],[5000,-1000],[-1000,-1000],[-1000,3000],[-5000,3000]]
 const world=([x,y])=>[7000+.8*x-.6*y,-11000+.6*x+.8*y]
 const lot=freeze({...building(corners.map(world)),assetId:'house_1',ink})
 const f=frame(lot)
 near(f.x,7000);near(f.y,-11000);near(f.angle,Math.atan2(3,4)*180/Math.PI)
 assert.deepEqual([f.widthMm,f.depthMm,f.lengthMm],[10000,6000,0])
 assert.deepEqual(frame(load([lot])[0]),f)
 near(frame({...lot,points:[...lot.points].reverse()}).angle,f.angle)
 const [wide]=modify([lot],0,{type:'resize',widthMm:5000})
 assert.deepEqual(wide.points,corners.map(([x,y])=>world([x/2,y])))
 const [deep]=modify([wide],0,{type:'resize',depthMm:12000,floors:8})
 assert.deepEqual(deep.points,corners.map(([x,y])=>world([x/2,y*2])))
 assert.deepEqual([frame(deep).widthMm,frame(deep).depthMm,deep.floors],[5000,12000,8])
 assert.equal(deep.axisDeg,f.angle)
 assert.equal(deep.assetId,'house_1')
 const [turned]=modify(load([deep]),0,{type:'rotate',degrees:-98.75})
 const g=frame(turned)
 near(g.angle,f.angle-98.75+360)
 near(g.x,f.x,1);near(g.y,f.y,1)
 near(g.widthMm,5000,1);near(g.depthMm,12000,1)
 assert.deepEqual(frame(load([turned])[0]),g)
 const [restored]=modify([turned],0,{type:'resize',widthMm:10000,depthMm:6000})
 near(frame(restored).angle,g.angle)
 near(frame(restored).widthMm,10000,1);near(frame(restored).depthMm,6000,1)
 const [original,copy]=modify([turned],0,{type:'duplicate',dx:4000,dy:-70})
 assert.equal(original,turned)
 assert.deepEqual(copy.points,turned.points.map(([x,y])=>[x+4000,y-70]))
 assert.equal(copy.axisDeg,g.angle)
 assert.deepEqual(copy.ink,ink)
 assert.notEqual(copy.ink,turned.ink)
 assert.equal(copy.assetId,undefined)
 const [mixed]=modify([copy],0,{type:'set',style:'officetel',ink:null})
 assert.equal(mixed.style,'officetel')
 assert.equal(mixed.ink,undefined)
}

// The path has a 10 m length but a shorter end-to-end chord. Its two
// connected streets must follow the length edit, never a width edit.
{
 const path=freeze(read([
  {...road([[-3000,-4000],[0,0],[0,5000]]),assetId:'street-6'},
  road([[-3000,-4000],[-9000,-4000]]),road([[0,5000],[0,10000]])
 ]))
 const f=frame(path[0])
 assert.deepEqual([f.x,f.y,f.lengthMm,f.widthMm,f.depthMm],[0,0,10000,4000,0])
 near(f.angle,Math.atan2(9,3)*180/Math.PI)
 assert.equal(frame(source[4]).angle,Math.atan2(1,3)*180/Math.PI)
 const wide=modify(path,0,{type:'resize',widthMm:7200})
 assert.deepEqual(wide[0].points,path[0].points)
 assert.equal(wide[1],path[1]);assert.equal(wide[2],path[2])
 const longer=modify(path,0,{type:'resize',lengthMm:15000,widthMm:8400})
 assert.deepEqual(longer[0].points,[[-4500,-6000],[0,0],[0,7500]])
 assert.equal(frame(longer[0]).lengthMm,15000)
 assert.equal(longer[0].widthMm,8400)
 assert.deepEqual(longer[1].points,[[-4500,-6000],[-9000,-4000]])
 assert.deepEqual(longer[2].points,[[0,7500],[0,10000]])
 assert.throws(()=>modify(path,0,{type:'resize',lengthMm:20000}),fail) // collapses the last road
 const rotated=modify(longer,0,{type:'rotate',degrees:90})
 near(frame(rotated[0]).angle,f.angle+90)
 assert.deepEqual(rotated[1].points[0],rotated[0].points[0])
 assert.deepEqual(rotated[2].points[0],rotated[0].points.at(-1))
 const marked=modify(rotated,0,{type:'set',ink,roadClass:'minor',centerLine:false,edgeLines:'right'})
 const duplicated=modify(marked,0,{type:'duplicate',dx:-123,dy:345})
 assert.deepEqual(duplicated.slice(0,-1),marked)
 assert.equal(duplicated[0].assetId,'street-6')
 assert.deepEqual(duplicated.at(-1),{kind:'road',widthMm:8400,roadClass:'minor',ink,
  centerLine:false,edgeLines:'right',points:marked[0].points.map(([x,y])=>[x-123,y+345])})
 assert.deepEqual(load(duplicated),duplicated)
 assert.equal(modify(marked,0,{type:'set',centerLine:true})[0].centerLine,undefined)
}

assert.throws(()=>modify(triangle,6,{type:'remove',vertex:1}),fail)
assert.deepEqual(edit(6,{type:'delete'}),source.filter((_,i)=>i!==6))
assert.deepEqual(modify([source[0]],0,{type:'delete'}),[])
for(const [i,action] of [
 [0,{type:'vertex',vertex:1,dx:0,dy:8000}], // would collapse another road
 [6,{type:'vertex',vertex:0,dx:12000,dy:3000}], // self-intersection
 [0,{type:'insert',edge:2}],[6,{type:'insert',edge:4}],[1,{type:'remove',vertex:1}],
 [0,{type:'vertex',vertex:-1,dx:0,dy:1}],[0,{type:'move',dx:1e9,dy:1}],
 [0,{type:'move',dx:NaN,dy:1}],[0,{type:'rotate',degrees:Infinity}],
 [0,{type:'resize'}],[0,{type:'resize',widthMm:1199}],[0,{type:'resize',depthMm:7000}],
 [0,{type:'resize',lengthMm:0}],[0,{type:'resize',lengthMm:Infinity}],[0,{type:'resize',floors:3}],
 [6,{type:'resize',lengthMm:3000}],[6,{type:'resize',widthMm:1}],[6,{type:'resize',depthMm:-1000}],
 [6,{type:'resize',widthMm:3000.5}],[6,{type:'resize',floors:25}],[6,{type:'resize',widthMm:5e7}],
 [6,{type:'duplicate',dx:NaN,dy:0}],[0,{type:'duplicate',dx:1e9,dy:0}],
 [0,{type:'set',edgeLines:'side'}],[0,{type:'set',centerLine:0}],[6,{type:'set',edgeLines:'both'}],
 [6,{type:'set',floors:0}],[6,{type:'set',style:'__proto__'}],[6,{type:'set',widthMm:7200}],
 [0,{type:'set',widthMm:20000}],[0,{type:'set',floors:1}],[0,{type:'set'}],
 [-1,{type:'delete'}],[0,{}],[0,null]
])assert.throws(()=>edit(i,action),fail)
// An insertion can violate the global budget even when the road itself fits.
const full=Array.from({length:maxPoints/100},(_,y)=>road(Array.from({length:100},(_,x)=>[x*1000,y*5000])))
assert.throws(()=>modify(full,0,{type:'insert',edge:0}),fail)
assert.throws(()=>modify(full,0,{type:'duplicate',dx:300,dy:400}),fail)
assert.throws(()=>modify(Array(maxShapes).fill(source[0]),0,{type:'duplicate',dx:300,dy:400}),fail)
assert.equal(JSON.stringify(source),original)

// Moving each original sloped street and moving it back must preserve every
// recorded angle and all building outlines across the full sample.
const map=AtlasMapData.sample(),{shapes}=AtlasMapShapes.convert(map,{x:0,y:0,w:map.w,h:map.h})
assert.deepEqual(load(shapes).map(frame),shapes.map(frame))
for(const [i,shape] of shapes.entries()){
 const {widthMm,depthMm,lengthMm}=frame(shape)
 const same=modify(shapes,i,shape.kind==='road'?{type:'resize',lengthMm,widthMm}:{type:'resize',widthMm,depthMm})
 assert.deepEqual(same[i],shape)
}
let joined=false
for(const [i,shape] of shapes.entries())if(shape.kind==='road'){
 const moved=modify(shapes,i,{type:'move',dx:121,dy:-233})
 if(moved.some((s,j)=>j!==i&&s!==shapes[j]))joined=true
 assert.deepEqual(modify(moved,i,{type:'move',dx:-121,dy:233}),shapes)
}
assert(joined)

// A street drawn by hand gives the streets it meets a point on their own line.
// Everything stationed along them stays where it is.
{
 const at=(row,t)=>{
  const {lengthMm}=frame(row)
  return Math.round(t*lengthMm)
 }
 const streets=freeze(read([
  {...road([[0,0],[20000,0],[40000,0]]),assetId:'main',crossings:[{at:.75,widthMm:3000}],
   walks:{right:{walkWidthMm:3000,walkHeightMm:150,gaps:[[.25,.5]]}}},
  {...road([[60000,20000],[60000,10000]]),assetId:'side',crossings:[{at:.5,widthMm:3000}]},
  building([[0,20000],[8000,20000],[8000,26000],[0,26000]])
 ]))
 const drawn=road([[10000,0],[30000,0],[60000,-5000]])
 const next=modify(streets,null,{type:'add',roads:[drawn],
  joints:[{road:0,edge:1,point:[30000,0]},{road:0,edge:0,point:[10000,0]}],grown:[{road:1,start:false,point:[60000,-5000]}]})
 assert.equal(next.length,4)
 assert.deepEqual(next[0].points,[[0,0],[10000,0],[20000,0],[30000,0],[40000,0]])
 assert.deepEqual([next[0].crossings,next[0].walks],[streets[0].crossings,streets[0].walks])
 assert.deepEqual(next[1].points,[[60000,20000],[60000,10000],[60000,-5000]])
 assert.equal(at(next[1],next[1].crossings[0].at),5000)
 assert.equal(next[2],streets[2])
 assert.deepEqual(next[3].points,drawn.points)
 assert.deepEqual([next[0].assetId,next[1].assetId,next[3].assetId],['main','side',undefined])
 assert.throws(()=>modify(streets,null,{type:'add',roads:[]}),fail)
 assert.throws(()=>modify(Array(maxShapes).fill(streets[0]),null,{type:'add',roads:[drawn]}),fail)

 // One end is pulled in past a bend, or out. What stands beside the street
 // keeps its distance from the other end.
 const inward=modify(streets,0,{type:'end',side:1,keep:1,point:[16000,0]})
 assert.deepEqual(inward[0].points,[[0,0],[16000,0]])
 assert.deepEqual(inward[0].walks.right.gaps.flat().map(t=>at(inward[0],t)),[10000,16000])
 assert.equal(inward[0].crossings[0].at,1)
 const outward=modify(streets,0,{type:'end',side:-1,keep:2,point:[-10000,0]})
 assert.deepEqual(outward[0].points,[[-10000,0],[20000,0],[40000,0]])
 assert.equal(at(outward[0],outward[0].crossings[0].at),40000)
 assert.deepEqual(outward[0].walks.right.gaps.flat().map(t=>at(outward[0],t)),[20000,30000])
 // A gap that lies beyond the new end is no gap any more.
 const short=modify(streets,0,{type:'end',side:1,keep:1,point:[9000,0]})
 assert.equal(short[0].walks.right.gaps,undefined)
 const joined=modify(streets,1,{type:'end',side:1,keep:1,point:[40000,0],joints:[]})
 assert.deepEqual(joined[1].points,[[60000,20000],[40000,0]])
 for(const action of [{side:0,keep:1,point:[0,0]},{side:1,keep:0,point:[0,0]},{side:1,keep:9,point:[0,0]},{side:1,keep:1,point:[NaN,0]}])
  assert.throws(()=>modify(streets,0,{type:'end',...action}),fail)
 assert.throws(()=>modify(streets,2,{type:'end',side:1,keep:1,point:[0,0]}),fail)

 // A corner put on another street gives that street the same point.
 const onto=modify(streets,1,{type:'vertex',vertex:1,dx:-30000,dy:-10000,joints:[{road:0,edge:1,point:[30000,0]}]})
 assert.deepEqual(onto[1].points.at(-1),[30000,0])
 assert.deepEqual(onto[0].points[2],[30000,0])
}
console.log('Free-angle outline edits, joined ends and shared road vertices passed')
