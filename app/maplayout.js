// Map input uses metres, east and south positive. Scene objects are editable
// millimetre runs and lots in a common frame centred on the selection.
(function(root){
'use strict'
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const snap=n=>Math.round(n/100)*100
const distance=(p,q)=>Math.hypot(q[0]-p[0],q[1]-p[1])
const maxObjects=1200
const roadTypes=new Set(['residential','living_street','service','unclassified','road',
 'tertiary','secondary','primary','trunk','motorway','tertiary_link','secondary_link',
 'primary_link','trunk_link','motorway_link'])
function roadWidth(tags,fallback){
 const width=String(tags.width??'').match(/^\s*(\d+(?:\.\d+)?)\s*m?\s*$/i)
 const lanes=Number(tags.lanes)
 const metres=Number(width?.[1])||(Number.isInteger(lanes)&&lanes>0?3.2*lanes:
   /^(primary|secondary|tertiary|trunk|motorway)$/.test(tags.highway)?7.2:fallback)
 return root.AtlasGround.dragWidth(metres*1000)
}
function limit(){
 throw Error('선택한 구역에 도로나 건물이 너무 많아요. 범위를 좁혀 주세요.')
}

// Clip each edge separately so leaving and re-entering the selection does
// not create a fictitious road along the boundary.
function clip(a,b,box){
 let lo=0,hi=1
 for(let i=0;i<2;i++){
  const d=b[i]-a[i]
  if(!d){
   if(a[i]<box[i]||a[i]>box[i+2])return
   continue
  }
  const t=(box[i]-a[i])/d,s=(box[i+2]-a[i])/d
  lo=Math.max(lo,Math.min(t,s))
  hi=Math.min(hi,Math.max(t,s))
  if(hi<=lo)return
 }
 const at=t=>t===0?a:t===1?b:[a[0]+t*(b[0]-a[0]),a[1]+t*(b[1]-a[1])]
 return [at(lo),at(hi)]
}
function envelope(points){
 let x=Infinity,y=Infinity,X=-Infinity,Y=-Infinity
 for(const [u,v] of points){
  x=Math.min(x,u);y=Math.min(y,v)
  X=Math.max(X,u);Y=Math.max(Y,v)
 }
 return {x:(x+X)/2,y:(y+Y)/2,w:X-x,h:Y-y}
}

// Weight the direction by length, treating opposite and perpendicular
// edges identically. A lone diagonal street becomes one straight run.
function dominant(links,lots){
 let x=0,y=0,longest=0,best=0
 function edge(a,b){
  const weight=distance(a,b),angle=Math.atan2(b[1]-a[1],b[0]-a[0])*4
  x+=weight*Math.cos(angle)
  y+=weight*Math.sin(angle)
  if(weight>longest){longest=weight;best=angle}
 }
 for(const {a,b} of links)edge(a,b)
 if(!links.length)for(const {points} of lots){
  let prev=points.at(-1)
  for(const p of points){edge(prev,p);prev=p}
 }
 const theta=Math.hypot(x,y)<1e-6?Math.atan2(Math.sin(best),Math.cos(best)):Math.atan2(y,x)
 return Math.round(theta*4500/Math.PI)/100||0
}

// Collapse survey points along nearly straight runs before making bends.
// Keep every shared vertex, even if it falls on a perfectly straight street.
function simplify(links){
 const count=new Map(),result=[]
 for(const {a,b} of links)for(const p of [a,b]){
  const id=p.join(',')
  count.set(id,(count.get(id)||0)+1)
 }
 for(let i=0;i<links.length;i++){
  const {a,b,width}=links[i],path=[a,b]
  while(i+1<links.length){
   const next=links[i+1],key=path.at(-1).join(',')
   if(next.width!==width||count.get(key)!==2||next.a.join(',')!==key)break
   path.push(next.b);i++
  }
  const spans=[[0,path.length-1]]
  while(spans.length){
   const [start,end]=spans.pop(),a=path[start],b=path[end]
   const dx=b[0]-a[0],dy=b[1]-a[1],length2=dx*dx+dy*dy
   let error=2,split
   for(let j=start+1;j<end;j++){
    const x=path[j][0]-a[0],y=path[j][1]-a[1]
    const t=length2?clamp((x*dx+y*dy)/length2,0,1):0
    const d=Math.hypot(x-t*dx,y-t*dy)
    if(d>error){error=d;split=j}
   }
   if(split)spans.push([split,end],[start,split])
   else result.push({a,b,width})
  }
 }
 return result
}

function network(links,project){
 // Shared coordinates must stay shared. Straighten near-axis links by
 // merging just their transverse coordinates. Bound total drift on curves.
 const nodes=new Map()
 function node(point){
  const p=project(point).map(snap),key=p.join(',')
  if(!nodes.has(key))nodes.set(key,p.map(n=>({n,lo:n,hi:n,weight:1})))
  return nodes.get(key)
 }
 const edges=simplify(links).map(({a,b,width})=>({a:node(a),b:node(b),width}))
 function leader(p){
  while(p.parent)p=p.parent
  return p
 }
 const delta=(e,i)=>Math.abs(e.a[i].n-e.b[i].n)
 for(const i of [0,1]){
  edges.sort((a,b)=>delta(a,i)-delta(b,i))
  for(const e of edges){
   const d=delta(e,i),run=delta(e,1-i)
   if(d>=run)continue
   const a=leader(e.a[i]),b=leader(e.b[i])
   if(a===b)continue
   const lo=Math.min(a.lo,b.lo),hi=Math.max(a.hi,b.hi)
   if(hi-lo>Math.max(4500,e.width))continue
   const n=(a.n*a.weight+b.n*b.weight)/(a.weight+b.weight)
   const merged={n,lo,hi,weight:a.weight+b.weight}
   a.parent=b.parent=merged
  }
 }
 const point=p=>p.map(c=>snap(leader(c).n))
 const segments=[],caps=new Map()
 // The shared asphalt has to reach the far bank of the intersecting road.
 function junction(p,u,width){
  const key=p.join(',')
  if(!caps.has(key))caps.set(key,[0,0])
  const row=caps.get(key)
  row[1-u]=Math.max(row[1-u],width/2)
  return row
 }
 function add(p,q,u,width){
  if(p[u]===q[u])return
  if(p[u]>q[u])[p,q]=[q,p]
  segments.push({u,n:p[1-u],lo:p[u],hi:q[u],width,
   start:junction(p,u,width),end:junction(q,u,width)})
  if(segments.length>5000)limit()
 }
 for(const e of edges){
  const a=point(e.a),b=point(e.b),w=e.width
  const u=Number(Math.abs(b[1]-a[1])>Math.abs(b[0]-a[0])),v=1-u
  const cross=Math.abs(b[v]-a[v])
  // A diagonal is approximated by steps, with half runs at both ends.
  // Avoid very short bends when a single elbow would do.
  let p=a
  const count=Math.ceil(cross/Math.max(14000,w*2))
  for(let i=0;i<count;i++){
   const q=p.slice()
   q[u]=Math.abs(b[u]-a[u])<2*w?b[u]:snap(a[u]+(b[u]-a[u])*(i+.5)/count)
   const r=q.slice()
   r[v]=snap(a[v]+(b[v]-a[v])*(i+1)/count)
   add(p,q,u,w)
   add(q,r,v,w)
   p=r
  }
  add(p,b,u,w)
 }
 for(const s of segments){s.lo-=s.start[s.u];s.hi+=s.end[s.u]}
 return union(segments)
}

// First join touching intervals, then resolve duplicate or overlapping
// parallel strips in favour of the wider, longer run.
function union(segments){
 const lines=[]
 segments.sort((a,b)=>a.u-b.u||a.n-b.n||a.width-b.width||a.lo-b.lo)
 for(const s of segments){
  const last=lines.at(-1)
  if(last&&last.u===s.u&&last.n===s.n&&last.width===s.width&&last.hi>=s.lo)
    last.hi=Math.max(last.hi,s.hi)
  else lines.push(s)
 }
 const rows=[]
 lines.sort((a,b)=>b.width-a.width||(b.hi-b.lo)-(a.hi-a.lo))
 for(const s of lines){
  let parts=[s]
  for(const r of rows){
   if(r.u!==s.u||2*Math.abs(r.n-s.n)>=r.width+s.width||s.lo>=r.hi||s.hi<=r.lo)continue
   parts=parts.flatMap(p=>{
    if(p.lo>=r.hi||p.hi<=r.lo)return [p]
    const next=[]
    if(r.lo-p.lo>=100)next.push({...p,hi:r.lo})
    if(p.hi-r.hi>=100)next.push({...p,lo:r.hi})
    return next
   })
   if(!parts.length)break
  }
  rows.push(...parts)
  if(rows.length>maxObjects)limit()
 }
 // A short turn can be entirely buried under its crossing. Break exact
 // rectangle ties horizontally so the shared asphalt survives once.
 return rows.filter(s=>!rows.some(r=>r.u!==s.u&&r.lo<=s.n-s.width/2&&r.hi>=s.n+s.width/2&&
  s.lo>=r.n-r.width/2&&s.hi<=r.n+r.width/2&&(r.hi-r.lo>s.width||r.width>s.hi-s.lo||s.u)))
}

function placeRoads(rows,place){
 const max=root.AtlasGround.roadLength.max
 for(const {u,n,lo,hi,width} of rows){
  let at=lo
  const joints=hi-lo>max&&rows.filter(r=>r.u!==u&&n>=r.lo&&n<=r.hi)
  while(hi>at){
   let end=hi
   if(end-at>max){
    // Keep storage seams away from junctions and avoid a short final stub.
    const ideal=at+(hi-at)/Math.ceil((hi-at)/max)
    let best=Infinity
    for(let t=at+max/2;t<=Math.min(hi-21600,at+max);t+=100){
     const score=Math.abs(t-ideal)+max*Number(joints.some(r=>Math.abs(t-r.n)<r.width/2+6000))
     if(score<best){end=t;best=score}
    }
   }
   const mid=(at+end)/2
   place('road.straight',u?n:mid,u?mid:n,u*90,{roadWidthMm:width,lengthMm:end-at})
   at=end
  }
 }
}

function footprint(lot,project){
 const points=lot.points.map(project),box=envelope(points)
 let twice=0,prev=points.at(-1)
 for(const p of points){twice+=prev[0]*p[1]-p[0]*prev[1];prev=p}
 const area=Math.abs(twice)/2
 // Preserve approximate footprint area rather than inflating a rotated or
 // irregular polygon to its entire bounding rectangle.
 const scale=Math.sqrt(area/(box.w*box.h||1))
 return {lot,area,x:snap(box.x),y:snap(box.y),w:snap(box.w*scale),h:snap(box.h*scale)}
}
function facing({x,y,w,h},roads){
 const p=[x,y]
 let best=Infinity,rotation=w>=h?0:270
 for(const {u,n,lo,hi,width} of roads){
  const delta=n-p[1-u],gap=Math.max(0,lo-p[u],p[u]-hi)
  const d=Math.hypot(delta,gap)-width/2
  if(d>=best)continue
  best=d
  rotation=u?(delta>0?270:90):(delta>0?0:180)
 }
 return rotation
}
function storefront(tags){
 return tags.shop&&tags.shop!=='no'||['cafe','restaurant','fast_food','bar','pub','pharmacy'].includes(tags.amenity)
}
// Only infer retail use for an unclassified footprint containing the POI.
// A cafe across the road should not turn the nearest house into a shop.
function contains(points,[x,y]){
 let inside=false
 for(let i=1;i<points.length;i++){
  const [u,v]=points[i-1],[a,b]=points[i]
  if((v>y)!==(b>y)&&x<u+(a-u)*(y-v)/(b-v))inside=!inside
 }
 return inside
}
function model({lot:{tags={}},area,shop}){
 const kind=tags.building
 if(['school','industrial','construction'].includes(kind))return 'building.'+kind
 if(kind==='warehouse')return 'building.industrial'
 if(['retail','commercial'].includes(kind)||storefront(tags)||shop)return 'retail'
 if(kind==='office'||tags.office&&tags.office!=='no')return 'office'
 if(kind==='apartments'||Number(tags['building:levels'])>=8)return 'apartment'
 if(['house','detached','terrace'].includes(kind)||(!tags['building:levels']&&area<=85e6))return 'building.house'
 return 'piloti'
}
function fit(b,rotation,free,place){
 if(b.area<22e6||Math.min(b.w,b.h)<3000)return false
 const {types,preset}=root.AtlasLots
 const primary=model(b),tags=b.lot.tags||{}
 const levels=Number(tags['building:levels'])
 for(const type of primary==='piloti'?[primary]:[primary,'piloti']){
  const rule=types[type],code=rule?.code||type
  if(!root.ATLAS.items[code])continue
  const [fixedW,fixedD]=root.ATLAS.items[code].design.dimensions
  const limits=rule?.limits
  const floors=rule&&clamp(Number.isInteger(levels)&&levels>0?levels:
    type==='piloti'?3:limits.floors[2],limits.floors[0],limits.floors[1])
  for(const scale of rule?[1,.84,.68]:[1]){
   for(const angle of [rotation,(rotation+90)%360]){
    const flip=angle%180!==0
    const w=rule?clamp(snap((flip?b.h:b.w)*scale),...limits.widthMm):fixedW
    const d=rule?clamp(snap((flip?b.w:b.h)*scale),...limits.depthMm):fixedD
    if(w*d>b.area*1.4)continue
    const W=flip?d:w,H=flip?w:d
    if(W>b.w*1.5||H>b.h*1.5)continue
    for(const [dx,dy] of [[0,0],[0,-1000],[0,1000],[-1000,0],[1000,0]]){
     const x=b.x+dx,y=b.y+dy
     if(!free(x,y,W,H))continue
     place(code,x,y,angle,rule?preset(type,{widthMm:w,depthMm:d,floors,frontage:'none'}):{})
     return true
    }
   }
  }
 }
 return false
}

function convert(data,rect,options={}){
 const {x,y,w,h}=rect
 if(![x,y,w,h].every(Number.isFinite)||w<=0||h<=0||Math.max(w,h)>20000)
  throw Error('지도에서 가져올 영역을 다시 선택해 주세요.')
 const box=[x,y,x+w,y+h],links=[],lots=[]
 const fallback=Number.isFinite(options.width)?options.width:4
 for(const {points,tags={}} of data.roads){
  if(tags.highway&&!roadTypes.has(tags.highway)||tags.area==='yes'||tags.tunnel==='yes')continue
  const width=roadWidth(tags,fallback)
  for(let i=1;i<points.length;i++){
   const pair=clip(points[i-1],points[i],box)
   if(pair&&distance(...pair)>=.1)links.push({a:pair[0],b:pair[1],width})
   if(links.length>5000)limit()
  }
 }
 const shops=(data.features||[]).filter(({point:[u,v],tags})=>
  u>=x&&u<=x+w&&v>=y&&v<=y+h&&storefront(tags))
 for(const lot of data.buildings){
  const center=envelope(lot.points)
  if(center.x<x||center.x>x+w||center.y<y||center.y>y+h)continue
  const shop=lot.tags?.building==='yes'&&!lot.tags.office&&shops.some(({point})=>
   2*Math.abs(point[0]-center.x)<=center.w&&2*Math.abs(point[1]-center.y)<=center.h&&contains(lot.points,point))
  lots.push({lot,shop})
  if(lots.length>1500)limit()
 }
 const angle=options.align===false?0:dominant(links,lots.map(s=>s.lot))
 const c=Math.cos(angle*Math.PI/180),s=Math.sin(angle*Math.PI/180)
 function project([u,v]){
  const dx=(u-x-w/2)*1000,dy=(v-y-h/2)*1000
  return [c*dx+s*dy,c*dy-s*dx]
 }
 const objects=[],skippedBuildings=[]
 function place(code,x,y,rotation,options){
  if(objects.length>=maxObjects)limit()
  // A rotated 20 km square can exceed the scene reader's ±10 km axes.
  if(Math.max(Math.abs(x),Math.abs(y))>1e7)throw Error('장면 범위를 벗어납니다. 지도 선택 영역을 줄여 주세요.')
  const {version,sha256}=root.ATLAS.items[code]
  objects.push({...root.Recipes.create('map-'+(objects.length+1),code,x,y,rotation,0,options),version,sha256})
 }
 const rows=network(links,project)
 placeRoads(rows,place)
 const roads=objects.length
 const rules=root.AtlasConstraints,boxes=objects.map(rules.bounds),asphalt=rules.asphalt(objects)
 function free(x,y,W,H){
  // Keep all four corners inside the original selection even after alignment.
  if(2*Math.abs(c*x-s*y)+Math.abs(c)*W+Math.abs(s)*H>w*1000+1||
     2*Math.abs(s*x+c*y)+Math.abs(s)*W+Math.abs(c)*H>h*1000+1)return false
  const a=x-W/2,b=y-H/2,A=x+W/2,B=y+H/2
  if(boxes.some(r=>a<r[2]&&A>r[0]&&b<r[3]&&B>r[1]))return false
  return !asphalt([a,b,A,B]) // includes the curved returns beyond the road rectangles
 }
 const sites=lots.map(({lot,shop})=>({...footprint(lot,project),shop})).sort((a,b)=>b.area-a.area)
 for(const site of sites){
  if(fit(site,facing(site,rows),free,place))boxes.push(rules.bounds(objects.at(-1)))
  else skippedBuildings.push(site.lot)
 }
 return {objects,angle,skippedBuildings,stats:{roads,buildings:objects.length-roads,skipped:skippedBuildings.length}}
}
root.AtlasMapLayout={convert,clip,envelope,roadTypes,storefront}
})(globalThis)
