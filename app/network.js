// Prepare an analysis only when requested. No data leaves the browser.
window.AtlasNetwork=(()=>{
'use strict'
const $=id=>document.getElementById(id)
const labels={connected:'직접 연결',adjacent:'인접',attached:'부착','pedestrian-access':'보행 연결',
 'guides-to':'유도',accompanies:'동행','supported-by':'설치면','over-road':'차도 위 표시'}
const sources={generated:'조합',geometry:'평면 접점',surface:'설치 높이'}
function el(tag,text,cls){
 const element=document.createElement(tag)
 if(text!=null)element.textContent=text
 if(cls)element.className=cls
 return element
}
function open(scene,selected,download,reveal){
 const graph=AtlasAnalysis.build(scene),{nodes,objects,pairs}=AtlasAnalysis.index(graph)
 const rows=[...objects.values()].sort((a,b)=>b.neighbours.size-a.neighbours.size)
 const dialog=$('network'),detail=$('networkDetail'),list=$('networkList')
 const filter=$('onlyIsolated'),search=$('networkSearch')
 let active=objects.has(selected)?selected:rows[0]?.node.id
 const stack=[]
 $('objectCount').textContent=rows.length
 $('pairCount').textContent=pairs
 $('isolatedCount').textContent=rows.filter(r=>!r.neighbours.size).length
 $('networkError').hidden=true
 $('networkScope').textContent=scene.mapShapes?.length?
  '원래 각도를 유지한 지도 도형은 분석에서 제외됩니다.':'분석 파일에는 장면 전체의 물체와 부품이 포함됩니다.'
 search.value=''
 filter.setAttribute('aria-pressed','false')
 function choose(id,follow=false){
  if(follow){
   stack.push(active)
   filter.setAttribute('aria-pressed','false')
   search.value=''
  }else stack.length=0
  active=id
  render()
  if(follow)detail.querySelector('h3')?.focus({preventScroll:true})
 }
 function rowButton(node,value,cls){
  const button=el('button',null,cls)
  const label=el('span',node.name)
  label.append(el('small',node.id))
  button.append(label,el('span',value))
  button.dataset.node=node.id
  return button
 }
 function showObject({node,neighbours,children,internal}){
  const head=el('div',null,'row')
  const title=el('h3',node.name)
  title.tabIndex=-1
  const jump=el('button','화면에서 보기')
  jump.id='networkLocate'
  jump.onclick=()=>{dialog.close();reveal(node.id)}
  head.append(title,jump)
  if(stack.length){
   const back=el('button','‹ 이전 물체','networkBack')
   back.onclick=()=>{active=stack.pop();render()}
   detail.append(back)
  }
  const meta=el('small',node.id+' · '+node.code)
  const xyz=el('div',null,'networkXYZ')
  node.position.forEach((n,i)=>xyz.append(el('span','XYZ'[i]+'  '+Number(n.toFixed(2)).toLocaleString('ko-KR')+' mm')))
  const peers=el('h4','이웃 물체 '+neighbours.size)
  detail.append(head,meta,xyz,peers)
  if(!neighbours.size)detail.append(el('p','현재 도형과 배치에서 확인된 이웃이 없습니다.'))
  for(const [id,edges] of neighbours){
   const types=new Set(edges.map(e=>{
    const from=nodes.get(e.a).ownerId===node.id
    if(e.type==='supported-by')return from?'설치면':'위에 놓인 물체'
    if(e.type==='over-road')return from?'아래 차도':'차도 위 표시'
    const arrow=['connected','adjacent','accompanies'].includes(e.type)?'':from?' →':' ←'
    return (labels[e.type]||e.type)+arrow
   }))
   const button=rowButton(objects.get(id).node,[...types].join(' · '),'networkPeer')
   button.title=edges.map(e=>e.a+' → '+e.b+' ('+sources[e.basis]+')').join('\n')
   button.onclick=()=>choose(id,true)
   detail.append(button)
  }
  if(internal.length||children.length){
   const group=el('details')
   group.append(el('summary','내부 관계 '+internal.length+'개 · 부품과 접속 구간 '+children.length+'개'))
   for(const {a,b,type} of internal){
    const text=id=>nodes.get(id).name+' ('+(id===node.id?'본체':id.slice(node.id.length+1))+')'
    const arrow=['connected','adjacent','accompanies'].includes(type)?' ↔ ':' → '
    const line=el('div',null,'networkEdge')
    line.append(el('b',labels[type]||type),el('span',text(a)+arrow+text(b)))
    group.append(line)
   }
   for(const child of children){
    const line=el('div',null,'networkEdge')
    line.append(el('b',child.kind==='logical'?'접속 구간':'부품'),el('span',child.name+' · '+child.id))
    group.append(line)
   }
   peers.before(group)
  }
 }
 function render(){
  const q=search.value.trim().toLowerCase()
  const isolated=filter.getAttribute('aria-pressed')==='true'
  const matches=rows.filter(r=>(!isolated||!r.neighbours.size)&&
   [r.node.name,r.node.id,r.node.code].some(s=>s.toLowerCase().includes(q)))
  if(!matches.some(r=>r.node.id===active))active=matches[0]?.node.id
  const entries=document.createDocumentFragment()
  for(const r of matches){
   const b=rowButton(r.node,r.neighbours.size,'networkItem')
   b.setAttribute('aria-pressed',String(active===r.node.id))
   b.lastChild.setAttribute('aria-label','이웃 '+r.neighbours.size+'개')
   entries.append(b)
  }
  list.replaceChildren(entries)
  detail.replaceChildren()
  if(active){
   showObject(objects.get(active))
   const current=list.querySelector('[aria-pressed=true]')
   if(current.offsetTop<list.scrollTop||current.offsetTop+current.offsetHeight>list.scrollTop+list.clientHeight)
    list.scrollTop=current.offsetTop
   if(current.offsetLeft<list.scrollLeft||current.offsetLeft+current.offsetWidth>list.scrollLeft+list.clientWidth)
    list.scrollLeft=current.offsetLeft
  }else{
   detail.append(el('p',rows.length?'조건에 맞는 물체가 없습니다.':'장면에 물체를 배치하면 연결을 확인할 수 있습니다.'))
  }
  detail.scrollTop=0
 }
 list.onclick=e=>{
  const b=e.target.closest('button[data-node]')
  if(b){choose(b.dataset.node);list.querySelector('[aria-pressed=true]').focus({preventScroll:true})}
 }
 search.oninput=()=>{stack.length=0;list.scrollTop=0;render()}
 filter.onclick=()=>{
  filter.setAttribute('aria-pressed',String(filter.getAttribute('aria-pressed')!=='true'))
  stack.length=0;render()
 }
 function save(sql){
  try{
   const dataset=[{key:'scene',graph}]
   const text=sql?AtlasSQL.export(dataset):JSON.stringify(dataset,null,2)
   download(new Blob([text],{type:sql?'application/sql':'application/json'}),'urban-atlas-analysis.'+(sql?'sql':'json'))
  }catch(error){$('networkError').textContent=error.message;$('networkError').hidden=false}
 }
 $('analysisJson').onclick=()=>save(false)
 $('analysisSql').onclick=()=>save(true)
 dialog.onclose=()=>{
  list.replaceChildren();detail.replaceChildren()
  list.onclick=search.oninput=filter.onclick=$('analysisJson').onclick=$('analysisSql').onclick=dialog.onclose=null
 }
 dialog.showModal()
 render()
}
return {open}
})()
