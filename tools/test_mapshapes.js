// node tools/test_mapshapes.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
for(const file of ['catalog','inks','maplayout','mapshapes','haebangchon','mapdata'])require('../app/'+file)
const {convert,read,maxPoints}=AtlasMapShapes
const rect={x:10,y:20,w:100,h:100}
const way=(points,tags={})=>({points,tags})
const map=(roads=[],buildings=[],features=[])=>({roads,buildings,features})
const square=(x,y,w,tags)=>way([[x,y],[x+w,y],[x+w,y+w],[x,y+w],[x,y]],tags)

// Keep both the angle and the interior shared vertex, including a branch
// endpoint. A path leaving the crop and re-entering is two distinct strokes.
const paths=map([
 way([[0,40],[60,70],[120,100]],{width:'4.62 m'}),
 way([[60,70],[69,111]],{lanes:'2'}),
 way([[15,35],[0,35],[0,90],[20,90]]),
 way([[40,30],[80,72]],{highway:'steps'}),
 way([[15,110],[85,91]],{tunnel:'yes'})
])
const {shapes,stats,angle}=convert(paths,rect)
assert.equal(angle,0)
assert.deepEqual(stats,{roads:4,buildings:0,skipped:0})
assert.deepEqual(shapes.map(s=>s.widthMm),[4620,6400,4000,4000])
assert.deepEqual(shapes.map(s=>s.points),[
 [[-50000,-25000],[0,0],[50000,25000]],
 [[0,0],[9000,41000]],
 [[-45000,-35000],[-50000,-35000]],
 [[-50000,20000],[-40000,20000]]
])
assert.deepEqual(read(JSON.parse(JSON.stringify(shapes))),shapes)
const long=convert(map([way(Array.from({length:400},(_,i)=>[11+i*.2,30]))]),rect)
assert.deepEqual(long.shapes.map(s=>s.points.length),[256,145])
assert.deepEqual(long.shapes[0].points.at(-1),long.shapes[1].points[0])

// Match stores inside a concavity precisely. Keep small homes, tagged
// floors, and the clipped outline of a building straddling the boundary.
const concave=[[20,30],[32,34],[29,43],[23,41],[24,38],[18,36],[20,30]]
const tiny=square(51,50,1)
const source=map([],[
 way(concave,{building:'yes'}),square(40,40,3,{building:'yes'}),
 square(70,70,18,{building:'apartments','building:levels':'9'}),
 square(100,30,15,{building:'office'}),tiny,square(130,50,20)
],[
 {point:[26,36],tags:{amenity:'cafe'}},
 {point:[42,44],tags:{shop:'yes'}}
])
const original=JSON.stringify(source)
const layout=convert(source,rect)
assert.deepEqual(layout.stats,{roads:0,buildings:4,skipped:1})
assert.deepEqual(layout.skippedBuildings,[tiny])
assert.deepEqual(layout.shapes.map(s=>[s.style,s.floors]),[
 ['retail',2],['house',2],['apartment',9],['office',7]
])
assert.deepEqual(layout.shapes[0].points,concave.slice(0,-1).map(([x,y])=>[(x-60)*1000,(y-70)*1000]))
assert.deepEqual(layout.shapes[3].points,[[40000,-40000],[50000,-40000],[50000,-25000],[40000,-25000]])
assert.equal(JSON.stringify(source),original)
assert.deepEqual(read(layout.shapes),layout.shapes)
const [mixed]=convert(map([],[square(35,42,9,{building:'officetel'})]),rect).shapes
assert.equal(mixed.style,'officetel')
assert.equal(mixed.floors,10)
source.features[0].point=[21,39] // in the bounding box, outside the walls
assert.notEqual(convert(source,rect).shapes[0].style,'retail')

// A building 1.4 m away narrows the inferred alley, not a measured road.
const narrow=map([way([[12,60],[80,60]])],[square(25,61.4,5)])
assert.equal(convert(narrow,rect).shapes[0].widthMm,2800)
narrow.roads[0].tags.width='4.123'
assert.equal(convert(narrow,rect).shapes[0].widthMm,4123)

// No caller-owned arrays, original map tags, style fragments or markup
// survive decoding. Closed streets can form loops, buildings are open rings.
const road={kind:'road',widthMm:3000,points:[[0,0],[6000,0],[0,3000],[0,0]]}
const home={kind:'building',style:'house',floors:2,points:[[0,0],[6000,0],[6000,4000],[0,4000]]}
const copy=read([{...road,tags:{},floors:5},{...home,html:'<script>',widthMm:900}])
assert.deepEqual(copy,[road,home])
copy[0].points[0][0]=9
assert.equal(road.points[0][0],0)
assert.deepEqual(read([]),[])
const fail=/[가-힣]/
// Per-shape paint passes through the same colour and line decoder as
// catalogue instances. Only the recognised local settings survive.
const ink={innerStroke:'#aaee77',outerStroke:'#112233',fill:'#123abc',innerWidth:0,outerWidth:100}
const saved=[
 {...road,assetId:'road_2-W',sourceAngleDeg:0,roadClass:'major',centerLine:false,edgeLines:'left',ink},
 {...home,assetId:'a'.repeat(80),sourceAngleDeg:12.321,axisDeg:341.123456789,style:'officetel',ink}
]
const restored=read(JSON.parse(JSON.stringify(saved)))
assert.deepEqual(restored,saved)
assert.deepEqual(read([{...home,ink:{...ink,html:'<svg>',mode:'mono'}}]),[{...home,ink}])
assert.notEqual(read(saved)[0].ink,ink)
assert.deepEqual(read([{...road,centerLine:true}]),[road])
for(const edgeLines of ['both','none','left','right']){
 const item={...road,edgeLines}
 assert.deepEqual(read([item]),[item])
}
for(const field of [
 {centerLine:1},{centerLine:'false'},{edgeLines:'inside'},{edgeLines:null},
 {ink:[]},{ink:null},{ink:{innerWidth:-1}},{ink:{fill:'url(#red)'}},
 {assetId:''},{assetId:123},{assetId:'a'.repeat(81)},{assetId:'a/b'},{assetId:'<x>'}
])assert.throws(()=>read([{...road,...field}]),fail)
for(const axisDeg of [-1,360,Infinity,NaN,'45',null]){
 assert.throws(()=>read([{...home,axisDeg}]),fail)
 assert.throws(()=>read([{...road,sourceAngleDeg:axisDeg}]),fail)
}
for(const bad of [undefined,null,{},[null],[[]],new Array(1),[{...road,kind:'__proto__'}],
 [{...home,style:'constructor'}],[{...home,style:'<svg>'}],[{...home,floors:24.5}],
 [{...road,widthMm:'4000'}],[{...road,widthMm:1199}],[{...road,widthMm:19201}],
 [{...road,points:[[0,0],[0,0]]}],[{...road,points:[[NaN,0],[1,1]]}],
 [{...road,points:[[0,0],[1,2,3]]}],[{...road,points:[[0,0],[0.1,2]]}],
 [{...road,points:[[0,0],[0,10000001]]}],[{...road,points:new Array(257)}],
 Array(1201).fill(road),Array(61).fill({...road,points:Array.from({length:200},(_,i)=>[i,i])})])
 assert.throws(()=>read(bad),fail)
assert.equal(maxPoints,12000)
for(const points of [
 [...home.points,home.points[0]],
 [[0,0],[6000,0],[3000,0],[3000,5000],[0,5000]], // adjacent reversal
 [[0,0],[8000,4000],[4000,4000],[8000,0],[0,5000]], // self intersection
 [[0,0],[8000,0],[8000,4000],[4000,0],[0,4000]], // nonadjacent touch
 [[0,0],[1000,0],[0,1000]]
])assert.throws(()=>read([{...home,points}]),fail)

const sample=AtlasMapData.sample(),full={x:0,y:0,w:sample.w,h:sample.h}
const {overlaps}=AtlasMapShapes
const lane=(a,b)=>({kind:'road',widthMm:2000,points:[a,b]})
assert.deepEqual(overlaps([home,lane([-2000,990],[10000,990])]),[{index:0,road:1}])
assert.deepEqual(overlaps([home,lane([-2000,-1000],[10000,-1000])]),[])
assert.deepEqual(overlaps([home,lane([3000,1800],[5000,1800])]),[{index:0,road:1}])
assert.deepEqual(overlaps([home,lane([-1000,-1000],[-800,-800])]),[])
assert.deepEqual(overlaps([home,lane([-1000,-1000],[-700,-700])]),[{index:0,road:1}])
const market=convert(sample,{x:160,y:100,w:145,h:130})
assert.equal(overlaps(market.shapes).length,2)
assert.deepEqual(market.stats,{buildings:107,roads:12,skipped:0})
const block=convert(sample,full)
assert.equal(block.stats.buildings,600) // 20 other centres lie beyond the crop
assert.ok(block.stats.roads>60&&block.stats.roads<100)
assert.ok(block.shapes.some(s=>s.style==='retail'))
assert.deepEqual(read(JSON.parse(JSON.stringify(block.shapes))),block.shapes)
console.log('PASS · map angles, clipped rings and shared vertices, store locations, inferred widths, saved shapes',block.stats)
