// The first finger may already be painting or moving a linked group when
// the second arrives. Shortly after the press the two are one pinch: roll the
// stroke back once. A stroke that is well under way goes on under a palm that
// touches the glass, and ends where it was if two fingers do move the view.
// Keep all remaining fingers in camera mode until the last contact ends. The
// second finger may come down anywhere: on a small screen bars and the palette
// are never far.
window.AtlasTouchView=(()=>{
'use strict'
// A pinch always wobbles a little. Only a clear twist, in degrees, turns the view.
const slack=12
// A stroke is under way once it has come this far, in px, or for this long.
const far=40,wobble=16,long=500
// A palm that joins an early stroke is gone after a moment. One that has not
// moved against the finger within a second belongs to a hand that just rests.
const brush=150,rest=1000,nudge=6
function attach(canvas,{busy,cancel,finish:land,get,set,twist,settle,defer,preview,release,discard}){
 // Guests are fingers that came while the first one had something on the way.
 const points=new Map(),beside=new Map(),guests=new Map()
 let camera=false,pending=null,start=null,frame=0,turned=0,turning=false
 let first=null,travel=0,brushed=false,pen=null
 function pair([a,b]=points.values()){
  if(!b)return null
  const box=canvas.getBoundingClientRect()
  return {
   center:[(a.clientX+b.clientX)/2-box.left,(a.clientY+b.clientY)/2-box.top],
   gap:Math.max(8,Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)),
   angle:Math.atan2(b.clientY-a.clientY,b.clientX-a.clientX)*180/Math.PI
  }
 }
 // Fingers that come or go start a new pinch from what the screen shows.
 function begin(){
  start=points.size>=2?{...get(),...pair()}:null
  turned=0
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
  let swing=((now.angle-start.angle)%360+540)%360-180
  if(!turning){
   turned+=swing
   start.angle=now.angle
   if(Math.abs(turned)<slack)return
   turning=true
   swing=turned-Math.sign(turned)*slack
  }
  twist(swing,now.center)
  start={...get(),...now}
 }
 // The last twist is over as soon as one of its two fingers is gone.
 function untwist(){
  if(turning)settle(points.size>=2)
  turning=false
 }
 function stop(e){
  e.preventDefault()
  e.stopImmediatePropagation()
 }
 const way=(a,b)=>[b.clientX-a.clientX,b.clientY-a.clientY]
 function join(guest){
  const {id,down,ripe,host}=guest
  camera=true
  // What was drawn before the second finger came stays, like after a release.
  if(ripe&&!pending)land(host)
  else cancel(travel>=wobble)
  pending=null
  for(const [key,g] of [[id,guest],...guests])if(!g.idle)points.set(key,g.at)
  guests.clear()
  for(const key of points.keys())canvas.setPointerCapture(key)
  // Both fingers have moved since. The map catches up with them.
  start={...get(),...pair([host,down])}
  turned=0
  if(!frame)frame=requestAnimationFrame(draw)
 }
 // Does a guest move the view together with the first finger? Only a real pinch
 // or twist goes against it. A palm goes along with the hand that draws.
 function judge(now){
  const [host]=points.values()
  for(const guest of guests.values()){
   if(guest.idle)continue
   const {down,at,ripe}=guest,v=way(down,at),moved=Math.hypot(...v),age=now-down.timeStamp
   if(ripe){
    const u=way(guest.host,host)
    if(age>rest)guest.idle=true
    else if(moved>=wobble&&moved>=Math.hypot(...u)/2&&u[0]*v[0]+u[1]*v[1]<.4*moved*moved)return join(guest)
   }else if(moved>=nudge||age>=brush)return join(guest)
  }
 }
 function press(e){
  // While a pen draws, the hand that holds it lies on the glass.
  if(pen!=null){
   guests.set(e.pointerId,{idle:true})
   stop(e)
   return
  }
  // Two fingers put down together are a pinch even if the first one hit a
  // bar. A thumb that has been resting there for a while is not.
  for(const [id,first] of [...beside])if(e.timeStamp-first.timeStamp<300){
   // Whatever it hit must not go on waiting for that finger to lift.
   first.target.dispatchEvent(new PointerEvent('pointercancel',{pointerId:id,pointerType:'touch',isPrimary:first.isPrimary}))
   points.set(id,first)
  }
  beside.clear()
  if(!camera&&points.size===1&&busy()){
   const [host]=points.values(),age=e.timeStamp-first.timeStamp
   guests.set(e.pointerId,{id:e.pointerId,down:e,at:e,host,ripe:travel>=far||travel>=wobble&&age>=long})
   stop(e)
   return
  }
  points.set(e.pointerId,e)
  if(!camera&&points.size===1){
   first=e
   travel=0
   brushed=false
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
  if(points.size===2)begin()
 }
 document.addEventListener('pointerdown',e=>{
  if(e.pointerType==='pen'&&canvas.contains(e.target)){
   // The hand comes down before the pen does. It draws nothing.
   if(points.size&&!camera)cancel()
   pending=null
   for(const id of [...points.keys(),...guests.keys()])guests.set(id,{idle:true})
   interrupt(true)
   pen=e.pointerId
  }
  if(e.pointerType!=='touch')return
  if(pen!=null||points.size||canvas.contains(e.target))press(e)
  else beside.set(e.pointerId,e)
 },true)
 document.addEventListener('pointermove',e=>{
  const guest=guests.get(e.pointerId)
  if(guest){
   guest.at=e
   stop(e)
   if(!guest.idle)judge(e.timeStamp)
   return
  }
  if(!points.has(e.pointerId))return
  points.set(e.pointerId,e)
  if(!camera){
   travel=Math.max(travel,Math.hypot(...way(first,e)))
   if(guests.size)judge(e.timeStamp)
  }
  if(!camera&&!pending)return
  stop(e)
  if((start||pending)&&!frame)frame=requestAnimationFrame(draw)
 },true)
 function finish(e){
  beside.delete(e.pointerId)
  if(pen===e.pointerId)pen=null
  const guest=guests.get(e.pointerId)
  if(guest){
   guests.delete(e.pointerId)
   stop(e)
   if(!guest.idle&&!guest.ripe)brushed=true
   return
  }
  if(!points.has(e.pointerId))return
  if(!camera){
   // Two fingers that tap the glass together place and pick nothing.
   const other=[...guests].filter(([,g])=>!g.idle&&!g.ripe)
   if(other.length||brushed&&travel<wobble){
    if(frame)cancelAnimationFrame(frame)
    frame=0
    pending=null
    stop(e)
    cancel()
    points.clear()
    for(const [id,g] of other){points.set(id,g.at);guests.delete(id)}
    camera=!!points.size
    return
   }
   for(const g of guests.values())g.idle=true
  }
  if(frame){
   cancelAnimationFrame(frame);frame=0
   if(camera)draw()
  }
  points.delete(e.pointerId)
  if(camera){
   stop(e)
   untwist()
   begin()
   if(!points.size)camera=false
  }else if(pending){
   pending=null
   stop(e)
   // Capture routes the lift back to the canvas even over a toolbar.
   // Use the final coordinates, never replay the initial press as a move.
   if(defer())release(e)
  }
 }
 for(const name of ['pointerup','pointercancel'])document.addEventListener(name,finish,true)
 // The browser may interrupt a pending drag without delivering a lift.
 // Clear tracked fingers too, or a retry will look like a pinch.
 function interrupt(hand=false){
  if(frame)cancelAnimationFrame(frame)
  if(pending)discard()
  untwist()
  frame=0;pending=null;camera=false;start=null;pen=null
  points.clear();beside.clear()
  if(!hand)guests.clear()
 }
 canvas.addEventListener('lostpointercapture',e=>{
  if(points.has(e.pointerId)&&!canvas.hasPointerCapture(e.pointerId))interrupt()
 })
 window.addEventListener('blur',()=>interrupt())
 window.addEventListener('resize',()=>interrupt())
 document.addEventListener('visibilitychange',()=>{if(document.hidden)interrupt()})
}
return {attach}
})()
