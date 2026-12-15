// One non-modal list for toolbar choices. The select remains the source of
// option labels and values, including categories added by the editor.
window.AtlasChoices=(()=>{
'use strict'
const list=document.createElement('div')
list.id='choiceList'
list.setAttribute('role','listbox')
list.hidden=true
document.body.append(list)
let current=null,index=-1

function close(){
 if(!current)return
 current.button.setAttribute('aria-expanded','false')
 current.button.removeAttribute('aria-activedescendant')
 list.hidden=true
 current=null
}
function highlight(i){
 index=Math.max(0,Math.min(i,list.children.length-1))
 const option=list.children[index]
 current.button.setAttribute('aria-activedescendant',option.id)
 for(const row of list.children)row.classList.toggle('highlight',row===option)
 option.scrollIntoView({block:'nearest'})
}
function open(field){
 close()
 const {select,button}=field
 current=field
 button.focus({preventScroll:true})
 button.setAttribute('aria-expanded','true')
 list.setAttribute('aria-label',select.getAttribute('aria-label'))
 list.replaceChildren(...Array.from(select.options,(option,i)=>{
  const row=document.createElement('div')
  row.id='choice-'+i
  row.setAttribute('role','option')
  row.setAttribute('aria-selected',String(option.selected))
  row.dataset.value=option.value
  row.textContent=option.label
  return row
 }))
 // Keep the trigger row and the toolbar above it exposed when possible.
 const box=button.getBoundingClientRect(),gap=6
 const above=box.top-2*gap,below=innerHeight-box.bottom-2*gap
 list.hidden=false
 list.style.minWidth=Math.max(138,box.width)+'px'
 const up=below<165&&above>below
 list.style.maxHeight='min(330px,'+(up?above:below)+'px)'
 list.style.top=(up?box.top-gap-list.offsetHeight:box.bottom+gap)+'px'
 list.style.left=Math.min(innerWidth-list.offsetWidth-gap,box.left)+'px'
 highlight(select.selectedIndex)
}
function choose(value){
 const {select}=current
 close()
 if(select.value===value)return
 select.value=value
 select.dispatchEvent(new Event('change',{bubbles:true}))
}
function attach(select){
 const button=document.createElement('button')
 button.type='button'
 button.id=select.id+'Button'
 button.className='choice'
 button.setAttribute('role','combobox')
 button.setAttribute('aria-haspopup','listbox')
 button.setAttribute('aria-controls',list.id)
 button.setAttribute('aria-expanded','false')
 button.setAttribute('aria-label',select.getAttribute('aria-label'))
 const label=document.createElement('span')
 button.append(label)
 select.hidden=true
 select.after(button)
 function sync(){
  label.textContent=select.selectedOptions[0]?.label||''
  button.title=select.title||label.textContent
  button.classList.toggle('filtered',!!select.value&&select.closest('#filters')!==null)
 }
 sync()
 select.addEventListener('change',sync)
 const field={select,button}
 button.onclick=()=>current===field?close():open(field)
 button.onkeydown=e=>{
  if(e.isComposing||e.metaKey||e.ctrlKey)return
  if(e.key==='Tab'){close();return}
  const expanded=current===field
  if(!expanded&&!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return
  if(e.key==='Escape')close()
  else if(e.key==='Enter'||e.key===' ')choose(list.children[index].dataset.value)
  else if(['ArrowDown','ArrowUp','Home','End'].includes(e.key)){
   if(!expanded)open(field)
   if(e.key==='Home')highlight(0)
   else if(e.key==='End')highlight(list.childElementCount-1)
   else if(expanded)highlight(index+(e.key==='ArrowDown'?1:-1))
  }else if(e.key.length===1){
   const match=Array.from(select.options).findIndex(o=>o.label.startsWith(e.key))
   if(match>=0)highlight(match)
  }else if(e.key!=='Backspace'&&e.key!=='Delete')return
  e.preventDefault()
 }
 return sync
}
list.onmousedown=e=>{if(e.target!==list)e.preventDefault()}
list.onclick=e=>{
 const row=e.target.closest('[role=option]')
 if(row&&current)choose(row.dataset.value)
}
// Close on the way to the new target; never consume or replay its click.
for(const event of ['pointerdown','focusin'])document.addEventListener(event,e=>{
 if(current&&!current.button.contains(e.target)&&!list.contains(e.target))close()
},true)
window.addEventListener('resize',close)
window.addEventListener('blur',close)
return {attach}
})()
