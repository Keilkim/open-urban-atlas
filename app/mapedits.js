// Edits use the same integer millimetres as the scene, before camera rotation.
globalThis.AtlasMapEdits=(()=>{
'use strict'
const validIndex=(i,n)=>Number.isInteger(i)&&i>=0&&i<n
const round=value=>Math.round(value)+0 // normalise -0 for scene round trips
const key=([x,y])=>x+','+y

function modify(shapes,index,action){
 if(!Array.isArray(shapes)||!validIndex(index,shapes.length)||!shapes[index])
  throw Error('편집할 도로나 건물을 선택하세요.')
 const shape=shapes[index],road=shape.kind==='road',points=shape.points
 const next=shapes.slice(),changed=[]
 function update(i,value){
  changed.push(i)
  next[i]=value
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
 switch(action?.type){
  case 'delete':
   next.splice(index,1)
   return next
  case 'move':
  case 'vertex':{
   const {dx,dy}=action
   if(!Number.isFinite(dx)||!Number.isFinite(dy))throw Error('이동할 거리를 확인하세요.')
   transform(([x,y])=>[round(x+dx),round(y+dy)],action.type==='vertex'?vertexIndex():undefined)
   break
  }
  case 'rotate':{
   if(!Number.isFinite(action.degrees))throw Error('회전 각도를 확인하세요.')
   const angle=(action.degrees%360)*Math.PI/180
   const clean=n=>Math.abs(n)<1e-14?0:n
   const c=clean(Math.cos(angle)),s=clean(Math.sin(angle))
   const {x,y}=globalThis.AtlasMapLayout.envelope(points)
   transform(([u,v])=>[round(x+c*(u-x)-s*(v-y)),round(y+s*(u-x)+c*(v-y))])
   break
  }
  case 'insert':{
   const {edge}=action
   if(!validIndex(edge,points.length-Number(road)))throw Error('점을 추가할 선을 선택하세요.')
   if(shapes.reduce((sum,item)=>sum+item.points.length,0)>=globalThis.AtlasMapShapes.maxPoints)
    throw Error('지도에 꼭짓점이 너무 많습니다. 다른 점을 지운 뒤 다시 시도하세요.')
   const [x,y]=points[edge],[u,v]=points[(edge+1)%points.length]
   const copy=points.slice()
   copy.splice(edge+1,0,[round((x+u)/2),round((y+v)/2)])
   replace(copy)
   break
  }
  case 'remove':{
   const vertex=vertexIndex()
   if(points.length<=(road?2:3))throw Error(road?'도로에는 점이 2개 이상 필요합니다.':'건물에는 꼭짓점이 3개 이상 필요합니다.')
   replace(points.filter((_,i)=>i!==vertex))
   break
  }
  case 'set':{
   const allowed=road?['widthMm','roadClass']:['floors','style']
   const keys=Object.keys(action).filter(k=>k!=='type')
   if(!keys.length||!keys.every(k=>allowed.includes(k)))throw Error('도로나 건물에 맞는 속성을 선택하세요.')
   const item={...shape}
   for(const k of keys)item[k]=action[k]
   update(index,item)
   break
  }
  default:throw Error('지원하지 않는 지도 편집 작업입니다.')
 }
 // A drag may involve multiple paths. Reject the edit as a unit if even
 // one changed neighbour collapses. Unaffected shapes keep their identity.
 const validated=globalThis.AtlasMapShapes.read(changed.map(i=>next[i]))
 changed.forEach((i,j)=>{next[i]=validated[j]})
 return next
}
return {modify}
})()
