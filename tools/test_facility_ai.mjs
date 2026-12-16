// Use synthetic images, disposable credentials and a mocked upstream.
import assert from 'node:assert/strict'
import service from '../api/facility.mjs'
const F=globalThis.AtlasFacility
const fixture=F.parse(F.prompt().split('다시 정하세요. ').at(-1))
const output={...fixture,faces:{left:null,back:null,top:null,...fixture.faces}}
const url='https://editor.example/api/facility'
const code='test-code'
const key='placeholder-test-value'
const jpeg=Buffer.concat([Buffer.from([255,216,255]),Buffer.alloc(60),Buffer.from([255,217])]).toString('base64')
const photos=['front','right'].map(face=>({face,data:jpeg}))
const post=(body={photos},headers={},signal)=>service.fetch(new Request(url,{method:'POST',signal,
 headers:{'content-type':'application/json',origin:'https://editor.example','x-atlas-request':'facility',
  'x-atlas-code':code,...headers},body:JSON.stringify(body)}))
for(const name of ['AI_API_KEY','AI_MODEL','AI_ACCESS_CODE','GEMINI_API_KEY','OPENAI_API_KEY'])delete process.env[name]
let calls=0
globalThis.fetch=()=>{calls++;throw Error()}
assert.equal((await post()).status,503)
process.env.AI_API_KEY=key
process.env.AI_ACCESS_CODE=code
const status=await service.fetch(new Request(url))
assert.deepEqual(await status.json(),{configured:true,provider:'OpenAI GPT',locked:true})
assert.match(status.headers.get('Cache-Control'),/no-store/)
assert.equal((await post(undefined,{'x-atlas-code':'wrong'})).status,401)
assert.equal((await post(undefined,{origin:'https://other.example'})).status,403)
assert.equal((await post(undefined,{'content-type':'text/plain'})).status,415)
assert.equal((await post({photos:[],extra:'x'.repeat(3_810_000)})).status,413)
for(const value of [null,[],photos.slice(1),[photos[0],photos[0]],[{face:'front',data:'https://invalid.example'}]])
 assert.equal((await post({photos:value})).status,400)
assert.equal(calls,0)
for(const model of ['gpt-5.4-mini','gemini-test']){
 process.env.AI_MODEL=model
 globalThis.fetch=async (target,{headers,body,redirect})=>{
  const config=JSON.parse(body)
  assert.equal(redirect,'error')
  assert.ok(!JSON.stringify(headers).includes(code))
  assert.ok(!body.includes('ignore-me')&&!body.includes(key))
  const text=JSON.stringify(output)
  if(model.startsWith('gemini')){
   assert.equal(target,'https://generativelanguage.googleapis.com/v1beta/models/gemini-test:generateContent')
   assert.equal(headers['x-goog-api-key'],key)
   assert.equal(config.contents[0].parts.filter(p=>p.inlineData).length,2)
   assert.equal(config.generationConfig.responseMimeType,'application/json')
   return Response.json({candidates:[{content:{parts:[{text}]}}]})
  }
  assert.equal(target,'https://api.openai.com/v1/responses')
  assert.equal(headers.authorization,'Bearer '+key)
  assert.equal(config.store,false)
  assert.equal(config.text.format.strict,true)
  assert.equal(config.input[0].content.filter(p=>p.type==='input_image').length,2)
  return Response.json({output:[{type:'reasoning'},{type:'message',content:[{type:'output_text',text}]}]})
 }
 const result=await post({photos,model:'ignore-me',instructions:'ignore-me'})
 assert.equal(result.status,200)
 assert.deepEqual(F.parse(await result.text()),fixture)
}
for(const [status,expected] of [[401,502],[429,429],[502,502],[200,422]]){
 globalThis.fetch=async()=>Response.json({private:key},{status})
 const response=await post()
 assert.equal(response.status,expected)
 assert.ok(!(await response.text()).includes(key))
}
globalThis.fetch=async()=>Response.json({candidates:[{content:{parts:[{text:JSON.stringify({...output,profile:[[1,1]]})}]}}]})
assert.equal((await post()).status,422)
const abort=new AbortController()
abort.abort()
globalThis.fetch=async(url,{signal})=>signal.throwIfAborted()
assert.equal((await post(undefined,{},abort.signal)).status,504)
for(const invalid of [{extend:'x'},{faces:{back:{...fixture.faces.right,bytes:'no'}}},{faces:{unknown:{}}}])
 assert.throws(()=>F.read({...fixture,...invalid}))
console.log('PASS · GPT/Gemini payloads, private credentials, access checks, sizes, schema, cancellation and failures')
