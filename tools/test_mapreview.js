// node tools/test_mapreview.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
for(const module of ['catalog','maplayout','haebangchon','mapdata','mapreview'])require('../app/'+module)
const scan=AtlasMapReview.scan,rect={x:10,y:10,w:100,h:100}
const road=(points,tags={highway:'residential'})=>({points,tags})
const poi=(x,y,tags)=>({point:[x,y],tags})
const lonLat=(x,y)=>[127+x/100000,37-y/100000]
const empty={buildings:[],roads:[],features:[],lonLat}
const data={...empty,roads:[
 road([[0,60],[120,60]]), // Both ends beyond the crop.
 road([[25,25],[26,35],[27,40]],{highway:'steps',incline:'up',handrail:'yes'}),
 road([[30,31],[60,31]],{highway:'residential',tunnel:'yes'}),
 road([[0,90],[0,20]],{highway:'steps'})
],features:[
 poi(65,35,{amenity:'parking'}),poi(11,11,{amenity:'bench'}),
 poi(100,70,{highway:'bus_stop',public_transport:'platform',bus:'yes'}),
 poi(90,35,{shop:'convenience',amenity:'cafe'}),
 poi(90,55,{shop:'no'}),poi(110,60,{natural:'tree'}),
 poi(50,111,{amenity:'parking'}),poi(40,40,{amenity:'__proto__',highway:'constructor',name:'<img>'})
]}
const before=JSON.stringify(data),review=scan(data,rect,ATLAS)
assert.deepEqual(scan(data,rect),review)
assert.equal(JSON.stringify(data),before)
assert.deepEqual(review.gaps.map(g=>g.label).sort(),['야외 계단','보행 난간','주차장'].sort())
assert.deepEqual(review.matches.map(m=>m.code).sort(),[
 'street_furniture.bench','transit.bus_stop.assembly','building.storefront','landscape.tree'
].sort())
assert([...review.gaps,...review.matches].every(m=>m.basis==='tag'&&m.count===1))
assert(!JSON.stringify(review).includes('<img>'))
// Approved candidates must be available in the active catalogue.
const items={...ATLAS.items}
delete items['landscape.tree']
const changed=scan(data,rect,{...ATLAS,items})
assert(changed.gaps.some(g=>g.code==='landscape.tree'&&g.label==='가로수'))
assert(!changed.matches.some(g=>g.code==='landscape.tree'))

// Query from the road towards the target, in compass degrees, lat before lon.
const check=review.locations.find(l=>l.label==='주차장')
assert.deepEqual([check.x,check.y,check.heading],[65,60,0])
const link=new URL(check.url)
assert.equal(link.origin+link.pathname,'https://www.google.com/maps/@')
assert.deepEqual(Object.fromEntries(link.searchParams),
 {api:'1',map_action:'pano',viewpoint:'36.999400,127.000650',heading:'0'})
assert(check.url.includes('%2C'))
for(const location of review.locations)assert.equal(location.y,60)
for(const [x,y,heading] of [[30,45,270],[90,45,90]]){
 const test=scan({...empty,roads:[road([[60,0],[60,120]])],features:[poi(x,y,{barrier:'wall'})]},rect)
 assert.deepEqual([test.locations[0].heading,test.locations[0].x,test.locations[0].y],[heading,60,45])
}
for(const invalid of [null,()=>null,()=>[0,100],()=>[190,0],()=>[0,NaN]])
 assert.deepEqual(scan({...data,lonLat:invalid},rect).locations,[])
assert.deepEqual(scan({...data,roads:[]},rect).locations,[])
assert.deepEqual(scan(empty,rect),{matches:[],gaps:[],locations:[]})
const long=scan({...empty,roads:[road([[-100,40],[710,40]])]}, {...rect,w:600})
assert.equal(long.locations.length,12)
assert(long.locations.every(l=>l.heading===90&&l.x>=10&&l.x<=610))

// Rotated, partially cropped rectangles are not irregular. Unknown uses
// (building=yes) must not be counted as observed apartment buildings.
const shapes=scan({...empty,buildings:[
 road([[5,45],[15,35],[25,45],[15,55],[5,45]],{building:'yes'}),
 road([[45,30],[65,30],[45,50],[45,30]],{building:'house'}),
 road([[15,25],[19,25],[19,29],[15,29],[15,25]],{building:'yes'}),
 road([[150,25],[154,25],[154,29],[150,29],[150,25]],{building:'church'})
]},rect)
assert.equal(shapes.gaps.length,2)
assert(shapes.gaps.every(g=>g.count===1&&g.basis==='shape'))
assert.deepEqual(shapes.matches.map(m=>m.code),['building.house'])

const sample=AtlasMapData.sample(),whole={x:0,y:0,w:sample.w,h:sample.h}
const {matches,gaps,locations}=scan(sample,whole)
const original=scan(sample,whole,ATLAS,{free:true})
assert.deepEqual(original.matches,matches)
assert(gaps.some(g=>g.basis==='shape'))
assert.deepEqual(original.gaps,gaps.filter(g=>g.basis==='tag'))
const focus={x:160,y:100,w:145,h:130}
const labels=scan(sample,focus).gaps.filter(g=>g.basis==='shape').map(g=>g.label)
assert(scan(sample,focus).locations.some(p=>labels.includes(p.label)))
assert(!scan(sample,focus,undefined,{free:true}).locations.some(p=>labels.includes(p.label)))
assert.equal(gaps.find(g=>g.label==='야외 계단').count,4)
assert(gaps.some(g=>g.label==='경사진 길'))
assert(matches.some(m=>m.code==='building.storefront'))
assert(locations.some(l=>l.label==='시장'))
assert(locations.length>1&&locations.length<=12)
for(const [index,p] of locations.entries()){
 assert(p.x>=0&&p.x<=sample.w&&p.y>=0&&p.y<=sample.h)
 assert.deepEqual(sample.lonLat(p.x,p.y),[p.lon,p.lat])
 assert(p.heading>=0&&p.heading<360)
 for(const q of locations.slice(index+1))assert(Math.hypot(p.x-q.x,p.y-q.y)>=10)
}
console.log('Map crop asset checks and Street View query generation passed')
