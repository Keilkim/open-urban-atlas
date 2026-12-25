// `members` are painted together: a sidewalk that is selected as one has one colour.
window.drawInkPanel=({node,scene,object,members=[object],code=object?.code,local,checkpoint,render,change,close,styles,title,closeIcon})=>{
 const Ink=window.AtlasInks,$=id=>node.querySelector('#'+id)
 const roles={buildingFill:'건물 벽',windowFill:'창문',roofFill:'지붕',roadFill:'차도',laneMarking:'노면 표시',
  sidewalkFill:'보도',curbFill:'연석',tactileFill:'점자블록',metalFill:'금속',glassFill:'유리',vegetationFill:'나뭇잎',
  sharedSeam:'포장 이음선',shadowFill:'그림자',personFill:'사람',personStroke:'사람 선'}
 const ink=()=>Ink.effective(scene,local?code:'',local?object.ink:null)
 const scope=local?object:scene
 const mode=ink().mode
 const family=local?code.split('.')[0]:''
 const role=({building:'buildingFill',road:'roadFill',landscape:'vegetationFill',people:'personFill',sidewalk:'sidewalkFill',
  curb:'curbFill',crossing:'laneMarking'})[family]
 const fallback=()=>scene.style[role]||'#ffffff'
 const presets={diagram:'건축 도해',mono:'흑백',original:'원본'}
 const buttons=Object.entries(presets).map(([id,label])=>{
  const s=Ink.preset(id).style
  return '<button data-preset="'+id+'" aria-pressed="'+(id===mode)+'" title="'+label+' 색으로 바꾸기">'+
   '<svg aria-hidden="true" width="48" height="37" viewBox="0 0 48 37" stroke="'+s.outerStroke+'" stroke-width="1.25" stroke-linejoin="round">'+
   '<path d="M5 12 24 2 43 12v13L24 35 5 25Z" fill="'+s.buildingFill+'"/>'+
   '<path d="M5 12 24 22 43 12 24 2Z" fill="'+s.roofFill+'"/>'+
   '<path d="M24 22v13" stroke="'+s.innerStroke+'"/>'+
   '<path d="M9 18l10 5v5L9 23zM28 23l10-5v5l-10 5z" fill="'+s.windowFill+'" stroke-width=".9" stroke="'+s.innerStroke+'"/></svg>'+label+'</button>'
 }).join('')
 function swatch(key,label,role=false){
  const value=role?scene.style[key]:ink()[key]||fallback()
  const attr=role?'data-role':'data-ink'
  return '<div class="inkRow"><label for="picker-'+key+'">'+label+'</label>'+
   '<input type="color" aria-label="'+label+'" id="picker-'+key+'" '+attr+'="'+key+'" value="'+value+'">'+
   '<input class="hex" spellcheck="false" aria-label="'+label+' HEX" data-hex="'+key+'" maxlength="7" value="'+
   (key==='fill'&&!ink().fill?'':value.toUpperCase())+'" placeholder="여러 색"></div>'
 }
 // A line is as thick as something of that size on the ground.
 const thick=mm=>mm?mm+' mm':'숨김'
 function line(key,label){
  const width=key+'Width',v=ink()[width]
  return '<section>'+swatch(key+'Stroke',label)+
   '<label class="inkRange" title="땅 위에서 잰 굵기예요. 확대하면 선도 함께 굵어져요."><span>굵기</span><input type="range" aria-label="'+label+' 굵기" min="0" max="100" value="'+v+'" data-ink="'+width+'">'+
   '<output id="out-'+width+'">'+thick(v)+'</output></label></section>'
 }
  const customCount=new Set(scene.objects.filter(o=>o.ink).map(o=>o.options.pavingGroup||o.instanceId)).size+(scene.mapShapes?.reduce((n,o)=>n+Number(!!o.ink)+
  Object.values(o.walks||{}).filter(w=>w.ink).length+(o.crossings?.filter(c=>c.ink).length||0),0)||0)
 const description=local?title+(window.AtlasShelves.isKit(code)?' 세트 전체에':'에만')+' 적용돼요.':
  customCount?'따로 바꾼 물체 '+customCount+'개는 그대로 있어요.':'새로 놓는 물체에도 적용돼요.'
 const accent=!local&&scene.style.personStroke?'<label class="fillSwitch"><input id="accentPeople" type="checkbox" '+
  (ink().accentPeople===false?'':'checked')+'>사람은 다른 색 선으로 그리기</label>':''
 const options=Object.keys(roles).filter(k=>scene.style[k]&&(k!=='shadowFill'||mode==='original'))
 node.classList.add('inkPanel')
 node.innerHTML='<div class="row panelHead"><h2>채움과 선</h2><button class="sq" id="exitInspect" aria-label="닫기">'+closeIcon+'</button></div>'+
  (object?'<div class="inkScope"><button id="scopeAll" aria-pressed="'+!local+'">장면 전체</button><button id="scopeOne" aria-pressed="'+local+'">선택한 물체</button></div>':'')+
  (!local?'<div class="inkPresets">'+buttons+'</div>':'')+
  '<small class="inkScopeHint">'+description+'</small>'+
  '<section>'+swatch('fill','채움색')+
  '<label class="fillSwitch"><input type="checkbox" id="uniformFill" '+(scope.ink?.fill?'checked':'')+'>'+'모든 면을 한 색으로'+'</label></section>'+
  line('inner','안쪽 선')+line('outer','바깥 선')+
  '<p id="inkError" role="alert" hidden>#ACC0DD처럼 여섯 자리로 적어 주세요.</p>'+
  (!local?'<details id="inkRoles"><summary>부위별 색</summary>'+accent+'<div id="roleList">'+options.map(k=>swatch(k,roles[k],true)).join('')+'</div></details>':'')+
  '<button class="wide" id="paletteReset">'+(local?'장면 전체 설정 따르기':'처음 색과 굵기로')+'</button>'
 node.hidden=false
 node.scrollTop=0
 $('exitInspect').onclick=close
 if(object){
  $('scopeAll').onclick=()=>styles(false)
  $('scopeOne').onclick=()=>styles(true)
 }
 function applyPreset(id){
  change(()=>Object.assign(scene,Ink.preset(id)))
  styles(false)
 }
 node.querySelectorAll('[data-preset]').forEach(el=>el.onclick=()=>applyPreset(el.dataset.preset))
 $('paletteReset').onclick=()=>{
  if(!local)return applyPreset(mode)
  if(members.some(o=>o.ink))change(()=>members.forEach(o=>delete o.ink))
  styles(true)
 }
 function syncFill(){
  const value=ink().fill
  $('uniformFill').checked=!!scope.ink?.fill
  $('picker-fill').value=value||fallback()
  const field=node.querySelector('[data-hex="fill"]')
  field.value=value?.toUpperCase()||''
  field.placeholder=local?'장면 색':'부위별'
  if(!local){
   for(const row of $('roleList').querySelectorAll('.inkRow')){
    const key=row.querySelector('[data-role]').dataset.role
    const blocked=Boolean(value&&!['sharedSeam','personStroke','shadowFill'].includes(key))||
     (key==='personStroke'&&ink().accentPeople===false)
    row.querySelectorAll('input').forEach(el=>el.disabled=blocked)
    row.title=blocked?(key==='personStroke'?'‘사람은 다른 색 선으로 그리기’를 먼저 켜 주세요.':'‘모든 면을 한 색으로’를 끄면 바꿀 수 있어요.'):''
   }
  }
 }
 function update(key,value,role){
  if(local){
   for(const o of members){
    // Layouts that are kept, see context() in ground.js, share the colours of the object.
    o.ink={...o.ink}
    if(value===null)delete o.ink[key]
    else o.ink[key]=value
    if(!Object.keys(o.ink).length)delete o.ink
   }
  }else{
   scene.ink??=Ink.current(scene)
   if(role||key.endsWith('Stroke'))scene.style[key]=value
   else if(value===null)delete scene.ink[key]
   else scene.ink[key]=value
  }
  if(key==='fill')syncFill()
  else if(key.endsWith('Width'))$('out-'+key).value=thick(value)
  else{
   $('picker-'+key).value=value
   node.querySelector('[data-hex="'+key+'"]').value=value.toUpperCase()
  }
 }
 syncFill()
 if($('accentPeople'))$('accentPeople').onchange=e=>change(()=>{
  if(e.target.checked)delete scene.ink.accentPeople
  else scene.ink.accentPeople=false
  syncFill()
 })
 $('uniformFill').onchange=e=>change(()=>update('fill',e.target.checked?$('picker-fill').value:null))
 // A single pointer drag can emit many input events. Keep one history step for the gesture.
 for(const el of node.querySelectorAll('[data-ink],[data-role]')){
  const key=el.dataset.ink||el.dataset.role,role=!!el.dataset.role
  let editing=false
  function apply(){
   const value=el.type==='range'?Number(el.value):el.value
   const before=role?scene.style[key]:ink()[key]
   if(value===before&&!(key==='fill'&&!scope.ink?.fill))return
   if(!editing){checkpoint();editing=true}
   update(key,value,role)
   render()
  }
  el.oninput=apply
  el.onchange=()=>{apply();editing=false}
  el.onblur=()=>editing=false
  if(el.type!=='color')continue
  const text=node.querySelector('[data-hex="'+key+'"]')
  const reset=()=>{
   text.value=key==='fill'&&!ink().fill?'':el.value.toUpperCase()
   text.removeAttribute('aria-invalid')
   $('inkError').hidden=true
  }
  el.addEventListener('input',reset)
  text.onfocus=()=>text.select()
  text.oninput=()=>{
   const valid=/^#?[0-9a-f]{6}$/i.test(text.value)
   $('inkError').hidden=valid||!text.value
   text.setAttribute('aria-invalid',String(!valid&&!!text.value))
  }
  text.onchange=()=>{
   if(/^#?[0-9a-f]{6}$/i.test(text.value)){
    el.value='#'+text.value.replace('#','')
    apply();editing=false
   }
   reset()
  }
  text.onkeydown=e=>{
   if(e.key==='Enter')text.blur()
   if(e.key!=='Escape')return
   // First the text that is not a colour yet, then the panel.
   const typed=text.value
   reset()
   if(text.value===typed){text.defaultValue=typed;return}
   e.preventDefault();e.stopPropagation();text.select()
  }
 }
}
