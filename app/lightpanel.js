// The light: a small sky in the corner of the drawing. Take the sun or the moon
// and put it anywhere, or move the strip below it through the day. Everything
// previews at once and one gesture is one step of the history.
window.AtlasLightPanel=(()=>{
'use strict'
const $=id=>document.getElementById(id),light=window.AtlasDaylight
const words={morning:['아침',480],day:['낮',840],dusk:['노을',1080],night:['밤',1320]}
const foldKey='atlas.light',right=Math.PI/2
// The picture is a view into the drawing with the horizon behind it. The middle
// of the horizon is straight behind, the outer parts reach round to the viewer.
// The higher the light, the shorter the shadows.
const W=174,H=88,cx=W/2,reach=71,high=17,low=62,side=.7,grab=23
function spot(angle,length){
 const a=Math.abs(angle)/right,u=a<=1?a*side:side+(1-side)*Math.sqrt(a-1)
 return [cx+Math.sign(angle)*u*reach,high+(low-high)*length/100]
}
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
function aim(x,y){
 const u=clamp((x-cx)/reach,-1,1),a=Math.abs(u)
 return [Math.sign(u)*right*(a<=side?a/side:1+((a-side)/(1-side))**2),clamp((y-high)/(low-high),0,1)*100]
}
const colors={
 top:['8fc6f4','5f66a0','0f1a38'],low:['e2f1fd','ffb489','31487c'],glow:['ffffff','ffd9a0','8fa9e8'],
 sun:['ffb21f','ff7d36','ff7d36'],town:['a3bbd3','6a4f69','0a1226'],land:['d5e0e8','8b6672','111b33']
}
function tint(list,t){
 const i=t<50?0:1,f=t/50-i
 return 'rgb('+[0,2,4].map(k=>{
  const n=j=>parseInt(list[j].slice(k,k+2),16)
  return Math.round(n(i)*(1-f)+n(i+1)*f)
 }).join(',')+')'
}
const bodies=`
 <g class="sunBody"><circle r="10.5"/><path d="M0-17v3.4M0 13.6V17M17 0h-3.4M-13.6 0H-17M12-12l-2.4 2.4M-9.6 9.6-12 12M12 12l-2.4-2.4M-9.6-9.6-12-12"/></g>
 <g class="moonBody"><circle r="12"/><path d="M2.6-9.6A10 10 0 1 0 9.6 2.6 8.4 8.4 0 0 1 2.6-9.6Z"/></g>`
const sky=`
<svg id="sunPad" viewBox="0 0 ${W} ${H}" tabindex="0" role="slider" aria-valuemin="0" aria-valuemax="100" aria-describedby="padKeys">
 <defs>
  <linearGradient id="skyFill" x2="0" y2="1"><stop class="skyTop"/><stop class="skyLow" offset=".86"/></linearGradient>
  <radialGradient id="skyGlow"><stop class="skyHalo" stop-opacity=".85"/><stop class="skyHalo" offset="1" stop-opacity="0"/></radialGradient>
 </defs>
 <rect width="${W}" height="${H}" fill="url(#skyFill)"/>
 <path id="stars" d="M28 34h.1M52 50h.1M71 24h.1M88 41h.1M106 19h.1M121 47h.1M137 30h.1M160 48h.1M18 56h.1M99 58h.1M144 57h.1"/>
 <path id="skyPath"/>
 <g id="skyLight"><circle class="halo" r="34" fill="url(#skyGlow)"/>${bodies}</g>
 <g id="town">
  <path d="M0 84V73h9V66h13v7h5V64h15v9h7v-5h12v5h54v-4h9v-4h12v8h6V66h15v7h5V68h12v16Z"/>
  <path class="rooms" d="M12 68h2.6v2.6H12zm5 0h2.6v2.6H17zM31 66.4h2.6V69H31zm5 0h2.6V69H36zM127 67.4h2.6V70H127zm5 0h2.6V70H132zM146 68.2h2.6v2.6H146zm5 0h2.6v2.6H151zM166 69.4h2.6V72H166z"/>
 </g>
 <rect class="land" y="73" width="${W}" height="15"/>
 <g id="sunKnob"><circle r="${grab}" fill="transparent"/></g>
</svg>`
const row=(key,label,extra='')=>'<label class="lightRow"><span>'+label+'</span><input id="light-'+key+'" data-light="'+key+
 '" aria-label="'+label+'" type="range" min="0" max="100">'+extra+'</label>'
// Six in the evening is easier to picture than a number on a scale.
function hour(minute){
 const h=Math.floor(minute/60),m=minute%60
 const name=h===24?'밤 12시':h===12?'낮 12시':h<12?'오전 '+h+'시':'오후 '+(h-12)+'시'
 return name+(m?' '+m+'분':'')
}
const period=minute=>minute<630?'morning':minute<990?'day':minute<light.moonrise?'dusk':'night'
function attach({current,ready,snapshot,preview,finish}){
 const {kept,keep,icon}=window.AtlasInterface
 const panel=$('lightPanel'),opener=$('environment')
 opener.innerHTML='<svg aria-hidden="true" viewBox="-18 -18 36 36" width="34" height="34">'+bodies+'</svg>'
 // The hour stands on the ground and the buttons beside the sky: the sun and the
 // moon get everywhere else, and a press there always means them.
 panel.innerHTML='<div class="skyLine"><div class="skyBox">'+sky+'<output id="lightHour" for="light-clock"></output></div>'+
  '<div class="skySide"><button id="closeLight" title="접기" aria-label="빛 조절 접기">'+icon('down')+'</button><button id="noLight"></button></div></div>'+
  '<span class="srOnly" id="padKeys">좌우 키로 빛이 오는 쪽을, 위아래 키로 높이를 바꾸세요.</span>'+
  '<div class="lightBody"><div id="lightHours"><i></i>'+
  Object.entries(words).map(([k,[name,minute]])=>'<button data-sky="'+k+'" tabindex="-1" style="--at:'+
   (minute-light.first)/(light.last-light.first)+'">'+name+'</button>').join('')+
  '<input id="light-clock" type="range" min="'+light.first+'" max="'+light.last+'" step="10" aria-label="시간"></div>'+
  '<div class="lightLine">'+row('brightness','밝기')+
  '<button id="lightMore" aria-expanded="false" aria-controls="lightingDetails">자세히</button></div>'+
  '<div id="lightingDetails" hidden>'+row('shadow','그림자')+row('lamps','가로등')+row('windows','창문 불빛')+
  row('tint','빛 색','<input type="color" id="lampColor" aria-label="빛 색 직접 고르기" title="색을 직접 골라요. 색띠를 움직이면 기본 색으로 돌아가요.">')+'</div></div>'
 const pad=$('sunPad'),knob=$('sunKnob'),body=$('skyLight'),strip=$('lightHours'),clock=$('light-clock')
 const fields=[...panel.querySelectorAll('[data-light]')]
 // Where the card would cover much of the drawing it starts as the round button.
 const compact=matchMedia('(max-width:720px),(max-height:490px),(max-width:860px) and (max-height:700px)')
 let before=null,start=null,drag=null,held=null,last=null,place=[0,0],course=''
 let open=!compact.matches&&kept(foldKey)!=='folded',crowded=false,insisted=false
 // Without light the card keeps the last one for the next touch. It belongs to
 // the work it was chosen for, see recall().
 const env=()=>current().environment||last||light.presets.day
 // The stored direction is made of whole numbers. What the hand or the strip
 // has just set is known more exactly, also straight above.
 function where(e,view){
  if(held&&held.sunX===e.sunX&&held.sunY===e.sunY){
   const turned=held.angle+(view-held.view)*Math.PI/180
   return [Math.atan2(Math.sin(turned),Math.cos(turned)),held.length]
  }
  const [x,y]=light.pad(e,view)
  return [Math.atan2(x,-y),Math.min(100,Math.hypot(x,y))]
 }
 const moves=(node,[x,y])=>node.setAttribute('transform','translate('+x.toFixed(1)+' '+y.toFixed(1)+')')
 // The view may turn several times a second. Then only the light and its way move.
 function turn(){
  if(panel.hidden)return
  const e=env(),{view}=current()
  drawCourse(light.clock(e)>=light.moonrise,view)
  place=where(e,view)
  const p=spot(...place)
  moves(knob,p);moves(body,p)
 }
 // The way of the sun over the day or of the moon over the night.
 function drawCourse(night,view){
  const key=night+' '+Math.round(view)
  if(course===key)return
  course=key
  const [from,to]=night?[light.moonrise,light.last]:[light.first,light.moonrise-1]
  $('skyPath').setAttribute('d','M'+Array.from({length:33},(_,i)=>spot(...light.path(from+(to-from)*i/32,view)).map(v=>v.toFixed(1))).join('L'))
 }
 function sync(){
  const scene=current(),on=!!scene.environment,e=env(),minute=light.clock(e),night=minute>=light.moonrise
  const shown=!panel.hidden
  for(const node of [panel,opener]){
   node.classList.toggle('off',!on)
   node.classList.toggle('night',night)
   for(const [k,list] of Object.entries(colors))node.style.setProperty('--sky-'+k,tint(list,e.time))
  }
  opener.setAttribute('aria-label','빛 조절 펼치기 · '+(on?hour(minute):'빛 꺼짐'))
  if(!shown)return
  const color=light.lampColor(e),now=period(minute)
  panel.classList.toggle('dark',e.time>=45)
  panel.style.setProperty('--sky-stars',clamp((e.time-60)/40,0,1))
  panel.style.setProperty('--sky-rooms',on?e.windows/100:0)
  panel.style.setProperty('--sky-lamp',color)
  strip.style.setProperty('--at',(minute-light.first)/(light.last-light.first))
  $('lightHour').textContent=on?hour(minute):'빛 꺼짐'
  $('noLight').textContent=on?'빛 끄기':'빛 켜기'
  if(clock.value!==String(minute))clock.value=minute
  clock.setAttribute('aria-valuetext',hour(minute)+' · '+words[now][0])
  for(const button of strip.querySelectorAll('[data-sky]'))button.setAttribute('aria-pressed',on&&button.dataset.sky===now)
  for(const el of fields){
   const k=el.dataset.light,v=e[k]??50
   if(el.value!==String(v))el.value=v
   el.setAttribute('aria-valuetext',k==='brightness'?v===50?'보통':v>50?'밝게 '+(v-50)*2+'%':'어둡게 '+(50-v)*2+'%':
    k==='tint'?v<36?'따뜻한 색':v>65?'차가운 색':'중간색':v?v+'%':k==='shadow'?'없음':'꺼짐')
  }
  if($('lampColor').value!==color)$('lampColor').value=color
  turn()
  const [angle,length]=place,a=Math.round(angle*180/Math.PI),far=Math.abs(a)
  pad.setAttribute('aria-label',night?'달의 위치':'해의 위치')
  pad.setAttribute('aria-valuenow',Math.round(100-length))
  pad.setAttribute('aria-valuetext',(far<5?'그림 뒤쪽':far>175?'그림 앞쪽':(a<0?'왼쪽':'오른쪽')+(far<65?' 뒤':far>115?' 앞':'')+' '+far+'°')+
   ' · 높이 '+Math.round(100-length)+'%')
 }
 function apply(e){
  if(!ready())return
  if(!before){before=snapshot();start=env()}
  if(e)current().environment=e
  else delete current().environment
  sync();preview()
 }
 function end(cancel=false){
  drag=null
  panel.classList.remove('held','moving')
  if(!before)return
  const old=before
  before=start=null
  if(cancel){
   const saved=JSON.parse(old.json).environment
   if(saved)current().environment=saved
   else delete current().environment
   sync()
  }
  finish(old,cancel)
 }
 const edit=values=>apply({...env(),...values})
 function orient(angle,length){
  const {view}=current(),r=clamp(length,0,100),sun=light.sun(r*Math.sin(angle),-r*Math.cos(angle),view)
  held={angle,length:r,view,...sun}
  edit(sun)
 }
 // What was set by hand stays as it was when the strip was taken.
 function travel(minute){
  const {view}=current(),next=light.travel(start||env(),minute,view),[angle,length]=light.path(minute,view)
  held={angle,length,view,sunX:next.sunX,sunY:next.sunY}
  apply(next)
 }
 // A word is the ready-made light of that hour. The brightness is no part of it.
 function choose(key){
  const minute=words[key][1],{brightness}=env()
  travel(minute)
  apply({...light.at(minute,current().view),...brightness!=null&&{brightness}})
 }
 function power(on){
  if(on)apply(last||{...light.presets.day})
  else{last=current().environment;apply(null)}
  end()
 }
 // The card stands open at the corner until it is folded. An open property
 // panel that needs the height folds it for as long as it stays open.
 function layout(focus){
  const show=open&&(!crowded||insisted)
  if(panel.hidden===show){
   if(!show)end()
   panel.hidden=!show
   opener.hidden=show
   opener.setAttribute('aria-expanded',show)
   sync()
  }
  if(focus)(show?pad:opener).focus({preventScroll:true})
 }
 function fold(on,ev){
  open=!on
  insisted=open&&crowded
  if(!compact.matches)keep(foldKey,on?'folded':'open')
  layout(!ev.detail)
 }
 opener.onclick=ev=>fold(false,ev)
 $('closeLight').onclick=ev=>fold(true,ev)
 compact.addEventListener('change',()=>{
  open=!compact.matches&&kept(foldKey)!=='folded'
  layout()
 })
 $('noLight').onclick=()=>power(!current().environment)
 $('lightMore').onclick=()=>{
  const list=$('lightingDetails')
  list.hidden=!list.hidden
  $('lightMore').setAttribute('aria-expanded',!list.hidden)
 }
 for(const el of [...fields,$('lampColor')]){
  el.oninput=()=>{
   if(el.type==='color'){edit({color:el.value});return}
   const key=el.dataset.light,v=Number(el.value),values={...env(),[key]:v}
   // The middle is the drawing as it is. A slider that comes close means it.
   if(key==='brightness'&&Math.abs(v-50)<4)delete values.brightness
   if(key==='tint')delete values.color
   apply(values)
  }
  el.onchange=el.onblur=()=>end()
  el.onpointercancel=()=>end(true)
 }
 clock.oninput=()=>travel(Number(clock.value))
 clock.onchange=clock.onblur=()=>end()
 // One pointer at a time, held by the part it was pressed on. It keeps the
 // distance to the thing it took hold of, so that nothing jumps.
 function hold(node,begin,move,tap){
  node.addEventListener('pointerdown',ev=>{
   if(ev.button||!ev.isPrimary||drag||!ready())return
   // The focus stays where it was: the arrow keys go on moving the selection.
   ev.preventDefault()
   drag={id:ev.pointerId,node,x:ev.clientX,y:ev.clientY,moved:false}
   node.setPointerCapture(ev.pointerId)
   panel.classList.add('held')
   begin(ev)
  })
  node.addEventListener('pointermove',ev=>{
   if(drag?.id!==ev.pointerId||drag.node!==node)return
   if(!drag.moved&&Math.hypot(ev.clientX-drag.x,ev.clientY-drag.y)<2)return
   drag.moved=true
   move(ev)
  })
  node.addEventListener('pointerup',ev=>{
   if(drag?.id!==ev.pointerId||drag.node!==node)return
   if(!drag.moved)tap?.()
   end()
  })
  for(const name of ['pointercancel','lostpointercapture'])node.addEventListener(name,ev=>{
   if(drag?.id===ev.pointerId&&drag.node===node)end(true)
  })
 }
 const cursor=ev=>new DOMPoint(ev.clientX,ev.clientY).matrixTransform(pad.getScreenCTM().inverse())
 hold(pad,ev=>{
  const p=cursor(ev),[x,y]=spot(...place),near=Math.hypot(p.x-x,p.y-y)<=grab
  Object.assign(drag,near?{dx:x-p.x,dy:y-p.y}:{dx:0,dy:0})
  // Beside it the light comes to the hand. Without light the press turns it on.
  if(!near||!current().environment)orient(...aim(p.x+drag.dx,p.y+drag.dy))
 },ev=>{
  const p=cursor(ev)
  orient(...aim(p.x+drag.dx,p.y+drag.dy))
 })
 // Minutes and places on the strip, whose ring stays inside its two ends.
 const ring=strip.firstElementChild
 const span=()=>{const b=strip.getBoundingClientRect(),half=ring.offsetWidth/2;return [b.left+half,b.width-2*half]}
 const placeOf=minute=>{const [left,wide]=span();return left+wide*(minute-light.first)/(light.last-light.first)}
 const minuteAt=x=>{
  const [left,wide]=span()
  return clamp(Math.round((light.first+(x-left)/wide*(light.last-light.first))/10)*10,light.first,light.last)
 }
 hold(strip,ev=>{
  const minute=light.clock(env()),x=placeOf(minute),taken=Math.abs(ev.clientX-x)<=ring.offsetWidth/2+3&&ev.clientY<=ring.getBoundingClientRect().bottom+2
  const word=taken?null:ev.target.closest('[data-sky]')?.dataset.sky
  panel.classList.add('moving')
  Object.assign(drag,{word,dx:taken?x-ev.clientX:word?placeOf(words[word][1])-ev.clientX:0})
  // The ring is held where it was taken. A word or a free spot calls it.
  if(!taken)travel(word?words[word][1]:minuteAt(ev.clientX))
  else if(!current().environment)travel(minute)
 },ev=>travel(minuteAt(ev.clientX+drag.dx)),()=>{if(drag.word)choose(drag.word)})
 // A key that is kept down is one step, however often it repeats.
 pad.onkeydown=ev=>{
  const step=ev.shiftKey?3:1,[angle,length]=place,[x,y]=spot(angle,length)
  const next={ArrowLeft:()=>aim(x-7*step,y),ArrowRight:()=>aim(x+7*step,y),ArrowUp:()=>[angle,length-5*step],ArrowDown:()=>[angle,length+5*step],
   Home:()=>[angle,0],End:()=>[angle,100]}[ev.key]
  if(!next||drag||ev.ctrlKey||ev.metaKey||ev.altKey)return
  ev.preventDefault();ev.stopPropagation()
  orient(...next())
 }
 pad.onkeyup=pad.onblur=()=>{if(!drag)end()}
 for(const button of strip.querySelectorAll('[data-sky]'))button.onclick=ev=>{
  // A press is handled above. This is a click by a screen reader or a script.
  if(!ev.detail){choose(button.dataset.sky);end()}
 }
 document.addEventListener('keydown',ev=>{
  if(ev.defaultPrevented||ev.isComposing)return
  if(ev.key==='Escape'&&before){ev.preventDefault();ev.stopPropagation();end(true)}
  else if((ev.ctrlKey||ev.metaKey)&&['KeyZ','KeyY'].includes(ev.code)&&(drag||panel.contains(ev.target))){
   ev.preventDefault();ev.stopPropagation();end()
   $(ev.code==='KeyY'||ev.shiftKey?'redo':'undo').click()
  }
 },true)
 panel.hidden=true
 opener.hidden=false
 layout()
 return {sync,turn,
  // The light that this work had before it was switched off, for its draft.
  get rested(){return current().environment?undefined:last||undefined},
  // Another work comes with a light of its own or starts with the day.
  recall(next){
   const before=last
   try{last=next?light.read(next):null}catch{last=null}
   return before||undefined
  },
  // Told by the editor whether the property panel needs this corner.
  crowd(on){
   if(on===crowded)return
   crowded=on
   insisted=false
   layout()
  },
  get open(){return !panel.hidden},get wanted(){return open}}
}
return {attach}
})()
