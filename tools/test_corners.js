// Local corner i is between arm i's B end and arm i+1's A end.
// Run from the project root with node tools/test_corners.js.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
require('../app/catalog')
for(const file of ['inks','striping','contacts','ground','slabs','junction'])require('../app/'+file)
const G=AtlasGround,preset=AtlasInks.preset('diagram')
const assemble=(code,options={},rotation=0)=>R.create('unit',code,1100,2000,rotation,0,options)
function draw(o,angle=45){
 const {html,box}=AtlasJunction.draw(o,angle,preset.style,AtlasInks.effective(preset,o.code))
 assert.ok(box.every(Number.isFinite)&&!/(undefined|NaN|Infinity)/.test(html))
 return html
}
const at=(o,i,x,y)=>R.rot([x,y],o.rotation+i*90).map((v,k)=>v+o.position[k])
const surface=(o,i,x,y)=>G.surface([o],at(o,i,x,y)).z
const occurrences=(html,field)=>html.split(field).length-1

let cases=0
for(const i of [0,1,2,3])for(const rotation of [0,90,180,270])for(const cornerStyle of G.choices.cornerStyle){
 const junction=assemble(R.junction,{cornerStyle,crossingMode:'scramble'},rotation)
 const {center:start,h}=G.arm(junction,i)
 const next=(i+1)%4,opposite=(i+2)%4
 const adjacent=G.arm(junction,next)
 const change=G.editArm(junction,i,{setbackMm:9600,widthMm:4200,widthAMm:1200,widthBMm:3600,walkHeightMm:200})
 const {center:c}=change
 assert.equal(c,h+9600)
 assert.deepEqual(G.arm(junction,next),adjacent)
 assert.equal(surface(junction,i,start,h+1050),200,'The former slope should be flat')
 assert.equal(surface(junction,i,c,h+1050),100)
 assert.equal(surface(junction,i,c,-h-1050),75)
 assert.equal(surface(junction,i,c+1600,-h-300),125)
 assert.equal(surface(junction,i,c+1600,h+300),0)
 assert.equal(surface(junction,next,start,-h-1050),100,'The neighbouring ramp shares the raised corner')
 assert.equal(surface(junction,next,start,h+1050),75)
 const {parts,relations}=G.expand(junction)
 const armKey='ESWN'[i]+'-walk/'
 const widths=parts[0].checks.filter(p=>p.instanceId.includes(armKey)&&!p.diagonal).map(p=>p.options.widthMm)
 assert.deepEqual(widths,[4200,1200,3600])
 assert.equal(relations.filter(r=>r.type==='pedestrian-access').length,12)
 for(const p of parts){
  if(p.code==='traffic_control.signal.pole'||p.code.startsWith('sidewalk.tactile.')){
   assert.equal(G.surface([junction],p.position).z,p.position[2],JSON.stringify(p))
  }
 }
 G.editArm(junction,i,{lowerA:false,lowerD:false})
 assert.equal(surface(junction,i,c,-h-1050),150)
 assert.equal(surface(junction,i,c,h+1050),100)
 const dp=G.diagonalRamp(0,.5,G.settings(junction))
 assert.equal(surface(junction,i,dp[0],dp[1]),200)
 assert.equal(surface(junction,opposite,dp[0],dp[1]),75)
 const html=draw(junction,45+rotation)
 assert.equal(occurrences(html,'data-part="walk"'),4)
 assert.equal(occurrences(html,'data-part="ramp"'),7)
 assert.equal(occurrences(html,'data-part="diagonalRamp"'),3)
 assert.equal(occurrences(html,'data-part="paving"'),4)
 assert.ok(!html.includes('data-part="ramp" data-arm="'+i+'" data-side="-1"'))
 assert.ok(html.includes('data-part="ramp" data-arm="'+i+'" data-side="1"'))
 G.editArm(junction,i,{enabled:false,diagonalEnabled:false})
 assert.equal(G.arm(junction,opposite).diagonalEnabled,false)
 assert.equal(G.arm(junction,next).diagonalEnabled,true)
 assert.equal(surface(junction,opposite,dp[0],dp[1]),150)
 assert.equal(surface(junction,i,c,h+1050),200)
 const hidden=draw(junction)
 assert.equal(occurrences(hidden,'data-part="walk"'),3)
 assert.equal(occurrences(hidden,'data-part="diagonal"'),1)
 assert.equal(occurrences(hidden,'data-part="ramp"'),6)
 assert.equal(occurrences(hidden,'data-part="diagonalRamp"'),2)
 assert.equal(G.expand(junction).relations.filter(r=>r.type==='pedestrian-access').length,8)
 assert.deepEqual(G.read(R.junction,JSON.parse(JSON.stringify(junction.options))),junction.options)
 G.editArm(junction,i,{enabled:null,lowerA:null,diagonalEnabled:null,lowerD:null,walkHeightMm:0})
 assert.equal(surface(junction,i,c,h+1050),0)
 assert.equal(surface(junction,i,c,-h-1050),75)
 assert.equal(surface(junction,next,start,-h-1050),0)
 assert.equal(occurrences(draw(junction),'data-part="ramp"'),6)
 assert.equal(occurrences(draw(junction),'data-part="diagonalRamp"'),3)
 for(const d of [-1e6,1e6]){
  const a=G.editArm(junction,i,{setbackMm:d})
  assert.equal(a.setbackMm,d<0?a.min:a.max)
  assert.ok(a.center+Math.max(a.widthMm,a.widthAMm,a.widthBMm)/2+1640<=a.end)
 }
 G.editArm(junction,i,null)
 assert.ok(!('arms' in junction.options))
 cases++
}
// A manually moved cut is a separate curb intervention. Hiding the walk
// removes the following end only, and must not leave an access relation
// to a missing stripe. Test both sides in every world orientation.
let detached=0
for(const i of [0,1,2,3])for(const rotation of [0,90,180,270])for(const side of [-1,1]){
 const j=assemble(R.junction,{crossingMode:'scramble'},rotation)
 const id=side<0?'A':'B',opposite=side<0?'B':'A',key='setback'+id+'Mm'
 const rampId=j.instanceId+'/'+'ESWN'[i]+'-walk/'+id+'-ramp'
 const {h,center}=G.arm(j,i)
 const pos=G.editArm(j,i,{[key]:10800,['width'+id+'Mm']:1800})
 assert.equal(pos['center'+id],h+10800)
 assert.equal(pos['center'+opposite],center)
 assert.equal(pos['manual'+id],true)
 assert.equal(pos['manual'+opposite],false)
 assert.equal(surface(j,i,center,side*(h+1050)),150)
 assert.equal(surface(j,i,h+10800,side*(h+1050)),75)
 assert.equal(surface(j,i,center,-side*(h+1050)),75)
 const svg=draw(j,45+rotation)
 const group='data-part="ramp" data-arm="'+i+'" data-side="'+side+'"'
 const cut=svg.split(group)[1].split('</g>')[0]
 const [u,v]=R.rot([h+10800-900,side*(h+300)],rotation+i*90)
 const near=+((u-v)*.8660254).toFixed(2)+' '+((u+v)/2)
 assert.ok(cut.split('data-ground="slope"')[0].split('<path d="M').pop().startsWith(near+' '))
 const details=G.expand(j)
 const ramp=details.parts[0].checks.find(p=>p.instanceId===rampId)
 assert.deepEqual(ramp.position,at(j,i,h+10800,side*(h+1050)))
 assert.equal(details.relations.some(r=>r.type==='pedestrian-access'&&r.a===rampId),false)
 const moved=G.editArm(j,i,{setbackMm:7800})
 assert.equal(moved['center'+id],h+10800)
 assert.equal(moved['center'+opposite],h+7800)
 for(const p of G.expand(j).parts)if(p.code==='traffic_control.signal.pole'){
  assert.equal(G.surface([j],p.position).z,p.position[2])
 }
 const hidden=G.editArm(j,i,{enabled:false})
 assert.equal(hidden['active'+id],true)
 assert.equal(hidden['active'+opposite],false)
 assert.equal(surface(j,i,h+10800,side*(h+1050)),75)
 assert.equal(surface(j,i,h+7800,-side*(h+1050)),150)
 assert.equal(occurrences(draw(j),'data-part="ramp"'),7)
 assert.equal(draw(j,45+rotation).split(group)[1].split('</g>')[0],cut)
 const independent=G.expand(j)
 assert.ok(independent.parts[0].checks.some(p=>p.instanceId===rampId))
 assert.ok(!independent.relations.some(r=>r.b===j.instanceId+'/'+'ESWN'[i]+'-walk/bars'))
 assert.deepEqual(G.read(R.junction,JSON.parse(JSON.stringify(j.options))),j.options)
 for(const width of [600,1800,4200])for(const d of [-1e6,1e6]){
  const bounded=G.editArm(j,i,{[key]:d,['width'+id+'Mm']:width})
  assert.equal(bounded[key],d<0?3900+width/2:13300-width/2)
  assert.equal(bounded[key],bounded[(d<0?'min':'max')+id])
  assert.equal(bounded[key],j.options.arms[i][key])
 }
 const following=G.editArm(j,i,{[key]:null})
 assert.equal(following['manual'+id],false)
 assert.equal(following['active'+id],false)
 assert.equal(occurrences(draw(j),'data-part="ramp"'),6)
 const visible=G.editArm(j,i,{enabled:true})
 assert.equal(visible['center'+id],visible.center)
 assert.equal(visible['active'+id],true)
 assert.equal(occurrences(draw(j),'data-part="ramp"'),8)
 detached++
}
for(const arms of [{0:{walkHeightMm:12}},{4:{enabled:false}},{2:{widthAMm:100}},{2:{lowerB:'off'}},
 {0:{setbackAMm:4150}},{3:{setbackBMm:13100}},{0:{setbackAMm:'off'}},{x:{}},[],null]){
 assert.throws(()=>G.read(R.junction,{arms}))
}
const plain=assemble('crossing.zebra',{roadWidthMm:4500,widthMm:2400})
assert.deepEqual(G.read(plain.code,plain.options),plain.options)
assert.equal(G.support(plain,plain.position),null)
assert.equal(G.expand(plain).parts.length,1)
assert.equal(G.expand(plain).relations.length,0)
const marking=draw(plain)
assert.ok(marking.includes('fill="transparent"'))
assert.ok(marking.includes('data-ground="zebra"'))
assert.ok(!/data-ground="(stop|slope|pavement|curb-top)"/.test(marking))
const cross=assemble(R.crossing)
const support={height:150,start:-3600,end:3600,depth:3000}
const withBoth={...cross,landings:{negative:support,positive:support}}
const withOne={...cross,landings:{negative:{...support,manual:true},positive:support}}
assert.equal(occurrences(draw(withBoth),'data-part="ramp"'),2)
assert.ok(draw(withOne).includes('data-part="ramp" data-side="1"'))
assert.equal(occurrences(draw(withOne),'data-part="ramp"'),1)
console.log('PASS · '+cases+' rotated corners, '+detached+' detached ramps, individual crossings, diagonal pairs, markings and JSON')
