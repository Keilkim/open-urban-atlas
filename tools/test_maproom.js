// node tools/test_maproom.js
// What is put down on an imported map keeps off its streets, walks and houses.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','bearing','kits','avenue','contacts','inks','striping','ground','slabs','junction','snapping','lots',
 'extrude','facility','daylight','buildings','constraints','plots','roadjoins','setfit','mapclearance','mapjoins','mapmarkings','mappresets',
 'mapwalkart','maplayout','mapshapes','mapcontacts','mapedits','maproom'])require('../app/'+file)
const {issue,aside,part,squeeze,wedge,onto,reach,replaced}=AtlasMapRoom,C=AtlasConstraints
const angle=22,turn=(x,y,a=angle)=>{
 const c=Math.cos(a*Math.PI/180),s=Math.sin(a*Math.PI/180)
 return [Math.round(x*c-y*s),Math.round(x*s+y*c)]
}
const rect=(x,y,w,d)=>[[x-w/2,y-d/2],[x+w/2,y-d/2],[x+w/2,y+d/2],[x-w/2,y+d/2]].map(p=>turn(...p))
const walk={walkWidthMm:3000,walkHeightMm:150}
// A block with four streets around it, their walks on the inside and two houses.
const ring=[[-24000,-24000],[24000,-24000],[24000,24000],[-24000,24000]].map(p=>turn(...p))
const streets=ring.map((p,i)=>({kind:'road',points:[p,ring[(i+1)%4]],widthMm:7200,walks:{right:{...walk}},assetId:'street'+i}))
const houses=[{kind:'building',style:'house',floors:2,points:rect(-8000,-8000,10000,8000)},{kind:'building',style:'villa',floors:3,points:rect(9000,8000,9000,9000)}]
const site={kind:'site',points:ring,axisDeg:angle,walkHeightMm:200}
const map=[...streets,site,...houses]
let n=0
const make=(code,x,y,options={},rotation=0,free=true)=>Recipes.create('o'+n++,code,...turn(x,y),rotation,0,{...(free?{mapAngleDeg:angle}:{}),...options})
const villa=(x,y,options={},rotation=0)=>make('building.villa',x,y,{buildingType:'piloti',widthMm:7600,depthMm:6000,floors:4,frontage:'none',frontDepthMm:0,...options},rotation)
const kind=(item,before,objects)=>issue(map,item,{before,objects})?.kind
const moved=(o,[x,y])=>({...o,position:[x,y,o.position[2]]})
const far=(a,b)=>Math.hypot(a.position[0]-b.position[0],a.position[1]-b.position[1])

// Who may stand where.
const bench=(x,y,options,rotation)=>make('street_furniture.bench',x,y,options,rotation)
assert.equal(kind(bench(0,-23000)),'street')
assert.equal(kind(bench(0,-18900)),undefined)
assert.equal(kind(bench(-8000,-8000)),'house')
assert.equal(kind(bench(8000,-8000)),undefined)
assert.equal(kind(villa(0,-23000)),'street')
assert.equal(kind(villa(0,-15000)),'walk')
assert.equal(kind(villa(8000,-8000)),undefined)
assert.equal(kind(villa(-2000,-8000)),'house')
const car=(x,y)=>make('vehicle.car',x,y)
assert.equal(kind(car(0,-24000)),undefined)
assert.equal(kind(car(0,-18900)),undefined)
assert.equal(kind(car(-8000,-8000)),'house')
// The crown of a tree reaches over the kerb, its trunk does not.
assert.equal(kind(make('landscape.tree',0,-19800)),undefined)
assert.equal(kind(make('landscape.tree',0,-20200)),'street')
const square=(code,x,y)=>make(code,x,y,{},0,false)
assert.equal(kind(square('road.alley',0,-23000)),'street')
assert.equal(kind(square('road.alley',0,-14700)),'walk')
assert.equal(kind(square('road.island',0,-24000)),undefined)
assert.equal(kind(square('road.intersection.four_way',0,0)),'street')
assert.match(issue(map,square('road.intersection.four_way',0,0)).message,/‘차도’를 길에 이어 그리면/)
for(const code of ['people.walking','drainage.manhole'])assert.equal(kind(make(code,0,-24000)),undefined,code)
for(const code of ['street_furniture.bollard','landscape.grass'])assert.equal(kind(make(code,0,-24000)),'street',code)
assert.equal(kind(bench(0,-23000,{mount:{id:'x',slot:'y'}})),undefined)
assert.equal(issue(undefined,bench(0,-23000)),null)
assert.equal(issue([],bench(0,-23000)),null)
// All of the street is shown, and every reason reads like the ones for drawn things.
assert.equal(issue(map,bench(0,-23000)).outline.length,1)
assert.equal(issue(map,bench(0,-23000)).message,'벤치 위치가 차도와 겹쳐요. 보도나 차도 밖에 놓으세요.')
assert.equal(issue(map,villa(0,-15000)).message,'보도와 겹쳐요. 조금 떨어뜨려 주세요.')
assert.match(issue(map,villa(-2000,-8000)).message,/^지도 건물과 겹쳐요\./)

// What stood on the asphalt in an old scene may go on standing there, but it does
// not move into a house.
assert.equal(kind(bench(5000,-23500),bench(0,-23000)),undefined)
assert.equal(kind(bench(-8000,-8000),bench(0,-23000)),'house')
assert.equal(kind(villa(1000,-22000),villa(0,-22000)),undefined)
// It is the ground that counts. A house that only touches the round corner of a
// street has no leave to turn or to move onto all of it.
const long={widthMm:11600,depthMm:5000},touching=make('building.villa',14331,-17675,{...villa(0,0).options,...long})
assert.equal(kind(touching),'walk')
assert.equal(kind(touching,touching),undefined)
assert.equal(kind({...touching,rotation:90},touching),'street')
const half=villa(0,-20400)
for(const [x,y,to] of [[0,-20400],[900,-20400],[-7000,-20400],[4000,-20000],[0,-19000]])
 assert.equal(kind(villa(x,y),half),to,x+' '+y)
for(const [x,y] of [[0,-20800],[6000,-21000],[0,-24000]])assert.equal(kind(villa(x,y),half),'street',x+' '+y)
// Wider, deeper away from the street, higher: all of that is free. Deeper onto it is not.
assert.equal(kind(villa(1000,-20400,{widthMm:7600}),half),undefined)
assert.equal(kind(villa(0,-20400,{floors:9}),half),undefined)
assert.equal(kind(villa(0,-19400,{depthMm:8000}),half),undefined)
assert.equal(kind(villa(0,-21400,{depthMm:8000}),half),'street')
// Small steps cannot add up to a large one, and every step along the street is free.
let edge=-20400
for(let o=half,next;edge>-24000&&!issue(map,next=villa(0,edge-50),{before:o});edge-=50)o=next
assert(-20400-edge<=300,'crept '+(-20400-edge)+' mm')
for(let x=0,o=half;x<9000;x+=130){
 const next=villa(x,-20400)
 assert.equal(kind(next,o),undefined,'along at '+x)
 o=next
}

// A building takes the place of a house that it is put down on: over its middle or
// over a good part of it. One that it only cuts into stays in the way.
const hidden=(...objects)=>[...replaced(map,objects)].map(s=>houses.indexOf(s))
assert.equal(kind(villa(-8000,-8000)),undefined)
assert.deepEqual(hidden(villa(-8000,-8000)),[0])
assert.equal(kind(villa(-4600,-8000)),undefined,'over its middle')
assert.equal(kind(villa(-2000,-8000)),'house')
assert.deepEqual(hidden(villa(-500,-8000)),[],'a narrow cut leaves it standing')
assert.deepEqual(hidden(villa(8000,-8000)),[])
assert.deepEqual(hidden(bench(-8000,-8000),make('landscape.tree',-8000,-8000)),[],'only buildings do that')
assert.deepEqual(hidden(villa(-8000,-8000),villa(9000,8000)),[0,1])
assert.deepEqual(hidden(villa(-8000,-8000,{},90),villa(-8000,-8000,{mapAngleDeg:-10})),[0],'however it is turned')
// The hidden house is in nobody's way, and it is back when the building goes.
const instead=villa(-9200,-8000)
assert.equal(kind(bench(-4000,-8000),undefined,[instead]),undefined)
assert.equal(kind(bench(-4000,-8000),undefined,[]),'house')
assert.equal(kind({...bench(-4000,-8000),instanceId:instead.instanceId},undefined,[instead]),'house','its own move brings the house back')
// Having replaced one house gives no leave to run into the next one.
assert.equal(kind(villa(4200,8000),villa(-8000,-8000)),'house')
// A landmark covers whatever is there, a whole block if need be.
const tower=make('landmark.lotte_world_tower',0,0)
assert.deepEqual(hidden(tower),[0,1])
assert.equal(issue(map,tower).kind,'street')
assert.equal(issue(map,tower,{passes:['house','street','walk']}),null)

// The nearest free place, measured against a fine search in all directions.
// It is not on a house, unless the item is meant for that one from the start.
function nearest(item,limit){
 const on=issue(map,item)?.kind==='house'?0:replaced(map,[item]).size
 for(let r=0;r<=limit;r+=100)for(let i=0;i<72;i++){
  const p=[Math.round(item.position[0]+r*Math.cos(i*Math.PI/36)),Math.round(item.position[1]+r*Math.sin(i*Math.PI/36))]
  if(!issue(map,moved(item,p))&&replaced(map,[moved(item,p)]).size<=on)return r
 }
 return Infinity
}
const review=AtlasMapContacts.prepare(map)
let seed=5,pushed=0,worst=0
const random=(lo,hi)=>lo+(hi-lo)*((seed=(seed*16807)%2147483647)/2147483647)
for(let i=0;i<120;i++){
 const item=[bench,villa,(x,y,o,r)=>make('landscape.tree',x,y,o,r),(x,y,o,r)=>make('kit.shade',x,y,o,r)][i%4](random(-29000,29000),random(-29000,29000),
  {mapAngleDeg:i%3?angle:Math.round(random(-44,44))},90*(i%4))
 const reach=i%4===1?6000:3000,found=aside(map,item,{reach,ok:p=>moved(item,p)})
 if(!issue(map,item)){assert.equal(far(found,item),0);continue}
 const best=nearest(item,reach)
 if(!found){assert(best>reach*.9,'free at '+best+' '+JSON.stringify(item));continue}
 pushed++
 assert(!issue(map,found),JSON.stringify(found))
 assert.equal(review.check(found),undefined,'not on the list of things to check')
 assert(found.position.every(Number.isInteger))
 worst=Math.max(worst,far(found,item)-best)
}
assert(pushed>40&&worst<450,'pushed '+pushed+', '+Math.round(worst)+' mm too far')

// Flush with the kerb: a finger's breadth back lies on the asphalt.
const kerbed=aside(map,bench(3000,-21500),{reach:3000,ok:p=>moved(bench(3000,-21500),p)}),[u,v]=turn(0,-5)
assert(issue(map,moved(kerbed,[kerbed.position[0]+u,kerbed.position[1]+v])))
// `ok` can refuse a place, and other things stand in the way as well.
const start=bench(3000,-21500)
let asked=0
assert.equal(aside(map,start,{reach:3000,ok:()=>{asked++;return null}}),null)
assert(asked>0)
const block=C.footprint(kerbed,C.bounds(kerbed)),next=aside(map,start,{reach:3000,others:[block],ok:p=>moved(start,p)})
assert(next&&!issue(map,next)&&far(next,kerbed)>400&&!AtlasMapClearance.prepare([{kind:'building',points:block}])(C.footprint(next)))
assert.equal(aside(map,start,{reach:3000,most:200,ok:p=>p}),null)
assert.equal(aside(map,make('people.walking',0,-24000),{reach:3000,ok:p=>p}),null)

// A drawn building keeps the pressed corner and ends at what is in its way.
const drawn=(l,t,r,b)=>villa((l+r)/2,(t+b)/2,{widthMm:r-l,depthMm:b-t})
const size=b=>[b[2]-b[0],b[3]-b[1]],free=(o,b)=>!issue(map,{...o,options:{...o.options,widthMm:size(b)[0],depthMm:size(b)[1]},position:C.footprint(o,b).reduce((sum,p)=>sum.map((n,i)=>n+p[i]/4),[0,0]).concat(0)})
const over=drawn(2000,-23000,14000,-6000),cut=part(map,over,{min:[6000,5000],corner:turn(2000,-6000)})
assert(free(over,cut))
assert.equal(size(cut)[0],12000)
assert(Math.abs(size(cut)[1]-(17400-6000))<8,'up to the walk '+size(cut))
const [,,,low]=C.footprint(over,cut)
assert(Math.hypot(low[0]-turn(2000,-6000)[0],low[1]-turn(2000,-6000)[1])<3,'the pressed corner stays')
// Begun on the asphalt, it keeps the corner that lies on the lot.
const back=part(map,over,{min:[6000,5000],corner:turn(2000,-23000)})
assert.deepEqual(back.map(Math.round),cut.map(Math.round))
assert.equal(part(map,drawn(-12000,-11000,-4000,-5000),{min:[6000,5000],corner:turn(-12000,-11000),others:[houses[0].points]}),null)

// A pressed one gets smaller where a lot is a little too tight for it.
const tight=[...map,{kind:'building',style:'house',floors:1,points:rect(4000,-8000,1000,14000)},{kind:'building',style:'house',floors:1,points:rect(11600,-8000,1000,14000)}]
const pressed=villa(7800,-8000),fitted=squeeze(tight,pressed,{min:[6000,5000]})
assert(Math.abs(size(fitted)[0]-6600)<8&&Math.abs(size(fitted)[1]-6000)<1,'as wide as the gap '+size(fitted))
assert.equal(squeeze(tight,pressed,{min:[7000,5000]}),null)
assert.equal(squeeze(map,villa(-8000,-8000),{min:[6000,5000],others:[houses[0].points]}),null)
assert.equal(squeeze(tight,pressed,{others:[C.footprint(pressed)],min:[6000,5000]}),null)

// Pressed on a house, a building is meant for that one. Where the row is too tight
// for the smallest size, a neighbour gives way as well, and no more than needed.
const row=[-6600,-1000,4600,10200].map(x=>({kind:'building',style:'house',floors:2,points:rect(x,-8000,5400,6400)}))
const terrace=[...streets,site,...row],min=()=>[6000,5000],own=villa(-1000,-8000)
assert.equal(squeeze(terrace,own,{min:min()}),null)
const put=wedge(terrace,row[1],[own],{objects:[],min})
assert.ok(put.out.has([...put.out].find(w=>w.shape===row[1]))&&put.out.size===2,'the pressed one and one beside it')
const stands={...own,options:{...own.options,widthMm:Math.floor(size(put.part)[0]),depthMm:Math.floor(size(put.part)[1])},
 position:C.footprint(own,put.part).reduce((sum,p)=>sum.map((n,i)=>n+p[i]/4),[0,0]).map(Math.round).concat(0)}
assert.equal(issue(terrace,stands,{least:AtlasMapRoom.HIDES}),null)
assert.deepEqual([...replaced(terrace,[stands])].map(o=>row.indexOf(o)).sort(),[...put.out].map(w=>row.indexOf(w.shape)).sort())
assert.equal(wedge(terrace,row[1],[own],{objects:[],min:()=>[6000,40000]}),null)
// With room for it, it takes the pressed house alone.
assert.equal(wedge(map,houses[0],[villa(-8000,-8000)],{objects:[],min}).out.size,1)
// The sentence does not ask for what was just done.
assert.match(issue(terrace,own).message,/옆 건물과 겹쳐요/)
assert.match(issue(map,villa(-2000,-8000)).message,/그 건물을 눌러 대신/)
// Under the hand is the roof. The place is the middle of the house, in a long one
// the part that is under the hand.
const [cx,cy]=turn(-8000,-8000),behind=p=>[p[0]-9000,p[1]-9000]
assert.ok(Math.hypot(...onto(houses[0],turn(-9500,-7000),behind(turn(-9500,-7000)),10000).map((n,i)=>n-[cx,cy][i]))<3)
const slab={kind:'building',style:'villa',floors:3,points:rect(0,0,40000,9000)},hand=turn(12000,1000)
const [ox,oy]=onto(slab,hand,behind(hand),10000)
assert.ok(Math.hypot(ox-turn(12000,0)[0],oy-turn(12000,0)[1])<5)

// Drawn to a size from the picture of a house, both ends lie where the hand sees them.
// This one reaches from -5 to 5 m, and the ground under a hand on its roof lies 8 m
// farther back along both axes.
const hut=[[-5000,-5000],[5000,-5000],[5000,5000],[-5000,5000]],high=8000
const held=(x,y,seen=[x-high,y-high])=>reach(hut,[x,y],seen).map(Math.round)
assert.deepEqual(held(1000,2000),[1000,2000],'under the roof')
assert.deepEqual(held(7000,2000),[5000,0],'at the foot of the wall')
assert.deepEqual(held(16000,9000),[8000,1000],'on the open ground in front')
assert.deepEqual(held(-4900,-4900),[-4900,-4900])
// A hand that just overshoots the roof does not jump over the ground behind, and
// farther on it is on what it sees there.
assert(Math.hypot(...held(-5100,-5100).map(n=>n+5100))<200)
assert.deepEqual(held(-14000,-14000),[-22000,-22000])
// So the size follows the hand without a leap, whichever way it goes.
for(const [dx,dy] of [[1,1],[-1,-1],[1,-1],[-1,1],[1,0],[0,1],[-1,0],[.3,-1]]){
 let last=held(0,0)
 for(let i=100;i<=24000;i+=100){
  const next=held(dx*i,dy*i)
  assert(Math.hypot(next[0]-last[0],next[1]-last[1])<400,[dx,dy,i,last,next].join(' '))
  last=next
 }
}
// On another house it is that one which is seen, here from its foot to its roof.
assert.deepEqual(held(-9000,-9000,[-9000,-9000]),[-9000,-9000])
// Seen from straight above there is nothing in between.
assert.deepEqual(reach(hut,[9000,0],[9000,0]),[9000,0])
// The pressed house is in nobody's way, however little of it is covered, but the
// next one is. That one makes room for a large part only, or not at all.
assert.equal(issue(map,villa(-2000,-8000),{on:houses[0]}),null)
assert.equal(issue(map,villa(3000,8000),{on:houses[0]}).message,'옆 건물과 겹쳐요. 조금 떨어뜨려 주세요.')
const both=drawn(-2000,2000,12000,12000),from={min:[6000,5000],corner:turn(-2000,2000),on:houses[0]}
assert.deepEqual(part(map,both,from).map(Math.round),C.bounds(both).map(Math.round))
assert(Math.abs(size(part(map,both,{...from,alone:true}))[0]-6500)<8,'up to the house '+size(part(map,both,{...from,alone:true})))
console.log('PASS · asphalt, walks and houses of a slanted map, old overlaps, '+pushed+' things stepped aside, kerb, drawn and pressed buildings, houses that make room, tight rows, the house under the hand, drawing from a house')
