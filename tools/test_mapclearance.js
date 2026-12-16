// node tools/test_mapclearance.js
'use strict'
const assert=require('node:assert/strict')
require('../app/mapclearance')
const {prepare}=AtlasMapClearance
const building=points=>({kind:'building',points})
const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]
const block=rect(0,0,8000,6000)
const blocked=prepare([{kind:'road',points:block,widthMm:4000},building(block)])
assert.equal(prepare([])(block),false)
assert.equal(prepare([{kind:'road',points:block}])(block),false)
assert.equal(blocked(block),true)
assert.equal(blocked(block.slice().reverse()),true)
assert.equal(blocked(rect(2000,2000,200,200)),true)
assert.equal(blocked(rect(-1,-1,8002,6002)),true)
assert.equal(blocked(rect(-1000,2500,10000,500)),true)
assert.equal(blocked(rect(-1000,6000,10000,500)),false) // touching edge
assert.equal(blocked(rect(8000,6000,100,100)),false) // touching vertex
assert.equal(blocked(rect(8000-1e-9,0,1000,500)),false)
assert.equal(blocked(rect(8000-.01,0,1000,500)),true)
assert.equal(blocked([[0,0],[1000,1000],[2000,2000]]),false)
assert.equal(blocked([]),false)

// These slanted strips cross close to their lower ends. No vertex lies in
// the other strip, and a test at the midpoint of their common height misses.
const strip=[[0,0],[400,0],[10400,10000],[10000,10000]]
const crossing=[[17500,0],[17900,0],[7900,10000],[7500,10000]]
assert.equal(prepare([building(strip)])(crossing),true)
const diagonal=delta=>strip.map(([x,y])=>[x+delta,y])
assert.equal(prepare([building(strip)])(diagonal(400)),false)
assert.equal(prepare([building(strip)])(diagonal(399.9)),true)

// A corner return fills the space between two rays and a circular arc.
// Keep the circular cutout free even though the bounding boxes overlap.
const radius=7500
const corner=[[0,0],...Array.from({length:13},(_,i)=>{
 const t=i*Math.PI/24
 return [radius*(1-Math.sin(t)),radius*(1-Math.cos(t))]
})]
const notch=[[0,0],[6000,0],[6000,8000],[4500,8000],[4500,2000],[1500,2000],[1500,8000],[0,8000]]
for(const angle of [0,.524,2.2,3.9]){
 const c=Math.cos(angle),s=Math.sin(angle)
 const move=poly=>poly.map(([x,y])=>[c*x-s*y+9328500,s*x+c*y-8752400])
 const test=(a,b,want)=>{
  for(const [shape,fill] of [[a,b],[b,a]]){
   const polygon=move(shape).reverse()
   const frozen=Object.freeze([...polygon,polygon[0]].map(p=>Object.freeze(p)))
   const check=prepare([building(frozen)])
   assert.equal(check(move(fill)),want)
   assert.equal(check(move(fill).reverse()),want)
  }
 }
 test(corner,rect(1000,1200,200,200),true)
 test(corner,rect(3400,3400,1200,1200),false)
 test(corner,rect(2400,1900,1200,1500),true)
 test(notch,rect(1500,2000,3000,6000),false)
 test(notch,rect(1499,2000,3000,6000),true)
}

// Many queries reuse the same prepared index, also near its far end.
const sites=Array.from({length:1200},(_,i)=>building(rect(i%40*16000,Math.floor(i/40)*12000,9000,6000)))
const large=prepare(sites)
for(const {points:[[x,y]]} of sites){
 assert.equal(large(rect(x+4000,y+3500,600,800)),true)
 assert.equal(large(rect(x+10000,y+3500,600,800)),false)
}
console.log('PASS · fractional road corners, concave footprints, edge contact, crossings and 1,200 sites')
