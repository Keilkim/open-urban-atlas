// node tools/test_mapstroke.js
// Streets drawn by hand on a map, and ends pulled onto other streets.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','inks','striping','contacts','roadjoins','ground','slabs','junction','strokepath','maplayout','mapshapes','mapclearance',
 'mapjoins','mapmarkings','mapedits','mapzebra','mapfittings','mapstroke','haebangchon','mapdata'])require('../app/'+name)
const Stroke=AtlasMapStroke,{modify,frame}=AtlasMapEdits,{read}=AtlasMapShapes
const rad=d=>d*Math.PI/180
const turn=([x,y],d)=>{const c=Math.cos(rad(d)),s=Math.sin(rad(d));return [Math.round(c*x-s*y)+0,Math.round(s*x+c*y)+0]}
const road=(points,widthMm=6000,more)=>({kind:'road',widthMm,points,...more})
const house=(x,y,w,h,d=0)=>({kind:'building',floors:2,style:'house',points:[[-w,-h],[w,-h],[w,h],[-w,h]].map(([a,b])=>turn([x+a/2,y+b/2],d))})
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1]
const bearing=points=>Math.atan2(points.at(-1)[1]-points[0][1],points.at(-1)[0]-points[0][0])*180/Math.PI
// The smallest turn between two lines, whichever way they were drawn.
const between=(a,b)=>{const d=Math.abs(a-b)%180;return Math.min(d,180-d)}
const has=(road,p)=>road.points.some(q=>same(p,q))
// The same numbers in every run.
const random=seed=>()=>{
 seed=seed+0x6D2B79F5|0
 let t=Math.imul(seed^seed>>>15,1|seed)
 t=t+Math.imul(t^t>>>7,61|t)^t
 return ((t^t>>>14)>>>0)/4294967296
}
// The path of a hand: many points that tremble around the line it means.
function hand(corners,tremor=0,rand=random(1)){
 const out=[corners[0]]
 for(let i=1;i<corners.length;i++){
  const a=corners[i-1],b=corners[i],n=Math.max(4,Math.round(dist(a,b)/1500))
  for(let k=1;k<=n;k++)out.push(a.map((v,j)=>v+(b[j]-v)*k/n+(k<n?(rand()-.5)*2*tremor:0)))
 }
 return out
}
function draw(shapes,path,options={}){
 const state=Stroke.start(shapes,path[0],{width:6000,reach:3000,slack:3000,...options})
 for(const p of path.slice(1))Stroke.extend(state,p)
 return Stroke.fit(state)
}
const add=(shapes,fit)=>modify(shapes,null,{type:'add',...fit})
const paved=(points,h)=>points.slice(1).map((b,i)=>{
 const a=points[i],d=dist(a,b),x=(b[0]-a[0])/d*h,y=(b[1]-a[1])/d*h
 return [[a[0]-y,a[1]+x],[b[0]-y,b[1]+x],[b[0]+y,b[1]-x],[a[0]+y,a[1]-x]]
})
const covers=(shapes,rows)=>{
 const hit=AtlasMapClearance.prepare(shapes)
 return rows.some(({points,widthMm})=>paved(points,widthMm/2).some(ring=>hit(ring)))
}

// Between two parallel streets of any bearing, a stroke that is up to six
// degrees off comes out square, whether the hand was on their asphalt or beside
// it. Both ends lie on the centre lines, which gain one point each and stay as
// straight as they were.
for(let d=0;d<180;d+=11)for(const off of [-6,-2,0,4,6])for(const gap of [500,4000,5500]){
 const shapes=read([road([turn([-60000,0],d),turn([60000,0],d)]),road([turn([-60000,40000],d),turn([60000,40000],d)])])
 const lean=Math.tan(rad(off))*(20000-gap)
 const fit=draw(shapes,hand([turn([-lean,gap],d),turn([lean,40500-gap],d)],400,random(d+off+9)))
 assert.equal(fit.roads.length,1)
 const {points}=fit.roads[0],[a,b]=[points[0],points.at(-1)]
 assert.equal(points.length,2)
 assert.ok(between(bearing(points),d+90)<.1,d+'° '+off+'°: '+bearing(points))
 const next=add(shapes,fit)
 assert.ok(has(next[0],a)&&has(next[1],b),'both ends are junctions')
 for(const i of [0,1]){
  assert.equal(next[i].points.length,3)
  assert.ok(AtlasMapFittings.nearest(shapes[i],next[i].points[1]).distance<1)
 }
 assert.equal(AtlasMapJoins.plan(next).nodes.length,2)
 assert.deepEqual(read(JSON.parse(JSON.stringify(next))),next)
}
// A press without a drag lays a short street under the hand: a branch of a street
// close by, or one that runs like the nearest street.
for(let d=0;d<180;d+=17){
 const shapes=read([road([turn([-60000,0],d),turn([60000,0],d)],7200),house(20000,14000,12000,9000,d),house(0,60000,8000,8000,d),house(12000,60000,8000,8000,d)])
 const press=(...path)=>{
  const state=Stroke.start(shapes,turn(path[0],d),{width:6000,auto:true,reach:3000,slack:1500})
  for(const p of path.slice(1))Stroke.extend(state,turn(p,d))
  return Stroke.press(state)
 }
 const under=(fit,p)=>fit.roads.some(r=>AtlasMapFittings.nearest(r,turn(p,d)).distance<=r.widthMm/2)
 const branch=press([-20000,9000]),[a,b]=branch.roads[0].points
 assert.equal(branch.roads.length,1)
 assert.ok(under(branch,[-20000,9000])&&between(bearing([a,b]),d+90)<.1&&Math.abs(dist(a,b)-15000)<3,d+' '+dist(a,b))
 const next=add(shapes,branch)
 assert.ok(has(next[0],a),'joined')
 const free=press([-30000,40000])
 assert.ok(between(bearing(free.roads[0].points),d)<.1&&Math.abs(dist(...free.roads[0].points)-12000)<3&&!free.marks.length)
 assert.ok(dist(turn([-30000,40000],d),free.roads[0].points[0].map((v,i)=>(v+free.roads[0].points[1][i])/2))<3)
 // Between two houses it gets as narrow as the gap.
 const alley=press([6000,60000])
 assert.ok(under(alley,[6000,60000])&&alley.narrowed&&alley.roads[0].widthMm<=4000&&!covers(shapes,alley.roads),d+' '+JSON.stringify(alley.roads))
 // Behind a house there is no way to the street.
 const behind=press([20000,24000])
 assert.ok(under(behind,[20000,24000])&&!covers(shapes,behind.roads)&&between(bearing(behind.roads[0].points),d)<.1)
 assert.equal(press([20000,14000]).issue,true)
 assert.equal(press([10000,2000]).existing,true)
 // Pulled out of a street by a hair it is the same branch.
 assert.ok(under(press([-20000,1000],[-20000,4500]),[-20000,4500]))
}
{
 const fit=Stroke.press(Stroke.start([],[1000,2000],{width:6000}))
 assert.deepEqual(fit.roads[0].points,[[-5000,2000],[7000,2000]])
}
// Twenty degrees are meant. The street keeps the bearing of the hand.
{
 const shapes=read([road([[-60000,0],[60000,0]])])
 const {roads:[{points}]}=draw(shapes,hand([[0,200],turn([0,45000],20)],500))
 assert.ok(between(bearing(points),110)<1.5,String(bearing(points)))
 // With snapping off it starts where the hand did and stays as drawn.
 const [free]=draw(shapes,[[200,20000],turn([0,60000],3)],{snap:false}).roads
 assert.deepEqual(free.points,[[200,20000],turn([0,60000],3)])
}
// On open ground a trembling line is one straight street and a corner is one
// corner. Drawn from the other end it is the same kind of street.
{
 const line=draw([],hand([[0,0],[40000,17000]],800))
 assert.equal(line.roads[0].points.length,2)
 assert.deepEqual([line.joints,line.grown,line.marks],[[],[],[]])
 const corner=draw([],hand([[0,0],[30000,1000],[31500,28000]],600))
 assert.equal(corner.roads[0].points.length,3)
 const [a,b,c]=corner.roads[0].points
 assert.ok(Math.abs(between(bearing([a,b]),bearing([b,c]))-90)<.1)
 const shapes=read([road([turn([-60000,0],33),turn([60000,0],33)]),road([turn([-60000,40000],33),turn([60000,40000],33)])])
 const path=[turn([-9000,300],33),turn([-7000,39000],33)]
 const there=draw(shapes,path).roads[0].points,back=draw(shapes,path.slice().reverse()).roads[0].points.reverse()
 assert.ok(between(bearing(there),bearing(back))<.1)
 // The hand is on the new asphalt at both ends.
 for(const points of [there,back])for(const i of [0,1])assert.ok(dist(points[i],path[i])<3000)
}
// Every street on the way gets a junction, at true crossings only.
{
 const shapes=read([0,1,2,3].map(i=>road([turn([-50000,i*25000],17),turn([50000,i*25000+i*1500],17)],5000+i*700)))
 const fit=draw(shapes,hand([turn([3000,-15000],17),turn([1000,90000],17)],500)),next=add(shapes,fit)
 assert.equal(fit.roads.length,1)
 assert.equal(fit.marks.length,4)
 for(const i of [0,1,2,3]){
  const shared=next[i].points.filter(p=>has(next[4],p))
  assert.equal(shared.length,1)
  assert.ok(AtlasMapFittings.nearest(shapes[i],shared[0]).distance<1)
 }
 assert.ok(AtlasMapJoins.plan(next).nodes.every(n=>n.kind==='cross'))
 // A vertex next to the crossing is used instead of a second one.
 const near=read([road([[-50000,0],[300,0],[50000,0]])])
 const joined=add(near,draw(near,[[100,-20000],[100,20000]]))
 assert.equal(joined[0].points.length,3)
 assert.ok(has(joined[1],[300,0]))
}
// Crossings and gaps of a walk stay where they are while a street gains points
// or grows to meet the new one.
{
 const walks={left:{walkWidthMm:3000,walkHeightMm:150,gaps:[[.5,.75]]}}
 const shapes=read([road([[-40000,0],[0,0]],6000,{walks,crossings:[{at:.5,widthMm:3000}]})])
 // The new street moves onto an open end beside it. Drawn freely it stays, and
 // the end comes to it.
 const tidy=draw(shapes,[[2500,-30000],[2500,30000]])
 assert.ok(has(tidy.roads[0],[0,0]))
 assert.deepEqual(tidy.grown,[])
 const fit=draw(shapes,[[2500,-30000],[2500,30000]],{snap:false})
 assert.equal(fit.grown.length,1)
 const next=add(shapes,fit),[old,fresh]=next
 assert.ok(has(fresh,old.points.at(-1)))
 const length=frame(old).lengthMm
 assert.ok(length>42000&&length<43000)
 assert.ok(Math.abs(old.crossings[0].at*length-20000)<2)
 assert.ok(Math.abs(old.walks.left.gaps[0][0]*length-20000)<2&&Math.abs(old.walks.left.gaps[0][1]*length-30000)<2)
}
// A tap draws nothing.
{
 const shapes=read([road([turn([-40000,0],25),turn([40000,0],25)])])
 assert.equal(draw(shapes,[[0,20000],[60,20050]]).short,true)
}
// One stroke paves no ground twice. A loop closes into one ring however often the
// hand goes round, and a street may lead out of it. The arms of a narrow U and of a
// zigzag keep clear of each other, and a way out and back again adds nothing.
{
 // Square metres where two legs that are no neighbours run over each other.
 const twice=roads=>{
  const legs=roads.flatMap(r=>r.points.slice(1).map((b,i)=>({r,i,a:r.points[i],b})))
  let area=0
  for(const p of legs)for(const q of legs)if(p.r!==q.r||q.i>p.i+1){
   const length=dist(p.a,p.b),n=Math.ceil(length/500),[u,v]=[0,1].map(k=>(p.b[k]-p.a[k])/length)
   for(let k=0;k<n;k++){
    const near=AtlasMapFittings.nearest({points:[q.a,q.b]},[0,1].map(j=>p.a[j]+(p.b[j]-p.a[j])*(k+.5)/n))
    if(near.at>0&&near.at<1&&Math.abs(u*near.v-v*near.u)<.17)area+=Math.max(0,(p.r.widthMm+q.r.widthMm)/2-near.distance)*length/n/1e6
   }
  }
  return area
 }
 const span=points=>points.slice(1).reduce((sum,p,i)=>sum+dist(p,points[i]),0)
 // Out and back in an alley: houses leave no room for two arms, so it is one street.
 for(const d of [0,20,71])for(const gap of [5000,7000,9000])for(const back of [-4000,4000]){
  const alley=read([-1,1].map(side=>house(0,side*(gap/2+5000),110000,10000,d)))
  const path=hand([[-15000,0],[15000,500],[-11000,back]].map(p=>turn(p,d)),500,random(gap+back))
  const {roads}=draw(alley,path,{width:4000,auto:true,reach:5000,slack:2500})
  assert.ok(roads.length===1&&twice(roads)<1&&span(roads[0].points)>25000,[d,gap,back,twice(roads)]+' '+JSON.stringify(roads))
 }
 for(const d of [0,20,71])for(const seed of [1,2]){
  const lay=(corners,shapes=[])=>{
   const fit=draw(shapes,hand(corners.map(p=>turn(p,d)),300,random(seed)),{slack:1500})
   assert.ok(twice(fit.roads)<1,d+' '+twice(fit.roads)+' '+JSON.stringify(fit.roads))
   assert.deepEqual(read(fit.roads),fit.roads)
   return fit
  }
  const ring=[[0,0],[50000,0],[50000,40000],[0,40000]]
  for(const rounds of [[ring[0]],ring.slice(0,3),[...ring,ring[0]]]){
   const {roads:[{points},...more]}=lay([...ring,...rounds])
   assert.equal(more.length,0)
   assert.ok(points.length===5&&same(points[0],points[4])&&Math.abs(span(points)-180000)<3000,rounds.length+' '+points)
  }
  // Out along the side it came by, and off on its own from the next corner.
  const {roads}=lay([...ring.slice(1),ring[0],ring[1],[50000,80000]])
  assert.equal(roads.length,2)
  assert.equal(AtlasMapJoins.plan(roads).nodes.map(n=>n.kind).join(),'tee')
  assert.ok(Math.abs(span(roads[0].points)-180000)<3000&&Math.abs(span(roads[1].points)-40000)<2000)
  // The way leads past the place where it began, or right over it.
  for(const gap of [0,1500,5000])
   assert.equal(AtlasMapJoins.plan(lay([[0,gap],[0,40000],[-50000,40000],[-50000,0],[60000,0]]).roads).nodes.map(n=>n.kind).join(),'tee',gap+'')
  for(const gap of [3500,5000,6500]){
   const {roads:[{points}]}=lay([[0,0],[60000,0],[60000,gap],[0,gap]])
   assert.ok(points.length===4&&span(points)>120000,gap+' '+points)
  }
  const {roads:[zigzag]}=lay([[0,0],[60000,0],[0,10000],[60000,20000]])
  assert.ok(span(zigzag.points)>180000)
  assert.equal(lay([[0,0],[60000,0],[500,300]]).short,true)
  assert.ok(Math.abs(span(lay([[0,0],[60000,0],[30000,200]]).roads[0].points)-30000)<1500)
  // Both parts of it meet the same old street.
  const shapes=read([road([turn([-80000,20000],d),turn([120000,20000],d)])])
  const fit=lay([...ring.slice(1),ring[0],ring[1],[90000,0],[90000,60000]],shapes),next=add(shapes,fit)
  assert.equal(next[0].points.length,5)
  const x=next[0].points.map(p=>Math.round(turn(p,-d)[0]/1000))
  assert.ok(x.every((v,i)=>!i||v>x[i-1])&&Math.abs(x[1])<2&&Math.abs(x[2]-50)<2&&Math.abs(x[3]-90)<2,x.join())
  assert.equal(AtlasMapJoins.plan(next).nodes.map(n=>n.kind).sort().join(),'cross,cross,cross,tee')
 }
}
// Two streets never share a strip of ground. Along one that is there the new one
// lies right against its kerb or its sidewalk, round its bends too, and drawn on
// past its open end it goes on in line.
{
 const walk={walkWidthMm:3000,walkHeightMm:150},line=[[-40000,0],[0,0],[24000,7000],[50000,9000]]
 const shapes=read([road(line.map(p=>turn(p,25)),6000,{walks:{right:walk}})]),[old]=shapes
 const gap=p=>AtlasMapFittings.nearest(old,p).distance
 for(const [side,flush] of [[-1,6000],[1,9000]])for(const off of [900,2500,4300,6000,7400]){
  const path=line.map(([x,y])=>turn([x*.8,y*.8+side*off],25)),fit=draw(shapes,hand(path,400))
  assert.ok(fit.beside&&!fit.stopped,side*off+' '+JSON.stringify(fit))
  const [{points}]=fit.roads
  assert.equal(points.length,4)
  assert.ok(points.every(p=>Math.abs(gap(p)-flush)<3||gap(p)>flush),points.map(gap).join())
  assert.ok(Math.abs(gap(points[0])-flush)<3&&Math.abs(gap(points[3])-flush)<3)
 }
 // Without snapping it goes where the hand goes.
 assert.ok(!draw(shapes,[turn([-30000,-5000],25),turn([-6000,-5000],25)],{snap:false}).beside)
 for(const off of [0,2500,4200]){
  const fit=draw(shapes,[turn([-20000,off],25),turn([-70000,off],25)]),[{points}]=fit.roads
  assert.deepEqual([fit.roads.length,points[0]],[1,old.points[0]])
  assert.ok(between(bearing(points),205)<.1,'in line '+off)
  assert.ok(Math.abs(dist(...points)-30000)<20)
 }
 // Beside the last part of it, on the sidewalk or next to the kerb, it lies
 // against the street there and goes on past its end.
 for(const [off,flush] of [[-4800,-6000],[-7000,-6000],[5000,9000],[7500,9000]]){
  const fit=draw(shapes,[turn([-20000,off],25),turn([-70000,off],25)]),[{points}]=fit.roads
  assert.equal(points.length,2)
  assert.ok(points.every((p,i)=>dist(p,turn([i?-70000:-20000,flush],25))<20),'past the end '+off+' '+points)
 }
 // Between two streets there is no room for a third. A gap in one is closed.
 const pair=read([road([[-40000,0],[40000,0]]),road([[-40000,11000],[-6000,11000]]),road([[6000,11000],[40000,11000]])])
 assert.equal(draw(pair,[[-30000,5400],[30000,5600]]).existing,true)
 const filled=draw(pair,[[-30000,11500],[30000,10800]])
 assert.deepEqual(filled.roads.map(r=>r.points),[[[-6000,11000],[6000,11000]]])
}
// Cutting the corner of a street over its own asphalt adds none. With ground left
// in between it is a street.
{
 const shapes=read([road([turn([0,0],14),turn([30000,0],14),turn([30000,30000],14)],4000)])
 for(const [cut,made] of [[5000,0],[6500,0],[9000,1],[16000,1]]){
  const fit=draw(shapes,hand([[30000-cut,0],[30000,cut]].map(p=>turn(p,14)),200),{width:4000,slack:1500})
  assert.equal(fit.roads.length,made,cut+' '+JSON.stringify(fit))
  assert.equal(!!fit.existing,!made)
 }
}
// A street that leaves another one at a slight angle either runs beside it or
// branches off where the hand left the asphalt.
{
 const shapes=read([road([turn([-100000,0],17),turn([100000,0],17)])])
 for(const deg of [0,2,4,6,7,8,9,10,12,16]){
  const end=[80000*Math.cos(rad(deg)),80000*Math.sin(rad(deg))]
  const fit=draw(shapes,hand([turn([0,300],17),turn(end,17)],300),{slack:1500}),[{points}]=fit.roads
  assert.equal(fit.roads.length,1)
  const [a,b]=[points[0],points.at(-1)].map(p=>turn(p,-17))
  if(deg<8)assert.ok(fit.beside&&Math.abs(a[1]-6000)<5&&Math.abs(b[1]-6000)<5,deg+' '+a+' '+b)
  else{
   assert.ok(Math.abs(a[1])<5&&a[0]<22000&&dist(b,end)<700,deg+' '+a+' '+b)
   assert.ok(has(add(shapes,fit)[0],points[0]))
  }
 }
}
// A hand that leaves a street over its open end leads it on from there, wherever
// it began, and drawn towards that end just the same. Over the kerb it is a branch.
{
 const shapes=read([road([turn([-60000,0],31),turn([0,0],31)])]),[old]=shapes
 for(const back of [1,3,5,8,10,14])for(const deg of [-30,-14,-6,0,4,12,25])for(const off of [-1500,0,1800]){
  const over=Math.abs(off+Math.tan(rad(deg))*back*1000)
  if(Math.abs(over-3000)<700)continue
  const path=hand([[-back*1000,off],[-back*1000+40000*Math.cos(rad(deg)),off+40000*Math.sin(rad(deg))]].map(p=>turn(p,31)),200)
  for(const way of [path,path.slice().reverse()]){
   const fit=draw(shapes,way,{slack:1500}),note=[back,deg,off,way===path]+' '+JSON.stringify(fit.roads)
   assert.equal(fit.roads.length,1,note)
   const end=has(fit.roads[0],old.points[1])
   if(over<3000)assert.ok(end,note)
   else if(back>5)assert.ok(!end&&has(add(shapes,fit)[0],fit.marks[0]),note)
  }
 }
}
// Houses are never covered. A house at the edge of the stroke makes the street
// step aside, a wall across it makes it stop there.
{
 const shapes=read([road([turn([-60000,0],22),turn([60000,0],22)]),house(4200,20000,4000,9000,22)])
 const aside=draw(shapes,[turn([0,500],22),turn([0,45000],22)])
 assert.ok(aside.roads.length&&!aside.stopped)
 assert.ok(!covers(shapes,aside.roads))
 assert.ok(between(bearing(aside.roads[0].points),112)<.1)
 const wall=read([shapes[0],house(0,30000,60000,8000,22)])
 const stop=draw(wall,[turn([0,500],22),turn([0,60000],22)])
 assert.equal(stop.stopped,true)
 assert.ok(!covers(wall,stop.roads))
 // It goes right up to the wall: 26 m less the round end of 3 m.
 assert.ok(Math.abs(frame(stop.roads[0]).lengthMm-23000)<200)
 // From inside a house there is nothing to draw.
 assert.equal(draw(wall,[turn([0,30000],22),turn([1000,31000],22)]).roads.length,0)
}

// Pull the end of a street onto another one, back again and past a house.
{
 const shapes=read([road([turn([-50000,0],40),turn([50000,0],40)]),road([turn([5000,40000],40),turn([5000,12000],40)])])
 const held=Stroke.grab(shapes,1,1,{alone:true})
 const pull=Stroke.pull(held,turn([5600,1500],40),{reach:3000,slack:1500})
 const next=modify(shapes,1,{type:'end',...pull})
 assert.equal(next[0].points.length,3)
 assert.ok(has(next[0],next[1].points.at(-1)),'the end is a junction')
 assert.ok(between(bearing(next[1].points),130)<.1,'the street keeps its bearing')
 assert.equal(AtlasMapJoins.plan(next).nodes[0].kind,'tee')
 // Shorter again: the other street keeps its point, the junction is gone.
 const loose=Stroke.pull(Stroke.grab(next,1,next[1].points.length-1,{alone:true}),turn([5000,20000],40),{reach:3000,slack:1500,step:100})
 const back=modify(next,1,{type:'end',...loose})
 assert.ok(!has(back[0],back[1].points.at(-1)))
 assert.equal(AtlasMapJoins.plan(back).nodes.length,0)
 // Without snapping it goes just where the hand is.
 const free=Stroke.pull(held,turn([5000,4000],40),{join:false})
 assert.equal(free.joints.length,0)
 const blocked=read([...shapes,house(5000,5000,9000,3000,40)])
 const short=Stroke.pull(Stroke.grab(blocked,1,1,{alone:true}),turn([5000,0],40),{reach:3000,slack:1500})
 const stopped=short?modify(blocked,1,{type:'end',...short}):blocked
 assert.ok(!covers(blocked,[stopped[1]]))
}
// An end is never pulled along a street that is there already. If that one begins on
// the way it ends there, beside a longer one it finds its place next to it.
for(const d of [0,33,150]){
 const at=(...rows)=>read(rows.map(points=>road(points.map(p=>turn(p.map(v=>v*1000),d)),4000)))
 const pull=(shapes,hand)=>{
  const {points}=shapes[0],end=Stroke.pull(Stroke.grab(shapes,0,points.length-1,{alone:true}),turn(hand.map(v=>v*1000),d),{reach:3000,slack:1500,step:100})
  if(!end||end.existing)return end&&'existing'
  const next=modify(shapes,0,{type:'end',...end}),kinds=AtlasMapJoins.plan(next).nodes.map(n=>n.kind).join(' ')
  return next[0].points.map(p=>turn(p,-d).map(v=>Math.round(v/100)/10+0).join()).join(' ')+(kinds?' '+kinds:'')
 }
 const fork=at([[-40,0],[0,0]],[[0,0],[15,1],[40,0]],[[0,0],[0,-30]])
 assert.equal(pull(fork,[12,.5]),'existing')
 assert.equal(pull(fork,[60,0]),'existing')
 assert.equal(pull(fork,[25,14]),'-40,0 25,14 bend','away from it')
 const swing=at([[0,0],[0,12]],[[0,0],[10,0]],[[0,0],[-9,-30]])
 assert.equal(pull(swing,[7,.4]),'existing')
 assert.equal(pull(swing,[24,.4]),'existing','over its open end')
 assert.equal(pull(swing,[24,15]),'0,0 24,15 tee')
 assert.equal(pull(at([[-40,0],[0,0]],[[10,1],[60,1]]),[30,0]),'-40,0 10,1','up to where the next one begins')
 assert.equal(pull(at([[-40,0],[0,0]],[[5,3],[60,3]]),[30,0]),'-40,0 30.2,-1','beside it')
 assert.equal(pull(at([[-40,0],[0,0]],[[30,-20],[30,20]]),[29,.5]),'-40,0 30,0 tee')
}
// A corner in the hand takes every street of its junction along, and joins the
// street that it is put on.
{
 const shapes=read([road([[-50000,0],[50000,0]]),road([[-20000,30000],[0,20000],[20000,30000]]),road([[0,20000],[0,45000]])])
 const op=Stroke.shift(Stroke.grab(shapes,1,1),[700,900],{reach:3000})
 const next=modify(shapes,1,{type:'vertex',vertex:1,dx:op.point[0],dy:op.point[1]-20000,joints:op.joints})
 assert.ok(has(next[0],op.point)&&has(next[1],op.point)&&has(next[2],op.point))
 assert.equal(op.point[1],0)
}

// A whole street that is moved or copied never comes to lie on one that runs the
// same way. It settles beside it with its sidewalks. It gets a junction with those
// it crosses, its ends are led to streets close by, and its neighbours stay with it.
for(const d of [0,31,148]){
 const walks=w=>({walks:{left:{walkWidthMm:w,walkHeightMm:150},right:{walkWidthMm:2000,walkHeightMm:150}}})
 const at=points=>points.map(p=>turn(p,d)),flat=points=>points.map(([x,y])=>{const p=turn([x,y],-d);return p.map(v=>v/1000)})
 const shapes=read([road(at([[-60000,0],[60000,0]]),7200,walks(3000)),road(at([[-10000,40000],[20000,40000]]),6000,{...walks(1800),crossings:[{at:.5,widthMm:3000}]}),
  road(at([[-60000,-40000],[-20000,-40000],[20000,-52000],[60000,-52000]]),6000)])
 const lay=(index,[x,y],options)=>{
  const op=Stroke.dock(shapes,index,turn([x,y],d),{reach:3000,near:800,...options}),next=modify(shapes,index,op)
  assert.deepEqual(read(JSON.parse(JSON.stringify(next))),next)
  return {op,next,street:next[options?.copy?shapes.length:index],by:turn([op.dx,op.dy],-d)}
 }
 // Half of 7.2 and 6 m with the walks between them: 10.4 m on one side, 11.6 m on
 // the other.
 for(const copy of [true,false])for(let y=-60000;y<=-20000;y+=900)for(const x of [-30000,0,4000]){
  const {by,op,street}=lay(1,[x,y],{copy}),hand=40000+y,now=40000+by[1],what=(copy?'copy ':'move ')+x+' '+y+' lies at '+now
  assert.equal(street.widthMm,6000)
  assert.ok(now>=10400-3||now<=-11600+3,what)
  assert.ok(Math.abs(now-hand)<11100&&Math.abs(by[0]-x)<3,what)
  const free=hand>11201||hand<-12401
  assert.equal(op.beside,!free,what)
  if(free)assert.ok(Math.abs(now-hand)<2,what)
 }
 // A copy put down at once lies right beside its street, also beside a winding one.
 assert.deepEqual(lay(1,[0,0],{copy:true}).by.map(v=>Math.round(Math.abs(v)/10)),[0,980])
 const {by:[u,v],next:both}=lay(2,[300,200],{copy:true})
 assert.ok(Math.hypot(u,v)<9000&&both.length===4)
 const gap=(a,b)=>Math.min(...a.points.slice(1).flatMap((q,i)=>Array.from({length:40},(_,k)=>AtlasMapFittings.nearest(b,q.map((v,j)=>a.points[i][j]+(v-a.points[i][j])*k/39)).distance)))
 assert.ok(gap(both[2],both[3])>5900,'only '+gap(both[2],both[3])+' mm between two winding streets')
 // Put across the others it crosses the first one and ends in the middle of the
 // second. What stands along it stays in its place.
 const across=read([...shapes,road(at([[70000,-38500],[70000,41800]]),5000,{walks:{left:{walkWidthMm:1800,walkHeightMm:150,gaps:[[.4,.6]]}},crossings:[{at:.25,widthMm:3000}]})])
 for(const copy of [true,false]){
  const op=Stroke.dock(across,3,turn([-60000,0],d),{copy,reach:3000,near:800}),next=modify(across,3,op),street=next[copy?4:3]
  assert.deepEqual(AtlasMapJoins.plan(next).nodes.map(n=>n.kind).sort(),['cross','tee'])
  const line=flat(street.points)
  assert.ok(line.every(([x])=>Math.abs(x-10)<.01)&&[-38.5,0,40].every((y,i)=>Math.abs(line[i][1]-y)<.01),line.join(' '))
  assert.ok(has(next[0],street.points[1])&&has(next[1],street.points.at(-1)))
  const spot=flat([AtlasMapZebra.station(street,street.crossings[0].at)])[0]
  assert.ok(Math.abs(spot[1]+38.5-80.3*.25)<.01,spot+'')
  const [[from,to]]=street.walks.left.gaps,length=frame(street).lengthMm
  assert.ok(Math.abs((to-from)*length-80300*.2)<20)
 }
 // An end put close to the end of another street goes on from there.
 const {op:tail,next}=lay(1,[71500,-38800],{copy:true})
 assert.ok(!tail.beside&&same(next[3].points[0],shapes[0].points[1])&&next[0]===shapes[0])
 // Two streets that already lay on each other may stay so, but are not joined by
 // a crossing that had no junction before.
 const bridge=read([road(at([[-60000,0],[60000,0]])),road(at([[0,-50000],[0,50000]])),road(at([[-60000,2000],[-20000,2000]]))])
 assert.deepEqual(Stroke.dock(bridge,1,turn([10000,0],d),{reach:3000,near:800}).marks,undefined)
 assert.equal(Stroke.dock(bridge,2,turn([3000,0],d),{reach:0,near:800}).beside,false)
 // Neighbours that share a point come along.
 const net=read([road(at([[-40000,0],[0,0],[40000,0]])),road(at([[0,0],[0,40000]])),road(at([[-40000,30000],[-15000,30000]]))])
 const moved=modify(net,1,Stroke.dock(net,1,turn([-25000,0],d),{reach:3000,near:800}))
 assert.deepEqual(moved.map(r=>flat(r.points).map(p=>p.map(v=>Math.round(v*100)/100+0))),
  [[[-40,0],[-25,0],[40,0]],[[-25,0],[-25,30],[-25,40]],[[-40,30],[-25,30],[-15,30]]])
 assert.deepEqual(AtlasMapJoins.plan(moved).nodes.map(n=>n.kind).sort(),['cross','tee'])
}
// Moving, turning or lengthening a whole street bends none of the others. Those that
// it crosses keep their line, one that ended on it comes along its own line, a corner
// stays closed, and nothing is left where it was. In metres, `=` is untouched.
for(const d of [0,14,37.3,148,211]){
 const net=rows=>read(rows.map(points=>road(points.map(p=>turn(p.map(v=>v*1000),d)))))
 const flat=({points})=>points.map(([x,y])=>{
  const c=Math.cos(rad(d)),s=Math.sin(rad(d))
  return [x*c+y*s,y*c-x*s].map(v=>Math.round(v/500)/2+0).join()
 }).join(' ')
 const lay=(shapes,i,[x,y],how={})=>{
  const {degrees,length}=how,op=Stroke.dock(shapes,i,turn([x*1000,y*1000],d),{reach:4800,near:3800,...how,turn:rad(degrees||0),length:(length||0)*1000})
  const next=modify(shapes,i,{...op,...degrees&&{degrees},...length&&{type:'resize'}})
  assert.deepEqual(read(JSON.parse(JSON.stringify(next))),next)
  return next
 }
 const kinds=shapes=>AtlasMapJoins.plan(shapes).nodes.map(n=>n.kind).sort().join(' ')
 const check=(shapes,i,by,how,want,joins)=>{
  const next=lay(shapes,i,by,how),what=[d,i,by,JSON.stringify(how)].join(' ')
  assert.deepEqual(next.map((s,j)=>s===shapes[j]?'=':flat(s)),want,what)
  assert.equal(kinds(next),joins,what)
  return next
 }
 // Across two others, one of which has a branch of its own.
 const cross=net([[[-55,-15],[-5,-15],[55,-15]],[[-55,20],[-5,20],[55,20]],[[-30,20],[-30,45]],[[-5,-40],[-5,-15],[-5,20],[-5,42]]])
 const aside=check(cross,3,[6,0],{},['-55,-15 1,-15 55,-15','-55,20 1,20 55,20','=','1,-40 1,-15 1,20 1,42'],'cross cross')
 check(cross,3,[0,9],{},['=','=','=','-5,-31 -5,-15 -5,20 -5,51'],'cross cross')
 check(cross,3,[0,0],{degrees:90},['-55,-15 55,-15','-55,20 55,20','=','36,1 -46,1'],'')
 check(cross,3,[0,0],{length:100},['=','=','=','-5,-49 -5,-15 -5,20 -5,51'],'cross cross')
 check(cross,3,[0,0],{length:30},['-55,-15 55,-15','-55,20 55,20','=','-5,-14 -5,16'],'')
 assert.deepEqual(lay(aside,3,[-6,0]).map(flat),cross.map(flat),'back again')
 // However often it moves, no point stays behind.
 let often=cross
 for(let k=0;k<12;k++)often=lay(often,3,[k%2?-3:3.5,k%3?2:-4])
 assert.deepEqual(often.map(s=>s.points.length),[3,3,2,4])
 // With Alt it goes just where the hand is, and the others stay as they are.
 const alone=lay(cross,3,[6,0],{join:false})
 assert.deepEqual([flat(alone[3]),kinds(alone)],['1,-40 1,42',''])
 assert.ok(alone.slice(0,3).every((s,j)=>s===cross[j]))
 // A main street with a branch on either side and a corner at one end.
 const main=net([[[-50,0],[-20,0],[10,0],[50,0]],[[-20,0],[-20,30],[-10,40]],[[10,0],[25,-30]],[[-50,0],[-70,20]]])
 check(main,0,[0,5],{},['-55,5 -20,5 7.5,5 50,5','-20,5 -20,30 -10,40','7.5,5 25,-30','-55,5 -70,20'],'bend tee tee')
 check(main,0,[0,-5],{},['-45,-5 -20,-5 12.5,-5 50,-5','-20,-5 -20,30 -10,40','12.5,-5 25,-30','-45,-5 -70,20'],'bend tee tee')
 check(main,0,[0,0],{length:120},['-50,0 -20,0 10,0 70,0','=','=','='],'bend tee tee')
 // Too far away they stay.
 check(main,0,[0,60],{},['-50,60 50,60','=','=','='],'')
 // Between two streets it slides along both, also when the hand is a little off. Past
 // the next one it does not go on.
 const rung=net([[[-55,0],[0,0]],[[0,0],[55,0]],[[-55,40],[0,40],[55,40]],[[0,0],[0,20],[0,40]],[[0,20],[30,20]],[[0,40],[0,80]]])
 for(const y of [0,4,-4])check(rung,3,[10,y],{},['=','0,0 10,0 55,0','-55,40 0,40 10,40 55,40',y?'10,0 10,20 10,40':'10,0 10,20 10,40','10,20 30,20','='],'tee tee tee tee')
 check(rung,3,[1,2],{},['=','=','=','=','=','='],'cross tee tee')
 check(rung,3,[0,8],{},['=','=','=','0,8 0,20 0,40','=','='],'cross tee')
 // It gets longer where there is room, and not at all between two that go on from it.
 check(rung,3,[0,0],{length:50},['=','=','=','0,-10 0,0 0,20 0,40','=','='],'cross cross tee')
 check(rung,3,[0,0],{length:30},['=','=','=','0,5 0,20 0,35','=','='],'tee tee')
 const grid=net([[[-55,0],[0,0],[55,0]],[[-55,40],[0,40],[55,40]],[[0,0],[0,40]],[[0,-40],[0,0]],[[0,40],[0,80]]])
 assert.ok(Stroke.dock(grid,2,[0,0],{length:50000,reach:4800}).existing)
 check(grid,2,[0,0],{length:30},['=','=','0,5 0,35','=','='],'tee tee')
 // The middle piece of a longer street takes the others along, but only as far as
 // they need not turn much.
 const long=net([[[-90,0],[-30,0]],[[-30,0],[30,0]],[[30,0],[60,0],[90,5]]])
 check(long,1,[0,6],{},['-90,0 -30,6','-30,6 30,6','30,6 60,0 90,5'],'')
 check(long,1,[10,0],{},['-90,0 -20,0','-20,0 40,0','40,0 60,0 90,5'],'')
 check(long,1,[0,50],{},['=','-30,50 30,50','='],'')
 // To stay joined it gets a little longer or shorter, never much. It lets go instead.
 const side=(...end)=>net([[[-60,0],[0,0],[60,0]],[[0,0],end]])
 check(side(0,40),1,[25,-6],{},['-60,0 25,0 60,0','25,0 25,34'],'tee')
 check(side(0,40),1,[25,-30],{},['-60,0 25,0 60,0','25,-30 25,0 25,10'],'cross')
 check(side(0,40),1,[0,20],{},['-60,0 60,0','0,20 0,60'],'')
 check(side(6,8),1,[20,12],{},['-60,0 60,0','20,12 26,20'],'')
 // Pushed onto the next one, which cannot make way because of a house at its branch,
 // it ends where they meet.
 const fork=read([...net([[[-8,-24],[0,-14],[0,0]],[[0,0],[0,40]],[[0,0],[-30,4]]]),house(-15000,6000,6000,3000,d)])
 check(fork,0,[0,10],{},['-8,-14 0,-4 0,0','=','=','='],'tee')
 check(read(fork.slice(0,3)),0,[0,10],{},['-8,-14 0,-4 0,10','0,10 0,40','0,10 -30,4'],'tee')
 // The side of a block keeps its corners.
 const block=net([[[-27,-22],[27,-22]],[[27,-22],[27,22]],[[27,22],[-27,22]],[[-27,22],[-27,-22]]])
 check(block,0,[0,-5],{},['-27,-27 27,-27','27,-27 27,22','=','-27,22 -27,-27'],'bend bend bend bend')
 check(block,0,[1,10],{},['-27,-12 27,-12','27,-12 27,22','=','-27,22 -27,-12'],'bend bend bend bend')
 // A branch is not led through a house, and what stands along it keeps its place.
 const walk={walkWidthMm:2000,walkHeightMm:150,gaps:[[.5,.75]]}
 const [first,branch]=net([[[-40,0],[0,0],[40,0]],[[0,0],[0,40]]]),lined=read([first,{...branch,crossings:[{at:.5,widthMm:3000}],walks:{left:walk}}])
 for(const y of [-10,10]){
  const [,b]=lay(lined,0,[0,y]),metres=t=>Math.round((40-y)*t*10)/10
  assert.equal(flat(b),'0,'+y+' 0,40')
  assert.deepEqual([b.crossings[0].at,...b.walks.left.gaps[0]].map(metres),[20,20,30].map(v=>v-y))
 }
 const blocked=read([...lined,house(-2000,-9000,4000,3000,d)])
 assert.equal(lay(blocked,0,[0,-14])[1],blocked[1])
}
// On a real district strokes of every kind keep to the same rules: nothing
// new is covered, and no crossing is left without a junction.
{
 const {shapes}=AtlasMapShapes.convert(AtlasMapData.sample(),{x:160,y:100,w:145,h:130}),box=AtlasMapLayout.envelope(shapes.flatMap(s=>s.points))
 const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
 const rand=random(5),px=240,streets=shapes.filter(s=>s.kind==='road')
 let made=0,from=0,joined=0
 // Square metres of houses below new asphalt, that no street covered before.
 // An end is round only where it is open.
 const on=(p,roads,marks=[])=>roads.some(r=>{
  const {distance,at}=AtlasMapFittings.nearest(r,p),end=at===0?r.points[0]:at===1?r.points.at(-1):null
  return distance<=r.widthMm/2&&!(end&&marks.some(q=>same(q,end)))
 })
 const taken=({roads,marks})=>{
  let area=0
  for(const {kind,points} of roads.length?shapes:[])if(kind==='building'){
   const {x,y,w,h}=AtlasMapLayout.envelope(points)
   if(!roads.some(r=>AtlasMapFittings.nearest(r,[x,y]).distance<r.widthMm/2+w+h))continue
   for(let a=x-w/2+100;a<x+w/2;a+=200)for(let b=y-h/2+100;b<y+h/2;b+=200)
    if(on([a,b],roads,marks)&&AtlasMapShapes.contains(points,[a,b])&&!on([a,b],streets))area+=.04
  }
  return area
 }
 for(let n=0;n<80;n++){
  // Every other stroke starts on a street, a little off its centre line.
  const street=n%2?streets[Math.floor(rand()*streets.length)]:null,spot=street&&AtlasMapFittings.station(street,.1+rand()*.8)
  const a=street?spot.map(v=>v+(rand()-.5)*1000):[box.x+(rand()-.5)*box.w*.8,box.y+(rand()-.5)*box.h*.8]
  const t=rand()*2*Math.PI,length=(80+rand()*320)*px,b=[a[0]+length*Math.cos(t),a[1]+length*Math.sin(t)]
  const fit=draw(shapes,hand([a,b],2*px,rand),{width:4000,auto:true,reach:24*px,slack:12*px})
  if(!fit.roads.length)continue
  made++
  if(street&&!fit.partial){
   from++
   if(fit.marks.some(p=>dist(p,a)<24*px))joined++
   // A house right at the street leaves only what lies behind it.
   else assert.ok(fit.stopped,'no junction at the start of stroke '+n)
  }
  const next=add(shapes,fit)
  for(let i=shapes.length;i<next.length;i++)for(const [j,other] of next.entries())if(other.kind==='road'&&j!==i)
   for(let k=1;k<next[i].points.length;k++)for(let m=1;m<other.points.length;m++){
    const [p,q,u,v]=[next[i].points[k-1],next[i].points[k],other.points[m-1],other.points[m]]
    if([p,q].some(w=>same(w,u)||same(w,v)))continue
    assert.ok(!(cross(p,q,u)*cross(p,q,v)<0&&cross(u,v,p)*cross(u,v,q)<0),'crossing without a junction in stroke '+n)
   }
  assert.ok(taken(fit)<.1,'stroke '+n+' takes '+taken(fit)+' m2 of houses')
 }
 assert.ok(made>=40&&from>=15,made+' drawn, '+from+' from a street')
 assert.ok(joined>=from*.8,joined+' of '+from+' joined')
 // Square metres of new asphalt along an old street, but for the mouth of a branch.
 const stacked=({roads,marks})=>{
  let area=0
  for(const {points,widthMm} of roads)for(let i=1;i<points.length;i++){
   const [a,b]=[points[i-1],points[i]],length=dist(a,b),n=Math.ceil(length/500)
   for(let k=0;k<n;k++){
    const p=a.map((v,j)=>v+(b[j]-v)*(k+.5)/n)
    area+=Math.max(0,...streets.map(s=>{
     const {distance,u,v}=AtlasMapFittings.nearest(s,p),half=(s.widthMm+widthMm)/2
     return Math.abs(u*(b[1]-a[1])-v*(b[0]-a[0]))/length<.18&&!marks.some(m=>dist(m,p)<4*half)?half-distance:0
    }))*length/n/1e6
   }
  }
  return area
 }
 const follow=(street,off,from,to)=>Array.from({length:25},(_,k)=>{
  const [x,y]=AtlasMapFittings.station(street,from+(to-from)*k/24),{u,v}=AtlasMapFittings.nearest(street,[x,y])
  return [x-v*off+(rand()-.5)*4*px,y+u*off+(rand()-.5)*4*px]
 })
 const long=streets.filter(s=>frame(s).lengthMm>20000),along={width:3000,auto:true,reach:24*px,slack:12*px}
 // Strokes along the kerb of a street, where many houses stand on it in part.
 for(let n=0;n<60;n++){
  const street=long[Math.floor(rand()*long.length)]
  const fit=draw(shapes,follow(street,(rand()-.5)*(street.widthMm+8000),rand()*.3,.7+rand()*.3),along)
  assert.ok(taken(fit)<.1,'stroke '+n+' along a street takes '+taken(fit)+' m2 of houses')
  assert.ok(stacked(fit)<5,'stroke '+n+' lies on '+stacked(fit)+' m2 of a street')
 }
 // Drawn once more a street between houses stays as it is, and one beside open
 // ground gets a single neighbour, also past the streets that cross it.
 let again=0,twins=0
 for(const street of long)for(let n=0;n<8;n++){
  const fit=draw(shapes,follow(street,(rand()-.5)*1000,.05+rand()*.2,.75+rand()*.2),along)
  assert.ok(fit.existing||fit.beside&&!fit.stopped&&fit.roads.length===1,streets.indexOf(street)+' '+JSON.stringify(fit))
  if(fit.existing)again++
  else twins++
 }
 assert.ok(again>twins&&twins,again+' '+twins)
}
console.log('PASS · bearings, junctions, corners, houses, short and repeated strokes, pulled ends and a real district')
