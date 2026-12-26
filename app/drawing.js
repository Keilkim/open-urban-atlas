// The dialog in which a person makes an own building from a picture: one
// question at a time, with sensible answers filled in already. Only normalized
// geometry, colours and millimetres leave it. The pixels of a picture live in
// this page while it is open and nowhere else.
window.AtlasDrawing=(()=>{
'use strict'
const E=window.AtlasExtrude,B=window.AtlasBays,F=window.AtlasFacade,St=window.AtlasStraighten,Plots=window.AtlasFloorPlots
const Facility=window.AtlasFacility,Turn=window.AtlasTurntable,Photos=window.AtlasPhotos
const $=key=>document.getElementById('drawing'+key)
const dialog=$('Dialog')
const copy=value=>JSON.parse(JSON.stringify(value))
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
const {read,library,sizes,minSize,max,step,dimensions,axisKey}=Facility
const grid=n=>Math.round(n/step)*step
// Fields are in metres like everywhere else, a drawing is kept in millimetres.
const mm=n=>Math.round(+n*1000)
const metres=n=>(Math.round(n/100)/10).toString()
const rectangle=()=>[[0,0],[1,0],[1,1],[0,1]]
const kindOf=o=>o?.kind||'facility'
const names={building:'내 건물',facility:'내 시설물',space:'내 바닥'}
const nouns={building:'건물',facility:'시설물',space:'바닥'}

// --- the property panel of a placed drawing ---------------------------------
// Exact width edits keep the opposite end on its original world point,
// just like the one enabled drag handle on a directional placement.
function anchor(model,item,previousWidth){
 const sign=model.extend==='left'?-1:model.extend==='right'?1:0
 if(!sign||previousWidth===item.options.widthMm)return
 const delta=(window.AtlasBearing||window.Recipes).rot([sign*(item.options.widthMm-previousWidth)/2,0,0],item.rotation+(item.options.mapAngleDeg||0))
 item.position=item.position.map((v,i)=>v+delta[i])
}
function controls(model,options,about){
 const labels={widthMm:'폭',heightMm:'높이',depthMm:'깊이'}
 const fields=Object.keys(dimensions).map(key=>'<label class="row">'+labels[key]+' (m)'+
  '<input class="lotNumber drawingNumber" type="number" data-dimension="'+key+'" min="'+minSize(model,key)/1000+
  '" max="'+max/1000+'" step=".1" value="'+options[key]/1000+'"></label>').join('')
 const grows=E.bands(model).map(s=>(s.axis==='x'?'옆으로는 ':'위로는 ')+(s.repeatDetails?'창문이 늘어나요':'가운데가 늘어나요'))
 const note=[model.extend&&'폭은 '+Facility.faces[model.extend]+'으로만 늘어나요',...grows].filter(Boolean).join(' · ')||'10 cm씩 바뀌어요'
 return '<section class="lotForm"><details class="exactSize"><summary>세부 치수</summary>'+fields+'<small>'+note+'</small></details>'+
  waits(about,{...model,...options})+'<button class="wide" id="editDrawing">'+names[kindOf(model)]+' 고치기</button></section>'
}
function visible(o){
 if(!o.hideDetails)return o
 const view={...o,details:[]}
 if(o.kind==='space'&&o.faces?.top)view.faces={...o.faces,top:{...o.faces.top,details:[]}}
 return view
}

// --- what the dialog holds --------------------------------------------------
// `state` is everything a person decided and all that travels through the
// history. The picture stays beside it.
//  o        the drawing
//  corners  where the front is on the picture, null without one
//  fresh    still being made: its size is a guess and may be corrected
//  touched  answers given by hand, which no proposal may overwrite: size, floors,
//           depth, name, x, y, grow, light, plots, top
//  left     the drawing, corners and answers of every kind that was tried and left
//  example  one of ours to look at. It is worth keeping once it was changed.
let state=null,photo=null,front=null,at='photo',seeDrawing=false,siteMode=false,startKind=null
let commit,save,keep,leave,placeLabel='장면에 놓기',editing=false,job=0,seed=0,taken=[]
const undo=[],redo=[]
const model=()=>visible(state.o)
function warn(message=''){
 $('Error').hidden=!message
 $('Error').textContent=message
}
function remember(previous){
 if(!previous||JSON.stringify(previous)===JSON.stringify(state))return
 undo.push(previous)
 if(undo.length>100)undo.shift()
 redo.length=0
}
// The line under the picture speaks about the last edit, never about an older one.
function edit(fn){
 if(!state?.o||stage.busy)return
 const previous=copy(state)
 warn();fn(state.o);remember(previous);sync()
}
function restore(from,to){
 if(stage.busy||!from.length)return
 to.push(state)
 state=from.pop();warn();stage.leave()
 if(!steps().includes(at))at='size'
 sync()
}
$('Undo').onclick=()=>restore(undo,redo)
$('Redo').onclick=()=>restore(redo,undo)

// The last drawing of this tab, so closing the dialog or reloading the page
// does not cost anybody an evening. No picture and no key goes in there.
const draftKey='atlas.drawing.draft'
let lastDraft='',waiting='' // `waiting` was begun before the drawing in hand
try{lastDraft=sessionStorage.getItem(draftKey)||''}catch{}
// What was begun waits with its picture and its history, for as long as the page
// is open: after closing the dialog and while something new is made and placed.
const begun=[]
// Changes to a drawing that is there already wait as well, until they are applied.
// `subject` is the thing in the scene, `origin` what it was when the dialog opened.
const changesKey='atlas.drawing.changes',measures=Object.keys(dimensions)
let subject=null,origin=null,changes=new Map(),lastChanges=''
try{changes=new Map(JSON.parse(lastChanges=sessionStorage.getItem(changesKey)||'[]'))}catch{}
// They belong to that thing with that look. Its size may be pulled in the scene.
function whose(about=subject,o=origin){
 const look={...o}
 for(const key of measures)delete look[key]
 return about+JSON.stringify(look)
}
// The line above the button that takes them up again. The panel shows it for as
// long as they wait, also where a phone has no room for a sentence.
const waits=(about,o)=>changes.size&&changes.has(whose(about,o&&read(o)))?'<small id="drawingWaits">아직 적용하지 않은 변경이 있어요.</small>':''
const body=o=>{try{return JSON.stringify(read(o))}catch{return ''}}
const worthKeeping=()=>!!state?.o&&(origin?body(state.o)!==body(origin):state.fresh&&!state.example||undo.length>0)
function store(text){
 if(text===lastDraft)return
 lastDraft=text
 try{if(text)sessionStorage.setItem(draftKey,text);else sessionStorage.removeItem(draftKey)}catch{}
}
function storeChanges(more){
 if(more)changes.set(whose(),{sizes:measures.map(key=>origin?.[key]),...changes.get(whose()),...more})
 else changes.delete(whose())
 const text=JSON.stringify([...changes].map(([key,{sizes,text}])=>[key,{sizes,text}]))
 if(text===lastChanges)return
 lastChanges=text
 try{sessionStorage.setItem(changesKey,text)}catch{}
}
function saveDraft(){
 if(!state?.o||stage.busy)return
 try{
  const text=worthKeeping()?Facility.serialize(state.o):''
  if(subject)storeChanges(text&&{text})
  else store(text||waiting)
 }catch{/* Not a drawing yet. The last good one stays. */}
}
// The one that was begun before it is offered next.
function forgetDraft(){
 store(begun.pop()?.waiting||'');waiting=''
 showDraft()
}
function showDraft(){
 $('Draft').hidden=true
 if(!lastDraft&&!begun.length||state?.o||siteMode||editing)return
 const from=begun.at(-1)
 try{
  const o=from?from.state.o:Facility.parse(lastDraft)
  $('Resume').textContent='만들던 그림 이어서 하기 · '+o.nameKo
  $('Resume').onclick=()=>{if(from)resume(begun.pop());else{load(o,true);waiting='';go('size')}}
  $('Draft').hidden=false
 }catch{forgetDraft()}
}
// Puts aside what is in hand and says whether there was anything to keep.
function park(){
 const kept=worthKeeping(),session={state,photo,at,seeDrawing,waiting,undo:undo.slice(),redo:redo.slice()}
 if(kept&&subject)storeChanges({session})
 else if(kept)begun.push(session)
 state=photo=front=null;undo.length=redo.length=0
 return kept
}
function resume(from){
 ;({state,photo,seeDrawing,waiting}=from)
 undo.splice(0,undo.length,...from.undo);redo.splice(0,redo.length,...from.redo)
 go(from.at)
}
// Takes up the changes that wait for this thing. A size that they had left alone
// is the one it has in the scene now, also a few steps back.
function goOn(){
 const from=subject&&changes.get(whose())
 if(!from)return false
 const {sizes,text,session}=from
 try{
  // After a reload one step back leads to what stands in the scene.
  const now=copy(state)
  if(!session)load(Facility.parse(text),!origin)
  const next=session||{state,photo:null,at:siteMode?'plan':'size',seeDrawing:false,waiting,undo:origin?[now]:[],redo:[]}
  if(origin)for(const [i,key] of measures.entries())if(origin[key]!==sizes[i])for(const s of [next.state,...next.undo,...next.redo])if(s.o?.[key]===sizes[i]){
   s.o[key]=Math.max(origin[key],minSize(s.o,key))
   if(key==='heightMm'&&s.o.kind==='building')s.floors=B.floorsOf(s.o.heightMm)
  }
  storeChanges();resume(next)
 }catch{storeChanges();return false}
 return true
}
$('Forget').onclick=()=>{
 if(window.confirm('만들던 그림을 지울까요? 장면에 놓았거나 파일로 받은 것은 그대로 있어요.'))forgetDraft()
}

// --- from a picture to a drawing --------------------------------------------
async function thumbnail(file,limit=512){
 // Phones keep HEIC. Some browsers can read it, the others get a plain answer.
 const heic=/^image\/hei[cf]$/.test(file.type)||/\.hei[cf]$/i.test(file.name)
 if(!heic&&!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>20000000)
  throw Error('20 MB까지의 PNG, JPG, WebP 사진을 골라 주세요.')
 let image
 try{
  image=await createImageBitmap(file)
  const scale=Math.min(1,limit/Math.max(image.width,image.height)),canvas=document.createElement('canvas')
  canvas.width=Math.max(1,Math.round(image.width*scale));canvas.height=Math.max(1,Math.round(image.height*scale))
  const ctx=canvas.getContext('2d',{willReadFrequently:true})
  ctx.imageSmoothingQuality='high';ctx.drawImage(image,0,0,canvas.width,canvas.height)
  return canvas
 }catch{throw Error(heic?'아이폰의 HEIC 사진은 여기서 열 수 없어요. JPG로 바꿔서 골라 주세요.':'이 사진을 열 수 없어요. 다른 PNG, JPG, WebP 사진을 골라 주세요.')}
 finally{image?.close()}
}
function takePicture(canvas,kind=startKind,example=false){
 const {width,height}=canvas,pixels=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,width,height)
 const seen=F.look(pixels)
 if(!state?.o)waiting=lastDraft
 photo={canvas,width,height,pixels,seen,read:new Map()};front=null;seeDrawing=false
 slots.clear();undo.length=redo.length=0
 if(siteMode)kind='space'
 state={o:null,corners:place(kind==='space'),fresh:true,touched:{},...(example&&{example})}
 build(kind)
 warn();ai.close();go('photo')
}
// Where to look before anybody has moved a corner. A plan fills its picture,
// unless it lies on a white sheet or was cut out.
function place(space){
 const {paper,cut,corners}=photo.seen,sheet=paper&&F.luma(paper)>222&&Math.max(...paper)-Math.min(...paper)<24
 return space&&!sheet&&!cut?St.whole():corners
}
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b)
// What is between the corners, as a front or as a floor. A few answers are kept:
// a corner goes there and back, and undo asks for the old place again.
function reading(space,corners=state.corners){
 const key=(space?'floor':'front')+JSON.stringify(corners),known=photo.read
 if(!known.has(key))known.set(key,space?Plots.read(photo.pixels,corners):F.read(photo.pixels,{...photo.seen,corners}))
 if(known.size>6)known.delete(known.keys().next().value)
 return known.get(key)
}
// Whether the top is more than the colour of the roof that the front shows.
const topGiven=o=>!!o.faces?.top&&(o.faces.top.details.length>0||o.faces.top.color!==B.roof(o))
// One press on another kind and one back must not cost anything. What was set for
// a kind waits here. A front takes its lamps, its light and the photos of its
// sides along to the other kind of front, a floor has nothing in common with it.
const isSpace=kind=>kind==='space',latest=(left,space)=>Object.keys(left).filter(k=>isSpace(k)===space).map(k=>left[k]).at(-1)
function setAside(){
 const {o,corners,touched,floors}=state,now=kindOf(o),{[now]:_,...rest}=state.left||{}
 return state.left={...rest,[now]:copy({o,corners,touched,floors})}
}
function takeUp(kind){
 const now=state.o,left=setAside(),own=left[kind],near=latest(left,isSpace(kind)),space=isSpace(kindOf(now))
 const {name,...none}=state.touched,touched=near?{...near.touched}:{...none,light:false,plots:false}
 for(const key of ['size','depth','x','y','floors'])touched[key]=!!own?.touched[key]
 touched.grow=(own||near)?.touched.grow??touched.grow
 state.touched={...touched,name}
 state.floors=own?.floors
 if(space!==isSpace(kind)&&same(state.corners,place(space)))state.corners=place(isSpace(kind))
 if(!near)return {was:now,from:state.corners}
 const was={...copy(near.o),nameKo:now.nameKo}
 if(own){
  for(const key of ['widthMm','heightMm','depthMm','stretch','crossStretch'])if(own.o[key])was[key]=copy(own.o[key]);else delete was[key]
 }
 return {was,from:near.corners,again:!!own&&same(own.corners,state.corners)}
}
// Read what is between the corners and answer every question once. Answers a
// person has given stay. `from` are the corners of the drawing so far.
function build(kind,from=state.corners){
 let was=state.o,again=false
 const {drafted}=state,type=kind||(was?kindOf(was):B.guess(B.prepare(reading(false),{kind:'facility'}).model,reading(false).ratio)),isFloor=type==='space'
 delete state.drafted
 if(was&&type!==kindOf(was))({was,from,again}=takeUp(type))
 const {touched,floors:count}=state,wasFloor=was?.kind==='space',raw=reading(isFloor)
 let o
 if(isFloor)o=floor(raw)
 else{
  const made=B.prepare(raw,{kind:type,floors:touched.floors?state.floors:undefined})
  o=made.model;state.floors=(touched.floors||touched.size)&&count||made.floors
  if(type==='building'&&!o.details.some(d=>d.lit))o=B.light(o,'some',seed)
 }
 o.nameKo=touched.name?was.nameKo:usualName(type)
 state.o=o
 if(!was)return
 // From the drawing so far to the new one: the same spot of the picture.
 const still=same(from,state.corners),shift=p=>still?p:St.locate(state.corners,St.place(from,p))
 if(isFloor){
  if(!wasFloor)return
  for(const k of ['widthMm','depthMm'])if(touched.size||touched.depth)o[k]=was[k]
  o.heightMm=was.heightMm
  if(touched.plots){o.color=was.color;o.faces={top:{color:was.faces.top.color,details:was.faces.top.details.map(d=>moved(d,shift)).filter(solid)}}}
  return
 }
 // The sides come from photos of their own. The colour of a roof was only read
 // off the front, unless somebody gave or removed a picture of it.
 const given=touched.top&&!wasFloor,sides=Object.entries(was.faces||{}).filter(([side])=>side!=='top'||given)
 o.faces={...(!given&&o.faces),...Object.fromEntries(sides)}
 if(!Object.keys(o.faces).length)delete o.faces
 if(was.extend)o.extend=was.extend
 if(was.hideDetails)o.hideDetails=true
 if(touched.size)for(const k of ['widthMm','heightMm'])scale(k,was[k])
 if(touched.depth)o.depthMm=was.depthMm
 // A zone that was laid by hand stays where it was on the front.
 for(const axis of ['x','y'])if(touched[axis]||again){
  const old=E.bands(was).find(b=>b.axis===axis),size=o[axisKey(axis)]
  if(!old){setBand(axis,null);continue}
  if(again&&old.baseMm===size){setBand(axis,old);continue}
  const a=clamp(grid(old.startMm/old.baseMm*size),0,size-step),b=clamp(grid(old.endMm/old.baseMm*size),a+step,size)
  setBand(axis,{axis,startMm:a,endMm:b,baseMm:size,...(old.repeatDetails&&{repeatDetails:true})});bays(axis)
 }
 if(wasFloor)return
 if(touched.light&&!drafted)keepLight(was,reading(false,from),shift)
 if(was.lights){o.lights=copy(was.lights);if(was.lightSettings)o.lightSettings=copy(was.lightSettings);fitLights(shift)}
}
const moved=(d,shift)=>{
 const [x,y]=shift([d.x,d.y]),[r,b]=shift([d.x+d.w,d.y+d.h])
 return {...d,x:clamp(x,0,1),y:clamp(y,0,1),w:clamp(r,0,1)-clamp(x,0,1),h:clamp(b,0,1)-clamp(y,0,1)}
}
const solid=d=>d.w>.004&&d.h>.004
// A window that was switched by hand stays as it was, and one that was drawn by
// hand keeps its place in the picture.
function keepLight(was,read,shift){
 const o=state.o,box=d=>[d.x,d.y,d.w,d.h].join(),known=new Set(read.details.map(box))
 const old=B.openings(was).map(p=>moved(was.details[p.index],shift)),own=was.details.filter(d=>!known.has(box(d))).map(d=>moved(d,shift)).filter(solid)
 for(const p of B.openings(o)){
  const d=o.details[p.index],x=d.x+d.w/2,y=d.y+d.h/2,twin=old.find(q=>x>q.x&&x<q.x+q.w&&y>q.y&&y<q.y+q.h)
  if(!twin)continue
  if(twin.lit)d.lit=twin.lit
  else delete d.lit
 }
 o.details=[...o.details.slice(0,Facility.maxDetails-own.length),...own]
}
function freeName(kind){
 const word=names[kind]
 for(let n=1;;n++){const name=n>1?word+' '+n:word;if(!taken.includes(name))return name}
}
// The number it had as this kind already, also when another kind was tried since.
const usualName=kind=>{const old=state.left?.[kind]?.o.nameKo;return old?.replace(/ \d+$/,'')===names[kind]?old:freeName(kind)}
// A floor is seen from above. What the picture shows becomes plots on it.
function floor(raw){
 const list=raw.details.map(({x,y,w,h,color})=>({x,y,w,h,color}))
 const widthMm=clamp(grid(raw.ratio>=1?10000:10000*raw.ratio),step,max),depthMm=clamp(grid(raw.ratio>=1?10000/raw.ratio:10000),step,max)
 return {nameKo:'',kind:'space',profile:rectangle(),color:raw.color,details:[],faces:{top:{color:raw.color,details:list}},widthMm,heightMm:step,depthMm}
}
// The selected kind belongs to the person. Never infer it from a name or the
// dimensions of an older facility.
function assignKind(o,kind,fromFront=false){
 if(kind==='facility')delete o.kind
 else o.kind=kind
 if(kind!=='space')return
 if(fromFront){
  o.depthMm=o.heightMm
  o.heightMm=step
  delete o.stretch;delete o.crossStretch;delete o.extend
 }
 o.profile=rectangle()
 o.faces??={}
 o.faces.top??={color:o.color,details:o.details.slice(0,24).map(({x,y,w,h,color})=>({x,y,w,h,color}))}
 if(fromFront)o.details=[]
}
function setKind(kind){
 if(!state?.o||kind===kindOf(state.o))return
 edit(o=>{
  const fresh=names[kindOf(o)]===o.nameKo.replace(/ \d+$/,'')
  if(photo&&state.fresh&&!state.drafted)build(kind)
  else{
   const left=setAside(),back=isSpace(kind)!==isSpace(kindOf(o))&&latest(left,isSpace(kind))
   if(back){
    // A floor keeps no front. The one it was made of is still here.
    state.o=copy(back.o);state.o.nameKo=o.nameKo;state.touched={...back.touched,name:state.touched.name}
    o=state.o
   }
   assignKind(o,kind,!back&&isSpace(kind))
   if(kind==='building')state.floors=B.floorsOf(o.heightMm)
   if(fresh)o.nameKo=usualName(kind)
  }
 })
}
// The straightened front for the stage, only made again when a corner moved.
function flat(){
 if(!photo||!state?.corners)return null
 const key=JSON.stringify(state.corners)
 if(front?.key===key)return front.canvas
 const c=state.corners,W=photo.width,H=photo.height,upright=St.upright(c)
 const ratio=upright?(c[1][0]-c[0][0])*W/((c[3][1]-c[0][1])*H):St.aspect(c,W,H)
 const long=clamp(Math.max(Math.hypot((c[1][0]-c[0][0])*W,(c[1][1]-c[0][1])*H),Math.hypot((c[3][0]-c[0][0])*W,(c[3][1]-c[0][1])*H)),64,1100)
 const w=Math.max(8,Math.round(ratio>=1?long:long*ratio)),h=Math.max(8,Math.round(ratio>=1?long/ratio:long)),canvas=document.createElement('canvas')
 canvas.width=w;canvas.height=h
 const ctx=canvas.getContext('2d',{willReadFrequently:true})
 if(upright)ctx.drawImage(photo.canvas,c[0][0]*W,c[0][1]*H,(c[1][0]-c[0][0])*W,(c[3][1]-c[0][1])*H,0,0,w,h)
 else ctx.putImageData(new ImageData(St.flatten(photo.pixels,c,w,h).data,w,h),0,0)
 front={key,canvas}
 return canvas
}
// The stage shows the picture, or the drawing that was made of it.
const stageFront=()=>photo&&!seeDrawing?flat():null

// --- sizes and zones --------------------------------------------------------
const band=(axis,o=state.o)=>E.bands(o).find(b=>b.axis===axis)
function setBand(axis,next){
 const o=state.o,x=axis==='x'?next:band('x'),y=axis==='y'?next:band('y'),list=[x,y].filter(Boolean)
 delete o.stretch;delete o.crossStretch
 if(list[0])o.stretch=list[0]
 if(list[1])o.crossStretch=list[1]
}
// Repeat bay by bay when the windows allow it. A zone that only gives way counts
// as one, so that the roof and the door stay as they are.
function bays(axis){
 const s=band(axis)
 if(s)s.bays=s.repeatDetails?B.baysIn(state.o,axis,s.startMm,s.endMm):1
}
const repeats=()=>!E.bands(state.o).length||E.bands(state.o).some(b=>b.repeatDetails)
function propose(axis){
 setBand(axis,null)
 const next=B.propose(state.o,axis)
 if(!next)return
 if(state.touched.grow&&!repeats()){delete next.repeatDetails;next.bays=1}
 setBand(axis,next)
}
// While a drawing is being made its size is a guess: a correction makes the
// whole of it larger. Later it grows like its copies in the scene do.
function scale(key,n){
 const o=state.o,axis=key==='widthMm'?'x':key==='heightMm'?'y':null,s=axis&&band(axis)
 const next=clamp(grid(n),step,max)
 // A size too small for any zone took the proposal away. The next one brings it back.
 if(axis&&state.fresh&&!state.touched[axis]&&(!s||s.baseMm===o[key])){
  o[key]=next;propose(axis)
  return
 }
 if(!s||!state.fresh){o[key]=clamp(grid(n),minSize(o,key),max);return}
 const by=next/o[key],baseMm=clamp(grid(s.baseMm*by),3*step,max)
 const a=clamp(grid(s.startMm*by),0,baseMm-step),b=clamp(grid(s.endMm*by),a+step,baseMm)
 setBand(axis,{...s,startMm:a,endMm:b,baseMm});bays(axis)
 o[key]=clamp(s.baseMm===o[key]?baseMm:next,minSize(o,key),max)
}
function resize(w,h){
 const o=state.o,high=o.kind==='space'?'depthMm':'heightMm'
 if(w!=null)scale('widthMm',w)
 if(h!=null)scale(high,h)
 state.touched.size=true
 if(state.fresh&&!state.touched.depth&&o.kind!=='space')o.depthMm=B.deep(kindOf(o),o.widthMm)
 if(h!=null&&o.kind==='building')state.floors=B.floorsOf(o.heightMm)
}
const floors=()=>state.floors||B.floorsOf(state.o.heightMm)
function setFloors(n){
 n=clamp(n,1,39)
 if(n===floors())return
 edit(o=>{
  const now=floors(),from=o.heightMm,to=state.fresh?B.heightOf(n):from+B.heightOf(n)-B.heightOf(now)
  if(state.fresh)resize(o.widthMm*to/from,to)
  else resize(null,to)
  state.floors=n;state.touched.floors=true
 })
}
$('FloorLess').onclick=()=>setFloors(floors()-1)
$('FloorMore').onclick=()=>setFloors(floors()+1)
function zone(axis,a,b){
 const s=band(axis)
 if(!s)return
 Object.assign(s,{startMm:a,endMm:b});bays(axis)
 state.touched[axis]=true
 const key=axisKey(axis)
 state.o[key]=Math.max(state.o[key],minSize(state.o,key))
}
$('Axes').onclick=e=>{
 const axis=e.target.closest('[data-axis]')?.dataset.axis
 if(!axis)return
 edit(o=>{
  state.touched[axis]=true
  if(band(axis)){setBand(axis,null);return}
  propose(axis)
  if(!band(axis)){
   const size=o[axisKey(axis)],a=Math.min(grid(size/4),size-step)
   setBand(axis,{axis,startMm:a,endMm:Math.max(a+step,size-a),baseMm:size,bays:1})
  }
  stage.axis=axis
 })
}
$('Grow').onclick=e=>{
 const mode=e.target.closest('[data-grow]')?.dataset.grow
 if(!mode)return
 edit(()=>{
  state.touched.grow=true
  for(const s of E.bands(state.o)){
   if(mode==='repeat')s.repeatDetails=true
   else delete s.repeatDetails
   bays(s.axis)
  }
 })
}
$('Extend').onchange=()=>edit(o=>{
 if($('Extend').value==='both')delete o.extend
 else o.extend=$('Extend').value
})
// Every number that is typed goes to the nearest one that is possible, and one
// sentence says so. What is no number brings the old one back. `apply` takes a
// number in the unit of the field, `result` is what has become of it.
function typed(field,label,unit,near,apply,result){
 field.onchange=()=>{
  const n=field.valueAsNumber
  if(!state?.o)return
  if(!Number.isFinite(n)){warn();sync();return}
  edit(()=>apply(n))
  const got=result()
  if(got!=null&&Math.abs(got-n)>near)warn(window.AtlasWords.limit(label,n,got,got,unit))
 }
}
for(const [id,axis,side,label] of [['Lead','x','start','왼쪽 그대로'],['Tail','x','end','오른쪽 그대로'],['CrossLead','y','start','위 그대로'],['CrossTail','y','end','아래 그대로']]){
 const stays=s=>s?(side==='start'?s.startMm:s.baseMm-s.endMm)/1000:null
 typed($(id),label,' m',.051,n=>{
  const s=band(axis)
  if(!s)return
  if(side==='start')zone(axis,clamp(grid(mm(n)),0,s.endMm-step),s.endMm)
  else zone(axis,s.startMm,clamp(grid(s.baseMm-mm(n)),s.startMm+step,s.baseMm))
 },()=>stays(band(axis)))
}
for(const [id,key,label] of [['Width','widthMm','폭'],['Height','heightMm','높이'],['Depth','depthMm','깊이']])typed($(id),label,' m',.051,n=>{
 const {o}=state,to=clamp(grid(mm(n)),state.fresh?step:minSize(o,key),max)
 if(key==='depthMm'){o.depthMm=to;state.touched.depth=true}
 else if(key==='heightMm'&&o.kind==='space')o.heightMm=to
 else resize(key==='widthMm'?to:null,key==='heightMm'?to:null)
},()=>state.o[key]/1000)
$('Deep').oninput=()=>live({...model(),depthMm:clamp(grid(mm($('Deep').value)),step,max)})
$('Deep').onchange=()=>edit(o=>{o.depthMm=clamp(grid(mm($('Deep').value)),step,max);state.touched.depth=true})
$('Color').onchange=()=>edit(o=>{o.color=$('Color').value})
$('Details').onchange=()=>edit(o=>{if($('Details').checked)delete o.hideDetails;else o.hideDetails=true})
$('Points').onclick=()=>{stage.points=!stage.points;warn();sync()}
$('Rect').onclick=()=>edit(o=>{o.profile=rectangle();warn()})
$('Delete').onclick=()=>edit(()=>stage.dropPoint())

// Width and height measure the solid itself. Take away an empty border and
// keep the picture in register.
function fitOutline(){
 const o=state.o,xs=o.profile.map(a=>a[0]),ys=o.profile.map(a=>a[1])
 const l=Math.min(...xs),t=Math.min(...ys),w=Math.max(...xs)-l,h=Math.max(...ys)-t
 if(w===1&&h===1){fitLights();return}
 const fit=([x,y])=>[clamp((x-l)/w,0,1),clamp((y-t)/h,0,1)]
 o.profile=o.profile.map(fit)
 fitLights(([x,y])=>[(x-l)/w,(y-t)/h])
 o.details=o.details.flatMap(d=>{
  const [x,y]=fit([d.x,d.y]),[r,b]=fit([d.x+d.w,d.y+d.h])
  return r>x&&b>y?[{...d,x,y,w:r-x,h:b-y}]:[]
 })
 if(state.corners)state.corners=St.part(state.corners,[l,t,w,h])
}
// Lamps hang on the same spot of the wall. One that lost its wall goes with it,
// and comes back with a single undo.
function fitLights(map=p=>p){
 const o=state.o
 if(!o.lights)return
 const settings=[],kept=o.lights.map(map).filter((p,i)=>Facility.onFace(o.profile,p)&&settings.push(o.lightSettings?.[i]||null))
 if(settings.some(Boolean))o.lightSettings=settings
 else delete o.lightSettings
 if(kept.length!==o.lights.length)warn('건물 밖으로 나간 등을 지웠어요. 실행 취소하면 되돌아와요.')
 if(kept.length)o.lights=kept
 else delete o.lights
}
// A window that was drawn by hand takes its colour from the picture.
// Glass, when the photo shows nothing but wall there: a window should be seen by day.
function colourAt([x,y],[r,b]){
 const picture=photo&&flat(),glass='#5c7885'
 if(!picture)return glass
 const l=Math.floor((x+(r-x)*.15)*picture.width),t=Math.floor((y+(b-y)*.15)*picture.height)
 const w=Math.max(1,Math.floor((r-x)*.7*picture.width)),h=Math.max(1,Math.floor((b-y)*.7*picture.height))
 const {data}=picture.getContext('2d').getImageData(l,t,w,h)
 const own=F.dominant(data,Array.from({length:w*h},(_,i)=>i))
 return F.far(own,0,F.rgb(state.o.color),0)<24?glass:F.hex(own)
}

// --- the bubble beside a lamp or a plot -------------------------------------
const lampTones=[['#ffac57','따뜻한 빛'],['#fff7de','흰빛'],['#98d9ff','차가운 빛']]
const floorTones=[['#94bb79','잔디'],['#d9cfbf','밝은 돌'],['#b9793f','나무'],['#8f969c','어두운 돌'],['#65b8ca','물']]
function bubble(index){
 const plot=state.o.kind==='space',tones=plot?floorTones:lampTones
 const item=plot?state.o.faces.top.details[index]:state.o.lightSettings?.[index]||{},own=item.color||(plot?'':'#ffd671')
 $('Bubble').setAttribute('aria-label',plot?'고른 구획':'고른 등')
 $('Tones').replaceChildren(...tones.map(([color,label])=>{
  const button=document.createElement('button')
  button.dataset.tone=color;button.title=label
  button.setAttribute('aria-label',label);button.setAttribute('aria-pressed',String(item.color===color))
  button.style.setProperty('--tone',color)
  button.onclick=()=>paint(color)
  return button
 }))
 $('Tone').value=own
 $('LampSettings').hidden=plot
 if(plot)return
 const {intensity=100,aimDeg=0}=item,{reach}=E.lightProfile(state.o,index)
 for(const [id,value,label] of [
  ['Power',intensity,intensity?intensity+'%':'꺼짐'],
  ['Aim',aimDeg,aimDeg?(aimDeg<0?'왼쪽 ':'오른쪽 ')+Math.abs(aimDeg)+'°':'정면'],
  ['Reach',Math.round(reach/100)*100,item.reachMm==null?'알맞게':reach?metres(reach)+' m':'바로 아래']
 ]){
  $(id).value=value;$(id+'Text').textContent=label;$(id).setAttribute('aria-valuetext',label)
 }
 $('LampReset').disabled=!state.o.lightSettings?.[index]
}
function paint(color){
 if(state.o.kind==='space')editPlots(o=>{o.faces.top.details[stage.patch].color=color})
 else lampSetting('color',color)
 stage.open()
}
// Dragging a slider previews a copy, letting go is one step to undo.
function lampSetting(key,value,preview=false){
 const i=stage.lamp,o=state.o
 if(!o.lights?.[i])return
 const settings=o.lightSettings?.slice()||o.lights.map(()=>null),item=key?{...settings[i],[key]:value}:{}
 if(item.intensity===100)delete item.intensity
 settings[i]=Object.keys(item).length?item:null
 const put=target=>{if(settings.some(Boolean))target.lightSettings=settings;else delete target.lightSettings}
 if(!preview){edit(put);bubble(i);return}
 const before=o.lightSettings
 put(o);stage.draw();stage.open();live(model())
 if(before)o.lightSettings=before
 else delete o.lightSettings
}
for(const [id,key] of [['Power','intensity'],['Aim','aimDeg'],['Reach','reachMm']]){
 $(id).oninput=()=>lampSetting(key,$(id).valueAsNumber,true)
 $(id).onchange=()=>{lampSetting(key,$(id).valueAsNumber);stage.open()}
}
$('Tone').oninput=()=>{if(state.o.kind!=='space')lampSetting('color',$('Tone').value,true)}
$('Tone').onchange=()=>paint($('Tone').value)
$('LampReset').onclick=()=>{lampSetting(null);stage.open()}
$('Beam').ontoggle=()=>{if(!$('Bubble').hidden)stage.open()}
// What is folded out beside the picture comes into view.
for(const box of dialog.querySelectorAll('.studioSide details'))box.addEventListener('toggle',()=>{if(box.open)box.scrollIntoView({block:'nearest'})})
$('Remove').onclick=()=>{
 // The next one in the list must not take its place as the chosen one.
 if(state.o.kind==='space'){const i=stage.patch;stage.leave();editPlots(()=>dropPatch(i))}
 else edit(()=>stage.removeLamp())
 $('Stage').focus({preventScroll:true})
}
// Where a lamp can hang, in millimetres on the wall: over the door, or over the
// shop, then in line with it, and the same in the storeys above. Never on glass
// or on a sign as long as there is free wall.
const lampColumns=[.5,.25,.75,.12,.88,.38,.62]
function lampSpots(o,room){
 const W=o.widthMm,H=o.heightMm,roles=new Map(),gap=Math.min(250,H*.05),eaves=E.eaves(o.profile),top=eaves>.9?0:E.map(o,[0,eaves])[1]
 for(const p of B.openings(o))for(const i of [p.index,p.frame])if(i!=null)roles.set(i,p.role)
 const taken=E.patches(o).filter(d=>roles.has(d.index)).map(({lo,hi,index})=>({role:roles.get(index),l:lo[0]*W,t:lo[1]*H,r:hi[0]*W,b:hi[1]*H}))
 const free=(x,y)=>x>=room&&x<=W-room&&y>=top+room&&y<=H-room&&!taken.some(q=>x>q.l-room&&x<q.r+room&&y>q.t-room&&y<q.b+room)
 const doors=taken.filter(q=>q.role==='door'),lowest=taken.reduce((a,b)=>!a||b.b>a.b?b:a,null)
 const row=doors.length?doors:taken.filter(q=>q.b>lowest.t+.5*(lowest.b-lowest.t)),from=row.length?Math.min(...row.map(q=>q.t))-gap:.62*H
 const out=[],heights=[],along=y=>lampColumns.map(u=>u*W).filter(x=>free(x,y))
 for(const q of doors)for(let y=q.t-gap;y>q.t-gap-1500;y-=50)if(free((q.l+q.r)/2,y)){out.push([(q.l+q.r)/2,y]);break}
 for(let y=from;y>top;y-=100)heights.push(y)
 for(let y=from+100;y<H;y+=100)heights.push(y)
 const levels=heights.map(y=>({y,n:along(y).length})).filter(q=>q.n)
 // The nearest height with the most room, then further away.
 for(let next=levels;next.length;){
  const near=next.filter(q=>Math.abs(q.y-next[0].y)<2600),{y}=near.reduce((a,b)=>b.n>a.n?b:a)
  out.push(...along(y).map(x=>[x,y]))
  next=next.filter(q=>Math.abs(q.y-y)>=2600)
 }
 return out
}
$('LampAdd').onclick=()=>{
 const o=state.o,n=o.lights?.length||0,before=copy(state),{widthMm:W,heightMm:H}=o
 // A wall that is all glass still gets its lamp.
 for(const wall of [...lampSpots(model(),200),...lampSpots(model(),80),...lampColumns.flatMap(u=>[.62,.3,.85].map(v=>[u*W,v*H]))]){
  if(stage.addLamp(wall)){warn();remember(before);sync();stage.open();$('Bubble').querySelector('button').focus();return}
  if(n>=Facility.maxLights)return
 }
}
$('Glow').onclick=e=>{
 const mode=e.target.closest('[data-glow]')?.dataset.glow
 if(!mode)return
 edit(()=>{state.o=B.light(state.o,mode,mode==='some'?++seed:0);state.touched.light=true})
 if(mode!=='none'&&!B.openings(state.o).length)warn('찾은 창문이 없어요. 불을 켤 곳을 네모로 둘러 주세요.')
}

// --- plots of a floor -------------------------------------------------------
const plots=()=>state.o.faces?.top?.details||[]
const editPlots=fn=>edit(o=>{fn(o);state.touched.plots=true})
function addPatch(box){
 if(plots().length>=24){warn('구획은 24개까지 나눌 수 있어요.');return false}
 state.o.faces??={}
 state.o.faces.top??={color:state.o.color,details:[]}
 state.o.faces.top.details.push({...box,color:'#e6c998'})
 delete state.o.hideDetails
 stage.patch=plots().length-1
 return true
}
function dropPatch(i){if(plots()[i])plots().splice(i,1)}
$('PatchAdd').onclick=()=>{editPlots(()=>addPatch({x:.35,y:.4,w:.3,h:.2}));stage.open()}
$('FloorColor').onchange=()=>editPlots(o=>{o.color=$('FloorColor').value;o.faces??={};(o.faces.top??={color:o.color,details:[]}).color=o.color})
const patchFields={X:'x',Y:'y',W:'w',H:'h'}
const share=n=>Math.round(n*1000)/10
for(const [suffix,key,label] of [['X','x','왼쪽에서'],['Y','y','위에서'],['W','w','폭'],['H','h','깊이']])typed($('Patch'+suffix),label,'%',.051,n=>{
 const p=plots()[stage.patch]
 if(!p)return
 p[key]=clamp(n/100,key==='w'||key==='h'?.001:0,1)
 p.x=clamp(p.x,0,Math.max(0,1-p.w));p.y=clamp(p.y,0,Math.max(0,1-p.h))
 state.touched.plots=true
},()=>plots()[stage.patch]&&share(plots()[stage.patch][key]))

// --- steps ------------------------------------------------------------------
const steps=()=>siteMode?['photo','plan']:kindOf(state?.o)==='space'?['photo','size','plan']:['photo','size','stretch','light']
function asks(){
 const kind=siteMode?'space':kindOf(state?.o),noun=nouns[kind]
 if(at==='photo'&&!photo)return [siteMode?'어떤 바닥으로 꾸밀까요?':'무엇을 만들까요?','']
 if(at==='photo')return [noun+' 네 모서리에 맞춰 주세요',kind==='space'&&same(state.corners,St.whole())?'사진 전체가 바닥이면 그대로 다음으로 가세요.':photo.seen.found?'찾은 곳이 맞으면 그대로 다음으로 가세요.':'동그라미를 '+noun+' 끝으로 끌어 주세요.']
 if(at==='size')return kind==='building'?['몇 층인가요?','가장자리를 끌어도 크기가 바뀌어요.']:kind==='space'?['얼마나 넓은가요?','가장자리를 끌어 맞춰 주세요.']:['사람 옆에 세우면 크기가 맞나요?','가장자리를 끌어 맞춰 주세요.']
 if(at==='stretch')return ['옆으로 넓히거나 위로 높일 때 어디가 늘어날까요?',E.bands(state.o).length?'빗금 친 곳이 늘어나요. 끌어서 옮길 수 있어요.':'지금은 전체가 함께 늘어나요.']
 if(at==='light')return ['밤에 불이 켜질 곳을 눌러 보세요','벽을 누르면 등이 달려요. 못 찾은 창문은 네모로 둘러 주세요.']
 return ['바닥을 어떻게 나눌까요?','누르면 색을 고르고, 빈 곳을 끌면 구획이 생겨요.']
}
function go(next){
 if(!steps().includes(next)||next!=='photo'&&!state?.o)return
 // What was said about the last step has nothing to do with this one.
 at=next;stage.points=false;menu(false);warn()
 stage.step=next;sync()
}
$('Steps').onclick=e=>{const button=e.target.closest('[data-step]');if(button)go(button.dataset.step)}
// Before the first step there is the choice of a picture. What was begun waits
// there, one press brings it back.
const canRestart=()=>at==='photo'&&!!photo&&!editing&&!siteMode
$('Next').onclick=()=>go(steps()[steps().indexOf(at)+1])
$('Back').onclick=()=>{
 if(ai.shown){$('AiBack').click();return}
 if(!canRestart()){go(steps()[steps().indexOf(at)-1]);return}
 ai.close();park();stage.leave();go('photo');$('Browse').focus()
}
$('Local').onclick=$('Offline').onclick=()=>{
 // What an AI made before gives way to the reading on this device.
 if(state?.drafted&&photo)edit(()=>{state.touched={};seeDrawing=false;build(kindOf(state.o))})
 ai.close();go(steps()[1])
}

function sync(){
 saveDraft()
 const o=state?.o,list=steps(),has=!!o,last=at===list.at(-1),kind=siteMode?'space':kindOf(o),empty=at==='photo'&&!photo
 dialog.classList.toggle('editing',has)
 dialog.classList.toggle('night',at==='light')
 dialog.dataset.step=at
 $('Title').textContent=names[has?kind:siteMode?'space':startKind||'building']+(editing?' 고치기':' 만들기')
 for(const li of $('Steps').children){
  const button=li.firstElementChild,n=list.indexOf(button.dataset.step)
  li.hidden=n<0
  button.firstElementChild.textContent=n+1
  button.disabled=!has&&n>0
  button.toggleAttribute('data-done',has&&n<list.indexOf(at))
  if(button.dataset.step===at)button.setAttribute('aria-current','step')
  else button.removeAttribute('aria-current')
 }
 const [ask,help]=asks()
 $('Ask').textContent=ask;$('Help').textContent=help
 $('Replace').hidden=at!=='photo'||!photo
 $('Floors').hidden=at!=='size'||kind!=='building'
 $('Axes').hidden=at!=='stretch';$('Glow').hidden=at!=='light';$('PatchAdd').hidden=at!=='plan'
 $('Start').hidden=!empty
 $('Look').hidden=at==='photo'||!photo
 $('Look').textContent=seeDrawing?'사진으로 보기':'그림으로 보기'
 $('Undo').disabled=!undo.length;$('Redo').disabled=!redo.length
 for(const panel of dialog.querySelectorAll('[data-panel]'))panel.hidden=panel.dataset.panel!==at||!has
 dialog.querySelector('.studioSide').hidden=!has
 $('Back').hidden=at===list[0]&&!canRestart();$('Next').hidden=last;$('Next').disabled=!has
 $('Place').disabled=$('Export').disabled=!has
 $('Place').classList.toggle('mainAction',last)
 $('Place').textContent=placeLabel
 if(empty)showDraft()
 if(has)panels(o,kind)
 stage.draw()
 live(null)
}
function panels(o,kind){
 if(document.activeElement!==$('Name')||!('typed' in $('Name').dataset))$('Name').value=o.nameKo
 for(const button of $('Kinds').children)button.setAttribute('aria-pressed',String(button.dataset.kind===kind))
 $('Kinds').parentElement.classList.toggle('siteOnly',siteMode)
 $('Faces').hidden=kind==='space'
 slots.sync(o.faces)
 const sides=Object.keys(o.faces||{}).filter(side=>side!=='top'||state.touched.top).length
 $('FaceCount').textContent=sides?sides+'장':''
 $('Ways').hidden=!photo;ai.busy()
 // Size
 $('FloorCount').textContent=kind==='building'?floors()+'층':''
 $('FloorLess').disabled=kind==='building'&&(floors()<=1||!state.fresh&&o.heightMm-3000<minSize(o,'heightMm'));$('FloorMore').disabled=kind==='building'&&floors()>=39
 $('Deep').min=.1;$('Deep').max=Math.max(kind==='building'?20:4,Math.ceil(o.depthMm*1.25/1000));$('Deep').value=o.depthMm/1000
 $('DeepRow').hidden=kind==='space'
 for(const [id,key] of [['Width','widthMm'],['Height','heightMm'],['Depth','depthMm']]){
  $(id).min=(state.fresh?step:minSize(o,key))/1000;$(id).max=max/1000;$(id).value=o[key]/1000
 }
 $('Color').value=o.color
 $('Color').parentElement.hidden=$('Points').hidden=$('DetailsRow').hidden=kind==='space'
 $('Details').checked=!o.hideDetails;$('Details').disabled=!o.details.length
 $('Points').setAttribute('aria-pressed',String(stage.points));$('PointTools').hidden=!stage.points
 $('Delete').disabled=stage.vertex<0||o.profile.length<=3
 // What grows
 for(const button of $('Axes').children)button.setAttribute('aria-checked',String(!!band(button.dataset.axis)))
 const bands=E.bands(o)
 for(const button of $('Grow').children){button.disabled=!bands.length;button.setAttribute('aria-pressed',String(!!bands.length&&(button.dataset.grow==='repeat')===repeats()))}
 $('Extend').value=o.extend||'both'
 for(const [id,axis,side] of [['Lead','x','start'],['Tail','x','end'],['CrossLead','y','start'],['CrossTail','y','end']]){
  const s=band(axis)
  $(id).parentElement.hidden=!s
  if(s){$(id).value=(side==='start'?s.startMm:s.baseMm-s.endMm)/1000;$(id).max=(side==='start'?s.endMm-step:s.baseMm-s.startMm-step)/1000}
 }
 if(at==='stretch')thumbs(o)
 // Light
 shining(o)
 $('LampAdd').disabled=(o.lights?.length||0)>=Facility.maxLights
 // Plots
 if(kind==='space'){
  const p=plots()[stage.patch]
  $('Plots').textContent=plots().length?'구획 '+plots().length+' / 24개':'아직 나눈 곳이 없어요.'
  $('PatchAdd').disabled=plots().length>=24
  $('FloorColor').value=o.faces?.top?.color||o.color
  $('PatchSize').hidden=!p
  if(p)for(const [suffix,key] of Object.entries(patchFields)){
   const field=$('Patch'+suffix)
   field.value=share(p[key])
   field.max=key==='x'?(1-p.w)*100:key==='y'?(1-p.h)*100:100
  }
 }
 $('FileLabel').textContent=names[kind]+' 파일'
}
// Both ways to grow, drawn from the person's own front at one and a half times
// its width, or its height where the windows only follow each other upwards. If
// no window stands in the part that grows, there is nothing to choose.
function thumbs(o){
 const {x,y}=B.base(o),ways=[...$('Grow').children].map(button=>{
  const t=copy(visible(o)),repeat=button.dataset.grow==='repeat'
  for(const s of E.bands(t)){
   s.bays=repeat?B.baysIn(o,s.axis,s.startMm,s.endMm):1
   if(repeat)s.repeatDetails=true
   else delete s.repeatDetails
  }
  return [button.firstElementChild,t]
 })
 const rows=ways.flatMap(([,t])=>E.repeatLayout(t)).filter(b=>b.count),wide=rows.some(b=>!b.k)
 $('GrowLabel').hidden=$('Grow').hidden=!rows.length
 if(rows.length)for(const [canvas,t] of ways){
  t.widthMm=wide?grid(x*1.7):x;t.heightMm=wide?y:grid(y*1.6)
  // Pencil lines are too fine for a picture this small.
  stage.thumb(canvas,t,photo&&reading(false).drawn?null:stageFront())
 }
}
function shining(o){
 // Count what is to be seen: a window of the original stands in every storey
 // or bay that was added after it, and all of them are lit together.
 const faces=['front',...Object.keys(o.faces||{})],own=[o,...Object.values(o.faces||{})].reduce((n,f)=>n+f.details.filter(d=>d.lit).length,0)
 const count=faces.reduce((n,name)=>n+E.patches(o,name).filter(p=>p.lit).length,0),lamps=o.lights?.length||0
 $('Lit').textContent=(count?'불 켜진 곳 '+count+'군데'+(count>own?' (늘어난 층과 칸의 같은 창은 함께 켜져요)':''):'불 켜진 곳이 없어요')+(lamps?' · 등 '+lamps+' / '+Facility.maxLights+'개':'')
}
// The view beside the stage and the measures follow every gesture.
function live(o){
 if(!state?.o){turn.clear();return}
 const now=o?visible(o):model(),kind=siteMode?'space':kindOf(now)
 turn.show(now,at==='light')
 const parts=siteMode?[]:kind==='space'?['폭 '+metres(now.widthMm),'깊이 '+metres(now.depthMm)+' m']:['폭 '+metres(now.widthMm),'높이 '+metres(now.heightMm),'깊이 '+metres(now.depthMm)+' m']
 $('Sizes').textContent=parts.join(' · ')
 $('DeepText').textContent=metres(now.depthMm)+' m'
 if(o&&kind==='building'&&at==='size')$('FloorCount').textContent=floors()+'층'
 if(o&&at==='light')shining(o)
}
// What the hand has made of it: "폭 12.4 m · 창문 6칸".
function tell(o,axis){
 const x=axis==='x',size=(x?'폭 ':'높이 ')+metres(x?o.widthMm:o.heightMm)+' m'
 const zone=E.repeatLayout(o).find(b=>b.k===(x?0:1))
 const lines=B.rhythm(state.o,axis)?.all||B.tracks(B.openings(state.o).filter(p=>p.role==='window'),axis)
 if(!zone?.count||!lines.length)return size
 return size+' · 창문 '+(lines.length-zone.bays+zone.count)+(x?'칸':'줄')
}

const stage=window.AtlasStage.create($('Stage'),{
 state:()=>state,photo:()=>photo,front:stageFront,plots:()=>reading(true),site:()=>siteMode,floors,
 warn,resize,zone,fitOutline,colourAt,bubble,tell,addPatch,dropPatch,live,
 axis(){sync()},
 commit(before,{photo:corner}={}){
  if(corner&&!same(before.corners,state.corners))build(kindOf(state.o),before.corners)
  else if(!same(before.o.faces?.top,state.o.faces?.top))state.touched.plots=true
  else if(!same(before.o.details,state.o.details))state.touched.light=true
  remember(before);sync()
 },
 back(before){state=before;sync()}
})
const turn=Turn.create($('Turn'))
$('Turn').onclick=e=>{const by=e.target.closest('[data-turn]')?.dataset.turn;if(by)turn.turn(+by)}
$('Look').onclick=()=>{seeDrawing=!seeDrawing;sync()}
$('Name').onchange=()=>edit(o=>{o.nameKo=$('Name').value.trim()||freeName(kindOf(o));state.touched.name=!!$('Name').value.trim();$('Name').value=o.nameKo})
$('Name').onkeydown=e=>{if(e.key==='Enter')$('Name').blur()}
$('Kinds').onclick=e=>{const kind=e.target.closest('[data-kind]')?.dataset.kind;if(kind)setKind(kind)}

const slots=Photos.attach($('Photos'),{thumbnail,warn,change(side,surface){
 edit(o=>{
  if(side==='top')state.touched.top=true
  o.faces??={}
  if(surface)o.faces[side]=surface
  else delete o.faces[side]
  if(!Object.keys(o.faces).length)delete o.faces
 })
}})
const ai=window.AtlasDrawingAi.attach({dialog,subject:()=>siteMode?'space':kindOf(state?.o),
 ready:()=>!!photo&&!slots.pending,
 // While the form is open its own button is the next step. An answer belongs to
 // the picture it was asked for: until it is there nothing else can change.
 changed(open,working){
  dialog.classList.toggle('withAi',open);$('Next').classList.toggle('mainAction',!open)
  for(const part of dialog.querySelectorAll('.studioMain,.studioFoot,#drawingSteps,.studioHistory,#drawingCaption'))part.inert=working
 },
 // The straightened front, small and as a JPEG: no name, no EXIF, no street
 // around it.
 photos(){
  const c=flat(),k=Math.min(1,512/Math.max(c.width,c.height)),small=document.createElement('canvas')
  small.width=Math.max(1,Math.round(c.width*k));small.height=Math.max(1,Math.round(c.height*k))
  small.getContext('2d').drawImage(c,0,0,small.width,small.height)
  return [{face:'front',data:Photos.jpeg(small)},...slots.entries(state.o.faces)]
 },
 done:text=>{ai.close();draft(text,kindOf(state.o))}
})
// An answer of an AI, from the analysis or pasted by hand.
function draft(text,kind){
 let o
 try{o=Facility.parse(text)}catch(error){warn(error.message+' 답 전체를 복사했는지 확인해 주세요.');return false}
 const before=state?.o?copy(state):null
 if(!before)waiting=lastDraft
 assignKind(o,siteMode?'space':kind||o.kind||'facility')
 state={...(state||{}),o,corners:state?.corners||null,fresh:true,drafted:true,touched:{size:true,floors:true,depth:true,name:true,top:topGiven(o)},floors:B.floorsOf(o.heightMm)}
 if(o.kind==='building'){
  // An AI names one direction to grow. The windows it drew say more. Counted bays
  // come from this dialog: somebody chose them.
  if(E.bands(o).some(b=>b.bays))state.touched.x=state.touched.y=true
  else for(const axis of ['x','y'])if(B.rhythm(o,axis)||!band(axis)){setBand(axis,null);propose(axis)}else{state.touched[axis]=true;bays(axis)}
  if(!o.details.some(d=>d.lit)&&!o.lights?.length)state.o=B.light(o,'some',seed)
 }else if(o.kind!=='space'&&!E.bands(o).length)for(const axis of ['x','y'])propose(axis)
 else for(const axis of ['x','y'])if(band(axis)){state.touched.x=state.touched.y=true;bays(axis)}
 if(photo)seeDrawing=true
 warn()
 if(before)remember(before)
 go(steps()[1])
 return true
}
function importDraft(text){
 // Accept a single Markdown fence around the result. Never extract fragments
 // from a reply with prose or bypass the same validator used for files.
 const input=String(text).trim(),fence=input.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i)
 job++
 return draft(fence?fence[1]:input)
}
$('ReadAi').onclick=()=>importDraft($('AiJson').value)
$('CopyPrompt').onclick=async()=>{
 const text=Facility.prompt(false,siteMode?'space':startKind||'building')
 $('Prompt').hidden=true
 try{
  await navigator.clipboard.writeText(text)
  $('CopyNotice').textContent='복사했어요. ChatGPT나 Gemini에 사진과 함께 붙여 넣으세요.'
 }catch{
  $('CopyNotice').textContent='아래 글을 직접 복사해 주세요.'
  $('Prompt').value=text;$('Prompt').hidden=false;$('Prompt').select()
 }
}

// --- files in and out -------------------------------------------------------
async function upload(file){
 if(!file)return
 const token=++job
 try{
  if(/\.json$/i.test(file.name)){
   if(file.size>Facility.maxBytes)throw Error('이 파일은 너무 커요. 64 KB까지 열 수 있어요.')
   const text=await file.text()
   let o
   try{o=Facility.parse(text)}catch(error){throw Error(error.message+' ‘내보내기’에서 받은 파일을 골라 주세요.')}
   if(token!==job||!dialog.open)return
   load(o);go(siteMode?'plan':'size')
   return
  }
  dialog.classList.add('reading')
  const canvas=await thumbnail(file,1600)
  if(token===job&&dialog.open)takePicture(canvas)
 }catch(error){if(token===job)warn(error.message)}
 finally{if(token===job)dialog.classList.remove('reading')}
}
$('Browse').onclick=$('Replace').onclick=()=>$('File').click()
$('Open').onclick=()=>$('Import').click()
$('Import').onchange=$('File').onchange=e=>{const file=e.target.files[0];e.target.value='';upload(file)}
dialog.ondragover=e=>{if(![...e.dataTransfer.types].includes('Files'))return;e.preventDefault();dialog.classList.add('dragging')}
dialog.ondragleave=e=>{if(!dialog.contains(e.relatedTarget))dialog.classList.remove('dragging')}
dialog.ondrop=e=>{e.preventDefault();dialog.classList.remove('dragging');upload(e.dataTransfer.files[0])}
dialog.onpaste=e=>{if(e.clipboardData.files.length){e.preventDefault();upload(e.clipboardData.files[0])}}
$('Sample').onclick=()=>{
 job++
 if(siteMode){load(Photos.example('space'));go('plan');return}
 takePicture(Photos.sample(),'building',true)
}
for(const button of dialog.querySelectorAll('[data-example]'))button.onclick=()=>{job++;load(Photos.example(button.dataset.example));go('size')}

// What the examples are, at a glance. Drawn when the dialog first needs them.
function samples(site){
 const canvas=$('Sample').querySelector('canvas'),ctx=canvas.getContext('2d'),picture=site?null:Photos.sample()
 ctx.clearRect(0,0,canvas.width,canvas.height)
 if(picture)ctx.drawImage(picture,0,picture.height*.36,picture.width,picture.width*canvas.height/canvas.width,0,0,canvas.width,canvas.height)
 else{
  const {color,details}=Photos.example('space').faces.top,W=canvas.width,H=canvas.height
  for(const d of [{x:0,y:0,w:1,h:1,color},...details]){ctx.fillStyle=d.color;ctx.fillRect(d.x*W,d.y*H,d.w*W,d.h*H)}
 }
 for(const button of dialog.querySelectorAll('[data-example]')){
  const box=button.firstElementChild
  if(!box.firstChild)box.innerHTML=Turn.views(Photos.example(button.dataset.example))[0]
 }
}

function output(fn){
 menu(false)
 try{fn(read(state.o))}catch(error){warn(error.message)}
}
const seen=o=>visible(o)
$('Glb').onclick=()=>output(o=>save(E.glb(seen(o)),o.nameKo+'.glb'))
$('Plan').onclick=()=>output(o=>save(window.AtlasBlueprint(seen(o)),o.nameKo+'-plan.svg'))
$('Svg').onclick=()=>output(o=>save(Turn.sheet(seen(o),at==='light'),o.nameKo+'-4views.svg'))
$('Facility').onclick=()=>output(o=>{
 const file=o.nameKo.normalize('NFC').replace(/[^가-힣A-Za-z0-9_-]+/g,'-').replace(/^[-_]+|[-_]+$/g,'')||'facility'
 const id=Object.hasOwn(Object.prototype,file)||file==='prototype'?'facility-'+file:file
 save(new Blob([Facility.serialize(o)],{type:'application/json'}),id+'.facility.json')
 keep?.(o)
})
$('Place').onclick=()=>output(o=>{commit(o);if(subject)storeChanges();else store(waiting);state=null;dialog.close()})
function menu(open){
 $('Exports').hidden=!open
 $('Export').setAttribute('aria-expanded',String(open))
}
$('Export').onclick=()=>{menu($('Exports').hidden);if(!$('Exports').hidden)$('Exports').querySelector('button').focus()}
dialog.addEventListener('pointerdown',e=>{
 if(!e.target.closest('.studioExport'))menu(false)
 // The bubble belongs to its lamp. A press anywhere else puts it away.
 if(!$('Bubble').hidden&&!e.composedPath().some(n=>n.id==='drawingStage'||n.id==='drawingPatchSize'))stage.leave()
})
// Esc puts away what is on top before it closes the dialog: a gesture, the menu,
// the bubble, a number that is only half typed. The browser does not let a page
// stop every `cancel`, so the key itself is taken first.
function putAway(field){
 if(stage.stop())return true
 if(!$('Exports').hidden){menu(false);$('Export').focus();return true}
 if(!$('Bubble').hidden){stage.leave();stage.draw();return true}
 if(!field?.matches('[data-typed]')||!state?.o)return false
 delete field.dataset.typed;panels(state.o,kindOf(state.o))
 if(field===$('Name'))field.value=state.o.nameKo
 field.select()
 return true
}
dialog.addEventListener('keydown',e=>{
 if(e.key==='Escape'&&!e.isComposing&&!e.defaultPrevented&&putAway(e.target))e.preventDefault()
})
dialog.oncancel=e=>{if(e.target===dialog&&putAway())e.preventDefault()}
// What is typed but not entered yet belongs to its field. Everything else is a
// step of the drawing, also while the cursor still stands in the field.
const typing=e=>{if(e.target.matches('[type=number],#drawingName'))e.target.dataset.typed=''},entered=e=>{delete e.target.dataset.typed}
dialog.addEventListener('input',typing)
for(const type of ['change','focusout'])dialog.addEventListener(type,entered)
dialog.onclose=()=>{
 // What was begun is still there when the dialog opens again. One sentence says
 // so, since nothing of it stands in the scene yet.
 stage.stop()
 const kept=park(),say=leave
 ai.close();job++
 commit=save=keep=leave=subject=origin=null
 $('AiJson').value=$('Prompt').value='';$('CopyNotice').textContent='ChatGPT나 Gemini에 사진과 함께 붙여 넣으세요.'
 dialog.classList.remove('night','reading','dragging');stage.leave();turn.clear();stage.draw();slots.clear()
 if(say)say(kept)
}
function load(o,fresh=false){
 if(!state?.o)waiting=lastDraft
 photo=front=null;seeDrawing=false;slots.clear();undo.length=redo.length=0
 state={o:read(o),corners:null,fresh,touched:{size:true,floors:true,depth:true,name:true,x:true,y:true,grow:true,top:topGiven(o)}}
 if(siteMode&&state.o.kind!=='space')assignKind(state.o,'space',true)
 if(state.o.kind==='building')state.floors=B.floorsOf(state.o.heightMm)
 warn()
}
// apply(model) puts a drawing into the scene, keep(model) stores a saved one in
// this device's library, `initial` is a drawing that exists already. `about` names
// what it is in the scene: changes wait for it until they are applied. When the
// dialog closes, left() hears whether something waits.
function open({apply,save:download,keep:onKeep=null,initial=null,about=null,left=null,button='장면에 놓기',site=false,kind=null,used=[]}){
 siteMode=site;startKind=kind;taken=used;editing=!!initial&&!site;placeLabel=button
 commit=apply;save=download;keep=onKeep;subject=about;origin=null;leave=left
 state=photo=front=null;undo.length=redo.length=0;at='photo'
 dialog.classList.toggle('siteDesign',site)
 for(const id of ['Faces','Exact','Zone','Beam','PatchSize','AiMore'])$(id).open=false
 $('Manual').open=false;$('Prompt').hidden=true;menu(false);warn()
 const finger=matchMedia('(pointer: coarse)').matches
 $('DropNote').textContent=finger?'정면이 잘 보이는 사진이면 좋아요.':'끌어 놓거나 '+(/Mac/.test(navigator.platform)?'⌘V':'Ctrl+V')+'로 붙여 넣어도 돼요. 정면이 잘 보이면 좋아요.'
 $('Sample').lastElementChild.textContent=site?'예시 바닥으로 해 보기':'예시 건물로 해 보기'
 samples(site)
 for(const el of dialog.querySelectorAll('[data-example]'))el.hidden=site
 $('Drop').querySelector('strong').textContent=(site?'위에서 본 바닥 그림이나 사진을 ':'건물 사진이나 그림을 ')+(finger?'골라 주세요':'여기에 놓으세요')
 dialog.showModal()
 if(initial){load(initial);origin=copy(state.o)}
 if(goOn()){if(origin)warn('아직 적용하지 않은 모습이에요. ‘'+button+'’ 버튼을 누르면 장면에 적용돼요.');return}
 if(initial){go(site?'plan':'size');return}
 if(begun.length&&!site){resume(begun.pop());return}
 go('photo');stage.step='photo';$('Browse').focus()
}
return {open,waits,read,library,controls,sizes,visible,minSize,max,step,anchor,importDraft,names,get model(){return state?.o&&copy(state.o)}}
})()
