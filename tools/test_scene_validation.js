// node tools/test_scene_validation.js
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','kits','avenue','inks','striping','contacts','roadjoins','sidecorners',
 'lots','forecourt','access','ground','constraints','cornercuts','frontage','modulerow','extrude',
 'facility','daylight','buildings','mounts','scene'])require('../app/'+name)

const {checkFile,decode}=AtlasScene
for(const [name,limit] of [['street.json',15_000_000],['매점.FACILITY.JSON',AtlasFacility.maxBytes]]){
 checkFile({name,size:limit})
 assert.throws(()=>checkFile({name,size:limit+1}),/KB|MB/)
}
for(const size of [-1,NaN,Infinity,undefined])assert.throws(()=>checkFile({name:'street.json',size}),/크기/)

// Read the repository's old and current scenes, including custom elevations.
const root=path.resolve(__dirname,'../scenes')
const examples=['block','diagram','frontage','intersection','kiosk','layers','paving',
 'scramble','shelter','station','street','widths'].map(name=>name+'.json')
for(const name of examples){
 const file=path.join(root,name)
 checkFile({name,size:fs.statSync(file).size})
 const input=JSON.parse(fs.readFileSync(file,'utf8')),scene=decode(input)
 assert.deepEqual(scene.objects.map(o=>o.instanceId),input.objects.map(o=>o.instanceId),name)
 assert.deepEqual(decode(scene),scene,name)
}
const base=ATLAS.scene
const item=base.objects.find(o=>o.code==='people.walking')
const load=(...objects)=>decode({...base,objects})
// The old projecting arm was replaced with a short side bracket.
const oldPole={...Recipes.create('pole','traffic_control.signal.pole',0,0),version:'0.1.0',
 sha256:'5c589f9c3362bb06a188e81e9186970cd58214b173c8eaad86f7686d99d6a5e3'}
const oldHead={...Recipes.create('head','traffic_control.signal.head',1145,0,0,2920,{mount:{id:'pole'}}),version:'0.1.0',
 sha256:'765228f088eeaa67aeb90eb9e16a357b966295d71d98089f5190dab8924023a0'}
const updated=load(oldPole,oldHead)
assert.deepEqual(updated.objects[1].position,[Recipes.signalReach,0,2920])
for(const o of updated.objects)assert.equal(o.sha256,ATLAS.items[o.code].sha256)
assert.deepEqual(decode(updated),updated)
for(const sha256 of [oldHead.sha256,'0'.repeat(64),undefined])
 assert.throws(()=>load({...oldPole,sha256}),/다른 버전/)
const {version,sha256}=ATLAS.items['vehicle.car']
const car={...Recipes.create('car','vehicle.car',16550,-2977,270,0,{directionLocked:true}),version,sha256}
assert.deepEqual(load(car).objects[0],car)
const bike=base.objects.find(o=>o.code==='vehicle.bicycle')
for(const vehicleLights of [true,false]){
 const options={vehicleLights,rider:true}
 assert.deepEqual(load({...bike,options}).objects[0].options,options)
 assert.deepEqual(load({...car,options}).objects[0].options,{vehicleLights})
 assert.deepEqual(load({...item,options}).objects[0].options,{})
}
for(const value of [1,'false',{},null]){
 assert.throws(()=>load({...bike,options:{rider:value}}),/자전거/)
 assert.throws(()=>load({...car,options:{vehicleLights:value}}),/조명/)
}
assert.equal(load({...item,instanceId:'a'.repeat(80)}).objects.length,1)
assert.throws(()=>load(item,item),/중복/)
for(const instanceId of ['',null,'a/b','a b','a'.repeat(81)])
 assert.throws(()=>load({...item,instanceId}),/배치 ID/)
for(const code of [null,{},[item.code],'missing.item'])
 assert.throws(()=>load({...item,code}),/그림/)
for(const options of [[],false,'1',12])
 assert.throws(()=>load({...item,options}),/배치 설정/)
for(const options of [undefined,null,{}])assert.deepEqual(load({...item,options}).objects[0].options,{})
assert.throws(()=>decode({...base,objects:Array(3001).fill(item)}),/장면 형식/)
assert.throws(()=>load({...item,position:[1e7+1,0,0]}),/위치/)
assert.throws(()=>decode({...base,style:{...base.style,roadFill:'blue'}}),/색상/)
// Scene labels, relationships and extra options must not override derived fields.
const scene=decode({...base,sceneId:'other',relations:[{}],objects:[{...item,name:'other',options:{label:'other'}}]})
assert.equal(scene.sceneId,'SC-LOCAL')
assert.ok(!Object.hasOwn(scene,'relations'))
assert.ok(!Object.hasOwn(scene.objects[0],'name'))
assert.deepEqual(scene.objects[0].options,{})
console.log('PASS ·',examples.length,'sample scenes, byte limits, IDs, typed properties and legacy defaults')
