// A station measures signed distance in mm along one continuous curb return.
// Zero is the corner bisector. Positive stations go towards arm i, negative
// ones towards arm i+1. Road width and world rotation never enter saved cuts.
(function(root){
'use strict'
const R=root.Recipes
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b))
const half=g=>g.r*(g.corner==='round'?Math.PI/4:Math.SQRT1_2)
const limit=g=>Math.floor(g.end-g.h-g.r+half(g))
const wing=1200

// The curb's x-y coordinate, extended into the walk. Blend the offset near
// the bisector so that lanes never invert when the radius is less than the
// 1800 mm ramp depth. On a straight arm the original along-coordinate stays fixed.
function diagonal(g,s,d){
 const a=Math.abs(s),bend=half(g)
 let u=a>=bend?a-bend+g.r:g.corner==='round'?Math.SQRT2*g.r*Math.sin(a/g.r):Math.SQRT2*a
 u-=d*Math.min(1,u/3000)
 return Math.sign(s)*u
}
function station(g,u,d){
 const a=Math.abs(u),v=a>=3000-d?a+d:a/(1-d/3000)
 const s=v>=g.r?v-g.r+half(g):g.corner==='round'?g.r*Math.asin(v/(Math.SQRT2*g.r)):v*Math.SQRT1_2
 return Math.sign(u)*s
}
function fall(g,u,d){
 if(!g.cuts?.length||d>=1800)return 0
 const s=station(g,u,d),cuts=g.cuts
 // Sorted, disjoint runs. Only the intervals on either side can contribute.
 let left=0,right=cuts.length
 while(left<right){
  const mid=(left+right)>>1
  if(cuts[mid].hi<s)left=mid+1
  else right=mid
 }
 const gap=Math.max(0,Math.min((cuts[left]?.lo??Infinity)-s,s-(cuts[left-1]?.hi??-Infinity)))
 return Math.max(0,Math.min(1,(1800-d)/1500)-gap/wing)
}
function point(g,s,d){
 const G=root.AtlasGround,u=diagonal(g,s,d)
 const [x,y]=G.contour(u,d,g)
 return [x,y,G.profile(d,Math.max(x,y),u,g)]
}
const world=(item,i,q)=>R.rot(q,item.rotation+i*90).map((n,j)=>n+item.position[j])

function hit(item,position,reach=600,allowLow=false){
 if(item?.code!==R.junction)return null
 const G=root.AtlasGround
 const [a,b]=R.rot([position[0]-item.position[0],position[1]-item.position[1]],-item.rotation)
 const i=a>=0?(b>=0?0:3):(b>=0?1:2)
 const g=G.sector(G.settings(item),i)
 if(!g.H)return null
 const [x,y]=R.rot([a,b],-i*90),r=g.r
 const u=x-g.h,v=y-g.h
 let best
 // Test both finite straights and the true rounded or mitred return.
 function offer(s){
  const q=point(g,s,0),distance=Math.hypot(x-q[0],y-q[1])
  if(distance<=reach+.001&&(!best||distance<best.distance))
   best={point:world(item,i,q),i,station:s,distance}
 }
 const bend=half(g),end=g.end-g.h-r+bend
 offer(clamp(bend+u-r,bend,end))
 offer(-clamp(bend+v-r,bend,end))
 if(g.corner==='round'&&u<=r&&v<=r)offer(r*(Math.atan2(r-v,r-u)-Math.PI/4))
 if(g.corner==='bevel')offer(clamp((u-v)*Math.SQRT1_2,-bend,bend))
 if(!best||!allowLow&&best.point[2]<item.position[2]+.5)return null
 return best
}

// A full return is a persistent choice, not a stroke at today's radius.
// Its two ends follow the neighbouring crossings and any detached ramp.
// Retain the nominal approach even when its stripes are hidden.
function reach(g,i,side){
 const a=g.arms?.[i]
 if(!a)return g.center+g.w/2
 return Math.max(a.center+a.widthMm/2,a['center'+side]+a['width'+side+'Mm']/2)
}
function readFull(raw){
 if(!Array.isArray(raw)||raw.length>4||new Set(raw).size!==raw.length||
    !Array.from(raw).every(i=>Number.isInteger(i)&&i>=0&&i<=3))
  throw Error('사거리 턱낮춤 모서리를 확인하세요.')
 return [...raw].sort((a,b)=>a-b)
}
function full(item,indices,on=true){
 if(item.code!==R.junction)return item
 const key=item.options.crossingMode==='scramble'&&item.options.scrambleCorners?'scrambleCorners':'fullCorners'
 const enabled=new Set(item.options[key])
 for(const i of readFull(Array.isArray(indices)?indices:[indices])){
  if(on)enabled.add(i)
  else enabled.delete(i)
 }
 const options={...item.options}
 if(enabled.size||key==='scrambleCorners')options[key]=readFull([...enabled])
 else delete options.fullCorners
 return {...item,position:[...item.position],options}
}

// Canonical ordering makes repeated strokes idempotent. Clip saved runs
// after a change of radius or corner style, dropping wholly off-road spans.
function read(raw,g,fullCorners=[]){
 const invalid=()=>{throw Error('사거리 턱낮춤 구간을 확인하세요.')}
 if(!Array.isArray(raw)||raw.length>512)invalid()
 const end=limit(g)
 const cuts=raw.map(c=>{
  if(!c||!Number.isInteger(c.i)||c.i<0||c.i>3||!Number.isSafeInteger(c.lo)||
     !Number.isSafeInteger(c.hi)||c.lo>=c.hi)invalid()
  return {i:c.i,lo:Math.max(-end,c.lo),hi:Math.min(end,c.hi)}
 }).filter(c=>c.lo<c.hi)
 // Only the derived surface combines full and hand-painted cuts. Removing
 // a full return reveals the original strokes and individual landing flags.
 const stationAt=x=>Math.min(end,Math.ceil(half(g)+x-g.h-g.r))
 for(const i of fullCorners)cuts.push({i,
  lo:-stationAt(reach(g,(i+1)%4,'A')),hi:stationAt(reach(g,i,'B'))})
 cuts.sort((a,b)=>a.i-b.i||a.lo-b.lo)
 const merged=[]
 for(const cut of cuts){
  const last=merged[merged.length-1]
  if(last&&last.i===cut.i&&cut.lo<=last.hi)last.hi=Math.max(last.hi,cut.hi)
  else merged.push(cut)
 }
 return merged
}
function range(item,start,end,widthMm=1800){
 if(!start||item.code!==R.junction||end&&start.i!==end.i)return null
 const max=limit(root.AtlasGround.settings(item))
 const a=clamp(Math.round(start.station),-max,max),b=clamp(Math.round(end?.station??start.station),-max,max)
 if(a!==b)return {i:start.i,lo:Math.min(a,b),hi:Math.max(a,b)}
 const w=clamp(Math.round(widthMm),1,2*max),lo=clamp(a-Math.floor(w/2),-max,max-w)
 return {i:start.i,lo,hi:lo+w}
}
function apply(item,start,end,widthMm){
 const cut=range(item,start,end,widthMm)
 if(!cut)return item
 const g=root.AtlasGround.settings(item)
 const cuts=read([...(item.options.cuts||[]),cut],g)
 return {...item,position:[...item.position],options:{...item.options,cuts}}
}
function guide(item,start,end,widthMm){
 const cut=range(item,start,end,widthMm)
 if(!cut)return []
 const {i,lo,hi}=cut,G=root.AtlasGround,g=G.sector(G.settings(item),i)
 const n=Math.ceil((hi-lo)/120)
 return Array.from({length:n+1},(_,j)=>world(item,i,point(g,lo+(hi-lo)*j/n,0)))
}

root.AtlasCornerCuts={hit,range,apply,guide,read,point,fall,diagonal,wing,limit,full,readFull,reach}
})(globalThis)
