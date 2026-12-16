// node tools/test_tiledata.mjs · synthetic OpenMapTiles layers, no network.
import assert from 'node:assert/strict'
import {PbfWriter} from 'pbf'
import {decodeTiles} from '../api/_tiledata.mjs'
globalThis.window=globalThis
for(const file of ['mapdata','maplayout','parkimport'])await import('../app/'+file+'.js')

function tile(x,rows){
 const writer=new PbfWriter()
 for(const [name,type,points,props] of rows){
  writer.writeMessage(3,(_,p)=>{
   p.writeStringField(1,name)
   p.writeVarintField(15,2)
   p.writeVarintField(5,4096)
   const tags=[]
   for(const [key,value] of Object.entries(props)){
    const i=tags.length/2
    p.writeStringField(3,key)
    p.writeMessage(4,(_,v)=>v.writeStringField(1,value))
    tags.push(i,i)
   }
   p.writeMessage(2,(_,f)=>{
    f.writePackedVarint(2,tags)
    f.writeVarintField(3,type)
    f.writeMessage(4,(_,g)=>{
     let u=0,v=0
     for(const [i,[a,b]] of points.entries()){
      if(!i)g.writeVarint(9)
      if(i===1)g.writeVarint((points.length-1)*8+2)
      g.writeSVarint(a-u);g.writeSVarint(b-v)
      u=a;v=b
     }
     if(type===3)g.writeVarint(15)
    })
   })
  })
 }
 return {x,y:8192,z:14,bytes:writer.finish()}
}
const box=[-.006,-.012,.006,-.001]
const rect=(l,t,w,h)=>[[l,t],[l+w,t],[l+w,t+h],[l,t+h]]
const left=tile(8191,[
 ['transportation',2,[[3500,900],[4100,900]],{class:'path',subclass:'steps',surface:'paved',private:'discard'}],
 ['landcover',3,rect(3450,400,700,1300),{class:'grass',subclass:'park'}],
 ['poi',1,[[4100,850]],{class:'bus',subclass:'bus_stop'}],
 ['building',3,rect(3400,1200,100,140),{}],
 ['water',3,rect(3500,1500,100,100),{}],
 ['landuse',3,rect(0,0,100,100),{class:'pitch'}]
])
const right=tile(8192,[
 ['transportation',2,[[-4,900],[800,900]],{class:'path',subclass:'steps',surface:'paved'}],
 ['landcover',3,rect(-46,400,700,1300),{class:'grass',subclass:'park'}],
 ['poi',1,[[4,850]],{class:'bus',subclass:'bus_stop'}],
 ['landuse',3,rect(440,500,100,100),{class:'playground'}]
])
const output=decodeTiles([left,right,left],box)
assert.equal(output.type,'FeatureCollection')
assert.doesNotMatch(JSON.stringify(output),/private|discard/)
const data=AtlasMapData.parse(output),plan=AtlasParkImport.convert(data,{x:0,y:0,w:data.w,h:data.h})
assert.equal(data.osm,true)
assert.equal(data.buildings.length,1)
assert.equal(data.features.filter(f=>f.tags.highway==='bus_stop').length,1)
assert.equal(plan.paths.length,2)
assert.ok(plan.paths.every(p=>p.kind==='steps'&&p.surface==='paved'))
assert.deepEqual(plan.paths[0].points.at(-1),plan.paths[1].points[0])
const parks=plan.areas.filter(a=>a.kind==='park')
assert.equal(parks.length,2)
assert.equal(Math.max(...parks[0].points.map(p=>p[0])),Math.min(...parks[1].points.map(p=>p[0])))
assert.ok(plan.areas.some(a=>a.kind==='playground'))
assert.ok(plan.areas.some(a=>a.kind==='water'))
assert.ok(!plan.areas.some(a=>a.kind==='pitch'))
const simple=tile(8192,[['landcover',3,rect(100,500,500,240),{class:'wood',subclass:'forest'}],
 ['transportation',2,[[100,400],[500,400]],{class:'minor'}]])
const district=AtlasMapData.parse(decodeTiles([simple],box))
assert.equal(district.areas[0].kind,'wood')
assert.equal(district.roads[0].tags.highway,'unclassified')
assert.equal(decodeTiles([{...left,bytes:new Uint8Array()}],box).features.length,0)
assert.throws(()=>decodeTiles([{...left,bytes:Uint8Array.of(255,255,255)}],box))
assert.throws(()=>decodeTiles([{...left,x:-1}],box))
assert.throws(()=>decodeTiles([left],[0,0,1,1]),RangeError)
assert.throws(()=>decodeTiles(Array(10).fill(left),box),RangeError)
assert.throws(()=>decodeTiles([{...left,bytes:new Uint8Array(4000001)}],box),RangeError)
console.log('PASS · bounded MVT decoding, tile seam, layer mapping, local scene conversion')
