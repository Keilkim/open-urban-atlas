// node tools/test_greens.js : hedges and lawns that go on into each other
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
require('../app/catalog');require('../app/bearing');require('../app/constraints')
const {joints}=require('../app/modulerow')
const {cases,hedge,lawn}=require('./greens_cases')
const before=structuredClone(cases),all=joints(cases.flatMap(c=>c.objects))
for(const {name,objects,sides} of cases){
 const own=joints(objects)
 assert.deepEqual(objects.map(o=>own.get(o.instanceId)?.sides||0),sides,name)
 assert.deepEqual(objects.map(o=>all.get(o.instanceId)?.sides||0),sides,name+', among all others')
 // The same pieces read in another order, or moved together, join in the same way.
 assert.deepEqual(new Map([...joints(objects.slice().reverse())].sort()),new Map([...own].sort()),name+', order')
 const away=objects.map(o=>({...o,position:o.position.map((c,i)=>c+[12345,-6789,0][i])}))
 assert.deepEqual([...joints(away)].map(([k,v])=>[k,v.sides]).sort(),[...own].map(([k,v])=>[k,v.sides]).sort(),name+', moved')
}
assert.deepEqual(cases,before,'the stored pieces are only read')
// The patterns take turns along a row.
const long=Array.from({length:7},(_,i)=>({instanceId:'r'+i,code:hedge,position:[i*2200,0,0],rotation:0,options:{}}))
assert.deepEqual([...joints(long).values()].map(v=>v.pattern),[0,1,2,0,1,2,0])
// A piece that is fixed to something, or drawn smaller, stands alone.
for(const options of [{mount:{hostId:'x'}},{size:.8}])assert.equal(joints(long.map((o,i)=>i===3?{...o,options}:o)).get('r3'),undefined)

// The drawings: an outer line runs round every open side and round no other.
require('../app/mapmodels')
const draw=(code,view,joined)=>AtlasMapModels.draw(code,view,1,joined?{joined}:{})
const measure=model=>{
 const lines=[...model.body.matchAll(/<polyline[^>]*?>/g)].map(m=>m[0]),outer=lines.filter(l=>l.includes('outerStroke'))
 const points=outer.map(l=>/points="([^"]+)"/.exec(l)[1].trim().split(/\s+/).map(p=>p.split(',').map(Number)))
 return {count:[...model.body.matchAll(/<poly/g)].length,points,nan:/NaN|undefined|Infinity/.test(model.body)}
}
const closed=l=>Math.hypot(l[0][0]-l.at(-1)[0],l[0][1]-l.at(-1)[1])<1
let most={}
for(const code of [hedge,lawn])for(const view of [0,17,45,90,135,200,225,315])for(const pattern of [0,1,2]){
 const alone=measure(draw(code,view,{sides:0,pattern}))
 assert(!alone.nan,code+view)
 assert.equal(alone.points.length,1,`${code} at ${view}: one closed outline when it stands alone`)
 assert(closed(alone.points[0]),`${code} at ${view}: the outline of a single piece is closed`)
 most[code]=Math.max(most[code]||0,alone.count)
 for(const sides of code===hedge?[1,4,5]:[1,2,3,5,6,7,10,15]){
  const m=measure(draw(code,view,{sides,pattern}))
  assert(!m.nan)
  if(sides===15)assert.equal(m.points.length,0,'inside a lawn there is no outer line')
  else assert(m.points.length>=1&&m.points.every(l=>!closed(l)),`${code} at ${view}, sides ${sides}: open where it goes on`)
 }
}
// The listed outline of a single piece is the line that is drawn round it.
require('../app/outlines')
const numbers=text=>text.match(/-?\d+(?:\.\d+)?/g).map(Number)
const box=n=>[0,1].flatMap(k=>{const v=n.filter((_,i)=>i%2===k);return [Math.min(...v),Math.max(...v)]})
for(const code of [hedge,lawn])for(const view of [45,135,225,315]){
 const drawn=box(measure(draw(code,view,{sides:0,pattern:0})).points[0].flat()),listed=box(numbers(OUTLINES[code][view]))
 assert(drawn.every((v,i)=>Math.abs(v-listed[i])<=1),`${code} at ${view}: ${listed} is listed, ${drawn} is drawn`)
}
console.log('PASS: '+cases.length+' cases, views and patterns; most elements',JSON.stringify(most))
