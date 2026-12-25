// Edits use the same integer millimetres as the scene, before camera rotation.
globalThis.AtlasMapEdits=(()=>{
'use strict'
const validIndex=(i,n)=>Number.isInteger(i)&&i>=0&&i<n
const round=value=>Math.round(value)+0 // normalise -0 for scene round trips
const key=([x,y])=>x+','+y
const angleOf=(dx,dy)=>Math.atan2(dy,dx)*180/Math.PI
function normalize(degrees){
 const value=degrees%360
 return value<0?(value+360)%360:value+0
}
function axis(degrees){
 const angle=degrees*Math.PI/180
 const clean=n=>Math.abs(n)<1e-14?0:n
 return [clean(Math.cos(angle)),clean(Math.sin(angle))]
}
// Choose the same undirected wall if a ring is reversed or starts at a
// different corner. Keep this axis after sizing so width and depth cannot
// swap if the formerly shorter side becomes longer.
function wall(points){
 let longest=0,angle=0
 for(let i=0,j=points.length-1;i<points.length;j=i++){
  let dx=points[i][0]-points[j][0],dy=points[i][1]-points[j][1]
  if(dy<0||dy===0&&dx<0){dx=-dx;dy=-dy}
  const size=dx*dx+dy*dy,degrees=angleOf(dx,dy)
  if(size>longest||size===longest&&degrees<angle){longest=size;angle=degrees}
 }
 return angle+0
}
function measure({kind,points,widthMm,axisDeg}){
 const [u,v]=points[0]
 if(kind==='road'){
  // Keep the pivot on the street even for a U-shaped line. A loop has
  // no end-to-end bearing, so use its first segment for the handles.
  let [a,b]=points.at(-1)
  if(a===u&&b===v)[a,b]=points[1]
  const angle=normalize(angleOf(a-u,b-v))
  const lengths=points.slice(1).map(([x,y],i)=>Math.hypot(x-points[i][0],y-points[i][1]))
  const lengthMm=lengths.reduce((sum,d)=>sum+d,0)
  let i=0,half=lengthMm/2
  while(half>lengths[i])half-=lengths[i++]
  const [x,y]=points[i],t=half/lengths[i]
  return {x:x+(points[i+1][0]-x)*t,y:y+(points[i+1][1]-y)*t,angle,widthMm,depthMm:0,lengthMm}
 }
 const angle=axisDeg??wall(points),[c,s]=axis(angle)
 const local=points.map(([x,y])=>[c*(x-u)+s*(y-v),c*(y-v)-s*(x-u)])
 const {x,y,w,h}=globalThis.AtlasMapLayout.envelope(local)
 return {x:u+c*x-s*y,y:v+s*x+c*y,angle,widthMm:w,depthMm:h,lengthMm:0}
}
function frame(shape){
 const f=measure(shape)
 return {...f,widthMm:round(f.widthMm),depthMm:round(f.depthMm),lengthMm:round(f.lengthMm)}
}

// Crossings and the gaps of a sidewalk are fractions of the whole street, so
// they need the same place on its new length.
function carry(row,road,place){
 const at=v=>Math.max(0,Math.min(1,place(v)))
 if(road.crossings)row.crossings=road.crossings.map(c=>({...c,at:at(c.at)}))
 if(road.walks)row.walks=Object.fromEntries(Object.entries(road.walks).map(([side,{gaps,...walk}])=>{
  const list=(gaps||[]).map(g=>g.map(at)).filter(([a,b])=>b-a>1e-6)
  return [side,list.length?{...walk,gaps:list}:walk]
 }))
 return row
}
// Give streets the vertices they share with a new one. Work from the far end
// of each street, so that one insertion never shifts the place of the next.
function connect(shapes,{joints=[],grown=[]}){
 const next=new Map(),edges=new Map()
 for(const {road,edge,point} of joints){
  if(!edges.has(road))edges.set(road,[])
  edges.get(road).push({edge,point})
 }
 for(const [i,list] of edges){
  const {points}=shapes[i],copy=points.slice()
  const far=({edge,point:[x,y]})=>Math.hypot(x-points[edge][0],y-points[edge][1])
  for(const {edge,point} of list.sort((a,b)=>b.edge-a.edge||far(b)-far(a)))copy.splice(edge+1,0,point)
  next.set(i,{...shapes[i],points:copy})
 }
 // An open end is carried on to the new centre line.
 for(const {road:i,start,point} of grown){
  const road=next.get(i)||shapes[i],before=frame(road).lengthMm
  const [x,y]=start?road.points[0]:road.points.at(-1),extra=Math.hypot(point[0]-x,point[1]-y)
  const row={...road,points:start?[point,...road.points]:[...road.points,point]}
  next.set(i,carry(row,road,at=>(at*before+(start?extra:0))/(before+extra)))
 }
 return next
}

function modify(shapes,index,action){
 if(Array.isArray(shapes)&&action?.type==='add'){
  // Streets drawn by hand. Existing ones only gain points on their own line.
  if(!action.roads?.length)throw Error('추가할 차도를 그려 주세요.')
  if(shapes.length+action.roads.length>globalThis.AtlasMapShapes.maxShapes)throw Error('지도 도형이 너무 많아 차도를 더 그릴 수 없어요.')
  const next=shapes.slice(),changed=connect(shapes,action),ids=[...changed.keys()]
  const valid=globalThis.AtlasMapShapes.read([...changed.values(),...action.roads])
  valid.forEach((shape,i)=>{next[i<ids.length?ids[i]:shapes.length+i-ids.length]=shape})
  return next
 }
 if(!Array.isArray(shapes)||!validIndex(index,shapes.length)||!shapes[index])
  throw Error('편집할 차도나 건물을 선택하세요.')
 const shape=shapes[index],road=shape.kind==='road',site=shape.kind==='site',points=shape.points
 const next=shapes.slice(),changed=[]
 function update(i,value){
  if(next[i]===shapes[i])changed.push(i)
  next[i]=value
 }
 function fields(allowed){
  const keys=Object.keys(action).filter(k=>k!=='type')
  if(!keys.length||!keys.every(k=>allowed.includes(k)))throw Error('차도나 건물에 맞는 속성을 선택하세요.')
  return keys
 }
 function room(extra){
  if(shapes.reduce((sum,item)=>sum+item.points.length,0)+extra>globalThis.AtlasMapShapes.maxPoints)
   throw Error('지도에 점이 너무 많아요. 다른 점을 지운 뒤 다시 해 보세요.')
 }
 function replace(points){
  update(index,{...shape,points})
 }
 function vertexIndex(){
  if(!validIndex(action.vertex,points.length))throw Error('편집할 꼭짓점을 선택하세요.')
  return action.vertex
 }
 function transform(apply,vertex){
  if(!road){
   replace(points.map((p,i)=>vertex===undefined||vertex===i?apply(p):p))
   if(shape.holes&&vertex===undefined)next[index].holes=shape.holes.map(h=>h.map(apply))
   return
  }
  // Look up the original coordinates once. A rotation can permute junctions,
  // so substituting one point at a time would move some neighbours twice.
  const moved=new Map()
  for(const p of vertex===undefined?points:[points[vertex]])moved.set(key(p),apply(p))
  for(const [i,other] of shapes.entries()){
   if(other.kind!=='road')continue
   let copy
   for(const [j,p] of other.points.entries()){
    const q=moved.get(key(p))
    if(!q||q[0]===p[0]&&q[1]===p[1])continue
    copy??=other.points.slice()
    copy[j]=q
   }
   if(copy)update(i,{...other,points:copy})
  }
 }
 // A whole street on its new line, as AtlasMapStroke.dock planned it. Others only
 // come along with an end of theirs, or get a point where it crosses them.
 function place(i,row){
  const {line,ahead,others,joints=[],grown=[]}=action
  const put=(i,row,points,ahead)=>{
   const [before,after]=[row,{...row,points}].map(r=>measure(r).lengthMm)
   update(i,carry({...row,points},row,at=>(at*before+ahead)/after))
  }
  room(line.length+joints.length+grown.length+others.reduce((sum,o)=>sum+o.points.length-shapes[o.road].points.length,0)-(i===index?points.length:0))
  put(i,row,line,ahead)
  for(const {road,points,ahead} of others)put(road,shapes[road],points,ahead)
  for(const [i,row] of connect(next,{joints,grown}))update(i,row)
  // Whatever lies as before is the same street.
  for(const i of changed.slice())if(shapes[i]&&String(next[i].points)===String(shapes[i].points)){
   next[i]=shapes[i]
   changed.splice(changed.indexOf(i),1)
  }
 }
 switch(action?.type){
  case 'delete':
   next.splice(index,1)
   return next
  case 'duplicate':
  case 'move':
  case 'vertex':{
   const {dx,dy}=action
   if(!Number.isFinite(dx)||!Number.isFinite(dy))throw Error('이동할 거리를 확인하세요.')
   const move=([x,y])=>[round(x+dx),round(y+dy)]
   if(action.type==='duplicate'){
    if(shapes.length>=globalThis.AtlasMapShapes.maxShapes)throw Error('지도 도형이 너무 많아 복제할 수 없어요.')
    room(points.length)
    const copy={...shape,points:points.map(move)}
    if(shape.holes)copy.holes=shape.holes.map(h=>h.map(move))
    delete copy.seed
    delete copy.assetId
    if(road&&action.line)place(next.length,copy)
    else update(next.length,copy)
   }else if(road&&action.line)place(index,shape)
   else transform(move,action.type==='vertex'?vertexIndex():undefined)
   // The street it was put on gets the same point.
   if(road&&action.type==='vertex'&&action.joints?.length){
    room(action.joints.length)
    for(const [i,row] of connect(next,action))update(i,row)
   }
   break
  }
  // One end is pulled. Points beyond `keep` go, other streets stay.
  case 'end':{
   const {side,keep,point,joints=[]}=action,n=points.length
   if(!road||Math.abs(side)!==1||!Number.isInteger(keep)||keep<1||keep>n||!point?.every(Number.isSafeInteger))throw Error('조절할 길 끝을 선택하세요.')
   room(joints.length+1)
   const line=(side<0?points.slice().reverse():points).slice(0,keep).concat([point])
   if(side<0)line.reverse()
   const row={...shape,points:line}
   // What stands along it keeps its distance from the end that stays.
   const ratio=measure(shape).lengthMm/measure(row).lengthMm
   update(index,carry(row,shape,at=>side<0?1-(1-at)*ratio:at*ratio))
   for(const [i,item] of connect(next,{joints}))update(i,item)
   break
  }
  case 'rotate':{
   if(!Number.isFinite(action.degrees))throw Error('회전 각도를 확인하세요.')
   if(road&&action.line){place(index,shape);break}
   const degrees=action.degrees%360
   if(!degrees)break
   const [c,s]=axis(degrees),{x,y,angle}=measure(shape)
   transform(([u,v])=>[round(x+c*(u-x)-s*(v-y)),round(y+s*(u-x)+c*(v-y))])
   if(!road)next[index].axisDeg=normalize(angle+degrees)
   break
  }
  case 'resize':{
   if(road&&action.line){place(index,shape);break}
   const keys=fields(road?['widthMm','lengthMm']:site?['widthMm','depthMm']:['widthMm','depthMm','floors'])
   if(keys.some(k=>!Number.isSafeInteger(action[k])||action[k]<=0))throw Error('치수와 층수는 양의 정수로 입력하세요.')
   const f=measure(shape),{x,y}=f
   // Work from the unrounded spans. Re-applying a displayed measurement
   // must leave every original coordinate, including junctions, intact.
   const ratio=k=>keys.includes(k)&&round(f[k])!==action[k]?action[k]/f[k]:1
   if(road){
    const scale=ratio('lengthMm')
    if(scale!==1)transform(([u,v])=>[round(x+(u-x)*scale),round(y+(v-y)*scale)])
    if(keys.includes('widthMm'))update(index,{...next[index],widthMm:action.widthMm})
   }else{
    const w=ratio('widthMm'),d=ratio('depthMm')
    if(w!==1||d!==1){
     const [c,s]=axis(f.angle)
     transform(([u,v])=>{
      const a=(c*(u-x)+s*(v-y))*w,b=(c*(v-y)-s*(u-x))*d
      return [round(x+c*a-s*b),round(y+s*a+c*b)]
     })
     next[index].axisDeg=f.angle
    }
    if(keys.includes('floors'))update(index,{...next[index],floors:action.floors})
   }
   break
  }
  case 'insert':{
   const {edge}=action
   if(!validIndex(edge,points.length-Number(road)))throw Error('점을 추가할 선을 선택하세요.')
   room(1)
   const [x,y]=points[edge],[u,v]=points[(edge+1)%points.length]
   const copy=points.slice()
   copy.splice(edge+1,0,[round((x+u)/2),round((y+v)/2)])
   replace(copy)
   break
  }
  case 'remove':{
   const vertex=vertexIndex()
   if(points.length<=(road?2:3))throw Error(road?'차도에는 점이 2개 이상 있어야 해요.':'윤곽에는 점이 3개 이상 있어야 해요.')
   replace(points.filter((_,i)=>i!==vertex))
   break
  }
  case 'set':{
   const keys=fields(road?['widthMm','roadClass','centerLine','edgeLines','ink','walks','crossings']:site?['walkHeightMm','surface','spacePlan','ink']:['floors','style','ink'])
   const item={...shape}
   for(const k of keys)item[k]=action[k]
   for(const k of ['ink','walks','crossings','surface','spacePlan'])if(item[k]===null)delete item[k]
   update(index,item)
   break
  }
  default:throw Error('지원하지 않는 지도 편집 작업이에요.')
 }
 // A manual change to the outline takes ownership of a filled block.
 if(site&&next[index]!==shape&&action.type!=='set')delete next[index].seed
 // A drag may involve multiple paths. Reject the edit as a unit if even
 // one changed neighbour collapses. Unaffected shapes keep their identity.
 const validated=globalThis.AtlasMapShapes.read(changed.map(i=>next[i]))
 changed.forEach((i,j)=>{next[i]=validated[j]})
 return next
}
return {frame,modify}
})()
