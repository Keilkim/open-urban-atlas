// node tools/test_freespot.js
// Where something goes when the spot under the hand is taken.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','bearing','kits','avenue','contacts','striping','ground','slabs','junction','snapping','lots',
 'inks','extrude','facility','daylight','buildings','forecourt','access','constraints','plots','islands','assembly','cornercuts','intersections','frontage','mounts','roadjoins',
 'sidecorners','scene','strokepath','roadstroke','setfit','freespot'])require('../app/'+file)
const F=AtlasFreeSpot,C=AtlasConstraints
const road='road.straight',walk='sidewalk.paving',four='road.intersection.four_way'
let n=0
const make=(code,x,y,rotation=0,options={})=>R.create('o'+n++,code,x,y,rotation,0,options)
const moved=(o,[x,y])=>({...o,position:[o.position[0]+x,o.position[1]+y,o.position[2]]})
const free=(box,walls)=>!walls.some(w=>F.meets(box,w))

// The shortest step, and the two touch afterwards.
assert.deepEqual(F.beside([[0,0,3000,3000]],[[-1000,1000,9000,9000]],[5000,5000]),[0,-2000])
assert.deepEqual(F.beside([[0,0,3000,3000]],[],[5000,5000]),[0,0])
assert.deepEqual(F.beside([[0,0,3000,3000]],[[3000,0,6000,3000]],[5000,5000]),[0,0],'touching is not in the way')
assert.equal(F.beside([[0,0,3000,3000]],[[-9000,-9000,9000,9000]],[5000,5000]),null,'nothing within reach')
// The nearest side is refused, so the next one counts.
assert.deepEqual(F.beside([[0,0,3000,3000]],[[-1000,1000,9000,9000]],[5000,5000],step=>step[1]>=0),[-4000,0])
// A wall of separate tiles counts as one strip, also with 10,000 of them.
const tiles=Array.from({length:10000},(_,i)=>[i*3000,0,i*3000+3000,3000]),start=process.cpuUsage()
assert.deepEqual(F.beside([[4000,1000,7000,4000]],tiles,[8000,8000]),[0,2000])
assert.ok(process.cpuUsage(start).user<4e5,'a long sidewalk must not slow the hand down')

// The largest free part of a drawn rectangle, the pressed corner preferred.
assert.deepEqual(F.room([0,0,20000,10000],[[8000,-1000,9000,20000]],[5000,5000]),[9000,0,20000,10000])
assert.deepEqual(F.room([0,0,20000,10000],[[8000,-1000,9000,20000]],[5000,5000],[0,0]),[0,0,8000,10000])
assert.deepEqual(F.room([0,0,20000,10000],[[8000,-1000,9000,20000]],[8500,5000],[0,0]),[9000,0,20000,10000],'too narrow on the pressed side')
assert.equal(F.room([0,0,4000,4000],[[1000,1000,2000,2000]],[3500,3500]),null)
assert.deepEqual(F.room([0,0,4000,4000],[],[9000,9000]),[0,0,4000,4000],'nothing in the way')

// Only a hairline is closed, and only towards what stands beside it.
assert.deepEqual(F.reach([0,0,5000,5000],[[5200,0,9000,5000]],300),[0,0,5200,5000])
assert.deepEqual(F.reach([0,0,5000,5000],[[5400,0,9000,5000]],300),[0,0,5000,5000])
assert.deepEqual(F.reach([0,0,5000,5000],[[5200,5000,9000,9000]],300),[0,0,5000,5000])

// What keeps what out. Lots lie underneath, an island may lie on a street.
const street=make(road,0,0,0,{repeat:3}),slab=make(walk,0,5100),lot=make(walk,20000,0,0,{site:true}),cross=make(four,60000,0)
const house=make('building.villa',0,14000,0,AtlasLots.preset('piloti')),scene=[street,slab,lot,cross,house]
const walls=(code,options)=>F.taken(scene,make(code,0,0,0,options))
const has=(list,o)=>list.some(b=>C.bounds(o).every((v,i)=>Math.abs(v-b[i])<1))
assert.ok(has(walls(walk),street)&&has(walls(walk),slab)&&has(walls(walk),house)&&!has(walls(walk),lot))
assert.ok(has(walls(walk,{site:true}),lot)&&!has(walls(walk,{site:true}),house),'a lot lies under a building, not under another lot')
assert.ok(!has(walls('road.island'),street)&&!has(walls('road.island'),lot))
assert.ok(has(walls(road),street)&&!has(F.taken(scene,make(road,0,0,90)),street),'streets that cross make a junction')
// A house may stand on the four corners of a full crossing, not on its arms.
const near=F.taken(scene,house),corner=[60000-15000,-15000,60000-9000,-9000],arm=[60000-3000,-15000,60000+3000,-9000]
assert.ok(free(corner,near)&&!free(arm,near))
// Something on another level is in nobody's way, itself neither.
assert.equal(F.taken([{...street,position:[0,0,5000]}],slab).length,0)
assert.equal(F.taken([slab],slab).length,0)

// A copy on top of its neighbours ends up flush beside them, wherever it lands.
for(let x=-9000;x<=9000;x+=1500)for(let y=-2000;y<=8000;y+=1000){
 const copy=make(walk,x,y),ground=F.taken(scene,copy),step=F.beside([C.bounds(copy)],ground,[12000,12000])
 assert.ok(step,'a place near '+[x,y])
 assert.ok(free(C.bounds(moved(copy,step)),ground))
}

// Loose things: whatever is pressed on another one stands right beside it, in
// every direction, also on a street at an angle.
const beside=(objects,item,lane)=>{
 const {boxes,walls,limit,back}=F.around(objects,item,lane)
 const step=F.beside(boxes,walls,limit,by=>!C.check(objects,null,moved(item,back(by).map(Math.round))))
 return step&&moved(item,back(step).map(Math.round))
}
const solo=['street_furniture.bench','street_furniture.bin','street_furniture.bike_rack','street_furniture.shade','landscape.tree','landscape.ginkgo',
 'transit.subway_entrance','transit.subway_elevator','transit.bus_stop.shelter','transit.bus_stop.assembly','utility.pole','vehicle.car','vehicle.bus',...Object.keys(AtlasKits.items).filter(code=>!AtlasKits.isYard(code))]
let things=0
for(const code of solo)for(const turn of [0,90,180,270])for(const angle of [0,27])for(const at of [[0,0],[150,0],[0,-200],[200,100]]){
 const options=angle?{mapAngleDeg:angle}:{},first=make(code,0,0,turn,options),second=make(code,...at,turn,options)
 assert.ok(C.loose(first),code)
 assert.ok(C.check([first],null,second),code+' lies on another one unnoticed at '+at)
 const next=beside([first],second)
 assert.ok(next,code+' finds a place at '+[turn,angle,at])
 assert.ok(!C.check([first],null,next),code)
 assert.ok(Math.hypot(...next.position.map((n,i)=>n-second.position[i]))<=Math.max(...C.feet(first).map(({box:[l,t,r,b]})=>Math.min(r-l,b-t)))+3000,code+' stays at hand')
 things++
}
// Trees that move aside by themselves keep their leaves apart as well, a mast or a
// bench next to a tree needs no more than its foot.
for(const code of ['sapling','cherry','zelkova','plane','ginkgo','tree'].map(n=>'landscape.'+n))for(const angle of [0,27])for(const at of [[0,0],[300,-200],[-900,100]]){
 const options=angle?{mapAngleDeg:angle}:{},first=make(code,0,0,0,options),second=make(code,...at,0,options),size=Math.max(...ATLAS.items[code].design.dimensions.slice(0,2))
 const find=crowns=>{
  const {boxes,walls,limit,back}=F.around([first],second,false,crowns),step=F.beside(boxes,walls,limit,by=>!C.check([first],null,moved(second,back(by).map(Math.round))))
  return step&&Math.hypot(...moved(second,back(step).map(Math.round)).position.slice(0,2))
 }
 const near=find(false),clear=find(true)
 assert.ok(near<size&&clear>=1.15*size-2,code+' at '+[angle,at]+': '+near+' and '+clear)
}
{
 const tree=make('landscape.plane',0,0),bench=make('street_furniture.bench',200,0),said=crowns=>JSON.stringify(F.around([tree],bench,false,crowns))
 assert.equal(said(true),said(false))
}
// From the street to the kerb, also out of its middle, and out of a junction to
// behind the round corner. In a lane a car only goes forward or back, and it
// keeps its distance.
const near2=make('street_furniture.bench',0,2800),far=make('street_furniture.bench',0,100)
assert.deepEqual(beside([street],near2).position,[0,3920,0])
assert.deepEqual(beside([street],far).position,[0,3920,0])
assert.equal(beside([make(road,0,0,0,{repeat:8,roadWidthMm:28800})],far),null,'too far from the hand')
const arms=[make(road,0,0,0,{repeat:6}),make(road,0,0,90,{repeat:6})]
for(const [x,y,most] of [[0,0,8800],[600,2300,7000],[-3000,-3000,4600],[4000,8000,1500],[12000,0,4500]]){
 const tree=make('landscape.ginkgo',x,y),kerb=beside(arms,tree)
 assert.ok(kerb&&!C.check(arms,null,kerb),'a tree at '+[x,y]+' of a crossroads')
 const off=Math.hypot(kerb.position[0]-x,kerb.position[1]-y)
 assert.ok(off<most,'a tree at '+[x,y]+' of a crossroads goes '+Math.round(off)+' mm')
}
const car=make('vehicle.car',0,1800),behind=beside([street,car],make('vehicle.car',900,1500),true)
assert.deepEqual(behind.position,[5000,1500,0])
// The first piece of a fence or a hedge goes to the kerb as well, with its whole depth.
for(const [code,depth] of [['landscape.hedge',800],['street_furniture.fence',180],['landscape.green_strip',1800]])
 assert.deepEqual(beside([street],make(code,0,3300)).position,[0,3600+depth/2,0],code)
// Buildings, ground and what hangs on something else have rules of their own.
for(const code of ['building.villa',road,walk])assert.ok(!C.loose(make(code,0,0)),code)
assert.ok(!C.loose({...near2,options:{mount:{}}}))
console.log('PASS · nearest free place, largest free part, hairline gaps, what lies on what, 143 copies beside their neighbours, '+things+' loose things')
