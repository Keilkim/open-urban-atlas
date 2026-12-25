// node tools/test_mapsites.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','kits','avenue','inks','striping','contacts','roadjoins','sidecorners',
 'lots','forecourt','access','ground','constraints','cornercuts','frontage','modulerow','extrude',
 'facility','daylight','buildings','mounts','scene','haebangchon','mapdata','maplayout',
 'mapshapes','mapclearance','mapjoins','mapedits','mapassets','mappresets','mapzebra','mapfittings','mapcontacts','mapwalkart','mapmarkings'])require('../app/'+name)
for(const name of ['mapblocks','mapwalkfit','mapsites','maporient','mapart'])require('../app/'+name)
const scene=shapes=>AtlasScene.decode({...ATLAS.scene,objects:[],mapShapes:shapes})
const road=(...points)=>({kind:'road',points,widthMm:4000})
const ring=(w,h)=>road([-w,-h],[w,-h],[w,h],[-w,h],[-w,-h])
const S=AtlasMapSites
const survey=scene([ring(40000,29000),ring(13000,15000)])
const draw=(data,pos,end)=>S.plan(data.mapShapes,S.trace(data,pos),150,end,true)
const tile=draw(survey,[-24000,-4000]).shape
assert.equal(tile.holes.length,1)
assert.equal(tile.axisDeg,0)
assert.equal(S.area(tile),3860000000)
assert.ok(draw(survey,[39000,0]).issue)
const saved=scene([...survey.mapShapes,tile])
assert.equal(draw(saved,[-24000,-4000]).index,2)
assert.equal(AtlasMapOrient.surface(saved.mapShapes,[0,0]),null)
assert.equal(AtlasMapOrient.surface(saved.mapShapes,[-24000,0]).z,150)
assert.equal(AtlasMapOrient.surface(saved.mapShapes,[12900,0]).z,0)
// A drag along a street, straight away from it or in any direction in between
// makes a lot. A line gets the depth of a small lot, on the side away from the
// street.
for(const angle of [0,22,75,140]){
 const c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180)
 const at=(x,y)=>[Math.round(x*c-y*s),Math.round(x*s+y*c)]
 const one=scene([road(at(-60000,0),at(60000,0))])
 for(const side of [1,-1])for(const length of [6000,12000,24000])for(const lean of [0,1,3,8]){
  const {shape,issue}=draw(one,at(-9000,side*5000),at(-9000+length,side*(5000+length*Math.tan(lean*Math.PI/180))))
  assert.ok(shape,issue)
  const {widthMm,depthMm}=AtlasMapEdits.frame(shape)
  assert.ok(Math.abs(widthMm-length)<60||Math.abs(depthMm-length)<60)
  const over=AtlasMapClearance.prepare([{kind:'building',points:shape.points}])
  assert.ok(!over([at(-60000,-1999),at(60000,-1999),at(60000,1999),at(-60000,1999)]),'the lot stays off the street')
 }
 const away=draw(one,at(0,4000),at(100,16000)).shape
 const {widthMm,depthMm}=AtlasMapEdits.frame(away)
 assert.deepEqual([widthMm,depthMm].map(n=>Math.round(n/100)*100).sort((a,b)=>a-b),[6000,12000])
}
// A new street through a filled block leaves a lot on either side. The one with
// the seed stays the same lot. A lot of a fixed outline is left alone.
{
 const block=scene([road([-30000,-20000],[30000,-20000],[30000,20000],[-30000,20000],[-30000,-20000])])
 const lot={...draw(block,[-20000,0]).shape,surface:'grass'}
 const before=AtlasMapShapes.read([...block.mapShapes,{...lot,assetId:'lot-1'}])
 const cut=AtlasMapEdits.modify(before,null,{type:'add',roads:[road([0,-20000],[0,20000])],
  joints:[{road:0,edge:0,point:[0,-20000]},{road:0,edge:2,point:[0,20000]}]})
 const lots=S.follow(before,cut).filter(s=>s.kind==='site')
 assert.equal(lots.length,2)
 assert.equal(lots[0].assetId,'lot-1')
 assert.ok(lots.every(s=>s.surface==='grass'&&Math.abs(S.area(s)-1.2e9)<1e6))
 assert.ok(AtlasMapShapes.contains(lots[0].points,[-20000,0])&&AtlasMapShapes.contains(lots[1].points,[20000,0]))
 // The street may run right over the spot that the lot was filled from.
 const over=AtlasMapEdits.modify(before,null,{type:'add',roads:[road([-20000,-20000],[-20000,20000])],
  joints:[{road:0,edge:0,point:[-20000,-20000]},{road:0,edge:2,point:[-20000,20000]}]})
 const both=S.follow(before,over).filter(s=>s.kind==='site')
 assert.equal(both.length,2)
 assert.ok(Math.abs(both.reduce((n,s)=>n+S.area(s),0)-2.4e9)<1e6)
 const {seed,...fixed}=before[1],own=[before[0],fixed]
 assert.ok(seed)
 assert.equal(S.follow(own,cut.map((s,i)=>i===1?fixed:s)).length,3)
}
// When that street moves, the lots move with it, and where it leaves the block they
// are one again. Lots never come to lie on each other, and no bare block is filled.
for(const angle of [0,27,101]){
 const c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180)
 const at=([x,y])=>[Math.round(x*c-y*s),Math.round(x*s+y*c)],m2=s=>Math.round(S.area(s)/1e6)
 const ground=scene([road(...[[-30000,-20000],[30000,-20000],[30000,20000],[-30000,20000],[-30000,-20000]].map(at))])
 const whole=[...ground.mapShapes,{...draw(ground,at([-20000,0])).shape,assetId:'lot-1'}]
 // A street across the block, 10 m left of its middle.
 const cut=S.follow(whole,whole.concat(AtlasMapShapes.read([road(at([-10000,-30000]),at([-10000,30000]))])))
 const lots=list=>list.filter(s=>s.kind==='site'),i=cut.findIndex(s=>s.points.length===2)
 const moved=(list,x)=>S.follow(list,AtlasMapEdits.modify(list,i,{type:'move',dx:Math.round(x*c),dy:Math.round(x*s)}))
 const apart=list=>{
  for(let x=-29500;x<30000;x+=1000)for(let y=-19500;y<20000;y+=1000){
   const p=at([x,y]),on=lots(list).filter(s=>AtlasMapShapes.contains(s.points,p)).length
   assert.ok(on<2,'two lots at '+[x,y]+' on '+angle)
  }
  return lots(list).map(m2).sort((a,b)=>a-b)
 }
 const near=(list,want)=>assert.ok(list.length===want.length&&list.every((n,k)=>Math.abs(n-want[k])<4),list+' '+want+' on '+angle)
 near(apart(cut),[800,1600])
 for(const [x,want] of [[2000,[880,1520]],[-8000,[480,1920]],[35000,[200,2200]],[25000,[600,1800]],[45000,[2400]],[-25000,[2400]]])near(apart(moved(cut,x)),want)
 const gone=S.follow(cut,cut.filter((_,k)=>k!==i))
 near(apart(gone),[2400])
 assert.equal(lots(gone)[0].assetId,'lot-1')
 // A lot of another look keeps its own ground.
 const lawn=cut.map(s=>s.kind==='site'&&m2(s)<1000?{...s,surface:'grass'}:s)
 for(const next of [S.follow(lawn,lawn.filter((_,k)=>k!==i)),moved(lawn,45000)]){
  near(apart(next),[800,1600])
  assert.equal(lots(next).filter(s=>s.surface==='grass').length,1)
 }
 // One side is bare: moving the street a little or past the seed fills nothing.
 const seeded=lots(cut).find(s=>m2(s)>1000),half=cut.filter(s=>s.kind==='road'||s===seeded)
 for(const x of [-5000,-1000,1000,5000,12000]){
  const [only,...rest]=lots(moved(half,x))
  assert.equal(rest.length,0)
  assert.ok(Math.abs(m2(only)-(1600-x/25))<4&&AtlasMapShapes.contains(only.points,at([29000,0])),m2(only)+' at '+x+' on '+angle)
 }
 // A block too narrow for a lot is no reason to hold a street back.
 near(apart(moved(cut,39990)),[2399])
}
// Lots that overlap are one lot, on every bearing. The one that was there keeps its
// identity, height and surface. A drag may also begin on it.
for(const angle of [0,33,128]){
 const c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180)
 const at=([x,y])=>[Math.round(x*c-y*s),Math.round(x*s+y*c)],back=([x,y])=>[x*c+y*s,y*c-x*s]
 const edge=[[-30000,-20000],[30000,-20000],[30000,20000],[-30000,20000],[-30000,-20000]].map(at)
 let shapes=scene([road(...edge)]).mapShapes
 const lots=()=>shapes.filter(s=>s.kind==='site'),near=(a,b)=>assert.ok(Math.abs(a-b)<2e5,a+' is not '+b)
 const lay=(from,to)=>{
  const plan=S.plan(shapes,S.trace({mapShapes:shapes},at(from)),150,to&&at(to),true)
  assert.ok(!plan.issue,plan.issue)
  if(plan.index==null||plan.joined){
   const [shape]=AtlasMapShapes.read([plan.shape])
   shapes=AtlasMapPresets.identify(plan.joined?S.merge(shapes,{...plan,shape}):shapes.concat(shape),[])
  }
  return plan
 }
 lay([-20000,-10000],[-10000,0])
 shapes=shapes.map(s=>s.kind==='site'?{...s,assetId:'first',walkHeightMm:200,surface:'grass'}:s)
 lay([0,8000],[-12000,-5000])
 assert.equal(lots().length,1)
 assert.deepEqual([lots()[0].assetId,lots()[0].walkHeightMm,lots()[0].surface],['first',200,'grass'])
 near(S.area(lots()[0]),246e6)
 assert.equal(lots()[0].points.length,8)
 // Inside of it there is nothing to add. From there outwards it grows, and a side
 // that nearly meets another one falls in line with it.
 assert.ok(lay([-15000,-5000],[-12000,-3000]).index!=null)
 near(S.area(lots()[0]),246e6)
 lay([-5000,5000],[10000,7700])
 near(S.area(lots()[0]),276e6)
 assert.equal(lots()[0].points.length,10)
 // Right beside it a lot of its own shares its side.
 lay([10300,-5000],[20000,7800])
 assert.equal(lots().length,2)
 near(S.area(lots()[1]),130e6)
 // One that lies on both of them makes them one, with the free ground between
 // them left open.
 lay([12000,0],[-1000,-8000])
 assert.deepEqual([lots().length,lots()[0].holes.length],[1,1])
 near(S.area(lots()[0]),495e6)
 // A block takes in the lots in it, and stays a block when its streets move.
 lay([5000,-15000],[9000,-12000])
 const {shape}=lay([25000,15000])
 assert.ok(shape.seed&&!shape.holes)
 assert.equal(lots().length,1)
 near(S.area(lots()[0]),2400e6)
 // Pulled over another lot, the one in the hand takes it in. Below a street two
 // of them may meet.
 const box=(x,y,w,h,more)=>({kind:'site',walkHeightMm:100,axisDeg:angle,points:[[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(at),...more})
 const pair=AtlasMapShapes.read([road(...[[0,-30000],[0,30000]].map(at)),box(-20000,0,20000,10000,{assetId:'a'}),box(0,0,20000,10000,{assetId:'b'})])
 const slide=dx=>AtlasMapEdits.modify(pair,1,{type:'move',dx:Math.round(dx*c),dy:Math.round(dx*s)})
 assert.equal(S.fuse(slide(1500),1),null)
 const one=S.fuse(slide(9000),1)
 assert.equal(one.shapes.length,2)
 assert.equal(one.shapes[one.index].assetId,'a')
 near(S.area(one.shape),310e6)
 assert.ok(one.shape.points.every(p=>back(p)[0]>-11001&&back(p)[0]<20001))
 // A small lot put down on a lawn becomes lawn, whichever of them is moved.
 const lawn=AtlasMapShapes.read([box(-20000,0,20000,20000,{assetId:'lawn',surface:'grass',walkHeightMm:0}),box(-2000,5000,6000,6000,{assetId:'small',surface:'gravel'})])
 for(const i of [0,1]){
  const {shape,shapes}=S.fuse(lawn,i)
  assert.deepEqual([shapes.length,shape.assetId,shape.surface,shape.walkHeightMm],[1,['lawn','small'][i],'grass',0])
 }
}
const moved=AtlasMapEdits.modify(saved.mapShapes,2,{type:'move',dx:1000,dy:600})
assert.ok(!moved[2].seed)
assert.deepEqual(moved[2].holes[0][0],[-12000,-14400])
const turned=AtlasMapEdits.modify(moved,2,{type:'rotate',degrees:33.88})
const resized=AtlasMapEdits.modify(turned,2,{type:'resize',widthMm:55000,depthMm:73000})
const look=scene(resized)
const serialize=data=>AtlasMapPresets.save(structuredClone(data))
for(const input of [saved,look]){
 const doc=serialize(input)
 assert.deepEqual(serialize(AtlasScene.decode(doc)),doc)
 const pad=doc.objects.at(-1)
 assert.equal(pad.code,'sidewalk.paving')
 assert.ok(pad.options.site)
 assert.equal(pad.sha256,ATLAS.items[pad.code].sha256)
 for(const view of [45,135,225,315]){
  const art=AtlasMapArt.parts(input.mapShapes,view,input.style,input.ink).at(-1)
  assert.ok(art.ground<0)
  assert.match(art.html,/fill-rule="evenodd"/)
  assert.doesNotMatch(art.html,/NaN|undefined|Infinity/)
 }
 for(const damage of [
  (o,p)=>o.site=false,(o,p)=>o.walkHeightMm=201,(o,p)=>o.widthMm++,
  (o,p)=>p.seed=[0,0],(o,p)=>p.angleDeg=360,(o,p)=>p.holes=[p.points],
  (o,p)=>p.holes=[[['<g>',2]]],(o,p)=>p.points.reverse().splice(1,1),
 ]){
  const copy=structuredClone(doc),o=copy.objects.at(-1).options
  damage(o,o.mapPreset)
  assert.throws(()=>AtlasScene.decode(copy))
 }
}
assert.throws(()=>AtlasScene.decode({...serialize(saved),mapBounds:[4,5,1,1]}))
const after=S.follow(saved.mapShapes,AtlasMapEdits.modify(saved.mapShapes,0,{type:'move',dx:1000,dy:0}))
assert.deepEqual(after[2].points[0],[-39000,-29000])
assert.deepEqual(after[2].holes,tile.holes)
const opened=S.follow(saved.mapShapes,saved.mapShapes.slice(1))
assert.equal(opened[1].seed,undefined)
assert.deepEqual(opened[1].points,tile.points)
// A lot dragged over streets lies on both sides of them as one piece, wherever the
// drag begins. A narrow strip beyond the last street is only a hand that went too far.
for(const angle of [0,14,75,151]){
 const c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180)
 const at=([x,y])=>[Math.round(x*c-y*s),Math.round(x*s+y*c)],m2=s=>S.area(s)/1e6
 const walk={walkWidthMm:3000,walkHeightMm:150}
 const net=scene([{...road(at([-60000,0]),at([60000,0])),widthMm:7200},{...road(at([-60000,30000]),at([60000,30000])),widthMm:6000,walks:{right:walk,left:walk}}])
 const lay=(a,b)=>{
  const {shape,issue}=draw(net,at(a),at(b))
  assert.ok(shape,issue)
  // No needle: every corner opens by more than a few degrees.
  for(const [i,[x,y]] of shape.points.entries()){
   const [a,b]=shape.points.at(i-1),[u,v]=shape.points[(i+1)%shape.points.length]
   assert.ok(((a-x)*(u-x)+(b-y)*(v-y))/Math.hypot(a-x,b-y)/Math.hypot(u-x,v-y)<.99,angle+' '+shape.points)
  }
  return shape
 }
 const holds=(shape,p)=>AtlasMapShapes.contains(shape.points,at(p))
 for(const [a,b] of [[[-20000,-15000],[15000,20000]],[[15000,20000],[-20000,-15000]],[[-20000,20000],[15000,-15000]]]){
  const lot=lay(a,b)
  assert.ok(Math.abs(m2(lot)-1225)<6&&holds(lot,[0,-14000])&&holds(lot,[0,19000]),angle+' '+m2(lot))
 }
 // Over the far kerb by less than a tile, and by more.
 for(const [y,want] of [[2000,525],[5500,525],[8000,805]])for(const [a,b] of [[[-20000,-15000],[15000,y]],[[15000,y],[-20000,-15000]]])
  assert.ok(Math.abs(m2(lay(a,b))-want)<6,angle+' '+y+' '+m2(lay(a,b)))
 // Over both streets: the land between them stays even where little of it is left.
 assert.ok(Math.abs(m2(lay([-20000,-15000],[15000,45000]))-2100)<8)
 assert.ok(Math.abs(m2(lay([-20000,-15000],[15000,34000]))-1575)<8)
 // Along a street and across another one: the strip beside the first was meant.
 const cross=scene([{...road(at([-60000,0]),at([-45000,0]),at([60000,0])),widthMm:7200},{...road(at([-45000,-40000]),at([-45000,0]),at([-45000,40000])),widthMm:6000}])
 for(const [a,b] of [[[-84000,-5300],[-20000,200]],[[-20000,200],[-84000,-5300]]]){
  const {shape,issue}=draw(cross,at(a),at(b))
  assert.ok(shape&&Math.abs(m2(shape)-352)<3,angle+' '+(issue||m2(shape)))
 }
 const past=draw(cross,at([-20000,15000]),at([-49500,-5000])).shape
 assert.ok(Math.abs(m2(past)-375)<3&&!holds(past,[-48500,5000])&&!holds(past,[-30000,-4500]),angle+' '+m2(past))
 // Its size and its preview leave out what streets and walks will hide.
 const flat=([x,y,z])=>[x,y-z],two=draw(net,at([-20000,-15000]),at([15000,45000]))
 assert.ok(Math.abs(S.open(two.shape,net.mapShapes)/1e6-35*(60-7.2-12))<4,angle+' '+S.open(two.shape,net.mapShapes)/1e6)
 const drawn=S.guide(two,net.mapShapes,0,flat,1)
 assert.match(drawn,/<mask id="lotOpen"/)
 assert.match(drawn,/stroke-dasharray/)
 const clear=draw(net,at([-20000,-30000]),at([15000,-12000]))
 assert.ok(Math.abs(S.open(clear.shape,net.mapShapes)-S.area(clear.shape))<1e5)
 if(!angle)assert.ok(!S.guide(clear,net.mapShapes,0,flat,1).includes('mask'))
 // It may begin on the asphalt or on a sidewalk, a press there lays nothing.
 assert.ok(Math.abs(m2(lay([-20000,1000],[15000,-15000]))-525)<6)
 assert.ok(Math.abs(m2(lay([-20000,25500],[15000,12000]))-472)<6)
 assert.ok(draw(net,at([0,1000])).issue&&draw(net,at([0,25500])).issue)
 // Where nothing of it would be seen there is no lot.
 for(const [a,b] of [[[-20000,-3000],[15000,3000]],[[-20000,24300],[15000,26700]],[[-20000,24300],[15000,35500]]])assert.ok(draw(net,at(a),at(b)).issue,angle+' '+a)
}
const partial=scene([road([-55000,-11000],[55000,11000])])
const cut=draw(partial,[-12000,5000],[15000,-8000]).shape
assert.ok(cut.points.length===4&&AtlasMapShapes.contains(cut.points,[-8000,1000])&&AtlasMapShapes.contains(cut.points,[13000,-3000]))
assert.ok(Math.abs(cut.axisDeg-11.31)<.01)
const prior=scene([road([-30000,-18000],[30000,18000]),road([-30000,18000],[30000,-18000])])
prior.mapSource='OpenStreetMap'
const restored=draw(prior,[0,12000])
assert.deepEqual(restored.bounds,[-30000,-18000,30000,18000])
assert.equal(restored.shape.points.length,3)
console.log('PASS · clipped lots, legacy crop, angle, joins, editable holes, all views, validation and save/reopen')

// A single closed way now has one editable inside bank per frontage, and
// inner rings use the opposite side. The input survey stays undoable.
const B=AtlasMapBlocks,walk={walkWidthMm:3000,walkHeightMm:150}
const initial=structuredClone(saved.mapShapes)
const around=B.perimeter(saved.mapShapes,tile,walk)
assert.deepEqual(saved.mapShapes,initial)
assert.equal(around.added,8)
assert.equal(around.banks.length,8)
assert.equal(around.splits.size,2)
for(const {index,source,key} of around.banks){
 assert.equal(key,source===0?'right':'left')
 const r=around.shapes[index]
 assert.deepEqual(r.walks,{[key]:walk})
 assert.equal(r.sourceAngleDeg,AtlasMapEdits.frame(r).angle)
 assert.ok(AtlasMapWalkArt.footprints(around.shapes,index,key,walk).length)
}
const again=B.perimeter(around.shapes,tile,walk)
assert.equal(again.shapes,around.shapes)
const single=B.perimeter(saved.mapShapes,tile,walk,B.sections(saved.mapShapes,tile)[1])
assert.equal(single.added,1)
assert.equal(single.shapes.filter(s=>s.walks).length,1)

// The long top road goes beyond both corners. Preserve its outside walk,
// junctions, directions and crossing stations when clipping the inside.
const p=[-24000,-16000],q=[24000,-16000],r=[24000,16000],s=[-24000,16000]
const outside={walkWidthMm:4200,walkHeightMm:100}
const through=scene([
 {...road([-48000,-16000],p,q,[48000,-16000]),walks:{left:outside},
  crossings:[.125,.5,.875].map(at=>({at,widthMm:3000}))},
 road(r,q),road(r,s),road(p,s)
]).mapShapes
const site=B.face(through,[0,0])
assert.deepEqual(B.sections(through,site).map(b=>b.key),['right','left','right','left'])
const paved=B.perimeter(through,site,walk)
assert.equal(paved.banks.length,4)
assert.equal(paved.added,4)
const ids=paved.splits.get(through[0].assetId)
assert.equal(ids.length,3)
for(const [i,index] of ids.entries()){
 const row=paved.shapes[index]
 assert.deepEqual(row.walks.left,outside)
 assert.deepEqual(row.walks.right,i===1?walk:undefined)
 assert.deepEqual(AtlasMapZebra.station(row,row.crossings[0].at),[36000*(i-1),-16000])
}
const changed=AtlasMapEdits.modify(paved.shapes,ids[1],AtlasMapFittings.change(paved.shapes[ids[1]],'right',outside))
assert.deepEqual(changed[ids[1]].walks.right,outside)
assert.deepEqual(changed[1].walks.left,walk)
assert.deepEqual(B.face(changed,[0,0]),site)
const file=serialize(scene(changed))
assert.deepEqual(serialize(AtlasScene.decode(file)),file)
assert.equal(new Set(file.objects.map(o=>o.instanceId)).size,file.objects.length)

// Also cover a virtual junction partway along a survey segment where the
// source has no vertex at the corner, and ignore a disconnected dead end.
const unsplit=scene([road([-48000,-16000],[48000,-16000]),road(q,r,s,p),road([-3000,-16000],[-3000,-4000])]).mapShapes
const clipped=B.perimeter(unsplit,B.face(unsplit,[0,0]),walk)
assert.equal(clipped.added,4)
assert.deepEqual(clipped.banks.find(b=>b.source===0).points,[p,q])
assert.equal(clipped.shapes[2],unsplit[2])
assert.ok(!clipped.shapes[0].walks)

// Every closed face in the real survey is served along its actual street
// boundary, including clipped portions of long ways. Only a sliver between two
// streets has no room. With the houses in place no walk runs into one: it is
// narrower or left out there. Asking again adds nothing.
const sample=AtlasMapData.sample()
const town=AtlasMapShapes.convert(sample,{x:0,y:0,w:sample.w,h:sample.h}).shapes
const surveyRoads=town.filter(s=>s.kind==='road')
const loops=B.faces(surveyRoads)
assert.ok(loops.length>=40)
const total={streets:0,served:0,laid:0,left:0,narrowed:0}
for(const f of loops){
 const length=[f.points,...f.holes].reduce((sum,ring)=>sum+ring.reduce((n,[x,y],i)=>
  n+Math.hypot(x-ring.at(i-1)[0],y-ring.at(i-1)[1]),0),0)
 const filled=B.perimeter(surveyRoads,f,walk)
 total.streets+=length
 total.served+=filled.banks.reduce((sum,b)=>sum+b.length,0)
 assert.equal(filled.blocked+filled.narrowed,0)
 assert.equal(B.perimeter(filled.shapes,f,walk).added,0)
 const between=B.perimeter(town,f,walk)
 assert.deepEqual(AtlasMapContacts.prepare(between.shapes).buildings.filter(h=>h.side),[])
 assert.equal(B.perimeter(between.shapes,f,walk).added,0)
 total.laid+=between.added
 total.left+=between.blocked
 total.narrowed+=between.narrowed
}
assert.ok(total.served>.97*total.streets,JSON.stringify(total))
assert.ok(total.laid>180&&total.left&&total.narrowed,JSON.stringify(total))
console.log('PASS · complete inside walks, holes, outside walks, partial roads, crossing stations, per-edge edit and',loops.length,'survey blocks clear of their houses')
