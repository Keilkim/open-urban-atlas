// Fresh paving and rectangular sites use a 3 m grid. Continue resized rows at their own pitch.
(function(root){
'use strict'
const PAVING='sidewalk.paving',JUNCTION='road.intersection.four_way'
const STEP=3000,HALF=STEP/2,LIMIT=3000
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
 let partsLeft=10000
 for(const o of objects){
  if(site)partsLeft-=root.ATLAS?.items?.[o.code]?.recipeId?(root.ATLAS.items[o.code].layout?.length??root.Recipes.expand(o).parts.length):
    (o.options?.repeat||1)+Number(!!o.options?.guard)+Number(!!o.options?.grate)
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
 if(rawPoint&&!site){
  state.gap=findGap(state,objects,rawPoint)
  if(state.gap)state.origin=[rawPoint[0],rawPoint[1],origin[2]]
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

// The range is defined by the two endpoints, independent of pointer samples.
// Keep the original cell ids under a reused area out of the new selection.
function area(state,point){
 const [a,b,z]=state.origin,[w,d]=state.pitch
 const [dx,dy]=state.pitch.map((pitch,i)=>{
  const n=(point[i]-state.origin[i])/pitch
  return Math.sign(n)*Math.round(Math.abs(n))
 })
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

// Preview from the initial press on every move, including when a drag
// crosses back over its origin. No cells or capacity are consumed here.
function rectangle(state,point){
 const [dx,dy]=[0,1].map(i=>{
  const d=point[i]-state.origin[i]
  return Math.sign(d)*Math.round(Math.abs(d)/STEP)
 })
 const w=Math.abs(dx)+1,h=Math.abs(dy)+1
 const x=state.origin[0]+Math.min(0,dx)*STEP,y=state.origin[1]+Math.min(0,dy)*STEP
 const box=[x-HALF,y-HALF,x-HALF+w*STEP,y-HALF+h*STEP]
 const covered=new Set(),tiles=[]
 const issue=checkArea(state,box,(l,t,r,b)=>{
  for(let j=t;j<b;j++)for(let i=l;i<r;i++)covered.add(j*w+i)
 })
 if(issue)return {tiles,issue}
 if(w*h-covered.size>state.partsLeft)return {tiles,issue:{message:'장면의 부품 수가 10,000개를 넘습니다.'}}
 for(let j=0;j<h;j++){
  for(let i=0;i<w;){
   if(covered.has(j*w+i)){i++;continue}
   if(tiles.length>=state.remaining)return {tiles:[],issue:full()}
   const start=i
   while(i<w&&i-start<12&&!covered.has(j*w+i))i++
   tiles.push(strip(state,x+(start+i-1)*HALF,y+j*STEP,i-start))
  }
 }
 return {tiles}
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

// A row may be a single strip or many separately painted tiles. Resolve
// neighbours in the original plane, never from an intermediate drag frame.
function planWidth(objects,before,after){
 const rules=root.AtlasConstraints,R=root.Recipes
 const start=oriented(before,objects),u=start.rotation%180?1:0,v=1-u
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
 // Pin the curb even when the user grabbed the handle nearer the road.
 let best=Infinity
 for(const o of objects){
  if(o.code!=='road.straight'||o.position[2]!==z||(o.rotation-start.rotation)%180)continue
  const box=rules.bounds(o)
  if(box[u]>=hi||box[u+2]<=lo)continue
  const d=center-o.position[v],gap=Math.abs(d)-(old+box[v+2]-box[v])/2
  if(gap>=-10&&gap<=10+STEP&&gap<best){sign=Math.sign(d);best=gap}
 }
 const delta=sign*diff,from=center+sign*old/2,changes=[]
 const turn=o=>(o.rotation-start.rotation)%180?start.rotation:o.rotation
 for(const o of row.values()){
  const position=o.position.slice()
  position[v]+=delta/2
  const rotation=turn(o)
  const options={...o.options,walkWidthMm:width}
  changes.push({...o,position,rotation,options})
 }
 for(const o of objects){
  const m=o.options.mount,host=row.get(m?.id)
  if(host){
   // Keep surface details at their world station. Edge hardware follows
   // the lip in AtlasMounts, which also checks the usable width of each pad.
   changes.push(keepStation(o,host,turn(host),v,delta))
  }else if(o.code==='curb.ramp'&&o.position[u]>=lo&&o.position[u]<=hi&&o.position[2]===z){
   const normal=R.rot([0,1],o.rotation)[v]
   if(normal===sign&&Math.abs(o.position[v]+normal*1050-from)<=10){
    const position=o.position.slice()
    position[v]+=delta
    changes.push({...o,position})
   }
  }else if(diff<0&&!m&&rules.isFixture(o.code)&&o.position[u]>=lo&&o.position[u]<=hi){
   // Pull loose furniture inside the new back edge when narrowing.
   const gap=sign*(from-o.position[v])
   if(gap>=0&&gap< -diff+300&&gap<=old){
    const position=o.position.slice()
    position[v]=from+delta-sign*Math.min(300+gap,width/2)
    changes.push({...o,position})
   }
  }
 }
 return rules.reflow(objects,changes,[{axis:v,sign,from,delta,lo,hi}])
}

function keepStation(o,host,rotation,v,delta){
 const m=o.options.mount,offset=[0,0]
 offset[v]=-delta/2
 const [dx,dy]=root.Recipes.rot(offset,-host.rotation-m.face)
 const face=(m.face+host.rotation-rotation+360)%360
 return {...o,options:{...o.options,mount:{...m,face,x:m.x+dx,y:m.y+dy}}}
}

// A leftover strip narrower than one module cannot accept a 3 m tile.
// Only an explicit press *inside* it may grow a bordering slab inwards.
// Use the unsnapped pointer here: snapping often selects the next row.
function findGap(state,objects,p){
 const {obstacles,tile}=state,z=tile.position[2]
 const {step,max}=root.AtlasGround?.walkWidth||{step:100,max:12000}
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
     changes.push(keepStation(part,o,rotation,v,delta))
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
 if(!Number.isInteger(target)||target<1||objects.length+shape.rows.length*delta>LIMIT)return full()
 for(const {cells} of shape.rows){
  const edge=side>0?cells.at(-1):cells[0]
  if(delta<0){
   for(const c of side>0?cells.slice(target):cells.slice(0,-delta))removed.push(c.tile)
  }else for(let i=1;i<=delta;i++){
   const offset=root.Recipes.rot([i*side*STEP,0],shape.rotation)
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
root.AtlasPaving={start,extend,area,rectangle,oriented,planWidth,grid,columns,copyGroup}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasPaving
})(globalThis)
