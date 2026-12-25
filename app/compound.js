// The editor works on a private, local copy. Applying a layout makes one
// scene edit and retains the lot ID and the existing wall and roof anchors.
window.AtlasCompound=(()=>{
'use strict'
const B=window.AtlasBuildings,L=window.AtlasLots,A=window.AtlasAvenue
const $=id=>document.getElementById('compound'+id)
const copy=p=>JSON.parse(JSON.stringify(p))
const name=code=>code==='gate'?'정문과 경비실':window.ATLAS.items[code].nameKo
const block=k=>k.startsWith('b')
const member=(p,k)=>k==='gate'?p.gate:(block(k)?p.blocks:p.fixtures)[Number(k.slice(1))]
function overhead({paths,plan}){
 const {widthMm:w,depthMm:d}=plan
 const rect=({x,y,w,d},fill,stroke='none')=>'<rect x="'+(x-w/2)+'" y="'+(y-d/2)+'" width="'+w+
  '" height="'+d+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="90"/>'
 const list=[rect({x:0,y:0,w,d},'#edf0ee','#a6b2b8')]
 for(const p of paths)list.push(rect(p,p.part==='garden'?'#d2e6c6':'white'))
 for(const p of L.bases(plan)){
  const k=p.key,item=member(plan,k)
  list.push('<g data-member="'+k+'">')
  if(block(k)){
   list.push(rect(p,item.fill||'#b7cee8','#58718d'))
   list.push('<text x="'+p.x+'" y="'+p.y+'" font-size="1700" fill="#223d50" text-anchor="middle" dominant-baseline="middle">'+(101+Number(k.slice(1)))+'동</text>')
  }else if(item.heightMm){
   const r=Math.max(700,Math.min(1800,item.heightMm*.32))
   list.push('<circle cx="'+p.x+'" cy="'+p.y+'" r="'+r+'" fill="#a9d2aa" stroke="#46816b" stroke-width="90"/>')
  }else{
   list.push(rect(p,k==='gate'?'#edc689':'#8aacc5','#425565'))
  }
  list.push('</g>')
 }
 return {box:[-w/2,-d/2,w,d],html:list.join('')}
}
function open(scene,item,symbols,apply){
 const dialog=$('Dialog'),map=$('Map'),fields=$('Fields'),choose=$('Member'),addKind=$('AddKind')
 const options=item.options,ink=window.AtlasInks.effective(scene,item.code,item.ink)
 const history=[],future=[]
 let plan=B.courtyard(options).plan,key='b0',manual=!!options.compound
 const bearing=window.AtlasBearing
 let top=false,angle=bearing.normal(scene.view+bearing.angle(item)),drag=null,adding=false
 const current=()=>member(plan,key)
 const state=()=>({plan,key,manual})
 const itemWithPlan=()=>({...item,options:{...options,compound:plan}})
 function hint(message=''){
  $('Hint').textContent=message||(adding?name(addKind.value)+' · 놓을 자리를 누르세요.':
   top?'항목을 끌어 옮기세요. 정문 쪽이 아래예요.':'항목을 끌어 옮기세요. 가려진 시설은 평면에서 선택하세요.')
  $('Hint').classList.toggle('issue',!!message)
 }
 function paint(){
  const shape=top?overhead(B.courtyard(itemWithPlan().options)):
   B.draw(itemWithPlan(),angle,scene.style,ink,(code,facing)=>{
    const id=symbols.symbol(scene,{code,options:{}},facing,0,item,false)
    return '<use href="#'+id+'"/>'
   })
  const [x,y,w,h]=shape.box,pad=Math.max(w,h)*.042
  map.setAttribute('viewBox',[x-pad,y-pad,w+2*pad,h+2*pad].join(' '))
  map.innerHTML=shape.html
  if(!adding){
   const el=map.querySelector('[data-member="'+key+'"]')
   const b=el.getBBox(),p=Math.max(300,pad*.21)
   const outline=document.createElementNS('http://www.w3.org/2000/svg','rect')
   for(const [k,v] of Object.entries({x:b.x-p,y:b.y-p,width:b.width+p*2,height:b.height+p*2,rx:p,
      transform:el.getAttribute('transform')||'',class:'compoundSelected'}))outline.setAttribute(k,v)
   map.append(outline)
  }
 }
 function draw(message=''){
  $('Undo').disabled=!history.length
  $('Redo').disabled=!future.length
  $('Reset').disabled=!manual
  $('View').disabled=top
  $('Perspective').setAttribute('aria-pressed',String(!top))
  $('Plan').setAttribute('aria-pressed',String(top))
  $('Add').setAttribute('aria-pressed',String(adding))
  map.classList.toggle('adding',adding)
  const codes=[...A.trees,...L.amenities,...(plan.gate?[]:['gate'])]
  const previous=addKind.value
  addKind.replaceChildren(...codes.map(code=>new Option(name(code),code)))
  if(codes.includes(previous))addKind.value=previous
  choose.replaceChildren(...plan.blocks.map((b,i)=>new Option((101+i)+'동 · '+(b.floors||options.floors)+'층','b'+i)),
   ...(plan.gate?[new Option(name('gate'),'gate')]:[]),
   ...plan.fixtures.map((f,i)=>new Option(name(f.code)+' '+(i+1),'f'+i)))
  choose.value=key
  const part=current()
  const number=(id,label,value,min,max,step=.1)=>
   '<label class="row">'+label+'<input type="number" id="compound'+id+'" value="'+Math.round(value*10)/10+'" min="'+min+'" max="'+max+'" step="'+step+'"></label>'
  const reach=mm=>Math.floor(mm/200)/10
  const xy=number('X','가로 위치 (m)',part.x/1000,-reach(plan.widthMm),reach(plan.widthMm))+
   number('Y','세로 위치 (m)',part.y/1000,-reach(plan.depthMm),reach(plan.depthMm))
  // The same thing keeps its fields, and with them the keyboard.
  const write=html=>{window.AtlasFields.fill(fields,html,fields.dataset.key===key);fields.dataset.key=key}
  if(block(key)){
   write(number('Floors','층수',part.floors||options.floors,4,24,1)+
    number('Width','동 폭 (m)',part.w/1000,6,60)+number('Depth','동 깊이 (m)',part.d/1000,5,38)+
    '<label class="row">외벽 색<input id="compoundWall" type="color" value="'+(part.fill||scene.style.buildingFill)+'" '+(ink.fill?'disabled':'')+'></label>'+
    (ink.fill?'<small>전체 채움 색이 적용 중이에요.</small>':'')+xy+
    '<button id="compoundInherit">단지 층수와 색 따르기</button>')
   $('Floors').onchange=e=>changeNumber(e,'층수','floors',1)
   $('Width').onchange=e=>changeNumber(e,'동 폭','w')
   $('Depth').onchange=e=>changeNumber(e,'동 깊이','d')
   $('Wall').onchange=e=>edit((p,t)=>{t.fill=e.target.value})
   $('Inherit').onclick=()=>edit((p,t)=>{delete t.floors;delete t.fill})
  }else{
   write((part.heightMm?'<label class="row">수종<select id="compoundSpecies"></select></label>'+
    number('Height','높이 (m)',part.heightMm/1000,part.code===A.young?1.8:3,part.code===A.young?6:15):'')+xy+
    '<div class="row">'+(part.code?'<button id="compoundRotate">회전 · '+part.rotation+'°</button>':'')+
    '<button id="compoundRemove">삭제</button></div>')
   if(part.heightMm){
    $('Species').replaceChildren(...A.trees.map(c=>new Option(name(c),c)))
    $('Species').value=part.code
    $('Species').onchange=e=>edit((p,t)=>{
     t.code=e.target.value
     const {min,max}=A.span(t)
     t.heightMm=Math.max(min,Math.min(max,t.heightMm))
    })
    $('Height').onchange=e=>changeNumber(e,'높이','heightMm',1000,100)
   }
   if(part.code)$('Rotate').onclick=()=>edit((p,t)=>{t.rotation=(t.rotation+90)%360})
   $('Remove').onclick=()=>edit(p=>{
    if(key==='gate')p.gate=null
    else p.fixtures.splice(Number(key.slice(1)),1)
    return 'b0'
   })
  }
  $('X').onchange=e=>changeNumber(e,'가로 위치','x')
  $('Y').onchange=e=>changeNumber(e,'세로 위치','y')
  paint();hint(message)
 }
 // A number outside the limits goes to the nearest one, and one that finds no
 // room goes as far as there is some. The line below says so.
 function changeNumber(e,label,field,scale=1000,step=1){
  const el=e.target,typed=el.valueAsNumber
  if(!Number.isFinite(typed))return draw()
  const min=Number(el.min),max=Number(el.max),unit=scale===1?'층':' m'
  const was=current()[field]??options[field],to=Math.round(Math.max(min,Math.min(max,typed))*scale/step)*step
  const issue=n=>{
   const next=copy(plan)
   member(next,key)[field]=n
   return L.planIssue(next)
  }
  const refused=issue(to),grid=scale===1?1:100
  let n=to
  while(n!==was&&issue(n))n+=Math.sign(was-n)*Math.min(grid,Math.abs(was-n))
  if(n===was&&refused)return draw(refused)
  const said=refused?(field==='x'||field==='y'?'빈자리가 있는 ':'자리가 좁아 ')+Math.round(n/scale*10)/10+unit+(unit==='층'?'으로':'로')+' 맞췄어요.':window.AtlasWords.limit(label,typed,min,max,unit)
  if(n===was)return draw(said)
  edit((p,t)=>{t[field]=n})
  hint(said)
 }
 function edit(fn,automatic=false){
  const next=copy(plan)
  const select=fn(next,member(next,key))||key
  const issue=L.planIssue(next)
  if(issue)return draw(issue)
  history.push(state())
  if(history.length>100)history.shift()
  future.length=0
  plan=next;key=select;manual=!automatic;adding=false
  draw()
 }
 function restore(from,to){
  if(!from.length||drag)return
  to.push(state())
  ;({plan,key,manual}=from.pop())
  adding=false;draw()
 }
 function point(e){
  const {x,y}=new DOMPoint(e.clientX,e.clientY).matrixTransform(map.getScreenCTM().inverse())
  return top?[x,y]:bearing.rot([y/bearing.g+x/Math.sqrt(3),y/bearing.g-x/Math.sqrt(3)],45-angle)
 }
 const snap=v=>Math.round(v/100)*100
 map.onpointerdown=e=>{
  if(e.button!==0||drag)return
  if(adding){
   const [x,y]=point(e).map(snap),code=addKind.value
   if(code!=='gate'&&plan.fixtures.length>=L.maxFixtures)return hint('단지 안에 시설을 '+L.maxFixtures+'개까지 놓을 수 있어요.')
   return edit(p=>{
    if(code==='gate'){p.gate={x,y};return 'gate'}
    const f={x,y,code,rotation:0}
    if(A.isTree(code))f.heightMm=snap(A.base(code))
    p.fixtures.push(f)
    return 'f'+(p.fixtures.length-1)
   })
  }
  const id=e.target.closest('[data-member]')?.dataset.member
  if(!id)return
  key=id;draw()
  const [x,y]=point(e)
  map.setPointerCapture(e.pointerId)
  drag={x,y,pointer:e.pointerId,cx:e.clientX,cy:e.clientY}
 }
 function delta(e){
  const [x,y]=point(e)
  return {x:snap(current().x+x-drag.x),y:snap(current().y+y-drag.y)}
 }
 const moved=e=>Math.hypot(e.clientX-drag.cx,e.clientY-drag.cy)>3
 map.onpointermove=e=>{
  if(!drag||drag.pointer!==e.pointerId)return
  const next=copy(plan),position=moved(e)?delta(e):current()
  Object.assign(member(next,key),position)
  const issue=L.planIssue(next)
  // Translate in the root SVG's coordinates to preserve
  // each fixture's own translation and scale, even under pointer capture.
  const ctm=map.getScreenCTM()
  for(const el of map.querySelectorAll('[data-member="'+key+'"],.compoundSelected')){
   if(!el.dataset.original)el.dataset.original=el.getAttribute('transform')||' '
   el.setAttribute('transform','translate('+((e.clientX-drag.cx)/ctm.a)+' '+((e.clientY-drag.cy)/ctm.d)+') '+el.dataset.original)
  }
  map.classList.toggle('blocked',!!issue)
  hint(issue)
 }
 map.onpointerup=e=>{
  if(!drag||drag.pointer!==e.pointerId)return
  const pos=moved(e)&&delta(e)
  drag=null;map.classList.remove('blocked')
  if(pos)edit((p,t)=>{Object.assign(t,pos)})
  else paint()
 }
 map.onlostpointercapture=map.onpointercancel=()=>{
  if(!drag)return
  drag=null;map.classList.remove('blocked');draw()
 }
 choose.onchange=()=>{key=choose.value;adding=false;draw()}
 $('Perspective').onclick=()=>{top=false;adding=false;draw()}
 $('Plan').onclick=()=>{top=true;draw()}
 $('View').onclick=()=>{angle=bearing.normal(angle+90);draw()}
 $('Reset').onclick=()=>edit(p=>{
  Object.assign(p,B.courtyard({...options,compound:null}).plan)
  return 'b0'
 },true)
 $('Add').onclick=()=>{adding=!adding;if(adding)top=true;draw()}
 addKind.onchange=()=>hint()
 $('Apply').onclick=()=>{
  if(!history.length){dialog.close();return}
  const next=itemWithPlan()
  if(!manual)delete next.options.compound
  const message=apply(next)
  if(message)hint(message)
  else dialog.close()
 }
 $('Undo').onclick=()=>restore(history,future)
 $('Redo').onclick=()=>restore(future,history)
 dialog.onkeydown=e=>{
  if(e.target.tagName==='INPUT')return
  if(e.key==='Escape'&&adding){e.preventDefault();adding=false;draw()}
  if((e.metaKey||e.ctrlKey)&&['KeyZ','KeyY'].includes(e.code)){
   e.preventDefault()
   $(e.shiftKey||e.code==='KeyY'?'Redo':'Undo').click()
  }
  if(e.key==='Delete'&&$('Remove')){e.preventDefault();$('Remove').click()}
 }
 dialog.onclose=()=>{
  map.replaceChildren();fields.replaceChildren()
  delete fields.dataset.key
  map.classList.remove('blocked')
 }
 dialog.showModal()
 draw()
}
window.AtlasFields.attach($('Side'),{undo:back=>$(back?'Undo':'Redo').click(),leave:()=>$('Dialog').close()})
return {open}
})()
