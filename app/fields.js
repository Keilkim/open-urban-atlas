// The property panel is written anew after every edit. Keep the controls that
// are still there, so that the keyboard stays in its field, the panel keeps
// its place and a press on the next control is not lost with the old one.
window.AtlasFields=(()=>{
'use strict'
const handlers=['onclick','onchange','oninput','onkeydown']
// A row is recognized by the first control in it.
function key(node){
 if(node.nodeType!==1)return ''
 const named=node.matches('[id],[data-dimension],[data-island]')?node:node.querySelector('[id],[data-dimension],[data-island]')
 return named?named.id||JSON.stringify(named.dataset):''
}
const alike=(a,b)=>!!a&&a.nodeName===b.nodeName&&key(a)===key(b)&&a.type===b.type
function sync(node,want){
 if(node.nodeType!==1){
  if(node.data!==want.data)node.data=want.data
  return
 }
 for(const {name} of [...node.attributes]){
  // The browser owns the state of an opened section.
  if(!want.hasAttribute(name)&&name!=='open')node.removeAttribute(name)
 }
 for(const {name,value} of want.attributes)if(node.getAttribute(name)!==value)node.setAttribute(name,value)
 for(const name of handlers)node[name]=null
 update(node,want)
 if(node.matches('select'))node.selectedIndex=want.selectedIndex
 else if(node.matches('[type=checkbox],[type=radio]'))node.checked=want.checked
 else if(node.matches('input')&&node.value!==want.value)node.value=want.value
}
function update(node,next){
 let at=node.firstChild
 for(const want of [...next.childNodes]){
  let found=at
  // Look ahead only for a named control. Plain text has no identity.
  if(key(want))while(found&&!alike(found,want))found=found.nextSibling
  if(!alike(found,want)){node.insertBefore(want,at);continue}
  while(at!==found){
   const gone=at
   at=at.nextSibling
   gone.remove()
  }
  at=found.nextSibling
  sync(found,want)
 }
 while(at){
  const gone=at
  at=at.nextSibling
  gone.remove()
 }
}
function fill(panel,html,keep){
 if(!keep){
  const {hidden}=panel
  panel.innerHTML=html
  // Shown again, a panel would go back to where the last object was scrolled to.
  panel.hidden=false;panel.scrollTop=0;panel.hidden=hidden
  return
 }
 const next=document.createElement('template')
 next.innerHTML=html
 update(panel,next.content)
}
const number=node=>node.matches('input[type=number]')
const edited=node=>node.matches('input:not([type=checkbox],[type=color],[type=range]),textarea')&&node.value!==node.defaultValue
function attach(panel,{undo,leave}){
 // Select the accepted number. The next digits then replace it.
 panel.addEventListener('change',e=>{
  if(number(e.target)&&e.target===document.activeElement)e.target.select()
 })
 // A wheel turns the number under the pointer in some browsers.
 panel.addEventListener('wheel',e=>{
  if(!number(e.target)||e.target!==document.activeElement)return
  e.preventDefault()
  panel.scrollTop+=e.deltaY
 },{passive:false})
 panel.addEventListener('keydown',e=>{
  const field=e.target
  if(e.isComposing||e.altKey||!field.matches('input,select,textarea'))return
  if(e.key==='Escape'){
   e.preventDefault();e.stopPropagation()
   if(edited(field)){field.value=field.defaultValue;field.select()}
   else leave()
  }else if((e.ctrlKey||e.metaKey)&&['KeyZ','KeyY'].includes(e.code)&&!edited(field)){
   // Text that was only typed belongs to the field. Everything else is an edit of the drawing.
   e.preventDefault();e.stopPropagation()
   undo(e.code==='KeyZ'&&!e.shiftKey)
  }
 })
}
return {fill,attach}
})()
