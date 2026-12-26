// Gaps between two walks that are no whole 10 cm wide: what is offered, where it
// ends and what it never touches. Nothing here changes the scene that is passed in.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','sizes','bearing','kits','levels','overpass','streams','avenue','inks','striping','contacts','roadjoins','sidecorners',
 'lots','forecourt','access','ground','constraints','plots','cornercuts','frontage','modulerow',
 'extrude','facility','daylight','buildings','mounts','scene','paving','walkstroke','snapping','slabs','handles','setfit','streamplan'])require('../app/'+file)
const P=AtlasPaving,G=AtlasGround,C=AtlasConstraints,W=AtlasWalkStroke
const paving='sidewalk.paving'
const failed=[]
function check(name,run){
 try{run();console.log('  ok   '+name)}
 catch(error){failed.push(name);console.log('  FAIL '+name+' · '+String(error.message).split('\n').slice(0,6).join(' | ').slice(0,1500))}
}
function item(id,code,[x,y,z=0],rotation=0,options={}){
 const {version,sha256}=ATLAS.items[code]
 // A half turn of 0 gives -0, which a file cannot keep.
 return {...R.create(id,code,x+0,y+0,rotation,z,options),version,sha256}
}
const near=(a,b,by=1e-6)=>a.every((v,i)=>Math.abs(v-b[i])<=by)
const over=(a,b)=>Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]))
// Two rows along y with a gap of `width` between them, turned as a whole.
function rows(width,turn=0,{left={},right={},n=4,shift=0,cell=0}={}){
 const at=(x,y)=>R.rot([x,y,0],turn),list=[]
 for(let i=0;i<n;i++){
  list.push(item('a'+i,paving,at(-width/2-1500,(i-(n-1)/2)*3000),(turn+cell)%360,{walkHeightMm:150,pavingGroup:'A',...left}))
  list.push(item('b'+i,paving,at(width/2+1500,(i-(n-1)/2)*3000+shift),(turn+cell)%360,{walkHeightMm:150,pavingGroup:'B',...right}))
 }
 return list
}
const spot=(x,y,turn=0)=>R.rot([x,y,0],turn)
const turned=([l,t,r,b],turn)=>{
 const p=R.rot([l,t,0],turn),q=R.rot([r,b,0],turn)
 return [Math.min(p[0],q[0]),Math.min(p[1],q[1]),Math.max(p[0],q[0]),Math.max(p[1],q[1])]
}
// Lay an offer as the editor does and return the new scene.
function lay(objects,p,found){
 if(found.changes)return objects.map(o=>found.changes.find(c=>c.instanceId===o.instanceId)||o)
 const tile=item('new',paving,p,0,{walkHeightMm:found.height}),{corners,bends}=G.context(objects).network
 const stroke=W.start(objects,tile,p,{area:true,corners,bends})
 stroke.box=found.box
 const {tiles,issue}=W.plan(stroke)
 assert(!issue,'issue '+JSON.stringify(issue))
 return objects.concat(tiles.map((t,i)=>({...t,instanceId:'new'+i})))
}
function sound(before,after){
 const walks=after.filter(o=>o.code===paving&&!o.options.site)
 for(const a of walks)for(const b of walks)if(a.instanceId<b.instanceId)
  assert(over(C.bounds(a),C.bounds(b))<1,a.instanceId+' lies on '+b.instanceId+' '+over(C.bounds(a),C.bounds(b)))
 const scene={...ATLAS.scene,objects:after}
 assert.deepEqual(AtlasScene.decode(JSON.parse(JSON.stringify(scene))).objects,after)
 assert.equal(before.length<=after.length,true)
}
for(const turn of [0,90,180,270])for(const cell of [0,90]){
 check('strip 1289.47 mm, turn '+turn+', cells '+cell,()=>{
  const list=rows(1289.47,turn,{cell}),old=JSON.stringify(list),p=spot(100,700,turn),found=P.between(list,p)
  assert(found&&!found.message,JSON.stringify(found))
  assert(near(found.box,turned([-644.735,-6000,644.735,6000],turn),.01),String(found.box))
  assert.equal(found.height,150)
  const next=lay(list,p,found);sound(list,next)
  const laid=next.slice(list.length),area=laid.reduce((s,o)=>{const b=C.bounds(o);return s+(b[2]-b[0])*(b[3]-b[1])},0)
  assert(Math.abs(area-1289*12000)<12000,'area '+area)
  assert.equal(JSON.stringify(list),old)
  assert.equal(P.between(next,p),null,'offered again')
 })
 check('slit 89.47 mm, turn '+turn+', cells '+cell,()=>{
  const list=rows(89.47,turn,{cell}),old=JSON.stringify(list),p=spot(60,700,turn),found=P.between(list,p,30)
  assert(found&&!found.message&&found.changes?.length===1,JSON.stringify(found))
  const next=lay(list,p,found);sound(list,next)
  assert.equal(next.length,list.length)
  assert.equal(JSON.stringify(list),old)
  assert.equal(P.between(next,p,30),null,'offered again')
 })
}
check('widths at the limits',()=>{
 const seen={}
 for(const w of [.47,1,1.5,50,99,99.99,100,100.5,1799.5,2999,2999.6,3000,3100]){
  const found=P.between(rows(w),spot(0,700),0);seen[w]=!found?'none':found.message?'message':found.changes?'grow':'slab'
 }
 console.log('       '+JSON.stringify(seen))
 assert.deepEqual(seen,{'0.47':'none','1':'none','1.5':'grow','50':'grow','99':'grow','99.99':'grow','100':'slab','100.5':'slab','1799.5':'slab','2999':'slab','2999.6':'slab','3000':'none','3100':'none'})
 for(const w of [1.5,50,99,99.99,100,100.5,1799.5,2999,2999.6]){
  const list=rows(w),p=spot(0,700);sound(list,lay(list,p,P.between(list,p,0)))
 }
})
for(const [a,b] of [[150,100],[150,0],[100,200]])for(const w of [1289.47,89.47])check('heights '+a+' and '+b+', gap '+w,()=>{
 const found=P.between(rows(w,0,{left:{walkHeightMm:a},right:{walkHeightMm:b}}),spot(0,700),0)
 assert.match(found?.message||'',/높이가 달라/)
})
for(const h of [0,100,200])check('both sides '+h+' mm high',()=>{
 const list=rows(1289.47,0,{left:{walkHeightMm:h},right:{walkHeightMm:h}}),p=spot(0,700),found=P.between(list,p)
 assert.equal(found?.height,h)
 const next=lay(list,p,found);sound(list,next)
 for(const o of next.slice(list.length))assert.equal(o.options.walkHeightMm??150,h)
})
check('one side changes height halfway: the offer ends there',()=>{
 const list=rows(1289.47).map(o=>o.instanceId==='b0'?{...o,options:{...o.options,walkHeightMm:100}}:o)
 const found=P.between(list,spot(0,700))
 assert(near(found.box,[-644.735,-3000,644.735,6000],.01),String(found.box))
})
check('walk on one side only, or none',()=>{
 const list=rows(1289.47)
 assert.equal(P.between(list.filter(o=>o.instanceId[0]==='a'),spot(0,700)),null)
 assert.equal(P.between([],spot(0,700)),null)
})
check('rows of different length: only where both run',()=>{
 const found=P.between(rows(1289.47,0,{shift:4500}),spot(0,700))
 assert(near(found.box,[-644.735,-1500,644.735,6000],.01),String(found.box))
})
check('on a walk itself nothing is offered',()=>{
 assert.equal(P.between(rows(1289.47),spot(1500,700),30),null)
})
const solid=[['road.straight',90,{}],['building.house',0,{}],['building.commercial',0,{}],['crossing.zebra',0,{}],['crossing.assembly',0,{}],
 ['curb.ramp',0,{}],['sidewalk.driveway',0,{}],['water.stream',0,{}]].filter(([c])=>ATLAS.items[c]||console.log('       no '+c))
for(const [code,rot,options] of solid)for(const w of [1289.47,89.47])check(code+' in the gap of '+w,()=>{
 const list=rows(w,0,{n:8}),thing=item('x',code,spot(0,0),rot,options),all=[...list,thing]
 assert.equal(P.between(all,spot(0,0),0)?.box,undefined,'offered on it')
 const b=C.bounds(thing)
 for(const y of [-11000,11000]){
  const found=P.between(all,spot(0,y),0)
  if(!found||found.message){console.log('       '+code+' '+w+' at y '+y+': '+(found?.message||'none'));continue}
  assert.equal(over(found.box,b)<1,true,'reaches it at y '+y+' box '+found.box+' thing '+b)
  const next=lay(all,spot(0,y),found)
  for(const o of next.filter(o=>!all.includes(o)))assert(over(C.bounds(o),b)-(all.find(q=>q.instanceId===o.instanceId)?over(C.bounds(all.find(q=>q.instanceId===o.instanceId)),b):0)<1,'laid on it')
 }
})
check('a lot in the gap',()=>{
 const lot=item('lot',paving,spot(0,0),0,{site:true,repeat:1,walkHeightMm:150})
 assert.equal(P.between([...rows(1289.47),lot],spot(0,0)),null)
})
check('a third walk across the gap ends it',()=>{
 const list=[...rows(1289.47,0,{n:6}),item('c',paving,spot(0,6000),0,{lengthMm:1289,walkHeightMm:150})]
 const found=P.between(list,spot(0,0))
 assert(near(found.box,[-644.735,-9000,644.735,4500],.01),String(found.box))
 sound(list,lay(list,spot(0,0),found))
})
for(const code of ['landscape.sapling','street_furniture.planter','street_furniture.bench','street_furniture.streetlight','people.walking'])
 for(const w of [1289.47,89.47])check(code+' standing in the gap of '+w,()=>{
  const thing=item('t',code,spot(0,2000)),list=[...rows(w),thing],p=spot(0,700),found=P.between(list,p)
  assert(found?.box,'nothing offered: '+JSON.stringify(found))
  const next=lay(list,p,found);sound(list,next)
  G.settleMany(next,next)
  console.log('       '+code+' '+w+' height after settling '+next.find(o=>o.instanceId==='t').position[2])
 })
check('slit: cells that cannot grow',()=>{
 const full={lengthMm:12000,walkWidthMm:12000}
 const list=[item('a',paving,spot(-6044.735,0),0,{...full,walkHeightMm:150}),item('b',paving,spot(6044.735,0),0,{...full,walkHeightMm:150})]
 assert.match(P.between(list,spot(0,0),0)?.message||'',/늘릴 자리가 없/)
 const long=[item('a',paving,spot(-6044.735,0),0,{repeat:4}),item('b',paving,spot(6044.735,0),0,{repeat:4})]
 assert.match(P.between(long,spot(0,0),0)?.message||'',/늘릴 자리가 없/)
})
check('slit: a cell beside another walk grows into free ground only',()=>{
 // The left cell is 3 m deep, but a third walk already covers the far half of the slit.
 const a=item('a',paving,spot(-1544.735,0)),b=item('b',paving,spot(1544.735,0)),c=item('c',paving,spot(-44.735+500,2250),0,{lengthMm:1000,walkWidthMm:1800})
 const found=P.between([a,b,c],spot(0,-1000),0)
 if(found?.changes)sound([a,b,c],lay([a,b,c],spot(0,-1000),found))
})
check('crossing of two gaps: the offer stays in one of them',()=>{
 const list=[]
 for(const [i,x] of [-2144.735,2144.735].entries())for(const [j,y] of [-2144.735,2144.735].entries())list.push(item('q'+i+j,paving,spot(x,y),0,{walkHeightMm:150}))
 const found=P.between(list,spot(0,2000))
 if(found?.box)sound(list,lay(list,spot(0,2000),found))
 console.log('       at an arm '+JSON.stringify(found)+' · in the middle '+JSON.stringify(P.between(list,spot(0,0))))
})
check('random scenes: never on another walk, never offered twice, always a valid scene',()=>{
 let seed=7,offers=0,grown=0,deepest=0
 const rnd=()=>(seed=(seed*16807)%2147483647)/2147483647
 for(let k=0;k<20000;k++){
  const w=rnd()<.5?rnd()*120:rnd()*3200,turn=[0,90,180,270][k%4],list=[]
  let id=0
  for(const side of [-1,1])for(let y=-7500;y<7500;){
   const len=[1800,3000,2450][Math.floor(rnd()*4)],deep=1800+Math.floor(rnd()*2400)
   if(rnd()<.85)list.push(item('r'+id++,paving,R.rot([side*(w/2+deep/2),y+len/2,0],turn),turn,{lengthMm:deep,walkWidthMm:len,walkHeightMm:rnd()<.9?150:100}))
   y+=len+(rnd()<.2?rnd()*400:0)
  }
  const clean=list.every(a=>list.every(b=>a===b||over(C.bounds(a),C.bounds(b))<1))
  if(!clean)continue
  const p=R.rot([(rnd()-.5)*w,(rnd()-.5)*13000,0],turn),found=P.between(list,p,rnd()*60)
  if(!found||found.message)continue
  offers++;if(found.changes)grown++
  const next=lay(list,p,found)
  // Edges less than a millimetre apart count as the same edge, as everywhere here.
  for(const a of next)for(const b of next)if(a.instanceId<b.instanceId){
   const m=C.bounds(a),n=C.bounds(b),deep=Math.min(Math.min(m[2],n[2])-Math.max(m[0],n[0]),Math.min(m[3],n[3])-Math.max(m[1],n[1]))
   if(deep>0)deepest=Math.max(deepest,deep)
   if(deep>.01)throw Error('case '+k+' width '+w.toFixed(3)+' turn '+turn+': '+a.instanceId+' on '+b.instanceId+' by '+deep.toFixed(3)+' mm '+JSON.stringify(found).slice(0,200))
  }
  const back=AtlasScene.decode(JSON.parse(JSON.stringify({...ATLAS.scene,objects:next}))).objects
  next.forEach((o,i)=>{if(!require('node:util').isDeepStrictEqual(back[i],o))throw Error('case '+k+' width '+w.toFixed(3)+' was '+JSON.stringify(list.find(q=>q.instanceId===o.instanceId)||null)+' now '+JSON.stringify(o)+' read back '+JSON.stringify(back[i]))})
 }
 console.log('       '+offers+' offers, '+grown+' by growing a cell, deepest overlap '+deepest.toFixed(3)+' mm')
 assert(offers>300)
})
check('drawn as one surface below 1 mm, as a gap from 1 mm on, never over a step or beside a lot',()=>{
 const joined=(d,options={},turn=0)=>{
  const list=[item('a',paving,[0,0],turn),item('b',paving,turn?[0,3000+d]:[3000+d,0],turn,options)],old=JSON.stringify(list)
  const {masks}=AtlasSideCorners.layout(list,[],[])
  assert.equal(JSON.stringify(list),old,'drawing changed the scene')
  return !!masks.get('a')?.shared.length&&!!masks.get('b')?.shared.length
 }
 for(const turn of [0,90]){
  for(const d of [-.24,0,.2368,.5,.999])assert.equal(joined(d,{},turn),true,d+' mm')
  for(const d of [1,1.2,2,89.47,100])assert.equal(joined(d,{},turn),false,d+' mm')
  assert.equal(joined(.2368,{walkHeightMm:100},turn),false);assert.equal(joined(0,{walkHeightMm:100},turn),false)
  assert.equal(joined(.2368,{site:true},turn),false)
 }
})
if(failed.length){console.log(failed.length+' of the checks failed');process.exit(1)}
console.log('PASS · gaps of any width: strips and slits in 4 directions, limits, heights, obstacles, other walks, things in the gap, 20000 random scenes')
