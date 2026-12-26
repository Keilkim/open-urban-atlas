// node tools/test_mapmodels.js
'use strict'
const assert=require('node:assert/strict')
const {execFileSync}=require('node:child_process')
execFileSync(process.execPath,[require.resolve('./build_mapmodels'),'--check'])
globalThis.window=globalThis
for(const name of ['sizes','mountains','catalog','views','shelterparts','mapmodels'])require('../app/'+name)
const {draw}=AtlasMapModels
const codes=Object.keys(VIEWS)
const angles=[0,22,67.32,90,90.01,112,180,225.29,270,302.88,359.99]
for(const code of codes){
 for(const view of [45,135,225,315]){
  const {body,bounds,layers}=draw(code,view)
  assert.equal(body,VIEWS[code][view],code+' '+view)
  assert.deepEqual(bounds,ATLAS.items[code].views[view].bounds)
  assert.deepEqual(layers?.starts,AtlasShelterParts[code]?.[view]?.starts)
 }
 for(const view of angles){
  const result=draw(code,view),{bounds,body,layers}=result
  assert(bounds.every(Number.isFinite)&&bounds[2]>0&&bounds[3]>0)
  assert(!/NaN|undefined|Infinity/.test(body),code+' '+view)
  assert.notEqual(body,VIEWS[code][45],code+' '+view)
  if(layers){
   const names=Object.values(layers.starts)
   const expected=AtlasShelterParts[code][view<90||view>=270?45:135]
   assert.deepEqual(names,Object.values(expected.starts))
   assert(Object.keys(layers.starts).at(-1)<body.match(/<(polygon|polyline|text) /g).length)
  }
 }
}

// A rider changes the silhouette and the selection bounds, leaving parked
// bikes on the same street free to use their original symbol.
for(const view of [45,135,225,315,...angles]){
 const bike='vehicle.bicycle',parked=draw(bike,view),ridden=draw(bike,view,1,{rider:true})
 assert.notEqual(parked.body,ridden.body)
 assert(ridden.bounds[1]<parked.bounds[1])
 assert.equal(draw(bike,view,1,{rider:false}),parked)
 assert.equal(draw(bike,view,1,{rider:true,vehicleLights:false}),ridden)
}

// Verify a real stretch and rotation in the ground plane. Every vertical
// edge must remain upright and 150 mm high even in a straight-on view.
const platform='transit.bus_stop.platform'
for(const view of [0,67,90,175,230,290]){
 const t=(view-45)*Math.PI/180,c=Math.cos(t),s=Math.sin(t)
 const model=draw(platform,view,1.4)
 assert.equal(draw(platform,view-720,1.4),model)
 assert.notEqual(draw(platform,view),model)
 const points=model.body.match(/points="([^"]+)"/)[1].split(' ').map(p=>p.split(',').map(Number))
 const x=(view<180?3000:-3000)*1.4,y=-1300
 const u=c*x-s*y,v=s*x+c*y
 assert(Math.abs(points[0][0]-(u-v)*Math.sqrt(3)/2)<.06)
 assert(Math.abs(points[0][1]-(u+v)/2)<.06)
 assert.equal(points[3][0],points[0][0])
 assert(Math.abs(points[0][1]-points[3][1]-150)<1e-6)
}
const stand='transit.taxi_stand'
const width=view=>Number(draw(stand,view).body.match(/matrix\(([^ ]+)/)[1])
assert(width(0)>width(45)&&width(45)>width(67))
assert(!draw(stand,90).body.includes('<text'))
assert.equal(draw('__proto__',45),null)
assert.equal(draw('toString',45),null)
assert.equal(draw(stand,NaN),null)
assert.equal(draw(stand,90,0),null)
console.log('PASS · '+codes.length+' models, four unchanged views, '+angles.length+' bearings, width, labels and depth layers')
