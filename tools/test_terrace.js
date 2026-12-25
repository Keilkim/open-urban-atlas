// node tools/test_terrace.js
// A lot pulled up is a flat block. Its walls end on whatever lies at their foot,
// and wherever two things cover the same spot the nearer one is drawn later.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','sizes','bearing','kits','roundabout','avenue','contacts','striping','ground','slabs','junction','snapping','lots','inks',
 'extrude','facility','daylight','buildings','forecourt','access','constraints','plots','terraces','assembly','handles','roadjoins','sidecorners','bendwalks','setfit'])require('../app/'+file)
const G=AtlasGround,P=AtlasPlots,T=AtlasTerraces,C=AtlasConstraints,B=AtlasBearing,PAVING='sidewalk.paving'
let seed=20261225,count=0
const random=()=>{seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,seed|1);t=t+Math.imul(t^t>>>7,t|61)^t;return((t^t>>>14)>>>0)/4294967296}
const pick=(a,b,step=100)=>Math.round((a+random()*(b-a))/step)*step
const make=(code,[l,t,r,b],options={},z=0)=>({instanceId:'o'+ ++count,code,position:[(l+r)/2,(t+b)/2,z],rotation:0,
 options:{...options,...(code==='road.straight'?{lengthMm:r-l,roadWidthMm:b-t}:code===PAVING?{lengthMm:r-l,walkWidthMm:b-t}:{})}})
const lot=(box,walkHeightMm,pavingGroup)=>make(PAVING,box,{site:true,walkHeightMm,...(pavingGroup?{pavingGroup}:{})})
const thing=(code,x,y,z=0,options={})=>({instanceId:'o'+ ++count,code,position:[x,y,z],rotation:0,options})
const blocks=objects=>[...G.context(objects).terraces?.values()||[]].flat()
// The walls of a lot as [side, height of the ground at the foot] along each side.
const walls=b=>b.contacts.filter(c=>c.baseZ<b.options.walkHeightMm)
const feet=b=>walls(b).map(c=>[(c.sign<0?'-':'+')+c.axis,c.from,c.to,c.baseZ])

// Heights: those of a kerb, then every 10 cm from 30 cm to 12 m.
const read=(walkHeightMm,more={site:true})=>G.read(PAVING,{lengthMm:9000,walkWidthMm:3000,walkHeightMm,...more}).walkHeightMm
for(const mm of [0,100,150,200,300,2500,12000])assert.equal(read(mm),mm)
for(const mm of [-100,50,250,1234,12100,3000.5,'3000',null,NaN])assert.throws(()=>read(mm),/대지 높이|턱 높이|높이/,String(mm))
assert.throws(()=>read(3000,{}),/./,'a sidewalk stays a sidewalk')
for(const [mm,step,wanted] of [[0,500,0],[60,500,100],[130,500,150],[180,500,200],[240,500,200],[349,500,200],[351,500,500],[740,500,500],[760,500,1000],
 [2740,500,2500],[2760,100,2800],[260,100,300],[240,100,200],[20000,500,12000],[-900,100,0]])assert.equal(G.lotHeight(mm,step),wanted,[mm,step].join())

// Pulled by its grip the height stays under the hand, whatever the camera does.
{
 const item=lot([0,0,9000,6000],150),[info]=AtlasHandles.spans(item).filter(i=>i.axis===2)
 assert.deepEqual([info.min,info.max],[0,12000])
 for(const pitch of [15,B.isoPitch,60,80])for(const scale of [.01,.05,.2]){
  B.setPitch(pitch)
  const px=-3000*scale*B.h,mm=AtlasHandles.delta(item,2,0,px,45,scale,null)
  assert.ok(Math.abs(mm-3000)<1e-6)
  const next=AtlasHandles.resized(item,{...info,step:500},1,mm,px)
  assert.equal(next.options.walkHeightMm,3000)
  assert.equal(AtlasHandles.label(next,AtlasHandles.measure(next,info)),'높이 3 m')
  assert.deepEqual(next.position,item.position)
 }
 B.setPitch()
 // The height it had can be found again between two steps.
 const odd=lot([0,0,9000,6000],2800),[now]=AtlasHandles.spans(odd).filter(i=>i.axis===2)
 for(const [mm,wanted] of [[0,2800],[60,2800],[130,3000],[-160,2500]])assert.equal(AtlasHandles.resized(odd,{...now,step:500},1,mm,0).options.walkHeightMm,wanted)
 assert.equal(AtlasHandles.spans(make(PAVING,[0,0,3000,3000],{walkHeightMm:150})).find(i=>i.axis===2).values.at(-1),200,'the kerb of a walk keeps its steps')
}

// Without a raised lot nothing is planned at all.
assert.equal(G.context([lot([0,0,9000,9000],200),make('road.straight',[-3000,-7200,12000,0])]).terraces,null)

// A street, a walk, a lower lot and the bare page at the foot of one block.
{
 const high=lot([0,0,12000,9000],3000),low=lot([12000,0,20000,9000],1000)
 const all=[high,low,make('road.straight',[-7200,-7200,30000,0]),make(PAVING,[0,9000,12000,12000],{walkHeightMm:150})]
 const [a,b]=[high,low].map(o=>blocks(all).find(p=>p.owner===o.instanceId))
 assert.deepEqual(feet(a).sort(),[['+x',-4500,4500,1000],['+y',-6000,6000,150],['-x',-4500,4500,0],['-y',-6000,6000,0]])
 assert.deepEqual(feet(b).sort(),[['+x',-4500,4500,0],['+y',-4000,4000,0],['-y',-4000,4000,0]],'the wall between two lots belongs to the higher one')
 assert.equal(a.low,150)
}
// Only the part of a side that meets a lower level is that high.
{
 const [b]=blocks([lot([0,0,12000,6000],2000),make(PAVING,[0,6000,5000,9000],{walkHeightMm:200})])
 assert.deepEqual(feet(b).filter(f=>f[0]==='+y'),[['+y',-6000,-1000,200],['+y',-1000,6000,0]])
}
// The strips that a lot is stored in show no walls between them.
{
 const all=[lot([0,0,12000,3000],2500,'a'),lot([0,3000,12000,6000],2500,'a'),lot([12000,3000,18000,6000],2500,'a')],parts=blocks(all)
 assert.ok(parts.length<=3)
 const lines=parts.flatMap(p=>walls(p).map(c=>{
  const s=c.axis==='y'?p.options.walkWidthMm/2:p.options.lengthMm/2,[x,y]=[p.position[0],p.position[1]]
  return c.axis==='y'?[x+c.from,y+c.sign*s,x+c.to,y+c.sign*s]:[x+c.sign*s,y+c.from,x+c.sign*s,y+c.to]
 }))
 const length=lines.reduce((sum,[l,t,r,b])=>sum+r-l+b-t,0)
 assert.equal(length,2*(18000+6000),'the walls are the outline of the lot')
 assert.ok(!lines.some(([l,t,r,b])=>t===3000&&b===3000&&r<=12000||l===12000&&r===12000&&t>=3000))
}
// A street across a lot leaves two of them, with a wall on both of its sides.
{
 const wide=lot([0,0,30000,12000],4000),street=make('road.straight',[10000,-9000,17200,30000])
 Object.assign(street,{rotation:90,options:{lengthMm:39000,roadWidthMm:7200}})
 const parts=blocks([wide,street]),at=n=>parts.filter(p=>p.contacts.some(c=>c.axis==='x'&&Math.abs(p.position[0]+c.sign*p.options.lengthMm/2-n)<1&&c.baseZ===0))
 assert.equal(parts.length,2)
 assert.equal(at(10000).length,1)
 assert.equal(at(17200).length,1)
 // It closes again without the street.
 assert.equal(blocks([wide]).length,1)
}
// At a junction the wall goes round with the corner of the streets.
{
 const cross=[make('road.straight',[-30000,-3600,30000,3600]),{...make('road.straight',[-3600,-30000,3600,30000]),rotation:90,options:{lengthMm:60000,roadWidthMm:7200}}]
 const [b]=blocks([...cross,lot([3600,3600,20000,20000],3000)])
 assert.ok(b.curves.length,'the corner is known')
 const [unit]=T.order([{...b,ground:1,depth:0,box:[-1e6,-1e6,2e6,2e6]}],45,()=>null)
 assert.ok(unit.outline.length>6)
 assert.ok(unit.outline.every(([x,y])=>Math.hypot(x-3600,y-3600)>400),'nothing of the block is left in the corner')
}
// Beside a roundabout a rectangle of a lot can lie wholly on the asphalt of the curve.
// No block is left of it, and the others stand as ever.
{
 const ring={...thing('road.intersection.roundabout',0,0),options:{ring:'single',roadWidthMm:9600}}
 const strips=[[-30500,-19000,-27500,-4000],[-27500,-19000,-24000,-7000],[-27500,-7000,-24000,-4000]].map(b=>lot(b,500,'one'))
 assert.deepEqual(blocks([ring,...strips]).map(b=>b.box),[[-30500,-19000,-24000,-7000]])
}
// A house over the edge of its lot does not hang in the air. The ground goes on
// below it, and a higher lot that it stands in is cut back to its walls.
{
 const villa=(x,y,z)=>({...thing('building.villa',x,y,z),options:{buildingType:'piloti',widthMm:8000,depthMm:6000,floors:3}})
 const high=lot([0,0,20000,12000],3000),walk=make(PAVING,[0,12000,20000,15000],{walkHeightMm:150}),under=(all,x,y)=>blocks(all).filter(b=>b.box[0]<x&&x<b.box[2]&&b.box[1]<y&&y<b.box[3])
 const top=b=>b.options.walkHeightMm
 // 2 m over the walk in front: a wall down to the walk below its front.
 const over=villa(8000,11000,3000),all=[high,walk,over],[below,...more]=under(all,8000,13500)
 assert.ok(below.footing&&!more.length&&top(below)===3000)
 assert.deepEqual(below.box,[4000,8000,12000,14000])
 assert.deepEqual(feet(below).filter(f=>f[0]==='+y'),[['+y',-4000,4000,150]])
 assert.ok(!feet(below).some(f=>f[0]==='-y'),'no wall within the lot')
 assert.equal(blocks(all).reduce((sum,b)=>sum+P.area(b.box),0),20000*12000+8000*2000,'every place has one block')
 assert.ok(under(all,2000,13500).length===0&&G.surface(all,[2000,13500]).z===150,'only below the house')
 // The house of the lower lot reaches 2 m into the higher one.
 const low=lot([20000,0,34000,12000],500),guest=villa(22000,6000,500),pair=[high,low,guest]
 for(const [x,y,mm] of [[19000,6000,500],[17500,6000,3000],[19000,1000,3000],[25000,6000,500]])assert.deepEqual(under(pair,x,y).map(top),[mm],[x,y].join())
 assert.equal(blocks(pair).reduce((sum,b)=>sum+P.area(b.box),0),34000*12000)
 // It rises with the lot that it stands on, and then the ground is whole again.
 low.options={...low.options,walkHeightMm:3000};G.settle(pair,low,low)
 assert.equal(guest.position[2],3000)
 assert.equal(blocks(pair).reduce((sum,b)=>sum+P.area(b.box),0),34000*12000)
 assert.ok(blocks(pair).every(b=>top(b)===3000)&&blocks(pair).flatMap(feet).every(f=>f[3]===0))
 // In the middle of a lot it changes nothing, and the blocks are kept as it moves.
 const calm=[high,villa(9000,6000,3000)],plan=G.context(calm).terraces
 calm[1]={...calm[1],position:[10000,5000,3000]}
 assert.equal(G.context(calm).terraces,plan)
 calm[1]={...calm[1],position:[18000,5000,3000]}
 assert.notEqual(G.context(calm).terraces,plan)
}

// The line of sight goes through the same solids that are drawn. Wherever a block
// and something else cover one spot of the picture, the nearer one comes later.
const camera=view=>B.camera(view)
const flat=([x,y,z],view)=>{const [a,b]=B.rot([x,y],view-45);return [(a-b)*.8660254,(a+b)/2*B.g-z*B.h]}
const ringBox=ring=>[0,1].map(i=>Math.min(...ring.map(p=>p[i]))).concat([0,1].map(i=>Math.max(...ring.map(p=>p[i]))))
// How high the line of sight through `p`, a place at height 0, meets the solid.
function meets({ring,from,to},p,view){
 const d=camera(view),k=B.h/B.g
 let lo=from,hi=to
 for(let i=0;i<ring.length;i++){
  const [x,y]=ring[i],[u,v]=ring[(i+1)%ring.length],nx=v-y,ny=x-u
  const at=(p[0]-x)*nx+(p[1]-y)*ny,by=(d[0]*nx+d[1]*ny)*k
  // at + by*z <= 0 inside
  if(Math.abs(by)<1e-9){if(at>0)return null}
  else if(by>0)hi=Math.min(hi,-at/by)
  else lo=Math.max(lo,-at/by)
 }
 return lo<hi-1?hi:null
}
// A house may stand a little into the next lot, which is not cut back for that.
// Between two pieces of one lot there is no wall that could hide anything.
const SLIVER=60,level=(a,b)=>a.owner===b.owner&&a.top===b.top
let pairs=0,scenes=0
for(let n=0;n<180;n++){
 const taken=[],objects=[],houses=[],people=[]
 const clear=(list,b)=>list.every(t=>b[2]<=t[0]||b[0]>=t[2]||b[3]<=t[1]||b[1]>=t[3]),free=b=>clear(taken,b)
 for(let i=0;i<40;i++){
  const l=pick(-24000,14000,500),t=pick(-24000,14000,500),b=[l,t,l+pick(3000,12000,500),t+pick(3000,12000,500)]
  if(!free(b))continue
  taken.push(b)
  const h=random()<.75?pick(300,12000):150
  objects.push(lot(b,h))
  // A house on it, a person at its edge.
  if(random()<.6&&b[2]-b[0]>=6000&&b[3]-b[1]>=6000){
   const w=pick(5000,b[2]-b[0]-200),d=pick(5000,b[3]-b[1]-200)
   let x=b[0]+w/2+pick(0,b[2]-b[0]-w),y=b[1]+d/2+pick(0,b[3]-b[1]-d)
   // In every third heap the houses reach over the edges of their lots.
   if(n%3===2){x=pick(b[0]+500,b[2]-500);y=pick(b[1]+500,b[3]-500)}
   const own=[x-w/2,y-d/2,x+w/2,y+d/2]
   if(clear(houses,own)){
    houses.push(own)
    objects.push({...thing('building.villa',x,y,h),options:{buildingType:'piloti',widthMm:w,depthMm:d,floors:pick(1,6,1)}})
   }
  }
  if(random()<.6)people.push(thing('people.walking',b[0]+500,b[3]-500,h))
 }
 for(let i=0;i<30;i++){
  const l=pick(-28000,22000,500),t=pick(-28000,22000,500),w=pick(5000,9000,500),d=pick(5000,9000,500)
  if(free([l,t,l+w,t+d])&&clear(houses,[l,t,l+w,t+d])){
   taken.push([l,t,l+w,t+d])
   objects.push({...thing('building.villa',l+w/2,t+d/2),options:{buildingType:'piloti',widthMm:w,depthMm:d,floors:pick(1,8,1)}})
  }else if(free([l,t,l+1000,t+1000]))people.push(thing('people.walking',l+500,t+500))
 }
 objects.push(...people.filter(({position:[x,y]})=>clear(houses,[x-500,y-500,x+500,y+500])))
 const plan=G.context(objects).terraces
 if(!plan)continue
 scenes++
 for(const view of [45,135,225,315,pick(0,359,1),pick(0,359,1)]){
  B.setPitch(random()<.5?B.isoPitch:pick(20,80,1))
  const units=objects.flatMap(o=>plan.get(o.instanceId)||(P.isLot(o)?[]:[o])).map(o=>{
   const base=o.position[2],[l,t,r,b]=C.bounds(o),n=SLIVER,ring=[[l+n,t+n],[r-n,t+n],[r-n,b-n],[l+n,b-n]]
   const high=o.raised?o.options.walkHeightMm:o.options.floors?o.options.floors*3000:1700
   const seen=ringBox(ring.flatMap(p=>[flat([...p,base],view),flat([...p,base+high],view)]))
   const [,y]=flat(o.position,view)
   return {...o,solid:{ring,from:base,to:base+high},ground:o.raised?1:5,depth:y+base*B.h,box:[seen[0],seen[1],seen[2]-seen[0],seen[3]-seen[1]]}
  }).sort((a,b)=>a.ground-b.ground||a.depth-b.depth)
  const drawn=T.order(units,view,()=>null)
  assert.equal(drawn.length,units.length)
  assert.equal(new Set(drawn).size,units.length,'everything is drawn once')
  for(let k=0;k<80;k++){
   const p=[pick(-30000,28000,1),pick(-30000,28000,1)]
   const there=drawn.flatMap((u,at)=>{const z=meets(u.solid,p,view);return z==null?[]:[{u,at,z}]})
   for(const a of there)if(a.u.raised)for(const b of there)if(b!==a&&Math.abs(a.z-b.z)>5&&!level(a.u,b.u)){
    pairs++
    assert.equal(a.z>b.z,a.at>b.at,JSON.stringify([n,view,B.pitch,p,a.u.instanceId,a.u.position,a.u.options,b.u.code,b.u.position,b.u.options]))
   }
  }
 }
}
B.setPitch()
assert.ok(scenes>120&&pairs>15000,[scenes,pairs].join())

// The same around a bend, whose outside is hollow towards the street: people on the
// asphalt before the round wall, against the ground on both sides of them.
let round=0
for(let n=0;n<60;n++){
 const width=pick(3000,14400,600),h=width/2,turn=n%4*90,at=(x,y)=>B.rot([x,y],turn).map(Math.round)
 const street=(x,y,r)=>({...thing('road.straight',...at(x,y)),rotation:(r+turn)%360,options:{lengthMm:30000,roadWidthMm:width}})
 const objects=[street(h-15000,0,0),street(0,15000-h,90)],[c]=AtlasRoadJoins.resolve(objects).bends,size=c.a
 const [p,q]=[at(-24000,-24000),at(22000,22000)],rows=pick(4000,12000)
 for(let y=Math.min(p[1],q[1]);y<Math.max(p[1],q[1]);y+=rows)objects.push(lot([Math.min(p[0],q[0]),y,Math.max(p[0],q[0]),Math.min(y+rows,Math.max(p[1],q[1]))],pick(300,6000),n%3?'one':undefined))
 // One lot of one height, or several in steps.
 if(n%3)for(const o of objects.slice(3))o.options.walkHeightMm=objects[2].options.walkHeightMm
 const stand=[]
 for(let i=0;i<14;i++){
  const t=random()*Math.PI/2,k=size*.92-pick(500,1700,1),x=c.x+c.sx*k*Math.sin(t),y=c.y+c.sy*k*Math.cos(t)
  if(stand.every(([u,v])=>Math.hypot(u-x,v-y)>900)){stand.push([x,y]);objects.push(thing('people.walking',x,y))}
 }
 const plan=G.context(objects).terraces,tops=[...plan.values()].flat()
 assert.ok(tops.some(b=>b.mask.round),'a block follows the curve')
 for(const view of [45,135,225,315,pick(0,359,1),pick(0,359,1)]){
  B.setPitch(random()<.5?B.isoPitch:pick(20,80,1))
  const units=objects.filter(o=>o.code!=='road.straight').flatMap(o=>P.isLot(o)?plan.get(o.instanceId)||[]:[o]).map(o=>{
   const base=o.position[2],high=o.raised?o.options.walkHeightMm:1700,[l,t,r,b]=o.raised?o.box:C.bounds(o),n=SLIVER
   // Hollow ground as many narrow upright slices, each of them simple.
   const slices=!o.mask?.round?[[l+n,t+n,r-n,b-n]]:Array.from({length:24},(_,i)=>{
    const lo=l+(r-l)*i/24,hi=l+(r-l)*(i+1)/24
    const e=((lo+hi)/2-c.x)*c.sx/c.a,v=c.y+c.sy*c.b*Math.sqrt(Math.max(0,1-e*e))
    return c.sy>0?[lo,Math.max(t,v)+n,hi,b-n]:[lo,t+n,hi,Math.min(b,v)-n]
   })
   const seen=ringBox([[l,t],[r,t],[r,b],[l,b]].flatMap(p=>[flat([...p,base],view),flat([...p,base+high],view)])),[,y]=flat(o.position,view)
   const solids=slices.filter(b=>b[3]-b[1]>n).map(([l,t,r,b])=>({ring:[[l,t],[r,t],[r,b],[l,b]],from:base,to:base+high}))
   return {...o,solids,ground:o.raised?1:5,depth:y+base*B.h,box:[seen[0],seen[1],seen[2]-seen[0],seen[3]-seen[1]]}
  }).sort((a,b)=>a.ground-b.ground||a.depth-b.depth)
  const drawn=T.order(units,view,()=>null)
  assert.equal(new Set(drawn).size,units.length,'everything is drawn once')
  // Inside the bend the corner of a block is round and simple.
  for(const u of units)if(u.curves?.length)u.solids=[{...u.solids[0],ring:u.outline}]
  for(let k=0;k<160;k++){
   const p=[c.x+c.sx*size*random()*1.3+pick(-4000,4000,1),c.y+c.sy*size*random()*1.3+pick(-4000,4000,1)]
   const there=drawn.flatMap((u,at)=>{const z=Math.max(...u.solids.map(s=>meets(s,p,view)??-1e9));return z<-1e8?[]:[{u,at,z}]})
   for(const a of there)if(a.u.raised)for(const b of there)if(b!==a&&Math.abs(a.z-b.z)>5&&!level(a.u,b.u)){
    round++
    assert.equal(a.z>b.z,a.at>b.at,JSON.stringify([n,width,turn,view,B.pitch,p,a.u.instanceId,a.u.box,a.u.top,b.u.code,b.u.position,b.u.top]))
   }
  }
 }
}
B.setPitch()
assert.ok(round>5000,String(round))

// A house in the corner of two streets makes the wall below it less round, and it is
// round again when the house has gone. The other three stay as they are.
for(const turn of [0,90,180,270]){
 const at=(x,y)=>B.rot([x,y],turn).slice(0,2).map(Math.round),street=(x,y,r)=>({...thing('road.straight',...at(x,y)),rotation:(r+turn)%360,options:{lengthMm:40000,roadWidthMm:7200}})
 const streets=[street(0,0,0),street(0,0,90)],home=thing('building.villa',...at(8600,8600),3000,{buildingType:'piloti',widthMm:8000,depthMm:8000})
 const objects=[...streets,lot([-18000,-18000,18000,18000],3000)]
 // The radius of each corner of the streets and of the block above it.
 const tips=list=>{
  const all=blocks(list),{corners}=G.context(list).network
  return [[-1,-1],[1,-1],[1,1],[-1,1]].map(p=>{
   const [sx,sy]=at(...p),block=all.find(b=>b.curves?.length&&b.position[0]*sx>0&&b.position[1]*sy>0)
   return [corners.find(c=>c.sx===sx&&c.sy===sy)?.r||0,...block?.curves.map(c=>c.r)||[]]
  })
 }
 const free=tips(objects),beside=tips([...objects,home])
 assert.deepEqual(free,[[6000,6000],[6000,6000],[6000,6000],[6000,6000]])
 assert.deepEqual(beside,[[6000,6000],[6000,6000],[3400,3400],[6000,6000]])
 assert.deepEqual(tips(objects),free)
}

// Things without a raised lot between them keep the order they always had.
{
 const list=Array.from({length:9},(_,i)=>({...thing('people.walking',i*1300,-i*1300),ground:5,depth:i,box:[i*500,0,900,1700]}))
 assert.equal(T.order(list,45,()=>null),list)
}

// The hand points at a top, at a wall or at the ground beside it.
{
 const all=[lot([0,0,12000,9000],3000)],plan=G.context(all).terraces,view=45,d=camera(view)
 const at=([x,y,z])=>h=>[x+d[0]*(h-z),y+d[1]*(h-z),h],level=p=>G.surface(all,p).z
 assert.deepEqual(T.under(plan,at([6000,4000,3000]),level),{z:3000,point:[6000,4000,3000]})
 const upper=T.under(plan,at([6000,9000,2400]),level),lower=T.under(plan,at([6000,9000,600]),level)
 assert.ok(upper.wall&&lower.wall)
 assert.deepEqual([upper.z,lower.z].map(Math.round),[2400,600])
 assert.equal(upper.point[2],3000)
 assert.ok(upper.point[1]<9000&&upper.point[1]>8900)
 assert.equal(lower.point[2],0)
 assert.ok(lower.point[1]>9000&&lower.point[1]<9100)
 assert.equal(T.under(plan,at([20000,20000,0]),level),null)
 // What does not fit on the ground at the hand is kept away from the edge.
 const near=[-9000,-9000,21000,18000]
 assert.deepEqual(T.cliffs(plan,near,0),[[0,0,12000,9000]])
 const outside=T.cliffs(plan,near,3000)
 assert.equal(outside.reduce((sum,b)=>sum+P.area(b),0),P.area(near)-12000*9000)
 assert.ok(!outside.some(b=>P.meet(b,[0,0,12000,9000])))
}

// Everything on a lot goes up and down with it, also what never settled before.
{
 const base=lot([0,0,20000,15000],150),far=thing('traffic_control.sign',40000,0)
 const things=['landscape.tree','people.walking','vehicle.car','traffic_control.sign','drainage.manhole','landmark.sungnyemun','street_furniture.bench']
  .map((code,i)=>thing(code,2000+i*2500,5000,G.mounted(code)?150:0))
 things.push({...thing('building.villa',10000,11000,150),options:{buildingType:'piloti',widthMm:9000,depthMm:6000,floors:3}})
 const objects=[base,...things,far],heights=()=>things.map(o=>o.position[2])
 const to=mm=>{
  const i=objects.findIndex(P.isLot),before=objects[i],after={...before,options:{...before.options,walkHeightMm:mm}}
  objects[i]=after
  G.settleMany(objects,[before,after])
 }
 const start=heights()
 to(4000)
 assert.deepEqual(new Set(heights()),new Set([4000]))
 to(1200)
 assert.deepEqual(new Set(heights()),new Set([1200]))
 to(150)
 assert.deepEqual(heights(),start)
 assert.equal(far.position[2],0)
}
// A junction takes the ground of a lot, and whoever stood there is on the asphalt.
for(const code of ['three_way','irregular','roundabout'].map(c=>'road.intersection.'+c)){
 const a=lot([-6000,-3000,6000,3000],3000),man=thing('people.standing',0,0,3000),set=thing(code,0,0),objects=[a,man,set]
 G.settleMany(objects,[set])
 assert.equal(man.position[2],0,code)
 G.settleMany(objects.slice(0,2),[set])
 assert.equal(man.position[2],3000,code+' leaves')
}
// A car on a raised lot moves with it. On a low one it stays as before.
for(const [mm,goes] of [[150,false],[3000,true]]){
 const a=lot([0,0,20000,15000],mm),car=thing('vehicle.car',8000,8000,mm)
 assert.equal(AtlasAssembly.members([a,car],a).has(car.instanceId),goes)
}
console.log('PASS · heights, grip, walls on every foot, round corners, '+pairs+' pairs in '+scenes+' heaps of raised lots seen from all sides, sight, settling')
