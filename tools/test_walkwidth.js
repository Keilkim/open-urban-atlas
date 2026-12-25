// Non-square sidewalks retain their real curb line and attachments on both banks.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','kits','avenue','inks','striping','contacts','roadjoins','sidecorners',
 'lots','forecourt','access','ground','constraints','plots','cornercuts','frontage','modulerow',
 'extrude','facility','daylight','buildings','mounts','scene','paving','snapping','slabs','handles','strokepath','walkstroke'])require('../app/'+file)
const P=AtlasPaving,G=AtlasGround,M=AtlasMounts,C=AtlasConstraints
const path='sidewalk.paving',street='road.straight',opening='drainage.curb_opening',dot='sidewalk.tactile.dot'
function item(id,code,[x,y,z],r,options={}){
 const {version,sha256}=ATLAS.items[code]
 return {...R.create(id,code,x,y,r,z,options),version,sha256}
}
for(const n of [0,1700,1801,12001,12100,'3000',NaN])assert.throws(()=>G.read(path,{walkWidthMm:n}))
assert.deepEqual(G.read(path,{site:true,walkWidthMm:6000}),{site:true})
const site=item('site',path,[0,0,0],0,{site:true})
assert.ok(!AtlasHandles.spans(site).some(s=>s.key==='walkWidthMm'))
function apply(objects,plan){
 assert.ok(!plan.message,plan.message)
 assert.equal(M.surfaceIssue(objects,plan.changes),null)
 const next=objects.map(o=>plan.changes.find(t=>t.instanceId===o.instanceId)||structuredClone(o))
 G.settleMany(next,objects.concat(plan.changes))
 assert.equal(next.length,objects.length)
 assert.deepEqual(AtlasScene.decode({...ATLAS.scene,objects:next}).objects,next)
 return next
}
for(const turn of [0,90,180,270])for(const side of [-1,1]){
 const at=(x,y,z=0)=>R.rot([x,side*y,z],turn).map((v,i)=>v+[320,-530,0][i])
 const road=item('road',street,at(0,0),turn,{lengthMm:40000})
 // Alt changes only the outer rows of a rectangle. The moving kerb
 // adjusts the neighbouring road, leaving its opposite edge fixed.
 const tiles=[0,1,2].flatMap(j=>[-3000,0,3000].map(x=>
   item('p'+j+x,path,at(x,5100+3000*j),turn,{pavingGroup:'g'})))
 const bankScene=[road,...tiles],outer=tiles[7]
 const both=P.planWidth(bankScene,outer,{...outer,options:{...outer.options,walkWidthMm:3500}},0)
 assert.equal(both.changes.length,7)
 const [narrowRoad,...bankTiles]=apply(bankScene,both)
 assert.equal(narrowRoad.options.roadWidthMm,6700)
 assert.deepEqual(narrowRoad.position,at(0,-250))
 assert.deepEqual(bankTiles.slice(3,6),tiles.slice(3,6))
 for(const i of [0,1,2,6,7,8]){
  assert.equal(bankTiles[i].options.walkWidthMm,3500)
  assert.deepEqual(bankTiles[i].position,at((i%3-1)*3000,i<3?4850:11350))
 }
 const tile=item('tile',path,at(0,5100),turn)
 const end=item('end',path,at(4500,5100),(turn+180)%360,{repeat:2})
 const left=item('left',path,at(-3000,5100),(turn+90)%360)
 const beyond=item('gap',path,at(-9100,5100),turn)
 const bank=item('bank',path,at(0,-5100),turn)
 const lot=item('lot',path,at(0,8100),turn,{site:true,repeat:2})
 const home=item('home','building.house',at(0,6600+ATLAS.items['building.house'].design.dimensions[1]/2),turn)
 const slope=item('slope','curb.ramp',at(4800,4650),(turn+(side>0?180:0))%360,{widthMm:1800})
 const host=G.attach(tile,G.context([road,tile]))
 function detail(id,code,y){
  const mount=M.contact(code,host,at(0,y,150),45,[tile,road],turn)
  return {...item(id,code,at(0,0),turn,{mount}),...M.pose(code,mount,host,null,{})}
 }
 const block=detail('block',dot,5100),drain=detail('drain',opening,3750)
 const last=detail('last',dot,5700)
 const crowded=[road,tile,block,last]
 const narrow=P.planWidth(crowded,tile,{...tile,options:{walkWidthMm:1800}})
 assert.match(M.surfaceIssue(crowded,narrow.changes).message,/점자블록/)
 // A lowering originally placed at the free edge should travel with that
 // edge even without a road. A stationary curb must retain its own cut.
 const bare=item('bare',path,at(0,5100),turn,{repeat:2})
 const back=item('back','curb.ramp',at(0,5550),(turn+(side<0?180:0))%360)
 const free=[bare,back],resize=AtlasHandles.spans(bare).find(s=>s.key==='walkWidthMm')
 const changed=apply(free,P.planWidth(free,bare,AtlasHandles.resized(bare,resize,side,side*600,0)))
 assert.deepEqual(changed[1].position,at(0,6150))
 assert.equal(G.context(changed).ramps.get('back').depth,3600)
 const rows=[road,tile,end,left,beyond,bank,lot,home,slope,block,drain]
 const saved=JSON.stringify(rows)
 // Dragging the inside grip moves the kerb into the carriageway. The
 // opposite bank, outward edge, lot and house must stay in place.
 const inside=P.planWidth(rows,tile,{...tile,options:{walkWidthMm:3600}},-side)
 const inner=apply(rows,inside)
 assert.equal(inner[0].options.roadWidthMm,6600)
 assert.deepEqual(inner[0].position,at(0,-300))
 assert.deepEqual(inner[1].position,at(0,4800))
 assert.deepEqual(inner[4].position,at(-9100,4500)) // separate strip on the same kerb
 assert.deepEqual(inner.slice(5,8),[bank,lot,home])
 assert.deepEqual(inner[8].position,at(4800,4050))
 assert.deepEqual(inner[9].position,block.position)
 assert.deepEqual(inner[10].position,at(0,3150,0))
 assert.equal(JSON.stringify(rows),saved)
 for(const width of [1800,3100,4700,12000]){
  const info=AtlasHandles.spans(tile).find(s=>s.key==='walkWidthMm')
  const after=AtlasHandles.resized(tile,info,-side,-side*(width-3000),0)
  const plan=P.planWidth(rows,tile,after)
  const next=apply(rows,plan)
  const [r,p,e,l,g,a,s,h,cut,t,d]=next
  for(const o of [p,e,l])assert.equal(o.options.walkWidthMm,width)
  assert.deepEqual(p.position,at(0,3600+width/2))
  assert.deepEqual(s.position,at(0,3600+width+1500))
  assert.deepEqual(h.position,at(0,3600+width+ATLAS.items[home.code].design.dimensions[1]/2))
  assert.deepEqual([r,g,a,cut],[road,beyond,bank,slope])
  assert.equal(G.context(next).ramps.get('slope').depth,width)
  assert.deepEqual(d.position,drain.position)
  assert.deepEqual(t.position,block.position)
  assert.equal(G.support(p,at(0,3600+width-1)).z,150)
  assert.equal(G.support(p,at(0,3600+width+1)),undefined)
  const b=C.bounds(p)
  assert.deepEqual(AtlasSnap.size(p),[b[2]-b[0],b[3]-b[1]])
  assert.equal(JSON.stringify(rows),saved)
  const still=apply(next,C.planWidth(next,r,{...r,options:{...r.options,roadWidthMm:13200}}))
  assert.deepEqual(still[1].position,at(0,6600+width/2))
  assert.deepEqual(still[9].position,at(0,8100,150))
  assert.deepEqual(still[10].position,at(0,6750,0))
  const from=tile.position.slice(0,2),stroke=AtlasWalkStroke.start([p],tile,from)
  AtlasWalkStroke.extend(stroke,at(6000,3600+width/2))
  const batch=AtlasWalkStroke.plan(stroke)
  assert.equal(batch.issue,null)
  // The new cells go on in the row that was pressed, with its width.
  assert.deepEqual(batch.tiles.map(o=>o.position),[at(3000,3600+width/2),at(6000,3600+width/2)])
  assert.ok(batch.tiles.every(o=>o.options.walkWidthMm===width))
 }
}
console.log('PASS sidewalk width, both curbs, 4 orientations, 10 cm grid, ramp, fixtures, site, building, painting, road reflow and JSON')
