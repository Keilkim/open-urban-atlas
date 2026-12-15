// node tools/test_sidecorners.js
'use strict'
const assert=require('node:assert/strict')
const R=require('../app/recipes')
const C=require('../app/sidecorners')
const tile=(x,y,turn=0,options={},z=0)=>R.create('t','sidewalk.paving',x,y,turn,z,options)
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,`${a} != ${b}`)
const corner={x:0,y:0,sx:1,sy:1,r:6000,z:0}
const square=(a,b,d=3000)=>[[a,b,150],[a+d,b,150],[a+d,b+d,150],[a,b+d,150]]
function area(poly){
 return Math.abs(poly.reduce((n,[x,y],i)=>{
  const [u,v]=poly[(i+1)%poly.length]
  return n+x*v-y*u
 },0))/2
}

// The tangent leg of the drawn curve is a single point on the road edge.
// A joint extending beyond the arc must keep only the pavement portion.
const line=[[0,0,20],[9000,0,200]]
for(const path of [line,line.slice().reverse()]){
 const clipped=C.clip(path,[corner])
 assert.equal(clipped.length,2)
 const hit=clipped[path[0][0]?1:0]
 close(hit[0],6000);close(hit[1],0);close(hit[2],140)
}
assert.deepEqual(C.clip(line,[]),line)
assert.deepEqual(C.clip([[0,0,0],[6000,0,0]],[corner]),[])
assert.deepEqual(C.clip(square(0,0),[{...corner,r:15000}]),[])
for(const poly of [square(-5000,0),square(0,-5000),square(6200,0),square(0,6200)])
 assert.deepEqual(C.clip(poly,[corner]),poly)
assert.deepEqual(C.local(tile(1500,1500,0,{site:true}),[corner]),[])
assert.deepEqual(C.local(tile(1500,1500,0,{},500),[corner]),[])
assert.deepEqual(C.local(tile(-1500,1500),[corner]),[])
assert.deepEqual(C.local(tile(1500,7500),[corner]),[])
assert.deepEqual(C.local(tile(9500,500),[corner]),[])
assert.equal(C.local(tile(9500,500,0,{repeat:3}),[corner]).length,1)
assert.equal(C.local(tile(500,9500,90,{repeat:3}),[corner]).length,1)
assert.equal(C.local(tile(500,500),[corner]).length,1)
assert.ok(C.clip(square(-500,-500),[corner]).every(([x,y])=>x>=0&&y>=0))

// For every quadrant, aggregate the clipped tiles. The shared seams must
// add up to exactly the same filled area as one unsplit quarter-circle.
let cases=0,partial=0
for(const r of [100,300,600,2400,6000,10000,12000,15000]){
 for(const sx of [-1,1])for(const sy of [-1,1]){
  const x=321,y=-827,z=250
  const c={x,y,sx,sy,r,z}
  const at=(u,v)=>[x+sx*u,y+sy*v]
  assert.equal(C.level(at(0,0),[c]),'road')
  assert.equal(C.level(at(0,r),[c]),'curb')
  assert.equal(C.level(at(r,0),[c]),'curb')
  assert.equal(C.level(at(-1,0),[c]),null)
  assert.equal(C.level(at(0,r+1),[c]),null)
  if(r>300){
   const p=d=>r-(r-d)*Math.SQRT1_2
   assert.equal(C.level(at(p(-2),p(-2)),[c]),'road')
   assert.equal(C.level(at(p(299),p(299)),[c]),'curb')
   assert.equal(C.level(at(p(301),p(301)),[c]),null)
  }
  for(const turn of [0,90,180,270]){
   const n=Math.ceil(r/3000)
   let roof=0,strip=0,rimLength=0
   for(let i=0;i<n;i++)for(let j=0;j<n;j++){
    const o=tile(...at(3000*i+1500,3000*j+1500),turn,{},z)
    const curves=C.local(o,[c])
    const clipped=C.clip(square(-1500,-1500),curves)
    assert.ok(clipped.every(p=>p[2]===150))
    roof+=area(clipped)
    for(const {top,rim,back,z:base,sx:a,sy:b} of C.curbs(curves,1500,1500)){
     assert.equal(base,0)
     assert.deepEqual(R.rot([a,b],turn).slice(0,2),[sx,sy])
     assert.ok(top.length>=3)
     assert.ok(top.flat().every(t=>Number.isFinite(t)&&Math.abs(t)<=1500+1e-6))
     strip+=area(top)
     if(rim.length!==back.length)partial++
     for(let k=1;k<rim.length;k++){
      const dx=rim[k][0]-rim[k-1][0],dy=rim[k][1]-rim[k-1][1]
      assert.ok(dx*a>=-1e-6&&dy*b<=1e-6)
      rimLength+=Math.hypot(dx,dy)
     }
    }
   }
   const factor=16*Math.sin(Math.PI/64)
   close(roof,(3000*n)**2-r*r+factor*r*r)
   close(strip,factor*(r*r-Math.max(0,r-300)**2))
   close(rimLength,64*r*Math.sin(Math.PI/128))
   cases++
  }
 }
}
assert.ok(partial>0)
console.log('PASS ·',cases,'tiled sidewalk corners, clips, curb seams, heights, repeated rows and opposite sides')
