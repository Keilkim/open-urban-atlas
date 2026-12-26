// One reader for the interactive editor and offline batch analysis.
// Reconstruct only permitted fields. Fittings and relationships are derived.
globalThis.AtlasScene=(()=>{
'use strict'
const A=globalThis.ATLAS,R=globalThis.Recipes,Ink=globalThis.AtlasInks
const Drawing=globalThis.AtlasFacility,G=globalThis.AtlasGround,Avenue=globalThis.AtlasAvenue
const Lots=globalThis.AtlasLots,Front=globalThis.AtlasFrontage
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n))
const clone=o=>JSON.parse(JSON.stringify(o))
const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
// Previous draft fingerprints, pinned by code. Rebuilding the shared
// recipe generator also changes the hashes of otherwise unchanged kits.
// A successful load rewrites these references using the current catalogue.
const priorDraft={
 'landmark.lotte_world_tower':'6fa9e36f35bfb9c62ac83d3673ef02adfe42f6c2bae35240accc95599be23e36',
 'landmark.n_seoul_tower':'2078c4fcaf6f6aa98809091891e2c9cb1baa993c8ad162383aa237dc20ff3e34',
 'landmark.jongno_tower':'c3b55323488b1410442a7a4b109bae3087fdb9cf118107ff99a0683064557c04',
 'landmark.national_assembly':'3a939dfa87a624c87dbe3d2be5fccf1582c9b4c971e151d45914dc51daf1e5df',
 'traffic_control.signal.pole':'5c589f9c3362bb06a188e81e9186970cd58214b173c8eaad86f7686d99d6a5e3',
 'traffic_control.signal.head':'765228f088eeaa67aeb90eb9e16a357b966295d71d98089f5190dab8924023a0',
 'traffic_control.signal.countdown':'dbf3ba08838804e3656bb19b33c16a3bf2061d346e46f357175f23b8d884e011',
 'landscape.hedge':'bc4f4a9d0c40284580ecd66fd63b33b39504f747eceed970fbcbca5c72c4f9e9',
 'landscape.grass':'a30a063802be12a6fc51119a9c2a1ba5041473459a440d5048135ada7d0a2646',
 'crossing.assembly':['1de1949ed11b328a9fd92644f3e25d2c54ef8143c90083372e47a8cbf329660e',
  '3c87b62b231a8c6b16e9df27c0a9138983fd92438ff3ad46af62d4d1b4eb4743'],
 'road.intersection.four_way':['c8149901b2e2526f570fb05a80f37d822a1e976f5701a954567861588d364aee',
  '547998bc72d98787e019285b6fd7a9527e93ff6f44cd5b1196b973e64db13c31'],
 'road.intersection.three_way':['773ade1777e20f3b1acca871180aeed54332c7b442903702ef35da1e4070369c',
  '1bc7f9b5203d8f95316381be21a2a68c54f97275f657965f8fcb619b5fa03071'],
 'road.intersection.roundabout':['91b78640c736141a5c04cc16186cf59a6e1f8e85fd970877f56ce6ef4e3a91b5',
  'e546a35dc92316a9eb4a8107689b524d744edd2cc10f62c7dcb8a10d9369116c'],
 'road.intersection.irregular':['8463b3033a8645bd897da67b37f46ef8cf3daeced8156a4fab5b383f7945cc6e',
  '95e324a9cd58f0820775c559c56275aaa1ca9d007b22142b5fd3a4913400d96f'],
 'crossing.refuge':['e824983b077167037017b90be4b8e11c45afaea05f56fa0d703b9e7cf0e36636',
  '0cd6e78478749787211e2dae1615ab8e247b0df2c9080ab8690e030eb1fc0235'],
 'traffic_control.signal.assembly':['5439838f0e0e694c9891e401b82d23c6c53a1bd4cf95c8ba726cd6a350525b0e',
  '74c0b7c9f4960dc833bb33c86ba90fdfbb439913cce41b3cd26640285e99be24'],
 'transit.bus_stop.assembly':['f0f242bc2eaa2394a509b5f6670d5e1eb5bc3fb627c429af49381ab69a786f97',
  '79148c5870307db09e8bd0db0bfc7a61b8f70efbe362650a02121771df9d013f'],
 'people.accompanied_child':['efe9ba86e33db40ed9896a606604c324c49d76a3f84820fa16ccc2bd6ca03ccd',
  '8bb91304ed628cf645bd4b11dcb163239b62d99969e21e7821dcc7e6ebca81a1']
}
// Check the browser's File metadata before allocating text. Files identified
// by their contents instead of their name still go through AtlasFacility.parse.
function checkFile(file){
 if(!file||!Number.isSafeInteger(file.size)||file.size<0)throw Error('파일 크기를 확인하세요.')
 if(/\.facility\.json$/i.test(file.name)&&file.size>Drawing.maxBytes)throw Error('시설물 파일은 64 KB까지 열 수 있어요.')
 if(file.size>15_000_000)throw Error('15 MB 이하 장면만 지원해요.')
}
function decode(input){
 const ids=new Set()
 if(!record(input)||!record(input.style)||input.schemaVersion!==A.scene.schemaVersion||input.rendererVersion!==A.scene.rendererVersion||
    !Array.isArray(input.objects)||input.objects.length>4200||![45,135,225,315].includes(input.view))throw Error('지원하지 않는 장면 형식이에요.')
 if(input.objects.length>3000&&input.objects.filter(o=>!o?.options?.mapPreset).length>3000)
  throw Error('지원하지 않는 장면 형식이에요.')
 const result=clone(A.scene)
 // Keep credit through round trips without accepting arbitrary links or coordinates.
 if(input.mapSource==='OpenStreetMap'){
  result.mapSource=input.mapSource
  if(input.openFreeMap===true)result.openFreeMap=true
 }
 if(Object.hasOwn(input,'mapBounds')){
  const rect=input.mapBounds
  if(!Array.isArray(rect)||rect.length!==4||!rect.every(n=>Number.isSafeInteger(n)&&Math.abs(n)<=1e7)||
    rect[0]>=rect[2]||rect[1]>=rect[3])throw Error('지도 범위를 확인하세요.')
  result.mapBounds=rect.slice()
 }
 if(Object.hasOwn(input,'mapShapes'))result.mapShapes=globalThis.AtlasMapShapes.read(input.mapShapes)
 if(Object.hasOwn(input,'parkPlan'))result.parkPlan=globalThis.AtlasParkImport.read(input.parkPlan)
 if(Object.hasOwn(input,'terrain'))result.terrain=globalThis.AtlasTerrain.read(input.terrain)
 if(Object.hasOwn(input,'drawings'))result.drawings=Drawing.library(input.drawings)
 result.sceneId=input.sceneId===A.scene.sceneId?input.sceneId:'SC-LOCAL'
 result.view=input.view
 if(Object.hasOwn(input,'viewOffsetDeg')){
  const offset=input.viewOffsetDeg
  if(!Number.isInteger(offset)||offset< -45||offset>=45)throw Error('장면 시점을 확인하세요.')
  result.view+=offset
 }
 if(Object.hasOwn(input,'pitchDeg')){
  const pitch=input.pitchDeg
  if(!Number.isInteger(pitch)||pitch<15||pitch>80)throw Error('내려다보는 각도를 확인하세요.')
  result.pitchDeg=pitch
 }
 if(Object.hasOwn(input,'environment'))result.environment=globalThis.AtlasDaylight.read(input.environment)
 if([100,300,600,1200].includes(input.grid?.stepMm)){
  result.grid={stepMm:input.grid.stepMm,snap:input.grid.snap!==false,visible:input.grid.visible===true}
 }
 result.strokeScale=[.5,1,1.5,2,3].includes(input.strokeScale)?input.strokeScale:1
 if(Number.isSafeInteger(input.seed))result.seed=input.seed
 for(const key of Object.keys(result.style)){
   // A role added after the file was saved takes the colour of the file's own style.
   result.style[key]=Object.hasOwn(input.style,key)?Ink.hex(input.style[key]):
    Ink.preset(Object.hasOwn(input,'ink')?Ink.readInk(input.ink,true).mode:'original').style[key]
 }
 if(Object.hasOwn(input,'ink')){
  result.ink=Ink.readInk(input.ink,true)
  for(const key of ['personFill','personStroke']){
   if(Object.hasOwn(input.style,key))result.style[key]=Ink.hex(input.style[key])
  }
 }
 const presets=[]
 let total=0,pointCount=0
 result.objects=input.objects.map(o=>{
   if(!record(o)||typeof o.code!=='string')throw Error('이름이 잘못된 그림이 들어 있는 장면이에요.')
   if(typeof o.instanceId!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(o.instanceId)||ids.has(o.instanceId))
    throw Error('배치 ID가 잘못되었거나 중복됐어요.')
   ids.add(o.instanceId)
   const custom=result.drawings&&Object.hasOwn(result.drawings,o.code)
   if(!custom&&!Object.hasOwn(A.items,o.code))throw Error('이 버전에 없는 그림이 들어 있는 장면이에요.')
   const m=custom?result.drawings[o.code]:A.items[o.code]
   const compatible=o.version==='0.1.0'&&Object.hasOwn(priorDraft,o.code)&&[priorDraft[o.code]].flat().includes(o.sha256)
   if(!custom&&(o.version!==m.version||o.sha256!==m.sha256&&!compatible))throw Error('다른 버전의 그림으로 만든 장면이라 그대로 열 수 없어요.')
   if(!Array.isArray(o.position)||o.position.length!==3||!o.position.every(n=>Number.isFinite(n)&&Math.abs(n)<=1e7)||
      ![0,90,180,270].includes(o.rotation))throw Error('물체의 위치나 방향이 올바르지 않은 파일이에요.')
   const opt={},params=o.options??{}
   if(!record(params))throw Error('배치 설정을 확인하세요.')
   if(Object.hasOwn(params,'mapPreset')){
    if(custom||!globalThis.AtlasMapPresets||presets.length>=AtlasMapShapes.maxShapes||
      (pointCount+=params.mapPreset?.points?.length||0)>AtlasMapShapes.maxPoints)
     throw Error('지도에 놓은 그림의 모양이나 개수가 맞지 않아요.')
    presets.push(AtlasMapPresets.unpack(o))
    return null
   }
   if(custom)Object.assign(opt,Drawing.placement(m,params))
   else if(m.recipeId&&m.widthChoicesMm.length){
     opt.widthMm=R.widthsFor(o.code).includes(params.widthMm)?params.widthMm:3000
     opt.signals=params.signals!==false
   }else if(m.stretchPolicy?.mode==='tile'&&Number.isInteger(params.repeat)){
     opt.repeat=clamp(params.repeat,1,12)
   }
   Object.assign(opt,G.read(o.code,params),globalThis.AtlasSizes?.read(o.code,params))
   if(Object.hasOwn(params,'vehicleLights')&&globalThis.AtlasDaylight.hasVehicleLights(o.code)){
    if(typeof params.vehicleLights!=='boolean')throw Error('차량의 야간 조명 설정을 확인하세요.')
    opt.vehicleLights=params.vehicleLights
   }
   if(o.code==='vehicle.bicycle'&&Object.hasOwn(params,'rider')){
    if(typeof params.rider!=='boolean')throw Error('자전거 탑승 설정을 확인하세요.')
    if(params.rider)opt.rider=true
   }
   if(o.code==='sidewalk.paving'&&typeof params.pavingGroup==='string'&&
      /^[a-zA-Z0-9_-]{1,80}$/.test(params.pavingGroup))opt.pavingGroup=params.pavingGroup
   if(Object.hasOwn(params,'mount')){
    opt.mount=globalThis.AtlasMounts.read(o.code,params.mount)
    delete opt.liftMm
   }
   if(opt.lengthMm)delete opt.repeat
   if(Avenue.isTree(o.code))Object.assign(opt,Avenue.read(o.code,params))
   Object.assign(opt,Lots.read(o.code,params))
   // Preserve only a bounded local correction. The base rotation still
   // indexes the four authored presets in old scenes and recipes.
   if(!opt.mount&&(Object.hasOwn(params,'mapAngleDeg')||Object.hasOwn(params,'mapRoadId'))){
    if(!globalThis.AtlasMapOrient?.supports({code:o.code,options:opt})&&!globalThis.AtlasOverpass?.supports(o))
     throw Error('이 그림에는 지도 방향을 적용할 수 없어요.')
    if(Object.hasOwn(params,'mapAngleDeg')){
     const value=params.mapAngleDeg
     if(!Number.isFinite(value)||Math.abs(value)>45)throw Error('지도 방향 보정값을 확인하세요.')
     if(value)opt.mapAngleDeg=Math.round(value*100)/100
    }
    if(Object.hasOwn(params,'mapRoadId')&&params.directionLocked!==true){
     if(typeof params.mapRoadId!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(params.mapRoadId))throw Error('지도 방향 기준을 확인하세요.')
     opt.mapRoadId=params.mapRoadId
    }
   }
   if(params.directionLocked===true&&(Front.supports({code:o.code,options:opt})||globalThis.AtlasMapOrient?.supports({code:o.code,options:opt})||o.code==='road.straight'||globalThis.AtlasModuleRow?.supports(o.code)))opt.directionLocked=true
   const item=R.create(o.instanceId,o.code,...o.position.slice(0,2),o.rotation,o.position[2],opt)
   total+=m.recipeId?(m.layout?.length??R.expand(item).parts.length):(opt.repeat||1)+Number(!!opt.guard)+Number(!!opt.grate)
   if(opt.compound)total+=opt.compound.blocks.length+opt.compound.fixtures.length+Number(!!opt.compound.gate)
   if(total>10000)throw Error('장면에 부품이 너무 많아요.')
   if(!custom)Object.assign(item,{version:m.version,sha256:m.sha256})
   if(Object.hasOwn(o,'ink'))item.ink=Ink.readInk(o.ink)
   return item
 }).filter(Boolean)
 if(presets.length){
  if(result.mapShapes?.length)throw Error('중복된 지도 데이터를 확인하세요.')
  result.mapShapes=presets
 }
 if(result.mapShapes?.length)AtlasMapPresets.identify(result.mapShapes,result.objects)
 const hosts=new Set(result.mapShapes?.filter(s=>s.kind!=='building').map(s=>s.assetId))
 for(const o of result.objects)if(o.options.mapRoadId&&!hosts.has(o.options.mapRoadId))delete o.options.mapRoadId
 if(result.objects.some(o=>o.options.mount))globalThis.AtlasMounts.follow(result.objects,true)
 return result
}
return {checkFile,decode}
})()
