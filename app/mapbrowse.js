// Only the viewport's raster tiles go directly to OSM. Place searches and
// selected map features use the same-origin map API.
// https://operations.osmfoundation.org/policies/tiles/
globalThis.AtlasMapBrowse=(()=>{
'use strict'
const $=id=>document.getElementById(id)
const rad=Math.PI/180
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b))
const point=([lon,lat])=>[(lon+180)/360,(1-Math.asinh(Math.tan(lat*rad))/Math.PI)/2]
const geo=([x,y])=>[360*x-180,Math.atan(Math.sinh((1-2*y)*Math.PI))/rad]
const valid=([lon,lat])=>Number.isFinite(lon)&&Number.isFinite(lat)&&Math.abs(lon)<180&&Math.abs(lat)<=85
const dimensions=([w,s,e,n])=>{
 const a=(s+n)/2*rad
 return [(e-w)*(111412.84*Math.cos(a)-93.5*Math.cos(3*a)),(n-s)*(111132.92-559.82*Math.cos(2*a))]
}
const rect=([x,y],[u,v])=>[[x,y],[u,y],[u,v],[x,v]]
const circle=([x,y],r)=>Array.from({length:64},(_,i)=>[x+r*Math.cos(i*Math.PI/32),y+r*Math.sin(i*Math.PI/32)])
const shapeName={rect:'사각형',circle:'원',polygon:'다각형'}
const help={move:'지도를 끌어 옮기세요. 가운데 재설정으로 선택 범위를 옮길 수 있어요.',
 rect:'모서리에서 반대편까지 끌거나 두 지점을 누르세요.',
 circle:'중심에서 가장자리까지 끌거나 중심과 반지름 끝을 누르세요.',
 polygon:'경계를 따라 점을 찍고 첫 점을 다시 누르거나 다각형 완성을 누르세요. 최대 64점입니다.'}
const span=ps=>{
 const xs=ps.map(p=>p[0]),ys=ps.map(p=>p[1])
 return [Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)]
}
function region(ps){
 const ring=ps.map(geo),bbox=span(ring),[w,h]=dimensions(bbox)
 if(!ring.every(valid))throw Error('위도와 경도 범위 안에서 다시 선택하세요.')
 if(w>1500||h>1500)throw Error('한 변이 1.5 km 이내가 되도록 영역을 줄이세요.')
 const [u,v,r,b]=span(ps)
 const local=ps.map(([x,y])=>[(x-u)*w/(r-u),(y-v)*h/(b-v)])
 if(!AtlasMapRegion.valid(local))throw Error('경계가 교차하지 않도록 1 ㎡ 이상 선택하세요.')
 return {ring,bbox,w,h}
}
function crop(source,{ring},shape){
 const projected=ring.map(p=>source.project(p))
 const [x,y,u,v]=span(projected)
 const out={x,y,w:u-x,h:v-y}
 if(shape!=='rect')Object.assign(out,{shape,ring:projected})
 return out
}
async function query(body,signal){
 let res
 try{
  res=await fetch('/api/map',{method:'POST',mode:'same-origin',credentials:'omit',redirect:'error',
   referrerPolicy:'same-origin',signal,headers:{'Content-Type':'application/json','X-Atlas-Request':'map'},body:JSON.stringify(body)})
 }catch{
  throw Error('지도 서비스에 연결할 수 없습니다. 연결을 확인하고 다시 시도하세요.')
 }
 if(!res.headers.get('content-type')?.includes('application/json'))
  throw Error('지도 조회 서버를 사용할 수 없습니다. 돌아가서 지도 파일을 열 수도 있어요.')
 let data
 try{data=await res.json()}
 catch{
  if(signal.aborted)throw signal.reason
  throw Object.assign(Error('지도 서비스의 응답을 읽을 수 없습니다. 잠시 후 다시 시도하세요.'),{status:502})
 }
 if(!res.ok){
  const error=Error(typeof data?.error==='string'?data.error.slice(0,220):'지도를 조회할 수 없습니다.')
  error.status=res.status
  const wait=Number(res.headers.get('retry-after'))
  if(Number.isFinite(wait)&&wait>0)error.retryAfter=Math.min(Math.ceil(wait),120)
  throw error
 }
 return data
}
// Busy providers answer 429 or time out. Retry an area request a few times,
// waiting as long as the server asks, before suggesting the quick map.
const retries=3,backoff=[5,15,30]
const retryable=e=>[429,502,503,504].includes(e?.status)
function attach(dialog,load){
 const root=$('mapFinder'),canvas=$('finderCanvas'),tiles=$('finderTiles'),field=$('finderQuery')
 const modes=Array.from(root.querySelectorAll('[data-region]')),hits=$('finderResults')
 const ctx=canvas.getContext('2d'),size=()=>256*2**level
 let center=point([126.9849,37.5452]),mark=center,level=17,name='해방촌 · 신흥시장'
 let mode='rect',shape='rect',ring=[],draft=[],drag,hover,busy,active=false
 let width,height,timer
 const px=([x,y])=>[(x-center[0])*size()+width/2,(y-center[1])*size()+height/2]
 const coord=([x,y])=>[(x-width/2)/size()+center[0],(y-height/2)/size()+center[1]]
 function cursor(e){
  const box=canvas.getBoundingClientRect()
  return [clamp(e.clientX-box.left,0,width),clamp(e.clientY-box.top,0,height)]
 }
 const mpp=()=>40075016.7*Math.cos(geo(center)[1]*rad)/size()
 function note(message='',bad=false){
  $('finderNotice').textContent=message
  $('finderNotice').dataset.error=String(bad)
 }
 function refreshTiles(){
  if(!active)return
  const n=2**level,[left,top]=px([0,0])
  const used=new Set()
  for(let y=Math.max(0,Math.floor(-top/256));y<Math.min(n,Math.ceil((height-top)/256));y++)
   for(let x=Math.max(0,Math.floor(-left/256));x<Math.min(n,Math.ceil((width-left)/256));x++){
    const key=level+'/'+x+'/'+y
    used.add(key)
    let img=tiles.querySelector('[data-id="'+key+'"]')
    if(!img){
     img=new Image(256,256)
     img.referrerPolicy='origin'
     img.alt=''
     img.dataset.id=key
     img.onerror=()=>{if(img.isConnected){img.dataset.failed='true';$('finderTileError').hidden=false}}
     img.src='https://tile.openstreetmap.org/'+key+'.png'
     tiles.append(img)
    }
    img.style.transform='translate('+Math.round(left+x*256)+'px,'+Math.round(top+y*256)+'px)'
   }
  for(const el of [...tiles.children])if(!used.has(el.dataset.id))el.remove()
  $('finderTileError').hidden=!tiles.querySelector('[data-failed]')
 }
 function draw(){
  if(!active)return
  ctx.clearRect(0,0,width,height)
  const [mx,my]=px(mark)
  ctx.beginPath();ctx.arc(mx,my,6,0,2*Math.PI)
  ctx.fillStyle='#e34e35';ctx.fill();ctx.strokeStyle='white';ctx.lineWidth=2.5;ctx.stroke()
  const pending=draft.length>0
  const ps=pending&&hover&&mode!=='polygon'?make(draft[0],hover):pending?[...draft,...hover?[hover]:[]]:ring
  if(ps.length){
   const closed=!pending||mode!=='polygon'&&ps.length>1
   ctx.beginPath()
   for(const p of ps)ctx.lineTo(...px(p))
   if(closed){
    ctx.closePath()
    ctx.fillStyle='rgba(26,118,228,.12)';ctx.fill()
    ctx.rect(0,0,width,height)
    ctx.fillStyle='rgba(25,46,66,.2)';ctx.fill('evenodd')
    ctx.beginPath();for(const p of ps)ctx.lineTo(...px(p))
    ctx.closePath()
   }
   ctx.strokeStyle='#fff';ctx.lineWidth=4;ctx.stroke()
   ctx.strokeStyle='#0068d2';ctx.lineWidth=2.5;ctx.stroke()
   if(ps.length<64||shape==='polygon')for(const p of pending?draft:ps){
    ctx.beginPath();ctx.arc(...px(p),4,0,2*Math.PI);ctx.fillStyle='#fff';ctx.fill();ctx.stroke()
   }
  }
  let allowed=false,description=mode==='polygon'?draft.length+'점 선택':'선택 대기'
  if(!pending&&ring.length)try{
   const {w,h}=region(ring)
   description=shapeName[shape]+' · '+(shape==='circle'?'반경 '+Math.round(w/2):Math.round(w)+' × '+Math.round(h))+' m'
   allowed=true
  }catch(e){description=e.message}
  $('finderSize').textContent=description
  $('finderGuide').textContent=help[mode]
  $('finderFetch').disabled=busy?busy.action!=='area':!allowed
  $('finderTilesFetch').disabled=busy?busy.action!=='tiles':!allowed
  $('finderUndo').hidden=!pending
  $('finderFinish').hidden=mode!=='polygon'||!pending
  $('finderFinish').disabled=draft.length<3
  $('finderSearch').disabled=!!busy&&!['search','address'].includes(busy.action)
  $('finderAddress').disabled=!!busy
  $('finderName').textContent=name
  const [lon,lat]=geo(center)
  $('finderPosition').textContent='지도 중심 '+lat.toFixed(5)+', '+lon.toFixed(5)
  const scale=[1,2,5,10,20,50,100,200,500,1000,2000,5000,10000,20000,50000].filter(k=>k/mpp()<=86).at(-1)||1
  $('finderScale').textContent=scale>=1000?scale/1000+' km':scale+' m'
  $('finderScale').style.width=(scale/mpp()+14)+'px'
  canvas.dataset.mode=mode
  for(const b of modes)b.setAttribute('aria-pressed',String(mode===b.dataset.region))
 }
 function refresh(){
  if(!active)return
  width=canvas.clientWidth;height=canvas.clientHeight
  const r=Math.min(3,window.devicePixelRatio||1)
  canvas.width=width*r;canvas.height=height*r
  ctx.scale(r,r)
  refreshTiles();draw()
 }
 function reset(){
  const a=Math.min(130,mpp()*Math.min(width,height)*.29)/mpp()/size()
  const [x,y]=center
  draft=[];hover=null;drag=null
  shape=mode==='circle'?'circle':'rect'
  ring=shape==='circle'?circle(center,a):rect([x-a,y-a*.75],[x+a,y+a*.75])
  note();draw()
 }
 function move([x,y]){
  center=[clamp(x,.0001,.9999),clamp(y,.0017,.9983)]
  refreshTiles();draw()
 }
 function zoom(delta,at=[width/2,height/2]){
  if(busy)return
  const before=coord(at)
  level=clamp(level+delta,9,19)
  const after=coord(at)
  move(center.map((v,i)=>v+before[i]-after[i]))
 }
 function make(a,b){
  return mode==='circle'?circle(a,Math.hypot(b[0]-a[0],b[1]-a[1])):rect(a,b)
 }
 function confirm(ps){
  try{
   region(ps)
   ring=ps;shape=mode;draft=[];hover=null;note()
  }catch(e){note(e.message,true)}
  draw()
 }
 function tap(at){
  note()
  const p=coord(at)
  if(mode==='polygon'){
   if(draft.length>=3&&AtlasParks.dist(at,px(draft[0]))<13){confirm(draft);return}
   if(draft.length>=64){note('64점까지 찍을 수 있습니다.',true);return}
   if(!draft.length||AtlasParks.dist(at,px(draft.at(-1)))>3)draft.push(p)
   hover=null
  }else if(mode!=='move'){
   if(!draft.length)draft=[p]
   else confirm(make(draft[0],p))
  }
  draw()
 }
 canvas.onpointerdown=e=>{
  if(busy||drag||e.button!==0)return
  canvas.setPointerCapture(e.pointerId)
  const at=cursor(e)
  drag={id:e.pointerId,at,start:coord(at),origin:center,pan:mode==='move'||mode==='polygon'||e.shiftKey,previous:draft}
 }
 canvas.onpointermove=e=>{
  if(!active||busy)return
  const at=cursor(e)
  if(!drag){
   if(draft.length&&e.pointerType!=='touch'){hover=coord(at);draw()}
   return
  }
  if(drag.id!==e.pointerId)return
  if(!drag.moved&&AtlasParks.dist(at,drag.at)<4)return
  drag.moved=true
  if(drag.pan)move(center.map((_,i)=>drag.origin[i]+(drag.at[i]-at[i])/size()))
  else{draft=[drag.start];hover=coord(at);draw()}
 }
 canvas.onpointerup=e=>{
  if(drag?.id!==e.pointerId)return
  const g=drag,at=cursor(e);drag=null
  if(!g.moved)tap(at)
  else if(!g.pan)confirm(make(g.start,coord(at)))
 }
 canvas.onlostpointercapture=canvas.onpointercancel=e=>{
  if(drag?.id!==e.pointerId)return
  draft=drag.previous;drag=null;hover=null;draw()
 }
 canvas.onwheel=e=>{e.preventDefault();if(!drag&&e.deltaY)zoom(e.deltaY>0?-1:1,cursor(e))}
 canvas.onkeydown=e=>{
  if(busy)return
  const delta={ArrowUp:[0,-1],ArrowDown:[0,1],ArrowLeft:[-1,0],ArrowRight:[1,0]}[e.key]
  if(delta){e.preventDefault();move(center.map((v,i)=>v+delta[i]*70/size()))}
  if(e.key==='Enter'&&mode==='polygon'&&draft.length>=3){e.preventDefault();confirm(draft)}
  if(e.key==='Escape'&&draft.length){e.preventDefault();draft=[];hover=null;draw()}
 }
 for(const b of modes)b.onclick=()=>{
  if(busy)return
  mode=b.dataset.region;draft=[];drag=hover=null
  if(mode==='polygon'){ring=[];shape='polygon';note();draw()}
  else if(mode==='move'){note();draw()}
  else reset()
 }
 $('finderUndo').onclick=()=>{draft.pop();hover=null;note();draw()}
 $('finderFinish').onclick=()=>confirm(draft)
 $('finderReset').onclick=()=>{if(!busy){if(mode==='polygon')mode='rect';reset()}}
 $('finderPlus').onclick=()=>zoom(1)
 $('finderMinus').onclick=()=>zoom(-1)
 function cancel(){
  clearTimeout(timer)
  busy?.controller.abort()
  busy=null
  $('finderSearch').textContent='검색'
  $('finderFetch').textContent='선택 영역 불러오기'
  $('finderTilesFetch').textContent='간편 지도로 불러오기'
  root.removeAttribute('aria-busy')
 }
 async function request(body,done){
  if(busy){cancel();note('조회가 취소되었습니다.');draw();return}
  const {action}=body
  const controller=new AbortController()
  busy={action,controller}
  root.setAttribute('aria-busy','true')
  const searching=action==='search'||action==='address'
  $(searching?'finderSearch':action==='area'?'finderFetch':'finderTilesFetch').textContent='중지'
  note(searching?'장소를 찾고 있습니다.':'선택한 구역의 지도 요소를 받고 있습니다.')
  draw()
  $('finderTilesFetch').classList.remove('suggested')
  try{
   let payload
   for(let attempt=0;;attempt++){
    clearTimeout(timer)
    timer=setTimeout(()=>controller.abort(),searching?12000:34000)
    try{payload=await query(body,controller.signal);break}
    catch(e){
     if(searching||attempt>=retries||!retryable(e)||controller.signal.aborted||busy?.controller!==controller)throw e
     await countdown(e.retryAfter||backoff[attempt],attempt+1,controller)
    }
   }
   if(busy?.controller!==controller)return
   note()
   done(payload)
  }catch(e){
   if(busy?.controller===controller){
    const message=controller.signal.aborted?'조회 시간이 초과됐습니다.':e.message
    const hint=action==='area'?' 같은 영역을 간편 지도로 열 수도 있습니다.':
     searching?' 지도에서 이동하거나 위도와 경도를 입력할 수도 있습니다.':''
    note(message+hint,true)
    if(action==='area')$('finderTilesFetch').classList.add('suggested')
   }
  }finally{if(busy?.controller===controller){cancel();draw()}}
 }
 // Show the remaining seconds. The stop button aborts the controller.
 function countdown(seconds,attempt,controller){
  clearTimeout(timer)
  return new Promise((resolve,reject)=>{
   let left=Math.max(1,Math.ceil(seconds))
   const stop=()=>{clearTimeout(timer);reject(controller.signal.reason)}
   controller.signal.addEventListener('abort',stop,{once:true})
   const tick=()=>{
    if(!left){controller.signal.removeEventListener('abort',stop);resolve();return}
    note('지도 서버가 바쁩니다. 재시도 중… ('+attempt+'/'+retries+') · '+left+'초 후 다시 요청합니다.')
    left--
    timer=setTimeout(tick,1000)
   }
   tick()
  })
 }
 function locate(result){
  mark=center=point([result.lon,result.lat])
  name=result.name;level=17
  mode='rect'
  hits.replaceChildren()
  $('finderLocal').hidden=true
  refresh();reset()
 }
 function search(action){
  if(busy){cancel();note('검색이 취소되었습니다.');draw();return}
  const text=field.value.trim()
  if(action==='search'){hits.replaceChildren();$('finderLocal').hidden=true}
  if(!text){note('장소나 주소를 입력하세요.',true);field.focus();return}
  const coords=text.match(/^(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)$/)||
   text.match(/^https:\/\/(?:www\.)?openstreetmap\.org\/[^#]*#map=[\d.]+\/(-?[\d.]+)\/(-?[\d.]+)(?:&.*)?$/i)
  if(coords){
   const lat=Number(coords[1]),lon=Number(coords[2])
   if(!valid([lon,lat])){note('위도와 경도를 확인하세요.',true);return}
   locate({lat,lon,name:'지정 좌표'});return
  }
  if(text.length>100||text.includes('://')){note('장소명은 100자 이내로, 링크는 OpenStreetMap 지도 주소로 입력하세요.',true);return}
  request({action,query:text},data=>{
   const rows=data.results?.filter(r=>typeof r?.name==='string'&&valid([r.lon,r.lat])).slice(0,10)
   if(!rows?.length){note('검색 결과가 없습니다. 동 이름이나 도로명을 함께 입력하세요.');return}
   hits.replaceChildren()
   $('finderLocal').hidden=!data.snapshot
   $('finderDate').textContent=data.snapshot?'국내 OSM 장소 · '+data.snapshot+' 기준':''
   for(const row of rows){
    const b=document.createElement('button')
    b.textContent=row.name
    b.onclick=()=>{if(!busy)locate(row)}
    hits.append(b)
   }
   note('검색 결과에서 이동할 곳을 선택하세요.')
   hits.scrollTop=0
   hits.parentElement.scrollTop=0
  })
 }
 $('finderSearch').onclick=()=>search('search')
 $('finderAddress').onclick=()=>search('address')
 field.onkeydown=e=>{if(e.key==='Enter'&&!e.isComposing){e.preventDefault();$('finderSearch').click()}}
 function importArea(action){
  if(busy){cancel();draw();note('조회를 중지했습니다.');return}
  const area=region(ring)
  const selected=shape
  request({action,bbox:area.bbox},data=>{
   const quick=action==='tiles'
   if(quick&&(data.provider!=='OpenFreeMap'||data.type!=='FeatureCollection'))
    throw Error('간편 지도 응답을 확인할 수 없습니다.')
   const source=AtlasMapData.parse(data,area.bbox)
   if(quick)source.openFreeMap=true
   if(Number.isSafeInteger(data.omitted?.large))source.omittedLarge=data.omitted.large
   const selection=crop(source,area,selected)
   close()
   load(source,(quick?'OSM 간편 지도 · ':'OSM · ')+name,selection)
  })
 }
 $('finderFetch').onclick=()=>importArea('area')
 $('finderTilesFetch').onclick=()=>importArea('tiles')
 function close(){
  cancel()
  active=false
  drag=null;hover=null
  dialog.classList.remove('finding')
  root.hidden=true
  tiles.replaceChildren()
 }
 $('finderBack').onclick=()=>{close();$('mapFind').focus()}
 dialog.addEventListener('close',close)
 new ResizeObserver(refresh).observe(canvas)
 return ()=>{
  if(active)return
  active=true
  root.hidden=false
  dialog.classList.add('finding')
  dialog.scrollTop=0
  note()
  refresh()
  if(!ring.length&&!draft.length)reset()
  field.focus({preventScroll:true})
 }
}
return {attach}
})()
