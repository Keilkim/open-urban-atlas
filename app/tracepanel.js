// Personal offline build only. The panel and the recorder are excluded from
// the web bundle and from the default portable file.
(function(root){
'use strict'
const trace=root.AtlasDiagnostics
if(!trace)return
const cache=root.AtlasTraceCache
const $=id=>document.getElementById(id)
const badge=document.createElement('button')
badge.id='traceBadge'
badge.setAttribute('aria-haspopup','dialog')
badge.setAttribute('aria-controls','traceDialog')
badge.title='이 탭의 마우스 경로와 도면 축소본 · 기록 확인 및 중지'
document.querySelector('.topbar nav').before(badge)
const panel=document.createElement('dialog')
panel.id='traceDialog'
panel.setAttribute('aria-labelledby','traceTitle')
panel.innerHTML=`
 <div class="traceBar">
  <h2 id="traceTitle">개인용 사용 기록</h2>
  <select id="traceSession" aria-label="기록 시점" hidden><option value="current">이번 작업</option></select>
  <button id="tracePause"></button>
  <button id="traceClose" aria-label="사용 기록 닫기" autofocus>닫기</button>
 </div>
 <p class="traceInfo">작업마다 최근 240개 동작과 도면 축소본 16장까지 남깁니다. 입력한 글과 사진은 제외합니다.</p>
 <div class="traceLayout">
  <section class="traceReview">
   <div id="traceViewport">
    <div id="traceStage">
     <img id="traceImage" alt="도면과 편집 도구 위치를 단순화한 축소본" hidden>
     <svg id="tracePath" aria-hidden="true"><polyline/><circle r="6" hidden/></svg>
    </div>
   </div>
   <div class="traceBar tracePlayer">
    <button id="tracePlay">재생</button>
    <input id="traceIndex" aria-label="조작 순서" type="range" min="0" max="0" value="0">
    <span id="traceTime"></span>
   </div>
   <div id="traceFrameLabel"></div>
   <div class="traceBar"><strong id="traceAction"></strong>
    <button id="traceLead" hidden>직전 과정 보기</button>
   </div>
   <p id="traceResult"></p>
  </section>
  <section class="traceHistory">
   <div class="traceBar">
    <button id="traceAll" aria-pressed="true">전체</button>
    <button id="traceIssues" aria-pressed="false">확인할 장면</button>
   </div>
   <div id="traceList" aria-label="최근 조작"></div>
  </section>
 </div>
 <footer>
  <div class="traceBar traceLocal">
   <label><input type="checkbox" id="tracePersist" checked>이 브라우저에 기록 보관</label>
   <span id="traceRecovery"></span>
  </div>
  <div class="traceBar">
   <label><input type="checkbox" id="tracePictures" checked>내보낼 때 축소본 포함</label>
   <button id="traceDownload" class="mainAction">기록 내려받기</button>
   <button id="traceFolder">폴더에 자동 저장</button>
   <button id="traceClear">기록 모두 지우기</button>
  </div>
  <p id="traceStorage" role="status"></p>
 </footer>`
document.body.append(panel)
const types={click:'클릭',tap:'탭',drag:'드래그',context:'우클릭',move:'마우스 이동',wheel:'스크롤',
 pinch:'두 손가락',command:'단축키',search:'검색',property:'속성 변경',start:'시작',error:'오류'}
const time=ms=>[Math.floor(ms/60000),Math.floor(ms/1000)%60].map(n=>String(n).padStart(2,'0')).join(':')
let rows=[],frames=[],index=0,issuesOnly=false,animation=0,folder,timer,problem='',notice=''
const include=()=>$('tracePictures').checked
const session=$('traceSession')
let past=[],review=null,loadId=0
function resetPast(){
 loadId++
 past=[];review=null
 session.replaceChildren(new Option('이번 작업','current'))
 session.hidden=true
}
async function loadPast(){
 const id=++loadId
 const records=await cache.previous()
 if(!panel.open||loadId!==id)return
 past=records
 for(const {id,report} of past){
  const date=new Date(report.startedAt).toLocaleString('ko-KR',{month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false})
  const n=report.events.filter(e=>e.issues.length).length
  session.add(new Option('이전 작업 · '+date+' · 확인 '+n+'건',id))
 }
 session.hidden=!past.length
 if(past.length)$('traceClear').disabled=false
}
session.onchange=()=>{
 review=past.find(p=>p.id===session.value)?.report
 issuesOnly=false
 refresh()
}
function storage(){
 const button=$('traceFolder')
 button.hidden=!!review||!root.AtlasFolder?.supported()
 button.textContent=folder?'폴더 저장 중지':'폴더에 자동 저장'
 $('tracePersist').checked=cache.enabled
 $('traceRecovery').classList.toggle('traceIssue',cache.state==='error')
 $('traceRecovery').textContent=cache.state==='error'?'브라우저에 저장할 수 없어요. 닫기 전에 기록을 내려받으세요.':
  cache.enabled?'최근 24시간 · 이전 작업 3개까지 표시 · 해제하면 보관본 삭제':'이 탭을 닫거나 새로고침하면 사라집니다.'
 $('traceStorage').textContent=problem||notice||(folder?
  '선택한 폴더에 이 탭의 기록을 저장합니다. '+(folder.saved?'최근 저장 완료':'저장 중…'):
  '외부로 전송하지 않습니다. 확인할 장면에는 정상적인 배치 제한도 포함됩니다.')
}
function writeSoon(){
 if(timer||!folder||trace.paused)return
 timer=setTimeout(save,1100)
}
async function save(){
 const active=folder
 if(!active)return
 clearTimeout(timer);timer=null
 if(active.busy){active.again=true;return}
 active.busy=true
 try{
  await active.writer.write(JSON.stringify(trace.snapshot(include())))
  active.saved=true
 }catch{
  if(active===folder){
   folder=null
   problem='폴더 저장이 중단됐어요. 기록을 내려받거나 새 폴더를 선택하세요.'
  }
 }finally{
  active.busy=false
  if(active===folder&&active.again){active.again=false;writeSoon()}
  storage();status()
 }
}
function status(){
 const list=trace.snapshot(false).events
 const count=list.filter(e=>e.issues.length).length
 const label=trace.paused?'기록 정지':'기록 중'
 const error=problem||cache.state==='error'
 const location=folder?'폴더':cache.state==='error'||!cache.enabled?'이 탭만':'브라우저'
 const text=(trace.paused?label:location==='이 탭만'?location:label)+(count?' '+count:'')
 if(badge.textContent!==text)badge.textContent=text
 badge.dataset.cache=cache.state
 badge.dataset.state=trace.paused?'paused':error?'error':'active'
 badge.dataset.location=trace.paused||location==='이 탭만'?'':location
 badge.title='개인 진단용 · '+label+' · '+location+' · 클릭하여 확인 및 중지'
 badge.setAttribute('aria-label',badge.title+' · 확인할 장면 '+count+'개')
 $('tracePause').textContent=trace.paused?'기록 재개':'기록 중지'
}
function stop(){
 cancelAnimationFrame(animation)
 animation=0
 $('tracePlay').textContent='재생'
}
function view(row,elapsed=Infinity){
 const frame=frames.findLast(f=>f.event<row.id||f.event===row.id&&
  (elapsed===Infinity||f.phase==='during'&&f.elapsed<=elapsed))
 const image=$('traceImage')
 if(frame){
  if(image.getAttribute('src')!==frame.image)image.src=frame.image
 }else image.removeAttribute('src')
 image.hidden=!frame
 $('traceFrameLabel').textContent=frame?(frame.event!==row.id?'이전 화면 참고':frame.phase==='during'?'드래그 중 화면':'조작 후 화면')+
  ' · '+time(frame.ms)+' · 글자와 사진 제외':'저장된 화면 없음 · 경로만 표시'
 const [w,h]=row.after?.viewport||row.before?.viewport||[innerWidth,innerHeight]
 const stage=$('traceStage'),svg=$('tracePath')
 stage.style.aspectRatio=w+'/'+h
 stage.style.maxWidth=(270*w/h)+'px'
 svg.setAttribute('viewBox','0 0 '+w+' '+h)
 const points=(row.path||[]).filter(p=>p[0]<=elapsed).map(p=>[p[1]*w/1000,p[2]*h/1000])
 svg.firstElementChild.setAttribute('points',points.map(p=>p.join(',')).join(' '))
 const dot=svg.lastElementChild
 dot.toggleAttribute('hidden',!points.length)
 if(points.length){
  dot.setAttribute('cx',points.at(-1)[0])
  dot.setAttribute('cy',points.at(-1)[1])
  dot.setAttribute('r',Math.max(5,w/85))
 }
}
function select(next){
 $('traceLead').hidden=!rows[next]?.issues.length||rows[next].id===(review||trace.snapshot(false)).events[0]?.id
 if(!rows.length){
  $('traceViewport').hidden=true
  $('traceAction').textContent=issuesOnly?'확인할 장면이 없습니다.':'기록이 없습니다.'
  for(const id of ['traceTime','traceFrameLabel','traceResult'])$(id).textContent=''
  return
 }
 $('traceViewport').hidden=false
 index=next
 const row=rows[index]
 $('traceIndex').value=index
 $('traceTime').textContent=(index+1)+' / '+rows.length
 $('traceAction').textContent=[time(row.ms),types[row.type],row.target,row.result].filter(Boolean).join(' · ')
 const state=row.before?.tool?'사용 도구 · '+row.before.tool:''
 const delta=row.before&&row.after?'물체 '+row.before.objects+' → '+row.after.objects+'개':''
 const hints=row.issues.map(s=>s.message+(s.line?' ('+s.line+'행)':''))
 $('traceResult').textContent=[...hints,[state,delta].filter(Boolean).join('  ·  ')].filter(Boolean).join('\n')
 view(row)
 const list=$('traceList')
 list.querySelector('[aria-current]')?.removeAttribute('aria-current')
 const button=list.children[rows.length-1-index]
 button.setAttribute('aria-current','true')
 if(button.offsetTop<list.scrollTop||button.offsetTop+button.offsetHeight>list.scrollTop+list.clientHeight)
  list.scrollTop=Math.max(0,button.offsetTop-list.clientHeight/2)
}
function refresh(preferred){
 stop()
 const snapshot=review||trace.snapshot()
 frames=snapshot.frames
 const marked=snapshot.events.filter(e=>e.issues.length)
 rows=issuesOnly?marked:snapshot.events
 $('traceAll').textContent='전체 '+snapshot.events.length
 $('traceIssues').textContent='확인할 장면 '+marked.length
 $('traceIssues').setAttribute('aria-pressed',String(issuesOnly))
 $('traceAll').setAttribute('aria-pressed',String(!issuesOnly))
 $('tracePlay').disabled=$('traceIndex').disabled=!rows.length
 $('traceIndex').max=Math.max(0,rows.length-1)
 $('traceDownload').disabled=!snapshot.events.length
 $('traceClear').disabled=!snapshot.events.length&&!past.length
 const list=$('traceList')
 list.replaceChildren()
 for(let i=rows.length-1;i>=0;i--){
  const entry=rows[i],button=document.createElement('button')
  button.textContent=time(entry.ms)+'　'+entry.target
  const summary=document.createElement('small')
  summary.textContent=entry.issues[0]?.message||entry.result
  if(entry.issues.length)summary.className='traceIssue'
  button.append(summary)
  button.onclick=()=>{stop();select(i)}
  list.append(button)
 }
 const idx=rows.findIndex(row=>row.id===preferred)
 select(idx<0?rows.length-1:idx)
 storage();status()
}
function play(until=rows.length-1){
 if(animation){stop();select(index);return}
 if(index===rows.length-1&&rows.length>1)select(Math.max(0,index-5))
 $('tracePlay').textContent='일시 정지'
 let start=performance.now(),last=-1
 function tick(t){
  const row=rows[index],elapsed=t-start
  const duration=Math.min(1800,Math.max(250,row.duration||0))
  if(t-last>=60){
   view(row,elapsed<duration?elapsed/duration*(row.duration||0):Infinity)
   last=t
  }
  if(elapsed>duration+680){
   if(index>=until){stop();return}
   select(index+1);start=t
  }
  animation=requestAnimationFrame(tick)
 }
 animation=requestAnimationFrame(tick)
}
trace.subscribe(()=>{
 status();writeSoon();cache.schedule()
 if(panel.open&&!review)refresh(rows[index]?.id)
})
cache.subscribe(reason=>{
 if(reason==='erase'){
  clearTimeout(timer);timer=null;folder=null
  resetPast()
  notice='다른 탭에서 사용 기록을 지웠습니다.'
 }
 status()
 if(panel.open){
  storage()
  if(!cache.enabled&&past.length){resetPast();refresh()}
  if(reason==='erase')$('traceImage').removeAttribute('src')
 }
})
badge.onclick=()=>{
 trace.flush()
 panel.showModal()
 issuesOnly=false
 refresh()
 loadPast()
}
panel.addEventListener('close',()=>{
 stop()
 resetPast()
 rows=[];frames=[];notice=''
 $('traceImage').removeAttribute('src')
 $('traceList').replaceChildren()
})
$('traceClose').onclick=()=>panel.close()
$('tracePlay').onclick=()=>play()
$('traceLead').onclick=()=>{
 const selected=rows[index].id
 issuesOnly=false
 refresh(selected)
 const until=index
 select(Math.max(0,until-4))
 play(until)
}
$('traceIndex').oninput=e=>{stop();select(+e.target.value)}
$('traceIssues').onclick=()=>{issuesOnly=true;refresh()}
$('traceAll').onclick=()=>{issuesOnly=false;refresh(rows[index]?.id)}
$('tracePause').onclick=()=>{
 cache.pause(!trace.paused)
 if(trace.paused&&folder)save()
}
$('tracePictures').onchange=()=>{if(folder)save()}
$('tracePersist').onchange=e=>{
 resetPast()
 cache.setEnabled(e.target.checked)
 refresh()
}
$('traceClear').onclick=()=>{
 clearTimeout(timer);timer=null
 const linked=!!folder
 folder=null
 resetPast()
 trace.clear()
 cache.clear()
 $('traceImage').removeAttribute('src')
 $('tracePath').firstElementChild.removeAttribute('points')
 problem=''
 notice=linked?'폴더 저장을 중지했습니다. 기존 파일은 폴더에 남아 있어요.':'사용 기록을 지웠습니다. 도면은 그대로입니다.'
 storage();status()
}
$('traceDownload').onclick=()=>{
 const link=document.createElement('a')
 const report=review||trace.snapshot()
 link.href=URL.createObjectURL(new Blob([JSON.stringify(include()?report:{...report,frames:[]})],{type:'application/json'}))
 link.download='atlas-trace-'+Date.now()+'.json'
 link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),10000)
}
$('traceFolder').onclick=async()=>{
 problem='';notice=''
 if(folder){clearTimeout(timer);timer=null;folder=null;storage();status();return}
 try{
  const directory=await root.showDirectoryPicker({id:'atlas-trace',mode:'readwrite'})
  folder={writer:root.AtlasFolder.create(directory,{diagnostics:true})}
  storage();save()
 }catch(e){
  if(e.name!=='AbortError')problem='폴더를 열 수 없습니다. 기록 내려받기를 이용하세요.'
  storage();status()
 }
}
root.addEventListener('pagehide',()=>{if(folder&&!trace.paused)save()})
status()
})(globalThis)
