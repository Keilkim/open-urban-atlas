// Interface chrome stays independent of scene state, artwork and projection.
window.AtlasInterface=(()=>{
'use strict'
const $=id=>document.getElementById(id)
const icons={
 homeView:'M3 4v6h6M3 10a9 9 0 1 1 2 8M12 11a1 1 0 1 0 0 2 1 1 0 1 0 0-2',
 map:'M3 5l6-2 6 2 6-2v16l-6 2-6-2-6 2ZM9 3v16M15 5v16',
 all:'M4 3h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1ZM14 6.5a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0ZM6.5 14l4 7h-8ZM15 14h5a1 1 0 0 1 1 1v5a1 1 0 0 1-1 1h-5a1 1 0 0 1-1-1v-5a1 1 0 0 1 1-1Z',
 tree:'M7 16a4 4 0 0 1-2-7 5 5 0 0 1 3-4 4.5 4.5 0 0 1 8 0 5 5 0 0 1 3 4 4 4 0 0 1-2 7ZM12 22V10m0 4 3-3m-3 4-3-3M8 22h8',
 bus:'M8 3h8q4 0 4 4v9q0 3-3 3H7q-3 0-3-3V7q0-4 4-4ZM4 7h16M4 13h16M7 16h1m8 0h1M7 19v2M17 19v2',
 people:'M4.5 7.5a3.5 3.5 0 1 0 7 0 3.5 3.5 0 1 0-7 0ZM2 20v-1a6 6 0 0 1 12 0v1M15 4.5a3.5 3.5 0 0 1 0 7M17 14a5.5 5.5 0 0 1 5 5.5v.5',
 bench:'M4 5h16v6H4ZM2 14h20v3H2ZM6 11v3M18 11v3M5 17v3M19 17v3',
 sun:'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0M12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20m-16 0 1.5-1.5m13-13L20 4',
 dusk:'M5 15a7 7 0 0 1 14 0M2 15h20M6 19h12M12 3v2M4 7l1.5 1.5M20 7l-1.5 1.5',
 moon:'M20.5 14.5A9 9 0 1 1 9.5 3.5a7 7 0 0 0 11 11Z',
 graph:'M3 7a3 3 0 1 0 6 0 3 3 0 1 0-6 0M15 5a3 3 0 1 0 6 0 3 3 0 1 0-6 0M11 18a3 3 0 1 0 6 0 3 3 0 1 0-6 0M9 7l6-1M8 9l4 7M17 8l-2 7',
 road:'M3 21 7 3M21 21 17 3M12 4v3M12 11v3M12 18v3',
 walk:'M3 4h18v16H3zM3 9h18M3 15h18M8 4v5M15 9v6M8 15v5',
 ramp:'M3 7h6l8 8h4v4h-6l-8-8H3ZM14 4l6 6M20 5v5h-5',
 drive:'M3 5h5v14M21 5h-5v14M12 20V9M9 12l3-3 3 3',
 zebra:'M3 5h18M3 19h18M6 9v6M10 9v6M14 9v6M18 9v6',
 lamp:'M7 21V7a3 3 0 0 1 3-3h4M14 3h6v3h-6ZM17 9v3M13 9l-1 2M21 9l1 2M4 21h6',
 clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
 filter:'M4 5h16l-6 7v5l-4 3v-8Z',
 more:'M5 12h.3M12 12h.3M19 12h.3',
 move:'M3 12h18M12 3v18M7 8l-4 4 4 4M17 8l4 4-4 4M8 7l4-4 4 4M8 17l4 4 4-4',
 settings:'M4 7h4m4 0h8M4 17h9m4 0h3M12 7a2 2 0 1 1-4 0 2 2 0 0 1 4 0M17 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0',
 drawing:'M4 4h10M4 4v16h16v-9M4 17l5-6 4 4 3-3 4 4M18 2v6m-3-3h6M9 8h.2',
 landmark:'M12 2v5M9 7h6l1.5 4h-9ZM10 11v8M14 11v8M6 21l1-2h10l1 2ZM3 21h18',
 building:'M3 21h18M5 21V5l9-3v19M14 9h5v12M8 8h2M8 12h2M8 16h2',
 eye:'M2 12Q12-3 22 12Q12 27 2 12ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0',
 layers:'M2 8l10-5 10 5-10 5zM2 12l10 5 10-5M2 16l10 5 10-5',
 park:'M12 3 6 12h3l-4 6h14l-4-6h3ZM12 18v3M3 21h18',
 assets:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM17.5 14v7M14 17.5h7',
 label:'M3 3h9l10 10-9 9L3 12zM8 8h.1',open:'M3 18V5h7l2 3h9v3M3 19l3-8h16l-3 8Z',
 save:'M12 3v12m-5-5 5 5 5-5M4 15v5h16v-5',search:'M18 10.5a7.5 7.5 0 1 0-15 0 7.5 7.5 0 1 0 15 0ZM16 16l5 5',
 pointer:'M4 3l16 9-7 2-3 7Z',pan:'M8 12V5a1.5 1.5 0 0 1 3 0v6-8a1.5 1.5 0 0 1 3 0v8-6a1.5 1.5 0 0 1 3 0v7-4a1.5 1.5 0 0 1 3 0v7q0 7-7 7-3 0-5-2l-5-7q-1-3 2-2l3 3Z',
 undo:'M9 5l-6 6 6 6M3 11h10q7 0 8 8',redo:'M15 5l6 6-6 6M21 11H11q-7 0-8 8',
 cube:'M12 2 3 7v10l9 5 9-5V7ZM3 7l9 5 9-5M12 12v10',next:'M21 4v6h-6m6 0a9 9 0 1 0-2 8',
 paint:'M14 21a9 9 0 1 1 7-9q0 3-4 3h-3q-2 0 0 3t0 3ZM8 8h.1M12 6h.1M16 9h.1M6 12h.1',
 reset:'M3 11l9-8 9 8M6 9v12h12V9m-8 12v-7h4v7',
 new:'M4 4h16v16H4zM7 12h10m-5-5v10',minus:'M5 12h14',plus:'M5 12h14M12 5v14',
 fit:'M4 10V4h6m4 0h6v6m0 4v6h-6m-4 0H4v-6',grid:'M4 4h16v16H4ZM12 4v16M4 12h16',
 down:'M6 9l6 6 6-6',
 mail:'M3 5h18v14H3ZM3 6l9 7 9-7',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0ZM12 11v6M12 7h.01',close:'M5 5l14 14m0-14L5 19'
}
const icon=name=>'<svg aria-hidden="true" class="icon" width="17" height="17" viewBox="0 0 24 24" stroke="currentColor" fill="none" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+icons[name]+'"/></svg>'
document.querySelectorAll('[data-icon]').forEach(el=>el.insertAdjacentHTML('afterbegin',icon(el.dataset.icon)))
// Jump within the help dialog without changing the address. A hash change
// would add a history entry without the recovery draft reference.
for(const button of document.querySelectorAll('#helpMenu [data-help]'))
 button.onclick=()=>$(button.dataset.help)?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})

// A suggestion goes out from the person's own mail, so nothing is kept here.
// Some mail programs cut a long link, a long text is copied and pasted instead.
{
 const text=$('suggestText'),mail=$('suggestMail'),note=$('suggestNote'),to='draftup@naver.com',subject='[OUA 건의]'
 const HOW='메일 앱이 열리면 내용을 확인하고 보내기를 누르세요. 메일 앱이 없으면 글을 복사해 '+to+'으로 보내 주세요.'
 const link=body=>'mailto:'+to+'?subject='+encodeURIComponent(subject)+'&body='+encodeURIComponent(body)
 const copy=async words=>{
  try{await navigator.clipboard.writeText(words);return true}catch{text.focus();text.select();return false}
 }
 const written=()=>{
  if(text.value.trim())return true
  note.textContent='먼저 내용을 적어 주세요.'
  text.focus()
  return false
 }
 $('suggest').onclick=()=>{note.textContent=HOW;$('suggestMenu').showModal();text.focus()}
 mail.href=link('')
 mail.onclick=e=>{
  if(!written()){e.preventDefault();return}
  const words=text.value.trim(),whole=link(words)
  if(whole.length<1900){mail.href=whole;note.textContent=HOW;return}
  mail.href=link('여기에 글을 붙여 넣어 주세요.')
  copy(words).then(done=>note.textContent=done?'글이 길어서 복사해 두었어요. 열린 메일에 붙여 넣고 보내 주세요.':'글이 길어요. 위의 글을 복사해 열린 메일에 붙여 넣어 주세요.')
 }
 $('suggestCopy').onclick=async()=>{
  if(!written())return
  note.textContent=await copy(text.value.trim()+'\n\n받는 사람: '+to)?'글과 주소를 복사했어요. 쓰는 메일이나 메신저에 붙여 넣어 보내 주세요.':'복사하지 못했어요. 글을 직접 복사해 '+to+'으로 보내 주세요.'
 }
}

// The drawing takes the focus back after Esc. Show where it is only to someone
// who tabs around with the keyboard, not as a frame around a mouse drawing.
document.addEventListener('keydown',e=>{
 if(e.key==='Tab')document.documentElement.dataset.input='keys'
},true)
document.addEventListener('pointerdown',()=>{delete document.documentElement.dataset.input},true)
// On a phone the property panel covers exactly the palette, and a notice stands
// below the tool in the hand, however many lines that takes.
// Set where they are used: a variable on the page restyles every drawn object.
const measure=new ResizeObserver(()=>{
 const tool=$('pickTools'),under=tool.offsetTop+tool.offsetHeight+8+'px'
 $('inspector').style.setProperty('--shelf',$('library').offsetHeight+'px')
 for(const id of ['warning','obstacle','fileNotice'])$(id).style.setProperty('--under',under)
})
for(const id of ['library','pickTools'])measure.observe($(id))

// Camera changes always require an explicit choice, even on wide screens.
function disclosure(id,query,action){
 const toggle=$(id),panel=$(toggle.getAttribute('aria-controls'))
 const compact=matchMedia(query)
 function show(open){
  if(action)panel.classList.toggle('popup',compact.matches)
  toggle.setAttribute('aria-expanded',String(open))
  panel.hidden=compact.matches&&!open
 }
 function close(focus){
  if(toggle.getAttribute('aria-expanded')!=='true')return
  show(false)
  if(focus)toggle.focus({preventScroll:true})
 }
 toggle.onclick=()=>{
  const opening=panel.hidden
  show(opening)
  if(opening&&action==='view'){
   const current=panel.querySelector('[aria-pressed=true]')||panel.querySelector('button')
   current.focus({preventScroll:true})
  }
 }
 if(action){
  // A dialog gives the focus back to what had it. The item in the menu is
  // hidden by then, so the button of the menu has to have it before.
  if(action==='menu')panel.addEventListener('click',event=>{
   if(event.target.closest('button'))toggle.focus({preventScroll:true})
  },true)
  panel.addEventListener('click',event=>{
   if(!event.target.closest('button'))return
   close(!document.querySelector('dialog[open]'))
  })
  for(const name of ['pointerdown','focusin'])document.addEventListener(name,event=>{
   if(!panel.contains(event.target)&&!toggle.contains(event.target))close(false)
  })
 }else{
  // The filter row shifts cards. Collapse it only
  // after a new button has received the click, never between down and up.
  document.addEventListener('click',event=>{
   if(!compact.matches||panel.contains(event.target)||toggle.contains(event.target))return
   if(event.target.closest('button'))close(false)
  })
 }
 document.addEventListener('keydown',event=>{
  if(event.defaultPrevented||event.key!=='Escape'||event.isComposing||document.querySelector('dialog[open]'))return
  if(toggle.getAttribute('aria-expanded')==='true'&&(action||panel.contains(event.target)||event.target===toggle)){
   event.preventDefault()
   close(true)
  }
 })
 compact.addEventListener('change',()=>show(false))
 show(false)
}
disclosure('more','all','menu')
// Beside the drawing of a phone there is no room for the buttons of a map. They
// wait in a menu next to the tools, and only the source stays at the foot.
const narrow=matchMedia('(max-width:935px),(max-height:490px)')
const placeMap=()=>narrow.matches?$('mapTools').append($('mapMenu')):$('mapFootnote').prepend($('mapMenu'))
placeMap()
narrow.addEventListener('change',placeMap)
disclosure('mapMenuButton',narrow.media,'menu')
disclosure('chooseView','all','view')
disclosure('filterToggle','all')
const syncMotion=window.AtlasChoices.attach($('motionFilter'))
const syncStep=window.AtlasChoices.attach($('snapStep'))
const query=$('query')
document.addEventListener('keydown',event=>{
 if(event.defaultPrevented||event.isComposing||event.ctrlKey||event.altKey||event.metaKey||document.querySelector('dialog[open]'))return
 if(event.key==='Escape'&&event.target===query&&!query.value){
  event.preventDefault()
  $('canvas').focus()
 }
 if(event.key!=='/'||event.target.isContentEditable||event.target.matches('input,select,textarea'))return
 event.preventDefault()
 query.select()
 query.focus()
})
function results(count,filtered,meant){
 syncMotion()
 // The line is only seen when the cards belong to another word than the one typed.
 $('results').textContent=meant&&count?'‘'+meant+'’ 검색 결과예요.':count+'개'
 $('results').classList.toggle('srOnly',!meant||!count)
 $('filterToggle').classList.toggle('filtered',filtered)
 $('filterToggle').setAttribute('aria-label',filtered?'필터 적용 중':'필터')
 $('emptyResults').hidden=!!count
}
// Choices about the screen itself belong to this device, not to the drawing.
function kept(key){try{return localStorage.getItem(key)}catch{return null}}
function keep(key,value){try{localStorage.setItem(key,value)}catch{}}
return {icon,results,syncStep,kept,keep}
})()
