// What a stream and its surroundings make of each other. A street or a sidewalk
// that reaches from bank to bank is a bridge. Every other piece of ground keeps
// off: a sidewalk loses what lies over the stream, a house, a street along it or
// another stream has to be passed. Nothing here changes the scene it is given.
(function(root){
'use strict'
const S=root.AtlasStreams,L=root.AtlasLevels,ROAD='road.straight',PAVING='sidewalk.paving'
const EPS=10,GRID=100
// Sidewalks alone make a footbridge up to this width. A longer one runs along.
const WIDEST=12000
// How far something steps along the walk, and a stream to the side.
const NEAR=3000,ASIDE=7500
// Things that lie on a street or a sidewalk and go with it.
const flat=/^(road\.island|crossing\.(?!footbridge)|curb\.|sidewalk\.(tactile|border|driveway|corner_cut)|drainage\.|traffic_control\.marking)/
const walk=o=>o.code===PAVING&&!o.options.site
const ground=o=>/^(road|crossing|curb|drainage|water)\./.test(o.code)||o.code===PAVING||o.options.drawingKind==='space'
const level=o=>o.position[2]||0
const meets=(a,b,slack=EPS)=>Math.min(a[2],b[2])-Math.max(a[0],b[0])>slack&&Math.min(a[3],b[3])-Math.max(a[1],b[1])>slack
const has=(b,[x,y])=>x>=b[0]&&x<=b[2]&&y>=b[1]&&y<=b[3]
const bounds=o=>root.AtlasConstraints.bounds(o)
// The ground it covers. A crossing covers its whole square, and the bounds of the
// other sets are a single point.
const covers=o=>root.AtlasSetFit?.is(o.code)?root.AtlasSetFit.boxes(o):[bounds(o)]
// A point counts as well: a bus stop and a set of signals have no size of their own.
const around=(o,b,mm)=>covers(o).some(c=>meets(c,[b[0]-mm,b[1]-mm,b[2]+mm,b[3]+mm],-EPS))

// The streets and sidewalks over the stream that are no bridge.
function misfits(stream,objects){
 const {x,half}=S.shape(stream),whole=[-x,-half,x,half],bad=new Set(),along=stream.rotation%180
 const rows=objects.filter(o=>o.instanceId!==stream.instanceId&&Math.abs(level(o)-level(stream))<=EPS&&(walk(o)||
  o.code.startsWith('road.')&&o.code!=='road.island'&&!o.options.mount||o.options.drawingKind==='space'))
  .flatMap(o=>covers(o).map(b=>({o,b:S.inward(stream,b)}))).filter(r=>meets(r.b,whole))
 for(const {o} of rows)if(o.options.mapAngleDeg||!walk(o)&&(o.code!==ROAD||o.rotation%180===along))bad.add(o)
 for(let size=-1;size!==bad.size;){
  size=bad.size
  const left=rows.filter(r=>!bad.has(r.o)),edges=[...new Set(left.flatMap(r=>[r.b[0],r.b[2]]).map(n=>Math.max(-x,Math.min(x,n))))].sort((a,b)=>a-b)
  let run=[]
  const end=()=>{
   if(run.length&&run.at(-1).to-run[0].from>WIDEST){
    const list=run.flatMap(c=>c.here),long=list.filter(r=>r.b[2]-r.b[0]>WIDEST)
    for(const r of long.length?long:list)bad.add(r.o)
   }
   run=[]
  }
  for(const [i,to] of edges.entries()){
   const from=edges[i-1]
   if(!i||to-from<=EPS)continue
   const here=left.filter(r=>r.b[0]<to-1&&r.b[2]>from+1).sort((p,q)=>p.b[1]-q.b[1]),slabs=here.filter(r=>walk(r.o))
   const across=list=>list.reduce((reach,{b})=>b[1]<=reach+EPS?Math.max(reach,b[3]):reach,-half)>=half-EPS
   // A sidewalk that runs on below a street has to end at the water as well.
   for(const list of [here,slabs])if(list.length&&!across(list))for(const r of list)bad.add(r.o)
   if(here.length&&here.every(r=>walk(r.o)))run.push({from,to,here})
   else end()
  }
  end()
 }
 return [...bad]
}
// What is left of a street that reaches over one bank only: it ends at the water.
// One that hardly shows then is no use, so it stays in the way.
const SHORTEST=2000
function blunt(stream,o){
 if(o.code!==ROAD||o.options.mapAngleDeg||o.rotation%180===stream.rotation%180)return null
 const i=stream.rotation%180?0:1,b=bounds(o),box=bounds(stream),before=box[i]-b[i],behind=b[i+2]-box[i+2]
 const [lo,hi]=before>behind?[b[i],box[i]]:[box[i+2],b[i+2]]
 if(Math.min(before,behind)>EPS||hi-lo<SHORTEST)return null
 const end={...o,position:[...o.position],options:{...o.options,lengthMm:Math.round(hi-lo)}}
 end.position[i]=(lo+hi)/2
 delete end.options.repeat
 return end
}
// What a stream has to pass, with the ground each of them takes.
function walls(stream,objects){
 const rules=root.AtlasConstraints,box=bounds(stream),list=[]
 const near=objects.filter(o=>o.instanceId!==stream.instanceId&&!o.options.mount&&around(o,box,0))
 for(const o of near)if(rules.isBuilding(o)&&!(rules.isMountain(o)&&!o.options.mapAngleDeg)||S.supports(o)&&Math.abs(level(o)-level(stream))<=EPS)
  if(o.options.mapAngleDeg?rules.overlapArea(stream,o)>1:rules.pieces(o).some(b=>meets(b,box)))list.push(o)
 const wrong=misfits(stream,near)
 list.push(...wrong.filter(o=>(!walk(o)||o.options.mapAngleDeg)&&!blunt(stream,o)))
 const bridges=objects.filter(o=>root.AtlasOverpass.supports(o)).map(o=>({o,legs:feetOf(o,objects)})).filter(r=>r.legs.some(b=>meets(b,box)))
 return bridges.length?list.concat(bridges.filter(r=>beneath(r.o,[stream,...near.filter(q=>!wrong.includes(q))],r.legs)).map(r=>r.o)):list
}
// Beside a raised lot its stairs stand further out. Their own place counts as well:
// they are there again once the lot is lowered, or cut by the stream itself.
const feetOf=(bridge,objects)=>[...new Set([bridge,root.AtlasOverpass.among(objects)(bridge)])].flatMap(root.AtlasOverpass.legs)
// The stream over which a footbridge would put its stairs or its piers.
function beneath(bridge,objects,legs=feetOf(bridge,objects)){
 return objects.find(o=>S.supports(o)&&legs.some(b=>meets(b,bounds(o)))&&
  S.cut(o,objects).open.some(b=>legs.some(leg=>meets(b,S.inward(o,leg)))))
}
// The edges around it that it can meet along axis i: the sides of a lot that it runs
// through, and whatever it can lie beside. Each with the sides that would meet it.
function edges(entry,objects,i){
 const rules=root.AtlasConstraints,box=bounds(entry),j=1-i,ends=root.AtlasPlots.ends
 const near=objects.filter(o=>o.instanceId!==entry.instanceId&&!o.options.mapAngleDeg&&around(o,box,30000)).map(o=>({o,b:bounds(o)}))
 return near.flatMap(row=>{
  const {o,b}=row,lot=root.AtlasPlots.isLot(o)
  if(Math.min(b[j+2],box[j+2])-Math.max(b[j],box[j])<-EPS)return []
  if(!lot&&(!rules.isBuilding(o)||rules.isMountain(o))&&!S.supports(o)&&!walk(o)&&(o.code!==ROAD||(o.rotation%180?1:0)===i))return []
  return [i,i+2].filter(k=>ends(row,near,k)).map(k=>({at:b[k],side:lot?k:(k+2)%4}))
 })
}
// The spot nearest to the hand. `reach` is how far its edges look for a line,
// 0 leaves the exact spot. `limit` is how far it steps aside, along x and y.
function snap(objects,entry,{reach=0,limit}={}){
 const own=()=>bounds(pose),v=entry.rotation%180?0:1,pose={...entry,position:[...entry.position]},lines=[]
 if(reach)for(const i of [v,1-v]){
  const b=own(),[best]=edges(pose,objects,i).map(({at,side})=>({at,by:at-b[side]})).filter(e=>Math.abs(e.by)<=reach).sort((p,q)=>Math.abs(p.by)-Math.abs(q.by))
  pose.position[i]+=best?best.by:Math.round(b[i]/GRID)*GRID-b[i]
  if(best){
   const c=own(),end=n=>i?[n,best.at,level(entry)]:[best.at,n,level(entry)]
   lines.push([end(c[1-i]),end(c[3-i])])
  }
 }
 const first=walls(pose,objects)[0]
 if(!first)return {entry:pose,lines}
 const b=own(),span=limit||[0,1].map(i=>(b[i+2]-b[i])/2+ASIDE),hard=objects.filter(o=>o.instanceId!==entry.instanceId&&around(o,b,Math.max(...span)))
 const steps=i=>{
  const list=[0]
  for(const o of hard){
   if(root.AtlasPlots.isLot(o))continue
   for(const c of root.AtlasPlots.takes(o)){
    list.push(c[i]-b[i+2],c[i+2]-b[i])
    if(o.code===ROAD&&i===v)list.push(c[i]-b[i],c[i+2]-b[i+2])
   }
  }
  return [...new Set(list)].filter(n=>Math.abs(n)<=span[i])
 }
 const across=steps(1),spots=steps(0).flatMap(x=>across.map(y=>[x,y])).sort((p,q)=>Math.hypot(...p)-Math.hypot(...q))
 for(const [x,y] of spots.slice(1,400)){
  const next={...pose,position:[pose.position[0]+x,pose.position[1]+y,pose.position[2]]}
  if(!walls(next,hard).length)return {entry:next,lines:[],aside:first}
 }
 return {entry:pose,lines:[],issue:{o:first}}
}
// Turned so that a walk on one side lies on the far one, where it is seen.
// `eye` is the direction from the drawing to whoever looks at it.
const facing=(rotation,eye)=>root.AtlasBearing.rot(eye,-rotation)[1]<0?(rotation+180)%360:rotation
// Drawn from the pressed point to the hand, along the nearer axis. It ends in
// front of whatever is in its way there, or begins behind it. From the end of
// another stream, or up to one, it takes the line, width and walk of that one.
function stretch(objects,entry,from,to,{reach=0,eye=[1,1]}={}){
 const {min,max}=root.AtlasSizes.axes(S.code)[0],u=Math.abs(to[0]-from[0])>=Math.abs(to[1]-from[1])?0:1,v=1-u,s=to[u]<from[u]?-1:1
 const tip=(p,side)=>{
  if(reach)for(const o of objects)if(S.supports(o)&&o.rotation%180===u*90&&level(o)===level(entry)){
   const b=bounds(o),at=b[side>0?u+2:u]
   if(p[v]>b[v]&&p[v]<b[v+2]&&Math.abs(p[u]-at)<=NEAR)return {o,at}
  }
 }
 const head=tip(from,s),tail=tip(to,-s),mate=(head||tail)?.o,sizes=root.AtlasSizes.of(S.code,entry.options),base=[...from]
 if(mate){
  const {depthMm,walk}=root.AtlasSizes.of(S.code,mate.options)
  Object.assign(sizes,{depthMm,walk:walk==='stones'?'both':walk})
  base[v]=mate.position[v]
 }
 const rotation=mate?mate.rotation:facing(u*90,eye),pose=(start,mm)=>{
  const position=[...base]
  position[u]=start+s*mm/2
  return {...entry,position,rotation,options:root.AtlasSizes.read(S.code,{...sizes,widthMm:mm})}
 }
 const lines=edges(pose((from[u]+to[u])/2-s*min/2,min),objects,u).map(e=>e.at)
 const meet=n=>reach?lines.filter(at=>Math.abs(at-n)<=reach).sort((a,b)=>Math.abs(a-n)-Math.abs(b-n))[0]??Math.round(n/GRID)*GRID:n
 const stop=tail?tail.at:meet(to[u]),limit=[0,0],slack=mate?0:reach
 const rest=start=>Math.min(max,Math.max(min,Math.round((stop-start)*s/GRID)*GRID))
 limit[v]=sizes.depthMm/2+ASIDE
 const first=head?head.at:meet(from[u])
 for(let start=first,long=rest(start);;){
  const result=snap(objects,pose(start,long),{reach:slack,limit:[1,1]})
  if(!result.issue)return result
  const taken=walls(result.entry,objects).map(o=>[bounds(o)[u],bounds(o)[u+2]].map(n=>(n-start)*s).sort((a,b)=>a-b))
  const free=Math.floor(Math.min(...taken.map(t=>t[0]))/GRID)*GRID
  if(free>=min&&free<long){long=free;continue}
  // Pressed on a house or right in front of it, it begins behind it.
  const next=start+s*Math.ceil(Math.max(...taken.filter(t=>t[0]<min).map(t=>t[1]))/GRID)*GRID
  if((next-start)*s>0&&(stop-next)*s>=min){start=next;long=rest(start);continue}
  return snap(objects,pose(first,rest(first)),{reach:slack,limit})
 }
}

// The ground something stands on, half as wide and half as deep as seen here.
function foot(stream,item){
 if(item.code.startsWith('people.'))return [200,200]
 const b=root.AtlasConstraints.base(item),half=[(b[2]-b[0])/2,(b[3]-b[1])/2]
 return stream.rotation%180?half.reverse():half
}
const tall=item=>(item.options.heightMm||root.ATLAS.items[item.code]?.design?.dimensions?.[2]||0)>S.clear
const person=o=>o.code.startsWith('people.')
// The nearest place for it on the walk, away from the stairs and, if it is tall,
// from the bridges. Whoever walks may stand on the stairs and the stepping stones as well.
function berth(stream,c,item,limit=Infinity){
 const [x,y]=S.local(stream,item.position),[hx,hy]=foot(stream,item),spots=[]
 const crown=tall(item)&&(root.ATLAS.items[item.code].design.dimensions[0]||0)/4
 const under=crown===false?[]:c.decks.map(b=>[b[0]-crown,b[2]+crown])
 for(const side of c.sides){
  const lo=side<0?-c.wall:c.b,hi=side<0?c.a:c.wall,flight=c.flights.find(f=>f.side===side)
  const stairs=flight&&[Math.min(flight.x0,flight.x1),Math.max(flight.x0,flight.x1)]
  const rows=person(item)||!flight?[{y:[lo+hy,hi-hy],holes:under}]:
   [{y:[lo+hy,hi-hy],holes:[...under,[stairs[0]-hx,stairs[1]+hx]]},{y:side<0?[flight.y1+hy,hi-hy]:[lo+hy,flight.y0-hy],holes:under}]
  for(const {y:[a,b],holes} of rows){
   if(b<a-1)continue
   const free=root.AtlasPlots.carve([-c.x+hx,0,c.x-hx,10],holes.map(h=>[h[0],-1,h[1],11]))
   for(const f of free)spots.push([Math.max(f[0],Math.min(f[2],x)),Math.max(a,Math.min(b,y))])
  }
 }
 if(person(item)&&c.ford.length){
  const [l,t,r]=c.ford[0]
  spots.push([Math.max(l+hx,Math.min(r-hx,x)),Math.max(t+hy,Math.min(c.ford.at(-1)[3]-hy,y))])
 }
 const [best]=spots.map(p=>({p,far:Math.hypot(p[0]-x,p[1]-y)})).sort((p,q)=>p.far-q.far)
 if(!best||best.far>limit)return
 const [u,w]=S.world(stream,best.p),z=S.floor(stream,c,[u,w])?.z
 return z!=null&&{...item,position:[Math.round(u),Math.round(w),z+(item.options.liftMm||0)]}
}
// Whether something is well placed down there. A hand may put it anywhere.
function stands(stream,c,item){
 const f=S.floor(stream,c,item.position),[x]=S.local(stream,item.position)
 return !!f&&f.kind!=='water'&&(f.kind==='walk'||person(item))&&!(tall(item)&&c.decks.some(b=>x>b[0]&&x<b[2]))
}
// The stream in which something would hang in the air or stand in the water.
function afloat(objects,item){
 if(item.options.mount||!objects.some(S.supports))return
 return objects.find(o=>{
  if(!S.supports(o)||!S.contains(o,item.position))return false
  const c=S.cut(o,objects),z=level(item)-(item.options.liftMm||0),open=c.open.some(b=>has(b,S.local(o,item.position)))
  return (open||z<level(o)-1000)&&!(L.carries(o,item.code)&&stands(o,c,item)&&Math.abs(S.floor(o,c,item.position).z-z)<=10)
 })
}
// Where it goes from there: down on the walk, or else on to the bank. If a house
// stands on the nearer one, it goes to the other side.
function ashore(objects,item,layout){
 if(ground(item)||root.AtlasConstraints.isBuilding(item))return
 const stream=afloat(objects,item)
 if(!stream)return
 const on=L.carries(stream,item.code)&&berth(stream,S.cut(stream,objects),item)
 if(on)return on.position
 const near=bank(stream,item,objects,layout),free=position=>!root.AtlasConstraints.check(objects.filter(o=>!S.supports(o)),null,{...item,position})
 const far=!free(near)&&bank(stream,item,objects,layout,true)
 return far&&free(far)?far:near
}
// On the ground that lies there, a raised lot as well.
function bank(stream,item,objects,layout,over){
 const [x,y]=S.local(stream,item.position),{half,x:end}=S.shape(stream),[hx,hy]=foot(stream,item)
 const across=over||half-Math.abs(y)<=end-Math.abs(x)||Math.abs(y)>half,side=n=>n<0?-1:1
 const at=S.world(stream,across?[x,side(y)*(over?-1:1)*(half+hy)]:[side(x)*(end+hx),y]).slice(0,2).map(Math.round)
 return [...at,root.AtlasGround.surface(objects,at,item.instanceId,layout).z+(item.options.liftMm||0)]
}
// Whoever stood in the old stream is at the same distance from the wall in the new
// one, and at the same place along it.
function along(origin,entry){
 const a=S.shape(origin),b=S.shape(entry),turn=(entry.rotation-origin.rotation+360)%360
 return o=>{
  const [x,y]=S.local(origin,o.position),[u,v]=S.world(entry,[x,Math.sign(y)*Math.max(0,b.wall-a.wall+Math.abs(y))])
  return {...o,options:{...o.options},rotation:(o.rotation+turn)%360,position:[u,v,o.position[2]+level(entry)-level(origin)]}
 }
}
// The scene with the stream in this place. `origin` is how it was before.
function plan(objects,entry,{origin,fresh}={}){
 const rules=root.AtlasConstraints,M=root.AtlasMounts,box=bounds(entry),others=objects.filter(o=>o.instanceId!==entry.instanceId)
 const [wall]=walls(entry,others)
 if(wall)return {issue:{o:wall}}
 let rest=others
 const cleared=[],shifted=[],removed=[],ended=[],pieces=new Set()
 const drop=o=>{
  rest=rest.filter(q=>q!==o&&(!q.options.mount||M.rootId(q.options.mount.id)!==o.instanceId))
  cleared.push(others.find(q=>q.instanceId===o.instanceId))
 }
 for(let wrong;(wrong=misfits(entry,rest)).length;)for(const o of wrong){
  const end=blunt(entry,o)
  if(end){
   const was=rest
   ended.push(end)
   rest=rest.map(q=>q===o?end:q)
   M.rebindRoads(rest,[o],[end])
   for(const q of rest.filter(q=>was.includes(q)&&q.options.mount&&M.rootId(q.options.mount.id)===o.instanceId))drop(q)
   continue
  }
  const parts=root.AtlasSetFit.trim(o,[box],fresh)
  for(const p of parts)pieces.add(p.instanceId)
  if(!removed.some(q=>q.instanceId===o.instanceId))removed.push(o)
  rest=rest.flatMap(q=>q===o?parts:[q])
  for(let seam;(seam=M.splitSupport(rest,o,parts));)drop(rest.find(q=>q.instanceId===seam.blockerId))
 }
 const thin=new Set(root.AtlasPlots.slivers(rest.filter(o=>walk(o)&&!o.options.mapAngleDeg),pieces))
 rest=rest.filter(o=>!thin.has(o))
 const c=S.cut(entry,rest),riders=new Set(origin?L.riders(objects,origin).map(o=>o.instanceId):[]),carry=origin&&along(origin,entry)
 const open=p=>c.open.some(b=>has(b,S.local(entry,p)))
 // On the ground that the stream cuts, also up on a raised lot.
 let was
 const stood=o=>Math.abs(level(o)-level(entry))<=400||Math.abs(level(o)-root.AtlasGround.surface(others,o.position,o.instanceId,was??=root.AtlasGround.context(others)).z)<=400
 for(const o of rest.slice()){
  const rides=riders.has(o.instanceId)
  if(!rest.includes(o)||o.options.mount||o.code===PAVING||o.code.startsWith('road.')||rules.isBuilding(o)||!rides&&!around(o,box,NEAR))continue
  const put=next=>{
   rest=rest.map(q=>q===o?next:q)
   if(!rides)shifted.push(next)
  }
  if(rides||open(o.position)&&stood(o)){
   const next=rides?carry(o):o,on=L.carries(entry,o.code)&&(stands(entry,c,next)?{...next,position:[next.position[0],next.position[1],S.floor(entry,c,next.position).z+(next.options.liftMm||0)]}:berth(entry,c,next,rides?Infinity:NEAR))
   // Without a walk whoever stood on it goes up to the street.
   const up=!on&&rides&&{...next,position:bank(entry,next,rest)}
   if(on)put(on)
   else if(up&&!rules.check(rest.filter(q=>!S.supports(q)),o,up))put(up)
   else drop(o)
   continue
  }
  if(!stood(o)||!rules.roadside(o))continue
  // It stands on the bank, but too close to the edge.
  const [x,y]=S.local(entry,o.position),[hx,hy]=foot(entry,o)
  if(!c.open.some(b=>meets(b,[x-hx,y-hy,x+hx,y+hy],50)))continue
  const next={...o,position:bank(entry,o,rest)}
  // A sign stays at street level, except on a raised lot.
  if(!root.AtlasGround.mounted(o.code)){next.position[2]=o.position[2];root.AtlasGround.putOn(rest,next)}
  if(rules.check(rest.filter(q=>!S.supports(q)),o,next))drop(o)
  else put(next)
 }
 for(const o of rest)if(flat.test(o.code)&&!o.options.mount&&open(o.position))drop(o)
 const next=rest.map(o=>({...o,options:{...o.options},position:[...o.position]})),here=objects.findIndex(o=>o.instanceId===entry.instanceId)
 next.splice(here<0?next.length:next.findIndex(o=>objects.indexOf(others.find(q=>q.instanceId===o.instanceId))>here)>>>0,0,entry)
 root.AtlasGround.settleMany(next,[entry,...origin?[origin]:[],...removed,...ended,...next.filter(o=>pieces.has(o.instanceId)),...cleared,...shifted])
 return {objects:next,entry:next.find(o=>o.instanceId===entry.instanceId),riders,cleared,shifted,slabs:removed.length,ended:ended.length}
}
// Part of a bridge has gone. A street or a sidewalk that is left over the water
// ends at the bank, and a footbridge with its stairs over the water goes too.
function retreat(before,objects,fresh){
 const M=root.AtlasMounts
 let rest=objects
 for(const stream of objects.filter(S.supports)){
  const wrong=misfits(stream,rest),box=bounds(stream),i=stream.rotation%180?0:1,was=rest
  for(const o of wrong)if(o.code===ROAD&&!o.options.mapAngleDeg&&o.rotation%180!==stream.rotation%180){
   const b=bounds(o),[lo,hi]=box[i]-b[i]>b[i+2]-box[i+2]?[b[i],box[i]]:[box[i+2],b[i+2]]
   const end={...o,position:[...o.position],options:{...o.options,lengthMm:Math.round(hi-lo)}},bank=hi-lo<GRID?[]:[end]
   end.position[i]=(lo+hi)/2
   delete end.options.repeat
   rest=rest.flatMap(q=>q===o?bank:[q])
   M.rebindRoads(rest,[o],bank)
   rest=rest.filter(q=>!was.includes(q)||!q.options.mount||M.rootId(q.options.mount.id)!==o.instanceId)
  }
  // Its lifts and stairs follow the sidewalk that is left, so ask how it will stand there.
  const here=rest,fitted=o=>o.options.lift?root.AtlasOverpass.adapt(o,here,null,true):o
  const hangs=here.filter(o=>root.AtlasOverpass.supports(o)&&beneath(o,here)&&!beneath(o,before)&&beneath(fitted(o),here))
  if(hangs.length)rest=rest.filter(o=>!hangs.includes(o))
  if(wrong.length)rest=plan(rest,rest.find(o=>o.instanceId===stream.instanceId),{fresh}).objects||rest
 }
 return rest
}
Object.assign(S,{guide:'누른 채 끌어 그리세요.',hint:'하천은 직접 그린 거리에서 쓸 수 있어요. 지도와 공원 위에는 아직 놓을 수 없어요.',
 covers,misfits,blunt,walls,beneath,snap,facing,stretch,plan,retreat,afloat,ashore})
})(globalThis)
