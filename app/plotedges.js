// A lot is pulled by its sides, whatever strips it is stored in. A side that
// goes out adds ground, one that goes in takes it away. Streets and walks keep
// their place on a lot, see plots.js, so a side may well pass below them.
(function(root){
'use strict'
const P=root.AtlasPlots
// A strip is 1.8 m to 12 m wide and up to 12 m long, whole cells go on to 36 m.
const CELL=3000,WIDE=1800,LONG=12000,CELLS=12,EPS=1,LIMIT=3000,PARTS=10000
// How far beside a side a thing may stand that it can be level with.
const LEVEL=1500
const bounds=o=>root.AtlasConstraints.bounds(o)
const rect=(i,a,z,lo,hi)=>i?[lo,Math.min(a,z),hi,Math.max(a,z)]:[Math.min(a,z),lo,Math.max(a,z),hi]
const common=(a,b)=>P.meet(a,b)?P.area([Math.max(a[0],b[0]),Math.max(a[1],b[1]),Math.min(a[2],b[2]),Math.min(a[3],b[3])]):0
const size=boxes=>boxes.reduce((n,b)=>n+P.area(b),0)
const inside=ring=>Math.abs(ring.reduce((n,[x,y],i)=>{const [u,v]=ring[(i+1)%ring.length];return n+x*v-y*u},0))/2
const within=(lo,hi,b,j)=>Math.min(hi,b[j+2])-Math.max(lo,b[j])>EPS

// The lot that a strip belongs to: how it is stored and what is seen of it.
function read(objects,item,plots){
 const key=item.options.pavingGroup,z=item.position[2]||0
 const tiles=objects.filter(o=>P.isLot(o)&&!o.options.mapAngleDeg&&(o.instanceId===item.instanceId||
  key&&o.options.pavingGroup===key&&Math.abs((o.position[2]||0)-z)<=10)).map(o=>({o,b:bounds(o)}))
 // The ground that it has outside a bend, below its streets, is no side of it.
 const parts=tiles.flatMap(({o,b})=>plots.get(o.instanceId)||[{box:b}]),straight=parts.filter(p=>!p.turn)
 const seen=(straight.length?straight:parts).map(p=>p.box)
 // What there is to build on ends at the round kerb.
 const area=size(seen),{rings,lines}=parts.some(p=>p.turn||p.curves?.length)?P.trace(parts):{}
 let list=sides(seen,tiles.map(t=>t.b))
 // A lot that has nothing else is pulled by the sides that can be seen of it.
 if(!straight.length&&lines)list=list.filter(({i,at,lo,hi})=>lines.some(([p,q])=>[p,q].every(n=>Math.abs(n[i]-at)<=EPS)&&
  Math.min(hi,Math.max(p[1-i],q[1-i]))-Math.max(lo,Math.min(p[1-i],q[1-i]))>LEVEL))
 for(const side of list)side.end=depth(seen,side)
 return {key,z,tiles,seen,area,ground:rings?rings.reduce((n,ring)=>n+inside(ring),0):area,odd:parts.some(p=>p.turn&&!p.added),sides:list}
}
// Straight runs of its border. `free` is the longest stretch where the lot really
// ends, null along a street that only lies across it.
function sides(seen,stored){
 const rows=new Map()
 for(const {k,at,lo,hi} of P.borders(seen)){
  const key=k+'/'+Math.round(at)
  if(!rows.has(key))rows.set(key,[])
  rows.get(key).push({k,at,lo,hi})
 }
 const list=[]
 for(const row of rows.values()){
  row.sort((a,b)=>a.lo-b.lo)
  for(const run of row){
   const last=list.at(-1)
   if(last?.k===run.k&&Math.abs(last.at-run.at)<=EPS&&run.lo<=last.hi+EPS)last.hi=Math.max(last.hi,run.hi)
   else list.push({...run})
  }
 }
 return list.map(({k,at,lo,hi})=>{
  const i=k%2,s=k<2?-1:1,j=1-i
  const open=P.carve(rect(i,at,at+s*10,lo,hi),stored).map(b=>[b[j],b[j+2]]).sort((a,b)=>b[1]-b[0]-a[1]+a[0])[0]
  return {i,s,at,lo,hi,free:open||null}
 })
}
// Where the lot ends behind a side, or at the first street across it.
function depth(seen,{i,s,at,lo,hi}){
 let end=at
 const column=seen.filter(b=>within(lo,hi,b,1-i))
 for(let on=true;on;){
  on=false
  for(const b of column){
   const near=s>0?b[i+2]:b[i],far=s>0?b[i]:b[i+2]
   if(s*(near-end)>=-EPS&&s*(end-far)>EPS){end=far;on=true}
  }
 }
 return end
}
// The width and depth of a lot that is one rectangle.
function box({seen,area,odd}){
 const all=[0,1,2,3].map(n=>(n<2?Math.min:Math.max)(...seen.map(b=>b[n])))
 return seen.length&&!odd&&Math.abs(P.area(all)-area)<=EPS*(all[2]-all[0]+all[3]-all[1])*2?all:null
}
// Where a side comes to rest for a hand at `want`: at an edge that lies near, or
// on the grid counted from where it was. Things it faces come before things that
// it would only be level with.
function rest(objects,lot,side,want,{step=100,reach=0}={}){
 const {i,s,at,lo,hi}=side,j=1-i,own=new Set(lot.tiles.map(t=>t.o.instanceId))
 if(Math.abs(want-at)<step/2)return {to:at,by:null}
 const level=o=>Math.abs((o.position[2]||0)-lot.z)<=10&&!o.options?.mapAngleDeg
 let found=null
 const offer=(to,extra,o)=>{
  const cost=Math.abs(to-want)+extra
  if(Math.abs(to-at)>EPS&&Math.abs(to-want)<=reach&&!(found?.cost<=cost))found={to,cost,o}
 }
 if(reach){
  const rows=objects.filter(o=>!own.has(o.instanceId)&&(level(o)&&(P.isLot(o)||P.covers(o))||root.AtlasConstraints.isBuilding(o))).map(o=>({o,b:bounds(o)}))
  for(const row of rows){
   const {o,b}=row,gap=Math.max(b[j]-hi,lo-b[j+2])
   if(gap<=LEVEL)for(const k of [i,i+2])if(Math.abs(b[k]-want)<=reach&&P.ends(row,rows,k))offer(b[k],gap<-EPS?0:300,o)
  }
  for(const q of lot.sides)if(q!==side&&q.i===i&&q.free)offer(q.at,150,null)
 }
 let to=found?found.to:at+Math.round((want-at)/step)*step
 if(s*(to-at)>0){
  // Below a street there is nothing to see of the lot. The side waits at the
  // near kerb until there is ground on the far side.
  const holes=objects.filter(o=>level(o)&&P.covers(o)).flatMap(P.takes)
  const open=P.carve(rect(i,at,to,lo,hi),holes).map(b=>s>0?[b[i],b[i+2]]:[b[i+2],b[i]])
   .filter(([a,z])=>s*(a-at)<=EPS||s*(z-a)>=P.SLIVER).map(([,z])=>z)
  const end=open.length?s*Math.max(...open.map(z=>s*z)):at
  if(s*(to-end)>EPS){
   const by=objects.find(o=>level(o)&&P.covers(o)&&P.takes(o).some(b=>Math.abs((s>0?b[i]:b[i+2])-end)<=EPS&&within(lo,hi,b,j)))
   return {to:end,by:by||null}
  }
 }
 // A part that is pushed together goes for good, unless it is all there is.
 const {end}=side,left=s*(to-end)
 if(left<WIDE-EPS){
  const rest=size(lot.seen.flatMap(b=>P.carve(b,[rect(i,end,at,lo,hi)])))>=WIDE*WIDE
  if(rest&&s*(want-end)<WIDE/2)return {to:end,by:null,gone:true}
  return {to:end+s*WIDE,by:null,least:true}
 }
 return {to,by:found?.o||null,level:!!found&&!found.o,least:left<=WIDE+EPS}
}
// One strip of the lot in this place, or null if no strip has this size.
function strip(o,box){
 const turn=o.rotation%180?1:0
 for(const u of [turn,1-turn]){
  const long=Math.floor(box[u+2]-box[u]+.01),wide=Math.floor(box[3-u]-box[1-u]+.01)
  if(wide<WIDE||wide>LONG||long<100)continue
  const {lengthMm:_l,repeat:_r,walkWidthMm:_w,...options}=o.options
  // Whole cells of the usual depth keep the form every older file has.
  if(long%CELL===0&&long<=CELLS*CELL&&wide<=CELL&&wide>=CELL-500&&wide%100===0)options.repeat=long/CELL
  else if(long<=LONG)options.lengthMm=long
  else continue
  if(wide!==CELL)options.walkWidthMm=wide
  return {...o,position:[(box[0]+box[2])/2,(box[1]+box[3])/2,o.position[2]||0],
   rotation:u===turn?o.rotation:(o.rotation+90)%360,options}
 }
 return null
}
// Strips that fill a rectangle. A corner too small for one reaches under the
// rest of the lot, where it does not show.
function fill(o,box,ground){
 const one=strip(o,box)
 if(one)return [one]
 const w=[box[2]-box[0],box[3]-box[1]],i=w[1]>w[0]?1:0
 if(w[i]>LONG){
  const count=Math.ceil(w[i]/LONG),part=Math.round(w[i]/count/100)*100
  return Array.from({length:count},(_,n)=>{
   const next=[...box]
   next[i]=box[i]+n*part
   if(n<count-1)next[i+2]=next[i]+part
   return fill(o,next,ground)
  }).flat()
 }
 for(const u of [1-i,i])for(const end of [u,u+2]){
  const wider=[...box]
  wider[end]=end>1?box[u]+WIDE:box[u+2]-WIDE
  // One that is too short as well reaches both ways.
  for(const next of w[1-u]<WIDE?[1-u,3-u].map(k=>wider.map((n,j)=>j!==k?n:k>1?box[1-u]+WIDE:box[3-u]-WIDE)).concat([wider]):[wider]){
   const tile=!P.carve(next,[box,...ground]).length&&strip(o,next)
   if(tile)return [tile]
  }
 }
 return []
}
// What is left of a rectangle beside another one. The parts share their corners,
// so each of them is as wide or as long as the whole.
function beside(b,h){
 const out=[]
 if(h[0]-b[0]>EPS)out.push([b[0],b[1],h[0],b[3]])
 if(b[2]-h[2]>EPS)out.push([h[2],b[1],b[2],b[3]])
 if(h[1]-b[1]>EPS)out.push([b[0],b[1],b[2],h[1]])
 if(b[3]-h[3]>EPS)out.push([b[0],h[3],b[2],b[3]])
 return out
}
// The scene with that side of the lot at `to`. Another lot in its way becomes part
// of this one. `edited` are the strips before and after, for what stands on them.
function move(objects,lot,side,to,{fresh,group}){
 const {i,s,at,lo,hi}=side,j=1-i,d=s*(to-at)
 if(Math.abs(d)<=EPS)return {objects,edited:[]}
 const next=new Map(lot.tiles.map(({o})=>[o.instanceId,[o]])),added=[],first=lot.tiles[0].o
 const strips=lot.tiles.map(t=>t.b)
 let area=null
 if(d>0){
  area=rect(i,at,to,lo,hi)
  const grown=[]
  for(const {o,b} of lot.tiles){
   const edge=s>0?b[i+2]:b[i]
   if(Math.abs(edge-at)>EPS||b[j]<lo-EPS||b[j+2]>hi+EPS)continue
   const now=[...b]
   now[s>0?i+2:i]=to
   const longer=strip(o,now)
   if(!longer||grown.some(g=>P.meet(g,now)))continue
   next.set(o.instanceId,[longer])
   grown.push(now)
  }
  for(const b of P.carve(area,grown))added.push(...fill(first,b,strips))
 }else{
  // Under a street the lot goes along as far as it is hidden there.
  const beyond=lot.seen.filter(b=>within(lo,hi,b,j)).map(b=>s*((s>0?b[i]:b[i+2])-at)).filter(n=>n>=-EPS)
  const out=Math.min(...beyond,Math.max(0,...strips.filter(b=>within(lo,hi,b,j)).map(b=>s*((s>0?b[i+2]:b[i])-at))))
  const hole=rect(i,to,at+s*Math.max(0,out),lo,hi)
  const cut=lot.tiles.filter(t=>P.meet(t.b,hole)),kept=lot.tiles.filter(t=>!P.meet(t.b,hole)).map(t=>t.b)
  const left=cut.map(t=>beside(t.b,hole))
  for(const [n,{o}] of cut.entries()){
   const ground=kept.concat(...left.filter((_,m)=>m!==n))
   next.set(o.instanceId,left[n].flatMap((b,m)=>fill(o,b,ground.concat(left[n].filter((_,k)=>k!==m)))))
  }
 }
 // The first piece of a strip keeps its id, further ones get new ones.
 const old=new Set(lot.tiles.map(t=>t.o))
 const tiles=bare([...next].flatMap(([id,list])=>list.map((o,n)=>old.has(o)?o:{...o,instanceId:n?fresh():id}))
  .concat(added.map(o=>({...o,instanceId:fresh()}))),old)
 // Ground never lies on ground: what the side runs over is one with it.
 const own=new Set(lot.tiles.map(t=>t.o.instanceId))
 const hit=area?objects.filter(o=>P.isLot(o)&&!own.has(o.instanceId)&&!o.options.mapAngleDeg&&
  Math.abs((o.position[2]||0)-lot.z)<=10&&P.meet(bounds(o),area)):[]
 const keys=new Set(hit.map(o=>o.options.pavingGroup).filter(Boolean)),ids=new Set(hit.map(o=>o.instanceId))
 const joined=hit.length?objects.filter(o=>ids.has(o.instanceId)||P.isLot(o)&&keys.has(o.options.pavingGroup)&&!own.has(o.instanceId)):[]
 const name=tiles.length+joined.length>1?lot.key||group:null
 const label=o=>{
  const {pavingGroup,...options}=o.options
  if(pavingGroup===(name||undefined))return o
  return {...o,options:name?{...options,pavingGroup:name}:options}
 }
 const by=new Map(tiles.map(o=>[o.instanceId,label(o)])),more=tiles.filter(o=>!own.has(o.instanceId)).map(label)
 const became=new Map(joined.map(o=>{
  const {ink:_,...rest}=o,{walkHeightMm:_h,...options}=o.options
  if(first.options.walkHeightMm!==undefined)options.walkHeightMm=first.options.walkHeightMm
  return [o.instanceId,{...rest,...(first.ink?{ink:{...first.ink}}:{}),options:{...options,pavingGroup:name}}]
 }))
 const result=objects.flatMap(o=>own.has(o.instanceId)?by.has(o.instanceId)?[by.get(o.instanceId)]:[]:[became.get(o.instanceId)||o]).concat(more)
 if(result.length>LIMIT||result.length>objects.length&&root.AtlasConstraints.partCount(result)>PARTS)
  return {issue:{message:'한 장면에는 물체를 3,000개까지 놓을 수 있어요.'},objects,edited:[]}
 const now=new Set(result)
 return {objects:result,joined:joined.length>0,area,
  edited:lot.tiles.map(t=>t.o).filter(o=>!now.has(o)).concat(joined,[...by.values()].filter(o=>!old.has(o)),more,[...became.values()]),
  keep:id=>by.has(id)?id:(more[0]||[...by.values()][0])?.instanceId}
}
// Several sides moved one after the other, on the level z. `skip` are the ids of
// what is in the hand.
function stage(objects,z,skip,{fresh,group}){
 const level=o=>!skip.has(o.instanceId)&&!o.options?.mapAngleDeg&&Math.abs((o.position[2]||0)-z)<=10
 const now={objects,edited:[],level,
  // The strips of every lot by its key.
  lots(){
   const map=new Map()
   for(const o of now.objects)if(level(o)&&P.isLot(o)){
    const key=o.options.pavingGroup||o.instanceId
    if(!map.has(key))map.set(key,[])
    map.get(key).push({o,b:bounds(o)})
   }
   return map
  },
  sides(tiles){
   const boxes=tiles.map(t=>t.b)
   return sides(boxes,boxes).filter(q=>q.free)
  },
  // Moves the side of a lot that `choose` picks. Returns the key that the lot has
  // then, as a single strip has no group before it gets a second one. False if
  // there was no such side.
  shift(key,choose,to){
   const tiles=now.lots().get(key),side=now.sides(tiles).find(choose)
   if(!side)return false
   const plan=move(now.objects,{key:tiles[0].o.options.pavingGroup,z,tiles,seen:tiles.map(t=>t.b)},side,to,{fresh,group:group(tiles[0].o.instanceId)})
   if(plan.issue)return false
   now.objects=plan.objects
   now.edited.push(...plan.edited)
   const id=plan.keep?plan.keep(tiles[0].o.instanceId):tiles[0].o.instanceId
   return now.objects.find(o=>o.instanceId===id)?.options.pavingGroup||id
  },
  done:()=>now.edited.length?{objects:now.objects,edited:now.edited}:null
 }
 return now
}
// A lot lies still while the street beside it is moved, and so do the houses on
// it. Where the street goes away from it, its side goes along: up to the kerb, to
// the sidewalk of the street or to the next ground on the way. `carried` are the
// street and its sidewalks as [before, after]. Null if no lot has to grow.
function follow(objects,carried,options){
 const [road,next]=carried[0],v=road.rotation%180?0:1,j=1-v,s=Math.sign(next.position[v]-road.position[v])
 if(!s||road.rotation!==next.rotation)return null
 const own=carried.map(([a,b])=>({from:bounds(a),to:bounds(b)}))
 const now=stage(objects,road.position[2]||0,new Set(carried.map(([o])=>o.instanceId)),options)
 const near=s>0?v:v+2,far=s>0?v+2:v,kerb=own[0].from[near]
 // Whether the street or its sidewalk lay right behind this line.
 const touched=(at,lo,hi)=>own.some(({from:b})=>within(lo,hi,b,j)&&s*(at-b[near])>=-10&&s*(b[far]-at)>EPS)
 for(const [name,strips] of now.lots()){
  // A lot that runs on under the street only closes behind it.
  if(strips.some(({b})=>s*(b[far]-kerb)>10)||!strips.some(({b})=>touched(b[far],b[j],b[j+2])))continue
  for(let n=0,key=name;n<8;n++){
   const lots=now.lots(),walls=[...lots].filter(([k])=>k!==key).flatMap(([k,list])=>list.map(({b})=>({b,k})))
    .concat(now.objects.filter(o=>now.level(o)&&!P.isLot(o)&&P.covers(o)&&((o.rotation||0)-road.rotation)%180===0).map(o=>({b:bounds(o)})))
   const face=({lo,hi})=>s*Math.min(...own.filter(({to:b})=>within(lo,hi,b,j)).map(({to:b})=>s*b[near]))
   const before=(side,to)=>walls.filter(({b})=>within(side.lo,side.hi,b,j)&&s*(b[near]-side.at)>=-EPS&&s*(to-b[near])>EPS)
   // What the street leaves over of the lot on its other side is no ground of its own.
   const rest=side=>{
    const to=face(side)
    return s*Math.min(s*to,...before(side,to).filter(w=>!w.k||s*(to-w.b[near])>=P.SLIVER).map(w=>s*w.b[near]))
   }
   const side=now.sides(lots.get(key)).find(q=>q.i===v&&q.s===s&&touched(q.at,q.lo,q.hi)&&s*(rest(q)-q.at)>EPS&&s*(rest(q)-q.at)<=LONG)
   if(!side)break
   const to=rest(side)
   for(const k of new Set(before(side,to).map(w=>w.k)))
    now.shift(k,q=>q.i===v&&q.s===-s&&s*(q.at-side.at)>=-EPS&&s*(to-q.at)>EPS&&Math.min(side.hi,q.hi)-Math.max(side.lo,q.lo)>EPS,to)
   key=now.shift(key,q=>q.i===v&&q.s===s&&Math.abs(q.at-side.at)<=EPS&&q.lo===side.lo,to)
   if(!key)break
  }
 }
 return now.done()
}
// A house that a wider street pushes to the back of its lot keeps ground under it.
// `houses` are [before, after]. Lots that are pushed as well are in `skip`.
function support(objects,houses,z,skip,options){
 const now=stage(objects,z,skip,options)
 for(const [old,next] of houses){
  const from=bounds(old),to=bounds(next)
  for(const v of [0,1]){
   const j=1-v,travel=to[v]-from[v],s=Math.sign(travel),near=s>0?v:v+2,far=s>0?v+2:v
   // One that already stood over the edge does so by as much.
   const want=q=>s*Math.min(s*to[far],s*(q.at+travel))
   if(!s)continue
   for(const [key,strips] of now.lots()){
    if(2*strips.reduce((sum,{b})=>sum+common(b,from),0)<=P.area(from))continue
    const side=now.sides(strips).find(q=>q.i===v&&q.s===s&&within(q.lo,q.hi,from,j)&&s*(q.at-from[near])>EPS&&s*(want(q)-q.at)>EPS)
    if(!side)break
    const walls=now.objects.filter(o=>now.level(o)&&(P.isLot(o)?(o.options.pavingGroup||o.instanceId)!==key:P.covers(o))).map(bounds)
     .filter(b=>within(side.lo,side.hi,b,j)&&s*(b[near]-side.at)>=-EPS)
    const end=s*Math.min(s*want(side),...walls.map(b=>s*b[near]))
    if(s*(end-side.at)>EPS)now.shift(key,q=>q.i===v&&q.s===s&&Math.abs(q.at-side.at)<=EPS&&q.lo===side.lo,end)
    break
   }
  }
 }
 return now.done()
}
// A sidewalk that follows a kerb inwards leaves its back edge, and a narrower part of
// a street leaves the ground beside it. `carried` are its slabs and that part as
// [before, after]. The lots right behind take that ground. `open` tells that one of
// them could not.
function close(objects,carried,z,{fresh,group}){
 const moved=carried.map(([a,b])=>({from:bounds(a),to:bounds(b)}))
 const lots=objects.filter(o=>P.isLot(o)&&!o.options.mapAngleDeg&&Math.abs((o.position[2]||0)-z)<=10).map(o=>({o,b:bounds(o)})),ground=lots.map(l=>l.b)
 const others=objects.filter(o=>P.covers(o)&&Math.abs((o.position[2]||0)-z)<=10).flatMap(o=>P.takes(o)),added=[],names=new Map(),runs=[]
 let open=false
 for(const {from,to} of moved)for(const b of P.carve(from,[to,...others,...ground])){
  const v=to[0]===from[0]?1:0,last=runs.find(r=>r.v===v&&[v,v+2].every(k=>Math.abs(r.b[k]-b[k])<=EPS)&&
   (Math.abs(r.b[3-v]-b[1-v])<=EPS||Math.abs(r.b[1-v]-b[3-v])<=EPS))
  if(last)last.b=[0,1,2,3].map(k=>(k<2?Math.min:Math.max)(last.b[k],b[k]))
  else runs.push({v,b})
 }
 for(const {v,b} of runs){
  const share=l=>Math.min(b[3-v],l.b[3-v])-Math.max(b[1-v],l.b[1-v]),taken=[]
  const behind=lots.filter(l=>share(l)>EPS&&(Math.abs(l.b[v]-b[v+2])<=10||Math.abs(l.b[v+2]-b[v])<=10)).sort((p,q)=>share(q)-share(p))
  for(const {o,b:lot} of behind){
   // Only as far as that lot goes.
   const box=[...b]
   box[1-v]=Math.max(b[1-v],lot[1-v])
   box[3-v]=Math.min(b[3-v],lot[3-v])
   for(const part of P.carve(box,taken)){
    taken.push(part)
    // A strip too small for one reaches under the lot rather than under the street.
    const tiles=[ground,others.concat(ground)].map(under=>fill(o,part,under)).find(list=>list.length&&!P.carve(part,list.map(bounds)).length)
    if(!tiles){open=true;continue}
    const name=o.options.pavingGroup||names.get(o)||group(o.instanceId)
    if(!o.options.pavingGroup)names.set(o,name)
    for(const piece of tiles)added.push({...piece,instanceId:fresh(),options:{...piece.options,pavingGroup:name}})
   }
  }
 }
 if(!added.length)return open?{objects,edited:[],open}:null
 const list=objects.map(o=>names.has(o)?{...o,options:{...o.options,pavingGroup:names.get(o)}}:o)
 return {objects:list.concat(added),edited:[...names.keys(),...list.filter((o,i)=>o!==objects[i]),...added],open}
}
// Without new strips that lie wholly under the others.
function bare(tiles,old){
 const list=tiles.map(o=>({o,b:bounds(o)}))
 for(const t of list.filter(t=>!old.has(t.o)).sort((p,q)=>P.area(p.b)-P.area(q.b))){
  const around=list.filter(q=>q!==t&&P.meet(q.b,t.b)).map(q=>q.b)
  if(around.length&&!P.carve(t.b,around).length)list.splice(list.indexOf(t),1)
 }
 return list.map(t=>t.o)
}
root.AtlasPlotEdges={read,box,rest,move,follow,support,close}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasPlotEdges
})(globalThis)
