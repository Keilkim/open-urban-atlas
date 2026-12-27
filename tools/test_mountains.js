// node tools/test_mountains.js
// Mountain tiles: those that touch are one mountain, it grows with every tile,
// and it is ground of its own, so nothing is put on it and it goes on nothing.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','bearing','kits','sizes','mountains','avenue','contacts','striping','ground','slabs','junction','snapping','lots',
 'inks','extrude','facility','daylight','buildings','forecourt','access','constraints','plots','islands','assembly','cornercuts','intersections','frontage','mounts','roadjoins',
 'sidecorners','scene','strokepath','roadstroke','freespot','setfit','streetruns'])require('../app/'+file)
const M=AtlasMountains,C=AtlasConstraints,walk='sidewalk.paving'
let made=0
const put=(code,x,y,options={},rotation=0,z=0)=>({instanceId:'t-'+ ++made,code,position:[x,y,z],rotation,options})
const hill=(x,y,options={},rotation=0)=>put(M.code,x,y,options,rotation)
const looks=(objects,item)=>M.plan(objects).get(item.instanceId).map(p=>M.look({pattern:p.key}))
const peak=(objects,item)=>Math.max(...looks(objects,item).flatMap(l=>l.hill))
const keys=(objects,item)=>M.plan(objects).get(item.instanceId).map(p=>p.key)
const refused=(before,after,objects)=>C.check(objects,before,after)?.message

// Tiles that share a side are one mountain. A corner or a gap is not enough.
{
 const a=hill(0,0),b=hill(12000,0),c=hill(24000,12000),d=hill(40000,0)
 assert.deepEqual(M.groups([a,b,c,d]).map(g=>g.length).sort(),[1,1,2])
 assert.deepEqual(M.groups([a,put(walk,12000,0)]).map(g=>g.length),[1])
}
// It is higher in the middle, lies flat at its edge, and grows with the ground it has.
{
 const one=hill(0,0),around=[-12000,0,12000].flatMap(x=>[-12000,0,12000].map(y=>x||y?hill(x,y):one))
 const small=peak([one],one),large=peak(around,one)
 assert.ok(small>1500&&small<6000,small)
 assert.ok(large>small*1.8,large+' after '+small)
 const wide=hill(0,0,{widthMm:60000,depthMm:60000}),top=peak([wide],wide)
 assert.ok(top>large&&top<30000,top)
 // Seen from outside there is an edge all around, and none between two tiles.
 const pair=[hill(0,0),hill(12000,0)],length=l=>l.rim.reduce((n,[p,q])=>n+Math.hypot(p[0]-q[0],p[1]-q[1]),0)
 const total=pair.reduce((n,o)=>n+looks(pair,o).reduce((m,l)=>m+length(l),0),0)
 assert.ok(Math.abs(total-72000)<20,total)
 for(const l of looks([one],one))for(const [x,y,h] of l.trees)assert.ok([x,y,h].every(Number.isFinite)&&h>=0)
}
// Two pieces that meet have the same ground along the line between them.
{
 const pair=[hill(0,0),hill(12000,0)],all=pair.flatMap(o=>M.plan(pair).get(o.instanceId).map(p=>({x:o.position[0]+p.at[0],y:o.position[1]+p.at[1],w:p.widthMm,look:M.look({pattern:p.key})})))
 let seams=0
 for(const p of all)for(const q of all)if(p.y===q.y&&Math.abs(p.x+p.w/2-(q.x-q.w/2))<1){
  const n=Math.sqrt(p.look.hill.length)
  for(let j=0;j<n;j++)assert.ok(Math.abs(p.look.hill[j*n+n-1]-q.look.hill[j*n])<=1)
  seams++
 }
 assert.equal(seams,6)
}
// The same mountain looks the same wherever it stands, when it is drawn again and
// whatever order the others come in. Only a new neighbour changes it.
{
 const one=hill(0,0),two=hill(12000,0),far=hill(90000,0),before=keys([one,two],two)
 assert.deepEqual(keys([one,two,far],two),before)
 const moved=[one,two].map(o=>({...o,position:[o.position[0]+7300,o.position[1]-4100,0]}))
 assert.deepEqual(keys(moved,moved[1]),before)
 assert.notDeepEqual(keys([one],one),keys([one,two],one))
 assert.notDeepEqual(keys([one],one),keys([hill(0,0)],{...one,instanceId:'t-'+made}))
 const autumn={...one,options:{wood:'autumn'}},pines={...one,options:{wood:'pine'}},kinds=o=>looks([o],o).flatMap(l=>l.trees.filter(q=>q[3]>=1150).map(q=>q[4]))
 // Undergrowth has no needles, so only the trees count.
 const share=list=>list.filter(k=>k===M.PINE).length/list.length
 assert.ok(share(kinds(pines))>.7&&share(kinds(autumn))<.4,[share(kinds(pines)),share(kinds(autumn))])
}
// A new tile goes right against the one that is there, in line with it.
{
 const one=hill(0,0)
 assert.deepEqual(M.beside(hill(12700,400),[one]),[12000,0,0])
 assert.deepEqual(M.beside(hill(-300,-13100),[one]),[0,-12000,0])
 assert.equal(M.beside(hill(30000,0),[one]),null)
 const over=M.beside(hill(1500,200),[one])
 assert.equal(Math.max(...over.slice(0,2).map(Math.abs)),12000)
 const three=[one,hill(12000,0),hill(0,12000)],spot=M.beside(hill(12500,12400),three)
 assert.deepEqual(spot,[12000,12000,0])
 assert.deepEqual(M.corner([6900,-5200],[one]),{position:[6000,-6000,0],exact:[true,true]})
 assert.deepEqual(M.corner([26940,3010],[one]),{position:[26900,3000,0],exact:[false,false]})
}
// A lot and a mountain are both ground. Neither lies on the other.
{
 const lot=put(walk,0,0,{site:true,lengthMm:12000,walkWidthMm:12000}),peakTile=hill(4000,0)
 assert.match(refused(null,peakTile,[lot]),/^대지 위에는 산을/)
 assert.match(refused(null,lot,[peakTile]),/^산 위에는 대지를/)
 assert.equal(refused(null,hill(12000,0),[lot]),undefined)
 assert.equal(refused(null,{...lot,position:[-8000,0,0]},[peakTile]),undefined)
}
// Nothing stands on it, and it does not come down on a street or a house.
{
 const one=hill(0,0)
 for(const [code,options] of [['building.commercial',{}],['landscape.tree',{}],['street_furniture.bench',{}],['people.walking',{}],['vehicle.car',{}]])
  assert.ok(refused(null,put(code,1000,1000,options),[one]),code)
 for(const [code,options] of [['road.straight',{lengthMm:20000}],['building.commercial',{}],['people.walking',{}],['vehicle.car',{}]])
  assert.ok(refused(null,one,[put(code,1000,1000,options)]),code)
 for(const code of ['people.walking','landscape.tree'])assert.equal(refused(null,put(code,9000,1000),[one]),undefined)
 assert.equal(refused(null,hill(12000,0),[one]),undefined)
 assert.ok(refused(null,hill(11000,0),[one]))
}
// A street, a sidewalk and a stream go through it. It stays on both sides of them,
// nothing of it hangs over them, and it is whole again without them.
{
 const one=hill(0,0,{widthMm:24000,depthMm:24000}),whole=keys([one],one)
 for(const [code,options,half] of [['road.straight',{lengthMm:40000},3600],[walk,{repeat:12,walkWidthMm:3000},1500]]){
  const way=put(code,0,0,options)
  assert.equal(refused(null,way,[one]),undefined,code)
  const parts=M.left(one,[one,way])
  assert.deepEqual(parts.map(b=>[b[1],b[3]]).sort((p,q)=>p[0]-q[0]),[[-12000,-half],[half,12000]],code)
  assert.ok(Math.abs(M.share(one,[one,way])-(1-half/12000))<.001)
  assert.deepEqual(M.parted([way],[one]),[one])
  for(const p of M.plan([one,way]).get(one.instanceId))for(const [,y] of M.look({pattern:p.key}).trees)assert.ok(Math.abs(p.at[1]+y)>half+500,code)
  assert.notDeepEqual(keys([one,way],one),whole)
  // Somebody may be on the street there, but not on what is left of the mountain.
  assert.equal(refused(null,put('people.walking',2000,0),[one,way]),undefined)
  assert.ok(refused(null,put('people.walking',2000,6000),[one,way]))
 }
 assert.deepEqual(keys([one],one),whole)
 // A street beside it leaves it alone, and one that covers it leaves nothing.
 const beside=put('road.straight',0,15600,{lengthMm:40000}),small=hill(0,0,{widthMm:6000,depthMm:6000})
 assert.deepEqual(M.parted([beside],[one]),[])
 assert.equal(M.left(small,[small,put('road.straight',0,0,{lengthMm:40000})]).length,0)
 // Two tiles that a street parts are still drawn together on each side of it.
 const pair=[hill(0,0),hill(12000,0)],way=put('road.straight',6000,0,{lengthMm:40000})
 const length=looks([...pair,way],pair[0]).concat(looks([...pair,way],pair[1])).reduce((n,l)=>n+l.rim.reduce((m,[p,q])=>m+Math.hypot(p[0]-q[0],p[1]-q[1]),0),0)
 assert.ok(Math.abs(length-2*(2*24000+2*2400))<40,length)
}
// It is taken apart into pieces that cover the tile once, without anything left out.
{
 const one=hill(5000,-3000,{widthMm:18000,depthMm:12000},90),hills=M.plan([one]).get(one.instanceId)
 const {parts}=R.expand({...one,options:{...one.options,hill:hills}})
 assert.equal(parts.length,hills.length)
 assert.equal(Math.round(hills.reduce((n,p)=>n+p.widthMm*p.depthMm,0)/1e6),216)
 assert.ok(parts.every(p=>p.code===M.code&&p.options.joined.sides==='hill'))
}
// The form of a mountain shows in the drawing in lines too: every colour it is painted
// with has a grey there, with the ground and the shaded sides darker than the crowns.
{
 const {pen}=require('../art/pen'),draw=require('../art/mountain')[M.code],{hillTone}=AtlasInks,used=new Set()
 const light=c=>parseInt(c.slice(1,3),16)
 for(const wood of ['mixed','pine','autumn'])for(const wide of [6000,12000,36000]){
  const one=hill(0,0,{widthMm:wide,depthMm:wide,wood})
  for(const at of [45,135,225,315])for(const q of M.plan([one]).get(one.instanceId)){
   const p=pen(at)
   p.joined={pattern:q.key,sides:'hill'};p.size=q
   draw(p)
   for(const [,c] of p.finish().body.matchAll(/<polygon[^>]*? fill="(#[0-9a-f]{6})"/g))used.add(c)
  }
 }
 assert.ok(used.size>40,used.size)
 assert.deepEqual([...used].filter(c=>!hillTone.has(c)),[])
 const tones=[...used].map(c=>light(hillTone.get(c)))
 assert.ok(Math.max(...tones)===255&&Math.min(...tones)<200&&new Set(tones).size>8,[...new Set(tones)].join())
}
// Open rock is at the top of a high mountain only, and trees grow around it.
{
 const small=hill(0,0),large=hill(0,0,{widthMm:36000,depthMm:36000})
 assert.ok(looks([small],small).every(l=>l.rock.every(n=>n===0)))
 const pieces=looks([large],large),level=pieces.flatMap(l=>l.rock.map((n,k)=>({n,h:l.hill[Math.floor(k/4)*5+k%4]}))),mean=list=>list.reduce((n,q)=>n+q.h,0)/list.length
 const [bare,wood]=[level.filter(q=>q.n),level.filter(q=>!q.n)]
 assert.ok(bare.length>8&&bare.length<level.length/3,bare.length+' of '+level.length)
 assert.ok(mean(bare)>mean(wood)*1.8)
}
console.log('ok mountains')
