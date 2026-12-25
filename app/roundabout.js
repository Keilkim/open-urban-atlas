// A roundabout in real sizes: ring, island, splitters, crossings and the sidewalk
// around it as one piece of ground. Traffic goes round counter-clockwise. In plan x
// to y is clockwise, so whoever comes in on the arm towards +x is on the side of -y.
// A record without `ring` is the small island of older files, see recipes.js.
(function(root){
'use strict'
const CODE='road.intersection.roundabout',ROAD='road.straight',PAVING='sidewalk.paving'
// 교차로 설계 지침 (2025), in mm. `outer` is the yield line, `bend` the kerb of an
// entry, `split` half a splitter where people cross and `streets` the widths that
// leave room for that bend. Lorries drive over the apron, or over a small island.
const sizes={
 mini:{name:'초소형',outer:14000,island:5000,lanes:1,lane:2550,bend:5500,split:450,end:21000,streets:[6000,7200]},
 small:{name:'소형',outer:19000,island:11000,lanes:1,lane:2850,bend:9000,split:750,tail:2300,end:23500,streets:[6000,9600]},
 single:{name:'1차로형',outer:30000,island:18000,apron:3000,lanes:1,lane:3500,bend:15000,split:1000,tail:4000,end:31000,streets:[6000,13200]},
 double:{name:'2차로형',outer:45000,island:21000,apron:3000,lanes:2,lane:3250,alone:3500,bend:20000,split:1000,tail:4500,end:39000,streets:[13200,19200]}
}
const widths=[6000,7200,8400,9600,13200,19200]
// The kerb stands 500 mm outside the driven circle. A crossing starts 6 m from the
// yield line, and cars stop 2 m before it.
const SHOULDER=500,WALK=3000,H=150,BACK=6000,CROSS=4200,STOP=2000,BAR=300,WING=1200,LIP=300,RAMP=1800
const DRIVEN=100,GREEN=250,WIDEST=6000,EASE=1000
const TAU=Math.PI*2,clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n)),mix=(a,b,t)=>a+(b-a)*t
const smooth=t=>t*t*(3-2*t)
const is=o=>o?.code===CODE&&Object.hasOwn(sizes,o.options?.ring??'')
const supports=code=>code===CODE
const mapHint='지도에서 불러온 차도에는 회전교차로를 놓을 수 없어요.'
// What a card shows: the size for an ordinary street.
const sample=(options={})=>Object.hasOwn(sizes,options.ring??'')?options:{...options,ring:'small'}
const legs=o=>o.options.legs===3?[0,1,2]:[0,1,2,3]
const width=o=>o.options.roadWidthMm||7200
// A narrower street gets a narrower arm, so that kerbs and sidewalks run on.
const across=(o,i)=>o.options.armWidthsMm?.[i]||width(o)
// So does its sidewalk, and around the ring it is as wide as the widest of them, as
// long as its outer edge can follow the bend.
const beside=(o,i)=>o.options.armWalksMm?.[i]||WALK
const around=o=>Math.min(sizes[o.options.ring].bend,Math.max(WALK,...o.options.armWalksMm||[]))
function dress(options,halves,met=[]){
 const {armWidthsMm:_,armWalksMm:_w,...rest}=options,mm=rest.roadWidthMm||7200
 const arms=halves.map(h=>h?clamp(Math.round(h*2),3000,mm):mm),walks=met.map(w=>clamp(Math.round(w||0),WALK,WIDEST))
 return {...rest,...(arms.every(w=>w===mm)?{}:{armWidthsMm:arms}),...(walks.every(w=>w===WALK)?{}:{armWalksMm:walks})}
}
// The size for a street: a small one for a local street, two lanes for four.
const suits=mm=>mm<7200?'mini':mm<9600?'small':mm<13200?'single':'double'
const fits=(ring,mm)=>mm>=sizes[ring].streets[0]&&mm<=sizes[ring].streets[1]
function read(params){
 const {ring,legs:n,roadWidthMm:w,armWidthsMm:arms,armWalksMm:walks}=params
 if(ring===undefined)return {}
 if(!Object.hasOwn(sizes,ring)||![undefined,3].includes(n)||![undefined,...widths].includes(w)||!fits(ring,w||7200)||
   [[arms,3000,w||7200],[walks,WALK,WIDEST]].some(([list,lo,hi])=>list!==undefined&&
    !(Array.isArray(list)&&list.length===(n||4)&&list.every(v=>Number.isInteger(v)&&v>=lo&&v<=hi))))
  throw Error('회전교차로 설정값을 확인하세요.')
 return {ring,...(n?{legs:n}:{}),...(w?{roadWidthMm:w}:{}),...(arms?{armWidthsMm:[...arms]}:{}),...(walks?{armWalksMm:[...walks]}:{})}
}
// Half an arm where people cross. A narrow street widens for the splitter. Only a
// street of four lanes brings two of them into a ring of two.
const lanes=(z,half)=>half<6000?1:z.lanes
function throat(z,half){
 const n=lanes(z,half)
 return clamp(half,z.split+n*(n<z.lanes?z.alone:z.lane),z.streets[1]/2)
}

const frames=new Map()
// Everything the drawing and the checks ask for, in the frame of the set. `mouths`
// says what each arm meets at its end, so that it can end just as wide.
function frame(o){
 const key=JSON.stringify([o.options.ring,o.options.legs,width(o),o.options.armWidthsMm,o.options.armWalksMm,o.mouths])
 let f=frames.get(key)
 if(!f){
  if(frames.size>=48)frames.delete(frames.keys().next().value)
  frames.set(key,f=build(o))
 }
 return f
}
function build(o){
 const z=sizes[o.options.ring],R=z.outer/2,K=R+SHOULDER,W=around(o)
 const c0=R+BACK,c1=c0+CROSS,stop=c1+STOP,taper=stop+BAR,arms=legs(o)
 // One kerb from the end of an arm to the ring, on the side of +y. `n` points to
 // the sidewalk, `o` lies on its outer edge and `e` is the distance of the edge line.
 // It only ever bends one way: a narrow street opens in a straight line for the
 // splitter, then a single curve touches the ring halfway to the next arm.
 function kerb(i,s){
  const half=across(o,i)/2,mouth=o.mouths?.[i],h=Math.min(mouth?.half??half,half+1200),met=mouth?.walks[s>0?1:0]
  const end=half+Math.max(beside(o,i),h<=half&&met<=WIDEST?h+met-half:0),M=K/Math.SQRT2,from=z.end-EASE
  const bow=slope=>{
   const a=Math.atan(slope),x=(2*M-half-slope*from)/(1-slope),room=Math.min((x-M)*Math.SQRT2,(from-x)/Math.cos(a)-EASE)
   return {a,x,room,r:room/Math.tan((TAU/8-a)/2)}
  }
  let slope=Math.max(0,(throat(z,half)-half)/(from-c1)),b=bow(slope)
  const least=Math.min(z.bend,bow(0).r)
  while(slope>0&&!(b.room>0&&b.r>=least))b=bow(slope=Math.max(0,slope-.01))
  const {a,x,room,r}=b,row=[],put=(u,v,t)=>row.push({b:[u,v],n:[Math.sin(t),Math.cos(t)]})
  const arc=(u,v,r,t0,t1,n)=>{for(let j=0;j<=n;j++){const t=mix(t0,t1,j/n);put(u+r*(Math.sin(t0)-Math.sin(t)),v+r*(Math.cos(t0)-Math.cos(t)),t)}}
  if(a)arc(z.end,half,EASE/Math.tan(a/2),0,a,4)
  else put(z.end,half,0)
  const u=x+room*Math.cos(a),v=2*M-x-room*Math.sin(a),[p,q]=row.at(-1).b,n=Math.floor((p-u)/1000)
  for(let j=1;j<n;j++)put(mix(p,u,j/n),mix(q,v,j/n),a)
  const bend=row.length
  arc(u,v,r,a,TAU/8,24)
  if(row.at(-1).b[0]-M>1)put(M,M,TAU/8)
  let sum=0
  for(const [j,q] of row.entries())q.t=j?sum+=Math.hypot(q.b[0]-row[j-1].b[0],q.b[1]-row[j-1].b[1]):0
  const straight=row[bend].t
  // Its sidewalk changes to that of the ring all the way, or before a bend that is
  // hardly wider than itself. A street widened later is met as far as the ground of
  // the set allows.
  const wide=end-half,tight=Math.max(wide,W)>r-1500,line=row.map(({b:[u,v],n,t})=>{
   const k=smooth(t/sum),w=mix(wide,W,tight?smooth(Math.min(1,t/straight)):k)
   return {p:[u,v+(h-half)*(1-smooth(clamp((z.end-u)/(z.end-c1),0,1)))],n,o:[u+n[0]*w,v+n[1]*w],e:mix(300,SHOULDER,k)}
  })
  const reach=key=>x=>{
   const i=clamp(line.findIndex(q=>q[key][0]<=x),1,line.length-1),[a,b]=[line[i-1][key],line[i][key]]
   return mix(a[1],b[1],clamp((a[0]-x)/(a[0]-b[0]||1),0,1))
  }
  return {line,half:h,y:reach('p'),rim:reach('o'),lanes:lanes(z,half),angle:TAU/8,mouth}
 }
 const sides=arms.map(i=>[-1,1].map(s=>kerb(i,s)))
 const spin=([x,y],a)=>[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)]
 // From one arm to the next, round the ring in between.
 const corners=arms.map((arm,j)=>{
  const next=(j+1)%arms.length,from=arm*TAU/4,to=arms[next]*TAU/4+(next?0:TAU),a=sides[j][1],b=sides[next][0]
  const line=a.line.map(q=>({...q,p:spin(q.p,from),n:spin(q.n,from),o:spin(q.o,from)}))
  const lo=from+a.angle,hi=to-b.angle,steps=Math.max(1,Math.round((hi-lo)*30))
  for(let i=1;i<steps;i++){
   const t=mix(lo,hi,i/steps),n=[Math.cos(t),Math.sin(t)]
   line.push({p:n.map(v=>v*K),n,o:n.map(v=>v*(K+W)),e:SHOULDER})
  }
  // Two kerbs that touch the ring in the same place share that point.
  if(hi-lo<1e-6)line.pop()
  for(const q of b.line.slice().reverse()){
   const flip=([x,y])=>spin([x,-y],to)
   line.push({p:flip(q.p),n:flip(q.n),o:flip(q.o),e:q.e})
  }
  let s=0
  for(const [i,q] of line.entries())q.s=i?s+=Math.hypot(q.p[0]-line[i-1].p[0],q.p[1]-line[i-1].p[1]):0
  const corner={line,length:s,from,to,arms:[j,next]}
  // Where a distance along either arm lies on this kerb.
  corner.near=x=>station(line,x,from,1)
  corner.far=x=>station(line,x,to,-1)
  corner.cuts=[[corner.near(c1),corner.near(c0)],[corner.far(c0),corner.far(c1)]]
  return corner
 })
 const edge=key=>corners.flatMap(c=>c.line.map(q=>q[key])),r=z.island/2,core=z.apron?r-z.apron:0
 return {z,R,K,r,core,c0,c1,stop,taper,arms,sides,corners,asphalt:edge('p'),rim:edge('o'),
  green:Array.from({length:48},(_,i)=>[core*Math.cos(i*TAU/48),core*Math.sin(i*TAU/48)])}
}
function station(line,x,a,s){
 const list=s>0?line:line.slice().reverse(),along=q=>q.p[0]*Math.cos(a)+q.p[1]*Math.sin(a)
 for(let i=1;i<list.length;i++){
  const p=along(list[i-1]),q=along(list[i])
  if(q<=x)return mix(list[i-1].s,list[i].s,(p-x)/(p-q||1))
 }
}
// The point `d` behind the kerb at station `s`.
function at(line,s,d){
 let i=1
 while(i<line.length-1&&line[i].s<s)i++
 const a=line[i-1],b=line[i],t=clamp((s-a.s)/(b.s-a.s||1),0,1),n=[0,1].map(k=>mix(a.n[k],b.n[k],t)),m=Math.hypot(...n)
 return [0,1].map(k=>mix(a.p[k],b.p[k],t)+n[k]/m*d)
}
// Height of the sidewalk: down to the street where people cross, with a wing to either side.
function level(cuts,s,d){
 const out=Math.min(...cuts.map(([lo,hi])=>Math.max(0,lo-s,s-hi)))
 return H*clamp(out/WING+clamp((d-LIP)/(RAMP-LIP),0,1),0,1)
}
// The arms in world directions and how far the ground reaches, for setfit.js.
function shape(o){
 const z=sizes[o.options.ring],arms=legs(o).map(i=>{
  const [dx,dy]=root.Recipes.rot([1,0],i*90+(o.rotation||0))
  return {...(dx?{u:0,s:dx}:{u:1,s:dy}),off:0,half:across(o,i)/2,walk:beside(o,i)}
 })
 return {half:width(o)/2,end:z.end,side:z.outer/2+SHOULDER+around(o),arms}
}
// What the set takes from streets, sidewalks and lots: its arms and, inside the
// round edge, rectangles in whole decimetres like every slab. The rest of that edge
// is painted over what lies below.
function boxes(o,{end,side,arms}=shape(o),paved=true){
 const [x,y]=o.position,list=[],turns=arms.length<4?[1,2,4,6,7]:[2,3,4,5,6]
 const add=(a,b,c,d)=>list.push([x+a,y+b,x+c,y+d]),wide=paved?around(o):0,f=frame({options:o.options})
 // Two arms of one street are one strip.
 for(const [i,{u,s,half,walk}] of arms.entries()){
  const twin=arms.some(a=>a.u===u&&a.s===-s&&a.half===half&&a.walk===walk),h=half+(paved?walk:0)
  // How wide it has become where people cross.
  const k=Math.floor(f.sides[i][1][paved?'rim':'y'](f.c1)/100)*100
  if(twin&&s>0)continue
  for(const [reach,w] of k>h?[[end,h],[f.c1,k]]:[[end,h]]){
   const a=twin||s<0?-reach:0,b=twin||s>0?reach:0
   if(u)add(-w,a,w,b)
   else add(a,-w,b,w)
  }
 }
 for(const n of turns){
  const r=side-around(o)+wide,[a,b]=[Math.cos,Math.sin].map(f=>Math.floor(r*f(n*TAU/32)/100)*100)
  add(-a,-b,a,b)
 }
 return list
}
const decks=o=>boxes(o,undefined,false)
// Where the sidewalk ends, quarter by quarter as curves for bendwalks.js. The wall of
// a raised lot stands there. Between two arms next to each other the edge bends one
// way. Without an arm on both sides it follows the ring from the middle on, and is
// two curves.
function rims(o){
 const [X,Y,z=0]=o.position,list=[]
 for(const {line,from,to} of frame(o).corners)for(let k=0,n=Math.round((to-from)*4/TAU);k<n;k++){
  const [p,q]=[k,k+1].map(i=>root.Recipes.rot([Math.cos(from+i*TAU/4),Math.sin(from+i*TAU/4)],o.rotation||0).map(Math.round))
  const [sx,sy]=[p[0]+q[0],p[1]+q[1]],along=([a,b],v)=>a*v[0]+b*v[1],axis=n>1&&around(o)+sizes[o.options.ring].outer/2+SHOULDER
  let points=line.map(l=>root.Recipes.rot(l.o,o.rotation||0)).map(l=>[along(l,p),along(l,q)]).filter(([a,b])=>(k?b>1:true)&&(k<n-1?a>1:true))
  if(k)points.unshift([axis,0])
  if(k<n-1)points.push([0,axis])
  // Counted along x and y, always outwards along x.
  if(p[0])points=points.reverse()
  else points=points.map(([a,b])=>[b,a])
  for(const [i,q] of points.entries())if(i)points[i]=[Math.max(q[0],points[i-1][0]),Math.min(q[1],points[i-1][1])]
  const add=(line,[l,t,r,b],full)=>list.push({id:o.instanceId,x:X,y:Y,z,sx,sy,a:points.at(-1)[0],b:points[0][1],line,low:H,full,
   box:[X+Math.min(sx*l,sx*r),Y+Math.min(sy*t,sy*b),X+Math.max(sx*l,sx*r),Y+Math.max(sy*t,sy*b)]})
  const [a,b]=[points.at(-1)[0],points[0][1]].map(Math.round)
  if(n===1){add(points,[0,0,a,b],true);continue}
  const u=Math.ceil(axis*Math.SQRT1_2),v=root.AtlasBendWalks.across(points,u)
  add([...points.filter(q=>q[0]<u-1),[u,v]],[0,0,u,b],p[0]?k===n-1:!k)
  add([[u,v],...points.filter(q=>q[0]>u+1)],[u,0,a,Math.ceil(v)],p[0]?!k:k===n-1)
 }
 return list
}
function bounds(o){
 const {end,side,arms}=shape(o),[x,y]=o.position,reach=(u,s)=>arms.some(a=>a.u===u&&a.s===s)?end:side
 return [x-reach(0,-1),y-reach(1,-1),x+reach(0,1),y+reach(1,1)]
}
const local=(o,p)=>root.Recipes.rot([p[0]-o.position[0],p[1]-o.position[1]],360-(o.rotation||0)).slice(0,2)
const world=(o,p,z=0)=>root.Recipes.rot([p[0],p[1],z],o.rotation||0).map((n,i)=>n+(o.position[i]||0))
// Area of an outline inside a rectangle.
function cut(points,o,b){
 const p=local(o,b),q=local(o,b.slice(2)),box=[0,1].map(i=>Math.min(p[i],q[i])).concat([0,1].map(i=>Math.max(p[i],q[i])))
 const {end}=sizes[o.options.ring]
 if(Math.max(box[0],box[1],-box[2],-box[3])>=end)return 0
 let ring=points
 for(const [i,s,n] of [[0,1,box[0]],[1,1,box[1]],[0,-1,box[2]],[1,-1,box[3]]]){
  const next=[]
  for(const [k,q] of ring.entries()){
   const p=ring.at(k-1),a=s*(p[i]-n),b=s*(q[i]-n)
   if(a*b<0)next.push([0,1].map(j=>p[j]+(q[j]-p[j])*a/(a-b)))
   if(b>=0)next.push(q)
  }
  ring=next
 }
 return Math.abs(ring.reduce((sum,q,k)=>{const p=ring.at(k-1);return sum+p[0]*q[1]-q[0]*p[1]},0))/2
}
// What is driven on in a rectangle, with the apron and the whole of a small island,
// so no tree stands there. Then all of the set in it.
const occupied=(o,b)=>{const f=frame(o);return cut(f.asphalt,o,b)-cut(f.green,o,b)}
const covered=(o,b)=>cut(frame(o).rim,o,b)
const outline=o=>frame(o).rim.map(p=>world(o,p).slice(0,2))
// Where a point in the frame of the set lies on the kerb of its corner: the station
// along it, the distance behind it and the depth of the sidewalk there.
function locate(f,p){
 const angle=(Math.atan2(p[1],p[0])+TAU)%TAU,i=f.corners.findIndex(c=>angle>=c.from&&angle<=c.to),c=f.corners[Math.max(0,i)]
 if([c.from,c.to].some(a=>p[0]*Math.cos(a)+p[1]*Math.sin(a)>f.z.end+1))return null
 let best=Infinity,hit
 for(let j=1;j<c.line.length;j++){
  const a=c.line[j-1],b=c.line[j],u=[b.p[0]-a.p[0],b.p[1]-a.p[1]],m=u[0]*u[0]+u[1]*u[1]
  const t=m?clamp(((p[0]-a.p[0])*u[0]+(p[1]-a.p[1])*u[1])/m,0,1):0,q=[0,1].map(k=>a.p[k]+u[k]*t),d=Math.hypot(p[0]-q[0],p[1]-q[1])
  if(d>=best)continue
  best=d
  const n=t<.5?a:b
  hit={c,i:Math.max(0,i),s:mix(a.s,b.s,t),d:d*((p[0]-q[0])*n.n[0]+(p[1]-q[1])*n.n[1]<0?-1:1),deep:Math.hypot(n.o[0]-n.p[0],n.o[1]-n.p[1])}
 }
 return hit
}
// The arm a point is on, with its distance along and across.
function onArm(f,p){
 return f.arms.map(arm=>({arm,p:root.Recipes.rot(p,(4-arm)*90)})).sort((a,b)=>b.p[0]-a.p[0])[0]
}
function support(o,point){
 const f=frame(o),{z,r}=f,p=local(o,point),q=Math.hypot(...p),[u,v]=onArm(f,p).p
 const surface=(h,label,priority)=>({z:Math.round((o.position[2]||0)+h),label,priority,id:o.instanceId})
 if(q<=r)return surface(q<f.core?GREEN:DRIVEN,'교통섬',3)
 if(z.tail&&Math.abs(v)<=splitter(f,u)&&(q>=f.R+700&&u<=f.c0-150||u>=f.c1+150&&u<=f.c1+z.tail))return surface(H,'교통섬',3)
 const hit=locate(f,p)
 if(!hit||hit.d>hit.deep)return
 if(hit.d<-.001)return surface(0,'차도',1)
 const h=level(hit.c.cuts,hit.s,hit.d)
 return surface(h,h<H?'낮춤 구간':hit.d<LIP?'경계석':'보도',h<H?4:2)
}
// The lane at a point: its middle and which way it runs, in degrees like `rotation`.
function lane(o,point){
 const found=(ring,heading,middle)=>{
  const t=heading*TAU/360
  return {ring,heading,middle:world(o,middle).slice(0,2),guide:[-1500,1500].map(d=>[point[0]+d*Math.cos(t),point[1]+d*Math.sin(t),o.position[2]||0])}
 }
 const f=frame(o),{z,R,r}=f,p=local(o,point),q=Math.hypot(...p),{arm,p:[u,v]}=onArm(f,p),turn=o.rotation||0
 if(q<R+1200||u<R){
  const deep=(R-r)/z.lanes,at=r+(clamp(Math.floor((q-r)/deep),0,z.lanes-1)+.5)*deep,a=q?Math.atan2(p[1],p[0]):0
  return found(true,a*360/TAU-90+turn,[at*Math.cos(a),at*Math.sin(a)])
 }
 const s=v>0?1:-1,side=f.sides[f.arms.indexOf(arm)][s>0?1:0],n=side.lanes
 const from=splitter(f,u),deep=(side.y(u)-from)/n
 const at=from+(clamp(Math.floor((Math.abs(v)-from)/deep),0,n-1)+.5)*deep
 return found(false,arm*90+(s>0?0:180)+turn,root.Recipes.rot([u,s*at],arm*90))
}
// What stood on the set as it was, on the same part of it in its new size: on the
// same corner between the same crossings, on the island or in the same lane.
function follow(before,after,item){
 const f=frame(before),g=frame(after),p=local(before,item.position),q=Math.hypot(...p),angle=Math.atan2(p[1],p[0])
 const put=([x,y])=>({...item,position:[...world(after,[x,y]).slice(0,2).map(Math.round),item.position[2]]})
 if(root.AtlasConstraints.traffic(item)){
  const {arm,p:[u,v]}=onArm(f,p),far=q>f.R+1200,j=g.arms.indexOf(arm)
  const to=far&&j>=0?root.Recipes.rot([g.R+1200+(u-f.R-1200)*(g.z.end-g.R-1200)/(f.z.end-f.R-1200),v],arm*90):[0,1].map(k=>p[k]/(q||1)*mix(g.r,g.R,clamp((q-f.r)/(f.R-f.r),0,1)))
  return drive(after,put(to))
 }
 if(q<=f.r)return put([Math.cos(angle)*q*g.r/f.r,Math.sin(angle)*q*g.r/f.r])
 const hit=locate(f,p),c=hit&&g.corners.find(c=>[0,1].every(k=>g.arms[c.arms[k]]===f.arms[hit.c.arms[k]]))
 if(!c)return item
 const marks=c=>[0,...c.cuts.flat(),c.length],from=marks(hit.c),to=marks(c),i=clamp(from.findIndex(s=>s>=hit.s),1,5)
 return put(at(c.line,mix(to[i-1],to[i],(hit.s-from[i-1])/(from[i]-from[i-1]||1)),hit.d))
}
// A vehicle in the middle of the nearest lane, pointing the way the traffic runs.
function drive(o,item){
 const {heading,middle}=lane(o,item.position),{rotation,mapAngleDeg}=root.AtlasMapOrient.split(heading,item.rotation),{mapAngleDeg:_,...options}=item.options
 return {...item,rotation,position:[...middle.map(Math.round),item.position[2]],options:mapAngleDeg?{...options,mapAngleDeg}:options}
}
// Whether a vehicle stands on the asphalt, along its lane.
function drives(o,item){
 const {heading}=lane(o,item.position),now=item.rotation+(item.options.mapAngleDeg||0)
 return root.AtlasConstraints.footprint(item).concat([item.position]).every(p=>(support(o,p)?.priority??1)===1)&&Math.cos((heading-now)*TAU/360)>.7
}
// The street and the sidewalks that meet the end of each arm.
function mouths(o,objects){
 const Rules=root.AtlasConstraints,Sets=root.AtlasSetFit,near=(a,b)=>Math.abs(a-b)<=10,{end,arms}=shape(o),p=o.position
 const level=objects.filter(q=>q!==o&&q.instanceId!==o.instanceId&&near(q.position[2]||0,p[2]||0))
 const roads=level.filter(q=>q.code===ROAD),walks=level.filter(q=>q.code===PAVING&&!q.options.site),sets=level.filter(q=>Sets.is(q.code)).flatMap(q=>Sets.links(q).map((l,i)=>({...l,ring:is(q),walk:Sets.shape(q).arms[i].walk||WALK})))
 return arms.map(({u,s,half},i)=>{
  const at=p[u]+s*end,edge=b=>s>0?b[u]:b[u+2],v=1-u
  const meets=q=>(q.rotation%180?1:0)===u&&near(q.position[v],p[v])&&near(edge(Rules.bounds(q)),at)
  // Two roundabouts meet as wide as the narrower arm.
  const street=roads.find(meets),set=!street&&sets.find(l=>l.u===u&&l.s===-s&&near(l.n,p[v])&&near(l.at,at))
  const h=street?width(street)/2:set?set.ring?Math.min(half,set.half):set.half:half
  // Local +y of an arm is where its ground goes on clockwise.
  const [dx,dy]=root.Recipes.rot([0,1],legs(o)[i]*90+(o.rotation||0)),way=dx+dy
  const paved=side=>{
   const from=p[v]+side*way*h
   for(const q of walks){
    const b=Rules.bounds(q)
    if(near(edge(b),at)&&near(side*way>0?b[v]:b[v+2],from))return Math.round(b[v+2]-b[v])
   }
   return set?set.walk:0
  }
  return {half:h,street:!!(street||set),walks:[paved(-1),paved(1)]}
 })
}
// Ways for the walking analysis: round every corner and across every arm.
function network(o){
 const f=frame(o),walk=(c,s)=>world(o,at(c.line,s,1500)).slice(0,2),x=(f.c0+f.c1)/2
 const ways=f.corners.map(c=>({kind:'walk',points:c.line.filter((_,i)=>i%4===0||i===c.line.length-1).map(q=>walk(c,q.s))}))
 for(const [j,arm] of f.arms.entries()){
  const y=f.sides[j][0].y(x)+1800
  ways.push({crossing:true,points:[[x,-y],[x,y]].map(p=>world(o,root.Recipes.rot(p,arm*90)).slice(0,2))})
 }
 return {ways,barriers:f.arms.map(arm=>[[0,0],[f.z.end,0]].map(p=>world(o,root.Recipes.rot(p,arm*90)).slice(0,2)))}
}
// Half a splitter at `x`, wider towards the ring.
const splitter=({z,c0,c1},x)=>{
 const c=(c0+c1)/2
 return x>c?mix(z.split,220,clamp((x-c)/(c1+(z.tail||0)-c),0,1)):z.split*mix(1,z.lanes>1?1.7:1.9,(c-x)/(c-z.outer/2))
}

function draw(o,angle,style,ink){
 const f=frame(o),{z,R,r,c0,c1}=f,out=[],rot=root.AtlasBearing?.rot||root.Recipes.rot
 const g=root.AtlasBearing?.g??1,lift=root.AtlasBearing?.h??1
 const {innerStroke:inner,outerStroke:outer,innerWidth:I,outerWidth:O}=ink
 const paint=role=>ink.fill||style[role],white=paint('laneMarking')
 const original=ink.mode==='original'&&!ink.fill,face=original?.76:.89
 const soft=(color,role)=>ink.fill||(ink.mode==='mono'?style[role]:color)
 const dark=(color,k)=>ink.fill||color.replace(/[0-9a-f]{2}/gi,v=>Math.round(parseInt(v,16)*k).toString(16).padStart(2,'0'))
 let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
 function project([x,y,h=0]){
  const [a,b]=rot([x,y],angle-45),u=+((a-b)*.8660254).toFixed(1),v=+((a+b)*.5*g-h*lift).toFixed(1)
  x0=Math.min(x0,u);x1=Math.max(x1,u);y0=Math.min(y0,v);y1=Math.max(y1,v)
  return [u,v]
 }
 function path(points,fill,mm=0,stroke=inner,closed=true,kind=''){
  out.push('<path d="M'+points.map(q=>project(q).join(' ')).join('L')+(closed?'Z':'')+'" fill="'+fill+'"'+
   (mm?' stroke="'+stroke+'" stroke-width="'+(+mm.toFixed(2))+'"':'')+(kind?' data-ground="'+kind+'"':'')+'/>')
 }
 const line=(points,mm=I,stroke=inner)=>path(points,'none',mm,stroke,false)
 const mark=(points,kind,mm=O*.52)=>path(points,white,mm,outer,true,kind)
 const ring=(q,h=0,n=96)=>Array.from({length:n},(_,i)=>[q*Math.cos(i*TAU/n),q*Math.sin(i*TAU/n),h])
 // A painted line has a hairline on either side, like the lines of a street.
 function stripe(a,b,fill=white){
  path(a.concat(b.slice().reverse()),fill)
  line(a,I*.5);line(b,I*.5)
 }
 // The faces of a kerb that look at the camera. They stand to the right of its way.
 function faces(row,color,foot=0,ends=false){
  let run=[]
  const flush=()=>{
   if(run.length>1){
    const low=run.map(([x,y])=>[x,y,foot])
    path(run.concat(low.slice().reverse()),color,0,null,true,'curb-face')
    line(ends?[run[0],...low,run.at(-1)]:low,O,outer)
   }
   run=[]
  }
  for(let i=1;i<row.length;i++){
   const a=row[i-1],b=row[i]
   if(project(b)[0]>project(a)[0]&&(a[2]>foot||b[2]>foot)){
    if(!run.length)run.push(a)
    run.push(b)
   }else flush()
  }
  flush()
 }
 // Anything with a kerb of its own. Its points run counter-clockwise on the screen.
 function raised(points,h,foot,fill,inset){
  const top=points.map(([x,y])=>[x,y,h])
  faces(top.concat([top[0]]),dark(paint('curbFill'),face),foot,true)
  path(top,paint('curbFill'),O*.85,outer)
  if(inset)path(inset.map(([x,y])=>[x,y,h]),fill,I*.84)
 }

 // The kerb of a sidewalk that carries on in front of the asphalt covers its corner.
 const back=rot([-H*lift/g,-H*lift/g],45-angle)
 function hollow(j,s,[x,y]){
  const arm=f.arms[j]*90,[a,b]=rot(back,-arm)
  if(!f.sides[j][s>0?1:0].mouth?.walks[s>0?1:0]||a>=0||b*s>=0)return [[x,y]]
  const [u,v]=rot([x,y],-arm)
  return [[u+a,v],[u+a,v+b],[u,v+b]].map(p=>rot(p,arm))
 }
 // Asphalt, then what is painted on it.
 path(f.corners.flatMap((c,j)=>{
  const row=c.line.map(q=>q.p)
  return [...hollow(j,1,row[0]).reverse(),...row.slice(1,-1),...hollow(c.arms[1],-1,row.at(-1))]
 }),paint('roadFill'),0,null,true,'asphalt')
 for(const [j,arm] of f.arms.entries()){
  const turn=([x,y,h=0])=>[...rot([x,y],arm*90).slice(0,2),h],[enter,leave]=f.sides[j]
  const y=(x,s)=>(s<0?enter:leave).y(x)
  const box=(a,b,c,d)=>[[a,b],[c,b],[c,d],[a,d]].map(turn),nose=c1+(z.tail??0)+160
  for(const n of [-93,93])stripe([[nose,n-47],[z.end,n-47]].map(turn),[[nose,n+47],[z.end,n+47]].map(turn),original?'#ffc555':white)
  if(enter.lanes>1)for(const s of [-1,1]){
   const middle=x=>s*mix((splitter(f,x)+y(x,s))/2,y(x,s)/2,clamp((x-c1)/(z.end-c1),0,1)),parts=[[s<0?f.taper:c1+160,z.end],[R+900,c0-160]]
   for(const [a,b] of parts){
    const row=d=>Array.from({length:9},(_,i)=>{const x=mix(a,b,i/8);return turn([x,middle(x)+d])})
    path(row(-55).concat(row(55).reverse()),white,I*.42,outer,true,'lane-divider')
   }
  }
  // The splitter is painted where cars have to drive across it.
  const open=z.tail?z.split+250:0,k=Math.min(enter.y(c1),leave.y(c1))
  for(const s of open?[-1,1]:[0]){
   const lo=open||-k+200,hi=k-200,n=Math.max(2,Math.round((hi-lo+400)/850)),step=(hi-lo)/(n-.5)
   for(let i=0;i<n;i++){
    const a=lo+i*step,b=a+step/2
    mark(s<0?box(c0,-b,c1,-a):box(c0,a,c1,b),'zebra',O*.77)
   }
  }
  mark(box(f.stop,-(enter.y(f.stop+BAR)-300),f.stop+BAR,-(splitter(f,f.stop)+100)),'stop',O*.72)
  // 양보: broken bars of 30 by 50 cm on the side that enters, a triangle before them.
  const bank=enter.line.filter(q=>Math.hypot(...q.p)-q.e>R+400).at(-1),lo=Math.asin((splitter(f,R)+250)/R),hi=Math.atan2(bank.p[1],bank.p[0])
  const bars=Math.max(2,Math.round(((hi-lo)*R+500)/1000)),step=(hi-lo)/(bars-.5)
  for(let i=0;i<bars;i++){
   const a=-lo-i*step,b=a-step/2
   mark([[R,a],[R,(a+b)/2],[R,b],[R+BAR,b],[R+BAR,(a+b)/2],[R+BAR,a]].map(([q,t])=>turn([q*Math.cos(t),q*Math.sin(t)])),'stop',O*.4)
  }
  for(let i=0;i<enter.lanes;i++){
   const x=R+1900,a=splitter(f,x),m=-mix(a,y(x,-1),(i+.5)/enter.lanes)
   mark([[x,m-450],[x,m+450],[x+1600,m]].map(turn),'stop')
  }
  if(!z.tail){
   const x=a=>[a,splitter(f,a)],from=R+700,to=c0-250,edge=[x(from),x(to)]
   for(const s of [-1,1])stripe(edge.map(([a,b])=>turn([a,s*b-50])),edge.map(([a,b])=>turn([a,s*b+50])))
   for(let a=from+200;a<to-200;a+=900){
    const w=splitter(f,a)-50
    path([[a,-w],[a+350,0],[a,w],[a+300,w],[a+650,0],[a+300,-w]].map(turn),white,I*.42)
   }
  }
 }
 for(const c of f.corners)for(const [a,b] of [[0,c.near(c1+160)],[c.near(c0-160),c.far(c0-160)],[c.far(c1+160),c.length]]){
  const row=d=>[a,...c.line.map(q=>q.s).filter(s=>s>a&&s<b),b].map(s=>{
   const i=c.line.findIndex(q=>q.s>=s),e=c.line[i<0?c.line.length-1:i].e
   return at(c.line,s,-e+d)
  })
  stripe(row(-45),row(45))
 }
 if(z.lanes>1){
  const q=(R+r)/2,n=Math.round(TAU*q/6000)
  for(let i=0;i<n;i++){
   const row=d=>[0,.25,.5].map(t=>{const a=(i+t)*TAU/n;return [(q+d)*Math.cos(a),(q+d)*Math.sin(a)]})
   path(row(-55).concat(row(55).reverse()),white,I*.42,outer,true,'lane-divider')
  }
 }
 // One arrow for each lane between two arms, bent like the lane.
 for(let i=0;i<4;i++)for(let l=0;l<z.lanes;l++){
  const q=mix(r,R,(l+.5)/z.lanes),size=Math.min(1,(R-r)/z.lanes/5000),t0=TAU/8+i*TAU/4+1300*size/q,t1=t0-1700*size/q,shaft=[]
  const p=(d,t)=>[(q+d*size)*Math.cos(t),(q+d*size)*Math.sin(t)]
  for(let j=0;j<=6;j++)shaft.push(p(110,mix(t0,t1,j/6)))
  shaft.push(p(420,t1),p(0,t1-1300*size/q),p(-420,t1))
  for(let j=6;j>=0;j--)shaft.push(p(-110,mix(t0,t1,j/6)))
  mark(shaft,'arrow-straight')
 }

 // The sidewalk from arm to arm, with its ramps.
 for(const [j,c] of f.corners.entries()){
  const knots=c.cuts.flatMap(([lo,hi])=>[lo-WING,lo,hi,hi+WING]).concat(c.line.map(q=>q.s)).sort((a,b)=>a-b)
  const row=(d,a=0,b=c.length)=>[a,...knots.filter(s=>s>a&&s<b),b].map(s=>[...at(c.line,s,d),level(c.cuts,s,d)])
  const front=row(0),back=row(LIP),rim=c.line.map(q=>[...q.o,H]),walk=paint('sidewalkFill'),curb=paint('curbFill')
  path(back.concat(rim.slice().reverse()),walk,0,null,true,'pavement')
  for(const [lo,hi] of c.cuts){
   for(const [s,w] of [[lo,-WING],[hi,WING]])path([[...at(c.line,s+w,LIP),H],[...at(c.line,s,LIP),0],[...at(c.line,s,RAMP),H]],dark(walk,.965),I*.58,inner,true,'wing')
   path(row(LIP,lo,hi).concat(row(RAMP,lo,hi).reverse()),curb,I*.84,inner,true,'slope')
   const seam=ink.fill?inner:style.sharedSeam
   for(let d=600;d<RAMP;d+=300)line(row(d,lo,hi),I*.42,seam)
   for(let s=lo+600;s<hi-1;s+=600)line([LIP,RAMP].map(d=>[...at(c.line,s,d),level(c.cuts,s,d)]),I*.42,seam)
  }
  faces(front,dark(curb,face))
  path(front.concat(back.slice().reverse()),curb,0,null,true,'curb-top')
  line(front,O*.85,outer);line(back,I*.84)
  for(let s=1200;s<c.length;s+=1200)if(level(c.cuts,s,0)===H)line([[...at(c.line,s,0),H],[...at(c.line,s,LIP),H]],I*.64)
  line(rim,O,outer)
  // Where a sidewalk carries on there is no edge, only what stands out beside it.
  for(const [q,side] of [[c.line[0],f.sides[j][1]],[c.line.at(-1),f.sides[c.arms[1]][0]]]){
   const w=side.mouth?.walks[side===f.sides[j][1]?1:0]||0,d=Math.hypot(q.o[0]-q.p[0],q.o[1]-q.p[1])
   if(w<d-1)line([[q.p[0]+(q.o[0]-q.p[0])*w/d,q.p[1]+(q.o[1]-q.p[1])*w/d,H],[...q.o,H]],O,outer)
  }
 }
 for(const [j,arm] of f.arms.entries())if(!f.sides[j][0].mouth?.street){
  const h=f.sides[j][0].half
  line([[z.end,-h],[z.end,h]].map(q=>rot(q,arm*90)),O*.85,outer)
 }

 // The splitters open where people cross.
 if(z.tail)for(const arm of f.arms){
  const turn=([x,y,h=0])=>[...rot([x,y],arm*90).slice(0,2),h],from=R+700,nose=c1+z.tail
  const w=splitter(f,c0),W=splitter(f,from),v=splitter(f,c1),a=Math.asin(W/from)
  path([[c0-150,-w],[c1+150,-v],[c1+150,v],[c0-150,w]].map(turn),paint('sidewalkFill'),I*.6)
  const arc=(d,m)=>[-1,-.5,0,.5,1].map(t=>[(from+d)*Math.cos(t*a*m),(from+d)*Math.sin(t*a*m)])
  const near=d=>round([...arc(d,1-d/W),[c0-150-d,w-d],[c0-150-d,d-w]],260)
  const far=d=>round([[c1+150+d,d-v],[c1+150+d,v-d],[nose-d,220-d*.6],[nose-d,d*.6-220]],180)
  for(const shape of [near,far])raised(shape(0).map(turn),H,0,paint('sidewalkFill'),shape(180).map(turn))
 }

 // Lorries may use the outer part of the island. In the small sizes that is all of it.
 const stone=soft('#ece6d9','curbFill'),{core}=f
 raised(ring(r).reverse(),DRIVEN,0,stone,ring(r-200))
 const joints=Math.round(TAU*r/1200),hub=core||r*.36,rows=z.apron?[r-z.apron/2]:[r*.68,r*.36]
 for(const q of rows)path(ring(q,DRIVEN),'none',I*.5)
 for(let i=0;i<joints;i++){
  const a=i*TAU/joints,b=hub+(i%2&&!z.apron?r*.32:0)
  line([[(r-200)*Math.cos(a),(r-200)*Math.sin(a),DRIVEN],[b*Math.cos(a),b*Math.sin(a),DRIVEN]],I*.5)
 }
 if(core){
  raised(ring(core).reverse(),GREEN,DRIVEN,soft(ink.mode==='diagram'?'#e6efdc':style.vegetationFill,'vegetationFill'),ring(core-200))
  for(let i=0;i<21;i++){
   const q=core*Math.sqrt((i+.5)/21)*.84,a=i*2.39996,[x,y]=project([q*Math.cos(a),q*Math.sin(a),GREEN])
   out.push('<path d="M'+(x-90)+' '+(y-45)+'L'+x+' '+y+'L'+(x+70)+' '+(y-85)+'" fill="none" stroke="'+inner+'" stroke-width="'+(+(I*.6).toFixed(2))+'"/>')
  }
 }
 return {html:'<g stroke-linecap="round" stroke-linejoin="round">'+out.join('')+'</g>',box:[x0-70,y0-70,x1-x0+140,y1-y0+140]}
}
// One mesh, and the tactile tiles behind the ramps. The crossings and ramps inside
// the mesh are listed for the checks.
function expand(o){
 const f=frame(o),{c0,c1}=f,x=(c0+c1)/2,terrain={...o,owner:o.instanceId,mesh:true,checks:[],members:[CODE,ROAD,PAVING,'road.island',
  'curb.straight.high','curb.straight.low','curb.transition.left','curb.transition.right','curb.ramp','crossing.zebra','traffic_control.marking.stop_line','traffic_control.marking.arrow']}
 const parts=[terrain],relations=[],link=(type,a,b)=>relations.push({type,a,b,basis:'generated'}),{rot,create}=root.Recipes
 for(const [j,arm] of f.arms.entries()){
  const make=(id,code,u,v,turn=0,h=0,options={})=>{
   const [a,b]=rot(rot([u,v],arm*90),o.rotation)
   return {...create(o.instanceId+'/'+'ESWN'[arm]+'-walk/'+id,code,a+o.position[0],b+o.position[1],(o.rotation+arm*90+turn)%360,o.position[2]+h,options),owner:o.instanceId}
  }
  const bars=make('bars','crossing.zebra',x,0,0,0,{widthMm:CROSS,depthMm:Math.round(f.sides[j][0].y(c1)*2)})
  terrain.checks.push(bars)
  for(const s of [-1,1]){
   const c=f.corners.find(c=>c.arms[s>0?0:1]===j),m=s>0?c.near(x):c.far(x),turn=s>0?180:0,side=s>0?'B-':'A-'
   // The kerb in the frame of the arm. The tiles stay parallel to it in a bend.
   const [y,q]=[0,1000].map(d=>rot(at(c.line,m,d),(4-arm)*90)),n=[(q[0]-y[0])/1000,(q[1]-y[1])/1000]
   const lean=Math.round(Math.asin(-n[0]*s)*360/TAU),tile=(id,code,along,d)=>
    make(side+id,code,x+n[0]*d+n[1]*s*along,y[1]+n[1]*d-n[0]*s*along,turn,H,lean?{mapAngleDeg:lean}:{})
   const ramp=make(side+'ramp','curb.ramp',x,y[1]+s*1050,turn,0,{widthMm:CROSS}),guide=tile('line','sidewalk.tactile.line',0,2700)
   terrain.checks.push(ramp);parts.push(guide)
   link('pedestrian-access',ramp.instanceId,bars.instanceId)
   for(let i=0;i<7;i++){
    const dot=tile('dot'+i,'sidewalk.tactile.dot',600*i-1800,2100)
    parts.push(dot);link('guides-to',dot.instanceId,guide.instanceId)
   }
  }
 }
 return {parts,relations}
}
// The set in another size or with another number of arms, in the same place. A
// street decides how wide the arms are, and the side that closes has none.
function reshape(o,{ring,legs:n},ends=[]){
 const options={...o.options},now=is(o)?legs(o).length:4,want=n||now
 if(ring)options.ring=ring
 if(!is({code:CODE,options}))return o
 const wide=Math.max(0,...ends.filter(e=>e.street).map(e=>e.half*2))||width(o),[least,most]=sizes[options.ring].streets
 const mm=clamp(widths.reduce((a,b)=>Math.abs(b-wide)<Math.abs(a-wide)?b:a),least,most)
 options.roadWidthMm=mm
 if(mm===7200)delete options.roadWidthMm
 delete options.legs
 if(want===3)options.legs=3
 let first=0
 if(want===3&&now!==3){
  const free=ends.findIndex(e=>!e.street)
  if(free<0&&ends.length)return {message:'네 길이 모두 이어져 있어요. 없앨 길의 차도를 먼저 지워 주세요.'}
  first=Math.max(0,free)+1
 }
 const met=Array.from({length:want},(_,i)=>ends[(first+i)%4])
 return {...o,options:dress(options,met.map(e=>e?.street&&e.half),met.map(e=>Math.max(...e?.walks||[0]))),rotation:((o.rotation||0)+first*90)%360}
}
function controls(o,placed){
 const ring=o.ring??(placed?'':'auto'),choice=(id,label,list,value)=>'<label class="row">'+label+'<select id="'+id+'">'+
  list.map(([v,text])=>'<option value="'+v+'"'+(v===value?' selected':'')+'>'+text+'</option>').join('')+'</select></label>'
 return choice('ringSize','크기',[...(placed?ring?[]:[['','예전 모양']]:[['auto','길에 맞게']]),
  ...Object.entries(sizes).map(([key,z])=>[key,z.name+' · '+z.outer/1000+' m'])],ring)+
  (placed&&ring?choice('ringLegs','갈래',[['4','네 갈래'],['3','세 갈래']],String(o.legs||4)):'')+
  '<small>'+(ring==='double'?'네 차로 길이 만나는 곳에 맞아요. ':ring==='auto'?'만나는 차도의 폭과 갈래에 맞춰 놓여요. ':'')+'차는 가운데 섬을 시계 반대 방향으로 돌아요.</small>'
}
// Take the points off a corner.
function round(points,cut){
 return points.flatMap((p,i)=>{
  const ends=[points.at(i-1),points[(i+1)%points.length]].map(q=>{
   const d=Math.hypot(q[0]-p[0],q[1]-p[1]),t=Math.min(cut,d/2)/d
   return [mix(p[0],q[0],t),mix(p[1],q[1],t)]
  }),[a,b]=ends
  return [0,.25,.5,.75,1].map(t=>[0,1].map(k=>(1-t)**2*a[k]+2*t*(1-t)*p[k]+t*t*b[k]))
 })
}

root.AtlasRoundabout={CODE,sizes,is,supports,mapHint,suits,fits,sample,dress,read,frame,shape,boxes,decks,rims,bounds,outline,occupied,covered,support,lane,drive,drives,follow,mouths,network,draw,expand,reshape,controls}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasRoundabout
})(globalThis)
