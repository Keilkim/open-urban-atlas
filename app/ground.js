// Placement and drawing share the same local millimetre coordinates and curb profile.
(function(global){
'use strict'
const R=global.Recipes, S=global.AtlasStriping, J=R.junction, C=R.crossing
const {rot}=R,road='road.straight',paving='sidewalk.paving',zebra='crossing.zebra'
const curb=['curb.straight.high','curb.straight.low','curb.transition.left','curb.transition.right','curb.ramp']
const slabs=[road,paving,...curb], base=[J,C,zebra,...slabs]
const platform='transit.bus_stop.platform',stop='transit.bus_stop.assembly'
const lift='transit.subway_elevator',stairs='transit.subway_stairs'
const metro='kit.metro',platforms=[platform,stop,lift,stairs,metro]
const hasPlatform=o=>platforms.includes(o.code)
const isSpace=o=>o.options?.drawingKind==='space'
const surfaces=new Set([...base,'road.island','crossing.raised_deck',...platforms,'sidewalk.driveway','sidewalk.border',...Object.keys(global.AtlasSizes?.stand||{})])
const choices={
 roadWidthMm:[6000,7200,8400,9600,13200,19200],walkHeightMm:[0,100,150,200],cornerStyle:['round','bevel','square'],
 cornerRadiusMm:[1200,1800,2400,4000,6000],crossingMode:['standard','diagonal','scramble'],lowering:['auto','off'],edgeLines:['both','left','right','none'],
 zebraColor:['white','yellow'],paver:['mixed','brick','slab','grass']
}
const defaults={roadWidthMm:7200,walkHeightMm:150,cornerStyle:'round',crossingMode:'standard',lowering:'auto',edgeLines:'both',zebraColor:'white',paver:'mixed'}
const straightWidths=[3000,4500,...choices.roadWidthMm]
const roadWidth={min:3000,max:19200,step:100}
const dragWidth=n=>Math.max(roadWidth.min,Math.min(roadWidth.max,Math.round(n/roadWidth.step)*roadWidth.step))
function allowed(code,key,current){
 if(key!=='roadWidthMm'||code===J)return choices[key]
 // The menu keeps common presets plus the actual width of a dragged edge.
 return Number.isInteger(current)&&dragWidth(current)===current&&!straightWidths.includes(current)
  ?[...straightWidths,current].sort((a,b)=>a-b):straightWidths
}
// Keep the inspector, drag grips and the saved-scene reader in agreement.
// An exact road joint may fall between two 100 mm increments.
const roadLength={min:100,max:86400,step:100}
const walkWidth={min:1800,max:12000,step:100}
// Private ground can also stand well above the street, as a flat block with
// upright walls. Below the last kerb height it has the heights of a walk.
const lotRise={kerb:choices.walkHeightMm.at(-1),max:12000,step:100,snap:500}
function lotHeight(mm,step=lotRise.step){
 const low=choices.walkHeightMm.reduce((a,b)=>Math.abs(b-mm)<Math.abs(a-mm)?b:a)
 const high=Math.min(lotRise.max,Math.round(mm/step)*step)
 return high>lotRise.kerb&&Math.abs(high-mm)<=Math.abs(low-mm)?high:low
}
const isLot=o=>o.code===paving&&o.options?.site===true
const raised=o=>isLot(o)&&o.options.walkHeightMm>lotRise.kerb
const rampWidth={min:600,max:86400,step:300}
const islandAxes=[
 {axis:0,key:'widthMm',label:'길이',length:4200,min:1200,max:30000,step:100},
 {axis:1,key:'depthMm',label:'폭',length:1800,min:600,max:12000,step:100}
]
function islandContains(o,x,y){
 const w=(o.widthMm||4200)/2,d=(o.depthMm||1800)/2,r=Math.min(w,d)
 return Math.hypot(Math.max(0,Math.abs(x)-w+r),Math.max(0,Math.abs(y)-d+r))<=r
}
function fields(code){
 return Object.keys(choices).filter(k=>k==='roadWidthMm'?[road,C,J,zebra].includes(code):
  k==='walkHeightMm'?base.includes(code)&&code!==road&&code!==C&&code!==zebra:
  k==='lowering'?[C,J].includes(code):k==='zebraColor'?[C,J,zebra].includes(code):k==='paver'?[paving,J].includes(code):k==='edgeLines'?[road,J].includes(code):code===J)
}
// An arm is measured outwards from the road edge. Corner i is between
// arm i's B landing and arm i+1's A landing, in the junction's own frame.
const flags=['enabled','lowerA','lowerB','diagonalEnabled','lowerD']
const setbacks=['setbackMm','setbackAMm','setbackBMm']
function armValue(key,value){
 if(flags.includes(key))return typeof value==='boolean'
 if(key==='widthMm')return R.widths.includes(value)
 if(key==='walkHeightMm')return choices.walkHeightMm.includes(value)
 if(key==='widthAMm'||key==='widthBMm')return Number.isInteger(value)&&value>=600&&value<=4200&&value%300===0
 if(key==='setbackMm')return Number.isInteger(value)&&value>=5100&&value<=12100
 if(key==='setbackAMm'||key==='setbackBMm')return Number.isInteger(value)&&value>=4200&&value<=13000
 return false
}
function readArms(input){
 const valid=v=>v&&typeof v==='object'&&!Array.isArray(v)
 const error=()=>{throw Error('사거리의 개별 보도와 횡단 설정을 확인하세요.')}
 if(!valid(input))error()
 const arms={}
 for(const [id,row] of Object.entries(input)){
  if(!/^[0-3]$/.test(id)||!valid(row))error()
  for(const [key,value] of Object.entries(row)){
   if((key==='setbackAMm'||key==='setbackBMm')&&value===null)continue
   if(!armValue(key,value))error()
   const i=key==='diagonalEnabled'?Number(id)%2:id
   const dest=arms[i]??={}
   if(Object.hasOwn(dest,key)&&dest[key]!==value)error()
   dest[key]=value
  }
 }
 return arms
}
function read(code,params){
 const output={}
 for(const key of fields(code))if(Object.hasOwn(params,key)){
  if(key==='walkHeightMm'&&isLot({code,options:params})){
   if(lotHeight(params[key])!==params[key])throw Error('대지 높이를 확인하세요.')
  }else if(!allowed(code,key,params[key]).includes(params[key]))throw Error('차도와 보도 설정값을 확인하세요.')
  output[key]=params[key]
 }
 if(code===road){
  if(Object.hasOwn(params,'intersections')){
   const rows=global.AtlasIntersections.read(params.intersections)
   if(rows.length)output.intersections=rows
  }
  if(Object.hasOwn(params,'lengthMm')){
   const n=params.lengthMm
   if(!Number.isInteger(n)||n<roadLength.min||n>roadLength.max)throw Error('차도 길이를 확인하세요.')
   output.lengthMm=n
  }
  if(Object.hasOwn(params,'roadClass')){
   if(!['local','collector','minor','major'].includes(params.roadClass))throw Error('도로 종류를 확인하세요.')
   output.roadClass=params.roadClass
  }
 }
 if([C,J].includes(code)&&params.turnArrows===false)output.turnArrows=false
 if([road,J].includes(code)&&typeof params.centerLines==='boolean')output.centerLines=params.centerLines
 if(code===J&&Object.hasOwn(params,'arms'))output.arms=readArms(params.arms)
 if(code===J&&output.crossingMode==='scramble'&&Object.hasOwn(params,'scrambleCorners'))
  output.scrambleCorners=global.AtlasCornerCuts.readFull(params.scrambleCorners)
 if(code===J&&Object.hasOwn(params,'fullCorners')){
  const corners=global.AtlasCornerCuts.readFull(params.fullCorners)
  if(corners.length)output.fullCorners=corners
 }
 if(code===J&&Object.hasOwn(params,'cuts'))
  output.cuts=global.AtlasCornerCuts.read(params.cuts,settings({code,options:output}))
 if([road,J].includes(code)&&params.trafficIslands===false)output.trafficIslands=false
 if([road,J].includes(code))for(const key of ['islandLengthPct','islandWidthPct']){
  const n=params[key]
  if(!Object.hasOwn(params,key))continue
  if(!Number.isInteger(n)||n<40||n>100)throw Error('자동 교통섬 비율을 확인하세요.')
  if(n!==100)output[key]=n
 }
 if(code==='road.island')for(const {key,min,max,step} of islandAxes){
  if(!Object.hasOwn(params,key))continue
  const n=params[key]
  if(!Number.isInteger(n)||n<min||n>max||n%step)throw Error('교통섬 치수를 확인하세요.')
  output[key]=n
 }
 // A fitted perimeter can end in a partial slab. Its length and its
 // kerb-to-back width must remain independent when either street changes.
 // It closes the rest between two kerbs, so it is exact to the millimetre.
 if(code===paving&&Object.hasOwn(params,'lengthMm')){
  const n=params.lengthMm,valid=Number.isInteger(n)&&n>=walkWidth.step&&n<=walkWidth.max
  if(!valid&&!params.site)throw Error('보도 길이를 확인하세요.')
  if(valid)output.lengthMm=n
 }
 if(code===paving&&params.site===true){
  output.site=true
  // A fitted site can absorb up to 250 mm at each boundary. Keep ignoring
  // unrelated legacy sidewalk widths when reading ordinary site strips.
  const n=params.walkWidthMm
  if(Number.isInteger(n)&&(output.lengthMm?n>=walkWidth.min&&n<=walkWidth.max:Math.abs(n-3000)<=500&&n%walkWidth.step===0))output.walkWidthMm=n
 }
 else if(code===paving&&Object.hasOwn(params,'walkWidthMm')){
  const n=params.walkWidthMm
  if(!Number.isInteger(n)||n<walkWidth.min||n>walkWidth.max||n%walkWidth.step&&!output.lengthMm)throw Error('보도 폭을 확인하세요.')
  output.walkWidthMm=n
 }
 if(code===zebra&&R.widthsFor(code).includes(params.widthMm))output.widthMm=params.widthMm
 if(code==='curb.ramp'&&Number.isInteger(params.widthMm)&&params.widthMm>=rampWidth.min&&params.widthMm<=rampWidth.max&&params.widthMm%rampWidth.step===0)output.widthMm=params.widthMm
 if(global.AtlasOverpass?.supports(code))Object.assign(output,global.AtlasOverpass.read(params))
 if(global.AtlasRoundabout?.supports(code))Object.assign(output,global.AtlasRoundabout.read(params))
 if(mounted(code)&&Object.hasOwn(params,'liftMm')){
  if(!Number.isInteger(params.liftMm)||params.liftMm<0||params.liftMm>1000)throw Error('설치 높이는 0~1000 mm 사이예요.')
  output.liftMm=params.liftMm
 }
 return output
}
// In the compact four-way template the default 7.2 m road has a 1.8 m
// return. Scale it on wider roads, allowing room on the fixed 15 m arms
// for a 3 m crosswalk, stop bar and arrows. Saved manual radii win.
function cornerRadius(o={}){
 if(o.cornerStyle==='square')return 0
 return o.cornerRadiusMm??Math.min(4000,Math.max(1800,(o.roadWidthMm??defaults.roadWidthMm)/4))
}
// A 1.2 m ramp transition and a mast 1.45 m from the paint both fit
// beyond the tangent. Keep the original setback on compact corners.
const crossingClearance=r=>Math.max(3900,r+1500)
function settings(root){
 const o={...defaults,...root.options}
 const h=o.roadWidthMm/2,w=o.widthMm||3000
 const corner=o.cornerStyle,r=cornerRadius(o)
 const diagonal=root.code===J&&o.crossingMode!=='standard',regular=!diagonal||o.crossingMode==='scramble'
 // Allow a transition to fit between even the widest ramp and the corner approach.
 const center=root.code===J?h+Math.max(6000,crossingClearance(r)+w/2):0
 const g={h,w,H:o.walkHeightMm,lower:o.lowering!=='off'&&o.walkHeightMm>0,corner,r,diagonal,regular,center,end:h+15000,dw:S.diagonalWidth(w)}
 if(root.code===J&&o.arms)g.arms=[0,1,2,3].map(i=>armValues(root,g,i))
 const full=o.crossingMode==='scramble'?o.scrambleCorners??o.fullCorners:o.fullCorners
 if(root.code===J&&(o.cuts?.length||full?.length)){
  g.fullCorners=full
  g.cornerCuts=global.AtlasCornerCuts.read(o.cuts||[],g,full)
 }
 return g
}
function armValues(item,g,i){
 const rows=item.options.arms,row=rows?.[i]||{}
 const widthMm=row.widthMm??g.w,widthAMm=row.widthAMm??widthMm,widthBMm=row.widthBMm??widthMm
 const manualA=row.setbackAMm!=null,manualB=row.setbackBMm!=null
 // Leave room for both the wing and the diagonal at the inner corner, and
 // for the mast and the stop bar before the far edge. An independently
 // positioned cut no longer limits the travel of the road marking.
 const inner=crossingClearance(g.r)
 const half=Math.max(widthMm,manualA?0:widthAMm,manualB?0:widthBMm)/2,min=inner+half,max=13300-half
 const setbackMm=Math.max(min,Math.min(max,row.setbackMm??6000))
 const minA=inner+widthAMm/2,maxA=13300-widthAMm/2
 const minB=inner+widthBMm/2,maxB=13300-widthBMm/2
 const setbackAMm=Math.max(minA,Math.min(maxA,row.setbackAMm??setbackMm))
 const setbackBMm=Math.max(minB,Math.min(maxB,row.setbackBMm??setbackMm))
 const lower=item.options.lowering!=='off',enabled=row.enabled??g.regular
 const lowerA=row.lowerA??lower,lowerB=row.lowerB??lower
 const walkHeightMm=row.walkHeightMm??g.H,otherHeight=rows?.[(i+3)%4]?.walkHeightMm??g.H
 const activeA=otherHeight>0&&lowerA&&(enabled||manualA)
 const activeB=walkHeightMm>0&&lowerB&&(enabled||manualB)
 return {widthMm,widthAMm,widthBMm,min,max,setbackMm,center:g.h+setbackMm,h:g.h,end:g.end,dw:g.dw,
  minA,maxA,minB,maxB,setbackAMm,setbackBMm,centerA:g.h+setbackAMm,centerB:g.h+setbackBMm,
  manualA,manualB,activeA,activeB,walkHeightMm,enabled,
  diagonalEnabled:rows?.[i%2]?.diagonalEnabled??g.diagonal,
  lowerA,lowerB,lowerD:row.lowerD??lower}
}
function arm(item,i){
 const g=settings(item)
 return g.arms?.[i]||armValues(item,g,i)
}
function editArm(item,i,patch){
 if(item.code!==J||!Number.isInteger(i)||i<0||i>3)throw Error('사거리 방향을 확인하세요.')
 const rows={...item.options.arms}
 if(patch===null)patch=Object.fromEntries([...Object.keys(rows[i]||{}),'diagonalEnabled'].map(k=>[k,null]))
 for(const [key,value] of Object.entries(patch)){
  const k=key==='diagonalEnabled'?i%2:i,row={...rows[k]}
  if(value===null)delete row[key]
  else if(setbacks.includes(key)&&Number.isFinite(value))row[key]=Math.round(value)
  else if(armValue(key,value))row[key]=value
  else throw Error('사거리 조절값을 확인하세요.')
  if(Object.keys(row).length)rows[k]=row
  else delete rows[k]
 }
 if(Object.keys(rows).length)item.options.arms=rows
 else delete item.options.arms
 const result=arm(item,i)
 for(const key of setbacks)if(rows[i]?.[key]!=null&&rows[i][key]!==result[key])rows[i]={...rows[i],[key]:result[key]}
 return result
}
// Corner-local +x is the first arm. Corner-local +y is its neighbour.
function sector(g,i){
 if(g.cornerCuts)g={...g,cornerCuts:null,cuts:g.cornerCuts.filter(c=>c.i===i)}
 // One continuous slope replaces the separate landing meshes in this
 // sector. Leave the crossing paint, tactile landings and other sectors alone.
 if(g.fullCorners?.includes(i))g={...g,full:true,lower:false}
 if(!g.arms)return g
 const a=g.arms[i],b=g.arms[(i+1)%4],H=a.walkHeightMm
 return {...g,arms:null,H,lower:H>0&&!g.full,diagonal:a.diagonalEnabled&&a.lowerD,
  sides:[{center:a.centerB,w:a.widthBMm,lower:a.activeB},
         {center:b.centerA,w:b.widthAMm,lower:b.activeA}]}
}
function quadrant(x,y){
 return x>=0?(y>=0?0:3):(y>=0?1:2)
}
const clamp=t=>Math.max(0,Math.min(1,t))
// Distance from the street-facing edge. Positive points are on the pavement.
function inset(a,b,g){
 const x=a-g.h,y=b-g.h
 if(g.corner==='round'&&Math.max(x,y)<g.r)return g.r-Math.hypot(g.r-x,g.r-y)
 if(g.corner==='bevel')return Math.min(x,y,(x+y-g.r)*Math.SQRT1_2)
 return Math.min(x,y)
}
// Inverse of inset on x-y=u. The same sampling describes straight, bevelled and circular returns.
function contour(u,d,g){
 const a=Math.abs(u),radius=g.r-d
 let t=d
 if(g.corner==='round'&&a<radius)t=g.r-a/2-Math.sqrt(radius*radius/2-a*a/4)
 if(g.corner==='bevel')t=Math.max(t,(g.r+Math.SQRT2*d-a)/2)
 t+=g.h
 return [t+Math.max(0,u),t+Math.max(0,-u)]
}
// Diagonal aprons run from the curved lip to one straight landing parallel to the tactile row.
function diagonalStation(u,d,g){
 const [x,y]=contour(u,d,g)
 return (x+y)/2
}
function diagonalRamp(u,t,g){
 const near=diagonalStation(u,300,g),far=diagonalStation(g.dw*Math.SQRT1_2,1800,g)
 const a=near+(far-near)*t
 return [a+u/2,a-u/2,g.H*t]
}
function profile(d,along,diagonal,g){
 if(d<-.001)return 0
 // Explicit strokes remain when automatic crossing approaches are disabled.
 const manual=g.cuts?.length?global.AtlasCornerCuts.fall(g,diagonal,d):0
 if(!g.lower)return g.H*(1-manual)
 const side=g.sides?.[diagonal<0?1:0]
 const straight=(side?side.lower:g.regular)?clamp(1-(Math.abs(along-(side?.center??g.center))-(side?.w??g.w)/2)/1200):0
 const oblique=g.diagonal?clamp(1-(Math.abs(diagonal)*Math.SQRT1_2-g.dw/2)/480):0
 let fall=straight*clamp((1800-d)/1500)
 if(oblique){
  const near=diagonalStation(diagonal,300,g),far=diagonalStation(g.dw*Math.SQRT1_2,1800,g)
  const run=along-Math.abs(diagonal)/2-near
  fall=Math.max(fall,Math.min(oblique,clamp(1-run/(far-near))))
 }
 return g.H*(1-Math.max(fall,manual))
}
function level(q,g){
 if(g.arms||g.cornerCuts){
  const i=quadrant(q[0],q[1])
  q=rot(q,-i*90)
  g=sector(g,i)
 }
 const x=Math.abs(q[0]),y=Math.abs(q[1])
 return profile(inset(x,y,g),Math.max(x,y),x-y,g)
}
function mounted(c){
 // A mountain is ground itself. It keeps its level when a walk or a stream goes through.
 if(c==='landscape.mountain')return false
 if(c.startsWith('drawing.')||global.AtlasKits?.items[c]||c==='road.lane.bike'||c==='drainage.trench')return true
 return /^(building|people|landscape|vehicle|street_furniture|utility|transit|signage|micro_detail)\./.test(c)||
  c.startsWith('sidewalk.tactile.')||c.startsWith('traffic_control.signal.')
}
// Landmarks, signs and drains always lay at street level, whatever was under
// them. Inside a raised lot they would be gone, so there they stand on its top.
const fixed=c=>/^(landmark|drainage)\./.test(c)&&!mounted(c)||c==='traffic_control.sign'
const settles=c=>mounted(c)||fixed(c)
function putOn(objects,o,layout=context(objects)){
 if(o.options?.mount||!fixed(o.code))return
 const top=surface(objects.filter(raised),o.position,null,layout)
 if(top.priority)o.position[2]=top.z
 else if(o.position[2]>lotRise.kerb)o.position[2]=0
}
// A crossing near the mouth of a T or X has one inbound stop bar.
// Mid-block crossings have two. Derive both from the road's actual
// clearance and allowed exits in the local frame of the crossing.
function approaches(objects,network){
 const rows=new Map(),walks=objects.filter(o=>o.code===C)
 if(!walks.length)return rows
 const roads=objects.filter(o=>o.code===road)
 const byId=new Map(roads.map(o=>[o.instanceId,o]))
 const span=o=>(o.options.lengthMm||7200*(o.options.repeat||1))/2
 const half=o=>(o.options.roadWidthMm||7200)/2
 const marks=objects.filter(o=>o.code===C||o.code===zebra)
 const junctions=new Map()
 for(const node of network?.nodes||[])for(const id of node.ids){
  if(!junctions.has(id))junctions.set(id,[])
  junctions.get(id).push(node)
 }
 for(const walk of walks){
  const p=walk.position,u=walk.rotation%180?1:0,v=1-u,dir=walk.rotation>=180?-1:1
  const axisSign=u?-dir:dir,w=(walk.options.widthMm||3000)/2,h=half(walk)
  const aligned=o=>o.rotation%180===walk.rotation%180&&Math.abs(o.position[v]-p[v])<=10&&Math.abs(o.position[2]-p[2])<=10
  const deck=roads.filter(o=>aligned(o)&&half(o)===h).map(o=>{
   const x=(o.position[u]-p[u])*dir
   return {lo:x-span(o),hi:x+span(o),o}
  }).sort((a,b)=>a.lo-b.lo)
  let lo,hi
  for(const part of deck){
   if(hi==null||part.lo>hi+10){
    if(hi>=0)break
    lo=part.lo
   }
   hi=Math.max(part.hi,hi??part.hi)
  }
  if(!(lo<=0&&hi>=0))continue
  const limits={1:hi,'-1':-lo}
  const streets=deck.filter(r=>r.lo<=hi&&r.hi>=lo)
  const marked=streets.every(({o})=>!o.options.unmarked&&o.options.centerLines!==false)
  for(const o of marks)if(o!==walk&&aligned(o)){
   const x=(o.position[u]-p[u])*dir,s=Math.sign(x)
   if(s)limits[s]=Math.min(limits[s],Math.abs(x)-(o.options.widthMm||3000)/2-2500)
  }
  let nearest=Infinity,entry
  for(const {o} of streets)for(const node of junctions.get(o.instanceId)||[]){
   const other=byId.get(node.ids[v]),t=((u?node.y:node.x)-p[u])*dir
   const s=Math.sign(t),edge=Math.abs(t)-half(other),gap=edge-node.radius
   // A walk dragged through the junction box has no clear approach.
   if(edge<w-100){limits[1]=limits[-1]=0;continue}
   limits[s]=Math.min(limits[s],gap)
   if(node.kind==='bend'||gap>6000+w||edge>=nearest)continue
   nearest=edge
   const turn=sign=>span(other)+(other.position[v]-p[v])*sign>h+10
   entry={side:-s,left:turn(-s*axisSign),right:turn(s*axisSign),through:(s>0?hi:-lo)>Math.abs(t)+half(other)+10}
   if(entry.right&&S.lanes(h)>=3){
    const along=-s*dir,across=s*axisSign
    entry.rightCorner=[node.ids,u?across:along,u?along:across]
   }
  }
  const arms=[]
  for(const side of [-1,1]){
   if(entry&&entry.side!==side)continue
   const end=limits[side]
   if(end<w+940)continue
   arms.push({...entry,side,end,arrows:walk.options.turnArrows!==false&&marked&&!!entry,warning:marked&&!entry&&walk.options.signals===false})
  }
  rows.set(walk.instanceId,arms)
 }
 return rows
}
// Contacts are derived state, never serialized into an asset or user scene.
// Reuse the last results while moving an unrelated figure or changing the camera. A
// street under the brush is looked at with and without the new piece, in turn.
const recent=new Map()
const siteFence='street_furniture.construction_fence',siteGate='street_furniture.construction_gate'
// Where the fences are open for an entrance, along each fence from its middle.
function doors(gates){
 const list=new Map()
 for(const {options:{mount}} of gates)if(mount)list.set(mount.id,[...list.get(mount.id)||[],mount.x])
 return list
}
function context(objects){
 let footprint=objects.filter(o=>[road,paving,C,zebra,'curb.ramp'].includes(o.code)||o.options?.buildingType)
 const Plots=footprint.some(o=>o.code===paving&&o.options.site)&&global.AtlasPlots
 const streams=objects.filter(o=>o.code==='water.stream')
 const around=Plots?footprint.concat(objects.filter(o=>o.code===J||Plots.covers(o)&&!footprint.includes(o))):footprint.concat(streams)
 // A house that stands half on a raised lot changes its walls, see terraces.js. In the
 // corner of two streets it makes their kerb less round, see roadjoins.js.
 const meeting=[0,90].every(turn=>footprint.some(o=>o.code===road&&o.rotation%180===turn))
 const houses=meeting||objects.some(raised)?objects.filter(o=>global.AtlasRoadJoins?.isHouse(o)):[]
 const Ring=global.AtlasRoundabout,rings=Ring?objects.filter(Ring.is):[]
 // An entrance of a building site opens the sidewalk before it.
 const gates=global.AtlasAccess?objects.filter(o=>o.code===siteGate):[]
 const beside=rings.length?around.concat(objects.filter(o=>o.code.startsWith('road.intersection.')&&!around.includes(o))):around
 // The pieces of a lot are copies of it, with its colour.
 const key=JSON.stringify([...new Set([...beside,...houses,...gates,...gates.length?objects.filter(o=>global.AtlasSetFit?.is(o.code)):[]])].map(o=>[o.instanceId,o.code,o.position,o.rotation,o.options,o.ink]))
 let contacts=recent.get(key)
 recent.delete(key)
 if(!contacts){
  const mouths=new Map(rings.map(o=>[o.instanceId,Ring.mouths(o,beside)]))
  const network=global.AtlasRoadJoins?.resolve([...new Set([...footprint,...streams,...houses])]),bends=network?.bends||[]
  // What is left of a lot meets the streets that cut it with an edge of its own.
  // Its kerb is as round as that of a walk, but no crossing lowers it.
  // So is the sidewalk of a roundabout. A flat lot simply runs on below it.
  const rims=objects.some(raised)?rings.flatMap(o=>Ring.rims({...o,mouths:mouths.get(o.instanceId)})):[]
  const plots=Plots?Plots.split(around,{bends,rims,corners:(network?.corners||[]).map(c=>({...c,lowered:false}))}):new Map()
  if(plots.size)footprint=footprint.flatMap(o=>plots.get(o.instanceId)||[o])
  // No kerb meets a raised lot, and nobody drives off the houses on it.
  const high=footprint.filter(raised),onHigh=o=>!!o.options?.buildingType&&high.some(p=>support(p,o.position))
  if(high.length)footprint=footprint.filter(o=>!raised(o)&&!onHigh(o))
  // Outside a bend a lot lies where the streets are stored, so it has no straight kerb.
  const level=footprint.filter(o=>!o.turn)
  contacts=global.AtlasAccess?global.AtlasAccess.resolve(level,gates,objects.filter(o=>global.AtlasSetFit?.is(o.code)&&!level.includes(o))):global.AtlasContacts.resolve(level)
  contacts.plots=plots
  contacts.mouths=mouths
  if(network){
   contacts.network=network
   contacts.curves=network.curves
   if(bends.length){
    global.AtlasBendWalks.trim(contacts.paving,network.masks)
    global.AtlasBendWalks.border(plots,bends[0].walks||[],network.masks,contacts.paving)
   }
   for(const pieces of plots.values())for(const p of pieces){
    network.masks?.set(p.instanceId,p.mask)
    if(p.curves)network.curves.set(p.instanceId,p.curves)
   }
  }
  contacts.approaches=approaches(footprint,contacts.network)
  contacts.terraces=high.length?global.AtlasTerraces?.plan(around.filter(o=>!onHigh(o)),contacts,houses):null
  if(gates.length)contacts.doors=doors(gates)
 }
 if(recent.size>7)recent.delete(recent.keys().next().value)
 recent.set(key,contacts)
 return contacts
}
function attach(root,layout){
 if(!layout)return root
 const id=root.instanceId
 if(root.code===siteGate)return {...root,entry:layout.entries?.get(id)}
 if(root.code===siteFence)return layout.doors?.has(id)?{...root,doors:layout.doors.get(id)}:root
 if(root.options?.buildingType){
  const entry=layout.entries?.get(id)
  return {...root,entry,approachDropMm:entry?.ramp?.through?root.position[2]-entry.roadZ:0}
 }
 if(root.code===road)return {...root,joins:layout.network?.byId.get(id),contacts:layout.roads?.get(id)||[],gaps:layout.gaps?.get(id)}
 if(root.code===paving)return {...root,covered:layout.network?.covered.has(id),mask:layout.network?.masks?.get(id),
  curves:layout.curves?.get(id),contacts:layout.paving.get(id)||[],gaps:layout.gaps?.get(id)}
 if(root.code===C)return {...root,landings:layout.crossings.get(id)||{},approaches:layout.approaches?.get(id)}
 if(root.code==='curb.ramp')return {...root,ramp:layout.ramps.get(id)}
 if(layout.mouths?.has(id))return {...root,mouths:layout.mouths.get(id)}
 return root
}
function landing(root,sign){
 const a=root.ramp||(sign<0?root.landings?.negative:root.landings?.positive)
 if(!a||a.manual===true||a.height<=0||root.options.lowering==='off')return null
 const width=root.options.widthMm||(root.ramp?1800:3000)
 const lo=Math.max(a.start,-width/2),hi=Math.min(a.end,width/2)
 if(hi<=lo||a.depth<1800)return null
 return {...a,lo,hi,left:Math.max(a.leftLimit??a.start,lo-1200),right:Math.min(a.rightLimit??a.end,hi+1200)}
}
function support(root,point){
 const c=root.code,o=root.options||{}
 if(c===siteGate)return root.entry?.ramp?support(root.entry.ramp,point):null
 if(c===zebra||root.covered)return null
 if(o.buildingType){
  if(root.entry?.ramp){
   const pad=support(root.entry.ramp,point)
   if(pad)return pad
  }
  if(!o.frontDepthMm)return
  const [x,y]=global.AtlasAccess.local(root,point),t=y-o.depthMm/2
  if(Math.abs(x)>o.widthMm/2||t<0||t>=o.frontDepthMm)return
  const z=global.AtlasForecourt.level(o,x,t,root.approachDropMm||0)
  return {id:root.instanceId,z:root.position[2]+z,priority:3,label:z<0&&o.frontage==='garage'?'지하 진입 경사로':'건물 앞 사유지'}
 }
 if(global.AtlasRoundabout?.is(root))return global.AtlasRoundabout.support(root,point)
 if(!surfaces.has(c)&&!isSpace(root))return
 // Most streets and strips of a scene are far from the place that is asked for.
 if((c===paving||c===road)&&!o.mapAngleDeg&&!root.through&&!root.ramp&&!root.mask?.fills){
  const i=root.rotation%180?1:0,wide=c===road?o.roadWidthMm||7200:o.walkWidthMm||3000
  const long=o.lengthMm||(o.widthMm||global.ATLAS.items[c].design.dimensions[0])*(o.repeat||1)
  if(Math.abs(point[i]-root.position[i])>long/2||Math.abs(point[1-i]-root.position[1-i])>wide/2)return
 }
 const [X,Y]=(o.mapAngleDeg?global.AtlasBearing.rot:rot)([point[0]-root.position[0],point[1]-root.position[1]],360-root.rotation-(o.mapAngleDeg||0))
 const x=Math.abs(X),y=Math.abs(Y),z=root.position[2],H=o.walkHeightMm??150
 const surface=(height,label,priority)=>({z:Math.round(z+height),label,priority,id:root.instanceId})
 if(isSpace(root)){
  if(x<=o.widthMm/2&&y<=o.depthMm/2)return surface(o.heightMm,'공간 바닥',5)
  return
 }
 if(c===metro){
  // Only the two entrances support people. Keep the open gap at pavement height.
  const [w,d]=global.AtlasKits.items[c].design.dimensions
  if(x>w/2||y>d/2)return
  for(const part of expand(root).parts){
   const hit=support(part,point)
   if(hit)return {...hit,id:root.instanceId}
  }
  return
 }
 if(c===lift){
  // Only the ramp and door landing are walking surfaces.
  if(x>1000||Y< -1550||Y>4050)return
  return Y<=50?surface(300,'승강기 앞 바닥',6):surface((4050-Y)*.075,'승강기 경사로',6)
 }
 if(c===stairs){
  if(x>1600||Y< -3000||Y>3300)return
  return Y>=2100?surface(0,'지하철 입구',6):surface(-150*Math.ceil((2100-Y)/300),'지하철 계단',6)
 }
 if(root.through){
  if(x<=o.widthMm/2&&Y>=1050-(o.walkWidthMm||3000)&&Y<=1050)return surface(0,'차도 진입부',5)
  return
 }
 if(c===J){
  const g=settings(root)
  if(Math.max(x,y)>g.end)return
  const d=inset(x,y,g)
  if(d<-.001)return surface(0,'차도',1)
  const h=level([X,Y],g),top=g.arms?.[quadrant(X,Y)].walkHeightMm??H
  return surface(h,h<top?'낮춤 구간':d<300?'경계석':'보도',h<top?4:2)
 }
 if(c===C||root.ramp){
  const pad=landing(root,Y),d=root.ramp?1050-Y:y-(o.roadWidthMm||7200)/2
  if(!pad||X<pad.left||X>pad.right||d<0||d>1800)return
  const side=X<pad.lo?(pad.lo-X)/(pad.lo-pad.left):X>pad.hi?(X-pad.hi)/(pad.right-pad.hi):0
  return surface(pad.height*clamp(side+clamp((d-300)/1500)),'낮춤 구간',4)
 }
 // The assembly's platform shares its origin and rotation (Recipes.expand).
 // Its shelter and signs have no walkable surface of their own.
 const item=global.ATLAS.items[c===stop?platform:c]
 const dims=item.design.dimensions
 if(c==='road.island')return islandContains(o,x,y)?surface(dims[2],item.nameKo,3):null
 const width=o.widthMm||(c==='curb.ramp'?1800:dims[0])
 const length=(c===road||c===paving)&&o.lengthMm||width*(o.repeat||1)
 const fill=root.mask?.fills&&global.AtlasBendWalks.level([X,Y],root.mask.fills)
 if(fill)return surface(H,fill==='curb'&&H>0?'경계석':'보도',2)
 if(x>length/2||y>(c===road?o.roadWidthMm||7200:c===paving?o.walkWidthMm||3000:o.depthMm||dims[1])/2)return
 if(c===road){
  if(root.joins&&global.AtlasRoadJoins.outside(root.joins,X,Y,(o.roadWidthMm||7200)/2))return
  return surface(0,'차도',1)
 }
 if(c===paving&&root.mask?.panels&&!root.mask.panels.some(([a,b,c,d])=>a<=X&&X<=c&&b<=Y&&Y<=d))return
 if(c===paving&&root.curves){
  const zone=global.AtlasSideCorners.level([X,Y],root.curves)
  if(zone==='road')return surface(0,'차도',1)
  const level=global.AtlasSideCorners.height?.([X,Y],root.curves,H)
  if(level!=null)return surface(level,'낮춤 구간',4)
  if(zone==='curb'&&H>0)return surface(H,'경계석',2)
 }
 if(root.mask?.round&&!global.AtlasBendWalks.outside([X,Y],[root.mask.round]))return
 // A lot runs on under the streets and walks that cross it.
 if(c===paving)return surface(H,o.site?'대지':'보도',o.site?.5:2)
 if(c==='curb.ramp')return surface(H*clamp((750-Y)/1500),'경사로',5)
 if(c.startsWith('curb.transition.'))return surface(H*(.5+(c.endsWith('left')?-X:X)/1200),'전이 연석',4)
 if(c.startsWith('curb.'))return surface(c.endsWith('low')?0:H,'경계석',4)
 return surface(global.AtlasSizes?.stand[c]??dims[2],item.nameKo,hasPlatform(root)?6:3)
}
// What nobody can stand on: a lamp, a tree, a house without a yard or a way in.
const bare=(o,layout)=>o.code===siteGate?!layout.entries?.get(o.instanceId)?.ramp:o.options?.buildingType?!o.options.frontDepthMm&&!layout.entries?.get(o.instanceId)?.ramp:
 !surfaces.has(o.code)&&!isSpace(o)&&!global.AtlasRoundabout?.is(o)
function surface(objects,point,skip,layout=context(objects)){
 let best={z:0,priority:0,label:'기준면'}
 for(const root of objects){
  if(root.instanceId===skip||bare(root,layout)||layout.network?.covered.has(root.instanceId))continue
  // A raised strip that runs on under a street would lift what stands there.
  if(raised(root)&&layout.plots?.get(root.instanceId)?.every(p=>!support(p,point)))continue
  const shaped=root.code===C||root.code==='curb.ramp'||root.code===siteGate||root.options?.buildingType||layout.mouths?.has(root.instanceId)||
   root.code===road&&layout.network?.byId.has(root.instanceId)||root.code===paving&&
    (layout.curves?.has(root.instanceId)||['panels','fills'].some(k=>layout.network?.masks?.get(root.instanceId)?.[k]))
  // Lots along both sides of a bend have the ground up to its curve as well.
  const more=layout.plots?.get(root.instanceId)?.find(p=>p.added&&support(p,point))
  const s=support(more||(shaped?attach(root,layout):root),point)
  if(!s||s.priority<best.priority)continue
  // At a shared corner each ramp removes material from the same pavement.
  const sharedCut=s.label==='낮춤 구간'&&best.label===s.label
  if(s.priority>best.priority||(sharedCut?s.z<=best.z:s.z>=best.z))best=s
 }
 if(best.priority<1&&layout.network?.corners.length){
  for(const c of layout.network.corners){
   if(c.ids.includes(skip))continue
   if(global.AtlasSideCorners.level(point,[c])==='road')return {z:c.z,priority:1,label:'차도',id:c.ids[0]}
  }
 }
 return best
}
// Tells what can be the floor at a place, for someone who asks for many places in one
// scene. A street or a strip counts as far as it goes, with the pieces that a bend adds
// to it, a house as far as its yard, and anything else always.
function floors(objects,layout=context(objects)){
 const list=objects.filter(o=>!bare(o,layout)).map(o=>{
  const {rotation,position:[x,y],options={}}=o,pieces=layout.plots?.get(o.instanceId)||[]
  if(options.buildingType&&!layout.entries?.get(o.instanceId)?.ramp){
   const far=Math.hypot(options.widthMm/2,options.depthMm/2+options.frontDepthMm)+5
   return {o,box:[x-far,y-far,x+far,y+far]}
  }
  const known=(o.code===road||o.code===paving)&&!options.mapAngleDeg&&!layout.network?.masks?.get(o.instanceId)?.fills&&pieces.every(p=>p.box&&!p.mask?.fills)
  if(!known)return {o}
  const half=[options.lengthMm||(options.widthMm||global.ATLAS.items[o.code].design.dimensions[0])*(options.repeat||1),
   o.code===road?options.roadWidthMm||7200:options.walkWidthMm||3000].map(n=>n/2+5)
  const [w,h]=rotation%180?half.reverse():half,boxes=[[x-w,y-h,x+w,y+h],...pieces.map(p=>p.box)]
  return {o,box:[0,1,2,3].map(i=>Math[i<2?'min':'max'](...boxes.map(b=>b[i])))}
 })
 return ([x,y])=>{
  const found=[]
  for(const {o,box:b} of list)if(!b||b[0]<=x&&b[2]>=x&&b[1]<=y&&b[3]>=y)found.push(o)
  return found
 }
}
// A building rests on its own site. A neighbouring sidewalk only
// supplies a fallback level for lots drawn directly on the base plane.
function foundation(objects,item,bank,layout=context(objects)){
 // The way that an entrance opens is no floor for its fence, which stands beside it.
 if(item.code===siteFence&&layout.doors){
  objects=objects.filter(o=>o.code!==siteGate)
  layout=context(objects)
 }
 // A lift or a bus platform never stands on another one, see settleSurfaces.
 if(hasPlatform(item))return surface(objects.filter(o=>!hasPlatform(o)),item.position,item.instanceId,layout)
 if(isSpace(item))return surface(objects.filter(o=>!isSpace(o)&&!hasPlatform(o)),item.position,item.instanceId,layout)
 // The round corner of a street gives way to a house, so its lot is there again.
 if(layout.network?.corners.length&&global.AtlasRoadJoins.isHouse(item)&&global.AtlasSideCorners.level(item.position,layout.network.corners)==='road')
  layout=context(objects.filter(o=>o.instanceId!==item.instanceId).concat(item))
 if(item.options.buildingType&&bank?.height!=null){
  let site
  for(const pad of objects)if(pad.code===paving&&pad.options.site){
   if(raised(pad)&&layout.plots?.get(pad.instanceId)?.every(p=>!support(p,item.position)))continue
   const next=support(pad,item.position)
   if(next&&(!site||raised(pad)&&next.z>site.z))site=next
  }
  if(site)return site
  return {label:bank.p?.code===road?'골목 접점':'보도 접점',z:bank.height}
 }
 return global.AtlasLevels?.support(objects,item,layout)||surface(objects,item.position,item.instanceId,layout)
}
// Re-evaluate only anchors touched by a changed surface, preserving unrelated manual Z values.
function settle(objects,before,after,shapes){
 settleMany(objects,[before,after],shapes)
}
// Deleting or shortening the supporting pavement must not leave a loose
// slope. Check only previously linked ramps so old drawings with detached
// parts survive unrelated edits, and keep cuts carried by replacement tiles.
function detachLostCuts(objects,changes){
 if(!changes.some(o=>o?.code===paving)||!objects.some(o=>o.code==='curb.ramp'))return changes
 const current=new Set(objects)
 const removed=changes.filter(o=>o?.code===paving&&!current.has(o))
 if(!removed.length)return changes
 const pads=context(objects).ramps
 const loose=objects.filter(o=>o.code==='curb.ramp'&&!pads.has(o.instanceId))
 if(!loose.length)return changes
 const linked=global.AtlasContacts.resolve(removed.concat(loose)).ramps
 if(!linked.size)return changes
 for(let i=objects.length-1;i>=0;i--)if(linked.has(objects[i].instanceId))objects.splice(i,1)
 return changes.concat(loose.filter(o=>linked.has(o.instanceId)))
}
// A linked drag changes many supports, but only needs one final surface layout.
function settleMany(objects,changes,shapes){
 // The entrance of a fence goes first: its way closes here and opens there.
 if(changes.some(o=>o?.code===siteFence)&&objects.some(o=>o.code===siteGate)){
  const gates=objects.filter(o=>o.code===siteGate)
  global.AtlasMounts?.follow(objects)
  changes=changes.concat(gates,objects.filter(o=>o.code===siteGate&&!gates.includes(o)))
 }
 settleSurfaces(objects,detachLostCuts(objects,changes),shapes)
 global.AtlasMounts?.follow(objects)
}
function settleSurfaces(objects,changes,shapes){
 const edited=changes.concat(global.AtlasOverpass?.refresh(objects,shapes)||[]).filter(o=>o&&(o.code===siteGate||o.options?.buildingType||global.AtlasRoadJoins?.isHouse(o)||isSpace(o)||surfaces.has(o.code)||global.AtlasSetFit?.is(o.code)||global.AtlasLevels?.has(o)||global.AtlasPlots?.covers(o)))
 if(!edited.length)return
 const layout=context(objects),now=new Set(objects),was=new Map(changes.filter(o=>o&&!now.has(o)).map(o=>[o.instanceId,o]))
 // What a plan carried to another place has lost the floor that it had. What stood on
 // none, as in an older drawing, keeps its height.
 let floors
 const moved=new Set(changes.filter(o=>{
  const from=now.has(o)?was.get(o.instanceId)?.position:null
  if(!from?.some((n,i)=>i<2&&n!==o.position[i]))return false
  floors??=objects.map(o=>was.get(o.instanceId)||o).concat([...was.values()]).filter(o=>o.code===paving)
  return floors.some(floor=>support(floor,from))
 }))
 const touched=[]
 // Moving a narrow manual ramp can restore a wider automatic one, including
 // anchors outside the manual footprint. A nearby crossing can also trim a wing.
 for(const change of edited){
  if(change.code!==C&&change.code!=='curb.ramp')continue
  const other=change.code===C?'curb.ramp':C
  for(const obj of objects){
   if(obj.code!==other)continue
   const cross=obj.code===C?obj:change,ramp=obj.code===C?change:obj
   const [x,y]=rot([ramp.position[0]-cross.position[0],ramp.position[1]-cross.position[1]],-cross.rotation)
   const widthMm=cross.options.widthMm||3000
   if(Math.abs(x)>widthMm/2+(ramp.options.widthMm||1800)/2+2400||
      Math.abs(Math.abs(y)-(cross.options.roadWidthMm||7200)/2-1050)>10||
      (ramp.rotation-cross.rotation+360)%360!==(y>0?180:0)||Math.abs(ramp.position[2]-cross.position[2])>10)continue
   if(obj===ramp){touched.push(ramp);continue}
   // Restrict the refresh to this bank, preserving manual heights on the other.
   const position=rot([0,y],cross.rotation).map((n,i)=>n+cross.position[i])
   touched.push({...ramp,position,options:{widthMm}})
  }
 }
 if(layout.entries&&edited.some(o=>[road,paving,C,'curb.ramp'].includes(o.code))){
  for(const obj of objects)if(obj.options?.buildingType){
   const edge=layout.entries?.get(obj.instanceId)
   const A=global.AtlasAccess,f=A.front(obj.options)
   const bankChanged=edge?.id&&edited.some(o=>o.instanceId===edge.id)
   if(bankChanged)obj.position[2]=foundation(objects,obj,edge,layout).z+(obj.options.liftMm||0)
   // Adding the street last or removing it can activate/deactivate an entire
   // driveway, even for anchors that lie outside the street's own footprint.
   if(bankChanged||edited.some(o=>{
    if(o.instanceId===edge?.roadId)return true
    const [x,y]=A.local(obj,o.position)
    const half=o.code===road||o.code===paving?(o.options.lengthMm||(o.code===road?7200:3000)*(o.options.repeat||1))/2:4500
    return Math.abs(x)<half+obj.options.widthMm/2&&y>=f-10&&y<=f+walkWidth.max+9600
   }))touched.push(obj)
  }
 }
 // So can a street that comes or goes before an entrance of a building site.
 for(const obj of objects)if(obj.code===siteGate&&!touched.includes(obj)&&!edited.includes(obj))touched.push(obj)
 function affected(o,point){
  if(!o)return false
  if(o.code===siteGate){
   const [x,y]=global.AtlasAccess.local(o,point)
   return Math.abs(x)<=3000&&Math.abs(y)<=12000
  }
  if(o.options?.buildingType){
   const [x,y]=global.AtlasAccess.local(o,point)
   return Math.abs(x)<=o.options.widthMm/2&&y>=o.options.depthMm/2&&y<=global.AtlasAccess.front(o.options)+walkWidth.max
  }
  if(o.code===C){
   const [x,y]=rot([point[0]-o.position[0],point[1]-o.position[1]],360-o.rotation)
   return Math.abs(x)<=(o.options.widthMm||3000)/2+1200&&Math.abs(y)<=(o.options.roadWidthMm||7200)/2+1800
  }
  if(o.code==='curb.ramp'){
   const [x,y]=rot([point[0]-o.position[0],point[1]-o.position[1]],360-o.rotation)
   return Math.abs(x)<=(o.options.widthMm||1800)/2+1200&&Math.abs(y)<=1050
  }
  // The arms of a junction set take the ground of a lot. Nobody stays in the air there.
  if(global.AtlasSetFit?.is(o.code)&&global.AtlasSetFit.boxes(o).some(([l,t,r,b])=>point[0]>=l&&point[0]<=r&&point[1]>=t&&point[1]<=b))return true
  return support(o,point)
 }
 // A raised lot that loses ground to a street also gives up the narrow rest behind it.
 const {covers:cuts,meet:touch,takes}=global.AtlasPlots||{},lotOf=o=>o.options.pavingGroup||o.instanceId
 const cut=cuts&&objects.some(raised)?edited.filter(cuts).flatMap(takes):[]
 const hit=new Set(cut.length?objects.filter(o=>raised(o)&&cut.some(b=>touch(global.AtlasConstraints.bounds(o),b))).map(lotOf):[])
 const shrunk=hit.size?objects.filter(o=>raised(o)&&hit.has(lotOf(o))):[]
 // Re-evaluate only anchors on a return that appeared, moved or disappeared.
 let corners=[]
 const changesCorner=o=>o.code===road||o.code===C||o.code===zebra||global.AtlasRoadJoins.holds(o)
 if(layout.network&&edited.some(changesCorner)){
  const current=new Set(objects.filter(changesCorner))
  const previous=new Map([...current].map(o=>[o.instanceId,o]))
  for(const o of edited)if(current.has(o))previous.delete(o.instanceId)
  for(const o of edited)if(changesCorner(o)&&!current.has(o))previous.set(o.instanceId,o)
  const old=global.AtlasRoadJoins.resolve([...previous.values()]).corners
  const diff=new Map()
  for(const c of old.concat(layout.network.corners)){
   const key=[c.x,c.y,c.sx,c.sy,c.r,c.z,c.lowered,c.extendX,c.extendY].join('/')
   if(!diff.delete(key))diff.set(key,c)
  }
  corners=[...diff.values()]
 }
 // A walk also carries the ground up to the bend it runs around.
 const paved=edited.some(o=>o.code===paving)
 const changed=point=>edited.some(o=>affected(o,point))||touched.some(o=>affected(o,point))||
  shrunk.some(o=>affected(o,point))||paved&&global.AtlasBendWalks?.outside(point,layout.network?.bends)||
  corners.length&&(global.AtlasSideCorners.level(point,corners)||global.AtlasSideCorners.height?.(point,corners,150)!=null)
 const level=(base,obj)=>{
  // The way that an entrance opens through a walk of the map is no floor for its fence.
  const map=shapes?.length&&obj.code!==siteFence&&global.AtlasAccess?.openMap(shapes,objects)||shapes
  const mapped=!base.priority&&map?.length&&global.AtlasMapOrient.surface(map,obj.position)
  return (mapped?.z??base.z)+(obj.options.liftMm||0)
 }
 // A space rests on the underlying site. Resolve it before platforms and
 // furniture, including when the previous site/support has been removed.
 if(objects.some(isSpace)){
  const terrain=objects.filter(o=>!isSpace(o)&&!hasPlatform(o))
  for(const obj of objects)if(isSpace(obj)&&(edited.includes(obj)||changed(obj.position))){
   const z=level(surface(terrain,obj.position,obj.instanceId,layout),obj)
   if(z!==obj.position[2]){obj.position[2]=z;touched.push(obj)}
  }
 }
 // Set the platform bases before their passengers, independent of scene order.
 // A grade change under the centre can move the entire slab past a tile edge.
 if(objects.some(hasPlatform)){
  const terrain=objects.filter(o=>!hasPlatform(o))
  for(const obj of objects){
   if(!hasPlatform(obj)||!(edited.includes(obj)||changed(obj.position)))continue
   const z=level(surface(terrain,obj.position,obj.instanceId,layout),obj)
   if(z!==obj.position[2]){obj.position[2]=z;touched.push(obj)}
  }
 }
 const rises=edited.some(raised)||shrunk.length>0
 // Stairs can turn or get narrower, also by a lot beside them that is raised or
 // lowered, and those of a stream when one of its bridges comes or goes. Nobody
 // stays in the air where they were.
 const {covers,meet}=global.AtlasPlots||{},{bounds}=global.AtlasConstraints||{}
 const stairs=edited.some(isLot)&&global.AtlasLevels?objects.filter(global.AtlasLevels.has):
  objects.filter(o=>o.code==='water.stream'&&edited.some(q=>covers(q)&&meet(bounds(o),bounds(q))))
 const above=global.AtlasLevels?.concerns(edited.concat(stairs),objects,layout)
 for(const obj of objects){
  if(rises&&fixed(obj.code)&&changed(obj.position))putOn(objects,obj,layout)
  if(obj.options?.mount||!mounted(obj.code)||hasPlatform(obj)||isSpace(obj)||!moved.has(obj)&&!changed(obj.position)&&!above?.(obj))continue
  const bank=layout.entries?.get(obj.instanceId)
  obj.position[2]=level(foundation(objects,obj,bank,layout),obj)
  obj.position=global.AtlasStreams?.ashore(objects,obj,layout)||obj.position
 }
}
function unit(root,code,id,x,y,r,z,options={}){
 const pos=rot([x,y,z],root.rotation).map((n,i)=>n+root.position[i])
 return {...R.create(root.instanceId+'/'+id,code,pos[0],pos[1],(root.rotation+r)%360,pos[2],options),owner:root.instanceId}
}
// Retain the pack's stable child IDs for fittings, with fresh positions for each approach.
// A single continuous mesh replaces overlapping road, slab and curb drawings.
function expand(root){
 const plan=assemble(root)
 return root.options?.mapAngleDeg?global.AtlasBearing.parts(root,plan):plan
}
// Its lettering looks to the street, also where that is drawn later on the other side.
function entrance(root,part){
 if(root.entry?.sign<0)part.rotation=(root.rotation+180)%360
 const parts=[part],relations=root.options?.mount?global.AtlasMounts.relations(root).slice():[],pad=root.entry?.ramp
 if(pad){
  parts.push({...pad,owner:root.instanceId,mesh:true,checks:[pad],members:[road]})
  relations.push({type:'connected',a:root.instanceId,b:pad.instanceId,basis:'generated'})
 }
 return {parts,relations}
}
function assemble(root){
 if(root.options?.mount){
  const part={...root,owner:root.instanceId}
  if(root.code===siteGate)return entrance(root,part)
  if(root.code===zebra)Object.assign(part,{mesh:true,checks:[],members:[zebra]})
  // A family on a bench is still several people.
  if(root.code.startsWith('people.')){
   const plan=R.expand(root)
   return {parts:plan.parts,relations:global.AtlasMounts.relations(root).concat(plan.relations)}
  }
  return {parts:[part],relations:global.AtlasMounts.relations(root)}
 }
 if(global.AtlasKits?.items[root.code])return global.AtlasKits.expand(root)
 if(global.AtlasOverpass?.supports(root))return global.AtlasOverpass.expand(root)
 if(global.AtlasRoundabout?.is(root))return global.AtlasRoundabout.expand(root)
 if(global.AtlasStreams?.supports(root))return global.AtlasStreams.expand(root)
 if(root.covered&&root.code===paving)return {parts:[],relations:[]}
 if(root.code===siteGate)return entrance(root,{...root,owner:root.instanceId})
 if(root.code===siteFence&&root.doors){
  // The panels in the place of an entrance are taken down.
  const plan=R.expand(root),gone=new Set(root.doors.flatMap(x=>global.AtlasMounts.gatePanels(root,x).map(p=>p.instanceId)))
  return {...plan,parts:plan.parts.filter(p=>!gone.has(p.instanceId))}
 }
 const A=global.AtlasAvenue
 if(A&&root.code===A.strip&&root.options.repeat>1){
  const count=root.options.repeat,step=global.ATLAS.items[A.strip].stretchPolicy.stepMm
  const parts=Array.from({length:count},(_,i)=>unit(root,A.strip,'repeat'+i,(i-(count-1)/2)*step,0,0,0))
  return {parts,relations:[]}
 }
 if(A?.isTree(root.code)&&(root.options?.guard||root.options?.grate)){
  const parts=[{...root,owner:root.instanceId}],relations=[]
  for(const key of ['grate','guard']){
   if(!root.options[key]||key==='grate'&&A.hasPlate(root.code))continue
   const part=unit(root,A[key],key,0,0,0,0)
   parts.push(part)
   relations.push({type:'attached',a:part.instanceId,b:root.instanceId,basis:'generated'})
  }
  return {parts,relations}
 }
 if(root.options?.buildingType&&root.entry?.id){
  const parts=[{...root,owner:root.instanceId}],relations=[{type:'adjacent',a:root.instanceId,b:root.entry.id,basis:'generated'}]
  const pad=root.entry.ramp
  if(pad){
   parts.push({...pad,owner:root.instanceId,mesh:true,checks:[pad],members:pad.through?[road]:['sidewalk.driveway','curb.ramp']})
   relations.push({type:'connected',a:root.instanceId,b:pad.instanceId,basis:'generated'})
  }
  return {parts,relations}
 }
 if(!base.includes(root.code))return R.expand(root)
 const junction=root.code===J
 const terrain={...root,owner:root.instanceId,mesh:true,checks:[],members:[root.code]}
 const parts=[terrain],relations=[]
 if(root.code===paving&&root.contacts?.some(c=>(root.options.walkHeightMm??150)>c.baseZ))terrain.members.push('curb.straight.high')
 if(root.ramp)relations.push({type:'adjacent',a:root.instanceId,b:root.ramp.id,basis:'generated'})
 if(!junction&&root.code!==C)return {parts,relations}
 const g=settings(root),{h,H}=g
 const link=(type,a,b)=>relations.push({type,a,b,basis:'generated'})
 const anyRegular=g.arms?g.arms.some(a=>a.enabled):g.regular
 const anyDiagonal=g.arms?g.arms.some(a=>a.diagonalEnabled):g.diagonal
 if(anyRegular||anyDiagonal)terrain.members.push('crossing.zebra')
 if(junction||root.landings?.negative||root.landings?.positive)terrain.members.push(paving)
 const slopes=g.arms?g.arms.some(a=>a.activeA||a.activeB||a.walkHeightMm>0&&a.diagonalEnabled&&a.lowerD):g.lower
 const handCut=g.cornerCuts?.some(c=>(g.arms?.[c.i].walkHeightMm??H)>0)
 if((junction&&(slopes||handCut))||landing(root,-1)||landing(root,1))terrain.members.push('curb.ramp','curb.straight.low','curb.transition.left','curb.transition.right')
 if(junction){
  terrain.members.push(road)
  if(g.arms?g.arms.some(a=>a.walkHeightMm>0):H>0)terrain.members.push('curb.straight.high')
 }
 if(anyDiagonal)terrain.members.push('sidewalk.tactile.dot')
 if(junction||!root.approaches||root.approaches.length)terrain.members.push('traffic_control.marking.stop_line')
 if(root.options.turnArrows!==false&&(junction?root.options.centerLines!==false:root.approaches?.some(a=>a.arrows)))terrain.members.push('traffic_control.marking.arrow')
 for(let i=0;i<(junction?4:1);i++){
  const arm=g.arms?.[i],center=arm?.center??g.center,w=arm?.widthMm??g.w
  const regular=arm?.enabled??g.regular,diagonal=arm?.diagonalEnabled??g.diagonal
  const prefix=junction?'ESWN'[i]+'-walk/':'',angle=90*i
  const make=(id,code,x,y,turn=0,z=0,options={})=>{
   const xy=rot([x,y],angle)
   return unit(root,code,prefix+id,...xy.slice(0,2),angle+turn,z,options)
  }
  const add=(...args)=>{const piece=make(...args);parts.push(piece);return piece.instanceId}
  const bars=root.instanceId+'/'+prefix+'bars'
  if(regular)terrain.checks.push(make('bars','crossing.zebra',center,0,0,0,{widthMm:w,depthMm:h*2}))
  for(const s of [-1,1]){
   const side=s===1?'B-':'A-',turn=s===1?180:0
   const pad=landing(root,s),sectorId=(s<0?i+3:i)%4,corner=g.arms?.[sectorId]
   const height=corner?.walkHeightMm??H
   const full=height>0&&g.fullCorners?.includes(sectorId)
   const hasSlope=junction?(full&&regular||(arm?(s<0?arm.activeA:arm.activeB):g.lower&&regular)):!!pad
   const rampWidth=arm&&!(full&&regular)?(s<0?arm.widthAMm:arm.widthBMm):w
   const rampCenter=arm&&!(full&&regular)?(s<0?arm.centerA:arm.centerB):center
   const meetsBars=hasSlope&&regular&&2*Math.abs(rampCenter-center)<w+rampWidth
   const sideSurface=s<0?root.landings?.negative:root.landings?.positive
   if(!junction&&!sideSurface)continue
   const fits=(x,radius,d)=>junction||(sideSurface.start<=x-radius&&sideSurface.end>=x+radius&&sideSurface.depth>=d)
   const top=x=>junction?height:sideSurface&&x>=sideSurface.start&&x<=sideSurface.end?sideSurface.height:0
   const slot=(id,code,x,y,z)=>add(side+id,code,center-s*x,s*y,turn,z??top(-s*x))
   const id=suffix=>root.instanceId+'/'+prefix+side+suffix
   if(hasSlope){
    terrain.checks.push(make(side+'ramp','curb.ramp',rampCenter,s*(h+1050),turn,0,{widthMm:rampWidth}))
    link('connected',id('left'),id('low'));link('connected',id('low'),id('right'))
    if(meetsBars)link('pedestrian-access',id('ramp'),bars)
   }
   if(regular){
    if(sideSurface)link('adjacent',bars,sideSurface.id)
    // Centre tactile guidance on the usable opening, including offset manual cuts.
    const opening=sideSurface?.opening
    const offset=opening?-s*(opening.lo+opening.hi)/2:0
    const count=Math.floor((opening?opening.hi-opening.lo:w)/600)
    if(count&&fits(-s*offset,300,3000)){
     const line=slot('line','sidewalk.tactile.line',offset,h+2700)
     for(let j=0;j<count;j++){
      const u=offset-count*300+300+600*j
      if(fits(-s*u,300,2400))link('guides-to',slot('dot'+j,'sidewalk.tactile.dot',u,h+2100),line)
     }
    }
    const drainX=s*(w/2+850)
    if(!sideSurface?.manualSpans?.some(({lo,hi})=>lo<drainX+385&&hi>drainX-385)){
     const drain=slot('inlet','drainage.inlet',-w/2-850,h-420,0)
     link('adjacent',drain,meetsBars?id('left'):bars)
    }
   }
   if(root.options.signals!==false&&(regular||(corner?.diagonalEnabled??diagonal))){
    // On a scramble, keep both masts outside the two adjacent slopes.
    // Moving the mast to the outer corner must not turn its face away from the crossing.
    const direction=full||(corner?.diagonalEnabled??diagonal)&&regular?1:s,orientation=s===1?180:0
    let x=regular?center+direction*(w/2+1450):h+Math.max(3600,g.r)
    if(hasSlope&&Math.abs(x-rampCenter)<rampWidth/2+1450){
     x=rampCenter+(regular?direction:1)*(rampWidth/2+1450)
    }
    if(full)x=Math.max(x,global.AtlasCornerCuts.reach(g,i,s<0?'A':'B')+1450)
    // Keep the mast base clear of the existing ramp and its transition.
    for(const {lo,hi} of sideSurface?.manualSpans||[]){
     if(x>lo-1450&&x<hi+1450)x=direction>0?hi+1450:lo-1450
    }
    if(!fits(x,190,968))continue
    const poleZ=g.cornerCuts?Math.round(level(rot([x,s*(h+780)],angle),g)):top(x)
    const pole=add(side+'pole','traffic_control.signal.pole',x,s*(h+780),orientation,poleZ)
    const head=add(side+'head','traffic_control.signal.head',x-s*R.signalReach,s*(h+780),orientation,poleZ+2920)
    link('attached',head,pole)
   }
  }
  if(diagonal){
   const edge=S.entry(h,g.r,g.corner)
   const diagId=root.instanceId+'/diag-'+i
   if(g.fullCorners?.includes(i)||(arm?arm.lowerD||arm.walkHeightMm===0:g.lower||H===0))
    link('pedestrian-access',diagId+'/landing',diagId+'/bars')
   // Collision checks use the same 45-degree strip as the painted bars.
   terrain.checks.push({...make('diagonal','crossing.zebra',edge/2,edge/2),diagonal:true,
    options:{widthMm:g.dw,depthMm:Math.SQRT2*edge}})
  }
 }
 return {parts,relations}
}
global.AtlasGround={context,attach,landing,choices,allowed,defaults,roadLength,roadWidth,dragWidth,walkWidth,lotRise,lotHeight,isLot,raised,rampWidth,islandAxes,fields,read,cornerRadius,settings,arm,editArm,sector,contour,diagonalRamp,profile,inset,level,mounted,settles,putOn,hasPlatform,support,surface,floors,foundation,settle,settleMany,expand,base}
})(globalThis)
