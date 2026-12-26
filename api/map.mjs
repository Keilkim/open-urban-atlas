// Vercel Node function for deliberate place searches and one bounded OSM crop.
// Photon demo: occasional manual searches only. Set MAP_PHOTON_URL or a
// separately hosted MAP_NOMINATIM_URL for sustained use. The shared OSMF
// Nominatim service is not an upstream of this distributed application.
// https://operations.osmfoundation.org/policies/nominatim/
// https://github.com/komoot/photon
// https://wiki.openstreetmap.org/wiki/Overpass_API#Instances_with_global_data_coverage
// The main Overpass server is for the OSM community and refuses apps. The ones of
// VK Maps (Russia) and of Private.coffee (Austria, https://overpass.private.coffee/)
// allow them. Either is busy at times, seldom both, so the second one helps out.
import {createHash} from 'node:crypto'
import {lookup} from './_places.mjs'
import '../app/mapquery.js'

const Query=globalThis.AtlasMapQuery

const overpass=['https://maps.vk.com/osm/tools/overpass/api/interpreter','https://overpass.private.coffee/api/interpreter']
const helpAfter=8000,askAgain=2000
const userAgent='OpenUrbanAtlas/1.0 (+https://open-urban-atlas.vercel.app)'
const maxBytes=4_000_000
const headers={'Content-Type':'application/json; charset=utf-8','Cache-Control':'private, no-store',
 'X-Content-Type-Options':'nosniff','Vary':'Origin'}
const response=(data,status=200,extra)=>new Response(data,{status,headers:{...headers,...extra}})
class Failure extends Error{
 constructor(status,message,extra){super(message);this.status=status;this.extra=extra}
}
function fail(status,message,extra){throw new Failure(status,message,extra)}
const smaller=()=>fail(413,'지도 데이터가 너무 많아요. 더 작은 범위를 선택하세요.')
const invalid=()=>fail(502,'지도 서비스의 응답을 읽을 수 없어요. 잠시 후 다시 시도하세요.')
const retry=seconds=>fail(429,'지도 요청이 많아요. 잠시 후 다시 시도하세요.',{'Retry-After':String(seconds)})
const timeout=()=>fail(504,'지도 조회 시간이 초과됐어요. 범위를 줄이거나 잠시 후 다시 시도하세요.')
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
 if(['search','address','suggest'].includes(body.action)){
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
 const address=action==='area'?process.env.MAP_OVERPASS_URL?.trim()||overpass[0]:
  nominatim||process.env.MAP_PHOTON_URL?.trim()||'https://photon.komoot.io/api/'
 let url
 try{url=new URL(address)}catch{}
 if(!url||url.protocol!=='https:'||url.username||url.password||url.hash||
    url.hostname.replace(/\.$/,'')==='nominatim.openstreetmap.org')
  fail(503,'지도 서비스 연결 설정을 확인하세요.')
 // An own server is the only one that is asked.
 return {type,url,spare:url.href===overpass[0]?overpass.slice(1).map(u=>new URL(u)):[]}
}
const label=s=>typeof s==='string'?s.replace(/[\x00-\x1f\x7f-\x9f]/g,' ').trim().slice(0,180):''
const coordinates=(lat,lon)=>Number.isFinite(lat)&&Number.isFinite(lon)&&Math.abs(lat)<=90&&Math.abs(lon)<=180
function results(data,type){
 const photon=type==='photon',rows=photon?data?.features:data
 if(!Array.isArray(rows)||rows.length>50)invalid()
 const results=[],seen=new Set()
 let skipped=0
 for(const row of rows){
  let name,lat,lon
  if(photon){
   const p=row?.properties,g=row?.geometry
   if(!record(p)||g?.type!=='Point'||!Array.isArray(g.coordinates)){skipped++;continue}
   ;[lon,lat]=g.coordinates
   const street=[label(p.street),label(p.housenumber)].filter(Boolean).join(' ')
   const kind=p.osm_value==='park'?'공원':p.osm_value==='station'?'역':''
   const place=label(p.name)
   name=[...new Set([place&&kind&&!place.endsWith(kind)?place+' ('+kind+')':place,
    label(p.state),label(p.city),label(p.county),label(p.district),label(p.locality),street].filter(Boolean))].join(' · ')
  }else{
   if(!record(row)||![row.lat,row.lon].every(v=>typeof v==='number'||typeof v==='string'&&v.trim())){skipped++;continue}
   lat=Number(row.lat);lon=Number(row.lon);name=label(row.display_name)
  }
  if(!name||!coordinates(lat,lon)){skipped++;continue}
  const key=lat+','+lon
  if(!seen.has(key))results.push({name:name.slice(0,240),lat,lon})
  seen.add(key)
  if(results.length>=6)break
 }
 // Skip a malformed row rather than discarding every other match.
 if(!results.length&&skipped)invalid()
 return {results}
}

const allowed=new Set(Query.tags)
// A single long river bank or park boundary can cover a whole district.
// Leave such a feature out instead of refusing every other feature nearby.
const maxLine=4000,maxRelation=20000,maxPoints=100000
const malformed=Symbol('malformed'),oversized=Symbol('oversized')
function area(data,bbox){
 if(data?.remark){
  if(/timed?\s*out/i.test(data.remark))timeout()
  if(/memory|size/i.test(data.remark))smaller()
  invalid()
 }
 if(!Array.isArray(data?.elements))invalid()
 if(data.elements.length>10000)smaller()
 function point(p){
  if(!coordinates(p?.lat,p?.lon))throw malformed
  return {lon:p.lon,lat:p.lat}
 }
 function line(list,room=maxLine){
  if(!Array.isArray(list)||list.length<2)throw malformed
  if(list.length>Math.min(maxLine,room))throw oversized
  return list.map(point)
 }
 function element(row){
  if(!Number.isSafeInteger(row?.id)||row.id<=0||!record(row.tags))throw malformed
  const tags={}
  for(const [k,v] of Object.entries(row.tags))if(allowed.has(k)){
   if(typeof v!=='string')throw malformed
   tags[k]=v.slice(0,80)
  }
  const entry={type:row.type,id:row.id,tags}
  if(row.type==='node')return {entry:Object.assign(entry,point(row)),count:1}
  if(row.type==='way'){
   entry.geometry=line(row.geometry)
   return {entry,count:entry.geometry.length}
  }
  if(row.type!=='relation'||!Array.isArray(row.members)||!['boundary','multipolygon'].includes(tags.type))throw malformed
  entry.members=[]
  let count=0
  for(const m of row.members){
   if(m?.type==='node'||!['outer','inner','',undefined].includes(m?.role))continue
   if(m?.type!=='way'||!Number.isSafeInteger(m.ref)||m.ref<=0)throw malformed
   const geometry=line(m.geometry,maxRelation-count)
   count+=geometry.length
   entry.members.push({type:'way',ref:m.ref,role:m.role||'',geometry})
  }
  if(!entry.members.length)throw malformed
  return {entry,count}
 }
 const elements=[]
 let points=0,skipped=0,large=0
 for(const row of data.elements){
  let item
  try{item=element(row)}
  catch(e){
   if(e===malformed){skipped++;continue}
   if(e===oversized){large++;continue}
   throw e
  }
  if((points+=item.count)>maxPoints)smaller()
  elements.push(item.entry)
 }
 if(!elements.length&&large)fail(413,'이 구역에는 지나치게 큰 수면이나 경계만 있어요. 다른 구역을 고르거나 지도 파일로 작업하세요.')
 if(!elements.length&&skipped)invalid()
 const result={elements,bbox}
 if(skipped)result.skipped=skipped
 if(large)result.omitted={large}
 return result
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
  fail(502,'지도 서비스에 연결할 수 없어요. 잠시 후 다시 시도하세요.')
 }
 return res
}
function serialize(data){
 const text=JSON.stringify(data)
 if(Buffer.byteLength(text)>maxBytes)smaller()
 return text
}
// The answer that comes first. The next address is asked when the one before fails or
// takes long. An area that is too large is so everywhere.
function race(urls,ask,signal){
 const control=new AbortController(),both=AbortSignal.any([signal,control.signal])
 return new Promise((resolve,reject)=>{
  let next=0,open=0,timer,reason
  const end=(done,value)=>{clearTimeout(timer);control.abort();done(value)}
  const start=()=>{
   clearTimeout(timer)
   const url=urls[next++]
   open++
   if(next<urls.length)timer=setTimeout(start,helpAfter)
   ask(url,both).then(value=>end(resolve,value),e=>{
    reason??=e
    open--
    if(e.status===413||signal.aborted)end(reject,e)
    else if(next<urls.length)start()
    else if(!open)end(reject,reason)
   })
  }
  start()
 })
}
async function upstream({type,url,spare=[]},input,signal){
 const options={headers:{'User-Agent':userAgent,'Accept':'application/json','Accept-Language':'ko'},
  signal,redirect:'error',credentials:'omit',referrerPolicy:'no-referrer'}
 if(type==='tiles'){
  const {loadTiles}=await import('./_tiles.mjs')
  return serialize(await loadTiles(url,input,options,{fetchData,bytes,smaller,invalid}))
 }
 const map=type==='overpass'
 if(map){
  options.method='POST'
  options.body=new URLSearchParams({data:Query.overpass(input)})
 }else{
  const params=type==='photon'?{q:input,limit:'6',countrycode:'KR'}:
   {q:input,limit:'6',format:'jsonv2',countrycodes:'kr','accept-language':'ko'}
  for(const [k,v] of Object.entries(params))url.searchParams.set(k,v)
 }
 // Overpass includes redundant node references, bounding boxes and whitespace.
 // Bound its decoded body independently from the compact browser response.
 const began=Date.now(),ask=()=>race([url,...spare],async(url,signal)=>{
  const res=await fetchData(url,{...options,signal})
  const data=await json(res,map?12_000_000:128_000,map?smaller:invalid,signal)
  return serialize(map?area(data,input):results(data,type))
 },signal)
 // A busy server says so within a second and is often free a moment later.
 return ask().catch(async e=>{
  if(!spare.length||e.status!==504||signal.aborted||Date.now()-began>helpAfter)throw e
  await new Promise(r=>setTimeout(r,askAgain))
  signal.throwIfAborted()
  return ask()
 })
}

// This public data cache and request budget are per warm function instance.
// Hash normalized inputs so search text is not retained as a key or logged.
const cache=new Map(),jobs=new Map(),active=new Map(),usage=new Map()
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
const sleep=ms=>new Promise(resolve=>{setTimeout(resolve,ms).unref?.()})
// Wait for a shared promise unless this request ends first.
function settle(promise,signal){
 return new Promise((resolve,reject)=>{
  const stop=()=>reject(signal.reason)
  if(signal.aborted)return stop()
  signal.addEventListener('abort',stop,{once:true})
  promise.then(resolve,reject).finally(()=>signal.removeEventListener('abort',stop))
 })
}
// Providers allow few parallel queries per address, and every visitor shares
// this function's address. Queue briefly behind a running query of the same
// kind instead of refusing a second visitor outright.
const queueWait=10000
async function load(action,input,signal){
 const client=provider(action)
 const key=createHash('sha256').update(JSON.stringify([client.type,client.url.href,input])).digest('hex')
 const hit=cache.get(key)
 if(hit){
  if(hit.until>Date.now())return hit.value
  stored-=hit.size
  cache.delete(key)
 }
 let job=jobs.get(key)
 if(!job){
  reserve(action)
  const ahead=active.get(action)
  if(ahead){
   await settle(Promise.race([ahead.catch(()=>{}),sleep(queueWait)]),signal)
   job=jobs.get(key)
   if(!job&&active.has(action))retry(5)
  }
 }
 // Identical requests share one upstream call. It stops only when every
 // request waiting for it has gone.
 if(!job){
  const control=new AbortController()
  job={waiting:0,control}
  job.promise=(async()=>{
   try{
    const value=await upstream(client,input,AbortSignal.any([control.signal,AbortSignal.timeout(26000)]))
    remember(key,value,action==='search'?3600000:300000)
    return value
   }catch(e){
    if(e.status===429)usage.get(action).next=Date.now()+Number(e.extra['Retry-After'])*1000
    throw e
   }finally{
    jobs.delete(key)
    if(active.get(action)===job.promise)active.delete(action)
   }
  })()
  jobs.set(key,job)
  active.set(action,job.promise)
 }
 job.waiting++
 const leave=()=>{if(--job.waiting===0)job.control.abort()}
 signal.addEventListener('abort',leave,{once:true})
 try{return await settle(job.promise,signal)}
 finally{signal.removeEventListener('abort',leave)}
}
// Operators need to see provider failures. Never log the search text, the
// coordinates or upstream bodies: only the kind of request and the outcome.
function log(action,err,cause){
 if(err.status<413)return
 console.error(JSON.stringify({route:'api/map',action:['search','address','suggest','area','tiles'].includes(action)?action:'unknown',
  status:err.status,cause:cause instanceof Failure?'handled':cause?.name||'unknown'}))
}
export default {
 async fetch(request){
  const h=request.headers
  const deadline=AbortSignal.timeout(27000)
  let signal=AbortSignal.any([request.signal,deadline]),action
  try{
   if(request.method!=='POST')fail(405,'POST 요청만 지원해요.',{Allow:'POST'})
   if(h.get('origin')!==new URL(request.url).origin||h.get('x-atlas-request')!=='map'||
    h.has('sec-fetch-site')&&h.get('sec-fetch-site')!=='same-origin')fail(403,'편집기에서 다시 시도하세요.')
   if(!/^application\/json(?:\s*;|$)/i.test(h.get('content-type')||''))fail(415,'JSON 형식으로 요청하세요.')
   let body
   try{body=await json(request,2048,()=>fail(413,'검색 요청이 너무 커요.'),signal)}
   catch(e){if(e instanceof Failure)throw e;fail(400,'지도 요청을 읽을 수 없어요.')}
   action=body?.action
   const input=validate(body)
   // Use the Korean index before sending a name off site. Users can also ask
   // for street addresses and other matches via a separate search button.
   // What is still being typed is looked up in that index and nowhere else.
   if(body.action==='search'||body.action==='suggest'){
    const local=lookup(input)
    if(local.results.length||body.action==='suggest')return response(serialize(local))
   }
   const kind=body.action==='address'?'search':body.action
   if(kind==='search')signal=AbortSignal.any([signal,AbortSignal.timeout(8000)])
   signal.throwIfAborted()
   return response(await load(kind,input,signal))
  }catch(e){
   const err=signal.aborted?new Failure(504,'지도 요청이 취소되었거나 시간이 초과됐어요.'):
    e instanceof Failure?e:new Failure(502,'지도 서비스에서 데이터를 받지 못했어요. 잠시 후 다시 시도하세요.')
   log(action,err,e)
   return response(JSON.stringify({error:err.message}),err.status,err.extra)
  }
 }
}
