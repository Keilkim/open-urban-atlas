// node tools/test_junctionlower.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','inks','striping','contacts','ground','slabs','junction','cornercuts','lots','avenue','scene'])
 require('../app/'+file)
const C=AtlasCornerCuts,G=AtlasGround,ink=AtlasInks.preset('diagram')
const all=[0,1,2,3]
function junction(options={},rotation=0){
 const {version,sha256}=ATLAS.items[R.junction]
 return {...R.create('hub',R.junction,-4200,3700,rotation,100,{signals:true,widthMm:3000,...options}),version,sha256}
}
const decode=j=>AtlasScene.decode({...ATLAS.scene,objects:[j]}).objects[0]
const world=(j,i,p)=>R.rot(p,j.rotation+90*i).map((n,k)=>n+j.position[k])
const draw=(j,angle)=>AtlasJunction.draw(j,angle,ink.style,AtlasInks.effective(ink,j.code)).html
const count=(html,kind)=>html.split('data-ground="'+kind+'"').length-1
const approx=(a,b)=>assert.ok(Math.abs(a-b)<1e-5,a+' != '+b)
let cases=0
for(const rotation of [0,90,180,270])for(const cornerStyle of G.choices.cornerStyle)
for(const roadWidthMm of [7200,19200])for(const crossingMode of G.choices.crossingMode){
 const item=junction({cornerStyle,roadWidthMm,crossingMode,lowering:'off'},rotation)
 const saved=JSON.stringify(item),i=rotation/90
 const one=C.full(item,i),every=C.full(one,all)
 assert.equal(JSON.stringify(item),saved)
 assert.deepEqual(one.options.fullCorners,[i])
 assert.deepEqual(C.full(every,all),every)
 assert.deepEqual(C.full(every,all.filter(n=>n!==i),false),one)
 assert.deepEqual(C.full(one,i,false),item)
 assert.deepEqual(decode(every),every)
 const g=G.settings(one),selected=G.sector(g,i)
 const {lo,hi}=selected.cuts[0]
 for(const s of [lo,lo*.65,-300,0,300,hi*.65,hi]){
  for(const [d,z] of [[0,0],[300,0],[1050,75],[1800,150]]){
   const q=C.point(selected,s,d)
   approx(q[2],z)
   assert.equal(G.support(one,world(one,i,q)).z,z+100)
   assert.equal(G.support(one,world(one,(i+1)%4,q)).z,250)
  }
 }
 // Both lip ends include the whole crosswalk, then rise across a wing.
 for(const point of [[g.h,g.center+1500],[g.center+1500,g.h]])
  assert.equal(G.support(one,world(one,i,point)).z,100)
 assert.equal(G.support(one,world(one,i,C.point(selected,hi+1200,0))).z,250)
 const first=draw(item,rotation+45),changed=draw(every,rotation+45)
 assert.doesNotMatch(changed,/NaN|Infinity|undefined/)
 assert.equal(count(changed,'corner-slope'),4)
 assert.equal(count(changed,'slope')+count(changed,'diagonal-slope'),0)
 for(const name of ['zebra','diagonal','diagonal-dots'])assert.equal(count(first,name),count(changed,name))
 const {parts,relations}=G.expand(every)
 assert.equal(parts.filter(p=>p.code==='traffic_control.signal.pole').length,8)
 for(const p of parts)if(p.code==='traffic_control.signal.pole'||p.code.startsWith('sidewalk.tactile.')){
  assert.equal(p.position[2],250)
  assert.equal(G.support(every,p.position).z,p.position[2])
 }
 const access=relations.filter(e=>e.type==='pedestrian-access')
 assert.equal(access.length,{standard:8,diagonal:4,scramble:12}[crossingMode])
 cases++
}

// One corner sits between arm 3's B side and arm 0's A side. The other
// corners can be flat, hidden or independently lowered.
const base=junction({
 crossingMode:'scramble',arms:{
  0:{setbackMm:9500,widthMm:3600,lowerA:false,walkHeightMm:0},
  1:{enabled:false,diagonalEnabled:false},
  3:{widthBMm:3600,setbackBMm:11100,walkHeightMm:200}
 },
 cuts:[{i:3,lo:-14000,hi:-13000},{i:3,lo:-600,hi:1900}]
})
const wide=C.full(base,[0,3]),g=G.settings(wide),local=G.sector(g,3)
assert.deepEqual(decode(wide),wide)
assert.deepEqual(wide.options.cuts,base.options.cuts)
assert.deepEqual(C.full(wide,[3,0],false),base)
const z=(j,x,y)=>G.support(j,world(j,3,[x+g.h,y+g.h])).z
assert.equal(z(wide,0,11300),100)
assert.equal(z(wide,12900,0),100)
assert.equal(z(wide,11100,1050),200)
assert.equal(z(wide,11100,1800),300)
assert.equal(count(draw(wide,45),'corner-slope'),1)
assert.equal(count(draw(wide,45),'manual-slope'),1)
assert.equal(count(draw(wide,45),'zebra'),count(draw(base,45),'zebra'))
assert.equal(count(draw(wide,45),'diagonal'),count(draw(base,45),'diagonal'))
const moved=structuredClone(wide)
G.editArm(moved,0,{setbackMm:6100})
assert.equal(z(moved,0,11300),300)
assert.equal(z(moved,0,7900),100)
const removed=C.full(moved,3,false)
assert.equal(z(removed,0,7900),300)
assert.deepEqual(removed.options.cuts,base.options.cuts)
const walker=R.create('test','people.walking',...world(wide,3,C.point(local,5000,1050)).slice(0,2),0,300)
G.settle([walker,wide],base,wide)
assert.equal(walker.position[2],200)
G.settle([walker,base],wide,base)
assert.equal(walker.position[2],300)

for(const raw of [null,{},0,'1',[1,1],[4],[-1],[.1],['0'],[null],[[1]],[0,1,2,3,4]])
 assert.throws(()=>decode(junction({fullCorners:raw})))
assert.deepEqual(decode(junction({fullCorners:[]})),junction())
assert.deepEqual(decode(junction({fullCorners:[3,2,0]})).options.fullCorners,[0,2,3])
console.log('PASS · '+cases+' junctions, full and single returns, crossings, attached signals, custom ramps and scene round trips')
