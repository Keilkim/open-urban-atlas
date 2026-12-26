// 하천. A cut in the ground with upright stone walls, water at the bottom and a
// flat walk beside it. Lots are cut by plots.js. Streets and sidewalks that reach
// from bank to bank go over it as bridges, everything else keeps off. What lies
// around a stream decides about its bridges, walls, rails and stairs. None of
// that is saved. Local +X runs along the stream, +Y across it.
(function(root){
'use strict'
const code='water.stream',L=root.AtlasLevels,PAVING='sidewalk.paving'
// In mm from the street: the walk, the water, the bottom of a bridge. A bicycle
// needs 2.5 m of height below it (KDS 51 90 10). Without a walk the water lies
// higher, or a narrow stream would show nothing but its wall.
const walk=-3000,deep=-3400,shallow=-1500,soffit=-500
// The stone on top of a wall, the widest walk, the share of the width that stays
// water (소하천설계기준 6장) and rails as on a wall next to people (KDS 34 50 55).
const lip=300,bank=2500,wet=.4,guard=1200
// 150 x 300 mm steps with a landing every 1.5 m of height, see KDS 34 50 50.
const stair={width:1200,top:1500,rest:1200,rise:150,run:300,half:10}
// Stepping stones, the long side across the way, and how far they look out of the
// water (KDS 34 50 45).
const stone={side:500,long:600,gap:100,up:150}
// An open strip between two bridges narrower than this is no gap but one bridge.
// Lengths go in steps, so an end may stop that much in front of a wall.
const SLIVER=1000,EPS=10,STEP=100,clear=soffit-walk
const supports=o=>(o?.code??o)===code
const stands=who=>/^(people|landscape|street_furniture|vehicle\.bicycle)/.test(who)
const height=o=>o.position[2]||0
const size=o=>root.AtlasSizes.of(code,o.options)
// The plan of a stream by itself: wall to wall, and the water between a and b.
function shape(o){
 const {widthMm:length,depthMm:width,walk:kind,stone:face}=size(o),half=width/2,wall=half-lip
 const across=kind==='stones',sides=kind==='both'||across?[-1,1]:kind==='one'?[-1]:kind==='other'?[1]:[]
 const room=Math.min(bank,(2*wall-width*wet)/(sides.length||1)),dry=s=>sides.includes(s)?room:0
 return {x:length/2,half,wall,sides,across,room,face,a:dry(-1)-wall,b:wall-dry(1),water:sides.length?deep:shallow}
}
const angle=o=>root.AtlasBearing.angle(o)
function local(o,point){
 return root.AtlasBearing.rot([point[0]-o.position[0],point[1]-o.position[1],0],-angle(o))
}
function world(o,[x,y,z=0]){
 return root.AtlasBearing.rot([x,y,z],angle(o)).map((v,i)=>v+o.position[i])
}
const span=(p,q)=>[Math.min(p[0],q[0]),Math.min(p[1],q[1]),Math.max(p[0],q[0]),Math.max(p[1],q[1])]
const inward=(o,b)=>span(local(o,b),local(o,b.slice(2)))
const beside=(o,q)=>q.instanceId!==o.instanceId&&Math.abs(height(q)-height(o))<=EPS&&!q.options?.mapAngleDeg

// Two streams in one line are one where water, walks and walls meet.
function goesOn(o,q){
 const s=shape(o),t=shape(q),turned=(q.rotation-o.rotation)%360,[,y]=local(o,q.position)
 return turned%180===0&&s.half===t.half&&s.water===t.water&&Math.abs(y)<EPS&&s.a===(turned?-t.b:t.a)&&s.b===(turned?-t.a:t.b)
}

// What its neighbours make of it, in local mm: the open parts between the bridges,
// the bridges themselves, the rails, the stairs and what the two ends look like.
function cut(o,objects){
 const P=root.AtlasPlots,s=shape(o),{x,half,wall,sides,room}=s,whole=[-x,-half,x,half]
 const around=objects.filter(q=>beside(o,q)&&(P.covers(q)||P.isLot(q)))
 const decks=around.filter(q=>P.covers(q)&&!supports(q)).flatMap(q=>P.takes(q).map(b=>
  ({b:inward(o,b),z:q.code===PAVING?q.options.walkHeightMm??150:0}))).filter(d=>P.meet(d.b,whole))
 const open=P.carve(whole,decks.map(d=>d.b)).filter(b=>b[2]-b[0]>=SLIVER||b[2]-b[0]>=2*x-EPS)
 // Ground against an end closes it with a wall, and so does a stream that it cannot
 // go on into. The rail between the two is that of the wider one. Otherwise the
 // stream just goes on.
 const joined=[],through=[false,false],bare=[false,false],closed=[-1,1].map((e,i)=>{
  const edge=[e>0?x:-x-STEP-EPS,-half,e>0?x+STEP+EPS:-x,half]
  let held=0
  for(const q of around){
   if(supports(q)){
    const b=inward(o,root.AtlasConstraints.bounds(q))
    if(!P.meet(b,edge))continue
    if(goesOn(o,q)){
     joined.push(q.instanceId)
     through[i]=true
     return false
    }
    const more=Math.min(-half-b[1],b[3]-half)
    if(more>EPS||more>-EPS&&((q.rotation-o.rotation)%180||q.instanceId<o.instanceId))bare[i]=true
    held=2*half
   }else for(const r of P.isLot(q)?[root.AtlasConstraints.bounds(q)]:P.takes(q)){
    const c=inward(o,r)
    if(P.meet(c,edge))held+=Math.min(c[3],half)-Math.max(c[1],-half)
   }
  }
  return held>SLIVER
 })
 const rails=[],stones=[],mid=lip/2,inset=100
 const parts=open.map(box=>({box,ends:[box[0]<=-x+1,box[2]>=x-1]}))
 for(const {k,at,lo,hi} of P.borders(open)){
  const out=k<2?-1:1,rim=k%2===1&&Math.abs(at)>=half-1,end=k%2===0&&Math.abs(at)>=x-1
  if(end&&!closed[+(out>0)])continue
  if(rim||end){
   const inner=at-out*lip
   stones.push(k%2?[lo,Math.min(at,inner),hi,Math.max(at,inner)]:[Math.min(at,inner),lo,Math.max(at,inner),hi])
   if(end&&bare[+(out>0)])continue
   const y=at-out*mid,start=lo<=-x+1?closed[0]?mid:0:-inset,stop=hi>=x-1?closed[1]?mid:0:-inset
   rails.push(k%2?{rim:out,from:[lo+start,y],to:[hi-stop,y],z:0}:{from:[y,lo+mid],to:[y,hi-mid],z:0})
  }else{
   // On the edge of a bridge, as high as the street or sidewalk there.
   const near=[at-(out<0?20:0),lo],far=[at+(out<0?0:20),hi],strip=k%2?[near[1],near[0],far[1],far[0]]:[near[0],near[1],far[0],far[1]]
   const y=at+out*inset,start=!(k%2)&&lo<=1-half?mid:0,stop=!(k%2)&&hi>=half-1?mid:0
   rails.push({deck:true,from:k%2?[lo,y]:[y,lo+start],to:k%2?[hi,y]:[y,hi-stop],z:Math.max(0,...decks.filter(d=>P.meet(d.b,strip)).map(d=>d.z))})
  }
 }
 const pits=P.carve(whole,[...P.carve(whole,open),...stones])
 const spot=parts.slice().sort((p,q)=>q.box[2]-q.box[0]-p.box[2]+p.box[0]).map(p=>p.box).find(b=>b[1]<=1-half&&b[3]>=half-1)
 // The stones lead from one walk to the other, in the middle of the same part.
 const ford=[]
 if(s.across&&spot){
  const {side,long,gap}=stone,mid=(spot[0]+spot[2])/2,n=Math.round((s.b-s.a+gap)/(side+gap)),pitch=(s.b-s.a+gap)/n
  for(let i=0;i<n;i++)ford.push([mid-long/2,s.a+i*pitch,mid+long/2,s.a+(i+1)*pitch-gap])
 }
 // One flight on each walk, where the wall is longest. The other side starts from
 // the other end, so that both are seen from somewhere.
 const flights=[],run=stair.top+2*(stair.half-1)*stair.run+stair.rest,before=spot?Math.min(1500,(spot[2]-spot[0]-run)/2):0
 if(room>=2*stair.width&&before>=lip+100)for(const side of sides){
  const turn=side,x0=turn>0?spot[0]+before:spot[2]-before,steps=[[x0,x0+turn*stair.top,0]]
  for(let i=1,u=stair.top;i<2*stair.half;i++){
   const long=i===stair.half?stair.rest:stair.run
   steps.push([x0+turn*u,x0+turn*(u+long),-i*stair.rise])
   u+=long
  }
  const y=side*(wall-stair.width)
  flights.push({side,turn,x0,x1:x0+turn*run,y0:Math.min(y,side*wall),y1:Math.max(y,side*wall),steps})
  // The rail on the wall leaves room to step on to the first landing.
  const gap=[x0,x0+turn*stair.top].sort((a,b)=>a-b)
  for(const r of rails.splice(0))if(r.rim!==side||r.to[0]<=gap[0]||r.from[0]>=gap[1])rails.push(r)
   else rails.push({...r,to:[gap[0],r.to[1]]},{...r,from:[gap[1],r.from[1]]})
 }
 return {...s,open,pits,stones,rails,flights,ford,closed,joined,through,parts,decks:P.carve(whole,open),
  lids:P.carve(whole,open.concat(decks.map(d=>d.b)))}
}
const attach=(o,objects)=>({...o,cut:cut(o,objects)})

const contains=(o,point)=>local(o,point).slice(0,2).every((n,i)=>Math.abs(n)<=[size(o).widthMm,size(o).depthMm][i]/2)

// Heights by place, for whoever can go down there. `levels` lists every floor from
// the top down. Nobody stands on the water, see ashore().
function floors(o,objects){
 const c=cut(o,objects),z=height(o),steps=c.flights.flatMap(f=>f.steps.map(s=>s[2]))
 return {levels:[...new Set([...steps,...c.sides.length?[walk]:[],...c.ford.length?[c.water+stone.up]:[],c.water])].sort((a,b)=>b-a).map(n=>z+n),at:point=>floor(o,c,point)}
}
const labels={stairs:'하천 계단',walk:'하천 산책로',ford:'징검다리',water:'물'}
function floor(o,c,point){
 const [x,y]=local(o,point),f=c.flights.find(f=>y>=f.y0&&y<=f.y1&&(x-f.x0)*f.turn>=0&&(f.x1-x)*f.turn>0)
 if(Math.abs(x)>c.x||Math.abs(y)>c.wall)return null
 const kind=f?'stairs':y<c.a||y>c.b?'walk':c.ford.length&&x>=c.ford[0][0]&&x<=c.ford[0][2]?'ford':'water'
 const at=f?f.steps.find(s=>(s[1]-x)*f.turn>0)[2]:kind==='walk'?walk:c.water+(kind==='ford'?stone.up:0)
 return {z:height(o)+at,under:height(o)+at,kind,label:labels[kind]}
}
// Its parts: the opening as one flat picture, and what stands in it or on its edge.
// `sunk` parts are seen through the opening only, see openings.js.
function expand(o){
 const c=o.cut||cut(o,[]),parts=[]
 const add=(id,more)=>parts.push({...o,instanceId:o.instanceId+'/'+id,owner:o.instanceId,...more})
 add('bed',{bed:c})
 for(const [i,[x0,y0,x1,y1]] of c.decks.entries())
  add('deck'+i,{sunk:true,solid:L.box(x0,x1,y0,y1,soffit,0),art:{kind:'solid',top:'roadFill',pieces:[{profile:[[x0,soffit],[x1,soffit],[x1,0],[x0,0]],y0,y1}]}})
 for(const {side,turn,x0,x1,y0,y1,steps} of c.flights){
  const foot=x1-turn*stair.run,edge=x0+turn*stair.top
  add('stair'+side,{sunk:true,solid:L.prism([[x0,walk],[x0,0],[edge,0],[foot,walk+stair.rise],[x1,walk]],y0,y1),art:{kind:'steps',turn,y0,y1,foot:walk,steps}})
  const y=side>0?y0+50:y1-50,rail=(id,p,q,floor)=>add('stair'+side+id,{sunk:true,solid:L.box(Math.min(p[0],q[0])-50,Math.max(p[0],q[0])+50,Math.min(p[1],q[1])-50,Math.max(p[1],q[1])+50,floor.at(-1)[2],guard),art:{kind:'rail',floor,high:guard}})
  const half=stair.half*stair.rise,u=edge+turn*(stair.half-1)*stair.run
  rail('/head',[x0+turn*50,y0],[x0+turn*50,y1],[[x0+turn*50,y0+50,0],[x0+turn*50,y1-50,0]])
  rail('/rail',[x0,y],[x1,y],[[x0+turn*50,y,0],[edge,y,0],[u,y,-half],[u+turn*stair.rest,y,-half],[x1,y,walk]])
 }
 for(const [i,{from:[x0,y0],to:[x1,y1],z}] of c.rails.entries())
  add('rail'+i,{solid:L.box(Math.min(x0,x1)-50,Math.max(x0,x1)+50,Math.min(y0,y1)-50,Math.max(y0,y1)+50,z,z+guard),art:{kind:'rail',floor:[[x0,y0,z],[x1,y1,z]],high:guard}})
 return {parts,relations:[]}
}
function install(atlas){
 if(Object.hasOwn(atlas.items,code))return
 const [length,width]=root.AtlasSizes.axes(code)
 atlas.items[code]={nameKo:'하천',description:'물길 · 산책로 · 돌벽',aliases:'개천 개울 도랑 천변 냇물 강 물 다리 징검다리',
  category:'water',categoryCode:code,recipeId:code,version:'1',sha256:'0'.repeat(64),
  design:{unit:'mm',dimensions:[length.length,width.length,guard]},widthChoicesMm:[],dependencies:{},
  layout:{length:1},state:'draft',verification:'concept',published:false}
 atlas.taxonomy.push({code,name_ko:'하천',kind:'recipe',definition:'길보다 낮은 물길과 옆의 산책로, 돌벽과 난간',
  exclude_or_distinguish:'그 위를 건너는 길은 차도나 보도로 구별',
  required_attributes:'',photo_protocol:'concept_only',priority:'P1'})
}
L.register(code,floors,stands)
if(root.ATLAS)install(root.ATLAS)
root.AtlasStreams={code,supports,shape,cut,attach,contains,floors,floor,expand,install,local,world,inward,walk,clear,stone}
})(globalThis)
