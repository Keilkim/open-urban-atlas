// An editable road is a straight run in plan millimetres. Only turns are
// committed while dragging. The current leg can still shrink or be retraced.
(function(root){
'use strict'
const STEP=7200,MAX=12*STEP,MIN=100,EPS=1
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
function start(first,objects,snap=true){
 const p=first.position.slice(0,2)
 const existing=objects.filter(o=>o.code==='road.straight'&&o.position[2]===first.position[2]).map(interval)
 return {first,snap,existing,guides:guides(existing),nodes:[p],point:p,u:null,trail:[p],threshold:clamp(width(first)/4,900,1800)}
}
function extend(state,point){
 const {nodes,threshold,point:previous}=state,base=nodes[0]
 const p=base.map((n,i)=>n+Math.round((point[i]-n)/100)*100)
 const corner=nodes.at(-1),x=Math.abs(p[0]-corner[0]),y=Math.abs(p[1]-corner[1])
 state.point=p
 state.raw=point.slice(0,2)
 // Do not lock an axis from the first wobbly pixel after pointerdown.
 if(state.u===null||nodes.length===1&&(Math.abs(previous[state.u]-base[state.u])<threshold||Math.max(x,y)<threshold)){
  if(Math.max(x,y))state.u=y>x?1:0
  state.trail=[base,p]
  return
 }
 const u=state.u,v=1-u
 if(nodes.length>1&&Math.abs(p[u]-corner[u])<=threshold/3){
  nodes.pop()
  state.u=v
  state.trail=[nodes.at(-1),p]
  return
 }
 // A turn requires sustained transverse motion over a recent stretch.
 // A diagonal drag has transverse displacement but no such stretch.
 const trail=state.trail
 if(Math.abs(p[v]-corner[v])>=threshold&&Math.abs(p[u]-corner[u])>=threshold){
  for(let i=trail.length-1;i>=0;i--){
   const across=Math.abs(p[v]-trail[i][v])
   if(across<threshold)continue
   if(Math.abs(p[u]-trail[i][u])<across*.45){
    const bend=corner.slice()
    bend[u]=p[u]
    nodes.push(bend)
    state.u=v
    state.trail=[bend,p]
    return
   }
   break
  }
 }
 const last=trail.at(-1)
 if(Math.max(Math.abs(p[0]-last[0]),Math.abs(p[1]-last[1]))>=100){
  trail.push(p)
  if(trail.length>64)trail.shift()
 }
}

// Snap a perpendicular stroke to the last usable centre on an open end.
// The first straight stroke rounds to whole modules, so the last tile may
// extend past the mouse by half a module. Leave the middle of short links
// available for intentional T junctions.
function station(r,n,half){
 const lo=r.lo+half,hi=r.hi-half
 const reach=Math.min(half,STEP/2,(hi-lo)/3)
 if(n<lo+reach)return {n:lo,side:-1}
 if(n>hi-reach)return {n:hi,side:1}
 return {n,side:0}
}

// A junction is shared asphalt, not another placed object. Extend the
// incoming run to the far curb and clamp the joint inside a short end.
function align(leg,existing,half){
 const {u,a,b,n}=leg
 let nearest=Infinity,parallel=null,through=null
 for(const r of existing){
  if(u===r.u){
   const d=Math.abs(n-r.n)
   const gap=Math.max(r.lo-Math.max(a,b),Math.min(a,b)-r.hi)
   if(gap<=STEP/2+700&&d<nearest&&d<=(gap<=0?width(r.o)/2:700)){
    nearest=d
    parallel=r
   }
   continue
  }
  if(r.hi-r.lo<half*2||n<r.lo-700||n>r.hi+700)continue
  const cap=width(r.o)/2
  // Crossing the tip of a road can leave a tiny fourth arm even though
  // both pointer endpoints are far from that road. Align the near edge
  // to the open end without shortening the through stroke.
  if(Math.min(a,b)<r.n-cap&&Math.max(a,b)>r.n+cap){
   const end=station(r,n,half),distance=Math.abs(end.n-n)
   if(end.side&&distance<=700&&distance<(through?.distance??Infinity))
    through={...end,distance}
  }
  for(const end of ['a','b']){
   const distance=Math.abs(leg[end]-r.n)
   if(distance>cap+700||distance>=(leg[end+'Hit']?.distance??Infinity))continue
   leg[end+'Hit']={distance,cap,line:r.n,...station(r,n,half)}
  }
 }
 const {aHit,bHit}=leg
 const hit=!aHit||bHit?.distance<aHit.distance?bHit:aHit
 if(parallel)leg.n=parallel.n
 else if(aHit?.side&&aHit.side===bHit?.side){
  // When closing a block, the two banks may differ by a few grid cells.
  // Meet the outer one so neither bank protrudes as a tiny third arm.
  leg.n=aHit.side<0?Math.min(aHit.n,bHit.n):Math.max(aHit.n,bHit.n)
 }
 else if(aHit?.side||bHit?.side)leg.n=aHit?.side?aHit.n:bHit.n
 else if(hit)leg.n=hit.n
 else if(through)leg.n=through.n
}

function segments(state){
 const {nodes,point,first,existing,snap}=state
 const half=width(first)/2
 if(state.u===null||nodes.length===1&&point[state.u]===nodes[0][state.u])return [interval(first)]
 const legs=nodes.map((p,i)=>{
  const q=nodes[i+1]||point,u=i===nodes.length-1?state.u:Number(q[0]===p[0])
  const leg={u,n:p[1-u],a:p[u],b:q[u]}
  if(snap)align(leg,state.guides,half)
  return leg
 })
 // At a closed loop the two otherwise free ends also form a bend.
 // Their cap is half the carriageway, not half the 7.2 m module.
 const head=legs[0],tail=legs.at(-1),reach=snap?Math.min(half,STEP/2):0
 if(legs.length>=4&&head.u!==tail.u&&Math.abs(tail.b-head.n)<=reach&&Math.abs(head.a-tail.n)<=reach){
  if(!tail.aHit&&!tail.bHit)tail.n=head.a
  head.aHit={line:tail.n,cap:half}
  tail.bHit={line:head.n,cap:half}
 }
 return legs.map(({u,n,a,b,aHit,bHit},i)=>{
  const dir=Math.sign(b-a)||1
  const rotation=u*90+(dir<0?180:0)
  // Maintain the pre-existing first-module anchor and repetition count
  // on isolated straight strokes. Bends and junctions use exact stations.
  const modular=legs.length===1&&!aHit&&!bHit
  if(modular){
   b=a+dir*STEP*Math.round(Math.abs(state.raw[u]-a)/STEP)
  }
  // A short turn on a wide road still needs an arm outside the shared
  // square. A fixed module cap could bury it and leave its stripes inside.
  const cap=legs.length>1?half:STEP/2
  const from=i>0?legs[i-1].n-dir*half:aHit?aHit.line-dir*aHit.cap:a-dir*cap
  const to=i<legs.length-1?legs[i+1].n+dir*half:bHit?bHit.line+dir*bHit.cap:b+dir*cap
  const run={u,n,lo:Math.min(from,to),hi:Math.max(from,to),o:{...first,rotation}}
  // The pointer may already cover a neighbouring strip even when rounding
  // the new run to whole modules pulls its last cap back by several metres.
  const end=modular?state.raw[u]+dir*cap:to
  if(snap)for(const r of existing){
   if(!collinear(run,r))continue
   if(r.lo>run.hi&&r.lo-Math.max(run.hi,end)<=700)run.hi=r.lo
   if(r.hi<run.lo&&Math.min(run.lo,end)-r.hi<=700)run.lo=r.hi
  }
  return run
 })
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
function plan(state){
 const {existing,first}=state,groups=[],lines=new Map()
 const runs=segments(state)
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
root.AtlasRoadStroke={start,extend,plan}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasRoadStroke
})(globalThis)
