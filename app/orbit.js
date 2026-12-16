// Drag either the canvas in camera mode or the secondary mouse button in
// selection mode. A stationary secondary click retains the editor shortcut.
window.AtlasOrbit=(()=>{
'use strict'
function attach(canvas,{get,canStart,mode,toggle,apply,begin,finish}){
 const $=id=>document.getElementById(id),B=AtlasBearing
 const row=$('paletteDirections')
 row.insertAdjacentHTML('beforeend',`
  <section class="cameraPanel">
   <button id="freeOrbit" type="button">자유 시점</button>
   <div class="cameraControl">
    <label for="viewHeading">회전</label><output id="headingLabel" for="viewHeading"></output>
    <input id="viewHeading" type="range" min="0" max="359" step="1">
   </div>
   <div class="cameraControl">
    <label for="viewPitch">내려다보기</label><output id="pitchLabel" for="viewPitch"></output>
    <input id="viewPitch" type="range" min="15" max="80" step="1">
   </div>
   <button type="button" id="isoView">아이소메트릭 35.3°</button>
   <p id="orbitHelp">오른쪽 버튼을 누르고 좌우로 돌리거나 위아래로 기울이세요.</p>
  </section>`)
 const yaw=$('viewHeading'),elevation=$('viewPitch'),button=$('freeOrbit')
 let drag=null,frame=0,muteMenu=false
 function sync(){
  const {view,pitchDeg,terrain}=get()
  const pitch=pitchDeg??B.isoPitch
  const active=mode()
  const label=Number(pitch.toFixed(1))+'°'
  $('degrees').textContent=view+'°'
  $('resetView').hidden=view===45&&pitch===B.isoPitch
  $('chooseView').setAttribute('aria-label','3D 시점 · 회전 '+view+'° · 내려다보기 '+label)
  $('chooseView').classList.toggle('inOrbit',active)
  $('chooseView').querySelector('span').textContent=active?'자유 시점':'3D 시점'
  button.textContent=active?'선택으로 돌아가기':'자유 시점'
  $('orbitHelp').textContent=terrain?'지형에서는 35.3° 이상으로 내려다볼 수 있어요.':
   matchMedia('(pointer:coarse)').matches?'자유 시점을 켜고 한 손가락으로 화면을 돌리세요.':'오른쪽 버튼을 누르고 좌우로 돌리거나 위아래로 기울이세요.'
  yaw.value=view
  elevation.min=terrain?35:15
  elevation.value=Math.round(pitch)
  elevation.setAttribute('aria-valuetext',label)
  $('headingLabel').textContent=view+'°'
  $('pitchLabel').textContent=label
 }
 button.onclick=()=>{if(canStart())toggle()}
 $('isoView').onclick=()=>{if(canStart())apply(Math.floor(get().view/90)*90+45,B.isoPitch)}
 yaw.oninput=()=>{if(canStart())apply(Number(yaw.value),get().pitchDeg??B.isoPitch)}
 elevation.oninput=()=>{if(canStart())apply(get().view,Number(elevation.value))}
 function draw(){
  frame=0
  if(!drag?.moved)return
  const {view,pitch,dx,dy}=drag
  const heading=B.normal(view+Math.round(dx*.36))
  const tilt=Math.round(dy*.24)
  apply(heading,tilt?Math.round(pitch)+tilt:pitch,true)
 }
 function stop(cancelled){
  if(!drag)return
  if(frame)cancelAnimationFrame(frame)
  frame=0
  const prior=drag
  drag=null
  canvas.classList.remove('orbiting')
  if(prior.moved)finish(cancelled?prior:null)
 }
 function consume(e){
  e.preventDefault()
  e.stopImmediatePropagation()
 }
 canvas.addEventListener('pointerdown',e=>{
  if(drag){consume(e);return}
  muteMenu=false
  if(!e.isPrimary||!canStart())return
  const right=e.button===2&&e.pointerType==='mouse'
  if(!right&&!(mode()&&e.button===0))return
  if(e.button===2)muteMenu=true
  const {view,pitchDeg}=get()
  drag={down:e,view,pitch:pitchDeg??B.isoPitch,moved:false}
  canvas.setPointerCapture(e.pointerId)
  consume(e)
 },true)
 function move(e){
  drag.dx=e.clientX-drag.down.clientX
  drag.dy=e.clientY-drag.down.clientY
  if(!drag.moved&&Math.hypot(drag.dx,drag.dy)>=4){
   drag.moved=true
   canvas.classList.add('orbiting')
   begin()
  }
 }
 canvas.addEventListener('pointermove',e=>{
  if(!drag||drag.down.pointerId!==e.pointerId)return
  consume(e)
  move(e)
  if(drag.moved&&!frame)frame=requestAnimationFrame(draw)
 },true)
 canvas.addEventListener('pointerup',e=>{
  if(!drag||drag.down.pointerId!==e.pointerId)return
  consume(e)
  const {down}=drag
  move(e)
  if(frame)cancelAnimationFrame(frame)
  if(drag.moved)draw()
  const click=!drag.moved&&down.button===2&&!mode()&&!canvas.classList.contains('streetPicking')
  stop(false)
  if(click)canvas.oncontextmenu(down)
 },true)
 for(const name of ['lostpointercapture','pointercancel'])canvas.addEventListener(name,e=>{
  if(drag?.down.pointerId===e.pointerId){consume(e);stop(true)}
 },true)
 window.addEventListener('blur',()=>stop(true))
 window.addEventListener('resize',()=>stop(true))
 document.addEventListener('visibilitychange',()=>{if(document.hidden)stop(true)})
 document.addEventListener('keydown',e=>{
  if(!drag)return
  if(e.key==='Escape')stop(true)
  consume(e)
 },true)
 return {sync,active:()=>!!drag,interrupt:()=>stop(false),
  consumeMenu:e=>e.type==='contextmenu'&&(muteMenu||mode()||!!drag)}
}
return {attach}
})()
