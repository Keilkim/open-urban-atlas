// Lighting lives in the scene. Keep the source palette, asset keys and library
// previews intact while the editor scrubs through daylight.
globalThis.AtlasDaylight=(()=>{
'use strict'
const presets={
 day:{time:0,sunX:-37,sunY:9,shadow:23,lamps:0,windows:0,tint:26},
 dusk:{time:50,sunX:-92,sunY:25,shadow:53,lamps:58,windows:56,tint:13},
 night:{time:100,sunX:-38,sunY:26,shadow:20,lamps:92,windows:88,tint:24}
}
function read(raw){
 const out={}
 for(const k of Object.keys(presets.day)){
  if(!Number.isInteger(raw?.[k])||raw[k]>(k.startsWith('sun')?101:100)||raw[k]<(k.startsWith('sun')?-101:0))
   throw Error('환경의 빛 설정을 확인하세요.')
  out[k]=raw[k]
 }
 if(Math.hypot(out.sunX,out.sunY)>101)throw Error('빛의 위치를 확인하세요.')
 if(Object.hasOwn(raw,'color'))out.color=AtlasInks.hex(raw.color)
 return out
}
// The pad shows screen directions. Store the sun in the street coordinate
// system so rotating the camera also rotates the direction on the pad.
const rot=(point,angle)=>(globalThis.AtlasBearing||Recipes).rot(point,angle)
function pad(e,view){
 const [a,b]=rot([e.sunX,e.sunY],view-45)
 return [(a-b)*Math.SQRT1_2,(a+b)*Math.SQRT1_2]
}
function sun(x,y,view){
 const k=Math.SQRT1_2*100/Math.max(100,Math.hypot(x,y))
 const [a,b]=rot([(y+x)*k,(y-x)*k],45-view)
 return {sunX:Math.round(a),sunY:Math.round(b)}
}
const rgb=c=>c.slice(1).match(/../g).map(x=>parseInt(x,16))
const hex=c=>'#'+c.map(x=>Math.min(255,Math.max(0,Math.round(x))).toString(16).padStart(2,'0')).join('')
function mix(a,b,f){
 const end=rgb(b)
 return hex(rgb(a).map((v,i)=>v+(end[i]-v)*f))
}
const three=(a,b,c,t)=>t<=.5?mix(a,b,t*2):mix(b,c,t*2-1)
// Learn extra face colours (including shaded aprons and ramp wings) once
// per visible definition. Do not rescan the SVG while scrubbing.
const catalogue=new WeakMap()
function materials(list){
 let result=catalogue.get(list)
 if(result&&!result.pending)return result
 result=new Set()
 const seen=new Set()
 function scan(key,html){
  if(seen.has(key||html))return
  seen.add(key||html)
  const node=key&&document.getElementById(key)
  if(node?.hasAttribute('data-art-pending'))result.pending=true
  const markup=html||node?.innerHTML||''
  for(const match of markup.matchAll(/ (?:fill|stroke)="(#[a-f0-9]{6})"/gi)){
   result.add(match[1])
   if(result.size>400)break
  }
 }
 for(const p of list){
  scan(p.key,p.html)
  if(p.children)for(const ref of p.children)scan(ref)
  if(result.size>400)break
 }
 catalogue.set(list,result)
 return result
}
const lampColor=e=>e.color||three('#ffae56','#fff3c3','#9ad9ff',e.tint/100)
function nightColor(c){
 const channels=rgb(c)
 const lum=channels[0]*.27+channels[1]*.62+channels[2]*.11
 return hex(channels.map((x,i)=>[6,13,28][i]+[.22,.29,.39][i]*(x*.65+lum*.35)))
}
function colors(scene,list){
 const {time,tint,windows,lamps}=scene.environment,t=time/100,s=scene.style
 const light=lampColor(scene.environment)
 const room=scene.environment.color||three('#ffb754','#ffe8ac','#b5e3ff',tint/100)
 const sky=three('#f1f6fc','#e4c3b4','#101b33',t)
 const fills={},strokes={},rooms=[]
 function tone(c){
  const channels=rgb(c)
  const amber=hex(channels.map((x,i)=>x*[.94,.72,.63][i]+[18,13,23][i]))
  return three(c,amber,nightColor(c),t)
 }
 for(const c of new Set([...Object.values(s),...materials(list)])){
  if(typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c))fills[c]=strokes[c]=tone(c)
 }
 const diagram=AtlasInks.current(scene).mode==='diagram'
 if(diagram){
  fills[s.roadFill]=three(s.roadFill,'#99838a','#2c3b55',t)
  fills[s.sidewalkFill]=three(s.sidewalkFill,'#e9bca6','#51647e',t)
  fills[s.buildingFill]=three(s.buildingFill,'#b89390','#354b69',t)
  fills[s.roofFill]=three(s.roofFill,'#967e88','#50668b',t)
  // Limbs and clothing are drawn with wide strokes in the figure models.
  fills[s.personFill]=strokes[s.personFill]=three(s.personFill,'#ffe7ad','#d3b277',t)
 }
 // Separate room circuits give a stable pattern across changes in brightness.
 const glass=three(s.windowFill,'#987c84','#20354f',t)
 for(const gain of [0,.46,.81,1,1.13])rooms.push(mix(glass,room,Math.min(1,windows*gain/100)))
 const bulb=mix(tone('#fff5df'),light,lamps/100)
 const stripe=three(s.laneMarking,'#ffebd9','#a7bfdc',t)
 return {sky,light,room,rooms,bulb,fills,strokes,stripe}
}
// Scoping variables to #draw allows a single definition to serve the map
// and its unlit thumbnails. The exported SVG gets literal colours instead.
const paint=['zebra','stop','diagonal','lane-divider','crossing-ahead','center-line','edge-left','edge-right','arrow-straight','arrow-left','arrow-right','arrow-straight-left','arrow-straight-right','arrow-left-right']
function stylesheet(c){
 let rules='',values=''
 function add(attr,selector,key,value,fallback){
  rules+=':is(.unit,.cityShape) '+selector+'{'+attr+':var(--'+key+','+fallback+')}'
  values+='--'+key+':'+value+';'
 }
 for(const [attr,table] of [['fill',c.fills],['stroke',c.strokes]]){
  for(const [k,v] of Object.entries(table))add(attr,'['+attr+'="'+k+'"]',attr+k.slice(1),v,k)
 }
 rules+=paint.map(k=>'#draw [data-ground="'+k+'"]').join(',')+'{fill:var(--mark)}'
 values+='--mark:'+c.stripe+';'
 return {rules,values}
}
const gradient=(id,color,hot,focus=.5)=>'<radialGradient id="'+id+'" fx="'+focus+'">'+
 '<stop stop-color="'+(hot?'#fffef5':color)+'"/><stop offset=".18" stop-color="'+color+'" stop-opacity=".76"/>'+
 '<stop offset=".6" stop-color="'+color+'" stop-opacity=".25"/><stop offset="1" stop-color="'+color+'" stop-opacity="0"/></radialGradient>'
// Lens centres in the vehicle models, in mm [x, height, lateral offsets].
// The local +X axis always points down the road, even at an oblique bearing.
const vehicleLamps={
 'vehicle.car':{front:[2141,605,[-542,542]],rear:[-2141,592,[-512,512]],reach:5200,core:88},
 'vehicle.taxi':{front:[2241,605,[-542,542]],rear:[-2241,592,[-512,512]],reach:5200,core:88},
 'vehicle.bus':{front:[4800,792,[-866,866]],rear:[-4800,908,[-968,968]],reach:6100,core:120},
 'vehicle.truck':{front:[2700,904,[-739,739]],rear:[-2700,571,[-729,197]],reach:5600,core:92},
 'vehicle.motorcycle':{front:[645,919,[0]],rear:[-996,958,[0]],reach:4100,core:76},
 'vehicle.bicycle':{front:[546,723,[0]],rear:[-643,716,[0]],reach:2900,core:48}
}
const hasVehicleLights=code=>Object.hasOwn(vehicleLamps,code)
const vehicleLights=(code,options)=>options.vehicleLights??(code!=='vehicle.bicycle'||options.rider===true)
// Use the same front plane as AtlasExtrude. A lamp behind the solid casts
// light on the pavement but its bright centre cannot shine through the back.
function drawingLights(o,angle){
 const front=rot([1,1],45-angle)[1]>0
 const {g=1,h=1}=globalThis.AtlasBearing||{}
 const core=Math.min(145,Math.min(o.widthMm,o.heightMm)*.042)
 const project=(x,y,z)=>{
  const [a,b]=rot([x,y],angle-45)
  return [(a-b)*.8660254,(a+b)/2*g-z*h]
 }
 return (o.lights||[]).map(point=>{
  const [u,v]=AtlasExtrude.map(o,point),x=u-o.widthMm/2,y=o.depthMm/2,h=o.heightMm-v
  const radius=Math.min(3400,core*4+h*.82)
  return {front,core,radius,source:project(x,y,h),pool:project(x,y+radius*.25,0)}
 })
}
function lighting(scene,list,project,variant){
 const e=scene.environment
 if(!e)return null
 const c=colors(scene,list),{rules,values}=stylesheet(c)
 let gradients=gradient('lightPool',c.light,false)+gradient('lampGlow',c.light,true)+gradient('shopPool',c.room,false)
 const cached=materials(list),key=[scene.view,globalThis.AtlasBearing?.pitch,e.sunX,e.sunY].join()
 if(e.shadow&&(cached.key!==key||cached.terrain!==scene.terrain)){
  cached.cast=AtlasSunCast.draw(list,scene.view,-e.sunX*.014,-e.sunY*.014,variant,scene.terrain)
  cached.terrain=scene.terrain
  cached.key=key
 }
 const cast=e.shadow?cached.cast:null
 const floor=[],halos=new Map(),boxes=[]
 if(cast?.box){
  floor.push('<g data-shadow="sun" fill="#0b1731" opacity="'+e.shadow*.0065+'">'+cast.html+'</g>')
  boxes.push(cast.box)
 }
 const offset=(p,u,v,z)=>{
  const [x,y]=project([u,v,z],p.angle)
  if(!p.vehicleMatrix)return [x,y]
  const [a,b,c,d]=p.vehicleMatrix
  return [a*x+c*y,b*x+d*y]
 }
 const local=(p,u,v,z)=>{
  const [x,y]=offset(p,u,v,z)
  return [Math.round(p.x+x),Math.round(p.y+y)]
 }
 function pool([x,y],w,kind,gain){
  const h=Math.round(w*.577*(globalThis.AtlasBearing?.g??1))
  boxes.push([x-w,y-h,w*2,h*2])
  floor.push('<ellipse cx="'+x+'" cy="'+y+'" rx="'+w+'" ry="'+h+'" fill="url(#'+kind+')" opacity="'+gain+'"/>')
 }
 let vehicleGradients=false
 function lightVehicle(p){
  if(!vehicleGradients){
   const white=mix(c.light,'#f4fbff',.55)
   gradients+=gradient('headlightPool',white,false,.18)+gradient('headlightGlow',white,true)+gradient('tailGlow','#ff4234',false)
   vehicleGradients=true
  }
  const {front,rear,reach,core}=vehicleLamps[p.code]
  const [ux,uy]=offset(p,1,0,0),[vx,vy]=offset(p,0,1,0)
  // Project each pool with the roadway. The offset focus places its brightest
  // point just ahead of the bumper. Include the rotated extents in exports.
  const rx=reach/2,ry=reach*.23,cx=front[0]+rx
  const w=Math.ceil(Math.hypot(ux*rx,vx*ry)),h=Math.ceil(Math.hypot(uy*rx,vy*ry))
  let beams=''
  for(const y of front[2]){
   const [a,b]=local(p,cx,y,0)
   boxes.push([a-w,b-h,w*2,h*2])
   beams+='<ellipse cx="'+cx+'" cy="'+y+'" rx="'+rx+'" ry="'+ry+'"/>'
  }
  floor.push('<g data-headlight-beam="'+p.instanceId+'" transform="matrix('+[ux,uy,vx,vy,p.x,p.y].join(' ')+
   ')" fill="url(#headlightPool)" opacity="'+e.lamps*.0055+'">'+beams+'</g>')
  // Only the facing lenses shine through. In profile, show the near corner
  // of each end without projecting the far light through the body.
  const facing=p.vehicleMatrix?project([1,0,0],p.angle)[1]:uy
  const profile=Math.abs(facing)<1e-8
  let glow=''
  for(const end of [front,rear]){
   const tail=end===rear,[x,z,offsets]=end
   if(!profile&&(tail?facing>0:facing<0))continue
   const r=core*(tail?6:9),half=offsets.length===1?0:core
   for(const y of offsets){
    if(profile&&y*vy<0)continue
    const [a,b]=local(p,x,y,z)
    boxes.push([a-r,b-r,2*r,2*r])
    glow+='<g transform="translate('+a+' '+b+')"><circle r="'+r+'" fill="url(#'+(tail?'tailGlow':'headlightGlow')+')"/>'+
     '<path d="M'+[-vx*half,-vy*half]+'L'+[vx*half,vy*half]+'" stroke="'+(tail?'rgb(255,89,61)':'rgb(255,254,235)')+
     '" stroke-width="'+core*(tail?1.5:1.8)+'" stroke-linecap="round"/></g>'
   }
  }
  halos.set(p.instanceId,'<g data-vehicle-light="'+p.instanceId+'" opacity="'+e.lamps/100+'">'+glow+'</g>')
 }
 for(const p of list){
  if(e.lamps&&hasVehicleLights(p.code)&&vehicleLights(p.code,p.options))lightVehicle(p)
  if(e.lamps&&p.code==='street_furniture.streetlight'){
   const [x,y]=local(p,0,1443,5450)
   pool(local(p,0,1443,0),4540,'lightPool',e.lamps*.007)
   const r=980+e.lamps*11
   halos.set(p.instanceId,'<g transform="translate('+x+' '+y+')" opacity="'+e.lamps/100+'">'+
    '<circle r="'+r+'" fill="url(#lampGlow)"/><ellipse rx="335" ry="138" fill="#fff9df"/></g>')
   boxes.push([x-r,y-r,r*2,r*2])
  }
  const model=scene.drawings?.[p.code]
  if(e.lamps&&model?.lights?.length){
   let glow=''
   for(const light of drawingLights({...model,...p.options},p.angle)){
    const {front,core,radius,source:[sx,sy],pool:[gx,gy]}=light
    pool([p.x+gx,p.y+gy],radius,'lightPool',e.lamps*.006)
    if(!front)continue
    const x=p.x+sx,y=p.y+sy,r=core*9
    boxes.push([x-r,y-r,r*2,r*2])
    glow+='<g data-facility-light="" transform="translate('+x+' '+y+')" opacity="'+e.lamps/100+'">'+
     '<circle r="'+r+'" fill="url(#lampGlow)"/><circle r="'+core+'" fill="rgb(255,251,227)"/></g>'
   }
   if(glow)halos.set(p.instanceId,glow)
  }
  if(e.windows&&p.options.buildingType){
   const {type,w,d}=AtlasBuildings.spec(p.options)
   if(type==='complex'){
    for(const b of p.sitePlan?.blocks||[])pool(local(p,b.x,b.y+b.d/2,0),2190,'shopPool',e.windows*.0034)
    continue
   }
   const shops=type==='retail'||type==='officetel'
   const count=shops?Math.max(1,Math.round(w/4250)):1
   for(let i=0;i<count;i++)pool(local(p,w*((i+.5)/count-.5),d/2,0),shops?3330:2190,'shopPool',e.windows*(shops?.0057:.0034))
  }
 }
 const vars=values+'--spill:url(#shopPool);--bounce:'+e.windows*.0048+';'+c.rooms.map((v,k)=>'--room'+k+':'+v+';').join('')+'--bulb:'+c.bulb
 return {c,gradients,rules,vars,boxes,halos,bounce:e.windows*.0048,floor:floor.join('')}
}
function apply(fx,canvas,draw,defs){
 const css=fx?'<style>'+fx.rules+'</style>'+fx.gradients:''
 if(defs._style!==css){defs.innerHTML=css;defs._style=css}
 if(fx)draw.setAttribute('style',fx.vars)
 else draw.removeAttribute('style')
 canvas.style.backgroundColor=fx?.c.sky||''
}
function bake(markup,fx){
 markup=markup.replaceAll('fill="var(--spill,none)" opacity="var(--bounce,0)"',fx?
  'fill="url(#shopPool)" opacity="'+fx.bounce+'"':'fill="none" opacity="0"')
 if(!fx)return markup.replace(/fill="var\(--(?:room[0-4]|bulb),(none|#[a-f0-9]{6})\)"/gi,'fill="$1"')
 const {fills,strokes,rooms,bulb,stripe}=fx.c
 return markup.replace(/ (fill|stroke)="(#[a-f0-9]{6})"/gi,(all,attr,color)=>{
  const next=(attr==='fill'?fills:strokes)[color]
  return next?' '+attr+'="'+next+'"':all
 }).replace(/fill="var\(--(room[0-4]|bulb),(?:none|#[a-f0-9]{6})\)"/gi,(_,key)=>
  'fill="'+(key==='bulb'?bulb:rooms[key.at(-1)])+'"')
 .replace(/fill="#[a-f0-9]{6}"([^>]* data-ground="([a-z-]+)")/gi,
  (all,after,kind)=>paint.includes(kind)?'fill="'+stripe+'"'+after:all)
}
// The building's own paving covers the light on the public ground layer.
function apron(item,angle){
 if(rot([1,1],45-angle)[1]<=0)return ''
 const {w,d,type}=AtlasBuildings.spec(item.options),shops=['retail','officetel'].includes(type)
 const count=shops?Math.max(1,Math.round(w/4250)):1,g=globalThis.AtlasBearing?.g??1
 return Array.from({length:count},(_,i)=>{
  const [x,y]=rot([(i+.5)*w/count-w/2,d/2],angle-45)
  return '<ellipse pointer-events="none" cx="'+Math.round((x-y)*.8660254)+'" cy="'+Math.round((x+y)/2*g)+
   '" rx="'+(shops?3000:2000)+'" ry="'+Math.round((shops?1732:1155)*g)+'" fill="var(--spill,none)" opacity="var(--bounce,0)"/>'
 }).join('')
}
return {presets,read,pad,sun,lighting,apply,bake,apron,lampColor,drawingLights,nightColor,hasVehicleLights,vehicleLights}
})()
