// Each editing session owns a new file. Never derive a path from imported JSON.
globalThis.AtlasFolder=(()=>{
'use strict'
function supported(){
 return globalThis.isSecureContext===true&&typeof globalThis.showDirectoryPicker==='function'
}
async function pick(){
 if(!supported())throw new DOMException('이 브라우저에서는 폴더를 선택할 수 없습니다.','NotSupportedError')
 // Invoke directly during the button click, before any asynchronous work.
 return globalThis.showDirectoryPicker({id:'urban-atlas',mode:'readwrite'})
}
function filename(){
 const now=new Date(),pad=n=>String(n).padStart(2,'0')
 const date=now.getFullYear()+pad(now.getMonth()+1)+pad(now.getDate())
 const time=pad(now.getHours())+pad(now.getMinutes())+pad(now.getSeconds())
 const id=Array.from(crypto.getRandomValues(new Uint8Array(16)),v=>v.toString(16).padStart(2,'0')).join('')
 return 'urban-atlas-'+date+'-'+time+'-'+id+'.json'
}
function conflict(){
 return new DOMException('같은 이름의 파일이 있거나 다른 곳에서 파일을 변경했습니다.','InvalidModificationError')
}
function create(directory,{diagnostics=false}={}){
 const name=diagnostics?filename().replace('urban-atlas-','atlas-trace-'):filename()
 let file,previous='',size=0,tail=Promise.resolve()
 async function fresh(){
  // create:true can silently return an existing file, even an empty one.
  try{
   await directory.getFileHandle(name)
   throw conflict()
  }catch(error){
   if(error.name!=='NotFoundError')throw error
  }
  return directory.getFileHandle(name,{create:true})
 }
 async function verify(){
  const current=await directory.getFileHandle(name)
  if(file.isSameEntry&&!await file.isSameEntry(current))throw conflict()
  const saved=await current.getFile()
  if(saved.size!==size||await saved.text()!==previous)throw conflict()
 }
 async function commit(text){
  if(typeof text!=='string'||!text.length)throw new TypeError('저장할 장면이 없습니다.')
  file??=await fresh()
  await verify()
  const stream=await file.createWritable({mode:'exclusive'})
  try{
   await stream.write(text)
   // Writes are staged until close. Recheck just before committing in
   // case an external application edited the file during the write.
   await verify()
   await stream.close()
  }catch(error){
   try{await stream.abort()}catch{} // An errored stream may already be closed.
   throw error
  }
  previous=text
  size=new Blob([text]).size
 }
 function write(text){
  // Retain failures in the queue. A lost grant, missing file, conflict or
  // failed swap must stop queued writes until the user picks a fresh file.
  tail=tail.then(()=>{
   const locks=globalThis.navigator?.locks
   return !file&&locks?locks.request('atlas:'+name,()=>commit(text)):commit(text)
  })
  return tail
 }
 // Keep a copy of a personal facility in facilities/ beside the scene files.
 // The name carries a content key, so an existing file already holds it.
 async function facility(fileName,text){
  if(typeof fileName!=='string'||!/^[^\\/:*?"<>|\x00-\x1f]{1,80}\.facility\.json$/u.test(fileName)||fileName.startsWith('.'))
   throw new TypeError('시설물 파일 이름을 확인하세요.')
  const folder=await directory.getDirectoryHandle('facilities',{create:true})
  try{
   await folder.getFileHandle(fileName)
   return false
  }catch(error){
   if(error.name!=='NotFoundError')throw error
  }
  const handle=await folder.getFileHandle(fileName,{create:true})
  const stream=await handle.createWritable()
  try{
   await stream.write(text)
   await stream.close()
  }catch(error){
   try{await stream.abort()}catch{}
   throw error
  }
  return true
 }
 return {name,folder:directory.name,write,facility}
}
return {supported,pick,create}
})()
