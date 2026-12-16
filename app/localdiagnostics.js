// Source checkout only. Creating the untracked marker beside index.html opts
// this directory into personal diagnostics. Both builders omit this loader.
(function(root){
'use strict'
if(location.protocol!=='file:'||root.top!==root)return
// File URLs cannot fetch sibling files. The marker is inert plain text
// and its contents are never read or executed. Absence is normal.
const marker=document.createElement('object')
marker.type='text/plain'
marker.data='.atlas-diagnostics-enabled.txt'
marker.style.cssText='position:fixed;width:1px;height:1px;visibility:hidden;pointer-events:none'
marker.setAttribute('aria-hidden','true')
let provider
const pending={connect(fn){provider=fn},edit(){},block(){}}
root.AtlasDiagnostics=pending
marker.onerror=()=>{
 marker.remove()
 if(root.AtlasDiagnostics===pending)delete root.AtlasDiagnostics
}
marker.onload=()=>{
 marker.remove()
 const style=document.createElement('link')
 style.rel='stylesheet'
 style.href='app/tracepanel.css'
 document.head.append(style)
 for(const name of ['traceframe','tracechecks','traceevents','tracecache','tracepanel']){
  const script=document.createElement('script')
  script.async=false
  script.src='app/'+name+'.js'
  if(name==='traceevents')script.onload=()=>{
   if(provider)root.AtlasDiagnostics.connect(provider)
  }
  if(name==='tracepanel')script.onload=()=>{
   if(document.getElementById('traceBadge'))document.title='Open Urban Atlas · 개인 진단용'
  }
  document.body.append(script)
 }
}
document.body.append(marker)
})(globalThis)
