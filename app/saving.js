// The editor hands over completed edits, never a live gesture or the undo stack.
// A project owns its destination even when another document replaces it mid-write.
window.AtlasSaving=(()=>{
'use strict'
const $=id=>document.getElementById(id),drafts=window.AtlasDrafts,folders=window.AtlasFolder
const time=t=>new Date(t).toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit',second:'2-digit'})
const date=t=>new Date(t).toLocaleDateString('ko-KR',{month:'short',day:'numeric'})+' '+time(t)
// Suggest a clean-up past this many recovery drafts. Nothing is deleted
// without the person confirming it.
const keepDrafts=30
function project(title=''){
 return {title,token:drafts.id(),meta:null,writer:null,chosen:false,version:0,local:0,disk:0,localError:'',diskError:''}
}
// Keep this flag in the undoable workspace, never in an exported scene.
const example=title=>({...project(title),example:true})
function attach({capture,open,ready}){
 const menu=$('saveMenu'),recent=$('draftMenu'),status=$('saveStatus')
 const available=folders.supported()
 let current=example('서울 사거리'),picking=false,started=false,offered=false,hasDrafts=false,listing=0
 // null until asked. Browsers may evict non-persistent site data under
 // storage pressure, or Safari after a week without a visit.
 let persisted=null,persistAsked=false
 const unsafe=new Set()
 // IndexedDB can be interrupted while a page is going away. Only then
 // use a tab-scoped last snapshot. Never serialize a file or directory handle.
 const rescueKey=token=>'atlas.pending.'+token
 function rescue(){
  const w=current
  if(!w.pendingText||w.local===w.version)return
  try{sessionStorage.setItem(rescueKey(w.token),w.pendingText)}
  catch{
   w.localError='탭을 닫기 전에 마지막 편집을 보관하지 못했습니다. 장면 JSON을 내려받아 두세요.'
   update()
  }
 }
 // Ask once, after the first draft reaches IndexedDB. Chrome decides
 // silently; Firefox may ask the person.
 function askPersist(){
  if(persistAsked)return
  persistAsked=true
  const storage=navigator.storage
  if(!storage?.persist){persisted=false;update();return}
  storage.persisted().then(done=>done||storage.persist()).then(done=>{persisted=!!done;update()},()=>{persisted=false;update()})
 }
 function warn(e){rescue();e.preventDefault();e.returnValue=true}
 window.addEventListener('pagehide',rescue)
 document.addEventListener('visibilitychange',()=>{if(document.hidden)rescue()})
 function check(work){
  if(work.local<work.version&&work.disk<work.version)unsafe.add(work)
  else unsafe.delete(work)
  if(unsafe.size)window.addEventListener('beforeunload',warn)
  else window.removeEventListener('beforeunload',warn)
 }
 // Only an opaque reference belongs in browser history. A new visitor never
 // opens somebody else's most recent scene just by visiting this address.
 function pointTo(meta){
  const id=meta?.id||null
  const atlasTab=current.token
  if(history.state?.atlasDraft===id&&history.state?.atlasTab===atlasTab)return
  try{history.replaceState({...history.state,atlasDraft:id,atlasTab},'')}catch{}
 }
 function update(){
  const w=current,writer=w.writer
  const demo=!!w.example
  $('exampleNote').hidden=!demo
  $('blank').classList.toggle('suggested',demo)
  $('startBlank').hidden=!demo
  const title=demo?w.title:'도시 작업본'
  if($('sceneTitle').textContent!==title)$('sceneTitle').textContent=title
  const problem=w.diskError||w.localError
  const pending=w.running||!!w.next
  const linked=!!writer
  const local=w.local===w.version&&!!w.version
  const disk=linked&&w.disk===w.version&&!!w.version
  const state=problem?'error':demo?'example':pending?'pending':local||disk?'saved':'idle'
  const ask=!demo&&available&&!w.chosen&&!linked
  const label=problem?'저장 확인':demo?(hasDrafts?'최근 작업':'예제'):pending?'저장 중':linked?'폴더 저장됨':w.version?'브라우저 저장됨':
   hasDrafts&&!started?'저장 · 최근 작업':ask?'폴더 지정':'자동 저장'
  if(status.textContent!==label)status.textContent=label
  status.dataset.state=state
  status.dataset.pick=String(state==='idle'&&ask&&!(hasDrafts&&!started))
  // The status always opens the same dialog. Choosing a folder happens there.
  let detail=linked?writer.folder+' / '+writer.name:
   !available?'이 브라우저는 폴더 지정을 지원하지 않습니다. JSON을 내려받아 보관하세요.':
   w.restored?'다시 폴더를 선택하면 원본과 별도의 작업 파일을 만듭니다.':
   '폴더를 지정하면 이 작업 전용 JSON 파일이 생깁니다.'
  if(demo)detail='새 화면에서 시작하면 편집할 때마다 저장돼요. 지금 편집한 예제는 아래에서 JSON으로 내려받을 수 있어요.'
  else if(local)detail+='\n브라우저 복구본 · '+time(w.meta.time)
  else if(!w.localError)detail+='\n편집할 때마다 이 브라우저에 복구본을 남깁니다.'
  if(!demo&&!linked&&persisted===false)detail+='\n저장 공간이 부족하거나 오래 방문하지 않으면 브라우저가 복구본을 지울 수 있어요. 중요한 작업은 폴더를 지정하거나 JSON으로 받아 두세요.'
  const where=disk?'폴더에 저장됨':linked?'폴더에 저장 중':local?'이 브라우저에 저장됨':'자동 저장'
  $('saveWhere').textContent=demo?'예제는 자동 저장되지 않아요':where
  $('saveDetail').textContent=detail
  $('saveProblem').hidden=!problem
  $('saveProblem').textContent=[w.diskError,w.localError].filter(Boolean).join(' ')
  status.title=problem||detail
  status.setAttribute('aria-label',label+' · 저장 위치와 최근 작업')
  $('chooseFolder').hidden=demo||!available
  $('chooseFolder').disabled=picking
  $('chooseFolder').lastChild.textContent=linked?'폴더 변경':'폴더 지정'
  $('browserOnly').hidden=demo||!available||(!linked&&w.chosen&&!problem)
  $('browserOnly').textContent=linked?'폴더 저장 중지':'브라우저에만 저장'
  $('startStorage').hidden=!ask
  $('startFolder').disabled=picking
  $('offerFolder').hidden=!ask||!offered
  $('offerFolder').disabled=picking
  $('startMessage').textContent=problem||(ask?'이 브라우저에 자동 저장돼요. 폴더에도 저장할 수 있어요.':
   linked?'편집할 때마다 선택한 폴더에 저장합니다.':'편집할 때마다 이 브라우저에 저장합니다.')
 }
 function folderFailure(error){
  if(['InvalidModificationError','NotFoundError','NoModificationAllowedError'].includes(error.name))
   return '파일이 바뀌었거나 다른 곳에서 사용 중이라 덮어쓰지 않았습니다. 폴더를 다시 지정해 새 파일로 저장하세요.'
  return '폴더에 저장하지 못했습니다. 권한과 여유 공간을 확인하거나 JSON을 내려받으세요.'
 }
 // One in-flight and one newest snapshot per project. Slow writes cannot
 // finish out of order, or commit a later project's contents by accident.
 async function drain(w){
  if(w.running)return
  w.running=true
  while(w.next){
   const {version,text,details,writer}=w.next
   w.next=null
   const local=drafts.put(w.fork?null:w.meta,details,text).then(meta=>{
    w.fork=false
    if(version===w.version){
     w.pendingText=null
     try{sessionStorage.removeItem(rescueKey(w.token))}catch{}
    }
    w.meta=meta;w.local=version;w.localError=''
    if(w===current)pointTo(meta)
    hasDrafts=true
    askPersist()
    check(w)
   }).catch(()=>{
    w.localError='브라우저에 저장하지 못했습니다. 저장 공간과 사이트 설정을 확인하거나 JSON을 내려받으세요.'
   })
   const disk=writer?.write(text).then(()=>{
    w.disk=version
    check(w)
   }).catch(error=>{
    if(w.writer!==writer)return
    w.writer=null;w.diskError=folderFailure(error)
    if(w.next?.writer===writer)w.next.writer=null
   })
   await Promise.all([local,disk])
  }
  w.running=false
  check(w)
  if(w===current)update()
 }
 function changed(){
  started=true
  const w=current
  if(w.example)return
  const version=++w.version
  check(w)
  try{
   const {data,label}=capture()
   const details={title:w.title||label,count:data.objects.length+(data.mapShapes?.length||0)}
   w.pendingText=JSON.stringify(data)
   pointTo(w.meta)
   w.next={version,details,text:w.pendingText,writer:w.writer}
   drain(w)
  }catch{
   w.localError='작업을 저장할 수 없습니다. 장면 JSON 내보내기를 시도하세요.'
  }
  update()
 }
 function switchTo(next){
  const previous=current
  started=true
  offered=false
  current=next
  pointTo(current.meta)
  update()
  return previous
 }
 async function choose(){
  if(current.example||picking||!ready())return
  const w=current
  picking=true
  try{
   const directory=await folders.pick()
   if(w!==current||!ready())return
   w.writer=folders.create(directory)
   w.chosen=true;w.diskError='';w.disk=0
   changed()
   menu.close()
  }catch(error){
   if(w!==current||error.name==='AbortError')return
   w.diskError='폴더를 열 수 없습니다. 쓰기 권한을 허용하거나 브라우저 저장을 선택하세요.'
   if(!menu.open)menu.showModal()
  }finally{picking=false;update()}
 }
 function localOnly(){
  if(current.example||!ready())return
  current.chosen=true;current.writer=null;current.diskError=''
  if(current.next)current.next.writer=null
  if(!current.meta||current.local!==current.version||current.localError)changed()
  menu.close();update()
 }
 function show(){
  if(!ready())return
  update();menu.showModal()
 }
 function offer(){
  if(offered)return
  started=offered=true;update()
 }
 function restore(record,startup=false){
  if(!record)throw Error('missing')
  const data=window.AtlasScene.decode(JSON.parse(record.text))
  const w=project(record.meta.title)
  w.meta=record.meta
  // Explicitly opening a recent project keeps the chosen snapshot available
  // to its original tab. Reloads continue the same revision when still current.
  w.fork=!startup
  w.local=w.version=1
  w.restored=true
  open(data,w,startup)
 }
 function rowButton(meta){
  const row=document.createElement('div')
  const resume=document.createElement('button'),remove=document.createElement('button')
  const title=document.createElement('strong'),subtitle=document.createElement('span')
  title.textContent=meta.title
  subtitle.textContent=date(meta.time)+' · '+meta.count+'개 배치'
  resume.dataset.resume=meta.id
  resume.append(title,subtitle)
  resume.onclick=async()=>{
   const token=listing
   try{
    const record=await drafts.read(meta.id)
    if(token!==listing||!recent.open)return
    restore(record)
    recent.close()
   }catch{$('draftMessage').textContent='작업을 열 수 없습니다. 다른 복구본을 선택하거나 JSON을 열어 주세요.'}
  }
  remove.textContent='삭제'
  remove.setAttribute('aria-label',meta.title+' 복구본 삭제')
  remove.onclick=async()=>{
   if(!window.confirm('브라우저의 이 복구본을 삭제할까요? 폴더의 파일은 그대로 남습니다.'))return
   try{
    await drafts.remove(meta)
    if(current.meta?.id===meta.id){
     current.meta=null;current.local=0
     if(!current.writer&&!current.running){current.version=0;current.disk=0}
     check(current)
     pointTo(null);update()
    }
    if(recent.open)browse()
   }catch{$('draftMessage').textContent='다른 탭에서 작업이 바뀌었거나 삭제할 수 없습니다. 목록을 다시 여세요.'}
  }
  row.append(resume,remove)
  return row
 }
 async function browse(){
  const token=++listing
  menu.close()
  if(!recent.open)recent.showModal()
  $('draftList').replaceChildren()
  $('draftMessage').textContent='불러오는 중…'
  try{
   const rows=await drafts.list()
   if(listing!==token||!recent.open)return
   hasDrafts=!!rows.length
   const used=await usage()
   if(listing!==token||!recent.open)return
   const counted=hasDrafts?'복구본 '+rows.length+'개'+(used?' · 사이트 저장 공간 약 '+used:'')+'. ':''
   $('draftMessage').textContent=hasDrafts?counted+'작업을 선택하면 이어서 편집할 수 있습니다.':'아직 저장된 작업이 없습니다.'
   const old=rows.slice(keepDrafts).filter(meta=>meta.id!==current.meta?.id)
   const list=rows.map(rowButton)
   if(old.length){
    const tidy=document.createElement('button')
    tidy.id='tidyDrafts'
    tidy.textContent='오래된 복구본 '+old.length+'개 정리'
    tidy.onclick=()=>tidyDrafts(old)
    $('draftMessage').textContent+=' 복구본이 많아 저장 공간을 차지합니다. 최근 '+keepDrafts+'개만 남기고 정리할 수 있어요.'
    list.unshift(tidy)
   }
   $('draftList').replaceChildren(...list)
   update()
  }catch{$('draftMessage').textContent='브라우저 저장 공간을 열 수 없습니다. 사이트 권한을 확인하세요.'}
 }
 async function usage(){
  try{
   const {usage:bytes}=await navigator.storage.estimate()
   if(!Number.isFinite(bytes)||bytes<=0)return ''
   return bytes>=1e9?(bytes/1e9).toFixed(1)+' GB':Math.max(1,Math.round(bytes/1e6))+' MB'
  }catch{return ''}
 }
 async function tidyDrafts(rows){
  if(!window.confirm('가장 오래된 복구본 '+rows.length+'개를 이 브라우저에서 삭제할까요? 폴더에 저장한 파일은 그대로 남습니다.'))return
  let failed=0
  for(const meta of rows){
   try{await drafts.remove(meta)}catch{failed++}
  }
  if(recent.open)await browse()
  if(failed)$('draftMessage').textContent='다른 탭에서 바뀐 복구본 '+failed+'개는 남겨 두었습니다. '+$('draftMessage').textContent
 }
 async function init(){
  const key=history.state?.atlasDraft,token=history.state?.atlasTab
  let pending
  if(token)try{pending=sessionStorage.getItem(rescueKey(token))}catch{}
  try{
   if(pending){
    const data=window.AtlasScene.decode(JSON.parse(pending))
    const w=project('복구한 작업')
    w.token=token;w.restored=true
    open(data,w,true)
    changed()
   }else if(key){
    const record=await drafts.read(key)
    if(!started&&ready()&&!document.querySelector('dialog[open]')&&record)restore(record,true)
   }
   hasDrafts=!!(await drafts.list()).length
  }catch{
   if(!started)current.localError='브라우저 복구본을 열 수 없습니다. 폴더를 지정하거나 JSON을 내려받으세요.'
  }
  update()
 }
 $('startFolder').onclick=$('chooseFolder').onclick=$('offerFolder').onclick=choose
 $('startLocal').onclick=$('browserOnly').onclick=localOnly
 $('startBlank').onclick=()=>{menu.close();$('blank').click()}
 $('browseDrafts').onclick=browse
 $('save').onclick=show
 status.onclick=show
 window.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&(e.code==='KeyS'||e.key.toLowerCase()==='s')){
   e.preventDefault()
   if(!document.querySelector('dialog[open]'))show()
  }
 })
 update()
 // Copy a personal facility into the linked folder, if there is one.
 function facility(fileName,text){
  const writer=current.writer
  return writer?.facility?writer.facility(fileName,text):Promise.resolve(false)
 }
 return {changed,offer,switchTo,init,project,example,facility,get isExample(){return !!current.example}}
}
return {attach}
})()
