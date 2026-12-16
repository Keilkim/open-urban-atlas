// node tools/test_paving_fit.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','kits','avenue','inks','striping','contacts','roadjoins','sidecorners',
 'lots','forecourt','access','ground','constraints','cornercuts','frontage','modulerow',
 'extrude','facility','daylight','buildings','mounts','scene','paving','snapping','slabs','handles','assembly'])require('../app/'+file)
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
 const result=move(loaded,3000)
 assert.equal(result.changes.length,3)
 for(const o of result.changes){
  const prev=grouped.find(t=>t.instanceId===o.instanceId)
  assert.equal(o.position[1],prev.position[1]+3000)
 }
 assert.equal(move(loaded,6000).blockerId,'public')
 assert.deepEqual(loaded,objects)
}

for(const turn of [0,90,180,270]){
 const at=(x,y)=>R.rot([x,y,0],turn)
 const site=[-3000,0,3000].map((y,i)=>item('s'+i,paving,at(0,y),turn,{site:true,repeat:5}))
 const drag=(objects,p,q)=>{
  const seed=item('draft',paving,p)
  const snapped={...seed,...AtlasSnap.resolve(seed,objects,100,450)}
  const stroke=P.start(objects,snapped,p)
  return P.area(stroke,q)
 }
 for(const sign of [-1,1]){
  // The visible corners are on top of the curb, so pointer coordinates
  // projected onto z=0 can differ by the height of the raised site.
  const p=at(-sign*7500-150,4350),end=at(sign*7500-150,7350)
  const start=P.start(site,item('press',paving,p),p)
  const row=P.area(start,end)
  assert.equal(row.tiles.length,5)
  assert.deepEqual(P.grid(row.tiles).cols,5)
  for(const x of [-6000,-3000,0,3000,6000])assert.ok(row.tiles.some(o=>o.position.every((n,i)=>n===at(x,6000)[i])))
  const side=at(-sign*10500,-4500)
  assert.notEqual(P.rangeKey(start,end),P.rangeKey(start,side))
  assert.equal(P.area(start,side).tiles.length,3)
  assert.deepEqual(P.area(start,end),row)
 }
 // Starting over the site itself must still be rejected. Alt disables fit.
 assert.ok(drag(site,at(0,3000),at(6000,3000)).issue)
 const seed=item('seed',paving,at(-7500,4500))
 assert.ok(P.area(P.start(site,seed),at(7500,7500)).issue)
 for(const w of [1700,1800,2800,2849,3000]){
  const objects=site.concat(item('road',road,at(1200,8100+w),turn,{repeat:3}))
  const result=drag(objects,at(-6000,4500+w/2),at(6000,4500+w/2))
  if(w<1800||w%100){
   assert.ok(result.issue)
   assert.equal(result.tiles.length,0)
   continue
  }
  assert.equal(result.tiles.length,5)
  assert.equal(P.grid(result.tiles).depth,w)
  for(const tile of result.tiles){
   const [x,y]=R.rot(tile.position,-turn)
   assert.equal(y,4500+w/2)
   assert.ok(Math.abs(x)<=6000)
   assert.equal(tile.options.walkWidthMm??3000,w)
   for(const obj of objects)assert.equal(C.occupied(obj,C.bounds(tile)),0)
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
  const p=at(-9000*s,-6000*s),q=at(9000*s,6000*s)
  const draft=item('site',paving,p,0,{site:true})
  const {tiles,box,issue}=P.rectangle(P.start(banks,draft,p),q)
  assert.ok(!issue)
  assert.equal(tiles.length,5)
  assert.equal(tiles[4].options.walkWidthMm,3000+diff)
  const a=at(-10480,-7457),b=at(10520,7543+diff)
  assert.deepEqual(box,[Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])])
  const pads=tiles.map((o,i)=>item('filled'+i,paving,o.position,o.rotation,o.options))
  for(const pad of pads)for(const bank of banks)assert.equal(C.occupied(bank,C.bounds(pad)),0)
  reload(banks.concat(pads))
  const again=P.rectangle(P.start(banks.concat(pads),draft,p),q)
  assert.ok(!again.issue)
  assert.equal(again.tiles.length,0)
  assert.ok(P.rectangle(P.start(banks,draft),q).issue)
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
console.log('PASS · lot corners, narrow gaps, 4 directions, closed roads, later width changes, fixtures, mounts and reload')
