'use strict';

// Local units are millimetres. +x is the direction of travel. +y is the boarding side.
const ink = '#243b50', dark = '#172e43', rim = '#dae6ec', blue = '#276fc2';
const foam = '#f6fbfa', aqua = '#138d89', warm = '#ffba55';
const turns = Math.PI * 2;

function panel(p, axis, depth) {
  const at = (u, z) => axis === 'y' ? [u, depth, z] : [depth, u, z];
  const poly = (pairs, color, stroke = 0) => p.poly(pairs.map(([u, z]) => at(u, z)), color, stroke);
  const rect = (u, z, w, h, color, stroke = 0) =>
    poly([[u,z],[u+w,z],[u+w,z+h],[u,z+h]],color,stroke);
  const line = (pairs, color, width) => p.line(pairs.map(([u, z]) => at(u, z)),color,width);
  const circle = (u,z,r,color,stroke=0) => poly(Array.from({length:32},(_,i) => {
    const a = i*turns/32;
    return [u+r*Math.cos(a),z+r*Math.sin(a)];
  }), color, stroke);
  const text = (u,z,label,size,color=foam) => p.text(...at(u,z),label,size,color,axis);
  return {poly,rect,line,circle,text};
}

// The near sidewall and hub are drawn after the coachwork. The far tyres stop at the underbody.
function wheel(f, x, r) {
  const z = r;
  f.poly(Array.from({length:19},(_,i) => {
    const a = Math.PI*i/18;
    return [x+1.14*r*Math.cos(a),z+1.14*r*Math.sin(a)];
  }), '#142b3e', 13);
  f.circle(x,z,r,'#253545',16);
  f.circle(x,z,r*.72,'#162e40');
  f.circle(x,z,r*.60,rim,12);
  f.circle(x,z,r*.44,'#738b9d');
  for (let i=0;i<6;i++){
    const a = i*turns/6;
    f.line([[x,z],[x+r*.49*Math.cos(a),z+r*.49*Math.sin(a)]],rim,.12*r);
  }
  f.circle(x,z,.2*r,'#b6cbd6',11);
}
function farTyres(p,xs,y,r) {
  for (const x of [...xs].sort((a,b)=>(a-b)*p.sx)){
    const f = panel(p,'y',-p.sy*y);
    f.circle(x,r,r,'#172c3e',12);
    f.rect(x-r*.83,0,r*1.66,r*.68,'#172c3e');
  }
}

// Three faceted rings give the rocker panel, belt line and bonnet distinct profiles.
function sedan(p, taxi) {
  const {sx,sy} = p;
  const end = taxi ? 2250 : 2150;
  const body = taxi ? '#f89939' : '#76c9ed';
  const high = taxi ? '#ffc164' : '#ace4fa';
  const edge = taxi ? '#c76426' : '#367da4';
  const shadow = taxi ? '#e5812f' : '#5cadd5';
  const top = taxi ? 1390 : 1480;
  const axles = [-end+790,end-785];
  farTyres(p,axles,685,315);
  p.box(-end+230,-752,175,2*end-460,1504,180,dark,14);
  const ring = (length,width,z,bevel) => [
    [-length+bevel,-width,z],[length-bevel,-width,z],
    [length,-width+bevel,z],[length,width-bevel,z],
    [length-bevel,width,z],[-length+bevel,width,z],
    [-length,width-bevel,z],[-length,-width+bevel,z]
  ];
  const bottom=ring(end-55,830,210,152);
  const middle=ring(end,900,345,178);
  const belt=ring(end-30,876,730,185);
  const deck=ring(end-182,827,814,190);
  const sideIndex = sy>0 ? 4 : 0;
  const endIndex = sx>0 ? 2 : 6;
  const chamfer = ((endIndex+sx*sy)+8)%8;
  function join(a,b,idx,fill,stroke=14){
    const j=(idx+1)%8;
    p.poly([a[idx],a[j],b[j],b[idx]],fill,stroke);
  }
  // Exactly three facets face the viewer at the four saved angles. At a
  // shallower angle, a second bevel is visible on the opposite corner.
  const visible=[sideIndex,endIndex,chamfer];
  const along=Math.abs(p.dx)-Math.abs(p.dy);
  if(along)visible.unshift((chamfer+(along>0?-2:2)*sx*sy+8)%8);
  for (const i of visible){
    join(bottom,middle,i,i%2 ? edge:shadow);
    join(middle,belt,i,i===sideIndex ? body:shadow);
  }
  for(let i=0;i<8;i++)join(belt,deck,i,i===endIndex?body:high,9);
  p.poly(deck,high,12);

  const side=panel(p,'y',sy*899);
  side.rect(-855,253,1710,46,edge);
  for(const x of [-906, -234, 876])side.line([[x+54,331],[x,757]],edge,16);
  for(const x of [-785, -125])side.line([[x,671],[x+180,671]],ink,28);
  side.line([[-end+293,735],[end-278,735]],high,22);
  for(const sign of [-1,1]){
    const light=sign>0?'#fff8d6':'#d5454d';
    side.poly([[sign*(end-470),680],[sign*(end-216),698],[sign*(end-216),547],[sign*(end-385),572]],light,13);
  }
  axles.forEach(x=>wheel(side,x,315));

  const face=panel(p,'x',sx*(end-9));
  if(sx>0){
    face.poly([[-438,651],[438,651],[325,472],[-325,472]],ink,11);
    face.line([[-329,589],[329,589]],'#7f9cae',18);
    face.rect(-521,286,1042,69,dark);
    for (const direction of [-1,1]){
      face.poly([[686*direction,694],[360*direction,646],[443*direction,531],[678*direction,550]],'#fffae7',17);
      face.line([[620*direction,396],[537*direction,396]],foam,32);
    }
  } else {
    face.rect(-632,561,1264,45,'#a12f45');
    for (const direction of [-1,1]){
      face.rect(direction<0?-674:350,511,324,161,'#e54a46',17);
      face.rect(direction<0?-594:378,568,216,35,'#ffb86c');
    }
    face.rect(-614,286,1228,40,edge);
  }
  face.rect(-209,365,418,112,taxi?'#ffda70':foam,10);
  face.circle(0,621,42,rim,9);
  // Fold lines on the exposed bonnet and the lid of the boot.
  for(const direction of [-1,1]){
    p.line([[1313,direction*663,814],[end-289,direction*459,814]],body,16);
    p.line([[-1640,direction*633,814],[-end+278,direction*510,814]],body,16);
  }

  const rear=taxi?-1675:-1630, front=taxi?1320:1280;
  const rearRoof=taxi?-955:-1035, frontRoof=460;
  const baseZ=814, eaveZ=top-89;
  // Parametrise all four panes on the actual sloping faces.
  function glassEnd(which) {
    const bottomX=which>0?front:rear;
    const topX=which>0?frontRoof:rearRoof;
    const at=(u,v)=>[bottomX+(topX-bottomX)*v,u*(807-160*v),baseZ+(eaveZ-baseZ)*v];
    const band=(a,b,c,d,color,stroke=0)=>p.poly([at(a,c),at(b,c),at(b,d),at(a,d)],color,stroke);
    band(-1,1,0,1,body,12);
    band(-.91,.91,.05,.97,ink,12);
    band(-.85,.85,.105,.92,'#386680');
    band(-.82,.82,.52,.92,'#5687a0');
    p.poly([at(-.7,.12),at(-.28,.12),at(.25,.91),at(-.17,.91)],'#78a6bb',0);
    if(which<0){
      for(const v of [.27,.41,.55,.69])p.line([at(-.79,v),at(.79,v)],'#99bdc5',9);
    } else {
      for(const u of [-.48,.21])p.line([at(u-.22,.18),at(u+.31,.12)],dark,17);
    }
  }
  glassEnd(-sx);
  const atSide=(u,v)=>[rear+(rearRoof-rear)*v+u*((front-rear)*(1-v)+(frontRoof-rearRoof)*v),sy*(807-160*v),baseZ+(eaveZ-baseZ)*v];
  const pane=(a,b,c,d,color,stroke=0)=>p.poly([atSide(a,c),atSide(b,c),atSide(b,d),atSide(a,d)],color,stroke);
  pane(0,1,0,1,body,14);
  pane(.044,.973,.014,.94,ink,14);
  pane(.08,.46,.085,.88,'#406d84');
  pane(.511,.93,.085,.88,'#39667f');
  p.poly([atSide(.117,.087),atSide(.215,.087),atSide(.405,.88),atSide(.254,.88)],'#6899b1',0);
  p.poly([atSide(.56,.088),atSide(.645,.088),atSide(.917,.88),atSide(.761,.88)],'#6a9db5',0);
  p.line([atSide(.196,.086),atSide(.123,.88)],ink,22);
  p.line([atSide(.04,.01),atSide(.978,.01)],rim,16);
  glassEnd(sx);
  const roofEdge=[[rearRoof,-647,eaveZ],[frontRoof,-647,eaveZ],[frontRoof,647,eaveZ],[rearRoof,647,eaveZ]];
  const roof=[[rearRoof+125,-560,top],[frontRoof-110,-560,top],[frontRoof-110,560,top],[rearRoof+125,560,top]];
  for (const i of [0,1,2,3]){
    const j=(i+1)%4;
    p.poly([roofEdge[i],roofEdge[j],roof[j],roof[i]],i%2===0?body:high,8);
  }
  p.poly(roof,high,12);
  side.poly([[824,822],[914,986],[1063,971],[1110,871],[1012,835]],body,16);
  if(taxi){
    p.box(-430,-290,top,354,580,43,ink,10);
    p.box(-413,-267,top+43,320,534,167,'#fff6dc',15);
    panel(p,'y',sy*267).text(-253,top+128,'택시',115,'#273f57');
    panel(p,'x',sx>0?-93:-413).text(0,top+128,'TAXI',117,'#273f57');
  }else{
    p.poly([[-433,-405,top],[226,-405,top],[226,405,top],[-433,405,top]],'#4d738b',12);
    p.poly([[-392,-372,top],[-136,-372,top],[168,372,top],[-88,372,top]],'#779aad',0);
  }
}

function cityBus(p) {
  const {sx,sy} = p;
  const wheels=[-2840,2460];
  farTyres(p,wheels,959,485);
  p.box(-4590,-1050,225,9180,2100,375,dark,16);
  p.box(-4800,-1225,315,9600,2450,223,ink,18);
  p.box(-4800,-1225,524,9600,2450,2281,blue,21);
  const side=panel(p,'y',sy*1225);
  side.rect(-4800,465,9600,124,'#174f93');
  side.rect(-4800,1240,9600,1460,dark);
  side.rect(-4800,2700,9600,105,'#3989d3');
  side.poly([[-4800,983],[-1240,983],[1040,1145],[4800,1145],[4800,1202],[960,1202],[-1350,1074],[-4800,1074]],foam);
  side.poly([[-4800,870],[-1450,870],[405,1069],[-1540,942],[-4800,942]],'#66dbd8');
  // Only the boarding side has doors. The driver's side is a continuous window band.
  const windows=sy>0
    ? [[-4640,-3490],[-3410,-2220],[-2140,-870],[580,1770],[1850,3230]]
    : [[-4640,-3490],[-3410,-2220],[-2140,-870],[-790,510],[590,1770],[1850,3230],[3310,4640]];
  for(const [a,b] of windows){
    const w=b-a;
    side.rect(a,1355,w,1180,'#44728a',9);
    side.rect(a,1730,w,805,'#507f97');
    side.poly([[a+62,1386],[a+.29*w,1386],[b-154,2514],[b-.39*w,2514]],'#6796aa');
    side.rect(a,2150,w,34,ink);
    side.rect(a+w*.5-15,2185,30,350,ink);
    side.rect(a,2496,w,39,'#8ab8c6');
  }
  if(sy>0){
    for(const [a,b] of [[-790,506],[3300,4639]]){
      const w=(b-a)/2;
      side.rect(a,331,b-a,2269,ink,18);
      for(const x of [a,a+w]){
        side.rect(x+23,414,w-46,2113,'#385468',10);
        side.rect(x+55,589,w-110,1867,'#608da2');
        side.poly([[x+55,757],[x+55,1207],[x+w-55,2262],[x+w-55,1812]],'#7da9b8');
        side.rect(x+55,1369,w-110,48,ink);
        side.rect(x+79,1368,33,753,warm);
        side.rect(x+74,529,w-148,39,warm);
      }
      side.rect(a,337,b-a,64,'#c2d1d5');
    }
  }else{
    for(const x of [-1730,-550,630]){
      side.rect(x,604,1130,290,'#2c73ba',12);
      side.rect(x+481,813,168,27,rim);
    }
  }
  for(let i=0;i<5;i++)side.rect(-4590,578+i*61,967,26,'#18477a');
  side.rect(751,1505,891,490,'#182f41',15);
  side.text(1195,1752,'271',358,warm);
  side.text(-1544,740,'누리버스',173);
  for(const x of [-4700,-2185,1820,2995,4666])side.rect(x-47,543,94,61,'#ffbd46');
  wheels.forEach(x=>wheel(side,x,485));

  const face=panel(p,'x',sx*4800);
  if(sx>0){
    face.rect(-1225,1190,2450,1510,dark);
    face.rect(-1128,1283,2256,918,'#518197');
    face.rect(-1128,1283,2256,303,'#3b607a');
    face.poly([[-1010,1303],[-576,1303],[105,2175],[-329,2175]],'#78a7b6');
    face.poly([[282,1303],[457,1303],[1080,2106],[1080,2175],[957,2175]],'#6796aa');
    face.rect(-1022,2257,2044,349,'#122735');
    face.text(0,2435,'271   누리공원',243,warm);
    for(const x of [-1030,40])face.line([[x,1312],[x+541,1483],[x+860,1502]],ink,36);
    face.poly([[-1100,1110],[-433,1042],[433,1042],[1100,1110],[509,889],[-509,889]],foam);
    face.rect(-487,616,974,209,dark);
    for (const dir of [-1,1]){
      face.poly([[dir*1082,978],[dir*602,846],[dir*691,652],[dir*1090,690]],'#fff8d9',17);
      face.rect(dir>0?878:-1078,562,200,52,warm);
    }
  } else {
    face.rect(-1126,1315,2252,1332,ink,18);
    face.rect(-1034,1415,2068,1130,'#486e86');
    face.poly([[-862,1430],[-270,1430],[647,2522],[55,2522]],'#5c899d');
    face.rect(-549,1961,1098,497,dark);
    face.text(0,2209,'271',372,warm);
    for(let i=0;i<6;i++)face.rect(-680,812+66*i,1360,34,'#174377');
    for (const y of [-1058,877]){
      face.rect(y,617,181,582,'#c93947',12);
      face.rect(y,951,181,105,'#ffcd72');
      face.rect(y,761,181,48,foam);
    }
  }
  face.rect(-243,481,486,143,'#f5cf5e',14);
  face.rect(-1197,342,2394,42,'#7292a2');
  for(const y of [-1039,-850,850,1039])face.rect(y-56,2728,112,40,warm);

  // Roof edge, two low maintenance hatches and the louvred A/C housing.
  p.box(-4800,-1225,2805,9600,2450,124,foam,18);
  p.box(-4700,-1118,2929,9400,2236,41,'#d2e0e5',12);
  for(const x of [-3964,3009]){
    p.box(x,-582,2970,765,1164,61,'#a4bbc4',12);
    p.box(x+68,-486,3031,629,972,28,foam,10);
  }
  p.box(-2250,-858,2970,3714,1716,176,'#e9f0f3',15);
  for(const x of [-1723,-626]){
    p.cyl(x,0,3146,436,4,'#698796',12);
    p.cyl(x,0,3150,339,0,'#34576d',9);
    for(let t=-235;t<=235;t+=94){
      const w=Math.sqrt(330**2-t**2);
      p.line([[x+t,-w,3150],[x+t,w,3150]],'#88a6b2',31);
    }
  }
  for(let i=0;i<10;i++)p.line([[131+i*121,-657,3150],[131+i*121,657,3150]],'#8ea8b4',47);
}

function glass(p,axis,depth,a,b,lo,hi){
  const at=(u,z)=>axis==='x'?[depth,u,z]:[u,depth,z];
  const pane=(pairs,color,opacity,stroke=0)=>
    p.poly(pairs.map(([u,z])=>at(u,z)),color,stroke,1,opacity);
  pane([[a,lo],[b,lo],[b,hi],[a,hi]],'glassFill',.49,13);
  for(const [t,w] of [[.06,.129],[.24,.049]]){
    const x=a+t*(b-a),r=w*(b-a),d=.57*(b-a);
    pane([[x,lo+55],[x+r,lo+55],[x+r+d,hi-45],[x+d,hi-45]],'#f6ffff',.5);
  }
  const f=panel(p,axis,depth);
  f.rect(a,1070,b-a,50,'#eafafa');
  for(let u=a+68;u<b-42;u+=159)f.circle(u,1195,28,'#eafafa');
}

function shelter(p){
  const {sx,sy}=p;
  const sorted=xs=>xs.sort((a,b)=>(a-b)*sx);
  const post=(x,y)=>{
    p.box(x-87,y-87,0,174,174,115,'metalFill',14);
    p.box(x-55,y-55,115,110,110,2275,'#446471',14);
    p.box(x-69,y-69,2168,138,138,222,aqua,12);
  };
  const west=-2080,east=2080,back=-617;
  const rearPanel=()=>{
    p.layer?.('back');
    for(const x of [-2080,-702,678])glass(p,'y',back,x,x+1378,202,2287);
    const rear=panel(p,'y',back);
    rear.rect(-2080,160,4160,66,ink,11);
    rear.rect(-2080,2211,4160,120,ink,12);
    for(const x of sorted([-702,678]))post(x,back);
    // A route diagram on the inboard face, a service mark on the outboard face.
    const x0=-1824;
    rear.rect(x0,938,877,1092,ink,16);
    rear.rect(x0+33,974,811,1020,foam);
    rear.rect(x0+33,1770,811,224,aqua);
    rear.text(x0+437,1882,'누리공원',134);
    if(sy>0){
      for(const [i,color] of [blue,'#43a383','#e79742'].entries()){
        const z=1615-i*222;
        rear.rect(x0+96,z-50,196,101,color);
        rear.line([[x0+356,z],[x0+760,z]],color,28);
        for(let j=0;j<4;j++)rear.circle(x0+380+j*120,z,29,color);
      }
    }else{
      rear.text(x0+437,1465,'271',237,blue);
      rear.text(x0+437,1176,'누리버스',137,ink);
    }
  };
  function windscreen(sign) {
    p.layer?.(sign===sx?'near':'far');
    const x=sign*2080;
    glass(p,'x',x,back,485,212,2240);
    p.box(x-42,back,165,84,1102,64,'#63818c',12);
    p.box(x-47,back,2182,94,1102,113,ink,12);
    for(const y of [back,485].sort((a,b)=>(a-b)*sy))post(x,y);
  }
  function bench(){
    p.layer?.('bench');
    for (const x of sorted([-409,682,1745])){
      p.box(x-48,-441,0,96,339,405,'#496271',12);
      p.box(x-42,-520,362,84,92,530,'metalFill',10);
    }
    function seat(){
      for (const y of [-492,-325,-158].sort((a,b)=>(a-b)*sy)){
        p.box(-591,y,408,2550,150,88,'#db9553',13);
      }
    }
    function rest(){
      for (const z of [585,760])p.box(-591,-513,z,2550,71,153,'#edaf67',13);
    }
    if(sy>0){rest();seat();}else{seat();rest();}
  }
  windscreen(-sx);
  if(sy>0){rearPanel();bench();}else{bench();rearPanel();}
  windscreen(sx);
  // Floating cantilever roof, thin warm light and fascia on both long sides.
  p.layer?.('roof');
  p.box(-2185,-735,2280,4370,1470,91,'#354f61',15);
  p.box(-2020,671,2290,4040,70,62,'#ffe9b5',5);
  p.box(-2250,-800,2350,4500,1600,275,aqua,16);
  const fascia=panel(p,'y',sy*800);
  fascia.text(0,2490,'누리공원',180);
  fascia.rect(-2124,2482,1265,24,'#70d4ce');
  fascia.rect(859,2482,1265,24,'#70d4ce');
  const side=panel(p,'x',sx*2250);
  side.text(0,2490,'271    502',170);
  p.box(-2250,-800,2625,4500,1600,75,'#82cfc7',16);
  for(let i=0;i<3;i++){
    const x=-2125+i*1450;
    p.poly([[x,-671,2700],[x+1350,-671,2700],[x+1350,672,2700],[x,672,2700]],'#d1efea',10);
    p.poly([[x+65,-612,2700],[x+350,-612,2700],[x+1110,612,2700],[x+825,612,2700]],'#edfaf7',0);
  }
}

function stopSign(p){
  p.box(-158,-100,0,316,200,90,'metalFill',13);
  p.cyl(0,0,90,76,2124,'#577681',12);
  p.cyl(0,0,90,94,291,ink,10);
  p.box(-266,-96,784,532,192,1132,'#347879',13);
  const f=panel(p,'y',p.sy*96);
  f.rect(-240,812,480,1075,foam);
  f.rect(-240,1644,480,243,ink);
  f.text(0,1764,'누리공원',92);
  const routes=[['271',blue],['502','#3c74b6'],['08','#309770']];
  routes.forEach(([route,color],i)=>{
    const z=1489-i*222;
    f.rect(-200,z-91,400,182,color);
    f.text(0,z,route,137);
  });
  f.rect(-187,885,374,28,'#7f9ca6');
  const d=panel(p,'y',p.sy*83);
  const back=panel(p,'y',-p.sy*83);
  back.circle(0,2300,300,ink,14);
  // Connect the two circular faces through the visible upper arc of the rim.
  const points=[];
  for(let j=0;j<=16;j++){
    const a=(p.sx>0?-.16:.16)*Math.PI+j*Math.PI/16;
    points.push([300*Math.cos(a),2300+300*Math.sin(a)]);
  }
  const arc=sign=>points.map(([x,z])=>[x,sign*83,z]);
  p.poly([...arc(-p.sy),...arc(p.sy).reverse()],'#135f65',11);
  d.circle(0,2300,300,aqua,15);
  d.circle(0,2300,253,foam);
  d.poly([[-152,2184],[-152,2428],[-118,2465],[118,2465],[152,2428],[152,2184]],ink);
  d.rect(-122,2300,244,100,'#97d8e3');
  d.rect(-76,2420,152,18,foam);
  for(const x of [-103,103]){
    d.rect(x-23,2140,46,56,ink);
    d.circle(x,2241,23,'#ffda89');
  }
}

module.exports = {
  'vehicle.car': p => sedan(p,false),
  'vehicle.taxi': p => sedan(p,true),
  'vehicle.bus': cityBus,
  'transit.bus_stop.shelter': shelter,
  'transit.bus_stop.sign': stopSign,
};
