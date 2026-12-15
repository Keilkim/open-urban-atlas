// A continuous edit is a single history step, even if the pointer leaves the pad.
window.AtlasLightPanel=(()=>{
'use strict'
const $=id=>document.getElementById(id),light=window.AtlasDaylight
const svg=(name,content)=>'<svg class="'+name+'" viewBox="0 0 86 38" aria-hidden="true">'+content+'</svg>'
const city='<path fill="currentColor" d="M0 38V28H9V20H19V32H22V23H30V28H37V33H45V17H54V12H58V17H63V29H67V24H77V32H86V38Z"/>'
const sky={
 day:'<circle cx="29" cy="12" r="6" fill="#fff7c1"/>',
 dusk:'<circle cx="37" cy="25" r="8" fill="#ffe8a8"/>',
 night:'<path fill="#fff5db" d="M20 6a7 7 0 1 0 8 9A8 8 0 0 1 20 6M38 6h1.6v1.6H38zM68 10h2v2h-2zM9 14h1v1H9z"/>'
}
const labels={day:'낮',dusk:'노을',night:'밤'}
function range(key,label){
 return '<label class="lightRow"><span>'+label+'</span><input aria-label="'+label+'" id="light-'+key+'" data-light="'+key+'" type="range" min="0" max="100"></label>'
}
function attach({current,ready,snapshot,preview,finish}){
 const toggle=$('environment'),panel=$('lightPanel')
 panel.innerHTML='<div class="lightTitle"><h2>환경</h2><button id="noLight">기본 도면</button><button class="sq" id="closeLight" aria-label="환경 닫기">'+
  AtlasInterface.icon('close')+'</button></div><div class="lightTiles">'+
  Object.keys(labels).map(k=>'<button data-sky="'+k+'">'+svg('sky-'+k,sky[k]+city)+'<span>'+labels[k]+'</span></button>').join('')+
  '</div>'+range('time','시간대')+
  '<div class="lightPadLabel"><b>빛 방향</b><span>바깥으로 끌수록 그림자가 길어져요</span></div>'+
  '<svg id="sunPad" viewBox="0 0 266 120" tabindex="0" role="group" aria-label="빛 방향과 그림자 길이" aria-describedby="padKeys">'+
   '<ellipse cx="133" cy="60" rx="109" ry="45" fill="none" stroke="currentColor" opacity=".37"/>'+
   '<ellipse cx="133" cy="60" rx="60" ry="25" fill="none" stroke="currentColor" opacity=".28" stroke-dasharray="2 4"/>'+
   '<path d="M14 60h238M133 6v108" stroke="currentColor" opacity=".15"/>'+
   '<path id="dialShade" stroke="#142745" stroke-width="14" opacity=".26"/>'+
   '<path d="M122 54l11-6 11 6v12l-11 6-11-6Z" fill="#6e86aa"/><path d="M122 54l11 6 11-6-11-6Z" fill="#fff"/><path d="M133 60v12l-11-6V54Z" fill="#b4c6e2"/>'+
   '<g id="sunKnob"><circle r="18" fill="#fff" opacity=".28"/><circle r="12" fill="#ffc354" stroke="white" stroke-width="3"/></g></svg>'+
  '<span class="srOnly" id="padKeys">해를 끌거나 화살표 키로 이동하세요. Home 키로 가운데에 놓습니다.</span>'+
  range('shadow','그림자')+'<div class="lightDivider"></div>'+range('lamps','가로등')+range('windows','실내등')+'<div class="lightTint">'+range('tint','조명 색')+'<input type="color" id="lampColor" aria-label="조명 색 직접 선택" title="직접 색 선택 · 색띠를 움직이면 기본 색으로 돌아갑니다"></div>'
 const pad=$('sunPad'),knob=$('sunKnob'),fields=[...panel.querySelectorAll('[data-light]')]
 let before=null,drag=null
 function sync(){
  const scene=current(),e=scene.environment||light.presets.day
  toggle.classList.toggle('lit',!!scene.environment)
  $('noLight').disabled=!scene.environment
  if($('lampColor').value!==light.lampColor(e))$('lampColor').value=light.lampColor(e)
  panel.dataset.period=e.time<26?'day':e.time<75?'dusk':'night'
  for(const button of panel.querySelectorAll('[data-sky]'))
   button.setAttribute('aria-pressed',!!scene.environment&&button.dataset.sky===panel.dataset.period)
  for(const el of fields){
   const k=el.dataset.light,v=e[k]
   el.value=v
   el.setAttribute('aria-valuetext',k==='time'?labels[panel.dataset.period]:
    k==='tint'?v<36?'따뜻한 색':v>65?'차가운 색':'중간색':
    v===0?'꺼짐':v<36?'약하게':v>65?'강하게':'보통')
  }
  const [x,y]=light.pad(e,scene.view)
  knob.setAttribute('transform','translate('+(133+x*1.09)+' '+(60+y*.45)+')')
  $('dialShade').setAttribute('d','M133 60l'+(-x*.93)+' '+(-y*.4))
  $('dialShade').style.opacity=e.shadow/125
 }
 function apply(e){
  if(!ready())return
  before??=snapshot()
  if(e)current().environment=e
  else delete current().environment
  sync();preview()
 }
 function end(cancel=false){
  if(!before)return
  const start=before
  before=drag=null
  if(cancel){
   const saved=JSON.parse(start.json).environment
   if(saved)current().environment=saved
   else delete current().environment
   sync();preview()
  }else finish(start)
 }
 function show(open,focus=false){
  if(!open)end()
  panel.hidden=!open
  toggle.setAttribute('aria-expanded',open)
  if(open){sync();panel.scrollTop=0}
  if(focus)(open?panel.querySelector('[data-sky]'):toggle).focus({preventScroll:true})
 }
 toggle.onclick=ev=>{if(ready())show(panel.hidden,!ev.detail)}
 $('closeLight').onclick=()=>show(false,true)
 $('noLight').onclick=()=>{apply(null);end()}
 for(const button of panel.querySelectorAll('[data-sky]')){
  button.onclick=()=>{apply({...light.presets[button.dataset.sky]});end()}
 }
 function edit(values){
  apply({...current().environment||light.presets.day,...values})
 }
 // The time strip fades the lights with the sky. Keep a manually tuned
 // brightness while the strip moves, until a preset is selected.
 function automatic(k,time){
  const {day,dusk,night}=light.presets
  return Math.round(time<50?day[k]+(dusk[k]-day[k])*time/50:dusk[k]+(night[k]-dusk[k])*(time-50)/50)
 }
 for(const el of [...fields,$('lampColor')]){
  el.oninput=()=>{
   if(el.type==='color'){edit({color:el.value});return}
   const key=el.dataset.light,v=Number(el.value)
   const e=current().environment||light.presets.day,values={...e,[key]:v}
   if(key==='tint')delete values.color
   if(key==='time')for(const k of ['lamps','windows']){
    if(automatic(k,e.time)===e[k])values[k]=automatic(k,v)
   }
   apply(values)
  }
  el.onchange=el.onblur=()=>end()
  el.onpointercancel=()=>end(true)
 }
 function place(ev){
  const p=new DOMPoint(ev.clientX,ev.clientY).matrixTransform(pad.getScreenCTM().inverse())
  edit(light.sun((p.x-133)/1.09,(p.y-60)/.45,current().view))
 }
 pad.onpointerdown=ev=>{
  if(ev.button||drag!==null||!ready())return
  drag=ev.pointerId;pad.setPointerCapture(drag);place(ev)
 }
 pad.onpointermove=ev=>{if(drag===ev.pointerId)place(ev)}
 pad.onpointerup=ev=>{if(drag===ev.pointerId)end()}
 pad.onpointercancel=pad.onlostpointercapture=ev=>{if(drag===ev.pointerId)end(true)}
 pad.onkeydown=ev=>{
  const [x,y]=light.pad(current().environment||light.presets.day,current().view)
  const vector={ArrowLeft:[x-7,y],ArrowRight:[x+7,y],ArrowUp:[x,y-7],ArrowDown:[x,y+7],Home:[0,0]}[ev.key]
  if(vector){ev.preventDefault();edit(light.sun(...vector,current().view));end()}
 }
 for(const name of ['pointerdown','focusin'])document.addEventListener(name,ev=>{
  if(!panel.hidden&&!panel.contains(ev.target)&&!toggle.contains(ev.target))show(false)
 })
 document.addEventListener('keydown',ev=>{
  if(panel.hidden||ev.defaultPrevented||ev.isComposing)return
  if(ev.key==='Escape'){
   ev.preventDefault()
   if(before)end(true)
   else show(false,true)
  }else if((ev.ctrlKey||ev.metaKey)&&['KeyZ','KeyY'].includes(ev.code)&&panel.contains(ev.target)){
   ev.preventDefault();end()
   $(ev.code==='KeyY'||ev.shiftKey?'redo':'undo').click()
  }
 })
 return {sync}
}
return {attach}
})()
