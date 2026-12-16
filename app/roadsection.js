// A temporary range in world coordinates. Only Apply edits the street.
window.AtlasRoadSection=(()=>{
'use strict'
function start(road,objects){
 const u=road.rotation%180?1:0,v=1-u,b=AtlasConstraints.bounds(road)
 const lo=b[u],hi=b[u+2],length=hi-lo
 const width=road.options.roadWidthMm??7200
 const widths=AtlasGround.allowed(road.code,'roadWidthMm',width)
 const seams=[lo,hi]
 for(const o of objects){
  if(o.code!=='sidewalk.paving'||o.options.site||o.position[2]!==road.position[2])continue
  const box=AtlasConstraints.bounds(o)
  if(Math.min(Math.abs(box[v+2]-b[v]),Math.abs(box[v]-b[v+2]))>10)continue
  for(const x of [box[u],box[u+2]])if(x>lo&&x<hi)seams.push(x)
 }
 function station(raw,snap){
  const x=Math.max(lo,Math.min(hi,raw))
  if(snap){
   const near=seams.reduce((a,b)=>Math.abs(b-x)<Math.abs(a-x)?b:a)
   if(Math.abs(near-x)<=Math.min(1500,length/6))return near
  }
  return Math.min(hi,lo+Math.round((x-lo)/100)*100)
 }
 const current=widths.indexOf(width)
 return {road,b,u,v,station,widths,current,index:current+(current===widths.length-1?-1:1),
  a:station(lo+length/3,true),bEnd:station(hi-length/3,true)}
}
function draw(s,project,scale){
 const {road,b,u,v,a,bEnd,widths,index}=s
 const path=(from,to,w)=>{
  const point=(x,y)=>{
   const p=road.position.slice()
   p[u]=x;p[v]+=y
   return project(p).join(',')
  }
  return [point(from,-w/2),point(to,-w/2),point(to,w/2),point(from,w/2)].join(' ')
 }
 return '<polygon points="'+path(b[u],b[u+2],b[v+2]-b[v])+'" fill="#0562cc" fill-opacity=".08" stroke="#0562cc" stroke-dasharray="'+5/scale+' '+4/scale+'" stroke-width="'+1/scale+'"/>'+
  '<polygon data-section points="'+path(a,bEnd,widths[index])+'" fill="#0562cc" fill-opacity=".24" stroke="#0562cc" stroke-width="'+2/scale+'"/>'
}
return {start,draw}
})()
