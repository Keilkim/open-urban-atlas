// A crossing belongs to one surveyed street. Store its fraction of the whole
// centre line so that changing the street's scale keeps its relative position.
globalThis.AtlasMapZebra=(()=>{
'use strict'
const code='crossing.zebra',limit=24,eps=1e-6
const valid=c=>c&&Number.isFinite(c.at)&&c.at>=0&&c.at<=1&&Recipes.widthsFor(c.assembly?Recipes.crossing:code).includes(c.widthMm)
function read(crossings){
 if(!Array.isArray(crossings)||crossings.length>limit)throw Error('한 차도에 횡단보도는 24개까지 놓을 수 있어요.')
 return Array.from(crossings,c=>{
  if(!valid(c)||Array.isArray(c))throw Error('횡단보도 위치와 폭을 확인하세요.')
  const item={at:c.at,widthMm:c.widthMm}
  if(Object.hasOwn(c,'assembly')){
   if(c.assembly!==true)throw Error('횡단보도 종류를 확인하세요.')
   item.assembly=true
  }
  if(Object.hasOwn(c,'signals')){
   if(!item.assembly||typeof c.signals!=='boolean')throw Error('횡단보도 신호기 설정을 확인하세요.')
   item.signals=c.signals
  }
  if(Object.hasOwn(c,'ink'))item.ink=AtlasInks.readInk(c.ink)
  return item
 })
}

function measure({points}){
 const along=[0]
 for(let i=1;i<points.length;i++){
  const [x,y]=points[i-1],[u,v]=points[i]
  along.push(along[i-1]+Math.hypot(u-x,v-y))
 }
 function point(d){
  let i=1
  while(i+1<along.length&&along[i]<d)i++
  const [x,y]=points[i-1],[u,v]=points[i],t=(d-along[i-1])/(along[i]-along[i-1])
  return [x+(u-x)*t,y+(v-y)*t]
 }
 return {along,length:along.at(-1),point}
}
function station(road,at){
 const path=measure(road)
 return path.point(at*path.length)
}
// Reserve the actual sill/wing or mast footprint when a walk is present.
// A bare carriageway only needs the painted crossing to fit.
function extent(shape,crossing){
 const margin=crossing.assembly&&shape.walks?(crossing.signals===false?1240:1640):0
 return crossing.widthMm/2+margin
}
function frame(shape,crossing,path=measure(shape)){
 if(shape.kind!=='road'||!valid(crossing))return
 const {points}=shape,{point,along,length}=path
 const mid=crossing.at*length,w=crossing.widthMm/2
 const half=extent(shape,crossing),lo=mid-half,hi=mid+half
 if(lo<-eps||hi>length+eps)return
 // The chord through the two ends gives the tangent across the entire
 // painted width, including when its centre sits on a survey vertex.
 const a=point(mid-w),b=point(mid+w),[x,y]=point(mid)
 const dx=b[0]-a[0],dy=b[1]-a[1],span=Math.hypot(dx,dy)
 if(span<eps)return
 const c=dx/span,s=dy/span
 // The native stripe ends 200 mm before the kerb. Reserve 60 mm for
 // its projected outline. Between vertices the deviation from the tangent
 // is a convex function, so its maximum occurs at one of the samples.
 const inside=([u,v],d)=>Math.hypot(u-x-c*(d-mid),v-y-s*(d-mid))<=140
 if(!inside(point(lo),lo)||!inside(point(hi),hi))return
 for(let i=1;i<along.length-1;i++)
  if(along[i]>lo&&along[i]<hi&&!inside(points[i],along[i]))return
 return {x,y,c,s,length,along,lo,hi}
}
// Stations can be far apart while the two painted rectangles overlap on
// the inside of a bend. Test the two axes of each rectangle in plan.
function overlap(a,b,h){
 const dx=a.x-b.x,dy=a.y-b.y
 const cos=Math.abs(a.c*b.c+a.s*b.s),sin=Math.abs(a.c*b.s-a.s*b.c)
 const within=(u,v)=>{
  const w=(u.hi-u.lo)/2,d=(v.hi-v.lo)/2
  return Math.abs(dx*u.c+dy*u.s)<w+d*cos+h*sin-eps&&
   Math.abs(dx*u.s-dy*u.c)<h+h*cos+d*sin-eps
 }
 return within(a,b)&&within(b,a)
}
// Reject the full measured junction, including both rounded banks.
function gaps(joins,index,along){
 const out=[],banks=joins?.edges?.get(index)
 for(const cuts of [joins?.cuts?.get(index),banks?.[-1],banks?.[1]])
  for(const [j,{before=0,after=0}] of cuts||[])
   out.push([along[j]-before,along[j]+after])
 return out
}
function fits(shape,crossing,joins,index,exclude=-1,path=measure(shape)){
 const f=frame(shape,crossing,path)
 if(!f)return false
 const {length,lo,hi,along}=f,others=shape.crossings||[]
 if(others.length>=limit&&!(exclude>=0&&exclude<others.length))return false
 for(const [a,b] of gaps(joins,index,along))if(lo<b-eps&&hi>a+eps)return false
 for(const [i,other] of others.entries()){
  if(i===exclude)continue
  if(Math.abs(other.at-crossing.at)*length<extent(shape,crossing)+extent(shape,other)-eps)return false
  const otherFrame=frame(shape,other,path)
  if(!otherFrame||overlap(f,otherFrame,shape.widthMm/2-200))return false
 }
 return true
}
// The assembly snaps to the nearest approach of this street. Try the
// exact pointer first, then the boundaries of usable runs. Candidates
// depend on vertex count, so a long road never creates a metre-by-metre scan.
// `any` also moves a bare zebra, which otherwise stays exactly where it was put.
function approach(shape,crossing,joins,index,exclude=-1,any=crossing?.assembly){
 if(!valid(crossing))return
 const path=measure(shape),{length,along}=path
 if(fits(shape,crossing,joins,index,exclude,path))return crossing
 if(!any||shape.crossings?.length>=limit&&exclude<0)return
 const half=extent(shape,crossing),target=crossing.at*length
 if(length<2*half)return
 const candidates=new Set()
 function add(a,b){
  if(a>=half-eps)candidates.add(a)
  if(b<=length-half+eps)candidates.add(b)
 }
 for(const d of along)add(d-half,d+half)
 for(const [a,b] of gaps(joins,index,along))add(a-half,b+half)
 for(const [i,other] of (shape.crossings||[]).entries())if(i!==exclude){
  const d=other.at*length,span=half+extent(shape,other)
  add(d-span,d+span)
 }
 for(const d of [...candidates].sort((a,b)=>Math.abs(a-target)-Math.abs(b-target))){
  const value={...crossing,at:d/length}
  if(fits(shape,value,joins,index,exclude,path))return value
 }
}
function draw(shape,scene,view=45,joins,index,asset){
 if(!shape.crossings?.length)return ''
 if(!scene?.style?.laneMarking){
  const base=AtlasInks.preset(scene?.ink?.mode||'diagram')
  scene={style:{...base.style,...scene?.style},ink:{...base.ink,...scene?.ink},terrain:scene?.terrain}
 }
 const path=measure(shape)
 let html=''
 for(const [i,crossing] of shape.crossings.entries()){
  const f=frame(shape,crossing,path)
  if(!f)continue
  if(crossing.assembly){
   html+=AtlasMapCrossing.draw(shape,crossing,i,f,scene,view,joins,index,asset)
   continue
  }
  const {c,s,x,y}=f
  const ink=AtlasInks.effective(scene,code,crossing.ink)
  const root={code,options:{widthMm:crossing.widthMm,roadWidthMm:shape.widthMm}}
  if(scene.terrain||globalThis.AtlasBearing?.tilted){
   // This group already sits inside the plan-to-camera transformation.
   const [sx,sy]=globalThis.AtlasBearing?.camera(view)||Recipes.rot([1,1],45-view)
   const {g=1,h=1}=globalThis.AtlasBearing||{}
   const project=(a,b)=>{
    const u=x+c*a-s*b,v=y+s*a+c*b
    const shift=scene.terrain?AtlasTerrain.height(scene.terrain,[u,v])*h/g:0
    return [u-sx*shift,v-sy*shift]
   }
   html+='<g data-map-crossing="'+i+'" data-code="'+code+'">'+
    AtlasJunction.draw(root,45,scene.style,ink,project).html+'</g>'
   continue
  }
  // Use the original catalogue paths, including the transparent hit area
  // between bars. Undo the 45° projection at z=3 before applying the
  // street's local bearing. The parent group supplies the actual camera.
  const art=AtlasJunction.draw(root,45,scene.style,ink)
  const k=1/1.7320508
  html+='<g data-map-crossing="'+i+'" data-code="'+code+'" transform="matrix('+
   [c,s,-s,c,x,y].join(' ')+') matrix('+k+' '+(-k)+' 1 1 3 3)">'+art.html+'</g>'
 }
 return html
}
function preview(shape,crossing,view,blocked=false,terrain){
 const f=frame(shape,crossing)
 const {g=1,h:lift=1,rot=Recipes.rot}=globalThis.AtlasBearing||{}
 const project=p=>{
  const [u,v]=rot(p,view-45)
  return Math.round((u-v)*.8660254)+' '+Math.round((u+v)*.5*g-(terrain?lift*AtlasTerrain.height(terrain,p):0))
 }
 const color=blocked?'#b33a25':'#147668'
 const pen=' stroke="'+color+'" stroke-width="2" vector-effect="non-scaling-stroke" pointer-events="none"/>'
 if(!f){
  if(!blocked||!valid(crossing))return ''
  const pos=project(station(shape,crossing.at))
  return '<path d="M-900 -900L900 900M-900 900L900 -900" transform="translate('+pos+')"'+pen
 }
 const {x,y,c,s}=f,w=crossing.widthMm/2,h=shape.widthMm/2-200
 const outline=[[-w,-h],[w,-h],[w,h],[-w,h]].map(([a,b])=>project([x+c*a-s*b,y+s*a+c*b]))
 return '<path d="M'+outline.join('L')+'Z" fill="'+color+'" fill-opacity=".28"'+pen
}
return {read,fits,approach,draw,preview,station,frame,measure,gaps}
})()
