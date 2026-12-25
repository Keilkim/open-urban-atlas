// A drawn intersection is identified by two roads. Each horizontal run
// may have several independent crossings. Never key edits by a screen point.
(function(root){
'use strict'
const road='road.straight'
const quadrant=(x,y)=>x>0?(y>0?0:3):(y>0?1:2)
const sector=c=>quadrant(c.sx,c.sy)
const four=[0,1,2,3]
function read(rows){
 const ids=new Set(),invalid=()=>{throw Error('교차로에 이어진 차도와 턱낮춤 설정을 확인하세요.')}
 if(!Array.isArray(rows)||rows.length>3000)invalid()
 return rows.map(row=>{
  const id=row?.roadId
  if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(id)||ids.has(id))invalid()
  ids.add(id)
  const out={roadId:id}
  if(row.scramble!==undefined&&typeof row.scramble!=='boolean')invalid()
  if(row.scramble)out.scramble=true
  for(const key of ['fullCorners','scrambleCorners'])if(Object.hasOwn(row,key)){
   const indices=root.AtlasCornerCuts.readFull(row[key])
   if(key==='scrambleCorners'&&out.scramble||indices.length&&key==='fullCorners')out[key]=indices
  }
  return out
 }).filter(r=>r.scramble||r.fullCorners)
}
const get=(host,id)=>host?.options?.intersections?.find(r=>r.roadId===id)
function set(host,id,patch){
 const options={...host.options}
 const rows=(options.intersections||[]).filter(r=>r.roadId!==id)
 if(patch)rows.push({...patch,roadId:id})
 const next=read(rows)
 if(next.length)options.intersections=next
 else delete options.intersections
 return {...host,options,position:[...host.position]}
}
function edit(host,node,indices,on,mode){
 const id=node.ids[1],row={...get(host,id)}
 if(mode){
  if(mode==='scramble'&&node.kind==='cross')row.scramble=true
  else{delete row.scramble;delete row.scrambleCorners}
 }else{
  const key=node.scramble?'scrambleCorners':'fullCorners'
  const enabled=new Set(row[key]??(node.scramble?four:[]))
  for(const i of indices)if(on)enabled.add(i);else enabled.delete(i)
  row[key]=[...enabled]
 }
 return set(host,id,row)
}

// A merged or split stroke can change either owner ID. Transfer only
// existing edits at an unchanged meeting point, never to a new branch.
function rebind(previous,objects,removed){
 if(!removed.length||!previous.some(o=>o.options.intersections))return
 const ids=new Set(removed.map(o=>o.instanceId))
 const oldById=new Map(previous.map(o=>[o.instanceId,o]))
 const joins=root.AtlasRoadJoins,lookup=n=>[n.x,n.y,n.z].join('/')
 const nodes=new Map(joins.resolve(objects).nodes.map(n=>[lookup(n),n]))
 const index=new Map(objects.map((o,i)=>[o.instanceId,i]))
 for(const [i,host] of objects.entries())if(host.options.intersections){
  const options={...host.options}
  const rows=options.intersections.filter(row=>oldById.has(host.instanceId)&&!ids.has(host.instanceId)&&!ids.has(row.roadId))
  if(rows.length)options.intersections=rows
  else delete options.intersections
  objects[i]={...host,options}
 }
 for(const n of joins.resolve(previous).nodes){
  if(!n.ids.some(id=>ids.has(id)))continue
  const row=get(oldById.get(n.ids[0]),n.ids[1]),next=nodes.get(lookup(n))
  if(!row||!next)continue
  const i=index.get(next.ids[0])
  objects[i]=set(objects[i],next.ids[1],row)
 }
}

// Existing independent crossings can be several metres past the tangent.
// Reach their outside edge without following unrelated mid-block stripes.
function extensions(node,corner,marks){
 const reach=[0,0]
 for(const axis of [0,1]){
  const sign=axis?corner.sy:corner.sx
  const origin=axis?node.y:node.x
  const tangent=Math.abs((axis?corner.y:corner.x)-origin)+corner.r
  for(const a of node.scrambleArms||[])if(a.axis===axis&&a.sign===sign)
   reach[axis]=Math.max(reach[axis],a.hi-tangent)
  for(const m of marks){
   if((m.rotation%180?1:0)!==axis||Math.abs(m.position[2]-node.z)>10||
      Math.abs(m.position[1-axis]-(axis?node.x:node.y))>10)continue
   const d=sign*(m.position[axis]-origin)-tangent,w=(m.options.widthMm||3000)/2
   if(d+w>0&&d-w<=6000)reach[axis]=Math.max(reach[axis],d+w)
  }
 }
 return {extendX:reach[0],extendY:reach[1]}
}
function decorate(objects,roads,byId,nodes,corners){
 if(!nodes.length||!objects.some(o=>o.options?.intersections))return
 const hosts=new Map(objects.map(o=>[o.instanceId,o]))
 const marks=objects.filter(o=>o.code===root.Recipes.crossing||o.code==='crossing.zebra')
 const enabled=new Map()
 for(const n of nodes){
  const row=get(hosts.get(n.ids[0]),n.ids[1])
  if(!row)continue
  if(row.scramble&&n.kind==='cross'){
   n.scramble=true
   const S=root.AtlasScramble
   if(S){
    n.scrambleArms=S.arms(objects,n,nodes)
    S.cutPaint(roads,byId,n,n.scrambleArms)
   }
  }
  const indices=n.scramble?row.scrambleCorners??four:row.fullCorners
  if(indices?.length)enabled.set(n.ids,{n,indices})
 }
 for(const c of corners){
  const match=enabled.get(c.ids)
  if(match?.indices.includes(sector(c)))Object.assign(c,{lowered:true},extensions(match.n,c,marks))
 }
}

// A centre tap addresses the whole joint. A tap on the curved lip or
// the adjacent sloping pavement addresses just that corner.
function hit(target,point,network,objects){
 if(!target||!network?.nodes.length)return
 const tile=target.code==='sidewalk.paving'&&!target.options.site
 if(!tile&&target.code!==road)return
 const [x,y,z]=point
 let best,score=Infinity
 for(const n of network.nodes){
  if(n.z!==z||!tile&&!n.streets.some(s=>s.parts.some(o=>o.id===target.instanceId)))continue
  const corners=network.corners.filter(c=>c.ids===n.ids)
  const half=i=>(objects.find(o=>o.instanceId===n.ids[i]).options.roadWidthMm||7200)/2
  const dx=Math.abs(x-n.x)-(corners.length?Math.abs(corners[0].x-n.x):half(1))
  const dy=Math.abs(y-n.y)-(corners.length?Math.abs(corners[0].y-n.y):half(0))
  const i=quadrant(x-n.x,y-n.y)
  const corner=corners.find(c=>sector(c)===i)
  const inside=dx<=0&&dy<=0
  const r=corner?.r??n.radius,dist=r-Math.hypot(r-dx,r-dy)
  const apron=tile&&corner?.lowered&&root.AtlasSideCorners.height([x,y],[corner],150)!=null
  const lip=apron||corner&&dx>=-800&&dy>=-800&&Math.max(dx,dy)<=r+800&&dist>=-1100&&dist<=2500
  if(!lip&&!inside){
   if(tile||!n.scramble)continue
   // The outside bars of a wide crossing can lie well beyond the
   // corner radius. Test each approach in its own road coordinates.
   const onBars=n.scrambleArms?.some(({axis,sign,lo,hi})=>{
    const station=sign*(axis?y-n.y:x-n.x)
    return (axis?dx:dy)<=0&&station>=lo-100&&station<=hi+100
   })
   if(!onBars&&Math.max(dx,dy)>n.radius)continue
  }else if(!lip&&tile)continue
  const d=Math.hypot(x-n.x,y-n.y)
  if(d<score){best={ids:n.ids,corner:lip?i:null};score=d}
 }
 return best
}
root.AtlasIntersections={sector,read,edit,decorate,hit,rebind}
})(globalThis)
