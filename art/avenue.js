// Street planting, in millimetres. Branch junctions and groups of leaves
// have fixed positions in space. Reproject their contours for each view.
'use strict'
const tau=2*Math.PI,leaf='vegetationFill',bark='#90654b'
const depth=(p,[x,y,z])=>x*p.dx+y*p.dy+z*.84/p.runPerRise
const ordered=(p,rows)=>rows.slice().sort((a,b)=>depth(p,a)-depth(p,b))
const blend=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t)
// Branch thickness and foliage contours are specified in the image plane.
// Undo the projected vertical scale only for these local stroke offsets.
const point=(p,[x,y,z],u,v)=>[x+p.dy*u/Math.sqrt(3),y-p.dx*u/Math.sqrt(3),z-v/p.lift]
const panel=(p,centre,points)=>points.map(([u,v])=>point(p,centre,u,v))
const shift=(a,t,z)=>[a[0]*t,a[1]*t,z]

// Taper both sides along the projected branch centreline. The lighter face
// and the occasional bark marks sit strictly between those two edges.
function wood(p,nodes,c=bark,weight=13){
 const edges=nodes.map((a,i)=>{
  const [x,y,z]=nodes[i-1]||a,[X,Y,Z]=nodes[i+1]||a
  const u=.8660254*((X-x)*p.dy-(Y-y)*p.dx)
  const v=.5*((X-x)*p.dx+(Y-y)*p.dy)*p.groundScale-(Z-z)*p.lift
  const k=a[3]/(2*Math.hypot(u,v)||1)
  return [point(p,a,v*k,-u*k),point(p,a,-v*k,u*k)]
 })
 const edge=t=>edges.map(([a,b])=>blend(a,b,t))
 p.poly([...edge(0),...edge(1).reverse()],c,weight,.78)
 p.poly([...edge(.04),...edge(.52).reverse()],c,0)
 if(nodes[0][3]>300){
  p.line(edge(.28).slice(0,3),'#573e35',12)
  p.line(edge(.77).slice(1,4),'#5e4439',9)
 }
}

function pit(p,size,steel=false){
 const h=steel?45:95,d=size/2,r=d-(steel?64:130)
 p.box(-d,-d,0,size,size,h,'curbFill',14)
 p.box(-r,-r,h,2*r,2*r,0,steel?'#667d78':'#94765b',12)
 for(let j=0;j<4;j++){
  const a=j*tau/4
  const at=(x,y)=>[x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a),h]
  p.line([at(d,d),at(r,r)],'innerStroke',10)
  if(steel){
   p.line([at(r,r),at(180,180)],'#334c49',16)
   for(let i=-3;i<=3;i++){
    const x=i*168
    p.line([at(x,Math.max(310,Math.abs(x)+86)),at(x,r-57)],'#253f41',34)
   }
  }else{
   p.line([at(0,r),at(0,d)],'innerStroke',11)
   for(let i=0;i<3;i++){
    const x=(i-1)*r*.5,y=r*(i===1?.62:.78)
    p.line([at(x-54,y+26),at(x-5,y-24),at(x+60,y+18)],'#674e3c',11)
   }
  }
 }
 if(steel){
  p.poly(p.ring(0,0,h,265,24),'#90a6a0',12)
  p.poly(p.ring(0,0,h,208,24),'#69503c',12)
 }
}

// A row specifies [x,y,z,horizontal radius,vertical radius,light].
// Alternate round, fluted and jagged outlines to keep each species readable
// in monochrome. All variation is deterministic, including on repeated tiles.
function cluster(p,row,kind,i){
 const [x,y,z,w,h,f]=row
 const fan=kind==='fan',pink=kind==='bloom',plane=kind==='plane',hedge=kind==='hedge'
 const c=fan?'#fab436':pink?'#f3b7c8':leaf
 const count=hedge?8:fan?15:pink?15:plane?13:12
 const seed=2.7*i+p.view*.031,skew=.14*Math.cos(seed)
 const at=(a,b)=>point(p,row,w*a,h*(b+skew*a))
 const outline=[]
 const steps=fan||plane?3:4
 const tooth=fan?[.85,1,.94]:plane?[.86,.99,.91]:[.88,.97,1,.96]
 for(let k=0;k<count*steps;k++){
  const a=tau*k/(count*steps),s=Math.sin(a),u=Math.cos(a)
  const r=tooth[k%steps]*(1+.077*Math.sin(3*a+seed)+.054*Math.cos(5*a-seed))
  const X=u*r*(fan?1-.37*s:1)
  const Y=hedge?Math.sign(s)*Math.abs(s)**.7*r:s*r
  outline.push(at(X,Y))
 }
 p.poly(outline,c,hedge?10:14,f*.795)
 // Upper highlights echo the contour, without adding a second heavy edge.
 const top=outline.slice(Math.ceil(outline.length*.54),Math.floor(outline.length*.98))
 const patch=[at(.57,.01),at(.38,-.08),at(.12,.13),at(-.10,-.01),at(-.24,.17),at(-.52,.15),at(-.64,.05)]
 p.poly([...top,...patch],c,0,f*1.024)
 if(!hedge){
  const hi=outline.slice(Math.ceil(outline.length*.60),Math.floor(outline.length*.84))
  p.poly([...hi,at(.20,-.46),at(-.02,-.57),at(-.19,-.35),at(-.41,-.42)],c,0,f*1.164)
 }
 if(pink){
  const u=.1*Math.sin(seed)
  for(const [a,b,r] of [[-.24+u,.13,93],[.21,-.18+u,75],[.44,-.03+u,52]]){
   const centre=at(a,b)
   const flower=Array.from({length:15},(_,k)=>{
    const t=k*tau/15+seed,l=r*(k%3===0?.47:1)
    return point(p,centre,l*Math.cos(t),l*Math.sin(t))
   })
   p.poly(flower,'#fff6ed',8)
   if(r>60)p.poly(panel(p,centre,[[-22,0],[0,-22],[22,0],[0,22]]),'#d66672',0)
  }
 }else if(fan){
  for(const a of [-.43,0,.43])p.line([at(a*.32,.52),at(a*.68,.26),at(a,.11-Math.abs(a)*.2)],'#c6862a',10)
 }else{
  const a=.24*Math.sin(seed),b=.12*Math.cos(seed)
  p.line([at(a-.24,b+.22),at(a-.12,b+.28),at(a,b+.17),at(a+.10,b+.20),at(a+.22,b+.09)],'#437f59',hedge?8:12)
  if(!hedge){
   p.line([at(-.44,b-.27),at(-.37,b-.38),at(-.21,b-.36),at(-.12,b-.49)],'#c4e29e',11)
   p.line([at(.29,-.08),at(.41,-.22),at(.51,-.17)],'#c4e29e',10)
  }
 }
}
function crown(p,rows,kind){
 const indexed=rows.map((row,i)=>[...row,i])
 for(const row of ordered(p,indexed))cluster(p,row,kind,row[6])
}

// A round street tree on a clear trunk, without a species of its own.
function broadleaf(p){
 pit(p,1400,true)
 const low=[[-860,-300,2820,740,610,.92],[180,-860,2740,720,590,.88],[860,-120,2880,740,620,.95],[560,740,2770,730,590,.9],[-560,750,2820,760,620,.96]]
 for(const a of ordered(p,low)){
  const [x,y]=a
  wood(p,[[0,0,1380,120],[...shift(a,.42,1960),88],[...shift(a,.86,2420),58],[...a.slice(0,3),30]],bark,10)
  wood(p,[[...shift(a,.5,2040),56],[x*.6-y*.3,y*.6+x*.3,2560,34],[x*.56-y*.38,y*.56+x*.38,2920,16]],bark,8)
 }
 wood(p,[[0,0,45,330],[-10,5,190,236],[22,-12,760,192],[-6,10,1420,168],[-30,20,2300,112],[-20,0,3600,44]],bark,12)
 cluster(p,[0,0,3050,1060,860,.78],'elm',11)
 crown(p,[...low,[-470,-420,3520,810,640,1.02],[520,-240,3600,780,630,1.05],[60,520,3530,820,640,1],[-40,-20,4090,780,590,1.12]],'elm')
}

// Forked vase-shaped zelkova with a wide tier of spreading scaffold limbs.
function zelkova(p){
 pit(p,1800)
 const low=[[-2090,-800,4600,1570,910,.96],[160,-2030,4420,1420,940,.92],
  [2210,-420,4750,1510,985,.99],[1250,1570,4570,1320,875,.88],[-1250,1620,4620,1590,1010,.98]]
 for(const a of ordered(p,low)){
  wood(p,[[20,10,1640,278],[...shift(a,.29,2480),211],[...shift(a,.72,3140),142],[...a.slice(0,3),77]])
  const [x,y]=a
  wood(p,[[...shift(a,.56,2900),115],[x*.67-y*.23,y*.67+x*.23,3640,77],[x*.74-y*.30,y*.74+x*.30,4520,30]])
 }
 wood(p,[[0,0,95,770],[-28,3,288,575],[50,-22,987,444],[15,31,1700,455],[-60,70,2220,328],[-148,140,4320,97]])
 cluster(p,[0,0,4560,2310,1490,.76],'elm',19)
 crown(p,[...low,[-1110,-770,5440,1930,1210,1.03],[1240,-340,5680,1680,1090,1.06],
  [85,1170,5440,1700,1130,1.01],[-220,20,6090,1780,1110,1.11]],'elm')
}

function ginkgo(p){
 pit(p,1600,true)
 const rows=[[-1380,-320,4180,850,1130,.98],[-120,1240,4290,875,1170,1.04],
  [1230,470,4190,900,1150,.94],[660,-1150,4420,940,1160,.99],
  [-790,-700,5120,1050,1350,1.04],[640,670,5340,995,1260,1.02],
  [320,-420,5940,960,1220,1.09],[-140,160,6260,1020,1340,1.12]]
 for(const a of ordered(p,rows.slice(0,4))){
  wood(p,[[0,0,1950,145],[...shift(a,.50,2670),106],[...a.slice(0,3),58]],'#916a42')
 }
 wood(p,[[0,0,45,370],[12,0,290,292],[0,7,1510,236],[0,-15,2440,193],[40,10,4160,128],[0,0,6280,50]],'#96724c')
 cluster(p,[0,0,4450,1410,1760,.89],'fan',23)
 crown(p,rows,'fan')
}

function plane(p){
 pit(p,1800)
 const ends=[[-1510,-850,3350],[460,-1580,3420],[1680,-40,3710],[670,1480,3460],[-1370,1240,3580]]
 const foliage=[]
 for(const [i,a] of ordered(p,ends).entries()){
  const [x,y,z]=a
  wood(p,[[0,0,1970,323],[...shift(a,.25,2420),277],[...shift(a,.82,z-310),220],[x,y,z,264]],'#a09b75')
  for(const s of [-1,1]){
   const tip=[x*1.09+s*y*.24,y*1.09-s*x*.24,z+1390]
   wood(p,[[x,y,z,98],[x*1.08+s*y*.17,y*1.08-s*x*.17,z+510,68],[...tip,36]],'#8b7a56')
  }
  p.poly(panel(p,a,[[-181,-76],[-155,-138],[-40,-207],[105,-171],[184,-51],[141,91],[34,162],[-129,118]]),'#b7aa84',12)
  p.poly(panel(p,a,[[-91,-114],[-12,-152],[77,-128],[90,-75],[30,-24],[-45,-47]]),'#ead9b9',9)
  foliage.push([x*1.16,y*1.16,z+1420,1170,1030,.84+i*.03])
 }
 wood(p,[[0,0,95,650],[-40,20,370,513],[0,0,1290,402],[25,-15,2130,444],[14,20,2760,292],[70,120,5320,74]],'#b9ae8f')
 for(const [i,[u,z,w,h]] of [[-103,438,79,157],[63,825,101,180],[-64,1267,81,214],[98,1660,73,135],[-47,1994,105,182]].entries()){
  const patch=[[0,-1],[.84,-.63],[.76,-.21],[.42,-.06],[1,.43],[.64,1],[-.41,.83],[-.75,.45],[-.42,.17],[-1,-.44]]
  p.poly(panel(p,[0,0,z],patch.map(([x,y])=>[u+w*x,h*y])),i%2?'#807b59':'#e6dfbb',6)
 }
 crown(p,[...foliage,[-440,70,5560,1300,1140,1.06],[840,-430,5730,1100,900,1.11]],'plane')
}

function cherry(p){
 pit(p,1500)
 const low=[[1540,600,3140,1230,765,1.05],[-340,1530,3110,1230,721,1.08],
  [-1690,280,3110,1160,790,1.04],[-820,-1320,2980,1220,640,.97],[980,-1280,3190,1300,745,1.03]]
 for(const a of ordered(p,low)){
  const [x,y,z]=a
  wood(p,[[-47,0,1110,180],[...shift(a,.32,1770),142],[...shift(a,.82,2470),94],[x,y,z,43]],'#6d4843')
  wood(p,[[...shift(a,.60,2160),81],[x*.78-y*.21,y*.78+x*.21,z-410,58],[x*.87-y*.25,y*.87+x*.25,z,25]],'#6d4843')
 }
 wood(p,[[0,0,95,435],[93,-5,394,334],[-72,15,1140,268],[-96,22,1580,197],[90,114,2740,122],[185,93,3810,82]],'#76504a')
 cluster(p,[0,0,3070,1890,962,.96],'bloom',38)
 crown(p,[...low,[-910,-240,3850,1330,835,1.13],[910,200,3610,1310,852,1.10],
  [120,-80,4160,1510,840,1.15]],'bloom')
}

function sapling(p){
 pit(p,1600,true)
 // Offset the four wooden braces from the sight lines of all four cameras.
 const posts=ordered(p,Array.from({length:4},(_,i)=>{
  const a=tau*(i/4+1/16)
  return [688*Math.cos(a),688*Math.sin(a),45]
 }))
 function brace(a){
  wood(p,[[...a,93],[...shift(a,.13,1550),88]],'#c49258',13)
  wood(p,[[...a,109],[...shift(a,.91,190),106]],'#7a6448',9)
 }
 posts.slice(0,2).forEach(brace)
 wood(p,[[0,0,45,136],[7,3,815,114],[0,0,1630,102],[-16,34,2460,74],[20,-19,3740,43]])
 posts.slice(2).forEach(brace)
 for(const z of [1285,1400]){
  const r=905-z*.536
  const band=panel(p,[0,0,z],[[-r,-44],[-r*.54,2],[0,24],[r*.54,2],[r,-44]])
  p.poly([...band,...band.slice().reverse().map(([x,y,z])=>[x,y,z+49])],'#604431',11)
 }
 p.line(panel(p,[0,0,1360],[[-111,47],[-44,-68],[11,49],[88,-60]]),'#d6b679',20)
 const low=[[-520,-170,2560,560,500,.93],[400,-400,2500,540,480,.9],[470,380,2580,560,500,.96],[-300,520,2520,550,480,.94]]
 for(const a of ordered(p,low)){
  wood(p,[[0,0,1760,72],[...shift(a,.62,2150),52],[...a.slice(0,3),27]],bark,9)
 }
 cluster(p,[0,0,2760,640,640,.8],'young',5)
 crown(p,[...low,[-250,230,3080,600,540,1.02],[250,-160,3150,610,540,1.05],[20,40,3580,560,520,1.12]],'young')
}

function greenStrip(p){
 const d=900,length=6000,side=p.sy*d
 p.box(-3000,-d,0,length,2*d,346,'#bdbcb3',15)
 p.box(-3000,-d,346,length,2*d,104,'#dedcd1',13)
 p.box(-3000,-d+125,450,length,2*d-250,0,'#6b583f',9)
 for(let x=-2000;x<3000;x+=1000){
  p.line([[x,side,0],[x,side,450],[x,side-p.sy*125,450]],'innerStroke',14)
 }
 const shrubs=[]
 for(let i=0;i<8;i++)for(const s of [-1,1]){
  const r=(i+(s>0?1:0))%3
  shrubs.push([-2560+i*728+s*33,s*337,743+r*53,546+r*27,415+r*43,.64+r*.16])
 }
 const sorted=ordered(p,shrubs)
 crown(p,sorted.slice(0,8),'hedge')
 const low=[[-1410,-320,4530,1300,1040,.84],[-560,1150,4480,1230,945,.92],
  [1290,670,4260,1280,1080,.9],[980,-1070,4620,1260,1190,.98]]
 for(const a of ordered(p,low))wood(p,[[0,0,2290,200],[...shift(a,.64,3280),138],[...a.slice(0,3),61]])
 wood(p,[[0,0,450,452],[-25,35,950,380],[28,0,2120,319],[14,55,3030,267],[-34,12,5420,89]])
 crown(p,sorted.slice(8),'hedge')
 crown(p,[...low,[-730,-470,5610,1440,1290,1.02],[740,480,5600,1400,1320,1.04],
  [80,-60,6120,1450,1180,1.11]],'elm')
}

module.exports={'landscape.tree':broadleaf,'landscape.zelkova':zelkova,'landscape.ginkgo':ginkgo,'landscape.plane':plane,
 'landscape.cherry':cherry,'landscape.sapling':sapling,'landscape.green_strip':greenStrip}
