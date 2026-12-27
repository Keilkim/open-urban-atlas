// Shadows on the walls and roofs of buildings. Every solid that stands is a set of
// corners in space. Its shadow on a flat face is the outline of those corners, each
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
  const all=blocks.map(b=>({...b,house:true})).concat(gate?{...gate,gate:true}:[],fixtures)
  for(const q of all.sort((a,b)=>depth(a)-depth(b))){
   if(q.house)block(q)
   else if(q.gate){
    for(const s of [-1,1])list.push({at:prism(q.x+s*1900,q.y,1100,1620,3800)})
    list.push({at:prism(q.x+3640,q.y,2300,2030,2770)},{at:prism(q.x+900,q.y,8400,2320,4520,3800)})
   }else if(A.isTree(q.code)){
    const h=q.heightMm||A.base(q.code),r=h*.27
    list.push({at:ball(q.x,q.y,h-r,r,r,r)})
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
// Everything that throws a shadow, as corners in the scene.
function casters(list,variant,terrain,own){
 const {AtlasBearing:{rot},AtlasSunCast:S}=globalThis,out=[],others=[]
 for(const p of list)if(p.raised){
  // The top of a high lot stands in the light before a house below it.
  if(p.top>1000)walls(p.outline,0,p.top).forEach(at=>out.push({id:p.instanceId,i:-1,at}))
 }else if(own.has(p.instanceId)){
  for(const [i,s] of own.get(p.instanceId).solids.entries())out.push({id:p.instanceId,i,slope:s.slope,edges:s.edges,at:s.world})
 }else if(!p.pit)others.push(p)
 let id,place
 const add=at=>out.push({id,i:-1,at:at.map(place)})
 S.draw(others,45,0,0,variant,terrain,{
  place(p,at,turn,k){id=p.instanceId;place=placed(rot,at,turn,k)},
  box:(x,y,w,d,h,z=0)=>add(prism(x,y,w,d,h,z)),
  // A thin rail or a finger leaves no more than a hair on a wall.
  rod(from,to,wide,tip){
   if(Math.max(wide,tip)<60)return
   const end=([x,y,z],r)=>[[x-r,y-r,z],[x+r,y-r,z],[x+r,y+r,z],[x-r,y+r,z]]
   add(end(from,wide*.44).concat(end(to,tip*.44)))
  },
  crown:(x,y,z,w,h)=>add(ball(x,y,z,w,w,h)),
  house(p,h){id=p.instanceId;place=q=>q;const z=(p.position?.[2]||0)+(p.terrainZ||0);walls(p.shape.points,z,z+h).forEach(add)},
  part(art,x,y,w,d,h,z=0){if(art.kind!=='rail')add(prism(x,y,w,d,h,z))}
 })
 return out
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
// By hand one thing moves at a time. A building with the same things round it keeps its shade.
let last=new Map(),light=''
const mark=at=>[at.length,...at[0],...at[at.length>>1],...at.at(-1)].map(n=>n.toFixed(1)).join()
// Tells for every building that stands which parts of its walls and roofs lie in a cast
// shadow and which are turned away from the light: two paths, from the place of the building.
// Seen from the light itself a shadow is nothing but the outline of what throws it. So all
// comparing and cutting is done in that view, [x+dx*z, y+dy*z], and the rest is brought to the face.
function cast(list,view,dx,dy,variant=()=>0,terrain=null,drawings=null){
 const {AtlasBearing:{rot,angle,g=1,h=1}}=globalThis,result=new Map(),own=new Map()
 for(const p of list){
  const model=drawings?.[p.code]?.kind==='building'?drawings[p.code]:null
  if(p.ground<5||p.pit||p.mapIndex!=null||!model&&!p.options?.buildingType&&!stills.test(p.code)&&!globalThis.AtlasLandmarks?.has(p.code))continue
  const turn=angle(p),at=[p.position[0],p.position[1],p.position[2]+(p.terrainZ||0)],set=placed(rot,at,turn),flat=placed(rot,[0,0,0],turn)
  const way=q=>{const n=flat(q),long=Math.hypot(...n);return n.map(v=>v/long)},stood=f=>({n:way(f.n),world:f.at.map(set)})
  own.set(p.instanceId,{at,solids:kept(p,rot([1,1],45-view-turn),model).map(s=>({world:s.at.map(set),slope:s.slope,edges:s.edges,
   faces:(s.faces||[]).map(f=>({...stood(f),halves:f.halves?.map(stood),round:f.round?.map(way)}))}))})
 }
 const now=[view,g,h,dx,dy].join(),before=now===light?last:new Map()
 last=new Map();light=now
 if(!own.size)return result
 const [a,b]=rot([1,0],view-45),[c,d]=rot([0,1],view-45)
 const screen=([x,y,z])=>[iso*(a*x+c*y-b*x-d*y),(a*x+c*y+b*x+d*y)/2*g-z*h],lit=([x,y,z])=>[x+dx*z,y+dy*z]
 const all=casters(list,variant,terrain,own).map(q=>{
  const flat=q.at.map(lit)
  return {...q,flat,box:extent(flat),high:q.at.reduce((m,p)=>Math.max(m,p[2]),-Infinity),shape:null,mark:q.id+mark(q.at)}
 })
 // Whether a solid throws its shadow on the middle of a face.
 const shades=(c,at)=>{
  const [x,y,z]=[0,1,2].map(i=>at.reduce((sum,q)=>sum+q[i],0)/at.length),[u,v]=lit([x,y,z]),shape=c.shape||=hull(c.flat)
  return c.high>z+1&&shape.length>2&&shape.every((q,i)=>cross(q,shape[(i+1)%shape.length],[u,v])>=0)
 }
 for(const [id,{at,solids}] of own){
  const base=screen(at),box=extent(solids.flatMap(s=>s.world.map(lit)))
  const near=all.filter(q=>q.high>at[2]&&!apart(q.box,box)),parts={cast:[],turned:[]}
  const same=near.map(q=>q.mark).join('|'),old=before.get(id)
  if(old?.same===same){
   last.set(id,old)
   if(old.shade)result.set(id,old.shade)
   continue
  }
  const outlines=solids.map(s=>hull(s.world.map(screen))),covers=outlines.map(extent)
  for(const [i,s] of solids.entries())for(const whole of s.faces){
   if((a+b)*whole.n[0]+(c+d)*whole.n[1]+whole.n[2]*g/h<1e-3)continue
   const lean=n=>n[0]*dx+n[1]*dy-n[2],turned=lean(whole.n)>-.02
   // On a round body the edge of the shade runs through a face. What is left of one that
   // looks away lies in the sun, unless something else stands before it.
   const dark=whole.round&&hull(above(whole.world,whole.round.map(n=>lean(n)+.02)).map(screen))
   let found=[]
   if(turned)found=[dark&&!near.some(c=>c.slope!==s.slope&&shades(c,whole.world))?dark:hull(whole.world.map(screen))]
   else for(const {n,world} of whole.halves?.every(q=>lean(q.n)<-.02)?whole.halves:[whole]){
    const k=lean(n)
    const face=hull(world.map(lit)),room=extent(face),[q]=world,level=n[0]*q[0]+n[1]*q[1]+n[2]*q[2]
    const over=p=>n[0]*p[0]+n[1]*p[1]+n[2]*p[2]-level
    for(const c of near){
     if(c.id===id&&(c.i===i||s.slope&&c.slope===s.slope)||apart(c.box,room))continue
     const high=c.at.map(over)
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
      }else if(c.i>=0||c.at.length<9)for(let j=0;j<high.length;j++)if(high[j]<0)for(let l=0;l<high.length;l++)if(high[l]>0)begin(j,l)
      shape=hull(front)
     }
     if(!shape||shape.length<3)continue
     shape=common(face,shape)
     if(shape.length>2)found.push(shape.map(([x,y])=>{
      const z=(n[0]*x+n[1]*y-level)/k
      return screen([x-dx*z,y-dy*z,z])
     }))
    }
    // A face that is seen from its other side by the light would run the other way round.
    found=found.map(s=>area(s)<0?s.reverse():s)
   }
   const add=(kind,found)=>{
    found=found.filter(real)
    if(!found.length)return
    const room=extent(found.flat())
    for(let j=i+1;j<solids.length&&found.length;j++)
     if(!apart(room,covers[j])&&(!s.slope||solids[j].slope!==s.slope))found=found.flatMap(q=>beside(q,outlines[j]))
    parts[kind].push(...found)
   }
   if(turned)add('turned',found)
   else if(dark?.length>2){add('turned',[dark]);add('cast',found.flatMap(q=>beside(q,dark)))}
   else add('cast',found)
  }
  const path=list=>list.map(s=>'M'+s.map(([x,y])=>Math.round(x-base[0])+' '+Math.round(y-base[1])).join(' ')+'Z').join('')
  const shade=parts.cast.length||parts.turned.length?{cast:path(parts.cast),turned:path(parts.turned)}:null
  last.set(id,{same,shade})
  if(shade)result.set(id,shade)
 }
 return result
}
return {cast,hull,common,beside,solids}
})()
