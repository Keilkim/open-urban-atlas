// Keep the catalogue's four authored rotations intact. An optional residual
// belongs to this placement in the east/south world, independent of the camera.
globalThis.AtlasBearing=(()=>{
'use strict'
function normal(deg){return Math.round((deg%360+360)%360*1e6)/1e6%360}
function angle(item){return normal((item.rotation||0)+(item.options?.mapAngleDeg||0))}
function rot([x,y,z=0],deg){
 if(deg%90===0)return Recipes.rot([x,y,z],deg)
 const a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a)
 const u=x*c-y*s,v=x*s+y*c
 return [Math.abs(u)<1e-12?0:u,Math.abs(v)<1e-12?0:v,z]
}
const camera=view=>rot([1,1],45-view)
// The original recipes position children on a quarter-turned local plan.
// Rotate their anchors together around the parent's installation point.
function parts(root,plan){
 const delta=root.options?.mapAngleDeg
 if(!delta)return plan
 const [x,y]=root.position
 plan.parts=plan.parts.map(p=>{
  if(p.instanceId===root.instanceId)return p
  const [u,v,z]=p.position,[a,b]=rot([u-x,v-y],delta)
  return {...p,position:[x+a,y+b,z],options:{...p.options,mapAngleDeg:delta}}
 })
 return plan
}
return {normal,angle,rot,camera,parts}
})()
