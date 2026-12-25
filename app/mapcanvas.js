// The north-up survey and the rotated editor use different coordinate frames.
// Keep the crop, cursor and inspection points in the original one.
window.AtlasMapCanvas=(()=>{
'use strict'
const clamp=(v,min,max)=>Math.max(min,Math.min(max,v))
function surface(canvas){
 const w=canvas.clientWidth,h=canvas.clientHeight
 const ratio=Math.min(3,window.devicePixelRatio||1)
 canvas.width=Math.round(w*ratio);canvas.height=Math.round(h*ratio)
 const pen=canvas.getContext('2d')
 pen.scale(ratio,ratio)
 return {w,h,pen}
}
function path(pen,points){
 pen.beginPath()
 for(const [x,y] of points)pen.lineTo(x,y)
}
function land(pen,plan,scale){
 if(!plan?.areas?.length)return
 pen.save()
 pen.lineWidth=.8/scale
 for(const area of AtlasParks.sorted(plan)){
  pen.beginPath()
  for(const ring of AtlasParks.rings(area)){
   pen.moveTo(...ring[0])
   for(let i=1;i<ring.length;i++)pen.lineTo(...ring[i])
   pen.closePath()
  }
  pen.fillStyle=AtlasParks.fills[area.kind]
  pen.fill('evenodd')
  pen.strokeStyle=area.kind==='water'?'#477e99':'#688f76'
  pen.stroke()
 }
 pen.restore()
}
function attach(canvas,change){
 let data,crop,zoom,drag,frame,locations=[],active=-1,skipped=[],base
 let draft=null,cursor
 const zoomButton=document.getElementById('mapFocus')
 const hint=document.getElementById('mapInstruction')
 hint.setAttribute('aria-live','polite')
 const bar=document.createElement('div')
 bar.id='mapRegionTools'
 bar.setAttribute('role','group')
 bar.setAttribute('aria-label','불러온 지도에서 선택할 영역')
 // Keep the tools outside the canvas so they never cover a boundary point.
 canvas.closest('.mapFrame').before(bar)
 function button(id,label,click){
  const el=document.createElement('button')
  el.id=id;el.type='button';el.textContent=label;el.onclick=click
  el.setAttribute('aria-controls',canvas.id)
  bar.append(el)
  return el
 }
 const modes={rect:'사각형',circle:'원',polygon:'다각형'}
 for(const [key,name] of Object.entries(modes))
  button('mapRegion-'+key,name,()=>choose(key)).dataset.mapRegion=key
 const restart=button('mapRegionRestart','다시 그리기',()=>choose('polygon'))
 const undo=button('mapRegionUndo','한 점 취소',removePoint)
 const cancel=button('mapRegionCancel','중단',cancelDrawing)
 const finish=button('mapRegionFinish','완료',complete)
 function controls(error=''){
  const mode=draft?'polygon':crop.shape||'rect'
  for(const el of bar.querySelectorAll('[data-map-region]'))
   el.setAttribute('aria-pressed',el.dataset.mapRegion===mode)
  restart.hidden=!!draft||mode!=='polygon'
  document.getElementById('mapReport').disabled=!!draft
  document.getElementById('mapOverlayOpen').disabled=!!draft
  undo.hidden=finish.hidden=cancel.hidden=!draft
  undo.disabled=!draft?.length
  finish.disabled=!(draft?.length>=3)
  const help=draft?
   draft.length+'/64점 · 꼭짓점을 차례로 찍고 첫 점 또는 완료를 누르세요.':
   mode==='polygon'?'꼭짓점을 끌어 수정하거나 영역을 끌어 옮기세요.':
   mode==='circle'?'중심에서 가장자리까지 끌어 원을 그리세요. 한 번 누르면 중심이 이동해요.':
   '대각선으로 끌어 구역을 정하세요. 한 번 누르면 선택이 이동해요.'
  const keys=draft?'방향키로 커서 이동, 스페이스로 점 추가, Backspace로 한 점 취소, Enter로 완료, Escape로 중단':
   '방향키로 이동, Shift와 방향키로 크기 조절'
  canvas.setAttribute('aria-label','지도에서 '+modes[mode]+' 선택. '+keys)
  hint.dataset.error=String(!!error)
  hint.textContent=error||help
  if(draft){
   const size=document.getElementById('mapSize')
   if(draft.length<2)size.textContent='선택 중'
   else{
    const {w,h}=polygon(draft)
    size.textContent=Math.round(w)+' × '+Math.round(h)+' m'
   }
  }
 }
 const middle=({x,y,w,h})=>[x+w/2,y+h/2]
 function circle([cx,cy],radius){
  const x=clamp(cx,1,data.w-1),y=clamp(cy,1,data.h-1)
  const r=clamp(radius,1,Math.min(x,y,data.w-x,data.h-y))
  const ring=Array.from({length:64},(_,i)=>{
   const t=i*Math.PI/32
   return [x+r*Math.cos(t),y+r*Math.sin(t)]
  })
  return {x:x-r,y:y-r,w:2*r,h:2*r,shape:'circle',ring}
 }
 function polygon(ring){
  const xs=ring.map(p=>p[0]),ys=ring.map(p=>p[1])
  const x=Math.min(...xs),y=Math.min(...ys)
  return {x,y,w:Math.max(...xs)-x,h:Math.max(...ys)-y,shape:'polygon',ring}
 }
 function choose(mode){
  if(!data||drag||mode==='polygon'&&draft)return
  const {x,y,w,h}=crop
  draft=null;cursor=null
  if(mode==='polygon'){
   draft=[]
   change(crop,false)
   controls();draw()
  }else update(mode==='circle'?circle(middle(crop),Math.min(w,h)/2):{x,y,w,h})
  canvas.focus({preventScroll:true})
 }
 function cancelDrawing(){
  if(!draft)return
  drag=draft=cursor=null
  update(crop)
  canvas.focus({preventScroll:true})
 }
 function removePoint(){
  if(!draft)return
  draft.pop();cursor=null
  controls();draw()
 }
 function complete(){
  if(!draft)return
  if(!AtlasMapRegion.valid(draft)){
   controls('선이 교차하지 않도록 1 m² 이상의 다각형을 그리세요. 한 점씩 취소할 수 있어요.')
   return
  }
  const next=polygon(draft)
  draft=cursor=null
  update(next)
  canvas.focus({preventScroll:true})
 }
 const distance=([x,y],[u,v])=>Math.hypot(x-u,y-v)
 function addPoint(p,threshold){
  if(draft.length>=3&&distance(draft[0],p)*frame.scale<threshold){complete();return}
  if(draft.length>=64){controls('점은 64개까지 찍을 수 있어요. 첫 점 또는 완료를 누르세요.');return}
  if(draft.some(q=>distance(q,p)<.01)){controls('다른 위치에 점을 찍으세요.');return}
  draft.push(p)
  cursor=null
  controls();draw()
 }
 function drawBase(){
  // Cache only the visible map. Changing the crop just repaints the overlay.
  const {w,h}=surface(canvas)
  base=document.createElement('canvas')
  base.width=canvas.width;base.height=canvas.height
  const pen=base.getContext('2d')
  pen.scale(base.width/w,base.height/h)
  const view=zoom||{x:0,y:0,w:data.w,h:data.h}
  const scale=Math.min((w-16)/view.w,(h-16)/view.h)
  const left=w/2-(view.x+view.w/2)*scale,top=h/2-(view.y+view.h/2)*scale
  frame={scale,left,top,w,h}
  pen.translate(left,top);pen.scale(scale,scale)
  pen.beginPath();pen.rect(0,0,data.w,data.h);pen.clip()
  pen.fillStyle='#f8fbfc';pen.fillRect(0,0,data.w,data.h)
  pen.lineJoin='round';pen.lineCap='round'
  land(pen,data,scale)
  pen.lineWidth=.85/scale;pen.fillStyle='#cedae5';pen.strokeStyle='#96acbd'
  for(const b of data.buildings){path(pen,b.points);pen.fill();pen.stroke()}
  for(const way of data.roads){
   const road=window.AtlasMapLayout.roadTypes.has(way.tags.highway)
   pen.setLineDash(road?[]:[2/scale,3/scale])
   pen.lineWidth=road?Math.max(1.6/scale,/^(primary|secondary|tertiary)$/.test(way.tags.highway)?6:3):1.4/scale
   pen.strokeStyle=road?'#7893ac':'#446c4b'
   path(pen,way.points);pen.stroke()
  }
  pen.fillStyle='#b45912'
  for(const {point:[x,y]} of data.features){
   pen.beginPath();pen.arc(x,y,2/scale,0,Math.PI*2);pen.fill()
  }
 }
 function draw(){
  if(!data||!canvas.clientWidth||!canvas.clientHeight)return
  if(!base)drawBase()
  const {scale:s,left,top,w,h}=frame
  const pen=canvas.getContext('2d')
  pen.clearRect(0,0,w,h)
  pen.drawImage(base,0,0,w,h)
  const x=left+crop.x*s,y=top+crop.y*s,cw=crop.w*s,ch=crop.h*s
  const screen=([a,b])=>[left+a*s,top+b*s]
  const ring=(draft||crop.ring)?.map(screen)
  function outline(){
   if(!ring){pen.rect(x,y,cw,ch);return}
   if(!ring.length)return
   pen.moveTo(...ring[0])
   for(let i=1;i<ring.length;i++)pen.lineTo(...ring[i])
   if(!draft)pen.closePath()
  }
  pen.save()
  if(!draft){
   pen.beginPath();pen.rect(0,0,w,h);outline()
   pen.fillStyle='rgba(39,61,86,.22)';pen.fill('evenodd')
   pen.save()
   pen.beginPath();outline();pen.clip()
   pen.translate(left,top);pen.scale(s,s)
   pen.fillStyle='#f5b375'
   if(!drag)for(const b of skipped){path(pen,b.points);pen.fill()}
   pen.restore()
  }
  pen.strokeStyle='#0064d6';pen.lineWidth=2;pen.lineJoin='round'
  pen.beginPath();outline();pen.stroke()
  if(draft){
   const next=cursor&&screen(cursor)
   if(ring.length){
    path(pen,next?[...ring,next]:ring)
    pen.fillStyle='rgba(0,100,214,.13)';pen.fill('evenodd')
    path(pen,next?[ring.at(-1),next,ring[0]]:[ring.at(-1),ring[0]])
    pen.setLineDash([5,4]);pen.stroke();pen.setLineDash([])
   }
   if(next){
    const [u,v]=next
    pen.beginPath()
    pen.moveTo(u-8,v);pen.lineTo(u+8,v)
    pen.moveTo(u,v-8);pen.lineTo(u,v+8);pen.stroke()
   }
  }
  pen.fillStyle='white'
  if(ring){
   for(const [i,[u,v]] of ring.entries()){
    if(!draft&&crop.shape==='circle'&&i%16!==0)continue
    const first=draft&&!i
    pen.beginPath();pen.arc(u,v,first?7:4.5,0,Math.PI*2)
    pen.fillStyle=first?'#107358':'white'
    pen.strokeStyle=first?'white':'#0064d6'
    pen.fill();pen.stroke()
   }
  }else for(const u of [x,x+cw])for(const v of [y,y+ch]){
   pen.fillRect(u-4,v-4,8,8);pen.strokeRect(u-4,v-4,8,8)
  }
  pen.restore()
  pen.textAlign='center';pen.textBaseline='middle';pen.font='bold 11px system-ui'
  if(!drag&&!draft)for(const i of [...locations.keys()].sort((a,b)=>Number(a===active)-Number(b===active))){
   const p=locations[i],u=left+s*p.x,v=top+s*p.y,r=i===active?14:10
   pen.fillStyle=i===active?'#cf5218':'#11665f'
   pen.strokeStyle='white';pen.lineWidth=1.5
   pen.beginPath();pen.arc(u,v,r,0,Math.PI*2);pen.fill();pen.stroke()
   pen.fillStyle='white';pen.fillText(String(i+1),u,v+.5)
   if(i===active){
    const rad=p.heading*Math.PI/180
    pen.strokeStyle='#cf5218';pen.lineWidth=3
    path(pen,[[u+r*Math.sin(rad),v-r*Math.cos(rad)],[u+32*Math.sin(rad),v-32*Math.cos(rad)]])
    pen.stroke()
   }
  }
  const metres=[1,2,5,10,20,50,100,200,500,1000,2000,5000].filter(m=>m*s<80).at(-1)
  if(metres){
   const length=metres*s
   pen.fillStyle='#fffffff0';pen.fillRect(7,h-33,length+18,27)
   pen.fillStyle='#223f5c';pen.fillRect(16,h-13,length,2)
   pen.fillText(metres+' m',16+length/2,h-22)
  }
  pen.fillStyle='white';pen.beginPath();pen.arc(w-26,26,16,0,Math.PI*2);pen.fill()
  pen.fillStyle='#223f5c';pen.fillText('N',w-26,32)
  path(pen,[[w-31,25],[w-26,14],[w-21,25],[w-26,23]]);pen.fill()
 }
 function update(rect,commit=true){
  crop={...rect}
  if(!crop.ring){
   crop.w=clamp(crop.w,1,data.w);crop.h=clamp(crop.h,1,data.h)
   crop.x=clamp(crop.x,0,data.w-crop.w);crop.y=clamp(crop.y,0,data.h-crop.h)
  }
  if(commit)controls()
  if(commit&&zoom&&(crop.x<zoom.x||crop.y<zoom.y||crop.x+crop.w>zoom.x+zoom.w||crop.y+crop.h>zoom.y+zoom.h))focus(null)
  change(crop,commit)
  draw()
 }
 function moved(rect,dx,dy){
  const {x,y,w,h}=rect
  dx=clamp(dx,-x,data.w-x-w);dy=clamp(dy,-y,data.h-y-h)
  const next={...rect,x:x+dx,y:y+dy}
  if(rect.ring)next.ring=rect.ring.map(([a,b])=>[a+dx,b+dy])
  return next
 }
 function focus(rect){
  zoom=rect;base=null
  zoomButton.textContent=zoom?'전체 지도':'선택 확대'
  draw()
 }
 function position(e){
  const box=canvas.getBoundingClientRect(),{left,top,scale}=frame
  return [clamp((e.clientX-box.left-left)/scale,0,data.w),clamp((e.clientY-box.top-top)/scale,0,data.h)]
 }
 canvas.onpointerdown=e=>{
  if(e.button!==0||drag||!frame||!e.isPrimary)return
  canvas.setPointerCapture(e.pointerId)
  const point=position(e),radius=e.pointerType==='touch'?18:11
  drag={id:e.pointerId,start:point,origin:point,previous:crop,radius}
  if(draft){cursor=point;draw();return}
  const {x,y,w,h}=crop
  if(crop.shape==='circle'){
   const center=middle(crop)
   if(crop.ring.some((p,i)=>i%16===0&&distance(p,point)*frame.scale<radius))drag.origin=center
   return
  }
  if(crop.ring){
   const gaps=crop.ring.map(p=>distance(p,point)*frame.scale)
   const gap=Math.min(...gaps)
   if(gap<radius)drag.vertex=gaps.indexOf(gap)
   return
  }
  for(const i of [0,1])for(const j of [0,1])
   if(Math.hypot(point[0]-x-i*w,point[1]-y-j*h)*frame.scale<radius)
    drag.origin=[x+(1-i)*w,y+(1-j)*h]
 }
 function select(e,commit){
  if(draft&&!drag&&!commit&&e.pointerType==='mouse'){cursor=position(e);draw();return}
  if(!drag||drag.id!==e.pointerId)return
  const {start,origin:[x,y],previous,vertex,radius}=drag,[a,b]=position(e)
  if(commit)drag=null
  if(draft){
   if(commit)addPoint([a,b],radius)
   else{cursor=[a,b];draw()}
   return
  }
  if(Math.hypot(a-start[0],b-start[1])*frame.scale<4){
   if(commit)update(vertex!=null?previous:moved(previous,a-previous.x-previous.w/2,b-previous.y-previous.h/2))
   return
  }
  if(previous.shape==='circle'){
   update(circle([x,y],Math.hypot(a-x,b-y)),commit)
   return
  }
  if(previous.ring){
   if(vertex==null){update(moved(previous,a-start[0],b-start[1]),commit);return}
   const ring=previous.ring.slice()
   ring[vertex]=[a,b]
   if(commit&&!AtlasMapRegion.valid(ring)){
    update(previous)
    controls('경계가 겹치거나 면적이 너무 작아 이전 모양으로 복원했어요.')
   }else update(polygon(ring),commit)
   return
  }
  update({x:Math.min(x,a),y:Math.min(y,b),w:Math.abs(a-x),h:Math.abs(b-y)},commit)
 }
 canvas.onpointermove=e=>select(e,false)
 canvas.onpointerup=e=>select(e,true)
 canvas.onpointerleave=()=>{if(draft&&!drag){cursor=null;draw()}}
 canvas.onpointercancel=canvas.onlostpointercapture=e=>{
  if(drag?.id!==e.pointerId)return
  const {previous}=drag
  drag=null;cursor=null
  if(draft)draw()
  else update(previous)
 }
 canvas.onkeydown=e=>{
  if(drag)return
  if(draft&&['Backspace','Delete','Enter',' ','Escape'].includes(e.key)){
   e.preventDefault()
   if(e.key==='Enter')complete()
   else if(e.key===' ')addPoint(cursor||middle(crop),0)
   else if(e.key==='Escape')cancelDrawing()
   else removePoint()
   return
  }
  const delta={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key]
  if(!delta)return
  e.preventDefault()
  const dx=delta[0]*5,dy=delta[1]*5
  if(draft){
   const [x,y]=cursor||draft.at(-1)||middle(crop)
   cursor=[clamp(x+dx,0,data.w),clamp(y+dy,0,data.h)]
   hint.textContent='북서쪽에서 동쪽 '+Math.round(cursor[0])+' m, 남쪽 '+Math.round(cursor[1])+' m · 스페이스로 점 추가'
   draw()
  }else if(!e.shiftKey)update(moved(crop,dx,dy))
  else if(crop.shape==='circle')update(circle(middle(crop),(crop.w+dx+dy)/2))
  else if(crop.ring){
   const w=clamp(crop.w+dx,1,data.w-crop.x),h=clamp(crop.h+dy,1,data.h-crop.y)
   const ring=crop.ring.map(([x,y])=>[crop.x+(x-crop.x)*w/crop.w,crop.y+(y-crop.y)*h/crop.h])
   if(AtlasMapRegion.valid(ring))update(polygon(ring))
  }else update({...crop,w:crop.w+dx,h:crop.h+dy})
 }
 const dialog=canvas.closest('dialog')
 dialog.addEventListener('cancel',e=>{
  if(draft&&canvas.clientWidth){e.preventDefault();cancelDrawing()}
 })
 dialog.addEventListener('close',()=>{if(!dialog.open&&draft)cancelDrawing()})
 zoomButton.onclick=()=>{
  if(zoom){focus(null);return}
  const {x,y,w,h}=crop
  focus({x:x-w*.12,y:y-h*.12,w:w*1.24,h:h*1.24})
 }
 document.getElementById('mapAll').onclick=()=>{
  draft=drag=cursor=null
  focus(null);update({x:0,y:0,w:data.w,h:data.h})
 }
 new ResizeObserver(()=>{base=null;draw()}).observe(canvas)
 return {
  isDrawing:()=>!!draft||!!drag,
  load(source,rect){
   data=source;draft=cursor=drag=zoom=base=null;zoomButton.textContent='선택 확대'
   update(rect.ring?{...rect,shape:rect.shape||'polygon'}:rect)
  },
  overlay(omitted,points){skipped=omitted;locations=points;active=-1;draw()},
  highlight(index){active=index;draw()}
 }
}

// Quick massing study in the same 45 degree view as a newly opened scene.
// Use actual placement bounds, without generating hundreds of facade SVGs.
function preview(canvas,objects,shapes,scene,parkPlan){
 if(!canvas.clientWidth||!canvas.clientHeight)return
 const {w,h,pen}=surface(canvas)
 if(!objects.length&&!shapes?.length&&!parkPlan)return
 const project=([x,y],z)=>[(x-y)*.8660254,(x+y)*.5-z]
 const style=scene.style,fill=scene.ink?.fill
 const asphalt=fill||style.roadFill,wall=fill||style.buildingFill,roof=fill||style.roofFill
 const gone=window.AtlasMapRoom.replaced(shapes,objects),items=(shapes||[]).filter(s=>!gone.has(s)).map(shape=>{
  const height=shape.kind==='building'?window.AtlasMapArt.height(shape):0
  const base=shape.points.map(p=>project(p,0))
  return {depth:height?Math.max(...base.map(p=>p[1])):-Infinity,base,height,shape,
   roof:shape.points.map(p=>project(p,height))}
 }).concat(objects.map(o=>{
  const base=window.AtlasConstraints.footprint(o)
  const height=o.code==='road.straight'?0:o.options.floors*3100||window.ATLAS.items[o.code].design.dimensions[2]
  const plan=base.map(p=>project(p,0))
  return {depth:height?Math.max(...plan.map(p=>p[1])):-Infinity,base:plan,roof:base.map(p=>project(p,height)),height,
   tree:window.AtlasAvenue.isTree(o.code)&&project(o.position,height*.65)}
 }))
 const points=items.flatMap(i=>i.base.concat(i.roof))
 if(parkPlan){
  for(const {points:ps} of [...parkPlan.areas,...parkPlan.paths])for(const p of ps)points.push(project(p,0))
  for(const p of parkPlan.entrances)points.push(project(p,0))
 }
 const box=window.AtlasMapLayout.envelope(points)
 const s=Math.min((w-22)/Math.max(1,box.w),(h-20)/Math.max(1,box.h))
 pen.translate(w/2,h/2);pen.scale(s,s);pen.translate(-box.x,-box.y)
 if(parkPlan){
  pen.save()
  pen.transform(.8660254,.5,-.8660254,.5,0,0)
  land(pen,parkPlan,s)
  pen.lineJoin=pen.lineCap='round'
  for(const p of parkPlan.paths){
   path(pen,p.points)
   pen.lineWidth=Math.max(1.6/s,p.widthMm+.8/s)
   pen.strokeStyle='#958464';pen.stroke()
   pen.lineWidth=Math.max(.8/s,p.widthMm)
   pen.strokeStyle=AtlasParks.pathColor(p);pen.stroke()
  }
  for(const [x,y] of parkPlan.entrances){
   pen.beginPath();pen.arc(x,y,2/s,0,Math.PI*2)
   pen.fillStyle='#1b755f';pen.fill()
  }
  pen.restore()
 }
 function face(points,color,stroke=true){
  path(pen,points);pen.closePath();pen.fillStyle=color;pen.fill()
  if(stroke){pen.strokeStyle=style.outerStroke;pen.lineWidth=.6/s;pen.stroke()}
 }
 if(shapes)for(const {p,arc} of AtlasMapJoins.cached(shapes).corners)
  face([p,...arc].map(point=>project(point,0)),asphalt,false)
 for(const {height,base:b,roof:r,shape,tree} of items.sort((a,b)=>a.depth-b.depth)){
  if(tree){
   pen.beginPath();pen.arc(...tree,Math.max(1/s,height*.3),0,Math.PI*2)
   pen.fillStyle='#528560';pen.fill()
   continue
  }
  if(!height){
   if(!shape){face(b,asphalt,false);continue}
   pen.save()
   pen.transform(.8660254,.5,-.8660254,.5,0,0)
   path(pen,shape.points)
   pen.lineJoin=pen.lineCap='round';pen.strokeStyle=asphalt;pen.lineWidth=shape.widthMm
   pen.stroke();pen.restore()
   continue
  }
  for(let i=0,j=b.length-1;i<b.length;j=i++){
   if(b[j][0]>b[i][0])face([b[j],b[i],r[i],r[j]],wall)
  }
  face(r,roof)
 }
}
return {attach,preview}
})()
