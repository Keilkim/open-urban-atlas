// One small record per draft for the list. Opening it reads the scene separately.
// The revision check and both updates share one transaction across all tabs.
window.AtlasDrafts=(()=>{
'use strict'
let connection
function id(){
 return Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')
}
function database(){
 if(!connection)connection=new Promise((resolve,reject)=>{
  const request=indexedDB.open('open-urban-atlas-drafts',1)
  request.onupgradeneeded=()=>{
   request.result.createObjectStore('list',{keyPath:'id'})
   request.result.createObjectStore('scenes')
  }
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
  const tx=db.transaction(['list','scenes'],mode)
  const list=tx.objectStore('list'),scenes=tx.objectStore('scenes')
  let result
  tx.oncomplete=()=>resolve(result())
  tx.onabort=()=>reject(tx.error||new Error('다른 탭에서 바뀐 작업이에요.'))
  result=task(list,scenes)
 })
}
function list(){
 return run('readonly',store=>{
  const read=store.getAll()
  return ()=>read.result.sort((a,b)=>b.time-a.time)
 })
}
function read(key){
 return run('readonly',(list,scenes)=>{
  const meta=list.get(key),body=scenes.get(key)
  return ()=>meta.result&&{meta:meta.result,text:body.result}
 })
}
function put(previous,details,text){
 return run('readwrite',(list,scenes)=>{
  const row={...details,rev:id(),id:id(),time:Date.now()}
  function save(){
   list.put(row)
   scenes.put(text,row.id)
  }
  // A duplicated or restored tab may have inherited the history entry.
  // Fork its next edit if another tab already advanced the draft.
  if(previous){
   const request=list.get(previous.id)
   request.onsuccess=()=>{
    if(request.result?.rev===previous.rev)row.id=previous.id
    save()
   }
  }else save()
  return ()=>row
 })
}
function remove(row){
 return run('readwrite',(list,scenes)=>{
  const request=list.get(row.id)
  request.onsuccess=()=>{
   if(request.result?.rev!==row.rev){list.transaction.abort();return}
   list.delete(row.id)
   scenes.delete(row.id)
  }
  return ()=>true
 })
}
return {id,list,read,put,remove}
})()
