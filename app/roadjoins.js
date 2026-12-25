// Junctions are derived from straight segments, never inserted as crossing
// recipes. Keep edits reversible by describing cuts in each owner's frame.
(function(root){
'use strict'
const classes={local:['국지도로',6000],collector:['집산도로',10000],minor:['보조간선도로',12000],major:['주간선도로',15000]}
// Both straight recipes and imported streets use this before limiting a
// return to the clear space along its two banks. All lengths are in mm.
function design(kind,classRadius,halfWidth){
 const target=kind==='bend'?classes.local[1]:classRadius
 return {target,preferred:target+Math.max(0,halfWidth-3600)}
}
const eps=10
function frame(o){
 const u=o.rotation%180?1:0,v=1-u
 const half=(o.options.lengthMm||7200*(o.options.repeat||1))/2
 return {id:o.instanceId,u,v,dir:o.rotation>=180?-1:1,p:o.position,h:(o.options.roadWidthMm||7200)/2,
  low:o.position[u]-half,high:o.position[u]+half,r:classes[o.options.roadClass||'local'][1],nodes:[],edits:o.options.intersections}
}
// A long street is stored in several pieces, see streetruns.js. A corner that comes
// to lie near their joint is that of one street running through.
function whole(pieces){
 const lines=new Map(),streets=[]
 for(const o of pieces){
  const key=[o.u,Math.round(o.p[o.v]),o.p[2],o.h].join('/')
  if(!lines.has(key))lines.set(key,[])
  lines.get(key).push(o)
 }
 for(const list of lines.values()){
  let last=null
  for(const o of list.length>1?list.sort((a,b)=>a.low-b.low):list){
   if(last&&Math.abs(o.low-last.high)<=eps){last.high=o.high;last.parts.push(o)}
   else streets.push(last={...o,parts:[o]})
  }
 }
 // At another width it goes on as well. `on` is what lies there at either end.
 const starts=new Map(),key=(o,x)=>[o.u,o.p[2],Math.round(x/eps)].join('/')
 for(const o of streets){
  o.on=[]
  for(const p of o.parts)p.nodes=o.nodes
  starts.set(key(o,o.low),[...starts.get(key(o,o.low))||[],o])
 }
 const within=(a,b)=>Math.abs(a.p[a.v]-b.p[b.v])<=b.h-a.h+eps
 for(const o of streets)for(const x of [-eps,0,eps])for(const next of starts.get(key(o,o.high+x))||[])
  if(Math.abs(next.low-o.high)<=eps&&(within(o,next)||within(next,o))){o.on[1]=next;next.on[0]=o}
 return streets
}
// The pieces that own a corner. An edit that a file has for one of them stays.
function owners(a,x,b,y){
 const at=(road,t)=>road.parts.find(o=>o.high>=t)||road.parts.at(-1),own=[at(a,x),at(b,y)]
 if(a.parts.length+b.parts.length<3)return own
 const mouth=(road,t,h)=>road.parts.filter(o=>o.high>t-h+eps&&o.low<t+h-eps)
 for(const p of mouth(a,x,b.h))for(const q of mouth(b,y,a.h))if(p.edits?.some(e=>e.roadId===q.id))return [p,q]
 return own
}
// How large a rounded corner can get before it reaches a stream.
function clear(waters,{x,y,z},w,h,X,Y){
 let most=Infinity
 for(const {b,z:level} of waters)if(Math.abs(level-z)<=eps)for(const sx of X)for(const sy of Y){
  const cx=x+sx*w,cy=y+sy*h,ahead=[sx>0?b[2]-cx:cx-b[0],sy>0?b[3]-cy:cy-b[1]]
  if(ahead.some(n=>n<=eps))continue
  const u=Math.max(0,sx>0?b[0]-cx:cx-b[2]),v=Math.max(0,sy>0?b[1]-cy:cy-b[3])
  most=Math.min(most,Math.floor((u+v+Math.sqrt(2*u*v))/100)*100)
 }
 return most
}
// A house never loses the ground below it. The curve passes in front of its nearest
// corner, as a straight kerb runs along its side, and is no sharper than that takes.
// `sx` and `sy` point from the corner of the two streets into the block.
function beside(houses,{x,y,z},sx,sy,r){
 let most=r
 for(const {o,b,z:level} of houses){
  const u=sx>0?b[0]-x:x-b[2],v=sy>0?b[1]-y:y-b[3]
  if(u>=most||v>=most||level<z-1000||(sx>0?b[2]-x:x-b[0])<=eps||(sy>0?b[3]-y:y-b[1])<=eps)continue
  let near=[[Math.max(0,u),Math.max(0,v)]]
  if(o.options.mapAngleDeg){
   const {cut}=root.AtlasSideCorners,ring=root.AtlasConstraints.footprint(o,b).map(p=>[sx*(p[0]-x),sy*(p[1]-y)])
   near=cut(cut(ring,false,1,0,0),false,0,1,0)
  }
  for(const [u,v] of near)most=Math.min(most,Math.floor((u+v+Math.sqrt(2*Math.max(0,u*v))+eps)/100)*100)
 }
 return Math.max(0,most)
}
// What makes a corner sharper than its streets alone would.
const isHouse=o=>!!root.AtlasConstraints?.isBuilding(o)&&!o.options.mount
const holds=o=>o.code==='water.stream'||isHouse(o)
const standing=o=>({o,b:root.AtlasConstraints.bounds(o),z:o.position[2]||0})
// The radii that more houses would leave to these corners. Empty if none gets smaller.
function narrowed(corners,houses){
 const list=houses.filter(isHouse).map(standing),left=corners.map(c=>beside(list,c,c.sx,c.sy,c.r))
 return corners.some((c,i)=>left[i]<c.r)?left.join():''
}
function resolve(objects){
 const pieces=objects.filter(o=>o.code==='road.straight').map(frame),roads=whole(pieces)
 const byId=new Map(),corners=[],nodes=[],waters=objects.filter(o=>o.code==='water.stream').map(o=>({b:root.AtlasConstraints.bounds(o),z:o.position[2]}))
 const houses=roads.length>1?objects.filter(isHouse).map(standing):[]
 // The early exit compares the left edge. A wider section can reach
 // this road even if a narrower section on the same axis falls short.
 const vertical=roads.filter(o=>o.u===1).sort((a,b)=>(a.p[0]-a.h)-(b.p[0]-b.h))
 for(const a of roads)if(!a.u)for(const b of vertical){
  const x=b.p[0],y=a.p[1]
  if(x-b.h>a.high+eps)break
  if(x+b.h<a.low-eps||y+a.h<b.low-eps||y-a.h>b.high+eps||a.p[2]!==b.p[2])continue
  const reach=(o,t,s)=>s>0?o.high-t:t-o.low
  const arms=(o,t,h)=>[-1,1].filter(s=>reach(o,t,s)>h-eps&&(reach(o,t,s)>h+eps||o.on[s>0?1:0]))
  const X=arms(a,x,b.h),Y=arms(b,y,a.h)
  if(!X.length||!Y.length)continue
  // A corner touch or a side scrape is not a branch. One street must
  // reach across the entire mouth of the other street.
  if(!(a.low<=x-b.h+eps&&a.high>=x+b.h-eps||b.low<=y-a.h+eps&&b.high>=y+a.h-eps))continue
  // Right beside the mouth, where another width begins, the corner is that of the
  // part that runs through.
  if([[a,x,b.h],[b,y,a.h]].some(([o,t,h])=>[-1,1].some(s=>reach(o,t,-s)<=eps-h&&reach(o.on[s>0?0:1]||o,t,-s)>=h-eps)))continue
  const kind=['bend','tee','cross'][X.length+Y.length-2]
  // Keep the class reference separate from the drawing preference. Each
  // metre added on one side of the widest road adds a metre to the return.
  const own=owners(a,x,b,y)
  const {target,preferred}=design(kind,Math.max(own[0].r,own[1].r),Math.max(a.h,b.h))
  const node={x,y,z:a.p[2],kind,ids:own.map(o=>o.id),streets:[a,b],target,preferred}
  // There is no room for a curve on that side.
  node.sharp=[[a,x,b.h],[b,y,a.h]].map(([o,t,h])=>[-1,1].filter(s=>o.on[s>0?1:0]&&Math.abs(reach(o,t,s)-h)<=eps))
  const free=clear(waters,node,b.h,a.h,X,Y)
  if(free<preferred)node.radius=free
  a.nodes.push({node,t:x,h:b.h,arms:X,other:Y})
  b.nodes.push({node,t:y,h:a.h,arms:Y,other:X})
  nodes.push(node)
 }
 // Only turns on the same bank share room. Staggered T junctions have
 // independent kerbs, even when their mouths almost face one another.
 // A bend trims the full deck, so reserve its space on both banks.
 for(const road of roads){
  const list=road.nodes.sort((a,b)=>a.t-b.t)
  for(const s of [-1,1]){
   const nearest=new Map()
   for(let i=s>0?list.length-1:0;i>=0&&i<list.length;i-=s){
    const n=list[i],banks=n.node.kind==='bend'?[-1,1]:n.other
    if(n.arms.includes(s)){
     let room=n.node.sharp[road.u].includes(s)?Infinity:s*((s>0?road.high:road.low)-n.t)-n.h
     for(const bank of banks){
      const next=nearest.get(bank)
      if(next)room=Math.min(room,(s*(next.t-n.t)-next.h-n.h)/2)
     }
     n.node.radius=Math.max(0,Math.min(n.node.radius??n.node.preferred,Math.floor(room/100)*100))
    }
    for(const bank of banks)nearest.set(bank,n)
   }
  }
 }
 for(const road of pieces){
  if(!road.nodes.length)continue
  const join={edges:[],centers:[],trims:[],arcs:[],info:[]}
  byId.set(road.id,join)
  const {dir,u,p,h}=road,single=road.nodes[0].node.streets[u].parts.length<2
  const transverse=u?-dir:dir
  for(const {node,t,h:cross,arms,other} of road.nodes){
   const {kind,target,preferred,radius}=node,bend=kind==='bend',own=node.ids[u]===road.id
   // Every piece that a corner reaches opens there. One of them draws the curve.
   if(!single&&(t+cross+radius<=road.low+eps||t-cross-radius>=road.high-eps))continue
   // Each corner has its own houses. The node keeps the radius of the streets alone.
   const turn=(side,normal)=>{
    const at=[t+side*cross,p[1-u]+normal*h],[x,y]=u?at.reverse():at
    if(node.sharp[u].includes(side)||node.sharp[1-u].includes(normal))return 0
    return beside(houses,{x,y,z:p[2]},u?normal:side,u?side:normal,radius)
   }
   const mid=(t-p[u])*dir
   const range=(a,b)=>({from:mid+Math.min(a*dir,b*dir),to:mid+Math.max(a*dir,b*dir)})
   const opening=size=>range(-cross-(arms.includes(-1)?size(-1):0),cross+(arms.includes(1)?size(1):0))
   if(own)join.info.push({kind,target,preferred,radius:bend?turn(arms[0],other[0]):radius})
   if(bend)join.trims.push(opening(side=>turn(side,other[0])))
   else{
    join.centers.push(range(-cross,cross))
    // Keep the through road's opposite edge visible regardless of depth
    // order. At a four-way crossing only the horizontal road fills the core.
    if(kind==='tee'&&arms.length===1||kind==='cross'&&u)join.trims.push(range(-cross,cross))
   }
   for(const normal of other){
    const sign=normal*transverse,open=opening(side=>turn(side,normal)),full=opening(()=>radius)
    // Crossings keep clear of the whole curve. It is back once the house is gone.
    join.edges.push({...open,sign,...(open.from===full.from&&open.to===full.to?{}:{full})})
    for(const side of arms){
     const r=turn(side,normal)
     if(!r&&!bend)continue
     join.arcs.push({kind,mid,cross,r,along:side*dir,sign,...(own?{}:{shared:true})})
     if(own&&!u&&r)corners.push({x:t+side*cross,y:p[1]+normal*h,sx:side,sy:normal,r,z:p[2],
      ids:node.ids})
    }
   }
  }
 }
 // Keep the original paving in the scene. Moving or removing an intersecting
 // road reveals its hidden portion again, including partially cut strips.
 root.AtlasIntersections?.decorate(objects,pieces,byId,nodes,corners)
 const paving=root.AtlasSideCorners?.layout(objects,pieces,corners)??{covered:new Set(),curves:new Map()}
 const bends=paving.masks&&root.AtlasBendWalks?.layout(objects,pieces,byId,paving.masks,paving.covered)
 return {byId,corners,nodes,bends,...paving}
}

// Draw each road's own 45° share. The two halves meet on their common
// diagonal even when one arm is wider. A bend gets a continuous outer
// edge and centre lines. A junction leaves its centre clear.
function draw(item,half,paint){
 const {point,face,outline,detail,fill,white,yellow,edges,centers}=paint
 for(const {kind,mid,cross,r,along,sign,scramble,shared} of item.joins.arcs){
  if(shared)continue
  const bend=kind==='bend'
  const arc=(u,v=u,end=Math.PI/4)=>Array.from({length:17},(_,i)=>{
   const a=end*i/16
   return point(mid+along*(cross+r-(r+u)*Math.sin(a)),sign*(half+r-(r+v)*Math.cos(a)))
  })
  const rim=arc(0)
  const far=bend?arc(2*cross,2*half):[point(mid+along*cross,sign*half)]
  face(rim.concat([...far].reverse()),fill,1,kind==='bend'?'road-bend':'road-return')
  outline(bend?[rim,far]:[rim])
  const stripe=(u,v,w,color,tag)=>{
   // Leave the diagonal entrance free of white edge paint.
   const end=Math.PI/4-(scramble?Math.asin(Math.min(1,1550/(r+u-w))):0)
   if(end<=0)return
   const a=arc(u-w,v-w,end),b=arc(u+w,v+w,end)
   face(a.concat([...b].reverse()),color,1,tag)
   detail([a,b],.34)
  }
  if(item.options.unmarked)continue
  const edge=s=>edges==='both'||edges===(s<0?'left':'right')
  if(edge(sign))stripe(300,300,45,white,'edge-curve')
  if(!bend)continue
  if(edge(-sign))stripe(2*cross-300,2*half-300,45,white,'edge-curve')
  if(centers)for(const offset of [-93,93])stripe(cross+offset,half+offset,47,yellow,'center-curve')
 }
}

// Match the rounded outside of the bend when determining mounting height.
function outside(join,x,y,h){
 return join?.arcs.some(a=>{
  if(a.kind!=='bend')return false
  const dx=a.cross+a.r-a.along*(x-a.mid),dy=h+a.r-a.sign*y
  return dx>=0&&dy>=0&&Math.hypot(dx/(2*a.cross+a.r),dy/(2*h+a.r))>1
 })
}
root.AtlasRoadJoins={classes,design,holds,isHouse,narrowed,resolve,draw,outside}
})(globalThis)
