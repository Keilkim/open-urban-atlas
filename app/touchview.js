// The first finger may already be painting or moving a linked group when
// the second arrives. Roll that gesture back once. Keep all remaining
// fingers in camera mode until the last contact ends.
window.AtlasTouchView=(()=>{
'use strict'
function attach(canvas,{cancel,get,set,defer,preview,release,discard}){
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
  if(pending){
   preview(points.get(pending.pointerId))
   return
  }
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
   // Tap-to-move and copy otherwise commit on the very first down.
   if(defer()){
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
  if((start||pending)&&!frame)frame=requestAnimationFrame(draw)
 },true)
 function finish(e){
  if(!points.has(e.pointerId))return
  if(frame){
   cancelAnimationFrame(frame);frame=0
   if(camera)draw()
  }
  points.delete(e.pointerId)
  if(camera){
   stop(e)
   start=points.size>=2?{...get(),...pair()}:null
   if(!points.size)camera=false
  }else if(pending){
   pending=null
   stop(e)
   // Capture routes the lift back to the canvas even over a toolbar.
   // Use the final coordinates, never replay the initial press as a move.
   if(defer())release(e)
  }
 }
 for(const name of ['pointerup','pointercancel'])canvas.addEventListener(name,finish,true)
 // The browser may interrupt a pending drag without delivering a lift.
 // Clear tracked fingers too, or a retry will look like a pinch.
 function interrupt(){
  if(frame)cancelAnimationFrame(frame)
  if(pending)discard()
  frame=0;pending=null;camera=false;start=null
  points.clear()
 }
 canvas.addEventListener('lostpointercapture',e=>{
  if(points.has(e.pointerId)&&!canvas.hasPointerCapture(e.pointerId))interrupt()
 })
 window.addEventListener('blur',interrupt)
 window.addEventListener('resize',interrupt)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)interrupt()})
}
return {attach}
})()
