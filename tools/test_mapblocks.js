// node tools/test_mapblocks.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
for(const file of ['maplayout','mapshapes','mapedits','mapblocks','haebangchon','mapdata'])require('../app/'+file)
const {face,faces,atCrop,banks}=AtlasMapBlocks
const road=(...points)=>({kind:'road',points,widthMm:4000})
const box=(a,b,u,v)=>[[a,b],[u,b],[u,v],[a,v]]
const loop=ring=>road(...ring,ring[0])
const sign=p=>Math.sign(p.reduce((n,[x,y],i)=>n+x*p.at(i-1)[1]-y*p.at(i-1)[0],0))*-1
const reverse=shapes=>shapes.slice().reverse().map(s=>({...s,points:s.points.slice().reverse()}))
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b)
const rectangle=box(0,0,48000,24000),outline=loop(rectangle)
const pos=[3000,7000],area=48000*24000
assert.equal(face([],pos),null)
assert.equal(face([road(...rectangle)],pos),null)
assert.equal(face([road(...rectangle,[0,1])],pos),null)
assert.equal(face([outline],[0,15000]),null)
assert.equal(face([outline],[NaN,500]),null)
assert.deepEqual(face([outline],pos),{points:rectangle,holes:[],angleDeg:0,areaMm2:area})
assert.deepEqual(face([outline],pos),face(reverse([outline]),pos))
const collection=[outline,road([2000,0],[40000,0]),road([36000,0],[30000,0]),road([6000,0],[6000,19000])]
assert.equal(faces(collection).length,1)
assert.equal(face(collection,[6000,4000]),null)
assert.deepEqual(face(collection,pos),face([outline],pos))
assert.equal(face(collection,pos),face(collection,[6500,15000]))

// A real T, a virtual crossing and a coincident partial edge all split
// the same flat rectangle, without changing the source road graph.
const east=road([0,0],[18000,0],[30000,0],[48000,0])
const split=[east,road([48000,0],[48000,24000]),road([0,24000],[48000,24000]),
 road([0,24000],[0,0]),road([18000,0],[18000,24000]),
 road([-1000,16000],[52000,16000]),road([9000,16000],[35000,16000])]
const before=structuredClone(split)
assert.equal(faces(split).length,4)
assert.equal(faces(split).reduce((a,b)=>a+b.areaMm2,0),area)
assert.deepEqual(face(split,pos).points,box(0,0,18000,16000))
assert.deepEqual(face(split,[40000,20000]).points,box(18000,16000,48000,24000))
assert.deepEqual(faces(split),faces(reverse(split)))
assert.deepEqual(split,before)
assert.equal(face(split,[18000,16000]),null)
assert.equal(face(split,[-1,2000]),null)
const after=AtlasMapEdits.modify(split,5,{type:'move',dx:0,dy:1000})
assert.equal(face(after,pos).areaMm2,18000*17000)
assert.equal(face(split,pos).areaMm2,18000*16000)

// Preserve a recess, and use a sustained oblique frontage even if it
// was surveyed as a sequence of short, collinear pieces.
const lShape=loop([[0,0],[40000,0],[40000,10000],[15000,10000],[15000,30000],[0,30000]])
assert.equal(face([lShape],[30000,15000]),null)
assert.equal(face([lShape],[10000,28000]).points.length,6)
const tilted=loop([[0,0],[3000,4000],[12000,16000],[15000,20000],[3000,29000],[-12000,9000]])
const oblique=face([tilted],[1000,12000])
near(oblique.angleDeg,Math.atan2(4,3)*180/Math.PI)
assert.deepEqual(oblique,face(reverse([tilted]),[1000,12000]))
assert.equal(oblique.points.length,4)
const bow=loop([[0,0],[40000,40000],[40000,0],[0,40000]])
assert.equal(faces([bow]).length,2)
assert.equal(face([bow],[20000,20000]),null)
assert.equal(face([bow],[4000,20000]).areaMm2,40000*20000/2)

// Enclosed service loops must leave a hole in their surroundings,
// even when there is a bridge or an internal street cutting them in two.
const island=loop(box(12000,6000,33000,17000))
for(const extra of [[],[road([0,0],[12000,6000])],[road([17000,6000],[17000,17000])]]){
 const shapes=[outline,island,...extra]
 const block=face(shapes,pos)
 assert.equal(block.holes.length,1)
 assert.equal(sign(block.points),1)
 assert.equal(sign(block.holes[0]),-1)
 assert.equal(block.areaMm2,area-21000*11000)
 assert.notEqual(block,face(shapes,[15000,9000]))
 assert.equal(faces(shapes).reduce((a,b)=>a+b.areaMm2,0),area)
}
// The temporary drag bounds an open crop. A long artificial border
// does not get to replace the slanted shorter survey frontage.
const slope=[road([-8000,9000],[64000,18000])]
const a=face(slope,pos,rectangle),b=face(slope,[15000,21000],rectangle)
near(a.angleDeg,Math.atan2(1,8)*180/Math.PI)
near(a.areaMm2+b.areaMm2,area)
assert.deepEqual(a,face(slope,pos,rectangle.slice().reverse()))
assert.equal(face(slope,[-1000,7000],rectangle),null)
assert.equal(face(slope,[0,4000],rectangle),null)
assert.equal(face(slope,pos),null)
assert.deepEqual(face([],pos,rectangle),face([outline],pos))
assert.equal(face([outline],pos,[]),null)
// Implicit crop boundaries must not turn an empty map or a cul-de-sac
// into a single giant lot. Actual roads along a crop edge still count.
const rect=[0,0,48000,24000]
assert.equal(atCrop([],pos,rect),null)
assert.equal(atCrop([road([0,2000],[18000,21000])],pos,rect),null)
assert.deepEqual(atCrop([outline],pos,rect),face([outline],pos))
assert.deepEqual(atCrop(slope,pos,rect),a)
assert.equal(atCrop(slope,pos,rect),atCrop(slope,pos,rect.slice()))
assert.equal(atCrop(slope,[0,1000],rect),null)
assert.equal(atCrop(slope,[null,3000],rect),null)
assert.equal(atCrop(slope,pos,[0,0,0,0]),null)
assert.notDeepEqual(atCrop(slope,pos,[0,0,18000,24000]),a)
assert.equal(atCrop(slope,pos,[60000,0,80000,24000]),null)
// Inward walks follow the source way's order, not the winding of the
// selected site. A way continuing past the selected face must be excluded.
const site=face([outline,island],pos)
const streets=[outline,island,road([27000,0],[4000,0]),road([0,23000],[0,0],[39000,0]),
 road([-1000,0],[3000,0]),road([0,0],[20000,0],[20000,30000]),road([0,0],[5000,0],[0,0]),
 road([1000,1],[18000,1]),road([1000,1000],[10000,5000]),road([12000,6000],[12000,16000])]
const matches=[{index:0,key:'right'},{index:1,key:'left'},{index:2,key:'left'},
 {index:3,key:'right'},{index:9,key:'right'}]
assert.deepEqual(banks(streets,site),matches)
assert.deepEqual(banks(streets,{points:site.points.slice().reverse(),holes:[site.holes[0].slice().reverse()]}),matches)
assert.deepEqual(banks(streets,{...site,points:[[0,0],[24000,0],...site.points.slice(1)]}),matches)
assert.deepEqual(banks([tilted],oblique),[{index:0,key:'right'}])
assert.deepEqual(banks(reverse([tilted]),oblique),[{index:0,key:'left'}])
assert.deepEqual(banks(slope,a),[])
assert.deepEqual(banks([road([0,10000],[48000,16000])],a),[{index:0,key:'left'}])
// A pathological all-pairs crossing file aborts safely without an
// approximate answer that would silently cover some streets.
const dense=[]
for(let i=0;i<130;i++){
 dense.push(road([i*1000,-5000],[i*1000,155000]))
 dense.push(road([-5000,i*1000],[155000,i*1000]))
}
assert.deepEqual(faces(dense),[])
const data=AtlasMapData.sample()
const district=AtlasMapShapes.convert(data,{x:0,y:0,w:data.w,h:data.h}).shapes
const blocks=faces(district)
assert.ok(blocks.length>=40)
for(const f of blocks){
 assert.equal(sign(f.points),1)
 assert.ok(f.angleDeg>=0&&f.angleDeg<180&&f.areaMm2>0)
}
const crop=AtlasMapShapes.convert(data,{x:160,y:100,w:145,h:130}).shapes
assert.equal(face(crop,[0,0]),null)
const bounded=face(crop,[0,0],box(-45000,-35000,45000,35000))
assert.ok(bounded.points.length>4&&bounded.angleDeg!==0)
assert.ok(atCrop(crop,[0,0],[-72500,-65000,72500,65000]))
for(const f of blocks){
 for(const {index,key} of banks(district,f)){
  assert.equal(district[index].kind,'road')
  assert.ok(['left','right'].includes(key))
 }
}
console.log('PASS · closed and cropped blocks, recesses, holes, overlaps, edit refresh and',blocks.length,'real survey faces')
