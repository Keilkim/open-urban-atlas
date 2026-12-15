// One reader for the interactive editor and offline batch analysis.
// Reconstruct only permitted fields. Fittings and relationships are derived.
globalThis.AtlasScene=(()=>{
'use strict'
const A=globalThis.ATLAS,R=globalThis.Recipes,Ink=globalThis.AtlasInks
const Drawing=globalThis.AtlasFacility,G=globalThis.AtlasGround,Avenue=globalThis.AtlasAvenue
const Lots=globalThis.AtlasLots,Front=globalThis.AtlasFrontage
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n))
const clone=o=>JSON.parse(JSON.stringify(o))
function decode(input){
 const ids=new Set()
 if(!input||input.schemaVersion!==A.scene.schemaVersion||input.rendererVersion!==A.scene.rendererVersion||
    !Array.isArray(input.objects)||input.objects.length>3000||![45,135,225,315].includes(input.view))throw Error('지원하지 않는 장면 형식입니다.')
 const result=clone(A.scene)
 if(Object.hasOwn(input,'drawings'))result.drawings=Drawing.library(input.drawings)
 result.sceneId=input.sceneId===A.scene.sceneId?input.sceneId:'SC-LOCAL'
 result.view=input.view
 if(Object.hasOwn(input,'environment'))result.environment=globalThis.AtlasDaylight.read(input.environment)
 if([100,300,600,1200].includes(input.grid?.stepMm)){
  result.grid={stepMm:input.grid.stepMm,snap:input.grid.snap!==false,visible:input.grid.visible===true}
 }
 result.strokeScale=[.5,1,1.5,2,3].includes(input.strokeScale)?input.strokeScale:1
 if(Number.isSafeInteger(input.seed))result.seed=input.seed
 for(const key of Object.keys(result.style)){
   result.style[key]=Ink.hex(input.style?.[key])
 }
 if(Object.hasOwn(input,'ink')){
  result.ink=Ink.readInk(input.ink,true)
  for(const key of ['personFill','personStroke']){
   if(Object.hasOwn(input.style,key))result.style[key]=Ink.hex(input.style[key])
  }
 }
 let total=0
 result.objects=input.objects.map(o=>{
   const custom=Object.hasOwn(result.drawings||{},o?.code)
   if(!o||typeof o.code!=='string'||!custom&&!Object.hasOwn(A.items,o.code)||typeof o.instanceId!=='string'||
    !/^[a-zA-Z0-9_-]{1,80}$/.test(o.instanceId)||ids.has(o.instanceId))throw Error('알 수 없는 에셋 또는 중복된 배치 ID가 있습니다.')
   ids.add(o.instanceId)
   const m=custom?result.drawings[o.code]:A.items[o.code]
   if(!custom&&(o.version!==m.version||o.sha256!==m.sha256))throw Error('현재 에셋 버전이나 해시와 다른 장면입니다.')
   if(!Array.isArray(o.position)||o.position.length!==3||!o.position.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e7)||
      ![0,90,180,270].includes(o.rotation))throw Error('배치 좌표나 방향을 확인하세요.')
   const opt={},params=o.options||{}
   if(custom)Object.assign(opt,Drawing.sizes(m,params))
   else if(m.recipeId&&m.widthChoicesMm.length){
     opt.widthMm=R.widths.includes(params.widthMm)?params.widthMm:3000
     opt.signals=params.signals!==false
   }else if(m.stretchPolicy?.mode==='tile'&&Number.isInteger(params.repeat)){
     opt.repeat=clamp(params.repeat,1,12)
   }
   Object.assign(opt,G.read(o.code,params))
   if(opt.lengthMm)delete opt.repeat
   if(Avenue.isTree(o.code))Object.assign(opt,Avenue.read(o.code,params))
   Object.assign(opt,Lots.read(o.code,params))
   if(params.directionLocked===true&&(Front.supports({code:o.code,options:opt})||o.code==='road.straight'||globalThis.AtlasModuleRow?.supports(o.code)))opt.directionLocked=true
   total+=m.recipeId?(m.layout?.length??R.expand({...o,options:opt}).parts.length):(opt.repeat||1)+Number(!!opt.guard)+Number(!!opt.grate)
   if(total>10000)throw Error('장면에 부품이 너무 많습니다.')
   const item=R.create(o.instanceId,o.code,...o.position.slice(0,2),o.rotation,o.position[2],opt)
   if(!custom)Object.assign(item,{version:m.version,sha256:m.sha256})
   if(Object.hasOwn(o,'ink'))item.ink=Ink.readInk(o.ink)
   return item
 })
 return result
}
return {decode}
})()
