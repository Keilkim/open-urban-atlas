// An editable road is a straight run in plan millimetres. A freehand path is
// first reduced to a few straight legs. Streets already on the plan then pull
// those legs and their free ends into place.
(function(root){
'use strict'
const STEP=7200,MAX=12*STEP,MIN=100,EPS=1
// A gap or a stub shorter than this between two streets is a slip, not a plan.
const NEAR=2500,OVER=1500
// The usual kerb radius. A bend closer than this to a junction gets a tighter one.
const BEND=6000
// How far a street steps aside for a tree or a sidewalk before it takes their place.
const ASIDE=1500
// A second street beside one that is there looks for its place this far out.
const FAR=5*STEP
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))
const width=o=>o.options.roadWidthMm||STEP
const length=o=>o.options.lengthMm||STEP*(o.options.repeat||1)
const axis=o=>o.rotation%180?1:0
const interval=o=>{
 const u=axis(o),n=o.position[1-u],x=o.position[u],d=length(o)/2
 return {o,u,n,lo:x-d,hi:x+d,style:style(o)}
}
const key=r=>[r.u,r.n,r.style].join('/')
// A storage seam in a continuous strip is not an end to snap to. Retain
// the original records until a stroke actually crosses one of those seams.
function guides(existing){
 const result=[],last=new Map()
 for(const row of existing.slice().sort((a,b)=>a.lo-b.lo)){
  const id=key(row),prev=last.get(id)
  if(!prev||Math.abs(row.lo-prev.hi)>EPS){
   const line={...row,seams:[]}
   last.set(id,line)
   result.push(line)
  }else{
   prev.seams.push(row.lo)
   prev.hi=row.hi
  }
 }
 return result
}
// `slack` is how far an unsteady hand strays, in plan mm at the current zoom.
// `axis` keeps the whole stroke straight along x (0) or y (1). `tap` is the piece
// that a press without a stroke sets down, `walls` is the ground of everything but
// streets, see place(), and `hand` is the pressed point before it was snapped.
function start(first,objects,snap=true,{slack=0,step=100,axis=null,tap=first,walls=[],hand=first.position}={}){
 const p=first.position.slice(0,2)
 const existing=objects.filter(o=>o.code==='road.straight'&&o.position[2]===first.position[2]).map(interval)
 return {first,tap,walls,banks:banks(objects,first),hand,snap,slack,step,axis,existing,guides:guides(existing),path:[p],point:p,raw:p,last:null}
}
// The sidewalks and lots that a street can lie against.
const banks=(objects,first)=>root.AtlasPlots?objects.filter(o=>o.code==='sidewalk.paving'&&!o.options.mapAngleDeg&&
 Math.abs(o.position[2]-first.position[2])<=10).map(o=>({o,b:root.AtlasConstraints.bounds(o)})):[]
function extend(state,point){
 const base=state.path[0],{step}=state
 const p=base.map((n,i)=>n+Math.round((point[i]-n)/step)*step)
 state.point=p
 state.raw=point.slice(0,2)
 const [x,y]=state.path.at(-1)
 if(Math.hypot(p[0]-x,p[1]-y)<Math.max(100,state.slack/6))return
 state.path.push(p)
 if(state.path.length>600)state.path=root.AtlasStrokePath.simplify(state.path,width(state.first)/48)
}

// The way out of a street at this point: on from an open end, otherwise at
// a right angle from its side. Nothing to follow in the open or in a junction.
function facing(state,[x,y]){
 if(!state.snap)return null
 const half=width(state.first)/2
 let found=null
 for(const r of state.guides){
  const along=r.u?y:x,across=Math.abs((r.u?x:y)-r.n)
  if(across>width(r.o)/2||along<r.lo-half-OVER||along>r.hi+half+OVER)continue
  const open=along<r.lo+half||along>r.hi-half
  const way=open?r.u:1-r.u
  if(found!==null&&found!==way)return null
  found=way
 }
 return found
}

// Snap a perpendicular stroke to the last usable centre on an open end. Leave
// the middle of short links available for intentional T junctions.
function station(r,n,half){
 const lo=r.lo+half,hi=r.hi-half
 const reach=Math.min(half,STEP/2,(hi-lo)/3)
 if(n<r.lo-700)return {n,side:-1,grow:[n-half,r.lo]}
 if(n>r.hi+700)return {n,side:1,grow:[r.hi,n+half]}
 if(n<lo+reach)return {n:lo,side:-1}
 if(n>hi-reach)return {n:hi,side:1}
 return {n,side:0}
}

// Two parallel streets either are the same street or lie side by side. A part
// overlap, a sliver of ground between them or two ends that just miss is none
// of these. Every neighbour offers its centre line and both of its sides.
function misfit({u,a,b},n,existing,half){
 const lo=Math.min(a,b),hi=Math.max(a,b)
 let cost=0
 for(const r of existing){
  const d=Math.abs(n-r.n),room=d-width(r.o)/2-half
  if(r.u!==u||d<=EPS||room>=NEAR)continue
  const gap=Math.max(r.lo-hi,lo-r.hi)-half
  if(gap<-EPS)cost+=room<-EPS?1e6:room>EPS?NEAR:0
  // Two ends that just miss line up wherever the hand stays on the asphalt.
  else if(gap<NEAR&&room<-EPS)cost+=half+NEAR
 }
 return cost
}
function beside(leg,existing,half){
 const spots=[leg.n],lo=Math.min(leg.a,leg.b)-half-NEAR,hi=Math.max(leg.a,leg.b)+half+NEAR
 existing=existing.filter(r=>r.u===leg.u&&r.lo<=hi&&r.hi>=lo&&Math.abs(r.n-leg.n)<width(r.o)/2+half*3+NEAR)
 for(const r of existing){
  const cap=width(r.o)/2
  spots.push(r.n,r.n-cap-half,r.n+cap+half)
 }
 let best=Infinity,at=leg.n
 for(const n of spots){
  const far=Math.abs(n-leg.n)
  if(far>half*2)continue
  // Stay under the hand if there is any room at all.
  const cost=far+misfit(leg,n,existing,half)+(far>half?1e5:0)
  if(cost<best){best=cost;at=n}
 }
 leg.n=at
 leg.fixed=existing.some(r=>r.u===leg.u&&Math.abs(r.n-at)<=EPS&&
  Math.max(r.lo-Math.max(leg.a,leg.b),Math.min(leg.a,leg.b)-r.hi)<=half+NEAR)
}
const strip=(u,lo,hi,n,half)=>u?[n-half,lo,n+half,hi]:[lo,n-half,hi,n+half]
const crosses=(a,b)=>Math.min(a[2],b[2])-Math.max(a[0],b[0])>EPS&&Math.min(a[3],b[3])-Math.max(a[1],b[1])>EPS
// The first free place for a run from lo to hi on one side of a street: against
// the street, or against the sidewalk or the house that stands there.
function bank(r,side,lo,hi,half,walls){
 let edge=r.n+side*width(r.o)/2
 for(let i=0;i<9;i++){
  const n=edge+side*half,box=strip(r.u,lo,hi,n,half),hits=walls.filter(b=>crosses(b,box))
  if(Math.abs(n-r.n)>FAR)return null
  if(!hits.length)return n
  edge=side>0?Math.max(...hits.map(b=>b[3-r.u])):Math.min(...hits.map(b=>b[1-r.u]))
 }
 return null
}
const decks=(rows,u)=>rows.filter(r=>r.u===u).map(r=>strip(u,r.lo,r.hi,r.n,width(r.o)/2))
// A stroke along a street that is there already would only repeat it. It becomes
// a second street on the side where the hand is, or on the other one.
function apart(leg,state,half,ends){
 const lo=Math.min(leg.a,leg.b)-half,hi=Math.max(leg.a,leg.b)+half
 const host=state.guides.filter(r=>r.u===leg.u&&Math.abs(leg.n-r.n)<width(r.o)/2+half&&r.lo<=hi&&r.hi>=lo)
  .sort((a,b)=>Math.abs(a.n-leg.n)-Math.abs(b.n-leg.n))[0]
 if(!host)return
 const walls=state.walls.concat(decks(state.guides,leg.u))
 const spots=[-1,1].map(side=>bank(host,side,lo+EPS,hi-EPS,half,walls)).filter(n=>n!==null)
 if(!spots.length)return
 const hand=ends.length?ends.reduce((sum,p)=>sum+p[1-leg.u],0)/ends.length:leg.n
 leg.n=spots.reduce((a,b)=>Math.abs(b-hand)<Math.abs(a-hand)-EPS?b:a)
 leg.level=host
}
// Crossing the tip of a road can leave a tiny fourth arm even though both
// pointer endpoints are far from that road. Align the near edge to the open end
// without shortening the through stroke, as far as the hand stays on the asphalt.
// Where no place is clean for all the streets that are crossed the hand decides.
function clean(over,n,half){
 const cost=at=>{
  let sum=Math.abs(at-n)
  for(const r of over)for(const arm of [r.hi-at-half,at-half-r.lo]){
   if(arm>EPS&&arm<Math.min(half,STEP/2,(r.hi-r.lo-2*half)/3))sum+=1e6
   // Without an arm on the far side only a slip of the hand is put right.
   else if(arm< -EPS&&arm>=-700)sum+=1e3
  }
  return sum
 }
 return over.flatMap(r=>[r.lo+half,r.hi-half]).filter(at=>Math.abs(at-n)<=half)
  .reduce((best,at)=>cost(at)<cost(best)?at:best,n)
}
// The tip of a street that stops just short of the new one is carried on to meet
// it, and one that ends below it is where a corner begins.
function reachOut({n,over,aHit,bHit},half){
 const tips=over.map(r=>({r,span:n-half>r.hi?[r.hi,n+half]:n+half<r.lo?[n-half,r.lo]:null}))
 for(const hit of [aHit,bHit])if(hit?.r)tips.push({r:hit.r,span:station(hit.r,n,half).grow})
 return tips.filter(t=>t.span)
}
// A junction is shared asphalt, not another placed object. Extend the
// incoming run to the far curb and clamp the joint inside a short end.
function meet(leg,existing,half,ends,near){
 const {u,a,b,n}=leg,dir=Math.sign(b-a)||1
 for(const r of existing){
  if(u===r.u||r.hi-r.lo<half*2||n<r.lo-half-NEAR||n>r.hi+half+NEAR)continue
  const cap=width(r.o)/2
  if(Math.min(a,b)<r.n-cap&&Math.max(a,b)>r.n+cap)leg.over.push(r)
  for(const end of ends){
   // Distance from the hand to the centre line, measured outwards.
   const at=leg[end],out=end==='b'?dir:-dir,ahead=out*(r.n-at)
   if(ahead>cap+half+NEAR||ahead<-cap-OVER)continue
   // A stroke that leaves this street is a branch, however short it still is.
   const other=leg[end==='b'?'a':'b']
   if(ahead<-cap&&Math.abs(other-r.n)<=cap)continue
   const distance=Math.abs(ahead)
   if(distance>=(leg[end+'Hit']?.distance??Infinity))continue
   leg[end+'Hit']={distance,cap,line:r.n,r,...station(r,n,half)}
  }
 }
 const {aHit,bHit}=leg
 if(leg.fixed)return
 let to=leg.n
 if(aHit?.side&&aHit.side===bHit?.side){
  // When closing a block, the two banks may differ by a few grid cells.
  // Meet the outer one so neither bank protrudes as a tiny third arm.
  to=aHit.side<0?Math.min(aHit.n,bHit.n):Math.max(aHit.n,bHit.n)
 }
 else if(aHit?.side||bHit?.side)to=aHit?.side?aHit.n:bHit.n
 else to=clean(leg.over,n,half)
 // Lining up with one street must not push the new one into another.
 if(misfit(leg,to,near,half)<=misfit(leg,n,near,half))leg.n=to
}

// Every leg closes a narrow gap to the sidewalk or the lot beside it, like a street
// that starts there. It keeps its place at the streets that it meets.
function flush(leg,state,half,near){
 if(leg.fixed)return
 const {u,n}=leg,lo=Math.min(leg.a,leg.b)-half,hi=Math.max(leg.a,leg.b)+half,reach=clamp(state.slack*2/3,150,1200)
 const spots=[]
 for(const row of state.banks)if(row.b[u]<hi-EPS&&row.b[u+2]>lo+EPS)for(const [k,side] of [[1-u,-1],[3-u,1]]){
  const gap=side*(n-row.b[k])-half
  if(gap>=-EPS&&gap<=reach&&root.AtlasPlots.ends(row,state.banks,k))spots.push({to:row.b[k]+side*half,gap})
 }
 spots.sort((a,b)=>a.gap-b.gap)
 if(!spots.length||spots[0].gap<=EPS)return
 // A corner or a T that lies level with the end of a street stays level.
 const level=at=>state.guides.every(r=>{
  if(r.u===u||r.n+width(r.o)/2+NEAR<lo||r.n-width(r.o)/2-NEAR>hi)return true
  const end=station(r,at,half)
  return !end.side||!!end.grow||Math.abs(end.n-at)<=EPS
 })
 const at=n=>strip(u,lo+EPS,hi-EPS,n,half),now=at(n),even=level(n),cost=misfit(leg,n,near,half)
 const spot=spots.find(({to})=>(!even||level(to))&&misfit(leg,to,near,half)<=cost&&
  !state.walls.some(b=>crosses(b,at(to))&&!crosses(b,now)))
 if(spot)leg.n=spot.to
}
// A slanted stroke over a street would leave a leg squeezed against it when
// one end of the stroke lies close by. Such a stroke crosses at a right angle
// where the hand crossed. A very flat one leaves its end square to the street
// and then follows the street itself.
function upright(points,existing,half,slack){
 for(const r of existing){
  const u=r.u,v=1-u,cap=width(r.o)/2,[x,y]=[points[0][u],points[0][v]-r.n],d=Math.abs(y)
  if(d<=cap)continue
  let k=points.findIndex(p=>(p[v]-r.n)*y<=0),c
  if(k>0){
   const [a,b]=[points[k-1],points[k]],t=(r.n-a[v])/((b[v]-a[v])||1)
   c=a[u]+(b[u]-a[u])*t
  }else if(Math.abs(points.at(-1)[v]-r.n)<=cap){k=points.length;c=points.at(-1)[u]}
  else continue
  const aside=Math.abs(c-x),room=d-cap-half
  if(c<r.lo-half-OVER||c>r.hi+half+OVER||room>(aside<=half?Infinity:aside<=STEP?BEND:STEP/2))continue
  // Only a stroke that heads straight for the street. A hand that first runs
  // beside it and then turns means exactly that.
  const long=Math.hypot(c-x,y)||1,bow=Math.max(half/2,slack)
  if(points.slice(0,k).some(p=>Math.abs((p[u]-x)*y+(p[v]-r.n-y)*(c-x))/long>bow))continue
  const at=(a,b)=>u?[b,a]:[a,b]
  if(aside<=2*d)return [...points.slice(0,k).map(p=>at(c,p[v])),at(c,r.n),...points.slice(k)]
  if(x>r.lo+half&&x<r.hi-half)return [points[0],at(x,r.n),at(c,r.n),...points.slice(k)]
 }
 return points
}

// `shift` moves single legs sideways. `cut` keeps only the part of the stroke
// up to (side 1) or from (side -1) leg i, or a point on it. `loose` leaves the ends
// alone instead of joining them to streets nearby, `plain` takes a slanted
// crossing as it was drawn and `second` lays a street beside the one that the
// stroke repeats. All of them come from fit(), which keeps a new street clear
// of what already stands there.
function segments(state,{shift={},cut,loose,plain,second}={}){
 const {path,point,first,guides:existing,snap}=state
 const half=width(first)/2
 let points=path.at(-1).every((n,i)=>n===point[i])?path:path.concat([point])
 if(points.length<2)return [interval(state.tap)]
 if(snap&&!plain&&state.axis===null)for(let i=0;i<2;i++)points=upright(points,existing,half,state.slack).slice().reverse()
 const legs=state.last=state.axis!==null?[{u:state.axis,n:path[0][1-state.axis],a:path[0][state.axis],b:point[state.axis]}]:root.AtlasStrokePath.route(points,{
  width:half*2,slack:state.slack,lead:facing(state,points[0]),arrive:facing(state,points.at(-1)),last:state.last,close:snap?half+NEAR:0})
 const rows=legs.map(leg=>({...leg,over:[]})),tail=rows.at(-1),head=rows[0]
 if(snap){
  // Other parallel legs of this stroke count as neighbours too.
  const others=(i,to)=>existing.concat(rows.slice(0,to).filter((r,j)=>r.u===rows[i].u&&Math.abs(i-j)>1).map(({u,n,a,b})=>
   ({u,n,lo:Math.min(a,b)-half,hi:Math.max(a,b)+half,o:first})))
  const link=i=>{if(i){rows[i].a=rows[i-1].n;rows[i-1].b=rows[i].n}}
  for(const [i,leg] of rows.entries()){second?apart(leg,state,half,[...(i?[]:[state.hand]),...(leg===tail?[state.raw]:[])]):beside(leg,others(i,i),half);link(i)}
  for(const [i,leg] of rows.entries()){
   link(i)
   if(!loose)meet(leg,existing,half,[...(i?[]:['a']),...(leg===tail?['b']:[])],others(i,rows.length))
  }
  if(!second)for(const [i,leg] of rows.entries()){
   link(i)
   flush(leg,state,half,others(i,rows.length))
  }
  for(const i of rows.keys())link(i)
 }
 for(const [i,mm] of Object.entries(shift))if(rows[i])rows[i].n+=mm
 // At a closed loop the two otherwise free ends also form a bend.
 // Their cap is half the carriageway, not half the 7.2 m module.
 const reach=snap?half+NEAR:0
 if(rows.length>=4&&head.u!==tail.u&&!cut&&Math.abs(tail.b-head.n)<=reach&&Math.abs(head.a-tail.n)<=reach){
  if(!tail.aHit&&!tail.bHit)tail.n=head.a
  head.aHit={line:tail.n,cap:half}
  tail.bHit={line:head.n,cap:half}
 }
 const runs=rows.map(({u,n,a,b,aHit,bHit},i)=>{
  const dir=Math.sign(b-a)||1
  const rotation=u*90+(dir<0?180:0)
  // An isolated straight street keeps whole modules when the hand is close
  // to one, so streets drawn side by side come out equally long.
  if(rows.length===1&&!aHit&&!bHit&&!cut){
   const long=Math.abs(state.raw[u]-a),whole=STEP*Math.round(long/STEP)
   if(Math.abs(long-whole)<=clamp(state.slack,300,900))b=a+dir*whole
  }
  // A short turn on a wide road still needs an arm outside the shared
  // square. A fixed module cap could bury it and leave its stripes inside.
  const cap=rows.length>1?half:STEP/2
  let from=i>0?rows[i-1].n-dir*half:aHit?aHit.line-dir*aHit.cap:a-dir*cap
  let to=i<rows.length-1?rows[i+1].n+dir*half:bHit?bHit.line+dir*bHit.cap:b+dir*cap
  if(cut?.i===i){if(cut.side>0)to=cut.at??to;else from=cut.at??from}
  const run={u,n,i,dir,lo:Math.min(from,to),hi:Math.max(from,to),o:{...first,rotation}}
  // Two streets side by side end together if the hand ends about there.
  if(second&&rows[i].level){
   const {lo,hi}=rows[i].level
   if(Math.abs(run.lo-lo)<=NEAR&&run.hi-lo>=STEP)run.lo=lo
   if(Math.abs(run.hi-hi)<=NEAR&&hi-run.lo>=STEP)run.hi=hi
  }
  if(snap&&!cut)for(const r of existing){
   if(!collinear(run,r))continue
   if(r.lo>run.hi&&r.lo-run.hi<=NEAR)run.hi=r.lo
   if(r.hi<run.lo&&run.lo-r.hi<=NEAR)run.lo=r.hi
  }
  return run
 }).filter(({i})=>!cut||(cut.side>0?i<=cut.i:i>=cut.i))
 // Carry the open end of an old street on to the new one.
 const kept=new Set(runs.map(run=>run.i))
 const links=snap?rows.filter((_,i)=>kept.has(i)).flatMap(leg=>reachOut(leg,half)):[]
 for(const {r,span:[lo,hi]} of links)runs.push({u:r.u,n:r.n,lo,hi,o:r.o,link:true})
 return runs
}

function collinear(a,b){return a.u===b.u&&Math.abs(a.n-b.n)<=EPS}
function style(o){
 const options=o.options,marked=width(o)>=6000
 let edge=options.edgeLines??(marked?'both':'none')
 if(o.rotation>=180&&['left','right'].includes(edge))edge=edge==='left'?'right':'left'
 return JSON.stringify([options.roadClass||'local',width(o),options.centerLines??marked,edge,
  !!options.directionLocked,!!options.unmarked,options.trafficIslands!==false,
  options.islandLengthPct,options.islandWidthPct,o.ink||null])
}
// Different road classes, markings or custom ink must survive a redraw.
// Remove only the already occupied portion of the proposed new stroke.
function subtract(rows,other){
 const result=[]
 for(const row of rows){
  if(row.hi<=other.lo||row.lo>=other.hi){result.push(row);continue}
  if(row.lo+MIN<=other.lo)result.push({...row,hi:other.lo})
  if(row.hi-MIN>=other.hi)result.push({...row,lo:other.hi})
 }
 return result
}
// A file record holds at most 12 modules. Cutting it inside a bend leaves
// one fragment with too little straight road to draw its share of the arc.
// Prefer the original split, moving it back by whole modules only if a
// perpendicular arm is nearby. Keep at least six modules on the first run.
function splitSpan(at,remaining,joints){
 const full=Math.min(MAX,remaining-MIN)
 let best=full,score=-Infinity
 for(let span=full;span>=MAX/2;span-=STEP){
  let room=Infinity
  for(const j of joints)room=Math.min(room,Math.abs(at+span-j.n)-j.clearance)
  if(room>score){best=span;score=room}
  if(room>=0)break
 }
 return best
}
const clearance=(a,b)=>width(b)/2+Math.max(width(a),width(b),STEP)
function plan(state,adjust){
 const {existing,first}=state,groups=[],lines=new Map()
 const runs=state.runs=segments(state,adjust)
 // Union only the affected centre lines. Sort once per line instead of
 // repeatedly walking the whole scene for every neighbour in a chain.
 const additions=[]
 for(const [order,run] of runs.entries()){
  run.style=style(run.o)
  let rows=[{...run,order}]
  for(const old of state.guides){
   if(old.u!==run.u){
    // A click or tiny drag on an existing deck must not add another
    // copy of the intersection square in the perpendicular direction.
    const half=width(run.o)/2,other=width(old.o)/2
    if(run.n-half>=old.lo-EPS&&run.n+half<=old.hi+EPS&&
       run.lo>=old.n-other-EPS&&run.hi<=old.n+other+EPS){rows=[];break}
   }else if(run.n===old.n&&old.hi>run.lo&&old.lo<run.hi&&run.style!==old.style){
    rows=subtract(rows,old)
   }
  }
  if(!rows.length)continue
  const k=key(run)
  if(!lines.has(k))lines.set(k,[])
  lines.get(k).push(...rows)
  additions.push(...rows)
 }
 // A new branch at a seam needs one continuous through road under its
 // mouth. Repartition only the affected strip, in the same undo entry.
 for(const line of state.guides){
  if(!line.seams.length||!additions.some(r=>r.u!==line.u&&line.n>=r.lo-width(line.o)/2&&
   line.n<=r.hi+width(line.o)/2&&line.seams.some(x=>Math.abs(x-r.n)<clearance(line.o,r.o))))continue
  const k=key(line)
  if(!lines.has(k))lines.set(k,[])
  lines.get(k).push({...line,order:-1})
 }
 for(const old of existing)lines.get(key(old))?.push(old)
 for(const line of lines.values()){
  line.sort((a,b)=>a.lo-b.lo)
  let group
  for(const row of line){
   if(!group||row.lo>group.hi+EPS){
    group={...row,order:Infinity,originals:[]}
    groups.push(group)
   }
   group.hi=Math.max(group.hi,row.hi)
   if(row.order===undefined)group.originals.push(row)
   else if(row.order<group.order){group.order=row.order;group.o=row.o}
  }
 }
 groups.sort((a,b)=>a.order-b.order)
 const roads=[],remove=[]
 for(const {u,n,lo,hi,o,originals,order} of groups){
  if(order===Infinity)break
  if(originals.length===1&&originals[0].lo===lo&&originals[0].hi===hi)continue
  const source=originals[0]?.o||o
  remove.push(...originals.map(r=>r.o.instanceId))
  let remaining=Math.round(hi-lo),at=lo
  const joints=remaining>MAX&&existing.concat(additions).filter(r=>r.u!==u&&r.n>=lo&&r.n<=hi&&
   n>=r.lo-width(o)/2&&n<=r.hi+width(o)/2).map(r=>({
    n:r.n,clearance:clearance(o,r.o)
   }))
  // Scene files bound the size of a single run. Never leave a sliver
  // shorter than the smallest editable length at a split.
  while(remaining>=MIN&&roads.length<=3000){
   const span=remaining<=MAX?remaining:splitSpan(at,remaining,joints)
   const position=source.position.slice(),options={...source.options}
   position[u]=at+span/2
   position[1-u]=n
   delete options.lengthMm
   delete options.repeat
   // Transfer settings by the actual intersection after assigning road IDs.
   delete options.intersections
   if(span%STEP===0)options.repeat=span/STEP
   else options.lengthMm=span
   const instanceId=at===lo&&originals.length?source.instanceId:roads.length?'':first.instanceId
   roads.push({...source,position,options,instanceId})
   remaining-=span
   at+=span
  }
 }
 return {roads,remove}
}
// Draw as much of the stroke as there is room for. A leg may move sideways as
// long as the hand stays on its asphalt. Next, small things in the way give
// room. A building never does: the street ends in front of it or starts there.
// A stroke that runs into itself keeps the longest part that does not.
// `test(plan,clear)` returns the first issue, with the `box` of the blocker,
// `solid` for a building, `soft` for what may give way and `self` for another
// part of the stroke. With `clear` it takes the soft things out by itself.
function fit(state,test){
 const half=width(state.first)/2
 let drawn
 for(const clear of [false,true]){
  const attempt=adjust=>{
   const result=plan(state,adjust),{runs}=state
   return {...result,runs,adjust,...test(result,clear)}
  }
  let first=attempt({})
  // Nothing new came out of it: the stroke lies on streets that are there.
  if(!first.issue&&!first.roads.length&&state.snap){
   const next=attempt({second:true})
   if(next.roads.length&&!next.issue)return {...next,beside:true}
  }
  drawn??=first
  if(!first.issue)return first
  const hit=({runs,issue:{box}})=>box&&runs.find(r=>r.i!==undefined&&r.n-half<box[3-r.u]-EPS&&
   r.n+half>box[1-r.u]+EPS&&r.lo<box[r.u+2]-EPS&&r.hi>box[r.u]+EPS)
  const queue=state.snap?[first]:[],tried=new Set()
  for(const now of queue){
   const run=hit(now)
   if(!run)continue
   const v=1-run.u,{box}=now.issue,{shift={}}=now.adjust
   for(const n of [box[v]-half,box[v+2]+half].sort((a,b)=>Math.abs(a-run.n)-Math.abs(b-run.n))){
    const moved=(shift[run.i]||0)+Math.round(n-run.n),id=run.i+'/'+moved
    if(Math.abs(moved)>(now.issue.soft?Math.min(half,ASIDE):half)||tried.has(id)||tried.size>7)continue
    tried.add(id)
    const next=attempt({shift:{...shift,[run.i]:moved}})
    if(!next.issue)return next
    queue.push(next)
   }
  }
  for(const way of ['loose','plain']){
   const next=attempt({[way]:true})
   if(!next.issue)return next
  }
  for(let now=first,k=0;k<4&&now.issue?.solid;k++){
   const run=hit(now)
   if(!run)break
   const {box}=now.issue,ends=[box[run.u],box[run.u+2]]
   const near=run.dir>0?ends[0]:ends[1],far=run.dir>0?ends[1]:ends[0]
   const before=(near-(run.dir>0?run.lo:run.hi))*run.dir,after=((run.dir>0?run.hi:run.lo)-far)*run.dir
   const side=before>=half*2||run.i>0&&before>=0?1:after>=half*2?-1:0
   if(!side)break
   const next=attempt({cut:{i:run.i,side,at:side>0?near:far}})
   if(!next.issue)return {...next,stopped:first.issue}
   now=next
  }
  if(first.issue.self){
   const legs=1+Math.max(...first.runs.map(r=>r.i??0))
   const long=({runs})=>runs.reduce((sum,r)=>sum+(r.link?0:r.hi-r.lo),0)
   const parts=[1,-1].map(side=>{
    let least=0,most=legs-1,part
    while(least<most){
     const n=least+most+1>>1,next=attempt({cut:{i:side>0?n-1:legs-n,side}})
     if(next.issue)most=n-1
     else{least=n;part=next}
    }
    return part
   }).filter(Boolean).sort((a,b)=>long(b)-long(a))
   if(parts.length)return {...parts[0],trimmed:true}
  }
 }
 return drawn
}
// Pull one end of a street by hand. It carries on across a street just ahead
// and closes a small gap to the next one in line, like the end of a stroke.
// Takes and returns the travel along the local axis of the street.
function pull(o,side,travel,objects){
 const {u,n,lo,hi}=interval(o),half=width(o)/2,sign=o.rotation>=180?-1:1,dir=side*sign
 const from=dir>0?hi:lo,end=from+travel*sign
 let best=null
 for(const r of guides(objects.filter(other=>other.code==='road.straight'&&other.instanceId!==o.instanceId&&
  other.position[2]===o.position[2]).map(interval))){
  let to
  if(r.u===u){
   if(Math.abs(r.n-n)>EPS)continue
   to=dir>0?r.lo:r.hi
   if(Math.abs(end-to)>NEAR||(dir>0?r.hi<=lo:r.lo>=hi))continue
  }else{
   const cap=width(r.o)/2
   if(n-half<r.lo-EPS||n+half>r.hi+EPS)continue
   to=r.n+dir*cap
   if((end-r.n)*dir< -cap-NEAR||(end-to)*dir>OVER)continue
  }
  if(!best||Math.abs(to-end)<Math.abs(best-end))best=to
 }
 return best===null?null:(best-from)*sign
}
// Where one piece of street goes that is set down without a stroke, the nearest
// place first. On another street or just beside it, it carries on the open end or
// lies against the side. It never lies across that street, unless its direction
// is fixed: then it branches off. Empty if no street is near.
function place(first,objects,{walls=[],step=100,fixed=false,near=NEAR}={}){
 const p=first.position,half=width(first)/2,long=length(first),own=axis(first)
 const rows=guides(objects.filter(o=>o.code==='road.straight'&&Math.abs(o.position[2]-p[2])<=10).map(interval))
 const reach=(b,mm)=>[b[0]-mm,b[1]-mm,b[2]+mm,b[3]+mm],spots=[]
 const here=[0,1].filter(u=>!fixed||u===own).map(u=>strip(u,p[u]-long/2,p[u]+long/2,p[1-u],half))
 const gap=b=>Math.hypot(Math.max(0,b[0]-p[0],p[0]-b[2]),Math.max(0,b[1]-p[1],p[1]-b[3]))
 const offer=(kind,u,lo,hi,n,r,like)=>{
  const box=strip(u,lo,hi,n,(like?width(r.o):width(first))/2)
  const blocks=walls.concat(...[0,1].map(v=>v===u||kind!=='branch'?decks(rows,v):[]))
  if(blocks.some(b=>crosses(b,box)))return
  const position=p.slice(),options={...first.options},turned=u===own?first.rotation:u===axis(r.o)?r.o.rotation:u*90
  position[u]=(lo+hi)/2
  position[1-u]=n
  if(like)options.roadWidthMm=width(r.o)
  if(hi-lo!==long){delete options.repeat;options.lengthMm=hi-lo}
  spots.push({kind,box,cost:gap(box)+Math.hypot(position[0]-p[0],position[1]-p[1])/1000,item:{...first,position,rotation:turned,options},id:r.o.instanceId})
 }
 for(const r of rows){
  const cap=width(r.o)/2,body=strip(r.u,r.lo,r.hi,r.n,cap)
  if(!here.some(b=>crosses(b,reach(body,near))))continue
  if(fixed&&r.u!==own){
   const side=Math.sign(p[own]-r.n)||1,from=r.n-side*cap,to=r.n+side*(cap+long)
   if(p[r.u]>=r.lo-half&&p[r.u]<=r.hi+half)offer('branch',own,Math.min(from,to),Math.max(from,to),station(r,p[r.u],half).n,r)
   continue
  }
  offer('on',r.u,r.hi,r.hi+long,r.n,r,true)
  offer('on',r.u,r.lo-long,r.lo,r.n,r,true)
  // Within the length of the street, and level with its end near there.
  const spare=Math.max(0,r.hi-r.lo-long),at=r.lo+clamp(Math.round((p[r.u]-long/2-r.lo)/step)*step,0,spare)
  if(p[r.u]<r.lo-long/2||p[r.u]>r.hi+long/2)continue
  for(const side of [-1,1]){
   const n=bank(r,side,at+EPS,at+long-EPS,half,walls.concat(decks(rows,0),decks(rows,1)))
   if(n!==null)offer('beside',r.u,at,at+long,n,r)
  }
 }
 return spots.sort((a,b)=>a.cost-b.cost)
}
// Where a street that is moved comes to rest. `own` is the ground that goes along
// with it, streets and sidewalks, at the place of the hand. On top of a street that
// runs the same way it is pushed to the nearest side of it, sidewalks included, or
// to its end. `reach` is how near an edge pulls, `from` where the street came from.
// The streets in `follow` keep their end at this one wherever it goes.
function dock(road,own,objects,{reach=0,from=road.position,ends=true,follow=new Set()}={}){
 const {bounds}=root.AtlasConstraints,u=axis(road),v=1-u,z=road.position[2],p=road.position
 const level=objects.filter(o=>Math.abs(o.position[2]-z)<=10&&!o.options?.mapAngleDeg&&
  (o.code==='road.straight'||o.code==='water.stream'||o.code==='sidewalk.paving'&&!o.options.site)).map(o=>({o,b:bounds(o)}))
 const across=level.filter(({o})=>o.code==='road.straight'&&axis(o)!==u)
 // A strip that lies across opens for it, and so do the sidewalks of a street that
 // is crossed. All others are in the way.
 const opens=({o,b})=>axis(o)!==u&&((o.options.repeat||1)>1||!!o.options.pavingGroup)||across.some(({b:c})=>Math.min(c[v+2],b[v+2])-Math.max(c[v],b[v])>EPS&&
  Math.max(b[u]-c[u+2],c[u]-b[u+2])<=(o.options.walkWidthMm||3000)+EPS)
 // Two that end at the same street from its two sides share no more than that one.
 // They stand in one line there or side by side, but never half in front of each other.
 const base=bounds(road),reaches=(b,c)=>b[u]<=c[u+2]+EPS&&b[u+2]>=c[u]-EPS
 const faces=({o,b})=>o.code==='road.straight'&&across.some(({b:c})=>Math.min(c[v+2],b[v+2])-Math.max(c[v],b[v])>EPS&&reaches(b,c)&&reaches(base,c)&&
  Math.min(base[u+2],b[u+2])<=c[u+2]+NEAR&&Math.max(base[u],b[u])>=c[u]-NEAR)
 const wall=level.filter(r=>r.o.code==='sidewalk.paving'?!opens(r):axis(r.o)===u).map(r=>({...r,opposite:faces(r)}))
 const inLine=(r,mate)=>!!mate&&r.opposite&&Math.abs(r.o.position[v]-mate.o.position[v])<=EPS
 const move=(b,d)=>[b[0]+d[0],b[1]+d[1],b[2]+d[0],b[3]+d[1]],aside=d=>u?[d,0]:[0,d]
 // `mate` is the one across the street that this one is put in line with.
 const free=(d,mate)=>!own.some((b,i)=>wall.some(r=>i||!r.opposite?crosses(move(b,d),r.b):!inLine(r,mate)&&
  (reach?Math.min(b[v+2]+d[v],r.b[v+2])-Math.max(b[v]+d[v],r.b[v])>EPS:crosses(move(b,d),r.b))))
 const none={shift:[0,0],label:'',ids:[]},clear=free([0,0])
 let best=null
 const offer=(d,cost,r,label,far=clear?reach:FAR,mate)=>{
  if(cost>far||best&&cost>=best.cost-EPS||!free(d,mate))return
  best={shift:d,cost,r,label,mate}
 }
 if(!clear)for(const r of wall)if(r.opposite){
  const d=r.o.position[v]-p[v]
  offer(aside(d),Math.abs(d),r,'맞은편 차도와 한 줄로 맞춤',FAR,r)
 }
 for(const [i,b] of own.entries())for(const r of wall)if(!i&&r.opposite||Math.min(b[u+2],r.b[u+2])-Math.max(b[u],r.b[u])>EPS)
  for(const d of [r.b[v+2]-b[v],r.b[v]-b[v+2]]){
   // From the middle of the other street it goes back to the side it came from.
   const back=Math.sign(d)===Math.sign(from[v]-(r.b[v]+r.b[v+2])/2)?0:2*EPS
   offer(aside(d),Math.abs(d)+back,r,r.opposite?'맞은편 차도 옆에 맞춤':r.o.code==='road.straight'?'기존 차도 옆에 맞춤':r.o.code==='water.stream'?'하천 옆에 맞춤':'보도 옆에 맞춤')
  }
 // A lot is in nobody's way. The street only lies against its outer side.
 const lots=reach?objects.filter(o=>o.code==='sidewalk.paving'&&o.options.site&&!o.options.mapAngleDeg&&Math.abs(o.position[2]-z)<=10).map(o=>({o,b:bounds(o)})):[]
 for(const r of lots)for(const b of own)if(Math.min(b[u+2],r.b[u+2])-Math.max(b[u],r.b[u])>EPS)
  for(const [k,d] of [[v+2,r.b[v+2]-b[v]],[v,r.b[v]-b[v+2]]])
   if(Math.abs(d)<=reach&&root.AtlasPlots.ends(r,lots,k)&&!own.some(q=>crosses(move(q,aside(d)),r.b)))offer(aside(d),Math.abs(d),r,'대지 옆에 맞춤',reach)
 // Across the tip of another street it ends level with that, like one that is drawn.
 if(clear&&!best&&reach&&Math.abs(p[v]-from[v])>EPS){
  const half=width(road)/2,box=bounds(road),over=across.filter(({o,b})=>!follow.has(o.instanceId)&&crosses(b,box)),n=clean(over.map(r=>interval(r.o)),p[v],half),d=n-p[v]
  const tip=over.find(({b})=>Math.abs(b[v]-n+half)<=EPS||Math.abs(b[v+2]-n-half)<=EPS)
  if(tip&&Math.abs(d)>EPS)offer(aside(d),Math.abs(d),tip,'차도 끝에 맞춤',half)
 }
 // On the last stretch of a street its end is nearer than its side.
 if(!clear)for(const r of wall)if(r.o.code==='road.straight'&&!r.opposite){
  const off=r.o.position[v]-p[v],half=length(road)/2
  for(const d of [r.b[u+2]-(p[u]-half),r.b[u]-(p[u]+half)]){
   const to=u?[off,d]:[d,off]
   offer(to,Math.hypot(...to),r,'차도 연결')
  }
 }
 if(!clear&&!best)return none
 const result=best||{...none}
 // A street that nearly meets the one across, or just passes it, ends at its kerb.
 if(ends&&reach&&result.label!=='차도 연결'){
  const [a,z2]=[p[u]-length(road)/2,p[u]+length(road)/2],n=p[v]+result.shift[v]
  let near=null
  for(const {o,b} of across)if(n>=b[v]-EPS&&n<=b[v+2]+EPS)for(const line of [b[u],b[u+2]])for(const end of [a,z2]){
   const d=line-end,to=[...result.shift]
   to[u]+=d
   if(Math.abs(d)<=reach&&!(near&&Math.abs(d)>=Math.abs(near.d))&&free(to,result.mate))near={d,to,o,line}
  }
  if(near){
   result.shift=near.to
   if(Math.abs(near.d)>EPS)Object.assign(result,{label:result.label||'차도 연결',end:near.line,across:near.o})
  }
 }
 const hits=[result.r?.o,result.across].filter(Boolean),end=own.map(b=>move(b,result.shift)),lines=[]
 if(result.r&&result.label!=='차도 연결'){
  const {b}=result.r,at=result.mate?result.r.o.position[v]:Math.min(...end.flatMap(q=>[Math.abs(q[v]-b[v+2]),Math.abs(q[v+2]-b[v+2])]))<=EPS?b[v+2]:b[v]
  const lo=Math.min(b[u],...end.map(q=>q[u])),hi=Math.max(b[u+2],...end.map(q=>q[u+2]))
  lines.push(u?[[at,lo,z],[at,hi,z]]:[[lo,at,z],[hi,at,z]])
 }
 return {shift:result.shift,label:result.label,ids:hits.map(o=>o.instanceId),lines}
}
root.AtlasRoadStroke={start,extend,plan,fit,pull,place,dock}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasRoadStroke
})(globalThis)
