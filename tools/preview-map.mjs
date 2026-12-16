// Same-origin preview for the production map function and the built editor.
// Only the hashed web assets are public. Source files and other APIs stay local.
import {createServer} from 'node:http'
import {readFileSync,lstatSync} from 'node:fs'
import map from '../api/map.mjs'

const site=new URL('../dist/',import.meta.url)
const config=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8'))
const headers=config.headers.find(h=>h.source==='/(.*)').headers
const types={html:'text/html',css:'text/css',js:'application/javascript',json:'application/json'}
const host='127.0.0.1',port=Number(process.env.PORT||18731)
if(!lstatSync(site).isDirectory()||!lstatSync(new URL('static/',site)).isDirectory())
 throw Error('웹 빌드를 먼저 실행하세요.')

const server=createServer(async(req,res)=>{
 const origin='http://'+host+':'+server.address().port
 if('http://'+req.headers.host!==origin){res.writeHead(403).end();return}
 for(const {key,value} of headers)res.setHeader(key,value)
 try{
  const path=req.url.split('?')[0]
  if(path==='/api/map'&&req.method==='POST'){
   const ctrl=new AbortController()
   res.on('close',()=>{if(!res.writableEnded)ctrl.abort()})
   const response=await map.fetch(new Request(origin+path,{method:'POST',headers:req.headers,
    body:req,duplex:'half',signal:ctrl.signal}))
   res.writeHead(response.status,Object.fromEntries(response.headers))
   res.end(Buffer.from(await response.arrayBuffer()))
   return
  }
  if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405).end();return}
  const name=path==='/'?'index.html':path.slice(1)
  if(name!=='index.html'&&!/^static\/[a-f0-9]{24}\.(css|js|json)$/.test(name))throw Error()
  const file=new URL(name,site)
  if(!lstatSync(file).isFile())throw Error()
  const data=readFileSync(file)
  res.writeHead(200,{'Content-Type':types[name.split('.').at(-1)]+'; charset=utf-8',
   'Content-Length':data.length,'Cache-Control':name==='index.html'?'no-cache':'max-age=3600'})
  res.end(req.method==='HEAD'?undefined:data)
 }catch{if(!res.headersSent)res.writeHead(404);res.end()}
})
server.listen(port,host,()=>console.log('지도 편집기 http://'+host+':'+server.address().port+'/#map'))
