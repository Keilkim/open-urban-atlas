// Houses, streets and sidewalks of an imported map are outlines in plan and no
// objects. What is put down keeps off them as it does off the drawn ones: a
// building off all three, a thing off the asphalt and out of the houses, and a
// car only out of the houses. A building that is put down on a house of the map
// takes its place: that house is hidden until the building goes.
globalThis.AtlasMapRoom=(()=>{
'use strict'
// Whole millimetres cannot follow a slanted edge exactly. A step aside or a wall
// ends this much before it, so that rounding never brings the two together.
const GAP=1
// How much of a house a building has to cover to mean to replace it, and from
// where on it hides one that it only cuts into.
const MEANT=.4,HIDES=.1
const boxOf=ring=>{
 const b=[Infinity,Infinity,-Infinity,-Infinity]
 for(const [x,y] of ring){
  b[0]=Math.min(b[0],x);b[1]=Math.min(b[1],y)
  b[2]=Math.max(b[2],x);b[3]=Math.max(b[3],y)
 }
 return b
}
const near=(a,b,by=0)=>a[0]<b[2]+by&&a[2]>b[0]-by&&a[1]<b[3]+by&&a[3]>b[1]-by
// `whole` is what to show of it: all of a street, not only the piece that is hit.
const wall=(kind,ring,whole=[ring])=>({kind,ring,whole,box:boxOf(ring)})
const shifted=(ring,[x,y])=>ring.map(([u,v])=>[u+x,v+y])
const hits=(ring,w)=>near(boxOf(ring),w.box)&&
 (w.test??=AtlasMapClearance.prepare([{kind:'building',points:w.ring}]))(ring)
const twice=ring=>ring.reduce((sum,[x,y],i)=>{
 const [u,v]=ring[(i+1)%ring.length]
 return sum+x*v-u*y
},0)
const middle=ring=>[0,1].map(i=>ring.reduce((sum,p)=>sum+p[i],0)/ring.length)
// The part of a house that lies under the rectangle of a building.
function share(house,ring){
 const turn=Math.sign(twice(ring))
 let part=house
 for(const [i,a] of ring.entries()){
  const b=ring[(i+1)%ring.length],side=([x,y])=>((b[0]-a[0])*(y-a[1])-(b[1]-a[1])*(x-a[0]))*turn
  part=part.flatMap((p,k)=>{
   const q=part[(k+1)%part.length],d=side(p),e=side(q),t=d/(d-e)
   const cut=d*e<0?[[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t]]:[]
   return d<0?cut:[p,...cut]
  })
  if(part.length<3)return 0
 }
 return Math.abs(twice(part)/(twice(house)||1))
}
const replaces=(ring,house,least)=>AtlasMapShapes.contains(house,middle(ring))||share(house,ring)>=least
// The houses of the map that `objects` stand in the place of. A drag asks for the
// same ones many times over.
const none=new Set(),last=new WeakMap()
function replaced(shapes,objects){
 const C=AtlasConstraints,own=shapes?.length?objects.filter(o=>C.isBuilding(o)&&stands(o)):[]
 if(!own.length)return none
 const key=JSON.stringify(own.map(({code,position:[x,y],rotation,options})=>[code,x,y,rotation,options]))
 if(last.get(shapes)?.key===key)return last.get(shapes).gone
 const gone=new Set(),houses=outlines(shapes).filter(w=>w.kind==='house')
 for(const o of own){
  const ring=C.footprint(o),box=boxOf(ring)
  for(const w of houses)if(!gone.has(w.shape)&&near(box,w.box)&&replaces(ring,w.ring,HIDES))gone.add(w.shape)
 }
 last.set(shapes,{key,gone})
 return gone
}
// The outlines of a map, once for each. An edit replaces the list of shapes.
const known=new WeakMap()
function outlines(shapes){
 if(known.has(shapes))return known.get(shapes)
 const joins=AtlasMapJoins.cached(shapes),list=[],strips=shapes.map(()=>[])
 for(const [index,s] of shapes.entries()){
  if(s.kind==='building')list.push({...wall('house',s.points),shape:s})
  if(s.kind!=='road')continue
  const r=s.widthMm/2,round=r/Math.cos(Math.PI/24),cuts=joins.cuts.get(index),last=s.points.length-1
  s.points.forEach(([x,y],i)=>{
   // A street has round ends and bends. Where it meets another one its end is
   // cut off, and the corner between the two is an outline of its own.
   if(i&&i<last||!cuts?.has(i))
    list.push(wall('street',Array.from({length:24},(_,k)=>[x+round*Math.cos(k*Math.PI/12),y+round*Math.sin(k*Math.PI/12)]),strips[index]))
   if(!i)return
   const [a,b]=s.points[i-1],k=r/Math.hypot(x-a,y-b),u=(y-b)*k,v=(x-a)*k
   strips[index].push([[a+u,b-v],[x+u,y-v],[x-u,y+v],[a-u,b+v]])
   list.push(wall('street',strips[index].at(-1),strips[index]))
  })
  for(const [side,walk] of Object.entries(s.walks||{}))
   for(const ring of AtlasMapWalkArt.footprints(shapes,index,side,walk,joins))list.push(wall('walk',ring))
 }
 for(const {ids,p,arc} of joins.corners)list.push(wall('street',[p,...arc],strips[ids[0]]))
 known.set(shapes,list)
 return list
}
const stands=({options={}})=>!options.mount&&!options.mapPreset&&Math.abs(options.liftMm||0)<=200
// The ground a thing takes, and what may not lie there. `thing` stands for the
// objects of the scene, which the caller knows better.
function stance(item,boxes){
 const C=AtlasConstraints,{code}=item
 if(!stands(item))return []
 const on=(ring,off)=>({ring,off})
 if(globalThis.AtlasOverpass?.supports(item))return (boxes||AtlasOverpass.solids(item).map(p=>p.box)).map(box=>on(C.footprint(item,box),['house']))
 if(C.isBuilding(item))return [on(C.footprint(item),['house','street','walk','thing'])]
 if(C.loose(item)){
  const feet=C.feet(item).map(({item:part,box})=>on(C.footprint(part,box),['house','thing']))
  return C.roadside(item)?feet.concat(on(C.footprint(item,C.base(item)),['street'])):feet
 }
 // A street piece may cross a street of the map, and an island lies on one.
 const off=code==='road.straight'?['house']:/^road\.island|^crossing\.refuge/.test(code)?['house','walk']:
  /^road\.(alley|curve|intersection)/.test(code)?['house','street','walk']:null
 return off?C.pieces(item).map(box=>on(C.footprint(item,box),off.concat('thing'))):[]
}
const stopped=(ring,off,walls)=>walls.find(w=>off.includes(w.kind)&&hits(ring,w))
// What of the map is in the way of `item`. The houses that `objects` have replaced
// are not, nor are those it is put down on. The house `on` was pressed to be replaced,
// and `alone` no other one makes room.
function around(shapes,item,objects=[],{least=MEANT,on,alone}={}){
 if(!shapes?.length)return []
 const gone=replaced(shapes,objects.filter(o=>o.instanceId!==item.instanceId)),below=under(item,least)
 return outlines(shapes).filter(w=>w.kind!=='house'||w.shape!==on&&!gone.has(w.shape)&&(alone||!below(w)))
}
// The houses that a building is put down on.
function under(item,least=MEANT){
 const ring=AtlasConstraints.isBuilding(item)&&AtlasConstraints.footprint(item),box=ring&&boxOf(ring)
 return w=>!!ring&&near(box,w.box)&&replaces(ring,w.ring,least)
}
// What a building may touch because it cannot get smaller: one's own the houses, and
// a landmark the streets as well. It is then no conflict to be reported either.
const passes=o=>!AtlasConstraints.isBuilding(o)||o.options?.buildingType?[]:o.code.startsWith('landmark.')?['house','street','walk']:['house']
const names={house:'건물',street:'차도',walk:'보도'}
// The part of a line from `at` along `by` that lies in any of the walls.
function crossed([x,y],[dx,dy],walls){
 const spans=[]
 for(const {ring} of walls){
  const cuts=[]
  ring.forEach(([a,b],i)=>{
   const [c,d]=ring[(i+1)%ring.length],from=(a-x)*dy-(b-y)*dx,to=(c-x)*dy-(d-y)*dx
   if(from<0===to<0)return
   const k=from/(from-to)
   cuts.push(Math.max(0,Math.min(1,((a+(c-a)*k-x)*dx+(b+(d-b)*k-y)*dy)/(dx*dx+dy*dy))))
  })
  cuts.sort((a,b)=>a-b)
  for(let i=1;i<cuts.length;i+=2)spans.push([cuts[i-1],cuts[i]])
 }
 let sum=0,end=0
 for(const [from,to] of spans.sort((a,b)=>a[0]-b[0])){
  sum+=Math.max(0,to-Math.max(from,end))
  end=Math.max(end,to)
 }
 return sum
}
// How much ground of the places lies in walls of one kind. The outlines of a
// street lie on each other, so it is measured along lines and not by adding up
// areas, and in both directions: one of them is exact for every straight edge.
const LINES=40
function lies(places,kind,walls){
 return places.filter(p=>p.off.includes(kind)).map(({ring})=>{
  const [a,b,c,d]=ring,size=Math.hypot(b[0]-a[0],b[1]-a[1])*Math.hypot(d[0]-a[0],d[1]-a[1])
  const over=walls.filter(w=>w.kind===kind&&hits(ring,w))
  return [[a,b,d,c],[a,d,b,c]].map(([p,q,r,s])=>{
   let sum=0
   for(let i=0;over.length&&i<LINES;i++){
    const t=(i+.5)/LINES,at=p.map((n,k)=>n+(r[k]-n)*t),to=q.map((n,k)=>n+(s[k]-n)*t)
    sum+=crossed(at,[to[0]-at[0],to[1]-at[1]],over)
   }
   return sum*size/LINES
  }).concat(size)
 }).reduce((sum,n)=>sum.map((v,i)=>v+n[i]),[0,0,0])
}
// Whether something would lie on more of a kind than it did `before`, when `were`
// was in its way.
function grows(places,before,kind,walls,were){
 const was=lies(before,kind,were)
 if(!was[0]&&!was[1])return true
 const now=lies(places,kind,walls),slack=now[2]*.005+1e4
 return now[0]>was[0]+slack&&now[1]>was[1]+slack
}
// What of the map `item` would lie on. As much as it lay on `before` counts as
// free: an old scene stays editable as it is. `passes` are kinds that do not matter.
// `boxes` are the only parts of a footbridge to ask about.
function issue(shapes,item,{before,objects,passes=[],boxes,least,on}={}){
 if(!shapes?.length)return null
 const stood=globalThis.AtlasOverpass?.among(objects||[])||(o=>o),places=stance(stood(item),boxes)
 if(!places.length)return null
 const walls=around(shapes,item,objects,{least,on}),had=before?stance(stood(before)):[],were=had.length?around(shapes,before,objects):[]
 const free=Object.fromEntries(passes.map(kind=>[kind,true]))
 for(const {ring,off} of places){
  const w=walls.find(w=>off.includes(w.kind)&&!free[w.kind]&&hits(ring,w)&&
   !(free[w.kind]=!!had.length&&!grows(places,had,w.kind,walls,were)))
  if(w)return {message:reason(item,w.kind,!!on||outlines(shapes).filter(w=>w.kind==='house').some(under(item))),kind:w.kind,name:names[w.kind],outline:w.whole}
 }
 return null
}
// `on` a house of the map already, it is the next one that is in the way.
function reason(item,kind,on){
 const C=AtlasConstraints
 if(kind==='house')return on&&C.isBuilding(item)?'옆 건물과 겹쳐요. 조금 떨어뜨려 주세요.':C.isBuilding(item)?'지도 건물과 겹쳐요. 그 건물을 눌러 대신 놓거나 넓은 곳에 놓아 주세요.':'건물과 겹쳐요. 조금 떨어뜨려 주세요.'
 if(kind==='walk')return '보도와 겹쳐요. 조금 떨어뜨려 주세요.'
 if(globalThis.AtlasRoundabout?.supports(item.code))return AtlasRoundabout.mapHint
 if(item.code.startsWith('road.intersection'))return '차도와 겹쳐요. 지도에서는 ‘차도’를 길에 이어 그리면 교차로가 저절로 생겨요.'
 return C.roadside(item)?C.nameOf(item)+' 위치가 차도와 겹쳐요. 보도나 차도 밖에 놓으세요.':'차도와 겹쳐요. 조금 떨어뜨려 주세요.'
}
// The edges of an outline as half planes that lie outside of it.
function edges(w){
 if(w.edges)return w.edges
 const {ring}=w,pairs=ring.map((p,i)=>[p,ring[(i+1)%ring.length]])
 const s=Math.sign(pairs.reduce((sum,[[x,y],[u,v]])=>sum+x*v-u*y,0))
 return w.edges=pairs.flatMap(([[x,y],[u,v]])=>{
  const length=Math.hypot(u-x,v-y)
  if(length<1)return []
  const n=[(v-y)/length*s,(x-u)/length*s]
  return [{n,at:n[0]*x+n[1]*y}]
 })
}
// The step that brings something up to one edge, or into the corner of two.
function step(on){
 const [{n:[a,b],by},other]=on
 if(!other)return by>0?[a*by,b*by]:null
 const {n:[c,d],by:to}=other,det=a*d-b*c
 return Math.abs(det)<.1?null:[(by*d-to*b)/det,(a*to-c*by)/det]
}
// The nearest free place for something that stands on the map or on `others`,
// flush with what was in its way, but no farther than `reach` beyond its own
// half, or `most`. `ok` has the last word on every place.
function aside(shapes,item,{reach,most=Infinity,others=[],objects,ok}){
 const places=stance(item),[x,y]=item.position
 if(!places.length)return null
 const [l,t,r,b]=boxOf(places.flatMap(p=>p.ring)),limit=Math.min(most,Math.max(r-l,b-t)/2+reach)
 const walls=around(shapes,item,objects).concat(others.map(ring=>wall('thing',ring))).filter(w=>near([l,t,r,b],w.box,limit))
 const queue=[{on:[],to:[0,0],far:0}],seen=new Set()
 for(let tries=0;queue.length&&tries<400;tries++){
  let k=0
  for(let i=1;i<queue.length;i++)if(queue[i].far<queue[k].far)k=i
  const {on,to}=queue.splice(k,1)[0]
  let hit,place
  for(place of places)if((hit=stopped(shifted(place.ring,to),place.off,walls)))break
  if(!hit){
   const found=ok([x+to[0],y+to[1]])
   if(found)return found
   continue
  }
  for(const {n,at} of edges(hit)){
   const edge={n,by:at+GAP-Math.min(...place.ring.map(([u,v])=>u*n[0]+v*n[1]))}
   for(const next of [[edge],...on.map(e=>[e,edge])]){
    const s=step(next)
    if(!s||Math.hypot(...s)>limit)continue
    const to=[Math.round(x+s[0])-x,Math.round(y+s[1])-y],key=to.map(Math.round).join()
    if(seen.has(key))continue
    seen.add(key)
    queue.push({on:next,to,far:Math.hypot(...s)})
   }
  }
 }
 return null
}
// A test for rectangles in the frame of a building: whether one of them is free.
function room(shapes,item,{others=[],objects,on,alone}){
 const C=AtlasConstraints,box=C.bounds(item),whole=boxOf(C.footprint(item,box))
 const walls=around(shapes,item,objects,{on,alone}).concat(others.map(ring=>wall('thing',ring))).filter(w=>near(whole,w.box))
 return {box,free:part=>!stopped(C.footprint(item,part),['house','street','walk','thing'],walls)}
}
// How far something can grow `from` where it is free towards where it is not.
function grow(from,to,free){
 if(free(to))return to
 let lo=from,hi=to
 for(let n=0;n<16;n++){
  const mid=(lo+hi)/2
  if(free(mid))lo=mid
  else hi=mid
 }
 return to>from?Math.max(from,Math.floor(lo)-GAP):Math.min(from,Math.ceil(lo)+GAP)
}
const area=b=>(b[2]-b[0])*(b[3]-b[1])
// The largest free part of a drawn rectangle that keeps one of its corners. The
// one that was pressed counts double, because the hand meant to begin there.
function part(shapes,item,{min,corner,...rest}){
 const {box,free}=room(shapes,item,rest),size=[box[2]-box[0],box[3]-box[1]]
 let best=null,most=0
 for(const i of [0,2])for(const j of [1,3]){
  const cut=([w,d])=>[i?box[2]-w:box[0],j>1?box[3]-d:box[1],i?box[2]:box[0]+w,j>1?box[3]:box[1]+d]
  if(!free(cut(min)))continue
  const [x,y]=AtlasConstraints.footprint(item,box)[j>1?i?2:3:i?1:0],worth=Math.hypot(x-corner[0],y-corner[1])<50?2:1
  // As wide as possible for some depths, and as deep as possible for some widths.
  for(const u of [0,1])for(let k=0;k<=6;k++){
   const sizes=[0,0],fits=n=>{sizes[u]=n;return free(cut(sizes))}
   sizes[1-u]=size[1-u]-(size[1-u]-min[1-u])*k/6
   if(!fits(min[u]))continue
   sizes[u]=grow(min[u],size[u],fits)
   const found=cut(sizes)
   if(area(found)*worth>most){most=area(found)*worth;best=found}
  }
 }
 return best
}
// The largest free rectangle at the spot of a building that has no room for all
// of it. It starts with the smallest one nearest to the middle and grows until
// it meets something.
function squeeze(shapes,item,{min,...rest}){
 const {box,free}=room(shapes,item,rest),spare=[0,1].map(i=>box[i+2]-box[i]-min[i])
 if(spare.some(n=>n<0))return null
 const from=spots(box,min).find(free)
 return from?swell(from,box,free):null
}
// Places for the smallest size within a rectangle, from the middle outwards.
function spots(box,min){
 const spare=[0,1].map(i=>box[i+2]-box[i]-min[i])
 return Array.from({length:25},(_,i)=>[i%5-2,Math.floor(i/5)-2]).sort((a,b)=>Math.hypot(...a)-Math.hypot(...b))
  .map(p=>p.map((n,i)=>box[i]+spare[i]*(n+2)/4)).map(([l,t])=>[l,t,l+min[0],t+min[1]])
}
// As large as it gets from there within `box`.
function swell(from,box,free){
 return [[0,2,1,3],[1,3,0,2]].map(order=>{
  const b=[...from]
  for(const side of order)b[side]=grow(b[side],box[side],n=>free(b.map((v,i)=>i===side?n:v)))
  return b
 }).sort((a,b)=>area(b)-area(a))[0]
}
// The place for a building that is meant for the house `shape` and has no room
// there with all else left as it is. Of several `turned` ways to stand there, the
// first ones are the best. Where even the smallest size cuts into a house beside
// it, that one gives way as well, but as few of them as possible.
function wedge(shapes,shape,turned,{others=[],objects,min}){
 const C=AtlasConstraints,gone=replaced(shapes,objects),off=['street','walk','thing'],list=[]
 for(const [rank,item] of turned.entries()){
  const box=C.bounds(item),size=min(item),whole=boxOf(C.footprint(item,box))
  if(size.some((n,i)=>n>box[i+2]-box[i]))continue
  const walls=outlines(shapes).filter(w=>near(whole,w.box)&&!gone.has(w.shape)).concat(others.map(ring=>wall('thing',ring)))
  const houses=walls.filter(w=>w.kind==='house')
  for(const [far,from] of spots(box,size).entries()){
   const ring=C.footprint(item,from)
   if(stopped(ring,off,walls))continue
   const out=new Set(houses.filter(w=>replaces(ring,w.ring,HIDES)))
   if(![...out].some(w=>w.shape===shape)||stopped(ring,['house'],houses.filter(w=>!out.has(w))))continue
   list.push({item,box,from,out,walls:walls.filter(w=>!out.has(w)),lost:out.size,rank,far})
  }
 }
 list.sort((a,b)=>a.lost-b.lost||a.rank-b.rank||a.far-b.far)
 let best=null,tries=0
 for(const p of list){
  if(best&&(p.lost>best.lost||p.rank>best.rank||tries>5))break
  const part=swell(p.from,p.box,b=>!stopped(C.footprint(p.item,b),off.concat('house'),p.walls)),ring=C.footprint(p.item,part)
  tries++
  // Larger, it no longer has its middle in a house that it only cuts into.
  if((!best||area(part)>area(best.part))&&[...p.out].every(w=>replaces(ring,w.ring,HIDES)))best={...p,part}
 }
 return best
}
// Where a building goes that is held over the picture of a house: into the middle
// of it, and in a house much larger than the building nearer the hand. `roof` and
// `foot` are the places under the hand at the top of the house and on the ground.
function onto(shape,roof,foot,size){
 const {x,y,angle,widthMm,depthMm}=AtlasMapEdits.frame(shape),turn=(p,deg)=>AtlasBearing.rot(p,deg)
 const way=Array.from({length:25},(_,i)=>[0,1].map(k=>roof[k]+(foot[k]-roof[k])*i/24))
 const hit=way.find(p=>AtlasMapShapes.contains(shape.points,p))||[x,y]
 const local=turn([hit[0]-x,hit[1]-y],-angle),spare=[widthMm,depthMm].map(n=>Math.max(0,(n-size)/2-3000))
 const [u,v]=turn(local.map((n,i)=>Math.max(-spare[i],Math.min(spare[i],n))),angle),to=[Math.round(x+u),Math.round(y+v)]
 return AtlasMapShapes.contains(shape.points,to)?to:hit.map(Math.round)
}
// Where the hand is that draws from the picture of a house with the outline `ring`.
// `roof` is the place under it at the top of that house and `seen` the one that is
// seen there. The spot between the two that is nearest to the house counts: under
// the roof, at the foot of the wall, in front of it. Past the house that would stay
// behind the hand by its height, so it catches up with what is seen as it goes on,
// and a hand that just overshoots the roof does not jump over the ground behind.
function reach(ring,roof,seen){
 const [x,y]=roof,way=[seen[0]-x,seen[1]-y],length=Math.hypot(...way)
 if(length<1)return seen
 const at=t=>[x+way[0]*t,y+way[1]*t],stops=[0,1],sides=ring.map((p,i)=>[p,ring[(i+1)%ring.length]])
 const along=([a,b],[u,v],[p,q])=>Math.max(0,Math.min(1,((p-a)*u+(q-b)*v)/(u*u+v*v||1)))
 for(const [[a,b],[c,d]] of sides){
  const det=way[0]*(d-b)-way[1]*(c-a)
  stops.push(along(roof,way,[a,b]))
  if(det)stops.push(Math.max(0,Math.min(1,((a-x)*(d-b)-(b-y)*(c-a))/det)))
 }
 const off=p=>AtlasMapShapes.contains(ring,p)?0:Math.min(...sides.map(([a,b])=>{
  const by=[b[0]-a[0],b[1]-a[1]],t=along(a,by,p)
  return Math.hypot(a[0]+by[0]*t-p[0],a[1]+by[1]*t-p[1])
 }))
 let best=0,far=Infinity
 for(const t of stops.sort((a,b)=>a-b)){
  const d=off(at(t))
  if(d<far-1){best=t;far=d}
 }
 return at(Math.min(1,best+far/length))
}
return {issue,aside,part,squeeze,wedge,replaced,onto,reach,passes,HIDES}
})()
