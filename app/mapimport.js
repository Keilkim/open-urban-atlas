// Local files never leave the tab. Hosted search and area queries use the map API.
window.AtlasMapImport=(()=>{
'use strict'
const $=id=>document.getElementById(id)
const Data=window.AtlasMapData
const title='해방촌 · 신흥시장'
const osmURL='https://www.openstreetmap.org/copyright'
const tileURL='https://openfreemap.org/',schemaURL='https://www.openmaptiles.org/'
function attribution(tiles){
 return tiles===true?'OpenFreeMap © OpenMapTiles Data from OpenStreetMap contributors · ODbL 1.0 · '+[tileURL,schemaURL,osmURL].join(' · '):
  '© OpenStreetMap contributors · ODbL 1.0 · '+osmURL
}
function creditMarkup(tiles,svg=false){
 const link=(url,label)=>'<a href="'+url+'" target="_blank" rel="noopener noreferrer">'+label+'</a>'
 if(tiles===true)return link(tileURL,'OpenFreeMap')+' '+link(schemaURL,'© OpenMapTiles')+' Data from '+link(osmURL,'OpenStreetMap contributors')
 return svg?'© OpenStreetMap contributors · openstreetmap.org/copyright':link(osmURL,'© OpenStreetMap contributors')
}
function credit(id,osm,tiles){
 const node=$(id),showTiles=!!osm&&tiles===true
 if((node.dataset.tiles==='true')!==showTiles){
  node.innerHTML=creditMarkup(showTiles)
  node.dataset.tiles=String(showTiles)
 }
 node.hidden=!osm
}
function bounds(input){
 const text=input.trim()
 const match=text.match(/^([+-]?\d+(?:\.\d+)?)[,\s]+([+-]?\d+(?:\.\d+)?)$/)||
  text.match(/^https:\/\/(?:www\.)?openstreetmap\.org\/[^#]*#map=[\d.]+\/(-?[\d.]+)\/(-?[\d.]+)(?:&.*)?$/i)
 if(!match)throw Error('위도, 경도 또는 OpenStreetMap의 #map 주소를 입력하세요.')
 const lat=Number(match[1]),lon=Number(match[2])
 if(!(Math.abs(lat)<85&&Math.abs(lon)<179.97))throw Error('위도와 경도 순서를 확인하세요.')
 const dy=225/111000,dx=225/(111320*Math.cos(lat*Math.PI/180))
 return [lon-dx,lat-dy,lon+dx,lat+dy].map(v=>Number(v.toFixed(7)))
}
async function lookup(bbox,signal){
 const [w,s,e,n]=bbox
 const query='[out:json][timeout:20][bbox:'+[s,w,n,e].join(',')+'];'+
  '(way[highway];way[building];way[amenity];way[barrier];way[leisure];node[highway];node[amenity];'+
  'way[natural~"^(wood|water|grassland)$"];way[landuse~"^(forest|grass|meadow|village_green|recreation_ground|reservoir|basin)$"];'+
  'way[waterway=riverbank];way[boundary~"^(protected_area|national_park)$"];node[entrance];'+
  'rel[type=multipolygon][leisure];rel[type=multipolygon][natural~"^(wood|water|grassland)$"];'+
  'rel[type=multipolygon][landuse~"^(forest|grass|meadow|village_green|recreation_ground|reservoir|basin)$"];'+
  'rel[type=multipolygon][waterway=riverbank];rel[boundary~"^(protected_area|national_park)$"];'+
  'node[emergency];node[shop];node[public_transport];node[natural];node[power];node[barrier];node[leisure];node[man_made];node[railway];);out geom;'
 let input
 try{
  const res=await fetch('https://overpass-api.de/api/interpreter?data='+encodeURIComponent(query),
   {credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal})
  if(!res.ok||Number(res.headers.get('content-length'))>Data.maxBytes)throw Error()
  const reader=res.body.getReader(),chunks=[]
  let size=0
  for(;;){
   const {value,done}=await reader.read()
   if(done)break
   size+=value.byteLength
   if(size>Data.maxBytes){reader.cancel();throw Error()}
   chunks.push(value)
  }
  input=JSON.parse(await new Blob(chunks).text())
 }catch{
  throw Error('Overpass에서 지도를 받지 못했습니다. 잠시 후 다시 시도하거나 지도 파일을 여세요.')
 }
 return Data.parse(input,bbox)
}
function table(id,rows){
 const target=$(id)
 target.replaceChildren()
 if(!rows.length)target.textContent='이 구역에서 찾은 항목이 없습니다.'
 for(const {label,count,basis} of rows){
  const row=document.createElement('div'),value=document.createElement('span')
  row.className='mapRow'
  value.textContent=(basis==='shape'?'형태 추정 · ':'')+count+'건'
  row.append(label,value)
  target.append(row)
 }
}
// Keep only the inverse survey transform alongside the current workspace.
// Both layout modes use millimetres from the crop centre. The block layout
// also rotates by -angle. Never infer a location from a saved scene.
function streetFrame(data,crop,layout){
 if(typeof data.lonLat!=='function'||!layout.stats?.roads)return
 return {lonLat:data.lonLat,x:crop.x+crop.w/2,y:crop.y+crop.h/2,angle:layout.angle}
}
function street({plane,project,scale,current,begin,tip}){
 const button=$('mapStreetView'),canvas=$('canvas')
 const guide=document.createElementNS(canvas.namespaceURI,'g')
 guide.id='streetViewGuide'
 guide.setAttribute('pointer-events','none')
 guide.innerHTML='<path d="M0 -6V-31 M-7 -24L0 -31L7 -24" fill="none" stroke="white" stroke-width="8"/>'+
  '<path d="M0 -6V-31 M-7 -24L0 -31L7 -24" fill="none" stroke="#145ea9" stroke-width="4"/>'+
  '<circle r="6" fill="#145ea9" stroke="white" stroke-width="3"/>'
 let frame,active=false,drag
 function cancel(){
  if(!active)return
  active=false;drag=null
  guide.remove()
  canvas.classList.remove('streetPicking')
  button.setAttribute('aria-pressed','false')
  tip('')
 }
 function switchTo(next){
  cancel()
  const previous=frame
  frame=next
  button.hidden=!frame
  return previous
 }
 button.onclick=()=>{
  if(active){cancel();return}
  if(!frame||!begin())return
  active=true
  button.setAttribute('aria-pressed','true')
  canvas.classList.add('streetPicking')
  tip('길을 누르거나 보려는 방향으로 끌면 위치와 방향을 Google에 보내 새 창에서 엽니다. Esc로 취소하세요.')
 }
 function nearest(point){
  const scene=current(),slack=Math.min(3000,5/scale())
  let best
  function check(road,width){
   const q=AtlasMapFittings.nearest(road,point)
   if(q.distance<=width/2+slack&&(!best||q.distance<best.distance))best=q
  }
  for(const s of scene.mapShapes||[])if(s.kind==='road')check(s,s.widthMm)
  for(const o of scene.objects)if(o.code==='road.straight'){
   const [x,y]=o.position,{lengthMm,repeat,roadWidthMm}=o.options
   const half=(lengthMm||7200*(repeat||1))/2
   const [a,b]=AtlasBearing.rot([half,0],AtlasBearing.angle(o))
   check({points:[[x-a,y-b],[x+a,y+b]]},roadWidthMm||7200)
  }
  return best
 }
 function aim(e){
  const p=plane(e),q=drag?.road||nearest(p)
  if(!q){guide.remove();return}
  const {x,y}=q
  let {u,v}=q
  // A tap follows the local tangent. Dragging chooses the direction
  // independently of road bearing, camera orbit, zoom and terrain.
  if(drag&&Math.hypot(e.clientX-drag.x,e.clientY-drag.y)>=5){
   const dx=p[0]-x,dy=p[1]-y,d=Math.hypot(dx,dy)
   if(d>1){u=dx/d;v=dy/d}
  }
  const view=current().view,[a,b]=project([x,y,0],view)
  const [c,d]=project([x+1000*u,y+1000*v,0],view)
  const angle=Math.atan2(c-a,b-d)*180/Math.PI
  guide.setAttribute('transform','translate('+a+' '+b+') scale('+1/scale()+') rotate('+angle+')')
  if(!guide.isConnected)$('world').append(guide)
  return {x,y,u,v}
 }
 function open({x,y,u,v}){
  const [dx,dy]=AtlasBearing.rot([x,y],frame.angle)
  const [lon,lat]=frame.lonLat(frame.x+dx/1000,frame.y+dy/1000)
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180){
   tip('이 지점의 지도 좌표를 확인할 수 없습니다.');return
  }
  const heading=(Math.round(Math.atan2(u,-v)*180/Math.PI+frame.angle)+360)%360
  const url='https://www.google.com/maps/@?api=1&map_action=pano&viewpoint='+
   lat.toFixed(6)+'%2C'+lon.toFixed(6)+'&heading='+heading
  const width=Math.round(screen.availWidth*.43)
  const popup=innerWidth>=960?',popup,width='+width+',height='+screen.availHeight+',left='+(screen.availWidth-width)+',top=0':''
  cancel()
  window.open(url,'_blank','noopener,noreferrer'+popup)
  tip('Google 스트리트 뷰 · 주변 영상 유무는 Google에서 확인하세요. 창이 열리지 않으면 팝업 설정을 확인하세요.')
 }
 function point(e){
  if(!active)return
  e.stopImmediatePropagation()
  e.preventDefault()
  if(e.type==='pointerdown'){
   if(!e.isPrimary||e.button!==0||drag)return
   const road=nearest(plane(e))
   if(!road){tip('차도 위를 누르고 원하는 방향으로 끌어 주세요.');return}
   canvas.setPointerCapture(e.pointerId)
   drag={road,id:e.pointerId,x:e.clientX,y:e.clientY}
  }
  if(drag&&drag.id!==e.pointerId)return
  if(e.type==='pointerup'){
   if(!drag)return
   if(e.isTrusted&&canvas.contains(document.elementFromPoint(e.clientX,e.clientY)))open(aim(e))
   else cancel()
  }else aim(e)
 }
 // Yield secondary-button gestures to the camera before it captures them.
 $('workspace').addEventListener('pointerdown',e=>{if(e.button!==0)cancel()},true)
 for(const event of ['pointerdown','pointermove','pointerup'])canvas.addEventListener(event,point,true)
 canvas.addEventListener('pointerleave',()=>{if(!drag)guide.remove()})
 canvas.addEventListener('lostpointercapture',e=>{if(drag?.id===e.pointerId)cancel()})
 window.addEventListener('blur',()=>{if(drag)cancel()})
 return {switchTo,cancel}
}
function attach(download,apply,current){
 const dialog=$('mapDialog'),preview=$('mapPreview')
 const body=dialog.querySelector('.mapBody'),sampleButton=$('mapSample')
 let data,crop,layout,review,survey=false,pending=null,original=true
 let retrySample=false
 const hasContent=()=>!!(layout?.objects?.length||layout?.shapes?.length||layout?.parkPlan)
 const map=window.AtlasMapCanvas.attach($('mapCanvas'),(rect,commit)=>{
  $('mapSize').textContent=Math.round(rect.w)+' × '+Math.round(rect.h)+' m'
  if(!commit){$('mapApply').disabled=true;return}
  crop=rect
  refresh()
 })
 function error(message=''){
  $('mapError').hidden=!message
  $('mapError').textContent=message
 }
 function overlay(){
  map.overlay(survey?[]:layout?.skippedBuildings||[],survey?review.locations:[])
 }
 function showReview(){
  table('mapGaps',review.gaps)
  table('mapMatches',review.matches)
  $('mapAvailable').hidden=!review.matches.length
  $('mapSurvey').textContent='에셋 조사'+(review.gaps.length?' · '+review.gaps.length:'')
  $('mapStreetTitle').textContent='Google 스트리트 뷰 · '+review.locations.length+'곳'
  $('mapNotice').textContent=review.locations.length?
   '누르면 Google에 위치와 방향을 보내 새 탭에서 엽니다. 주변 영상 유무는 미확인입니다.':'선택한 구역에 조사할 길이 없습니다.'
  const links=$('mapLinks')
  links.replaceChildren()
  review.locations.forEach(({url,label,heading},i)=>{
   const a=document.createElement('a'),number=document.createElement('b')
   a.href=url;a.target='_blank';a.rel='noopener noreferrer'
   number.textContent=i+1
   a.append(number,label+' · '+heading+'°')
   a.onfocus=a.onmouseenter=()=>map.highlight(i)
   a.onblur=a.onmouseleave=()=>map.highlight(-1)
   links.append(a)
  })
 }
 function drawPreview(){window.AtlasMapCanvas.preview(preview,layout?.objects||[],layout?.shapes,current(),layout?.parkPlan)}
 new ResizeObserver(drawPreview).observe(preview)
 function options(){return {width:$('mapWidth').valueAsNumber,align:!original&&$('mapAlign').checked}}
 function includeParks(region){
  let plan
  try{plan=AtlasParkImport.convert(region,crop)}
  catch(err){
   // A bad ring need not prevent importing the ordinary roads and buildings.
   $('mapParksLabel').hidden=false
   $('mapParksCount').textContent='공원·산책로 함께 가져오기'
   if($('mapParks').checked)throw err
   return '공원과 산책로 제외'
  }
  let summary=[plan.areas.length&&'공원·녹지 등 '+plan.areas.length+'곳',
   plan.paths.length&&'산책로 등 '+plan.paths.length+'구간',plan.entrances.length&&'입구 '+plan.entrances.length+'곳']
   .filter(Boolean).join(' · ')
  $('mapParksLabel').hidden=!summary
  $('mapParksCount').textContent=summary+' 함께 가져오기'
  if(!summary||!$('mapParks').checked)return ''
  layout.parkPlan=plan
  if(plan.areas.some(a=>a.kind==='wood')){
   $('mapPlantLabel').hidden=false
   if($('mapPlant').checked){
    const trees=AtlasParks.forest({objects:layout.objects,mapShapes:layout.shapes,parkPlan:plan})
    layout.objects.push(...trees)
    summary+=' · 추정 식재 '+trees.length+'그루'
   }
  }
  return summary
 }
 function refresh(){
  error()
  let region
  try{region=AtlasMapRegion.clip(data,crop)}
  catch(err){
   layout=null;review={matches:[],gaps:[],locations:[]}
   showReview();overlay();drawPreview()
   $('mapApply').disabled=true
   $('mapCount').textContent='범위를 다시 지정하세요.'
   $('mapOmitted').textContent=''
   error(err.message);return
  }
  review=window.AtlasMapReview.scan(region,crop,window.ATLAS,{free:original})
  showReview()
  layout=null
  $('mapWidthLabel').textContent=options().width.toFixed(1)+' m'
  $('mapOriginal').setAttribute('aria-pressed',original)
  $('mapBlocks').setAttribute('aria-pressed',!original)
  $('mapAlignLabel').hidden=original
  $('mapMethodNote').textContent=original?
   '지도에 표시된 경계와 길을 가져옵니다. 공원의 법정 유형과 경계는 최신 결정고시에서 확인하세요.':
   '기존 차도와 건물로 조립합니다. 녹지와 산책로를 가져오려면 지도 각도 유지를 선택하세요.'
  $('mapFixturesLabel').hidden=$('mapParksLabel').hidden=$('mapPlantLabel').hidden=true
  $('mapOverlayOpen').hidden=$('mapOverlayNote').hidden=!original
  let summary=''
  try{
   layout=(original?window.AtlasMapShapes:window.AtlasMapLayout).convert(region,crop,options())
   if(original){
    AtlasMapPresets.identify(layout.shapes,[])
    const objects=AtlasMapAssets.place(region,crop,layout.shapes)
    $('mapFixturesLabel').hidden=!objects.length
    $('mapFixtureCount').textContent='지도에 표시된 시설물 '+objects.length+'개 함께 배치'
    layout.objects=$('mapFixtures').checked?objects:[]
    summary=includeParks(region)
   }
  }catch(err){layout=null;error(err.message)}
  const stats=layout?.stats
  $('mapCount').textContent=stats?(!stats.roads&&!stats.buildings&&summary?summary:
   '차도 '+stats.roads+'구간 · 건물 '+stats.buildings+'동'):'범위를 줄여 주세요.'
  $('mapOmitted').textContent=!hasContent()?'가져올 항목이 있는 곳을 선택하세요.':
   [stats.roads||stats.buildings?summary:'',stats.skipped?'주황색 건물 '+stats.skipped+'동 제외':'',
    '정보가 없는 폭과 층수, 용도는 추정합니다.'].filter(Boolean).join(' · ')
  $('mapAngle').textContent=layout&&options().align?(-layout.angle).toFixed(1)+'°':''
  $('mapApply').disabled=!hasContent()||!!pending||map.isDrawing?.()
  drawPreview()
  overlay()
 }
 function mode(show){
  survey=show
  $('mapPlan').setAttribute('aria-pressed',!show)
  $('mapSurvey').setAttribute('aria-pressed',show)
  $('mapResults').hidden=!show
  $('mapSettings').hidden=show
  dialog.querySelector('.mapScroll').scrollTop=0
  if(data){overlay();drawPreview()}
 }
 function area(show){
  $('mapOther').setAttribute('aria-expanded',show)
  $('mapArea').hidden=!show
 }
 function load(source,name,sample=false,selection){
  data=source
  if(!source.buildings.length&&!source.roads.some(r=>AtlasMapLayout.roadTypes.has(r.tags.highway))&&
     (source.areas?.length||source.roads.some(r=>AtlasParkImport.pathKinds.has(r.tags.highway))))original=true
  $('mapOverlayNote').textContent='OSM · WGS84 GeoJSON · 공원명, 공원구분, 경도, 위도가 있는 CSV'
  body.hidden=false
  credit('mapSourceCredit',data.osm,data.openFreeMap)
  $('mapName').textContent=name
  sampleButton.hidden=sample
  area(false)
  const {w,h}=source
  const size=Math.min(160,w,h)
  const rect=sample?{x:160,y:100,w:145,h:130}:Math.max(w,h)<=220?
   {x:0,y:0,w,h}:{x:(w-size)/2,y:(h-size)/2,w:size,h:size}
  map.load(source,selection||rect)
  mode(false)
 }
 async function sample(){
  stop()
  // The local and portable editors already include the extract. A
  // verified web response can also be reused after opening another file.
  if(window.ATLAS_HAEBANGCHON){load(Data.sample(),title,true);return}
  const request=pending=new AbortController()
  const timeout=setTimeout(()=>request.abort(),15000)
  error()
  body.hidden=!data
  body.inert=true
  $('mapApply').disabled=true
  sampleButton.hidden=false
  sampleButton.disabled=true
  sampleButton.textContent='해방촌 예제 불러오는 중…'
  try{
   const {url,integrity}=window.AtlasMapSample
   if(!integrity)throw Error()
   const response=await fetch(url,{integrity,signal:request.signal,credentials:'omit',mode:'same-origin',
    redirect:'error',cache:retrySample?'reload':'default'})
   if(!response.ok)throw Error()
   const extract=await response.json()
   if(pending!==request||!dialog.open)return
   window.ATLAS_HAEBANGCHON=extract
   load(Data.sample(),title,true)
  }catch{
   if(pending!==request||!dialog.open)return
   retrySample=true
   delete window.ATLAS_HAEBANGCHON
   error('해방촌 예제를 받지 못했습니다. 예제를 다시 누르거나 지도 파일을 여세요.')
  }finally{
   clearTimeout(timeout)
   if(pending===request)stop()
  }
 }
 function open(source,name){
  // The close event may still be queued when the dialog is reopened.
  if(!dialog.open||source)stop()
  if(!dialog.open)dialog.showModal()
  if(source)load(source,name)
  else if(!data&&!pending)sample()
 }
 function stop(){
  pending?.abort()
  pending=null
  body.inert=false
  sampleButton.disabled=false
  sampleButton.textContent='해방촌 예제'
  $('mapFetch').textContent='주변 450 m 불러오기'
  $('mapApply').disabled=!hasContent()||map.isDrawing?.()
 }
 dialog.addEventListener('close',()=>{if(!dialog.open)stop()})
 sampleButton.onclick=sample
 $('mapOther').onclick=()=>{stop();area($('mapArea').hidden)}
 $('mapBrowse').onclick=()=>$('mapFile').click()
 $('mapOverlayOpen').onclick=()=>$('mapOverlayFile').click()
 $('mapOverlayFile').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file||!data)return
  stop()
  const request=pending=new AbortController()
  $('mapApply').disabled=true
  try{
   if(file.size>Data.maxBytes)throw Error('15 MB 이하의 지도 또는 공원 자료를 선택하세요.')
   const bytes=await file.arrayBuffer()
   if(pending!==request)return
   const csv=/\.csv$/i.test(file.name)
   let text=new TextDecoder().decode(bytes)
   if(csv&&text.includes('\uFFFD'))text=new TextDecoder('euc-kr').decode(bytes)
   const extra=csv?text:text.trimStart().startsWith('<')?Data.parseXML(text):Data.parse(JSON.parse(text))
   const next=AtlasParkImport.overlay(data,extra)
   AtlasParkImport.convert(next.data,crop)
   data=next.data
   credit('mapSourceCredit',data.osm,data.openFreeMap)
   $('mapOverlayNote').textContent=next.note+' · 참고용 자료입니다. 결정고시에서 확인하세요.'
   $('mapParks').checked=true
   map.load(data,crop)
  }catch(err){error(err instanceof SyntaxError?'OSM XML, GeoJSON, Overpass JSON 또는 CSV를 확인하세요.':err.message)}
  finally{if(pending===request)stop()}
 }
 $('mapFile').onchange=async e=>{
  const file=e.target.files[0]
  e.target.value=''
  if(!file)return
  stop()
  const request=pending=new AbortController()
  $('mapApply').disabled=true
  try{
   if(file.size>Data.maxBytes)throw Error('15 MB 이하의 지도 파일을 선택하세요.')
   const text=await file.text()
   if(pending!==request)return
   const source=text.trimStart().startsWith('<')?Data.parseXML(text):Data.parse(JSON.parse(text))
   load(source,file.name)
  }catch(err){if(pending===request)error(err instanceof SyntaxError?'OSM XML, GeoJSON 또는 Overpass JSON을 확인하세요.':err.message)}
  finally{if(pending===request)stop()}
 }
 if(/^https?:$/.test(location.protocol)){
  $('mapFind').hidden=false
  $('mapOther').hidden=true
  const browse=AtlasMapBrowse.attach(dialog,(source,name,selection)=>{
   original=true
   $('mapParks').checked=$('mapFixtures').checked=true
   load(source,name,false,selection)
  })
  $('mapFind').onclick=()=>{stop();error();browse()}
 }
 $('mapOnline').hidden=location.protocol!=='file:'||!!document.querySelector('meta[http-equiv="Content-Security-Policy"]')
 $('mapCenter').onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing)$('mapFetch').click()}
 $('mapFetch').onclick=async()=>{
  if(pending){stop();return}
  const request=pending=new AbortController()
  const timeout=setTimeout(()=>request.abort(),45000)
  $('mapFetch').textContent='조회 중지'
  $('mapApply').disabled=true
  error()
  try{
   const bbox=bounds($('mapCenter').value)
   const source=await lookup(bbox,request.signal)
   if(pending===request)load(source,'OpenStreetMap · 450 m')
  }catch(err){if(pending===request)error(err.message)}
  finally{clearTimeout(timeout);if(pending===request)stop()}
 }
 $('mapPlan').onclick=()=>mode(false)
 $('mapSurvey').onclick=()=>mode(true)
 $('mapOriginal').onclick=()=>{original=true;refresh()}
 $('mapBlocks').onclick=()=>{original=false;refresh()}
 $('mapWidth').oninput=$('mapAlign').onchange=$('mapFixtures').onchange=$('mapParks').onchange=$('mapPlant').onchange=refresh
 $('mapReport').onclick=()=>{
  const {x,y,w,h}=crop
  const [west,north]=data.lonLat(x,y),[east,south]=data.lonLat(x+w,y+h)
  const report={format:'atlas-map-review/1',bbox:[west,south,east,north],
   ...(crop.ring?{region:{shape:crop.shape,points:crop.ring.map(p=>data.lonLat(...p))}}:{}),
   source:data.osm?attribution(data.openFreeMap):'GeoJSON',
   ...(data.openFreeMap===true?{openFreeMap:true}:{}),
   method:original?'footprints':'blocks',options:options(),stats:layout?.stats,rotationDegrees:layout&&-layout.angle,
   coverage:'unverified',...review}
  download(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),'atlas-map-review.json')
 }
 $('mapApply').onclick=()=>{
  if(!hasContent()||pending||map.isDrawing?.())return
  try{
   const bounds=[-crop.w,-crop.h,crop.w,crop.h].map(n=>Math.round(n*500))
   apply({objects:layout.objects||[],shapes:layout.shapes,parkPlan:layout.parkPlan,bounds,osm:data.osm,
    streetFrame:streetFrame(data,crop,layout),
    ...(data.openFreeMap===true?{openFreeMap:true}:{}),
    title:$('mapSample').hidden?title:'지도 작업본'})
   dialog.close()
  }catch(err){error(err.message)}
 }
 return {open}
}
return {attach,credit,creditMarkup,attribution,street}
})()
