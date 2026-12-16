// Vercel Node function for deliberate place searches and one bounded OSM crop.
// Photon demo: occasional manual searches only. Set MAP_PHOTON_URL or a
// separately hosted MAP_NOMINATIM_URL for sustained use. The shared OSMF
// Nominatim service is not an upstream of this distributed application.
// https://operations.osmfoundation.org/policies/nominatim/
// https://github.com/komoot/photon
// https://wiki.openstreetmap.org/wiki/Overpass_API#Instances_with_global_data_coverage
import {createHash} from 'node:crypto'
import {lookup} from './_places.mjs'

const userAgent='OpenUrbanAtlas/1.0 (+https://open-urban-atlas.vercel.app)'
const maxBytes=4_000_000
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
 'X-Content-Type-Options':'nosniff','Vary':'Origin'}
const response=(data,status=200,extra)=>new Response(data,{status,headers:{...headers,...extra}})
class Failure extends Error{
 constructor(status,message,extra){super(message);this.status=status;this.extra=extra}
}
function fail(status,message,extra){throw new Failure(status,message,extra)}
const smaller=()=>fail(413,'지도 데이터가 너무 많습니다. 더 작은 범위를 선택하세요.')
const invalid=()=>fail(502,'지도 서비스의 응답을 읽을 수 없습니다. 잠시 후 다시 시도하세요.')
const retry=seconds=>fail(429,'지도 요청이 많습니다. 잠시 후 다시 시도하세요.',{'Retry-After':String(seconds)})
const timeout=()=>fail(504,'지도 조회 시간이 초과됐습니다. 범위를 줄이거나 잠시 후 다시 시도하세요.')
const record=x=>x&&typeof x==='object'&&!Array.isArray(x)
async function bytes(message,limit,tooLarge,signal,budget){
 if(!message.body)throw Error()
 const reader=message.body.getReader()
 const abort=()=>{reader.cancel().catch(()=>{})}
 signal.addEventListener('abort',abort,{once:true})
 try{
  const declared=Number(message.headers.get('content-length'))
  if(declared>limit||budget&&(budget.declared-=declared)<0){abort();tooLarge()}
  let bytes=0
  const chunks=[]
  for(;;){
   signal.throwIfAborted()
   const {done,value}=await reader.read()
   signal.throwIfAborted()
   if(done)break
   bytes+=value.byteLength
   if(bytes>limit||budget&&(budget.remaining-=value.byteLength)<0){abort();tooLarge()}
   chunks.push(value)
  }
  return Buffer.concat(chunks)
 }finally{
  signal.removeEventListener('abort',abort)
  reader.releaseLock()
 }
}
async function json(...args){return JSON.parse((await bytes(...args)).toString('utf8'))}
function validate(body){
 if(!record(body)||Object.keys(body).length!==2)fail(400,'지도 검색 또는 구역 조회 요청을 확인하세요.')
 if(body.action==='search'||body.action==='address'){
  if(typeof body.query!=='string'||/[\x00-\x1f\x7f-\x9f]/.test(body.query))fail(400,'장소나 주소를 입력하세요.')
  const q=body.query.normalize('NFC').trim().replace(/\s+/g,' ')
  if(!q||q.length>100||!/[\p{L}\p{N}]/u.test(q))fail(400,'장소나 주소를 100자 이내로 입력하세요.')
  return q
 }
 const box=body.bbox
 if(!['area','tiles'].includes(body.action)||!Array.isArray(box)||box.length!==4||!box.every(Number.isFinite))
  fail(400,'구역의 경도와 위도를 확인하세요.')
 const [w,s,e,n]=box.map(v=>Number(v.toFixed(7)))
 if(w< -180||e>180||s< -85||n>85||w>=e||s>=n)fail(400,'구역의 경도와 위도를 확인하세요.')
 const rad=(s+n)*Math.PI/360
 const sx=111412.84*Math.cos(rad)-93.5*Math.cos(3*rad),sy=111132.92-559.82*Math.cos(2*rad)
 if((e-w)*sx>1500.02||(n-s)*sy>1500.02)fail(413,'가로와 세로를 각각 1.5 km 이내로 줄여 주세요.')
 return [w,s,e,n]
}
function provider(action){
 if(action==='tiles')return {type:'tiles',url:new URL('https://tiles.openfreemap.org/planet')}
 const nominatim=process.env.MAP_NOMINATIM_URL?.trim()
 const type=action==='area'?'overpass':nominatim?'nominatim':'photon'
 const address=action==='area'?process.env.MAP_OVERPASS_URL?.trim()||'https://maps.vk.com/osm/tools/overpass/api/interpreter':
  nominatim||process.env.MAP_PHOTON_URL?.trim()||'https://photon.komoot.io/api/'
 let url
 try{url=new URL(address)}catch{}
 if(!url||url.protocol!=='https:'||url.username||url.password||url.hash||
    url.hostname.replace(/\.$/,'')==='nominatim.openstreetmap.org')
  fail(503,'지도 서비스 연결 설정을 확인하세요.')
 return {type,url}
}
const label=s=>typeof s==='string'?s.replace(/[\x00-\x1f\x7f-\x9f]/g,' ').trim().slice(0,180):''
const coordinates=(lat,lon)=>Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180
function results(data,type){
 const photon=type==='photon',rows=photon?data?.features:data
 if(!Array.isArray(rows)||rows.length>50)invalid()
 const results=[],seen=new Set()
 for(const row of rows){
  let name,lat,lon
  if(photon){
   const p=row?.properties,g=row?.geometry
   if(!record(p)||g?.type!=='Point'||!Array.isArray(g.coordinates))invalid()
   ;[lon,lat]=g.coordinates
   const street=[label(p.street),label(p.housenumber)].filter(Boolean).join(' ')
   const kind=p.osm_value==='park'?'공원':p.osm_value==='station'?'역':''
   const place=label(p.name)
   name=[...new Set([place&&kind&&!place.endsWith(kind)?place+' ('+kind+')':place,
    label(p.state),label(p.city),label(p.county),label(p.district),label(p.locality),street].filter(Boolean))].join(' · ')
  }else{
   if(!record(row)||![row.lat,row.lon].every(v=>typeof v==='number'||typeof v==='string'&&v.trim()))invalid()
   lat=Number(row.lat);lon=Number(row.lon);name=label(row.display_name)
  }
  if(!name||!coordinates(lat,lon))invalid()
  const key=lat+','+lon
  if(!seen.has(key))results.push({name:name.slice(0,240),lat,lon})
  seen.add(key)
  if(results.length>=6)break
 }
 return {results}
}

// Keep tags consumed by mapdata.js, parkimport.js and the asset review.
// Select complete ways and relation geometries. Cropping individual vertices
// here would lose paths crossing the box and the holes of multipolygons.
const classes=('highway building building:part amenity shop tourism office leisure craft place public_transport '+
 'barrier natural man_made railway power emergency entrance historic traffic_sign crossing information '+
 'landuse water waterway aeroway boundary route sport parking advertising industrial healthcare '+
 'traffic_calming handrail kerb footway service park:entrance').split(' ')
const allowed=new Set([...classes,...('type name name:ko proposed building:levels height roof:shape roof:levels sidewalk incline surface lanes '+
 'indoor location level direction width est_width oneway lit crossing:markings traffic_signals cycleway bridge tunnel layer '+
 'bus shelter bench tactile_paving wheelchair step_count material area').split(' ')])
const land=['[leisure]','[natural~"^(wood|water|grassland)$"]','[water]',
 '[landuse~"^(forest|grass|meadow|village_green|recreation_ground|reservoir|basin)$"]',
 '[waterway=riverbank]','[boundary~"^(protected_area|national_park)$"]']
function query([w,s,e,n]){
 const tags=classes.filter(k=>k!=='boundary').map(k=>'node["'+k+'"];way["'+k+'"];').join('')
 return '[out:json][timeout:20][bbox:'+[s,w,n,e].map(v=>v.toFixed(7)).join(',')+'];('+
  tags+'way'+land.at(-1)+';'+
  land.map(filter=>'rel[type~"^(multipolygon|boundary)$"]'+filter+';').join('')+');out geom;'
}
function area(data,bbox){
 if(data?.remark){
  if(/timed?\s*out/i.test(data.remark))timeout()
  if(/memory|size/i.test(data.remark))smaller()
  invalid()
 }
 if(!Array.isArray(data?.elements))invalid()
 if(data.elements.length>10000)smaller()
 let points=0
 function point(p){
  if(!coordinates(p?.lat,p?.lon))invalid()
  return {lon:p.lon,lat:p.lat}
 }
 function line(list){
  if(!Array.isArray(list)||list.length<2)invalid()
  if(list.length>4000||(points+=list.length)>100000)smaller()
  return list.map(point)
 }
 const elements=data.elements.map(row=>{
  if(!Number.isSafeInteger(row?.id)||row.id<=0||!record(row.tags))invalid()
  const tags={}
  for(const [k,v] of Object.entries(row.tags))if(allowed.has(k)){
   if(typeof v!=='string')invalid()
   tags[k]=v.slice(0,80)
  }
  const entry={type:row.type,id:row.id,tags}
  if(row.type==='node'){
   if(++points>100000)smaller()
   Object.assign(entry,point(row))
  }else if(row.type==='way')entry.geometry=line(row.geometry)
  else if(row.type==='relation'){
   if(!Array.isArray(row.members)||!['boundary','multipolygon'].includes(tags.type))invalid()
   entry.members=[]
   for(const m of row.members){
    if(m?.type==='node'||!['outer','inner','',undefined].includes(m?.role))continue
    if(m?.type!=='way'||!Number.isSafeInteger(m.ref)||m.ref<=0)invalid()
    entry.members.push({type:'way',ref:m.ref,role:m.role||'',geometry:line(m.geometry)})
   }
   if(!entry.members.length)invalid()
  }else invalid()
  return entry
 })
 return {elements,bbox}
}
async function fetchData(url,options){
 const res=await fetch(url,options)
 if(!res.ok){
  res.body?.cancel().catch(()=>{})
  if(res.status===429){
   const hint=res.headers.get('retry-after')||''
   const wait=/^\d{1,6}$/.test(hint)?Number(hint):(Date.parse(hint)-Date.now())/1000
   retry(Number.isFinite(wait)?Math.max(30,Math.ceil(wait)):30)
  }
  if(res.status===504||res.status===408)timeout()
  if(res.status===413)smaller()
  fail(502,'지도 서비스에 연결할 수 없습니다. 잠시 후 다시 시도하세요.')
 }
 return res
}
function serialize(data){
 const text=JSON.stringify(data)
 if(Buffer.byteLength(text)>maxBytes)smaller()
 return text
}
async function upstream({type,url},input,signal){
 const options={headers:{'User-Agent':userAgent,'Accept':'application/json','Accept-Language':'ko'},
  signal,redirect:'error',credentials:'omit',referrerPolicy:'no-referrer'}
 if(type==='tiles'){
  const {loadTiles}=await import('./_tiles.mjs')
  return serialize(await loadTiles(url,input,options,{fetchData,bytes,smaller,invalid}))
 }
 const map=type==='overpass'
 if(map){
  options.method='POST'
  options.body=new URLSearchParams({data:query(input)})
 }else{
  const params=type==='photon'?{q:input,limit:'6',countrycode:'KR'}:
   {q:input,limit:'6',format:'jsonv2',countrycodes:'kr','accept-language':'ko'}
  for(const [k,v] of Object.entries(params))url.searchParams.set(k,v)
 }
 const res=await fetchData(url,options)
 // Overpass includes redundant node references, bounding boxes and whitespace.
 // Bound its decoded body independently from the compact browser response.
 const data=await json(res,map?12_000_000:128_000,map?smaller:invalid,signal)
 return serialize(map?area(data,input):results(data,type))
}

// This public data cache and request budget are per warm function instance.
// Hash normalized inputs so search text is not retained as a key or logged.
const cache=new Map(),active=new Map(),usage=new Map()
let stored=0
function reserve(action){
 const now=Date.now()
 const state=usage.get(action)||{start:now,calls:0,next:0}
 if(now<state.next)retry(Math.ceil((state.next-now)/1000))
 if(now-state.start>=60000){state.start=now;state.calls=0}
 if(state.calls>=(action==='search'?10:12))retry(Math.ceil((state.start+60000-now)/1000))
 state.next=now+1000
 state.calls++
 usage.set(action,state)
}
function remember(key,value,ttl){
 const size=Buffer.byteLength(value)
 while(stored+size>12_000_000||cache.size>=256){
  const id=cache.keys().next().value
  stored-=cache.get(id).size
  cache.delete(id)
 }
 cache.set(key,{size,value,until:Date.now()+ttl})
 stored+=size
}
async function load(action,input,signal){
 const client=provider(action)
 const key=createHash('sha256').update(JSON.stringify([client.type,client.url.href,input])).digest('hex')
 const hit=cache.get(key)
 if(hit){
  if(hit.until>Date.now())return hit.value
  stored-=hit.size
  cache.delete(key)
 }
 reserve(action)
 if(active.has(action))retry(2)
 active.set(action,true)
 try{
  const value=await upstream(client,input,signal)
  signal.throwIfAborted()
  remember(key,value,action==='search'?3600000:300000)
  return value
 }catch(e){
  if(e.status===429)usage.get(action).next=Date.now()+Number(e.extra['Retry-After'])*1000
  throw e
 }finally{active.delete(action)}
}
export default {
 async fetch(request){
  const h=request.headers
  const deadline=AbortSignal.timeout(27000)
  let signal=AbortSignal.any([request.signal,deadline])
  try{
   if(request.method!=='POST')fail(405,'POST 요청만 지원합니다.',{Allow:'POST'})
   if(h.get('origin')!==new URL(request.url).origin||h.get('x-atlas-request')!=='map'||
    h.has('sec-fetch-site')&&h.get('sec-fetch-site')!=='same-origin')fail(403,'편집기에서 다시 시도하세요.')
   if(!/^application\/json(?:\s*;|$)/i.test(h.get('content-type')||''))fail(415,'JSON 형식으로 요청하세요.')
   let body
   try{body=await json(request,2048,()=>fail(413,'검색 요청이 너무 큽니다.'),signal)}
   catch(e){if(e instanceof Failure)throw e;fail(400,'지도 요청을 읽을 수 없습니다.')}
   const input=validate(body)
   // Use the Korean index before sending a name off site. Users can also ask
   // for street addresses and other matches via a separate search button.
   if(body.action==='search'){
    const local=lookup(input)
    if(local.results.length)return response(serialize(local))
   }
   const action=body.action==='address'?'search':body.action
   if(action==='search')signal=AbortSignal.any([signal,AbortSignal.timeout(8000)])
   signal.throwIfAborted()
   return response(await load(action,input,signal))
  }catch(e){
   const err=signal.aborted?new Failure(504,'지도 요청이 취소되었거나 시간이 초과됐습니다.'):
    e instanceof Failure?e:new Failure(502,'지도 서비스에서 데이터를 받지 못했습니다. 잠시 후 다시 시도하세요.')
   return response(JSON.stringify({error:err.message}),err.status,err.extra)
  }
 }
}
