// The first finger may already be painting or moving a linked group when
// the second arrives. Roll that gesture back once. Keep all remaining
// fingers in camera mode until the last contact ends.
window.AtlasTouchView=(()=>{
'use strict'
function attach(canvas,{cancel,get,set,defer}){
 const points=new Map()
 let camera=false,pending=null,start=null,frame=0
 function pair(){
  if(points.size<2)return null
  const [a,b]=points.values(),box=canvas.getBoundingClientRect()
  return {
   center:[(a.clientX+b.clientX)/2-box.left,(a.clientY+b.clientY)/2-box.top],
   gap:Math.max(8,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY))
  }
 }
 function draw(){
  frame=0
  const now=pair()
  if(!now||!start)return
  const {scale,base,offset,center,gap}=start
  const next=Math.min(base*12,Math.max(base*.3,scale*now.gap/gap))
  // Keep the same map location under the midpoint, including at zoom limits.
  set(next,now.center.map((v,i)=>v-(center[i]-offset[i])*next/scale))
 }
 function stop(e){
  e.preventDefault()
  e.stopImmediatePropagation()
 }
 canvas.addEventListener('pointerdown',e=>{
  if(e.pointerType!=='touch')return
  points.set(e.pointerId,e)
  if(!camera&&points.size===1){
   // Click-to-move and bank choices otherwise commit on the very first down.
   if(defer?.(e)){
    pending=e
    canvas.setPointerCapture(e.pointerId)
    stop(e)
   }
   return
  }
  stop(e)
  if(!camera){
   camera=true
   pending=null
   cancel()
  }
  for(const id of points.keys())canvas.setPointerCapture(id)
  if(points.size===2)start={...get(),...pair()}
 },true)
 canvas.addEventListener('pointermove',e=>{
  if(!points.has(e.pointerId))return
  points.set(e.pointerId,e)
  if(!camera&&!pending)return
  stop(e)
  if(start&&!frame)frame=requestAnimationFrame(draw)
 },true)
 function finish(e){
  if(!points.has(e.pointerId))return
  if(frame){cancelAnimationFrame(frame);draw()}
  points.delete(e.pointerId)
  if(camera){
   stop(e)
   start=points.size>=2?{...get(),...pair()}:null
   if(!points.size)camera=false
  }else if(pending){
   const tap=pending
   pending=null
   if(e.type==='pointerup'){
    stop(e)
    if(defer(tap))canvas.onpointerdown(tap)
   }
  }
 }
 for(const name of ['pointerup','pointercancel'])canvas.addEventListener(name,finish,true)
}
return {attach}
})()
