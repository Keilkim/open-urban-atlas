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
// Solid masses of the landmarks in art/landmark.js, in metres, for the simple drawing
// while the view turns. On the ground they throw the shadow of app/landmarks.js.
// b: x, y, width, depth, top, base. r: base, top, width, width at the top.
const masses={
 'landmark.lotte_world_tower':[['b',0,0,70,70,90],['r',85,300,68,59],['r',300,466,59,41],['r',466,555,41,24]],
 'landmark.n_seoul_tower':[['b',0,0,38,38,5.2],['r',0,110,11,10],['r',110,132,25,20],['r',132,190,6,4],['r',190,236.7,3,.7]],
 'landmark.building_63':[['b',0,0,78,46,9],['b',0,0,62,28,60],['b',0,0,52,28,125],['b',0,0,47,28,249]],
 'landmark.trade_tower':[['b',0,0,64,50,12],...[-1,1].flatMap(s=>[[52,96],[46.5,118],[41,140],[35.5,162],[30,184],[24.5,206],[19,228]]
  .map(([w,top])=>['b',s*(52-w)/2,s*9.5,w,19,top]))],
 'landmark.jongno_tower':[['b',0,0,56,32,92],...[[-23,-10.5],[23,-10.5],[0,12.5]].map(([x,y])=>['b',x,y,8,8,123]),['b',0,0,56,33,134,122.5]],
 'landmark.national_assembly':[['b',0,0,122,81,4.8],['b',0,0,96,57,41.5],['b',0,0,116,76,43.9,37.3],['r',43.9,60,64,48],['r',60,68,48,16]],
 'landmark.sungnyemun':[['b',0,0,29,12,7.5],['b',0,0,24.6,12.6,12,9.7],['b',0,0,18,6.2,14.8],['b',0,0,20,9,16.4,14.4],['b',0,0,12.2,1,18]],
 'landmark.gwanghwamun':[['b',0,0,34.5,14.5,9],['b',0,0,29,14.7,14.2,11.6],['b',0,0,20.8,7,17.2],['b',0,0,23,10,18.8,16.7],['b',0,0,14.4,1,20.7]],
 'landmark.ddp':[[-104,-14,30,30,15],[-72,14,38,42,22],[-34,27,46,58,27],[6,28,42,54,25],[46,31,42,42,20],[88,42,46,28,14],
  [0,-43,40,30,13],[38,-34,42,42,20],[74,-23,40,42,19],[106,-3,34,26,12]].map(q=>['b',...q])
}
// Of a bridge: a tactile tile is flat, and the rails are left out.
const bare=new Set(['tile','rail'])
const range=points=>{
 let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity
 for(const [x,y] of points){l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y)}
 return [l,t,r,b]
}
// The shadows of bridge parts under one light. Only those of a bridge that is moved
// have to be worked out again, and bridges are many parts.
let falls=new WeakMap(),light=''
// With `solids` nothing is projected. The same prisms, rods and crowns go to it
// as they stand, for the simple drawing of massing.js.
// `level` names the height of the ground a shadow falls on, where that is not the
// ground its caster stands on. What is below that height casts nothing there.
function draw(list,view,dx,dy,variant=()=>0,terrain,solids=null,level){
 const {Recipes:R,AtlasAvenue:A,AtlasBuildings:B,AtlasMounts:M,AtlasBearing,ATLAS}=globalThis
 const rot=AtlasBearing?.rot||R.rot,angle=AtlasBearing?.angle||(p=>p.rotation)
 const {g:ground=1,h:vertical=1}=AtlasBearing||{}
 const hosts=list.some(p=>p.options?.mount)?new Map(list.map(p=>[p.instanceId,p])):null
 const paths=[]
 let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
 let u,v,ax,ay,bx,by,X,Y,cut=0
 // Work in the local ground plane until the last projection. Consistent
 // winding keeps overlapping solids opaque inside the single SVG path.
 const at=(x,y,z)=>[x+u*z,y+v*z]
 const now=[dx,dy,view,ground,vertical].join()
 if(now!==light){falls=new WeakMap();light=now}
 function projected(px,py){
  left=Math.min(left,px);right=Math.max(right,px);top=Math.min(top,py);bottom=Math.max(bottom,py)
  return px+' '+py
 }
 const point=([x,y])=>projected(Math.round(X+ax*x+bx*y),Math.round(Y+ay*x+by*y))
 const polygon=pts=>paths.push('M'+pts.map(point).join(' ')+'Z')
 // For massing.js a raised part stands at its own middle: a flight of stairs and
 // a rail as they are drawn in overpass.js, anything else as its box.
 function standing(p,turned){
  const {kind,y0,y1,foot,steps}=p.art
  const [lo,hi]=[Math.min,Math.max].map(f=>[0,1,2].map(i=>f(...p.solid.points.map(q=>q[i]))))
  const x=(lo[0]+hi[0])/2,y=(lo[1]+hi[1])/2,[a,b]=rot([x,y],turned)
  solids.place(p,[p.position[0]+a,p.position[1]+b,p.position[2]],turned,1)
  const size=[hi[0]-lo[0],hi[1]-lo[1],hi[2],lo[2]]
  if(['flight','rail'].includes(kind))solids.part(p.art,x,y,...size)
  else if(kind==='steps')for(let k=0;k<steps.length;k+=3){
   const some=steps.slice(k,k+3),from=some[0][0],to=some.at(-1)[1]
   box((from+to)/2-x,0,Math.abs(to-from),y1-y0,some[some.length>>1][2],foot)
  }
  else box(0,0,...size)
 }
 // A raised part, see levels.js, shades the ground its own volume projects to:
 // the outline around its corners, each cast from its true height. No rails.
 function raised(p,floor){
  if(solids&&p.art.kind!=='tile'){standing(p,angle(p));return}
  if(bare.has(p.art.kind))return
  // On the top of a raised lot only what is higher than that throws a shadow.
  const lift=floor!=null?p.position[2]-floor:0
  if(p.solid.points.every(q=>q[2]+lift<=0))return
  const turn=angle(p),key=[turn,...p.position,floor].join()
  if(!falls.has(p.solid))falls.set(p.solid,new Map())
  const known=falls.get(p.solid)
  if(!terrain&&known.has(key)){
   const {path,box}=known.get(key)
   projected(box[0],box[1]);projected(box[2],box[3])
   paths.push(path)
   return
  }
  const half=list=>{
   const out=[]
   for(const q of list){
    while(out.length>1){
     const a=out[out.length-2],b=out[out.length-1]
     if((b[0]-a[0])*(q[1]-a[1])-(b[1]-a[1])*(q[0]-a[0])>0)break
     out.pop()
    }
    out.push(q)
   }
   out.pop()
   return out
  }
  const pts=p.solid.points.map(([x,y,z])=>{
   z=Math.max(0,z+lift)
   const [i,j]=rot([x,y],turn),q=[p.position[0]+i+dx*z,p.position[1]+j+dy*z],[a,b]=rot(q,view-45)
   const base=(floor??p.position[2])+(terrain?AtlasTerrain.height(terrain,q):0)
   return [Math.round(iso*(a-b)),Math.round((a+b)/2*ground-base*vertical)]
  }).sort((a,b)=>a[0]-b[0]||a[1]-b[1])
  const ring=half(pts).concat(half(pts.reverse())),path='M'+ring.map(q=>projected(...q)).join(' ')+'Z'
  paths.push(path)
  if(known.size>=500)known.clear()
  if(!terrain)known.set(key,{path,box:range(ring)})
 }
 // Map outlines are already in world coordinates. Sweep their actual walls
 // so recesses remain open until the shadow reaches across them. Use the
 // rounded screen vertices for winding, even for nearly edge-on faces.
 function mapBuilding(ring,height,floor=0){
  const level=z=>ring.map(([x,y])=>{
   const q=[x+dx*z,y+dy*z]
   const [a,b]=rot(q,view-45)
   return [Math.round(iso*(a-b)),Math.round((a+b)/2*ground-(floor+(terrain?AtlasTerrain.height(terrain,q):0))*vertical)]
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
  if(solids){solids.box(x,y,w,d,h,z);return}
  if(cut){if(h<=cut)return;z=Math.max(z,cut)}
  const a=u<0?-w/2:w/2,b=v<0?-d/2:d/2
  const pts=[at(x-a,y-b,z),at(x+a,y-b,z),at(x+a,y-b,h),at(x+a,y+b,h),at(x-a,y+b,h),at(x-a,y+b,z)]
  polygon(a*b<0?pts.reverse():pts)
 }
 function rod(start,end,width,tip=width){
  if(solids){solids.rod(start,end,width,tip);return}
  if(cut){
   if(start[2]<=cut&&end[2]<=cut)return
   const mix=(a,b)=>a[2]>=cut?a:a.map((v,i)=>v+(b[i]-v)*(cut-a[2])/(b[2]-a[2]))
   ;[start,end]=[mix(start,end),mix(end,start)]
  }
  const [x,y]=at(...start),[s,t]=at(...end),length=Math.hypot(s-x,t-y)
  if(length<.1){box(x,y,width,width,0);return}
  const a=(s-x)/length,b=(t-y)/length,r=width/2,k=tip/2
  const p=x-a*r*.35,q=y-b*r*.35,i=s+a*k*.35,j=t+b*k*.35
  polygon([[p+b*r,q-a*r],[i+b*k,j-a*k],[i-b*k,j+a*k],[p-b*r,q+a*r]])
 }
 // Factor the projected ellipsoid's 2x2 covariance to obtain its silhouette.
 function crown(x,y,z,w,d,h,leaves=false){
  if(solids){solids.crown(x,y,z,w,h,leaves);return}
  if(cut&&z<=cut)return
  const [a,b]=at(x,y,z),rx=Math.hypot(w,u*h),skew=u*v*h*h/rx,ry=Math.hypot(d,v*h*w/rx)
  polygon(circle(leaves?48:12).map(([c,s],i)=>{
   const k=leaves?1+.06*Math.sin(i*tau*5/48)+.044*Math.cos(i*tau*9/48)-(i%2)*.085:1
   return [a+k*c*rx,b+k*(c*skew+s*ry)]
  }))
 }
 // A round post or a tank. Of its two rims the one further along the light counts.
 function drum(r,h,z=0){
  if(solids){if(solids.drum)solids.drum(0,0,r,h,z);else solids.box(0,0,2*r,2*r,h,z);return}
  if(cut){if(h<=cut)return;z=Math.max(z,cut)}
  polygon(circle(24).map(([a,b])=>at(a*r,b*r,a*u+b*v>0?h:z)))
 }
 function tree(code,w,d,h){
  const young=code==='landscape.sapling',radius=code==='landscape.ginkgo'? .315 : .27
  const trunk=young?112:w*.06
  rod([0,0,0],[0,0,h*.67],trunk,trunk*.42)
  for(const [a,b] of circle(5))rod([0,0,h*.32],[a*w*.31,b*d*.31,h*.65],trunk*.53,trunk*.15)
  crown(0,0,h*(1-radius),w/2,d/2,h*radius,true)
  if(young)for(const [a,b] of circle(4))rod([636*a-263*b,636*b+263*a,45],[0,0,1550],90)
 }
 // The joints of art/people.js, for a body of 1.7 m.
 function person(code,o){
  if(code==='people.pram'){box(117,0,720,420,700,430);box(-43,0,380,420,1006,690);return}
  if(code==='people.dog'){
   const d=o?.dog==='small'?.56:o?.dog==='big'?1.2:1,p=(u,v,z)=>[u*d,v*d,z*d]
   rod(p(-84,0,110),p(100,0,480),230*d,180*d);rod(p(130,0,560),p(226,0,698),170*d)
   for(const v of [-56,56])rod(p(160,v,0),p(150,v,330),70*d)
   return
  }
  const run=code==='people.running',still=code==='people.standing',pram=code==='people.stroller',dog=code==='people.dog_walker'
  const wheel=code==='people.wheelchair',sit=wheel||code==='people.sitting',kid=o?.look==='kid'||o?.look==='girl',k=kid?.66:1
  const x=pram?-560:dog?-520:sit?-150:run?-10:-6,seat=wheel?484:o?.seat==='bench'?500:440,hip=sit?seat+85:870
  const lean=run?120:still||sit?0:36,shoulder=hip+490,at=q=>q.map(n=>n*k),bone=(p,q,...r)=>rod(at(p),at(q),...r.map(n=>n*k))
  if(sit&&o?.seat!=='bench')box(-130,0,wheel?440:400,wheel?500:430,seat,wheel?seat-90:0)
  if(wheel){box(-332,0,40,492,930,500);for(const s of sides)box(-150,s*306,600,36,600)}
  if(pram){box(430,0,720,420,700,430);box(270,0,380,420,1006,690)}
  if(dog){
   const d=o?.dog==='small'?.56:o?.dog==='big'?1.2:1,p=(u,v,z)=>[340+u*d,-70+v*d,z*d]
   rod(p(-196,0,398),p(178,0,404),190*d);rod(p(190,0,452),p(330,0,612),170*d)
   for(const u of [-190,180])for(const v of [-62,62])rod(p(u,v,0),p(u,v,330),70*d)
  }
  for(const s of sides){
   const knee=sit?[x+400,seat+78]:run?s<0?[x-70,512]:[x+250,682]:still?[x+(s<0?12:32),476]:s<0?[x+118,500]:[x+8,465]
   const foot=sit?[x+430,wheel?208:96]:run?s<0?[x-420,462]:[x+190,286]:still?[x+(s<0?4:50),96]:s<0?[x+262,112]:[x-238,176]
   const leg=([a,z])=>[a,s*84,z]
   bone(leg([x,hip-20]),leg(knee),160,124)
   bone(leg(knee),leg(foot),124,96)
   bone(leg(foot),leg([foot[0]+110,Math.max(40,foot[1]-50)]),92)
   const hand=sit?[x+262,seat+186]:pram?[x+310,1026]:still?[x+36,890]:run?s<0?[x+330,1190]:[x-80,910]:s<0?[x-190,945]:[x+205,975]
   const elbow=sit?[x+50,seat+330]:pram?[x+40,1112]:still?[x-14,1100]:run?s<0?[x+150,1070]:[x-120,1110]:s<0?[x-120,1145]:[x+62,1130]
   bone([x+lean,s*170,shoulder-76],[elbow[0],s*186,elbow[1]],112,92)
   bone([elbow[0],s*186,elbow[1]],[hand[0],s*180,hand[1]],92,72)
  }
  bone([x,0,hip-10],[x+lean*.8,0,shoulder-90],290,330)
  bone([x+lean,0,shoulder-20],[x+lean+20,0,hip+640],96)
  crown((x+lean+22)*k,0,(hip+706)*k,96*k*(kid?1.3:1),86*k*(kid?1.3:1),122*k*(kid?1.3:1))
 }
 function shape(code,o,w,d,h){
  if(globalThis.AtlasCivic?.has(o.buildingType)){
   const {boxes,corners,hull}=globalThis.AtlasCivic,g=B.spec(o)
   if(!solids)for(const points of corners(g))polygon(hull(points.map(p=>at(...p))))
   // While the view turns, only what is large enough to be told apart.
   else for(const b of boxes(g))if(Math.min(b.w,b.d)>700&&b.h>500)box(b.x,b.y,b.w,b.d,b.h,b.z)
  }else if(o.buildingType){
   for(const b of B.blocks(o))box(b.x,b.y,b.w,b.d,B.height(o,b))
  }else if(!solids&&globalThis.AtlasCivic&&globalThis.AtlasLandmarks?.has(code)){
   for(const s of AtlasLandmarks.solids(code,[1,1]))if(!cut||s.at.some(p=>p[2]>cut))
    polygon(AtlasCivic.hull(s.at.map(([x,y,z])=>at(x,y,cut?Math.max(z,cut):z))))
  }else if(Object.hasOwn(masses,code)){
   for(const [kind,...q] of masses[code]){
    const [a,b,c,e,top,base=0]=q.map(n=>n*1000)
    if(kind==='r')rod([0,0,a],[0,0,b],c,e)
    else box(a,b,c,e,top,base)
   }
  }else if(code==='landscape.mountain'){
   const {hill,trees}=AtlasMountains.look(o.joined,o),n=Math.sqrt(hill.length),half=(n-1)/2
   for(const i of [0,1])for(const j of [0,1]){
    let sum=0
    for(let k=0;k<=half;k++)for(let l=0;l<=half;l++)sum+=hill[(j*half+l)*n+i*half+k]
    const top=sum/(half+1)**2
    if(top>300)box((i-.5)*w/2,(j-.5)*d/2,w/2,d/2,top)
   }
   for(const [x,y,z,r,kind] of trees){
    if(kind===AtlasMountains.ROCK)box(x,y,r*1.6,r*1.6,z+r,Math.max(0,z-r))
    else if(kind===AtlasMountains.PINE)rod([x,y,z],[x,y,z+r*2.6],r*1.5,90)
    else crown(x,y,z+r*(r<1150?.5:1.42),r*.94,r*.94,r*(r<1150?.6:.86))
   }
  }else if(A.isTree(code))tree(code,w,d,h)
  else if(code.startsWith('people.'))person(code,o)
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
   if(solids)crown(0,0,2470,2120,2120,90)
   else if(cut<2470)polygon(circle(16).map(([c,s],i)=>{const r=i%2?2250:1995;return at(r*c,r*s,2470)}))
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
  }else if(code==='street_furniture.basketball_hoop'){
   rod([0,-1260,0],[0,-1260,3310],180)
   for(const z of [2700,3130])rod([0,-1200,z],[0,790,z+330],70)
   box(0,825,1800,50,h,2900)
  }else if(code==='street_furniture.goal'){
   for(const s of sides)rod([s*1540,520,0],[s*1540,520,2040],80)
   rod([-1540,520,2040],[1540,520,2040],80)
  }else if(code==='street_furniture.slide'){
   for(const x of [-1770,-630])for(const y of [-570,570])box(x,y,90,90,3000)
   box(-1200,0,1200,1200,1800,1680)
   box(-1200,0,1400,1300,3250,3000)
   for(const y of [-280,280])rod([-2540,y,0],[-1800,y,1800],50)
   for(const y of [-180,0,180])rod([-600,y,1800],[1960,y,200],200)
   box(2210,0,500,560,250,140)
  }else if(code==='street_furniture.swing'){
   for(const x of [-1600,1600])for(const y of [-800,800])rod([x,y,0],[x,0,2400],80)
   rod([-1600,0,2400],[1600,0,2400],90)
   for(const x of [-750,750]){
    for(const u of [-210,210])rod([x+u,0,470],[x+u,0,2400],24)
    box(x,0,500,220,470,420)
   }
  }else if(code==='building.rooftop.antenna'){
   box(0,0,828,818,118)
   drum(64,2480,118)
   box(0,0,1980,80,2463,2383)
   for(let i=0;i<7;i++)rod([i*300-900,i*65-725,2463],[i*300-900,725-i*65,2463],43)
  }else if(code==='building.rooftop.tank'){
   drum(1025,2064)
   drum(485,h,2064)
  }else if(code==='street_furniture.bollard'){
   drum(142,72)
   drum(106,h,72)
  }else if(code==='utility.hydrant'){
   drum(210,h)
   box(0,0,w,188,627,440)
  }else if(code==='transit.bus_stop.display'){
   box(0,0,300,300,109)
   drum(81,1342,109)
   box(0,0,w,d,h,1342)
  }else if(code==='street_furniture.bike_rack'){
   for(const s of sides)box(0,s*320,2430,124,62)
   for(const x of [-939,-815,-354,-230,230,354,815,939])for(const [p,q] of [[[-322,65],[-322,668]],[[-322,668],[-28,787]],[[-28,787],[323,65]]])
    rod([x,...p],[x,...q],46)
  }else if(code==='vehicle.motorcycle'){
   for(const x of [-711,711]){
    const wheel=circle(12).map(([a,b])=>[x+240*a,0,273+240*b])
    wheel.forEach((p,i)=>rod(p,wheel[(i+1)%wheel.length],92))
   }
   box(-230,0,1080,374,800,270)
   box(-354,0,824,422,842,660)
   box(-554,0,437,368,1220,800)
   box(462,0,324,402,993,542)
   rod([714,0,270],[312,0,1027],76)
   for(const s of sides)rod([370,0,959],[274,s*348,1060],60)
  }else box(0,0,w,d,h)
 }
 function whole(p,code,o,w,d,h){
  shape(code,o,w,d,h)
  if(!p.sitePlan?.gate)return
  const {x,y}=p.sitePlan.gate
  box(x+900,y,8400,2320,4520,3800)
  box(x+3640,y,2100,1800,2770)
  for(const sign of sides)box(x+sign*1900,y,860,1350,3800)
 }
 // Project a sagging wire onto the plane between its two bases. A stock
 // rectangular footprint would leave a floating slab beside the poles.
 function cable(p,a,b,floor){
  if(solids){
   solids.place(p,[0,0,0],0,1)
   for(const [from,to] of M.wireSpans(a,b)){
    const mid=from.map((n,i)=>(n+to[i])/2-(i===2?M.wireSag:0))
    rod(from,mid,46);rod(mid,to,46)
   }
   return
  }
  const [vx,vy]=rot([dx,dy],view-45)
  ax=iso;ay=.5*ground;bx=-iso;by=.5*ground;X=Y=u=v=0
  const base=p=>floor??p.position[2]-(p.options.liftMm||0)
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
  const floor=level?.(p)
  if(p.raised){
   if(p.top>floor)mapBuilding(p.outline,p.top-floor,floor)
   continue
  }
  if(p.ground<5||p.mesh||p.code==='crossing.raised_deck'||p.code==='landscape.grass')continue
  if(p.solid){raised(p,floor);continue}
  const {code,position,options:o={}}=p
  if(p.shape?.kind==='road')continue
  if(p.shape?.kind==='building'){
   if(solids)solids.house(p,o.heightMm)
   else if(o.heightMm>(floor||0))mapBuilding(p.shape.points,o.heightMm-(floor||0),floor)
   continue
  }
  const host=o.mount&&hosts.get(o.mount.id)
  if(host&&code===M.wire){
   const other=hosts.get(o.mount.end)
   if(other)cable(p,host,other,floor)
   continue
  }
  const [w,d,h]=ATLAS.items[code]?.design?.dimensions||[]
  const tree=A.isTree(code),width=o.widthMm||w,depth=o.depthMm||d,height=tree?h:o.heightMm||h
  if(![width,depth,height].every(n=>Number.isFinite(n)&&n>0))continue
  const scale=tree?A.height(p,variant(p))/h:o.size||1
  const rotation=angle(p)
  if(solids){
   solids.place(p,terrain?[position[0],position[1],position[2]+AtlasTerrain.height(terrain,position)]:position,rotation,scale)
   whole(p,code,o,width,depth,height)
   continue
  }
  const [sx,sy]=rot([1,1],45-view-rotation)
  ax=iso*sy*scale;ay=sx*.5*scale*ground;bx=-iso*sx*scale;by=sy*.5*scale*ground
  ;[u,v]=rot([dx,dy],-rotation)
  const lift=floor!=null?position[2]-floor:host?position[2]-host.position[2]+(host.options.liftMm||0):
   p.owner&&p.owner!==p.instanceId?attachments[code]||0:o.liftMm||0
  cut=floor!=null?Math.max(0,-lift/scale):0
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
  whole(p,code,o,width,depth,height)
 }
 if(!paths.length)return {html:'',box:null}
 return {html:'<path d="'+paths.join('')+'"/>',box:[left,top,right-left,bottom-top]}
}
// Tells for the top of every raised lot what can throw a shadow on it, itself aside.
// Heights and extents are worked out once for all of them, and what is too far away
// even for a shadow down to the lowest top is not looked at again.
function near(list,dx,dy,variant=()=>0){
 const {AtlasAvenue:A,AtlasBuildings:B,AtlasBearing,ATLAS}=globalThis,rows=[]
 const lowest=Math.min(...list.map(p=>p.raised?p.top:Infinity))
 for(const p of list){
  if(!p.foot||p.ground<5&&!p.raised||p.art&&bare.has(p.art.kind))continue
  const [w=0,d=0,h=0]=ATLAS.items[p.code]?.design?.dimensions||[],o=p.options||{}
  const height=p.raised?p.top:(p.position[2]||0)+(p.shape?o.heightMm:o.buildingType?B.height(o):A.isTree(p.code)?A.height(p,variant(p)):o.heightMm||h)
  if(!(height>lowest))continue
  // A crown or a roof reaches further than the foot of its trunk or wall.
  const wide=p.raised||p.shape?0:Math.max(o.widthMm||w,o.depthMm||d)/2,[x,y,u,v]=range(p.raised?p.outline:p.foot.ring)
  const falls=rise=>[Math.min(x,x+dx*rise)-wide,Math.min(y,y+dy*rise)-wide,Math.max(u,u+dx*rise)+wide,Math.max(v,v+dy*rise)+wide]
  const [l,t,r,b]=falls(height-lowest)
  rows.push({p,height,falls,box:[l-1,t-1,r-l+2,b-t+2]})
 }
 const find=AtlasBearing.finder(rows)
 return top=>{
  const [l,t,r,b]=range(top.outline)
  return find([l,t,r-l,b-t]).map(i=>rows[i]).filter(({p,height,falls})=>{
   if(p===top||!(height>top.top))return false
   const [x,y,u,v]=falls(height-top.top)
   return x<r&&u>l&&y<b&&v>t
  }).map(q=>q.p)
 }
}
return {draw,near}
})()
