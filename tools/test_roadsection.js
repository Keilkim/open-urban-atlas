// node tools/test_roadsection.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','kits','avenue','inks','striping','contacts','roadjoins','sidecorners',
 'lots','forecourt','access','ground','constraints','cornercuts','frontage','modulerow',
 'extrude','facility','daylight','buildings','mounts','scene','paving','snapping','slabs','handles','intersections','plots','plotedges','setfit'])require('../app/'+file)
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
 // A slab across both ends is cut there, and only its middle follows the kerb.
 {
  const {objects:next,message}=split(-800,800,6000,[main,paving])
  assert.ok(!message,message)
  const laid=next.filter(o=>o.code===walk).map(o=>C.bounds(o)),v=1-u
  const box=(a,b,c,d)=>{const p=at(a,b),q=at(c,d);return [0,1].map(i=>Math.min(p[i],q[i])).concat([0,1].map(i=>Math.max(p[i],q[i])))}
  assert.deepEqual(laid.map(String).sort(),[box(-1500,3600,-800,6600),box(-800,3000,800,6000),box(800,3600,1500,6600)].map(String).sort())
  assert.equal(new Set(next.map(o=>o.instanceId)).size,next.length)
  reload(next)
 }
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
 assert.match(segment(5300).message,/모퉁이/)
 assert.match(segment(-300).message,/모퉁이/)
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
  assert.match(split(-11200,11200,13200,streets).message,/모퉁이/)
  const retry=split(-11200,18000,13200,streets)
  assert.ok(!retry.message,retry.message)
  const [joint]=AtlasRoadJoins.resolve(retry.objects).nodes
  assert.equal(joint.kind,'tee')
  assert.ok(joint.radius>0)
  reload(retry.objects)
  assert.ok(split(-9000,2000,13200,streets).objects)
 }
}
// A sidewalk along the whole street: beside the part with another width it follows
// the kerb, everywhere else it lies where it was. The same with a lot behind it.
for(const turn of [0,90,180,270])for(const width of [6000,9600,13200])for(const back of ['none','behind','under'])for(const [a,b] of [[-4500,4500],[-5200,3700],[-18000,2000]]){
 const at=(x,y=0,z=0)=>R.rot([x,y,z],turn),u=turn%180?1:0
 const main=item('main',road,at(0),turn,{repeat:5}),shift=width/2-3600
 const cells=[-1,1].flatMap(s=>Array.from({length:12},(_,i)=>item('w'+s+i,walk,at(-16500+i*3000,s*5100),turn,{pavingGroup:'g'+s})))
 const lots=back==='none'?[]:Array.from({length:4},(_,i)=>item('lot'+i,walk,at(0,(back==='behind'?8100:5100)+i*3000),turn,{site:true,repeat:12,pavingGroup:'lot'}))
 const tree=item('tree','landscape.sapling',at(-1500,5100,150),turn),far=item('far','landscape.sapling',at(13500,5100,150),turn)
 const before=[main,...lots,...cells,tree,far],{objects:next,message}=C.splitWidth(before,main,at(a)[u],at(b)[u],width,['low','high'])
 const what=[turn,width,back,a].join(' ')
 assert.ok(!message,what+message)
 const seen=([x,y],site)=>next.filter(o=>o.code===walk&&!!o.options.site===site).filter(o=>{
  const [l,t,r,q]=C.bounds(o),[p,s]=at(x,y)
  return p>l&&p<r&&s>t&&s<q
 })
 for(let x=-17850;x<18000;x+=300)for(const s of [-1,1]){
  const out=x>a&&x<b?shift:0
  for(const [y,n] of [[3550,0],[3650,1],[6550,1],[6650,0]])assert.equal(seen([x,s*(y+out)],false).length,n,what+' '+[x,s*y])
  // No bare strip opens between the walk and the lot.
  if(back!=='none'&&s>0)assert.ok(seen([x,6650+out],true).length,what+' lot '+x)
 }
 for(const lot of lots)assert.deepEqual(next.find(o=>o.instanceId===lot.instanceId),lot)
 assert.deepEqual(next.find(o=>o.instanceId==='tree').position.slice(0,2),at(-1500,5100+shift).slice(0,2))
 assert.deepEqual(next.find(o=>o.instanceId==='far').position,far.position)
 // The part has a group of its own, so that a second change moves only that part.
 const groups=[...new Set(next.filter(o=>o.code===walk&&!o.options.site&&C.bounds(o)[u]>=Math.min(at(a)[u],at(b)[u])-1&&C.bounds(o)[u+2]<=Math.max(at(a)[u],at(b)[u])+1).map(o=>o.options.pavingGroup))]
 assert.equal(groups.length,2)
 assert.ok(next.filter(o=>groups.includes(o.options.pavingGroup)).every(o=>C.bounds(o)[u+2]<=Math.max(at(a)[u],at(b)[u])+1))
 reload(next)
}
// A wider street has wider corners. The crossings right behind them slide outwards
// along their own street, as little as they can, and never past the junction.
for(const turn of [0,90,180,270])for(const name of ['main','side'])for(const width of [8400,9600,13200]){
 const at=(x,y=0)=>R.rot([x,y,0],turn),options={roadWidthMm:7200,widthMm:3000,signals:true}
 const main=item('main',road,at(-3600),turn,{repeat:8}),side=item('side',road,at(0,14400),(turn+90)%360,{repeat:4})
 const walks=long=>[item('a',R.crossing,at(-11100),turn,options),item('b',R.crossing,at(0,11100),(turn+90)%360,options),...long]
 const widen=(world,target)=>{
  const plan=C.planWidth(world,target,{...target,options:{...target.options,roadWidthMm:width}})
  assert.ok(!plan.message,plan.message)
  const after=world.map(o=>plan.changes.find(c=>c.instanceId===o.instanceId)||o)
  return {after,...AtlasSnap.clearCrossings(world,after)}
 }
 const world=[main,side,...walks([])],{after,objects:next,moved}=widen(world,name==='main'?main:side)
 assert.equal(AtlasSnap.lostCrossings(world,after,true).length,2)
 assert.equal(moved.length,2)
 assert.deepEqual(AtlasSnap.lostCrossings(world,next,true),[])
 const back=(id,list=next)=>R.rot(list.find(o=>o.instanceId===id).position,(360-turn)%360).map(Math.round)
 const [ax,ay]=back('a'),[bx,by]=back('b')
 assert.ok(ax<-11100&&ax>-18000&&!ay,ax+' '+ay)
 assert.ok(by>11100&&by<18000&&!bx,bx+' '+by)
 // One step nearer to the corner is in the curve.
 const nearer=next.map(o=>o.instanceId==='a'?{...o,position:at(ax+20)}:o)
 assert.equal(AtlasSnap.lostCrossings(world,nearer,true).length,1)
 for(const o of next)if(!'ab'.includes(o.instanceId))assert.equal(o,after.find(q=>q.instanceId===o.instanceId))
 // Without room behind it a crossing stays, it does not jump over the side street.
 const short=item('main',road,at(9300),turn,{lengthMm:44000}),tight=[short,side,item('a',R.crossing,at(-11100),turn,options)]
 const stuck=widen(tight,name==='main'?short:side)
 assert.equal(stuck.moved.length,0)
 assert.deepEqual(stuck.objects,stuck.after)
}
// A narrower part right in front of lots, without a sidewalk between: the ground goes
// to each lot as far as it lies there. The lots stay one piece, the houses stay put.
for(const turn of [0,90,180,270])for(const [from,width] of [[7200,6000],[7200,3000],[13200,8400]])for(const [a,b] of [[-14000,14000],[-14000,4000],[-5000,6000],[-20000,-9000],[-12000,-10500]]){
 const at=(x,y=0,z=0)=>R.rot([x,y,z],turn),u=turn%180?1:0,h=from/2,now=width/2
 const box=(x,y,x2,y2)=>{const p=at(x,y),q=at(x2,y2);return [0,1].map(i=>Math.min(p[i],q[i])).concat([0,1].map(i=>Math.max(p[i],q[i])))}
 const main=item('main',road,at(0),turn,{lengthMm:64000,roadWidthMm:from})
 const lot=(id,x,side)=>[0,1,2].map(i=>item(id+i,walk,at(x,side*(h+1500+i*3000)),turn,{site:true,repeat:4,pavingGroup:id}))
 const house=item('house','building.house',at(-3500,h+5000,150),turn)
 const before=[main,...lot('one',-4000,1),...lot('two',8500,1),...lot('back',0,-1),house],{objects:next,message}=C.splitWidth(before,main,at(a)[u],at(b)[u],width,['low','high'])
 const what=[turn,from,width,a,b].join(' ')
 assert.ok(!message,what+message)
 const ground=next.filter(o=>o.options.site),plots=AtlasGround.context(next).plots
 const seen=(x,y)=>{const p=at(x,y);return ground.filter(o=>(plots.get(o.instanceId)||[]).some(({box:[l,t,r,q]})=>p[0]>l&&p[0]<r&&p[1]>t&&p[1]<q)).map(o=>o.options.pavingGroup)}
 for(const [id,x0,x1,side] of [['one',-10000,2000,1],['two',2500,14500,1],['back',-6000,6000,-1]])for(let x=x0+50;x<x1;x+=100){
  const kerb=x>a&&x<b?now:h
  assert.deepEqual(seen(x,side*(kerb+50)),[id],what+' '+id+' '+x)
  assert.deepEqual(seen(x,side*(h+8950)),[id],what+' '+id+' back '+x)
  assert.deepEqual(seen(x,side*(kerb-50)),[],what+' '+id+' '+x)
 }
 for(const o of before)if(o!==main&&o!==house)assert.deepEqual(C.bounds(next.find(q=>q.instanceId===o.instanceId)),C.bounds(o),what+' '+o.instanceId)
 assert.deepEqual(next.find(o=>o.instanceId==='house').position.slice(0,2),house.position.slice(0,2),what)
 // The lots end where they ended before, nothing lies beyond the street's old kerb.
 for(const o of ground.filter(o=>!before.some(q=>q.instanceId===o.instanceId)))assert.ok(plots.get(o.instanceId).every(({box:c})=>[box(-10000,-h-9000,14500,h+9000)].every(q=>c[0]>=q[0]-1&&c[1]>=q[1]-1&&c[2]<=q[2]+1&&c[3]<=q[3]+1)),what)
 reload(next)
 // As wide as before again: where a lot goes on beside the rest of the street it stays.
 const mid=next.find(o=>o.instanceId==='main'),plan=C.planWidth(next,mid,{...mid,options:{...mid.options,roadWidthMm:from}})
 assert.ok(!plan.message,what+plan.message)
 if(a>-10000&&b<2000||a===-20000)assert.ok(!plan.changes.some(o=>o.options.pavingGroup==='one'||o===house),what)
}
// The parts of a sidewalk are one again as soon as they lie in one line again.
for(const turn of [0,90,180,270])for(const width of [6000,9600])for(const back of [7200,8400])for(const single of [false,true]){
 const at=(x,y=0)=>R.rot([x,y,0],turn),u=turn%180?1:0,main=item('main',road,at(0),turn,{repeat:5})
 const strip=s=>single?[item('w'+s,walk,at(0,s*5100),turn,{repeat:12})]:Array.from({length:12},(_,i)=>item('w'+s+i,walk,at(-16500+i*3000,s*5100),turn,{pavingGroup:'g'+s}))
 const before=[main,...strip(1),...strip(-1),item('beside',walk,at(0,8100),turn,{pavingGroup:'row'})]
 const {objects:next,message}=C.splitWidth(before,main,at(-5200)[u],at(3700)[u],width,['low','high']),mid=next?.find(o=>o.instanceId==='main')
 assert.ok(!message,message)
 const plan=C.planWidth(next,mid,{...mid,options:{...mid.options,roadWidthMm:back}}),now=next.map(o=>plan.changes.find(c=>c.instanceId===o.instanceId)||o)
 const groups=s=>new Set(now.filter(o=>o.code===walk&&o.instanceId!=='beside'&&R.rot(o.position,(360-turn)%360)[1]*s>0).map(o=>o.options.pavingGroup||o.instanceId))
 assert.equal(new Set(plan.changes.map(o=>o.instanceId)).size,plan.changes.length)
 for(const s of [1,-1])assert.equal(groups(s).size,back===7200?1:3,[turn,width,back,s].join(' '))
 assert.ok(![...groups(1)].some(g=>groups(-1).has(g)||g==='row'))
 for(const id of plan.named)assert.deepEqual(now.find(o=>o.instanceId===id).position,next.find(o=>o.instanceId===id).position)
 assert.equal(plan.named.size>0,back===7200)
 reload(now)
 // One of another colour stays on its own.
 const red=next.map(o=>o.code===walk&&C.bounds(o)[u+2]<=Math.min(at(-5200)[u],at(3700)[u])+1?{...o,ink:{color:'#aa3322'}}:o)
 if(back===7200)assert.ok(!C.planWidth(red,mid,{...mid,options:{...mid.options,roadWidthMm:back}}).changes.some(o=>o.ink))
}
// Two crossings on the same arm keep their order: the outer one slides on as well, or
// neither does.
for(const turn of [0,90,180,270])for(const second of [17100,18000,22000])for(const width of [8400,9600,13200])for(const end of [40000,second+2500]){
 const at=(x,y=0)=>R.rot([x,y,0],turn),options={roadWidthMm:7200,widthMm:3000,signals:true},what=[turn,second,width,end].join(' ')
 const main=item('main',road,at((20000-end)/2),turn,{lengthMm:20000+end}),side=item('side',road,at(0,14400),(turn+90)%360,{repeat:4})
 const world=[main,side,item('a',R.crossing,at(-11100),turn,options),item('b',R.crossing,at(-second),turn,options)]
 const plan=C.planWidth(world,side,{...side,options:{...side.options,roadWidthMm:width}}),after=world.map(o=>plan.changes.find(c=>c.instanceId===o.instanceId)||o)
 const {objects:next,moved}=AtlasSnap.clearCrossings(world,after),[a,b]=['a','b'].map(id=>-R.rot(next.find(o=>o.instanceId===id).position,(360-turn)%360)[0])
 assert.ok(b-a>=3000&&b>=second-1,what+' '+[a,b])
 if(moved.length){
  assert.ok(a>11100,what)
  assert.deepEqual(AtlasSnap.lostCrossings(world,next,true),[],what)
  assert.ok(!AtlasSnap.crossingTaken(next.find(o=>o.instanceId==='a'),next),what)
 }else assert.deepEqual(next,after,what)
 if(end===40000)assert.ok(moved.length,what)
 if(second===17100&&end<40000&&width===13200)assert.equal(moved.length,0,what)
}
// Preserve the corner setting on the new run containing the old junction.
const west=item('original',road,[0,0,0],0,{lengthMm:60000,intersections:[{roadId:'arm',fullCorners:[0]}]})
const arm=item('arm',road,[-18000,0,0],90,{lengthMm:21600})
const cut=(a,b)=>C.splitWidth([west,arm],west,a,b,8400,['left','right'])
assert.ok(cut(-18000,9000).message)
assert.match(cut(-9000,9000).message,/모퉁이/)
const {objects,message}=cut(-6000,6000)
assert.ok(!message,message)
assert.deepEqual(objects[0].options.intersections,west.options.intersections)
assert.equal(objects[1].options.intersections,undefined)
assert.equal(objects[2].options.intersections,undefined)
reload(objects)
console.log('PASS · precise road sections, 4 directions, isolated widths, mounts, crossings, corner settings, overlap safety and reload')
