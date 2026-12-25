// node tools/test_leftovers.js
// Small things that an edit left behind: a hole where a junction stood between two
// others, the stub of a street inside another one, a crossing on the wrong street,
// stairs on a bench, somebody in the air, a tree on the asphalt.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','sizes','bearing','kits','levels','overpass','streams','roundabout','avenue','contacts','striping','ground','slabs','junction','snapping','lots',
 'inks','extrude','facility','suncast','daylight','civic','civicplans','buildings','forecourt','access','constraints','plots','terraces','islands','assembly','cornercuts','intersections','frontage','mounts','roadjoins','bendwalks',
 'sidecorners','paving','handles','alignment','scene','strokepath','roadstroke','walkstroke','setfit','streetruns','freespot','streamplan','history'])require('../app/'+file)
const O=AtlasOverpass,G=AtlasGround,C=AtlasConstraints,S=AtlasSetFit
const ROAD='road.straight',WALK='sidewalk.paving',FOUR='road.intersection.four_way',TEE='road.intersection.three_way',RING='road.intersection.roundabout'
const item=(id,code,[x,y,z=0],rotation=0,options={})=>{
 const {version,sha256}=ATLAS.items[code]
 return {...R.create(id,code,x,y,rotation,z,options),version,sha256}
}
let made=0
const fresh=()=>'new-'+ ++made
const roads=list=>list.filter(o=>o.code===ROAD)
const place=(objects,entry)=>{
 const plan=S.plan(objects,entry,{fresh,slack:1000})
 assert.ok(plan.objects,plan.issue?.message)
 return plan
}

// The middle one of three junctions in a row: neither neighbour has a street there
// that could run on, so a new one is laid, no wider than the narrower arm.
for(const [codes,widths] of [[[FOUR,FOUR,FOUR],[7200,7200,7200]],[[FOUR,FOUR,FOUR],[7200,13200,13200]],[[FOUR,FOUR,FOUR],[13200,7200,7200]]])for(const turn of [0,90]){
 const set=(i,x)=>item('set'+i,codes[i],turn?[0,x]:[x,0],0,{roadWidthMm:widths[i]}),end=o=>S.shape(o).end
 const e=codes.map((_,i)=>end(set(i,0))),row=[set(0,0),set(1,e[0]+e[1]),set(2,e[0]+2*e[1]+e[2])]
 const plan=S.lift(row,row[1],fresh),[street,...more]=roads(plan.objects.filter(o=>o.rotation%180===turn))
 assert.ok(street&&!more.length,'one street between the two')
 const b=C.bounds(street)
 assert.deepEqual([b[turn?1:0],b[turn?3:2]],[e[0],e[0]+2*e[1]],'from arm to arm')
 assert.equal(street.options.roadWidthMm,Math.min(widths[0],widths[2]))
 assert.deepEqual(plan.removed,[],'nothing is called gone that was not there')
 // Moved away it leaves the same street.
 const to={...row[1],position:row[1].position.map((n,i)=>i===(turn?0:1)?n+90000:n)},moved=S.plan(row,to,{origin:row[1],fresh,slack:1000})
 assert.deepEqual(roads(moved.objects).map(o=>[o.position,o.options.lengthMm,o.options.roadWidthMm]),[[street.position,street.options.lengthMm,street.options.roadWidthMm]])
 // The outer one takes nothing along.
 assert.equal(roads(S.lift(row,row[2],fresh)?.objects||[]).length,0)
}

// A side street ends inside the street it joins. Cut there by a junction, nothing
// of it stays behind on that street.
{
 const main=item('main',ROAD,[-1850,7700],0,{roadWidthMm:13200,lengthMm:46900}),side=item('side',ROAD,[18000,-5150],90,{roadWidthMm:7200,lengthMm:38900})
 assert.deepEqual(roads(place([main,side],item('set',FOUR,[18000,-17500])).objects).map(o=>o.instanceId),['main'])
 // One that goes on beyond it keeps that part.
 const long={...side,position:[18000,5150,0],options:{...side.options,lengthMm:59500}}
 assert.equal(roads(place([main,long],item('set',FOUR,[18000,-17500])).objects).length,2)
}
// And a crossing never changes over to a street that only crosses there.
{
 const main=item('main',ROAD,[11200,-6900],0,{roadWidthMm:7200,lengthMm:19400}),side=item('side',ROAD,[17300,-23100],270,{roadWidthMm:7200,lengthMm:39600})
 const plan=place([main,side,item('cross','crossing.assembly',[17300,-20100],270,{roadWidthMm:7200})],item('set',TEE,[17300,-21300],270))
 const cross=plan.objects.find(o=>o.instanceId==='cross'),host=roads(plan.objects).find(o=>o.instanceId==='side')
 assert.ok(cross&&host)
 const [a,b]=[C.bounds(cross),C.bounds(host)]
 assert.ok(a.every((n,i)=>i<2?n>=b[i]-1:n<=b[i]+1),'on its own street: '+a+' in '+b)
}

// A wide bridge loses its lifts. The second stairs only come where there is room.
for(const [thing,x] of [['street_furniture.bench',11000],['landscape.zelkova',9000],['street_furniture.bench',null]])for(const side of [-1,1]){
 const street=item('road',ROAD,[0,0],0,{lengthMm:60000,roadWidthMm:7200})
 const walk=(s,mm)=>item('w'+s,WALK,[0,s*(3600+mm/2)],0,{repeat:12,walkWidthMm:mm,walkHeightMm:150})
 const wide=[street,walk(-1,4500),walk(1,4500)],spot=O.fit(item('bridge',O.code,[0,0],0,{widthMm:4500,roadWidthMm:7200,lift:true}),wide,100,9000)
 const bridge={...item('bridge',O.code,[0,0]),position:spot.position,rotation:spot.rotation,options:spot.options}
 assert.ok(bridge.options.liftA&&bridge.options.liftB)
 const things=x===null?[]:[-1,1].map(d=>item('t'+d,thing,[d*x,side*5100,150])).filter(o=>!C.inBridge(bridge,o))
 const list=[street,walk(-1,3000),walk(1,3000),...things,bridge]
 O.refresh(list)
 const now=list.find(o=>o.instanceId==='bridge')
 assert.ok(!now.options.liftA&&!now.options.liftB,'too narrow for a lift')
 assert.equal(!!now.options.oneWay,things.length>0)
 for(const o of things)assert.ok(!C.inBridge(now,o),o.code+' stands in the stairs')
 // The saved file keeps it, and it goes once there is room.
 assert.equal(!!AtlasScene.decode(JSON.parse(JSON.stringify({...ATLAS.scene,objects:list}))).objects.at(-1).options.oneWay,things.length>0)
 const free=list.filter(o=>!things.includes(o))
 O.refresh(free)
 assert.ok(!free.at(-1).options.oneWay)
}

// A street in the free ground beside a bridge is no reason to turn its stairs, nor to
// take a lamp away, even where the other way would be the better one. Only a street
// that comes to the stairs is.
{
 const street=item('road',ROAD,[0,0],0,{lengthMm:80000,roadWidthMm:13200}),walk=s=>item('w'+s,WALK,[0,s*8100],0,{repeat:12,walkWidthMm:3000,walkHeightMm:150})
 const bridge=item('bridge',O.code,[0,0],0,{widthMm:3000,roadWidthMm:13200,stairWidthMm:1500,stairA:'right',stairB:'right'})
 const lamps=[[9000,7400],[-12000,7400],[-9000,7400]].map(([x,y],i)=>item('lamp'+i,'street_furniture.streetlight',[x,y,150]))
 for(const things of [lamps.slice(0,1),lamps])for(const turn of ['left','right']){
  const now={...bridge,options:{...bridge.options,stairA:turn,stairB:turn}},before=[street,walk(-1),walk(1),...things,now]
  const near=item('new',ROAD,[0,20000],0,{lengthMm:23000}),way=O.giveWay(before,before.concat(near),[C.bounds(near)])
  assert.deepEqual([way.moved,way.lost,way.cleared],[[],[],[]].map(l=>l),turn+' '+things.length)
  assert.deepEqual(way.objects,before.concat(near))
  // Right through the stairs.
  const through=item('new',ROAD,[turn==='left'?-9000:9000,20000],90,{lengthMm:40000}),room=O.giveWay(before,before.concat(through),[C.bounds(through)])
  assert.ok(room.moved.length+room.lost.length,'it makes way for a street through its stairs')
 }
}

// Behind a sidewalk that takes the whole width of a lot nobody is pushed off that lot.
{
 const objects=[item('lot',WALK,[-2900,-7300],0,{repeat:5,walkHeightMm:150,site:true,pavingGroup:'lot'}),item('man','people.standing',[-6880,-6800,150]),
  item('walk',WALK,[-5727,-9800],0,{repeat:1,walkHeightMm:150,walkWidthMm:4100,pavingGroup:'walk'})]
 const wider=mm=>AtlasPaving.planWidth(objects,objects[2],{...objects[2],options:{...objects[2].options,walkWidthMm:mm}})
 assert.ok(!wider(12000).changes.some(o=>o.instanceId==='man'),'he stands on the walk then')
 // With room left on the lot he steps back as before.
 assert.ok(wider(4900).changes.some(o=>o.instanceId==='man'&&o.position[1]>-6800))
}

// How round a corner is also depends on a stream beside it. In a narrower street
// that corner reaches the bridge, so the street says no.
{
 const side=item('side',ROAD,[-1800,-15500],270,{roadWidthMm:7200,lengthMm:23200}),main=item('main',ROAD,[4300,-12000],0,{roadWidthMm:16200,lengthMm:39600})
 const bridge=item('bridge',O.code,[-9900,-12000],0,{widthMm:3000,roadWidthMm:16200,stairWidthMm:3000,stairA:'left',stairB:'left'})
 const objects=[side,main,item('stream','water.stream',[16800,-35100],180,{depthMm:24000,walk:'stones'}),bridge]
 const narrow=mm=>{
  const plan=C.planWidth(objects,main,{...main,options:{...main.options,roadWidthMm:mm}}),now=new Map(plan.changes.map(o=>[o.instanceId,o]))
  return AtlasSnap.lostCrossings(objects,objects.map(o=>now.get(o.instanceId)||o),true).map(o=>o.instanceId)
 }
 assert.deepEqual(narrow(12700),['bridge'])
 assert.deepEqual(narrow(17000),[])
}

// A sidewalk drawn over an island that stands on its own leaves it its ground. On a
// street the island is no concern of the sidewalk.
{
 const island=item('island','road.island',[9900,13550],180)
 const draw=objects=>{
  const state=AtlasWalkStroke.start(objects,item('new',WALK,[10200,22500],90,{walkHeightMm:150}),[10200,22500],{slack:1700})
  for(let k=1;k<=24;k++){AtlasWalkStroke.extend(state,[10200,22500-1000*k]);AtlasWalkStroke.plan(state)}
  return AtlasWalkStroke.plan(state)
 }
 const {tiles,skipped}=draw([island]),b=C.bounds(island)
 assert.ok(tiles.length>5)
 assert.ok(tiles.every(t=>!AtlasPlots.meet(C.bounds(t),b)),'no slab under the island')
 assert.deepEqual([...new Set(skipped.map(s=>s.id))],['island'])
 const street=item('road',ROAD,[9900,13550],0,{lengthMm:30000,roadWidthMm:13200})
 assert.deepEqual(draw([street,island]).skipped,[])
}

// A roundabout takes ground from a raised lot, and the narrow rest behind it goes
// too. What grew there comes down, and is up again when the lot is whole.
{
 const ring=(x,y)=>item('ring',RING,[x,y],0,{ring:'double',roadWidthMm:13200})
 const lot=item('lot',WALK,[8600,-20000],0,{repeat:5,walkHeightMm:5500,site:true,pavingGroup:'lot'}),hedge=item('hedge','landscape.hedge',[10650,-21300,5500])
 const move=(from,to,z)=>{
  const list=[to,lot,{...hedge,position:[hedge.position[0],hedge.position[1],z]}]
  G.settleMany(list,[from,to])
  return list[2].position[2]
 }
 assert.equal(move(ring(13000,18100),ring(10000,18100),5500),0)
 assert.equal(move(ring(10000,18100),ring(13000,19100),0),5500)
}

// The middle one of three moved a little aside: the new street never runs through it,
// is no wider than the arms it takes the place of, and is not counted as one that went.
{
 const IRR='road.intersection.irregular',meet=(a,b)=>Math.min(a[2],b[2])-Math.max(a[0],b[0])>10&&Math.min(a[3],b[3])-Math.max(a[1],b[1])>10
 let laid=0
 for(const [code,options] of [[FOUR,{roadWidthMm:7200}],[IRR,{}],[RING,{ring:'single',roadWidthMm:7200}]])for(const wide of [7200,13200]){
  const set=(id,kind,x,more)=>item(id,kind,[x,0],0,more),e=S.shape(set('a',FOUR,0,{roadWidthMm:wide})).end,m=S.shape(set('b',code,0,options)).end
  const row=[set('a',FOUR,0,{roadWidthMm:wide}),set('b',code,e+m,options),set('c',FOUR,2*(e+m),{roadWidthMm:wide})]
  for(const by of [-10000,1000,2000,3000,5000,8000,15000,20000,90000]){
   const plan=S.plan(row,{...row[1],position:[e+m,by,0]},{origin:row[1],fresh,slack:1000})
   if(!plan.objects)continue
   const now=plan.objects.find(o=>o.instanceId==='b')
   for(const street of roads(plan.objects)){
    laid++
    assert.ok(!S.boxes(now).some(b=>meet(b,C.bounds(street))),code+' '+by+': a street through the junction')
    assert.ok(street.options.roadWidthMm<=7200,'as wide as the arms were')
   }
  }
 }
 assert.ok(laid>9)
 const ring=(id,x,size)=>item(id,RING,[x,0],0,{ring:size,roadWidthMm:7200}),end=size=>S.shape(ring('r',0,size)).end
 const row=[ring('a',0,'small'),ring('b',end('small')+end('single'),'single'),ring('c',2*(end('small')+end('single')),'small')]
 const plan=S.plan(row,{...row[1],options:{...row[1].options,ring:'mini'}},{origin:row[1],fresh,slack:1000})
 assert.equal(roads(plan.objects).length,2)
 assert.equal(plan.streets,0,'no street is said to be replaced')
}

// The rest of a lot row that is not a whole strip deep keeps its size in the saved file.
{
 const lot=item('lot',WALK,[0,0],0,{repeat:5,walkHeightMm:150,site:true,pavingGroup:'lot'})
 for(const y of [600,900,1200]){
  const parts=S.trim(lot,[[-9000,y,9000,9000]],fresh)
  assert.ok(parts.length)
  const back=AtlasScene.decode(JSON.parse(JSON.stringify({...ATLAS.scene,objects:parts}))).objects
  assert.deepEqual(back.map(o=>C.bounds(o)),parts.map(o=>C.bounds(o)))
 }
}

// One flight more or less changes nothing about how wide the other one is, and a
// bridge that spares a bench goes on sparing it when it is fitted again.
{
 const bridge=(options={})=>item('bridge',O.code,[0,0],0,{widthMm:4500,roadWidthMm:7200,stairWidthMm:3000,stairA:'right',stairB:'right',lift:true,...options})
 assert.equal(O.frame(bridge({oneWay:true})).flight,O.frame(bridge()).flight)
 const street=item('road',ROAD,[0,0],0,{lengthMm:80000,roadWidthMm:7200}),walk=(s,mm=3000)=>item('w'+s,WALK,[0,s*(3600+mm/2)],0,{repeat:20,walkWidthMm:mm,walkHeightMm:150})
 const bench=item('bench','street_furniture.bench',[-11000,5100,150]),list=[street,walk(-1),walk(1),bench,bridge({stairWidthMm:1500})]
 O.refresh(list)
 const one=list.at(-1)
 assert.ok(one.options.oneWay&&!C.inBridge(one,bench))
 const again=O.fit(one,list.slice(0,-1),100,9000)
 assert.deepEqual([again.position.slice(0,2),!!again.options.oneWay,again.options.stairB],[[0,0],true,'right'])
 // Turned round beside a side street it keeps to one flight on each side.
 const side=item('side',ROAD,[-12000,16800],90,{lengthMm:26400,roadWidthMm:7200}),scene=[street,side,walk(-1),bridge({stairWidthMm:1500})]
 O.refresh(scene)
 assert.ok(scene.at(-1).options.oneWay)
 const turned=[...scene.slice(0,-1),{...scene.at(-1),options:{...scene.at(-1).options,stairA:'left',stairB:'left'}}]
 O.refresh(turned)
 assert.ok(turned.at(-1).options.oneWay,'one flight, also the other way round')
 // Beside a river it does not get a lift that stands in the water.
 for(const gap of [2900,3100,3300]){
  const water=[item('road',ROAD,[0,0],0,{lengthMm:60000,roadWidthMm:7200}),item('stream','water.stream',[0,3600+gap+5000],0,{widthMm:50000,depthMm:10000,walk:'none'}),item('tree','landscape.cherry',[-9000,-4900])]
  const spot=O.fit(bridge({stairWidthMm:1900}),water,100,9000)
  if(spot)assert.ok(!AtlasStreams.beneath({...bridge(),position:spot.position,rotation:spot.rotation,options:spot.options},water),'in the water, '+gap)
 }
}

// A sidewalk over a stream gets narrower. The bridge loses a lift or its second
// stairs with it, and stays as long as what is left keeps out of the water.
for(const [first,x,mm] of [[2400,-12000,2000],[2400,-12000,1800],[4500,8000,2400]]){
 const walk=(s,wide)=>item('w'+s,WALK,[0,s*(3600+wide/2)],0,{lengthMm:80000,walkWidthMm:wide,walkHeightMm:150})
 const ground=[item('road',ROAD,[0,0],0,{lengthMm:80000,roadWidthMm:7200}),walk(-1,4500),walk(1,first),item('stream','water.stream',[x,0],90,{widthMm:50000,depthMm:8000,walk:'none'})]
 const spot=O.fit(item('bridge',O.code,[0,0],0,{widthMm:4500,lift:true}),ground,100,9000)
 const before=ground.concat({...item('bridge',O.code,[0,0]),position:spot.position,rotation:spot.rotation,options:spot.options})
 assert.ok(!AtlasStreams.beneath(before.at(-1),before))
 const after=before.map(o=>o.instanceId==='w1'?walk(1,mm):o)
 const kept=AtlasStreams.retreat(before,after,fresh).find(o=>o.code===O.code)
 assert.ok(kept,'the bridge stays, '+first+' to '+mm)
 const scene=after.map(o=>o.code===O.code?{...kept,position:[...kept.position],options:{...kept.options}}:o)
 O.refresh(scene)
 assert.ok(!AtlasStreams.beneath(scene.at(-1),scene),'out of the water')
}

// Several strips make one lot: somebody steps back on to the next one. Nobody moves for
// a sidewalk that does not come to them.
{
 const strips=(n,y)=>[...Array(n)].map((_,i)=>item('lot'+i,WALK,[0,y+i*3000],0,{repeat:5,walkHeightMm:3000,site:true,pavingGroup:'lot'}))
 const wider=(lots,y,mm)=>{
  const walk=item('walk',WALK,[0,-1500],0,{repeat:5,walkHeightMm:150,walkWidthMm:3000,pavingGroup:'walk'}),objects=[...lots,walk,item('man','people.standing',[0,y,3000])]
  return AtlasPaving.planWidth(objects,walk,{...walk,position:[0,(mm-3000)/2-1500,0],options:{...walk.options,walkWidthMm:mm}}).changes.find(o=>o.instanceId==='man')
 }
 assert.ok(wider(strips(4,0),400,4500)?.position[1]>1500,'he steps back on the lot')
 assert.ok(!(wider(strips(1,0),1300,3700)?.position[1]>1300),'he is not pushed off it')
}

// The narrow rest of a raised lot goes with whatever took the ground: an arm of a
// junction, an alley, the next strip. Everything on it comes down, signs as well.
{
 const lot=(id,x,y,mm)=>item(id,WALK,[x,y],0,{repeat:2,walkHeightMm:mm,site:true,pavingGroup:'lot'})
 const settle=(objects,changes)=>{G.settleMany(objects,changes);return objects.filter(o=>/^t/.test(o.instanceId)).map(o=>o.position[2])}
 for(const [code,options,x,y,at] of [[ROAD,{lengthMm:18000,roadWidthMm:7200},0,2700,3900],[TEE,{},-7800,2700,3900],['road.intersection.irregular',{},-7800,2700,3900],['road.alley',{},0,900,2100]]){
  const cut=item('cut',code,[0,0],0,options),things=[item('t1','people.standing',[x,at,3000]),item('t2','traffic_control.sign',[x+1000,at,3000])],objects=[lot('lot',x,y,3000),...things]
  assert.deepEqual(settle([cut,...objects],[cut]),[0,0],code)
  assert.deepEqual(settle(objects,[cut]),[3000,3000],code+' is gone again')
 }
 const first=item('first',ROAD,[0,-2700],0,{lengthMm:21600,roadWidthMm:7200}),second=item('second',ROAD,[0,5100],0,{lengthMm:21600,roadWidthMm:7200})
 assert.deepEqual(settle([first,second,lot('a',0,0,1000),lot('b',0,3000,1000),item('t','people.standing',[0,1200,1000])],[second]),[0])
 // What was carried away from a high place stands on the ground where it is now.
 const was=item('t','people.standing',[0,0,3000]),now={...was,position:[60000,0,3000]}
 assert.deepEqual(settle([lot('high',0,0,3000),lot('mine',90000,0,150),now],[lot('mine',30000,0,150),lot('mine',90000,0,150),was,now]),[0])
 // What stood on nothing, as in an older drawing, keeps its height on the way.
 const old=item('t','building.house',[30000,30000,235]),pushed={...old,position:[30000,29400,235]}
 assert.deepEqual(settle([lot('high',0,0,3000),pushed],[old,pushed]),[235])
}

// The half of an island outside the kerb keeps its ground, and a refuge does too.
{
 const draw=(objects,y)=>{
  const state=AtlasWalkStroke.start(objects,item('new',WALK,[-12000,y],0,{walkHeightMm:150}),[-12000,y],{slack:1700})
  for(let k=1;k<=24;k++){AtlasWalkStroke.extend(state,[1000*k-12000,y]);AtlasWalkStroke.plan(state)}
  return AtlasWalkStroke.plan(state).tiles.map(o=>C.bounds(o))
 }
 const street=item('road',ROAD,[0,0],0,{lengthMm:60000,roadWidthMm:13200}),half=item('island','road.island',[0,6600]),alone=item('refuge','crossing.refuge',[0,0])
 const outer=C.bounds(half).map((n,i)=>i===1?6600:n),tiles=draw([street,half],8100)
 assert.ok(tiles.length>3&&tiles.every(t=>!AtlasPlots.meet(t,outer)),'no slab under the outer half')
 const round=draw([alone],0)
 assert.ok(round.length>3&&C.pieces(alone).length&&round.every(t=>!C.pieces(alone).some(b=>AtlasPlots.meet(t,b))),'no slab under the refuge')
}

// A curve that is moved takes the place of trees and benches, as other streets do.
for(const angle of [0,90,180,270]){
 const curve=item('curve','road.curve',[-30000,0],angle),bench=item('bench','street_furniture.bench',[1000,1000])
 assert.equal(AtlasAssembly.plan([curve,bench],curve,{...curve,position:[0,0,0]}).blockerId,'bench')
 assert.ok(AtlasAssembly.plan([curve,bench],curve,{...curve,position:[-15000,0,0]}).changes)
}

// A state that cannot be drawn does not wait behind 다시 실행.
{
 const h=AtlasHistory.create(),entry=name=>({name,json:name})
 h.push(entry('before'))
 assert.equal(h.step(true,entry('broken')).name,'before')
 h.forget()
 assert.deepEqual([h.canUndo(),h.canRedo(),h.size().chars],[false,false,0])
 h.forget()
}
console.log('PASS · junctions between junctions, stubs, crossings, one-way stairs, lots, corners, islands, curves and the history')
