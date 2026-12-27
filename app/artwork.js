// Web builds map each catalogue code to a content-addressed file. In the
// local editors the same views are already in memory, so drawing stays synchronous.
window.AtlasArtwork=(()=>{
 'use strict'
 const files=window.AtlasArtFiles
 const waiting=new Map(),failed=new Set(),urls=new Map()
 const notice=document.getElementById('artIssue')
 let arrived=()=>{}
 function status(){
  notice.hidden=!failed.size
  document.documentElement.toggleAttribute('data-art-loading',waiting.size>failed.size)
 }
 function install(data,file){
  for(const [code,row] of Object.entries(data)){
   if(!Object.hasOwn(files,code)||files[code]!==file)throw Error('Unexpected artwork')
   for(const angle of [45,135,225,315])
    if(typeof row.views?.[angle]!=='string'||typeof row.outlines?.[angle]!=='string')throw Error('Incomplete artwork')
  }
  for(const [code,url] of Object.entries(files))if(url===file&&!Object.hasOwn(data,code))throw Error('Missing artwork')
  for(const [code,row] of Object.entries(data)){
   window.VIEWS[code]=row.views
   window.OUTLINES[code]=row.outlines
   window.INNER_EDGES[code]=row.edges
  }
 }
 // A line that breaks once is nothing to tell a person about. Ask twice more,
 // a little later each time, and only then show the notice.
 const again=[400,1600]
 async function load(file,tries=0){
  const listeners=waiting.get(file)
  failed.delete(file)
  status()
  try{
   // These responses contain SVG markup. Only install the exact bytes
   // committed to the web bundle, even after a cache or deployment change.
   const integrity=window.AtlasArtIntegrity?.[file]
   if(!integrity)throw Error('Missing artwork fingerprint')
   const response=await fetch(file,{integrity,credentials:'omit',mode:'same-origin',redirect:'error'})
   if(!response.ok)throw Error(String(response.status))
   install(await response.json(),file)
  }catch{
   if(tries<again.length){setTimeout(load,again[tries],file,tries+1);return}
   failed.add(file)
   status()
   return
  }
  waiting.delete(file)
  status()
  for(const [node,draw] of listeners)if(node.isConnected)draw()
  arrived()
 }
 function bind(node,code,draw){
  if(!files?.[code]||window.VIEWS[code]){draw();return}
  const file=files[code]
  const first=!waiting.has(file)
  if(first)waiting.set(file,new Map())
  const listeners=waiting.get(file)
  // Retain only the latest definitions across repeated scene or style changes.
  for(const owner of listeners.keys())if(!owner.isConnected)listeners.delete(owner)
  node.setAttribute('data-art-pending',code)
  listeners.set(node,()=>{draw();node.removeAttribute('data-art-pending')})
  if(first)load(file)
 }
 function original(code,angle){
  if(!files)return window.ATLAS.items[code].views[angle].url
  const key=code+'-'+angle
  if(!urls.has(key)){
   const box=window.ATLAS.items[code].views[angle].bounds.join(' ')
   const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+box+'">'+window.VIEWS[code][angle]+'</svg>'
   urls.set(key,URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'})))
  }
  return urls.get(key)
 }
 function retry(){for(const file of Array.from(failed))load(file)}
 if(files){
  document.getElementById('retryArt').onclick=retry
  window.addEventListener('online',retry)
 }
 // The light has to see a picture before it can colour and shade it.
 return {bind,original,retry,lazy:!!files,onarrive(work){arrived=work}}
})()
