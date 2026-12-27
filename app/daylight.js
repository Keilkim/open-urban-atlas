// Lighting lives in the scene. Keep the source palette, asset keys and library
// previews intact while the editor scrubs through daylight.
globalThis.AtlasDaylight=(()=>{
'use strict'
const presets={
 day:{time:0,sunX:-37,sunY:9,shadow:23,lamps:0,windows:0,tint:26},
 dusk:{time:50,sunX:-92,sunY:25,shadow:53,lamps:58,windows:56,tint:13},
 night:{time:100,sunX:-38,sunY:26,shadow:20,lamps:92,windows:88,tint:24}
}
// The time strip runs from six in the morning to midnight, in minutes. The hour
// and the brightness are optional, so that a scene from before reads the same.
const first=360,last=1440,moonrise=1125,even=50
function read(raw){
 const out={}
 const whole=(k,low,high)=>{
  if(!Number.isInteger(raw?.[k])||raw[k]>high||raw[k]<low)throw Error('환경의 빛 설정을 확인하세요.')
  out[k]=raw[k]
 }
 for(const k of Object.keys(presets.day))k.startsWith('sun')?whole(k,-101,101):whole(k,0,100)
 if(Math.hypot(out.sunX,out.sunY)>101)throw Error('빛의 위치를 확인하세요.')
 if(Object.hasOwn(raw,'brightness'))whole('brightness',0,100)
 if(Object.hasOwn(raw,'clock'))whole('clock',first,last)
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
// What belongs to an hour: minute, sky, shadow, lamps, windows, lamp colour.
// The shadows are gone for the moment in which the moon takes over from the sun.
const hours=[
 [360,40,30,24,30,13],[420,22,40,0,8,16],[480,10,36,0,0,20],[600,0,27,0,0,26],[840,0,23,0,0,26],
 [960,12,34,0,0,22],[1020,28,46,10,16,17],[1080,50,53,58,56,13],[moonrise,68,0,80,76,16],
 [1170,80,14,88,84,20],[1320,100,20,92,88,24],[last,100,20,92,60,24]
]
const order=['time','shadow','lamps','windows','tint']
// Both rise in the east and pass high behind the drawing, whichever way it is
// turned. A length alone is that highest point, seen from the present side.
const east=length=>[length*.965,length*.262]
const paths=[
 [[first,east(95)],[480,east(81)],[600,east(47)],[720,12],[840,[-37,9]],[1080,[-92,25]],[moonrise,[-97,26]]],
 [[moonrise,east(100)],[1230,36],[1320,[-38,26]],[last,[-72,33]]]
]
const span=(list,minute)=>{
 const i=Math.max(1,list.findIndex(k=>k[0]>=minute)),a=list[i-1],b=list[i]
 return [a,b,(minute-a[0])/(b[0]-a[0])]
}
// A smooth line through given points that never swings beyond them.
function curve(points){
 const steps=points.slice(1).map(([x,y],i)=>[x-points[i][0],(y-points[i][1])/(x-points[i][0])])
 const slopes=points.map((_,i)=>{
  const [a,b]=[steps[i-1],steps[i]]
  if(!a||!b)return (a||b)[1]
  return a[1]*b[1]<=0?0:3*(a[0]+b[0])/((2*b[0]+a[0])/a[1]+(b[0]+2*a[0])/b[1])
 })
 return x=>{
  const i=Math.max(1,points.findIndex(p=>p[0]>=x))-1,[wide,rise]=steps[i],d=x-points[i][0],t=d/wide
  return points[i][1]+d*(rise*t*(3-2*t)+(1-t)*(slopes[i]*(1-t)-slopes[i+1]*t))
 }
}
// The place of the light at an hour as seen on the screen: its angle from
// straight behind the drawing, clockwise positive, and the length of a shadow.
let ways={}
function path(minute,view){
 if(ways.view!==view){
  const turn=Math.PI*2,near=a=>a-Math.round(a/turn)*turn
  ways={view,all:paths.map(list=>{
   const angles=[],lengths=[]
   let last=0
   for(const [at,p] of list){
    const [x,y]=p.length?pad({sunX:p[0],sunY:p[1]},view):[0,-p],to=Math.atan2(x,-y),before=angles.at(-1)
    // Never through the front, but the short way between two spots of one side.
    const way=before?p.length&&last.length?near(to-before[1]):to-near(before[1]):to
    angles.push([at,(before?.[1]||0)+way])
    lengths.push([at,Math.hypot(x,y)])
    last=p
   }
   return [curve(angles),curve(lengths)]
  })}
 }
 return ways.all[+(minute>=moonrise)].map(f=>f(minute))
}
const usual=(minute,k)=>{
 const [a,b,f]=span(hours,minute),i=order.indexOf(k)+1
 return Math.round(a[i]+(b[i]-a[i])*f)
}
// The hour of a scene. One from before the strip only knows its sky.
function clock(e){
 if(e.clock!=null)return e.clock
 const list=hours.filter(h=>h[0]>=840&&h[0]<=1320),i=Math.max(1,list.findIndex(h=>h[1]>=e.time)),[a,b]=[list[i-1],list[i]]
 return Math.round((a[0]+(b[0]-a[0])*(e.time-a[1])/(b[1]-a[1]))/10)*10
}
function at(minute,view){
 const [angle,length]=path(minute,view),e=sun(length*Math.sin(angle),-length*Math.cos(angle),view)
 for(const k of order)e[k]=usual(minute,k)
 if(clock(e)!==minute)e.clock=minute
 return e
}
// Move the strip. Lamps, windows and shadows that were set by hand stay as they
// are, everything else goes with the hour.
function travel(e,minute,view){
 const next=at(minute,view),hour=clock(e)
 const before=k=>{
  const {day,dusk,night}=presets,t=e.time/50
  return Math.round(t<1?day[k]+(dusk[k]-day[k])*t:dusk[k]+(night[k]-dusk[k])*(t-1))
 }
 for(const k of order.slice(1)){
  const old=e.clock==null&&(k==='lamps'||k==='windows'?before(k)===e[k]:Object.values(presets).some(p=>p[k]===e[k]))
  if(e[k]!==usual(hour,k)&&!old)next[k]=e[k]
 }
 for(const k of ['color','brightness'])if(e[k]!=null)next[k]=e[k]
 return next
}
// Brighter opens the dark colours first, so that a night can be read. Darker
// also takes the light out of white paper. A lamp keeps its light.
function exposure(e){
 const b=((e.brightness??even)-even)/50
 if(!b)return c=>c
 const power=2**(-1.2*b),gain=b<0?1+.35*b:1
 return (c,lamp=false)=>hex(rgb(c).map(x=>255*(x/255)**power*(lamp?1:gain)))
}
const rgb=c=>c.slice(1).match(/../g).map(x=>parseInt(x,16))
const hex=c=>'#'+c.map(x=>Math.min(255,Math.max(0,Math.round(x))).toString(16).padStart(2,'0')).join('')
function mix(a,b,f){
 const end=rgb(b)
 return hex(rgb(a).map((v,i)=>v+(end[i]-v)*f))
}
const three=(a,b,c,t)=>t<=.5?mix(a,b,t*2):mix(b,c,t*2-1)
// A window, door or sign of the user's own building that shines at night. The
// key names its circuit, its colour by day and, for a sign, the colour it has
// lit up; see extrude.js.
const litFill=/fill="var\(--(lit[0-4]-[a-f0-9]{6}(?:-[a-f0-9]{6})?),(#[a-f0-9]{6})\)"/gi
const gains=[0,.46,.81,1,1.13]
function litColor(key,windows,tone,room){
 const [circuit,own,hue]=key.split('-')
 return mix(tone('#'+own),hue?mix('#'+hue,'#ffffff',.16):room,Math.min(1,windows*gains[circuit.at(-1)]/100))
}
// The night view of the drawing dialog, outside any scene: `windows` 0..100.
function night(html,windows=90,room='#ffdf9e'){
 return html.replace(litFill,(_,key)=>'fill="'+litColor(key.toLowerCase(),windows,nightColor,room).replace('#','%')+'"')
  .replace(/#[a-f0-9]{6}/gi,nightColor).replace(/fill="%/g,'fill="#')
}
// Drawing programs do not know the variables of the scene.
const plain=html=>html.replace(litFill,(_,key,own)=>'fill="'+own+'"')
// Learn extra face colours (including shaded aprons and ramp wings) once
// per visible definition. Do not rescan the SVG while scrubbing.
// Every step of the hand makes a new list of mostly the same things, so remember the
// colours of each definition and each piece of ground as well.
const catalogue=new WeakMap(),shapes=new WeakMap(),grounds=new Map()
let kept=0
function painted(markup){
 const colors=new Set(),lit=new Set()
 for(const [,key] of markup.matchAll(litFill))lit.add(key)
 for(const match of markup.matchAll(/ (?:fill|stroke)="(#[a-f0-9]{6})"/gi)){
  colors.add(match[1])
  if(colors.size>400)break
 }
 return {colors,lit}
}
function materials(list){
 let result=catalogue.get(list)
 if(result&&!result.pending)return result
 result=new Set()
 result.lit=new Set()
 const seen=new Set()
 function scan(key,html){
  if(seen.has(key||html))return
  seen.add(key||html)
  const node=key&&document.getElementById(key),pending=node?.hasAttribute('data-art-pending')
  if(pending)result.pending=true
  const known=html?grounds:shapes,at=html||node
  if(!at)return
  let own=pending?null:known.get(at)
  if(!own){
   own=painted(html||node.innerHTML)
   if(html&&(kept+=html.length)>8e6){grounds.clear();kept=html.length}
   if(!pending)known.set(at,own)
  }
  for(const key of own.lit)result.lit.add(key)
  for(const color of own.colors){
   result.add(color)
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
 const expose=exposure(scene.environment),blend=(a,b,c)=>expose(three(a,b,c,t))
 const light=lampColor(scene.environment)
 const room=scene.environment.color||three('#ffb754','#ffe8ac','#b5e3ff',tint/100)
 const sky=blend('#f1f6fc','#e4c3b4','#101b33')
 const fills={},strokes={},rooms=[]
 function shade(c){
  const channels=rgb(c)
  const amber=hex(channels.map((x,i)=>x*[.94,.72,.63][i]+[18,13,23][i]))
  return three(c,amber,nightColor(c),t)
 }
 const tone=c=>expose(shade(c))
 for(const c of new Set([...Object.values(s),...materials(list)])){
  if(typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c))fills[c]=strokes[c]=tone(c)
 }
 const diagram=AtlasInks.current(scene).mode==='diagram'
 if(diagram){
  fills[s.roadFill]=blend(s.roadFill,'#99838a','#2c3b55')
  fills[s.sidewalkFill]=blend(s.sidewalkFill,'#e9bca6','#51647e')
  fills[s.buildingFill]=blend(s.buildingFill,'#b89390','#354b69')
  fills[s.roofFill]=blend(s.roofFill,'#967e88','#50668b')
  // Limbs and clothing are drawn with wide strokes in the figure models.
  fills[s.personFill]=strokes[s.personFill]=blend(s.personFill,'#ffe7ad','#d3b277')
 }
 // Separate room circuits give a stable pattern across changes in brightness.
 const glass=three(s.windowFill,'#987c84','#20354f',t)
 for(const gain of gains)rooms.push(mix(expose(glass),expose(room,true),Math.min(1,windows*gain/100)))
 const lit={},shine=key=>litColor(key.toLowerCase(),windows,tone,expose(room,true))
 for(const key of materials(list).lit)lit[key]=shine(key)
 const bulb=mix(tone('#fff5df'),light,lamps/100)
 const stripe=blend(s.laneMarking,'#ffebd9','#a7bfdc')
 return {sky,light,room,rooms,bulb,fills,strokes,stripe,tone,lit,shine}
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
 const project=(x,y,z)=>{
  const [a,b]=rot([x,y],angle-45)
  return [(a-b)*.8660254,(a+b)/2*g-z*h]
 }
 return (o.lights||[]).map((_,index)=>{
  const profile=AtlasExtrude.lightProfile(o,index)
  const {x,y,z,dx,dy}=profile
  return {...profile,front,source:project(x,y,z),pool:project(x+dx,y+dy,0)}
 })
}
function lighting(scene,list,project,variant){
 const e=scene.environment
 if(!e)return null
 const c=colors(scene,list),{rules,values}=stylesheet(c)
 let gradients=gradient('lightPool',c.light,false)+gradient('lampGlow',c.light,true)+gradient('shopPool',c.room,false)
 const lampColors=new Set()
 const cached=materials(list),key=[scene.view,globalThis.AtlasBearing?.pitch,e.sunX,e.sunY].join()
 const openings=list.filter(p=>p.opening),dx=-e.sunX*.014,dy=-e.sunY*.014,flat=q=>project(q,scene.view)
 // What stands on a raised lot casts its shadow there, and past the edge on the
 // street. The street itself is painted before the lots, so no wall gets any.
 const blocks=list.filter(p=>p.raised),tops=new Map(blocks.map(b=>[b,[]]))
 if((e.shadow||openings.length)&&(cached.key!==key||cached.terrain!==scene.terrain)){
  const street=list.filter(p=>!p.pit),cast=(list,level)=>AtlasSunCast.draw(list,scene.view,dx,dy,variant,scene.terrain,null,level)
  cached.cast=cast(street,blocks.length?p=>(p.raised?p:p.on)?.low:undefined)
  // Without shadows as well: the slider asks for these lists as soon as it leaves 0.
  const near=blocks.length&&AtlasSunCast.near(street,dx,dy,variant)
  cached.tops=near?blocks.map(b=>cast(near(b),()=>b.top)):[]
  cached.wells=new Map(openings.map(({instanceId:id,opening})=>[id,{...AtlasStreams.shade(opening.beds,flat,dx,dy),
   low:cast(list.filter(p=>p.pit===id&&!p.above&&!p.sunk).map(p=>({...p,ground:5}))).html}]))
  cached.walls=globalThis.AtlasWallShade?.cast(list,scene.view,dx,dy,variant,scene.terrain,scene.drawings,globalThis.AtlasCovers?.of)
  cached.terrain=scene.terrain
  cached.key=key
 }
 const cast=e.shadow?cached.cast:null,sunless='<g data-shadow="sun" fill="#0b1731" opacity="'+e.shadow*.0065+'">'
 const pools=[],halos=new Map(),boxes=[],low=new Map(openings.map(p=>[p.instanceId,[]]))
 // What stands below the street and reaches over it is there twice, see openings.js.
 const twice=new Set(list.filter(p=>p.pit&&p.above).map(p=>p.instanceId))
 const halo=(p,html)=>{
  if(!p.pit||p.above)halos.set(p.instanceId,html)
  else if(!twice.has(p.instanceId+'/above'))halos.set(p.instanceId,'<g clip-path="url(#'+p.pit+')">'+html+'</g>')
 }
 if(cast?.box)boxes.push(cast.box)
 if(e.shadow)for(const [i,b] of blocks.entries())if(cached.tops[i].html)tops.get(b).push(sunless+cached.tops[i].html+'</g>')
 // Light lies on the level where its lamp stands.
 function lay(p,box,html){
  if(p.pit)low.get(p.pit).push(html)
  else if(!p.on)pools.push(html)
  else for(const b of AtlasTerraces.level(blocks,p,box))tops.get(b).push(html)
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
 function pool(p,[x,y],w,kind,gain){
  if(p.above)return
  const h=Math.round(w*.577*(globalThis.AtlasBearing?.g??1))
  const box=[x-w,y-h,w*2,h*2]
  boxes.push(box)
  lay(p,box,'<ellipse cx="'+x+'" cy="'+y+'" rx="'+w+'" ry="'+h+'" fill="url(#'+kind+')" opacity="'+gain+'"/>')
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
  if(!p.above)lay(p,[p.x-2*reach,p.y-2*reach,4*reach,4*reach],'<g data-headlight-beam="'+p.instanceId+'" transform="matrix('+[ux,uy,vx,vy,p.x,p.y].join(' ')+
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
  halo(p,'<g data-vehicle-light="'+p.instanceId+'" opacity="'+e.lamps/100+'">'+glow+'</g>')
 }
 for(const p of list){
  if(e.lamps&&hasVehicleLights(p.code)&&vehicleLights(p.code,p.options))lightVehicle(p)
  if(e.lamps&&p.code==='street_furniture.streetlight'){
   const [x,y]=local(p,0,1443,5450)
   pool(p,local(p,0,1443,0),4540,'lightPool',e.lamps*.007)
   const r=980+e.lamps*11
   halo(p,'<g transform="translate('+x+' '+y+')" opacity="'+e.lamps/100+'">'+
    '<circle r="'+r+'" fill="url(#lampGlow)"/><ellipse rx="335" ry="138" fill="#fff9df"/></g>')
   boxes.push([x-r,y-r,r*2,r*2])
  }
  // A footbridge has lamps in its railing. Their light lies on the deck and the
  // stairs, so it is painted with those and not with the ground.
  if(e.lamps&&p.lit){
   const id='lit-'+p.instanceId.replaceAll('/','.'),w=1900,h=Math.round(w*.577*(globalThis.AtlasBearing?.g??1))
   halos.set(p.instanceId,'<clipPath id="'+id+'"><path d="'+p.lit.clip+'"/></clipPath><g transform="translate('+p.x+' '+p.y+')" opacity="'+e.lamps*.0055+'"><g clip-path="url(#'+id+')">'+
    p.lit.at.map(([x,y])=>'<ellipse cx="'+x+'" cy="'+y+'" rx="'+w+'" ry="'+h+'" fill="url(#lightPool)"/>').join('')+'</g></g>')
  }
  if(e.lamps&&p.glows?.length){
   const r=230+e.lamps*3
   halos.set(p.instanceId,'<g transform="translate('+p.x+' '+p.y+')" opacity="'+e.lamps/100+'">'+
    p.glows.map(([x,y])=>'<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="url(#lampGlow)"/>').join('')+'</g>')
   for(const [x,y] of p.glows)boxes.push([p.x+x-r,p.y+y-r,2*r,2*r])
  }
  const model=scene.drawings?.[p.code]
  if(e.lamps&&model?.lights?.length){
   let glow=''
   for(const light of drawingLights({...model,...p.options},p.angle)){
    const {front,core,radius,source:[sx,sy],pool:[gx,gy],color,gain}=light
    if(!gain)continue
    const suffix=color?color.slice(1):''
    if(color&&!lampColors.has(color)){
     gradients+=gradient('lightPool'+suffix,color,false)+gradient('lampGlow'+suffix,color,true)
     lampColors.add(color)
    }
    const power=e.lamps*gain/100
    pool(p,[p.x+gx,p.y+gy],radius,'lightPool'+suffix,Math.min(1,power*.6))
    if(!front)continue
    const x=p.x+sx,y=p.y+sy,r=core*9*Math.sqrt(gain)
    boxes.push([x-r,y-r,r*2,r*2])
    glow+='<g data-facility-light="" transform="translate('+x+' '+y+')" opacity="'+Math.min(1,power)+'">'+
     '<circle r="'+r+'" fill="url(#lampGlow'+suffix+')"/><circle r="'+core+'" fill="rgb(255,251,227)"/></g>'
   }
   if(glow)halo(p,glow)
  }
  if(e.windows&&p.options.buildingType){
   const spec=AtlasBuildings.spec(p.options),{type,w,d}=spec,door=globalThis.AtlasCivic?.door(spec)||0
   if(type==='complex'){
    for(const b of p.sitePlan?.blocks||[])pool(p,local(p,b.x,b.y+b.d/2,0),2190,'shopPool',e.windows*.0034)
    continue
   }
   const shops=type==='retail'||type==='officetel'
   const count=shops?Math.max(1,Math.round(w/4250)):1
   for(let i=0;i<count;i++)pool(p,local(p,w*((i+.5)/count-.5)+door,d/2,0),shops?3330:2190,'shopPool',e.windows*(shops?.0057:.0034))
  }
 }
 const vars=values+'--spill:url(#shopPool);--bounce:'+e.windows*.0048+';'+c.rooms.map((v,k)=>'--room'+k+':'+v+';').join('')+
  Object.entries(c.lit).map(([key,v])=>'--'+key+':'+v+';').join('')+'--bulb:'+c.bulb
 let floor=(cast?.box?sunless+cast.html+'</g>':'')+pools.join('')
 const wells=new Map()
 if(low.size){
  // On the street the light ends at an opening. Down there it falls further.
  const rim=openings.map(p=>p.opening.path).join('')
  floor='<clipPath id="pits-rim"><path clip-rule="evenodd" d="M-1000000 -1000000H1000000V1000000H-1000000Z'+rim+'"/></clipPath><g clip-path="url(#pits-rim)">'+
   (cast?.box?sunless+'<g id="street-shade">'+cast.html+'</g></g>':'')+'<g id="street-light">'+pools.join('')+'</g></g>'
  for(const [id,own] of low){
   const {path,floors,depth,low:shadows}=cached.wells.get(id),at=q=>'translate('+flat(q).map(n=>n.toFixed(1)).join(' ')+')'
   const bottom=html=>'<g clip-path="url(#'+id+'-floor)">'+html+'</g>',street=(key,q)=>'<use href="#street-'+key+'" transform="'+at(q)+'"/>'
   wells.set(id,'<clipPath id="'+id+'-floor"><path d="'+floors+'"/></clipPath><g clip-path="url(#'+id+')">'+
    (e.shadow?sunless+'<path d="'+path+(cached.walls?.get(id)?.cast||'')+'"/>'+bottom((cast.box?street('shade',[dx*depth,dy*depth,-depth]):'')+shadows)+'</g>':'')+
    bottom(street('light',[0,0,-depth])+own.join(''))+'</g>')
  }
 }
 // The shade on a thing belongs to it and moves with it. Lit windows shine through.
 const walls=new Map(),dark=e.shadow*.0065*(1-e.windows*.007)
 if(e.shadow&&cached.walls)for(const [id,{cast,turned}] of cached.walls)if(!cached.wells.has(id))walls.set(id,'<g class="wallshade" fill="#0b1731" pointer-events="none">'+
  (turned?'<path opacity="'+(dark*.42).toFixed(3)+'" d="'+turned+'"/>':'')+(cast?'<path opacity="'+dark.toFixed(3)+'" d="'+cast+'"/>':'')+'</g>')
 return {c,gradients,rules,vars,boxes,halos,wells,walls,bounce:e.windows*.0048,floor,
  tops:new Map([...tops].map(([b,html])=>[b.instanceId,html.length?AtlasTerraces.clip(b,scene.view,project,html.join('')):'']))}
}
function apply(fx,canvas,draw,defs){
 // Lamps change their colour with the hour, the rules do not. New rules would be
 // matched against the whole page again.
 const rules=fx?'<style>'+fx.rules+'</style><g></g>':'',glow=fx?.gradients||''
 if(defs._style!==rules){defs.innerHTML=rules;defs._style=rules;defs._glow=''}
 if(defs._glow!==glow){defs.lastElementChild.innerHTML=glow;defs._glow=glow}
 if(fx)draw.setAttribute('style',fx.vars)
 else draw.removeAttribute('style')
 canvas.style.backgroundColor=fx?.c.sky||''
}
function bake(markup,fx){
 markup=markup.replaceAll('fill="var(--spill,none)" opacity="var(--bounce,0)"',fx?
  'fill="url(#shopPool)" opacity="'+fx.bounce+'"':'fill="none" opacity="0"')
 if(!fx)return plain(markup).replace(/fill="var\(--(?:room[0-4]|bulb),(none|#[a-f0-9]{6})\)"/gi,'fill="$1"')
 const {fills,strokes,rooms,bulb,stripe,lit}=fx.c
 return markup.replace(/ (fill|stroke)="(#[a-f0-9]{6})"/gi,(all,attr,color)=>{
  const next=(attr==='fill'?fills:strokes)[color]
  return next?' '+attr+'="'+next+'"':all
 }).replace(/fill="var\(--(room[0-4]|bulb),(?:none|#[a-f0-9]{6})\)"/gi,(_,key)=>
  'fill="'+(key==='bulb'?bulb:rooms[key.at(-1)])+'"')
 .replace(litFill,(_,key,own)=>'fill="'+(lit[key]||own)+'"')
 .replace(/fill="#[a-f0-9]{6}"([^>]* data-ground="([a-z-]+)")/gi,
  (all,after,kind)=>paint.includes(kind)?'fill="'+stripe+'"'+after:all)
}
// The building's own paving covers the light on the public ground layer.
function apron(item,angle){
 if(rot([1,1],45-angle)[1]<=0)return ''
 const spec=AtlasBuildings.spec(item.options),{w,d,type}=spec,door=globalThis.AtlasCivic?.door(spec)||0,shops=['retail','officetel'].includes(type)
 const count=shops?Math.max(1,Math.round(w/4250)):1,g=globalThis.AtlasBearing?.g??1
 return Array.from({length:count},(_,i)=>{
  const [x,y]=rot([(i+.5)*w/count-w/2+door,d/2],angle-45)
  return '<ellipse pointer-events="none" cx="'+Math.round((x-y)*.8660254)+'" cy="'+Math.round((x+y)/2*g)+
   '" rx="'+(shops?3000:2000)+'" ry="'+Math.round((shops?1732:1155)*g)+'" fill="var(--spill,none)" opacity="var(--bounce,0)"/>'
 }).join('')
}
return {presets,first,last,moonrise,read,pad,sun,path,clock,at,travel,lighting,apply,bake,apron,lampColor,drawingLights,nightColor,night,plain,hasVehicleLights,vehicleLights}
})()
