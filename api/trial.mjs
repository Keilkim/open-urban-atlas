// Optional, operator-funded photo analysis. Never fall back to an instance-local
// quota: function instances can restart or handle concurrent requests.
import {createHmac, randomUUID} from 'node:crypto'
import {isIP} from 'node:net'
import '../app/extrude.js'
import '../app/facility.js'

const AI=globalThis.AtlasFacility.ai
const cookieName='__Host-atlas-trial'
const dayMs=86400000,offset=9*3600000
const maxBody=3750000
const reply=(state,status=200,headers={})=>Response.json({state},{status,headers:{
 'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff',...headers}})
function settings(){
 const {ATLAS_TRIAL_OPENAI_KEY:key,ATLAS_TRIAL_SECRET:secret,ATLAS_TRIAL_DAILY_LIMIT:limit,
  UPSTASH_REDIS_REST_URL:url,UPSTASH_REDIS_REST_TOKEN:token}=process.env
 if(!/^[1-9]\d{0,3}$/.test(limit||'')||!/^[\x21-\x7e]{8,300}$/.test(key||'')||!token||!secret||secret.length<32||
    !/^https:\/\/[a-z0-9-]+\.upstash\.io\/?$/i.test(url||''))return null
 return {key,secret,limit,url,token}
}
async function read(request){
 if(!request.body||Number(request.headers.get('content-length'))>maxBody)return null
 let size=0
 const chunks=[]
 for await(const part of request.body){
  size+=part.byteLength
  if(size>maxBody)return null
  chunks.push(part)
 }
 return JSON.parse(Buffer.concat(chunks).toString())
}
// All keys share one daily slot. Status checks do not reserve a turn. A
// provider failure returns the browser's turn but still counts against both
// abuse and operator spend limits.
const quota=`
 if redis.call('EXISTS',KEYS[1])==1 then return 'used' end
 if tonumber(redis.call('GET',KEYS[2]) or 0)>=5 then return 'network' end
 if tonumber(redis.call('GET',KEYS[3]) or 0)>=tonumber(ARGV[1]) then return 'full' end
 if ARGV[2]=='reserve' then
  redis.call('SET',KEYS[1],1,'EXAT',ARGV[3])
  for i=2,3 do
   redis.call('INCR',KEYS[i])
   redis.call('EXPIREAT',KEYS[i],ARGV[3])
  end
 end
 return 'available'`
async function redis(config,command){
 const result=await fetch(config.url,{method:'POST',redirect:'error',signal:AbortSignal.timeout(3000),
  headers:{authorization:'Bearer '+config.token,'Content-Type':'application/json'},
  body:JSON.stringify(command)})
 if(!result.ok)throw Error()
 const value=await result.json()
 if(value.error||value.result==null)throw Error()
 return value.result
}
// Group IPv6 privacy addresses by /64. Normalize IPv4-mapped addresses
// (whether written in dotted or hex form) to the same key as native IPv4.
function network(ip){
 const version=isIP(ip||'')
 if(version===4)return ip
 if(version!==6||ip.includes('%'))return null
 const [left,right]=ip.replace(/(\d+)\.(\d+)\.(\d+)\.(\d+)$/u,(_,a,b,c,d)=>
  (a*256+Number(b)).toString(16)+':'+(c*256+Number(d)).toString(16)).split('::')
 const head=left?left.split(':'):[],tail=right?right.split(':'):[]
 const words=[...head,...Array(8-head.length-tail.length).fill('0'),...tail].map(n=>parseInt(n,16))
 if(words.slice(0,5).every(n=>n===0)&&words[5]===65535)
  return [words[6]>>8,words[6]&255,words[7]>>8,words[7]&255].join('.')
 return words.slice(0,4).map(n=>n.toString(16)).join(':')+'::/64'
}
function identity(h,config){
 const ip=network(h.get('x-vercel-forwarded-for'))
 if(!ip)return null
 const now=Date.now(),day=Math.floor((now+offset)/dayMs)
 const expiry=((day+1)*dayMs-offset)/1000
 const hash=text=>createHmac('sha256',config.secret).update(day+':'+text).digest('hex')
 const session=h.get('cookie')?.split(/;\s*/).find(v=>v.startsWith(cookieName+'='))?.slice(cookieName.length+1)
 const known=/^[0-9a-f]{64}$/.test(session||'')
 const id=known?session:hash(randomUUID())
 const prefix='atlas:{trial-'+day+'}:'
 return {known,expiry,keys:[prefix+hash('browser:'+id),prefix+hash('network:'+ip),prefix+'total'],
  cookie:cookieName+'='+id+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+Math.ceil(expiry-now/1000)}
}
// Only JPEGs with a bounded frame and no EXIF/comments are expected from
// canvas.toDataURL. The provider does the actual image decoding.
function jpeg(data){
 if(typeof data!=='string'||data.length>740000)return false
 const bytes=Buffer.from(data,'base64')
 if(bytes.length<16||bytes.toString('base64')!==data||bytes.readUInt16BE(0)!==0xffd8||
    bytes.readUInt16BE(bytes.length-2)!==0xffd9)return false
 let frame=false
 for(let pos=2;pos+4<bytes.length;){
  const marker=bytes.readUInt16BE(pos),size=bytes.readUInt16BE(pos+2)
  if(size<2||pos+size+2>=bytes.length)return false
  if(marker===0xffda)return frame
  if(marker===0xffc0||marker===0xffc2){
   if(frame||size<8)return false
   const width=bytes.readUInt16BE(pos+7),height=bytes.readUInt16BE(pos+5)
   if(!width||width>512||!height||height>512)return false
   frame=true
  }else if(![0xffe0,0xffe2,0xffdb,0xffc4,0xffdd].includes(marker))return false
  pos+=size+2
 }
 return false
}
function prepare(input,config){
 if(!input||input.action!=='analyze'||Object.keys(input).some(k=>!['action','photos','subject'].includes(k)))return
 const {photos,subject}=input
 // The client sends only re-encoded thumbnails and one of three preset
 // subjects. No arbitrary URL, prompt, API key, model or provider is accepted.
 if(!Array.isArray(photos)||photos.length>5||!photos.every(p=>p&&Object.keys(p).length===2&&jpeg(p.data)))return
 return AI.request('openai','',photos,config.key,subject)
}
export default {
 async fetch(request){
  const h=request.headers
  if(request.method!=='POST')return reply('method',405,{Allow:'POST'})
  if(h.get('origin')!==new URL(request.url).origin||h.get('x-atlas-request')!=='trial'||
     h.has('sec-fetch-site')&&h.get('sec-fetch-site')!=='same-origin')return reply('origin',403)
  if(!/^application\/json(?:\s*;|$)/i.test(h.get('content-type')||''))return reply('invalid',415)
  const config=settings()
  const user=config&&identity(h,config)
  if(!user)return reply('disabled')
  let input,call
  try{
   input=await read(request)
   if(input?.action!=='status'||Object.keys(input).length!==1){
    if(!user.known)return reply('cookie',403)
    call=prepare(input,config)
    if(!call)return reply('invalid',400)
   }
  }catch{return reply('invalid',400)}
  let state
  try{
   request.signal.throwIfAborted()
   state=await redis(config,['EVAL',quota,3,...user.keys,config.limit,call?'reserve':'check',user.expiry])
   if(!['used','full','network','available'].includes(state))throw Error()
  }catch{return reply('unavailable',503)}
  if(!call)return reply(state,200,user.known?{}:{'Set-Cookie':user.cookie})
  if(state!=='available')return reply(state,429)
  try{
   const signal=AbortSignal.any([request.signal,AbortSignal.timeout(46000)])
   const result=await fetch(call.url,{method:'POST',redirect:'error',signal,headers:call.headers,body:call.body})
   if(!result.ok)throw Error()
   const file=AI.draft(AI.text('openai',await result.json()))
   return new Response(file,{headers:{'Content-Type':'application/json','Cache-Control':'private, no-store',
    'X-Content-Type-Options':'nosniff'}})
  }catch{
   try{await redis(config,['DEL',user.keys[0]])}catch{return reply('unavailable',503)}
   return reply('failed',502)
  }
 }
}
