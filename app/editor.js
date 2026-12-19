(() => {
'use strict'
const $=id=>document.getElementById(id), A=window.ATLAS, R=window.Recipes, Ink=window.AtlasInks
const {icon}=window.AtlasInterface,Bearing=window.AtlasBearing
const groups={road:'도로',sidewalk:'보도',curb:'연석',crossing:'횡단보도',drainage:'배수',traffic_control:'교통 제어',street_furniture:'가로시설',transit:'대중교통',utility:'설비',landscape:'조경',building:'건물',vehicle:'차량',people:'인물',signage:'간판과 안내',micro_detail:'표면 세부'}
const group=code=>window.AtlasKits.items[code]?.category||code.split('.')[0],clone=o=>JSON.parse(JSON.stringify(o)),canvas=$('canvas')
const esc=x=>String(x).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]))
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n))
const Modules=window.AtlasModules,Rows=window.AtlasModuleRow,Paths=window.AtlasModulePath
const G=window.AtlasGround,Snap=window.AtlasSnap,P=window.AtlasPalette
const Lots=window.AtlasLots,Rules=window.AtlasConstraints,Access=window.AtlasAccess
const Drawing=window.AtlasDrawing,Avenue=window.AtlasAvenue
const Mount=window.AtlasMounts
const Align=window.AtlasAlignment,Front=window.AtlasFrontage,Curb=window.AtlasCurbBrush
let preferredRise=G.defaults.walkHeightMm,groundHeight=preferredRise,lastFacing=null
groups.drawing='내 도면'
// Only the reviewed snapshot ships with the editor. Public tiles are templates,
// never live scene objects. Using one copies its geometry into the current file.
const approved=new Map(Object.values(window.AtlasApproved).map((model,i)=>['community.'+i,Drawing.read(model)]))
if(approved.size)groups.community='공용 시설물'
// Personal facilities saved on this device, listed under 내 도면 in every
// scene. Like public ones, they are templates copied into the scene on use.
const Library=window.AtlasLibrary
let library=new Map()
groups.library='내 도면'
const peek=window.AtlasPeek.attach(canvas,$('peekBtn'),$('draw'))
const symbols=Ink.library($('libraryArt'))
function example(){
 const demo={...clone(A.scene),...Ink.preset('diagram')}
 const block=demo.objects[0]
 // Keep the example vehicle entirely behind the relocated stop line.
 const truck=A.items['vehicle.truck']
 Object.assign(demo.objects.find(o=>o.instanceId==='i-6'),{code:'vehicle.truck',version:truck.version,sha256:truck.sha256})
 Object.assign(block.options,G.defaults,{crossingMode:'scramble'})
 for(const o of demo.objects){
  const type=Lots.choice(o.code)
  if(type)o.options=Lots.preset(type)
 }
 const positions={
  'i-4':[-14800,5400],'i-5':[-12200,4970],'i-6':[-16300,1660],'i-7':[15200,1650],'i-8':[-1600,15200],'i-9':[-1600,-15700],
  'i-11':[3900,680],'i-12':[-15300,-3170],'i-26':[4590,-14300],
  'i-27':[13200,4290],'i-28':[14300,4290],'i-29':[15400,4290],'i-30':[16500,4290],
  'i-31':[-12600,6630],'i-33':[-10800,-7900],'i-34':[13300,-5600],'i-35':[10000,8150],'i-36':[-6700,11000]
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
function tip(message){$('hint').textContent=message}
function drawing(code){return scene.drawings?.[code]}
function name(code){return (drawing(code)||approved.get(code)||library.get(code)||A.items[code]).nameKo}
const template=code=>approved.get(code)||library.get(code)
function obj(id=selected){return scene.objects.find(x=>x.instanceId===id)}
function flatProject(xyz,view){
 const [a,b,z]=Bearing.rot(xyz,view-45)
 return [(a-b)*.8660254,(a+b)/2*Bearing.g-z*Bearing.h]
}
function project(xyz,view){
 return scene.terrain?AtlasTerrain.project(scene.terrain,xyz,view):flatProject(xyz,view)
}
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
const floors={'road.straight':0,'sidewalk.paving':1,'road.lane.bus':1,'road.lane.bike':1.5,'micro_detail.fastener':6,
 'traffic_control.marking.stop_line':2,'crossing.zebra':2,'crossing.raised_deck':2,
 'curb.ramp':3,'sidewalk.tactile.line':4,'sidewalk.tactile.dot':4}
const geometryCache=new Map()
function groundDrawing(root,angle){
 const ink=Ink.effective(scene,root.code,root.ink)
 const key=JSON.stringify([root.code,angle,Bearing.pitch,root.options,root.contacts,root.landings,root.approaches,root.ramp,root.through,root.gaps,root.joins,root.curves,root.mask,ink])
 let result=geometryCache.get(key)
 if(!result){
  result=(root.through?window.AtlasDriveway:window.AtlasJunction).draw(root,angle,scene.style,ink)
  if(geometryCache.size>=48)geometryCache.delete(geometryCache.keys().next().value)
  geometryCache.set(key,result)
 }
 return result
}
function location(p,view,root,preview){
 const project=flatProject
 const m=A.items[p.code],angle=Bearing.normal(view+Bearing.angle(p))
 const [x,y]=project(p.position,view)
 if(p.code==='road.island'&&p.code===root.code)
  return window.AtlasIslands.capsule(p,project,view,scene.style,Ink.effective(scene,p.code,root.ink))
 if(p.code===Mount.wire&&p.options.mount){
   const {id,end}=p.options.mount
   const ink=Ink.effective(scene,p.code,root.ink)
   return {...p,x,y,angle,ground:5,depth:y+p.position[2]*Bearing.h,trans:'translate(0 0)',
     ...Mount.wireShape(obj(id),obj(end),project,view,ink.outerStroke)}
 }
 const model=drawing(p.code)
 if(model){
   const ink=Ink.effective(scene,p.code,root.ink)
   const options={...Drawing.visible(model),...p.options}
   const key=JSON.stringify([angle,Bearing.pitch,options,ink])
   let shape=geometryCache.get(key)
   if(!shape){
    shape=window.AtlasExtrude.draw(options,angle,ink)
    if(geometryCache.size>=48)geometryCache.delete(geometryCache.keys().next().value)
    geometryCache.set(key,shape)
   }
   const [a,b,w,h]=shape.box
   return {...p,x,y,angle,ground:5,depth:y+p.position[2]*Bearing.h,html:shape.html,trans:'translate('+x+' '+y+')',box:[x+a,y+b,w,h]}
 }
 if(p.options.buildingType){
   const {key,children,sitePlan,box:[a,b,w,h]}=symbols.building(scene,p,angle,preview)
   return {...p,x,y,angle,ground:5,depth:y+p.position[2]*Bearing.h,key,children,sitePlan,trans:'translate('+x+' '+y+')',box:[x+a,y+b,w,h]}
 }
 if(p.mesh||p.code===Rows.bike||p.code==='road.lane.bus'&&(preview||p.options.mount)){
   const mesh=p.code===root.code?root:p
   const shape=groundDrawing(mesh,angle)
   const [a,b,w,h]=shape.box
   const ground=mesh.options.site&&scene.mapShapes?.length?-1:mesh.code===R.crossing||mesh.code==='crossing.zebra'||mesh.code.startsWith('curb.')?2:floors[mesh.code]??0
   return {...p,x,y,angle,ground,depth:y+p.position[2]*Bearing.h,html:shape.html,trans:'translate('+x+' '+y+')',box:[x+a,y+b,w,h]}
 }
 const sx=p.options.widthMm?p.options.widthMm/m.design.dimensions[0]:1
 const k=m.views[angle]&&!Bearing.tilted?(sx-1)/2:0,slope=angle%180===45?.57735027:-.57735027
 const vi=variant(p)
 const size=Avenue.isTree(p.code)?Avenue.height(p,vi)/Avenue.base(p.code):p.options.size||1
 const useSceneInk=!preview&&(Ink.current(scene).mode!=='original'||root.ink||scene.ink?.fill)
 const stretch=k&&useSceneInk?{shift:k*m.design.dimensions[0]*.8660254,slope}:null
 const trans='translate('+x+' '+y+') scale('+size+')'+(k&&!stretch?' matrix('+(1+k)+' '+k*slope+' '+k/slope+' '+(1+k)+' 0 0)':'')
 const ground=floors[p.code]??(group(p.code)==='road'?(p.code==='road.island'?1:0):
  p.code.startsWith('traffic_control.marking.')||group(p.code)==='micro_detail'?2:
  ['curb','drainage','sidewalk'].includes(group(p.code))||p.code==='transit.bus_stop.platform'||p.code==='landscape.tree_grate'?3:5)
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
function arrange(objects,view,preview=false,others=scene.objects){
 const previewing=objects!==scene.objects
 const neighbors=previewing&&!preview&&G.base.includes(objects[0]?.code)?others.concat(objects):objects
 const layout=preview?null:G.context(neighbors)
 const walkContacts=!previewing&&scene.mapShapes?.some(s=>s.walks)?
  AtlasMapWalkJoins.plan(scene.mapShapes,objects,layout):undefined
 const islands=layout?window.AtlasIslands.plan(neighbors,layout):[]
 const bikeMarks=objects.some(o=>o.code===Rows.bike)&&Rows.bikeMarks(previewing&&!preview?
   others.filter(o=>o.code===Rows.bike&&!objects.some(next=>next.instanceId===o.instanceId)).concat(objects):objects)
 const list=objects.flatMap(item=>{
  const base=item.code===Rows.bike?{...item,options:{...item.options,bikeMark:bikeMarks.has(item.instanceId)}}:G.attach(item,layout)
  const seams=walkContacts?.tiles.get(item.instanceId)
  if(seams)base.mask={...base.mask,shared:[...base.mask?.shared||[],...seams]}
  const root=islands.length?window.AtlasIslands.attach(base,islands):base
  return (preview===true&&!A.items[root.code]?.layout?R:G).expand(root).parts.map(o=>{
   const unit=location(o,view,root,preview)
   return !preview&&scene.terrain?AtlasTerrain.place(scene.terrain,unit,view,root,obj):unit
  })
 })
 if(!previewing&&scene.terrain)list.push(AtlasTerrain.part(scene.terrain,view))
 if(!previewing&&scene.parkPlan){
  const park=AtlasParks.part(scene.parkPlan,view,scene.terrain,Ink.current(scene))
  if(park)list.push(park)
 }
 if(!previewing&&scene.mapShapes?.length)
  list.push(...window.AtlasMapArt.parts(scene.mapShapes,view,scene.style,Ink.current(scene),
   (part,angle,root)=>symbols.symbol(scene,part,angle,0,root,false),walkContacts,scene.terrain))
 for(const island of islands){
  const host=objects.find(o=>o.instanceId===island.owner)
  if(host)list.push({...window.AtlasIslands.draw(island,project,view,scene.style,Ink.effective(scene,'road.island',host.ink)),islandRoads:island.ids})
 }
 if(layout)for(const entry of window.AtlasScramble.plan(neighbors,layout)){
  const host=objects.find(o=>o.instanceId===entry.owner)
  if(host)list.push(window.AtlasScramble.draw(entry,project,view,scene.style,Ink.effective(scene,zebra,host.ink)))
 }
 return list.sort((a,b)=>a.ground-b.ground||a.depth-b.depth)
}
function bounds(list){
 if(!list.length)return [-15000,-12000,30000,24000]
 let left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
 for(const p of list){const [x,y,w,h]=p.box;left=Math.min(left,x);top=Math.min(top,y);right=Math.max(right,x+w);bottom=Math.max(bottom,y+h)}
 return [left,top,right-left,bottom-top]
}
// Retain unchanged SVG nodes between frames. Changing a transform does not
// rebuild the detailed street below a dragged figure.
const liveNodes=new Map(),Daylight=window.AtlasDaylight
let lighting=null
let expectedUnits=0
function patchDraw(list){
 const ns='http://www.w3.org/2000/svg',parent=$('draw'),keep=new Set()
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
  if(node._markup!==content){node.innerHTML=content;node._markup=content}
  if(transform&&node._position!==transform){node.setAttribute('transform',transform);node._position=transform}
  if(node===next)next=next.nextElementSibling
  else parent.insertBefore(node,next)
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
  n.atlasPart=p.instanceId
  n.canPeek=p.ground>=5&&!p.code.startsWith('people.')&&(p.options.heightMm||A.items[p.code]?.design?.dimensions?.[2]||0)>1750
 }
 for(const p of list)if(p.ground<5)drawPart(p)
 let courts=0
 for(const p of list)if(p.sitePlan){
  drawPart({...p,key:p.key+'-ground',instanceId:p.instanceId+'/ground',ground:4})
  courts++
 }
 lighting=Daylight.lighting(scene,list,flatProject,variant)
 Daylight.apply(lighting,canvas,parent,$('lightDefs'))
 if(lighting)keepNode('/sunlight',lighting.floor)
 else if(Ink.current(scene).mode==='original')keepNode('/shadows',shadowLayer(list))
 // A passenger under a shelter splits one authored part into two SVG layers.
 const ordered=window.AtlasShelter.order(list)
 expectedUnits=ordered.length+courts
 for(const p of ordered)if(p.ground>=5){
  drawPart(p.sitePlan?{...p,key:p.key+'-solids'}:p)
  const glow=lighting?.halos.get(p.instanceId)
  if(glow)keepNode('/lamp/'+p.instanceId,glow)
 }
 for(const [key,n] of liveNodes)if(!keep.has(key)){n.remove();liveNodes.delete(key)}
}
function shadowLayer(list){
 const ellipses=[]
 for(const p of list)if(p.mapIndex==null&&p.ground>=5&&p.code!=='traffic_control.signal.head'&&!p.options.mount){
  const [w,d]=drawing(p.code)?[p.options.widthMm,p.options.depthMm]:A.items[p.code].design.dimensions
  const size=Avenue.isTree(p.code)?Avenue.height(p,variant(p))/Avenue.base(p.code):1
  const rx=Math.max(100,(w+d)*.29*size)
  ellipses.push('<ellipse cx="'+(p.x+rx*.11)+'" cy="'+(p.y+30)+'" rx="'+rx+'" ry="'+rx*.38*Bearing.g+'"/>')
 }
 return '<g fill="'+scene.style.shadowFill+'" opacity=".14">'+ellipses.join('')+'</g>'
}
function compose(list){
 return window.AtlasShelter.order(list).map(p=>'<g class="unit" data-id="'+esc(p.owner)+'" transform="'+p.trans+'">'+(p.html||'<use href="#'+p.key+'"/>')+'</g>').join('')
}
window.recipePreview=(code,view=45)=>Bearing.isometric(()=>{
 const placed=arrange([R.create('preview',code,0,0)],Number(view),true)
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+bounds(placed).join(' ')+'" aria-hidden="true">'+compose(placed)+'</svg>'
})
function prospectiveId(){
 let i=counter+1
 while(obj('i-'+i))i++
 return 'i-'+i
}
window.scenePreview=(code,view=45,rotation=0,options={})=>Bearing.isometric(()=>{
 const type=Lots.choice(code)
 if(type&&!options.buildingType)options=Lots.preset(type)
 const placed=arrange([R.create(prospectiveId(),code,0,0,rotation,0,options)],Number(view),'tile')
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
 const next=conflicts.length>1?' · 경고를 다시 누르면 다음 위치로 이동합니다.':''
 tip(name(blocker.code)+' 겹침 · 이동으로 위치를 바꾸세요.'+next)
}
function setTransform(){
 peek.clear()
 $('world').setAttribute('transform','translate('+offset.join(' ')+') scale('+scale+')')
 $('zoomPct').textContent=Math.round(scale/base*100)+'%'
 const step=Number($('snapStep').value)
 const interval=step*Math.max(1,Math.ceil(28/(step*scale)))
 const s=interval*scale
 $('gridLegend').hidden=$('gridRect').style.display==='none'
 $('gridLegend').textContent='격자 한 칸 '+interval/10+' cm'+(snap&&interval!==step?' · 스냅 '+step/10+' cm':'')
 // Turn the square grid in plan space before applying the isometric slope.
 $('grid').setAttribute('patternTransform','translate('+offset.join(' ')+') scale('+s*1.7320508+' '+s*Bearing.g+') rotate('+
  (scene.view%90-45)+') scale('+(1/56)+' '+(1/32)+') translate(0 -16)')
 $('grid').firstElementChild.setAttribute('stroke-width',String(22/s))
}
// The last automatic fit. A resize may fit again only while the camera has
// not been zoomed or panned since, so the user's view is never discarded.
let fitted=null
function fit(){
 // Reserve space for the side controls where the street reaches the edge.
 const gutter=parts.length?2*(orbitLeft.offsetLeft+orbitLeft.offsetWidth+6):55
 const next=View.fit(currentBox,canvas.clientWidth,canvas.clientHeight,gutter)
 base=scale=next.scale;offset=next.offset
 fitted={scale,offset:[...offset]}
 setTransform()
}
function zoom(factor,x=canvas.clientWidth/2,y=canvas.clientHeight/2){
 const next=View.zoom({scale,offset},factor,[x,y],[base*.3,base*12])
 scale=next.scale;offset=next.offset
 setTransform();mark()
}
const Pieces=window.AtlasParts,Paver=window.AtlasPaving
let paveArea=true
function pavingTip(){
 return paveArea?'맞은편 모서리까지 끌어 보도를 채우세요. 한 번에 그린 보도는 함께 움직여요.':'지나는 칸을 따라 보도를 이어요. 모퉁이에서 방향을 바꿀 수 있어요.'
}
for(const id of ['paveArea','paveLine'])$(id).onclick=()=>{
 if(action)return
 paveArea=id==='paveArea'
 $('paveArea').setAttribute('aria-pressed',String(paveArea))
 $('paveLine').setAttribute('aria-pressed',String(!paveArea))
 tip(pavingTip())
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
const orbitLeft=workspace.querySelector('.orbitLeft')
const fixedTools=[...workspace.querySelectorAll('.tools,.view,.zoom,.footTools,.orbit')]
let exclusions=[]
function measureTools(){
 exclusions=fixedTools.map(n=>[n.offsetLeft-16,n.offsetTop-16,n.offsetLeft+n.offsetWidth+16,n.offsetTop+n.offsetHeight+16])
}
function placeGrip([x,y],axis,taps){
 const u=x*scale+offset[0]
 let v=y*scale+offset[1]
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
 for(const [left,top,right,bottom] of exclusions){
  if(u>left&&u<right&&v>=Math.max(0,top)&&v<bottom)v=top<125?bottom:top
 }
 return [x,(v-offset[1])/scale]
}
function readout(e,text,blocked=false){
 const node=$('readout'),b=canvas.getBoundingClientRect()
 node.hidden=false
 if(node.textContent!==text)node.textContent=text
 node.classList.toggle('blocked',blocked)
 node.style.left=clamp(e.clientX-b.left+16,6,b.width-node.offsetWidth-6)+'px'
 node.style.top=clamp(e.clientY-b.top-44,5,b.height-42)+'px'
}
function spans(item){
 const face=Paver.oriented(item,scene.objects)
 const axes=H.spans(face,drawing(item.code),variant(item))
 if(face!==item)for(const info of axes)if(info.axis!==2)info.orientation=face.rotation
 return axes
}
function compactTools(){return canvas.clientWidth<=720||matchMedia('(pointer: coarse)').matches}
function selectionHint(item){
 if(item.options.buildingType==='complex')return '아파트 단지 · 더블클릭해 동과 정문, 나무, 시설을 따로 편집하세요.'
 if(item.options.site)return item.options.pavingGroup?'대지 바닥 · 끌어서 함께 이동 · 묶음 풀기로 줄별 편집':'대지 바닥 · 끌어서 이동 · 초록 길이 · 주황 높이'
 if(snap&&item.code===paving&&Paver.roadEdge(item,scene.objects))
  return '차도와 직각으로 끌어 한쪽 폭 조절 · Alt 양쪽 대칭 · 스냅을 끄면 보도만 이동'
 if(item.options.pavingGroup)return '보도 묶음 · 끌어서 함께 이동 · 손잡이로 크기 조절 · 묶음 풀기로 개별 편집'
 const traffic=Rules.trafficOn(scene.objects,item)
 if(traffic.length&&!junctionRef?.ids){
  const lost=Rules.lostTraffic(scene.objects,item,traffic).length
  return '차량·자전거 통행로 '+traffic.length+'개 함께 이동 · '+(lost?'차도를 지우면 '+lost+'개 함께 삭제 · ':'')+'각각 선택해 옮길 수 있어요.'
 }
 if(item.code===R.junction)return '가운데에서 횡단 방식과 전체 턱낮춤을 고르세요. 모서리를 누르면 한 곳만 바꿀 수 있어요.'
 if(item.options.mount)return name(item.code)+' · '+Mount.label(item.code)+'에 연결됨 · 끌어서 옮기기'
 if(junctionRef?.target===item.instanceId&&junctionRef.corner!=null)return '이 코너만 낮추거나 교차로의 모든 코너를 함께 바꿀 수 있어요.'
 if(item.code==='road.straight'){
  const info=roadInfo(item.instanceId)
  if(info)return info+' · 파란 손잡이로 차도 폭 조절'
 }
 if(item.code===ramp)return '턱낮춤 · 끌어서 이동 · 양 끝으로 폭 조절'
 if(Daylight.hasVehicleLights(item.code)){
  const settings=compactTools()?'속성':'우클릭'
  return name(item.code)+' '+Bearing.angle(item)+'° · '+settings+'으로 '+(item.code==='vehicle.bicycle'?'탑승과 ':'')+'야간 조명 설정'
 }
 const grips=spans(item)
 const guide=grips.map(g=>['초록','파랑','주황'][g.axis]+' '+g.label)
 if(P.components(item.code))return name(item.code)+' · 조합을 분리하면 하나씩 옮길 수 있어요.'
 return [name(item.code)+' '+Bearing.angle(item)+'°',...(guide.length?guide:['끌어서 이동']),...(compactTools()?[]:['R 회전'])].join(' · ')
}
function mark(){
 if(section){drawSection();return}
 const bar=$('objectTools'),target=obj()
 if(!action)showNext(piece?null:target||placed||prerequisite)
 const group=Assembly.pavingGroup(scene.objects,target)
 const ids=group.length>1?new Set(group.map(o=>o.instanceId)):null
 const sub=selected?parts.filter(p=>ids?ids.has(p.owner):p.owner===selected):[]
 if(detailShelf&&!pick&&detailShelf.id!==selected)closeDetails()
 bar.hidden=!sub.length
 if(!sub.length){
  if(mapTools.mark())return
  if(pick===ramp)showCurbs()
  else $('highlight').replaceChildren()
  return
 }
 const junction=junctionSelection(target)
 const local=piece?Pieces.geometry(target,piece):null
 const points3=local?.points.map(q=>project(q,scene.view))
 const [x,y,w,h]=points3?bounds(points3.map(q=>({box:[...q,0,0]}))):bounds(sub),pad=5/scale
 const axes=local?.axes||spans(target),grips=[]
 const shape=ids&&Paver.grid(group)
 const handleTarget=shape?{...target,position:shape.position,options:{...target.options,repeat:shape.cols}}:local?.target||target
 if(shape)for(const info of axes){
  if(info.key==='repeat')info.length=shape.cols*3000
  if(info.key==='walkWidthMm')info.length=shape.depth
  if(info.axis!==2)info.orientation=shape.rotation
 }
 const border=ids?pavingOverlay(group,'group'):local?'<polygon points="'+points3.map(p=>p.join(',')).join(' ')+'" stroke="#147668" fill="#148e76" fill-opacity=".13" stroke-width="'+2/scale+'" stroke-dasharray="'+6/scale+' '+3/scale+'"/>':
  '<rect x="'+(x-pad)+'" y="'+(y-pad)+'" width="'+(w+2*pad)+'" height="'+(h+2*pad)+'" rx="'+pad+'" fill="none" stroke="#147668" stroke-width="'+1.6/scale+'" stroke-dasharray="'+7/scale+' '+4/scale+'"/>'+
  (target.options.buildingType||drawing(target.code)?footprint(target):'')
 const focus=focusConflict?.owner===selected&&parts.includes(focusConflict)?focusConflict:null
 const ring=focus?'<circle data-conflict cx="'+focus.x+'" cy="'+focus.y+'" r="'+20/scale+'" stroke="#ca4b19" stroke-width="'+2/scale+'" fill="none"/>':''
 const taps=CurbPanel.targets(target,junction).map(p=>project(p,scene.view)).sort((a,b)=>b[1]-a[1])
 function place(p,axis){
  const at=placeGrip(p,axis,taps)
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
 $('highlight').innerHTML=border+ring+CurbPanel.trace(junction,q=>project(q,scene.view),scale)+axes.map(info=>H.draw(handleTarget,info,scene.view,scale,project,grips,place)).join('')
 if(workspace.classList.contains('manipulating'))return
 bar.classList.toggle('partial',!!piece)
 const add=$('addDetail')
 add.hidden=!!piece||!Shelves.additions(sub.find(p=>p.instanceId===selected)||target).length
 add.setAttribute('aria-expanded',String(!!detailShelf))
 CurbPanel.show($('junctionTools'),junction)
 $('partTools').hidden=!piece
 if(piece)$('partTools').innerHTML=local.controls
 $('turnObject').hidden=!!target.options.mount||target.code===ramp||target.code===R.crossing&&Snap.hasRoad(scene.objects)
 const mode=$('groundMode'),o=target.options
 const link=target.code===R.crossing?G.attach(target,G.context(scene.objects)):null
 const split=ids?'묶음 풀기':P.components(target.code)?'조합 분리':(target.code===paving||Modules.supports(target.code))&&o.repeat>1?'칸 분리':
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
 const status=width?'폭 '+width/1000+' m':Lots.choice(target.code)&&!o.buildingType?'크기 편집':driveway?(o.passage==='cut'?'보도 복원':'진입로 내기'):
   target.code===R.crossing?(o.lowering==='off'?'턱 유지':'자동 낮춤'):''
 mode.hidden=!status
 mode.textContent=shape&&shape.rows.length>1?'줄 '+status:status
 mode.title=width?'폭 조절 · 파란 손잡이를 끌어도 됩니다':status==='크기 편집'?'손잡이로 조절할 수 있는 건물로 전환':'클릭해 '+(Lots.vehicle(o)?'차량 진입 방식':target.code===R.crossing?'턱낮춤 방식':'횡단 방식')+' 바꾸기'
 $('toggleProperties').setAttribute('aria-pressed',String(!propertiesHidden))
 positionTools([x,y,w,h],grips.concat(taps),!propertiesHidden&&!piece)
}
function positionTools([x,y,w,h],handles,open){
 const bar=$('objectTools')
 const cx=offset[0]+(x+w/2)*scale,cy=offset[1]+(y+h/2)*scale
 const W=canvas.clientWidth,V=canvas.clientHeight,bw=bar.offsetWidth,bh=bar.offsetHeight
 const top=offset[1]+y*scale,bottom=top+h*scale
 const points=handles.map(([x,y])=>[offset[0]+x*scale,offset[1]+y*scale])
 const panel=$('inspector')
 let leftPanel=cx>W*(W<=670 ? .5 : .6)
 let reserve=!open||W<600?0:265
 // The centre of the parent road can be far from the selected pavement.
 // Leave the actual grips reachable after every drag, even on a phone
 // where the inspector can cover them from either side.
 if(open&&$('mapWalkWidth')&&points.length){
  panel.classList.remove('avoidWalk')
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
 panel.classList.toggle('onLeft',leftPanel)
 const minX=8+(leftPanel?reserve:0),maxX=W-8-bw-(leftPanel?0:reserve)
 // Prefer the nearest free space above or below the selection. At high
 // zoom and on phones, also try the corners, clear of the actual grips.
 // On short phone canvases the band immediately below the toolbar can
 // be the only space left above the highest grip of a large building.
 const minY=W<560?56:76,maxY=Math.max(minY,V-(W<560?56:66)-bh)
 const candidates=[[cx-bw/2,top-bh-23],[cx-bw/2,bottom+23],
  [cx-bw-w*scale/2-16,cy-bh/2],[cx+w*scale/2+16,cy-bh/2],
  [minX,minY],[maxX,minY],[minX,maxY],[maxX,maxY]]
 for(const [a,b] of points)candidates.push([cx-bw/2,b+18],[cx-bw/2,b-bh-18],[a+18,cy-bh/2],[a-bw-18,cy-bh/2])
 let best,penalty=Infinity
 for(const [u,v] of candidates){
  const l=clamp(u,minX,Math.max(minX,maxX)),t=clamp(v,minY,maxY)
  const covers=points.filter(([a,b])=>a>=l-16&&a<=l+bw+16&&b>=t-16&&b<=t+bh+16).length
  const overlaps=exclusions.some(([x1,y1,x2,y2])=>l+bw>x1+10&&l<x2-10&&t+bh>y1+10&&t<y2-10)
  const cost=covers*1e6+Number(overlaps)*1e5+Math.abs(v-t)+Math.abs(u-l)
  if(cost<penalty){best=[l,t];penalty=cost}
  if(!penalty)break
 }
 bar.style.left=best[0]+'px'
 bar.style.top=best[1]+'px'
}
function linked(item,objects){
 const ids=Assembly.members(objects,item)
 for(const o of objects)if(o.options.mount&&ids.has(Mount.rootId(o.options.mount.id)))ids.add(o.instanceId)
 return {origin:clone(item),ids,targets:objects.filter(o=>!ids.has(o.instanceId))}
}
function applyPlan(plan){
 const updates=new Map(plan.changes.map(o=>[o.instanceId,o])),edited=[]
 scene.objects=scene.objects.map(prev=>{
  const next=updates.get(prev.instanceId)
  if(!next)return prev
  edited.push(prev,next)
  return next
 })
 G.settleMany(scene.objects,edited)
}
function planEdit(objects,before,after,ids,widthSide){
 if(after.options.compound){
  const message=Lots.planIssue(window.AtlasBuildings.courtyard(after.options).plan)
  if(message)return {message}
 }
 // Legacy projects may contain a free-standing crossing. Allow changes
 // in place, but any new location must use a real road.
 if(after.code===R.crossing||after.code===zebra){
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
  return {message:'이 나무에는 이미 같은 부품이 있습니다.',blockerId:accessory.tree.instanceId}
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
  return Mount.surfaceIssue(objects,changes)||{changes}
 }
 const plan=walkChange?Paver.planWidth(objects,before,after,widthSide):
  widthChange&&before.rotation===after.rotation&&(widthSide!==undefined||before.position.every((n,i)=>n===after.position[i]))
   ?Rules.planWidth(objects,before,after,{side:widthSide}):Assembly.plan(objects,before,after,ids)
 if(!plan.message&&(after.code==='road.straight'||walkChange)&&objects.some(o=>o.code===R.crossing)){
  const updates=new Map(plan.changes.map(o=>[o.instanceId,o]))
  const issue=crossingRoadIssue(objects,objects.map(o=>updates.get(o.instanceId)||o))
  if(issue)return issue
 }
 return plan.message?plan:Mount.surfaceIssue(objects,plan.changes)||plan
}
function samePose(a,b){
 return a.rotation===b.rotation&&a.position.every((v,i)=>v===b.position[i])&&JSON.stringify(a.options)===JSON.stringify(b.options)
}
// Each preview uses the same original geometry, including for the return
// trip. Never let a previously displaced neighbour become a snap point.
function previewEdit(next,e,message,widthSide){
 const {old,origin,ids}=action
 action.invalidEdit=null
 workspace.classList.add('manipulating')
 if(!samePose(obj(origin.instanceId)||obj(),next)||action.affected&&widthSide!==action.appliedSide){
  const plan=planEdit(action.detached?action.targets:old.objects,origin,next,ids,widthSide)
  if(obstacle(plan.message?plan:null)){
   action.invalidEdit=plan
   readout(e,'이 위치는 막혀 있습니다',true)
   return
  }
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
  action.changed=action.detached||!samePose(next,origin)
  applyPlan(plan)
  render()
 }else clearObstacle()
 readout(e,message)
}
// Decide between moving a sidewalk and pulling a road edge once. Recompute
// each width from the press, even when returning home or switching Alt.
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
 const mm=G.dragWidth(wanted)
 const label='차도 폭 '+mm/1000+' m · '+(e.altKey?'양쪽 대칭':'한쪽 조절')
 if(mm!==action.bankWidth||action.bankAlt!==e.altKey){
  action.bankWidth=mm
  action.bankAlt=e.altKey
  const next={...road,options:{...road.options,roadWidthMm:mm}}
  const plan=mm!==width&&planEdit(old.objects,road,next,undefined,e.altKey?0:side)
  action.invalidEdit=plan?.message?plan:null
  if(!obstacle(action.invalidEdit)){
   workspace.classList.add('manipulating')
   scene=unpack(snapshot(old))
   if(plan)applyPlan(plan)
   action.changed=mm!==width
   render()
  }
 }
 readout(e,action.invalidEdit?'이 폭으로 바꿀 수 없어요':label,!!action.invalidEdit)
 return true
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
   const {added,removed,ids}=plan
   scene=unpack(snapshot(old))
   scene.objects=scene.objects.filter(o=>!ids.has(o.instanceId)).concat(added)
   selected=action.selection.selected
   if(ids.has(selected)){
    const row=shape.rows.find(r=>r.cells.some(c=>c.tile.instanceId===selected))
    selected=row.cells.find(c=>!ids.has(c.tile.instanceId)).tile.instanceId
   }
   if(cols===1&&shape.rows.length===1)delete obj().options.pavingGroup
   G.settleMany(scene.objects,[...removed,...added])
   action.changed=cols!==shape.cols
   workspace.classList.add('manipulating')
   render()
  }
 }
 const label=cols+' × '+shape.rows.length+'칸 · 길이 '+cols*3+' m'+(e.altKey?' · 양쪽 대칭':'')
 readout(e,action.invalidEdit?'여기까지 늘릴 수 없습니다':label,!!action.invalidEdit)
}
function resizeSelected(e,placing=false){
 let {origin,info,start}=action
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
 const next=H.resized(oriented,info,side,travel,dy)
 const updated=H.measure(next,info)
 const message=bothRows?'보도 전체 폭 '+(action.shape.depth+2*(updated.length-info.length))/1000+' m · 양쪽 대칭':
   H.label(next,updated)+(symmetric?' · 양쪽 대칭':'')
 if(placing){
  // Recompute the station of a mounted stripe even if the pointer
  // switches sides while holding the same width.
  const band=next.code===zebra||next.code===R.crossing
  const plan=band&&planEdit(scene.objects,action.origin,next)
  action.invalidEdit=band?(plan.message?plan:null):Modules.conflict(next,scene.objects)||Rules.check(scene.objects,null,next)
  if(obstacle(action.invalidEdit)){readout(e,'여기까지 늘릴 수 없습니다',true);return}
  if(!samePose(action.last,next)){
   updateHeight(next)
   applyPlan({changes:[next]})
   action.last=next
   render()
  }
  readout(e,message)
  return
 }
 if(updated.length===info.length){next.options={...origin.options};next.rotation=origin.rotation}
 updateHeight(next)
 const widthSide=info.key==='walkWidthMm'||info.key==='roadWidthMm'?info.centered||bothRows?0:side:undefined
 previewEdit(next,e,message,widthSide)
}
function illuminate(){
 patchDraw(parts)
 currentBox=bounds(lighting?parts.concat(lighting.boxes.map(box=>({box}))):parts)
}
function roadView(on){
 canvas.classList.toggle('mapRoadView',on)
 $('mapRoadView').setAttribute('aria-pressed',on)
 $('mapRoadView').textContent=on?'전체 다시 보기':scene.objects.length?'길만 선택':'건물 흐리게'
}
$('mapRoadView').onclick=()=>{
 if(action)return
 const on=!canvas.classList.contains('mapRoadView')
 if(tool!=='pointer'||mapTools.selected()?.kind!=='road')setTool('pointer')
 peek.clear()
 roadView(on)
 tip(on?'건물과 에셋 뒤의 지도 도로를 선택할 수 있어요. 저장한 그림에는 모두 보입니다.':'건물과 에셋을 다시 선택할 수 있어요.')
}
function syncCamera(){
 environment.sync()
 orbit.sync()
 P.update(scene.view)
 measureTools()
}
function render(refit=false,rotating=false){
 if(scene.terrain&&scene.pitchDeg<Bearing.isoPitch)delete scene.pitchDeg
 Bearing.setPitch(scene.pitchDeg)
 curbState=null
 nextAnchor=undefined
 peek.clear()
 const colorsChanged=symbols.refresh(scene)
 if(colorsChanged)geometryCache.clear()
 parts=arrange(scene.objects,scene.view)
 symbols.prune()
 $('workspace').dataset.mode=Ink.current(scene).mode
 illuminate()
 // Orbit frames only change the projection. Avoid layout and palette rebuilds
 // between pointer samples, especially for blocks with hundreds of roofs.
 if(rotating){
  $('degrees').textContent=scene.view+'°'
  if(refit)fit()
  return
 }
 syncCamera()
 conflicts=detectConflict(parts)
 focusConflict=null;conflictIndex=0
 $('warning').hidden=!conflicts.length
 $('warning').textContent=conflicts.length?'보행 구간과 겹친 시설 '+conflicts.length+'개 · 위치 보기 →':''
 $('startHere').hidden=!!scene.objects.length||!!scene.mapShapes?.length||!!scene.parkPlan||!!scene.terrain||tool!=='pointer'||saving.isExample
 AtlasMapImport.credit('mapCredit',scene.mapSource==='OpenStreetMap',scene.openFreeMap)
 mapTools.sync()
 const roads=scene.mapShapes?.filter(shape=>shape.kind==='road').length||0
 const sites=scene.mapShapes?.filter(s=>s.kind==='site').length||0
 const buildings=(scene.mapShapes?.length||0)-roads-sites
 $('mapRoadView').hidden=!roads||!(buildings||scene.objects.length)
 if(!canvas.classList.contains('mapRoadView'))$('mapRoadView').textContent=scene.objects.length?'길만 선택':'건물 흐리게'
 $('parkShortcut').hidden=!scene.parkPlan&&!scene.terrain&&!scene.mapBounds
 $('mapFootnote').hidden=$('mapRoadView').hidden&&$('mapCredit').hidden&&$('mapCheckAssets').hidden&&$('parkShortcut').hidden&&$('mapStreetView').hidden
 if($('mapRoadView').hidden&&canvas.classList.contains('mapRoadView'))roadView(false)
 $('summary').textContent=scene.mapShapes?.length?'길 '+roads+'개 · 건물 '+buildings+'동'+(sites?' · 대지 '+sites+'개':'')+(scene.objects.length?' · 에셋 '+scene.objects.length+'개':''):
  scene.objects.length+'개 배치 · '+parts.length+'개 부품'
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
const groundNames={'road.straight':'연속 차도',[paving]:'보도블록',[ramp]:'턱낮춤',[zebra]:'횡단보도 단품'}
const aliases={...Avenue.aliases,[paving]:'보도블럭 인도 보행로 보행길 포장 보도경계석 일반 직선 연석 보도 모서리 절단부',
 [ramp]:'턱 낮춤 경계석 경사턱 연석 낮춤 턱낮추기 낮은 직선 연석 전이 연석',
 [zebra]:'건널목 노면 표시 횡단 보도만','road.straight':'굽은 길 곡선 차도 곡선 도로 코너'}
const paletteOrder=[paving,'road.straight',zebra,ramp,R.crossing,R.junction,'building.commercial','building.villa','vehicle.bus','transit.bus_stop.shelter','landscape.tree','vehicle.taxi','people.walking','vehicle.car',...Avenue.codes,'transit.subway_entrance','landscape.tree_grate']
paletteOrder.push(...approved.keys())
for(const key of Object.keys(A.items))if(!paletteOrder.includes(key)&&key!==Avenue.support)paletteOrder.push(key)
const Shelves=window.AtlasShelves
Shelves.init($('categories'),showShelf)
let placed=null,prerequisite=null,nextAnchor
function showNext(anchor){
 if(anchor===nextAnchor)return
 nextAnchor=anchor
 const node=$('nextSteps')
 const block=anchor?.code==='road.straight'&&Paver.block(scene.objects,anchor)
 const editingWalk=anchor?.code===paving&&!anchor.options.site&&anchor.instanceId===selected
 const keys=editingWalk?['moreWalk','road']:
  anchor?Shelves.following(scene.objects,anchor,block):[]
 if(editingWalk){
  // A stand-alone walk can be edited manually. Suggest a street first
  // until this particular strip has a raised edge facing a road.
  const layout=G.context(scene.objects)
  const raised=o=>layout.paving.get(o.instanceId)?.some(c=>c.baseZ<(o.options.walkHeightMm??150))
  if(raised(anchor)||Assembly.pavingGroup(scene.objects,anchor).some(raised))keys[1]='lower'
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
 button.title=placed?'배치 끝내고 선택으로 돌아가기':'배치 취소'
 if($('exitPick'))$('exitPick').textContent=placed?'배치 끝내기':'배치 취소'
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
function palette(usage){
 lastDrawings=scene.drawings
 lastView=scene.view;lastId=prospectiveId();lastSeed=scene.seed
 const q=detailShelf?'':$('query').value.toLowerCase().trim(),type=$('motionFilter').value
 lastUsage=usedOnly?(usage instanceof Set?usage:usedCodes()):null
 const scores=new Map()
 const basic=shelf==='all'&&!q&&!collection&&!usedOnly&&!type
 const codes=detailShelf?detailShelf.codes:Object.keys(scene.drawings||{}).reverse().concat(libraryCodes(),paletteOrder).filter(c=>{
  if(basic&&!Shelves.basic(c))return false
  if(!Shelves.available(c,q))return false
  if(!Shelves.matches(shelf,c,group(c))||lastUsage&&!lastUsage.has(c))return false
  if(collection&&group(c)!==collection&&!(collection==='drawing'&&group(c)==='library'))return false
  if(type&&P.dynamic(c)!==(type==='dynamic'))return false
  const rank=P.rank(c,q,groundNames[c]||name(c),[name(c),aliases[c],c,groups[group(c)],Lots.aliases(c)])
  scores.set(c,rank)
  return rank>=0
 })
 const priority=c=>q?scores.get(c):Shelves.order(shelf,c)
 if(!detailShelf)codes.sort((a,b)=>priority(a)-priority(b))
 Shelves.sync($('categories'),detailShelf?null:shelf)
 $('used').setAttribute('aria-pressed',String(usedOnly))
 $('mine').setAttribute('aria-pressed',String(collection==='drawing'))
 $('communityFilter').setAttribute('aria-pressed',String(collection==='community'))
 tileObserver?.disconnect()
 const showComplex=!detailShelf&&shelf==='building'&&!q&&!collection&&!usedOnly&&!type
 const cards=codes.map(code=>{
  const thumb=(approved.has(code)?'<small>공용</small>':library.has(code)?'<small>내 기기</small>':drawing(code)?'<small>내 도면</small>':A.items[code].views||shelf==='kits'?'':'<small>세트</small>')+'<svg data-pending aria-hidden="true"></svg>'
  const label=esc(groundNames[code]||Lots.types[Lots.choice(code,q)]?.name||name(code))
  const contents=P.components(code)
  const title=code===ramp?esc($('streetTools').dataset.rampHint):(contents?esc(contents)+' · ':'')+label+' 배치'+
   (library.has(code)?' · 이 기기에 저장한 도면 · 우클릭 또는 Delete로 삭제':'')
  const active=pick===code&&!draft.site&&!(showComplex&&draft.buildingType==='complex')
  const attrs=code==='building.villa'?' id="build"':[paving,ramp,'road.straight'].includes(code)?' data-brush="'+code+'"':''
  return '<button type="button"'+attrs+' aria-pressed="'+active+'" class="tile '+(active?'active':'')+'" data-code="'+code+'" title="'+title+'">'+thumb+'<span>'+label+'</span>'+P.badge(code)+'</button>'
 })
 if(detailShelf?.mapped||!detailShelf&&['all','road','building'].includes(shelf)&&!collection&&!usedOnly&&!type&&(!q||'대지 바닥'.includes(q)))
  cards.splice(q?0:shelf==='building'?1:2,0,Shelves.siteCard(!!draft.site))
 if(showComplex){
  const active=draft.buildingType==='complex'
  cards.splice(2,0,'<button class="siteCard'+(active?' active':'')+'" data-variant="complex" aria-pressed="'+active+'" title="동과 보행로, 녹지가 있는 아파트 단지">'+
   window.scenePreview('building.apartment',scene.view,0,Lots.preset('complex'))+'<span>아파트 단지</span></button>')
 }
 $('tiles').innerHTML=cards.join('')
 window.AtlasInterface.results(cards.length,!!(collection||type||usedOnly))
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
 const type=Lots.choice(code,$('query').value)
 const active=code===pick&&!draft.site&&!(draft.buildingType==='complex'&&$('tiles').querySelector('[data-variant]'))
 const options=active?draft:type?Lots.preset(type):drawing(code)?Drawing.sizes(drawing(code)):{}
 if(type)tile.parentNode.querySelector('span').textContent=Lots.types[options.buildingType||type].name
 tile.outerHTML=window.scenePreview(code,scene.view,active?turn:0,options)
}
function setTool(mode,code=null,variant=null){
 streetView.cancel()
 mapTools.clear()
 if(code&&canvas.classList.contains('mapRoadView')&&code!==paving&&code!==zebra&&code!==R.crossing)roadView(false)
 code=Avenue.placeCode(code)
 if(Shelves.automatic(code))return
 section=null;$('sectionTools').hidden=true
 if(detailShelf&&(!code||!detailShelf.codes.includes(code)))closeDetails()
 lastFacing=null;focusConflict=null
 stopAim()
 hoverPoint=null
 $('inspector').classList.remove('onLeft')
 clearObstacle();peek.clear()
 const previous=pick
 piece=null;junctionRef=null
 tool=mode;pick=code;turn=0;selected=null;draft={}
 placed=null
 prerequisite=null
 placementLabel()
 if(code)saving.offer()
 pickHidden=true
 $('pickTools').hidden=!code||!pickHidden
 if(code===paving){
  if(variant==='site')draft.site=true
  draft.walkHeightMm=groundHeight
 }
 const type=variant==='site'?null:variant||Lots.choice(code,$('query').value)
 if(type)draft=Lots.preset(type)
 if(drawing(code))draft=Drawing.sizes(drawing(code))
 if(code===zebra)draft={widthMm:3000}
 if(code===R.crossing||code===R.junction)draft={widthMm:3000,signals:true}
 if(code===R.crossing&&!scene.objects.some(o=>o.code==='road.straight')&&!scene.mapShapes?.some(s=>s.kind==='road')||
    code===ramp&&!scene.objects.some(o=>o.code===R.junction||o.code===paving&&!o.options.site&&(o.options.walkHeightMm??150)>0))
  prerequisite={code,options:draft}
 $('snapGuide').replaceChildren()
 if(previous)refreshTile(previous)
 if(type||drawing(code)){refreshTile(code);makeRoom(draft)}
 if(A.items[code]?.layout){
  const [widthMm,depthMm,heightMm]=A.items[code].design.dimensions
  makeRoom({widthMm,depthMm,heightMm})
 }
 $('startHere').hidden=!!scene.objects.length||!!scene.mapShapes?.length||!!scene.parkPlan||!!scene.terrain||tool!=='pointer'||saving.isExample
 canvas.dataset.tool=tool
 orbit.sync()
 for(const k of ['pointer','pan'])$(k).setAttribute('aria-pressed',String(tool===k))
 $('inspector').hidden=true;$('paint').setAttribute('aria-pressed','false');$('ghost').replaceChildren()
 mark()
 const complex=draft.buildingType==='complex'&&$('tiles').querySelector('[data-variant]')
 for(const b of $('tiles').children){
  const active=draft.site?b.dataset.brush==='site':complex?
   b.dataset.variant==='complex':!!pick&&b.dataset.code===pick
  b.classList.toggle('active',active)
  b.setAttribute('aria-pressed',String(active))
 }
 tip(mode==='orbit'?'좌우로 회전 · 위아래로 기울이기 · 선택으로 편집 복귀':mode==='place'?name(code)+' · 놓을 곳을 누르세요.':mode==='pan'?'화면을 끌어 이동하세요.':'')
 if(code===paving&&previous!==paving)refreshTile(paving)
 if(code===paving)tip(draft.site?'턱 높이를 고르고 대지의 맞은편 모서리까지 끄세요.':pavingTip())
 if(code==='road.straight')tip('끌어서 차도를 그리세요. 누른 채 직각으로 꺾으면 길이 이어져요. 끌기 전에 R을 누르면 방향이 고정돼 직선으로만 그립니다.')
 if(code===ramp)tip(curbHint)
 if(snap&&!type&&Front.supports({code,options:draft}))tip('가까운 도로나 보도에 방향 맞춤 · R로 직접 회전')
 if(snap&&code?.startsWith('vehicle.')&&Front.supports({code,options:draft}))tip('차도에 놓으면 진행 방향에 맞춰요 · R로 직접 회전')
 if(code===zebra)tip('차도에 맞춰 줄무늬를 놓습니다. 길 방향으로 끌면 횡단 폭이 늘어납니다.')
 if(type)tip(type==='complex'?'끌어서 단지 크기를 정하세요. 동과 정문, 산책로, 녹지가 함께 생겨요.':'클릭으로 한 채 배치 · 모서리부터 드래그하면 대지에 맞춰 생성')
 if(code&&compactTools()){
  if(code==='road.straight')tip('누른 채 직각으로 꺾으면 도로가 이어집니다.')
  else if(code!==paving&&code!==ramp&&!type)tip(name(code)+' · 놓을 곳을 누른 뒤 완료를 누르세요.')
 }
 if(code===R.junction)tip('횡단 방식과 턱낮춤을 고른 뒤 놓으세요. 나중에 코너 하나만 바꿀 수도 있어요.')
 if(Modules.supports(code))tip(Modules.label(code)+' · '+Modules.guide(code))
 if(code===Avenue.young)tip('나무와 목재 지주 4개, 보호판이 함께 놓입니다.')
 if(Avenue.accessory(code))tip(treeHint)
 if(P.components(code))tip('한 번에 놓고 선택한 뒤 ‘조합 분리’로 각각 편집할 수 있어요.')
 if(Mount.label(code))tip(Mount.instruction(code))
 if(code===R.crossing)tip(prerequisite?needsRoad:crossingHint)
 if(scene.mapShapes?.length&&draft.site)tip(AtlasMapSites.hint)
 if(scene.mapShapes?.length&&code===R.crossing)tip('지도 차도를 누르세요. 교차로에서는 가까운 진입부에 맞춰요.')
 if(snap&&scene.mapShapes?.length&&!draft.site){
  if(code===paving)tip('지도 길의 한쪽을 누르면 굽이를 따라 보도를 깔아요. 스냅을 끄면 직접 그립니다.')
  if(code===zebra)tip('지도 길 위에 놓으면 그 지점의 방향과 차도 폭에 맞춰요.')
 }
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
 if(!nudging)nudgeBurst=null
 if(compare&&before.drawings===scene.drawings&&before.terrain===scene.terrain&&before.json===snapshot().json)return
 if(pick&&action){
  before.placement=pick
  placed=action.last||scene.objects.at(-1)
  placementLabel()
 }
 history.push(before)
 window.AtlasDiagnostics?.edit()
 if(compare&&!before.replaced)saving.changed()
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
 if(undo&&cancelPending())return
 if(!(undo?history.canUndo():history.canRedo())||action||aim)return
 nudgeBurst=null
 const latest=snapshot(),previous=history.step(undo,latest)
 const keep=pick&&G.mounted(pick)&&previous.placement===pick&&!previous.replaced&&!detailShelf&&!drawing(pick)
 if(!keep)setTool('pointer')
 else{
  latest.placement=pick
  clearObstacle();Align.clear();$('ghost').replaceChildren()
 }
 if(previous.grid){latest.grid=gridSettings();applyGrid(previous.grid)}
 // Camera position belongs to the workspace, except when replacing a whole file.
 const view=scene.view,pitch=scene.pitchDeg
 if(previous.replaced){
  roadView(false)
  latest.replaced=true
  latest.work=saving.switchTo(previous.work)
  latest.streetFrame=streetView.switchTo(previous.streetFrame)
 }
 scene=unpack(previous)
 window.AtlasDiagnostics?.edit()
 if(!previous.replaced){
  scene.view=view
  if(pitch==null)delete scene.pitchDeg
  else scene.pitchDeg=pitch
  saving.changed()
 }
 if(keep){
  placed=scene.objects.findLast(o=>o.code===pick&&!!o.options.site===!!draft.site)
  inspect()
  tip((undo?'실행 취소':'다시 실행')+' · '+(draft.site?'대지 바닥':groundNames[pick]||name(pick))+' 배치를 계속할 수 있어요.')
 }
 render(!!previous.replaced)
}
function freshId(){
 do {counter++}while(obj('i-'+counter))
 return 'i-'+counter
}
function clearObstacle(){
 window.AtlasDiagnostics?.block(null)
 if($('obstacle').hidden)return
 $('obstacle').hidden=true
 $('blockedEdge').replaceChildren()
}
function obstacle(issue){
 if(!issue){clearObstacle();return false}
 // Keep the diagnostic vocabulary separate from messages containing
 // imported object names, IDs and other project-specific details.
 window.AtlasDiagnostics?.block(issue.existing?'existing':
  issue.crossing?'crossing':
  issue.message==='이미 낮춘 구간입니다.'?'lowered':
  issue.message==='같은 턱을 따라 끌어 주세요.'?'different-curb':
  pick===ramp||obj()?.code===ramp?'curb':
  pick&&Mount.label(pick)?'mount':issue.blockerId?'overlap':'placement')
 const node=$('obstacle')
 node.hidden=false
 if(node.textContent!==issue.message)node.textContent=issue.message
 const blocker=issue.blockerId&&obj(issue.blockerId)
 $('blockedEdge').innerHTML=blocker&&blocker.code!==R.junction?footprint(blocker,true):''
 return true
}
function footprint(item,invalid=false){
 const z=item.position[2]
 const color=invalid?'#e03238':'#097569'
 const corners=Rules.footprint(item).map(([x,y])=>project([x,y,z],scene.view))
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
 if(!p||!p.options.buildingType&&!drawing(p.code))return
 const [x,y,w,h]=p.box
 const right=canvas.clientWidth-(!propertiesHidden&&canvas.clientWidth>600?270:20),bottom=canvas.clientHeight-75
 const next=Math.min(scale,(right-20)/w,Math.max(75,bottom-85)/h)
 if(next<scale){
  scale=next
  if(scale<base*.3)base=scale/.3
 }
 offset[0]=clamp(offset[0],20-x*scale,right-(x+w)*scale)
 offset[1]=clamp(offset[1],85-y*scale,bottom-(y+h)*scale)
 setTransform();mark()
}
function applyEdit(before,after){
 const plan=planEdit(scene.objects,before,after)
 if(obstacle(plan.message?plan:null))return false
 change(()=>applyPlan(plan))
 if(plan.changes.length>1)tip('연결된 '+(plan.changes.length-1)+'개 배치를 함께 조정했습니다. 한 번에 실행 취소할 수 있습니다.')
 if(after.options.buildingType||drawing(after.code))revealBuilding(after.instanceId)
 return true
}
function remove(id){
 if(!obj(id))return
 const old=obj(id),count=scene.objects.length
 const removed=old.options.pavingGroup?Assembly.pavingGroup(scene.objects,old):[old]
 const traffic=Rules.lostTraffic(scene.objects,old)
 const ids=new Set(removed.map(o=>o.instanceId))
 for(const item of traffic)ids.add(item.instanceId)
 change(()=>{
  const previous=scene.objects
  scene.objects=previous.filter(x=>!ids.has(x.instanceId))
  const crossings=old.code==='road.straight'?Snap.lostCrossings(previous,scene.objects):[]
  if(crossings.length){
   const lost=new Set(crossings)
   scene.objects=scene.objects.filter(o=>!lost.has(o))
  }
  G.settleMany(scene.objects,removed.concat(crossings,traffic))
  if(old.code==='road.straight')Inter.rebind(previous,scene.objects,[old])
 })
 const fittings=count-scene.objects.length-removed.length
 setTool('pointer')
 const group=old.options.site?'대지 바닥 '+removed.length+'줄을 ':'보도 '+removed.length+'칸을 '
 tip((fittings?'연결된 부품 '+fittings+'개와 함께 ':'')+(removed.length>1?group:'')+'삭제했습니다. 실행 취소(Ctrl/⌘+Z)로 복원할 수 있습니다.')
}
function surfaceAt(native,point,shapes=scene.mapShapes){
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
function updateHeight(item){
 if(item.options.mount||!G.mounted(item.code))return
 const bank=item.options.buildingType&&Access.contact(item,scene.objects)
 const s=surfaceAt(G.foundation(scene.objects,item,bank),item.position)
 item.position[2]=s.z+(item.options.liftMm||0)
 return s
}
const controls={
 roadWidthMm:['roadWidth','차도 폭'],walkHeightMm:['walkHeight','보도 높이'],cornerRadiusMm:['cornerRadius','코너 반경'],
 cornerStyle:['cornerStyle','코너 모양'],crossingMode:['crossingMode','횡단 방식'],widthMm:['rampWidth','낮춤 폭'],lowering:['lowering','횡단부 자동 낮춤'],edgeLines:['edgeLines','가장자리 흰선']
}
const optionLabel={0:'평면 · 0 mm',auto:'단차가 있을 때',off:'낮추지 않음',both:'양쪽',left:'왼쪽만',right:'오른쪽만',none:'없음',round:'라운드',bevel:'사선 모따기',square:'직각',standard:'일반 횡단',diagonal:'대각선만',scramble:'스크램블 · 전체'}
const hasAutoDirection=item=>item.code==='road.straight'||Rows.supports(item.code)||Front.supports(item)||!!scene.mapShapes?.length&&AtlasMapOrient.supports(item)
function inspect(){
 if(mapTools.selected()){mapTools.inspect();return}
 const object=obj(),code=object?.code||pick,node=$('inspector')
 if(!code||piece){node.hidden=true;return}
 node.dataset.code=code
 const panelKey=object?.instanceId||code
 const samePanel=node.dataset.editing===panelKey
 const openSize=samePanel&&node.querySelector('details[open] [data-dimension]')
 const openLift=samePanel&&node.querySelector('details[open] #lift')
 if(node.dataset.editing!==panelKey){node.scrollTop=0;node.dataset.editing=panelKey}
 node.classList.remove('inkPanel')
 $('paint').setAttribute('aria-pressed','false')
 const model=drawing(code),m=model||A.items[code],isCrossing=!!m.widthChoicesMm?.length||code===zebra,repeatable=m.stretchPolicy?.mode==='tile'&&!object?.options.lengthMm&&!Paths.supports(code)
 const options=object?.options||draft,count=options.repeat||1,w=options.widthMm||3000
 const widths=R.widthsFor(code)
 const onRoad=code===R.crossing&&(!object||Snap.hasRoad(scene.objects))
 const fields=G.fields(code).filter(key=>key!=='roadWidthMm'||!onRoad&&(code!==zebra||object&&!options.mount))
 const attachedRamp=object&&code===ramp?G.context(scene.objects).ramps.get(object.instanceId):null
 if(attachedRamp||code===ramp&&!object)fields.splice(fields.indexOf('walkHeightMm'),1)
 if(code==='curb.ramp')fields.push('widthMm')
 const fieldRow=k=>{
  const [id,label]=controls[k],value=options[k]??(k==='edgeLines'&&options.roadWidthMm<6000?'none':G.defaults[k]??1800)
  const name=k==='cornerRadiusMm'&&options.cornerStyle==='bevel'?'모따기 길이':
   code===ramp&&k==='walkHeightMm'?'경사로 높이':options.site&&k==='walkHeightMm'?'대지 높이':label
  const disabled=k==='cornerRadiusMm'&&options.cornerStyle==='square'
  const {min,step}=G.rampWidth
  const max=(k==='widthMm'&&object&&Curb.maxWidth(scene.objects,object))||G.rampWidth.max
  const choices=G.allowed(code,k,value)||Array.from({length:1+(max-min)/step},(_,i)=>min+i*step)
  const auto=k==='cornerRadiusMm'?'<option value="auto" '+(options[k]==null?'selected':'')+'>자동'+(disabled?'':' · '+G.cornerRadius({...options,cornerRadiusMm:null})/1000+' m')+'</option>':''
  return '<label class="row">'+name+'<select id="'+id+'" '+(disabled?'disabled':'')+'>'+auto+choices.map(n=>
   '<option value="'+n+'" '+(n===value&&(!auto||options[k]!=null)?'selected':'')+'>'+(k==='roadWidthMm'&&n>=6000?n/1000+' m · 왕복 '+(2*window.AtlasStriping.lanes(n/2))+'차로':optionLabel[n]||(n<1000?n+' mm':n/1000+' m'))+'</option>').join('')+'</select></label>'
 }
 let extra=fields.filter(k=>k!=='edgeLines').map(fieldRow).join('')
 const automatic=!Mount.label(code)&&hasAutoDirection({code,options})
 const autoActive=automatic&&!options.directionLocked&&(snap||code==='road.straight'||Rows.supports(code))
 const free=canTurnFreely({code,options})
 const degrees=Bearing.angle(object||{rotation:turn,options})
 const pose=object?'방향 '+degrees+'°':autoActive?'방향 자동':'배치 방향 '+degrees+'°'
 if(free)extra='<label class="row">방향 조절 (°)<input type="number" class="lotNumber" id="mapBearing" step="0.01" value="'+degrees+'"></label>'+extra
 const rotateTitle=automatic?'직접 회전하면 자동 맞춤이 꺼집니다':'물체를 90° 회전합니다'
 if(free&&object&&!options.mapRoadId&&!options.directionLocked)
  extra='<button class="wide" id="alignHere">여기서 길에 맞추기</button>'+extra
 if(automatic)extra='<label class="row">'+(!free&&(code==='road.straight'||Rows.supports(code))?'끌기 방향 따르기':'스냅 시 도로에 맞춤')+'<input type="checkbox" id="autoFace" '+(options.directionLocked?'':'checked')+'></label>'+extra
 if(Daylight.hasVehicleLights(code)){
  const bike=code==='vehicle.bicycle',lit=Daylight.vehicleLights(code,options)
  extra='<div class="vehicleOptions">'+
   (bike?'<label>사람 태우기<input type="checkbox" id="bikeRider" '+(options.rider?'checked':'')+'></label>':'')+
   '<label title="노을과 밤에 전조등과 후미등 켜기">야간 조명<input type="checkbox" id="vehicleLights" '+(lit?'checked':'')+'></label>'+
   (bike&&options.vehicleLights!=null?'<button id="autoBikeLights">탑승 여부에 맞추기</button>':'')+'</div>'+extra
 }
 if(object&&code==='kit.bike')extra+='<small class="landingStatus">‘조합 분리’를 누르면 자전거마다 탑승 여부와 야간 조명을 설정할 수 있어요.</small>'
 if(code==='road.straight'){
  const value=options.roadClass||'local'
  if(object)extra+='<button class="wide" id="sectionStart">일부 구간만 폭 조절</button>'
  const info=object&&roadInfo(object.instanceId)
  const length=options.lengthMm?'<div class="row">구간 길이 <b>'+options.lengthMm/1000+' m</b></div>':''
  extra+='<label class="row">도로 기능<select id="roadClass">'+Object.entries(Joins.classes).map(([key,[name,r]])=>
   '<option value="'+key+'" '+(key===value?'selected':'')+'>'+name+' · '+r/1000+' m</option>').join('')+'</select></label>'+length+
   '<small class="landingStatus">'+(info?info+'<br>':'')+'차도가 넓어지면 코너도 커집니다. 도로 기능은 국지도로로 가정합니다.</small>'
 }
 if(code===R.junction&&object?.options.cuts?.length)extra+='<button id="clearAllCuts" class="wide">직접 그린 턱낮춤 모두 지우기</button>'
 if(Lots.choice(code))extra+=Lots.controls(options,!!object)
 if(object&&code===Avenue.support)extra+='<button class="wide" id="plantYoung">지주와 보호판이 있는 어린 가로수로 바꾸기</button>'
 if(Modules.supports(code))extra='<div class="lotGuide">'+Modules.label(code,count)+(object?'':'<br>'+Modules.guide(code))+'</div>'+extra
 if(Avenue.isTree(code))extra+=Avenue.controls({code,options},variant(object||{instanceId:prospectiveId()}))
 if(!object&&(Avenue.codes.includes(code)||code==='landscape.tree'||code==='transit.subway_entrance'))
  extra+='<button id="avenueExample" class="wide">역 앞 거리 예제 열기</button>'
 if(model)extra+=Drawing.controls(model,options)
 if(!object&&options.buildingType)extra+='<button id="frontExample" class="wide">건물 앞 거리 예제 열기</button>'
 if(object&&options.buildingType){
  const bank=G.context(scene.objects).entries?.get(object.instanceId)
  if(bank)extra+='<small class="landingStatus">'+bank.status+'</small>'
  if(Lots.vehicle(options))extra='<button class="wide" id="reviewAccess">진입부 단면 비교</button>'+extra
 }
 if(code===paving&&object&&!options.site){
  const {min,max,step}=G.walkWidth,mm=options.walkWidthMm??3000
  extra='<div class="row walkSize"><label for="walkWidth">보도 폭</label>'+
   '<button id="walkLess" aria-label="보도 폭 10 cm 줄이기" '+(mm<=min?'disabled':'')+'>−</button>'+
   '<input type="number" class="lotNumber" inputmode="decimal" id="walkWidth" min="'+min/1000+'" max="'+max/1000+'" step="'+step/1000+'" value="'+mm/1000+'"> m'+
   '<button id="walkMore" aria-label="보도 폭 10 cm 늘리기" '+(mm>=max?'disabled':'')+'>+</button></div>'+
   '<small>같은 줄의 보도를 넓히면 건물이 뒤로 이동합니다.</small>'+extra
 }
 if(code===paving&&!object)extra='<div class="lotGuide">'+(options.site?scene.mapShapes?.length?AtlasMapSites.hint:'모서리에서 맞은편까지 끌어 건물을 올릴 대지 바닥을 채웁니다.':'한 칸은 클릭하고, 여러 칸은 드래그하세요. 영역은 사각형을 채우고 선은 꺾어 그릴 수 있어요.')+'</div>'+extra
 if(code==='road.island'){
  extra+=G.islandAxes.map(({key,label,length,min,max,step})=>
   '<label class="row">교통섬 '+label+' (m)<input type="number" class="lotNumber" data-island="'+key+'" min="'+min/1000+'" max="'+max/1000+'" step="'+step/1000+'" value="'+(options[key]??length)/1000+'"></label>').join('')
 }
 if([R.junction,'road.straight'].includes(code)){
  const active=object&&parts.filter(p=>p.code==='road.island'&&p.islandRoads?.includes(object.instanceId)).length
  const expanded=samePanel&&node.querySelector('#roadDetails[open]')
  extra+='<details class="exactSize" id="roadDetails"'+(expanded?' open':'')+'><summary>차선 표시와 교통섬</summary>'+fieldRow('edgeLines')
  extra+='<label class="row">교통섬 자동 배치<input type="checkbox" id="trafficIslands" '+(options.trafficIslands===false?'':'checked')+'></label>'+
   '<small>'+(active?'우회전 교통섬 '+active+'곳 · ':'')+'왕복 6차로끼리 만나는 코너에 공간이 있으면 표시합니다. 설계용 예시입니다.</small>'
  if(options.trafficIslands!==false&&(options.roadWidthMm===19200||active)){
   for(const [key,label] of [['islandLengthPct','길이'],['islandWidthPct','폭']])
    extra+='<label class="row">교통섬 '+label+' (%)<input class="lotNumber" type="number" data-island="'+key+'" min="40" max="100" step="1" value="'+(options[key]??100)+'"></label>'
   extra+='<small>100%가 이 코너에서 가능한 최대 크기입니다. 두 길의 설정 중 더 작은 값을 적용합니다.</small>'
  }
 }
 if(fields.includes('edgeLines'))extra+='<label class="row">중앙선<input type="checkbox" id="centerLines" '+((options.centerLines??!(options.roadWidthMm<6000))?'checked':'')+'></label>'
 if(code==='road.straight'&&options.roadWidthMm<6000)extra+='<small>골목 · 보도 없이 건물 앞 바닥을 바로 붙일 수 있습니다.</small>'
 if(code===R.crossing||code===R.junction){
  extra+='<label class="row">진행 화살표 자동 표시<input type="checkbox" id="turnArrows" '+(options.turnArrows===false?'':'checked')+'></label>'+
   '<small>교차로 진입 차로의 예시입니다. 실제 통행 방향은 현장에서 확인하세요.</small>'
 }
 if(fields.includes('edgeLines'))extra+='</details>'
 if(code===R.crossing&&object){
  const active=G.attach(object,G.context(scene.objects))
  const describe=s=>{
   const side=s<0?active.landings?.negative:active.landings?.positive
   return !side?'보도 없음':side.manual?'기존 턱낮춤 사용':G.landing(active,s)?side.height+' → 0 mm':side.height+' mm 유지'
  }
  extra+='<small class="landingStatus">A　'+describe(-1)+'<br>B　'+describe(1)+'</small>'
  if(options.signals!==false&&G.expand(active).parts.filter(p=>p.code==='traffic_control.signal.pole').length<2)
   extra+='<small>신호기를 세울 공간이 부족해요. 횡단보도 양쪽에 보도를 이어 깔아 주세요.</small>'
 }
 if(isCrossing){
  extra+='<div class="row">횡단 폭 <button id="narrow" '+(w<=widths[0]?'disabled':'')+'>−</button>'+w+' mm<button id="widen" '+(w>=widths.at(-1)?'disabled':'')+'>+</button></div>'
  if(code!==R.junction)extra+='<small>길 방향으로 끌어 폭 조절 · 횡단 길이는 차도에 맞춤</small>'
  if(code!==zebra)extra+='<label><input type="checkbox" id="signals" '+(options.signals===false?'':'checked')+'> 신호기 포함</label>'
 }else if(repeatable&&(!options.site||object)){
  const {min,max}=m.stretchPolicy
  extra+='<div class="row">반복 수<button id="narrow" '+(count<=min?'disabled':'')+'>−</button>'+count+'<button id="widen" '+(count>=max?'disabled':'')+'>+</button></div>'
 }
 if(attachedRamp){
  const support=attachedRamp
  extra+='<small class="landingStatus">연결된 보도 · '+(support.height>0?support.height+' → 0 mm':'평면 유지')+'</small>'
 }else if(code===ramp)extra+='<small class="landingStatus">'+curbHint+'</small>'
 const treePart=!object&&Avenue.accessory(code)
 const mountLabel=treePart||Mount.label(code)
 if(treePart){
  extra+='<div id="supportInfo">'+treeHint+'</div>'
 }else if(mountLabel){
  extra+='<div id="supportInfo">'+(options.mount?mountLabel+'에 연결 · 높이 '+object.position[2]+' mm':Mount.instruction(code))+'</div>'
 }else if(G.mounted(code)){
  const bank=object&&options.buildingType&&Access.contact(object,scene.objects)
  const s=object?surfaceAt(G.foundation(scene.objects,object,bank),object.position):null
  extra+='<div id="supportInfo">'+(s?s.label+' · 바닥 '+s.z+' mm':'설치면 높이 자동 맞춤')+'</div>'+
   '<details class="exactSize"><summary>설치 높이 조정</summary><label class="row">추가 높이 <input id="lift" type="number" min="0" max="1000" step="5" value="'+(options.liftMm||0)+'"> mm</label></details>'
 }
 const composition=options.site?'건물 바닥':P.components(code)||(Modules.supports(code)?'규격 단위 배치':Avenue.isTree(code)?'가로수':groups[group(code)])
 const unused=model&&!object&&!scene.objects.some(o=>o.code===code)
 node.innerHTML='<div class="row"><h2>'+esc(options.site?'대지 바닥':Lots.types[options.buildingType]?.name||name(code))+'</h2><button id="exitInspect" class="sq" aria-label="닫기">'+icon('close')+'</button></div><small>'+(model?'내 도면 · 장면 JSON에 포함':esc(composition||code))+'</small>'+
  '<div class="row"><span id="poseAngle">'+pose+'</span><button id="rotate" title="'+rotateTitle+'">'+(autoActive?'직접 회전':'90° 회전')+'</button></div>'+extra+
  (object?'<div class="row"><button id="copy">복제</button><button id="remove" class="delete">삭제</button></div>':'<button id="exitPick" class="wide">배치 끝내기</button>')+
  (object?'<button id="objectPaint" class="wide">'+icon('paint')+'채움과 선'+(object.ink?' · 개별 설정':'')+'</button>':'')+
  (unused?'<button id="removeDrawing" class="wide delete">팔레트에서 삭제</button>':model?'':'<button id="itemInfo" class="wide">분류 및 제작 정보</button>')
 if(openSize)node.querySelector('[data-dimension]')?.closest('details')?.setAttribute('open','')
 if(openLift)$('lift')?.closest('details')?.setAttribute('open','')
 node.hidden=object?propertiesHidden:pickHidden
 $('pickTools').hidden=!!object||!pickHidden
 if(!object)placementLabel()
 CurbPanel.show($('pickJunction'),!object&&code===R.junction?CurbPanel.context(junctionDraft()):null)
 if(!object)$('pickName').textContent=code==='road.straight'?'차도 폭 '+(options.roadWidthMm??7200)/1000+' m':options.site?'대지 바닥':Lots.types[options.buildingType]?.name||groundNames[code]||name(code)
 $('pavingHeight').hidden=$('flatHeight').hidden=code!==paving
 $('pavingMode').hidden=code!==paving||!!options.site||options.repeat>1
 const locked=code===ramp||onRoad||!!mountLabel&&!(Mount.walk(code)&&!object)
 $('turnPick').hidden=locked||!!options.site
 $('rotate').parentElement.hidden=locked||!object&&options.site
 if(object&&code===ramp)$('copy').hidden=true
 if(object&&(code===Avenue.support||Shelves.automatic(code)))$('copy').hidden=true
 if(code===paving){
  const mm=options.walkHeightMm??G.defaults.walkHeightMm
  $('pavingHeight').textContent='턱 '+(mm||preferredRise)/10+' cm'
  $('pavingHeight').setAttribute('aria-pressed',String(mm>0))
  $('flatHeight').setAttribute('aria-pressed',String(!mm))
 }
 $('exitInspect').onclick=()=>{
  if(object)propertiesHidden=true
  else pickHidden=true
  inspect();mark()
 }
 if(!model)$('itemInfo').onclick=()=>window.openManager(code)
 else $('editDrawing').onclick=()=>editDrawing(code,object,options)
 if(unused)$('removeDrawing').onclick=()=>{
  if(scene.objects.some(o=>o.code===code)){inspect();return}
  setTool('pointer')
  change(()=>{scene.drawings={...scene.drawings};delete scene.drawings[code]})
 }
 function edit(fn){
  if(object){
   const before=clone(object)
   fn()
   const after=clone(object)
   Object.assign(object,before)
   if(model?.extend)Drawing.anchor(model,after,before.options.widthMm)
   if(before.options.buildingType&&Bearing.angle(after)===Bearing.angle(before)&&Access.contact(before,scene.objects)){
    const shift=Access.front(before.options)-Access.front(after.options)
    after.position=Access.world(before,0,shift,before.position[2])
   }
   updateHeight(after)
   if(applyEdit(before,after)&&code==='road.straight'&&obj())tip(selectionHint(obj()))
  }else{
   clearObstacle()
   fn();refreshTile(code);$('ghost').replaceChildren()
   if(draft.buildingType||model)makeRoom(draft)
  }
  inspect()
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
 if($('bikeRider'))$('bikeRider').onchange=e=>vehicleEdit(()=>{
  if(e.target.checked)options.rider=true
  else delete options.rider
 })
 if($('autoBikeLights'))$('autoBikeLights').onclick=()=>vehicleEdit(()=>delete options.vehicleLights)
 if($('editLot'))$('editLot').onclick=()=>edit(()=>Object.assign(options,Lots.preset(Lots.choice(code),options)))
 if($('sectionStart'))$('sectionStart').onclick=()=>startSection(object)
 if($('avenueExample'))$('avenueExample').onclick=()=>{
  replaceScene(Avenue.example(),saving.example('역 앞 거리'))
  tip('역 앞 거리 · 나무를 선택해 주황 손잡이로 높이를 바꿔 보세요. 실행 취소로 이전 장면을 복원할 수 있습니다.')
 }
 if($('plantYoung'))$('plantYoung').onclick=()=>{
  const {version,sha256}=A.items[Avenue.young]
  edit(()=>Object.assign(object,{code:Avenue.young,version,sha256}))
 }
 if(Avenue.isTree(code)){
  $('treeHeight').onchange=e=>{
   const field=e.target
   const value=clamp(Math.round(field.valueAsNumber*10)*100,Number(field.min)*1000,Number(field.max)*1000)
   if(Number.isFinite(value))edit(()=>options.heightMm=value)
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
  tip('지하주차장을 선택하면 두 가지 진입부 단면을 비교할 수 있습니다.')
 }
 if($('frontage'))$('frontage').onchange=e=>edit(()=>Lots.setFront(options,e.target.value))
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
  })
 }
 for(const field of node.querySelectorAll('[data-dimension]'))field.onchange=()=>{
  const key=field.dataset.dimension,unit=key==='floors'?1:1000
  const input=field.valueAsNumber
  if(!Number.isFinite(input)||input<Number(field.min)||input>Number(field.max)||key==='floors'&&!Number.isInteger(input)){
   obstacle({message:field.parentNode.textContent+'은 '+field.min+'~'+field.max+' 범위로 입력하세요.'})
   field.value=options[key]/unit
   return
  }
  const step=Number(field.step)*unit
  const n=Math.round(input*unit/step)*step
  if(n!==options[key])edit(()=>options[key]=n)
  else field.value=options[key]/unit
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
 })
 $('rotate').onclick=()=>{
  if(locked||options.site&&!object)return
  edit(()=>{
   if(automatic)fixDirection(options)
   if(object)object.rotation=(object.rotation+90)%360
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
  options[key]=['cornerStyle','lowering','edgeLines'].includes(key)?e.target.value:Number(e.target.value)
 })
 if($('trafficIslands'))$('trafficIslands').onchange=e=>edit(()=>{
  if(e.target.checked)delete options.trafficIslands
  else options.trafficIslands=false
 })
 for(const field of node.querySelectorAll('[data-island]'))field.onchange=()=>{
  const key=field.dataset.island,mm=key.endsWith('Mm')
  if(!field.value||!field.validity.valid){inspect();return}
  edit(()=>{
   if(!mm&&field.valueAsNumber===100)delete options[key]
   else options[key]=Math.round(field.valueAsNumber*(mm?1000:1))
  })
 }
 if($('walkWidth')){
  const {step,min,max}=G.walkWidth
  const resize=n=>edit(()=>options.walkWidthMm=clamp(Math.round(n/step)*step,min,max))
  $('walkLess').onclick=()=>resize((options.walkWidthMm??3000)-step)
  $('walkMore').onclick=()=>resize((options.walkWidthMm??3000)+step)
  $('walkWidth').onchange=e=>{
   const n=e.target.valueAsNumber
   if(Number.isFinite(n))resize(n*1000)
   else inspect()
  }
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
  const field=e.target,step=Number(field.step)
  if(!Number.isFinite(field.valueAsNumber)){field.value=options.liftMm||0;return}
  const lift=clamp(Math.round(field.valueAsNumber/step)*step,Number(field.min),Number(field.max))
  if(lift!==(options.liftMm||0))edit(()=>options.liftMm=lift)
  else field.value=lift
 }
 if(isCrossing||repeatable&&(!options.site||object)){
  for(const [id,dir] of [['narrow',-1],['widen',1]]){
   $(id).onclick=()=>edit(()=>{if(isCrossing)options.widthMm=widths[widths.indexOf(w)+dir];else options.repeat=count+dir})
  }
  if(isCrossing&&code!==zebra)$('signals').onchange=e=>edit(()=>options.signals=e.target.checked)
 }
 if(!object){$('exitPick').onclick=finishPick;return}
 $('objectPaint').onclick=()=>styles(true)
 $('remove').onclick=()=>remove(selected)
 $('copy').onclick=()=>{
  if(code===ramp||Shelves.automatic(code))return
  if(!model&&!Lots.choice(code)){
   peek.clear();clearObstacle()
   aim={origin:{...clone(object),instanceId:prospectiveId()},targets:scene.objects,duplicate:true}
   if(object.options.pavingGroup){
    aim.group=Assembly.pavingGroup(scene.objects,object)
    aim.origin.options.pavingGroup=crypto.randomUUID()
   }
   delete aim.origin.options.intersections
   workspace.classList.add('aiming')
   syncHistoryButtons()
   $('cancelMoveLabel').textContent='복제 취소'
   tip('복사본을 놓을 곳을 누르세요. 원본은 그대로 남습니다.')
   return
  }
  const copy=clone(object);copy.instanceId=freshId()
  const [a,b,u,v]=Rules.bounds(copy),w=u-a,d=v-b,[x,y,z]=object.position
  for(const [dx,dy] of [[w+600,0],[0,d+600],[-w-600,0],[0,-d-600]]){
   const [u,v]=Bearing.rot([dx,dy],object.options.mapAngleDeg||0)
   copy.position=[x+u,y+v,z]
   if(object.options.mapRoadId){
    copy.rotation=object.rotation;copy.options={...object.options}
    const face=snap&&facing(copy,scene.objects,{reach:0})
    if(face)applyFacing(copy,face)
    else delete copy.options.mapRoadId
   }
   if(!Rules.check(scene.objects,null,copy))break
  }
  if(obstacle(Rules.check(scene.objects,null,copy)))return
  change(()=>{updateHeight(copy);scene.objects.push(copy);G.settle(scene.objects,null,copy);selected=copy.instanceId});inspect()
  if(copy.options.buildingType||model)revealBuilding(selected)
 }
}
function styles(local=false){
 const map=mapTools.selected()
 $('inspector').classList.remove('mapInspector')
 if(!local&&tool!=='pointer')setTool('pointer')
 const object=mapTools.fitting()||map||obj()
 const code=map?mapTools.activeCode():object?.code
 const close=()=>{
  $('paint').setAttribute('aria-pressed','false')
  if(obj()||mapTools.selected())inspect()
  else $('inspector').hidden=true
 }
 $('paint').setAttribute('aria-pressed','true')
 window.drawInkPanel({
  node:$('inspector'),scene,object,local,checkpoint,render:()=>{render();saving.changed()},change,close,styles,
  code,title:code?esc(name(code)):'',closeIcon:icon('close')
 })
}
const snapStep=e=>snap&&!e.altKey?Number($('snapStep').value):0
// Fit to the rendered part under the pointer, even during pointer capture.
// A projected roof or mast can be metres from its ground-plane hit.
function mountHit(item,e){
 const hit=document.elementFromPoint(e.clientX,e.clientY)?.closest('#draw .unit')
 const part=hit&&parts.find(p=>p.instanceId===hit.atlasPart)
 const host=part?.options.mount?parts.find(p=>p.instanceId===part.options.mount.id):part
 if(Mount.accepts(item.code,host))return host
 if(Avenue.accessory(host?.code)&&Mount.accepts(item.code,obj(host.owner)))return obj(host.owner)
 if(host?.ground>=5)return
 // A stripe, an existing tactile tile or a crossing can cover the surface
 // that supports it. Never reach through the roof of a building or shelter.
 if(Mount.surface(item.code)||item.code.startsWith('traffic_control.marking.')){
  const seen=new Set()
  for(const node of document.elementsFromPoint(e.clientX,e.clientY)){
   const id=node.closest('#draw .unit')?.atlasPart
   if(!id||seen.has(id))continue
   seen.add(id)
   const candidate=parts.find(p=>p.instanceId===id)
   if(!candidate||candidate.ground>=5)break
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
function snapMount(item,e,guide){
 const host=mountHit(item,e),code=item.code,options={...item.options}
 delete options.mount
 delete options.liftMm
 const point=plane(e,host?.position[2])
 const m=Mount.contact(code,host,point,scene.view,scene.objects,item.rotation)
 const pose=m&&Mount.pose(code,m,host,m.end&&obj(m.end),options)
 if(pose)options.mount=m
 if(guide){
  $('snapGuide').innerHTML=pose&&Mount.walk(code)?Modules.outline({...item,options,...pose},project,scene.view,scale):''
  Align.show(pose?{ids:[host.owner,m.end],partId:m.id.includes('/')?m.id:null}:null,project,scene.view,scale)
  tip(pose?name(host.code)+' · '+name(code)+' 설치':Mount.instruction(code))
 }
 if(m&&!pose)return {...item,position:point,options,blockedMount:'선택한 곳에 설치할 공간이 부족해요.'}
 return {...item,position:point,options,...pose}
}
function mountIssue(entry){
 if(!Mount.label(entry.code))return
 if(!entry.options.mount)return {message:entry.blockedMount||Mount.instruction(entry.code)}
 const found=parts.find(p=>p.code===entry.code&&p.instanceId!==entry.instanceId&&
  p.position.every((n,i)=>Math.abs(n-entry.position[i])<1))
 if(found)return {existing:found.owner,message:'이미 설치돼 있어요. 누르면 기존 시설을 선택합니다.'}
}
const treeHint='가로수를 먼저 심고 나무를 눌러 설치하세요.'
const crossingHint='직선 차도에 맞춰 놓습니다. 길 방향으로 끌면 횡단 폭이 늘어납니다.'
const needsRoad='연속 차도를 먼저 그린 뒤 차도 위에 횡단보도를 놓으세요.'
function crossingRoadIssue(before,after){
 const [lost]=Snap.lostCrossings(before,after,true)
 if(lost)return {blockerId:lost.instanceId,crossing:true,message:'횡단보도가 직선 구간을 벗어나요. 횡단보도를 옮기거나 차도 위치를 바꿔 주세요.'}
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
 if(item.code!==R.crossing)return
 if(!Snap.hasRoad(objects))return {crossing:true,message:needsRoad}
 const fit=Snap.crossingFit(item,objects)
 if(!fit||fit.rotation%180!==item.rotation%180||fit.options.roadWidthMm!==(item.options.roadWidthMm||7200)||
   !fit.position.every((n,i)=>Math.abs(n-item.position[i])<.01))
  return {crossing:true,message:'횡단보도 전체가 들어가는 직선 차도 위에 놓으세요.'}
 const other=Snap.signalConflict(item,objects,before)
 if(other)return signalIssue(other)
}
function treePartAt(item,point,event,guide,targets){
 // A visible branch may project far from the trunk. On a narrow touch
 // target also accept a small miss at the base, independently of grid snap.
 const hit=document.elementFromPoint(event.clientX,event.clientY)?.closest('#draw .unit')
 const target=hit&&obj(hit.dataset.id)
 const reach=Math.min(750,(event.pointerType==='touch'?14:6)/scale)
 const near=(!hit||hit.atlasPart&&parts.find(p=>p.instanceId===hit.atlasPart)?.ground<5)
  &&Avenue.installation({...item,position:point},targets,reach)
 const tree=Avenue.isTree(target?.code)?target:near?.tree
 if(guide){
  $('snapGuide').replaceChildren()
  Align.show(tree?{ids:[tree.instanceId]}:null,project,scene.view,scale)
  tip(tree?name(tree.code)+'에 '+name(item.code)+' 설치':treeHint)
 }
 if(!tree)return {...item,position:point,blockedMount:treeHint}
 return {...item,position:[...tree.position],rotation:tree.rotation,options:{}}
}
function snapTo(item,point,event,guide=true,targets=scene.objects){
 if(Mount.label(item.code))return snapMount(item,event,guide)
 if(Avenue.accessory(item.code)&&(pick||aim?.duplicate))return treePartAt(item,point,event,guide,targets)
 const step=snapStep(event)
 const reach=clamp(24/scale,350,1500)
 const candidate={...item,position:point,options:{...item.options}}
 const face=step&&facing(candidate,targets,{reach,previous:item.rotation})
 if(face)applyFacing(candidate,face)
 else if(!item.options.directionLocked)delete candidate.options.mapRoadId
 const crossing=item.code===R.crossing
 let result=crossing
  ?Snap.crossingFit(candidate,targets,step,step?clamp(6/scale,80,300):0)||{position:point,rotation:item.rotation,options:item.options,label:Snap.hasRoad(targets)?crossingHint:needsRoad}
  :item.code===ramp
  ?Curb.snap(candidate,targets.concat(item),step,curbReach())||{position:point,rotation:item.rotation,options:item.options,label:curbHint}
  :Snap.resolve(candidate,targets,step,clamp(16/scale,150,1200))
 if(item.code!==ramp&&!crossing){
  const joint=step&&Modules.join(candidate,targets,clamp(16/scale,180,920))
  if(joint)Object.assign(result,joint)
  if(item.options.directionLocked&&result.rotation!==candidate.rotation)
   result=Snap.resolve(candidate,[],step)
  if(step&&item.options.buildingType&&!candidate.options.mapAngleDeg){
   const linked=Access.snap({...candidate,position:result.position},targets,reach)
   if(linked&&(!item.options.directionLocked||linked.rotation===candidate.rotation))Object.assign(result,linked)
  }
  if(step&&!result.label){
   const aligned=candidate.options.mapAngleDeg||Paths.supports(item.code)||face?.band||face?.position?null:Align.resolve(candidate,targets,step,clamp(7/scale,60,450))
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
 }
 const treeReach=clamp(18/scale,240,750)
 const basePart=step&&Avenue.bases(candidate,targets,treeReach)[0]
 if(basePart)result={...result,position:[...basePart.position],targetId:basePart.instanceId,label:'나무와 함께 배치'}
 const mount=step&&Avenue.installation(candidate,targets,treeReach)
 if(mount){
  result={...result,position:[...mount.tree.position],targetId:mount.tree.instanceId,
   label:mount.included?'이미 포함된 부품 · 나무 선택':'나무에 연결'}
 }
 const entry={...item,position:result.position,rotation:result.rotation,options:result.options}
 if(Avenue.isTree(item.code))entry.position=entry.position.map(Math.round)
 if(step&&pick===paving&&!entry.options.site&&!(entry.options.repeat>1)&&result.targetId)
  Joins.alignPaving(entry,G.context(targets).network,result.targetId)
 const s=updateHeight(entry)
 if(guide){
  if(pick&&hasAutoDirection(item)){
   lastFacing={rotation:entry.rotation,mapAngleDeg:entry.options.mapAngleDeg}
   if($('poseAngle'))$('poseAngle').textContent=(item.options.directionLocked?'배치 방향 ':step?'자동 ':'방향 ')+Bearing.angle(entry)+'°'
   if($('mapBearing')&&document.activeElement!==$('mapBearing'))$('mapBearing').value=Bearing.angle(entry)
  }
  $('snapGuide').innerHTML=Modules.outline(entry,project,scene.view,scale)
  Align.show(result,project,scene.view,scale)
  if(s&&$('supportInfo'))$('supportInfo').textContent=s.label+' · 바닥 '+s.z+' mm'
  const onGrid=step&&entry.position.slice(0,2).some(n=>n%step===0)
  const message=result.label||(s?s.label+' · 설치 '+entry.position[2]+' mm':onGrid?step+' mm 격자':'자유 배치')
  if(Modules.supports(item.code))tip(Modules.label(item.code,item.options.repeat)+' · '+(result.label||'끌어서 이어 놓기'))
  else tip(event.pointerType==='touch'?name(item.code)+' · '+message:message+' · '+entry.position[0]+', '+entry.position[1]+' mm')
 }
 return entry
}
function underPointer(e){
 const candidate=R.create(prospectiveId(),pick,0,0,turn,0,{...draft})
 if(Mount.label(pick))return snapMount(candidate,e,true)
 let point=plane(e)
 if(G.mounted(pick)){
  // Invert the projection on the surface under the pointer rather than a fixed Z plane.
  for(let i=0;i<4;i++){
   const z=surfaceAt(G.surface(scene.objects,point),point).z+(draft.liftMm||0)
   if(point[2]===z)break
   point=plane(e,z)
  }
 }
 return snapTo(candidate,point,e)
}
// Repeated taps on a fixture should reopen it. Floor brushes and building
// footprints have their own collision rules and drag behaviour.
function placementIssue(entry,copy=false){
 if(entry.code===ramp&&!Curb.valid(scene.objects,entry))return {message:curbHint}
 const invalid=crossingIssue(entry,scene.objects)||mountIssue(entry)
 if(!copy&&invalid?.crossing&&invalid.blockerId){
  const [l,t,r,b]=Rules.bounds(obj(invalid.blockerId)),[x,y]=entry.position
  if(x>=l&&x<=r&&y>=t&&y<=b)
   return {...invalid,existing:invalid.blockerId,message:'이미 횡단보도가 있어요. 누르면 기존 횡단보도를 선택합니다.'}
 }
 if(invalid)return invalid
 const {code,position:[x,y,z]}=entry
 if(code===R.crossing||code===ramp||entry.options.buildingType){
  const issue=Mount.surfaceIssue(scene.objects.concat(entry))
  if(issue)return issue
 }
 const mount=Avenue.installation(entry,scene.objects)
 if(Avenue.accessory(code)&&(entry.blockedMount||!mount||mount.tree.position[2]!==z))return {message:treeHint}
 if(mount?.included&&mount.tree.position[2]===z&&!entry.options.liftMm)return {existing:mount.tree.instanceId,message:'이미 나무에 포함돼 있습니다. 누르면 나무를 선택합니다.'}
 if(copy||G.mounted(code)&&!drawing(code)&&!Lots.choice(code)){
  for(const o of scene.objects){
   if(o.code!==code)continue
   const [a,b,h]=o.position
   const samePlant=(Avenue.isTree(code)||Avenue.accessory(code))&&Math.hypot(x-a,y-b)<=clamp(6/scale,50,400)
   if((samePlant||x===a&&y===b)&&(z===h||code==='transit.bus_stop.assembly'||code==='kit.metro'))
    return {existing:o.instanceId,blockerId:o.instanceId,message:copy?'같은 시설이 있습니다. 다른 위치를 고르세요.':'같은 위치에 있습니다. 누르면 기존 시설을 선택합니다.'}
   if(copy&&P.components(code)&&z===h){
    const [l,t,r,d]=Rules.bounds(o),[u,v,w,f]=Rules.bounds(entry)
    if(l<w&&r>u&&t<f&&d>v)return {blockerId:o.instanceId,message:'기존 조합과 겹칩니다. 조금 더 옆으로 옮기세요.'}
   }
  }
 }
 if(copy||entry.options.repeat>1){
  const occupied=Modules.conflict(entry,scene.objects)
  if(occupied)return occupied
 }
 return Rules.check(scene.objects,null,entry)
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
 G.settle(scene.objects,null,entry)
 return connectPlant(entry).instanceId
}
function addAt(entry){
 const issue=placementIssue(entry)
 if(obstacle(issue)){
  action.existing=issue.existing
  return false
 }
 const id=insert(entry)
 if(id!==entry.instanceId){
  action.last=obj(id)
  action.mode='attach'
 }else action.last=entry
 action.changed=true
 return true
}
function dragLot(e){
 const {start,origin}=action
 const wasDragged=action.dragged||Math.hypot(e.clientX-start[0],e.clientY-start[1])>6
 let candidate=origin,message=''
 if(wasDragged){
  action.dragged=true
  const step=snapStep(e)
  const end=Snap.gridPoint(plane(e,origin.position[2]),step)
  const reach=Math.min(450,step/2+10)
  const fitAt=(rotation,mapAngleDeg)=>{
   const entry={...origin,options:{...origin.options}}
   applyFacing(entry,{rotation,mapAngleDeg})
   return Lots.fit(action.corner,end,entry)
  }
  let fit=fitAt(turn,origin.options.directionLocked?origin.options.mapAngleDeg:0)
  let guide=null
  if(step){
   // Evaluate frontage from the centre of the drawn rectangle. Fit
   // dimensions again in the chosen local frame, including the court.
   const center=action.corner.map((n,i)=>(n+end[i])/2)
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
  Align.show(guide,project,scene.view,scale)
  candidate=fit.entry;message=fit.message
  updateHeight(candidate)
 }
 const issue=message?{message}:Rules.check(scene.objects,null,candidate)
 obstacle(issue)
 action.candidate=issue?null:candidate
 const o=candidate.options
 let guide=footprint(candidate,!!issue)
 if(!issue&&o.buildingType==='complex'){
  for(const block of window.AtlasBuildings.blocks(o)){
   const pos=Bearing.rot([block.x,block.y,0],Bearing.angle(candidate)).map((n,i)=>n+candidate.position[i])
   guide+=footprint({...candidate,position:pos,options:{...o,widthMm:block.w,depthMm:block.d,frontDepthMm:0}})
  }
 }
 $('snapGuide').innerHTML=guide
 tip((message?Lots.size(o):Lots.summary(o))+(issue?' · 배치 불가':' · 놓으면 생성'))
}
function stopAim(){
 Align.clear()
 if(!aim)return
 const duplicate=aim.duplicate
 aim=null
 syncHistoryButtons()
 $('cancelMoveLabel').textContent='이동 취소'
 workspace.classList.remove('aiming')
 $('readout').hidden=true
 $('ghost').replaceChildren();$('snapGuide').replaceChildren()
 clearObstacle()
 tip(duplicate?'복제를 취소했습니다.':'이동을 취소했습니다.')
}
function finishPick(){
 const last=placed
 setTool('pointer')
 if(last){placed=last;showNext(last)}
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
 const message=crossMode==='scramble'?'스크램블 · 모든 코너 턱낮춤':
  crossMode?button.textContent+' 횡단':enabled?button.textContent:'기존 턱낮춤으로 복원'
 if(placing){tip(message+' · 놓을 곳을 누르세요.');return}
 if(state.node&&enabled&&(lower||crossMode==='scramble')){
  const arcs=junctionSelection(obj()).arcs.filter(c=>c.lowered&&(lower!=='corner'||Inter.sector(c)===state.local))
  if(arcs.length&&!scene.objects.some(o=>o.code===paving&&o.options.walkHeightMm!==0&&window.AtlasSideCorners.local(o,arcs).length)){
   tip(message+' · 이곳에 턱이 있는 보도를 깔면 자동으로 낮아져요.')
   return
  }
 }
 tip(message+' · 모서리를 누르면 한 곳만 바꿀 수 있어요.')
}
$('junctionTools').onclick=$('pickJunction').onclick=setJunction
function startSection(road){
 if(action||!road)return
 setTool('section')
 section=AtlasRoadSection.start(road,scene.objects)
 $('sectionTools').hidden=false
 propertiesHidden=true
 drawSection()
 tip('차도 위에서 끌어 구간을 정하고 − 또는 ＋로 폭을 바꾸세요.')
}
function drawSection(){
 const {widths,index,current,a,bEnd}=section
 $('sectionLength').textContent='길이 '+Number((Math.abs(a-bEnd)/1000).toFixed(2))+' m'
 $('sectionSize').textContent=widths[index]/1000+' m'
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
 const plan=Rules.splitWidth(scene.objects,road,a,bEnd,widths[index],[freshId(),freshId()])
 if(obstacle(plan.message?plan:null))return
 if(obstacle(crossingRoadIssue(scene.objects,plan.objects)))return
 setTool('pointer')
 change(()=>{scene.objects=plan.objects;selected=plan.selected})
 inspect()
 tip('선택한 구간의 폭을 '+widths[index]/1000+' m로 바꿨어요. 실행 취소로 원래 길을 복원할 수 있어요.')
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
  const control=$(item.code===paving?'walkWidth':'roadWidth')
  control.focus({preventScroll:true})
  control.scrollIntoView({block:'nearest'})
  if(item.code===paving)control.select()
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
 aim={map:true,duplicate}
 workspace.classList.add('aiming')
 $('cancelMoveLabel').textContent=duplicate?'복제 취소':'이동 취소'
 syncHistoryButtons()
 tip((duplicate?'복사본을 놓을':'옮길')+' 위치를 누르세요. Esc로 취소합니다.')
}
$('moveHere').onclick=()=>{
 if(mapTools.selected()){aimMap(false);return}
 if(action||!obj())return
 peek.clear();clearObstacle()
 aim=linked(obj(),scene.objects)
 workspace.classList.add('aiming')
 syncHistoryButtons()
 tip(compactTools()?'옮길 위치를 누르세요.':'놓을 곳을 클릭하세요. Esc 또는 우클릭으로 취소합니다.')
}
$('cancelMove').onclick=stopAim
function aimAt(e,commit){
 if(aim.map){
  const op=mapTools.aim(plane(e),snapStep(e),aim.duplicate)
  if(commit&&op){stopAim();mapTools.edit(op)}
  return
 }
 const {origin,targets,ids,duplicate}=aim
 let entry=snapTo(origin,plane(e,origin.position[2]),e,true,targets)
 if(entry&&!Mount.label(origin.code)&&G.mounted(origin.code)&&entry.position[2]!==origin.position[2])
  entry=snapTo(origin,plane(e,entry.position[2]),e,true,targets)
 if(!aim.entry||!samePose(aim.entry,entry)){
  aim.entry=entry
  aim.plan=aim.group?Paver.copyGroup(aim.group,scene.objects,origin,entry):
   duplicate?placementIssue(entry,true)||{changes:[entry]}:planEdit(scene.objects,origin,entry,ids)
 }
 const plan=aim.plan
 if(obstacle(plan.message?plan:null)){
  $('ghost').replaceChildren();$('snapGuide').innerHTML=footprint(entry,true)
  readout(e,'다른 곳을 선택하세요',true)
  return
 }
 if(commit){
  const group=aim.group
  stopAim()
  if(group)change(()=>{
   for(const tile of plan.changes){
    tile.instanceId=freshId()
    scene.objects.push(tile)
   }
   selected=plan.changes[0].instanceId
   G.settleMany(scene.objects,plan.changes)
  })
  else if(duplicate)change(()=>{selected=insert(entry)})
  else if(!samePose(entry,origin))change(()=>{
   applyPlan(plan)
   selected=connectPlant(obj()).instanceId
  })
  inspect();mark()
  tip(duplicate?'복사본을 놓았습니다.':'이동했습니다. 실행 취소로 되돌릴 수 있습니다.')
 }else{
  if(aim.preview!==plan||!$('ghost').firstChild){
   $('ghost').innerHTML=compose(arrange(plan.changes,scene.view,false,targets))
   aim.preview=plan
  }
  readout(e,plan.changes.length>1?plan.changes.length+'개 함께 이동':duplicate?'클릭하여 복제':'클릭하여 놓기')
 }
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
function nudge(dir,large){
 const item=obj()
 if(!item||piece||mapTools.selected()||section)return false
 const stepMm=(snap?Number($('snapStep').value):100)*(large?10:1)
 const [dx,dy]=planStep(dir,item.position[2]||0)
 const {origin,ids}=linked(item,scene.objects)
 const next={...clone(item),position:[item.position[0]+dx*stepMm,item.position[1]+dy*stepMm,item.position[2]]}
 updateHeight(next)
 const plan=planEdit(scene.objects,origin,next,ids)
 if(obstacle(plan.message?plan:null))return true
 const now=performance.now()
 const burst=nudgeBurst?.id===selected&&now-nudgeBurst.time<1200
 if(!burst)nudgeBurst={id:selected,before:snapshot()}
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
 tip('방향키로 '+stepMm/10+' cm씩 옮겼습니다 · Shift를 누르면 10배 · 실행 취소 한 번으로 되돌립니다.')
 return true
}
function rotateOnce(){
 if(aim||action||piece)return
 if(mapTools.selected()){mapTools.edit({type:'rotate',degrees:90});return}
 if(pick){
  if(draft.site)return
  $('rotate')?.click()
  if(hoverPoint)canvas.onpointermove(hoverPoint)
  return
 }
 const item=obj()
 if(!item)return
 if($('turnObject').hidden)return
 const next={...item,options:{...item.options},rotation:(item.rotation+90)%360,position:[...item.position]}
 if(hasAutoDirection(next))fixDirection(next.options)
 updateHeight(next)
 if(applyEdit(item,next))tip(selectionHint(next))
 inspect()
}
$('turnObject').onclick=e=>{if(!e.detail||mapTools.selected())rotateOnce()}
$('turnObject').onpointerdown=e=>{
 if(e.button!==0||!obj()||action)return
 e.preventDefault()
 clearObstacle();peek.clear()
 const old=unpack(snapshot()),b=canvas.getBoundingClientRect()
 const [x,y]=project(obj().position,scene.view)
 const pivot=[b.left+offset[0]+x*scale,b.top+offset[1]+y*scale]
 const angle=Math.atan2(e.clientY-pivot[1],e.clientX-pivot[0])
 action={mode:'turn',start:[e.clientX,e.clientY],old,pointer:e.pointerId,...linked(obj(),old.objects),angle,pivot}
 canvas.setPointerCapture(e.pointerId)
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
 }else next.rotation=(origin.rotation+steps*90+360)%360
 if(Bearing.angle(next)!==Bearing.angle(origin)&&hasAutoDirection(next))fixDirection(next.options)
 updateHeight(next)
 previewEdit(next,e,'회전 '+Bearing.angle(next)+'°')
 if(!click){
  const [x,y]=project(origin.position,scene.view)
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
  obstacle({message:pads.length?'장면의 배치 한도를 초과합니다.':'분리할 자동 턱낮춤이 없습니다.'})
  return false
 }
 item.options={...item.options,lowering:'off'}
 const tiles=pads.map(p=>p.tile)
 scene.objects.push(...tiles)
 G.settleMany(scene.objects,[item,...tiles])
 selected=(pads.find(p=>p.side===preferred)||pads[0]).tile.instanceId
 piece=null
 return true
}
function splitPaving(item){
 const count=item.options.repeat,step=Modules.step(item.code)
 if(scene.objects.length+count-1>3000){obstacle({message:'장면의 배치 한도를 초과합니다.'});return}
 const tiles=Array.from({length:count},(_,i)=>{
  const shift=Bearing.rot([(i-(count-1)/2)*step,0],Bearing.angle(item))
  return {...item,instanceId:i?freshId():item.instanceId,position:item.position.map((v,j)=>v+shift[j]),options:{...item.options,repeat:1}}
 })
 const next=scene.objects.slice()
 next.splice(next.indexOf(item),1,...tiles)
 if(obstacle(Mount.splitSupport(next,item,tiles)))return
 change(()=>{
  scene.objects=next
  G.settleMany(scene.objects,[item,...tiles])
 })
 inspect()
 tip((groundNames[item.code]||name(item.code))+' '+count+'칸을 각각 선택할 수 있습니다.')
}
$('splitGround').onclick=()=>{
 const item=obj()
 if(!item||action)return
 if(item.options.pavingGroup){
  const group=Assembly.pavingGroup(scene.objects,item)
  change(()=>{for(const tile of group)delete tile.options.pavingGroup})
  inspect()
  tip(item.options.site?'대지 바닥을 줄마다 옮길 수 있어요.':'보도를 한 칸씩 옮길 수 있어요.')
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
  tip(children.length+'개로 분리했습니다. 각각 옮기거나 실행 취소로 다시 묶을 수 있습니다.')
  return
 }
 if(item.code===paving||Modules.supports(item.code)&&item.options.repeat>1){splitPaving(item);return}
 if(item.code!==R.crossing)return
 const old=unpack(snapshot())
 if(!detachRamps(item,piece?.side))return
 checkpoint(old);render();inspect()
 tip('턱낮춤을 분리했습니다. 각 경사와 횡단보도를 따로 옮길 수 있습니다.')
}
function removePart(){
 if(!piece)return
 const {kind,i,side}=piece,item=obj()
 if(item.code===R.crossing){
  const old=unpack(snapshot())
  if(!detachRamps(item,side))return
  const tile=obj()
  scene.objects=scene.objects.filter(o=>o!==tile)
  G.settle(scene.objects,tile,null)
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
  tip('이 부분을 숨겼습니다. 표시 버튼이나 실행 취소로 복원할 수 있습니다.')
 }else tip('모서리 보도는 주황 손잡이를 내려 평면으로 만들 수 있습니다.')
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
 if(action)readout(e,'배치 불가',true)
 return null
}
function lowerPreview(e,begin=false){
 const p=plane(e),step=snapStep(e),widthMm=draft.widthMm||1800
 const dragged=action&&Math.hypot(e.clientX-action.start[0],e.clientY-action.start[1])>4
 const start=dragged&&action.anchor
 // The canvas captures the pointer during a drag. Keep the same physical
 // walking surface for the preview and release, including touch taps.
 const host=obj(document.elementFromPoint(e.clientX,e.clientY)?.closest('#draw .unit')?.dataset.id??null)
 if(!start&&host?.code===ramp)return invalidCurb(e,{message:'이미 낮춘 구간입니다.'})
 const insideReach=host?.code===paving&&!host.options.site?(host.options.walkWidthMm??3000)/2+240:0
 const hit=Curb.hit(curbState??=Curb.prepare(scene.objects),p,curbReach(),step,start,{includeOccupied:true,insideReach})
 if(hit?.occupied)return invalidCurb(e,{message:'이미 낮춘 구간입니다.'})
 if(begin)action.anchor=hit
 const cut=Curb.plan(start||hit,hit,widthMm)
 if(!cut)return invalidCurb(e,{message:start?'같은 턱을 따라 끌어 주세요.':
  !curbState.edges.length&&!curbState.junctions.length?'차도 가장자리에 턱이 있는 보도를 먼저 깔아 주세요.':curbHint})
 const parts=cut.parts||[]
 const entries=parts.map(({entry},i)=>({...entry,instanceId:'preview-'+i}))
 const removed=new Set(parts.flatMap(p=>p.replace))
 const issue=entries.map(o=>Rules.check(scene.objects,null,o)).find(Boolean)||
  (cut.after?Mount.surfaceIssue(scene.objects,[cut.after]):
   Mount.surfaceIssue(scene.objects.filter(o=>!removed.has(o)).concat(entries)))
 if(issue||scene.objects.length+entries.length-removed.size>3000){
  return invalidCurb(e,issue||{message:'한 장면에는 물체를 3,000개까지 놓을 수 있습니다.'})
 }
 clearObstacle()
 $('ghost').innerHTML=entries.length?compose(arrange(entries,scene.view)):''
 // A junction owns dozens of signals and tiles. Highlight just the
 // selected return, so the other three corners remain readable.
 Align.show({ids:cut.after?[]:cut.ids,lines:cut.paths.filter(line=>line.length===2)},project,scene.view,scale)
 $('snapGuide').innerHTML='<g data-curb="valid" fill="none" stroke-linecap="round" stroke-linejoin="round">'+cut.paths.map(path=>{
  const d='M'+path.map(q=>project(q,scene.view).join(' ')).join('L')
  return '<path d="'+d+'" stroke="'+(cut.after?'#ff4799':'white')+'" stroke-width="'+8/scale+'"/><path d="'+d+'" stroke="#07896c" stroke-width="'+5/scale+'"/>'
 }).join('')+'</g>'
 const message='턱낮춤 '+Number((cut.length/1000).toFixed(2))+' m'
 tip(message+' · '+(action?'놓으면 적용 · Esc 취소':'클릭 또는 경계를 따라 끌기'))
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
    G.settleMany(scene.objects,changed)
   }
  })
  tip('턱낮춤 '+Number((cut.length/1000).toFixed(2))+' m 적용 · 다른 구간을 계속 그릴 수 있습니다.')
 }else tip('변경하지 않았어요. 다른 구간의 파란색 턱을 눌러 주세요.')
 endGesture()
}
function mapSiteBrush(e){
 return pick===paving&&draft.site&&scene.mapShapes?.length&&!e.altKey
}
function previewMapSite(e,state,end,finish=false){
 const S=AtlasMapSites
 const result=S.plan(scene.mapShapes,state,draft.walkHeightMm??150,end,finish)
 $('ghost').replaceChildren()
 Align.clear()
 const {shape,issue}=result
 $('snapGuide').innerHTML=shape?S.guide(shape,scene.view,project,scale):''
 const label=issue||(result.index!=null?'기존 대지 선택':shape.seed?'안쪽 대지 채우기':'대지 바닥')+
  ' · '+Number(shape.axisDeg.toFixed(1))+'° · 외곽 '+Math.round(S.area(shape)/1e6)+' m²'
 if(action)readout(e,label,!!issue)
 else tip(issue||label+' · 끌어서 범위 지정')
 return result
}
function sitePreview(e){
 const p=plane(e),stroke=action.stroke
 const {tiles,issue,box}=Paver.rectangle(stroke,p)
 obstacle(issue)
 const [l,t,r,b]=box,z=stroke.origin[2]+(draft.walkHeightMm??150)
 const w=r-l,d=b-t
 const corners=[[l,t],[r,t],[r,b],[l,b]].map(([x,y])=>project([x,y,z],scene.view))
 const color=issue?'#d42835':'#087964'
 $('snapGuide').innerHTML='<polygon data-site="preview" points="'+corners.map(q=>q.join(',')).join(' ')+'" stroke="'+color+'" fill="'+color+'" fill-opacity=".2" stroke-width="'+2/scale+'"/>'
 readout(e,'대지 '+w/1000+' × '+d/1000+' m'+(issue?' · 배치 불가':''),!!issue)
 return tiles
}
function finishSite(e){
 const tiles=sitePreview(e)
 if(tiles.length){
  change(()=>appendPaving(tiles,tiles.length>1?crypto.randomUUID():null))
  tip(scene.objects.some(Rules.isBuilding)?'대지 바닥을 깔았어요.':'대지 바닥을 깔았어요. 건물을 골라 올려 보세요.')
 }else if($('obstacle').hidden)tip('이곳에는 이미 대지 바닥이 깔려 있어요.')
 endGesture()
}
// Draw shared edges once. Only outside edges receive the selection stroke.
function pavingOverlay(tiles,mode){
 const edges=new Map(),cells=[]
 for(const o of tiles){
  const [l,t,r,b]=Rules.bounds(o),z=o.position[2]+(o.options.walkHeightMm??150)
  const p=[[l,t],[r,t],[r,b],[l,b]].map(([x,y])=>project([x,y,z],scene.view).join(','))
  cells.push('M'+p.join('L')+'Z')
  for(let i=0;i<4;i++){
   const a=p[i],b=p[(i+1)%4]
   const line=a<b?'M'+a+'L'+b:'M'+b+'L'+a
   if(edges.has(line))edges.delete(line)
   else edges.set(line,true)
  }
 }
 const color='#087964'
 return '<g data-paving="'+mode+'"><path d="'+cells.join('')+'" fill="'+color+'" fill-opacity=".13" stroke="'+color+'" stroke-opacity=".33" stroke-width="'+.7/scale+'"/>'+
  '<path d="'+[...edges.keys()].join('')+'" stroke="'+color+'" stroke-width="'+2/scale+'" fill="none"/></g>'
}
function previewArea(e){
 const s=action.stroke,p=plane(e,s.origin[2])
 const key=Paver.rangeKey(s,p)
 if(key!==action.rangeKey){
  action.rangeKey=key
  const result=action.range=Paver.area(s,p)
  const {issue,tiles,box:[l,t,r,b]}=result
  obstacle(issue)
  const h=s.origin[2]+(s.tile.options.walkHeightMm??150)
  const corners=[[l,t],[r,t],[r,b],[l,b]].map(([x,y])=>project([x,y,h],scene.view).join(','))
  const c=issue?'#d42835':'#087964'
  $('snapGuide').innerHTML=pavingOverlay(tiles,'range')+
   '<polygon data-paving-range="'+tiles.length+'" points="'+corners.join(' ')+'" stroke="'+c+'" stroke-dasharray="'+6/scale+' '+3/scale+'" fill="'+c+'" fill-opacity="'+(issue ? .18 : .035)+'" stroke-width="'+1.6/scale+'"/>'
 }
 const {cols,rows,tiles,issue}=action.range
 readout(e,cols+' × '+rows+'칸 · '+(issue?'배치 불가':tiles.length?tiles.length+'칸 채우기':'이미 놓인 칸'),!!issue)
}
function appendPaving(tiles,group){
 const {version,sha256}=A.items[paving]
 for(const tile of tiles){
  Object.assign(tile,{instanceId:freshId(),version,sha256})
  if(group)tile.options.pavingGroup=group
  scene.objects.push(tile)
 }
 G.settleMany(scene.objects,tiles)
}
function commitPaving(tiles){
 if(tiles.length){
  appendPaving(tiles)
  action.created.push(...tiles)
  action.changed=true
  action.count+=tiles.length
 }
}
// A line follows the full pointer path. An area is computed from the last
// endpoint and is committed only on release, even if the pointer doubles back.
function paintPath(events){
 const stroke=action.stroke,newTiles=[],changes=[]
 let issue
 for(const e of events){
  const point=e===null?stroke.origin:plane(e,stroke.origin[2])
  const result=Paver.extend(stroke,point)
  issue=result.issue
  newTiles.push(...result.tiles)
  if(result.changes)changes.push(...result.changes)
 }
 if(changes.length){
  action.changed=true
  action.count+=changes.filter(o=>o.code===paving).length
  applyPlan({changes})
 }
 commitPaving(newTiles)
 if(changes.length||newTiles.length)render()
 obstacle(issue)
 const e=events[events.length-1]
 if(e)readout(e,issue?'여기까지 배치':stroke.gap?'틈 메우기 · '+action.count+'칸':action.count?'보도블록 '+action.count+'칸':'이미 놓인 칸',!!issue)
}
// Collect every input sample, but rebuild the joined surface only once per
// frame. Each preview is computed against the scene at pointerdown, so a
// shortened or cancelled stroke cannot destroy an old road or its ID.
const Roads=window.AtlasRoadStroke,Joins=window.AtlasRoadJoins
const joinName={bend:'코너',tee:'삼거리',cross:'사거리'}
function roadInfo(id){
 const joins=G.context(scene.objects).network.byId.get(id)?.info||[]
 return joins.map(({kind,radius,target})=>joinName[kind]+' '+radius/1000+' m'+
  (kind==='bend'?' · 스케치':radius<target?' · '+target/1000+' m 미만, 반경 검토 필요':'')).join(' / ')
}
// Preview whole fixed-size modules. A single gesture owns a single history
// entry, even when a very long stroke is stored as several strips.
function startModules(e){
 const seed=underPointer(e),objects=action.old.objects
 if(Paths.supports(seed.code)&&!seed.options.mount){
  action.mode='invalid'
  obstacle(mountIssue(seed))
  $('snapGuide').innerHTML=footprint(seed,true)
  return
 }
 Object.assign(action,{
  mode:'modules',seed,origin:plane(e,seed.position[2]),path:[],ids:[],
  stroke:Paths.supports(seed.code)?Paths.start(objects,seed):null,
  layout:G.mounted(seed.code)?G.context(objects):null
 })
 workspace.classList.add('manipulating')
 Align.clear()
 paintModules(e)
}
function paintModules(e){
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
 }else result=Rows.plan(old.objects,seed,destination(e),layout)
 const {items,existing}=result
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
 scene.objects=old.objects.concat(items)
 render()
 const tail=items.at(-1)||seed
 $('snapGuide').innerHTML=Modules.outline(tail,project,scene.view,scale)
 obstacle(issue)
 const text=issue?'겹침 또는 경계 확인':existing?'기존 칸':Modules.label(seed.code,count)
 readout(e,text,!!issue)
}
function finishModules(e){
 paintModules(e)
 const {changed,items,count,existing,moved,seed,old}=action
 if(changed){
  if(seed.code.startsWith('curb.')){
   scene.objects=scene.objects.map(o=>G.mounted(o.code)?{...o,position:[...o.position]}:o)
   G.settleMany(scene.objects,items)
  }
  checkpoint(old)
  render()
  tip(Modules.label(seed.code,count)+' 배치 · 계속 그리거나 배치를 끝내세요.')
 }else if(!moved&&existing){
  setTool('pointer');selected=existing;inspect()
  tip(selectionHint(obj()))
 }
 endGesture()
}
function startRoad(e){
 const first=underPointer(e)
 first.instanceId=freshId()
 action.mode='road'
 const id=e.target.closest('.unit')?.dataset.id
 if(id&&obj(id)?.code==='road.straight')action.existing=id
 action.stroke=Roads.start(first,action.old.objects,snap&&!e.altKey)
 action.path=[]
 action.roadIds=[first.instanceId]
 workspace.classList.add('manipulating')
 Align.clear()
 $('snapGuide').replaceChildren()
 paintRoad(e)
}
function paintRoad(e){
 const {stroke,old,path,roadIds}=action
 for(const sample of path.splice(0))Roads.extend(stroke,plane(sample,stroke.first.position[2]))
 const {roads,remove}=Roads.plan(stroke)
 const key=JSON.stringify([roads,remove])
 if(key===action.planKey)return
 action.planKey=key
 const replaced=new Set(remove)
 const proposal=old.objects.filter(o=>!replaced.has(o.instanceId))
 const retainedCount=proposal.length
 const {version,sha256}=A.items['road.straight']
 let issue=retainedCount+roads.length>3000?{message:'한 장면에는 물체를 3,000개까지 놓을 수 있습니다.'}:null
 for(const [i,r] of roads.entries()){
  if(issue)break
  if(!r.instanceId)r.instanceId=roadIds[i]??=freshId()
  Object.assign(r,{version,sha256})
  // Include previous legs of this stroke so a tight U cannot overlap
  // itself. The next pointer sample rechecks the whole path from scratch.
  issue=Rules.check(proposal,old.objects.find(o=>o.instanceId===r.instanceId),r,{stroke:true})
  if(issue?.blockerId&&roads.slice(0,i).some(o=>o.instanceId===issue.blockerId))
   issue.message='되돌아온 차도가 앞 구간과 겹쳐요. 모퉁이까지 되짚고 간격을 더 벌려 주세요.'
  proposal.push(r)
 }
 action.removed=old.objects.filter(o=>replaced.has(o.instanceId))
 // Check visibility against the complete path after replacing old legs.
 if(!issue&&roads.length)issue=Rules.pavingLoss(old.objects,proposal)||crossingRoadIssue(old.objects,proposal)||Mount.surfaceIssue(proposal,[],action.removed,roads)
 action.roadIssue=issue
 action.changed=!issue&&roads.length>0
 action.last=action.changed?roads.at(-1):null
 action.roads=roads
 scene.objects=action.changed?proposal:old.objects
 if(action.changed){
  Inter.rebind(old.objects,scene.objects,action.removed)
  action.roads=scene.objects.slice(retainedCount)
 }
 render()
 $('snapGuide').innerHTML=issue?roads.map(r=>footprint(r,true)).join(''):''
 if(obstacle(issue)){readout(e,'놓으면 취소돼요',true);return}
 const length=roads.reduce((n,r)=>n+(r.options.lengthMm||7200*(r.options.repeat||1)),0)
 const info=action.last&&roadInfo(action.last.instanceId)
 readout(e,!roads.length?'기존 도로':info||'차도 '+Number((length/1000).toFixed(2))+' m'+(remove.length?' · 연결':''),!!info?.includes('검토'))
}
function finishRoad(e){
 if(Math.hypot(e.clientX-action.start[0],e.clientY-action.start[1])>4){
  action.moved=true
  action.path.push(e)
  paintRoad(e)
 }
 if(action.existing&&(!action.moved||!action.roads.length)){
  // A tap on an existing street selects it. A drag from the very same
  // point is still a road stroke, including the start of a new branch.
  scene.objects=action.old.objects
  setTool('pointer')
  selected=action.existing
  junctionRef=pickIntersection(e,obj())
  render();inspect()
  tip(action.moved?'이미 그린 구간을 선택했어요. 폭이나 길이를 바꿀 수 있어요.':selectionHint(obj()))
 }else if(action.roadIssue){
  tip('차도를 추가하지 않았어요. 위치를 바꿔 다시 끌어 보세요.')
 }else if(action.changed){
  // Only now update mounted objects. Preserve the original undo snapshot.
  scene.objects=scene.objects.map(o=>G.mounted(o.code)?{...o,position:[...o.position]}:o)
  Mount.rebindRoads(scene.objects,action.removed,action.roads)
  G.settleMany(scene.objects,action.removed.concat(action.roads))
  checkpoint(action.old)
  if(action.moved){
   const id=action.last.instanceId
   setTool('pointer')
   selected=id
   const [x,y]=plane(e,obj().position[2])
   const distance=n=>Math.hypot(x-n.x,y-n.y)
   const node=G.context(scene.objects).network.nodes.filter(n=>n.ids.includes(id)).sort((a,b)=>distance(a)-distance(b))[0]
   if(node)junctionRef={ids:node.ids,corner:null,target:id}
   tip(scene.objects.some(o=>o.code===paving&&!o.options.site)?selectionHint(obj()):'차도를 그렸어요. 파란 손잡이로 폭을 바꾸거나 보도를 이어서 깔아 보세요.')
  }else tip('놓은 차도를 다시 누르면 폭을 조절할 수 있어요.')
  render()
  inspect()
 }
 endGesture()
}
function startPainting(e){
 const first=underPointer(e)
 action.mode='pave'
 action.path=[]
 action.count=0
 action.created=[]
 action.stroke=Paver.start(action.old.objects,first,snapStep(e)?plane(e,first.position[2]):null)
 if(snap&&!e.altKey&&!first.options.site)action.stroke.corners=G.context(action.old.objects).network.corners
 tip(action.stroke.gap?'틈을 따라 끌어 메우기 · Esc 취소':pavingTip())
 const id=e.target.closest('.unit')?.dataset.id
 if(id&&obj(id)?.code===paving)action.existing=id
 $('ghost').replaceChildren();$('snapGuide').replaceChildren()
 workspace.classList.add('manipulating')
 if(first.options.site){
  action.mode='site'
  tip('맞은편 모서리까지 끌어 대지 채우기 · Esc 취소')
  sitePreview(e)
 }else if(paveArea&&!action.stroke.gap){
  action.area=true
  previewArea(e)
 }else paintPath([null])
}
// Road and paving strokes start on entry. Fixtures preview until the mouse is
// released, so dragging a card across the scene won't paint a row of copies.
// Touch swipes in the palette still scroll the list.
let palettePress=null
$('tiles').addEventListener('pointerdown',e=>{
 const card=e.target.closest('button'),site=card?.dataset.brush==='site'
 const code=site?paving:card?.dataset.code
 if(!code||e.button!==0||action||e.pointerType==='touch')return
 const stroke=code==='road.straight'||code===paving&&(site||!scene.mapShapes?.length||!snap)
 if(!stroke&&code!==paving&&(!G.mounted(code)&&!Mount.label(code)&&code!==R.crossing||Lots.choice(code)))return
 e.preventDefault()
 card.focus({preventScroll:true})
 palettePress={pointer:e.pointerId,code,site,stroke}
})
window.addEventListener('pointermove',e=>{
 if(palettePress?.pointer!==e.pointerId||palettePress.entered||!e.buttons)return
 if(!canvas.contains(e.target)&&!$('startHere').contains(e.target))return
 const {code,site,stroke}=palettePress
 if(pick!==code||!!draft.site!==site)setTool('place',code,site?'site':null)
 if(stroke){
  palettePress=null
  canvas.onpointerdown(e)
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
 if(e.type==='pointercancel'||!canvas.contains(e.target)){setTool('pointer');return}
 const fit=mapFit(e)
 if(fit){mapTools.placePart(fit,plane(e));return}
 const entry=underPointer(e)
 setTool('pointer')
 const issue=placementIssue(entry)||Modules.conflict(entry,scene.objects)
 if(issue?.existing)selected=issue.existing
 else if(obstacle(issue))return
 else change(()=>{selected=insert(entry)})
 inspect();mark();tip(selectionHint(obj()))
}
for(const type of ['pointerup','pointercancel'])window.addEventListener(type,dropTile,true)
// A full crossing always needs a host. For standalone strips and paving
// snap-off and Alt keep ordinary catalogue placement available.
function mapFit(e){
 if(!scene.mapShapes?.length||draft.site||pick!==R.crossing&&(!snapStep(e)||pick!==paving&&pick!==zebra))return
 const target=document.elementFromPoint(e.clientX,e.clientY)
 const native=target?.closest('.unit')?.dataset.id
 if(native&&G.base.includes(obj(native)?.code)&&!obj(native).options.site)return
 const walk=pick===paving&&!draft.site&&target?.closest('[data-map-walk]')?.dataset
 if(walk){
  const index=Number(walk.walkIndex),key=walk.mapWalk
  return {index,key,value:scene.mapShapes[index].walks[key]}
 }
 return AtlasMapFittings.find(scene.mapShapes,plane(e),pick,draft,Math.min(650,5/scale))
}
function showFit(fit){
 $('ghost').replaceChildren()
 Align.clear()
 clearObstacle()
 const guide=$('snapGuide')
 if(!fit){guide.replaceChildren();tip('놓을 길을 선택하세요.');return}
 guide.innerHTML=AtlasMapFittings.preview(scene,fit)
 tip(fit.issue||(pick===paving?AtlasMapFittings.sideName(fit.key)+' 보도블록 · 길의 굽이와 차도 폭에 맞춤':fit.adjusted?'교차로에서 가까운 진입부에 맞춤':pick===R.crossing?'횡단보도 세트 · 길 방향과 폭에 맞춤':'횡단보도 단품 · 길 방향과 폭에 맞춤'))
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
  tip('단지 편집을 적용했습니다. 동과 시설은 단지와 함께 움직여요.')
 })
}
$('editCompound').onclick=editCompound
// Pointer capture retargets the double-click to the canvas. Use the object
// selected by the second press, even when the SVG contains nested <use>s.
canvas.ondblclick=()=>{if(tool==='pointer'&&!orbit.active())editCompound()}
canvas.onpointerdown=e=>{
 // Dismissing a floating menu on the map must not also place a card.
 if(e.button===2||action||!$('secondary').hidden||!$('paletteDirections').hidden||!$('lightPanel').hidden)return
 if(animationFrame){cancelAnimationFrame(animationFrame);animationFrame=0;pendingMove=null}
 if(aim){if(e.button===0)aimAt(e,true);return}
 clearObstacle()
 if(e.button===0&&tool==='place'&&mapSiteBrush(e)){
  const state=AtlasMapSites.trace(scene,plane(e))
  action={mode:'mapSite',state,pointer:e.pointerId,start:[e.clientX,e.clientY],old:scene}
  canvas.setPointerCapture(e.pointerId)
  workspace.classList.add('manipulating')
  previewMapSite(e,state)
  return
 }
 const fit=e.button===0&&tool==='place'&&mapFit(e)
 if(fit){
  action={mode:'mapFit',pointer:e.pointerId,start:[e.clientX,e.clientY],old:scene}
  canvas.setPointerCapture(e.pointerId)
  workspace.classList.add('manipulating')
  showFit(fit)
  return
 }
 const selecting=tool==='pointer'&&!section&&e.button===0
 // Chrome can retarget a touch on a map vertex or street to a nearby car.
 // Prefer the visible geometry at the contact, retaining native resize grips.
 const precise=selecting&&e.pointerType==='touch'&&scene.mapShapes?.length&&!e.target.closest('[data-grip]')
  ?document.elementFromPoint(e.clientX,e.clientY):null
 const target=precise?.closest('.unit,.mapUnit')||e.target.closest('.unit,.mapUnit')
 const id=peek.behind(e,target?.dataset.id)
 const hit=selecting&&mapTools.hit(e,id,precise)
 if(hit){
  if(!mapTools.owns(hit))setTool('pointer')
  action={mode:'map',pointer:e.pointerId,start:[e.clientX,e.clientY],old:scene,
   drag:mapTools.start(hit,plane(e,hit.z),e)}
  workspace.classList.add('manipulating')
  canvas.setPointerCapture(e.pointerId)
  return
 }
 mapTools.clear()
 const handle=e.target.closest('[data-grip]')
 const mode=section?'section':tool==='pan'||e.button===1?'pan':pick?(draft.buildingType?'lot':'place'):handle?'resize':id?'move':'pan'
 peek.clear()
 action={mode,start:[e.clientX,e.clientY],old:unpack(snapshot()),offset:[...offset],pointer:e.pointerId,selection:{selected,piece,junctionRef,hint:$('hint').textContent}}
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
 if(mode==='move'){
  selected=id;piece=Pieces.hit(obj(),e.target)
  junctionRef=pickIntersection(e,obj())
 }
 if((mode==='resize'||mode==='move')&&piece){
   beginPart(e,handle)
 }else if(mode==='resize'){
   action.origin=clone(obj())
   action.side=Number(handle.dataset.side)
   action.info=resizeGrip(obj(),handle.dataset.grip,action.side)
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
   action.corner=Snap.gridPoint(plane(e,action.origin.position[2]),snapStep(e))
   dragLot(e)
 }else if(mode==='place'){
   $('ghost').replaceChildren()
   if(pick===ramp){
    action.mode='lower'
    workspace.classList.add('manipulating')
    lowerPreview(e,true)
   }else if(pick===paving&&!(draft.repeat>1))startPainting(e)
   else if(pick==='road.straight'&&!draft.directionLocked)startRoad(e)
   else if(Modules.supports(pick)&&!(draft.repeat>1))startModules(e)
   else if(addAt(underPointer(e))){
    if(P.dynamic(pick)&&!Avenue.isTree(pick)&&(!Mount.label(pick)||pick===zebra)){
     action.mode='run'
     action.origin=clone(action.last)
     action.info=spans(action.origin)[0]
    }
    render()
   }
 }else if(mode==='move'){
   Object.assign(action,linked(obj(),action.old.objects))
   action.world=plane(e,obj().position[2])
   if(snap&&obj().code===paving)action.bank=Paver.roadEdge(obj(),action.old.objects,action.world)
   inspect();mark()
   tip(selectionHint(obj()))
 }else{
   selected=null;piece=null;mark();$('inspector').hidden=true;$('paint').setAttribute('aria-pressed','false')
 }
}
let pendingMove,animationFrame=0,lastGhost=''
function flushMove(){
 animationFrame=0
 const e=pendingMove;pendingMove=null
 if(!e)return
 if(!action){
   if(aim){aimAt(e,false);return}
   peek.hover(e)
   if(pick){
    hoverPoint=e
    if(mapSiteBrush(e)){previewMapSite(e,AtlasMapSites.trace(scene,plane(e)));return}
    const fit=mapFit(e)
    if(fit){showFit(fit);return}
    if(pick===ramp){lowerPreview(e);return}
    const next=underPointer(e),brush=pick===paving&&!(draft.repeat>1)
    const stroke=brush&&Paver.start(scene.objects,next,snapStep(e)?plane(e,next.position[2]):null)
    const preview=stroke?.gap?.preview||stroke?.fitted||next,key=JSON.stringify([preview,scene.view])
    if(key!==lastGhost||!$('ghost').firstChild){
     $('ghost').innerHTML=compose(arrange([preview],scene.view,false,stroke?.gap?scene.objects.filter(o=>o.instanceId!==preview.instanceId):scene.objects));lastGhost=key
    }
    if(stroke?.gap){
     tip('보도 사이 틈 메우기 · 틈을 따라 끌어 보세요.')
     $('snapGuide').replaceChildren();Align.clear()
    }else if(brush&&!draft.site&&$('hint').textContent.startsWith('보도 사이 틈'))tip(pavingTip())
    const issue=brush?Paver.extend(stroke,stroke.origin).issue:placementIssue(next)
    const blocked=obstacle(issue)
    if(Avenue.accessory(pick)&&issue?.existing)$('ghost').replaceChildren()
    if((brush||pick===R.crossing||Mount.label(pick)||Avenue.accessory(pick)&&!issue?.existing)&&blocked){
     $('ghost').replaceChildren()
     $('snapGuide').innerHTML=footprint(next,true)
    }
    if(drawing(next.code))$('snapGuide').innerHTML=footprint(next,blocked)
    if(next.options.buildingType){
     $('snapGuide').innerHTML=footprint(next,blocked)
     tip(Lots.summary(next.options)+' · 클릭 배치 / 드래그 영역 맞춤')
    }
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
 const dx=e.clientX-action.start[0],dy=e.clientY-action.start[1]
 if(Math.hypot(dx,dy)>4)action.moved=true
 if(action.mode==='mapSite'){previewMapSite(e,action.state,action.moved?plane(e):null);return}
 if(action.mode==='mapFit'){showFit(mapFit(e));return}
 if(action.mode==='map'){
  mapTools.drag(action.drag,plane(e),snapStep(e),false,action.moved,e)
  return
 }
 if(action.mode==='piece'){
  dragPart(e,dx,dy)
  if(action.mode==='piece')return
 }
 if(action.mode==='section')dragSection(e)
 else if(action.mode==='lower')lowerPreview(e)
 else if(action.mode==='site')sitePreview(e)
 else if(action.mode==='road')paintRoad(e)
 else if(action.mode==='modules')paintModules(e)
 else if(action.mode==='pave')action.area?previewArea(e):paintPath(action.path.splice(0))
 else if(action.mode==='lot')dragLot(e)
 else if(action.mode==='resize'){
  if(!action.tapWalk||action.moved)resizeSelected(e)
 }
 else if(action.mode==='run'&&action.moved){
   workspace.classList.add('manipulating')
   resizeSelected(e,true)
 }else if(action.mode==='turn'){
   if(action.moved)turnDrag(e)
 }else if(action.mode==='pan'){
   offset=[action.offset[0]+dx,action.offset[1]+dy];setTransform()
 }else if(action.mode==='move'&&action.moved){
   const {origin,targets}=action
   const p=plane(e,origin.position[2]),point=origin.position.map((v,i)=>i===2?v:v+p[i]-action.world[i])
   if(action.bank&&dragPavingEdge(e,p))return
   if(G.mounted(origin.code)&&!Mount.label(origin.code)){
    const first=snapTo(origin,point,e,false,targets)
    if(first.position[2]!==origin.position[2]){
     const level=plane(e,first.position[2])
     for(let i=0;i<2;i++)point[i]=origin.position[i]+level[i]-action.world[i]
    }
   }
   const entry=Math.hypot(dx,dy)<2?clone(origin):snapTo(origin,point,e,true,targets)
   if(origin.code===R.crossing){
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
   previewEdit(entry,e,action.ids.size>1?action.ids.size+'개 함께 이동':name(entry.code)+' 이동')
 }else if(action.mode==='place'){
   if(!action.last||Mount.label(pick))return
   const last=action.last,[a,b,z]=last.position,[x,y]=plane(e,z)
   const axis=Math.abs(x-a)>=Math.abs(y-b)?0:1
   const delta=axis?y-b:x-a
   const step=Math.max(300,Snap.size(last)[axis])
   const count=Math.min(30,Math.floor(Math.abs(delta)/step))
   for(let i=1;i<=count;i++){
    const d=i*Math.sign(delta)*step
    const next=R.create(prospectiveId(),pick,0,0,last.rotation,z,{...last.options})
    const placed=snapTo(next,axis?[a,b+d,z]:[a+d,b,z],e)
    if(Math.abs(placed.position[axis]-action.last.position[axis])<step*.5)break
    if(!addAt(placed))break
   }
   if(count)render()
 }
}
canvas.onpointermove=e=>{
 if(action&&action.pointer!==e.pointerId)return
 if(action?.mode==='pave'&&!action.area||action?.mode==='road'||(action?.mode==='modules'&&action.stroke)){
  // A captured stroke can leave the drawing and come back before release.
  // Never replay off-canvas samples as extra tiles or bends.
  const samples=e.getCoalescedEvents?.()
  if(samples?.length){
   for(const sample of samples)if(onDrawingSurface(sample))action.path.push(sample)
  }else if(onDrawingSurface(e))action.path.push(e)
 }
 if(!action&&!aim&&!pick&&(!peek.enabled()||e.pointerType==='touch'))return
 pendingMove=e
 if(!animationFrame)animationFrame=requestAnimationFrame(flushMove)
}
function endGesture(cancelled=false){
 const save=action.saveOnRelease&&!cancelled
 Align.clear()
 workspace.classList.remove('manipulating')
 $('readout').hidden=true
 $('snapGuide').replaceChildren()
 action=null
 mark()
 if(save)$('save').click()
}
function onDrawingSurface(e){
 // Captured events target the canvas even above tools or outside the window.
 return canvas.contains(document.elementFromPoint(e.clientX,e.clientY))
}
function cancelPending(message='진행 중인 작업을 취소했어요. 다시 그리거나 옮길 수 있어요.'){
 if(action){
  canvas.onpointercancel()
  tip(message)
  return true
 }
 if(aim){stopAim();return true}
 return false
}
function canContinueGesture(e){
 if(action.mode==='pan'||onDrawingSurface(e))return true
 // A single click on the rotation control is itself a valid turn.
 if(action.mode==='turn'&&$('turnObject').contains(document.elementFromPoint(e.clientX,e.clientY)))return true
 // Vertical handles reach their min/max even when the mouse overshoots
 // the top or bottom of the window. They never place a new object.
 return action.mode==='resize'&&action.info.axis===2&&e.pointerType==='mouse'&&
  (e.clientY<0||e.clientY>=innerHeight)&&e.clientX>=0&&e.clientX<innerWidth
}
canvas.onpointerup=e=>{
 if(!action||action.pointer!==e.pointerId)return
 if(!canContinueGesture(e)){
  cancelPending('도면 밖에서 놓아 취소했어요. 도면 안에서 손을 떼세요.')
  return
 }
 if(animationFrame){cancelAnimationFrame(animationFrame);flushMove()}
 if(action.mode==='mapSite'){
  const moved=action.moved||Math.hypot(e.clientX-action.start[0],e.clientY-action.start[1])>4
  const plan=previewMapSite(e,action.state,moved?plane(e):null,true)
  endGesture()
  mapTools.placeSite(plan)
  return
 }
 if(action.mode==='mapFit'){
  const fit=mapFit(e),pos=plane(e)
  endGesture()
  if(fit)mapTools.placePart(fit,pos)
  else tip('길에서 벗어나 취소했습니다.')
  return
 }
 if(action.mode==='map'){
  const moved=action.moved||Math.hypot(e.clientX-action.start[0],e.clientY-action.start[1])>4
  mapTools.drag(action.drag,plane(e),snapStep(e),true,moved,e)
  endGesture()
  return
 }
 // A fast lift can arrive at a different coordinate from the final move
 // sample. Validate the actual drop before accepting the preview.
 const [lastX,lastY]=action.lastPoint||action.start
 if(['move','resize','run','piece'].includes(action.mode)&&(lastX!==e.clientX||lastY!==e.clientY||
   action.bank&&action.moved&&action.bankAlt!==e.altKey||
   (action.mode==='resize'||action.mode==='piece')&&action.moved&&action.resizeAlt!==e.altKey)){
  pendingMove=e
  flushMove()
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
 if(action.mode==='modules'){finishModules(e);return}
 if(action.mode==='lower'){finishLower(e);return}
 // A tap on the rotation handle computes its first preview on release.
 if(action.mode==='turn'&&!action.moved)turnDrag(e,true)
 if(action.invalidRamp||action.invalidCrossing||action.invalidEdit){
  // Never commit the last valid intermediate frame after a missed drop.
  const issue=action.invalidCrossing||action.invalidEdit||{message:curbHint}
  canvas.onpointercancel()
  tip('변경 취소 · '+issue.message)
  obstacle(issue)
  return
 }
 if(action.mode==='site'){finishSite(e);return}
 if(action.mode==='pave'){
  if(action.area){
   previewArea(e)
   const {tiles,issue,rows,cols}=action.range
   if(!issue){
    // A one-cell-wide vertical strip should shorten along its length.
    if(cols===1&&rows>1&&action.stroke.pitch.every(n=>n===3000)){
     for(const tile of tiles)if(tile.rotation%180===0)tile.rotation+=90
    }
    commitPaving(tiles)
   }
  }else if(action.moved||Math.hypot(e.clientX-action.start[0],e.clientY-action.start[1])>4)paintPath([e])
  if(action.changed){
   if(action.created.length>1){
    const group=crypto.randomUUID()
    for(const tile of action.created)tile.options.pavingGroup=group
   }
   checkpoint(action.old)
   if(action.created.length>1&&!e.shiftKey){
    const id=action.created[0].instanceId
    setTool('pointer');selected=id;propertiesHidden=true;inspect()
   }
   render()
   tip(action.stroke.gap?'보도 사이 틈을 메웠습니다.':selected?'보도 '+action.count+'칸을 선택했어요. 끌어서 옮기거나 손잡이로 크기를 바꾸세요.':'계속 깔거나 완료를 누르세요.')
  }else if(!action.moved&&action.existing){
   setTool('pointer');selected=action.existing;junctionRef=pickIntersection(e,obj());inspect()
   tip(selectionHint(obj()))
  }
  endGesture()
  return
 }
 if(action.mode==='place'&&!action.changed&&action.existing&&!action.moved){
  setTool('pointer');selected=action.existing;junctionRef=pickIntersection(e,obj());inspect()
  tip('같은 위치에 있는 '+name(obj().code)+' 선택 · 끌어서 이동')
  endGesture();return
 }
 if(action.mode==='lot'){
   dragLot(e)
   if(action.candidate&&addAt(action.candidate)){
    checkpoint(action.old)
    const placed=action.last
    const selectLot=action.dragged||placed.options.buildingType==='complex'&&!e.shiftKey
    if(selectLot){setTool('pointer');selected=placed.instanceId}
    render()
    if(selectLot){inspect();revealBuilding(selected)}
    else if(window.AtlasBuildings.height(placed.options)*scale>canvas.clientHeight*.48)revealBuilding(placed.instanceId)
    tip(selectLot?selectionHint(placed):Lots.summary(placed.options)+' · 배치했습니다.')
   }
 }else if(action.changed){
   if(action.mode==='move'&&obj())selected=connectPlant(obj()).instanceId
   checkpoint(action.old)
   const placedJunction=pick===R.junction&&['place','run'].includes(action.mode)
   if(placedJunction||action.mode==='attach'||(action.mode==='run'&&action.moved)||(action.mode==='place'&&P.components(pick))){
    setTool('pointer');selected=action.last.instanceId
   }
   render(placedJunction&&scene.objects.length===1)
   if(action.mode!=='place'||drawing(pick)||selected)inspect()
   if(selected){
    if(obj().options.buildingType||drawing(obj().code))revealBuilding(selected)
    tip(piece?Pieces.geometry(obj(),piece).hint:selectionHint(obj()))
   }
 }else{
   if(action.affected)inspect()
   if(action.mode==='resize'&&action.moved&&obj()){
    const {shape,info,origin}=action
    const measure=shape&&info.key==='repeat'
     ?shape.cols+' × '+shape.rows.length+'칸 · 길이 '+shape.cols*3+' m'+(shape.cols===1?' · 최소':'')
     :H.label(origin,info)
    tip('크기 유지 · '+measure)
   }
 }
 endGesture()
}
canvas.onpointercancel=()=>{
 $('ghost').replaceChildren();$('snapGuide').replaceChildren();Align.clear()
 pendingMove=null
 if(action){
  const {pointer,old}=action
  if(action.mode==='map')mapTools.clear()
  if(section&&action.rangeBefore)Object.assign(section,action.rangeBefore)
  if(canvas.hasPointerCapture(pointer))canvas.releasePointerCapture(pointer)
  if(action.parent){selected=action.parent.id;piece=action.parent.piece}
  if(action.shape)selected=action.selection.selected
  scene=old
  endGesture(true);render();inspect()
 }
 stopAim();clearObstacle();peek.clear()
}
// A release in another window may never reach this tab. Never let a stale
// stroke resume or block the next click after capture or focus was lost.
canvas.addEventListener('lostpointercapture',e=>{
 if(action?.pointer===e.pointerId&&!canvas.hasPointerCapture(e.pointerId))cancelPending()
})
function interruptStroke(){
 palettePress=null
 if(action)cancelPending('드래그가 중단되어 취소했어요. 다시 시도해 주세요.')
}
window.addEventListener('blur',interruptStroke)
document.addEventListener('visibilitychange',()=>{if(document.hidden)interruptStroke()})
window.addEventListener('resize',interruptStroke)
window.AtlasTouchView.attach(canvas,{
 cancel(){
  orbit.interrupt()
  const previous=action?.selection
  if(previous)({selected,piece,junctionRef}=previous)
  canvas.onpointercancel()
  tip(previous?.hint||'두 손가락으로 화면을 확대하거나 이동할 수 있어요.')
 },
 get(){return {scale,base,offset}},
 set(next,position){scale=next;offset=position;setTransform();mark()},
 defer(){return !!aim},
 discard:stopAim,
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
  if(e.pointerType!=='touch')clearObstacle()
  Align.clear();pendingMove=null;$('readout').hidden=true;$('ghost').replaceChildren();$('snapGuide').replaceChildren()
 }
}
canvas.oncontextmenu=e=>{
 e.preventDefault()
 if(orbit.consumeMenu(e))return
 if(aim){stopAim();return}
 if(action){canvas.onpointercancel();return}
 const unit=e.target.closest('.unit'),id=unit?.dataset.id
 // A parked bicycle may still belong to a rack kit. Open the owner's
 // properties in that case so a right-click never removes the whole rack.
 if(id&&Daylight.hasVehicleLights(parts.find(p=>p.instanceId===unit.atlasPart)?.code)){
  setTool('pointer')
  selected=id;propertiesHidden=false
  inspect();mark()
  $('inspector').scrollTop=0
  tip(selectionHint(obj()))
  return
 }
 if(pick){setTool('pointer');return}
 if(id&&e.target.closest('[data-ground="scramble"]')){
  const ref=pickIntersection(e,obj(id))
  const state=CurbPanel.context(obj(id),null,ref,G.context(scene.objects).network)
  if(state?.node?.scramble){
   const host=obj(state.node.ids[0])
   if(applyEdit(host,Inter.edit(host,state.node,[],false,'standard'))){
    inspect();tip('스크램블을 해제하고 기존 턱낮춤을 복원했습니다.')
   }
  }
  return
 }
 if(id){
  const local=Pieces.hit(obj(id),e.target)
  if(local){selected=id;piece=local;removePart();inspect();mark()}
  else remove(id)
 }
}
canvas.addEventListener('wheel',e=>{
 e.preventDefault();if(action||orbit.active())return
 const r=canvas.getBoundingClientRect()
 zoom(Math.exp(-e.deltaY*.0015),e.clientX-r.left,e.clientY-r.top)
},{passive:false})
function download(blob,filename){
 const link=document.createElement('a')
 link.href=URL.createObjectURL(blob);link.download=filename
 document.body.append(link);link.click();link.remove()
 setTimeout(()=>URL.revokeObjectURL(link.href),10000)
}
function gridSettings(){
 return {stepMm:Number($('snapStep').value),snap,visible:$('gridBtn').getAttribute('aria-pressed')==='true'}
}
function documentData(){
 const output=clone(scene)
 // Earlier editors understand the four presets and ignore the fine angle.
 if(scene.view%90!==45){
  output.viewOffsetDeg=scene.view%90-45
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
async function saveImage(png){
 Align.clear()
 peek.clear()
 if(!parts.length){tip('빈 장면에 에셋을 먼저 배치하세요.');return}
 const [x,y,w,h]=currentBox,margin=Math.max(w,h)*.035
 const box=[x-margin,y-margin,w+2*margin,h+2*margin]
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
  tip('장면에 쓰인 그림을 불러오는 중입니다. 잠시 후 다시 저장하세요.')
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
  copy.innerHTML='<use href="#'+id+'"/>'
  return copy.outerHTML
 }).join(''):draw.innerHTML
 const background=lighting?'<rect x="'+box[0]+'" y="'+box[1]+'" width="'+box[2]+'" height="'+box[3]+'" fill="'+lighting.c.sky+'"/>':''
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
 const svg='<svg xmlns="http://www.w3.org/2000/svg" width="'+width+'" height="'+height+'" viewBox="'+box.join(' ')+'"><defs>'+
   (lighting?.gradients||'')+Daylight.bake(library,lighting)+'</defs>'+background+Daylight.bake(body,lighting)+credit+'</svg>'
 const blob=new Blob([svg],{type:'image/svg+xml;charset=utf-8'})
 if(!png){download(blob,'urban-atlas.svg');return}
 const img=new Image(),buffer=document.createElement('canvas')
 buffer.width=width;buffer.height=height
 const url=URL.createObjectURL(blob)
 try{
  img.src=url;await img.decode()
  buffer.getContext('2d').drawImage(img,0,0)
  buffer.toBlob(data=>{if(data)download(data,'urban-atlas.png');else tip('이미지 저장 실패')})
 }catch(err){tip('PNG 생성에 실패했습니다. SVG로 저장해 주세요.')}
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
 before.streetFrame=streetView.switchTo(streetFrame)
 shelfOffsets.clear();resetFilters();lastView=null;$('tiles').scrollTo(0,0)
 // The controls own the live grid. Don't carry a file's original settings
 // into a later blank scene after the user has changed them.
 const {grid,...content}=next
 if(grid)applyGrid(grid)
 scene=content
 // Coalesce repeated blank clicks only. Two identical files still have
 // different save destinations and cannot share pending redo operations.
 if(!startup)remember(before,!work&&!before.work.title&&!before.work.meta&&!before.work.writer)
 render(true)
}
$('sceneFile').onchange=async e=>{
 const f=e.target.files[0];e.target.value=''
 if(!f)return
 try{
   window.AtlasScene.checkFile(f)
   const text=await f.text()
   if(/\.(osm|xml)$/i.test(f.name)){
    mapImport.open(window.AtlasMapData.parseXML(text),f.name)
    return
   }
   const input=JSON.parse(text)
   if(/\.facility\.json$/i.test(f.name)||input?.format===window.AtlasFacility.format){
    editDrawing(null,null,{},window.AtlasFacility.parse(text))
    return
   }
   if(Array.isArray(input?.elements)||input?.type==='FeatureCollection'||input?.type==='Feature'||/\.geojson$/i.test(f.name)){
    mapImport.open(window.AtlasMapData.parse(input),f.name)
    return
   }
   const next=window.AtlasScene.decode(input)
   replaceScene(next,saving.project(f.name.replace(/\.json$/i,'')))
   tip('작업본을 열었습니다. 편집해도 원본 파일은 유지됩니다.')
 }catch(err){tip(err instanceof SyntaxError?'장면 JSON을 확인하세요.':err.message)}
}
function editDrawing(code=null,object=null,options={},file=null){
 const initial=code?{...drawing(code),...options}:file
 const direction=code?turn:0
 Drawing.open(model=>applyDrawing(model,code,object,options,direction),download,initial,object?'선택한 물체에 적용':'내 도면에 등록 · 배치',keepOnDevice)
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
function keepOnDevice(model){
 let body
 try{body=JSON.stringify(Drawing.read(model))}catch{return}
 if([...approved.values()].some(m=>JSON.stringify(m)===body))return
 Library.put(model).then(entry=>{
  library.delete('library.'+entry.id)
  library=new Map([['library.'+entry.id,entry.model],...library])
  palette()
  return saving.facility(Library.fileName(entry.model),window.AtlasFacility.serialize(entry.model))
 }).catch(error=>{if(error?.message)tip(error.message)})
}
async function forgetLibrary(code){
 if(!library.has(code))return
 if(!window.confirm('‘'+name(code)+'’ 도면을 이 기기의 내 도면에서 삭제할까요? 이미 장면에 놓은 물체와 폴더의 파일은 그대로 남습니다.'))return
 try{
  await Library.remove(code.slice('library.'.length))
  library.delete(code)
  palette()
  tip('이 기기의 내 도면에서 삭제했습니다.')
 }catch{tip('내 도면을 삭제할 수 없습니다. 다른 탭에서 바뀌었는지 확인하세요.')}
}
// Drawing templates are immutable across the undo history. Editing one
// placement forks its template only if other objects still reference it.
function applyDrawing(model,code=null,object=null,options={},direction=0){
  if(!code){
   // Reopening the same facility, including from the public palette, reuses its
   // definition. Different geometry with the same name must remain independent.
   const body=JSON.stringify(model)
   const match=Object.entries(scene.drawings||{}).find(([,d])=>JSON.stringify(d)===body)
   if(match){
    setTool('place',match[0])
    return
   }
  }
  const shared=scene.objects.some(o=>o.code===code&&o!==object)
  let id=code
  if(!id||shared){
   if(Object.keys(scene.drawings||{}).length>=250)throw Error('도면 250개가 있습니다. 사용하지 않는 도면을 먼저 삭제하세요.')
   let n=1
   while(drawing('drawing.'+n))n++
   id='drawing.'+n
  }
  if(!object){
   setTool('pointer')
   resetFilters()
  }
  keepOnDevice(model)
  change(()=>{
   scene.drawings={...scene.drawings,[id]:model}
   if(object){
    object.code=id
    const previousWidth=object.options.widthMm
    Object.assign(object.options,Drawing.sizes(model))
    if(model.extend)Drawing.anchor(model,object,previousWidth)
    updateHeight(object)
   }
  })
  if(object){
   inspect();revealBuilding(object.instanceId)
   tip('선택한 물체에 도면을 적용했습니다.')
  }else{
   $('tiles').scrollTo(0,0)
   setTool('place',id)
   if(code){
    turn=direction
    if(options.liftMm!=null)draft.liftMm=options.liftMm
    inspect();refreshTile(id)
   }
   tip('장면에서 놓을 곳을 클릭하세요. 도면은 장면 JSON에 함께 저장됩니다.')
  }
}
$('newDrawing').onclick=()=>editDrawing()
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
 const label=(groundNames[host.code]||name(host.code))+'에 추가'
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
function searchChanged(){
 closeDetails()
 if(pick||aim)setTool('pointer')
 palette()
 $('tiles').scrollTo(0,0)
}
const shelfOffsets=new Map()
function showShelf(key){
 if(action)return
 const list=$('tiles')
 if(!detailShelf&&!$('query').value&&!$('motionFilter').value&&!collection&&!usedOnly)
  shelfOffsets.set(shelf,[list.scrollLeft,list.scrollTop])
 const offset=key!==shelf&&shelfOffsets.get(key)
 setTool('pointer')
 resetFilters()
 shelf=key
 searchChanged()
 if(offset)list.scrollTo(...offset)
 if(!scene.objects.length)$('startHere').hidden=true
 tip('목록에서 그림을 고른 뒤 놓을 곳을 누르세요.')
}
$('query').oninput=()=>{
 shelf='all'
 searchChanged()
}
$('query').onkeydown=e=>{
 if(e.key!=='Enter'||e.isComposing||e.keyCode===229||!$('query').value.trim())return
 const tile=$('tiles').querySelector('button')
 if(!tile)return
 e.preventDefault()
 if(pick!==tile.dataset.code)tile.click()
 canvas.focus({preventScroll:true})
}
$('clearSearch').onclick=()=>showShelf('all')
$('startRoad').onclick=()=>startChoice('road')
$('startWalk').onclick=()=>startChoice('walk')
$('startSite').onclick=()=>{showShelf('building');setTool('place',paving,'site')}
$('startKits').onclick=()=>showShelf('kits')
$('used').onclick=()=>{usedOnly=!usedOnly;searchChanged()}
for(const [id,type] of [['mine','drawing'],['communityFilter','community']])
 $(id).onclick=()=>{
  const next=collection===type?'':type
  resetFilters();collection=next;searchChanged()
 }
$('tiles').onclick=e=>{
 if(action)return
 const button=e.target.closest('button')
 if(!button)return
 if(button.dataset.variant==='complex'){
  if(draft.buildingType==='complex')setTool('pointer')
  else setTool('place','building.apartment','complex')
  return
 }
 if(button.dataset.brush==='site'){draft.site?setTool('pointer'):setTool('place',paving,'site');return}
 const c=button.dataset.code
 if(template(c)){
  try{applyDrawing(Drawing.read(template(c)))}catch(error){tip(error.message)}
 }else if(c)pick===c&&!draft.site&&!(draft.buildingType==='complex'&&shelf==='building')?setTool('pointer'):window.pickAsset(c)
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
$('pointer').onclick=()=>setTool('pointer')
$('pan').onclick=()=>setTool('pan')
$('undo').onclick=()=>restore(true);$('redo').onclick=()=>restore(false)
$('increase').onclick=()=>zoom(1.25);$('decrease').onclick=()=>zoom(.8)
$('zoomPct').onclick=()=>zoom(base/scale);$('fit').onclick=()=>{fit();mark()}
function pitchFor(value){
 const pitch=clamp(value,15,80)
 return scene.terrain&&pitch<Bearing.isoPitch?Bearing.isoPitch:pitch
}
function setView(angle,pitch=Bearing.pitch,rotating=false){
 pitch=pitchFor(pitch)
 if(action||scene.view===angle&&Bearing.pitch===pitch)return
 stopAim()
 // A zoomed view pivots about the same world point even on sloping terrain.
 const [x,y,w,h]=currentBox,cx=canvas.clientWidth/2,cy=canvas.clientHeight/2
 const centered=Math.hypot(cx-offset[0]-(x+w/2)*scale,cy-offset[1]-(y+h/2)*scale)<.01
 const overview=centered&&scale===base
 const focus=overview?null:unproject(cx,cy)
 if(pitch===Bearing.isoPitch)delete scene.pitchDeg
 else scene.pitchDeg=pitch
 Bearing.setPitch(pitch)
 if(focus){
  const [u,v]=project(focus,angle)
  offset=[cx-u*scale,cy-v*scale]
 }
 $('ghost').replaceChildren();$('snapGuide').replaceChildren()
 clearObstacle()
 scene.view=angle
 if(!overview)setTransform()
 render(overview,rotating)
 if(!rotating)saving.changed()
}
$('resetView').onclick=()=>{
 setView(45,Bearing.isoPitch)
 if($('resetView').hidden)$('chooseView').focus({preventScroll:true})
}
window.AtlasInterface.orbit(step=>setView(Bearing.normal(scene.view+step)))
P.init(setView,searchChanged)
const orbit=AtlasOrbit.attach(canvas,{
 get:()=>scene,mode:()=>tool==='orbit',toggle:()=>setTool(tool==='orbit'?'pointer':'orbit'),
 canStart:()=>!action&&!aim&&!section,
 apply:setView,
 begin(){
  if(animationFrame)cancelAnimationFrame(animationFrame)
  animationFrame=0;pendingMove=null
  peek.clear()
 },
 finish(revert){
  if(revert)setView(revert.view,revert.pitch,true)
  syncCamera()
  mark()
  if(lastView!==scene.view)palette()
  if(!revert)saving.changed()
 }
})
function setSnap(enabled){
 snap=enabled
 saving.changed()
 $('snap').setAttribute('aria-pressed',snap)
 setTransform()
 if(pick&&$('autoFace')){
  lastFacing=null
  inspect()
 }
}
$('snap').onclick=()=>{Align.clear();setSnap(!snap);tip(snap?'가까운 격자선이나 접합점에만 맞춥니다.':'자유롭게 이동합니다.')}
$('snapStep').onchange=()=>{
 setSnap(true);setTransform()
 tip($('snapStep').value+' mm 간격 · 가까운 도로와 보도는 경계에 맞춥니다.')
}
$('gridRect').style.display='none'
$('gridBtn').setAttribute('aria-pressed','false')
$('gridBtn').onclick=()=>{
 const r=$('gridRect')
 const visible=r.style.display==='none';r.style.display=visible?'':'none';$('gridBtn').setAttribute('aria-pressed',visible);setTransform();saving.changed()
}
$('paint').onclick=()=>{
 if($('paint').getAttribute('aria-pressed')==='true')$('exitInspect').click()
 else styles()
}
$('blank').onclick=()=>{
 const {drawings,relations,mapSource,openFreeMap,mapShapes,mapBounds,parkPlan,terrain,...settings}=scene
 if(saving.isExample)settings.environment={...Daylight.presets.day}
 replaceScene({...settings,sceneId:'SC-LOCAL',objects:[]})
}
$('reset').onclick=()=>replaceScene(example(),saving.example('서울 사거리'))
const mapTools=window.AtlasMapTools.attach({
 current:()=>scene,ready:()=>!action&&!aim,project,flatProject,scale:()=>scale,tip,readout,styles,aimMap,
 position:(i,grips,open)=>positionTools(parts.find(p=>p.mapIndex===i).box,grips,open),
 place:(p,axis)=>placeGrip(p,axis,[]),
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
  tip(name(obj().code)+' · '+issue+' · 위치나 도로 폭을 확인하세요.')
 },
 focus(index){
  roadView(false)
  const [x,y,w,h]=parts.find(p=>p.mapIndex===index).box
  const W=canvas.clientWidth,H=canvas.clientHeight
  scale=clamp(Math.min(W*.65/w,H*.52/h),base*.3,base*12)
  offset=[W/2-(x+w/2)*scale,H*.51-(y+h/2)*scale]
  setTransform()
 },
 commit:(shapes,bounds)=>{
  const before=scene.mapShapes
  const fitted=AtlasMapFittings.refit(shapes)
  const next=AtlasMapPresets.identify(AtlasMapSites.follow(before,fitted,scene.mapBounds),scene.objects)
  change(()=>{
   scene.mapShapes=next
   if(bounds)scene.mapBounds=bounds
   // Re-evaluate the same host only. Reshaping a nearby street must
   // neither capture another street's objects nor move a surveyed anchor.
   const hosts=new Map(next.map(s=>[s.assetId,s]))
   for(const item of scene.objects){
    const id=item.options.mapRoadId
    if(id&&!item.options.directionLocked){
     const host=hosts.get(id)
     const face=host&&AtlasMapOrient.orient(item,[host])
     if(face)applyFacing(item,face)
     else delete item.options.mapRoadId
    }
    if(item.options.mount||!G.mounted(item.code))continue
    const was=AtlasMapOrient.surface(before,item.position),now=AtlasMapOrient.surface(next,item.position)
    if((was?.z||0)===(now?.z||0)||item.position[2]!==((was?.z||0)+(item.options.liftMm||0)))continue
    updateHeight(item)
   }
   window.AtlasMounts.follow(scene.objects)
  })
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
 tip(parkPlan?'공원·지형 계획에서 녹지와 산책로를 편집하고 공원 유형을 확인하세요.':shapes?'길과 건물을 선택하고 손잡이로 크기를 조절하세요. 굽이와 윤곽은 점 편집에서 바꿔요.':'지도에서 가져왔습니다. 도로나 건물을 선택해 모양을 조절하세요.')
},()=>scene)
$('openParks').onclick=$('parkShortcut').onclick=()=>{
 if(action)return
 setTool('pointer')
 AtlasParkPanel.open(scene,download,(plan,terrain,additions)=>{
  if(scene.objects.length+additions.length>3000||Rules.partCount(scene.objects)+additions.length>10000)
   throw Error('장면 배치 한도에 맞춰 추가할 나무 수를 줄여 주세요.')
  for(const item of additions)updateHeight(item)
  change(()=>{
   if(plan)scene.parkPlan=plan
   else delete scene.parkPlan
   if(terrain)scene.terrain=terrain
   else delete scene.terrain
   scene.objects.push(...additions)
  },true)
  tip('공원·지형 계획을 적용했습니다.'+(additions.length?' 추가한 에셋은 하나씩 선택해 편집할 수 있어요.':''))
 })
}
$('openMap').onclick=$('startMap').onclick=()=>{if(!action)mapImport.open()}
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
$('jsonOut').onclick=()=>{download(new Blob([JSON.stringify(documentData(),null,2)],{type:'application/json'}),'urban-atlas.json');$('saveMenu').close()}
for(const type of ['png','svg'])$(type+'Out').onclick=()=>{$('saveMenu').close();saveImage(type==='png')}
document.querySelectorAll('button[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close())
document.addEventListener('keydown',e=>{
 if(e.defaultPrevented||e.isComposing||e.target.isContentEditable)return
 if(['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName)&&!e.target.closest('.drawingScale'))return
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
  if(aim)stopAim()
  else if(action)canvas.onpointercancel()
  else if(piece){piece=null;inspect();mark();tip(selectionHint(obj()))}
  else setTool('pointer')
  return
 }
 if(action||aim)return
 // Keyboard camera and selection controls apply when the drawing itself
 // has focus, never while a toolbar or palette button is focused.
 const onCanvas=e.target===canvas||e.target===document.body
 const arrow={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key]
 if(arrow&&onCanvas&&!e.ctrlKey&&!e.metaKey&&!e.altKey){
  e.preventDefault()
  if(!nudge(arrow,e.shiftKey)){
   const step=e.shiftKey?240:60
   offset=View.pan(offset,-arrow[0]*step,-arrow[1]*step)
   setTransform();mark()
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
  else tip('이 물체는 복제할 수 없습니다.')
  return
 }
 if(!e.ctrlKey&&!e.metaKey&&!e.altKey&&e.key.toLowerCase()==='r'&&!e.repeat){e.preventDefault();rotateOnce()}
 if(['Backspace','Delete'].includes(e.key)&&mapTools.selected()){e.preventDefault();mapTools.edit({type:'delete'})}
 if(['Backspace','Delete'].includes(e.key)&&selected){e.preventDefault();piece?removePart():remove(selected)}
})
const environment=window.AtlasLightPanel.attach({
 current:()=>scene,ready:()=>!action&&!aim,snapshot,preview:illuminate,
 finish(before){
  remember(before)
  syncHistoryButtons()
 }
})
const saving=window.AtlasSaving.attach({
 capture:()=>({data:documentData(),label:scene.objects.length?name(scene.objects[0].code)+' 작업본':'도시 작업본'}),
 ready:()=>!action,
 open(data,work,startup){
  replaceScene(data,work,startup)
  tip('이 브라우저에 저장한 작업을 열었습니다. 폴더에 저장하려면 저장 위치를 지정하세요.')
 }
})
window.AtlasDiagnostics?.connect(()=>({
 tool,pick,site:draft.site,selectedCode:obj()?.code,selection:selected,part:piece?.kind,
 turn,view:scene.view,zoom:Math.round(scale/base*100),objects:scene.objects.length,units:expectedUnits,
 offset:offset.map(Math.round),mode:action?.mode,aim:!!aim
}))
render(true);setTool('pointer')
saving.init()
loadLibrary()
if(window.location.hash==='#map'&&!window.history.state?.atlasDraft)mapImport.open()
let canvasSize=null
new ResizeObserver(()=>{
 const size=[canvas.clientWidth,canvas.clientHeight]
 if(!size[0]||!size[1])return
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
