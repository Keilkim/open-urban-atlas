// Personal facilities kept on this device, offered in every scene under
// "내 도면". Placing one copies it into the scene, so an exported scene
// still opens anywhere. Nothing here leaves the browser.
window.AtlasLibrary=(()=>{
'use strict'
const Facility=window.AtlasFacility
const limit=500
let connection
function database(){
 if(!connection)connection=new Promise((resolve,reject)=>{
  const request=indexedDB.open('open-urban-atlas-library',1)
  request.onupgradeneeded=()=>request.result.createObjectStore('facilities',{keyPath:'id'})
  request.onsuccess=()=>{
   const db=request.result
   db.onversionchange=()=>{db.close();connection=null}
   db.onclose=()=>{connection=null}
   resolve(db)
  }
  request.onerror=()=>reject(request.error)
 }).catch(error=>{connection=null;throw error})
 return connection
}
async function run(mode,task){
 const db=await database()
 return new Promise((resolve,reject)=>{
  const tx=db.transaction('facilities',mode)
  let result
  tx.oncomplete=()=>resolve(result())
  tx.onabort=tx.onerror=()=>reject(tx.error||new Error('내 도면 저장소를 열 수 없습니다.'))
  result=task(tx.objectStore('facilities'))
 })
}
// A content key, so saving the same facility twice keeps a single entry.
// Not a security boundary: file:// pages have no crypto.subtle.
function key(text){
 let a=0x811c9dc5,b=0x01000193^0x5bd1e995
 for(let i=0;i<text.length;i++){
  const c=text.charCodeAt(i)
  a=Math.imul(a^c,0x01000193)>>>0
  b=Math.imul(b^c,0x5bd1e995)>>>0
 }
 return a.toString(16).padStart(8,'0')+b.toString(16).padStart(8,'0')
}
function normalize(model){
 const clean=Facility.read(model)
 return {clean,text:JSON.stringify(clean)}
}
function id(model){return key(normalize(model).text)}
async function put(model){
 const {clean,text}=normalize(model),entry={id:key(text),model:clean,time:Date.now()}
 const rows=await list()
 if(!rows.some(row=>row.id===entry.id)&&rows.length>=limit)
  throw Error('이 기기의 내 도면이 '+limit+'개입니다. 사용하지 않는 도면을 먼저 삭제하세요.')
 await run('readwrite',store=>{store.put(entry);return ()=>entry.id})
 return entry
}
async function list(){
 const rows=await run('readonly',store=>{
  const read=store.getAll()
  return ()=>read.result
 })
 const valid=[]
 for(const row of rows){
  try{valid.push({id:row.id,model:Facility.read(row.model),time:row.time})}catch{}
 }
 return valid.sort((a,b)=>b.time-a.time)
}
function remove(entryId){
 return run('readwrite',store=>{store.delete(entryId);return ()=>true})
}
// A readable, unique file name for a copy in the linked folder.
function fileName(model){
 const {clean,text}=normalize(model)
 const label=clean.nameKo.replace(/[^\p{L}\p{N} _-]+/gu,'-').replace(/\s+/g,' ').trim().slice(0,40)||'facility'
 return label+'-'+key(text).slice(0,8)+'.facility.json'
}
return {put,list,remove,id,fileName,limit}
})()
