// A crossing belongs to one surveyed street. Store its fraction of the whole
// centre line so that changing the street's scale keeps its relative position.
globalThis.AtlasMapZebra=(()=>{
'use strict'
const code='crossing.zebra',limit=24,eps=1e-6
const valid=c=>c&&Number.isFinite(c.at)&&c.at>=0&&c.at<=1&&Recipes.widths.includes(c.widthMm)
function read(crossings){
 if(!Array.isArray(crossings)||crossings.length>limit)throw Error('한 도로에 횡단보도는 24개까지 놓을 수 있어요.')
 return Array.from(crossings,c=>{
  if(!valid(c)||Array.isArray(c))throw Error('횡단보도 위치와 폭을 확인하세요.')
  const item={at:c.at,widthMm:c.widthMm}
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
function frame(shape,crossing,path=measure(shape)){
 if(shape.kind!=='road'||!valid(crossing))return
 const {points}=shape,{point,along,length}=path
 const mid=crossing.at*length,w=crossing.widthMm/2
 const lo=mid-w,hi=mid+w
 if(lo<-eps||hi>length+eps)return
 // The chord through the two ends gives the tangent across the entire
 // painted width, including when its centre sits on a survey vertex.
 const a=point(lo),b=point(hi),[x,y]=point(mid)
 const dx=b[0]-a[0],dy=b[1]-a[1],span=Math.hypot(dx,dy)
 if(span<eps)return
 const c=dx/span,s=dy/span
 // The native stripe ends 200 mm before the kerb. Reserve 60 mm for
 // its projected outline. Between vertices the deviation from the tangent
 // is a convex function, so its maximum occurs at one of the samples.
 const inside=([u,v],d)=>Math.hypot(u-x-c*(d-mid),v-y-s*(d-mid))<=140
 if(!inside(a,lo)||!inside(b,hi))return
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
function fits(shape,crossing,joins,index,exclude=-1){
 const path=measure(shape),f=frame(shape,crossing,path)
 if(!f)return false
 const {length,lo,hi,along}=f,others=shape.crossings||[]
 if(others.length>=limit&&!(exclude>=0&&exclude<others.length))return false
 for(const [i,other] of others.entries()){
  if(i===exclude)continue
  if(Math.abs(other.at-crossing.at)*length<(other.widthMm+crossing.widthMm)/2-eps)return false
  const otherFrame=frame(shape,other,path)
  if(!otherFrame||overlap(f,otherFrame,shape.widthMm/2-200))return false
 }
 // A rounded return may continue beyond the centre line's interruption.
 const banks=joins?.edges?.get(index)
 for(const gaps of [joins?.cuts?.get(index),banks?.[-1],banks?.[1]])
  for(const [j,{before=0,after=0}] of gaps||[])
   if(lo<along[j]+after-eps&&hi>along[j]-before+eps)return false
 return true
}
function draw(shape,scene){
 if(!shape.crossings?.length)return ''
 if(!scene?.style?.laneMarking){
  const base=AtlasInks.preset(scene?.ink?.mode||'diagram')
  scene={style:{...base.style,...scene?.style},ink:{...base.ink,...scene?.ink}}
 }
 const path=measure(shape)
 let html=''
 for(const [i,crossing] of shape.crossings.entries()){
  const f=frame(shape,crossing,path)
  if(!f)continue
  const {c,s,x,y}=f
  const ink=AtlasInks.effective(scene,code,crossing.ink)
  const root={code,options:{widthMm:crossing.widthMm,roadWidthMm:shape.widthMm}}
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
function preview(shape,crossing,view,blocked=false){
 const f=frame(shape,crossing)
 const project=p=>{
  const [u,v]=Recipes.rot(p,view-45)
  return Math.round((u-v)*.8660254)+' '+Math.round((u+v)*.5)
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
return {read,fits,draw,preview,station,frame}
})()
