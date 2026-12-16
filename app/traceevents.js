// Loaded only by the personal offline build. Retain a rolling timeline in
// this tab with optional browser recovery. Never serialize an input value.
(function(root){
'use strict'
if(location.protocol!=='file:'||root.top!==root)return
const $=id=>document.getElementById(id),now=()=>Math.round(performance.now())
const sessionStart=Date.now(),maxEvents=240,maxFrames=16
const events=[],frames=[]
let serial=0,revision=0,epoch=0,provider,update=()=>{},paused=false
let gesture,hover,pending,hoverTimer,searchTimer,wheelTimer,wheel,frameTimer,checkTimer,dragTimer
let capturing=false,lastCapture=-1000
const reasons={
 crossing:'횡단보도를 놓을 수 있는 차도 구간을 찾지 못했어요.',
 curb:'턱낮춤을 놓을 수 있는 높은 보도 경계를 찾지 못했어요.',
 lowered:'이미 낮아진 구간에 다시 턱낮춤을 시도했어요.',
 mount:'이 부품을 설치할 수 있는 물체를 찾지 못했어요.',
 'different-curb':'처음 선택한 턱과 다른 경계까지 끌었어요.',
 overlap:'다른 물체와 겹쳐 배치가 제한됐어요.',placement:'이 위치나 크기로는 적용할 수 없었어요.'
}
const buttons={
 pointer:'선택',pan:'화면 이동',blank:'새 화면',load:'열기',save:'저장',saveStatus:'저장 위치',
 increase:'확대',decrease:'축소',fit:'화면 맞춤',undo:'실행 취소',redo:'다시 실행',more:'추가 도구',
 reset:'예제 열기',help:'도움말',manage:'에셋 관리',analyze:'연결 분석',newDrawing:'이미지로 만들기',
 groundMode:'폭 또는 바닥 설정',chooseView:'장면 시점',turnObject:'물체 회전',turnPick:'배치 회전',
 pickSettings:'배치 설정',toggleProperties:'선택 속성',finishPick:'배치 완료',moveHere:'이동',addDetail:'부품 추가',
 remove:'삭제',copy:'복제',filterToggle:'검색 필터',clearSearch:'검색 초기화',snap:'스냅',snapStepButton:'격자 간격',
 pavingHeight:'턱 있는 보도',flatHeight:'평면 보도',paveArea:'보도 영역',paveLine:'보도 선',paint:'스타일',splitGround:'분리',cancelMove:'이동 취소',
 roadWidth:'차도 폭',walkWidth:'보도 폭',walkHeight:'보도 높이',crossingMode:'횡단 방식',lowering:'횡단부 낮춤',
 walkMore:'보도 폭 늘리기',walkLess:'보도 폭 줄이기',cornerStyle:'코너 모양',cornerRadius:'코너 반경',
 rampWidth:'턱낮춤 폭',roadClass:'도로 기능',trafficIslands:'교통섬',edgeLines:'가장자리 흰선',centerLines:'중앙선',
 treeHeight:'나무 높이',treeGuard:'나무 보호대',autoFace:'자동 방향',curbAccess:'보도 턱 자동 낮춤',
 startFolder:'자동 저장 폴더 지정',offerFolder:'자동 저장 폴더 지정',startLocal:'브라우저에만 저장',
 startRoad:'차도 그리기 시작',startWalk:'보도 깔기',startSite:'대지 깔기',startKits:'세트 보기',gridBtn:'격자 표시',peekBtn:'가린 곳 보기',zoomPct:'기본 배율',
 used:'사용 중인 물체',mine:'내 도면',communityFilter:'공용 시설물',motionFilterButton:'조절 가능 여부',
 exitInspect:'속성 닫기',endDetails:'목록으로 돌아가기',environment:'낮과 밤',sunPad:'빛의 방향과 높이',
 noLight:'효과 끄기',closeLight:'환경 닫기'
}
const sizes={roadWidthMm:'차도 폭',walkWidthMm:'보도 폭',widthMm:'폭',depthMm:'깊이',heightMm:'높이',floors:'층수',lengthMm:'길이'}
const modes={standard:'일반 횡단',diagonal:'대각 횡단',scramble:'스크램블'}
const names={'curb.ramp':'턱낮춤','road.straight':'연속 차도','sidewalk.paving':'보도블록',
 'road.intersection.four_way':'사거리','crossing.zebra':'횡단보도 단품'}
function asset(code){
 if(!code)return ''
 if(Object.hasOwn(names,code))return names[code]
 const items=root.ATLAS?.items
 return items&&Object.hasOwn(items,code)?items[code].nameKo:'사용자 시설물'
}
function target(node){
 const a=node.closest('button,input,select,[data-grip],[data-part],[role=option],.unit,#sunPad')
 if(!a)return node.closest('#canvas')?'도면':node.closest('#library')?'에셋 목록':'편집 화면'
 const d=a.dataset
 if(d.next&&Object.hasOwn(root.AtlasShelves.actions,d.next))return root.AtlasShelves.actions[d.next][1]
 if(d.variant==='complex')return '아파트 단지'
 if(a.id==='finishPick'||a.id==='exitPick')return $('finishPick').textContent==='취소'?'배치 취소':'배치 완료'
 if(d.code)return asset(d.code)
 if(d.sky||d.quickSky)return ({day:'낮',dusk:'노을',night:'밤',off:'효과 끄기'})[d.sky||d.quickSky]||'시간대'
 if(d.light)return ({time:'시간대',height:'빛 높이',shadow:'그림자 농도',lamps:'가로등과 불빛',windows:'실내등',tint:'조명 색'})[d.light]||'빛 조절'
 if(d.shelf)return '분류 · '+({all:'기본',road:'길',building:'건물',nature:'나무',transit:'교통',people:'사람',stuff:'시설',kits:'세트'})[d.shelf]
 if(d.grip||d.dimension)return sizes[d.grip||d.dimension]||'크기'
 if(d.part)return ({ramp:'턱낮춤',walk:'횡단보도',paving:'코너 보도',diagonal:'대각 횡단보도'})[d.part]||'교차로 일부'
 if(d.crossMode)return modes[d.crossMode]
 if(d.lower)return (d.lower==='all'?'전체':'이 코너')+(a.ariaPressed==='true'?' 턱 복원':' 턱낮춤')
 if(d.angle||d.orbit||a.id==='resetView')return '시점 전환'
 if(a.classList.contains('unit'))return '물체'
 return buttons[a.id]||(a.matches('select,input,[role=option]')?'속성 변경':'도구')
}
function read(){
 const s=provider?.()||{}
 const state={tool:s.aim?'이동':s.site?'대지':asset(s.pick)||(s.tool==='pan'?'화면 이동':'선택'),
  selected:asset(s.selectedCode),objects:s.objects||0,view:s.view,zoom:s.zoom,turn:s.turn,
  panels:['pickTools','objectTools','inspector','secondary','lightPanel','paletteDirections','choiceList','startHere','junctionTools','filters']
   .filter(id=>$(id)?.hidden===false),viewport:[innerWidth,innerHeight],
  active:['snap','gridBtn','peekBtn','used','mine','communityFilter','paveArea','paveLine'].filter(id=>$(id)?.getAttribute('aria-pressed')==='true')}
 const key=JSON.stringify([revision,state,s.selection,s.offset,s.part,$('tiles')?.childElementCount,
    document.querySelector('#pickJunction [data-cross-mode][aria-pressed=true]')?.dataset.crossMode,
    document.querySelector('#pickJunction [data-lower]')?.ariaPressed,
    document.querySelector('#lightPanel [data-sky][aria-pressed=true]')?.dataset.sky,
    document.querySelector('#categories [aria-pressed=true]')?.dataset.shelf,!!document.querySelector('dialog[open]')])
 return {state,key,revision,placing:!!(s.pick||s.aim)}
}
function allowed(){return !paused&&!document.hidden&&!document.querySelector('dialog[open]')}
const excluded=node=>!node?.closest||node.closest('#traceBadge,dialog,input:not([type=range],[type=checkbox]),textarea,[contenteditable],[data-private]')
function snapshot(includeFrames=true){
 return {format:'open-urban-atlas-trace/1',startedAt:new Date(sessionStart).toISOString(),
  coordinates:'viewport-per-1000',events:events.slice(),frames:includeFrames?frames.slice():[]}
}
function keepFrame(row,ms,image,phase,elapsed){
 if(!image||!events.includes(row))return
 frames.push({event:row.id,ms,image,phase,elapsed})
 if(frames.length>maxFrames)frames.shift()
 update()
}
// Sample once during a long stroke. Never serialize a scene in a pointermove.
async function midway(g){
 if(!allowed()||capturing||gesture!==g||g.multi||g.path.length<2||now()-lastCapture<400)return
 const generation=epoch,ms=now()
 capturing=true
 lastCapture=ms
 try{
  const image=await root.AtlasTraceFrame.capture()
  if(epoch!==generation||!image)return
  if(g.row)keepFrame(g.row,ms,image,'during',ms-g.at)
  else if(gesture===g||pending===g)g.mid={ms,image}
 }finally{capturing=false}
}
function capture(row){
 clearTimeout(frameTimer)
 // Do not associate a later edit with an earlier click. Busy intervals
 // may have no frame, while their gesture and result are still logged.
 const generation=epoch
 frameTimer=setTimeout(async()=>{
  if(!allowed()||gesture||epoch!==generation||events.at(-1)!==row)return
  if(capturing){capture(row);return}
  capturing=true
  lastCapture=now()
  try{
   const image=await root.AtlasTraceFrame.capture()
   if(epoch===generation&&!paused)keepFrame(row,lastCapture,image,'after')
  }finally{capturing=false}
 },Math.max(55,450-(now()-lastCapture)))
}
function append(data,check=true){
 if(paused)return
 const row={id:++serial,ms:now(),issues:[],...data}
 events.push(row)
 if(events.length>maxEvents)events.shift()
 while(frames.length&&frames[0].event<events[0].id)frames.shift()
 update()
 capture(row)
 if(!check)return row
 clearTimeout(checkTimer)
 checkTimer=setTimeout(()=>{
  if(!allowed()||gesture||events.at(-1)!==row)return
  const problems=root.AtlasTraceChecks.inspect(provider?.().units)
  if(problems.length){row.issues.push(...problems);update()}
 },115)
 return row
}
function start(label,source,e){
 const g={label,source,at:now(),before:read(),path:[],canvas:!!e?.target.closest('#canvas')}
 if(e)point(g,e,true)
 return g
}
function point(g,e,force=false){
 if(e.clientX<0||e.clientY<0||e.clientX>innerWidth||e.clientY>innerHeight)return
 const dt=now()-g.at,tail=g.path.at(-1)
 if(!force&&tail&&dt-tail[0]<75)return
 if(g.path.length>=64)g.path=g.path.filter((_,i)=>i%2===0)
 g.path.push([dt,Math.round(e.clientX*1000/innerWidth),Math.round(e.clientY*1000/innerHeight)])
}
function finish(g){
 if(paused||!g)return
 const after=read(),before=g.before,edited=after.revision!==before.revision
 const changed=after.key!==before.key,previous=events.findLast(r=>!['move','error'].includes(r.type))
 const type=g.type||'click',issues=[]
 const failed=g.failure,drag=type==='drag'
 let result=edited?'변경 적용':changed?'화면 변경':'변화 없음'
 const count=after.state.objects-before.state.objects
 if(edited&&count)result=count>0?count+'개 추가':-count+'개 제거'
 if(edited&&g.label==='새 화면')result='빈 도면으로 전환'
 if(type==='property'&&before.placing&&!edited)result='배치 설정 변경'
 if(g.bound){
  issues.push({code:'size-limit',message:g.bound+'을 벗어난 크기를 입력했어요.'})
  result=edited?'크기 조정 적용':'입력 제한'
 }
 if(g.cancelled)result='취소'
 else if(failed&&failed!=='existing'&&reasons[failed]){
  result=edited?'일부 적용':'적용 제한'
  issues.push({code:failed,message:reasons[failed]})
 }else if(failed==='existing')result='기존 물체 선택'
 else if(g.label==='실행 취소'&&edited&&previous?.edited&&previous.target!=='실행 취소'&&now()-previous.ms<2400){
  issues.push({code:'quick-undo',message:'바로 전 변경을 되돌렸어요. 예상한 결과였는지 확인해 보세요.'})
 }else if(type==='move')result='이동 경로'
 else if(!changed&&!g.multi&&type!=='wheel'){
  const a=previous?.path?.[0],b=g.path[0]
  const near=a&&b&&Math.hypot((a[1]-b[1])*innerWidth,(a[2]-b[2])*innerHeight)<32000
  const same=near&&previous.control===g.label&&previous.before?.tool===before.state.tool&&now()-previous.ms<2300
  if(same&&previous.result==='변화 없음')issues.push({code:'repeat',message:'같은 대상을 연달아 눌렀지만 편집 상태가 바뀌지 않았어요.'})
  else if(g.canvas&&(drag||before.placing))issues.push({code:'no-change',message:'조작 후 도면이나 선택에 변화가 없었어요.'})
 }
 let label=g.label
 if(g.canvas&&type!=='move'){
  const name=g.item||before.state.tool
  const tasks={road:'차도 그리기',pave:'보도 깔기',lower:'턱낮춤',site:'대지 그리기',
   resize:name+' '+label+' 조절',lot:name+' 배치',move:name+(drag?' 이동':' 선택'),
   piece:label+(drag?' 편집':' 선택'),pan:drag?'화면 이동':'빈 곳 선택'}
  label=g.multi?'화면 확대·이동':tasks[g.mode]||(before.placing?before.state.tool+' 배치':label)
 }
 g.row=append({type,source:g.source,target:label,control:g.label,duration:g.duration??now()-g.at,path:g.path,
  before:before.state,after:after.state,edited,result,issues})
 if(g.mid)keepFrame(g.row,g.mid.ms,g.mid.image,'during',g.mid.ms-g.at)
}
function flush(){
 if(pending){const g=pending;pending=null;finish(g)}
 if(wheel){const g=wheel;wheel=null;finish(g)}
}
function resetHover(record=false){
 clearTimeout(hoverTimer)
 const g=hover
 hover=null
 if(record&&g&&g.path.length>1){g.type='move';finish(g)}
}
function stopInputs(){
 gesture=pending=wheel=null
 resetHover()
 for(const timer of [wheelTimer,checkTimer,frameTimer,searchTimer,dragTimer])clearTimeout(timer)
}
function defer(g,delay=0){
 pending=g
 setTimeout(()=>{if(pending===g)flush()},delay)
}
function down(e){
 if(!allowed()||excluded(e.target))return
 if(gesture){if(e.pointerType==='touch')gesture.multi=true;return}
 flush()
 resetHover(true)
 gesture=start(target(e.target),e.pointerType,e)
 gesture.pointer=e.pointerId
 gesture.button=e.button
 const current=gesture
 if(current.canvas)dragTimer=setTimeout(()=>midway(current),650)
}
function move(e){
 if(paused||document.hidden||excluded(e.target))return
 if(gesture){
  if(e.pointerId===gesture.pointer)point(gesture,e)
  return
 }
 if(e.buttons||e.pointerType==='touch'||!allowed())return
 if(!hover)hover=start(target(e.target),e.pointerType,e)
 else point(hover,e)
 clearTimeout(hoverTimer)
 hoverTimer=setTimeout(()=>resetHover(allowed()),420)
}
function up(e){
 if(!gesture||e.pointerId!==gesture.pointer)return
 clearTimeout(dragTimer)
 const g=gesture
 gesture=null
 point(g,e,true)
 g.duration=now()-g.at
 const [first,last]=[g.path[0],g.path.at(-1)]
 const moved=first&&last&&g.path.some(p=>Math.hypot((p[1]-first[1])*innerWidth,(p[2]-first[2])*innerHeight)>4500)
 g.type=g.multi?'pinch':g.button===2?'context':moved?'drag':e.pointerType==='touch'?'tap':'click'
 g.cancelled=e.type==='pointercancel'
 // On touchscreens the synthesized click can arrive after pointerup's
 // first timer. Wait for that click, with a fallback for suppressed taps.
 defer(g,g.type==='tap'&&!g.canvas&&!g.cancelled?450:0)
}
function key(e){
 if(e.repeat||e.isComposing||!allowed()||excluded(e.target)||e.target.closest('input,select')||e.altKey)return
 // Only the editor's commands. Never retain a key, character or input value.
 const label=e.metaKey||e.ctrlKey?({KeyZ:e.shiftKey?'다시 실행':'실행 취소',KeyY:'다시 실행',KeyS:'저장'})[e.code]:
  ({Escape:'취소',KeyR:'회전',Backspace:'삭제',Delete:'삭제'})[e.code]
 if(!label)return
 flush();resetHover()
 if(label==='취소'&&gesture){gesture.cancelled=true;return}
 const g=start(label,'keyboard')
 g.type='command'
 defer(g)
}
function problem(code,message,line){
 if(paused||events.at(-1)?.issues[0]?.code===code&&now()-events.at(-1).ms<2000)return
 append({type:'error',target:'편집기',result:'오류',issues:[{code,message,line}]},false)
}
root.addEventListener('error',e=>{
 if(e.target===root){
  const kind=e.error?.name
  const prefix=['TypeError','RangeError','ReferenceError','SyntaxError'].includes(kind)?kind+' · ':''
  problem('script',prefix+'편집기 실행 중 오류가 발생했어요.',Number(e.lineno)||undefined)
 }
 else if(e.target?.matches?.('img,script,link'))problem('resource','화면에 필요한 파일을 불러오지 못했어요.')
},true)
root.addEventListener('unhandledrejection',()=>problem('promise','비동기 작업이 끝나지 못했어요.'))
root.addEventListener('pointerdown',down,true)
// The canvas has chosen the drag mode by the time the event bubbles here.
root.addEventListener('pointerdown',e=>{
 if(!gesture?.canvas||e.pointerId!==gesture.pointer)return
 const s=provider?.()
 gesture.mode=s?.mode
 gesture.item=asset(s?.selectedCode)
})
root.addEventListener('pointermove',move,{capture:true,passive:true})
for(const name of ['pointerup','pointercancel'])root.addEventListener(name,up,true)
root.addEventListener('click',()=>{
 if(pending?.type==='tap')defer(pending)
},true)
root.addEventListener('keydown',key,true)
// Observe a committed property change before the inspector redraws. Keep
// only the known control label and native limit flags, never the input.
root.addEventListener('change',e=>{
 const field=e.target
 if(!allowed()||!field.matches?.('#inspector input[type=number],#inspector select'))return
 flush()
 const g=start(target(field),'inspector')
 g.type='property'
 if(field.validity.rangeOverflow)g.bound='최댓값'
 if(field.validity.rangeUnderflow)g.bound='최솟값'
 defer(g)
},true)
root.addEventListener('wheel',e=>{
 if(!allowed()||excluded(e.target)||gesture)return
 if(!wheel){flush();resetHover();wheel=start(target(e.target),'wheel',e);wheel.type='wheel'}
 clearTimeout(wheelTimer)
 wheelTimer=setTimeout(flush,160)
},{capture:true,passive:true})
$('query').addEventListener('input',()=>{
 if(!allowed())return
 clearTimeout(searchTimer)
 searchTimer=setTimeout(()=>{
  if(!allowed())return
  const empty=!$('tiles').childElementCount
  append({type:'search',target:'에셋 검색',result:empty?'검색 결과 없음':'목록 변경',
   issues:empty?[{code:'empty',message:'일치하는 에셋을 찾지 못했어요.'}]:[]})
 },550)
})
new MutationObserver(()=>{
 if($('saveStatus').dataset.state==='error')problem('save','작업 자동 저장에 실패했어요.')
}).observe($('saveStatus'),{attributes:true,attributeFilter:['data-state']})
root.addEventListener('blur',()=>{flush();resetHover();gesture=null})
function started(){if(!paused)append({type:'start',target:'편집기 열기',result:'시작',after:read().state})}
if(document.readyState==='complete')setTimeout(started,0)
else root.addEventListener('load',started,{once:true})
root.AtlasDiagnostics={
 connect(fn){provider=fn},edit(){revision++},
 block(code){if(pending||gesture)(pending||gesture).failure=code},
 subscribe(fn){update=fn},snapshot,flush,
 get paused(){return paused},
 pause(value){stopInputs();epoch++;paused=value;update()},
 clear(){stopInputs();epoch++;events.length=0;frames.length=0;update()}
}
})(globalThis)
