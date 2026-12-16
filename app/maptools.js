// Edit map vertices in world coordinates. The camera only projects handles.
// An in-progress drag paints a guide; one release adds one history entry.
window.AtlasMapTools=(()=>{
'use strict'
const $=id=>document.getElementById(id)
function attach({current,ready,commit,done,project,scale,tip,focus,focusAsset}){
 const bar=$('mapTools'),layer=$('highlight')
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
  if(index!==-1)layer.replaceChildren()
  index=-1;point=null;bar.hidden=true
 }
 function update(next){
  const shape=next[index]
  if(shape?.kind==='building'&&point!=null&&point>=shape.points.length)point=null
  commit(next)
 }
 function edit(op){
  if(!ready()||!selected())return
  try{
   const next=AtlasMapEdits.modify(current().mapShapes,index,op)
   if(op.type==='delete')clear()
   if(op.type==='remove')point=null
   update(next)
   if(op.type==='delete')tip('삭제했습니다. 실행 취소로 복원할 수 있어요.')
  }catch(err){tip(err.message);mark()}
 }
 function controls(shape){
  const road=shape.kind==='road'
  $('mapStyle').hidden=road
  if(!road)$('mapStyle').value=shape.style
  $('mapRoadLabel').hidden=!road
  $('mapRoadClass').hidden=!road
  if(road){
   $('mapRoadClass').value=shape.roadClass||'local'
   $('mapRoadLabel').options[0].textContent=AtlasStriping.roadType(shape.widthMm)+' · 폭'
   $('mapRoadLabel').selectedIndex=0
  }
  $('mapMeasure').textContent=road?(shape.widthMm/1000).toFixed(3).replace(/0{1,2}$/,'')+' m':shape.floors+'층'
  $('mapLess').disabled=road?shape.widthMm<=1200:shape.floors<=1
  $('mapMore').disabled=road?shape.widthMm>=19200:shape.floors>=24
  $('mapRemovePoint').hidden=point==null||shape.points.length<=(road?2:3)
  const shared=road&&point!=null&&current().mapShapes.some((s,i)=>i!==index&&s.kind==='road'&&
   s.points.some(([x,y])=>x===shape.points[point]?.[0]&&y===shape.points[point]?.[1]))
  $('mapRemovePoint').textContent=shared?'연결 끊고 점 삭제':'점 삭제'
  $('mapDelete').textContent=road?'길 삭제':'건물 삭제'
  bar.hidden=false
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
  layer.innerHTML=warning+guide(shape)
  controls(shape)
  return true
 }
 function start(hit,pos){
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
  layer.innerHTML=guide(before[index])
  controls(before[index])
  tip(shape.kind==='road'?'파란 점을 끌면 연결된 길도 따라옵니다. 확대하면 선에 ＋가 나타납니다.':
   '지붕의 파란 점을 끌어 윤곽을 바꾸세요. 확대하면 선에 ＋가 나타납니다.')
  return {pos,before,vertex:point,inserted:before!==plan}
 }
 function drag(state,pos,step,finish,moved){
  if(state.blocked)return
  const {before,vertex}=state
  let next=before
  if(moved){
   const amount=(v,i)=>Math.round((v-state.pos[i])/(step||1))*(step||1)
   try{
    next=AtlasMapEdits.modify(before,index,{type:vertex==null?'move':'vertex',vertex,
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
  layer.innerHTML=next.map((shape,i)=>i===index?guide(shape):shape!==before[i]?guide(shape,false,'#188575'):'').join('')
 }
 function hit(e,id,precise){
  const handles='[data-map-vertex],[data-map-edge]'
  const handle=precise?.closest(handles)||e.target.closest(handles)
  if(handle&&selected()){
   const {mapVertex,mapEdge}=handle.dataset
   return mapVertex==null?{index,edge:Number(mapEdge)}:{index,vertex:Number(mapVertex)}
  }
  if(id?.startsWith('mapshape/'))return {index:Number(id.slice(9))}
 }
 function step(direction){
  const shape=selected()
  if(shape.kind==='road'){
   const widthMm=Math.max(1200,Math.min(19200,shape.widthMm+direction*200))
   edit({type:'set',widthMm})
  }else edit({type:'set',floors:shape.floors+direction})
 }
 $('mapLess').onclick=()=>step(-1)
 $('mapMore').onclick=()=>step(1)
 const widths=$('mapRoadLabel')
 const currentWidth=new Option('도로 폭','')
 currentWidth.disabled=true
 widths.add(currentWidth)
 for(const width of AtlasGround.allowed('road.straight','roadWidthMm',4000))
  widths.add(new Option(width/1000+' m · '+AtlasStriping.roadType(width),width))
 widths.onchange=()=>edit({type:'set',widthMm:Number(widths.value)})
 for(const [key,[label,radius]] of Object.entries(AtlasRoadJoins.classes))
  $('mapRoadClass').add(new Option(label+' · R '+radius/1000+' m',key))
 $('mapRoadClass').onchange=e=>edit({type:'set',roadClass:e.target.value})
 $('mapStyle').onchange=e=>edit({type:'set',style:e.target.value})
 $('mapTurnLeft').onclick=()=>edit({type:'rotate',degrees:-5})
 $('mapTurnRight').onclick=()=>edit({type:'rotate',degrees:5})
 $('mapDelete').onclick=()=>edit({type:'delete'})
 $('mapRemovePoint').onclick=()=>edit({type:'remove',vertex:point})
 $('mapDone').onclick=()=>{if(ready())done()}
 return {mark,clear,hit,start,drag,selected,edit,sync}
}
return {attach}
})()
