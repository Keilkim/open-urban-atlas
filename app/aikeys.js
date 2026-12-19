// Bring-your-own-key storage for photo analysis. Keys stay in this browser:
// in memory and this tab's session by default, or this device's local
// storage only when the person chooses to remember them. Never in a scene,
// a folder or a request to this site.
window.AtlasAiKeys=(()=>{
'use strict'
const prefix='atlas.ai.',settingsKey='atlas.ai.settings'
const memory=new Map()
const attempt=(fn,fallback=null)=>{try{return fn()}catch{return fallback}}
const slot=provider=>prefix+provider
function get(provider){
 return memory.get(provider)||attempt(()=>sessionStorage.getItem(slot(provider)))||
  attempt(()=>localStorage.getItem(slot(provider)))||''
}
function remembered(provider){return !!attempt(()=>localStorage.getItem(slot(provider)))}
function forget(provider){
 memory.delete(provider)
 attempt(()=>sessionStorage.removeItem(slot(provider)))
 attempt(()=>localStorage.removeItem(slot(provider)))
}
// Returns false if the browser refused to keep it beyond this page.
function put(provider,token,remember){
 forget(provider)
 memory.set(provider,token)
 attempt(()=>sessionStorage.setItem(slot(provider),token))
 return remember?attempt(()=>{localStorage.setItem(slot(provider),token);return true},false):true
}
function remember(provider,keep){
 const token=get(provider)
 if(!token)return false
 if(!keep){attempt(()=>localStorage.removeItem(slot(provider)));return true}
 return attempt(()=>{localStorage.setItem(slot(provider),token);return true},false)
}
// The chosen provider and model names are not secret.
function settings(next){
 if(next)attempt(()=>localStorage.setItem(settingsKey,JSON.stringify(next)))
 const saved=attempt(()=>JSON.parse(localStorage.getItem(settingsKey)||'{}'),{})
 return saved&&typeof saved==='object'&&!Array.isArray(saved)?saved:{}
}
return {get,put,forget,remember,remembered,settings}
})()
