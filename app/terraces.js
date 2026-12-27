// A lot above the old kerb heights is a flat block with upright walls. Here are
// its blocks, what lies at the foot of every wall, and the place of a block in the
// drawing: after what is behind it, before what stands on it or in front of it.
(function(root){
'use strict'
const PAVING='sidewalk.paving',CROSS='crossing.assembly',HUB='road.intersection.four_way'
// The foot of a wall is looked up a little beside it, and along anything that is
// not a plain rectangle this often.
const EPS=1,BESIDE=20,BEND=500
// What is at most this far below the top of a block stands on it.
const LEVEL=50,KERB=200,RIM=300,LAWN=4.5,HEADS=['traffic_control.signal.head','traffic_control.signal.countdown']
const turn=o=>(o.rotation||0)+(o.options?.mapAngleDeg||0)
const rot=(p,deg)=>(root.AtlasBearing||root.Recipes).rot(p,deg)
const local=(o,[x,y])=>rot([x-o.position[0],y-o.position[1]],-turn(o))
const world=(o,p)=>{const [x,y]=rot(p,turn(o));return [x+o.position[0],y+o.position[1]]}
const ring=([l,t,r,b])=>[[l,t],[r,t],[r,b],[l,b]]
const around=points=>{
 let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity
 for(const [x,y] of points){l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y)}
 return [l,t,r,b]
}
const touch=(a,b,gap=0)=>a[0]<=b[2]+gap&&b[0]<=a[2]+gap&&a[1]<=b[3]+gap&&b[1]<=a[3]+gap
const same=(a,b)=>Math.abs(a-b)<=EPS

// The ground that belongs to a house, as a part of its own. A press on it means the house.
const paving=p=>({...p,key:p.key+'-ground',instanceId:p.instanceId+'/ground',ground:4,part:p.sitePlan?undefined:p.instanceId,sitePlan:undefined})
// The fewest rectangles for the same ground, all in rows or all in columns.
function rects(boxes){
 const bands=i=>{
  const j=1-i,out=[],cuts=boxes.flatMap(b=>[b[j],b[j+2]]).sort((a,b)=>a-b).filter((v,n,all)=>!n||v-all[n-1]>EPS)
  for(let n=1;n<cuts.length;n++){
   const lo=cuts[n-1],hi=cuts[n],mid=(lo+hi)/2,runs=[]
   for(const b of boxes.filter(b=>b[j]<mid&&b[j+2]>mid).sort((a,b)=>a[i]-b[i])){
    const last=runs.at(-1)
    if(last&&b[i]<=last[1]+EPS)last[1]=Math.max(last[1],b[i+2])
    else runs.push([b[i],b[i+2]])
   }
   for(const [from,to] of runs){
    const above=out.find(r=>same(r[j+2],lo)&&same(r[i],from)&&same(r[i+2],to))
    if(above)above[j+2]=hi
    else out.push(i?[lo,from,hi,to]:[from,lo,to,hi])
   }
  }
  return out
 }
 const rows=bands(0),columns=bands(1)
 return rows.length<=columns.length?rows:columns
}
const thin=b=>Math.min(b[2]-b[0],b[3]-b[1])
const deep=(a,b)=>thin([Math.max(a[0],b[0]),Math.max(a[1],b[1]),Math.min(a[2],b[2]),Math.min(a[3],b[3])])
const inside=(a,b)=>a[0]>=b[0]-EPS&&a[1]>=b[1]-EPS&&a[2]<=b[2]+EPS&&a[3]<=b[3]+EPS
// The raised lots, each with its ground: strips that look the same are one.
function rooms(lots,plots){
 const list=new Map()
 for(const o of lots)if(!o.options.mapAngleDeg){
  const pieces=plots.get(o.instanceId)||[],top=(o.position[2]||0)+o.options.walkHeightMm
  const key=JSON.stringify([o.options.pavingGroup||o.instanceId,o.position[2]||0,top,o.ink||null])
  if(!pieces.length)continue
  if(!list.has(key))list.set(key,{top,all:[],under:[],boxes:[],bends:[]})
  // Ground with a round side towards a bend stays a block of its own.
  for(const p of pieces){
   list.get(key).all.push({o,p})
   if(p.bend)list.get(key).bends.push({box:p.box,bend:p.bend})
   else list.get(key).boxes.push(p.box)
  }
 }
 for(const r of list.values()){
  r.boxes=rects(r.boxes)
  // The two halves of a curve, each in as few pieces as possible.
  const halves=new Map()
  for(const {box,bend} of r.bends){
   const key=[bend.x,bend.y,bend.sx,bend.sy,bend.line?bend.box:bend.from>=.5-1e-6].join()
   if(!halves.has(key))halves.set(key,{bend,boxes:[]})
   halves.get(key).boxes.push(box)
  }
  r.bends=[...halves.values()].flatMap(({bend,boxes})=>rects(boxes).map(box=>hollow(box,bend)).filter(Boolean))
 }
 return [...list.values()]
}
// A rectangle at a bend with the stretch of the curve that it has now.
function hollow(box,bend){
 const now=root.AtlasBendWalks.stretch(box,bend)
 return now&&{box,bend:now.to>now.from?{...bend,...now}:null}
}
const all=r=>r.boxes.concat(r.bends.map(b=>b.box))
// The houses that shape the ground: all of them as soon as one does not stand in
// the middle of one level rectangle.
function shaping(houses,rooms){
 const list=houses.filter(o=>!o.options.mapAngleDeg).map(o=>({box:around(root.AtlasConstraints.footprint(o)),z:o.position[2]||0}))
  .filter(({box})=>rooms.some(r=>all(r).some(b=>deep(b,box)>LEVEL)))
 return list.every(({box,z})=>rooms.some(r=>same(r.top,z)&&r.boxes.some(b=>inside(box,b))))?[]:list
}
// A house has one level floor. Where it reaches over the edge of its lot the ground
// goes on below it, and a higher lot that it stands in is cut back to its walls. A
// house on more than one rectangle gets one of its own, or one of these could be in
// front of what is in front of the house.
function fit(houses,rooms){
 const {carve}=root.AtlasPlots
 const left=(b,hole,least)=>carve(b,[hole]).filter(q=>q===b||thin(q)>Math.min(least,thin(b)-EPS))
 const cut=(r,hole,least)=>{
  r.boxes=rects(r.boxes.flatMap(b=>left(b,hole,least)))
  r.bends=r.bends.flatMap(({box,bend})=>left(box,hole,least).map(q=>bend?hollow(q,bend):{box:q,bend}).filter(Boolean))
 }
 const split=h=>{
  for(const r of h.own)cut(r,h.box,0)
  h.own[0].under.push(h.box)
  h.split=true
 }
 for(const h of houses){
  const near=rooms.filter(r=>all(r).some(b=>deep(b,h.box)>LEVEL))
  h.own=near.filter(r=>same(r.top,h.z))
  const over=h.own.length&&carve(h.box,h.own.flatMap(all)).some(b=>thin(b)>LEVEL)
  for(const r of near)if(r.top>h.z+LEVEL||over&&r.top<h.z-LEVEL)cut(r,h.box,RIM)
  if(over)split(h)
 }
 for(let again=true;again;){
  again=false
  for(const h of houses)if(h.own.length&&!h.split&&!h.own.some(r=>r.boxes.some(b=>inside(h.box,b)))){split(h);again=true}
 }
}
// The blocks of every raised lot, by the strip that stands for them. A lot that
// was turned freely is not cut by streets, so its strips stay as they are.
function blocks(lots,rooms){
 const out=lots.filter(o=>o.options.mapAngleDeg).map(o=>{
  const {repeat,lengthMm=3000*(repeat||1),walkWidthMm=3000,...options}=o.options
  return {...o,owner:o.instanceId,options:{...options,lengthMm,walkWidthMm}}
 })
 for(const {all,boxes,bends,under} of rooms){
  const rows=[...boxes.map(box=>({box})),...bends,...under.map(box=>({box}))].map(({box,bend},index)=>{
   const [x,y]=[box[0]+EPS+1,box[1]+EPS+1]
   return {o:(all.find(({p:{box:b}})=>b[0]<x&&x<b[2]&&b[1]<y&&y<b[3])||all[0]).o,box,index,turn:!!bend,bend}
  })
  out.push(...root.AtlasPlots.lay(rows,all[0].p.grid).map((part,i)=>i<boxes.length+bends.length?part:{...part,footing:true}))
 }
 return out
}
// Everything that a wall can end on, with the ground that it takes.
function floors(objects,plots){
 const {AtlasPlots:P,AtlasConstraints:C}=root
 return objects.flatMap(o=>{
  const pieces=plots.get(o.instanceId)
  if(pieces)return pieces.map(p=>({o:p,rings:[ring(p.box)],box:p.box}))
  const rings=P.covers(o)&&!o.options?.mapAngleDeg?P.takes(o).map(ring):[C.footprint(o)]
  return rings.length?[{o,rings,box:around(rings.flat())}]:[]
 })
}
// Corners, slopes and forecourts have more than one level along a line.
function uneven(o,layout){
 const id=o.instanceId
 return o.code===HUB||o.code===CROSS||o.code==='curb.ramp'||!!o.options?.mapAngleDeg||!!o.options?.buildingType||
  !!root.AtlasSetFit?.is(o.code)||!!layout.curves?.has(id)||o.code===PAVING&&!!layout.network?.masks?.get(id)?.fills
}
// The walls of a block in its own axes, from the edge down to the ground beside it.
function walls(part,near,layout){
 const {lengthMm,walkWidthMm,walkHeightMm}=part.options,half=[lengthMm/2,walkWidthMm/2],z=part.position[2]||0,top=z+walkHeightMm
 const things=near.map(f=>f.o),rows=[]
 const boxes=near.flatMap(f=>f.rings.map(r=>({b:around(r.map(p=>local(part,p))),odd:uneven(f.o,layout),o:f.o}))),{round}=part.mask||{}
 for(const i of [0,1])for(const sign of [-1,1]){
  // Outside a bend a side only goes as far as the curve.
  const j=1-i,at=sign*(half[i]+BESIDE),edge=round&&root.AtlasBendWalks.clip([-half[j],half[j]].map(n=>i?[n,sign*half[i]]:[sign*half[i],n]),round).map(p=>p[j])
  if(edge&&!edge.length)continue
  const cuts=edge||[-half[j],half[j]],[first,end]=cuts.slice().sort((a,b)=>a-b)
  // Ground at a bend is level as well, but only as far as its curve.
  const beside=boxes.filter(({b})=>b[i]<=at&&b[i+2]>=at&&b[j]<half[j]&&b[j+2]>-half[j]).map(f=>{
   if(!f.o.mask?.round)return f
   const points=[f.b[j],f.b[j+2]].map(n=>local(f.o,world(part,i?[n,at]:[at,n])))
   const [p,q]=root.AtlasBendWalks.clip(points,f.o.mask.round).map(p=>local(part,world(f.o,p))[j])
   return {...f,b:Object.assign(f.b.slice(),{[j]:Math.min(p??0,q??0),[j+2]:Math.max(p??0,q??0)})}
  })
  for(const {b} of beside)for(const n of [b[j],b[j+2]])if(n>first+EPS&&n<end-EPS)cuts.push(n)
  cuts.sort((a,b)=>a-b)
  const side=[]
  for(let n=1;n<cuts.length;n++){
   const lo=cuts[n-1],hi=cuts[n]
   if(hi-lo<=EPS)continue
   const odd=beside.some(({b,odd})=>odd&&b[j]<hi&&b[j+2]>lo),count=odd?Math.ceil((hi-lo)/BEND):1
   for(let k=0;k<count;k++){
    const from=lo+(hi-lo)*k/count,to=lo+(hi-lo)*(k+1)/count,mid=(from+to)/2
    const {z:floor}=root.AtlasGround.surface(things,world(part,i?[mid,at]:[at,mid]),null,layout),baseZ=floor-z
    const last=side.at(-1)
    if(last?.baseZ===baseZ&&same(last.to,from))last.to=to
    else side.push({axis:i?'y':'x',sign,from,to,baseZ,cuts:[]})
   }
  }
  // Level ground beside it is no wall. The strip draws a thin line there.
  const level=(u,n)=>root.AtlasGround.surface(things,world(part,i?[u,sign*(half[i]+n)]:[sign*(half[i]+n),u]),null,layout).z
  for(const row of side)if(row.baseZ+z!==top){
   // 1 where the wall turns away, 2 where it meets another wall, 0 where it runs on.
   row.ends=[row.from-BESIDE,row.to+BESIDE].map(u=>level(u,BESIDE)>=top?2:level(u,-BESIDE)>=top?0:1)
   rows.push(row)
  }
 }
 return rows
}
let lastKey='',lastPlan,lastGround='',sides=new Map()
// A house on the edge of its lot gives that lot other blocks at every step of the hand.
// The walls of all others are as they were, as long as they have the same neighbours.
function wallsOf(part,near,layout){
 const mark=o=>[o.instanceId,o.box,o.position,o.rotation,o.options,o.mask,o.bend]
 const key=JSON.stringify([mark(part),near.map(({o})=>o.box?mark(o):o.instanceId)])
 if(!sides.has(key)){
  if(sides.size>=3000)sides.clear()
  sides.set(key,walls(part,near,layout))
 }
 return sides.get(key)
}
function plan(objects,layout,houses=[]){
 const G=root.AtlasGround,lots=objects.filter(G.raised)
 if(!lots.length)return null
 // A house in the middle of a lot changes no wall. Keep the blocks while it moves.
 const ground=objects.filter(o=>!o.options?.buildingType||o.options.frontDepthMm>0),list=rooms(lots,layout.plots),odd=shaping(houses,list)
 const corners=(layout.network?.corners||[]).map(c=>({...c,lowered:false}))
 // A house in the corner of two streets gives the corner another curve.
 const still=JSON.stringify([ground.map(o=>[o.instanceId,o.code,o.position,o.rotation,o.options,G.raised(o)&&o.ink]),corners.map(c=>[c.x,c.y,c.r])]),key=still+JSON.stringify(odd)
 if(key===lastKey)return lastPlan
 if(still!==lastGround){sides=new Map();lastGround=still}
 fit(odd,list)
 const parts=blocks(lots,list),result=new Map()
 const things=floors(ground.filter(o=>!G.raised(o)||o.options.mapAngleDeg),layout.plots).concat(parts.filter(p=>p.box).map(p=>({o:p,rings:[ring(p.box)],box:p.box})))
 if(parts.some(p=>p.bend))root.AtlasBendWalks.edge(parts.filter(p=>p.box))
 for(const part of parts){
  const box=part.box||around(root.AtlasConstraints.footprint(part))
  part.curves=part.options.mapAngleDeg?[]:root.AtlasSideCorners?.local({...part,options:{...part.options,site:false}},corners)||[]
  part.contacts=wallsOf(part,things.filter(f=>touch(f.box,box,2*BESIDE)),layout)
  part.raised=true
  // The street level around it, where its shadow falls. Lower lots have their own.
  part.low=(part.position[2]||0)+Math.max(0,...part.contacts.map(c=>c.baseZ).filter(z=>z<=KERB))
  if(!result.has(part.owner))result.set(part.owner,[])
  result.get(part.owner).push(part)
 }
 lastKey=key
 return lastPlan=result
}
// Which side of the ground `a` the ground `b` lies on: a number above 0 for the
// side towards the camera at `d`, below 0 for the far side, and how deep they lie
// in each other. Along the line of sight both stand clear of each other at 0.
function side(a,b,d){
 let gap=-Infinity,far=0,front=0,widest=0
 for(const p of [a,b])for(let i=0;i<p.length;i++){
  const [x,y]=p[i],[u,v]=p[(i+1)%p.length],length=Math.hypot(u-x,v-y)
  if(length<EPS)continue
  const nx=(v-y)/length,ny=(x-u)/length
  let lo=Infinity,hi=-Infinity,from=Infinity,to=-Infinity
  for(const [q,r] of a){const n=q*nx+r*ny;lo=Math.min(lo,n);hi=Math.max(hi,n)}
  for(const [q,r] of b){const n=q*nx+r*ny;from=Math.min(from,n);to=Math.max(to,n)}
  const view=nx*d[0]+ny*d[1]
  for(const [space,s] of [[from-hi,view],[lo-to,-view]]){
   if(space>gap+.01){gap=space;far=s}
   if(space>EPS&&space*Math.abs(s)>widest){widest=space*Math.abs(s);front=s}
  }
 }
 return {front:widest>EPS?front:Math.abs(far)<1e-6?0:far,deep:-gap}
}
const overlaps=([x,y,w,h],[a,b,u,v])=>x<a+u&&a<x+w&&y<b+v&&b<y+h
// The ground under a thing in the drawing. What hangs on a wall or a pole stands
// where that stands, and a wire runs from pole to pole.
function foot(p,find){
 const {AtlasConstraints:C,AtlasMounts:M,Recipes:R}=root,{mount}=p.options||{}
 if(p.shape?.points)return {ring:p.shape.points,z:p.position[2]||0}
 if(p.solid?.points){
  // A part of a bridge, see levels.js.
  return {ring:ring(around(p.solid.points)).map(q=>world(p,q)),z:(p.position[2]||0)+Math.min(...p.solid.points.map(q=>q[2]))}
 }
 const host=mount&&M?find(M.rootId(mount.id)):null
 if(host&&p.code===M.wire){
  const other=find(M.rootId(mount.end))
  if(other){
   const [a,b]=M.wireSpans(host,other)[1]
   return {ring:[a,b],z:Math.min(a[2],b[2])-M.wireSag}
  }
 }
 const o=host&&host.code!==PAVING&&host.code!=='road.straight'?host:p,box=C.base(o)
 if(HEADS.includes(o.code)){
  const [x,y]=rot([-R.signalReach,0],turn(o))
  for(const i of [0,2]){box[i]+=x;box[i+1]+=y}
 }
 return {ring:C.footprint(o,box),z:o.position[2]||0}
}
const size=points=>points.reduce((sum,[x,y],i)=>{const [u,v]=points[(i+1)%points.length];return sum+x*v-u*y},0)
// The edge of a block on the plan, round where a street turns the corner.
function edge(b){
 const w=b.options.lengthMm/2,h=b.options.walkWidthMm/2,sides=ring([-w,-h,w,h])
 if(b.mask?.round){
  const points=root.AtlasBendWalks.clip(sides,b.mask.round).map(p=>world(b,p))
  return size(points)<0?points.reverse():points
 }
 return (b.curves?.length?root.AtlasSideCorners.clip(sides,b.curves):sides).map(p=>world(b,p))
}
// Ground outside a bend is hollow towards the street. What stands on the street is in
// front of it or behind it as seen from the straight line between the ends of the curve.
function hull(b){
 if(!b.mask?.round)return root.AtlasConstraints.footprint(b)
 // Between two arms of a roundabout it is full, like a street corner.
 if(b.mask.round.full)return edge(b)
 const w=b.options.lengthMm/2,h=b.options.walkWidthMm/2
 return edge(b).filter(p=>{const [x,y]=local(b,p);return same(Math.abs(x),w)||same(Math.abs(y),h)})
}
// Its walls on the plan, in the direction of that edge, with the height of their foot.
function faces(b){
 const w=b.options.lengthMm/2,h=b.options.walkWidthMm/2,points=b.outline.map(p=>local(b,p))
 return points.flatMap((p,i)=>{
  const q=points[(i+1)%points.length],k=[h,w].findIndex((n,k)=>same(p[1-k],q[1-k])&&same(Math.abs(p[1-k]),n))
  if(k<0)return [{a:world(b,p),b:world(b,q),low:b.mask?.round?.low||0}]
  const at=n=>world(b,k?[p[0],n]:[n,p[1]]),lo=Math.min(p[k],q[k]),hi=Math.max(p[k],q[k])
  return b.contacts.filter(c=>c.axis===(k?'x':'y')&&c.sign===Math.sign(p[1-k])).flatMap(c=>{
   const ends=[Math.max(lo,c.from),Math.min(hi,c.to)]
   if(ends[1]-ends[0]<=EPS)return []
   const [from,to]=p[k]<q[k]?ends:ends.reverse()
   return [{a:at(from),b:at(to),low:c.baseZ}]
  })
 })
}
const holds=(b,p)=>{
 const [x,y]=local(b,p)
 return Math.abs(x)<=b.options.lengthMm/2&&Math.abs(y)<=b.options.walkWidthMm/2&&(!b.mask?.round||root.AtlasBendWalks.outside([x,y],[b.mask.round]))
}
// Light and shadow on the top of a block end at its edge. Under the next block of
// the same lot they run on a little, as the ground does in slabs.js. On a terrain
// the edge leans as the block does.
function clip(b,view,project,html){
 const d=root.AtlasBearing.camera(view),w=b.options.lengthMm/2,h=b.options.walkWidthMm/2,rings=[b.outline]
 for(const {axis,sign,from,to} of b.mask?.shared||[]){
  const along=axis==='y',at=(u,n)=>world(b,along?[u,sign*(h+n)]:[sign*(w+n),u])
  const [x,y]=rot(along?[0,sign]:[sign,0],turn(b))
  if(x*d[0]+y*d[1]>EPS/1000)rings.push([at(from,-40),at(to,-40),at(to,40),at(from,40)])
 }
 const path=rings.map(r=>{
  const points=r.map(([x,y])=>project([x,y,b.top],view).map(Math.round))
  return 'M'+(size(points)<0?points.reverse():points).map(p=>p.join(' ')).join('L')+'Z'
 }).join('')
 const id='top-'+b.instanceId.replaceAll('/','.'),lean=b.trans?.match(/^matrix[^)]*\)/)
 return '<clipPath id="'+id+'"><path '+(lean?'transform="'+lean[0]+'" ':'')+'d="'+path+'"/></clipPath><g clip-path="url(#'+id+')">'+html+'</g>'
}
// How far along the way from `a` to `b` the ground `ring` begins. 0 is inside.
function enters(points,a,b){
 let from=0,to=1
 for(let i=0;i<points.length;i++){
  const [x,y]=points[i],[u,v]=points[(i+1)%points.length],nx=v-y,ny=x-u
  const p=(a[0]-x)*nx+(a[1]-y)*ny,q=(b[0]-x)*nx+(b[1]-y)*ny
  if(p>0&&q>0)return null
  if(p>0)from=Math.max(from,p/(p-q))
  else if(q>0)to=Math.min(to,p/(p-q))
 }
 return from<=to?from:null
}
// The same for ground that is hollow on one side: the first of its edges on the way.
function meets(points,a,b){
 let first=null,inside=false
 for(let i=0;i<points.length;i++){
  const [x,y]=points[i],[u,v]=points[(i+1)%points.length]
  if(y>a[1]!==v>a[1]&&a[0]<(u-x)*(a[1]-y)/(v-y)+x)inside=!inside
  const dx=b[0]-a[0],dy=b[1]-a[1],n=dx*(v-y)-dy*(u-x)
  if(!n)continue
  const t=((x-a[0])*(v-y)-(y-a[1])*(u-x))/n,s=((x-a[0])*dy-(y-a[1])*dx)/n
  if(t>=0&&t<=1&&s>=0&&s<=1&&!(t>=first&&first!==null))first=t
 }
 return inside?0:first
}
// What the hand points at when there are raised lots: a top, or a wall. `at` is the
// place it has at a height and `level` tells the height of the ground at a place.
// The upper half of a wall means the edge above it, the lower half its foot, and
// `z` is the height that was really pressed.
function under(plan,at,level){
 let best=null
 for(const b of [...plan.values()].flat()){
  const base=b.position[2]||0,top=base+b.options.walkHeightMm,near=at(top),far=at(base),t=(b.mask?.round?meets:enters)(edge(b),near,far)
  if(t!=null&&!(top-(top-base)*t<=best?.h))best={top,near,far,t,h:top-(top-base)*t}
 }
 if(!best)return null
 const {top,near,far,t,h}=best
 if(!t)return {z:top,point:[near[0],near[1],top]}
 const way=[0,1].map(i=>far[i]-near[i]),length=Math.hypot(...way)
 const beside=mm=>way.map((n,i)=>Math.round(near[i]+n*t+n/length*mm)),foot=beside(-BESIDE),floor=level([...foot,0])
 return {wall:true,z:h,point:h>(top+floor)/2?[...beside(BESIDE),top]:[...foot,floor]}
}
// The rectangles of a block. Hollow ground is a flight of narrow ones.
function steps(b){
 if(!b.mask?.round)return [around(edge(b))]
 const {x,y,sx,sy,a,b:n,line}=b.bend,[l,t,r,d]=b.box
 return Array.from({length:8},(_,i)=>{
  const lo=l+(r-l)*i/8,hi=l+(r-l)*(i+1)/8,mid=((lo+hi)/2-x)*sx/a,v=y+sy*(line?root.AtlasBendWalks.across(line,mid*a):n*Math.sqrt(Math.max(0,1-mid*mid)))
  return sy>0?[lo,Math.max(t,v),hi,d]:[lo,t,hi,Math.min(d,v)]
 }).filter(b=>b[3]-b[1]>EPS)
}
// What is not level with the ground at height z, within a rectangle: around the
// top of a raised lot everything else, and down below the lots that rise from it.
// Without a height, the same for every level there is.
function cliffs(plan,box,z){
 const all=[...plan.values()].flat().flatMap(b=>steps(b).map(box=>({top:(b.position[2]||0)+b.options.walkHeightMm,box,footing:b.footing}))).filter(b=>touch(b.box,box))
 const at=z=>{
  const top=Math.max(...all.map(b=>b.top).filter(n=>n<=z+LEVEL))
  return top>-Infinity?root.AtlasPlots.carve(box,all.filter(b=>same(b.top,top)&&!b.footing).map(b=>b.box)):all.filter(b=>b.top>z+LEVEL).map(b=>b.box)
 }
 return z==null?[0,...new Set(all.map(b=>b.top))].map(at):at(z)
}
// The blocks whose top is level with what stands on one of them, near a place.
const level=(blocks,p,box)=>p.on?blocks.filter(b=>Math.abs(b.top-p.on.top)<=EPS&&overlaps(b.box,box)):[]
// The drawing order with raised lots in it. The ground at the foot comes first, as
// ever, and all other things keep their order around the blocks.
function order(list,view,find){
 const blocks=list.filter(p=>p.raised)
 if(!blocks.length)return list
 const d=root.AtlasBearing.camera(view)
 for(const b of blocks){
  b.lifted=true
  b.foot={ring:hull(b),z:b.position[2]||0}
  b.top=b.foot.z+b.options.walkHeightMm
  b.outline=edge(b)
 }
 const flats=[],units=[],loads=new Map(blocks.map(b=>[b,[]]))
 const rests=(p,b)=>p.foot.z>=b.top-LEVEL&&side(b.foot.ring,p.foot.ring,d).deep>EPS
 const load=(p,under)=>{
  const item={p,count:under.length}
  p.lifted=true
  for(const b of under)loads.get(b).push(item)
 }
 // A lawn is put on the ground of a house after that.
 const last=list.filter(p=>p.ground===LAWN)
 for(const p of last.length?list.filter(p=>p.ground!==LAWN).concat(last):list)if(!p.raised){
  if(p.ground<5){
   const high=(p.position?.[2]||0)>KERB&&p.options
   if(high)p.foot=foot(p,find)
   const under=high?blocks.filter(b=>overlaps(b.box,p.box)&&rests(p,b)):[]
   if(under.length)load(p,under)
   else flats.push(p)
   continue
  }
  p.foot=foot(p,find)
  units.push(p)
  if(!p.paved)continue
  // The grounds of a compound and a forecourt lie on their lot, below everybody's shadow.
  const under=blocks.filter(b=>overlaps(b.box,p.box)&&rests(p,b))
  if(under.length){
   p.courtyard=true
   load({...paving(p),paved:false},under)
  }
 }
 return flats.concat(weave(units,blocks,d,loads))
}
// Every block follows what is behind it and goes before what stands on it or in
// front of it. Rectangles that do not overlap never hide each other in a circle,
// so there always is such an order. Seen from `d`, the units come from back to front.
function weave(units,blocks,d,loads=new Map()){
 const first=units.length
 units=units.concat(blocks)
 // What has to be drawn before each of them, and the ground that each stands on.
 const before=units.map(()=>[]),ground=units.map(()=>[])
 const find=root.AtlasBearing.finder(units)
 for(let n=0;n<blocks.length;n++){
  const b=blocks[n],i=first+n
  for(const k of find(b.box)){
   if(k>=i)break
   const p=units[k]
   const {front,deep}=side(b.foot.ring,p.foot.ring,d)
   // Two blocks that meet by a sliver, as below a house, lie beside each other.
   const over=p.raised?deep>LEVEL+EPS&&p.top>=b.top:deep>EPS&&p.foot.z>=b.top-LEVEL
   if(over&&!p.raised&&(!p.on||b.top>p.on.top||b.top===p.on.top&&holds(b,p.position)))p.on=b
   // Standing on it, or over it as a wire does.
   if(over)ground[k].push(i)
   else if(front>0||!front&&!p.raised)before[k].push(i)
   else if(front<0||deep>EPS)before[i].push(k)
  }
 }
 let state,out,next,circle
 // Whether something that is being drawn right now has to come before unit k.
 function waits(k){
  const seen=new Set([k]),open=[k]
  while(open.length){
   const n=open.pop()
   for(const j of ground[n].concat(before[n])){
    if(state[j]===1)return true
    if(!state[j]&&!seen.has(j)){seen.add(j);open.push(j)}
   }
  }
  return false
 }
 function visit(i,strict){
  state[i]=1
  for(const j of ground[i])if(!state[j])visit(j,strict)
   else if(state[j]===1)circle=true
  for(const j of before[i])if(!state[j]&&!(strict&&waits(j)))visit(j,strict)
  // Drawn earlier than usual, it still follows its neighbours in the drawing.
  if(i<first)for(let k=next;k<i;k++)if(!state[k]&&overlaps(units[k].box,units[i].box)&&!waits(k))visit(k,strict)
  state[i]=2
  out.push(units[i])
  for(const item of loads.get(units[i])||[])if(!--item.left)out.push(item.p)
 }
 // Something long can stand on two blocks, with a third one between them and the
 // eye. Then it follows its own ground, whatever is beside it.
 const draw=strict=>{
  state=new Uint8Array(units.length);out=[];circle=false
  for(const items of loads.values())for(const item of items)item.left=item.count
  for(next=0;next<units.length;next++)if(!state[next])visit(next,strict)
  return out
 }
 draw(false)
 return circle?draw(true):out
}
root.AtlasTerraces={LAWN,paving,plan,order,weave,foot,faces,clip,level,under,cliffs,rects}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasTerraces
})(globalThis)
