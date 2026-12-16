// Vercel Node function. Only a reviewed facility definition can enter a scene.
import {timingSafeEqual,createHash} from 'node:crypto'
import '../app/extrude.js'
import '../app/facility.js'

const F=globalThis.AtlasFacility
const sides={front:'정면',...F.faces}
const object=properties=>({type:'object',properties,required:Object.keys(properties),additionalProperties:false})
const array=items=>({type:'array',items})
const optional=spec=>({anyOf:[spec,{type:'null'}]})
const number={type:'number'},integer={type:'integer'},string={type:'string'}
const points=array(array(number))
const surface={color:string,details:array(object({x:number,y:number,w:number,h:number,color:string}))}
const schema=object({
 nameKo:string,widthMm:integer,heightMm:integer,depthMm:integer,profile:points,...surface,
 faces:object(Object.fromEntries(Object.keys(F.faces).map(name=>[name,optional(object(surface))]))),
 lights:points,extend:{type:'string',enum:['both','left','right']},
 stretch:optional(object({axis:{type:'string',enum:['x','y']},startMm:integer,endMm:integer,baseMm:integer}))
})
const reply=(status,data)=>Response.json(data,{status,headers:{'Cache-Control':'private, no-store'}})
const error=(status,message)=>reply(status,{message})
const digest=text=>createHash('sha256').update(text).digest()
const maxBody=3_800_000
async function readJson(source,limit){
 if(Number(source.headers.get('content-length'))>limit)throw RangeError()
 const reader=source.body.getReader(),chunks=[]
 let n=0
 for(;;){
  const {done,value}=await reader.read()
  if(done)break
  n+=value.byteLength
  if(n>limit){await reader.cancel();throw RangeError()}
  chunks.push(value)
 }
 return JSON.parse(Buffer.concat(chunks).toString('utf8'))
}
// The client re-encodes each thumbnail as a JPEG, stripping filenames and EXIF.
function validPhotos(photos){
 if(!Array.isArray(photos)||photos.length<1||photos.length>5||
   photos[0]?.face!=='front'||new Set(photos.map(p=>p?.face)).size!==photos.length)return false
 return photos.every(p=>{
  if(typeof p?.face!=='string'||!Object.hasOwn(sides,p.face)||typeof p.data!=='string'||
     p.data.length>740000||!p.data.startsWith('/9j/')||p.data.length%4||!/^[a-z0-9+/]+=*$/i.test(p.data))return false
  const bytes=Buffer.from(p.data,'base64')
  return bytes.length>=32&&bytes.at(-2)===255&&bytes.at(-1)===217
 })
}
function upstream(model,key,gemini,photos){
 const prompt=F.prompt(true)
 if(gemini){
  const parts=[{text:prompt},...photos.flatMap(p=>[
   {text:sides[p.face]},{inlineData:{mimeType:'image/jpeg',data:p.data}}
  ])]
  return {
   url:'https://generativelanguage.googleapis.com/v1beta/models/'+model+':generateContent',
   headers:{'x-goog-api-key':key},
   body:{contents:[{role:'user',parts}],generationConfig:{maxOutputTokens:6500,
    responseMimeType:'application/json',responseJsonSchema:schema}},
   result:data=>data.candidates?.[0]?.content?.parts?.filter(p=>!p.thought).map(p=>p.text).join('')
  }
 }
 const content=[{type:'input_text',text:prompt},...photos.flatMap(p=>[
  {type:'input_text',text:sides[p.face]},{type:'input_image',image_url:'data:image/jpeg;base64,'+p.data}
 ])]
 return {
  url:'https://api.openai.com/v1/responses',headers:{authorization:'Bearer '+key},
  body:{model,store:false,max_output_tokens:6500,input:[{role:'user',content}],
   text:{format:{type:'json_schema',name:'atlas_facility',strict:true,schema}}},
  result:data=>data.output?.find(o=>o.type==='message')?.content?.find(c=>c.type==='output_text')?.text
 }
}
function validateDraft(text){
 if(typeof text!=='string'||Buffer.byteLength(text)>F.maxBytes)throw Error()
 const drawing=JSON.parse(text)
 if(drawing.stretch===null)delete drawing.stretch
 for(const name of Object.keys(F.faces))if(drawing.faces?.[name]===null)delete drawing.faces[name]
 const draft=F.parse(JSON.stringify({format:F.format,schemaVersion:1,drawing}))
 if(draft.stretch&&draft.stretch.baseMm!==draft[F.axisKey(draft.stretch.axis)])throw Error()
 globalThis.AtlasExtrude.mesh(draft)
 return {format:F.format,schemaVersion:1,drawing:draft}
}
// A small burst limit per warm instance complements deployment-level quotas.
let windowStart=0,calls=0
export default {
 async fetch(request){
  const model=process.env.AI_MODEL?.trim()||'gpt-5.4-mini'
  const gemini=model.startsWith('gemini-')
  const key=process.env.AI_API_KEY?.trim()||(gemini?process.env.GEMINI_API_KEY:process.env.OPENAI_API_KEY)?.trim()
  const code=process.env.AI_ACCESS_CODE?.trim()
  const configured=!!key&&/^(gpt-|gemini-)[a-zA-Z0-9._-]{1,80}$/.test(model)
  if(request.method==='GET')return reply(200,{configured,provider:gemini?'Google Gemini':'OpenAI GPT',locked:!!code})
  if(request.method!=='POST')return error(405,'지원하지 않는 요청입니다.')
  if(!configured)return error(503,'관리자가 AI 모델과 키를 설정한 뒤 사용할 수 있어요.')
  const h=request.headers
  if(h.get('origin')!==new URL(request.url).origin||h.get('x-atlas-request')!=='facility')
   return error(403,'편집기에서 다시 시도하세요.')
  if(code&&!timingSafeEqual(digest(encodeURIComponent(code)),digest(h.get('x-atlas-code')||'')))
   return error(401,'AI 이용 코드를 확인하세요.')
  if(!/^application\/json(?:\s*;|$)/i.test(h.get('content-type')||''))return error(415,'사진 형식을 확인하세요.')
  let body
  try{body=await readJson(request,maxBody)}
  catch(e){return e instanceof RangeError?error(413,'사진 용량을 줄여 주세요.'):error(400,'요청을 읽을 수 없습니다.')}
  if(!validPhotos(body?.photos))return error(400,'정면부터 면별 사진을 한 장씩 선택하세요.')
  if(Date.now()-windowStart>=60000){windowStart=Date.now();calls=0}
  if(++calls>20)return error(429,'분석 요청이 많습니다. 잠시 후 다시 시도하세요.')
  const client=upstream(model,key,gemini,body.photos)
  const signal=AbortSignal.any([request.signal,AbortSignal.timeout(52000)])
  try{
   const response=await globalThis.fetch(client.url,{method:'POST',redirect:'error',signal,
    headers:{'Content-Type':'application/json',...client.headers},body:JSON.stringify(client.body)})
   if(response.status===429)return error(429,'AI 사용량 한도에 도달했어요. 잠시 후 다시 시도하세요.')
   if(!response.ok)return error(502,'AI 요청이 거절됐어요. 서버의 모델명과 키, 사진 입력 지원 여부를 확인하세요.')
   const data=await readJson(response,512000)
   try{return reply(200,validateDraft(client.result(data)))}
   catch{return error(422,'도면의 윤곽이나 치수를 확인할 수 없어요. 더 선명한 정면 사진을 쓰거나 직접 윤곽을 따세요.')}
  }catch{
   return signal.aborted?error(504,'사진 분석 시간이 초과됐어요.'):error(502,'AI 서비스에 연결할 수 없어요.')
  }
 }
}
