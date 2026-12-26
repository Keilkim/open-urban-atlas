// node tools/test_mapcrossing.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','inks','striping','ground','slabs','junction','roadjoins','mapclearance',
 'mapjoins','mapmarkings','mapcrossing','mapzebra','mapfittings','mapshapes','maplayout','mapedits',
 'mappresets','handles','haebangchon','mapdata'])require('../app/'+name)
const F=AtlasMapFittings,Z=AtlasMapZebra,kit=Recipes.crossing
const walk={walkWidthMm:3000,walkHeightMm:150}
const street=(points,widthMm=7200)=>({kind:'road',widthMm,points})
const place=(shapes,pos,draft={})=>F.find(shapes,pos,kit,draft,40)
const attach=(shapes,{index,key,value})=>AtlasMapEdits.modify(shapes,index,F.change(shapes[index],key,value))
const scene=AtlasInks.preset('diagram')
const assembly={at:.5,widthMm:3000,assembly:true,signals:true}
assert.deepEqual(Z.read([assembly]),[assembly])
assert.deepEqual(Z.read([{...assembly,signals:false}]),[{...assembly,signals:false}])
for(const fields of [{assembly:false},{assembly:1},{assembly:'true'},{signals:null},{signals:1},{signals:'false'}])
 assert.throws(()=>Z.read([{...assembly,...fields}]),/횡단보도/)
assert.throws(()=>Z.read([{at:.5,widthMm:3000,signals:true}]),/횡단보도/)
const tee=[street([[-30000,0],[0,0],[30000,0]]),street([[0,0],[0,30000]])]
const origin=structuredClone(tee)
const hit=place(tee,[0,0])
assert.deepEqual(tee,origin)
assert.ok(hit.adjusted&&!hit.issue)
assert.equal(hit.index,0)
assert.equal(hit.key,0)
assert.equal(hit.value.assembly,true)
assert.equal(hit.value.signals,true)
assert.equal(hit.value.widthMm,3000)
assert.ok(Math.abs(Z.station(tee[0],hit.value.at)[0]+11100)<1e-5)
assert.ok(F.find(tee,[0,0],'crossing.zebra',{},40).issue)
assert.equal(place(tee,[18000,9600]),undefined)
assert.equal(place(tee,[-19000,1600],{directionLocked:true}),undefined)
assert.equal(place([street([[0,0],[2500,0]])],[0,0]).issue,F.blocked)
const first=attach(tee,hit)
F.check(first)
assert.equal(F.code(hit.key,first[0]),kit)
assert.equal(F.code(0),'crossing.zebra')
assert.equal(F.code('left',first[0]),'sidewalk.paving')
assert.equal(F.refit(first),first)
assert.throws(()=>F.check([{...tee[0],crossings:[assembly]},tee[1]]),/횡단보도/)
const joins=AtlasMapJoins.cached(first)
const bare=Z.draw(first[0],scene,45,joins,0)
assert.match(bare,/data-map-crossing="0" data-code="crossing.assembly"/)
// Two rows of five bars, an arrow at the start of each.
assert.equal(bare.match(/data-ground="zebra"/g).length,10)
assert.equal(bare.match(/data-ground="zebra-arrow"/g).length,2)
assert.equal(bare.match(/data-ground="stop"/g).length,1)
assert.doesNotMatch(bare,/data-ground="slope"|traffic_control.signal|NaN|Infinity|undefined/)
const second=place(first,[0,0])
assert.ok(!second.issue&&second.adjusted)
F.check(attach(first,second))

// Widening the feeder pushes the kit away from the new rounded return.
// Refit moves only the displaced crossing and preserves authored styles.
const widened=AtlasMapEdits.modify(first,1,{type:'resize',widthMm:13200})
const before=structuredClone(widened)
assert.throws(()=>F.check(widened),/횡단보도/)
const fixed=F.refit(widened)
F.check(fixed)
assert.notEqual(fixed[0].crossings[0].at,hit.value.at)
assert.equal(fixed[1],widened[1])
assert.deepEqual(widened,before)
assert.equal(F.refit(fixed),fixed)
const bend=[street([[-30000,0],[0,0],[0,30000]])]
const bent=place(bend,[0,0])
assert.ok(bent.adjusted&&!bent.issue)
assert.ok(Z.fits(bend[0],bent.value))
assert.equal(Z.approach(bend[0],{at:.5,widthMm:3000}),undefined)
assert.equal(Z.approach(tee[0],assembly,joins,0).at,hit.value.at)
const tooShort=[{...street([[0,0],[2800,0]]),crossings:[assembly]}]
assert.throws(()=>F.refit(tooShort),/횡단보도/)

const host={...street([[0,0],[20820,27760]]),walks:{left:walk,right:walk}}
for(const widthMm of Recipes.widthsFor(kit)){
 const wide=place([host],[10410,13880],{widthMm})
 assert.ok(wide&&!wide.issue)
 assert.equal(attach([host],wide)[0].crossings[0].widthMm,widthMm)
}
const fit=place([host],[10410,13880],{widthMm:4200,signals:false})
assert.deepEqual(fit.value,{...assembly,widthMm:4200,signals:false})
assert.equal(fit.adjusted,false)
const [off]=attach([host],fit)
const on={...off,crossings:[{...fit.value,signals:true,ink:{fill:'#fb9e7c'}}]}
const grips=F.grips(on,0,[0,0])
assert.equal(grips.item.code,kit)
assert.deepEqual(grips.item.position,[10410,13880,0])
assert.ok(Math.abs(grips.axes[0].direction[0]-.6)<1e-9&&Math.abs(grips.axes[0].direction[1]-.8)<1e-9)
assert.deepEqual(grips.axes.map(a=>a.key),['widthMm'])
const symbol=(part,angle,root)=>{
 assert.ok(Number.isFinite(angle)&&angle>=0&&angle<360)
 assert.equal(root.code,kit)
 return part.code+'-'+angle
}
for(const view of [45,135,225,315]){
 const draw=road=>Z.draw(road,scene,view,null,0,symbol)
 const svg=draw(on)
 assert.equal(svg.match(/data-ground="slope"/g).length,2)
 assert.equal(svg.match(/data-ground="stop"/g).length,2)
 assert.equal(svg.match(/data-code="traffic_control.signal.pole"/g).length,2)
 assert.equal(svg.match(/data-code="traffic_control.signal.head"/g).length,2)
 // Measure the head from its own projected pole, including the 2920 mm rise.
 const anchors=[...svg.matchAll(/data-code="traffic_control\.signal\.(?:pole|head)"[^>]*translate\(([-\d.]+) ([-\d.]+)\)/g)]
 assert.equal(anchors.length,4)
 for(const i of [0,2]){
  const [,x,y]=anchors[i],[,a,b]=anchors[i+1]
  const [u,v]=Recipes.rot([.6,.8],view-45)
  assert.ok(Math.abs(Math.abs(a-x)-Recipes.signalReach*Math.abs(u-v)*.8660254)<.02)
  assert.ok(Math.abs(Math.abs(b-y+2920)-Recipes.signalReach*Math.abs(u+v)*.5)<.02)
 }
 assert.equal(svg.match(/data-code="sidewalk.tactile.dot"/g).length,14)
 assert.equal(svg.match(/data-code="drainage.inlet"/g).length,2)
 assert.match(svg,/fill="#fb9e7c"/)
 assert.doesNotMatch(svg,/NaN|Infinity|undefined/)
 assert.doesNotMatch(draw(off),/traffic_control.signal/)
 const one=draw({...on,walks:{left:{...walk,walkWidthMm:1800,walkHeightMm:0}}})
 assert.doesNotMatch(one,/data-ground="slope"|sidewalk.tactile/)
 assert.equal(one.match(/data-code="traffic_control.signal.pole"/g).length,1)
}
const sample=AtlasMapData.sample()
const {shapes}=AtlasMapShapes.convert(sample,{x:0,y:0,w:sample.w,h:sample.h})
let count=0
for(const map of [shapes,shapes.map(s=>s.kind==='road'?{...s,walks:{left:walk,right:walk}}:s)]){
 const plan=AtlasMapJoins.cached(map)
 for(const {p} of plan.nodes){
  const candidate=place(map,p)
  assert.ok(candidate&&!candidate.issue)
  const {index,value}=candidate
  const road=map[index]
  assert.ok(Z.fits(road,value,plan,index))
  const svg=Z.draw({...road,crossings:[value]},scene,45,plan,index,symbol)
  assert.match(svg,/data-ground="zebra"/)
  assert.doesNotMatch(svg,/NaN|Infinity|undefined/)
  if(road.walks)assert.equal(svg.match(/data-code="traffic_control.signal.pole"/g).length,2)
  count++
 }
}
assert.ok(count>100)
console.log('PASS · mapped crossing assemblies, native ramps and signals, refit and '+count+' real junction clicks')
