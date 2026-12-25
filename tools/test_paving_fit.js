// node tools/test_paving_fit.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','kits','avenue','inks','striping','contacts','roadjoins','sidecorners',
 'lots','forecourt','access','ground','constraints','plots','cornercuts','frontage','modulerow',
 'extrude','facility','daylight','buildings','mounts','scene','paving','snapping','slabs','handles','assembly','maplayout','strokepath','walkstroke'])require('../app/'+file)
const P=AtlasPaving,C=AtlasConstraints
const paving='sidewalk.paving',road='road.straight'
function item(id,code,[x,y,z],rotation=0,options={}){
 const {version,sha256}=ATLAS.items[code]
 return {...R.create(id,code,x,y,rotation,z,options),version,sha256}
}
function reload(objects){
 assert.deepEqual(AtlasScene.decode({...ATLAS.scene,objects}).objects,objects)
}

// A 15 by 9 m site used to allow its middle strip to stack on its
// neighbour. Keep old strips separate and move new ones as one site.
{
 const pads=[-3000,0,3000].map((y,i)=>item('lot'+i,paving,[0,y,0],0,{repeat:5,site:true}))
 const move=(objects,dy,rotation=0)=>AtlasAssembly.plan(objects,objects[1],
  {...objects[1],position:[0,dy,0],rotation})
 assert.equal(move(pads,3000).blockerId,'lot2')
 assert.equal(move(pads,0,90).blockerId,'lot0')
 const single=pads.map(o=>({...o,options:{site:true}}))
 assert.equal(move(single,3000).blockerId,'lot2')
 const grouped=pads.map(o=>({...o,options:{...o.options,pavingGroup:'same'}}))
 const street=item('public',paving,[0,9000,0],0,{pavingGroup:'same'})
 const house=item('house','building.house',[0,0,150])
 const objects=[...grouped,street,house]
 reload(objects)
 const loaded=AtlasScene.decode({...ATLAS.scene,objects}).objects
 assert.deepEqual(AtlasAssembly.pavingGroup(loaded,loaded[1]),grouped)
 assert.deepEqual(AtlasAssembly.pavingGroup(loaded,loaded[3]),[street])
 // The house that stands on the lot goes with it.
 const result=move(loaded,3000)
 assert.deepEqual(result.changes.map(o=>o.instanceId).sort(),['house','lot0','lot1','lot2'])
 for(const o of result.changes){
  const prev=objects.find(t=>t.instanceId===o.instanceId)
  assert.deepEqual(o.position,[prev.position[0],prev.position[1]+3000,prev.position[2]])
 }
 const turned=move(loaded,0,90).changes.find(o=>o.instanceId==='house')
 assert.equal(turned.rotation,90)
 assert.deepEqual(turned.position,house.position)
 // A house that only leans over the edge of the lot stays where it is.
 const beside=objects.map(o=>o===house?{...o,position:[0,-6000,0]}:o)
 assert.equal(move(beside,3000).changes.length,3)
 // A lot may slide under a public walk, its house may not.
 const bare=loaded.filter(o=>o.instanceId!=='house')
 assert.equal(move(bare,6000).changes.length,3)
 assert.equal(move(loaded,6000).blockerId,'public')
 assert.equal(move(bare.concat(item('next',paving,[0,11000,0],0,{site:true})),6000).blockerId,'next')
 assert.deepEqual(loaded,objects)
}

// Draw from p to q and return the planned cells.
function stroke(objects,p,q,options={},rest={}){
 const state=AtlasWalkStroke.start(objects,item('draft',paving,p,0,options),p,{slack:1700,...rest})
 AtlasWalkStroke.extend(state,q)
 return AtlasWalkStroke.plan(state)
}
for(const turn of [0,90,180,270]){
 const at=(x,y)=>R.rot([x,y,0],turn)
 const site=[-3000,0,3000].map((y,i)=>item('s'+i,paving,at(0,y),turn,{site:true,repeat:5}))
 // A walk along a lot lies against its edge, from either end.
 for(const sign of [-1,1]){
  const row=stroke(site,at(-sign*6000,6350),at(sign*6000,5700))
  assert.equal(row.tiles.length,5)
  assert.deepEqual(P.grid(row.tiles).cols,5)
  for(const x of [-6000,-3000,0,3000,6000])assert.ok(row.tiles.some(o=>o.position.every((n,i)=>n===at(x,6000)[i])))
 }
 // Between a lot and a kerb it takes the width that is there. If that isn't
 // a usable width it keeps its 3 m at the kerb and lies on top of the lot.
 for(const w of [1700,1800,2800,2849,3000]){
  const street=item('road',road,at(1200,8100+w),turn,{repeat:3}),objects=site.concat(street)
  const result=stroke(objects,at(-6000,4500+w/2),at(6000,4500+w/2)),fit=w>=1800&&w%100===0?w:3000
  assert.equal(result.issue,null)
  assert.equal(result.tiles.length,5)
  assert.equal(P.grid(result.tiles).depth,fit)
  for(const tile of result.tiles){
   const [x,y]=R.rot(tile.position,-turn)
   assert.equal(y,4500+w-fit/2)
   assert.ok(Math.abs(x)<=6000)
   assert.equal(tile.options.walkWidthMm??3000,fit)
   assert.equal(C.occupied(street,C.bounds(tile)),0)
   assert.equal(C.check(objects,null,{...tile,options:{...tile.options,pavingGroup:'new'}}),null)
  }
 }
}

// The day-two city had 21 m by 14.9 m free inside its sidewalks. Keep
// the fitted end strip after saving, including for a reversed drag.
for(const turn of [0,90])for(const diff of [-100,100]){
 const at=(x,y)=>R.rot([x,y,0],turn)
 const banks=[item('top',paving,at(20,-8957),turn,{repeat:7}),
  item('bottom',paving,at(20,9043+diff),turn,{repeat:7})]
 for(const s of [1,-1])for(const x of [-11980,12020])
  banks.push(item('end'+x+'_'+s,paving,at(x,4500*s),(turn+90)%360,{repeat:2}))
 for(const s of [1,-1]){
  const p=at(-10000*s,-7000*s),q=at(10000*s,7000*s)
  const {tiles,box,issue}=stroke(banks,p,q,{site:true})
  assert.equal(issue,null)
  // The deeper strip is stored in pieces of up to 12 m.
  assert.equal(tiles.length,diff>0?6:5)
  for(const o of tiles.slice(4))assert.equal(o.options.walkWidthMm,3000+diff)
  const a=at(-10480,-7457),b=at(10520,7543+diff)
  assert.deepEqual(box,[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])])
  const pads=tiles.map((o,i)=>item('filled'+i,paving,o.position,o.rotation,o.options))
  assert.equal(pads.reduce((sum,o)=>{const [l,t,r,d]=C.bounds(o);return sum+(r-l)*(d-t)},0),21000*(15000+diff))
  for(const pad of pads)for(const bank of banks)assert.equal(C.occupied(bank,C.bounds(pad)),0)
  reload(banks.concat(pads))
  assert.deepEqual(stroke(banks.concat(pads),p,q,{site:true}).issue,{existing:true})
 }
}

// A user's 36 m by 30 m closed road stroke. Neither inner dimension is a
// multiple of 3 m. Both pairs of sides must meet the corner square exactly.
for(const width of [7200,8400,9600]){
 const roads=[
  item('top',road,[0,-14977,0],0,{repeat:6,roadWidthMm:width}),
  item('right',road,[18000,23,0],90,{lengthMm:30000+width,roadWidthMm:width}),
  item('bottom',road,[0,15023,0],180,{repeat:6,roadWidthMm:width}),
  item('left',road,[-18000,23,0],270,{lengthMm:30000+width,roadWidthMm:width})
 ]
 const original=structuredClone(roads),plan=P.block(roads,roads[0])
 assert.ok(plan)
 for(const arm of roads)assert.deepEqual(P.block(roads,arm),plan)
 const x=18000-width/2,y=15000-width/2,all=[...roads]
 let area=0,squares=0
 for(const tile of plan.tiles){
  assert.equal(tile.instanceId,undefined)
  const box=C.bounds(tile),[a,b,c,d]=box
  assert.ok(a>=-x&&c<=x&&b>=23-y&&d<=23+y)
  assert.ok(a===-x||c===x||b===23-y||d===23+y)
  if((a===-x||c===x)&&(b===23-y||d===23+y)){
   assert.equal(c-a,3000)
   assert.equal(d-b,3000)
   squares++
  }
  area+=(c-a)*(d-b)
  for(const o of all)assert.equal(C.occupied(o,box),0)
  all.push(item('pad'+all.length,paving,tile.position,tile.rotation,tile.options))
 }
 assert.equal(squares,4)
 assert.equal(area,4*x*y-(2*x-6000)*(2*y-6000))
 assert.equal(P.block(all,roads[1]),null)
 assert.equal(P.block(all.slice(0,-1),roads[2]).tiles.length,1)
 assert.equal(P.block(roads.slice(1),roads[1]),null)
 assert.equal(P.block(roads.concat(item('site',paving,[-x+1500,23,0],0,{site:true})),roads[0]),null)
 assert.equal(P.block(roads.concat(item('house','building.villa',[0,23-y+1500,0])),roads[2]),null)
 reload(all)
 assert.deepEqual(roads,original)
 if(width!==7200)continue

 // A later road width edit must consume length on the two adjacent
 // walks without pushing the far sidewalk through its own road.
 const grouped=all.map(o=>o.code!==paving?o:{...o,options:{...o.options,pavingGroup:'ring'}})
 function resize(objects,i,w){
  const before=objects[i]
  return C.planWidth(objects,before,{...before,options:{...before.options,roadWidthMm:w}})
 }
 function apply(objects,i,w){
  const {message,changes}=resize(objects,i,w)
  assert.ok(!message,message)
  assert.equal(AtlasMounts.surfaceIssue(objects,changes),null)
  const updates=new Map(changes.map(o=>[o.instanceId,o]))
  assert.equal(updates.size,changes.length)
  const next=objects.map(o=>updates.get(o.instanceId)||structuredClone(o))
  AtlasGround.settleMany(next,objects.concat(changes))
  assert.deepEqual(next.map(o=>o.instanceId),objects.map(o=>o.instanceId))
  for(const o of next.filter(o=>o.code===paving)){
   for(const other of next)if(o!==other&&[paving,road].includes(other.code))
    assert.equal(C.occupied(other,C.bounds(o)),0)
  }
  reload(next)
  return next
 }
 for(const i of [0,1,2,3])for(const w of [3000,6000,8400,9600,13200,19200]){
  const next=apply(grouped,i,w)
  const axis=1-i%2,opposite=roads[(i+2)%4].position[axis]
  for(const [j,o] of grouped.entries())if(o.code===paving&&Math.abs(o.position[axis]-opposite)===5100)
   assert.deepEqual(next[j],o)
  assert.deepEqual(apply(next,i,width).slice(4),grouped.slice(4))
 }
 assert.ok(resize(grouped,2,4500).message) // 1350 mm shift cannot be represented.
 const host=grouped.find(o=>o.position[0]===-12900&&o.position[1]===5123)
 const details=[item('tree','landscape.sapling',[-12500,5573,150]),
  item('station','transit.subway_entrance',[12600,823,150]),
  item('light','street_furniture.streetlight',[8137,9985,150]),
  item('dot','sidewalk.tactile.dot',[-12900,5123,150],90,{mount:{id:host.instanceId,x:0,y:0,face:0}})]
 const fitted=apply(grouped.concat(details),2,9600)
 const [tree,station,light,dot]=fitted.slice(-4)
 assert.equal(C.check(fitted,null,tree),null)
 assert.equal(C.check(fitted,null,station),null)
 assert.deepEqual(light.position,[8137,8785,150])
 assert.equal(dot.options.mount.id,host.instanceId)
 assert.equal(dot.rotation,90)
}
// Orthogonal imports split long straight roads into several native objects.
// Crossroads and a T branching away from the site still bound a single face.
// The cell that closes a row can have any whole number of millimetres.
for(const n of [0,99,150.5,12100,'1800',Infinity])assert.throws(()=>AtlasGround.read(paving,{lengthMm:n}))
for(const [options,expected] of [[{lengthMm:437},{lengthMm:437}],[{lengthMm:3000,walkWidthMm:2849},{lengthMm:3000,walkWidthMm:2849}],
 [{site:true,lengthMm:1234,walkWidthMm:4711},{site:true,lengthMm:1234,walkWidthMm:4711}],
 [{site:true,lengthMm:20,walkWidthMm:6000},{site:true}]])assert.deepEqual(AtlasGround.read(paving,options),expected)
for(const [w,h,cross,tee] of [[36,30,0,false],[36,30,0,true],[90,90,8,false],[120,100,0,false]]){
 const lines=[
  [[-cross,0],[w+cross,0]],[[w,-cross],[w,h+cross]],
  [[-cross,h],[w+cross,h]],[[0,-cross],[0,h+cross]]
 ]
 if(tee)lines.push([[w/2,-10],[w/2,0]])
 const rect={x:-10,y:-10,w:w+20,h:h+20}
 function convert(lines){
  const roads=lines.map(points=>({points,tags:{highway:'residential',width:'7.2'}}))
  return AtlasMapLayout.convert({roads,buildings:[]},rect,{align:false}).objects
 }
 const roads=convert(lines),plan=P.block(roads,roads[0])
 assert.ok(plan)
 const perimeter=roads.filter(o=>o.position[0]!==0||o.rotation===0)
 for(const arm of perimeter)assert.deepEqual(P.block(roads,arm),plan)
 if(w>86){
  assert.ok(roads.length>4)
  const broken=roads.slice(1)
  assert.ok(broken.every(o=>!P.block(broken,o)))
 }
 const initial=roads.concat(plan.tiles.map((o,i)=>item('p'+i,paving,o.position,o.rotation,{...o.options,pavingGroup:'ring'})))
 let objects=initial
 const x=w*500-3600,y=h*500-3600,box=[-x,-y,x,y],depths=[3000,3000,3000,3000]
 function verify(){
  let area=0
  const inner=[-x+depths[0],-y+depths[1],x-depths[2],y-depths[3]]
  for(const p of objects.slice(roads.length)){
   const b=C.bounds(p)
   assert.deepEqual(AtlasSnap.size(p),[b[2]-b[0],b[3]-b[1]])
   assert.ok(AtlasGround.support(p,p.position))
   assert.ok(!AtlasGround.support(p,[b[2]+10,b[3]+10,0]))
   assert.ok(b[0]>=-x&&b[1]>=-y&&b[2]<=x&&b[3]<=y)
   assert.equal(C.occupied(p,inner),0)
   for(const other of objects)if(other!==p)assert.equal(C.occupied(other,b),0)
   area+=(b[2]-b[0])*(b[3]-b[1])
  }
  assert.equal(area,4*x*y-(inner[2]-inner[0])*(inner[3]-inner[1]))
  reload(objects)
 }
 function resize(edge,width){
  const u=1-edge%2
  const p=objects.slice(roads.length).find(o=>C.bounds(o)[edge]===box[edge]&&Math.abs(o.position[u])<=1500)
  const result=P.planWidth(objects,p,{...p,options:{...p.options,walkWidthMm:width}})
  assert.ok(!result.message,result.message)
  const byId=new Map(result.changes.map(o=>[o.instanceId,o]))
  assert.equal(byId.size,result.changes.length)
  objects=objects.map(o=>byId.get(o.instanceId)||o)
  depths[edge]=width
  assert.deepEqual(objects.slice(0,roads.length),roads)
  verify()
 }
 verify()
 for(const [edge,size] of [[1,3100],[3,2400],[0,4600],[2,1800],[1,2900]])resize(edge,size)
 // A subsequent change to the street itself must preserve each walk width.
 const previous=objects
 for(const width of [9600,7200]){
  const road=objects[0]
  const plan=C.planWidth(objects,road,{...road,options:{...road.options,roadWidthMm:width}})
  assert.ok(!plan.message,plan.message)
  const updates=new Map(plan.changes.map(o=>[o.instanceId,o]))
  objects=objects.map(o=>updates.get(o.instanceId)||o)
  for(const pad of objects.slice(roads.length)){
   for(const other of objects)if(other!==pad)assert.equal(C.occupied(other,C.bounds(pad)),0)
  }
  reload(objects)
 }
 assert.deepEqual(objects.slice(roads.length),previous.slice(roads.length))
 objects=previous
 for(const edge of [0,1,2,3])resize(edge,3000)
 assert.deepEqual(objects,initial)
 // Earlier versions encoded the short pad by rotating the whole tile.
 objects=initial.map(o=>{
  if(o.code!==paving||!o.options.lengthMm)return o
  const {lengthMm,...options}=o.options
  return {...o,rotation:90-o.rotation,options:{...options,walkWidthMm:lengthMm,repeat:1}}
 })
 verify()
 resize(1,3100)
 resize(0,4400)
}
console.log('PASS · lot corners, split roads, closed banks, independent widths, road edits, fixtures, mounts and reload')
