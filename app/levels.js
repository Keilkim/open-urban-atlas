// Things that stand over a street: one painting order for all of them and
// one way to find the floor under a person. A single depth number cannot
// place a deck that crosses the whole road, so compare actual volumes.
(function(root){
'use strict'
const EPS=5
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
// A convex profile in the local X-Z plane, swept from y0 to y1.
function prism(profile,y0,y1){
 const points=[],normals=[[1,0,0],[0,1,0],[0,0,1]]
 for(const y of [y0,y1])for(const [x,z] of profile)points.push([x,y,z])
 profile.forEach(([x,z],i)=>{
  const [u,w]=profile[(i+1)%profile.length],a=w-z,b=x-u,n=Math.hypot(a,b)
  if(Math.abs(a)>1&&Math.abs(b)>1)normals.push([a/n,0,b/n])
 })
 return {points,normals}
}
// An upright block over a convex outline on the plan.
function column(ring,z0,z1){
 const solid={points:ring.flatMap(([x,y])=>[[x,y,z0],[x,y,z1]]),
  normals:[[0,0,1],...ring.map(([x,y],i)=>{const [u,v]=ring[(i+1)%ring.length],n=Math.hypot(u-x,v-y)||1;return [(v-y)/n,(x-u)/n,0]})]}
 return {full:solid,core:solid}
}
const box=(x0,x1,y0,y1,z0,z1)=>prism([[x0,z0],[x1,z0],[x1,z1],[x0,z1]],y0,y1)
function world(p,{points,normals}){
 const B=root.AtlasBearing,a=B.angle(p),[x,y,z]=p.position
 return {points:points.map(q=>{const [u,v,w]=B.rot(q,a);return [u+x,v+y,w+z]}),
  normals:normals.map(n=>B.rot(n,a))}
}
// Rough volumes are enough for figures, vehicles and trees. The lowest
// part is left out, so a foot sunk into a stair nosing still counts as on top.
function body(p){
 // The block of a raised lot, and what lies flat on its top, see terraces.js.
 if(p.lifted&&p.ground<5||p.raised){
  const {ring,z}=p.foot
  return {...column(ring,p.raised?z:z-20,p.raised?p.top:z+20),height:0}
 }
 const o=p.options||{},dims=root.ATLAS.items[p.code]?.design?.dimensions||[]
 const w=o.widthMm||dims[0],d=o.depthMm||dims[1]
 const h=o.buildingType?root.AtlasBuildings.height(o):o.heightMm||dims[2]
 if(!p.position||![w,d,h].every(n=>Number.isFinite(n)&&n>0))return null
 const person=p.code.startsWith('people.'),half=n=>person?Math.min(200,n/2):n/2
 const low=p.above||Math.min(250,h/4),top=p.below||h
 return {full:world(p,box(-half(w),half(w),-half(d),half(d),low,top)),
  core:world(p,box(-150,150,-150,150,low,top)),height:h}
}
// A bus can hide a trunk while the crown hides the deck over that bus. Seen
// from above, nothing under the deck reaches in front of it and no vehicle
// reaches in front of what is higher than itself. Paint the upper part again.
const headroom=3400
const slim=p=>!p.options?.buildingType&&!/^(people|vehicle|building|drawing)\./.test(p.code)
// An `oval` around [height, half width, half height] belongs to that part as well.
function upper(p,from=headroom,oval){
 const {h}=root.AtlasBearing,scale=Number(/scale\(([\d.]+)\)/.exec(p.trans)?.[1]||1),y=-from*h/scale
 const id='above-'+p.instanceId.replaceAll('/','.'),[z,rx,ry]=oval||[]
 return {...p,instanceId:p.instanceId+'/above',above:from,
  html:'<clipPath id="'+id+'"><rect x="-40000" y="'+(y-60000)+'" width="80000" height="60000"/>'+(oval?'<ellipse cy="'+-z*h/scale+'" rx="'+rx/scale+'" ry="'+ry/scale+'"/>':'')+'</clipPath>'+
   '<g clip-path="url(#'+id+')">'+(p.html||'<use href="#'+p.key+'"/>')+'</g>'}
}
function span(s,n){
 let lo=Infinity,hi=-Infinity
 for(const q of s.points){const v=dot(q,n);if(v<lo)lo=v;if(v>hi)hi=v}
 return [lo,hi]
}
// side 1: a is nearer the eye than b and is painted later. -1: the reverse.
// side 0: no sight line meets both, because two separating planes disagree.
function front(a,b,eye,rough){
 let side=0,best=-Infinity,near=0
 for(const n of a.normals.concat(b.normals)){
  const t=dot(n,eye),[a0,a1]=span(a,n),[b0,b1]=span(b,n)
  const up=a0-b1,down=b0-a1,gap=Math.max(up,down)
  if(Math.abs(t)<.02){
   if(gap>=-EPS&&!rough)return {side:0,gap}
   continue
  }
  const s=(up>=down?1:-1)*Math.sign(t)
  if(gap>=-EPS){
   if(side&&side!==s&&!rough)return {side:0,gap}
   side=s
  }
  if(gap>best){best=gap;near=s}
 }
 return {side:near,gap:best}
}
// A crown or a lamp arm may reach over the deck. Its trunk then decides.
function relation(own,solid,eye){
 const whole=front(own.full,solid,eye)
 return whole.gap>=-EPS?whole.side:front(own.core,solid,eye,true).side
}
const meets=([x,y,w,h],[a,b,u,v])=>x<a+u&&a<x+w&&y<b+v&&b<y+h
function hull(list){
 let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity
 for(const {box:[x,y,w,h]} of list){l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x+w);b=Math.max(b,y+h)}
 return [l,t,r-l,b-t]
}
// Bridges of one kind share their solids, see overpass.js, and two parts lie the same
// way to each other in every one of them that stands the same way. Remember it as long
// as the view stays.
let lies=new WeakMap(),seen=''
function within(p,q,eye,find){
 const turn=root.AtlasBearing.angle(p)
 if(turn!==root.AtlasBearing.angle(q)||p.position.some((n,i)=>n!==q.position[i]))return find()
 if(eye.join()!==seen){lies=new WeakMap();seen=eye.join()}
 if(!lies.has(p.solid))lies.set(p.solid,new Map())
 const turns=lies.get(p.solid)
 if(!turns.has(turn))turns.set(turn,new WeakMap())
 const row=turns.get(turn)
 if(!row.has(q.solid))row.set(q.solid,find())
 return row.get(q.solid)
}
// Parts of a structure carry `solid`. Everything else keeps its old order
// unless it stands behind, under or in front of one of them.
function order(list){
 const solids=list.filter(p=>p.solid&&p.ground>=5)
 if(!solids.length)return list
 const B=root.AtlasBearing,[dx,dy]=B.camera(B.normal(solids[0].angle-B.angle(solids[0])))
 const eye=[dx,dy,B.g/B.h],reach=hull(solids)
 const bodies=[],solid=i=>bodies[i]??=world(solids[i],solids[i].solid),low=i=>Math.min(...solid(i).points.map(q=>q[2]))
 const standing=[],find=B.finder(solids)
 for(const p of list){
  if(p.ground<5&&!p.lifted)continue
  const own=!p.solid&&slim(p)&&meets(p.box,reach)&&body(p)
  if(own&&own.height>headroom&&find(p.box).some(i=>low(i)>p.position[2]+headroom&&relation(own,solid(i),eye)>0))
   standing.push({...p,below:headroom},upper(p))
  else standing.push(p)
 }
 const index=new Map(standing.map((p,i)=>[p,i])),behind=new Map(standing.map(p=>[p,[]]))
 const note=(a,b,side)=>{if(side>0)behind.get(a).push(b);else if(side<0)behind.get(b).push(a)}
 solids.forEach((p,i)=>{
  for(const j of find(p.box))if(j<i)note(p,solids[j],within(p,solids[j],eye,()=>front(solid(i),solid(j),eye).side))
 })
 for(const p of standing){
  if(p.solid||!meets(p.box,reach))continue
  const own=body(p)
  if(own)for(const i of find(p.box))note(p,solids[i],relation(own,solid(i),eye))
 }
 const state=new Map(),result=[]
 let cursor=0
 // Would this one have to wait for something that is still open?
 function waits(p,seen=new Set()){
  if(state.get(p)===1)return true
  if(state.has(p)||seen.has(p))return false
  seen.add(p)
  return behind.get(p).some(q=>waits(q,seen))
 }
 function paint(p){
  if(state.has(p))return
  state.set(p,1)
  // Something can stand inside a structure, such as a tree in the stairs. It
  // then goes on top, so that the structure itself always stays in order.
  for(const q of behind.get(p))if(!p.solid||q.solid||!waits(q))paint(q)
  // Someone called ahead still leaves everything behind them behind.
  if(!p.solid)for(let i=cursor;i<index.get(p);i++){
   const q=standing[i]
   if(!q.solid&&!state.has(q)&&meets(q.box,p.box)&&!waits(q))paint(q)
  }
  state.set(p,2)
  result.push(p)
 }
 standing.forEach((p,i)=>{cursor=i;paint(p)})
 return list.filter(p=>p.ground<5&&!p.lifted).concat(result)
}
// Structures with a floor register it by code. A plan point can lie on the
// road and on the deck above it, so the height someone is at decides.
const floors=new Map()
const register=(code,build,who=climbs)=>floors.set(code,{build,who})
const has=o=>floors.has(o?.code)
const light=new Set(['vehicle.bicycle','street_furniture.bench','street_furniture.planter','street_furniture.bin'])
const climbs=code=>!!code&&(code.startsWith('people.')||light.has(code))
const carries=(o,code)=>has(o)&&floors.get(o.code).who(code)
const open=(o,objects,layout,near)=>floors.get(o.code).build(o,objects,layout,near)
function support(objects,item,layout){
 if(!objects.some(o=>carries(o,item.code)))return
 layout=layout||root.AtlasGround.context(objects)
 const z=item.position[2]
 let best
 for(const o of objects){
  if(!carries(o,item.code)||o.instanceId===item.instanceId)continue
  const f=open(o,objects,layout).at(item.position)
  // A step up is fine. Whoever cannot fit in the space below stands on top.
  if(f&&(f.z<=z+600||f.under<z+1900)&&(!best||f.z>best.z))best={...f,id:o.instanceId,priority:7}
 }
 // A street over an opening is a floor too. The lot that the opening cuts is not.
 const s=best&&root.AtlasGround.surface(objects,item.position,item.instanceId,layout)
 return s?.priority>=1&&s.z<=z+600&&s.z>best.z?undefined:best
}
// The first floor met by the line of sight, from the top down.
function pick(objects,code,plane){
 if(!objects.some(o=>carries(o,code)))return
 const layout=root.AtlasGround.context(objects)
 let best,below
 for(const o of objects){
  if(!carries(o,code))continue
  const place=open(o,objects,layout)
  for(const z of place.levels){
   if(best&&z<=best[2])break
   const point=plane(z),f=place.at(point)
   if(f&&Math.abs(f.z-z)<1){best=[point[0],point[1],z];below=z<o.position[2]&&[place,o.position[2]];break}
  }
 }
 if(!below)return best
 // Below the street: whatever lies at street level is met first, and so is the
 // ground in front of the opening.
 let s,p=plane(below[1])
 const free=below[0].at(p)
 for(let i=0;i<3;i++){s=root.AtlasGround.surface(objects,p,null,layout);p=plane(s.z)}
 return free&&s.priority<1?best:[p[0],p[1],s.z]
}
// Whom a change of these structures concerns: whoever is over one of their floors,
// or within reach of stairs that have turned or got narrower.
function concerns(list,objects,layout){
 const hosts=list.filter(has),near=hosts.length?root.AtlasGround.floors(objects,layout):null
 const places=hosts.map(o=>({o,...open(o,objects,layout,near)}))
 return item=>places.some(({o,at,reach=0})=>carries(o,item.code)&&
  (Math.hypot(item.position[0]-o.position[0],item.position[1]-o.position[1])<=reach||at(item.position)))
}
function riders(objects,host){
 if(!has(host))return []
 const place=open(host,objects,root.AtlasGround.context(objects))
 return objects.filter(o=>{
  const f=carries(host,o.code)&&place.at(o.position)
  return f&&Math.abs(f.z-o.position[2])<=10
 })
}
root.AtlasLevels={prism,box,world,body,front,order,upper,register,has,carries,climbs,support,pick,concerns,riders}
})(globalThis)
