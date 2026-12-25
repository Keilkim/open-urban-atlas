/* eslint-disable */
// Trial, shared pieces. Proves that stone courses, ripples, joints and steps are cheap lines on a
// few flat faces: wall, side, flat, joints, ripples, stairs, box, rail in window.spikeBank.
// Draws nothing by itself. Load it before boat-stream.js and river.js.
()=>{
const random=seed=>()=>(seed=(seed*16807)%2147483647)/2147483647
// Courses of stone on an upright wall that runs along x (at y) or along y (at x).
function stone(place,from,to,low,high,course=450,block=1100){
 const lines=[];let row=0
 for(let z=high-course;z>low+120;z-=course)lines.push([place(from,z),place(to,z)])
 for(let z=high;z>low+120;z-=course,row++)for(let a=from+(row%2?block/2:0);a<to-60;a+=block)if(a>from+60)lines.push([place(a,z),place(a,Math.max(low,z-course))])
 return lines
}
const wall=(x0,x1,y,low,high,course)=>({ring:[[x0,y,low],[x1,y,low],[x1,y,high],[x0,y,high]],fill:'#edebe6',lineColor:'#c3beb4',lineWidth:13,lines:stone((a,z)=>[a,y,z],x0,x1,low,high,course)})
const side=(x,y0,y1,low,high,course)=>({ring:[[x,y0,low],[x,y1,low],[x,y1,high],[x,y0,high]],fill:'#e3e0da',lineColor:'#bdb8ad',lineWidth:13,lines:stone((a,z)=>[x,a,z],y0,y1,low,high,course)})
const flat=(x0,x1,y0,y1,z,fill,more={})=>({ring:[[x0,y0,z],[x1,y0,z],[x1,y1,z],[x0,y1,z]],fill,lines:[],...more})
// Paving joints on a flat face.
function joints(x0,x1,y0,y1,z,step){const out=[];for(let x=x0+step;x<x1-50;x+=step)out.push([[x,y0,z],[x,y1,z]]);return out}
function ripples(face,x0,x1,y0,y1,z,count,seed){
 const rnd=random(seed)
 for(let i=0;i<count;i++){const l=500+rnd()*1500,x=x0+rnd()*(x1-x0-l),y=y0+300+rnd()*(y1-y0-600);face.lines.push([[x,y,z],[x+l,y,z]])}
 return Object.assign(face,{lineColor:'#7fa6bf',lineWidth:16})
}
// Stairs beside an upright wall. axis 'x': they go down towards +x between y0 and y1.
// axis 'y': they go down towards +y between x0 and x1. Steps are 150 x 300 mm.
function stairs(axis,start,a0,a1,top,bottom){
 const n=Math.round((top-bottom)/150),out=[],at=(run,a,z)=>axis==='x'?[run,a,z]:[a,run,z],profile=[at(start,a0,bottom)]
 for(let i=0;i<n;i++){
  const run=start+i*300,z=top-(i+1)*150
  out.push({ring:[at(run,a0,z),at(run,a1,z),at(run,a1,z+150),at(run,a0,z+150)],fill:'#dedbd4',edge:16,layer:1})
  if(i<n-1)out.push({ring:[at(run,a0,z),at(run+300,a0,z),at(run+300,a1,z),at(run,a1,z)],fill:'#f6f5f2',edge:16,layer:1})
  profile.push(at(run,a0,z+150),at(run,a0,z))
  if(i<n-1)profile.push(at(run+300,a0,z))
 }
 const cheek=a=>({ring:profile.map(p=>axis==='x'?[p[0],a,p[2]]:[a,p[1],p[2]]),fill:'#e6e3dd',edge:22,layer:1})
 return {steps:out,cheek,length:(n-1)*300}
}
const box=(x0,x1,y0,y1,z0,z1)=>({solid:AtlasLevels.box(x0,x1,y0,y1,z0,z1),art:{kind:'solid',top:'sidewalkFill',pieces:[{profile:[[x0,z0],[x1,z0],[x1,z1],[x0,z1]],y0,y1}]}})
const rail=(id,x0,y0,x1,y1,z=0)=>({id,position:[0,0,z],solid:AtlasLevels.box(Math.min(x0,x1)-30,Math.max(x0,x1)+30,Math.min(y0,y1)-30,Math.max(y0,y1)+30,0,1100),art:{kind:'rail',floor:[[x0,y0,0],[x1,y1,0]]}})
window.spikeBank={wall,side,flat,joints,ripples,stairs,box,rail}
}
