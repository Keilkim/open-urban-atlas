// Resolve the property edge against the back of an independent pavement.
// The vehicle crossing is computed from the scene and never stored as a second asset.
(function(root){
'use strict'
const road='road.straight',walk='sidewalk.paving'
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
function resolve(items){
 const sites=items.filter(b=>b.options.buildingType),entries=new Map()
 if(!sites.length)return root.AtlasContacts.resolve(items)
 const occupied=items.filter(o=>o.code===R.crossing||o.code==='curb.ramp')
 const list=items.slice()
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
root.AtlasAccess={contact,snap,resolve,local,front,world}
})(globalThis)
