// Both freehand sidewalks and rectangular sites use a 3 m world grid.
(function(root){
'use strict'
const PAVING='sidewalk.paving',JUNCTION='road.intersection.four_way'
const STEP=3000,HALF=STEP/2,LIMIT=3000
const full=()=>({message:'한 장면에는 물체를 3,000개까지 놓을 수 있습니다.'})
const isSite=o=>o.code===PAVING&&o.options?.site===true

function start(objects,first){
 const rules=root.AtlasConstraints
 const obstacles=[]
 const origin=[...first.position]
 const options={...first.options,repeat:1}
 const site=isSite(first)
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
   for(let i=0;i<2;i++)origin[i]=b[i]+HALF+STEP*Math.floor((origin[i]-b[i])/STEP)
   if(o.options?.walkHeightMm!=null)options.walkHeightMm??=o.options.walkHeightMm
  }
 }
 const tile={...first,options}
 if(site)tile.rotation=0
 delete tile.instanceId
 return {origin,tile,obstacles,x:0,y:0,visited:new Set(),remaining:LIMIT-objects.length,partsLeft}
}

// Check the whole selection once. Reuse only cells completely covered by
// the same type of paving. A partial overlap would leave a broken seam.
function checkArea(state,box,covered){
 for(const {o,b,same,building} of state.obstacles){
  if(b[0]>=box[2]||b[2]<=box[0]||b[1]>=box[3]||b[3]<=box[1])continue
  if(same){
   const clip=[Math.max(b[0],box[0]),Math.max(b[1],box[1]),Math.min(b[2],box[2]),Math.min(b[3],box[3])]
    .map((v,i)=>(v-box[i%2])/STEP)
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
 const [a,b]=state.origin,X=a+x*STEP,Y=b+y*STEP
 let covered=false
 const issue=checkArea(state,[X-HALF,Y-HALF,X+HALF,Y+HALF],()=>{covered=true})
 if(issue)return issue
 if(covered){state.visited.add(key);return}
 if(state.remaining<=0)return full()
 tiles.push(strip(state,X,Y,1))
 state.remaining--
 state.visited.add(key)
}

function extend(state,point){
 const tiles=[]
 const cell=i=>Math.round((point[i]-state.origin[i])/STEP)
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

root.AtlasPaving={start,extend,rectangle}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasPaving
})(globalThis)
