'use strict'
// Original geometry in mm. Paving meets the z=0 carriageway at the foot of the kerb.
const {PI, cos, sin} = Math
const samples = (n, fn) => Array.from({length:n+1}, (_,i) => fn(i/n))
const flat = (p, xy, z, c, w=0, f=1, alpha=1) =>
  p.poly(xy.map(([x,y]) => [x,y,typeof z==='function'?z(x,y):z]),c,w,f,alpha)
const rect = (p,x,y,z,w,d,c) => p.box(x,y,z,w,d,0,c,0)
const line = (p,xy,z,c,w) => p.line(xy.map(([x,y])=>[x,y,z]),c,w)
const sides = [-1,1]
const close = v => [...v,v[0]]

// Draw only the visible walls of a counterclockwise footprint, then cap it.
function solid(p, xy, bottom, top, color, stroke=8){
  const z = (x,y) => typeof top==='function'?top(x,y):top
  xy.forEach(([x,y],i)=>{
    const [u,v]=xy[(i+1)%xy.length]
    if((v-y)*p.dx-(u-x)*p.dy>0)
      p.poly([[x,y,bottom],[u,v,bottom],[u,v,z(u,v)],[x,y,z(x,y)]],color,0,.76+.1*Math.abs(v-y)/Math.hypot(v-y,u-x))
  })
  flat(p,xy,top,color,stroke)
}

// Extrude a varying section across x. Draw the far slope first at each camera angle.
function channel(p,w,profile,color,stroke=8){
  const x=w/2*p.sx
  const points=p.sy>0?profile:profile.slice().reverse()
  for(let i=1;i<points.length;i++){
    const [a,h]=points[i-1],[b,t]=points[i]
    const f=(b===a?.73:h===t?1:t>h?.84:.94)
    p.poly([[-x,a,h],[x,a,h],[x,b,t],[-x,b,t]],color,stroke,f)
  }
  const [lo,lz]=profile[0],[hi,hz]=profile[profile.length-1]
  const y=p.sy>0?hi:lo,z=p.sy>0?hz:lz
  p.poly([[-x,y,0],[x,y,0],[x,y,z],[-x,y,z]],color,stroke,.84)
  p.poly([[x,lo,0],...profile.map(([Y,Z])=>[x,Y,Z]),[x,hi,0]],color,stroke,.71)
}

function quarter(p, radius, half, road, inside=false){
  const end=radius+half
  const arc=r=>samples(36,t=>[cos(t*PI/2)*r-end/2,sin(t*PI/2)*r-end/2])
  const band=(lo,hi)=>[...arc(hi),...arc(lo).reverse()]
  if(road){
    solid(p,band(radius-half,end),-160,0,'roadFill',0)
    for(const s of sides){
      flat(p,band(radius+s*3300-45,radius+s*3300+45),2,'laneMarking')
      flat(p,band(radius+s*93-47,radius+s*93+47),2,'#ffc555')
    }
    return
  }
  const low=radius-half, lip=inside?low:end, sign=inside?1:-1
  const rise=(x,y)=>Math.min(150,120+Math.abs(Math.hypot(x+end/2,y+end/2)-lip)*.75)
  const ring=[...arc(end),...arc(low).reverse()]
  solid(p,ring,0,rise,'curbFill',6)
  flat(p,[...arc(lip),...arc(lip+sign*40).reverse()],rise,'curbFill',0,.87)
  line(p,arc(lip+sign*46),150,'#fff8e8',11)
  line(p,arc(lip+sign*265),150,'sharedSeam',8)
  for(const i of [9,18,27]){
    const cut=[lip,lip+sign*40,lip+sign*300].map(r=>arc(r)[i])
    p.line(cut.map(([x,y])=>[x,y,rise(x,y)]),'innerStroke',8)
  }
}

function alley(p){
  const {widthMm:w,depthMm:d}=p.size,x0=-w/2,side=d/2-360
  p.box(x0,-d/2,-120,w,d,120,'roadFill',0)
  for(const s of sides){
    rect(p,x0,s*(d/2-180)-180,1,w,360,'#939d9f')
    for(let x=x0;x<w/2;x+=600)
      line(p,[[x,s*side],[x,s*d/2]],2,'#727e88',12)
    for(let x=x0+140;x+630<=w/2;x+=1000)
      rect(p,x,s*(d/2-480)-37,3,630,74,'#f3c96b')
  }
  // Faded red runner with cream diamond insets along one edge.
  const runner=-d/2+600
  if(d>=3000){
    rect(p,x0,runner,1,w,475,'#b56f61')
    for(let x=x0+300;x+155<=w/2;x+=600)
      flat(p,[[x-155,runner+237],[x,runner+90],[x+155,runner+237],[x,runner+384]],3,'#e6b38d')
  }
  const middle=d>=3000?d/2-1440:0
  for(let at=x0+940;at+545<=w/2;at+=2900)for(const offset of [0,290])
    line(p,[[at+offset,middle-330],[at+offset+255,middle],[at+offset,middle+330]],3,'#e9e2cd',76)
}

function busLane(p){
  p.box(-3600,-1600,-160,7200,3200,160,'roadFill',0)
  rect(p,-3600,-1360,1,7200,2720,'#b85450')
  for(const s of sides){
    rect(p,-3600,s*1440-56,2,7200,112,'#4faff8')
    rect(p,-3600,s*1310-20,2,7200,40,'laneMarking')
  }
  // Road paint in local coordinates. The windscreen faces the direction of travel.
  const stamp = (x,y,w,d,c='laneMarking')=>rect(p,x,y,4,w,d,c)
  flat(p,[[-2020,-680],[-670,-680],[-530,-515],[-530,515],[-670,680],[-2020,680]],3,'laneMarking')
  stamp(-1460,-545,650,1090,'#b85450')
  for(const s of sides){
    stamp(-2200,s*430-90,210,180)
    stamp(-1250,s*763-64,258,128)
    p.poly(p.ring(-1730,s*435,5,101,14),'#b85450',0)
  }
  flat(p,[[600,-115],[1650,-115],[1650,-445],[2580,0],[1650,445],[1650,115],[600,115]],4,'laneMarking')
}

function bikeLane(p){
  p.box(-2400,-900,-100,4800,1800,100,'roadFill',0)
  rect(p,-2400,-805,1,4800,1610,'#408d7c')
  for(const s of sides)rect(p,-2400,s*810-35,2,4800,70,'laneMarking')
  for(const x of [-1230,20])line(p,close(p.ring(x,182,3,322,24)),3,'laneMarking',65)
  line(p,[[-1230,182],[-855,-235],[-604,182],[-1230,182]],4,'laneMarking',66)
  line(p,[[-938,-394],[-855,-235],[-182,-235],[-604,182]],4,'laneMarking',66)
  line(p,[[-1100,-394],[-772,-394]],4,'laneMarking',85)
  line(p,[[20,182],[-258,-437],[-68,-437]],4,'laneMarking',70)
  for(const x of [1040,1415])line(p,[[x,-360],[x+310,0],[x,360]],4,'laneMarking',105)
}

const capsule=r=>[...samples(18,t=>[1200+r*sin(t*PI),-r*cos(t*PI)]),
                   ...samples(18,t=>[-1200-r*sin(t*PI),r*cos(t*PI)])]
function island(p){
  solid(p,capsule(900),0,150,'sidewalkFill')
  line(p,close(capsule(810)),150,'#bd876c',52)
  line(p,close(capsule(750)),150,'sharedSeam',13)
  for(let y=-450;y<=450;y+=300){
    const x=1200+Math.sqrt(750**2-y*y)
    line(p,[[-x,y],[x,y]],150,'sharedSeam',12)
  }
  for(let i=0;i<5;i++)for(let x=-1500+(i%2)*300;x<=1500;x+=600){
    const dy=Math.sqrt(750**2-Math.max(0,Math.abs(x)-1200)**2)
    line(p,[[x,Math.max(-dy,-750+i*300)],[x,Math.min(dy,-450+i*300)]],150,'sharedSeam',11)
  }
}
function islandRim(p){
  const inner=capsule(900),outer=capsule(1100),lip=capsule(1050)
  for(const [ring,height,sign] of [[inner,150,-1],[outer,90,1]]){
    ring.forEach(([x,y],i)=>{
      const [u,v]=ring[(i+1)%ring.length]
      if(sign*((v-y)*p.dx-(u-x)*p.dy)>0)
        p.poly([[x,y,0],[u,v,0],[u,v,height],[x,y,height]],'curbFill',0,sign>0?.76:.63)
    })
  }
  for(let i=0;i<inner.length;i++){
    const j=(i+1)%inner.length
    flat(p,[inner[i],inner[j],lip[j],lip[i]],150,'curbFill')
    p.poly([[...lip[i],150],[...lip[j],150],[...outer[j],90],[...outer[i],90]],'curbFill',0,.86)
    if(i%19%3===0)p.line([[...inner[i],150],[...lip[i],150],[...outer[i],90]],'innerStroke',8)
  }
  line(p,close(inner),150,'innerStroke',8)
  line(p,close(lip),150,'#fff8e3',12)
  line(p,close(outer),90,'innerStroke',8)
  for(const s of sides)for(const x of [-600,0,600])
    p.line([[x,s*900,150],[x,s*1050,150],[x,s*1100,90]],'innerStroke',8)
}

function border(p){
  p.box(-1200,-240,0,2400,480,138,'curbFill',8)
  for(let i=0;i<6;i++)for(const j of [0,1]){
    const x=-1200+400*i,y=-240+240*j
    rect(p,x+4,y+4,150,392,232,j?['#8d9da3','#7e9196'][i%2]:'sidewalkFill')
    line(p,[[x+20,y+210],[x+20,y+23],[x+376,y+23]],150,'#ecede3',6)
  }
}

function corner(p){
  solid(p,[[-900,-900],[900,-900],[900,0],[0,900],[-900,900]],0,150,'sidewalkFill')
  for(let n=-600;n<900;n+=300){
    const end=Math.min(900,-n)
    line(p,[[n,-900],[n,end]],150,'sharedSeam',11)
    line(p,[[-900,n],[end,n]],150,'sharedSeam',11)
  }
  flat(p,[[-156,900],[900,-156],[900,0],[0,900]],150,'#a08373',7)
  for(let k=1;k<=3;k++){
    const x=k*225
    line(p,[[x,900-x],[x-78,822-x]],150,'#f2deba',9)
  }
}

function driveway(p){
  const height=(_,y)=>150-(y+1350)*.04
  solid(p,[[-1800,-1350],[1800,-1350],[1800,1350],[-1800,1350]],0,height,'sidewalkFill')
  for(let j=0;j<9;j++)for(let x=-1800-(j%2)*300;x<1800;x+=600){
    const a=Math.max(x,-1800)+7,b=Math.min(x+600,1800)-7,y=-1344+300*j
    const band=Math.abs((a+b)/2)
    const c=band>=600&&band<1250?'#ae705d':'#d69777'
    flat(p,[[a,y],[b,y],[b,y+288],[a,y+288]],height,c,0,.96+.04*(j%2))
  }
  for(const x of [-1650,1650]){
    p.line([-1350,1350].map(y=>[x,y,height(x,y)]),'#f4ce9c',76)
  }
}
function kerbEnd(p){
  const cap=r=>[[-450,-r],...samples(16,t=>[300+r*sin(t*PI),-r*cos(t*PI)]),[-450,r]]
  solid(p,cap(150),0,150,'curbFill',8)
  line(p,cap(113),150,'#fbf6e2',14)
  for(const x of [0,55,110])line(p,[[x,-88],[x,88]],150,'sharedSeam',9)
}
function carKerb(p){
  channel(p,1200,[[-225,120],[-125,120],[190,32],[225,32]],'curbFill')
  for(let y=-80;y<180;y+=42)
    line(p,[[-560,y],[560,y]],120-(y+125)*88/315,'#77888a',9)
  line(p,[[-600,-150],[600,-150]],120,'#fffaeb',11)
}

function raisedDeck(p){
  const height=x=>Math.min(150,150-(Math.abs(x)-1500)*.12)
  solid(p,[[-2700,-3600],[-1500,-3600],[1500,-3600],[2700,-3600],
    [2700,3600],[1500,3600],[-1500,3600],[-2700,3600]],0,height,'roadFill')
  for(const s of sides){
    flat(p,[[s*1500,-3600],[s*2700,-3600],[s*2700,3600],[s*1500,3600]],height,'#bc7551')
    for(let y=-3150;y<3600;y+=900)
      flat(p,[[s*2510,y-315],[s*1710,y],[s*2510,y+315]],height,'laneMarking')
    line(p,[[s*1500,-3600],[s*1500,3600]],150,'#ffbe49',74)
    line(p,[[-1500,s*3370],[1500,s*3370]],150,'laneMarking',84)
  }
}

function gutter(p){
  const section=[[-300,240],[-230,240],[-205,215],[-205,115],[-160,60],
                 [160,60],[205,115],[205,215],[230,240],[300,240]]
  channel(p,1500,section,'curbFill',5)
  for(const s of sides)line(p,[[-750,s*260],[750,s*260]],240,'#ebeee7',12)
  for(const x of [-480,480]){
    line(p,[[x,-300],[x,-230]],240,'sharedSeam',8)
    line(p,[[x,230],[x,300]],240,'sharedSeam',8)
  }
}
function grate(p){
  // The grid is open: the scene below shows through between the bars.
  for(const y of [-190,-70,50,170])
    p.box(-424,y,14,848,18,25,'#677e84',3)
  for(let i=-7*p.sx;i!==8*p.sx;i+=p.sx)
    p.box(i*55-8,-201,3,16,402,47,'metalFill',2)
  for(const s of [-p.sx,p.sx])p.box(437*s-13,-201,0,26,402,50,'metalFill',4)
  for(const s of [-p.sy,p.sy])p.box(-450,s*213-12,0,900,24,50,'metalFill',4)
  for(const s of sides)for(const t of sides)
    p.poly(p.ring(s*438,t*213,50,6,8),'#344654',1)
}
function basin(p){
  // Interior recessed seat and visible faces of the cast concrete well.
  p.box(-475,-375,0,950,750,520,'#aebaba',9)
  p.box(-475,-375,520,950,750,110,'curbFill',9)
  rect(p,-385,-285,630,770,570,'shadowFill')
  const x=-385*p.sx,y=-285*p.sy
  const shelf=(a,b)=>[a-p.sx*70,b-p.sy*70,560]
  p.poly([[x,y,630],[-x,y,630],shelf(-x,y),shelf(x,y)],'#758487',0)
  p.poly([[x,y,630],[x,-y,630],shelf(x,-y),shelf(x,y)],'#506469',0)
  for(const s of sides)for(const t of sides)
    p.poly(p.ring(s*426,t*325,630,18,10),'metalFill',4)
  for(const z of [260,287])
    line(p,[[-475*p.sx,375*p.sy],[475*p.sx,375*p.sy],[475*p.sx,-375*p.sy]],z,'#85989a',9)
  const portal=r=>samples(24,t=>[p.sx*475,r*cos(t*2*PI),245+r*sin(t*2*PI)])
  p.poly(portal(172),'#a2b0b3',8)
  p.poly(portal(144),'shadowFill',5)
}
function curbOpening(p){
  p.box(-600,-150,0,1200,300,230,'curbFill',9)
  const y=p.sy*150
  p.poly([[-416,y,0],[416,y,0],[416,y,128],[385,y,162],[-385,y,162],[-416,y,128]],'metalFill',6)
  p.poly([[-390,y,0],[390,y,0],[390,y,116],[363,y,142],[-363,y,142],[-390,y,116]],'shadowFill',4)
  for(const x of [-240,0,240])p.line([[x,y,0],[x,y,140]],'#809397',18)
  rect(p,-400,-60,230,800,120,'#97a9aa')
  for(const x of [-365,365])p.poly(p.ring(x,0,230,17,10),'#455765',3)
}
function treeDrain(p){
  // Four slotted strips around a clear planting opening.
  for(const s of sides){
    p.box(-900,s*830-70,0,1800,140,90,'metalFill',8)
    p.box(s*830-70,-760,0,140,1520,90,'metalFill',8)
    for(let x=-810;x<=810;x+=90){
      rect(p,x-19,s*830-40,90,38,80,'shadowFill')
      if(Math.abs(x)<740)rect(p,s*830-40,x-19,90,80,38,'shadowFill')
    }
    for(const t of sides){
      const x=830*s,y=830*t
      rect(p,x-51,y-51,90,102,102,'#aab5b6')
      p.poly(p.ring(x,y,90,22,8),'innerStroke',4)
    }
  }
}

function crack(p){
  const fault=[[-460,243],[-317,175],[-310,117],[-164,93],[-130,29],[20,-4],
    [70,-103],[180,-80],[250,-117],[306,-110],[335,-186],[460,-260]]
  const paths=[fault,[fault[2],[-299,46],[-365,-30],[-342,-74]],
    [fault[5],[76,28],[108,100],[178,120],[204,185],[313,260]],
    [fault[7],[191,-172],[142,-220]], [fault[3],[-68,120],[-38,180]]]
  paths.forEach((v,i)=>{
    const w=i?7:15
    line(p,v.map(([x,y])=>[x,y+w*.6]),1,'#cec6b6',w+4)
    line(p,v,2,'innerStroke',w)
  })
  flat(p,[[-55,9],[26,-12],[10,7],[-34,30]],2,'shadowFill')
}
function patch(p){
  const xy=[[-700,-348],[-540,-352],[-515,-412],[268,-420],[326,-368],[612,-382],
    [610,-264],[695,-241],[700,297],[633,314],[592,403],[-437,420],[-505,348],[-699,355]]
  flat(p,xy,2,'roadFill',13,.72)
  flat(p,xy.map(([x,y])=>[x*.93,y*.89]),8,'#667681',4)
  for(let i=0;i<34;i++){
    const x=-537+(i*193)%1070,y=-260+(i*73)%520
    line(p,[[x,y],[x+23,y-7]],8,i%3?'#54616d':'#87969a',7)
  }
  line(p,[[-592,252],[-405,277],[252,262]],8,'#74858d',15)
}
function stain(p){
  const shape=(x,y,r,h,k)=>samples(32,t=>{
    const a=2*PI*t,b=1+.08*sin(5*a+k)+.14*cos(3*a)+.06*sin(9*a)
    return [x+r*b*cos(a),y+h*b*sin(a)]
  })
  flat(p,shape(-37,0,436,254,0),1,'shadowFill',0,1,.23)
  flat(p,shape(-79,30,302,178,1),1,'#645039',0,1,.35)
  flat(p,shape(-24,-18,202,123,2),1,'#613f27',0,1,.32)
  for(const [x,y,r] of [[405,-107,31],[492,-78,17],[326,157,34],[-426,168,25],[-469,111,43],[113,244,14]])
    p.poly(p.ring(x,y,1,r,12),'#644934',0,1,.48)
}
function fastener(p){
  p.cyl(0,0,0,45,6,'metalFill',1)
  p.cyl(0,0,6,37,4,'#b7c4c5',1)
  const hex=(radius,angle=0)=>samples(5,t=>{
    const a=t*5*PI/3+angle
    return [radius*cos(a),radius*sin(a)]
  })
  solid(p,hex(32,PI/6),10,33,'metalFill',1.2)
  p.cyl(0,0,33,18,8,'#617678',.8)
  p.poly(p.ring(0,0,42,15,16),'#a7babc',.8)
  flat(p,hex(8),42,'shadowFill',.6)
}

module.exports={
  'road.curve': p=>quarter(p,7500,3600,true),
  'road.alley': alley,
  'road.lane.bus': busLane,
  'road.lane.bike': bikeLane,
  'road.island': island,
  'sidewalk.border': border,
  'sidewalk.corner_cut': corner,
  'sidewalk.driveway': driveway,
  'curb.curve.inner': p=>quarter(p,1800,150,false,true),
  'curb.curve.outer': p=>quarter(p,2400,150,false),
  'curb.end': kerbEnd,
  'curb.driveway': carKerb,
  'curb.island': islandRim,
  'crossing.raised_deck': raisedDeck,
  'drainage.gutter': gutter,
  'drainage.grate': grate,
  'drainage.catch_basin': basin,
  'drainage.curb_opening': curbOpening,
  'drainage.tree_pit': treeDrain,
  'micro_detail.paving_crack': crack,
  'micro_detail.patch': patch,
  'micro_detail.stain': stain,
  'micro_detail.fastener': fastener
}
