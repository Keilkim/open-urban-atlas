// A street drawn on an imported map. The path of the hand becomes a few
// straight legs at their true bearing. The ends meet the streets beside them,
// and every street it crosses gets a shared vertex, which is what makes a
// junction. Buildings are never covered. All lengths are plan millimetres.
globalThis.AtlasMapStroke=(()=>{
'use strict'
// Pull a leg parallel or square to the streets around it within this angle.
const TURN=8*Math.PI/180
// A survey point this close to a crossing is used instead of a second one.
const NEAR=800
// A gap between buildings narrower than this is not a street.
const NARROW=2000
// Keep a hair between asphalt and a wall, also after rounding to whole mm.
const AIR=50
// A street that ends on one that is moved gets at most this much longer or shorter,
// and one that goes on from its end turns no further than this.
const LEAD=30000
const SWAY=20*Math.PI/180
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x))
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1]
const whole=p=>p.map(n=>Math.round(n)+0)
const bearing=(a,b)=>Math.atan2(b[1]-a[1],b[0]-a[0])
// Signed turn from one bearing to another, and to the nearest quarter turn.
const wrap=t=>t-2*Math.PI*Math.round(t/(2*Math.PI))
const square=(angle,ref)=>{
 const t=ref-angle
 return t-Math.PI/2*Math.round(t/(Math.PI/2))
}
const along=(p,angle,t,side=0)=>[p[0]+Math.cos(angle)*t-Math.sin(angle)*side,p[1]+Math.sin(angle)*t+Math.cos(angle)*side]
function foot({a,u,v,length},[x,y]){
 const t=clamp((x-a[0])*u+(y-a[1])*v,0,length),p=[a[0]+u*t,a[1]+v*t]
 return {t,p,d:Math.hypot(x-p[0],y-p[1])}
}
// Crossing of two infinite lines, unless they are within three degrees.
function meet(a,b){
 const u=Math.cos(a.angle),v=Math.sin(a.angle),x=Math.cos(b.angle),y=Math.sin(b.angle),det=u*y-v*x
 if(Math.abs(det)<.05)return null
 const t=((b.p[0]-a.p[0])*y-(b.p[1]-a.p[1])*x)/det
 return [a.p[0]+u*t,a.p[1]+v*t]
}
// One straight piece between two points.
function run(a,b){
 const angle=bearing(a,b)
 return {a,b,angle,length:dist(a,b),u:Math.cos(angle),v:Math.sin(angle)}
}
// Where the way from a to b crosses such a piece, but for its own ends.
function across(a,b,s){
 if(!b||dist(a,b)<2)return null
 const angle=bearing(a,b),x=meet({p:a,angle},{p:s.a,angle:s.angle})
 if(!x||foot(s,x).d>1)return null
 const t=(x[0]-a[0])*Math.cos(angle)+(x[1]-a[1])*Math.sin(angle)
 return t>2&&t<dist(a,b)-2?x:null
}

// Not a mere point on the way of a straight street.
const turns=([a,b,c])=>!b||!!c||Math.abs(wrap(a.angle-b.angle))<165*Math.PI/180
const surveys=new WeakMap()
// Every straight piece of asphalt, and the places worth aiming for: open
// ends, junctions and real corners. A survey point on a straight run is none.
function survey(shapes){
 let plan=surveys.get(shapes)
 if(plan)return plan
 const segments=[],nodes=new Map()
 for(const [i,road] of shapes.entries())if(road.kind==='road'){
  const h=road.widthMm/2,{left,right}=road.walks||{}
  for(const [k,p] of road.points.entries()){
   const id=p.join(',')
   if(!nodes.has(id))nodes.set(id,{p,arms:[],h:0})
   const node=nodes.get(id)
   node.h=Math.max(node.h,h)
   for(const n of [k-1,k+1])if(road.points[n])node.arms.push({i,k,n,angle:bearing(p,road.points[n])})
   if(!k)continue
   const a=road.points[k-1],length=dist(a,p)
   segments.push({i,k,a,b:p,length,h,u:(p[0]-a[0])/length,v:(p[1]-a[1])/length,angle:bearing(a,p),
    left:left?.walkWidthMm||0,right:right?.walkWidthMm||0})
  }
 }
 const list=[...nodes.values()]
 for(const node of list){
  const [a,b]=node.arms
  node.real=turns(node.arms)
  if(b)continue
  const s=segments.find(s=>s.i===a.i&&s.k===Math.max(a.k,a.n))
  if(a.k)s.ends=true
  else s.starts=true
 }
 plan={segments,nodes:list}
 surveys.set(shapes,plan)
 return plan
}
// The street an end belongs to. A corner, junction or open end comes first,
// then the centre line. Standing on the asphalt or its sidewalk always counts,
// and so does an end that would lie on that asphalt with part of its width.
function attach(plan,p,{reach=0,half=0,skip}={}){
 let best=null
 for(const node of plan.nodes){
  const d=dist(node.p,p)
  if(!node.real||d>Math.max(half,clamp(node.h,reach/2,reach))||best&&d>=best.d||skip?.(node.arms[0].i,node))continue
  best={node,p:node.p,d,h:node.h}
 }
 if(best)return best
 let rank=Infinity
 for(const s of plan.segments){
  const q=foot(s,p),side=(p[1]-q.p[1])*s.u-(p[0]-q.p[0])*s.v
  if(q.d>Math.max(reach,s.h+(reach?Math.max(side<0?s.left:s.right,half):0))||skip?.(s.i,null,s))continue
  // Between two streets the nearer kerb decides, on asphalt the nearer line.
  const score=q.d<=s.h?q.d-1e6:q.d-s.h
  if(score<rank){rank=score;best={segment:s,p:q.p,d:q.d,h:s.h}}
 }
 return best
}
// Width of the streets most of this map is made of.
function usual(shapes){
 const rows=[]
 let total=0
 for(const s of shapes)if(s.kind==='road'){
  let length=0
  for(let i=1;i<s.points.length;i++)length+=dist(s.points[i-1],s.points[i])
  rows.push([s.widthMm,length]);total+=length
 }
 rows.sort((a,b)=>a[0]-b[0])
 let sum=0
 for(const [width,length] of rows)if((sum+=length)>=total/2)return clamp(width,3000,7200)
 return 4000
}

// The line a piece of the path was drawn on. Leave out what a hand rounds
// off next to a corner.
function trace(path,i,j,first,last){
 const at=[0]
 for(let k=i+1;k<=j;k++)at.push(at.at(-1)+dist(path[k-1],path[k]))
 const total=at.at(-1),lo=first?0:total*.15,hi=last?total:total*.85
 let w=0,x=0,y=0,xx=0,xy=0,yy=0
 for(let k=i+1;k<=j;k++){
  const m=(at[k-i]+at[k-i-1])/2,d=at[k-i]-at[k-i-1]
  if(m<lo||m>hi)continue
  const a=(path[k][0]+path[k-1][0])/2-path[i][0],b=(path[k][1]+path[k-1][1])/2-path[i][1]
  w+=d;x+=d*a;y+=d*b;xx+=d*a*a;xy+=d*a*b;yy+=d*b*b
 }
 const chord=bearing(path[i],path[j])
 if(!w)return {p:path[i],angle:chord}
 x/=w;y/=w
 const spread=Math.hypot(xx/w-x*x-yy/w+y*y,2*(xy/w-x*y))
 let angle=spread>1?Math.atan2(2*(xy/w-x*y),xx/w-x*x-yy/w+y*y)/2:chord
 if(Math.cos(angle-chord)<0)angle+=Math.PI
 return {p:[path[i][0]+x,path[i][1]+y],angle:wrap(angle)}
}
// The corners the hand meant. Tremor, a hook at either end and a slight bow are
// none.
function bends(path,slack,width){
 let points=globalThis.AtlasStrokePath.simplify(path,slack)
 for(let changed=true;changed&&points.length>2;){
  changed=false
  for(let i=1;i<points.length-1;i++){
   const a=points[i-1],b=points[i],c=points[i+1],angle=bearing(a,c)
   const turn=Math.abs(wrap(bearing(b,c)-bearing(a,b)))*180/Math.PI
   const off=Math.abs((b[0]-a[0])*Math.sin(angle)-(b[1]-a[1])*Math.cos(angle))
   const hook=i===1&&dist(a,b)<Math.max(slack,width*.85)||i===points.length-2&&dist(b,c)<Math.max(slack,width*.85)
   if(!hook&&!(turn<14&&off<slack*2.5))continue
   points=points.filter(p=>p!==b)
   changed=true
   break
  }
 }
 if(points.length<3)return points
 const at=points.map(p=>path.indexOf(p)),n=points.length-1
 const lines=at.slice(1).map((j,i)=>trace(path,at[i],j,!i,i===n-1))
 return points.map((p,i)=>{
  if(!i||i===n)return p
  const q=meet(lines[i-1],lines[i])
  return q&&dist(p,q)<=slack*1.5?q:p
 })
}

// How close leg a-b comes to leg p-q where the two run along each other. `t` and
// `y` place its start along that leg and beside it, `first` is where they meet.
function abreast(p,q,a,b,least){
 const angle=bearing(p,q),length=dist(p,q),c=Math.cos(angle),s=Math.sin(angle)
 if(Math.abs(Math.sin(bearing(a,b)-angle))>.26)return null
 const [[t,y],[u,z]]=[a,b].map(([x,y])=>[(x-p[0])*c+(y-p[1])*s,(y-p[1])*c-(x-p[0])*s])
 const lo=Math.max(0,Math.min(t,u)),hi=Math.min(length,Math.max(t,u))
 if(hi-lo<least)return null
 const at=n=>y+(z-y)*(n-t)/(u-t),[first,last]=t<u?[at(lo),at(hi)]:[at(hi),at(lo)]
 return {angle,length,t,y,first,gap:first*last<0?0:Math.min(Math.abs(first),Math.abs(last)),side:first+last<0?-1:1}
}
// One stroke never paves the same ground twice either. The arms of a hairpin and
// of a narrow U move apart, and it ends where it comes back over an earlier leg.
// Changes the points and answers whether the rest of them is gone.
function once(points,width,snap){
 for(let i=1;i<points.length-1;i++){
  const [a,b,c]=points.slice(i-1,i+2),angle=bearing(a,b)
  if(Math.cos(bearing(b,c)-angle)>-.866)continue
  const off=(c[1]-a[1])*Math.cos(angle)-(c[0]-a[0])*Math.sin(angle),side=off<0?-1:1
  points.splice(++i,0,along(b,angle,0,side*width))
  if(Math.abs(off)<width*1.5)points[i+1]=along(c,angle,0,side*width-off)
 }
 return trim(points,width,snap,snap?width-1:width/2)
}
// `least` is how far apart two legs that run along each other have to be.
function trim(points,width,snap,least){
 for(let j=2;j<points.length-1;j++)for(let i=0;i<j-1;i++){
  const [p,q,a,b]=[i,i+1,j,j+1].map(k=>points[k]),near=abreast(p,q,a,b,width)
  if(!near||near.gap>=width*1.5)continue
  // A knee in the short leg between the two arms is only tremor.
  if(snap&&j>i+2&&points.slice(i+2,j+1).reduce((sum,p,k)=>sum+dist(p,points[i+1+k]),0)<width*1.5){
   points.splice(i+2,j-i-2)
   j=i+2
  }
  const {angle,length,t,y,first,gap,side}=near
  if(gap>=least)continue
  if(snap&&j===i+2&&gap>=width/2){
   for(const k of [j,j+1])points[k]=along(points[k],angle,0,side*(width-gap))
   continue
  }
  // It ends on that leg. One that comes from aside ends where the two still
  // have room.
  const end=t<0?p:t>length?q:meet({p:points[j-1],angle:bearing(points[j-1],a)},{p,angle})
  points.length=j+1
  if(Math.abs(first)>=width)points.push(along(a,bearing(a,b),(Math.abs(y)-width)/Math.abs(Math.sin(bearing(a,b)-angle))))
  else if(j===i+2)points.pop()
  else if(end&&dist(end,a)<width)points[j]=end
  else if(t<0||t>length)points.push(end)
  return true
 }
 return false
}

// Two streets never share a strip of ground. A path along the kerb of one that is
// there already lies right against it, or against its sidewalk. Answers which
// pieces of it the path passes, in order, and on which side. With `over` also
// for a path on the asphalt itself, which else is that very street.
function beside({plan,width,reach,slack},points,over){
 const step=Math.max(500,width/6),near=Math.max(1500,reach*.6),far=over?0:near,rows=[]
 let total=0,run=0,gap=0,turn=0,lead=0,tail=0
 for(let i=1;i<points.length;i++){
  const a=points[i-1],length=dist(a,points[i]),angle=bearing(a,points[i]),n=Math.max(1,Math.ceil(length/step)),size=length/n
  total+=length
  for(let k=0;k<n;k++){
   const p=along(a,angle,size*(k+.5))
   let best=null
   for(const s of plan.segments){
    if(Math.abs(Math.sin(s.angle-angle))>=.18)continue
    const x=p[0]-s.a[0],y=p[1]-s.a[1],t=x*s.u+y*s.v,off=y*s.u-x*s.v
    if(t<0||t>s.length)continue
    const kerb=Math.abs(off)-s.h,walk=off<0?s.left:s.right,way=Math.cos(s.angle-angle)<0?-1:1
    if(kerb-walk-width/2<=far+near&&(!best||kerb<best.kerb))best={s,kerb,way,off:off*way,size,tight:kerb-walk-width/2<=far}
   }
   tail+=size
   if(!best)continue
   if(!rows.length)lead=tail-size
   rows.push(best)
   tail=0
   // A hand that drifts off a little is still beside it.
   if(best.tight)run+=size
   gap+=best.kerb*size;turn+=(over?best.off/best.s.h:Math.sign(best.off))*size
  }
 }
 const sum=rows.reduce((sum,r)=>sum+r.size,0)
 // A path that leaves the street does not follow it as a whole.
 if(!sum||run<total*.6||Math.max(lead,tail)>Math.max(width,reach)||!over&&(Math.abs(turn)<sum*.7||gap/sum<=Math.min(width/4,slack)))return null
 return {rows:rows.filter(r=>over||r.off*turn>0),side:turn<0?-1:1,on:Math.abs(turn)<=sum,least:step*1.5,roads:new Set(rows.map(r=>r.s.i))}
}
// The line of a new street of this width along those kerbs. Each piece starts at
// the miter of the corner it goes round.
function rail({plan,width},{side,rows,least}){
 const chain=[]
 function add(s,way,size){
  if(!chain.some(c=>c.s===s))chain.push({s,way,size,need:s.h+(side*way<0?s.left:s.right)})
 }
 for(const {s,way,size} of rows){
  const last=chain.at(-1)
  if(last?.s===s){last.size+=size;continue}
  // The hand may have cut a corner of that street.
  if(last?.s.i===s.i&&last.way===way)for(let k=last.s.k+way;(s.k-k)*way>0;k+=way)
   add(plan.segments.find(q=>q.i===s.i&&q.k===k),way,least*2)
  add(s,way,size)
 }
 const off=side*(Math.max(...chain.map(c=>c.need))+width/2)
 let lines=chain.filter(c=>c.size>least||chain.length<2).map(({s,way,size})=>{
  const angle=way<0?wrap(s.angle+Math.PI):s.angle
  return {p:along(way<0?s.b:s.a,angle,0,off),end:way<0?s.a:s.b,start:way<0?s.b:s.a,angle,length:size,set:true,pinned:true,sure:true,flush:true}
 })
 for(;;){
  for(const [i,line] of lines.entries())if(i){
   const last=lines[i-1],half=wrap(line.angle-last.angle)/2
   line.corner=same(last.end,line.start)?along(line.start,last.angle+half,0,off/Math.cos(half)):meet(last,line)||line.p
  }
  // On the inner side of a bend a short piece has no room left.
  const spent=lines.findIndex((line,i)=>i&&lines[i+1]&&
   (lines[i+1].corner[0]-line.corner[0])*Math.cos(line.angle)+(lines[i+1].corner[1]-line.corner[1])*Math.sin(line.angle)<500)
  if(spent<0)return lines
  lines=lines.filter((_,i)=>i!==spent)
 }
}
// Streets that may set the bearing of a leg: those at its ends, those it
// crosses and, with less say, those running beside it.
function bearings({plan,width},a,b,ends){
 const refs=ends.flatMap(end=>!end?[]:end.node?end.node.arms.map(arm=>[arm.angle,1]):[[end.segment.angle,1]])
 const m=[(a[0]+b[0])/2,(a[1]+b[1])/2]
 for(const s of plan.segments){
  if(s.length<4000)continue
  const p=meet({p:a,angle:bearing(a,b)},{p:s.a,angle:s.angle})
  const on=([x,y],q,r)=>(x-q[0])*(x-r[0])+(y-q[1])*(y-r[1])<=0
  if(p&&on(p,a,b)&&on(p,s.a,s.b))refs.push([s.angle,1.1])
  // A street next to the new one only corrects what looks like tremor. Right
  // beside it a wedge between the two would stand out.
  else if(s.length>=8000&&foot(s,m).d<15000)refs.push([s.angle,foot(s,m).d<s.h+width*2?1.2:2])
 }
 return refs
}
// Settle every leg on a line, best guess first. The second set keeps the
// bearings of the hand, in case the tidy one runs into something. `own` are the
// bearings of the hand at both ends, before those were moved to a joint.
function settle(state,points,from,to,own){
 const {plan,snap,reach,width}=state,half=width/2
 const n=points.length-1,fixed=n===1&&from?.node&&to?.node,single=n===1&&!from?.node&&!to?.node
 const lines=points.slice(1).map((b,i)=>{
  const a=points[i],angle=bearing(a,b)
  // The leg turns about its joint, about the press or about its middle.
  const p=!i&&(from?.node||!(n===1&&to?.node))?a:i===n-1?b:[(a[0]+b[0])/2,(a[1]+b[1])/2]
  return {p,angle,length:dist(a,b),pinned:!i&&!!from?.node||i===n-1&&!!to?.node}
 })
 if(!snap||fixed)return [lines]
 // Never swing the far end of a long leg away from the hand.
 const swing=Math.max(reach*.8,half)*(single?2:1),tidy=[]
 for(const [i,leg] of lines.entries()){
  const row=n>1&&!leg.pinned?beside(state,[points[i],points[i+1]]):null
  if(row){tidy.push(rail(state,row).reduce((a,b)=>b.length>a.length?b:a));continue}
  // Drawn on from an open end it goes on in line, also with the hand aside.
  const end=!i&&from?.node?from:i===n-1&&to?.node?to:null
  if(end?.node.arms.length===1){
   const hand=own[end===from?0:1],turn=square(hand,end.node.arms[0].angle),angle=hand+turn
   if(Math.abs(turn)<=TURN&&leg.length*Math.abs(Math.sin(angle-leg.angle))<=Math.max(reach,end.h+width/4)){
    tidy.push({...leg,angle,set:true,sure:true})
    continue
   }
  }
  let best=null,cost=TURN*1.2
  for(const [ref,weight] of bearings(state,points[i],points[i+1],[!i&&from,i===n-1&&to])){
   const turn=square(leg.angle,ref),rank=Math.abs(turn)*weight
   if(Math.abs(turn)>TURN||leg.length*Math.sin(Math.abs(turn))*weight>swing||rank>=cost)continue
   best=turn;cost=rank
  }
  tidy.push({...leg,angle:leg.angle+(best||0),set:best!==null})
 }
 // Without a street to follow, two legs still meet square if they nearly do.
 // On open ground the longest one shows the way.
 if(!tidy.some(leg=>leg.set)&&n>1)tidy.reduce((a,b)=>b.length>a.length?b:a).set=true
 for(let k=0;k<n;k++)for(let i=0;i<n;i++)for(const j of [i-1,i+1])if(!tidy[i].set&&tidy[j]?.set){
  const turn=square(tidy[i].angle,tidy[j].angle)
  if(Math.abs(turn)<=TURN&&tidy[i].length*Math.sin(Math.abs(turn))<=swing)Object.assign(tidy[i],{angle:tidy[i].angle+turn,set:true})
 }
 // Turned straight, the arms of a narrow U still keep clear of each other.
 for(let j=2;j<n;j++){
  const leg=tidy[j],{p,angle}=tidy[j-2],near=!leg.pinned&&abreast(points[j-2],points[j-1],points[j],points[j+1],width)
  if(!near||Math.abs(Math.sin(leg.angle-angle))>.02)continue
  const off=(leg.p[1]-p[1])*Math.cos(angle)-(leg.p[0]-p[0])*Math.sin(angle)
  if(Math.abs(off)<width)leg.p=along(leg.p,angle,0,near.side*width-off)
 }
 // A long stroke turns about its middle, so that both ends stay near.
 const turned=single&&tidy[0].set?[{...tidy[0],p:[(points[0][0]+points[1][0])/2,(points[0][1]+points[1][1])/2]}]:null
 // A junction or an open end just off the line wants the street to go
 // through it, as long as the hand stays on the asphalt.
 for(const list of [tidy,turned||[]])for(const [i,leg] of list.entries()){
  if(leg.pinned)continue
  let shift=null
  for(const node of plan.nodes){
   if(!node.real)continue
   const x=node.p[0]-leg.p[0],y=node.p[1]-leg.p[1],c=Math.cos(leg.angle),s=Math.sin(leg.angle)
   const off=y*c-x*s,t=(points[i][0]-leg.p[0])*c+(points[i][1]-leg.p[1])*s,at=x*c+y*s-t
   if(at<-half||at>leg.length+half||Math.abs(off)>Math.min(half,node.h)||shift!==null&&Math.abs(off)>=Math.abs(shift))continue
   shift=off
  }
  // Along a kerb it lies against that, rather than leave a sliver. A hand on the
  // sidewalk is nearer to that place than to the middle of the street.
  if(shift===null&&leg.set){
   const c=Math.cos(leg.angle),s=Math.sin(leg.angle)
   const [a,b]=[points[i],points[i+1]].map(([x,y])=>[(x-leg.p[0])*c+(y-leg.p[1])*s,(y-leg.p[1])*c-(x-leg.p[0])*s])
   shift=kerbs(state,along(leg.p,leg.angle,a[0]),along(leg.p,leg.angle,b[0]),width*1.5).flatMap(([lo,hi,mid])=>[lo-half,hi+half].map(n=>[n,Math.max(lane(state),Math.abs(n-mid)/2+1)]))
    .filter(([n,far])=>Math.max(Math.abs(n),Math.abs(a[1]-n),Math.abs(b[1]-n))<=far).sort((p,q)=>Math.abs(p[0])-Math.abs(q[0]))[0]?.[0]
   if(shift)leg.sure=true
  }
  if(shift)leg.p=along(leg.p,leg.angle,0,shift)
 }
 return [tidy,...turned?[turned]:[],...n>1?tidy.map((leg,i)=>leg.set?tidy.map((l,j)=>i===j?lines[i]:l):null).filter(Boolean):[],lines]
}
// How far a joint may lie beside the place where the hand met the street.
// Within half the width the hand is still on the new asphalt.
const lane=({reach,width})=>Math.max(reach*.6,1500,width/2)
// Turn the lines back into a path. An end on a street sits where the line
// meets its centre, an open end stays level with the hand.
function build(state,lines,points,from,to){
 const {plan,reach}=state,n=lines.length,out=[]
 function end(line,hand,at,next){
  if(at?.node)return at.p
  if(!at)return along(line.p,line.angle,(hand[0]-line.p[0])*Math.cos(line.angle)+(hand[1]-line.p[1])*Math.sin(line.angle))
  // The street may be met before the hand stops, then the rest runs along it.
  const way=bearing(hand,next),c=Math.cos(way),v=Math.sin(way),room=dist(hand,next)
  let best=null,limit=Infinity
  for(const s of plan.segments)if(s.i===at.segment.i){
   const q=meet(line,{p:s.a,angle:s.angle})
   if(!q||foot(s,q).d>1)continue
   const x=q[0]-hand[0],y=q[1]-hand[1],t=x*c+y*v
   // A hand beside the street is led back to it at its own angle.
   if(Math.abs(y*c-x*v)>lane(state)||t>room*.7||t<-Math.max(reach,at.h,at.d*2)||Math.abs(t)>=limit)continue
   best=q;limit=Math.abs(t)
  }
  // Going to the hand instead would bend a leg that has its bearing.
  return best||(line.set?null:at.p)
 }
 out.push(end(lines[0],points[0],from,points[1]))
 for(let i=1;i<n;i++){
  const q=lines[i].corner||meet(lines[i-1],lines[i])
  if(!q||dist(q,points[i])>Math.max(reach*2,state.width))return null
  out.push(q)
 }
 out.push(end(lines[n-1],points[n],to,points[n-1]))
 if(!out[0]||!out[n])return null
 // A leg that turned round has no room between its neighbours.
 for(let i=0;i<n;i++)if(dist(out[i],out[i+1])<1||n>1&&Math.cos(bearing(out[i],out[i+1])-lines[i].angle)<.5)return null
 return out
}

// Asphalt between two stations of a leg, with a round end where it is open.
// The polygon lies around the true circle, never inside it.
function strip(a,b,h,from=0,to=dist(a,b),round=false){
 const angle=bearing(a,b),r=h/Math.cos(Math.PI/24)
 const cap=round?Array.from({length:12},(_,i)=>Math.PI*((i+.5)/12-.5)).map(t=>along(a,angle,to+r*Math.cos(t),r*Math.sin(t))):[]
 return [along(a,angle,from,h),along(a,angle,from,-h),along(a,angle,to,-h),...cap,along(a,angle,to,h)]
}
const disc=(p,h)=>Array.from({length:20},(_,i)=>along(p,i*Math.PI/10,h/Math.cos(Math.PI/20)))
const area=points=>points.reduce((sum,[x,y],i)=>sum+x*points[(i+1)%points.length][1]-y*points[(i+1)%points.length][0],0)/2
// The part of an outline that lies on such a strip.
function clip(ring,outline){
 // The round end begins in line with the sides, so only the whole ring tells
 // which side of an edge is its inside.
 const turn=Math.sign(area(ring))
 return ring.reduce((points,a,i)=>{
  const b=ring[(i+1)%ring.length],inside=p=>turn*((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0]))
  return points.flatMap((q,k)=>{
   const p=points.at(k-1),d=inside(p),e=inside(q)
   const cut=d>=0!==e>=0?[[p[0]+(q[0]-p[0])*d/(d-e),p[1]+(q[1]-p[1])*d/(d-e)]]:[]
   return e>=0?[...cut,q]:cut
  })
 },outline)
}
// A building already standing on another street is no reason to stop where
// the new street only shares that same asphalt.
function under(plan,ring,building){
 const clipped=clip(ring,building.points)
 return clipped.length>0&&plan.segments.some(s=>clipped.every(p=>foot(s,p).d<=s.h+1))
}
function hit(state,ring){
 return state.solid(ring,b=>!b.paved||!under(state.plan,ring,b))
}
// Length of a leg that lies on the asphalt of the street at its end.
const skip=(end,a,b,h)=>{
 if(!end)return 0
 const arms=end.node?end.node.arms.map(arm=>arm.angle):[end.segment.angle]
 const sin=Math.min(...arms.map(angle=>Math.abs(Math.sin(bearing(a,b)-angle))))
 return Math.min(dist(a,b),end.h/Math.max(sin,.5))
}
// First place where the street would cover a building.
function blocked(state,points,h,from,to){
 h+=AIR
 const n=points.length-1
 for(let i=0;i<n;i++){
  const a=points[i],b=points[i+1]
  if(!i&&!from&&hit(state,disc(a,h))||hit(state,strip(a,b,h))||(i<n-1||!to)&&hit(state,disc(b,h)))return i
 }
 return -1
}
// Streets already there that a leg runs along, as strips of its own frame with
// the place of their centre lines.
function kerbs({plan},a,b,least){
 const angle=bearing(a,b),length=dist(a,b),c=Math.cos(angle),s=Math.sin(angle),strips=[]
 const local=([x,y])=>[(x-a[0])*c+(y-a[1])*s,(y-a[1])*c-(x-a[0])*s]
 for(const q of plan.segments){
  if(Math.abs(Math.sin(q.angle-angle))>.1)continue
  const [u,m]=local(q.a),[v,n]=local(q.b),lo=Math.max(0,Math.min(u,v)),hi=Math.min(length,Math.max(u,v))
  if(hi-lo<least)continue
  const back=v<u,at=[lo,hi].map(t=>m+(n-m)*(t-u)/(v-u))
  strips.push([Math.min(...at)-q.h-(back?q.right:q.left),Math.max(...at)+q.h+(back?q.left:q.right),(at[0]+at[1])/2])
 }
 return strips
}
// Whether more than `spare` of the width would lie on a street the path runs
// along. The mouth of a branch is no such strip, if the street leads on from it.
function crowds({plan},path,h,spare){
 return path.some((b,i)=>{
  if(!i)return false
  const a=path[i-1],angle=bearing(a,b),length=dist(a,b),c=Math.cos(angle),s=Math.sin(angle)
  const local=([x,y])=>[(x-a[0])*c+(y-a[1])*s,(y-a[1])*c-(x-a[0])*s]
  const on=(p,road)=>plan.segments.some(q=>q.i===road&&foot(q,p).d<2)
  return plan.segments.some(q=>{
   if(Math.abs(Math.sin(q.angle-angle))>=.18)return false
   const [u,m]=local(q.a),[v,n]=local(q.b),lo=Math.max(0,Math.min(u,v)),hi=Math.min(length,Math.max(u,v)),part=(hi-lo)/16
   if(hi-lo<h)return false
   const low=q.h+(v<u?q.right:q.left),high=q.h+(v<u?q.left:q.right)
   let area=0,first=null,last=0
   for(let k=0;k<16;k++){
    const t=lo+part*(k+.5),at=m+(n-m)*(t-u)/(v-u),over=Math.min(h,at+high)-Math.max(-h,at-low)-spare
    if(over<=0)continue
    area+=over*part;first??=t;last=t
   }
   return area>1e6&&!(last<length/2&&on(a,q.i))&&!(first>length/2&&on(b,q.i))
  })
 })
}
// Whether a leg lies on a street that runs the same way, however that one is bent.
// Two that part or meet at a slight angle share a mouth, which is no such place.
function atop(segments,a,b,h){
 const {angle,length}=run(a,b),c=Math.cos(angle),s=Math.sin(angle),roads=new Map()
 const local=([x,y])=>[(x-a[0])*c+(y-a[1])*s,(y-a[1])*c-(x-a[0])*s]
 for(const q of segments)if(Math.abs(Math.sin(q.angle-angle))<.18){
  const [u,m]=local(q.a),[v,n]=local(q.b),lo=Math.max(0,Math.min(u,v)),hi=Math.min(length,Math.max(u,v)),step=(hi-lo)/16
  const low=q.h+(v<u?q.right:q.left),high=q.h+(v<u?q.left:q.right)
  for(let k=0;hi>lo&&k<16;k++){
   const t=lo+step*(k+.5),at=m+(n-m)*(t-u)/(v-u),over=Math.min(h,at+high)-Math.max(-h,at-low)-400
   if(over>0)roads.set(q.i,[...roads.get(q.i)||[],{t,over,area:over*step}])
  }
 }
 return [...roads].some(([i,rows])=>{
  rows.sort((p,q)=>p.t-q.t)
  const first=rows[0],last=rows.at(-1),most=Math.max(...rows.map(r=>r.over)),on=p=>segments.some(q=>q.i===i&&foot(q,p).d<2)
  return rows.reduce((sum,r)=>sum+r.area,0)>1e6&&!(last.t<length/2&&last.over<most/2&&on(a))&&!(first.t>length/2&&first.over<most/2&&on(b))
 })
}
// How far aside a leg has to go to pass the buildings and streets next to it.
function room(state,a,b,h,lo,hi){
 const angle=bearing(a,b),c=Math.cos(angle),s=Math.sin(angle),walls=kerbs(state,a,b,h*3)
 for(const {points,box} of state.blocks){
  const m=[(a[0]+b[0])/2,(a[1]+b[1])/2],r=dist(a,b)/2+3*h
  if(Math.abs(box.x-m[0])>box.w/2+r||Math.abs(box.y-m[1])>box.h/2+r)continue
  let ring=points.map(([x,y])=>[(x-a[0])*c+(y-a[1])*s,(y-a[1])*c-(x-a[0])*s])
  for(const [sign,edge] of [[1,lo],[-1,hi]])ring=ring.flatMap((q,k)=>{
   const p=ring.at(k-1),d=sign*(p[0]-edge),e=sign*(q[0]-edge)
   const cut=d>0!==e>0?[[edge,p[1]+(q[1]-p[1])*d/(d-e)]]:[]
   return e>0?[...cut,q]:cut
  })
  if(ring.length)walls.push([Math.min(...ring.map(q=>q[1])),Math.max(...ring.map(q=>q[1]))])
 }
 return walls
}
function aside(walls,h,limit){
 h+=AIR
 const free=n=>walls.every(([lo,hi])=>n+h<=lo+.01||n-h>=hi-.01)
 return [0,...walls.flatMap(([lo,hi])=>[lo-h,hi+h])].filter(n=>Math.abs(n)<=limit&&free(n)).sort((a,b)=>Math.abs(a)-Math.abs(b))[0]
}
// Move single legs aside until the whole street is clear at this width.
function squeeze(state,lines,points,from,to,width){
 const h=width/2
 let now=lines,spare=null
 for(let k=0;k<4;k++){
  const path=build(state,now,points,from,to)
  if(!path)break
  const free=blocked(state,path,h,from,to)<0
  if(free&&!(state.snap&&crowds(state,path,h,2*AIR)))return path
  if(!state.snap)return null
  // At a slight angle two kerbs may touch where there is no more room.
  if(free&&!crowds(state,path,h,400))spare||=path
  let moved=false
  now=now.map((line,i)=>{
   if(line.pinned||moved)return line
   const a=path[i],b=path[i+1],length=dist(a,b)
   const lo=!i&&from?0:-h,hi=i===now.length-1&&to?length:length+h
   const off=((a[0]-lines[i].p[0])*Math.sin(line.angle)-(a[1]-lines[i].p[1])*Math.cos(line.angle))
   // The hand stays on the asphalt or as close to it as a hand can aim.
   const limit=Math.max(h,Math.min(state.slack,3000))
   const shift=aside(room(state,a,b,h,lo,hi),h,limit*2)
   if(!shift||Math.abs(shift-off)>limit)return line
   moved=true
   return {...line,p:along(line.p,line.angle,0,shift)}
  })
  if(!moved)break
 }
 return spare
}
// Length of new ground this path would pave, or how much of it leads away
// from the streets already there.
function fresh({plan},path,margin=0){
 let sum=0
 for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i],length=dist(a,b),angle=bearing(a,b),n=Math.ceil(length/500)
  const near=plan.segments.filter(s=>Math.abs(s.a[0]+s.b[0]-a[0]-b[0])<=Math.abs(s.a[0]-s.b[0])+Math.abs(a[0]-b[0])+2*(s.h+margin)&&
   Math.abs(s.a[1]+s.b[1]-a[1]-b[1])<=Math.abs(s.a[1]-s.b[1])+Math.abs(a[1]-b[1])+2*(s.h+margin))
  for(let k=0;k<n;k++){
   const p=along(a,angle,length*(k+.5)/n)
   if(!near.some(s=>foot(s,p).d<=s.h+margin))sum+=length/n
  }
 }
 return sum
}
// The way along the path up to the first building, or nothing worth drawing.
function reach(state,path,h,from,to,least){
 const i=blocked(state,path,h,from,to)
 if(i<0)return {path,length:fresh(state,path)}
 const a=path[i],b=path[i+1],length=dist(a,b)
 const clear=t=>!hit(state,strip(a,b,h+AIR,0,t,true))
 let near=i?0:Math.min(length,(from?skip(from,a,b):0)+least),far=length
 if(!i&&!from&&hit(state,disc(a,h+AIR))||!clear(near))return null
 while(far-near>20){
  const mid=(near+far)/2
  if(clear(mid))near=mid
  else far=mid
 }
 const out=path.slice(0,i+1)
 if(near>1)out.push(along(a,bearing(a,b),near))
 const total=fresh(state,out)
 return out.length>1&&total>=least?{path:out,length:total}:null
}
// Draw as much of the path as there is room for: as drawn, then aside, then
// narrower if the width was not chosen, and at last only as far as a wall.
// `sets` gives the lines to try at a width, and the corners between them.
function clear(state,sets,from,to){
 const {width,auto}=state,widths=[width]
 if(auto&&state.snap)for(let w=width-200;w>=Math.min(NARROW,width);w-=200)widths.push(w)
 for(const w of widths)for(const [lines,points] of sets(w)){
  const path=squeeze(state,lines,points,from,to,w)
  if(path)return {path,width:w,from,to,flush:lines.some(l=>l.flush)}
 }
 let best=null
 for(const w of [width,...(widths.length>1?[widths[widths.length>>1],widths.at(-1)]:[])])for(const [lines,points] of sets(w)){
  const path=build(state,lines,points,from,to)
  if(!path)continue
  const total=points.reduce((sum,p,i)=>i?sum+dist(p,points[i-1]):0,0),tries=[[path,0,false],[path,0,true]]
  // Passing the corner of one house may open the way to the next wall.
  const stop=state.snap?blocked(state,path,w/2,from,to):-1,line=lines[stop]
  if(line&&!line.pinned){
   const limit=Math.max(w/2,Math.min(state.slack,3000)),a=path[stop],b=path[stop+1]
   const walls=[1,.6,.3].flatMap(part=>room(state,a,b,w/2,0,dist(a,b)*part))
   const sides=[...new Set(walls.flatMap(([lo,hi])=>[lo-w/2-AIR*1.2,hi+w/2+AIR*1.2]))]
    .filter(n=>Math.abs(n)<=limit).sort((a,b)=>Math.abs(a)-Math.abs(b)).slice(0,8)
   for(const n of sides){
    const moved=lines.map(l=>l===line?{...l,p:along(l.p,l.angle,0,n)}:l)
    const next=build(state,moved,points,from,to)
    if(next)tries.push([next,Math.abs(n)/limit,false])
   }
  }
  for(const [path,shift,back] of tries){
   const least=Math.max(w,3000,back?total*.3:0)
   const way=back?reach(state,path.slice().reverse(),w/2,to,from,least):reach(state,path,w/2,from,to,least)
   if(!way||state.snap&&crowds(state,way.path,w/2,400))continue
   // Prefer the side the stroke started from, the width it was drawn at and
   // the line under the hand.
   const score=way.length*(back?.4:1)*(w===width?1.6:1)*(1-shift*.3)
   if(best&&score<=best.score)continue
   const {length}=way
   best=back?{path:way.path.reverse(),from:null,to}:{path:way.path,from,to:null}
   Object.assign(best,{score,length,width:w,stopped:true,flush:lines.some(l=>l.flush)})
  }
 }
 return best
}

// Parts of the stroke that run along a street already there add nothing. A
// branch leaving at more than ten degrees is a street of its own, and what goes
// on past the end of a street makes that one longer.
function covered(state,points){
 const {plan,width,slack,reach}=state,step=Math.max(300,width/8),rows=[]
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],length=dist(a,b),angle=bearing(a,b),n=Math.max(1,Math.ceil(length/step))
  const near=plan.segments.filter(s=>Math.abs(Math.sin(s.angle-angle))<.18&&
   Math.abs(s.a[0]+s.b[0]-a[0]-b[0])<Math.abs(s.a[0]-s.b[0])+Math.abs(a[0]-b[0])+2*(s.h+width)&&
   Math.abs(s.a[1]+s.b[1]-a[1]-b[1])<Math.abs(s.a[1]-s.b[1])+Math.abs(a[1]-b[1])+2*(s.h+width))
  for(let k=i>1?1:0;k<=n;k++){
   const p=along(a,angle,length*k/n)
   let s=null,gap=width/2
   for(const q of near){
    const t=(p[0]-q.a[0])*q.u+(p[1]-q.a[1])*q.v,d=foot(q,p).d-q.h
    if(d<gap&&!(q.starts&&t<0||q.ends&&t>q.length)){s=q;gap=d}
   }
   rows.push({p,on:!!s,s,gap,corner:k===n})
  }
 }
 // A short overlap is only the mouth of a slanted branch.
 const runs=[]
 for(const row of rows){
  const last=runs.at(-1)
  if(last&&last.on===row.on)last.rows.push(row)
  else runs.push({on:row.on,rows:[row]})
 }
 const length=rows=>rows.reduce((sum,r,i)=>i?sum+dist(r.p,rows[i-1].p):0,0)
 // The vertex of the street that the stroke passes where it leaves or enters it.
 const tip=({s},{p})=>{
  const t=(p[0]-s.a[0])*s.u+(p[1]-s.a[1])*s.v,v=t<=0?s.a:t>=s.length?s.b:null
  const node=v&&plan.nodes.find(n=>same(n.p,v))
  return node?{node,p:v,d:0,h:node.h}:null
 }
 // Over the open end of a street it leads that one on, however short the overlap.
 const on=(run,i)=>[[run.rows[0],runs[i-1]?.rows.at(-1)],[run.rows.at(-1),runs[i+1]?.rows[0]]].some(([a,b])=>b&&tip(a,b)?.node.arms.length===1)
 // Next to the asphalt rather than on it, it is a street beside that one.
 for(const run of runs.filter((run,i)=>run.on&&(length(run.rows)<width*1.5&&!on(run,i)||
  run.rows.reduce((sum,r)=>sum+r.gap,0)>run.rows.length*Math.min(width/4,slack))))run.on=false
 if(!runs.some(run=>run.on))return [points]
 // The branch goes on over the asphalt towards the centre line, so that it
 // keeps its bearing up to the joint.
 const mouth=rows=>{
  let n=Math.min(1,rows.length)
  while(n<rows.length&&length(rows.slice(0,n+1))<=rows[0].s.h*3&&foot(rows[0].s,rows[n].p).d<foot(rows[0].s,rows[n-1].p).d)n++
  return rows.slice(0,n)
 }
 // At a slight angle it branches off beside the place where the hand left the
 // asphalt. The line of the hand would meet the centre line far away.
 const fork=(rows,next)=>{
  const {s,p}=rows.at(-1)
  if(Math.abs(Math.sin(s.angle-bearing(p,next.p)))>=.18)return null
  const mean=rows.reduce((sum,r)=>sum+r.gap,0)/rows.length,left=rows.findLast(r=>r.gap<=Math.max(0,mean))||rows.at(-1)
  const q=foot(left.s,left.p)
  return {segment:left.s,p:q.p,d:0,h:left.s.h}
 }
 const free=[]
 let open=null
 for(const [i,run] of runs.entries()){
  if(run.on){
   if(open){
    const end=tip(run.rows[0],open.at(-1)),way=end?null:fork(run.rows.slice().reverse(),open.at(-1))
    open.to=end||way
    open.push(...way?[{p:way.p}]:mouth(run.rows))
   }
   open=null
   continue
  }
  if(!open){
   const rows=i?runs[i-1].rows:[],end=i?tip(rows.at(-1),run.rows[0]):null,way=i&&!end?fork(rows,run.rows[0]):null
   free.push(open=way?[{p:way.p}]:mouth(rows.slice().reverse()).reverse())
   if(i)open.from=end||way
  }
  open.push(...run.rows)
 }
 // What is left has to lead away from the street it was drawn along, or on from
 // its open end.
 const away=({p})=>plan.segments.every(s=>foot(s,p).d>s.h+width),ends=at=>at?.node?.arms.length===1
 return free.filter(list=>{
  const {from,to}=list
  if(ends(from)&&ends(to))return dist(from.p,to.p)>300
  if(ends(from)&&!to||ends(to)&&!from)return list.some(r=>dist(r.p,(from||to).p)>Math.max(reach,width/2))
  return length(list)>width*1.5&&list.some(away)
 }).map(list=>Object.assign(list.filter((r,i)=>!i||i===list.length-1||r.corner).map(r=>r.p),{from:list.from,to:list.to}))
}

// An end that comes back to the stroke itself closes the loop there.
function close(state,{path,from,to},h){
 const n=path.length-1,limit=Math.max(state.reach,h*2),b=path[n]
 if(to||n<3||!state.snap)return path
 const leg=i=>{
  const a=path[i-1],angle=bearing(a,path[i])
  return {a,p:a,angle,length:dist(a,path[i]),u:Math.cos(angle),v:Math.sin(angle)}
 }
 let next=null
 // Back beside the way out it is an open U.
 const turn=leg(n).angle-leg(1).angle,flat=Math.abs(Math.sin(turn))<.15
 if(!from&&!(flat&&Math.cos(turn)<0)&&(dist(path[0],b)<=limit||flat&&foot(leg(1),b).d<=limit)){
  const q=meet(leg(1),leg(n)),r=meet(leg(1),leg(n-1))
  if(!flat&&q&&dist(q,b)<=limit*1.5&&dist(q,path[0])<=limit*1.5)next=[q,...path.slice(1,-1),q]
  // It began in the middle of a side.
  else if(r&&dist(r,path[n-1])<=limit)next=[path[0],...path.slice(1,-2),r,path[0]]
 }else{
  const near=path.slice(1,-2).map((_,i)=>({i:i+1,line:leg(i+1),...foot(leg(i+1),b)}))
   .filter(({line})=>Math.abs(Math.sin(line.angle-leg(n).angle))>.26).sort((a,b)=>a.d-b.d)[0]
  if(!near||near.d>limit)return path
  const q=meet(near.line,leg(n)),x=q&&foot(near.line,q).d<1&&dist(q,b)<=limit*1.5?q:near.p
  // A stub that it began with is no tail.
  const stub=near.i===1&&dist(path[0],x)<h*2,p=stub&&from?path[0]:x,corner=[near.i-1,near.i].map(i=>path[i]).find(v=>dist(v,p)<NEAR)
  next=corner&&!stub?[...path.slice(0,-1),corner]:[...stub?[]:path.slice(0,near.i),p,...path.slice(near.i,-1),p]
 }
 // Not by laying its last leg over another one.
 const [y,z]=next?next.slice(-2):[],clash=next?.slice(1,-2).some((q,i)=>abreast(next[i],q,y,z,h*2)?.gap<h*2-1)
 return next&&!clash&&blocked(state,next,h,1,1)<0?next:path
}

// Give every street on the way the same integer point as the new one.
function weave(state,points,from,to,near=NEAR){
 const {plan,shapes}=state,out=[],joints=[],marks=[],half=state.width/2
 function share(s,p){
  if(same(p,s.a)||same(p,s.b)||joints.some(j=>j.road===s.i&&same(j.point,p)))return
  joints.push({road:s.i,edge:s.k-1,point:p})
 }
 function add(p,mark){
  if(!out.length||!same(out.at(-1),p))out.push(p)
  if(mark&&!marks.some(q=>same(q,p)))marks.push(p)
 }
 // Use a vertex next to a crossing. Two of them would leave a sliver.
 const real=new Map(plan.nodes.map(node=>[node.p.join(','),node]))
 function corner(s,p,limit=near){
  let best=null
  for(const q of [s.a,s.b]){
   const node=real.get(q.join(',')),d=dist(p,q)
   if(d<=(node.real&&near?Math.max(limit,Math.min(half,node.h)*.8):limit)&&(!best||d<best.d))best={p:q,d}
  }
  return best?.p||whole(p)
 }
 function end(at,p){
  if(!at)return {p:whole(p)}
  if(at.node)return {p:at.p,mark:true}
  const s=plan.segments.filter(s=>s.i===at.segment.i).sort((a,b)=>foot(a,p).d-foot(b,p).d)[0]
  const q=corner(s,p)
  share(s,q)
  return {p:q,mark:true}
 }
 const first=end(from,points[0]),last=end(to,points.at(-1))
 const path=[first.p,...points.slice(1,-1).map(whole),last.p]
 add(first.p,first.mark)
 for(let i=1;i<path.length;i++){
  const a=path[i-1],b=path[i],length=dist(a,b),hits=[]
  if(!length)continue
  const line={p:a,angle:bearing(a,b)}
  for(const s of plan.segments){
   const q=meet(line,{p:s.a,angle:s.angle})
   if(!q)continue
   const t=(q[0]-a[0])*Math.cos(line.angle)+(q[1]-a[1])*Math.sin(line.angle),w=(q[0]-s.a[0])*s.u+(q[1]-s.a[1])*s.v
   if(t<-1||t>length+1||w<-1||w>s.length+1)continue
   // The joints at both ends are settled above.
   if(i===1&&first.mark&&dist(q,a)<2||i===path.length-1&&last.mark&&dist(q,b)<2)continue
   const p=t<1?a:t>length-1?b:corner(s,q)
   hits.push({t,s,p})
  }
  for(const {s,p} of hits.sort((x,y)=>x.t-y.t)){
   if(i===1&&dist(p,a)<1||i===path.length-1&&dist(p,b)<1){share(s,p);if(!marks.some(q=>same(q,p)))marks.push(p);continue}
   share(s,p);add(p,true)
  }
  add(b,i===path.length-1&&last.mark)
 }
 // A corner or an end right beside a junction is the same place.
 const shared=p=>marks.some(m=>same(m,p))
 for(let i=0;i<out.length&&out.length>2;i++)if(!shared(out[i])&&!state.fixed?.has(String(out[i]))&&
  [out[i-1],out[i+1]].some(q=>q&&shared(q)&&dist(q,out[i])<near)){
  out.splice(i,1)
  // Both legs beside it may have led to the same junction.
  if(i&&i<out.length&&same(out[i],out[i-1]))out.splice(i,1)
  i--
 }
 // An open end that stops on the new asphalt is carried on to its centre.
 const grown=[]
 for(const node of plan.nodes){
  if(node.arms.length!==1||out.some(p=>same(p,node.p)))continue
  const {i,k,angle}=node.arms[0]
  for(let j=1;j<out.length;j++){
   const s={a:out[j-1],b:out[j],length:dist(out[j-1],out[j]),angle:bearing(out[j-1],out[j])}
   s.u=Math.cos(s.angle);s.v=Math.sin(s.angle)
   if(foot(s,node.p).d>half+300)continue
   const q=meet({p:node.p,angle},{p:s.a,angle:s.angle})
   if(!q||dist(q,node.p)>half*2||foot(s,q).d>1||Math.cos(bearing(node.p,q)-angle)>0)continue
   const p=dist(q,s.a)<near?s.a:dist(q,s.b)<near?s.b:whole(q)
   if(same(p,shapes[i].points[k]))break
   grown.push({road:i,start:!k,point:p})
   if(p!==s.a&&p!==s.b)out.splice(j,0,p)
   if(!marks.some(m=>same(m,p)))marks.push(p)
   break
  }
 }
 // The stroke may also cross itself.
 if(!state.fixed)for(let i=1;i<out.length;i++)for(let j=i+2;j<out.length;j++){
  const a=out[i-1],b=out[i],c=out[j-1],d=out[j]
  const q=meet({p:a,angle:bearing(a,b)},{p:c,angle:bearing(c,d)})
  const inside=(p,x,y)=>(p[0]-x[0])*(p[0]-y[0])+(p[1]-x[1])*(p[1]-y[1])<0
  if(!q||!inside(q,a,b)||!inside(q,c,d))continue
  const p=[a,b,c,d].find(v=>dist(v,q)<near)||whole(q)
  if(!same(p,c)&&!same(p,d))out.splice(j,0,p)
  if(!same(p,a)&&!same(p,b)){out.splice(i,0,p);j++}
  if(!marks.some(m=>same(m,p)))marks.push(p)
 }
 return {points:out,joints,grown,marks}
}

// What stands in the way. It stays the same while the hand looks for a place.
let stood=null
function houses(shapes,plan,solids){
 const key=String(solids)
 if(stood?.shapes===shapes&&stood.key===key&&stood.gone===solids.gone)return stood
 const blocks=shapes.filter(s=>s.kind==='building'&&!solids.gone?.has(s)).concat(solids.map(points=>({kind:'building',points}))).map(({points})=>{
  const box=globalThis.AtlasMapLayout.envelope(points)
  const paved=plan.segments.some(s=>Math.abs(s.a[0]+s.b[0]-2*box.x)<Math.abs(s.a[0]-s.b[0])+box.w+2*s.h&&
   Math.abs(s.a[1]+s.b[1]-2*box.y)<Math.abs(s.a[1]-s.b[1])+box.h+2*s.h&&points.some(p=>foot(s,p).d<s.h))
  return {points,kind:'building',box,paved}
 })
 return stood={shapes,key,gone:solids.gone,blocks,solid:globalThis.AtlasMapClearance.prepare(blocks,b=>b)}
}
// `reach` is how far a hand misses, `slack` how much it trembles, both in plan
// millimetres at the current zoom. With `auto` the width may give way. `solids`
// are the drawn buildings, and `solids.gone` the houses of the map they replace.
function start(shapes,point,{width,auto=false,reach=3000,slack=1500,snap=true,straight=false,style={},solids=[]}){
 const plan=survey(shapes),{blocks,solid}=houses(shapes,plan,solids)
 return {shapes,plan,blocks,solid,
  width,auto,snap,straight,style,reach:clamp(reach,1500,9000),slack:clamp(slack,width/2,6000),path:[point.slice(0,2)],point:point.slice(0,2)}
}
function extend(state,point){
 state.point=point.slice(0,2)
 if(dist(state.path.at(-1),state.point)<Math.max(100,state.slack/8))return
 state.path.push(state.point)
 if(state.path.length>600)state.path=globalThis.AtlasStrokePath.simplify(state.path,state.slack/16)
}
const joint=(state,p,skip)=>attach(state.plan,p,state.snap?{reach:state.reach,half:state.width/2,skip}:{skip})
// A stroke that leaves a street over its open end leads it on from there. A
// joint shortly before would leave a stub inside the mouth of the new street.
function lead({plan,snap},at,path){
 const s=snap&&at?.segment
 for(const [open,p,way] of s?[[s.starts,s.a,-1],[s.ends,s.b,1]]:[])if(open){
  const rows=path.map(([x,y])=>[((x-p[0])*s.u+(y-p[1])*s.v)*way,(y-p[1])*s.u-(x-p[0])*s.v]),on=rows.findIndex(r=>Math.abs(r[1])<=s.h)
  const k=rows.findIndex((r,i)=>i>=on&&(r[0]>=0||Math.abs(r[1])>s.h)),[a,b]=[rows[k-1],rows[k]]
  if(on<0||k<=on||b[0]<0||Math.abs(a[1]-(b[1]-a[1])*a[0]/(b[0]-a[0]))>s.h)continue
  const node=plan.nodes.find(n=>same(n.p,p))
  return {node,p,d:dist(p,path[0]),h:node.h}
 }
 return at
}
// Streets a new one starts from on open ground pass on their width.
function heir(state,from,angle){
 if(from?.node?.arms.length!==1)return null
 const [arm]=from.node.arms
 return Math.cos(arm.angle-angle)<-.86?state.shapes[arm.i]:null
}
function one(state,path,whole,row){
 const {plan,width}=state,points=bends(path,state.slack,width)
 if(points.length<2)return null
 let trimmed=!row&&once(points,width,state.snap)
 const first=path[0],last=trimmed?points.at(-1):path.at(-1)
 // What a street runs beside is not what it starts from or leads to.
 const tip=(a,b)=>{
  const angle=bearing(a,b),q=along(a,angle,Math.min(dist(a,b),Math.max(width*3,state.reach*2)))
  return {roads:new Set(plan.segments.filter(s=>{
   if(Math.abs(Math.sin(s.angle-angle))>=.18||foot(s,a).d-s.h<=Math.min(width/4,state.slack))return false
   const [t,v]=[a,q].map(([x,y])=>(x-s.a[0])*s.u+(y-s.a[1])*s.v)
   return Math.min(s.length,Math.max(t,v))-Math.max(0,Math.min(t,v))>width/2
  }).map(s=>s.i))}
 }
 const sides=row?[row,row]:state.snap?[tip(points[0],points[1]),tip(points.at(-1),points.at(-2))]:[]
 const off=side=>(i,node)=>!!side&&(node?node.arms.some(a=>side.roads.has(a.i)):side.roads.has(i))
 let from=path.from||lead(state,joint(state,first,off(sides[0])),path)
 let to=trimmed?joint(state,last,off(sides[1])):path.to||lead(state,joint(state,last,off(sides[1])),path.slice().reverse())
 // Leaving a street is not the same as coming back to it.
 if(from&&to&&!path.to){
  const i=(from.segment||from.node.arms[0]).i,roads=new Set(from.node?from.node.arms.map(a=>a.i):[i])
  const away=Math.max(...path.map(p=>Math.min(...plan.segments.filter(s=>roads.has(s.i)).map(s=>foot(s,p).d))))
  const back=to.node?to.node.arms.some(a=>roads.has(a.i)):roads.has(to.segment.i)
  if(back&&away<Math.max(state.reach*1.5,from.h*2)||dist(from.p,to.p)<Math.max(width,from.h))
   to=joint(state,last,(i,node)=>off(sides[1])(i,node)||roads.has(i)||!!node?.arms.some(a=>roads.has(a.i)))
  if(to&&dist(from.p,to.p)<Math.max(width,from.h))to=null
 }
 const own=[bearing(points[0],points[1]),bearing(points.at(-2),points.at(-1))]
 if(from?.node)points[0]=from.p
 if(to?.node)points[points.length-1]=to.p
 if(points.length===2&&dist(...points)<1)return null
 const source=(whole||path.from?.node)&&state.auto&&heir(state,from,bearing(points[0],points[1]))
 const now=source?{...state,width:source.widthMm}:state
 let sets
 if(row){
  sets=w=>{
   const lines=rail({...now,width:w},row)
   return [[lines,[points[0],...lines.slice(1).map(l=>l.corner),points.at(-1)]]]
  }
  // A street beside its end that it would not meet there is none of its joints.
  const ends=[[from,to],[from,null],[null,to],[null,null]].find(ends=>build(now,...sets(now.width)[0],...ends))
  if(!ends)return null
  ;[from,to]=ends
 }else{
  const list=settle(now,points,from,to,own)
  // A tidy bearing is no gain if it moves a joint away from the hand.
  const drawn=build(now,list.at(-1),points,from,to)
  const near=lines=>{
   const path=drawn&&build(now,lines,points,from,to)
   return path&&dist(path[0],drawn[0])<=lane(now)&&dist(path.at(-1),drawn.at(-1))<=lane(now)
  }
  const good=list.filter((lines,i)=>i===list.length-1||lines.some(l=>l.sure)||near(lines)).map(lines=>[lines,points])
  sets=()=>good
 }
 const result=clear(now,sets,from,to)
 // Between two streets there may be no room, without any building.
 if(!result)return blocked(state,points,width/2,from,to)<0?{taken:true}:{issue:true,points}
 // Set straight, moved aside and cut short, its legs may have come over each
 // other after all. What a wall leaves of a leg can be a mere bump at a corner.
 if(state.snap&&!row&&trim(result.path,result.width,false,result.width-400)){
  result.to=null
  trimmed=true
 }
 if(result.stopped){
  const line=result.path,bump=(a,b)=>line.length>2&&dist(a,b)<=result.width+1
  while(!result.to&&bump(line.at(-1),line.at(-2)))line.pop()
  while(!result.from&&bump(line[0],line[1]))line.shift()
 }
 if(!result.stopped)result.path=close(now,result,result.width/2)
 // So does a start that the hand passes again on its way.
 if(!result.stopped&&!same(result.path[0],result.path.at(-1)))
  result.path=close(now,{path:result.path.slice().reverse(),from:result.to,to:result.from},result.width/2).reverse()
 let woven=weave({...now,width:result.width},result.path,result.from,result.to)
 // Bending to a vertex nearby must not lead into a wall.
 if(blocked(state,woven.points,result.width/2-AIR,result.from,result.to)>=0)
  woven=weave({...now,width:result.width},result.path,result.from,result.to,0)
 // It ends on the last street it met, not in a stub in front of a wall and
 // not in a leg over asphalt that is there already.
 const {points:line,marks}=woven,margin=result.width*.75
 const spare=(p,q,open)=>line.length>2&&marks.some(m=>same(m,q))&&
  (open?result.stopped&&plan.segments.some(s=>foot(s,p).d<=s.h+margin):fresh(state,[p,q])<300)
 while(spare(line.at(-1),line.at(-2),!marks.some(m=>same(m,line.at(-1)))))line.pop()
 while(spare(line[0],line[1],!marks.some(m=>same(m,line[0]))))line.shift()
 // What came to lie on a centre line is there already.
 const lines=[],old=(a,b)=>{
  const n=Math.max(4,Math.ceil(dist(a,b)/2000))
  return Array.from({length:n+1},(_,k)=>along(a,bearing(a,b),dist(a,b)*k/n)).every(p=>plan.segments.some(s=>foot(s,p).d<=300&&Math.abs(Math.sin(s.angle-bearing(a,b)))<.2))
 }
 for(const [i,p] of line.entries()){
  if(!i||old(line[i-1],p))lines.push([p])
  else lines.at(-1).push(p)
 }
 // A chord that hugs one street would only make that one wider.
 const at=p=>plan.segments.filter(s=>foot(s,p).d<2).map(s=>s.i),open=p=>plan.nodes.some(n=>n.arms.length===1&&same(n.p,p))
 const hugs=line=>!result.flush&&fresh(state,line,result.width/2)<300&&at(line[0]).some(i=>at(line.at(-1)).includes(i))&&!(open(line[0])&&open(line.at(-1)))
 const ways=lines.filter(line=>line.length>1&&fresh(state,line)>=300&&!hugs(line)),used=p=>ways.some(line=>line.some(q=>same(p,q)))
 // Two streets may be joined over any distance, a dead end has to lead away
 // and a street on its own must not be a mere patch.
 const sum=margin=>ways.reduce((sum,line)=>sum+fresh(state,line,margin),0),length=sum(0)
 const joined=ways.length&&marks.some(p=>same(p,ways[0][0]))&&marks.some(p=>same(p,ways.at(-1).at(-1)))
 const least=joined||path.from?.node||path.to?.node?300:result.flush?result.width:Math.max(Math.min(state.reach/2,result.width),marks.some(used)?0:result.width/2)
 if(length<least||least!==300&&!result.flush&&length<result.width*2&&!sum(margin))
  return result.stopped?{issue:true,points}:lines.some(line=>line.length>1&&hugs(line))?{taken:true}:null
 return {ways,length,width:result.width,source,trimmed,narrowed:result.width<now.width,stopped:!!result.stopped,flush:result.flush,
  joints:woven.joints.filter(j=>used(j.point)),grown:woven.grown.filter(g=>used(g.point)),marks:marks.filter(used)}
}
const none={roads:[],joints:[],grown:[],marks:[]}
// What one piece of a stroke adds to the map.
function piece(state,path){
 // Follow the curve of a street more closely than a path on open ground.
 const line=globalThis.AtlasStrokePath.simplify(path,state.slack*.4),row=state.snap?beside(state,line):null
 // Along a street it is a second one of full width. An alley squeezed in between
 // that and the houses beside it is never meant.
 const plain=row?{...state,auto:false}:state
 let flush=row&&one(plain,path,true,row),full=flush?.ways&&!flush.stopped,parts=full?[path]:covered(state,line)
 // On and off the kerb it still only follows that street.
 if(state.snap&&!full&&parts.length&&parts.every(p=>(p.from||p.to)&&beside(state,p)))parts=[]
 if(!parts.length&&!flush?.ways){
  // It only repeats a street. Then it is a second one, on the side of the hand
  // or, drawn on the asphalt, on the other one, if all of it finds a place there.
  const twin=state.snap&&!state.again&&beside(state,line,true)
  for(const side of !twin?[]:twin.on?[twin.side,-twin.side]:[twin.side])if(!full){
   flush=one({...state,auto:false},path,true,{...twin,side})
   full=flush?.ways&&!flush.stopped
  }
  if(!full)return {...none,existing:true}
  parts=[path]
 }
 const whole=parts.length===1&&same(parts[0][0],path[0])&&same(parts[0].at(-1),path.at(-1))
 const list=full?[flush]:(whole?[path]:parts).map(p=>one(plain,p,whole)).filter(Boolean)
 // Next to a street already there, a short piece in front of a wall is a slip.
 let good=list.filter(r=>r.ways&&(whole||!r.stopped||r.length>=state.width*2))
 // Beside a street it came to a wall. The line of the hand may lead further.
 if(flush?.ways&&!full&&!good.some(r=>!r.stopped||r.length>flush.length*1.3))good=[flush]
 // Only the beginning of a second street would be a surprise.
 if(row)good=good.filter(r=>!r.stopped||r.length>=path.reduce((sum,p,i)=>i?sum+dist(p,path[i-1]):0,0)/2)
 // A part that comes back over an earlier one is the same street.
 const legs=r=>r.ways.flatMap(way=>way.slice(1).map((q,i)=>[way[i],q]))
 const again=good.filter((r,i)=>good.slice(0,i).some(q=>legs(q).some(a=>legs(r).some(b=>abreast(...a,...b,r.width)?.gap<(q.width+r.width)/2-1))))
 good=good.filter(r=>!again.includes(r))
 if(!good.length)return {...none,...(list.some(r=>!r.taken)?{issue:true}:whole&&!list.length?{short:true}:{existing:true})}
 const roads=[]
 for(const {ways,width,source} of good)for(const points of ways){
  const last=roads.at(-1)
  // Two pieces that meet on the same street are one street crossing it.
  if(last?.widthMm===width&&same(last.points.at(-1),points[0])){last.points.push(...points.slice(1));continue}
  const road={kind:'road',points:points.slice(),widthMm:width}
  for(const from of [source||{},state.style])for(const k of ['roadClass','centerLine','edgeLines'])if(from[k]!=null)road[k]=from[k]
  roads.push(road)
 }
 const joints=[]
 for(const j of good.flatMap(r=>r.joints))if(!joints.some(o=>o.road===j.road&&same(o.point,j.point)))joints.push(j)
 return {roads,joints,grown:good.flatMap(r=>r.grown),marks:good.flatMap(r=>r.marks),
  stopped:good.length+again.length<list.length||good.some(r=>r.stopped),narrowed:good.some(r=>r.narrowed),trimmed:!!again.length||good.some(r=>r.trimmed),beside:good.some(r=>r.flush),partial:!whole}
}
// The place in its path where a stroke comes back over one of its earlier legs,
// or where it closes a loop and turns round.
function returns({width,slack},path){
 const points=globalThis.AtlasStrokePath.simplify(path,slack),at=points.map(p=>path.indexOf(p)),half=Math.max(width/2,slack)
 for(let j=2;j<points.length-1;j++)for(let i=0;i<j-1;i++){
  const p=points[i],a=points[j],b=points[j+1],near=abreast(p,points[i+1],a,b,width)
  if(i<j-2&&Math.cos(bearing(a,b)-bearing(points[j-1],a))<-.7){
   const angle=bearing(p,points[i+1]),leg={a:p,u:Math.cos(angle),v:Math.sin(angle),length:dist(p,points[i+1])}
   if(foot(leg,a).d<half)return at[j]
  }
  if(!near||near.gap>=width/2)continue
  const {angle,length}=near,c=Math.cos(angle),s=Math.sin(angle)
  const k=path.slice(at[j],at[j+1]).findIndex(([x,y])=>{
   const t=(x-p[0])*c+(y-p[1])*s
   return t>-width/2&&t<length+width/2&&Math.abs((y-p[1])*c-(x-p[0])*s)<width/2
  })
  if(k>0)return at[j]+k
  if(k)continue
  // The corner itself rather than a point of the hand shortly before or after.
  const q=meet(trace(path,at[j-1],at[j]),trace(path,at[j],at[j+1]))||a
  let best=at[j]
  for(let n=at[j-1]+1;n<at[j+1];n++)if(dist(path[n],q)<dist(path[best],q))best=n
  return best
 }
 return 0
}
// The streets this stroke would add, ready for AtlasMapEdits, or why not.
function fit(state){
 const {point,shapes}=state
 let path=same(state.path.at(-1),point)?state.path:state.path.concat([point])
 if(state.straight)path=same(path[0],point)?[point]:[path[0],point]
 // A way out that comes back over itself counts as far as the hand is now.
 const calm=path=>globalThis.AtlasStrokePath.settled(path,state.slack).path
 let at=state.straight?0:returns(state,path)
 if(!at&&!state.straight){
  path=calm(path)
  at=returns(state,path)
 }
 const start=calm(at?path.slice(0,at+1):path)
 if(start.length<2&&!at)return {...none,short:true}
 const first=start.length<2?none:piece(state,start)
 if(!at)return first
 // Round a block and out again: the rest meets the streets of the first part
 // like any other street.
 const add=(shapes,fit)=>globalThis.AtlasMapEdits.modify(shapes,null,{type:'add',...fit})
 const between=first.roads.length?add(shapes,first):shapes
 const rest=fit({...state,shapes:between,plan:survey(between),path:path.slice(at),point,again:true})
 if(!rest.roads.length||!first.roads.length)return first.roads.length?{...first,trimmed:true}:rest.roads.length?rest:first
 const after=add(between,rest),joints=[],grown=[]
 for(const [i,{points}] of shapes.entries())if(after[i]!==shapes[i]){
  const had=new Set(points.map(String)),legs=points.slice(1).map((b,k)=>{
   const a=points[k],length=dist(a,b)
   return {a,u:(b[0]-a[0])/length,v:(b[1]-a[1])/length,length}
  })
  for(const [k,p] of after[i].points.entries())if(!had.has(String(p))){
   if(!k||k===after[i].points.length-1)grown.push({road:i,start:!k,point:p})
   else joints.push({road:i,edge:legs.map(leg=>foot(leg,p).d).reduce((best,d,n,all)=>d<all[best]?n:best,0),point:p})
  }
 }
 return {roads:after.slice(shapes.length),joints,grown,marks:first.marks.concat(rest.marks),
  stopped:first.stopped||rest.stopped,narrowed:first.narrowed||rest.narrowed,trimmed:rest.trimmed,beside:first.beside,partial:true}
}

// What a press means that did not become a stroke: a short street through that very
// point. Close to a street it is a branch of that one, on open ground it runs the
// way the nearest street does.
function press(state,length=12000){
 const near=p=>state.plan.segments.reduce((best,s)=>{
  const q=foot(s,p),d=q.d-s.h
  return !best||d<best.d?{d,p:q.p,angle:s.angle}:best
 },null)
 const p=[state.path[0],state.point].find(p=>!(near(p)?.d<=0)),by=p&&near(p)
 if(!p)return {...none,existing:true}
 if(state.blocks.some(b=>globalThis.AtlasMapShapes.contains(b.points,p)))return {...none,issue:true}
 const out=by&&bearing(by.p,p),through=angle=>[along(p,angle,-length/2),along(p,angle,length/2)]
 const ways=by?[through(by.angle),through(out)]:[through(0),through(Math.PI/2)]
 if(by?.d<length)ways.unshift([by.p,along(p,out,length/2)])
 for(const [a,b] of ways){
  const found=fit({...state,straight:true,path:[a],point:b})
  // It has to lie under the hand, whatever else it had to make way for.
  if(found.roads.some(({points,widthMm})=>points.some((q,i)=>{
   const from=points[i-1],size=i&&dist(from,q)
   return size&&foot({a:from,u:(q[0]-from[0])/size,v:(q[1]-from[1])/size,length:size},p).d<=widthMm/2
  })))return found
 }
 return {...none,issue:true}
}

// An existing street taken by one of its points. `alone` pulls this street
// only, otherwise every street of that junction comes along.
function grab(shapes,index,vertex,{alone=false,solids=[]}={}){
 const {points,widthMm}=shapes[index],p=points[vertex]
 const state=start(shapes,p,{width:widthMm,solids})
 return {...state,index,vertex,alone,p,node:state.plan.nodes.find(n=>same(n.p,p))}
}
// Where the held point comes to rest and the junctions this makes. `reach`
// is for the end of a street. A corner only joins a street it stands on.
function land(state,legs,hand,{join,reach=0,line=false,stop=false}){
 const {plan,p,alone,index,width}=state,h=width/2,tied=v=>legs.some(l=>same(l.other,v))
 const own=s=>alone?s.i===index:same(s.a,p)||same(s.b,p)
 const skip=(i,node,s)=>s?own(s):tied(node.p)||(alone?node.arms.every(a=>a.i===index):same(node.p,p))
 const at=join?attach(plan,hand,{reach,half:reach?h:0,skip}):null
 const real=new Map(plan.nodes.map(node=>[node.p.join(','),node])),joints=[],marks=[]
 const share=(road,edge,point)=>{
  if(!joints.some(j=>j.road===road&&j.edge===edge&&same(j.point,point)))joints.push({road,edge,point})
 }
 // Use a vertex next to the place. Two of them would leave a sliver.
 const corner=(s,x)=>[s.a,s.b].find(v=>{
  const node=real.get(v.join(','))
  return !tied(v)&&!same(v,p)&&dist(v,x)<=(node.real?Math.max(NEAR,Math.min(h,node.h)*.8):NEAR)
 })
 let q=whole(hand),stopped=false
 if(at){
  const s=at.segment,from=legs[0].other
  let x=at.p
  if(s&&line){
   // A street pulled out straight keeps its bearing.
   const m=meet({p:from,angle:bearing(from,hand)},{p:s.a,angle:s.angle})
   if(m&&foot(s,m).d<1&&dist(m,hand)<=Math.max(reach,s.h*1.5))x=m
  }
  const v=s?corner(s,x):x,next=v||whole(x)
  if(legs.every(l=>dist(l.other,next)>=NEAR/2)){
   q=next;marks.push(q)
   if(!v)share(s.i,s.k-1,q)
  }
 }
 if(stop){
  // Houses it stands on already do not hold it back, and those right at its
  // edge may stay that close.
  const {other,was}=legs[0],stands=new Set(),beside=new Set()
  if(was)for(const [set,w] of [[stands,h],[beside,h+AIR]]){
   const ring=strip(other,was,w,0,dist(other,was),true)
   for(let b;(b=state.solid(ring,x=>!stands.has(x)&&!beside.has(x)));)set.add(b)
  }
  const clear=(t,round=true)=>[[h+AIR,b=>!stands.has(b)&&!beside.has(b)],[h,b=>beside.has(b)]].every(([w,ok])=>
   !hit({...state,solid:(ring,f)=>state.solid(ring,b=>ok(b)&&f(b))},strip(other,q,w,0,t,round)))
  if(!clear(dist(other,q),!marks.length)){
   const angle=bearing(other,q)
   let near=0,far=dist(other,q)
   while(far-near>20){
    const mid=(near+far)/2
    if(clear(mid))near=mid
    else far=mid
   }
   q=whole(along(other,angle,near))
   stopped=true
   joints.length=marks.length=0
  }
 }
 // Streets it now runs across. Where the survey crossed before without a
 // junction, as on a bridge, there is still none.
 if(join)for(const {i,edge,other,was} of legs)for(const s of plan.segments){
  if(own(s)||[s.a,s.b].some(v=>same(v,other)||same(v,q)))continue
  const x=across(other,q,s)
  if(!x||across(other,was,s))continue
  const v=corner(s,x),c=v||whole(x)
  if(same(c,q)||same(c,other))continue
  if(!v)share(s.i,s.k-1,c)
  share(i,edge,c)
  if(!marks.some(m=>same(m,c)))marks.push(c)
 }
 return {point:q,joints,marks,stopped}
}
// A corner or junction in the hand, or an open end next to another street.
function shift(state,hand,{reach=0,join=true}={}){
 const {shapes,node,p}=state
 const legs=node.arms.map(({i,k,n})=>({i,edge:Math.min(k,n),other:shapes[i].points[n],was:p}))
 return land(state,legs,hand,{join,reach:legs.length>1?0:reach})
}
// An end in the hand: straight out, back along its own bends, or aside. The
// other streets stay where they are, also at the junction it leaves.
function pull(state,hand,{reach=0,slack=0,step=1,join=true}={}){
 const {shapes,plan,index,vertex,node,p,width}=state,{points}=shapes[index]
 const side=vertex?1:-1,line=vertex?points:points.slice().reverse(),n=line.length-1,a=line[n-1]
 const angle=bearing(a,p),x=hand[0]-p[0],y=hand[1]-p[1],c=Math.cos(angle),s=Math.sin(angle)
 const off=Math.abs(y*c-x*s),t=Math.round((x*c+y*s)/step)*step,straight=off<=Math.max(slack,Math.abs(t)*.36)
 if(straight&&t<=0){
  const parts=line.slice(1).map((q,i)=>dist(q,line[i])),sum=parts.reduce((m,d)=>m+d,0)
  const back=Math.min(-t,sum-Math.max(1000,width/2))
  if(back<=0)return null
  // It ends exactly at a junction on the way.
  let keep=n,left=back,point=null
  for(let i=n,d=0;join&&i>0;d+=parts[--i]){
   const arms=i<n&&plan.nodes.find(q=>same(q.p,line[i])).arms
   if(arms&&arms.some(arm=>arm.i!==index)&&Math.abs(d-back)<=Math.max(reach*.6,width/2)){keep=i;point=line[i];break}
  }
  if(!point){
   while(keep>1&&left>=parts[keep-1]-1)left-=parts[--keep]
   point=whole(along(line[keep],bearing(line[keep],line[keep-1]),left))
  }
  return {side,keep,point,joints:[],marks:point===line[keep]?[point]:[],stopped:false}
 }
 // Past a junction it goes on as a new leg, so that the junction stays.
 const through=straight&&node.arms.some(arm=>arm.i!==index),keep=through?n+1:n
 const leg={i:index,edge:vertex?keep-1:0,other:through?p:a,was:through?null:p}
 const aim=straight?along(p,angle,t):hand,put=(to,near)=>land(state,[leg],to,{join,reach:near,line:straight&&near>0,stop:true})
 let result=put(aim,reach)
 // Not along a street that is there already. It goes up to where that one begins, if it
 // is in line, or beside it, unless both come from the same place.
 const o=leg.other,h=width/2,least=Math.max(h,1500),rest=join?plan.segments.filter(s=>s.i!==index):[],on=q=>atop(rest,o,q,h)
 if(on(result.point)&&!(leg.was&&on(leg.was))){
  const q=result.point,way=run(o,q),line=run(o,aim),begins=[],beside=[],near=(a,b)=>dist(a,aim)-dist(b,aim)
  for(const s of rest)if(Math.abs(Math.sin(s.angle-way.angle))<.18){
   begins.push(...[s.a,s.b].filter(c=>foot(line,c).d<=h))
   // It turns about its other end, so to pass that one it may have to go further aside.
   if(foot(s,o).d>s.h)for(const [lo,hi] of kerbs({plan:{segments:[s]}},o,q,least))for(const more of [0,.5,1,2,3]){
    const spots=[lo-h-AIR-more*h,hi+h+AIR+more*h].filter(d=>Math.abs(d)<=Math.max(reach,width*2)).map(d=>along(q,way.angle,0,d))
    beside.push(...spots.filter(c=>[s.a,s.b].every(v=>{const {t,d}=foot(run(o,c),v);return t<=0||t>=dist(o,c)||d>=h+s.h-400})))
   }
  }
  result=null
  for(const c of [aim,...begins.sort(near),...beside.sort(near)])if(!result&&dist(o,c)>=least&&!on(c)){
   const next=put(c,0)
   if(!next.stopped&&!on(next.point))result={...next,beside:beside.includes(c)}
  }
  if(!result)return {side,keep,existing:true}
 }
 return same(result.point,through?p:line[n])?null:{side,keep,...result}
}
const total=points=>points.reduce((sum,p,i)=>i?sum+dist(points[i-1],p):0,0)
const turned=(a,b)=>Math.abs(wrap(a-b))
// Leave out points that only marked a junction on a straight run.
function thin(points,plain){
 const out=[points[0]]
 let from=0
 for(let k=1;k<points.length;k++){
  if(k<points.length-1&&plain(points[k])){
   const s=run(points[from],points[k+1])
   if(points.slice(from+1,k+1).every(p=>foot(s,p).d<=2))continue
  }
  out.push(points[k])
  from=k
 }
 return out
}
// What the others do where a street that is moved is joined to them. Those that pass
// it stay. One that ends on it slides along its own line, unless it comes in at a slight
// angle. At a corner both keep their bearing. All else follows the point they share.
function ties({segments,nodes},index){
 return nodes.flatMap(({p,arms})=>{
  const own=arms.filter(a=>a.i===index),rest=arms.filter(a=>a.i!==index)
  if(!own.length||!rest.length)return []
  let kind
  if(own.length>1){
   const way=({angle})=>(angle-own[0].angle+4*Math.PI)%(2*Math.PI),sides=new Set(rest.map(a=>way(a)<way(own[1])))
   const flat=own.some(a=>Math.abs(Math.sin(a.angle-rest[0].angle))<.5)
   kind=sides.size>1?'stay':rest.length>1||flat?'follow':'slide'
  }else kind=rest.some((a,i)=>rest.slice(i+1).some(b=>turned(a.angle,b.angle)>=Math.PI*2/3))?'stay':
   rest.length>1||turned(rest[0].angle,own[0].angle)>Math.PI*.8?'follow':'corner'
  return [{p,kind,arms:rest,legs:rest.map(a=>segments.find(s=>s.i===a.i&&s.k===Math.max(a.k,a.n)))}]
 })
}
// Its line with so much more or less at either end.
function stretch(points,[a,b]){
 const pull=(path,by)=>{
  const [q,p]=path.slice(-2),d=dist(q,p)
  return by<NEAR-d&&path.length>2?pull(path.slice(0,-1),by+d):[...path.slice(0,-1),whole(along(p,bearing(q,p),by))]
 }
 return pull(pull(points.slice().reverse(),a).reverse(),b)
}
// A whole street in the hand, moved or copied `by` this far, or turned about its
// middle. The others keep their line. Where it would lie on one that runs the same way
// it goes to the nearest side of that one, sidewalks included, and `near` it as well.
// It gets a junction with every street it comes to cross. Its ends stay on the streets
// they were joined to, or are led to those within `reach`. A street that ended on it
// is led to its new place. Without `join` it goes just where the hand is. With `length`
// it stays and only its ends move, an open one before one that is joined.
function dock(shapes,index,by,{copy=false,turn=0,length=0,join=true,reach=0,near=0,solids=[]}={}){
 const road=shapes[index],h=road.widthMm/2,least=Math.max(h,1500),{left,right}=road.walks||{},all=survey(shapes)
 const closed=same(road.points[0],road.points.at(-1)),knots=copy||!join?[]:ties(all,index),at=p=>knots.find(t=>same(t.p,p))
 const own=new Set(road.points.map(String)),shared=new Set(all.nodes.filter(node=>own.has(String(node.p))&&node.arms.some(a=>a.i!==index)).map(node=>String(node.p)))
 const base=thin(road.points,p=>shared.has(String(p))&&at(p)?.kind!=='follow'),n=base.length-1
 // A ring gets longer all round.
 const size=closed&&length?length/total(road.points):1,{x,y}=globalThis.AtlasMapEdits.frame(road),c=Math.cos(turn)*size,s=Math.sin(turn)*size
 const put=([u,v],[dx,dy])=>whole([x+c*(u-x)-s*(v-y)+dx,y+s*(u-x)+c*(v-y)+dy])
 const op=(place,line,ahead,more)=>({type:copy?'duplicate':turn?'rotate':'move',dx:Math.round(place[0]),dy:Math.round(place[1]),line,ahead,...more})
 if(!join)return op(by,base.map(p=>put(p,by)),0,{beside:false,others:[]})
 const rest=all.segments.filter(s=>copy||s.i!==index),tied=new Set(knots.flatMap(t=>t.arms.map(a=>a.i)))
 // How far aside a street lies against either side of those along it.
 const sides=(points,list)=>points.slice(1).flatMap((b,i)=>kerbs({plan:{segments:list}},points[i],b,least).map(([lo,hi])=>
  ({angle:bearing(points[i],b),ways:[hi+h+(left?.walkWidthMm||0),lo-h-(right?.walkWidthMm||0)]})))
 const on=({ways:[a,b]})=>a>2&&b<-2
 // What it lay on before the hand took it is no reason to jump aside.
 const old=new Set(copy?[]:rest.filter(s=>sides(road.points,[s]).some(on)).map(s=>s.i))
 const box=globalThis.AtlasMapLayout.envelope(base.map(p=>put(p,by))),wide=h*10+3e4
 const list=rest.filter(({i,a,b})=>!old.has(i)&&Math.abs(a[0]+b[0]-2*box.x)<Math.abs(a[0]-b[0])+box.w+wide&&Math.abs(a[1]+b[1]-2*box.y)<Math.abs(a[1]-b[1])+box.h+wide)
 const ends=closed?[]:[0,n].map(k=>at(base[k])),free=new Set(),more=length&&length-total(road.points)
 // Whether what goes on from there can keep hold of it without a sharp turn.
 const holds=({p,arms},to)=>arms.every(({i,n})=>{
  const q=shapes[i].points[n]
  return dist(q,to)>=least&&turned(bearing(q,p),bearing(q,to))<=SWAY
 })
 // Nothing is led over a house, across another street or along one.
 const {solid}=houses(shapes,all,solids),fits=({i,n},{p,legs},to)=>{
  const q=shapes[i].points[n],half=shapes[i].widthMm/2,others=rest.filter(s=>s.i!==i&&!legs.includes(s))
  const ring=p=>strip(q,p,half,0,Math.max(1,dist(q,p)-h)),[was,now]=[p,to].map(ring),on=(ring,b)=>Math.abs(area(clip(ring,b.points)))
  const lies=p=>kerbs({plan:{segments:others}},q,p,least).some(([lo,hi])=>lo<half&&hi>-half)
  return !solid(now,b=>on(now,b)>on(was,b)+1e5&&!(b.paved&&under(all,now,b)))&&
   others.every(s=>!across(q,to,s)||across(q,p,s))&&(!lies(to)||lies(p))
 }
 // It grows at the other end rather than over the next one, unless that makes way.
 const longer=g=>[0,1].every(e=>{
  const p=road.points.at(-e),to=stretch(road.points,g).at(-e),knot=ends[e]
  return !(g[e]>0)||knot?.kind==='follow'&&holds(knot,to)&&knot.arms.every(arm=>fits(arm,knot,to))||!atop(rest,p,to,h)
 })
 const grow=[!!ends[0]!==!!ends[1]?ends[0]?[0,more]:[more,0]:Math.abs(more)>2*NEAR?[more/2,more/2]:[0,more],[0,more],[more,0]].find(g=>!length||closed||longer(g))
 if(!grow)return {existing:true}
 // Its ends stay on these: the streets that pass there, or the line of the one that
 // makes a corner with it.
 for(const knot of knots){
  const [{i,n}]=knot.arms,q=shapes[i].points[n],angle=bearing(q,knot.p)
  knot.track=knot.kind==='corner'?[run(along(q,angle,least),along(knot.p,angle,LEAD))]:rest.filter(s=>knot.arms.some(a=>a.i===s.i))
 }
 // The street with its ends where they belong once it has been put there, and what
 // comes along with it. An end that would make it much longer or shorter lets go.
 const long=total(base)
 function laid(place,loose=new Set()){
  let points=base.map(p=>put(p,place)),ahead=0
  const moves=[],gaps=[]
  if(length&&!closed){points=stretch(points,grow);ahead=grow[0]}
  for(const [e,knot] of ends.entries())if(knot){
   const {p,kind,track}=knot,path=e?points:points.slice().reverse(),[q,to]=path.slice(-2),led=kind!=='stay'&&!free.has(knot)&&!loose.has(knot)
   // Pulled off or pushed on too far it lets go, but not to lie on the next one.
   let lies=false,next=length||(kind==='follow'?led&&holds(knot,to):kind==='corner'&&!led)?null:
    trail(track,path,(x,cut,back)=>kind!=='follow'&&!loose.has(knot)&&cut<=Math.max(reach,dist(x,p))||(lies=sides(back,list).some(on)))
   if(next&&!lies)gaps.push([Math.abs(total(next)-total(points)),knot])
   if(next?kind==='corner':led&&holds(knot,to))moves.push({knot,to:(next||path).at(-1)})
   // Not far from there it only turns its last leg to keep the joint.
   else if(!next&&!turn&&!length&&dist(to,p)<=reach&&dist(q,p)>=least&&turned(bearing(q,to),bearing(q,p))<=SWAY)next=[...path.slice(0,-1),p]
   if(!next)continue
   if(!e){next.reverse();ahead=total(next)-total(points)}
   points=next
  }
  if(gaps.length&&Math.abs(total(points)-long)>Math.max(reach,long/(gaps.length>1?2:4)))return laid(place,loose.add(gaps.sort((a,b)=>b[0]-a[0])[0][1]))
  // What is joined to it on the way comes too, but for a part that has been cut off.
  for(const knot of knots)if(knot.kind==='follow'&&!ends.includes(knot)&&!free.has(knot)){
   const to=put(knot.p,place)
   if(holds(knot,to)&&points.some((b,i)=>i&&foot(run(points[i-1],b),to).d<=2))moves.push({knot,to})
  }
  return {points,moves,ahead}
 }
 const beds=place=>{
  const {points,moves}=laid(place),gone=new Set(knots.filter(t=>t.kind==='slide').concat(moves.map(m=>m.knot)).flatMap(t=>t.legs))
  return sides(points,list.filter(s=>!gone.has(s)))
 }
 const hits=place=>beds(place).filter(on)
 // Where the survey crossed before without a junction, as on a bridge, there is
 // still none.
 const bridges=new Set(copy?[]:rest.filter(s=>!tied.has(s.i)&&road.points.some((b,i)=>i&&across(road.points[i-1],b,s))).map(s=>s.i))
 const open=({segments,nodes})=>({segments:segments.filter(s=>(copy||s.i!==index)&&!bridges.has(s.i)),
  nodes:nodes.map(node=>({...node,arms:node.arms.filter(a=>(copy||a.i!==index)&&!bridges.has(a.i))})).filter(node=>node.arms.length).map(node=>({...node,real:turns(node.arms)}))})
 const before=open(all)
 // What an end belongs to. A street it lies beside is not one that it ends at.
 const find=(e,{points,moves})=>{
  const p=points.at(-e),angle=bearing(points.at(e?-2:1),p),level=a=>Math.abs(Math.sin(a.angle-angle))<.18
  return closed||length||moves.some(m=>m.knot===ends[e])?null:
   attach(before,p,{reach,half:h,skip:(_,node,s)=>s?level(s):node.arms.some(a=>level(a)&&Math.cos(a.angle-angle)<0)})
 }
 // An end near a junction, a corner or another end takes the whole street there.
 const first=laid(by),snap=[0,1].map(e=>find(e,first)?.node?.p.map((v,i)=>by[i]+v-first.points.at(-e)[i])).find(to=>to&&!hits(to).length)
 let place=length?by:snap,tries=[by]
 for(let k=0;k<4&&!place&&tries.length;k++){
  const rows=tries.map(p=>[p,hits(p)])
  place=rows.find(([,hits])=>!hits.length)?.[0]
  tries=place?[]:rows.flatMap(([p,hits])=>hits.flatMap(({angle,ways})=>ways.map(t=>along(p,angle,0,t))))
   .sort((p,q)=>dist(p,by)-dist(q,by)).slice(0,12)
 }
 // A winding one has to go further aside than any of its legs.
 const chord=bearing(base[0],base[closed?1:n])+turn
 for(let k=1;k<=16&&!place;k++)place=[k,-k].map(k=>along(by,chord,0,k*h/2)).find(p=>!hits(p).length)
 place||=by
 if(place===by&&near)place=beds(by).flatMap(({angle,ways})=>ways.filter(t=>Math.abs(t)<=near).map(t=>along(by,angle,0,t)))
  .sort((p,q)=>dist(p,by)-dist(q,by)).find(p=>!hits(p).length)||by
 const beside=!snap&&place!==by&&dist(place,by)>=1
 const settle=place=>{
  for(;;){
   const now=laid(place),bad=now.moves.filter(({knot,to})=>!knot.arms.every(arm=>fits(arm,knot,to)))
   if(!bad.length)return now
   for(const {knot} of bad)free.add(knot)
  }
 }
 let {points,moves,ahead}=settle(place)
 const joints=[0,1].map(e=>{
  const at=find(e,{points,moves}),p=points.at(-e),q=points.at(e?-2:1),angle=bearing(q,p),s=at?.segment
  const to=s?meet({p,angle},{p:s.a,angle:s.angle}):at?.p
  // It keeps its bearing, or turns a little at most. Two junctions side by side are one.
  const sway=turn?.001:!s&&at?.d<=h?SWAY:TURN/2
  if(!to||dist(q,to)<h||turned(bearing(q,to),angle)>sway||s&&(foot(s,to).d>1||dist(to,p)>Math.max(reach,at.d*2)))return null
  if(!e)ahead+=dist(q,to)-dist(q,p)
  points[e?points.length-1:0]=whole(to)
  return at
 })
 // The others with their new ends. What stands along them keeps its place.
 const rows=new Map(),grew=new Map(),line=i=>rows.get(i)||shapes[i].points,held=moves.map(m=>m.to)
 const change=(i,next,start)=>{
  if(start)grew.set(i,(grew.get(i)||0)+total(next)-total(line(i)))
  rows.set(i,next)
 }
 for(const {knot,to} of moves)for(const {i,k} of knot.arms)change(i,line(i).map(p=>same(p,knot.p)?to:p),!k)
 points=thin(points,p=>!held.some(q=>same(p,q))&&knots.some(t=>t.kind==='follow'&&same(p,put(t.p,place))))
 const track=points.slice(1).map((b,i)=>run(points[i],b))
 for(const knot of knots)if(knot.kind!=='stay'&&knot.arms.length<2&&!ends.includes(knot)&&!moves.some(m=>m.knot===knot)){
  const [arm]=knot.arms,{i,k}=arm,path=k?line(i).slice():line(i).slice().reverse()
  const next=trail(track,path,(x,cut,back)=>cut<=LEAD&&(back.length>0||fits(arm,knot,whole(x))),
   // What lies behind another junction stays.
   p=>all.nodes.find(node=>same(node.p,p))?.arms.some(a=>a.i!==i&&a.i!==index))
  if(!next)continue
  // A corner right beside it is the same place.
  const end=points.find(p=>dist(p,next.at(-1))<NEAR)||next.at(-1)
  held.push(end)
  if(next!==path||!same(end,path.at(-1))){
   next[next.length-1]=end
   change(i,k?next:next.reverse(),!k)
  }
 }
 for(const p of held)if(!points.some(q=>same(p,q))){
  const off=points.slice(1).map((b,i)=>foot(run(points[i],b),p).d)
  points.splice(off.indexOf(Math.min(...off))+1,0,p)
 }
 // Where it still crosses at the same place, that point stays.
 const passes=p=>points.some((b,i)=>i&&foot(run(points[i-1],b),p).d<=2)
 for(const {kind,p,arms:[{i},...more]} of knots)if(kind==='stay'&&more.every(a=>a.i===i)&&!passes(p))change(i,thin(line(i),q=>same(p,q)),false)
 const world=shapes.map((s,i)=>rows.has(i)?{...s,points:rows.get(i)}:s),plan=open(survey(world))
 const {points:way,marks,...woven}=weave({plan,shapes:world,width:road.widthMm,fixed:new Set(held.map(String))},points,...joints)
 // A junction can lie a little aside. A length that was asked for still has to be met.
 const off=length&&!closed?length-total(way):0
 for(const e of off&&grow[0]?[1,0]:[0,1])if(off&&grow[e]&&!marks.some(q=>same(q,way.at(-e)))&&dist(way.at(-e),way.at(e?-2:1))+off>NEAR){
  way.splice(e?way.length-1:0,1,stretch(way,e?[0,off]:[off,0]).at(-e))
  break
 }
 for(const p of held)if(!marks.some(q=>same(p,q)))marks.push(p)
 const mates=[...woven.joints,...woven.grown].map(j=>j.road).concat(plan.nodes.filter(node=>marks.some(p=>same(p,node.p))).flatMap(node=>node.arms.map(a=>a.i)))
 return op(place,way,ahead,{beside,others:[...rows].map(([road,points])=>({road,points,ahead:grew.get(road)||0})),
  ...marks.length?{...woven,marks,joined:mates.some(i=>!tied.has(i))}:{}})
}
// A street with its end, which comes last, on one of `track`: back along its own line
// to where that crosses it, or straight on to there. `ok` judges the place, how far
// away it is and the piece that is cut off.
function trail(track,path,ok,stop){
 const near=(leg,ok)=>track.map(s=>{
  const x=meet({p:leg.a,angle:leg.angle},{p:s.a,angle:s.angle})
  return x&&foot(s,x).d<=1&&ok(x)?x:null
 }).filter(Boolean).sort((p,q)=>dist(p,leg.b)-dist(q,leg.b))[0]
 for(let j=path.length-1,cut=0;j&&cut<=LEAD;j--){
  const leg=run(path[j-1],path[j]),x=near(leg,x=>foot(leg,x).d<=1)
  if(x){
   cut+=dist(x,leg.b)
   if(cut<=2)return path
   if(!ok(x,cut,[x,...path.slice(j)]))return null
   return dist(leg.a,x)>=NEAR?[...path.slice(0,j),whole(x)]:j>1?path.slice(0,j):null
  }
  if(stop?.(leg.a))break
  cut+=leg.length
 }
 const leg=run(path.at(-2),path.at(-1)),x=near(leg,x=>(x[0]-leg.b[0])*leg.u+(x[1]-leg.b[1])*leg.v>0)
 return x&&ok(x,dist(x,leg.b),[])?[...path.slice(0,-1),whole(x)]:null
}
return {start,extend,fit,press,attach,survey,usual,grab,shift,pull,dock}
})()
