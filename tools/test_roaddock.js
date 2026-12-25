// node tools/test_roaddock.js
// A street that is moved never comes to lie on another one that runs its way. It
// settles beside it with its sidewalks, or meets its end, and T-junctions close.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','bearing','kits','avenue','contacts','striping','ground','slabs','junction','snapping','lots','inks',
 'extrude','facility','daylight','buildings','forecourt','access','constraints','plots','strokepath','roadstroke'])require('../app/'+file)
const {dock}=AtlasRoadStroke,{bounds}=AtlasConstraints
let count=0
const make=(code,x,y,turn,options)=>({instanceId:'o'+ ++count,code,position:[x,y,0],rotation:turn,options})
const road=(x,y,long,turn=0,wide=7200)=>make('road.straight',x,y,turn,{lengthMm:long,roadWidthMm:wide})
const walk=(x,y,long,turn=0,wide=3000)=>make('sidewalk.paving',x,y,turn,{lengthMm:long,walkWidthMm:wide})
// The streets and walks of `group` with their first street at x, y.
const at=(group,x,y)=>{const [a,b]=group[0].position;return group.map(o=>({...o,position:[o.position[0]+x-a,o.position[1]+y-b,0]}))}
const settle=(group,x,y,others,options={})=>{
 const now=at(group,x,y),fit=dock(now[0],now.map(bounds),others,{from:group[0].position,...options})
 return {...fit,group:at(group,x+fit.shift[0],y+fit.shift[1])}
}
const stacked=(a,b)=>a.some(p=>b.some(q=>{
 const m=bounds(p),n=bounds(q)
 return Math.min(m[2],n[2])-Math.max(m[0],n[0])>1&&Math.min(m[3],n[3])-Math.max(m[1],n[1])>1
}))
const near=(a,b,what)=>assert(Math.abs(a-b)<=1,what+': '+a+' is not '+b)

const main=road(0,0,48000),bare=[road(0,30000,20000)]
// Whatever the hand does above the other street, there is no overlap.
for(let y=-12000;y<=12000;y+=300)for(const x of [0,-9000,13000]){
 const {group,shift}=settle(bare,x,y,[main],{reach:0})
 assert(!stacked(group,[main]),'at '+x+','+y)
 if(Math.abs(y)>=7200)assert.deepEqual(shift,[0,0])
 else near(Math.abs(group[0].position[1]),7200,'beside at '+x+','+y)
}
// The nearer side wins, and from the exact middle the one it came from.
near(settle(bare,0,900,[main]).group[0].position[1],7200,'upper side')
near(settle(bare,0,-900,[main]).group[0].position[1],-7200,'lower side')
near(settle(bare,0,0,[main]).group[0].position[1],7200,'back to where it was')
near(settle([road(0,-30000,20000)],0,0,[main]).group[0].position[1],-7200,'back below')
// Near the kerb it is pulled, further away and without a reach it stays.
near(settle(bare,0,7900,[main],{reach:800}).group[0].position[1],7200,'pulled')
assert.deepEqual(settle(bare,0,7900,[main]).shift,[0,0])
assert.deepEqual(settle(bare,0,8100,[main],{reach:800}).shift,[0,0])
// Sidewalks of both streets count. Every street is as wide as it is.
{
 const wide=road(0,0,48000,0,13200),lined=[wide,walk(0,8100,48000),walk(0,-8100,48000)]
 const group=[road(0,40000,20000,0,6000),walk(0,35500,20000),walk(0,44500,20000,180)]
 const {group:end,label}=settle(group,1000,5000,lined)
 assert(!stacked(end,lined));near(end[0].position[1],6600+3000+3000+3000,'walk to walk')
 assert.match(label,/옆에 맞춤/)
 assert(!stacked(settle(group,1000,-300,lined).group,lined))
}
// Between two streets there is only room for one that fits.
{
 const row=[main,road(0,18000,48000)]
 near(settle(bare,0,9500,row,{reach:3000}).group[0].position[1],10800,'the nearer kerb of the gap')
 const tight=[main,road(0,12000,48000)],{group}=settle(bare,0,6000,tight)
 assert(!stacked(group,tight));assert([19200,-7200].includes(Math.round(group[0].position[1])),group[0].position[1])
}
// On the last stretch of a street the end is nearer than the side.
{
 const {group,label}=settle(bare,32000,800,[main])
 assert.deepEqual(group[0].position.slice(0,2),[34000,0]);assert.equal(label,'차도 연결')
}
// Vertical streets do the same.
{
 const up=road(0,0,48000,90),{group}=settle([road(30000,0,20000,90)],2000,3000,[up])
 assert(!stacked(group,[up]));near(group[0].position[0],7200,'beside a vertical street')
}
// A street across is no obstacle and neither are its sidewalks. Ends close gaps
// and drop stubs, but only within reach.
{
 const cross=road(0,0,48000,90),lined=[cross,walk(5100,0,48000,90),walk(-5100,0,48000,90)],east=[road(40000,0,20000)]
 assert.deepEqual(settle(east,0,3000,lined).shift,[0,0])
 near(settle(east,14100,3000,[cross],{reach:800}).group[0].position[0],13600,'gap closed')
 near(settle(east,6900,3000,[cross],{reach:800}).group[0].position[0],6400,'level with the far kerb')
 near(settle(east,5700,3000,[cross],{reach:800}).group[0].position[0],6400,'stub dropped')
 assert.deepEqual(settle(east,4000,3000,[cross],{reach:800}).shift,[0,0])
 assert.deepEqual(settle(east,14100,40000,[cross],{reach:800}).shift,[0,0],'past the end of the other street')
}
// Lots and other levels are not in the way.
{
 const lot={...walk(0,0,12000,0,12000)};lot.options={...lot.options,site:true}
 const bridge={...road(0,0,48000),position:[0,0,5000]}
 assert.deepEqual(settle(bare,0,1000,[lot,bridge],{reach:800}).shift,[0,0])
}
// Beside a lot a street lies against its outer side, never against a hidden strip.
{
 const lot=[0,1,2,3].map(n=>({...walk(0,3600+n*3000+1500,30000),options:{lengthMm:30000,walkWidthMm:3000,site:true,pavingGroup:'a'}}))
 near(settle(bare,0,-500,lot,{reach:800}).group[0].position[1],0,'below the lot')
 near(settle(bare,0,19700,lot,{reach:800}).group[0].position[1],19200,'above the lot')
 assert.equal(settle(bare,0,-500,lot,{reach:800}).label,'대지 옆에 맞춤')
 assert.deepEqual(settle(bare,0,-900,lot,{reach:800}).shift,[0,0])
 assert.deepEqual(settle(bare,0,9700,lot,{reach:800}).shift,[0,0],'inside the lot nothing holds it')
}
// Moved over the last stretch of another street it leaves no stub there. Up to half a
// street it goes level with the end; a longer arm is meant.
for(const turn of [0,90])for(const way of [-1,1]){
 const main=road(0,0,40000,turn?0:90),over=[road(turn?-30000:0,turn?0:-30000,43200,turn)],v=turn?0:1
 const end=(d,options)=>{const at=way*(20000-d),p=turn?[at,0]:[0,at];return settle(over,...p,[main],{reach:800,...options}).group[0].position[v]}
 for(const d of [3800,4500,5600,6900])near(way*end(d),16400,'arm of '+(d-3600))
 near(way*end(7600),12400,'a real arm stays')
 near(way*end(4500,{reach:0}),15500,'without snapping the hand decides')
 // One that is only lengthened stays where it is.
 const still=road(turn?way*15500:0,turn?0:way*15500,43200,turn)
 assert.deepEqual(dock(still,[bounds(still)],[main],{reach:800,from:still.position}).shift,[0,0])
}
// Two side streets on opposite sides of one street stand in line or side by side,
// whichever is nearer to the hand, and never half in front of each other.
for(const turn of [0,90])for(const [mine,theirs] of [[7200,7200],[13200,7200],[6000,9600]])for(const touching of [false,true]){
 const v=turn?1:0,put=(a,b)=>turn?[b,a]:[a,b],apart=(mine+theirs)/2
 const through=road(0,0,80000,turn),far=road(...put(0,-14000),28000+(touching?0:3600),turn?0:90,theirs)
 far.position[1-v]=touching?-17600:-15800
 const side=[road(...put(-20000,12000),31200,turn?0:90,mine)],others=[through,far]
 for(let d=-20000;d<=20000;d+=700)for(const reach of [0,800]){
  if(touching&&!reach)continue
  const fit=settle(side,...put(d,12000),others,{reach}),end=fit.group[0].position[v]
  assert.equal(fit.shift[1-v],0,'it stays under the hand lengthwise')
  if(Math.abs(d)>apart+reach)assert.equal(end,d)
  else if(Math.abs(d)<apart&&Math.abs(Math.abs(d)-apart/2)>1){
   near(end,Math.abs(d)<apart/2?0:Math.sign(d)*apart,mine+' and '+theirs+' at '+d)
   assert.equal(fit.label,end?'맞은편 차도 옆에 맞춤':'맞은편 차도와 한 줄로 맞춤')
  }
 }
}
// With another side street on that side there is no room in line.
{
 const others=[road(0,0,80000),road(0,-12000,31200,90),road(3000,16000,24000,90)]
 assert.notEqual(Math.round(settle([road(-20000,12000,31200,90)],200,12000,others,{reach:800}).group[0].position[0]),0)
}
console.log('PASS moved streets: beside, walk to walk, between two, end to end, across, gaps, stubs, lots, opposite each other')
