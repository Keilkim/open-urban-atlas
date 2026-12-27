(() => {
'use strict'
const $=id=>document.getElementById(id), A=window.ATLAS, R=window.Recipes, Ink=window.AtlasInks
const {icon}=window.AtlasInterface,Bearing=window.AtlasBearing
const groups={road:'도로',sidewalk:'보도',curb:'연석',crossing:'횡단보도',drainage:'배수',traffic_control:'교통 제어',street_furniture:'가로시설',transit:'대중교통',utility:'설비',landscape:'조경',water:'하천',building:'건물',landmark:'서울 명소',vehicle:'차량',people:'인물',signage:'간판과 안내',micro_detail:'표면 세부'}
const group=code=>window.AtlasKits.items[code]?.category||code.split('.')[0],clone=o=>JSON.parse(JSON.stringify(o)),canvas=$('canvas')
const esc=x=>String(x).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n))
const Modules=window.AtlasModules,Rows=window.AtlasModuleRow,Paths=window.AtlasModulePath
const G=window.AtlasGround,Snap=window.AtlasSnap,P=window.AtlasPalette
const Lots=window.AtlasLots,Rules=window.AtlasConstraints,Access=window.AtlasAccess
const Hills=window.AtlasMountains,Levels=window.AtlasLevels,Overpass=window.AtlasOverpass,Ring=window.AtlasRoundabout,Streams=window.AtlasStreams
const Drawing=window.AtlasDrawing,Avenue=window.AtlasAvenue
// Junction sets and streams make room for themselves. Their plan is a whole scene.
const takesOver=code=>Sets.is(code)||Streams.supports(code)
const Mount=window.AtlasMounts,Words=window.AtlasWords,Sizes=window.AtlasSizes
const Align=window.AtlasAlignment,Front=window.AtlasFrontage,Curb=window.AtlasCurbBrush
const Sets=window.AtlasSetFit,Spot=window.AtlasFreeSpot,Carry=window.AtlasCarry,Runs=window.AtlasStreetRuns
let preferredRise=G.defaults.walkHeightMm,groundHeight=preferredRise,lastFacing=null
groups.drawing='내가 만든 것'
// Only the reviewed snapshot ships with the editor. Public tiles are templates,
// never live scene objects. Using one copies its geometry into the current file.
const approved=new Map(Object.values(window.AtlasApproved).map((model,i)=>['community.'+i,Drawing.read(model)]))
if(approved.size)groups.community='공용 시설물'
// Personal drawings saved on this device, listed under 내가 만든 것 in every
// scene. Like public ones, they are templates copied into the scene on use.
const Library=window.AtlasLibrary
let library=new Map()
groups.library='내가 만든 것'
const peek=window.AtlasPeek.attach(canvas,$('peekBtn'),$('draw'))
const symbols=Ink.library($('libraryArt'))
function example(){
 const demo={...clone(A.scene),...Ink.preset('diagram')}
 const block=demo.objects[0]
 // Keep the example vehicle entirely behind the relocated stop line.
 const truck=A.items['vehicle.truck']
 Object.assign(demo.objects.find(o=>o.instanceId==='i-6'),{code:'vehicle.truck',version:truck.version,sha256:truck.sha256})
 Object.assign(block.options,G.defaults,{crossingMode:'standard',cornerRadiusMm:4000})
 for(const o of demo.objects){
  const type=Lots.choice(o.code)
  if(type)o.options=Lots.preset(type)
 }
 const positions={
  'i-4':[-14800,5400],'i-5':[-12200,4970],'i-6':[-16300,1660],'i-7':[15200,1650],'i-8':[-1600,15200],'i-9':[-1600,-15700],
  'i-11':[3900,680],'i-12':[-15300,-3170],'i-26':[4590,-14300],
  'i-27':[14500,4290],'i-28':[15300,4290],'i-29':[16700,4290],'i-30':[17500,4290],
  'i-31':[-12600,6630],'i-33':[-10800,-7900],'i-34':[13300,-5600],'i-35':[10000,8150],'i-36':[-8000,9000]
 }
 // Leave two incoming lanes visible so the approach arrows can be read.
 for(const o of demo.objects)if(['i-7','i-8'].includes(o.instanceId))o.rotation=(o.rotation+180)%360
 for(const o of demo.objects)if(positions[o.instanceId])o.position.splice(0,2,...positions[o.instanceId])
 G.settle(demo.objects,null,block)
 return demo
}
let scene=example(),selected=null,tool='pointer',pick=null,turn=0,snap=true,usedOnly=false,draft={}
let scale=.014,base=.014,offset=[0,0],action=null,parts=[],currentBox,counter=200
const history=window.AtlasHistory.create(),View=window.AtlasViewport
let told=0
function tip(message){
 told++
 // The name of a button and the ending behind it stay on one line.
 $('hint').replaceChildren(...String(message??'').split(/(\S*’[가-힣]\S*)/).map((text,i)=>{
  if(i%2===0)return text
  const word=document.createElement('span')
  word.className='word'
  word.textContent=text
  return word
 }))
 clearHint()
 const notice=$('fileNotice')
 if(!notice.hidden)notice.hidden=true
}
// File problems must also be readable when a panel hides the canvas hint.
function fileProblem(message){
 tip(message)
 const notice=$('fileNotice')
 notice.hidden=false
 notice.textContent=message
}
function drawing(code){return scene.drawings?.[code]}
const landmark=code=>!!code?.startsWith('landmark.')
// Someone who stands or sits is the same person as one who walks.
const folk={'people.standing':'people.walking','people.sitting':'people.walking'}
function name(code){code=folk[code]||code;return (drawing(code)||approved.get(code)||library.get(code)||A.items[code]).nameKo}
const template=code=>approved.get(code)||library.get(code)
const drawingKind=code=>(drawing(code)||template(code))?.kind
// 내 건물, 내 시설물 or 내 바닥. Reviewed public ones belong to everybody.
const drawingLabel=code=>{const model=drawing(code)||library.get(code);return model?Drawing.names[model.kind||'facility']:''}
function obj(id=selected){return scene.objects.find(x=>x.instanceId===id)}
function flatProject(xyz,view){
 const [a,b,z]=Bearing.rot(xyz,view-45)
 return [(a-b)*.8660254,(a+b)/2*Bearing.g-z*Bearing.h]
}
function project(xyz,view){
 return scene.terrain?AtlasTerrain.project(scene.terrain,xyz,view):flatProject(xyz,view)
}
// A ring on the ground, with points in between where the ground bends its sides.
const trail=ring=>scene.terrain?AtlasTerrain.sample(scene.terrain,ring,true,24):ring
function unproject(x,y,z=0){
 const dx=(x-offset[0])/scale/1.7320508,dy=((y-offset[1])/scale+z*Bearing.h)/Bearing.g
 const p=Bearing.rot([dy+dx,dy-dx,z],45-scene.view)
 return scene.terrain?AtlasTerrain.unproject(scene.terrain,p,scene.view):p
}
function plane(e,z=0){
 const b=canvas.getBoundingClientRect()
 return unproject(e.clientX-b.left,e.clientY-b.top,z).map(Math.round)
}
// Derive variants from the scene seed and stable object IDs. Existing objects keep their values.
function variant(p) {
  let hash=scene.seed >>> 0
  for (const c of p.instanceId) hash=Math.imul(hash^c.charCodeAt(0),16777619)>>>0
  return hash%4
}
// A roundabout covers the ground below its round edge.
// Flat like the ground, on top of all other ground.
const Terraces=window.AtlasTerraces,LAWN=Terraces.LAWN
const floors={'landscape.grass':LAWN,'road.straight':0,'road.intersection.roundabout':1.4,'sidewalk.paving':1,'road.lane.bus':1,'road.lane.bike':1.5,'micro_detail.fastener':6,
 'traffic_control.marking.stop_line':2,'crossing.zebra':2,'crossing.raised_deck':2,
 'curb.ramp':3,'sidewalk.tactile.line':4,'sidewalk.tactile.dot':4,
 ...Object.fromEntries(Object.keys(Sizes.stand).filter(c=>!window.AtlasShelterParts[c]).map(c=>[c,3]))}
const geometryCache=new Map()
// Room for every street and lot of the scene, or none of them is found again.
const drawnAtMost=()=>Math.max(48,scene.objects.length*2)
function groundDrawing(root,angle){
 const ink=Ink.effective(scene,root.code,root.ink)
 const key=JSON.stringify([root.code,angle,Bearing.pitch,root.code===paving&&!root.options.site?AtlasPavers.start(root):0,root.options,root.contacts,root.landings,root.approaches,root.ramp,root.through,root.gaps,root.joins,root.curves,root.mask,root.grain,root.mouths,ink])
 let result=geometryCache.get(key)
 if(!result){
  result=(root.through?window.AtlasDriveway:Ring.is(root)?Ring:window.AtlasJunction).draw(root,angle,scene.style,ink)
  if(geometryCache.size>=drawnAtMost())geometryCache.delete(geometryCache.keys().next().value)
  geometryCache.set(key,result)
 }
 return result
}
// An own building with the size that it has where it stands.
const ownModel=p=>{const model=drawing(p.code);return model&&{...Drawing.visible(model),...p.options}}
function location(p,view,root,preview){
 const project=flatProject
 const m=A.items[p.code],angle=Bearing.normal(view+Bearing.angle(p))
 const [x,y]=project(p.position,view)
 if(p.bed){
  const shape=Streams.draw(p,view,scene.style,Ink.effective(scene,p.code,root.ink)),[a,b,w,h]=shape.box
  return {...p,x,y,angle,ground:-2,depth:y,html:shape.html,trans:'translate('+x+' '+y+')',box:[x+a,y+b,w,h]}
 }
 if(p.solid){
  const shape=Overpass.draw(p,angle,scene.style,Ink.effective(scene,p.code,root.ink)),[a,b,w,h]=shape.box
  return {...p,x,y,angle,ground:5,depth:y+p.position[2]*Bearing.h,html:shape.html,lit:shape.lit,glows:shape.glows,tone:shape.tone,trans:'translate('+x+' '+y+')',box:[x+a,y+b,w,h]}
 }
 if(p.code==='road.island'&&p.code===root.code)
  return window.AtlasIslands.capsule(p,project,view,scene.style,Ink.effective(scene,p.code,root.ink))
 if(p.code===Mount.wire&&p.options.mount){
   const {id,end}=p.options.mount
   const ink=Ink.effective(scene,p.code,root.ink)
   return {...p,x,y,angle,ground:5,depth:y+p.position[2]*Bearing.h,trans:'translate(0 0)',
     ...Mount.wireShape(obj(id),obj(end),project,view,ink.outerStroke)}
 }
 const options=ownModel(p)
 if(options){
   const ink=Ink.effective(scene,p.code,root.ink)
   const key=JSON.stringify([angle,Bearing.pitch,options,ink])
   let shape=geometryCache.get(key)
   if(!shape){
    shape=window.AtlasExtrude.draw(options,angle,ink)
    if(geometryCache.size>=drawnAtMost())geometryCache.delete(geometryCache.keys().next().value)
    geometryCache.set(key,shape)
   }
   const [a,b,w,h]=shape.box
   return {...p,x,y,angle,ground:options.kind==='space'?4:5,depth:y+p.position[2]*Bearing.h,html:shape.html,trans:'translate('+x+' '+y+')',box:[x+a,y+b,w,h]}
 }
 if(p.options.buildingType){
   const {key,children,sitePlan,paved,box:[a,b,w,h]}=symbols.building(scene,p,angle,preview)
   return {...p,x,y,angle,ground:5,depth:y+p.position[2]*Bearing.h,key,children,sitePlan,paved,trans:'translate('+x+' '+y+')',box:[x+a,y+b,w,h]}
 }
 if(p.mesh||p.code===Rows.bike||p.code==='road.lane.bus'&&(preview||p.options.mount)){
   // The pieces of a long bicycle lane are drawn one by one: only some carry the mark.
   const mesh=p.code===root.code&&!(p.code===Rows.bike&&root.options.repeat>1)?root:p
   const shape=groundDrawing(mesh,angle)
   const [a,b,w,h]=shape.box
   const ground=mesh.options.site&&(mesh.beneath||scene.mapShapes?.length)?-1:mesh.code===R.crossing||mesh.code==='crossing.zebra'||mesh.code.startsWith('curb.')?2:floors[mesh.code]??0
   return {...p,x,y,angle,ground,depth:y+p.position[2]*Bearing.h,html:shape.html,trans:'translate('+x+' '+y+')',box:[x+a,y+b,w,h]}
 }
 const sx=p.options.widthMm&&!Sizes.axes(p.code)?p.options.widthMm/m.design.dimensions[0]:1
 const k=m.views[angle]&&!Bearing.tilted?(sx-1)/2:0,slope=angle%180===45?.57735027:-.57735027
 const vi=variant(p)
 const size=Avenue.isTree(p.code)?Avenue.height(p,vi)/Avenue.base(p.code):p.options.size||1
 const useSceneInk=!preview&&(Ink.current(scene).mode!=='original'||root.ink||scene.ink?.fill)
 const stretch=k&&useSceneInk?{shift:k*m.design.dimensions[0]*.8660254,slope}:null
 const trans='translate('+x+' '+y+') scale('+size+')'+(k&&!stretch?' matrix('+(1+k)+' '+k*slope+' '+k/slope+' '+(1+k)+' 0 0)':'')
 const ground=floors[p.code]??(group(p.code)==='road'?(p.code==='road.island'?1:0):
  p.code.startsWith('traffic_control.marking.')||group(p.code)==='micro_detail'?2:
  ['curb','drainage','sidewalk'].includes(group(p.code))||['transit.bus_stop.platform','landscape.tree_grate'].includes(p.code)||p.code.endsWith('_floor')?3:5)
 // Depth is measured at the mounting plane, keeping a signal attached to its post.
 let depth=y+p.position[2]*Bearing.h
 if(p.options.mount?.block!=null){
    const host=obj(p.options.mount.id)
    const front=p.code.startsWith('building.rooftop.')||Math.cos(angle*Math.PI/180)>1e-8
    depth=project(host.position,view)[1]+host.position[2]*Bearing.h+(front?1:-1)
 }
 if(p.code==='traffic_control.signal.head'||p.code==='traffic_control.signal.countdown'){
    const anchor=Bearing.rot([-R.signalReach,0,0],Bearing.angle(p))
    depth+=project(anchor,view)[1]+1
 }
 const unit={...p,x,y,angle,depth,ground,trans,key:symbols.symbol(scene,p,angle,vi,root,preview,stretch)}
 if(k){
  const size=m.design.dimensions
  const vw=(size[0]*sx+size[1])*.86603
  unit.box=[x-vw/2-100,y-vw/3.464-size[2]-100,vw+200,vw/1.732+size[2]+200]
 }else{
  // A model without a box for this angle gets no hit area instead of throwing.
  const [a,b,w,h]=symbols.bounds(unit.key)||m.views[angle]?.bounds||[0,0,0,0]
  unit.box=[x+a*size,y+b*size,w*size,h*size]
 }
 return unit
}
// Streets and walks cut a lot, see plots.js. Under a curve, which is no
// rectangle, the lot runs on and is drawn before it.
const Plots=window.AtlasPlots,Edges=window.AtlasPlotEdges
function lotsBeneath(objects){
 const lots=scene.mapShapes?.length?[]:objects.filter(o=>o.code===paving&&o.options.site)
 if(!lots.length)return new Set()
 const decks=objects.filter(o=>(o.code===paving?!o.options.site:o.code.startsWith('road.')&&!/^road\.(lane|island)/.test(o.code))&&(o.options.mapAngleDeg||!Plots.covers(o)))
  .map(o=>({o,b:Rules.bounds(o)}))
 return new Set(lots.filter(lot=>{
  const [l,t,r,d]=Rules.bounds(lot)
  return decks.some(({o,b})=>b[0]<r-1&&b[2]>l+1&&b[1]<d-1&&b[3]>t+1&&Rules.occupied(o,[l,t,r,d])>.001)
 }).map(o=>o.instanceId))
}
// Houses in the hand, for which the corner of two streets is already less round.
let guests=null
function arrange(objects,view,preview=false,others=scene.objects){
 const previewing=objects!==scene.objects
 const neighbors=previewing&&!preview&&(G.base.includes(objects[0]?.code)||objects.some(o=>Ring.is(o)||o.code===Mount.siteGate))?others.concat(objects):!previewing&&guests?objects.concat(guests.houses):objects
 const layout=preview?null:G.context(neighbors)
 const map=previewing?null:Access.openMap(scene.mapShapes,objects)
 const walkContacts=map?.some(s=>s.walks)?AtlasMapWalkJoins.plan(map,objects,layout):undefined
 const islands=layout?window.AtlasIslands.plan(neighbors,layout):[]
 const bikeMarks=objects.some(o=>o.code===Rows.bike)&&Rows.bikeMarks(previewing&&!preview?
   others.filter(o=>o.code===Rows.bike&&!objects.some(next=>next.instanceId===o.instanceId)).concat(objects):objects)
 const beneath=layout&&lotsBeneath(neighbors)
 // On modelled terrain every piece stands at a height of its own.
 const joints=preview||scene.terrain?null:Rows.joints(objects)
 const hills=preview||!objects.some(Hills.supports)?null:Hills.plan(previewing?others.filter(o=>!objects.some(q=>q.instanceId===o.instanceId)).concat(objects):objects)
 let floorAt=null
 const list=objects.flatMap(item=>(layout?.terraces&&G.raised(item)?layout.terraces.get(item.instanceId)||[]:layout?.plots.get(item.instanceId)||[item]).flatMap(part=>{
  const joined=joints?.get(item.instanceId)
  let base=item.code===Rows.bike?{...item,options:{...item.options,bikeMark:Rows.markOf(bikeMarks,item)}}:part.raised?{...part}:G.attach(part,layout)
  // On a copy: without anything to add, attach gives back the stored piece itself.
  if(joined)base={...base,options:{...base.options,joined}}
  if(hills?.has(item.instanceId))base={...base,options:{...base.options,hill:hills.get(item.instanceId)}}
  // Level ground is painted first: the rounded corners of streets lie on it.
  if(beneath?.has(item.instanceId)||part!==item&&(item.options.walkHeightMm??150)===0)base.beneath=true
  // The lettering of an entrance looks to the street of a map as well.
  if(item.code===Mount.siteGate&&!base.entry&&!preview)base.entry=Access.mapEntry(item,scene.mapShapes)||undefined
  const seams=walkContacts?.tiles.get(item.instanceId)
  if(seams)base.mask={...base.mask,shared:[...base.mask?.shared||[],...seams]}
  const near=!preview&&(Overpass.supports(item)||Streams.supports(item))&&(previewing?others.concat(objects):objects)
  const own=previewing&&Streams.supports(item)?{...base,copy:preview?'tile':'ghost'}:base
  const root=near?Streams.supports(item)?Streams.attach(own,near):previewing?Overpass.attach(own,near,G.context(near)):
   Overpass.attach(own,floorAt??=G.floors(near,layout),layout):islands.length?window.AtlasIslands.attach(own,islands):own
  return (preview===true&&!A.items[root.code]?.layout?R:G).expand(root).parts.map(o=>{
   const unit=location(o,view,root,preview)
   unit.owner=part.owner||unit.owner
   if(preview||!scene.terrain)return unit
   // On a raised lot the footing of a house starts at its floor as well.
   const rise=layout.terraces&&Rules.isBuilding(unit)?unit.position[2]*Bearing.h:0
   const placed=AtlasTerrain.place(scene.terrain,rise?{...unit,y:unit.y+rise}:unit,view,root,obj)
   placed.y-=rise
   return placed
  })
 }))
 if(!previewing&&scene.terrain)list.push(AtlasTerrain.part(scene.terrain,view))
 if(!previewing&&scene.parkPlan){
  const park=AtlasParks.part(scene.parkPlan,view,scene.terrain,Ink.current(scene))
  if(park)list.push(park)
 }
 if(!previewing&&scene.mapShapes?.length){
  const gone=AtlasMapRoom.replaced(scene.mapShapes,objects)
  list.push(...window.AtlasMapArt.parts(map,view,scene.style,Ink.current(scene),
   (part,angle,root)=>symbols.symbol(scene,part,angle,0,root,false),walkContacts,scene.terrain).filter(p=>!gone.has(p.shape)))
 }
 for(const island of islands){
  const host=objects.find(o=>o.instanceId===island.owner)
  if(host)list.push({...window.AtlasIslands.draw(island,project,view,scene.style,Ink.effective(scene,'road.island',host.ink)),islandRoads:island.ids})
 }
 if(layout)for(const entry of window.AtlasScramble.plan(neighbors,layout)){
  const host=objects.find(o=>o.instanceId===entry.owner)
  if(host)list.push(window.AtlasScramble.draw(entry,project,view,scene.style,Ink.effective(scene,zebra,host.ink)))
 }
 const parts=window.AtlasOpenings.sink(list,q=>flatProject(q,view)).sort((a,b)=>a.ground-b.ground||a.depth-b.depth)
 return layout?.terraces?window.AtlasTerraces.order(parts,view,id=>objects.find(o=>o.instanceId===id)||obj(id)):parts
}
function bounds(list){
 // An empty page shows room for a whole block. A phone starts closer, so that
 // a sidewalk is still as wide as a fingertip.
 if(!list.length)return canvas.clientWidth>720?[-27000,-21600,54000,43200]:[-15000,-12000,30000,24000]
 let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
 for(const p of list){const [x,y,w,h]=p.box;left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x+w);bottom=Math.max(bottom,y+h)}
 return [left,top,right-left,bottom-top]
}
// Retain unchanged SVG nodes between frames. Changing a transform does not
// rebuild the detailed street below a dragged figure.
const liveNodes=new Map(),Daylight=window.AtlasDaylight
let lighting=null
let expectedUnits=0
const lightOn=list=>Daylight.lighting(scene,list,flatProject,variant)
// With `floorOnly` everything that stands keeps its picture for now.
function patchDraw(list,light=lightOn(list),floorOnly=false){
 const ns='http://www.w3.org/2000/svg',parent=$('draw'),keep=new Set(),later=new Set()
 let next=parent.firstElementChild
 function keepNode(key,content,transform,id){
  keep.add(key)
  let node=liveNodes.get(key)
  if(!node){
   node=document.createElementNS(ns,'g')
   if(id){
    node.setAttribute('class','unit')
    node.dataset.id=id
   }else node.setAttribute('pointer-events','none')
   liveNodes.set(key,node)
  }
  if(node._markup!==content){node.innerHTML=content;node._markup=content;node._shade=''}
  if(transform&&node._position!==transform){node.setAttribute('transform',transform);node._position=transform}
  if(node===next){next=next.nextElementSibling;return node}
  // Something that went further back in the drawing leaves its place, or everything
  // it used to cover would be taken out and put in again before it.
  const passed=[]
  if(!floorOnly&&!later.has(node))for(let n=next;n&&n!==node&&passed.length<12;n=n.nextElementSibling)passed.push(n)
  if(passed.at(-1)?.nextElementSibling===node){
   parent.append(...passed)
   passed.forEach(n=>later.add(n))
   next=node.nextElementSibling
  }else parent.insertBefore(node,next)
  return node
 }
 const drawPart=p=>{
  const n=keepNode(p.instanceId,p.html||'<use href="#'+p.key+'"/>',p.trans,p.owner)
  if(p.mapIndex!=null){
   n.removeAttribute('pointer-events')
   n.setAttribute('class','mapUnit')
   n.dataset.id=p.instanceId
   n.dataset.kind=p.shape.kind
   n.dataset.code=p.code
   n.dataset.assetId=p.shape.assetId
  }
  // The same lot is flat ground one day and stands above it the next. The forecourt of a house stays with the house.
  else n.toggleAttribute('data-flat',p.ground<5&&!p.lifted&&!p.part)
  // The shade on a thing lies on the thing itself, so that it goes along by hand and into every file.
  let shade=!p.part&&light?.walls.get(p.above?p.instanceId.slice(0,-6):p.instanceId)||''
  // What is drawn once more above a street, or through an opening, is cut like its drawing.
  if(shade&&p.above)shade='<g clip-path="url(#above-'+p.instanceId.slice(0,-6).replaceAll('/','.')+')">'+shade+'</g>'
  else if(shade&&p.uncut)shade='<g clip-path="url(#'+p.pit+')"><g transform="'+p.uncut.trans+'">'+shade+'</g></g>'
  if((n._shade||'')!==shade){
   if(n._shade)n.lastElementChild.remove()
   if(shade)n.insertAdjacentHTML('beforeend',shade)
   n._shade=shade
  }
  // See massing.js. Grass is as flat as the ground and turns with it.
  n.tall=!!(p.on||p.lifted||p.bed||p.pit||p.opening)||p.ground>=5&&p.code!=='landscape.grass'
  n.atlasPart=p.part||p.instanceId
  n.canPeek=p.ground>=5&&!p.code.startsWith('people.')&&(p.options.heightMm||A.items[p.code]?.design?.dimensions?.[2]||0)>1750
 }
 const soft=!light&&Ink.current(scene).mode==='original'
 // Raised lots are drawn between the things that stand, see terraces.js.
 // Forecourts and paved grounds are ground as well, and a lawn may lie on them.
 let courts=0
 const pave=()=>{
  for(const p of list)if(p.paved&&!p.courtyard&&!p.lifted){
   drawPart(Terraces.paving(p))
   courts++
  }
 }
 let lawns=false
 for(const p of list)if(p.ground<5&&!p.lifted&&!(floorOnly&&(p.bed||p.pit||p.opening))){
  if(p.ground===LAWN&&!lawns){pave();lawns=true}
  drawPart(p)
  // Light and shade on the floor of an opening lie below whoever stands there.
  const below=light?light.wells.get(p.instanceId)||light.halos.get(p.instanceId):soft&&p.opening&&shadowLayer(list,p.instanceId)
  if(below)keepNode('/below/'+p.instanceId,below).tall=true
 }
 if(!lawns)pave()
 lighting=light
 Daylight.apply(lighting,canvas,parent,$('lightDefs'))
 if(lighting)keepNode('/sunlight',lighting.floor)
 else if(soft)keepNode('/shadows',shadowLayer(list.filter(p=>!p.on)))
 // A passenger under a shelter splits one authored part into two SVG layers.
 // A deck, its stairs and the traffic below are then ordered by volume.
 const ordered=Levels.order(window.AtlasShelter.order(list))
 expectedUnits=ordered.length+courts
 // The top of a raised lot has its own light and shadow, above what lies on it.
 const tops=lighting?lighting.tops:Ink.current(scene).mode==='original'?shadowTops(list):null
 let ground=null
 const shine=()=>{
  const html=ground&&tops?.get(ground)
  if(html)keepNode('/top/'+ground,html).tall=true
  ground=null
 }
 if(!floorOnly)for(const p of ordered)if(p.ground>=5||p.lifted){
  if(p.raised||!p.lifted)shine()
  if(p.raised)ground=p.instanceId
  drawPart(p.paved&&!p.lifted?{...p,key:p.key+'-solids'}:p)
  const glow=lighting?.halos.get(p.instanceId)
  if(glow)keepNode('/lamp/'+p.instanceId,glow).tall=true
 }
 shine()
 for(const [key,n] of liveNodes)if(!keep.has(key)&&!(floorOnly&&n.tall)){n.remove();liveNodes.delete(key)}
}
function shadowTops(list){
 const blocks=list.filter(p=>p.raised)
 return new Map(blocks.map(b=>{
  const on=list.filter(p=>p.on&&window.AtlasTerraces.level([b],p,p.box).length)
  return [b.instanceId,on.length?window.AtlasTerraces.clip(b,scene.view,flatProject,shadowLayer(on)):'']
 }))
}
function shadowLayer(list,pit){
 const ellipses=[]
 // A public building has any size, from a toilet to a hall, and hides its own.
 for(const p of list)if(p.pit===pit&&(pit?!p.above:p.ground>=5)&&p.mapIndex==null&&!p.solid&&p.code!=='building.public'&&p.code!=='traffic_control.signal.head'&&!p.options.mount){
  // The foot of a mountain is its own ground.
  if(Hills.supports(p))continue
  const [w,d]=drawing(p.code)?[p.options.widthMm,p.options.depthMm]:A.items[p.code].design?.dimensions||[0,0]
  const size=Avenue.isTree(p.code)?Avenue.height(p,variant(p))/Avenue.base(p.code):1
  const rx=Math.max(100,(w+d)*.29*size)
  ellipses.push('<ellipse cx="'+(p.x+rx*.11)+'" cy="'+(p.y+30)+'" rx="'+rx+'" ry="'+rx*.38*Bearing.g+'"/>')
 }
 return '<g'+(pit?' clip-path="url(#'+pit+')"':'')+' fill="'+scene.style.shadowFill+'" opacity=".14">'+ellipses.join('')+'</g>'
}
function compose(list){
 return Levels.order(window.AtlasShelter.order(list)).map(p=>'<g class="unit" data-id="'+esc(p.owner)+'" transform="'+p.trans+'">'+(p.html||'<use href="#'+p.key+'"/>')+'</g>').join('')
}
// What the hand holds, with a dashed line round it: green where it fits, red
// where it does not.
function hold(html){
 const node=$('ghost')
 node.innerHTML=html&&'<g class="body">'+html+'</g>'
 const d=html&&AtlasSilhouette.trace(node.firstChild)
 if(!d)return
 // Not by colour alone: a refusal also has a cross on top.
 const {x,y,width}=node.firstChild.getBBox()
 node.insertAdjacentHTML('beforeend','<path class="verdict" d="'+d+'"/><g class="cross" transform="translate('+(x+width/2)+' '+y+')"><g><circle cy="-15" r="9"/><path d="M-3.5 -18.5L3.5 -11.5M3.5 -18.5L-3.5 -11.5"/></g></g>')
}
const held=item=>compose(arrange([item],scene.view))
// A shelf shows a junction of streets as it will be laid.
const shown=o=>Sets.loose(o.code)?Sets.unpack({objects:[o],entry:o},spare([],o.instanceId)).entries:[o]
window.recipePreview=(code,view=45)=>Bearing.isometric(()=>{
 const placed=arrange(shown(R.create('preview',code,0,0,0,0,Ring.supports(code)?Ring.sample():{})),Number(view),!Ring.supports(code)||'tile')
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+bounds(placed).join(' ')+'" aria-hidden="true">'+compose(placed)+'</svg>'
})
function prospectiveId(){
 let i=counter+1
 while(obj('i-'+i))i++
 return 'i-'+i
}
window.scenePreview=(code,view=45,rotation=0,options={})=>Bearing.isometric(()=>{
 if(Ring.supports(code))options=Ring.sample(options)
 const type=Lots.choice(code)
 if(type&&!options.buildingType)options=Lots.preset(type)
 if(Overpass.supports(code)&&options.lift!==false)options={...options,...Overpass.whole}
 const placed=arrange(shown(R.create(prospectiveId(),code,0,0,rotation,0,options)),Number(view),'tile')
 const [x,y,w,h]=bounds(placed),pad=Math.max(w,h)*.025
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+[x-pad,y-pad,w+2*pad,h+2*pad].join(' ')+'" aria-hidden="true">'+compose(placed)+'</svg>'
})
let conflicts=[],conflictIndex=0,focusConflict=null
function detectConflict(list) {
 list=list.flatMap(p=>p.code===zebra||p.code===ramp?[p]:p.mesh?p.checks:[p])
 const blockers=list.filter(p=>['drainage.inlet','street_furniture.bollard','drainage.trench','street_furniture.bench'].includes(p.code))
 if(!blockers.length)return []
 const hits=new Set()
 for(const spot of list){
   if(!['curb.ramp','crossing.zebra','sidewalk.tactile.dot','sidewalk.tactile.line'].includes(spot.code))continue
   for(const blocker of blockers){
     const [dx,dy]=R.rot(blocker.position.map((x,i)=>x-spot.position[i]),-spot.rotation)
     const [sw,sd]=A.items[spot.code].design.dimensions
     const [bw,bd]=A.items[blocker.code].design.dimensions
     const odd=(spot.rotation-blocker.rotation)%180!==0
     const [across,along]=spot.diagonal?[(dx-dy)*Math.SQRT1_2,(dx+dy)*Math.SQRT1_2]:[dx,dy]
     const bx=spot.diagonal?(bw+bd)*Math.SQRT1_2:odd?bd:bw
     const by=spot.diagonal?bx:odd?bw:bd
     if(2*Math.abs(across)<(spot.options.widthMm||sw)+bx&&2*Math.abs(along)<(spot.options.depthMm||spot.options.roadWidthMm||sd)+by){
       hits.add(blocker)
     }
   }
 }
 return [...hits]
}
$('warning').onclick=()=>{
 if(action||!conflicts.length)return
 const blocker=conflicts[conflictIndex++%conflicts.length]
 setTool('pointer')
 propertiesHidden=true
 selected=blocker.owner
 focusConflict=blocker
 const [x,y]=project(blocker.position,scene.view)
 scale=Math.max(scale,Math.min(base*12,.08))
 offset=[canvas.clientWidth/2-x*scale,canvas.clientHeight*.55-y*scale]
 setTransform();mark();inspect()
 const next=conflicts.length>1?' · 경고를 다시 누르면 다음 위치로 이동해요.':''
 tip(name(blocker.code)+' 겹침 · 이동으로 위치를 바꾸세요.'+next)
}
function setTransform(){
 peek.clear()
 $('world').setAttribute('transform','translate('+offset.join(' ')+') scale('+scale+')')
 $('ghost').style.setProperty('--one',1/scale)
 $('ghost').style.setProperty('--dash',6/scale+'px '+4/scale+'px')
 for(const id of ['ghost','carrier','bond'])$(id).style.setProperty('--line',Math.max(2/scale,scene.style.outerWidth||0)+'px')
 $('zoomPct').textContent=Math.round(scale/base*100)+'%'
 const step=Number($('snapStep').value)
 // Lines at round distances, never closer than 28 pixels.
 let interval=step
 for(let i=0;interval*scale<28;i++)interval=step*[2,5,10][i%3]*10**Math.floor(i/3)
 const s=interval*scale
 $('gridLegend').hidden=$('gridRect').style.display==='none'
 $('gridLegend').textContent='격자 한 칸 '+Words.size(interval)+(snap&&interval!==step?' · 스냅 '+Words.size(step):'')
 // Turn the square grid in plan space before applying the isometric slope.
 $('grid').setAttribute('patternTransform','translate('+offset.join(' ')+') scale('+s*1.7320508+' '+s*Bearing.g+') rotate('+
  (scene.view%90-45)+') scale('+(1/56)+' '+(1/32)+') translate(0 -16)')
 $('grid').firstElementChild.setAttribute('stroke-width',String(22/s))
}
// The last automatic fit. A resize may fit again only while the camera has
// not been zoomed or panned since, so the user's view is never discarded.
let fitted=null
const middleOf=([x,y,w,h])=>[x+w/2,y+h/2]
// What covers the paper: the bars, the light, an open panel and the notes.
let covers=[]
const coverings=[...$('workspace').querySelectorAll('.tools,.zoom,.footTools,#mapTools,#lightPanel,#environment,#inspector,#gridLegend,#hint,#mapFootnote')]
function measureCovers(){
 const paper=canvas.getBoundingClientRect()
 placeChrome()
 covers=coverings.filter(n=>n.checkVisibility()&&n.offsetWidth).map(n=>{
  const b=n.getBoundingClientRect()
  return [b.left-paper.left-8,b.top-paper.top-8,b.right-paper.left+8,b.bottom-paper.top+8]
 }).filter(([l,t,r,b])=>r>0&&b>0&&l<paper.width&&t<paper.height)
}
// While the view turns the covers stay where they are, and mostly the drawing too.
let bounding=null
function fit(turning=false){
 if(!turning)measureCovers()
 if(bounding?.parts!==parts)bounding={parts,points:covers.length&&parts.length?masses.reach({scene,list:parts,floor:floorPoints()}):[]}
 const next=View.fit(currentBox,canvas.clientWidth,canvas.clientHeight,55,bounding.points.map(p=>flatProject(p,scene.view)),covers)
 base=scale=next.scale;offset=next.offset
 fitted={scale,offset:[...offset],middle:middleOf(currentBox)}
 setTransform()
}
function slide(dx,dy){
 offset=View.pan(offset,dx,dy)
 setTransform();mark()
}
function zoom(factor,x=canvas.clientWidth/2,y=canvas.clientHeight/2){
 const next=View.zoom({scale,offset},factor,[x,y],[base*.3,base*12])
 scale=next.scale;offset=next.offset
 setTransform();mark()
}
const Pieces=window.AtlasParts,Paver=window.AtlasPaving
let paveArea=false,pavePerimeter=true
// The gap between two walks that was pressed and waits for ‘메우기’.
let filling=null
// On a map with snapping on, the sidewalk brush follows the kerbs of its streets
// and the choice is between one side and all the way around a block.
const mapWalks=()=>snap&&!!scene.mapShapes?.some(s=>s.kind==='road')
// Where streets run off the map, its edge closes their block.
const mapBlocks=()=>!!AtlasMapSites.extent(scene)||AtlasMapBlocks.faces(scene.mapShapes).length>0
const aroundBlock=()=>pavePerimeter&&mapWalks()&&mapBlocks()
const noBlock='길로 완전히 둘러싸인 블록이 없어요. 차도로 빈 곳을 이으면 둘레 보도를 깔 수 있어요.'
function pavingModes(){
 const mapped=mapWalks(),open=mapped&&!mapBlocks(),ring=aroundBlock()
 $('paveBlock').hidden=!mapped
 $('paveBlock').setAttribute('aria-pressed',String(ring))
 $('paveBlock').setAttribute('aria-disabled',String(open))
 $('paveBlock').title=open?noBlock:'누른 블록의 안쪽 둘레에 깔기'
 $('paveArea').textContent=mapped?'한 변':'영역'
 $('paveArea').title=mapped?'누른 쪽 길가에만 깔기':'끌어 놓은 사각형 채우기'
 $('paveArea').setAttribute('aria-pressed',String(mapped?!ring:paveArea))
 $('paveLine').hidden=mapped
 $('paveLine').setAttribute('aria-pressed',String(!paveArea))
}
const siteTip='맞은편 모서리까지 끌어 대지를 깔아요. 차도와 보도 자리는 저절로 비워져요.'
function pavingTip(){
 if(mapWalks())return aroundBlock()?'블록 안을 누르면 둘레에 보도를 깔아요. 길을 따라 끌면 그쪽에만 깔아요.':'보도를 깔 길가를 누르거나, 길을 따라 끄세요.'
 return paveArea?'맞은편 모서리까지 끌어 보도를 채우세요.':'누른 채 끌어 보도를 그리세요. 차도 옆에서는 턱에 맞춰 붙어요.'
}
for(const id of ['paveBlock','paveArea','paveLine'])$(id).onclick=()=>{
 if(action)return
 // A mode that cannot work here says what is missing.
 if(id==='paveBlock'&&!mapBlocks()){tip(noBlock);return}
 pavePerimeter=id==='paveBlock'
 paveArea=id!=='paveLine'
 pavingModes()
 tip(pavingTip())
 $('toolNotice').textContent=$('hint').textContent
}
const Inter=window.AtlasIntersections,CurbPanel=window.AtlasCurbPanel
let piece=null,junctionRef=null
function pickIntersection(e,item){
 if(!item||!['road.straight',paving].includes(item.code))return null
 const z=item.position[2],rise=item.code===paving?item.options.walkHeightMm??G.defaults.walkHeightMm:0
 const [x,y]=plane(e,z+rise)
 const ref=Inter.hit(item,[x,y,z],G.context(scene.objects).network,scene.objects)
 return ref?{...ref,target:item.instanceId}:null
}
function junctionSelection(item){
 return CurbPanel.context(item,piece,junctionRef,junctionRef&&G.context(scene.objects).network)
}
function junctionDraft(){
 return R.create('preview',R.junction,0,0,turn,0,draft)
}
const H=window.AtlasHandles,Assembly=window.AtlasAssembly,workspace=$('workspace')
let aim=null,section=null,propertiesHidden=true,pickHidden=false,hoverPoint=null
const fixedTools=[...workspace.querySelectorAll('.tools,.zoom,.footTools,#mapTools,#lightPanel,#environment')]
let exclusions=[]
function measureTools(){
 exclusions=fixedTools.filter(n=>n.offsetWidth).map(n=>[n.offsetLeft-16,n.offsetTop-16,n.offsetLeft+n.offsetWidth+16,n.offsetTop+n.offsetHeight+16])
}
// The bar with the zoom and the light share one corner. The property panel gets
// what is left above them and folds the light if it needs more. The notes stand
// in the free space between the bars, or above them where that is too narrow.
let lightHeight=210
function placeChrome(){
 const [tools,zoomBar,foot]=['.tools','.zoom','.footTools'].map(k=>workspace.querySelector(k))
 const panel=$('inspector'),card=$('lightPanel'),button=$('environment'),notes=workspace.querySelector('.canvasNotes'),legend=$('gridLegend')
 const W=canvas.clientWidth,V=canvas.clientHeight,side=n=>n.offsetLeft+n.offsetWidth,under=n=>n.offsetTop+n.offsetHeight
 if(!W||!V)return
 const set=(node,key,value)=>{if(node.style.getPropertyValue(key)!==value)node.style.setProperty(key,value)}
 for(const n of [card,button])set(n,'--bar-below',zoomBar.offsetHeight+'px')
 // The menu of the view opens upwards and ends below the top of the paper.
 set($('paletteDirections'),'max-height',zoomBar.offsetTop-14+'px')
 if(!card.hidden)lightHeight=card.offsetHeight
 const base=V-zoomBar.offsetTop+8,wide=card.offsetWidth||232
 // On a small screen most of the drawing stays in view, the settings scroll.
 const roof=side(tools)+10<=W-wide-20?tools.offsetTop:under(tools)+8
 set(card,'max-height',Math.round(Math.min(V-base-roof,.38*W*V/wide))+'px')
 const open=!panel.hidden&&getComputedStyle(panel).position!=='fixed',left=panel.classList.contains('onLeft')
 if(open&&!left){
  const beside=side(tools)+14<=W-20-panel.offsetWidth,top=beside?tools.offsetTop:under(tools)+10
  environment.crowd(panel.scrollHeight+2>V-top-base-lightHeight-8)
  set(panel,'--top',top+'px')
  set(panel,'--room',Math.max(120,V-top-base-(card.hidden?button.offsetHeight:lightHeight)-8)+'px')
 }else environment.crowd(false)
 const row=[side(foot)+14,zoomBar.offsetLeft-14],between=row[1]-row[0]>=320
 let [from,to]=between?row:[foot.offsetLeft,W-foot.offsetLeft]
 let bottom=between?V-under(foot)+6:V-foot.offsetTop+8
 if(!between){
  if(!legend.hidden)bottom=V-legend.offsetTop+6
  for(const n of [zoomBar,card,button])if(n.offsetWidth&&n.offsetTop<V-bottom-4)to=Math.min(to,n.offsetLeft-10)
 }
 if(open&&under(panel)>V-bottom-100)left?from=Math.max(from,side(panel)+10):to=Math.min(to,panel.offsetLeft-10)
 // Three lines need 120 px. Beside the open light of a small phone there are fewer.
 to=Math.max(to,from+120)
 set(notes,'left',(from+to)/2+'px')
 set(notes,'max-width',to-from+'px')
 set(notes,'bottom',bottom+'px')
 notes.classList.toggle('narrow',to-from<250)
 // The reason for a refusal stands in the very middle, above whatever is there.
 const why=$('obstacle'),room=Math.min(520,W-24),edge=(W-room)/2
 set(why,'max-width',room+'px')
 set(why,'bottom',V-Math.min(...[foot,zoomBar,button,card,legend].filter(n=>n.offsetWidth&&n.offsetTop>V/2&&side(n)>edge&&n.offsetLeft<W-edge).map(n=>n.offsetTop),V-14)+10+'px')
 // The sentence on the empty paper makes room for the open light on a phone. It
 // stands above the card, or beside it when the phone is held sideways.
 const start=$('startHere'),high=!card.hidden&&card.offsetLeft<W*.75&&card.offsetTop<V/2+60
 const beside=high&&card.offsetTop-under(tools)<60&&card.offsetLeft>170
 set(start,'top',high&&!beside?Math.round((under(tools)+card.offsetTop)/2)+'px':'50%')
 set(start,'left',beside?card.offsetLeft/2+'px':'50%')
 set(start,'max-width',beside?card.offsetLeft-24+'px':'')
}
// Turning changes the outline of an object, and the bar would run away from the
// pointer after every press. While something is being turned the bar stays where
// it is and the grips keep clear of it, until the selection or the view changes.
let parked=null,turning=false
const parkingPlace=()=>[selected,!!piece,mapTools.selected()?.assetId,propertiesHidden,scale,offset,canvas.clientWidth,canvas.clientHeight].join()
function parkBar(){
 const bar=$('objectTools'),l=bar.offsetLeft,t=bar.offsetTop
 parked=bar.hidden?null:{place:parkingPlace(),rect:[l-16,t-16,l+bar.offsetWidth+16,t+bar.offsetHeight+16]}
}
// Beside the bars and the light, and not on one of the `others`.
function placeGrip([x,y],axis,taps,others=[]){
 let u=x*scale+offset[0],v=y*scale+offset[1]
 if(axis===2){
  // On small screens the height grip for the near pavement can sit
  // exactly over the centre of the crossing. Keep its axis vertical.
  for(const [a,b] of taps){
   if(Math.abs(u-a*scale-offset[0])<18&&Math.abs(v-b*scale-offset[1])<18){
    v=b*scale+offset[1]-19
   }
  }
  v=Math.max(16,v)
 }
 const taken=([a,b])=>others.some(([p,q])=>(p!==x||q!==y)&&Math.hypot(p*scale+offset[0]-a,q*scale+offset[1]-b)<30)
 for(const [left,top,right,bottom] of parked?exclusions.concat([parked.rect]):exclusions){
  if(u<=left||u>=right||v<Math.max(0,top)||v>=bottom)continue
  const clear=top<125?bottom:top
  if(axis===2){v=clear;continue}
  // The light is as tall as it is wide, so its side may be nearer.
  const far=([a,b])=>Math.abs(a-u)+Math.abs(b-v),ways=[0,-32,32].flatMap(d=>[[u+d,clear],...left>16?[[left,v+d]]:[]])
   .filter(([a])=>a>=16&&a<=canvas.clientWidth-16).sort((a,b)=>far(a)-far(b))
  ;[u,v]=ways.find(p=>!taken(p))||[u,clear]
 }
 return [(u-offset[0])/scale,(v-offset[1])/scale]
}
function readout(e,text,blocked=false){
 const node=$('readout'),b=canvas.getBoundingClientRect()
 node.hidden=false
 if(node.textContent!==text)node.textContent=text
 node.classList.toggle('blocked',blocked)
 node.style.left=clamp(e.clientX-b.left+16,6,b.width-node.offsetWidth-6)+'px'
 node.style.top=clamp(e.clientY-b.top-node.offsetHeight-16,5,b.height-node.offsetHeight-14)+'px'
}
// A lot is one piece of ground. It is pulled by its sides, see plotedges.js.
const isPlot=o=>!!o&&Plots.isLot(o)&&!o.options.mapAngleDeg
const plotOf=(item,objects=scene.objects)=>Edges.read(objects,item,G.context(objects).plots)
const squareMetres=mm2=>(Math.round(mm2/1e5)/10).toLocaleString('ko-KR')+' m²'
function plotSize(lot){
 const b=Edges.box(lot)
 return '대지 '+(b?metres(b[2]-b[0])+' × '+metres(b[3]-b[1])+' m':'넓이 '+squareMetres(lot.ground))
}
function spans(item){
 if(isPlot(item))return H.spans(item).filter(info=>info.axis===2)
 item=streetOf(item)
 const face=Paver.oriented(item,scene.objects)
 const axes=H.spans(face,drawing(item.code),variant(item))
 if(face!==item)for(const info of axes)if(info.axis!==2)info.orientation=face.rotation
 return isStreet(item)?straightPart(item,axes).map(info=>info.key==='lengthMm'?{...info,max:Math.max(Runs.MOST,info.length)}:info):axes
}
// A street can be stored in several pieces. It is shown, measured and changed as
// one, in the name of the piece that is selected. See streetruns.js.
const isStreet=item=>item?.code==='road.straight'
const piecesOf=(item,objects=scene.objects)=>isStreet(item)?Runs.chain(objects,objects.find(o=>o.instanceId===item.instanceId)||item):item?[item]:[]
const streetOf=(item,objects)=>isStreet(item)?Runs.whole(piecesOf(item,objects),item):item
// The part of it with the width of the selected piece. A width, a class or a colour
// is set for that alone.
const partOf=(item,objects=scene.objects)=>isStreet(item)?Runs.run(objects,objects.find(o=>o.instanceId===item.instanceId)||item):item?[item]:[]
const trafficOf=(item,objects=scene.objects)=>piecesOf(item,objects).flatMap(o=>Rules.trafficOn(objects,o))
// A bend has no loose end. Keep the length grip off it and centre the width
// grips on the part of the street that is still straight.
function straightEnds(item){
 const half=streetLength(item)/2,ends=[-half,half],free=[-1,1],{byId}=G.context(scene.objects).network
 for(const o of piecesOf(item)){
  const [shift]=R.rot(o.position.map((n,i)=>n-item.position[i]),(360-item.rotation)%360),turned=o.rotation===item.rotation?1:-1
  for(const {kind,mid,along,cross,r} of byId.get(o.instanceId)?.arcs||[])if(kind==='bend'){
   const s=along*turned,i=s>0?0:1
   ends[i]=shift+mid*turned+s*(cross+r)
   free[i]=0
  }
 }
 return {ends,free:free[0]+free[1],bent:free.includes(0),loose:free.some(Boolean)}
}
function straightPart(item,axes){
 const {ends,free,bent,loose}=straightEnds(item),part=partOf(item),only=part.length<piecesOf(item).length
 if(!bent&&!only)return axes
 // The width grips stand at the part whose width they change.
 const [u,v]=R.rot(Runs.whole(part).position.map((n,i)=>n-item.position[i]),(360-item.rotation)%360),half=streetLength(Runs.whole(part))/2
 const [lo,hi]=only?[Math.max(ends[0],u-half),Math.min(ends[1],u+half)]:ends
 return axes.filter(info=>info.axis||loose).map(info=>info.axis?{...info,at:lo<hi?(lo+hi)/2:u}:bent?{...info,onlySide:free,ends}:info)
}
// Outline a street on the ground instead of boxing in its picture, each part in its
// own width. One that is in the way is marked where it runs, not up to the corner
// its bend cuts off.
function streetFrame(item,blocked=false){
 item=streetOf(item)
 const {ends}=straightEnds(item),[x,y,z]=item.position
 if(blocked&&ends[1]-ends[0]<1000)return footprint(item,true)
 const rows=Runs.parts(piecesOf(item)).map(line=>{
  const o=Runs.whole(line),h=(o.options.roadWidthMm||7200)/2,half=streetLength(o)/2
  const [u,v]=R.rot(o.position.map((n,i)=>n-item.position[i]),(360-item.rotation)%360)
  return {lo:u-half,hi:u+half,low:v-h,high:v+h}
 }).sort((a,b)=>a.lo-b.lo)
 rows[0].lo=ends[0]
 rows.at(-1).hi=ends[1]
 return '<polygon points="'+trail([...rows.flatMap(r=>[[r.lo,r.low],[r.hi,r.low]]),...rows.reverse().flatMap(r=>[[r.hi,r.high],[r.lo,r.high]])].map(p=>{
  const [u,v]=R.rot(p,item.rotation)
  return [x+u,y+v,z]
 })).map(p=>project(p,scene.view).join(',')).join(' ')+(blocked?
  '" stroke="#e03238" fill="#e03238" fill-opacity=".14" stroke-width="'+2/scale+'" stroke-dasharray="'+6/scale+' '+3/scale+'"/>':
  '" fill="none" stroke="#147668" stroke-width="'+1.6/scale+'" stroke-dasharray="'+7/scale+' '+4/scale+'"/>')
}
function compactTools(){return canvas.clientWidth<=720||matchMedia('(pointer: coarse)').matches}
// A phone has no keys.
const turnKey=()=>compactTools()?'‘회전’을':'R을'
// What a hand can do with the selection, in one sentence. Its sizes and its
// direction stand in the panel.
function selectionHint(item){
 const {code,options}=item
 if(options.buildingType==='complex')return '‘단지 편집’을 누르면 동과 정문, 나무를 따로 고칠 수 있어요.'
 if(snap&&code===paving&&!options.site&&Paver.roadEdge(item,scene.objects))
  return '차도와 직각으로 조금 끌면 차도 폭이 바뀌고, 멀리 끌면 보도만 옮겨져요.'
 if(isPlot(item))return '초록 손잡이로 넓이를, 주황 손잡이로 높이를 바꿔요. 가운데를 끌면 옮겨져요.'
 if(options.pavingGroup&&!options.site)return '끌면 함께 움직여요. 하나씩 고치려면 ‘묶음 풀기’를 누르세요.'
 const traffic=trafficOf(item)
 if(traffic.length&&!junctionRef?.ids){
  // Streets that a set had parted run through again and keep their cars.
  const left=Sets.is(code)&&Sets.lift(scene.objects,item,()=>'')||scene
  const lost=(isStreet(item)?lostWith(piecesOf(item)):Rules.lostTraffic(left.objects,item,traffic)).length
  return '위에 놓인 차량과 통행로 '+traffic.length+'개도 함께 움직여요.'+(lost?' 지우면 '+lost+'개는 같이 지워져요.':'')
 }
 if(code===R.junction)return '가운데에서 횡단 방식을 고르고, 모퉁이를 누르면 한 곳만 바꿀 수 있어요.'
 if(Ring.is(item))return '‘속성’에서 크기와 갈래를 바꿀 수 있어요.'
 if(options.mount)return Mount.sits(item)?'벤치를 옮기면 함께 가요. 벤치 밖으로 끌면 '+(code===wheels?'떨어져요.':'일어나요.'):'끌면 다른 자리로 옮길 수 있어요.'
 if(junctionRef?.target===item.instanceId&&junctionRef.corner!=null)return '이 모퉁이만 낮추거나 모든 모퉁이를 함께 바꿀 수 있어요.'
 const tight=code==='road.straight'&&tightest(item.instanceId)
 if(tight)return '모퉁이 반경이 기준 '+Words.size(tight.target)+'보다 작아요. 차도를 늘리거나 옆 차도와 더 벌려 보세요.'
 if(Daylight.hasVehicleLights(code))return '‘속성’에서 '+(code==='vehicle.bicycle'?'사람을 태우거나 ':'')+'야간 조명을 바꿀 수 있어요.'
 if(P.components(code))return '‘세트 풀기’를 누르면 하나씩 옮길 수 있어요.'
 const lack=Overpass.supports(code)&&Overpass.missing(item,scene.objects,scene.mapShapes)
 if(lack)return lack
 const grips=spans(item).map(g=>['초록','파란','주황'][g.axis]+' 손잡이로 '+g.label)
 return grips.length?objectOf(grips.join(', '))+' 바꿔요.':'끌면 움직이고, '+turnKey()+' 누르면 돌아가요.'
}
// The height of a lot is shown on its largest part, or as near to that as the
// window goes. In the hand the grip keeps its place.
function plotCentre(item,lot){
 if(action?.spot)return {...item,position:action.spot}
 const middle=([l,t,r,b])=>[(l+r)/2,(t+b)/2,item.position[2]],top=plotTop(lot)
 const off=p=>{
  const [x,y]=project([p[0],p[1],top],scene.view)
  return Math.hypot(...[[x*scale+offset[0],canvas.clientWidth,60],[y*scale+offset[1]-47,canvas.clientHeight,40]]
   .map(([n,size,inset])=>Math.max(0,inset-n,n+inset-size)))
 }
 let best=middle(lot.seen.reduce((a,b)=>Plots.area(b)>Plots.area(a)?b:a)),miss=off(best)
 if(miss)for(const [l,t,r,b] of lot.seen)for(let i=1;i<12;i++)for(let j=1;j<12;j++){
  const p=[l+(r-l)*i/12,t+(b-t)*j/12,item.position[2]],n=off(p)
  if(n<miss){best=p;miss=n}
 }
 return {...item,position:best}
}
// Which stretch of a line on the drawing the window shows, as two shares of it.
function inView(p,q,inset=24){
 let from=0,to=1
 for(const i of [0,1]){
  const a=p[i]*scale+offset[i],d=(q[i]-p[i])*scale,size=[canvas.clientWidth,canvas.clientHeight][i]
  if(Math.abs(d)<1e-6){if(a<inset||a>size-inset)return [0,1];continue}
  const [t,u]=[(inset-a)/d,(size-inset-a)/d]
  from=Math.max(from,Math.min(t,u))
  to=Math.min(to,Math.max(t,u))
 }
 return from<to?[from,to]:[0,1]
}
// One grip on every side where the lot ends, on a stretch that can be reached.
function plotGrips(lot,item,grips,place){
 const z=item.position[2]+(item.options.walkHeightMm??150),W=canvas.clientWidth,V=canvas.clientHeight
 const few=lot.sides.length<=4
 return lot.sides.map((side,n)=>{
  if(!side.free)return ''
  const {i,s,at,end}=side,[lo,hi]=side.free
  const spot=(a,b)=>project(i?[b,a,z]:[a,b,z],scene.view)
  const run=Math.hypot(...[0,1].map(k=>spot(at,hi)[k]-spot(at,lo)[k]))*scale
  if(!few&&run<24)return ''
  const [x,y]=spot(at,(lo+hi)/2),[u,v]=spot(at+s*1000,(lo+hi)/2),unit=Math.hypot(u-x,v-y)||1
  // The grips of a narrow lot stand a little apart from it.
  const push=Math.max(0,16-Math.abs(at-end)/1000*unit*scale/2)/scale,out=[(u-x)/unit*push,(v-y)/unit*push]
  let best=null
  const [from,to]=inView(spot(at,lo),spot(at,hi))
  for(const t of [.5,.35,.65,.2,.8]){
   const p=spot(at,lo+(hi-lo)*(from+(to-from)*t)).map((q,k)=>q+out[k]),a=p[0]*scale+offset[0],b=p[1]*scale+offset[1]
   if(a<18||b<18||a>W-18||b>V-18||exclusions.some(([l,t,r,d])=>a>l&&a<r&&b>t&&b<d)||
     grips.some(([q,r])=>Math.hypot(p[0]-q,p[1]-r)*scale<30))continue
   best=p
   break
  }
  best??=place([x+out[0],y+out[1]],i)
  grips.push(best)
  return H.knob(best,Math.atan2(v-y,u-x),scale,'#12695e','data-axis="'+i+'" data-grip="plot" data-side="'+n+'"','이 변을 끌어 대지를 넓히거나 줄이기')
 }).join('')
}
function mark(){
 showBond()
 if(section){drawSection();return}
 if(parked&&parked.place!==parkingPlace())parked=null
 const bar=$('objectTools'),target=obj()
 if(!action)showNext(piece?null:target||placed||prerequisite)
 const group=Assembly.pavingGroup(scene.objects,target)
 const ids=group.length>1?new Set(group.map(o=>o.instanceId)):null
 const line=ids?null:new Set(piecesOf(target).map(o=>o.instanceId))
 const sub=selected?parts.filter(p=>(ids||line).has(p.owner)):[]
 if(detailShelf&&!pick&&detailShelf.id!==selected)closeDetails()
 bar.hidden=!sub.length
 if(!sub.length){
  if(mapTools.mark())return
  if(pick===ramp)showCurbs()
  else if(mapStreets())$('highlight').innerHTML=mapTools.buildingPlans()
  else $('highlight').replaceChildren()
  return
 }
 const junction=junctionSelection(target)
 const local=piece?Pieces.geometry(target,piece):null
 const points3=local?.points.map(q=>project(q,scene.view))
 const [x,y,w,h]=points3?bounds(points3.map(q=>({box:[...q,0,0]}))):bounds(sub),pad=5/scale
 const axes=local?.axes||spans(target),grips=[]
 const lot=isPlot(target)?plotOf(target):null
 const shape=ids&&!lot&&Paver.grid(group)
 const handleTarget=shape?{...target,position:shape.position,options:{...target.options,repeat:shape.cols}}:lot?.seen.length?plotCentre(target,lot):local?.target||streetOf(target)
 if(shape)for(const info of axes){
  if(info.key==='repeat')info.length=shape.cols*3000
  if(info.key==='walkWidthMm')info.length=shape.depth
  if(info.axis!==2)info.orientation=shape.rotation
 }
 const border=ids||Plots.isLot(target)?pavingOverlay(ids?group:[target],'group'):local?'<polygon points="'+points3.map(p=>p.join(',')).join(' ')+'" stroke="#147668" fill="#148e76" fill-opacity=".13" stroke-width="'+2/scale+'" stroke-dasharray="'+6/scale+' '+3/scale+'"/>':
  target.code==='road.straight'&&!target.options.mapAngleDeg?streetFrame(target):
  '<rect x="'+(x-pad)+'" y="'+(y-pad)+'" width="'+(w+2*pad)+'" height="'+(h+2*pad)+'" rx="'+pad+'" fill="none" stroke="'+(Mount.bonded(target)?'#7c3aed':'#147668')+'" stroke-width="'+1.6/scale+'" stroke-dasharray="'+7/scale+' '+4/scale+'"/>'+
  (target.options.buildingType||drawing(target.code)?footprint(target):'')
 const focus=focusConflict?.owner===selected&&parts.includes(focusConflict)?focusConflict:null
 const ring=focus?'<circle data-conflict cx="'+focus.x+'" cy="'+focus.y+'" r="'+20/scale+'" stroke="#ca4b19" stroke-width="'+2/scale+'" fill="none"/>':''
 const spots=H.spots(handleTarget,axes,scene.view,scale,project)
 const taps=CurbPanel.targets(target,junction).map(p=>project(p,scene.view)).sort((a,b)=>b[1]-a[1])
 function place(p,axis){
  const at=placeGrip(p,axis,taps,spots.concat(grips))
  if(axis!==2)return at
  // A plan axis can point straight up when the camera turns. Keep its
  // ends usable and move only the height control, within the canvas.
  const blocked=([x,y])=>grips.some(([u,v])=>Math.hypot(x-u,y-v)*scale<30)
  if(!blocked(at))return at
  const [x,y]=at,u=x*scale+offset[0],step=u<canvas.clientWidth/2?32:-32
  for(const dx of [step,-step,step*2,-step*2]){
   if(u+dx<16||u+dx>canvas.clientWidth-16)continue
   const next=placeGrip([x+dx/scale,y],axis,taps)
   if(!blocked(next))return next
  }
  return at
 }
 $('highlight').innerHTML=border+ring+CurbPanel.trace(junction,q=>project(q,scene.view),scale)+axes.map(info=>H.draw(handleTarget,info,scene.view,scale,project,grips,place)).join('')+
  (lot?plotGrips(lot,handleTarget,grips,place):'')
 if(workspace.classList.contains('manipulating'))return
 bar.classList.toggle('partial',!!piece)
 const add=$('addDetail')
 add.hidden=!!piece||!Shelves.additions(sub.find(p=>p.instanceId===selected)||target).length
 add.setAttribute('aria-expanded',String(!!detailShelf))
 CurbPanel.show($('junctionTools'),junction)
 $('partTools').hidden=!piece
 if(piece)$('partTools').innerHTML=local.controls
 $('turnObject').hidden=!!target.options.mount||target.code===ramp||Overpass.supports(target)||Ring.is(target)&&!target.options.legs||target.code===R.crossing&&Snap.hasRoad(scene.objects)
 const mode=$('groundMode'),o=target.options
 const link=target.code===R.crossing?G.attach(target,G.context(scene.objects)):null
 // A lot is one piece, however many strips it is stored in.
 const split=o.site?'':ids?'묶음 풀기':P.components(target.code)?'세트 풀기':(target.code===paving||Modules.supports(target.code))&&o.repeat>1?'칸 나누기':
  link&&(G.landing(link,1)||G.landing(link,-1))?'턱 분리':''
 $('splitGround').hidden=!split
 $('splitGround').textContent=split
 $('editCompound').hidden=o.buildingType!=='complex'
 const restore=$('restorePart'),hidden=piece?[]:Pieces.hiddenParts(target)
 restore.hidden=!hidden.length
 if(hidden.length){
  restore.replaceChildren(new Option('숨긴 부분 복원',''),...hidden.map(({title},i)=>new Option(title,i)))
  restore.onchange=()=>{
   if(!restore.value||action)return
   const {i,key,title}=hidden[restore.value],next=clone(target)
   G.editArm(next,i,{[key]:true})
   if(applyEdit(target,next)){inspect();tip(title+' 복원 완료')}
  }
 }
 const width=target.code==='road.straight'||target.code===R.junction?o.roadWidthMm??7200:target.code===paving&&!o.site?o.walkWidthMm??3000:null
 const driveway=Lots.vehicle(o)&&G.context(scene.objects).entries?.get(target.instanceId)?.roadId
 // The open panel shows the number itself.
 const status=width?propertiesHidden?'폭 '+Words.size(width):'폭':Lots.choice(target.code)&&!o.buildingType?'크기 편집':driveway?(o.passage==='cut'?'보도 복원':'진입로 내기'):
   target.code===R.crossing?(o.lowering==='off'?'턱 유지':'자동 낮춤'):''
 mode.hidden=!status
 mode.textContent=shape&&shape.rows.length>1?'줄 '+status:status
 mode.title=width?'눌러서 폭을 바꿔요. 파란 손잡이를 끌어도 돼요.':status==='크기 편집'?'손잡이로 크기를 바꿀 수 있는 건물로 바꾸기':'눌러서 '+(Lots.vehicle(o)?'차량 진입 방식':target.code===R.crossing?'턱낮춤 방식':'횡단 방식')+' 바꾸기'
 $('toggleProperties').setAttribute('aria-pressed',String(!propertiesHidden))
 positionTools([x,y,w,h],grips.concat(taps),!propertiesHidden&&!piece)
}
function positionTools([x,y,w,h],handles,open){
 if(parked){clearHint();return}
 const bar=$('objectTools')
 const cx=offset[0]+(x+w/2)*scale,cy=offset[1]+(y+h/2)*scale
 const W=canvas.clientWidth,V=canvas.clientHeight,bw=bar.offsetWidth,bh=bar.offsetHeight
 const top=offset[1]+y*scale,bottom=top+h*scale
 const points=handles.map(([x,y])=>[offset[0]+x*scale,offset[1]+y*scale])
 const panel=$('inspector')
 // On phones and tablets the panel stands in the place of the palette, see interface.css.
 const docked=getComputedStyle(panel).position==='fixed'
 let leftPanel=!docked&&cx>W*.6
 let reserve=!open||docked?0:280
 panel.classList.remove('avoidWalk')
 // The centre of the parent road can be far from the selected pavement.
 // Leave the actual grips reachable after every drag.
 if(open&&!docked&&$('mapWalkWidth')&&points.length){
  const inset=panel.offsetTop,height=panel.offsetHeight
  const span=panel.offsetWidth+Math.min(panel.offsetLeft,W-panel.offsetLeft-panel.offsetWidth)
  const hits=left=>points.filter(([a,b])=>(left?a:W-a)<span+16&&b>=inset-16&&b<=inset+height+16)
  const here=hits(leftPanel),there=hits(!leftPanel)
  if(there.length<here.length)leftPanel=!leftPanel
  if(here.length&&there.length){
   const ys=points.map(p=>p[1])
   const low=Math.max(...ys)+16,above=Math.min(...ys)-16-inset,below=V-inset-low
   panel.style.setProperty('--walk-top',(above>=below?inset:low)+'px')
   panel.style.setProperty('--walk-room',Math.max(above,below,80)+'px')
   panel.classList.add('avoidWalk')
  }
  if(span+bw+16<=W)reserve=span
 }
 if(panel.classList.contains('onLeft')!==leftPanel){
  panel.classList.toggle('onLeft',leftPanel)
  placeChrome()
 }
 const minX=8+(leftPanel?reserve:0),maxX=W-8-bw-(leftPanel?0:reserve)
 // Prefer the nearest free space above or below the selection. At high
 // zoom and on phones, also try the corners, clear of the actual grips.
 // On short phone canvases the band immediately below the toolbar can
 // be the only space left above the highest grip of a large building.
 const [upper,lower]=['.tools','.footTools'].map(s=>workspace.querySelector(s))
 const minY=upper.offsetTop+upper.offsetHeight+6,maxY=Math.max(minY,lower.offsetTop-6-bh)
 const candidates=[[cx-bw/2,top-bh-23],[cx-bw/2,bottom+23],
  [cx-bw-w*scale/2-16,cy-bh/2],[cx+w*scale/2+16,cy-bh/2],
  [clamp(cx-bw/2,minX,Math.max(minX,maxX)),minY],[minX,minY],[maxX,minY],[minX,maxY],[maxX,maxY]]
 for(const [a,b] of points)candidates.push([cx-bw/2,b+18],[cx-bw/2,b-bh-18],[a+18,cy-bh/2],[a-bw-18,cy-bh/2])
 // The sentence at the foot of the paper stays readable. It may still change
 // after this, so count with a line of the usual length.
 const notes=workspace.querySelector('.canvasNotes'),paper=canvas.getBoundingClientRect(),line=notes.getBoundingClientRect()
 const more=Math.max(0,300-line.width),centred=getComputedStyle(notes).transform!=='none'
 const from=line.left-paper.left-(centred?more/2:more),to=line.right-paper.left+(centred?more/2:0)
 const foot=line.bottom-paper.top,head=Math.min(line.top-paper.top,foot-26)
 let best,penalty=Infinity
 for(const [u,v] of candidates){
  const l=clamp(u,minX,Math.max(minX,maxX)),t=clamp(v,minY,maxY)
  const covers=points.filter(([a,b])=>a>=l-16&&a<=l+bw+16&&b>=t-16&&b<=t+bh+16).length
  const overlaps=exclusions.some(([x1,y1,x2,y2])=>l+bw>x1+10&&l<x2-10&&t+bh>y1+10&&t<y2-10)
  const hides=l+bw>from&&l<to&&t+bh>head&&t<foot
  const cost=covers*1e6+Number(overlaps)*1e5+Number(hides)*1e4+Math.abs(v-t)+Math.abs(u-l)
  if(cost<penalty){best=[l,t];penalty=cost}
  if(!penalty)break
 }
 bar.style.left=best[0]+'px'
 bar.style.top=best[1]+'px'
 clearHint()
}
// On the smallest screens the bar may have no other place than over the
// sentence. Half a sentence is worse than none, and so is one that hides a grip. While
// something is in the hand the bar is not there, see style.css, and measuring would
// hold up every step.
function clearHint(){
 const bar=$('objectTools'),hint=$('hint')
 if(bar.hidden||workspace.matches('.manipulating,.aiming'))return
 const a=bar.getBoundingClientRect(),b=hint.getBoundingClientRect()
 hint.classList.toggle('behind',a.bottom>b.top&&a.top<b.bottom&&a.right>b.left&&a.left<b.right||
  [...$('highlight').querySelectorAll('[data-grip] circle')].some(grip=>{
   const r=grip.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2
   return x>b.left&&x<b.right&&y>b.top&&y<b.bottom
  }))
}
// The lots that a street or its sidewalks touch or cut.
function lotsBeside(objects,ids){
 const own=objects.filter(o=>ids.has(o.instanceId)&&(o.code==='road.straight'||o.code===paving)).map(Rules.bounds)
 const near=([l,t,r,b])=>own.some(q=>Math.min(q[2],r)-Math.max(q[0],l)>=-10&&Math.min(q[3],b)-Math.max(q[1],t)>=-10)
 return new Set(objects.filter(o=>isPlot(o)&&near(Rules.bounds(o))).map(o=>o.options.pavingGroup||o.instanceId))
}
function linked(item,objects){
 const ids=Assembly.members(objects,item)
 for(const o of objects)if(o.options.mount&&ids.has(Mount.rootId(o.options.mount.id)))ids.add(o.instanceId)
 // The lots along a street close up to it wherever it goes, so nothing holds it there.
 const beside=item.code==='road.straight'?lotsBeside(objects,ids):null
 // The streets that end at this one follow it by themselves, with the sidewalks along them.
 const tied=Runs.read(objects,item)
 return {origin:clone(item),ids,tied,targets:objects.filter(o=>!ids.has(o.instanceId)&&!tied?.stays.has(o.instanceId)&&!beside?.has(Plots.isLot(o)&&(o.options.pavingGroup||o.instanceId)))}
}
function applyPlan(plan){
 // A junction set also cuts, joins and clears what lies around it.
 if(plan.objects){scene.objects=plan.objects;return}
 if(plan.base)scene.objects=clone(plan.base)
 if(plan.lots){joinLots(plan);return}
 const updates=new Map(plan.changes.map(o=>[o.instanceId,o])),edited=gaveWay(plan)
 scene.objects=scene.objects.map(prev=>{
  const next=updates.get(prev.instanceId)
  if(!next)return prev
  edited.push(prev,next)
  return next
 })
 G.settleMany(scene.objects,edited,scene.mapShapes)
}
// What had to go, was cut or stepped aside for something that was moved.
const gaveWay=({cleared=[],sliced=[],shifted=[],grown=[],tied=[]})=>cleared.concat(sliced,shifted.flat(),grown,tied)
// A lot that was moved onto others is one with them from then on. It takes on
// their height, and what stands on it follows.
function joinLots({changes,lots,...plan}){
 const moved=changes.filter(Plots.isLot),group=lots[0].options.pavingGroup||(action?action.group??=crypto.randomUUID():crypto.randomUUID())
 const updates=new Map(changes.map(o=>[o.instanceId,o])),before=scene.objects
 scene.objects=Plots.unite(before.map(o=>updates.get(o.instanceId)||o),moved,lots,group)
 const edited=before.filter(o=>updates.has(o.instanceId)).concat(scene.objects.filter((o,i)=>o!==before[i]),gaveWay(plan))
 // It ends at the lots of another height that it also came to lie on.
 const ids=new Set(moved.map(o=>o.instanceId)),high=o=>o.options.walkHeightMm??150
 scene.objects=scene.objects.flatMap(o=>{
  if(!ids.has(o.instanceId))return [o]
  const b=Rules.bounds(o),cover=scene.objects.filter(q=>Plots.isLot(q)&&high(q)!==high(o)&&q.position[2]===o.position[2]).map(Rules.bounds).filter(q=>Plots.meet(q,b))
  const parts=cover.length?Sets.trim(o,cover,()=>crypto.randomUUID()):[]
  if(!parts.length)return [o]
  edited.push(...parts)
  return parts
 })
 G.settleMany(scene.objects,edited,scene.mapShapes)
}
function planEdit(objects,before,after,ids,widthSide,join){
 if(Streams.supports(after))return planSet(objects,after,before)
 if(Sets.is(after.code)&&(before.rotation!==after.rotation||before.position.some((n,i)=>n!==after.position[i])||
   Ring.is(after)&&!samePose(before,after)))
  return planSet(objects,after,before,ids||linked(before,objects).ids)
 if(after.options.compound){
  const message=Lots.planIssue(window.AtlasBuildings.courtyard(after.options).plan)
  if(message)return {message}
 }
 // Legacy projects may contain a free-standing crossing. Allow changes
 // in place, but any new location must use a real road.
 if(after.code===R.crossing||after.code===zebra||Overpass.supports(after)){
  const issue=crossingIssue(after,objects,before)
  if(issue&&(issue.blockerId||before.position.some((n,i)=>n!==after.position[i])||!crossingIssue(before,objects,before)))return issue
 }
 // A legacy unmounted strip can still be resized on its original axis.
 // A new placement, copy or move always needs a surface.
 const legacyResize=!before.options.mount&&!after.options.mount&&before.rotation===after.rotation&&
  (Mount.walk(after.code)&&before.options.repeat!==after.options.repeat||
   after.code===zebra&&(before.options.widthMm!==after.options.widthMm||before.options.roadWidthMm!==after.options.roadWidthMm))
 if(!legacyResize&&Mount.label(after.code)&&!samePose(before,after)){
  const issue=mountIssue(after)
  if(issue)return issue
 }
 const sizeIssue=Mount.sizeIssue(objects,after)
 if(sizeIssue)return sizeIssue
 const occupied=Modules.conflict(after,objects)
 if(occupied)return occupied
 const accessory=Avenue.installation(after,objects)
 if(accessory?.included&&after.position[2]===accessory.tree.position[2]&&!samePose(before,after))
  return {message:'이 나무에는 이미 같은 부품이 있어요.',blockerId:accessory.tree.instanceId}
 if(after.code===ramp){
  // A detached ramp imported from an older drawing can still be resized
  // in place. Moving it requires an actual raised curb.
  const moved=before.rotation!==after.rotation||!before.position.every((n,i)=>n===after.position[i])
  if((moved||Curb.valid(objects,before))&&!Curb.valid(objects,after))
   return {message:moved?curbHint:'연결된 턱의 길이에 맞게 폭을 조정하세요.'}
 }
 const widthChange=[R.junction,'road.straight'].includes(after.code)&&
  (before.options.roadWidthMm||7200)!==(after.options.roadWidthMm||7200)
 const walkChange=after.code===paving&&!after.options.site&&
  (before.options.walkWidthMm??3000)!==(after.options.walkWidthMm??3000)
 if(after.options.pavingGroup&&before.options.walkHeightMm!==after.options.walkHeightMm){
  const changes=Assembly.pavingGroup(objects,before).map(o=>({...o,options:{...o.options,walkHeightMm:after.options.walkHeightMm}}))
  const all=changes.concat(Overpass.refit(objects,changes,scene.mapShapes))
  return Mount.surfaceIssue(objects,changes)||Overpass.struck(objects,all)||{changes:all}
 }
 // A walk is paved with one kind of block, in however many pieces it is stored.
 if(after.options.pavingGroup&&!after.options.site&&before.options.paver!==after.options.paver)
  return {changes:Assembly.pavingGroup(objects,before).map(o=>({...o,options:{...o.options,paver:after.options.paver}}))}
 const plan=walkChange?Paver.planWidth(objects,before,after,widthSide):
  widthChange&&before.rotation===after.rotation&&(widthSide!==undefined||before.position.every((n,i)=>n===after.position[i]))
   ?Rules.planWidth(objects,before,after,{side:widthSide}):Assembly.plan(objects,before,after,ids,{join})
 if(!plan.message&&(after.code==='road.straight'||walkChange)&&objects.some(o=>o.code===R.crossing||Overpass.supports(o))){
  const updates=new Map(plan.changes.map(o=>[o.instanceId,o]))
  let next=objects.map(o=>updates.get(o.instanceId)||o)
  if(widthChange){
   const clear=Snap.clearCrossings(objects,next)
   next=clear.objects
   for(const o of plan.slid=clear.moved)updates.set(o.instanceId,o)
   plan.changes=[...updates.values()]
  }
  const issue=crossingRoadIssue(objects,next)
  if(issue)return issue
 }
 if(plan.message)return plan
 const kept=Mount.holdGates(objects,before,after)
 if(kept.message)return kept
 if(kept.changes.length){
  const ids=new Set(kept.changes.map(o=>o.instanceId))
  plan.changes=plan.changes.filter(o=>!ids.has(o.instanceId)).concat(kept.changes)
 }
 const lost=Rules.gateIssue(plan.base||objects,plan.changes,scene.mapShapes)||Mount.surfaceIssue(objects,plan.changes)
 if(lost)return lost
 // Neither does anything land on a street or in a house of the map, unless it
 // was there before.
 if(scene.mapShapes?.length)for(const o of plan.changes){
  const from=objects.find(p=>p.instanceId===o.instanceId),issue=from&&!samePose(from,o)&&onMap(o,from)
  if(issue)return issue
 }
 const lifted=after.options.site&&before.options.walkHeightMm!==after.options.walkHeightMm
 if(lifted){
  const all=plan.changes.concat(Overpass.refit(plan.base||objects,plan.changes,scene.mapShapes))
  return Overpass.struck(plan.base||objects,all)||{...plan,changes:all}
 }
 // Half a bridge that stays behind ends at the bank.
 const moved=new Map(plan.changes.map(o=>[o.instanceId,o])),all=plan.base||objects,next=all.map(o=>moved.get(o.instanceId)||o),dry=Streams.retreat(objects,next,spare(next))
 if(dry!==next)plan.base=dry.map(o=>moved.has(o.instanceId)?all.find(q=>q.instanceId===o.instanceId):o)
 return widthChange||walkChange?withYards(plan,plan.base||objects,before.position[2]):plan
}
// Another length of a street, whatever pieces it is stored in. `next` is the whole
// street with its new ends.
function planLength(objects,item,next){
 const line=piecesOf(item,objects)
 if(line.length<2&&streetLength(next)<=G.roadLength.max)return planEdit(objects,item,next)
 const plan=Runs.stretch(objects,line,line.find(o=>o.instanceId===item.instanceId),...Runs.ends([next]),{fresh:spare(objects),lay:planEdit,keep:true})
 if(plan.message)return plan
 const [lost]=plan.off
 if(lost)return {blockerId:lost.instanceId,message:name(lost.code)+' 설치 공간이 부족해요. 먼저 옮기거나 지워 주세요.'}
 return {base:plan.objects,changes:[plan.objects.find(o=>o.instanceId===item.instanceId)],tied:plan.edited}
}
// What is set for a street goes for all of its pieces at this width.
function planWhole(before,after){
 const plan=planEdit(scene.objects,before,after)
 if(plan.message||!isStreet(before))return plan
 const own=['roadWidthMm','lengthMm','repeat','intersections'],had=new Set(plan.changes.map(o=>o.instanceId))
 const keys=Object.keys({...before.options,...after.options}).filter(k=>!own.includes(k)&&before.options[k]!==after.options[k])
 if(keys.length)for(const o of partOf(before))if(!had.has(o.instanceId)){
  const next=clone(o)
  for(const k of keys){
   if(k in after.options)next.options[k]=after.options[k]
   else delete next.options[k]
  }
  plan.changes.push(next)
 }
 return plan
}
// Spare IDs for the pieces a preview cuts. The same ones serve every preview.
const spareIds=[]
function spare(objects,own){
 let used=0
 return ()=>{
  while(used>=spareIds.length||spareIds[used]===own||objects.some(o=>o.instanceId===spareIds[used]))spareIds[used]=freshId()
  return spareIds[used++]
 }
}
// The scene with a junction set in this exact place: `origin` is the set as it was
// before a move, `ids` what travels along. An issue names what cannot give way.
function planSet(objects,entry,origin,ids){
 const water=Streams.supports(entry),fresh=spare(objects,entry.instanceId)
 if(water&&(scene.terrain||scene.mapShapes?.length))return {message:Streams.hint}
 const plan=water?Streams.plan(objects,entry,{origin,fresh}):
  Sets.plan(objects,entry,{origin,ids,slack:origin?1000:1,shapes:scene.mapShapes,fresh})
 if(water)ids=plan.riders
 if(plan.issue)return setIssue(plan.issue)
 // Its square arms neither turn with a street of the map nor join one.
 const lost=onMap(entry,origin)
 if(lost)return lost
 if(!origin&&Sets.loose(entry.code)){
  const laid=Sets.unpack(plan,fresh)
  G.settleMany(laid.objects,laid.entries,scene.mapShapes)
  return {...laid,changes:laid.entries}
 }
 const old=new Map(objects.map(o=>[o.instanceId,o]))
 // A mountain that a stream or a junction covers from end to end is gone.
 const cut=Hills.parted([entry],objects),gone=cut.filter(o=>!Hills.left(o,plan.objects).length).length
 return {...plan,gone,hills:cut.length-gone,changes:plan.objects.filter(o=>o.instanceId===entry.instanceId||ids?.has(o.instanceId)&&old.has(o.instanceId))}
}
function setIssue({o,existing,message}){
 return {existing,blockerId:o?.instanceId,message:existing?Rules.josa(name(o.code),'가','이')+' 이미 있어요. 누르면 선택해요.':
  message||Rules.josa(Rules.nameOf(o),'와','과')+' 겹쳐요. 조금 떨어뜨려 주세요.'}
}
function samePose(a,b){
 return a.rotation===b.rotation&&a.position.every((v,i)=>v===b.position[i])&&JSON.stringify(a.options)===JSON.stringify(b.options)
}
// Each preview uses the same original geometry, including for the return
// trip. Never let a previously displaced neighbour become a snap point.
function previewEdit(next,e,message,widthSide,known){
 const {old,origin,ids}=action
 action.invalidEdit=null
 workspace.classList.add('manipulating')
 const moved=next.rotation!==origin.rotation||next.position.some((n,i)=>n!==origin.position[i])
 if(Streams.supports(origin)||Sets.is(origin.code)&&(moved||action.setPlan||action.mode==='move'&&home)){previewSet(next,e,message);return}
 if(!samePose(obj(origin.instanceId)||obj(),next)||action.affected&&widthSide!==action.appliedSide){
  const moving=action.mode==='move',objects=action.detached?action.targets:old.objects
  const plan=known||(moving||action.mode==='turn'||Overpass.supports(origin)?carryTo(next,ids?action:linked(origin,objects),objects,moving):
    action.mode==='resize'&&isStreet(origin)&&action.info.key==='lengthMm'?planLength(objects,origin,next):planEdit(objects,origin,next,ids,widthSide))
  action.aside=!!plan.note&&!plan.stuck
  action.stuck=plan.stuck
  if(obstacle(plan.message?plan:null)){
   action.invalidEdit=plan
   // A release takes it back, so it is already shown where it was.
   if(action.changed&&!action.detached){
    restart()
    action.changed=false
    action.hides=false
    render()
   }
   $('snapGuide').innerHTML=footprint(next,true)
   readout(e,action.mode==='resize'?'놓으면 처음 크기로 돌아가요':'놓으면 제자리로 돌아가요',true)
   return
  }
  if(plan.note){
   next=plan.changes.find(o=>o.instanceId===origin.instanceId)||next
   message=plan.note
   tip(name(next.code)+' · '+message)
   Align.clear()
  }
  message=slidNote(plan,roomNote(plan)||message)
  if(plan.lost?.length)$('snapGuide').innerHTML+=markLost({cleared:plan.lost})
  // This frame or the last one takes things away. Each starts from the whole scene.
  if(plan.base||plan.lots||action.based)restart()
  action.based=!!(plan.base||plan.lots)
  if(action.affected){
   const included=new Set(plan.changes.map(o=>o.instanceId))
   for(const prev of old.objects)if(action.affected.has(prev.instanceId)&&!included.has(prev.instanceId))plan.changes.push(clone(prev))
   // A preview can temporarily lose a mast or a raised sidewalk. Restore
   // its fittings and cuts before settling the next frame.
   if(action.detached||scene.objects.length<old.objects.length){
    const present=new Set(scene.objects.map(o=>o.instanceId))
    for(const [i,o] of old.objects.entries()){
     if((o.options.mount||o.code===ramp)&&!present.has(o.instanceId))scene.objects.splice(i,0,clone(o))
    }
   }
  }
  action.affected=new Set(plan.changes.map(o=>o.instanceId))
  action.appliedSide=widthSide
  action.changed=action.detached||!!plan.base||!samePose(next,origin)
  action.joins=!!plan.lots
  action.made=plan
  applyPlan(plan)
  render()
  foretell()
 }else{
  clearObstacle()
  action.aside=false
  action.stuck=''
  // The hand went on, but nothing else happens. What was said still counts.
  if(action.affected&&action.made){
   message=slidNote(action.made,roomNote(action.made)||message)
   if(action.made.lost?.length)$('snapGuide').innerHTML+=markLost({cleared:action.made.lost})
  }
 }
 readout(e,hideNote(action.hides,action.joins?'기존 대지와 합침':message))
}
// Whether what is in the hand would hide a post here, once it is let go.
function foretell(){
 const moves=['move','turn','road','set','place'].includes(action.mode)&&action.changed
 action.hides=moves&&losesPosts(action.had??=signalPosts(action.old.objects))
}
function restart(){
 scene=unpack(snapshot(action.old))
 action.affected=null
}
// Moving a set opens the streets it lands on and closes the ones it leaves. Where
// it cannot stand it stays put, with the reason, just as a release would leave it.
function previewSet(next,e,message){
 const {old,origin,ids}=action,key=JSON.stringify([next.position,next.rotation,next.options])
 if(key!==action.planKey){
  action.planKey=key
  const same=samePose(next,origin)
  if(same)wall=null
  action.setPlan=next.issue?setIssue(next.issue):same?{objects:old.objects}:planEdit(old.objects,origin,next,ids)
  action.homing=same&&home>0
  action.changed=!same&&!action.setPlan.message
  scene.objects=action.changed?action.setPlan.objects:old.objects
  render()
  foretell()
 }
 const plan=action.setPlan
 action.invalidEdit=plan.message?plan:null
 $('snapGuide').innerHTML=plan.message?setOutline(next,true):markLost(plan)
 if(obstacle(action.invalidEdit))readout(e,'놓으면 제자리로 돌아가요',true)
 else readout(e,hideNote(action.hides,action.homing?homeNote('끌면'):setNote(plan)||message))
}
// A sidewalk beside a street is pulled in two ways. Close to its place it takes
// the edge of the street along. Farther out, or when the street cannot get any
// narrower, it comes loose and follows the hand. A pull along the street is
// always a move. Recompute each width from the press, even when returning home
// or switching Alt.
function dragPavingEdge(e,p){
 const {old,world,bank}=action
 if(!bank)return false
 const {road,u,v,sign,side}=bank
 const travel=sign*(p[v]-world[v])
 if(action.bankWidth===undefined&&Math.abs(travel)<=1.25*Math.abs(p[u]-world[u])){
  action.bank=null
  return false
 }
 const width=road.options.roadWidthMm??G.defaults.roadWidthMm
 const wanted=width+travel*(e.altKey?2:1)
 const mm=G.dragWidth(wanted),loose=action.bankWidth===null
 if(!e.altKey&&(travel>clamp(90/scale,3600,8000)*(loose?.8:1)||wanted<mm-1500*(loose?.8:1))){
  if(!loose){
   restart()
   action.bankWidth=null
   action.changed=false
   action.invalidEdit=null
  }
  return false
 }
 if(loose){
  $('snapGuide').replaceChildren();Align.clear()
  tip(selectionHint(action.origin))
  action.made=null
  action.aside=action.based=false
 }
 const label='차도 폭 '+mm/1000+' m · '+(e.altKey?'양쪽 대칭':'한쪽 조절')
 if(mm!==action.bankWidth||action.bankAlt!==e.altKey){
  action.bankWidth=mm
  action.bankAlt=e.altKey
  const next={...road,options:{...road.options,roadWidthMm:mm}}
  const plan=mm!==width&&planEdit(old.objects,road,next,undefined,e.altKey?0:side)
  action.invalidEdit=plan?.message?plan:null
  action.bankPlan=plan||{}
  if(!obstacle(action.invalidEdit)){
   workspace.classList.add('manipulating')
   scene=unpack(snapshot(old))
   if(plan)applyPlan(plan)
   action.changed=mm!==width
   render()
  }
 }
 readout(e,action.invalidEdit?'이 폭으로 바꿀 수 없어요':slidNote(action.bankPlan,label),!!action.invalidEdit)
 return true
}
// The cells a sidewalk gains or loses at an end. The selection stays on one that is left.
function layColumns(shape,cols,{added,removed,ids}){
 scene.objects=scene.objects.filter(o=>!ids.has(o.instanceId)).concat(added)
 if(ids.has(selected)){
  const row=shape.rows.find(r=>r.cells.some(c=>c.tile.instanceId===selected))
  selected=row.cells.find(c=>!ids.has(c.tile.instanceId)).tile.instanceId
 }
 if(cols===1&&shape.rows.length===1)delete obj().options.pavingGroup
 G.settleMany(scene.objects,[...removed,...added],scene.mapShapes)
}
function resizeColumns(e,travel){
 const {shape,old,side}=action
 const direction=e.altKey?0:side
 const min=e.altKey&&shape.cols%2===0?2:1
 const cols=Math.max(min,shape.cols+Math.round(side*travel/3000)*(e.altKey?2:1))
 if(action.cols!==cols||action.columnSide!==direction){
  action.cols=cols
  action.columnSide=direction
  const plan=Paver.columns(old.objects,shape,direction,cols,freshId)
  action.invalidEdit=plan.message?plan:null
  if(!obstacle(action.invalidEdit)){
   scene=unpack(snapshot(old))
   selected=action.selection.selected
   layColumns(shape,cols,plan)
   action.changed=cols!==shape.cols
   workspace.classList.add('manipulating')
   render()
  }
 }
 const label=cols+' × '+shape.rows.length+'칸 · 길이 '+cols*3+' m'+(e.altKey?' · 양쪽 대칭':'')
 readout(e,action.invalidEdit?'여기까지 늘릴 수 없어요':label,!!action.invalidEdit)
}
// A mountain is drawn from corner to corner, and against another one without a gap.
function drawnHill(e,origin,info){
 const rest=action.old.objects,[clientX,clientY]=action.start,z=origin.position[2],near=snapStep(e)?undefined:0
 const a=Hills.corner(plane({clientX,clientY},z),rest,near),b=Hills.corner(plane(e,z),rest,near),deep=Sizes.axes(origin.code)[1]
 const far=[0,1].map(i=>b.position[i]-a.position[i]),turned=origin.rotation%180?1:0
 if(Math.max(...far.map(Math.abs))<info.min)return origin
 const long=[0,1].map(i=>{
  const row=turned===i?info:deep,n=Math.abs(far[i])
  return b.exact[i]&&n>=row.min&&n<=row.max?n:Sizes.fit(row,n)
 })
 return {...origin,position:[0,1].map(i=>Math.round(a.position[i]+(Math.sign(far[i])||1)*long[i]/2)).concat(z),
  options:{...origin.options,widthMm:long[turned],depthMm:long[1-turned]}}
}
// A piece from the size table is drawn like a line, from the first point to the
// pointer along the nearer axis. A slip of the hand keeps the default size.
function drawnLine(e,origin,info){
 if(Hills.supports(origin))return drawnHill(e,origin,info)
 const p=plane(e,origin.position[2]),[x,y]=Bearing.rot(p.map((v,i)=>v-origin.position[i]).concat(0),-Bearing.angle(origin))
 if(info.area){
  // A lawn is drawn from corner to corner.
  const deep=Sizes.axes(origin.code)[1]
  if(Math.max(Math.abs(x),Math.abs(y))<info.min)return origin
  const wide=H.resized(origin,{...info,length:0,step:1},Math.sign(x)||1,(Math.sign(x)||1)*Sizes.fit(info,Math.abs(x)),0)
  return H.resized(wide,{...deep,length:0,step:1},Math.sign(y)||1,(Math.sign(y)||1)*Sizes.fit(deep,Math.abs(y)),0)
 }
 const cross=Math.abs(y)>Math.abs(x),travel=cross?y:x,side=Math.sign(travel)
 if(Math.abs(travel)<info.min)return origin
 const item=cross?{...origin,rotation:(origin.rotation+90)%360}:origin
 return H.resized(item,{...info,length:0,step:1},side,side*Sizes.fit(info,Math.abs(travel)),0)
}
// The deck of a bridge that was just pressed down gets as wide as the hand goes
// along the street, but only up to a house. Many draw it from kerb to kerb, which
// says nothing about the width. Small things make room as for the press alone.
function widenNew(e){
 const {origin,info,start:[clientX,clientY]}=action,from=plane({clientX,clientY}),to=plane(e)
 const [along]=Bearing.rot([to[0]-from[0],to[1]-from[1],0],-Bearing.angle(origin))
 const next=H.resized(origin,info,Math.sign(along)||1,along,0)
 if(!samePose(action.last,next)){
  const shown=scene,{affected}=action
  restart()
  const {entry,issue,cleared}=giveWay(next)
  if(issue){scene=shown;action.affected=affected}
  else{
   action.last=obj(layLot({entry,cleared}))
   action.cleared=cleared
   render()
  }
 }
 readout(e,H.label(action.last,H.measure(action.last,action.info)))
}
function resizeSelected(e,placing=false){
 let {origin,info,start}=action
 if(placing&&Overpass.supports(origin)){widenNew(e);return}
 const dx=e.clientX-start[0],dy=e.clientY-start[1]
 const oriented=info.orientation!=null?{...origin,rotation:info.orientation}:origin
 let travel
 if(scene.terrain&&info.axis!==2){
  // A grouped grip belongs to the whole footprint, even when only its
  // outer row is being resized. New placements start at the pointer.
  const group=action.shape
  const target=group?{...oriented,position:group.position}:oriented
  const grip=group&&info.key==='walkWidthMm'?{...info,length:group.depth}:info
  travel=AtlasTerrain.gripTravel(scene.terrain,scene.view,target,grip,placing?0:action.side,dx/scale,dy/scale)
 }else travel=H.delta(oriented,info.axis,dx,dy,scene.view,scale,flatProject)
 action.resizeAlt=e.altKey
 if(!placing&&origin.code==='road.straight'&&info.key==='lengthMm'&&snapStep(e)){
  // Meet the street ahead exactly, even between two grid lines.
  const own=new Set(piecesOf(origin,action.old.objects)),met=Roads.pull(origin,action.side,travel,action.old.objects.filter(o=>!own.has(o)))
  if(met!==null){travel=met;info={...info,step:1}}
 }
 if(info.rises)info={...info,step:snapStep(e)?G.lotRise.snap:G.lotRise.step}
 if(action.shape&&info.key==='repeat')return resizeColumns(e,travel)
 const side=placing?(info.onlySide||Math.sign(travel)||1):action.side
 const symmetric=!placing&&info.axis!==2&&!info.onlySide&&!info.centered&&e.altKey
 const bothRows=symmetric&&info.key==='walkWidthMm'&&action.shape?.rows.length>1
 if(bothRows){
  const rows=action.shape.rows,opposite=(side>0?rows[0]:rows.at(-1)).width
  info={...info,min:info.min+Math.max(0,info.length-opposite),max:info.max-Math.max(0,opposite-info.length)}
 }else if(symmetric){
  info={...info,centered:true}
  if(info.key==='walkWidthMm'){
   // Keep each edge on its 10 cm grid even at the width limits.
   info.step*=2
   info.min+=(info.length-info.min)%info.step
   info.max-=(info.max-info.length)%info.step
  }
 }
 const line=placing&&info.axis===0&&!info.centered&&Sizes.axes(origin.code)
 const next=line?drawnLine(e,origin,info):H.resized(oriented,info,side,travel,dy)
 const updated=H.measure(next,info)
 const message=bothRows?'보도 전체 폭 '+(action.shape.depth+2*(updated.length-info.length))/1000+' m · 양쪽 대칭':
   H.label(next,updated)+(symmetric?' · 양쪽 대칭':'')
 if(placing){
  // Recompute the station of a mounted stripe even if the pointer
  // switches sides while holding the same width.
  const band=next.code===zebra||next.code===R.crossing
  const plan=band&&planEdit(scene.objects,action.origin,next)
  action.invalidEdit=band?(plan.message?plan:null):Modules.conflict(next,scene.objects)||Rules.check(scene.objects,null,next)
  if(obstacle(action.invalidEdit)){readout(e,'여기까지 늘릴 수 없어요',true);return}
  if(!samePose(action.last,next)){
   updateHeight(next)
   applyPlan({changes:[next]})
   action.last=next
   render()
  }
  readout(e,info.area?Words.size(Sizes.of(next.code,next.options).widthMm)+' × '+Words.size(Sizes.of(next.code,next.options).depthMm):message)
  return
 }
 if(updated.length===info.length){next.options={...origin.options};next.rotation=origin.rotation}
 updateHeight(next)
 const widthSide=info.key==='walkWidthMm'||info.key==='roadWidthMm'?info.centered||bothRows?0:side:undefined
 const stop=info.axis!==2&&(standsAlone(origin)||Streams.supports(origin))?stopAt(next,oriented,info,side,travel):{}
 action.stopped=stop.name
 if(stop.name)previewEdit(stop.next,e,H.label(stop.next,H.measure(stop.next,info))+' · '+stop.name+'까지',undefined,stop.plan)
 else previewEdit(next,e,message,widthSide,stop.plan)
}
// Something that is pulled over what is in its way ends right at it, between two
// steps of the grid if need be. That place is looked for once: whatever is larger
// has no room either.
function stopAt(next,oriented,info,side,travel){
 const {old,origin,ids}=action,key=info.centered?0:side,known=action.stops?.[key],far=side*travel
 if(known&&far>=known.far)return known
 if(samePose(obj(origin.instanceId),next))return {}
 // Pulled over a house of the map it ends there as well. Only a building that is
 // put down on one takes its place.
 const plan=to=>{
  const found=planEdit(action.detached?action.targets:old.objects,origin,to,ids),gone=found.message?[]:hidNew(to,origin)
  return gone.length?{name:'건물',outline:gone.map(s=>s.points),message:'건물과 겹쳐요. 조금 떨어뜨려 주세요.'}:found
 },issue=plan(next)
 const nameOf=issue=>issue.name||issue.blockerId&&Rules.nameOf(old.objects.find(o=>o.instanceId===issue.blockerId))
 if(!issue.message||far<=0||!nameOf(issue))return {plan:issue}
 const step=drawing(origin.code)||info.key==='repeat'||Streams.supports(origin)?info.step:1,sized=mm=>{
  const to=H.resized(oriented,{...info,step},side,side*mm,0)
  updateHeight(to)
  return to
 }
 let lo=0,hi=far
 while(hi-lo>step/2){
  const mid=(lo+hi)/2
  if(plan(sized(mid)).message)hi=mid
  else lo=mid
 }
 const fit=sized(lo),name=nameOf(plan(sized(hi)))||nameOf(issue)
 // Where nothing is gained the reason is worth more.
 if(H.measure(fit,info).length===info.length)return {plan:issue}
 return (action.stops??={})[key]={far:hi,name,next:fit,plan:plan(fit)}
}
// One side of a lot in the hand, always planned from the scene at the press.
function startSide(e,n){
 const lot=plotOf(obj())
 Object.assign(action,{mode:'side',lot,side:lot.sides[n],world:plane(e,plotTop(lot)),to:lot.sides[n].at})
 readout(e,plotSize(lot))
}
const plotTop=lot=>lot.z+(lot.tiles[0].o.options.walkHeightMm??150)
function sideTravel(e){
 const {lot,side:{i,at,free:[lo,hi]},world,start}=action
 if(!scene.terrain)return plane(e,plotTop(lot))[i]-world[i]
 const middle=(lo+hi)/2,position=(i?[middle,at]:[at,middle]).concat(lot.z)
 return AtlasTerrain.gripTravel(scene.terrain,scene.view,{position,options:{}},{direction:i?[0,1]:[1,0]},0,(e.clientX-start[0])/scale,(e.clientY-start[1])/scale)
}
function dragSide(e){
 if(!action.moved)return
 const {lot,side,old}=action,step=snapStep(e)
 const stop=Edges.rest(old.objects,lot,side,side.at+sideTravel(e),{step:step||100,reach:step?clamp(16/scale,150,1200):0})
 if(stop.to!==action.to){
  action.to=stop.to
  const plan=action.plan=Edges.move(old.objects,lot,side,stop.to,{fresh:spare(old.objects),group:action.group??=crypto.randomUUID()})
  scene.objects=plan.objects
  selected=plan.keep?.(action.selection.selected)||action.selection.selected
  action.changed=plan.objects!==old.objects
  workspace.classList.add('manipulating')
  obstacle(plan.issue||null)
  render()
 }
 const {plan}=action,now=plotOf(obj()),by=stop.by&&plan?.objects.find(o=>o.instanceId===stop.by.instanceId)
 $('snapGuide').innerHTML=by?sideGuide(side,stop.to,Rules.bounds(by),plotTop(lot)):''
 readout(e,plan?.issue?'여기까지 늘릴 수 없어요':plotSize(now)+(plan?.joined?' · 기존 대지와 합침':stop.gone?' · 이 부분 지움':by?' · '+kindName(by)+'에 맞춤':stop.least?' · 최소':''),!!plan?.issue)
}
// The line on which a side of the lot and its neighbour meet.
function sideGuide({i,lo,hi},at,b,z){
 const ends=[Math.min(lo,b[1-i]),Math.max(hi,b[3-i])].map(n=>project(i?[n,at,z]:[at,n,z],scene.view).join(' '))
 return '<path d="M'+ends.join('L')+'" stroke="#0b7f91" stroke-width="'+1.6/scale+'" stroke-dasharray="'+6/scale+' '+4/scale+'" fill="none"/>'
}
function finishSide(e){
 if(Math.hypot(e.clientX-action.start[0],e.clientY-action.start[1])>4)action.moved=true
 dragSide(e)
 const {plan,old,changed}=action
 if(plan?.issue){
  canvas.onpointercancel()
  obstacle(plan.issue)
  return
 }
 if(changed){
  layPlots(plan)
  checkpoint(old)
  render();inspect()
  tip(plan.joined?'옆 대지와 하나로 합쳤어요.':plotSize(plotOf(obj()))+'로 바꿨어요.')
 }
 endGesture()
}
// What stands on the ground follows it. Keep the undo snapshot as it was.
function layPlots({objects,edited}){
 scene.objects=objects.map(o=>G.settles(o.code)?{...o,position:[...o.position]}:o)
 G.settleMany(scene.objects,edited,scene.mapShapes)
}
// A typed size moves one side and leaves the other where it is.
const plotEnds=(lot,i)=>lot.sides.filter(q=>q.i===i&&q.free).sort((p,q)=>q.s-p.s)
function sizePlot(object,i,label,mm){
 const lot=plotOf(object),b=Edges.box(lot),from=b[i+2]-b[i],wanted=clamp(Math.round(mm/100)*100,1800,200000)
 const limit=Words.limit(label,mm/1000,1.8,200,' m')
 let plan,side
 for(side of plotEnds(lot,i)){
  const {to}=Edges.rest(scene.objects,lot,side,side.at+side.s*(wanted-from),{step:1})
  plan=Edges.move(scene.objects,lot,side,to,{fresh:freshId,group:crypto.randomUUID()})
  if(plan.objects!==scene.objects)break
 }
 if(!plan||plan.objects===scene.objects){
  inspect()
  if(wanted!==from)obstacle(plan?.issue||{message:'옆에 차도나 보도가 있어 더 '+(wanted>from?'늘릴':'줄일')+' 수 없어요.'})
  else if(limit)tip(limit)
  return
 }
 clearObstacle()
 const before=snapshot(),id=object.instanceId
 layPlots(plan)
 selected=plan.keep(id)
 remember(before);render();inspect()
 // A street or sidewalk in the way holds the side before it is there.
 const now=Edges.box(plotOf(obj())),got=now?now[i+2]-now[i]:wanted
 tip(plan.joined?(limit?limit+' ':'')+'옆 대지와 하나로 합쳤어요.':
  Math.abs(got-wanted)>50?'옆에 차도나 보도가 있어 '+Words.size(got)+'까지만 '+(wanted>from?'늘렸어요.':'줄였어요.'):
  (limit||objectOf(label)+' '+Words.size(wanted)+'로 바꿨어요.')+' '+sideName(i,-side.s)+' 변은 그대로예요.')
}
// A typed height lifts the whole lot and everything on it.
function raisePlot(object,typed){
 const {max}=G.lotRise,mm=G.lotHeight(clamp(typed,0,max)),limit=typed<0||typed>max?'대지 높이는 0 m부터 '+max/1000+' m까지예요.':''
 const next=clone(object)
 next.options.walkHeightMm=mm
 const plan=mm!==plotTop(plotOf(object))-object.position[2]&&planEdit(scene.objects,object,next)
 if(!plan||plan.message){
  inspect()
  if(!obstacle(plan||null)&&limit)tip(limit)
  return
 }
 clearObstacle()
 change(()=>applyPlan(plan))
 inspect()
 const turned=plan.changes.some(Overpass.supports)
 tip(limit||'대지 높이를 '+(mm?Words.size(mm)+'로':'차도와 같게')+' 바꿨어요.'+(hiddenStairs()||(turned?' 육교 계단은 반대쪽으로 돌렸어요.':'')))
}
// A lot as high as a bridge, or a wall across its stairs, leaves them no place.
function hiddenStairs(bridges=scene.objects.filter(Overpass.supports)){
 const layout=bridges.length&&G.context(scene.objects)
 return bridges.some(o=>Overpass.stuck(o,layout).length)?' 높은 대지에 육교 계단이 막혀요. 대지를 낮추거나 육교를 옮겨 주세요.':''
}
// A signal post stands on the walk or the lot beside its crossing. Where a street
// was moved away from that ground the post is gone: how many each crossing has.
function signalPosts(objects=scene.objects){
 const bands=objects.filter(o=>o.code===R.crossing&&o.options.signals!==false)
 if(!bands.length)return new Map()
 const layout=G.context(objects)
 return new Map(bands.map(o=>[o.instanceId,G.expand(G.attach(o,layout)).parts.filter(p=>p.code==='traffic_control.signal.pole').length]))
}
const UNDO=' 실행 취소로 되돌릴 수 있어요.',POSTS='신호등 지주는 보도나 대지 위에만 서서 숨겼어요.'
// Whether a crossing that is still there has fewer posts than it `had`.
function losesPosts(had,objects){
 const has=[...had.values()].some(Boolean)&&signalPosts(objects)
 return !!has&&[...had].some(([id,n])=>has.has(id)&&has.get(id)<n)
}
// The same before it is let go: `objects` is the scene as it would be then.
const hideNote=(hides,message)=>hides?[message,'신호등 숨김'].filter(Boolean).join(' · '):message
const sceneAfter=(plan,objects=scene.objects,moved=new Map(plan.changes.map(o=>[o.instanceId,o])))=>
 plan.objects||(plan.base||objects).map(o=>moved.get(o.instanceId)||o)
const sceneWith=(plan,gone=new Set((plan.cleared||[]).map(o=>o.instanceId)))=>
 plan.objects||(plan.base||scene.objects).filter(o=>!gone.has(o.instanceId)).concat(plan.changes.map((o,i)=>({...o,instanceId:'copy '+i})))
// Before the press the hint says it, next to `note` or to what it says already. It is
// written anew at every step of the hand, so that nothing has to be taken back.
function hoverHides(hides,note=''){
 if(!hides&&!note)return
 const said=$('hint').textContent,own=name(pick)+' · '
 tip(hideNote(hides,note?own+note:said.startsWith(own)&&!said.endsWith('.')?said:name(pick)))
}
// Only ground takes the ground from a post. The scene with one more piece of it.
const takesGround=code=>code.startsWith('road.')
function hidesPosts(entry){
 if(!takesGround(entry.code))return false
 const gone=new Set((entry.cleared||[]).map(o=>o.instanceId))
 return losesPosts(signalPosts(),scene.objects.filter(o=>!gone.has(o.instanceId)).concat(entry))
}
// What a move did, in words. `done` tells what else had to change, `had` the posts
// there were. If both happened both are said, with one word about taking it back.
// Someone sat down or got up. A bench that was moved with people on it says nothing.
const poses={'people.walking':'걷기','people.standing':'서 있기','people.running':'달리기','people.sitting':'네모 의자에 앉기'}
function seatDone(before,after){
 const now=Mount.sits(after)&&after.options.mount,was=before&&before.options.mount
 const rolls=after.code===wheels
 if(!now)return was&&Mount.sits(after)?(rolls?'벤치 옆을 떠났어요.':'벤치에서 일어났어요.')+UNDO:''
 if(was?.id===now.id)return rolls?'벤치 반대쪽 옆으로 옮겼어요.':'옆자리로 옮겨 앉았어요.'
 return ({[wheels]:'벤치 옆에 나란히 있어요.','people.stroller':'벤치에 앉고 유모차는 옆에 세웠어요.','people.dog_walker':'벤치에 앉았어요. 개는 곁에서 기다려요.'}[after.code]||'벤치에 앉았어요.')+' 벤치를 옮기면 함께 가요.'
}
const wheels='people.wheelchair'
function moveDone(had,done){
 if(!losesPosts(had))return done
 return done?done.replace(UNDO,'').replace(/ (이어서|차도를 건너편까지) [^.]*\.$/,'')+' '+POSTS+UNDO:POSTS+' 횡단보도 옆에 보도를 깔면 다시 나타나요.'
}
// Past the kerb heights the buttons go by half a metre.
function nextRise(mm,dir){
 const {snap:by,max}=G.lotRise,low=G.choices.walkHeightMm
 const steps=low.concat(Array.from({length:max/by},(_,i)=>(i+1)*by))
 return dir>0?steps.find(n=>n>mm)??max:steps.filter(n=>n<mm).at(-1)??0
}
// Where a side of the lot points on the screen.
function sideName(i,s){
 const [x,y]=flatProject(i?[0,s,0]:[s,0,0],scene.view),near=Math.min(Math.abs(x),Math.abs(y))*3<Math.max(Math.abs(x),Math.abs(y))
 const across=x>0?'오른쪽':'왼쪽',down=y>0?'아래쪽':'위쪽'
 return !near?across+' '+down.slice(0,-1):Math.abs(x)>Math.abs(y)?across:down
}
function illuminate(light){
 patchDraw(parts,light)
 currentBox=bounds(lighting?parts.concat(lighting.boxes.map(box=>({box}))):parts)
}
// A picture that came late has neither the colours of the hour nor the shade on it yet.
let arriving=0
function arrive(){
 clearTimeout(arriving)
 if(!scene.environment)return
 arriving=setTimeout(()=>action||masses.shown?arrive():illuminate(),60)
}
window.AtlasArtwork?.onarrive(arrive)
// Streets are drawn between the buildings. Look through them while the brush
// is armed, and put the view back afterwards unless the button was used.
let dimmed=false
function roadView(on){
 dimmed=false
 canvas.classList.toggle('mapRoadView',on)
 $('mapRoadView').setAttribute('aria-pressed',on)
 $('mapRoadView').textContent=on?'전체 다시 보기':scene.objects.length?'길만 선택':'건물 흐리게'
}
$('mapRoadView').onclick=()=>{
 if(action)return
 const on=!canvas.classList.contains('mapRoadView')
 if(!mapStreets()&&(tool!=='pointer'||mapTools.selected()?.kind!=='road'))setTool('pointer')
 peek.clear()
 roadView(on)
 if(mapStreets())tip(on?'건물을 흐리게 했어요. 누른 채 끌어 차도를 그리세요.':'건물이 다시 보여요. 누른 채 끌어 차도를 그리세요.')
 else tip(on?'건물 뒤에 있는 지도 차도를 선택할 수 있어요. 저장한 그림에는 건물도 보여요.':'건물을 다시 선택할 수 있어요.')
}
function syncCamera(){
 environment.sync()
 orbit.sync()
 P.update(scene.view)
 measureTools()
}
// The camera of the detailed drawing that is on the screen.
let drawn=null
function render(refit=false,rotating=false){
 masses.hide()
 if(!rotating)guests=null
 if(scene.terrain&&scene.pitchDeg<Bearing.isoPitch)delete scene.pitchDeg
 Bearing.setPitch(scene.pitchDeg)
 curbState=null
 nextAnchor=undefined
 peek.clear()
 const colorsChanged=symbols.refresh(scene)
 if(colorsChanged){geometryCache.clear();masses.forget()}
 parts=arrange(scene.objects,scene.view)
 drawn={view:scene.view,g:Bearing.g,h:Bearing.h}
 symbols.prune()
 $('workspace').dataset.mode=Ink.current(scene).mode
 illuminate()
 if(filling)drawFill()
 // Orbit frames only change the projection. Avoid layout and palette rebuilds
 // between pointer samples, especially for blocks with hundreds of roofs.
 if(rotating){
  if(refit)fit(true)
  return
 }
 syncCamera()
 conflicts=detectConflict(parts)
 focusConflict=null;conflictIndex=0
 $('warning').hidden=!conflicts.length
 $('warning').textContent=conflicts.length?'보행 구간과 겹친 시설 '+conflicts.length+'개 · 위치 보기 →':''
 $('startHere').hidden=!!scene.objects.length||!!scene.mapShapes?.length||!!scene.parkPlan||!!scene.terrain||tool!=='pointer'||saving.isExample
 const canExport=parts.length>0
 if($('emptyExport').hidden!==canExport){
  $('emptyExport').hidden=canExport
  for(const button of [$('svgOut'),$('pngOut'),$('viewPng')]){
   button.disabled=!canExport
   if(canExport)button.removeAttribute('aria-describedby')
   else button.setAttribute('aria-describedby','emptyExport')
  }
 }
 AtlasMapImport.credit('mapCredit',scene.mapSource==='OpenStreetMap',scene.openFreeMap)
 mapTools.sync()
 const roads=scene.mapShapes?.filter(shape=>shape.kind==='road').length||0
 const sites=scene.mapShapes?.filter(s=>s.kind==='site').length||0
 const buildings=(scene.mapShapes?.length||0)-roads-sites
 $('mapRoadView').hidden=!roads||!(buildings||scene.objects.length)
 if(!canvas.classList.contains('mapRoadView'))$('mapRoadView').textContent=scene.objects.length?'길만 선택':'건물 흐리게'
 $('parkShortcut').hidden=!scene.parkPlan&&!scene.terrain&&!scene.mapBounds
 $('mapFootnote').hidden=$('mapRoadView').hidden&&$('mapCredit').hidden&&$('mapCheckAssets').hidden&&$('parkShortcut').hidden&&$('mapStreetView').hidden
 $('mapTools').hidden=[...$('mapMenu').children].every(button=>button.hidden)
 if($('mapRoadView').hidden&&canvas.classList.contains('mapRoadView'))roadView(false)
 $('summary').textContent=scene.mapShapes?.length?'길 '+roads+'개 · 건물 '+buildings+'동'+(sites?' · 대지 '+sites+'개':'')+(scene.objects.length?' · 물체 '+scene.objects.length+'개':''):''
 syncHistoryButtons()
 if(refit)fit()
 mark()
 const usage=usedOnly?usedCodes():null
 const changedUsage=usage&&(usage.size!==lastUsage?.size||[...usage].some(code=>!lastUsage.has(code)))
 if(changedUsage||colorsChanged||lastView!==scene.view||lastSeed!==scene.seed||lastDrawings!==scene.drawings)palette(usage)
 else if(lastId!==prospectiveId()){
  lastId=prospectiveId()
  if(Ink.current(scene).mode==='original')for(const code of ['vehicle.car','people.walking','people.accompanied_child'])refreshTile(code)
 }
}
const paving='sidewalk.paving',ramp='curb.ramp',zebra='crossing.zebra'
const aliases={...Avenue.aliases,[paving]:'보도블럭 인도 보행로 보행길 포장 보도경계석 일반 직선 연석 보도 모서리 절단부',
 [ramp]:'턱 낮춤 경계석 경사턱 연석 낮춤 턱낮추기 낮은 직선 연석 전이 연석',
 [zebra]:'건널목 노면 표시 횡단 보도만','road.straight':'굽은 길 곡선 차도 곡선 도로 코너'}
const paletteOrder=[paving,'road.straight',zebra,ramp,R.crossing,R.junction,'building.commercial','building.villa','vehicle.bus','transit.bus_stop.shelter','landscape.tree','vehicle.taxi','people.walking','vehicle.car',...Avenue.codes,'transit.subway_entrance','landscape.tree_grate']
paletteOrder.push(...approved.keys())
for(const key of Object.keys(A.items))if(!paletteOrder.includes(key)&&key!==Avenue.support)paletteOrder.push(key)
const Shelves=window.AtlasShelves
Shelves.init($('categories'),showShelf)
let placed=null,takenBack=false,placedNode=null,prerequisite=null,nextAnchor,roadTurns=0,roadBrushMm,present
function showNext(anchor){
 if(anchor===nextAnchor)return
 nextAnchor=anchor
 const node=$('nextSteps')
 const block=anchor?.code==='road.straight'&&!anchor.map&&Paver.block(scene.objects,anchor)
 const walk=anchor?.code===paving&&!anchor.options.site,editingWalk=walk&&anchor.instanceId===selected
 const keys=editingWalk?['moreWalk','road']:
  anchor?Shelves.following(scene.objects,anchor,block,scene.mapShapes?.some(s=>s.kind==='road')):[]
 if(walk){
  // A stand-alone walk can be edited manually. Suggest a street first
  // until this particular strip has a raised edge facing a road.
  const layout=G.context(scene.objects)
  const raised=o=>layout.paving.get(o.instanceId)?.some(c=>c.baseZ<(o.options.walkHeightMm??150))
  if(raised(anchor)||Assembly.pavingGroup(scene.objects,anchor).some(raised))keys[editingWalk?1:0]='lower'
 }
 if(editingWalk){
  const building=linkedDriveway(anchor)
  if(building)keys[0]=building.options.passage==='cut'?'restoreWalk':'drive'
 }
 node.hidden=!keys.length
 node.innerHTML=keys.map(key=>{
  const [symbol,label]=Shelves.actions[key]
  return '<button type="button" data-next="'+key+'">'+icon(symbol)+label+'</button>'
 }).join('')
}
function startChoice(key){
 if(action)return
 if(key==='drive'||key==='restoreWalk'){
  const building=linkedDriveway(nextAnchor)
  if(building)toggleDriveway(building)
 }else if(key==='block'){
  const plan=Paver.block(scene.objects,nextAnchor)
  if(!plan)return
  setTool('pointer')
  change(()=>{
   appendPaving(plan.tiles,crypto.randomUUID())
   placed=plan.tiles[0]
  })
  tip('안쪽에 보도 '+plan.tiles.length+'칸을 한 묶음으로 깔았어요. 한 번에 실행 취소할 수 있어요.')
 }else{
  const [,,category,code]=Shelves.actions[key]
  showShelf(category)
  setTool('place',code)
  $('tiles').scrollTo(0,0)
 }
 canvas.focus({preventScroll:true})
}
function linkedDriveway(walk){
 const entries=G.context(scene.objects).entries
 if(!entries)return null
 return scene.objects.find(o=>{
  if(!Lots.vehicle(o.options))return false
  const link=entries.get(o.instanceId)
  return link?.roadId&&(link.id===walk.instanceId||link.rows?.some(row=>row.id===walk.instanceId))
 })
}
function toggleDriveway(building){
 const next=clone(building),cut=next.options.passage!=='cut'
 next.options.passage=cut?'cut':'over'
 if(cut){
  const link=Access.resolve(scene.objects.map(o=>o===building?next:o)).entries.get(next.instanceId)
  if(!link?.ramp?.through)return obstacle({message:link?.status||'보도와 차도를 먼저 연결하세요.'})
 }
 if(applyEdit(building,next)){
  inspect()
  tip(cut?'건물 입구 폭만큼 보도를 차도 높이로 낮췄어요.':'진입로에 보도를 다시 이었어요.')
 }
}
$('nextSteps').onclick=e=>{
 const key=e.target.closest('button')?.dataset.next
 if(key)startChoice(key)
}
function placementLabel(){
 const button=$('finishPick')
 button.textContent=placed?'완료':'취소'
 button.title=placed?'그만 놓고 선택으로 돌아가기':'놓지 않고 선택으로 돌아가기'
 if($('exitPick'))$('exitPick').textContent=button.textContent
}
$('communityFilter').hidden=!approved.size
function usedCodes(){
 const codes=new Set(scene.objects.map(item=>Avenue.placeCode(item.code)))
 for(const part of parts){
  if(part.shape?.walks)codes.add(paving)
  for(const c of part.shape?.crossings||[])codes.add(c.assembly?R.crossing:zebra)
  if(part.members)for(const code of part.members)codes.add(code)
  else codes.add(part.code)
 }
 return codes
}
let lastView,lastId,lastSeed,lastUsage,lastDrawings,shelf='all',collection='',detailShelf=null
// The word that the search field stands for, when it is not the one written there.
let meant=''
const searched=()=>meant||$('query').value
function palette(usage){
 lastDrawings=scene.drawings
 lastView=scene.view;lastId=prospectiveId();lastSeed=scene.seed
 let q=detailShelf?'':$('query').value.toLowerCase().trim()
 const type=$('motionFilter').value
 lastUsage=usedOnly?(usage instanceof Set?usage:usedCodes()):null
 const scores=new Map()
 const basic=shelf==='all'&&!q&&!collection&&!usedOnly&&!type
 const listed=detailShelf?detailShelf.codes:Object.keys(scene.drawings||{}).reverse().concat(libraryCodes(),paletteOrder)
 const matching=()=>detailShelf?listed:listed.filter(c=>{
  if(basic&&!Shelves.basic(c))return false
  if(!Shelves.available(c,q))return false
  const kind=drawingKind(c)
  if(!Shelves.matches(shelf,c,kind==='building'?'building':group(c))||lastUsage&&!lastUsage.has(c))return false
  if(collection&&group(c)!==collection&&!(collection==='drawing'&&group(c)==='library'))return false
  if(type&&P.kind(c)!==type)return false
  const rank=P.rank(c,q,name(c),[name(c),aliases[c],c,groups[group(c)],Lots.aliases(c),
   drawingLabel(c),kind==='building'?'내 건축물':kind==='space'?'내 공간 광장 정원':drawingLabel(c)?'내 도면':''])
  scores.set(c,rank)
  return rank>=0
 })
 let codes=matching()
 // Nothing by that word. Perhaps the keyboard was on the other language, or one letter is wrong.
 meant=''
 if(q&&!codes.length&&P.lot(q)<0&&!collection&&!usedOnly&&!type){
  const known=listed.filter(c=>Shelves.available(c,q))
  meant=P.meant(q,known.map(name),known.flatMap(c=>[aliases[c],Lots.aliases(c),A.items[c]?.aliases]))
  if(meant){q=meant;codes=matching()}
 }
 const priority=c=>q?scores.get(c):Shelves.order(shelf,c)
 if(!detailShelf)codes.sort((a,b)=>priority(a)-priority(b))
 Shelves.sync($('categories'),detailShelf?null:shelf)
 $('used').setAttribute('aria-pressed',String(usedOnly))
 $('mine').setAttribute('aria-pressed',String(collection==='drawing'))
 $('communityFilter').setAttribute('aria-pressed',String(collection==='community'))
 tileObserver?.disconnect()
 // Types of one family with a card of their own. A search shows every public
 // building that the word can mean.
 const showComplex=!detailShelf&&shelf==='building'&&!q&&!collection&&!usedOnly&&!type
 const variants=showComplex?Lots.cards:q&&codes.includes('building.public')?Lots.matches('building.public',q).slice(1):[]
 const cards=codes.map(code=>{
  const category=drawingLabel(code)
  const thumb=(approved.has(code)?'<small>공용</small>':category?'<small>'+category+'</small>':Shelves.isKit(code)&&shelf!=='kits'?'<small>세트</small>':'')+'<svg data-pending aria-hidden="true"></svg>'
  const label=esc(Lots.choice(code,q)?Lots.title(Lots.choice(code,q),q):name(code))
  const contents=P.components(code)
  const title=code===ramp?esc($('streetTools').dataset.rampHint):(contents?esc(contents)+' · ':'')+label+' 배치'+
   (library.has(code)?' · 이 기기에 저장해 둔 것 · 우클릭 또는 Delete로 삭제':'')
  const active=pick===code&&!draft.site&&!variants.includes(draft.buildingType)
  const attrs=code==='building.villa'?' id="build"':[paving,ramp,'road.straight'].includes(code)?' data-brush="'+code+'"':''
  return '<button type="button"'+attrs+' aria-pressed="'+active+'" class="tile '+(active?'active':'')+'" data-code="'+code+'" title="'+title+'">'+thumb+'<span>'+label+'</span>'+P.badge(code)+'</button>'
 })
 const siteRank=q?P.lot(q):0
 if(detailShelf?.mapped||!detailShelf&&['all','road','building'].includes(shelf)&&!collection&&!usedOnly&&!type&&siteRank>=0)
  cards.splice(q?siteRank&&codes.filter(c=>scores.get(c)<=siteRank).length:shelf==='building'?1:2,0,Shelves.siteCard(!!draft.site))
 for(const type of variants.toReversed()){
  const active=draft.buildingType===type,{code,shape}=Lots.types[type]
  cards.splice(type==='complex'?2:cards.findIndex(c=>c.includes('data-code="'+code+'"'))+1,0,'<button class="siteCard'+(active?' active':'')+'" data-variant="'+type+'" aria-pressed="'+active+'" title="'+shape+'">'+
   window.scenePreview(code,scene.view,0,Lots.preset(type,Lots.asked(type,q)))+'<span>'+Lots.title(type,q)+'</span></button>')
 }
 $('tiles').innerHTML=cards.join('')
 // The card that Enter takes, to be seen before it is pressed.
 if(q)$('tiles').firstElementChild?.classList.add('best')
 const filtered=!!(collection||type||usedOnly)
 window.AtlasInterface.results(cards.length,filtered,meant)
 if(!cards.length){
  $('emptyResults').querySelector('p').textContent=filtered?'현재 필터에 맞는 결과가 없어요.':'일치하는 그림이 없어요.'
  $('clearSearch').textContent=filtered&&q?'필터 풀고 다시 찾기':'검색 조건 지우기'
 }
 const tiles=$('tiles').querySelectorAll('.tile')
 for(const tile of tiles){
  if(tileObserver)tileObserver.observe(tile)
  else refreshTile(tile.dataset.code)
 }
}
const tileObserver=typeof IntersectionObserver==='undefined'?null:new IntersectionObserver(entries=>{
 for(const entry of entries){
  if(!entry.isIntersecting||!entry.target.isConnected)continue
  tileObserver.unobserve(entry.target)
  refreshTile(entry.target.dataset.code)
 }
},{root:$('tiles'),rootMargin:'180px'})
const ownCard=()=>draft.buildingType&&$('tiles').querySelector('[data-variant="'+draft.buildingType+'"]')
function refreshTile(code){
 const tile=$('tiles').querySelector('[data-code="'+code+'"] svg')
 if(!tile)return
 if(template(code)){
  const {box,html}=Bearing.isometric(()=>window.AtlasExtrude.draw(Drawing.visible(template(code)),scene.view))
  tile.setAttribute('viewBox',box.join(' '))
  tile.removeAttribute('data-pending')
  tile.innerHTML=html
  return
 }
 if(!drawing(code)&&!Object.hasOwn(A.items,code))return
 const type=Lots.choice(code,searched())
 const active=code===pick&&!draft.site&&!ownCard()
 const options=active?draft:type?Lots.preset(type,Lots.asked(type,searched())):drawing(code)?Drawing.sizes(drawing(code)):{}
 if(type)tile.parentNode.querySelector('span').textContent=Lots.title(options.buildingType||type,searched())
 tile.outerHTML=window.scenePreview(code,scene.view,active?turn:0,options)
}
function showTool(){
 $('startHere').hidden=!!scene.objects.length||!!scene.mapShapes?.length||!!scene.parkPlan||!!scene.terrain||tool!=='pointer'||saving.isExample
 canvas.dataset.tool=tool
 orbit.sync()
 for(const k of ['pointer','pan'])$(k).setAttribute('aria-pressed',String(tool===k&&!aim))
}
// The hand only changes how the drawing is looked at. The selection and its
// panel stay; a brush or a move in progress is put away.
function setLook(mode){
 if(pick||section){setTool(mode);return}
 stopAim()
 streetView.cancel()
 clearObstacle();peek.clear()
 tool=mode
 showTool()
 mark()
 tip(mode==='pan'?'화면을 끌어 이동하세요.':piece?Pieces.geometry(obj(),piece).hint:obj()?selectionHint(obj()):'')
 $('toolNotice').textContent=$('hint').textContent
}
// A crossing wants a street and a lowered kerb wants a raised walk first.
const needsHost=code=>code===R.crossing||Overpass.supports(code)?!scene.objects.some(o=>o.code==='road.straight')&&!scene.mapShapes?.some(s=>s.kind==='road'):
 code===ramp&&!scene.objects.some(o=>o.code===R.junction||o.code===paving&&!o.options.site&&(o.options.walkHeightMm??150)>0)
function setTool(mode,code=null,variant=null){
 streetView.cancel()
 mapTools.clear()
 const street=code==='road.straight'&&scene.mapShapes?.length>0
 if(dimmed&&!street||code&&canvas.classList.contains('mapRoadView')&&!street&&code!==paving&&code!==zebra&&code!==R.crossing)roadView(false)
 code=Avenue.placeCode(code)
 if(Shelves.automatic(code))return
 section=null;$('sectionTools').hidden=true
 if(detailShelf&&(!code||!detailShelf.codes.includes(code)))closeDetails()
 lastFacing=null;focusConflict=null
 stopAim()
 dropFill()
 hoverPoint=null
 $('inspector').classList.remove('onLeft')
 clearObstacle();peek.clear()
 const previous=pick
 // Picking the street brush again goes on with the width chosen last.
 if(previous==='road.straight')roadBrushMm=draft.roadWidthMm
 // A stroke that ends with its result selected puts its own brush down. Taking
 // that stroke back hands the brush back too.
 if(previous&&!code&&action?.step)action.step.brush={code:previous,options:draft,turn,present}
 piece=null;junctionRef=null
 tool=mode;pick=code;turn=0;selected=null;draft={}
 placed=null;takenBack=false
 roadTurns=0
 // Finishing after an undo selects what this brush laid, not an older walk.
 present=code===paving&&new Set(scene.objects.map(o=>o.instanceId))
 prerequisite=null
 placementLabel()
 if(code)saving.offer()
 pickHidden=true
 $('pickTools').hidden=!code||!pickHidden
 if(code===paving){
  if(variant!=='site'&&scene.mapShapes?.length)pavePerimeter=true
  if(variant==='site')draft.site=true
  draft.walkHeightMm=groundHeight
 }
 const type=variant==='site'?null:variant||Lots.choice(code,searched())
 if(type)draft=Lots.preset(type,Lots.asked(type,searched()))
 if(drawing(code))draft=AtlasFacility.placement(drawing(code))
 // The rule for sidewalks asks for a crossing at least 4 m wide.
 if(code===zebra)draft={widthMm:4200}
 if(code==='road.straight'&&roadBrushMm&&scene.objects.length)draft.roadWidthMm=roadBrushMm
 if(code===R.crossing||code===R.junction)draft={widthMm:4200,signals:true}
 // The widest corner that leaves room for the arrows on the arms. Older scenes keep theirs.
 if(code===R.junction)draft.cornerRadiusMm=4000
 if(Overpass.supports(code))draft={widthMm:3000,lift:true}
 if(Ring.supports(code))draft={ring:'auto'}
 if(needsHost(code))prerequisite={code,options:draft}
 $('snapGuide').replaceChildren()
 if(previous)refreshTile(previous)
 if(type||drawing(code)){refreshTile(code);makeRoom(draft)}
 // Step back far enough to see the whole of a landmark before it is placed.
 if(A.items[code]?.layout||landmark(code)){
  const [widthMm,depthMm,heightMm]=A.items[code].design.dimensions
  makeRoom({widthMm,depthMm,heightMm})
 }
 if(Streams.supports(code))makeRoom(Sizes.of(code,draft))
 if(Sets.is(code)){
  const span=Sets.loose(code)?42000:2*Sets.shape({code,options:Ring.supports(code)?Ring.sample(draft):draft}).end
  makeRoom({widthMm:span,depthMm:span})
 }
 showTool()
 $('inspector').hidden=true;$('paint').setAttribute('aria-pressed','false');$('ghost').replaceChildren()
 mark()
 const own=ownCard()
 for(const b of $('tiles').children){
  const active=draft.site?b.dataset.brush==='site':own?
   b.dataset.variant===draft.buildingType:!!pick&&b.dataset.code===pick
  b.classList.toggle('active',active)
  b.setAttribute('aria-pressed',String(active))
 }
 tip(mode==='place'?name(code)+' · 놓을 곳을 누르세요.':'')
 if(code===paving&&previous!==paving)refreshTile(paving)
 if(code===paving)tip(draft.site?siteTip:pavingTip())
 canvas.classList.toggle('drawingStreet',street)
 if(street){
  if(!canvas.classList.contains('mapRoadView')&&!$('mapRoadView').hidden){roadView(true);dimmed=true}
  tip(mapRoadHint())
 }else if(code==='road.straight')tip(roadTip())
 if(code===ramp)tip(curbHint)
 if(snap&&!type&&Front.supports({code,options:draft}))tip('가까운 차도나 보도에 방향을 맞춰요. '+turnKey()+' 누르면 90° 돌아가요.')
 if(snap&&code?.startsWith('vehicle.')&&Front.supports({code,options:draft}))tip('차도에 놓으면 진행 방향에 맞춰요. '+turnKey()+' 누르면 90° 돌아가요.')
 if(code===zebra)tip('차도에 맞춰 줄무늬를 놓아요. 길 방향으로 끌면 횡단 폭이 늘어나요.')
 if(type)tip(type==='complex'?'끌어서 단지 크기를 정하세요. 동과 정문, 산책로, 녹지가 함께 생겨요.':'누르면 한 채가 놓이고, 맞은편 모서리까지 끌면 그 크기로 지어요.')
 if(code&&compactTools()){
  if(code!=='road.straight'&&code!==paving&&code!==ramp&&!type)tip('놓을 곳을 누르세요. 다 놓았으면 완료를 누르세요.')
 }
 if(code===R.junction)tip('횡단 방식과 턱낮춤을 고른 뒤 놓으세요. 나중에 모퉁이 하나만 바꿀 수도 있어요.')
 if(Modules.supports(code))tip(Modules.label(code)+' · '+Modules.guide(code))
 if(code===Avenue.young)tip('나무와 목재 지주 4개, 보호판이 함께 놓여요.')
 if(Avenue.accessory(code))tip(treeHint)
 if(P.components(code))tip('여러 물체를 한 번에 놓아요. 선택한 뒤 ‘세트 풀기’를 누르면 하나씩 옮길 수 있어요.')
 if(Mount.label(code))tip(Mount.instruction(code))
 if(code===R.crossing)tip(prerequisite?needsRoad:crossingHint)
 if(Overpass.supports(code))tip(Overpass.hint(scene.objects,scene.mapShapes))
 if(Streams.supports(code))tip(scene.terrain||scene.mapShapes?.length?Streams.hint:'하천 · '+Streams.guide)
 if(scene.mapShapes?.length&&draft.site)tip(AtlasMapSites.hint)
 if(scene.mapShapes?.length&&code===R.crossing)tip('지도 차도를 누르세요. 교차로에서는 가까운 진입부에 맞춰요.')
 if(snap&&scene.mapShapes?.length&&!draft.site){
  if(code===zebra)tip('지도 차도를 누르면 길 방향과 폭에 맞춰 놓아요.')
 }
 // The junctions and islands of the catalogue are square. They neither turn
 // with a map street nor join one.
 if(/^road\.(intersection|curve|alley|island)|^crossing\.refuge/.test(code||'')&&scene.mapShapes?.some(s=>s.kind==='road'))
  tip(Ring.supports(code)?Ring.mapHint:code.startsWith('road.intersection')?'지도에서는 ‘차도’를 길에 이어 그리면 교차로가 저절로 생겨요.':'가로세로 방향으로만 놓여요. 기울어진 지도 길에는 맞지 않아요.')
 if(code)inspect()
 $('toolNotice').textContent=$('hint').textContent
}
window.pickAsset=code=>{if(typeof code==='string'&&(Object.hasOwn(A.items,code)||Object.hasOwn(scene.drawings||{},code)))setTool('place',code)}
// Drawing templates and elevation grids are replaced on edit. Share them
// across snapshots, retaining mutable scene data as compact JSON.
function snapshot(current=scene){
 const {drawings,terrain,...data}=current
 return {drawings,terrain,json:JSON.stringify(data)}
}
function unpack({drawings,terrain,json}){
 const current=JSON.parse(json)
 if(drawings)current.drawings=drawings
 if(terrain)current.terrain=terrain
 return current
}
// Consecutive arrow-key moves of the same selection form one undo step.
let nudgeBurst=null,nudging=false
function remember(before,compare=true){
 // A tile of a mountain that lies under a street or a stream altogether is gone.
 const buried=scene.objects.filter(o=>Hills.supports(o)&&!Hills.left(o,scene.objects).length)
 if(buried.length)scene.objects=scene.objects.filter(o=>!buried.includes(o))
 if(!nudging)nudgeBurst=null
 if(!turning)parked=null
 if(compare&&before.drawings===scene.drawings&&before.terrain===scene.terrain&&before.json===snapshot().json)return
 if(pick&&action){
  before.placed=placed
  placed=action.last||scene.objects.at(-1)
  placementLabel()
 }
 history.push(before)
 if(action)action.step=before
 outdate()
 window.AtlasDiagnostics?.edit()
 if(compare&&!before.replaced)saving.changed()
}
// The sentence is about the last thing that was done. A step that says nothing
// itself takes away what an older one had said.
function outdate(){
 const last=told
 queueMicrotask(()=>{
  if(told!==last||pick||action||aim||section)return
  tip(piece?Pieces.geometry(obj(),piece).hint:obj()?selectionHint(obj()):mapTools.selected()?mapTools.hint():'')
 })
}
function checkpoint(previous){
 // The paint panel checkpoints once before the first live change. Pointer
 // gestures supply the original scene only after the edit is complete.
 remember(snapshot(previous),!!previous)
}
function syncHistoryButtons(){
 $('undo').disabled=!history.canUndo()&&!aim
 $('redo').disabled=!history.canRedo()||!!aim
}
function change(fn,refit=false){
 const before=snapshot()
 fn();remember(before);render(refit)
}
function restore(undo){
 // Undo a pending gesture before stepping back through committed work.
 if(undo&&(dropFill()||cancelPending()))return
 if(!(undo?history.canUndo():history.canRedo())||action||aim)return
 // The next press on that spot places again, it does not open a host.
 lastTap=null
 nudgeBurst=null;parked=null
 const latest=snapshot(),previous=history.step(undo,latest)
 latest.placed=placed
 // The tool in hand and the selection outlast the step. Only another file
 // starts afresh, and a brush needs the drawing it places.
 if(previous.replaced||drawing(pick)&&!previous.drawings?.[pick])setTool('pointer')
 else if(section){
  const id=section.road.instanceId
  setTool('pointer');selected=id
 }
 clearObstacle();Align.clear();$('ghost').replaceChildren();$('snapGuide').replaceChildren()
 const shape=mapTools.selected()?.assetId
 if(previous.grid){latest.grid=gridSettings();applyGrid(previous.grid)}
 // Camera position belongs to the workspace, except when replacing a whole file.
 const view=scene.view,pitch=scene.pitchDeg
 if(previous.replaced){
  roadView(false)
  latest.replaced=true
  latest.work=saving.switchTo(previous.work)
  latest.light=environment.recall(previous.light)
  latest.streetFrame=streetView.switchTo(previous.streetFrame)
 }
 scene=unpack(previous)
 window.AtlasDiagnostics?.edit()
 if(!previous.replaced){
  followLooks(latest.drawings,scene.drawings)
  scene.view=view
  if(pitch==null)delete scene.pitchDeg
  else scene.pitchDeg=pitch
  saving.changed()
 }
 const item=obj()
 if(!item)selected=piece=junctionRef=null
 // A landing belongs to its crossing only as long as a raised walk is there.
 if(item?.code===R.crossing)piece=null
 if(!junctionRef?.ids.every(id=>obj(id)))junctionRef=null
 if(shape)mapTools.follow(shape)
 if(detailShelf?.id&&!obj(detailShelf.id))closeDetails()
 const map=mapTools.selected(),{brush}=previous
 if(undo&&brush&&!pick&&!item){
  const {code,options}=brush
  setTool('place',code,drawing(code)?null:options.site?'site':options.buildingType)
  draft=options;turn=brush.turn;present=brush.present
  refreshTile(code)
 }
 if(pick){
  takenBack=undo
  placed=scene.mapShapes?.length?previous.placed:scene.objects.findLast(o=>o.code===pick&&!!o.options.site===!!draft.site&&!(present&&present.has(o.instanceId)))
  prerequisite=needsHost(pick)?{code:pick,options:draft}:null
  placementLabel()
  tip((undo?'실행 취소':'다시 실행')+' · '+(draft.site?'대지':name(pick))+' 배치를 계속할 수 있어요.')
 }else tip(item?selectionHint(item):map?mapTools.hint():'')
 render(!!previous.replaced)
 if($('paint').getAttribute('aria-pressed')==='true')styles()
 else if(pick||item||map)inspect()
 else $('inspector').hidden=true
}
function freshId(){
 do {counter++}while(obj('i-'+counter))
 return 'i-'+counter
}
// What stopped a press stays up until the next one. Moving on with a tool in the
// hand only replaces it after there was time to read it.
let hovering=false,heldUntil=0,heldAt=null,handAt=null
// With something in the hand it is about the spot that was pressed. Once the hand has
// left that one, what counts is the place where it is now.
const elsewhere=()=>(pick||aim)&&heldAt&&handAt&&Math.hypot(handAt.x-heldAt.x,handAt.y-heldAt.y)>24
const reading=()=>hovering&&performance.now()<heldUntil&&!elsewhere()
const holdObstacle=()=>{if(!$('obstacle').hidden){heldUntil=performance.now()+5000;heldAt=handAt?.drawing&&!handAt.touch?handAt:null}}
function clearObstacle(){
 // As soon as the thing in the hand is green the old reason would only confuse.
 if(reading()&&!$('ghost').querySelector('.verdict'))return
 heldUntil=0
 window.AtlasDiagnostics?.block(null)
 if($('obstacle').hidden)return
 $('obstacle').hidden=true
 $('blockedEdge').replaceChildren()
}
for(const type of ['pointerdown','pointermove'])document.addEventListener(type,e=>{
 handAt={x:e.clientX,y:e.clientY,touch:e.pointerType==='touch',drawing:canvas.contains(e.target)}
 if(type==='pointerdown'&&heldUntil)clearObstacle()
},true)
// The reason stands in red at the foot of the drawing for a moment. The red line
// round the thing in the hand stays, so the same words need not.
let fading=0
function sayWhy(message){
 const node=$('obstacle'),again=node.hidden||node.textContent!==message
 node.hidden=false
 if(node.textContent!==message)node.textContent=message
 if(!again&&hovering)return
 node.classList.remove('spent')
 clearTimeout(fading)
 fading=setTimeout(()=>node.classList.add('spent'),5000)
}
function obstacle(issue){
 $('ghost').classList.toggle('blocked',!!issue)
 if(!issue){clearObstacle();return false}
 if(reading())return true
 heldUntil=0
 // Keep the diagnostic vocabulary separate from messages containing
 // imported object names, IDs and other project-specific details.
 window.AtlasDiagnostics?.block(issue.existing?'existing':
  issue.crossing?'crossing':
  issue.message==='이미 낮춘 구간이에요.'?'lowered':
  issue.message==='같은 턱을 따라 끌어 주세요.'?'different-curb':
  pick===ramp||obj()?.code===ramp?'curb':
  pick&&Mount.label(pick)?'mount':issue.blockerId||issue.outline?'overlap':'placement')
 sayWhy(issue.message)
 const blocker=issue.blockerId&&obj(issue.blockerId)
 $('blockedEdge').innerHTML=issue.outline?issue.outline.map(ringOutline).join(''):!blocker||blocker.code===R.junction?'':takesOver(blocker.code)?setOutline(blocker,true):
  blocker.code==='road.straight'&&!blocker.options.mapAngleDeg?streetFrame(blocker,true):footprint(blocker,true)
 // A button or a key has no release that would keep it.
 if(!hovering&&!action)holdObstacle()
 return true
}
// A house or a street of the map that is in the way.
function ringOutline(ring){
 return '<polygon points="'+trail(ring.map(([x,y])=>[x,y,0])).map(p=>project(p,scene.view).join(',')).join(' ')+
  '" stroke="#e03238" fill="#e03238" fill-opacity=".14" stroke-width="'+2/scale+'" stroke-dasharray="'+6/scale+' '+3/scale+'"/>'
}
function footprint(item,invalid=false){
 const z=item.position[2]
 const color=invalid?'#e03238':'#097569'
 const corners=trail(Rules.footprint(item).map(([x,y])=>[x,y,z])).map(p=>project(p,scene.view))
 let arrow=''
 if(item.options.buildingType){
  const d=Access.front(item.options)
  const at=y=>project(Access.world(item,0,y,z),scene.view)
  const [x,y]=at(d),[u,v]=at(d+100)
  const angle=Math.atan2(v-y,u-x)*180/Math.PI
  arrow='<g data-front="'+Bearing.angle(item)+'" transform="translate('+x+' '+y+') rotate('+angle+') scale('+1/scale+')"><path d="M-8 -3H3V-7L13 0 3 7V3H-8Z" stroke="white" stroke-width="1.5" fill="'+color+'"/></g>'
 }
 return '<polygon points="'+corners.map(c=>c.join(',')).join(' ')+'" stroke="'+color+'" fill="'+color+'" fill-opacity=".14" stroke-width="'+2/scale+'" stroke-dasharray="'+6/scale+' '+3/scale+'"/>'+arrow
}
function makeRoom(o){
 const width=(o.widthMm+o.depthMm+(o.frontDepthMm||0))*.8661
 const space=canvas.clientWidth-(!pickHidden&&canvas.clientWidth>650?290:40)
 const height=(o.depthMm+o.widthMm+(o.frontDepthMm||0))*.65+(o.heightMm||0)
 const ratio=Math.min(1,space/(width*scale*1.15),Math.max(70,canvas.clientHeight-180)/(height*scale))
 if(ratio<1){
  const target=scale*ratio
  if(target<base*.3)base=target/.3
  zoom(ratio)
 }
}
function revealBuilding(id){
 const p=parts.find(part=>part.owner===id)
 if(p&&(p.options.buildingType||drawing(p.code)||landmark(p.code)))reveal(p.box,!propertiesHidden&&canvas.clientWidth>600?270:20)
}
function reveal([x,y,w,h],beside=20){
 const right=canvas.clientWidth-beside,bottom=canvas.clientHeight-75
 const next=Math.min(scale,(right-20)/w,Math.max(75,bottom-85)/h)
 if(next<scale){
  scale=next
  if(scale<base*.3)base=scale/.3
 }
 offset[0]=clamp(offset[0],20-x*scale,right-(x+w)*scale)
 offset[1]=clamp(offset[1],85-y*scale,bottom-(y+h)*scale)
 setTransform();mark()
}
// What else has changed. The cells of one sidewalk are one thing, and so are the
// pieces of one street. A slab that only joins a sidewalk has not changed.
function besides({changes,named},item){
 const own=new Set(Assembly.pavingGroup(scene.objects,item).concat(piecesOf(item)).map(o=>o.instanceId)).add(item.instanceId)
 return changes.filter(o=>!own.has(o.instanceId)&&!named?.has(o.instanceId))
}
function applyEdit(before,after,plan=planEdit(scene.objects,before,after),said=''){
 if(obstacle(plan.message?plan:null))return false
 change(()=>applyPlan(plan))
 const others=besides(plan,after)
 if(plan.cleared?.length)tip(setDone(after.code,plan))
 else if(plan.slid?.length)tip([said,slidDone(plan,others).trim()].filter(Boolean).join(' '))
 else if(others.length||said)tip([said,others.length?'이어진 '+takenPlace(others)+'도 함께 맞췄어요. 실행 취소 한 번으로 돌아가요.':''].filter(Boolean).join(' '))
 if(!turning&&(after.options.buildingType||drawing(after.code)||landmark(after.code)))revealBuilding(after.instanceId)
 return true
}
// Another size cuts the streets again or lets them grow back.
function reshapeRing(change){
 const item=obj(),ends=G.context(scene.objects).mouths.get(item.instanceId),next=Ring.reshape(item,change,ends)
 if(!next.message&&samePose(item,next))return
 const plan=next.message?next:planEdit(scene.objects,item,next)
 wall=null
 if(applyEdit(item,next,plan))tip(ends?.some(e=>e.street&&e.half*2>Ring.sizes[next.options.ring].streets[1])?
  '이 크기에는 차도가 넓어요. 더 큰 크기를 고르면 잘 맞아요.':setDone(item.code,plan,'회전교차로를 바꿨어요. 실행 취소로 되돌릴 수 있어요.'))
 inspect()
}
// The cars that would stand on bare ground without these pieces of street.
const lostWith=line=>line.flatMap(o=>Rules.lostTraffic(scene.objects.filter(q=>q===o||!line.includes(q)),o))
function remove(id){
 if(!obj(id))return
 const old=obj(id)
 let count=scene.objects.length
 const removed=old.options.pavingGroup?Assembly.pavingGroup(scene.objects,old):piecesOf(old)
 // The street that a junction set had parted runs through again.
 const joined=Sets.is(old.code)&&Sets.lift(scene.objects,old,freshId)
 const traffic=isStreet(old)?lostWith(removed):Rules.lostTraffic(joined?joined.objects:scene.objects,old)
 const ids=new Set(removed.map(o=>o.instanceId))
 for(const item of traffic)ids.add(item.instanceId)
 // Whoever sat on a bench that goes gets up and stays.
 const seated=scene.objects.filter(o=>Mount.seated(o)&&ids.has(Mount.rootId(o.options.mount.id)))
 change(()=>{
  if(seated.length)scene.objects=scene.objects.map(o=>seated.includes(o)?Mount.rise(o):o)
  const previous=scene.objects
  scene.objects=(joined?joined.objects:previous).filter(x=>!ids.has(x.instanceId))
  if(joined){
   Inter.rebind(previous,scene.objects,joined.removed)
   Mount.rebindRoads(scene.objects,joined.removed.filter(o=>o.code==='road.straight'),joined.streets)
   for(const o of joined.removed)if(o.code===paving)Mount.splitSupport(scene.objects,o,joined.added)
  }
  // What is left of a bridge ends at the bank.
  const dry=Streams.retreat(previous,scene.objects,spare(scene.objects)),left=new Set(dry.map(o=>o.instanceId))
  const crossings=scene.objects.filter(o=>!left.has(o.instanceId))
  count+=dry.length+crossings.length-scene.objects.length
  scene.objects=dry
  if(old.code==='road.straight')crossings.push(...Snap.lostCrossings(previous,scene.objects))
  if(crossings.length){
   const lost=new Set(crossings)
   scene.objects=scene.objects.filter(o=>!lost.has(o))
  }
  G.settleMany(scene.objects,removed.concat(crossings,traffic,joined?joined.removed.concat(joined.added):[]),scene.mapShapes)
  if(old.code==='road.straight')Inter.rebind(previous,scene.objects,removed)
 })
 const fittings=count-scene.objects.length-removed.length-(joined?joined.removed.length-joined.added.length:0)
 setTool('pointer')
 if(joined){
  tip(Rules.josa(name(old.code),'를','을')+' 지우고 '+(joined.roads?joined.slabs?'차도와 보도를':'차도를':'보도를')+' 다시 이었어요.'+(fittings?' 위에 있던 '+fittings+'개도 지웠어요.':'')+' 실행 취소로 되돌릴 수 있어요.')
  return
 }
 if(seated.length){tip(Rules.josa(name(old.code),'를','을')+' 삭제했어요. '+(seated.every(o=>o.code===wheels)?'옆에 있던 사람은 그 자리에 남았어요.':'앉은 사람은 일어났어요.')+UNDO);return}
 // A lot is one piece, however many strips it is stored in.
 const group=old.options.site?'대지를 ':removed.length>1&&!isStreet(old)?'보도 '+removed.length+'칸을 ':''
 tip((fittings?'연결된 부품 '+fittings+'개와 함께 ':'')+group+'삭제했어요. 실행 취소로 되돌릴 수 있어요.')
}
// The fence of a building site stands beside the way of its entrance, not in it.
const floorsOf=item=>item.code===Mount.siteFence?scene.mapShapes:undefined
function surfaceAt(native,point,shapes=Access.openMap(scene.mapShapes,scene.objects)){
  return native.priority===0&&AtlasMapOrient.surface(shapes,point)||native
}
function facing(item,targets,options){
 return Front.orient(item,targets,options)||AtlasMapOrient.orient(item,scene.mapShapes,options)
}
function canTurnFreely(item){
 return !!(scene.mapShapes?.length||item.options.mapAngleDeg)&&!Mount.label(item.code)&&AtlasMapOrient.supports(item)
}
function applyFacing(item,face){
 const options=item.options
 if(face)item.rotation=face.rotation
 if(face?.mapAngleDeg)options.mapAngleDeg=face.mapAngleDeg
 else delete options.mapAngleDeg
 if(face?.roadId)options.mapRoadId=face.roadId
 else delete options.mapRoadId
}
function fixDirection(options){
 options.directionLocked=true
 delete options.mapRoadId
}
// The street, sidewalk or lot that a surface belongs to, with all of its slabs.
function carrying(surface){
 const host=surface?.id&&obj(surface.id)
 if(!host)return []
 const slabs=Assembly.pavingGroup(scene.objects,host)
 return slabs.length?slabs:[host]
}
// Things that belong together have one purple line round all of them: a bench and
// whoever sits there, a post and its lamps. It is followed once and then moved along.
const contours=new Map()
let bondDrawn=''
function contour(group){
 const [{x,y}]=group,near=n=>Math.round(n*10)/10
 const key=JSON.stringify([group.map(p=>[p.html||p.key,near(p.x-x),near(p.y-y)]),Math.round(scale*1e4)])
 let d=contours.get(key)
 if(d===undefined){
  const node=$('bond')
  node.innerHTML='<g><g transform="translate('+-x+' '+-y+')">'+group.map(p=>'<g transform="'+p.trans+'">'+(p.html||'<use href="#'+p.key+'"/>')+'</g>').join('')+'</g></g>'
  d=AtlasSilhouette.trace(node.firstChild,1440)||''
  node.innerHTML=bondDrawn
  if(contours.size>60)contours.clear()
  contours.set(key,d)
 }
 return d&&'<g transform="translate('+x+' '+y+')"><path d="'+d+'"/></g>'
}
const hostsOf=item=>Mount.bonded(item)?parts.filter(p=>p.instanceId===item.options.mount.id||p.instanceId===item.options.mount.end):[]
const guestsOf=item=>item?parts.filter(p=>Mount.bonded(p)&&Mount.rootId(p.options.mount.id)===item.instanceId):[]
const withGuests=host=>[host,...parts.filter(p=>Mount.bonded(p)&&p.options.mount.id===host.instanceId)]
// What is selected and what belongs to it, or what it belongs to.
function showBond(){
 const item=pick||aim||piece||section?null:obj()
 const hosts=!item?[]:item.options.mount?hostsOf(item):parts.filter(p=>guestsOf(item).some(q=>q.options.mount.id===p.instanceId))
 const html=hosts.map(host=>contour(withGuests(host))).join('')
 if(bondDrawn!==html)$('bond').innerHTML=bondDrawn=html
}
// One green line round the whole ground that will carry the thing in the hand, or
// a purple one round the post, the wall or the bench that it will belong to.
function showCarrier(item){
 const hosts=hostsOf(item),bonded=!!hosts.length
 $('ghost').classList.toggle('bonded',bonded)
 $('carrier').classList.toggle('bonded',bonded)
 if(bonded){
  const html=hosts.map(host=>contour(withGuests(host))).join('')
  if($('carrier').dataset.key!==html){
   $('carrier').innerHTML=html
   $('carrier').dataset.key=html
  }
  return
 }
 const node=$('carrier'),on=item&&G.mounted(item.code)&&!item.options.mount
 const surface=on&&surfaceAt(G.foundation(scene.objects,item,item.options.buildingType&&Access.contact(item,scene.objects)),item.position)
 const slabs=carrying(surface),key=slabs.length?JSON.stringify([slabs,surface.z,scene.view,scene.pitchDeg,Math.round(scale*1e4)]):''
 if((node.dataset.key||'')===key)return
 node.dataset.key=key
 node.innerHTML=key&&'<g>'+slabs.map(o=>'<polygon points="'+Rules.footprint(o).map(([x,y])=>project([x,y,surface.z],scene.view).join(',')).join(' ')+'"/>').join('')+'</g>'
 const d=key&&AtlasSilhouette.trace(node.firstChild,1440)
 node.innerHTML=d?'<path d="'+d+'"/>':''
}
function updateHeight(item){
 if(!G.mounted(item.code))G.putOn(scene.objects,item)
 if(item.options.mount||!G.mounted(item.code))return
 const bank=item.options.buildingType&&Access.contact(item,scene.objects)
 const s=surfaceAt(G.foundation(scene.objects,item,bank),item.position,floorsOf(item))
 item.position[2]=s.z+(item.options.liftMm||0)
 return s
}
const controls={
 roadWidthMm:['roadWidth','차도 폭'],walkHeightMm:['walkHeight','턱 높이'],cornerRadiusMm:['cornerRadius','모퉁이 반경'],
 cornerStyle:['cornerStyle','모퉁이 모양'],crossingMode:['crossingMode','횡단 방식'],widthMm:['rampWidth','낮춤 폭'],lowering:['lowering','횡단보도 턱낮춤'],edgeLines:['edgeLines','가장자리 흰선'],
 zebraColor:['zebraColor','횡단보도 색'],paver:['paver','보도블록']
}
const optionLabel={0:'없음',auto:'턱이 있을 때',off:'낮추지 않음',both:'양쪽',left:'왼쪽만',right:'오른쪽만',none:'없음',round:'둥글게',bevel:'비스듬히',square:'직각',standard:'일반 횡단',diagonal:'대각선만',scramble:'스크램블 · 전체',white:'흰색',yellow:'노란색 · 어린이 보호구역',
 mixed:'회색 섞어 깔기',brick:'붉은 벽돌',slab:'큰 판석',grass:'잔디 블록'}
const metres=mm=>Math.round(mm/100)/10
const streetLength=o=>o.options.lengthMm??7200*(o.options.repeat||1)
// A typed length moves one end. An end that meets a street or another piece of
// its kind stays, otherwise the one further left on the screen.
function lengthEnds(item,length,pace=''){
 const z=item.position[2],half=length/2,group=item.options.pavingGroup
 const at=(side,mm=0)=>Access.world(item,side*(half+mm),0,z)
 const own=new Set(piecesOf(item).map(o=>o.instanceId)).add(item.instanceId)
 const joined=side=>scene.objects.some(o=>{
  if(own.has(o.instanceId)||group&&o.options.pavingGroup===group||o.options.site||
   ![item.code,'road.straight',R.junction].includes(o.code)||o.position[2]!==z)return false
  const [a,b,c,d]=Rules.bounds(o)
  return [-50,50].some(mm=>{
   const [x,y]=at(side,mm)
   return x>=a&&x<=c&&y>=b&&y<=d
  })
 })
 const [[ax,ay],[bx,by]]=[-1,1].map(side=>project(at(side),scene.view))
 const level=Math.abs(bx-ax)>1
 const sides=(level?ax<bx:ay<by)?[-1,1]:[1,-1]
 const names=level?['왼쪽 끝','오른쪽 끝']:['위쪽 끝','아래쪽 끝']
 const links=sides.map(joined),keep=links[1]&&!links[0]?1:0
 return {side:sides[keep],stays:names[keep],
  title:(links[0]===links[1]?names[keep]+'은 그대로 있고 '+names[1-keep]:(item.code==='road.straight'?'다른 길과 ':'')+'이어진 끝은 그대로 있고 반대쪽 끝')+'이 '+pace+'움직여요.'}
}
// Go as far towards a typed size as there is room, step by step. Say where it
// ended and what else had to move.
function resizeTo(object,{label,mm:from,range:{min,max,step},set,done,over='',apply=applyPlan,
 plan:planFor=mm=>{const next=clone(object);set(next,mm);updateHeight(next);return planEdit(scene.objects,object,next)}},typed){
 const wanted=clamp(Math.round(typed/step)*step,min,max),bigger=wanted>from
 let plan=planFor(wanted),good=wanted/step,issue
 if(plan.message){
  let bad=good
  issue=plan
  good=(bigger?Math.floor:Math.ceil)(from/step)
  while(Math.abs(bad-good)>1){
   const mid=Math.trunc((good+bad)/2),next=planFor(mid*step)
   if(next.message){bad=mid;issue=next}else{good=mid;plan=next}
  }
 }
 // Getting smaller never fails for want of room. Then the reason speaks for itself.
 const blocker=issue?.blockerId&&obj(issue.blockerId),reason=blocker?subjectOf(kindName(blocker))+' 있어 ':bigger&&set?'자리가 모자라 ':''
 const size=metres(good*step)+' m',limit=typed>max+50?topicOf(label)+' '+metres(max)+' m까지예요.'+over:typed<min-50?topicOf(label)+' '+metres(min)+' m부터예요.':
  step>100&&wanted===from&&Math.abs(typed-from)>50?topicOf(label)+' '+metres(step)+' m씩 바뀌어요.':''
 if(wanted===from||plan.message){
  inspect()
  if(!obstacle(issue&&{...issue,message:reason?reason+(bigger?'더 늘릴 수 없어요.':'더 줄일 수 없어요.'):issue.message})&&limit)tip(limit)
  return
 }
 const moved=besides(plan,object)
 clearObstacle()
 change(()=>apply(plan))
 inspect()
 tip(issue?reason+size+'까지만 '+(bigger?'늘렸어요.':'줄였어요.')+slidDone(plan):
  (limit||done(size))+slidDone(plan,moved)+(!plan.slid?.length&&moved.length?' 옆의 '+takenPlace(moved)+'도 함께 맞췄어요.':''))
}
// The tool in the hand, in words.
function inHand(code,options){
 const what=options.site?'대지':Lots.types[options.buildingType]?.name||name(code)
 return code==='road.straight'?'차도 그리는 중 · '+Words.size(options.roadWidthMm??(mapStreets()?mapRoadWidth():7200)):
  Streams.supports(code)?'하천 그리는 중 · '+Words.size(Sizes.of(code,options).depthMm):
  code===ramp?'턱 낮추는 중':what+(code===paving?' 까는 중':' 놓는 중')
}
const hasAutoDirection=item=>item.code==='road.straight'||Rows.supports(item.code)||Front.supports(item)||!!scene.mapShapes?.length&&AtlasMapOrient.supports(item)
function inspect(){
 if(mapTools.selected()){mapTools.inspect();return}
 const object=obj(),code=object?.code||pick,node=$('inspector')
 if(!code||piece){node.hidden=true;return}
 node.dataset.code=code
 // A sidewalk drawn in one go is as long as its cells together, whichever is selected.
 const cells=code===paving&&object&&!object.options.site?Assembly.pavingGroup(scene.objects,object):[],strip=Paver.grid(cells)
 const panelKey=cells.length>1?object.options.pavingGroup:object?.instanceId||code
 // The paint and the map panel write to the same node.
 const samePanel=node.querySelector('.panelHead')?.dataset.panel===panelKey
 node.classList.remove('inkPanel')
 $('paint').setAttribute('aria-pressed','false')
 const model=drawing(code),m=model||A.items[code],isCrossing=!!m.widthChoicesMm?.length||code===zebra
 const options=object?.options||draft,count=options.repeat||1,w=options.widthMm||3000,street=!object&&mapStreets()
 const lot=isPlot(object)?plotOf(object):null
 const repeatable=m.stretchPolicy?.mode==='tile'&&code!=='road.straight'&&!options.lengthMm&&!Paths.supports(code)&&(!options.site||!!object&&!lot)&&cells.length<2
 const widths=R.widthsFor(code)
 const onRoad=code===R.crossing&&(!object||Snap.hasRoad(scene.objects))
 const fields=G.fields(code).filter(key=>key!=='roadWidthMm'||!onRoad&&(code!==zebra||object&&!options.mount))
 if(options.site&&fields.includes('paver'))fields.splice(fields.indexOf('paver'),1)
 if(lot?.seen.length)fields.splice(fields.indexOf('walkHeightMm'),1)
 const attachedRamp=object&&code===ramp?G.context(scene.objects).ramps.get(object.instanceId):null
 if(attachedRamp||code===ramp&&!object)fields.splice(fields.indexOf('walkHeightMm'),1)
 if(code==='curb.ramp')fields.push('widthMm')
 // The width of a street stands in the field above. Do not repeat it.
 const laneText=(n,value)=>AtlasStriping.roadType(n)+(code==='road.straight'&&n===value?'':' · '+metres(n)+' m')
 const fieldRow=k=>{
  const [id,label]=controls[k],value=options[k]??(k==='edgeLines'&&options.roadWidthMm<6000?'none':street&&k==='roadWidthMm'?mapRoadWidth():G.defaults[k]??1800)
  const name=k==='cornerRadiusMm'&&options.cornerStyle==='bevel'?'잘린 길이':
   code===ramp&&k==='walkHeightMm'?'경사로 높이':options.site&&k==='walkHeightMm'?'대지 높이':k==='roadWidthMm'&&code==='road.straight'?'차로':label
  const disabled=k==='cornerRadiusMm'&&options.cornerStyle==='square'
  const {min,step}=G.rampWidth
  const max=(k==='widthMm'&&object&&Curb.maxWidth(scene.objects,object))||G.rampWidth.max
  const choices=G.allowed(code,k,value)||Array.from({length:1+(max-min)/step},(_,i)=>min+i*step)
  const auto=k==='cornerRadiusMm'?'<option value="auto" '+(options[k]==null?'selected':'')+'>자동'+(disabled?'':' · '+Words.size(G.cornerRadius({...options,cornerRadiusMm:null})))+'</option>':''
  return '<label class="row">'+name+'<select id="'+id+'" '+(disabled?'disabled':'')+'>'+auto+choices.map(n=>
   '<option value="'+n+'" '+(n===value&&(!auto||options[k]!=null)?'selected':'')+'>'+(k==='roadWidthMm'?laneText(n,value):optionLabel[n]||Words.size(n))+'</option>').join('')+'</select></label>'
 }
 // Every size is set alike: − [number] m +. The first of the three ids is
 // the number, `set` gives an object that size.
 const sizes=[]
 const sizeButton=(id,sign,label,off,skip)=>'<button id="'+id+'" '+(skip?'tabindex="-1" ':'')+'aria-label="'+label+'" title="'+label+'" '+(off?'disabled':'')+'>'+sign+'</button>'
 const sizeRow=({label,ids:[id,less,more],mm,by,range:{min,max,step},title,shown=metres(mm)})=>{
  // Tab goes from number to number. The arrow keys step the number itself.
  const unit=by?' '+(by<1000?by/10+' cm':by/1000+' m'):''
  return '<div class="row sizeRow"><label for="'+id+'">'+label+'</label>'+sizeButton(less,'−',label+unit+' 줄이기',mm<=min,true)+
   '<input type="number" class="lotNumber" inputmode="decimal" id="'+id+'" min="'+min/1000+'" max="'+max/1000+'" step="'+step/1000+
   '" value="'+shown+'" title="'+title()+'"> m'+sizeButton(more,'+',label+unit+' 늘리기',mm>=max,true)+'</div>'
 }
 // One end of a length stays where it is. Another end is the left one once the
 // view has turned.
 let ends,seen
 const lengthRow=({put,plan,body=object,...row})=>{
  const {mm,range:{step}}=row
  const end=()=>{
   if(object&&seen!==scene.view){seen=scene.view;ends=lengthEnds(body,mm,step>100?metres(step)+' m씩 ':'')}
   return ends
  }
  const field={label:'길이',ids:['pieceLength','narrow','widen'],title:()=>end()?.title||'한 번 누르면 이 길이로 놓아요.',
   done:size=>'길이를 '+size+'로 바꿨어요. '+end().stays+'은 그대로예요.',...row}
  if(put)field.set=(o,to)=>{
   if(object)o.position=Access.world(object,end().side*(mm-to)/2,0,object.position[2])
   put(o.options,to)
  }
  if(plan)field.plan=to=>plan(to,-end().side)
  sizes.push(field)
 }
 let extra=fields.filter(k=>k!=='edgeLines').map(fieldRow).join('')
 const automatic=!Mount.label(code)&&hasAutoDirection({code,options})
 const autoActive=automatic&&!options.directionLocked&&(snap||code==='road.straight'||Rows.supports(code))
 const free=canTurnFreely({code,options})
 const degrees=Bearing.angle(object||{rotation:turn,options})
 const pose=lot?'방향':object?'방향 '+degrees+'°':autoActive?'방향 자동':'배치 방향 '+degrees+'°'
 if(free)extra='<label class="row">방향 조절 (°)<input type="number" class="lotNumber" id="mapBearing" step="0.01" value="'+degrees+'"></label>'+extra
 const rotateTitle=automatic?'90° 회전하고 자동 맞춤을 꺼요':'90° 회전해요'
 if(free&&object&&!options.mapRoadId&&!options.directionLocked)
  extra='<button class="wide" id="alignHere">여기서 길에 맞추기</button>'+extra
 if(automatic)extra='<label class="row">'+(!free&&(code==='road.straight'||Rows.supports(code))?'끌기 방향 따르기':'스냅할 때 차도에 맞추기')+'<input type="checkbox" id="autoFace" '+(options.directionLocked?'':'checked')+'></label>'+extra
 if(Daylight.hasVehicleLights(code)){
  const bike=code==='vehicle.bicycle',lit=Daylight.vehicleLights(code,options)
  extra='<div class="vehicleOptions">'+
   (bike?'<label>사람 태우기<input type="checkbox" id="bikeRider" '+(options.rider?'checked':'')+'></label>':'')+
   '<label title="노을과 밤에 전조등과 후미등 켜기">야간 조명<input type="checkbox" id="vehicleLights" '+(lit?'checked':'')+'></label>'+
   (bike&&options.vehicleLights!=null?'<button id="autoBikeLights">탑승 여부에 맞추기</button>':'')+'</div>'+extra
 }
 if(object&&code==='kit.bike')extra+='<small class="landingStatus">‘세트 풀기’를 누르면 자전거마다 사람과 야간 조명을 따로 정할 수 있어요.</small>'
 if(code==='road.straight'){
  const value=options.roadClass||'local'
  if(object)extra+='<button class="wide" id="sectionStart">일부 구간만 폭 조절</button>'
  const whole=object?streetOf(object):{options},info=object&&roadInfo(object.instanceId),length=streetLength(whole)
  // A press alone lays no street on a map, so there is no length to choose.
  const put=(o,mm)=>{
   delete o.lengthMm;delete o.repeat
   // Whole modules keep the form every older file has.
   if(mm%7200)o.lengthMm=mm
   else o.repeat=mm/7200
  }
  if(!street)lengthRow({ids:['roadLength','lengthLess','lengthMore'],mm:length,by:1000,
   range:{...G.roadLength,min:Math.min(length,1000),...(object?{max:Math.max(Runs.MOST,length)}:{})},put,body:whole,
   ...(object?{plan(mm,side){
    const next=clone(whole)
    put(next.options,mm)
    next.position=Access.world(whole,side*(mm-length)/2,0,whole.position[2])
    return planLength(scene.objects,object,next)
   }}:{}),over:' 더 길게 하려면 끝에서 이어 그려 주세요.'})
  sizes.push({label:'폭',ids:['streetWidth','widthLess','widthMore'],mm:options.roadWidthMm??(street?mapRoadWidth():G.defaults.roadWidthMm),by:100,range:G.roadWidth,
   title:()=>'가운데 선은 그대로 있고 양쪽이 같이 움직여요.',set:(o,mm)=>o.options.roadWidthMm=mm,done:size=>'폭을 '+size+'로 바꿨어요.'})
  extra+='<label class="row">도로 종류<select id="roadClass">'+Object.entries(Joins.classes).map(([key,[name]])=>
   '<option value="'+key+'" '+(key===value?'selected':'')+'>'+name+'</option>').join('')+'</select></label>'+
   '<small class="landingStatus">'+(info||'모퉁이 반경은 '+Words.size(Joins.classes[value][1])+'부터이고 폭이 넓으면 커져요.')+'</small>'
 }
 if(code===R.junction&&object?.options.cuts?.length)extra+='<button id="clearAllCuts" class="wide">직접 그린 턱낮춤 모두 지우기</button>'
 if(Lots.choice(code))extra+=Lots.controls(options,!!object)
 if(Overpass.supports(code))extra+=Overpass.controls(options,!!object,object&&Overpass.missing(object,scene.objects,scene.mapShapes))
 if(Ring.supports(code))extra+=Ring.controls(options,!!object)
 if(object&&code===Avenue.support)extra+='<button class="wide" id="plantYoung">지주와 보호판이 있는 어린 가로수로 바꾸기</button>'
 if(Modules.supports(code))extra='<div class="lotGuide">'+Modules.label(code,count)+(object?'':'<br>'+Modules.guide(code))+'</div>'+extra
 if(Avenue.isTree(code))extra+=Avenue.controls({code,options},variant(object||{instanceId:prospectiveId()}))
 if(!object&&(Avenue.codes.includes(code)||code==='landscape.tree'||code==='transit.subway_entrance'))
  extra+='<button id="avenueExample" class="wide">역 앞 거리 예제 열기</button>'
 if(model)extra+=Drawing.controls(model,options,object?.instanceId||code)
 if(!object&&options.buildingType)extra+='<button id="frontExample" class="wide">건물 앞 거리 예제 열기</button>'
 if(object&&options.buildingType){
  const bank=G.context(scene.objects).entries?.get(object.instanceId)
  if(bank)extra+='<small class="landingStatus">'+bank.status+'</small>'
  if(Lots.vehicle(options))extra='<button class="wide" id="reviewAccess">진입부 단면 비교</button>'+extra
 }
 if(repeatable){
  const {min,max,stepMm}=m.stretchPolicy
  lengthRow({mm:count*stepMm,by:stepMm,range:{min:min*stepMm,max:max*stepMm,step:stepMm},put:(o,mm)=>o.repeat=mm/stepMm,over:' 더 길게 하려면 끝에 이어 놓아 주세요.'})
 }
 const {lengthMm}=options
 if(lengthMm&&code===paving&&object&&!options.site&&cells.length<2)
  lengthRow({mm:lengthMm,by:1000,range:{...G.walkWidth,min:Math.min(lengthMm,1000)},put:(o,mm)=>o.lengthMm=mm})
 // It grows by whole cells, as under its green grips.
 if(strip)lengthRow({mm:strip.cols*3000,by:3000,range:{min:3000,max:Math.max(300000,strip.cols*3000),step:3000},body:{...object,position:strip.position},
  plan:(mm,side)=>({...Paver.columns(scene.objects,strip,side,mm/3000,freshId),cols:mm/3000,changes:[]}),
  apply(plan){
   layColumns(strip,plan.cols,plan)
   // The last cell is no strip any more, but it is still the same panel.
   if(!obj().options.pavingGroup)node.querySelector('.panelHead').dataset.panel=selected
  }})
 if(code===paving&&object&&!options.site){
  sizes.push({label:strip?.rows.length>1?'줄 폭':'폭',ids:['walkWidth','walkLess','walkMore'],mm:options.walkWidthMm??3000,by:100,range:G.walkWidth,
   title:()=>'같은 줄의 보도와 뒤쪽 건물도 함께 움직여요.',set:(o,mm)=>o.options.walkWidthMm=mm,done:size=>'폭을 '+size+'로 바꿨어요.'})
 }
 if(lot?.seen.length){
  const b=Edges.box(lot)
  if(b)for(const [i,label,id] of [[0,'가로','plotWidth'],[1,'세로','plotDepth']]){
   const [side]=plotEnds(lot,i)
   if(side)sizes.push({label,ids:[id,id+'Less',id+'More'],mm:b[i+2]-b[i],by:1000,range:{min:1800,max:200000,step:100},
    title:()=>sideName(i,-side.s)+' 변은 그대로 있고 '+sideName(i,side.s)+' 변이 움직여요.',resize:mm=>sizePlot(object,i,label,mm)})
  }
  const mm=options.walkHeightMm??G.defaults.walkHeightMm
  sizes.push({label:'대지 높이',ids:['plotHeight','plotHeightLess','plotHeightMore'],mm,shown:mm/1000,range:{...G.lotRise,min:0},
   title:()=>'위에 놓인 것도 함께 오르내려요.',next:dir=>nextRise(mm,dir),resize:mm=>raisePlot(object,mm)})
  extra='<div class="row"><span>넓이</span><b>'+squareMetres(lot.ground)+'</b></div>'+extra
 }
 if(code===paving&&!object)extra='<div class="lotGuide">'+(options.site?scene.mapShapes?.length?AtlasMapSites.hint+' 다른 대지와 겹치면 하나로 합쳐져요.':'모서리에서 맞은편까지 끌면 건물을 올릴 대지가 깔려요. 차도와 보도 자리는 저절로 비워지고, 다른 대지와 겹치면 하나로 합쳐져요.':'누른 채 끌면 폭 3 m 보도가 이어지고, 한 번 누르면 한 칸만 깔려요. ‘영역’은 사각형을 채워요.')+'</div>'+extra
 if(object&&poses[code]&&!options.mount)extra+='<label class="row">자세<select id="pose">'+Object.entries(poses).map(([key,text])=>
  '<option value="'+key+'"'+(key===code?' selected':'')+'>'+text+'</option>').join('')+'</select></label>'
 if(Sizes.axes(code))extra+=Sizes.controls(code,options)
 if(code==='road.island'){
  extra+=G.islandAxes.map(({key,label,length,min,max,step})=>
   '<label class="row">교통섬 '+label+' (m)<input type="number" class="lotNumber" data-island="'+key+'" min="'+min/1000+'" max="'+max/1000+'" step="'+step/1000+'" value="'+(options[key]??length)/1000+'"></label>').join('')
 }
 if([R.junction,'road.straight'].includes(code)){
  const active=object&&parts.filter(p=>p.code==='road.island'&&p.islandRoads?.includes(object.instanceId)).length
  extra+='<details class="exactSize" id="roadDetails"><summary>차선 표시'+(street?'':'와 교통섬')+'</summary>'+fieldRow('edgeLines')
  // Traffic islands belong to the junctions of the catalogue.
  if(!street)extra+='<label class="row">교통섬 자동 배치<input type="checkbox" id="trafficIslands" '+(options.trafficIslands===false?'':'checked')+'></label>'+
   '<small>'+(active?'우회전 교통섬 '+active+'곳 · ':'')+'왕복 6차로끼리 만나는 모퉁이에 자리가 있으면 그려요. 설계용 예시예요.</small>'
  if(!street&&options.trafficIslands!==false&&(options.roadWidthMm===19200||active)){
   for(const [key,label] of [['islandLengthPct','길이'],['islandWidthPct','폭']])
    extra+='<label class="row">교통섬 '+label+' (%)<input class="lotNumber" type="number" data-island="'+key+'" min="40" max="100" step="1" value="'+(options[key]??100)+'"></label>'
   extra+='<small>100%는 이 모퉁이에 들어가는 가장 큰 크기예요. 두 길 중 작은 쪽 값을 따라요.</small>'
  }
 }
 if(fields.includes('edgeLines'))extra+='<label class="row">중앙선<input type="checkbox" id="centerLines" '+((options.centerLines??!(options.roadWidthMm<6000))?'checked':'')+'></label>'
 if(code==='road.straight'&&options.roadWidthMm<6000)extra+='<small>좁은 길에는 보도 없이 건물 앞 바닥을 바로 붙일 수 있어요.</small>'
 if(code===R.crossing||code===R.junction){
  extra+='<label class="row">진행 화살표 자동 표시<input type="checkbox" id="turnArrows" '+(options.turnArrows===false?'':'checked')+'></label>'+
   '<small>교차로 진입 차로의 예시예요. 실제 통행 방향은 현장에서 확인하세요.</small>'
 }
 if(fields.includes('edgeLines'))extra+='</details>'
 let steps=''
 if(isCrossing){
  steps='<div class="row sizeRow"><span>횡단 폭</span>'+sizeButton('narrow','−','횡단 폭 줄이기',w<=widths[0])+'<b>'+metres(w)+' m</b>'+
   sizeButton('widen','+','횡단 폭 늘리기',w>=widths.at(-1))+'</div>'
  if(code!==zebra)extra+='<label class="row">신호기 포함<input type="checkbox" id="signals" '+(options.signals===false?'':'checked')+'></label>'
 }
 if(code===R.crossing&&object){
  const active=G.attach(object,G.context(scene.objects))
  if(options.signals!==false&&G.expand(active).parts.filter(p=>p.code==='traffic_control.signal.pole').length<2)
   extra+='<small>신호기를 세울 공간이 부족해요. 횡단보도 양쪽에 보도를 이어 깔아 주세요.</small>'
  const describe=s=>{
   const side=s<0?active.landings?.negative:active.landings?.positive
   return !side?'보도 없음':side.manual?'기존 턱낮춤 사용':G.landing(active,s)?'턱 '+Words.size(side.height)+'를 차도 높이로 낮춤':Words.rise(side.height)
  }
  const [one,other]=[-1,1].map(describe)
  extra+='<small class="landingStatus">'+(one===other?'양쪽 · '+one:'한쪽 · '+one+'<br>맞은편 · '+other)+'</small>'
 }
 if(attachedRamp){
  const support=attachedRamp
  extra+='<small class="landingStatus">연결된 보도 · '+(support.height>0?'턱 '+Words.size(support.height)+'를 차도 높이로 낮춤':'턱 없음')+'</small>'
 }else if(code===ramp)extra+='<small class="landingStatus">'+curbHint+'</small>'
 const treePart=!object&&Avenue.accessory(code)
 const mountLabel=treePart||Mount.label(code)
 if(treePart){
  extra+='<div id="supportInfo">'+treeHint+'</div>'
 }else if(mountLabel){
  extra+='<div id="supportInfo">'+(options.mount?mountLabel+'에 연결 · 높이 '+Words.size(object.position[2]):Mount.instruction(code))+'</div>'
 }else if(G.mounted(code)){
  const bank=object&&options.buildingType&&Access.contact(object,scene.objects)
  const s=object?surfaceAt(G.foundation(scene.objects,object,bank),object.position,floorsOf(object)):null
  if(options.mount)extra+='<div id="supportInfo">벤치에 앉아 있어요 · 벤치를 옮기면 함께 가요</div>'
  else extra+='<div id="supportInfo">'+(s?s.label+' · 바닥 높이 '+Words.size(s.z):'바닥 높이에 자동 맞춤')+'</div>'+
   '<details class="exactSize"><summary>설치 높이 조정</summary><label class="row">추가 높이 (cm)<input id="lift" type="number" class="lotNumber" min="0" max="100" step="0.5" value="'+(options.liftMm||0)/10+'"></label></details>'
 }
 const note=model?drawingLabel(code):P.components(code)
 const unused=model&&!object&&!scene.objects.some(o=>o.code===code)
 AtlasFields.fill(node,'<div class="row panelHead" data-panel="'+esc(panelKey)+'"><h2>'+esc(options.site?'대지':Lots.types[options.buildingType]?.name||name(code))+'</h2>'+
  (object?'<span class="panelActions"><button id="copy">복제</button><button id="remove" class="delete">삭제</button></span>':'')+
  '<button id="exitInspect" class="sq" aria-label="닫기">'+icon('close')+'</button></div>'+(note?'<small>'+esc(note)+'</small>':'')+steps+sizes.map(sizeRow).join('')+
  '<div class="row"><span id="poseAngle">'+pose+'</span><button id="rotate" title="'+rotateTitle+'">90° 회전</button></div>'+extra+
  (object?'<button id="objectPaint" class="wide">'+icon('paint')+'채움과 선'+(object.ink?' · 개별 설정':'')+'</button>':'<button id="exitPick" class="wide">완료</button>')+
  (unused?'<button id="removeDrawing" class="wide delete">팔레트에서 삭제</button>':''),samePanel)
 node.dataset.editing=panelKey
 node.hidden=object?propertiesHidden:pickHidden
 $('pickTools').hidden=!!object||!pickHidden
 if(!object)placementLabel()
 CurbPanel.show($('pickJunction'),!object&&code===R.junction?CurbPanel.context(junctionDraft()):null)
 if(!object)$('pickName').textContent=inHand(code,options)
 $('pavingHeight').hidden=$('flatHeight').hidden=code!==paving
 $('pavingMode').hidden=code!==paving||!!options.site||options.repeat>1
 if(!$('pavingMode').hidden)pavingModes()
 const locked=code===ramp||onRoad||street||Overpass.supports(code)||Ring.supports(code)&&!options.legs&&(!object||Ring.is(object))||Mount.sits({code})&&!!options.mount||!!mountLabel&&!(Mount.walk(code)&&!object)
 $('turnPick').hidden=locked||!!options.site
 $('turnPick').lastChild.data=object||code!=='road.straight'||scene.mapShapes?.length?'회전':options.directionLocked?'방향 '+roadArrow():'꺾기 자유'
 $('rotate').parentElement.hidden=locked||!object&&options.site
 if(object&&code===ramp)$('copy').hidden=true
 if(object&&(code===Avenue.support||Shelves.automatic(code)))$('copy').hidden=true
 if(code===paving){
  const mm=options.walkHeightMm??G.defaults.walkHeightMm
  $('pavingHeight').textContent=Words.rise(mm||preferredRise)
  $('pavingHeight').setAttribute('aria-pressed',String(mm>0))
  $('flatHeight').setAttribute('aria-pressed',String(!mm))
 }
 $('exitInspect').onclick=()=>{
  if(object)propertiesHidden=true
  else pickHidden=true
  inspect();mark()
 }
 if(model)$('editDrawing').onclick=()=>editDrawing(code,object,options)
 if(unused)$('removeDrawing').onclick=()=>{
  if(scene.objects.some(o=>o.code===code)){inspect();return}
  setTool('pointer')
  change(()=>{scene.drawings={...scene.drawings};delete scene.drawings[code]})
 }
 // The side that stays where it is while a building changes its size.
 function hold(before,after){
  if(model?.extend)Drawing.anchor(model,after,before.options.widthMm)
  if(before.options.buildingType&&Bearing.angle(after)===Bearing.angle(before)&&Access.contact(before,scene.objects)){
   const shift=Access.front(before.options)-Access.front(after.options)
   after.position=Access.world(before,0,shift,before.position[2])
  }
 }
 // Another type, size or front can take much more ground. With `aside` it moves
 // to the nearest place where it fits. `said` is the sentence about a typed number.
 function edit(fn,{aside=false,said=''}={}){
  if(object){
   const before=clone(object)
   fn()
   let after=clone(object)
   Object.assign(object,before)
   hold(before,after)
   updateHeight(after)
   const free=aside&&resettle(before,after)
   if(free)after=free
   const done=applyEdit(before,after,planWhole(before,after),said)
   if(done&&free)tip('겹치지 않게 빈자리로 옮겼어요. 실행 취소로 되돌릴 수 있어요.')
   else if(done&&code==='road.straight'&&obj()&&!said)tip(selectionHint(obj()))
  }else{
   clearObstacle()
   fn();refreshTile(code);$('ghost').replaceChildren()
   if(draft.buildingType||model)makeRoom(draft)
   if(said)tip(said)
  }
  inspect()
 }
 // The number in a field, set to the nearest one that is allowed, and the
 // sentences about that. Nothing for an empty field.
 function typed(field,scale=1000){
  const n=field.valueAsNumber,[min,max,step]=[field.min,field.max,field.step].map(Number)
  if(!Number.isFinite(n))return null
  const [label,m]=field.parentNode.textContent.split(/ \((.+)\)/),unit=m?(m==='%'?'':' ')+m:label==='층수'?'층':''
  const to=clamp(Math.round(n/step)*step,min,max),limit=Words.limit(label,n,min,max,unit)
  return {label,asked:n*scale,mm:to*scale,limit,
   said:limit||objectOf(label)+' '+Number(to.toFixed(2))+unit+(unit==='층'?'으로':'로')+' 바꿨어요.'}
 }
 // A visual preference must not move the vehicle or revalidate its parking spot.
 function vehicleEdit(fn){
  if(!object)return edit(fn)
  change(fn)
  inspect()
 }
 if($('vehicleLights'))$('vehicleLights').onchange=e=>vehicleEdit(()=>{
  delete options.vehicleLights
  if(e.target.checked!==Daylight.vehicleLights(code,options))options.vehicleLights=e.target.checked
 })
 if($('pose'))$('pose').onchange=e=>{
  const now=Mount.posed(object,e.target.value)
  change(()=>{scene.objects=scene.objects.map(o=>o===object?now:o)})
  inspect();mark()
  tip('자세를 ‘'+poses[now.code]+'’로 바꿨어요.'+UNDO)
 }
 if($('bikeRider'))$('bikeRider').onchange=e=>vehicleEdit(()=>{
  if(e.target.checked)options.rider=true
  else delete options.rider
 })
 if($('autoBikeLights'))$('autoBikeLights').onclick=()=>vehicleEdit(()=>delete options.vehicleLights)
 if($('editLot'))$('editLot').onclick=()=>edit(()=>Object.assign(options,Lots.preset(Lots.choice(code),options)))
 if($('sectionStart'))$('sectionStart').onclick=()=>startSection(object)
 if($('avenueExample'))$('avenueExample').onclick=()=>{
  replaceScene(Avenue.example(),saving.example('역 앞 거리'))
  tip('역 앞 거리 · 나무를 선택해 주황 손잡이로 높이를 바꿔 보세요. 실행 취소로 이전 장면을 복원할 수 있어요.')
 }
 if($('plantYoung'))$('plantYoung').onclick=()=>{
  const {version,sha256}=A.items[Avenue.young]
  edit(()=>Object.assign(object,{code:Avenue.young,version,sha256}))
 }
 if(Avenue.isTree(code)){
  $('treeHeight').onchange=e=>{
   const to=typed(e.target)
   if(to)edit(()=>options.heightMm=Math.round(to.mm),to)
   else inspect()
  }
  $('treeGuard').onchange=e=>edit(()=>{
   if(e.target.checked)options.guard=true
   else delete options.guard
  })
  if($('treeGrate'))$('treeGrate').onchange=e=>edit(()=>{
   if(e.target.checked)options.grate=true
   else delete options.grate
  })
  $('treeKind').onchange=e=>{
   const next=e.target.value,settings={...options}
   if(next===code||!Avenue.isTree(next))return
   if(Avenue.hasPlate(next))delete settings.grate
   const {min,max}=Avenue.span({code:next})
   if(settings.heightMm)settings.heightMm=clamp(settings.heightMm,min,max)
   if(!object){
    const rotation=turn
    setTool('place',next);draft=settings;turn=rotation;refreshTile(next);inspect()
    return
   }
   const {version,sha256}=A.items[next]
   edit(()=>Object.assign(object,{code:next,version,sha256,options:settings}))
  }
 }
 if($('frontExample'))$('frontExample').onclick=()=>{
  replaceScene(Lots.example(),saving.example('건물 앞 거리'))
  tip('지하주차장을 선택하면 두 가지 진입부 단면을 비교할 수 있어요.')
 }
 if($('lotSize'))$('lotSize').onchange=e=>edit(()=>Object.assign(options,Lots.sizeOf(Lots.types[options.buildingType].sizes[e.target.value])),{aside:true})
 if($('frontage'))$('frontage').onchange=e=>edit(()=>Lots.setFront(options,e.target.value),{aside:true})
 if($('gateWidth'))$('gateWidth').onchange=e=>edit(()=>options.gateWidthMm=Number(e.target.value))
 if($('passage'))$('passage').onchange=e=>edit(()=>options.passage=e.target.value)
 if($('reviewAccess'))$('reviewAccess').onclick=()=>window.AtlasSection.open(scene.objects,object,(passage)=>{
   if(passage!==options.passage)edit(()=>options.passage=passage)
 })
 if($('curbAccess'))$('curbAccess').onchange=e=>edit(()=>options.curbAccess=e.target.checked)
 if($('buildingType'))$('buildingType').onchange=e=>{
  const type=e.target.value,newCode=Lots.types[type].code
  const settings=Lots.preset(type,options)
  for(const key of ['mapAngleDeg','mapRoadId','directionLocked'])if(options[key]!=null)settings[key]=options[key]
  if(!object){
   const rotation=turn
   setTool('place',newCode,type)
   draft=settings;turn=rotation;refreshTile(newCode);inspect()
   return
  }
  edit(()=>{
   const item=A.items[newCode]
   Object.assign(object,{code:newCode,version:item.version,sha256:item.sha256,options:settings})
  },{aside:true})
 }
 for(const field of node.querySelectorAll('[data-dimension]'))field.onchange=()=>{
  const key=field.dataset.dimension,to=typed(field,key==='floors'?1:1000)
  if(!to){inspect();return}
  const mm=Math.round(to.mm),{min,max}=field,was=object&&{...object}
  if(!object||key==='floors'){
   if(mm!==options[key])edit(()=>options[key]=mm,to)
   else{inspect();if(to.limit)tip(to.limit)}
   return
  }
  // As far as there is room, like every other size.
  resizeTo(object,{label:to.label,mm:options[key],range:{min:min*1000,max:max*1000,step:100},
   set(o,n){o.options[key]=Math.round(n);hold(was,o)},
   done:size=>objectOf(to.label)+' '+size+'로 바꿨어요.'},to.asked)
  if(obj()&&obj().options[key]!==was.options[key]&&!turning)revealBuilding(selected)
 }
 if($('clearAllCuts'))$('clearAllCuts').onclick=()=>edit(()=>delete options.cuts)
 if($('alignHere'))$('alignHere').onclick=()=>{
  const face=AtlasMapOrient.orient(object,scene.mapShapes)
  if(face)edit(()=>applyFacing(object,face))
  else tip('이 위치에서는 방향을 정할 길이나 대지를 찾지 못했어요.')
 }
 if(free)$('mapBearing').onchange=e=>{
  const value=e.target.valueAsNumber
  if(!Number.isFinite(value)){e.target.value=degrees;return}
  edit(()=>{
   const dest=object||{options}
   applyFacing(dest,AtlasMapOrient.split(value))
   fixDirection(options)
   if(!object){turn=dest.rotation;lastFacing=null}
  })
 }
 if(automatic)$('autoFace').onchange=e=>edit(()=>{
  if(e.target.checked){
   delete options.directionLocked
   if(object&&(snap||!code.startsWith('vehicle.'))){
    const face=facing(object,scene.objects,{reach:0})
    if(face)applyFacing(object,face)
   }else if(!object){delete options.mapAngleDeg;lastFacing=null}
  }else fixDirection(options)
  if(!object)roadTurns=e.target.checked?0:1
 })
 $('rotate').onclick=()=>{
  if(locked||options.site&&!object)return
  if(!object&&code==='road.straight'&&!scene.mapShapes?.length){turnRoad();return}
  // As with R, so that it steps aside from what is in its way.
  if(object){rotateOnce();return}
  edit(()=>{
   if(automatic)fixDirection(options)
   if(object)Object.assign(object,turnGround(object,{...object,rotation:(object.rotation+90)%360}))
   else{
    turn=((lastFacing?.rotation??turn)+90)%360
    if(lastFacing?.mapAngleDeg)options.mapAngleDeg=lastFacing.mapAngleDeg
   }
   lastFacing=null
  })
 }
 for(const key of fields)$(controls[key][0]).onchange=e=>edit(()=>{
  if(key==='cornerRadiusMm'&&e.target.value==='auto'){delete options[key];return}
  if(code===paving&&!object&&key==='walkHeightMm'){groundHeight=Number(e.target.value);if(groundHeight)preferredRise=groundHeight}
  if(key==='crossingMode'){CurbPanel.modeChange(options,e.target.value);return}
  options[key]=['cornerStyle','lowering','edgeLines','zebraColor','paver'].includes(key)?e.target.value:Number(e.target.value)
 })
 if($('trafficIslands'))$('trafficIslands').onchange=e=>edit(()=>{
  if(e.target.checked)delete options.trafficIslands
  else options.trafficIslands=false
 })
 for(const field of node.querySelectorAll('[data-size]'))field.onchange=()=>{
  const to=field.type==='number'?typed(field):{}
  if(!to){inspect();return}
  if(field.type==='number'){
   // The sentence names the size that comes of it, and why it is not the typed one.
   const size=Sizes.typed(code,options,field),unit=/ \((.+)\)/.exec(field.parentNode.textContent)[1],shown=Number(size.to.toFixed(3))+' '+unit
   const steps=Math.abs(size.to-field.valueAsNumber)>1e-6?' '+Number(size.step.toFixed(3))+' '+unit+'씩 바뀌어요.':''
   if(size.same){inspect();tip(to.limit||Rules.josa(to.label,'는','은')+' '+shown+' 그대로예요.'+steps);return}
   to.said=to.limit||objectOf(to.label)+' '+shown+'로 바꿨어요.'+steps
  }
  edit(()=>Sizes.choose(code,options,field),to)
 }
 for(const field of node.querySelectorAll('[data-island]'))field.onchange=()=>{
  const key=field.dataset.island,percent=!key.endsWith('Mm'),to=typed(field,percent?1:1000)
  if(!to){inspect();return}
  edit(()=>{
   if(percent&&to.mm===100)delete options[key]
   else options[key]=Math.round(to.mm)
  },to)
 }
 for(const field of sizes){
  const {label,ids:[id,less,more],mm,by,range:{min,max,step},set,next=dir=>((dir<0?Math.ceil:Math.floor)(mm/by)+dir)*by}=field
  const resize=typed=>field.resize?field.resize(typed):object?resizeTo(object,field,typed):
   edit(()=>set({options},clamp(Math.round(typed/step)*step,min,max)),{said:Words.limit(label,typed/1000,min/1000,max/1000,' m')})
  // Turning the view gives the ends other names.
  $(id).onpointerenter=$(id).onfocus=e=>{e.target.title=field.title()}
  $(id).onchange=e=>{
   const typed=e.target.valueAsNumber*1000
   if(Number.isFinite(typed))resize(typed)
   else inspect()
  }
  // The buttons lead to round numbers.
  $(less).onclick=()=>resize(next(-1))
  $(more).onclick=()=>resize(next(1))
 }
 if($('roadClass'))$('roadClass').onchange=e=>{
  edit(()=>{options.roadClass=e.target.value})
  if(object)tip(selectionHint(obj()))
 }
 if($('turnArrows'))$('turnArrows').onchange=e=>edit(()=>{
  if(e.target.checked)delete options.turnArrows
  else options.turnArrows=false
 })
 if($('centerLines'))$('centerLines').onchange=e=>edit(()=>options.centerLines=e.target.checked)
 if($('lift'))$('lift').onchange=e=>{
  const to=typed(e.target,10)
  if(!to){inspect();return}
  if(to.mm!==(options.liftMm||0))edit(()=>options.liftMm=to.mm,to)
  else{inspect();if(to.limit)tip(to.limit)}
 }
 if(isCrossing){
  for(const [id,dir] of [['narrow',-1],['widen',1]])$(id).onclick=()=>edit(()=>options.widthMm=widths[widths.indexOf(w)+dir])
  if(code!==zebra)$('signals').onchange=e=>edit(()=>options.signals=e.target.checked)
 }
 const bridge=(change,done)=>object?rebuild(object,{...options,...change},done):edit(()=>Object.assign(options,change))
 if($('bridgeWidth'))$('bridgeWidth').onchange=e=>bridge({widthMm:Number(e.target.value)},'육교 폭을 바꿨어요.')
 if($('bridgeLift'))$('bridgeLift').onchange=e=>bridge({lift:e.target.checked},e.target.checked?'승강기를 놓았어요.':'승강기를 뺐어요.')
 if($('ringSize'))$('ringSize').onchange=e=>object?reshapeRing({ring:e.target.value}):edit(()=>options.ring=e.target.value)
 if($('ringLegs'))$('ringLegs').onchange=e=>reshapeRing({legs:Number(e.target.value)})
 if($('bridgeFlip'))$('bridgeFlip').onclick=()=>rotateOnce()
 if(!object){$('exitPick').onclick=finishPick;return}
 $('objectPaint').onclick=()=>styles(true)
 $('remove').onclick=()=>remove(selected)
 $('copy').onclick=()=>{
  if(code===ramp||Shelves.automatic(code))return
  if(!model&&!Lots.choice(code)){
   peek.clear();clearObstacle()
   const copied={origin:{...clone(object),instanceId:prospectiveId()},targets:scene.objects,duplicate:true}
   if(object.options.pavingGroup){
    copied.group=Assembly.pavingGroup(scene.objects,object)
    copied.origin.options.pavingGroup=crypto.randomUUID()
   }else if(piecesOf(object).length>1)copied.group=piecesOf(object)
   delete copied.origin.options.intersections
   startAim(copied,code)
   tip('복사본을 놓을 곳을 누르세요. 원본은 그대로 남아요.')
   return
  }
  let copy=clone(object),first=null;copy.instanceId=freshId()
  const [a,b,u,v]=Rules.bounds(copy),w=u-a,d=v-b,[x,y,z]=object.position
  // Next to it, or further along the row when all four sides are taken.
  const sides=Array.from({length:12},(_,i)=>i+1).flatMap(n=>[[n*(w+600),0],[0,n*(d+600)],[-n*(w+600),0],[0,-n*(d+600)]])
  for(const [i,[dx,dy]] of sides.entries()){
   // On a map it goes where no house has to make room, if there is a place near by.
   if(first&&i>11)break
   const [u,v]=Bearing.rot([dx,dy],object.options.mapAngleDeg||0)
   copy.position=[x+u,y+v,z]
   if(object.options.mapRoadId){
    copy.rotation=object.rotation;copy.options={...object.options}
    const face=snap&&facing(copy,scene.objects,{reach:0})
    if(face)applyFacing(copy,face)
    else delete copy.options.mapRoadId
   }
   if(Rules.check(scene.objects,null,copy)||onMap(copy))continue
   first??=clone(copy)
   if(!hides(copy).length){first=copy;break}
  }
  if(first)copy=first
  if(obstacle(Rules.check(scene.objects,null,copy)||onMap(copy)))return
  change(()=>{updateHeight(copy);scene.objects.push(copy);G.settle(scene.objects,null,copy,scene.mapShapes);selected=copy.instanceId});inspect()
  if(copy.options.buildingType||model||landmark(copy.code))revealBuilding(selected)
  tip(hides(copy).length?hidDone(copy):'복사본을 옆에 놓았어요.')
 }
}
// The colours stand in the place of the properties until they are closed.
const paintOpen=()=>$('paint').getAttribute('aria-pressed')==='true'
AtlasFields.attach($('inspector'),{
 undo:back=>$(back?'undo':'redo').click(),
 leave(){
  // A slider or a swatch holds nothing that is still being typed.
  if(paintOpen())$('exitInspect').click()
  canvas.focus({preventScroll:true})
 }
})
function styles(local=false){
 const map=mapTools.selected()
 $('inspector').classList.remove('mapInspector')
 if(!local&&tool!=='pointer')setLook('pointer')
 const object=mapTools.fitting()||map||obj()
 const code=map?mapTools.activeCode():object?.code
 const close=()=>{
  $('paint').setAttribute('aria-pressed','false')
  if(obj()||mapTools.selected())inspect()
  else $('inspector').hidden=true
 }
 $('paint').setAttribute('aria-pressed','true')
 const group=map?[]:Assembly.pavingGroup(scene.objects,object)
 window.drawInkPanel({
  node:$('inspector'),scene,object,members:group.length?group:map?[object]:partOf(object),local,checkpoint,render:()=>{render();saving.changed()},change,close,styles,
  code,title:code?esc(name(code)):'',closeIcon:icon('close')
 })
}
const snapStep=e=>snap&&!e.altKey?Number($('snapStep').value):0
// What is drawn at this point, also when a bar floats above it.
function drawnAt(e){
 const el=document.elementFromPoint(e.clientX,e.clientY)
 return !el||canvas.contains(el)?el:document.elementsFromPoint(e.clientX,e.clientY).find(n=>canvas.contains(n))
}
// Fit to the rendered part under the pointer, even during pointer capture.
// A projected roof or mast can be metres from its ground-plane hit.
function mountHit(item,e){
 const hit=drawnAt(e)?.closest('#draw .unit')
 const part=hit&&parts.find(p=>p.instanceId===hit.atlasPart)
 if(item.code===Mount.siteGate)return fenceAt(part,e)
 const host=part?.options.mount?parts.find(p=>p.instanceId===part.options.mount.id):part
 if(Mount.accepts(item.code,host))return host
 if(Avenue.accessory(host?.code)&&Mount.accepts(item.code,obj(host.owner)))return obj(host.owner)
 if(host?.ground>=5)return
 // A stripe, an existing tactile tile or a crossing can cover the surface
 // that supports it. Never reach through the roof of a building or shelter, nor
 // through a raised lot.
 if(Mount.surface(item.code)||item.code.startsWith('traffic_control.marking.')){
  const seen=new Set()
  for(const node of document.elementsFromPoint(e.clientX,e.clientY)){
   const id=node.closest('#draw .unit')?.atlasPart
   if(!id||seen.has(id))continue
   seen.add(id)
   const candidate=parts.find(p=>p.instanceId===id)
   if(!candidate||candidate.ground>=5||candidate.raised)break
   if(Mount.accepts(item.code,candidate))return candidate
  }
  return
 }
 // Thin masts need a little touch tolerance, but only on the visible shaft.
 let nearest,distance=e.pointerType==='touch'?11:5
 const [x,y]=project(plane(e),scene.view)
 for(const p of parts){
  if(!Mount.poles.includes(p.code)||!Mount.accepts(item.code,p))continue
  const height=A.items[p.code].design.dimensions[2]
  if(y>p.y+2/scale||y<p.y-height*Bearing.h)continue
  const d=Math.abs(x-p.x)*scale
  if(d<distance){distance=d;nearest=p}
 }
 return nearest
}
// The fence of a building site under the hand, or the nearest one beside it.
function fenceAt(part,e){
 const seen=obj(part?.options.mount?.id||part?.owner)
 if(seen?.code===Mount.siteFence)return seen
 let best,distance=clamp(40/scale,1500,4000)
 for(const o of scene.objects)if(o.code===Mount.siteFence){
  const [u,v]=Rows.frame(o).local(plane(e,o.position[2])),d=Math.hypot(Math.max(0,Math.abs(u)-1200*(o.options.repeat||1)),v)
  if(d<distance){distance=d;best=o}
 }
 return best
}
// A crossing put down beside a street belongs on it, and one put down in the
// middle of a junction on the nearest arm.
const besideStreet=()=>clamp(40/scale,1500,4000),MOUTH=16000
// What can only stand on a street or at a kerb follows the hand along it, however
// far off the hand is.
const LEASH=60000,carried=()=>!pick&&(action?.mode==='move'||!!aim)
// A crossing needs room for its signals and dropped kerbs, a painted one just for
// its stripes. One put too close to another goes beside it. Pressing the other one
// itself selects that.
function crossingAt(item,targets,step,reach,slide){
 // A copy is one more crossing, also where the first one is.
 const me=aim?.duplicate?{...item,instanceId:''}:item
 const fit=Snap.crossingFit(me,targets,step,reach,true,undefined,slide),other=fit&&Snap.crossingTaken({...me,...fit},targets)
 aside=false
 if(fit&&!other)return fit
 if(!carried()){
  const [x,y]=item.position,[l,t,r,b]=other?Rules.bounds(other):[]
  if(!fit||x>=l&&x<=r&&y>=t&&y<=b)return fit
 }
 const spot=Snap.crossingSpot(me,targets,{step,slide:MOUTH,reach:carried()?LEASH:besideStreet()})
 aside=!!(spot&&fit)
 return spot?{...spot,label:fit?ASIDE:spot.label}:fit
}
// An entrance is often held by its beam, high above the fence. It goes as far as
// the hand does, as if it were held at the height of the panels.
function atPanels(e){
 const b=canvas.getBoundingClientRect(),[x,y,z]=action.origin.position,p=project([x,y,z+1200],scene.view)
 return {clientX:b.left+offset[0]+p[0]*scale+e.clientX-action.start[0],clientY:b.top+offset[1]+p[1]*scale+e.clientY-action.start[1],
  pointerType:e.pointerType,altKey:e.altKey,ctrlKey:e.ctrlKey,metaKey:e.metaKey}
}
// The part of a walk of the map that an entrance will open.
function mapWay(gate){
 const c=Access.mapEntry(gate,scene.mapShapes),street=c?.open&&scene.mapShapes[c.index]
 return street?'<polygon points="'+Access.wayRing(street,c).map(([x,y])=>project([x,y,0],scene.view).join(',')).join(' ')+'" fill="#59626d" fill-opacity=".5" stroke="none"/>':''
}
// Why the entrance in the hand goes to another panel than the one under it.
let detour=''
function snapMount(item,e,guide){
 if(item.code===Mount.siteGate&&action?.mode==='move'&&action.origin?.code===item.code)e=atPanels(e)
 let host=mountHit(item,e),point=plane(e,host?.position[2])
 const code=item.code,options={...item.options}
 delete options.mount
 delete options.liftMm
 const place=()=>{
  const m=Mount.contact(code,host,point,scene.view,scene.objects,item.rotation,aim?.duplicate?undefined:item.instanceId,scene.mapShapes)
  return [m,m&&Mount.pose(code,m,host,m.end&&obj(m.end),options)]
 }
 let [m,pose]=host?place():[]
 if(code===zebra){
  const targets=action?.targets||aim?.targets||scene.objects,snapped=!!snapStep(e),stripe=pose&&{...item,options,...pose}
  aside=false
  // Beside its street it means the street. Under a tree it does not, unless it is
  // already in the hand.
  const top=!host&&document.elementFromPoint(e.clientX,e.clientY)?.closest('#draw .unit')?.atlasPart
  if(stripe?Snap.overlappingCrossing(aim?.duplicate?{...stripe,instanceId:''}:stripe,targets):
    carried()||!host&&snapped&&!(parts.find(p=>p.instanceId===top)?.ground>=5)){
   const at=p=>p&&crossingAt({...item,position:p,options},targets,0,snapped?besideStreet():0,snapped?besideStreet():0)
   const near=!host&&at(onLot(e))||at(point)
   const street=near&&parts.find(p=>p.instanceId===near.targetId)
   if(street){host=street;point=near.position;[m,pose]=place()}
  }
 }
 if(pose)options.mount=m
 const gate=pose&&code===Mount.siteGate
 detour=gate?Mount.gateDetour(host,point,scene.view,scene.objects,aim?.duplicate?undefined:item.instanceId,m.x,scene.mapShapes):''
 if(guide&&gate){
  // Red light around a fence reads as an error. The three panels that go step back.
  $('snapGuide').innerHTML=mapWay({...item,options,...pose})
  Align.show({leaving:Mount.gatePanels(host,m.x).map(p=>p.instanceId)},project,scene.view,scale)
  tip(detour?detour+' 옆 칸에 놓여요.':'울타리 세 칸이 입구로 바뀌어요.')
 }else if(guide){
  $('snapGuide').innerHTML=pose&&Mount.walk(code)?Modules.outline({...item,options,...pose},project,scene.view,scale):''
  Align.show(pose&&!Mount.bonded({code,options})?{host:true,ids:[host.owner||host.instanceId,m.end],partId:m.id.includes('/')?m.id:null}:null,project,scene.view,scale)
  tip(pose?name(host.code)+' · '+name(code)+' 설치':Mount.instruction(code))
 }
 if(m&&!pose)return {...item,position:point,options,blockedMount:'선택한 곳에 설치할 공간이 부족해요.'}
 return {...item,position:point,options,...pose}
}
function mountIssue(entry){
 if(!Mount.label(entry.code))return
 if(!entry.options.mount)return {message:Mount.walk(entry.code)&&onMapWalk(entry.position)?mapWalkParts:entry.blockedMount||Mount.instruction(entry.code)}
 const found=parts.find(p=>p.code===entry.code&&p.instanceId!==entry.instanceId&&
  p.position.every((n,i)=>Math.abs(n-entry.position[i])<1))
 if(found)return {existing:found.owner,message:'이미 설치돼 있어요. 누르면 선택해요.'}
 if(entry.code===Mount.siteGate)return Rules.gateIssue(scene.objects,[entry],scene.mapShapes)
}
// The walks of a map get their lowered kerbs and tactile paving with a crossing.
const mapWalkParts='지도 보도에는 따로 놓을 수 없어요. ‘횡단보도’를 놓으면 턱낮춤과 점자블록이 함께 생겨요.'
function onMapWalk(pos){
 const kerb=scene.mapShapes?.length&&AtlasMapFittings.kerb(scene.mapShapes,pos,12000)
 const walk=kerb&&scene.mapShapes[kerb.index].walks?.[kerb.key]
 return !!walk&&kerb.gap>-clamp(24/scale,300,2000)&&kerb.gap<walk.walkWidthMm+clamp(12/scale,300,2000)
}
const treeHint='가로수를 먼저 심고 나무를 눌러 설치하세요.'
const crossingHint='차도에 맞춰 놓여요. 길 방향으로 끌면 횡단 폭이 늘어나요.'
const needsRoad='차도를 먼저 그린 뒤 그 위에 횡단보도를 놓아 주세요.'
function crossingRoadIssue(before,after){
 const [lost]=Snap.lostCrossings(before,after,true)
 if(lost)return {blockerId:lost.instanceId,crossing:true,message:Overpass.supports(lost)?'육교가 직선 구간을 벗어나요. 육교를 옮기거나 차도 위치를 바꿔 주세요.':'횡단보도가 직선 구간을 벗어나요. 횡단보도를 옮기거나 차도 위치를 바꿔 주세요.'}
 const under=Overpass.ran(before,after)
 if(under)return {blockerId:under.instanceId,crossing:true,message:'육교 계단이나 기둥이 다른 차도에 닿아요. 차도를 더 떨어뜨리거나 육교를 먼저 옮겨 주세요.'}
 // Joining two road ends can bring their signals together without
 // moving either crossing relative to its own road.
 const crossings=after.filter(o=>o.code===R.crossing)
 if(crossings.length<2)return
 const originals=new Map(before.map(o=>[o.instanceId,o]))
 for(const band of crossings){
  const prev=originals.get(band.instanceId)
  if(prev===band||prev&&samePose(prev,band))continue
  const other=Snap.signalConflict(band,after,prev,originals)
  if(other)return signalIssue(other)
 }
}
function signalIssue(other){
 return {crossing:true,blockerId:other.instanceId,message:'신호기와 옆 횡단보도의 턱낮춤이 겹쳐요. 두 횡단보도 사이를 더 벌려 주세요.'}
}
function crossingIssue(item,objects,before){
 if(item.code===R.crossing||item.code===zebra&&(before||item.options.mount)){
  const conflict=Snap.overlappingCrossing(item,objects,before)
  if(conflict)return {crossing:true,blockerId:conflict.instanceId,message:'횡단보도가 겹쳐요. 기존 횡단보도에서 조금 더 떨어뜨려 주세요.'}
 }
 if(Overpass.supports(item))return Overpass.issue(item,objects,scene.mapShapes)
 if(item.code!==R.crossing)return
 if(!Snap.hasRoad(objects))return {crossing:true,message:needsRoad}
 const fit=Snap.crossingFit(item,objects)
 if(!fit||fit.rotation%180!==item.rotation%180||fit.options.roadWidthMm!==(item.options.roadWidthMm||7200)||
   !fit.position.every((n,i)=>Math.abs(n-item.position[i])<.01))
  return {crossing:true,message:'횡단보도 전체가 들어가는 곧은 차도 위에 놓아 주세요.'}
 const other=Snap.signalConflict(item,objects,before)
 if(other)return signalIssue(other)
}
function treePartAt(item,point,event,guide,targets){
 // A visible branch may project far from the trunk. On a narrow touch
 // target also accept a small miss at the base, independently of grid snap.
 const hit=drawnAt(event)?.closest('#draw .unit')
 const target=hit&&obj(hit.dataset.id)
 const reach=Math.min(750,(event.pointerType==='touch'?14:6)/scale)
 const near=(!hit||hit.atlasPart&&parts.find(p=>p.instanceId===hit.atlasPart)?.ground<5)
  &&Avenue.installation({...item,position:point},targets,reach)
 const tree=Avenue.isTree(target?.code)?target:near?.tree
 if(guide){
  $('snapGuide').replaceChildren()
  Align.show(tree?{bond:true,ids:[tree.instanceId]}:null,project,scene.view,scale)
  tip(tree?name(tree.code)+'에 '+name(item.code)+' 설치':treeHint)
 }
 if(!tree)return {...item,position:point,blockedMount:treeHint}
 return {...item,position:[...tree.position],rotation:tree.rotation,options:{}}
}
// The place that is seen under the hand when there are raised lots: on the top of
// one, or at a wall. `at` is where the hand would have the item at a height.
function sight(item,at){
 const {terraces}=G.context(scene.objects)
 if(!terraces||!G.settles(item.code)||Mount.label(item.code))return null
 const level=p=>{
  const o={...item,position:[...p]}
  updateHeight(o)
  return o.position[2]
 }
 const hit=window.AtlasTerraces.under(terraces,at,level)
 let point=hit?.point||at(0)
 if(!hit?.wall)for(let i=0;i<4;i++){
  const z=level(point)
  if(point[2]===z)break
  point=at(z)
 }
 return point
}
// A street, a crossing or a marking does not go up there. The hand still points at
// the place it is seen at, and not at the ground that the lot hides.
function onLot(e){
 const {terraces}=G.context(scene.objects),hit=terraces&&window.AtlasTerraces.under(terraces,z=>plane(e,z),()=>0)
 return hit?[hit.point[0],hit.point[1],0]:null
}
// Crossings and bridges look for their street from there first. Streets and walks
// that are drawn as a stroke stay on the ground all the way.
function beneath(item,e,targets){
 const low=!G.settles(item.code)&&!isStroke(item.code)&&onLot(e)
 return low&&!(toStreet(item.code)&&placementIssue(snapTo(item,low,e,false,targets)))?low:null
}
// An island belongs on a street that is in sight. Below or behind a raised lot
// nobody would see it.
const isle=code=>/island|refuge/.test(code)
function covered(entry){
 const {terraces}=isle(entry.code)&&G.context(scene.objects),z=entry.position[2]
 if(!terraces)return null
 const [from,to]=[0,1000].map(z=>plane({clientX:0,clientY:0},z)),behind=h=>[0,1].map(i=>entry.position[i]+(to[i]-from[i])*(h-z)/1000)
 const below=Rules.pieces(entry).some(box=>window.AtlasTerraces.cliffs(terraces,box,z).some(w=>Spot.meets(box,w)))
 return below||window.AtlasTerraces.under(terraces,behind,()=>z)?{message:'높은 대지 위에는 놓을 수 없어요. 차도를 눌러 주세요.'}:null
}
const hull=points=>[Math.min,Math.max].flatMap(f=>[0,1].map(i=>f(...points.map(p=>p[i]))))
// What an item on this level must not reach into: the wall of a higher lot, or
// the air beyond the edge of its own.
function brinks(item,z=item.position[2]){
 const {terraces}=G.context(scene.objects)
 if(!terraces||!G.settles(item.code)||item.options.mount)return null
 const rings=(Rules.loose(item)?Rules.feet(item):Rules.pieces(item).map(box=>({item,box}))).map(f=>Rules.footprint(f.item,f.box))
 const [l,t,r,b]=hull(rings.flat()),limit=[r-l+1500,b-t+1500]
 return {boxes:rings.map(hull),limit,walls:window.AtlasTerraces.cliffs(terraces,[l-limit[0],t-limit[1],r+limit[0],b+limit[1]],z)}
}
const crosses=edge=>!!edge&&edge.boxes.some(b=>edge.walls.some(w=>Spot.meets(b,w)))
// A row runs over that edge and leaves out the place where it does.
const overEdge=item=>crosses(brinks(item))?{edge:true,name:'높은 대지 가장자리',message:'높은 대지 가장자리와 겹쳐요. 조금 떨어뜨려 주세요.'}:null
// A step aside does not lead over the edge either.
function keptOn(item){
 const edge=snap&&brinks(item)
 return edge&&!crosses(edge)?edge.walls:[]
}
// The nearest free place for a house. That may be up on a raised lot or down from it.
function roomBeside(item,boxes,walls,limit,ok){
 const {terraces}=G.context(scene.objects),[l,t,r,b]=hull(boxes.flatMap(([l,t,r,b])=>[[l,t],[r,b]]))
 const near=[l-limit[0],t-limit[1],r+limit[0],b+limit[1]]
 const levels=!snap||!terraces?[]:isle(item.code)?[window.AtlasTerraces.cliffs(terraces,near,0)]:G.settles(item.code)?window.AtlasTerraces.cliffs(terraces,near):[]
 const [best]=levels.map(edge=>Spot.beside(boxes,walls.concat(edge),limit,ok)).filter(Boolean).sort((p,q)=>Math.hypot(...p)-Math.hypot(...q))
 return best&&ok(best)?best:Spot.beside(boxes,walls,limit,ok)
}
// The lot that moves with this row, placed against the edges beside it.
function snapLot(item,point,step,targets){
 const rows=aim?.group||Assembly.pavingGroup(action?.old.objects||scene.objects,item)
 const {shift,...rest}=Walks.dock(rows.length?rows:[item],point.map((n,i)=>n-item.position[i]),targets,{step,reach:clamp(16/scale,150,1200)})
 return {position:item.position.map((n,i)=>i<2?n+shift[i]:point[2]),rotation:item.rotation,options:item.options,...rest}
}
// Why a street did not go as far as the hand, for the hint and for the release.
const HELD={end:['이어진 차도가 남는 데까지','이어진 차도가 없어지지 않는 데까지만 옮겼어요.'],
 width:['차도 폭이 바뀌는 데까지','차도 폭이 바뀌는 데까지만 옮겼어요.'],
 along:['양 끝이 이어져 있어 옆으로만 움직여요','양 끝이 다른 차도에 이어져 있어서 옆으로만 옮길 수 있어요.']}
const heldNote=({stop,wall})=>wall?'이어진 차도가 '+Rules.josa(Rules.nameOf(wall),'와','과')+' 겹치지 않는 데까지':HELD[stop][0]
// `stays` for one that could not go at all.
const heldDone=(held,stays)=>!held?.stop?'':stays&&held.stop==='end'?'더 옮기면 이어진 차도가 '+(held.wall?Rules.josa(Rules.nameOf(held.wall),'와','과')+' 겹쳐요.':'없어져요.'):stays&&held.stop==='width'?'차도 폭이 바뀌는 곳은 지나갈 수 없어요.':held.wall?'이어진 차도가 '+Rules.josa(Rules.nameOf(held.wall),'와','과')+' 겹치지 않는 데까지만 옮겼어요.':HELD[held.stop][1]
const beingMoved=()=>action?.mode==='move'?action:aim?.duplicate?null:aim
// The pieces of the streets whose end goes along with the one in the hand.
const ending=()=>new Set(beingMoved()?.tied?.lines.flatMap(l=>l.side?l.line.map(o=>o.instanceId):[]))
// A seam in a street is not to be seen, so nothing in the hand goes by one.
function seamless(targets){
 const hand=beingMoved()
 return !hand||hand.targets!==targets?targets:hand.seamless??=Runs.joined(targets)
}
// What it can line up with. Where a street ends that goes along is no place to go by.
function lineUp(targets){
 const hand=beingMoved()
 if(!hand||hand.targets!==targets)return targets
 const arms=ending()
 return hand.guides??=seamless(targets).filter(o=>!arms.has(o.instanceId))
}
// A street in the hand brings its sidewalks along. Together they settle beside
// the streets that are there, never on them. One that ends at others stays joined
// to them, see streetruns.js.
function dockStreet(item,result,targets,step,line){
 if((result.rotation-item.rotation)%180)return result
 const hand=beingMoved(),tied=hand?.tied,ids=hand?.ids
 let by=result.position.map((n,i)=>n-item.position[i]),fixed=[false,false]
 if(tied){
  const held=hand.held=Runs.hold(tied,by),same=held.by.every((n,i)=>n===by[i])
  fixed=[0,1].map(i=>held.by[i]!==by[i]||!held.by[i])
  if(!same)result={position:item.position.map((n,i)=>i<2?n+held.by[i]:result.position[2]),rotation:result.rotation,options:result.options,note:held.stop?heldNote(held):''}
  by=result.position.map((n,i)=>n-item.position[i])
  result.fixed=fixed
 }
 const road={...item,position:result.position,options:result.options}
 const along=ids?(action?.old.objects||scene.objects).filter(o=>ids.has(o.instanceId)&&o.instanceId!==item.instanceId&&
  o.code===paving&&!o.options.site&&o.position[2]===item.position[2]):[]
 const widths=line.length>1?Runs.parts(line):[]
 const own=[...widths.length>1?widths.map(part=>Runs.ground(part).map((n,i)=>n+by[i%2])):[Rules.bounds(road)],
  ...along.map(o=>Rules.bounds({...o,position:o.position.map((n,i)=>n+by[i])}))]
 const {shift,label,ids:hits,lines}=Roads.dock(road,own,targets,{reach:step&&!result.targetId?clamp(16/scale,150,1200):0,from:item.position,
  ends:!tied?.held.some(Boolean),follow:ending()})
 if(!shift[0]&&!shift[1]&&!label)return result
 if(tied&&(shift.some((n,i)=>n&&fixed[i])||!Runs.fits(tied,by.map((n,i)=>n+(shift[i]||0)))))return result
 return {...result,position:result.position.map((n,i)=>i<2?n+shift[i]:n),label,ids:hits,lines,guide:null}
}
// Whoever can sit does so on a bench under the hand, on the free place nearest to it.
// Off the bench they get up again. `point` is where their feet would be. Who finds no
// place, or cannot sit, stands beside the bench and not in it.
function benchUnder(item,point,event,targets){
 const top=drawnAt(event)?.closest('#draw .unit')?.dataset.id,over=obj(top)
 if(over&&over.instanceId!==item.instanceId&&Rules.isBuilding(over))return null
 const known=new Set(targets.map(o=>o.instanceId)),[x,y]=project(point,scene.view)
 const at=z=>unproject(x*scale+offset[0],y*scale+offset[1],z),self=aim?.duplicate?'':item.instanceId
 const near=(at,slack)=>Mount.seatAt(at,parts.filter(p=>known.has(p.owner)),scene.objects,self,slack,item.code,besideFree(self))
 const snaps=snapStep(event),feet=near(at,snaps?clamp((event.pointerType==='touch'?14:8)/scale,60,350):0)
 if(feet||!snaps||!Mount.sits(item))return feet
 // Someone held by the head has their feet far below the hand. A free place under
 // the hand counts as well, unless snapping is off.
 const hand=near(z=>plane(event,z),0)
 return hand?.full?null:hand
}
// Past the end of a bench a pram or a wheelchair needs ground as high as that of the
// bench, with nothing else on it. A planter is as large as they are.
const besideFree=self=>(host,seat)=>{
 const along=Mount.seatPoint(wheels,host,seat),turn=Bearing.angle(host),at=Bearing.rot([...along,0],turn).map((n,i)=>n+host.position[i]),root=Mount.rootId(host.instanceId)
 const {version,sha256}=A.items['street_furniture.planter'],stand={...R.create('beside','street_furniture.planter',at[0],at[1],(host.rotation+90)%360,at[2],host.options.mapAngleDeg?{mapAngleDeg:host.options.mapAngleDeg}:{}),version,sha256}
 const others=scene.objects.filter(o=>o.instanceId!==self&&o.instanceId!==root&&!Mount.seated(o))
 return Math.abs((G.foundation(others,stand)?.z||0)-host.position[2])<60&&!Rules.check(others,null,stand)
}
function besideBench(entry,host){
 const [l,t,r,b]=Mount.benches[host.code].box,around=p=>Bearing.rot([...p,0],Bearing.angle(host)).map((n,i)=>n+host.position[i])
 const wall=hull([[l,t],[r,t],[r,b],[l,b]].map(around)),boxes=Rules.pieces(entry)
 // Not behind its back, where nobody would look for them.
 const seen=([x,y])=>Bearing.rot(entry.position.map((n,i)=>n+[x,y,0][i]-host.position[i]),-Bearing.angle(host))[1]>t
 const by=Spot.beside(boxes,[wall],[4000,4000],seen)
 return by&&by.some(Boolean)?{...entry,position:entry.position.map((n,i)=>i<2?Math.round(n+by[i]):n)}:entry
}
const atStop=point=>!!point&&parts.some(p=>{
 if(p.code!=='transit.bus_stop.platform'&&p.code!=='transit.bus_stop.shelter')return false
 const [w,d]=A.items[p.code].design.dimensions,[x,y]=Bearing.rot([point[0]-p.position[0],point[1]-p.position[1],0],-Bearing.angle(p))
 return Math.abs(x)<=w/2&&Math.abs(y)<=d/2
})
const seatWords=code=>({[wheels]:'벤치 옆에 나란히 있어요','people.stroller':'벤치에 앉고 유모차는 옆에 둬요','people.dog_walker':'벤치에 앉고 개는 곁에 있어요'})[code]||'벤치에 앉아요'
function snapTo(item,point,event,guide=true,targets=scene.objects){
 if(item.code.startsWith('people.')){
  const spot=benchUnder(item,point,event,targets),able=Mount.sits(item)
  const hint=text=>{
   if(!guide)return
   $('snapGuide').replaceChildren()
   Align.clear()
   tip(name(item.code)+' · '+text)
  }
  if(able&&spot&&!spot.full){hint(seatWords(item.code));return Mount.sit(item,spot.host,spot.seat)}
  item=Mount.rise(item)
  if(spot){
   const entry=besideBench(snapStreet(item,point,event,false,targets),spot.host)
   hint(item.code===wheels?'벤치 양옆이 막혀 앞에 놓아요':able?'빈자리가 없어 벤치 옆에 서요':'벤치 옆에 놓아요')
   return entry
  }
  // At a bus stop people stand and wait. Taken away from there they walk on.
  if(item.code==='people.walking'&&atStop(point)){
   const entry=snapTo(Mount.posed(item,'people.standing'),point,event,false,targets)
   hint('버스를 기다려요')
   return entry
  }
  if(item.code==='people.standing'&&!atStop(point)&&atStop((action?.old?.objects||scene.objects).find(o=>o.instanceId===item.instanceId)?.position))item=Mount.posed(item,'people.walking')
 }
 // A street in several pieces is guided as one and handed back as the piece it was.
 const line=!isStreet(item)?[]:aim?.group||(action?.mode==='move'||aim&&!aim.duplicate?piecesOf(item,action?.old.objects):[])
 if(line.length>1){
  const {lengthMm,repeat,...options}=item.options,home=line.map(o=>o.instanceId===item.instanceId?item:o),street=Runs.whole(home,item)
  const off=street.position.map((n,i)=>n-item.position[i])
  // A press for its new place is where its middle goes.
  const entry=snapStreet(street,aim?point:point.map((n,i)=>n+off[i]),event,guide,targets,line)
  const back=R.rot(off,(entry.rotation-item.rotation+360)%360)
  const {lengthMm:_,repeat:_r,...now}=entry.options
  return {...entry,position:entry.position.map((n,i)=>n-back[i]),options:{...options,...now,...(lengthMm?{lengthMm}:{}),...(repeat?{repeat}:{})}}
 }
 return snapStreet(item,point,event,guide,targets)
}
function snapStreet(item,point,event,guide,targets,line=[]){
 if(Mount.label(item.code))return snapMount(item,event,guide)
 if(takesOver(item.code))return snapSet(item,point,event,guide,targets)
 if(Overpass.supports(item))return snapBridge(item,point,event,guide,targets)
 if(Avenue.accessory(item.code)&&(pick||aim?.duplicate))return treePartAt(item,point,event,guide,targets)
 const step=snapStep(event),ground=isStreet(item)||item.code===paving?seamless(targets):targets
 const reach=clamp(24/scale,350,1500)
 const candidate={...item,position:point,options:{...item.options}}
 const face=step&&facing(candidate,targets,{reach,previous:item.rotation})
 if(face)applyFacing(candidate,face)
 else if(!item.options.directionLocked)delete candidate.options.mapRoadId
 const crossing=item.code===R.crossing
 let result=crossing
  ?crossingAt(candidate,targets,step,step?besideStreet():0,step?MOUTH:0)||{position:point,rotation:item.rotation,options:item.options,label:Snap.hasRoad(targets)?crossingHint:needsRoad}
  :item.code===ramp
  ?Curb.snap(candidate,targets.concat(item),step,curbReach(),carried()?LEASH:0)||{position:point,rotation:item.rotation,options:item.options,label:curbHint}
  :step&&item.options.site&&!candidate.options.mapAngleDeg
  ?snapLot(item,point,step,ground)
  :Snap.resolve(candidate,ground,step,clamp(16/scale,150,1200),item.code!=='road.straight'&&item.code!==paving||!aim&&action?.mode!=='move')
 if(item.code!==ramp&&!crossing){
  const joint=step&&Modules.join(candidate,ground,clamp(16/scale,180,920))
  if(joint)Object.assign(result,joint)
  if(item.options.directionLocked&&result.rotation!==candidate.rotation)
   result=Snap.resolve(candidate,[],step)
  if(step&&(item.options.buildingType||item.options.drawingKind==='building')&&!candidate.options.mapAngleDeg){
   const linked=Access.snap({...candidate,position:result.position},targets,reach)
   if(linked&&(!item.options.directionLocked||linked.rotation===candidate.rotation))Object.assign(result,linked)
  }
  if(step&&!result.label){
   const aligned=candidate.options.mapAngleDeg||Paths.supports(item.code)||face?.band||face?.position?null:Align.resolve({...candidate,outline:result.outline},lineUp(targets),step,clamp(7/scale,60,450))
   if(aligned)Object.assign(result,aligned)
   else if(face){
    Object.assign(result,face)
    if(face.band){
     const v=face.rotation%180?0:1,h=Snap.size(candidate)[v]/2,[lo,hi]=face.band
     if(hi-lo>=2*h)result.position[v]=clamp(result.position[v],lo+h,hi-h)
     for(const end of result.guide)end[v]=result.position[v]
    }
   }
  }
  if(item.code==='road.straight'&&!candidate.options.mapAngleDeg&&(aim||action?.mode==='move'))result=dockStreet(item,result,ground,step,line)
  // The edges of a street and of a sidewalk lie on whole decimetres, so that the
  // rest of what is cut there later does. Beside a neighbour that one counts.
  if(step&&!result.label&&(item.code==='road.straight'||item.code===paving)&&!candidate.options.mapAngleDeg){
   const half=Snap.size({...item,rotation:result.rotation}).map(n=>n/2),{fixed}=result
   result={...result,position:result.position.map((n,i)=>i<2&&!fixed?.[i]?Math.round((n-half[i])/100)*100+half[i]:n)}
  }
 }
 const treeReach=clamp(18/scale,240,750)
 const basePart=step&&Avenue.bases(candidate,targets,treeReach)[0]
 if(basePart)result={...result,position:[...basePart.position],targetId:basePart.instanceId,label:'나무와 함께 배치'}
 const mount=step&&Avenue.installation(candidate,targets,treeReach)
 if(mount){
  result={...result,position:[...mount.tree.position],targetId:mount.tree.instanceId,
   label:mount.included?'이미 포함된 부품 · 나무 선택':'나무에 연결'}
 }
 const hill=step&&Hills.supports(item)&&Hills.beside({...item,position:result.position,rotation:result.rotation},targets)
 if(hill)result={position:hill,rotation:result.rotation,options:result.options,label:JOINS}
 const edge=step?brinks({...item,position:result.position,rotation:result.rotation,options:result.options},point[2]):null
 const back=edge&&Spot.beside(edge.boxes,edge.walls,edge.limit)
 if(back?.some(Boolean))result={position:result.position.map((n,i)=>i<2?n+back[i]:n),rotation:result.rotation,options:result.options,label:'대지 가장자리에 맞춤'}
 const entry={...item,position:result.position,rotation:result.rotation,options:result.options}
 if(Avenue.isTree(item.code))entry.position=entry.position.map(Math.round)
 entry.position=Streams.ashore(targets,entry)||entry.position
 const s=updateHeight(entry)
 if(guide){
  if(pick&&hasAutoDirection(item)){
   lastFacing={rotation:entry.rotation,mapAngleDeg:entry.options.mapAngleDeg}
   if($('poseAngle'))$('poseAngle').textContent=(item.options.directionLocked?'배치 방향 ':step?'자동 ':'방향 ')+Bearing.angle(entry)+'°'
   if($('mapBearing')&&document.activeElement!==$('mapBearing'))$('mapBearing').value=Bearing.angle(entry)
  }
  $('snapGuide').innerHTML=Modules.outline(entry,project,scene.view,scale)
  // A crossing lies on its street and a guard belongs to its tree.
  const bond=!!(mount||basePart||result.targetId&&item.code===Avenue.guard),host=!!result.targetId&&Snap.isCrossing(item.code)
  Align.show({...result,bond,host,except:carrying(s).map(o=>o.instanceId)},project,scene.view,scale)
  if(s&&$('supportInfo'))$('supportInfo').textContent=s.label+' · 바닥 높이 '+Words.size(s.z)
  const onGrid=step&&entry.position.slice(0,2).some(n=>n%step===0)
  const message=result.label||result.note||(s?s.label+' 위':onGrid?Words.size(step)+' 격자에 맞춤':'자유롭게 놓기')
  if(pick==='road.straight'&&!aim)tip((result.label?result.label+' · ':'')+roadTip())
  else if(Modules.supports(item.code))tip(Modules.label(item.code,item.options.repeat)+' · '+(result.label||'끌어서 이어 놓기'))
  else tip((draft.site||item.options.site?'대지':name(item.code))+' · '+message)
 }
 return entry
}
// A bridge with another width, a lift or its stairs to the other side. Small things
// that stand there make room, as they do for a new one.
function rebuild(item,options,done){
 const next=Overpass.adapt({...item,options},scene.objects,scene.mapShapes),plan=carryTo(next,linked(item,scene.objects),scene.objects)
 if(applyEdit(item,next,plan))tip(roomDone(plan,'')||options.lift&&!item.options.lift&&Overpass.missing(obj(),scene.objects,scene.mapShapes)||done)
 inspect()
}
// A footbridge stands across the nearest straight piece of a street.
function snapBridge(item,point,event,guide,targets){
 const result=Overpass.fit({...item,position:point},targets,snapStep(event),clamp(60/scale,4000,9000),15000,scene.mapShapes)||
  {position:point,rotation:item.rotation,options:item.options,label:Overpass.hint(targets,scene.mapShapes)}
 if(guide){
  $('snapGuide').replaceChildren()
  Align.show(result,project,scene.view,scale)
  tip(name(item.code)+' · '+result.label)
 }
 return {...item,position:result.position,rotation:result.rotation,options:result.options}
}
// A junction set lines up with the streets that are already there, or meets the
// edge of whatever is beside it. `wall` kept it from the spot under the hand.
// `home` counts the directions in which streets hold it.
let wall=null,home=0
const homeNote=how=>(home>1?'교차로':'차도')+'에 맞춤 · 더 '+how+' 옮겨져요'
const homeDone=how=>(home>1?'교차로':'차도')+'에 맞는 자리라 그대로 두었어요. 더 멀리 '+how+' 옮겨져요.'
function snapSet(item,point,event,guide,targets){
 const step=snapStep(event),origin=action?.mode==='move'?action.origin:aim&&!aim.duplicate?aim.origin:null
 // The preview of a new set is already part of the scene.
 if(action?.mode==='set')targets=action.old.objects
 const there=pick&&Streams.supports(item)&&targets.find(o=>Streams.supports(o)&&Streams.contains(o,point))
 if(there)return {...item,position:point,issue:{o:there,existing:there.instanceId}}
 if(pick&&Streams.supports(item))item={...item,rotation:Streams.facing(item.rotation,Bearing.camera(scene.view))}
 const {entry,lines,issue,aside}=Streams.supports(item)?Streams.snap(targets,{...item,position:point},{reach:waterReach(event)}):
  Sets.snap(targets,{...item,position:Snap.gridPoint(point,step)},{origin,snap:step>0})
 wall=aside||null
 home=Streams.supports(item)?0:new Set(lines?.map(([a,b])=>a[0]===b[0])).size
 if(guide){
  $('snapGuide').replaceChildren()
  Align.show(lines?.length?{lines}:null,project,scene.view,scale)
 }
 return issue?{...entry,issue}:entry
}
const waterReach=e=>snapStep(e)?clamp(16/scale,150,1200):0
function setOutline(item,invalid){
 const rings=Ring.is(item)?[Ring.outline(item)]:(Sets.is(item.code)?Sets.boxes(item):[Rules.bounds(item)]).map(([l,t,r,b])=>[[l,t],[r,t],[r,b],[l,b]])
 return rings.map(ring=>'<polygon points="'+ring.map(([x,y])=>project([x,y,item.position[2]],scene.view).join(',')).join(' ')+
  '" stroke="'+(invalid?'#e03238':'#097569')+'" fill="'+(invalid?'#e03238':'#097569')+'" fill-opacity=".1" stroke-width="'+2/scale+'" stroke-dasharray="'+6/scale+' '+3/scale+'"/>').join('')
}
const markLost=plan=>(plan.cleared||[]).map(o=>footprint(o,true)).join('')
// What the set replaces, in a few words for the pointer.
function setNote({fitted,slabs,cleared,shifted,ended,hills,gone}){
 return [fitted?'차도에 맞춤':'',hills?'산을 갈라 지나가요':gone?'산 지움':'',ended?'차도는 물가에서 끝나요':'',cleared?.length?takenPlace(cleared)+' 지움':slabs?'겹친 보도 정리':'',shifted?.length?movedNote(shifted):'',wall?Rules.nameOf(wall)+' 옆으로 비켜 놓아요':''].filter(Boolean).join(' · ')
}
function setDone(code,{streets,slabs,cleared,shifted,ended,hills,gone},done){
 const lost=cleared.length?takenPlace(cleared):'',cut=[streets?'차도':'',slabs?'보도':''].filter(Boolean).join('와 ')
 if(lost)return '겹친 '+objectOf(lost)+' 지웠어요. 실행 취소로 되돌릴 수 있어요.'
 if(ended)return '차도는 물가에서 끝냈어요. 건너편까지 이어 그리면 다리가 돼요.'
 if(gone&&!hills)return Rules.josa(name(code),'가','이')+' 덮은 산은 지웠어요. 실행 취소로 되돌릴 수 있어요.'
 if(hills&&!wall)return Streams.supports(code)?'산을 갈라 물길을 냈어요. 하천을 지우면 산이 다시 이어져요.':'산을 갈라 '+Rules.josa(name(code),'를','을')+' 놓았어요. 지우면 산이 다시 이어져요.'
 if(shifted.length&&Sets.is(code))return '차도에 맞춰 놓고 '+movedDone(shifted,'옆으로')
 if(wall)return (cut?Rules.nameOf(wall)+' 옆에 놓고, 겹친 '+objectOf(cut)+' 정리했어요. ':Rules.josa(Rules.nameOf(wall),'와','과')+' 겹치지 않게 옆에 놓았어요. ')+
  (done?'실행 취소로 되돌릴 수 있어요.':'이어서 놓거나 완료를 누르세요.')
 if(Sets.loose(code)&&!done)return (streets?'차도에 갈래를 이었어요':Rules.josa(name(code),'를','을')+' 놓았어요')+'. 완료를 누르면 갈래마다 길이와 폭을 바꿀 수 있어요.'
 if(cut)return Rules.josa(name(code),'가','이')+' 겹친 '+cut+'의 자리를 대신해요.'+(done?'':' 이어서 놓거나 완료를 누르세요.')
 return done||Rules.josa(name(code),'를','을')+' 놓았어요. '+(Streams.supports(code)?'차도를 건너편까지 그리면 다리가 돼요.':'이어서 놓거나 완료를 누르세요.')
}
// The crossings that a wider corner sends outwards, for the pointer and once it is done.
const slidNote=({slid},message)=>slid?.length?[message,movedNote(slid)].filter(Boolean).join(' · '):message
function slidDone({slid},others=[]){
 if(!slid?.length)return ''
 const rest=others.filter(o=>o.code!==R.crossing)
 return ' 횡단보도는 모퉁이 밖으로 옮겼'+(rest.length?'고, 옆의 '+takenPlace(rest)+'도 함께 맞췄어요.':'어요.')
}
// A wider street pushes back what stands at its kerb.
const pushed=({changes,slid})=>{
 if(slid?.length)return slidDone({slid}).trim()+' 실행 취소로 되돌릴 수 있어요.'
 const what=changes.some(isPlot)?'대지':changes.some(Rules.isBuilding)?'건물':''
 return what&&'옆 '+what+'도 함께 옮겼어요. 실행 취소로 되돌릴 수 있어요.'
}
// The same for what is moved, while it is in the hand and once it is there. If it
// did not get as far as the hand, that is said as well.
const roomNote=({cleared=[],slabs=0,shifted=[],grown,streets,note})=>(said=>said&&note===ASIDE?note+' · '+said:said)([cleared.length?takenPlace(cleared)+' 지움':slabs?'겹친 보도 잘라냄':'',
 shifted.length?movedNote(shifted.map(p=>p[1])):'',grown?'옆 대지 넓힘':'',streets?'이어진 차도도 맞춤':''].filter(Boolean).join(' · '))
const roomDone=({cleared=[],slabs=0,shifted=[],grown,streets,note,changes},how)=>{
 const by=note===ASIDE?'빈자리로 옮기면서 ':'옮기면서 ',beside=note===ASIDE?'겹치지 않게 '+by:''
 return cleared.length?(how??by)+'겹친 '+objectOf(takenPlace(cleared))+' 지웠어요. 실행 취소로 되돌릴 수 있어요.':
  slabs?by+'겹친 보도는 그만큼 잘라냈어요. 실행 취소로 되돌릴 수 있어요.':shifted.length?by+'겹친 '+Rules.josa(movedNames(shifted.map(p=>p[1])),'는','은')+' 옆으로 비켜 놓았어요.':
  grown?beside+(how===''&&changes?.some(Rules.isBuilding)?'옆 건물을 옮기고 ':'차도 옆 ')+'대지를 그만큼 넓혔어요. 실행 취소로 되돌릴 수 있어요.':
  streets?beside+'이어진 차도의 길이도 함께 맞췄어요. 실행 취소로 되돌릴 수 있어요.':''
}
// Pressing shows the set in place, dragging moves it and releasing keeps it.
function startSet(e){
 action.mode='set'
 action.setId=freshId()
 action.from=plane(e)
 workspace.classList.add('manipulating')
 paintSet(e)
}
function paintSet(e){
 const {old}=action,again=!action.moved&&obj(tappedAgain(e)),{version,sha256}=A.items[pick]
 const entry=again?{...clone(again),issue:{o:again,existing:again.instanceId}}:drawnStream(e)||underPointer(e)
 const key=JSON.stringify([entry.position,entry.rotation,entry.options,!entry.issue])
 if(key!==action.planKey){
  action.planKey=key
  const plan=action.setPlan=setAt(old.objects,{...entry,instanceId:action.setId,version,sha256})
  action.changed=!plan.message
  action.last=action.changed?plan.entry:null
  scene.objects=action.changed?plan.objects:old.objects
  render()
  foretell()
 }
 const {setPlan:plan}=action,blocked=!!plan.message&&!plan.existing
 $('snapGuide').innerHTML=plan.message?setOutline(entry,blocked):markLost(plan)
 obstacle(blocked?plan:null)
 const size=Streams.supports(pick)?name(pick)+' '+Words.size(Sizes.of(pick,entry.options).widthMm):''
 readout(e,blocked?'놓으면 취소돼요':plan.message||hideNote(action.hides,[size,setNote(plan)].filter(Boolean).join(' · ')||name(pick)),blocked)
}
// A stream is drawn like a street. A hand that hardly moves places a whole one.
function drawnStream(e){
 const to=plane(e),{from,old}=action
 if(!Streams.supports(pick)||Math.max(...[0,1].map(i=>Math.abs(to[i]-from[i])))<3000)return null
 const {entry,lines,issue,aside}=Streams.stretch(old.objects,R.create(action.setId,pick,0,0,turn,0,{...draft}),from,to,{reach:waterReach(e),eye:Bearing.camera(scene.view)})
 wall=aside||null
 Align.show(lines.length?{lines}:null,project,scene.view,scale)
 return issue?{...entry,issue}:entry
}
function finishSet(e){
 paintSet(e)
 const {setPlan:plan,old,changed}=action
 if(changed){
  keepTap(e)
  checkpoint(old)
  render()
  // The first one on an empty page is seen as a whole. The view moves for that only
  // if it does not fit in, so that the next press lands where the hand aims.
  if(scene.objects.length===1)reveal(bounds(parts))
  tip(moveDone(signalPosts(old.objects),setDone(pick,plan)))
 }
 endGesture()
 if(plan.existing)reopen(plan.existing,e)
}
function setAt(objects,entry){
 if(entry.issue)return setIssue(entry.issue)
 return objects.length>=3000?{message:'한 장면에는 물체를 3,000개까지 놓을 수 있어요.'}:planSet(objects,entry)
}
// Before the press: the set as it would land, and in red what it would replace.
let hoverPlan={}
function hoverSet(e){
 const entry=underPointer(e),key=JSON.stringify([entry.position,entry.rotation,entry.options,!entry.issue,scene.view])
 if(key!==hoverPlan.key||hoverPlan.objects!==scene.objects||!$('ghost').firstChild){
  const plan=setAt(scene.objects,entry)
  hoverPlan={key,plan,objects:scene.objects,hides:!plan.message&&losesPosts(signalPosts(),plan.objects)}
  hold(plan.message?plan.existing?'':held(entry):compose(arrange(plan.entries||[plan.entry],scene.view,false,plan.objects.filter(o=>!(plan.entries||[plan.entry]).some(q=>q.instanceId===o.instanceId)))))
 }
 const {plan}=hoverPlan
 $('snapGuide').innerHTML=!plan.message?markLost(plan):plan.existing?'':setOutline(entry,true)
 obstacle(plan.existing?null:plan.message?plan:null)
 tip(plan.message||name(pick)+' · '+(setNote(plan)||(Streams.supports(pick)?Streams.guide:'누르면 여기에 놓여요.')))
 hoverHides(hoverPlan.hides)
}
// Pressing the same thing on the same spot opens the one that is there.
function reopen(id,e){
 setTool('pointer')
 selected=id
 junctionRef=pickIntersection(e,obj())
 render();inspect()
 tip(selectionHint(obj()))
}
// On a map: the house that is seen under the hand, or the building of one's own.
// A tree or a lamp in front of it does not hide it, but a raised lot does.
function houseAt(e){
 if(!scene.mapShapes?.length)return null
 for(const el of document.elementsFromPoint(e.clientX,e.clientY)){
  const node=el.closest('#draw .unit,#draw .mapUnit'),part=node&&parts.find(p=>p.instanceId===node.atlasPart)
  if(part?.mapIndex!=null){if(part.shape.kind==='building')return part.shape}
  else if(part?.raised)return null
  else if(part&&Rules.isBuilding(obj(part.owner)))return obj(part.owner)
 }
 return null
}
// A building in the hand is meant for that house, so it does not step off it. The
// ground under the pointer lies behind the house, as far as that one is high.
let house=null
const onHouse=()=>pick||aim?house:null
const stays=entry=>!onHouse()||hides(entry).includes(house)
const OFF='그 건물 자리에는 들어가지 않아요. 조금 옮겨 놓아 주세요.'
function ontoHouse(item,e){
 const seen=Rules.isBuilding(item)&&!Hills.supports(item)&&houseAt(e)
 house=seen&&seen.kind?seen:null
 if(!house)return null
 const [l,t,r,b]=Rules.bounds(item)
 return [...AtlasMapRoom.onto(house,plane(e,AtlasMapArt.height(house)),plane(e),Math.max(r-l,b-t)),0]
}
const ASIDE='빈자리로 비켜 놓아요',SHRUNK='빈자리에 맞춰 줄였어요'
let aside=false
function underPointer(e,stroke=false){
 aside=false;house=null
 const candidate=R.create(prospectiveId(),pick,0,0,turn,0,{...draft})
 if(Mount.label(pick))return snapMount(candidate,e,true)
 const spot=ontoHouse(candidate,e)
 if(spot)return snapTo(candidate,spot,e)
 let point=plane(e)
 // The first floor in sight: the deck of a bridge, or a raised lot.
 const seen=sight(candidate,z=>plane(e,z)),deck=Levels.pick(scene.objects,pick,z=>plane(e,z))
 if(deck&&!(seen?.[2]>deck[2]))return snapTo({...candidate,options:{...candidate.options,directionLocked:true}},deck,e)
 const low=!seen&&beneath(candidate,e)
 if(seen||low)point=seen||low
 else if(G.mounted(pick)){
  // Invert the projection on the surface under the pointer rather than a fixed Z plane.
  for(let i=0;i<4;i++){
   const z=surfaceAt(G.surface(scene.objects,point),point).z+(draft.liftMm||0)
   if(point[2]===z)break
   point=plane(e,z)
  }
 }
 const entry=snapTo(candidate,point,e)
 // A street continues at the width of its neighbour unless one was chosen.
 if(pick==='road.straight'&&draft.roadWidthMm)entry.options.roadWidthMm=draft.roadWidthMm
 if(Spot.single(pick))return stroke?entry:singleAt(entry,e,low)
 if(Hills.supports(pick))return hillAt(entry)
 if(Overpass.supports(pick)){
  const {cleared}=giveWay(entry)
  if(!cleared.length)return entry
  tip(name(pick)+' · '+takenPlace(cleared)+' 지움')
  return {...entry,cleared}
 }
 return Rules.loose(entry)&&pick!==Rows.bike||pick.startsWith('people.')||drawing(pick)&&Rules.isBuilding(entry)?looseAt(entry):entry
}
const toStreet=code=>code===R.crossing||Overpass.supports(code)
const isStroke=code=>code===paving||code==='road.straight'
// A tile of a mountain goes on from the one next to it, or beside what is in its way.
function hillAt(entry){
 const plan=stepAside(entry,next=>{
  const {issue,cleared}=giveWay(next)
  return issue||{changes:[cleared.length?{...next,cleared}:next]}
 }),spot=plan.changes?.[0]||entry
 aside=!!plan.note&&!grows(spot)
 if(spot.cleared)tip(name(pick)+' · '+takenPlace(spot.cleared)+' 지움')
 else if(plan.note)tip(name(pick)+' · '+(aside?plan.note:JOINS))
 return spot
}
// A mountain is no barrier: a street that ends in front of it can go on through it.
const blocks=item=>{
 const box=Rules.bounds(item)
 return Hills.supports(item)&&scene.objects.some(o=>{
  if(o.code!=='road.straight'||o.options.mapAngleDeg)return false
  const b=Rules.bounds(o),i=o.rotation%180?1:0,j=1-i
  return Math.min(b[j+2],box[j+2])-Math.max(b[j],box[j])>1000&&Math.min(Math.abs(b[i+2]-box[i]),Math.abs(box[i+2]-b[i]))<=600
 })
}
const JOINS='옆 산에 이어 붙여요'
const grows=item=>Hills.groups(scene.objects.filter(o=>o.instanceId!==item.instanceId).concat(item)).some(g=>g.length>1&&g.some(p=>p.o===item))
// A single piece of ground that is not drawn as a stroke. Pressing an alley or
// an island opens it. An island goes on a street if there is one within reach.
function singleAt(entry,e,low){
 // The brushes for streets and sidewalks look after themselves.
 if(pick===paving?!(draft.repeat>1)||draft.site:roadBrush())return pick===paving?entry:streetPiece(entry,e)
 const inside=([x,y])=>o=>Rules.pieces(o).some(([l,t,r,b])=>x>=l&&x<=r&&y>=t&&y<=b)
 const there=!isStroke(pick)&&scene.objects.filter(o=>o.code===pick).find(inside(low||plane(e,entry.position[2])))
 if(there)return {...entry,there:there.instanceId}
 const fits=next=>{
  const {issue,cleared}=giveWay(next),wrong=issue||covered(next)
  return wrong||{changes:[cleared.length?{...next,cleared}:next]}
 }
 const streets=isStroke(pick)||!isle(pick)?[]:scene.objects.filter(o=>o.code==='road.straight'||Sets.is(o.code))
 // From the top of a raised lot it does not go far.
 const near=low&&isle(pick)?[[entry],scene.objects,3000]:[]
 let plan=streets.length&&stepAside(entry,next=>samePose(next,entry)||streets.some(inside(next.position))?fits(next):{message:'차도 위가 아니에요.'},...near)
 if(!plan?.changes)plan=stepAside(entry,fits,...near)
 const spot=plan.changes?.[0]||entry,said=[plan.note,spot.cleared&&takenPlace(spot.cleared)+' 지움'].filter(Boolean)
 if(said.length)tip(name(pick)+' · '+said.join(' · '))
 aside=!!plan.note
 return spot
}
const roadBrush=()=>pick==='road.straight'&&(!draft.directionLocked||!scene.mapShapes?.length)
// One piece of street without a stroke never lies across another one. It carries
// that one on, or it goes right beside it.
let joint=null
function streetPiece(entry,e){
 const step=snapStep(e),streets=scene.objects.filter(o=>o.code==='road.straight'&&!o.options.mapAngleDeg)
 const walls=Spot.taken(scene.objects.filter(o=>o.code!=='road.straight'),entry)
 const spots=Roads.place(entry,streets.concat(Sets.streets(scene.objects)),{walls,step:step||100,fixed:!!draft.directionLocked,...(step?{}:{near:0})})
 const spot=spots.find(({item})=>!firm(Rules.check(scene.objects,null,item)))
 joint=spot?.kind||null
 return spot?spot.item:entry
}
// Trees, crossings and sidewalks give way to a new street. All else stays.
function firm(issue){
 const thing=issue?.blockerId&&obj(issue.blockerId)
 return !!issue&&(!thing||Rules.isBuilding(thing)||thing.code.startsWith('road.'))
}
const jointTip={
 on:'누르면 차도 끝에 이어 놓아요. 끌면 계속 그려져요.',
 beside:'누르면 차도 바로 옆에 붙여 놓아요. 끌면 이어서 그려져요.',
 away:'누르면 차도 바로 옆에 붙여 놓아요. 끌면 이 차도에서 길이 갈라져요.',
 branch:'누르면 이 자리에서 길이 갈라져요. 끌면 더 길게 그려져요.'
}
let roadPress={}
// What a press here would lay, with all that makes room for it. The brush itself says so.
function pressRoad(e,first,tap){
 const held=action,joined=joint
 try{
  action={old:scene}
  strokeFrom(e,clone(first),clone(tap))
  const {issue,proposal,cleared,shifted,sliced}=Roads.fit(action.stroke,testRoads)
  return issue?{}:{hides:losesPosts(signalPosts(),proposal),
   note:cleared.length?takenPlace(cleared)+' 지움':shifted.length?movedNote(shifted):sliced.length?'겹친 보도 잘라냄':''}
 }finally{action=held;joint=joined}
}
function hoverRoad(e){
 const first=underPointer(e,true),entry=streetPiece(first,e),key=JSON.stringify([entry,scene.view]),issue=placementIssue(entry)
 if(key!==lastGhost||!$('ghost').firstChild){
  hold(compose(arrange([entry],scene.view)));lastGhost=key
  roadPress=firm(issue)?{}:pressRoad(e,first,entry)
 }
 obstacle(firm(issue)?issue:null)
 const p=joint==='beside'&&plane(e),on=p&&scene.objects.some(o=>o.code==='road.straight'&&AtlasMapShapes.contains(Rules.footprint(o),p))
 if(joint)tip(jointTip[on?'away':joint])
 hoverHides(roadPress.hides,roadPress.note)
}
// A second press on the spot of the last one opens what stands there. Snapping
// would otherwise move a fresh copy out of the way of the first. After a tall
// building the view may have moved between the two taps of a double click.
let lastTap=null
function keepTap(e){
 lastTap=action.moved||action.dragged?null:{code:pick,id:action.last.instanceId,at:plane(e),screen:[e.clientX,e.clientY],time:performance.now()}
}
function tappedAgain(e){
 if(lastTap?.code!==pick||!obj(lastTap.id))return null
 const b=canvas.getBoundingClientRect(),[x,y]=project(lastTap.at,scene.view),near=e.pointerType==='touch'?16:8
 const off=(x,y)=>Math.hypot(x-e.clientX,y-e.clientY)<=near
 return off(b.left+offset[0]+x*scale,b.top+offset[1]+y*scale)||performance.now()-lastTap.time<700&&off(...lastTap.screen)?lastTap.id:null
}
// What of an imported map something would lie on. Its streets and houses are no
// objects of the scene, so the rules for those do not see them. An own building
// or a landmark cannot get smaller. It may stand where houses are, and a landmark
// across a street as well, but `crowded` tells when it had better step aside.
const crowded=(entry,before)=>AtlasMapRoom.issue(scene.mapShapes,entry,{before,objects:scene.objects})
const fixedSize=o=>Rules.isBuilding(o)&&!o.options.buildingType
const onMap=(entry,before,by)=>AtlasMapRoom.issue(scene.mapShapes,entry,{before,objects:scene.objects,...by,passes:AtlasMapRoom.passes(entry)})||
 !before&&Rules.gateIssue(scene.objects,[entry],scene.mapShapes)||null
// Repeated taps on a fixture should reopen it. Floor brushes and building
// footprints have their own collision rules and drag behaviour.
function placementIssue(entry,copy=false){
 if(entry.there)return {existing:entry.there,message:Rules.josa(name(entry.code),'가','이')+' 이미 있어요. 누르면 선택해요.'}
 if(entry.code===ramp&&!Curb.valid(scene.objects,entry))return {message:curbHint}
 const invalid=crossingIssue(entry,scene.objects)||mountIssue(entry)||covered(entry)
 if(!copy&&invalid?.crossing&&invalid.blockerId){
  const [l,t,r,b]=Rules.bounds(obj(invalid.blockerId)),[x,y]=entry.position
  if(x>=l&&x<=r&&y>=t&&y<=b)
   return {...invalid,existing:invalid.blockerId,message:Rules.josa(Rules.nameOf(obj(invalid.blockerId)),'가','이')+' 이미 있어요. 누르면 선택해요.'}
 }
 if(invalid)return invalid
 // A row may start on a piece that is already there and go on from it.
 if(!copy&&Rows.supports(entry.code)&&!(entry.options.repeat>1)){
  const {issue,existing}=Rows.plan(scene.objects,entry,undefined,undefined,undefined,item=>onMap(item))
  return existing?{existing,message:Rules.josa(name(entry.code),'가','이')+' 이미 있어요. 누르면 선택해요.'}:issue
 }
 const {code,position:[x,y,z]}=entry
 if(code===R.crossing||code===ramp||entry.options.buildingType){
  const issue=Mount.surfaceIssue(scene.objects.concat(entry))
  if(issue)return issue
 }
 const mount=Avenue.installation(entry,scene.objects)
 if(Avenue.accessory(code)&&(entry.blockedMount||!mount||mount.tree.position[2]!==z))return {message:treeHint}
 if(mount?.included&&mount.tree.position[2]===z&&!entry.options.liftMm)return {existing:mount.tree.instanceId,message:'나무에 이미 달려 있어요. 누르면 나무를 선택해요.'}
 // Only a street, a sidewalk or a building may begin on the very same spot.
 if(copy||!isStroke(code)&&!entry.options.buildingType){
  for(const o of scene.objects){
   if(o.code!==code)continue
   const [a,b,h]=o.position
   const samePlant=(Avenue.isTree(code)||Avenue.accessory(code))&&Math.hypot(x-a,y-b)<=clamp(6/scale,50,400)
   if((samePlant||x===a&&y===b)&&(z===h||code==='transit.bus_stop.assembly'||code==='kit.metro'))
    return {existing:o.instanceId,blockerId:o.instanceId,message:Rules.josa(name(code),'가','이')+' 이미 있어요. '+(copy?'다른 곳을 눌러 주세요.':'누르면 선택해요.')}
   if(copy&&P.components(code)&&z===h){
    const [l,t,r,d]=Rules.bounds(o),[u,v,w,f]=Rules.bounds(entry)
    if(l<w&&r>u&&t<f&&d>v)return {blockerId:o.instanceId,message:Rules.josa(name(code),'와','과')+' 겹쳐요. 조금 떨어뜨려 주세요.'}
   }
  }
 }
 if(copy||entry.options.repeat>1){
  const occupied=Modules.conflict(entry,scene.objects)
  if(occupied)return occupied
 }
 const gone=new Set((entry.cleared||[]).map(o=>o.instanceId))
 return Rules.check(gone.size?scene.objects.filter(o=>!gone.has(o.instanceId)):scene.objects,null,entry)||onMap(entry)
}
function looseAt(entry){
 if(entry.options.mount)return entry
 const plan=makeWay(entry,next=>placementIssue(next)||{changes:[next]})
 if(plan.note){
  Align.clear()
  tip(name(pick)+' · '+plan.note)
 }
 aside=!!plan.note
 return plan.changes?.[0]||entry
}
// Streets and sidewalks have joints of their own. Any other single piece of
// ground goes beside what is in its way.
const piecemeal=item=>Spot.single(item.code)&&item.code!==paving&&item.code!=='road.straight'
// Buildings and loose things take what is mounted on them along when they step aside.
const standsAlone=item=>Rules.isBuilding(item)||Rules.loose(item)||piecemeal(item)
// Where something that is put down or moved onto a taken spot comes to stand. A
// tree or a bench does not push a building around, it only says that it is there.
function makeWay(entry,plan){
 if(piecemeal(entry))return stepAside(entry,next=>{updateHeight(next);return plan(next)})
 if(!Rules.isBuilding(entry))return besideThings(entry,plan)
 const first=plan(entry),thing=first.message&&!first.existing&&obj(first.blockerId)
 if(!first.message&&fixedSize(entry))return offHouses(entry,plan,first)
 if(!first.outline&&(!thing||!Spot.taken([thing],entry).length))return first
 if(scene.mapShapes?.length)return onHouse()&&besideMap(entry,next=>stays(next)?plan(next):{message:OFF},first,6000)||besideMap(entry,plan,first,6000)||first
 const spot=stepAside(entry,next=>{updateHeight(next);return plan(next)})
 // Across the street it turns around. A quarter turn would change its size.
 const at=spot.note&&spot.changes.find(o=>o.instanceId===entry.instanceId),turned=at&&faceStreet(at)
 const better=turned&&(turned.rotation-at.rotation)%180===0&&plan(turned)
 return better&&!better.message?{...better,note:spot.note}:spot
}
// The houses of the map that are hidden while a building stands there. The preview
// marks them, and a drag shows it as it goes.
function hides(entry){
 if(!scene.mapShapes?.length||!Rules.isBuilding(entry))return []
 const gone=AtlasMapRoom.replaced(scene.mapShapes,scene.objects.filter(o=>o.instanceId!==entry.instanceId))
 return [...AtlasMapRoom.replaced(scene.mapShapes,[entry])].filter(s=>!gone.has(s))
}
const markHidden=entry=>hides(entry).map(s=>ringOutline(s.points)).join('')
const hidNote=entry=>(n=>n&&'지도 건물 '+n+'동 숨김')(hides(entry).length)
// Those that were still to be seen before an edit.
function hidNew(entry,before){
 const had=before?hides(before):[]
 return hides(entry).filter(s=>!had.includes(s))
}
const hidDone=entry=>(n=>n&&'그 자리의 지도 건물 '+n+'동은 숨겼어요. 옮기면 다시 보여요.')(hides(entry).length)
// What cannot get smaller stands beside the houses and streets of a map if there
// is room next to the hand. Otherwise it stays, and the houses make room.
function offHouses(entry,plan,first){
 const issue=crowded(entry)
 return issue&&besideMap(entry,next=>{
  const found=plan(next)
  return found.message||found.issue?found:stays(next)?crowded(next)||found:{message:OFF}
 },issue,6000,landmark(entry.code)?6000:3000)||first
}
// A bench, a tree, a car or a kit that would stand in something else goes right
// beside it, as long as that is still at hand. `plan` has the last word on every
// place. Without one the first answer names what is in the way.
function besideThings(entry,plan){
 const first=plan(entry)
 if(!first.message||first.existing||!Rules.loose(entry))return first
 // A car that was put on a sidewalk goes to the lane beside it, if there is one.
 const parked=Rules.motor(entry)&&obj(first.blockerId)?.code===paving&&toLane(entry),there=parked&&besideThings(parked,plan)
 if(there&&!there.message)return {...there,note:ASIDE}
 // A second fence right behind the first one is of no use.
 if(Rows.supports(entry.code)&&obj(first.blockerId)?.code===entry.code)return first
 // On a street a car stays in its lane.
 const kerb=Rules.motor(entry)&&!!obj(first.blockerId)&&!Rules.traffic(obj(first.blockerId))
 const lane=!kerb&&Rules.traffic(entry)&&(!!entry.options.mapRoadId||scene.objects.some(o=>/^road\.(straight|alley|intersection)/.test(o.code)&&Rules.occupied(o,Rules.bounds(entry))>1))
 const kept=entry.options.mapAngleDeg?[]:keptOn(entry)
 const {boxes,walls}=Spot.around(scene.objects,entry,lane)
 walls.push(...kept)
 if(!boxes.some(b=>walls.some(w=>Spot.meets(b,w))))return first.outline&&besideMap(entry,plan,first,3000)||first
 // Behind a building nobody would see it, so there it only comes forward. What
 // is turned in its place may already stand there.
 const house=obj(first.blockerId),hidden=!turns()&&!!house&&Rules.isBuilding(house)
 const look=(crowns,ground)=>{
  const {boxes,walls,limit,back}=Spot.around(scene.objects,entry,lane,crowns)
  let found
  const step=Spot.beside(boxes,walls.concat(kept),limit,by=>{
   const [x,y]=back(by)
   if(hidden&&flatProject([x,y,0],scene.view)[1]<=0)return false
   const next={...entry,options:{...entry.options},position:[Math.round(entry.position[0]+x),Math.round(entry.position[1]+y),entry.position[2]]}
   const on=carrying(updateHeight(next))[0]?.instanceId
   if(ground&&!ground(on))return false
   found=plan(next)
   if(!found.message)found={...found,carrierId:on}
   return !found.message
  })
  return step&&found
 }
 // A tree goes on along the same ground until its leaves are clear of the next tree.
 // Where that ground is too short it only keeps its foot free.
 const near=look(false)
 const found=near&&Avenue.isTree(entry.code)&&look(true,on=>on===near.carrierId)||near
 return found?{...found,note:ASIDE}:!lane&&besideMap(entry,plan,first,3000)||first
}
// The nearest place in a street for a car, turned the way that lane goes.
function toLane(entry){
 const [x,y]=entry.position
 const near=scene.objects.filter(o=>(o.code==='road.straight'||o.code==='road.alley')&&!o.options.mapAngleDeg).map(o=>{
  const box=Rules.bounds(o)
  return {box,gap:Math.hypot(Math.max(box[0]-x,0,x-box[2]),Math.max(box[1]-y,0,y-box[3]))}
 }).filter(o=>o.gap>0&&o.gap<=6000).sort((a,b)=>a.gap-b.gap)[0]
 if(!near)return null
 const next={...entry,options:{...entry.options},position:[...entry.position]},{box}=near
 const into=room=>[0,1].forEach(i=>{next.position[i]=box[i+2]-box[i]>2*room[i]?clamp(next.position[i],box[i]+room[i],box[i+2]-room[i]):(box[i]+box[i+2])/2})
 into([1500,1500])
 const face=snap&&facing(next,scene.objects,{previous:entry.rotation})
 if(face)applyFacing(next,face)
 const [l,t,r,b]=Rules.bounds(next)
 into([(r-l)/2+300,(b-t)/2+300])
 next.position=next.position.map(Math.round)
 updateHeight(next)
 return next
}
// On an imported map nothing lies square, so the way out runs along the edges of
// what is in the way. The front of the thing then turns to the kerb it has come
// to. That can take another step, so it is looked for once more from the hand.
function besideMap(entry,plan,first,reach,most){
 if(!scene.mapShapes?.length)return null
 const [x0,y0]=entry.position,whole=Rules.isBuilding(entry)||Spot.single(entry.code)
 const others=scene.objects.map(Overpass.among(scene.objects)).flatMap(o=>whole?Spot.taken([o],entry).map(box=>Rules.footprint(o,box)):
  Rules.inWay(o,entry).map(({item,box})=>Rules.footprint(item,box)))
 const hidden=!whole&&!turns()&&(first.kind==='house'||!!first.blockerId&&Rules.isBuilding(obj(first.blockerId)))
 const from=item=>AtlasMapRoom.aside(scene.mapShapes,item,{reach,most,others,objects:scene.objects,ok:([x,y])=>{
  if(hidden&&flatProject([x-x0,y-y0,0],scene.view)[1]<=0)return null
  const next={...item,options:{...item.options},position:[x,y,item.position[2]]}
  updateHeight(next)
  const found=plan(next)
  return found.message||found.issue?null:{next,found}
 }})
 const near=from(entry)
 if(!near)return null
 const face=snap&&!entry.options.directionLocked&&facing(near.next,scene.objects,{reach:350,previous:near.next.rotation})
 let better
 if(face&&(face.rotation!==near.next.rotation||(face.mapAngleDeg||0)!==(near.next.options.mapAngleDeg||0))){
  const turned={...entry,options:{...entry.options}}
  applyFacing(turned,face)
  better=from(turned)
 }
 return {...(better||near).found,note:ASIDE}
}
// A single piece of ground never lies on another one, neither as a copy nor as
// a fresh alley or island. It goes beside what is in the way, and the preview
// already shows that place. `plan` has the last word on every place.
function stepAside(entry,plan,tiles=[entry],objects=scene.objects,most=Infinity,kind=entry){
 const boxes=tiles.flatMap(Rules.pieces),slanted=[],level=[]
 for(const o of objects)(entry.options.mapAngleDeg||o.options.mapAngleDeg?slanted:level).push(o)
 const walls=Spot.taken(level,kind),angled=slanted.filter(o=>Spot.taken([o],kind).length)
 const limit=[0,1].map(i=>Math.min(most,(Math.max(...boxes.map(b=>b[i+2]))-Math.min(...boxes.map(b=>b[i])))/2+7500))
 let found
 const step=roomBeside(entry,boxes,walls,limit,([x,y])=>{
  const next={...entry,options:{...entry.options},position:entry.position.map((n,i)=>i?i===1?n+y:n:n+x)}
  if(angled.some(o=>Rules.overlapArea(next,o)>.001))return false
  found=plan(next)
  return !found.message
 })
 if(step)return step[0]||step[1]?{...found,note:ASIDE}:found
 const refused=plan(entry)
 if(refused.message)return tiles.length<2&&besideMap(entry,plan,refused,6000)||refused
 const blocker=scene.objects.find(o=>Spot.taken([o],entry).some(w=>boxes.some(b=>Spot.meets(b,w))))
 return {blockerId:blocker?.instanceId,message:blocker?Rules.josa(Rules.nameOf(blocker),'와','과')+' 겹쳐요. 조금 떨어뜨려 주세요.':'여기에는 놓을 자리가 없어요. 조금 떨어뜨려 주세요.'}
}
// Apply attachments at commit time only, so an aborted move never removes a
// real object. The enclosing change or gesture keeps the old owners for undo.
function connectPlant(entry){
 if(!entry||(entry.ink&&Avenue.accessory(entry.code)))return entry
 const mount=Avenue.installation(entry,scene.objects)
 if(mount&&entry.position[2]===mount.tree.position[2]&&!entry.options.liftMm){
  if(!mount.included)mount.tree.options[mount.key]=true
  scene.objects=scene.objects.filter(o=>o!==entry)
  return mount.tree
 }
 for(const base of Avenue.bases(entry,scene.objects)){
  if(base.position[2]!==entry.position[2])continue
  const key=Avenue.accessory(base.code)
  if(key==='guard'||key==='grate'&&!Avenue.hasPlate(entry.code))entry.options[key]=true
  scene.objects.splice(scene.objects.indexOf(base),1)
 }
 return entry
}
function insert(entry){
 if(Avenue.accessory(entry.code)){
  const {tree,key}=Avenue.installation(entry,scene.objects)
  tree.options[key]=true
  return tree.instanceId
 }
 const m=A.items[entry.code]
 entry.instanceId=freshId()
 if(m){entry.version=m.version;entry.sha256=m.sha256}
 scene.objects.push(entry)
 G.settle(scene.objects,null,entry,scene.mapShapes)
 return connectPlant(entry).instanceId
}
function addAt(entry){
 const issue=placementIssue(entry)
 if(issue?.existing){action.existing=issue.existing;return false}
 if(obstacle(issue))return false
 action.cleared=entry.cleared
 const id=layLot({entry,cleared:entry.cleared})
 if(id!==entry.instanceId){
  action.last=obj(id)
  action.mode='attach'
 }else action.last=entry
 action.changed=true
 return true
}
// A building of this rectangle, or null if it cannot have that size. The
// rectangle lies in the frame of the entry, which is turned on a map.
function inside(part,entry){
 const [a,,b]=Rules.footprint(entry,part),{entry:next,message}=Lots.fit(a,b,entry)
 updateHeight(next)
 return message?null:next
}
// The same rectangle with the front at the street it stands at now, if that is
// another side.
function faceStreet(entry){
 if(!entry.options.buildingType||!snap||entry.options.directionLocked)return null
 const box=Rules.bounds(entry),fitAt=rotation=>Lots.fit(box.slice(0,2),box.slice(2),{...entry,rotation,options:{...entry.options}})
 const face=facing({...entry,position:[(box[0]+box[2])/2,(box[1]+box[3])/2,0]},scene.objects,{reach:350,previous:entry.rotation,fitAt})
 return face&&face.mapAngleDeg==null&&face.rotation!==entry.rotation?inside(box,{...entry,rotation:face.rotation}):null
}
// The buildings that are drawn as a rectangle and those of a fixed size make room
// for themselves in the same way. An own drawing is stretched by the drag.
const housing=()=>!!draft.buildingType||!!pick&&!drawing(pick)&&!Hills.supports(pick)&&Rules.isBuilding({code:pick,options:{}})
const lotName=o=>o.options.buildingType?Lots.summary(o.options):name(o.code)
// Small things give way to a building or an alley and are listed. What it still
// lies on after that is the issue.
function giveWay(entry,by){
 const cleared=[],house=Rules.isBuilding(entry)
 let objects=scene.objects
 for(;;){
  const issue=Rules.check(objects,null,entry)||house&&Mount.surfaceIssue(objects.concat(entry))||onMap(entry,null,by)
  const thing=issue?.blockerId&&objects.find(o=>o.instanceId===issue.blockerId)
  if(!thing||Rules.isBuilding(thing)||Overpass.supports(thing)||Streams.supports(thing)||thing.code===paving||thing.code.startsWith('road.')||drawing(thing.code))return {entry,issue,cleared}
  cleared.push(thing)
  objects=objects.filter(o=>o!==thing)
 }
}
function shifted(item,[x,y]){
 const [u,v,z]=item.position,next={...item,options:{...item.options},position:[u+x,v+y,z]}
 updateHeight(next)
 return next
}
// How far a building may step aside, along x and y.
const asideLimit=box=>[0,1].map(i=>(box[i+2]-box[i])/2+6000)
// The nearest free place for a building that changed and no longer fits. One at
// a sidewalk moves along it before it moves away.
function resettle(before,after){
 const free=item=>!planEdit(scene.objects,before,item).message
 if(scene.mapShapes?.length||after.options.mapAngleDeg||free(after))return null
 const box=Rules.bounds(after),walls=Spot.taken(scene.objects,after),limit=asideLimit(box),along=after.rotation%180?1:0
 const find=limit=>Spot.beside([box],walls,limit,by=>free(shifted(after,by)))
 const step=Access.contact(after,scene.objects)&&find(limit.map((n,i)=>i===along?n:0))||find(limit)
 return step&&shifted(after,step)
}
// A building among everything else. Small things give way to it and are listed.
// It never covers a street, a sidewalk, a stream or another building: a drawn rectangle
// ends in front of them, and a whole building steps aside.
function fitLot(item,corner,clamped){
 const move=step=>shifted(item,step)
 const settle=(entry,note)=>{
  const next=faceStreet(entry),better=next&&giveWay(next)
  return {...(better&&!better.issue?better:giveWay(entry)),note}
 }
 if(scene.mapShapes?.length||item.options.mapAngleDeg)return fitOnMap(item,corner)
 // Drawn over the edge of a raised lot, it ends there.
 const edge=snap&&corner&&brinks(item,corner[2]),over=crosses(edge)
 const walls=Spot.taken(scene.objects,item).concat(over?edge.walls:[])
 let box=Rules.bounds(item)
 if(corner&&snap){
  // Close a hairline gap. A building that already has its smallest or largest
  // size moves over instead of growing.
  const wide=Spot.reach(box,walls,clamp(16/scale,150,600)),by=[0,1].map(i=>{
   const back=box[i]-wide[i],on=wide[i+2]-box[i+2]
   return back&&(!on||back<on)?-back:on
  })
  const next=clamped?move(by):inside(wide,item)
  if(next&&!Rules.check(scene.objects,null,next)){item=next;box=Rules.bounds(item)}
 }
 const first=giveWay(item)
 if(!first.issue&&!over)return clamped?settle(item):first
 if(corner){
  const {widthMm:[w],depthMm:[d]}=Lots.types[item.options.buildingType].limits,deep=d+(item.options.frontDepthMm||0)
  const part=Spot.room(box,walls,item.rotation%180?[deep,w]:[w,deep],corner),entry=part&&inside(part,item)
  if(entry){
   const next=settle(entry,SHRUNK)
   if(!next.issue)return next
  }
 }
 const step=roomBeside(item,[box],walls,asideLimit(box),by=>!giveWay(move(by)).issue)
 return step?settle(move(step),ASIDE):!first.issue&&clamped?settle(item):first
}
// The same among the streets and houses of a map, where room is scarce. What was
// pressed goes down as it is a little to the side, or else smaller on the spot. What
// was drawn from a house takes that one and ends in front of those that it only
// cuts into.
function fitOnMap(item,corner){
 const on=onHouse(),meant=corner&&on?{on}:{}
 const there=next=>stays(next)?giveWay(next,meant):{issue:{message:OFF}},first=corner?there(item):giveWay(item)
 // Drawn over the edge of a raised lot, it ends there as well.
 const edge=(snap&&corner&&brinks(item,corner[2])?.walls||[]).map(([l,t,r,b])=>[[l,t],[r,t],[r,b],[l,b]])
 const over=edge.some(points=>window.AtlasMapClearance.prepare([{kind:'building',points}])(Rules.footprint(item)))
 if(!first.issue&&!over)return fixedSize(item)?offHouses(item,giveWay,first):first
 const near=!corner&&besideMap(item,there,first.issue,6000,3000)
 if(near)return near
 if(item.options.buildingType){
  const {widthMm:[w],depthMm:[d]}=Lots.types[item.options.buildingType].limits
  const min=({rotation,options:{frontDepthMm:front=0}})=>rotation%180?[d+front,w]:[w,d+front]
  const others=scene.objects.flatMap(o=>Spot.taken([o],item).map(box=>Rules.footprint(o,box))).concat(edge)
  const by={others,objects:scene.objects,corner,min:min(item),...meant}
  for(const alone of meant.on?[false,true]:[false]){
   const part=corner&&AtlasMapRoom.part(scene.mapShapes,item,{...by,alone})||AtlasMapRoom.squeeze(scene.mapShapes,item,{...by,alone}),entry=part&&inside(part,item)
   const next=entry&&there(entry)
   if(next&&!next.issue)return {...next,note:SHRUNK}
  }
  const step=meant.on&&first.issue&&besideMap(item,there,first.issue,6000,3000)
  if(step)return step
  // In a tight row it goes without its yard, turns around, or takes the room of
  // the house next door as well.
  const {x,y}=on?AtlasMapEdits.frame(on):{},centre={...item,position:[Math.round(x),Math.round(y),0]}
  const tight=on&&AtlasMapRoom.wedge(scene.mapShapes,on,[...ways(item),...ways(centre)],{...by,min}),small=tight&&inside(tight.part,tight.item)
  if(small){
   const next=giveWay(small,{least:AtlasMapRoom.HIDES})
   if(!next.issue)return {...next,note:SHRUNK}
  }
 }
 if(!first.issue)return first
 return meant.on&&besideMap(item,there,first.issue,6000)||besideMap(item,giveWay,first.issue,6000)||first
}
// The ways a building can stand on one spot, the best ones first.
function ways(item){
 const {gateWidthMm,curbAccess,passage,...options}=item.options,bare={...item,options:{...options,frontage:'none',frontDepthMm:0}}
 const list=item.options.frontDepthMm?[item,bare]:[item]
 return item.options.directionLocked?list:[0,180,90,270].flatMap(by=>list.map(o=>({...o,rotation:(o.rotation+by)%360})))
}
// The building or the alley goes down and the small things that stood there go.
function layLot({entry,cleared}){
 delete entry.cleared
 const id=insert(entry)
 if(cleared?.length){
  const gone=new Set(cleared.map(o=>o.instanceId))
  scene.objects=scene.objects.filter(o=>!gone.has(o.instanceId))
  G.settleMany(scene.objects,cleared,scene.mapShapes)
 }
 return id
}
// A second press on a building of the same kind opens the one that is there. On a
// map that is the one in sight, and a house in front of it is meant instead.
function lotUnder(e){
 const again=tappedAgain(e),seen=again?null:houseAt(e),same=o=>o.code===pick&&o.options?.buildingType===draft.buildingType
 if(seen?.kind)return null
 return again?obj(again):seen&&same(seen)?seen:scene.objects.find(o=>{
  if(!same(o))return false
  const p=plane(e,o.position[2])
  if(!o.options.buildingType)return AtlasMapShapes.contains(Rules.footprint(o),p)
  const [x,y]=Access.local(o,p),{widthMm:w,depthMm:d,frontDepthMm:front=0}=o.options
  return Math.abs(x)<=w/2&&y>=-d/2&&y<=d/2+front
 })
}
// Both corners of a drawn building lie on the chosen grid, so its size is a
// round number. From the picture of a house they lie where the hand sees them, and
// not on the ground behind it.
function lotCorner(e,z){
 const step=snapStep(e),[x,y]=action.house?drawnTo(e,z):plane(e,z)
 return step?[x,y].map(n=>Math.round(n/step)*step):[x,y]
}
function drawnTo(e,z){
 const {house,origin}=action,on=houseAt(e),ground=plane(e,z)
 const past=(ring,top,seen)=>AtlasMapRoom.reach(ring,plane(e,top),seen)
 let seen=ground
 if(on?.kind)seen=on===house?ground:past(on.points,AtlasMapArt.height(on),ground)
 else if(on)seen=past(Rules.footprint(on),on.position[2]+roofOf(on),ground)
 else seen=sight(origin,z=>plane(e,z))||ground
 return past(house.points,AtlasMapArt.height(house),seen.slice(0,2)).map(Math.round)
}
const roofOf=o=>(o.options.buildingType?window.AtlasBuildings.height(o.options):o.options.heightMm)||A.items[o.code]?.design?.dimensions?.[2]||0
// Begun on the picture of a house, a drag shorter than the smallest building is
// still a press on that house.
function trembles(e){
 const {house,origin,corner}=action
 if(!house||!draft.buildingType)return false
 const {widthMm:[w],depthMm:[d]}=Lots.types[draft.buildingType].limits,end=lotCorner(e,origin.position[2])
 return end.every((n,i)=>Math.abs(n-corner[i])<Math.min(w,d))
}
function dragLot(e){
 const {start,origin,house}=action
 let {corner}=action
 const wasDragged=action.dragged||Math.hypot(e.clientX-start[0],e.clientY-start[1])>(e.pointerType==='touch'?12:6)&&!trembles(e)
 let candidate=origin,message=''
 if(wasDragged){
  action.dragged=true
  // One of a fixed size goes along with the hand.
  if(!draft.buildingType)candidate=underPointer(e)
 }
 if(wasDragged&&draft.buildingType){
  const step=snapStep(e)
  const end=lotCorner(e,origin.position[2])
  const reach=Math.min(450,step/2+10)
  const aimed=end=>{
   const fitAt=(rotation,mapAngleDeg)=>{
    const entry={...origin,options:{...origin.options}}
    applyFacing(entry,{rotation,mapAngleDeg})
    return Lots.fit(corner,end,entry)
   }
   let fit=fitAt(turn,origin.options.directionLocked?origin.options.mapAngleDeg:0)
   let guide=null
   if(step){
    // Evaluate frontage from the centre of the drawn rectangle. Fit
    // dimensions again in the chosen local frame, including the court.
    const center=corner.map((n,i)=>(n+end[i])/2)
    const probe={...fit.entry,position:center}
    const face=facing(probe,scene.objects,{reach,previous:turn,fitAt})
    if(face){
     const rotated=fitAt(face.rotation,face.mapAngleDeg)
     if(face.mapAngleDeg!=null||!rotated.message||fit.message){fit=rotated;guide=face;applyFacing(fit.entry,face)}
    }
    if(!fit.message&&!fit.entry.options.mapAngleDeg){
     const linked=Access.snap(fit.entry,scene.objects,reach)
     if(linked&&(!origin.options.directionLocked||linked.rotation===turn)){
      if(linked.rotation!==fit.entry.rotation)fit=fitAt(linked.rotation)
      const contact=Access.snap(fit.entry,scene.objects,reach)
      if(contact&&contact.rotation===fit.entry.rotation){fit.entry.position=contact.position;guide=contact}
     }
    }
   }
   updateHeight(fit.entry)
   return {...fit,guide}
  }
  // A line rather than a rectangle says nothing about the side to build on.
  // Keep the last one, unless only the other side is free.
  const thin=Math.max(600,10/scale)
  const takes=({entry})=>hides(entry).includes(house),free=({entry})=>!Rules.check(scene.objects,null,entry)
  const draw=()=>{
   action.side=end.map((n,i)=>Math.abs(n-corner[i])<thin?action.side?.[i]||Math.sign(n-corner[i])||1:Math.sign(n-corner[i]))
   const sides=[action.side]
   for(const i of [0,1])if(Math.abs(end[i]-corner[i])<thin)sides.push(action.side.map((s,j)=>j===i?-s:s))
   const drawn=sides.map(side=>({side,...aimed(end.map((n,i)=>Math.abs(n-corner[i])<thin?corner[i]+side[i]:n))}))
   const best=house&&drawn.find(d=>free(d)&&takes(d))||drawn.find(free)||drawn[0]
   action.side=best.side
   return best
  }
  let best=draw()
  // Drawn away from the edge of the pressed house, it would only stand in front of it.
  // It takes the place of that one, so it then begins in the middle or behind that.
  if(house&&!takes(best)){
   const {x,y}=AtlasMapEdits.frame(house),edge=corner,{side}=action
   for(const far of [1,2])if(!takes(best)){
    corner=[x,y].map((n,i)=>Math.round(edge[i]+far*(n-edge[i])))
    best=draw()
   }
   action.side=side
  }
  Align.show(best.guide,project,scene.view,scale)
  candidate=best.entry;message=best.message
 }
 const there=!wasDragged&&lotUnder(e)
 const drawn=wasDragged&&!!draft.buildingType
 let fit=there?{entry:there}:fitLot(candidate,drawn&&[...corner,origin.position[2]],!!message)
 const takes=({entry})=>hides(entry).includes(house)
 if(drawn&&house&&(fit.issue||!takes(fit))){
  // Where the drawn size has no room on that house, a press on it may still have some.
  const pressed=fitLot(origin)
  if(!pressed.issue&&(fit.issue||takes(pressed)))fit=pressed
 }
 const {entry,issue,cleared,note}=fit
 const plan=there?{existing:there.instanceId}:{entry,issue,cleared,note:note||message}
 action.existing=there?.instanceId
 obstacle(issue)
 action.candidate=issue||there?null:entry
 action.cleared=cleared||[]
 action.note=note
 welcome(action.candidate?[entry]:[])
 $('snapGuide').innerHTML=lotOutline(plan)
 if(!draft.buildingType)hold(there?'':held(entry))
 if(wasDragged)readout(e,issue?'놓으면 취소돼요':[draft.buildingType?Lots.size(entry.options):name(pick),lotNote(plan)].filter(Boolean).join(' · '),!!issue)
 tip(lotHint(plan,wasDragged))
}
function lotOutline({entry,issue,cleared}){
 if(!entry)return ''
 const o=entry.options
 let guide=footprint(entry,!!issue)
 if(!issue&&o.buildingType==='complex'){
  for(const block of window.AtlasBuildings.blocks(o)){
   const pos=Bearing.rot([block.x,block.y,0],Bearing.angle(entry)).map((n,i)=>n+entry.position[i])
   guide+=footprint({...entry,position:pos,options:{...o,widthMm:block.w,depthMm:block.d,frontDepthMm:0}})
  }
 }
 return guide+(issue?'':(cleared||[]).map(o=>footprint(o,true)).join('')+markHidden(entry))
}
// The kerb below a house in the hand is shown as it will be once the house stands
// there. Nothing else of the scene changes before that.
function welcome(houses=[]){
 if(!houses.length&&!guests)return
 const turns=houses.length?Joins.narrowed(G.context(scene.objects).network?.corners||[],houses):''
 const key=turns&&turns+(scene.objects.some(G.raised)?JSON.stringify(houses.map(o=>[o.position,o.rotation,o.options])):'')
 if(key===(guests?.key||''))return
 guests=key?{key,houses:houses.map(o=>({...o,options:{...o.options,buildingType:undefined}}))}:null
 render(false,true)
}
function hoverLot(e){
 const there=lotUnder(e),plan=there?{existing:there.instanceId}:fitLot(underPointer(e))
 const key=JSON.stringify([plan.entry,scene.view])
 if(!plan.entry)$('ghost').replaceChildren()
 else if(key!==lastGhost||!$('ghost').firstChild)hold(compose(arrange([plan.entry],scene.view)))
 lastGhost=key
 welcome(plan.entry&&!plan.issue?[plan.entry]:[])
 obstacle(plan.issue)
 $('snapGuide').innerHTML=lotOutline(plan)
 tip(lotHint(plan))
}
const tookPlace=(word,cleared)=>objectOf(word)+' 놓고 겹친 '+objectOf(takenPlace(cleared))+' 지웠어요. 실행 취소로 되돌릴 수 있어요.'
const lotNote=({entry,cleared,note})=>[cleared?.length&&takenPlace(cleared)+' 지움',hidNote(entry)].filter(Boolean).join(' · ')||note
function lotDone(item,{cleared,note}){
 if(cleared?.length)return tookPlace('건물',cleared)
 return (item.options.buildingType?Lots.summary(item.options)+' 건물을':objectOf(name(item.code)))+' '+(note===ASIDE&&!hides(item).length?'겹치지 않게 빈자리에 ':note===SHRUNK?'빈자리에 맞춰 줄여 ':'')+'놓았어요.'
}
function lotHint(plan,drawn){
 if(plan.existing)return '이미 건물이 있어요. 누르면 선택해요.'
 const {entry,issue}=plan
 return issue?issue.message:[lotName(entry),lotNote(plan)||(drawn?'손을 떼면 놓여요':'누르거나 끌어서 놓아요')].join(' · ')
}
// What is on its way, in words. Until it is put down the pointer is not in the hand.
function startAim(next,code){
 aim=next
 const lot=aim.map?mapTools.selected()?.kind==='site'&&!mapTools.fitting():aim.origin.options.site
 $('aimName').textContent=(lot?'대지':name(code))+(aim.duplicate?' 복제하는 중':' 옮기는 중')
 workspace.classList.add('aiming')
 showTool()
 syncHistoryButtons()
}
// Put the move away, unless it was just carried out, with word of it.
function stopAim(done){
 Align.clear()
 welcome()
 if(!aim)return
 const duplicate=aim.duplicate
 aim=null
 syncHistoryButtons()
 workspace.classList.remove('aiming')
 showTool()
 $('readout').hidden=true
 $('ghost').replaceChildren();$('snapGuide').replaceChildren()
 clearObstacle()
 if(!done)tip(duplicate?'복제를 취소했어요.':'이동을 취소했어요.')
}
function finishPick(){
 const last=placed&&(obj(placed.instanceId)||placed),node=placedNode,attached=Avenue.accessory(pick)||Sizes.axes(pick)||Overpass.supports(pick)
 setTool('pointer')
 if(last?.map)mapTools.choose(last.map)
 else if(last&&obj(last.instanceId)&&(attached||last.code==='road.straight'||Sets.is(last.code)||P.components(last.code)||landmark(last.code)||last.options.buildingType||last.options.repeat>1&&last.code!==paving)){
  // The street drawn last is the one whose width or junction comes next.
  selected=last.instanceId
  if(node?.target===selected&&node.ids.every(id=>obj(id)))junctionRef=node
  inspect();mark();tip(selectionHint(last))
  if(last.options.buildingType||landmark(last.code))revealBuilding(selected)
 }else if(last?.code===paving&&obj(last.instanceId)){
  selected=last.instanceId;propertiesHidden=true
  inspect();mark();tip(selectionHint(last))
 }else if(last){placed=last;showNext(last)}
}
$('finishPick').onclick=finishPick
$('pickSettings').onclick=()=>{pickHidden=false;inspect()}
for(const id of ['pavingHeight','flatHeight'])$(id).onclick=()=>{
 if(pick!==paving||action)return
 draft.walkHeightMm=groundHeight=id==='flatHeight'?0:preferredRise
 inspect();refreshTile(paving)
}
$('turnPick').onclick=()=>rotateOnce()
$('toggleProperties').onclick=()=>{
 if(mapTools.selected()){mapTools.properties();return}
 propertiesHidden=!propertiesHidden
 inspect();mark()
}
function setJunction(e){
 const button=e.target.closest('button')
 if(!button||action||aim)return
 const placing=e.currentTarget===$('pickJunction')
 const item=placing?junctionDraft():obj()
 const state=placing?CurbPanel.context(item):junctionSelection(item)
 const {crossMode,lower}=button.dataset
 if(!state||crossMode===state.mode)return
 const host=state.node?obj(state.node.ids[0]):item
 const next=CurbPanel.apply(host,state,button.dataset)
 if(placing){
  draft=next.options
  refreshTile(pick)
  $('ghost').replaceChildren()
 }else{
  if(!applyEdit(host,next))return
  // A merged apron replaces the old ramp mesh. Leave the corner
  // selected so a second tap can reverse this exact change.
  if(piece&&crossMode)piece=null
  else if(piece&&state.local!=null)piece={kind:'paving',i:state.local,side:1}
 }
 inspect();mark()
 if(!e.detail){
  const selector=crossMode?'[data-cross-mode="'+crossMode+'"]':'[data-lower="'+lower+'"]'
  e.currentTarget.querySelector(selector)?.focus({preventScroll:true})
 }
 const enabled=button.getAttribute('aria-pressed')!=='true'
 const message=crossMode==='scramble'?'스크램블 · 모든 모퉁이 턱낮춤':
  crossMode?button.textContent+' 횡단':enabled?button.textContent:'기존 턱낮춤으로 복원'
 if(placing){tip(message+' · 놓을 곳을 누르세요.');return}
 if(state.node&&enabled&&(lower||crossMode==='scramble')){
  const arcs=junctionSelection(obj()).arcs.filter(c=>c.lowered&&(lower!=='corner'||Inter.sector(c)===state.local))
  if(arcs.length&&!scene.objects.some(o=>o.code===paving&&o.options.walkHeightMm!==0&&window.AtlasSideCorners.local(o,arcs).length)){
   tip(message+' · 이곳에 턱이 있는 보도를 깔면 자동으로 낮아져요.')
   return
  }
 }
 tip(message+' · 모퉁이를 누르면 한 곳만 바꿀 수 있어요.')
}
$('junctionTools').onclick=$('pickJunction').onclick=setJunction
function startSection(road){
 if(action||!road)return
 setTool('section')
 section=AtlasRoadSection.start(Runs.whole(partOf(road),road),scene.objects)
 $('sectionTools').hidden=false
 propertiesHidden=true
 drawSection()
 tip('차도 위에서 끌어 구간을 정하고 − 또는 ＋로 폭을 바꾸세요.')
}
function drawSection(){
 const {widths,index,current,a,bEnd}=section
 $('sectionLength').textContent='길이 '+Words.size(Math.abs(a-bEnd))
 $('sectionSize').textContent='폭 '+widths[index]/1000+' m'
 $('sectionLess').disabled=index===0
 $('sectionMore').disabled=index===widths.length-1
 $('sectionApply').disabled=current===index||Math.abs(a-bEnd)<100
 $('highlight').innerHTML=AtlasRoadSection.draw(section,q=>project(q,scene.view),scale)
}
for(const [id,delta] of [['sectionLess',-1],['sectionMore',1]])$(id).onclick=()=>{
 if(!section||action)return
 clearObstacle()
 section.index=clamp(section.index+delta,0,section.widths.length-1)
 drawSection()
}
function closeSection(id){
 setTool('pointer');selected=id
 inspect();mark();tip(selectionHint(obj()))
}
$('sectionCancel').onclick=()=>{if(section&&!action)closeSection(section.road.instanceId)}
$('sectionApply').onclick=()=>{
 if(!section||action)return
 const {road,a,bEnd,widths,index}=section
 const {objects,road:one}=Runs.weld(scene.objects,partOf(road),obj(road.instanceId)),plan=Rules.splitWidth(objects,one,a,bEnd,widths[index],[freshId(),freshId()],freshId)
 if(obstacle(plan.message?plan:null))return
 const {objects:next,moved:slid}=Snap.clearCrossings(scene.objects,plan.objects)
 if(obstacle(crossingRoadIssue(scene.objects,next)))return
 const own=new Set(piecesOf(road).map(o=>o.instanceId)),others=plan.moved.filter(o=>!own.has(o.instanceId))
 setTool('pointer')
 change(()=>{
  if(slid.length)G.settleMany(next,slid.flatMap(o=>[plan.objects.find(q=>q.instanceId===o.instanceId),o]),scene.mapShapes)
  scene.objects=Runs.split(next,freshId);selected=plan.selected
 })
 inspect()
 tip('선택한 구간의 폭을 '+widths[index]/1000+' m로 바꿨어요.'+
  (slid.length?slidDone({slid},others):others.length?' 옆의 '+takenPlace(others)+'도 함께 맞췄어요.':' 실행 취소로 원래 길을 복원할 수 있어요.'))
}
function dragSection(e){
 const s=section
 if(!s)return
 s.a=action.from
 s.bEnd=s.station(plane(e,s.road.position[2])[s.u],snap&&!e.altKey)
 drawSection()
}
$('groundMode').onclick=()=>{
 if(mapTools.selected()){mapTools.properties(true);return}
 const item=obj()
 if(!item||action)return
 if(item.code==='road.straight'||item.code===R.junction||item.code===paving&&!item.options.site){
  propertiesHidden=false
  inspect();mark()
  const control=$(item.code===paving?'walkWidth':item.code===R.junction?'roadWidth':'streetWidth')
  control.scrollIntoView({block:'nearest'})
  // On a phone the keyboard would cover the drawing at once.
  if(matchMedia('(pointer: coarse)').matches)return
  control.focus({preventScroll:true})
  if(control.select)control.select()
  return
 }
 if(Lots.choice(item.code)&&!item.options.buildingType){
  inspect();$('editLot').click();return
 }
 const next=clone(item),o=next.options
 if(Lots.vehicle(o))return toggleDriveway(item)
 else if(item.code===R.crossing)o.lowering=o.lowering==='off'?'auto':'off'
 else return
 applyEdit(item,next);inspect()
}
function aimMap(duplicate){
 if(action||aim)return
 peek.clear();clearObstacle()
 startAim({map:true,duplicate},mapTools.activeCode())
 tip((duplicate?'복사본을 놓을':'옮길')+' 위치를 누르세요.'+(compactTools()?'':' Esc로 취소해요.'))
}
$('moveHere').onclick=()=>{
 if(mapTools.selected()){aimMap(false);return}
 if(action||!obj())return
 peek.clear();clearObstacle()
 startAim(linked(obj(),scene.objects),obj().code)
 tip(compactTools()?'옮길 곳을 누르세요.':'옮길 곳을 누르세요. Esc를 누르면 취소돼요.')
}
$('cancelMove').onclick=()=>stopAim()
function aimAt(e,commit){
 if(aim.map){
  const op=mapTools.aim(plane(e),snapStep(e),aim.duplicate,e)
  if(commit&&op){stopAim(true);mapTools.edit(op)}
  return
 }
 const {origin,targets,duplicate}=aim
 const seen=ontoHouse(origin,e)||sight(origin,z=>plane(e,z))||beneath(origin,e,targets)
 let entry=snapTo(origin,seen||plane(e,origin.position[2]),e,true,targets)
 if(!seen&&entry&&!Mount.label(origin.code)&&G.mounted(origin.code)&&entry.position[2]!==origin.position[2])
  entry=snapTo(origin,plane(e,entry.position[2]),e,true,targets)
 if(!aim.entry||!samePose(aim.entry,entry)){
  aim.entry=entry
  aim.plan=takesOver(origin.code)?aimSet(entry):duplicate&&Spot.single(origin.code)?aimPiece(entry):duplicate&&Overpass.supports(origin)?aimBridge(entry):
   duplicate?makeWay(entry,next=>placementIssue(next,true)||{changes:[next]}):covered(entry)||carryTo(entry,aim,scene.objects,true)
  aim.hides=!aim.plan.message&&losesPosts(aim.had??=signalPosts(),(duplicate?sceneWith:sceneAfter)(aim.plan))
 }
 const plan=aim.plan
 showCarrier(plan.message?null:plan.changes?.find(o=>o.instanceId===entry.instanceId)||entry)
 if(obstacle(plan.message?plan:null)){
  welcome()
  hold(held(entry));aim.preview=null;$('snapGuide').innerHTML=takesOver(origin.code)?setOutline(entry,true):footprint(entry,true)
  readout(e,'다른 곳을 선택하세요',true)
  return
 }
 if(commit){
  if(!duplicate&&!plan.objects&&samePose(plan.changes.find(o=>o.instanceId===origin.instanceId)||entry,origin)){
   tip(plan.stuck||plan.homing&&homeDone('누르면')||origin.code===Mount.siteGate&&detour&&detour+' 지금 자리가 가장 가까운 칸이에요.'||'지금 있는 자리예요. 옮길 곳을 다시 눌러 주세요.')
   return
  }
  const {group,held}=aim,beside=plan.note||aside&&Snap.isCrossing(origin.code),had=signalPosts()
  stopAim(true)
  if(group)change(()=>{
   for(const tile of plan.changes){
    tile.instanceId=freshId()
    scene.objects.push(tile)
   }
   selected=plan.changes[0].instanceId
   G.settleMany(scene.objects,plan.changes,scene.mapShapes)
  })
  else if(plan.objects){
   change(()=>{applyPlan(plan);selected=entry.instanceId})
   inspect();mark();tip(moveDone(had,setDone(entry.code,plan,' ').trim()||(duplicate?'복사본을 놓았어요.':''))||'옮겼어요.'+UNDO)
   return
  }
  else if(duplicate)change(()=>{selected=layLot({entry:plan.changes[0],cleared:plan.cleared})})
  else if(!samePose(entry,origin))change(()=>{
   applyPlan(plan)
   selected=connectPlant(obj()).instanceId
  })
  inspect();mark()
  tip(moveDone(had,seatDone(duplicate?null:origin,obj())||(duplicate&&plan.cleared?.length?tookPlace('복사본',plan.cleared):!plan.cleared?.length&&!plan.slabs&&heldDone(held)||roomDone(plan)||(plan.lots?'기존 대지와 하나로 합쳤어요.':
   beside?duplicate?'복사본을 겹치지 않게 빈자리에 놓았어요.':'겹치지 않게 빈자리로 옮겼어요.'+UNDO:'')||(duplicate?'복사본을 놓았어요.':'')))||'옮겼어요.'+UNDO)
 }else{
  if(aim.preview!==plan||!$('ghost').firstChild){
   const moving=new Set(plan.changes),hung=duplicate||plan.objects?[]:Mount.riders(plan.base||scene.objects,plan.changes)
   hold(compose(arrange(plan.changes.concat(hung),scene.view,false,plan.objects?.filter(o=>!moving.has(o))||
    plan.base?.filter(o=>!plan.changes.concat(hung).some(n=>n.instanceId===o.instanceId))||targets)))
   aim.preview=plan
   welcome(plan.changes.filter(Joins.isHouse))
  }
  if(plan.objects){
   $('snapGuide').innerHTML=markLost(plan)
   readout(e,hideNote(aim.hides,setNote(plan)||(duplicate?'누르면 복사본이 놓여요':'누르면 여기로 옮겨요')))
  }else if(plan.changes.length<2&&hidNote(plan.changes[0])){
   $('snapGuide').innerHTML=markHidden(plan.changes[0])
   readout(e,hideNote(aim.hides,hidNote(plan.changes[0])))
  }else{
   if(plan.lost?.length)$('snapGuide').innerHTML+=markLost({cleared:plan.lost})
   readout(e,hideNote(aim.hides,plan.homing?homeNote('멀리 누르면'):roomNote(plan)||plan.note||(Mount.seated(entry)?'누르면 '+seatWords(entry.code):duplicate?'누르면 복사본이 놓여요':plan.lots?'누르면 기존 대지와 합쳐져요':
    plan.changes.length>1?plan.changes.length+'개 함께 이동':'누르면 여기로 옮겨요')))
  }
 }
}
// Small things go where the copy of a bridge comes to stand.
function aimBridge(entry){
 const {cleared}=giveWay(entry)
 entry.cleared=cleared
 return placementIssue(entry,true)||{changes:[entry],cleared,lost:cleared,base:scene.objects.filter(o=>!cleared.includes(o))}
}
// Where the next press would put a copy of a street piece, of a slab or of a
// whole group of slabs.
function aimPiece(entry){
 const {origin,group}=aim,turned=entry.rotation-origin.rotation
 if(!group)return stepAside(entry,next=>placementIssue(next,true)||crossingRoadIssue(scene.objects,scene.objects.concat(next))||{changes:[next]})
 const tiles=group.map(o=>({...o,rotation:(o.rotation+turned+360)%360,
  position:R.rot(o.position.map((n,i)=>n-origin.position[i]),turned).map((n,i)=>n+entry.position[i])}))
 return stepAside(entry,next=>Paver.copyGroup(group,scene.objects,origin,next),tiles)
}
// Where the next press would put a set: a copy, or the one that is being moved.
function aimSet(entry){
 const {origin,ids,duplicate}=aim
 if(entry.issue){
  const issue=setIssue(entry.issue)
  return issue.existing?{...issue,existing:null,message:Rules.josa(name(origin.code),'가','이')+' 이미 있어요. 다른 곳을 눌러 주세요.'}:issue
 }
 if(!duplicate)return samePose(entry,origin)?{changes:[entry],homing:home>0}:planEdit(scene.objects,origin,entry,ids)
 entry.instanceId=aim.setId??=freshId()
 return setAt(scene.objects,entry)
}
// Map an arrow key to a plan axis. Left/right and up/down always use
// different axes, following the current camera rotation.
function planStep(dir,z){
 const cx=canvas.clientWidth/2,cy=canvas.clientHeight/2,origin=unproject(cx,cy,z)
 const right=unproject(cx+100,cy,z),down=unproject(cx,cy+100,z)
 const R=[right[0]-origin[0],right[1]-origin[1]],D=[down[0]-origin[0],down[1]-origin[1]]
 const across=Math.abs(R[0])>=Math.abs(R[1])?0:1,step=[0,0]
 if(dir[0])step[across]=dir[0]*(Math.sign(R[across])||1)
 else step[1-across]=dir[1]*(Math.sign(D[1-across])||1)
 return step
}
// The arrow keys lead along the bench, from one free place to the next.
function nudgeSeat(item,way){
 const [host]=hostsOf(item),{id,seat}=item.options.mount
 const along=host&&R.rot(way,-Bearing.angle(host))[0]
 const next=Math.abs(along)>.5&&Mount.freeRows(item.code,host,scene.objects,item.instanceId,besideFree(item.instanceId))
  .filter(i=>(i-seat)*along>0).sort((a,b)=>Math.abs(a-seat)-Math.abs(b-seat))[0]
 if(typeof next!=='number'){tip(Math.abs(along)>.5?'그쪽에는 빈자리가 없어요.':'벤치 밖으로 끌면 '+(item.code===wheels?'떨어져요.':'일어나요.'));return true}
 change(()=>{scene.objects=scene.objects.map(o=>o===item?Mount.sit(item,host,next):o)})
 inspect();mark();tip(seatDone(item,obj()))
 return true
}
function nudge(dir,large){
 const item=obj()
 if(!item||piece||mapTools.selected()||section)return false
 const stepMm=(snap?Number($('snapStep').value):100)*(large?10:1)
 const [dx,dy]=planStep(dir,item.position[2]||0)
 if(Mount.seated(item))return nudgeSeat(item,[dx,dy])
 const now=performance.now()
 const burst=nudgeBurst?.id===selected&&now-nudgeBurst.time<1200
 // A set cuts what it lands on. Plan every step from where the key presses
 // began, so that a street it passes over is whole again behind it.
 const base=burst&&takesOver(item.code)?unpack(nudgeBurst.before).objects:scene.objects
 const {origin,ids,tied}=linked(base.find(o=>o.instanceId===selected),base)
 const held=tied?Runs.hold(tied,[dx*stepMm,dy*stepMm],{free:true}):{by:[dx*stepMm,dy*stepMm]}
 if(!held.by.some(Boolean)){tip(heldDone(held,true));return true}
 const next={...clone(item),position:[item.position[0]+held.by[0],item.position[1]+held.by[1],item.position[2]]}
 // A street of a map runs at any angle, and the bridge stays on its middle.
 const along=item.options.mapRoadId&&Overpass.supports(item)&&Overpass.fit(next,scene.objects,0,9000,0,scene.mapShapes)
 if(along)for(const key of ['position','rotation','options'])next[key]=along[key]
 updateHeight(next)
 const plan=samePose(origin,next)&&takesOver(item.code)?{objects:base,changes:[next]}:
  withLots(Runs.carry(base,tied,origin,next,ids,{fresh:spare(base,origin.instanceId),lay:planEdit}),origin,base)
 if(obstacle(plan.message?plan:null))return true
 // One undo takes back all these steps, so the words count from the first one too.
 if(!burst)nudgeBurst={id:selected,before:snapshot(),had:signalPosts(),cleared:[]}
 nudgeBurst.cleared=(takesOver(item.code)?[]:nudgeBurst.cleared).concat(plan.cleared||[])
 nudgeBurst.time=now
 applyPlan(plan)
 selected=connectPlant(obj())?.instanceId||selected
 nudging=true
 try{
  if(burst)saving.changed()
  else remember(nudgeBurst.before)
 }finally{nudging=false}
 nudgeBurst.id=selected
 render();inspect()
 const {had,cleared}=nudgeBurst
 tip(moveDone(had,cleared.length?roomDone({cleared}):heldDone(held))||'방향키로 '+Words.size(stepMm)+'씩 옮겼어요. Shift를 누르면 10배로 움직여요.')
 return true
}
// Neither the bar with its button nor the view moves while something turns.
function turnInPlace(edit){
 parkBar()
 turning=true
 try{edit()}finally{turning=false}
}
const lotNames=objects=>({fresh:spare(objects),group:id=>action?(action.groups??={})[id]??=crypto.randomUUID():crypto.randomUUID()})
const withGrown=(plan,lots)=>lots?{...plan,base:lots.objects,grown:lots.edited}:plan
// A house that a wider street pushes to the back of its lot takes the ground along.
function withYards(plan,objects,z){
 if(plan.message||!plan.changes.some(Rules.isBuilding))return plan
 const old=new Map(objects.map(o=>[o.instanceId,o])),skip=new Set(plan.changes.map(o=>o.instanceId))
 const houses=plan.changes.filter(o=>Rules.isBuilding(o)&&!o.options.mapAngleDeg).map(o=>[old.get(o.instanceId),o])
 return houses.length?withGrown(plan,Edges.support(objects,houses,z,skip,lotNames(objects))):plan
}
// A lot stays where it is while the street beside it is moved. Its side goes along
// to the kerb, so that no bare strip opens between them.
function withLots(plan,origin,objects){
 if(plan.message||plan.objects||origin.code!=='road.straight'||origin.options.mapAngleDeg||!objects.some(isPlot))return plan
 const base=plan.base||objects,now=new Map(plan.changes.map(o=>[o.instanceId,o])),carried=[]
 for(const o of base){
  const next=now.get(o.instanceId)
  if(!next||next===o)continue
  if(o.instanceId===origin.instanceId)carried.unshift([origin,next])
  else if(o.code===paving&&!o.options.site||isStreet(o))carried.push([o,next])
 }
 if(carried[0]?.[0]!==origin)return plan
 return withGrown(plan,Edges.follow(base,carried,lotNames(base)))
}
// Where something that is moved or turned comes to lie. What is there makes room
// as it does for something new. What cannot make room is in the way, and the
// piece goes right beside it when that is not far from the hand.
function carryTo(next,held,objects,join){
 const {origin,ids}=held,plan=withLots(moveTo(next,held,objects,join),origin,objects)
 // Where it was and no nearer to the hand, it did not step aside. Something is in
 // the way, unless the piece lost a part there.
 const to=plan.note===ASIDE&&!plan.slabs&&!plan.cleared?.length&&plan.changes.find(o=>o.instanceId===origin.instanceId)
 const same=to&&to.rotation===origin.rotation&&Math.hypot(...[0,1].map(i=>to.position[i]-origin.position[i]))<1000&&nearer(origin,to,next)<50
 if(!same)return plan
 const {blockerId}=planEdit(objects,origin,next,ids),block=blockerId&&!ids.has(blockerId)&&objects.find(o=>o.instanceId===blockerId)
 const what=Rules.josa(block?Rules.nameOf(block):'다른 시설물','와','과')
 return {changes:[clone(origin)],note:what+' 겹치지 않는 데까지',stuck:'더 옮기면 '+what+' 겹쳐요.'}
}
// How much of its way to the hand an item has made.
const nearer=(from,to,hand)=>(off=>off(from)-off(to))(({position})=>Math.hypot(...[0,1].map(i=>position[i]-hand.position[i])))
function moveTo(next,{origin,ids,targets,detached,tied},objects,join){
 // In line with the street that comes from across the junction.
 const met=!detached&&origin.code==='road.straight'&&Runs.meet(objects,origin,next)
 if(met){
  const plan=moveTo(met.after,{origin:met.before,ids,targets,detached,tied},met.objects,join)
  return plan.message?plan:{...plan,base:plan.base||met.objects}
 }
 const strict=to=>planEdit(objects,origin,to,ids,undefined,join)
 const lay=(to,cuts)=>{
  const fresh=spare(objects,origin.instanceId)
  return Runs.carry(objects,tied,origin,to,ids,{fresh,lay:(list,from,at,held)=>Carry.lay(list,from,at,held,{cuts,fresh,fixed:o=>!!drawing(o.code),
   plan:(rest,a,b,own)=>planEdit(rest,a,b,own,undefined,join)})})
 }
 if(Overpass.supports(origin))return lay(next)
 const street=origin.code==='road.straight',lot=isPlot(origin),walk=origin.code===paving&&!lot
 if(detached||!street&&!walk&&!lot){
  if(ids.size>1&&!standsAlone(origin))return strict(next)
  return makeWay(next,!detached&&(Rules.isBuilding(origin)||piecemeal(origin))?to=>lay(to):strict)
 }
 const across=(a,b)=>(a.rotation-b.rotation)%180!==0,go=Carry.motion(origin,next)
 // A sidewalk ends where another one goes across or on in the same line.
 const inLine=(cell,o)=>o.code===paving&&(across(cell,o)||[0,1].some(i=>i!==cell.rotation/90%2&&Math.abs(Rules.bounds(cell)[i]-Rules.bounds(o)[i])<=10))
 const first=lay(next,walk?inLine:undefined)
 if(!first.message&&!(first.kept<.5))return first
 // The houses on a lot need room, its ground runs on under everything.
 const own=lot?objects.filter(o=>ids.has(o.instanceId)&&Rules.isBuilding(o)):
  street?objects.filter(o=>o.instanceId===origin.instanceId||ids.has(o.instanceId)&&(o.code===paving||isStreet(o))):
  origin.options.pavingGroup?Assembly.pavingGroup(objects,origin):[origin]
 const beside=(walls,parts=own)=>parts.length?stepAside(next,to=>{updateHeight(to);return lay(to,walk?inLine:undefined)},parts.map(go),walls,street?15000:9000,lot?own[0]:next):first
 const free=walk?targets.filter(o=>!(across(next,o)&&(o.code==='road.straight'||o.code===paving))):street?targets.filter(o=>o.code!==paving):targets
 for(const walls of walk?[free,targets]:[free]){
  const spot=beside(walls)
  if(spot.message||spot.kept<.5)continue
  // Where its sidewalks hold a street back for more than half of the way, it goes on
  // without what is cut from them, as it does for a hand that stops earlier.
  const bare=street&&own.filter(isStreet),alone=bare&&bare.length<own.length&&beside(walls,bare)
  // Past what is in the way they are whole again.
  const at=({changes})=>changes.find(o=>o.instanceId===origin.instanceId),way=plan=>nearer(origin,at(plan),next)
  const past=[0,1].reduce((s,i)=>s+(at(spot).position[i]-next.position[i])*(next.position[i]-origin.position[i]),0)>0
  return alone&&!alone.message&&!past&&way(spot)<way(alone)/2?alone:spot
 }
 const cut=walk?lay(next):first
 return !cut.message&&cut.kept>=.5?cut:first.message?first:strict(next)
}
const turns=()=>turning||action?.mode==='turn'
// What is turned keeps its middle. Where it has no room for that it steps aside,
// and the next turns count from the first middle, so that four of them lead back.
let spun=null
const TURNED='겹치지 않게 옮겨서 돌렸어요. 실행 취소로 되돌릴 수 있어요.'
const turnHome=item=>standsAlone(item)&&spun?.id===item.instanceId&&spun.at===String(item.position)?spun.home:item.position
function keepHome(home){
 const item=obj()
 spun=item?{id:item.instanceId,at:String(item.position),home}:null
}
function rotateOnce(){
 if(aim||action||piece)return
 if(mapTools.selected()){turnInPlace(()=>mapTools.edit({type:'rotate',degrees:90}));return}
 if(pick){
  if(draft.site)return
  if(mapStreets()){
   // A street follows the map or the hand, never a quarter turn.
   if(draft.directionLocked)delete draft.directionLocked
   else fixDirection(draft)
   inspect()
   tip(mapRoadHint())
   return
  }
  // The ground of a map lies along its streets.
  if(mapWalks()&&!draft.directionLocked&&[paving,zebra,R.crossing].includes(pick)){
   tip('지도에서는 길 방향에 맞춰 놓여요. 직접 돌리려면 스냅을 끄세요.')
   return
  }
  if(pick==='road.straight')turnRoad()
  else if(Overpass.supports(pick)){
   draft=Overpass.flip({options:draft}).options
   tip('계단 방향을 바꿨어요. 계단 자리가 없으면 반대쪽에 놓여요.')
  }else $('rotate')?.click()
  if(hoverPoint)canvas.onpointermove(hoverPoint)
  return
 }
 const item=obj()
 if(!item)return
 // A footbridge always crosses its road. R turns the stairs instead.
 if(Overpass.supports(item)){rebuild(item,Overpass.flip(item).options,'계단 방향을 바꿨어요.');return}
 if($('turnObject').hidden)return
 const had=signalPosts(),home=turnHome(item),next={...item,options:{...item.options},rotation:(item.rotation+90)%360,position:[...home]}
 if(takesOver(item.code)){turnSet(item,next);return}
 turnGround(item,next)
 if(hasAutoDirection(next))fixDirection(next.options)
 updateHeight(next)
 turnInPlace(()=>{
  const plan=carryTo(next,linked(item,scene.objects),scene.objects)
  if(!applyEdit(item,next,plan))return
  keepHome(home)
  tip(moveDone(had,roomDone(plan)||hidNew(obj(),item).length&&hidDone(obj())||(plan.note?TURNED:''))||selectionHint(obj()))
 })
 inspect()
}
// Ground of several strips turns about its own middle, not about the strip that
// was pressed. Its sides stay on the 10 cm grid and four turns lead back.
function middle(item,objects=scene.objects){
 const boxes=(isStreet(item)?piecesOf(item,objects):Assembly.pavingGroup(objects,item)).map(Rules.bounds)
 if(boxes.length<2)return {at:item.position,odd:0}
 const [l,t,r,b]=[0,1,2,3].map(i=>(i<2?Math.min:Math.max)(...boxes.map(b=>b[i])))
 return {at:[(l+r)/2,(t+b)/2,item.position[2]],odd:(r-l-b+t)/2%100}
}
function turnGround(item,next,objects){
 const {at,odd}=middle(item,objects),turn=(next.rotation-item.rotation+360)%360
 if(at===item.position||!turn)return next
 const [x,y]=R.rot([item.position[0]-at[0],item.position[1]-at[1]],turn),shift=turn%180?odd:0
 next.position=[at[0]+x-shift,at[1]+y+shift,next.position[2]]
 return next
}
// The next direction that suits the streets around the set.
function setTurn(objects,origin,next){
 const {ids}=linked(origin,objects)
 if(Streams.supports(next))ids.add(next.instanceId)
 const {entry,issue,aside}=Streams.supports(next)?Streams.snap(objects,next):Sets.snap(objects.filter(o=>!ids.has(o.instanceId)),next,{origin,snap})
 wall=aside||null
 return issue?{...next,issue}:entry
}
function turnSet(item,next){
 const entry=setTurn(scene.objects,item,next)
 if(samePose(entry,item)){tip('지금 차도에는 이 방향만 맞아요. 차도에서 떼어 놓으면 돌릴 수 있어요.');return}
 const had=signalPosts(),plan=entry.issue?setIssue(entry.issue):planEdit(scene.objects,item,entry)
 if(applyEdit(item,entry,plan))tip(moveDone(had,setDone(entry.code,plan,' ').trim())||selectionHint(entry))
 inspect()
}
$('turnObject').onclick=e=>{if(!e.detail||mapTools.selected())rotateOnce()}
$('turnObject').onpointerdown=e=>{
 if(e.button!==0||!obj()||action)return
 e.preventDefault()
 clearObstacle();peek.clear()
 const old=unpack(snapshot()),b=canvas.getBoundingClientRect()
 const [x,y]=project(middle(obj()).at,scene.view)
 const pivot=[b.left+offset[0]+x*scale,b.top+offset[1]+y*scale]
 const angle=Math.atan2(e.clientY-pivot[1],e.clientX-pivot[0])
 action={mode:'turn',start:[e.clientX,e.clientY],old,pointer:e.pointerId,...linked(obj(),old.objects),angle,pivot,home:turnHome(obj())}
 canvas.setPointerCapture(e.pointerId)
}
// A press that has not left the button is one step, however unsteady the hand.
function onTurnButton(e){
 const b=$('turnObject').getBoundingClientRect()
 return e.clientX>b.left-6&&e.clientX<b.right+6&&e.clientY>b.top-6&&e.clientY<b.bottom+6
}
function turnDrag(e,click=false){
 const {origin,pivot,angle}=action
 const dx=e.clientX-pivot[0],dy=e.clientY-pivot[1]
 if(!click&&Math.hypot(dx,dy)<12)return
 const steps=click?1:Math.round((Math.atan2(dy,dx)-angle)/(Math.PI/2))
 const next=clone(origin)
 if(!click&&canTurnFreely(origin)){
  // Undo isometric foreshortening before measuring a drag in the ground plane.
  const from=Math.atan2((action.start[1]-pivot[1])*Math.sqrt(3)/Bearing.g,action.start[0]-pivot[0])
  const delta=(Math.atan2(dy*Math.sqrt(3)/Bearing.g,dx)-from)*180/Math.PI
  const degrees=Math.round(delta)
  if(degrees%360)applyFacing(next,AtlasMapOrient.split(Bearing.angle(origin)+degrees))
 }else{
  next.rotation=(origin.rotation+steps*90+360)%360
  turnGround(origin,next,action.old.objects)
 }
 if(takesOver(origin.code))Object.assign(next,next.rotation===origin.rotation?origin:setTurn(action.old.objects,origin,next))
 if(Bearing.angle(next)!==Bearing.angle(origin)){
  if(hasAutoDirection(next))fixDirection(next.options)
  if(standsAlone(origin))next.position=[action.home[0],action.home[1],next.position[2]]
 }
 updateHeight(next)
 // The strips of a lot may run either way, so count from where it was.
 previewEdit(next,e,'회전 '+(isPlot(origin)?(next.rotation-origin.rotation+360)%360:Bearing.angle(next))+'°')
 if(!click){
  const [x,y]=project(middle(origin,action.old.objects).at,scene.view)
  $('snapGuide').innerHTML='<g transform="translate('+x+' '+y+') scale('+1/scale+')" stroke="#12695e" stroke-width="1.6">'+
   '<path d="M0 0L'+dx+' '+dy+'" stroke-dasharray="5 4"/><circle r="5" fill="white"/></g>'
 }
}
// A generated landing becomes an ordinary curb.ramp on its first direct
// edit. Preserve the opposite side on the same undo entry.
function detachRamps(item,preferred){
 const active=G.attach(item,G.context(scene.objects))
 const pads=[]
 for(const side of [-1,1]){
  const pad=G.landing(active,side)
  if(!pad)continue
  const offset=R.rot([0,side*((item.options.roadWidthMm||7200)/2+1050)],item.rotation)
  const position=item.position.map((n,j)=>n+offset[j])
  const {version,sha256}=A.items[ramp]
  const tile={...item,code:ramp,version,sha256,instanceId:freshId(),position,
   rotation:(item.rotation+(side===1?180:0))%360,options:{widthMm:item.options.widthMm||3000,walkHeightMm:pad.height}}
  pads.push({side,tile})
 }
 if(!pads.length||scene.objects.length+pads.length>3000){
  obstacle({message:pads.length?'한 장면에는 물체를 3,000개까지 놓을 수 있어요.':'분리할 자동 턱낮춤이 없어요.'})
  return false
 }
 item.options={...item.options,lowering:'off'}
 const tiles=pads.map(p=>p.tile)
 scene.objects.push(...tiles)
 G.settleMany(scene.objects,[item,...tiles],scene.mapShapes)
 selected=(pads.find(p=>p.side===preferred)||pads[0]).tile.instanceId
 piece=null
 return true
}
function splitPaving(item){
 const count=item.options.repeat,step=Modules.step(item.code)
 if(scene.objects.length+count-1>3000){obstacle({message:'한 장면에는 물체를 3,000개까지 놓을 수 있어요.'});return}
 const tiles=Array.from({length:count},(_,i)=>{
  const shift=Bearing.rot([(i-(count-1)/2)*step,0],Bearing.angle(item))
  return {...item,instanceId:i?freshId():item.instanceId,position:item.position.map((v,j)=>v+shift[j]),options:{...item.options,repeat:1}}
 })
 const next=scene.objects.slice()
 next.splice(next.indexOf(item),1,...tiles)
 if(obstacle(Mount.splitSupport(next,item,tiles)))return
 change(()=>{
  scene.objects=next
  G.settleMany(scene.objects,[item,...tiles],scene.mapShapes)
 })
 inspect()
 tip(name(item.code)+' '+count+'칸을 각각 선택할 수 있어요.')
}
$('splitGround').onclick=()=>{
 const item=obj()
 if(!item||action)return
 if(item.options.pavingGroup){
  const group=Assembly.pavingGroup(scene.objects,item)
  change(()=>{for(const tile of group)delete tile.options.pavingGroup})
  inspect()
  tip('보도를 한 칸씩 옮길 수 있어요.')
  return
 }
 if(P.components(item.code)){
  const ids=new Map()
  const children=G.expand(item).parts.map(part=>{
   const {code,position,rotation}=part,m=A.items[code]
   const options={...part.options}
   if(item.options.directionLocked)fixDirection(options)
   if(item.options.liftMm&&position[2]===item.position[2])options.liftMm=item.options.liftMm
   const child={...R.create(freshId(),code,position[0],position[1],rotation,position[2],options),version:m.version,sha256:m.sha256}
   ids.set(part.instanceId,child.instanceId)
   if(item.ink)child.ink=clone(item.ink)
   return child
  })
  change(()=>{
   scene.objects.splice(scene.objects.indexOf(item),1,...children)
   for(const o of scene.objects){
    const m=o.options.mount
    if(m&&ids.has(m.id))m.id=ids.get(m.id)
   }
   selected=children[0].instanceId
  })
  inspect()
  tip(children.length+'개로 분리했어요. 각각 옮기거나 실행 취소로 다시 묶을 수 있어요.')
  return
 }
 if(item.code===paving||Modules.supports(item.code)&&item.options.repeat>1){splitPaving(item);return}
 if(item.code!==R.crossing)return
 const old=unpack(snapshot())
 if(!detachRamps(item,piece?.side))return
 checkpoint(old);render();inspect()
 tip('턱낮춤을 분리했어요. 각 경사와 횡단보도를 따로 옮길 수 있어요.')
}
function removePart(){
 if(!piece)return
 const {kind,i,side}=piece,item=obj()
 if(item.code===R.crossing){
  const old=unpack(snapshot())
  if(!detachRamps(item,side))return
  const tile=obj()
  scene.objects=scene.objects.filter(o=>o!==tile)
  G.settle(scene.objects,tile,null,scene.mapShapes)
  selected=item.instanceId
  checkpoint(old);render();inspect()
  return
 }
 const key={walk:'enabled',ramp:side<0?'lowerA':'lowerB',diagonal:'diagonalEnabled',diagonalRamp:'lowerD'}[kind]
 if(key){
  if(G.arm(item,i)[key]){
   const next=clone(item)
   G.editArm(next,i,{[key]:false})
   applyEdit(item,next)
  }
  tip('이 부분을 숨겼어요. 표시 버튼이나 실행 취소로 복원할 수 있어요.')
 }else tip('모퉁이 보도는 주황 손잡이를 내리면 턱이 없어져요.')
}
$('partTools').onclick=e=>{
 const command=e.target.closest('button')?.dataset.choice
 if(!piece||!command||action)return
 const item=obj(),{i,side}=piece
 if(command==='detach'){$('splitGround').click();return}
 const next=clone(item),a=G.arm(item,i)
 if(command==='clearCuts'){
  next.options.cuts=next.options.cuts.filter(c=>c.i!==i)
  if(!next.options.cuts.length)delete next.options.cuts
 }else if(command==='slope'||command==='follow'){
  const key=side<0?'A':'B',pos='setback'+key+'Mm'
  if(command==='follow')G.editArm(next,i,{[pos]:null})
  else{
   const enabled=!Pieces.geometry(item,piece).active
   const patch={['lower'+key]:enabled}
   if(enabled&&!a.enabled&&!a['manual'+key])patch[pos]=a.setbackMm
   G.editArm(next,i,patch)
  }
 }else if(command==='height'){
  const values=G.allowed(item.code,'walkHeightMm')
  G.editArm(next,i,{walkHeightMm:values[(values.indexOf(a.walkHeightMm)+1)%values.length]})
 }else G.editArm(next,i,{[command]:!a[command]})
 applyEdit(item,next)
 tip(Pieces.geometry(obj(),piece).hint)
}
function beginPart(e,handle){
 const local=Pieces.geometry(obj(),piece)
 action.mode='piece'
 action.origin=clone(obj())
 action.info=handle?local.axes.find(a=>a.key===handle.dataset.grip):piece.kind==='paving'?local.axes[0]:null
 action.side=Number(handle?.dataset.side||1)
 action.world=plane(e,obj().position[2])
 inspect();mark()
 tip(local.hint)
}
function dragPart(e,dx,dy){
 if(!action.moved)return
 const {origin,info,side}=action
 if(origin.code===R.crossing){
  action.parent={id:selected,piece}
  if(!detachRamps(obj(),piece.side))return
  action.detached=true
  Object.assign(action,linked(obj(),scene.objects))
  action.mode=info?'resize':'move'
  if(info)action.info=resizeGrip(obj(),'widthMm',side)
  action.changed=true
  render()
  return
 }
 if(!info&&(!['walk','ramp'].includes(piece.kind)||!Pieces.geometry(origin,piece).active))return
 const step=snapStep(e)
 action.resizeAlt=e.altKey
 const {next,label}=Pieces.drag(origin,piece,info,side,dx,dy,scene.view,scale,project,step,e.altKey)
 previewEdit(next,e,label)
}
// A stroke edits the curb only while its endpoints share a valid run.
const curbHint='파란색 턱을 누르거나 선을 따라 끌어 낮추세요.'
let curbState
function showCurbs(){
 const state=curbState??=Curb.prepare(scene.objects)
 const paths=state.edges.map(e=>{
  const at=t=>project(e.u?[e.line,t,e.top]:[t,e.line,e.top],scene.view).join(',')
  return 'M'+at(e.lo)+'L'+at(e.hi)
 })
 $('highlight').innerHTML='<path data-curbs d="'+paths.join('')+'" fill="none" stroke="#0672dc" stroke-linecap="round" stroke-width="'+4/scale+'" opacity=".72"/>'
}
const curbReach=()=>clamp(10/scale,230,650)
function invalidCurb(e,issue){
 Align.clear()
 $('ghost').replaceChildren()
 const p=plane(e)
 const [x,y]=project(p,scene.view)
 const patch=R.create('',ramp,p[0],p[1],turn,p[2],{widthMm:draft.widthMm||1800})
 $('snapGuide').innerHTML='<g data-curb="invalid">'+footprint(patch,true)+
  '<g transform="translate('+x+' '+y+') scale('+1/scale+')"><circle r="10" fill="#d62935" stroke="white" stroke-width="1.5"/><path d="M-4 -4L4 4M-4 4L4 -4" stroke="white" stroke-width="2.3"/></g></g>'
 obstacle(issue)
 if(action)readout(e,'여기에는 놓을 수 없어요',true)
 return null
}
function lowerPreview(e,begin=false){
 const p=plane(e),step=snapStep(e),widthMm=draft.widthMm||1800
 const dragged=action&&Math.hypot(e.clientX-action.start[0],e.clientY-action.start[1])>4
 const start=dragged&&action.anchor
 // The canvas captures the pointer during a drag. Keep the same physical
 // walking surface for the preview and release, including touch taps.
 const host=obj(drawnAt(e)?.closest('#draw .unit')?.dataset.id??null)
 if(!start&&host?.code===ramp)return invalidCurb(e,{message:'이미 낮춘 구간이에요.'})
 const insideReach=host?.code===paving&&!host.options.site?(host.options.walkWidthMm??3000)/2+240:0
 curbState??=Curb.prepare(scene.objects)
 const find=(state,reach,insideReach)=>Curb.hit(state,p,reach,step,start,{includeOccupied:true,insideReach})
 // A press near a kerb means that kerb, and a hand that strays from the line
 // still follows the one it started on.
 const hit=find(curbState,curbReach(),insideReach)||(start?.edge?find({...curbState,edges:[start.edge],junctions:[],lowered:[]},8000,8000):
  !start&&find(curbState,Math.max(curbReach(),2500),3300))
 if(hit?.occupied)return invalidCurb(e,{message:'이미 낮춘 구간이에요.'})
 if(begin)action.anchor=hit
 const cut=Curb.plan(start||hit,hit,widthMm)
 if(!cut)return invalidCurb(e,{message:start?'같은 턱을 따라 끌어 주세요.':
  onMapWalk(p)?mapWalkParts:
  !curbState.edges.length&&!curbState.junctions.length?'차도 가장자리에 턱이 있는 보도를 먼저 깔아 주세요.':curbHint})
 const parts=cut.parts||[]
 const entries=parts.map(({entry},i)=>({...entry,instanceId:'preview-'+i}))
 const removed=new Set(parts.flatMap(p=>p.replace))
 const issue=entries.map(o=>Rules.check(scene.objects,null,o)).find(Boolean)||
  (cut.after?Mount.surfaceIssue(scene.objects,[cut.after]):
   Mount.surfaceIssue(scene.objects.filter(o=>!removed.has(o)).concat(entries)))
 if(issue||scene.objects.length+entries.length-removed.size>3000){
  return invalidCurb(e,issue||{message:'한 장면에는 물체를 3,000개까지 놓을 수 있어요.'})
 }
 clearObstacle()
 $('ghost').innerHTML=entries.length?compose(arrange(entries,scene.view)):''
 // A junction owns dozens of signals and tiles. Highlight just the
 // selected return, so the other three corners remain readable.
 Align.show({host:true,ids:cut.after?[]:cut.ids,lines:cut.paths.filter(line=>line.length===2)},project,scene.view,scale)
 $('snapGuide').innerHTML='<g data-curb="valid" fill="none" stroke-linecap="round" stroke-linejoin="round">'+cut.paths.map(path=>{
  const d='M'+path.map(q=>project(q,scene.view).join(' ')).join('L')
  return '<path d="'+d+'" stroke="'+(cut.after?'#ff4799':'white')+'" stroke-width="'+8/scale+'"/><path d="'+d+'" stroke="#07896c" stroke-width="'+5/scale+'"/>'
 }).join('')+'</g>'
 const message='턱낮춤 '+Words.size(cut.length)
 tip(message+' · '+(action?'손을 떼면 낮아져요.':'누르거나 턱을 따라 끌어 주세요.'))
 if(action)readout(e,message)
 return cut
}
function finishLower(e){
 const cut=lowerPreview(e)
 $('ghost').replaceChildren()
 if(cut){
  change(()=>{
   if(cut.after)applyPlan({changes:[cut.after]})
   else{
    const changed=[]
    for(const {entry,replace} of cut.parts){
     const first=replace[0]
     scene.objects=scene.objects.filter(o=>!replace.includes(o))
     const {version,sha256}=A.items[ramp]
     const item={...first,...entry,instanceId:first?.instanceId||freshId(),version,sha256}
     scene.objects.push(item)
     changed.push(...replace,item)
    }
    G.settleMany(scene.objects,changed,scene.mapShapes)
   }
  })
  tip('턱 '+Words.size(cut.length)+' 구간을 낮췄어요. 이어서 낮추거나 완료를 누르세요.')
 }else tip('바뀐 턱이 없어요. 파란색으로 표시된 턱을 눌러 주세요.')
 endGesture()
}
function mapSiteBrush(e){
 return pick===paving&&draft.site&&scene.mapShapes?.length&&!e.altKey
}
function previewMapSite(e,state,end){
 const S=AtlasMapSites
 const result=S.plan(scene.mapShapes,state,draft.walkHeightMm??150,end,true,Math.max(600,10/scale))
 $('ghost').replaceChildren()
 Align.clear()
 const {shape,issue,joined}=result,known=result.index!=null&&!joined
 $('snapGuide').innerHTML=shape?S.guide(result,scene.mapShapes,scene.view,project,scale):''
 const size=shape&&'대지 '+Math.round(S.open(shape,scene.mapShapes)/1e6).toLocaleString('ko')+' m²'+(joined?' · 기존 대지와 합침':'')
 if(action){
  readout(e,issue?'놓으면 취소돼요':known?'기존 대지':size,!!issue)
  if(end)tip(issue||siteTip)
 }
 else tip(issue||(known?'이미 대지가 있어요. 누르면 선택하고, 밖으로 끌면 넓어져요.':size+' · 누르면 채우고, 끌면 그만큼만 깔아요.'))
 return {...result,known}
}
function finishMapSite(e){
 const moved=action.moved||Math.hypot(e.clientX-action.start[0],e.clientY-action.start[1])>4
 const {known,issue,...site}=previewMapSite(e,action.state,moved?plane(e):null)
 // A tap picks the lot that is there. A drag that stays on it adds nothing.
 if(known&&!moved){openMapPiece({id:site.shape.assetId});return}
 leaveMapPiece(known?'이미 대지가 있는 자리예요. 대지 밖까지 끌면 넓어져요.':issue,()=>mapTools.placeSite(site),()=>
  site.joined?'기존 대지와 하나로 합쳤어요. 이어서 깔거나 완료를 누르세요.':'대지를 깔았어요. 이어서 깔거나, 완료를 누르면 높이와 표면을 바꿀 수 있어요.')
}
// What is seen of these tiles. Only its outside receives the selection stroke.
function pavingOverlay(tiles,mode){
 const {plots}=G.context(scene.objects),levels=new Map()
 for(const o of tiles.flatMap(o=>plots.get(o.instanceId)||[o])){
  const z=o.position[2]+(o.options.walkHeightMm??150)
  if(!levels.has(z))levels.set(z,[])
  levels.get(z).push(o)
 }
 const at=(p,z)=>project([...p,z],scene.view).join(','),cells=[],edges=[]
 for(const [z,list] of levels){
  const {rings,lines}=Plots.trace(list)
  for(const ring of rings)cells.push('M'+ring.map(p=>at(p,z)).join('L')+'Z')
  for(const [p,q] of lines)edges.push('M'+at(p,z)+'L'+at(q,z))
 }
 const color='#087964'
 return '<g data-paving="'+mode+'"><path d="'+cells.join('')+'" fill="'+color+'" fill-opacity=".13" stroke="'+color+'" stroke-opacity="'+(tiles.every(isPlot)?0:.33)+'" stroke-width="'+.7/scale+'"/>'+
  '<path d="'+edges.join('')+'" stroke="'+color+'" stroke-width="'+2/scale+'" fill="none"/></g>'
}
function appendPaving(tiles,group){
 const {version,sha256}=A.items[paving]
 for(const tile of tiles){
  Object.assign(tile,{instanceId:freshId(),version,sha256})
  if(group)tile.options.pavingGroup=group
  if(draft.paver&&pick===paving&&!tile.options.site)tile.options.paver=draft.paver
  scene.objects.push(tile)
 }
 G.settleMany(scene.objects,tiles,scene.mapShapes)
}
// A strip, a filled area and a lot are one stroke each. The scene shows the
// result while the hand moves, always planned from the scene at pointerdown.
const Walks=window.AtlasWalkStroke
const pavingSeed=([x,y])=>R.create(prospectiveId(),paving,x,y,turn,0,{...draft})
// A lot that is drawn from the top of a raised one goes on at that height.
function brushLevel(e){
 const {terraces}=draft.site?G.context(scene.objects):{}
 return terraces&&window.AtlasTerraces.under(terraces,z=>plane(e,z),()=>0)?.point[2]||0
}
function pavingStroke(e,objects,level=brushLevel(e)){
 const step=snapStep(e),point=plane(e,level)
 point[2]=0
 return Walks.start(objects,pavingSeed(point),point,{snap:!!step,step:step||100,slack:24/scale,area:paveArea,
  corners:step?G.context(objects).network.corners:[],bends:G.context(objects).network.bends})
}
// Between two walks less than one cell apart the drag widens one of them.
function pavingGap(e,objects){
 if(draft.site||!snapStep(e))return
 const point=plane(e),stroke=Paver.start(objects,pavingSeed(point),point)
 return stroke.gap&&stroke
}
// Any other gap is shown first and only filled with the button. `spot` is all that is
// kept of it: the plan is made anew from the scene each time, also when it is applied.
const gapSpot=e=>draft.site||!snapStep(e)||scene.mapShapes?.length?null:
 {point:plane(e,draft.walkHeightMm??150),slack:Math.min(300,8/scale)}
function gapFill(spot){
 const found=spot&&Paver.between(scene.objects,spot.point,spot.slack)
 if(!found||found.message)return found
 if(found.changes)return {...found,preview:[found.changes[0]]}
 const tile=pavingSeed(spot.point),{corners,bends}=G.context(scene.objects).network
 tile.options.walkHeightMm=found.height
 const stroke=Walks.start(scene.objects,tile,spot.point,{area:true,corners,bends})
 stroke.box=found.box
 const {tiles,issue}=Walks.plan(stroke)
 return tiles.length&&!issue?{...found,tiles,preview:tiles}:null
}
const fillSize=({width,length})=>'틈 '+Words.size(Math.floor(width+.01))+' × '+Words.size(Math.floor(length+.01))
function drawFill(){
 const fill=filling&&gapFill(filling)
 if(!fill?.preview)filling=null
 $('gapOffer').hidden=!filling
 if(!filling)return
 const old=fill.changes&&fill.preview[0].instanceId
 obstacle(null)
 $('ghost').innerHTML=compose(arrange(fill.preview,scene.view,false,scene.objects.filter(o=>o.instanceId!==old)))
 $('snapGuide').innerHTML=pavingGuide({tiles:fill.tiles||[],skipped:[],box:fill.box,height:fill.height})
 lastGhost=''
}
function dropFill(){
 if(!filling)return false
 filling=null
 $('gapOffer').hidden=true
 $('ghost').replaceChildren();$('snapGuide').replaceChildren()
 return true
}
function applyFill(){
 const fill=filling&&gapFill(filling)
 dropFill()
 if(!fill?.preview)return
 change(()=>{
  if(fill.changes)applyPlan({changes:fill.changes})
  else appendPaving(fill.tiles,fill.tiles.length>1?crypto.randomUUID():null)
 })
 tip(fillSize(fill)+'를 보도로 메웠어요. 실행 취소를 한 번 누르면 되돌아가요.')
}
$('fillGap').onclick=()=>applyFill()
$('leaveGap').onclick=()=>{dropFill();tip(pavingTip())}
function pavingIssue({issue}){
 if(!issue)return null
 const what=draft.site?'대지':'보도'
 if(issue.full)return {message:'한 장면에는 물체를 3,000개까지 놓을 수 있어요.'}
 if(issue.asphalt)return {message:'차도 위에는 보도를 깔 수 없어요. 차도 옆에서 끌어 보세요.'}
 if(issue.hidden)return {message:takenBy(issue.hidden)+' 자리예요. 빈 곳까지 끌어 보세요.'}
 if(issue.solid)return {message:takenBy([issue.blockerId])+' 자리예요. 비어 있는 곳에서 끌어 보세요.',blockerId:issue.blockerId}
 return {message:'이미 '+what+'가 깔려 있어요. 빈 곳에서 끌어 보세요.'}
}
// What the brush went around, for example 건물 or 건물과 사거리.
function takenBy(ids){
 const names=[...new Set(ids.map(id=>obj(id)||action?.old.objects.find(o=>o.instanceId===id)).filter(Boolean).map(Rules.nameOf))]
 return names.length>2||!names.length?'막힌':names.length>1?Rules.josa(names[0],'와','과')+' '+names[1]:names[0]
}
function pavingLabel({box,length,width,skipped,under=[],joined}){
 const size=box?metres(box[2]-box[0])+' × '+metres(box[3]-box[1])+' m':Words.size(length)+' · 폭 '+Words.size(width)
 const free=skipped.map(s=>s.id).concat(under)
 return (draft.site?'대지 ':'보도 ')+size+(joined?' · 기존 대지와 합침':'')+(free.length?' · '+takenBy(free)+' 자리 비움':'')
}
// What stays free is marked, and so is the rectangle that the hand spans.
function pavingGuide({tiles,skipped,box,joined,height}){
 const z=height??(joined?.find(G.raised)||{options:draft}).options.walkHeightMm??150,color='#087964'
 const shape=([l,t,r,b],attributes)=>'<polygon points="'+[[l,t],[r,t],[r,b],[l,b]].map(([x,y])=>project([x,y,z],scene.view).join(',')).join(' ')+'" stroke-width="'+1.6/scale+'" '+attributes+'/>'
 return (tiles.length?pavingOverlay(joined||tiles,'range'):'')+
  (box?shape(box,(draft.site?'data-site="preview"':'data-paving-range="'+tiles.length+'"')+' stroke="'+color+'" stroke-dasharray="'+6/scale+' '+3/scale+'" fill="none"'):'')+
  skipped.map(s=>shape(s.box,'data-paving-skip stroke="#d42835" fill="#d42835" fill-opacity=".18"')).join('')
}
// A lot drawn over another one becomes part of it. Under a street or a walk it
// leaves the ground to them, and where nothing of it would be seen there is none.
function layLotTiles(plan){
 const {tiles,boxes}=plan,{objects}=action.old
 if(!tiles.length)return
 const lots=Plots.hosts(boxes,objects,tiles[0].position[2])
 if(lots.length){
  const group=lots[0].options.pavingGroup||(action.group??=crypto.randomUUID())
  scene.objects=Plots.unite(scene.objects,tiles,lots,group)
  plan.tiles=scene.objects.slice(objects.length)
  plan.joined=scene.objects.filter(o=>o.options.pavingGroup===group)
 }
 else if(tiles.length>1)for(const tile of tiles)tile.options.pavingGroup=action.group??=crypto.randomUUID()
 const {plots}=G.context(scene.objects)
 plan.under=[...new Set(plan.tiles.flatMap(o=>plots.by.get(o.instanceId)||[]))]
 if(plan.tiles.every(o=>plots.get(o.instanceId)?.length===0)){
  plan.issue={hidden:plan.under}
  plan.tiles=[]
  scene.objects=objects
 }
}
function paintPaving(e){
 const {stroke,old,ids}=action
 for(const sample of action.path.splice(0))Walks.extend(stroke,plane(sample,action.level))
 const plan=Walks.plan(stroke)
 const key=JSON.stringify([plan.tiles,plan.box,plan.skipped,plan.issue])
 if(key!==action.planKey){
  const {version,sha256}=A.items[paving]
  action.planKey=key
  for(const [i,tile] of plan.tiles.entries())Object.assign(tile,{instanceId:ids[i]??=freshId(),version,sha256})
  scene.objects=old.objects.concat(plan.tiles)
  if(draft.site)layLotTiles(plan)
  const {tiles}=plan,issue=pavingIssue(plan)
  Object.assign(action,{plan,issue,tiles,changed:tiles.length>0,last:tiles.at(-1)})
  render()
  $('snapGuide').innerHTML=pavingGuide(plan)
  obstacle(issue)
 }
 const {tiles}=action
 readout(e,tiles.length?pavingLabel(action.plan):'놓을 자리가 없어요',!tiles.length)
}
function finishPaving(e){
 if(Math.hypot(e.clientX-action.start[0],e.clientY-action.start[1])>4)action.moved=true
 if(!action.moved&&action.fill){
  filling=action.fill
  endGesture()
  if(filling)tip('초록으로 보이는 틈만 메워요. ‘메우기’를 누르면 깔려요.')
  return
 }
 if(!action.moved&&action.refused){
  const {refused}=action
  endGesture()
  obstacle(refused)
  return
 }
 if(!action.moved&&action.existing){
  // A tap on an existing walk or lot selects it, a drag from there goes on.
  setTool('pointer');selected=action.existing;junctionRef=pickIntersection(e,obj());inspect()
  tip(selectionHint(obj()))
  endGesture()
  return
 }
 if(action.moved)action.path.push(e)
 paintPaving(e)
 const {tiles,plan,issue,old}=action,site=draft.site
 if(tiles.length){
  if(tiles.length>1&&!site){
   const group=crypto.randomUUID()
   for(const tile of tiles)tile.options.pavingGroup=group
  }
  // Only now lift what stands on the new ground. Keep the undo snapshot.
  scene.objects=scene.objects.map(o=>G.settles(o.code)?{...o,position:[...o.position]}:o)
  G.settleMany(scene.objects,tiles,scene.mapShapes)
  checkpoint(old)
  render()
  const what=site?'대지를':'보도를'
  tip(plan.issue?.full?issue.message:plan.skipped.length?takenBy(plan.skipped.map(s=>s.id))+' 자리는 비우고 '+what+' 깔았어요.':
   plan.joined?'기존 대지와 하나로 합쳤어요. 이어서 그리거나 완료를 누르세요.':
   plan.under?.length?takenBy(plan.under)+' 자리는 비우고 대지를 깔았어요.':
   site?scene.objects.some(Rules.isBuilding)?'대지를 깔았어요. 이어서 그리거나 완료를 누르세요.':'대지를 깔았어요. 건물을 골라 올려 보세요.':
   !site&&Hills.parted(tiles,old.objects).length?'산을 갈라 보도를 냈어요. 보도를 지우면 산이 다시 이어져요.':
   '보도를 깔았어요. 이어서 그리거나, 완료를 누르면 폭과 위치를 바꿀 수 있어요.')
 }else tip(issue?.message||'놓을 자리가 없어요. 조금 더 길게 끌어 보세요.')
 endGesture()
}
// A line follows the full pointer path along the gap.
function paintGap(events){
 const {stroke}=action,changes=events.flatMap(e=>Paver.extend(stroke,e?plane(e,stroke.origin[2]):stroke.origin).changes)
 if(changes.length){
  action.changed=true
  action.count+=changes.filter(o=>o.code===paving).length
  applyPlan({changes})
  render()
 }
 const e=events.at(-1)
 if(e)readout(e,'틈 메우기 · '+action.count+'칸')
}
// Collect every input sample, but rebuild the joined surface only once per
// frame. Each preview is computed against the scene at pointerdown, so a
// shortened or cancelled stroke cannot destroy an old road or its ID.
const Roads=window.AtlasRoadStroke,Joins=window.AtlasRoadJoins
const joinName={bend:'모퉁이',tee:'삼거리',cross:'사거리'}
// A long street is stored in several pieces and reads as one.
const joinsOf=id=>{
 const {byId}=G.context(scene.objects).network
 return piecesOf(obj(id)).flatMap(o=>byId.get(o.instanceId)?.info||[])
}
const isTight=({kind,radius,target})=>kind!=='bend'&&radius>=100&&radius<target
// The junction that is furthest below the radius its streets should have.
const tightest=id=>joinsOf(id).filter(isTight).sort((a,b)=>a.radius/a.target-b.radius/b.target)[0]
function roadInfo(id){
 const joins=joinsOf(id)
 // Two junctions of a kind read alike, so they are named once.
 const notes=joins.map(({kind,radius,target})=>kind!=='bend'&&radius<100?joinName[kind]+' 모서리를 둥글릴 자리가 없어요':
  joinName[kind]+' 반경 '+Words.size(radius)+(isTight({kind,radius,target})?' · 기준 '+Words.size(target)+'보다 작아요':''))
 return [...new Set(notes)].join(' / ')
}
// The street brush turns with the hand. R first keeps it to one direction,
// then to the other, then lets it turn again.
function turnRoad(){
 roadTurns=(roadTurns+1)%3
 if(roadTurns)fixDirection(draft)
 else delete draft.directionLocked
 turn=((lastFacing?.rotation??turn)+90)%360
 lastFacing=null
 inspect()
 tip(roadTip())
}
function roadTip(){
 if(!draft.directionLocked)return '곧게 끌면 곧은 길이 돼요. 길은 바닥의 가로나 세로로 놓이고, 누른 채 꺾으면 따라 꺾여요.'
 return '한 방향으로만 곧게 그려요. '+(compactTools()?'방향 단추를':'R을')+' 누르면 '+(roadTurns===1?'방향이 바뀌어요.':'다시 꺾을 수 있어요.')
}
function roadArrow(){
 const [[a,b],[c,d]]=[[0,0],R.rot([1000,0],turn)].map(([x,y])=>project([x,y,0],scene.view))
 return ['→','↘','↓','↙','←','↖','↑','↗'][(Math.round(Math.atan2(d-b,c-a)/(Math.PI/4))+8)%8]
}
// Preview whole fixed-size modules. A single gesture owns a single history
// entry, even when a very long stroke is stored as several strips.
function startModules(e){
 // Drawn on from the spot of the last press, a row begins with the piece that is there.
 const again=tappedAgain(e),objects=action.old.objects
 const seed=again&&!Paths.supports(pick)?{...clone(obj(again)),instanceId:prospectiveId()}:underPointer(e)
 if(Paths.supports(seed.code)&&!seed.options.mount){
  action.mode='invalid'
  obstacle(mountIssue(seed))
  $('snapGuide').innerHTML=footprint(seed,true)
  return
 }
 Object.assign(action,{
  mode:'modules',seed,origin:plane(e,seed.position[2]),path:[],ids:[],
  stroke:Paths.supports(seed.code)?Paths.start(objects,seed):null,
  layout:G.mounted(seed.code)?G.context(objects):null,
  from:rowEnd(e),again
 })
 workspace.classList.add('manipulating')
 Align.clear()
 paintModules(e)
}
// A row is made of whole pieces and seldom ends right under the hand. A stroke
// that begins where the last one was released still goes on from its end.
let lastRow=null
function rowEnd(e){
 const item=lastRow?.code===pick&&obj(lastRow.id)
 if(!item)return null
 const b=canvas.getBoundingClientRect(),[x,y]=project(lastRow.hand,scene.view)
 if(Math.hypot(b.left+offset[0]+x*scale-e.clientX,b.top+offset[1]+y*scale-e.clientY)>(e.pointerType==='touch'?28:14))return null
 return lastRow.end
}
function paintModules(e){
 // The second press of a double click opens the piece of the first one, also where
 // that one had to step aside.
 if(action.again&&!action.moved)return
 const {seed,old,origin,stroke,ids,path,layout}=action
 // A snap can have displaced the seed by more than half a cell. Use the
 // mouse's travel, not its absolute position, to avoid an extra first cell.
 function destination(event){
  const point=plane(event,origin[2])
  return seed.position.map((v,i)=>i<2?v+point[i]-origin[i]:v)
 }
 let result
 if(stroke){
  for(const sample of path.splice(0))if(sample!==e)Paths.extend(stroke,destination(sample))
  result=Paths.extend(stroke,destination(e))
 }else result=Rows.plan(old.objects,seed,destination(e),layout,snapStep(e)&&{hand:origin,last:action.from,reach:clamp(24/scale,350,1500)},(item,row)=>onMap(item)||row&&overEdge(item))
 const {items,existing,left}=result
 const invalid=stroke&&Mount.fitTactile(items,old.objects)
 const issue=invalid||result.issue
 // Treat a path as one edit. An excursion off the pavement is only a
 // preview, so drawing back onto it can still restore the valid path.
 if(invalid){
  const tail=items.at(-1)||seed
  action.changed=false;action.items=[];action.existing=null;action.key=null
  scene.objects=old.objects.slice()
  render()
  $('snapGuide').innerHTML=footprint(tail,true)
  obstacle(issue);readout(e,'보도 안에서 그려 주세요',true)
  return
 }
 const key=JSON.stringify(result)
 if(key===action.key)return
 action.key=key
 action.changed=items.length>0
 action.existing=existing
 let count=0
 for(const [i,item] of items.entries()){
  const {version,sha256}=A.items[item.code]
  Object.assign(item,{instanceId:ids[i]??=freshId(),version,sha256})
  if(scene.mapShapes?.length&&layout&&!item.options.mount)item.position[2]=surfaceAt(G.surface(old.objects,item.position,null,layout),item.position).z+(item.options.liftMm||0)
  count+=item.options.repeat||1
 }
 action.items=items
 action.count=count
 action.left=left
 scene.objects=old.objects.concat(items)
 render()
 const tail=items.at(-1)||seed
 $('snapGuide').innerHTML=Modules.outline(tail,project,scene.view,scale)
 obstacle(issue)
 const text=issue?'놓으면 취소돼요':existing?'기존 칸':Modules.label(seed.code,count)+(left?' · '+left.length+'칸 비움':'')
 readout(e,text,!!issue)
}
// The cell that a click would lay. Nothing is shown where a stroke may start
// but a click lays nothing, such as on an existing walk or in the street.
function hoverPaving(e){
 // The gap that waits for its button stays in view on the way there.
 if(filling)return
 const objects=scene.objects,gap=pavingGap(e,objects)?.gap,fill=gap?null:gapFill(gapSpot(e)),old=gap?gap.preview:fill?.changes?.[0]
 const tiles=gap?[gap.preview]:fill?fill.preview||[]:Walks.plan(pavingStroke(e,objects)).tiles
 const key=JSON.stringify([tiles,scene.view])
 clearObstacle();Align.clear();$('snapGuide').replaceChildren()
 if(key!==lastGhost||!$('ghost').firstChild){
  $('ghost').innerHTML=tiles.length?compose(arrange(tiles,scene.view,false,old?objects.filter(o=>o.instanceId!==old.instanceId):objects)):''
  lastGhost=key
 }
 tip(gap?'보도 사이 틈 메우기 · 틈을 따라 끌어 보세요.':fill?.preview?fillSize(fill)+' · 누르면 메울 자리를 먼저 보여 줘요.':draft.site?siteTip:pavingTip())
 // Where no slab can go, none is shown, and a tap lays none.
 if(fill?.message)obstacle(fill)
}
function finishModules(e){
 if(action.again&&!action.moved){
  const id=action.again
  endGesture();reopen(id,e)
  return
 }
 paintModules(e)
 const {changed,items,count,existing,moved,seed,old,left,origin}=action
 lastRow=null
 if(changed&&moved){
  const item=items.at(-1),hand=plane(e,origin[2]),at=Rows.frame(item),half=Modules.step(pick)*(item.options.repeat||1)/2
  lastRow={code:pick,id:item.instanceId,hand,end:at.world(at.local(hand)[0]<at.local(origin)[0]?-half:half)}
 }
 if(changed){
  if(seed.code.startsWith('curb.')){
   scene.objects=scene.objects.map(o=>G.settles(o.code)?{...o,position:[...o.position]}:o)
   G.settleMany(scene.objects,items,scene.mapShapes)
  }
  checkpoint(old)
  if(!moved){action.last=items[0];keepTap(e)}
  render()
  const names=[...new Set((left||[]).map(l=>l.name||Rules.nameOf(obj(l.blockerId))))]
  tip(names.length?(names.length>1?'다른 시설과':Rules.josa(names[0],'와','과'))+' 겹치는 '+left.length+'칸은 비워 두고 놓았어요.':
   Modules.label(seed.code,count)+' 배치 · 계속 그리거나 완료를 누르세요.')
 }else if(!moved&&existing){
  setTool('pointer');selected=existing;inspect()
  tip(selectionHint(obj()))
 }
 endGesture()
}
function startRoad(e){
 action.mode='road'
 action.again=tappedAgain(e)
 // A finger sees no preview before it touches. On a street it only picks that one.
 const id=e.pointerType==='touch'&&e.target.closest('.unit')?.dataset.id
 if(id&&(obj(id)?.code==='road.straight'||Sets.is(obj(id)?.code)))action.existing=id
 strokeFrom(e)
 action.path=[]
 workspace.classList.add('manipulating')
 Align.clear()
 $('snapGuide').replaceChildren()
 if(!action.existing&&!action.again)paintRoad(e)
}
// A stroke that begins here. As long as the hand has not moved it is one piece, `tap`.
function strokeFrom(e,first=underPointer(e,true),tap=streetPiece(first,e)){
 first.instanceId=tap.instanceId=freshId()
 const axis=draft.directionLocked?turn%180?1:0:null
 for(const o of [first,tap])delete o.options.directionLocked
 // The arms of a junction set guide the stroke like streets do.
 action.arms=Sets.streets(action.old.objects)
 const walls=Spot.taken(action.old.objects.filter(o=>o.code!=='road.straight'),first)
 action.stroke=Roads.start(first,action.old.objects.concat(action.arms),snap&&!e.altKey,{slack:24/scale,step:snapStep(e)||100,axis,tap,walls,hand:plane(e,first.position[2])})
 action.roadIds=[first.instanceId]
}
// The scene as it would be with this stroke, or what is in its way. With
// `clear` a new street takes the place of anything but a building or a street.
// A sidewalk only loses the ground under the street, and a crossing first tries
// to move along its own street, out of the junction.
function testRoads(plan,clear){
 const {roads,remove}=Sets.outside(plan,action.arms,action.stroke.first)
 const {old,roadIds}=action,replaced=new Set(remove),cleared=[],shifted=new Map(),fresh=spare(old.objects)
 const sliced=new Set(),pieces=new Set(),crumbs=[]
 const {version,sha256}=A.items['road.straight']
 let kept=old.objects.filter(o=>!replaced.has(o.instanceId)),proposal,issue,last
 const removed=old.objects.filter(o=>replaced.has(o.instanceId))
 for(const [i,r] of roads.entries()){
  if(!r.instanceId)r.instanceId=roadIds[i]??=freshId()
  Object.assign(r,{version,sha256})
 }
 const ids=new Set(roads.map(r=>r.instanceId))
 for(;;){
  issue=kept.length+roads.length>3000?{message:'한 장면에는 물체를 3,000개까지 놓을 수 있어요.'}:null
  proposal=kept.slice()
  for(const r of roads){
   if(issue)break
   // Include previous legs of this stroke so a tight U cannot overlap
   // itself. The next pointer sample rechecks the whole path from scratch.
   issue=Rules.check(proposal,old.objects.find(o=>o.instanceId===r.instanceId),r,{stroke:true})
   proposal.push(r)
   last=r
  }
  if(!issue&&roads.length&&proposal.some(Overpass.supports)){
   // A bridge blocks nothing. It moves along its own street, out of the junction.
   const way=Overpass.giveWay(old.objects,proposal,roads.map(Rules.bounds))
   for(const o of way.moved)shifted.set(o.instanceId,o)
   for(const o of way.lost.concat(way.cleared)){cleared.push(o);shifted.delete(o.instanceId)}
   proposal=way.objects
   kept=proposal.slice(0,-roads.length)
  }
  // Check visibility against the complete path after replacing old legs.
  if(!issue&&roads.length)issue=Rules.pavingLoss(old.objects,proposal)||Rules.streamIssue(old.objects,proposal,roads)||crossingRoadIssue(old.objects,proposal)||Mount.surfaceIssue(proposal,[],removed,roads)
  const blocker=issue?.blockerId&&kept.find(o=>o.instanceId===issue.blockerId)
  if(!blocker){
   if(issue&&ids.has(issue.blockerId))issue={self:true,message:'되돌아온 차도가 앞 구간과 겹쳐요. 간격을 조금 더 벌려 주세요.'}
   break
  }
  // A street ends in front of a building and at the edge of a junction set.
  const ring=Rules.footprint(blocker),set=Sets.is(blocker.code),solid=takesOver(blocker.code)||Rules.isBuilding(blocker)
  issue={...issue,solid,box:set?Sets.under(blocker,Rules.bounds(last)):[0,1].map(i=>Math.min(...ring.map(p=>p[i]))).concat([0,1].map(i=>Math.max(...ring.map(p=>p[i]))))}
  issue.soft=!solid&&!blocker.code.startsWith('road.')
  if(!clear||!issue.soft)break
  if(blocker.code===paving&&!pieces.has(blocker.instanceId)){
   const parts=Sets.trim(blocker,roads.map(Rules.bounds),fresh,crumbs)
   sliced.add(blocker.instanceId)
   for(const part of parts)pieces.add(part.instanceId)
   kept=kept.flatMap(o=>o===blocker?parts:[o])
   for(let seam;(seam=Mount.splitSupport(kept,blocker,parts));){
    cleared.push(old.objects.find(o=>o.instanceId===seam.blockerId))
    kept=kept.filter(o=>o.instanceId!==seam.blockerId)
   }
   continue
  }
  const place=blocker.code===R.crossing&&!shifted.has(blocker.instanceId)&&
   Snap.crossingFit(blocker,proposal.filter(o=>o.code==='road.straight'),0,25000)
  if(place){
   const next={...blocker,position:place.position.map(Math.round),options:place.options}
   shifted.set(blocker.instanceId,next)
   kept=kept.map(o=>o===blocker?next:o)
   continue
  }
  if(!pieces.has(blocker.instanceId))cleared.push(old.objects.find(o=>o.instanceId===blocker.instanceId))
  shifted.delete(blocker.instanceId)
  kept=kept.filter(o=>o!==blocker)
 }
 if(!issue&&crumbs.length){
  const whole=Sets.join(kept,crumbs,roads.map(Rules.bounds),fresh)
  for(const [from,to] of whole?.edited||[]){
   if(from&&!pieces.has(from.instanceId))sliced.add(from.instanceId)
   pieces.add(to.instanceId)
  }
  if(whole){
   kept=whole.objects
   proposal=kept.concat(roads)
  }
 }
 if(!issue&&pieces.size){
  // Beside a kerb a hand's breadth of paving is a leftover, not a sidewalk.
  const thin=new Set(Plots.slivers(kept.filter(o=>o.code===paving&&!o.options.site&&!o.options.mapAngleDeg),pieces))
  if(thin.size){
   kept=kept.filter(o=>!thin.has(o))
   proposal=kept.concat(roads)
  }
 }
 const left=kept.filter(o=>pieces.has(o.instanceId))
 const cut=old.objects.filter(o=>sliced.has(o.instanceId))
 // A sidewalk that lies under the street altogether is gone, not cut.
 if(!left.length)cleared.push(...cut.splice(0))
 return {roads,remove,issue,proposal,removed,cleared,shifted:[...shifted.values()],retained:kept.length,sliced:cut.concat(left)}
}
function paintRoad(e){
 const {stroke,old,path}=action
 for(const sample of path.splice(0))Roads.extend(stroke,plane(sample,stroke.first.position[2]))
 const {roads,remove,issue,proposal,removed,cleared,shifted,sliced,retained,stopped,trimmed,beside}=Roads.fit(stroke,testRoads)
 const key=JSON.stringify([roads,remove,cleared.length,sliced.length,shifted,!!issue])
 if(key===action.planKey)return
 action.planKey=key
 action.removed=removed
 action.cleared=cleared
 action.sliced=sliced
 action.beside=beside||!action.moved&&joint==='beside'
 action.shifted=shifted
 action.stopped=stopped&&Rules.nameOf(obj(stopped.blockerId)||old.objects.find(o=>o.instanceId===stopped.blockerId))
 action.trimmed=trimmed
 action.roadIssue=issue
 action.changed=!issue&&roads.length>0
 action.last=action.changed?roads.at(-1):null
 action.roads=roads
 scene.objects=action.changed?proposal:old.objects
 if(action.changed){
  Inter.rebind(old.objects,scene.objects,removed)
  action.roads=scene.objects.slice(retained)
 }
 render()
 foretell()
 $('snapGuide').innerHTML=(issue?roads:cleared).map(r=>footprint(r,true)).join('')
 if(obstacle(issue)){readout(e,'놓으면 취소돼요',true);return}
 const length=roads.reduce((n,r)=>n+(r.options.lengthMm||7200*(r.options.repeat||1)),0)
 const joints=action.last?[...new Set(G.context(scene.objects).network.byId.get(action.last.instanceId)?.info.map(j=>joinName[j.kind]))]:[]
 const note=stopped?action.stopped+' 앞까지':trimmed?'겹친 곳 빼고':cleared.length?takenPlace(cleared)+' 지움':shifted.length?movedNote(shifted):
  Hills.parted(roads,old.objects).length?'산을 갈라 지나가요':sliced.length?'겹친 보도 잘라냄':action.beside?'기존 차도 옆':''
 readout(e,hideNote(action.hides,!roads.length?'이미 있는 차도':['차도 '+Words.size(length),...joints,note||remove.length&&!joints.length&&'연결'].filter(Boolean).join(' · ')))
}
// Crossings and bridges that made room, in words. A bridge may only have turned
// its stairs.
const movedNames=list=>[...new Set(list.map(Rules.nameOf))].join('와 ')
const movedNote=list=>movedNames(list)+(list.some(Overpass.supports)?' 맞춤':' 옮김')
const movedDone=(list,where)=>objectOf(movedNames(list))+(list.some(Overpass.supports)?' 교차로에 맞췄어요.':' '+where+' 옮겼어요.')
const kindName=o=>o.options.site?'대지':Rules.isBuilding(o)&&!AtlasKits.isYard(o.code)&&!Hills.supports(o)?'건물':name(o.code)
// Name what a new street replaces, most frequent kind first.
// Whoever sits on a bench goes with it, and is counted. Once they are gone only what
// was told before the press still knows of them.
const sat=new Map()
function withSeated(items){
 const known=new Set(items.map(o=>o.instanceId)),all=[...new Map((action?.old?.objects||[]).concat(scene.objects).map(o=>[o.instanceId,o])).values()]
 const people=all.filter(Mount.seated)
 if(sat.size>200)sat.clear()
 return items.concat(items.flatMap(host=>{
  const now=people.filter(o=>Mount.rootId(o.options.mount.id)===host.instanceId)
  if(now.length||all.some(o=>o.instanceId===host.instanceId))sat.set(host.instanceId,now)
  return sat.get(host.instanceId)||[]
 }).filter(o=>!known.has(o.instanceId)))
}
function takenPlace(items){
 items=withSeated(items)
 const counts=new Map(),lots=new Set()
 let total=0
 for(const o of items){
  // A lot is one thing, in however many strips it is stored.
  if(isPlot(o)){
   const key=o.options.pavingGroup||o.instanceId
   if(lots.has(key))continue
   lots.add(key)
  }
  const label=o.code===paving&&!o.options.site?'보도':kindName(o)
  counts.set(label,(counts.get(label)||0)+1)
  total++
 }
 const [[label,n],...rest]=[...counts].sort((a,b)=>b[1]-a[1])
 return label+(rest.length?' 등 '+total+'개':' '+n+(label==='보도'?'칸':'개'))
}
// 을 after a final consonant, 를 after a vowel.
const closed=word=>(word.charCodeAt(word.length-1)-0xac00)%28>0
const objectOf=word=>word+(closed(word)?'을':'를')
const subjectOf=word=>word+(closed(word)?'이':'가')
const topicOf=word=>word+(closed(word)?'은':'는')
function finishRoad(e){
 if(Math.hypot(e.clientX-action.start[0],e.clientY-action.start[1])>4){
  action.moved=true
  action.path.push(e)
  paintRoad(e)
 }
 const picked=!action.moved&&(action.again||action.existing)
 if(picked){
  // A drag from the very same point is still a street, or a new branch.
  scene.objects=action.old.objects
  endGesture()
  reopen(picked,e)
  return
 }
 if(action.roadIssue){
  tip('차도를 놓을 자리가 없어요. 조금 옆에서 다시 끌어 보세요.')
 }else if(action.changed){
  // Only now update mounted objects. Preserve the original undo snapshot.
  scene.objects=scene.objects.map(o=>G.settles(o.code)?{...o,position:[...o.position]}:o)
  Mount.rebindRoads(scene.objects,action.removed,action.roads)
  const before=action.old.objects.filter(o=>action.shifted.some(next=>next.instanceId===o.instanceId))
  G.settleMany(scene.objects,action.removed.concat(action.cleared,action.sliced,before,action.shifted,action.roads),scene.mapShapes)
  keepTap(e)
  checkpoint(action.old)
  const id=action.last.instanceId,[x,y]=plane(e,action.last.position[2])
  const distance=n=>Math.hypot(x-n.x,y-n.y)
  const node=G.context(scene.objects).network.nodes.filter(n=>n.ids.includes(id)).sort((a,b)=>distance(a)-distance(b))[0]
  placedNode=node?{ids:node.ids,corner:null,target:id}:null
  render()
  // Stay in the brush like paving does. Handles on the new street would sit
  // exactly where the next stroke tends to begin.
  const lost=action.cleared.length?takenPlace(action.cleared):''
  tip(moveDone(signalPosts(action.old.objects),lost?'차도를 그리면서 겹친 '+objectOf(lost)+' 지웠어요. 실행 취소로 되돌릴 수 있어요.':
   action.shifted.length?'차도를 그리고 '+movedDone(action.shifted,'교차로 앞으로'):
   action.stopped?action.stopped+' 앞에서 멈췄어요. 이어서 그리거나 완료를 누르세요.':
   action.trimmed?'서로 겹치는 부분은 빼고 그렸어요. 이어서 그리거나 완료를 누르세요.':
   action.roads?.length&&Hills.parted(action.roads,action.old.objects).length?'산을 갈라 길을 냈어요. 차도를 지우면 산이 다시 이어져요.':
   action.sliced.length?'차도를 그리고 겹친 보도는 그만큼 잘라냈어요. 이어서 그리거나 완료를 누르세요.':
   action.beside?'기존 차도 바로 옆에 붙여 그렸어요. 이어서 그리거나 완료를 누르세요.':
   '차도를 그렸어요. 이어서 그리거나, 완료를 누르면 폭과 길이를 바꿀 수 있어요.'))
 }else if(action.moved)tip('이미 차도가 있는 자리예요. 조금 떨어진 곳에 그으면 새 차도가 생겨요.')
 endGesture()
}
// On an imported map the brush draws a street of that map: at its true angle,
// joined to the streets it meets and never through a building. A press on a
// street from the palette still continues that one with the brush above.
const mapStreets=()=>pick==='road.straight'&&scene.mapShapes?.length>0
const mapRoadWidth=()=>AtlasMapStroke.usual(scene.mapShapes)
const mapRoadHint=()=>draft.directionLocked?'누른 채 끌면 직선으로만 그려요. 꺾어 그리려면 '+(compactTools()?'속성에서 끌기 방향 따르기를 켜세요.':'R을 다시 누르세요.'):
 compactTools()?'누른 채 끌어 차도를 그리세요. 가까운 길과 이어져요.':'누른 채 끌어 차도를 그리세요. 가까운 길과 이어지고 건물 앞에서 멈춰요.'
function mapRoadBrush(e){
 if(!mapStreets())return false
 const p=plane(e)
 return !scene.objects.some(o=>(o.code.startsWith('road.')||o.code===R.junction)&&AtlasMapShapes.contains(Rules.footprint(o),p))
}
function mapRoadSettings(e){
 const widthMm=draft.roadWidthMm??mapRoadWidth()
 // How far a hand misses and trembles, in plan at this zoom.
 return {width:widthMm,auto:draft.roadWidthMm==null,reach:20/scale,slack:12/scale,snap:!!snapStep(e),straight:!!draft.directionLocked,
  style:{roadClass:draft.roadClass,centerLine:draft.centerLines,edgeLines:draft.edgeLines}}
}
// The streets that are about to be drawn, and the small things they take away.
function showMapRoad(fit){
 const lost=mapTools.inTheWay(fit.roads),shown=mapTools.roadPreview(fit)
 $('snapGuide').innerHTML=shown.html+lost.map(o=>footprint(o,true)).join('')
 return {...shown,lost}
}
// What a press would lay there, or else where a stroke would begin.
function hoverMapRoad(e){
 const settings=mapRoadSettings(e),{width,reach,snap}=settings,p=plane(e),plan=AtlasMapStroke.survey(scene.mapShapes)
 $('ghost').replaceChildren();Align.clear();clearObstacle()
 const spot=AtlasMapStroke.attach(plan,p)?null:AtlasMapStroke.press(AtlasMapStroke.start(scene.mapShapes,p,{...settings,solids:mapTools.solids()}))
 if(spot?.roads.length){showMapRoad(spot);return}
 const joint=AtlasMapStroke.attach(plan,p,snap?{reach:clamp(reach,1500,9000),half:width/2}:{})
 $('snapGuide').innerHTML=mapTools.roadStart(joint?.p||p,width,!!joint)
}
function paintMapRoad(e){
 const {stroke,path}=action
 for(const sample of path.splice(0))AtlasMapStroke.extend(stroke,plane(sample))
 AtlasMapStroke.extend(stroke,plane(e))
 // As long as the hand has gone nowhere it is still a press.
 let fit=AtlasMapStroke.fit(stroke)
 if(fit.short)fit=AtlasMapStroke.press(stroke)
 action.fit=fit
 const {roads}=fit,{moved,removed,lost=[]}=roads.length?showMapRoad(fit):{}
 if(!roads.length)$('snapGuide').replaceChildren()
 action.lost=lost
 obstacle(fit.issue?{message:'건물에 막혀 차도를 놓을 자리가 없어요.'}:null)
 if(!roads.length){readout(e,fit.issue?'놓으면 취소돼요':'이미 있는 차도',!!fit.issue);return}
 const length=roads.reduce((sum,{points})=>sum+points.reduce((n,p,i)=>i?n+Math.hypot(p[0]-points[i-1][0],p[1]-points[i-1][1]):0,0),0)
 readout(e,['차도 '+Words.size(length),fit.narrowed?'폭 '+Words.size(roads[0].widthMm)+'로 좁힘':'',
  fit.stopped?'건물 앞까지':fit.trimmed?'겹친 곳 빼고':'',lost.length?takenPlace(lost)+' 지움':'',removed.length?'횡단보도 지움':moved.length?'횡단보도 옮김':fit.beside?'기존 차도 옆':''].filter(Boolean).join(' · '))
}
function finishMapRoad(e){
 const moved=action.moved||Math.hypot(e.clientX-action.start[0],e.clientY-action.start[1])>4
 // Like any street, a tap selects the one already there.
 const here=!moved&&AtlasMapStroke.attach(AtlasMapStroke.survey(scene.mapShapes),plane(e))
 if(here){openMapPiece({id:scene.mapShapes[(here.segment||here.node.arms[0]).i].assetId});return}
 paintMapRoad(e)
 const {fit,lost}=action
 let message=fit.issue?'건물에 막혀 차도를 그리지 못했어요. 건물 사이 빈 곳으로 끌어 보세요.':
  '이미 차도가 있는 자리예요. 조금 떨어진 곳에 그으면 새 차도가 생겨요.'
 if(fit.roads.length)try{
  const last=action.last={code:pick,options:{},map:{}}
  const {id,moved,removed,bridges}=mapTools.placeRoad(fit,new Set(lost.map(o=>o.instanceId)))
  last.map={id}
  message=lost.length?'차도를 그리면서 겹친 '+objectOf(takenPlace(lost))+' 지웠어요. 실행 취소로 되돌릴 수 있어요.':
   removed.length?'차도를 그리면서 새 교차로에 걸린 횡단보도를 지웠어요. 실행 취소로 되돌릴 수 있어요.':
   moved.length?'차도를 그리고 횡단보도를 교차로 앞으로 옮겼어요.':
   fit.stopped?'건물 앞에서 멈췄어요. 이어서 그리거나 완료를 누르세요.':
   fit.trimmed?'서로 겹치는 부분은 빼고 그렸어요. 이어서 그리거나 완료를 누르세요.':
   fit.narrowed?'건물 사이가 좁아 폭 '+Words.size(fit.roads[0].widthMm)+'로 그렸어요. 이어서 그리거나 완료를 누르세요.':
   fit.beside?'기존 차도 바로 옆에 붙여 그렸어요. 이어서 그리거나 완료를 누르세요.':
   fit.marks.length?'차도를 그려 길과 이었어요. 이어서 그리거나 완료를 누르세요.':
   '차도를 그렸어요. 이어서 그리거나, 완료를 누르면 폭과 길이를 바꿀 수 있어요.'
  message+=bridges
 }catch(error){message=error.message}
 endGesture()
 clearObstacle()
 tip(message)
}
function startPainting(e){
 dropFill()
 const id=e.target.closest('.unit')?.dataset.id,item=id&&obj(id)
 $('ghost').replaceChildren();$('snapGuide').replaceChildren()
 workspace.classList.add('manipulating')
 action.path=[]
 action.stroke=pavingGap(e,action.old.objects)
 Align.clear()
 if(action.stroke){
  action.mode='gap'
  action.count=0
  tip('틈을 따라 끌어 메우세요.')
  paintGap([null])
  return
 }
 if(item?.code===paving&&!!item.options.site===!!draft.site)action.existing=id
 action.mode='pave'
 action.ids=[]
 action.level=brushLevel(e)
 action.stroke=pavingStroke(e,action.old.objects,action.level)
 // A tap in a gap offers to fill it, or says why that cannot be. A drag from
 // there draws as anywhere else. A finger also meets the walk beside a gap, but
 // only a tap on the walk itself selects it.
 const spot=gapSpot(e),fill=gapFill(spot)
 if(fill?.preview)action.fill=spot
 else if(fill?.message&&(!action.existing||gapFill({...spot,slack:0})))action.refused=fill
 if(!action.existing&&!fill)paintPaving(e)
}
// A card that is dragged out of the palette is put down where it is let go. A
// street or lot drawn on the way there would begin at the edge of the paper.
// Touch swipes in the palette still scroll the list.
let palettePress=null
$('tiles').addEventListener('pointerdown',e=>{
 const card=e.target.closest('button'),site=card?.dataset.brush==='site'
 const code=site?paving:card?.dataset.code
 if(!code||e.button!==0||action||e.pointerType==='touch'||Shelves.automatic(code))return
 e.preventDefault()
 card.focus({preventScroll:true})
 palettePress={pointer:e.pointerId,code,site}
})
window.addEventListener('pointermove',e=>{
 if(palettePress?.pointer!==e.pointerId||palettePress.entered||!e.buttons)return
 if(!onDrawingSurface(e))return
 const {code,site}=palettePress
 if(pick!==code||!!draft.site!==site)setTool('place',code,site?'site':null)
 if(Sets.is(code)){
  palettePress=null
  canvas.onpointerdown(e)
  if(action)action.fromCard=true
 }else{
  palettePress.entered=true
  pickHidden=true;inspect()
 }
},true)
function dropTile(e){
 if(palettePress?.pointer!==e.pointerId)return
 const {entered,code}=palettePress
 palettePress=null
 if(!entered||pick!==code||action)return
 if(e.type==='pointercancel'||!onDrawingSurface(e)){setTool('pointer');return}
 if(startMapBrush(e)){
  // A card dropped on the map is placed once and selected.
  const before=placed
  finishMapBrush(e)
  if(placed&&placed!==before)finishPick()
  return
 }
 // Ground is laid as one press of its brush would lay it.
 if([ramp,paving,'road.straight',Streams.code].includes(pick)){
  const before=placed,had=signalPosts()
  canvas.onpointerdown(e)
  if(action)canvas.onpointerup(e)
  const said=$('hint').textContent
  if(pick!==ramp&&placed!==before)finishPick()
  if(losesPosts(had))tip(said)
  return
 }
 const had=signalPosts(),house=housing()&&fitLot(underPointer(e)),entry=house?house.entry:underPointer(e),{cleared}=entry
 setTool('pointer')
 const issue=house?house.issue:placementIssue(entry)||Modules.conflict(entry,scene.objects)
 if(issue?.existing)selected=issue.existing
 else if(obstacle(issue))return
 else change(()=>{selected=layLot(house||{entry,cleared:entry.cleared})})
 inspect();mark()
 tip(moveDone(had,house?lotDone(obj(),house):seatDone(null,obj())||(cleared?tookPlace(name(code),cleared):aside?objectOf(name(code))+' 겹치지 않게 빈자리에 놓았어요.':''))||selectionHint(obj()))
 if(house)revealBuilding(selected)
}
for(const type of ['pointerup','pointercancel'])window.addEventListener(type,dropTile,true)
// The brushes for the ground of a map: lots, streets, walks and crossings. Each
// press or stroke is one edit, and the brush stays in the hand.
function startMapBrush(e){
 const begin=more=>{
  action={pointer:e.pointerId,start:[e.clientX,e.clientY],old:scene,path:[],...more}
  if(e.type!=='pointerup')canvas.setPointerCapture(e.pointerId)
  workspace.classList.add('manipulating')
 }
 if(mapSiteBrush(e)){
  const state=AtlasMapSites.trace(scene,plane(e))
  begin({mode:'mapSite',state})
  previewMapSite(e,state)
  return true
 }
 if(mapRoadBrush(e)){
  begin({mode:'mapRoad',stroke:AtlasMapStroke.start(scene.mapShapes,plane(e),{...mapRoadSettings(e),solids:mapTools.solids()})})
  $('ghost').replaceChildren()
  if(!AtlasMapStroke.attach(action.stroke.plan,action.stroke.point))paintMapRoad(e)
  return true
 }
 const brush=mapWalkBrush(e)
 if(brush){
  begin({mode:'mapWalk',brush})
  paintMapWalk(e)
  return true
 }
 const fit=mapCrossing(e)
 if(!fit)return false
 begin({mode:'mapFit'})
 showCrossing(fit)
 return true
}
function finishMapBrush(e){
 ({mapSite:finishMapSite,mapRoad:finishMapRoad,mapWalk:finishMapWalk,mapFit:finishCrossing})[action.mode](e)
}
// Lay it as one edit that 완료 can find again, or say why that is impossible.
function leaveMapPiece(issue,lay,said){
 let message=issue
 if(!issue)try{
  const last=action.last={code:pick,options:draft.site?{site:true}:{},map:{}}
  last.map=lay()
  message=said()
 }catch(error){message=issue=error.message}
 endGesture()
 obstacle(issue?{message:issue}:null)
 tip(message)
}
// A tap on something that is there already picks it, and the brush is done.
function openMapPiece(what){
 endGesture()
 setTool('pointer')
 mapTools.choose(what)
}
// The nearest street or walk from the palette. Those have brushes of their own.
function drawnGround([x,y]){
 let best=Infinity
 for(const o of scene.objects)if(o.code.startsWith('road.')||o.code===paving&&!o.options.site){
  const ring=Rules.footprint(o)
  if(AtlasMapShapes.contains(ring,[x,y]))return 0
  best=Math.min(best,AtlasMapFittings.nearest({points:[...ring,ring[0]]},[x,y]).distance)
 }
 return best
}
function mapWalkBrush(e){
 if(pick!==paving||draft.site||draft.repeat>1||draft.directionLocked||!snapStep(e)||!mapWalks())return null
 const pos=plane(e),px=1/scale,reach=clamp(60*px,5000,15000)
 const kerb=AtlasMapFittings.kerb(scene.mapShapes,pos,reach)
 if(drawnGround(pos)<=Math.max(0,kerb?.gap??reach))return null
 return AtlasMapBlocks.brush(scene.mapShapes,pos,{bounds:AtlasMapSites.extent(scene),reach,px,round:aroundBlock()})
}
// What a press or stroke would lay right now. That very plan is what a release
// lays.
let shownWalks
function showMapWalk(brush){
 const wants=AtlasMapBlocks.wanted(brush)
 const plan=mapTools.walkPlan(wants,{walkWidthMm:draft.walkWidthMm??3000,walkHeightMm:draft.walkHeightMm??G.defaults.walkHeightMm})
 if(plan!==shownWalks||!$('snapGuide').firstChild)$('snapGuide').innerHTML=plan.html
 shownWalks=plan
 $('ghost').replaceChildren();Align.clear()
 return {plan,issue:wants.length?mapTools.walkIssue(plan):'길에서 멀어요. 보도를 깔 길가를 눌러 주세요.'}
}
function hoverMapWalk(brush){
 const {plan,issue}=showMapWalk(brush),n=plan.fresh.length
 clearObstacle()
 tip(issue||(n?['누르면 '+(n>1?'둘레 보도 '+n+'구간을 깔아요.':'이쪽에 보도를 깔아요.'),mapTools.walkNote(plan)].filter(Boolean).join(' '):'이미 보도가 있어요. 누르면 선택해요.'))
}
function paintMapWalk(e){
 const {brush,path}=action
 for(const sample of path.splice(0))AtlasMapBlocks.extend(brush,plane(sample))
 AtlasMapBlocks.extend(brush,plane(e))
 // Out and back again is still a stroke.
 if(Math.hypot(e.clientX-action.start[0],e.clientY-action.start[1])>slop(e))action.dragged=true
 const {plan,issue}=Object.assign(action,showMapWalk(brush)),n=plan.fresh.length
 obstacle(issue?{message:issue}:null)
 readout(e,issue?'놓으면 취소돼요':!n?'기존 보도':['보도 '+(n>1?n+'구간 ':'')+Number((plan.lengthMm/1000).toFixed(1))+' m',
  plan.blocked?'건물 앞 '+plan.blocked+'곳 비움':'',plan.narrowed?'폭 줄임':''].filter(Boolean).join(' · '),!!issue)
}
function finishMapWalk(e){
 paintMapWalk(e)
 const {plan,issue,dragged}=action,pos=plane(e)
 if(!issue&&!plan.fresh.length&&!dragged){openMapPiece(mapTools.walkAt(plan,pos));return}
 leaveMapPiece(issue||!plan.fresh.length&&'이미 보도가 있어요. 빈 길가를 따라 끌어 보세요.',()=>mapTools.layWalks(plan,pos),()=>
  (plan.added+plan.filled>1?'보도 '+(plan.added+plan.filled)+'구간을 깔았어요. ':'보도를 깔았어요. ')+
  (mapTools.walkNote(plan,true)||'이어서 깔거나, 완료를 누르면 폭과 높이를 바꿀 수 있어요.'))
}
// A crossing goes on the street under the hand, or on one a little beside it.
// With snapping off, stripes are placed freely.
function mapCrossing(e){
 if(pick!==R.crossing&&(pick!==zebra||!snapStep(e)||draft.directionLocked)||!scene.mapShapes?.some(s=>s.kind==='road'))return null
 const pos=plane(e),reach=clamp(24/scale,650,6000),there=drawnAt(e)?.closest('[data-map-crossing]')
 if(there){
  const id=scene.mapShapes[Number(there.closest('.mapUnit').dataset.id.slice(9))].assetId
  return {existing:{id,part:Number(there.dataset.mapCrossing)}}
 }
 const fit=drawnGround(pos)?AtlasMapFittings.find(scene.mapShapes,pos,pick,{...draft,directionLocked:false},reach):null
 // Lorries come and go before the entrance of a building site.
 if(fit?.value&&!fit.issue&&shutsWay(AtlasMapEdits.modify(scene.mapShapes,fit.index,AtlasMapFittings.change(scene.mapShapes[fit.index],fit.key,fit.value))))fit.issue=wayHint
 return fit||(drawnGround(pos)<=reach?null:{issue:'차도에서 멀어요. 차도 위를 눌러 주세요.'})
}
const wayHint='공사장 입구 앞은 차가 드나들게 비워 둬야 해요. 조금 옆에 놓아 주세요.'
// A crossing that would lie where an entrance opens the walk now.
const shutsWay=next=>scene.objects.some(o=>o.code===Mount.siteGate&&Access.mapEntry(o,scene.mapShapes)?.open&&
 [R.crossing,zebra].includes(Access.mapEntry(o,next)?.blocker?.code))
function showCrossing(fit){
 $('ghost').replaceChildren()
 Align.clear()
 clearObstacle()
 $('snapGuide').innerHTML=fit?.value?AtlasMapFittings.preview(scene,fit):''
 tip(!fit?'차도에서 멀어요. 차도 위를 눌러 주세요.':fit.issue||(fit.existing?'이미 횡단보도가 있어요. 누르면 선택해요.':
  fit.adjusted?'가까운 교차로 진입부에 맞춰 놓아요.':'누르면 길 방향과 폭에 맞춰 놓아요.'))
}
function finishCrossing(e){
 const fit=mapCrossing(e),moved=action.moved
 if(fit?.existing&&!moved){openMapPiece(fit.existing);return}
 const issue=!fit?'차도에서 멀어요. 차도 위에서 손을 떼 주세요.':fit.issue||(fit.existing?'이미 횡단보도가 있어요. 조금 옆에 놓아 보세요.':'')
 leaveMapPiece(issue,()=>mapTools.placeCrossing(fit),()=>pick===R.crossing&&!scene.mapShapes[fit.index].walks?
  '횡단보도를 놓았어요. 보도를 깔면 그쪽에 신호기와 점자블록이 생겨요.':
  '횡단보도를 놓았어요. 이어서 놓거나, 완료를 누르면 폭을 바꿀 수 있어요.')
}
function resizeGrip(item,key,side){
 const info=spans(item).find(a=>a.key===key)
 if(item.code===ramp)info.max=Curb.maxWidth(scene.objects,item,side)||info.max
 return info
}
function editCompound(){
 const lot=obj()
 if(action||aim||pick||lot?.options.buildingType!=='complex')return
 window.AtlasCompound.open(scene,lot,symbols,next=>{
  const plan=planEdit(scene.objects,lot,next)
  if(plan.message)return plan.message
  change(()=>applyPlan(plan))
  inspect();revealBuilding(lot.instanceId)
  tip('단지 편집을 적용했어요. 동과 시설은 단지와 함께 움직여요.')
 })
}
$('editCompound').onclick=editCompound
// Pointer capture retargets the double-click to the canvas. Use the object
// selected by the second press, even when the SVG contains nested <use>s.
canvas.ondblclick=()=>{if(tool==='pointer'&&!orbit.active())editCompound()}
// Hold Space and the pointer is a hand, whatever tool is armed and whatever
// lies under it.
let hand=false
function holdHand(on){
 if(on===hand)return
 hand=on
 workspace.classList.toggle('hand',on)
 peek.clear()
 if(!on){
  if(!action&&hoverPoint)canvas.onpointermove(hoverPoint)
 }else if(pick||aim){
  Align.clear()
  welcome()
  $('ghost').replaceChildren();$('snapGuide').replaceChildren();$('readout').hidden=true
 }
}
// How far a press may wander and still be a click. A fingertip is less steady.
const slop=e=>e.pointerType==='touch'?10:4
// Look around. The selection, the brush and a move in progress all wait. `tap`
// is what the press picks if it turns out to be a click.
function startPan(e,tap=null){
 peek.clear()
 action={mode:'pan',start:[e.clientX,e.clientY],offset:[...offset],pointer:e.pointerId,tap,
  selection:{selected,piece,junctionRef,hint:$('hint').textContent}}
 canvas.setPointerCapture(e.pointerId)
 workspace.classList.add('panning')
}
// Streets, junctions, sidewalks and lots are the floor of the drawing. A press
// on them is far more often meant to pull the view than to move them.
const isFloor=({code})=>code.startsWith('road.')&&code!=='road.island'||Streams.supports(code)||
 code.startsWith('sidewalk.')&&!code.startsWith('sidewalk.tactile.')||drawing(code)?.kind==='space'
// Find the selection under the pointer, also when something else is drawn in
// front of it. With `near` a thin or small one may be missed by a little.
function grabbed(e,near=false){
 const item=obj()
 if(!item&&!mapTools.selected())return null
 const ids=new Set(Assembly.pavingGroup(scene.objects,item).concat(piecesOf(item)).map(o=>o.instanceId)).add(selected)
 const own=el=>{
  const id=el.closest('.unit,.mapUnit')?.dataset.id
  if(!item){
   const hit=mapTools.hit({target:el},id)
   return hit&&mapTools.owns(hit)&&hit
  }
  if(!ids.has(id))return null
  const part=piece&&Pieces.hit(item,el)
  return (!piece||part&&['kind','i','side'].every(k=>part[k]===piece[k]))&&{}
 }
 const reach=e.pointerType==='touch'?14:5
 const spots=near?Array.from({length:8},(_,i)=>[Math.cos(i*Math.PI/4)*reach,Math.sin(i*Math.PI/4)*reach]):[[0,0]]
 for(const [dx,dy] of spots)for(const el of document.elementsFromPoint(e.clientX+dx,e.clientY+dy)){
  const found=canvas.contains(el)&&own(el)
  if(found)return found
 }
 return null
}
// A car on the selected street still goes on its own: not only its picture but
// its foot is on the selection.
function standsOn(item){
 const root=item.options.mount?obj(Mount.rootId(item.options.mount.id))||item:item
 const b=canvas.getBoundingClientRect(),[x,y]=project(root.position,scene.view)
 return grabbed({clientX:b.left+offset[0]+x*scale,clientY:b.top+offset[1]+y*scale})
}
// The gaps of a fence or a bicycle belong to it: the same thing lies on both
// sides of the press. A finger may miss a thin post by a little as well.
function nearby(e,spot){
 const id=n=>n?.closest('#draw .unit,#draw .mapUnit')?.dataset.id
 const stands=key=>obj(key)?!isFloor(obj(key)):scene.mapShapes?.[key?.slice(9)]?.kind==='building'
 const at=(dx,dy)=>document.elementFromPoint(e.clientX+dx,e.clientY+dy)
 const own=id(spot)
 if(stands(own))return null
 for(const [dx,dy] of [[5,0],[0,5],[4,4],[4,-4]]){
  const one=at(dx,dy),key=id(one)
  if(stands(key)&&key===id(at(-dx,-dy)))return one
 }
 if(own||e.pointerType!=='touch')return null
 for(const r of [7,13])for(let k=0;k<8;k++){
  const one=at(Math.cos(k*Math.PI/4)*r,Math.sin(k*Math.PI/4)*r)
  if(id(one))return one
 }
 return null
}
// A grip is smaller than a fingertip. The nearest one under it is meant, also in
// browsers that only look at the very point of the touch.
function nearGrip(e){
 let best=null,reach=20
 for(const node of $('highlight').querySelectorAll('[data-grip],[data-map-vertex],[data-map-edge]')){
  const b=(node.querySelector('circle')||node).getBoundingClientRect()
  const away=Math.hypot(e.clientX-b.left-b.width/2,e.clientY-b.top-b.height/2)
  if(away<=reach){best=node;reach=away}
 }
 return best
}
// Chrome hands a touch to the nearest handle, even from the middle of a small
// selection. Closer to its centre than to the handle, the selection is meant.
function offGrip(e,grip){
 const unit=document.elementFromPoint(e.clientX,e.clientY)?.closest('.unit,.mapUnit')
 const away=node=>{
  const b=node.getBoundingClientRect()
  return Math.hypot(e.clientX-b.left-b.width/2,e.clientY-b.top-b.height/2)
 }
 return unit&&grabbed(e)&&away(unit)<away(grip.querySelector('circle'))
}
// A finger has no Shift key. Its next tap on what is selected goes on to the thing
// behind it, and from there to the front again.
let lastPick=null
function again(tap){
 const {e,id,hit,target}=tap,shape=mapTools.selected(),now=shape?'mapshape/'+scene.mapShapes.indexOf(shape):selected
 if(e.pointerType!=='touch'||!id)return tap
 const same=lastPick?.id===now&&Math.hypot(e.clientX-lastPick.x,e.clientY-lastPick.y)<=16
 // Two quick taps open a housing estate for editing, and it stays selected for that.
 const quick=e.timeStamp-lastPick?.time<450&&obj()?.options.buildingType==='complex'
 const part=!hit&&id===now&&Pieces.hit(obj(),target),other=part&&JSON.stringify(part)!==JSON.stringify(piece)
 const floor=key=>obj(key)?isFloor(obj(key)):scene.mapShapes?.[key.slice(9)]?.kind!=='building'
 const node=(same||id===now)&&!quick&&!other&&peek.next(e,now,floor)
 const next=node?node.dataset.id:id
 lastPick={id:next,x:e.clientX,y:e.clientY,time:e.timeStamp}
 return node?{e,id:next,hit:mapTools.hit({target:node},next),target:node}:tap
}
// A click picks the front object, or the part of it that was hit. On empty
// paper it lets go of the selection.
function pickFront(tap){
 const {e,id,hit,target}=again(tap),had=selected||mapTools.selected()
 if(hit){
  if(!mapTools.owns(hit))setTool('pointer')
  mapTools.start(hit,plane(e,hit.z),e)
  mark()
  return
 }
 mapTools.clear()
 selected=id&&obj(id)?id:null
 piece=selected?Pieces.hit(obj(),target):null
 junctionRef=pickIntersection(e,obj())
 if(selected){
  inspect();mark()
  tip(piece?Pieces.geometry(obj(),piece).hint:selectionHint(obj()))
  return
 }
 mark()
 $('inspector').hidden=true;$('paint').setAttribute('aria-pressed','false')
 // Nothing is in the hand any more that the sentence could be about.
 if(had)tip('')
}
function startMap(e,hit,tap=null){
 if(!mapTools.owns(hit))setTool('pointer')
 action={mode:'map',pointer:e.pointerId,start:[e.clientX,e.clientY],old:scene,tap,
  drag:mapTools.start(hit,plane(e,hit.z),e)}
 workspace.classList.add('manipulating')
 canvas.setPointerCapture(e.pointerId)
}
canvas.onpointerdown=e=>{
 // A gesture whose pointer is gone would block every press from here on.
 if(action&&!canvas.hasPointerCapture(action.pointer))cancelPending()
 // Dismissing a floating menu on the map must not also place a card.
 if(e.button===2||action||['more','chooseView','mapMenuButton'].some(id=>$(id).getAttribute('aria-expanded')==='true'))return
 if(animationFrame){cancelAnimationFrame(animationFrame);animationFrame=0;pendingMove=null}
 if(hand||e.button===1){startPan(e);return}
 if(aim){if(e.button===0)aimAt(e,true);return}
 clearObstacle()
 if(e.button===0&&tool==='place'&&startMapBrush(e))return
 const selecting=tool==='pointer'&&!section&&e.button===0
 const finger=selecting&&e.pointerType==='touch',near=finger?nearGrip(e):null
 // A point of an outline has no grip of its own, see maptools.js.
 const spot=near?.dataset.grip?null:near,grip=spot?null:near||e.target.closest('[data-grip]')
 const missed=finger&&grip&&offGrip(e,grip),handle=missed?null:grip
 // Chrome can retarget a touch on a map vertex or street to a nearby car.
 // Prefer the visible geometry at the contact, retaining native resize grips.
 const precise=finger&&(missed||scene.mapShapes?.length&&!grip)?document.elementFromPoint(e.clientX,e.clientY):null
 const under=precise?.closest('.unit,.mapUnit')?precise:e.target
 const close=selecting&&!handle&&!spot&&!e.target.closest('#highlight')&&nearby(e,under)
 const target=spot||finger&&handle||close||under
 const front=target.closest('.unit,.mapUnit')?.dataset.id,id=peek.behind(e,front)
 let tap=null,held=null
 // Beside a grip a pull takes the grip, and a tap still picks what lies there.
 const beside=finger&&handle&&!e.target.closest('[data-grip]')&&e.target.closest('.unit,.mapUnit')
 if(beside)tap={e,id:beside.dataset.id,hit:mapTools.hit({target:e.target},beside.dataset.id),target:e.target}
 if(selecting){
  const hit=mapTools.hit(finger||close?{target}:e,id,spot?null:close||precise)
  if(hit&&(hit.grip||hit.vertex!=null||hit.edge!=null)){startMap(e,hit);return}
  if(!handle){
   // A click picks what lies in front. A drag moves the selection if the
   // pointer is on it, then anything that stands free, and otherwise the view.
   // Fingers mostly want to look around, so for them only the selection moves.
   // With a mouse, what stands on the selected ground comes before the ground.
   tap={e,id,hit,target}
   // On a map only a crossing stands free, everything else is ground or house.
   const free=e.pointerType!=='touch'&&(hit?hit.part!=null&&!AtlasMapFittings.isWalk(hit.part):id&&!isFloor(obj(id)))
   const alone=free&&(hit?scene.mapShapes[hit.index]===mapTools.selected():id!==selected&&standsOn(obj(id)))
   held=id===front&&!alone&&(grabbed(e)||!free&&grabbed(e,true))
   const map=held?!obj()&&held:free&&hit
   if(map){startMap(e,map,tap);return}
   if(!held&&!free){startPan(e,tap);return}
  }
 }else if(!section&&!pick){startPan(e);return}
 mapTools.clear()
 const mode=section?'section':pick?(housing()?'lot':'place'):handle?'resize':'move'
 peek.clear()
 action={mode,start:[e.clientX,e.clientY],old:unpack(snapshot()),offset:[...offset],pointer:e.pointerId,tap:(held||beside)&&tap,
  selection:{selected,piece,junctionRef,hint:$('hint').textContent}}
 canvas.setPointerCapture(e.pointerId)
 if(section){
  const {road,u,v,b,a,bEnd,station}=section,p=plane(e,road.position[2])
  if(p[v]<b[v]-500||p[v]>b[v+2]+500||p[u]<b[u]-500||p[u]>b[u+2]+500){
   section.bEnd=section.a
   obstacle({message:'파란 테두리 안에서 바꿀 구간을 끌어 주세요.'})
   endGesture()
   return
  }
  action.rangeBefore={a,bEnd}
  action.from=station(p[u],snap&&!e.altKey)
  return
 }
 if(mode==='move'&&!held){
  selected=id;piece=Pieces.hit(obj(),target)
  junctionRef=pickIntersection(e,obj())
 }
 if(mode==='resize'&&handle.dataset.grip==='plot')startSide(e,Number(handle.dataset.side))
 else if((mode==='resize'||mode==='move')&&piece){
   beginPart(e,handle)
 }else if(mode==='resize'){
   action.origin=clone(obj())
   action.side=Number(handle.dataset.side)
   action.info=resizeGrip(obj(),handle.dataset.grip,action.side)
   if(action.info.key==='lengthMm')action.origin=clone(streetOf(obj()))
   if(action.info.rises)action.spot=plotCentre(obj(),plotOf(obj())).position
   // At low zoom a touch grip can cover most of the next sidewalk.
   // Only consider the top visible unit, never a tile under a shelter.
   if(e.pointerType==='touch'&&action.origin.code==='road.straight'){
    const hit=document.elementsFromPoint(e.clientX,e.clientY).find(n=>n.closest('#draw .unit'))
    const walk=hit&&obj(hit.closest('.unit').dataset.id)
    if(walk?.code===paving&&!walk.options.site&&walk.position[2]===action.origin.position[2]&&
      Assembly.members([action.origin,walk],action.origin).has(walk.instanceId))action.tapWalk=walk.instanceId
   }
   action.shape=Paver.grid(Assembly.pavingGroup(action.old.objects,action.origin))
   if(action.shape){
    const {rows,cols,rotation}=action.shape
    if(action.info.key==='repeat'){
     action.info.orientation=rotation
     action.info.length=cols*3000
    }else if(action.info.key==='walkWidthMm'){
     const row=action.side>0?rows.at(-1):rows[0]
     action.origin=clone(row.cells[Math.floor(cols/2)].tile)
     action.info=resizeGrip(action.origin,'walkWidthMm',action.side)
     action.info.orientation=rotation
    }
   }
   readout(e,H.label(obj(),action.info))
 }else if(mode==='lot'){
   $('ghost').replaceChildren()
   action.origin=underPointer(e)
   action.house=house
   action.corner=lotCorner(e,action.origin.position[2])
   dragLot(e)
 }else if(mode==='place'){
   $('ghost').replaceChildren()
   if(pick===ramp){
    action.mode='lower'
    workspace.classList.add('manipulating')
    lowerPreview(e,true)
   }else if(pick===paving&&!(draft.repeat>1))startPainting(e)
   else if(roadBrush())startRoad(e)
   else if(takesOver(pick))startSet(e)
   else if(Modules.supports(pick)&&!(draft.repeat>1))startModules(e)
   else{
    // What stands there already opens on release. A drag sets out a row from it.
    const again=tappedAgain(e),entry=again?clone(obj(again)):underPointer(e)
    action.seed=clone(entry);action.aside=aside;action.from=plane(e,entry.position[2])
    delete action.seed.cleared
    if(again)action.existing=again
    else if(addAt(entry)){
     if(P.dynamic(pick)&&!Avenue.isTree(pick)&&(!Mount.label(pick)||pick===zebra)){
      action.mode='run'
      action.origin=clone(action.last)
      action.info=spans(action.origin)[0]
     }
     render()
    }
   }
 }else if(mode==='move'){
   Object.assign(action,linked(obj(),action.old.objects))
   action.world=plane(e,obj().position[2])
   if(snap&&obj().code===paving)action.bank=Paver.roadEdge(obj(),action.old.objects,action.world)
   inspect();mark()
   tip(selectionHint(obj()))
 }
}
let pendingMove,animationFrame=0,lastGhost='',nextHides=false
function flushMove(){
 animationFrame=0
 const e=pendingMove;pendingMove=null
 if(!e)return
 hovering=!action
 try{followMove(e)}finally{hovering=false}
}
function followMove(e){
 if(!action){
   if(pick||aim)hoverPoint=e
   if(hand)return
   if(aim){aimAt(e,false);return}
   peek.hover(e)
   if(pick){
    if(mapSiteBrush(e)){previewMapSite(e,AtlasMapSites.trace(scene,plane(e)));return}
    if(mapRoadBrush(e)){hoverMapRoad(e);return}
    const brush=mapWalkBrush(e),fit=!brush&&mapCrossing(e)
    if(brush){hoverMapWalk(brush);return}
    if(fit){showCrossing(fit);return}
    if(pick===ramp){lowerPreview(e);return}
    if(pick===paving&&!(draft.repeat>1)){hoverPaving(e);return}
    // What was just placed is still under the pointer. Leave its message.
    if(tappedAgain(e)){
     welcome()
     $('ghost').replaceChildren();$('snapGuide').replaceChildren();Align.clear();obstacle(null)
     return
    }
    if(takesOver(pick)){hoverSet(e);return}
    if(roadBrush()){hoverRoad(e);return}
    if(housing()){hoverLot(e);return}
    const next=underPointer(e),key=JSON.stringify([next,scene.view]),issue=placementIssue(next)
    if(issue?.existing){
     $('ghost').replaceChildren();$('snapGuide').replaceChildren();obstacle(null)
     tip(issue.message)
     return
    }
    // Where a bridge finds no place there is no bridge to show, only the spot.
    if(issue&&Overpass.supports(pick)){
     hold(held(next));lastGhost=key;$('snapGuide').innerHTML=footprint(next,true);obstacle(issue);showCarrier(null)
     return
    }
    if(key!==lastGhost||!$('ghost').firstChild){
     hold(compose(arrange([next],scene.view)));lastGhost=key
     nextHides=!issue&&hidesPosts(next)
    }
    const blocked=obstacle(issue)
    showCarrier(blocked?null:next)
    welcome(!blocked&&Joins.isHouse(next)?[next]:[])
    if(next.cleared)$('snapGuide').innerHTML=markLost(next)
    if((pick===R.crossing||Mount.label(pick)||Avenue.accessory(pick))&&blocked){
     $('snapGuide').innerHTML=footprint(next,true)
    }
    if(isle(pick)&&blocked)$('snapGuide').replaceChildren()
    if(drawing(next.code)){
     $('snapGuide').innerHTML=footprint(next,blocked)+(blocked?'':markHidden(next))
     if(!blocked&&hidNote(next))tip(name(pick)+' · '+hidNote(next))
    }
    hoverHides(nextHides)
   }
   return
 }
 if(e.pointerId!==action.pointer)return
 if(!canContinueGesture(e)){
  action.outside=true
  readout(e,'여기서 놓으면 취소돼요',true)
  return
 }
 if(action.outside){
  action.outside=false
  $('readout').hidden=true
 }
 action.lastPoint=[e.clientX,e.clientY]
 if(action.mode!=='pan'&&action.mode!=='turn')clearBars(e)
 const dx=e.clientX-action.start[0],dy=e.clientY-action.start[1]
 if(Math.hypot(dx,dy)>(action.mode==='pan'?slop(e):4)&&(action.mode!=='turn'||!onTurnButton(e)))action.moved=true
 if(action.mode==='mapFit'){showCrossing(mapCrossing(e));return}
 if(action.mode==='map'){
  mapTools.drag(action.drag,plane(e),snapStep(e),false,action.moved,e)
  return
 }
 if(action.mode==='piece'){
  dragPart(e,dx,dy)
  if(action.mode==='piece')return
 }
 if(action.moved&&['road','mapRoad','mapWalk','mapSite','pave','lot','side'].includes(action.mode)){
  action.at=e
  edgeFrame||=requestAnimationFrame(followEdge)
 }
 if(action.mode==='section')dragSection(e)
 else if(action.mode==='lower')lowerPreview(e)
 else if(action.mode==='road')paintRoad(e)
 else if(action.mode==='mapRoad'){if(action.moved)paintMapRoad(e)}
 else if(action.mode==='mapWalk')paintMapWalk(e)
 else if(action.mode==='mapSite')previewMapSite(e,action.state,action.moved?plane(e):null)
 else if(action.mode==='set')paintSet(e)
 else if(action.mode==='modules')paintModules(e)
 else if(action.mode==='pave'){
  if(action.moved||!action.existing&&!action.fill&&!action.refused)paintPaving(e)
 }
 else if(action.mode==='gap')paintGap(action.path.splice(0))
 else if(action.mode==='lot')dragLot(e)
 else if(action.mode==='side')dragSide(e)
 else if(action.mode==='resize'){
  if(!action.tapWalk&&!action.tap||action.moved)resizeSelected(e)
 }
 else if(action.mode==='run'&&action.moved){
   workspace.classList.add('manipulating')
   resizeSelected(e,true)
 }else if(action.mode==='turn'){
   if(action.moved)turnDrag(e)
 }else if(action.mode==='pan'){
   // A click that trembles must not shift the view.
   if(!action.moved)return
   offset=View.pan(action.offset,dx,dy);setTransform()
   if(selected||section||mapTools.selected())mark()
 }else if(action.mode==='move'&&action.moved){
   const {origin,targets}=action
   const p=plane(e,origin.position[2]),at=(q,z)=>origin.position.map((v,i)=>i===2?z:v+q[i]-action.world[i])
   if(action.bank&&dragPavingEdge(e,p))return
   // Follow the feet, not the pointer, onto the first floor in sight.
   const foot=project(origin.position,scene.view),seen=sight(origin,z=>at(plane(e,z),z))
   const deck=Levels.pick(targets,origin.code,z=>unproject((foot[0]+dx/scale)*scale+offset[0],(foot[1]+dy/scale)*scale+offset[1],z).map(Math.round))
   const floor=deck&&!(seen?.[2]>deck[2])?[...deck]:seen,point=floor||at(p,origin.position[2])
   if(!floor&&G.mounted(origin.code)&&!Mount.label(origin.code)){
    const first=snapTo(origin,point,e,false,targets)
    if(first.position[2]!==origin.position[2]){
     const level=plane(e,first.position[2])
     for(let i=0;i<2;i++)point[i]=origin.position[i]+level[i]-action.world[i]
    }
   }
   action.held=null
   home=0
   const entry=Math.hypot(dx,dy)<2?clone(origin):snapTo(origin,point,e,true,targets)
   if(origin.code===R.crossing||Overpass.supports(origin)){
    action.invalidCrossing=crossingIssue(entry,targets)
    if(action.invalidCrossing){
     obstacle(action.invalidCrossing)
     $('snapGuide').innerHTML=footprint(entry,true)
     readout(e,'차도 위에 놓으세요',true)
     return
    }
   }
   if(origin.code===ramp){
    action.invalidRamp=!samePose(entry,origin)&&!Curb.valid(targets.concat(origin),entry)
    if(action.invalidRamp)return invalidCurb(e,{message:curbHint})
   }
   const invalidMount=Mount.label(origin.code)&&!samePose(entry,origin)&&mountIssue(entry)
   if(invalidMount){
    action.invalidEdit=invalidMount
    obstacle(invalidMount)
    if(action.changed){scene=clone(action.old);action.changed=false;render()}
    readout(e,'설치할 대상을 확인하세요',true)
    return
   }
   previewEdit(entry,e,Mount.seated(entry)?seatWords(entry.code):action.ids.size>1?action.ids.size+'개 함께 이동':name(entry.code)+' 이동')
   if(aside&&Snap.isCrossing(origin.code)&&!action.invalidEdit)action.aside=true
   showCarrier(action.invalidEdit?null:obj())
 }else if(action.mode==='place')paintLoose(e)
}
// No hand follows the kerb of a slanted street exactly. A thing in a row that
// would stand on the asphalt moves over to the kerb, but not along the row.
function atKerb(entry,[dx,dy],gap){
 const issue=onMap(entry)
 if(issue?.kind!=='street')return entry
 const spot=besideMap(entry,next=>placementIssue(next)||{changes:[next]},issue,3000)?.changes[0]
 return spot&&Math.abs((spot.position[0]-entry.position[0])*dx+(spot.position[1]-entry.position[1])*dy)<Math.hypot(dx,dy)*gap/4?spot:entry
}
// A drag with a thing that usually comes in numbers sets out a straight row, as
// long as the hand goes and no longer. A single thing goes along with the hand.
function paintLoose(e){
 if(!action.moved||!action.seed||Mount.label(pick)||action.seed.options.mount)return
 const {seed,old}=action,gaps=Snap.size(seed).map(mm=>Modules.spacing(pick,mm)),spots=[]
 let count=0
 if(!gaps[0]){
  // What the hand already holds is in the scene and must not be in its own way.
  const shown=scene
  scene={...shown,objects:old.objects}
  spots.push(underPointer(e))
  scene=shown
 }else{
  // On a street of any angle the row runs like the stroke of the hand. Elsewhere
  // it stays on one axis until the hand clearly goes the other way.
  const free=!!scene.mapShapes?.length,p=plane(e,seed.position[2]),from=free?action.from:seed.position
  const d=[0,1].map(i=>p[i]-from[i]),far=d.map(Math.abs),held=action.axis??(far[0]>=far[1]?0:1)
  const u=action.axis=far[1-held]>1.3*far[held]?1-held:held
  const gap=free?Math.max(...gaps):gaps[u],reach=free?Math.hypot(...d):far[u]
  count=Math.min(100,Math.floor(reach/gap+.25))
  for(let i=0;i<=count;i++){
   const at=[0,1].map(k=>seed.position[k]+(free?d[k]*i*gap/(reach||1):k===u?Math.sign(d[u])*i*gap:0))
   const next={...clone(seed),position:[...at.map(Math.round),seed.position[2]]}
   if(free&&i)spots.push(atKerb(snapTo(next,next.position,e,false),d,gap))
   else{updateHeight(next);spots.push(next)}
  }
 }
 const key=JSON.stringify(spots.map(o=>[o.position,o.rotation]))
 if(key!==action.planKey){
  action.planKey=key
  scene=unpack(snapshot(old))
  action.changed=false
  action.last=null
  action.blocked=null
  action.count=action.skipped=0
  action.cleared=[]
  for(const spot of spots){
   // A row of alleys takes the place of small things like the first one does.
   if(Spot.single(pick))spot.cleared=giveWay(spot).cleared
   const issue=placementIssue(spot)||count>0&&overEdge(spot)
   if(issue){
    action.blocked??=issue
    if(!issue.existing)action.skipped++
    continue
   }
   action.cleared.push(...spot.cleared||[])
   action.last=obj(layLot({entry:spot,cleared:spot.cleared}))
   action.changed=true
   action.count++
  }
  render()
  foretell()
 }
 const lost=!action.changed&&action.blocked
 obstacle(lost||null)
 $('snapGuide').innerHTML=lost?footprint(spots.at(-1),true):''
 readout(e,lost?'놓으면 취소돼요':hideNote(action.hides,name(pick)+(gaps[0]?' '+action.count+'개':'')),!!lost)
}
// The way the street or sidewalk under the brush is heading, in plan.
function streetAhead(){
 if(action.mode==='mapRoad'){
  const points=action.fit?.roads.at(-1)?.points
  if(!points)return
  const [[a,b],[c,d]]=points.slice(-2),length=Math.hypot(c-a,d-b)
  return [(c-a)/length,(d-b)/length,0]
 }
 const leg=['road','pave'].includes(action.mode)&&action.stroke.last?.at(-1)
 if(!leg)return
 const ahead=[0,0,0]
 ahead[leg.u]=Math.sign(leg.b-leg.a)
 return ahead
}
// A street can be longer than the window. A brush held at the edge pulls the
// paper along, and the stroke goes on over what comes into view.
let edgeFrame=0
function followEdge(now){
 edgeFrame=0
 // A move that still waits for its frame says where the hand is now. Without
 // it the paper would run on after the hand has left the edge.
 const e=action&&(pendingMove||action.at)
 if(!e||action.outside||!canContinueGesture(e))return
 let [x,y]=View.edge([e.clientX,e.clientY],canvas.getBoundingClientRect(),30)
 // A stroke that begins at the edge has to leave it once.
 if(!x&&!y){action.inside=true;action.pulled=null}
 // A hand that only shoots across the edge and comes back leaves the paper alone.
 else if(action.inside&&now-(action.pulled??=now+100)<0)edgeFrame=requestAnimationFrame(followEdge)
 else if(action.inside){
  // Go on along the street, or it would turn off as soon as the paper slides.
  const ahead=streetAhead()
  if(ahead){
   const [dx,dy]=flatProject(ahead,scene.view),size=Math.hypot(dx,dy)
   if(x*dx+y*dy<0){
    const pull=Math.max(Math.abs(x),Math.abs(y))/size
    x=-dx*pull
    y=-dy*pull
   }
  }
  // Up to 600 px a second, whatever the screen and the drawing allow.
  const far=Math.min(50,now-action.pulled)*.6
  action.pulled=now
  slide(x*far,y*far)
  // The same spot on the screen is another place on the paper now.
  action.path?.push(e)
  pendingMove=e
  flushMove()
 }
}
// Another button that comes down during a stroke or a move belongs to neither.
// Chrome tells it as a move, and lets go of the pointer when it comes up again.
let holding=1,second=false
canvas.addEventListener('pointerdown',e=>{
 if(action)return
 holding=[1,4,2][e.button]
 second=false
},true)
// True once the first button is up while the other one is still down.
function firstUp(e){
 if(!action||e.pointerType!=='mouse'||e.type!=='pointermove')return false
 if(e.buttons&~holding)second=true
 return second&&!(e.buttons&holding)
}
canvas.onpointermove=event=>{
 if(action&&action.pointer!==event.pointerId)return
 if(firstUp(event)){canvas.onpointerup(event);return}
 const e=action&&(pick||drawnOn())?onPaper(event):event
 if(action)action.handAt=[e.clientX,e.clientY]
 if(['pave','gap','road','mapRoad','mapWalk'].includes(action?.mode)||(action?.mode==='modules'&&action.stroke)){
  // A captured stroke can leave the drawing and come back before release.
  // Never replay samples over the palette as extra tiles or bends.
  const samples=event.getCoalescedEvents?.()
  for(const sample of samples?.length?samples:[event]){
   const at=onPaper(sample)
   if(onDrawingSurface(at))action.path.push(at)
  }
 }
 if(!action&&!aim&&!pick&&(hand||!peek.enabled()||e.pointerType==='touch'))return
 pendingMove=e
 if(!animationFrame)animationFrame=requestAnimationFrame(flushMove)
}
function endGesture(cancelled=false){
 const save=action.saveOnRelease&&!cancelled
 if(!cancelled)holdObstacle()
 Align.clear()
 workspace.classList.remove('manipulating','panning')
 clearBars()
 turning=false
 $('readout').hidden=true
 $('snapGuide').replaceChildren()
 showCarrier(null)
 action=null
 welcome()
 mark()
 drawFill()
 if(save)$('save').click()
}
// The bars only float above the paper, so a stroke runs on underneath them. An
// open panel and the palette are places of their own, unless a stroke or a pull
// that began on the paper comes there. Captured events name the canvas as their
// target everywhere, even outside the window.
function onDrawingSurface(e){
 const b=canvas.getBoundingClientRect()
 if(e.clientX<b.left||e.clientX>=b.right||e.clientY<b.top||e.clientY>=b.bottom)return false
 return drawnOn()||!document.elementFromPoint(e.clientX,e.clientY)?.closest('#library,#inspector,.popup,dialog')
}
// What is drawn or pulled longer stays on the paper wherever the hand ends. A
// card from the palette goes back there, and so does a thing that is carried.
const drawnOn=()=>!!action&&!action.fromCard&&(!!pick||['side','section'].includes(action.mode)||action.mode==='resize'&&action.info?.axis!==2)
// A brush that runs off the window, over the title bar or the palette stays at
// the edge of the paper. A fast hand always goes a little too far.
function onPaper(e){
 if(['pan','turn'].includes(action?.mode))return e
 const {left,top,right,bottom}=canvas.getBoundingClientRect()
 const x=clamp(e.clientX,left,right-1),y=clamp(e.clientY,top,bottom-1)
 if(x===e.clientX&&y===e.clientY||!drawnOn()&&document.elementFromPoint(e.clientX,e.clientY)?.closest('#library,#inspector,.popup,dialog'))return e
 const {type,pointerId,pointerType,button,buttons,altKey,shiftKey,ctrlKey,metaKey}=e
 return {type,pointerId,pointerType,button,buttons,altKey,shiftKey,ctrlKey,metaKey,clientX:x,clientY:y}
}
// Bars above the hand turn to glass, so that it sees what it draws.
const bars=[...workspace.querySelectorAll('.floating,.canvasNotes')]
function clearBars(e){
 for(const bar of bars){
  const b=e&&bar.getBoundingClientRect()
  bar.classList.toggle('glass',!!b&&e.clientX>b.left-24&&e.clientX<b.right+24&&e.clientY>b.top-24&&e.clientY<b.bottom+24)
 }
}
function cancelPending(message='진행 중인 작업을 취소했어요. 다시 그리거나 옮길 수 있어요.'){
 if(action){
  const looking=action.mode==='pan'
  canvas.onpointercancel()
  if(!looking){tip(message);return true}
 }
 if(aim){stopAim();return true}
 return false
}
function canContinueGesture(e){
 // Looking around and turning only ask for a direction, wherever that ends.
 if(action.mode==='pan'||action.mode==='turn'||onDrawingSurface(e))return true
 // Vertical handles reach their min/max even when the mouse overshoots
 // the top or bottom of the window. They never place a new object.
 return action.mode==='resize'&&action.info.axis===2&&e.pointerType==='mouse'&&
  (e.clientY<0||e.clientY>=innerHeight)&&e.clientX>=0&&e.clientX<innerWidth
}
canvas.onpointerup=e=>{
 if(!action||action.pointer!==e.pointerId)return
 if(pick||drawnOn())e=onPaper(e)
 if(!canContinueGesture(e)){
  cancelPending('도면 밖에서 놓아 취소했어요. 도면 안에서 손을 떼세요.')
  return
 }
 if(animationFrame){cancelAnimationFrame(animationFrame);flushMove()}
 if(action.mode==='pan'){
  const {tap}=action
  pendingMove=e
  flushMove()
  const click=!action.moved
  endGesture()
  if(tap&&click)pickFront(tap)
  else canvas.onpointermove(e)
  return
 }
 if(['mapSite','mapRoad','mapWalk','mapFit'].includes(action.mode)){finishMapBrush(e);return}
 if(action.mode==='map'){
  const moved=action.moved||Math.hypot(e.clientX-action.start[0],e.clientY-action.start[1])>4
  const {tap}=action
  mapTools.drag(action.drag,plane(e),snapStep(e),true,moved,e)
  endGesture()
  if(tap&&!moved)pickFront(tap)
  return
 }
 // A fast lift can arrive at a different coordinate from the final move
 // sample. Validate the actual drop before accepting the preview.
 const [lastX,lastY]=action.lastPoint||action.start
 if(['move','resize','run','piece','place'].includes(action.mode)&&(lastX!==e.clientX||lastY!==e.clientY||
   action.bank&&action.moved&&action.bankAlt!==e.altKey||
   (action.mode==='resize'||action.mode==='piece')&&action.moved&&action.resizeAlt!==e.altKey)){
  pendingMove=e
  flushMove()
 }
 if(['resize','side'].includes(action.mode)&&action.tap&&!action.moved){
  const {tap}=action
  endGesture()
  pickFront(tap)
  return
 }
 if(action.mode==='resize'&&action.tapWalk&&!action.moved){
  selected=action.tapWalk
  piece=null
  junctionRef=pickIntersection(e,obj())
  inspect();tip(selectionHint(obj()))
  endGesture();return
 }
 if(action.mode==='section'){
  if(action.moved)dragSection(e)
  else tip('길 위에서 누른 채 끌어 바꿀 구간을 표시하세요.')
  endGesture();return
 }
 if(action.mode==='road'){finishRoad(e);return}
 if(action.mode==='side'){finishSide(e);return}
 if(action.mode==='set'){finishSet(e);return}
 if(action.mode==='modules'){finishModules(e);return}
 if(action.mode==='lower'){finishLower(e);return}
 // A tap on the rotation handle computes its first preview on release.
 if(action.mode==='turn'&&!action.moved){
  // The bar waits under the pointer for the next press.
  parkBar();turning=true
  turnDrag(e,true)
 }
 if(action.invalidRamp||action.invalidCrossing||action.invalidEdit){
  // Never commit the last valid intermediate frame after a missed drop.
  const issue=action.invalidCrossing||action.invalidEdit||{message:curbHint}
  canvas.onpointercancel()
  tip('변경 취소 · '+issue.message)
  obstacle(issue)
  return
 }
 if(action.mode==='pave'){finishPaving(e);return}
 if(action.mode==='gap'){
  if(action.moved||Math.hypot(e.clientX-action.start[0],e.clientY-action.start[1])>4)paintGap([e])
  checkpoint(action.old)
  render()
  tip('보도 사이 틈을 메웠어요. 이어서 그리거나 완료를 누르세요.')
  endGesture()
  return
 }
 if(action.mode==='place'&&!action.changed&&action.existing&&!action.moved){
  const id=action.existing
  endGesture()
  reopen(id,e)
  return
 }
 if(action.mode==='lot'){
   dragLot(e)
   const {candidate,cleared,note,existing}=action
   if(candidate){
    const id=layLot({entry:candidate,cleared}),placed=action.last=obj(id)
    keepTap(e)
    checkpoint(action.old)
    render()
    if(landmark(placed.code)||placed.options.buildingType&&window.AtlasBuildings.height(placed.options)*scale>canvas.clientHeight*.48)revealBuilding(id)
    tip(lotDone(placed,{cleared,note})+(cleared.length?'':' '+(hidDone(placed)||'이어서 놓거나 완료를 누르세요.')))
   }
   endGesture()
   if(existing)reopen(existing,e)
   return
 }
 if(action.changed){
   if(action.mode==='move'&&obj())selected=connectPlant(obj()).instanceId
   checkpoint(action.old)
   // The card stays in the hand until 완료, which opens the last one.
   const fresh=['place','run','attach'].includes(action.mode)
   if(fresh)keepTap(e)
   render()
   if(!fresh||drawing(pick)||selected)inspect()
   if(selected){
    if(action.mode!=='turn'&&(obj().options.buildingType||drawing(obj().code)||landmark(obj().code)))revealBuilding(selected)
    if(action.mode==='turn')keepHome(action.home)
    const done=piece?'':action.mode==='move'&&seatDone(action.origin,obj())||(action.setPlan?setDone(obj().code,action.setPlan,' ').trim():action.stopped?action.stopped+'에 닿는 데까지 늘렸어요.':
      action.made&&(!action.made.cleared?.length&&!action.made.slabs&&action.mode==='move'&&heldDone(action.held)||roomDone(action.made,action.mode==='resize'?'':undefined)||action.mode==='resize'&&obj().code==='road.straight'&&pushed(action.made))||action.mode==='move'&&(action.joins&&'기존 대지와 하나로 합쳤어요.'||hidDone(obj()))||hidNew(obj(),action.origin).length&&hidDone(obj())||
     (!action.aside?'':action.mode==='turn'?TURNED:'겹치지 않게 빈자리로 옮겼어요.'+UNDO))
    tip((['move','turn'].includes(action.mode)?moveDone(signalPosts(action.old.objects),done):done)||(piece?Pieces.geometry(obj(),piece).hint:selectionHint(obj())))
   }else if(fresh)tip(moveDone(signalPosts(action.old.objects),seatDone(null,action.last)||(action.cleared?.length?tookPlace(name(pick),action.cleared):
    (action.count>1?name(pick)+' '+action.count+'개를':objectOf(name(pick)))+' '+
    (action.mode==='attach'?'나무에 달았어요':action.aside&&!hides(action.last).length?'겹치지 않게 빈자리에 놓았어요':'놓았어요')+'. '+
    (Overpass.supports(pick)&&hiddenStairs([action.last]).trim()||action.skipped&&(action.blocked.edge?'높은 대지 가장자리 ':'겹치는 ')+action.skipped+'자리는 비워 두었어요.'||action.last&&(hidDone(action.last)||blocks(action.last)&&'차도를 이어 그리면 산을 갈라 지나가요.')||'이어서 놓거나 완료를 누르세요.'))))
 }else{
   if(action.affected)inspect()
   const why=action.mode==='move'&&action.moved&&(heldDone(action.held,true)||action.stuck||action.homing&&homeDone('끌면'))
   if(why)tip(why)
   if(action.mode==='resize'&&action.moved&&obj()){
    const {shape,info,origin}=action
    const measure=shape&&info.key==='repeat'
     ?shape.cols+' × '+shape.rows.length+'칸 · 길이 '+shape.cols*3+' m'+(shape.cols===1?' · 최소':'')
     :H.label(origin,info)
    tip('크기 유지 · '+measure)
   }
 }
 const tap=!action.moved&&!action.changed&&action.tap,refused=!action.changed&&pick&&!$('obstacle').hidden
 endGesture()
 if(tap)pickFront(tap)
 // What was refused stays at the pointer with its red line, not only the words.
 else if(refused&&e.pointerType==='mouse')canvas.onpointermove(e)
}
canvas.onpointercancel=event=>{
 // Looking around has changed nothing that could be taken back.
 if(action?.mode==='pan'){
  const {pointer}=action
  if(canvas.hasPointerCapture(pointer))canvas.releasePointerCapture(pointer)
  pendingMove=null
  endGesture(true)
  return
 }
 $('ghost').replaceChildren();$('snapGuide').replaceChildren();Align.clear()
 pendingMove=null
 if(action){
  const {pointer,old,moved}=action
  if(action.mode==='map')mapTools.cancel(action.drag)
  if(section&&action.rangeBefore)Object.assign(section,action.rangeBefore)
  if(canvas.hasPointerCapture(pointer))canvas.releasePointerCapture(pointer)
  if(action.parent){selected=action.parent.id;piece=action.parent.piece}
  if(action.shape||action.lot)selected=action.selection.selected
  scene=old
  endGesture(true);render();inspect()
  // The browser takes a finger away when the system wants the touch.
  if(event&&moved)tip('끌다가 끊겨서 취소했어요. 다시 끌어 주세요.')
 }
 stopAim();clearObstacle();peek.clear()
}
// A release in another window may never reach this tab. Never let a stale
// stroke resume or block the next click after capture or focus was lost.
canvas.addEventListener('lostpointercapture',e=>{
 if(action?.pointer!==e.pointerId||canvas.hasPointerCapture(e.pointerId))return
 if(second&&e.buttons&holding)canvas.setPointerCapture(e.pointerId)
 else if(e.pointerType==='mouse'&&!(e.buttons&holding))letGo(e)
 else cancelPending()
})
// A quick hand lets go so soon that the browser tells of a mouse without a
// button before it tells of the release. That is the end of the stroke, not an
// interruption: what was just shown stays. The release itself follows at once
// and knows the place best. Where it never comes, the last place counts.
function letGo(e){
 const held=action
 setTimeout(()=>{
  if(action!==held)return
  const [clientX,clientY]=held.handAt||[e.clientX,e.clientY]
  const {pointerId,pointerType,button,buttons,altKey,shiftKey,ctrlKey,metaKey,target}=e
  canvas.onpointerup({type:'pointerup',pointerId,pointerType,button,buttons,altKey,shiftKey,ctrlKey,metaKey,target,clientX,clientY})
 },80)
}
function interruptStroke(){
 palettePress=null
 if(action)cancelPending('끌다가 끊겨서 취소했어요. 다시 끌어 주세요.')
}
window.addEventListener('blur',interruptStroke)
document.addEventListener('visibilitychange',()=>{if(document.hidden)interruptStroke()})
window.addEventListener('resize',interruptStroke)
// What lies between two fingers that turn the view, for as long as they do. On
// a tower it is the floor that they hold and not the ground far behind it.
let between=null
window.AtlasTouchView.attach(canvas,{
 // Something is on its way that a second finger could spoil.
 busy:()=>!!aim||!!action&&action.mode!=='pan',
 finish(event){
  if(!action)return
  canvas.onpointermove(event)
  canvas.onpointerup(event)
 },
 cancel(begun=false){
  orbit.interrupt()
  // The new place may lie outside the window. Looking for it keeps the move.
  if(aim){
   Align.clear();clearObstacle()
   $('readout').hidden=true
   $('ghost').replaceChildren();$('snapGuide').replaceChildren()
   tip(aim.duplicate?'복사본을 놓을 곳을 누르세요. 원본은 그대로 남아요.':'옮길 곳을 누르세요.')
   return
  }
  const previous=action?.selection
  if(previous)({selected,piece,junctionRef}=previous)
  canvas.onpointercancel()
  tip(begun?'두 손가락이 닿아서 방금 하던 동작을 취소했어요.':previous?.hint||'두 손가락으로 화면을 옮기고, 확대하고, 돌릴 수 있어요.')
 },
 get(){return {scale,base,offset}},
 set(next,position){scale=next;offset=position;setTransform();mark()},
 twist(degrees,at){
  const {left,top}=canvas.getBoundingClientRect(),clientX=left+at[0],clientY=top+at[1],target=document.elementFromPoint(clientX,clientY)
  between??=target?.closest('#draw .unit,#draw .mapUnit')?pivotAt({target,clientX,clientY}):unproject(...at)
  orbit.twist(degrees,between)
 },
 settle(more){
  between=null
  orbit.interrupt()
  if(more)orbit.land()
 },
 defer(){return !!aim},
 discard:()=>stopAim(),
 preview(event){
  if(aim)aimAt(event,false)
 },
 release(event){
  if(event.type==='pointercancel'||!onDrawingSurface(event)){
   stopAim()
   return
  }
  if(aim)aimAt(event,true)
 }
})
canvas.onpointerleave=e=>{
 peek.clear();hoverPoint=null
 if(!action){
  // Touch browsers dispatch pointerleave immediately after each tap.
  if(e.pointerType!=='touch'&&!heldUntil)clearObstacle()
  welcome()
  Align.clear();pendingMove=null;$('readout').hidden=true;$('ghost').replaceChildren();$('snapGuide').replaceChildren()
  drawFill()
 }
}
canvas.oncontextmenu=e=>{
 e.preventDefault()
 if(orbit.consumeMenu(e)||second)return
 if(aim){stopAim();return}
 if(action){
  // A long touch on something reports the same event. It picks like a tap.
  const tap=action.mode==='pan'&&!action.moved&&action.tap
  canvas.onpointercancel()
  if(tap)pickFront(tap)
  return
 }
 if(pick){setTool('pointer');return}
 // A short secondary drag can also be an attempt to orbit the camera.
 // Inspection is reversible, even for a group with attached objects.
 const id=e.target.closest('.unit,.mapUnit')?.dataset.id
 if(id?.startsWith('mapshape/')){
  const hit=mapTools.hit(e,id)
  if(!hit)return
  setTool('pointer')
  mapTools.start(hit,plane(e,hit.z),e)
  mapTools.properties(true)
  return
 }
 if(!id||!obj(id))return
 setTool('pointer')
 selected=id;propertiesHidden=false
 inspect();mark()
 $('inspector').scrollTop=0
 tip(selectionHint(obj()))
}
// Scrolling with two fingers slides the paper, pinching and a wheel zoom. The
// bars floating above it are no place of their own; an open panel scrolls.
let lastWheel=null
workspace.addEventListener('wheel',e=>{
 const list=e.target.closest('.lightBody')
 if(!e.ctrlKey&&(e.target.closest('#inspector,.popup')||list?.scrollHeight>list?.clientHeight))return
 e.preventDefault()
 if(action||orbit.active())return
 lastWheel=View.wheel(e,lastWheel,devicePixelRatio)
 const {pan,factor}=lastWheel,r=canvas.getBoundingClientRect()
 if(pan)slide(...pan)
 else if(factor!==1)zoom(factor,e.clientX-r.left,e.clientY-r.top)
 // The brush shows what it would do under the pointer, not where it was.
 if((pick||aim)&&canvas.contains(e.target))canvas.onpointermove(e)
},{passive:false})
// Pinching a panel or the palette would blow up the whole page instead, with
// no visible way back. Ctrl with a real wheel stays the browser's own zoom.
document.addEventListener('wheel',e=>{
 if(e.ctrlKey&&View.wheel(e).kind==='pinch')e.preventDefault()
},{passive:false})
// A quick stroke with a finger ends as a fling for Chrome on Android and Linux, also
// where nothing scrolls. It then takes the next tap as the stop of that fling, and a
// press on 완료 within half a second did nothing. These surfaces follow the finger
// themselves, so the browser needs no gesture there.
const followed='#canvas,#mapCanvas,#finderCanvas,#parkMap,#compoundMap,#drawingTurn,#sunPad,#lightHours,.editing .stage>svg'
const keepTouch=e=>{if(e.cancelable)e.preventDefault()}
for(const surface of document.querySelectorAll('#canvas,#mapCanvas,#finderCanvas,#parkMap,#compoundMap,#drawingStage,#drawingTurn,#lightPanel')){
 surface.addEventListener('touchmove',e=>{if(e.target.closest(followed))keepTouch(e)},{passive:false})
 // A grip is drawn anew while it is dragged. The touch stays with the old one, which
 // is out of the page by then, so its moves never reach the surface.
 surface.addEventListener('touchstart',e=>{
  const held=e.target
  if(!held.closest(followed))return
  held.addEventListener('touchmove',keepTouch,{passive:false})
  for(const end of ['touchend','touchcancel'])held.addEventListener(end,()=>held.removeEventListener('touchmove',keepTouch),{once:true})
 },{passive:true})
}
// Safari reports that pinch as a gesture with a scale of its own. It does so
// for fingers on glass as well, which the touch view already follows.
let spread=1
document.addEventListener('gesturestart',e=>{e.preventDefault();spread=1})
document.addEventListener('gesturechange',e=>{
 e.preventDefault()
 const factor=e.scale/spread,r=canvas.getBoundingClientRect()
 spread=e.scale
 if(navigator.maxTouchPoints||action||orbit.active()||!workspace.contains(e.target))return
 // Not every version says where the pointer is.
 if(e.clientX==null){zoom(factor);return}
 zoom(factor,e.clientX-r.left,e.clientY-r.top)
 if((pick||aim)&&canvas.contains(e.target))canvas.onpointermove(e)
})
function download(blob,filename){
 const link=document.createElement('a')
 link.href=URL.createObjectURL(blob);link.download=filename
 document.body.append(link);link.click();link.remove()
 setTimeout(()=>URL.revokeObjectURL(link.href),10000)
}
function today(){
 const now=new Date(),two=n=>String(n).padStart(2,'0')
 return now.getFullYear()+'-'+two(now.getMonth()+1)+'-'+two(now.getDate())
}
// The title names the file, the day tells two exports of one drawing apart.
function fileName(ext,part=''){
 const title=saving.title.normalize('NFC').replace(/[\\/:*?"<>|\s]+/g,' ').replace(/^[ .]+/,'').slice(0,60).trim()||'도면'
 return title+part+' '+today()+'.'+ext
}
// The line below an exported picture, when it is wanted: the name of the work, a
// square on the ground with the length of its side, and the day. The square lies
// as the drawing does, so it measures both directions of the streets in any view.
$('captionOut').checked=AtlasInterface.kept('atlas.caption')==='on'
$('captionOut').onchange=e=>AtlasInterface.keep('atlas.caption',e.target.checked?'on':'off')
function captionBelow([left,top,width,height],px){
 const font=Math.min(60,px/28)/px*width,y=top+height
 const tile=mm=>{
  const [o,a,b]=[[0,0,0],[mm,0,0],[0,mm,0]].map(p=>flatProject(p,scene.view))
  const ring=[o,a,[a[0]+b[0]-o[0],a[1]+b[1]-o[1]],b],[xs,ys]=[0,1].map(i=>ring.map(p=>p[i]))
  return {mm,ring,l:Math.min(...xs),t:Math.min(...ys),w:Math.max(...xs)-Math.min(...xs),h:Math.max(...ys)-Math.min(...ys)}
 }
 const sizes=[100,200,500,1e3,2e3,5e3,1e4,2e4,5e4,1e5,2e5].map(tile)
 const {mm,ring,l,t,w,h}=sizes.findLast(s=>s.h<=3.2*font&&s.w<=width*.2)||sizes[0]
 const band=Math.max(h,font)+1.4*font,middle=y+band/2,base=middle+.36*font
 const day=left+width-font,length=day-12.5*font,x=length-.6*font-w
 const room=Math.max(4,Math.floor((x-left-2*font)/font)),title=saving.title
 const text=(x,anchor,words,more='')=>'<text x="'+x+'" y="'+base+'" text-anchor="'+anchor+'" fill="#1f2328" font-family="sans-serif" font-size="'+font+'"'+more+'>'+esc(words)+'</text>'
 return {band,html:'<rect x="'+left+'" y="'+y+'" width="'+width+'" height="'+band+'" fill="white"/>'+
  text(left+font,'start',title.length>room?title.slice(0,room-1)+'…':title,' font-weight="600"')+
  '<path d="M'+ring.map(([u,v])=>(u-l+x)+' '+(v-t+middle-h/2)).join('L')+'Z" fill="#f3f4f5" stroke="#1f2328" stroke-width="'+font/16+'" stroke-linejoin="round"/>'+
  text(length,'start','한 변 '+Words.size(mm))+text(day,'end',today())}
}
function gridSettings(){
 return {stepMm:Number($('snapStep').value),snap,visible:$('gridBtn').getAttribute('aria-pressed')==='true'}
}
function documentData(){
 const output=clone(scene)
 // Earlier editors understand the four presets and ignore the fine angle. A
 // view that was turned by hand is kept to the degree.
 output.view=Math.round(scene.view)%360
 if(output.pitchDeg!=null)output.pitchDeg=Math.round(output.pitchDeg)
 if(output.view%90!==45){
  output.viewOffsetDeg=output.view%90-45
  output.view-=output.viewOffsetDeg
 }
 if(output.mapSource==='OpenStreetMap')output.attribution=AtlasMapImport.attribution(output.openFreeMap)
 output.grid=gridSettings()
 const relations=[],layout=G.context(scene.objects)
 for(const item of output.objects){
   const meta=A.items[item.code]
   if(meta){item.version=meta.version;item.sha256=meta.sha256}
   relations.push(...G.expand(G.attach(item,layout)).relations)
 }
 output.relations=relations
 output.publication={status:'draft'}
 return AtlasMapPresets.save(output)
}
function visibleBounds(){
 return [-offset[0]/scale,-offset[1]/scale,canvas.clientWidth/scale,canvas.clientHeight/scale]
}
async function saveImage(png,viewport=false){
 Align.clear()
 peek.clear()
 if(!$('fileNotice').hidden)tip('')
 if(!parts.length){fileProblem($('emptyExport').textContent);return}
 const [x,y,w,h]=currentBox,margin=Math.max(w,h)*.035
 const box=viewport?visibleBounds():[x-margin,y-margin,w+2*margin,h+2*margin]
 if(viewport&&!parts.some(({box:[a,b,u,v]})=>a+u>box[0]&&b+v>box[1]&&a<box[0]+box[2]&&b<box[1]+box[3])){
  fileProblem('현재 화면에 물체가 없어요. 전체 보기로 돌아가거나 전체 PNG를 선택하세요.')
  return
 }
 const scale=3600/Math.max(box[2],box[3])
 const width=Math.round(box[2]*scale)
 let height=Math.round(box[3]*scale)
 const keys=new Set(parts.map(p=>p.key).filter(Boolean))
 for(const p of parts)if(p.children)for(const ref of p.children)keys.add(ref)
 // Signal heads and tactile tiles are nested in their street, not
 // separate placements in the top-level render list.
 for(const use of $('draw').querySelectorAll('[data-map-crossing] use[href^="#"]'))
  keys.add(use.getAttribute('href').slice(1))
 const defs=[...keys].map(k=>$(k))
 if(defs.some(node=>node.hasAttribute('data-art-pending'))){
  window.AtlasArtwork.retry()
  fileProblem('장면에 쓰인 그림을 불러오는 중이에요. 잠시 후 다시 저장하세요.')
  return
 }
 // The projected markup includes dimensions, angle and ink. Share exact
 // matches while keeping every placement in its current paint order.
 const drawings=new Map(),references=new Map()
 for(const p of parts)if(p.html&&drawing(p.code)){
  if(!drawings.has(p.html))drawings.set(p.html,[])
  drawings.get(p.html).push(liveNodes.get(p.instanceId))
 }
 let library=defs.map(node=>node.outerHTML).join('')
 for(const [html,nodes] of drawings)if(nodes.length>1){
  const id='drawing-'+references.size
  library+='<g id="'+id+'">'+html+'</g>'
  for(const node of nodes)references.set(node,id)
 }
 const draw=$('draw')
 const body=references.size?[...draw.children].map(node=>{
  const id=references.get(node)
  if(!id)return node.outerHTML
  const copy=node.cloneNode(false)
  copy.innerHTML='<use href="#'+id+'"/>'+(node._shade||'')
  return copy.outerHTML
 }).join(''):draw.innerHTML
 const background=lighting?'<rect x="'+box[0]+'" y="'+box[1]+'" width="'+box[2]+'" height="'+box[3]+'" fill="'+lighting.c.sky+'"/>':''
 let caption=''
 if($('captionOut').checked){
  const {band,html}=captionBelow(box,width)
  caption=html
  box[3]+=band
  height=Math.ceil(box[3]*scale)
 }
 // Put the credit in its own margin, including when rasterizing the SVG.
 let credit=''
 if(scene.mapSource==='OpenStreetMap'){
  const lines=[AtlasMapImport.creditMarkup(scene.openFreeMap,true)]
  if(scene.openFreeMap===true)lines.push('openfreemap.org · openmaptiles.org · openstreetmap.org/copyright')
  const font=Math.min(28,width/(lines.length===2?40:36))/scale
  const margin=(2+1.25*(lines.length-1))*font
  const top=box[1]+box[3]
  credit='<rect x="'+box[0]+'" y="'+top+'" width="'+box[2]+'" height="'+margin+'" fill="white"/>'+
   lines.map((line,i)=>'<text x="'+(box[0]+box[2]/2)+'" y="'+(top+(1.35+1.25*i)*font)+'" fill="#263b53" font-family="sans-serif" text-anchor="middle" font-size="'+font+'">'+line+'</text>').join('')
  box[3]+=margin
  height=Math.ceil(box[3]*scale)
 }
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="'+box.join(' ')+'"><title>'+esc(saving.title)+'</title><defs>'+
   (lighting?.gradients||'')+Daylight.bake(library,lighting)+'</defs>'+background+Daylight.bake(body,lighting)+caption+credit+'</svg>'
 const blob=new Blob([svg],{type:'image/svg+xml;charset=utf-8'})
 if(!png){download(blob,fileName('svg'));return}
 const img=new Image(),buffer=document.createElement('canvas')
 buffer.width=width;buffer.height=height
 const url=URL.createObjectURL(blob)
 const failed=()=>fileProblem('PNG를 저장하지 못했어요. SVG로 저장해 주세요.')
 try{
  img.src=url;await img.decode()
  buffer.getContext('2d').drawImage(img,0,0)
  buffer.toBlob(data=>{if(data)download(data,fileName('png',viewport?' 화면':''));else failed()})
 }catch{failed()}
 finally{URL.revokeObjectURL(url)}
}
function applyGrid(grid){
  $('snapStep').value=String(grid.stepMm)
  window.AtlasInterface.syncStep()
  snap=grid.snap
  $('snap').setAttribute('aria-pressed',snap)
  $('gridRect').style.display=grid.visible?'':'none'
  $('gridBtn').setAttribute('aria-pressed',grid.visible)
}
function replaceScene(next,work,startup=false,streetFrame){
 if(action)return
 roadView(false)
 setTool('pointer')
 const before=snapshot()
 before.replaced=true
 before.grid=gridSettings()
 before.work=saving.switchTo(work??saving.project())
 before.light=environment.recall(work?.meta?.light)
 before.streetFrame=streetView.switchTo(streetFrame)
 shelfOffsets.clear();resetFilters();lastView=null;$('tiles').scrollTo(0,0)
 // The controls own the live grid. Don't carry a file's original settings
 // into a later blank scene after the user has changed them.
 const {grid,...content}=next
 if(grid)applyGrid(grid)
 scene=content
 if(work?.example)saving.markExampleSaved()
 // Coalesce repeated blank clicks only. Two identical files still have
 // different save destinations and cannot share pending redo operations.
 if(!startup)remember(before,!work&&!before.work.title&&!before.work.meta&&!before.work.writer)
 render(true)
 // The sentence about the new scene comes next and takes some of the paper.
 requestAnimationFrame(()=>{if(View.same({scale,offset},fitted)){fit();mark()}})
}
$('sceneFile').onchange=async e=>{
 const f=e.target.files[0];e.target.value=''
 if(!f)return
 if(!$('fileNotice').hidden)tip('')
 try{
   window.AtlasScene.checkFile(f)
   const text=await f.text()
   if(/\.(osm|xml)$/i.test(f.name)){
    openMapFile(()=>window.AtlasMapData.parseXML(text),f.name)
    return
   }
   const input=JSON.parse(text)
   if(/\.facility\.json$/i.test(f.name)||input?.format===window.AtlasFacility.format){
    editDrawing(null,null,{},window.AtlasFacility.parse(text))
    return
   }
   if(Array.isArray(input?.elements)||input?.type==='FeatureCollection'||input?.type==='Feature'||/\.geojson$/i.test(f.name)){
    openMapFile(()=>window.AtlasMapData.parse(input),f.name)
    return
   }
   const next=window.AtlasScene.decode(input)
   try{replaceScene(next,saving.project(f.name.replace(/( \d{4}-\d\d-\d\d)?( ?\(\d+\))?\.json$/i,'')))}
   catch(error){
    // What cannot be drawn does not take the place of the open scene.
    console.warn(error)
    restore(true)
    history.forget()
    syncHistoryButtons()
    throw Error('이 장면은 그릴 수 없어 열지 않았어요. 파일이 손상되지 않았는지 확인해 주세요.')
   }
   tip('작업본을 열었어요. 편집해도 원본 파일은 유지돼요.')
 }catch(err){fileProblem(err instanceof SyntaxError?'파일을 열지 못했어요. JSON 형식을 확인해 주세요.':err.message)}
}
// What was left unfinished is not in the scene yet. Say where it waits.
const leftOver=said=>kept=>{
 if(kept||$('drawingWaits'))inspect()
 if(kept)tip(said)
}
function editDrawing(code=null,object=null,options={},file=null){
 const initial=code?{...drawing(code),...options}:file
 const left=leftOver(code?'고친 내용은 아직 적용하지 않았어요. ‘'+drawingLabel(code)+' 고치기’를 누르면 이어서 할 수 있어요.':
  file?'고친 내용은 아직 장면에 놓지 않았어요. 같은 파일을 다시 열면 이어서 할 수 있어요.':
  '만들던 것은 아직 장면에 놓지 않았어요. ‘내 건물’을 누르면 이어서 할 수 있어요.')
 Drawing.open({apply:model=>applyDrawing(model,code,object,true),save:download,keep:keepOnDevice,initial,left,
  about:object?.instanceId||code||(file?'file':null),
  button:object?'바꾼 모습 적용':'장면에 놓기',kind:shelf==='building'?'building':null,
  used:[...Object.values(scene.drawings||{}),...library.values()].map(m=>m.nameKo)})
}
// Library entries that duplicate a drawing already in this scene are hidden.
function libraryCodes(){
 if(!library.size)return []
 const inScene=new Set(Object.values(scene.drawings||{}).map(d=>JSON.stringify(Drawing.read(d))))
 return [...library].filter(([,model])=>!inScene.has(JSON.stringify(model))).map(([code])=>code)
}
async function loadLibrary(){
 try{
  const rows=await Library.list()
  library=new Map(rows.map(row=>['library.'+row.id,row.model]))
  palette()
 }catch{} // Private windows may refuse IndexedDB; scene drawings still work.
}
// Keep every registered drawing on this device and, with a linked folder,
// as facilities/<name>.facility.json. Public facilities stay public only.
// `follows` marks what nobody asked to save: the look that something in the scene
// has now. `old` is the look it had before. One building has one card.
let storing=Promise.resolve()
const inUse=model=>{const body=JSON.stringify(Drawing.read(model));return Object.values(scene.drawings||{}).some(d=>JSON.stringify(Drawing.read(d))===body)}
function keepOnDevice(model,{follows=false,old=null}={}){
 let body
 try{body=JSON.stringify(Drawing.read(model))}catch{return}
 if([...approved.values()].some(m=>JSON.stringify(m)===body))return
 storing=storing.then(async()=>{
  const entry=await Library.put(model,{follows,instead:old&&!inUse(old)?Library.id(old):null})
  if(entry.replaced)library.delete('library.'+entry.replaced)
  library.delete('library.'+entry.id)
  library=new Map([['library.'+entry.id,entry.model],...library])
  palette()
  return saving.facility(Library.fileName(entry.model),window.AtlasFacility.serialize(entry.model))
 }).catch(error=>{if(error?.message)tip(error.message)})
}
// A step back or forth changes looks, too. Then the card shows the look in the
// scene, and one that an edit had split off goes with it. `split` knows those.
const split=new Set()
function followLooks(was={},now={}){
 if(was===now)return
 for(const [code,model] of Object.entries(now))if(model!==was[code]&&(was[code]||split.has(code)))keepOnDevice(model,{follows:true,old:was[code]})
 for(const [code,model] of Object.entries(was))if(!now[code]&&split.has(code))storing=storing.then(async()=>{
  const id=Library.id(model)
  if(!inUse(model)&&await Library.release(id)){library.delete('library.'+id);palette()}
 }).catch(()=>{}) // The library may be closed; the scene does not need it.
}
async function forgetLibrary(code){
 if(!library.has(code))return
 if(!window.confirm('‘'+name(code)+'’을(를) 이 기기의 목록에서 지울까요? 장면에 놓은 것과 폴더의 파일은 그대로 남아요.'))return
 try{
  await Library.remove(code.slice('library.'.length))
  library.delete(code)
  palette()
  tip('이 기기의 목록에서 지웠어요.')
 }catch{tip('지우지 못했어요. 다른 탭에서 바뀌었는지 확인해 주세요.')}
}
// Drawing templates are immutable across the undo history. Editing one
// placement forks its template only if other objects still reference it.
// `stand` puts a new drawing into the scene at once, otherwise it goes into the
// hand like any other card.
function applyDrawing(model,code=null,object=null,stand=false){
  // Reopening the same facility, including from the public palette, reuses its
  // definition. Different geometry with the same name must remain independent.
  const body=JSON.stringify(model)
  const match=!object&&Object.entries(scene.drawings||{}).find(([,d])=>JSON.stringify(d)===body)
  let id=object?code:match?.[0]||code
  if(!match&&(!id||scene.objects.some(o=>o.code===code&&o!==object))){
   if(Object.keys(scene.drawings||{}).length>=250)throw Error('직접 만든 것은 한 장면에 250가지까지 넣을 수 있어요. 안 쓰는 것을 먼저 지워 주세요.')
   let n=1
   while(drawing('drawing.'+n))n++
   id='drawing.'+n
  }
  if(object){redraw();return}
  const place=stand&&standingPlace(id,model)
  if(stand&&!place)tip('빈자리를 찾지 못했어요. 놓을 곳을 직접 눌러 주세요.')
  setTool('pointer')
  resetFilters()
  // A card that was taken from the shelf is wanted as it is.
  if(!match){split.delete(id);keepOnDevice(model,{follows:stand})}
  if(!match||place)change(()=>{
   if(!match)scene.drawings={...scene.drawings,[id]:model}
   if(place)selected=insert(place)
  })
  if(place){
   inspect();revealBuilding(selected);mark()
   tip(name(id)+' · 끌어서 옮기고, 손잡이로 폭과 높이를 바꿔 보세요.')
   return
  }
  $('tiles').scrollTo(0,0)
  setTool('place',id)
  tip('놓을 곳을 누르세요.')

  // The placed one takes the new look. When it has become too big for its spot
  // it moves over to the nearest free one.
  function redraw(){
   let replacement=clone(object)
   replacement.code=id
   delete replacement.options.drawingKind
   Object.assign(replacement.options,AtlasFacility.placement(model))
   if(model.extend)Drawing.anchor(model,replacement,object.options.widthMm)
   updateHeight(replacement)
   let conflict=Rules.check(scene.objects,object,replacement),aside=false
   if(conflict&&!replacement.options.mapAngleDeg){
    const at=by=>{const next={...replacement,position:replacement.position.map((n,i)=>n+(by[i]||0))};updateHeight(next);return next}
    const step=Spot.beside([Rules.bounds(replacement)],Spot.taken(scene.objects,replacement),[12000,12000],by=>!Rules.check(scene.objects,object,at(by)))
    if(step){replacement=at(step);conflict=null;aside=true}
   }
   if(conflict)throw Error(conflict.message)
   keepOnDevice(model,{follows:true,old:id===code?drawing(code):null})
   if(id!==code)split.add(id)
   change(()=>{
    scene.drawings={...scene.drawings,[id]:model}
    scene.objects[scene.objects.indexOf(object)]=replacement
    G.settle(scene.objects,object,replacement,scene.mapShapes)
   })
   inspect();revealBuilding(object.instanceId)
   tip(aside?'바꾼 모습을 적용하고, 겹치지 않게 옆으로 옮겼어요.':'바꾼 모습을 적용했어요.')
  }
}
// In the middle of the view, or on the lot that is chosen on the map.
function standingPlace(id,model){
 const box=canvas.getBoundingClientRect(),lot=mapTools.selected?.(),step=snap?Number($('snapStep').value):100
 const at=(lot?.kind==='site'?[0,1].map(i=>(Math.min(...lot.points.map(p=>p[i]))+Math.max(...lot.points.map(p=>p[i])))/2):
  plane({clientX:box.left+box.width/2,clientY:box.top+box.height/2}).slice(0,2)).map(n=>Math.round(n/step)*step+0)
 const layout=G.context(scene.objects),busy=entry=>Rules.check(scene.objects,null,entry)
 const find=issue=>window.AtlasStanding.find(R.create(prospectiveId(),id,...at,0,0,AtlasFacility.placement(model)),{
  objects:scene.objects,shapes:scene.mapShapes,at,view:scene.view,issue,settle(entry){updateHeight(entry);return entry},
  height:(...p)=>surfaceAt(G.surface(scene.objects,p,null,layout),p).z})
 // Half over the edge of a raised lot only where there is no other place.
 return layout.terraces&&find(entry=>busy(entry)||crosses(brinks(entry)))||find(busy)
}
$('makeMissing').onclick=$('newDrawing').onclick=()=>editDrawing()
// Reuse the same picture cards and gestures for parts of a selected street.
// The preceding category, query and scroll position are restored on exit.
function closeDetails(){
 if(!detailShelf)return
 const {scroll}=detailShelf
 detailShelf=null
 $('addDetail').setAttribute('aria-expanded','false')
 $('endDetails').hidden=true
 $('tiles').setAttribute('aria-label','그릴 물체')
 palette()
 $('tiles').scrollTo(...scroll)
}
$('endDetails').onclick=()=>{
 if(action)return
 if(pick)setTool('pointer')
 else closeDetails()
 if(obj()){tip(selectionHint(obj()));$('addDetail').focus({preventScroll:true})}
 else canvas.focus({preventScroll:true})
}
$('addDetail').onclick=()=>{
 const mapped=mapTools.selected()?.kind==='road'&&!mapTools.fitting()
 if(action||!obj()&&!mapped)return
 if(detailShelf){$('endDetails').click();return}
 const list=$('tiles'),host=mapped?{code:'road.straight'}:parts.find(p=>p.instanceId===selected)||obj()
 const codes=mapped?[paving,R.crossing,zebra]:Shelves.additions(host)
 if(!codes.length)return
 const label=name(host.code)+'에 추가'
 detailShelf={id:selected,codes,mapped,scroll:[list.scrollLeft,list.scrollTop]}
 $('addDetail').setAttribute('aria-expanded','true')
 $('endDetails').hidden=false
 $('endDetails').firstElementChild.textContent=label
 $('endDetails').setAttribute('aria-label',label+' 닫기')
 list.setAttribute('aria-label',label)
 palette()
 list.scrollTo(0,0)
 list.querySelector('button')?.focus({preventScroll:true})
 tip('그림을 고른 뒤 설치할 위치를 누르세요.')
}
document.addEventListener('keydown',e=>{
 if(detailShelf&&e.key==='/'&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!e.isComposing&&
    !e.target.closest('input,textarea,select,dialog'))$('endDetails').click()
},true)
function resetFilters(){
 closeDetails()
 $('query').value=$('motionFilter').value=collection=''
 shelf='all';usedOnly=false
}
// Looking through the cards leaves the tool in the hand alone.
function searchChanged(){
 closeDetails()
 palette()
 $('tiles').scrollTo(0,0)
}
const shelfOffsets=new Map()
// Another shelf means that another thing is wanted, so the tool goes back. What
// is selected stays so until one of the cards is taken.
// `keep` only brings the cards back after a search without a result.
function showShelf(key,keep=false){
 if(action)return
 const list=$('tiles')
 if(!detailShelf&&!$('query').value&&!$('motionFilter').value&&!collection&&!usedOnly)
  shelfOffsets.set(shelf,[list.scrollLeft,list.scrollTop])
 const offset=key!==shelf&&shelfOffsets.get(key)
 if(!keep||!pick)setLook('pointer')
 sought=!!pick
 resetFilters()
 shelf=key
 searchChanged()
 if(offset)list.scrollTo(...offset)
 if(!scene.objects.length)$('startHere').hidden=true
 if(!pick)tip('목록에서 그림을 고른 뒤 놓을 곳을 누르세요.')
}
$('query').oninput=()=>{
 shelf='all'
 sought=!!pick
 searchChanged()
}
$('query').onkeydown=e=>{
 if(e.key!=='Enter'||e.isComposing||e.keyCode===229||!$('query').value.trim())return
 const tile=$('tiles').querySelector('button')
 if(!tile)return
 e.preventDefault()
 if(tile.getAttribute('aria-pressed')!=='true')tile.click()
 canvas.focus({preventScroll:true})
}
$('clearSearch').onclick=()=>{
 const previous=$('query').value
 if(previous.trim()&&(collection||usedOnly||$('motionFilter').value)){
  resetFilters()
  $('query').value=previous
  searchChanged()
 }else showShelf('all',true)
 $('query').focus({preventScroll:true})
}
$('used').onclick=()=>{usedOnly=!usedOnly;searchChanged()}
for(const [id,type] of [['mine','drawing'],['communityFilter','community']])
 $(id).onclick=()=>{
  const next=collection===type?'':type
  resetFilters();collection=next;searchChanged()
 }
// Pressing an armed card puts it back. After something has been placed, or
// taken back again, the same press means one more, just like before the first
// one. A card that was looked for in between is wanted too.
let sought=false
function pressAgain(){
 const more=placed||takenBack
 if(!more&&!sought){setTool('pointer');return}
 tip(more?'계속 놓을 수 있어요. 끝내려면 '+$('finishPick').textContent+'를 누르세요.':'이미 골랐어요. 놓을 곳을 누르세요.')
 sought=false
}
$('tiles').onclick=e=>{
 if(action)return
 const button=e.target.closest('button')
 if(!button)return
 const type=button.dataset.variant
 if(type){
  if(draft.buildingType===type)pressAgain()
  else setTool('place',Lots.types[type].code,type)
  return
 }
 if(button.dataset.brush==='site'){draft.site?pressAgain():setTool('place',paving,'site');return}
 const c=button.dataset.code
 if(template(c)){
  try{applyDrawing(Drawing.read(template(c)))}catch(error){tip(error.message)}
 }else if(c)pick===c&&!draft.site&&!ownCard()?pressAgain():window.pickAsset(c)
}
$('tiles').oncontextmenu=e=>{
 const code=e.target.closest('.tile')?.dataset.code
 if(!library.has(code))return
 e.preventDefault()
 forgetLibrary(code)
}
$('tiles').addEventListener('keydown',e=>{
 const code=e.target.closest?.('.tile')?.dataset.code
 if(!library.has(code)||!['Delete','Backspace'].includes(e.key))return
 e.preventDefault();e.stopPropagation()
 forgetLibrary(code)
})
// Pressing 선택 again lets go of the selection, coming back from a look does not.
$('pointer').onclick=()=>tool==='pointer'?setTool('pointer'):setLook('pointer')
$('pan').onclick=()=>setLook('pan')
$('undo').onclick=()=>restore(true);$('redo').onclick=()=>restore(false)
$('increase').onclick=()=>zoom(1.25);$('decrease').onclick=()=>zoom(.8)
$('zoomPct').onclick=()=>zoom(base/scale);$('fit').onclick=()=>{fit();mark()}
function pitchFor(value){
 const pitch=clamp(value,15,80)
 return scene.terrain&&pitch<Bearing.isoPitch?Bearing.isoPitch:pitch
}
// A turning view has to keep up with the hand. Where a detailed frame takes too
// long, the solids are drawn plainly until the view rests, see massing.js.
const masses=window.AtlasMassing.attach(canvas,$('draw'),{variant,model:ownModel,inkOf:p=>Ink.effective(scene,p.code,(p.shape||obj(p.owner))?.ink)})
const frameTime=50
// The extent of a shape of the map. A road is as wide as its walks reach.
function shapeFloor(s){
 if(s.kind!=='road')return s.points
 const r=s.widthMm/2+Math.max(0,...Object.values(s.walks||{}).map(w=>w.walkWidthMm))
 return s.points.flatMap(([x,y])=>[0,1,2,3,4,5,6,7].map(i=>[x+r*Math.cos(i*Math.PI/4),y+r*Math.sin(i*Math.PI/4)]))
}
// What one part has cost lately, in milliseconds, when it is seen from another
// side and when its colours change.
const pace={turn:0,light:0}
let slow=0,refitting=false
const heavy=(kind,least)=>pace[kind]?pace[kind]*parts.length>frameTime:parts.length>least
function timed(kind,work){
 const began=performance.now(),count=Math.max(30,parts.length)
 work()
 // A timer set now runs once the browser has styled and painted this frame.
 setTimeout(()=>{
  const took=performance.now()-began
  if(kind==='turn')slow=took>2*frameTime?2:took>frameTime?slow+1:0
  pace[kind]=pace[kind]?(pace[kind]+took/count)/2:took/count
 })
}
const plainly=()=>masses.fits(scene.terrain,parts)
const floorPoints=()=>[...scene.objects.flatMap(o=>Rules.footprint(o)),...(scene.mapShapes||[]).flatMap(shapeFloor),
 ...[scene.parkPlan?.areas,scene.parkPlan?.paths].flatMap(list=>(list||[]).flatMap(p=>p.points))]
const buildMasses=()=>masses.build({scene,list:parts,light:lighting,drawn,floor:floorPoints()})
function drawTurned(live){
 if(live&&plainly()&&(masses.shown||heavy('turn',150)||slow>1)){
  if(!masses.shown)buildMasses()
  if(refitting){
   currentBox=masses.box(scene.view,Bearing.g,Bearing.h)
   fit(true)
  }
  masses.show(scene.view,Bearing.g,Bearing.h,scale,offset)
  return
 }
 timed('turn',()=>render(refitting,true))
}
// Another light. Moving the sun only moves the shadows. Another hour changes the
// colour of every line, which many objects cannot do in every frame either.
function relight(live){
 // Another hand is turning the view meanwhile. Then all of it is drawn as it is seen now.
 if(masses.shown&&!(drawn.view===scene.view&&drawn.g===Bearing.g&&drawn.h===Bearing.h)){
  render(refitting,true)
  return
 }
 if(!live){
  masses.hide()
  illuminate()
  return
 }
 const next=lightOn(parts),same=['vars','rules','gradients'].every(k=>next?.[k]===lighting?.[k])
 if(masses.shown||!same&&plainly()&&heavy('light',60)){
  patchDraw(parts,next,true)
  if(masses.shown)masses.paint(scene,next)
  else buildMasses()
  masses.show(scene.view,Bearing.g,Bearing.h,scale,offset)
  return
 }
 if(same)illuminate(next)
 else timed('light',()=>illuminate(next))
}
// Turn or tilt the view about a plan point, which keeps its place on the
// screen. Without one the whole drawing is fitted again, or turns about the
// middle of the screen once somebody has zoomed or moved it.
function turnView(angle,pitch,about=null,live=true){
 pitch=pitchFor(pitch)
 if(action||scene.view===angle&&Bearing.pitch===pitch)return
 // Whoever is about to put something down may first look from another side.
 if(aim)aim.entry=aim.preview=null
 const cx=canvas.clientWidth/2,cy=canvas.clientHeight/2,[u,v]=middleOf(currentBox)
 const untouched=View.same({scale,offset},fitted)&&Math.hypot(u-fitted.middle[0],v-fitted.middle[1])*scale<.01
 refitting=!about&&untouched
 const focus=refitting?null:about||unproject(cx,cy),from=focus&&project(focus,scene.view)
 if(pitch===Bearing.isoPitch)delete scene.pitchDeg
 else scene.pitchDeg=pitch
 Bearing.setPitch(pitch)
 if(focus){
  const to=project(focus,angle)
  offset=offset.map((v,i)=>v+(from[i]-to[i])*scale)
 }
 $('ghost').replaceChildren();$('snapGuide').replaceChildren()
 clearObstacle()
 scene.view=angle
 if(!refitting)setTransform()
 drawTurned(live)
 environment.turn()
}
// The plan point under a press. On something tall it lies at the height that
// was pressed, so that a tower turns about itself and not about the street
// behind it. On the bare paper the middle of the drawing is meant.
function pivotAt(e){
 const box=canvas.getBoundingClientRect(),x=e.clientX-box.left,y=e.clientY-box.top
 const node=e.target.closest?.('#draw .unit,#draw .mapUnit'),part=node&&parts.find(p=>p.instanceId===node.atlasPart)
 if(part?.lifted)return unproject(x,y,window.AtlasTerraces.under(G.context(scene.objects).terraces,z=>unproject(x,y,z),()=>0)?.z||0)
 if(part)return unproject(x,y,part.ground<5?0:Math.max(0,(part.y+part.position[2]*Bearing.h-(y-offset[1])/scale)/Bearing.h))
 return middleSeen()
}
// The middle of what the window shows of the drawing, measured on the ground:
// the picture of a tower lies far away from the spot where the tower stands.
// The picture keeps its height in the window as well when the view tilts.
function middleSeen(){
 const W=canvas.clientWidth,H=canvas.clientHeight,[l,t,w,h]=currentBox
 const middle=(from,size,room)=>(clamp(from,0,room)+clamp(from+size,0,room))/2
 const x=middle(offset[0]+l*scale,w*scale,W),y=middle(offset[1]+t*scale,h*scale,H)
 const shown=new Set(parts.filter(({box:[a,b,c,d]})=>View.meets([offset[0]+a*scale,offset[1]+b*scale,c*scale,d*scale],[0,0,W,H])).map(p=>p.owner??p.mapIndex))
 const rings=[...scene.objects.filter(o=>shown.has(o.instanceId)).map(o=>Rules.footprint(o)),...(scene.mapShapes||[]).filter((_,i)=>shown.has(i)).map(s=>s.points)]
 const paper=[[0,0],[W,0],[W,H],[0,H]].map(at=>unproject(...at))
 // Of something that stands below the window and only reaches into it the spot counts.
 const spots=rings.flatMap(ring=>{const seen=View.clip(ring,paper);return seen.length?seen:[View.centre(ring)]})
 if(!spots.length)return unproject(x,y)
 const at=View.centre(spots)
 return [...at,Math.max(0,(project([...at,0],scene.view)[1]*scale+offset[1]-y)/scale/Bearing.h)]
}
P.init(angle=>orbit.go(angle),searchChanged)
let seenFrom=null
const orbit=AtlasOrbit.attach(canvas,{
 get:()=>scene,canStart:()=>!action&&!hand,turn:turnView,pivot:pivotAt,tip,
 begin(){
  if(animationFrame)cancelAnimationFrame(animationFrame)
  animationFrame=0;pendingMove=null
  peek.clear()
  slow=0
  seenFrom=[scene.view,scene.pitchDeg]
 },
 finish(event){
  if(masses.shown)drawTurned(false)
  syncCamera()
  mark()
  if(lastView!==scene.view)palette()
  if(seenFrom[0]!==scene.view||seenFrom[1]!==scene.pitchDeg)saving.changed()
  // The brush shows where it would draw now.
  if(event)hoverPoint=event
  if((pick||aim)&&hoverPoint)canvas.onpointermove(hoverPoint)
 }
})
function setSnap(enabled){
 snap=enabled
 saving.changed()
 $('snap').setAttribute('aria-pressed',snap)
 if(pick===paving)pavingModes()
 setTransform()
 if(pick&&$('autoFace')){
  lastFacing=null
  inspect()
 }
}
$('snap').onclick=()=>{Align.clear();setSnap(!snap);tip(snap?'가까운 격자선이나 물체에 맞춰요.':'스냅을 껐어요. 놓는 자리에 그대로 놓여요.')}
$('snapStep').onchange=()=>{
 // Arrow keys would go on changing the step instead of moving the selection.
 if(pressed.has($('snapStep')))canvas.focus({preventScroll:true})
 setSnap(true);setTransform()
 tip(Words.size(Number($('snapStep').value))+' 간격으로 맞춰요. 가까운 차도와 보도에는 경계를 맞춰요.')
}
$('gridRect').style.display='none'
$('gridBtn').setAttribute('aria-pressed','false')
$('gridBtn').onclick=()=>{
 const r=$('gridRect')
 const visible=r.style.display==='none';r.style.display=visible?'':'none';$('gridBtn').setAttribute('aria-pressed',visible);setTransform();saving.changed()
}
$('paint').onclick=()=>{
 if(paintOpen())$('exitInspect').click()
 else styles()
}
$('blank').onclick=()=>{
 const {drawings,relations,mapSource,openFreeMap,mapShapes,mapBounds,parkPlan,terrain,...settings}=scene
 if(saving.isExample)settings.environment={...Daylight.presets.day}
 // The look goes along, the way it was turned does not.
 delete settings.pitchDeg
 replaceScene({...settings,view:45,sceneId:'SC-LOCAL',objects:[]})
}
$('reset').onclick=()=>replaceScene(example(),saving.example('서울 사거리'))
const mapTools=window.AtlasMapTools.attach({
 current:()=>scene,ready:()=>!action&&!aim,project,flatProject,scale:()=>scale,tip,readout,styles,aimMap,
 spaces:()=>[...Object.values(scene.drawings||{}),...libraryCodes().map(template)].filter(m=>m.kind==='space'),
 designSpace:(apply,about,initial=null)=>Drawing.open({apply(model){
  apply(model)
  if(!initial)keepOnDevice(model)
 },save:download,keep:keepOnDevice,initial,about,button:'이 대지에 깔기',site:true,
  left:leftOver(initial?'고친 바닥은 아직 적용하지 않았어요. ‘바닥 구획 편집’을 누르면 이어서 할 수 있어요.':
   '꾸미던 바닥은 아직 깔지 않았어요. ‘사진으로 대지 꾸미기’를 누르면 이어서 할 수 있어요.')}),
 spaceWaits:Drawing.waits,
 position:(i,grips,open)=>positionTools(parts.find(p=>p.mapIndex===i).box,grips,open),
 place:(p,axis,others)=>placeGrip(p,axis,[],others),
 fill:()=>setTool('place',paving,'site'),
 done:()=>setTool('pointer'),
 focusAsset(id,issue){
  const visible=parts.filter(p=>p.owner===id)
  if(!visible.length)return
  roadView(false)
  selected=id;propertiesHidden=true
  const [x,y,w,h]=bounds(visible),W=canvas.clientWidth,H=canvas.clientHeight
  scale=clamp(Math.min(W*.65/Math.max(w,5000),H*.5/Math.max(h,5000)),base*.3,base*12)
  offset=[W/2-(x+w/2)*scale,H*.49-(y+h/2)*scale]
  setTransform();mark();inspect()
  tip(name(obj().code)+' · '+issue+(/건물/.test(issue)?' · 자리를 옮겨 주세요.':' · 자리나 차도 폭을 바꿔 주세요.'))
 },
 focus(index){
  roadView(false)
  const [x,y,w,h]=parts.find(p=>p.mapIndex===index).box
  const W=canvas.clientWidth,H=canvas.clientHeight
  scale=clamp(Math.min(W*.65/w,H*.52/h),base*.3,base*12)
  offset=[W/2-(x+w/2)*scale,H*.51-(y+h/2)*scale]
  setTransform()
 },
 commit:(shapes,bounds,splits,lost)=>{
  const before=scene.mapShapes
  const fitted=AtlasMapFittings.refit(shapes)
  if(shutsWay(fitted))throw Error(wayHint)
  const next=AtlasMapPresets.identify(AtlasMapSites.follow(before,fitted,scene.mapBounds),scene.objects)
  const closed=Access.openMap(before,scene.objects)
  let bridges
  change(()=>{
   scene.mapShapes=next
   if(bounds)scene.mapBounds=bounds
   if(lost?.size)scene.objects=scene.objects.filter(o=>!lost.has(o.instanceId))
   // Re-evaluate the same host only. Reshaping a nearby street must
   // neither capture another street's objects nor move a surveyed anchor.
   const hosts=new Map(next.map(s=>[s.assetId,s]))
   bridges=Overpass.followMap(scene.objects,next,id=>splits?.get(id)?.map(i=>next[i])||[hosts.get(id)],before)
   scene.objects=bridges.objects
   for(const item of scene.objects)if(bridges.riders.has(item.instanceId))updateHeight(item)
   const movedSpaces=[]
   for(const item of scene.objects){
    const id=item.options.mapRoadId
    if(id&&!item.options.directionLocked&&!Overpass.supports(item)){
     const host=hosts.get(id)
     // A long street clipped to one block can now have several IDs. Keep
     // originally attached objects on their own piece of that same street.
     const pieces=splits?.get(id)
     const face=host&&AtlasMapOrient.orient(item,pieces?pieces.map(i=>next[i]):[host])
     if(face)applyFacing(item,face)
     else delete item.options.mapRoadId
    }
    if(item.options.mount||!G.mounted(item.code))continue
    const [was,now]=(item.code===Mount.siteFence?[before,next]:[closed,Access.openMap(next,scene.objects)]).map(map=>AtlasMapOrient.surface(map,item.position))
    if((was?.z||0)===(now?.z||0)||item.position[2]!==((was?.z||0)+(item.options.liftMm||0)))continue
    updateHeight(item)
    if(item.options.drawingKind==='space')movedSpaces.push(item)
   }
   // Who has the stairs of a bridge above them now stands on these.
   const edited=movedSpaces.concat(bridges.edited)
   if(edited.length)G.settleMany(scene.objects,edited,next)
   else window.AtlasMounts.follow(scene.objects)
  })
  return bridges.note
 }
})
const streetView=AtlasMapImport.street({plane,project,current:()=>scene,scale:()=>scale,tip,begin:()=>{
 if(action||aim)return false
 setTool('pointer')
 return true
}})
const mapImport=window.AtlasMapImport.attach(download,({objects,shapes,bounds,osm,openFreeMap,title,parkPlan,streetFrame})=>{
 if(action)return
 const next=window.AtlasScene.decode({...A.scene,style:scene.style,ink:Ink.current(scene),strokeScale:scene.strokeScale,sceneId:'SC-LOCAL',view:45,
  objects,...(shapes?{mapShapes:shapes,mapBounds:bounds}:{}),...(parkPlan?{parkPlan}:{}),...(osm?{mapSource:'OpenStreetMap'}:{}),
  ...(osm&&openFreeMap===true?{openFreeMap:true}:{})})
 replaceScene(next,saving.project(title),false,streetFrame)
 saving.changed()
 tip(shapes?'지도를 가져왔어요. 길이나 건물을 누르면 크기와 모양을 바꿀 수 있어요.':parkPlan?'지도를 가져왔어요. ‘공원·지형 계획’에서 녹지와 산책로를 바꿀 수 있어요.':'지도를 가져왔어요. 차도나 건물을 누르면 모양을 바꿀 수 있어요.')
},()=>scene)
$('openParks').onclick=$('parkShortcut').onclick=()=>{
 if(action)return
 setTool('pointer')
 AtlasParkPanel.open(scene,download,(plan,terrain,additions)=>{
  if(terrain&&scene.objects.some(Streams.supports))throw Error('하천이 있는 장면에는 지형을 적용할 수 없어요. ‘평지로 복원’을 누르거나 하천을 먼저 지워 주세요.')
  if(scene.objects.length+additions.length>3000||Rules.partCount(scene.objects)+additions.length>10000)
   throw Error('한 장면에는 물체를 3,000개까지 놓을 수 있어요. 추가할 나무 수를 줄여 주세요.')
  for(const item of additions)updateHeight(item)
  change(()=>{
   if(plan)scene.parkPlan=plan
   else delete scene.parkPlan
   if(terrain)scene.terrain=terrain
   else delete scene.terrain
   scene.objects.push(...additions)
  },true)
  tip('공원·지형 계획을 적용했어요.'+(additions.length?' 추가한 물체는 하나씩 선택해 고칠 수 있어요.':''))
 })
}
// Drawings made from a map still open. The ways to make new ones, the buttons and a
// map file under 열기, are closed for now, except with ?map in the address, which the tests use.
const mapsOpen=new URLSearchParams(window.location.search).has('map')
if(mapsOpen){
 $('quickMap').hidden=$('openMap').hidden=false
 $('sceneFile').accept+=',.geojson,.osm,.xml'
}
function openMapFile(read,name){
 if(!mapsOpen)throw Error('지도 파일은 지금 열 수 없어요. 저장해 둔 장면이나 시설물 파일을 골라 주세요.')
 mapImport.open(read(),name)
}
$('quickMap').onclick=$('openMap').onclick=()=>{if(!action)mapImport.open()}
$('analyze').onclick=()=>{
 if(action)return
 const reveal=id=>{
  setTool('pointer')
  selected=id;propertiesHidden=true
  const [x,y,w,h]=bounds(parts.filter(p=>p.owner===id))
  const W=canvas.clientWidth,H=canvas.clientHeight
  scale=clamp(Math.min((W-60)/Math.max(w,7000),Math.max(80,H-170)/Math.max(h,5000)),base*.3,base*12)
  offset=[W/2-(x+w/2)*scale,H/2-(y+h/2)*scale]
  setTransform();inspect();mark();tip(selectionHint(obj()))
 }
 try{window.AtlasNetwork.open(scene,selected,download,reveal)}catch(error){tip(error.message)}
}
$('manage').onclick=()=>window.openManager(mapTools.selected()?mapTools.activeCode():obj()?.code||pick||'')
$('label').onclick=()=>window.openLabels(mapTools.selected()?mapTools.activeCode():obj()?.code||pick||'')
$('help').onclick=()=>$('helpMenu').showModal()
$('load').onclick=()=>$('sceneFile').click()
$('jsonOut').onclick=()=>{
 download(new Blob([JSON.stringify(documentData(),null,2)],{type:'application/json'}),fileName('json'))
 saving.markExampleSaved()
 $('saveMenu').close()
}
for(const type of ['png','svg'])$(type+'Out').onclick=()=>{$('saveMenu').close();saveImage(type==='png')}
$('viewPng').onclick=()=>{$('saveMenu').close();saveImage(true,true)}
document.querySelectorAll('button[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close())
// A button pressed with the mouse keeps the focus, yet the keys that follow are
// meant for the drawing. Only somebody using Tab means the button itself. The
// focus can also stay on an earlier button, as 회전 does not ask for it.
let pressed=new WeakSet()
document.addEventListener('pointerdown',e=>{
 const button=e.target.closest('button,summary,select')
 if(button)pressed.add(button)
},true)
document.addEventListener('keydown',e=>{if(e.key==='Tab')pressed=new WeakSet()},true)
document.addEventListener('keyup',e=>{
 if(e.key!==' '||!hand)return
 e.preventDefault()
 holdHand(false)
})
window.addEventListener('blur',()=>holdHand(false))
document.addEventListener('keydown',e=>{
 if(e.defaultPrevented||e.isComposing||e.target.isContentEditable)return
 if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)&&!e.target.matches('#drawingDialog :is(select,[type=range],[type=checkbox],[type=color],[type=number]:not([data-typed]))'))return
 const modal=document.querySelector('dialog[open]')
 if((e.ctrlKey||e.metaKey)&&!e.altKey){
  if(action&&(e.code==='KeyS'||e.key.toLowerCase()==='s')){
   // The save menu only sees the committed result, never a drag preview.
   action.saveOnRelease=true
   tip('도면에 놓으면 저장 메뉴가 열려요. Esc로 취소할 수 있어요.')
   e.preventDefault()
   return
  }
  // Prefer the typed shortcut, with physical-key fallback for Korean input.
  const typed=e.key.toLowerCase()
  const key=typed==='z'||typed==='y'?typed:e.code==='KeyZ'?'z':e.code==='KeyY'?'y':''
  if(key==='z'||key==='y'&&!e.shiftKey){
   if(modal&&modal.id!=='drawingDialog')return
   e.preventDefault()
   const redo=key==='y'||e.shiftKey
   if(modal){
    if(modal.classList.contains('editing'))$(redo?'drawingRedo':'drawingUndo').click()
   }else if(!redo&&(action||aim))cancelPending()
   else $(redo?'redo':'undo').click()
   return
  }
 }
 if(modal)return
 if(e.key==='Escape'){
  palettePress=null
  // One press puts away what was opened last, like the × or 취소 of that thing.
  if(aim)stopAim()
  else if(action)cancelPending()
  else if(filling)$('leaveGap').click()
  else if(paintOpen())$('exitInspect').click()
  else if(section)$('sectionCancel').click()
  else if(detailShelf&&!pick)$('endDetails').click()
  else if(piece){piece=null;inspect();mark();tip(selectionHint(obj()))}
  else if(pick)finishPick()
  else if(tool!=='pointer')setLook('pointer')
  else setTool('pointer')
  return
 }
 // Keyboard camera and selection controls apply when the drawing itself
 // has focus, never while a toolbar or palette button was reached with Tab.
 const onCanvas=e.target===canvas||e.target===document.body||pressed.has(e.target)
 if(e.key===' '&&onCanvas&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
  e.preventDefault()
  if(!action)holdHand(true)
  return
 }
 if(action||aim)return
 if(e.key==='Enter'&&filling&&onCanvas){e.preventDefault();applyFill();return}
 const arrow={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
 if(arrow&&onCanvas&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
  e.preventDefault()
  if(tool!=='pointer'||!nudge(arrow,e.shiftKey)){
   const step=e.shiftKey?240:60
   slide(-arrow[0]*step,-arrow[1]*step)
   if(hoverPoint)canvas.onpointermove(hoverPoint)
  }
  return
 }
 if(onCanvas&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
  if(e.key==='+'||e.key==='='){e.preventDefault();zoom(1.25);return}
  if(e.key==='-'||e.key==='_'){e.preventDefault();zoom(.8);return}
  if(e.key==='0'){e.preventDefault();fit();mark();return}
 }
 if((e.ctrlKey||e.metaKey)&&!e.altKey&&!e.shiftKey&&(e.code==='KeyD'||e.key.toLowerCase()==='d')){
  if(!obj()||piece)return
  e.preventDefault()
  if($('copy'))$('copy').click()
  else tip('이 물체는 복제할 수 없어요.')
  return
 }
 if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key.toLowerCase()==='r'&&!e.repeat){e.preventDefault();rotateOnce()}
 if(['Backspace','Delete'].includes(e.key)&&mapTools.selected()){e.preventDefault();mapTools.edit({type:'delete'})}
 if(['Backspace','Delete'].includes(e.key)&&selected){e.preventDefault();piece?removePart():remove(selected)}
})
const environment=window.AtlasLightPanel.attach({
 current:()=>scene,ready:()=>!action&&!aim,snapshot,preview:()=>relight(true),
 finish(before,cancelled){
  relight(false)
  if(cancelled)return
  remember(before)
  syncHistoryButtons()
 }
})
const saving=window.AtlasSaving.attach({
 exampleContent:()=>JSON.stringify([scene.objects,scene.drawings,scene.mapShapes]),
 capture:documentData,
 aside:()=>({light:environment.rested}),
 ready:()=>!action,
 open(data,work,startup){
  replaceScene(data,work,startup)
  tip('이 브라우저에 저장한 작업을 열었어요. 폴더에 저장하려면 저장 위치를 지정하세요.')
 }
})
window.AtlasDiagnostics?.connect(()=>({
 tool,pick,site:draft.site,selectedCode:obj()?.code,selection:selected,part:piece?.kind,
 turn,view:scene.view,zoom:Math.round(scale/base*100),objects:scene.objects.length,units:expectedUnits,
 offset:offset.map(Math.round),mode:action?.mode,aim:!!aim
}))
// The work of the last time takes a moment to read. Until then the page stays
// empty: the example would look as if that work had been replaced.
const opening=document.documentElement.classList
if(saving.returning)opening.add('opening')
render(true);setTool('pointer')
Promise.race([saving.init(),new Promise(done=>setTimeout(done,4000))]).finally(()=>opening.remove('opening'))
loadLibrary()
if(mapsOpen&&window.location.hash==='#map'&&!saving.returning)mapImport.open()
const chrome=new ResizeObserver(()=>{
 const before=exclusions.join()
 placeChrome()
 measureTools()
 // The grips and the bar of the selection keep clear of what has just opened.
 if(exclusions.join()!==before&&!action)mark()
})
for(const n of [...fixedTools,$('inspector'),$('gridLegend')])chrome.observe(n)
let canvasSize=null
new ResizeObserver(()=>{
 const size=[canvas.clientWidth,canvas.clientHeight]
 if(!size[0]||!size[1])return
 placeChrome()
 measureTools()
 // Fold the side panels only when the canvas first becomes narrow. Opening
 // them again on a narrow screen must survive later resizes.
 if(size[0]<840&&!(canvasSize&&canvasSize[0]<840)){
  propertiesHidden=true;pickHidden=true
  if(pick||selected)inspect()
 }
 if(!canvasSize||View.same({scale,offset},fitted))fit()
 else{offset=View.resize(offset,canvasSize,size);setTransform()}
 canvasSize=size
 mark()
}).observe(canvas)
})()
