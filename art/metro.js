// Designed street-level metro equipment in mm. The approach is from +Y.
'use strict'
const steel='#b7c9cc',bright='#edf5f5',joint='#76858b',stone='#c2c7c5'
const ink='#253841',frame='#2b5959',mint='#74cdb4',sign='#162c36',gold='#ffd151'
const station='누리공원역'
function plane(p,axis,d){
  const at=(u,z)=>axis==='y'?[u,d,z]:[d,u,z]
  const poly=(pts,c,l=0,opacity=1)=>p.poly(pts.map(([u,z])=>at(u,z)),c,l,1,opacity)
  const rect=(u,z,w,h,c,l=0,opacity=1)=>poly([[u,z],[u+w,z],[u+w,z+h],[u,z+h]],c,l,opacity)
  const label=(u,z,s,size,c=bright)=>p.text(...at(u,z),s,size,c,axis)
  return {at,poly,rect,label}
}
function pane(f,x,z,w,h,opacity=.54){
  f.rect(x,z,w,h,'glassFill',12,opacity)
  f.rect(x,z,w,h,mint,0,opacity*.78)
  f.poly([[x+w*.1,z],[x+w*.24,z],[x+w*.85,z+h],[x+w*.71,z+h]],'#fafffa',0,.4)
}
function rail(p,points,width=60){
  p.line(points,ink,width+10)
  p.line(points,steel,width-11)
}
function warning(p,count,y,z){
  for(let i=0;i<count;i++){
    const x=(i-count/2)*300
    p.box(x,y,z,300,300,0,'tactileFill',9)
    for(const u of [80,220])for(const v of [80,220])
      p.poly(p.ring(x+u,y+v,z,30,8),'#d5992e',9)
  }
}

// The inset metal grille lies behind the two nearest glazed wind screens.
function vent(p){
  const {sx,sy}=p,w=p.size.widthMm,h=w/2,joints=Math.round(w/760),bars=Math.round(h/100)-4
  p.box(-h,-1300,0,w,2600,295,stone,17)
  p.box(-h,-1300,295,w,2600,55,'sidewalkFill',12)
  for(let i=1;i<joints;i++)p.line([[i*w/joints-h,sy*1300,0],[i*w/joints-h,sy*1300,295]],joint,10)
  for(const v of [-650,0,650])p.line([[sx*h,v,0],[sx*h,v,295]],joint,10)
  p.box(300-h,-1040,350,w-600,2080,0,ink,14)
  for(let i=-bars;i<=bars;i++)p.line([[i*100,-1030,350],[i*100,1030,350]],'#9aafb2',11)
  for(let i=-4;i<=4;i++)p.line([[300-h,i*208,350],[h-300,i*208,350]],'#657c85',9)
  for(let i=300-h;i<=h-300;i+=1000)p.line([[i,-1040,350],[i,1040,350]],steel,32)
  for(const y of [-1040,0,1040])p.line([[300-h,y,350],[h-300,y,350]],steel,32)
  function screen(axis,side){
    const along=axis==='y',radius=along?h-150:1160,span=along?2*radius/Math.round(radius/365):1160
    const f=plane(p,axis,(along?1160:h-150)*side)
    for(let u=-radius;u<radius;u+=span)pane(f,u+20,440,span-40,793,.43)
    for(let u=along?-radius:-radius+span;u<=(along?radius:0);u+=span){
      const [x,y]=f.at(u,0)
      p.box(x-29,y-29,350,58,58,1044,'metalFill',9)
      f.rect(u-52,360,104,75,steel,9)
    }
    for(const z of [1233,1394])f.rect(-radius,z,2*radius,56,steel,12)
  }
  screen('y',-sy);screen('x',-sx)
  function plaque(){
    p.box(h-350,-215,350,350,430,1100,'#bbc0bd',13)
    const f=plane(p,'x',h)
    f.rect(-105,406,210,994,sign,9)
    for(const [i,c] of [...'지하철환기구'].entries())f.label(0,1296-i*157,c,124)
  }
  if(sx<0)plaque()
  screen('y',sy);screen('x',sx)
  if(sx>0)plaque()
}

// Glass lift enclosure. A slim projecting canopy hangs from two tension rods.
function elevator(p){
  const {sx,sy}=p
  p.layer?.('rear')
  function shaft(){
    p.box(-1300,-4050,0,2600,2500,300,stone,17)
    p.box(-1220,-3970,300,2440,2340,3850,'#80bbaf',10)
    for(const axis of ['x','y']){
      const side=axis==='x',door=!side&&sy>0
      const u=side?-4050:-1300,w=side?2500:2600
      const f=plane(p,axis,side?sx*1300:sy>0?-1550:-4050)
      if(!door){
        for(const a of [u+280,u+w-340])f.rect(a,320,60,3760,frame,10)
        for(const z of [1210,2690,3610])f.rect(u,z,w,75,frame,9)
        pane(f,u,300,w,2760,.73)
        f.rect(u+80,595,w-160,135,'metalFill',10)
        f.rect(u+80,1415,w-160,54,bright,7)
      }else{
        f.rect(-1280,300,2560,2780,steel,14)
        f.rect(-935,300,1870,2430,'metalFill',18)
        f.rect(-794,300,1588,2270,ink,12)
        for(const a of [-762,6]){
          f.rect(a,304,756,2240,'#cdd6d7',12)
          f.rect(a+124,1105,508,978,'glassFill',15)
          f.rect(a+132,1450,492,77,bright,6)
          f.rect(a+55,374,646,83,'metalFill',7)
        }
        f.rect(-239,2590,478,119,sign,8)
        f.label(0,2649,'▼ 1',98,gold)
        f.rect(1011,1115,173,488,ink,11)
        f.label(1097,1435,'▼',106,gold)
        f.rect(1049,1175,96,100,bright,8)
      }
      for(const a of [u,u+w-99])f.rect(a,300,99,3890,frame,14)
      for(const a of [u+82,u+w/2+35])pane(f,a,3180,w/2-117,888,.65)
      f.rect(u+w/2-35,3180,70,956,frame,12)
      f.rect(u,4050,w,116,frame,12)
      f.rect(u,3074,w,120,frame,12)
      if(!door)f.rect(u+w/2-35,300,70,2774,frame,12)
      const center=u+w/2
      f.rect(u+106,2720,w-212,375,sign,15)
      f.rect(u+111,2724,w-222,47,'#23ae80',6)
      const right=side?-sx:sy,icon=center+right*844
      f.label(center-right*110,2931,station,250)
      f.rect(icon-150,2799,300,264,bright,11)
      f.label(icon,2931,'↑↓',189,ink)
    }
    p.box(-1300,-4050,4150,2600,2500,250,steel,16)
    p.box(-1155,-3905,4400,2310,2210,0,'roofFill',11)
    for(const x of [-390,390])p.line([[x,-3905,4400],[x,-1695,4400]],joint,12)
  }
  function canopy(){
    for(const x of [-1140,1140])p.box(x-39,-1550,2670,78,1230,76,'metalFill',10)
    p.poly([[-1250,-1550,2746],[1250,-1550,2746],[1250,-320,2746],[-1250,-320,2746]],'glassFill',15,1,.65)
    for(const x of [-1100,1100]){
      p.line([[x,-1548,3920],[x,-375,2750]],frame,30)
      p.box(x-57,-1520,3880,114,60,80,'metalFill',10)
    }
    p.line([[0,-1550,2746],[0,-320,2746]],steel,18)
    p.box(-1250,-362,2665,2500,70,84,steel,12)
  }
  function approach(){
    p.box(-1100,-1550,0,2200,1600,300,stone,14)
    for(const y of [-1020,-490])p.line([[-1100,y,300],[1100,y,300]],joint,10)
    for(const x of [-550,0,550])p.line([[x,-1550,300],[x,50,300]],joint,10)
    warning(p,6,-1280,300)
    const level=y=>y<50?300:(4050-y)*.075
    const line=(x,y,dz=0)=>[x,y,level(y)+dz]
    const x=sx*1100
    p.poly([line(x,50),line(x,4050),[x,50,0]],stone,14)
    p.poly([line(-1100,50),line(1100,50),line(1100,4050),line(-1100,4050)],'sidewalkFill',15)
    for(let y=450;y<4050;y+=400)p.line([line(-1100,y),line(1100,y)],joint,11)
    for(const side of [-sx,sx]){
      if(side===sx)p.layer?.('front')
      const x=side*1040
      p.poly([line(x,-1550),line(x,50),line(x,4050),line(x,4050,95),line(x,50,95),line(x,-1550,95)],steel,10)
      for(const y of [-1380,50,1320,2590,3860]){
        rail(p,[line(x,y,75),line(x,y,940)],54)
        p.box(x-53,y-53,level(y)+85,106,106,53,'metalFill',9)
      }
      for(const z of [630,940])rail(p,[line(x,-1530,z),line(x,50,z),line(x,3910,z),line(x,3945,z-38),line(x,3945,z-113)])
    }
  }
  if(sy>0){shaft();approach();canopy()}
  else{approach();canopy();shaft()}
}

// Plane clipping keeps the descending steps inside the opening. Follow the
// current sight line from each tread up to the pavement surface.
function stairs(p){
  const {sx,sy,runPerRise}=p
  const dx=p.dx*runPerRise,dy=p.dy*runPerRise
  p.layer?.('rear')
  const edge=1600
  function flight(){
    p.box(-edge,-3000,0,3200,5100,0,ink,16)
    // Retaining wall opposite the camera, with joints and a low granite dado.
    // A drop of d mm projects to [dx*d,dy*d] at the pavement. Clip it
    // against the near side and back as well as the slope of the flight.
    const wall=(y,d)=>[dx*d-sx*edge,y+dy*d,0]
    const limit=2*edge/Math.abs(dx)
    // Below the flight's slope the entrance lip hides every tread.
    const runPerDrop=Math.max(2,dy)
    const depth=y=>Math.min((2100-y)/runPerDrop,dy<0?(y+3000)/-dy:2550,limit)
    const dmax=Math.min(5100/(runPerDrop-Math.min(0,dy)),limit)
    const tail=2100-runPerDrop*dmax,start=-3000-Math.min(0,dy)*dmax
    const face=[wall(-3000,0),wall(2100,0),wall(tail,dmax)]
    if(tail>start+.01)face.push(wall(start,dmax))
    p.poly(face,'#9baeb1',12)
    for(let y=-2460;y<2100;y+=760)p.line([wall(y,0),wall(y,depth(y))],joint,9)
    for(const d of [440,960,1480,2000]){
      if(d<dmax)p.line([wall(-3000-Math.min(0,dy)*d,d),wall(2100-runPerDrop*d,d)],joint,9)
    }
    if(sy>0&&p.view%90===45&&runPerRise===1){
      p.poly([[-1600,-3000,0],[1600,-3000,0],[1600,-450,0],[950,-450,0]],'#5b747a',9)
      p.line([[-1330,-2730,0],[1570,-2730,0]],steel,29)
      p.line([[-1270,-2670,0],[1570,-2670,0]],frame,17)
      p.poly([[-980,-2380,0],[1600,-2380,0],[1600,-450,0],[950,-450,0]],ink,12)
    }else if(dy>0){
      const back=d=>[sx*edge,-3000+dy*d,0]
      const panel=d=>[wall(-3000,d),back(d),back(dmax),wall(-3000,dmax)]
      p.poly(panel(0),'#5b747a',9)
      for(const d of [270,330])p.line([wall(-3000,d),back(d)],d===270?steel:frame,d===270?29:17)
      p.poly(panel(620),ink,12)
    }
    for(let i=0;i<17&&dy<2;i++){
      const run=300*i,drop=150*(i+1)
      const front=2100-run+dy*drop,back=Math.max(-3000,front-300)
      if(front<=-3000||drop>=limit)break
      const left=dx*drop-sx*edge,right=sx*edge
      const lip=front-Math.max(0,dy)*150,seam=Math.max(-3000,lip-38)
      const upper=front-dy*150
      if(dy<0)p.poly([[left,front,0],[right,front,0],[right,upper,0],[left-dx*150,upper,0]],'#91a5a9',9,1-i*.04)
      p.poly([[left,lip,0],[right,lip,0],[right,back,0],[left,back,0]],'#d4dee1',12,1-i*.04)
      p.line([[left,seam,0],[right,seam,0]],i?'#768991':gold,21)
    }
    p.box(-1900,2100,0,3800,1200,0,'sidewalkFill',14)
    for(const x of [-1260,-630,0,630,1260])p.line([[x,2100,0],[x,3300,0]],joint,11)
    p.line([[-1900,2770,0],[1900,2770,0]],joint,11)
    warning(p,10,2390,0)
    for(const x of [-sx*1470,0]){
      const sideLimit=(edge-sx*x)/Math.abs(dx)
      // Intersect the sloping handrail with the visible stair opening.
      const stop=dy<0?(6000+260*dy)/(dy-2):dy>2?2100-1840*dy/(dy-2):-3000
      const end=Math.max(sy>0?-2500:-1800,260-2*sideLimit,stop)
      for(const y of [2150,1010,-130,-1270,end]){
        if(y<end)continue
        const z=Math.min(0,(y-2100)/2)
        const floor=dy<0?(y+3000)/dy:dy>2&&y<2100?(y-2100)/dy:-2600
        const foot=Math.min(z+910,Math.max(z,floor,-sideLimit))
        rail(p,[[x,y,foot],[x,y,z+910]],54)
      }
      rail(p,[[x,2290,770],[x,2290,885],[x,2240,920],[x,2100,920],[x,end,920+(end-2100)/2]],64)
    }
  }
  function side(s){
    const x=s*1750
    p.box(x-150,-3000,0,300,5350,580,stone,15)
    p.box(x-150,-3000,580,300,5350,86,'sidewalkFill',12)
    for(let y=-2300;y<2300;y+=700)p.line([[x+sx*150,y,0],[x+sx*150,y,580]],joint,10)
    for(let y=-2900;y<2301;y+=1040)rail(p,[[x,y,669],[x,y,1240]],55)
    for(const z of [890,1240])rail(p,[[x,-3150,z],[x,2300,z],[x,2300,z-120]],63)
  }
  function rear(){
    p.box(-1900,-3300,0,3800,300,665,stone,14)
    for(const x of [-1750,-590,590,1750])rail(p,[[x,-3150,665],[x,-3150,1240]],55)
    for(const z of [890,1240])rail(p,[[-1750,-3150,z],[1750,-3150,z]],63)
    if(sy<0){
      p.box(-710,-3300,130,1420,18,385,sign,9)
      p.text(0,-3300,322,station,192,bright)
    }
  }
  function portal(){
    for(const x of [-1750,1750])p.box(x-82,1705,666,164,190,2084,frame,14)
    p.box(-1890,1650,2680,3780,300,720,sign,16)
    const f=plane(p,'y',sy>0?1950:1650)
    f.rect(-1884,2685,3768,79,'#16a77d',8)
    const a=sy>0?-1460:1460
    f.rect(a-337,2785,674,577,gold,12)
    f.label(a,3075,'4',521,ink)
    f.label(sy*32,3173,station,337)
    f.label(sy*32,2872,'NURI PARK',143)
    const cx=-a
    f.poly(Array.from({length:20},(_,i)=>[cx+232*Math.cos(i*Math.PI/10),3070+232*Math.sin(i*Math.PI/10)]),'#159a72',12)
    f.label(cx,3070,'2',303)
  }
  if(sy>0)rear()
  side(-sx);flight()
  p.layer?.('front')
  side(sx)
  if(sy<0)rear()
  portal()
}

module.exports={'transit.subway_vent':vent,'transit.subway_elevator':elevator,'transit.subway_stairs':stairs}
