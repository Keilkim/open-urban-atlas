// Edit map vertices in world coordinates. The camera only projects handles.
// An in-progress drag paints a guide; one release adds one history entry.
window.AtlasMapTools=(()=>{
'use strict'
const $=id=>document.getElementById(id)
function attach({current,ready,commit,done,project,flatProject=project,scale,tip,focus,focusAsset,position,place,readout,styles,aimMap,fill}){
 const bar=$('objectTools'),panel=$('inspector'),layer=$('highlight'),H=AtlasHandles
 const F=AtlasMapFittings
 let points=false,open=false,part=null,anchor
 const fitting=()=>part==null?null:F.get(selected(),part)
 const activeCode=()=>part==null?AtlasMapPresets.code(selected()):F.code(part,selected())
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
  tip(target.side?'강조된 보도가 건물과 겹칩니다. 보도 폭이나 건물 위치를 조절하세요.':
   '주황색이 도로 폭입니다. 건물을 옮기거나 길을 선택해 폭을 조절하세요.')
 }
 const selected=()=>current().mapShapes?.[index]
 function clear(){
  if(index===-1)return
  index=-1;point=part=null;open=points=false
  $('moveHere').hidden=false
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
   if(part!=null){
    if(op.type==='delete')return removeFitting()
    if(op.type==='rotate'){tip('길에 붙인 에셋은 도로를 따라 회전합니다.');return}
   }
   const next=AtlasMapEdits.modify(current().mapShapes,index,op)
   if(op.type==='duplicate'&&next.some(s=>s.crossings?.length))F.check(next)
   if(op.type==='delete')clear()
   if(op.type==='duplicate'){index=next.length-1;point=null;open=points=false}
   if(op.type==='remove')point=null
   update(next)
   if(op.type==='delete')tip('삭제했습니다. 실행 취소로 복원할 수 있어요.')
  }catch(err){tip(err.message);inspect();mark()}
 }
 const metres=v=>Number((v/1000).toFixed(3))+' m'
 const degrees=v=>Number(v.toFixed(3))%360
 const label=(shape,f)=>shape.kind==='site'?'대지 '+degrees(f.angle)+'°':shape.kind==='road'?'폭 '+metres(f.widthMm):shape.floors+'층'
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
  $('addDetail').hidden=!road||part!=null||points
  $('groundMode').hidden=false
  $('mapPoints').hidden=$('turnObject').hidden=$('moveHere').hidden=part!=null
  $('mapPoints').setAttribute('aria-pressed',String(points))
  $('mapPoints').textContent=points?'크기 조절':'점 편집'
  $('mapRemovePoint').hidden=!points||point==null||shape.points.length<=(road?2:3)
  $('mapRemovePoint').textContent=shared?'연결 끊고 점 삭제':'점 삭제'
  const value=fitting()
  const measure=value?(F.isWalk(part)?'보도 '+metres(value.walkWidthMm):'횡단 '+metres(value.widthMm)):label(shape,AtlasMapEdits.frame(shape))
  $('groundMode').innerHTML='<span id="mapMeasure">'+measure+'</span>'
  $('groundMode').title='치수와 각도 조절'
  $('toggleProperties').setAttribute('aria-pressed',String(open))
  position(index,grips,open)
 }
 function properties(show=!open){
  if(!ready())return
  open=show
  inspect();mark()
 }
 function selectPart(key,pos){
  const road=selected()
  part=key;point=null;points=false;open=true
  if(part!=null)anchor=F.isWalk(part)?pos||F.station(road,.5):F.station(road,fitting().at)
  inspect();mark()
 }
 function placeSite({index:i,shape,issue,bounds}){
  if(issue){tip(issue);return}
  try{
   if(i==null){
    const plan=current().mapShapes
    i=plan.length
    commit(plan.concat(AtlasMapShapes.read([shape])),bounds)
   }
   done()
   index=i
   selectPart(null)
   tip(shape.seed?'도로 안쪽을 채웠어요. 손잡이를 끌면 대지 경계를 직접 바꿀 수 있어요.':'대지 바닥을 선택했어요. 손잡이로 폭과 깊이를 바꿀 수 있어요.')
  }catch(err){tip(err.message)}
 }
 function placePart({index:i,key,value,issue},pos){
  if(issue){tip(issue);return}
  const road=current().mapShapes[i]
  try{
   if(!F.get(road,key)){
    if(F.isWalk(key)&&!AtlasMapWalkArt.footprints(current().mapShapes,i,key,value).length){
     tip('맞닿은 교차로 사이에 보도를 놓을 공간이 없습니다. 다른 길을 선택하세요.')
     return
    }
    const next=AtlasMapEdits.modify(current().mapShapes,i,F.change(road,key,value))
    commit(next)
   }
   done()
   index=i
   selectPart(key,pos)
   if(hits.some(h=>h.road===i&&h.side===key))tip('보도가 건물과 겹쳐요. 보도 폭을 줄이거나 겹친 건물을 확인하세요.')
   else tip(F.isWalk(key)?'파란 손잡이를 바깥으로 끌면 보도가 넓어져요. 주황 손잡이로 턱 높이를 조절하세요.':'횡단보도를 끌어 위치를 옮기거나 초록 손잡이로 폭을 바꾸세요.')
  }catch(err){tip(err.message)}
 }
 function removeFitting(){
  const op=F.change(selected(),part,null)
  part=null
  edit(op)
  tip('선택한 부분만 지웠어요. 도로는 그대로입니다.')
 }
 function inspectFitting(){
  const value=fitting(),walk=F.isWalk(part),code=activeCode(),G=AtlasGround
  const widths=G.walkWidth
  const width=walk?value.walkWidthMm:value.widthMm
  const options=(list,current,format)=>list.map(v=>'<option value="'+v+'"'+(v===current?' selected':'')+'>'+format(v)+'</option>').join('')
  const height=n=>n?'턱 '+n/10+' cm':'평면'
  const dims=walk?'<div class="row"><label for="mapWalkWidth">보도 폭 (m)</label><input type="number" class="lotNumber" id="mapWalkWidth" min="'+widths.min/1000+'" max="'+widths.max/1000+'" step="'+widths.step/1000+'" value="'+width/1000+'"></div>'+
   '<label class="row">높이<select id="mapWalkHeight">'+options(G.allowed(code,'walkHeightMm'),value.walkHeightMm,height)+'</select></label>':
   '<label class="row">횡단 폭<select id="mapCrossWidth">'+options(Recipes.widthsFor(code),width,metres)+'</select></label>'+
    (value.assembly?'<label class="row">신호기 포함<input type="checkbox" id="mapSignals" '+(value.signals!==false?'checked':'')+'></label>'+
     (!selected().walks?'<small>보도를 붙이면 그쪽에 신호기와 점자블록을 설치합니다.</small>':''):'')
  panel.classList.add('mapInspector')
  panel.dataset.code=code
  panel.innerHTML='<div class="row"><h2>'+(walk?F.sideName(part)+' 보도블록':value.assembly?'횡단보도 세트':'횡단보도 단품')+'</h2><button class="sq" id="exitInspect" aria-label="닫기">'+AtlasInterface.icon('close')+
   '</button></div><small>'+code+'</small><div class="lotForm mapDims">'+dims+'</div>'+
   '<button id="objectPaint" class="wide">채움과 선</button><div class="row"><button id="mapParent">차도 선택</button><button class="delete" id="remove">삭제</button></div>'
  const set=patch=>edit(F.change(selected(),part,{...value,...patch}))
  if(walk){
   const input=$('mapWalkWidth')
   input.onchange=()=>set({walkWidthMm:Math.round(input.valueAsNumber*1000)})
   input.onkeydown=e=>{if(e.key==='Enter')input.blur()}
   $('mapWalkHeight').onchange=e=>set({walkHeightMm:Number(e.target.value)})
  }else $('mapCrossWidth').onchange=e=>set({widthMm:Number(e.target.value)})
  if(value.assembly)$('mapSignals').onchange=e=>set({signals:e.target.checked})
  $('exitInspect').onclick=()=>properties(false)
  $('mapParent').onclick=()=>selectPart(null)
  $('objectPaint').onclick=()=>styles(true)
  $('remove').onclick=()=>edit({type:'delete'})
 }
 function inspect(){
  if(!selected())return
  $('paint').setAttribute('aria-pressed','false')
  panel.classList.remove('inkPanel')
  panel.hidden=!open
  if(!open)return
  if(part!=null)return inspectFitting()
  const shape=selected(),f=AtlasMapEdits.frame(shape)
  const road=shape.kind==='road',site=shape.kind==='site',code=AtlasMapPresets.code(shape)
  const name=ATLAS.items[code].nameKo
  const same=panel.dataset.editing===shape.assetId,keep=same?panel.scrollTop:0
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
    '<div class="row mapBanks">보도블록<button id="mapWalkLeft"></button><button id="mapWalkRight"></button></div>'+
    row('도로 기능','mapRoadClass')+row('가장자리 선','mapEdges')+
    '<label class="row">중앙선<input type="checkbox" id="mapCenterLine"></label>':
    site?field('widthMm','폭')+field('depthMm','깊이')+row('대지 높이','mapSiteHeight')+
     '<small>'+(shape.seed?'도로 경계에 연결됨 · 크기나 윤곽을 바꾸면 직접 편집한 모양을 유지해요.':'직접 편집한 경계')+'</small>'+
     '<button id="mapBanks" class="wide">안쪽 보도 깔기</button>':
    row('건물 종류','mapStyle')+field('widthMm','정면 폭')+field('depthMm','깊이')+field('floors','층수',true))+
   '</div><div class="mapBearing"><label class="row">회전 각도 (°)<input class="lotNumber" type="number" id="mapAngleInput" step="any" value="'+degrees(f.angle)+'"></label>'+
   '<div class="row"><button id="mapTurnLeft">−5°</button><button id="mapOriginalAngle" title="처음 각도 '+degrees(shape.sourceAngleDeg)+'°로 돌리기">원래 각도</button><button id="mapTurnRight">+5°</button></div></div>'+
   (site?'':'<button id="mapFill" class="wide">안쪽 대지 채우기</button>')+
   '<button id="objectPaint" class="wide">채움과 선</button><div class="row"><button id="copy">복제</button><button class="delete" id="remove">삭제</button></div>'
  panel.querySelector('h2').textContent=site?'대지 바닥':name
  if(!site)$('mapFill').onclick=fill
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
  if(!site){
   $('mapLess').disabled=road?shape.widthMm<=1200:shape.floors<=1
   $('mapMore').disabled=road?shape.widthMm>=19200:shape.floors>=24
   $('mapLess').onclick=()=>step(-1)
   $('mapMore').onclick=()=>step(1)
  }
  const select=(id,values,initial,change)=>{
   const el=$(id)
   for(const [v,label] of values)el.add(new Option(label,v))
   el.value=initial
   el.onchange=()=>change(el.value)
  }
  if(road){
   for(const side of ['left','right']){
    const button=$(side==='left'?'mapWalkLeft':'mapWalkRight'),walk=shape.walks?.[side]
    button.textContent=F.sideName(side)+(walk?' '+metres(walk.walkWidthMm):' ＋')
    button.title=F.sideName(side)+' 보도블록 '+(walk?'편집':'추가')
    button.onclick=()=>placePart({index,key:side,value:walk||{walkWidthMm:3000,walkHeightMm:AtlasGround.defaults.walkHeightMm}})
   }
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
  }else if(site){
   select('mapSiteHeight',AtlasGround.allowed(code,'walkHeightMm').map(v=>[v,v?v+' mm':'평면']),shape.walkHeightMm,
    v=>edit({type:'set',walkHeightMm:Number(v)}))
   const plan=current().mapShapes
   const banks=AtlasMapBlocks.banks(plan,shape).filter(({index,key})=>!plan[index].walks?.[key])
   $('mapBanks').hidden=!banks.length
   $('mapBanks').onclick=()=>{
    if(!ready())return
    try{
     let next=plan
     for(const {index:i,key} of banks){
      const walk={walkWidthMm:3000,walkHeightMm:shape.walkHeightMm}
      if(AtlasMapWalkArt.footprints(plan,i,key,walk).length)
       next=AtlasMapEdits.modify(next,i,F.change(next[i],key,walk))
     }
     if(next===plan){tip('안쪽에 보도를 놓을 공간이 없어요.');return}
     update(next)
     tip('대지 안쪽에 보도를 깔았어요. 길을 선택해 보도 폭을 바꿀 수 있어요.')
    }catch(err){tip(err.message)}
   }
  }else{
   select('mapStyle',[['house','주택'],['villa','필로티 빌라'],['retail','가로 상가'],['office','업무용 빌딩'],
    ['officetel','오피스텔'],['apartment','아파트 동']],shape.style,style=>edit({type:'set',style}))
  }
  if(!same||keep)panel.scrollTop=keep
 }
 function axes(shape){
  const f=AtlasMapEdits.frame(shape),theta=f.angle*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta)
  const horizontal=[c,s],vertical=[-s,c],common={centered:true,step:100,min:100,max:20000000}
  if(shape.kind==='site')return [
   {...common,key:'widthMm',label:'폭',length:f.widthMm,axis:0,direction:horizontal},
   {...common,key:'depthMm',label:'깊이',length:f.depthMm,axis:1,direction:vertical},
   {key:'walkHeightMm',label:'대지 높이',length:shape.walkHeightMm,axis:2,extra:true,
    values:AtlasGround.allowed('sidewalk.paving','walkHeightMm')}
  ]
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
 function shapeProject(shape){
  const {terrain,view}=current()
  if(!terrain||shape.kind!=='building')return project
  // Imported buildings rest on a level foundation, including their handles.
  const {z}=AtlasTerrain.foundation(terrain,shape.points,view)
  return ([x,y,h=0],v)=>flatProject([x,y,z+h],v)
 }
 function resizeControls(shape,grips,at){
  const item=AtlasMapPresets.placement(shape)
  return axes(shape).map(info=>H.draw(item,info,current().view,scale(),at,grips,place)).join('')
 }
 function guide(shape,interactive=true,accent='#0665ce',at=shapeProject(shape)){
  const road=shape.kind==='road',s=scale(),z=road?0:AtlasMapArt.height(shape)
  const projectAt=h=>shape.points.map(([x,y])=>at([x,y,h],current().view))
  const vertices=projectAt(z)
  const line=points=>'M'+points.map(p=>p.join(' ')).join('L')+(road?'':'Z')
  const holes=(shape.holes||[]).map(h=>line(h.map(([x,y])=>at([x,y,z],current().view)))).join('')
  let result='<path fill-rule="evenodd" d="'+line(vertices)+holes+'" stroke="'+accent+'" stroke-width="'+2/s+'" fill="'+
   (road||shape.kind==='site'?'none':accent)+'" fill-opacity=".14"/>'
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
 function fittingControls(item,axes,grips){
  const s=scale()
  // A vertical screen projection can put the height grip directly on
  // top of the width grip. Keep the width handle on the outer edge.
  function placeHandle(point,axis){
   const p=place(point,axis)
   if(axis===2){
    const near=grips.find(([x,y])=>Math.hypot(p[0]-x,p[1]-y)*s<30)
    if(near)return place([p[0]+(p[0]<near[0]?-32:32)/s,p[1]],axis)
   }
   return p
  }
  return axes.map(info=>H.draw(item,info,current().view,s,project,grips,placeHandle)).join('')
 }
 function roadGuide(road,color,opacity){
  const {terrain,view}=current()
  if(terrain)return '<path d="'+AtlasMapArt.roadGuide(road,terrain,view)+'" fill="'+color+'" fill-opacity="'+opacity+'"/>'
  const matrix=[...flatProject([1,0,0],view),...flatProject([0,1,0],view),0,0]
  return '<path transform="matrix('+matrix.join(' ')+')" d="M'+road.points.map(p=>p.join(' ')).join('L')+
   '" fill="none" stroke="'+color+'" stroke-opacity="'+opacity+'" stroke-linecap="round" stroke-linejoin="round" stroke-width="'+road.widthMm+'"/>'
 }
 function mark(){
  const shape=selected()
  if(!shape)return false
  const hit=hits.find(h=>h.index===index)
  let warning=''
  if(hit?.side){
   warning=F.preview(current(),{index:hit.road,key:hit.side,value:plan[hit.road].walks[hit.side]})
  }else if(hit){
   warning=roadGuide(plan[hit.road],'#e85c0c',.45)
  }
  const at=shapeProject(shape)
  const grips=points?shape.points.map(([x,y])=>at([x,y,AtlasMapArt.height(shape)],current().view)):[]
  if(part!=null){
   const {item,axes}=F.grips(shape,part,anchor,plan,index)
   layer.innerHTML=F.preview(current(),{index,key:part,value:fitting()})+
    fittingControls(item,axes,grips)
  }else layer.innerHTML=warning+guide(shape,points,undefined,at)+(points?'':resizeControls(shape,grips,at))
  controls(shape,grips)
  return true
 }
 function hit(e,id,precise){
  if(selected()){
   const grip=e.target.closest('[data-grip]')
   if(grip)return {index,part,grip:grip.dataset.grip,side:Number(grip.dataset.side)}
   const handles='[data-map-vertex],[data-map-edge]'
   const handle=precise?.closest(handles)||e.target.closest(handles)
   if(handle){
    const {mapVertex,mapEdge}=handle.dataset
    return mapVertex==null?{index,edge:Number(mapEdge)}:{index,vertex:Number(mapVertex)}
   }
  }
  const fit=(precise||e.target).closest('[data-map-walk],[data-map-crossing]')?.dataset
  if(fit?.mapWalk){
   // Pick the top of the walk. At a shallow pitch a kerb's full height
   // can otherwise move the selected station onto the next bend.
   const index=Number(fit.walkIndex),part=fit.mapWalk
   return {index,part,z:F.get(current().mapShapes[index],part).walkHeightMm}
  }
  if(id?.startsWith('mapshape/'))return {index:Number(id.slice(9)),part:fit?Number(fit.mapCrossing):null}
 }
 function start(hit,pos,event){
  index=hit.index
  const shape=selected()
  point=hit.vertex??null
  const plan=current().mapShapes
  if(hit.part!=null){
   if(!hit.grip)selectPart(hit.part,pos)
   const {item,axes}=F.grips(shape,part,anchor,plan,index)
   const info=axes.find(a=>a.key===hit.grip||!hit.grip&&a.fixedStart)
   return {pos,before:plan,info,item,side:hit.side??1,start:[event.clientX,event.clientY]}
  }
  let before=plan
  if(hit.edge!=null){
   try{
    before=AtlasMapEdits.modify(plan,index,{type:'insert',edge:hit.edge})
    point=hit.edge+1
   }catch(err){tip(err.message);return {pos,before:plan,blocked:true}}
  }
  const info=hit.grip&&axes(shape).find(a=>a.key===hit.grip)
  if(info)readout(event,H.label(AtlasMapPresets.placement(shape),info))
  if(!points)tip(shape.kind==='site'?'초록 폭 · 파랑 깊이 · 주황 높이 · 점 편집으로 경계 조절':shape.kind==='road'?'초록 길이 · 파랑 차도 폭 · 점 편집으로 굽은 길 조절':
   '초록 정면 폭 · 파랑 깊이 · 주황 층수 · 점 편집으로 윤곽 조절')
  return {pos,before,vertex:point,inserted:before!==plan,info,side:hit.side,start:[event.clientX,event.clientY]}
 }
 function resize(state,e){
  const {info,side,start,before}=state
  const item=state.item||AtlasMapPresets.placement(before[index])
  const dx=e.clientX-start[0],dy=e.clientY-start[1]
  let travel=-dy/(scale()*(globalThis.AtlasBearing?.h??1))
  const {view,terrain}=current()
  if(info.direction&&terrain&&before[index].kind!=='building'){
   travel=AtlasTerrain.gripTravel(terrain,view,item,info,side,dx/scale(),dy/scale())
  }else if(info.direction){
   const [u,v]=flatProject([...info.direction,0],view)
   travel=(dx*u+dy*v)/(scale()*(u*u+v*v))
  }
  const result=H.resized(item,info,side,travel,dy)
  if(state.item){
   if(!info.fixedStart)readout(e,H.label(result,{...info,length:result.options[info.key]}))
   return result.options
  }
  const key=info.key==='roadWidthMm'?'widthMm':info.key,value=result.options[info.key]
  readout(e,info.label+' '+(key==='floors'?value+'층':metres(value)))
  return {type:key==='walkHeightMm'?'set':'resize',[key]:value}
 }
 function preview(next,before,active){
  const shape=next[active]
  const footprint=shape.kind==='road'?roadGuide(shape,'#147668',.24):''
  return footprint+next.map((s,i)=>i===active?guide(s,false):s!==before[i]?guide(s,false,'#188575'):'').join('')
 }
 function drag(state,pos,step,finish,moved,event){
  if(state.blocked)return
  const {before,vertex,info}=state
  if(state.item){
   if(!moved)return
   const road=before[index],value={...state.item.options}
   if(info)Object.assign(value,resize(state,event))
   else value.at=F.nearest(road,pos).at
   if(info?.fixedStart){
    const {item}=state,initial=item.options.walkWidthMm
    let snapped=false
    if(step&&value.walkWidthMm>initial){
     const tolerance=Math.min(350,Math.max(100,5/scale()))
     const width=window.AtlasMapWalkJoins?.snap(before,index,part,value,item,info.direction,current().objects,tolerance)
     if(width!=null&&width>initial){value.walkWidthMm=width;snapped=true}
    }
    const width=value.walkWidthMm
    const message=H.label(item,{...info,length:width})+(snapped?' · 보도에 맞춤':'')
    readout(event,message)
    if(!finish){
     // Use the original kerb station throughout the drag. Increasing the
     // width shifts its midpoint by half the change, never the kerb.
     const [x,y,z]=item.position,[u,v]=info.direction,d=(width-initial)/2
     const grip={...item,options:value,position:[x+d*u,y+d*v,z]}
     layer.innerHTML=F.preview(current(),{index,key:part,value})+fittingControls(grip,[{...info,length:width}],[])
     return
    }
    if(width===info.max||snapped)tip(message)
    if(width===initial)return
   }
   if(value.assembly){
    const fitted=AtlasMapZebra.approach(road,value,AtlasMapJoins.cached(before),index,part)
    if(fitted)value.at=fitted.at
   }
   if(!F.isWalk(part)&&!AtlasMapZebra.fits(road,value,AtlasMapJoins.cached(before),index,part)){
    layer.innerHTML=AtlasMapZebra.preview(road,value,current().view,true,current().terrain)
    tip(F.blocked)
    return
   }
   if(!finish){layer.innerHTML=F.preview(current(),{index,key:part,value});return}
   if(!F.isWalk(part))anchor=F.station(road,value.at)
   try{update(AtlasMapEdits.modify(before,index,F.change(road,part,value)))}catch(err){tip(err.message)}
   return
  }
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
   if(moved||state.inserted){
    try{update(next)}catch(err){tip(err.message);if(state.inserted)point=null}
   }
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
 return {mark,clear,hit,start,drag,selected,edit,sync,inspect,properties,aim,placeSite,placePart,fitting,activeCode,
  owns:hit=>hit.index===index&&(hit.part??null)===part}
}
return {attach}
})()
