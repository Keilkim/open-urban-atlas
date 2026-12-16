// Fresh paving and rectangular sites use a 3 m grid. Continue resized rows at their own pitch.
(function(root){
'use strict'
const PAVING='sidewalk.paving',JUNCTION='road.intersection.four_way'
const STEP=3000,HALF=STEP/2,LIMIT=3000
const widthLimits=()=>root.AtlasGround?.walkWidth||{min:1800,max:12000,step:100}
const full=()=>({message:'한 장면에는 물체를 3,000개까지 놓을 수 있습니다.'})
const isSite=o=>o.code===PAVING&&o.options?.site===true

function start(objects,first,rawPoint){
 const rules=root.AtlasConstraints
 const obstacles=[]
 const origin=[...first.position]
 const options={...first.options,repeat:1}
 const site=isSite(first)
 let rotation=first.rotation
 const pitch=[STEP,STEP]
 // A grouped row uses one placement ID but every square counts toward the
 // scene reader's separate limit on expanded parts.
 const partsLeft=10000-(site?rules.partCount(objects):0)
 for(const o of objects){
  const paving=o.code===PAVING,building=rules.isBuilding(o)
  if(site&&building)continue
  const boundary=site&&(o.code==='sidewalk.border'||o.code.startsWith('curb.')||o.code.startsWith('crossing.'))
  if(!paving&&!building&&!boundary&&!o.code.startsWith('road.')&&!['sidewalk.driveway','sidewalk.corner_cut'].includes(o.code))continue
  if(o.code.startsWith('road.intersection.')&&o.code!==JUNCTION){
   // These templates have no single footprint. Cache the actual approaches.
   for(const part of root.Recipes.expand(o).parts)if(part.code==='road.straight')
    obstacles.push({o,b:rules.bounds(part)})
   continue
  }
  const b=rules.bounds(o),same=paving&&site===isSite(o)
  obstacles.push({o,b,same,building})
  // Starting inside an existing strip continues its grid even if the
  // pointer did not land exactly at the centre of one of its squares.
  if(same&&origin[0]>b[0]&&origin[0]<b[2]&&origin[1]>b[1]&&origin[1]<b[3]){
   if(!site&&o.options.walkWidthMm){
    rotation=o.rotation
    pitch[rotation%180?0:1]=options.walkWidthMm=o.options.walkWidthMm
   }
   for(let i=0;i<2;i++)origin[i]=b[i]+pitch[i]*(.5+Math.floor((origin[i]-b[i])/pitch[i]))
   if(o.options?.walkHeightMm!=null)options.walkHeightMm??=o.options.walkHeightMm
  }
 }
 const tile={...first,rotation,options}
 if(site)tile.rotation=0
 delete tile.instanceId
 const state={origin,tile,pitch,obstacles,x:0,y:0,visited:new Set(),remaining:LIMIT-objects.length,partsLeft}
 if(rawPoint&&site)state.snapSite=true
 if(rawPoint&&!site){
  state.gap=findGap(state,objects,rawPoint)
  if(state.gap)state.origin=[rawPoint[0],rawPoint[1],origin[2]]
  else if(!options.walkWidthMm)fitLot(state,first,rawPoint)
 }
 return state
}

// Check the whole selection once. Reuse only cells completely covered by
// the same type of paving. A partial overlap would leave a broken seam.
function checkArea(state,box,covered){
 for(const {o,b,same,building} of state.obstacles){
  if(b[0]>=box[2]||b[2]<=box[0]||b[1]>=box[3]||b[3]<=box[1])continue
  if(same){
   const clip=[Math.max(b[0],box[0]),Math.max(b[1],box[1]),Math.min(b[2],box[2]),Math.min(b[3],box[3])]
    .map((v,i)=>(v-box[i%2])/state.pitch[i%2])
   if(clip.every(n=>Math.abs(n-Math.round(n))<1e-8)){
    covered(...clip.map(Math.round))
    continue
   }
  }
  // The four-way template owns its entire corner pavement. A curved
  // road, on the other hand, leaves space inside its bounding rectangle.
  if(o.code==='road.curve'&&root.AtlasConstraints.occupied(o,box)<=.001)continue
  const where=building?'건물이나 앞마당':isSite(o)?'기존 대지':o.code.startsWith('sidewalk.')?'기존 보도':
    o.code.startsWith('curb.')?'연석':o.code.startsWith('crossing.')?'횡단보도':'도로'
  const what=isSite(state.tile)?'대지를':'보도블록을'
  return {message:where+' 영역과 겹쳐 '+what+' 더 놓을 수 없습니다.',blockerId:o.instanceId}
 }
}

function strip(state,x,y,repeat){
 const tile={...state.tile,position:[x,y,state.origin[2]],options:{...state.tile.options,repeat}}
 if(tile.ink)tile.ink={...tile.ink}
 return tile
}

// Only offer a perimeter for an unambiguous loop. Four nearby roads are
// insufficient: the same four segments must share four actual bends.
function blockBounds(objects,road){
 if(road?.code!=='road.straight')return null
 const network=root.AtlasGround?.context(objects).network||root.AtlasRoadJoins.resolve(objects)
 const ends=id=>network.corners.filter(c=>c.ids.includes(id))
 const pair=ends(road.instanceId)
 if(pair.length!==2)return null
 const loop=new Set(pair)
 for(const c of pair){
  const side=ends(c.ids.find(id=>id!==road.instanceId))
  if(side.length!==2)return null
  for(const corner of side)loop.add(corner)
 }
 if(loop.size!==4)return null
 const ids=new Set([...loop].flatMap(c=>c.ids))
 if(ids.size!==4||[...ids].some(id=>ends(id).length!==2))return null
 const corners=[...loop],l=Math.min(...corners.map(c=>c.x)),r=Math.max(...corners.map(c=>c.x))
 const t=Math.min(...corners.map(c=>c.y)),b=Math.max(...corners.map(c=>c.y))
 if(r-l<2*STEP||b-t<2*STEP||corners.some(c=>c.x!==(c.sx>0?l:r)||c.y!==(c.sy>0?t:b)))return null
 return [l,t,r,b]
}

// Keep the corner squares intact. A turned slab can absorb a short tail.
// When fitting an existing ring, preserve its cell count and stable IDs.
function perimeter([l,t,r,b],z,counts=[]){
 const tiles=[],{min,max,step}=widthLimits()
 function side(u,from,to,center,count){
  let x=from
  count??=Math.floor((to-from+STEP-min)/STEP)
  for(let left=count-1;left>=0;left--){
   const rest=to-x,w=left?Math.min(STEP,rest-left*min):rest
   if(w<min||w>max||w%step)return false
   const tile={code:PAVING,position:u?[center,x+w/2,z]:[x+w/2,center,z],
    rotation:90*(w===STEP?u:1-u),options:{repeat:1}}
   if(w!==STEP)tile.options.walkWidthMm=w
   tiles.push(tile)
   x+=w
  }
  return x===to
 }
 for(const y of [t+HALF,b-HALF]){
  if(!side(0,l,l+STEP,y)||!side(0,l+STEP,r-STEP,y,counts[0])||!side(0,r-STEP,r,y))return null
 }
 for(const x of [l+HALF,r-HALF])if(!side(1,t+STEP,b-STEP,x,counts[1]))return null
 return tiles
}
function block(objects,road){
 const box=blockBounds(objects,road)
 const ring=box&&perimeter(box,road.position[2])
 if(!ring)return null
 const state=start(objects,ring[0]),tiles=[]
 for(const tile of ring){
  const b=root.AtlasConstraints.bounds(tile)
  state.pitch=[b[2]-b[0],b[3]-b[1]]
  let covered=false
  if(checkArea(state,b,()=>{covered=true}))return null
  if(!covered)tiles.push(tile)
 }
 if(!tiles.length||tiles.length>state.remaining||tiles.length+root.AtlasConstraints.partCount(objects)>10000)return null
 return {tiles}
}

// Normal road reflow pushes touching rows in sequence. On a closed block
// that would carry both sidewalks all the way through the opposite road.
// Only intervene for a complete, still matching, single generated group.
function fitBlock(objects,road,shift,changes,centerShift=0){
 if(!root.AtlasRoadJoins||!objects.some(o=>o.options?.pavingGroup))return
 const box=blockBounds(objects,road)
 if(!box)return
 const z=road.position[2]
 const id=objects.find(o=>o.options?.pavingGroup&&o.position[2]===z&&
  o.position[0]===box[0]+HALF&&o.position[1]===box[1]+HALF)?.options.pavingGroup
 if(!id)return
 const group=objects.filter(o=>o.options?.pavingGroup===id)
 const counts=[0,1].map(u=>group.filter(o=>o.position[1-u]===box[1-u]+HALF&&
  o.position[u]>box[u]+HALF&&o.position[u]<box[u+2]-HALF).length)
 const ring=perimeter(box,z,counts)
 if(ring?.length!==group.length)return
 const byPoint=new Map(group.map(o=>[o.position.join(),o]))
 const old=ring.map(t=>byPoint.get(t.position.join()))
 if(old.some((o,i)=>!o||o.code!==PAVING||isSite(o)||o.options.repeat>1||
  o.rotation!==ring[i].rotation||o.options.walkWidthMm!==ring[i].options.walkWidthMm))return
 const v=road.rotation%180?0:1,sign=road.position[v]<box[v]?1:-1,edge=sign>0?v:v+2
 shift+=sign*centerShift
 if(!shift)return
 const near=box[edge]+sign*HALF,lo=box[v]+STEP,hi=box[v+2]-STEP
 box[edge]+=sign*shift
 const next=perimeter(box,z,counts)
 if(!next)return {message:'이 차도 폭에는 안쪽 보도가 맞지 않아요. 다른 폭을 고르거나 보도 묶음을 풀어 주세요.',blockerId:old[0].instanceId}
 const fixed=new Set(),supports=new Map()
 for(const [i,o] of old.entries()){
  // Reflow the near row normally, including its buildings and fixtures.
  if(o.position[v]===near)continue
  if(o.position[v]===next[i].position[v]&&o.options.walkWidthMm===next[i].options.walkWidthMm){
   fixed.add(o.instanceId)
   continue
  }
  const tile={...o,position:next[i].position,rotation:next[i].rotation,options:{...o.options}}
  if(next[i].options.walkWidthMm)tile.options.walkWidthMm=next[i].options.walkWidthMm
  else delete tile.options.walkWidthMm
  changes.push(tile)
  supports.set(o.instanceId,{o,tile})
 }
 // Spread loose fixtures along the changing side, leaving the opposite
 // end fixed. This also keeps station entrances away from the wider bend.
 const u=1-v
 for(const part of objects){
  if(!part.options?.mount&&root.AtlasConstraints.isFixture(part.code)){
   const s=part.position[v],t=part.position[u]
   if(s<=lo||s>=hi||t<box[u]||t>box[u+2]||t>box[u]+STEP&&t<box[u+2]-STEP)continue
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

// A press on the visible edge of a raised site is up to 200 mm inside
// its ground footprint. Anchor the near edge of the slab, not its centre.
const EDGE=250
function fitLot(state,first,p){
 const {obstacles}=state,z=first.position[2],{min,step}=widthLimits()
 if(obstacles.some(({same,b})=>same&&p[0]>b[0]&&p[0]<b[2]&&p[1]>b[1]&&p[1]<b[3]))return
 const fits=[]
 for(const {o,b} of obstacles){
  if(!isSite(o)||o.position[2]!==z)continue
  for(const v of [0,1]){
   const u=1-v
   if(p[u]<b[u]-EDGE||p[u]>b[u+2]+EDGE)continue
   const sign=p[v]>(b[v]+b[v+2])/2?1:-1,edge=b[sign>0?v+2:v]
   const gap=sign*(p[v]-edge)
   if(gap< -EDGE||gap>HALF+EDGE)continue
   const position=[...first.position]
   position[u]=Math.min(b[u+2]-HALF,b[u]+HALF+STEP*Math.max(0,Math.floor((p[u]-b[u])/STEP)))
   let width=STEP
   for(const {o:road,b:box} of obstacles){
    if(road.code!=='road.straight'||road.position[2]!==z||(road.rotation%180?1:0)!==u)continue
    if(box[u]>=position[u]+HALF||box[u+2]<=position[u]-HALF)continue
    const space=sign*(box[sign>0?v:v+2]-edge)
    if(space>=min&&space<width&&space%step===0)width=space
   }
   position[v]=edge+sign*width/2
   const options={...state.tile.options},pitch=[STEP,STEP]
   if(width!==STEP)options.walkWidthMm=pitch[v]=width
   const tile={...state.tile,position,options,rotation:90*u}
   const fit={tile,pitch,origin:position}
   if(checkArea({...state,...fit},root.AtlasConstraints.bounds(tile),()=>{}))continue
   fits.push({fit,u,gap,span:b[u+2]-b[u]})
  }
 }
 if(!fits.length)return
 fits.sort((a,b)=>b.gap-a.gap||b.span-a.span)
 Object.assign(state,fits[0].fit)
 state.fitted={...state.tile,instanceId:first.instanceId}
 const other=fits.find(c=>c.u!==fits[0].u)
 if(other)state.corner={point:p,axis:other.u,fit:other.fit}
}

// An inside return can pass through the second row of 3 m tiles. When
// painting along the two straight legs, include the intervening lip cells
// and skip cells that the rounded asphalt would cover completely.
function stamp(state,x,y,tiles){
 if((state.tile.options.walkWidthMm??STEP)!==STEP)return cell(state,x,y,tiles)
 const [a,b,z]=state.origin,X=a+x*STEP,Y=b+y*STEP
 for(const c of state.corners||[]){
  const u=(X-c.x)*c.sx,v=(Y-c.y)*c.sy
  if(c.z!==z||u<0||v<0||u>=c.r+HALF||v>=c.r+HALF||c.r<=2*STEP)continue
  if(u===HALF||v===HALF){
   const alongX=u>v
   const d=Math.max(u,v)
   // Bound the full 300 mm curb strip over this cell, including
   // the short chord that can cross a tile seam between samples.
   const diagonal=c.r*(1-Math.SQRT1_2)
   const along=Math.max(diagonal,d-HALF)
   const depth=c.r-Math.sqrt(Math.max(0,(c.r-300)**2-(c.r-along)**2))
   if(d+HALF>=diagonal)for(let j=1;j*STEP<depth;j++){
    const issue=cell(state,x+(alongX?0:c.sx*j),y+(alongX?c.sy*j:0),tiles)
    if(issue)return issue
   }
  }
  if(Math.hypot(Math.max(0,c.r-u-HALF),Math.max(0,c.r-v-HALF))>=c.r){
   state.visited.add(x+','+y)
   return
  }
 }
 return cell(state,x,y,tiles)
}

function cell(state,x,y,tiles){
 const key=x+','+y
 if(state.visited.has(key))return
 const [w,d]=state.pitch,[a,b]=state.origin,X=a+x*w,Y=b+y*d
 let covered=false
 const issue=checkArea(state,[X-w/2,Y-d/2,X+w/2,Y+d/2],()=>{covered=true})
 if(issue)return issue
 if(covered){state.visited.add(key);return}
 if(state.remaining<=0)return full()
 tiles.push(strip(state,X,Y,1))
 state.remaining--
 state.visited.add(key)
}

function extend(state,point){
 if(state.gap)return extendGap(state,point)
 const tiles=[]
 const cell=i=>Math.round((point[i]-state.origin[i])/state.pitch[i])
 const dx=cell(0)-state.x,dy=cell(1)-state.y
 const nx=Math.abs(dx),ny=Math.abs(dy),sx=Math.sign(dx),sy=Math.sign(dy)
 if(!state.visited.size){
  const issue=stamp(state,0,0,tiles)
  if(issue)return {tiles,issue}
 }
 // Cross boundaries in segment order, filling intermediate cells even
 // when pointer events skip them. At exact corners use the same bridge
 // square in both directions so retracing a diagonal adds no second row.
 let i=0,j=0
 while(i<nx||j<ny){
  const diff=(2*i+1)*ny-(2*j+1)*nx
  let across=diff<0||diff===0&&sx>0
  if(diff===0){
   const passedX=state.visited.has((state.x+sx)+','+state.y)
   const passedY=state.visited.has(state.x+','+(state.y+sy))
   if(passedX!==passedY)across=passedX
  }
  const tryCell=()=>stamp(state,state.x+(across?sx:0),state.y+(across?0:sy),tiles)
  let issue=tryCell()
  if(issue&&diff===0){
   across=!across
   issue=tryCell()
  }
  if(issue)return {tiles,issue}
  if(across){state.x+=sx;i++}
  else{state.y+=sy;j++}
 }
 return {tiles}
}

// A site corner belongs to two valid edges. Resolve it from the drag
// direction, and count a release on the far edge as part of the last cell.
function range(state,point){
 const c=state.corner
 if(c&&Math.abs(point[c.axis]-c.point[c.axis])>Math.abs(point[1-c.axis]-c.point[1-c.axis]))
  state={...state,...c.fit}
 const [dx,dy]=state.pitch.map((pitch,i)=>{
  const d=point[i]-state.origin[i]
  return Math.sign(d)*Math.round((Math.abs(d)-(state.fitted?EDGE:0))/pitch)
 })
 return {state,dx,dy}
}
function rangeKey(state,point){
 const r=range(state,point)
 return [r.dx,r.dy,r.state.tile.rotation].join(',')
}

// The range is defined by the two endpoints, independent of pointer samples.
// Keep the original cell ids under a reused area out of the new selection.
function area(stroke,point){
 const {state,dx,dy}=range(stroke,point)
 const [a,b,z]=state.origin,[w,d]=state.pitch
 const cols=Math.abs(dx)+1,rows=Math.abs(dy)+1
 const x=a+Math.min(0,dx)*w,y=b+Math.min(0,dy)*d
 const box=[x-w/2,y-d/2,x-w/2+cols*w,y-d/2+rows*d]
 const tiles=[],result={tiles,box,cols,rows}
 if(cols*rows>10000)return {...result,issue:full()}
 const covered=new Set()
 const issue=checkArea(state,box,(l,t,r,b)=>{
  for(let j=t;j<b;j++)for(let i=l;i<r;i++)covered.add(j*cols+i)
 })
 if(issue)return {...result,issue}
 if(cols*rows-covered.size>state.remaining)return {...result,issue:full()}
 // Keep the same corner clipping as the line brush. The range already
 // covers the inner cells so it must never add a lip outside the range.
 const corners=state.corners||[]
 for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
  if(covered.has(j*cols+i))continue
  const X=x+i*w,Y=y+j*d
  if(w===STEP&&d===STEP&&corners.some(c=>{
   const u=(X-c.x)*c.sx,v=(Y-c.y)*c.sy
   return c.z===z&&u>=0&&v>=0&&u<c.r+HALF&&v<c.r+HALF&&
    Math.hypot(Math.max(0,c.r-u-HALF),Math.max(0,c.r-v-HALF))>=c.r
  }))continue
  tiles.push(strip(state,X,Y,1))
 }
 return result
}

// Follow the inside faces of adjacent sidewalks within 25 cm of the
// intended edges. A single bank translates the grid. Two opposing banks
// may also change the final strip by a whole number of 100 mm steps.
function fitSite(state,box){
 const span=box.slice(),{step}=widthLimits()
 let trimmed=false
 for(const v of [0,1]){
  const u=1-v,shifts=[]
  for(const {o,b,same} of state.obstacles){
   if(o.code!==PAVING||same||o.position[2]!==state.origin[2]||
      Math.min(box[u+2],b[u+2])-Math.max(box[u],b[u])<HALF)continue
   for(const i of [0,1]){
    const d=b[v+2*(1-i)]-box[v+2*i]
    if(Math.abs(d)<=EDGE&&Math.abs(d)<Math.abs(shifts[i]??Infinity))shifts[i]=d
   }
  }
  const low=shifts[0]??shifts[1]??0,high=shifts[1]??low
  if(high!==low){
   if(trimmed||(high-low)%step)return box
   trimmed=true
  }
  span[v]+=low
  span[v+2]+=high
 }
 return span
}

// Preview from the initial press on every move, including when a drag
// crosses back over its origin. No cells or capacity are consumed here.
function rectangle(state,point){
 const [dx,dy]=[0,1].map(i=>{
  const d=point[i]-state.origin[i]
  return Math.sign(d)*Math.round(Math.abs(d)/STEP)
 })
 const size=[Math.abs(dx)+1,Math.abs(dy)+1]
 const x=state.origin[0]+Math.min(0,dx)*STEP,y=state.origin[1]+Math.min(0,dy)*STEP
 const raw=[x-HALF,y-HALF,x-HALF+size[0]*STEP,y-HALF+size[1]*STEP]
 const box=state.snapSite?fitSite(state,raw):raw
 const v=box[2]-box[0]===size[0]*STEP?1:0,u=1-v,w=size[u],h=size[v]
 const end=box[v]+(h-1)*STEP,last=box[v+2]-end
 const covered=new Set(),tiles=[]
 // Check the uniform grid and the optional fitted end strip separately.
 function check(first,limit,pitch,row){
  const b=box.slice(),steps=[STEP,STEP]
  b[v]=first;b[v+2]=limit;steps[v]=pitch
  return checkArea({...state,pitch:steps},b,(...clip)=>{
   for(let j=clip[v];j<clip[v+2];j++)for(let i=clip[u];i<clip[u+2];i++)covered.add((row+j)*w+i)
  })
 }
 const issue=last===STEP?check(box[v],box[v+2],STEP,0):
  (h>1&&check(box[v],end,STEP,0))||check(end,box[v+2],last,h-1)
 if(issue)return {box,tiles,issue}
 if(w*h-covered.size>state.partsLeft)return {box,tiles,issue:{message:'장면의 부품 수가 10,000개를 넘습니다.'}}
 for(let j=0;j<h;j++){
  for(let i=0;i<w;){
   if(covered.has(j*w+i)){i++;continue}
   if(tiles.length>=state.remaining)return {box,tiles:[],issue:full()}
   const start=i
   while(i<w&&i-start<12&&!covered.has(j*w+i))i++
   const depth=j===h-1?last:STEP
   const a=box[u]+(start+i)*HALF,b=box[v]+j*STEP+depth/2
   const tile=strip(state,u?b:a,u?a:b,i-start)
   tile.rotation=u*90
   if(depth!==STEP)tile.options.walkWidthMm=depth
   tiles.push(tile)
  }
 }
 return {box,tiles}
}

// A square painted around a bend can face across the second street.
// Infer its length axis from a real curb before showing the two grips.
function oriented(tile,objects){
 if(tile.code!==PAVING||tile.options.site||tile.options.repeat>1||(tile.options.walkWidthMm??STEP)!==STEP)return tile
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

// A row may be a single strip or many separately painted tiles. Resolve
// neighbours in the original plane, never from an intermediate drag frame.
function planWidth(objects,before,after,side){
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
    if(width<min||width>max)return {message:'양쪽 보도 폭을 더 조절할 수 없습니다.'}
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
 return planRow(objects,before,after,side)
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
 const pushes=(edge?[edge]:[-1,1]).map(sign=>({
  axis:v,sign,from:center+sign*old/2,delta:shift+sign*diff/2,lo,hi
 }))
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
  }else if(o.code==='curb.ramp'&&o.position[u]>=lo&&o.position[u]<=hi&&o.position[2]===z){
   const normal=R.rot([0,1],o.rotation)[v]
   const push=pushes.find(p=>normal===p.sign&&Math.abs(o.position[v]+normal*1050-p.from)<=10)
   if(push&&push!==curb){
    const position=o.position.slice()
    position[v]+=push.delta
    changes.push({...o,position})
   }
  }else if(diff<0&&!m&&rules.isFixture(o.code)&&o.position[u]>=lo&&o.position[u]<=hi){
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
   return {message:'연결된 차도 폭은 3~19.2 m까지 조절할 수 있습니다.',blockerId:road.instanceId}
  const next={...road,options:{...road.options,roadWidthMm:mm}}
  return rules.planWidth(objects,road,next,{side:sign*R.rot([0,1],road.rotation)[v],
   walk:{changes,pushes:pushes.filter(p=>p!==curb)}})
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
 const {step,max}=widthLimits()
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
  for(const o of objects)if(o.code.startsWith('curb.')||o.code.startsWith('crossing.')||o.code==='sidewalk.border'){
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
    const {o,b}=row[i],old=o.options.walkWidthMm??STEP
    if(old+width>max||blocked.some(t=>t.b[u]<b[u+2]&&t.b[u+2]>b[u]))return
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
    let rotation=o.rotation
    if((rotation%180?1:0)!==u){
     if(old!==STEP||o.options.repeat>1)return
     rotation=u*90
    }
    const changes=[{...o,rotation,position,options:{...o.options,walkWidthMm:old+width}}]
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

function extendGap(state,point){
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
 return {tiles:[],changes}
}

// A rectangular selection can be shortened a column at a time. Bent paths
// and groups with holes keep the ordinary local grips, never their bounding box.
function grid(group){
 if(group.length<2)return
 const R=root.Recipes,{rotation,position:[,,z]}=group[0],byRow=new Map()
 for(const tile of group){
  if(tile.rotation!==rotation||tile.options.repeat>1||tile.position[2]!==z)return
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
 }
 return {added,removed,ids}
}
function copyGroup(group,objects,origin,entry){
 if(group.length+objects.length>LIMIT)return full()
 const changes=[],turn=entry.rotation-origin.rotation
 for(const tile of group){
  const shift=root.Recipes.rot(tile.position.map((v,i)=>v-origin.position[i]),turn)
  const copy={...tile,instanceId:'preview/'+changes.length,rotation:(tile.rotation+turn+360)%360,
    options:{...tile.options,pavingGroup:entry.options.pavingGroup},position:entry.position.map((v,i)=>v+shift[i])}
  const issue=root.AtlasConstraints.check(objects,null,copy)
  if(issue)return issue
  changes.push(copy)
 }
 return {changes}
}
root.AtlasPaving={start,extend,area,rangeKey,rectangle,oriented,roadEdge,planWidth,grid,columns,copyGroup,block,fitBlock}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasPaving
})(globalThis)
