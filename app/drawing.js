// Scene-local drawings. Only normalized geometry, colours and millimetre
// dimensions cross the file boundary. Image pixels live in the dialog only.
window.AtlasDrawing=(()=>{
'use strict'
const E=window.AtlasExtrude, $=key=>document.getElementById('drawing'+key)
const dialog=$('Dialog'),stage=$('Stage')
const copy=value=>JSON.parse(JSON.stringify(value))
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
const Facility=window.AtlasFacility
const {read,library,sizes,minSize,max,step,dimensions,axisKey}=Facility
const snap=n=>Math.round(n/step)*step
const rectangle=()=>[[0,0],[1,0],[1,1],[0,1]]
function controls(model,options){
 const labels={widthMm:'폭',heightMm:'높이',depthMm:'깊이'}
 const fields=Object.keys(dimensions).map(key=>'<label class="row">'+labels[key]+' (m)'+
  '<input class="lotNumber drawingNumber" type="number" data-dimension="'+key+'" min="'+minSize(model,key)/1000+
  '" max="'+max/1000+'" step=".1" value="'+options[key]/1000+'"></label>').join('')
 const s=model.stretch
 const note=s?(s.axis==='x'?'좌우':'상하')+' '+s.startMm/10+' · '+(s.baseMm-s.endMm)/10+' cm 고정':'10 cm 단위로 조절'
 return '<section class="lotForm"><div class="lotGuide">몸체를 끌어 이동 · 초록은 폭, 파랑은 깊이, 주황은 높이</div>'+
  '<details class="exactSize"><summary>세부 치수</summary>'+fields+'<small>'+note+'</small></details>'+
  '<button class="wide" id="editDrawing">도면 편집 · 시설물 저장</button></section>'
}
const angles=[45,135,225,315]
let placingLights=false,lightCursor=null
const glow=id=>'<defs><radialGradient id="'+id+'"><stop stop-color="#fffad9"/><stop offset=".28" stop-color="#ffd671" stop-opacity=".75"/><stop offset="1" stop-color="#ffad43" stop-opacity="0"/></radialGradient></defs>'
function views(o){
 return angles.map(a=>{
  const {html,box}=E.draw(o,a)
  const id='draftGlow'+a
  let lamps='',floor=''
  if(o.lights)for(const {source:[x,y],pool:[u,v],front,core,radius} of AtlasDaylight.drawingLights(o,a)){
   if(placingLights)floor+='<ellipse cx="'+u+'" cy="'+v+'" rx="'+radius+'" ry="'+radius*.577+'" fill="url(#'+id+')" opacity=".7"/>'
   if(!front)continue
   if(placingLights)lamps+='<circle cx="'+x+'" cy="'+y+'" r="'+core*8+'" fill="url(#'+id+')"/>'
   lamps+='<circle cx="'+x+'" cy="'+y+'" r="'+core+'" fill="'+(placingLights?'#fffce4':'#ffc24d')+'"/>'
  }
  const [x,y,w,h]=box,pad=placingLights?Math.min(w,h)*.15:0
  const bounds=[x-pad,y-pad,w+2*pad,h+2*pad]
  const body=placingLights?glow(id)+'<rect x="'+bounds[0]+'" y="'+bounds[1]+'" width="'+bounds[2]+'" height="'+bounds[3]+'" fill="#182740"/>'+
   floor+html.replace(/#[a-f0-9]{6}/gi,AtlasDaylight.nightColor):html
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+bounds.join(' ')+'" aria-label="'+a+'°">'+body+lamps+'</svg>'
 })
}
function sheet(o){
 const content=views(o).map((svg,i)=>{
  const x=i%2*600,y=Math.floor(i/2)*500
  return svg.replace('<svg ','<svg x="'+(x+35)+'" y="'+(y+20)+'" width="530" height="410" ')+
   '<text x="'+(x+300)+'" y="'+(y+470)+'" font-size="22" text-anchor="middle" fill="#164b45">'+angles[i]+'°</text>'
 }).join('')
 return new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1000" viewBox="0 0 1200 1000">'+content+'</svg>'],{type:'image/svg+xml'})
}

let state,source,selected,drag,frame,cropping,commit,save,job=0
const undo=[],redo=[]
const visible=o=>o.hideDetails?{...o,details:[]}:o
const model=()=>visible(state.o)
function warn(message=''){
 $('Error').hidden=!message
 $('Error').textContent=message
}
// Only the editable drawing state travels through history. The source image
// stays outside both stacks, and replacing the source starts a fresh history.
function remember(previous){
 if(!previous||JSON.stringify(previous)===JSON.stringify(state))return
 undo.push(previous)
 if(undo.length>100)undo.shift()
 redo.length=0
}
function edit(fn){
 const previous=copy(state)
 fn();remember(previous);sync()
}
function restore(from,to){
 if(!state||drag||!from.length)return
 to.push(state)
 state=from.pop();selected=-1;cropping=false;warn();sync()
}
function setReady(ready){
 dialog.classList.toggle('editing',ready)
 $('Start').hidden=ready
 $('Work').hidden=$('Replace').hidden=dialog.querySelector('.drawingActions').hidden=!ready
}
function sync(){
 const o=state.o,s=o.stretch
 $('Name').value=o.nameKo
 for(const [key,id] of Object.entries(dimensions)){
  $(id).min=minSize(o,key)/10
  $(id).value=o[key]/10
  const slider=$(id+'Scale')
  slider.min=$(id).min
  // Keep the scale stable while dragging. Exact inputs support larger structures.
  const high=key==='depthMm'?400:800
  slider.max=Math.min(max/10,Math.max(high,+slider.max,Math.ceil(o[key]/1000)*100))
  slider.disabled=cropping
  slider.value=o[key]/10
  showSize(id)
 }
 $('Stretch').value=s?.axis||''
 $('Band').hidden=!s
 if(s){
  const limit=Math.min(o[axisKey(s.axis)],s.baseMm)-step,tail=s.baseMm-s.endMm
  $('StartLabel').textContent=s.axis==='x'?'왼쪽 고정 (cm)':'위 고정 (cm)'
  $('EndLabel').textContent=s.axis==='x'?'오른쪽 고정 (cm)':'아래 고정 (cm)'
  $('Lead').value=s.startMm/10;$('Tail').value=tail/10
  $('Lead').max=(limit-tail)/10;$('Tail').max=(limit-s.startMm)/10
  $('BandInfo').textContent='노란 구간 '+(o[axisKey(s.axis)]-s.startMm-tail)/10+' cm만 변합니다.'
 }
 $('Details').checked=!!o.details.length&&!o.hideDetails
 $('Details').disabled=!o.details.length
 $('Color').value=o.color
 $('TraceTools').hidden=$('OpacityRow').hidden=!source
 $('Crop').setAttribute('aria-pressed',String(cropping))
 $('Crop').textContent=cropping?'영역 지정 취소':'영역 지정'
 $('Mode').textContent=cropping?'원본':placingLights?'밤 미리보기':'정면도'
 $('Lights').disabled=cropping
 $('Lights').setAttribute('aria-pressed',String(placingLights))
 $('Lights').setAttribute('aria-label',placingLights?'불빛 놓기 완료':'불빛 놓기')
 $('Lights').lastChild.textContent=placingLights?'불빛 완료':'불빛'
 $('Rect').hidden=$('Delete').hidden=placingLights
 $('Crop').hidden=placingLights||!source
 dialog.classList.toggle('lighting',placingLights)
 stage.setAttribute('aria-label',placingLights?'불빛 위치 편집 · 방향키로 이동, Enter로 켜고 끄기':'정면 윤곽과 치수 편집')
 stage.classList.toggle('cropping',cropping)
 for(const id of ['Place','Rect','Glb','Svg','Plan','Trace','Facility'])$(id).disabled=cropping
 render()
}
function render(o=model()){
 $('Undo').disabled=!undo.length
 $('Redo').disabled=!redo.length
 $('Delete').disabled=cropping||selected<0||state.o.profile.length<=3
 $('Help').textContent=placingLights?'밝힐 곳을 콕 누르세요. 끌면 옮기고, 다시 누르면 꺼져요.':
  cropping?'물체를 둘러싸도록 대각선으로 끌면 해당 영역의 윤곽을 다시 찾습니다.':
  (state.o.stretch?'노란 선 사이만 늘어나요.':'점을 끌어 모양을 바꾸고, 선을 눌러 점을 추가하세요.')
 $('Views').innerHTML=views(o).map((svg,i)=>'<figure>'+svg+'<figcaption>'+angles[i]+'°</figcaption></figure>').join('')
 drawBoard(o)
}
const box=(x,y,w,h,attrs)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" '+attrs+'/>'
const line=(x,y,X,Y,attrs)=>'<path d="M'+x+' '+y+'L'+X+' '+Y+'" '+attrs+'/>'
const text=(x,y,value,attr='')=>'<text x="'+x+'" y="'+y+'" fill="#23594e" text-anchor="middle" '+attr+'>'+value+'</text>'
function drawStage(){
 if(state)drawBoard(model())
}
function drawBoard(o){
 if(!stage.clientWidth)return
 const W=stage.clientWidth,H=stage.clientHeight
 const w=cropping?source.pixels.width:o.widthMm,h=cropping?source.pixels.height:o.heightMm
 const k=Math.min((W-(cropping?24:96))/w,(H-(cropping?24:88))/h)
 const left=(W-w*k)/2+(cropping?0:13),top=(H-h*k)/2-(cropping?0:10)
 const right=left+w*k,bottom=top+h*k
 frame={left,top,k,w,h}
 stage.setAttribute('viewBox','0 0 '+W+' '+H)
 const pixel=([x,y])=>[left+x*k,top+y*k]
 const coords=p=>pixel(E.map(o,p))
 const image=(x,y,width,height,opacity)=>'<image href="'+source.url+'" x="'+x+'" y="'+y+'" width="'+width+'" height="'+height+'" preserveAspectRatio="none" opacity="'+opacity+'"/>'
 let content=''
 if(cropping){
  const [x,y,a,b]=drag?.crop||state.crop
  stage.innerHTML=image(left,top,w*k,h*k,1)+box(left+x*w*k,top+y*h*k,a*w*k,b*h*k,'fill="#0a8067" fill-opacity=".14" stroke="#08735e" stroke-width="2" stroke-dasharray="5 3"')
  return
 }
 // Decimate the visible grid as the view shrinks. The snapping interval stays 100 mm.
 const spacing=step*k*Math.max(1,Math.ceil(8/(step*k)))
 let grid=''
 for(let x=left%spacing;x<W;x+=spacing)grid+='M'+x+' 0V'+H
 for(let y=top%spacing;y<H;y+=spacing)grid+='M0 '+y+'H'+W
 content+='<path d="'+grid+'" stroke="#e9f0ed" fill="none"/>'
 const outline=E.contour(o).map(p=>pixel(p).join(',')).join(' ')
 content+='<defs><clipPath id="draft-clip"><polygon points="'+outline+'"/></clipPath></defs>'
 content+='<g clip-path="url(#draft-clip)">'+box(left,top,w*k,h*k,'fill="'+o.color+'"')
 for(const d of o.details){
  const [x,y]=coords([d.x,d.y]),[u,v]=coords([d.x+d.w,d.y+d.h])
  content+=box(x,y,u-x,v-y,'fill="'+d.color+'"')
 }
 content+='</g>'
 if(source&&Number($('Opacity').value)>0){
  const [x,y,a,b]=state.crop
  // Piecewise placement keeps the reference registered across fixed ends.
  const s=o.stretch,vertical=s?.axis==='y'
  const intervals=s?[0,s.startMm/s.baseMm,s.endMm/s.baseMm,1]:[0,1]
  for(let i=1;i<intervals.length;i++){
   const start=intervals[i-1],end=intervals[i]
   if(start===end)continue
   const [u,v]=coords(vertical?[0,start]:[start,0]),[U,V]=coords(vertical?[1,end]:[end,1])
   const sx=(U-u)/(a*(vertical?1:end-start)),sy=(V-v)/(b*(vertical?end-start:1))
   content+='<svg x="'+u+'" y="'+v+'" width="'+(U-u)+'" height="'+(V-v)+'" overflow="hidden">'+
    image(-(x+a*(vertical?0:start))*sx,-(y+b*(vertical?start:0))*sy,sx,sy,Number($('Opacity').value)/100)+'</svg>'
  }
 }
 if(placingLights){
  content+=box(0,0,W,H,'fill="#0a1932" opacity=".58"')+glow('draftBulb')+
   '<polygon points="'+outline+'" fill="none" stroke="#cde5ff" stroke-width="1.5" stroke-linejoin="round"/>'
  for(const [i,point] of (o.lights||[]).entries()){
   const [x,y]=coords(point)
   content+='<g data-bulb="'+i+'" transform="translate('+x+' '+y+')">'+
    '<circle r="50" fill="url(#draftBulb)" pointer-events="none"/><circle r="14" fill="transparent"/>'+
    '<circle r="8" fill="#ffbf45" stroke="#fff9d6" stroke-width="2"/><circle r="4" fill="#ffffef"/></g>'
  }
  if(lightCursor){
   const [x,y]=coords(lightCursor)
   content+='<circle cx="'+x+'" cy="'+y+'" r="13" fill="none" stroke="white" stroke-width="2" stroke-dasharray="3 3"/>'
  }
  stage.innerHTML=content
  return
 }
 content+='<path d="'+grid+'" stroke="white" opacity=".2" fill="none"/>'
 for(const p of o.lights||[]){
  const [x,y]=coords(p)
  content+='<circle cx="'+x+'" cy="'+y+'" r="4" fill="#ffd668" stroke="#88561f" stroke-width="1.5"/>'
 }
 const ruler='stroke="#477e73" stroke-width="1.1"'
 content+=line(left,bottom+15,right,bottom+15,ruler)+line(left-16,top,left-16,bottom,ruler)
 for(const x of [left,right])content+=line(x,bottom+8,x,bottom+20,ruler)
 for(const y of [top,bottom])content+=line(left-21,y,left-9,y,ruler)
 const mid=(top+bottom)/2
 content+=text((left+right)/2,bottom+32,w/10+' cm')+text(left-25,mid,h/10+' cm','transform="rotate(-90 '+(left-25)+' '+mid+')"')
 const s=o.stretch
 if(s){
  const horizontal=s.axis==='x',a=s.startMm*k,b=(o[axisKey(s.axis)]-s.baseMm+s.endMm)*k
  const amber='fill="#ffc14b" fill-opacity=".29"'
  content+=horizontal?box(left+a,top,b-a,h*k,amber):box(left,top+a,w*k,b-a,amber)
  for(const [edge,n] of [['Lead',a],['Tail',b]]){
   const [x,y]=horizontal?[left+n,top-19]:[right+19,top+n]
   const style='stroke="#bd7306" stroke-width="1.8" stroke-dasharray="5 3"'
   content+=(horizontal?line(x,y,x,bottom,style):line(left,y,x,y,style))+
    '<g data-band="'+edge+'" style="cursor:'+(horizontal?'ew':'ns')+'-resize">'+
    box(x-9,y-9,18,18,'rx="5" fill="#ffcc65" stroke="#b97711"')+text(x,y+4,horizontal?'↔':'↕')+'</g>'
  }
 }
 content+='<polygon points="'+outline+'" fill="none" stroke="#006b5b" stroke-width="2.3" stroke-linejoin="round"/>'
 const points=o.profile.map(coords)
 points.forEach((_,i)=>{
  const path=E.splitEdge(o,i).map(p=>pixel(p).join(',')).join('L')
  content+='<path d="M'+path+'" fill="none" data-edge="'+i+'" stroke="transparent" stroke-width="13"/>'
 })
 points.forEach(([x,y],i)=>{
  content+='<g data-point="'+i+'" transform="translate('+x+' '+y+')"><circle r="10" fill="transparent"/><circle r="'+(i===selected?5.8:4.4)+'" fill="'+(i===selected?'#ffcd6a':'white')+'" stroke="#056957" stroke-width="2"/></g>'
 })
 stage.innerHTML=content
}

// All pointer calculations use physical distances. Invert the middle scaling
// before writing a vertex back to the normalized, reusable elevation.
function local(e,clip=true){
 const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(stage.getScreenCTM().inverse())
 const {left,top,k,w,h}=frame
 const x=(p.x-left)/k,y=(p.y-top)/k
 return clip?[clamp(x,0,w),clamp(y,0,h)]:[x,y]
}
function normalized(point){
 const o=state.o,s=o.stretch
 return point.map((n,i)=>{
  const length=i?o.heightMm:o.widthMm
  if(!s||s.axis!==(i?'y':'x'))return n/length
  const delta=length-s.baseMm
  const t=clamp((n-s.startMm)/(s.endMm+delta-s.startMm),0,1)
  return clamp((n-delta*t)/s.baseMm,0,1)
 })
}
function setBand(edge,n){
 const s=state.o.stretch
 const v=clamp(snap(n),0,+$(edge).max*10)
 if(edge==='Lead')s.startMm=v
 else s.endMm=s.baseMm-v
}
// Width and height measure the solid itself. Remove any empty border left
// by a crop or an edited extreme vertex, keeping the source in registration.
function fitOutline(){
 const o=state.o,p=o.profile
 const xs=p.map(a=>a[0]),ys=p.map(a=>a[1])
 const l=Math.min(...xs),t=Math.min(...ys),w=Math.max(...xs)-l,h=Math.max(...ys)-t
 if(w===1&&h===1){fitLights();return}
 const fit=([x,y])=>[clamp((x-l)/w,0,1),clamp((y-t)/h,0,1)]
 o.profile=p.map(fit)
 fitLights(([x,y])=>[(x-l)/w,(y-t)/h])
 o.details=o.details.flatMap(a=>{
  const [x,y]=fit([a.x,a.y]),[r,b]=fit([a.x+a.w,a.y+a.h])
  return r>x&&b>y?[{x,y,w:r-x,h:b-y,color:a.color}]:[]
 })
 if(state.crop){
  const [x,y,a,b]=state.crop
  state.crop=[x+l*a,y+t*b,w*a,h*b]
 }
}
function movePoint(index,point,add=false){
 const profile=copy(state.o.profile)
 profile.splice(index,add?0:1,normalized(point))
 if(!E.valid(profile)){warn('점이 겹치거나 윤곽선이 교차합니다. 다른 위치를 선택하세요.');return false}
 warn()
 state.o.profile=profile;selected=index
 render()
 return true
}
// Re-register bulbs with the same crop as the painted face. A trimmed
// portion (including any bulbs on it) can be restored with a single undo.
function fitLights(map=p=>p){
 const o=state.o
 if(!o.lights)return
 const kept=o.lights.map(map).filter(p=>Facility.onFace(o.profile,p))
 if(kept.length!==o.lights.length)warn('윤곽 밖의 불빛이 지워졌어요. 실행 취소로 되돌릴 수 있어요.')
 if(kept.length)o.lights=kept
 else delete o.lights
}
function nearby(point,skip=-1){
 let best=-1,r=16
 for(const [i,anchor] of (state.o.lights||[]).entries()){
  const [x,y]=E.map(state.o,anchor),dist=Math.hypot(x-point[0],y-point[1])*frame.k
  if(i!==skip&&dist<r){best=i;r=dist}
 }
 return best
}
function setLight(point,index){
 const o=state.o,p=normalized(point)
 if(point[0]<0||point[0]>o.widthMm||point[1]<0||point[1]>o.heightMm||!Facility.onFace(o.profile,p)){
  warn('물체 위에 불빛을 놓아 주세요.')
  return false
 }
 if(index>=Facility.maxLights){warn('불빛은 '+Facility.maxLights+'개까지 놓을 수 있어요.');return false}
 if(nearby(point,index)>=0){warn('다른 불빛에서 조금 더 떨어진 곳에 놓아 주세요.');return false}
 warn()
 o.lights??=[]
 o.lights[index]=p
 return true
}
function removeLight(index){
 const o=state.o
 o.lights.splice(index,1)
 if(!o.lights.length)delete o.lights
 warn()
}
$('Lights').onclick=()=>{
 if(drag)return
 placingLights=!placingLights
 selected=-1;lightCursor=null;warn();sync()
 if(placingLights)stage.focus({preventScroll:true})
}
function lightPress(e){
 const start=local(e,false),existing=nearby(start)
 const index=existing<0?state.o.lights?.length||0:existing
 const previous=copy(state)
 if(existing<0&&!setLight(start,index))return
 drag={id:e.pointerId,index,start,previous,remove:existing>=0}
 lightCursor=null
 stage.setPointerCapture(e.pointerId)
 stage.focus({preventScroll:true})
 render()
}
function moveLight(e){
 const {start,index}=drag,p=local(e,false)
 if(drag.remove&&Math.hypot(p[0]-start[0],p[1]-start[1])*frame.k<5)return true
 drag.remove=false
 return setLight(p,index)
}
function lightKey(e,v){
 const o=state.o
 lightCursor??=o.lights?.[0]||[.5,.5]
 const p=E.map(o,lightCursor)
 if(v){
  e.preventDefault()
  lightCursor=normalized(p.map((n,i)=>clamp(n+v[i]*step,0,i?o.heightMm:o.widthMm)))
  drawStage()
 }else if(['Enter',' ','Backspace','Delete'].includes(e.key)){
  e.preventDefault()
  if(e.repeat)return
  const index=nearby(p)
  if(index>=0)edit(()=>removeLight(index))
  else if(e.key==='Enter'||e.key===' ')edit(()=>setLight(p,o.lights?.length||0))
 }
}
stage.onpointerdown=e=>{
 if(e.button!==0||drag)return
 warn()
 if(placingLights){lightPress(e);return}
 const {point,edge,band}=e.target.closest('[data-point],[data-edge],[data-band]')?.dataset||{}
 drag={id:e.pointerId,previous:copy(state),start:local(e),band}
 stage.setPointerCapture(e.pointerId)
 stage.focus({preventScroll:true})
 if(cropping)return
 selected=point==null?-1:Number(point)
 if(edge!=null){
  if(state.o.profile.length>=32)warn('점은 32개까지 추가할 수 있습니다. 먼저 점을 삭제하세요.')
  else movePoint(Number(edge)+1,e.altKey?drag.start:drag.start.map(snap),true)
 }
 render()
}
stage.onpointermove=e=>{
 if(!drag||drag.id!==e.pointerId)return
 if(placingLights){if(moveLight(e))render();return}
 const p=local(e)
 if(cropping){
  const [x,y]=drag.start,[u,v]=p
  drag.crop=[Math.min(x,u)/frame.w,Math.min(y,v)/frame.h,Math.abs(x-u)/frame.w,Math.abs(y-v)/frame.h]
  drawStage()
 }else if(drag.band){
  const i=state.o.stretch.axis==='x'?0:1
  setBand(drag.band,drag.band==='Lead'?p[i]:(i?frame.h:frame.w)-p[i])
  sync()
 }else if(selected>=0)movePoint(selected,e.altKey?p:p.map(snap))
}
stage.onpointerup=e=>{
 if(!drag||drag.id!==e.pointerId)return
 const {previous,crop}=drag
 if(placingLights){
  if(!moveLight(e))state=previous
  else if(drag.remove)removeLight(drag.index)
  drag=null;remember(previous);sync();return
 }
 drag=null
 if(cropping){
  if(!crop||crop[2]*frame.w<2||crop[3]*frame.h<2){
   warn('영역이 너무 작습니다. 물체 둘레를 다시 끌어 주세요.');drawStage();return
  }
  trace(crop)
 }else{fitOutline();remember(previous)}
 sync()
}
stage.onpointercancel=()=>{
 if(drag){state=drag.previous;drag=null;selected=-1;sync()}
}
stage.onkeydown=e=>{
 if(cropping)return
 const v={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
 if(placingLights){if(!drag)lightKey(e,v);return}
 if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();$('Delete').click();return}
 if(v){
  e.preventDefault()
  if(selected<0){selected=0;render();return}
  const prev=copy(state),o=state.o
  if(movePoint(selected,E.map(o,o.profile[selected]).map((n,i)=>clamp(n+v[i]*step,0,i?o.heightMm:o.widthMm)))){
   fitOutline();remember(prev);sync()
  }
 }
}
$('Rect').onclick=()=>edit(()=>{state.o.profile=rectangle();selected=-1;warn()})
$('Delete').onclick=()=>{
 const profile=state.o.profile.filter((_,i)=>i!==selected)
 if(!E.valid(profile)){warn('윤곽이 교차해 삭제할 수 없습니다. 점을 옮겨 보세요.');return}
 edit(()=>{warn();state.o.profile=profile;fitOutline();selected=-1})
}
$('Undo').onclick=()=>restore(undo,redo)
$('Redo').onclick=()=>restore(redo,undo)
$('Name').onchange=()=>edit(()=>state.o.nameKo=$('Name').value)
$('Opacity').oninput=drawStage
$('Details').onchange=()=>edit(()=>state.o.hideDetails=!$('Details').checked)
$('Color').onchange=()=>edit(()=>state.o.color=$('Color').value)
function showSize(id){
 const slider=$(id+'Scale'),text=slider.value+' cm'
 $(id+'Size').textContent=text
 slider.setAttribute('aria-valuetext',text)
}
for(const [key,id] of Object.entries(dimensions)){
 const slider=$(id+'Scale')
 // Preview the current thumb position without mutating the saved model.
 // A completed gesture goes through the same validation and history as typed dimensions.
 slider.oninput=()=>{
  showSize(id)
  render({...model(),[key]:+slider.value*10})
 }
 slider.onchange=()=>{
  $(id).value=slider.value
  $(id).onchange()
 }
 slider.onpointercancel=sync
 $(id).onchange=()=>{
  const o=state.o,min=minSize(o,key)
  const n=snap(+$(id).value*10)
  if(n<min||n>max){warn('이 치수는 '+min/10+'~'+max/10+' cm로 입력하세요.');sync();return}
  warn()
  if(n!==o[key])edit(()=>{o[key]=n;if(key!=='depthMm')state.sized=true})
  else sync()
 }
}
$('Stretch').onchange=()=>edit(()=>{
 warn()
 const o=state.o,axis=$('Stretch').value
 if(!axis)delete o.stretch
 else{
  const baseMm=o[axisKey(axis)],a=Math.floor(baseMm/(4*step))*step
  o.stretch={axis,startMm:a,endMm:baseMm-a,baseMm}
 }
})
for(const id of ['Lead','Tail'])$(id).onchange=()=>edit(()=>{warn();setBand(id,+$(id).value*10)})
$('Crop').onclick=()=>{cropping=!cropping;drag=null;selected=-1;warn();sync()}
$('Trace').onclick=()=>trace(state.manual)

function trace(manual=null){
 const image=source.pixels
 const {crop,profile,color,details}=window.AtlasTrace.analyze(image,manual,+$('Tolerance').value)
 const o=state?copy(state.o):{depthMm:600,nameKo:source.title}
 const previous=state
 Object.assign(o,{profile:E.valid(profile)?profile:rectangle(),color,details})
 state={crop,manual,o,sized:!!state?.sized}
 warn()
 if(o.lights){
  const [l,t,w,h]=previous.crop
  fitLights(([x,y])=>[(l+w*x-crop[0])/crop[2],(t+h*y-crop[1])/crop[3]])
 }
 fitOutline()
 if(!state.sized&&!o.stretch){
  const w=image.width*state.crop[2],h=image.height*state.crop[3]
  const extent=v=>Math.max(step,snap(2400*v/Math.max(w,h)))
  o.widthMm=extent(w);o.heightMm=extent(h)
 }
 remember(previous)
 cropping=false;drag=null;selected=-1
 setReady(true);sync()
}
function fromCanvas(canvas,title){
 const {width,height}=canvas
 source={pixels:canvas.getContext('2d').getImageData(0,0,width,height),url:canvas.toDataURL('image/png'),title}
 placingLights=false;lightCursor=null
 state=null;undo.length=redo.length=0;$('Opacity').value=48;$('Tolerance').value=32
 trace()
 dialog.scrollTop=0
}
async function upload(file){
 if(!file)return
 const token=++job
 if(!state&&/\.json$/i.test(file.name)){
  try{
   if(file.size>Facility.maxBytes)throw Error('시설물 파일은 64 KB까지 열 수 있습니다.')
   const model=Facility.parse(await file.text())
   if(token!==job||!dialog.open)return
   loadModel(model)
  }catch(error){if(token===job)warn(error.message)}
  return
 }
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>20000000){
  warn('20 MB 이하의 PNG, JPG, WebP 이미지를 선택하세요.');return
 }
 try{
  const image=await createImageBitmap(file)
  try{
   if(token!==job||!dialog.open)return
   const scale=Math.min(1,512/Math.max(image.width,image.height))
   const canvas=document.createElement('canvas')
   canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale))
   canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height)
   fromCanvas(canvas,file.name.replace(/\.[^.]*$/,'').trim().slice(0,40)||'새 도면')
  }finally{image.close()}
 }catch(err){if(token===job)warn('이미지를 읽지 못했습니다. 다른 PNG, JPG, WebP 파일을 선택하세요.')}
}
$('Browse').onclick=()=>$('Import').click()
$('Import').onchange=$('File').onchange=e=>{upload(e.target.files[0]);e.target.value=''}
$('Drop').onclick=$('Replace').onclick=()=>$('File').click()
dialog.ondragover=e=>{e.preventDefault();dialog.classList.add('dragging')}
dialog.ondragleave=()=>dialog.classList.remove('dragging')
dialog.ondrop=e=>{e.preventDefault();dialog.classList.remove('dragging');upload(e.dataTransfer.files[0])}
dialog.onpaste=e=>{if(e.clipboardData.files.length){e.preventDefault();upload(e.clipboardData.files[0])}}
$('Sample').onclick=()=>{
 job++
 const canvas=document.createElement('canvas')
 canvas.width=480;canvas.height=360
 const ctx=canvas.getContext('2d')
 const fill=(c,...args)=>{ctx.fillStyle=c;ctx.fillRect(...args)}
 fill('#397b73',58,92,364,232)
 fill('#397b73',33,50,414,52)
 fill('#eeba59',33,73,414,16)
 fill('#fff0cc',142,54,196,15)
 fill('#143f44',58,305,364,22)
 for(const x of [83,180,294])fill('#a6d6d2',x,126,x===294?102:87,x===294?162:105)
 fill('#fbf5df',76,236,200,12)
 fill('#143f44',304,214,10,24)
 fromCanvas(canvas,'가로 매점')
}
function output(fn,placing=false){
 try{
  const o=read(placing?state.o:model())
  fn(o)
 }catch(err){warn(state.o.nameKo.trim()?err.message:'에셋 이름을 입력하세요.')}
}
$('Glb').onclick=()=>output(o=>save(E.glb(o),o.nameKo+'.glb'))
$('Plan').onclick=()=>output(o=>save(window.AtlasBlueprint(o),o.nameKo+'-plan.svg'))
$('Svg').onclick=()=>output(o=>save(sheet(o),o.nameKo+'-4views.svg'))
$('Facility').onclick=()=>output(o=>{
 const file=o.nameKo.normalize('NFC').replace(/[^가-힣A-Za-z0-9_-]+/g,'-').replace(/^[-_]+|[-_]+$/g,'')||'facility'
 const id=Object.hasOwn(Object.prototype,file)||file==='prototype'?'facility-'+file:file
 save(new Blob([Facility.serialize(o)],{type:'application/json'}),id+'.facility.json')
},true)
$('Place').onclick=()=>output(o=>{commit(o);dialog.close()},true)
dialog.onclose=()=>{
 job++;source=state=commit=save=drag=null;undo.length=redo.length=0
 dialog.classList.remove('lighting')
 stage.replaceChildren();$('Views').replaceChildren();$('Name').value=''
}
new ResizeObserver(drawStage).observe(stage)
function loadModel(model){
 state={o:read(model),sized:true}
 warn();setReady(true);sync()
}
function open(onApply,download,initial=null,button='장면에 배치'){
 commit=onApply;save=download;placingLights=false;lightCursor=null
 state=source=drag=null;undo.length=redo.length=0;selected=-1;cropping=false
 $('Options').open=$('Contribute').open=false
 for(const id of Object.values(dimensions))$(id+'Scale').max=''
 warn();setReady(!!initial)
 $('Place').textContent=button
 dialog.showModal()
 dialog.scrollTop=0
 if(initial)loadModel(initial)
}
return {open,read,library,controls,sizes,visible,minSize,max,step}
})()
