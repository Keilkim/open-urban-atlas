// 육교. The road below sets the span and the height; to choose are the width of
// the deck and whether it has lifts. Local +X runs along the road, +Y across it.
(function(root){
'use strict'
const L=root.AtlasLevels,code='crossing.footbridge'
// 도시·군계획시설의 결정·구조 및 설치기준에 관한 규칙 제15조제3항제2호:
// width by people per minute, 150 x 300 mm steps, a landing above 3 m, 1 m rails.
const widths=[1500,2250,3000,3750,4500],crowd=['80명 미만','80~119명','120~159명','160~199명','200~239명']
const step={rise:150,run:300},rest=1500,guard=1100
// 도로의 구조·시설 기준에 관한 규칙 제18조: 4.5 m over the carriageway, and
// 0.2 m that the commentary keeps for a later layer of asphalt.
const clear=4700
// Both widths are free to walk on. The rails, 0.1 m thick as the commentary
// asks (9-1-11), stand outside them. No rule names a width for the stairs: they
// are as wide as the deck where the sidewalk still keeps 2 m, never below 1.5 m.
const gap=400,rim=100,passage=2000,slide=15000,stairLimits=[1500,3000]
// Stairs without a lift have a handrail on both sides, 0.8 to 0.9 m high.
// 교통약자의 이동편의 증진법 시행규칙 별표 1 제3호나목3), 제2호라목3)
const hand=850
// 조명. The rule of the first line above asks for light over stairs and deck: small
// lamps in the railing, one in the middle of every stretch of at most so many mm.
// A file older than lifts and lamps has no `lift` at all and looks as it did.
const lamps=3300,bulb={length:260,low:860,high:950}
const sides={stairA:-1,stairB:1}
// 승강기. 교통약자의 이동편의 증진법 시행규칙 별표 1 제3호나목2), 제2호바목: one on
// each side of the street, a car of at least 1.1 x 1.4 m, a door of 0.8 m and
// 1.5 x 1.5 m of free ground before it. The law has no size for the tower: with
// 250 mm for its walls the usual one holds a car of 1.6 x 1.5 m for 15 people.
const shaft={wide:2100,deep:2000,door:900,front:1500,over:2900}
const lifts={stairA:'liftA',stairB:'liftB'},whole={lift:true,liftA:true,liftB:true}
// The sidewalk that stairs or a lift of the least width need to keep 2 m free.
const least=gap+stairLimits[0]+2*rim+passage
// How far around it a bridge looks, and the free ground before the first step.
const around=45000
const foot=900
const supports=o=>(o?.code??o)===code
const wide=o=>(o.widthMm||3000)>=3750
function frame(o){
 const opt=o.options||{},road=opt.roadWidthMm||7200,width=opt.widthMm||3000,both=wide(opt)&&!opt.liftA&&!opt.liftB
 const flight=Math.max(stairLimits[0],Math.min(opt.stairWidthMm||1900,both?width/2:width))+2*rim
 const beam=Math.max(500,Math.ceil(road/25/50)*50),top=clear+beam
 const inner=road/2+gap,outer=inner+flight,a=width/2+rim,stairs=[],towers=[]
 // On a raised lot that starts a little way off the kerb, the deck goes on to it.
 const strip=side=>[inner,outer].map(n=>n+(o.shift?.[side]||0))
 for(const [key,side] of Object.entries(sides)){
  const dir=opt[key]==='left'?-1:1,up=!!opt[lifts[key]]
  // The lift stands where a wide deck otherwise has its second stairs.
  for(const turn of wide(opt)&&!up&&!opt.oneWay?[-1,1]:[dir])stairs.push({side,turn,...climb(top,o.feet?.[side+'/'+turn]??0,a)})
  if(up)towers.push({side,turn:-dir,foot:o.feet?.['lift'+side]??0,a,e:a+shaft.deep,near:strip(side)[0],back:strip(side)[0]+Math.min(flight,shaft.wide),tower:true})
 }
 return {road,width,flight,beam,top,inner,outer,a,stairs,towers,strip}
}
// The steps from the deck down to a foot, with a landing in the middle.
function climb(top,foot,a){
 const count=Math.max(2,Math.ceil((top-foot)/step.rise)),h=(top-foot)/count,low=Math.ceil(count/2),high=count-low
 const b=a+(high-1)*step.run,c=b+rest,e=c+(low-1)*step.run
 return {foot,h,low,high,a,b,c,e,rest:top-high*h}
}
// How many of the steps are above the place `u` along the stairs.
const steps=(s,u)=>u<s.b?Math.floor((u-s.a)/step.run)+1:u<s.c?s.high:s.high+Math.floor((u-s.c)/step.run)+1
function world(o,[x,y,z=0]){
 return root.AtlasBearing.rot([x,y,z],root.AtlasBearing.angle(o)).map((v,i)=>v+o.position[i])
}
function local(o,point){
 return root.AtlasBearing.rot([point[0]-o.position[0],point[1]-o.position[1],0],-root.AtlasBearing.angle(o))
}
// The ground under its stairs, lifts and piers.
function legs(o){
 const f=frame(o),stairs=f.stairs.map(s=>[s.turn*s.a,s.side*f.strip(s.side)[0],s.turn*s.e,s.side*f.strip(s.side)[1]]),lifts=f.towers.map(t=>[t.turn*t.a,t.side*t.near,t.turn*t.e,t.side*t.back])
 return stairs.concat(lifts,[-1,1].map(s=>[-350,s*f.strip(s)[0],350,s*f.strip(s)[1]])).map(b=>{
  const [[x,y],[u,v]]=[world(o,b.slice(0,2)),world(o,b.slice(2))]
  return [Math.min(x,u),Math.min(y,v),Math.max(x,u),Math.max(y,v)]
 })
}
// The outline of every raised piece on the plan, and how far its corners are from its
// middle. All bridges ask for them at every step of the hand.
const outlines=new WeakMap(),ways=new Map()
function grounds(terraces){
 let list=outlines.get(terraces)
 if(!list)outlines.set(terraces,list=[...terraces.values()].flat().map(b=>{
  const plan=root.AtlasConstraints.footprint(b)
  return {b,plan,reach:Math.max(...plan.map(p=>Math.hypot(p[0]-b.position[0],p[1]-b.position[1])))}
 }))
 return list
}
// The raised lots around a bridge, in its own axes and above its street: `at` is the
// highest one across a piece of the stairs, and nothing where there is none.
function ledges(o,layout){
 if(!layout?.terraces)return null
 const f=frame(o),far=Math.max(...f.stairs.map(s=>s.e))+f.outer+passage+shaft.front,z=o.position[2],list=[]
 for(const {b,plan,reach} of grounds(layout.terraces)){
  if(Math.hypot(b.position[0]-o.position[0],b.position[1]-o.position[1])>far*1.5+reach)continue
  const ring=plan.map(p=>local(o,p)),top=b.position[2]+b.options.walkHeightMm-z
  if([0,1].every(i=>Math.min(...ring.map(p=>p[i]))<far&&Math.max(...ring.map(p=>p[i]))>-far))list.push({ring,top})
 }
 const inside=(ring,x,y)=>{
  let side=0
  return ring.every(([a,b],i)=>{
   const [c,d]=ring[(i+1)%ring.length],n=(c-a)*(y-b)-(d-b)*(x-a)
   if(!side)side=Math.sign(n)
   return n*side>=0
  })
 }
 const at=(x,...rows)=>Math.max(-Infinity,...list.filter(({ring})=>rows.some(y=>inside(ring,x,y))).map(b=>b.top))
 return list.length?{at,tops:[...new Set(list.map(b=>b.top))].sort((p,q)=>q-p),key:JSON.stringify(list)}:null
}
// Where the stairs come down among raised lots: on the street in front of a wall, if
// need be narrower, or else up on the lot, for which the deck goes on a little way.
// A lift needs level ground from its shaft to the end of the place before its door.
// `blocked` are the stairs and lifts that a wall, or a lot as high as the deck,
// leaves no place. The same bridge among the same lots has the same way down.
function descend(o,lots){
 const key=JSON.stringify([o.options,o.shift,o.feet])+lots.key
 let way=ways.get(key)
 if(!way){
  if(ways.size>=500)ways.delete(ways.keys().next().value)
  ways.set(key,way=wayDown(o,lots))
 }
 return way
}
function wayDown(o,{at,tops}){
 const f=frame(o),{inner,flight}=f,feet={},shift={},blocked=[]
 const levels=[...tops.filter(z=>f.top-z>=100),-Infinity]
 // Every tread of the stairs, and at last their foot.
 const treads=e=>Array.from({length:Math.round((e-f.a)/step.run)+1},(_,i)=>f.a+(i+.5)*step.run)
 const front=t=>[t.a+rim,(t.a+t.e)/2,t.e-rim,t.e+shaft.front/2,t.e+shaft.front-rim]
 const lands=(s,near,z)=>{
  if(s.tower)return f.top-z>=2500&&front(s).every(u=>[rim,(s.back-s.near)/2,s.back-s.near-rim].every(y=>at(s.turn*u,s.side*(near+y))===z))
  const q=climb(f.top,Math.max(z,0),f.a),down=treads(q.e),foot=down.pop()
  const lot=(u,...rows)=>at(s.turn*u,...rows.map(y=>s.side*(near+y))),rows=[rim,flight/2,flight-rim]
  return lot(foot,...rows)===z&&lot(foot,rim)===z&&down.every(u=>lot(u,...rows)<=f.top-steps(q,u)*q.h+10)
 }
 let width=flight
 for(const side of [-1,1]){
  const own=f.stairs.concat(f.towers).filter(s=>s.side===side)
  if(own.every(s=>lands(s,inner,-Infinity)))continue
  let free=0
  while(free<flight&&own.every(s=>(s.tower?front(s):treads(s.e)).every(u=>at(s.turn*u,side*(inner+free+50))===-Infinity)))free+=50
  if(free>=stairLimits[0]+2*rim){width=Math.min(width,free);continue}
  let best={n:0}
  for(let by=0;by<=passage+gap&&best.n<own.length;by+=100){
   const found=own.map(s=>levels.find(z=>lands(s,inner+by,z))),n=found.filter(z=>z!==undefined).length
   if(n>best.n)best={n,by,found}
  }
  if(best.by)shift[side]=best.by
  for(const [i,s] of own.entries())
   if(best.found?.[i]===undefined)blocked.push(s)
   else if(best.found[i]>-Infinity)feet[s.tower?'lift'+side:side+'/'+s.turn]=best.found[i]
 }
 return {feet,shift,blocked,...(width<flight?{stairWidthMm:Math.floor((width-2*rim)/50)*50}:{})}
}
// The pavement under each foot is read from the scene and not saved, except that
// of a map, see `ground`. `objects` is the scene, or tells what is at a place in it.
function attach(o,objects,layout){
 const G=root.AtlasGround,feet={},lots=ledges(o,layout),near=Array.isArray(objects)?G.floors(objects,layout):objects
 const floor=(x,y)=>{
  const p=world(o,[x,y]),s=G.surface(near(p),p,o.instanceId,layout),z=s.priority?s.z:o.options[y<0?'footA':'footB']||0
  return Math.max(-300,Math.min(600,z-o.position[2]))
 }
 if(lots){
  const {shift,stairWidthMm,...down}=descend(o,lots)
  Object.assign(feet,down.feet)
  o={...o,shift,options:stairWidthMm?{...o.options,stairWidthMm}:o.options}
 }
 const f=frame(o),mid=side=>side*(f.strip(side)[0]+f.strip(side)[1])/2
 for(const s of f.stairs)feet[s.side+'/'+s.turn]??=floor(s.turn*(s.e+step.run/2),mid(s.side))
 for(const t of f.towers)feet['lift'+t.side]??=floor(t.turn*(t.e+shaft.front/2),t.side*(t.near+t.back)/2)
 for(const side of [-1,1]){
  const lot=lots?.at(0,mid(side))
  feet['pier'+side]=lot>0&&lot<f.top?lot:floor(0,mid(side))
 }
 return {...o,feet}
}
// The same for the rules, which ask again and again while a hand moves something.
// Only raised lots move or narrow the stairs. Without them a bridge stays as it is.
const stood=new WeakMap()
function among(objects){
 const G=root.AtlasGround
 let layout,floors
 return o=>{
  if(!supports(o))return o
  // `o` may be a new bridge that is not in the list yet.
  layout??=objects.some(G.raised)&&G.context(objects)
  if(!layout?.terraces)return o
  if(!stood.has(layout))stood.set(layout,new WeakMap())
  const known=stood.get(layout)
  if(!known.has(o))known.set(o,attach(o,floors??=G.floors(objects,layout),layout))
  return known.get(o)
 }
}
// Whether a raised lot leaves some of the stairs or a lift no place.
function stuck(o,layout){
 const lots=ledges(o,layout)
 return lots?descend(o,lots).blocked:[]
}
// The part of a profile that is not in the ground.
function above(profile,z){
 if(profile.every(p=>p[1]>=z))return profile
 return profile.flatMap((p,i)=>{
  const q=profile[(i+1)%profile.length],t=(z-p[1])/(q[1]-p[1]||1)
  return (p[1]>=z?[p]:[]).concat(p[1]>z!==q[1]>z&&p[1]!==z&&q[1]!==z?[[p[0]+(q[0]-p[0])*t,z]]:[])
 })
}
// The parts are in the bridge's own axes, so bridges of one kind share them. Then all
// that is worked out from a part, see levels.js, is done once and not at every step of
// the hand.
const kinds=new Map()
function expand(o){
 const key=JSON.stringify([o.options,o.shift,o.feet])
 let list=kinds.get(key)
 if(!list){
  if(kinds.size>=120)kinds.delete(kinds.keys().next().value)
  kinds.set(key,list=build(o))
 }
 return {parts:list.map(({id,solid,art})=>({...o,instanceId:o.instanceId+'/'+id,owner:o.instanceId,solid,art})),relations:[]}
}
function build(o){
 const f=frame(o),{a,top,beam}=f,soffit=top-beam,list=[],[from,to]=[-1,1].map(side=>f.strip(side))
 // The deck joins the stairs of each side at their own distance.
 const ends={'-1':[-from[1],-from[0]],1:to}
 const add=(id,solid,art)=>list.push({id,solid,art})
 // Cut the deck and its rails only where a stair joins. A bus can hide the
 // stairs and still pass under the span, which one long part cannot show.
 for(const [id,y0,y1] of [['deck-a',...ends[-1]],['deck',-from[0],to[0]],['deck-b',...ends[1]]])
  add(id,L.box(-a,a,y0,y1,soffit,top),{kind:'deck',a,y0,y1,z0:soffit,z1:top,ends:[id==='deck-a',id==='deck-b']})
 // A lamp is a short piece of the railing. `light` is the floor it shines on.
 const deckLight=[]
 for(const part of list)part.art.light=deckLight
 const rail=(id,solid,floor,hand,light=deckLight)=>{
  const bulbs=floor.slice(1).flatMap((q,i)=>{
   const p=floor[i],run=Math.hypot(q[0]-p[0],q[1]-p[1]),n=run<2000||o.options.lift===undefined?0:Math.ceil(run/lamps)
   const at=t=>p.map((v,j)=>v+(q[j]-v)*t),half=bulb.length/2/run
   return Array.from({length:n},(_,k)=>{
    const t=(k+.5)/n
    light.push(at(t))
    return [at(t-half),at(t+half)]
   })
  })
  add(id,solid,{kind:'rail',floor,hand,bulbs})
 }
 for(const t of [-1,1]){
  const x=t*(a-rim/2),x0=t>0?a-rim:-a,plate=(id,y0,y1)=>
   rail(id,L.box(x0,x0+rim,y0,y1,top,top+guard),[[x,y0,top],[x,y1,top]])
  plate('rail'+t,-from[0],to[0])
  for(const s of [-1,1])if(!f.stairs.some(q=>q.side===s&&q.turn===t)){
   const [near,outer]=f.strip(s),start=f.towers.find(q=>q.side===s&&q.turn===t)?.back??near
   if(outer-rim-start>100)plate('rail'+t+'/'+s,s>0?start:rim-outer,s>0?outer-rim:-start)
  }
 }
 for(const s of [-1,1]){
  const [near,outer]=s>0?to:from,y=s*(outer-rim/2),y0=s>0?outer-rim:-outer,mid=s*(near+outer)/2,foot=o.feet?.['pier'+s]??0
  rail('end'+s,L.box(-a,a,y0,y0+rim,top,top+guard),[[-a,y,top],[a,y,top]])
  if(foot<soffit)add('pier'+s,L.box(-350,350,mid-300,mid+300,foot,soffit),{kind:'solid',pieces:[
   [[-350,foot],[350,foot],[350,soffit-650],[-350,soffit-650]],
   [[-350,soffit-650],[350,soffit-650],[a-150,soffit],[150-a,soffit]]].map(p=>above(p,foot)).filter(p=>p.length>2)
   .map(profile=>({profile,y0:mid-300,y1:mid+300}))})
 }
 for(const s of f.stairs){
  const id='stair'+s.side+'/'+s.turn,X=u=>s.turn*u,{h,foot}=s,{run}=step,light=[]
  const [y0,y1]=ends[s.side],m0=y0+rim,m1=y1-rim,mid=(y0+y1)/2
  const slab=(name,shape,u0,z0,count)=>{
   const profile=above(shape,foot)
   add(id+'/'+name,L.prism(profile,m0,m1),{kind:'flight',turn:s.turn,y0:m0,y1:m1,u0,z0,count,h,profile,light})
  }
  slab('upper',[[X(s.a),top-420],[X(s.b),s.rest+h-420],[X(s.b),s.rest+h],[X(s.a),top]],s.a,top,s.high)
  const toe=s.c+(s.rest-420-foot)*run/h
  slab('lower',[[X(s.c),s.rest-420],[X(Math.max(s.c,Math.min(toe,s.e))),foot],[X(s.e),foot],[X(s.e),foot+h],[X(s.c),s.rest]],s.c,s.rest,s.low)
  const [x0,x1]=[X(s.b),X(s.c)].sort((p,q)=>p-q),px=X((s.b+s.c)/2),low=Math.max(foot,s.rest-220)
  add(id+'/rest',L.box(x0,x1,m0,m1,low,s.rest),{kind:'solid',top:'sidewalkFill',pieces:[
   {profile:[[x0,low],[x1,low],[x1,s.rest],[x0,s.rest]],y0:m0,y1:m1}]})
  if(low>foot)add(id+'/post',L.box(px-110,px+110,mid-110,mid+110,foot,s.rest-220),{kind:'solid',pieces:[
   {profile:[[px-110,foot],[px+110,foot],[px+110,s.rest-220],[px-110,s.rest-220]],y0:mid-110,y1:mid+110}]})
  const line=[[s.a,top],[s.b,s.rest+h],[s.b+run,s.rest],[s.c,s.rest],[s.e,foot+h],[s.e+run,foot]]
  const [r0,r1]=[X(s.a),X(s.e+run)].sort((p,q)=>p-q)
  for(const [name,y] of [['a',y0],['b',y1-rim]])
   rail(id+'/rail-'+name,L.box(r0,r1,y,y+rim,foot,top+guard),line.map(([u,z])=>[X(u),y+rim/2,z]),hand,light)
 }
 for(const t of f.towers){
  const id='lift'+t.side,{foot}=t,[x0,x1]=[t.turn*t.a,t.turn*t.e].sort((p,q)=>p-q),[y0,y1]=[t.side*t.near,t.side*t.back].sort((p,q)=>p-q)
  const mid=(y0+y1)/2,door=t.turn*t.e,head=top+shaft.over
  add(id,L.box(x0,x1,y0,y1,foot,head),{kind:'tower',x0,x1,y0,y1,z0:foot,z1:head,top,turn:t.turn})
  // Warning tiles 0.3 m before the button, on the ground and on the deck.
  for(const [name,x,z] of [['/tile',door+t.turn*300,foot],['/tile-up',t.turn*(t.a-600),top]]){
   const [u0,u1]=[x,x+t.turn*300].sort((p,q)=>p-q)
   add(id+name,L.box(u0,u1,mid-450,mid+450,z,z+40),{kind:'tile',x0:u0,x1:u1,y0:mid-450,y1:mid+450,z})
  }
 }
 return list
}
function shade(c,f){
 return f===1?c:'#'+c.slice(1).match(/../g).map(k=>Math.min(255,Math.round(parseInt(k,16)*f)).toString(16).padStart(2,'0')).join('')
}
const cache=new Map(),written=new WeakMap()
function draw(p,angle,style,ink){
 const B=root.AtlasBearing,A=p.art
 if(!written.has(A))written.set(A,JSON.stringify(A))
 const key=written.get(A)+JSON.stringify([angle,B.pitch,ink,style.metalFill,style.sidewalkFill,style.curbFill,style.glassFill,style.roofFill,style.tactileFill,style.laneMarking])
 if(cache.has(key))return cache.get(key)
 const [dx,dy]=B.camera(angle),{g,h:lift}=B,points=[]
 const sees=(x,y,z)=>x*dx+y*dy+z*g/lift>1e-6
 const flat=([x,y,z])=>[+((x*dy-y*dx)*.8660254).toFixed(1),+((x*dx+y*dy)*.5*g-z*lift).toFixed(1)]
 const at=v=>{
  const q=flat(v)
  points.push(q)
  return q.join(' ')
 }
 const paint=(role,f)=>shade(ink.fill||style[role],ink.mode==='original'?f:1)
 // At night: the lamps, and the floor with the places they shine on.
 const glows=[]
 let outline='',html='',lit=null
 const shine=ring=>{if(A.light?.length)lit={clip:'M'+ring.map(at).join('L')+'Z',at:A.light.map(flat)}}
 function face(ring,role,f=1,thin=1,edge=true){
  const d='M'+ring.map(at).join('L')+'Z'
  if(edge)outline+=d
  html+='<path d="'+d+'" fill="'+paint(role,f)+'"'+(thin?' stroke="'+ink.innerStroke+'" stroke-width="'+ink.innerWidth*thin+'"':'')+'/>'
 }
 function line(pts,width,stroke=ink.innerStroke){
  if(width)html+='<path d="M'+pts.map(at).join('L')+'" fill="none" stroke="'+stroke+'" stroke-width="'+width+'"/>'
 }
 // Faces of a convex swept profile that the eye can see never hide one another.
 function solid({profile,y0,y1},top='curbFill',side='curbFill',lid=true){
  const area=profile.reduce((s,[x,z],i)=>{const [u,w]=profile[(i+1)%profile.length];return s+x*w-u*z},0)
  const ring=area<0?[...profile].reverse():profile
  ring.forEach(([x,z],i)=>{
   const [u,w]=ring[(i+1)%ring.length],a=w-z,b=x-u,n=Math.hypot(a,b)
   if(n<1||!sees(a,0,b))return
   const up=b/n>.5
   if(!up||lid)face([[x,y0,z],[x,y1,z],[u,y1,w],[u,y0,w]],up?top:side,up?1:.77)
  })
  if(sees(0,Math.sign(dy),0)){
   const y=dy>0?y1:y0
   face(ring.map(([x,z])=>[x,y,z]),side,.9)
  }
 }
 if(A.kind==='solid')for(const piece of A.pieces)solid(piece,A.top)
 if(A.kind==='deck'){
  const {a,y0,y1,z0,z1,ends}=A,x=dx>0?a:-a
  // Each part reaches a little into the next one, or the street shines through
  // between the two as a hairline.
  const [l,r]=[ends[0]?y0:y0-40,ends[1]?y1:y1+40]
  face([[x,l,z0],[x,r,z0],[x,r,z1],[x,l,z1]],'metalFill',.77,0,false)
  face([[-a,l,z1],[a,l,z1],[a,r,z1],[-a,r,z1]],'sidewalkFill',1,0,false)
  shine([[-a,y0,z1],[a,y0,z1],[a,y1,z1],[-a,y1,z1]])
  const near=dy>0?1:0,y=near?y1:y0
  if(ends[near]&&dy)face([[-a,y,z0],[a,y,z0],[a,y,z1],[-a,y,z1]],'metalFill',.9)
  for(const [u,z,w,c] of [[x,z1-180,ink.innerWidth*.7],[x,z0,ink.outerWidth,ink.outerStroke],[x,z1,ink.innerWidth],[-x,z1,ink.outerWidth,ink.outerStroke]])
   line([[u,y0,z],[u,y1,z]],w,c)
  ends.forEach((end,i)=>{
   const y=i?y1:y0
   if(end)line([[-x,y,z1],[x,y,z1],[x,y,z0]],ink.outerWidth,ink.outerStroke)
  })
 }
 if(A.kind==='flight'){
  const {turn,y0,y1,u0,z0,count,h,profile}=A,{run}=step,X=u=>turn*u
  if(sees(turn*h,0,run)){
   const far=dy>0?y0:y1,u1=u0+(count-1)*run,z1=z0-(count-1)*h
   face([[X(u0),far,z0],[X(u1),far,z1],[X(u1),far,z1-h],[X(u0),far,z0-h]],'metalFill',.9)
   const risers=turn*dx>0,rows=Array.from({length:count},(_,i)=>i+1)
   if(!risers)rows.reverse()
   for(const k of rows){
    const x=X(u0+(k-1)*run),x1=X(u0+k*run),z=z0-k*h
    if(risers)face([[x,y0,z],[x,y1,z],[x,y1,z+h],[x,y0,z+h]],'metalFill',.77,.55)
    if(k<count)face([[x,y0,z],[x,y1,z],[x1,y1,z],[x1,y0,z]],'sidewalkFill',1,.55)
   }
   shine([[X(u0),y0,z0],[X(u0),y1,z0],[X(u1+run),y1,z1-h],[X(u1+run),y0,z1-h]])
  }
  solid({profile,y0,y1},'sidewalkFill','metalFill',false)
 }
 // A steel frame with glass between, a door to the ground and one to the deck.
 if(A.kind==='tower'){
  const {x0,x1,y0,y1,z0,z1,top,turn}=A,roof=z1-260
  solid({profile:[[x0,z0],[x1,z0],[x1,z1],[x0,z1]],y0,y1},'roofFill','glassFill')
  face([[x0+170,y0+170,z1],[x1-170,y0+170,z1],[x1-170,y1-170,z1],[x0+170,y1-170,z1]],'roofFill',1,.6,false)
  for(const across of [true,false]){
   const x=dx>0?x1:x0,y=dy>0?y1:y0,near=across?dx:dy
   if(Math.abs(near)<1e-9)continue
   const [p0,p1]=across?[y0,y1]:[x0,x1],f=across?.77:.9
   const rect=(p,q,w,h,role,thin=.6,light=f)=>face([[p,q],[p+w,q],[p+w,q+h],[p,q+h]].map(([p,q])=>across?[x,p,q]:[p,y,q]),role,light,thin,false)
   const wide=p1-p0,mid=(p0+p1)/2,outside=across&&Math.sign(near)===turn
   for(const q of across?[]:[(z0+top)/2])rect(p0,q,wide,60,'metalFill')
   if(!across)rect(mid-30,z0,60,roof-z0,'metalFill')
   for(const q of [top-500,top+2350])rect(p0,q,wide,across?200:140,'metalFill')
   rect(p0,z0,wide,180,'curbFill')
   for(const p of [p0,p1-110])rect(p,z0,110,roof-z0,'metalFill')
   rect(p0,roof,wide,z1-roof,'metalFill',.8,f+.1)
   if(!across)continue
   // The door on this face: at the street outside, at the deck inside.
   const q=outside?z0:top,half=shaft.door/2
   rect(p0,q,wide,2560,'metalFill',.8,.95)
   rect(mid-half-70,q,shaft.door+140,2170,'metalFill',.8,.6)
   for(const s of [-1,0]){
    rect(mid+s*half,q,half,2100,'curbFill',.7,1)
    rect(mid+s*half+110,q+900,half-220,950,'glassFill',.7,1)
   }
   rect(mid-170,q+2210,340,300,'laneMarking',.6,1)
   for(const [p,s] of [[-75,1],[75,-1]]){
    const at=(u,v)=>across?[x,mid+p+u,q+2360+s*v]:[mid+p+u,y,q+2360+s*v]
    line([at(0,-95),at(0,95)],ink.innerWidth)
    line([at(-45,40),at(0,95),at(45,40)],ink.innerWidth)
   }
   rect(mid+half+120,q+950,110,260,'laneMarking',.6,1)
  }
 }
 if(A.kind==='tile'){
  const {x0,x1,y0,y1,z}=A
  face([[x0,y0,z],[x1,y0,z],[x1,y1,z],[x0,y1,z]],'tactileFill',1,.6,false)
 }
 // Solid steps down to `foot`, from the far end to the near one.
 if(A.kind==='steps'){
  const {turn,y0,y1,foot,steps}=A,near=turn*dx>0,rows=near?steps:[...steps].reverse()
  for(const [u,v,z] of rows){
   const next=steps[steps.findIndex(s=>s[0]===u)+(near?1:-1)],x=near?v:u,low=next?.[2]??foot
   face([[u,y0,z],[u,y1,z],[v,y1,z],[v,y0,z]],'sidewalkFill',1,.55)
   if(low<z&&dx)face([[x,y0,low],[x,y1,low],[x,y1,z],[x,y0,z]],'curbFill',.77,.55)
  }
  const y=dy>0?y1:y0
  if(dy)face([[steps[0][0],y,foot],...steps.flatMap(([u,v,z])=>[[u,y,z],[v,y,z]]),[steps.at(-1)[1],y,foot]],'curbFill',.9)
 }
 if(A.kind==='rail'){
  const up=(q,z)=>[q[0],q[1],q[2]+z],{floor,high=guard}=A
  html+='<path d="M'+floor.map(q=>at(up(q,90))).concat([...floor].reverse().map(q=>at(up(q,high)))).join('L')+
   'Z" fill="'+paint('glassFill',1)+'" fill-opacity=".45" pointer-events="none"/>'
  for(const z of A.hand?[90,A.hand]:[90])line(floor.map(q=>up(q,z)),ink.innerWidth*.8)
  for(const [p,q] of A.bulbs||[]){
   const ring=[up(p,bulb.low),up(q,bulb.low),up(q,bulb.high),up(p,bulb.high)]
   html+='<path d="M'+ring.map(at).join('L')+'Z" fill="var(--bulb,'+(ink.fill||(ink.mode==='original'?'#ffe8a3':'#ffffff'))+
    ')" stroke="'+ink.innerStroke+'" stroke-width="'+ink.innerWidth*.7+'"/>'
   glows.push(flat(up(p.map((v,i)=>(v+q[i])/2),(bulb.low+bulb.high)/2)))
  }
  const post=q=>line([q,up(q,high)],ink.innerWidth*1.2)
  floor.forEach((q,i)=>{
   const next=floor[i+1],run=next&&Math.hypot(next[0]-q[0],next[1]-q[1])
   // Two posts one tread apart read as a mistake. Keep the outer one.
   if(!i||!next||run>600)post(q)
   if(!next)return
   const n=Math.ceil(run/1600)
   for(let k=1;k<n;k++)post(q.map((v,j)=>v+(next[j]-v)*k/n))
  })
  line(floor.map(q=>up(q,high)),Math.max(ink.outerWidth*1.5,40),ink.outerStroke)
 }
 const xs=points.map(q=>q[0]),ys=points.map(q=>q[1]),pad=Math.max(ink.innerWidth,ink.outerWidth)
 const x=Math.min(...xs)-pad,y=Math.min(...ys)-pad
 const result={html:'<g stroke-linejoin="round" stroke-linecap="round">'+(outline&&ink.outerWidth?
   '<path d="'+outline+'" fill="none" stroke="'+ink.outerStroke+'" stroke-width="'+ink.outerWidth+'"/>':'')+html+'</g>',lit,glows,
  // The one colour of this part while the view turns, see massing.js.
  tone:paint({tower:'glassFill',deck:'sidewalkFill',flight:'sidewalkFill'}[A.kind]||A.top||'curbFill',1),
  box:[x,y,Math.max(...xs)+pad-x,Math.max(...ys)+pad-y]}
 if(cache.size>=2000)cache.delete(cache.keys().next().value)
 cache.set(key,result)
 return result
}
// Floors a person can stand on: the deck, the treads and the landings.
function floors(o,objects,layout,near=objects){
 const f=frame(attach(o,near,layout)),base=o.position[2],levels=new Set([f.top])
 for(const s of f.stairs)for(let k=1;k<s.high+s.low;k++)levels.add(f.top-k*s.h)
 function at(point){
  const [x,y]=local(o,point)
  const [inner,outer]=f.strip(Math.sign(y))
  if(Math.abs(x)<=f.a&&Math.abs(y)<=outer)return {z:Math.round(base+f.top),under:base+clear,label:'육교 위'}
  if(Math.abs(y)<inner||Math.abs(y)>outer)return null
  const s=f.stairs.find(q=>q.side===Math.sign(y)&&q.turn===Math.sign(x)),u=Math.abs(x)
  if(!s||u>=s.e)return null
  const z=base+f.top-steps(s,u)*s.h
  return {z:Math.round(z),under:z-420,label:'육교 계단'}
 }
 return {at,reach:Math.hypot(Math.max(...[-1,1].map(side=>f.strip(side)[1])),Math.max(...f.stairs.map(s=>s.e))),levels:[...levels].map(z=>Math.round(base+z)).sort((a,b)=>b-a)}
}
// What nothing else can stand in, as boxes of the plan before a map turns them,
// with the heights they fill. A bench has room under the deck, a tree has not.
// People go anywhere but into what is `solid`. `lift` is the lift and the ground
// before its door.
function solids(o){
 const f=frame(o),base=o.position[2],list=[]
 const add=(side,xs,ys,from,to,solid,lift)=>{
  const ring=[0,1].map(i=>root.Recipes.rot([xs[i],ys[i]],o.rotation))
  list.push({side,solid,lift,from:base+from,to:base+to,
   box:[Math.min,Math.max].flatMap(most=>[0,1].map(i=>most(ring[0][i],ring[1][i])+o.position[i]))})
 }
 const strips={'-1':f.strip(-1),1:f.strip(1)}
 add(0,[-f.a,f.a],[-strips[-1][1],strips[1][1]],clear,f.top)
 const column=(side,x,w,d,to)=>add(side,[x-w/2,x+w/2],[-d/2,d/2].map(n=>side*(strips[side][0]+strips[side][1])/2+n),0,to,true)
 for(const side of [-1,1])column(side,0,700,600,clear)
 for(const s of f.stairs){
  const part=(u,w,from,to)=>add(s.side,[s.turn*u,s.turn*w],strips[s.side].map(n=>s.side*n),from,to)
  part(s.a,s.b,s.rest-420,f.top+guard)
  part(s.b,s.e+step.run+foot,0,s.rest+guard)
  column(s.side,s.turn*(s.b+s.c)/2,220,220,s.rest-220)
 }
 for(const t of f.towers){
  const part=(u,w,to,solid)=>add(t.side,[t.turn*u,t.turn*w],[t.side*t.near,t.side*t.back],0,to,solid,true)
  part(t.a,t.e,f.top+shaft.over,true)
  part(t.e,t.e+shaft.front,2100,false)
 }
 return list
}
// The ground around a bridge at this place, and how well its parts stand on it.
function survey(item,objects,shapes){
 const G=root.AtlasGround,Rules=root.AtlasConstraints,half=item.options.roadWidthMm/2
 // A large drawing has hundreds of streets and trees elsewhere.
 const spot=item.position.slice(0,2).flatMap(n=>[n-around,n+around])
 objects=objects.filter(o=>{
  const [l,t,r,b]=Rules.bounds(o)
  return o.options.mount||r>spot[0]&&l<spot[1]&&b>spot[2]&&t<spot[3]
 })
 const layout=G.context(objects),near=G.floors(objects,layout),raised=!!layout.terraces
 // The asphalt of the smaller ready-made junctions is no surface of its own.
 const Sets=root.AtlasSetFit,arms=Sets?objects.filter(o=>Sets.is(o.code)&&o.code!==root.Recipes.junction&&!root.AtlasRoundabout?.is(o)).flatMap(o=>Sets.boxes(o)):[]
 const under=(x,y)=>{
  const p=world(item,[x,y]),s=G.surface(near(p),p,item.instanceId,layout)
  if(s.priority)return s
  return arms.some(([l,t,r,b])=>p[0]>l&&p[0]<r&&p[1]>t&&p[1]<b)?{...s,priority:1}:shapes&&root.AtlasMapOrient.surface(shapes,p)||s
 }
 const paved=(x,y)=>{const s=under(x,y);return s.priority>=2&&Math.abs(s.z-item.position[2])<=300}
 // Stairs on asphalt are worse than stairs beside the sidewalk.
 const poor=(x,y,inner)=>under(x,inner).priority===1||under(x,y).priority===1||under(x,y).z<item.position[2]-300?6:paved(x,y)?0:2
 // Ten millimetres short, because the edges of a turned sidewalk are rounded.
 const depth=(side,x=0)=>{let d=100;while(d<6000&&paved(x,side*(half+d-10)))d+=100;return d-100}
 const things=objects.filter(o=>o.instanceId!==item.instanceId&&Rules.stands(o))
 const walks=[-1,1].map(side=>depth(side)).filter(Boolean),walk=walks.length?Math.min(...walks):6000
 // One side of the bridge: what it costs to stand there and what is in its way.
 function rate(options,side,only=()=>true){
  const o={...item,options},f=frame(o),pieces=solids(raised?attach(o,objects,layout):o).filter(p=>(!p.side||p.side===side)&&only(p))
  const walled=raised&&stuck(o,layout).some(s=>s.side===side&&!s.tower)
  const hit=things.filter(q=>Rules.inBridge(o,q,pieces)),firm=hit.filter(q=>Rules.isBuilding(q)||supports(q))
  const hard=hit.some(Rules.isBuilding)||!!shapes&&!!root.AtlasMapRoom.issue(shapes,o,{objects,boxes:pieces.map(p=>p.box)})
  const spots=f.stairs.filter(s=>s.side===side).flatMap(s=>Array.from({length:Math.floor((s.e+foot-s.a-500)/1000)+1},(_,k)=>
   poor(s.turn*(s.a+500+k*1000),side*(f.inner+f.outer)/2,side*(f.inner+200))))
  const cost=spots.reduce((sum,n)=>sum+n,0)+3*hit.length+40*(firm.length||hard)+50*walled
  return {cost,walled,hit,taken:!!firm.length||hard,hard,road:spots.includes(6)}
 }
 // Why there is no lift on this side: 'narrow', 'road', 'high', 'taken', or nothing at all.
 function lack(options,key,careful){
  const side=sides[key],o={...options,[lifts[key]]:true},f=frame({...item,options:o}),t=f.towers.find(q=>q.side===side)
  const d=depth(side,t.turn*(t.a+t.e)/2)
  if(d&&d<least)return 'narrow'
  // On a raised lot it may have no level ground, or leave the stairs none.
  if(raised){
   const blocked=o=>stuck({...item,options:o},layout).filter(s=>s.side===side).length
   if(blocked(o)>blocked({...options,[lifts[key]]:false}))return 'high'
  }
  // Nor over water. Where a stream has cut the sidewalk off there is no floor to ask.
  const wet=o=>root.AtlasStreams?.beneath({...item,options:o},objects)
  if(wet(o)&&!wet(options))return 'taken'
  const spots=[t.a+500,t.e+shaft.front/2].map(u=>poor(t.turn*u,side*(f.inner+t.back)/2,side*(f.inner+200)))
  const {hit,taken}=rate(o,side,p=>p.lift)
  return spots.includes(6)?'road':taken||careful&&hit.length?'taken':''
 }
 // Whether a wide deck without a lift on some side does without its second stairs,
 // because something is in their way, or asphalt or water.
 function alone(options){
  if(!options.lift||!wide(options)||options.liftA&&options.liftB)return false
  const two={...options},single={...options,oneWay:true},wet=o=>root.AtlasStreams?.beneath({...item,options:o},objects)
  delete two.oneWay
  const worse=side=>{
   const [now,less]=[two,single].map(o=>rate(o,side))
   return now.road||now.hit.length>less.hit.length||now.hard&&!less.hard||now.walled&&!less.walled
  }
  return worse(-1)||worse(1)||!!wet(two)&&!wet(single)
 }
 return {under,rate,lack,alone,walk,stair:Math.max(stairLimits[0],Math.min(stairLimits[1],Math.floor((walk-gap-passage-2*rim)/50)*50))}
}
// The pavement of a map is no part of the objects, so the height of the two walks
// is kept with the bridge.
function ground(item,site){
 if(!item.options.mapRoadId)return
 const f=frame(item)
 for(const s of f.stairs){
  const key=s.side<0?'footA':'footB',z=Math.round(site.under(s.turn*(s.e+step.run/2),s.side*(f.inner+f.outer)/2).z)
  if(z>0)item.options[key]=z
  else delete item.options[key]
 }
}
// The stairs keep their direction. Their width and the lifts follow the sidewalk.
// `careful` is for a bridge that nobody touched: it takes no room from anything.
function adapt(item,objects,shapes,careful){
 const site=survey(item,objects,shapes),options={...item.options}
 for(const side of careful?[-1,1]:[])if(site.rate({...options,stairWidthMm:site.stair},side).hit.length>site.rate(options,side).hit.length)site.stair=options.stairWidthMm
 options.stairWidthMm=site.stair
 for(const [key,id] of Object.entries(lifts)){
  const had=options[id]
  delete options[id]
  if(options.lift&&!site.lack(options,key,careful&&!had))options[id]=true
 }
 // Where a lift goes, a wide deck gets its second stairs. If something is in their
 // way, or asphalt or water, it does without them until there is room.
 delete options.oneWay
 if(site.alone(options))options.oneWay=true
 const next={...item,options}
 ground(next,site)
 return next
}
// Why a lift is wanted and missing on one side or on both, in words.
function missing(o,objects,shapes){
 const keys=o.options.lift?Object.keys(sides).filter(key=>!o.options[lifts[key]]):[]
 if(!keys.length)return ''
 const site=survey(o,objects,shapes),why=keys.map(key=>site.lack(o.options,key)||'taken')
 return (keys.length>1?'':'한쪽은 ')+(why.includes('narrow')?'보도 폭이 '+least/1000+' m보다 좁아서 승강기가 없어요. 보도를 넓히면 생겨요.':
  why.includes('high')?'높은 대지에 막혀 승강기가 없어요. 대지를 낮추거나 육교를 옮겨 보세요.':
  why.includes('taken')?'승강기 자리에 다른 것이 있어요. 치우면 승강기가 생겨요.':'승강기 자리가 차도와 겹쳐요. 육교를 옮겨 보세요.')
}
// The bridge at one place: each stairs runs to the side with room and fewer things
// in the way, and a lift stands opposite where the sidewalk has the width for it.
function stand(candidate,objects,shapes,{position,rotation,options:{signals:_none,...options}}){
 const item={...candidate,position,rotation,options},site=survey(item,objects,shapes)
 options.stairWidthMm=site.stair
 for(const id of [...Object.values(lifts),'oneWay'])delete options[id]
 let cost=0,hard=false,taken=false,road=false,narrow=false,walled=false,lacks=0
 // The better way for a single stairs, then whether there is room for both.
 if(options.lift&&wide(options)){
  const next={...options,oneWay:true}
  for(const [key,side] of Object.entries(sides)){
   if(!site.lack(next,key)||!site.lack({...next,[key]:next[key]==='left'?'right':'left'},key))next[lifts[key]]=true
   else{
    const [now,other]=[next[key]==='left'?'left':'right',next[key]==='left'?'right':'left'].map(turn=>({turn,cost:site.rate({...next,[key]:turn},side).cost}))
    next[key]=other.cost<now.cost?other.turn:now.turn
   }
  }
  if(site.alone(next))Object.assign(options,{oneWay:true})
 }
 for(const [key,side] of Object.entries(sides)){
  const wanted=options[key]==='left'?'left':'right',tries=wide(options)&&!options.lift?[wanted]:wanted==='left'?['left','right']:['right','left']
  let best=null
  for(const turn of tries){
   const next={...options,[key]:turn},lack=options.lift&&site.lack(next,key)
   if(options.lift&&!lack)next[lifts[key]]=true
   const rated=site.rate(next,side),sum=rated.cost+(lack?5:0)
   if(!best||sum<best.cost)best={...rated,cost:sum,lack,turn}
  }
  options[key]=best.turn
  if(options.lift&&!best.lack)options[lifts[key]]=true
  cost+=best.cost
  hard=hard||best.hard
  taken=taken||best.taken
  road=road||best.road
  narrow=narrow||best.lack==='narrow'
  walled=walled||best.walled
  if(best.lack)lacks++
 }
 ground(item,site)
 return {position,rotation,options,cost,hard,taken,road,walled,label:walled?' · 높은 대지에 계단이 막혀요':site.walk<least||narrow?options.lift?' · 보도가 좁아 승강기 없이 놓아요':' · 계단 옆 보도가 좁아요':
  lacks?' · '+(lacks<2?'한쪽은 ':'')+'승강기 자리가 없어요':''}
}
// A careless click only has to be near a road, which gives the width of the span.
// `far` is how far the bridge goes to stay clear of a house. Where nothing is
// drawn, the streets of an imported map count.
function fit(candidate,objects,grid,reach,far=0,shapes){
 const S=root.AtlasSnap
 let found=S.crossingFit(candidate,objects,grid,reach),slid=''
 if(!found){
  // Inside a junction: slide along the same road to the nearest place beside it.
  const here=S.crossingFit(candidate,objects,grid,reach,false),v=here?.rotation%180?0:1
  found=here&&S.crossingFit({...candidate,position:here.position},objects,grid,slide)
  if(!found||found.rotation%180!==here.rotation%180||found.position[v]!==here.position[v])
   return here||!shapes?.length?null:onMap(candidate,objects,shapes,reach,far)
  slid=' · 교차로 옆으로 옮겨 놓아요'
 }
 for(const key of ['mapRoadId','mapAngleDeg','footA','footB'])delete found.options[key]
 // Half a turn of the street must not swap the two sides of a bridge.
 const rotation=(found.rotation-(candidate.rotation||0))%180?found.rotation:candidate.rotation||0
 let best=stand(candidate,objects,shapes,{...found,rotation})
 // Houses keep their place, so the bridge looks for another one along the street:
 // the first where each stairs has a direction that no house is in the way of.
 if(best.hard&&far){
  const Rules=root.AtlasConstraints,u=found.rotation%180?1:0,houses=objects.filter(Rules.isBuilding),{network}=root.AtlasGround.context(objects)
  const free=o=>[-1,1].every(side=>['left','right'].some(turn=>{
   const next={...o,options:{...o.options,stairA:turn,stairB:turn}},pieces=solids(next).filter(p=>!p.side||p.side===side)
   return !houses.some(h=>Rules.inBridge(next,h,pieces))
  }))
  for(let d=500;best.hard&&d<=far;d+=500)for(const side of [-1,1])if(best.hard){
   const position=[...found.position]
   position[u]+=side*d
   const near=S.crossingFit({...candidate,position},objects,0,0,true,network)
   if(near?.position.every((n,i)=>i===u||n===position[i])&&free({...candidate,position,rotation,options:near.options})){
    const next=stand(candidate,objects,shapes,{...near,rotation})
    if(!next.hard){best=next;slid=' · 건물 옆으로 비켜 놓아요'}
   }
  }
 }
 return {...found,...best,label:'차도 '+best.options.roadWidthMm/1000+' m'+slid+best.label}
}
// On a street of the map: the place nearest to the hand where the street is straight
// and neither its asphalt nor a house is in the way of the stairs.
function onMap(candidate,objects,shapes,reach,far,only){
 const street=root.AtlasMapBridge.under(shapes,candidate.position,reach,only)
 if(street)for(const spot of root.AtlasMapBridge.places(shapes,candidate,street,far)){
  const next=stand(candidate,objects,shapes,spot),{roadWidthMm:road}=next.options
  // Drawn onto another bridge it is refused, but it never goes there by itself.
  if(!next.road&&!(only?next.taken:next.hard))return {...next,guide:[-road/2,road/2].map(y=>world({...candidate,...next},[0,y])),
   label:'차도 '+road/1000+' m'+(spot.way?' · 곧고 빈 곳으로 옮겨 놓아요':'')+next.label}
 }
 return null
}
// `at` is where a bridge was tried in vain.
const hint=(objects,shapes,at)=>at&&shapes?.length&&root.AtlasMapBridge.under(shapes,at,0)?'근처에 육교를 놓을 곧고 빈 곳이 없어요. 건물이나 교차로에서 떨어진 곳을 눌러 보세요.':
 root.AtlasSnap.hasRoad(objects)?'차도나 옆 보도를 누르면 길에 맞춰 놓여요.':
 shapes?.some(s=>s.kind==='road')?'지도 차도의 곧은 곳을 누르면 길에 맞춰 놓여요.':'차도를 먼저 그린 뒤 그 위에 육교를 놓아 주세요.'
function issue(item,objects,shapes){
 const mapped=!!item.options.mapRoadId,found=!mapped&&root.AtlasSnap.crossingFit(item,objects)
 if(mapped?!root.AtlasMapBridge.holds(item,shapes):!found||found.rotation%180!==item.rotation%180||found.options.roadWidthMm!==item.options.roadWidthMm||
   !found.position.every((n,i)=>Math.abs(n-item.position[i])<.01))return {crossing:true,message:hint(objects,shapes,item.position)}
 if(root.AtlasStreams?.beneath(item,objects))return {crossing:true,message:'육교 계단이나 기둥이 하천에 닿아요. 하천에서 더 떨어뜨려 주세요.'}
 for(const o of objects){
  if(!supports(o)||o.instanceId===item.instanceId||o.position[2]!==item.position[2])continue
  const [x,y]=local(item,o.position)
  if(Math.abs(y)<100&&Math.abs(x)<frame(o).a+frame(item).a)
   return {crossing:true,blockerId:o.instanceId,message:'육교가 겹쳐요. 기존 육교에서 조금 더 떨어뜨려 주세요.'}
 }
}
// The bridges whose stairs run the other way now that these lots have another height.
function refit(objects,lots,shapes){
 if(!lots.some(root.AtlasGround.raised)||!objects.some(supports))return []
 const now=new Map(lots.map(o=>[o.instanceId,o])),next=objects.map(o=>now.get(o.instanceId)||o),layout=root.AtlasGround.context(next)
 return next.filter(supports).flatMap(o=>{
  const {length}=stuck(o,layout),options=length&&fit(o,next,0,0,0,shapes)?.options
  if(!options)return []
  const turned={...o,options:{...o.options}}
  for(const key of [...Object.keys(sides),...Object.values(lifts)])if(options[key]===undefined)delete turned.options[key];else turned.options[key]=options[key]
  return stuck(turned,layout).length<length?[turned]:[]
 })
}
// Where the bridge can stand now: where it is, or the better of the nearest
// places to both sides along the same street. A longer way is worth it if the
// stairs then end on a sidewalk.
function follow(o,objects,far){
 const S=root.AtlasSnap,{network}=root.AtlasGround.context(objects),u=o.rotation%180?1:0,v=1-u
 const own=objects.filter(q=>q.code==='road.straight'&&(q.rotation-o.rotation)%180===0&&q.position[v]===o.position[v]&&q.position[2]===o.position[2])
 let best,stay,least=Infinity
 for(const side of [-1,1])for(let d=0;d<=far;d+=3000){
  const position=[...o.position]
  position[u]+=side*d
  const found=S.crossingFit({...o,position},own,0,0,true,network,far),by=found&&(found.position[u]-o.position[u])*side
  if(!found||by<0)continue
  // Whole millimetres, rounded away from the junction.
  const way=Math.ceil(by-1e-6)
  position[u]=o.position[u]+side*way
  const next={...o,position,options:found.options},place=way<=far&&!issue(next,objects)&&fit(next,objects,0,0)
  if(!place)continue
  const spot={...next,options:place.options}
  if(place.taken){
   if(!way)stay=spot
   continue
  }
  if(!way&&!place.road)return spot
  if(way+500*place.cost<least){
   least=way+500*place.cost
   best=spot
  }
  if(!place.road)break
 }
 return best||stay
}
const same=(a,b)=>a.rotation===b.rotation&&a.position.every((n,i)=>n===b.position[i])&&
 [a,b].every(o=>Object.keys(o.options).every(k=>a.options[k]===b.options[k]))
// With the people on it. Trees and benches in its new place go, as for a new bridge.
function move(objects,now,next,riders){
 const turned=root.AtlasBearing.angle(now)!==root.AtlasBearing.angle(next)
 const at=p=>turned?[...world(next,local(now,p)).slice(0,2).map(Math.round),p[2]]:p.map((n,i)=>n+next.position[i]-now.position[i])
 return objects.map(o=>o===now?next:riders.has(o.instanceId)?{...o,position:at(o.position)}:o)
}
function swept(bridge,o){
 const Rules=root.AtlasConstraints
 return Rules.stands(o)&&!Rules.isBuilding(o)&&!supports(o)&&Rules.inBridge(bridge,o)
}
// What would stand in the stairs now that these lots have another height, and did
// not before. Both have their own ground: the stairs move, and the thing may ride.
function struck(objects,changes){
 if(!objects.some(supports))return null
 const Rules=root.AtlasConstraints,G=root.AtlasGround,now=new Map(changes.map(o=>[o.instanceId,o]))
 const next=objects.map(o=>now.get(o.instanceId)||o),layout=G.context(next),old=among(objects),fresh=among(next)
 for(const bridge of objects.filter(supports)){
  const turned=now.get(bridge.instanceId)||bridge,stairs=fresh(turned),S=root.AtlasStreams
  const water=S?.beneath(turned,next)
  if(water&&!S.beneath(bridge,objects))return {blockerId:water.instanceId,message:'육교 계단이 하천에 닿아요. 육교나 하천을 먼저 옮겨 주세요.'}
  for(const o of objects)if(!supports(o)&&Rules.stands(o)&&!Rules.inBridge(old(bridge),o)){
   const z=G.foundation(next,o,undefined,layout).z+(o.options.liftMm||0)
   if(Rules.inBridge(stairs,{...o,position:[o.position[0],o.position[1],z]}))return {blockerId:o.instanceId,message:'육교 계단이 '+Rules.josa(Rules.nameOf(o),'와','과')+' 겹쳐요. 먼저 옮기거나 지워 주세요.'}
  }
 }
 return null
}
// The bridge whose stairs or piers would stand on a street that comes to lie there.
function ran(before,after){
 const had=new Set(before),Rules=root.AtlasConstraints
 const streets=after.filter(o=>o.code==='road.straight'&&!o.options.mapAngleDeg&&!had.has(o))
 const on=(o,list)=>legs(o).some(([l,t,r,b])=>list.some(q=>{const [x,y,z,w]=Rules.bounds(q);return q.position[2]===o.position[2]&&Math.min(r,z)-Math.max(l,x)>100&&Math.min(b,w)-Math.max(t,y)>100}))
 return streets.length?after.find(o=>supports(o)&&on(o,streets)&&!before.some(q=>q.instanceId===o.instanceId&&on(q,before.filter(r=>r.code==='road.straight')))):undefined
}
// Whether its own street still has a straight piece for the deck right where it is.
function open(o,shapes,own){
 // A little narrower, because its place is in whole millimetres.
 const Map=root.AtlasMapBridge,street=own&&Map.under(shapes,o.position,0,s=>s===own)
 const [spot]=street?Map.places(shapes,{...o,options:{...o.options,widthMm:o.options.widthMm-10}},street,0):[]
 return !!spot&&spot.rotation===o.rotation&&spot.position.every((n,i)=>Math.abs(n-o.position[i])<=10)
}
// The streets of the map have been edited. A bridge stays on its own one, `hosts`
// tells which pieces are left of it, and goes only if none has room. `before` is
// the map as it was: a bridge that is no worse off now stays just as it is.
function followMap(objects,shapes,hosts,before){
 const riders=new Set(),edited=[]
 let note=''
 for(const old of objects.filter(o=>supports(o)&&o.options.mapRoadId)){
  const own=hosts(old.options.mapRoadId)
  const still=before&&own.some(s=>open(old,shapes,s))&&settled(old,objects,objects,before,shapes),spot=!still&&onMap(old,objects,shapes,20000,25000,s=>own.includes(s))
  const next=still||spot&&{...old,position:spot.position,rotation:spot.rotation,options:spot.options}
  if(next&&same(old,next))continue
  const up=new Set(L.riders(objects,old).map(o=>o.instanceId))
  for(const id of up)riders.add(id)
  objects=next?move(objects,old,next,up):objects.filter(o=>o!==old)
  if(next){
   const stairs=among(objects)(next)
   objects=objects.filter(o=>o===next||!swept(stairs,o))
  }
  edited.push(old,next)
  if(!next)note=' 육교는 놓을 자리가 없어 지웠어요.'
  // Put across the same street again it may lie a millimetre beside its old place.
  else if(next.position.some((n,i)=>Math.abs(n-old.position[i])>10))note=note||' 육교도 함께 옮겼어요.'
 }
 return {objects,riders,edited,note}
}
// Only what lies around a bridge decides where it goes. While a street is drawn
// that mostly stays as it was, so the last answers are kept. Of a long street
// just the piece that lies here counts, whatever happens at its far end.
const answers=new Map(),margin=15000
// The number of a drawing before the edit, which stays the same during one stroke.
const drawings=new WeakMap()
let drawn=0
function place(o,objects,far,seen,before){
 const f=frame(o),reach=[f.outer+margin,f.outer+margin]
 reach[o.rotation%180?1:0]=far+slide+Math.max(...f.stairs.map(s=>s.e))+margin
 const [l,t,r,b]=[...o.position.slice(0,2).map((n,i)=>n-reach[i]),...o.position.slice(0,2).map((n,i)=>n+reach[i])]
 if(before&&!drawings.has(before))drawings.set(before,++drawn)
 let key=JSON.stringify([far,o.position,o.rotation,o.options,drawings.get(before)])
 for(const q of objects){
  if(q===o||/^(people|vehicle)\./.test(q.code))continue
  let known=seen.get(q)
  if(!known){
   const {lengthMm,...rest}=q.options||{},street=q.code==='road.straight'&&!rest.mapAngleDeg
   known={box:root.AtlasConstraints.bounds(q),street,
    text:()=>JSON.stringify(street?[q.rotation,q.position[2],rest]:[q.code,q.position,q.rotation,q.options])}
   seen.set(q,known)
  }
  const [x,y,u,v]=known.box
  if(x>r||u<l||y>b||v<t)continue
  if(typeof known.text!=='string')known.text=known.text()
  key+=known.text
  if(known.street)key+=[Math.max(x,l),Math.max(y,t),Math.min(u,r),Math.min(v,b)]
 }
 let spot=answers.get(key)
 if(spot===undefined){
  const next=before&&settled(o,before,objects)||follow(o,objects,far)
  spot=next?{position:next.position,options:next.options}:null
 }
 // The newest stands last, and the oldest goes.
 answers.delete(key)
 answers.set(key,spot)
 if(answers.size>240)answers.delete(answers.keys().next().value)
 return spot&&{...o,position:[...spot.position],options:{...spot.options}}
}
// Whether a bridge is as well off in the new drawing as it was: on its street, off
// the asphalt, out of the walls. Then nobody touches it, only a sidewalk that got
// another width gives its stairs and lifts another size.
function settled(o,before,after,oldMap,map){
 if(issue(o,after,map))return null
 const [was,now]=[survey(o,before,oldMap),survey(o,after,map)]
 for(const side of [-1,1]){
  const [a,b]=[was,now].map(site=>site.rate(o.options,side))
  if(b.road&&!a.road||b.walled&&!a.walled||b.hard&&!a.hard||b.hit.length>a.hit.length)return null
 }
 const a=adapt(o,before,oldMap,true),b=adapt(o,after,map,true)
 return same(a,b)?o:b
}
// A bridge never stands in the way of a new street or junction. Near one of
// these boxes it moves along its own street, with the people on it, and turns
// its stairs off the asphalt. It only goes if no straight piece is left.
function giveWay(before,after,boxes,far=25000){
 const moved=[],lost=[],cleared=[],seen=new Map()
 let objects=after
 for(const old of before)if(supports(old)&&!old.options.mapRoadId){
  const now=objects.find(o=>o.instanceId===old.instanceId),f=now&&frame(now),run=now&&Math.max(...f.stairs.map(s=>s.e))
  const [w,d]=now?now.rotation%180?[f.outer,run]:[run,f.outer]:[],reach=15000
  if(!now||!boxes.some(([l,t,r,b])=>l<now.position[0]+w+reach&&r>now.position[0]-w-reach&&t<now.position[1]+d+reach&&b>now.position[1]-d-reach))continue
  const next=place(now,objects,far,seen,before!==after&&same(old,now)?before:undefined)
  if(!next){lost.push(old);objects=objects.filter(o=>o!==now);continue}
  if(same(now,next))continue
  const riders=new Set(L.riders(before,old).map(o=>o.instanceId))
  objects=move(objects,now,next,riders)
  // The stairs may have turned. Whoever stood on them is on the ground then.
  const G=root.AtlasGround,layout=G.context(objects),z=o=>G.foundation(objects,o,undefined,layout).z+(o.options.liftMm||0)
  objects=objects.map(o=>riders.has(o.instanceId)?{...o,position:[o.position[0],o.position[1],z(o)]}:o)
  moved.push(next)
  // What an old drawing already had under them stays there with a bridge that stays.
  const stairs=among(objects)(next),stood=next.position.every((n,i)=>n===old.position[i])&&among(before)(old)
  const gone=objects.filter(o=>o!==next&&swept(stairs,o)&&!(stood&&before!==after&&swept(stood,o)))
  cleared.push(...gone)
  objects=objects.filter(o=>!gone.includes(o))
 }
 return {objects,moved,lost,cleared}
}
function flip(item){
 const options={...item.options}
 for(const key of Object.keys(sides))options[key]=options[key]==='left'?'right':'left'
 return {...item,options}
}
// After every edit. The list gets new entries, because the old ones
// may belong to the scene before the edit.
function refresh(objects,shapes){
 const edited=[]
 objects.forEach((o,i)=>{
  if(!supports(o)||!o.options.lift||!o.options.roadWidthMm||o.options.mapRoadId&&!shapes)return
  const next=adapt(o,objects,shapes,true)
  if(same(o,next))return
  objects[i]=next
  edited.push(o,next)
 })
 return edited
}
function read(params){
 const out={widthMm:widths.includes(params.widthMm)?params.widthMm:3000}
 const {roadWidthMm:road,stairWidthMm:stair}=params
 if(Number.isInteger(road)&&road>=3000&&road<=19200)out.roadWidthMm=road
 if(Number.isInteger(stair)&&stair>=stairLimits[0]&&stair<=stairLimits[1])out.stairWidthMm=stair
 for(const key of Object.keys(sides))if(params[key]==='left'||params[key]==='right')out[key]=params[key]
 for(const key of ['footA','footB'])if(Number.isInteger(params[key])&&params[key]>0&&params[key]<=600)out[key]=params[key]
 if(typeof params.lift==='boolean')out.lift=params.lift
 if(out.lift)for(const key of Object.values(lifts))if(params[key]===true)out[key]=true
 if(out.lift&&wide(out)&&params.oneWay===true)out.oneWay=true
 return out
}
// `lack` is why a side has no lift, see `missing`.
function controls(o,placed,lack){
 const single=!wide(o)||o.liftA||o.liftB||o.oneWay
 return '<label class="row">육교 폭<select id="bridgeWidth">'+widths.map((n,i)=>
  '<option value="'+n+'"'+(n===(o.widthMm||3000)?' selected':'')+'>'+n/1000+' m</option>').join('')+'</select></label>'+
  '<small>난간 안쪽 폭이에요. 1분에 '+crowd[widths.indexOf(o.widthMm||3000)]+'이 건너는 곳에 맞아요.</small>'+
  '<label class="row">승강기<input type="checkbox" id="bridgeLift" '+(o.lift?'checked':'')+'></label>'+
  (lack?'<small>'+lack+'</small>':'')+
  (placed&&single?'<button class="wide" id="bridgeFlip">계단 방향 바꾸기</button>':'')+
  '<small>차 위로 4.5 m 넘게 띄우고 난간은 1.1 m로 세워요. 길이는 차도 폭을 따라가요.</small>'
}
function install(atlas){
 if(Object.hasOwn(atlas.items,code))return
 atlas.items[code]={nameKo:'육교',description:'차도 위 보행교 · 계단 · 난간',
  aliases:'보도육교 횡단보도육교 구름다리 보행육교 고가보도 입체횡단 계단 다리',
  category:'crossing',categoryCode:code,recipeId:code,version:'1',
  sha256:'8b3e79f3665529cbd107779c377162e2f3c36b939e2b36ad4298837d307a3415',
  design:{unit:'mm',dimensions:[16000,18200,6400]},widthChoicesMm:[],dependencies:{},
  layout:{length:33},state:'draft',verification:'concept',published:false}
 atlas.taxonomy.push({code,name_ko:'육교',kind:'recipe',definition:'차도 위를 건너는 보행자 전용 다리와 계단',
  exclude_or_distinguish:'차도 표시만 있으면 횡단보도, 차가 다니는 다리는 고가도로로 구별',
  required_attributes:'',photo_protocol:'concept_only',priority:'P1'})
}
L.register(code,floors)
if(root.ATLAS)install(root.ATLAS)
root.AtlasOverpass={code,widths,whole,supports,frame,legs,attach,among,stuck,expand,draw,solids,fit,refit,struck,ran,adapt,missing,refresh,issue,giveWay,followMap,flip,read,controls,hint,world,local,install}
})(globalThis)
