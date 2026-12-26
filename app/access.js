// Resolve the property edge against the back of an independent pavement.
// The vehicle crossing is computed from the scene and never stored as a second asset.
(function(root){
'use strict'
const road='road.straight',walk='sidewalk.paving'
// The clear way between the posts of a site entrance, and how far off a street
// is still the one in front of it.
const siteGate='street_furniture.construction_gate',gateWay=6000,siteReach=12000
const R=root.Recipes
const rot=root.AtlasBearing?.rot||R.rot,angle=root.AtlasBearing?.angle||(o=>o.rotation)
const halfSpan=o=>(o.options.lengthMm??(o.code===road?7200:3000)*(o.options.repeat||1))/2
const front=o=>o.depthMm/2+(o.frontDepthMm||0)
const local=(b,p)=>rot([p[0]-b.position[0],p[1]-b.position[1]],-angle(b))
const world=(b,x,y,z)=>rot([x,y,0],angle(b)).map((n,i)=>i===2?z:n+b.position[i])
const walkDepth=(b,p)=>sameAxis(b,p)?p.options.walkWidthMm||3000:p.options.lengthMm||3000
const sameAxis=(a,b)=>(a.rotation-b.rotation)%180===0
function contact(b,objects,tolerance=10,auto=false){
 const o=b.options,d=front(o)
 // A modular curb cut requires one common axis along the whole property
 // edge. A slanted apron touching one corner of a tile doesn't qualify.
 if(o.mapAngleDeg)return null
 let best=null
 for(const p of objects){
  const alley=p.code===road&&p.options.roadWidthMm<6000
  if(p.options?.site||(p.code!==walk&&!alley)||!sameAxis(b,p)&&!(p.code===walk&&!(p.options.repeat>1)))continue
  const [x,y]=local(b,p.position),half=sameAxis(b,p)?halfSpan(p):(p.options.walkWidthMm||3000)/2
  if(Math.abs(x)>half+10)continue
  for(const sign of auto?[1,-1]:[1]){
   const delta=y-sign*(d+(alley?p.options.roadWidthMm/2:walkDepth(b,p)/2))
   if(Math.abs(delta)>tolerance||best&&Math.abs(best.delta)<=Math.abs(delta))continue
   const height=p.position[2]+(alley?0:p.options.walkHeightMm??150)
   best={p,delta,sign,height}
  }
 }
 return best
}
function snap(b,objects,reach){
 const m=contact(b,objects,reach,true)
 if(!m)return null
 const position=world(b,0,m.delta,b.position[2]),rotation=(b.rotation+(m.sign<0?180:0))%360
 const next={...b,position,rotation}
 const w=b.options.widthMm/2,d=front(b.options)
 return {targetId:m.p.instanceId,position,rotation,guide:[world(next,-w,d,m.height),world(next,w,d,m.height)],label:m.p.code===road?'골목과 대지 경계':'보도와 대지 경계'}
}
function connection(b,objects,occupied){
 const o=b.options,pad=contact(b,objects)
 if(!pad)return {status:'앞에 이어진 보도가 없어요.'}
 const {p,height}=pad
 const base={id:p.instanceId,height}
 if(p.code===road)return {...base,status:'골목에 바로 닿아서 턱이 없어요.'}
 base.walkWidthMm=walkDepth(b,p)
 if(!root.AtlasLots.vehicle(o))return {...base,status:'보도와 맞닿아 있어요.'}
 const cut=o.passage==='cut'
 const edge=front(o)+base.walkWidthMm,gate=o.gateWidthMm||3000
 const street=objects.find(t=>{
  if(t.code!==road||!sameAxis(b,t))return false
  const [x,y]=local(b,t.position)
  return Math.abs(x)<=halfSpan(t)&&Math.abs(y-edge-(t.options.roadWidthMm||7200)/2)<=10
 })
 if(!street)return {...base,status:'앞에 이어진 차도가 없어요.'}
 base.roadId=street.instanceId
 base.roadZ=street.position[2]
 if(!cut&&o.curbAccess===false)return {...base,status:'턱을 그대로 뒀어요.'}
 const level=height-street.position[2]
 if(level<0)return {...base,status:'차도가 보도보다 높아서 이을 수 없어요.'}
 if(!cut&&level===0)return {...base,status:'차도와 높이가 같아요.'}
 if(!cut&&base.walkWidthMm<1800)return {...base,status:'보도가 좁아서 턱을 그대로 뒀어요.'}
 for(const t of occupied){
  if(!sameAxis(b,t))continue
  const [x,y]=local(b,t.position),cross=t.code===R.crossing
  const dist=cross?y-(t.options.roadWidthMm||7200)/2:y+(t.rotation===b.rotation?1050:-1050)
  if(Math.abs(dist-edge)>10)continue
  if(Math.abs(x)<gate/2+(t.options.widthMm||(cross?3000:1800))/2+2400)
   return {...base,status:'횡단보도나 턱낮춤과 겹쳐서 턱을 그대로 뒀어요.'}
 }
 const position=world(b,0,edge-1050,street.position[2])
 const ramp=R.create(b.instanceId+'/entry','curb.ramp',position[0],position[1],b.rotation,position[2],{widthMm:gate})
 if(cut){
  const rows=[]
  // Both banks of the join must support the full gate width. A modular
  // seam may cross the opening, but a gap between tiles cannot.
  for(const code of [walk,road]){
   const spans=[]
   for(const tile of objects){
    if(tile.options?.site||tile.code!==code||!sameAxis(b,tile))continue
    const [x,y]=local(b,tile.position),paved=code===walk
    if(paved&&walkDepth(b,tile)!==base.walkWidthMm)continue
    const distance=paved?edge-base.walkWidthMm/2:edge+(tile.options.roadWidthMm||7200)/2
    if(Math.abs(y-distance)>10)continue
    if(paved?tile.position[2]+(tile.options.walkHeightMm??150)!==height:tile.position[2]!==base.roadZ)continue
    const half=halfSpan(tile)
    const a=Math.max(-gate/2,x-half),z=Math.min(gate/2,x+half)
    if(z<=a)continue
    const same=tile.rotation===b.rotation
    rows.push({id:tile.instanceId,sign:same?-1:1,from:same?a-x:x-z,to:same?z-x:x-a})
    spans.push([a,z])
   }
   let covered=-gate/2
   for(const [a,z] of spans.sort((a,b)=>a[0]-b[0]))if(a<=covered+10)covered=Math.max(covered,z)
   if(covered<gate/2-10)return {...base,status:'진입 폭 전체에 보도와 차도가 필요해요.'}
  }
  ramp.through=true
  ramp.options.walkWidthMm=base.walkWidthMm
  ramp.ramp={height:level,id:p.instanceId}
  return {...base,ramp,rows,status:'보도를 끊고 차도 높이로 이었어요.'}
 }
 return {...base,ramp,status:'보도 턱 '+level/10+' cm를 차도 높이로 낮췄어요.'}
}
// Lorries have to get from a site entrance to the street before or behind it.
// `sign` tells the side, `lane` is what they drive over, and `blocker` something
// that keeps the sidewalk there from being opened.
function siteEntry(gate,items){
 if(gate.options?.mapAngleDeg)return null
 const half=gateWay/2,crossways=t=>(gate.rotation-t.rotation)%180!==0
 let best=null
 for(const t of items){
  if(t.code!==road||crossways(t)||t.options.mapAngleDeg)continue
  const [x,y]=local(gate,t.position)
  if(Math.abs(x)>=halfSpan(t)+half-10)continue
  const sign=y<0?-1:1,far=sign*y-(t.options.roadWidthMm||7200)/2
  if(far<0||far>siteReach||best&&(best.far<far||best.far===far&&best.sign>=sign))continue
  best={far,sign,street:t,middle:sign*y}
 }
 const area=(sign,far,near=0)=>{
  const ends=[world(gate,-half,sign*near,0),world(gate,half,sign*far,0)]
  return [0,1].map(i=>Math.min(ends[0][i],ends[1][i])).concat([0,1].map(i=>Math.max(ends[0][i],ends[1][i])))
 }
 const meets=(a,b)=>a[0]<b[2]-10&&a[2]>b[0]+10&&a[1]<b[3]-10&&a[3]>b[1]+10
 // The walk of a junction is one piece with it and cannot be opened.
 for(const t of items)if(root.AtlasSetFit?.is(t.code)&&root.AtlasSetFit.boxes(t).some(b=>meets(b,area(best?.sign??1,best?.far??siteReach))))
  return {blocker:t,far:best?.far??siteReach,sign:best?.sign??1,lane:area(best?.sign??1,best?.far??siteReach)}
 if(!best)return null
 const {far,sign,street,middle}=best,roadZ=street.position[2],entry={sign,far,lane:area(sign,far),roadId:street.instanceId,roadZ}
 for(const t of items){
  const cross=t.code===R.crossing
  if(!cross&&t.code!=='crossing.zebra'&&t.code!=='curb.ramp'||crossways(t))continue
  const [x,y]=local(gate,t.position),width=t.options.widthMm||(t.code==='curb.ramp'?1800:3000)
  if(Math.abs(sign*y-middle)>(street.options.roadWidthMm||7200)/2+1500)continue
  if(Math.abs(x)<half+width/2+(t.code==='crossing.zebra'?0:2400)-10)return {...entry,blocker:t}
 }
 // Strips of paving from the kerb towards the fence, one behind the other.
 const tiles=items.filter(t=>t.code===walk&&!t.options.site&&!t.options.mapAngleDeg&&Math.abs(t.position[2]-roadZ)<1000).map(t=>{
  const same=!crossways(t),[x,y]=local(gate,t.position),w=t.options.walkWidthMm||3000
  return {t,same,x,half:same?halfSpan(t):w/2,front:sign*y+(same?w:2*halfSpan(t))/2,depth:same?w:2*halfSpan(t)}
 }).filter(q=>Math.abs(q.x)<q.half+half-10&&q.front>10)
 let edge=far,first=null
 const rows=[]
 // What is open of a strip or a street, in its own direction.
 const open=(t,x,long)=>{
  const same=gate.rotation===t.rotation,ends=[Math.max(-half,x-long),Math.min(half,x+long)].map(n=>same?n-x:x-n).sort((a,b)=>a-b)
  rows.push({id:t.instanceId,sign:same===(sign>0)?-1:1,from:ends[0],to:ends[1],z:roadZ})
 }
 for(;edge>10;){
  const strip=tiles.filter(q=>Math.abs(q.front-edge)<=10)
  if(!strip.length)break
  first??=strip.reduce((a,b)=>(b.t.options.walkHeightMm??150)>(a.t.options.walkHeightMm??150)?b:a)
  for(const {t,same,x,half:long} of strip)if(same)open(t,x,long)
  edge-=Math.max(...strip.map(q=>q.depth))
 }
 if(!first)return entry
 // The kerb of the street has no line there either.
 for(const t of items)if(t.code===road&&!crossways(t)&&t.position[2]===roadZ){
  const [x,y]=local(gate,t.position)
  if(Math.abs(sign*y-(t.options.roadWidthMm||7200)/2-far)>10)continue
  if(Math.abs(x)<halfSpan(t)+half)open(t,x,halfSpan(t))
 }
 const height=Math.max(0,first.t.position[2]+(first.t.options.walkHeightMm??150)-roadZ),depth=far-edge
 const spot=world(gate,0,sign*(far-1050),roadZ)
 const ramp=R.create(gate.instanceId+'/entry','curb.ramp',spot[0],spot[1],(gate.rotation+(sign<0?180:0))%360,roadZ,{widthMm:gateWay,walkWidthMm:depth})
 Object.assign(ramp,{through:true,ramp:{height,id:first.t.instanceId}})
 // A strip is open for its whole depth, also where it runs on behind the fence.
 return {...entry,lane:area(sign,far,Math.min(0,edge)),id:first.t.instanceId,ramp,rows}
}
// `sets` are junctions that are not among the streets and walks.
function resolve(items,gates=items.filter(o=>o.code===siteGate),sets=[]){
 const sites=items.filter(b=>b.options.buildingType),entries=new Map()
 if(!sites.length&&!gates.length)return root.AtlasContacts.resolve(items)
 const occupied=items.filter(o=>o.code===R.crossing||o.code==='curb.ramp')
 const list=items.slice()
 for(const gate of gates){
  const c=siteEntry(gate,sets.length?items.concat(sets):items)
  if(!c)continue
  entries.set(gate.instanceId,c)
  if(c.ramp)occupied.push(c.ramp)
 }
 for(const b of sites){
  const c=connection(b,items,occupied)
  entries.set(b.instanceId,c)
  if(c.ramp){if(!c.ramp.through)list.push(c.ramp);occupied.push(c.ramp)}
 }
 const layout=root.AtlasContacts.resolve(list)
 layout.entries=entries
 layout.gaps=new Map()
 for(const c of entries.values())if(c.ramp){
  if(c.ramp.through){
   for(const {id,...gap} of c.rows){
    if(!layout.gaps.has(id))layout.gaps.set(id,[])
    layout.gaps.get(id).push(gap)
   }
   continue
  }
  c.ramp.ramp=layout.ramps.get(c.ramp.instanceId)
  if(!c.ramp.ramp)delete c.ramp
 }
 return layout
}
// The same on a street of an imported map. That one is a curve in `mapShapes` and
// runs at any angle, so the way is measured along its centre line: `from` and `to`
// are fractions of the street, like the gaps of a walk. A street that runs across
// is not the one in front, nor is one behind a house of the map.
const askew=Math.cos(Math.PI/6),leastWay=4000
function mapEntry(gate,shapes){
 if(!shapes?.length)return null
 const half=gateWay/2,F=root.AtlasMapFittings,[gx,gy]=gate.position
 let best=null
 for(const [index,street] of shapes.entries()){
  if(street.kind!=='road')continue
  for(let i=1;i<street.points.length;i++){
   const p=street.points[i-1],q=street.points[i],[a,b]=local(gate,p),[c,d]=local(gate,q),length=Math.hypot(c-a,d-b)
   if(a*c>0||a===c||Math.abs(c-a)/length<askew)continue
   const y=b-a*(d-b)/(c-a),sign=y<0?-1:1,far=Math.abs(y)-street.widthMm/2*length/Math.abs(c-a)
   if(far<0||far>siteReach||best&&(best.far<far||best.far===far&&best.sign>=sign))continue
   const left=(gy-p[1])*(q[0]-p[0])-(gx-p[0])*(q[1]-p[1])<0
   best={index,street,sign,far,side:left?'left':'right'}
  }
 }
 if(!best)return null
 const {index,street,sign,far,side}=best,pave=street.walks?.[side],near=pave?Math.min(0,far-pave.walkWidthMm):0
 for(const s of shapes)if(s.kind==='building')for(const x of [-half+100,0,half-100])for(let y=250;y<far;y+=500)
  if(root.AtlasMapShapes.contains(s.points,world(gate,x,sign*y,0)))return null
 const at=[-half,half].flatMap(x=>[far,far-(pave?.walkWidthMm||0)].map(y=>F.nearest(street,world(gate,x,sign*y,0)).at))
 const from=Math.min(...at),to=Math.max(...at)
 // The lane in quarter turns, as the footprints of things are, see constraints.js.
 const ends=[[-half,near],[half,far]].map(([x,y])=>R.rot([x,sign*y],gate.rotation).map((n,i)=>n+gate.position[i]))
 const lane=[0,1].map(i=>Math.min(ends[0][i],ends[1][i])).concat([0,1].map(i=>Math.max(ends[0][i],ends[1][i])))
 const entry={map:true,index,side,sign,far,from,to,lane}
 let length=0
 const along=street.points.map((p,i)=>length+=i?Math.hypot(p[0]-street.points[i-1][0],p[1]-street.points[i-1][1]):0)
 let lo=from*length,hi=to*length
 const crossing=street.crossings?.find(c=>Math.abs(c.at*length-(lo+hi)/2)<(hi-lo+c.widthMm)/2+(c.assembly?2300:160))
 if(crossing)return {...entry,blocker:{code:crossing.assembly?R.crossing:'crossing.zebra',options:{},position:gate.position}}
 // The walk round the corner of a junction is one piece and stays. Beside it the way
 // may be narrower, as long as a lorry gets through.
 if(pave)for(const [i,{before=0,after=0}] of root.AtlasMapJoins.cached(shapes).edges.get(index)?.[side==='left'?-1:1]||[]){
  const a=along[i]-before,b=along[i]+after
  // It has to end a little before the corner, or the walk leaves that out too.
  if(before+after<=0||a-2>=hi||b+2<=lo)continue
  if(a<=lo)lo=b+2
  else if(b>=hi)hi=a-2
  else hi=lo
 }
 if(pave&&hi-lo<leastWay)return {...entry,blocker:{code:R.junction,options:{},position:gate.position}}
 return {...entry,from:lo/length,to:hi/length,open:!!pave}
}
// The map with the walks open before the entrances of building sites. The map of the
// scene is never changed: without an entrance this is that map itself, and with one
// a copy that is kept as long as neither of them changes.
const opened=new WeakMap()
function openMap(shapes,objects){
 const gates=shapes?.length?objects.filter(o=>o.code===siteGate):[]
 if(!gates.length)return shapes
 const key=JSON.stringify(gates.map(o=>[o.position,angle(o)])),known=opened.get(shapes)
 if(known?.key===key)return known.map
 const map=shapes.slice()
 for(const gate of gates){
  const c=mapEntry(gate,shapes)
  if(!c?.open)continue
  const street=map[c.index],pave=street.walks[c.side],gaps=[]
  for(const [a,b] of [...pave.gaps||[],[c.from,c.to]].sort((a,b)=>a[0]-b[0])){
   if(gaps.length&&a<=gaps.at(-1)[1])gaps.at(-1)[1]=Math.max(b,gaps.at(-1)[1])
   else gaps.push([a,b])
  }
  map[c.index]={...street,walks:{...street.walks,[c.side]:{...pave,gaps}},ways:[...street.ways||[],{side:c.side,from:c.from,to:c.to}]}
 }
 const result=map.some((s,i)=>s!==shapes[i])?map:shapes
 opened.set(shapes,{key,map:result})
 return result
}
// The ground of such a way from the kerb to the back of the walk, in plan.
function wayRing(street,{side,from,to},depth=street.walks[side].walkWidthMm,over=0){
 const sign=side==='left'?-1:1,{points}=street,ring=[[],[]]
 const total=points.reduce((n,p,i)=>n+(i?Math.hypot(p[0]-points[i-1][0],p[1]-points[i-1][1]):0),0),n=Math.min(24,Math.max(1,Math.ceil((to-from)*total/500)))
 for(let i=0;i<=n;i++){
  const p=root.AtlasMapZebra.station(street,from+(to-from)*i/n),{u,v}=root.AtlasMapFittings.nearest(street,p)
  for(const [j,d] of [street.widthMm/2-over,street.widthMm/2+depth].entries())ring[j].push([p[0]-sign*v*d,p[1]+sign*u*d])
 }
 return ring[0].concat(ring[1].reverse())
}
root.AtlasAccess={siteGate,siteEntry,mapEntry,openMap,wayRing,contact,snap,resolve,local,front,world}
})(globalThis)
