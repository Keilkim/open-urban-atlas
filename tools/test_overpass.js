// node tools/test_overpass.js
// A bridge over a street: its size, who stands on it, what is painted over what,
// and how it makes room. Nothing on the ground may notice it.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','sizes','bearing','kits','levels','overpass','avenue','contacts','striping','ground','slabs','junction','snapping','lots',
 'inks','extrude','facility','suncast','daylight','civic','civicplans','buildings','forecourt','access','constraints','plots','terraces','islands','assembly','cornercuts','intersections','frontage','mounts','roadjoins',
 'sidecorners','paving','handles','alignment','scene','strokepath','roadstroke','setfit','freespot','modules','shelves','palette','massing'])require('../app/'+file)
const O=AtlasOverpass,L=AtlasLevels,G=AtlasGround
const item=(id,code,x,y,z=0,rotation=0,options={})=>{
 const {version,sha256}=ATLAS.items[code]
 return {...R.create(id,code,x,y,rotation,z,options),version,sha256}
}
const street=(id,y,rotation=0)=>item(id,'road.straight',0,y,0,rotation,{lengthMm:60000,roadWidthMm:13200})
const walk=(id,y)=>item(id,'sidewalk.paving',0,y,0,0,{repeat:12,walkWidthMm:4500,walkHeightMm:150})
const ground=[street('road',0),walk('left',-8850),walk('right',8850)]
const place=(x,y,options={widthMm:3000},objects=ground)=>{
 const o=item('bridge',O.code,x,y,0,0,options)
 return {...o,...(({position,rotation,options})=>({position,rotation,options}))(O.fit(o,objects,100,9000))}
}
const bridge=place(200,3000),scene=ground.concat(bridge)

// The street sets the span. Lorries fit below and no step is too high.
assert.deepEqual(bridge.position,[200,0,0])
assert.deepEqual(bridge.options,{widthMm:3000,roadWidthMm:13200,stairWidthMm:1900,stairA:'right',stairB:'right'})
assert.deepEqual(AtlasScene.decode({...ATLAS.scene,objects:scene}).objects,scene,'saving changes nothing')
// It is one thing, not a set of drawings: beside the crosswalk, not among the sets.
assert.ok(AtlasShelves.matches('road',O.code,'crossing')&&AtlasShelves.isKit('crossing.assembly')&&!AtlasShelves.isKit(O.code))
assert.ok(AtlasPalette.rank(O.code,'육교','육교',[])>=0&&AtlasPalette.rank(O.code,'세트','육교',[])<0)
for(const roadWidthMm of [3000,7200,13200,19200])for(const widthMm of O.widths){
 const f=O.frame({options:{roadWidthMm,widthMm}})
 assert.ok(f.top-f.beam>=4700&&f.inner>roadWidthMm/2)
 assert.equal(f.stairs.length,widthMm<3750?2:4,'a wide deck gets stairs both ways')
 for(const s of f.stairs)assert.ok(s.h<=150&&s.h>140&&s.foot+(s.high+s.low)*s.h===f.top)
}
// The chosen width is what is left between the rails, on the deck and on the stairs.
// On stairs a second line shows the handrail.
for(const widthMm of O.widths)for(const stairWidthMm of [undefined,1500,1900,3000]){
 const {parts}=O.expand({...bridge,options:{...bridge.options,widthMm,stairWidthMm}}),part=id=>parts.find(p=>p.instanceId==='bridge/'+id)
 const free=(a,b,i)=>Math.min(...part(b).solid.points.map(q=>q[i]))-Math.max(...part(a).solid.points.map(q=>q[i]))
 assert.equal(free('rail-1','rail1',0),widthMm)
 for(const {instanceId} of parts.filter(p=>/^bridge\/stair.*rail-a$/.test(p.instanceId))){
  const id=instanceId.slice(7,-1),wide=widthMm>=3750?widthMm/2:widthMm
  assert.equal(free(id+'a',id+'b',1),Math.max(1500,Math.min(stairWidthMm||1900,wide)))
  assert.equal(part(id+'a').art.hand,850)
 }
 assert.equal(part('rail1').art.hand,undefined)
}
assert.equal(O.issue({...bridge,position:[200,300,0]},ground).crossing,true)
assert.equal(O.issue({...place(1500,0),instanceId:'second'},scene).blockerId,'bridge')

// Who is up there stays there. Everyone else is on the street.
const top=O.frame(bridge).top
const height=(x,y,z,code='people.walking')=>G.foundation(scene,item('who',code,x,y,z)).z
assert.equal(height(200,0,top),top)
assert.equal(height(200,0,0),0)
assert.equal(height(200,-8000,150),150)
assert.equal(height(200,0,0,'vehicle.car'),0)
assert.ok(height(6000,8000,3000)>1500,'on the stairs')
const folk=[item('up','people.walking',200,-2000,top),item('down','people.walking',900,9800,150)]
assert.deepEqual(L.riders(scene.concat(folk),bridge).map(o=>o.instanceId),['up'])

// Painted from back to front, also with a tree inside the stairs: the far rail,
// who is on the deck, the near rail, and everyone below before the deck.
for(const view of [45,135,225,315])for(const tree of [null,[5000,-8000,150],[5000,8000,150]]){
 const seen=o=>({...o,ground:5,angle:AtlasBearing.normal(view+AtlasBearing.angle(o)),box:[-1e5,-1e5,2e5,2e5]})
 const loose=[item('under','people.walking',200,0),item('above','people.walking',200,0,top),...tree?[item('tree','landscape.zelkova',...tree)]:[]]
 const parts=O.expand(O.attach(bridge,scene,G.context(scene))).parts
 const near=view<180?1:-1
 for(const list of [loose.concat(parts),parts.concat(loose)]){
  const order=L.order(list.map(seen)).map(p=>p.instanceId)
  const wanted=['under','bridge/deck','bridge/rail'+-near,'above','bridge/rail'+near]
  assert.deepEqual(order.filter(id=>wanted.includes(id)),wanted,'view '+view+(tree?' with a tree':''))
 }
}

// The shadow falls from the true height, so the street stays lit on the sun's side.
const cast=O.expand(bridge).parts.filter(p=>/(deck|rail1)$/.test(p.instanceId)).map(p=>({...p,ground:5}))
for(const view of [45,135,225,315]){
 const spots=cast[0].solid.points.map(([x,y,z])=>{
  const [a,b]=R.rot([x+200+1.2*z,y-.4*z],view-45)
  return [Math.round((a-b)*.8660254),Math.round((a+b)/2)]
 })
 const [left,top,right,bottom]=[Math.min,Math.max].flatMap(f=>[0,1].map(i=>f(...spots.map(q=>q[i]))))
 const {html,box}=AtlasSunCast.draw(cast,view,1.2,-.4)
 assert.deepEqual(box,[left,top,right-left,bottom-top])
 assert.equal(html.split('M').length,2,'rails cast none')
}

// A street or a junction across it: the bridge moves aside with its people.
const across=street('new',0,90)
const before=scene.concat(folk),way=O.giveWay(before,before.concat(across),[AtlasConstraints.bounds(across)])
const now=id=>way.objects.find(o=>o.instanceId===id)
const by=now('bridge').position[0]-200
assert.ok(Math.abs(by)>6600&&Math.abs(by)<25000&&!way.lost.length)
assert.deepEqual(now('up').position,[200+by,-2000,top])
assert.deepEqual(now('down'),folk[1])
assert.equal(O.issue(now('bridge'),way.objects),undefined)
// Its stairs may turn on the way. Whoever stood on them is on the ground then, not
// in the air, and so is everyone after a turn by hand.
const steps=[[3100,-8000],[6900,-8000],[12200,8000]].map(([x,y],i)=>{
 const o=item('s'+i,'people.walking',x,y,9000)
 return {...o,position:[x,y,G.foundation(scene,o).z]}
})
assert.deepEqual(steps.map(o=>o.position[2]>200),[true,true,true])
const beside={...across,position:[4200,0,0]},busy=scene.concat(steps)
const aside=O.giveWay(busy,busy.concat(beside),[AtlasConstraints.bounds(beside)])
for(const [list,change] of [[aside.objects,aside.moved],[busy.map(o=>o===bridge?O.flip(o):o),[O.flip(bridge)]]]){
 const after=JSON.parse(JSON.stringify(list))
 assert.notEqual(after.find(o=>o.instanceId==='bridge').options.stairA,bridge.options.stairA)
 G.settleMany(after,change,null)
 for(const o of after)if(o.instanceId[0]==='s')assert.ok(o.position[2]<=150,'in the air')
}
// A wide bridge has stairs both ways and cannot turn them off the asphalt. It goes on
// until they are clear of the new street.
for(const x of [9000,12000]){
 const wide=place(0,0,{widthMm:3750}),line=item('new','road.straight',x,0,0,90,{lengthMm:60000,roadWidthMm:7200}),town=ground.concat(wide)
 const {objects,moved:[next]}=O.giveWay(town,town.concat(line),[AtlasConstraints.bounds(line)])
 assert.ok(next&&O.legs(next).every(b=>b[2]<=x-3600),'stairs on the asphalt of a street at '+x)
 assert.equal(O.issue(next,objects),undefined)
}
// While a street is drawn past, a bridge is only asked again when something near it
// has changed. The answer is always the one that a first question gets.
{
 const rows=[...Array(5).keys()].flatMap(i=>[street('row'+i,i*40000),walk('up'+i,i*40000-8850),walk('down'+i,i*40000+8850),
  item('tree'+i,'landscape.zelkova',6000,i*40000+9300,150)])
 const spans=[...Array(5).keys()].map(i=>{
  const o=item('span'+i,O.code,200+i*1500,i*40000,0,0,{widthMm:3000})
  return {...o,...(({position,rotation,options})=>({position,rotation,options}))(O.fit(o,rows,100,9000))}
 })
 const town=rows.concat(spans),fit=AtlasSnap.crossingFit
 let asked=0,fresh=0
 AtlasSnap.crossingFit=(...a)=>{asked++;return fit(...a)}
 const steps=[]
 for(let k=0;k<60;k++){
  // First down along the rows, then back a little, 9 m beside the bridges.
  const long=k<45?6000+k*4000:182000-(k-45)*3000,line={...item('line','road.straight',-9000,long/2-20000,0,90,{lengthMm:long,roadWidthMm:7200})}
  const list=town.concat(line),box=[AtlasConstraints.bounds(line)]
  asked=0
  const kept=O.giveWay(town,list,box)
  steps.push(asked)
  asked=0
  // Another reach by less than a hair is another question.
  const first=O.giveWay(town,list,box,25000+(k+1)*1e-6)
  fresh+=asked
  assert.deepEqual(kept,first,'step '+k)
  assert.ok(k<59||kept.moved.length>2,'the bridges do move')
 }
 AtlasSnap.crossingFit=fit
 assert.ok(steps.reduce((a,b)=>a+b)<fresh/2.5,steps.join()+' of '+fresh)
 // What it gives away is not what it keeps.
 const line=item('line','road.straight',0,0,0,90,{lengthMm:60000,roadWidthMm:7200}),ask=()=>O.giveWay(scene,scene.concat(line),[AtlasConstraints.bounds(line)])
 const one=ask(),wanted=JSON.stringify(one.moved)
 one.moved[0].position[0]=1
 one.moved[0].options.stairA='nowhere'
 assert.equal(JSON.stringify(ask().moved),wanted)
}
// Without a straight piece it goes, and that is told.
const short=[{...ground[0],options:{lengthMm:18000,roadWidthMm:13200}},bridge]
assert.deepEqual(O.giveWay(short,short.concat(across),[AtlasConstraints.bounds(across)]).lost,[bridge])

// The ground below is cut and joined exactly as without it.
const lot=item('lot','sidewalk.paving',0,-12000,0,0,{site:true,lengthMm:20000,walkWidthMm:9000})
const layout=objects=>{const {plots,paving,network}=G.context(objects);return [plots,paving,network.byId].map(m=>[...m])}
const plain=layout([lot,...ground])
assert.notDeepEqual(plain[0][0][1][0].box,AtlasConstraints.bounds(lot),'the sidewalk cuts this lot')
assert.deepEqual(layout([lot,...scene]),plain)
const tree=item('tree','landscape.zelkova',-250,-8850,150)
assert.equal(AtlasAlignment.resolve(tree,[ground[0],bridge],100,450),null,'no guide line from above')
// Every other file that knows the bridge. A check that fails here names the line
// that got lost: drawing, grips, street width, who goes along, junctions, paving.
const all=scene.concat(folk,item('end','people.walking',200,8000,top)),[main,,right]=ground
const ids=list=>[...list].map(o=>o.instanceId??o).sort()
assert.deepEqual(G.expand(bridge),O.expand(bridge),'ground.js draws it')
const grips=[]
AtlasHandles.draw(bridge,AtlasHandles.spans(bridge)[0],45,1,p=>p,grips,p=>p)
assert.deepEqual(grips.map(p=>p[2]),[top,top],'handles.js puts the grips on the deck')
const wide=AtlasConstraints.planWidth(all,main,{...main,options:{...main.options,roadWidthMm:19200}})
assert.equal(wide.changes.find(o=>o.instanceId==='bridge')?.options.roadWidthMm,19200,'constraints.js widens it with its street')
assert.deepEqual(ids(AtlasAssembly.members(all,main)),['bridge','down','end','left','right','road','up'],'assembly.js moves it with its street')
assert.deepEqual(ids(AtlasAssembly.members(all,right)),['down','right'],'who is on the deck stays when the sidewalk moves')
assert.deepEqual(ids(AtlasAssembly.plan(all,bridge,{...bridge,position:[5200,0,0]}).changes),['bridge','end','up'],'and goes along with the bridge')
assert.deepEqual(ids(AtlasSnap.lostCrossings(all,all.map(o=>o===main?{...main,position:[-31000,0,0]}:o),true)),['bridge'],'snapping.js keeps its street below it')
const set=AtlasSetFit.plan(all,item('set',R.junction,1000,0),{fresh:(n=>()=>'n'+n++)(0)})
assert.deepEqual([ids(set.cleared),ids(set.shifted)],[[],['bridge']],'setfit.js moves it aside')
const strip=(id,y,walkWidthMm,repeat=12)=>item(id,'sidewalk.paving',0,y,0,0,{repeat,walkWidthMm,walkHeightMm:150})
const gap=AtlasPaving.start([main,strip('a',7500,1800),strip('b',11850,4500),bridge],strip('new',9000,3000,1),[0,9000,0]).gap
assert.equal(gap?.width,1200,'paving.js fills a gap below it')

// A lift stands on each side, opposite the stairs. The car, the door and the ground
// before it follow 교통약자법 시행규칙 별표 1, and 2 m of sidewalk stay free.
const C=AtlasConstraints,wish={widthMm:3000,lift:true}
const lifted=place(200,3000,wish),list=ground.concat(lifted)
assert.deepEqual(lifted.options,{...bridge.options,lift:true,liftA:true,liftB:true})
assert.deepEqual(AtlasScene.decode({...ATLAS.scene,objects:list}).objects,list,'saving changes nothing')
assert.equal('lift' in AtlasScene.decode({...ATLAS.scene,objects:scene}).objects.at(-1).options,false,'an old bridge stays as it is')
for(const roadWidthMm of [3000,13200,19200])for(const widthMm of O.widths){
 const f=O.frame({options:{...lifted.options,roadWidthMm,widthMm}})
 assert.equal(f.stairs.length,2,'the lift takes the place of the second stairs')
 for(const t of f.towers){
  assert.ok(t.back-f.inner-500>=1100&&t.e-t.a-500>=1400,'a car of 1.1 x 1.4 m between walls of 250 mm')
  assert.ok(t.back<=f.outer&&!f.stairs.some(s=>s.side===t.side&&s.turn===t.turn))
 }
 const front=O.solids({...lifted,options:{...lifted.options,roadWidthMm,widthMm}}).filter(p=>p.lift&&!p.solid)
 assert.ok(front.length===2&&front.every(({box:[l,t,r,b]})=>r-l>=1500&&b-t>=1500))
}
const banks=(a,b=a)=>[ground[0],...[[-1,a],[1,b]].filter(([,w])=>w).map(([s,w])=>item('bank'+s,'sidewalk.paving',0,s*(6600+w/2),0,0,{repeat:12,walkWidthMm:w,walkHeightMm:150}))]
for(const [a,b,...has] of [[4100,4100,true,true],[4000,4000],[4000,6000,undefined,true],[0,0,true,true],[0,4500,true,true]]){
 const o=place(200,3000,wish,banks(a,b)),{outer}=O.frame(o)
 assert.deepEqual([o.options.liftA,o.options.liftB],[has[0],has[1]],a+' and '+b)
 if(Math.min(a||9e9,b||9e9)>=4100&&a+b)assert.ok(6600+Math.min(a||9e9,b||9e9)-outer>=2000)
}
// The sidewalk decides later as well, but nothing is taken away for it then.
const later=(objects,o=lifted)=>{const next=objects.concat(o);G.settleMany(next,objects,null);return next.at(-1).options}
assert.deepEqual([later(banks(3500)).liftA,later(banks(3500)).liftB,later(banks(3500)).stairWidthMm],[undefined,undefined,1500])
const bare=place(200,3000,wish,banks(3500)),post=item('post','street_furniture.bollard',-2500,-7900,150)
assert.equal(later(banks(4500),bare).liftA,true)
assert.deepEqual([later([...banks(4500),post],bare).liftA,later([...banks(4500),post],bare).liftB],[undefined,true])
assert.match(O.missing(bare,banks(3500)),/^보도 폭이 4.1 m보다 좁아서 승강기가 없어요/)
assert.match(O.missing(place(200,3000,wish,banks(4000,6000)),banks(4000,6000)),/^한쪽은 보도 폭이/)
assert.equal(O.missing(lifted,ground),'')
assert.deepEqual(later(banks(3500),bridge),bridge.options,'without the wish for a lift nothing changes')
// Lamps stand in all rails, at most 3.3 m from one to the next, and light the floor.
const parts=O.expand(lifted).parts
for(const p of parts.filter(p=>p.art.kind==='rail'))p.art.floor.slice(1).forEach((q,i)=>{
 const a=p.art.floor[i],run=Math.hypot(q[0]-a[0],q[1]-a[1])
 const on=p.art.bulbs.filter(b=>[0,1].every(k=>b[0][k]>=Math.min(a[k],q[k])-1&&b[0][k]<=Math.max(a[k],q[k])+1))
 if(run>=2000)assert.ok(on.length*3300>=run)
})
// The three parts of the deck overlap a little: a street or a headlight below must
// not shine through between them.
const seam=['deck-a','deck','deck-b'].map(id=>O.draw(parts.find(p=>p.instanceId==='bridge/'+id),45,ATLAS.scene.style,AtlasInks.effective(ATLAS.scene,O.code)).html.match(new RegExp('d="M([^"]+)Z" fill="'+ATLAS.scene.style.sidewalkFill))[1]
 .split('L').map(q=>{const [x,y]=q.split(' ').map(Number);return y-x/1.7320508}).sort((a,b)=>a-b))
assert.ok(seam[0][3]>seam[1][0]+50&&seam[1][3]>seam[2][0]+50,'the deck is one surface')
const lit=p=>O.draw(p,45,ATLAS.scene.style,AtlasInks.effective(ATLAS.scene,p.code)),deck=parts.find(p=>p.instanceId==='bridge/deck')
assert.ok(lit(deck).lit.at.length>8&&lit(parts.find(p=>p.instanceId==='bridge/rail1')).glows.length===5)
assert.ok(O.expand(bridge).parts.every(p=>!p.art.bulbs?.length),'a file older than the lamps looks as it did')
assert.equal(O.read({lift:false}).lift,false)
// While the view turns each part is one light box, and people stay on the deck.
assert.equal(lit(deck).tone,ATLAS.scene.style.sidewalkFill)
const turning=AtlasMassing.collect([item('up','people.walking',900,-3000,top),item('down','people.walking',900,-3000),...parts].map(p=>({...p,ground:5})),()=>0,null)
assert.deepEqual(['up','down'].map(id=>turning.find(s=>s.p.instanceId===id).on),[1,undefined])
// From every side whoever waits for the lift is in front of it or behind it.
for(const view of [20,45,75,135,200,225,315])for(const [id,x,y,z] of [['up',900,-7900,top],['down',-5000,-7900,150]]){
 const seen=o=>({...o,ground:5,angle:AtlasBearing.normal(view+AtlasBearing.angle(o)),box:[-1e5,-1e5,2e5,2e5]})
 const order=L.order([item(id,'people.walking',x,y,z),...parts].map(seen)).map(p=>p.instanceId)
 const [dx]=AtlasBearing.camera(view),front=id==='up'?dx>0:dx<0
 assert.equal(order.indexOf(id)>order.indexOf('bridge/lift-1'),front,id+' from '+view)
}

// Trees, lamps and houses keep out of stairs, lifts and piers. Benches, bins, cars
// and people have room below, and on top.
const against=(code,x,y,z=150,options)=>C.check(list,null,item('new',code,x,y,z,0,options))?.message
for(const [x,y] of [[200,8000],[-2500,8000],[-5000,8000],[4000,8000],[9000,8000]])assert.match(against('landscape.tree',x,y)||'',/육교와 겹쳐요/)
for(const [x,y] of [[9000,10200],[-7500,8000],[15000,8000]])assert.equal(against('landscape.tree',x,y),undefined)
assert.equal(against('street_furniture.bench',3500,8000),undefined,'below the upper flight')
assert.match(against('street_furniture.bench',10500,8000),/육교와/)
assert.equal(against('street_furniture.bench',200,0,top),undefined,'on the deck, over the street')
assert.equal(against('vehicle.bus',200,3300,0),undefined)
assert.equal(against('people.walking',-5000,8000),undefined)
for(const [code,x] of [['people.walking',-2500],['people.accompanied_child',-2500],['people.walking',200]])assert.match(against(code,x,8000)||'',/육교와/,'nobody in a lift or a pier')
assert.equal(against('people.walking',4000,8000),undefined,'below the stairs')
assert.match(against('transit.bus_stop.assembly',5000,8500)||'',/육교와/,'a set is as high as its parts')
assert.match(C.check([ground[0],lifted],null,item('new','building.villa',200,12000))?.message,/육교와/)
const old=[...ground,item('t','landscape.tree',9000,8000,150),bridge]
assert.equal(C.check(old,old[3],{...old[3],options:{...old[3].options,heightMm:4000}}),null,'an old overlap stays editable')
// A house does not move, so the bridge goes along the street. Small things go.
const house=item('house','building.villa',200,12500),blocked=[ground[0],house]
const shy=O.fit(item('bridge',O.code,200,0,0,0,wish),blocked,100,9000,15000)
assert.ok(!shy.hard&&Math.abs(shy.position[0]-200)<=15000&&!C.check(blocked,null,{...item('bridge',O.code,0,0),...shy}))
const pushed=O.giveWay(before.concat(item('far','landscape.tree',-12000,8000,150)),before.concat(item('far','landscape.tree',-12000,8000,150),across),[C.bounds(across)])
assert.equal(pushed.objects.some(o=>C.stands(o)&&o.code!==O.code&&C.inBridge(pushed.moved[0],o)),false)
// Courts, a playground and what stands on them are as solid as a bench or a house,
// for the stairs, the lift and the piers.
{
 const o=place(200,3000,{widthMm:3000,...O.whole}),pieces=O.solids(o),middle=p=>[0,1].map(i=>(p.box[i]+p.box[i+2])/2)
 const spots=[pieces.find(p=>p.lift&&p.solid),pieces.find(p=>p.solid&&!p.lift),pieces.filter(p=>p.side&&!p.solid&&!p.lift).at(-1)]
 const things=['basketball_hoop','goal','slide','swing'].map(s=>['street_furniture.'+s]).concat(['playground','basketball','futsal'].map(s=>['kit.'+s]),
  ['community_center','gymnasium','public_toilet'].map(t=>['building.public',{buildingType:t,...AtlasLots.preset(t)}]))
 for(const [code,options={}] of things)for(const p of spots){
  const thing=item('thing',code,...middle(p),0,0,options)
  assert.ok(C.stands(thing)&&C.inBridge(o,thing),code+' '+(options.buildingType||'')+' stands in the bridge')
  assert.ok(C.check(ground.concat(o),null,thing,{}),code+' is refused there')
  assert.equal(C.inBridge(o,{...thing,position:[0,90000,0]}),false)
 }
}
{
// A raised lot beside the street: the stairs end on top of it, or on the street in
// front of its wall. Before, they ran down through it.
const raised=(from,to,h,l=-15000,r=15000)=>{
 const n=Math.ceil((r-l)/10000),long=(r-l)/n
 return Array.from({length:n},(_,i)=>item('lot'+i,'sidewalk.paving',l+long*(i+.5),(from+to)/2,0,0,
  {site:true,lengthMm:long,walkWidthMm:to-from,walkHeightMm:h,pavingGroup:'high'}))
}
const plain=[ground[0]],kerb=6600
const over=(lots,had)=>{
 const objects=plain.concat(lots),b=had||place(0,0,{widthMm:3000},objects),list=objects.concat(b),layout=G.context(list)
 const drawn=O.attach(b,list,layout)
 return {b,list,layout,drawn,f:O.frame(drawn),stuck:O.stuck(b,layout).length,feet:O.frame(drawn).stairs.filter(s=>s.side>0).map(s=>s.foot)}
}
for(const h of [500,1000,2000,3000,4500]){
 const now=over(raised(kerb,16000,h))
 assert.deepEqual([now.feet,now.stuck],[[h],0],'the stairs end on a lot of '+h+' mm')
 assert.equal(now.f.stairs.find(s=>s.side<0).foot,0,'the other side stays on the street')
 // Everyone on a step is above the lot, and nothing of the bridge is inside it.
 const levels=O.expand(now.drawn).parts.filter(p=>p.art?.kind==='flight'&&p.instanceId.includes('stair1/'))
 assert.ok(levels.length&&levels.every(p=>p.art.profile.every(q=>q[1]>=h)),'no flight goes into the lot')
}
// A lift goes up with the stairs while there is a floor to step out on below the deck.
for(const [h,has] of [[500,true],[2000,true],[4500,undefined]])for(const from of [kerb,kerb+1200]){
 const objects=plain.concat(raised(from,20000,h)),now=over(raised(from,20000,h),place(0,0,{widthMm:3000,lift:true},objects)),tower=now.f.towers.find(t=>t.side>0)
 assert.deepEqual([now.b.options.liftA,now.b.options.liftB,tower?.foot,now.stuck],[true,has,has&&h,0],h+' mm')
 if(has)assert.ok(tower.near===now.f.strip(1)[0]&&O.expand(now.drawn).parts.find(p=>p.instanceId.endsWith('/lift1')).art.z0===h)
 else assert.match(O.missing(now.b,objects),/^한쪽은 높은 대지에 막혀/)
}
const wall=over(raised(kerb+2400,20000,3000))
assert.deepEqual([wall.feet,wall.stuck,wall.drawn.shift],[[0],0,{}])
assert.ok(wall.f.strip(1)[1]<=kerb+2400&&wall.drawn.options.stairWidthMm>=1500,'narrower in front of a wall')
assert.equal(wall.b.options.stairWidthMm,over([]).b.options.stairWidthMm,'the saved width stays, for when the wall goes')
const near=over(raised(kerb+1200,20000,3000))
assert.ok(near.feet[0]===3000&&near.f.strip(1)[0]>=kerb+1100,'the deck goes on to a lot that starts a little further')
// The rules look for the stairs where they are drawn: a house keeps out of them and
// may stand where they would run without the lot.
{
 const F=AtlasFreeSpot,[l,t,r,b]=O.legs(near.drawn).find(q=>q[1]>0),[,,far,low]=O.legs(near.b).find(q=>q[1]>0)
 assert.ok(r+3000<far&&b>low+500,'they are shorter and further out than on flat ground')
 const villa=(x,y,floors=3)=>item('villa','building.villa',x,y,3000,0,{buildingType:'piloti',widthMm:6000,depthMm:5000,floors})
 assert.match(C.check(near.list,null,villa(5000,b+2000))?.message||'',/육교와/,'a house in the stairs')
 assert.equal(C.check(near.list,null,villa(5000,b+2500)),null,'a house at the stairs')
 // With the free ground before the lowest step.
 assert.equal(C.check(near.list,null,villa(r+1200+3000,kerb+1200+2500)),null,'a house beyond their end')
 const old=near.list.concat(villa(5000,b+2000))
 assert.equal(C.check(old,old.at(-1),villa(5000,b+2000,5)),null,'an old overlap stays editable')
 const covers=(boxes,x,y)=>boxes.some(q=>q[0]<x&&x<q[2]&&q[1]<y&&y<q[3])
 const tree=item('tree','landscape.sapling',0,30000,3000),lists=[F.taken(near.list,villa(0,30000)),F.around(near.list,{...tree,position:[5000,b,3000]}).walls]
 // A tree keeps off both places: the stairs come back when the lot is lowered.
 for(const [i,boxes] of lists.entries())
  assert.deepEqual([covers(boxes,(l+r)/2,b-100),covers(boxes,far-100,t+100)],[true,!!i],i?'room for a tree':'room for a house')
 assert.match(C.check(near.list,null,{...tree,position:[far-1000,t+500,3000]})?.message||'',/육교와/,'a tree where the stairs come back')
 // The first bridge of a drawing is not in the list yet when it is asked about.
 const alone=near.list.filter(o=>o!==near.b)
 assert.match(C.check(alone.concat(villa(5000,b+2000)),null,near.b)?.message||'',/겹쳐요/,'the first bridge goes into a house')
 // What stood clear of the stairs is not hit when they move: the height is refused.
 const lots=near.list.filter(o=>o.options.site),down=lots.map(o=>({...o,options:{...o.options,walkHeightMm:150}}))
 assert.equal(O.struck(near.list,down),null)
 assert.equal(O.struck(near.list.concat(tree),down),null,'a tree far away')
 assert.match(O.struck(near.list.concat({...tree,position:[far-1000,t+500,3000]}),down)?.message||'',/육교 계단이 .*겹쳐요/,'the stairs come back')
}
// A bridge that makes way takes what stands in these stairs, on whichever side.
{
 const lots=raised(kerb+1600,20000,3000,-30000,30000),b=place(0,0,{widthMm:3000},plain.concat(lots)),line=item('new','road.straight',11000,-10600,0,90,{lengthMm:20000,roadWidthMm:7200})
 const list=plain.concat(lots,b),{moved:[next],objects}=O.giveWay(list,list.concat(line),[C.bounds(line)]),box=O.legs(O.among(objects)(next)).find(q=>q[1]>0)
 const trees=[-1,1].map((s,i)=>item('tree'+i,'landscape.sapling',next.position[0]+s*3000,box[3]-300,3000)),all=list.concat(trees)
 const way=O.giveWay(all,all.concat(line),[C.bounds(line)]),stairs=O.among(way.objects)(way.moved[0])
 assert.equal(way.cleared.length,1)
 assert.ok(!way.objects.some(o=>trees.includes(o)&&C.inBridge(stairs,o)),'a tree in the stairs')
}
// No street comes to lie under the stairs or the piers. It is left alone if it did before.
{
 const b=place(0,0,{widthMm:3000},plain),list=plain.concat(b),beside=street('beside',13200)
 assert.equal(O.ran(list,list.concat(beside)),b)
 assert.equal(O.ran(list.concat(beside),list.concat({...beside,position:[1000,13200,0]})),undefined)
 assert.equal(O.ran(list,list.concat(street('far',40000))),undefined)
}
// It turns away from a block as high as the deck, and says so where it cannot.
const flank=over(raised(kerb,16000,8000,1500,15000))
assert.deepEqual([flank.b.options.stairB,flank.stuck],['left',0])
assert.match(O.fit(item('new',O.code,0,0),plain.concat(raised(kerb,16000,8000)),100,9000).label,/높은 대지에 계단이 막혀요/)
// Raised later: the feet follow, only what has no place any more turns, once.
const low=raised(kerb,16000,300,1500,15000),first=over(low,{...place(0,0,{widthMm:3000},plain),options:{...wall.b.options,stairA:'right',stairB:'right'}})
const up=h=>low.map(o=>({...o,options:{...o.options,walkHeightMm:h}}))
assert.deepEqual(O.refit(first.list,up(3000)),[],'the stairs have a place on top')
assert.deepEqual(over(up(3000),first.b).feet,[3000])
assert.deepEqual(O.refit(first.list,up(8000)).map(o=>o.options.stairB),['left'])
// And whoever stands on them goes along.
const man={...item('man','people.walking',6500,kerb+1500),position:[6500,kerb+1500,5000]}
man.position[2]=G.foundation(first.list.concat(man),man).z
const later=first.list.concat(man).map(o=>up(3000).find(q=>q.instanceId===o.instanceId)||JSON.parse(JSON.stringify(o)))
G.settleMany(later,later.filter(o=>o.options?.site),null)
assert.ok(man.position[2]>300&&later.at(-1).position[2]>3000,'on the stairs before and after')
}
console.log('PASS · footbridge: size, floors, painting order, lifts, lamps, what stands beside it, room for new streets and raised lots')
