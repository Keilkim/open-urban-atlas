// Parallel light in world space, projected onto each object's support plane.
// Catalogue drawings are baked views. Use their designed solid dimensions,
// joint positions and canopy profiles instead of shearing the visible artwork.
globalThis.AtlasSunCast=(()=>{
'use strict'
const sides=[-1,1],tau=Math.PI*2,iso=.8660254
const circles=new Map()
function circle(n){
 if(!circles.has(n))circles.set(n,Array.from({length:n},(_,i)=>[Math.cos(i*tau/n),Math.sin(i*tau/n)]))
 return circles.get(n)
}
// Offsets above the supporting pole, matching the generated signal assembly.
const attachments={'traffic_control.signal.head':2920,'traffic_control.signal.countdown':2490,
 'traffic_control.signal.button':970,'traffic_control.signal.audible':1630}
function draw(list,view,dx,dy,variant=()=>0,terrain){
 const {Recipes:R,AtlasAvenue:A,AtlasBuildings:B,AtlasMounts:M,AtlasBearing,ATLAS}=globalThis
 const rot=AtlasBearing?.rot||R.rot,angle=AtlasBearing?.angle||(p=>p.rotation)
 const {g:ground=1,h:vertical=1}=AtlasBearing||{}
 const hosts=list.some(p=>p.options?.mount)?new Map(list.map(p=>[p.instanceId,p])):null
 const paths=[]
 let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
 let u,v,ax,ay,bx,by,X,Y
 // Work in the local ground plane until the last projection. Consistent
 // winding keeps overlapping solids opaque inside the single SVG path.
 const at=(x,y,z)=>[x+u*z,y+v*z]
 function projected(px,py){
  left=Math.min(left,px);right=Math.max(right,px);top=Math.min(top,py);bottom=Math.max(bottom,py)
  return px+' '+py
 }
 const point=([x,y])=>projected(Math.round(X+ax*x+bx*y),Math.round(Y+ay*x+by*y))
 const polygon=pts=>paths.push('M'+pts.map(point).join(' ')+'Z')
 // Map outlines are already in world coordinates. Sweep their actual walls
 // so recesses remain open until the shadow reaches across them. Use the
 // rounded screen vertices for winding, even for nearly edge-on faces.
 function mapBuilding(ring,height){
  const level=z=>ring.map(([x,y])=>{
   const q=[x+dx*z,y+dy*z]
   const [a,b]=rot(q,view-45)
   return [Math.round(iso*(a-b)),Math.round((a+b)/2*ground-(terrain?AtlasTerrain.height(terrain,q)*vertical:0))]
  })
  function face(points){
   let area=0
   for(let i=0,j=points.length-1;i<points.length;j=i++)
    area+=points[j][0]*points[i][1]-points[j][1]*points[i][0]
   if(!area)return
   const path=points.map(([x,y])=>projected(x,y))
   if(area<0)path.reverse()
   paths.push('M'+path.join(' ')+'Z')
  }
  const base=level(0)
  face(base)
  if(!dx&&!dy)return
  const roof=level(height)
  face(roof)
  for(let i=0,j=ring.length-1;i<ring.length;j=i++)
   face([base[j],base[i],roof[i],roof[j]])
 }
 // Six outer corners of the swept footprint of a rectangular prism.
 function box(x,y,w,d,h,z=0){
  const a=u<0?-w/2:w/2,b=v<0?-d/2:d/2
  const pts=[at(x-a,y-b,z),at(x+a,y-b,z),at(x+a,y-b,h),at(x+a,y+b,h),at(x-a,y+b,h),at(x-a,y+b,z)]
  polygon(a*b<0?pts.reverse():pts)
 }
 function rod(start,end,width,tip=width){
  const [x,y]=at(...start),[s,t]=at(...end),length=Math.hypot(s-x,t-y)
  if(length<.1){box(x,y,width,width,0);return}
  const a=(s-x)/length,b=(t-y)/length,r=width/2,k=tip/2
  const p=x-a*r*.35,q=y-b*r*.35,i=s+a*k*.35,j=t+b*k*.35
  polygon([[p+b*r,q-a*r],[i+b*k,j-a*k],[i-b*k,j+a*k],[p-b*r,q+a*r]])
 }
 // Factor the projected ellipsoid's 2x2 covariance to obtain its silhouette.
 function crown(x,y,z,w,d,h,leaves=false){
  const [a,b]=at(x,y,z),rx=Math.hypot(w,u*h),skew=u*v*h*h/rx,ry=Math.hypot(d,v*h*w/rx)
  polygon(circle(leaves?48:12).map(([c,s],i)=>{
   const k=leaves?1+.06*Math.sin(i*tau*5/48)+.044*Math.cos(i*tau*9/48)-(i%2)*.085:1
   return [a+k*c*rx,b+k*(c*skew+s*ry)]
  }))
 }
 function tree(code,w,d,h){
  const young=code==='landscape.sapling',radius=code==='landscape.ginkgo'? .315 : .27
  const trunk=young?112:w*.06
  rod([0,0,0],[0,0,h*.67],trunk,trunk*.42)
  for(const [a,b] of circle(5))rod([0,0,h*.32],[a*w*.31,b*d*.31,h*.65],trunk*.53,trunk*.15)
  crown(0,0,h*(1-radius),w/2,d/2,h*radius,true)
  if(young)for(const [a,b] of circle(4))rod([636*a-263*b,636*b+263*a,45],[0,0,1550],90)
 }
 function person(code,h){
  const run=code==='people.running',still=code==='people.standing',pram=code==='people.stroller'
  const wheel=code==='people.wheelchair',sit=wheel||code==='people.sitting'
  const x=pram?-617:sit?-170:run?-44:0,hip=sit?h-825:820,neck=x+(run?114:0)
  if(sit)box(x,0,wheel?680:520,wheel?675:490,hip,160)
  if(pram){box(435,0,850,650,780,140);box(600,0,570,650,1100,770)}
  for(const s of sides){
   const knee=sit?[202,hip]:run?s>0?[254,639]:[-159,503]:[x+(still?20:s*187),453]
   const foot=sit?wheel?[371,247]:[221,74]:run?s>0?[339,74]:[-475,405]:[x+(still?0:s*270),87]
   const leg=([a,z])=>[a,s*87,z]
   rod(leg([x,hip]),leg(knee),150,131)
   rod(leg(knee),leg(foot),131,108)
   rod(leg(foot),leg([foot[0]+134,foot[1]-51]),112)
   const hand=sit||pram?x+288:still?x+(s>0?34:230):x-s*251
   rod([neck,s*168,h-435],[hand,s*195,h-(sit||pram||run?626:810)],124,96)
  }
  rod([x,0,hip],[neck,0,h-362],326,369)
  rod([neck,0,h-374],[neck+23,0,h-199],146)
  crown(neck+23,0,h-155,152,152,155)
 }
 function shape(code,o,w,d,h){
  if(o.buildingType){
   for(const b of B.blocks(o))box(b.x,b.y,b.w,b.d,B.height(o,b))
  }else if(A.isTree(code))tree(code,w,d,h)
  else if(code.startsWith('people.'))person(code,h)
  else if(code===A.strip){
   box(0,0,w,d,1010)
   tree(code,5400,5300,h)
  }else if(code==='landscape.tree_support'){
   for(const [a,b] of circle(4))rod([669*a,669*b,0],[177*a,177*b,1525],91)
  }else if(code===A.guard){
   const ring=circle(12)
   ring.forEach(([a,b],i)=>{
    const p=[560*a,560*b],q=ring[(i+1)%ring.length].map(c=>560*c)
    rod([...p,i%3?126:0],[...p,960],i%3?38:58)
    for(const z of [156,962])rod([...p,z],[...q,z],70)
   })
  }else if(code===A.shade){
   rod([-2350,0,0],[-2350,0,2490],160)
   const arch=Array.from({length:9},(_,i)=>{
    const t=i*Math.PI/8
    return [-1175*(1+Math.cos(t)),0,3590-(i<4?1100:370)*(1-Math.sin(t))]
   })
   for(let i=1;i<arch.length;i++)rod(arch[i-1],arch[i],120)
   polygon(circle(16).map(([c,s],i)=>{const r=i%2?2250:1995;return at(r*c,r*s,2470)}))
  }else if(code==='street_furniture.streetlight'){
   box(0,0,370,370,366)
   rod([0,0,0],[0,0,5166],175,150)
   rod([0,0,4900],[0,290,5280],136)
   rod([0,290,5280],[0,1280,5590],136)
   box(0,1443,404,846,h,5450)
  }else if(code==='traffic_control.signal.pole'){
   rod([0,0,0],[0,0,h],210)
   for(const z of [2900,3820])rod([0,0,z],[R.signalReach,0,z],46)
  }else if(code==='street_furniture.construction_gate'){
   for(const x of [-3300,3300])box(x,0,600,d,h)
   box(0,0,w,d,h,4800)
  }else if(code==='utility.pole'){
   rod([0,0,0],[0,0,h],318)
   for(const z of [4880,6000])box(0,0,w,122,z+115,z)
  }else if(code==='transit.bus_stop.shelter'){
   box(0,0,w,d,h,2280)
   for(const x of [-2080,-702,678,2080])box(x,-617,110,110,2280)
   for(const x of [-2080,2080])box(x,485,110,110,2280)
   box(684,-250,2550,490,510,400)
   box(-1385,-617,904,65,2030,930)
  }else if(code===A.lift){
   box(0,-2800,w,2500,h)
   box(0,-935,2500,1230,2746,2665)
   for(const s of sides)rod([s*1100,-1550,1220],[s*1100,4050,920],64)
  }else if(code===A.stairs){
   box(0,-3150,w,300,666)
   box(0,1800,w,300,h,2680)
   for(const s of sides){
    box(s*1750,-325,300,5350,666)
    box(s*1750,1800,164,190,2680)
    box(s*1750,-325,64,5450,1240,1170)
   }
  }else if(['transit.bus_stop.sign','traffic_control.sign','transit.taxi_stand','signage.wayfinding'].includes(code)){
   rod([0,0,0],[0,0,h],145)
   box(0,0,w,d,h,code==='transit.bus_stop.sign'?784:h*.68)
  }else if(code==='vehicle.car'||code==='vehicle.taxi'){
   box(0,0,w,d,920,115)
   box(-175,0,w*.59,d*.84,h,920)
  }else if(code==='vehicle.bicycle'){
   for(const x of [-560,560]){
    const wheel=circle(12).map(([a,b])=>[x+323*a,0,340+323*b])
    wheel.forEach((p,i)=>rod(p,wheel[(i+1)%wheel.length],44))
   }
   const frame=[[-93,317],[-560,340],[-236,765],[-93,317],[398,711],[560,340]]
   for(let i=1;i<frame.length;i++)rod([frame[i-1][0],0,frame[i-1][1]],[frame[i][0],0,frame[i][1]],47)
   rod([398,0,711],[424,0,955],37)
   rod([424,-295,955],[424,295,955],38)
   box(636,0,325,346,1085,787)
   if(o.rider===true){
    for(const s of sides){
     const y=s*114,knee=s>0?[-27,y,678]:[73,y,772],foot=[-153+s*60,y,390-s*104]
     rod([-246,s*90,1010],knee,136)
     rod(knee,foot,136,110)
     rod(foot,[foot[0]+105,y,foot[2]],110)
     const elbow=[73,s*220,1132]
     rod([-26,s*154,1375],elbow,110)
     rod(elbow,[375,s*267,1021],110)
    }
    rod([-235,0,1020],[-26,0,1375],310,330)
    rod([-26,0,1375],[62,0,1560],162)
    crown(62,0,1650,158,158,144)
   }
  }else if(code==='street_furniture.fence'){
   for(const x of [-1740,-580,580,1740])rod([x,0,0],[x,0,h],92)
   for(const z of [241,921])box(0,0,3480,72,z+66,z)
  }else if(code==='street_furniture.bench'){
   box(0,0,w,d,461,390)
   box(0,-255,w,90,h,390)
   for(const x of [-650,650])box(x,0,90,460,410)
  }else box(0,0,w,d,h)
 }
 // Project a sagging wire onto the plane between its two bases. A stock
 // rectangular footprint would leave a floating slab beside the poles.
 function cable(a,b){
  const [vx,vy]=rot([dx,dy],view-45)
  ax=iso;ay=.5*ground;bx=-iso;by=.5*ground;X=Y=u=v=0
  const base=p=>p.position[2]-(p.options.liftMm||0)
  for(const [start,end] of M.wireSpans(a,b)){
   let last
   for(let i=0;i<=12;i++){
    const t=i/12,mix=(x,y)=>x+(y-x)*t
    const [x,y,z]=rot(start.map((n,j)=>mix(n,end[j])),view-45)
    const baseZ=mix(base(a),base(b)),h=z-baseZ-4*t*(1-t)*M.wireSag
    const floor=(baseZ+(terrain?AtlasTerrain.height(terrain,rot([x+h*vx,y+h*vy],45-view)):0))*vertical/ground
    const next=[x+h*vx-floor,y+h*vy-floor,0]
    if(last)rod(last,next,46)
    last=next
   }
  }
 }
 // A compound stays a single placement. Project each internal fixture with
 // precisely the same world-space transform as an independent catalogue item.
 function* casters(){
  for(const p of list){
   yield p
   if(!p.sitePlan)continue
   for(const [i,f] of p.sitePlan.fixtures.entries()){
    const position=rot([f.x,f.y],angle(p)).map((n,i)=>n+p.position[i])
    yield {instanceId:p.instanceId+'/fixture'+i,code:f.code,position,rotation:(f.rotation+p.rotation)%360,ground:5,
     options:{heightMm:f.heightMm,mapAngleDeg:p.options.mapAngleDeg}}
   }
  }
 }
 if(Number.isFinite(dx)&&Number.isFinite(dy))for(const p of casters()){
  if(p.ground<5||p.mesh||p.code==='crossing.raised_deck'||p.code==='landscape.grass')continue
  const {code,position,options:o={}}=p
  if(p.shape?.kind==='road')continue
  if(p.shape?.kind==='building'){
   mapBuilding(p.shape.points,o.heightMm)
   continue
  }
  const host=o.mount&&hosts.get(o.mount.id)
  if(host&&code===M.wire){
   const other=hosts.get(o.mount.end)
   if(other)cable(host,other)
   continue
  }
  const [w,d,h]=ATLAS.items[code]?.design?.dimensions||[]
  const tree=A.isTree(code),width=o.widthMm||w,depth=o.depthMm||d,height=tree?h:o.heightMm||h
  if(![width,depth,height].every(n=>Number.isFinite(n)&&n>0))continue
  const scale=tree?A.height(p,variant(p))/h:o.size||1
  const rotation=angle(p),[sx,sy]=rot([1,1],45-view-rotation)
  ax=iso*sy*scale;ay=sx*.5*scale*ground;bx=-iso*sx*scale;by=sy*.5*scale*ground
  ;[u,v]=rot([dx,dy],-rotation)
  const lift=host?position[2]-host.position[2]+(host.options.liftMm||0):
   p.owner&&p.owner!==p.instanceId?attachments[code]||0:o.liftMm||0
  const [x,y,z]=rot(position,view-45)
  // Project the shadow onto the local terrain tangent. The caster itself
  // remains vertical and keeps its mounting offset relative to this surface.
  if(terrain){
   const [,g,,k]=AtlasTerrain.groundMatrix(terrain,position,view)
   ay=g*ax+k*ay
   by=g*bx+k*by
  }
  X=iso*(x-y)+(ax*u+bx*v)*lift/scale
  Y=(x+y)*.5*ground+(-z+lift-(terrain?AtlasTerrain.height(terrain,position):0))*vertical+(ay*u+by*v)*lift/scale
  shape(code,o,width,depth,height)
  if(p.sitePlan?.gate){
   const {x,y}=p.sitePlan.gate
   box(x+900,y,8400,2320,4520,3800)
   box(x+3640,y,2100,1800,2770)
   for(const sign of sides)box(x+sign*1900,y,860,1350,3800)
  }
 }
 if(!paths.length)return {html:'',box:null}
 return {html:'<path d="'+paths.join('')+'"/>',box:[left,top,right-left,bottom-top]}
}
return {draw}
})()
