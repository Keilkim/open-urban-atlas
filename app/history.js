// Undo and redo stacks of compact scene snapshots. Large map scenes can be
// megabytes of JSON, so bound the stacks by size as well as by step count.
globalThis.AtlasHistory=(()=>{
'use strict'
const defaults={maxSteps:100,minSteps:20,maxChars:24_000_000}
const weight=entry=>typeof entry?.json==='string'?entry.json.length:0
function create(options={}){
 const limits={...defaults,...options}
 const past=[],future=[]
 let chars=0
 // Drop the oldest undo steps first. Always keep a minimum number of steps,
 // so a single large scene can still be undone a few times.
 function trim(){
  while(past.length>limits.maxSteps||past.length>limits.minSteps&&chars>limits.maxChars)chars-=weight(past.shift())
 }
 function push(entry){
  for(const old of future)chars-=weight(old)
  future.length=0
  past.push(entry)
  chars+=weight(entry)
  trim()
 }
 // Move one step back (undo) or forward (redo). The current state goes on the
 // opposite stack. Returns the snapshot to restore, or undefined.
 function step(undo,latest){
  const from=undo?past:future,to=undo?future:past
  if(!from.length)return
  const previous=from.pop()
  chars-=weight(previous)
  to.push(latest)
  chars+=weight(latest)
  if(!undo)trim()
  return previous
 }
 return {
  push,step,
  // A step that must not come back, after it was taken back.
  forget(){
   const entry=future.pop()
   if(entry)chars-=weight(entry)
  },
  canUndo:()=>past.length>0,
  canRedo:()=>future.length>0,
  size:()=>({undo:past.length,redo:future.length,chars}),
  clear(){past.length=0;future.length=0;chars=0}
 }
}
return {create,defaults}
})()
if(typeof module!=='undefined')module.exports=globalThis.AtlasHistory
