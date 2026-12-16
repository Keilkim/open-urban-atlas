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
 const zoomButton=document.getElementById('mapFocus')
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
  pen.beginPath();pen.rect(0,0,w,h);pen.rect(x,y,cw,ch)
  pen.fillStyle='rgba(39,61,86,.22)';pen.fill('evenodd')
  pen.save()
  pen.beginPath();pen.rect(x,y,cw,ch);pen.clip()
  pen.translate(left,top);pen.scale(s,s)
  pen.fillStyle='#f5b375'
  if(!drag)for(const b of skipped){path(pen,b.points);pen.fill()}
  pen.restore()
  pen.strokeStyle='#0064d6';pen.lineWidth=2;pen.strokeRect(x,y,cw,ch)
  for(const u of [x,x+cw])for(const v of [y,y+ch]){
   pen.fillStyle='white';pen.fillRect(u-4,v-4,8,8);pen.strokeRect(u-4,v-4,8,8)
  }
  pen.textAlign='center';pen.textBaseline='middle';pen.font='bold 11px system-ui'
  if(!drag)for(const i of [...locations.keys()].sort((a,b)=>Number(a===active)-Number(b===active))){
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
  crop.w=clamp(crop.w,1,data.w);crop.h=clamp(crop.h,1,data.h)
  crop.x=clamp(crop.x,0,data.w-crop.w);crop.y=clamp(crop.y,0,data.h-crop.h)
  if(commit&&zoom&&(crop.x<zoom.x||crop.y<zoom.y||crop.x+crop.w>zoom.x+zoom.w||crop.y+crop.h>zoom.y+zoom.h))focus(null)
  change(crop,commit)
  draw()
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
  if(e.button!==0||drag||!frame)return
  canvas.setPointerCapture(e.pointerId)
  const point=position(e)
  drag={id:e.pointerId,start:point,origin:point,previous:crop}
  const {x,y,w,h}=crop
  for(const i of [0,1])for(const j of [0,1])
   if(Math.hypot(point[0]-x-i*w,point[1]-y-j*h)*frame.scale<10)
    drag.origin=[x+(1-i)*w,y+(1-j)*h]
 }
 function select(e,commit){
  if(!drag||drag.id!==e.pointerId)return
  const {start,origin:[x,y],previous}=drag,[a,b]=position(e)
  if(commit)drag=null
  if(Math.hypot(a-start[0],b-start[1])*frame.scale<4){
   if(commit)update({...previous,x:a-previous.w/2,y:b-previous.h/2})
   return
  }
  update({x:Math.min(x,a),y:Math.min(y,b),w:Math.abs(a-x),h:Math.abs(b-y)},commit)
 }
 canvas.onpointermove=e=>select(e,false)
 canvas.onpointerup=e=>select(e,true)
 canvas.onlostpointercapture=()=>{
  if(!drag)return
  const {previous}=drag
  drag=null;update(previous)
 }
 canvas.onkeydown=e=>{
  const delta={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key]
  if(!delta||drag)return
  e.preventDefault()
  const dx=delta[0]*5,dy=delta[1]*5
  update(e.shiftKey?{...crop,w:crop.w+dx,h:crop.h+dy}:{...crop,x:crop.x+dx,y:crop.y+dy})
 }
 zoomButton.onclick=()=>{
  if(zoom){focus(null);return}
  const {x,y,w,h}=crop
  focus({x:x-w*.12,y:y-h*.12,w:w*1.24,h:h*1.24})
 }
 document.getElementById('mapAll').onclick=()=>{focus(null);update({x:0,y:0,w:data.w,h:data.h})}
 new ResizeObserver(()=>{base=null;draw()}).observe(canvas)
 return {
  load(source,rect){
   data=source;drag=null;zoom=null;base=null;zoomButton.textContent='선택 확대'
   update(rect)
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
 const items=(shapes||[]).map(shape=>{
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
