// Transient SVG masks are local to the editing viewport, never a part of an asset.
(function(root){
'use strict'
function attach(canvas,button,draw){
 const ns='http://www.w3.org/2000/svg',defs=document.createElementNS(ns,'defs')
 canvas.prepend(defs)
 const slots=[]
 function slot(i){
  if(slots[i])return slots[i]
  const id='peek-mask-'+i,paint=id+'-light'
  defs.insertAdjacentHTML('beforeend','<radialGradient id="'+paint+'" gradientUnits="userSpaceOnUse">'+
    '<stop offset=".28" stop-color="#666"/><stop offset=".56" stop-color="#838383"/>'+
    '<stop offset="1" stop-color="white"/></radialGradient>'+
    '<mask id="'+id+'" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse"><rect fill="url(#'+paint+')"/></mask>')
  const mask=defs.lastElementChild
  return slots[i]={id,mask,rect:mask.firstElementChild,gradient:mask.previousElementSibling}
 }
 function release(s){
  if(!s?.node)return
  s.node.removeAttribute('mask')
  s.node.removeAttribute('opacity')
  s.node=null
 }
 function clear(){for(const s of slots)release(s)}
 function stack(e){
  const hits=[]
  for(const el of document.elementsFromPoint(e.clientX,e.clientY)){
   if(el===canvas)break
   const node=el.closest('.unit,.mapUnit')
   if(node?.parentNode!==draw||hits.includes(node))continue
   // The forecourt behind a house belongs to the house and is nothing else to be reached.
   if(!node.canPeek&&hits.some(n=>n.dataset.id===node.dataset.id))continue
   hits.push(node)
  }
  return hits
 }
 function set(node,rect){
  for(const k of ['x','y','width','height'])node.setAttribute(k,rect[k]+(k==='width'||k==='height'?8:-4))
 }
 function hover(e,except){
  if(!enabled()||e.pointerType==='touch'){clear();return}
  const hits=stack(e)
  const front=[]
  for(const n of hits){
   if(n.dataset.id===except)continue
   if(!n.canPeek)break
   front.push(n)
   if(front.length===2)break
  }
  for(let i=0;i<slots.length;i++)if(slots[i].node!==front[i])release(slots[i])
  for(const [i,node] of front.entries()){
   const s=slot(i),matrix=node.getScreenCTM()
   if(!matrix)continue
   const local=new DOMPoint(e.clientX,e.clientY).matrixTransform(matrix.inverse())
   const scale=Math.hypot(matrix.a,matrix.b),radius=92/scale
   if(s.node!==node){
    s.node=node
    const box=node.getBBox()
    // Avoid allocating a screen-sized offscreen mask for an extremely zoomed tower.
    if(box.width*box.height*scale*scale>3500000){
     node.setAttribute('opacity','.46')
     continue
    }
    set(s.mask,box);set(s.rect,box)
    node.setAttribute('mask','url(#'+s.id+')')
   }
   const g=s.gradient
   g.setAttribute('cx',local.x);g.setAttribute('cy',local.y);g.setAttribute('r',radius)
  }
 }
 const enabled=()=>button.getAttribute('aria-pressed')==='true'
 function behind(e,id){
  if(!enabled()||!e.shiftKey||!id)return id
  const nodes=stack(e)
  if(!nodes[0]?.canPeek)return id
  return nodes.find(n=>n.dataset.id!==id)?.dataset.id||id
 }
 // The next thing behind `from` at this place, and after the last one the front
 // again. What `skip` knows is not meant, such as the ground.
 function next(e,from,skip){
  const nodes=stack(e)
  if(!enabled()||!nodes[0]?.canPeek)return null
  const all=nodes.filter((n,i)=>!i||!skip(n.dataset.id)),at=all.findIndex(n=>n.dataset.id===from)
  return at<0||all.length<2?null:all[(at+1)%all.length]
 }
 button.onclick=()=>{button.setAttribute('aria-pressed',String(!enabled()));clear()}
 window.addEventListener('blur',clear)
 return {hover,clear,behind,next,enabled}
}
root.AtlasPeek={attach}
})(globalThis)
