// node tools/test_compound.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','avenue','inks','lots','buildings','constraints','mounts','suncast'])require('../app/'+name)
const L=AtlasLots,B=AtlasBuildings,code='building.apartment'
for(const widthMm of [36000,54000,77999,78000,108000])for(const depthMm of [22000,35999,46000,80000]){
 const o=L.preset('complex',{widthMm,depthMm})
 o.compound=B.courtyard(o).plan
 assert.equal(L.planIssue(o.compound),'')
 assert.deepEqual(L.read(code,o),o)
 assert.deepEqual(B.courtyard(o).plan,o.compound)
}
const options=L.preset('complex')
options.compound=B.courtyard(options).plan
const [tower,other]=options.compound.blocks
Object.assign(tower,{x:tower.x-1000,floors:17,fill:'#bdcafe'})
assert.deepEqual(L.read(code,options),options)
const larger={...options,widthMm:108000}
assert.equal(B.blocks(larger).length,2)
assert.equal(B.blocks(larger)[0].x,tower.x*2)
assert.deepEqual(L.read(code,larger),larger)
const building={...R.create('lot',code,0,0,0,150,options),ground:5,sitePlan:options.compound}
for(const [i,b] of options.compound.blocks.entries()){
 const tank=AtlasMounts.pose('building.rooftop.tank',{id:'lot',block:i,x:0,y:0},building)
 assert.equal(tank.position[2],150+2950*(i?12:17))
}
const plain={...building,sitePlan:undefined}
const footprint=o=>AtlasSunCast.draw([o],45,1,.5,p=>p.instanceId.length%4)
assert.ok(footprint(building).html.length>footprint(plain).html.length)
assert.notEqual(footprint(plain).html,footprint({...plain,options:L.preset('complex')}).html)
for(const mutate of [
 p=>{p.blocks[0].fill='url(#external)'},
 p=>{p.blocks[0].floors=9000},
 p=>{p.blocks[0].w=-1},
 p=>{p.blocks[0].x=other.x},
 p=>{p.gate.y=100000},
 p=>{p.fixtures[0].code='building.apartment'},
 p=>{p.fixtures[0].code='constructor'},
 p=>{p.fixtures[0].rotation=11},
 p=>{p.fixtures[0].heightMm=0},
 p=>{p.fixtures[0].x=NaN},
 p=>{p.fixtures=Array(1000).fill(p.fixtures[0])}
]){
 const data=structuredClone(options)
 mutate(data.compound)
 assert.throws(()=>L.read(code,data))
}
console.log('PASS · compound bounds, site scaling, individual floors, terrace mounts, shadows, safe loading')
