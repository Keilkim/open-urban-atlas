// Adapt the catalogue crossing in its own plan frame. The road supplies
// the tangent and deck width, each installed walk supplies its own landing.
globalThis.AtlasMapCrossing=(()=>{
'use strict'
const iso=.8660254
const round=v=>Math.round(v*100)/100
function approaches(road,crossing,f,joins,index){
 const mid=crossing.at*f.length,stop=crossing.widthMm/2+2300
 const sides=[]
 for(const side of [-1,1]){
  const end=mid+side*stop
  if(end<0||end>f.length)continue
  // Only paint a stop bar on an unobstructed inbound approach. An
  // intersection, another crossing or a tight turn can consume this run.
  const lo=Math.min(mid,end),hi=Math.max(mid,end)
  const edges=joins?.edges?.get(index)
  let clear=true
  for(const cuts of [joins?.cuts?.get(index),edges?.[-1],edges?.[1]])
   for(const [j,{before,after}] of cuts||[])
    if(lo<f.along[j]+after&&hi>f.along[j]-before)clear=false
  for(const other of road.crossings){
   const d=side*(other.at-crossing.at)*f.length
   if(d>0&&d<stop+other.widthMm/2+(other.assembly?2300:0))clear=false
  }
  if(!clear)continue
  const straight=([x,y],d)=>Math.hypot(x-f.x-(d-mid)*f.c,y-f.y-(d-mid)*f.s)<140
  if(!straight(AtlasMapZebra.station(road,end/f.length),end))continue
  if(road.points.some((p,i)=>f.along[i]>lo&&f.along[i]<hi&&!straight(p,f.along[i])))continue
  sides.push({side,end:stop,arrows:false})
 }
 return sides
}
function entry(road,crossing,f){
 const {widthMm,signals}=crossing
 const root=Recipes.create('map-crossing',Recipes.crossing,0,0,0,0,{widthMm,roadWidthMm:road.widthMm,signals})
 if(crossing.ink)root.ink=crossing.ink
 root.landings={}
 // Round the symmetric span before the native 190 mm pole-base fit test.
 // Subtracting long floating point stations can lose a fraction of a mm.
 const span=Math.round((f.hi-f.lo)/2)
 for(const [side,key] of [['left','negative'],['right','positive']]){
  const walk=AtlasMapFittings.walkAt(road,side,crossing.at,span/f.length)
  if(walk)root.landings[key]={start:-span,end:span,
   depth:walk.walkWidthMm,height:walk.walkHeightMm}
 }
 return root
}
function draw(road,crossing,i,f,scene,view,joins,index,asset){
 const root=entry(road,crossing,f)
 root.approaches=approaches(road,crossing,f,joins,index)
 const {x,y,c,s}=f,{g=1,h=1}=globalThis.AtlasBearing||{}
 const rot=globalThis.AtlasBearing?.rot||Recipes.rot
 const project=(a,b,z=0,offset=0)=>{
  const point=[x+c*a-s*b,y+s*a+c*b]
  if(scene.terrain)z+=AtlasTerrain.height(scene.terrain,[point[0]-c*offset,point[1]-s*offset])
  const [u,v]=rot(point,view-45)
  return [round((u-v)*iso),round((u+v)*.5*g-z*h)]
 }
 // Cancel the containing road matrix once. Native slope heights and
 // signal masts must remain vertical for every camera and road bearing.
 const inv=v=>rot(v,45-view).slice(0,2)
 const k=1/(2*iso),matrix=[...inv([k,-k]),...inv([1/g,1/g]),0,0]
 const ink=AtlasInks.effective(scene,root.code,root.ink)
 let html='<g data-map-crossing="'+i+'" data-code="'+root.code+'" transform="matrix('+matrix.join(' ')+')">'+
  AtlasJunction.draw(root,45,scene.style,ink,project).html
 if(!asset||!road.walks)return html+'</g>'
 // Project every part in the crossing's frame. The bracket and the
 // signal head share a world axis, just like the bars and tactile tiles.
 const turn=Math.atan2(s,c)*180/Math.PI
 for(const part of AtlasGround.expand(root).parts){
  if(part.mesh)continue
  const angle=(view+turn+part.rotation+360)%360
  const [a,b,z]=part.position
  const reach=part.code==='traffic_control.signal.head'?Recipes.signalReach*(part.rotation===180?-1:1):0
  const transform='translate('+project(a,b,z,reach).join(' ')+')'
  html+='<use data-code="'+part.code+'" href="#'+asset(part,angle,root)+'" transform="'+transform+'"/>'
 }
 return html+'</g>'
}
return {draw,entry}
})()
