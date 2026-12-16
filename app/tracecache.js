// Recovery for the personal file only. Keep a separate database from scene
// autosave. Only the bounded diagnostic timeline and redacted previews go here.
(function(root){
'use strict'
if(!root.AtlasDiagnostics)return
const trace=root.AtlasDiagnostics
const prefix='atlas-trace-',key=crypto.randomUUID(),ttl=86400000
const captureKey=prefix+'paused',cacheKey=prefix+'recovery',eraseKey=prefix+'erase'
let db,enabled=true,state='pending',generation=0,timer=0,dirty=false,writing=false,erasedAt=0
let notify=()=>{},lastWrite=0,savedFrames=new Set(),opening,opened
function stateIs(next){
 state=next
 notify()
}
function failed(){opened?.();stateIs('error')}
function transaction(mode,work){
 return new Promise((resolve,reject)=>{
  const tx=db.transaction(['runs','pictures'],mode)
  tx.onabort=()=>reject(tx.error)
  const value=work(tx.objectStore('runs'),tx.objectStore('pictures'))
  tx.oncomplete=()=>{
   try{resolve(value?.())}catch(error){reject(error)}
  }
 })
}
function remove(runs,pictures,id){
 runs.delete(id)
 pictures.delete(IDBKeyRange.bound([id,0],[id,Number.MAX_SAFE_INTEGER]))
}
function prune(runs,pictures){
 const req=runs.index('updated').openKeyCursor(null,'prev')
 let count=0
 req.onsuccess=()=>{
  const c=req.result
  if(!c)return
  if(++count>4||c.key<Math.max(Date.now()-ttl,erasedAt))remove(runs,pictures,c.primaryKey)
  c.continue()
 }
}
function connect(){
 opening=new Promise(resolve=>{opened=resolve})
 const request=indexedDB.open('open-urban-atlas-trace',1)
 request.onupgradeneeded=()=>{
  const runs=request.result.createObjectStore('runs',{keyPath:'id'})
  runs.createIndex('updated','updated')
  request.result.createObjectStore('pictures')
 }
 request.onerror=request.onblocked=failed
 request.onsuccess=async()=>{
  db=request.result
  db.onversionchange=()=>{db.close();db=null;failed()}
  db.onclose=()=>{db=null;failed()}
  try{
   await transaction('readwrite',prune)
   opened()
   if(enabled){
    stateIs('ready')
    flush()
   }else erase()
  }catch{failed()}
 }
}
function schedule(){
 if(!enabled||state==='error')return
 dirty=true
 if(state!=='pending')stateIs('pending')
 if(!db||writing||timer)return
 timer=setTimeout(flush,Math.max(0,350-(Date.now()-lastWrite)))
}
function flush(){
 clearTimeout(timer);timer=0
 if(!dirty||!db||writing||!enabled||state==='error')return
 dirty=false
 // A different tab can clear all records while this one has a write queued.
 try{if(Number(localStorage.getItem(eraseKey))>erasedAt)return}catch{failed();return}
 const report=trace.snapshot()
 // Reopening the editor without using it must not evict a previous run.
 if(!report.events.some(e=>e.type!=='start')){stateIs('ready');return}
 const rev=generation,ids=new Set()
 const fresh=[]
 report.frames=report.frames.map(({image,...f})=>{
  const id=f.event*2+Number(f.phase==='after')
  ids.add(id)
  if(!savedFrames.has(id))fresh.push([id,image])
  return f
 })
 writing=true
 lastWrite=Date.now()
 transaction('readwrite',(runs,pictures)=>{
  for(const [id,image] of fresh)pictures.put(image,[key,id])
  for(const id of savedFrames)if(!ids.has(id))pictures.delete([key,id])
  runs.put({id:key,updated:Date.now(),report})
  prune(runs,pictures)
 }).then(()=>{
  if(rev!==generation)return
  savedFrames=ids
  if(!dirty)stateIs('saved')
 }).catch(()=>{if(rev===generation)failed()}).finally(()=>{
  writing=false
  if(dirty)schedule()
 })
}
async function previous(){
 await opening
 if(!db||!enabled)return []
 const rev=generation
 try{
  const reports=await transaction('readonly',(runs,pictures)=>{
   const rows=runs.getAll(),images=pictures.getAll(),keys=pictures.getAllKeys()
   return ()=>{
    const index=new Map(keys.result.map(([id,n],i)=>[id+'-'+n,images.result[i]]))
    return rows.result.filter(r=>r.id!==key&&r.updated>=Math.max(Date.now()-ttl,erasedAt))
     .sort((a,b)=>b.updated-a.updated).slice(0,3).map(({id,report})=>{
      report.frames=report.frames.filter(f=>{
       f.image=index.get(id+'-'+(f.event*2+Number(f.phase==='after')))
       return typeof f.image==='string'&&f.image.startsWith('data:image/jpeg;base64,')
      })
      return {id,report}
     })
   }
  })
  return rev===generation?reports:[]
 }catch{failed();return []}
}
async function erase(){
 clearTimeout(timer);timer=0;dirty=false
 const rev=++generation
 savedFrames.clear()
 if(!db){if(state!=='error'&&!enabled)stateIs('off');return}
 try{
  await transaction('readwrite',(runs,pictures)=>{runs.clear();pictures.clear()})
  if(generation===rev)stateIs(!enabled?'off':dirty||writing?'pending':'ready')
 }catch{failed()}
}
function setEnabled(on){
 enabled=on
 try{localStorage.setItem(cacheKey,on?'on':'off')}catch{if(!on)erase();failed();return}
 if(!on){erase();return}
 if(!db){try{connect()}catch{failed()}}
 else stateIs('ready')
 schedule()
}
function pause(on){
 trace.pause(on)
 try{localStorage.setItem(captureKey,on?'yes':'no')}catch{failed()}
 if(on)flush()
}
function clear(){
 // Reload can abort an in-flight IndexedDB transaction. Save the erasure
 // cutoff synchronously so the next open still purges those records.
 erasedAt=Date.now()
 try{localStorage.setItem(eraseKey,String(erasedAt))}catch{failed()}
 erase()
}
root.addEventListener('storage',e=>{
 if(e.key===captureKey)trace.pause(e.newValue==='yes')
 if(e.key===cacheKey){
  enabled=e.newValue!=='off'
  if(enabled){stateIs('ready');schedule()}
  else erase()
 }
 if(e.key===eraseKey){
  erasedAt=Number(e.newValue)||0
  // The tab initiating the erase cleared the database. Other tabs must
  // forget their own stale cache without deleting new records written since.
  notify('erase')
  trace.clear()
  clearTimeout(timer);timer=0;dirty=false
  generation++
  savedFrames.clear()
  if(state!=='error')stateIs(enabled?'ready':'off')
 }
})
root.addEventListener('pagehide',flush)
document.addEventListener('visibilitychange',()=>{if(document.hidden)flush()})
root.AtlasTraceCache={previous,schedule,clear,setEnabled,pause,
 get enabled(){return enabled},get state(){return state},
 subscribe(fn){notify=fn}}
try{
 erasedAt=Number(localStorage.getItem(eraseKey))||0
 if(localStorage.getItem(captureKey)==='yes')trace.pause(true)
 enabled=localStorage.getItem(cacheKey)!=='off'
 connect()
}catch{failed()}
})(globalThis)
