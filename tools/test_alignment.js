// node tools/test_alignment.js
'use strict'
const assert=require('node:assert/strict')
global.window=globalThis
require('../app/catalog')
global.Recipes=require('../app/recipes')
require('../app/avenue')
require('../app/snapping')
require('../app/constraints')
const {resolve,show,clear}=require('../app/alignment')
const {create,rot}=Recipes
const bench=(id,x,y,z=0)=>create(id,'street_furniture.bench',x,y,0,z)
const model=(id,x,y,w,d,r=0)=>create(id,'drawing.test',x,y,r,0,{widthMm:w,depthMm:d})

// A match on one axis must not quantize a free coordinate on the other.
const source=bench('a',233,-1537,150),reference=bench('b',160,1000,150)
const before=JSON.stringify([source,reference])
const hit=resolve(source,[reference],100,80)
assert.deepEqual(hit.position,[160,-1537,150])
assert.deepEqual(hit.lines,[[[160,-1857,150],[160,1320,150]]])
assert.deepEqual(hit.ids,['b'])
assert.match(hit.label,/가운데/)
assert.equal(JSON.stringify([source,reference]),before)
assert.equal(resolve(source,[reference],100,72),null)
assert.equal(resolve(source,[reference],0,120),null)
assert.equal(resolve(source,[reference],100,0),null)
assert.equal(resolve(source,[{...source},source]),null)
assert.equal(resolve(source,[bench('far',233,90000)]),null)
assert.equal(resolve(source,[bench('tower',233,0,9000)]),null)
assert.equal(resolve(source,[]),null)

// Independent neighbours can win X and Y. Break identical-line ties locally.
const moving=bench('move',68,2227)
const both=resolve(moving,[bench('far',0,7000),bench('x',0,0),bench('y',3500,2200)],100,200)
assert.deepEqual(both.position,[0,2200,0])
assert.deepEqual(both.ids,['x','y'])
assert.deepEqual(both.lines,[[[0,-320,0],[0,2520,0]],[[-900,2200,0],[4400,2200,0]]])

// Opposite edges touch. Matching parallel edges work with unequal widths too.
const wide=model('wide',0,0,2800,400)
const adjacent=resolve(model('m',1932,19,400,1000,90),[wide],100,80)
assert.deepEqual(adjacent.position,[1900,0,0])
assert.deepEqual(adjacent.ids,['wide'])
assert.equal(adjacent.lines.length,2)
assert.match(adjacent.label,/끝선/)
assert.deepEqual(adjacent.lines[0],[[1400,-200,0],[1400,200,0]])
assert.deepEqual(resolve(model('m',-932,2150,1000,400),[wide],100,80).position,[-900,2150,0])
const post=create('pole','street_furniture.bollard',889,2000)
assert.equal(resolve(post,[bench('b',0,0)],100,200).position[0],900)
assert.equal(resolve(bench('a',12000,12000),[bench('b',11900,9000)],1200,250),null)
const rotated=create('ground','sidewalk.paving',300,-750,90,0,{repeat:2})
assert.deepEqual(resolve(create('next','sidewalk.paving',3280,930),[rotated],100,80).position,[3300,930,0])
const lot=create('lot','building.villa',0,0,90,0,{buildingType:'villa',widthMm:8000,depthMm:4000,frontDepthMm:1500})
assert.deepEqual(resolve(bench('b',-4440,1350),[lot],100,80).position,[-4400,1350,0])
const tree=create('ginkgo','landscape.ginkgo',0,0,90,0,{heightMm:3800})
assert.deepEqual(resolve(bench('b',1867,1720),[tree],100,80).position,[1900,1720,0])

// Large ground sheets and the empty corners of an intersection aren't magnets.
for(const code of ['road.straight','road.intersection.four_way','sidewalk.paving']){
  const sheet=create('ground',code,0,0,0,0,{repeat:6})
  const prop=create('tiny','street_furniture.bollard',15,20)
  assert.equal(resolve(prop,[sheet],100,400),null)
  assert.equal(resolve(sheet,[prop],100,400),null)
}

// A recipe can have several SVG units with the same owner. Glow only the
// matched owners and leave any existing filter intact when the hint ends.
function node(id){
  const attrs=new Map()
  return {dataset:{id},children:[],
    getAttribute:k=>attrs.get(k)??null,
    setAttribute:(k,v)=>attrs.set(k,String(v)),
    removeAttribute:k=>attrs.delete(k),
    append(child){this.children.push(child)},
    replaceChildren(){this.children=[]}}
}
const guide=node(),units=['x','x','y','other'].map(node)
units[1].setAttribute('filter','url(#old)')
global.document={
  getElementById:id=>id==='alignmentGuide'?guide:null,
  querySelectorAll:selector=>{assert.equal(selector,'#draw .unit[data-id]');return units},
  createElementNS:(_,tag)=>{assert.equal(tag,'path');return node()}
}
function project(p,view){
  const [x,y,z]=rot(p,view-45)
  return [(x-y)*Math.sqrt(3)/2,(x+y)*.5-z]
}
const lit=()=>units.map(n=>n.getAttribute('data-aligned')==='true')
for(const view of [45,135,225,315])for(const scale of [.01,.1]){
  show(both,project,view,scale)
  assert.deepEqual(lit(),[true,true,true,false])
  assert.match(units[1].getAttribute('filter'),/drop-shadow/)
  assert.equal(guide.children.length,2)
  for(const [i,path] of guide.children.entries()){
    const [[x,y],[u,v]]=both.lines[i].map(p=>project(p,view))
    const [a,b,c,d]=path.getAttribute('d').slice(1).split(/[ L]/).map(Number)
    assert.ok(Math.abs((Math.hypot(c-a,d-b)-Math.hypot(u-x,v-y))*scale-52)<1e-6)
    assert.ok(Math.abs((u-x)*(d-b)-(v-y)*(c-a))<1e-5)
    assert.ok(path.getAttribute('stroke-dasharray'))
  }
}
show({guide:hit.lines[0],targetId:'y'},project,45,.01)
assert.equal(guide.children.length,1)
assert.deepEqual(lit(),[false,false,true,false])
assert.equal(units[1].getAttribute('filter'),'url(#old)')
clear()
assert.equal(guide.children.length,0)
assert.deepEqual(lit(),[false,false,false,false])
assert.equal(units[2].getAttribute('filter'),null)
// The joint between two strips of a lot is not drawn and holds nothing. Its real
// sides do.
{
  require('../app/plots')
  const strips=[0,1,2,3].map(n=>create('l'+n,'sidewalk.paving',0,n*3000+1500,0,0,{site:true,lengthMm:30000,walkWidthMm:3000,pavingGroup:'l'}))
  const at=y=>resolve(model('m',5000,y,8000,6000),strips,100,250)?.position[1]
  for(const y of [1570,4570,7570])assert.equal(at(y),undefined,'joint near '+y)
  assert.equal(at(6070),6000,'the middle of the whole lot')
  // It is the middle of the drawing too, also where a strip has it elsewhere.
  const three=strips.slice(0,3),mid=resolve(model('m',120,4400,8000,6000),three,100,250)
  assert.deepEqual(mid.position,[0,4500,0])
  assert.deepEqual(mid.lines.map(l=>l.map(p=>p.slice(0,2))),[[[0,0],[0,9000]],[[-15000,4500],[15000,4500]]])
  for(const y of [-3000,0,3000,9000])assert.equal(at(y+70),y,'side near '+y)
}
console.log('PASS · plan alignment, lots, scale, guides, target glow and cleanup')
