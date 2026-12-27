// A sidewalk follows the hand as a strip of 3 m cells. It lies against the
// kerbs beside it, joins the walks at its ends and leaves out what already
// stands there. A lot, like a sidewalk in area mode, fills a rectangle.
// plan() only returns tiles, so the preview and the result are the same.
(function(root){
'use strict'
const PAVING='sidewalk.paving',ROAD='road.straight',HUB='road.intersection.four_way'
const STEP=3000,HALF=STEP/2,SHORT=1800,MIN=100,EPS=1,LIMIT=3000,PARTS=10000
// Less ground than NEAR between a strip and a kerb is a slip, not a plan. All
// other neighbours pull only as far as the hand stays on the strip. A stroke
// on the asphalt belongs to the kerb that is no farther away than ROADWAY.
const NEAR=2500,REACH=1500,FAR=2250,ROADWAY=4000
// How far an edge moves to end in one line with a neighbour.
const LEVEL=1000
const axis=o=>o.rotation%180?1:0
// Along u from lo to hi, across it from c to d.
const rect=(u,lo,hi,c,d)=>u?[c,lo,d,hi]:[lo,c,hi,d]
const whole=p=>[Math.round(p[0]),Math.round(p[1])]
const meet=(a,b)=>Math.min(a[2],b[2])-Math.max(a[0],b[0])>EPS&&Math.min(a[3],b[3])-Math.max(a[1],b[1])>EPS

function start(objects,first,point,{snap=true,slack=0,step=100,area=false,corners=[],bends=[]}={}){
 const rules=root.AtlasConstraints,z=first.position[2],site=first.options?.site===true
 const tile={...first,options:{...first.options,repeat:1}},p=whole(point)
 delete tile.instanceId
 const state={tile,z,site,area:area||site,snap,slack,step,path:[p],point:p,last:null,
  streets:[],decks:[],walks:[],lots:[],solids:[],waters:[],ground:[],corners:corners.filter(c=>c.z===z),bends:bends.filter(c=>c.z===z),
  room:LIMIT-objects.length,parts:PARTS-(site?rules.partCount(objects):0)}
 for(const o of objects){
  const b=rules.bounds(o),id=o.instanceId
  // A walk goes through a mountain, a lot ends at it.
  if(rules.isMountain(o)&&!site&&!o.options?.mapAngleDeg)continue
  if(rules.isBuilding(o)){
   // A house turned to a street of an imported map has no upright footprint.
   const test=o.options?.mapAngleDeg&&(box=>rules.overlapArea(o,{position:[0,0,0]},undefined,box)>EPS)
   const ring=test?rules.footprint(o):[[b[0],b[1]],[b[2],b[3]]]
   state.solids.push({id,test,hill:rules.isMountain(o),b:[0,1].map(i=>Math.min(...ring.map(q=>q[i]))).concat([0,1].map(i=>Math.max(...ring.map(q=>q[i]))))})
  }else if(Math.abs((o.position[2]||0)-z)>10)continue
  else if(o.code==='water.stream')state.waters.push({id,b,o})
  else if(o.code===ROAD){
   state.decks.push({u:axis(o),b})
  }else if(o.code===PAVING)(o.options?.site?state.lots:state.walks).push({id,b,o})
  else if(o.code===HUB||['sidewalk.driveway','sidewalk.corner_cut'].includes(o.code))state.solids.push({id,b})
  else if(o.code.startsWith('road.intersection.')){
   // These sets have no single footprint. Take the actual approaches.
   for(const b of rules.pieces(o))state.solids.push({id,b})
  }else if(o.code==='road.curve')state.solids.push({id,b,test:box=>rules.occupied(o,box)>.001})
  else if(o.code.startsWith('road.')&&!/^road\.(lane|island)/.test(o.code))state.solids.push({id,b})
 }
 // An island out on its own keeps its ground. On a street no walk comes to it.
 if(!site)for(const o of objects)if((o.code==='road.island'||o.code==='crossing.refuge')&&!o.options?.mount&&Math.abs((o.position[2]||0)-z)<=10){
  for(const box of rules.pieces(o))for(const b of root.AtlasPlots.carve(box,state.decks.map(d=>d.b)))state.solids.push({id:o.instanceId,b})
 }
 state.streets=joined(state.decks)
 if(state.waters.length&&!site)state.ground=objects.filter(root.AtlasPlots.covers)
 if(!state.area)adopt(state)
 return state
}
// Runs that continue one another in one line are a single street.
function joined(decks){
 const rows=[],lanes=decks.map(({u,b})=>({u,n:(b[1-u]+b[3-u])/2,h:(b[3-u]-b[1-u])/2,lo:b[u],hi:b[u+2]}))
 for(const r of lanes.sort((a,b)=>a.u-b.u||a.n-b.n||a.h-b.h||a.lo-b.lo)){
  const prev=rows.at(-1)
  if(prev&&prev.u===r.u&&prev.n===r.n&&prev.h===r.h&&r.lo<=prev.hi+EPS)prev.hi=Math.max(prev.hi,r.hi)
  else rows.push(r)
 }
 return rows
}
// A stroke that starts on a walk or just past its end can go on in its row.
function adopt(state){
 const p=state.path[0]
 const host=state.walks.map(({b,o})=>{
  const u=axis(o),v=1-u
  return {o,u,d:p[v]>=b[v]&&p[v]<=b[v+2]?Math.max(b[u]-p[u],p[u]-b[u+2],0):Infinity}
 }).filter(h=>h.d<=(state.snap?REACH:0)).sort((a,b)=>a.d-b.d)[0]
 if(!host)return
 const {o,u}=host,{lengthMm,walkWidthMm=STEP}=o.options
 state.host={u,n:lengthMm?null:o.position[1-u],width:lengthMm?STEP:walkWidthMm}
}
function extend(state,point){
 const p=state.point=whole(point),[x,y]=state.path.at(-1)
 if(Math.hypot(p[0]-x,p[1]-y)<Math.max(100,state.slack/6))return
 state.path.push(p)
 if(state.path.length>600)state.path=root.AtlasStrokePath.simplify(state.path,150)
}

// The street or walk that a point lies beside. Near a corner there are two of
// them and the drawing itself has to decide.
function facing(state,[x,y]){
 let found=null
 for(const r of state.snap?state.streets:[]){
  const along=r.u?y:x,off=Math.abs((r.u?x:y)-r.n)-r.h
  if(off>HALF+NEAR||off<-HALF||along<r.lo-HALF||along>r.hi+HALF)continue
  if(found!==null&&found!==r.u)return null
  found=r.u
 }
 return found
}
// A freehand path as legs along the plan axes. A stroke that never left its
// first cell is a click and only takes the direction of its surroundings.
// It is as wide as the walk that it continues, but not as one it leaves.
function trace(state){
 const {host}=state,own=state.tile.options.walkWidthMm||null
 let legs=route(state,state.width=own??host?.width??STEP)
 if(!own&&host&&legs[0].u!==host.u&&state.width!==STEP)legs=route(state,state.width=STEP)
 return legs
}
function route(state,width){
 const {path,point,slack}=state,p=path[0]
 const lead=facing(state,p)??(state.snap?state.host?.u:null)??null
 const far=Math.max(...path.concat([point]).map(q=>Math.max(Math.abs(q[0]-p[0]),Math.abs(q[1]-p[1]))))
 if(far<HALF){
  const u=lead??(state.snap?[0,1].find(u=>slot(state,u,p[u]-HALF,p[u]+HALF,p[1-u],width)):null)??axis(state.tile)
  return [{u,n:p[1-u],a:p[u],b:p[u],dir:1,click:true}]
 }
 const points=path.at(-1).every((n,i)=>n===point[i])?path:path.concat([point])
 // A stroke that comes back to its own start goes round a block.
 const close=state.snap?HALF+NEAR:0
 state.last=root.AtlasStrokePath.route(points,{width,slack,lead,arrive:facing(state,point),last:state.last,close})
 return state.last.map(leg=>({...leg,dir:Math.sign(leg.b-leg.a)||1}))
}

// Everything a strip could lie against or run into, as intervals on both axes.
const spans=(rows,u)=>rows.map(({b})=>({lo:b[u],hi:b[u+2],c:b[1-u],d:b[3-u]}))
const overlap=(r,lo,hi)=>Math.min(hi,r.hi)-Math.max(lo,r.lo)
// Walks side by side read as one surface: only its outer edges matter.
function surfaces(rows){
 const out=[]
 for(const {c,d} of rows.sort((a,b)=>a.c-b.c)){
  const prev=out.at(-1)
  if(prev&&c<=prev.d+EPS)prev.d=Math.max(prev.d,d)
  else out.push({c,d})
 }
 return out
}

// The gap that a line runs in, between a walk and the next walk, lot or house.
// It is filled from side to side if it is narrower than a strip.
function slot(state,u,lo,hi,n,width){
 const most=Math.min((hi-lo)/2,STEP),beside=rows=>surfaces(spans(rows,u).filter(r=>overlap(r,lo,hi)>=most))
 const walks=beside(state.walks),walls=walks.concat(beside(state.lots),beside(state.solids))
 if(walls.some(r=>r.c<n&&r.d>n))return null
 const c=Math.max(...walls.filter(r=>r.d<=n).map(r=>r.d)),d=Math.min(...walls.filter(r=>r.c>=n).map(r=>r.c))
 if(!(d-c>=MIN&&d-c<width)||!walks.some(r=>r.d===c||r.c===d))return null
 return state.streets.some(r=>r.u===u&&overlap(r,lo,hi)>EPS&&r.n-r.h<d-EPS&&r.n+r.h>c+EPS)?null:{n:(c+d)/2,w:d-c}
}
// Where a leg lies across its direction. The kerb beside it comes first, then
// a neighbour that it continues or touches, then the grid. On a coarse grid the
// middle of the strip lies on it, like everything else that the hand sets down.
function across(state,leg,walks,before){
 const {u,n,a,b}=leg,{snap,step,width:W}=state,h=W/2
 const lo=Math.min(a,b)-HALF,hi=Math.max(a,b)+HALF,half=Math.min((hi-lo)/2,2*W)
 const streets=state.streets.filter(r=>r.u===u&&overlap(r,lo,hi)>EPS)
 const close=rows=>rows.filter(r=>overlap(r,lo-NEAR,hi+NEAR)>0&&r.c<n+W+NEAR&&r.d>n-W-NEAR)
 const paved=close(spans(walks,u)),blocks=surfaces(paved.slice())
 const lots=surfaces(close(spans(state.lots,u)).filter(r=>overlap(r,lo,hi)>half/2))
 const solids=spans(state.solids,u).filter(r=>overlap(r,lo,hi)>EPS)
 // The walks that this leg leaves or reaches.
 const corners=[a,b].map(x=>surfaces(paved.filter(r=>r.lo-REACH<=x&&r.hi+REACH>=x)))
 // The first point fixes a straight strip. Judge the side of a street by the
 // whole line, because a hand often starts or ends on the asphalt.
 const line=state.path.filter(q=>q[u]>=lo&&q[u]<=hi&&Math.abs(q[1-u]-n)<=2*Math.max(h,state.slack))
 const mean=leg.click||!line.length?n:line.reduce((sum,q)=>sum+q[1-u],0)/line.length
 const gap=snap&&slot(state,u,lo,hi,mean,W)
 if(gap)return {...gap,fixed:true}
 function cost(at,edge,side,kerb){
  let sum=0
  for(const r of streets){
   const room=Math.abs(at-r.n)-r.h-h,over=overlap(r,lo,hi)
   if(room<-EPS)sum+=over>=half?1e6:over/2
   else if(snap&&over>=half&&room>EPS&&room<NEAR){
    const s=Math.sign(at-r.n),edges=[r.n+s*r.h,at-s*h].sort((x,y)=>x-y)
    if(!blocks.some(({c,d})=>c<=edges[0]+EPS&&d>=edges[1]-EPS))sum+=NEAR
   }
  }
  for(const r of solids)if(r.c<at+h-EPS&&r.d>at-h+EPS)sum+=1e5*overlap(r,lo,hi)/(hi-lo)
  if(!snap)return sum
  for(const {c,d} of blocks){
   if(c<=at-h+EPS&&d>=at+h-EPS)continue
   const gap=Math.max(c-at-h,at-h-d)
   // An older walk that keeps off the kerb leaves a gap that can be closed.
   if(gap<-EPS&&side*((side>0?c:d)-edge)>=MIN)continue
   sum+=gap<-EPS?1e4:gap>EPS&&gap<REACH?REACH:0
  }
  // A corner looks right at the very end of the other walk, not a cell before.
  if(!kerb)for(const {c,d} of corners.flat())if(c<at+h-EPS&&d>at-h+EPS)for(const rest of [at-h-c,d-at-h])
   if(rest>EPS&&rest<=STEP+EPS)sum+=rest<STEP-EPS?FAR:REACH
  for(const {c,d} of lots)for(const edge of [c,d]){
   const gap=Math.min(Math.abs(edge-at-h),Math.abs(edge-at+h))
   if(gap>EPS&&gap<REACH)sum+=REACH*.6
  }
  return sum
 }
 const free=snap?Math.round(n/step)*step:n
 // Of two equal places the one that holds on to something wins.
 const spots=[{at:free,cost:Math.abs(free-n)+cost(free)+1}]
 const offer=(at,far,limit,edge,side,kerb)=>{
  if(far>limit)return
  spots.push({at,edge,side,fixed:true,cost:far+cost(at,edge,side,kerb)-(before!==undefined&&Math.abs(before-at)<=EPS?300:0)})
 }
 if(snap||spots[0].cost>=1e5){
  for(const r of streets){
   if(overlap(r,lo,hi)<half)continue
   for(const side of [-1,1]){
    const edge=r.n+side*r.h,at=edge+side*h
    const inside=side*(edge-n),far=Math.min(Math.abs(at-n),Math.abs(at-mean))
    offer(at,far,inside>0?ROADWAY+h:NEAR,edge,side,true)
   }
  }
  for(const r of solids)for(const [edge,side] of [[r.c,-1],[r.d,1]])offer(edge+side*h,Math.abs(edge+side*h-n),h,edge,side)
 }
 if(snap)for(const [rows,limit] of [[paved,FAR],[lots,REACH]])for(const r of rows)for(const [edge,side] of [[r.c,-1],[r.d,1]]){
  offer(edge+side*h,Math.abs(edge+side*h-n),limit,edge,side)
  offer(edge-side*h,Math.abs(edge-side*h-n),limit)
 }
 // Pressed on a walk, the stroke goes on in its row, however wide that is.
 if(snap&&leg.first&&state.host?.u===u&&state.host.width===W&&state.host.n!==null)offer(state.host.n,0,0)
 const best=spots.reduce((x,y)=>y.cost<x.cost?y:x)
 // Between a kerb and a house, or a lot, there may be room for less than 3 m.
 let w=W
 if(best.edge!==undefined){
  const {edge,side}=best
  for(const [rows,exact] of [[solids,false],[lots.map(r=>({...r,lo,hi})),true]])for(const r of rows){
   const depth=side*((side>0?r.c:r.d)-edge)
   if(depth<SHORT||depth>=w||overlap(r,lo,hi)<half/2||exact&&depth%100)continue
   w=Math.floor(depth/100)*100
  }
  if(w!==W)best.at=edge+side*w/2
 }
 return {n:best.at,w,fixed:!!best.fixed}
}

// What stands on a strip. A street that crosses it cuts it from kerb to kerb.
// Walks are judged together: next to each other they may cover it completely.
function blocks(state,{u,n,w},walks){
 const c=n-w/2,d=n+w/2,rows=[]
 const on=r=>r.c<d-EPS&&r.d>c+EPS,paved=spans(walks,u).filter(on)
 const cuts=[...new Set(paved.flatMap(r=>[r.lo,r.hi]))].sort((a,b)=>a-b)
 for(let i=1;i<cuts.length;i++){
  const lo=cuts[i-1],hi=cuts[i],here=surfaces(paved.filter(r=>r.lo<=lo&&r.hi>=hi))
  if(hi-lo<=EPS||!here.length)continue
  const row={lo,hi,c:Math.max(c,here[0].c),d:Math.min(d,here.at(-1).d),kind:'walk'},prev=rows.at(-1)
  row.part=here.length>1||row.c>c+EPS||row.d<d-EPS
  if(prev&&prev.hi>=lo-EPS&&prev.part===row.part&&prev.c===row.c&&prev.d===row.d)prev.hi=hi
  else rows.push(row)
 }
 for(const [i,r] of spans(state.solids,u).entries())if(on(r)&&!state.solids[i].test)rows.push({...r,kind:'solid',id:state.solids[i].id})
 for(const {b} of state.decks)if(b[1-u]<d-EPS&&b[3-u]>c+EPS)rows.push({lo:b[u],hi:b[u+2],kind:'street'})
 return rows
}

// One end of the stroke. It stops at the first thing the hand has not passed,
// closes a small gap to it, and covers the whole corner beside another walk.
function tip(state,run,rows,hand,out,walks){
 const {u,n,w}=run,{snap,step}=state,end=hand+out*HALF
 let stop,crossed,hole=false
 for(const r of rows){
  const face=out>0?r.lo:r.hi,back=out>0?r.hi:r.lo,passed=out*(hand-back)
  // Beside a walk that covers only a part of the strip there is still work,
  // as far as that walk goes.
  if(r.part){
   if(passed<=0&&out*(hand-face)>=0&&out*(end-back)>0&&(stop===undefined||out*(back-stop)<0))stop=back
   continue
  }
  if(passed>=0){
   if(r.kind==='walk'&&passed<1000&&snap&&!run.click&&(crossed===undefined||out*(face-crossed)<0))crossed=face
   continue
  }
  if(out*(face-hand)>HALF+(snap?r.kind==='solid'?REACH:NEAR:-EPS))continue
  if(stop===undefined||out*(face-stop)<0){stop=face;hole=r.kind==='walk'}
 }
 // A walk that the hand has only just crossed is where the strip should end,
 // unless a hole up to the next walk is left to fill.
 if(crossed!==undefined&&!hole)return {at:crossed,fixed:true}
 if(snap&&!run.click){
  // Two walks that touch at a corner only would leave a notch.
  const side=spans(walks,u).filter(r=>Math.abs(r.d-n+w/2)<=EPS||Math.abs(r.c-n-w/2)<=EPS).sort((a,b)=>out*(a.lo-b.lo))
  for(const r of side){
   let [face,back]=out>0?[r.lo,r.hi]:[r.hi,r.lo]
   for(const q of side)if(Math.abs((out>0?q.lo:q.hi)-back)<=EPS)back=out>0?q.hi:q.lo
   if(side.some(q=>q!==r&&Math.abs((out>0?q.hi:q.lo)-face)<=EPS))continue
   if(Math.abs(back-face)>2*STEP||out*(face-end)>NEAR||out*(end-back)>=FAR)continue
   if(stop===undefined||out*(back-stop)<0)return {at:back,fixed:true}
  }
 }
 if(stop!==undefined)return {at:stop,fixed:true}
 if(!snap)return {at:end}
 // Start level with the street or the row beside the strip.
 const ends=state.streets.filter(r=>r.u===u&&Math.abs(Math.abs(r.n-n)-r.h-w/2)<=EPS).concat(
  spans(walks,u).filter(r=>Math.abs(r.d-n+w/2)<=EPS||Math.abs(r.c-n-w/2)<=EPS)).map(r=>out>0?r.hi:r.lo)
 const level=ends.filter(x=>Math.abs(x-end)<=REACH&&out*(x-hand)>=0).sort((a,b)=>Math.abs(a-end)-Math.abs(b-end))[0]
 return {at:level??Math.round(hand/step)*step+out*HALF}
}

// Lengths of the cells between two given ends. The last one takes the rest.
function shares(span){
 const list=[]
 for(let left=Math.max(1,Math.floor((span+STEP-SHORT)/STEP));left>0;left--){
  const size=left>1?Math.min(STEP,span-(left-1)*SHORT):span
  list.push(size)
  span-=size
 }
 return list
}
// Fill what is free between `from` and `to`. An open end moves to whole cells.
// A cell is at least 1.8 m wide, so the cells of a narrow gap lie across it.
function fill(run,rows){
 const {dir}=run,at=x=>dir*x,cells=[],c=run.n-run.w/2,d=run.n+run.w/2,thin=run.w<SHORT
 const cuts=rows.map(r=>dir>0?[r.lo,r.hi]:[-r.hi,-r.lo]).sort((a,b)=>a[0]-b[0])
 let x=at(run.from),bound=run.start,behind=-Infinity
 const end=at(run.to),pieces=[]
 for(const [lo,hi] of cuts.concat([[Infinity,Infinity]])){
  if(hi<=x){behind=Math.max(behind,hi);continue}
  const stop=Math.min(lo,end)
  if(stop-x>EPS)pieces.push({x,y:stop,start:bound,end:stop<end-EPS||run.end,least:bound?x:behind,limit:lo})
  x=Math.max(x,hi)
  bound=true
  if(x>=end-EPS)break
 }
 for(let {x,y,start,end,least,limit} of pieces){
  if(!start||!end){
   const size=STEP*Math.max(1,Math.round((y-x)/STEP))
   if(end)x=Math.max(least,y-size)
   else if(x+size<=limit+EPS)y=x+size
   else y=limit
  }
  if(y-x<(thin?SHORT:MIN))continue
  for(const size of shares(y-x)){
   const lo=dir>0?x:-x-size,hi=lo+size
   cells.push(thin?{u:1-run.u,lo:c,hi:d,c:lo,d:hi,size}:{u:run.u,lo,hi,c,d,size})
   x+=size
  }
 }
 return cells
}
// A walk that covers only a part of the strip leaves the rest open. It is
// filled between that walk and the kerb or walk on the other side.
function leftovers(state,run,rows,walks,lo,hi){
 const {u,n,w}=run,c=n-w/2,d=n+w/2,strips=[]
 const sides=state.streets.filter(r=>r.u===u).map(r=>({lo:r.lo,hi:r.hi,c:r.n-r.h,d:r.n+r.h})).concat(spans(walks,u))
 const closed=(edge,a,b)=>sides.filter(r=>Math.abs(r.c-edge)<=EPS||Math.abs(r.d-edge)<=EPS)
  .sort((r,s)=>r.lo-s.lo).reduce((x,r)=>r.lo<=x+EPS?Math.max(x,r.hi):x,a)>=b-EPS
 for(const r of rows.filter(r=>r.part)){
  // Whole cells beside the walk, as far as the stroke went along it.
  const from=Math.max(r.lo,r.lo+STEP*Math.round((lo-r.lo)/STEP)),to=Math.min(r.hi,r.hi-STEP*Math.round((r.hi-hi)/STEP))
  if(to-from>EPS)for(const [a,b,edge] of [[c,r.c,c],[r.d,d,d]])
   if(b-a>=MIN&&closed(edge,from,to))strips.push({a,b,lo:from,hi:to})
 }
 return strips.flatMap(({a,b,lo,hi})=>{
  const part={u,n:(a+b)/2,w:b-a,dir:1,from:lo,to:hi,start:true,end:true}
  return fill(part,blocks(state,part,walks))
 })
}

// The first or last cell can lie beside the end of another strip, such as at the
// corner where a loop closes. Less than a cell between them is filled as well.
function seam(state,cell,laid){
 const u=cell.u,v=1-u,b=box(cell),low=Math.min(...laid.map(c=>c.lo)),high=Math.max(...laid.map(c=>c.hi))
 for(const w of state.walks){
  const lo=Math.max(low,w.b[u]),hi=Math.min(high,w.b[u+2]),right=w.b[v]>=b[v+2]
  const from=right?b[v+2]:w.b[v+2],to=right?w.b[v]:b[v]
  if(axis(w.o)!==v||Math.min(hi,b[u+2])-Math.max(lo,b[u])<=EPS||hi-lo<SHORT||to-from<MIN||to-from>=SHORT||
   !free(state,rect(u,lo,hi,from,to)))continue
  return {u:v,lo:from,hi:to,c:lo,d:hi,size:to-from}
 }
}

// The rounded asphalt of a junction reaches past the first row. It hides some
// cells altogether, and its 300 mm kerb needs cells behind the row.
const box=c=>rect(c.u,c.lo,c.hi,c.c,c.d)
// Distances from the corner of two kerbs into the pavement between them.
const local=(q,b)=>[0,1].map(i=>{
 const s=i?q.sy:q.sx,x=i?q.y:q.x
 return s>0?[b[i]-x,b[i+2]-x]:[x-b[i+2],x-b[i]]
})
const beyond=({r},b,d)=>Math.hypot(Math.max(0,r-b),Math.max(0,r-d))>=r
const hidden=(state,cell)=>state.corners.some(q=>{
 const [u,v]=local(q,box(cell))
 return u[0]>=-EPS&&v[0]>=-EPS&&beyond(q,u[1],v[1])
})
function returns(state,cells){
 const kept=cells.filter(cell=>!hidden(state,cell))
 for(const q of state.corners)for(const cell of cells){
  const at=local(q,box(cell))
  for(const u of [0,1]){
   const [from,to]=at[u],[kerb,W]=at[1-u]
   if(Math.abs(kerb)>EPS||W<SHORT||to<W||from>=q.r)continue
   for(let a=W;a<Math.min(to,q.r);a+=STEP)for(let b=W;b<q.r;b+=STEP){
    if(a+STEP<=from+EPS||Math.hypot(q.r-a,q.r-b)<=q.r-300||beyond(q,a+STEP,b+STEP))continue
    const [x,y]=(u?[b,a]:[a,b]).map((d,i)=>(i?q.y:q.x)+(i?q.sy:q.sx)*d)
    const lip=[Math.min(x,x+q.sx*STEP),Math.min(y,y+q.sy*STEP),Math.max(x,x+q.sx*STEP),Math.max(y,y+q.sy*STEP)]
    if(kept.some(c=>meet(box(c),lip))||!free(state,lip))continue
    kept.push({u:cell.u,size:STEP,lo:lip[cell.u],hi:lip[cell.u+2],c:lip[1-cell.u],d:lip[3-cell.u]})
   }
  }
 }
 return kept
}
const free=(state,box)=>!state.walks.concat(state.decks).some(r=>meet(r.b,box))&&
 !state.solids.some(r=>meet(r.b,box)&&(!r.test||r.test(box)))

// Outside a bend there is bare ground below the square ends of the two streets. This
// is the bend whose bare ground lies at a point.
function nook({bends},[x,y]){
 return bends.find(c=>root.AtlasBendWalks.outside([x,y],[c])&&
  !(c.paved&&Math.abs(c.x+c.sx*c.a-x)<=c.paved.reach[0]&&Math.abs(c.y+c.sy*c.b-y)<=c.paved.reach[1]))
}
// A lot has that ground itself, in strips that may run on below the asphalt. A walk
// lies along both streets and round their corner, and with it comes what is between.
// What the hand drew out from there, or back to it, begins at the kerb.
function around(state,c,width=STEP,box=null){
 const at=(u,v,U,V)=>{
  const x=[u,U].map(n=>c.x+c.sx*n),y=[v,V].map(n=>c.y+c.sy*n)
  return [Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)]
 }
 if(!state.site)return [at(c.a,c.b,c.a+width,c.b+width),at(0,c.b,c.a,c.b+width),at(c.a,0,c.a+width,c.b)]
 const u=Math.min(Math.floor(c.a*Math.SQRT1_2),c.a-SHORT),v=Math.min(Math.floor(c.b*Math.SQRT1_2),c.b-SHORT)
 if(box){box[c.sx>0?0:2]=c.x+c.sx*u;box[c.sy>0?1:3]=c.y+c.sy*v}
 return [at(0,v,c.a,c.b),at(u,0,c.a,v)]
}

function strip(state){
 const legs=trace(state),runs=[],cells=[],skipped=[],walks=state.walks.slice()
 const corner=legs[0].click&&nook(state,state.path[0])
 if(corner){
  const laid=pave(state,around(state,corner,state.width))
  return {...laid,length:laid.cells.reduce((sum,c)=>sum+c.size,0),width:state.width}
 }
 const spots=state.spots||[]
 let covered=false,asphalt=false
 state.spots=[]
 // What the strip leaves out between lo and hi.
 function report(run,rows,lo,hi){
  for(const r of rows){
   const from=Math.max(r.lo,lo),to=Math.min(r.hi,hi)
   if(to-from<=EPS)continue
   if(r.kind==='solid'&&to-from>300)skipped.push({id:r.id,box:rect(run.u,from,to,run.n-run.w/2,run.n+run.w/2)})
   covered||=r.kind==='walk'
   asphalt||=r.kind==='street'
  }
 }
 function settle(run){
  const rows=run.rows=run.rows||blocks(state,run,walks)
  const lo=Math.min(run.from,run.to),hi=Math.max(run.from,run.to)
  const laid=fill(run,rows)
  const added=laid.concat(leftovers(state,run,rows,walks,lo,hi)).filter(cell=>{
   const at=box(cell),hit=state.solids.find(r=>r.test&&meet(r.b,at)&&r.test(at))
   if(hit)skipped.push({id:hit.id,box:at})
   return !hit
  })
  report(run,rows,Math.min(lo,run.a,run.b),Math.max(hi,run.a,run.b))
  if(state.snap&&!run.click)for(const end of [run.first&&laid[0],run.last&&laid.at(-1)]){
   const gap=added.includes(end)&&seam(state,end,laid)
   if(gap&&!added.some(c=>meet(box(c),box(gap))))added.push(gap)
  }
  cells.push(...added)
  // Later legs of the same stroke meet this one like any other walk.
  for(const c of added)walks.push({b:box(c)})
 }
 for(const [i,leg] of legs.entries()){
  leg.first=!i
  const known=walks.length,prev=runs.at(-1),run={...leg,...across(state,leg,walks,spots[i])}
  if(prev){
   // Off the kerbs all turns stay on the 3 m grid of the first cell.
   if(!run.fixed)run.n=prev.from+prev.dir*(STEP*Math.max(1,Math.round((prev.dir*(run.n-prev.from)+run.w/2)/STEP))-run.w/2)
   prev.to=run.n+prev.dir*run.w/2
   prev.end=true
   if(prev.dir*(prev.to-prev.from)>EPS||!prev.start)settle(prev)
   run.from=prev.n+run.dir*prev.w/2
   run.start=true
  }
  if(!prev||i===legs.length-1)run.rows=blocks(state,run,walks)
  if(!prev&&!run.click){
   const {at,fixed}=tip(state,run,run.rows,run.a,-run.dir,walks)
   run.from=at
   run.start=!!fixed
  }
  state.spots.push(run.fixed?run.n:undefined)
  runs.push(run)
  if(known!==walks.length)run.rows=null
 }
 const last=runs.at(-1)
 last.last=true
 last.rows??=blocks(state,last,walks)
 if(last.click)single(state,last,walks)
 else{
  const {at,fixed}=tip(state,last,last.rows,last.b,last.dir,walks)
  last.to=at
  last.end=!!fixed
 }
 if(last.from!==undefined&&last.dir*(last.to-last.from)>EPS)settle(last)
 else report(last,last.rows,Math.min(last.a,last.b)-HALF,Math.max(last.a,last.b)+HALF)
 const kept=returns(state,cells)
 asphalt||=kept.length<cells.length
 return {cells:kept,skipped,covered,asphalt,length:kept.reduce((sum,c)=>sum+c.size,0),width:runs[0].w}
}
// A click fills the cell under the hand, moved against what is beside it. In a
// gap that is only a little wider or narrower than a cell it fills the gap.
function single(state,run,walks){
 const low=tip(state,run,run.rows,run.a,-1,walks),high=tip(state,run,run.rows,run.a,1,walks)
 const near=t=>t.fixed&&Math.abs(Math.abs(t.at-run.a)-HALF)<=REACH
 if(low.fixed&&high.fixed&&high.at<low.at){
  // The press itself is on something. Only a kerb close by lets it step aside.
  const inside=run.rows.find(r=>r.lo<=run.a&&r.hi>=run.a)
  if(inside?.kind!=='street'||!state.snap)return
  const side=run.a-inside.lo<inside.hi-run.a?-1:1,face=side<0?inside.lo:inside.hi
  if(Math.abs(face-run.a)>REACH)return
  Object.assign(run,side<0?{from:face-STEP,to:face}:{from:face,to:face+STEP},{start:true,end:true})
  return
 }
 const room=high.at-low.at
 if(near(low)&&near(high)&&room<STEP+SHORT||low.fixed&&high.fixed&&room<STEP)Object.assign(run,{from:low.at,to:high.at})
 else if(near(low)&&(!near(high)||run.a-low.at<=high.at-run.a))Object.assign(run,{from:low.at,to:low.at+STEP})
 else if(near(high))Object.assign(run,{from:high.at-STEP,to:high.at})
 else Object.assign(run,{from:low.fixed?run.a-HALF:low.at,to:(low.fixed?run.a-HALF:low.at)+STEP})
 run.start=run.end=true
}

// Whether a side of a walk or a lot is an edge from lo to hi. The joint to the next
// strip of the same walk or lot is none, only what is left free beside that.
function edge(r,list,k,lo,hi){
 const {b,o}=r,j=1-k%2,{site,pavingGroup}=o.options,from=Math.max(lo,b[j]),to=Math.min(hi,b[j+2])
 if(to-from<=EPS)return root.AtlasPlots.ends(r,list,k)
 const next=list.filter(q=>q!==r&&Math.abs(q.b[(k+2)%4]-b[k])<=EPS&&(!site||pavingGroup&&q.o.options.pavingGroup===pavingGroup))
 return to-from-next.reduce((n,q)=>n+Math.max(0,Math.min(to,q.b[j+2])-Math.max(from,q.b[j])),0)>=Math.min(MIN,to-from)
}
// The pressed corner stays where it is. The other one follows the hand by
// whole cells. Both are drawn to an edge beside them, however far apart.
function field(state){
 const p=state.path[0],q=state.point,{snap,step,site}=state,box=[]
 const rows=[0,1].map(i=>{
  const d=q[i]-p[i],s=d<0?-1:1
  // Up to one cell long, the cell grows out of the press towards the hand.
  if(Math.abs(d)<=STEP)return {s,cell:true,near:p[i]+d/2-s*HALF,far:p[i]+d/2+s*HALF}
  return {s,near:p[i],far:p[i]+s*STEP*Math.max(1,Math.round(Math.abs(d)/STEP))}
 })
 // What the drawing can end at, both ways from what the hand drew. The end of a
 // walk or a lot right beside it counts as well: then both end in one line. A
 // joint between two cells is no end.
 const sides=snap?rows.map((_,i)=>{
  const [lo,hi]=[rows[1-i].near,rows[1-i].far].sort((a,b)=>a-b),faces=[]
  const add=(at,out,kerb,most=REACH)=>faces.push({at,out,kerb,most})
  for(const r of state.streets)if(r.u===1-i&&overlap(r,lo,hi)>EPS)for(const s of [-1,1])add(r.n+s*r.h,s,true)
  for(const list of [state.walks,state.lots,state.solids.filter(o=>!o.test&&(o.hill||!site))])for(const r of list){
   const {b}=r,over=Math.min(hi,b[3-i])-Math.max(lo,b[1-i])
   if(over>(r.o?-REACH:EPS))for(const k of [i,i+2])
    if([rows[i].near,rows[i].far,q[i]].some(n=>Math.abs(n-b[k])<=REACH+EPS)&&(!r.o||edge(r,list,k,lo,hi)))add(b[k],k===i?-1:1,false,over>EPS?REACH:LEVEL)
  }
  return faces
 }):null
 // On the bare ground outside a bend there is no straight kerb to be seen. A press
 // there covers all of it, and a lot begins or ends there right at the hand.
 const nooks=[p,q].map(at=>nook(state,at)),blind=(f,i,far)=>site&&f.kerb&&nooks[far]&&
  Math.abs(f.at-(i?nooks[far].y+nooks[far].sy*nooks[far].b:nooks[far].x+nooks[far].sx*nooks[far].a))<=EPS
 if(nooks[0]&&rows[0].cell&&rows[1].cell)return {...pave(state,around(state,nooks[0])),corner:true}
 for(const [i,row] of rows.entries()){
  const {s}=row
  if(snap){
   const faces=sides[i]
   // Ground between the edge and a kerb is a slip, and so is a corner on the asphalt.
   const pull=(at,into,reach=REACH)=>faces.filter(f=>!blind(f,i,row.cell||into===s?0:1)).map(f=>{
    const gap=into*(at-f.at),outer=f.out===into,kerb=f.kerb&&outer&&(!site||row.cell)
    // One row beside a street lies at its kerb, however far the hand drifts onto the
    // asphalt. It never grows from the kerb onto the street.
    return {at:f.at,cost:Math.abs(gap)+(outer?0:300),
     ok:kerb?gap<=(site?reach:NEAR)&&gap>=-ROADWAY:!(f.kerb&&row.cell)&&Math.abs(gap)<=Math.min(reach,f.most)}
   }).filter(f=>f.ok).sort((a,b)=>a.cost-b.cost)[0]
   if(row.cell){
    const a=pull(row.near,s),b=pull(row.far,-s)
    if(a&&b&&s*(b.at-a.at)>=MIN&&s*(b.at-a.at)<STEP+SHORT){row.near=a.at;row.far=b.at}
    else if(a&&(!b||a.cost<=b.cost)){row.near=a.at;row.far=a.at+s*STEP}
    else if(b){row.far=b.at;row.near=b.at-s*STEP}
    else{row.near=Math.round(row.near/step)*step;row.far=row.near+s*STEP}
   }else{
    // The pressed corner is where the drawing begins. Move it less.
    row.near=pull(row.near,s,LEVEL)?.at??Math.round(row.near/step)*step
    const far=pull(q[i],-s)
    row.far=far&&s*(far.at-row.near)>=SHORT?far.at:row.near+s*STEP*Math.max(1,Math.round(s*(q[i]-row.near)/STEP))
   }
  }
  box[i]=Math.min(row.near,row.far)
  box[i+2]=Math.max(row.near,row.far)
 }
 // Begun right beside a kerb and ended on the asphalt, or the other way round, a stroke
 // can span nothing but the street. Then it is the row at that kerb which was meant.
 const bare=()=>root.AtlasPlots.carve(box,state.decks.map(r=>r.b)).some(b=>Math.min(b[2]-b[0],b[3]-b[1])>=MIN)
 if(snap&&!bare())for(const [i,{s,cell}] of rows.entries()){
  const beside=sides[i].filter(({at,out,kerb})=>{
   const [on,off]=out===s?[p[i],q[i]]:[q[i],p[i]],gap=out*(off-at),deep=out*(at-on)
   return kerb&&gap>=0&&gap<=REACH&&deep>=0&&deep<=ROADWAY
  })
  if(cell||!beside.length)continue
  const {at,out}=beside[0]
  box[i]=Math.min(at,at+out*STEP)
  box[i+2]=box[i]+STEP
  break
 }
 // Drawn from there away from both streets, or back, it takes the bare ground along.
 const corner=nooks.find((c,k)=>c&&rows.every(({s,cell},i)=>!cell&&s===(k?-1:1)*(i?c.sy:c.sx)))
 return {...pave(state,corner?[box,...around(state,corner,STEP,box)]:[box]),box}
}
// Cells for rectangles of ground, around what is already there.
function pave(state,boxes){
 const {site}=state,skipped=[],cells=[],over=b=>boxes.some(box=>meet(b,box))
 const taken=(site?state.lots:state.walks).map(r=>r.b),before=[]
 const decks=site?[]:state.decks.map(r=>r.b)
 const solids=state.solids.filter(r=>(r.hill||!site)&&over(r.b))
 const inside=(b,box)=>[Math.max(b[0],box[0]),Math.max(b[1],box[1]),Math.min(b[2],box[2]),Math.min(b[3],box[3])]
 for(const r of solids)if(!r.test)for(const box of boxes)if(meet(r.b,box))skipped.push({id:r.id,box:inside(r.b,box)})
 for(const box of boxes){
  for(const [l,t,r,b] of root.AtlasPlots.carve(box,before.concat(taken,decks,solids.filter(o=>!o.test).map(o=>o.b)))){
   if(Math.min(r-l,b-t)<MIN||Math.max(r-l,b-t)<SHORT)continue
   // A width has to be at least 1.8 m, a length may be anything. A single row
   // or column runs along its length, so that it can be shortened from its
   // ends. A lot runs the way that needs fewer strips, a walk the way R turned it.
   const strips=u=>shares(u?r-l:b-t).reduce((n,w)=>n+lengths(u?b-t:r-l,w).length,0)
   const column=r-l<=STEP&&b-t>STEP,row=b-t<=STEP&&r-l>STEP
   const u=b-t<SHORT||r-l>=SHORT&&!row&&(column||(site?strips(1)<strips(0):axis(state.tile)===1))?1:0
   const [lo,hi,c,d]=u?[t,b,l,r]:[l,r,t,b]
   let y=c
   for(const w of shares(d-c)){
    let x=lo
    for(const size of site?lengths(hi-lo,w):shares(hi-lo)){
     const cell={u,lo:x,hi:x+size,c:y,d:y+w,size},at=rect(u,x,x+size,y,y+w)
     x+=size
     const hit=solids.find(o=>o.test&&meet(o.b,at)&&o.test(at))
     if(hit)skipped.push({id:hit.id,box:at})
     else cells.push(cell)
    }
    y+=w
   }
  }
  before.push(box)
 }
 const kept=site?cells:cells.filter(cell=>!hidden(state,cell))
 return {cells:kept,boxes,skipped,covered:taken.some(over),asphalt:kept.length<cells.length||decks.some(over)}
}
// A row of a lot is stored as strips of up to twelve cells. Only a rest that
// is no whole cell, or a row of another depth, needs a length of its own. A
// row deeper than one cell would show a joint right beside its edge.
const slim=w=>w<=STEP&&w>=STEP-500&&w%100===0
function lengths(span,w){
 const list=[],most=slim(w)?12:4
 const rest=span%STEP&&shares(span).at(-1)
 for(let left=Math.round((span-rest)/STEP);left>0;left-=most)list.push(Math.min(left,most)*STEP)
 return rest?list.concat(rest):list
}

// Over a stream the strokes are planned as if it were not there. Where that does not
// make a bridge from bank to bank the stream is as solid as a house.
function plan(state){
 const {solids,waters,ground}=state,wet=[]
 for(let result;;state.solids=solids.concat(wet)){
  result=lay(state)
  const ids=new Set(),tiles=ground.length?result.tiles.map((o,i)=>{ids.add('new-'+i);return {...o,instanceId:'new-'+i}}):[]
  const more=tiles.length?waters.filter(w=>!wet.includes(w)&&root.AtlasStreams.misfits(w.o,ground.concat(tiles)).some(o=>ids.has(o.instanceId))):[]
  if(!more.length){state.solids=solids;return result}
  wet.push(...more)
 }
}
function lay(state){
 // A gap that was found between two walks is a rectangle of its own, see paving.js.
 const {site,tile}=state,result=state.box?pave(state,[state.box]):state.area?field(state):strip(state)
 const {cells,skipped,covered,asphalt}=result
 let issue=null
 if(!cells.length)issue=skipped.length?{blockerId:skipped[0].id,solid:true}:covered?{existing:true}:asphalt?{asphalt:true}:null
 const limit=state.room,tiles=[]
 let parts=0
 for(const {u,lo,hi,c,d} of cells){
  // Between two kerbs that lie on half millimetres the rest is rounded down.
  const length=Math.floor(hi-lo+.01),width=Math.floor(d-c+.01),options={...tile.options},whole=length%STEP===0&&(length===STEP||site&&length<=12*STEP)
  const plain=site?slim(width):width%100===0
  delete options.lengthMm
  delete options.walkWidthMm
  if(whole&&plain)options.repeat=length/STEP
  else{delete options.repeat;options.lengthMm=length}
  if(width!==STEP)options.walkWidthMm=width
  parts+=options.repeat||1
  if(tiles.length>=limit||parts>state.parts){issue={full:true};break}
  const next={...tile,position:u?[(c+d)/2,(lo+hi)/2,state.z]:[(lo+hi)/2,(c+d)/2,state.z],rotation:u*90,options}
  if(next.ink)next.ink={...next.ink}
  tiles.push(next)
 }
 return {...result,tiles,issue}
}
// A lot moves as one piece, so its outline meets a kerb, a walk or another lot,
// whichever row is under the hand. Beside a neighbour it also lines up with its
// ends. A slight overlap with another lot ends flush, more than that joins them.
function dock(rows,by,objects,{step=100,reach=REACH}={}){
 const rules=root.AtlasConstraints,z=rows[0].position[2],parts=rows.map(rules.bounds)
 const move=(b,d)=>[b[0]+d[0],b[1]+d[1],b[2]+d[0],b[3]+d[1]]
 const box=[0,1,2,3].map(i=>(i<2?Math.min:Math.max)(...parts.map(b=>b[i]))),now=move(box,by)
 const others=objects.filter(o=>(o.code===PAVING||o.code===ROAD)&&Math.abs(o.position[2]-z)<1).map(o=>({o,b:rules.bounds(o)}))
 let shift=[...by],found=[null,null]
 for(const row of others)for(const i of [0,1]){
  const {o,b}=row,j=1-i,gap=Math.max(b[j]-now[j+2],now[j]-b[j+2])
  const offer=(k,edge,extra)=>{
   const d=b[k]-now[edge],cost=Math.abs(d)+extra
   if(Math.abs(d)<=reach&&!(found[i]?.cost<=cost)&&root.AtlasPlots.ends(row,others,k))found[i]={o,b,d,at:b[k],cost}
  }
  if(gap<-EPS){offer(i,i+2,0);offer(i+2,i,0)}
  if(o.code===PAVING&&Math.abs(gap)<=reach){offer(i,i,300);offer(i+2,i+2,300)}
 }
 for(const i of [0,1])shift[i]=found[i]?by[i]+found[i].d:Math.round(now[i]/step)*step-box[i]
 const clash=()=>others.filter(({o,b})=>o.options?.site&&parts.some(p=>meet(move(p,shift),b)))
 const own=[[...shift],[...found]]
 for(let n=0,hits;n<4&&(hits=clash()).length;n++){
  const at=move(box,shift)
  let out=null
  for(const {o,b} of hits)for(const i of [0,1])for(const [d,to] of [[b[i]-at[i+2],b[i]],[b[i+2]-at[i],b[i+2]]])
   if(Math.abs(shift[i]+d-by[i])<=REACH&&!(Math.abs(out?.d)<=Math.abs(d)))out={i,o,b,d,at:to}
  if(!out)break
  shift[out.i]+=out.d
  found[out.i]=out
 }
 // No way out: the two become one where the hand is.
 if(clash().length)[shift,found]=own
 const end=move(box,shift),hits=found.filter(Boolean)
 const lines=[0,1].flatMap(i=>{
  if(!found[i])return []
  const {b,at}=found[i],j=1-i,point=q=>i?[q,at,z]:[at,q,z]
  return [[point(Math.min(end[j],b[j])),point(Math.max(end[j+2],b[j+2]))]]
 })
 return {shift,outline:now,lines,ids:hits.map(f=>f.o.instanceId),
  label:hits.length?[...new Set(hits.map(f=>f.o.code===ROAD?'차도':f.o.options.site?'대지':'보도'))].join(' · ')+'에 맞춤':''}
}
root.AtlasWalkStroke={start,extend,plan,dock}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasWalkStroke
})(globalThis)
