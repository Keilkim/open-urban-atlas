// Lay out a straight row from its first module centre, in world millimetres.
// A preview is a fresh plan from the gesture origin, independent of event rate.
(function(root){
'use strict'
const bike='road.lane.bike',markEvery=4
// Use one frame for the stroke, its snap targets and the footprint guide.
// Coordinates here stay in millimetres until the editor projects them.
function frame(item,rotation=item.rotation){
 const [x,y,z]=item.position
 const angle=(rotation+(item.options?.mapAngleDeg||0)+360)%360
 const [u,v]=(root.AtlasBearing||root.Recipes).rot([1,0],angle)
 const local=([a,b])=>[(a-x)*u+(b-y)*v,(b-y)*u-(a-x)*v]
 const world=(along,across=0,h=z)=>[x+u*along-v*across,y+v*along+u*across,h]
 const parallel=other=>Math.abs(u*other.v-v*other.u)<1e-9
 return {u,v,angle,local,world,parallel}
}
// The single pieces of a row that is stored as one object.
const count=o=>Math.max(1,o.options?.repeat||1)
function pieces(o,step=root.ATLAS.items[o.code].design.dimensions[0]){
 const n=count(o),at=frame(o)
 return Array.from({length:n},(_,i)=>n===1?o.position:at.world((i-(n-1)/2)*step))
}
// Derive paint in the direction of travel. Consecutive presses, backwards
// drags, scene reloads and quarter turns give the same spacing. A real gap
// or a change of direction starts a new sequence.
function bikeMarks(objects){
 const rows=new Map(),marks=new Set(),step=root.ATLAS.items[bike].design.dimensions[0]
 for(const o of objects){
  if(o.code!==bike)continue
  const {angle,u,v}=frame(o),[x,y,z]=o.position,many=count(o)>1
  // Round only the lookup key. Pairs of oblique placements can share a
  // centreline even when their dot products differ by machine precision.
  const key=[angle,Math.round((u*y-v*x)*1000),z].join('/')
  if(!rows.has(key))rows.set(key,[])
  pieces(o,step).forEach(([x,y],i)=>rows.get(key).push({id:many?o.instanceId+'/'+i:o.instanceId,at:u*x+v*y}))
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
// The marks of one lane: yes or no, or one answer for each piece of a row.
const markOf=(marks,o)=>count(o)>1?pieces(o).map((_,i)=>marks.has(o.instanceId+'/'+i)):marks.has(o.instanceId)
// Pieces of a hedge or a lawn that touch are drawn as one: no end and no outer
// line between them. This is worked out from the places alone for each picture.
// The scene keeps every piece as it is, to be picked, moved and removed by itself.
// They have to touch along the whole side: the same kind, level, direction and
// colours, less than a millimetre away from the exact place. Sides are 1 +x, 2 +y,
// 4 -x, 8 -y of the piece itself.
// Panels of a fence share the post between them.
const growing={'landscape.hedge':[[1,0],null,[-1,0],null],'street_furniture.fence':[[1,0],null,[-1,0],null],'landscape.grass':[[1,0],[0,1],[-1,0],[0,-1]]}
function joints(objects){
 const cells=new Map(),list=[],found=new Map()
 const cell=(x,y)=>Math.floor(x/2000)+'/'+Math.floor(y/2000)
 for(const o of objects){
  if(!Object.hasOwn(growing,o.code)||o.options?.mount||(o.options?.size??1)!==1)continue
  if(o.options?.widthMm||o.options?.depthMm)continue
  const spots=pieces(o)
  spots.forEach((position,i)=>{
   const piece={o,i,of:spots.length,position,at:frame({...o,position}),near:[],look:o.code+JSON.stringify(o.ink??null)}
   list.push(piece)
   const key=cell(...position)
   if(!cells.has(key))cells.set(key,[])
   cells.get(key).push(piece)
  })
 }
 if(list.length<2)return found
 const close=([x,y,z],q)=>Math.hypot(x-q[0],y-q[1])<1&&Math.abs(z-q[2])<1
 const around=(x,y)=>[-1,0,1].flatMap(i=>[-1,0,1].flatMap(j=>cells.get(cell(x+i*2000,y+j*2000))||[]))
 for(const p of list){
  const [w,d]=root.ATLAS.items[p.o.code].design.dimensions,sides=growing[p.o.code]
  sides.forEach((side,i)=>{
   if(!side)return
   const spot=p.at.world(side[0]*w,side[1]*d)
   // Two pieces on the same spot are a mistake that has to stay visible.
   const there=around(...spot).filter(q=>q!==p&&q.look===p.look&&close(q.position,spot)&&
    (p.at.parallel(q.at)||sides[1]&&Math.abs(p.at.u*q.at.u+p.at.v*q.at.v)<1e-9))
   if(there.length===1)p.near[i]=there[0]
  })
 }
 for(const p of list)p.near.forEach((q,i)=>{if(q&&!q.near.includes(p))p.near[i]=null})
 for(const p of list){
  const sides=p.near.reduce((n,q,i)=>n|(q?1<<i:0),0)
  if(sides)p.sides=sides
 }
 // Count the pattern along a hedge from one end, and across a lawn by its rows,
 // so that it does not change when the whole of it is moved.
 const seen=new Set()
 for(const p of list){
  if(seen.has(p)||!p.sides)continue
  const all=[p]
  seen.add(p)
  for(const q of all)for(const next of q.near)if(next&&!seen.has(next)){seen.add(next);all.push(next)}
  const [w,d]=root.ATLAS.items[p.o.code].design.dimensions
  // Which way to count depends on the direction alone, not on the piece that is stored first.
  let {u:ux,v:vx}=p.at
  for(let i=0;i<3&&!(growing[p.o.code][1]?ux>1e-9&&vx>-1e-9:ux>1e-9||Math.abs(ux)<=1e-9&&vx>0);i++)[ux,vx]=growing[p.o.code][1]?[-vx,ux]:[-ux,-vx]
  const spots=all.map(q=>({q,at:[q.position[0]*ux+q.position[1]*vx,q.position[1]*ux-q.position[0]*vx]})),[a,b]=[0,1].map(i=>Math.min(...spots.map(s=>s.at[i])))
  for(const {q,at:[u,v]} of spots){
   const now={sides:q.sides,pattern:(Math.round((u-a)/w)+Math.round((v-b)/d)*2)%3}
   if(q.of===1)found.set(q.o.instanceId,now)
   else{
    if(!found.has(q.o.instanceId))found.set(q.o.instanceId,[])
    found.get(q.o.instanceId)[q.i]=now
   }
  }
 }
 return found
}
const codes=new Set(['street_furniture.fence','street_furniture.construction_fence','landscape.hedge','landscape.green_strip',
 'street_furniture.bike_rack','road.lane.bike','drainage.trench','drainage.gutter','drainage.grate','curb.straight.high','curb.straight.low'])
const supports=code=>codes.has(code)
const reject=(message,blockerId)=>({items:[],existing:null,issue:blockerId?{message,blockerId}:{message}})
const limit=()=>reject('한 장면에는 물체 3,000개, 부품 10,000개까지 놓을 수 있어요.')
// Where a row begins that goes on from another one: in line behind its open end,
// or else at its side on the nearest joint. The last piece of a row stands for
// its open end, where the two then close a corner. `hand` is the spot that was
// pressed and `last` the end of the row drawn just before, if this one begins
// where that one was released.
function goOn(objects,{code,position},axis,to,{hand,last,reach},step,depth){
 const rows=objects.filter(o=>o.code===code&&!o.options?.mount&&o.position[2]===position[2])
  .map(o=>({at:frame(o),half:step*(o.options?.repeat||1)/2}))
 const covers=({at,half},p,more=0)=>{
  const [a,b]=at.local(p)
  return Math.abs(a)<=half+more&&Math.abs(b)<=(more?1:depth/2)
 }
 const start=last&&!rows.some(r=>covers(r,hand))?last:hand
 const close=rows.map(row=>{
  const {at,half}=row,[u,v]=at.local(start)
  const end=[-half,half].filter(n=>(u-n)*Math.sign(n)>=-step&&!rows.some(r=>r!==row&&covers(r,at.world(n+Math.sign(n)))))
   .sort((a,b)=>Math.abs(a-u)-Math.abs(b-u))[0]
  return {at,half,u,v,end,level:axis.parallel(at),far:Math.hypot(Math.max(0,Math.abs(u)-half),v)}
 }).filter(r=>Math.abs(r.v)<=reach&&Math.abs(r.u)<=r.half+reach).sort((a,b)=>a.far-b.far)
 for(const {at,end,level} of close){
  const s=Math.sign(end),on=level&&end!=null?(at.local(to)[0]-end)*s:0
  if(on>0)return {position:at.world(end+s*step/2),span:on}
 }
 // Drawing back along a row that is there only fills its gaps.
 if(rows.some(r=>axis.parallel(r.at)&&(covers(r,hand)||covers(r,position,step/2+1))))return null
 const side=close.find(({at})=>Math.abs(axis.u*at.u+axis.v*at.v)<1e-9)
 if(!side)return null
 const {at,half,u,end}=side,b=at.local(to)[1]
 const joint=end==null?Math.max(-half,Math.min(half,Math.round((u+half)/step)*step-half)):end-Math.sign(end)*depth/2
 return {position:at.world(joint,(Math.sign(b)||1)*(depth+step)/2),span:Math.abs(b)-depth/2}
}
// `near` tells where the hand pressed. Without it the row does not look for
// others to go on from. `blocked` knows what else a piece may not stand on, also
// the `edge` of a raised lot, where each kind of row leaves out a place.
function plan(objects,seed,point=seed.position,layout,near,blocked=()=>null){
 const {code,options={}}=seed
 let p=seed.position
 if(!supports(code))return reject('줄로 놓을 수 없는 시설이에요.')
 const catalogue=root.ATLAS.items,meta=catalogue[code],rules=root.AtlasConstraints
 const [step,depth]=meta.design.dimensions
 const tile=meta.stretchPolicy.mode==='tile',max=tile?meta.stretchPolicy.max:1
 // A fence or a hedge leaves out the pieces that would stand in something else
 // and goes on behind it. A kerb, a drain or a lane is of no use with gaps.
 const gaps=code!==bike&&rules.loose(seed)
 const check=item=>rules.check(objects,null,item)||blocked(item,count>1)
 let rotation=seed.rotation,axis=frame(seed)
 const [along,across]=axis.local(point)
 // Keep the facing of a snapped or manually turned strip when drawing backwards.
 // A click, small pointer jitter or a diagonal tie keeps the preview orientation.
 // On a map a row goes along its street, unless the stroke clearly crosses it.
 // Then the row has left the street and no longer turns with it.
 const threshold=code===bike||code==='drainage.trench'?step/2:300,hosted=options.mapAngleDeg||options.mapRoadId
 const turned=!options.directionLocked&&Math.abs(across)>Math.max(threshold,Math.abs(along)*(hosted?2:1))
 if(turned){
  rotation=(rotation+90)%360
  axis=frame(seed,rotation)
 }
 let distance=axis.local(point)[0],count=1+Math.round(Math.abs(distance)/step+1e-10)
 const to=near&&point.map((n,i)=>i<2?n-p[i]+near.hand[i]:n)
 const from=gaps&&near&&Math.abs(distance)>300&&goOn(objects,seed,axis,to,near,step,depth)
 if(from){
  p=from.position
  axis=frame({...seed,position:p},rotation)
  distance=axis.local(to)[0]
  count=Math.max(1,Math.round(from.span/step))
 }
 const sign=Math.sign(distance)||1
 if(!Number.isFinite(count)||count>10000)return limit()

 // Project existing footprints into module coordinates once. Retracing aligned
 // cells fills only gaps. A partial overlap cannot be fixed by trimming a unit.
 const occupied=new Set()
 const position=axis.world(sign*step*(count-1)/2)
 const row={...seed,position,rotation}
 const [w,d]=rotation%180?[depth,step*count]:[step*count,depth]
 const [x,y]=position,rowBox=[x-w/2,y-d/2,x+w/2,y+d/2]
 let existing=null,parts=0
 for(const o of objects){
  const m=catalogue[o.code]
  parts+=m?.recipeId?(m.layout?.length??root.Recipes.expand(o).parts.length):
   (o.options?.repeat||1)+Number(!!o.options?.guard)+Number(!!o.options?.grate)
  const same=o.code===code
  if((!same&&!(code.startsWith('curb.')&&o.code.startsWith('curb.straight.')))||o.position[2]!==p[2])continue
  if(rules.overlapArea(row,o,rowBox)<=.001)continue
  const other=frame(o),repeat=o.options?.repeat||1
  const [u,v]=other.local(p)
  if(same&&count===1&&Math.abs(u)<step*repeat/2&&Math.abs(v)<depth/2)
   return {items:[],issue:null,existing:o.instanceId}
  const [at,offset]=axis.local(o.position)
  const first=sign*at/step-(repeat-1)/2,start=Math.round(first),end=start+repeat
  if(!same||!axis.parallel(other)||Math.abs(offset)>1e-6||Math.abs(start-first)>1e-9){
   if(gaps)continue
   return reject(rules.josa(catalogue[o.code].nameKo,'와','과')+' 겹쳐요. 끝에 맞춰 시작하세요.',o.instanceId)
  }
  if(start<=0&&end>0)existing=o.instanceId
  for(let i=Math.max(0,start);i<Math.min(count,end);i++)occupied.add(i)
 }
 if(parts+count-occupied.size>10000)return limit()
 const items=[],left=[]
 const piece=(i,repeat)=>{
  const position=axis.world(sign*step*(i+(repeat-1)/2)),item={code,options:{...options},position,rotation}
  if(tile)item.options.repeat=repeat
  if(turned)delete item.options.mapRoadId
  if(layout)position[2]=root.AtlasGround.foundation(objects,item,null,layout).z+(options.liftMm||0)
  return item
 }
 for(let i=0;i<count;){
  if(occupied.has(i)){i++;continue}
  if(objects.length+items.length>=3000)return limit()
  let repeat=1
  while(repeat<max&&i+repeat<count&&!occupied.has(i+repeat))repeat++
  let item=piece(i,repeat),issue=check(item)
  // Where the edge lies between two pieces, one strip ends and the next one begins.
  if(issue?.edge&&!check(piece(i,1)))while(issue?.edge&&repeat>1){
   item=piece(i,--repeat)
   issue=check(item)
  }
  if(!issue){
   items.push(item)
   i+=repeat
   continue
  }
  const taken=[]
  if(gaps||issue.edge)for(let n=i;n<i+repeat;n++){
   const reason=repeat>1?check(piece(n,1)):issue
   if(!reason||!gaps&&!reason.edge)continue
   taken.push(reason)
   occupied.add(n)
  }
  if(!taken.length)return {items:[],issue,existing:null}
  left.push(...taken)
 }
 if(!items.length&&left.length)return {items,issue:left[0],existing:null}
 return {items,issue:null,existing:items.length?null:existing,...(left.length?{left}:{})}
}
root.AtlasModuleRow={supports,plan,bike,bikeMarks,markOf,joints,markEvery,frame}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasModuleRow
})(globalThis)
