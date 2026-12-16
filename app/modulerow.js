// Lay out a straight row from its first module centre, in world millimetres.
// A preview is a fresh plan from the gesture origin, independent of event rate.
(function(root){
'use strict'
const bike='road.lane.bike',markEvery=4
// Derive paint in the direction of travel. Consecutive presses, backwards
// drags, scene reloads and quarter turns give the same spacing. A real gap
// or a change of direction starts a new sequence.
function bikeMarks(objects){
 const rows=new Map(),marks=new Set(),step=root.ATLAS.items[bike].design.dimensions[0]
 for(const o of objects){
  if(o.code!==bike)continue
  const u=o.rotation%180?1:0,p=o.position
  const key=[o.rotation,p[1-u],p[2]].join('/')
  if(!rows.has(key))rows.set(key,[])
  rows.get(key).push({id:o.instanceId,at:p[u]*(o.rotation>=180?-1:1)})
 }
 for(const lane of rows.values()){
  let end=-Infinity,i=0
  for(const {at,id} of lane.sort((a,b)=>a.at-b.at)){
   if(Math.abs(at-end)>1)i=0
   if(i++%markEvery===0)marks.add(id)
   end=at+step
  }
 }
 return marks
}
const codes=new Set(['street_furniture.fence','street_furniture.construction_fence','landscape.hedge','landscape.green_strip',
 'road.lane.bike','drainage.trench','curb.straight.high','curb.straight.low'])
const supports=code=>codes.has(code)
const reject=(message,blockerId)=>({items:[],existing:null,issue:blockerId?{message,blockerId}:{message}})
const limit=()=>reject('한 장면에는 물체 3,000개, 부품 10,000개까지 놓을 수 있습니다.')
function plan(objects,seed,point=seed.position,layout){
 const {code,options={},position:p}=seed
 if(!supports(code))return reject('줄로 놓을 수 없는 시설입니다.')
 const catalogue=root.ATLAS.items,meta=catalogue[code],rules=root.AtlasConstraints
 const [step,depth]=meta.design.dimensions
 const tile=meta.stretchPolicy.mode==='tile',max=tile?meta.stretchPolicy.max:1
 let rotation=seed.rotation
 const along=rotation%180?1:0,across=1-along
 const dx=[point[0]-p[0],point[1]-p[1]]
 // Keep the facing of a snapped or manually turned strip when drawing backwards.
 // A click, small pointer jitter or a diagonal tie keeps the preview orientation.
 const threshold=code===bike||code==='drainage.trench'?step/2:300
 if(!options.directionLocked&&Math.abs(dx[across])>Math.max(threshold,Math.abs(dx[along])))
  rotation=(rotation+90)%360
 const u=rotation%180?1:0,v=1-u,sign=Math.sign(dx[u])||1
 const count=1+Math.round(Math.abs(dx[u])/step)
 if(!Number.isFinite(count)||count>10000)return limit()

 // Project existing footprints into module coordinates once. Retracing aligned
 // cells fills only gaps. A partial overlap cannot be fixed by trimming a unit.
 const occupied=new Set()
 let existing=null,parts=0
 for(const o of objects){
  const m=catalogue[o.code]
  parts+=m?.recipeId?(m.layout?.length??root.Recipes.expand(o).parts.length):
   (o.options?.repeat||1)+Number(!!o.options?.guard)+Number(!!o.options?.grate)
  const same=o.code===code
  if((!same&&!(code.startsWith('curb.')&&o.code.startsWith('curb.straight.')))||o.position[2]!==p[2])continue
  const b=rules.bounds(o)
  if(b[v]>=p[v]+depth/2||b[v+2]<=p[v]-depth/2)continue
  const start=(b[sign>0?u:u+2]-p[u])*sign/step+.5
  const end=(b[sign>0?u+2:u]-p[u])*sign/step+.5
  if(end<=0||start>=count)continue
  if(same&&count===1&&p[u]>b[u]&&p[u]<b[u+2]&&p[v]>b[v]&&p[v]<b[v+2])
   return {items:[],issue:null,existing:o.instanceId}
  if(!same||p[v]!==o.position[v]||!Number.isInteger(start)||!Number.isInteger(end))
   return reject(catalogue[o.code].nameKo+'와 겹칩니다. 끝에 맞춰 시작하세요.',o.instanceId)
  if(start<=0&&end>0)existing=o.instanceId
  for(let i=Math.max(0,start);i<Math.min(count,end);i++)occupied.add(i)
 }
 if(parts+count-occupied.size>10000)return limit()
 const items=[]
 for(let i=0;i<count;){
  if(occupied.has(i)){i++;continue}
  if(objects.length+items.length>=3000)return limit()
  let repeat=1
  while(repeat<max&&i+repeat<count&&!occupied.has(i+repeat))repeat++
  const position=[...p],item={code,options:{...options},position,rotation}
  position[u]+=sign*step*(i+(repeat-1)/2)
  if(tile)item.options.repeat=repeat
  if(layout)position[2]=root.AtlasGround.surface(objects,position,null,layout).z+(options.liftMm||0)
  const issue=rules.check(objects,null,item)
  if(issue)return {items:[],issue,existing:null}
  items.push(item)
  i+=repeat
 }
 return {items,issue:null,existing:items.length?null:existing}
}
root.AtlasModuleRow={supports,plan,bike,bikeMarks,markEvery}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasModuleRow
})(globalThis)
