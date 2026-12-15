// Tactile blocks are 600 mm squares. The editor snaps only the first press,
// then supplies the pointer travel in the ground plane, independent of view.
(function(root){
'use strict'
const LINE='sidewalk.tactile.line',DOT='sidewalk.tactile.dot',STEP=600
const supports=code=>code===LINE||code===DOT
const key=(x,y)=>x+','+y
const round=n=>Math.sign(n)*Math.round(Math.abs(n))

function start(objects,seed){
 const R=root.Recipes,G=root.AtlasGround
 const origin=seed.position.slice(),prior=[]
 let parts=10000,layout
 function remember([x,y],id){
  prior.push({x,y,id})
  // A press inside an existing block continues its grid, even midway
  // through a rotated repeat in a scene drawn with the old length tool.
  if(Math.abs(x-seed.position[0])<STEP/2&&Math.abs(y-seed.position[1])<STEP/2){
   origin[0]=x;origin[1]=y
  }
 }
 for(const o of objects){
  const m=root.ATLAS?.items?.[o.code],count=o.options?.repeat||1
  // Same expanded-part budget as AtlasScene.decode.
  parts-=m?.recipeId?(m.layout?.length??R.expand(o).parts.length):count+Number(!!o.options?.guard)+Number(!!o.options?.grate)
  if(supports(o.code)){
   const axis=o.rotation%180?1:0
   for(let i=0;i<count;i++){
    const p=o.position.slice()
    p[axis]+=(i-(count-1)/2)*STEP
    remember(p,o.instanceId)
   }
  }else if(G&&(o.code===R.crossing||o.code===R.junction||o.code==='crossing.refuge')){
   // Generated guidance belongs to the crossing, not to the new stroke.
   if(o.code===R.crossing)layout??=G.context(objects)
   for(const part of G.expand(G.attach(o,layout)).parts)
    if(supports(part.code))remember(part.position,o.instanceId)
  }
 }
 // Index in local cell coordinates. A misaligned old tile can partially
 // block up to four new squares without occupying any of their centres.
 const occupied=new Map(),blocked=new Map()
 for(const {x,y,id} of prior){
  const u=(x-origin[0])/STEP,v=(y-origin[1])/STEP
  if(Number.isInteger(u)&&Number.isInteger(v))occupied.set(key(u,v),id)
  else for(let i=Math.floor(u);i<=Math.ceil(u);i++)for(let j=Math.floor(v);j<=Math.ceil(v);j++)
   blocked.set(key(i,j),id)
 }
 return {seed,origin,occupied,blocked,trail:[],visits:new Map(),capacity:Math.min(parts,3000-objects.length),
  limit:parts<3000-objects.length?'장면의 부품 수가 10,000개를 넘습니다.':'한 장면에는 물체를 3,000개까지 놓을 수 있습니다.'}
}

function enter(state,x,y){
 const {trail,visits,blocked,occupied}=state,k=key(x,y)
 // Reverse motion erases the tail. Re-entering a loop keeps the shared
 // cell until its last visit is undone.
 if(trail.at(-2)?.k===k){
  const last=trail.pop().k
  if(visits.get(last)===1)visits.delete(last)
  else if(visits.has(last))visits.set(last,visits.get(last)-1)
  return
 }
 if(!occupied.has(k)){
  if(blocked.has(k))return {message:'점자블록이 일부 겹칩니다. 기존 블록 위에서 이어 그려 보세요.',blockerId:blocked.get(k)}
  if(!visits.has(k)&&visits.size>=state.capacity)return {message:state.limit}
  visits.set(k,(visits.get(k)||0)+1)
 }
 trail.push({x,y,k})
}

function preview({trail,origin,seed,visits}){
 // Track both incident axes at a turn or intersection. Recompute from the
 // surviving path so a retraced corner immediately becomes a line again.
 const cells=new Map()
 for(let i=0;i<trail.length;i++){
  const p=trail[i]
  if(!visits.has(p.k))continue
  const cell=cells.get(p.k)||{x:p.x,y:p.y,axes:0}
  for(const q of [trail[i-1],trail[i+1]])if(q)cell.axes|=p.y===q.y?1:2
  cells.set(p.k,cell)
 }
 const items=[]
 for(const {x,y,axes} of cells.values()){
  const code=axes===3?DOT:seed.code
  // Raised ribs run along local Y, unlike the legacy repeat axis.
  const rotation=code===LINE&&axes?(axes===1?90:0):seed.rotation
  const position=[origin[0]+x*STEP,origin[1]+y*STEP,origin[2]]
  const item={code,rotation,position,options:{...seed.options,repeat:1}}
  if(seed.ink)item.ink={...seed.ink}
  items.push(item)
 }
 return items
}

function extend(state,point){
 const {seed,trail,occupied}=state
 let issue=trail.length?null:enter(state,0,0)
 const goal=[0,1].map(i=>round((point[i]-seed.position[i])/STEP))
 if(!issue){
  const {x,y}=trail.at(-1),prior=trail.at(-2)
  const at=[x,y],dx=goal[0]-x,dy=goal[1]-y
  // Fill skipped squares on a fast drag. On a return, first follow the
  // incoming leg back to the bend even when both coordinates changed.
  let first=Math.abs(dx)>=Math.abs(dy)?0:1
  if(prior&&(prior.x-x)*dx>0)first=0
  if(prior&&(prior.y-y)*dy>0)first=1
  for(const axis of [first,1-first])while(!issue&&at[axis]!==goal[axis]){
   at[axis]+=Math.sign(goal[axis]-at[axis])
   issue=enter(state,...at)
  }
 }
 const existing=trail.length===1?occupied.get(trail[0].k):undefined
 return {items:preview(state),issue,existing}
}

root.AtlasModulePath={supports,start,extend}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasModulePath
})(globalThis)
