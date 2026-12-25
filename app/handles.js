// Grip dimensions are in local millimetres. Only the tiny curb-height steps
// use screen motion so that a 50 mm change remains reachable at city scale.
(function(root){
'use strict'
const G=root.AtlasGround,R=root.Recipes,Buildings=root.AtlasBuildings,Lots=root.AtlasLots
const clamp=(n,min,max)=>Math.min(max,Math.max(min,n))
// Whole 7.2 m modules are only how a street is stored, not how it is pulled.
const MODULE=7200,roadLength=o=>o.lengthMm??MODULE*(o.repeat||1)
function spans(item,model,variant){
 const {code,options:o}=item
 const sized=root.AtlasSizes?.axes(code)
 if(sized)return sized.filter(a=>a.axis!=null).map(a=>({...a,length:o[a.key]??a.length}))
 if(code==='road.island')return G.islandAxes.map(a=>({...a,length:o[a.key]??a.length}))
 if(root.AtlasAvenue?.isTree(code))return [root.AtlasAvenue.span(item,variant)]
 if(model){
  const D=root.AtlasDrawing
  return ['widthMm','depthMm','heightMm'].map((key,axis)=>({
   axis,key,label:['폭','깊이','높이'][axis],length:o[key],step:D.step,min:D.minSize(model,key),max:D.max,
   onlySide:axis===0&&model.extend?(model.extend==='left'?-1:1):0
  }))
 }
 if(o.buildingType){
  const limits=Lots.types[o.buildingType].limits
  const axes=['widthMm','depthMm'].map((key,axis)=>{
   const [min,max]=limits[key]
   return {axis,key,label:axis?'깊이':'정면 폭',length:o[key],step:100,min,max}
  })
  const [min,max]=limits.floors
  const step=Buildings.height({...o,floors:5})-Buildings.height({...o,floors:4})
  if(max>min)axes.push({axis:2,key:'floors',label:'층수',length:Buildings.height(o),step,min,max,extra:true})
  return axes
 }
 const axes=[]
 if(root.AtlasOverpass?.supports(code))return [{axis:0,key:'widthMm',label:'육교 폭',length:o.widthMm||3000,centered:true,values:root.AtlasOverpass.widths}]
 if(code===R.junction||code===R.crossing||code==='crossing.zebra'){
  const g=G.settings(item)
  const widths=R.widthsFor(code)
  axes.push({axis:0,key:'widthMm',label:'횡단 폭',length:g.w,pivot:g.center,step:600,min:widths[0],max:widths.at(-1),centered:code===R.junction})
 }else if(code==='curb.ramp'){
  axes.push({axis:0,key:'widthMm',label:'낮춤 폭',length:o.widthMm||1800,...G.rampWidth})
 }else if(code==='road.straight'){
  axes.push({axis:0,key:'lengthMm',label:'길이',length:roadLength(o),...G.roadLength})
 }else if(code==='sidewalk.paving'&&o.lengthMm!=null){
  axes.push({axis:0,key:'lengthMm',label:'길이',length:o.lengthMm,...G.walkWidth,min:G.walkWidth.step})
 }else if(root.AtlasModulePath?.supports(code)&&!(o.repeat>1)){
  // A new tactile path consists of independent cells, including corner dots.
  return axes
 }else if(root.ATLAS.items[code]?.stretchPolicy?.mode==='tile'){
  const {stepMm:step,min,max}=root.ATLAS.items[code].stretchPolicy
  axes.push({axis:0,key:'repeat',label:'길이',length:(o.repeat||1)*step,step,min:step*min,max:step*max})
 }
 if(code==='road.straight'){
  axes.push({axis:1,key:'roadWidthMm',label:'차도 폭',length:o.roadWidthMm??G.defaults.roadWidthMm,...G.roadWidth,extra:true})
 }else if(code===R.junction){
  axes.push({axis:1,key:'roadWidthMm',label:'차도 폭',length:o.roadWidthMm??G.defaults.roadWidthMm,centered:true,
   values:G.allowed(code,'roadWidthMm'),extra:true})
 }
 if(code==='sidewalk.paving'&&!o.site){
  axes.push({axis:1,key:'walkWidthMm',label:'보도 폭',length:o.walkWidthMm??3000,...G.walkWidth,extra:true})
 }
 if(code==='sidewalk.paving'&&o.site&&!o.mapAngleDeg){
  axes.push({axis:2,key:'walkHeightMm',label:'높이',length:o.walkHeightMm??G.defaults.walkHeightMm,step:G.lotRise.step,min:0,max:G.lotRise.max,rises:true,extra:true})
 }else if([R.junction,'sidewalk.paving','curb.straight.high'].includes(code)){
  axes.push({axis:2,key:'walkHeightMm',label:'턱 높이',length:o.walkHeightMm??G.defaults.walkHeightMm,
   values:G.allowed(code,'walkHeightMm'),extra:true})
 }
 return axes
}
function axisVector(item,axis,amount,z=0,orientation=item.rotation){
 return (root.AtlasBearing||R).rot([amount,0,z],orientation+(item.options?.mapAngleDeg||0)+axis*90)
}
function endpoints(item,info,view,scale,project){
 const {axis,length,pivot=0,key}=info
 const [x,y,z]=item.position
 const ends=[-1,1].map(sign=>{
  if(axis===2)return project([x,y,z+(sign>0?length:0)],view)
  const extra=axis===1&&sign>0?item.options.frontDepthMm||0:0
  const up=item.code==='sidewalk.paving'?item.options.walkHeightMm??150:
   root.AtlasOverpass?.supports(item)?root.AtlasOverpass.frame(item).top:0
  const distance=info.ends?info.ends[sign>0?1:0]:pivot+sign*length/2+extra
  const delta=info.direction?[distance*info.direction[0],distance*info.direction[1],up]:
   axisVector(item,axis,distance,up,info.orientation)
  const slide=info.at?axisVector(item,0,info.at):[0,0,0]
  return project(delta.map((v,i)=>v+slide[i]+item.position[i]),view)
 })
 const [[ax,ay],[bx,by]]=ends
 const angle=axis===2?-Math.PI/2:Math.atan2(by-ay,bx-ax)
 const gap=Math.hypot(bx-ax,by-ay)*scale
 if(axis===2){
  // Separate the grip from the two planar axes at every zoom. Above a lot
  // it keeps its distance, so that it stays in the hand from the kerb up.
  ends[1][1]-=info.rises?47/scale:Math.max(0,(key==='walkHeightMm'?47:54)-gap)/scale
 }else if(!info.fixedStart){
  const push=Math.max(0,32-gap/2)/scale
  for(const [i,p] of ends.entries()){
   p[0]+=(i?1:-1)*Math.cos(angle)*push
   p[1]+=(i?1:-1)*Math.sin(angle)*push
  }
 }
 return {ends,angle}
}
// Where the grips of the plan axes stand if nothing is in their way.
const spots=(item,axes,view,scale,project)=>axes.filter(info=>info.axis!==2).flatMap(info=>endpoints(item,info,view,scale,project).ends)
// A repeated tactile strip becomes a fixed-size cell at one unit. Keep
// measuring the original grip until release, even if it has disappeared.
function measure(item,info){
 const value=item.options[info.key]
 const length=item.code==='road.straight'&&info.key==='lengthMm'?roadLength(item.options):info.key==='repeat'?(value||1)*info.step:
  info.key==='floors'?Buildings.height(item.options):value??info.length
 return {...info,length}
}
function label(item,info){
 const value=info.key==='floors'?item.options.floors:info.length
 const min=info.values?.[0]??info.min,max=info.values?.at(-1)??info.max
 const limit=value===min?' · 최소':value===max?' · 최대':''
 if(info.key==='repeat')return (item.options.repeat||1)+'칸 · '+value/1000+' m'+limit
 if(info.key==='floors')return value+'층'+limit
 if(info.rises)return info.label+' '+value/1000+' m'+limit
 if(info.key==='walkHeightMm')return (value?'턱 '+value/10+' cm':'턱 없음')+limit
 return info.label+' '+(info.values||root.AtlasSizes?.axes(item.code)?value/1000:Math.round(value/100)/10)+' m'+limit
}
function draw(item,info,view,scale,project,grips,placeGrip){
 const {axis,extra,key}=info
 const {ends,angle}=endpoints(item,info,view,scale,project)
 const show=i=>axis===2||info.fixedStart?i:!info.onlySide||info.onlySide===(i?1:-1)
 for(let i=0;i<2;i++)if(show(i)){
  ends[i]=placeGrip(ends[i],axis)
  grips.push(ends[i])
 }
 const color=['#12695e','#315790','#a35e0a'][axis]
 const instruction=axis===2?'위아래로 끌기':info.fixedStart?'차도 쪽은 고정하고 바깥쪽 폭 조절':info.centered?'가운데 기준으로 조절':
  info.onlySide?'반대편 고정':'이쪽 끝만 조절 · Alt(Option)를 누르면 양쪽 대칭'
 const line='<path d="M'+ends[0].join(' ')+'L'+ends[1].join(' ')+'" stroke="'+color+'" stroke-dasharray="'+5/scale+' '+4/scale+'" stroke-width="'+1.6/scale+'"/>'
 return line+ends.map((p,i)=>!show(i)?'':knob(p,angle,scale,color,'data-axis="'+axis+'" data-grip="'+key+'" data-side="'+(i?1:-1)+'"'+
  (extra?'':' data-end="'+(i?1:-1)+'"'),label(item,info)+' · '+instruction)).join('')
}
// A round grip with an arrow on both sides along `angle`.
function knob(p,angle,scale,color,data,title){
 return '<g transform="translate('+p.join(' ')+') scale('+1/scale+') rotate('+angle*180/Math.PI+')" '+data+' pointer-events="all" class="extent">'+
  '<title>'+title+'</title><circle r="14" fill="transparent"/>'+
  '<circle r="9" fill="'+color+'" stroke="#fff" stroke-width="2"/><path d="M-2 -3 -5 0 -2 3M2 -3 5 0 2 3" fill="none" stroke="#fff" stroke-width="1.6" stroke-linejoin="round"/></g>'
}
// Project screen motion onto the true unpadded axis. For single-ended
// stretches move the centre by half of the snapped delta, in local axes.
function delta(item,axis,dx,dy,view,scale,project){
 if(axis===2)return -dy/(scale*(globalThis.AtlasBearing?.h??1))
 const [u,v]=project(axisVector(item,axis,1),view)
 return (dx*u+dy*v)/(scale*(u*u+v*v))
}
function resized(item,info,side,travel,dy){
 const {axis,length,key,step,min,max,values,centered}=info
 const wanted=length+side*travel*(centered?2:1)
 let value,shift=0
 // The height it had stays within reach between two steps.
 if(info.rises)value=[length,G.lotHeight(wanted,step)].reduce((a,b)=>Math.abs(b-wanted)<Math.abs(a-wanted)?b:a)
 else if(key==='walkHeightMm')value=values[clamp(values.indexOf(length)+Math.round(-dy/20),0,values.length-1)]
 else if(key==='floors')value=clamp(item.options.floors+Math.round(travel/step),min,max)
 else if(values)value=values.reduce((a,b)=>Math.abs(b-wanted)<Math.abs(a-wanted)?b:a)
 else{
  // A drawn lot or road joint can end between grid lines. Quantize the
  // displacement, and preserve a seeded tree height until it really changes.
  const ticks=Math.round((wanted-length)/step)
  if(!ticks&&key==='heightMm')return {...item,position:[...item.position],options:{...item.options}}
  const base=key==='heightMm'&&!root.AtlasSizes?.axes(item.code)?Math.round(length/step)*step:length
  const snapped=base+ticks*step
  const span=clamp(snapped,min,max)
  value=key==='repeat'?span/step:span
  if(!centered&&axis!==2)shift=side*(span-length)/2
 }
 const offset=axisVector(item,axis,shift)
 const position=item.position.map((v,i)=>v+offset[i])
 const options={...item.options,[key]:value}
 if(key==='lengthMm')delete options.repeat
 if(item.code==='road.straight'&&key==='lengthMm'&&item.options.lengthMm==null&&value%MODULE===0){
  delete options.lengthMm
  options.repeat=value/MODULE
 }
 return {...item,position,options}
}
root.AtlasHandles={spans,spots,draw,knob,delta,resized,measure,label}
})(globalThis)
