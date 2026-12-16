// Sky presets are one tap. Drag the light over the dial to place it.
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
// Project a hemisphere onto the tilted ground ring. The stored vector is
// still a shadow length in street coordinates, so older scenes keep their light.
const cx=150,cy=122,rx=105,ry=31,rz=Math.sqrt(rx**2-ry**2),quarter=Math.PI/2
function project(angle,radius){
 const tilt=radius*quarter
 return [cx+rx*Math.cos(angle)*Math.sin(tilt),
  cy+ry*Math.sin(angle)*Math.sin(tilt)-rz*Math.cos(tilt)]
}
const arc=(angle,start=0)=>'M'+Array.from({length:33},(_,i)=>
 project(angle,start+(1-start)*i/32).map(v=>v.toFixed(2))).join('L')
// An unobstructed tap on the sky hits the visible face of the dome.
function skyPoint(p){
 const x=(p.x-cx)/rx,y=(p.y-cy)/rx
 const d=Math.hypot(x,y),z=Math.sqrt(Math.max(0,1-d*d))
 const up=Math.max(0,(ry*z-rz*y)/rx)
 return [Math.atan2(ry*y+rz*z,rx*x),Math.acos(Math.min(1,up/Math.max(1,d)))/quarter]
}
const dial=`
<svg id="sunPad" viewBox="0 0 300 178" tabindex="0" role="group" aria-label="빛의 방향과 높이" aria-describedby="lightTip padKeys">
 <defs>
  <linearGradient id="dialSky" x2="0" y2="1">
   <stop stop-color="var(--sky-top)"/><stop offset="1" stop-color="var(--sky-edge)"/>
  </linearGradient>
  <clipPath id="dialClip"><ellipse cx="150" cy="122" rx="105" ry="31"/></clipPath>
 </defs>
 <rect width="300" height="178" fill="url(#dialSky)"/>
 <g stroke="var(--axis)" stroke-width="1" fill="none">
  <ellipse cx="150" cy="122" rx="105" ry="31" fill="var(--ground)"/>
  <path d="M45 122a105 105 0 0 1 210 0"/>
  <path d="M45 122h210M150 17v136${arc(quarter/2,-1)} ${arc(-quarter/2,-1)}" opacity=".65" stroke-dasharray="3 4"/>
  <path d="M45 118v8m210-8v8M150 149v7m0-69v7"/>
 </g>
 <path id="sunArc" fill="none" stroke="var(--guide)" stroke-width="1.6" stroke-linecap="round"/>
 <g clip-path="url(#dialClip)">
  <path id="sunBearing" fill="none" stroke="var(--guide)" stroke-width="1.5" stroke-dasharray="3 3"/>
  <g transform="translate(42 46) scale(.72)">
   <g fill="#193551" id="dialShade">
    <path id="houseShade"/><path id="treeShade" stroke="#193551" stroke-width="4"/>
    <ellipse id="crownShade" rx="12" ry="5"/>
    <path id="postShade" stroke="#193551" stroke-width="3"/>
   </g>
  </g>
 </g>
 <g transform="translate(42 46) scale(.72)" stroke="var(--edge-ink)" stroke-linejoin="round" stroke-width="1.4">
  <path d="M128 104V65l28 11v39Z" fill="var(--wall)"/>
  <path d="M156 115V76l19-12v39Z" fill="var(--side)"/>
  <path d="M128 65l19-12 28 11-19 12Z" fill="var(--roof)"/>
  <path d="M128 78l28 11 19-12m-47 14 28 11 19-12" fill="none"/>
  <path d="M134 72l16 6m-16 7 16 6m-16 7 16 6" stroke="var(--shine)" stroke-width="5" opacity="var(--rooms)"/>
  <path d="M213 105V87" stroke-width="3"/>
  <ellipse cx="213" cy="80" rx="12" ry="15" fill="var(--side)"/>
  <path d="M58 112V78h12" stroke-width="3" fill="none"/>
  <path d="M62 80h10" stroke="var(--shine)" stroke-width="6" opacity="var(--lamps)"/>
 </g>
 <ellipse id="sunRing" cx="150" cy="122" rx="105" ry="31" fill="none" stroke="transparent" stroke-width="20"/>
 <path id="sunDrop" stroke="var(--guide)" stroke-dasharray="2 4" stroke-width="1.5" stroke-linecap="round"/>
 <circle id="sunFoot" r="4" fill="var(--guide)" stroke="white" stroke-width="1.5"/>
 <g id="sunKnob">
  <circle r="24" fill="transparent"/>
  <circle r="15" fill="var(--knob)" stroke="white" stroke-width="2"/>
  <g id="padSun">
   <circle r="5.6" fill="white"/>
   <path stroke="white" stroke-width="1.7" stroke-linecap="round" d="M0-11v2M0 9v2M9 0h2m-22 0h2m1-8 1.5 1.5M8 8 6.5 6.5M8-8 6.5-6.5M-8 8l1.5-1.5"/>
  </g>
  <g id="padMoon" transform="scale(.72)">${moon}</g>
 </g>
</svg>`
// The preview uses the editor's restrained diagram palette.
const palette={
 'sky-top':['edf3fc','f8e6db','28354d'],'sky-edge':['f9fbfe','fff8ef','42587a'],
 'axis':['b0bfd4','cbb5ad','8198b8'],guide:['2168bb','b45426','a5d6ff'],
 'edge-ink':['455f81','79564e','a3bfe7'],ground:['e7eef7','ebdfda','314764'],
 wall:['fbfdff','fffbf3','3e5577'],side:['bacde5','dcb5a7','223854'],roof:['d9e7f8','f5cfad','5c779f'],
 knob:['e99510','dd6c31','3951a3']
}
function tint(colors,t){
 const start=t<50?0:1,f=t/50-start
 return 'rgb('+[0,2,4].map(i=>{
  const n=k=>parseInt(colors[k].slice(i,i+2),16)
  return Math.round(n(start)*(1-f)+n(start+1)*f)
 }).join(',')+')'
}
// The projected silhouette is the convex hull of the footprint and
// roof. A fixed ordering would fold into itself for some sun angles.
function houseShade(dx,dy){
 const base=[[128,104],[156,115],[175,103],[147,92]]
 const points=base.concat(base.map(([x,y])=>[x+dx*.78,y+dy*.78]))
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
function range(key,label,percent=false){
 const readout=percent?'<output for="light-'+key+'"></output>':''
 return '<label class="lightRow"><span>'+label+'</span><input aria-label="'+label+'" id="light-'+key+'" data-light="'+key+'" type="range" min="0" max="100">'+readout+'</label>'
}
function attach({current,ready,snapshot,preview,finish}){
 const toggle=$('environment'),panel=$('lightPanel'),quick=$('quickSky')
 quick.innerHTML='<button data-quick-sky="off" title="조명 효과 끄기">'+AtlasInterface.icon('layers')+'도면</button>'+
  Object.keys(labels).map(k=>'<button data-quick-sky="'+k+'" title="'+labels[k]+' 환경 적용">'+glyph(k,'icon')+labels[k]+'</button>').join('')
 panel.innerHTML='<div class="lightTitle"><h2>빛과 그림자</h2><button id="noLight">효과 끄기</button><button class="sq" id="closeLight" aria-label="환경 닫기">'+
  AtlasInterface.icon('close')+'</button></div><div class="lightTiles">'+
  Object.keys(labels).map(k=>'<button data-sky="'+k+'">'+glyph(k,'skyPicture')+labels[k]+'</button>').join('')+
  '</div>'+dial+'<p id="lightTip"></p>'+
  '<span class="srOnly" id="padKeys">좌우 키로 방향을 돌리고 위아래 키로 높이를 바꾸세요. Home은 가장 높게, End는 가장 낮게 설정합니다.</span>'+
  range('height','빛 높이',true)+range('shadow','그림자 농도',true)+
  '<details id="lightingDetails"><summary>'+AtlasInterface.icon('settings')+'시간과 조명</summary>'+
  range('time','시간대')+
  '<div class="lightDivider"></div>'+range('lamps','가로등과 불빛')+range('windows','실내등')+
  '<div class="lightTint">'+range('tint','조명 색')+'<input type="color" id="lampColor" aria-label="조명 색 직접 선택" title="직접 색 선택 · 색띠를 움직이면 기본 색으로 돌아갑니다"></div>'+
  '<p>내 그림에 조명을 넣으려면 ‘만들기’에서 ‘불빛’을 누른 뒤 위치를 찍으세요.</p></details>'
 const pad=$('sunPad'),knob=$('sunKnob'),fields=[...panel.querySelectorAll('[data-light]')]
 let before=null,drag=null,azimuth=0,radius=0
 function sync(){
  const scene=current(),e=scene.environment||light.presets.day
  const period=e.time<26?'day':e.time<75?'dusk':'night'
  const symbol=scene.environment?period:'off'
  if(toggle.dataset.skyIcon!==symbol){
   toggle.dataset.skyIcon=symbol
   toggle.querySelector('.icon').outerHTML=symbol==='off'?AtlasInterface.icon('sun'):glyph(symbol,'icon')
   for(const button of quick.children)button.setAttribute('aria-pressed',button.dataset.quickSky===symbol)
  }
  if(panel.hidden)return
  $('noLight').disabled=!scene.environment
  $('noLight').textContent=scene.environment?'효과 끄기':'효과 꺼짐'
  const [x,y]=light.pad(e,scene.view)
  radius=Math.min(1,Math.hypot(x,y)/100)
  if(radius)azimuth=Math.atan2(y,x)
  const color=light.lampColor(e)
  if($('lampColor').value!==color)$('lampColor').value=color
  for(const button of panel.querySelectorAll('[data-sky]'))
   button.setAttribute('aria-pressed',!!scene.environment&&button.dataset.sky===period)
  for(const el of fields){
   const k=el.dataset.light,v=k==='height'?Math.round(100-radius*100):e[k]
   el.value=v
   if(el.nextElementSibling){
    el.nextElementSibling.value=v+'%'
    el.setAttribute('aria-valuetext',v+'%')
    continue
   }
   el.setAttribute('aria-valuetext',k==='time'?labels[period]:
    k==='tint'?v<36?'따뜻한 색':v>65?'차가운 색':'중간색':
    v===0?'꺼짐':v<36?'약하게':v>65?'강하게':'보통')
  }
  if(pad.dataset.time!==String(e.time)){
   pad.dataset.time=e.time
   for(const [k,colors] of Object.entries(palette))pad.style.setProperty('--'+k,tint(colors,e.time))
   const night=period==='night'
   $('padSun').style.display=night?'none':''
   $('padMoon').style.display=night?'':'none'
   $('lightTip').textContent=(night?'달을':'해를')+' 끌어 방향을 바꿔 보세요.'
  }
  pad.style.setProperty('--shine',color)
  pad.style.setProperty('--rooms',e.windows/100)
  pad.style.setProperty('--lamps',e.lamps/100)
  const point=project(azimuth,radius),foot=project(azimuth,1)
  knob.setAttribute('transform','translate('+point.join(' ')+')')
  $('sunArc').setAttribute('d',arc(azimuth))
  $('sunDrop').setAttribute('d','M'+point+'L'+foot)
  $('sunBearing').setAttribute('d','M'+cx+','+cy+'L'+foot)
  $('sunFoot').setAttribute('cx',foot[0])
  $('sunFoot').setAttribute('cy',foot[1])
  const bearing=Math.round(azimuth*180/Math.PI+360)%360
  pad.setAttribute('aria-label','빛의 방향 '+bearing+'도, 높이 '+Math.round(100-radius*100)+'%')
  // Project the roof and tree crown onto the ground opposite the light.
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
  drag=null
  if(!before)return
  const start=before
  before=null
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
 function choose(key){
  apply(key==='off'?null:{...light.presets[key]})
  end()
 }
 $('noLight').onclick=()=>choose('off')
 for(const button of quick.children)button.onclick=()=>choose(button.dataset.quickSky)
 for(const button of panel.querySelectorAll('[data-sky]'))button.onclick=()=>choose(button.dataset.sky)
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
   if(key==='height'){orient(azimuth,1-v/100);return}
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
 function orient(angle,length){
  azimuth=angle
  const r=Math.max(0,Math.min(1,length))*100
  edit(light.sun(r*Math.cos(angle),r*Math.sin(angle),current().view))
 }
 function cursor(ev){
  return new DOMPoint(ev.clientX,ev.clientY).matrixTransform(pad.getScreenCTM().inverse())
 }
 function place(p){
  // The ground ring steers without changing altitude, even on the far side.
  if(drag.mode==='ring'){
   orient(Math.atan2((p.y-cy)/ry,(p.x-cx)/rx),drag.radius)
  }else if(drag.mode==='knob'){
   // Keep the initial horizontal motion under the finger on either side.
   const direction=Math.sin(drag.angle)>0?-1:1
   orient(drag.angle+direction*(p.x-drag.x)*Math.PI/135,drag.radius+(p.y-drag.y)/rz)
  }else orient(...skyPoint(p))
 }
 pad.onpointerdown=ev=>{
  if(ev.button||drag!==null||!ready())return
  const p=cursor(ev),mode=knob.contains(ev.target)?'knob':
   ev.target.closest('#sunRing,#sunFoot')?'ring':'sky'
  drag={id:ev.pointerId,mode,x:p.x,y:p.y,angle:azimuth,radius}
  pad.setPointerCapture(drag.id)
  if(mode!=='knob')place(p)
 }
 pad.onpointermove=ev=>{if(drag?.id===ev.pointerId)place(cursor(ev))}
 pad.onpointerup=ev=>{if(drag?.id===ev.pointerId)end()}
 pad.onpointercancel=pad.onlostpointercapture=ev=>{if(drag?.id===ev.pointerId)end(true)}
 pad.onkeydown=ev=>{
  const step=ev.shiftKey?Math.PI/4:Math.PI/12
  const next={ArrowLeft:[azimuth-step,radius],ArrowRight:[azimuth+step,radius],
   ArrowUp:[azimuth,radius-.1],ArrowDown:[azimuth,radius+.1],Home:[azimuth,0],End:[azimuth,1]}[ev.key]
  if(next&&!drag){ev.preventDefault();orient(...next);end()}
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
