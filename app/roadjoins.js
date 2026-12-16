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
  low:o.position[u]-half,high:o.position[u]+half,r:classes[o.options.roadClass||'local'][1],nodes:[]}
}
function resolve(objects){
 const roads=objects.filter(o=>o.code==='road.straight').map(frame)
 const byId=new Map(),corners=[],nodes=[]
 // The early exit compares the left edge. A wider section can reach
 // this road even if a narrower section on the same axis falls short.
 const vertical=roads.filter(o=>o.u===1).sort((a,b)=>(a.p[0]-a.h)-(b.p[0]-b.h))
 for(const a of roads)if(!a.u)for(const b of vertical){
  const x=b.p[0],y=a.p[1]
  if(x-b.h>a.high+eps)break
  if(x+b.h<a.low-eps||y+a.h<b.low-eps||y-a.h>b.high+eps||a.p[2]!==b.p[2])continue
  const arms=(o,t,h)=>[-1,1].filter(s=>(s>0?o.high-t:t-o.low)>h+eps)
  const X=arms(a,x,b.h),Y=arms(b,y,a.h)
  if(!X.length||!Y.length)continue
  // A corner touch or a side scrape is not a branch. One street must
  // reach across the entire mouth of the other street.
  if(!(a.low<=x-b.h+eps&&a.high>=x+b.h-eps||b.low<=y-a.h+eps&&b.high>=y+a.h-eps))continue
  const kind=['bend','tee','cross'][X.length+Y.length-2]
  // Keep the class reference separate from the drawing preference. Each
  // metre added on one side of the widest road adds a metre to the return.
  const {target,preferred}=design(kind,Math.max(a.r,b.r),Math.max(a.h,b.h))
  const node={x,y,z:a.p[2],kind,ids:[a.id,b.id],target,preferred}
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
     let room=s*((s>0?road.high:road.low)-n.t)-n.h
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
 for(const road of roads){
  if(!road.nodes.length)continue
  const join={edges:[],centers:[],trims:[],arcs:[],info:[]}
  byId.set(road.id,join)
  const {dir,u,p,h}=road
  const transverse=u?-dir:dir
  for(const {node,t,h:cross,arms,other} of road.nodes){
   const {kind,target,preferred,radius:r}=node,bend=kind==='bend'
   join.info.push({kind,target,preferred,radius:r})
   const mid=(t-p[u])*dir
   const range=(a,b)=>({from:mid+Math.min(a*dir,b*dir),to:mid+Math.max(a*dir,b*dir)})
   const opening=range(-cross-(arms.includes(-1)?r:0),cross+(arms.includes(1)?r:0))
   if(bend)join.trims.push(opening)
   else{
    join.centers.push(range(-cross,cross))
    // Keep the through road's opposite edge visible regardless of depth
    // order. At a four-way crossing only the horizontal road fills the core.
    if(kind==='tee'&&arms.length===1||kind==='cross'&&u)join.trims.push(range(-cross,cross))
   }
   for(const normal of other){
    const sign=normal*transverse
    join.edges.push({...opening,sign})
    for(const side of arms){
     if(!r&&!bend)continue
     join.arcs.push({kind,mid,cross,r,along:side*dir,sign})
     if(!u&&r)corners.push({x:t+side*cross,y:p[1]+normal*h,sx:side,sy:normal,r,z:p[2],
      ids:node.ids})
    }
   }
  }
 }
 // Keep the original paving in the scene. Moving or removing an intersecting
 // road reveals its hidden portion again, including partially cut strips.
 root.AtlasIntersections?.decorate(objects,roads,byId,nodes,corners)
 const paving=root.AtlasSideCorners?.layout(objects,roads,corners)??{covered:new Set(),curves:new Map()}
 return {byId,corners,nodes,...paving}
}

// Draw each road's own 45° share. The two halves meet on their common
// diagonal even when one arm is wider. A bend gets a continuous outer
// edge and centre lines. A junction leaves its centre clear.
function draw(item,half,paint){
 const {point,face,outline,detail,fill,white,yellow,edges,centers}=paint
 for(const {kind,mid,cross,r,along,sign,scramble} of item.joins.arcs){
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
// Choose a tile origin once for a stroke. Both incident edges must lie on
// tile boundaries, including when the road and sidewalk module sizes differ.
function alignPaving(entry,network,targetId){
 const p=entry.position
 let best,score=Infinity
 for(const c of network.corners){
  if(c.z!==p[2]||targetId&&!c.ids.includes(targetId))continue
  const u=(p[0]-c.x)*c.sx,v=(p[1]-c.y)*c.sy
  if(Math.min(u,v)<0||Math.min(Math.abs(u-1500),Math.abs(v-1500))>900)continue
  if(u+v>=score)continue
  score=u+v
  const center=x=>1500+3000*Math.floor(x/3000)
  best=[c.x+c.sx*center(u),c.y+c.sy*center(v),p[2]]
 }
 if(best)entry.position=best
}
root.AtlasRoadJoins={classes,design,resolve,draw,outside,alignPaving}
})(globalThis)
