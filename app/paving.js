// Edits of paving that is already there: gaps, closed blocks, widths and
// groups. walkstroke.js plans the cells that a hand draws.
(function(root){
'use strict'
const PAVING='sidewalk.paving',JUNCTION='road.intersection.four_way'
const STEP=3000,HALF=STEP/2,LIMIT=3000
const widthLimits=()=>root.AtlasGround?.walkWidth||{min:1800,max:12000,step:100}
const full=()=>({message:'한 장면에는 물체를 3,000개까지 놓을 수 있어요.'})
const isSite=o=>o.code===PAVING&&o.options?.site===true

// What a new slab has to keep clear of. A press in the gap between two walks
// also finds the slabs that can grow into it.
function start(objects,first,rawPoint){
 const rules=root.AtlasConstraints
 const obstacles=[]
 for(const o of objects){
  const paving=o.code===PAVING,building=rules.isBuilding(o)
  if(!paving&&!building&&!o.code.startsWith('road.')&&!['sidewalk.driveway','sidewalk.corner_cut'].includes(o.code))continue
  if(o.code.startsWith('road.intersection.')&&o.code!==JUNCTION){
   // These sets have no single footprint. Cache the actual approaches.
   for(const b of rules.pieces(o))obstacles.push({o,b})
   continue
  }
  obstacles.push({o,b:rules.bounds(o),same:paving&&!isSite(o)})
 }
 const tile={...first,options:{...first.options,repeat:1}}
 delete tile.instanceId
 const state={origin:[...first.position],tile,obstacles,visited:new Set(),remaining:LIMIT-objects.length}
 if(rawPoint){
  state.gap=findGap(state,objects,rawPoint)
  if(state.gap)state.origin=[rawPoint[0],rawPoint[1],first.position[2]]
 }
 return state
}

// Reuse only a cell that existing paving covers completely. A partial overlap
// would leave a broken seam.
function taken(state,box){
 let covered=false
 for(const {o,b,same} of state.obstacles){
  if(b[0]>=box[2]||b[2]<=box[0]||b[1]>=box[3]||b[3]<=box[1])continue
  if(same&&b.every((n,i)=>i<2?n<=box[i]+1e-6:n>=box[i]-1e-6))covered=true
  // The four-way template owns its entire corner pavement. A curved
  // road, on the other hand, leaves space inside its bounding rectangle.
  else if(o.code!=='road.curve'||root.AtlasConstraints.occupied(o,box)>.001)return o
 }
 return covered
}

// A storage seam on a straight arm (e.g. every 86.4 m in a block import)
// is not a corner. Join touching collinear runs of equal width, then pair
// consecutive inward turns on the same bank of each run. Outer branches
// do not interrupt that bank. An open arm cannot supply a missing turn.
function blockBounds(objects,road){
 if(road?.code!=='road.straight')return null
 const z=road.position[2],{bounds}=root.AtlasConstraints
 const network=root.AtlasGround?.context(objects).network||root.AtlasRoadJoins.resolve(objects)
 const corners=network.corners.filter(c=>c.z===z)
 if(corners.length<4)return null
 const lines=new Map(),run=new Map()
 for(const o of objects){
  if(o.code!=='road.straight'||o.position[2]!==z)continue
  const u=o.rotation%180?1:0,b=bounds(o)
  const key=[u,b[1-u],b[3-u]].join('/')
  if(!lines.has(key))lines.set(key,[])
  lines.get(key).push({id:o.instanceId,lo:b[u],hi:b[u+2]})
 }
 for(const parts of lines.values()){
  let current,far=-Infinity
  for(const {id,lo,hi} of parts.sort((a,b)=>a.lo-b.lo)){
   if(lo>far+.001)current=[[],[]]
   run.set(id,current)
   far=Math.max(far,hi)
  }
 }
 const selected=run.get(road.instanceId),along=road.rotation%180?1:0,span=bounds(road)
 const pairs=[new Map(),new Map()]
 for(const u of [0,1]){
  const k=u?'y':'x',s=u?'sy':'sx',n=u?'sx':'sy',banks=new Set()
  for(const c of corners){
   const bank=run.get(c.ids[u])?.[c[n]>0?1:0]
   if(!bank)continue
   bank.push(c)
   banks.add(bank)
  }
  for(const bank of banks){
   bank.sort((a,b)=>a[k]-b[k])
   for(let i=1;i<bank.length;i++){
    const a=bank[i-1],b=bank[i]
    if(a[s]>0&&b[s]<0)pairs[u].set(a,b)
   }
  }
 }
 let box
 for(const a of corners){
  if(a.sx<0||a.sy<0)continue
  const b=pairs[0].get(a),c=pairs[1].get(a),d=b&&pairs[1].get(b)
  if(!d||!c||pairs[0].get(c)!==d)continue
  if(run.get(a.ids[along])!==selected&&run.get((along?b:c).ids[along])!==selected)continue
  const next=[a.x,a.y,d.x,d.y]
  if(span[along]>=next[along+2]||span[along+2]<=next[along])continue
  if(d.x-a.x<2*STEP||d.y-a.y<2*STEP)continue
  // A street serving two blocks needs a side selection. Do not guess.
  if(box)return null
  box=next
 }
 return box
}

// Assign both end corners to the horizontal banks. Each bank keeps an
// independent depth and the two adjacent rows end at its new back edge.
// Preserve the same number of cells (and therefore host IDs) when resizing.
function perimeter([l,t,r,b],z,counts=[],widths=[STEP,STEP,STEP,STEP]){
 const tiles=[],{min,max,step}=widthLimits()
 const [left,top,right,bottom]=widths
 if(widths.some(w=>w<min||w>max||w%step))return null
 function side(u,from,to,center,depth,count){
  const span=to-from
  count??=Math.max(0,Math.floor((span+STEP-min)/STEP))
  if(count<0||span<step*count||span>max*count||span%step||tiles.length+count>LIMIT)return false
  if(count===0)return span===0
  const shortest=Math.min(min,Math.floor(span/count/step)*step)
  let x=from
  for(let left=count-1;left>=0;left--){
   const rest=to-x,w=Math.max(rest-left*max,Math.min(STEP,rest-left*shortest))
   const options=w===STEP?{repeat:1}:{lengthMm:w}
   if(depth!==STEP)options.walkWidthMm=depth
   tiles.push({code:PAVING,position:u?[center,x+w/2,z]:[x+w/2,center,z],rotation:90*u,options})
   x+=w
  }
  return x===to
 }
 for(const [y,w] of [[t+top/2,top],[b-bottom/2,bottom]]){
  if(!side(0,l,l+left,y,w,1)||!side(0,l+left,r-right,y,w,counts[0])||!side(0,r-right,r,y,w,1))return null
 }
 for(const [x,w] of [[l+left/2,left],[r-right/2,right]])
  if(!side(1,t+top,b-bottom,x,w,counts[1]))return null
 return tiles
}
function block(objects,road){
 const box=blockBounds(objects,road)
 const ring=box&&perimeter(box,road.position[2])
 if(!ring)return null
 const state=start(objects,ring[0]),tiles=[]
 for(const tile of ring){
  const hit=taken(state,root.AtlasConstraints.bounds(tile))
  if(hit&&hit!==true)return null
  if(!hit)tiles.push(tile)
 }
 if(!tiles.length||tiles.length>state.remaining||tiles.length+root.AtlasConstraints.partCount(objects)>10000)return null
 return {tiles}
}

// Recover a ring from saved geometry, including legacy end pads that were
// turned through 90 degrees. Never redistribute an L, a loose tile or an
// incomplete group as though it still covered all four banks.
function matchRing(group,box){
 if(group.length<8)return
 const z=group[0].position[2],{bounds}=root.AtlasConstraints
 if(group.some(o=>o.code!==PAVING||isSite(o)||o.position[2]!==z||o.options.repeat>1))return
 const rects=group.map(bounds)
 box??=[0,1,2,3].map(i=>(i<2?Math.min:Math.max)(...rects.map(b=>b[i])))
 const [l,t,r,b]=box
 const first=rects.find(p=>p[0]===l&&p[1]===t),last=rects.find(p=>p[2]===r&&p[3]===b)
 if(!first||!last)return
 const widths=[first[2]-l,first[3]-t,r-last[0],b-last[1]]
 const counts=[rects.filter(p=>p[1]===t).length-2,rects.filter(p=>p[0]===l).length-2]
 if(counts.some(n=>n<=0))return
 const ring=perimeter(box,z,counts,widths)
 if(ring?.length!==group.length)return
 const byBox=new Map(rects.map((p,i)=>[p.join(),group[i]]))
 const old=ring.map(tile=>byBox.get(bounds(tile).join()))
 if(old.some(o=>!o))return
 const row=counts[0]+2
 const sides=old.map((_,i)=>i<row?1:i<2*row?3:i<2*row+counts[1]?0:2)
 return {old,box,widths,sides,cut:(box,widths)=>perimeter(box,z,counts,widths)}
}
// A loop drawn by hand, in one stroke or several. Each side (left, top, right,
// bottom) is one row of any cells, and each corner belongs to one of the two
// rows that meet there.
function handRing(group,box){
 const {bounds}=root.AtlasConstraints,z=group[0]?.position[2]
 if(group.length<4||group.some(o=>o.position[2]!==z||o.options.repeat>1||o.options.mapAngleDeg))return
 const rows=group.map(o=>({o,b:bounds(o)})),same=(a,b)=>Math.abs(a-b)<=1
 box??=[0,1,2,3].map(i=>(i<2?Math.min:Math.max)(...rows.map(r=>r.b[i])))
 const mid=[0,1].map(i=>(box[i]+box[i+2])/2)
 const hole=[0,1,2,3].map(i=>{
  const u=i%2,v=1-u,at=i<2?u+2:u
  const hits=rows.filter(({b})=>b[v]<=mid[v]&&b[v+2]>=mid[v]&&(i<2?b[at]<=mid[u]:b[at]>=mid[u])).map(({b})=>b[at])
  return hits.length?(i<2?Math.max:Math.min)(...hits):NaN
 })
 const widths=hole.map((n,i)=>Math.abs(n-box[i])),lists=[[],[],[],[]]
 let covered=0
 for(const row of rows){
  const {o,b}=row,turn=o.rotation%180?1:0
  const own=[0,1,2,3].filter(i=>same(b[i%2],i<2?box[i]:hole[i])&&same(b[i%2+2],i<2?hole[i]:box[i]))
  const side=own.find(i=>i%2!==turn)??own[0]
  if(side===undefined)return
  lists[side].push(row)
  covered+=(b[2]-b[0])*(b[3]-b[1])
 }
 for(const [i,list] of lists.entries()){
  const u=1-i%2
  list.sort((a,b)=>a.b[u]-b.b[u])
  const ends=[list[0]?.b[u],list.at(-1)?.b[u+2]]
  if(!list.length||!ends.every((n,k)=>same(n,box[u+2*k])||same(n,hole[u+2*k])))return
  if(list.some(({b},k)=>k&&!same(b[u],list[k-1].b[u+2])))return
 }
 const size=b=>(b[2]-b[0])*(b[3]-b[1])
 if(Math.abs(covered-size(box)+size(hole))>1e4)return
 const {min,max}=widthLimits(),kerbs=[...box]
 function cut(to,next){
  const inner=to.map((n,i)=>i<2?n+next[i]:n-next[i]),tiles=[]
  if(next.some(w=>w<min||w>max)||inner[2]-inner[0]<100||inner[3]-inner[1]<100)return null
  for(const [i,list] of lists.entries()){
   const u=1-i%2,at=(n,k)=>same(n,kerbs[k])?to[k]:inner[k]
   const spans=stretch(list.map(({b})=>[b[u],b[u+2]]),at(list[0].b[u],u),at(list.at(-1).b[u+2],u+2))
   if(!spans)return null
   const n=(to[i]+inner[i])/2
   for(const [a,b] of spans){
    const options=b-a===STEP?{repeat:1}:{lengthMm:b-a}
    if(next[i]!==STEP)options.walkWidthMm=next[i]
    tiles.push({code:PAVING,position:u?[n,(a+b)/2,z]:[(a+b)/2,n,z],rotation:90*u,options})
   }
  }
  return tiles
 }
 return {old:lists.flatMap(list=>list.map(r=>r.o)),box,widths,sides:lists.flatMap((list,i)=>list.map(()=>i)),cut}
}
// Move the two ends of a row. The cells keep their places, only as many as
// needed next to a moved end share the difference.
function stretch(cells,lo,hi){
 function end(list,from){
  if(!list||list[0][0]===from)return list
  for(let k=1;k<=list.length;k++){
   const to=list[k-1][1],size=(to-from)/k
   if((size<1800||size>=STEP+1800)&&k<list.length)continue
   if(size<100||size>12000)return null
   const seam=i=>i===k?to:Math.round(from+size*i)
   return Array.from({length:k},(_,i)=>[seam(i),seam(i+1)]).concat(list.slice(k))
  }
 }
 const flip=list=>list&&list.map(([a,b])=>[-b,-a]).reverse()
 return flip(end(flip(end(cells,lo)),-hi))
}
// The cells that line the four kerbs of a block, whoever drew them.
function lining(objects,box,z){
 const {bounds}=root.AtlasConstraints
 return objects.filter(o=>{
  if(o.code!==PAVING||isSite(o)||o.position[2]!==z)return false
  const b=bounds(o)
  return [0,1].every(i=>b[i]>=box[i]-1&&b[i+2]<=box[i+2]+1)&&b.some((n,i)=>Math.abs(n-box[i])<=1)
 })
}
function refitTile(o,next){
 const options={...o.options}
 delete options.repeat
 delete options.lengthMm
 delete options.walkWidthMm
 return {...o,position:next.position,rotation:next.rotation,options:{...options,...next.options}}
}

// Normal road reflow pushes touching rows in sequence. On a closed block
// that would carry both sidewalks all the way through the opposite road.
function fitBlock(objects,road,shift,changes,centerShift=0){
 if(!root.AtlasRoadJoins||!objects.some(o=>o.code===PAVING&&!isSite(o)))return
 const box=blockBounds(objects,road)
 if(!box)return
 const z=road.position[2],{bounds}=root.AtlasConstraints
 const id=objects.find(o=>{
  if(!o.options?.pavingGroup||o.position[2]!==z||isSite(o))return false
  const b=bounds(o)
  return b[0]===box[0]&&b[1]===box[1]
 })?.options.pavingGroup
 const match=id&&matchRing(objects.filter(o=>o.options?.pavingGroup===id),box)||handRing(lining(objects,box,z),box)
 if(!match)return
 const {old,widths,sides,cut}=match
 const v=road.rotation%180?0:1,sign=road.position[v]<box[v]?1:-1,edge=sign>0?v:v+2
 shift+=sign*centerShift
 if(!shift)return
 const near=box[edge]+sign*widths[edge]/2,lo=box[v]+widths[v],hi=box[v+2]-widths[v+2]
 box[edge]+=sign*shift
 const next=cut(box,widths)
 if(!next)return {message:'이 차도 폭에는 안쪽 보도가 맞지 않아요. 다른 폭을 고르거나 보도 묶음을 풀어 주세요.',blockerId:old[0].instanceId}
 const fixed=new Set(),supports=new Map()
 for(const [i,o] of old.entries()){
  // Reflow the near row normally, including its buildings and fixtures.
  const from=bounds(o),to=bounds(next[i])
  if(sides[i]===edge||o.position[v]===near&&[v,v+2].every(k=>to[k]===from[k]+sign*shift))continue
  if(from.join()===to.join()){
   fixed.add(o.instanceId)
   continue
  }
  const tile=refitTile(o,next[i])
  changes.push(tile)
  supports.set(o.instanceId,{o,tile})
 }
 // Spread loose fixtures along the changing side, leaving the opposite
 // end fixed. This also keeps station entrances away from the wider bend.
 const u=1-v
 for(const part of objects){
  if(!part.options?.mount&&root.AtlasConstraints.isFixture(part.code)){
   const s=part.position[v],t=part.position[u]
   if(s<=lo||s>=hi||t<box[u]||t>box[u+2]||t>box[u]+widths[u]&&t<box[u+2]-widths[u+2])continue
   const position=part.position.slice()
   position[v]+=Math.round(sign*shift*(sign>0?hi-s:s-lo)/(hi-lo))
   changes.push({...part,position})
   continue
  }
  const pair=supports.get(part.options?.mount?.id)
  if(!pair)continue
  const {o,tile}=pair
  changes.push(keepStation(part,o,tile.rotation,v,tile.position[v]-o.position[v]))
 }
 return {fixed}
}

// A square painted around a bend can face across the second street.
// Infer its length axis from a real curb before showing the two grips.
function oriented(tile,objects){
 if(tile.code!==PAVING||tile.options.site||tile.options.lengthMm||tile.options.repeat>1||(tile.options.walkWidthMm??STEP)!==STEP)return tile
 const {bounds}=root.AtlasConstraints
 let turn=tile.rotation,best=0
 for(const road of objects){
  if(road.code!=='road.straight'||road.position[2]!==tile.position[2])continue
  const u=road.rotation%180?1:0,v=1-u,b=bounds(road)
  const gap=Math.abs(tile.position[v]-road.position[v])-(b[v+2]-b[v])/2-HALF
  if(Math.abs(gap)>10)continue
  const overlap=Math.min(b[u+2],tile.position[u]+HALF)-Math.max(b[u],tile.position[u]-HALF)
  if(overlap>best||overlap===best&&overlap>0&&(road.rotation-tile.rotation)%180===0){
   best=overlap
   turn=(road.rotation-tile.rotation)%180?road.rotation:tile.rotation
  }
 }
 return turn===tile.rotation?tile:{...tile,rotation:turn}
}

// Resolve the actual kerb at pointer-down, including the inner row of a
// wide stroke grabbed by its outer row. Never infer contact from a group
// bounding box, which would bridge holes and the inside of an L.
function roadEdge(tile,objects,point=tile.position){
 if(tile.code!==PAVING||tile.options.site)return
 const {bounds}=root.AtlasConstraints,key=tile.options.pavingGroup
 const rows=key?objects.filter(o=>o.code===PAVING&&!o.options.site&&o.options.pavingGroup===key&&
   o.position[2]===tile.position[2]).map(bounds):[bounds(tile)]
 let best,distance=Infinity
 for(const road of objects){
  if(road.code!=='road.straight'||road.position[2]!==tile.position[2])continue
  const b=bounds(road),u=road.rotation%180?1:0,v=1-u
  for(const row of rows){
   const lo=Math.max(b[u],row[u]),hi=Math.min(b[u+2],row[u+2])
   if(hi-lo<=10)continue
   const sign=row[v]>=road.position[v]?1:-1,edge=b[sign>0?v+2:v]
   if(Math.abs(edge-row[sign>0?v:v+2])>10)continue
   const d=Math.hypot(Math.max(0,lo-point[u],point[u]-hi),point[v]-edge)
   if(d>=distance)continue
   const side=sign*root.Recipes.rot([0,1],road.rotation)[v]
   best={road,u,v,sign,side}
   distance=d
  }
 }
 return best
}

// Resize a complete block on the selected bank only. Keep the kerb fixed
// and re-cut the two returns, instead of pushing the opposite walk out
// through its street. The normal frontage checks still apply to the lot.
function planBank(objects,before,after){
 const rules=root.AtlasConstraints
 const key=before.options.pavingGroup
 const group=key?objects.filter(o=>o.code===PAVING&&!isSite(o)&&o.options.pavingGroup===key):[]
 const exact=matchRing(group),kerb=!exact&&roadEdge(before,objects),block=kerb&&blockBounds(objects,kerb.road)
 const match=exact||block&&handRing(lining(objects,block,before.position[2]),block)||handRing(group)
 if(!match)return
 const {old,box,widths,sides,cut}=match
 const i=old.findIndex(o=>o.instanceId===before.instanceId)
 if(i<0)return
 const edge=sides[i]
 const axis=edge%2,u=1-axis,sign=edge<2?1:-1
 const from=box[edge]+sign*widths[edge]
 const width=after.options.walkWidthMm??STEP,delta=sign*(width-widths[edge])
 widths[edge]=width
 const next=cut(box,widths)
 if(!next)return {message:'양쪽 보도 사이에 공간이 부족해요. 폭을 줄여 주세요.'}
 const changes=[],fixed=new Set(),supports=new Map()
 for(const [n,o] of old.entries()){
  fixed.add(o.instanceId)
  if(rules.bounds(o).join()===rules.bounds(next[n]).join())continue
  const tile=refitTile(o,next[n])
  changes.push(tile)
  supports.set(o.instanceId,{o,tile})
 }
 const lo=box[u],hi=box[u+2]
 for(const part of objects){
  const host=supports.get(part.options?.mount?.id)
  if(host){
   const {o,tile}=host
   changes.push(keepStation(part,o,tile.rotation,axis,tile.position[axis]-o.position[axis]))
  }else if(sign*delta<0&&!part.options?.mount&&rules.isFixture(part.code)){
   const gap=sign*(from-part.position[axis])
   if(gap<0||gap>=Math.abs(delta)+300||part.position[u]<lo||part.position[u]>hi)continue
   const position=part.position.slice()
   position[axis]=from+delta-sign*Math.min(300+gap,width/2)
   changes.push({...part,position})
  }
 }
 const plan=rules.reflow(objects,changes,[{axis,sign,from,delta,lo,hi}],fixed)
 return plan.changes&&rules.roadsideIssue(objects,plan.changes)||plan
}

// A row may be a single strip or many separately painted tiles. Resolve
// neighbours in the original plane, never from an intermediate drag frame.
function planWidth(objects,before,after,side){
 const bank=planBank(objects,before,after)
 if(bank)return bank
 // An Alt drag on a rectangle changes the two outer rows by the same
 // distance. Keep every internal seam fixed. Validate the second edge in
 // the first edge's proposed scene, then commit or reject both together.
 if(side===0&&before.options.pavingGroup){
  const shape=grid(objects.filter(o=>o.code===PAVING&&!isSite(o)&&o.options.pavingGroup===before.options.pavingGroup))
  if(shape?.rows.length>1){
   const delta=after.options.walkWidthMm-(before.options.walkWidthMm??STEP)
   const {min,max}=widthLimits(),updates=new Map()
   let stage=objects
   for(const sign of [-1,1]){
    const row=sign<0?shape.rows[0]:shape.rows.at(-1)
    const tile=row.cells[Math.floor(shape.cols/2)].tile
    const width=row.width+delta
    if(width<min||width>max)return {message:'양쪽 보도 폭을 더 조절할 수 없어요.'}
    const next={...tile,options:{...tile.options,walkWidthMm:width}}
    const result=planRow(stage,tile,next,sign,true)
    if(result.message)return result
    for(const part of result.changes)updates.set(part.instanceId,part)
    if(sign<0)stage=objects.map(o=>updates.get(o.instanceId)||o)
   }
   const changes=[...updates.values()]
   return root.AtlasConstraints.roadsideIssue(objects,changes)||{changes}
  }
 }
 // A number is the width of the whole stroke, a grip pulls the side it is on.
 const legs=side===undefined?strokeLegs(objects,before):[before]
 const width=after.options.walkWidthMm,updates=new Map()
 let stage=objects
 for(const leg of legs){
  const tile=updates.get(leg.instanceId)||leg
  if(leg!==before&&(tile.options.walkWidthMm??STEP)===width)continue
  const result=planRow(stage,tile,leg===before?after:{...tile,options:{...tile.options,walkWidthMm:width}},side)
  if(result.message||legs.length===1)return result
  for(const part of result.changes)updates.set(part.instanceId,part)
  stage=objects.map(o=>updates.get(o.instanceId)||o)
 }
 const changes=[...updates.values()]
 return root.AtlasConstraints.roadsideIssue(objects,changes)||{changes}
}
// One cell of every straight part of a stroke that turns corners. Rows that lie
// side by side are an area, there each row keeps a width of its own.
function strokeLegs(objects,first){
 const key=first.options.pavingGroup
 if(!key)return [first]
 const {bounds}=root.AtlasConstraints,old=first.options.walkWidthMm??STEP,legs=[]
 const cells=objects.filter(o=>o.code===PAVING&&!isSite(o)&&o.options.pavingGroup===key&&o.position[2]===first.position[2])
 for(const o of cells){
  const u=o.rotation%180?1:0,n=o.position[1-u],w=o.options.walkWidthMm??STEP,b=bounds(o)
  const leg=legs.find(l=>l.u===u&&l.n===n&&l.w===w)
  if(leg)leg.boxes.push(b)
  else legs.push({u,n,w,boxes:[b],o})
  if(o===first)Object.assign(leg||legs.at(-1),{o})
 }
 for(const a of legs)for(const b of legs)
  if(a.u===b.u&&a.n<b.n&&a.boxes.some(p=>b.boxes.some(q=>Math.abs(q[1-a.u]-p[3-a.u])<=10&&Math.min(p[a.u+2],q[a.u+2])-Math.max(p[a.u],q[a.u])>10)))return [first]
 const rest=legs.filter(l=>l.w===old&&l.o!==first).map(l=>l.o)
 return [first,...rest]
}
function planRow(objects,before,after,side,grouped=false){
 const rules=root.AtlasConstraints,R=root.Recipes
 const start=grouped?before:oriented(before,objects),u=start.rotation%180?1:0,v=1-u
 const center=before.position[v],z=before.position[2],old=before.options.walkWidthMm??STEP
 const width=after.options.walkWidthMm,diff=width-old,b=rules.bounds(before)
 let lo=b[u],hi=b[u+2]
 const sameRow=objects.filter(o=>o.code===PAVING&&!isSite(o)&&o.position[2]===z&&
  o.position[v]===center&&(o.options.walkWidthMm??STEP)===old&&
  ((o.rotation-start.rotation)%180===0||old===STEP&&!(o.options.repeat>1)))
  .map(o=>({o,b:rules.bounds(o)})).sort((a,b)=>a.b[u]-b.b[u])
 for(let i=sameRow.length-1;i>=0;i--){
  const box=sameRow[i].b
  if(box[u]<lo&&box[u+2]>=lo-10)lo=box[u]
 }
 const row=new Map()
 for(const {o,b} of sameRow){
  if(b[u]<lo||b[u]>hi+10)continue
  hi=Math.max(hi,b[u+2])
  row.set(o.instanceId,o)
 }
 // A side street can cut one stroke in two. Both halves keep one width.
 const spans=[[lo,hi]],key=before.options.pavingGroup
 if(key)for(const {o,b} of sameRow){
  if(row.has(o.instanceId)||o.options.pavingGroup!==key)continue
  const last=spans.at(-1)
  if(spans.length>1&&b[u]<=last[1]+10)last[1]=Math.max(last[1],b[u+2])
  else spans.push([b[u],b[u+2]])
  row.set(o.instanceId,o)
 }
 const within=x=>spans.some(([a,z])=>x>=a&&x<=z)
 const local=R.rot([0,1],start.rotation)[v]
 let sign=Math.sign((after.position[v]-center)/diff)||local
 // Numeric edits keep the kerb fixed. Direct edits name the moving edge.
 let best=Infinity,road
 for(const o of objects){
  if(o.code!=='road.straight'||o.position[2]!==z||(o.rotation-start.rotation)%180)continue
  const box=rules.bounds(o)
  if(box[u]>=hi||box[u+2]<=lo)continue
  const d=center-o.position[v],gap=Math.abs(d)-(old+box[v+2]-box[v])/2
  if(gap>=-10&&gap<=10+STEP&&gap<best){sign=Math.sign(d);best=gap;road=o}
 }
 const edge=side===undefined?sign:side*local
 const shift=edge*diff/2,changes=[]
 const pushes=spans.flatMap(([lo,hi])=>(edge?[edge]:[-1,1]).map(sign=>({
  axis:v,sign,from:center+sign*old/2,delta:shift+sign*diff/2,lo,hi
 })))
 const curb=best<=10&&pushes.find(p=>p.sign===-sign)
 const turn=o=>(o.rotation-start.rotation)%180?start.rotation:o.rotation
 for(const o of row.values()){
  const position=o.position.slice()
  position[v]+=shift
  const rotation=turn(o)
  const options={...o.options,walkWidthMm:width}
  changes.push({...o,position,rotation,options})
 }
 for(const o of objects){
  const m=o.options.mount,host=row.get(m?.id)
  if(host){
   // Keep surface details at their world station. Edge hardware follows
   // the lip in AtlasMounts, which also checks the usable width of each pad.
   changes.push(keepStation(o,host,turn(host),v,shift))
  }else if(o.code==='curb.ramp'&&within(o.position[u])&&o.position[2]===z){
   const normal=R.rot([0,1],o.rotation)[v]
   const push=pushes.find(p=>normal===p.sign&&Math.abs(o.position[v]+normal*1050-p.from)<=10)
   if(push&&push.sign!==curb?.sign){
    const position=o.position.slice()
    position[v]+=push.delta
    changes.push({...o,position})
   }
  }else if(diff<0&&!m&&rules.isFixture(o.code)&&within(o.position[u])){
   // Pull loose furniture inside the new back edge when narrowing.
   for(const {sign,from,delta} of pushes){
    const gap=sign*(from-o.position[v])
    if(gap>=0&&gap<Math.abs(delta)+300&&gap<=old){
     const position=o.position.slice()
     position[v]=from+delta-sign*Math.min(300+gap,width/2)
     changes.push({...o,position})
     break
    }
   }
  }
 }
 if(curb){
  const mm=(road.options.roadWidthMm||7200)+sign*curb.delta
  if(root.AtlasGround.dragWidth(mm)!==mm)
   return {message:'연결된 차도 폭은 3~19.2 m까지 조절할 수 있어요.',blockerId:road.instanceId}
  const next={...road,options:{...road.options,roadWidthMm:mm}}
  return rules.planWidth(objects,road,next,{side:sign*R.rot([0,1],road.rotation)[v],
   walk:{changes,pushes:pushes.filter(p=>p.sign!==curb.sign)}})
 }
 const plan=rules.reflow(objects,changes,pushes)
 // The remote edge of a pushed row can reach another street.
 return plan.changes&&rules.roadsideIssue(objects,plan.changes)||plan
}

function keepStation(o,host,rotation,v,travel){
 const m=o.options.mount,offset=[0,0]
 offset[v]=-travel
 const [dx,dy]=root.Recipes.rot(offset,-host.rotation-m.face)
 const face=(m.face+host.rotation-rotation+360)%360
 return {...o,options:{...o.options,mount:{...m,face,x:m.x+dx,y:m.y+dy}}}
}

// A leftover strip narrower than one module cannot accept a 3 m tile.
// Only an explicit press *inside* it may grow a bordering slab inwards.
// Use the unsnapped pointer here: snapping often selects the next row.
function findGap(state,objects,p){
 const {obstacles,tile}=state,z=tile.position[2]
 const {min,step,max}=widthLimits()
 const height=o=>o.options.walkHeightMm??150
 const valid=({o,same})=>same&&o.position[2]===z&&height(o)===height(tile)
 for(const v of [1,0]){
  const u=1-v,here=({b})=>b[u]<=p[u]&&p[u]<b[u+2]
  let lo=-Infinity,hi=Infinity
  for(const row of obstacles){
   if(!valid(row)||!here(row))continue
   const {b}=row
   if(b[v]<=p[v]&&p[v]<=b[v+2])return
   if(b[v+2]<p[v])lo=Math.max(lo,b[v+2])
   else hi=Math.min(hi,b[v])
  }
  const width=hi-lo
  if(width>=STEP||width%step!==0)continue
  const blocked=obstacles.filter(({b})=>b[v]<hi&&b[v+2]>lo)
  // Avoid closing a cut or a manually placed crossing.
  for(const o of objects)if(o.code.startsWith('curb.')||o.code.startsWith('crossing.')&&!root.AtlasOverpass?.supports(o)||o.code==='sidewalk.border'){
   const b=root.AtlasConstraints.bounds(o)
   // The low end of a ramp reaches 300 mm past its drawn footprint.
   const margin=o.code==='curb.ramp'?310:0
   if(b[v]-margin<hi&&b[v+2]+margin>lo)blocked.push({b})
  }
  const lower=[],upper=[]
  for(const row of obstacles)if(valid(row)){
   if(row.b[v+2]===lo)lower.push(row)
   if(row.b[v]===hi)upper.push(row)
  }
  for(const rows of [lower,upper])rows.sort((a,b)=>a.b[u]-b.b[u])
  // Prefer a shorter, individually editable bank over a repeated strip.
  const span=rows=>rows.find(here)?.o.options.repeat||1
  for(const sign of span(lower)<=span(upper)?[1,-1]:[-1,1]){
   const row=sign>0?lower:upper,other=sign>0?upper:lower
   const first=row.findIndex(here)
   if(first<0)continue
   function grow(i){
    const {o,b}=row[i],long=b[u+2]-b[u],wide=b[v+2]-b[v]+width
    if(wide<min||wide>max||wide%step||blocked.some(t=>t.b[u]<b[u+2]&&t.b[u+2]>b[u]))return
    // A repeated strip can grow only where the opposite bank is continuous.
    let end=b[u]
    for(const t of other){
     if(t.b[u]>end)break
     end=Math.max(end,t.b[u+2])
     if(end>=b[u+2])break
    }
    if(end<b[u+2])return
    const position=o.position.slice(),delta=sign*width
    position[v]+=delta/2
    let rotation=o.rotation,options=o.options
    if((rotation%180?1:0)!==u){
     // Only a width grows. A single cell that lies across is turned first.
     if(options.repeat>1)return
     rotation=u*90
     options={...options,repeat:1}
     delete options.lengthMm
     if(long!==STEP){delete options.repeat;options.lengthMm=long}
    }
    const changes=[{...o,rotation,position,options:{...options,walkWidthMm:wide}}]
    for(const part of objects)if(part.options.mount?.id===o.instanceId)
     changes.push(keepStation(part,o,rotation,v,delta/2))
    if(root.AtlasMounts?.surfaceIssue(objects,changes))return
    return changes
   }
   const initial=grow(first)
   if(initial)return {axis:u,width,preview:initial[0],row,grow,first,initial}
  }
 }
}

function extend(state,point){
 const {axis:u,row,grow,first,initial}=state.gap,changes=[]
 const step=point[u]<state.origin[u]?-1:1
 for(let i=first;row[i];i+=step){
  const b=row[i].b
  if(i!==first){
   const edge=step>0?u:u+2
   if(step*(point[u]-b[edge])<0||b[edge]!==row[i-step].b[step>0?u+2:u])break
  }
  if(state.visited.has(i))continue
  const next=i===first?initial:grow(i)
  if(!next)break
  changes.push(...next)
  state.visited.add(i)
 }
 return {changes}
}

// The ground between two facing walks at a point, less than one cell wide, as far as
// both run on beside it and nothing else lies there. findGap() closes gaps of whole
// 10 cm at once. Any other gap is only described here: the editor shows it first and
// lays slabs of its own there. The point lies as high as the walks, since a narrow gap
// is seen between their tops. `slack` is how far from a slit it may be.
const EPS=1,MIN=100,SHORT=1800
function between(objects,p,slack=0){
 const rules=root.AtlasConstraints,walks=[],solids=[]
 for(const o of objects){
  if(o.options?.mount)continue
  if(o.code===PAVING&&!isSite(o)&&!o.options.mapAngleDeg&&!o.position[2]){
   walks.push({o,b:rules.bounds(o),h:o.options.walkHeightMm??150})
   continue
  }
  if(!rules.isBuilding(o)&&!/^(road|sidewalk|curb|water)\./.test(o.code)&&
   !(o.code.startsWith('crossing.')&&!root.AtlasOverpass?.supports(o)))continue
  const list=o.code.startsWith('road.intersection.')&&o.code!==JUNCTION?rules.pieces(o):[rules.bounds(o)]
  // The low end of a ramp reaches 300 mm past its drawn footprint.
  const more=o.code==='curb.ramp'?310:0
  for(const [l,t,r,b] of list)solids.push([l-more,t-more,r+more,b+more])
 }
 const levels={message:'양쪽 보도의 높이가 달라서 메울 수 없어요. 높이를 먼저 맞춰 주세요.'}
 const inside=walks.some(({b})=>b[0]<=p[0]&&p[0]<=b[2]&&b[1]<=p[1]&&p[1]<=b[3])
 if(!inside)for(const v of [1,0]){
  const u=1-v,here=w=>w.b[u]<=p[u]&&p[u]<w.b[u+2]
  let lo=-Infinity,hi=Infinity
  for(const {b} of walks.filter(here)){
   if(b[v+2]<=p[v])lo=Math.max(lo,b[v+2])
   else hi=Math.min(hi,b[v])
  }
  if(!(hi-lo>=MIN&&hi-lo<STEP))continue
  const sides=[walks.filter(w=>Math.abs(w.b[v+2]-lo)<=EPS),walks.filter(w=>Math.abs(w.b[v]-hi)<=EPS)]
  const [a,b]=sides.map(rows=>rows.find(here))
  if(a.h!==b.h)return levels
  // How far one side goes on without a break or a step.
  const reach=rows=>{
   let from=p[u],to=p[u]
   for(let more=true;more;){
    more=false
    for(const {b,h} of rows)if(h===a.h&&b[u]<=to+EPS&&b[u+2]>=from-EPS&&(b[u]<from||b[u+2]>to)){
     from=Math.min(from,b[u]);to=Math.max(to,b[u+2]);more=true
    }
   }
   return [from,to]
  }
  const runs=sides.map(reach)
  let from=Math.max(runs[0][0],runs[1][0]),to=Math.min(runs[0][1],runs[1][1])
  for(const b of solids.concat(walks.map(w=>w.b))){
   if(b[v]>=hi-EPS||b[v+2]<=lo+EPS)continue
   if(b[u]<=p[u]&&p[u]<=b[u+2])return null
   if(b[u]>p[u])to=Math.min(to,b[u])
   else from=Math.max(from,b[u+2])
  }
  if(Math.max(hi-lo,to-from)<SHORT)return {message:'틈이 너무 작아서 보도를 따로 깔 수 없어요. 옆 보도를 늘려 주세요.'}
  return {box:v?[from,lo,to,hi]:[lo,from,hi,to],height:a.h,width:hi-lo,length:to-from}
 }
 return slit(objects,walks,solids,p,slack,levels)
}
// Less than 10 cm is no slab. There one cell beside the slit grows by that much.
function slit(objects,walks,solids,p,slack,levels){
 const far=slack+MIN,near=walks.filter(({b})=>b[0]-far<=p[0]&&p[0]<=b[2]+far&&b[1]-far<=p[1]&&p[1]<=b[3]+far)
 let best=null
 for(const v of [0,1])for(const a of near)for(const b of near){
  const u=1-v,lo=a.b[v+2],hi=b.b[v],from=Math.max(a.b[u],b.b[u]),to=Math.min(a.b[u+2],b.b[u+2])
  if(hi-lo<=EPS||hi-lo>=MIN||p[u]<from||p[u]>to)continue
  const off=Math.max(lo-p[v],p[v]-hi,0)
  if(off<=slack&&!(best?.off<=off))best={v,a,b,lo,hi,from,to,off}
 }
 if(!best)return null
 const {v,a,b,lo,hi,from,to}=best
 if(a.h!==b.h)return levels
 const by=Math.floor(hi-lo+1e-6),grown=[[a.o,a.b,1],[b.o,b.b,-1]].map(([o,box,sign])=>{
  const along=o.rotation%180?1:0,plain=along===v
  if(o.options.repeat>1)return null
  const lengthMm=Math.round(box[along+2]-box[along])+(plain?by:0),walkWidthMm=Math.round(box[3-along]-box[1-along])+(plain?0:by)
  if(lengthMm>12000||walkWidthMm<widthLimits().min||walkWidthMm>widthLimits().max)return null
  // The ground it takes has to be as free along the whole cell as at the press.
  const strip=v?[box[0],lo,box[2],hi]:[lo,box[1],hi,box[3]]
  if(solids.concat(walks.map(w=>w.b)).some(b=>Math.min(b[2],strip[2])-Math.max(b[0],strip[0])>EPS&&
   Math.min(b[3],strip[3])-Math.max(b[1],strip[1])>EPS))return null
  const {repeat:_,...options}=o.options,position=[...o.position],travel=sign*by/2
  options.lengthMm=lengthMm
  if(walkWidthMm===STEP)delete options.walkWidthMm
  else options.walkWidthMm=walkWidthMm
  position[v]+=travel
  const changes=[{...o,position,options}]
  for(const part of objects)if(part.options.mount?.id===o.instanceId)changes.push(keepStation(part,o,o.rotation,v,travel))
  return root.AtlasMounts?.surfaceIssue(objects,changes)?null:{plain,changes}
 }).filter(Boolean).sort((a,b)=>b.plain-a.plain)[0]
 if(!grown)return {message:'틈이 10 cm보다 좁고 옆 보도를 늘릴 자리가 없어요.'}
 return {box:v?[from,lo,to,hi]:[lo,from,hi,to],height:a.h,width:hi-lo,length:to-from,changes:grown.changes}
}

// A rectangular selection can be shortened a column at a time. Bent paths
// and groups with holes keep the ordinary local grips, never their bounding box.
function grid(group){
 if(group.length<2)return
 const R=root.Recipes,{rotation,position:[,,z]}=group[0],byRow=new Map()
 for(const tile of group){
  if(tile.rotation!==rotation||tile.options.lengthMm||tile.options.repeat>1||tile.position[2]!==z)return
  const [x,y]=R.rot(tile.position,-rotation),width=tile.options.walkWidthMm??STEP
  if(!byRow.has(y))byRow.set(y,{y,width,cells:[]})
  const row=byRow.get(y)
  if(row.width!==width)return
  row.cells.push({tile,x})
 }
 const rows=[...byRow.values()].sort((a,b)=>a.y-b.y),cols=rows[0].cells.length
 const top=rows[0].y-rows[0].width/2
 let bottom=top,left
 for(const row of rows){
  if(row.cells.length!==cols||row.y-row.width/2!==bottom)return
  bottom+=row.width
  row.cells.sort((a,b)=>a.x-b.x)
  left??=row.cells[0].x
  if(row.cells.some((c,i)=>c.x!==left+i*STEP))return
 }
 const position=R.rot([left+(cols-1)*HALF,(top+bottom)/2,z],rotation)
 return {cols,rows,depth:bottom-top,rotation,position}
}
function columns(objects,shape,side,target,makeId){
 const delta=target-shape.cols,removed=[],added=[]
 const sides=side?[side]:[-1,1],count=delta/sides.length
 if(!Number.isInteger(count)||target<1||objects.length+shape.rows.length*delta>LIMIT)return full()
 for(const {cells} of shape.rows)for(const sign of sides){
  const edge=sign>0?cells.at(-1):cells[0]
  if(count<0){
   for(const c of sign>0?cells.slice(count):cells.slice(0,-count))removed.push(c.tile)
  }else for(let i=1;i<=count;i++){
   const offset=root.Recipes.rot([i*sign*STEP,0],shape.rotation)
   const tile={...edge.tile,instanceId:makeId(),options:{...edge.tile.options},
    position:edge.tile.position.map((v,j)=>v+offset[j])}
   const issue=root.AtlasConstraints.check(objects,null,tile)
   if(issue)return issue
   added.push(tile)
  }
 }
 const ids=new Set(removed.map(o=>o.instanceId))
 if(removed.length){
  const linked=objects.find(o=>ids.has(o.options.mount?.id))
  const cut=objects.some(o=>o.code==='curb.ramp')&&[...root.AtlasGround.context(objects).ramps.values()].some(r=>ids.has(r.id))
  if(linked||cut)return {message:'이 칸에 연결된 부품이나 턱낮춤을 먼저 옮기세요.'}
  // What is left must not end over the water.
  const S=root.AtlasStreams,rest=objects.filter(o=>!ids.has(o.instanceId)),river=S&&objects.filter(S.supports).find(s=>S.misfits(s,rest).length>S.misfits(s,objects).length)
  if(river)return {blockerId:river.instanceId,message:'하천과 겹쳐요. 건너편까지 이으면 다리가 돼요.'}
 }
 return {added,removed,ids}
}
function copyGroup(group,objects,origin,entry){
 if(group.length+objects.length>LIMIT)return full()
 const changes=[],turn=entry.rotation-origin.rotation
 for(const tile of group){
  const shift=root.Recipes.rot(tile.position.map((v,i)=>v-origin.position[i]),turn)
  // A street in several pieces has no group, and its corners stay behind.
  const {intersections:_,...options}=tile.options
  if(options.pavingGroup)options.pavingGroup=entry.options.pavingGroup
  const copy={...tile,instanceId:'preview/'+changes.length,rotation:(tile.rotation+turn+360)%360,
    options,position:entry.position.map((v,i)=>v+shift[i])}
  const issue=root.AtlasConstraints.check(objects,null,copy)
  if(issue)return issue
  changes.push(copy)
 }
 return {changes}
}
root.AtlasPaving={start,extend,between,oriented,roadEdge,planWidth,grid,columns,copyGroup,block,fitBlock}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasPaving
})(globalThis)
