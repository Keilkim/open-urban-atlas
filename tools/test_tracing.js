// node tools/test_tracing.js
'use strict'
const assert=require('node:assert/strict')
require('../app/tracing')
require('../app/extrude')
const {analyze}=globalThis.AtlasTrace
const rect=[[0,0],[1,0],[1,1],[0,1]]
const wall=[50,100,150,255],panel=[203,146,58,255],white=[255,255,255,255],clear=[0,0,0,0]

function raster(width,height,read){
 const data=new Uint8ClampedArray(width*height*4)
 for(let y=0;y<height;y++)for(let x=0;x<width;x++)data.set(read(x,y),4*(y*width+x))
 return {width,height,data}
}
function check(image,crop,tolerance){
 const before=image.data.slice()
 const output=analyze(image,crop,tolerance)
 assert.deepEqual(image.data,before)
 assert.deepEqual(output,analyze(image,crop,tolerance))
 const {profile,details,color}=output
 assert(globalThis.AtlasExtrude.valid(profile))
 if(!crop)for(const axis of [0,1]){
  const values=profile.map(p=>p[axis])
  assert.equal(Math.min(...values),0)
  assert.equal(Math.max(...values),1)
 }
 assert(profile.reduce((sum,[x,y],i)=>{
  const [a,b]=profile[(i+1)%profile.length]
  return sum+x*b-y*a
 },0)>0)
 assert.match(color,/^#[0-9a-f]{6}$/)
 assert(details.length<=48)
 for(const {x,y,w,h,color} of details){
  assert(x>=0&&y>=0&&w>0&&h>0&&x+w<=1&&y+h<=1)
  assert.match(color,/^#[0-9a-f]{6}$/)
 }
 return output
}

// White inset has the exterior's color but isn't connected to the edge.
const shop=raster(100,100,(x,y)=>{
 if(x===3&&y===4)return panel
 if(x<10||x>=90||y<20||y>=80)return white
 if(y>=30&&y<45){
  if(x>=20&&x<40)return white
  if(x>=60&&x<80)return panel
 }
 return wall
})
const a=check(shop)
assert.deepEqual(a.crop,[.1,.2,.8,.6])
assert.deepEqual(a.profile,rect)
assert.equal(a.color,'#326496')
assert.deepEqual(a.details.sort((p,q)=>p.x-q.x),[
 {x:.125,y:1/6,w:.25,h:.25,color:'#ffffff'},
 {x:.625,y:1/6,w:.25,h:.25,color:'#cb923a'}
])
assert.deepEqual(check(shop,a.crop),a)
const crop=[.5,0,.5,1],partial=check(shop,crop)
assert.deepEqual(partial.crop,crop)
assert.deepEqual(partial.profile,[[0,.2],[.8,.2],[.8,.8],[0,.8]])
assert.equal(partial.details.length,1)
assert.equal(partial.details[0].x,.2)
assert.deepEqual(check(shop,[.104,.213,.5,.61]).crop,[.104,.213,.5,.61])
assert.throws(()=>analyze(shop,[.6,0,.5,1]))
assert.throws(()=>analyze(shop,[0,0,0,0]))
assert.throws(()=>analyze({width:4,height:2,data:new Uint8ClampedArray(30)}))

// Alpha cutout with an open bay and a distinct roofline.
const bay=raster(240,200,(x,y)=>{
 if(x<20||x>=220||y>=180||y<20+Math.floor(Math.abs(x-120)/2))return clear
 return x>=70&&x<170&&y>=120?clear:wall
})
const b=check(bay)
assert.deepEqual(b.crop,[20/240,.1,200/240,.8])
assert(b.profile.length>=9&&b.profile.length<=12)
assert(b.profile.some(([x,y])=>x===.25&&y===.625))
assert(b.profile.some(([x,y])=>x===.75&&y===.625))
assert(b.profile.some(([x,y])=>Math.abs(x-.5)<.02&&y===0))

const shadow=raster(100,100,(x,y)=>{
 if(x<10||x>=90||y<10||y>=90)return white
 return x<20?[235,235,235,255]:wall
})
assert.deepEqual(check(shadow,null,8).crop,[.1,.1,.8,.8])
assert.deepEqual(check(shadow,null,32).crop,[.2,.1,.7,.8])

const windows=raster(400,400,(x,y)=>x%50<25&&y%50<25?panel:wall)
assert.equal(check(windows,[0,0,1,1]).details.length,48)
for(const pixel of [clear,white,wall]){
 const uniform=check(raster(1,1,()=>pixel))
 assert.deepEqual(uniform.profile,rect)
 assert.deepEqual(uniform.details,[])
}
const comb=raster(512,512,(x,y)=>y<100||x%4<2?wall:clear)
assert(check(comb).profile.length<=32)
const ellipse=raster(256,256,(x,y)=>((x-128)/45.25)**2+((y-128)/109.1)**2<1?wall:clear)
assert(check(ellipse).profile.length>8)
console.log('PASS · crop, tolerance, silhouette, panels, transparent cutout, mesh input and bounds')
