// node tools/test_trial.mjs — no external requests, user files or live credentials.
import assert from 'node:assert/strict'
import trial from '../api/trial.mjs'

const config={
 ATLAS_TRIAL_OPENAI_KEY:'operator-test-value',ATLAS_TRIAL_SECRET:'test-only-'.repeat(4),ATLAS_TRIAL_DAILY_LIMIT:'7',
 UPSTASH_REDIS_REST_URL:'https://unit-test.upstash.io',UPSTASH_REDIS_REST_TOKEN:'test-quota-token'
}
Object.assign(process.env,config)
const midnight=Date.parse('2026-12-20T15:00:00Z') // Midnight in Seoul.
let clock=midnight-60000
Date.now=()=>clock
const origin='https://editor.example',ip='192.0.2.1',otherIP='2001:db8::1'
const headers={origin,'x-atlas-request':'trial','content-type':'application/json; charset=utf-8',
 'sec-fetch-site':'same-origin','x-vercel-forwarded-for':ip,authorization:'client-only-value'}
const status={action:'status'}
// 1 × 1 pixel, RGB (65,66,67), encoded with cjpeg -optimize.
const jpeg='/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAABAAEDASIAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAb/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAAf/EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AIEAh//Z'
const front={face:'front',data:jpeg},analyze={action:'analyze',subject:'building',photos:[front]}
const views=['front','right','back','left','top'].map(face=>({face,data:jpeg}))
const F=globalThis.AtlasFacility,fixture=F.parse(F.prompt().split('다시 정하세요. ').at(-1))
const generated=(text=JSON.stringify(fixture))=>Response.json({output:[{type:'message',content:[{type:'output_text',text}]}]})
const ok=()=>generated()

// Simulate the atomic Redis operation at the REST boundary. Track the actual
// opaque keys, counts and deadlines sent by the handler, without running Lua.
const values=new Map(),commands=[],calls=[]
let provider=ok,redisFault
function redis(command){
 const [op,script,count,browser,network,total,limit,action,expiry]=command
 if(op==='DEL')return Number(values.delete(command[1]))
 assert.equal(op,'EVAL')
 assert.equal(typeof script,'string')
 assert.equal(count,3)
 assert.equal(new Set([browser,network,total]).size,3)
 assert.equal(limit,config.ATLAS_TRIAL_DAILY_LIMIT)
 assert.ok(['reserve','check'].includes(action))
 assert.equal(expiry,(clock<midnight?midnight:midnight+86400000)/1000)
 if(values.has(browser))return 'used'
 if(values.get(network)>=5)return 'network'
 if(values.get(total)>=Number(limit))return 'full'
 if(action==='reserve')for(const key of [browser,network,total])values.set(key,(values.get(key)||0)+1)
 return 'available'
}
globalThis.fetch=async(url,options)=>{
 assert.equal(options.method,'POST')
 assert.equal(options.redirect,'error')
 assert.ok(options.signal instanceof AbortSignal)
 if(url===config.UPSTASH_REDIS_REST_URL){
  assert.equal(options.headers.authorization,'Bearer '+config.UPSTASH_REDIS_REST_TOKEN)
  const command=JSON.parse(options.body)
  commands.push(command)
  return redisFault?.(command)||Response.json({result:redis(command)})
 }
 assert.equal(url,'https://api.openai.com/v1/responses')
 assert.equal(options.headers.authorization,'Bearer '+config.ATLAS_TRIAL_OPENAI_KEY)
 calls.push(options)
 return provider(options)
}
function post(data,cookie='',extra={},signal){
 return trial.fetch(new Request(origin+'/api/trial',{method:'POST',headers:{...headers,cookie,...extra},
  body:typeof data==='string'?data:JSON.stringify(data),signal}))
}
async function state(promise,expected,code=200){
 const response=await promise
 assert.equal(response.status,code)
 assert.equal(response.headers.get('cache-control'),'private, no-store')
 assert.equal(response.headers.get('x-content-type-options'),'nosniff')
 assert.deepEqual(await response.json(),{state:expected})
 return response.headers.get('set-cookie')
}
async function success(promise){
 const response=await promise
 assert.equal(response.status,200)
 assert.equal(response.headers.get('cache-control'),'private, no-store')
 assert.deepEqual(F.parse(await response.text()),fixture)
}
async function browser(){
 const cookie=await state(post(status),'available')
 assert.match(cookie,/^__Host-atlas-trial=[a-f0-9]{64};/)
 for(const flag of ['Path=/','Secure','HttpOnly','SameSite=Strict','Max-Age=60'])assert.ok(cookie.split('; ').includes(flag))
 return cookie.split(';')[0]
}

for(const key of Object.keys(config)){
 delete process.env[key]
 assert.equal(await state(post(status),'disabled'),null)
 process.env[key]=config[key]
}
for(const invalid of [{ATLAS_TRIAL_SECRET:'short'},{ATLAS_TRIAL_DAILY_LIMIT:'0'},{ATLAS_TRIAL_DAILY_LIMIT:'1.5'},
 {ATLAS_TRIAL_OPENAI_KEY:'bad token'},{UPSTASH_REDIS_REST_URL:'https://untrusted.invalid'}]){
 Object.assign(process.env,invalid)
 await state(post(status),'disabled')
 Object.assign(process.env,config)
}
await state(trial.fetch(new Request(origin+'/api/trial')),'method',405)
for(const bad of [{origin:'https://elsewhere.invalid'},{'x-atlas-request':'map'},{'sec-fetch-site':'cross-site'}])
 await state(post(status,'',bad),'origin',403)
await state(post(status,'',{'content-type':'text/plain'}),'invalid',415)
await state(post(status,'',{'x-vercel-forwarded-for':'','x-forwarded-for':ip}),'disabled')
for(const invalid of ['2001:db8:::0','fe80::1%en0','192.0.2.1, 192.0.2.2'])
 await state(post(status,'',{'x-vercel-forwarded-for':invalid}),'disabled')
for(const cookie of ['','__Host-atlas-trial=invalid'])await state(post(analyze,cookie),'cookie',403)
assert.equal(commands.length+calls.length,0)

async function network(address){
 await state(post(status,'',{'x-vercel-forwarded-for':address}),'available')
 return commands.at(-1)[4]
}
const v6=await network(otherIP)
for(const address of ['2001:DB8::ffff:abcd','2001:0db8:0000:0000:123:456:789:abcd','2001:db8::192.0.2.9'])
 assert.equal(await network(address),v6)
assert.notEqual(await network('2001:db8:0:1::1'),v6)
assert.equal(await network('::1'),await network('0:0:0:0:1:2:3:4'))
assert.notEqual(await network('192.0.2.2'),await network(ip))
assert.notEqual(await network('::192.0.2.1'),await network(ip))

const first=await browser(),second=await browser()
assert.notEqual(first,second)
assert.equal(await state(post(status,first),'available'),null)
assert.equal(values.size,0)
const before=commands.length
const bytes=Buffer.from(jpeg,'base64')
const oversized=Buffer.from(bytes)
oversized.writeUInt16BE(513,oversized.indexOf(Buffer.from([255,192]))+7)
// Even an otherwise valid thumbnail must not carry a camera or comment tag.
const tagged=marker=>Buffer.concat([bytes.subarray(0,2),Buffer.from([255,marker,0,8]),
 Buffer.from('Exif\0\0'),bytes.subarray(2)]).toString('base64')
for(const data of [null,{},'{',[],{action:'status',photos:[]},{...analyze,model:'other'},{...analyze,apiKey:'client'},
 {...analyze,prompt:'custom'},{...analyze,subject:'unknown'},{...analyze,subject:{}},{...analyze,provider:'gemini'},
 {...analyze,photos:[]},{...analyze,photos:[front,front]},{...analyze,photos:[{...front,face:'top'}]},
 {...analyze,photos:[...views,{face:'bottom',data:jpeg}]},
 {...analyze,photos:[{...front,name:'private-file'}]},{...analyze,photos:[null]},
 ...['https://untrusted.invalid','/9j/AAAA/9k=',jpeg.slice(0,-4),oversized.toString('base64'),
  tagged(0xe1),tagged(0xfe),'x'.repeat(3750001)]
  .map(data=>({...analyze,photos:[{...front,data}]}))])await state(post(data,first),'invalid',400)
await state(post(analyze,first,{'content-length':'3750001'}),'invalid',400)
await state(post(analyze,first,{},AbortSignal.abort()),'unavailable',503)
assert.equal(commands.length,before)
assert.equal(calls.length,0)

// Issue a second request while the provider is still handling this browser.
let duplicate
provider=async()=>{
 provider=ok
 duplicate=await post(analyze,first)
 return ok()
}
await success(post(analyze,'unrelated=client-only-cookie; '+first))
await state(duplicate,'used',429)
await state(post(status,first,{'x-vercel-forwarded-for':otherIP}),'used')
await state(post(analyze,first),'used',429)
assert.equal(calls.length,1)
const payload=JSON.parse(calls[0].body)
assert.equal(payload.store,false)
assert.equal(payload.input[0].content[0].text,F.prompt(true,'building'))
assert.equal(payload.input[0].content.at(-1).image_url,'data:image/jpeg;base64,'+jpeg)
await state(post(status,second),'available')
await success(post({...analyze,subject:'space',photos:views},second))
const content=JSON.parse(calls.at(-1).body).input[0].content
assert.equal(content[0].text,F.prompt(true,'space'))
assert.equal(content.filter(p=>p.type==='input_image').length,views.length)
for(let i=0;i<3;i++)await success(post({...analyze,subject:'facility'},await browser()))
await state(post(status),'network')
for(const address of ['::ffff:192.0.2.1','::FFFF:c000:0201','0:0:0:0:0:ffff:c000:201'])
 await state(post(status,'',{'x-vercel-forwarded-for':address}),'network')
await state(post(analyze,second),'used',429)
const elsewhere={'x-vercel-forwarded-for':otherIP}
const third=(await state(post(status,'',elsewhere),'available')).split(';')[0]
await state(post(analyze,third),'network',429)
assert.equal(calls.length,5)

// Failed provider attempts refund only the browser reservation. The network
// and daily spend counters remain charged, even for invalid generated output.
for(const fail of [()=>Response.json({error:'private-provider-error'},{status:503}),()=>generated('{"unexpected":true}')]){
 provider=fail
 await state(post(analyze,third,elsewhere),'failed',502)
 assert.deepEqual(commands.at(-1),['DEL',commands.at(-2)[3]])
}
await state(post(status,third,elsewhere),'full')
await state(post(analyze,third,elsewhere),'full',429)
assert.equal(calls.length,7)
clock+=60000
await state(post(status,first),'available')
for(const fault of [()=>Response.json({error:'private-storage-error'}),()=>Response.json({result:'unknown'}),
 ()=>new Response('',{status:503}),()=>{throw Error('offline')}]){
 redisFault=fault
 await state(post(analyze,first),'unavailable',503)
}
assert.equal(calls.length,7)
redisFault=command=>command[0]==='DEL'&&Response.json({error:'cleanup failed'})
await state(post(analyze,first),'unavailable',503)
redisFault=null
await state(post(status,first),'used')
// A client leaving during the upstream request cancels it. Cleanup has
// its own signal and restores this browser's chance to try again.
const controller=new AbortController()
let cancelled=false
provider=({signal})=>{
 controller.abort()
 cancelled=signal.aborted
 signal.throwIfAborted()
}
await state(post(analyze,second,{},controller.signal),'failed',502)
assert.ok(cancelled)
await state(post(status,second),'available')
provider=ok
await success(post(analyze,second))
for(const sensitive of [ip,otherIP,first.split('=')[1],second.split('=')[1],third.split('=')[1],
 'client-only-cookie','client-only-value',config.ATLAS_TRIAL_SECRET]){
 assert.ok(!JSON.stringify(commands).includes(sensitive))
 assert.ok(!JSON.stringify(calls).includes(sensitive))
}
assert.ok(!JSON.stringify(commands).includes(jpeg))
assert.ok(!JSON.stringify(calls).includes(config.UPSTASH_REDIS_REST_TOKEN))
assert.ok(!calls.some(call=>call.body.includes(config.ATLAS_TRIAL_OPENAI_KEY)))
console.log('PASS · trial status, simulated daily quotas, concurrent requests, privacy, provider and storage failures')
