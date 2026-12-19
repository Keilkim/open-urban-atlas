// node tools/test_facility_ai.js — synthetic images and disposable credentials, no network
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
require('../app/extrude')
require('../app/facility')
const F=globalThis.AtlasFacility,AI=F.ai
const fixture=F.parse(F.prompt().split('다시 정하세요. ').at(-1))
const output={...fixture,faces:{left:null,back:null,top:null,...fixture.faces}}
const token='placeholder-test-value'
const jpeg=Buffer.concat([Buffer.from([255,216,255]),Buffer.alloc(60),Buffer.from([255,217])]).toString('base64')
const photos=['front','right'].map(face=>({face,data:jpeg}))

// Defaults come from the provider table. Model names cannot change the URL.
assert.equal(AI.model('openai',''),'gpt-5.4-mini')
assert.equal(AI.model('gemini','  '),'gemini-helium')
assert.equal(AI.model('gemini','models/gemini-4-neon'),'gemini-4-neon')
for(const bad of ['../keys','a b','x'.repeat(81),'gemini?alt=sse'])assert.throws(()=>AI.model('gemini',bad))

// Refuse requests that would send nothing useful or something unexpected.
assert.throws(()=>AI.request('other','',photos,token),/제공사/)
for(const bad of ['','short','with space key 1234','한글키'.repeat(4)])assert.throws(()=>AI.request('openai','',photos,bad),/API 키/)
for(const value of [null,[],photos.slice(1),[photos[0],photos[0]],[{face:'front',data:'https://invalid.example'}],
 Array(6).fill(photos[0]),[{face:'front',data:'/9j/'+'A'.repeat(740001)}]])
 assert.throws(()=>AI.request('openai','',value,token),/사진/)

// OpenAI Responses API with a strict schema and no stored conversation.
const openai=AI.request('openai','',photos,token)
assert.equal(openai.url,'https://api.openai.com/v1/responses')
assert.equal(openai.headers.authorization,'Bearer '+token)
const config=JSON.parse(openai.body)
assert.equal(config.model,'gpt-5.4-mini')
assert.equal(config.store,false)
assert.equal(config.text.format.strict,true)
assert.equal(config.input[0].content.filter(p=>p.type==='input_image').length,2)
assert(!openai.body.includes(token))

// Gemini generateContent with the key in a header, never the URL.
const gemini=AI.request('gemini','gemini-4-neon',photos,token)
assert.equal(gemini.url,'https://generativelanguage.googleapis.com/v1beta/models/gemini-4-neon:generateContent')
assert.equal(gemini.headers['x-goog-api-key'],token)
assert(!gemini.url.includes(token)&&!gemini.body.includes(token))
const body=JSON.parse(gemini.body)
assert.equal(body.contents[0].parts.filter(p=>p.inlineData).length,2)
assert.equal(body.generationConfig.responseMimeType,'application/json')

// Replies go through the same reader as facility files.
const text=JSON.stringify(output)
assert.equal(AI.text('openai',{output:[{type:'reasoning'},{type:'message',content:[{type:'output_text',text}]}]}),text)
assert.equal(AI.text('gemini',{candidates:[{content:{parts:[{text:'skip',thought:true},{text}]}}]}),text)
assert.deepEqual(F.parse(AI.draft(text)),fixture)
for(const bad of [undefined,'','{',JSON.stringify({...output,profile:[[1,1]]}),JSON.stringify([]),
 JSON.stringify({...output,stretch:{...fixture.stretch,baseMm:fixture.widthMm+100}}),'x'.repeat(F.maxBytes+1)])
 assert.throws(()=>AI.draft(bad))
for(const invalid of [{extend:'x'},{faces:{back:{...fixture.faces.right,bytes:'no'}}},{faces:{unknown:{}}}])
 assert.throws(()=>F.read({...fixture,...invalid}))
console.log('PASS · GPT/Gemini browser payloads, own-key headers, model names, schema and validation')
