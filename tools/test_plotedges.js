// node tools/test_plotedges.js
// Lots pulled by their sides: the ground follows the hand to the millimetre in
// whatever strips it is stored, meets kerbs and neighbours, and never stacks.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','bearing','kits','avenue','contacts','striping','ground','slabs','junction','snapping','lots','inks',
 'extrude','facility','daylight','buildings','forecourt','access','constraints','plots','plotedges'])require('../app/'+file)
const P=AtlasPlots,E=AtlasPlotEdges,G=AtlasGround
let count=0
const id=()=>'t'+ ++count
const lot=([l,t,r,b],group,extra={})=>({instanceId:id(),code:'sidewalk.paving',position:[(l+r)/2,(t+b)/2,0],rotation:0,
 options:{site:true,...((r-l)%3000===0&&b-t===3000&&r-l<=36000?{repeat:(r-l)/3000}:{lengthMm:r-l,walkWidthMm:b-t}),...(group?{pavingGroup:group}:{}),...extra}})
// The way the brush stores a rectangle: rows of 3 m.
const rows=([l,t,r,b],group,extra)=>Array.from({length:(b-t)/3000},(_,n)=>lot([l,t+n*3000,r,t+n*3000+3000],group,extra))
const road=(x,y,length,turn=0,wide=7200)=>({instanceId:id(),code:'road.straight',position:[x,y,0],rotation:turn,options:{lengthMm:length,roadWidthMm:wide}})
const plots=objects=>P.split(objects)
const seen=objects=>{
 const m=plots(objects)
 return objects.filter(P.isLot).flatMap(o=>m.get(o.instanceId).map(p=>p.box))
}
const m2=boxes=>Math.round(boxes.reduce((n,b)=>n+P.area(b),0)/1e4)/100
const read=(objects,at=0)=>E.read(objects,objects.filter(P.isLot)[at],plots(objects))
const side=(l,k,near)=>{
 const list=l.sides.filter(q=>q.i===k%2&&q.s===(k<2?-1:1)&&(near===undefined||Math.abs(q.at-near)<2))
 assert.equal(list.length,1,'side '+k+(near===undefined?'':' at '+near)+': '+JSON.stringify(l.sides))
 return list[0]
}
// Everything that a drawing must stay after each pull.
function sound(objects,what){
 const boxes=seen(objects)
 for(const [n,a] of boxes.entries())for(const b of boxes.slice(0,n))assert(!P.meet(a,b),what+': ground lies on ground '+a+' / '+b)
 for(const o of objects){
  const again=G.read(o.code,o.options)
  for(const key of ['lengthMm','walkWidthMm','site'])assert.equal(again[key],o.options[key],what+': '+key+' '+JSON.stringify(o.options))
  assert(!o.options.repeat||o.options.repeat>=1&&o.options.repeat<=12&&Number.isInteger(o.options.repeat),what)
 }
 assert.equal(new Set(objects.map(o=>o.instanceId)).size,objects.length,what+': ids')
}
function pull(objects,k,to,{near,at,...options}={}){
 const l=read(objects,at),q=side(l,k,near),plan=E.move(objects,l,q,to,{fresh:id,group:'new',...options})
 sound(plan.objects,'side '+k+' to '+to)
 return plan
}
const whole=objects=>E.box(read(objects))

// A lot of rows follows the hand on every side, out and in.
const plain=rows([0,0,18000,15000],'g'),before=JSON.stringify(plain)
for(const [k,to,box] of [[0,-1000,[-1000,0,18000,15000]],[2,18700,[0,0,18700,15000]],[1,-2500,[0,-2500,18000,15000]],[3,30000,[0,0,18000,30000]],
 [0,4300,[4300,0,18000,15000]],[2,5000,[0,0,5000,15000]],[1,13200,[0,13200,18000,15000]],[3,1800,[0,0,18000,1800]],[3,100000,[0,0,18000,100000]]]){
 const {objects}=pull(plain,k,to)
 assert.deepEqual(whole(objects),box)
 assert(new Set(objects.map(o=>o.options.pavingGroup)).size===1)
}
assert.equal(JSON.stringify(plain),before,'the drawing before a pull stays as it was')
// Back to where it was nothing has happened.
assert.equal(pull(plain,2,18000).objects,plain)
// Pull after pull stays exact and does not pile up strips.
{
 let objects=plain,box=[0,0,18000,15000]
 let seed=7
 const next=n=>(seed=(seed*1103515245+12345)%2147483648)%n
 for(let n=0;n<400;n++){
  const k=next(4),size=box[k%2+2]-box[k%2]
  const to=box[k]+(k<2?-1:1)*(Math.max(1800-size,(next(80)-40)*100+(next(5)?0:next(100))))
  objects=pull(objects,k,to).objects
  box[k]=to
  if(box[2]-box[0]>60000||box[3]-box[1]>60000){objects=rows([0,0,18000,15000],'g');box=[0,0,18000,15000]}
  assert.deepEqual(whole(objects).map(Math.round),box.map(Math.round),'pull '+n)
 }
 assert(objects.length<60,'strips after 400 pulls: '+objects.length)
}
// A single strip becomes a group only when it needs a second one.
{
 const one=[lot([0,0,6000,3000])]
 let {objects}=pull(one,2,9000)
 assert.equal(objects.length,1);assert.equal(objects[0].instanceId,one[0].instanceId);assert.equal(objects[0].options.pavingGroup,undefined)
 objects=pull(one,3,20000).objects
 assert.deepEqual(whole(objects),[0,0,6000,20000]);assert(objects.length>1&&objects.every(o=>o.options.pavingGroup==='new'))
}
// An L: the notch fills up level with the rest, and a wing can be pushed away.
{
 const l=rows([0,0,18000,6000],'g').concat(rows([0,6000,6000,15000],'g')),lotOf=read(l)
 assert.equal(lotOf.sides.length,6);assert.equal(E.box(lotOf),null)
 const notch=side(lotOf,3,6000)
 assert.deepEqual([notch.lo,notch.hi],[6000,18000])
 const to=E.rest(l,lotOf,notch,14600,{reach:600})
 assert.equal(to.to,15000);assert(to.level)
 assert.deepEqual(whole(pull(l,3,15000,{near:6000}).objects),[0,0,18000,15000])
 // Its long side pushed past the notch takes the wing along as far as it goes.
 assert.equal(m2(seen(pull(l,2,8000,{near:18000}).objects)),m2([[0,0,8000,6000],[0,6000,6000,15000]]))
 const wing=side(lotOf,2,18000)
 assert.equal(E.rest(l,lotOf,wing,1000).to,1800,'the side is as long as its own rows')
}
// A side meets kerbs, walks, houses and other lots, and lies level with them.
{
 const street=road(0,-10000,60000),other=rows([24000,1000,30000,10000],'h'),objects=plain.concat(street,other),l=read(objects)
 const top=side(l,1),right=side(l,2)
 assert.deepEqual([E.rest(objects,l,top,-5900,{reach:800}).to,E.rest(objects,l,top,-5900,{reach:800}).by],[-6400,street])
 assert.equal(E.rest(objects,l,top,-5900).to,-5900)
 assert.equal(E.rest(objects,l,right,23500,{reach:800}).to,24000)
 assert.equal(E.rest(objects,l,side(l,3),10300,{reach:800}).to,15000-4700,'the end of a lot far away is no line')
 // A walk beside it has two ends. The joints between its cells are none.
 const walk=[0,1,2,3].map(n=>({...lot([n*3000,-3000,n*3000+3000,0]),options:{repeat:1}})),by=plain.concat(walk),near=side(read(by),2)
 assert.equal(E.rest(by,read(by),near,9400,{reach:800}).to,9400)
 assert.equal(E.rest(by,read(by),near,11500,{reach:800}).to,12000)
 // Below the street there is nothing. Behind it the lot goes on.
 for(const want of [-6500,-9000,-13500,-14400])assert.equal(E.rest(objects,l,top,want,{reach:0}).to,-6400,'hand at '+want)
 assert.equal(E.rest(objects,l,top,-14700).to,-14700)
 const over=pull(objects,1,-16600).objects
 assert.equal(m2(seen(over).filter(b=>b[0]<20000)),m2([[0,-6400,18000,15000],[0,-16600,18000,-13600]]))
 // Two lots that touch stay two. On the same ground they are one.
 const flush=pull(objects,2,24000).objects
 assert.equal(new Set(flush.filter(P.isLot).map(o=>o.options.pavingGroup)).size,2)
 const joined=pull(objects,2,26000)
 assert(joined.joined);assert.equal(new Set(joined.objects.filter(P.isLot).map(o=>o.options.pavingGroup)).size,1)
 assert.equal(m2(seen(joined.objects)),m2([[0,0,26000,15000],[26000,1000,30000,10000]]))
}
// Another height or colour is taken over with the ground.
{
 const objects=rows([0,0,9000,9000],'g',{walkHeightMm:0}).concat(rows([12000,0,18000,9000],'h').map(o=>({...o,ink:{fill:'#aabbcc'}})))
 const {objects:next}=pull(objects,2,14000)
 assert(next.every(o=>o.options.walkHeightMm===0&&!o.ink&&o.options.pavingGroup==='g'))
 assert.deepEqual(whole(next),[0,0,18000,9000])
}
// A street across a lot: the sides along it have no grip, the far part can go,
// and what is pushed away does not come back when the street leaves.
{
 const lotRows=rows([0,0,24000,18000],'g'),street=road(12000,9000,60000),objects=lotRows.concat(street),l=read(objects)
 assert.equal(l.sides.filter(q=>q.free).length,6);assert.equal(l.sides.filter(q=>!q.free).length,2)
 const far=side(l,3,18000)
 const away=E.rest(objects,l,far,12700)
 assert(away.gone);assert.equal(away.to,12600)
 const half=pull(objects,3,12600,{near:18000}).objects
 assert.equal(m2(seen(half)),m2([[0,0,24000,5400]]))
 assert.equal(E.rest(objects,l,far,14000).to,14400,'a part keeps 1.8 m')
 // Its side along the street, pushed in, takes the hidden ground along.
 const alone=pull(objects,3,3000,{near:5400}).objects.filter(P.isLot)
 assert.equal(m2(seen(alone)),m2([[0,0,24000,3000],[0,12600,24000,18000]]))
 assert.deepEqual(whole(pull(objects,3,20000,{near:18000}).objects.filter(P.isLot)),[0,0,24000,20000],'whole again without the street')
}
// Whatever the lot looks like, a pull changes the ground by just that strip.
{
 let seed=11
 const next=n=>(seed=(seed*48271)%2147483647)%n
 const union=boxes=>{const out=[];for(const b of boxes)out.push(...P.carve(b,out));return out}
 for(let n=0;n<600;n++){
  let objects=[]
  for(let k=0;k<1+next(3);k++){
   const x=next(12)*1000,y=next(12)*1000
   objects.push(...rows([x,y,x+3000*(1+next(6)),y+3000*(1+next(4))],'g'))
  }
  if(next(2))objects.push(road(next(15)*1000,next(15)*1000,50000,next(2)*90))
  const l=read(objects)
  if(!l.sides.some(q=>q.free))continue
  const free=l.sides.filter(q=>q.free),q=free[next(free.length)],want=q.at+(next(24)-12)*700
  const spot=E.rest(objects,l,q,want,{step:100,reach:next(2)*900})
  const plan=E.move(objects,l,q,spot.to,{fresh:id,group:'new'})
  sound(plan.objects,'case '+n)
  const d=q.s*(spot.to-q.at),strip=q.i?[q.lo,Math.min(q.at,spot.to),q.hi,Math.max(q.at,spot.to)]:[Math.min(q.at,spot.to),q.lo,Math.max(q.at,spot.to),q.hi]
  const holes=objects.filter(o=>P.covers(o)).flatMap(P.takes),was=union(l.seen),now=union(seen(plan.objects))
  const want2=d>0?union(was.concat(P.carve(strip,holes))):was.flatMap(b=>P.carve(b,[strip]))
  const missing=want2.flatMap(b=>P.carve(b,now)),extra=now.flatMap(b=>P.carve(b,want2))
  // Leftovers narrower than a metre go. Nothing else may differ.
  const thick=list=>list.filter(b=>Math.min(b[2]-b[0],b[3]-b[1])>1800)
  assert.deepEqual(thick(extra),[],'case '+n+' adds ground nobody asked for')
  assert.deepEqual(thick(missing),[],'case '+n+' loses ground')
 }
}
// The limit of a drawing holds.
{
 const many=rows([0,0,18000,15000],'g').concat(Array.from({length:2995},(_,n)=>({instanceId:id(),code:'landscape.tree',position:[n*10,90000,0],rotation:0,options:{}})))
 const l=read(many),plan=E.move(many,l,side(l,3),40000,{fresh:id,group:'new'})
 assert(plan.issue&&plan.objects===many)
}
console.log('PASS lots pulled by their sides: every side, notches, wings, kerbs, neighbours, streets across, heights, limits')
