// A hand-drawn cut should survive an offset crossing, regardless of placement order.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','inks','striping','contacts','ground','slabs','junction'])require('../app/'+name)
const G=AtlasGround,preset=AtlasInks.preset('diagram')
const draw=o=>AtlasJunction.draw(o,45,preset.style,AtlasInks.effective(preset,o.code)).html
const count=(html,kind)=>html.split('data-ground="'+kind+'"').length-1
let cases=0
for(const angle of [0,90,180,270])for(const side of [-1,1]){
 const make=(id,code,x,y,turn=0,options={},z=0)=>{
  const [a,b]=R.rot([x,y],angle)
  return R.create(id,code,a,b,(angle+turn)%360,z,options)
 }
 const road=make('road','road.straight',0,0,0,{repeat:3})
 const walk=s=>make('walk'+s,'sidewalk.paving',0,s*5100,0,{repeat:6})
 const cross=make('cross',R.crossing,0,0)
 const ramp=(x,turn=side>0?180:0,z=0)=>make('cut','curb.ramp',x,side*4650,turn,{widthMm:1800},z)
 const plain=[road,walk(-1),walk(1),cross]
 const bank=side>0?'positive':'negative',prefix=side>0?'cross/B-':'cross/A-'
 const xOf=o=>R.rot(o.position,-angle)[0]
 const pieces=o=>G.expand(o).parts.filter(t=>t.instanceId.startsWith(prefix))
 const part=(o,name)=>pieces(o).find(t=>t.instanceId===prefix+name)
 for(const x of [-100,100]){
  const cut=ramp(x),scene=x<0?[cut,...plain]:[...plain,cut]
  const layout=G.context(scene),attached=G.attach(cross,layout)
  const contact=attached.landings[bank]
  assert.equal(contact.manual,true)
  assert.deepEqual(contact.opening,{lo:x-900,hi:x+900})
  assert.equal(G.landing(attached,side),null)
  assert.equal(G.landing(attached,-side).hi,1500)
  assert.deepEqual(layout.paving.get('walk'+side)[0].cuts,[{from:x-900,to:x+900}])
  assert.equal(count(draw(attached),'slope'),1)
  assert.equal(count(draw(G.attach(cut,layout)),'slope'),1)
  assert.equal(xOf(part(attached,'line')),x)
  const dots=pieces(attached).filter(t=>t.code==='sidewalk.tactile.dot')
  assert.deepEqual(dots.map(xOf).sort((a,b)=>a-b),[x-600,x,x+600])
  assert.equal(G.expand(attached).parts[0].checks.filter(t=>t.code==='curb.ramp').length,1)
  // An anchor on the former wing can be outside the new ramp entirely.
  const person=make('p','people.standing',-Math.sign(x)*2200,side*3900)
  const opposite=make('other','people.standing',0,-side*3900,0,{},770)
  G.settle([...scene,person,opposite],null,cut)
  assert.equal(opposite.position[2],770)
  assert.equal(person.position[2],150)
  G.settle([...plain,person],cut,null)
  assert.equal(person.position[2],88)
  const restored=G.attach(cross,G.context(plain))
  assert.equal(count(draw(restored),'slope'),2)
  assert.equal(xOf(part(restored,'line')),0)
  cases++
 }
 const partial=G.attach(cross,G.context([...plain,ramp(side*1800)]))
 assert.equal(partial.landings[bank].manual,true)
 assert.equal(part(partial,'inlet'),undefined)
 assert.equal(xOf(part(partial,'pole')),side*4150)
 assert.equal(xOf(part(partial,'line')),side*1200)
 for(const cut of [ramp(0,side>0?0:180),ramp(0,90),ramp(0,undefined,30),ramp(6000)]){
  const other=G.attach(cross,G.context([...plain,cut]))
  assert.equal(other.landings[bank].manual,undefined)
  assert.equal(count(draw(other),'slope'),2)
 }
 // Distinct neighbouring ramps keep their own openings but divide a short gap.
 for(const d of [-1,1]){
  const cut=ramp(d*3000),layout=G.context([...plain,cut])
  const bankA=G.landing(G.attach(cross,layout),side)
  const bankB=G.landing(G.attach(cut,layout),-1)
  const wingA=d>0?bankA.right:bankA.left
  const wingB=d*side>0?bankB.right:bankB.left
  assert.equal(wingA,d*1800)
  assert.equal(wingA,d*3000-side*wingB)
 }
}
console.log('PASS · '+cases+' offset ramp placements, wings, guidance, mast clearance, opposite bank and removal')
