// One catalogue placement per street or building. A preset supplies local
// vertices and a bearing. Existing quarter-turn placements have no preset.
// Only the geometry editor works in world coordinates, so a shared junction
// can be edited atomically without exposing bends to orthogonal snap rules.
globalThis.AtlasMapPresets=(()=>{
'use strict'
const family={house:'house',villa:'piloti',retail:'retail',office:'office',officetel:'officetel',apartment:'apartment'}
function code(shape){
 if(shape.kind==='road')return 'road.straight'
 if(shape.style==='house')return 'building.house'
 return AtlasLots.types[family[shape.style]].code
}
function identify(shapes,objects){
 if(shapes.some(s=>s.crossings?.length))AtlasMapFittings.check(shapes)
 const taken=new Set(objects.map(o=>o.instanceId))
 for(const shape of shapes)if(shape.assetId){
  if(taken.has(shape.assetId))throw Error('지도 에셋 ID가 중복되었습니다.')
  taken.add(shape.assetId)
 }
 let serial=0
 for(const shape of shapes)shape.sourceAngleDeg??=AtlasMapEdits.frame(shape).angle
 for(const shape of shapes)if(!shape.assetId){
  do{serial++}while(taken.has('map-'+serial))
  shape.assetId='map-'+serial
 }
 return shapes
}
const round=n=>Math.round(n*1e5)/1e5
function placement(shape){
 const {x,y,angle,widthMm,depthMm,lengthMm}=AtlasMapEdits.frame(shape)
 const theta=angle*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta)
 // Keep sub-mm precision until projecting back. Adjacent paths with
 // different bearings must recover the exact same integer junction.
 const mapPreset={angleDeg:angle,sourceAngleDeg:shape.sourceAngleDeg??angle,points:shape.points.map(([u,v])=>
  [round(c*(u-x)+s*(v-y)),round(c*(v-y)-s*(u-x))])}
 const options=shape.kind==='road'?{lengthMm,roadWidthMm:widthMm,mapPreset}:
  {widthMm,depthMm,floors:shape.floors,buildingType:family[shape.style],mapPreset}
 if(shape.roadClass)options.roadClass=shape.roadClass
 if(shape.centerLine===false)options.centerLines=false
 if(shape.edgeLines)options.edgeLines=shape.edgeLines
 if(shape.walks)options.walks=shape.walks
 if(shape.crossings)options.crossings=shape.crossings
 const key=code(shape),{version,sha256}=ATLAS.items[key]
 const item=Recipes.create(shape.assetId,key,round(x),round(y),0,0,options)
 if(shape.ink)item.ink={...shape.ink}
 return {...item,version,sha256}
}
function invalid(){throw Error('지도 에셋 종류, 각도와 치수를 확인하세요.')}
function unpack(item){
 const {code:key,position:[x,y,z],rotation,options:o}=item
 const preset=o.mapPreset,angle=preset?.angleDeg
 if(!Number.isFinite(angle)||angle<0||angle>=360||!Array.isArray(preset.points)||
  preset.points.length>256||z!==0)invalid()
 const bearing=(rotation+angle)%360,theta=bearing*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta)
 const points=preset.points.map(p=>{
  if(!Array.isArray(p)||p.length!==2||!p.every(n=>Number.isFinite(n)&&Math.abs(n)<3e7))invalid()
  return [Math.round(x+c*p[0]-s*p[1])+0,Math.round(y+s*p[0]+c*p[1])+0]
 })
 const shape={assetId:item.instanceId,points,sourceAngleDeg:preset.sourceAngleDeg??bearing}
 if(key==='road.straight'){
  Object.assign(shape,{kind:'road',widthMm:o.roadWidthMm})
  if(Object.hasOwn(o,'roadClass'))shape.roadClass=o.roadClass
  if(Object.hasOwn(o,'centerLines'))shape.centerLine=o.centerLines
  if(Object.hasOwn(o,'edgeLines'))shape.edgeLines=o.edgeLines
  for(const k of ['walks','crossings'])if(Object.hasOwn(o,k))shape[k]=o[k]
 }else{
  const style=Object.keys(family).find(k=>family[k]===o.buildingType)
  if(!style)invalid()
  Object.assign(shape,{kind:'building',style,floors:o.floors,axisDeg:bearing})
  if(code(shape)!==key)invalid()
 }
 if(Object.hasOwn(item,'ink'))shape.ink=item.ink
 const [valid]=AtlasMapShapes.read([shape])
 const f=AtlasMapEdits.frame(valid)
 for(const k of valid.kind==='building'?['widthMm','depthMm']:['lengthMm'])
  if(!Number.isSafeInteger(o[k])||o[k]!==f[k])invalid()
 return valid
}
function save(scene){
 if(scene.mapShapes?.length)scene.objects.push(...scene.mapShapes.map(placement))
 delete scene.mapShapes
 return scene
}
return {code,identify,placement,unpack,save}
})()
