// node tools/test_map_api.mjs — entirely local HTTP requests, no public API use
import assert from 'node:assert/strict'
import {createServer} from 'node:http'
import {once} from 'node:events'
import {gzipSync} from 'node:zlib'
import service from '../api/map.mjs'

globalThis.window=globalThis
for(const m of ['maplayout','parkimport','mapdata'])await import('../app/'+m+'.js')
for(const key of ['MAP_NOMINATIM_URL','MAP_PHOTON_URL','MAP_OVERPASS_URL'])delete process.env[key]

const nativeFetch=globalThis.fetch,originalNow=Date.now,originalTimeout=AbortSignal.timeout
// Collect operator logs to check they never contain search text or places.
const logs=[],originalError=console.error
console.error=(...args)=>logs.push(args.join(' '))
let clock=originalNow()
Date.now=()=>clock
const advance=(ms=61000)=>clock+=ms
const listen=async server=>{
 server.listen(0,'127.0.0.1')
 await once(server,'listening')
 return 'http://127.0.0.1:'+server.address().port
}
const read=async req=>{
 const chunks=[]
 for await(const chunk of req)chunks.push(chunk)
 return Buffer.concat(chunks).toString('utf8')
}

const secret='internal-upstream-only'
let mock,status=200,requests=[],extra={},delay
const source=createServer(async(req,res)=>{
 const entry={url:new URL(req.url,'http://test'),body:await read(req),method:req.method,headers:req.headers}
 requests.push(entry)
 if(delay){delay(res,entry);return}
 res.writeHead(status,{'content-type':'application/json',...extra})
 res.end(typeof mock==='string'?mock:JSON.stringify(mock))
})
const local=await listen(source)
// Replace only the last transport hop. Exercise the real URL selection,
// headers, response bodies, cancellation and size limits.
const targets=[]
globalThis.fetch=(target,config)=>{
 const url=new URL(target)
 targets.push({url,config})
 return nativeFetch(local+url.pathname+url.search,config)
}
const server=createServer(async(req,res)=>{
 const ctl=new AbortController()
 res.on('close',()=>{if(!res.writableEnded)ctl.abort()})
 const input=new Request(origin+req.url,{method:req.method,headers:req.headers,signal:ctl.signal,
  body:req.method==='GET'?undefined:await read(req)})
 const out=await service.fetch(input)
 res.writeHead(out.status,Object.fromEntries(out.headers))
 res.end(Buffer.from(await out.arrayBuffer()))
})
const origin=await listen(server)
const headers={origin,'content-type':'application/json','x-atlas-request':'map',
 authorization:'secret-client','cookie':'session=client'}
const post=(data,override={},signal)=>nativeFetch(origin+'/api/map',
 {method:'POST',headers:{...headers,...override},body:typeof data==='string'?data:JSON.stringify(data),signal})
const search={action:'address',query:'서울숲'}
const bbox=[126.984,37.5449,126.9855,37.546],area={action:'area',bbox}
async function expectError(response,code){
 const r=await response
 assert.equal(r.status,code)
 assert.match(r.headers.get('cache-control'),/private, no-store/)
 const data=await r.json()
 assert.deepEqual(Object.keys(data),['error'])
 assert.match(data.error,/[가-힣]/)
 assert(!data.error.includes(secret))
 return r
}
const photon={type:'FeatureCollection',features:[{
 type:'Feature',properties:{name:'서울숲',city:'서울특별시',district:'성수동',osm_value:'park',private:secret},
 geometry:{type:'Point',coordinates:[127.04,37.54]}}]}
const pt=(lon,lat)=>({lon,lat,private:secret})
const a=pt(126.9842,37.545),b=pt(126.985,37.545),c=pt(126.985,37.5458)
const osm={generator:secret,elements:[
 {type:'node',id:1,...a,tags:{'park:entrance':'yes',phone:secret}},
 {type:'way',id:2,tags:{highway:'footway',incline:'up',surface:'wood',footway:'crossing',
  bridge:'yes',layer:'1',note:secret},nodes:[1,2],geometry:[a,c]},
 {type:'relation',id:3,tags:{type:'multipolygon',leisure:'park','name:ko':'동네공원',email:secret},members:[
  {type:'way',ref:30,role:'outer',geometry:[a,b,c,a]},
  {type:'node',ref:12,role:'label',private:secret}]},
 {type:'node',id:4,...b,tags:{natural:'tree',direction:'NW'}},
 {type:'way',id:5,geometry:[a,b,c,a],tags:{building:'yes','building:levels':'3',height:'10'}},
 {type:'way',id:6,geometry:[b,c],tags:{highway:'service',service:'alley',lanes:'1',width:'3.5'}}]}
try{
 await expectError(nativeFetch(origin+'/api/map'),405)
 await expectError(post(search,{origin:'https://elsewhere.invalid'}),403)
 await expectError(post(search,{'x-atlas-request':'other'}),403)
 await expectError(post(search,{'sec-fetch-site':'cross-site'}),403)
 await expectError(post(search,{'content-type':'text/plain'}),415)
 await expectError(post({action:'search',query:'가'.repeat(900)}),413)
 for(const value of ['{',null,[],{},'{}',{action:'search',query:'  '},{action:'search',query:[]},
  {action:'search',query:'a\nb'},{action:'search',query:'가'.repeat(101)},
  {action:'other',bbox},{...search,url:'https://untrusted.invalid'}, {...area,key:'tag'},
  {action:'area',bbox:['126.984',37,127,38]},{action:'area',bbox:[1,2,3]},
  {action:'area',bbox:[127,37,126,38]},{action:'area',bbox:[-181,1,-180.999,1.002]},
  {action:'area',bbox:[0,85,0.01,85.001]},{action:'area',bbox:[0,0,.00000001,.0001]}])
  await expectError(post(value),400)
 for(const box of [[126,37,126.1,37.001],[126,37,126.001,37.02]])
  await expectError(post({action:'area',bbox:box}),413)
 assert.equal(targets.length,0)
 mock=photon
 const localPlace=await post({action:'search',query:'서울 숲'})
 assert.equal(localPlace.status,200)
 const places=await localPlace.json()
 assert.match(places.snapshot,/^\d{4}-\d\d-\d\d$/)
 assert(places.results.some(p=>p.name.startsWith('서울숲 · 공원')&&p.lat>37.53&&p.lat<37.56&&p.lon>127.02&&p.lon<127.05))
 // Typing asks the own list only, also when that knows no such place.
 for(const [query,known] of [['서울숲',true],['검색시험없는주소',false]]){
  const typed=await post({action:'suggest',query})
  assert.equal(typed.status,200)
  const {results,snapshot}=await typed.json()
  assert.equal(results.length>0,known)
  assert.equal(snapshot,places.snapshot)
 }
 await expectError(post({action:'suggest',query:' '}),400)
 assert.equal(requests.length,0)
 const result=await post(search)
 assert.equal(result.status,200)
 assert.match(result.headers.get('cache-control'),/no-store/)
 const hits=await result.json()
 assert.deepEqual(hits,{results:[{name:'서울숲 (공원) · 서울특별시 · 성수동',lat:37.54,lon:127.04}]})
 assert.equal(targets[0].url.host,'photon.komoot.io')
 assert.equal(requests[0].url.searchParams.get('countrycode'),'KR')
 assert.equal(requests[0].url.searchParams.get('q'),'서울숲')
 assert.equal(requests[0].method,'GET')
 assert.equal(targets[0].config.redirect,'error')
 assert.match(requests[0].headers['user-agent'],/OpenUrbanAtlas/)
 assert(!requests[0].headers.authorization&&!requests[0].headers.cookie)
 assert.deepEqual(await (await post({...search,query:' 서울숲 '.normalize('NFD')})).json(),hits)
 assert.equal(requests.length,1)
 await expectError(post({...search,query:'다른 곳'}),429)

 mock=osm
 const first=await post(area)
 assert.equal(first.status,200)
 const body=await first.json()
 assert.deepEqual(Object.keys(body),['elements','bbox'])
 assert.deepEqual(body.bbox,bbox)
 assert(!JSON.stringify(body).includes(secret))
 assert(!Object.hasOwn(body.elements[1],'nodes'))
 assert.equal(targets.at(-1).url.href,'https://maps.vk.com/osm/tools/overpass/api/interpreter')
 const request=requests.at(-1),query=new URLSearchParams(request.body).get('data')
 assert.equal(request.method,'POST')
 assert.match(request.headers['content-type'],/application\/x-www-form-urlencoded/)
 assert(!request.headers.authorization&&!request.headers.cookie)
 assert(query.includes('[bbox:37.5449000,126.9840000,37.5460000,126.9855000]'))
 for(const tag of ['highway','building','amenity','shop','power','barrier','emergency','landuse',
  'entrance','park:entrance','natural','leisure','railway','man_made','public_transport','water','waterway'])
  for(const kind of ['node','way'])assert(query.includes(kind+'["'+tag+'"]'))
 for(const token of ['rel[type','multipolygon','waterway=riverbank','forest','protected_area','out geom;'])
  assert(query.includes(token))
 const map=AtlasMapData.parse(body)
 assert.equal(map.buildings[0].tags['building:levels'],'3')
 assert.equal(map.areas[0].name,'동네공원')
 assert.equal(map.roads[1].tags.width,'3.5')
 const parks=AtlasParkImport.convert(map,{x:0,y:0,w:map.w,h:map.h})
 assert.equal(parks.entrances.length,1)
 assert.equal(parks.paths[0].crossing,true)
 assert.equal(parks.paths[0].surface,'wood')
 assert.deepEqual(await (await post(area)).json(),body)
 assert.equal(requests.length,2)
 advance(301000)
 mock={elements:[]}
 assert.deepEqual(await (await post(area)).json(),{bbox,elements:[]})
 assert.equal(requests.length,3)
 advance()
 // Identical query at a new endpoint does not use the other provider's cache.
 process.env.MAP_NOMINATIM_URL='https://example.test/search'
 mock=[{display_name:'서울숲, 성동구, 서울특별시',lat:'37.54',lon:'127.04',metadata:secret}]
 assert.deepEqual(await (await post(search)).json(),{results:[{name:mock[0].display_name,lat:37.54,lon:127.04}]})
 assert.equal(targets.at(-1).url.hostname,'example.test')
 assert.equal(requests.at(-1).url.searchParams.get('accept-language'),'ko')
 assert.equal(requests.at(-1).url.searchParams.get('countrycodes'),'kr')
 for(const address of ['http://example.test','https://nominatim.openstreetmap.org/search','https://user:pass@example.test']){
  process.env.MAP_NOMINATIM_URL=address
  await expectError(post(search),503)
 }
 delete process.env.MAP_NOMINATIM_URL
 process.env.MAP_PHOTON_URL='https://demo.example.test/api'
 process.env.MAP_OVERPASS_URL='https://map.example.test/overpass'
 advance()
 mock={features:[{properties:{name:'무효'},geometry:{type:'Point',coordinates:[127,99]}}]}
 await expectError(post(search),502)
 assert.equal(targets.at(-1).url.hostname,'demo.example.test')
 const name='나'.repeat(80)
 const full={elements:Array.from({length:8000},(_,i)=>({type:'node',id:i+1,lat:37,lon:127,tags:{name,'name:ko':name}}))}
 assert(Buffer.byteLength(JSON.stringify(full))>4000000)
 for(const [up,content,expected] of [
  [200,full,413],[200,'<html>'+secret+'</html>',502],[200,{remark:'runtime error: Query timed out',elements:[]},504],
  [200,{remark:secret,elements:[]},502],[200,{elements:[{...osm.elements[1],geometry:[a,null]}]},502],
  [200,{elements:[{...osm.elements[0],lat:91}]},502],[200,{elements:Array(10001).fill({})},413],
  [200,{elements:Array.from({length:10},(_,i)=>({...osm.elements[1],id:i+1,geometry:Array(4001).fill(a)}))},413],
  [200,'x'.repeat(12_000_001),413],[403,secret,502],[500,secret,502],[504,secret,504],[429,secret,429]
 ]){
  advance()
  status=up;mock=content
  const res=await expectError(post(area),expected)
  if(expected===429)assert(+res.headers.get('retry-after')>=30)
 }
 assert.equal(targets.at(-1).url.hostname,'map.example.test')
 advance(5000)
 const n=requests.length
 await expectError(post(area),429)
 assert.equal(requests.length,n)
 advance()
 status=302;extra={location:local+'/forbidden'}
 await expectError(post(area),502)
 assert.equal(requests.length,n+1)
 advance()
 // A downstream abort releases the upstream connection and does not cache.
 status=200;extra={}
 let started,closed
 const ready=new Promise(resolve=>started=resolve)
 const drained=new Promise(resolve=>closed=resolve)
 delay=res=>{res.once('close',closed);started()}
 const ctrl=new AbortController()
 const pending=post(area,{},ctrl.signal)
 await ready
 ctrl.abort()
 await assert.rejects(pending,{name:'AbortError'})
 await drained
 assert.equal(targets.at(-1).config.signal.aborted,true)
 advance()
 AbortSignal.timeout=()=>originalTimeout(80)
 await expectError(post(search),504)
 AbortSignal.timeout=originalTimeout
 advance()
 delay=null
 mock={features:[]}
 for(let i=0;i<10;i++){
  advance(1001)
  assert.deepEqual(await (await post({action:'search',query:'검색시험없는주소 '+i})).json(),{results:[]})
 }
 advance(1001)
 await expectError(post({...search,query:'공원 11'}),429)
 // Four z14 tiles overlap this small crop centered on an exact tile corner.
 advance()
 const tiles={action:'tiles',bbox:[-.005,-.005,.005,.005]}
 const root='https://tiles.openfreemap.org/planet'
 const build=root+'/20261214_190122_pt/'
 const pattern=build+'{z}/{x}/{y}.pbf'
 const start=targets.length
 await expectError(post({...tiles,url:root}),400)
 await expectError(post({...tiles,bbox:[0,0,.1,.1]}),413)
 await expectError(post({...tiles,bbox:[0,84.98,.12,84.992]}),413)
 assert.equal(targets.length,start)
 for(const bad of [pattern.replace('org/','org.evil.test/'),pattern+'?s='+secret,
  pattern.replace('20261214_190122_pt','../elsewhere'),pattern.replace('https:','http:')]){
  advance()
  mock={tiles:[bad]}
  await expectError(post(tiles),502)
  assert.equal(targets.at(-1).url.href,root)
 }
 assert.equal(targets.length,start+4)
 let busy=0,peak=0
 const empty=gzipSync(Buffer.alloc(0))
 let tileBody=empty
 delay=(res,entry)=>{
  if(entry.url.pathname==='/planet')return res.end(JSON.stringify({tiles:[pattern]}))
  peak=Math.max(peak,++busy)
  setTimeout(()=>{
   busy--
   res.writeHead(200,{'content-type':'application/vnd.mapbox-vector-tile','content-encoding':'gzip'})
   res.end(tileBody)
  },20)
 }
 advance()
 const before=targets.length
 const geo={type:'FeatureCollection',features:[],bbox:tiles.bbox,source:'OpenStreetMap',provider:'OpenFreeMap'}
 assert.deepEqual(await (await post(tiles)).json(),geo)
 assert(peak>0&&peak<=3)
 assert.equal(targets[before].url.href,root)
 assert.deepEqual(targets.slice(before+1).map(t=>t.url.href).sort(),
  ['8191/8191','8191/8192','8192/8191','8192/8192'].map(id=>build+'14/'+id+'.pbf'))
 for(const {config} of targets.slice(before)){
  assert.equal(config.redirect,'error')
  assert.match(config.headers['User-Agent'],/OpenUrbanAtlas/)
  assert.equal(config.credentials,'omit')
 }
 assert.deepEqual(await (await post(tiles)).json(),geo)
 await expectError(post({action:'tiles',bbox}),429)
 assert.equal(targets.length,before+5)
 // A crop ending exactly at a tile boundary excludes the neighbor.
 advance()
 const one={action:'tiles',bbox:[-.005,0,0,.005]}
 assert.deepEqual(await (await post(one)).json(),{...geo,bbox:one.bbox})
 assert.equal(targets.length,before+7)
 assert.equal(targets.at(-1).url.href,build+'14/8191/8191.pbf')
 // Minimal MVT v2, one poi layer with a bench at pixel (3584,3584) of 4096.
 advance(301000)
 tileBody=gzipSync(Buffer.from('1a260a03706f69120d120200001801220509803880381a05636c61737322070a0562656e63687802','hex'))
 const bench={type:'Feature',geometry:{type:'Point',coordinates:[-.00274658,.00274658]},properties:{amenity:'bench'}}
 assert.deepEqual(await (await post(one)).json(),{...geo,bbox:one.bbox,features:[bench]})
 advance(301000)
 tileBody=gzipSync(Buffer.from([0xff]))
 await expectError(post(one),502)
 advance(301000)
 tileBody=gzipSync(Buffer.alloc(3_001_000))
 await expectError(post(tiles),413)
 advance()
 delay=(res,entry)=>{
  if(entry.url.pathname==='/planet')return res.end(JSON.stringify({tiles:[pattern]}))
  res.writeHead(429,{'Retry-After':'90'})
  res.end(secret)
 }
 const throttled=await expectError(post(tiles),429)
 assert.equal(throttled.headers.get('retry-after'),'90')
 advance(91000)
 delay=(res,entry)=>{
  if(entry.url.pathname==='/planet')res.end(JSON.stringify({tiles:[pattern]}))
 }
 AbortSignal.timeout=()=>originalTimeout(100)
 await expectError(post(tiles),504)
 assert(targets.at(-1).config.signal.aborted)
 // Skip a malformed row and leave out oversized features instead of failing.
 AbortSignal.timeout=originalTimeout
 delay=null;status=200;extra={}
 advance(301000)
 const water={type:'relation',id:90,tags:{type:'multipolygon',natural:'water'},
  members:Array.from({length:6},(_,i)=>({type:'way',ref:i+1,role:'outer',geometry:Array(3999).fill(a)}))}
 mock={elements:[osm.elements[5],{...osm.elements[1],id:7,geometry:[a,null]},water,
  {...osm.elements[4],id:8,geometry:Array(4001).fill(a)}]}
 const partial=await (await post(area)).json()
 assert.deepEqual(partial.elements.map(e=>e.id),[6])
 assert.equal(partial.skipped,1)
 assert.deepEqual(partial.omitted,{large:2})
 // The second server helps out when the first one fails or takes long. What it sends
 // first is used, and the other question is taken back.
 {
  const before=globalThis.fetch,wait=globalThis.setTimeout,own=process.env.MAP_OVERPASS_URL,good=JSON.stringify({elements:[{type:'way',id:1,tags:{highway:'residential'},geometry:[{lat:37.56,lon:127},{lat:37.561,lon:127}]}]})
  let asked,back,n=0
  const away=(host,signal)=>new Promise((_,no)=>signal.addEventListener('abort',()=>{back.push(host);no(signal.reason)}))
  const ask=async(first,second,code=200)=>{
   advance();asked=[];back=[]
   globalThis.fetch=(target,{signal})=>{
    const {host}=new URL(target),kind=asked.push(host)>1?second:first
    return kind==='away'?away(host,signal):Promise.resolve(new Response(kind===200?good:kind==='large'?'{"elements":[],"remark":"out of memory"}':'',{status:Number.isInteger(kind)?kind:200}))
   }
   n++
   const r=await post({action:'area',bbox:[127+n/100,37.55,127.001+n/100,37.551]})
   assert.equal(r.status,code,first+' '+second)
   return asked.length
  }
  globalThis.setTimeout=(f,ms,...rest)=>wait(f,ms===8000||ms===2000?20:ms,...rest)
  delete process.env.MAP_OVERPASS_URL
  assert.equal(await ask(200),1)
  assert.equal(await ask(504,200),2)
  assert.equal(await ask('away',200),2)
  assert.deepEqual(back,[asked[0]])
  assert.equal(new Set(asked).size,2)
  // Two busy servers are asked once more, two broken ones are not.
  assert.equal(await ask(504,504,504),4)
  assert.equal(await ask(500,504,502),2)
  assert.equal(await ask('large',200,413),1)
  process.env.MAP_OVERPASS_URL='https://maps.example/api/interpreter'
  assert.equal(await ask(504,200,504),1)
  if(own===undefined)delete process.env.MAP_OVERPASS_URL;else process.env.MAP_OVERPASS_URL=own
  globalThis.fetch=before;globalThis.setTimeout=wait
  advance()
 }
 // Identical requests share one upstream query. Another area queues behind it.
 advance()
 let release
 const gate=new Promise(resolve=>release=resolve)
 delay=async res=>{
  await gate
  res.writeHead(200,{'content-type':'application/json'})
  res.end(JSON.stringify({elements:[osm.elements[5]]}))
 }
 const waitFor=async test=>{for(let i=0;i<200&&!test();i++)await new Promise(r=>setTimeout(r,10))}
 const shared={action:'area',bbox:[126.99,37.55,126.991,37.551]},queued={action:'area',bbox:[126.992,37.55,126.993,37.551]}
 const count=requests.length
 const twins=[post(shared),post(shared)]
 await waitFor(()=>requests.length>count)
 await new Promise(r=>setTimeout(r,50))
 advance(1001)
 const later=post(queued)
 await new Promise(r=>setTimeout(r,80))
 assert.equal(requests.length,count+1)
 release()
 const [firstTwin,secondTwin]=await Promise.all(twins)
 assert.equal(firstTwin.status,200)
 assert.deepEqual(await firstTwin.json(),await secondTwin.json())
 assert.equal((await later).status,200)
 assert.equal(requests.length,count+2)
 delay=null
 assert(logs.length)
 for(const line of logs){
  const entry=JSON.parse(line)
  assert.deepEqual(Object.keys(entry),['route','action','status','cause'])
  for(const leak of [secret,'서울숲','126.98','37.54','검색시험'])assert(!line.includes(leak),line)
 }
 console.log('PASS · map BFF, Korean search, OpenStreetMap geometry, OpenFreeMap tiles, cache, limits, timeout and cancellation')
}finally{
 globalThis.fetch=nativeFetch
 console.error=originalError
 Date.now=originalNow
 AbortSignal.timeout=originalTimeout
 for(const s of [server,source]){s.close();s.closeAllConnections()}
}
