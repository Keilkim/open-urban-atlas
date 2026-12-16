// Edit map vertices in world coordinates. The camera only projects handles.
// An in-progress drag paints a guide; one release adds one history entry.
window.AtlasMapTools=(()=>{
'use strict'
const $=id=>document.getElementById(id)
function attach({current,ready,commit,done,project,scale,tip,focus,focusAsset,position,place,readout,styles,aimMap}){
 const bar=$('objectTools'),panel=$('inspector'),layer=$('highlight'),H=AtlasHandles
 let points=false,open=false
 let index=-1,point=null,plan,hits=[],cursor=0,checks,assets=[],assetCursor=0
 function sync(){
  const {mapShapes,objects}=current()
  if(plan!==mapShapes){
   plan=mapShapes
   checks=plan?.length?AtlasMapContacts.prepare(plan):null
   hits=checks?.buildings||[]
   cursor=0
   $('mapOverlap').hidden=!hits.length
   $('mapOverlap').textContent='길과 겹친 건물 '+hits.length+'동 ↗'
  }
  // Native object positions can change in place without changing the map.
  const next=checks?.assets(objects)||[]
  if(next.length!==assets.length||next.some((a,i)=>a.id!==assets[i].id))assetCursor=0
  assets=next
  $('mapCheckAssets').hidden=!assets.length
  $('mapCheckAssets').textContent='에셋 '+assets.length+'개 점검 ↗'
 }
 $('mapCheckAssets').onclick=()=>{
  if(!ready()||!assets.length)return
  const hit=assets[assetCursor++%assets.length]
  done()
  focusAsset(hit.id,hit.issue)
 }
 $('mapOverlap').onclick=()=>{
  if(!ready()||!hits.length)return
  const target=hits[cursor++%hits.length]
  done()
  index=target.index
  focus(index)
  mark()
  tip('주황색이 도로 폭입니다. 건물을 옮기거나 길을 선택해 폭을 조절하세요.')
 }
 const selected=()=>current().mapShapes?.[index]
 function clear(){
  if(index===-1)return
  index=-1;point=null;open=points=false
  layer.replaceChildren()
  bar.classList.remove('mapSelection')
  $('mapPoints').hidden=$('mapRemovePoint').hidden=bar.hidden=true
  panel.hidden=true
  panel.classList.remove('mapInspector','inkPanel')
  $('paint').setAttribute('aria-pressed','false')
 }
 function update(next){
  const shape=next[index]
  if(point!=null&&point>=shape?.points.length)point=null
  commit(next)
  if(shape)inspect()
 }
 function edit(op){
  if(!ready()||!selected())return
  try{
   const next=AtlasMapEdits.modify(current().mapShapes,index,op)
   if(op.type==='delete')clear()
   if(op.type==='duplicate'){index=next.length-1;point=null;open=points=false}
   if(op.type==='remove')point=null
   update(next)
   if(op.type==='delete')tip('삭제했습니다. 실행 취소로 복원할 수 있어요.')
  }catch(err){tip(err.message);inspect();mark()}
 }
 const metres=v=>Number((v/1000).toFixed(3))+' m'
 const degrees=v=>Number(v.toFixed(3))%360
 const label=(shape,f)=>shape.kind==='road'?'폭 '+metres(f.widthMm):shape.floors+'층'
 function controls(shape,grips){
  const road=shape.kind==='road'
  const shared=road&&point!=null&&current().mapShapes.some((s,i)=>i!==index&&s.kind==='road'&&
   s.points.some(([x,y])=>x===shape.points[point]?.[0]&&y===shape.points[point]?.[1]))
  bar.hidden=false
  bar.classList.remove('partial')
  bar.classList.add('mapSelection')
  for(const id of ['partTools','addDetail','junctionTools','splitGround','restorePart','editCompound']){
   const el=$(id)
   if(el)el.hidden=true
  }
  $('mapPoints').hidden=$('turnObject').hidden=$('groundMode').hidden=false
  $('mapPoints').setAttribute('aria-pressed',String(points))
  $('mapPoints').textContent=points?'크기 조절':'점 편집'
  $('mapRemovePoint').hidden=!points||point==null||shape.points.length<=(road?2:3)
  $('mapRemovePoint').textContent=shared?'연결 끊고 점 삭제':'점 삭제'
  $('groundMode').innerHTML='<span id="mapMeasure">'+label(shape,AtlasMapEdits.frame(shape))+'</span>'
  $('groundMode').title='치수와 각도 조절'
  $('toggleProperties').setAttribute('aria-pressed',String(open))
  position(index,grips,open)
 }
 function properties(show=!open){
  if(!ready())return
  open=show
  inspect();mark()
 }
 function inspect(){
  if(!selected())return
  $('paint').setAttribute('aria-pressed','false')
  panel.classList.remove('inkPanel')
  panel.hidden=!open
  if(!open)return
  const shape=selected(),f=AtlasMapEdits.frame(shape)
  const road=shape.kind==='road',code=AtlasMapPresets.code(shape)
  const name=ATLAS.items[code].nameKo
  const keep=panel.dataset.editing===shape.assetId?panel.scrollTop:0
  panel.dataset.editing=shape.assetId
  panel.dataset.code=code
  panel.classList.add('mapInspector')
  const field=(k,label,step=false)=>{
   const floors=k==='floors',v=floors?shape.floors:f[k]/1000
   const min=floors?1:road&&k==='widthMm'?1.2:.001
   const max=floors?24:road&&k==='widthMm'?19.2:20000
   const input='<input class="lotNumber" type="number" id="map-'+k+'" data-dimension="'+k+
    '" min="'+min+'" max="'+max+'" step="'+(floors?1:.001)+'" value="'+v+'">'
   return '<div class="row"><label for="map-'+k+'">'+label+(floors?'':' (m)')+'</label>'+
    (step?'<div class="numberGroup"><button id="mapLess" aria-label="'+label+' 줄이기">−</button>'+input+
     '<button id="mapMore" aria-label="'+label+' 늘리기">＋</button></div>':input)+'</div>'
  }
  const row=(title,id)=>'<label class="row">'+title+'<select id="'+id+'"></select></label>'
  panel.innerHTML='<div class="row"><h2></h2><button class="sq" id="exitInspect" aria-label="닫기">'+AtlasInterface.icon('close')+
   '</button></div><small>'+code+'</small><div class="lotForm mapDims">'+
   (road?row('폭 선택','mapRoadLabel')+field('widthMm','차도 폭',true)+field('lengthMm','길이')+
    row('도로 기능','mapRoadClass')+row('가장자리 선','mapEdges')+
    '<label class="row">중앙선<input type="checkbox" id="mapCenterLine"></label>':
    row('건물 종류','mapStyle')+field('widthMm','정면 폭')+field('depthMm','깊이')+field('floors','층수',true))+
   '</div><div class="mapBearing"><label class="row">회전 각도 (°)<input class="lotNumber" type="number" id="mapAngleInput" step="any" value="'+degrees(f.angle)+'"></label>'+
   '<div class="row"><button id="mapTurnLeft">−5°</button><button id="mapOriginalAngle" title="처음 각도 '+degrees(shape.sourceAngleDeg)+'°로 돌리기">원래 각도</button><button id="mapTurnRight">+5°</button></div></div>'+
   '<button id="objectPaint" class="wide">채움과 선</button><div class="row"><button id="copy">복제</button><button class="delete" id="remove">삭제</button></div>'
  panel.querySelector('h2').textContent=name
  panel.scrollTop=keep
  $('exitInspect').onclick=()=>properties(false)
  $('objectPaint').onclick=()=>styles(true)
  $('remove').onclick=()=>edit({type:'delete'})
  $('copy').onclick=()=>aimMap(true)
  const turn=degrees=>edit({type:'rotate',degrees})
  $('mapTurnLeft').onclick=()=>turn(-5)
  $('mapTurnRight').onclick=()=>turn(5)
  $('mapOriginalAngle').onclick=()=>turn(shape.sourceAngleDeg-f.angle)
  $('mapAngleInput').onchange=e=>turn(e.target.valueAsNumber-f.angle)
  for(const input of panel.querySelectorAll('input[type=number]')){
   input.onkeydown=e=>{if(e.key==='Enter')input.blur()}
   if(input.dataset.dimension)input.onchange=()=>{
    const key=input.dataset.dimension
    const n=key==='floors'?input.valueAsNumber:Math.round(input.valueAsNumber*1000)
    edit({type:'resize',[key]:n})
   }
  }
  $('mapLess').disabled=road?shape.widthMm<=1200:shape.floors<=1
  $('mapMore').disabled=road?shape.widthMm>=19200:shape.floors>=24
  $('mapLess').onclick=()=>step(-1)
  $('mapMore').onclick=()=>step(1)
  const select=(id,values,initial,change)=>{
   const el=$(id)
   for(const [v,label] of values)el.add(new Option(label,v))
   el.value=initial
   el.onchange=()=>change(el.value)
  }
  if(road){
   const widths=new Set([1200,4000,...AtlasGround.allowed('road.straight','roadWidthMm'),shape.widthMm])
   select('mapRoadLabel',[...widths].sort((a,b)=>a-b).map(v=>[v,metres(v)+' · '+AtlasStriping.roadType(v)]),
    shape.widthMm,v=>edit({type:'resize',widthMm:Number(v)}))
   select('mapRoadClass',Object.entries(AtlasRoadJoins.classes).map(([k,[name,r]])=>[k,name+' · R '+r/1000+' m']),
    shape.roadClass||'local',roadClass=>edit({type:'set',roadClass}))
   select('mapEdges',[['both','양쪽'],['left','왼쪽'],['right','오른쪽'],['none','없음']],
    shape.edgeLines||(shape.widthMm<6000?'none':'both'),edgeLines=>edit({type:'set',edgeLines}))
   $('mapCenterLine').checked=shape.centerLine!==false&&shape.widthMm>=6000
   $('mapCenterLine').disabled=shape.widthMm<6000
   $('mapCenterLine').onchange=e=>edit({type:'set',centerLine:e.target.checked})
  }else{
   select('mapStyle',[['house','주택'],['villa','필로티 빌라'],['retail','가로 상가'],['office','업무용 빌딩'],
    ['officetel','오피스텔'],['apartment','아파트 동']],shape.style,style=>edit({type:'set',style}))
  }
 }
 function axes(shape){
  const f=AtlasMapEdits.frame(shape),theta=f.angle*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta)
  const horizontal=[c,s],vertical=[-s,c],common={centered:true,step:100,min:100,max:20000000}
  return shape.kind==='road'?[
   {...common,key:'lengthMm',label:'길이',length:f.lengthMm,axis:0,direction:horizontal},
   {...common,key:'roadWidthMm',label:'차도 폭',length:f.widthMm,axis:1,direction:vertical,min:1200,max:19200}
  ]:[
   {...common,key:'widthMm',label:'정면 폭',length:f.widthMm,axis:0,direction:horizontal},
   {...common,key:'depthMm',label:'깊이',length:f.depthMm,axis:1,direction:vertical},
   {key:'floors',label:'층수',length:AtlasMapArt.height(shape),axis:2,extra:true,min:1,max:24,
    step:AtlasMapArt.height({...shape,floors:2})-AtlasMapArt.height({...shape,floors:1})}
  ]
 }
 function resizeControls(shape,grips){
  const item=AtlasMapPresets.placement(shape)
  return axes(shape).map(info=>H.draw(item,info,current().view,scale(),project,grips,place)).join('')
 }
 function guide(shape,interactive=true,accent='#0665ce'){
  const road=shape.kind==='road',s=scale(),z=road?0:AtlasMapArt.height(shape)
  const projectAt=h=>shape.points.map(([x,y])=>project([x,y,h],current().view))
  const vertices=projectAt(z)
  const line=points=>'M'+points.map(p=>p.join(' ')).join('L')+(road?'':'Z')
  let result='<path d="'+line(vertices)+'" stroke="'+accent+'" stroke-width="'+2/s+'" fill="'+
   (road?'none':accent)+'" fill-opacity=".14"/>'
  if(!road){
   const floor=projectAt(0)
   result+='<path d="'+line(floor)+floor.map((p,i)=>'M'+p.join(' ')+'L'+vertices[i].join(' ')).join('')+
    '" fill="none" stroke="'+accent+'" stroke-dasharray="'+3/s+' '+3/s+'" stroke-width="'+1.3/s+'"/>'
  }
  if(!interactive)return result
  for(let i=0;i<vertices.length;i++){
   const [x,y]=vertices[i],[u,v]=vertices[(i+1)%vertices.length]
   if((!road||i+1<vertices.length)&&Math.hypot(u-x,v-y)*s>46){
    result+='<g data-map-edge="'+i+'" transform="translate('+(x+u)/2+' '+(y+v)/2+') scale('+1/s+')" pointer-events="all">'+
     '<circle r="8" fill="white" stroke="#177967" stroke-width="1.5"/><path d="M-4 0h8M0-4v8" stroke="#177967" stroke-width="1.5"/></g>'
   }
   result+='<circle data-map-vertex="'+i+'" cx="'+x+'" cy="'+y+'" r="'+(point===i?7:5.5)/s+
    '" fill="'+(point===i?accent:'white')+'" stroke="'+(point===i?'white':accent)+'" stroke-width="'+2/s+'" pointer-events="all"/>'
  }
  return result
 }
 function mark(){
  const shape=selected()
  if(!shape)return false
  const hit=hits.find(h=>h.index===index)
  let warning=''
  if(hit){
   const road=plan[hit.road],view=current().view
   const matrix=[...project([1,0,0],view),...project([0,1,0],view),0,0]
   warning='<path transform="matrix('+matrix.join(' ')+')" d="M'+road.points.map(p=>p.join(' ')).join('L')+
    '" fill="none" stroke="#e85c0c" stroke-opacity=".45" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+road.widthMm+'"/>'
  }
  const grips=points?shape.points.map(([x,y])=>project([x,y,AtlasMapArt.height(shape)],current().view)):[]
  layer.innerHTML=warning+guide(shape,points)+(points?'':resizeControls(shape,grips))
  controls(shape,grips)
  return true
 }
 function hit(e,id,precise){
  if(selected()){
   const grip=e.target.closest('[data-grip]')
   if(grip)return {index,grip:grip.dataset.grip,side:Number(grip.dataset.side)}
   const handles='[data-map-vertex],[data-map-edge]'
   const handle=precise?.closest(handles)||e.target.closest(handles)
   if(handle){
    const {mapVertex,mapEdge}=handle.dataset
    return mapVertex==null?{index,edge:Number(mapEdge)}:{index,vertex:Number(mapVertex)}
   }
  }
  if(id?.startsWith('mapshape/'))return {index:Number(id.slice(9))}
 }
 function start(hit,pos,event){
  index=hit.index
  const shape=selected()
  point=hit.vertex??null
  const plan=current().mapShapes
  let before=plan
  if(hit.edge!=null){
   try{
    before=AtlasMapEdits.modify(plan,index,{type:'insert',edge:hit.edge})
    point=hit.edge+1
   }catch(err){tip(err.message);return {pos,before:plan,blocked:true}}
  }
  const info=hit.grip&&axes(shape).find(a=>a.key===hit.grip)
  if(info)readout(event,H.label(AtlasMapPresets.placement(shape),info))
  if(!points)tip(shape.kind==='road'?'초록 길이 · 파랑 차도 폭 · 점 편집으로 굽은 길 조절':
   '초록 정면 폭 · 파랑 깊이 · 주황 층수 · 점 편집으로 윤곽 조절')
  return {pos,before,vertex:point,inserted:before!==plan,info,side:hit.side,start:[event.clientX,event.clientY]}
 }
 function resize(state,e){
  const {info,side,start,before}=state
  const item=AtlasMapPresets.placement(before[index])
  const dx=e.clientX-start[0],dy=e.clientY-start[1]
  let travel=-dy/scale()
  if(info.direction){
   const [u,v]=project([...info.direction,0],current().view)
   travel=(dx*u+dy*v)/(scale()*(u*u+v*v))
  }
  const result=H.resized(item,info,side,travel,dy)
  const key=info.key==='roadWidthMm'?'widthMm':info.key,value=result.options[info.key]
  readout(e,info.label+' '+(key==='floors'?value+'층':metres(value)))
  return {type:'resize',[key]:value}
 }
 function preview(next,before,active){
  const shape=next[active]
  const road=shape.kind==='road'
  let footprint=''
  if(road){
   const matrix=[...project([1,0,0],current().view),...project([0,1,0],current().view),0,0]
   footprint='<path transform="matrix('+matrix.join(' ')+')" d="M'+shape.points.map(p=>p.join(' ')).join('L')+
    '" fill="none" stroke="#147668" stroke-opacity=".24" stroke-width="'+shape.widthMm+'" stroke-linejoin="round" stroke-linecap="round"/>'
  }
  return footprint+next.map((s,i)=>i===active?guide(s,false):s!==before[i]?guide(s,false,'#188575'):'').join('')
 }
 function drag(state,pos,step,finish,moved,event){
  if(state.blocked)return
  const {before,vertex,info}=state
  let next=before
  if(moved){
   const amount=(v,i)=>Math.round((v-state.pos[i])/(step||1))*(step||1)
   try{
    next=AtlasMapEdits.modify(before,index,info?resize(state,event):{type:vertex==null?'move':'vertex',vertex,
     dx:amount(pos[0],0),dy:amount(pos[1],1)})
   }catch(err){
    layer.innerHTML=guide(before[index],false,'#b33a25')
    tip(err.message)
    if(finish&&state.inserted)point=null
    return
   }
  }
  if(finish){
   if(moved||state.inserted)update(next)
   return
  }
  if(moved)layer.innerHTML=preview(next,before,index)
 }
 function aim(pos,step,duplicate){
  if(!selected())return
  const {x,y}=AtlasMapEdits.frame(selected()),plan=current().mapShapes
  const amount=v=>Math.round(v/(step||1))*(step||1)
  const op={type:duplicate?'duplicate':'move',dx:amount(pos[0]-x),dy:amount(pos[1]-y)}
  try{
   const next=AtlasMapEdits.modify(plan,index,op)
   $('snapGuide').innerHTML=preview(next,plan,duplicate?next.length-1:index)
   return op
  }catch(err){$('snapGuide').replaceChildren();tip(err.message)}
 }
 function step(direction){
  const shape=selected()
  if(shape.kind==='road'){
   const widthMm=Math.max(1200,Math.min(19200,shape.widthMm+direction*200))
   edit({type:'resize',widthMm})
  }else edit({type:'resize',floors:shape.floors+direction})
 }
 $('mapPoints').onclick=()=>{
  if(!ready()||!selected())return
  points=!points;point=null
  properties(false)
  if(points)tip('파란 점을 끌어 모양을 바꾸세요. ＋로 점을 추가하고 이어진 길은 함께 움직여요.')
 }
 $('mapRemovePoint').onclick=()=>edit({type:'remove',vertex:point})
 return {mark,clear,hit,start,drag,selected,edit,sync,inspect,properties,aim,owns:hit=>hit.index===index}
}
return {attach}
})()
