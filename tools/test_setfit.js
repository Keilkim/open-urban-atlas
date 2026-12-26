// node tools/test_setfit.js
// Junction sets among streets and sidewalks: they line up, take the place of
// what lies under them and give it back when they leave.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','bearing','kits','avenue','contacts','striping','ground','slabs','junction','snapping','lots',
 'inks','extrude','facility','daylight','buildings','forecourt','access','constraints','plots','islands','assembly','cornercuts','intersections','frontage','mounts','roadjoins',
 'sidecorners','scene','strokepath','roadstroke','setfit','streetruns'])require('../app/'+file)
const S=AtlasSetFit,C=AtlasConstraints
const road='road.straight',walk='sidewalk.paving',four='road.intersection.four_way',round='road.intersection.roundabout'
const tee='road.intersection.three_way',odd='road.intersection.irregular'
const span=(a,b,i)=>Math.max(0,Math.min(a[i+2],b[i+2])-Math.max(a[i],b[i])-1)
const ground=o=>S.is(o.code)?S.boxes(o):[C.bounds(o)]
// Any two pieces of ground. Streets may cross at a right angle.
function piled(objects){
 for(const [i,a] of objects.entries())for(const b of objects.slice(0,i)){
  if(!S.is(a.code)&&![road,walk].includes(a.code)||!S.is(b.code)&&![road,walk].includes(b.code)||a.options.site||b.options.site)continue
  if(a.code===road&&b.code===road&&(a.rotation-b.rotation)%180)continue
  for(const p of ground(a))for(const q of ground(b))if(span(p,q,0)*span(p,q,1)>1)return [b.instanceId,a.instanceId]
 }
 return null
}
// Whatever is gone from the drawing has to be in the list the person is told.
// Streets and sidewalks are counted, they are cut rather than removed.
function accounted(before,{objects,cleared}){
 const left=new Set(objects.concat(cleared).map(o=>o.instanceId))
 assert.deepEqual(before.filter(o=>!left.has(o.instanceId)&&![road,walk].includes(o.code)).map(o=>o.code),[])
 assert.equal(new Set(objects.map(o=>o.instanceId)).size,objects.length)
 // What was there keeps its place in the drawing order.
 const order=before.map(o=>o.instanceId),now=objects.map(o=>order.indexOf(o.instanceId)).filter(i=>i>=0)
 assert.deepEqual(now,now.slice().sort((a,b)=>a-b))
}
for(const angle of [0,90,180,270]){
 let count=0
 const fresh=()=>'cut'+ ++count
 const at=(x,y)=>R.rot([x,y,0],angle).slice(0,2)
 const back=p=>R.rot([p[0],p[1],0],(360-angle)%360).slice(0,2).map(n=>Math.round(n)+0)
 const item=(id,code,x,y,options={},turn=0)=>{
  const {version,sha256}=ATLAS.items[code]
  return {...R.create(id,code,...at(x,y),(angle+turn)%360,0,options),version,sha256}
 }
 const setOptions=code=>code===four?{roadWidthMm:7200,widthMm:3000,signals:true}:{}
 const drop=(objects,x,y,code=four,turn=0)=>{
  const before=structuredClone(objects),{entry,issue}=S.snap(objects,item('set',code,x,y,setOptions(code),turn))
  if(issue)return {issue}
  const plan=S.plan(objects,entry,{fresh})
  assert.deepEqual(objects,before)
  if(plan.issue)return plan
  assert.equal(piled(plan.objects),null,`${code} at ${x},${y}`)
  accounted(objects,plan)
  // Every result can be saved and opened again.
  assert.deepEqual(AtlasScene.decode({...ATLAS.scene,objects:plan.objects}).objects.map(o=>o.instanceId),plan.objects.map(o=>o.instanceId))
  return {...plan,place:back(plan.entry.position)}
 }
 const move=(objects,x,y)=>{
  const origin=objects.find(o=>o.instanceId==='set'),others=objects.filter(o=>o!==origin)
  const {entry,issue}=S.snap(others,{...origin,position:[...at(x,y),0]},{origin})
  if(issue)return {issue}
  const plan=S.plan(objects,entry,{origin,ids:new Set(['set']),fresh,slack:1000})
  if(!plan.issue){
   assert.equal(piled(plan.objects),null,`to ${x},${y}`)
   accounted(objects,plan)
  }
  return plan.issue?plan:{...plan,place:back(plan.entry.position)}
 }
 // The strip a list of streets or sidewalks covers along the drawing's own x.
 const runs=(objects,code,y)=>objects.filter(o=>o.code===code&&Math.abs(back(o.position)[1]-y)<2).map(o=>{
  const b=C.bounds(o),[p,q]=[back(b.slice(0,2)),back(b.slice(2))]
  return [Math.min(p[0],q[0]),Math.max(p[0],q[0])]
 }).sort((a,b)=>a[0]-b[0])
 const joined=list=>list.reduce((sum,[a,b])=>{
  const last=sum.at(-1)
  if(last&&Math.abs(last[1]-a)<=1)last[1]=b
  else sum.push([a,b])
  return sum
 },[])
 const main=item('main',road,0,0,{repeat:12,roadWidthMm:7200,edgeLines:'left'})

 // Dropped beside the centre line, the junction moves on to it. The street
 // keeps its record and settings, and both halves meet the arms.
 {
  const {objects,place,streets}=drop([main],1234,1500)
  assert.equal(place[1],0)
  assert.ok(Math.abs(place[0]-1234)<=50)
  assert.equal(streets,1)
  assert.deepEqual(runs(objects,road,0),[[-43200,place[0]-18600],[place[0]+18600,43200]])
  for(const o of objects.filter(o=>o.code===road)){
   assert.equal(o.options.edgeLines,'left')
   assert.equal(o.rotation,angle)
  }
  assert.ok(objects.some(o=>o.instanceId==='main'))
 }
 // A little to the side still counts, further away it stands flush beside.
 assert.equal(drop([main],1234,9000).place[1],0)
 assert.equal(drop([main],0,16000).place[1],22200)
 // Near an end the whole set stays on the street or continues it, without a stub.
 for(const x of [43000,47000,60000]){
  const {objects,place}=drop([main],x,1800)
  assert.equal(place[1],0)
  const [left,right]=runs(objects,road,0)
  assert.equal(left[1],place[0]-18600)
  assert.ok(!right)
 }
 // At a crossing both streets are met, and a wider one sets the width.
 {
  const cross=item('cross',road,3000,0,{lengthMm:60000,roadWidthMm:9600},90)
  const {objects,entry,place}=drop([main,cross],8000,-5000)
  assert.deepEqual(place,[3000,0])
  assert.equal(entry.options.roadWidthMm,9600)
  assert.equal(objects.filter(o=>o.code===road).length,4)
 }
 // Two streets that cannot both be met refuse it, and nothing changes.
 assert.equal(drop([main,item('near',road,0,20000,{repeat:12})],0,3000).issue.o.code,road)
 // A building never gives way. A crossing goes around it and keeps the walk along
 // its kerbs free. Between buildings that leave no room it is refused.
 {
  const villa=(id,x,y)=>item(id,'building.villa',x,y,AtlasLots.preset('piloti')),house=villa('house',9000,0)
  const {objects,entry}=drop([house],9000,0),b=C.bounds(house)
  assert.deepEqual(C.bounds(objects.find(o=>o.instanceId==='house')),b)
  assert.deepEqual([0,1].map(i=>Math.round(Math.max(b[i]-entry.position[i],entry.position[i]-b[i+2]))-3600),[3000,3000])
  const row=[-3,-2,-1,0,1,2,3],block=row.flatMap(x=>row.map(y=>villa('v'+x+y,x*12000,y*12000)))
  assert.ok(drop(block,0,0).issue.o.code==='building.villa')
 }
 // Sidewalks end at its edge. No hairline gap, no slab narrower than 0.6 m.
 const banks=[item('n1',walk,-18000,-5100,{repeat:12}),item('n2',walk,18000,-5100,{repeat:12}),
  item('s1',walk,-18000,5100,{repeat:12,walkWidthMm:3000}),item('s2',walk,18000,5100,{repeat:12,walkWidthMm:3000})]
 const street=[main,...banks]
 {
  const {objects,place:[x],slabs}=drop(street,1234,1500)
  assert.equal(slabs,4)
  for(const y of [-5100,5100])assert.deepEqual(joined(runs(objects,walk,y)),[[-36000,x-18600],[x+18600,36000]])
  for(const o of objects)if(o.options.lengthMm)assert.ok(o.options.lengthMm>=600)
  // Pulled along, street and sidewalk stay connected on both sides.
  const {objects:pulled,place:[to]}=move(objects,x-8000,900)
  assert.ok(Math.abs(to-x+8000)<=50)
  assert.deepEqual(joined(runs(pulled,road,0)),[[-43200,to-18600],[to+18600,43200]])
  for(const y of [-5100,5100])assert.deepEqual(joined(runs(pulled,walk,y)),[[-36000,to-18600],[to+18600,36000]])
  // Pulled off or deleted, it leaves them as they were.
  const away=move(objects,x,-70000).objects
  const lifted=S.lift(objects,objects.find(o=>o.instanceId==='set'),fresh)
  assert.equal(lifted.roads,2)
  for(const list of [away,lifted.objects]){
   assert.deepEqual(runs(list,road,0),[[-43200,43200]])
   for(const y of [-5100,5100])assert.deepEqual(joined(runs(list,walk,y)),[[-36000,36000]])
  }
 }
 // Taken off a crossing, the sidewalks of both streets lie side by side again.
 {
  const slabs=[-1,1].flatMap(s=>[-1,1].flatMap(t=>[0,1,2,3,4,5,6,7].flatMap(i=>[item('x'+s+t+i,walk,t*(8100+i*3000),s*5100,{pavingGroup:'g'}),
   item('y'+s+t+i,walk,s*5100,t*(5100+i*3000),{pavingGroup:'g'},90)])))
  const {objects}=drop([main,item('cross',road,0,0,{lengthMm:60000},90),...slabs],300,300)
  const set=objects.find(o=>o.instanceId==='set')
  assert.equal(piled(S.lift(objects,set,fresh).objects.filter(o=>o.instanceId!=='set')),null)
 }
 // The other sets only cover their arms.
 for(const code of [tee,round,odd]){
  const {objects,place:[x,y]}=drop(street,1234,1500,code)
  assert.equal(y,0,code)
  assert.deepEqual(runs(objects,road,0),[[-43200,x-10800],[x+10800,43200]])
  const {objects:rest}=S.lift(objects,objects.find(o=>o.instanceId==='set'),fresh)
  assert.deepEqual(runs(rest,road,0),[[-43200,43200]],code)
  for(const y of [-5100,5100])assert.deepEqual(joined(runs(rest,walk,y)),[[-36000,36000]],code)
 }
 // A T turns until its arms meet the three streets, and gives them back.
 {
  const side=item('side',road,5000,-20000,{lengthMm:47200},90)
  const {objects,place,entry}=drop([main,side],3500,900,tee)
  assert.deepEqual(place,[5000,0])
  assert.equal((entry.rotation-angle+360)%360,180)
  const list=S.lift(objects,objects.find(o=>o.instanceId==='set'),fresh).objects
  assert.deepEqual(C.bounds(list.find(o=>o.instanceId==='side')),C.bounds(side))
 }
 // The same set twice on one spot is the one that is there. Another one next to
 // it stands edge to edge.
 {
  const [there]=drop([],0,0).objects,first={...there,instanceId:'first'}
  assert.equal(drop([first],1234,1500).issue.existing,'first')
  assert.deepEqual(drop([first],25000,1500).place,[37200,0])
  assert.equal(drop([first],25000,1500,round).place[1],0)
 }
 // Small things in the way go and are named. Lots stay underneath.
 {
  const tree=item('tree','landscape.tree',5100,-12000),far=item('far','landscape.tree',30000,-5100)
  const lot=item('lot',walk,0,12000,{repeat:6,site:true})
  const {objects,cleared}=drop([main,tree,far,lot],1200,300)
  assert.deepEqual(cleared.map(o=>o.instanceId),['tree'])
  assert.ok(objects.some(o=>o.instanceId==='far')&&objects.some(o=>o.instanceId==='lot'))
 }
 // A drawing that already overlaps can be edited, as long as it gets no worse.
 {
  const [there]=drop([],0,0).objects,old=[{...there,position:[...at(0,2000),0]},main]
  assert.ok(piled(old))
  assert.equal(C.check(old,old[0],{...old[0],options:{...old[0].options,crossingMode:'scramble'}}),null)
  assert.equal(C.check(old,main,{...main,ink:{line:'#123456'}}),null)
  const {objects,issue}=S.plan(old,{...old[0],position:[...at(300,2000),0]},{origin:old[0],ids:new Set(['set']),fresh,slack:1000})
  assert.ok(!issue&&objects.length===2)
 }
 // Pulled off its crossing towards two houses it does not end on the street it came
 // from. What that street lay under before it closed up again is no excuse.
 {
  const cross=item('cross',road,0,0,{repeat:12},90),villa=(id,y)=>item(id,'building.villa',42000,y,{...AtlasLots.preset('piloti'),widthMm:16000,depthMm:20000})
  const {objects}=drop([main,cross,villa('north',-20000),villa('south',20000)],0,0,round)
  for(const y of [-15000,15000])assert.equal(move(objects,40000,y).issue?.o.code,'building.villa')
 }
 // The street goes on up to the arm of the next junction when the one between them
 // leaves, by hand or for good.
 for(const code of [four,round,tee]){
  const first=drop([main],-20000,0,code),near={...first.objects.find(o=>o.instanceId==='set'),instanceId:'near'},{end}=S.shape(near)
  const pair=drop(first.objects.map(o=>o.instanceId==='set'?near:o),2*end-20000,0,code),set=pair.objects.find(o=>o.instanceId==='set')
  assert.deepEqual(pair.place,[2*end-20000,0],code+' arm to arm')
  for(const list of [S.lift(pair.objects,set,fresh)?.objects||[],move(pair.objects,2*end-20000,-70000).objects])
   assert.deepEqual(runs(list,road,0),[[-43200,-20000-end],[end-20000,43200]],code+' leaves no gap')
 }
 // A street longer than one piece closes as well, and is stored as several.
 for(const code of [four,round]){
  const long=[item('west',road,-40000,0,{lengthMm:80000}),item('east',road,40000,0,{lengthMm:80000})]
  const now=drop(long,0,0,code),set=now.objects.find(o=>o.instanceId==='set'),list=S.lift(now.objects,set,fresh)?.objects||[]
  const parts=runs(list,road,0).sort((a,b)=>a[0]-b[0])
  assert.deepEqual([parts[0][0],parts.at(-1)[1]],[-80000,80000],code)
  for(const [i,p] of parts.entries())if(i)assert.equal(p[0],parts[i-1][1],code+' leaves no gap in a long street')
 }
 // A lot runs on underneath a set. What is seen of it ends at the arms.
 for(const code of [four,tee,round,odd]){
  const lot=item('lot',walk,1000,-2000,{site:true,lengthMm:24000,walkWidthMm:18000}),{objects,entry}=drop([lot],2000,1000,code)
  assert.deepEqual(objects.map(o=>o.instanceId),['lot','set'])
  const left=AtlasPlots.split(objects).get('lot').map(p=>p.box),whole=[C.bounds(lot)]
  assert.ok(left.length,code)
  for(const box of left)for(const arm of code===four?[]:S.boxes(entry))assert.equal(span(box,arm,0)*span(box,arm,1),0,code)
  const size=list=>list.reduce((sum,b)=>sum+(b[2]-b[0])*(b[3]-b[1]),0)
  assert.ok(size(left)<size(whole)-1e6&&size(left)>1e6,code)
 }
 // The street brush follows the arms and stops where they end.
 {
  const [set]=drop([],0,0).objects,arms=S.streets([set])
  const draw=(...points)=>{
   const [first,...rest]=points.map(p=>at(...p)),state=AtlasRoadStroke.start({...main,instanceId:'new',position:[...first,0]},[set,...arms],true,{slack:600})
   for(const p of rest)AtlasRoadStroke.extend(state,p)
   return S.outside(AtlasRoadStroke.plan(state),arms,state.first)
  }
  assert.equal(arms.length,2)
  const branch=draw([500,900],[40000,-700])
  assert.deepEqual([runs(branch.roads,road,0),branch.remove],[[[18600,43600]],[]])
  assert.deepEqual(runs(draw([-30000,800],[30000,-600]).roads,road,0),[[-33600,-18600],[18600,33600]])
  assert.equal(draw([500,0],[9000,0]).roads.length,0)
  // A gap too small to be meant is closed up to the arm.
  const past=draw([23000,-15000],[23000,15000]).roads
  assert.deepEqual(runs(past.filter(o=>o.rotation%180===angle%180),road,0),[[18600,26600]])
  assert.ok(past.every(o=>!o.ink))
 }
}
// Whoever puts a set down is told when it had to step aside for a building, and
// which streets it took a part of. What merely closes up behind it is neither.
{
 const set=(code,x,y)=>({...R.create('set',code,x,y,0,0,{}),version:'1',sha256:''}),fresh=()=>'new'
 const house=R.create('house','building.house',0,0,0,0,{}),lane=(id,x,repeat)=>R.create(id,road,x,0,0,0,{repeat})
 for(const [code,x,y] of [[four,9000,3000],[tee,0,0],[round,0,0],[odd,0,0]]){
  const {entry:{position:[a,b]},aside,issue}=S.snap([house],set(code,x,y))
  assert.deepEqual([issue,aside?.instanceId,Math.hypot(a-x,b-y)>=2500],[undefined,'house',true],code)
  assert.equal(S.snap([house],set(code,-60000,3000)).aside,undefined,code)
 }
 // A small step to line up is no reason for a word.
 assert.equal(S.snap([lane('a',0,9)],set(four,1500,1800)).aside,undefined)
 const on=S.plan([lane('a',0,9)],S.snap([lane('a',0,9)],set(four,0,900)).entry,{fresh})
 assert.deepEqual([on.streets,on.slabs,on.fitted],[1,0,true])
 const free=S.plan([lane('a',0,9)],set(four,0,60000),{fresh})
 assert.deepEqual([free.streets,free.slabs,free.fitted],[0,0,false])
 // Off the street again: its two halves close up, but the set is in the open.
 const origin=on.objects.find(o=>o.instanceId==='set'),travel={origin,ids:new Set(['set']),fresh,slack:1000}
 const off=S.plan(on.objects,{...origin,position:[0,60000,0]},travel)
 assert.equal(off.objects.filter(o=>o.code===road).length,1)
 assert.deepEqual([off.streets,off.slabs,off.fitted],[0,0,false])
 // A little further along the street both ends still belong to it.
 const along=S.plan(on.objects,{...origin,position:[7200,0,0]},travel)
 assert.deepEqual([along.streets>0,along.fitted],[true,true])
}
// Whatever belongs to a crossing stands on the walk that buildings keep free.
for(const roadWidthMm of [6000,7200,9600,13200,19200])for(const widthMm of [2000,3000,6000])for(const crossingMode of ['standard','diagonal','scramble'])for(const turn of [0,90]){
 const set=R.create('set',four,0,0,turn,0,{roadWidthMm,widthMm,crossingMode,signals:true}),strips=C.crossingStrips(set)
 for(const part of AtlasGround.expand(set).parts.flatMap(p=>p.mesh?p.checks:[p]).filter(p=>/^(curb|sidewalk\.tactile|traffic_control|drainage)/.test(p.code))){
  const b=C.base(part)
  assert.ok(strips.some(s=>b[0]>=s[0]-1&&b[1]>=s[1]-1&&b[2]<=s[2]+1&&b[3]<=s[3]+1),part.code+' '+roadWidthMm+' '+crossingMode)
 }
}
// The junction of the example scene carries a whole street corner. Turning it
// on the spot leaves the trees and benches that would run into a building, and
// after four turns everything is back.
{
 const {objects}=AtlasScene.decode(ATLAS.scene),find=list=>list.find(o=>o.code===four)
 const ids=AtlasAssembly.members(objects,find(objects)),facts=list=>list.map(o=>[o.instanceId,o.rotation,o.position[0]+0,o.position[1]+0]).sort()
 let list=objects
 for(let i=1;i<=4;i++){
  const origin=find(list),plan=S.plan(list,{...origin,rotation:i*90%360},{origin,ids,fresh:()=>'new',slack:1000})
  accounted(list,plan)
  assert.deepEqual([plan.cleared.length,plan.objects.length,find(plan.objects).rotation],[0,objects.length,i*90%360])
  list=plan.objects
 }
 assert.deepEqual(facts(list),facts(objects))
}
// The crossing that a set is taken from does not hold it longer than the way to the
// next place that fits.
{
 const make=(id,code,x,y,turn,options)=>R.create(id,code,x,y,turn,0,options)
 const streets=[make('a',road,0,0,0,{lengthMm:160000}),make('b',road,0,0,90,{lengthMm:120000})]
 const set=make('set',four,0,0,0,{roadWidthMm:7200,widthMm:3000,signals:true})
 const on=S.plan(streets,S.snap(streets,set).entry,{fresh:()=>'n'+Math.random()}).objects,origin=on.find(o=>o.code===four)
 const to=x=>S.snap(on.filter(o=>o!==origin),{...origin,position:[x,0,0]},{origin})
 const next=to(16000).entry.position[0]
 assert.ok(next>20000)
 for(let x=0;x<next;x+=1000){
  const {entry,lines}=to(x)
  assert.equal(entry.position[0],x<next/2?0:next,x+' of '+next)
  if(!entry.position[0])assert.equal(new Set(lines.map(([a,b])=>a[0]===b[0])).size,2,'both streets hold it')
 }
}
// Three arms, or arms that miss each other, are laid as the streets they are made of.
{
 const make=(id,code,x,y,turn,options)=>R.create(id,code,x,y,turn,0,options)
 const lay=(objects,set)=>{
  let n=0
  const fresh=()=>'n'+ ++n,plan=S.plan(objects,S.snap(objects,set).entry,{fresh})
  assert.ok(!plan.issue,JSON.stringify(plan.issue))
  return S.unpack(plan,fresh)
 }
 const long=o=>o.options.lengthMm||7200*(o.options.repeat||1)
 for(const code of [tee,odd])for(const turn of [0,90,180,270]){
  const {objects,entries}=lay([],make('set',code,1000,-500,turn,{})),branches=code===tee?1:2
  assert.ok(objects.every(o=>o.code===road)&&objects.length===entries.length&&entries.length===1+branches)
  assert.deepEqual(entries.map(long),[42000,...Array(branches).fill(21000)])
  assert.equal(new Set(objects.map(o=>o.instanceId)).size,objects.length)
  // Every branch is joined to the street through the middle, with a rounded corner on both sides.
  const {corners}=AtlasGround.context(objects).network
  assert.equal(corners.length,2*branches,code+turn)
  // Laid across a street it only adds the branches. The street stays the same one.
  const street=make('old',road,0,0,turn%180,{lengthMm:60000}),on=lay([street],make('set',code,0,0,turn,{}))
  assert.equal(on.objects.length,1+branches)
  assert.deepEqual(on.objects[0],street)
  // A house in the way of an arm ends it in front of the house.
  const d=[[1,0],[0,1],[-1,0],[0,-1]][turn/90],house=make('house','building.house',d[0]*19000,d[1]*19000,0,{})
  const near=lay([house],make('set',code,0,0,turn,{})),main=near.entries[0]
  assert.ok(long(main)<42000&&long(main)>=21600,code+turn+' '+long(main))
  assert.equal(AtlasConstraints.check(near.objects.filter(o=>o!==main),null,main,{stroke:true}),null)
 }
}
console.log('PASS · junction sets on streets, crossings and sidewalks in four directions, moved, lifted, side by side, old overlaps and strokes')
