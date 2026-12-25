// node tools/test_landmarks.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','avenue','buildings','lots'])require('../app/'+name)
require('../app/contacts')
require('../app/roadjoins')
const {isBuilding,check}=require('../app/constraints')
for(const name of ['ground','mounts','suncast'])require('../app/'+name)
const {pen}=require('../art/pen')
const art=require('../art/landmark'),design=require('../art/landmark.json')
const codes=Object.keys(art)
assert.equal(codes.length,9)
assert.deepEqual(codes,Object.keys(design))
assert.deepEqual(Object.keys(ATLAS.items).filter(c=>c.startsWith('landmark.')),codes)

// The drawing must fill the footprint and height that placement, collisions
// and shadows rely on. Record every vertex before it is projected.
function vertices(code,view){
 const p=pen(view),points=[]
 for(const key of ['poly','line']){
  const original=p[key]
  p[key]=(list,...rest)=>{points.push(...list);return original(list,...rest)}
 }
 art[code](p)
 return {points,...p.finish()}
}
const ground=new Map()
for(const code of codes){
 const [w,d,h]=ATLAS.items[code].design.dimensions
 assert.deepEqual([w,d,h],design[code][0])
 const all=[45,135,225,315].flatMap(view=>vertices(code,view).points)
 ground.set(code,all.filter(q=>q[2]===0))
 const span=k=>all.reduce(([a,b],q)=>[Math.min(a,q[k]),Math.max(b,q[k])],[Infinity,-Infinity])
 const [x0,x1]=span(0),[y0,y1]=span(1),[z0,z1]=span(2)
 assert(x0>=-w/2-100&&x1<=w/2+100&&x1-x0>w*.95,code+' width '+[x0,x1])
 assert(y0>=-d/2-100&&y1<=d/2+100&&y1-y0>d*.95,code+' depth '+[y0,y1])
 assert(z0===0&&Math.abs(z1-h)<100,code+' height '+z1)
}

// Turning the camera never opens the near side: the ground corner closest to
// the viewer has to be part of the drawing from every bearing.
for(const code of codes)for(let view=0;view<360;view+=15){
 const {bounds,body}=vertices(code,view)
 assert(bounds.every(Number.isFinite)&&bounds[2]>0&&bounds[3]>0)
 assert(!/NaN|undefined|Infinity/.test(body),code+' '+view)
 const {dx,dy}=pen(view),lowest=bounds[1]+bounds[3]-82
 const nearest=Math.max(...ground.get(code).map(([x,y])=>(x*dx+y*dy)/2))
 assert(Math.abs(lowest-nearest)<=nearest*.02+2,code+' '+view+' '+lowest+' '+nearest)
 assert((body.match(/<poly/g)||[]).length<950,code+' stays light enough to turn')
}

// They stand on the ground like buildings, but offer no flat wall or roof.
const make=(id,code,x=0,y=0)=>Recipes.create(id,code,x,y,0,0,{})
for(const code of codes){
 const tower=make('t',code)
 assert(isBuilding(tower))
 assert.equal(check([],null,tower),null)
 const [w]=ATLAS.items[code].design.dimensions
 const house=make('h','building.house',w/2)
 assert.equal(check([tower],null,house)?.blockerId,'t',code)
 assert.equal(check([tower],null,make('h','building.house',w/2+9000)),null,code)
 for(const fitting of ['signage.store','building.awning','building.rooftop.tank','building.rooftop.antenna'])
  assert.equal(AtlasMounts.accepts(fitting,tower),false)
}

// Shadows follow the masses, not a box around the widest part.
const area=box=>box[2]*box[3]
for(const code of codes){
 const unit={...make('t',code),ground:5},[w,d,h]=ATLAS.items[code].design.dimensions
 for(const view of [45,135,225,315]){
  const flat=AtlasSunCast.draw([unit],view,0,0).box,cast=AtlasSunCast.draw([unit],view,.6,-.3)
  const reach=(w+d)*.8660254
  assert(flat[2]<=reach+400,code+' shadow stays under its footprint')
  assert(area(cast.box)>area(flat)&&!/NaN|undefined/.test(cast.html))
  assert(cast.box[2]<=reach+h,code)
 }
}
console.log('PASS · '+codes.length+' landmarks, stated size, 24 bearings, collisions, fittings and shadows')
