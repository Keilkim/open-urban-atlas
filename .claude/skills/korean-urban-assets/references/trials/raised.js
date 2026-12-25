/* eslint-disable */
// Trial. Proves that a road.straight at a height needs no new art: with a girder and two walls as
// volumes, Levels.order puts the traffic on it and below it right.
// Vehicles on a ramp are leaned with an SVG skew (spikeRamps), also without new pictures.
()=>{
const B=AtlasBearing,L=AtlasLevels,O=AtlasOverpass
window.spikeSolids=window.spikeSolids||[];window.spikeRamps=window.spikeRamps||[]
const before=window.AtlasSpike
window.AtlasSpike=(list,view,tools)=>{
 const {flatProject,scene,Ink}=tools,S=q=>flatProject(q,view),style=scene.style
 if(before)list=before(list,view,tools)
 const ink=Ink.effective(scene,'crossing.footbridge')
 const unit=p=>{
  const angle=B.normal(view+B.angle(p)),[x,y]=S(p.position),shape=O.draw(p,angle,style,ink),[a,b,w,h]=shape.box
  return {...p,x,y,angle,ground:5,depth:y+p.position[2]*B.h,html:shape.html,trans:'translate('+x+' '+y+')',box:[x+a,y+b,w,h]}
 }
 const box=(x0,x1,y0,y1,z0,z1)=>({solid:L.box(x0,x1,y0,y1,z0,z1),art:{kind:'solid',pieces:[{profile:[[x0,z0],[x1,z0],[x1,z1],[x0,z1]],y0,y1}]}})
 let out=[]
 for(const p of list){
  if(p.code==='road.straight'&&p.position[2]>2000&&!p.solid){
   const l=p.options.lengthMm/2,w=p.options.roadWidthMm/2,e=w+450,base={owner:p.owner,code:'crossing.footbridge',options:{},rotation:p.rotation,position:p.position}
   const girder=O.draw({...base,...box(-l,l,-e,e,-1500,0)},p.angle,style,ink)
   out.push({...p,ground:5,solid:L.box(-l,l,-e,e,-1500,0),html:girder.html+(p.html||'<use href="#'+p.key+'"/>'),
    box:[Math.min(p.box[0],p.x+girder.box[0]),Math.min(p.box[1],p.y+girder.box[1]),Math.max(p.box[2],girder.box[2]),Math.max(p.box[3],girder.box[3])]})
   for(const s of [-1,1])out.push(unit({...base,instanceId:p.instanceId+'/wall'+s,...box(-l,l,s>0?w+50:-e,s>0?e:-w-50,0,900)}))
   continue
  }
  // A vehicle on a slope: shift every point by slope times its distance along it.
  const ramp=spikeRamps.find(r=>p.code.startsWith('vehicle.')&&r.has(p.position))
  if(ramp){
   const k=ramp.slope*(p.rotation%360===180?-1:1),[dx,dy]=B.camera(p.angle)
   out.push({...p,slope:k,html:'<g transform="matrix(1 '+(-k*B.h/(.8660254*dy)).toFixed(4)+' 0 1 0 0)">'+(p.html||'<use href="#'+p.key+'"/>')+'</g>'})
   continue
  }
  out.push(p)
 }
 for(const s of spikeSolids)if(!window.spikeOwnsSolids)out.push(unit({instanceId:s.id,owner:s.id,code:'crossing.footbridge',options:{},rotation:s.rotation||0,position:s.position,solid:s.solid,art:s.art}))
 return out
}
}
