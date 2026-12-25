// Turning the view. Hold the wheel button or the right button on the drawing
// and drag, twist two fingers, or take the dial beside the zoom. When the hand
// lets go, 회전 스냅 brings the view to the nearest of the four directions.
// Without it the view stays as it is.
window.AtlasOrbit=(()=>{
'use strict'
const B=AtlasBearing,$=id=>document.getElementById(id)
// Degrees for one pixel of the hand. A tilt below the slip was not meant.
const around=.36,over=.24,slip=8,glideTime=200
const snapKey='atlas.turnSnap',toldKey='atlas.turnSnapHint'
const words=['위','오른쪽 위','오른쪽','오른쪽 아래','아래','왼쪽 아래','왼쪽','왼쪽 위']
const nearest=view=>Math.floor(B.normal(view)/90)*90+45
// The short way from one direction to another, clockwise positive.
const swing=(from,to)=>((to-from)%360+540)%360-180
// North points up at 0° and moves clockwise, like the drawing itself.
const face=`
 <circle class="rim" r="17.5"/>
 ${[45,135,225,315].map(a=>'<path class="tick" data-tick="'+a+'" transform="rotate('+a+')" d="M0-21V-14.5"/>').join('')}
 <g id="dialHand"><path d="M0 0V-9"/><circle r="6.8" cy="-13"/><text id="dialNorth" y="-13" dy=".36em" text-anchor="middle">N</text></g>`
function attach(canvas,{get,canStart,turn,pivot,begin,finish,tip}){
 const {kept,keep,icon}=window.AtlasInterface
 $('paletteDirections').insertAdjacentHTML('beforeend',`
  <div class="viewNumbers">
   <label for="viewHeading">방향</label>
   <span><input id="viewHeading" type="number" inputmode="numeric" min="0" max="359" step="1">°</span>
   <label for="viewPitch">기울기</label>
   <span><input id="viewPitch" type="number" inputmode="numeric" min="15" max="80" step="1">°</span>
   <input id="viewTilt" type="range" min="15" max="80" step="1" aria-label="기울기">
   <small id="tiltNote" role="status" hidden></small>
  </div>
  <button id="resetView" type="button">${icon('homeView')}기본 시점</button>`)
 const dial=$('dial'),button=$('turnSnap'),note=$('turnNote'),heading=$('viewHeading'),pitchField=$('viewPitch'),tilt=$('viewTilt')
 const still=matchMedia('(prefers-reduced-motion:reduce)')
 let drag=null,glide=null,frame=0,moving=false,muteMenu=false,snapping=kept(snapKey)!=='off'
 dial.insertAdjacentHTML('beforeend',face)
 const hand=$('dialHand'),north=$('dialNorth'),ticks=dial.querySelectorAll('.tick')
 const now=()=>{const {view,pitchDeg}=get();return [view,pitchDeg??B.isoPitch]}
 // A number that is being typed stays as it is until it is entered.
 function sync(entered=false){
  const [view,pitch]=now(),shown=Math.round(view)%360,label=Number(pitch.toFixed(1))+'°'
  hand.setAttribute('transform','rotate('+view+')')
  north.setAttribute('transform','rotate('+-view+' 0 -13)')
  for(const tick of ticks)tick.classList.toggle('here',Number(tick.dataset.tick)===view)
  dial.setAttribute('aria-valuenow',shown)
  dial.setAttribute('aria-valuetext','북쪽이 '+words[Math.round(view/45)%8]+' · '+shown+'°')
  $('degrees').textContent=shown+'°'
  $('chooseView').setAttribute('aria-label','3D 시점 · 방향 '+shown+'° · 기울기 '+label)
  $('resetView').disabled=view===45&&pitch===B.isoPitch
  tilt.min=pitchField.min=get().terrain?35:15
  tilt.value=Math.round(pitch)
  tilt.setAttribute('aria-valuetext',label)
  if(entered||heading!==document.activeElement)heading.value=shown
  if(entered||pitchField!==document.activeElement)pitchField.value=Math.round(pitch)
 }
 function show(view,pitch,about,live){
  if(!moving){moving=true;begin()}
  turn(B.normal(view),pitch,about,live)
  sync()
 }
 function settle(event){
  canvas.classList.remove('orbiting')
  if(!moving)return
  moving=false
  finish(event)
 }
 // Ease from wherever the view is to a direction, about the point that was held.
 function ease(view,pitch,about,done){
  if(glide)cancelAnimationFrame(glide.frame)
  const [a,p]=now(),dv=swing(a,view),dp=pitch-p,start=performance.now()
  glide={view,pitch,frame:0,arrive(){
   glide=null
   show(view,pitch,about)
   settle(done?.event)
   if(done?.tell)explain()
  }}
  if(still.matches||!dv&&!dp){glide.arrive();return}
  canvas.classList.add('orbiting')
  const step=()=>{
   const t=Math.min(1,(performance.now()-start)/glideTime),k=1-(1-t)**3
   if(t===1){glide.arrive();return}
   show(a+dv*k,p+dp*k,about)
   glide.frame=requestAnimationFrame(step)
  }
  glide.frame=requestAnimationFrame(step)
 }
 // The first time the view turns by itself, say why beside the switch that
 // stops it. The line at the foot of the paper belongs to the tool in the hand.
 function explain(){
  keep(toldKey,'1')
  say('가까운 방향에 맞췄어요. 돌린 각도 그대로 두려면 ‘회전 스냅’을 끄세요.')
 }
 let hush=()=>{}
 function say(text,at=note){
  hush()
  at.textContent=text
  at.hidden=false
  hush=()=>{
   clearTimeout(timer)
   at.hidden=true
   document.removeEventListener('pointerdown',hush,true)
  }
  const timer=setTimeout(hush,9000)
  document.addEventListener('pointerdown',hush,true)
 }
 // Anything else that is done meanwhile finds the view at its goal.
 function land(){
  if(!glide)return
  cancelAnimationFrame(glide.frame)
  glide.arrive()
 }
 function go(view,pitch=now()[1]){
  land()
  show(view,pitch,null,false)
  settle()
 }
 // Take hold. A view that is still on its way is caught where it is.
 function take(about,more){
  const caught=glide
  if(caught)cancelAnimationFrame(caught.frame)
  glide=null
  const [view,pitch]=now()
  drag={view,pitch,about,caught,rest:caught?caught.pitch:pitch,back:caught?[caught.view,caught.pitch]:[view,pitch],moved:false,...more}
 }
 function start(){
  drag.moved=true
  canvas.classList.add('orbiting')
 }
 function move(dv,dp){
  drag.view+=dv
  drag.pitch=Math.min(80,Math.max(get().terrain?B.isoPitch:15,drag.pitch+dp))
  if(!frame)frame=requestAnimationFrame(draw)
 }
 function draw(){
  frame=0
  if(drag?.moved)show(drag.view,drag.pitch,drag.about)
 }
 function release(event){
  if(!drag)return
  if(frame){cancelAnimationFrame(frame);draw()}
  const {about,rest,back,moved,caught}=drag
  drag=null
  if(!moved){
   if(caught)ease(...back,about)
   return
  }
  if(!snapping){settle(event);return}
  const [view,pitch]=now(),to=nearest(view)
  ease(to,Math.abs(pitch-rest)<slip?rest:pitch,about,{event,tell:Math.abs(swing(view,to))>=1&&!kept(toldKey)})
 }
 function cancel(){
  if(!drag)return
  if(frame)cancelAnimationFrame(frame)
  frame=0
  const {moved,caught,back,about}=drag
  drag=null
  if(!moved&&!caught)return
  show(...back,about)
  settle()
 }
 function consume(e){
  e.preventDefault()
  e.stopImmediatePropagation()
 }
 const turns=e=>e.pointerType!=='touch'&&(e.button===2||e.button===1&&!e.shiftKey)
 // The press that catches a gliding view goes on from there. Every other press
 // or key acts on the view as it will be.
 document.addEventListener('pointerdown',e=>{
  if(glide&&!(canvas.contains(e.target)&&turns(e))&&!dial.contains(e.target))land()
 },true)
 document.addEventListener('keydown',e=>{
  if(drag){
   if(e.key==='Escape')cancel()
   consume(e)
  }else land()
 },true)
 canvas.addEventListener('pointerdown',e=>{
  if(drag){consume(e);return}
  muteMenu=false
  if(!e.isPrimary||!turns(e)||!canStart())return
  if(e.button===2)muteMenu=true
  take(pivot(e),{down:e,x:e.clientX,y:e.clientY})
  canvas.setPointerCapture(e.pointerId)
  consume(e)
 },true)
 // The wheel button would otherwise start to scroll by itself on Windows.
 canvas.addEventListener('mousedown',e=>{if(e.button===1)e.preventDefault()})
 // Another button that joins in has no part in it. Its release takes the pointer
 // away from the canvas, and the turn ends with the button that began it.
 const held=e=>!!(e.buttons&[1,4,2][drag.down.button])
 canvas.addEventListener('pointermove',e=>{
  if(!drag?.down||drag.down.pointerId!==e.pointerId)return
  consume(e)
  if(e.pointerType==='mouse'&&!held(e)){release(e);return}
  if(drag.moved)move((drag.x-e.clientX)*around,(e.clientY-drag.y)*over)
  // Count from where the press became a drag, so that nothing jumps.
  else if(Math.hypot(e.clientX-drag.down.clientX,e.clientY-drag.down.clientY)>=4)start()
  drag.x=e.clientX;drag.y=e.clientY
 },true)
 canvas.addEventListener('pointerup',e=>{
  if(!drag?.down||drag.down.pointerId!==e.pointerId)return
  consume(e)
  const {down,moved}=drag
  release(e)
  // A short press of the right button is what it is without a view to turn.
  if(!moved&&down.button===2&&!canvas.classList.contains('streetPicking'))canvas.oncontextmenu(down)
 },true)
 for(const node of [canvas,dial])for(const name of ['lostpointercapture','pointercancel'])node.addEventListener(name,e=>{
  if((drag?.down||drag?.knob)?.pointerId!==e.pointerId)return
  consume(e)
  if(e.type==='lostpointercapture'&&drag.down&&e.pointerType==='mouse'&&held(e)){canvas.setPointerCapture(e.pointerId);return}
  dial.classList.remove('held')
  cancel()
 },true)
 window.addEventListener('blur',cancel)
 window.addEventListener('resize',cancel)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)cancel()})
 // The dial: take it anywhere and turn it, or press beside a tick.
 let tapped=null
 function spot(e){
  const box=dial.getBoundingClientRect()
  const x=e.clientX-box.left-box.width/2,y=e.clientY-box.top-box.height/2
  // Right on the axle there is no direction to follow.
  return Math.hypot(x,y)<5?null:B.normal(Math.atan2(x,-y)*180/Math.PI)
 }
 dial.addEventListener('pointerdown',e=>{
  // The focus stays where it was: the arrow keys go on moving the selection.
  e.preventDefault()
  if(e.button!==0||!e.isPrimary||drag||!canStart())return
  take(null,{knob:e,at:spot(e)})
  dial.setPointerCapture(e.pointerId)
  dial.classList.add('held')
 })
 dial.addEventListener('pointermove',e=>{
  if(!drag?.knob||drag.knob.pointerId!==e.pointerId)return
  const angle=spot(e)
  if(drag.moved){
   if(angle!=null&&drag.at!=null)move(swing(drag.at,angle),0)
  }else if(Math.hypot(e.clientX-drag.knob.clientX,e.clientY-drag.knob.clientY)<(e.pointerType==='touch'?8:4))return
  else start()
  drag.at=angle??drag.at
 })
 dial.addEventListener('pointerup',e=>{
  if(!drag?.knob||drag.knob.pointerId!==e.pointerId)return
  const {moved,at,rest}=drag
  dial.classList.remove('held')
  release()
  const twice=!moved&&tapped&&e.timeStamp-tapped<400
  tapped=moved||twice?null:e.timeStamp
  if(twice)ease(45,B.isoPitch,null)
  else if(!moved&&at!=null)ease(nearest(at),rest,null)
 })
 // Keys are pressed again and again, so they act at once.
 dial.onkeydown=e=>{
  const step={ArrowRight:1,ArrowUp:1,ArrowLeft:-1,ArrowDown:-1}[e.key]
  if(!step&&e.key!=='Home'||e.ctrlKey||e.metaKey||e.altKey)return
  e.preventDefault()
  e.stopPropagation()
  if(!canStart())return
  const [view]=now()
  if(!step)go(45,B.isoPitch)
  else if(!snapping)go(Math.round(view)+5*step)
  // From a free angle the next direction is the one that lies ahead.
  else go(nearest(view+step*(view%90===45?90:45)))
 }
 button.setAttribute('aria-pressed',String(snapping))
 button.onclick=()=>{
  snapping=!snapping
  keep(snapKey,snapping?'on':'off')
  button.setAttribute('aria-pressed',String(snapping))
  tip(snapping?'손을 떼면 가까운 방향에 맞춰요.':'돌린 각도에 그대로 멈춰요.')
  const [view,pitch]=now()
  if(snapping&&canStart())ease(nearest(view),pitch,null)
 }
 // The menu holds the exact numbers. The next digits replace an entered one.
 function enter(field,view,pitch){
  hush()
  if(field.value!==''&&canStart())go(view,pitch)
  sync(true)
  if(field===document.activeElement)field.select()
 }
 heading.onchange=()=>enter(heading,Number(heading.value))
 pitchField.onchange=()=>{
  const n=pitchField.valueAsNumber
  enter(pitchField,now()[0],n)
  const said=window.AtlasWords.limit('기울기',n,Number(pitchField.min),Number(pitchField.max),'°')
  if(said)say(said,$('tiltNote'))
 }
 tilt.oninput=()=>{
  if(!canStart())return
  canvas.classList.add('orbiting')
  show(now()[0],Number(tilt.value),null)
 }
 tilt.onchange=()=>settle()
 $('resetView').onclick=()=>{if(canStart())go(45,B.isoPitch)}
 return {sync,land,go,active:()=>!!drag,interrupt:()=>release(),
  // Two fingers that turn against each other, see touchview.js.
  twist(degrees,about){
   if(!drag){
    if(!canStart())return
    take(about,{})
    start()
   }
   Object.assign(drag,{about,view:drag.view+degrees})
   show(drag.view,drag.pitch,about)
  },
  consumeMenu:e=>e.type==='contextmenu'&&(muteMenu||!!drag)}
}
return {attach}
})()
