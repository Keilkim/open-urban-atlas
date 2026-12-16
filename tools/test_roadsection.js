// node tools/test_roadsection.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','kits','avenue','inks','striping','contacts','roadjoins','sidecorners',
 'lots','forecourt','access','ground','constraints','cornercuts','frontage','modulerow',
 'extrude','facility','daylight','buildings','mounts','scene','paving','snapping','slabs','handles','intersections'])require('../app/'+file)
const C=AtlasConstraints,road='road.straight',walk='sidewalk.paving',paint='traffic_control.marking.arrow'
function item(id,code,[x,y,z],rotation=0,options={}){
 const {version,sha256}=ATLAS.items[code]
 return {...R.create(id,code,x,y,rotation,z,options),version,sha256}
}
function reload(objects){
 assert.deepEqual(AtlasScene.decode({...ATLAS.scene,objects}).objects,objects)
}
for(const turn of [0,90,180,270]){
 const at=(x,y=0,z=0)=>R.rot([x,y,z],turn).map((n,i)=>n+[315,-923,0][i])
 const u=turn%180?1:0,pos=x=>at(x)[u]
 const main=item('main',road,at(0),turn,{repeat:5})
 const fixed=item('other',road,at(21600),turn)
 const crossing=item('cross',R.crossing,at(0),turn,{roadWidthMm:7200,widthMm:3000,signals:true})
 const paving=item('paving',walk,at(0,5100),turn)
 const tree=item('tree','landscape.sapling',at(0,5100,150),turn)
 const marked=item('arrow',paint,at(-10500,1000),turn,{mount:{id:'main',x:-10500,y:1000,face:0}})
 const objects=[main,fixed,crossing,paving,tree,marked],original=structuredClone(objects)
 const split=(a,b,w=9600,world=objects)=>C.splitWidth(world,main,pos(a),pos(b),w,['low','high'])
 for(const width of [6000,8400,9600,13200]){
  const {objects:next,message,selected}=split(4500,-4500,width)
  assert.ok(!message,message)
  assert.equal(selected,'main')
  assert.equal(next.length,objects.length+2)
  const [low,mid,high,other,cross,tile,moved,arrow]=next
  assert.equal(mid.options.lengthMm,9000)
  assert.equal(mid.options.roadWidthMm,width)
  assert.equal(cross.options.roadWidthMm,width)
  assert.deepEqual(tile.position,at(0,width/2+1500))
  assert.deepEqual(moved.position,at(0,width/2+1500,AtlasGround.surface(next,moved.position).z))
  assert.deepEqual(other,fixed)
  assert.deepEqual(arrow.position,marked.position)
  assert.equal(arrow.options.mount.id,turn>=180?'high':'low')
  for(const end of [low,high]){
   assert.equal(end.options.lengthMm,13500)
   assert.equal(end.options.roadWidthMm,undefined)
   assert.equal(end.options.repeat,undefined)
  }
  assert.equal(C.bounds(low)[u],C.bounds(main)[u])
  assert.equal(C.bounds(high)[u+2],C.bounds(main)[u+2])
  assert.equal(C.bounds(low)[u+2],C.bounds(mid)[u])
  assert.equal(C.bounds(high)[u],C.bounds(mid)[u+2])
  reload(next)
 }
 assert.equal(split(4500,18000).objects.length,objects.length+1)
 assert.ok(split(0,9000).message) // Crossing straddles the seam.
 assert.ok(split(-10500,9000).message) // A road arrow cannot straddle hosts.
 assert.ok(split(-800,800,6000,[main,paving]).message) // Unchanged road under a shifted pad.
 assert.ok(split(0,50).message)
 assert.ok(split(0,10500,7200).message)
 assert.ok(split(0,10500,9700).message)
 assert.deepEqual(objects,original)

 // A road can narrow around an occupied lane, never through a vehicle
 // or into an adjacent cycleway. Endpoints and nearby roads stay fixed.
 const car=item('car','vehicle.car',at(0,1750),turn)
 const bike=item('bike','road.lane.bike',at(0,-2200),(turn+180)%360)
 const traffic=[main,car,bike]
 const narrow=split(-4800,4800,6000,traffic)
 assert.ok(!narrow.message,narrow.message)
 assert.deepEqual(narrow.objects.find(o=>o.instanceId==='bike').position,at(0,-2100))
 assert.deepEqual(narrow.objects.find(o=>o.instanceId==='car'),car)
 reload(narrow.objects)
 assert.match(split(-4800,4800,3000,traffic).message,/겹쳐/)
 assert.match(split(0,4800,6000,traffic).message,/걸쳐/)
 const neighbour=item('next',road,at(21600),turn)
 const far=item('far','vehicle.taxi',at(21600,-2600),turn)
 const widthPlan=C.planWidth([main,neighbour,far],main,{...main,options:{...main.options,roadWidthMm:6000}})
 assert.deepEqual(widthPlan.changes.find(o=>o.instanceId==='far').position,at(21600,-2100))
 assert.deepEqual(far.position,at(21600,-2600))
 assert.deepEqual(bike.position,at(0,-2200))

 // Cutting 300 mm before the side road's edge used to shrink the entire
 // 6 m bend to 300 mm. The protected interval ends exactly at its tangent.
 const leg=item('leg',road,at(-2600,-9200),turn,{lengthMm:30800})
 const branch=item('branch',road,at(9200,2800),(turn+90)%360,{lengthMm:31200})
 const bend=[leg,branch],before=structuredClone(bend)
 const segment=(b,scene=bend)=>C.splitWidth(scene,leg,pos(b),pos(-6000),8400,['a','b'])
 assert.match(segment(5300).message,/코너/)
 assert.match(segment(-300).message,/코너/)
 assert.deepEqual(bend,before)
 const tangent=segment(-400)
 assert.ok(!tangent.message,tangent.message)
 const [node]=AtlasRoadJoins.resolve(tangent.objects).nodes
 assert.equal(node.kind,'bend')
 assert.equal(node.radius,6000)
 const raised={...branch,position:at(9200,2800,150)}
 assert.ok(segment(5300,[leg,raised]).objects)

 // Without snapping, a branch can end inside either half of the through
 // deck. Keep the T and its far endpoint when narrowing, then widening.
 const v=1-u
 for(const tip of [2500,-2600])for(const sign of [-1,1]){
  const spur=item('spur',road,at(0,sign*(tip+10800)),(turn+90)%360,{repeat:3})
  const auto=item('auto','vehicle.car',at(1300,sign*10500),(turn+90)%360)
  const layout=[main,spur,auto]
  const narrowed=split(-11200,11200,3000,layout)
  assert.ok(!narrowed.message,narrowed.message)
  const validate=(list,w)=>{
   const [n,...other]=AtlasRoadJoins.resolve(list).nodes
   assert.equal(other.length,0)
   assert.equal(n.kind,'tee')
   assert.equal(n.radius,6000)
   const b=C.bounds(list.find(o=>o.instanceId==='spur'))
   const axis=a=>at(0,a)[v]
   assert.deepEqual([b[v],b[v+2]],[axis(sign*Math.sign(tip)*w/2),axis(sign*(tip+21600))].sort((a,b)=>a-b))
   assert.deepEqual(list.find(o=>o.instanceId==='auto'),auto)
   reload(list)
  }
  validate(narrowed.objects,3000)
  let deck=main,world=layout
  for(const w of [3000,7200]){
   const updated={...deck,options:{...deck.options,roadWidthMm:w}}
   const result=C.planWidth(world,deck,updated)
   assert.ok(!result.message,result.message)
   world=world.map(o=>result.changes.find(c=>c.instanceId===o.instanceId)||o)
   validate(world,w)
   deck=updated
  }
  if(tip<0){
   const atMouth={...auto,position:at(1300,sign*250)}
   assert.equal(split(-11200,11200,3000,[main,spur,atMouth]).blockerId,'auto')
  }
 }
 // A wider stretch can reach a side road that previously had no contact.
 // Neither slicing the opening nor shaving the whole corner away is safe.
 for(const x of [9400,7500]){
  const side=item('side',road,at(x,15300),(turn+90)%360,{repeat:3})
  const streets=[main,side]
  assert.match(split(-11200,11200,13200,streets).message,/코너/)
  const retry=split(-11200,18000,13200,streets)
  assert.ok(!retry.message,retry.message)
  const [joint]=AtlasRoadJoins.resolve(retry.objects).nodes
  assert.equal(joint.kind,'tee')
  assert.ok(joint.radius>0)
  reload(retry.objects)
  assert.ok(split(-9000,2000,13200,streets).objects)
 }
}
// Preserve the corner setting on the new run containing the old junction.
const west=item('original',road,[0,0,0],0,{lengthMm:60000,intersections:[{roadId:'arm',fullCorners:[0]}]})
const arm=item('arm',road,[-18000,0,0],90,{lengthMm:21600})
const cut=(a,b)=>C.splitWidth([west,arm],west,a,b,8400,['left','right'])
assert.ok(cut(-18000,9000).message)
assert.match(cut(-9000,9000).message,/코너/)
const {objects,message}=cut(-6000,6000)
assert.ok(!message,message)
assert.deepEqual(objects[0].options.intersections,west.options.intersections)
assert.equal(objects[1].options.intersections,undefined)
assert.equal(objects[2].options.intersections,undefined)
reload(objects)
console.log('PASS · precise road sections, 4 directions, isolated widths, mounts, crossings, corner settings, overlap safety and reload')
