// Canonical geometry for scenes, individual facility files and owner review.
// Shared by Node and the browser. This module never reads files or the DOM.
globalThis.AtlasFacility=(()=>{
'use strict'
const E=globalThis.AtlasExtrude
const copy=value=>JSON.parse(JSON.stringify(value))
const step=100,max=120000,maxLights=12
const dimensions={widthMm:'Width',heightMm:'Height',depthMm:'Depth'}
const axisKey=a=>a==='x'?'widthMm':'heightMm'
const isSize=n=>Number.isInteger(n)&&n>=step&&n<=max&&n%step===0
function minSize(o,key){
 const s=o.stretch
 return s&&axisKey(s.axis)===key?s.startMm+s.baseMm-s.endMm+step:step
}
function check(ok){
 if(!ok)throw Error('내 도면의 윤곽, 색상 또는 치수를 확인하세요.')
}
function sizes(o,params=o){
 const out={}
 for(const key of Object.keys(dimensions)){
  check(isSize(params[key])&&params[key]>=minSize(o,key))
  out[key]=params[key]
 }
 return out
}
// Light anchors live on the original front outline, before stretch and resize.
// The outline can be concave. Its edges are valid places to hang a lamp.
function onFace(profile,[x,y]){
 if(!Number.isFinite(x)||!Number.isFinite(y)||x<0||x>1||y<0||y>1)return false
 let inside=false
 for(let i=0;i<profile.length;i++){
  const [a,b]=profile[i],[u,v]=profile[(i+1)%profile.length]
  const dx=u-a,dy=v-b
  const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy)))
  if(Math.hypot(x-a-dx*t,y-b-dy*t)<1e-8)return true
  if((b>y)!==(v>y)&&x<a+dx*(y-b)/dy)inside=!inside
 }
 return inside
}
function read(raw){
 check(raw&&typeof raw.nameKo==='string'&&raw.nameKo.trim()&&raw.nameKo.length<=40&&
  !/[\u0000-\u001f\ufffe\uffff]/.test(raw.nameKo)&&E.valid(raw.profile))
 check(Array.isArray(raw.details)&&raw.details.length<=48)
 const hex=value=>{
  check(typeof value==='string'&&/^#[0-9a-f]{6}$/i.test(value))
  return value.toLowerCase()
 }
 const details=raw.details.map(d=>{
  check(d&&[d.x,d.y,d.w,d.h].every(Number.isFinite)&&d.x>=0&&d.y>=0&&d.w>0&&d.h>0&&
        d.x+d.w<=1.000001&&d.y+d.h<=1.000001)
  return {x:d.x,y:d.y,w:d.w,h:d.h,color:hex(d.color)}
 })
 const o={nameKo:raw.nameKo.trim(),profile:copy(raw.profile),color:hex(raw.color),details}
 if(raw.hideDetails===true)o.hideDetails=true
 if(Object.hasOwn(raw,'lights')){
  check(Array.isArray(raw.lights)&&raw.lights.length<=maxLights)
  const seen=new Set()
  for(const p of raw.lights){
   check(Array.isArray(p)&&p.length===2&&onFace(o.profile,p)&&!seen.has(p.join()))
   seen.add(p.join())
  }
  if(raw.lights.length)o.lights=copy(raw.lights)
 }
 if(raw.stretch){
  const {axis,startMm,endMm,baseMm}=raw.stretch
  check(['x','y'].includes(axis)&&isSize(baseMm)&&isSize(endMm)&&endMm<=baseMm&&
        (startMm===0||isSize(startMm))&&startMm<endMm)
  o.stretch={axis,startMm,endMm,baseMm}
 }
 return Object.assign(o,sizes(o,raw))
}
function library(raw){
 check(raw&&typeof raw==='object'&&!Array.isArray(raw)&&Object.keys(raw).length<=250)
 const out={}
 for(const [code,d] of Object.entries(raw)){
  check(/^drawing\.[1-9]\d{0,5}$/.test(code))
  out[code]=read(d)
 }
 return out
}

const format='open-urban-atlas.facility',maxBytes=65536
function serialize(model){
 return JSON.stringify({format,schemaVersion:1,drawing:read(model)},null,2)+'\n'
}
function fields(value,keys){
 check(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>keys.includes(k)))
}
function parse(text){
 if(typeof text!=='string'||new TextEncoder().encode(text).length>maxBytes)
  throw Error('시설물 파일은 64 KB까지 열 수 있습니다.')
 let file
 try{file=JSON.parse(text)}catch{throw Error('시설물 JSON 형식을 확인하세요.')}
 if(file?.format!==format||file.schemaVersion!==1)throw Error('지원하지 않는 시설물 형식입니다.')
 fields(file,['format','schemaVersion','drawing'])
 const d=file.drawing
 fields(d,['nameKo','profile','color','details','hideDetails','lights','stretch',...Object.keys(dimensions)])
 const model=read(d)
 if(Object.hasOwn(d,'hideDetails'))check(typeof d.hideDetails==='boolean')
 if(Object.hasOwn(d,'stretch'))fields(d.stretch,['axis','startMm','endMm','baseMm'])
 for(const detail of d.details)fields(detail,['x','y','w','h','color'])
 return model
}
return {format,maxBytes,parse,serialize,read,library,sizes,minSize,axisKey,dimensions,step,max,maxLights,onFace}
})()
