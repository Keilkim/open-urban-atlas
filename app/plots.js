// A lot remembers the ground that was drawn. What is seen, outlined and counted
// is the part that no street, sidewalk or junction takes. So a street through a
// lot cuts it, and the lot closes again when the street moves on. Where lots
// share ground only one of them is seen, so ground never lies on ground.
(function(root){
'use strict'
const PAVING='sidewalk.paving',ROAD='road.straight',HUB='road.intersection.four_way'
// A strip of a lot narrower than this behind a street is a leftover, not ground.
const EPS=1,SLIVER=1000,BANK=3000,GRID=3000,LOTS=1e6,FLAT=200
const isLot=o=>o.code===PAVING&&o.options?.site===true
const height=o=>o.options.walkHeightMm??150
const area=b=>Math.max(0,b[2]-b[0])*Math.max(0,b[3]-b[1])
const inner=(a,b)=>[Math.max(a[0],b[0]),Math.max(a[1],b[1]),Math.min(a[2],b[2]),Math.min(a[3],b[3])]
const common=(a,b)=>area(inner(a,b))
const meet=(a,b)=>Math.min(a[2],b[2])-Math.max(a[0],b[0])>EPS&&Math.min(a[3],b[3])-Math.max(a[1],b[1])>EPS

// Cut the holes out of a rectangle. A hole across its full width or depth
// leaves two clean parts, anything else up to four.
function carve(box,holes){
 let parts=[box]
 for(const h of holes)parts=parts.flatMap(b=>{
  if(!meet(b,h))return [b]
  const u=h[0]<=b[0]+EPS&&h[2]>=b[2]-EPS?1:0,v=1-u,out=[]
  const lo=Math.max(b[u],h[u]),hi=Math.min(b[u+2],h[u+2])
  const cut=(a,z,c,d)=>{if(z-a>EPS&&d-c>EPS)out.push(u?[c,a,d,z]:[a,c,z,d])}
  cut(b[u],lo,b[v],b[v+2])
  cut(hi,b[u+2],b[v],b[v+2])
  cut(lo,hi,b[v],h[v])
  cut(lo,hi,h[v+2],b[v+2])
  return out
 })
 return parts
}
// A rectangle cut along every one of these lines that crosses it.
function slice(box,lines){
 let parts=[box]
 for(const i of [0,1])for(const at of lines[i])if(at>box[i]+EPS&&at<box[i+2]-EPS)parts=parts.flatMap(b=>{
  if(at<=b[i]+EPS||at>=b[i+2]-EPS)return [b]
  const lo=[...b],hi=[...b]
  lo[i+2]=hi[i]=at
  return [lo,hi]
 })
 return parts
}
// The rectangles that an object takes from a lot below it.
function takes(o){
 const rules=root.AtlasConstraints,sets=root.AtlasSetFit,b=rules.bounds(o)
 if(o.code!==HUB)return sets?.is(o.code)?sets.boxes(o):[b]
 // The square of a junction also holds private ground in its corners.
 const [x,y]=o.position,h=(o.options.roadWidthMm||7200)/2+BANK
 return [[b[0],y-h,b[2],y+h],[x-h,b[1],x+h,b[3]]]
}
const covers=o=>o.code===PAVING?!o.options?.site:o.code===ROAD||o.code===HUB||!!root.AtlasSetFit?.is(o.code)||
 ['sidewalk.driveway','sidewalk.corner_cut','road.alley','water.stream'].includes(o.code)
// Every lot as the pieces that are left of it. The strips it is stored in do not
// show, so a lot looks the same whether it is whole, cut or grown together. Where
// streets turn or meet, `bends` and `corners` say how round their kerbs are, and
// `rims` where the sidewalk of a roundabout ends, for the walls of raised lots.
function split(objects,{bends=[],corners=[],rims=[]}={}){
 const plan=new Map(),lots=objects.filter(o=>isLot(o)&&!o.options.mapAngleDeg)
 plan.by=new Map()
 if(!lots.length)return plan
 const rules=root.AtlasConstraints,groups=new Map()
 const rows=objects.filter(o=>(covers(o)||rules.isMountain(o))&&!o.options?.mapAngleDeg).flatMap(o=>takes(o).map(b=>({b,z:o.position[2]||0,id:o.instanceId})))
 // Of two lots on the same ground the higher one is seen, then the later one.
 const all=lots.map((o,i)=>({o,b:rules.bounds(o),z:o.position[2]||0,rank:height(o)*LOTS+i}))
 const order=all.slice().sort((p,q)=>p.b[0]-q.b[0])
 for(const [i,p] of order.entries()){
  p.above??=[]
  for(let k=i+1;k<order.length&&order[k].b[0]<p.b[2]-EPS;k++){
   const q=order[k]
   if(Math.abs(p.z-q.z)>10||!meet(p.b,q.b))continue
   if(p.rank<q.rank)p.above.push(q.b)
   else (q.above??=[]).push(p.b)
  }
 }
 for(const p of all){
  const {o,b,z,above}=p,key=p.key=[o.options.pavingGroup||o.instanceId,z].join('/')
  const holes=rows.filter(r=>Math.abs(r.z-z)<=10&&meet(r.b,b))
  if(holes.length)plan.by.set(o.instanceId,[...new Set(holes.map(r=>r.id))])
  const round=height(o)>FLAT?rims.filter(c=>Math.abs(c.z-z)<=10&&meet(c.box,b)):[]
  p.cut=holes.length+above.length+round.length>0
  p.holes=holes.map(r=>r.b).concat(round.map(c=>c.box),above)
  p.left=p.cut?carve(b,p.holes):[b]
  for(const c of round)for(const box of carve(inner(c.box,b),holes.filter(r=>r.id!==c.id).map(r=>r.b).concat(above))){
   const bend=root.AtlasBendWalks.stretch(box,c)
   if(bend)(p.turns??=[]).push({box,turn:true,...(bend.to>bend.from?{bend:{...c,...bend}}:{})})
  }
  if(!groups.has(key))groups.set(key,[])
  groups.get(key).push(p)
 }
 if(bends.length)turns(all,rows,bends,true)
 for(const group of groups.values()){
  const cut=group.some(p=>p.cut),before=group.map(p=>p.b)
  // A piece can be broad ground at one end and run out into a narrow tongue
  // beside a hole. Only the tongue goes, and then what hung on to nothing else.
  if(cut){
   const lines=[0,1].map(i=>[...new Set(before.concat(...group.map(p=>p.holes)).flatMap(b=>[b[i],b[i+2]]))])
   for(let more=true;more;){
    const now=group.flatMap(ground)
    const wide=b=>[0,1].every(i=>span(b,now,i)>=SLIVER||span(b,before,i)<SLIVER)
    more=false
    for(const p of group)if(p.cut)p.left=p.left.flatMap(b=>{
     const parts=slice(b,lines),good=parts.filter(wide)
     if(good.length===parts.length)return [b]
     more=true
     return good
    })
   }
  }
 }
 if(bends.length||rims.length)turns(all,rows,bends)
 for(const group of groups.values()){
  // One grid for the whole lot, where its first strip has it.
  const pieces=lay(group.flatMap(({o,left,turns=[]})=>left.map(box=>({o,box})).concat(turns.map(t=>({o,...t}))).map((p,index)=>({...p,index}))),group[0].b.slice(0,2))
  const seen=corners.length?pieces.filter(p=>rounded(p,corners)):pieces
  for(const {o} of group)plan.set(o.instanceId,seen.filter(p=>p.owner===o.instanceId))
 }
 return plan
}
const ground=p=>p.left.concat((p.turns||[]).map(t=>t.box))
// The ground of the lots between the round kerb outside a bend and the square ends of
// its streets. A lot has it where it runs on below the street, its `own`. Lots, or a
// lot and a walk, that lie along both streets share the rest, as two walks do.
function turns(all,rows,bends,own=false){
 const {beside,box:reach,plots:parts,stretch,LEAST}=root.AtlasBendWalks
 for(const c of bends){
  // Only what lies at the bend matters, however large the drawing is.
  const [l,t,r,b]=reach({...c,reach:[c.a,c.b]}),by=100,at=p=>Math.abs(p.z-c.z)<=10&&meet(p.b,[l-by,t-by,r+by,b+by])
  const near=all.filter(at),taken=rows.filter(r=>at(r)&&!c.ids.includes(r.id)).map(r=>r.b)
  if(c.paved)taken.push(reach({...c,reach:c.paved.reach}))
  const give=(p,ground,holes,more)=>{
   for(const part of parts(c))if(meet(part,ground))for(const box of carve(inner(part,ground),holes)){
    const bend=stretch(box,c)
    if(bend)(p.turns??=[]).push({box,turn:true,...(bend.to>bend.from?{bend:{...c,...bend}}:{}),...more})
   }
  }
  if(own){for(const p of near)give(p,p.b,taken.concat(p.above));continue}
  const strips=near.flatMap(p=>p.left.map(box=>({p,box,z:c.z}))).concat((c.walks||[]).map(w=>({box:w.box,z:c.z})))
  const sides=[beside(c,1,strips),beside(c,0,strips)],hosts=sides.flatMap(s=>s.near).filter(r=>r.w.p)
  if(!hosts.length||sides.some(s=>s.end<LEAST))continue
  const host=hosts.reduce((a,b)=>height(b.w.p.o)<height(a.w.p.o)||height(b.w.p.o)===height(a.w.p.o)&&b.to-b.from>a.to-a.from?b:a).w.p
  give(host,reach({...c,reach:sides.map(s=>s.end)}),taken.concat(near.flatMap(p=>(p.turns||[]).map(t=>t.box))),{added:true})
 }
 // A lot that only reaches a little way below the street has no use of the rest.
 if(!own)for(const p of all)if(p.turns){
  const now=all.filter(q=>q.key===p.key).flatMap(ground)
  p.turns=p.turns.filter(({box})=>[0,1].every(i=>span(box,now,i)>=SLIVER))
 }
}
// Where a street turns into another one, the round corner of the asphalt takes a
// piece of the ground behind the kerb. False if nothing is left of it.
function rounded(p,corners){
 const S=root.AtlasSideCorners,w=p.options.lengthMm/2,h=p.options.walkWidthMm/2
 const near=corners.filter(({x,y,sx,sy,r})=>meet(p.box,[Math.min(x,x+sx*r),Math.min(y,y+sy*r),Math.max(x,x+sx*r),Math.max(y,y+sy*r)]))
 const arcs=near.length?S.local({...p,options:{...p.options,site:false}},near):[]
 if(!arcs.length)return true
 p.curves=arcs
 return S.fragments([[-w,-h],[w,-h],[w,h],[-w,h]],null,arcs).some(part=>part.length>2)
}
// The lots that ground shares with others, the one with the most of it first. It
// becomes part of that one, and of all others that look the same.
function hosts(boxes,objects,z=0){
 const rules=root.AtlasConstraints,rooms=new Map()
 for(const o of objects)if(isLot(o)&&!o.options.mapAngleDeg&&Math.abs((o.position[2]||0)-z)<=10){
  const b=rules.bounds(o),size=boxes.reduce((n,q)=>n+(meet(q,b)?common(q,b):0),0)
  if(!size)continue
  const key=o.options.pavingGroup||o.instanceId,room=rooms.get(key)||{o,size:0}
  room.size+=size
  rooms.set(key,room)
 }
 const list=[...rooms.values()].sort((a,b)=>b.size-a.size).map(r=>r.o)
 return list.filter(o=>look(o)===look(list[0]))
}
const look=o=>JSON.stringify([height(o),o.ink||null])
// The objects with these lots as one. `added` are new or moved strips that take
// on the look of the first lot. Nothing that is passed in changes.
function unite(objects,added,lots,group){
 const [first]=lots,keys=new Set(lots.map(o=>o.options.pavingGroup).filter(Boolean)),ids=new Set(lots.map(o=>o.instanceId))
 const moved=new Set(added.map(o=>o.instanceId)),{walkHeightMm}=first.options
 return objects.map(o=>{
  if(moved.has(o.instanceId)){
   const {ink:_,...rest}=o,options={...o.options,pavingGroup:group}
   if(walkHeightMm===undefined)delete options.walkHeightMm
   else options.walkHeightMm=walkHeightMm
   return {...rest,...(first.ink?{ink:{...first.ink}}:{}),options}
  }
  return isLot(o)&&(ids.has(o.instanceId)||keys.has(o.options.pavingGroup))?{...o,options:{...o.options,pavingGroup:group}}:o
 })
}
// Whether a strip of paving ends at side k. The joint to the next strip of its
// kind is no end, and nothing lines up with it.
function ends({o,b},rows,k){
 const j=1-k%2
 return o.code!==PAVING||!rows.some(q=>q.o!==o&&q.o.code===PAVING&&isLot(q.o)===isLot(o)&&
  Math.abs(q.b[(k+2)%4]-b[k])<=EPS&&Math.min(q.b[j+2],b[j+2])-Math.max(q.b[j],b[j])>EPS)
}
// How far the ground runs on along axis i through the middle of a rectangle.
function span(box,all,i){
 const j=1-i,mid=(box[j]+box[j+2])/2
 let [lo,hi]=[box[i],box[i+2]]
 const row=all.filter(b=>b[j]<mid&&b[j+2]>mid)
 for(let found=true;found;){
  found=false
  for(const b of row)if(b[i]<=hi+EPS&&b[i+2]>=lo-EPS&&(b[i]<lo||b[i+2]>hi)){
   lo=Math.min(lo,b[i]);hi=Math.max(hi,b[i+2]);found=true
  }
 }
 return hi-lo
}
// The pieces of cut ground that are too narrow to be more than a leftover.
function slivers(tiles,ids){
 const {bounds}=root.AtlasConstraints,all=tiles.map(bounds)
 return tiles.filter((o,i)=>ids.has(o.instanceId)&&[0,1].some(u=>span(all[i],all,u)<SLIVER))
}
const local=(o,[x,y])=>root.Recipes.rot([x-o.position[0],y-o.position[1]],(360-o.rotation)%360)
// Drawn like a strip of a free size, with the joints of the whole lot.
function piece(o,box,index,x,y){
 const u=o.rotation%180?1:0,{repeat:_,...options}=o.options
 const part={...o,instanceId:o.instanceId+'/'+index,owner:o.instanceId,box,
  position:[(box[0]+box[2])/2,(box[1]+box[3])/2,o.position[2]],
  options:{...options,lengthMm:box[u+2]-box[u],walkWidthMm:box[3-u]-box[1-u]}}
 const lines=[0,1].map(i=>{
  const from=i?y:x,out=[]
  for(let n=from+GRID*Math.ceil((box[i]+EPS-from)/GRID);n<box[i+2]-EPS;n+=GRID)out.push(n)
  return out
 })
 part.grain={u:lines[u].map(n=>local(part,u?[part.position[0],n]:[n,part.position[1]])[0]),
  v:lines[1-u].map(n=>local(part,u?[n,part.position[1]]:[part.position[0],n])[1])}
 return part
}
// Pieces of one lot with the joints of the whole, which know where they touch.
function lay(rows,grid){
 const pieces=rows.map(({o,box,index,turn,bend,added})=>({...piece(o,box,index,...grid),grid,...(turn?{turn,bend,added}:{})})),near=facing(pieces.map(p=>p.box))
 for(const [i,p] of pieces.entries())p.mask={shared:shared(p,near(i),grid),...(p.bend?{round:root.AtlasBendWalks.local(p.bend,p)}:{})}
 return pieces
}
// Where a piece touches others of its lot there is no border, at most a joint.
const shared=(part,runs,grid)=>runs.map(({points,side})=>{
 const at=(part.box[side]-grid[side%2])/GRID
 const [p,q]=points.map(n=>local(part,n)),along=Math.abs(p[0]-q[0])>Math.abs(p[1]-q[1])
 const [i,j]=along?[1,0]:[0,1]
 return {axis:along?'y':'x',sign:Math.sign(p[i]),from:Math.min(p[j],q[j]),to:Math.max(p[j],q[j]),draw:side>1&&Math.abs(at-Math.round(at))*GRID<=EPS}
})
// For each rectangle the stretches of its sides that lie against another one.
function facing(boxes){
 const sides=[0,1,2,3].map(()=>new Map())
 for(const [n,b] of boxes.entries())for(const k of [0,1,2,3]){
  const at=Math.round(b[k])
  if(!sides[k].has(at))sides[k].set(at,[])
  sides[k].get(at).push(n)
 }
 return n=>{
  const b=boxes[n],out=[]
  for(const i of [0,1])for(const k of [i,i+2]){
   const j=1-i,at=b[k],other=sides[k===i?i+2:i]
   for(const step of [-1,0,1])for(const m of other.get(Math.round(at)+step)||[]){
    const c=boxes[m],lo=Math.max(b[j],c[j]),hi=Math.min(b[j+2],c[j+2])
    if(m!==n&&hi-lo>EPS)out.push({side:k,lo,hi,points:i?[[lo,at],[hi,at]]:[[at,lo],[at,hi]]})
   }
  }
  return out
 }
}
// The border of ground made of rectangles that do not overlap: side k of a
// rectangle, as in its four numbers, where no other rectangle lies against it.
function borders(boxes){
 const near=facing(boxes)
 return boxes.flatMap((b,n)=>{
  const inner=near(n)
  return [0,1,2,3].flatMap(k=>{
   let runs=[[b[1-k%2],b[3-k%2]]]
   for(const s of inner)if(s.side===k)
    runs=runs.flatMap(([lo,hi])=>s.lo>=hi-EPS||s.hi<=lo+EPS?[[lo,hi]]:[[lo,s.lo],[s.hi,hi]].filter(([a,z])=>z-a>EPS))
   return runs.map(([lo,hi])=>({k,n,at:b[k],lo,hi}))
  })
 })
}
// What is seen of tiles as rings on the plan, and the lines around all of them.
// Beside a round kerb both are as round as the kerb.
function trace(tiles){
 const boxes=tiles.map(o=>o.box||root.AtlasConstraints.bounds(o)),on=(b,p,q)=>[0,1,2,3].some(k=>Math.abs(p[k%2]-b[k])<=EPS&&Math.abs(q[k%2]-b[k])<=EPS)
 const cut=(o,points)=>{
  const {curves=[],mask}=o,own=points.map(p=>local(o,p).slice(0,2))
  const left=root.AtlasSideCorners.clip(mask?.round?root.AtlasBendWalks.clip(own,mask.round):own,curves)
  return left.map(p=>root.Recipes.rot(p,o.rotation).slice(0,2).map((n,i)=>n+o.position[i]))
 }
 const bent=tiles.map(o=>!!(o.curves?.length||o.mask?.round))
 const rings=boxes.map(([l,t,r,b],n)=>{const ring=[[l,t],[r,t],[r,b],[l,b]];return bent[n]?cut(tiles[n],ring):ring})
 const lines=borders(boxes).map(({k,n,at,lo,hi})=>{const line=k%2?[[lo,at],[hi,at]]:[[at,lo],[at,hi]];return bent[n]?cut(tiles[n],line):line})
 for(const [n,ring] of rings.entries())if(bent[n])for(const [i,p] of ring.entries()){
  const q=ring[(i+1)%ring.length]
  if(!on(boxes[n],p,q))lines.push([p,q])
 }
 return {rings:rings.filter(r=>r.length>2),lines:lines.filter(l=>l.length>1)}
}
root.AtlasPlots={SLIVER,split,lay,carve,borders,trace,area,meet,isLot,covers,takes,hosts,unite,ends,slivers}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasPlots
})(globalThis)
