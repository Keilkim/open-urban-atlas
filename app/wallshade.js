// Shadows on everything that stands: the walls and roofs of buildings and landmarks, the walls
// of raised lots and rivers, footbridges, mountains, vehicles, trees, people and furniture.
// Every solid that stands is a set of corners in space. Its shadow on a flat face is the outline of those corners, each
// carried along the light onto the plane of that face, and cut at the edges of the face.
// All of it is flat geometry: no masks, so that it stays sharp and can be exported.
globalThis.AtlasWallShade=(()=>{
'use strict'
const iso=.8660254,tau=Math.PI*2
const round=Array.from({length:10},(_,i)=>[Math.cos(i*tau/10),Math.sin(i*tau/10)])
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
// The outline round points, always the same way round.
function hull(points){
 const list=points.slice().sort((p,q)=>p[0]-q[0]||p[1]-q[1]),half=list=>{
  const out=[]
  for(const q of list){
   while(out.length>1&&cross(out[out.length-2],out[out.length-1],q)<=0)out.pop()
   out.push(q)
  }
  out.pop()
  return out
 }
 if(list.length<3)return []
 return half(list).concat(half(list.reverse()))
}
// The part of a convex shape on one side of the line from a to b.
function side(shape,a,b,keep){
 const out=[]
 for(let i=0;i<shape.length;i++){
  const p=shape[i],q=shape[(i+1)%shape.length],s=cross(a,b,p)*keep,t=cross(a,b,q)*keep
  if(s>=0)out.push(p)
  if(s>0&&t<0||s<0&&t>0){const k=s/(s-t);out.push([p[0]+(q[0]-p[0])*k,p[1]+(q[1]-p[1])*k])}
 }
 return out
}
const area=s=>{let sum=0;for(let i=0,j=s.length-1;i<s.length;j=i++)sum+=s[j][0]*s[i][1]-s[j][1]*s[i][0];return sum/2}
const real=s=>s.length>2&&area(s)>400
function common(shape,other){
 for(let i=0;i<other.length&&shape.length>2;i++)shape=side(shape,other[i],other[(i+1)%other.length],1)
 return shape
}
const extent=s=>{
 let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity
 for(const [x,y] of s){if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>b)b=y}
 return [l,t,r,b]
}
const apart=(p,q)=>p[2]<=q[0]||q[2]<=p[0]||p[3]<=q[1]||q[3]<=p[1]
// What is left of a convex shape beside another one, in convex pieces.
function beside(shape,other){
 if(apart(extent(shape),extent(other))||!real(common(shape,other)))return [shape]
 const pieces=[]
 for(let i=0;i<other.length;i++){
  const a=other[i],b=other[(i+1)%other.length],out=side(shape,a,b,-1)
  if(real(out))pieces.push(out)
  shape=side(shape,a,b,1)
  if(!real(shape))break
 }
 return pieces
}
const prism=(x,y,w,d,h,z=0)=>[z,h].flatMap(z=>[[x-w/2,y-d/2,z],[x+w/2,y-d/2,z],[x+w/2,y+d/2,z],[x-w/2,y+d/2,z]])
// The part of a face where a value given at its corners is above zero.
function above(at,values){
 return at.flatMap((q,i)=>{
  const j=(i+1)%at.length,a=values[i],b=values[j],m=a/(a-b)
  return [...a>0?[q]:[],...a>0!==b>0?[q.map((v,k)=>v+(at[j][k]-v)*m)]:[]]
 })
}
// The sides and the top of an upright box.
function boxFaces([a,b,c,d,A,B,C,D]){
 return [{at:[a,b,B,A],n:[0,-1,0]},{at:[b,c,C,B],n:[1,0,0]},{at:[c,d,D,C],n:[0,1,0]},{at:[d,a,A,D],n:[-1,0,0]},{at:[A,B,C,D],n:[0,0,1]}]
}
// An own drawing is one outline drawn out in depth. Upright cuts at its corners leave
// plain blocks, also below eaves and beside an open bay.
function drawn(o,toward){
 const ring=AtlasExtrude.faces(o).front.corners.map(([x,,z])=>[x,z]),deep=o.depthMm/2
 const cuts=[...new Set(ring.map(q=>Math.round(q[0])))].sort((a,b)=>a-b),list=[]
 // A traced curve has hundreds of corners. Its shadow needs a few.
 const step=Math.max(1,Math.ceil((cuts.length-1)/40)),at=cuts.filter((_,i)=>i%step===0||i===cuts.length-1)
 for(let i=1;i<at.length;i++){
  const l=at[i-1],r=at[i],mid=(l+r)/2,rows=[]
  if(r-l<20)continue
  ring.forEach((a,j)=>{
   const b=ring[(j+1)%ring.length]
   if((a[0]>mid)===(b[0]>mid))return
   const z=x=>a[1]+(b[1]-a[1])*Math.max(0,Math.min(1,(x-a[0])/(b[0]-a[0])))
   rows.push([z(l),z(r)])
  })
  rows.sort((p,q)=>p[0]+p[1]-q[0]-q[1])
  for(let j=1;j<rows.length;j+=2){
   const [p,q]=rows.slice(j-1,j+1),body=[p,q].flatMap(([a,b])=>[[l,-deep,a],[r,-deep,b],[r,deep,b],[l,deep,a]])
   const faces=boxFaces(body)
   faces[4].n=[q[0]-q[1],0,r-l]
   list.push({at:body,faces,x:mid})
  }
 }
 return toward[0]<0?list.reverse():list
}
// The buildings with a single drawing: the walls and roofs of art/more-city.js and art/construction.js.
function still(code,options,toward){
 const [w,d,h]=['widthMm','depthMm','heightMm'].map((key,i)=>options[key]||ATLAS.items[code].design.dimensions[i]),list=[]
 const box=(x,y,w,d,h,z=0)=>{const at=prism(x,y,w,d,h,z);list.push({at,faces:boxFaces(at)})}
 // Eaves reach over the walls. The two halves of the roof are as thin as a sheet.
 const gable=(w,d,W,D,eave,peak,top)=>{
  box(0,0,w,d,eave)
  list[0].faces.pop()
  const ends=[-1,1].map(s=>[[s*w/2,-d/2,eave],[s*w/2,d/2,eave],[s*w/2,0,peak]])
  list.push({at:ends.flat(),faces:ends.map((at,i)=>({at,n:[i?1:-1,0,0]}))})
  for(const s of toward[1]<0?[1,-1]:[-1,1]){
   const at=[[-W/2,0,top],[W/2,0,top],[W/2,s*D/2,eave],[-W/2,s*D/2,eave]]
   list.push({at,faces:[{at,n:[0,s*(top-eave),D/2]}]})
  }
 }
 if(code==='building.house'){
  const eave=2780+Math.round((h-4590)/2750)*2750
  gable(w-600,d-720,w,d,eave-20,eave+1734,h-76)
 }else if(code==='building.industrial')gable(w-660,d-700,w,d,h-2110,h-76,h-76)
 else if(code==='building.construction')box(0,0,w-120,d-120,300+3100*Math.round((h-1600)/3100))
 else if(code==='building.school'){
  const top=3300*Math.round((h-1200)/3300)
  const front=toward[1]<0?-1:1,stairs=s=>box(0,s*(d-519)/2,4800,201,top)
  stairs(-front)
  box(0,0,w-500,d-720,top)
  stairs(front)
  box(0,0,w,d,top+237,top)
  box(0,-85,4320,2950,top+1200,top+237)
 }else{
  const [b]=AtlasMounts.shell({code,options})||[]
  if(b)box(b.x,b.y,b.w,b.d,b.top)
 }
 return list
}
const stills=/^building\.(house|school|industrial|construction|commercial|villa|apartment|office|public)$/
// The solids of a building in its own coordinates, from far to near as they are drawn.
function solids(p,toward,model=null){
 if(model)return drawn({...model,...p.options},toward)
 if(globalThis.AtlasLandmarks?.has(p.code))return AtlasLandmarks.solids(p.code,toward)
 if(!p.options.buildingType)return still(p.code,p.options,toward)
 const B=globalThis.AtlasBuildings,Civic=globalThis.AtlasCivic,o=p.options,g=B.spec(o)
 if(!g)return []
 if(Civic?.has(g.type))return Civic.order(Civic.stands(g),toward[0],toward[1]).map(s=>{
  const faces=Civic.faces(s).map(q=>({at:q.points,n:q.normal}))
  return {at:[...new Map(faces.flatMap(q=>q.at).map(q=>[q.join(),q])).values()],faces}
 })
 const depth=q=>q.x*toward[0]+q.y*toward[1],list=[]
 const block=b=>{
  const top=B.height(o,b),low=g.type==='piloti'?g.base-240:0,body=prism(b.x,b.y,b.w,b.d,top,low)
  if(low){
   // Under a villa cars park between columns, mostly in the shade of the house.
   const {core,columns}=B.pillars(b,o),floor=prism(b.x,b.y,b.w,b.d,0).slice(0,4)
   list.push({at:floor,faces:[{at:floor,n:[0,0,1]}]})
   for(const q of [core,...columns].sort((a,b)=>depth(a)-depth(b))){
    const post=prism(q.x,q.y,q.w,q.d,low)
    list.push({at:post,faces:boxFaces(post).slice(0,4)})
   }
  }
  list.push({at:body,faces:boxFaces(body)})
  for(const q of B.roofFeatures(b,g.type).sort((a,b)=>depth(a)-depth(b))){
   const unit=prism(q.x,q.y,q.w,q.d,top+q.h,top)
   list.push({at:unit,faces:boxFaces(unit)})
  }
 }
 if(g.type!=='complex')block({x:0,y:0,w:g.w,d:g.d})
 else{
  // The gate and the trees between the houses hide a part of the walls behind them.
  const {blocks,gate,fixtures}=B.courtyard(o).plan,A=globalThis.AtlasAvenue
  const all=blocks.map(b=>({...b,house:true})).concat(gate?{...gate,gate:true}:[],fixtures.map((q,member)=>({...q,member})))
  const plain=(x,y,w,d,h,z)=>{const at=prism(x,y,w,d,h,z);list.push({at,faces:boxFaces(at),bright:true})}
  for(const q of all.sort((a,b)=>depth(a)-depth(b))){
   if(q.house)block(q)
   else if(q.gate){
    for(const s of toward[0]<0?[1,-1]:[-1,1])plain(q.x+s*1900,q.y,1100,1620,3800)
    plain(q.x+3640,q.y,2300,2030,2770);plain(q.x+900,q.y,8400,2320,4520,3800)
   }else{
    const [w,d,own]=ATLAS.items[q.code].design.dimensions,tree=A.isTree(q.code),h=tree&&q.heightMm||own,r=h*.27
    const form={member:q.member,code:q.code,x:q.x,y:q.y,rotation:q.rotation||0,k:h/own,w:w*h/own,d:d*h/own,tall:h}
    list.push({at:tree?ball(q.x,q.y,h-r,r,r,r):(q.rotation||0)%180?prism(q.x,q.y,d,w,h):prism(q.x,q.y,w,d,h),form})
   }
  }
 }
 return list
}
const ball=(x,y,z,rx,ry,rz)=>[-.72,0,.72].flatMap(k=>{
 const s=Math.sqrt(1-k*k)
 return round.map(([a,b])=>[x+rx*a*s,y+ry*b*s,z+rz*k])
}).concat([[x,y,z-rz],[x,y,z+rz]])
// From the coordinates of a thing to those of the scene.
function placed(rot,at,turn,k=1){
 const [a,b]=rot([k,0],turn),[c,d]=rot([0,k],turn)
 return ([x,y,z])=>[at[0]+a*x+c*y,at[1]+b*x+d*y,at[2]+z*k]
}
// A map outline may have wings. Its walls throw the shadow, and its middle does for the roof.
function walls(ring,low,high){
 const flat=hull(ring.map(q=>[q[0],q[1]]))
 if(Math.abs(area(flat))<Math.abs(area(ring.map(q=>[q[0],q[1]])))*1.06)return [[low,high].flatMap(z=>flat.map(([x,y])=>[x,y,z]))]
 return ring.map((a,i)=>{const b=ring[(i+1)%ring.length];return [[a[0],a[1],low],[b[0],b[1],low],[b[0],b[1],high],[a[0],a[1],high]]})
}
// The plan of a building, its size and the side from which it is seen give the same solids.
const known=new Map()
function kept(p,toward,model){
 const key=[p.code,JSON.stringify(p.options),toward.map(n=>n.toFixed(3)),model?JSON.stringify([model.profile,model.stretch,model.crossStretch,model.widthMm,model.heightMm,model.depthMm]):''].join()
 let list=known.get(key)
 if(!list){
  if(known.size>300)known.clear()
  known.set(key,list=solids(p,toward,model))
 }
 return list
}
// The faces of a convex part of a footbridge, from its corners and the ways they look.
const bodies=new WeakMap()
function body(solid,{kind,ends,y0,y1}){
 // Each part of a deck is drawn a little way into the next one, see overpass.js.
 const points=kind==='deck'?solid.points.map(([x,y,z])=>[x,y===y0&&!ends[0]?y-40:y===y1&&!ends[1]?y+40:y,z]):solid.points
 if(!bodies.has(solid))bodies.set(solid,solid.normals.flatMap(n=>[n,n.map(v=>-v)]).flatMap(n=>{
  const on=points.map(q=>q[0]*n[0]+q[1]*n[1]+q[2]*n[2]),most=Math.max(...on),at=points.filter((_,i)=>on[i]>most-1)
  return at.length>2?[{at,n}]:[]
 }))
 return bodies.get(solid)
}
// The ground of a piece of a mountain in flat triangles, as art/mountain.js draws it, and how
// far its trees and rocks reach on the screen: right, up, half width, half height, in radii.
const HILL='landscape.mountain',crowns=[[0,1.3,.94,.94],[0,.5,.92,.7],[0,1.2,.6,1.3],[0,1.55,.95,.95],[0,.3,1,.66]]
const hills=new WeakMap()
function hill(o){
 const look=AtlasMountains.look(o.joined,o)
 if(!hills.has(look)){
  const {plate:[l,t,r,b],hill,off=[],trees}=look,n=Math.round(Math.sqrt(hill.length))-1,faces=[]
  const at=(i,j)=>{const [u,v]=off[j*(n+1)+i]||[0,0];return [l+(r-l)*i/n+u,t+(b-t)*j/n+v,Math.max(0,hill[j*(n+1)+i])]}
  for(let i=0;i<n;i++)for(let j=0;j<n;j++){
   const c=[at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1)]
   if(c.every(q=>q[2]<=0))continue
   const split=Math.abs(c[0][2]-c[2][2])<=Math.abs(c[1][2]-c[3][2])?[[0,1,2],[0,2,3]]:[[0,1,3],[1,2,3]]
   for(const ring of split){
    const [p,q,s]=ring.map(k=>c[k]),u=q.map((v,k)=>v-p[k]),w=s.map((v,k)=>v-p[k])
    faces.push({at:[p,q,s],n:[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]]})
   }
  }
  hills.set(look,{faces,trees:trees.map(([x,y,z,r,kind,,seed])=>({at:[x,y,z],r,form:crowns[kind===2?4:kind===1?seed%5<2&&r>900?3:2:r<900?1:0]}))})
 }
 return hills.get(look)
}
const landmark=p=>!!globalThis.AtlasLandmarks?.has(p.code)
// What a thing is for the light. Its walls and roofs are known (faces), or only its outline (cover).
function sort(p,model){
 if(p.raised)return 'lot'
 if(p.mapIndex!=null)return 'other'
 if(p.solid)return p.art.kind==='rail'?'rail':'part'
 if((p.uncut||p).ground<5)return 'flat'
 if(model)return model.kind==='space'?'flat':'house'
 if(p.options?.buildingType||stills.test(p.code)||landmark(p))return 'house'
 if(p.code===HILL)return 'hill'
 return p.code==='landscape.grass'?'flat':p.code===globalThis.AtlasMounts?.wire?'wire':'small'
}
// Looked at from the sun, a solid is a flat outline. That and its extent stay while the light does.
let stock=new Map(),light=''
const centre=at=>[0,1,2].map(i=>at.reduce((sum,q)=>sum+q[i],0)/at.length)
// Everything that stands, with its solids in the scene. Things that nobody touched are taken over
// from the last time.
function things(list,variant,terrain,drawings,toward,lit){
 const {AtlasBearing:{rot,angle},AtlasSunCast:S,AtlasMounts:M}=globalThis,all=new Map(),fresh=[]
 const hosts=new Map(list.map(p=>[p.instanceId,p]))
 for(const p of list){
  if(p.above||p.opening||p.bed||all.has(p.instanceId))continue
  const model=drawings?.[p.code]||null,kind=sort(p,model)
  if(kind==='flat')continue
  const turn=angle(p),end=kind==='wire'&&hosts.get(p.options.mount?.end)
  const mark=[p.code,kind,p.position,turn,p.terrainZ||0,kind==='lot'?[p.top,p.outline,p.contacts?.map(c=>c.baseZ)]:kind==='part'||kind==='rail'?p.instanceId+JSON.stringify(p.options):
   JSON.stringify(p.options)+variant(p)+(p.shape?p.shape.points:''),end?end.position:'',model?JSON.stringify([model.profile,model.stretch,model.crossStretch,model.widthMm,model.heightMm,model.depthMm]):'',terrain?1:''].join('|')
  const way=kind==='house'?rot([1,1],toward-turn):null,seen=way?way.map(n=>n.toFixed(3)).join():''
  const old=stock.get(p.instanceId)
  if(old?.mark===mark&&old.seen===seen&&old.terrain===terrain){all.set(p.instanceId,Object.assign(old,{p}));continue}
  const at=[p.position[0],p.position[1],p.position[2]+(p.terrainZ||0)]
  const t={id:p.instanceId,p,kind,mark,seen,terrain,turn,at,solids:[]}
  all.set(p.instanceId,t)
  if(kind==='house'||kind==='part'){
   const set=placed(rot,at,turn),flat=placed(rot,[0,0,0],turn)
   const look=q=>{const n=flat(q),long=Math.hypot(...n);return n.map(v=>v/long)},stood=f=>({n:look(f.n),world:f.at.map(set)})
   t.solids=(kind==='part'?[{at:p.solid.points,faces:body(p.solid,p.art)}]:kept(p,way,model)).map((s,i)=>({id:t.id,i,world:s.at.map(set),slope:s.slope,edges:s.edges,bright:s.bright,form:s.form,
    faces:(s.faces||[]).map(f=>({...stood(f),halves:f.halves?.map(stood),round:f.round?.map(look)}))}))
   // A tile is as thin as a sheet, and stairs into a river throw the shadow of their steps.
   t.casts=p.art?.kind==='tile'?[]:p.art?.kind==='steps'?null:t.solids
   if(!t.casts)fresh.push(p)
  }else if(kind==='lot'){
   // The top of a high lot stands in the light before a house below it.
   t.casts=p.top>1000?walls(p.outline,0,p.top).map(world=>({id:t.id,i:-1,world})):[]
   t.solids=AtlasTerraces.faces(p).map(({a,b,low},i)=>{
    const long=Math.hypot(b[0]-a[0],b[1]-a[1])||1,world=[[...a,low],[...b,low],[...b,p.top],[...a,p.top]].map(q=>q.length>3?[q[0],q[1],q.at(-1)]:q)
    const n=[(b[1]-a[1])/long,(a[0]-b[0])/long,0],mid=[(a[0]+b[0])/2-p.position[0],(a[1]+b[1])/2-p.position[1]]
    return {id:t.id,i,world,wall:true,faces:[{world,n:n[0]*mid[0]+n[1]*mid[1]<0?n.map(v=>-v):n}]}
   })
  }else if(kind==='rail')t.casts=[]
  else fresh.push(p)
 }
 if(fresh.length){
  let t,place
  const add=(at,more)=>t&&t.casts.push({id:t.id,i:-1,world:at.map(place),...more})
  for(const p of fresh)all.get(p.instanceId).casts=[]
  const some=fresh.concat(fresh.filter(p=>p.code===M?.wire).flatMap(p=>[p.options.mount?.id,p.options.mount?.end]).map(id=>hosts.get(id)).filter(q=>q&&!fresh.includes(q)))
  const open=id=>{t=all.get(id);if(!t||!fresh.includes(t.p))t=null}
  S.draw(some.map(p=>p.uncut?{...p,ground:p.uncut.ground}:p),45,0,0,variant,terrain,{
   place(p,at,turn,k){open(p.owner&&p.instanceId!==p.owner&&!all.has(p.instanceId)?p.owner:p.instanceId);if(!t&&/\/fixture\d+$/.test(p.instanceId))open(p.instanceId.replace(/\/fixture\d+$/,''));place=placed(rot,at,turn,k)},
   box:(x,y,w,d,h,z=0)=>add(prism(x,y,w,d,h,z)),
   drum:(x,y,r,h,z=0)=>add([z,h].flatMap(k=>round.map(([c,s])=>[x+r*c,y+r*s,k]))),
   // A thin rail or a finger leaves no more than a hair on a wall.
   rod(from,to,wide,tip){
    if(Math.max(wide,tip)<60)return
    const end=([x,y,z],r)=>[[x-r,y-r,z],[x+r,y-r,z],[x+r,y+r,z],[x-r,y+r,z]]
    add(end(from,wide*.44).concat(end(to,tip*.44)),{rod:wide})
   },
   crown:(x,y,z,w,h)=>add(ball(x,y,z,w,w,h)),
   house(p,h){open(p.instanceId);place=q=>q;const z=(p.position?.[2]||0)+(p.terrainZ||0);walls(p.shape.points,z,z+h).forEach(q=>add(q))},
   part(art,x,y,w,d,h,z=0){if(art.kind!=='rail')add(prism(x,y,w,d,h,z))}
  })
 }
 const same=[...all.values()]
 for(const t of same)if(t.lit!==lit.key){
  t.lit=lit.key;t.box=[Infinity,Infinity,-Infinity,-Infinity];t.high=-Infinity
  for(const s of t.casts){
   s.flat=s.world.map(lit.at);s.box=extent(s.flat);s.shape=null
   s.high=s.world.reduce((m,q)=>Math.max(m,q[2]),-Infinity)
   for(const i of [0,1]){t.box[i]=Math.min(t.box[i],s.box[i]);t.box[i+2]=Math.max(t.box[i+2],s.box[i+2])}
   t.high=Math.max(t.high,s.high)
  }
 }
 stock=all
 return same
}
// The shadows that solids throw on a flat face, each as corners in the scene. Seen from the
// light itself a shadow is nothing but the outline of what throws it. So all comparing and
// cutting is done in that view, [x+dx*z, y+dy*z], and the rest is brought to the face.
function fallen({n,world},near,lit){
 const k=n[0]*lit.dx+n[1]*lit.dy-n[2],face=hull(world.map(lit.at)),room=extent(face),[q]=world,level=n[0]*q[0]+n[1]*q[1]+n[2]*q[2],out=[]
 const over=p=>n[0]*p[0]+n[1]*p[1]+n[2]*p[2]-level
 for(const c of near){
  if(apart(c.box,room))continue
  const high=c.world.map(over)
  let shape=null
  if(high.every(v=>v>-1))shape=c.shape||=hull(c.flat)
  else if(high.some(v=>v>1)){
   // Where a solid passes through the plane its shadow begins.
   const front=c.flat.filter((_,j)=>high[j]>=0)
   const begin=(j,l)=>{
    const p=c.flat[j],q=c.flat[l],m=high[l]/(high[l]-high[j])
    front.push([q[0]+(p[0]-q[0])*m,q[1]+(p[1]-q[1])*m])
   }
   if(c.edges){
    for(const [j,l] of c.edges)if(high[j]<0&&high[l]>0)begin(j,l);else if(high[l]<0&&high[j]>0)begin(l,j)
   }else if(c.i>=0||c.world.length<9)for(let j=0;j<high.length;j++)if(high[j]<0)for(let l=0;l<high.length;l++)if(high[l]>0)begin(j,l)
   shape=hull(front)
  }
  if(!shape||shape.length<3)continue
  shape=common(face,shape)
  if(shape.length>2)out.push(shape.map(([x,y])=>{
   const z=(n[0]*x+n[1]*y-level)/k
   return [x-lit.dx*z,y-lit.dy*z,z]
  }))
 }
 return out
}
// Whether a solid throws its shadow on the middle of a face.
function shades(c,at,lit){
 const mid=centre(at),[u,v]=lit.at(mid),shape=c.shape||=hull(c.flat)
 return c.high>mid[2]+1&&shape.length>2&&shape.every((q,i)=>cross(q,shape[(i+1)%shape.length],[u,v])>=0)
}
// Whether a point lies in the shadow of one of them. What of it is lower than the point throws none.
function dim(at,near,lit){
 const [u,v]=lit.at(at),z=at[2]
 return near.some(c=>{
  if(c.high<=z+1||u<c.box[0]||u>c.box[2]||v<c.box[1]||v>c.box[3])return false
  const shape=c.world.every(q=>q[2]>=z)?c.shape||=hull(c.flat):hull(c.world.flatMap((q,j)=>q[2]>=z?[c.flat[j]]:c.world.length>9?[]:
   c.world.flatMap((o,l)=>{if(o[2]<=z)return [];const m=(z-q[2])/(o[2]-q[2]);return [c.flat[j].map((n,i)=>n+(c.flat[l][i]-n)*m)]})))
  return shape.length>2&&shape.every((q,i)=>cross(q,shape[(i+1)%shape.length],[u,v])>=0)
 })
}
// From down in a river the ground around its opening stands before the light.
function lids(wells,lit){
 const all=new Map()
 return id=>{
  if(!all.has(id))all.set(id,(wells.get(id)?AtlasStreams.lids(wells.get(id)):[]).map(world=>{
   const flat=world.map(lit.at)
   return {id,i:0,world,flat,box:extent(flat),high:Math.max(...world.map(q=>q[2])),shape:null}
  }))
  return all.get(id)
 }
}
const contains=(shape,ring)=>ring.every(p=>shape.every((q,i)=>cross(q,shape[(i+1)%shape.length],p)>=-400))
// Shapes that lie in another one add nothing.
function largest(shapes){
 const list=shapes.filter(real).sort((p,q)=>area(q)-area(p)),out=[]
 for(const s of list)if(!out.some(big=>contains(big,s)))out.push(s)
 return out
}
// These stand upright and thin: their shade falls on a sheet that faces the viewer. Everything
// else is about a box.
const upright=/^(people\.|landscape\.(?!hedge)|traffic_control\.|utility\.(pole|camera|hydrant)|street_furniture\.(streetlight|shade|basketball_hoop|goal|slide|swing|bike_rack)|vehicle\.(bicycle|motorcycle)|transit\.(bus_stop\.sign|taxi_stand)|signage\.wayfinding|building\.rooftop\.(antenna|tank))/
// Any transform that editor.js and terrain.js write, as one matrix, and the way back.
function matrix(text=''){
 let m=[1,0,0,1,0,0]
 for(const [,kind,list] of text.matchAll(/(translate|scale|matrix)\(([^)]*)\)/g)){
  const v=list.trim().split(/[ ,]+/).map(Number),[a,b,c,d,e,f]=kind==='translate'?[1,0,0,1,v[0],v[1]||0]:kind==='scale'?[v[0],0,0,v[1]??v[0],0,0]:v
  m=[m[0]*a+m[2]*b,m[1]*a+m[3]*b,m[0]*c+m[2]*d,m[1]*c+m[3]*d,m[0]*e+m[2]*f+m[4],m[1]*e+m[3]*f+m[5]]
 }
 return m
}
const apply=([a,b,c,d,e,f],[x,y])=>[a*x+c*y+e,b*x+d*y+f]
const back=([a,b,c,d,e,f])=>{const k=a*d-b*c;return [d/k,-b/k,-c/k,a/k,(c*f-d*e)/k,(b*e-a*f)/k]}
// By hand one thing moves at a time. A thing with the same things round it keeps its shade.
let last=new Map()
// Tells for everything that stands which parts of it lie in a cast shadow and which are turned
// away from the light: two paths, in the coordinates of its drawing. `coverOf` gives the outline
// of a drawing, see covers.js. The walls of a river come under the name of its opening.
function cast(list,view,dx,dy,variant=()=>0,terrain=null,drawings=null,coverOf=null){
 const {AtlasBearing:{rot,g=1,h=1}}=globalThis,result=new Map()
 const lit={key:[dx,dy].join(),dx,dy,at:([x,y,z])=>[x+dx*z,y+dy*z]}
 const now=[view,g,h,lit.key].join(),before=now===light?last:new Map()
 last=new Map();light=now
 const [a,b]=rot([1,0],view-45),[c,d]=rot([0,1],view-45),eye=[a+b,c+d,g/h]
 const screen=([x,y,z])=>[iso*(a*x+c*y-b*x-d*y),(a*x+c*y+b*x+d*y)/2*g-z*h]
 const sees=n=>n[0]*eye[0]+n[1]*eye[1]+n[2]*eye[2],lean=n=>n[0]*dx+n[1]*dy-n[2]
 const text=(list,m)=>list.map(s=>'M'+s.map(q=>{const [x,y]=apply(m,q);return Math.round(x)+' '+Math.round(y)}).join(' ')+'Z').join('')
 const rows=things(list,variant,terrain,drawings,45-view,lit),throwing=rows.filter(t=>t.casts.length)
 const wells=new Map(list.filter(p=>p.opening).map(p=>[p.instanceId,p.opening.beds]))
 const lid=lids(wells,lit)
 function around(box,low,self){
  const out=[]
  for(const t of throwing)if(t.high>low&&t!==self&&!apart(t.box,box))out.push(t)
  return out
 }
 // Runs `work` only if something round a thing has changed.
 function once(id,same,work){
  const old=before.get(id),row=old?.same===same?old:{same,shade:work()}
  last.set(id,row)
  if(row.shade)result.set(id,row.shade)
 }
 // The shade on a drawing without walls of its own: the shadows on the planes that stand for it,
 // inside its outline `cover`, which the matrix `m` brings to the screen.
 function sheet(cover,m,{at,mid=[0,0],w,d,tall,turn,thin},all){
  const rings=cover.rings.map(ring=>ring.map(q=>apply(m,q))),[l,top,r,foot]=extent(rings.flat()),whole=[[l-9,top-9],[r+9,top-9],[r+9,foot+9],[l-9,foot+9]]
  const planes=[],flat=placed(rot,[0,0,0],turn),set=placed(rot,at,turn)
  if(thin){
   const long=Math.hypot(eye[0],eye[1])||1
   let n=[eye[0]/long,eye[1]/long,0]
   // The light runs along the sheet: then one that lies square to the eye.
   if(Math.abs(lean(n))<.12){const k=Math.hypot(...eye);n=eye.map(v=>v/k)}
   planes.push({n,on:at,region:whole})
  }else{
   // Three sides of a box meet in the corner nearest to the eye. Each has a sector of the picture.
   const X=flat([1,0,0]),Y=flat([0,1,0]),s=sees(X)>=0?1:-1,q=sees(Y)>=0?1:-1,near=set([mid[0]+s*w/2,mid[1]+q*d/2,tall]),N=screen(near)
   const way=n=>{const [i,j]=screen(n);return [N[0]+i,N[1]+j]},alongX=way(X.map(v=>-s*v*1e4)),alongY=way(Y.map(v=>-q*v*1e4)),down=[N[0],N[1]+1e4]
   const sector=(p,q)=>{const turn=cross(N,p,q)>0?1:-1;return side(side(whole,N,p,turn),N,q,-turn)}
   planes.push({n:[0,0,1],on:near,region:sector(alongX,alongY)},{n:X.map(v=>v*s),on:near,region:sector(alongY,down)},{n:Y.map(v=>v*q),on:near,region:sector(alongX,down)})
  }
  const found=[]
  let full=true
  for(const {n:look,on,region} of planes){
   if(region.length<3||Math.abs(area(region))<400)continue
   // Light from behind falls through as if it came from this side, or a car would have a lit side in the shade.
   let n=look,k=lean(n)
   if(n[2]<.5&&Math.abs(k)<.06){n=[n[0],n[1],k>0?-.12:.12];k=lean(n)}
   if(k>0)n=n.map(v=>-v)
   const level=n[0]*on[0]+n[1]*on[1]+n[2]*on[2],e=n[0]*eye[0]+n[1]*eye[1]+n[2]*eye[2]
   if(Math.abs(e)<1e-3)continue
   // The point of the plane that is seen at a point of the picture.
   const world=region.map(([X,Y])=>{
    const u=X/iso,v=Y*2/g,p=(u+v)/2,q=(v-u)/2,[x,y]=rot([p,q],45-view),m=(level-n[0]*x-n[1]*y)/e
    return [x+m*eye[0],y+m*eye[1],m*eye[2]]
   })
   // From behind only what is higher than the thing itself reaches round it.
   const some=k>0&&!thin&&look[2]<.5?all.filter(c=>c.high>at[2]+tall):all
   const shapes=largest(fallen({n,world},some,lit).map(q=>q.map(screen)).map(q=>area(q)<0?q.reverse():q))
   if(shapes.some(q=>contains(q,region)))found.push(area(region)<0?region.slice().reverse():region)
   else{full=false;found.push(...shapes)}
  }
  if(!found.length)return []
  return full?rings:rings.flatMap(ring=>{
   const room=extent(ring)
   return found.filter(q=>!apart(room,extent(q))).map(q=>common(ring,q)).filter(q=>q.length>2&&Math.abs(area(q))>400)
  })
 }
 function onFaces(t){
  const {solids,at}=t,base=screen(at),box=extent(solids.flatMap(s=>s.world.map(lit.at))),low=t.kind==='lot'?Math.min(...solids.map(s=>s.world[0][2])):at[2]-(t.p.uncut?9000:0)
  const near=throwing.filter(q=>q.high>low&&!apart(q.box,box)),pit=t.p.pit
  let waiting=false
  once(t.id,near.map(q=>q.id+q.mark).join('\n')+'\n'+t.id+t.mark+(pit||''),()=>{
   const all=near.flatMap(q=>q===t?t.kind==='lot'?[]:q.casts:q.casts).filter(q=>q.high>low&&!apart(q.box,box)).concat(pit?lid(pit):[]),parts={cast:[],turned:[]}
   const outlines=solids.map(s=>hull(s.world.map(screen))),covers=outlines.map(extent)
   for(const [i,s] of solids.entries()){
    if(!s.form||!coverOf)continue
    // A tree between the houses of a complex, in the shade of one of them.
    const {member,code,x,y,rotation,k,...size}=s.form,cover=coverOf({key:t.p.key,member}),[X,Y,Z]=placed(rot,at,t.turn)([x,y,0]),[U,V]=screen([X,Y,Z])
    if(!cover){waiting=true;continue}
    const found=sheet(cover,[k,0,0,k,U,V],{at:[X,Y,Z],...size,turn:t.turn+rotation,thin:upright.test(code)},all.filter(c=>(c.id!==t.id||c.i!==i)&&c.high>Z+50&&!(c.rod&&c.rod<150)))
    parts.cast.push(...solids.slice(i+1).reduce((left,_,j)=>left.flatMap(q=>apart(extent(q),covers[i+1+j])?[q]:beside(q,outlines[i+1+j])),found))
   }
   for(const [i,s] of solids.entries())for(const whole of s.faces){
    if(sees(whole.n)<1e-3)continue
    const turned=lean(whole.n)>-.02
    // On a round body the edge of the shade runs through a face. What is left of one that
    // looks away lies in the sun, unless something else stands before it.
    const dark=whole.round&&hull(above(whole.world,whole.round.map(n=>lean(n)+.02)).map(screen))
    let found
    if(turned)found=[dark&&!all.some(c=>(!s.slope||c.slope!==s.slope)&&shades(c,whole.world,lit))?dark:hull(whole.world.map(screen))]
    else{
     const others=all.filter(c=>c.id!==t.id||c.i!==i&&!(s.slope&&c.slope===s.slope))
     // A face that is seen from its other side by the light would run the other way round.
     found=(whole.halves?.every(q=>lean(q.n)<-.02)?whole.halves:[whole]).flatMap(f=>fallen(f,others,lit)).map(q=>q.map(screen)).map(q=>area(q)<0?q.reverse():q)
    }
    const add=(kind,found)=>{
     found=found.filter(real)
     if(!found.length)return
     const room=extent(found.flat())
     if(!s.wall)for(let j=i+1;j<solids.length&&found.length;j++)
      if(!apart(room,covers[j])&&(!s.slope||solids[j].slope!==s.slope))found=found.flatMap(q=>beside(q,outlines[j]))
     parts[kind].push(...found)
    }
    if(turned&&s.bright)continue
    if(turned)add('turned',found)
    else if(dark?.length>2){add('turned',[dark]);add('cast',found.flatMap(q=>beside(q,dark)))}
    else add('cast',found)
   }
   const m=[1,0,0,1,-base[0],-base[1]]
   return parts.cast.length||parts.turned.length?{cast:text(parts.cast,m),turned:text(parts.turned,m)}:null
  })
  // Its picture is still on the way. The next light finds it.
  if(waiting)last.delete(t.id)
 }
 function onHill(t){
  const {faces,trees}=hill(t.p.options),set=placed(rot,t.at,t.turn),flat=placed(rot,[0,0,0],t.turn)
  t.ground||=faces.map(f=>({world:f.at.map(set),n:(n=>n.map(v=>v/Math.hypot(...n)))(flat(f.n))}))
  if(!faces.length&&!trees.length)return
  const spots=t.spots||=trees.map(q=>({...q,at:set(q.at)}))
  const box=extent(t.ground.flatMap(f=>f.world).concat(spots.flatMap(({at:[x,y,z],r})=>[[x-r,y-r,z],[x+r,y+r,z+2.6*r]])).map(lit.at))
  const near=around(box,t.at[2],t).filter(q=>q.kind!=='hill')
  if(!near.length)return
  once(t.id,near.map(q=>q.id+q.mark).join('\n')+'\n'+t.id+t.mark,()=>{
   const all=near.flatMap(q=>q.casts).filter(q=>!apart(q.box,box)),found=[]
   for(const f of t.ground)if(sees(f.n)>1e-3)found.push(...fallen(f,all,lit).map(q=>q.map(screen)).map(q=>area(q)<0?q.reverse():q).filter(real))
   // A tree is dark or lit as a whole, which gives the edge of the shade the look of leaves.
   for(const {at:[x,y,z],r,form:[u,v,w,tall]} of spots)if(dim([x,y,z+v*r],all,lit)){
    const [X,Y]=screen([x,y,z])
    found.push(round.map(([c,s])=>[X+(u+w*c)*r,Y-(v+tall*s)*r]).reverse())
   }
   if(!found.length)return null
   const base=screen(t.at)
   return {cast:text(largest(found),[1,0,0,1,-base[0],-base[1]]),turned:''}
  })
 }
 function onCover(t){
  const p=t.p,own=p.uncut?{...p,...p.uncut}:p,o=p.options||{}
  let [w,d,tall]=globalThis.ATLAS.items[p.code]?.design?.dimensions||[],m=matrix(own.trans),at=t.at,mid=[0,0],low=0
  if(p.solid){
   const span=i=>[Math.min(...p.solid.points.map(q=>q[i])),Math.max(...p.solid.points.map(q=>q[i]))],[X,Y,Z]=[0,1,2].map(span)
   w=X[1]-X[0];d=Y[1]-Y[0];tall=Z[1];low=Z[0];mid=[(X[0]+X[1])/2,(Y[0]+Y[1])/2]
  }else{
   w=o.widthMm||w;d=o.depthMm||d;tall=o.heightMm||tall
   if(terrain&&p.terrainZ==null)at=[at[0],at[1],at[2]+AtlasTerrain.height(terrain,at)]
  }
  if(!(w>0&&d>0&&tall>0))return
  const size=p.solid?1:Math.max(.2,Math.hypot(m[0],m[1]))
  if(!globalThis.AtlasAvenue?.isTree(p.code)&&!p.solid){w*=o.size||1;d*=o.size||1;if(!o.heightMm)tall*=o.size||1}
  else if(!p.solid){tall=globalThis.AtlasAvenue.height(p,variant(p));w*=size;d*=size}
  const reach=Math.hypot(w,d)/2+200,[x,y,z]=at,set=placed(rot,at,t.turn)
  const box=extent([z+low,z+tall+200].flatMap(z=>[[x-reach-Math.abs(mid[0])-Math.abs(mid[1]),y-reach-Math.abs(mid[0])-Math.abs(mid[1]),z],[x+reach+Math.abs(mid[0])+Math.abs(mid[1]),y+reach+Math.abs(mid[0])+Math.abs(mid[1]),z]]).map(lit.at))
  // A person on a bench, a sign on its wall and the wall itself belong together.
  const host=o.mount?.id,pit=p.pit
  const near=around(box,z+low+50,t).filter(q=>q.p.options?.mount?.id!==t.id&&(q.id!==host||q.kind==='house')&&!(p.solid&&q.p.owner===p.owner&&q.p.art?.kind!=='tower'&&q.p.art?.kind!=='deck'))
  // What hangs on a wall that looks away from the light is as dark as that wall.
  const away=o.mount?.block!=null&&o.mount.face!=null&&p.code!=='building.rooftop.railing'&&lean(set([0,1,0]).map((v,i)=>v-at[i]))>-.02
  if(!near.length&&!pit&&!away)return
  const cover=coverOf(own)
  if(!cover){last.delete(t.id);return}
  if(away){result.set(t.id,{cast:'',turned:text(cover.rings,[1,0,0,1,0,0])});return}
  once(t.id,near.map(q=>q.id+q.mark).join('\n')+'\n'+t.id+t.mark+own.trans+(pit||''),()=>{
   const touches=c=>c.id===host&&c.world.some(q=>Math.hypot(q[0]-x,q[1]-y)<1e6)&&c.high>=z-60&&c.world.reduce((n,q)=>Math.min(n,q[2]),Infinity)<=z+tall
    &&(shape=>shape.length>2&&shape.every((q,i)=>cross(q,shape[(i+1)%shape.length],[x,y])>=-9e4*Math.hypot(shape[(i+1)%shape.length][0]-q[0],shape[(i+1)%shape.length][1]-q[1])/300))(hull(c.world.map(q=>[q[0],q[1]])))
   const all=near.flatMap(q=>q.casts).filter(q=>q.high>z+low+50&&!apart(q.box,box)&&!(q.rod&&q.rod<150)&&!touches(q)).concat(pit?lid(pit):[])
   if(!all.length)return null
   const out=sheet(cover,m,{at,mid,w,d,tall,turn:t.turn,thin:upright.test(p.code)&&!p.solid},all)
   return out.length?{cast:text(out,back(m)),turned:''}:null
  })
 }
 for(const t of rows){
  if(['house','part','lot'].includes(t.kind)){if(t.solids.length)onFaces(t)}
  else if(t.kind==='hill')onHill(t)
  else if(coverOf&&(t.kind==='small'||t.kind==='rail'))onCover(t)
 }
 // The walls of a river. Its own banks are done with its opening, see streamart.js.
 for(const [id,beds] of wells){
  const faces=beds.flatMap(p=>AtlasStreams.faces(p,AtlasStreams.eyeOf(p,view)).filter(f=>f.stones||f.fill==='wall').filter(f=>f.ring.length===4&&f.ring[0][1]===f.ring[1][1]).map(f=>{
   const world=f.ring.map(q=>AtlasStreams.world(p,q)),y=f.ring[0][1],way=y>0===Math.abs(y)>=p.bed.wall-1?-1:1
   return {world,n:rot([0,way,0],globalThis.AtlasBearing.angle(p))}
  })).filter(f=>lean(f.n)<-.02)
  if(!faces.length)continue
  const box=extent(faces.flatMap(f=>f.world.map(lit.at))),near=around(box,-9000,null)
  once(id,near.map(q=>q.id+q.mark).join('\n')+'\n'+JSON.stringify(faces),()=>{
   const all=near.flatMap(q=>q.casts).filter(q=>!apart(q.box,box)),found=faces.flatMap(f=>fallen(f,all,lit)).map(q=>q.map(screen)).map(q=>area(q)<0?q.reverse():q)
   return found.length?{cast:text(largest(found),[1,0,0,1,0,0]),turned:''}:null
  })
 }
 return result
}
// The same light for the simple shapes that stand in while the view turns, see massing.js. They
// ask for one flat face at a time, or whether a point lies in the shade. All in the scene.
function plain(list,view,dx,dy,variant=()=>0,terrain=null,drawings=null){
 const lit={key:[dx,dy].join(),dx,dy,at:([x,y,z])=>[x+dx*z,y+dy*z]}
 const throwing=things(list,variant,terrain,drawings,45-view,lit).filter(t=>t.casts.length)
 const lid=lids(new Map(list.filter(p=>p.opening).map(p=>[p.instanceId,p.opening.beds])),lit)
 const around=(box,low,self,pit)=>{
  const out=pit?lid(pit).slice():[]
  for(const t of throwing)if(t.id!==self&&t.high>low&&!apart(t.box,box))
   for(const c of t.casts)if(c.high>low&&!apart(c.box,box)&&!(c.rod&&c.rod<150))out.push(c)
  return out
 }
 return {
  turned:n=>n[0]*dx+n[1]*dy-n[2]>-.02,
  // Whether anything throws its shadow near these points at all.
  any(points,self,pit){
   const box=extent(points.map(lit.at)),low=Math.min(...points.map(q=>q[2]))
   return !!pit||throwing.some(t=>t.id!==self&&t.high>low&&!apart(t.box,box))
  },
  on:(world,n,self,pit)=>fallen({n,world},around(extent(world.map(lit.at)),Math.min(...world.map(q=>q[2])),self,pit),lit),
  dark(at,self,pit){const [u,v]=lit.at(at);return dim(at,around([u,v,u,v],at[2],self,pit),lit)}
 }
}
return {cast,plain,hull,common,beside,solids,matrix}
})()
