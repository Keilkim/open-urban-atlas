// Scene paint is kept separate from the versioned source artwork.
window.AtlasInks=(()=>{
'use strict'
const {colors}=window.ATLAS, ns='http://www.w3.org/2000/svg'
const paper='#ffffff', modes=['diagram','mono','original']
const defaults={diagram:[32,46],mono:[30,45],original:[22,34]}
function preset(mode){
 const [innerWidth,outerWidth]=defaults[mode]
 const style={...colors}
 if(mode!=='original'){
  for(const key of Object.keys(style))style[key]=paper
  Object.assign(style,{innerStroke:'#42484d',outerStroke:'#1e252b',sharedSeam:'#e5e5e4'})
  if(mode==='diagram')Object.assign(style,{
   innerStroke:'#303941',outerStroke:'#171e25',sharedSeam:'#e6e5e3',
   buildingFill:'#d6e2f1',roofFill:'#acc0dd',windowFill:'#ffffff',
   glassFill:'#eaf1f9',metalFill:'#f7f9fc',roadFill:'#e6e5e3',sidewalkFill:'#f1f0ee',
   curbFill:'#ffffff',tactileFill:'#e4e6e8',personFill:'#fff6d5',personStroke:'#977322'
  })
 }
 return {ink:{mode,innerWidth,outerWidth},style,strokeScale:1}
}
function hex(value){
 if(typeof value!=='string'||!/^#[0-9a-f]{6}$/i.test(value))throw Error('색상은 #과 6자리 16진수로 입력하세요.')
 return value.toLowerCase()
}
// Old scenes do not have an ink record. Keep their original paint and line scale.
function readInk(raw,global=false){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))throw Error('채움과 선 설정을 확인하세요.')
 const ink={}
 if(global){
  if(!modes.includes(raw.mode))throw Error('지원하지 않는 스타일이에요.')
  ink.mode=raw.mode
  if(raw.accentPeople===false)ink.accentPeople=false
 }
 for(const key of ['innerWidth','outerWidth']){
  if(!global&&!Object.hasOwn(raw,key))continue
  const value=raw[key]
  if(!Number.isInteger(value)||value<0||value>100)throw Error('선 굵기는 0~100 범위로 지정하세요.')
  ink[key]=value
 }
 for(const key of global?['fill']:['fill','innerStroke','outerStroke']){
  if(Object.hasOwn(raw,key))ink[key]=hex(raw[key])
 }
 return ink
}
function current(scene){
 if(scene.ink)return scene.ink
 return {mode:'original',innerWidth:22,outerWidth:Math.min(100,Math.round(34*(scene.strokeScale||1)))}
}
function effective(scene,code,local){
 const global=current(scene),people=global.accentPeople!==false&&code?.startsWith('people.')&&scene.style.personStroke
 return {...global,innerStroke:people||scene.style.innerStroke,outerStroke:people||scene.style.outerStroke,...local}
}
function shade(c,f){
 return '#'+c.slice(1).match(/../g).map(k=>Math.min(255,Math.round(parseInt(k,16)*f)).toString(16).padStart(2,'0')).join('')
}
const variants={
 'people.walking':[['#e86b36','#f68846'],['#247985','#3e99ad'],['#dca11c','#e6b034'],['#9563aa','#b38fc6']],
 'people.sitting':[['#e86b36','#f68846'],['#247985','#3e99ad'],['#dca11c','#e6b034'],['#9563aa','#b38fc6']],
 'vehicle.car':[['#76c9ed','#ace4fa'],['#cacecd','#f5f6f0'],['#bbe0d0','#e3f5ec'],['#f6886b','#ffaf8e']]
}
function variantColors(code,n){
 const swatches=new Map(),source=variants[code]
 if(source&&n)source[0].forEach((c,i)=>{
  for(const f of [1,.77,.82,.9,.95])swatches.set(shade(c,f),shade(source[n][i],f))
 })
 return swatches
}
// Read each projection once. Preserve drawing order so an opaque front face still hides the back.
const shapes=new Map(),oriented=new WeakMap()
function source(code,angle,model){
 const key=model||code+angle, cache=model?oriented:shapes
 if(cache.has(key))return cache.get(key)
 const svg=document.createElementNS(ns,'svg')
 svg.innerHTML=model?model.body:window.VIEWS[code][angle]
 const cut=model?null:window.INNER_EDGES[code]?.[angle]
 let index=0,rider=false
 const list=Array.from(svg.firstElementChild.children,(el,i)=>{
  if(model?.rider?.[i])rider=model.rider[i].startsWith('rider-')
  const tag=el.localName
  const edge=tag==='polygon'?cut?.[index++]:undefined
  return {tag,edge,rider,points:el.getAttribute('points'),fill:el.getAttribute('fill'),
   stroke:el.getAttribute('stroke'),width:Number(el.getAttribute('stroke-width')),
   face:el.dataset.fill,line:el.dataset.stroke,shade:Number(el.dataset.fillShade||1),
   opacity:el.getAttribute('opacity'),text:tag==='text'?el.outerHTML:''}
 })
 cache.set(key,list)
 return list
}
const brick=new Set(['#ad604a','#ba705a','#914c3b','#e8966c','#f0ad7b','#be6045'])
// Dark hair is filled with the line colour in line drawings, grey hair stays open.
const plate=new Set(['#1b8076','#d3f3f2'])
const hair=new Set(['#4a3a37','#5b4037','#3d3436'])
const texture=new Set(['#ce8c71','#fcb68b','#dd9980','#ffcf9d'])
function faceRole(code,p){
 if(p.face)return p.face
 if(code.startsWith('people.'))return 'personFill'
 if(code==='road.straight'||code.startsWith('traffic_control.marking.'))return 'laneMarking'
 if(code.startsWith('curb.'))return 'curbFill'
 if(code.startsWith('sidewalk.tactile'))return 'tactileFill'
 if(code.startsWith('building.')){
  if(p.fill==='#a55643'||p.fill==='#d57650')return 'buildingFill'
  if(['#f4bb68','#396872','#c68052','#ffe2a1','#93d7d6','#de995a','#4e8890'].includes(p.fill))return 'windowFill'
 }
 return ''
}
// Landmarks rise to hundreds of metres. Scale their strokes with the body so a
// view that fits the whole tower still shows its lines.
function strokeGain(code){
 if(!code.startsWith('landmark.'))return 1
 return Math.max(1,Math.max(...window.ATLAS.items[code].design.dimensions)/40000)
}
// Gilded panes at every shade step of art/landmark.js. They light up at night.
const gilt=new Set(Array.from({length:26},(_,i)=>shade('#f3cf7c',(25+i)/50)))
// Curved landmark walls have no edges to draw, so diagrams keep the face shading.
// Colours outside the shared palette become a matching tint of the diagram blue.
function landmarkFill(p,role,style,ink){
 if(ink.fill)return p.face?shade(ink.fill,p.shade):ink.fill
 if(ink.mode==='mono')return paper
 if(role)return shade(style[role]||paper,p.shade)
 const [r,g,b]=p.fill.slice(1).match(/../g).map(k=>parseInt(k,16))
 const light=(r*.3+g*.59+b*.11)/255
 return '#'+[118,146,184].map(n=>Math.round(n+(255-n)*light).toString(16).padStart(2,'0')).join('')
}
// A wooded hill has no edges that show its shape, so the drawing in lines keeps its light
// and shade as greys: crowns and granite are paper, the ground between the trees is darker.
const greys=[[['#6cb681','#62ab77','#7dbe80','#58a06f','#e9a83f','#dd8240','#cf6444','#9ab566'],'#ffffff','#d2dadf'],
 [['#4c9474','#43896b','#569d78','#3f8066'],'#edf1f4','#cbd4da'],[['#d3d6cf','#c9cdc6','#dcded7','#cdd1ca','#d5d8d1'],'#ffffff','#c2cbd1'],
 [['#79b47c','#a89f62'],'#e3e8eb','#bfc9cf'],[['#a9cf86','#c9c480'],'#eef1f2','#eef1f2'],[['#8d644c','#b8694a'],'#c3cacf','#c3cacf']]
const steps=[1.1,1.05,1,.95,.9,.85,.8,.78,.75,.7],hillTone=new Map(greys.flatMap(([list,light,dark])=>list.flatMap(c=>steps.map(f=>{
 const t=Math.min(1,Math.max(0,(1-f)/.3))
 return [shade(c,f),'#'+[1,3,5].map(i=>Math.round(parseInt(light.slice(i,i+2),16)*(1-t)+parseInt(dark.slice(i,i+2),16)*t).toString(16).padStart(2,'0')).join('')]
}))))
// These draw their outer line themselves and leave it open where the next piece goes on.
const selfLined=new Set(['landscape.hedge','landscape.grass','landscape.mountain'])
function body(code,angle,vi,scene,ink,tiled,id,model){
 const {style}=scene,flat=ink.mode!=='original'||ink.fill
 const legacy=!scene.ink&&!ink.fill&&!ink.local
 const rawLines=legacy||(!flat&&ink.innerWidth===22&&ink.outerWidth===34&&
  ink.innerStroke===colors.innerStroke&&ink.outerStroke===colors.outerStroke)
 const palette=variantColors(code,vi),lined=selfLined.has(code),path=!model&&!lined&&window.OUTLINES[code][angle]
 const person=code.startsWith('people.'),landmark=code.startsWith('landmark.'),building=landmark||code.startsWith('building.')
 const signal=code==='traffic_control.signal.head'||code==='traffic_control.signal.countdown'
 const facade=building||code.startsWith('vehicle.')
 const {innerStroke:inner,outerStroke:outer}=ink,gain=strokeGain(code)
 const inside=ink.innerWidth*gain,outside=ink.outerWidth*gain
 const riderAccent=model?.rider&&ink.accentPeople!==false&&!ink.local&&style.personStroke
 const fragments=[]
 const stroke=(c,w,role='innerStroke')=>w?' stroke="'+c+'" stroke-width="'+w+'" data-stroke="'+role+'"':''
 // A road or paving module has no exposed side at a join inside the intersection.
 const joined=tiled&&(code==='sidewalk.paving'||code==='road.straight')
 // Keep one complete symbol for thumbnails and export. The scene can also
 // reference its individual walls without duplicating their geometry.
 // A deferred baked tile may finish loading after the camera has moved.
 const layers=model?model.layers:window.AtlasShelter.layers(code,angle,false)
 // Baked edge paths cannot be reused at another bearing. Underpaint
 // the silhouette in each depth layer, then cover its interior with
 // the actual faces. No SVG filter or bitmap is needed on export.
 const contours=model&&!rawLines&&outside&&!joined&&!lined
 let contour='',limbs='',start=0
 // Faces cover the inner half of this line. It has to look as wide as the one on top of the saved views.
 const rim=outside*(code==='street_furniture.fence'?1.3:1.9)
 function finishContour(){
  if(contour||limbs)fragments[start]=(contour&&'<path d="'+contour+'" fill="none"'+stroke(outer,rim,'outerStroke')+'/>')+limbs
  contour=limbs=''
 }
 if(contours&&!layers)fragments.push('')
 let index=0
 for(const p of source(code,angle,model)){
  if(layers){
   const layer=layers.starts[index++]
   if(layer){
    if(index>1){finishContour();fragments.push('</g>')}
    fragments.push('<g class="cityShape" id="'+id+'-part-'+layer+'">')
    if(contours)start=fragments.push('')-1
   }
  }
  if(p.tag==='text'){
   if(!flat||inside)fragments.push(flat?p.text.replace(/fill="#[\da-f]{6}"/i,'fill="'+inner+'"'):p.text)
   continue
  }
  const role=p.rider?'personFill':faceRole(code,p)
  // Retain the dark lenses in line drawings. Active LEDs stay luminous
  // at night, outside the six-digit scene material replacement table.
  if(signal&&(p.fill==='#36f3bd'||p.stroke==='#36f3bd')){
   const led=ink.mode==='mono'?paper:'rgb(54,243,189)'
   fragments.push(p.tag==='polyline'?'<polyline points="'+p.points+'" fill="none"'+stroke(led,p.width,'signal')+'/>':
     '<polygon points="'+p.points+'" fill="'+led+'"/>')
   continue
  }
  if(signal&&['#101c25','#15242d','#38444d','#172533'].includes(p.fill)){
   fragments.push('<polygon points="'+p.points+'" fill="'+(ink.mode==='mono'?inner:p.fill)+'"/>')
   continue
  }
  const fill=flat?(landmark&&p.tag==='polygon'?landmarkFill(p,role,style,ink):
    p.tag==='polygon'&&hair.has(p.fill)&&(person||p.rider)?p.rider&&riderAccent||inner:
    code==='landscape.mountain'&&ink.mode==='diagram'&&!ink.fill&&hillTone.get(p.fill)||ink.fill||style[role]||paper):
    (p.face?shade(style[p.face],p.shade):palette.get(p.fill)||p.fill)
  if(p.tag==='polyline'){
   let line
   if(rawLines)line=stroke(style[p.line]||p.stroke,p.width,p.line||'detail')
   else if(lined&&p.line==='outerStroke'){
    if(!outside)continue
    line=stroke(outer,outside,'outerStroke')
   }else if(p.width>=75&&!p.line){
    // Thick painted parts, including limbs and tree branches, have their own silhouette.
    if(p.rider&&p.stroke==='#283d50')line=stroke(riderAccent||outer,p.width+outside*.7,'outerStroke')
    else line=stroke(flat?fill:p.stroke,p.width,'body')
    if(contours&&!p.rider)limbs+='<polyline points="'+p.points+'" fill="none"'+stroke(outer,p.width+rim,'outerStroke')+'/>'
   }else{
    if(!inside||flat&&building&&texture.has(p.stroke))continue
    line=p.line==='sharedSeam'?stroke(style.sharedSeam,p.width*inside/22,'sharedSeam'):
      stroke(p.rider&&riderAccent||inner,Math.min(1.2,p.width/20)*inside)
   }
   fragments.push('<polyline points="'+p.points+'" fill="none"'+line+'/>')
   continue
  }
  if(flat&&building&&brick.has(p.fill))continue
  // Keep the glass and its reflections translucent in diagrams too.
  const tint=p.opacity&&(!flat||layers||code===window.AtlasAvenue.vent||code==='building.construction')?' opacity="'+p.opacity+'"':''
  let line='',detail=''
  if(rawLines){
   if(p.width)line=stroke(style[p.line]||p.stroke,p.width*(scene.strokeScale||1),p.line)
  }else if(p.rider){
   line=stroke(riderAccent||inner,Math.max(inside*.45,outside*.6))
  }else if(inside){
   // A single polygon may contribute only some of its edges to the inside drawing.
   const factor=p.width&&flat&&facade?Math.max(.8,p.width/20):p.width/20
   const w=inside*Math.min(1,factor)*(flat&&person ? .45 : 1)
   if(p.edge===undefined)line=stroke(inner,w)
   else if(p.edge&&w)detail='<path d="'+p.edge+'" fill="none"'+stroke(inner,w)+'/>'
   if(flat&&!p.width&&building&&p.fill==='#344854')line=stroke(inner,inside*.75)
   if(flat&&code==='sidewalk.tactile.dot'&&p.fill==='#ffe57b')line=stroke(inner,inside*.25)
   if(flat&&code==='road.straight'&&role==='laneMarking')line=stroke(inner,inside*.55)
  }
  // The plate inside a fence is no part of its outline.
  if(contours&&!p.rider&&!(code==='street_furniture.fence'&&plate.has(p.fill)))contour+='M'+p.points+'Z'
  const material=building&&(role==='windowFill'||landmark&&gilt.has(p.fill))?'var(--room2,'+fill+')':
    code==='street_furniture.streetlight'&&p.fill==='#ffe8a3'?'var(--bulb,'+fill+')':fill
  fragments.push('<polygon points="'+p.points+'" fill="'+material+'"'+line+tint+'/>',detail)
 }
 finishContour()
 const outline=!rawLines&&outside&&!joined&&path?stroke(outer,outside,'outerStroke'):''
 if(layers)fragments.push('</g>',window.AtlasShelter.faces(id,code,angle,outline,layers))
 if(outline)fragments.push('<path d="'+path+'" fill="none"'+outline+'/>')
 return fragments.join('')
}
function special(options,scene,ink,angle){
 const groundScale=window.AtlasBearing?.g??1
 const {style}=scene
 if(options.round){
  return '<ellipse rx="2572" ry="'+(1485*groundScale)+'" fill="'+(ink.fill||style.curbFill)+'" stroke="'+ink.outerStroke+'" stroke-width="'+(scene.ink||ink.local?ink.outerWidth:105)+'"/>'+
   '<ellipse rx="2270" ry="'+(1310*groundScale)+'" fill="'+(ink.fill||style.vegetationFill)+'" stroke="'+ink.innerStroke+'" stroke-width="'+(scene.ink||ink.local?ink.innerWidth:0)+'"/>'
 }
 // The plain centre of a junction is a square in the street plane.
 const [u,v]=window.AtlasBearing.camera(angle)
 const corners=[[-3605,-3605],[3605,-3605],[3605,3605],[-3605,3605]]
 const path=corners.map(([x,y])=>Math.round((v*x-u*y)*.8660254)+' '+Math.round((u*x+v*y)/2*groundScale)).join('L')
 return '<path d="M'+path+'Z" fill="'+(ink.fill||style.roadFill)+'"/>'
}
// Curbs, stripes and road slabs end at two stations. Move each end along the ground
// axis without scaling a vertical face or the thickness of an end cap.
function stretchGround(node,{shift,slope}){
 const project=(_,x,sep,y)=>{
  const delta=shift*Math.sign(Number(x)+Number(y)/slope)
  return [Number(x)+delta,Number(y)+delta*slope].map(n=>+n.toFixed(2)).join(sep)
 }
 for(const el of node.querySelectorAll('polygon,polyline,path')){
  const key=el.localName==='path'?'d':'points'
  el.setAttribute(key,el.getAttribute(key).replace(/(-?[\d.]+)([ ,])(-?[\d.]+)/g,project))
 }
}
// Only build definitions for visible projections. Raw thumbnails remain tied to the source pack.
function library(host){
 const raw={style:colors},cache=new Map()
 const pitchSuffix=()=>window.AtlasBearing?.tilted?'-pitch'+String(window.AtlasBearing.pitch).replace('.','_'):''
 let generation=0,signature='',compoundId=0
 function refresh(scene){
  const sig=JSON.stringify([scene.style,scene.ink,scene.strokeScale])
  const changed=signature!==sig
  if(changed){
   for(const [key,entry] of cache)if(!entry.preview){entry.node.remove();cache.delete(key)}
   signature=sig
  }
  generation++
  return changed
 }
 function symbol(scene,p,angle,vi,root,preview,stretch){
  angle=window.AtlasBearing?.normal(angle)??angle
  const oblique=angle%90!==45||!!window.AtlasBearing?.tilted
  const rawPreview=preview===true
  if(rawPreview)scene=raw
  const local=root.ink,ink=effective(scene,p.code,local)
  ink.local=!!local
  const tile=root.code.startsWith('road.intersection.')
  const kind=p.options.round?'round':p.options.unmarked?'unmarked':''
  const rider=p.code==='vehicle.bicycle'&&p.options.rider===true
  // A changed size is drawn again. Scaling the picture would distort it.
  const sized=window.AtlasSizes.key(p.code,p.options)
  // A piece of a hedge or a lawn that touches the next one, see AtlasModuleRow.joints.
  const joined=!preview&&p.options.joined
  if(!variants[p.code]||ink.mode!=='original'||ink.fill)vi=0
  const override=local?[ink.fill||'multi',ink.innerStroke,ink.outerStroke,ink.innerWidth,ink.outerWidth].join('-').replaceAll('#',''):''
  const id=[rawPreview?'preview':'shape',p.code.replaceAll('.','-'),String(angle).replace('.','_'),vi,tile?'tile':'',kind,rider?'rider':'',
   sized||(stretch||oblique&&p.options.widthMm?p.options.widthMm:''),joined?'on'+joined.sides+'-'+joined.pattern:'',override].filter(v=>v!=='').join('-')+pitchSuffix()
  let entry=cache.get(id)
  if(!entry){
   const node=document.createElementNS(ns,'g')
   node.id=id
   node.setAttribute('class','cityShape')
   node.setAttribute('stroke-linecap','round')
   node.setAttribute('stroke-linejoin','round')
   host.append(node)
   const ratio=!sized&&oblique&&p.options.widthMm?p.options.widthMm/window.ATLAS.items[p.code].design.dimensions[0]:1
   const model=(oblique||rider||sized||joined)&&window.AtlasMapModels.draw(p.code,angle,ratio,p.options)
   const draw=()=>{
    // The outline of a drawing that is used as it comes, see covers.js.
    if(!model&&!kind&&!stretch)node._outline=window.OUTLINES[p.code]?.[angle]
    node.innerHTML=kind?special(p.options,scene,ink,angle):body(p.code,angle,vi,scene,ink,tile,id,model)
    if(stretch&&!oblique)stretchGround(node,stretch)
   }
   if(oblique||rider||sized||joined||kind||!window.AtlasArtwork?.lazy)draw()
   else{
    if(!window.VIEWS[p.code]){
     const [x,y,w,h]=window.ATLAS.items[p.code].views[angle].bounds
     node.innerHTML='<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="120" fill="#82949f" opacity=".16"/>'
    }
    window.AtlasArtwork.bind(node,p.code,draw)
   }
   entry={node,preview:rawPreview,key:id,oblique,bounds:model?.bounds}
   cache.set(id,entry)
  }
  if(preview)entry.retained=true
  entry.generation=generation
  return id
 }
 // Repeated lots share a single SVG definition. Dimensions and facade layout
 // are part of the key, so moving an unchanged building only moves its <use>.
 function building(scene,item,angle,preview){
  const {buildingType,widthMm,depthMm,floors}=item.options
  const ink=effective(scene,item.code,item.ink)
  const base=['lot',buildingType,widthMm,depthMm,floors,item.options.frontage,item.options.gateWidthMm,item.approachDropMm||0,String(angle).replace('.','_'),ink.fill||'auto',
   ink.innerStroke,ink.outerStroke,ink.innerWidth,ink.outerWidth].join('-').replaceAll('#','')+pitchSuffix()
  const layout=item.options.compound
  const cacheKey=layout?base+JSON.stringify(layout):base
  let entry=cache.get(cacheKey)
  if(!entry){
   const key=layout?base+'-custom-'+(++compoundId):base
   const children=new Set()
   const shape=window.AtlasBuildings.draw(item,angle,scene.style,ink,(code,facing)=>{
    const ref=symbol(scene,{code,options:{}},facing,0,item,preview)
    children.add(ref)
    return '<use href="#'+ref+'"/>'
   })
   const court=window.AtlasForecourt.draw(item,angle,scene.style,ink)
   let apron=''
   if(court){
    const [a,b,w,h]=shape.box,[c,d,u,v]=court.box
    const x=Math.min(a,c),y=Math.min(b,d)
    shape.box=[x,y,Math.max(a+w,c+u)-x,Math.max(b+h,d+v)-y]
    apron=court.html
   }
   // Tile previews can use the whole drawing. In the scene, sunlight and shadows land
   // on the forecourt and the paved ground before walls, towers and trees occlude them.
   // Drawn as a whole on a slope, the forecourt covers the light, so it has its own.
   const paved=!!(apron||shape.ground)
   const html=paved?'<g class="cityShape" id="'+key+'-ground">'+apron+(shape.ground||'')+'</g>'+
    (court?window.AtlasDaylight.apron(item,angle):'')+
    '<g class="cityShape" id="'+key+'-solids">'+(shape.solids||shape.html)+'</g>':shape.html
   const node=document.createElementNS(ns,'g')
   node.id=key;node.setAttribute('class','cityShape')
   node.innerHTML=html.replace(/fill="(none|#[a-f0-9]{6})"( data-part="[^"]+" data-room="([0-4])")/gi,
    (_,fill,part,room)=>'fill="var(--room'+room+','+fill+')"'+part)
   host.append(node)
   entry={node,box:shape.box,key,lot:true,children,sitePlan:shape.sitePlan,paved}
   cache.set(cacheKey,entry)
  }
  for(const ref of entry.children){
   const child=cache.get(ref)
   child.generation=generation
   if(preview)child.retained=true
  }
  entry.generation=generation
  if(preview)entry.retained=true
  return entry
 }
 function prune(){
  let referenced=null
  for(const [key,entry] of cache)if(entry.generation!==generation){
   if(entry.retained){
    if(!entry.lot&&!entry.oblique)continue
    if(!referenced){
     referenced=new Set(Array.from(document.querySelectorAll('#tiles use, .ouam use'),u=>u.getAttribute('href')))
     for(const lot of cache.values())if(lot.lot&&referenced.has('#'+lot.key))
      for(const id of lot.children)referenced.add('#'+id)
    }
    if(referenced.has('#'+entry.key))continue
   }
   entry.node.remove();cache.delete(key)
  }
 }
 return {refresh,symbol,building,prune,bounds:key=>cache.get(key)?.bounds}
}
return {preset,current,effective,hex,readInk,strokeGain,hillTone,library}
})()
