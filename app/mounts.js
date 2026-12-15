// Fixed fittings are placed on real hosts. Keep the host ID and local contact,
// not an arbitrary Z offset. Coordinates are reconstructed after every edit.
globalThis.AtlasMounts=(()=>{
'use strict'
const R=globalThis.Recipes,G=globalThis.AtlasGround
const signal='traffic_control.signal.',pole=signal+'pole',post='utility.pole',wire='utility.wire'
const camera='utility.camera',road='road.straight',mark='traffic_control.marking.'
const treeDrain='drainage.tree_pit'
const railing='building.rooftop.railing',roof=c=>c.startsWith('building.rooftop.')
const walls=['building.storefront','building.air_conditioner','building.awning','signage.store','signage.address','signage.banner']
const poles=[post,pole,'street_furniture.streetlight']
const sockets=new Map(R.expand(R.create('s',signal+'assembly',0,0)).parts
 .filter(p=>p.code!==pole).map(p=>[p.code,p.position]))
const label=c=>!c?'':sockets.has(c)?'신호등 지주':c==='utility.pole_attachment'?'전주':
 c===wire?'가까운 두 전주':c===camera?'기둥 또는 건물 외벽':roof(c)?'건물 옥상':
 walls.includes(c)?'건물 외벽':c===treeDrain?'가로수':c.startsWith(mark)?'차도':''
const instruction=c=>c===wire?'전주를 두 개 놓고 한쪽을 누르면 가까운 전주와 연결됩니다.':
 roof(c)&&c!=='building.rooftop.antenna'?'평평한 옥상이 있는 건물을 누르세요.':
 label(c)+'에만 설치할 수 있어요. '+(sockets.has(c)?'신호등 지주를 누르세요.':
 roof(c)||walls.includes(c)?'건물을 누르세요.':'설치할 곳을 누르세요.')
const dimensions=c=>globalThis.ATLAS.items[c].design.dimensions
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const constrain=(v,span)=>clamp(v,-Math.max(0,span)/2,Math.max(0,span)/2)
const building=p=>globalThis.AtlasConstraints.isBuilding(p)
const pitches=['building.house','building.industrial']
const rootId=id=>id.split('/')[0]
function accepts(code,host){
 if(!host||!label(code))return false
 const c=host.code
 if(code===treeDrain)return globalThis.AtlasAvenue.isTree(c)
 if(sockets.has(code))return c===pole
 if(code===wire||code==='utility.pole_attachment')return c===post
 if(code===camera&&poles.includes(c))return true
 if(code.startsWith(mark))return [road,'road.alley',R.junction].includes(c)
 return building(host)&&(!roof(code)||code==='building.rooftop.antenna'||!pitches.includes(c))
}
// Static illustrations include rooftop equipment in their catalogue heights.
// Match the terrace and wall planes in art/city.js and art/more-city.js.
const shells={
 'building.commercial':[7780,4930,8098,-145],'building.villa':[7340,4860,10353,-180],
 'building.apartment':[20000,9300,34341],'building.office':[13800,10920,25087],
 'building.school':[22400,8480,13437],'building.house':[7760,6100,7264],
 'building.industrial':[14740,9900,7824]
}
function shell(host){
 if(host.options.buildingType){
  const B=globalThis.AtlasBuildings
  return {blocks:B.blocks(host.options),top:B.height(host.options)}
 }
 const [w,d,top,y=0]=shells[host.code]
 return {blocks:[{x:0,y,w,d}],top}
}
function roofSpot(host,b,m,w,d){
 const x=constrain(m.x,b.w-w-420),y=pitches.includes(host.code)?0:constrain(m.y,b.d-d-420)
 if(!host.options.buildingType)return [x,y]
 // The closest unobstructed centre is either the pointer or the boundary
 // of an existing rooftop unit expanded by the fitting's half-size.
 const blocks=globalThis.AtlasBuildings.roofFeatures(b,host.options.buildingType).map(q=>({
  x:q.x-b.x,y:q.y-b.y,w:(q.w+w)/2+40,d:(q.d+d)/2+40}))
 let best,distance=Infinity
 for(const a of [x,...blocks.flatMap(q=>[q.x-q.w,q.x+q.w])]){
  if(2*Math.abs(a)+w+420>b.w)continue
  for(const t of [y,...blocks.flatMap(q=>[q.y-q.d,q.y+q.d])]){
   if(2*Math.abs(t)+d+420>b.d)continue
   if(blocks.some(q=>Math.abs(a-q.x)<q.w-.001&&Math.abs(t-q.y)<q.d-.001))continue
   const dist=Math.hypot(a-x,t-y)
   if(dist<distance){best=[a,t];distance=dist}
  }
 }
 return best
}
const local=(host,point)=>R.rot(point.map((v,i)=>v-host.position[i]),-host.rotation)
// Intersect the view ray with the two visible walls and the terrace. The
// nearest apartment block wins in a compound. Store the face in local axes.
function buildingContact(host,code,point,view){
 const {blocks,top}=shell(host),[x,y]=local(host,point)
 const [sx,sy]=R.rot([1,1],45-view-host.rotation)
 let best,score=Infinity
 for(const [i,b] of blocks.entries()){
  const a=x-b.x,t=y-b.y
  const dx=b.w/2-a*sx,dy=b.d/2-t*sy
  const level=clamp(Math.min(dx,dy),0,top)
  const u=a+level*sx,v=t+level*sy
  const distance=Math.hypot(Math.max(0,Math.abs(u)-b.w/2),Math.max(0,Math.abs(v)-b.d/2))
  if(distance>=score)continue
  score=distance
  const face=dx<dy?(sx>0?270:90):(sy>0?0:180)
  const along=R.rot([u,v],-face)[0]
  best=roof(code)&&code!==railing?
   {block:i,x:Math.round(u),y:Math.round(v)}:
   {block:i,face,x:Math.round(along),z:Math.round(level)}
 }
 return best
}
function markingContact(host,point){
 const [a,b]=local(host,point)
 const turn=host.code===R.junction&&Math.abs(b)>Math.abs(a)?90:0
 const [x,y]=R.rot([a,b],-turn)
 return {x,y,face:turn}
}
// A new bend can cut away the end where a marking used to fit. The outer
// kerb is an ellipse in AtlasRoadJoins. Solve it at the marking's far edge
// so the whole glyph stays on the same lane and the same axis.
function markPosition(joins,x,y,length,width,half,extent){
 const limit=length/2-half
 const fit=lane=>{
  let lo=-limit,hi=limit
  for(const a of joins.arcs){
   if(a.kind!=='bend')continue
   const ratio=(width/2+a.r-a.sign*lane+extent)/(width+a.r)
   const room=(2*a.cross+a.r)*Math.sqrt(Math.max(0,1-ratio*ratio))
   const cap=a.cross+a.r-room+half+12
   if(a.along>0)lo=Math.max(lo,a.mid+cap)
   else hi=Math.min(hi,a.mid-cap)
  }
  if(lo<=hi)return [clamp(x,lo,hi),lane]
 }
 return fit(y)||fit(0)||[0,0]
}
function contact(code,host,point,view,objects){
 if(!accepts(code,host))return
 if(host.code===R.junction&&G.support(host,point)?.priority!==1)return
 const m={id:host.instanceId}
 if(code===wire){
  let distance=Infinity
  for(const other of objects){
   if(other.code!==post||other.instanceId===m.id)continue
   const [x,y]=local(host,other.position),d=Math.hypot(x,y)
   if(d>=500&&d<distance){distance=d;m.end=other.instanceId}
  }
  if(!m.end)return
 }else if(building(host))Object.assign(m,buildingContact(host,code,point,view))
 else if(code.startsWith(mark))Object.assign(m,markingContact(host,point))
 return m
}
function pose(code,m,host,end){
 if(!accepts(code,host))return
 let offset,turn=0
 if(sockets.has(code))offset=sockets.get(code)
 else if(code===treeDrain)offset=[0,0,0]
 else if(code===wire){
  if(end?.code!==post||end.instanceId===host.instanceId)return
  const [x,y,z]=local(host,end.position)
  offset=[x/2,y/2,z/2+5650]
 }else if(code==='utility.pole_attachment')offset=[0,418,2050]
 else if(code===camera&&!building(host))offset=[0,host.code===post?345:284,host.code===pole?2700:3550]
 else if(building(host)){
  if(m.block==null)return
  const {blocks,top}=shell(host),b=blocks[Math.min(m.block,blocks.length-1)]
  const [w,d,h]=dimensions(code)
  if(roof(code)&&code!==railing){
   const spot=roofSpot(host,b,m,w,d)
   if(!spot)return
   offset=[b.x+spot[0],b.y+spot[1],top]
  }else{
   turn=m.face
   const span=turn%180?b.d:b.w,depth=turn%180?b.w:b.d
   if(span<w)return
   const edge=code===railing?-d/2:d/2
   const [x,y]=R.rot([constrain(m.x,span-w),depth/2+edge],turn)
   const z=code===railing?top:code==='building.storefront'?0:
    clamp(m.z-h/2,code==='signage.address'?1200:2000,top-h)
   offset=[b.x+x,b.y+y,z]
  }
 }else if(code.startsWith(mark)){
  const [w,d]=dimensions(code),stop=code===mark+'stop_line'
  const junction=host.code===R.junction
  const width=host.code==='road.alley'?dimensions(host.code)[1]:host.options.roadWidthMm||7200
  const length=junction?width+30000:host.code===road?host.options.lengthMm||7200*(host.options.repeat||1):dimensions(host.code)[0]
  const along=length-(stop?d:w),across=width-(stop?w:d)
  if(along<0||across<0)return
  let x=constrain(m.x,along),y=code===mark+'center_line'?0:constrain(m.y,across)
  if(host.joins?.arcs.length)[x,y]=markPosition(host.joins,x,y,length,width,(stop?d:w)/2,(stop?w:d)/2)
  const face=junction?m.face:0
  offset=R.rot([x,y,0],face)
  turn=face+(stop?90:code===mark+'arrow'&&m.y<0?180:0)
 }
 if(!offset)return
 return {position:R.rot(offset,host.rotation).map((v,i)=>v+host.position[i]),rotation:(host.rotation+turn)%360}
}
function read(code,raw){
 const error=()=>{throw Error('부착 위치와 대상 정보를 확인하세요.')}
 if(!label(code)||!raw||typeof raw!=='object'||Array.isArray(raw)||typeof raw.id!=='string'||raw.id.length>160)error()
 const m={id:raw.id}
 if(code===wire){
  if(typeof raw.end!=='string'||raw.end.length>80)error()
  m.end=raw.end
 }
 if(roof(code)||walls.includes(code)||code===camera&&raw.block!==undefined||code.startsWith(mark)){
  const check=(key,min,max)=>{
   const value=raw[key]
   if(!Number.isFinite(value)||value<min||value>max)error()
   m[key]=value
  }
  check('x',-1e7,1e7)
  if(!code.startsWith(mark)){
   check('block',0,5)
   if(!Number.isInteger(m.block))error()
  }
  if(code.startsWith(mark)||roof(code)&&code!==railing)check('y',-1e7,1e7)
  else check('z',0,100000)
  if(code.startsWith(mark)||!roof(code)||code===railing){
   if(![0,90,180,270].includes(raw.face))error()
   m.face=raw.face
  }
 }
 return m
}
// A generated pole has a stable path such as i-1/E-walk/A-pole. Expand
// only referenced groups. Plain files without relationships stay unchanged.
function hosts(objects){
 const index=new Map(objects.map(o=>[o.instanceId,o]))
 const needed=new Set()
 for(const o of objects){
  const m=o.options?.mount
  if(m&&(m.id.includes('/')||index.get(m.id)?.code===road))needed.add(rootId(m.id))
 }
 if(needed.size){
  const layout=G.context(objects)
  for(const id of needed){
   const parent=index.get(id)
   if(parent)for(const p of G.expand(G.attach(parent,layout)).parts)index.set(p.instanceId,p)
  }
 }
 return index
}
function follow(objects,strict=false){
 if(!objects.some(o=>o.options?.mount))return
 const index=hosts(objects)
 for(let i=objects.length-1;i>=0;i--){
  const o=objects[i],m=o.options?.mount
  if(!m)continue
  const host=index.get(m.id)
  const next=pose(o.code,m,host,index.get(m.end))
  if(!next||next.position.some(n=>!Number.isFinite(n)||Math.abs(n)>1e7)){
   if(strict)throw Error('부착할 대상을 찾을 수 없거나 설치할 공간이 부족합니다.')
   // Deleting a support also removes its fittings on the same undo entry.
   objects.splice(i,1)
  }else if(next.rotation!==o.rotation||o.position.some((n,j)=>n!==next.position[j]))
   objects[i]={...o,...next}
 }
}
function sizeIssue(objects,host){
 if(!building(host)&&host.code!==road)return
 for(const o of objects){
  const m=o.options?.mount
  if(m&&m.id===host.instanceId&&!pose(o.code,m,host)){
   const label=globalThis.ATLAS.items[o.code].nameKo
   return {blockerId:o.instanceId,message:label+' 설치 공간이 부족해요. 먼저 옮기거나 지워 주세요.'}
  }
 }
}
function relations(item){
 const m=item.options.mount
 if(!m)return []
 return [m.id,m.end].filter(Boolean).map(b=>({a:item.instanceId,b,type:'attached',basis:'geometry'}))
}
// Use the same span and sag for the conductors and their projected shadows.
const wireSag=460
function wireSpans(a,b){
 const anchor=(o,v)=>R.rot([v,0,6200],o.rotation).map((n,i)=>n+o.position[i])
 return [-760,0,760].map(v=>[anchor(a,v),anchor(b,v)])
}
// The control point offsets a quadratic by twice its sag at mid-span.
function wireShape(a,b,project,view,color){
 const points=[]
 let d=''
 for(const [from,to] of wireSpans(a,b)){
  const [x,y]=project(from,view),[u,t]=project(to,view)
  points.push([x,y],[u,t])
  d+='M'+x+' '+y+'Q'+(x+u)/2+' '+((y+t)/2+2*wireSag)+' '+u+' '+t
 }
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1])
 return {html:'<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="46"/>',
  box:[Math.min(...xs)-24,Math.min(...ys)-24,Math.max(...xs)-Math.min(...xs)+48,Math.max(...ys)-Math.min(...ys)+wireSag+50]}
}
function rebindRoads(objects,removed,roads){
 if(!removed.length)return
 const old=new Map(removed.map(r=>[r.instanceId,r]))
 for(const [i,o] of objects.entries()){
  const before=old.get(o.options.mount?.id)
  if(!o.code.startsWith(mark)||!before)continue
  const normal=before.rotation%180?0:1
  for(const r of roads){
   if((r.rotation-before.rotation)%180||r.position[normal]!==before.position[normal]||
      r.position[2]!==before.position[2])continue
   const m={id:r.instanceId,...markingContact(r,o.position)}
   if(Math.abs(m.x)>(r.options.lengthMm||7200*(r.options.repeat||1))/2||Math.abs(m.y)>(r.options.roadWidthMm||7200)/2)continue
   if(!pose(o.code,m,r))continue
   objects[i]={...o,options:{...o.options,mount:m}}
   break
  }
 }
}
return {label,instruction,accepts,contact,pose,read,follow,relations,rebindRoads,sizeIssue,rootId,wire,wireShape,wireSpans,wireSag,poles}
})()
