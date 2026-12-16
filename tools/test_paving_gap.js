// A drag between two bands of paving widens only the cells it reaches.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','kits','avenue','inks','striping','contacts','roadjoins','sidecorners',
 'lots','forecourt','access','ground','constraints','cornercuts','frontage','modulerow',
 'extrude','facility','daylight','buildings','mounts','scene','paving','snapping','slabs','handles'])require('../app/'+file)
const P=AtlasPaving,G=AtlasGround,C=AtlasConstraints
const paving='sidewalk.paving'
function item(id,code,[x,y,z],rotation=0,options={}){
 const {version,sha256}=ATLAS.items[code]
 return {...R.create(id,code,x,y,rotation,z,options),version,sha256}
}
for(const turn of [0,90,180,270]){
 const at=(x,y,z=0)=>R.rot([x,y,z],turn)
 const tile=(id,x,y,options={})=>item(id,paving,at(x,y),turn,options)
 const rows=[item('north','road.straight',at(0,0),turn,{lengthMm:24000}),
  item('south','road.straight',at(0,17400),turn,{lengthMm:24000})]
 for(let i=-3;i<=3;i++)for(const y of [5100,8100,12300])rows.push(tile('t'+i+'-'+y,i*3000,y))
 const seed=tile('new',0,8100),raw=at(0,10200)
 // Even when snapping lands on a real slab, the pointer is in the gap.
 const stroke=P.start(rows,seed,raw),old=JSON.stringify(rows)
 assert.equal(stroke.gap.width,1200)
 assert.deepEqual(P.extend(stroke,stroke.origin).changes,[stroke.gap.preview])
 const changes=[stroke.gap.preview,...P.extend(stroke,at(9000,10200)).changes]
 assert.equal(changes.length,4)
 assert.equal(P.extend(stroke,at(0,10200)).changes.length,0)
 changes.push(...P.extend(stroke,at(-9000,10200)).changes)
 assert.equal(changes.length,7)
 assert.equal(new Set(changes.map(o=>o.instanceId)).size,7)
 assert.equal(JSON.stringify(rows),old)
 for(const changed of changes)assert.equal(changed.options.walkWidthMm,4200)
 const next=rows.map(o=>changes.find(t=>t.instanceId===o.instanceId)||o)
 G.settleMany(next,[...rows,...changes])
 assert.deepEqual(AtlasScene.decode({...ATLAS.scene,objects:next}).objects,next)
 for(let i=-3;i<=3;i++){
  const tiles=next.filter(o=>o.instanceId.startsWith('t'+i+'-'))
  const axis=turn%180?0:1
  const spans=tiles.map(C.bounds).sort((a,b)=>a[axis]-b[axis])
  for(const j of [1,2])assert.equal(spans[j-1][axis+2],spans[j][axis])
  assert.equal(spans[2][axis+2]-spans[0][axis],10200)
 }
 assert.equal(P.start(next,seed,raw).gap,undefined)
 assert.equal(P.start(rows,seed).gap,undefined)
 assert.equal(P.start(rows,seed,at(0,8100)).gap,undefined)
 const obstacle=item('blocked','curb.ramp',at(6000,10200),turn)
 const limited=P.start([...rows,obstacle],seed,raw)
 assert.equal(P.extend(limited,at(9000,10200)).changes.length,2)
}

const a=item('a',paving,[0,0,0]),b=item('b',paving,[0,4200,0])
const spot=[0,2100,0],seed=item('seed',paving,spot)
for(const bad of [
 {...b,options:{walkHeightMm:0}},{...b,options:{site:true}},
 {...b,position:[0,4200,100]},{...b,position:[0,4201,0]},
 {...b,position:[0,6000,0]},{...b,position:[300,4200,0]}
])assert.equal(P.start([a,bad],seed,spot).gap,undefined)
for(const c of ['road.straight','building.house','sidewalk.driveway','curb.ramp','crossing.assembly'])
 assert.equal(P.start([a,b,item('blocked',c,spot)],seed,spot).gap,undefined)
const ramp=item('ramp','curb.ramp',[0,450,0],0,{widthMm:1800})
assert.equal(P.start([a,b,ramp],seed,spot).gap,undefined)
const dot=item('dot','sidewalk.tactile.dot',[0,0,150],0,{mount:{id:'a',x:0,y:0,face:0}})
const original=[a,b,dot],stroke=P.start(original,seed,spot)
const {changes}=P.extend(stroke,spot)
const next=original.map(o=>changes.find(t=>t.instanceId===o.instanceId)||o)
G.settleMany(next,[...original,...changes])
assert.equal(next.length,3)
assert.deepEqual(next[2].position,dot.position)
assert.deepEqual(AtlasScene.decode({...ATLAS.scene,objects:next}).objects,next)
console.log('PASS narrow paving gaps, 4 views, continuous fill, individual station, opposite banks, protection and reload')
