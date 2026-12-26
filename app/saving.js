// The editor hands over completed edits, never a live gesture or the undo stack.
// A project owns its destination even when another document replaces it mid-write.
window.AtlasSaving=(()=>{
'use strict'
const $=id=>document.getElementById(id),drafts=window.AtlasDrafts,folders=window.AtlasFolder
const time=t=>new Date(t).toLocaleTimeString('ko-KR',{hour:'numeric',minute:'2-digit'})
const date=t=>new Date(t).toLocaleDateString('ko-KR',{month:'short',day:'numeric'})+' '+time(t)
// Suggest a clean-up past this many recovery drafts. Nothing is deleted
// without the person confirming it.
const keepDrafts=30
function project(title=''){
 return {title,token:drafts.id(),meta:null,writer:null,chosen:false,version:0,local:0,disk:0,localError:'',diskError:''}
}
// Keep this flag in the undoable workspace, never in an exported scene.
const example=title=>({...project(title),example:true})
function attach({capture,aside=()=>({}),exampleContent,open,ready}){
 const menu=$('saveMenu'),recent=$('draftMenu'),status=$('saveStatus')
 const nameInput=$('draftName'),saveNamed=$('saveNamed')
 const titleOf=w=>w.title||w.meta?.title||'새 도면'
 const available=folders.supported()
 let latest=null
 let current=example('서울 사거리'),picking=false,started=false,offered=false,hasDrafts=false,listing=0
 // null until asked. Browsers may evict non-persistent site data under
 // storage pressure, or Safari after a week without a visit.
 let persisted=null,persistAsked=false
 const unsafe=new Set()
 // Browsing an example (including camera and grid changes) never creates a
 // draft or a navigation prompt. Keep the checkpoint across scene undo.
 function markExampleSaved(){
  if(!current.example)return
  current.baseline=exampleContent()
  current.dirty=false
  update()
 }
 // IndexedDB can be interrupted while a page is going away. Only then
 // use a tab-scoped last snapshot. Never serialize a file or directory handle.
 const rescueKey=token=>'atlas.pending.'+token
 function rescue(){
  const w=current
  if(!w.pendingText||w.local===w.version)return
  try{sessionStorage.setItem(rescueKey(w.token),w.pendingText)}
  catch{
   w.localError='탭을 닫기 전에 마지막 편집을 보관하지 못했어요. 장면 JSON을 내려받아 두세요.'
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
  syncWarning()
 }
 function syncWarning(){
  if(unsafe.size||current.dirty)window.addEventListener('beforeunload',warn)
  else window.removeEventListener('beforeunload',warn)
 }
 // The history entry loses its reference when a reload ends on an error page,
 // because the line or the server was away for a moment, or when the address is
 // typed again. The tab keeps a copy for as long as it is open, so the same
 // person finds the work again. A new tab is a new visit.
 const tabKey='atlas.open'
 function reference(){
  const kept=history.state
  if(kept?.atlasDraft||kept?.atlasTab)return kept
  try{return JSON.parse(sessionStorage.getItem(tabKey))}catch{return null}
 }
 const back=reference()
 // Only an opaque reference belongs in browser history. A new visitor never
 // opens somebody else's most recent scene just by visiting this address.
 function pointTo(meta){
  const id=meta?.id||null
  const atlasTab=current.token,atlasFork=!!current.fork
  try{sessionStorage.setItem(tabKey,JSON.stringify({atlasDraft:id,atlasTab,atlasFork}))}catch{}
  if(history.state?.atlasDraft===id&&history.state?.atlasTab===atlasTab&&history.state?.atlasFork===atlasFork)return
  try{history.replaceState({...history.state,atlasDraft:id,atlasTab,atlasFork},'')}catch{}
 }
 function update(){
  const w=current,writer=w.writer
  const demo=!!w.example
  syncWarning()
  const message=$('exampleNote').querySelector('span')
  // A visit that starts with the example says where the last work is.
  const waiting=demo&&!w.dirty&&!started&&latest
  const note=w.dirty?'닫으면 편집 내용이 사라져요':waiting?'지난 작업이 남아 있어요':'예제는 자동 저장되지 않아요'
  $('resumeLast').hidden=!waiting
  $('keepExample').hidden=!!waiting
  if(waiting){
   $('resumeLast').textContent='이어서 하기'
   $('resumeLast').title=latest.title+' · '+date(latest.time)
  }
  if(message.textContent!==note)message.textContent=note
  $('exampleNote').hidden=!demo
  $('blank').classList.toggle('suggested',demo)
  $('startBlank').hidden=!demo
  const title=titleOf(w)
  if($('sceneTitle').textContent!==title)$('sceneTitle').textContent=$('sceneTitle').title=title
  const problem=w.diskError||w.localError
  const pending=w.running||!!w.next
  const linked=!!writer
  const local=w.local===w.version&&!!w.version
  const disk=linked&&w.disk===w.version&&!!w.version
  const state=problem?'error':demo?'example':pending?'pending':local||disk?'saved':'idle'
  const ask=!demo&&available&&!w.chosen&&!linked
  const label=problem?'저장 확인':demo?(hasDrafts?'저장 · 최근 작업':'예제'):pending?'저장 중':linked?'폴더 저장됨':w.version?'브라우저 저장됨':
   hasDrafts&&!started?'저장 · 최근 작업':'자동 저장'
  if(status.textContent!==label)status.textContent=label
  status.dataset.state=state
  status.hidden=demo&&!hasDrafts&&!problem
  let detail=linked?writer.folder+' / '+writer.name:
   !available?'이 브라우저는 폴더 지정을 지원하지 않아요. JSON을 내려받아 보관하세요.':
   w.restored?'다시 폴더를 선택하면 원본과 별도의 작업 파일을 만들어요.':
   '폴더를 지정하면 이 작업 전용 JSON 파일이 생겨요.'
  if(demo)detail='내 작업으로 저장하면 지금 장면과 이후 편집을 이 브라우저에 보관해요. 같은 프로필을 쓰는 사람도 열 수 있어요.'
  else if(local)detail+='\n브라우저 복구본 · '+time(w.meta.time)
  else if(!w.localError)detail+='\n편집할 때마다 이 브라우저에 복구본을 남겨요.'
  if(!demo&&!linked&&persisted===false)detail+='\n저장 공간이 부족하거나 오래 방문하지 않으면 브라우저가 복구본을 지울 수 있어요. 중요한 작업은 폴더를 지정하거나 JSON으로 받아 두세요.'
  const where=disk?'폴더에 저장됨':linked?'폴더에 저장 중':local?'이 브라우저에 저장됨':'자동 저장'
  $('saveWhere').textContent=demo?'예제는 자동 저장되지 않아요':where
  $('saveDetail').textContent=detail
  $('saveProblem').hidden=!problem
  $('saveProblem').textContent=[w.diskError,w.localError].filter(Boolean).join(' ')
  status.title=problem||detail
  status.setAttribute('aria-label',label+' · 저장 창 열기')
  $('chooseFolder').hidden=demo||!available
  $('chooseFolder').disabled=picking
  $('chooseFolder').lastChild.textContent=linked?'폴더 변경':'폴더 지정'
  $('browserOnly').hidden=demo||!available||(!linked&&w.chosen&&!problem)
  $('browserOnly').textContent=linked?'폴더 저장 중지':'브라우저에만 저장'
  $('offerFolder').hidden=!ask||!offered
  $('offerFolder').disabled=picking
 }
 function folderFailure(error){
  if(['InvalidModificationError','NotFoundError','NoModificationAllowedError'].includes(error.name))
   return '파일이 바뀌었거나 다른 곳에서 사용 중이라 덮어쓰지 않았어요. 폴더를 다시 지정해 새 파일로 저장하세요.'
  return '폴더에 저장하지 못했어요. 권한과 여유 공간을 확인하거나 JSON을 내려받으세요.'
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
    w.localError='브라우저에 저장하지 못했어요. 저장 공간과 사이트 설정을 확인하거나 JSON을 내려받으세요.'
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
 function changed({nameOnly=false}={}){
  started=true
  const w=current
  if(w.example){
   const dirty=exampleContent()!==w.baseline
   if(dirty!==w.dirty){w.dirty=dirty;update()}
   return
  }
  // Renaming a saved draft should not rewrite an already up-to-date file.
  const skipFolder=nameOnly&&w.writer&&w.version>0&&w.disk===w.version
  const version=++w.version
  if(skipFolder)w.disk=version
  check(w)
  try{
   const data=capture()
   // What is only for this browser stands beside the scene, never in a file.
   const details={title:titleOf(w),count:data.objects.length+(data.mapShapes?.length||0),...aside()}
   w.pendingText=JSON.stringify(data)
   pointTo(w.meta)
   w.next={version,details,text:w.pendingText,writer:skipFolder?null:w.writer}
   drain(w)
  }catch{
   w.localError='작업을 저장할 수 없어요. 장면 JSON 내보내기를 시도하세요.'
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
   w.diskError='폴더를 열 수 없어요. 쓰기 권한을 허용하거나 브라우저 저장을 선택하세요.'
   if(!menu.open)show()
  }finally{picking=false;update()}
 }
 function localOnly(){
  if(current.example||!ready())return
  current.chosen=true;current.writer=null;current.diskError=''
  if(current.next)current.next.writer=null
  if(!current.meta||current.local!==current.version||current.localError)changed()
  menu.close();update()
 }
 function checkName(){
  const title=nameInput.value.trim()
  saveNamed.disabled=!title||(!current.example&&title===titleOf(current))
 }
 function show(){
  if(!ready()||menu.open)return
  nameInput.value=current.example?current.title+' 작업본':titleOf(current)
  saveNamed.textContent=current.example?'내 작업으로 저장':'이름 변경'
  saveNamed.classList.toggle('mainAction',!!current.example)
  checkName()
  update();menu.showModal()
 }
 nameInput.oninput=checkName
 $('nameDraft').onsubmit=e=>{
  e.preventDefault()
  if(!ready()||saveNamed.disabled)return
  const title=nameInput.value.trim()
  // Adopt the current canvas without replacing it or pushing to the undo stack.
  // Only draft metadata receives the name, never the scene or a file path.
  const demo=current.example
  if(demo)switchTo(project(title))
  else current.title=title
  changed({nameOnly:!demo})
  menu.close()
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
  w.fork=!startup||back?.atlasFork===true
  w.local=w.version=1
  w.restored=true
  open(data,w,startup)
 }
 function rowButton(meta){
  const row=document.createElement('div')
  const resume=document.createElement('button'),remove=document.createElement('button')
  const title=document.createElement('strong'),subtitle=document.createElement('span')
  title.textContent=meta.title
  subtitle.textContent=date(meta.time)+(meta.id===current.meta?.id?' · 지금 열려 있음':'')
  resume.dataset.resume=meta.id
  resume.append(title,subtitle)
  resume.onclick=async()=>{
   const token=listing
   try{
    const record=await drafts.read(meta.id)
    if(token!==listing||!recent.open)return
    restore(record)
    recent.close()
   }catch{$('draftMessage').textContent='작업을 열 수 없어요. 다른 복구본을 선택하거나 JSON을 열어 주세요.'}
  }
  remove.textContent='삭제'
  remove.setAttribute('aria-label',meta.title+' 복구본 삭제')
  remove.onclick=async()=>{
   if(!window.confirm('브라우저의 이 복구본을 삭제할까요? 폴더의 파일은 그대로 남아요.'))return
   try{
    await drafts.remove(meta)
    if(current.meta?.id===meta.id){
     current.meta=null;current.local=0
     if(!current.writer&&!current.running){current.version=0;current.disk=0}
     check(current)
     pointTo(null);update()
    }
    if(recent.open)browse()
   }catch{$('draftMessage').textContent='다른 탭에서 작업이 바뀌었거나 삭제할 수 없어요. 목록을 다시 여세요.'}
  }
  row.append(resume,remove)
  return row
 }
 async function browse(){
  if(!ready())return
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
   $('draftMessage').textContent=hasDrafts?counted+'작업을 열어 편집하면 원본은 그대로 두고 사본에 저장해요.':'아직 저장된 작업이 없어요.'
   const old=rows.slice(keepDrafts).filter(meta=>meta.id!==current.meta?.id)
   const list=rows.map(rowButton)
   if(old.length){
    const tidy=document.createElement('button')
    tidy.id='tidyDrafts'
    tidy.textContent='오래된 복구본 '+old.length+'개 정리'
    tidy.onclick=()=>tidyDrafts(old)
    $('draftMessage').textContent+=' 복구본이 많아 저장 공간을 차지해요. 최근 '+keepDrafts+'개만 남기고 정리할 수 있어요.'
    list.unshift(tidy)
   }
   $('draftList').replaceChildren(...list)
   update()
  }catch{$('draftMessage').textContent='브라우저 저장 공간을 열 수 없어요. 사이트 권한을 확인하세요.'}
 }
 async function usage(){
  try{
   const {usage:bytes}=await navigator.storage.estimate()
   if(!Number.isFinite(bytes)||bytes<=0)return ''
   return bytes>=1e9?(bytes/1e9).toFixed(1)+' GB':Math.max(1,Math.round(bytes/1e6))+' MB'
  }catch{return ''}
 }
 async function tidyDrafts(rows){
  if(!window.confirm('가장 오래된 복구본 '+rows.length+'개를 이 브라우저에서 삭제할까요? 폴더에 저장한 파일은 그대로 남아요.'))return
  let failed=0
  for(const meta of rows){
   try{await drafts.remove(meta)}catch{failed++}
  }
  if(recent.open)await browse()
  if(failed)$('draftMessage').textContent='다른 탭에서 바뀐 복구본 '+failed+'개는 남겨 두었어요. '+$('draftMessage').textContent
 }
 async function init(){
  const key=back?.atlasDraft,token=back?.atlasTab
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
   latest=(await drafts.list())[0]||null
   hasDrafts=!!latest
  }catch{
   if(!started)current.localError='브라우저 복구본을 열 수 없어요. 폴더를 지정하거나 JSON을 내려받으세요.'
  }
  update()
 }
 $('chooseFolder').onclick=$('offerFolder').onclick=choose
 $('browserOnly').onclick=localOnly
 $('startBlank').onclick=()=>{menu.close();$('blank').click()}
 $('browseDrafts').onclick=browse
 $('resumeLast').onclick=async()=>{
  const wanted=latest
  try{
   const record=await drafts.read(wanted.id)
   if(current.example&&!current.dirty&&ready())restore(record,true)
  }catch{browse()}
 }
 status.onclick=$('save').onclick=$('keepExample').onclick=show
 window.addEventListener('keydown',e=>{
  if((e.ctrlKey||e.metaKey)&&!e.altKey&&(e.code==='KeyS'||e.key.toLowerCase()==='s')){
   e.preventDefault()
   if(!document.querySelector('dialog[open]'))show()
  }
 })
 markExampleSaved()
 // Copy a personal facility into the linked folder, if there is one.
 function facility(fileName,text){
  const writer=current.writer
  return writer?.facility?writer.facility(fileName,text):Promise.resolve(false)
 }
 return {get returning(){return !!back},changed,offer,switchTo,init,project,example,facility,browse,markExampleSaved,get isExample(){return !!current.example},get title(){return titleOf(current)}}
}
return {attach}
})()
