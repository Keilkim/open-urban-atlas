// One catalogue placement per street or building. A preset supplies local
// vertices and a bearing. Existing quarter-turn placements have no preset.
// Only the geometry editor works in world coordinates, so a shared junction
// can be edited atomically without exposing bends to orthogonal snap rules.
globalThis.AtlasMapPresets=(()=>{
'use strict'
const family={house:'house',villa:'piloti',retail:'retail',office:'office',officetel:'officetel',apartment:'apartment'}
function code(shape){
 if(shape.kind==='site')return 'sidewalk.paving'
 if(shape.kind==='road')return 'road.straight'
 if(shape.style==='house')return 'building.house'
 return AtlasLots.types[family[shape.style]].code
}
function identify(shapes,objects){
 if(shapes.length>AtlasMapShapes.maxShapes||shapes.reduce((n,s)=>n+s.points.length+
  (s.holes?.reduce((m,h)=>m+h.length,0)||0),0)>AtlasMapShapes.maxPoints)
  throw Error('지도 도형이나 꼭짓점이 너무 많아요. 구역을 줄여 주세요.')
 if(shapes.some(s=>s.crossings?.length))AtlasMapFittings.check(shapes)
 const taken=new Set(objects.map(o=>o.instanceId))
 for(const shape of shapes)if(shape.assetId){
  if(taken.has(shape.assetId))throw Error('지도 에셋 ID가 중복됐어요.')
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
 const local=([u,v])=>[round(c*(u-x)+s*(v-y)),round(c*(v-y)-s*(u-x))]
 const mapPreset={angleDeg:angle,sourceAngleDeg:shape.sourceAngleDeg??angle,points:shape.points.map(local)}
 if(shape.holes)mapPreset.holes=shape.holes.map(h=>h.map(local))
 if(shape.seed)mapPreset.seed=local(shape.seed)
 if(shape.kind==='site'&&shape.surface)mapPreset.surface=shape.surface
 if(shape.kind==='site'&&shape.spacePlan)mapPreset.spacePlan=shape.spacePlan
 const options=shape.kind==='road'?{lengthMm,roadWidthMm:widthMm,mapPreset}:
  shape.kind==='site'?{site:true,widthMm,depthMm,walkHeightMm:shape.walkHeightMm,mapPreset}:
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
  preset.points.length>(key==='sidewalk.paving'?512:256)||z!==0)invalid()
 const bearing=(rotation+angle)%360,theta=bearing*Math.PI/180,c=Math.cos(theta),s=Math.sin(theta)
 const world=p=>{
  if(!Array.isArray(p)||p.length!==2||!p.every(n=>Number.isFinite(n)&&Math.abs(n)<3e7))invalid()
  return [Math.round(x+c*p[0]-s*p[1])+0,Math.round(y+s*p[0]+c*p[1])+0]
 }
 const points=preset.points.map(world)
 const shape={assetId:item.instanceId,points,sourceAngleDeg:preset.sourceAngleDeg??bearing}
 if(key==='road.straight'){
  Object.assign(shape,{kind:'road',widthMm:o.roadWidthMm})
  if(Object.hasOwn(o,'roadClass'))shape.roadClass=o.roadClass
  if(Object.hasOwn(o,'centerLines'))shape.centerLine=o.centerLines
  if(Object.hasOwn(o,'edgeLines'))shape.edgeLines=o.edgeLines
  for(const k of ['walks','crossings'])if(Object.hasOwn(o,k))shape[k]=o[k]
 }else if(key==='sidewalk.paving'&&o.site===true){
  Object.assign(shape,{kind:'site',axisDeg:bearing,walkHeightMm:o.walkHeightMm})
  if(Object.hasOwn(preset,'holes')){
   if(!Array.isArray(preset.holes)||preset.holes.length>128||
    preset.holes.some(h=>!Array.isArray(h)||h.length>512))invalid()
   shape.holes=preset.holes.map(h=>h.map(world))
  }
  if(Object.hasOwn(preset,'seed'))shape.seed=world(preset.seed)
  AtlasMapShapes.readSurface(preset,shape)
  AtlasMapShapes.readPlan(preset,shape)
 }else{
  const style=Object.keys(family).find(k=>family[k]===o.buildingType)
  if(!style)invalid()
  Object.assign(shape,{kind:'building',style,floors:o.floors,axisDeg:bearing})
  if(code(shape)!==key)invalid()
 }
 if(Object.hasOwn(item,'ink'))shape.ink=item.ink
 const [valid]=AtlasMapShapes.read([shape])
 const f=AtlasMapEdits.frame(valid)
 for(const k of valid.kind!=='road'?['widthMm','depthMm']:['lengthMm'])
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
