// node tools/test_carry.js
// What is moved makes room for itself by the rules of what is drawn.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','sizes','bearing','kits','levels','overpass','roundabout','avenue','contacts','striping','ground','slabs','junction','snapping','lots',
 'inks','extrude','facility','daylight','buildings','forecourt','access','constraints','plots','islands','assembly','cornercuts','intersections','frontage','mounts','roadjoins',
 'sidecorners','scene','strokepath','roadstroke','setfit','freespot','carry'])require('../app/'+file)
const C=AtlasConstraints,PAVING='sidewalk.paving',ROAD='road.straight'
const make=(id,code,x,y,rotation=0,options={})=>R.create(id,code,x,y,rotation,0,options)
const road=(id,x,y,rotation=0,repeat=4,options={})=>make(id,ROAD,x,y,rotation,{repeat,roadWidthMm:7200,...options})
const walk=(id,x,y,rotation=0,repeat=1,options={})=>make(id,PAVING,x,y,rotation,{repeat,walkHeightMm:150,...options})
const cells=(id,x,y,rotation,n)=>Array.from({length:n},(_,i)=>walk(id+i,x+(rotation%180?0:3000*i),y+(rotation%180?3000*i:0),rotation,1,{pavingGroup:id}))
const villa=(id,x,y,rotation=0)=>make(id,'building.villa',x,y,rotation,AtlasLots.preset('piloti'))
const tree=(id,x,y)=>make(id,'landscape.ginkgo',x,y)
const get=(list,id)=>list.find(o=>o.instanceId===id)
const freeze=o=>{if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.freeze(o);Object.values(o).forEach(freeze)}return o}
const shared=(a,b)=>Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]))
const area=o=>{const [l,t,r,b]=C.bounds(o);return (r-l)*(b-t)}

// The checks of the editor that do not need a page.
function plan(objects,before,after,ids){
 const found=AtlasAssembly.plan(objects,before,after,ids)
 if(found.message)return found
 const updates=new Map(found.changes.map(o=>[o.instanceId,o])),then=objects.map(o=>updates.get(o.instanceId)||o)
 const [lost]=AtlasSnap.lostCrossings(objects,then,true),originals=new Map(objects.map(o=>[o.instanceId,o]))
 if(lost)return {blockerId:lost.instanceId,message:'횡단보도'}
 for(const o of found.changes)if(o.code==='crossing.assembly'){
  const other=AtlasSnap.signalConflict(o,then,originals.get(o.instanceId),originals)
  if(other)return {blockerId:other.instanceId,message:'신호기'}
 }
 return AtlasMounts.surfaceIssue(objects,found.changes)||found
}
let count=0
function move(objects,id,x,y,{turn=0,...options}={}){
 freeze(objects)
 const before=get(objects,id),after={...before,position:[x,y,before.position[2]],rotation:(before.rotation+turn)%360}
 let n=0
 const found=AtlasCarry.lay(objects,before,after,AtlasAssembly.members(objects,before),{plan,fresh:()=>'new'+n++,...options})
 count++
 if(found.message)return {...found,then:objects}
 const updates=new Map(found.changes.map(o=>[o.instanceId,o])),then=(found.base||objects).map(o=>updates.get(o.instanceId)||o)
 assert.equal(new Set(then.map(o=>o.instanceId)).size,then.length,'every id once')
 assert.ok(get(then,id),'what is moved is still there')
 for(const o of then)if(o.options.mount)assert.ok(get(then,o.options.mount.id.split('/')[0]),'mounted on something that exists')
 return {...found,then}
}
const names=list=>(list||[]).map(o=>o.instanceId).sort().join()
// No sidewalk on another one or along a street, whatever was cut.
function clean(objects,label){
 const ground=objects.filter(o=>o.code===ROAD||o.code===PAVING&&!o.options.site)
 ground.forEach((a,i)=>ground.slice(0,i).forEach(b=>{
  if(a.rotation%180!==b.rotation%180&&(a.code===ROAD||b.code===ROAD))return
  assert.ok(shared(C.bounds(a),C.bounds(b))<100,label+': '+a.instanceId+' on '+b.instanceId)
 }))
}

// Where there is room nothing else happens, and the plan is passed on as it is.
const plain=move([road('w',0,0),tree('a',0,9000)],'w',0,-9000)
assert.equal(plain.base,undefined)
assert.equal(plain.changes.length,1)

// A street takes the place of what is small. A house and a street stay.
{
 const {then,cleared,lost}=move([road('t',0,40000,0,4),tree('a',2000,500),tree('b',9000,-1000),tree('c',0,9000),make('d','street_furniture.bench',-6000,0)],'t',0,0)
 assert.equal(names(cleared),'a,b,d')
 assert.equal(names(lost),'a,b,d')
 assert.equal(names(then),'c,t')
 const house=move([road('t',0,40000),villa('h',0,0),tree('a',9000,0)],'t',0,0)
 assert.equal(house.blockerId,'h')
 assert.match(house.message,/건물/)
 assert.equal(move([road('t',0,40000),road('w',0,0)],'t',2000,1000).blockerId,'w')
 assert.equal(move([road('t',0,40000),tree('a',0,0)],'t',0,0,{fixed:o=>o.instanceId==='a'}).blockerId,'a','an own drawing is not thrown away')
}
// A street with sidewalks and trees across another one of the same kind.
{
 const quarter=[road('w',0,0,0,4),walk('w1',0,5100,0,9),walk('w2',0,-5100,0,9),
  road('t',0,60000,90,4),walk('t1',5100,60000,90,9),walk('t2',-5100,60000,90,9),tree('near',5100,60000),tree('far',5100,71000)]
 const {then,cleared,slabs,changes}=move(quarter,'t',0,0)
 clean(then,'crossroads')
 assert.equal(names(cleared),'near','only the tree that would stand in the other street goes')
 assert.equal(slabs,2)
 assert.deepEqual(get(then,'far').position,[5100,11000,0])
 for(const id of ['w','w1','w2'])assert.equal(get(then,id),get(quarter,id),'the street that is crossed stays as it is')
 // On each side of the crossing the sidewalk ends at the one that was there.
 const left=changes.filter(o=>o.code===PAVING)
 assert.equal(left.reduce((sum,o)=>sum+area(o),0),4*(13500-6600)*3000)
 for(const o of left)assert.ok(Math.abs(o.position[1])>6600)
 // Everywhere else along the street the result is just as tidy.
 for(let x=-12000;x<=12000;x+=1500)for(let y=-9000;y<=9000;y+=4500){
  const some=move(quarter,'t',x,y)
  if(!some.message)clean(some.then,'crossroads '+[x,y])
 }
}
// Crossings slide out of the junction along their own street, the one that is
// there as well as the one that comes along. Without room they go.
{
 const zebra=(id,x,y,rotation)=>make(id,'crossing.assembly',x,y,rotation,{roadWidthMm:7200,widthMm:4000})
 const there=move([road('w',0,0,0,8),zebra('z',1000,0,0),road('t',0,40000,90,3)],'t',0,0)
 assert.deepEqual(there.shifted.map(([a,b])=>[a.position,b.position]),[[[1000,0,0],[11600,0,0]]])
 assert.equal(there.cleared.length,0)
 const along=move([road('w',0,0,0,8),road('t',0,40000,90,4),zebra('z',0,40000,90)],'t',0,0)
 assert.deepEqual(get(along.then,'z').position,[0,11600,0])
 const none=move([road('w',0,0,0,2),zebra('z',1000,0,0),road('t',0,40000,90,3)],'t',0,0)
 assert.equal(names(none.cleared),'z')
 // Two streets put end to end. Their crossings stay, and the one that comes
 // along makes way, for signals and dropped kerbs as well as for its band.
 let slid=0
 for(const turn of [0,90])for(const room of [1900,3200,5000])for(const widthMm of [3000,4000,8000]){
  const gap=Math.max(room,widthMm/2+400),at=(n,far=0)=>turn?[far,n]:[n,far],cross=(id,n,far)=>({...zebra(id,...at(n,far),turn),options:{roadWidthMm:7200,widthMm,signals:true}})
  const start=[road('a',...at(-10800,30000),turn,3),cross('p',-gap,30000),road('b',...at(10800),turn,3),cross('q',gap,0)]
  const met=move(start,'a',...at(-10800)),p=get(met.then,'p'),q=get(met.then,'q'),said='end to end '+[turn,gap,widthMm]
  assert.ok(!met.message&&p&&q,said+' '+met.message)
  assert.equal((met.cleared||[]).length,0,said)
  assert.deepEqual(q.position,get(start,'q').position,said)
  assert.equal(p.position[turn?0:1],0,said)
  assert.equal(AtlasSnap.crossingTaken(p,met.then.filter(o=>o!==p)),null,said)
  for(const o of [p,q])assert.deepEqual(AtlasSnap.crossingFit(o,met.then).position,o.position,said)
  slid+=Number(p.position[turn?1:0]!==-gap)
 }
 assert.equal(slid,12,'the others had room enough')
}
// Off the grid as well a cut sidewalk meets the kerb of the street, and everything
// that is left of it can be saved and opened again.
for(const turn of [0,90])for(const reach of [1177,1823.5,2501,2999]){
 const at=(x,y)=>turn?[y,x]:[x,y],bounds=o=>{const b=C.bounds(o);return turn?[b[1],b[0],b[3],b[2]]:b}
 const {then}=move([walk('w',...at(1033.5,5117.5),turn,7),road('t',...at(0,-30000),turn,6)],'t',...at(-407,5117.5+1500-reach-3600))
 const kerb=bounds(get(then,'t'))[3],left=then.filter(o=>o.code===PAVING),said='off the grid '+[turn,reach]
 assert.ok(left.length&&left.every(o=>Math.abs(bounds(o)[1]-kerb)<=1&&Math.abs(bounds(o)[3]-6617.5)<=1),said)
 assert.equal(left.reduce((sum,o)=>sum+bounds(o)[2]-bounds(o)[0],0),21000,said)
 const size=o=>[o.lengthMm,o.walkWidthMm]
 for(const {options} of left)assert.deepEqual(size(AtlasGround.read(PAVING,options)),size(options),said)
}
// A sidewalk that is moved across a street does not end a hand's breadth behind it,
// and a street that is moved over the end of one leaves no crumb of it either.
for(const turn of [0,90])for(const past of [150,600,990,1000,2400])for(const cell of [false,true])for(const back of [1,-1]){
 const at=(x,y)=>turn?[y,x]:[x,y],bounds=o=>{const b=C.bounds(o);return turn?[b[1],b[0],b[3],b[2]]:b},said='behind the street '+[turn,past,cell,back]
 const line=x=>cell?Array.from({length:6},(_,i)=>walk('w'+i,...at(x+back*(3000*i-7500),0),turn,1,{pavingGroup:'w'})):[walk('w0',...at(x,0),turn,6)]
 const over=(list,s)=>list.filter(o=>o.code===PAVING).map(bounds).flatMap(b=>[[b[0],Math.min(b[2],s[0])],[Math.max(b[0],s[2]),b[2]]]).filter(([a,z])=>z-a>10)
 const x=back*(3600+past-9000)
 const strip=[...line(x+back*-30000),road('s',...at(0,0),turn+90,4)],lead=get(strip,'w0')
 const seen=[move(strip,'w0',...lead.position.map((n,i)=>n+(i===(turn?1:0)?back*30000:0))),
  move([...line(x),road('s',...at(back*30000,0),turn+90,4)],'s',...at(0,0))]
 for(const [i,met] of seen.entries()){
  const s=bounds(get(met.then,'s')),parts=over(met.then,s),length=parts.reduce((sum,[a,z])=>sum+z-a,0)
  assert.ok(!met.message&&parts.every(([a,z])=>z-a>=1000||parts.some(([b,y])=>b!==a&&(Math.abs(b-z)<1||Math.abs(y-a)<1))),said+' '+i+JSON.stringify(parts))
  assert.equal(length,18000-7200-(past<1000?past:0),said+' '+i)
 }
}
// A sidewalk in the hand ends at the ones it meets. What the street, a house or
// another sidewalk takes is told by its share, and the rest stays together.
{
 const over=move([walk('a',0,0,0,8),walk('t',0,20000,90,8)],'t',0,0)
 clean(over.then,'a strip over a strip')
 assert.equal(over.kept,.875)
 assert.equal(new Set(over.changes.map(o=>o.options.pavingGroup)).size,1)
 assert.ok(over.changes[0].options.pavingGroup,'both halves move together from now on')
 // The street in between stays open, no matter that both of its sidewalks cut.
 const street=move([road('w',0,0),walk('w1',0,5100,0,9),walk('w2',0,-5100,0,9),walk('t',0,40000,90,9)],'t',0,0)
 clean(street.then,'a strip over a street')
 assert.ok(street.changes.every(o=>Math.abs(o.position[1])>6600))
 // The cell under the hand is gone. The next one goes on in its name.
 const group=move([walk('a',0,0,0,8),...cells('g',0,20000,90,5)],'g2',0,0)
 assert.equal(group.changes.length,4)
 assert.equal(names(group.changes),'g0,g2,g3,g4')
 assert.equal(group.cleared.length,0)
 assert.equal(group.slabs,1)
 clean(group.then,'a row of cells')
 const line=move([walk('a',0,0,0,6),walk('t',0,20000,0,6)],'t',6000,0)
 assert.equal(line.kept,2/6)
 // On request it does not lose any ground.
 assert.equal(move([walk('a',0,0,0,6),walk('t',0,20000,0,6)],'t',6000,0,{cuts:()=>false}).blockerId,'a')
 // Altogether under a street or on a strip nothing would be left of it.
 assert.equal(move([walk('a',0,0,0,8),walk('t',0,20000,0,2)],'t',0,0).blockerId,'a')
 assert.equal(move([road('w',0,0,0,4),walk('t',0,20000,90,2)],'t',0,0).blockerId,'t')
}
// Parts in the paving stay with it as long as their tile does.
{
 const strip=walk('t',0,20000,90,8),host=AtlasGround.attach(strip,AtlasGround.context([strip]))
 const line=(id,y)=>{
  const o=make(id,'sidewalk.tactile.line',0,0),mount=AtlasMounts.contact(o.code,host,[0,y,150],45,[strip],0)
  return {...o,...AtlasMounts.pose(o.code,mount,host,null,o.options),options:{...o.options,mount}}
 }
 const parts=[line('end',30350),line('middle',20150)]
 const {then,cleared}=move([walk('a',0,0,0,8),strip,...parts],'t',0,0)
 assert.equal(names(cleared),'middle')
 const end=get(then,'end')
 assert.ok(end&&get(then,end.options.mount.id))
}
// The ground of a lot runs on under a street. The trees on it do not.
{
 const lot=[0,1,2].flatMap(j=>[0,1,2].map(i=>walk('l'+i+j,3000*i,40000+3000*j,0,1,{site:true,pavingGroup:'lot'})))
 const {then,cleared,changes}=move([road('w',0,0),...lot,tree('a',1000,41000),tree('b',5000,46000)],'l00',0,0)
 assert.equal(names(cleared),'a')
 assert.equal(changes.length,10)
 assert.deepEqual(get(then,'b').position,[5000,6000,0])
 const house=move([road('w',0,0),...lot,villa('h',3000,43000)],'l00',0,0)
 assert.ok(house.message&&!house.base,'a house on it does not go into the street')
}
// A house takes the place of a tree, but not of a street or another house.
assert.equal(names(move([villa('t',0,40000),tree('a',0,0),make('b','utility.pole',2000,1000)],'t',0,0).cleared),'a,b')
assert.equal(move([villa('t',0,40000),villa('h',0,0)],'t',0,0).blockerId,'h')
assert.equal(move([villa('t',0,40000),road('w',0,0)],'t',0,0).blockerId,'w')
// Turned about its middle a street follows the same rules.
{
 const turned=move([road('t',0,0,0,4),walk('t1',0,5100,0,9),road('w',0,12000,0,4),tree('a',-300,-9000)],'t',0,0,{turn:90})
 assert.ok(!turned.message)
 assert.equal(names(turned.cleared),'a')
 clean(turned.then,'turned')
}
// A street that comes to run along a sidewalk takes its edge, also when it lay across it
// before the turn. The share it covered then was allowed and does not count.
for(const x of [4000,5000]){
 const {then}=move([walk('w',0,0,90,6),road('t',x,0,0,1,{lengthMm:20000})],'t',x,0,{turn:90})
 clean(then,'turned beside a sidewalk')
 assert.deepEqual(then.filter(o=>o.code===PAVING).map(C.bounds),[[-1500,-9000,x-3600,9000]])
}
// The corners of the square around a roundabout are open ground, and what is cut there
// stays.
{
 const strip=(id,x,y,lengthMm,walkWidthMm,pavingGroup)=>walk(id,x,y,0,1,{lengthMm,walkWidthMm,pavingGroup})
 const ring=make('ring','road.intersection.roundabout',0,0,0,{ring:'small'}),walks=[strip('near',-10000,22000,6000,5000,'a'),strip('far',17500,22000,21000,5000,'a'),strip('inner',-10000,18000,6000,3000,'b')]
 for(const rings of [[],[ring]]){
  const {then}=move([...rings,...walks],'far',17500,19000)
  assert.deepEqual(C.bounds(get(then,'near')||walks[2]),[-13000,19500,-7000,21500],'what is left of the strip behind the other one')
 }
}
// A footbridge that has to slide on to the next street spans that one. A crossing on a
// street that takes another width follows as before.
{
 const start=[road('c',30000,0,0,1,{lengthMm:40000}),road('a',0,0,90,1,{lengthMm:12000}),road('b',30000,-26000,90,1,{lengthMm:40000,roadWidthMm:13200}),
  make('bridge',AtlasOverpass.code,0,0,90,{widthMm:3000,roadWidthMm:7200,stairWidthMm:1900,stairA:'right',stairB:'right'})]
 const {then}=move(start,'a',30000,0),bridge=get(then,'bridge')
 assert.ok(bridge.position[1]<-6000,'on the wider street')
 assert.equal(bridge.options.roadWidthMm,13200)
 assert.equal(AtlasOverpass.issue(bridge,then),undefined)
}
// Whatever lies about, the drawing stays in order and no house or street is lost.
// A street goes towards a house, and its sidewalk gets narrower in front of it. No
// bare patch stays beside the house, wherever it stands between the slabs, and the
// kerb is only left out where a dropped one is really drawn.
for(const turn of [0,90,180,270])for(let x=-1400;x<1600;x+=350)for(const by of [600,1000,1300,1500,1900]){
 const spin=o=>({...o,position:[...R.rot(o.position,turn).slice(0,2),o.position[2]],rotation:(o.rotation+turn)%360})
 const b=C.bounds(villa('h',0,0,180)),objects=[road('w',0,0,0,8),...cells('s',-16500,5100,0,12),villa('h',x,6600-b[1],180)].map(spin)
 const {then,message}=move(objects,'w',...R.rot([0,by,0],turn)),label=[turn,x,by].join(' ')
 assert.ok(!message,label+message)
 clean(then,label)
 const strip=[1,-1].map(n=>R.rot([n*18000,n>0?6600+by:3600+by,0],turn)),all=[0,1].map(i=>Math.min(strip[0][i],strip[1][i])).concat([0,1].map(i=>Math.max(strip[0][i],strip[1][i])))
 const walks=then.filter(o=>o.code===PAVING),free=36000*3000-shared(C.bounds(get(then,'h')),all)
 assert.ok(Math.abs(walks.reduce((sum,o)=>sum+area(o),0)-free)<1e4,label+' leaves '+(free-walks.reduce((sum,o)=>sum+area(o),0))/1e6+' m2 bare')
 assert.ok(walks.every(o=>o.options.pavingGroup==='s'),label)
 const {entries,paving}=AtlasGround.context(then),{ramp}=entries.get('h'),cuts=[...paving.values()].flat().some(c=>c.cuts.length)
 assert.equal(cuts,!!ramp,label+' kerb')
 assert.equal(!!ramp,3000-by>=1800,label+' dropped kerb')
}
// The same for a crossing: its kerb is only lowered where there is room for the slope.
for(const [deep,cuts] of [[1500,0],[1700,0],[1800,1],[3000,1]]){
 const beside=make('s',PAVING,0,3600+deep/2,90,{lengthMm:deep,walkWidthMm:12000}),cross=make('c','crossing.assembly',0,0,0,{widthMm:3000,roadWidthMm:7200})
 const {paving,crossings}=AtlasGround.context([road('w',0,0),beside,cross])
 assert.equal(paving.get('s')[0].cuts.length,cuts,deep+' deep')
 assert.equal(!!AtlasGround.landing({...cross,landings:crossings.get('c')},1),!!cuts,deep+' deep')
}
// Somebody on a sidewalk that is pulled along under a footbridge does not take the
// bridge away. Who would stand in its stairs goes, the others come along.
{
 const O=AtlasOverpass,bridge=make('bridge',O.code,0,0,0,{widthMm:3000,roadWidthMm:7200,stairWidthMm:1500,stairA:'right',stairB:'right'})
 let gone=0
 for(const code of ['people.standing','landscape.sapling','street_furniture.bench'])for(const by of [500,1500,2000,3000,6000,9000]){
  const things=[-10000,-6000,-2000,2000,6000,10000].map((x,i)=>({...make('p'+i,code,x,5100),position:[x,5100,150]})).filter(o=>!C.inBridge(bridge,o))
  const objects=[make('w',ROAD,0,0,0,{lengthMm:60000,roadWidthMm:7200}),walk('s',0,5100,0,20),walk('n',0,-5100,0,20),bridge,...things]
  const {then}=move(objects,'s',by,5100),now=get(then,'bridge')
  assert.ok(now,code+' '+by+': the bridge stays')
  assert.deepEqual(now.position,bridge.position)
  const left=then.filter(o=>o.code===code)
  assert.ok(left.every(o=>!C.inBridge(now,o)),'nobody stands in its stairs')
  assert.ok(left.length>=things.length-2,left.length+' of '+things.length)
  gone+=things.length-left.length
 }
 assert.ok(gone>0,'the case with somebody in the stairs has come up')
}
let seed=7
const random=()=>(seed=seed*16807%2147483647)/2147483647,pick=list=>list[Math.floor(random()*list.length)],at=n=>Math.round((random()*2-1)*n/100)*100
let placed=0,refused=0
for(let round=0;round<400;round++){
 const objects=[road('w',0,0,0,6)]
 const add=o=>{if(!C.check(objects,null,o)&&!C.roadsideIssue(objects,[o]))objects.push(o)}
 add(road('v',at(9000),0,90,5))
 for(const [i,y] of [5100,-5100].entries())if(random()<.7)add(walk('w'+i,at(6000),y,0,pick([4,7,9])))
 for(let i=0;i<4;i++)add(villa('h'+i,at(26000),at(26000),pick([0,90,180,270])))
 for(let i=0;i<7;i++)add(pick([tree,(id,x,y)=>make(id,'street_furniture.bench',x,y),(id,x,y)=>make(id,'utility.pole',x,y)])('s'+i,at(24000),at(24000)))
 for(let i=0;i<3;i++)add(walk('f'+i,at(24000),at(24000),pick([0,90]),pick([3,5,8])))
 clean(objects,'round '+round)
 const free=[[road('t',0,90000,pick([0,90]),pick([2,3,5]))],[walk('t',0,90000,pick([0,90]),pick([4,8]))],cells('t',0,90000,pick([0,90]),6),[villa('t',0,90000)]]
 const kind=pick(free),id=kind.length>1?'t2':'t'
 if(kind[0].code===ROAD&&random()<.6)kind.push(walk('t1',kind[0].rotation?5100:0,90000+(kind[0].rotation?0:5100),kind[0].rotation,5),tree('t9',kind[0].rotation?5100:3000,90000+(kind[0].rotation?3000:5100)))
 const all=objects.concat(kind),{then,message,cleared=[]}=move(all,id,at(20000),at(20000),{turn:pick([0,0,90])})
 if(message){refused++;assert.equal(then,all);continue}
 placed++
 clean(then,'round '+round)
 for(const o of all)if(o.code===ROAD||C.isBuilding(o))assert.ok(get(then,o.instanceId),'round '+round+' lost '+o.instanceId)
 for(const o of cleared)assert.ok(o.code!==ROAD&&!C.isBuilding(o))
 for(const o of objects)if(o.code!==PAVING&&!names(cleared).includes(o.instanceId))assert.deepEqual(get(then,o.instanceId),o)
}
assert.ok(placed>200&&refused>20,placed+' placed, '+refused+' refused')
console.log('PASS · '+count+' moves: small things go, crossings slide, sidewalks are cut and stay together, houses and streets stay')
