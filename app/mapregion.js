// Crop the original east/south survey, in metres, before either conversion.
// A single parcel or path can intersect a concave selection in several pieces.
globalThis.AtlasMapRegion=(()=>{
'use strict'
const eps=1e-7
const equal=(a,b)=>Math.abs(a[0]-b[0])<=eps&&Math.abs(a[1]-b[1])<=eps
const cross=(x,y,u,v)=>x*v-y*u
const turn=(a,b,c)=>cross(b[0]-a[0],b[1]-a[1],c[0]-a[0],c[1]-a[1])
const twice=r=>r.reduce((area,p,i)=>area+turn(r[0],r.at(i-1),p),0)
const point=p=>Array.isArray(p)&&p.length===2&&[p[0],p[1]].every(v=>Number.isFinite(v)&&Math.abs(v)<=1e7)
function ring(points){
 const r=[]
 for(const p of points)if(!r.length||!equal(r.at(-1),p))r.push(p.slice())
 if(r.length>1&&equal(r[0],r.at(-1)))r.pop()
 return r
}
function bounds(points){
 let l=Infinity,t=l,r=-l,b=-l
 for(const [x,y] of points){l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y)}
 return {l,t,r,bottom:b}
}
const overlaps=(u,v)=>u.l<=v.r+eps&&u.r>=v.l-eps&&u.t<=v.bottom+eps&&u.bottom>=v.t-eps
const within=(p,box)=>p[0]>=box.l-eps&&p[0]<=box.r+eps&&p[1]>=box.t-eps&&p[1]<=box.bottom+eps
function segment(a,b){
 const dx=b[0]-a[0],dy=b[1]-a[1]
 return {a,b,dx,dy,len:Math.hypot(dx,dy),l:Math.min(a[0],b[0]),t:Math.min(a[1],b[1]),
  r:Math.max(a[0],b[0]),bottom:Math.max(a[1],b[1]),splits:[a,b]}
}
const edges=r=>r.map((p,i)=>segment(p,r[(i+1)%r.length]))
const on=(p,s)=>within(p,s)&&Math.abs(turn(s.a,s.b,p))<=eps*s.len
function touches(a,b){
 if(!overlaps(a,b))return false
 return on(a.a,b)||on(a.b,b)||on(b.a,a)||on(b.b,a)||
  turn(a.a,a.b,b.a)*turn(a.a,a.b,b.b)<0&&turn(b.a,b.b,a.a)*turn(b.a,b.b,a.b)<0
}
function valid(input){
 if(!Array.isArray(input)||input.length<3||input.length>65||!Array.from(input).every(point))return false
 const closed=equal(input[0],input.at(-1)),r=ring(input)
 if(r.length<3||r.length>64||r.length!==input.length-Number(closed)||Math.abs(twice(r))<2-eps)return false
 const b=bounds(r)
 if(b.r-b.l<1-eps||b.bottom-b.t<1-eps)return false
 const list=edges(r)
 for(let i=0;i<r.length;i++){
  const a=list[i],b=list.at(i-1)
  if(on(a.b,b)||on(b.a,a))return false
  for(let j=i+2;j<r.length;j++)if((i||j!==r.length-1)&&touches(a,list[j]))return false
 }
 return true
}
// 1 inside, -1 outside, 0 on the boundary. For shared segments also
// identify which side has area; only equal directions have a common interior.
function side(list,p,direction){
 let inside=false
 for(const s of list){
  if(p[1]<s.t-eps||p[1]>s.bottom+eps||p[0]>s.r+eps)continue
  if(on(p,s))return direction?(direction.dx*s.dx+direction.dy*s.dy>0?1:-1):0
  if((s.a[1]>p[1])!==(s.b[1]>p[1])&&p[0]<s.a[0]+s.dx*(p[1]-s.a[1])/s.dy)inside=!inside
 }
 return inside?1:-1
}
function split(a,b,both){
 if(!touches(a,b))return
 let common=false
 for(const p of [a.a,a.b])if(on(p,b)){
  if(both)b.splits.push(p)
  common=true
 }
 for(const p of [b.a,b.b])if(on(p,a)){a.splits.push(p);common=true}
 if(common)return
 const d=cross(a.dx,a.dy,b.dx,b.dy)
 if(!d)return
 const t=cross(b.a[0]-a.a[0],b.a[1]-a.a[1],b.dx,b.dy)/d
 const p=[a.a[0]+a.dx*t,a.a[1]+a.dy*t]
 a.splits.push(p)
 if(both)b.splits.push(p)
}
function visit(s,fn){
 const points=s.splits
 if(points.length>2)points.sort((p,q)=>(p[0]-q[0])*s.dx+(p[1]-q[1])*s.dy)
 let a=points[0]
 for(let i=1;i<points.length;i++){
  const b=points[i]
  if(equal(a,b))continue
  fn(a,b,[(a[0]+b[0])/2,(a[1]+b[1])/2])
  a=b
 }
}
function lines(points,fence,emit){
 let run=[]
 function flush(){if(run.length>1)emit(run);run=[]}
 for(let i=1;i<points.length;i++){
  const s=segment(points[i-1],points[i])
  if(s.len<=eps)continue
  for(const f of fence)split(s,f,false)
  visit(s,(a,b,m)=>{
   if(side(fence,m)<0){flush();return}
   if(run.length&&!equal(run.at(-1),a))flush()
   if(!run.length)run.push(a.slice())
   run.push(b.slice())
  })
 }
 flush()
}
function invalid(){throw Error('선택 경계와 지도 도형의 교차점을 확인하세요.')}
const key=p=>Math.round(p[0]/eps)+','+Math.round(p[1]/eps)
// The shell runs counterclockwise in numeric XY, holes clockwise. After
// splitting both boundaries at all crossings, take every directed edge
// inside the opposite polygon. Following the interior side yields all
// islands, even when a crop cuts a hole open in an exterior ring.
function polygons(item,region,emit){
 const polygon=[item.points,...item.holes||[]].flatMap((ps,i)=>{
  const r=ring(ps)
  if(r.length<3)return []
  if((twice(r)<0)!==!!i)r.reverse()
  return edges(r)
 })
 if(!polygon.length)return
 const fence=edges(region),graph=new Map()
 let clipped=false
 function connect(a,b){
  const id=key(a)
  if(!graph.has(id))graph.set(id,[])
  graph.get(id).push({a,b})
 }
 for(const s of polygon){
  for(const f of fence)split(s,f,true)
  visit(s,(a,b,m)=>{
   if(side(fence,m,s)>0)connect(a,b)
   else clipped=true
  })
 }
 for(const f of fence)visit(f,(a,b,m)=>{
  if(side(polygon,m)>0){connect(a,b);clipped=true}
 })
 const shells=[],holes=[]
 for(const [start,queue] of graph)while(queue.length){
  const points=[]
  let {a,b}=queue.pop()
  points.push(a.slice())
  while(key(b)!==start){
   points.push(b.slice())
   const next=graph.get(key(b))
   if(!next?.length)invalid()
   let choice=0
   if(next.length>1){
    const dx=b[0]-a[0],dy=b[1]-a[1]
    let best=-Infinity
    for(const [i,e] of next.entries()){
     const u=e.b[0]-b[0],v=e.b[1]-b[1]
     const angle=Math.atan2(cross(dx,dy,u,v),dx*u+dy*v)
     if(angle>best){best=angle;choice=i}
    }
   }
   a=b;b=next.splice(choice,1)[0].b
  }
  const size=twice(points)
  if(size>eps)shells.push({points,holes:[]})
  else if(size< -eps)holes.push(points)
 }
 for(const hole of holes){
  const shell=shells.find(s=>side(edges(s.points),hole[0])>=0)
  if(!shell)invalid()
  shell.holes.push(hole)
 }
 for(const piece of shells)emit(piece,clipped)
}
function clip(data,crop){
 if(!crop?.ring)return data
 if(!valid(crop.ring))throw Error('선택 영역은 가로·세로 1 m, 넓이 1 m² 이상이며 경계가 서로 교차하지 않아야 해요.')
 const r=ring(crop.ring)
 if(twice(r)<0)r.reverse()
 const box=bounds(r),fence=edges(r)
 const out={...data,roads:[],buildings:[],features:[],areas:[]}
 const copy=o=>o.tags?{...o,tags:{...o.tags}}:{...o}
 for(const f of data.features||[]){
  if(within(f.point,box)&&side(fence,f.point)>=0)out.features.push({...copy(f),point:f.point.slice()})
 }
 for(const line of data.roads||[])if(overlaps(bounds(line.points),box))
  lines(line.points,fence,points=>out.roads.push({...copy(line),points}))
 for(const field of ['buildings','areas'])for(const item of data[field]||[]){
  if(!overlaps(bounds(item.points),box))continue
  polygons(item,r,({points,holes},clipped)=>{
   const part={...copy(item),points}
   if(field==='buildings')points.push(points[0].slice())
   if(field==='areas'||holes.length||item.holes)part.holes=holes
   if(field==='areas'&&clipped)part.clipped=true
   out[field].push(part)
  })
 }
 return out
}
return {valid,clip}
})()
