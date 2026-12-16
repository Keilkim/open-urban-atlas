window.drawInkPanel=({node,scene,object,code=object?.code,local,checkpoint,render,change,close,styles,title,closeIcon})=>{
 const Ink=window.AtlasInks,$=id=>node.querySelector('#'+id)
 const roles={buildingFill:'건물 벽',windowFill:'창문',roofFill:'지붕',roadFill:'차도',laneMarking:'노면 표시',
  sidewalkFill:'보도',curbFill:'연석',tactileFill:'점자블록',metalFill:'금속',glassFill:'유리',vegetationFill:'나뭇잎',
  sharedSeam:'포장 이음선',shadowFill:'그림자',personFill:'인물 채움',personStroke:'인물 강조선'}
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
  return '<button data-preset="'+id+'" aria-pressed="'+(id===mode)+'" title="'+label+' 기본값 적용">'+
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
 function line(key,label){
  const width=key+'Width',v=ink()[width]
  return '<section>'+swatch(key+'Stroke',label)+
   '<label class="inkRange"><span>굵기</span><input type="range" aria-label="'+label+' 굵기" min="0" max="100" value="'+v+'" data-ink="'+width+'">'+
   '<output id="out-'+width+'">'+(v||'숨김')+'</output></label></section>'
 }
 const heading=local?'선택한 물체':'전체 스타일'
 const customCount=scene.objects.filter(o=>o.ink).length+(scene.mapShapes?.reduce((n,o)=>n+Number(!!o.ink)+
  Object.values(o.walks||{}).filter(w=>w.ink).length+(o.crossings?.filter(c=>c.ink).length||0),0)||0)
 const description=local?title+' · '+(window.ATLAS.items[code]?.recipeId?'조합 전체에 적용':'이 배치에만 적용'):
  customCount?'개별 설정 '+customCount+'건은 유지됩니다.':'새로 배치하는 물체에도 적용됩니다.'
 const accent=!local&&scene.style.personStroke?'<label class="fillSwitch"><input id="accentPeople" type="checkbox" '+
  (ink().accentPeople===false?'':'checked')+'>인물에 별도 강조선 사용</label>':''
 const options=Object.keys(roles).filter(k=>scene.style[k]&&(k!=='shadowFill'||mode==='original'))
 node.classList.add('inkPanel')
 node.innerHTML='<div class="row"><h2>'+heading+'</h2><button class="sq" id="exitInspect" aria-label="닫기">'+closeIcon+'</button></div>'+
  (object?'<div class="inkScope"><button id="scopeAll" aria-pressed="'+!local+'">장면 전체</button><button id="scopeOne" aria-pressed="'+local+'">선택한 물체</button></div>':'')+
  (!local?'<div class="inkPresets">'+buttons+'</div>':'')+
  '<small class="inkScopeHint">'+description+'</small>'+
  '<section>'+swatch('fill','채움색')+
  '<label class="fillSwitch"><input type="checkbox" id="uniformFill" '+(scope.ink?.fill?'checked':'')+'>'+(local?'선택한 물체를 단색으로':'전체 면을 단색으로')+'</label></section>'+
  line('inner','이너라인')+line('outer','아웃라인')+
  '<p id="inkError" role="alert" hidden>예시처럼 여섯 자리로 입력하세요. #ACC0DD</p>'+
  (!local?'<details id="inkRoles"><summary>부위별 색상</summary>'+accent+'<div id="roleList">'+options.map(k=>swatch(k,roles[k],true)).join('')+'</div></details>':'')+
  '<button class="wide" id="paletteReset">'+(local?'전체 스타일 따르기':'현재 프리셋으로 초기화')+'</button>'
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
  if(object.ink)change(()=>delete object.ink)
  styles(true)
 }
 function syncFill(){
  const value=ink().fill
  $('uniformFill').checked=!!scope.ink?.fill
  $('picker-fill').value=value||fallback()
  const field=node.querySelector('[data-hex="fill"]')
  field.value=value?.toUpperCase()||''
  field.placeholder=local?'전체 색상':'부위별'
  if(!local){
   for(const row of $('roleList').querySelectorAll('.inkRow')){
    const key=row.querySelector('[data-role]').dataset.role
    const blocked=Boolean(value&&!['sharedSeam','personStroke','shadowFill'].includes(key))||
     (key==='personStroke'&&ink().accentPeople===false)
    row.querySelectorAll('input').forEach(el=>el.disabled=blocked)
    row.title=blocked?(key==='personStroke'?'인물 강조선을 켜세요.':'단색 채움을 꺼야 부위별 색을 바꿀 수 있습니다.'):''
   }
  }
 }
 function update(key,value,role){
  if(local){
   object.ink??={}
   if(value===null)delete object.ink[key]
   else object.ink[key]=value
   if(!Object.keys(object.ink).length)delete object.ink
  }else{
   scene.ink??=Ink.current(scene)
   if(role||key.endsWith('Stroke'))scene.style[key]=value
   else if(value===null)delete scene.ink[key]
   else scene.ink[key]=value
  }
  if(key==='fill')syncFill()
  else if(key.endsWith('Width'))$('out-'+key).value=value||'숨김'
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
   if(e.key==='Escape')reset()
   if(e.key==='Escape'||e.key==='Enter')text.blur()
  }
 }
}
