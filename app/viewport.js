// Pure camera arithmetic for the plan canvas: fitting, zooming, panning and
// keeping the view steady when the canvas changes size.
globalThis.AtlasViewport=(()=>{
'use strict'
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n))
// Fit a plan box [x,y,w,h] inside the canvas. The gutter reserves space for
// the side controls, and the vertical margin for the toolbars.
function fit([x,y,w,h],width,height,gutter){
 const scale=Math.max(.0005,Math.min((width-gutter)/Math.max(25000,w),(height-146)/Math.max(h,18500)))
 return {scale,offset:[width/2-(x+w/2)*scale,height/2-(y+h/2)*scale]}
}
// Zoom about a screen point so the plan point under it stays in place.
function zoom({scale,offset},factor,[x,y],[min,max]){
 const next=clamp(scale*factor,min,max)
 return {scale:next,offset:[x-(x-offset[0])*next/scale,y-(y-offset[1])*next/scale]}
}
function pan(offset,dx,dy){return [offset[0]+dx,offset[1]+dy]}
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
return {fit,zoom,pan,resize,same}
})()
if(typeof module!=='undefined')module.exports=globalThis.AtlasViewport
