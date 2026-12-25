// Local map sketches keep the original direction of every wall and street.
// Data in the editor is plain integer millimetres, centred on the crop.
(function(root){
'use strict'
const maxShapes=1200,maxPoints=12000,maxWallPoints=128,maxRoadPoints=256
const styles=new Set(['house','villa','retail','office','officetel','apartment'])
// Omit the default paving material so existing scenes round-trip unchanged.
const surfaces={grass:['잔디','#b6d5a1'],earth:['흙길','#dcc3a1'],gravel:['자갈','#c8c5ba']}
function readSurface(input,target){
 if(!Object.hasOwn(input,'surface'))return
 const {surface}=input
 if(typeof surface!=='string'||!Object.hasOwn(surfaces,surface))throw Error('대지와 보도의 표면 종류를 확인하세요.')
 target.surface=surface
}
// A mapped lot owns a snapshot of its top pattern. It must survive deletion
// of the original library entry and never depends on a local photo.
function readPlan(input,target){
 if(!Object.hasOwn(input,'spacePlan'))return
 const plan=input.spacePlan
 const color=c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c)
 const invalid=()=>{throw Error('대지에 적용할 공간의 색과 구획을 확인하세요.')}
 if(!plan||typeof plan.nameKo!=='string'||!plan.nameKo.trim()||plan.nameKo.length>40||
  /[\u0000-\u001f]/.test(plan.nameKo)||!color(plan.color)||!Array.isArray(plan.details)||plan.details.length>24)invalid()
 const details=plan.details.map(d=>{
  if(!d||!color(d.color)||![d.x,d.y,d.w,d.h].every(Number.isFinite)||
   d.x<0||d.y<0||d.w<=0||d.h<=0||d.x+d.w>1.000001||d.y+d.h>1.000001)invalid()
  return {x:d.x,y:d.y,w:d.w,h:d.h,color:d.color}
 })
 target.spacePlan={nameKo:plan.nameKo,color:plan.color,details}
}
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x))
const integer=(n,lo,hi)=>Number.isInteger(n)&&n>=lo&&n<=hi
const degrees=n=>Number.isFinite(n)&&n>=0&&n<360
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1]
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
function area(points){
 let twice=0
 for(let i=2;i<points.length;i++)twice+=cross(points[0],points[i-1],points[i])
 return twice/2
}
function intersects(a,b,c,d){
 for(let i=0;i<2;i++){
  if(Math.max(a[i],b[i])<Math.min(c[i],d[i])||Math.max(c[i],d[i])<Math.min(a[i],b[i]))return false
 }
 return Math.sign(cross(a,b,c))*Math.sign(cross(a,b,d))<=0&&
  Math.sign(cross(c,d,a))*Math.sign(cross(c,d,b))<=0
}
function simple(points,max=maxWallPoints){
 const n=points.length
 if(n<3||n>max||Math.abs(area(points))<2e6)return false
 for(let i=0;i<n;i++){
  const a=points[i],b=points[(i+1)%n],c=points[(i+2)%n]
  // Adjacent edges may continue in a straight line, but cannot double back.
  if(same(a,b)||cross(a,b,c)===0&&
   (b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1])<0)return false
  for(let j=i+2;j<n;j++){
   if(!i&&j===n-1)continue
   if(intersects(a,b,points[j],points[(j+1)%n]))return false
  }
 }
 return true
}
function limit(){
 throw Error('지도 도형이 너무 많아요. 가져올 구역을 줄여 주세요.')
}
function invalid(){
 throw Error('지도에서 가져온 길이나 건물의 모양이 올바르지 않아요.')
}
// Shared by file import and vertex editing. Copy only drawing parameters,
// never the original map tags, arbitrary SVG, identifiers or GPS positions.
function read(shapes){
 if(!Array.isArray(shapes))invalid()
 if(shapes.length>maxShapes)limit()
 let total=0
 const clean=[]
 for(const shape of shapes){
  if(!shape||Array.isArray(shape)||!Array.isArray(shape.points))invalid()
  const {kind,widthMm,floors,style}=shape
  const road=kind==='road',site=kind==='site'
  if(!road&&!site&&kind!=='building')invalid()
  const holes=site&&Object.hasOwn(shape,'holes')?shape.holes:[]
  if(!Array.isArray(holes)||holes.length>128||holes.some(h=>!Array.isArray(h)))invalid()
  const extra=holes.reduce((n,h)=>n+h.length,0)
  total+=extra
  total+=shape.points.length
  if(total>maxPoints||shape.points.length+extra>(site?512:road?maxRoadPoints:maxWallPoints))limit()
  function ring(input){
   const points=[]
   for(const p of input){
    if(!Array.isArray(p)||p.length!==2||!integer(p[0],-1e7,1e7)||!integer(p[1],-1e7,1e7)||
     points.length&&same(p,points.at(-1)))invalid()
    points.push([p[0],p[1]])
   }
   return points
  }
  const points=ring(shape.points),row={kind,points}
  if(Object.hasOwn(shape,'assetId')){
   if(typeof shape.assetId!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(shape.assetId))invalid()
   row.assetId=shape.assetId
  }
  if(Object.hasOwn(shape,'sourceAngleDeg')){
   if(!degrees(shape.sourceAngleDeg))invalid()
   row.sourceAngleDeg=shape.sourceAngleDeg
  }
  if(Object.hasOwn(shape,'ink')){
   if(!root.AtlasInks?.readInk)invalid()
   row.ink=root.AtlasInks.readInk(shape.ink)
  }
  if(road){
   if(points.length<2||!integer(widthMm,1200,19200))invalid()
   row.widthMm=widthMm
   if(Object.hasOwn(shape,'walks'))row.walks=root.AtlasMapFittings.readWalks(shape.walks)
   if(Object.hasOwn(shape,'crossings'))row.crossings=root.AtlasMapZebra.read(shape.crossings)
   if(Object.hasOwn(shape,'roadClass')){
    if(!['local','collector','minor','major'].includes(shape.roadClass))invalid()
    row.roadClass=shape.roadClass
   }
   if(Object.hasOwn(shape,'centerLine')){
    if(typeof shape.centerLine!=='boolean')invalid()
    if(!shape.centerLine)row.centerLine=false
   }
   if(Object.hasOwn(shape,'edgeLines')){
    if(!['both','none','left','right'].includes(shape.edgeLines))invalid()
    row.edgeLines=shape.edgeLines
   }
  }else if(site){
   if(!degrees(shape.axisDeg)||![0,100,150,200].includes(shape.walkHeightMm))invalid()
   row.axisDeg=shape.axisDeg
   row.walkHeightMm=shape.walkHeightMm
   readSurface(shape,row)
   readPlan(shape,row)
   const rings=[points,...holes.map(ring)]
   for(const [i,h] of rings.entries()){
    if(!simple(h,512))throw Error('대지 경계가 꼬이거나 2 m²보다 작아요.')
    if(!i)continue
    if(!contains(points,h[0]))invalid()
    for(let j=0;j<i;j++){
     const other=rings[j]
     if(j&&(contains(h,other[0])||contains(other,h[0])))invalid()
     if(other.some((a,k)=>h.some((b,l)=>intersects(a,other.at(k-1),b,h.at(l-1)))))invalid()
    }
   }
   if(holes.length)row.holes=rings.slice(1)
   if(Object.hasOwn(shape,'seed')){
    [row.seed]=ring([shape.seed])
    if(!contains(points,row.seed)||row.holes?.some(h=>contains(h,row.seed)))invalid()
   }
  }else{
   if(!integer(floors,1,24)||!styles.has(style))invalid()
   if(!simple(points))throw Error('건물 윤곽이 꼬이거나 2 m²보다 작아요.')
   row.floors=floors
   row.style=style
   if(Object.hasOwn(shape,'axisDeg')){
    if(!degrees(shape.axisDeg))invalid()
    row.axisDeg=shape.axisDeg
   }
  }
  clean.push(row)
 }
 return clean
}

// Clip an outer ring against the four crop edges. If a concavity separates
// into disconnected islands, simple() rejects the spurious boundary bridge.
function clipRing(points,box){
 for(let i=0;i<4;i++){
  if(!points.length)break
  const axis=i%2,k=box[i],inside=p=>i<2?p[axis]>=k:p[axis]<=k
  let prev=points.at(-1)
  const out=[]
  for(const p of points){
   if(inside(p)!==inside(prev)){
    const t=(k-prev[axis])/(p[axis]-prev[axis])
    const other=prev[1-axis]+t*(p[1-axis]-prev[1-axis])
    out.push(axis?[other,k]:[k,other])
   }
   if(inside(p))out.push(p)
   prev=p
  }
  points=out
 }
 return points
}
function contains(points,[x,y]){
 let inside=false
 for(let i=0,j=points.length-1;i<points.length;j=i++){
  const [u,v]=points[j],[a,b]=points[i]
  if((v>y)!==(b>y)&&x<u+(a-u)*(y-v)/(b-v))inside=!inside
 }
 return inside
}
function building(points,tags,shops,box){
 const kind=tags.building,levels=Number(tags['building:levels'])
 const {storefront}=root.AtlasMapLayout
 const retail=(!kind||kind==='yes')&&!tags.office&&shops.some(p=>
  Math.abs(p[0]-box.x)*2<=box.w&&Math.abs(p[1]-box.y)*2<=box.h&&contains(points,p))
 let style='villa'
 if(['retail','commercial'].includes(kind)||storefront(tags)||retail)style='retail'
 else if(kind==='officetel')style='officetel'
 else if(kind==='office'||tags.office&&tags.office!=='no')style='office'
 else if(kind==='apartments'||levels>=8)style='apartment'
 else if(['house','detached','terrace'].includes(kind)||Math.abs(area(points))<=85e6)style='house'
 const floors=integer(levels,1,1000)?Math.min(levels,24):
  {villa:3,house:2,retail:2,office:7,officetel:10,apartment:12}[style]
 return {kind:'building',points,floors,style}
}

function pointDistance(p,a,b){
 const dx=b[0]-a[0],dy=b[1]-a[1],x=p[0]-a[0],y=p[1]-a[1]
 const t=clamp((x*dx+y*dy)/(dx*dx+dy*dy),0,1)
 return Math.hypot(x-t*dx,y-t*dy)
}
function clearance(a,b,c,d){
 if(intersects(a,b,c,d))return 0
 return Math.min(pointDistance(a,c,d),pointDistance(b,c,d),pointDistance(c,a,b),pointDistance(d,a,b))
}
// A map width is often an estimate. Let the editor locate conflicts without
// dropping a building or moving the original centreline to resolve them.
// Use the same ends as the renderer: a branch ends flat at a shared
// vertex, whereas survey bends and free endpoints have round caps.
function surface(shapes,network){
 const roads=[],returns=[]
 for(const [index,{kind,points,widthMm}] of shapes.entries()){
  if(kind!=='road')continue
  const cuts=network?.cuts.get(index)
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i],dx=b[0]-a[0],dy=b[1]-a[1],r=widthMm/2
   const start=i===1&&cuts?.has(0),end=i===points.length-1&&cuts?.has(i)
   const segment={index,a,b,dx,dy,r,start,end,x:a[0]+b[0],y:a[1]+b[1],
    w:Math.abs(dx)+widthMm,h:Math.abs(dy)+widthMm}
   if(start||end){
    const k=r/Math.hypot(dx,dy)
    const side=([x,y],s)=>[x-s*dy*k,y+s*dx*k]
    const ring=[side(a,1),side(b,1),side(b,-1),side(a,-1)]
    segment.strip=root.AtlasMapClearance.prepare([{kind:'building',points:ring}])
   }
   roads.push(segment)
  }
 }
 for(const {ids,p,arc} of network?.corners||[]){
  const points=[p,...arc]
  returns.push({index:ids[0],points,box:root.AtlasMapLayout.envelope(points),
   blocked:root.AtlasMapClearance.prepare([{kind:'building',points}])})
 }
 function contact(points,tolerance=.5){
  const {x,y,w,h}=root.AtlasMapLayout.envelope(points),bx=2*x,by=2*y
  for(const s of roads){
   if(Math.abs(s.x-bx)>=s.w+w||Math.abs(s.y-by)>=s.h+h)continue
   const {index,a,b,r,strip,start,end}=s
   if(strip){
    if(strip(points))return index
    for(const p of [start?null:a,end?null:b])if(p&&(contains(points,p)||
     points.some((q,i)=>pointDistance(p,q,points[(i+1)%points.length])<r-tolerance)))return index
   }else if(contains(points,a)||points.some((p,i)=>clearance(a,b,p,points[(i+1)%points.length])<r-tolerance))return index
  }
  // Reuse the footprint bounds for all corners. Exact polygon tests
  // otherwise remeasure each building for every return in the district.
  for(const {index,box,blocked} of returns){
   if(Math.abs(2*box.x-bx)>=box.w+w||Math.abs(2*box.y-by)>=box.h+h)continue
   if(blocked(points))return index
  }
 }
 function supports([x,y,X,Y],corners=[[x,y],[X,y],[X,Y],[x,Y]]){
  const {x:cx,y:cy,w,h}=root.AtlasMapLayout.envelope(corners)
  const bx=cx*2,by=cy*2
  const strips=roads.filter(s=>Math.abs(s.x-bx)<=s.w+w&&Math.abs(s.y-by)<=s.h+h)
  const turns=returns.filter(({box:b})=>Math.abs(2*b.x-bx)<=b.w+w&&Math.abs(2*b.y-by)<=b.h+h)
  function inside({a,b,r,dx,dy,start,end},p){
   const t=dx*(p[0]-a[0])+dy*(p[1]-a[1])
   if(start&&t<0||end&&t>dx*dx+dy*dy)return false
   return pointDistance(p,a,b)<=r+1e-6
  }
  const covered=p=>strips.some(s=>inside(s,p))||turns.some(c=>contains(c.points,p))
  // The stroke of a single straight segment is convex. A vehicle wholly
  // supported by it needs no subdivision. Across multiple carriageways
  // or a curved return, check finer intervals only near ambiguous edges.
  if(strips.some(s=>corners.every(p=>inside(s,p))))return true
  if(!corners.every(covered))return false
  function edge(a,b){
   if(strips.some(s=>inside(s,a)&&inside(s,b)))return true
   const p=[(a[0]+b[0])/2,(a[1]+b[1])/2]
   if(!covered(p))return false
   if(Math.max(Math.abs(a[0]-b[0]),Math.abs(a[1]-b[1]))<25)return true
   return edge(a,p)&&edge(p,b)
  }
  if(!corners.every((p,i)=>edge(p,corners[(i+1)%4])))return false
  // An island can be entirely inside the body even if all sides pass.
  const nx=Math.max(2,Math.ceil((X-x)/500)),ny=Math.max(2,Math.ceil((Y-y)/500))
  const [a,b,,d]=corners
  for(let i=1;i<nx;i++)for(let j=1;j<ny;j++)
   if(!covered(a.map((p,k)=>p+(b[k]-p)*i/nx+(d[k]-p)*j/ny)))return false
  return true
 }
 return {contact,supports}
}
function overlaps(shapes,deck=surface(shapes)){
 const hits=[]
 for(const [index,{kind,points}] of shapes.entries()){
  if(kind!=='building')continue
  const road=deck.contact(points)
  if(road!=null)hits.push({index,road})
 }
 return hits
}
// An unmeasured alley can be narrower than the slider in a dense block.
// Bound the adjustment so a single bad footprint cannot erase the street.
function widthFor(points,tags,fallback,sites){
 const width=String(tags.width??'').match(/^\s*(\d+(?:\.\d+)?)\s*m?\s*$/i)
 const lanes=Number(tags.lanes)
 const measured=Number(width?.[1])||(integer(lanes,1,20)?3.2*lanes:0)
 if(measured)return clamp(Math.round(measured*1000),1200,19200)
 const major=/^(primary|secondary|tertiary|trunk|motorway)$/.test(tags.highway)
 const nominal=clamp(Math.round((major?7.2:fallback)*1000),1200,19200)
 const min=Math.min(nominal,Math.max(1800,Math.round(nominal/200)*100))
 let widthMm=nominal
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i]
  for(const {box,ring} of sites){
   if(Math.abs(a[0]+b[0]-2*box.x)>Math.abs(a[0]-b[0])+box.w+widthMm||
      Math.abs(a[1]+b[1]-2*box.y)>Math.abs(a[1]-b[1])+box.h+widthMm)continue
   let c=ring.at(-1)
   for(const d of ring){
    widthMm=Math.min(widthMm,Math.floor(clearance(a,b,c,d)/50)*100)
    if(widthMm<=min)return min
    c=d
   }
  }
 }
 return widthMm
}

function convert(data,rect,options={}){
 const {x,y,w,h}=rect
 if(![x,y,w,h].every(Number.isFinite)||w<=0||h<=0||Math.max(w,h)>20000)
  throw Error('지도에서 가져올 영역을 다시 선택해 주세요.')
 const {clip,envelope,roadTypes,storefront}=root.AtlasMapLayout
 const box=[x,y,x+w,y+h],sites=[],skippedBuildings=[],buildings=[],shapes=[]
 const inside=([u,v])=>u>=x&&u<=x+w&&v>=y&&v<=y+h
 const project=([u,v])=>[Math.round((u-x-w/2)*1000)+0,Math.round((v-y-h/2)*1000)+0]
 const shops=(data.features||[]).filter(({point,tags})=>inside(point)&&storefront(tags||{})).map(f=>project(f.point))
 let total=0
 function add(list,shape){
  total+=shape.points.length
  if(total>maxPoints||shapes.length+buildings.length>=maxShapes)limit()
  list.push(shape)
 }
 for(const lot of data.buildings){
  const center=envelope(lot.points)
  if(!inside([center.x,center.y]))continue
  const ring=[]
  for(const p of clipRing(lot.points,box).map(project)){
   if(!ring.length||!same(ring.at(-1),p))ring.push(p)
  }
  if(ring.length&&same(ring[0],ring.at(-1)))ring.pop()
  if(!simple(ring)){skippedBuildings.push(lot);continue}
  if(area(ring)<0)ring.reverse()
  const bounds=envelope(ring)
  sites.push({ring,box:bounds})
  add(buildings,building(ring,lot.tags||{},shops,bounds))
 }
 const fallback=Number.isFinite(options.width)?options.width:4
 for(const {points,tags={}} of data.roads){
  if(tags.highway&&!roadTypes.has(tags.highway)||tags.area==='yes'||tags.tunnel==='yes')continue
  let path=[]
  function flush(){
   if(path.length>=2)add(shapes,{kind:'road',points:path,widthMm:widthFor(path,tags,fallback,sites)})
   path=[]
  }
  for(let i=1;i<points.length;i++){
   const pair=clip(points[i-1],points[i],box)
   if(!pair){flush();continue}
   const a=project(pair[0]),b=project(pair[1])
   if(same(a,b))continue
   if(path.length>=maxRoadPoints||path.length&&!same(path.at(-1),a))flush()
   if(!path.length)path.push(a)
   path.push(b)
  }
  flush()
 }
 const stats={roads:shapes.length,buildings:buildings.length,skipped:skippedBuildings.length}
 shapes.push(...buildings)
 return {shapes,stats,skippedBuildings,angle:0}
}
root.AtlasMapShapes={convert,read,maxShapes,maxPoints,overlaps,surface,contains,surfaces,readSurface,readPlan,clipRing}
})(globalThis)
