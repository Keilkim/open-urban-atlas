// Edit map vertices in world coordinates. The camera only projects handles.
// An in-progress drag paints a guide; one release adds one history entry.
window.AtlasMapTools=(()=>{
'use strict'
const $=id=>document.getElementById(id)
function attach({current,ready,commit,done,project,flatProject=project,scale,tip,focus,focusAsset,position,place,readout,styles,aimMap,fill,designSpace,spaceWaits,spaces}){
 const bar=$('objectTools'),panel=$('inspector'),layer=$('highlight'),H=AtlasHandles
 const F=AtlasMapFittings
 let points=false,open=false,part=null,anchor,returnSite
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
  $('mapCheckAssets').textContent='확인할 물체 '+assets.length+'개 ↗'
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
  tip(target.side?'강조된 보도가 건물과 겹쳐요. 보도 폭을 바꾸거나 건물을 옮겨 보세요.':
   '주황색 차도가 건물과 겹쳐요. 건물을 옮기거나 차도 폭을 줄여 보세요.')
 }
 const selected=()=>current().mapShapes?.[index]
 function clear(){
  returnSite=null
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
 // Why a sidewalk has free places: `n` of them have a house at the kerb, the
 // others lie where streets meet at a sharp angle.
 const places=n=>n?'건물이 붙은 '+(n>1?n:'')+'곳은':'길이 만나는 좁은 모서리는'
 const empty=({gaps})=>gaps?' 자리가 없던 '+(gaps.length>1?gaps.length:'')+'곳은 비어 있어요.':''
 // What the handles of the selected shape do.
 function hint(){
  const {kind}=selected()
  if(part!=null)return !F.isWalk(part)?'끌어서 위치를 옮기고, 초록 손잡이로 폭을 바꿔요.':
   '파란 손잡이로 보도 폭, 주황 손잡이로 턱 높이를 바꿔요.'+empty(fitting())
  if(points)return '파란 점을 끌어 모양을 바꾸세요. ＋로 점을 추가하고 이어진 길은 함께 움직여요.'
  return kind==='site'?'초록 손잡이로 폭, 파란 손잡이로 깊이, 주황 손잡이로 높이를 바꿔요. 경계는 점 편집에서 바꿔요.':
   kind==='road'?'초록 손잡이로 길 끝, 파란 손잡이로 차도 폭을 바꿔요. 굽은 모양은 점 편집에서 바꿔요.':
   '초록 손잡이로 정면 폭, 파란 손잡이로 깊이, 주황 손잡이로 층수를 바꿔요. 윤곽은 점 편집에서 바꿔요.'
 }
 // Give up a drag without letting go of the shape.
 function cancel(state){if(state.inserted)point=null}
 // Undo and redo swap the whole plan. Stay on the same shape, by its ID, since
 // others may have come or gone before it.
 function follow(id){
  const next=current().mapShapes?.findIndex(s=>s.assetId===id)??-1
  if(next<0){clear();return}
  index=next
  if(part!=null&&!fitting())part=null
  if(point>=selected().points.length)point=null
 }
 // One edit of the selection. Answers what else came along with it.
 function update(next){
  const shape=next[index],before=current().mapShapes,had=hits.length
  if(point!=null&&point>=shape?.points.length)point=null
  const {shapes,blocked,lost}=AtlasMapWalkFit.renew(before,next,solids()),lot=fused(shapes,before)
  const whole=lot?lot.shapes:AtlasMapSites.follow(before,shapes,current().mapBounds)
  // The lots beside a street that is gone are one again.
  const ids=new Set(whole.map(s=>s.assetId)),closed=!lot&&shapes.some(s=>s.assetId&&!ids.has(s.assetId))
  index=lot?lot.index:whole.indexOf(shapes[index])
  if(lot)point=null
  const bridges=commit(whole)
  if(shape)inspect()
  // Streets that share a point come along, often beyond the edge of the view.
  const linked=before.length<=next.length?before.filter((s,i)=>i!==index&&s.kind==='road'&&strayed(s,next[i])).length:0
  // The count at the foot of the page has changed by now, which nobody watches.
  const over=hits.length-had
  return (linked?' 이어진 차도 '+linked+'개도 함께 움직였어요.':'')+(over>0?' 건물 '+over+'동이 새로 길과 겹쳐요.':'')+(lost?' '+places(blocked)+' 보도를 비웠어요.':'')+(lot?' 겹친 대지와 하나로 합쳤어요.':closed?' 양쪽 대지는 하나로 합쳤어요.':'')+bridges
 }
 // Whether a street lies elsewhere now. One that only got a point on its own line does not.
 const strayed=(a,b)=>a!==b&&[[a,b],[b,a]].some(([s,t])=>s.points.some(p=>F.nearest(t,p).distance>2))
 // A lot that was moved or pulled over others takes them in.
 const fused=(shapes,before,i=index)=>shapes[i]?.kind==='site'&&String(shapes[i].points)!==String(before[i]?.points)?AtlasMapSites.fuse(shapes,i):null
 // `said` stands in the place of what the edit says about itself.
 function edit(op,said=''){
  if(!ready()||!selected())return
  try{
   if(part!=null){
    if(op.type==='delete')return removeFitting()
    if(op.type==='rotate'){tip('보도와 횡단보도는 길을 따라 놓여 따로 돌릴 수 없어요.');return}
   }
   const before=current().mapShapes,shape=selected()
   if(shape.kind==='road'&&(op.type==='rotate'&&op.degrees%360||op.type==='resize'&&op.lengthMm))
    op={...carried(before,0,0,1,null,{turn:(op.degrees||0)*Math.PI/180,length:op.lengthMm}),...op}
   if(op.existing){inspect();tip('길 양쪽으로 이미 차도가 있어 길이를 늘리지 못했어요.');return}
   let next=AtlasMapEdits.modify(before,index,op),note=''
   if(op.marks?.length){
    const {shapes,...crossings}=F.clearJunctions(next)
    next=shapes
    note=cleared(crossings)
   }
   if(next.length===before.length&&next.every((s,i)=>s===before[i])){inspect();tip(said||hint());return}
   if(op.type==='duplicate'&&next.some(s=>s.crossings?.length))F.check(next)
   if(op.type==='delete')clear()
   if(op.type==='duplicate'){index=before.length;point=null;open=points=false}
   if(op.type==='remove')point=null
   const also=update(next)
   tip(told(said||changed(op,shape),also+note))
   return true
  }catch(err){tip(err.message);inspect();mark()}
 }
 // In a new junction there is no room for a crossing.
 const cleared=({moved,removed})=>removed.length?' 새 교차로에 걸린 횡단보도는 지웠어요.':moved.length?' 횡단보도도 함께 옮겼어요.':''
 const metres=v=>Math.round(v/100)/10+' m'
 const degrees=v=>Math.round(v*10)/10%360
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
 // What a brush laid, in a form that finds it again once the brush is put
 // down. `pos` is where a walk was pressed.
 const placed=(i,part=null,pos=null)=>({id:current().mapShapes[i].assetId,part,pos})
 function choose({id,part=null,pos}){
  const i=current().mapShapes?.findIndex(s=>s.assetId===id)??-1,shape=current().mapShapes?.[i]
  if(!shape||part!=null&&!F.get(shape,part))return
  clear();index=i
  if(part!=null)selectPart(part,pos)
  else properties(shape.kind==='site')
  tip(hint())
 }
 function placeSite({shape,bounds,joined,index:i}){
  const plan=current().mapShapes,[site]=AtlasMapShapes.read([shape])
  const next=joined?AtlasMapSites.merge(plan,{joined,index:i,shape:site}):plan.concat(site)
  commit(next,bounds)
  return placed(next.indexOf(site))
 }
 // Crossings standing in a new junction move along their own street.
 const roadPlan=fit=>F.clearJunctions(AtlasMapEdits.modify(current().mapShapes,null,{type:'add',...fit}))
 const nearCrossing=(shapes,marks)=>shapes.some(r=>r.crossings?.some(c=>{
  const [x,y]=AtlasMapZebra.station(r,c.at)
  return marks.some(([u,v])=>Math.hypot(u-x,v-y)<3e4)
 }))
 const crossingMoves=({moved,removed})=>[...moved.map(z=>[z,false]),...removed.map(z=>[z,true])]
  .map(([z,bad])=>AtlasMapZebra.preview(z.road,z.value,current().view,bad,current().terrain)).join('')
 // The street a stroke of the brush would add, with a dot at every junction.
 // Release adds this very fit.
 function roadPreview(fit){
  const {roads,grown,marks}=fit,{mapShapes}=current(),s=scale()
  const rows=roads.concat(grown.map(({road:i,start,point})=>({...mapShapes[i],points:[start?mapShapes[i].points[0]:mapShapes[i].points.at(-1),point]})))
  const edge=rows.map(r=>roadGuide({...r,widthMm:r.widthMm+3/s},'#0b7a63',1)).join('')
  const {moved,removed}=nearCrossing(mapShapes,marks)?roadPlan(fit):{moved:[],removed:[]}
  return {moved,removed,html:'<g data-map-stroke="" pointer-events="none">'+edge+rows.map(r=>roadGuide(r,'#e4e9e6',1)).join('')+
   crossingMoves({moved,removed})+marks.map(p=>dot(p)).join('')+'</g>'}
 }
 function dot([x,y]){
  const [u,v]=project([x,y,0],current().view),s=scale()
  return '<circle data-map-joint="" cx="'+u+'" cy="'+v+'" r="'+5/s+'" fill="white" stroke="#0b7a63" stroke-width="'+2.5/s+'"/>'
 }
 // A roof hides where a building meets the ground. Show the outlines that
 // the street has to pass while the buildings themselves are faint.
 // Houses of the map that a drawn building has replaced are in nobody's way.
 const solids=()=>{
  const C=AtlasConstraints,{objects,mapShapes}=current()
  return Object.assign(objects.filter(C.isBuilding).flatMap(o=>C.buildingBodies(o).map(box=>C.footprint(o,box))),
   {gone:AtlasMapRoom.replaced(mapShapes,objects)})
 }
 function buildingPlans(){
  const {mapShapes,view}=current()
  const ring=(points,at)=>'M'+points.map(([x,y])=>at([x,y,0],view).map(Math.round).join(' ')).join('L')+'Z'
  const own=solids(),d=mapShapes.filter(s=>s.kind==='building'&&!own.gone.has(s)).map(s=>ring(s.points,shapeProject(s))).join('')+
   own.map(points=>ring(points,project)).join('')
  return d?'<path data-map-plans="" d="'+d+'" fill="#7a5a3a" fill-opacity=".1" stroke="#7a5a3a" stroke-opacity=".55" stroke-width="'+1/scale()+'"/>':''
 }
 // Before the press: how wide the street would be and which one it leaves.
 function roadStart([x,y],width,joined){
  const {view,terrain}=current(),h=width/2
  const ring=Array.from({length:25},(_,i)=>[x+h*Math.cos(i*Math.PI/12),y+h*Math.sin(i*Math.PI/12),0])
  return '<g data-map-stroke="start" pointer-events="none"><path d="M'+ring.map(p=>(terrain?project:flatProject)(p,view).map(Math.round).join(' ')).join('L')+
   'Z" fill="#0b7a63" fill-opacity=".22" stroke="#0b7a63" stroke-width="'+1.5/scale()+'"/>'+(joined?dot([x,y]):'')+'</g>'
 }
 // Small things standing where new asphalt goes, and what is fixed to them.
 function inTheWay(roads){
  const {objects}=current(),box=AtlasMapLayout.envelope(roads.flatMap(r=>r.points))
  const near=objects.filter(({position:[x,y]})=>Math.abs(x-box.x)<box.w/2+3e4&&Math.abs(y-box.y)<box.h/2+3e4)
  if(!near.length)return []
  const {check}=AtlasMapContacts.prepare(roads),C=AtlasConstraints
  const ids=new Set(near.filter(o=>!C.isBuilding(o)&&!AtlasOverpass.supports(o)&&!o.code.startsWith('vehicle.')&&check(o)?.road!=null&&checks?.check(o)?.issue!=='차도와 겹침').map(o=>o.instanceId))
  for(let n=-1;n!==ids.size;){
   n=ids.size
   for(const o of objects)if(ids.has(o.options.mount?.id))ids.add(o.instanceId)
  }
  return objects.filter(o=>ids.has(o.instanceId))
 }
 // One stroke is one edit.
 function placeRoad(fit,lost){
  const {shapes,moved,removed}=roadPlan(fit)
  const bridges=commit(shapes,undefined,undefined,lost)
  return {bridges,id:current().mapShapes.findLast(s=>s.kind==='road').assetId,moved,removed}
 }
 // What the sidewalk brush would lay here, with the paving to show. Moving
 // within a block or back into one does not rebuild its junctions again.
 let walks=[]
 function walkPlan(wants,value){
  const {mapShapes,objects,view,terrain,pitchDeg}=current()
  const key=[mapShapes,objects,view,terrain,pitchDeg,scale(),JSON.stringify(value),...wants.map(w=>w.part)]
  const known=walks.find(w=>w.key.length===key.length&&key.every((v,i)=>v===w.key[i]))
  if(known)return known
  let plan
  try{plan=AtlasMapBlocks.pave(mapShapes,wants,value,{solids:solids()})}
  catch(err){plan={shapes:mapShapes,banks:[],blocked:0,error:err.message}}
  const fresh=plan.banks.filter(b=>b.fresh),bankOf=({index,key})=>plan.shapes[index].walks[key]
  const html=fresh.map(b=>AtlasMapWalkArt.preview(plan.shapes,b.index,b.key,bankOf(b),view,terrain)+freeKerb(plan.shapes,b.index,b.key,bankOf(b).gaps)).join('')
  const lengthMm=fresh.reduce((n,b)=>n+b.length*(1-(bankOf(b).gaps||[]).reduce((sum,[a,c])=>sum+c-a,0)),0)
  walks=[{...plan,key,fresh,html,lengthMm},...walks.filter(w=>w.key[0]===mapShapes)].slice(0,12)
  return walks[0]
 }
 // The kerb in front of a house stays free. Mark it like everything else that
 // a brush leaves out.
 function freeKerb(shapes,i,side,gaps){
  if(!gaps)return ''
  const {points,widthMm}=shapes[i],sign=side==='left'?-1:1,out=sign*(widthMm/2+150),{view}=current(),s=scale()
  const edges=[0,...gaps.flat(),1],open=gaps.concat([[1,1]]).map((_,i)=>edges.slice(2*i,2*i+2)).filter(([a,b])=>b>a)
  return '<path data-walk-free="" d="'+AtlasMapMarkings.runs(points,AtlasMapJoins.cached(shapes).edges.get(i)?.[sign],null,open).paths.map(run=>AtlasMapMarkings.segments(run).list.map(({a,b,x,y})=>
   'M'+[a,b].map(([u,v])=>project([u-y*out,v+x*out,0],view).map(Math.round).join(' ')).join('L')).join('')).join('')+
   '" fill="none" stroke="#d42835" stroke-width="'+2.5/s+'" stroke-dasharray="'+5/s+' '+3/s+'" pointer-events="none"/>'
 }
 // What stays free or gets narrower, while the walk is shown and once it is laid.
 function walkNote({shapes,fresh,added,blocked,narrowed,lost},done){
  const free=done?'비웠어요.':'비워요.',thin=done?'줄였어요.':'줄여요.'
  const width=added===1&&narrowed?metres(shapes[fresh[0].index].walks[fresh[0].key].walkWidthMm):''
  if(blocked)return (narrowed?'자리가 좁아 폭을 '+(width?width+'로 ':'')+'줄이고, ':'')+places(blocked)+' '+free
  if(narrowed)return '자리가 좁아 '+(width?'폭을 '+width+'로 ':narrowed+'구간의 폭을 ')+thin
  return lost?places(0)+' '+free:''
 }
 // Why the brush lays nothing, unless there is a walk already.
 function walkIssue({banks,fresh,blocked,error}){
  return error||(fresh.length||banks.length?'':blocked?'건물이 길에 바로 붙어 있어 보도를 놓을 자리가 없어요.':
   '길 사이가 좁아 보도를 놓을 자리가 없어요. 차도 폭을 줄여 보세요.')
 }
 const nearestBank=(list,pos)=>list.reduce((a,b)=>F.nearest(a,pos).distance<=F.nearest(b,pos).distance?a:b)
 const walkAt=({banks},pos)=>{
  const {index:i,key}=nearestBank(banks,pos)
  return placed(i,key,pos)
 }
 // One press or stroke of the sidewalk brush is one edit.
 function layWalks({shapes,splits,fresh},pos){
  const bank=nearestBank(fresh,pos)
  commit(shapes,undefined,splits)
  return placed(bank.index,bank.key,pos)
 }
 // Buttons of the inspector lay all sides of a lot, or one that opens next.
 function laySides(result,only,site){
  const {shapes,splits,banks,added,filled,repainted}=result
  const plan={...result,fresh:banks.filter(b=>b.fresh)},issue=walkIssue(plan)
  if(issue){tip(issue);return}
  if(plan.fresh.length)commit(shapes,undefined,splits)
  if(only){
   done()
   if(site)returnSite={id:site.assetId,edge:only.order}
   index=banks[0].index
   selectPart(banks[0].key)
  }else{inspect();mark()}
  tip((repainted?'둘레 보도의 표면을 바꿨어요.':added+filled?(only?'보도를 깔았어요.':'안쪽 보도 '+(added+filled)+'구간을 깔았어요.'):'보도가 이미 있어요.')+' '+
   (walkNote(plan,true)||(only?'파란 손잡이로 이 구간의 폭을 바꾸세요.':'구간마다 폭과 높이를 바꿀 수 있어요.')))
 }
 function surfaceOptions(id,value,apply){
  const field=$(id)
  field.add(new Option('기본 포장',''))
  for(const [key,[name]] of Object.entries(AtlasMapShapes.surfaces))field.add(new Option(name,key))
  field.value=value||''
  field.onchange=()=>apply(field.value)
 }
 function siteWalks(shape){
  const plan=current().mapShapes,sections=AtlasMapBlocks.sections(plan,shape)
  const all=$('mapBanks'),pick=$('mapSiteBank'),edit=$('mapEditBank')
  if(!sections.length){all.parentElement.hidden=true;return}
  const value={walkWidthMm:3000,walkHeightMm:shape.walkHeightMm}
  const walk=b=>plan[b.index].walks?.[b.key]
  const missing=sections.filter(b=>!walk(b)).length
  const surface=$('mapBankSurface')
  const existing=sections.map(walk).filter(Boolean)
  function chooseSurface(kind){
   if(kind)value.surface=kind
   else delete value.surface
   all.hidden=!missing&&existing.every(w=>w.surface===value.surface)
   all.textContent=missing?(kind?'안쪽 '+AtlasMapShapes.surfaces[kind][0]+' 깔기':'안쪽 보도 깔기')+' · '+missing+'구간':'전체 둘레 표면 바꾸기'
   $('mapKeepBanks').hidden=!missing||!existing.length
  }
  surfaceOptions('mapBankSurface',missing?'':existing[0].surface,chooseSurface)
  if(!missing&&existing.some(w=>w.surface!==existing[0].surface)){
   surface.add(new Option('구간별로 다름','mixed',true,true),0)
   surface.options[0].disabled=true
   all.hidden=true
  }else chooseSurface(surface.value)
  const lay=only=>{
   try{laySides(AtlasMapBlocks.perimeter(plan,shape,value,only,!missing&&!only,solids()),only,shape)}catch(err){tip(err.message)}
  }
  all.onclick=()=>{if(ready())lay()}
  for(const [i,b] of sections.entries())
   pick.add(new Option((i+1)+' · '+(walk(b)?'폭 '+metres(walk(b).walkWidthMm)+(walk(b).gaps?' · 빈 곳 '+walk(b).gaps.length:''):'보도 없음'),i))
  if(returnSite?.id===shape.assetId){
   const found=sections.findIndex(b=>b.order===returnSite.edge)
   if(found!==-1)pick.selectedIndex=found
  }
  function label(){
   const edge=sections[pick.selectedIndex]
   bankDiagram(shape,edge)
   edit.textContent=walk(edge)?'이 구간 편집':'이 구간만 깔기'
   $('mapBankLength').textContent='길이 '+metres(Math.round(edge.length/100)*100)
  }
  label()
  pick.onchange=()=>{
   returnSite={id:shape.assetId,edge:sections[pick.selectedIndex].order}
   label();mark()
  }
  edit.onclick=()=>{
   if(ready())lay(sections[pick.selectedIndex])
  }
 }
 // Keep the chosen side visible even when the inspector covers the canvas.
 // Project like the main view so directions still agree after a rotation.
 function bankDiagram(shape,b){
  const diagram=$('mapBankSketch')
  if(!diagram)return
  const projected=points=>points.map(([x,y])=>project([x,y,shape.walkHeightMm],current().view))
  const ring=projected(shape.points)
  const x=ring.map(p=>p[0]),y=ring.map(p=>p[1]),l=Math.min(...x),t=Math.min(...y)
  const w=Math.max(...x)-l,h=Math.max(...y)-t,m=Math.max(1,w,h)*.13
  const path=ps=>'M'+ps.map(p=>p.join(' ')).join('L')
  diagram.setAttribute('viewBox',[l-m,t-m,w+2*m,h+2*m].join(' '))
  const other=(shape.holes||[]).map(r=>path(projected(r))+'Z').join('')
  diagram.innerHTML='<path d="'+path(ring)+'Z'+other+'" fill-rule="evenodd" fill="#dbe9e6" stroke="#65847f" vector-effect="non-scaling-stroke"/>'+
   '<path d="'+path(projected(b.points))+'" stroke="#df6410" stroke-width="4" stroke-linecap="round" vector-effect="non-scaling-stroke" fill="none"/>'
 }
 // A crossing of the brush, at its place along a street.
 function placeCrossing({index:i,key,value}){
  commit(AtlasMapEdits.modify(current().mapShapes,i,F.change(current().mapShapes[i],key,value)))
  return placed(i,key)
 }
 // The buttons of a street open the walk on that side, or lay it.
 function openSide(side){
  if(!ready())return
  const {mapShapes}=current()
  if(F.get(selected(),side)){selectPart(side);tip(hint());return}
  const want=AtlasMapBlocks.whole(mapShapes,index,side)
  const value={walkWidthMm:3000,walkHeightMm:AtlasGround.defaults.walkHeightMm}
  try{laySides(AtlasMapBlocks.pave(mapShapes,[want],value,{solids:solids()}),want.part)}catch(err){tip(err.message)}
 }
 function removeFitting(){
  const walk=F.isWalk(part),op=F.change(selected(),part,null)
  part=null
  edit(op)
  tip((walk?'보도를':'횡단보도를')+' 지웠어요. 차도는 그대로예요.')
 }
 // The same thing keeps its controls, and with them the keyboard and the place in the list.
 function write(id,html){
  AtlasFields.fill(panel,html,panel.querySelector('.panelHead')?.dataset.panel===id)
  panel.querySelector('.panelHead').dataset.panel=id
 }
 function inspectFitting(){
  const value=fitting(),walk=F.isWalk(part),code=activeCode(),G=AtlasGround
  const widths=G.walkWidth
  const width=walk?value.walkWidthMm:value.widthMm
  const options=(list,current,format)=>list.map(v=>'<option value="'+v+'"'+(v===current?' selected':'')+'>'+format(v)+'</option>').join('')
  const height=n=>n?n/10+' cm':'없음'
  const dims=walk?'<div class="row"><label for="mapWalkWidth">보도 폭 (m)</label><input type="number" class="lotNumber" id="mapWalkWidth" min="'+widths.min/1000+'" max="'+widths.max/1000+'" step="'+widths.step/1000+'" value="'+width/1000+'"></div>'+
   '<label class="row">턱 높이<select id="mapWalkHeight">'+options(G.allowed(code,'walkHeightMm'),value.walkHeightMm,height)+'</select></label>'+
   '<label class="row">구간 표면<select id="mapWalkSurface"></select></label>'+
   (value.gaps?'<small id="mapWalkGaps">'+empty(value)+' 폭을 줄이면 이어질 수 있어요.</small>':''):
   '<label class="row">횡단 폭<select id="mapCrossWidth">'+options(Recipes.widthsFor(code),width,metres)+'</select></label>'+
    (value.assembly?'<label class="row">신호기 포함<input type="checkbox" id="mapSignals" '+(value.signals!==false?'checked':'')+'></label>'+
     (!selected().walks?'<small>보도를 깔면 그쪽에 신호기와 점자블록이 생겨요.</small>':''):'')
  panel.classList.add('mapInspector')
  panel.dataset.code=code
  write(selected().assetId+'/'+part,'<div class="row panelHead"><h2>'+(walk?F.sideName(part)+' 보도':value.assembly?'횡단보도':'횡단보도 줄무늬')+'</h2>'+
   '<span class="panelActions"><button id="mapParent">차도 선택</button><button id="remove" class="delete">삭제</button></span>'+
   '<button class="sq" id="exitInspect" aria-label="닫기">'+AtlasInterface.icon('close')+
   '</button></div><div class="lotForm mapDims">'+dims+'</div>'+
   '<button id="objectPaint" class="wide">채움과 선</button>')
  const set=patch=>edit(F.change(selected(),part,{...value,...patch}))
  if(walk){
   const site=returnSite&&current().mapShapes.findIndex(s=>s.kind==='site'&&s.assetId===returnSite.id)
   if(site!=null&&site>=0){
    const back=document.createElement('button')
    back.id='mapBackSite';back.className='wide';back.textContent='대지에서 다른 구간 선택'
    $('objectPaint').before(back)
    back.onclick=()=>{if(ready()){index=site;selectPart(null);$('mapSiteBank')?.focus()}}
   }
   const input=$('mapWalkWidth')
   input.onchange=()=>typed(input,'보도 폭',{...widths,unit:1000},(walkWidthMm,limit)=>{
    if(walkWidthMm===value.walkWidthMm){inspect();tip(limit||hint());return}
    const next=sized(current().mapShapes,index,part,{...value,walkWidthMm})
    if(next.walk.walkWidthMm===value.walkWidthMm){inspect();tip(full);return}
    if(edit(F.change(selected(),part,next.walk)))tip(widened(next,walkWidthMm,limit))
   })
   $('mapWalkHeight').onchange=e=>set({walkHeightMm:Number(e.target.value)})
   surfaceOptions('mapWalkSurface',value.surface,kind=>{
    const next={...value}
    if(kind)next.surface=kind
    else delete next.surface
    edit(F.change(selected(),part,next))
   })
  }else $('mapCrossWidth').onchange=e=>set({widthMm:Number(e.target.value)})
  if(value.assembly)$('mapSignals').onchange=e=>set({signals:e.target.checked})
  $('exitInspect').onclick=()=>properties(false)
  $('mapParent').onclick=()=>selectPart(null)
  $('objectPaint').onclick=()=>styles(true)
  $('remove').onclick=()=>edit({type:'delete'})
 }
 // A typed number goes to the nearest one that is possible. `apply` also gets
 // the sentence about a limit that got in the way, to say it once that is done.
 function typed(input,name,{min,max,step,unit=1},apply){
  const asked=input.valueAsNumber
  if(!Number.isFinite(asked)){inspect();return}
  apply(Math.max(min,Math.min(max,Math.round(asked*unit/step)*step)),AtlasWords.limit(name,asked,min/unit,max/unit,unit===1?'층':' m'))
 }
 // A house keeps at least a metre and 2 m² and is no longer than the longest one
 // of one's own. One that the map brought may already be beyond that.
 function limitsOf(shape,key){
  if(key==='floors')return {min:1,max:24,step:1}
  const {kind,points}=shape,length={min:1000,max:2e7,step:1,unit:1000}
  if(kind==='road')return key==='widthMm'?{...length,min:1200,max:19200}:length
  const now=AtlasMapEdits.frame(shape)[key],round=(mm,to)=>to(mm/100)*100
  const area=Math.abs(points.reduce((sum,[x,y],i)=>sum+x*points.at(i-1)[1]-points.at(i-1)[0]*y,0))/2
  return {...length,min:Math.min(round(now,Math.floor)||100,Math.max(1000,round(now*2.02e6/area,Math.ceil))),
   ...(kind==='building'&&{max:Math.max(120000,round(now,Math.ceil))})}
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
  panel.dataset.code=code
  panel.classList.add('mapInspector')
  const field=(k,label,step=false)=>{
   // Shown to 0.1 m like every size. The shape keeps its millimetres until a number is typed.
   const floors=k==='floors',v=floors?shape.floors:Math.round(f[k]/100)/10
   const {min,max,unit=1}=limitsOf(shape,k)
   const input='<input class="lotNumber" type="number" id="map-'+k+'" data-dimension="'+k+'" data-label="'+label+
    '" min="'+min/unit+'" max="'+max/unit+'" step="'+(floors?1:.1)+'" value="'+v+'">'
   return '<div class="row"><label for="map-'+k+'">'+label+(floors?'':' (m)')+'</label>'+
    (step?'<div class="numberGroup"><button id="mapLess" aria-label="'+label+' 줄이기">−</button>'+input+
     '<button id="mapMore" aria-label="'+label+' 늘리기">＋</button></div>':input)+'</div>'
  }
  const row=(title,id)=>'<label class="row">'+title+'<select id="'+id+'"></select></label>'
  write(shape.assetId,'<div class="row panelHead"><h2></h2><span class="panelActions"><button id="copy">복제</button><button id="remove" class="delete">삭제</button></span>'+
   '<button class="sq" id="exitInspect" aria-label="닫기">'+AtlasInterface.icon('close')+
   '</button></div><div class="lotForm mapDims">'+
   (road?row('차로','mapRoadLabel')+field('widthMm','차도 폭',true)+field('lengthMm','길이')+
    '<div class="row mapBanks">보도<button id="mapWalkLeft"></button><button id="mapWalkRight"></button></div>'+
    row('도로 종류','mapRoadClass')+row('가장자리 선','mapEdges')+
    '<label class="row">중앙선<input type="checkbox" id="mapCenterLine"></label>':
    site?field('widthMm','폭')+field('depthMm','깊이')+row('대지 높이','mapSiteHeight')+row('대지 표면','mapSiteSurface')+
     '<button type="button" id="mapCreateSpace" class="wide">사진으로 대지 꾸미기</button>'+
     (shape.spacePlan?'<button type="button" id="mapEditSpace" class="wide">바닥 구획 편집</button>':'')+
     '<select id="mapStoredSpace" aria-label="내 바닥을 대지에 깔기" hidden></select>'+
     '<small>'+(shape.seed?'차도 경계를 따라가요. 크기나 윤곽을 바꾸면 그 모양을 지켜요.':'직접 고친 경계예요.')+'</small>'+
     '<div class="mapSiteBanks">'+row('둘레 표면','mapBankSurface')+
      '<button id="mapBanks" class="wide">안쪽 보도 깔기</button><small id="mapKeepBanks" hidden>보도가 없는 구간만 채워요.</small>'+
      '<div class="mapBankDetail"><svg id="mapBankSketch" role="img" aria-label="선택한 구간 위치"></svg>'+
       '<div><label for="mapSiteBank">구간 선택</label><select id="mapSiteBank"></select><small id="mapBankLength"></small></div></div>'+
      '<button id="mapEditBank" class="wide"></button></div>':
    row('건물 종류','mapStyle')+field('widthMm','정면 폭')+field('depthMm','깊이')+field('floors','층수',true))+
   '</div><div class="mapBearing"><label class="row">회전 각도 (°)<input class="lotNumber" type="number" id="mapAngleInput" step="any" value="'+degrees(f.angle)+'"></label>'+
   '<div class="row"><button id="mapTurnLeft">−5°</button><button id="mapOriginalAngle" title="처음 각도 '+degrees(shape.sourceAngleDeg)+'°로 돌리기">원래 각도</button><button id="mapTurnRight">+5°</button></div></div>'+
   (site?'':'<button id="mapFill" class="wide">안쪽 대지 채우기</button>')+
   '<button id="objectPaint" class="wide">채움과 선</button>')
  panel.querySelector('h2').textContent=site?'대지':road?'차도':name
  if(!site)$('mapFill').onclick=fill
  $('exitInspect').onclick=()=>properties(false)
  $('objectPaint').onclick=()=>styles(true)
  $('remove').onclick=()=>edit({type:'delete'})
  $('copy').onclick=()=>aimMap(true)
  const turn=degrees=>edit({type:'rotate',degrees})
  $('mapTurnLeft').onclick=()=>turn(-5)
  $('mapTurnRight').onclick=()=>turn(5)
  $('mapOriginalAngle').onclick=()=>turn(shape.sourceAngleDeg-f.angle)
  $('mapAngleInput').onchange=e=>Number.isFinite(e.target.valueAsNumber)?turn(e.target.valueAsNumber-f.angle):inspect()
  for(const input of panel.querySelectorAll('input[type=number]')){
   if(input.dataset.dimension)input.onchange=()=>{
    const {dimension:key,label}=input.dataset
    typed(input,label,limitsOf(shape,key),(n,limit)=>edit({type:'resize',[key]:n},limit))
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
    button.title=F.sideName(side)+' 보도 '+(walk?'편집':'추가')
    button.onclick=()=>openSide(side)
   }
   const widths=new Set([1200,4000,...AtlasGround.allowed('road.straight','roadWidthMm'),shape.widthMm])
   select('mapRoadLabel',[...widths].sort((a,b)=>a-b).map(v=>[v,metres(v)+' · '+AtlasStriping.roadType(v)]),
    shape.widthMm,v=>edit({type:'resize',widthMm:Number(v)}))
   select('mapRoadClass',Object.entries(AtlasRoadJoins.classes).map(([k,[name]])=>[k,name]),
    shape.roadClass||'local',roadClass=>edit({type:'set',roadClass}))
   select('mapEdges',[['both','양쪽'],['left','왼쪽'],['right','오른쪽'],['none','없음']],
    shape.edgeLines||(shape.widthMm<6000?'none':'both'),edgeLines=>edit({type:'set',edgeLines}))
   $('mapCenterLine').checked=shape.centerLine!==false&&shape.widthMm>=6000
   $('mapCenterLine').disabled=shape.widthMm<6000
   $('mapCenterLine').onchange=e=>edit({type:'set',centerLine:e.target.checked})
  }else if(site){
   surfaceOptions('mapSiteSurface',shape.surface,kind=>edit({type:'set',surface:kind||null,spacePlan:null}))
   if(shape.spacePlan){
    const field=$('mapSiteSurface')
    field.add(new Option('내 바닥 · '+shape.spacePlan.nameKo,'plan',true,true),0)
    field.options[0].disabled=true
   }
   const apply=model=>{
    if(selected()!==shape||!ready())throw Error('대지를 다시 선택해 주세요.')
    const face=model.faces?.top||model
    const spacePlan={nameKo:model.nameKo,color:face.color,details:model.hideDetails?[]:face.details.slice(0,24)}
    edit({type:'set',spacePlan,surface:null})
    if(!selected()?.spacePlan)throw Error('대지에 바닥을 깔지 못했어요.')
    tip('대지 안쪽에 바닥을 깔았어요. 대지 높이와 둘레 보도는 그대로예요.')
   }
   // Another map counts its lots from one as well.
   const about=shape.assetId+'/'+shape.sourceAngleDeg
   $('mapCreateSpace').onclick=()=>designSpace(apply,about)
   $('mapCreateSpace').insertAdjacentHTML('beforebegin',spaceWaits(about))
   if(shape.spacePlan){
    const {nameKo,color,details}=shape.spacePlan
    const size=n=>Math.max(100,Math.min(120000,Math.round(n/100)*100))
    const plan={nameKo,kind:'space',color,details:[],faces:{top:{color,details}},
     profile:[[0,0],[1,0],[1,1],[0,1]],widthMm:size(f.widthMm),depthMm:size(f.depthMm),heightMm:100}
    $('mapEditSpace').onclick=()=>designSpace(apply,about,plan)
    $('mapEditSpace').insertAdjacentHTML('beforebegin',spaceWaits(about,plan))
   }
   const saved=spaces(),menu=$('mapStoredSpace')
   menu.hidden=!saved.length
   menu.add(new Option('내 바닥에서 고르기…',''))
   saved.forEach((model,i)=>menu.add(new Option(model.nameKo,i)))
   menu.onchange=()=>{if(menu.value)apply(saved[Number(menu.value)])}
   select('mapSiteHeight',AtlasGround.allowed(code,'walkHeightMm').map(v=>[v,v?v/10+' cm':'없음']),shape.walkHeightMm,
    v=>edit({type:'set',walkHeightMm:Number(v)}))
   siteWalks(shape)
  }else{
   select('mapStyle',[['house','주택'],['villa','필로티 빌라'],['retail','가로 상가'],['office','업무용 빌딩'],
    ['officetel','오피스텔'],['apartment','아파트 동']],shape.style,style=>edit({type:'set',style}))
  }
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
   {...common,...limitsOf(shape,'widthMm'),step:100,key:'widthMm',label:'정면 폭',length:f.widthMm,axis:0,direction:horizontal},
   {...common,...limitsOf(shape,'depthMm'),step:100,key:'depthMm',label:'깊이',length:f.depthMm,axis:1,direction:vertical},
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
  const item=AtlasMapPresets.placement(shape),road=shape.kind==='road'
  return (road?endControls(shape,grips):'')+
   axes(shape).filter(info=>!road||info.key!=='lengthMm').map(info=>H.draw(item,info,current().view,scale(),at,grips,place)).join('')
 }
 // The length grips sit on the real ends, also where the street is bent.
 function endControls({points},grips){
  const s=scale(),first=points[0],last=points.at(-1)
  if(first[0]===last[0]&&first[1]===last[1])return ''
  const [a,b]=[first,last].map(p=>project([...p,0],current().view)),gap=Math.hypot(b[0]-a[0],b[1]-a[1])*s
  return [-1,1].map(side=>{
   const [p,q]=[side<0?points[1]:points.at(-2),side<0?first:last].map(p=>project([...p,0],current().view))
   const angle=Math.atan2(q[1]-p[1],q[0]-p[0]),push=Math.max(0,32-gap/2)/s
   const at=place([q[0]+Math.cos(angle)*push,q[1]+Math.sin(angle)*push],0)
   grips.push(at)
   return '<g transform="translate('+at.join(' ')+') scale('+1/s+') rotate('+angle*180/Math.PI+')" data-axis="0" data-grip="lengthMm" data-side="'+side+
    '" pointer-events="all" class="extent"><title>길 끝 · 끌어서 늘이거나 다른 길에 잇기</title><circle r="14" fill="transparent"/>'+
    '<circle r="9" fill="#12695e" stroke="#fff" stroke-width="2"/><path d="M-2 -3 -5 0 -2 3M2 -3 5 0 2 3" fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></g>'
  }).join('')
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
  const s=scale(),spots=H.spots(item,axes,current().view,s,project)
  // A vertical screen projection can put the height grip directly on
  // top of the width grip. Keep the width handle on the outer edge.
  function placeHandle(point,axis){
   const p=place(point,axis,spots.concat(grips))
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
  if(open&&!points&&shape.kind==='site'&&$('mapSiteBank')){
   const b=AtlasMapBlocks.sections(plan,shape)[$('mapSiteBank').selectedIndex]
   if(b){
    bankDiagram(shape,b)
    layer.insertAdjacentHTML('beforeend','<g data-map-bank="" pointer-events="none">'+
     guide({kind:'road',points:b.points},false,'#df6410')+'</g>')
   }
  }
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
   if(!hit.grip){selectPart(hit.part,pos);tip(hint())}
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
  const pulled=shape.kind==='road'&&hit.grip==='lengthMm'
  const info=hit.grip&&!pulled&&axes(shape).find(a=>a.key===hit.grip)
  if(info)readout(event,H.label(AtlasMapPresets.placement(shape),info))
  const held=shape.kind==='road'&&(pulled||point!=null)?AtlasMapStroke.grab(before,index,
   pulled?hit.side<0?0:shape.points.length-1:point,{alone:pulled,solids:pulled?solids():[]}):null
  if(!points)tip(hint())
  return {pos,before,vertex:point,inserted:before!==plan,info,held,pulled,side:hit.side,start:[event.clientX,event.clientY]}
 }
 // A held point as one edit. Ends and corners join the streets they are put
 // on, with snapping also from a little way off. Alt keeps them apart.
 function reshape({held,pulled,pos:from,vertex},pos,step,event){
  const s=scale(),join=!event?.altKey,reach=step?Math.max(1500,Math.min(9000,(event?.pointerType==='touch'?28:20)/s)):0
  const [x,y]=held.p,hand=[x+pos[0]-from[0],y+pos[1]-from[1]]
  if(pulled){
   const end=AtlasMapStroke.pull(held,hand,{reach,slack:14/s,step:step||1,join})
   return end&&{...end,type:'end'}
  }
  const {point,joints,marks}=AtlasMapStroke.shift(held,hand,{reach,join}),r=step||1
  // Off the streets it keeps to whole steps of the grid.
  const [dx,dy]=marks.some(m=>m[0]===point[0]&&m[1]===point[1])?[point[0]-x,point[1]-y]:
   [Math.round((hand[0]-x)/r)*r,Math.round((hand[1]-y)/r)*r]
  return {type:'vertex',vertex,dx,dy,joints,marks}
 }
 // A whole street finds its place among the others, a lot or a house stays where
 // the hand put it.
 function carried(plan,dx,dy,step,event,{copy,...how}={}){
  const s=scale(),within=(px,lo,hi)=>step?Math.max(lo,Math.min(hi,px/s)):0
  return plan[index].kind!=='road'?{type:copy?'duplicate':'move',dx,dy}:
   AtlasMapStroke.dock(plan,index,[dx,dy],{copy,...how,join:!event?.altKey,solids:solids(),
    reach:within(event?.pointerType==='touch'?28:20,1500,9000),near:within(16,150,1200)})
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
 // A street that turns back on itself is hardly ever meant.
 function folds(shape){
  return shape?.kind==='road'?shape.points.filter(([x,y],i,points)=>{
   const p=points[i-1],q=points[i+1]
   if(!p||!q)return false
   const a=p[0]-x,b=p[1]-y,c=q[0]-x,d=q[1]-y
   return a*c+b*d>Math.cos(Math.PI/6)*Math.hypot(a,b)*Math.hypot(c,d)
  }).length:0
 }
 const folded=(shape,old)=>folds(shape)>folds(old)
 function preview(next,before,active){
  const lot=fused(next,before,active)
  if(lot)return guide(lot.shape,false)
  const shape=next[active]
  const footprint=shape.kind==='road'?roadGuide(shape,folded(shape,before[active])?'#e85c0c':'#147668',.24):''
  return footprint+next.map((s,i)=>i===active?guide(s,false):!before[i]||s===before[i]||s.kind==='road'&&!strayed(before[i],s)?'':
   (s.kind==='road'?roadGuide(s,'#188575',.14):'')+guide(s,false,'#188575')).join('')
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
    // Houses that are now in the way stay clear. A long way needs a moment.
    const asked=value.walkWidthMm
    if(asked!==initial){
     if(state.sized?.asked!==asked)state.sized={asked,...sized(before,index,part,value)}
     Object.assign(value,{gaps:undefined},state.sized.walk)
     if(!value.gaps)delete value.gaps
    }
    const width=value.walkWidthMm,free=value.gaps?.length||0
    const message=H.label(item,{...info,length:width})+(width<asked?' · 자리가 좁아 줄임':snapped?' · 보도에 맞춤':'')+(free?' · '+free+'곳 비움':'')
    readout(event,message)
    if(!finish){
     // Use the original kerb station throughout the drag. Increasing the
     // width shifts its midpoint by half the change, never the kerb.
     const [x,y,z]=item.position,[u,v]=info.direction,d=(width-initial)/2
     const grip={...item,options:value,position:[x+d*u,y+d*v,z]}
     layer.innerHTML=F.preview(current(),{index,key:part,value})+freeKerb(before,index,part,value.gaps)+fittingControls(grip,[{...info,length:width}],[])
     return
    }
    if(width===initial){mark();if(asked!==initial)tip(full);return}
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
   try{
    update(AtlasMapEdits.modify(before,index,F.change(road,part,value)))
    tip(info?.fixedStart?widened(state.sized,state.sized.asked):changed({type:info?'set':'slide'},road))
   }catch(err){tip(err.message)}
   return
  }
  let next=before,op=null,crossings={moved:[],removed:[]}
  if(moved){
   const amount=(v,i)=>Math.round((v-state.pos[i])/(step||1))*(step||1)
   try{
    op=info?resize(state,event):state.held?reshape(state,pos,step,event):vertex==null?
     carried(before,amount(pos[0],0),amount(pos[1],1),step,event):{type:'vertex',vertex,dx:amount(pos[0],0),dy:amount(pos[1],1)}
    if(op&&!op.existing)next=AtlasMapEdits.modify(before,index,op)
    // A crossing may not stand in the new junction or beyond the new end.
    if(op?.marks&&(op.type==='end'||nearCrossing(before,op.marks))){
     crossings=F.clearJunctions(next)
     next=crossings.shapes
    }
    if(state.pulled)readout(event,'길이 '+metres(Math.round(AtlasMapEdits.frame(next[index]).lengthMm/100)*100)+
     (op?.existing?' · 이미 차도가 있는 자리':op?.beside?' · 기존 차도 옆':op?.marks.length?' · 길과 이음':op?.stopped?' · 건물 앞까지':''))
    else if(op?.marks?.length)readout(event,'길과 이음')
    else if(op?.beside)readout(event,'기존 차도 옆')
    else if(op?.type==='move')$('readout').hidden=true
    else if(state.held)readout(event,folded(next[index],before[index])?'길이 뾰족하게 접혀요':'점 옮기기')
    if(state.failed){state.failed=false;tip(hint())}
   }catch(err){
    layer.innerHTML=guide(before[index],false,'#b33a25')
    tip(err.message+(finish?' 그대로 두었어요.':''))
    state.failed=true
    if(finish&&state.inserted)point=null
    return
   }
  }
  if(finish){
   const still=!moved||next.every((s,i)=>s===before[i])||!op.line&&op.dx===0&&op.dy===0
   if(still&&!state.inserted){
    mark()
    if(op?.existing)tip('이미 차도가 있는 자리라 그대로 두었어요.')
   }else{
    try{
     const also=update(next)
     if(folded(next[index],before[index]))tip('길이 뾰족하게 접혔어요. 점을 벌리거나 ‘점 삭제’로 펴 주세요.')
     else if(!still)tip(told(changed(op,before[index],event),also+cleared(crossings)))
    }catch(err){tip(err.message);if(state.inserted)point=null}
   }
   return
  }
  if(moved)layer.innerHTML=preview(next,before,index)+crossingMoves(crossings)+(op?.marks||[]).map(p=>dot(p)).join('')
 }
 // The same walk at another size, clear of the houses. Where nothing would be
 // left of it, it gets as wide as they allow.
 function sized(shapes,i,side,{gaps,...value}){
  const lay=own=>AtlasMapWalkFit.lay(shapes,[{index:i,key:side,own}],value,{solids:solids()}).plans[0]
  const exact=lay(value),plan=exact.walk?exact:lay()
  return plan.walk?plan:{walk:{...value,...(gaps?{gaps}:{})},blocked:0}
 }
 const full='자리가 좁아 보도 폭을 더 바꿀 수 없어요.'
 function widened({walk:{walkWidthMm,gaps},blocked},asked,limit=''){
  return (walkWidthMm<asked?'자리가 좁아 '+metres(walkWidthMm)+'로 맞췄어요.':limit||'보도 폭을 '+metres(walkWidthMm)+'로 바꿨어요.')+
   (gaps?' '+places(blocked)+' 비웠어요.':'')
 }
 // Say what an edit did. It also takes away the message of a failed try.
 const sizes={widthMm:'폭을',depthMm:'깊이를',lengthMm:'길이를',floors:'층수를'}
 const undo=' 실행 취소로 되돌릴 수 있어요.',alone=' Alt를 누르고 끌면 이어지지 않아요.'
 // What else happened counts for more than how to take it back or do it another way.
 const told=(done,more)=>more?done.replace(undo,'').replace(alone,'')+more:done
 function changed(op,shape,event){
  const {type}=op
  const what=part!=null?F.isWalk(part)?'보도를':'횡단보도를':shape.kind==='road'?'차도를':shape.kind==='site'?'대지를':'건물을'
  const joined=op.joined??op.marks?.length>0
  if(type==='duplicate'&&(joined||op.beside))return '복사본을 '+(op.beside?'기존 차도 옆에 놓았어요.':'놓고 다른 길과 이었어요.')+undo
  if(type==='resize'){
   const [key]=Object.keys(sizes).filter(k=>op[k]!=null)
   return (shape.kind==='road'&&key==='widthMm'?'차도 ':'')+sizes[key]+' '+(key==='floors'?op[key]+'층으로':metres(op[key])+'로')+' 바꿨어요.'+(joined?' 다른 길과 이어졌어요.':'')
  }
  if(type==='rotate'&&(joined||op.beside))return '차도를 돌려 '+(op.beside?'기존 차도 옆에 놓았어요.':'다른 길과 이었어요.')+undo
  if(joined)return '다른 길과 이었어요.'+(event?.pointerType==='touch'?'':alone)
  if(op.beside)return (type==='end'?'길 끝을':'차도를')+' 기존 차도 옆에 놓았어요.'+undo
  if(op.stopped)return '건물 앞에서 멈췄어요.'
  if(type==='end')return '길 끝을 옮겼어요. 다른 길 가까이 끌면 이어져요.'
  if(type==='vertex')return '점을 옮겼어요.'+undo
  if(type==='remove')return '점을 지웠어요.'+undo
  if(type==='duplicate')return '복사본을 놓았어요.'+undo
  return what+({move:' 옮겼어요.',slide:' 옮겼어요.',rotate:' 돌렸어요.',delete:' 지웠어요.'}[type]||' 바꿨어요.')+undo
 }
 function aim(pos,step,duplicate,event){
  if(!selected())return
  const {x,y}=AtlasMapEdits.frame(selected()),plan=current().mapShapes
  const amount=v=>Math.round(v/(step||1))*(step||1)
  const op=carried(plan,amount(pos[0]-x),amount(pos[1]-y),step,event,{copy:duplicate})
  try{
   const next=AtlasMapEdits.modify(plan,index,op),crossings=op.marks&&nearCrossing(next,op.marks)?F.clearJunctions(next):{shapes:next,moved:[],removed:[]}
   $('snapGuide').innerHTML=preview(crossings.shapes,plan,duplicate?plan.length:index)+crossingMoves(crossings)+(op.marks||[]).map(p=>dot(p)).join('')
   if(op.marks||op.beside)readout(event,op.beside?'기존 차도 옆':'길과 이음')
   else $('readout').hidden=true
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
  if(points)tip(hint())
 }
 $('mapRemovePoint').onclick=()=>edit({type:'remove',vertex:point})
 return {mark,clear,cancel,follow,hint,hit,start,drag,selected,edit,sync,inspect,properties,aim,placeSite,placeCrossing,fitting,activeCode,
  solids,roadPreview,roadStart,buildingPlans,inTheWay,placeRoad,walkPlan,walkNote,walkIssue,walkAt,layWalks,choose,
  owns:hit=>hit.index===index&&(hit.part??null)===part}
}
return {attach}
})()
