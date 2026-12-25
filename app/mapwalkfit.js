// A sidewalk beside a surveyed street keeps clear of the houses. It is as wide
// as asked or, where they stand closer, as wide as fits. In front of a house
// at the kerb it is left out: `gaps` are such stretches, kept like the station
// of a crossing as fractions of the whole street.
globalThis.AtlasMapWalkFit=(()=>{
'use strict'
// Room left between the end of a walk and a house, the shortest stretch worth
// paving, what a gap costs against a wider walk, and measuring noise. In mm.
const margin=200,shortest=3000,cost=5000,eps=1
const box=points=>({points,...AtlasMapLayout.envelope(points)})
const close=(a,b)=>Math.abs(a.x-b.x)*2<a.w+b.w&&Math.abs(a.y-b.y)*2<a.h+b.h

const known=new WeakMap()
function houses(shapes,solids){
 if(!known.has(shapes))known.set(shapes,shapes.filter(s=>s.kind==='building').map(shape=>({shape,...box(shape.points)})))
 const own=known.get(shapes)
 return (solids?.gone?.size?own.filter(h=>!solids.gone.has(h.shape)):own).concat((solids||[]).map(box))
}
// The part of [0,1] where a line from f to g lies below a limit.
function below([f,g],limit){
 if(f>=limit&&g>=limit)return null
 if(f<limit&&g<limit)return [0,1]
 const t=(limit-f)/(g-f)
 return f<limit?[0,t]:[t,1]
}
function merge(list){
 const out=[]
 for(const [a,b] of list.sort((a,b)=>a[0]-b[0])){
  const last=out.at(-1)
  if(last&&a<=last[1])last[1]=Math.max(last[1],b)
  else out.push([a,b])
 }
 return out
}
// What is left of the stretch from a to b between closed ones.
function between(a,b,closed){
 const out=[]
 for(const [lo,hi] of closed){
  if(hi<=a||lo>=b)continue
  if(lo>a)out.push([a,lo])
  a=hi
 }
 if(a<b)out.push([a,b])
 return out
}

// Measure what stands beside one bank: along the street, and out from its
// kerb. A walk may run in under the next street, but not come out behind it.
function survey(shapes,index,sign,most,near){
 const road=shapes[index],half=road.widthMm/2,deep=half+most
 const {list,closed}=AtlasMapMarkings.segments(road.points)
 const area=AtlasMapLayout.envelope(road.points),blocks=near.slice(),walls=[],bends=[]
 area.w+=2*deep;area.h+=2*deep
 for(const [i,s] of shapes.entries())if(s.kind==='road'&&close(area,AtlasMapLayout.envelope(s.points)))
  for(const [k,{a,b,x,y}] of (i===index?list:AtlasMapMarkings.segments(s.points).list).entries()){
   const u=-y*s.widthMm/2,v=x*s.widthMm/2
   blocks.push({street:true,own:i===index?k:-1,...box([[a[0]+u,a[1]+v],[b[0]+u,b[1]+v],[b[0]-u,b[1]-v],[a[0]-u,a[1]-v]])})
  }
 let start=0
 for(const [k,{a,b,x,y,length}] of list.entries()){
  const nx=-sign*y,ny=sign*x
  const strip=AtlasMapLayout.envelope([a,b,[b[0]+nx*deep,b[1]+ny*deep],[a[0]+nx*deep,a[1]+ny*deep]])
  const local=([u,v])=>[(u-a[0])*nx+(v-a[1])*ny-half,(u-a[0])*x+(v-a[1])*y]
  for(const o of blocks)if(o.own!==k&&close(o,strip))for(const {top,bottom,left,right} of AtlasMapClearance.spans(o.points.map(local))){
   const lo=Math.max(0,top),hi=Math.min(length,bottom),at=e=>[AtlasMapClearance.xAt(e,lo),AtlasMapClearance.xAt(e,hi)]
   if(hi-lo>eps)walls.push({street:o.street,at:start+lo,size:hi-lo,near:at(left),far:at(right)})
  }
  start+=length
  const next=list[k+1]||(closed?list[0]:null)
  if(!next)continue
  const sin=x*next.y-y*next.x,cos=x*next.x+y*next.y
  // Inside a bend the two strips start at a miter. Outside it the paving
  // fans out around the corner.
  if(sign*sin>0)bends.push({at:start,miter:sign*sin/Math.max(1e-10,1+cos)})
  else if(sign*sin<-.02){
   const angle=Math.atan2(sin,cos),n=Math.max(2,Math.ceil(Math.abs(angle)*6))
   const arc=r=>Array.from({length:n+1},(_,j)=>{
    const c=Math.cos(angle*j/n),s=Math.sin(angle*j/n)
    return [b[0]+r*(c*nx-s*ny),b[1]+r*(s*nx+c*ny)]
   })
   bends.push({at:start,rings:w=>[arc(half).concat(arc(half+w).reverse())]})
  }
 }
 return {half,length:start,walls,bends,closed}
}
// The stretch that a wall takes from a walk of this width. Even a hair's breadth
// of a house counts, as it does for the check of the finished drawing.
function taken({street,at,size,near,far},w){
 const a=street?below(far,w-300):below(near,w-1e-3),b=a&&below(far.map(d=>-d),street?-50:-1e-3)
 if(!b)return null
 const lo=Math.max(a[0],b[0]),hi=Math.min(a[1],b[1])
 return hi>lo?[at+lo*size,at+hi*size]:null
}

// One bank. `mates` are banks that get the same walk in the same go, `barred`
// stretches where a house turned out to be in the way and `apart` those of
// another block. With `exact` the width is given. The answer has no walk if
// there is no room, and says how many places are lost to houses.
function fit(shapes,index,side,walk,{solids,joins=AtlasMapJoins.cached(shapes),mates,barred=[],apart=[],exact}={}){
 const least=AtlasGround.walkWidth.min,most=walk.walkWidthMm,sign=side==='left'?-1:1,road=shapes[index]
 const area=AtlasMapLayout.envelope(road.points),reach=road.widthMm+2*most
 area.w+=reach;area.h+=reach
 const near=houses(shapes,solids).filter(o=>close(area,o))
 const {half,length,walls,bends,closed}=survey(shapes,index,sign,most,near)
 const hit=AtlasMapClearance.prepare(near.map(({points})=>({kind:'building',points})))
 // The widest walk that still goes round a corner.
 function widest(rings){
  const free=w=>!rings(w).some(ring=>hit(ring))
  if(!near.length||free(most))return most
  if(exact||!free(least))return 0
  let lo=least,hi=most
  while(hi-lo>100){
   const mid=Math.round((lo+hi)/200)*100
   if(free(mid))lo=mid
   else hi=mid
  }
  return lo
 }
 const spots=bends.filter(b=>b.rings).map(b=>({cap:widest(b.rings),span:[b.at-eps,b.at+eps]}))
 for(const c of AtlasMapWalkArt.corners(shapes,index,side,joins)){
  const cap=widest(w=>{
   const value={...walk,walkWidthMm:w}
   return c.rings(value,mates?.has(c.other)?value:undefined)
  })
  spots.push({cap,span:[c.x,c.x+c.dir].sort((a,b)=>a-b)})
 }
 // Junctions and miters have no straight paving of their own.
 const at=[0],trims=[]
 for(const [i,p] of road.points.entries())if(i)at.push(at[i-1]+Math.hypot(p[0]-road.points[i-1][0],p[1]-road.points[i-1][1]))
 function trim(p,before,after){
  trims.push({lo:p-before,hi:p+after,at:p})
  if(closed&&p<=eps&&before)trims.push({lo:length-before,hi:length,at:length})
  if(closed&&p>=length-eps&&after)trims.push({lo:0,hi:after,at:0})
 }
 for(const [j,{before,after}] of joins.edges.get(index)?.[sign]||[])if(before+after>0)trim(at[j],before,after)
 function arrange(w){
  const stretch=list=>merge(list.filter(Boolean).map(([a,b])=>[a-margin,b+margin]))
  const built=stretch([...walls.filter(o=>!o.street).map(o=>taken(o,w)),...spots.map(s=>s.cap<w?s.span:null),...barred])
  const shut=merge([...built,...stretch([...walls.filter(o=>o.street).map(o=>taken(o,w)),...apart])].map(g=>[...g]))
  const zones=trims.concat(bends.filter(b=>b.miter).map(b=>({lo:b.at-b.miter*(half+w),hi:b.at+b.miter*(half+w),at:b.at})))
   .sort((a,b)=>a.lo-b.lo)
  const gaps=[]
  let open=0,a=0,from=0
  function run(b,to){
   if(b-a<=eps)return
   let start=from,any=false
   for(const [lo,hi] of between(a,b,shut)){
    // A crumb between two houses is no sidewalk.
    if(hi-lo<Math.min(shortest,b-a-eps))continue
    if(lo>a+eps)gaps.push([start,lo])
    start=hi;any=true;open+=hi-lo
   }
   if(!any||start<b-eps)gaps.push([start,to])
  }
  for(const z of zones){
   run(z.lo,z.at)
   if(z.hi>a){a=z.hi;from=z.at}
  }
  run(length,length)
  const list=merge(gaps)
  return {w,open,gaps:list,blocked:list.filter(([a,b])=>built.some(([lo,hi])=>lo<b&&hi>a)).length}
 }
 let best=arrange(most)
 const score=p=>(p.open-cost*p.gaps.length)*(p.w+3000)
 if(!exact&&best.gaps.length)for(let w=most-100;w>=least;w-=100){
  const plan=arrange(w)
  if(score(plan)>score(best)||!best.open)best=plan
 }
 if(!best.open)return {walk:null,blocked:Math.min(1,best.blocked)}
 const {gaps:old,...value}={...walk,walkWidthMm:best.w}
 const share=v=>Math.round(Math.max(0,Math.min(1,v/length))*1e6)/1e6
 const gaps=best.gaps.map(g=>g.map(share)).filter(([a,b])=>b>a)
 return {walk:gaps.length?{...value,gaps}:value,blocked:best.blocked}
}

// Where a street leaves at a sharp angle, the first stretch of kerb lies behind
// it and belongs to the next block.
function outside(road,side,site){
 const sign=side==='left'?-1:1,deep=road.widthMm/2+50,out=[]
 const inside=p=>AtlasMapShapes.contains(site.points,p)&&!site.holes?.some(h=>AtlasMapShapes.contains(h,p))
 let start=0
 for(const {a,x,y,length} of AtlasMapMarkings.segments(road.points).list){
  const n=Math.ceil(length/250),step=length/n
  for(let i=0;i<n;i++){
   const t=(i+.5)*step
   if(!inside([a[0]+x*t-sign*y*deep,a[1]+y*t+sign*x*deep]))out.push([start+i*step,start+(i+1)*step])
  }
  start+=length
 }
 return merge(out)
}

// Lay the same walk along several banks. Check the paving that comes out of it,
// round the corners too, and shut what still touches a house.
function lay(shapes,banks,value,options={}){
 const joins=AtlasMapJoins.cached(shapes),next=shapes.slice(),mates=new Set(banks.map(b=>b.index+b.key))
 const hit=AtlasMapClearance.prepare(houses(shapes,options.solids).map(({points})=>({kind:'building',points})),s=>s.points)
 const plans=banks.map(bank=>({bank,barred:[],apart:bank.site?outside(shapes[bank.index],bank.key,bank.site):[]}))
 // A walk that is there already keeps its width. Only its gaps are measured anew.
 function set(plan,from,mates){
  const {bank:{index,key,own},barred,apart}=plan
  Object.assign(plan,from?fit(from,index,key,own||value,{solids:options.solids,joins,mates,barred,apart,exact:!!own||options.exact}):{walk:null,blocked:1})
  const {walks,...road}=next[index],{[key]:old,...rest}=walks||{}
  if(plan.walk)rest[key]=plan.walk
  next[index]=Object.keys(rest).length?{...road,walks:rest}:road
 }
 function touches({bank:{index,key},walk,barred}){
  const road=next[index],length=AtlasMapEdits.frame(road).lengthMm
  const range=points=>{
   const at=points.map(p=>AtlasMapFittings.nearest(road,p).at*length)
   return [Math.min(...at),Math.max(...at)]
  }
  let bad=false
  for(const ring of walk?AtlasMapWalkArt.footprints(next,index,key,walk,joins):[]){
   const house=hit(ring)
   if(!house)continue
   const [a,b]=range(ring),[c,d]=range(house),lo=Math.max(a,c),hi=Math.min(b,d)
   barred.push(lo<hi?[lo,hi]:[a,b+eps])
   bad=true
  }
  return bad
 }
 let open=plans
 for(let round=0;open.length&&round<4;round++){
  for(const plan of open)set(plan,shapes,mates)
  open=plans.filter(touches)
 }
 for(const plan of open)set(plan)
 // A side can fail only for the corner it would have shared.
 for(const plan of plans)if(!plan.walk){
  set(plan,next)
  if(touches(plan))set(plan)
 }
 return {shapes:next,plans}
}
// A street that moved, bent or got another width passes the houses at other
// places, so what its walks leave out is measured anew. A walk that was clear
// before stays clear, one that already ran into a house is left as it is.
// `lost` counts the walks with more to leave out, `blocked` those with houses.
function renew(before,next,solids){
 const same=(a,b)=>a===b||a.length===b.length&&a.every((p,i)=>p[0]===b[i][0]&&p[1]===b[i][1])
 let out=next,lost=0,blocked=0
 // Taking a shape away moves nothing.
 if(next.length>=before.length)for(const [index,road] of next.entries()){
  const old=before[index]
  if(!road.walks||old&&road.widthMm===old.widthMm&&same(road.points,old.points))continue
  for(const key of ['left','right']){
   const own=road.walks[key]
   if(!own)continue
   const measure=(shapes,own)=>lay(shapes,[{index,key,own}],own,{solids})
   if(!own.gaps&&(!old?.walks?.[key]||measure(before,old.walks[key]).plans[0].blocked))continue
   const {shapes,plans:[{walk,blocked:n}]}=measure(out,own)
   if(!walk||!walk.gaps&&!own.gaps)continue
   out=shapes
   if((walk.gaps?.length||0)>(own.gaps?.length||0)){lost++;if(n)blocked++}
  }
 }
 return {shapes:out,lost,blocked}
}
return {fit,lay,renew}
})()
