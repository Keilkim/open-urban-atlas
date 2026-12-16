// Diagnostic frames contain only a small raster. Rebuild the visible vector
// layers from geometry; never copy page markup, labels or form contents.
(function(root){
'use strict'
const NS='http://www.w3.org/2000/svg'
const tags=new Set(['g','path','rect','polygon','polyline','circle','ellipse','line','use'])
const scalar=new Set(['x','y','x1','x2','y1','y2','width','height','cx','cy','r','rx','ry',
 'opacity','stroke-width','stroke-opacity','stroke-dashoffset','fill-opacity'])
const numbers=/^[-+0-9eE.,\s]+$/
const path=/^[-+0-9eE.,\sMmZzLlHhVvCcSsQqTtAa]+$/
const transform=/^(?:(?:translate|scale|rotate|matrix|skewX|skewY)\([-+0-9eE.,\s]+\)[\s,]*)+$/
const paint=/^(?:#[0-9a-f]{3,8}|none|transparent|white|black)$/i
const localPaint=/^var\(--(?:spill|room\d+|bulb),(#[0-9a-f]{3,8}|none)\)$/i
const keyword={'stroke-linecap':['round','butt','square'],'stroke-linejoin':['round','miter','bevel'],
 'fill-rule':['evenodd','nonzero'],'vector-effect':['non-scaling-stroke']}
function allowed(name,value){
 if(!value||value.length>48000)return false
 if(name==='d')return path.test(value)
 if(name==='points')return numbers.test(value)
 if(value.length>320)return false
 if(name==='transform')return transform.test(value)
 if(name==='fill'||name==='stroke')return paint.test(value)
 if(name==='stroke-dasharray')return numbers.test(value)
 if(scalar.has(name))return numbers.test(value)&&Number.isFinite(Number(value))
 return Object.hasOwn(keyword,name)&&keyword[name].includes(value)
}
function hidden(node){
 return node.matches('[hidden],[inert],[aria-hidden="true"],[data-private],[data-trace-ignore]')||
  node.style.display==='none'||node.style.visibility==='hidden'||node.getAttribute('display')==='none'||
  node.getAttribute('visibility')==='hidden'
}
function visible(node){
 if(!node||hidden(node))return false
 const style=getComputedStyle(node)
 return style.display!=='none'&&style.visibility==='visible'&&Number(style.opacity)>0
}

// Allow only references to shapes declared by the editor in this SVG.
// Reuse a sanitized shape once, with an anonymous ID. Nested uses are
// deliberately skipped to preclude cycles or exponential expansion.
function geometry(canvas,box){
 const local=id=>document.getElementById(id)
 const world=local('world'),library=local('libraryArt')
 if(!world||world.parentElement!==canvas||!visible(world))return ''
 const defs=[],symbols=new Map()
 let nodes=0,remaining=0,uses=0
 function use(node,depth){
  if(!library||library.parentElement!==canvas||uses++>=600)return ''
  const ref=node.getAttribute('href')
  if(!ref||ref.length>240||!/^#[a-zA-Z0-9_.-]+$/.test(ref))return ''
  if(!symbols.has(ref)){
   const target=local(ref.slice(1))
   if(!target||target.parentElement!==library||target.localName!=='g')return ''
   const id='s'+symbols.size
   const body=copy(target,depth+1,true)
   if(!body)return ''
   defs.push('<g id="'+id+'">'+body+'</g>')
   symbols.set(ref,id)
  }
  return symbols.get(ref)
 }
 function copy(node,depth=0,definition=false){
  if(++nodes>6500||remaining<=0||depth>12||node.namespaceURI!==NS)return ''
  const tag=node.localName
  if(!tags.has(tag)||node.attributes.length>32||hidden(node))return ''
  let attrs=''
  for(const attr of node.attributes){
   if(attr.namespaceURI)continue
   // Symbols use local CSS variables for window and lamp colours.
   // Keep their safe fallback instead of the SVG default (opaque black).
   const value=attr.name==='fill'?localPaint.exec(attr.value)?.[1]??attr.value:attr.value
   if(allowed(attr.name,value))attrs+=' '+attr.name+'="'+value+'"'
  }
  remaining-=attrs.length+24
  if(remaining<0)return ''
  if(tag==='use'){
   const id=definition?'':use(node,depth)
   return id?'<use href="#'+id+'"'+attrs+'/>':''
  }
  if(tag!=='g')return '<'+tag+attrs+'/>'
  let body=''
  for(let child=node.firstElementChild;child&&nodes<6500&&remaining>0;child=child.nextElementSibling){
   body+=copy(child,depth+1,definition)
  }
  return body?'<g'+attrs+'>'+body+'</g>':''
 }
 // Capture the editing feedback first so dense streets cannot exhaust its
 // budget. Paint it last, in the same order as the editor.
 function layer(id){
  const node=local(id)
  if(!node||node.parentElement!==world||!visible(node))return ''
  const alpha=Number(getComputedStyle(node).opacity)
  return '<g opacity="'+alpha+'">'+copy(node)+'</g>'
 }
 remaining=100000
 const guides=['highlight','snapGuide','alignmentGuide','blockedEdge'].map(layer).join('')
 remaining=120000
 const ghost=layer('ghost')
 remaining=750000
 let streets=''
 const draw=local('draw')
 if(draw&&draw.parentElement===world&&visible(draw)){
  let count=0
  for(let n=draw.firstElementChild;n&&count++<1800&&nodes<6500&&remaining>0;n=n.nextElementSibling){
   if(n.localName!=='g'||!visible(n))continue
   const r=n.getBoundingClientRect()
   if(r.right<box.left||r.left>box.right||r.bottom<box.top||r.top>box.bottom)continue
   streets+=copy(n)
  }
 }
 const t=world.getAttribute('transform')
 let grid=''
 const rect=local('gridRect'),pattern=local('grid')
 const matrix=pattern?.getAttribute('patternTransform')
 if(rect?.parentElement===canvas&&visible(rect)&&pattern?.ownerSVGElement===canvas&&allowed('transform',matrix)){
  defs.push('<pattern id="p" patternUnits="userSpaceOnUse" width="56" height="32" patternTransform="'+matrix+'">'+
   '<path d="M0 16 28 0 56 16 28 32Z" fill="none" stroke="#a7b9c2" stroke-width="1"/></pattern>')
  grid='<rect width="100%" height="100%" fill="url(#p)" opacity=".32"/>'
 }
 return '<defs>'+defs.join('')+'</defs><g'+(allowed('transform',t)?' transform="'+t+'"':'')+'>'+
  streets+ghost+guides+'</g>'+grid
}

// Approximate the tool chrome from visible bounds only. Keys, control
// labels, search terms and asset thumbnails never enter the image.
function chrome(width,height){
 let out='',left=180
 const rectangle=(r,fill,radius,bounds)=>{
  const x=Math.max(0,r.left,bounds.left),y=Math.max(0,r.top,bounds.top)
  const w=Math.min(width,r.right,bounds.right)-x,h=Math.min(height,r.bottom,bounds.bottom)-y
  if(w>1&&h>1)out+='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+radius+
    '" fill="'+fill+'" stroke="#d5dbe3"/>'
 }
 const areas=['header.topbar','#library','#startHere','#workspace > .floating','#inspector','#lightPanel','#paletteDirections']
 for(const selector of areas)for(const node of document.querySelectorAll(selector)){
  if(!visible(node))continue
  const box=node.getBoundingClientRect()
  rectangle(box,node.id==='library'?'#f4f6f9':'#ffffff',node.matches('header,aside')?0:12,box)
  const tiles=node.id==='library'?document.getElementById('streetTools')?.getBoundingClientRect():null
  for(const b of node.querySelectorAll('button')){
   if(--left<0)break
   const r=b.getBoundingClientRect()
   if(!r.width||!r.height||!visible(b))continue
   const active=b.matches('[aria-pressed="true"],[aria-expanded="true"],.mainAction,.active')
   rectangle(r,active?'#3083d8':'#e6ebf1',7,tiles&&b.closest('#tiles')?tiles:box)
  }
 }
 return out
}
async function capture(){
 let url
 try{
  const canvas=document.getElementById('canvas'),W=root.innerWidth,H=root.innerHeight
  if(!W||!H||document.hidden||canvas?.namespaceURI!==NS||!visible(canvas))return ''
  const box=canvas.getBoundingClientRect()
  if(!box.width||!box.height||box.right<=0||box.bottom<=0||box.left>=W||box.top>=H)return ''
  const scale=Math.min(600/W,860/H,1)
  const bitmap=document.createElement('canvas')
  bitmap.width=Math.max(1,Math.round(W*scale))
  bitmap.height=Math.max(1,Math.round(H*scale))
  const ctx=bitmap.getContext('2d',{alpha:false})
  if(!ctx)return ''
  const background=getComputedStyle(canvas).backgroundColor
  const sky=/^rgb\([0-9,\s]+\)$/.test(background)?background:'#ffffff'
  const svg='<svg xmlns="'+NS+'" width="'+bitmap.width+'" height="'+bitmap.height+'" viewBox="0 0 '+W+' '+H+'" preserveAspectRatio="none">'+
   '<rect width="100%" height="100%" fill="#f1f4f8"/><svg x="'+box.left+'" y="'+box.top+'" width="'+box.width+
   '" height="'+box.height+'" overflow="hidden"><rect width="100%" height="100%" fill="'+sky+'"/>'+
   geometry(canvas,box)+'</svg>'+chrome(W,H)+'</svg>'
  url=URL.createObjectURL(new Blob([svg],{type:'image/svg+xml'}))
  const image=new Image()
  const loaded=await new Promise(resolve=>{
   const finish=ok=>{clearTimeout(timer);image.onload=image.onerror=null;resolve(ok)}
   const timer=setTimeout(()=>finish(false),1600)
   image.onload=()=>finish(true)
   image.onerror=()=>finish(false)
   image.src=url
  })
  if(!loaded)return ''
  ctx.drawImage(image,0,0)
  for(const quality of [.7,.46,.28]){
   const jpeg=bitmap.toDataURL('image/jpeg',quality)
   if(jpeg.startsWith('data:image/jpeg;base64,')&&jpeg.length<98000)return jpeg
  }
 }catch{
  // Frame capture must never interrupt an edit.
 }finally{
  if(url)URL.revokeObjectURL(url)
 }
 return ''
}
root.AtlasTraceFrame={capture}
})(globalThis)
