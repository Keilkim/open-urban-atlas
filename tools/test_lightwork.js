// node tools/test_lightwork.js
// Light, bridges and raised lots remember what a step of the hand does not change. What
// is remembered is always what a first look gives, and the work grows with the number
// of things and not with that of things times lots.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','sizes','bearing','kits','levels','overpass','streams','avenue','contacts','striping','ground','slabs','junction','snapping','lots',
 'inks','extrude','facility','suncast','daylight','civic','civicplans','buildings','forecourt','access','constraints','plots','terraces','openings','streamart','islands','assembly','cornercuts','intersections','frontage','mounts','roadjoins',
 'sidecorners','bendwalks','paving','handles','alignment','scene'])require('../app/'+file)
const G=AtlasGround,O=AtlasOverpass,L=AtlasLevels,B=AtlasBearing,LOT='sidewalk.paving',ROAD='road.straight'
let seed=20261226,count=0
const random=()=>{seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,seed|1);t=t+Math.imul(t^t>>>7,t|61)^t;return((t^t>>>14)>>>0)/4294967296}
const pick=(a,b,step=100)=>Math.round((a+random()*(b-a))/step)*step
const thing=(code,x,y,z=0,options={},rotation=0)=>({instanceId:'o'+ ++count,code,position:[x,y,z],rotation,options})
const lot=(x,y,w,d,walkHeightMm,pavingGroup)=>thing(LOT,x,y,0,{site:true,lengthMm:w,walkWidthMm:d,walkHeightMm,...(pavingGroup?{pavingGroup}:{})})
const villa=(x,y,z,more={})=>thing('building.villa',x,y,z,{buildingType:'piloti',widthMm:9000,depthMm:7000,floors:3,...more})
const copy=o=>JSON.parse(JSON.stringify(o))
const meets=(p,q)=>p[0]<q[0]+q[2]&&q[0]<p[0]+p[2]&&p[1]<q[1]+q[3]&&q[1]<p[1]+p[3]

// Parts that meet a box: the same ones, in the same order, as one look at each.
for(let n=0;n<40;n++){
 const box=()=>[pick(-9e4,9e4),pick(-9e4,9e4),pick(0,n%4?9000:200000),pick(0,n%5?9000:200000)]
 const list=[...Array(60)].map(()=>({box:box()}))
 list.push({box:[-1e9,-1e9,2e9,2e9]},{box:[12000,24000,12000,12000]},{box:[-12000,0,0,0]})
 const find=B.finder(list)
 for(const q of [...Array(30)].map(box).concat([[0,0,12000,24000],[-1e9,-1e9,2e9,2e9],[24000,24000,1,1]]))
  assert.deepEqual(find(q),list.flatMap((p,i)=>meets(p.box,q)?[i]:[]))
}

// What can throw a shadow on the top of each lot. This is the plain rule, one lot after
// the other. A thing is asked for its foot once and not once for every lot.
{
 const range=points=>[0,1].map(i=>Math.min(...points.map(p=>p[i]))).concat([0,1].map(i=>Math.max(...points.map(p=>p[i]))))
 const plain=(list,top,dx,dy)=>{
  const [l,t,r,b]=range(top.outline)
  return list.filter(p=>{
   if(p===top||!p.foot||p.ground<5&&!p.raised||['tile','rail'].includes(p.art?.kind))return false
   const [w=0,d=0,h=0]=ATLAS.items[p.code]?.design?.dimensions||[],o=p.options
   const height=p.raised?p.top:p.position[2]+(o.buildingType?AtlasBuildings.height(o):AtlasAvenue.isTree(p.code)?AtlasAvenue.height(p,0):o.heightMm||h),rise=height-top.top
   if(!(rise>0))return false
   const wide=p.raised?0:Math.max(o.widthMm||w,o.depthMm||d)/2,[x,y,u,v]=range(p.raised?p.outline:p.foot.ring)
   return Math.min(x,x+dx*rise)-wide<r&&Math.max(u,u+dx*rise)+wide>l&&Math.min(y,y+dy*rise)-wide<b&&Math.max(v,v+dy*rise)+wide>t
  })
 }
 let asked=0,found=0
 const ring=(x,y,w,d)=>[[x-w,y-d],[x+w,y-d],[x+w,y+d],[x-w,y+d]]
 const list=[]
 for(let i=0;i<64;i++){
  const x=i%8*30000,y=(i>>3)*24000,top=pick(3,40)*100,outline=ring(x,y,9000,7000)
  list.push({...lot(x,y,18000,14000,top),raised:true,ground:3,top,outline,foot:{ring:outline,z:0}})
  for(const o of [villa(x-3000,y,top),thing('landscape.zelkova',x+6000,y+3000,top),thing('street_furniture.streetlight',x+12000,y,0),thing('people.walking',x+2000,y+5000,top),
   {...thing(O.code,x+15000,y),art:{kind:'rail'}},{...thing(ROAD,x,y+11000),ground:1}]){
   const at=ring(o.position[0],o.position[1],400,400)
   list.push({ground:5,...o,get foot(){asked++;return {ring:at,z:0}}})
  }
 }
 const lots=list.filter(p=>p.raised)
 for(const [dx,dy] of [[0,0],[1,.4],[-2.5,1.1],[.3,-6],[-20,-20]]){
  asked=0
  const near=AtlasSunCast.near(list,dx,dy),mine=lots.map(near)
  assert.ok(asked<=2*list.length,'one look at everything, not one for each lot: '+asked)
  lots.forEach((top,i)=>{
   const wanted=plain(list,top,dx,dy)
   assert.equal(mine[i].length,wanted.length)
   assert.ok(mine[i].every((p,k)=>p===wanted[k]))
   found+=wanted.length
  })
 }
 assert.ok(found>1000)
}

// Bridges of one kind share their parts, wherever they stand. In which order these are
// painted, and the shadow they throw, is worked out once and is never another one.
{
 const street=thing(ROAD,0,0,0,{lengthMm:400000,roadWidthMm:13200}),rows=[street]
 const span=(x,options={},turn=0)=>thing(O.code,x,0,0,{widthMm:3000,roadWidthMm:13200,stairWidthMm:1900,stairA:'right',stairB:'left',...options},turn)
 const spans=[span(-60000),span(-45000),span(-30000,{lift:true,liftA:true,liftB:true}),span(9000,{mapAngleDeg:20}),span(20000,{mapAngleDeg:20})]
 const parts=objects=>objects.flatMap(o=>O.expand(O.attach(o,rows,G.context(rows))).parts)
 const [a,b]=[spans[0],spans[1]].map(o=>parts([o]))
 assert.ok(a.length>20&&a.every((p,i)=>p.solid===b[i].solid&&p.art===b[i].art&&p.instanceId!==b[i].instanceId&&p.position[0]!==b[i].position[0]))
 let reads=0
 const counted=solid=>{const {points}=solid;return Object.defineProperty({...solid},'points',{enumerable:true,get(){reads++;return points}})}
 const counters=new Map(),watch=p=>{if(!counters.has(p.solid))counters.set(p.solid,counted(p.solid));return {...p,solid:counters.get(p.solid)}}
 // A box around everything makes every part ask for every other one of its neighbours.
 const drawn=(p,view,far=3e4)=>({...p,ground:5,angle:B.normal(view+B.angle(p)),box:[p.position[0]-far,p.position[1]-far,2*far,2*far]})
 for(const pitch of [undefined,25,70]){
  B.setPitch(pitch)
  for(const view of [45,135,225,315,70]){
   const all=parts(spans).map(p=>drawn(watch(p),view))
   L.order(all)
   for(let k=0;k<3;k++){
    const folk=[thing('people.walking',pick(-7e4,3e4),pick(-9000,9000),pick(0,6)*1000),thing('vehicle.car',pick(-7e4,3e4),pick(-5000,5000))].map(p=>drawn(p,view))
    const list=k%2?folk.concat(all):all.concat(folk)
    // The same with parts that nobody has seen yet.
    const fresh=list.map(p=>p.solid?{...p,solid:copy(p.solid)}:p)
    assert.deepEqual(L.order(list).map(p=>p.instanceId),L.order(fresh).map(p=>p.instanceId),'view '+view)
    for(const [dx,dy] of [[1.2,-.4],[-.3,.9]])for(const level of [undefined,()=>1500]){
     const cast=list=>AtlasSunCast.draw(list,view,dx,dy,undefined,undefined,null,level)
     cast(list)
     assert.deepEqual(cast(list),cast(fresh))
    }
   }
   const apart=all.map(p=>drawn(p,view,4000))
   L.order(apart)
   reads=0
   L.order(apart)
   assert.equal(reads,0,'parts of one bridge are compared once')
  }
 }
 B.setPitch()
}

// With and without the street under the brush: both layouts are at hand.
{
 const objects=[lot(0,0,18000,14000,3000),thing(ROAD,0,12000,0,{lengthMm:60000})],more=objects.concat(thing(ROAD,20000,0,0,{lengthMm:30000},90))
 const [one,two]=[objects,more].map(list=>G.context(list))
 assert.notEqual(one,two)
 for(let i=0;i<3;i++)assert.ok(G.context(copy(objects))===one&&G.context(copy(more))===two)
 // A lot in another colour is another drawing, also of its pieces beside a street.
 for(const mm of [150,3000]){
  const list=[lot(0,0,18000,14000,mm),thing(ROAD,0,6000,0,{lengthMm:60000})],paint=ink=>{
   const {plots,terraces}=G.context([{...list[0],...(ink&&{ink})},list[1]])
   return [...plots.values(),...terraces?.values()||[]].flat().map(p=>p.ink)
  }
  for(const ink of [undefined,{fill:'#aa3355'},{fill:'#3355aa'},undefined]){
   const inks=paint(ink)
   assert.ok(inks.length)
   for(const own of inks)assert.deepEqual(own,ink)
  }
 }
}

// Many other places, then nothing is left of what was known about this one.
const forget=()=>{for(let i=0;i<9;i++)G.context([lot(0,0,9000+i*100+(++count),9000,3000)])}
// The level at a place, asked with only what lies there.
{
 const objects=[thing(ROAD,0,0,0,{lengthMm:60000,roadWidthMm:9600}),thing(ROAD,40000,20000,0,{lengthMm:40000},90),thing(ROAD,-20000,24000,0,{lengthMm:50000,mapAngleDeg:12}),
  thing(LOT,0,-6300,0,{lengthMm:60000,walkWidthMm:3000,walkHeightMm:150}),lot(-10000,14000,24000,14000,3000),lot(16000,14000,20000,14000,900,'g'),thing('road.intersection.roundabout',40000,-20000),
  villa(-12000,14000,3000),villa(16000,14000,900,{frontDepthMm:3000}),thing('landscape.zelkova',2000,14000,3000),thing('crossing.zebra',4000,0),thing('street_furniture.streetlight',9000,-6300,150)]
 const layout=G.context(objects),at=G.floors(objects,layout),levels=new Set()
 let asked=0
 for(let i=0;i<4000;i++){
  const p=[pick(-50000,60000,10),pick(-40000,50000,10)],some=at(p),wanted=G.surface(objects,p,undefined,layout)
  assert.deepEqual(G.surface(some,p,undefined,layout),wanted,p.join())
  asked+=some.length
  levels.add(wanted.z)
 }
 assert.ok(levels.size>3&&asked/4000<objects.length/2,[levels.size,asked/4000].join())
}

// A house pulled over the edges of lots gives them other blocks at every step. Their
// walls are the ones of a first look.
{
 const lots=[...Array(9).keys()].map(i=>lot(i%3*16000,(i/3|0)*14000,i%3===1?16000:14000,i>5?12000:14000,1000+i%4*1000)),far=[...Array(6).keys()].map(i=>lot(i*20000,60000,16000,12000,2000+i*500)),street=thing(ROAD,16000,-11000,0,{lengthMm:80000})
 const plan=objects=>JSON.stringify([...G.context(objects).terraces].map(([id,list])=>[id,list.map(b=>[b.position,b.box,b.options,b.contacts,b.low])])),seen=new Set()
 let last=null
 for(let k=0;k<25;k++){
  const objects=lots.concat(far,street,villa(4000+k*1300,3000+k*900,lots[k%9].options.walkHeightMm),villa(30000-k*500,20000,2000))
  const kept=plan(objects),walls=new Set([...G.context(objects).terraces.values()].flat().map(b=>b.contacts))
  if(k%5)assert.ok([...walls].filter(w=>last.has(w)).length>=6,'the lots at the other end do not notice the house')
  last=walls
  if(k%5===4){forget();assert.equal(plan(objects),kept,'step '+k);forget()}
  seen.add(kept)
 }
 assert.ok(seen.size>15,seen.size)
}
// A stream needs its light also while there are no shadows. When the slider then leaves 0
// the shadows on a raised lot are there, the same as in a first look.
{
 const outline=[[-9000,-7000],[9000,-7000],[9000,7000],[-9000,7000]],high={...lot(0,0,18000,14000,2000),raised:true,ground:3,top:2000,low:0,outline,foot:{ring:outline,z:0}}
 const tree={...thing('landscape.zelkova',0,0,2000),ground:5,on:high,foot:{ring:outline.map(p=>p.map(n=>n/20)),z:2000}},river=thing('water.stream',30000,0)
 const water={...river,ground:1,opening:{beds:AtlasStreams.expand(AtlasStreams.attach(river,[river])).parts.filter(p=>p.bed)}}
 const list=()=>[water,high,tree].map((p,i)=>({x:0,y:0,angle:0,box:[0,0,1,1],html:'<path fill="#aa332'+i+'"/>',...p})),parts=list()
 const look=(list,shadow)=>AtlasDaylight.lighting({style:ATLAS.scene.style,view:45,environment:{...AtlasDaylight.presets.day,shadow}},list,([x,y,z=0])=>[x-y,(x+y)/2-z])
 AtlasInks.current=()=>({mode:'original'})
 look(parts,0)
 const pulled=JSON.stringify(look(parts,60))
 assert.match(pulled,/data-shadow/)
 assert.equal(pulled,JSON.stringify(look(list(),60)))
}
console.log('PASS · parts by place, shadows on 64 lots, bridges of one kind, layouts in turn, levels by place, walls of the other lots')
