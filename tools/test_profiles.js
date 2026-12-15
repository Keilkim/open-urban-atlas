// Check drawing, mounting and stripe clearance on the same plan coordinates.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
require('../app/catalog')
for(const file of ['inks','striping','contacts','ground','slabs','junction'])require('../app/'+file)
const G=AtlasGround,S=AtlasStriping
const {style,ink}=AtlasInks.preset('diagram')
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' != '+b)
// A saved narrow-road setback can be closer than the new tangent.
// Widening moves the rendered walk and detached cuts without rewriting
// their stations, so shrinking the road restores the user's layout.
{
 const arms={0:{setbackMm:5500,setbackAMm:5000,widthAMm:1800}}
 const hub=R.create('resize',R.junction,0,0,0,0,G.read(R.junction,{arms,roadWidthMm:7200}))
 const before=G.arm(hub,0)
 hub.options.roadWidthMm=19200
 const wide=G.arm(hub,0)
 assert.equal(wide.setbackMm,7000)
 assert.equal(wide.setbackAMm,6400)
 assert.deepEqual(hub.options.arms,arms)
 assert.equal(G.read(R.junction,hub.options).cornerRadiusMm,undefined)
 hub.options.cornerRadiusMm=1800
 assert.equal(G.arm(hub,0).setbackMm,before.setbackMm)
 delete hub.options.cornerRadiusMm
 hub.options.roadWidthMm=7200
 assert.deepEqual(G.arm(hub,0),before)
}
let count=0,views=0
for(const roadWidthMm of G.choices.roadWidthMm)
for(const walkHeightMm of G.choices.walkHeightMm)
for(const cornerStyle of G.choices.cornerStyle)
for(const cornerRadiusMm of [undefined,...G.choices.cornerRadiusMm])
for(const widthMm of R.widths)
for(const crossingMode of G.choices.crossingMode){
 const options={roadWidthMm,walkHeightMm,cornerStyle,widthMm,crossingMode}
 if(cornerRadiusMm!=null)options.cornerRadiusMm=cornerRadiusMm
 const item=R.create('hub',R.junction,1800,-900,90,0,options)
 const g=G.settings(item),{h,H,r,corner,center}=g
 const expected={6000:1800,7200:1800,8400:2100,9600:2400,13200:3300,19200:4000}
 assert.equal(r,cornerStyle==='square'?0:(cornerRadiusMm??expected[roadWidthMm]))
 assert.ok(center-widthMm/2-1500>=h+r)
 assert.equal(G.arm(item,0).center,center)
 for(const u of [0,180,540,1200,1800,2400,4500]){
  for(const d of [0,300,750,1800]){
   const [x,y]=G.contour(u,d,g)
   approx(x-y,u)
   approx(G.inset(x,y,g),d)
  }
 }
 for(const s of [1,-1]){
  for(const [distance,expected] of [[0,0],[300,0],[1050,H/2],[1800,H]]){
   const loc=[center,s*(h+distance)]
   approx(G.level(loc,g),g.regular?expected:H)
   const pt=R.rot(loc,90).map((v,i)=>v+item.position[i])
   assert.equal(G.surface([item],pt).z,g.regular?expected:H)
  }
 }
 if(g.diagonal){
  for(const bar of S.diagonals(h,r,corner,widthMm))for(const [x,y] of bar)
   assert.ok(G.inset(Math.abs(x),Math.abs(y),g)<0,'stripe reached the sidewalk')
  for(const t of [0,.25,.5,.75,1])for(const u of [0,g.dw*.5,-g.dw*.65]){
   const p=G.diagonalRamp(u,t,g)
   approx(G.level(p,g),H*t)
  }
 }
 const model=G.expand(item)
 for(const p of model.parts){
  assert.ok(p.position.every(Number.isFinite))
  if(p.code==='traffic_control.signal.pole'||p.code.startsWith('sidewalk.tactile.'))
   assert.equal(G.surface([item],p.position).z,p.position[2],JSON.stringify([options,p]))
 }
 // Exercise all geometry combinations with alternating camera angles.
 const view=45+90*(count%4)
 for(const v of count<4?[45,135,225,315]:[view]){
  const {html,box}=AtlasJunction.draw(item,v,style,AtlasInks.effective({style,ink},R.junction))
  assert.ok(box.every(Number.isFinite)&&!/(undefined|NaN|Infinity)/.test(html))
  assert.equal(html.includes('data-ground="diagonal"'),g.diagonal)
  assert.equal(html.includes('data-ground="slope"'),g.regular&&g.lower)
  assert.equal(html.includes('data-ground="diagonal-slope"'),g.diagonal&&g.lower)
  views++
 }
 count++
}
console.log('PASS · '+count+' junction configurations, '+views+' projections, surface heights and crossing clearance')

// A free-standing crossing can acquire and lose pavement on either side.
// Its fittings and exported relations must follow the same changes as its mesh.
let cases=0
for(const rotation of [0,90,180,270])for(const side of [-1,1])
for(const walkHeightMm of [0,150])for(const lowering of ['auto','off']){
 const c=R.create('c',R.crossing,0,0,rotation,0,{lowering,widthMm:3000,signals:true})
 const [x,y]=R.rot([0,side*5100],rotation)
 const tile=R.create('p','sidewalk.paving',x,y,rotation,0,{walkHeightMm,repeat:3})
 const attached=G.attach(c,G.context([c,tile]))
 const {parts,relations}=G.expand(attached)
 const low=walkHeightMm>0&&lowering==='auto'
 assert.equal(parts[0].members.includes('curb.ramp'),low)
 assert.equal(relations.some(r=>r.type==='pedestrian-access'),low)
 assert.equal(parts.filter(p=>p.code==='traffic_control.signal.pole').length,1)
 assert.equal(parts.filter(p=>p.code==='sidewalk.tactile.dot').length,5)
 assert.ok(parts.slice(1).every(p=>p.instanceId.startsWith(side<0?'c/A-':'c/B-')))
 assert.equal(G.expand(G.attach(c,G.context([c]))).parts.length,1)
 cases++
}
console.log('PASS · '+cases+' one-sided approaches, supported facilities and exported access links')
