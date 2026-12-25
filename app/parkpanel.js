// Edit a local copy. Only Apply changes the main scene and its undo history.
globalThis.AtlasParkPanel=(()=>{
'use strict'
const $=id=>document.getElementById(id)
const esc=s=>String(s).replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]))
const fmt=n=>n.toLocaleString('ko-KR',{maximumFractionDigits:2})
const P=AtlasParks,T=AtlasTerrain,A=AtlasParkAnalysis,R=AtlasConstraints
const {line,dist,bounds}=P
const option=(v,label)=>'<option value="'+esc(v)+'">'+esc(label)+'</option>'
const options=dict=>Object.entries(dict).map(([k,v])=>option(k,v)).join('')
const measure=(k,v)=>'<div class="parkMeasure"><span>'+esc(k)+'</span><strong>'+esc(v)+'</strong></div>'
const messages=warnings=>warnings.map(s=>'<p class="parkMessage">'+esc(s)+'</p>').join('')
const pathD=a=>P.rings(a).map(r=>line(r)+'Z').join('')
const circ=([x,y],r,attrs)=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" '+attrs+'/>'
const center=([l,t,r,b])=>[(l+r)/2,(t+b)/2]
const entries=plan=>[...plan.areas,...plan.paths,...plan.entrances.map((p,i)=>({kind:'entrance',points:[p],id:'@'+i}))]
const source={osm:'OSM 지도',plan:'계획 자료',local:'직접 편집'}
function frame(scene){
 const points=[...(scene.mapShapes||[]).flatMap(s=>s.points),...scene.objects.flatMap(o=>R.footprint(o)),
  ...entries(scene.parkPlan).flatMap(a=>a.points)]
 for(const box of [scene.mapBounds,scene.terrain?.bounds])if(box)points.push(box.slice(0,2),box.slice(2))
 if(!points.length)return [-50000,-40000,50000,40000]
 const [l,t,r,b]=bounds(points),dx=Math.max(0,10000-(r-l)/2),dy=Math.max(0,10000-(b-t)/2)
 return [l-dx,t-dy,r+dx,b+dy]
}
function baseMap(scene){
 let bg='',items=''
 for(const s of (scene.mapShapes||[])){
  if(s.kind==='road')bg+='<path d="'+line(s.points)+'" stroke="#ccd4db" stroke-width="'+s.widthMm+'" fill="none" stroke-linecap="round" stroke-linejoin="round"/>'
  else if(s.kind==='building')items+='<path d="'+pathD(s)+'" fill="#dee4eb" stroke="#9facbe" stroke-width="105"/>'
 }
 for(const o of scene.objects){
  const street=o.code.startsWith('road.'),building=o.code.startsWith('building.')
  if(o.options.site)continue
  if(street||building||o.code==='sidewalk.paving'){
   const path='<path d="'+line(R.footprint(o))+'Z" fill="'+(building?'#dce3eb':street?'#ccd4db':'#eae6de')+'" stroke="#acbac6" stroke-width="90"/>'
   if(building)items+=path
   else bg+=path
  }else items+=symbol(o,false)
 }
 return [bg,items]
}
function symbol(o,fresh){
 const tree=AtlasAvenue.isTree(o.code)
 return circ(o.position,tree?Math.max(750,(o.options.heightMm||5500)*.27):470,
  'fill="'+(tree?fresh?'#509c6f':'#8ebd82':fresh?'#cf8428':'#6a8199')+'" stroke="'+(tree?'#26735b':'#fff')+'" stroke-width="95"')
}
function hill(t){
 if(!t)return ''
 const [l,a,r,b]=t.bounds,dx=(r-l)/26,dy=(b-a)/26
 let low=Infinity,high=-low,s=''
 for(const z of t.values){low=Math.min(low,z);high=Math.max(high,z)}
 for(let i=0;i<26;i++)for(let j=0;j<26;j++){
  const x=l+i*dx,y=a+j*dy
  const f=(T.height(t,[x+dx/2,y+dy/2])-low)/(high-low||1)
  s+='<rect x="'+x+'" y="'+y+'" width="'+(dx+2)+'" height="'+(dy+2)+'" fill="hsl('+(178-146*f)+' 40% '+(87-14*f)+'%)"/>'
 }
 return s
}
function open(scene,download,apply){
 const dialog=$('parksDialog'),svg=$('parkMap'),tabs=dialog.querySelectorAll('[data-park-tab]')
 const empty={areas:[],paths:[],entrances:[]}
 let plan=structuredClone(scene.parkPlan||empty),terrain=scene.terrain,added=[]
 let selected=(plan.areas.find(a=>a.kind==='park')||entries(plan)[0])?.id,vertex=-1
 let tab='edit',drawing=null,gesture=null,report=null,route=-1,serial=0,loading=0
 let zoom=1,focus,view,unit,spacing=6
 const past=[],future=[],base=baseMap(scene)
 const working=()=>({...scene,parkPlan:plan,terrain,objects:scene.objects.concat(added)})
 const extent=()=>scene.mapBounds||terrain?.bounds||frame(working())
 const current=()=>entries(plan).find(a=>a.id===selected)
 const record=()=>({plan,terrain,added,selected})
 const resetAnalysis=()=>{report=null;route=-1;$('parkResult').replaceChildren()}
 const status=(s,error=false)=>{
  $('parkStatus').dataset.error=String(error)
  $('parkStatus').textContent=s||('영역 '+plan.areas.length+'개 · 길 '+plan.paths.length+'개 · 출입구 '+plan.entrances.length+'개'+(added.length?' · 추가한 물체 '+added.length+'개':''))
 }
 // A number outside its limits goes to the nearest one, with a word about it.
 function within(el,label,unit){
  const [min,max]=[el.min,el.max].map(Number),n=el.valueAsNumber
  const said=Number.isFinite(n)?AtlasWords.limit(label,n,min,max,unit):''
  if(said)el.value=Math.max(min,Math.min(max,n))
  return said
 }
 function update(fn,keepInputs=false){
  const before=record()
  try{
   plan=structuredClone(plan)
   fn()
   plan=AtlasParkImport.read(plan)
   past.push(before)
   if(past.length>24)past.shift()
   future.length=0
   resetAnalysis()
   render(keepInputs)
   return true
  }catch(e){
   ;({plan,terrain,added,selected}=before)
   render();status(e.message,true)
   return false
  }
 }
 function undo(from,to){
  if(drawing&&from===past){
   if(drawing.points.length)drawing.points.pop()
   else drawing=null
  }else if(from.length&&!drawing){
   to.push(record())
   ;({plan,terrain,added,selected}=from.pop())
   vertex=-1
   resetAnalysis()
  }
  render()
 }
 function newId(){
  let id
  do{id='local-'+(++serial)}while(entries(plan).some(s=>s.id===id))
  return id
 }
 function fit(){
  const box=frame(working())
  focus=center(box)
  zoom=1
  view={w:(box[2]-box[0])*1.18,h:(box[3]-box[1])*1.18}
  paint()
 }
 function scale(f,anchor=focus){
  const old=zoom
  zoom=Math.min(250,Math.max(.05,old*f))
  focus=focus.map((x,i)=>anchor[i]+(x-anchor[i])*old/zoom)
  paint()
 }
 function world(e){
  const p=new DOMPoint(e.clientX,e.clientY).matrixTransform(svg.getScreenCTM().inverse())
  return [Math.round(p.x),Math.round(p.y)]
 }
 function paint(){
  if(!view)return
  const w=view.w/zoom,h=view.h/zoom,[x,y]=focus
  svg.setAttribute('viewBox',[x-w/2,y-h/2,w,h].join(' '))
  unit=Math.max(w/(svg.clientWidth||600),h/(svg.clientHeight||450))
  const power=10**Math.floor(Math.log10(85*unit))
  const step=power*[5,2,1].find(k=>k*power<=85*unit)
  $('parkScale').innerHTML=fmt(step/1000)+' m<span style="width:'+step/unit+'px"></span>'
  svg.dataset.mode=drawing?'draw':'select'
  const picking=tab==='edit'&&!drawing,active=picking?current():null
  const grid=step/2
  let s='<defs><pattern id="parkGrid" patternUnits="userSpaceOnUse" width="'+grid+'" height="'+grid+'"><path d="M0 '+grid+'V0H'+grid+'" stroke="#d5dee3" stroke-width="'+unit+'" fill="none"/></pattern></defs>'
  s+='<rect x="'+(x-w*10)+'" y="'+(y-h*10)+'" width="'+w*20+'" height="'+h*20+'" fill="url(#parkGrid)"/>'
  if(terrain&&tab==='terrain')s+=hill(terrain)
  const pins=[]
  if(tab==='access'&&$('parkCircle').checked)for(const a of plan.areas)if(a.kind==='park'){
   const m=A.rule(a.type).reachM||$('parkLimit').valueAsNumber
   if(m>0&&m<=10000)s+=circ(center(bounds(a.points)),1000*m,'fill="#74c9c0" fill-opacity=".095" stroke="#2c877f" stroke-width="'+unit*1.6+'" stroke-dasharray="'+(5*unit)+' '+(4*unit)+'"')
  }
  for(const a of P.sorted(plan)){
   const stroke=a.proposed?'#156bc0':'#568b6e'
   s+='<path data-pick="'+a.id+'" d="'+pathD(a)+'" fill-rule="evenodd" fill="'+P.fills[a.kind]+'" fill-opacity="'+(tab==='terrain'?.35:.9)+'" stroke="'+stroke+'" stroke-width="'+unit*(a.proposed?2:1.2)+'"'+(a.proposed?' stroke-dasharray="'+unit*6+' '+unit*3+'"':'')+'/>'
   if(a.name&&a.kind==='park'){
    const [u,v]=center(bounds(a.points))
    pins.push('<text x="'+u+'" y="'+v+'" text-anchor="middle" fill="#244d40" font-size="'+unit*12+'" stroke="#fff" stroke-width="'+unit*3+'" paint-order="stroke">'+esc(a.name)+'</text>')
   }
  }
  s+='<g pointer-events="none">'+base[0]+'</g>'
  for(const p of plan.paths){
   const d=line(p.points),width=Math.max(p.widthMm,2*unit)
   s+='<g data-pick="'+p.id+'" fill="none" stroke-linecap="round" stroke-linejoin="round"><path d="'+d+'" stroke="#ad987b" stroke-width="'+(width+1.7*unit)+'"/><path d="'+d+'" stroke="'+P.pathColor(p)+'" stroke-width="'+width+'"/>'
   if(p.kind==='steps'||p.surface==='wood')s+='<path d="'+d+'" stroke="#927252" stroke-dasharray="'+unit+' '+3*unit+'" stroke-width="'+width+'"/>'
   s+='<path d="'+d+'" stroke="transparent" stroke-width="'+Math.max(width,10*unit)+'"/></g>'
  }
  s+='<g pointer-events="none">'+base[1]+added.map(o=>symbol(o,true)).join('')+pins.join('')+'</g>'
  for(const [i,p] of plan.entrances.entries())s+=circ(p,5*unit,'data-pick="@'+i+'" fill="#128067" stroke="#fff" stroke-width="'+2*unit+'"')
  if(tab==='access'&&report){
   const activeRoute=report.buildings[route]?.route
   if(activeRoute?.length)s+='<path d="'+line(activeRoute)+'" stroke="#0d56c7" fill="none" stroke-width="'+unit*4+'" stroke-linejoin="round"/>'
   for(const [i,row] of report.buildings.entries())s+=circ(row.point,unit*(i===route?7:4),
    'data-route="'+i+'" fill="'+(row.gained?'#086bcb':row.covered?'#12715a':row.distanceM==null?'#767f8a':'#c5501f')+'" stroke="white" stroke-width="'+unit*1.3+'"')
  }
  if(active){
   const ps=active.points,area=!!P.areas[active.kind]
   if(ps.length>1)s+='<path d="'+(area?pathD(active):line(ps))+'" stroke="#0765d9" fill="none" stroke-width="'+2.5*unit+'" pointer-events="none"/>'
   for(let i=0;i<ps.length;i++){
    const q=ps[(i+1)%ps.length]
    if((area||i<ps.length-1)&&dist(ps[i],q)>38*unit){
     const mid=P.mix(ps[i],q,.5)
     s+=circ(mid,4*unit,'data-insert="'+i+'" fill="#5a9be8" stroke="white" stroke-width="'+unit+'"')
    }
    s+=circ(ps[i],6*unit,'data-vertex="'+i+'" fill="'+(i===vertex?'#ea8f24':'white')+'" stroke="#1061bb" stroke-width="'+2*unit+'"')
   }
  }
  if(drawing?.points.length){
   const ps=drawing.points
   s+='<path d="'+line(ps)+'" stroke="#0b65d5" fill="'+(P.areas[drawing.kind]?'#246fc924':'none')+'" stroke-width="'+unit*2.5+'"/>'
   for(const p of ps)s+=circ(p,4*unit,'fill="#0b65d5"')
  }
  svg.innerHTML=s
 }
 function describe(item,i){
  const name=item.name||item.type||P.areas[item.kind]||P.paths[item.kind]||'출입구'
  return (i+1)+'. '+name+(item.proposed?' (계획)':'')
 }
 function parkStats(a){
  const {areaM2,rule:r,facilityM2,pct,warnings,manual}=A.check(a,working())
  let html='<div class="parkStats">'+measure(a.clipped?'잘린 면적':'도면 면적',fmt(areaM2)+' m²')
  if(a.kind!=='park')return html+'</div>'
  if(r.type==='소공원')html+=measure('규모·유치거리','제한 없음')
  if(r.minM2)html+=measure('규모 기준',fmt(r.minM2)+' m² 이상')
  if(r.reachM)html+=measure('유치거리',fmt(r.reachM)+' m 이하')
  if(r.maxPct||r.minPct)html+=measure('시설부지 기준',r.maxPct?r.maxPct+'% 이하':r.minPct+'% 이상')
  if(pct!=null)html+=measure(manual?'입력한 시설부지':'그린 시설부지',fmt(facilityM2)+' m² · '+fmt(pct)+'%')
  return html+'</div><p>'+esc(r.guide)+'</p>'+messages(warnings)+
   '<details><summary>시설부지 산정과 법령 기준</summary><p>입력한 값이 우선이에요. 빈칸이면 시설부지·운동장·놀이터로 그린 영역 중 공원 안에 들어오는 부분을 합산해요. 산책로 등 다른 시설의 부지는 별도로 반영하세요.</p>'+
   '<p>계획 검토용 일반 기준이에요. 예외와 조례, 최신 결정고시를 확인하세요. <a href="https://www.law.go.kr/lsLinkCommonInfo.do?lsJoLnkSeq=1026069817" target="_blank" rel="noopener noreferrer">공원녹지법 제15조</a> · <a href="https://www.law.go.kr/lsInfoP.do?lsiSeq=289033" target="_blank" rel="noopener noreferrer">시행규칙 제6·9·11조</a></p></details>'
 }
 function detail(keepInputs){
  const box=$('parkDetail'),a=current(),items=entries(plan)
  $('parkList').innerHTML=option('','대상 선택')+items.map((o,i)=>option(o.id,describe(o,i))).join('')
  $('parkList').value=selected||''
  // A text/number change runs on blur, before the next click. Keep the next
  // control alive and refresh just the calculations that depend on the edit.
  if(keepInputs&&a&&!drawing){
   if($('parkMetrics'))$('parkMetrics').innerHTML=parkStats(a)
   return
  }
  if(!a||drawing){
   box.innerHTML=drawing?'<h3>'+esc(P.areas[drawing.kind]||P.paths[drawing.kind]||'출입구')+' 그리기</h3><p>위치를 차례로 찍으세요. 선택을 누르면 그리기를 취소해요.</p>':
    '<h3>계획할 공간을 선택하세요</h3><p>그리기를 눌러 새 공원, 산책로, 출입구를 추가하세요. 기존 영역을 선택하면 법정 유형과 시설부지 비율을 검토할 수 있어요.</p><p>파란 점선은 계획 공원, 초록색 실선은 기존 공원이에요.</p>'
   return
  }
  const area=!!P.areas[a.kind],entry=a.kind==='entrance',park=a.kind==='park'
  let html='<div class="parkActions"><button id="parkFocus">확대</button>'
  if(!entry&&vertex>=0&&a.points.length>(area?3:2))html+='<button id="parkDropPoint">꼭짓점 삭제</button>'
  html+='<button id="parkDelete">삭제</button></div>'
  if(area){
   html+='<label>명칭<input type="text" id="parkName" maxlength="80" value="'+esc(a.name||'')+'"></label>'+
    '<label>영역 종류<select id="parkKind">'+options(P.areas)+'</select></label>'
   if(park)html+='<label>공원 유형<select id="parkType">'+option('','미분류')+A.types.map(x=>option(x,x)).join('')+
    (a.type&&!A.types.includes(a.type)?option(a.type,a.type):'')+'</select></label>'+
    '<label><input type="checkbox" id="parkProposed" '+(a.proposed?'checked':'')+'> 신규 계획안에만 포함</label>'+
    '<label>시설부지 (m²)<input id="parkFacility" type="number" min="0" max="400000000" step="any" placeholder="도면 기준" value="'+(a.facilityMm2==null?'':a.facilityMm2/1e6)+'"></label>'
   html+='<p>'+esc(source[a.source]||'내 도면')+(a.holes?.length?' · 내부 제외 영역 '+a.holes.length+'곳':'')+'</p><div id="parkMetrics">'+parkStats(a)+'</div>'
   if(['wood','park','grass'].includes(a.kind)){
    html+='<hr><h3>나무와 시설 놓기</h3><label>나무 간격 (m)<input id="parkSpacing" type="number" step=".5" min="2.5" max="50" value="'+spacing+'"></label>'+
     '<div class="parkActions"><button id="parkGrow">나무 심기</button><button id="parkFurnish">벤치·가로등 놓기</button></div>'+
     '<p>경계 안의 빈자리에 고르게 놓아요. 적용한 뒤에는 경계를 바꿔도 따라 움직이지 않아요.</p>'
   }
  }else if(entry)html+='<h3>공원 출입구</h3><p>점을 끌어 길과 공원 경계가 만나는 곳에 놓으세요.</p>'
  else{
   const length=a.points.reduce((n,p,i)=>n+(i?dist(p,a.points[i-1]):0),0)
   html+='<label>길 종류<select id="parkKind">'+options(P.paths)+'</select></label>'+
    '<label>바닥 재질<select id="parkSurface">'+option('','미지정')+options(P.surfaces)+
    (a.surface&&!Object.hasOwn(P.surfaces,a.surface)?option(a.surface,a.surface):'')+'</select></label>'+
    '<label>폭 (m)<input type="number" min=".2" max="30" step="any" id="parkWidth" value="'+a.widthMm/1000+'"></label>'+
    '<label><input type="checkbox" id="parkCrossing" '+(a.crossing?'checked':'')+'> 차도를 건너는 구간</label>'+
    measure('길이',fmt(length/1000)+' m')+(a.incline?measure('원본 경사',a.incline):'')+
    (a.bridge||a.tunnel?measure('입체 구간',a.bridge?'교량':'터널'):'')
  }
  box.innerHTML=html
  $('parkFocus').onclick=()=>{
   const b=bounds(a.points)
   focus=center(b)
   zoom=Math.min(250,Math.max(1,Math.min(view.w/Math.max(15000,b[2]-b[0]),view.h/Math.max(15000,b[3]-b[1]))*.7))
   paint()
  }
  $('parkDelete').onclick=()=>update(()=>{
   if(entry)plan.entrances.splice(Number(a.id.slice(1)),1)
   else{const k=area?'areas':'paths';plan[k]=plan[k].filter(o=>o.id!==a.id)}
   selected=null;vertex=-1
  })
  if(entry)return
  if($('parkDropPoint'))$('parkDropPoint').onclick=()=>update(()=>{
   current().points.splice(vertex,1);vertex=-1
  })
  function field(id,key,value,init,label,unit){
   const el=$(id)
   if(!el)return
   if(init!==undefined)el.value=init
   el.onchange=()=>{
    // What is no number brings the old one back. A site area may be left open.
    if(el.type==='number'&&(el.validity.badInput||key==='widthMm'&&!el.value))return render()
    const said=label?within(el,label,unit):''
    if(change(el,key,value)&&said)status(said)
   }
  }
  function change(el,key,value){
   return update(()=>{
    if(!el.checkValidity())throw Error('숫자를 입력하세요.')
    const row=current(),v=value(el)
    if(v==null||v===''||v===false)delete row[key]
    else row[key]=v
    if(area&&row.kind!=='park'){
     delete row.type;delete row.proposed;delete row.facilityMm2
    }
   },el.type==='text'||el.type==='number')
  }
  field('parkKind','kind',e=>e.value,a.kind)
  field('parkName','name',e=>e.value.trim())
  field('parkType','type',e=>e.value,a.type||'')
  field('parkProposed','proposed',e=>e.checked)
  field('parkFacility','facilityMm2',e=>e.value===''?null:Math.round(e.valueAsNumber*1e6),undefined,'시설부지',' m²')
  field('parkSurface','surface',e=>e.value,a.surface||'')
  field('parkWidth','widthMm',e=>Math.round(e.valueAsNumber*1000),undefined,'폭',' m')
  field('parkCrossing','crossing',e=>e.checked)
  // What the field of the trees said last still counts when they are planted.
  let spaced=''
  function grow(mode){
   const said=spaced
   spaced=''
   const placed=P.plant(working(),[current()],spacing,mode)
   if(!placed.length){status('놓을 공간이 부족해요. 간격과 영역을 확인하세요.',true);return}
   if(update(()=>{added=added.concat(placed)})&&said)status(said)
  }
  if($('parkGrow')){
   $('parkSpacing').onchange=e=>{
    const input=e.target
    if(!Number.isFinite(input.valueAsNumber))input.value=spacing
    spaced=within(input,'나무 간격',' m')
    spacing=input.valueAsNumber
    status(spaced)
   }
   $('parkGrow').onclick=()=>grow('trees')
   $('parkFurnish').onclick=()=>grow('rest')
  }
 }
 function terrainDetails(){
  const [l,t,r,b]=extent()
  $('terrainExtent').textContent='적용 범위 '+fmt((r-l)/1000)+' × '+fmt((b-t)/1000)+' m'
  let label='평지 · 지도만 열면 고도는 포함되지 않아요.'
  if(terrain){
   let min=Infinity,max=-Infinity
   for(const z of terrain.values){min=Math.min(min,z);max=Math.max(max,z)}
   label=terrain.percent!=null?'가정 경사 '+terrain.percent+'% · 방위 '+terrain.azimuth+'°':
    '입력 격자 '+terrain.cols+' × '+terrain.rows+' · 표고 '+fmt(terrain.originM+min/1000)+'~'+fmt(terrain.originM+max/1000)+' m'
   label+=' · 높이 차 '+fmt((max-min)/1000)+' m. 낮은 곳은 청록, 높은 곳은 황토색이에요.'
  }
  $('parkTerrainStatus').textContent=label
  $('terrainClear').disabled=!terrain
 }
 function showResult(){
  const panel=$('parkResult'),r=report
  if(!r){panel.replaceChildren();return}
  if(r.incomplete){panel.innerHTML=messages(r.warnings);return}
  const row=r.buildings[route]
  panel.innerHTML='<div class="parkStats">'+measure('분석 대상',r.total+'동')+measure('기존 → 계획 후',r.existing+'동 → '+r.covered+'동')+
   measure('새로 도달',r.gained+'동')+measure('거리 초과',r.missing-r.unlinked+'동')+measure('경로 미확인',r.unlinked+'동')+
   measure('출입구',r.entrances+'곳 · 추정 '+r.estimated+'곳')+'</div>'+
   '<p>초록은 기존 도달, 파랑은 새로 도달, 주황은 거리 초과, 회색은 경로 미확인이에요. 건물을 누르면 최단 경로를 볼 수 있어요.</p>'+
   (row?measure('선택 건물',row.distanceM==null?'경로 미확인':fmt(row.distanceM)+' m'):'')+
   '<button id="parkReport">분석 결과 저장 · JSON</button>'+messages(r.warnings)
  $('parkReport').onclick=()=>download(new Blob([JSON.stringify({format:'atlas-park-analysis/1',...r,
    parks:plan.areas.filter(a=>a.kind==='park').map(({id,type,name,proposed,clipped})=>({id,type,name,proposed,clipped})),
    ...(scene.openFreeMap===true?{openFreeMap:true,attribution:AtlasMapImport.attribution(true)}:
     scene.mapSource?{attribution:'© OpenStreetMap contributors · https://www.openstreetmap.org/copyright'}:{})})],{type:'application/json'}),'atlas-park-analysis.json')
 }
 function render(keepInputs=false){
  status()
  for(const el of tabs)el.setAttribute('aria-pressed',String(el.dataset.parkTab===tab))
  $('parkEdit').hidden=tab!=='edit'
  $('parkTerrain').hidden=tab!=='terrain'
  $('parkAccess').hidden=tab!=='access'
  $('parkPointer').setAttribute('aria-pressed',String(!drawing&&tab==='edit'))
  $('parkStart').hidden=!!drawing
  $('parkFinish').hidden=!drawing||drawing.kind==='entrance'
  $('parkFinish').disabled=!drawing||drawing.points.length<(P.areas[drawing.kind]?3:2)
  $('parkUndo').disabled=!drawing&&!past.length
  $('parkRedo').disabled=!!drawing||!future.length
  $('parksApply').disabled=!!drawing
  $('parkHint').textContent=drawing?drawing.kind==='entrance'?'공원 경계에 출입구를 찍으세요.':
   drawing.points.length+'점 · '+(P.areas[drawing.kind]?'세 점 이상 찍고 첫 점을 누르거나 완료하세요.':'두 점 이상 찍고 완료하세요.'):
   tab==='terrain'?'도면을 누르면 해당 지점의 높이를 확인해요.':tab==='access'?'공원별 사각 경계의 중심에서 잰 원과 실제 이동 경로를 비교하세요.':
   '빈 곳을 끌면 화면이 움직이고, 큰 점을 끌면 모양이 바뀌어요. 작은 점을 누르면 점이 늘어요.'
  if(tab==='edit')detail(keepInputs===true)
  if(tab==='terrain')terrainDetails()
  if(tab==='access')showResult()
  paint()
 }
 function finish(){
  if(!drawing)return
  const {points,kind}=drawing,area=!!P.areas[kind]
  if(points.length<(area?3:kind==='entrance'?1:2))return
  if(update(()=>{
   if(kind==='entrance'){
    selected='@'+plan.entrances.length
    plan.entrances.push(points[0])
   }else{
    selected=newId()
    if(area)plan.areas.push({id:selected,points,kind,source:'local',...(kind==='park'?{proposed:true}:{})})
    else plan.paths.push({id:selected,points,kind,widthMm:kind==='track'?3000:1800})
   }
  })){drawing=null;vertex=-1;render()}
 }
 function pick(id){
  selected=id
  vertex=-1
  drawing=null
  render()
 }
 function editTab(key){
  if(drawing?.points.length&&key!=='edit'){status('먼저 그리기를 완료하거나 선택으로 취소하세요.',true);return}
  tab=key
  drawing=null
  dialog.querySelector('.parkScroll').scrollTop=0
  render()
 }
 for(const el of tabs)el.onclick=()=>editTab(el.dataset.parkTab)
 $('parkBrush').innerHTML='<optgroup label="영역">'+options(P.areas)+'</optgroup><optgroup label="길">'+options(P.paths)+'</optgroup>'+option('entrance','출입구')
 function start(){
  tab='edit'
  drawing={kind:$('parkBrush').value,points:[]}
  render()
 }
 $('parkStart').onclick=start
 $('parkBrush').onchange=()=>{if(drawing)start()}
 $('parkFinish').onclick=finish
 $('parkPointer').onclick=()=>{drawing=null;editTab('edit')}
 $('parkFit').onclick=fit
 $('parkList').onchange=e=>pick(e.target.value)
 $('parkUndo').onclick=()=>undo(past,future)
 $('parkRedo').onclick=()=>undo(future,past)
 $('parkZoomIn').onclick=()=>scale(1.5)
 $('parkZoomOut').onclick=()=>scale(1/1.5)
 svg.onwheel=e=>{e.preventDefault();if(!gesture)scale(Math.exp(-e.deltaY*.0015),world(e))}
 function movePoint(p,i){
  const a=current()
  if(a.kind==='entrance')plan.entrances[Number(a.id.slice(1))]=p
  else a.points[i]=p
 }
 svg.onpointerdown=e=>{
  if(gesture||e.button!==0)return
  svg.setPointerCapture(e.pointerId)
  const data=e.target.closest('[data-vertex],[data-insert],[data-pick],[data-route]')?.dataset||{}
  gesture={id:e.pointerId,x:e.clientX,y:e.clientY,origin:focus,data,moving:false}
 }
 svg.onpointermove=e=>{
  if(gesture?.id!==e.pointerId)return
  const g=gesture,dx=e.clientX-g.x,dy=e.clientY-g.y
  if(!g.moving&&Math.hypot(dx,dy)<4)return
  g.moving=true
  if(g.data.vertex!=null){
   const after=world(e),before=plan
   plan=structuredClone(plan)
   movePoint(after,Number(g.data.vertex))
   paint()
   plan=before
  }else{
   focus=[g.origin[0]-dx*unit,g.origin[1]-dy*unit]
   paint()
  }
 }
 svg.onpointercancel=svg.onlostpointercapture=e=>{
  if(gesture?.id===e.pointerId){gesture=null;paint()}
 }
 svg.onpointerup=e=>{
  if(gesture?.id!==e.pointerId)return
  const {data,moving}=gesture,p=world(e)
  gesture=null
  if(data.vertex!=null){
   vertex=Number(data.vertex)
   if(moving)update(()=>movePoint(p,vertex))
   else render()
  }else if(moving)return
  else if(drawing){
   const ps=drawing.points
   if(ps.length>=3&&P.areas[drawing.kind]&&dist(ps[0],p)<unit*9){finish();return}
   if(!ps.length||dist(ps.at(-1),p)>100)ps.push(p)
   if(drawing.kind==='entrance')finish()
   else render()
  }else if(tab==='access'){
   if(data.route!=null){route=Number(data.route);showResult();paint()}
  }else if(tab==='terrain'){
   const z=T.height(terrain,p)/1000
   status((terrain?.percent==null&&terrain?'표고 '+fmt(z+terrain.originM):'중심 대비 높이 '+fmt(z))+' m')
  }else if(data.insert!=null)update(()=>{
   const ps=current().points,i=Number(data.insert)
   const mid=P.mix(ps[i],ps[(i+1)%ps.length],.5).map(Math.round)
   vertex=i+1
   ps.splice(i+1,0,mid)
  })
  else pick(data.pick)
 }
 dialog.onkeydown=e=>{
  if(e.isComposing||e.target.matches('input,select'))return
  if(e.key==='Enter'&&drawing&&e.target===svg){e.preventDefault();finish()}
  if((e.ctrlKey||e.metaKey)&&(e.code==='KeyZ'||e.code==='KeyY')){
   e.preventDefault()
   if(e.shiftKey||e.code==='KeyY')undo(future,past)
   else undo(past,future)
  }
 }
 dialog.oncancel=e=>{if(drawing){e.preventDefault();drawing=null;render()}}
 $('parkCircle').onchange=paint
 $('parkLimit').value=500
 $('parkEasy').checked=false
 $('parkLimit').oninput=$('parkEasy').onchange=()=>{resetAnalysis();paint()}
 $('parkRun').onclick=()=>{
  report=A.analyze(working(),{limitM:$('parkLimit').valueAsNumber,stepFree:$('parkEasy').checked})
  route=-1
  render()
 }
 $('terrainGrade').value=terrain?.percent??8
 $('terrainBearing').value=terrain?.azimuth??0
 for(const [id,label,unit] of [['parkLimit','분석 거리',' m'],['terrainGrade','경사율','%'],['terrainBearing','오르막 방위','°']]){
  let last=$(id).value
  $(id).onchange=e=>{
   const el=e.target,lost=!Number.isFinite(el.valueAsNumber)
   if(lost)el.value=last
   const said=within(el,label,unit)
   last=el.value
   if(!said&&!lost){status();return}
   el.oninput?.()
   status(said)
  }
 }
 $('terrainSet').onclick=()=>update(()=>{
  terrain=T.slope(extent(),$('terrainGrade').valueAsNumber,$('terrainBearing').valueAsNumber)
 })
 $('terrainClear').onclick=()=>update(()=>{terrain=undefined})
 $('terrainLoad').onclick=()=>$('terrainFile').click()
 $('terrainFile').onchange=async e=>{
  const f=e.target.files[0];e.target.value=''
  if(!f)return
  const token=++loading
  try{
   if(f.size>T.maxBytes)throw Error('5 MB 이하의 높이 격자 파일을 선택하세요.')
   const text=await f.text()
   if(loading===token&&dialog.open)update(()=>{terrain=T.parse(text,extent())})
  }catch(error){status(error.message,true)}
 }
 $('parksApply').onclick=()=>{
  if(drawing||gesture)return
  try{
   apply(entries(plan).length?AtlasParkImport.read(plan):null,terrain&&T.read(terrain),added)
   dialog.close()
  }catch(e){status(e.message,true)}
 }
 const observer=new ResizeObserver(paint)
 dialog.onclose=()=>{loading++;observer.disconnect()}
 dialog.showModal()
 fit();render()
 observer.observe(svg)
}
return {open}
})()
