// Making a drawing with an AI: the person's own key, or the daily free try where
// the server offers one. Nothing is sent before the button is pressed, and a
// key goes to the chosen provider only.
window.AtlasDrawingAi=(()=>{
'use strict'
const Facility=window.AtlasFacility,Keys=window.AtlasAiKeys,AI=Facility.ai
const $=key=>document.getElementById('drawing'+key)
const trialUrl='/api/trial'
const trialHeaders={'Content-Type':'application/json','X-Atlas-Request':'trial'}
const links={openai:['https://platform.openai.com/api-keys','OpenAI에서 키 받기'],gemini:['https://aistudio.google.com/apikey','Google에서 키 받기']}
const trialMessages={
 available:'이 브라우저에서 하루 한 번 무료예요. 한국 시간 자정에 다시 쓸 수 있어요.',
 used:'오늘 이 브라우저에서 무료 한 번을 썼어요. 한국 시간 자정부터 다시 쓸 수 있어요.',
 full:'오늘 준비한 무료 횟수가 모두 끝났어요. 한국 시간 자정부터 다시 쓸 수 있어요.',
 network:'같은 인터넷에서 오늘의 무료 횟수를 다 썼어요. 한국 시간 자정부터 다시 쓸 수 있어요.',
 cookie:'무료로 쓰려면 이 사이트의 쿠키를 허용한 뒤 다시 열어 주세요.',
 failed:'이번에는 그리지 못해서 무료 횟수를 돌려드렸어요. 건물이 더 잘 보이는 사진으로 다시 해 보세요.',
 invalid:'이 사진은 읽을 수 없어요. 다른 사진을 골라 주세요.',
 unavailable:'지금은 무료 서비스에 연결할 수 없어요. 조금 뒤에 다시 해 보세요.'
}
function failure(status){
 if(status===401||status===403)return '키가 맞지 않아요. 키를 다시 붙여 넣어 주세요.'
 if(status===404)return '그 이름의 모델이 없어요. 자세히에서 모델 이름을 비우면 알맞은 모델을 써요.'
 if(status===429)return '이 키로 쓸 수 있는 한도를 다 썼어요. 결제 설정을 확인하거나 조금 뒤에 다시 해 보세요.'
 if(status===400)return 'AI가 이 사진을 받지 않았어요. 다른 사진으로 해 보거나 모델 이름을 확인해 주세요.'
 return 'AI 서비스가 답하지 않아요. 조금 뒤에 다시 해 보세요.'
}
// Browsers block network access in the offline single-file build.
function offline(){
 if(!/^(https?|file):$/.test(location.protocol))return true
 const policy=document.querySelector('meta[http-equiv="Content-Security-Policy"]')?.content||''
 return /connect-src 'none'/.test(policy)
}

// `subject()` and `photos()` describe the job, `done(text)` receives the file of
// a drawing, `changed(open,working)` is told what the form is doing.
function attach({dialog,subject,photos,done,changed,ready}){
 let request=null,checking=null,trial=false,availability,shown=false,clock
 const provider=()=>$('Providers').querySelector('[aria-pressed=true]')?.dataset.provider||'openai'
 function say(message='',kind=''){
  const box=$('Result')
  box.hidden=!message
  box.className=kind
  box.replaceChildren(message)
 }
 function busy(){
  const working=!!request,keyed=!!$('AiToken').value.trim()||!!Keys.get(provider())
  $('Stop').hidden=!working
  $('Analyze').hidden=working||offline()
  $('Analyze').disabled=!!checking||!ready()||(trial?availability!=='available':!keyed)
  $('Analyze').textContent=trial?'무료로 만들기':'AI로 만들기'
  $('Offline').disabled=!ready()
  $('AiBack').disabled=working
  for(const control of document.querySelectorAll('#drawingKey :is(input,button),#drawingMethods button'))control.disabled=working
  changed(shown,working)
 }
 // Reflect the stored key without ever showing it again.
 function keyState(){
  const id=provider(),stored=!!Keys.get(id),name=AI.providers[id].name
  $('AiModel').placeholder=AI.providers[id].model
  $('AiToken').placeholder=stored?'저장된 키를 쓰고 있어요':'키를 여기에 붙여 넣으세요'
  // With no key saved yet, the box records the choice for the next key.
  if(stored)$('AiRemember').checked=Keys.remembered(id)
  $('AiForget').hidden=!stored
  $('KeyLink').href=links[id][0];$('KeyLink').textContent=links[id][1]+' ↗'
  $('AiNote').textContent='키는 이 브라우저에만 남아요. '+($('AiRemember').checked?'':'탭을 닫으면 지워져요. ')+
   '만들기를 누르면 사진의 작은 사본이 '+name+'로 바로 가고, 요금은 키 주인에게 청구돼요.'
  busy()
 }
 function choose(id){
  for(const button of $('Providers').children)button.setAttribute('aria-pressed',String(button.dataset.provider===id))
  const saved=Keys.settings()
  $('AiModel').value=typeof saved.models?.[id]==='string'?saved.models[id]:''
  $('AiToken').value='';$('AiRemember').checked=false
  keyState()
 }
 $('Providers').onclick=e=>{
  const id=e.target.closest('[data-provider]')?.dataset.provider
  if(!id||id===provider())return
  Keys.settings({...Keys.settings(),provider:id});say();choose(id)
 }
 $('AiToken').oninput=busy
 $('AiToken').onkeydown=e=>{if(e.key==='Enter'&&!$('Analyze').disabled){e.preventDefault();$('Analyze').click()}}
 $('AiRemember').onchange=()=>{
  const id=provider()
  if(Keys.get(id)&&!Keys.remember(id,$('AiRemember').checked))say('이 브라우저는 키를 기억할 수 없어요. 이 탭에서만 써요.')
  keyState()
 }
 $('AiForget').onclick=()=>{Keys.forget(provider());say('저장된 키를 지웠어요.');keyState()}

 // --- the daily free try ----------------------------------------------------
 // The badge is advisory. Only an explicit analysis can reserve a turn and the
 // server always decides quota, even when a different tab was just used.
 const webTrial=location.protocol==='https:'&&!offline()
 const trialKey='atlas.trial.status',dayMs=86400000,seoul=9*3600000
 const trialDay=()=>Math.floor((Date.now()+seoul)/dayMs)
 const offers=state=>['available','used','network','full'].includes(state)
 let cachedTrial,lookup,rollover
 function badge(show){
  for(const el of document.querySelectorAll('.trialBadge'))el.hidden=!show
  const button=document.getElementById('newDrawing')
  button.setAttribute('aria-label',button.title+(show?' · 오늘 무료 1회':''))
  $('TrialOffer').textContent=show?'오늘 무료 1회':'내 키로 더 자세하게'
 }
 function rememberTrial(state,day=trialDay()){
  if(!webTrial||day!==trialDay())return
  cachedTrial=offers(state)||state==='disabled'?{state,day}:null
  badge(state==='available')
  try{
   if(cachedTrial)sessionStorage.setItem(trialKey,JSON.stringify(cachedTrial))
   else sessionStorage.removeItem(trialKey)
  }catch{}
 }
 async function queryTrial(){
  try{
   const result=await fetch(trialUrl,{method:'POST',mode:'same-origin',referrerPolicy:'same-origin',headers:trialHeaders,
    body:JSON.stringify({action:'status'}),redirect:'error',signal:AbortSignal.timeout(4500)})
   if(!result.ok)return result.status===404?'disabled':'unavailable'
   const {state}=await result.json()
   return offers(state)||state==='disabled'?state:'unavailable'
  }catch{return 'unavailable'}
 }
 function statusTrial(){
  if(!webTrial)return queryTrial()
  const day=trialDay()
  if(cachedTrial?.day===day)return Promise.resolve(cachedTrial.state)
  if(lookup?.day!==day){
   const result=queryTrial().then(state=>{
    if(lookup?.day===day)lookup=null
    if(day!==trialDay())return statusTrial()
    rememberTrial(state,day)
    return state
   })
   lookup={day,result}
  }
  return lookup.result
 }
 if(webTrial){
  try{
   const cached=JSON.parse(sessionStorage.getItem(trialKey))
   if(cached?.day===trialDay()&&(offers(cached.state)||cached.state==='disabled')){
    cachedTrial=cached
    badge(cached.state==='available')
   }
  }catch{}
  // A tab can sleep through midnight. Check again on return, without
  // switching a visitor away from their selected personal API key.
  async function refreshOffer(){
   clearTimeout(rollover)
   if(document.hidden)return
   rollover=setTimeout(refreshOffer,(trialDay()+1)*dayMs-seoul-Date.now()+100)
   if(cachedTrial?.day===trialDay()||request)return
   badge(false)
   const state=await statusTrial()
   if(!dialog.open||!shown||checking||request)return
   availability=state
   $('Methods').hidden=!offers(state)
   if(trial)method(offers(state))
  }
  document.addEventListener('visibilitychange',refreshOffer)
  if(window.requestIdleCallback)window.requestIdleCallback(refreshOffer,{timeout:3000})
  else setTimeout(refreshOffer,1000)
 }
 function method(useTrial){
  trial=useTrial
  $('Key').hidden=trial
  $('Trial').setAttribute('aria-pressed',String(trial))
  $('Own').setAttribute('aria-pressed',String(!trial))
  $('TrialNote').hidden=!trial
  $('TrialNote').textContent=trial?trialMessages[availability]+(availability==='available'?
   ' 만들기를 누르면 사진의 작은 사본이 이 사이트의 서버를 거쳐 OpenAI로 가요. 얼굴이나 개인정보가 보이는 사진은 피해 주세요.':
   ' 바로 만들거나 내 키로 만들 수 있어요.'):''
  $('Service').textContent=trial?'':(availability==='unavailable'?trialMessages.unavailable+' ':'')+'내 OpenAI나 Google 키로 창문과 문, 간판까지 그려요.'
  say()
  busy()
 }
 $('Trial').onclick=()=>method(true)
 $('Own').onclick=()=>method(false)

 async function open(){
  shown=true
  $('Make').hidden=true;$('Ai').hidden=false
  say()
  $('Methods').hidden=$('TrialNote').hidden=$('Key').hidden=true
  if(offline()){
   $('Service').textContent='이 파일은 인터넷 없이 쓰는 판이라 AI에 연결하지 않아요. 바로 만들거나, 다른 방법에서 AI의 답을 붙여 넣으세요.'
   busy()
   return
  }
  const saved=Keys.settings()
  choose(Object.hasOwn(AI.providers,saved.provider)?saved.provider:'openai')
  availability='disabled'
  if(webTrial||location.hostname==='127.0.0.1'||location.hostname==='localhost'){
   const control=checking=statusTrial()
   $('Service').textContent='오늘 무료로 쓸 수 있는지 보고 있어요…'
   busy()
   const state=await control
   if(checking!==control)return
   availability=state
   checking=null
  }
  const offered=offers(availability)
  $('Methods').hidden=!offered
  method(offered)
 }
 function stop(message){
  request?.abort();request=checking=null
  clearInterval(clock)
  if(message)say(message);else say()
  busy()
 }
 function close(){
  shown=false
  stop()
  $('AiToken').value=''
  $('Ai').hidden=true;$('Make').hidden=false
 }
 $('AiOpen').onclick=open
 $('AiBack').onclick=()=>{close();$('AiOpen').focus()}
 $('Stop').onclick=()=>{stop('그만뒀어요. 사진과 고른 것은 그대로 있어요.');$('Analyze').focus()}

 function call(list){
  if(trial)return {url:trialUrl,headers:trialHeaders,body:JSON.stringify({action:'analyze',photos:list,subject:subject()})}
  const id=provider(),typed=$('AiToken').value.trim()
  const next=AI.request(id,$('AiModel').value,list,typed||Keys.get(id),subject())
  if(typed)Keys.put(id,typed,$('AiRemember').checked)
  $('AiToken').value=''
  const saved=Keys.settings()
  Keys.settings({...saved,provider:id,models:{...saved.models,[id]:$('AiModel').value.trim()}})
  keyState()
  return next
 }
 // Tell what is going on. The wait is long enough to wonder.
 function waiting(){
  const start=Date.now(),tell=()=>{
   const n=Math.round((Date.now()-start)/1000)
   say((n<4?'사진을 보내고 있어요.':n<14?'모양과 크기를 재고 있어요.':n<30?'창문과 문을 그리고 있어요.':'조금만 더 기다려 주세요.')+(n?' '+n+'초':''),'working')
  }
  tell();clearInterval(clock);clock=setInterval(tell,1000)
 }
 const fail=message=>{clearInterval(clock);say(message,'failed')}
 $('Analyze').onclick=async()=>{
  if(request||$('Analyze').disabled)return
  let job
  try{job=call(photos())}
  catch(error){fail(error.message);return}
  const id=provider(),control=request=new AbortController(),day=trialDay(),free=trial
  if(free)rememberTrial(null,day)
  busy();waiting()
  $('Stop').focus()
  try{
   const result=await fetch(job.url,{method:'POST',headers:job.headers,body:job.body,credentials:free?'same-origin':'omit',
    referrerPolicy:free?'same-origin':'no-referrer',redirect:'error',signal:AbortSignal.any([control.signal,AbortSignal.timeout(58000)])})
   const text=await result.text()
   if(request!==control||!dialog.open)return
   // The operator can disable a trial after this tab received its badge.
   // A disabled endpoint returns a status document, even with HTTP 200.
   let reason
   if(free)try{reason=JSON.parse(text)?.state}catch{}
   if(!result.ok||reason){
    if(!free){fail(failure(result.status));return}
    rememberTrial(['invalid','failed'].includes(reason)?'available':reason,day)
    if(reason==='disabled'){availability=reason;$('Methods').hidden=true;method(false);fail('이제 여기서는 무료로 만들 수 없어요. 내 키로 만들거나 바로 만들어 주세요.')}
    else if(['used','full','network','cookie','unavailable'].includes(reason)){availability=reason;method(true)}
    else fail(['invalid','failed'].includes(reason)?trialMessages[reason]:trialMessages.unavailable)
    return
   }
   let file
   try{
    if(free){Facility.parse(text);file=text}
    else file=AI.draft(AI.text(id,JSON.parse(text)))
   }catch{fail('AI가 그린 모양을 읽을 수 없어요. 다시 해 보거나 바로 만들어 주세요.');return}
   if(free)rememberTrial('used',day)
   request=null
   say()
   done(file)
  }catch(error){
   if(request===control)fail(error?.name==='TimeoutError'?'1분 가까이 기다려도 답이 없어요. 다시 해 보거나 바로 만들어 주세요.':
    navigator.onLine===false?'인터넷이 끊겼어요. 연결을 확인한 뒤 다시 해 보세요.':
    free?trialMessages.unavailable:'AI 서비스에 연결하지 못했어요. 인터넷 연결을 확인해 주세요.')
  }finally{
   if(request===control||!request){clearInterval(clock);request=null;busy()}
   if($('Result').className==='failed')$('Analyze').textContent='다시 해 보기'
  }
 }
 return {open,close,stop,busy,get shown(){return shown},get working(){return !!request}}
}
return {attach,offline}
})()
