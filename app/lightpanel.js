// Sky presets are one tap. Drag the light over a miniature park to place it.
// Preview on input, then commit a single scene history step on release.
window.AtlasLightPanel=(()=>{
'use strict'
const $=id=>document.getElementById(id),light=window.AtlasDaylight
const labels={day:'낮',dusk:'노을',night:'밤'}
const icons={
 day:'<circle cx="12" cy="12" r="5.8" fill="#ffbb23"/><path stroke="#ec9205" stroke-width="2.1" stroke-linecap="round" d="M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4"/>',
 dusk:'<path stroke="#fa824f" stroke-width="2" stroke-linecap="round" d="M12 3v2M4 7l1.5 1.5M20 7l-1.5 1.5"/><path fill="#ff9967" d="M5 15a7 7 0 0 1 14 0Z"/><path stroke="#bc5c6d" stroke-width="2" stroke-linecap="round" d="M2 15h20M5 18.5h14M9 22h6"/>',
 night:'<path fill="#646bd3" d="M12 2a10.2 10.2 0 1 0 10 13.5A9 9 0 0 1 12 2Z"/><path fill="#9c8eef" d="m18 1 1.2 4 4 1.1-4 1.3-1.2 4-1.2-4-4-1.3 4-1.1Z"/>'
}
const glyph=(key,cls)=>'<svg aria-hidden="true" class="'+cls+'" width="18" height="18" viewBox="0 0 24 24">'+icons[key]+'</svg>'
const moon='<path fill="#fff8d8" d="M-1-13a13 13 0 1 0 14 15A12.5 12.5 0 0 1-1-13Z"/><path fill="#ffdf7e" d="m7-10 1.1 3.3L12-5.5 8.1-4.4 7-1 5.9-4.4 2-5.5l3.9-1.2Z"/>'
// All preview coordinates, including the drag hit target, share this viewBox.
const cx=150,cy=89,rx=111,ry=64
const park=`
<svg id="sunPad" viewBox="0 0 300 178" tabindex="0" role="group" aria-label="빛 방향과 그림자 길이" aria-describedby="lightTip padKeys">
 <defs>
  <linearGradient id="parkSky" x2="0" y2="1">
   <stop stop-color="var(--sky-top)"/><stop offset="1" stop-color="var(--sky-edge)"/>
  </linearGradient>
  <linearGradient id="parkGrass" x2="0" y2="1">
   <stop stop-color="var(--grass-top)"/><stop offset="1" stop-color="var(--grass-edge)"/>
  </linearGradient>
  <radialGradient id="parkLamp">
   <stop stop-color="var(--shine)"/><stop offset="1" stop-color="var(--shine)" stop-opacity="0"/>
  </radialGradient>
 </defs>
 <rect width="300" height="80" fill="url(#parkSky)"/>
 <path fill="white" opacity="var(--clouds)" d="M-5 34h58q-2-9-13-7a14 14 0 0 0-26-2Q-2 22-5 34m148-11h35q-1-5-9-5a9 9 0 0 0-17 0q-8-1-9 5"/>
 <g fill="white" opacity="var(--stars)">
  <path d="m48 14 1 3 3 1-3 1-1 3-1-3-3-1 3-1Zm150 9 1 3 3 1-3 1-1 3-1-3-3-1 3-1Zm71-9 1 3 3 1-3 1-1 3-1-3-3-1 3-1Z"/>
  <path d="M17 26h2v2h-2zm63-13h2v2h-2zm-11 21h2v2h-2zm36-15h2v2h-2zm37 23h2v2h-2zm28-30h2v2h-2zm39 4h2v2h-2zm46 20h2v2h-2zm30-10h2v2h-2z"/>
 </g>
 <path fill="var(--hills)" d="M0 56Q28 30 63 48T127 52Q170 60 204 47T257 46Q282 52 300 40V76H0Z"/>
 <g fill="var(--city)">
  <path d="M0 69v-8h10V51h7V37h12v23h7v-6h6V44h10v18h11V51h7v7h12v7h13V51h12v-8h8v20h7v-9h14v12h7V49h15v12h16V52h9V40h10v25h11v-8h14v5h14V45h11v15h6V50h11v14h8V51h9V38h14v22h9v11Z"/>
  <path d="M225 48h3l-1-16h3l1-7h-4V10h-1v15h-4l1 7h3Z"/>
 </g>
 <circle cx="226.5" cy="10" r="1.4" fill="#ff9f84" opacity="var(--rooms)"/>
 <path stroke="var(--shine)" opacity="var(--rooms)" stroke-width="2" stroke-dasharray="2 3" d="M20 41h8m-8 4h8M44 51h7m-6 4h7m13 0h4m29 1h6m8-10h3m32 9h9m30-10h6m-5 4h4m45 0h6m12 7h6m20-13h9m-9 4h9"/>
 <path fill="url(#parkGrass)" d="M0 65Q66 57 150 65T300 60V178H0Z"/>
 <path fill="none" stroke="var(--path)" stroke-width="12" d="M-6 129Q44 105 77 124T144 136T221 131Q263 145 308 117M140 133l4-27"/>
 <ellipse cx="150" cy="89" rx="111" ry="64" stroke="white" stroke-width="1.7" opacity=".71" stroke-dasharray="2 6" stroke-linecap="round" fill="none"/>
 <g fill="#122544" id="dialShade">
  <path id="houseShade"/><path id="treeShade" stroke="#122544" stroke-width="6" stroke-linecap="round"/>
  <ellipse id="crownShade" rx="15" ry="7"/><path id="postShade" stroke="#122544" stroke-width="3"/>
 </g>
 <g transform="translate(-25 0)" opacity="var(--lamps)">
  <ellipse cx="73" cy="112" rx="45" ry="22" fill="url(#parkLamp)"/>
  <path fill="var(--shine)" opacity=".15" d="M72 81h5l28 33q-30 12-62 0Z"/>
 </g>
 <path fill="var(--shrub)" d="M15 96a6 6 0 0 1 7-6 9 9 0 0 1 16 1 5 5 0 0 1 7 5Zm239 12a9 9 0 0 1 11-9 10 10 0 0 1 18 4 7 7 0 0 1 9 5Z"/>
 <path fill="none" stroke="var(--bark)" stroke-width="4" stroke-linecap="round" d="M213 105V85m0 9-7-7"/>
 <path fill="var(--tree)" d="M210 92q-15 1-13-12l4-13q7-18 20-5l8 16Q236 96 210 92Z"/>
 <path fill="var(--shrub)" d="M215 58q5 26-17 28 2 8 20 6 18-1 11-15l-7-14q-2-4-7-5"/>
 <g transform="translate(-25 0)">
 <g stroke="var(--bark)" stroke-width="3" stroke-linecap="round" fill="none"><path d="M83 112V79q0-7-8-7t-8 7"/><path stroke-width="6" d="M83 112v-3"/></g>
 <path d="M60 80q0-6 7-6t7 6" fill="var(--bark)"/>
 <g opacity="var(--lamps)">
  <circle cx="67" cy="81" r="23" fill="url(#parkLamp)"/><rect x="61" y="79" width="12" height="4" rx="2" fill="var(--shine)"/>
 </g>
 </g>
 <path d="M128 77v27l28 11V87l-14-23Z" fill="var(--wall)"/>
 <path d="m156 87 19-11v27l-19 12Z" fill="var(--side)"/>
 <path d="m142 63 20-8 18 22-23 13Z" fill="var(--roof)"/>
 <path d="m124 79 18-16 15 25" stroke="var(--rim)" stroke-linecap="round" stroke-linejoin="round" fill="none" stroke-width="4"/>
 <path d="m133 106 7 3V94l-7-3Z" fill="var(--bark)"/>
 <path d="m144 91 8 3v9l-8-3Zm17 3 4-3v10l-4 3Zm7-4 4-3v10l-4 3Z" fill="var(--glass)"/>
 <g opacity="var(--rooms)">
  <ellipse cx="150" cy="99" rx="16" ry="17" fill="url(#parkLamp)" opacity=".6"/>
  <path d="m144 91 8 3v9l-8-3Zm17 3 4-3v10l-4 3Zm7-4 4-3v10l-4 3Z" fill="var(--shine)"/>
 </g>
 <path stroke="var(--shrub)" stroke-linecap="round" stroke-width="2" d="M24 146l-2-3m7 3 2-4m66-45-2-3m7 3 2-4m-1 67-2-4m6 4 1-3m155-14-2-3m6 3 2-4"/>
 <g id="sunKnob">
  <circle r="23" fill="white" opacity=".24"/>
  <circle r="18" fill="var(--knob)" stroke="white" stroke-width="2.5"/>
  <g id="padSun">
   <circle r="8" fill="#fff396"/>
   <path stroke="white" stroke-width="2.1" stroke-linecap="round" d="M0-13v2M0 11v2M11 0h2m-26 0h2m2-9 1.4 1.4M9 9 7.6 7.6M9-9 7.6-7.6M-9 9l1.4-1.4"/>
  </g>
  <g id="padMoon">${moon}</g>
 </g>
</svg>`
// Interpolate the small scene independently of the global palette so that
// scrubbing the time and dimming individual lights are visible even on a blank map.
const palette={
 'sky-top':['70bbff','9182d5','12183d'],'sky-edge':['e0f6ff','ffbd73','6672bd'],
 hills:['add3da','de8b85','414e8a'],city:['8fbed0','a77587','303b72'],
 'grass-top':['c8eeac','ffcc93','426489'],'grass-edge':['80ca93','eca184','233762'],
 path:['f9edca','ffdaa9','677f9f'],tree:['54b875','b48856','315d77'],shrub:['318463','94624e','1c3a55'],
 bark:['545469','694960','1c2144'],wall:['fff9f2','ffeac7','8da6dc'],side:['b9d6e2','cb92a4','4c5c94'],
 roof:['ff805d','ee6b62','80547e'],rim:['b44841','a64259','503563'],glass:['7caebb','887595','253757'],
 knob:['ffa928','ff7c38','435db2']
}
function tint(colors,t){
 const start=t<50?0:1,f=t/50-start
 return 'rgb('+[0,2,4].map(i=>{
  const n=k=>parseInt(colors[k].slice(i,i+2),16)
  return Math.round(n(start)*(1-f)+n(start+1)*f)
 }).join(',')+')'
}
// The projected silhouette is the convex hull of the footprint, eaves
// and ridge. A fixed ordering would fold into itself for some sun angles.
function houseShade(dx,dy){
 const base=[[128,104],[156,115],[175,103],[147,92]]
 const points=base.concat(base.map(([x,y])=>[x+dx*.62,y+dy*.62]),[[142+dx,109+dy],[161+dx,98+dy]])
 points.sort((a,b)=>a[0]-b[0]||a[1]-b[1])
 function edge(order){
  const line=[]
  for(const p of order){
   while(line.length>1){
    const a=line.at(-2),b=line.at(-1)
    if((b[0]-a[0])*(p[1]-a[1])>(b[1]-a[1])*(p[0]-a[0]))break
    line.pop()
   }
   line.push(p)
  }
  return line.slice(0,-1)
 }
 return 'M'+edge(points).concat(edge(points.reverse())).join('L')+'Z'
}
function range(key,label){
 return '<label class="lightRow"><span>'+label+'</span><input aria-label="'+label+'" id="light-'+key+'" data-light="'+key+'" type="range" min="0" max="100"></label>'
}
function attach({current,ready,snapshot,preview,finish}){
 const toggle=$('environment'),panel=$('lightPanel')
 panel.innerHTML='<div class="lightTitle"><h2>하늘과 빛</h2><button id="noLight">기본 도면</button><button class="sq" id="closeLight" aria-label="환경 닫기">'+
  AtlasInterface.icon('close')+'</button></div><div class="lightTiles">'+
  Object.keys(labels).map(k=>'<button data-sky="'+k+'">'+glyph(k,'skyPicture')+labels[k]+'</button>').join('')+
  '</div>'+park+'<p id="lightTip"></p>'+
  '<span class="srOnly" id="padKeys">화살표 키로 빛을 움직이고 Home 키로 가운데에 놓을 수 있어요.</span>'+
  '<details id="lightingDetails"><summary>'+AtlasInterface.icon('settings')+'빛 조절</summary>'+
  range('time','시간대')+range('shadow','그림자 농도')+
  '<div class="lightDivider"></div>'+range('lamps','가로등과 불빛')+range('windows','실내등')+
  '<div class="lightTint">'+range('tint','조명 색')+'<input type="color" id="lampColor" aria-label="조명 색 직접 선택" title="직접 색 선택 · 색띠를 움직이면 기본 색으로 돌아갑니다"></div>'+
  '<p>내 그림에 조명을 넣으려면 ‘만들기’에서 ‘불빛’을 누른 뒤 위치를 찍으세요.</p></details>'
 const pad=$('sunPad'),knob=$('sunKnob'),fields=[...panel.querySelectorAll('[data-light]')]
 let before=null,drag=null
 function sync(){
  const scene=current(),e=scene.environment||light.presets.day
  const period=e.time<26?'day':e.time<75?'dusk':'night'
  const symbol=scene.environment?period:'day'
  if(toggle.dataset.skyIcon!==symbol){
   toggle.dataset.skyIcon=symbol
   toggle.querySelector('.icon').outerHTML=glyph(symbol,'icon')
  }
  if(panel.hidden)return
  $('noLight').disabled=!scene.environment
  const color=light.lampColor(e)
  if($('lampColor').value!==color)$('lampColor').value=color
  for(const button of panel.querySelectorAll('[data-sky]'))
   button.setAttribute('aria-pressed',!!scene.environment&&button.dataset.sky===period)
  for(const el of fields){
   const k=el.dataset.light,v=e[k]
   el.value=v
   el.setAttribute('aria-valuetext',k==='time'?labels[period]:
    k==='tint'?v<36?'따뜻한 색':v>65?'차가운 색':'중간색':
    v===0?'꺼짐':v<36?'약하게':v>65?'강하게':'보통')
  }
  if(pad.dataset.time!==String(e.time)){
   pad.dataset.time=e.time
   for(const [k,colors] of Object.entries(palette))pad.style.setProperty('--'+k,tint(colors,e.time))
   pad.style.setProperty('--clouds',.8-e.time*.008)
   pad.style.setProperty('--stars',Math.max(0,e.time-50)/50)
   const night=period==='night'
   $('padSun').style.display=night?'none':''
   $('padMoon').style.display=night?'':'none'
   $('lightTip').textContent=(night?'달을':'해를')+' 멀리 끌수록 그림자가 길어져요.'
  }
  pad.style.setProperty('--shine',color)
  pad.style.setProperty('--rooms',e.windows/100)
  pad.style.setProperty('--lamps',e.lamps/100)
  const [x,y]=light.pad(e,scene.view)
  knob.setAttribute('transform','translate('+(cx+x*rx/100)+' '+(cy+y*ry/100)+')')
  // Project the roof and tree crown onto the lawn opposite the light.
  const u=-x*.63,v=-y*.365
  $('houseShade').setAttribute('d',houseShade(u,v))
  $('treeShade').setAttribute('d','M213 105l'+u*.75+' '+v*.75)
  $('postShade').setAttribute('d','M58 112l'+u*.68+' '+v*.68)
  $('crownShade').setAttribute('transform','translate('+(213+u*.75)+' '+(105+v*.75)+')')
  $('dialShade').style.opacity=e.shadow*.008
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
  if(open){$('lightingDetails').open=false;sync();panel.scrollTop=0}
  if(focus)(open?panel.querySelector('[data-sky]'):toggle).focus({preventScroll:true})
 }
 $('lightingDetails').ontoggle=()=>{
  // On a small sheet the controls otherwise open below the visible fold.
  if($('lightingDetails').open)panel.scrollTop=Math.min(
   panel.scrollHeight-panel.clientHeight,
   $('lightingDetails').offsetTop-panel.querySelector('.lightTitle').offsetHeight-12)
  else panel.scrollTop=0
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
  edit(light.sun((p.x-cx)*100/rx,(p.y-cy)*100/ry,current().view))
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
