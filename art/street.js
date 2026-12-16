const {shade}=require('./pen')
const {signalReach}=require('../app/recipes')
const slab=(p,x,y,z,w,d,c,stroke=0)=>p.box(x,y,z,w,d,0,c,stroke)
function curb(p,h,t=h){
  const a=-600,b=600,d=150,Y=d*p.sy,X=p.sx>0?b:a,T=p.sx>0?t:h
  p.poly([[a,Y,0],[b,Y,0],[b,Y,t],[a,Y,h]],'curbFill',9,.78)
  p.poly([[X,-d,0],[X,d,0],[X,d,T],[X,-d,T]],'curbFill',9,.7)
  p.poly([[a,-d,h],[b,-d,t],[b,d,t],[a,d,h]],'curbFill',8)
  p.line([[a,98,h],[b,98,t]],'#f7f6ec',12)
}
function tactile(p,dot){
  p.box(-300,-300,0,600,600,23,'tactileFill',8)
  for(const i of [-150,150]){
    p.line([[i,-300,25],[i,300,25]],'#e19720',5)
    for(const j of [-150,150]){
      if(dot) for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++){
        const x=i+a*87,y=j+b*87
        p.poly(p.ring(x,y,30,31,10),'#c07e16',0)
        p.poly(p.ring(x,y,39,27,10),'#ffe57b',0)
      }
      else for(let k=-1;k<=1;k++)p.box(i+k*83-23,j-118,23,46,236,12,'#ffe58a',5)
    }
  }
  for(const k of [0]){p.line([[k,-300,24],[k,300,24]],'#c68f1d',7);p.line([[-300,k,24],[300,k,24]],'#c68f1d',7)}
}
function grate(p,x,y,w,d){
  p.box(x,y,0,w,d,28,'metalFill',10)
  slab(p,x+28,y+28,30,w-56,d-56,'#374850')
  for(let i=44;i<w-30;i+=63)p.box(x+i,y+28,31,23,d-56,9,'#a7b8b9',3)
  for(let j=93;j<d-40;j+=110)p.line([[x+30,y+j,44],[x+w-30,y+j,44]],'#b6c7c9',14)
}
function trunk(p){
  p.cyl(0,0,0,480,75,'#6d847a',15)
  p.cyl(0,0,77,392,10,'#b79a74',8)
  p.cyl(0,0,80,119,2640,'#996645',22)
  for(const a of [1,-1]){
    p.line([[0,0,1390],[a*400,a*100,2150],[a*560,0,3000]],'#795844',128)
    p.line([[0,0,1280],[0,a*500,2040],[0,a*600,2660]],'#996645',110)
  }
  // A faceted broadleaf crown, composed in screen order for each direction.
  const lobes=[[-530,-545,2860,960],[470,-580,2900,1040],[580,510,2680,840],[-600,480,2710,950],[40,0,3620,1180]]
  const depth=([x,y,z])=>x*p.sx+y*p.sy+z*1.7
  for(const [x,y,z,r] of lobes.sort((a,b)=>depth(a)-depth(b))){
    const r0=p.ring(x,y,z,r,8),r1=p.ring(x,y,z+r*.64,r*.68,8)
    for(let i=0;i<8;i++){
      const j=(i+1)%8
      if((r0[i][0]+r0[j][0]-2*x)*p.sx+(r0[i][1]+r0[j][1]-2*y)*p.sy<0) continue
      p.poly([r0[i],r0[j],[x,y,z-r*.74]],'vegetationFill',0,.62+i*.028)
      p.poly([r0[i],r0[j],r1[j],r1[i]],'vegetationFill',0,.8+(i%4)*.068)
    }
    p.poly(r1,'vegetationFill',0,1.1)
    for(let i=0;i<8;i++)p.poly([r1[i],r1[(i+1)%8],[x-60,y,z+.92*r]],'vegetationFill',0,1.07+i*.025)
  }
}
function person(p){
  function limb(points,c,w){p.line(points,'#293d51',w+18);p.line(points,c,w)}
  for(const side of [-p.sy,p.sy]){
    const x=side*278,y=side*81
    limb([[0,y,828],[side*198,y,446],[x,y,102]],'#405878',130)
    limb([[x-42,y,86],[x+91,y,86]],'#f9ebca',112)
  }
  p.cyl(0,0,787,179,486,'#e86b36',14)
  p.cyl(14,0,1273,97,106,'#ecb28c',11)
  p.cyl(23,0,1359,157,220,'#f6c49e',10)
  p.cyl(2,0,1532,174,91,'#403c46',15)
  p.box(-176,-114,1402,96,228,183,'#423d45',10)
  if(p.sx<0)p.box(-228,-134,834,120,268,341,'#367d86',10)
  const y=p.sy*181
  limb([[0,y,1200],[-p.sy*110,y,987],[-p.sy*238,y,833]],'#f68846',100)
  p.cyl(-p.sy*240,y,743,52,97,'#f8c8a5',10)
}
module.exports={
  'road.straight'(p){
    p.box(-3600,-3600,-160,7200,7200,160,'roadFill',0)
    for(const i of [-1,1]){
      slab(p,-3600,i*3300-45,2,7200,90,'laneMarking')
      slab(p,-3600,i*93-47,2,7200,94,'#ffc555')
    }
  },
  'sidewalk.paving'(p){
    p.box(-1500,-1500,0,3000,3000,150,'sidewalkFill',0)
    for(let i=-1500;i<1500;i+=500){
      p.line([[-1500,i,150],[1500,i,150]],'sharedSeam',10)
      for(let j=-1500+(i%1000===0?375:0);j<1500;j+=750)
        p.line([[j,i,150],[j,i+500,150]],'sharedSeam',10)
    }
  },
  'sidewalk.tactile.dot':p=>tactile(p,true),
  'sidewalk.tactile.line':p=>tactile(p,false),
  'curb.straight.high':p=>curb(p,150),
  'curb.straight.low':p=>curb(p,25),
  'curb.transition.left':p=>curb(p,150,25),
  'curb.transition.right':p=>curb(p,25,150),
  'curb.ramp'(p){
    let x=p.sx*900
    p.poly([[x,-750,0],[x,-750,150],[x,750,25],[x,750,0]],'curbFill',10)
    p.box(-900,p.sy*750,0,1800,0,p.sy>0?25:150,'curbFill',8)
    p.poly([[-900,-750,150],[900,-750,150],[900,750,25],[-900,750,25]],'#efeadb',12)
    for(let i=-600;i<=600;i+=300)p.line([[i,-750,150],[i,750,25]],'sharedSeam',9)
    for(let i=-600;i<750;i+=300)p.line([[-900,i,87.5-i/12],[900,i,87.5-i/12]],'sharedSeam',9)
  },
  'crossing.zebra'(p){
    for(let j=0;j<9;j++)slab(p,-1500,-3400+j*800,5,3000,400,'laneMarking',6)
  },
  'traffic_control.marking.stop_line':p=>slab(p,-1500,-150,5,3000,300,'laneMarking',8),
  'drainage.trench'(p){for(let i=-900;i<900;i+=300)grate(p,i,-150,298,300)},
  'drainage.inlet':p=>grate(p,-385,-240,770,480),
  'drainage.manhole'(p){
    p.cyl(0,0,0,362,17,'metalFill',11)
    for(const r of [310,268,230,132])p.poly(p.ring(0,0,19,r,32),'#637681',10)
    for(let k=0;k<16;k++){
      const a=k*Math.PI/8
      p.line([135,221].map(r=>[Math.cos(a)*r,Math.sin(a)*r,20]),'#a4b1b1',18)
    }
    p.poly(p.ring(0,0,21,87),'metalFill',8)
  },
  'traffic_control.signal.pole'(p){
    const steel='#465865',cap='#687b85'
    p.cyl(0,0,0,186,66,steel,9)
    for(let i=0;i<4;i++)p.cyl(0,0,66+i*57,175-i*17,57,steel,5)
    p.cyl(0,0,294,105,3988,steel,11)
    p.cyl(0,0,4282,115,40,cap,8)
    for(const z of [840,1680])p.cyl(0,0,z,111,41,cap,5)
    for(const z of [2900,3820]){
      p.cyl(0,0,z-48,120,96,cap,6)
      p.box(96,-30,z-20,signalReach-66,60,40,steel,6)
    }
  },
  'traffic_control.signal.head'(p){
    // Viewed from +Y. Only the lower walking figure is illuminated.
    // Keep the unlit upright figure visible behind the upper visor.
    const caseColor='#273743',visor='#21303a'
    for(const z of [220,660]){
      const hood=()=>{
        const edge=211*p.sx
        // At this projection an overlong hood would hide the figure's head.
        p.poly([[edge,96,z+62],[edge,145,z+176],[edge,145,z+204],[edge,96,z+204]],visor,6)
        p.box(-211,96,z+198,422,49,16,caseColor,7)
      }
      if(p.sy<0)hood()
      p.box(-222,-138,z-220,444,234,440,caseColor,10)
      if(p.sy<0){
        p.box(-166,-152,z-165,332,14,330,'#435866',5)
        p.box(-42,-180,z-178,84,28,356,'metalFill',5)
        continue
      }
      const face=(points,c,w=0)=>p.poly(points.map(([x,v])=>[x,98,z+v]),c,w)
      const circle=(x,v,r,c)=>face(p.ring(x,v,0,r,20),c)
      face([[-199,-198],[199,-198],[199,198],[-199,198]],'#101c25',6)
      circle(0,0,181,'#15242d')
      if(z>440){
        const off='#38444d'
        circle(0,112,28,off)
        face([[-31,73],[31,73],[54,57],[64,-32],[44,-36],[30,33],[32,-135],
          [6,-135],[0,-42],[-6,-135],[-32,-135],[-30,33],[-44,-36],[-64,-32],[-54,57]],off)
      }else{
        const walk='#36f3bd'
        circle(16,107,30,walk)
        face([[-18,65],[30,65],[51,21],[98,-3],[87,-28],[31,-8],[16,18],[12,-21],
          [69,-103],[90,-106],[90,-135],[52,-135],[-8,-61],[-65,-135],[-100,-135],
          [-100,-109],[-84,-105],[-37,-13],[-32,26],[-68,-5],[-102,-7],[-106,15],[-79,21]],walk)
      }
      hood()
    }
  },
  'street_furniture.bollard'(p){
    p.cyl(0,0,0,142,72,'metalFill',11)
    p.cyl(0,0,72,102,818,'#2f4754',10)
    for(const z of [600,741])p.cyl(0,0,z,106,74,'#ffbd37',6)
    p.cyl(0,0,874,105,38,'metalFill',8)
  },
  'street_furniture.streetlight'(p){
    p.cyl(0,0,0,194,366,'#3f5967',20)
    p.cyl(0,0,366,82,4800,'#66808a',22)
    p.line([[0,0,4900],[0,290,5280],[0,1280,5590]],'#354f60',136)
    p.box(-192,1030,5450,384,826,89,'#ffe8a3',13)
    p.box(-202,1020,5539,404,846,102,'metalFill',19)
  },
  'utility.pole'(p){
    p.cyl(0,0,0,159,6350,'#c2bba8',12)
    for(const z of [972,1222,1472])p.cyl(0,0,z,165,82,'#e7a633',9)
    for(const z of [4880,6000]){
      p.box(-925,-61,z,1850,122,115,'#6f7775',12)
      for(const x of [-760,-405,405,760])p.cyl(x,0,z+110,66,176,'#a6c2c0',7)
    }
    if(p.sx>0)p.box(160,-205,3150,318,410,575,'#b4c5c2',18)
  },
  'landscape.tree': trunk,
  'people.walking':person
}
