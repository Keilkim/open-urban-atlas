// Pure camera arithmetic for the plan canvas: fitting, zooming, panning, reading
// the wheel and keeping the view steady when the canvas changes size.
globalThis.AtlasViewport=(()=>{
'use strict'
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n))
// Fit a plan box [x,y,w,h] inside the canvas. The gutter reserves space for
// the side controls, and the vertical margin for the toolbars. What is drawn,
// given by the points that bound it, keeps clear of the boxes [l,t,r,b] that
// cover the canvas: it moves away from them all and shrinks only for the rest.
const around=Array.from({length:12},(_,i)=>[Math.cos(i*Math.PI/6),Math.sin(i*Math.PI/6)]),margin=73
function fit([x,y,w,h],width,height,gutter,points=[],covers=[]){
 const widest=Math.max(.0005,Math.min((width-gutter)/Math.max(25000,w),(height-2*margin)/Math.max(h,18500)))
 const centred=scale=>[width/2-(x+w/2)*scale,height/2-(y+h/2)*scale]
 const taken=covers.filter(([l,t,r,b])=>r>gutter/2&&l<width-gutter/2&&b>margin&&t<height-margin)
 if(!points.length||!taken.length)return {scale:widest,offset:centred(widest)}
 // How far the drawing reaches to every side, and where each cover begins there.
 const reach=around.map(([a,b])=>points.reduce((far,p)=>Math.max(far,a*p[0]+b*p[1]),-Infinity))
 const edges=taken.map(([l,t,r,b])=>around.map(([u,v])=>Math.min(u*l,u*r)+Math.min(v*t,v*b)))
 // The way out depends on the covers alone, or a turning view would jump.
 const push=taken.reduce(([u,v],[l,t,r,b])=>{const n=(r-l)*(b-t);return [u+n*(1-(l+r)/width),v+n*(1-(t+b)/height)]},[0,0])
 const size=Math.hypot(...push),way=size>1?push.map(v=>v/size):[0,-1]
 const place=scale=>{
  const from=centred(scale),room=[[gutter/2-x*scale,width-gutter/2-(x+w)*scale],[margin-y*scale,height-margin-(y+h)*scale]]
  const walls=room.map(([lo,hi],i)=>way[i]?Math.max(0,((way[i]<0?lo:hi)-from[i])/way[i]):0).sort((a,b)=>a-b)
  const at=far=>from.map((n,i)=>clamp(n+far*way[i],Math.min(room[i][0],n),Math.max(room[i][1],n)))
  // Below zero on one side of the cover at least: there the drawing is past it.
  const over=(list,p)=>list.map((q,i)=>around[i][0]*p[0]+around[i][1]*p[1]+scale*reach[i]-q)
  const clear=p=>edges.every(list=>over(list,p).some(n=>n<1e-6))
  for(const [lo,hi] of [[0,walls[0]],walls]){
   const a=at(lo),b=at(hi)
   const ends=edges.map(list=>{const n=over(list,b);return Math.min(1,...over(list,a).map((m,i)=>m>0&&n[i]<m?m/(m-n[i]):1))})
   for(const k of [0,...ends.sort((p,q)=>p-q)]){
    const spot=a.map((n,i)=>n+(b[i]-n)*k)
    if(clear(spot))return spot
   }
  }
 }
 let scale=widest,offset=place(widest)
 if(!offset&&(offset=place(widest/2))){
  scale=widest/2
  for(let step=widest/4;step>widest/1000;step/=2){
   const next=place(scale+step)
   if(next){scale+=step;offset=next}
  }
 }
 return offset?{scale,offset}:{scale:widest,offset:centred(widest)}
}
// Two boxes [x,y,w,h] that share some room.
const meets=([x,y,w,h],[a,b,c,d])=>x<a+c&&a<x+w&&y<b+d&&b<y+h
// The middle of the space that some points take up.
const centre=points=>[0,1].map(i=>{const [lo,hi]=points.reduce(([lo,hi],p)=>[Math.min(lo,p[i]),Math.max(hi,p[i])],[Infinity,-Infinity]);return (lo+hi)/2})
// What lies of a ring of plan points inside a window with straight sides.
function clip(ring,window){
 const turn=window.reduce((s,[x,y],i)=>{const [u,v]=window[(i+1)%window.length];return s+x*v-u*y},0)<0?-1:1
 return window.reduce((left,[x,y],i)=>{
  const [u,v]=window[(i+1)%window.length],side=p=>turn*((u-x)*(p[1]-y)-(v-y)*(p[0]-x))
  return left.flatMap((q,k)=>{
   const p=left.at(k-1),d=side(p),e=side(q),cut=(d<0)!==(e<0)?[[0,1].map(j=>p[j]+(q[j]-p[j])*d/(d-e))]:[]
   return e<0?cut:[...cut,q]
  })
 },ring)
}
// Zoom about a screen point so the plan point under it stays in place.
function zoom({scale,offset},factor,[x,y],[min,max]){
 const next=clamp(scale*factor,min,max)
 return {scale:next,offset:[x-(x-offset[0])*next/scale,y-(y-offset[1])*next/scale]}
}
function pan(offset,dx,dy){return [offset[0]+dx,offset[1]+dy]}
// How strongly a brush held near the edge of the canvas pulls the paper along,
// -1 to 1 on each axis. Nothing in the middle, everything beyond the edge.
function edge([x,y],{left,top,right,bottom},reach){
 const pull=(at,lo,hi)=>clamp((lo+reach-at)/reach,0,1)-clamp((at-hi+reach)/reach,0,1)
 return [pull(x,left,right),pull(y,top,bottom)]
}
// Two fingers on a trackpad and a mouse wheel send the same event, and only the
// rounding tells them apart. A wheel counts whole notches of 120. A slow Mac
// wheel counts lines of 40 px in steps of 1/65536, a hair above the round
// number a trackpad sends. Windows reports part of a notch as 1.2 times the
// travel. The browser's own zoom divides the travel but not the count.
function notched(travel,count,ratio){
 if(count&&count%120===0&&travel>=count/120*25)return true
 if(travel>=8&&Math.abs(count/travel-1.2)<.02)return true
 return [ratio,ratio/2].some(r=>{
  const rest=travel*r*3-count,steps=travel*r/40*65536
  return rest>1e-4&&rest<.02&&Math.abs(steps-Math.round(steps))<.01
 })
}
// Answer a wheel event with {pan:[dx,dy]} or {factor}. The previous answer goes
// back in: a flick runs through every speed, so what began as a swipe stays one
// until the trackpad falls silent, whatever its numbers look like.
function wheel(event,last=null,ratio=1){
 // Firefox only counts in lines when the mode is read before the distance.
 const {deltaMode,deltaX,deltaY,ctrlKey,metaKey,timeStamp:time}=event
 if(!deltaX&&!deltaY)return {...last,pan:null,factor:1}
 const unit=[1,33,300][deltaMode]||1,travel=Math.abs(deltaY)*unit
 const running=last&&time-last.time<180?last.kind:null
 const notch=!deltaX&&(!!deltaMode||notched(travel,Math.abs(event.wheelDeltaY||0),ratio))
 const turn=(kind,px,rate)=>({time,kind,factor:Math.exp(-Math.sign(deltaY)*px*rate)})
 // The first slow notches on a Mac are only 4 px. Let each of them show.
 if(notch&&(ctrlKey||running!=='swipe'))return turn('notch',Math.max(30,travel),.0015)
 // Pinching arrives as a wheel with Ctrl held, in hundredths of the scale.
 if(ctrlKey)return turn('pinch',travel,travel<50?.01:.0015)
 if(running!=='swipe'){
  if(running==='notch'&&!deltaX)return turn('notch',travel,.0015)
  if(metaKey)return turn('command',travel,.0015)
 }
 return {time,kind:'swipe',pan:[-deltaX*unit,-deltaY*unit]}
}
// Keep the plan point at the canvas centre when the canvas is resized.
function resize(offset,[oldWidth,oldHeight],[width,height]){
 return [offset[0]+(width-oldWidth)/2,offset[1]+(height-oldHeight)/2]
}
// True while the camera still shows the last automatic fit, so a resize may
// fit again without discarding a zoom or pan the user chose.
function same(a,b){
 return !!a&&!!b&&Math.abs(a.scale-b.scale)<=a.scale*1e-9&&
  Math.abs(a.offset[0]-b.offset[0])<.5&&Math.abs(a.offset[1]-b.offset[1])<.5
}
return {fit,meets,centre,clip,zoom,pan,edge,wheel,resize,same}
})()
if(typeof module!=='undefined')module.exports=globalThis.AtlasViewport
