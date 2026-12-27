// Where something fits when the spot under the hand is taken. Everything is a
// rectangle in plan millimetres: left, top, right, bottom.
(function(root){
'use strict'
const ROAD='road.straight',PAVING='sidewalk.paving',EPS=1
// How far a loose thing may step aside, or out of the middle of something large.
// Then what a round corner may add, and the room between two cars in a row.
const NEAR=3000,FAR=12000,CORNER=4000,CAR=700
const hits=(a,b)=>a[0]<b[2]-EPS&&a[2]>b[0]+EPS&&a[1]<b[3]-EPS&&a[3]>b[1]+EPS
const site=o=>o.code===PAVING&&!!o.options?.site
const island=o=>o.code==='road.island'||o.code==='crossing.refuge'
// One piece of ground. Junction sets have rules of their own.
const single=code=>[ROAD,PAVING,'road.alley','road.curve','road.island','crossing.refuge'].includes(code)

// The ground `item` has to stay clear of. Lots lie underneath everything else,
// so they only keep out of each other's way and out from under a street or a
// sidewalk. An island may lie on a street but not on a sidewalk.
function taken(objects,item){
 const rules=root.AtlasConstraints,sets=root.AtlasSetFit,house=rules.isBuilding(item),hill=rules.isMountain(item),lot=site(item),along=item.rotation%180
 const stood=root.AtlasOverpass?.among(objects)
 return objects.flatMap(o=>{
  if(o.instanceId===item.instanceId||o.options?.mount)return []
  if(rules.isMountain(o)&&!house&&!lot&&root.AtlasMountains?.through(item)&&!o.options?.mapAngleDeg)return []
  if(rules.isBuilding(o))return lot&&!rules.isMountain(o)?[]:[rules.bounds(o)]
  if(root.AtlasOverpass?.supports(o))return house?root.AtlasOverpass.solids(stood(o)).map(p=>p.box):[]
  if(!house&&Math.abs((o.position[2]||0)-(item.position[2]||0))>10)return []
  if(island(item))return island(o)||o.code===PAVING&&!site(o)?rules.pieces(o):[]
  if(o.code===PAVING)return site(o)&&!lot&&!hill?[]:[rules.bounds(o)]
  // Two streets that cross make a junction.
  if(o.code===ROAD)return item.code===ROAD&&o.rotation%180!==along?[]:[rules.bounds(o)]
  if(o.code==='road.alley'||o.code==='road.curve')return [rules.bounds(o)]
  // Lots end at a stream. A street that reaches across becomes a bridge.
  if(o.code==='water.stream')return house||lot||root.AtlasStreams.misfits(o,[item]).length?[rules.bounds(o)]:[]
  if(!sets.is(o.code))return []
  // A building may stand on the corners of a full crossing, behind the walk.
  return house&&o.code.endsWith('four_way')?rules.crossingStrips(o):sets.boxes(o)
 })
}
// Tiles in a row count as one strip.
function strips(boxes){
 for(const u of [0,1]){
  const v=1-u,rows=new Map()
  for(const b of boxes){
   const key=b[v]+'/'+b[v+2]
   if(!rows.has(key))rows.set(key,[])
   rows.get(key).push(b)
  }
  boxes=[...rows.values()].flatMap(row=>row.sort((a,b)=>a[u]-b[u]).reduce((list,b)=>{
   const last=list.at(-1)
   if(last&&b[u]<=last[u+2]+EPS)last[u+2]=Math.max(last[u+2],b[u+2])
   else list.push([...b])
   return list
  },[]))
 }
 return boxes
}
// The shortest step to a free place, where the thing touches what was in the
// way. `limit` is the longest step along x and y, and `ok` has the last word.
function beside(boxes,walls,limit,ok=()=>true){
 const hull=[0,1].map(i=>Math.min(...boxes.map(b=>b[i]))).concat([2,3].map(i=>Math.max(...boxes.map(b=>b[i]))))
 boxes=strips(boxes)
 walls=strips(walls.filter(b=>hits(b,[hull[0]-limit[0],hull[1]-limit[1],hull[2]+limit[0],hull[3]+limit[1]])))
 const steps=i=>[...new Set([0,...walls.flatMap(b=>[b[i]-hull[i+2],b[i+2]-hull[i]])])].filter(n=>Math.abs(n)<=limit[i])
 const across=steps(1),spots=steps(0).flatMap(x=>across.map(y=>[x,y])).sort((a,b)=>Math.hypot(...a)-Math.hypot(...b))
 return spots.find(step=>!boxes.some(b=>walls.some(w=>hits(b.map((n,i)=>n+step[i%2]),w)))&&ok(step))||null
}
// The asphalt of a round corner, covered by a few rectangles.
function stairs({x,y,sx,sy,r}){
 // Places are whole millimetres, so stay a little outside.
 const at=k=>[1-Math.cos(k*Math.PI/12),1-Math.sin(k*Math.PI/12)].map(n=>n*r+2)
 return [0,1,2,3,4,5].map(k=>{
  const u=x+sx*at(k+1)[0],v=y+sy*at(k)[1]
  return [Math.min(x,u),Math.min(y,v),Math.max(x,u),Math.max(y,v)]
 })
}
// The surroundings of a loose thing as `beside` wants them, seen along its own
// direction. Something at another angle takes the room of the rectangle around
// it. Cars keep their distance, and in a `lane` they only go forward or back.
// `back` turns a step into plan coordinates again. With `crowns` two trees also
// keep the room of their leaves, not just that of their feet.
// On the picture leaves reach further than in plan. With 15 % more two of them do not
// cover each other from any side, along either street direction.
const APART=1.15
const crown=o=>{
 const size=root.AtlasAvenue?.isTree(o.code)&&root.ATLAS?.items[o.code]?.design?.dimensions
 return size?APART*Math.max(size[0],size[1])*root.AtlasAvenue.height(o)/size[2]:0
}
const least=box=>Math.min(box[2]-box[0],box[3]-box[1])
function leaves(a,boxA,b,boxB){
 const own=crown(a),other=crown(b)
 return own&&other?Math.max(0,(own+other-least(boxA)-least(boxB))/2):0
}
function around(objects,item,lane=false,crowns=false){
 const rules=root.AtlasConstraints,[x,y]=item.position,turn=(item.options?.mapAngleDeg||0)*Math.PI/180
 const c=Math.cos(turn),s=Math.sin(turn),across=item.rotation%180?0:1,gap=rules.traffic(item)?CAR:turn?2:0
 const seen=({item:o,box},grow=[0,0])=>{
  const ring=rules.footprint(o,box).map(([u,v])=>[x+(u-x)*c+(v-y)*s,y-(u-x)*s+(v-y)*c])
  return [0,1].map(i=>Math.min(...ring.map(p=>p[i]))-grow[i]).concat([0,1].map(i=>Math.max(...ring.map(p=>p[i]))+grow[i]))
 }
 const boxes=rules.feet(item).map(f=>seen(f)),grow=[0,1].map(i=>lane&&i===across?0:gap)
 const stood=root.AtlasOverpass?.among(objects)||(o=>o),walls=objects.flatMap(o=>[...new Set([o,stood(o)])].flatMap(q=>rules.inWay(q,item)).map(f=>{
  const leaf=crowns?leaves(item,rules.base(item),f.item,f.box):0
  return seen(f,grow.map(n=>n+leaf))
 }))
 // The round corners of a junction are asphalt as well.
 if(rules.roadside(item)&&objects.some(o=>o.code===ROAD))
  for(const c of root.AtlasGround.context(objects).network?.corners||[])walls.push(...stairs(c).map(box=>seen({item:{},box},grow)))
 const deep=Math.max(0,...walls.filter(w=>boxes.some(b=>hits(b,w))).map(w=>Math.min(w[2]-w[0],w[3]-w[1])/2))
 const reach=lane?NEAR:Math.max(NEAR,Math.min(FAR,deep+CORNER))
 const limit=[0,1].map(i=>lane&&i===across?0:(Math.max(...boxes.map(b=>b[i+2]))-Math.min(...boxes.map(b=>b[i])))/2+reach)
 return {boxes,limit,walls,back:([u,v])=>[u*c-v*s,u*s+v*c]}
}
// The largest free part of a drawn rectangle. A part that keeps the pressed
// corner is worth more, because that is where the hand meant to begin.
function room(box,walls,min,corner){
 walls=walls.filter(b=>hits(box,b))
 if(!walls.length)return box
 const edges=[...new Set([box[0],box[2],...walls.flatMap(b=>[b[0],b[2]]).filter(n=>n>box[0]&&n<box[2])])].sort((a,b)=>a-b)
 let best=null,most=0
 for(const l of edges)for(const r of edges){
  if(r-l<min[0]-EPS)continue
  let top=box[1]
  for(const wall of walls.filter(b=>b[0]<r-EPS&&b[2]>l+EPS).sort((a,b)=>a[1]-b[1]).concat([[l,box[3],r,box[3]]])){
   const part=[l,top,r,wall[1]],high=wall[1]-top
   top=Math.max(top,wall[3])
   if(high<min[1]-EPS)continue
   const keeps=corner&&part.every((n,i)=>i<2?corner[i]>=n-EPS:corner[i-2]<=n+EPS)
   const worth=(r-l)*high*(keeps?2:1)
   if(worth>most){best=part;most=worth}
  }
 }
 return best
}
// Close the hairline gap to whatever stands right beside a drawn rectangle.
function reach(box,walls,mm){
 return box.map((n,i)=>{
  const u=i%2,v=1-u,out=i<2?-1:1
  const gaps=walls.filter(w=>w[v]<box[v+2]-EPS&&w[v+2]>box[v]+EPS).map(w=>out>0?w[u]-n:n-w[u+2]).filter(d=>d>EPS&&d<=mm)
  return gaps.length?n+out*Math.min(...gaps):n
 })
}
root.AtlasFreeSpot={single,meets:hits,taken,beside,around,room,reach}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasFreeSpot
})(globalThis)
