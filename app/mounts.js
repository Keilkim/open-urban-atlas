// Fixed fittings are placed on real hosts. Keep the host ID and local contact,
// not an arbitrary Z offset. Coordinates are reconstructed after every edit.
globalThis.AtlasMounts=(()=>{
'use strict'
const R=globalThis.Recipes,G=globalThis.AtlasGround
const rot=globalThis.AtlasBearing?.rot||R.rot,angle=globalThis.AtlasBearing?.angle||(o=>o.rotation)
const signal='traffic_control.signal.',pole=signal+'pole',post='utility.pole',wire='utility.wire'
const camera='utility.camera',road='road.straight',mark='traffic_control.marking.'
const treeDrain='drainage.tree_pit'
// An entrance takes the place of three panels in the row of a site fence, with one
// left at either end or none.
const siteFence='street_furniture.construction_fence',siteGate='street_furniture.construction_gate',PANEL=2400
const gateSlots=host=>Array.from({length:Math.max(0,(host.options.repeat||1)-2)},(_,i)=>(i-((host.options.repeat||1)-3)/2)*PANEL)
const gateSlot=(host,x)=>gateSlots(host).sort((a,b)=>Math.abs(a-x)-Math.abs(b-x))[0]
const railing='building.rooftop.railing',roof=c=>c.startsWith('building.rooftop.')
const walls=['building.storefront','building.air_conditioner','building.awning','signage.store','signage.address','signage.banner']
const poles=[post,pole,'street_furniture.streetlight']
const sockets=new Map(R.expand(R.create('s',signal+'assembly',0,0)).parts
 .filter(p=>p.code!==pole).map(p=>[p.code,p.position]))
const label=c=>!c?'':sockets.has(c)?'신호등 지주':c==='utility.pole_attachment'?'전주':
 c===wire?'가까운 두 전주':c===camera?'기둥 또는 건물 외벽':roof(c)?'건물 옥상':
 walls.includes(c)?'건물 외벽':c===siteGate?'공사장 울타리':c===treeDrain?'가로수':c.startsWith(mark)?'차도':surfaceLabel(c)||''
const instruction=c=>c===wire?'전주를 두 개 놓고 한쪽을 누르면 가까운 전주와 연결돼요.':
 roof(c)&&c!=='building.rooftop.antenna'?'평평한 옥상이 있는 건물을 누르세요.':
 label(c)+'에만 설치할 수 있어요. '+(sockets.has(c)?'신호등 지주를 누르세요.':
 roof(c)||walls.includes(c)?'건물을 누르세요.':c===siteGate?'세 칸(7.2 m) 이상 이어진 울타리를 누르세요.':'설치할 곳을 누르세요.')
const dimensions=c=>globalThis.ATLAS.items[c].design.dimensions
const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const constrain=(v,span)=>clamp(v,-Math.max(0,span)/2,Math.max(0,span)/2)
// Custom silhouettes, landmarks and courts have no flat wall planes or roof sockets.
const building=p=>!p?.options?.drawingKind&&p?.code!=='landscape.mountain'&&!p?.code?.startsWith('landmark.')&&!globalThis.AtlasKits?.isYard(p?.code)&&globalThis.AtlasConstraints.isBuilding(p)
const pitches=['building.house','building.industrial']
const pitched=host=>pitches.includes(host.code)||!!globalThis.AtlasCivic?.bareRoof(host.options?.buildingType)
const rootId=id=>id.split('/')[0]
// Whoever is put on a bench sits down there and belongs to it. Seats are places along
// the bench, as drawn in art/more-mobility.js and art/mobility.js, `y` is where someone
// with a straight back sits, and `box` and `top` are what a hand can point at. `ends`
// tells past which ends (-1 left, 1 right) there is room for a pram or a wheelchair.
// The left one is place -1 and the right one the place after the last seat.
const sitter='people.sitting'
const benches={
 'street_furniture.bench':{seats:[-605,0,605],y:45,box:[-900,-307,900,306],top:900,ends:[-1,1]},
 'transit.bus_stop.shelter':{seats:[-276,364,1004,1644],y:-174,box:[-591,-520,1959,-70],top:913,ends:[-1]}
}
const onFoot={'people.walking':'pack','people.standing':'phone','people.running':'running'}
// Who takes how many places next to one another. A family of four moves up closer.
const pram='people.stroller',chair='people.wheelchair'
const crew={[pram]:2,[chair]:1,'people.dog_walker':1,'people.senior':1,'people.children':2,
 'people.accompanied_child':2,'people.family3':3,'people.family4':3}
const sits=o=>o.code===sitter||Object.hasOwn(onFoot,o.code)||Object.hasOwn(crew,o.code)
const seated=o=>sits(o)&&!!o.options?.mount
const places=o=>Array.from({length:crew[o.code]||1},(_,i)=>o.options.mount.seat+i)
// The first of the places someone can take on this bench, or none.
function rows(code,host){
 const {seats,ends}=benches[host.code],n=seats.length,left=ends.includes(-1),right=ends.includes(1)
 if(code===chair)return [...left?[-1]:[],...right?[n]:[]]
 if(code===pram)return [...left?[-1]:[],...right?[n-1]:[]]
 return Array.from({length:Math.max(0,n-(crew[code]||1)+1)},(_,i)=>i)
}
// How far along the bench that is, and how far in front of its back.
function seatPoint(code,host,seat){
 const {seats,y,box}=benches[host.code],n=seats.length
 const at=i=>i<0?seats[0]-605:i>=n?seats[n-1]+605:seats[i]
 if(code===chair)return [seat<0?box[0]-415:box[2]+415,y+70]
 const last=seat+(crew[code]||1)-1
 return [(at(seat)+at(last))/2,y]
}
const kindOf=code=>{const {version,sha256}=globalThis.ATLAS.items[code];return {code,version,sha256}}
const looks=code=>globalThis.AtlasSizes?.axes(code)?.find(a=>a.key==='look')
function wear(options,code,look){
 const axis=looks(code)
 delete options.look
 if(axis?.values.includes(look)&&look!==axis.length)options.look=look
}
// The same person sitting on that place of the bench. `was` is how they get up again.
// Who comes with others, a pram, a dog or on wheels stays the thing it is, and
// app/recipes.js draws it as it looks there.
function sit(item,host,seat){
 if(Object.hasOwn(crew,item.code)){
  const options={...item.options},mount=options.mount={id:host.instanceId,seat}
  for(const key of ['liftMm','mapRoadId','directionLocked'])delete options[key]
  return {...item,options,...pose(item.code,mount,host,null,options)}
 }
 const was=item.code===sitter?item.options.mount?item.options.mount.was:undefined:item.code
 const options={...item.options,seat:'bench'},look=item.options.look||onFoot[item.code]||looks(sitter)?.length
 for(const key of ['liftMm','mapRoadId','directionLocked'])delete options[key]
 wear(options,sitter,look==='phone'?'long':look)
 const mount=options.mount={id:host.instanceId,seat,...(was?{was}:{})}
 return {...item,...kindOf(sitter),options,...pose(sitter,mount,host,null,options)}
}
// The same clothes in another pose, on foot or on a block.
function posed(item,code){
 const options={...item.options},look=options.look||onFoot[item.code]||looks(item.code)?.length
 for(const key of ['seat','hand'])delete options[key]
 wear(options,code,code==='people.standing'?look==='long'?'phone':look:look==='phone'?'long':look)
 return {...item,...kindOf(code),options}
}
function rise(item){
 if(Object.hasOwn(crew,item.code)&&item.options.mount){
  const options={...item.options}
  for(const key of ['mount','mapAngleDeg'])delete options[key]
  return {...item,options}
 }
 const mount=item.code===sitter&&item.options.mount
 if(!mount)return item
 const code=mount.was||sitter,options={...item.options},look=options.look||looks(sitter)?.length
 for(const key of ['mount','seat','mapAngleDeg'])delete options[key]
 wear(options,code,code==='people.standing'&&look==='long'?'phone':look)
 return {...item,...kindOf(code),options}
}
// The bench in the hand's line of sight and the free place on it nearest to the hand.
// `at` gives the point under the hand at a height. Nobody free: `full`. `open` may
// refuse a place past the end of the bench, where something else stands.
function seatAt(at,hosts,objects,self,slack=0,code=sitter,open=()=>true){
 let best
 for(const host of hosts){
  const bench=benches[host.code]
  if(!bench)continue
  const z=host.position[2],a=local(host,[...at(z).slice(0,2),z]),b=local(host,[...at(z+bench.top).slice(0,2),z])
  let [l,t,r,d]=bench.box
  // Someone on wheels is led there from beside the bench as well.
  if(code===chair){if(bench.ends.includes(-1))l-=850;if(bench.ends.includes(1))r+=850}
  let from=0,to=1
  for(const [i,lo,hi] of [[0,l-slack,r+slack],[1,t-slack,d+slack]]){
   const step=b[i]-a[i]
   if(Math.abs(step)<1e-6){if(a[i]<lo||a[i]>hi)to=-1;continue}
   const [u,v]=[(lo-a[i])/step,(hi-a[i])/step].sort((p,q)=>p-q)
   from=Math.max(from,u);to=Math.min(to,v)
  }
  if(from>to||best&&to<=best.to)continue
  const k=480/bench.top,x=a[0]+(b[0]-a[0])*k
  const free=freeRows(code,host,objects,self,open),far=i=>Math.abs(seatPoint(code,host,i)[0]-x)
  free.sort((i,j)=>far(i)-far(j))
  best={host,to,seat:free[0],full:!free.length}
 }
 return best
}
function freeRows(code,host,objects,self,open=()=>true){
 const taken=new Set(objects.filter(o=>o.instanceId!==self&&seated(o)&&o.options.mount.id===host.instanceId).flatMap(places)),n=benches[host.code].seats.length
 return rows(code,host).filter(first=>places({code,options:{mount:{seat:first}}}).every(i=>!taken.has(i)&&(i>=0&&i<n||open(host,i))))
}
// Things that belong to one another: a lamp to its post, a sign to its wall, whoever
// sits to the bench. What lies on a street or a sidewalk only lies there.
const bonded=o=>!!o?.options?.mount&&!(surface(o.code)&&o.code!==bolt)&&!o.code.startsWith(mark)
function accepts(code,host){
 if(sits({code}))return Object.hasOwn(benches,host?.code)
 if(!host||!label(code))return false
 const c=host.code
 if(surface(code))return surfaceAccepts(code,host)
 if(code===siteGate)return c===siteFence&&(host.options.repeat||1)>=3
 if(code===treeDrain)return globalThis.AtlasAvenue.isTree(c)
 if(sockets.has(code))return c===pole
 if(code===wire||code==='utility.pole_attachment')return c===post
 if(code===camera&&poles.includes(c))return true
 if(code.startsWith(mark))return [road,'road.alley',R.junction].includes(c)
 // The unfinished frame has neither finished walls nor a rooftop.
 return c!=='building.construction'&&building(host)&&(!roof(code)||!pitched(host)||code==='building.rooftop.antenna'&&!host.options?.buildingType)
}
// Static illustrations include rooftop equipment in their catalogue heights.
// Match the terrace and wall planes in art/city.js and art/more-city.js.
const shells={
 'building.commercial':[7780,4930,8098,-145],'building.villa':[7340,4860,10353,-180],
 'building.apartment':[20000,9300,34341],'building.office':[13800,10920,25087],
 'building.school':[22400,8480,13437],'building.house':[7760,6100,7264],
 'building.industrial':[14740,9900,7824],'building.public':[30000,16800,12000,-1600]
}
function shell(host){
 if(host.options.buildingType)return globalThis.AtlasBuildings.host(host.options)
 const [w,d,top,y=0]=shells[host.code]
 // A building that was pulled larger or smaller moves its walls by as much.
 const [a=0,b=0,c=0]=(globalThis.AtlasSizes?.axes(host.code)||[]).map(i=>(host.options[i.key]??i.length)-i.length)
 return [{x:0,y,w:w+a,d:d+b,top:top+c}]
}
function roofSpot(host,b,m,w,d){
 const x=constrain(m.x,b.w-w-420),y=pitches.includes(host.code)?0:constrain(m.y,b.d-d-420)
 if(!host.options.buildingType)return [x,y]
 // The closest unobstructed centre is either the pointer or the boundary
 // of an existing rooftop unit expanded by the fitting's half-size.
 const blocks=globalThis.AtlasBuildings.equipment(host.options,b).map(q=>({
  x:q.x-b.x,y:q.y-b.y,w:(q.w+w)/2+40,d:(q.d+d)/2+40}))
 let best,distance=Infinity
 for(const a of [x,...blocks.flatMap(q=>[q.x-q.w,q.x+q.w])]){
  if(2*Math.abs(a)+w+420>b.w)continue
  for(const t of [y,...blocks.flatMap(q=>[q.y-q.d,q.y+q.d])]){
   if(2*Math.abs(t)+d+420>b.d)continue
   if(blocks.some(q=>Math.abs(a-q.x)<q.w-.001&&Math.abs(t-q.y)<q.d-.001))continue
   const dist=Math.hypot(a-x,t-y)
   if(dist<distance){best=[a,t];distance=dist}
  }
 }
 return best
}
const local=(host,point)=>rot(point.map((v,i)=>v-host.position[i]),-angle(host))
// Intersect the view ray with the two visible walls and the terrace. The
// nearest apartment block wins in a compound. Store the face in local axes.
function buildingContact(host,code,point,view){
 const blocks=shell(host),[x,y]=local(host,point)
 const [sx,sy]=rot([1,1],45-view-angle(host))
 // sx,sy are the offsets per millimetre of height. A wall parallel to
 // the view ray is never a target, including at an exact diagonal.
 const crossing=(x,span,step)=>step?(Math.sign(step)*span/2-x)/step:Infinity
 let best,score=Infinity,nearest=-Infinity
 for(const [i,b] of blocks.entries()){
  const a=x-b.x,t=y-b.y
  const dx=crossing(a,b.w,sx),dy=crossing(t,b.d,sy)
  const level=clamp(Math.min(dx,dy),0,b.top)
  const u=a+level*sx,v=t+level*sy
  const distance=Math.hypot(Math.max(0,Math.abs(u)-b.w/2),Math.max(0,Math.abs(v)-b.d/2))
  // When two towers overlap on screen, several intersections may have
  // zero miss distance. The highest point on the ray is in front.
  if(distance>score+.001||Math.abs(distance-score)<=.001&&level<=nearest)continue
  score=distance;nearest=level
  const face=dx<dy?(sx>0?270:90):(sy>0?0:180)
  const along=R.rot([u,v],-face)[0]
  best=roof(code)&&code!==railing?
   {block:i,x:Math.round(u),y:Math.round(v)}:
   {block:i,face,x:Math.round(along),z:Math.round(level)}
 }
 return best
}
function markingContact(host,point){
 const [a,b]=local(host,point)
 const turn=host.code===R.junction&&Math.abs(b)>Math.abs(a)?90:0
 const [x,y]=R.rot([a,b],-turn)
 return {x,y,face:turn}
}
// A new bend can cut away the end where a marking used to fit. The outer
// kerb is an ellipse in AtlasRoadJoins. Solve it at the marking's far edge
// so the whole glyph stays on the same lane and the same axis.
function markPosition(joins,x,y,length,width,half,extent){
 const limit=length/2-half
 const fit=lane=>{
  let lo=-limit,hi=limit
  for(const a of joins.arcs){
   if(a.kind!=='bend')continue
   const ratio=(width/2+a.r-a.sign*lane+extent)/(width+a.r)
   const room=(2*a.cross+a.r)*Math.sqrt(Math.max(0,1-ratio*ratio))
   const cap=a.cross+a.r-room+half+12
   if(a.along>0)lo=Math.max(lo,a.mid+cap)
   else hi=Math.min(hi,a.mid-cap)
  }
  if(lo<=hi)return [clamp(x,lo,hi),lane]
 }
 return fit(y)||fit(0)||[0,0]
}
// A detail retains a point on its support, in that support's local axes.
// Distinct from a model's arbitrary vertical lift. The fourth value, face,
// is the rotation of the local working axes relative to the support.
const paving='sidewalk.paving',border='sidewalk.border',opening='drainage.curb_opening'
const inlet='drainage.inlet',zebra='crossing.zebra',deck='crossing.raised_deck'
const curve='road.curve',bus='road.lane.bus',bolt='micro_detail.fastener',high='curb.straight.high'
const walk=c=>c==='sidewalk.tactile.line'||c==='sidewalk.tactile.dot'
const pavement=c=>['micro_detail.paving_crack','micro_detail.patch','micro_detail.stain'].includes(c)
const surfaces=new Map([
 [border,'보도 가장자리'],[opening,'높은 연석'],[inlet,'차도 가장자리'],
 [zebra,'차도'],[deck,'차도'],[bus,'차도'],[bolt,'기둥 또는 설비함']
])
const surface=c=>surfaces.has(c)||walk(c)||pavement(c)
const surfaceLabel=c=>walk(c)?'보도':pavement(c)?'차도 또는 보도':surfaces.get(c)
const roadHost=h=>h.code===road||h.code===R.junction||h.code==='road.alley'
const walkHost=h=>h.code===R.junction||h.code===paving&&!h.options.site
function surfaceAccepts(c,h){
 if(c===bolt)return poles.includes(h.code)||['utility.cabinet','street_furniture.bollard','transit.bus_stop.sign'].includes(h.code)
 if(c===opening)return h.code===high||walkHost(h)
 if(c===inlet&&h.code===curve)return true
 if(c===border||walk(c))return walkHost(h)
 if(pavement(c))return roadHost(h)||walkHost(h)
 if(c===bus||c===deck||c===zebra)return h.code===road||h.code===R.junction
 return roadHost(h)
}
const world=(h,offset)=>rot(offset,angle(h)).map((v,i)=>v+h.position[i])
const worldHit=(h,x,y)=>G.support(h,world(h,[x,y]))
const roadHalf=h=>(h.code==='road.alley'?dimensions(h.code)[1]:h.options.roadWidthMm||7200)/2
const halfDepth=h=>(h.options.walkWidthMm||3000)/2
const halfTile=h=>(h.options.lengthMm||3000*(h.options.repeat||1))/2
const inwardFace=(axis,sign)=>axis==='x'?(sign>0?270:90):(sign>0?0:180)
function surfaceContact(code,host,point,view,rotation){
 const m={id:host.instanceId,x:0,y:0,face:0}
 if(code===bolt)return m
 let [x,y,z]=local(host,point)
 if(host.code===curve){
  // Legacy quarter road in art/more-ground.js. The annulus centre lies at
  // the lower-left corner of the bounding square. Keep the clicked bank.
  const u=x+5550,v=y+5550,r=Math.hypot(u,v)
  if(u<0||v<0||r<3900||r>11100||Math.min(r-3900,11100-r)>1000)return
  return {...m,x:Math.min(u,v),y:r>7500?1:-1,face:u>v?90:0}
 }
 // The hit on a raised surface projects back onto the base plane. Move it
 // along the view ray to the drawn slab before choosing an edge or cell.
 const walkable=walkHost(host)&&(host.code===paving||worldHit(host,x,y)?.priority!==1)
 const height=walkable?(worldHit(host,x,y)?.z??host.position[2]+(host.options.walkHeightMm??150))-host.position[2]-z:0
 if(height){
  const [dx,dy]=rot([height,height],45-view-angle(host))
  x+=dx;y+=dy
 }
 if(code===border||code===opening){
  let distance=Infinity
  const edge=(axis,sign,limit)=>{
   const d=Math.abs((axis==='x'?x:y)*sign-limit)
   if(d<distance){distance=d;m.face=inwardFace(axis,sign)}
  }
  if(host.code===R.junction){
   if(Math.abs(x)>Math.abs(y))edge('y',-Math.sign(y),-roadHalf(host))
   else edge('x',-Math.sign(x),-roadHalf(host))
  }else if(host.code===high)distance=0
  else if(code===opening){
   for(const e of host.contacts||[])edge(e.axis,e.sign,e.axis==='x'?halfTile(host):halfDepth(host))
  }else for(const sign of [-1,1]){
   edge('x',sign,halfTile(host));edge('y',sign,halfDepth(host))
  }
  if(distance>780)return
 }else if(walk(code)){
  if(!walkable)return
  m.face=((rotation??host.rotation)-host.rotation+360)%360
 }else if(roadHost(host)&&!(pavement(code)&&walkable)){
  if(host.code===R.junction){
   if(worldHit(host,x,y)?.priority!==1)return
   if(Math.abs(y)>Math.abs(x))m.face=90
  }
  if(code===inlet&&Math.abs(Math.abs(R.rot([x,y],-m.face)[1])-roadHalf(host))>1000)return
 }
 ;[m.x,m.y]=R.rot([x,y],-m.face)
 return m
}
// Preserve the raised lip and reject holes that would cut across a taper,
// a driveway, the return of a curve or the lowered part of a crosswalk.
function pavingEdge(code,h,m){
 const [w,d]=dimensions(code),half=w/2
 const turn=m.face,axis=turn%180?'x':'y',sign=[0,270].includes(turn)?1:-1
 const dir=[0,90].includes(turn)?1:-1
 const H=h.options.walkHeightMm??150
 if(h.code===high){
  if(!H)return
  return {offset:[constrain(m.x,1200*(h.options.repeat||1)-w),0,0],turn:0}
 }
 const junction=h.code===R.junction
 const end=junction?roadHalf(h)+15000:axis==='x'?halfDepth(h):halfTile(h)
 const lip=junction?-roadHalf(h):axis==='x'?halfTile(h):halfDepth(h)
 const x=constrain(m.x,2*end-w)
 if(junction&&Math.abs(x)-half<roadHalf(h)+G.settings(h).r)return
 const probe=t=>worldHit(h,...R.rot([t,lip-d/2],turn))
 const top=probe(x)
 if(!top||top.priority!==2)return
 const height=top.z-h.position[2]
 for(const t of [x-half+1,x+half-1]){
  const hit=probe(t)
  if(hit?.priority!==2||hit.z!==top.z)return
 }
 let base=height-150
 if(code===opening){
  if(!height)return
  if(!junction){
   const along=x*dir
   const edge=h.contacts?.find(e=>e.axis===axis&&e.sign===sign&&e.baseZ<H&&
    e.from<=along-half&&e.to>=along+half&&!e.cuts.some(c=>c.from-1200<along+half&&c.to+1200>along-half))
   if(!edge)return
   base=edge.baseZ
  }else base=0
 }
 return {offset:R.rot([x,lip-d/2,base],turn),turn}
}
// A right-angle-only scene cannot rotate a grate continuously. Choose
// the nearer tangent axis, then put the farthest outer (or nearest inner)
// corner on the exact circular edge instead of overhanging the roadway.
function curvedInlet(m,w,d){
 const outer=m.y>0,r=outer?11100:3900
 const u=clamp(m.x,w/2,r*Math.SQRT1_2)
 const a=u+(outer?1:-1)*w/2
 const v=Math.sqrt(r*r-a*a)+(outer?-1:1)*d/2
 const [x,y]=m.face?[v,u]:[u,v]
 return {offset:[x-5550,y-5550,0],turn:m.face}
}
// A new side road may occupy a previously valid inlet. Keep the original
// station in the file, but slide onto the nearest intact run on this bank.
function inletSlot(h,x,y,length,half){
 const limit=length/2-half
 const cuts=h.code===R.junction?[{from:-roadHalf(h)-G.settings(h).r,to:roadHalf(h)+G.settings(h).r}]:
  h.joins?.edges.filter(e=>e.sign===Math.sign(y))||[]
 const candidates=[x,...cuts.flatMap(e=>[e.from-half,e.to+half])]
 return candidates.filter(t=>Math.abs(t)<=limit&&!cuts.some(e=>e.from<t+half&&e.to>t-half))
  .sort((a,b)=>Math.abs(x-a)-Math.abs(x-b))[0]
}
function surfacePose(code,h,m,options){
 if(code===bolt){
  const box=h.code==='utility.cabinet'
  return {offset:box?[620,345,1640]:[0,105,0],turn:0}
 }
 if(code===opening||code===border)return pavingEdge(code,h,m)
 const junction=h.code===R.junction,turn=m.face
 let [x,y]=R.rot([m.x,m.y],turn)
 const [w,d]=dimensions(code)
 if(h.code===curve)return curvedInlet(m,w,d)
 if(walk(code)||h.code===paving||junction&&pavement(code)&&worldHit(h,x,y)?.priority===2){
  if(!junction){
   const a=turn%180?d:w,b=turn%180?w:d
   x=constrain(x,2*halfTile(h)-a)
   y=constrain(y,2*halfDepth(h)-b)
   if(walk(code)){
    const cell=t=>Math.round((t-300)/600)*600+300
    x=(h.options.repeat||1)%2?Math.round(x/600)*600:cell(x)
    // Keep a 600 mm grid measured from the curb, including odd widths.
    const sign=h.contacts?.find(e=>e.axis==='y')?.sign||-1
    const first=halfDepth(h)-300
    y=sign*(first-600*clamp(Math.round((first-sign*y)/600),0,Math.floor(2*first/600)))
   }
  }
  const hit=worldHit(h,x,y)
  if(hit?.priority!==2)return
  for(const a of [-1,1])for(const b of [-1,1]){
   const [u,v]=R.rot([a*(w/2-1),b*(d/2-1)],turn)
   const test=worldHit(h,x+u,y+v)
   if(test?.priority!==2||test.z!==hit.z)return
  }
  // Before the entrance of a building site the paving lies as low as the street.
  const low=h.gaps?.find(g=>g.z!=null&&x>g.from&&x<g.to)
  return {offset:[x,y,(low?low.z:hit.z)-h.position[2]],turn}
 }
 const width=2*roadHalf(h)
 const length=junction?width+30000:h.code===road?h.options.lengthMm||7200*(h.options.repeat||1):dimensions(h.code)[0]
 let span=w,across=d
 if(code===zebra){span=options.widthMm||3000;across=width}
 if(code===bus&&!junction&&!h.joins?.edges.length)span=length
 if(length<span||width<across||code===bus&&span<3000||turn!==0&&(!junction||turn!==90))return
 x=constrain(m.x,length-span)
 y=constrain(m.y,width-across)
 if(code===inlet||code===bus)y=(m.y<0?-1:1)*(width-across)/2
 if(code===deck||code===zebra)y=0
 if(h.joins?.arcs.length){
  const pos=markPosition(h.joins,x,y,length,width,span/2,across/2)
  if(pos[1]!==y)return
  x=pos[0]
 }
 if(code===inlet){
  x=inletSlot(h,x,y,length,span/2)
  if(x==null)return
 }
 if(h.joins?.arcs.length){
  for(const u of [-1,1])for(const v of [-1,1])
   if(!worldHit(h,x+u*span/2,y+v*across/2))return
 }
 if(code===zebra)options.roadWidthMm=width
 if(code===bus)options.widthMm=span
 return {offset:R.rot([x,y,0],turn),turn:turn+(code===bus&&y<0?180:0)}
}
// A paving host can extend under an independent road template or cycle
// lane. Test the entire snapped 600 mm cell, including partial overlaps.
function tactileRoads(objects){
 const asphalt=globalThis.AtlasConstraints.asphalt(objects)
 return ([x,y])=>asphalt([x-300,y-300,x+300,y+300])
}
// Every tile is an individual record. Never inherit the first tile's mount
// when a continuous stroke crosses a seam or bends onto a second pavement.
function fitTactile(items,objects){
 const layout=G.context(objects)
 const covered=tactileRoads(objects)
 const hosts=objects.filter(walkHost).map(h=>G.attach(h,layout))
 for(const o of items){
  const h=hosts.find(host=>G.support(host,o.position)?.priority===2)
  const m=h&&surfaceContact(o.code,h,[...o.position.slice(0,2),G.support(h,o.position).z],45,o.rotation)
  const next=m&&pose(o.code,m,h)
  if(!next||covered(next.position)||next.position.slice(0,2).some((v,i)=>Math.abs(v-o.position[i])>.001))
   return {message:'점자블록은 보도 안에 이어서 놓으세요.'}
  o.options.mount=m
  o.position=next.position
 }
 return null
}
// The panel under the hand, also where the hand is high up on the fence.
function gateAim(host,point,view){
 const [x,y]=local(host,point),[sx,sy]=rot([1,1],45-view-angle(host))
 return x+(Math.abs(sy)>.01?clamp(-y/sy,0,2400):0)*sx
}
const siteWay=(host,x,objects,self,shapes)=>{
 const mount={id:host.instanceId,x},gate={instanceId:self||'site-gate',code:siteGate,options:{mount}}
 return globalThis.AtlasConstraints.gateIssue(objects.filter(o=>o.instanceId!==self),[{...gate,...pose(siteGate,mount,host,null,gate.options)}],shapes)
}
// Where something stands in the way to the street, the next free place is taken.
function gateContact(host,point,view,objects,self,shapes){
 const x=gateAim(host,point,view)
 const taken=objects.filter(o=>o.instanceId!==self&&o.options?.mount?.id===host.instanceId).map(o=>o.options.mount.x)
 const free=gateSlots(host).filter(n=>taken.every(t=>Math.abs(t-n)>3*PANEL-1)).sort((a,b)=>Math.abs(a-x)-Math.abs(b-x))
 if(!free.length)return {id:host.instanceId,x:NaN}
 const open=free.filter(n=>Math.abs(n-free[0])<=3*PANEL+1).find(n=>!siteWay(host,n,objects,self,shapes))
 return {id:host.instanceId,x:open??free[0]}
}
// Why an entrance goes to `x` and not where the hand is. Empty where it does.
function gateDetour(host,point,view,objects,self,x,shapes){
 const wish=gateSlot(host,gateAim(host,point,view))
 if(wish===x)return ''
 const shut=siteWay(host,wish,objects,self,shapes),wall=objects.find(o=>o.instanceId===shut?.blockerId),{josa,nameOf}=globalThis.AtlasConstraints
 return wall?josa(nameOf(wall),'가','이')+' 앞을 막아요.':shut?shut.message.split('. ')[0]+'.':'다른 입구가 있어요.'
}
// The parts of a fence that an entrance at `x` takes the place of.
const gatePanels=(host,x)=>R.expand(host).parts.filter((_,i)=>
 Math.abs((i-((host.options.repeat||1)-1)/2)*PANEL-gateSlot(host,x))<1.5*PANEL-1)
// A fence that gets longer or shorter keeps its entrances where they stand.
function holdGates(objects,before,after){
 if(before.code!==siteFence||before.options.repeat===after.options.repeat)return {changes:[]}
 const changes=[]
 for(const o of objects)if(o.code===siteGate&&o.options.mount?.id===before.instanceId){
  const [x]=local(after,o.position),at=gateSlot(after,x),mount={...o.options.mount,x:at}
  if(at==null||Math.abs(at-x)>PANEL/2+1||changes.some(c=>Math.abs(c.options.mount.x-at)<3*PANEL-1))
   return {blockerId:o.instanceId,message:'입구가 있는 칸까지는 줄일 수 없어요. 입구를 먼저 옮기거나 지워 주세요.'}
  const options={...o.options,mount}
  changes.push({...o,options,...pose(siteGate,mount,after,null,options)})
 }
 return {changes}
}
function contact(code,host,point,view,objects,rotation,self,shapes){
 if(sits({code})||!accepts(code,host))return
 if(code===siteGate)return gateContact(host,point,view,objects,self,shapes)
 if(surface(code)){
  const m=surfaceContact(code,host,point,view,rotation)
  if(m&&walk(code)&&objects){
   const next=pose(code,m,host)
   if(next&&tactileRoads(objects)(next.position))return
  }
  return m
 }
 if(host.code===R.junction&&G.support(host,point)?.priority!==1)return
 const m={id:host.instanceId}
 if(code===wire){
  let distance=Infinity
  for(const other of objects){
   if(other.code!==post||other.instanceId===m.id)continue
   const [x,y]=local(host,other.position),d=Math.hypot(x,y)
   if(d>=500&&d<distance){distance=d;m.end=other.instanceId}
  }
  if(!m.end)return
 }else if(building(host))Object.assign(m,buildingContact(host,code,point,view))
 else if(code.startsWith(mark))Object.assign(m,markingContact(host,point))
 return m
}
function pose(code,m,host,end,options={}){
 if(!accepts(code,host))return
 let offset,turn=0
 if(surface(code)){
  const fit=surfacePose(code,host,m,options)
  if(!fit)return
  offset=fit.offset
  turn=fit.turn
 }else if(code===siteGate){
  if(!Number.isFinite(m.x))return
  offset=[gateSlot(host,m.x),0,0]
 }else if(sits({code})){
  if(!rows(code,host).includes(m.seat))return
  offset=[...seatPoint(code,host,m.seat),0]
  turn=90
 }else if(sockets.has(code))offset=sockets.get(code)
 else if(code===treeDrain)offset=[0,0,0]
 else if(code===wire){
  if(end?.code!==post||end.instanceId===host.instanceId)return
  const [x,y,z]=local(host,end.position)
  offset=[x/2,y/2,z/2+5650]
 }else if(code==='utility.pole_attachment')offset=[0,418,2050]
 else if(code===camera&&!building(host))offset=[0,host.code===post?345:284,host.code===pole?2700:3550]
 else if(building(host)){
  if(m.block==null)return
  const blocks=shell(host),b=blocks[Math.min(m.block,blocks.length-1)],top=b.top
  const [w,d,h]=dimensions(code)
  if(roof(code)&&code!==railing){
   const spot=roofSpot(host,b,m,w,d)
   if(!spot)return
   offset=[b.x+spot[0],b.y+spot[1],top]
  }else{
   turn=m.face
   const span=turn%180?b.d:b.w,depth=turn%180?b.w:b.d
   if(span<w)return
   const edge=code===railing?-d/2:d/2
   const [x,y]=R.rot([constrain(m.x,span-w),depth/2+edge],turn)
   const z=code===railing?top:code==='building.storefront'?0:
    clamp(m.z-h/2,code==='signage.address'?1200:2000,top-h)
   offset=[b.x+x,b.y+y,z]
  }
 }else if(code.startsWith(mark)){
  const [w,d]=dimensions(code),stop=code===mark+'stop_line'
  const junction=host.code===R.junction
  const width=host.code==='road.alley'?dimensions(host.code)[1]:host.options.roadWidthMm||7200
  const length=junction?width+30000:host.code===road?host.options.lengthMm||7200*(host.options.repeat||1):dimensions(host.code)[0]
  const along=length-(stop?d:w),across=width-(stop?w:d)
  if(along<0||across<0)return
  let x=constrain(m.x,along),y=code===mark+'center_line'?0:constrain(m.y,across)
  if(host.joins?.arcs.length)[x,y]=markPosition(host.joins,x,y,length,width,(stop?d:w)/2,(stop?w:d)/2)
  const face=junction?m.face:0
  offset=R.rot([x,y,0],face)
  turn=face+(stop?90:code===mark+'arrow'&&m.y<0?180:0)
 }
 if(!offset)return
 // Wall signs, roof equipment and pole fittings share their support's
 // residual rotation. Only the local face is stored as a quarter turn.
 if(host.options?.mapAngleDeg)options.mapAngleDeg=host.options.mapAngleDeg
 else delete options.mapAngleDeg
 return {position:world(host,offset),rotation:(host.rotation+turn)%360}
}
function read(code,raw){
 const error=()=>{throw Error('부착 위치와 대상 정보를 확인하세요.')}
 const place=code===sitter||Object.hasOwn(crew,code)
 if(!label(code)&&!place||!raw||typeof raw!=='object'||Array.isArray(raw)||typeof raw.id!=='string'||raw.id.length>160)error()
 const m={id:raw.id}
 if(place){
  if(!Number.isInteger(raw.seat)||raw.seat<(code===sitter?0:-1)||raw.seat>4||code===sitter&&raw.was!==undefined&&!Object.hasOwn(onFoot,raw.was))error()
  m.seat=raw.seat
  if(code===sitter&&raw.was)m.was=raw.was
 }
 if(code===wire){
  if(typeof raw.end!=='string'||raw.end.length>80)error()
  m.end=raw.end
 }
 if(code===siteGate){
  if(!Number.isFinite(raw.x)||Math.abs(raw.x)>1e5)error()
  m.x=raw.x
 }
 const planar=code.startsWith(mark)||surface(code)
 if(roof(code)||walls.includes(code)||code===camera&&raw.block!==undefined||planar){
  const check=(key,min,max)=>{
   const value=raw[key]
   if(!Number.isFinite(value)||value<min||value>max)error()
   m[key]=value
  }
  check('x',-1e7,1e7)
  if(!planar){
   check('block',0,5)
   if(!Number.isInteger(m.block))error()
  }
  if(planar||roof(code)&&code!==railing)check('y',-1e7,1e7)
  else check('z',0,100000)
  if(planar||!roof(code)||code===railing){
   if(![0,90,180,270].includes(raw.face))error()
   m.face=raw.face
  }
 }
 return m
}
// A generated pole has a stable path such as i-1/E-walk/A-pole. Expand
// only referenced groups. Plain files without relationships stay unchanged.
function hosts(objects){
 const index=new Map(objects.map(o=>[o.instanceId,o]))
 const needed=new Set()
 for(const o of objects){
  const m=o.options?.mount
  if(m&&(m.id.includes('/')||[paving,road].includes(index.get(m.id)?.code)))needed.add(rootId(m.id))
 }
 if(needed.size){
  const layout=G.context(objects)
  for(const id of needed){
   const parent=index.get(id)
   if(!parent)continue
   if(parent.code===road||parent.code===paving)index.set(id,G.attach(parent,layout))
   else for(const p of G.expand(G.attach(parent,layout)).parts)index.set(p.instanceId,p)
  }
 }
 return index
}
function follow(objects,strict=false){
 if(!objects.some(o=>o.options?.mount))return
 const index=hosts(objects)
 for(let i=objects.length-1;i>=0;i--){
  const o=objects[i],m=o.options?.mount
  if(!m)continue
  const host=index.get(m.id)
  const options={...o.options}
  const next=pose(o.code,m,host,index.get(m.end),options)
  if(!next||next.position.some(n=>!Number.isFinite(n)||Math.abs(n)>1e7)){
   if(strict)throw Error('부착할 대상을 찾을 수 없거나 설치할 공간이 부족해요.')
   // The bench has become something else: whoever sat there gets up.
   if(host&&sits(o)){objects[i]=rise(o);continue}
   // Deleting a support also removes its fittings on the same undo entry.
   objects.splice(i,1)
  }else if(next.rotation!==o.rotation||o.options.mapAngleDeg!==options.mapAngleDeg||o.position.some((n,j)=>n!==next.position[j])||
     o.options.widthMm!==options.widthMm||o.options.roadWidthMm!==options.roadWidthMm)
   objects[i]={...o,...next,options}
 }
}
// What hangs on the things that move, where it will hang then. For a preview of the
// move: the list itself stays as it is.
function riders(objects,changes){
 const next=new Map(changes.map(o=>[o.instanceId,o]))
 if(!objects.some(o=>o.options?.mount&&!next.has(o.instanceId)&&next.has(rootId(o.options.mount.id))))return []
 const all=objects.map(o=>next.get(o.instanceId)||o),known=new Set(objects.concat(changes))
 follow(all)
 return all.filter(o=>!known.has(o))
}
// Validate the full proposed network. Restricting the check to a selected
// road misses the other arm of a bend, joined road sections and curb cuts.
// This check is for edits and paint previews only; explicit deletion still
// removes dependent objects with their host.
function surfaceIssue(objects,changes=[],removed=[],roads=[]){
 if(!objects.some(o=>o.options.mount&&surface(o.code)))return null
 const updates=new Map(changes.map(o=>[o.instanceId,o]))
 const added=new Map(roads.map((r,i)=>[r,r.instanceId?r:{...r,instanceId:'temporary-road-'+i}]))
 const draft=objects.map(o=>added.get(o)||updates.get(o.instanceId)||o)
 if(removed.length)rebindRoads(draft,removed,[...added.values()])
 const index=hosts(draft)
 const shrinking=new Set(objects.filter(o=>o.code===paving&&updates.has(o.instanceId)&&
   ((updates.get(o.instanceId).options.walkWidthMm??3000)<(o.options.walkWidthMm??3000)||
    halfTile(updates.get(o.instanceId))<halfTile(o))).map(o=>o.instanceId))
 const cells=new Set(),stripes=new Map()
 let covered
 for(const o of draft){
  const m=o.options.mount
  if(!m||!surface(o.code))continue
  const options={...o.options}
  const next=pose(o.code,m,index.get(m.id),null,options)
  if(next&&o.code===zebra&&(updates.has(o.instanceId)||updates.has(m.id)||next.position.some((v,i)=>v!==o.position[i])))
   stripes.set(o.instanceId,{...o,...next,options})
  if(next&&walk(o.code)){
   covered??=tactileRoads(draft)
   const overlap=covered(next.position)
   if(overlap&&(!changes.length||updates.has(m.id)||updates.has(o.instanceId)||updates.has(overlap.instanceId)))
    return {blockerId:o.instanceId,message:'점자블록이 차도와 겹쳐요. 먼저 점자블록을 옮겨 주세요.'}
  }
  if(next&&walk(o.code)&&shrinking.has(m.id)){
   // A shorter host can clamp several previously distinct grid cells
   // onto one position. Leave the layout intact until there is room.
   const key=next.position.join('/')
   if(cells.has(key))return {blockerId:o.instanceId,message:'점자블록이 겹쳐요. 보도 폭을 조금 더 남겨 주세요.'}
   cells.add(key)
  }
  if(!next){
   const name=globalThis.ATLAS.items[o.code].nameKo
   return {blockerId:o.instanceId,message:name+' 설치 위치가 사라져요. 먼저 옮기거나 지워 주세요.'}
  }
 }
 // Shortening a road changes its local origin. Compare the final stations
 // of mounted stripes against each other and against independently placed kits.
 if(stripes.size&&globalThis.AtlasSnap){
  const crossing=o=>o.code===zebra||o.code===R.crossing
  const original=new Map(objects.filter(crossing).map(o=>[o.instanceId,o]))
  const bands=draft.filter(crossing).map(o=>stripes.get(o.instanceId)||o)
  for(const [id,item] of stripes){
   const conflict=globalThis.AtlasSnap.overlappingCrossing(item,bands,original.get(id),original)
   if(conflict)return {crossing:true,blockerId:conflict.instanceId,message:'횡단보도가 겹쳐요. 먼저 횡단보도를 옮겨 주세요.'}
  }
 }
 return null
}
function sizeIssue(objects,host){
 if(host.code===zebra&&host.options.mount){
  const before=objects.find(o=>o.instanceId===host.instanceId)
  const parent=objects.find(o=>o.instanceId===host.options.mount.id)
  if(!parent)return
  if(before&&(before.options.widthMm!==host.options.widthMm||
    before.options.mount?.id===parent.instanceId&&before.position.some((v,i)=>v!==host.position[i]))){
   // A grip moves the centre to preserve the opposite end. Save this
   // adjusted station so follow() does not pull it back on release.
   const m={...host.options.mount}
   m.x=R.rot(local(parent,host.position),-m.face)[0]
   const next=pose(zebra,m,parent,null,{...host.options})
   if(!next||next.position.some((v,i)=>Math.abs(v-host.position[i])>1))
    return {message:'차도의 남은 길이에 맞춰 횡단보도 폭을 줄이세요.'}
   host.options={...host.options,mount:m}
  }
  return
 }
 if(!building(host)&&!roadHost(host))return
 for(const o of objects){
  const m=o.options?.mount
  if(m&&m.id===host.instanceId&&!pose(o.code,m,host,null,{...o.options})){
   const label=globalThis.ATLAS.items[o.code].nameKo
   return {blockerId:o.instanceId,message:label+' 설치 공간이 부족해요. 먼저 옮기거나 지워 주세요.'}
  }
 }
}
function relations(item){
 const m=item.options.mount
 if(!m)return []
 return [m.id,m.end].filter(Boolean).map(b=>({a:item.instanceId,b,type:'attached',basis:'geometry'}))
}
// Use the same span and sag for the conductors and their projected shadows.
const wireSag=460
function wireSpans(a,b){
 const anchor=(o,v)=>world(o,[v,0,6200])
 return [-760,0,760].map(v=>[anchor(a,v),anchor(b,v)])
}
// The control point offsets a quadratic by twice its sag at mid-span.
function wireShape(a,b,project,view,color){
 const points=[]
 let d=''
 for(const [from,to] of wireSpans(a,b)){
  const [x,y]=project(from,view),[u,t]=project(to,view)
  points.push([x,y],[u,t])
  d+='M'+x+' '+y+'Q'+(x+u)/2+' '+((y+t)/2+2*wireSag)+' '+u+' '+t
 }
 const xs=points.map(p=>p[0]),ys=points.map(p=>p[1])
 return {html:'<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="46"/>',
  box:[Math.min(...xs)-24,Math.min(...ys)-24,Math.max(...xs)-Math.min(...xs)+48,Math.max(...ys)-Math.min(...ys)+wireSag+50]}
}
// Keep the world position of a detail when an old paving strip is split.
// A detail spanning the new seam cannot belong to either smaller tile.
function splitSupport(objects,original,tiles){
 const fittings=objects.filter(o=>o.options.mount?.id===original.instanceId)
 if(!fittings.length)return
 const layout=G.context(objects),hosts=tiles.map(t=>G.attach(t,layout))
 for(const o of fittings){
  const face=o.options.mount.face
  let match
  for(const h of hosts){
   const [x,y]=R.rot(local(h,o.position),-face)
   const mount={id:h.instanceId,x,y,face}
   const fit=pose(o.code,mount,h,null,{...o.options})
   if(fit&&o.position.every((n,i)=>Math.abs(n-fit.position[i])<1)){
    match=mount
    break
   }
  }
  if(!match)return {blockerId:o.instanceId,message:'칸 경계에 걸친 부품을 먼저 옮겨 주세요.'}
  objects[objects.indexOf(o)]={...o,options:{...o.options,mount:match}}
 }
}
function rebindRoads(objects,removed,roads){
 if(!removed.length)return
 const old=new Map(removed.map(r=>[r.instanceId,r]))
 for(const [i,o] of objects.entries()){
  const before=old.get(o.options.mount?.id)
  if(!before||!o.code.startsWith(mark)&&!surface(o.code))continue
  const normal=before.rotation%180?0:1
  for(const r of roads){
   if((r.rotation-before.rotation)%180||r.position[normal]!==before.position[normal]||
      r.position[2]!==before.position[2])continue
   const m=surface(o.code)?surfaceContact(o.code,r,o.position,45,o.rotation):
    {id:r.instanceId,...markingContact(r,o.position)}
   if(!m)continue
   if(Math.abs(m.x)>(r.options.lengthMm||7200*(r.options.repeat||1))/2||Math.abs(m.y)>(r.options.roadWidthMm||7200)/2)continue
   if(!pose(o.code,m,r,null,{...o.options}))continue
   objects[i]={...o,options:{...o.options,mount:m}}
   break
  }
 }
}
return {shell,sits,seated,sit,rise,posed,seatAt,seatPoint,freeRows,benches,sitter,bonded,gateSlot,gatePanels,gateDetour,riders,holdGates,siteGate,siteFence,label,instruction,accepts,contact,pose,surface,walk,fitTactile,surfaceIssue,read,follow,relations,rebindRoads,splitSupport,sizeIssue,rootId,wire,wireShape,wireSpans,wireSag,poles}
})()
