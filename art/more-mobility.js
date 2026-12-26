'use strict';

// All silhouettes are generated from millimetre design coordinates, including the bicycle spokes.
const ink='#283d50', dark='#192e3b', steel='#73929a', ice='#dae9e8', paper='#fffaf1';
const jade='#147e79', leaf='#4f9e69', lime='#93c85d', yellow='#ffbf43', red='#e45941';
const tau=2*Math.PI;
const across=(p,a)=>a.sort((u,v)=>(u-v)*p.sx);
const depth=(p,a)=>a.sort((u,v)=>(u-v)*p.sy);
const farFirst=(p,a)=>a.sort((u,v)=>(u[0]-v[0])*p.dx+(u[1]-v[1])*p.dy);
const stroke=(p,path,c,w,edge=13)=>{p.line(path,ink,w+edge);p.line(path,c,w);};
function face(p,axis,at){
  const pt=(u,z)=>axis==='x'?[at,u,z]:[u,at,z];
  const poly=(pairs,c,w=0)=>p.poly(pairs.map(([u,z])=>pt(u,z)),c,w);
  const rect=(u,z,w,h,c,l=0)=>poly([[u,z],[u+w,z],[u+w,z+h],[u,z+h]],c,l);
  const text=(u,z,v,size,c=paper)=>p.text(...pt(u,z),v,size,c,axis);
  return {poly,rect,text};
}
function ring(x,y,z,r,n=30) {
  return Array.from({length:n+1},(_,i)=>[x+r*Math.cos(i*tau/n),y,z+r*Math.sin(i*tau/n)]);
}
function wheel(p,x,y,r,w,spokes=0,hub=ice){
  const R=r-w/2;
  if(spokes){
    for(let i=0;i<spokes;i++){
      const a=tau*i/spokes;
      p.line([[x,y,r],[x+R*Math.cos(a),y,r+R*Math.sin(a)]],steel,11);
    }
    stroke(p,ring(x,y,r,R),dark,w,7);
    p.line(ring(x,y,r,R-w*.47),ice,9);
  }else{
    p.poly(ring(x,y,r,R),ink,w);
    p.poly(ring(x,y,r,.62*r),hub,10);
    p.poly(ring(x,y,r,.47*r),steel,5);
    for(let i=0;i<5;i++){
      const a=tau*i/5;
      p.line([[x,y,r],[x+r*.46*Math.cos(a),y,r+r*.46*Math.sin(a)]],hub,r*.12);
    }
  }
  p.poly(ring(x,y,r,Math.max(17,r*.15),12),hub,9);
}
function truck(p){
  const {sx,sy}=p;
  p.box(-2600,-809,205,5170,1618,358,ink,18);
  p.box(-2700,-948,481,5400,1896,163,'#536e7f',17);
  const cargo=()=>{
    p.box(-2700,-950,634,3480,1900,1906,'#f7f4e6',16);
    const f=face(p,'y',sy*950);
    f.rect(-2700,649,3480,82,steel);
    f.rect(-2700,2439,3480,91,ice);
    for(let x=-2590;x<746;x+=181)f.rect(x,749,13,1670,'#d6d3c7');
    f.poly([[-2700,1040],[780,1040],[780,1143],[-2700,1368]],jade);
    f.rect(-2700,935,3480,55,'#e8ad39');
    for(const x of [-2620,-1130,548])f.rect(x,667,174,43,yellow);
    for(const x of [-2580,649])p.line([[x,-866,2540],[x,866,2540]],ice,42);
    if(sx<0){
      const rear=face(p,'x',-2700);
      for(const y of [-891,35]){
        rear.rect(y,713,858,1732,'#dadfd9',18);
        rear.rect(y+49,764,760,1628,paper,10);
        rear.rect(y+394,857,63,1464,steel,9);
        for(const z of [873,2174])rear.rect(y+315,z,225,69,ink);
        rear.rect(y+19,539,286,63,red);
      }
      rear.rect(-222,314,444,119,yellow,12);
    }
  };
  const cab=()=>{
    p.box(850,-919,531,1850,1838,642,'#279796',16);
    const base=[[850,-917,1173],[2700,-917,1173],[2700,917,1173],[850,917,1173]];
    const cap=[[850,-888,2077],[2286,-888,2077],[2286,888,2077],[850,888,2077]];
    for(const i of [sy>0?2:0,sx>0?1:3]){
      const j=(i+1)%4;
      p.poly([base[i],base[j],cap[j],cap[i]],jade,14);
    }
    const f=face(p,'y',sy*910);
    f.poly([[1020,1290],[2490,1290],[2194,1988],[1020,1988]],ink,14);
    f.poly([[1091,1355],[2390,1355],[2147,1922],[1091,1922]],'#669fb3');
    f.poly([[1210,1355],[1588,1355],[1950,1922],[1572,1922]],'#9cc4cf');
    f.rect(1040,1041,255,55,ink);
    f.rect(974,638,30,541,'#1b615f');
    if(sx>0){
      p.poly([[2673,-833,1232],[2673,833,1232],[2319,833,2006],[2319,-833,2006]],'#456a83',19);
      p.poly([[2673,-727,1232],[2673,-324,1232],[2319,218,2006],[2319,-185,2006]],'#76a9bd',0);
      const front=face(p,'x',2700);
      front.rect(-548,732,1096,266,dark);
      for (const z of [800,901])front.rect(-519,z,1038,24,steel);
      for(const y of [-881,596])front.rect(y,805,285,197,'#fff6c7',14);
      front.rect(-221,517,442,109,yellow,9);
    }
    p.box(829,-906,2077,1492,1812,95,'#58b9b2',13);
  };
  if(sx>0){cargo();cab();}else{cab();cargo();}
  for(const x of [-1556,1802])wheel(p,x,sy*950,352,30);
}
function bicycle(p){
  const tube=(list,c=jade,w=37)=>stroke(p,list.map(([x,z])=>[x,0,z]),c,w,12);
  const rearLight=()=>{
    p.line([[-567,0,720],[-263,0,720]],ink,29);
    p.box(-643,-36,686,85,72,59,red,6);
  };
  if(p.rider&&p.sx>0)rearLight();
  if(p.rider)pedal(p,-p.sy);
  for(const x of [-560,560])wheel(p,x,0,340,24,14);
  tube([[-560,340],[-236,765],[-93,317],[-560,340]]);
  tube([[-93,317],[398,711],[432,612],[-93,317]]);
  tube([[-236,765],[-95,559],[404,694]],'#4fc2b1');
  tube([[560,340],[366,861],[424,955]],steel,34);
  tube([[-236,765],[-274,903]],steel,23);
  p.box(-384,-77,895,260,154,56,ink,9);
  stroke(p,[[361,-308,1038],[431,-177,955],[431,177,955],[361,308,1038]],steel,27);
  for(const i of [-1,1])p.line([[361,i*317,1038],[390,i*226,998]],dark,36);
  const y=p.sy*51;
  p.poly(ring(-93,y,317,91),steel,10);
  if(p.rider){
    pedal(p,p.sy);
    if(p.sx>0)cyclist(p);
  }else{
    stroke(p,[[-93,y,317],[-33,y,213]],dark,18);
    p.box(-79,y-51,193,94,122,24,ink,8);
  }
  // Small wire basket and a cream headlamp on the front fork.
  p.box(477,-173,787,325,346,31,steel,10);
  for(const sign of [-1,1]){
    const h=sign*171;
    for(let x=483;x<=797;x+=62)p.line([[x,h,816],[x,h,1085]],steel,14);
    for(const z of [923,1075])p.line([[478,h,z],[798,h,z]],steel,23);
  }
  for(const x of [477,798])p.line([[x,-170,1075],[x,170,1075]],steel,19);
  p.box(493,-36,689,53,72,68,yellow,8);
  if(!p.rider||p.sx<0)rearLight();
  if(p.rider&&p.sx<0)cyclist(p);
}
function motorcycle(p){
  const sy=p.sy;
  for(const x of [-711,711])wheel(p,x,0,273,46,7);
  const side=face(p,'y',sy*92);
  side.poly([[-886,545],[-448,295],[428,295],[562,632],[271,830],[-270,722]],ink,17);
  p.box(-272,-187,244,688,374,92,'#38536a',9);
  stroke(p,[[714,0,270],[428,0,944],[312,0,1027]],steel,76);
  stroke(p,[[-708,sy*68,271],[-150,sy*68,386]],steel,63);
  p.box(-715,-215,478,771,430,252,'#e14e40',12);
  p.box(-763,-211,730,821,422,112,ink,12);
  p.box(-967,-175,826,407,350,317,'#f5bb4b',13);
  p.box(-980,-184,1143,437,368,77,'#fbe0a0',12);
  if(p.sx<0)p.box(-996,-174,916,34,348,84,red,10);
  p.box(300,-201,542,324,402,363,red,14);
  p.box(486,-161,865,129,322,120,ice,12);
  p.box(572,-103,880,73,206,78,'#fff3bf',10);
  stroke(p,[[274,-348,1060],[370,0,959],[274,348,1060]],ink,38);
  for(const i of [-1,1]){
    stroke(p,[[314,i*204,1034],[403,i*279,1262]],steel,15);
    p.box(358,i*279-64,1255,92,128,85,ink,11);
  }
  if(sy>0)p.box(-816,178,311,598,113,100,steel,13);
  const panel=face(p,'y',sy*216);
  panel.poly([[-641,538],[-167,538],[-90,663],[-424,663]],'#ffcf7e');
  const arch=ring(711,sy*26,273,309,24).slice(2,12);
  stroke(p,arch,red,39);
}

// Five poses share a head, cuffs, hands and shoes. Foreground arms and wheels are layered last.
const skin='#f1b589',hair='#453c42';
function head(p,x,z,cap=false){
  p.cyl(x,0,z-57,83,99,skin,9);
  p.cyl(x+12,0,z,144,181,skin,12);
  p.cyl(x-16,0,z+140,158,127,hair,12);
  if(p.sx<0)p.box(x-154,-94,z+43,69,188,141,hair,10);
  if(cap){
    p.cyl(x-12,0,z+208,164,59,'#3b7984',8);
    p.box(x+52,-147,z+199,180,294,26,'#48918f',8);
  }
}
function arm(p,y,path,c){
  const pts=path.map(([x,z])=>[x,y,z]);
  stroke(p,pts,c,96);
  const [x,,z]=pts.at(-1);
  p.cyl(x,y,z-62,52,98,skin,8);
}
function shoe(p,x,y,z){
  stroke(p,[[x-38,y,z],[x+105,y,z]],paper,109);
  p.line([[x-48,y,z-52],[x+122,y,z-52]],ink,23);
}
// The cranks stay opposite each other as the camera crosses the frame.
function pedal(p,side){
  const x=-93+60*side,z=317-104*side,y=side*114;
  stroke(p,[[-93,side*51,317],[x,side*51,z]],dark,18);
  p.box(x-47,y-61,z-12,94,122,24,ink,8);
  p.layer('rider-leg'+side);
  const knee=side>0?[-27,y,678]:[73,y,772];
  stroke(p,[[-246,side*90,1010],knee,[x-60,y,z+73]],'#354e62',123);
  shoe(p,x-60,y,z+73);
  p.layer('frame'+side);
}
function cyclist(p){
  p.layer('rider-body');
  const jacket='#eb6549';
  const reach=side=>{
    stroke(p,[[-26,side*154,1375],[73,side*220,1132],[375,side*267,1021]],jacket,96);
    p.cyl(375,side*267,968,54,103,skin,8);
  };
  reach(-p.sy);
  stroke(p,[[-235,0,1079],[-26,0,1361]],jacket,306,17);
  p.cyl(6,0,1428,125,51,paper,11);
  head(p,62,1520,true);
  reach(p.sy);
  p.layer('basket');
}
function walkingPose(p,kind){
  const run=kind==='run', baby=kind==='stroller';
  const x=baby?-617:run?-44:-30;
  const h=(baby?1660:run?1650:1690)-267;
  const jacket=run?'#eb6549':baby?'#46a393':'#536cbb';
  const trousers=run?'#354e62':'#404965';
  for(const sign of [-p.sy,p.sy]){
    const y=sign*86;
    const [knee,ankle]=run?(sign>0?[[254,639],[339,74]]:[[-159,503],[-475,405]]):
      baby?[[x+sign*128,475],[x+sign*253,74]]:[[x+26,470],[x,74]];
    stroke(p,[[x,y,819],[knee[0],y,knee[1]],[ankle[0],y,ankle[1]]],trousers,123);
    shoe(p,ankle[0],y,ankle[1]);
  }
  const bodyTop=x+(run?114:0);
  const raise=sign=>{
    const path=baby?[[x,1216],[x+127,982],[x+329,1004]]:
      run?[[bodyTop,1213],[x-211*sign,1034],[x-288*sign,sign>0?873:1227]]:
      sign>0?[[x,1224],[x+41,923],[x+14,732]]:[[x,1224],[x+128,956],[x+285,1162]];
    arm(p,sign*183,path,jacket);
    if(!run&&!baby){
      if(sign>0){
        p.line([[x-88,220,591],[x,220,743],[x+132,220,591]],'#845236',24);
        p.box(x-168,148,300,367,172,296,'#e9a644',12);
        p.box(x-168,144,566,367,181,38,'#f6c671',10);
      }else p.box(x+256,-239,1148,54,116,192,dark,10);
    }
  };
  raise(-p.sy);
  if(run){
    stroke(p,[[x,0,864],[bodyTop,0,1181]],jacket,324,17);
    p.cyl(x,0,767,166,105,'#40516a',11);
    p.line([[x-69,p.sy*151,924],[bodyTop-66,p.sy*151,1201]],'#ffd092',36);
  }else{
    p.cyl(x,0,769,187,45,baby?'#287476':'#354682',9);
    p.cyl(x,0,811,184,h-894,jacket,13);
  }
  p.cyl(bodyTop,0,h-105,130,51,run?yellow:paper,11);
  head(p,bodyTop+(run?61:0),h,run);
  raise(p.sy);
}
function seated(p,chair){
  const x=chair?-151:-203, z=chair?503:414;
  const near=p.sy;
  if(chair){
    wheel(p,-185,-near*308,322,34,12);
    wheel(p,357,-near*257,105,21);
    p.box(-372,-273,426,538,546,77,ink,12);
    p.box(286,-216,137,291,432,51,steel,11);
    for(const y of [-224,224])stroke(p,[[-262,y,435],[216,y,224],[345,y,214]],jade,44);
  }else{
    for(const xx of [-350,14])for(const y of [-170,170])p.box(xx-22,y-22,0,44,44,369,steel,10);
    p.box(-411,-246,351,536,492,63,'#c08b57',11);
  }
  const back=()=>{
    if(!chair)return;
    p.box(-376,-256,z,62,512,398,'#206e7a',12);
    for(const y of [-229,229])stroke(p,[[-331,y,816],[-331,y,980],[-499,y,980]],ink,36);
  };
  if(p.sx>0)back();
  for(const sy of [-near,near]){
    const y=99*sy,k=chair?233:162,b=chair?371:221;
    stroke(p,[[x,y,z+54],[k,y,z+41],[b,y,chair?247:74]],'#3e5675',125);
    shoe(p,b,y,chair?249:74);
  }
  const support=sign=>{
    if(chair)stroke(p,[[-290,sign*238,z+227],[137,sign*238,z+227],[137,sign*238,z]],ink,48);
    arm(p,sign*181,[[x,z+414],[x+12,z+264],[x+239,z+220]],chair?'#f3a33b':'#aa76b4');
  };
  support(-near);
  p.cyl(x,0,z+35,176,454,chair?'#f4a542':'#a375b5',13);
  p.cyl(x,0,z+461,136,39,paper,9);
  head(p,x+31,(chair?1390:1290)-267);
  if(p.sx<0)back();
  support(near);
  if(chair){
    wheel(p,-185,near*310,322,34,14);
    p.line(ring(-185,near*331,322,247),ice,21);
    wheel(p,357,near*257,105,21);
  }
}
function stroller(p){
  function pram(){
    for(const sign of [-p.sy,p.sy]){
      const y=sign*299;
      for(const x of [42,828])wheel(p,x,y,132,22);
      stroke(p,[[-288,y,1001],[-117,y,905],[815,y,144]],steel,36);
      stroke(p,[[49,y,132],[780,y,673]],ink,42);
    }
    stroke(p,[[-288,-299,1001],[-288,299,1001]],ink,44);
    p.box(73,-288,282,681,576,120,'#425773',11);
    p.box(37,-320,511,833,640,226,'#c76949',12);
    p.box(20,-334,706,875,668,61,'#ffb67a',12);
    p.box(103,-241,765,665,482,18,'#684e51',10);
    const arc=[[319,767],[331,1001],[504,1165],[753,1119],[909,933],[909,760]];
    const side=face(p,'y',p.sy*324);
    side.poly(arc,'#f29056',12);
    for(let j=0;j<arc.length-1;j++){
      const [ax,az]=arc[j],[bx,bz]=arc[j+1];
      if((bz-az)*p.dx*p.runPerRise>(bx-ax))continue;
      p.poly([[ax,-324,az],[bx,-324,bz],[bx,324,bz],[ax,324,az]],j%2?'#ffb271':'#ff9757',12);
    }
    for(const [x,z] of arc.slice(1,4))p.line([[785,p.sy*324,782],[x,p.sy*324,z]],'#c26342',14);
  }
  if(p.sx>0){walkingPose(p,'stroller');pram();}else{pram();walkingPose(p,'stroller');}
}

function stopDisplay(p){
  p.box(-150,-150,0,300,300,109,steel,13);
  p.cyl(0,0,109,81,1374,'#486a75',13);
  p.cyl(0,0,117,99,327,ink,8);
  p.box(-497,-117,1342,994,234,1132,'#345260',17);
  const f=face(p,'y',p.sy*117);
  if(p.sy>0){
    f.rect(-464,1381,928,1054,'#0e2733');
    f.rect(-464,2197,928,238,jade);
    f.text(0,2316,'누리공원',146);
    for(const [i,label] of ['271','502','08'].entries()){
      const z=2032-249*i;
      f.text(-263,z,label,147,i===2?'#8ce4aa':'#9adffc');
      f.text(192,z,['곧 도착','5분','12분'][i],125,i===0?yellow:'#ffeeaa');
      f.rect(-418,z-114,836,11,'#3c5964');
    }
  }else{
    f.rect(-401,1420,802,754,'#4a6b72',17);
    for(let i=0;i<6;i++)f.rect(-246,2266+i*25,492,12,dark);
    f.rect(-62,1540,124,51,ink);
  }
  p.box(-520,-145,2474,1040,290,56,'#28a198',12);
}
function platform(p){
  p.box(-3000,-1300,0,6000,2600,150,'sidewalkFill',19);
  for(let x=-3000;x<3000;x+=600){
    p.line([[x,-1295,150],[x,1295,150]],'sharedSeam',12);
    p.box(x,1080,150,600,220,0,'curbFill',10);
  }
  for(const y of [-700,-100,500,1080])p.line([[-3000,y,150],[3000,y,150]],'sharedSeam',13);
  for(let i=-4;i<4;i++){
    const x=i*300;
    p.box(x,721,150,300,300,0,'tactileFill',8);
    for(const u of [58,150,242])for(const v of [798,930])p.poly(p.ring(x+u,v,150,26,8),'#ce8d24',0);
  }
  p.line([[-2900,609,150],[2900,609,150]],jade,53);
  for(const x of [-1950,1950]){
    p.poly([[x-155,18,150],[x+155,18,150],[x,290,150]],jade,0);
    p.line([[x,-322,150],[x,50,150]],jade,116);
  }
}
function taxiStand(p){
  p.cyl(0,0,0,120,141,steel,13);
  p.cyl(0,0,141,69,1412,ink,11);
  for(const z of [247,376,505])p.cyl(0,0,z,72,61,yellow,5);
  p.box(-370,-99,1438,740,198,1142,ink,13);
  const f=face(p,'y',p.sy*99);
  f.rect(-329,1483,658,1055,yellow);
  f.text(0,2332,'TAXI',235,dark);
  f.rect(-329,1483,658,255,dark);
  f.text(0,1610,'택시 승차',123,paper);
  f.poly([[-239,1852],[-239,1963],[-187,2001],[-125,2127],[125,2127],[187,2001],[239,1963],[239,1852]],ink);
  f.poly([[-142,2004],[-95,2091],[95,2091],[142,2004]],ice);
  f.rect(-59,2127,118,39,ink);
  for(const x of [-168,168]){
    f.rect(x-35,1814,70,41,ink);
    f.rect(x-34,1901,68,29,paper);
  }
}
function subway(p){
  p.box(-1750,-2760,0,3500,5520,90,'#98a8ac',18);
  p.box(-1410,-2360,90,2820,4800,0,'#334a5b',9);
  const wall=sign=>{
    const x=sign*1550;
    p.box(x-152,-2640,91,304,5300,812,'#9daead',14);
    p.box(x-174,-2670,903,348,5360,83,ice,15);
    p.poly([[x,-2510,986],[x,2500,986],[x,2500,2598],[x,-2510,2598]],'glassFill',16,1,.41);
    for(const y of depth(p,[-2440,-831,830,2440]))p.box(x-68,y-68,986,136,136,1670,'#29706c',13);
    p.line([[x,-2577,1447],[x,2558,1447]],'#f7ffff',72);
    stroke(p,[[x-93*sign,2370,969],[x-93*sign,-2141,625]],steel,88);
  };
  wall(-p.sx);
  for(const i of depth(p,[0,1,2,3,4,5,6,7,8,9])){
    const y=-2300+i*451, z=97+i*17;
    p.poly([[-1368,y,z],[1368,y,z],[1368,y+410,z],[-1368,y+410,z]],'#8198a3',9,.42+i*.063);
    p.line([[-1355,y+388,z],[1355,y+388,z]],'#b1c1c9',29);
  }
  p.box(-1380,2227,90,2760,470,98,'#d3d9d5',16);
  p.line([[-1380,2280,188],[1380,2280,188]],yellow,99);
  stroke(p,[[0,-2210,145],[0,-941,460],[0,2140,1178],[0,2140,173]],steel,74);
  if(p.sy<0)p.box(-1470,-2590,90,2940,176,1727,'#367b78',16);
  wall(p.sx);
  const label=face(p,'y',p.sy*2586);
  p.box(-1660,p.sy>0?2376:-2586,2212,3320,210,496,'#0c685e',16);
  label.rect(-1591,2260,414,390,yellow);
  label.text(-1384,2455,'3',276,ink);
  label.text(143,2469,'누리공원역',275);
  const arc=i=>[-1800+i*300,3200-477*((i-6)/6)**2];
  for(const i of across(p,Array.from({length:12},(_,j)=>j))){
    const [a,za]=arc(i),[b,zb]=arc(i+1);
    p.poly([[a,-2800,za],[b,-2800,zb],[b,2800,zb],[a,2800,za]],'glassFill',6,.78+i*.023,.84);
  }
  for(const y of [-2800,-840,840,2800]){
    const path=Array.from({length:13},(_,i)=>{const [x,z]=arc(i);return [x,y,z];});
    stroke(p,path,'#4e8988',69);
  }
  for(const x of [-1775,1775])p.line([[x,-2800,2723],[x,2800,2723]],'#406a77',75);
}
function fence(p){
  for(const a of [-1740,-580,580]){
    for(let i=1;i<7;i++){
      const x=a+i*166;
      stroke(p,[[x,0,279],[x,0,932]],steel,32,10);
    }
    const f=face(p,'y',p.sy*18);
    f.rect(a+377,508,406,155,'#1b8076',10);
    f.rect(a+455,572,250,26,ice);
  }
  for(const z of [241,921])p.box(-1740,-36,z,3480,72,66,'metalFill',12);
  for(const x of across(p,[-1740,-580,580,1740])){
    p.box(x-60,-88,0,120,176,94,ink,10);
    p.box(x-44,-44,94,88,88,963,'#427175',11);
    p.cyl(x,0,827,53,47,yellow,7);
    p.cyl(x,0,1057,59,43,'#bdd2cd',8);
  }
}
function bench(p){
  const wood=['#d38b48','#df9f58','#d9934e'];
  for(const x of across(p,[-770,770])){
    p.box(x-48,-257,0,96,557,59,ink,11);
    for(const y of [-192,201])p.box(x-33,y-33,59,66,66,342,'#335962',9);
    stroke(p,[[x,-243,346],[x,-285,844]],steel,56);
  }
  const seat=()=>{
    for(const i of across(p,[0,1,2])){
      for(const y of depth(p,[-193,-66,61,188])){
        p.box(-900+605*i,y,384,589,118,77,wood[i],10);
      }
    }
  };
  const rest=()=>{
    for(const z of [568,743])p.box(-900,-307,z,1800,84,157,'#dd9953',11);
  };
  if(p.sy>0){rest();seat();}else{seat();rest();}
  for(const x of [-838,838])stroke(p,[[x,-229,661],[x,194,661],[x,194,435]],'#43596d',47);
}
function bin(p){
  p.box(-483,-219,0,966,438,92,ink,12);
  for(const i of across(p,[-1,1])){
    const x=i*253;
    p.box(x-243,-232,92,486,464,804,'#b5c9c8',12);
    const f=face(p,'y',p.sy*232);
    const col=i<0?'#187465':'#3a6891';
    f.rect(x-183,184,366,653,'#e7eeea',9);
    f.rect(x-168,588,336,171,col);
    f.text(x,676,i<0?'재활용':'일반',82);
    for(const z of [247,292,337])f.rect(x-107,z,214,18,steel);
    p.box(x-248,-241,896,496,482,104,col,14);
    p.box(x-235,-222,1000,470,444,80,ice,11);
    p.box(x-159,-111,1080,318,222,0,dark,11);
  }
}
function bikeRack(p){
  for(const y of [-320,320]){
    p.box(-1215,y-62,0,2430,124,62,steel,12);
    for(const x of [-1156,1156])p.cyl(x,y,62,32,15,ice,7);
  }
  for(const x of across(p,[-877,-292,292,877])){
    for(const delta of across(p,[-62,62])){
      const a=x+delta;
      stroke(p,[[a,-322,65],[a,-322,668],[a,-207,787],[a,-28,787],[a,123,606],[a,323,65]],'#b3cbd0',46);
      stroke(p,[[a,-316,308],[a,205,308]],steel,22);
    }
    p.box(x-95,-199,736,190,149,84,jade,8);
  }
}

// Faceted crowns with a lighter upper plane. Seeded offsets keep every view stable.
function crown(p,x,y,z,r,h,c){
  const a=p.ring(x,y,z+h*.24,r*.88,8), b=p.ring(x,y,z+h*.62,r,8);
  const t=p.ring(x,y,z+h,r*.49,8), base=p.ring(x,y,z,r*.52,8);
  const edges=Array.from({length:8},(_,i)=>i).sort((i,j)=>(b[i][0]-b[j][0])*p.dx+(b[i][1]-b[j][1])*p.dy);
  for(const i of edges){
    const j=(i+1)%8;
    const toward=((a[i][0]+a[j][0]-x*2)*p.dx+(a[i][1]+a[j][1]-y*2)*p.dy)>0;
    if(toward){
      p.poly([base[i],base[j],a[j],a[i]],c,0,.65);
      p.poly([a[i],a[j],b[j],b[i]],c,0,.76+(i%3)*.04);
    }
    p.poly([b[i],b[j],t[j],t[i]],c,0,1-(i%3)*.045);
  }
  p.poly(t,c,0,1.12);
}
function planter(p){
  p.box(-569,-241,0,1138,482,80,'#697b7b',11);
  p.box(-620,-289,80,1240,578,456,'#d6c2a7',14);
  p.box(-640,-310,484,1280,620,95,'#f0e5cb',12);
  p.box(-563,-237,579,1126,474,0,'#715440',6);
  for(const [x,y] of farFirst(p,[[-431,6],[-223,-52],[18,-68],[259,10],[429,-12],[-111,121],[178,119]])){
    const n=Math.floor(Math.abs(x)/12);
    crown(p,x,y,581,151,190+n%5*20,n%2?leaf:lime);
    const z=860+n%4*24;
    p.line([[x,y,731],[x,y,z]],leaf,19);
    for(let k=0;k<5;k++){
      p.cyl(x+Math.cos(k*tau/5)*42,y+Math.sin(k*tau/5)*42,z-13,36,27,n%2?'#fa7658':paper,0);
    }
    p.cyl(x,y,z+12,24,16,yellow,0);
  }
}
function treeGrate(p){
  // Four separate sections leave space at the centre for a trunk.
  for(const sign of [-1,1]){
    p.box(-800,sign>0?244:-800,0,1600,556,44,'#617978',11);
    p.box(sign>0?244:-800,-244,0,556,488,44,'#617978',11);
  }
  for(let i=0;i<4;i++){
    const a=i*Math.PI/2;
    const point=(u,v)=>[u*Math.cos(a)-v*Math.sin(a),u*Math.sin(a)+v*Math.cos(a),44];
    for(let j=-5;j<=5;j++){
      const x=j*132;
      const inner=Math.max(294,Math.abs(x)+48);
      p.line([point(x,inner),point(x,740)],'#203f44',46);
    }
    for(const d of [249,774])p.line([point(-d,d),point(d,d)],'#b2c5bd',22);
    p.line([point(270,270),point(760,760)],'#91aaa8',21);
  }
}
function treeSupport(p){
  const points=farFirst(p,[[-669,0],[0,-669],[669,0],[0,669]]);
  for(const [x,y] of points){
    p.cyl(x,y,0,55,215,'#83613c',8);
    stroke(p,[[x,y,121],[x*.265,y*.265,1525]],'#b98548',91);
    stroke(p,[[x*.322,y*.322,1312],[x*.270,y*.270,1489]],'#6b5036',99);
  }
  for(const z of [1300,1455])p.line(p.ring(0,0,z,213,16).concat([[213,0,z]]),ink,49);
}
// Plants that go on from one piece to the next. `p.joined` tells the sides that
// touch a piece of the same kind (1 +x, 2 +y, 4 -x, 8 -y) and which of the three
// patterns to use, so that a long row does not repeat itself every two metres.
// Both draw their own outer line, 'outerStroke', and leave it out where they go on.
const patterns=3;
function chance(seed){
  let n=Math.imul(seed+1,2654435761)>>>0;
  return ()=>{
    n=(n+0x6d2b79f5)>>>0;
    let t=Math.imul(n^n>>>15,1|n);
    t=t+Math.imul(t^t>>>7,61|t)^t;
    return ((t^t>>>14)>>>0)/4294967296;
  };
}
// Leaves stand out in small bows between a and b. The line comes back to zero at
// both ends, which is where the next piece begins.
function bows(rnd,a,b,wide,high){
  const n=Math.max(1,Math.round((b-a)/wide)),cuts=[a];
  for(let i=1;i<n;i++)cuts.push(a+(b-a)*(i+(rnd()-.5)*.62)/n);
  cuts.push(b);
  return cuts.slice(1).map((to,i)=>({from:cuts[i],to,high:high*(.6+rnd()*.7)}));
}
const along=(list,steps=4)=>list.flatMap(({from,to,high},i)=>
  Array.from({length:steps+(i===list.length-1)},(_,k)=>[from+(to-from)*k/steps,high*Math.sin(Math.PI*k/steps)]));
// A row of shrubs grown together: a round back, leafy bows and the stems below.
const hedgeSection=[[-205,250],[-312,330],[-352,580],[-318,820],[-205,975],[0,1020],[205,975],[318,820],[352,580],[312,330],[205,250]];
function hedge(p){
  const {sides=0,pattern=0}=p.joined||{},rnd=chance(pattern*31+7);
  const open=s=>!(sides&(s>0?1:4)),reach=s=>s*(open(s)?1030:1106);
  const near=p.sy,side=Math.abs(p.dy)>.12,facing=s=>open(s)&&s*p.dx>.12;
  // World offset for a step across the picture, to push a line outwards.
  const push=(q,right,up)=>[q[0]+p.dy*right/1.732,q[1]-p.dx*right/1.732,q[2]+up/p.lift];
  const flat=([x,y,z])=>[(x*p.dy-y*p.dx)*.866,(x*p.dx+y*p.dy)*.5*p.groundScale-z*p.lift];
  // Round shrubs side by side: the back dips where two of them meet, never at the
  // end of a piece. There the back is level, so every pattern goes on into every other.
  const [cuts,tall]=[[[-560,470],30],[[-330,640],-45],[[-690,260],55]][pattern];
  const swell=x=>{
    const [a,b]=cuts,dip=165,c=(a+b)/2;
    if(x>a&&x<b)return tall-(tall+dip)*Math.abs((x-c)*2/(b-a))**2.4;
    const far=x<a?(x+1100)/(a+1100):(1100-x)/(1100-b);
    return -dip*Math.max(0,Math.min(1,far))**2.4;
  };
  // The ends are round as well.
  const all=[-1,1].flatMap(s=>hedgeSection.map(([y,z])=>({s,q:[reach(s)-(open(s)?s*(Math.abs(y)*.22+Math.max(0,z-820)*.55):0),y,z]}))).map(v=>({...v,at:flat(v.q)}));
  const order=all.slice().sort((a,b)=>a.at[0]-b.at[0]||a.at[1]-b.at[1]);
  const turn=(o,a,b)=>(a.at[0]-o.at[0])*(b.at[1]-o.at[1])-(a.at[1]-o.at[1])*(b.at[0]-o.at[0]);
  const half=list=>list.reduce((h,v)=>{while(h.length>1&&turn(h.at(-2),h.at(-1),v)<=1)h.pop();h.push(v);return h},[]).slice(0,-1);
  const hull=[...half(order),...half(order.reverse())];
  // Group the outline into its long sides and its two ends, so that the bows
  // run on across the short edges of the section.
  const first=hull.findIndex((v,k)=>v.s!==hull.at(k-1).s),ring=[...hull.slice(first),...hull.slice(0,first)];
  const body=[],outer=[];
  let run=null;
  const stretch=(list,shown,wide,high,grown)=>{
    const far=[0];
    for(let i=1;i<list.length;i++)far.push(far[i-1]+Math.hypot(list[i].at[0]-list[i-1].at[0],list[i].at[1]-list[i-1].at[1]));
    const l=far.at(-1);
    if(l<1)return;
    const line=along(bows(rnd,0,l,wide,high),5).map(([t,h])=>{
      let i=1;
      while(i<far.length-1&&far[i]<t)i++;
      const u=(t-far[i-1])/(far[i]-far[i-1]),v=list[i-1],w=list[i],k=1/(far[i]-far[i-1]);
      const q=v.q.map((c,j)=>c+(w.q[j]-c)*u);
      if(grown)q[2]+=swell(q[0])-swell(list[0].q[0])*(1-t/l)-swell(list.at(-1).q[0])*t/l;
      return push(q,(w.at[1]-v.at[1])*k*h,(w.at[0]-v.at[0])*k*h);
    });
    body.push(...line);
    if(!shown){run=null;return}
    if(!run)outer.push(run=[]);
    run.push(...line);
  };
  let cap=[ring[0]],ridge=[0,1020];
  for(let k=1;k<=ring.length;k++){
    const v=ring[k%ring.length];
    if(k<ring.length&&v.s===cap[0].s){cap.push(v);continue}
    stretch(cap,open(cap[0].s),255,72);
    const low=cap.at(-1).q[2]<400&&v.q[2]<400;
    stretch([cap.at(-1),v],true,low?230:205,low?46:62,!low);
    if(!low)ridge=[v.q[1],v.q[2]];
    cap=[v];
  }
  if(outer.length>1&&run===outer.at(-1)&&open(ring[0].s))outer[0]=[...outer.pop(),...outer[0]];
  // Stems stand in pairs, bent towards each other, and go up into the leaves.
  for(let i=0;i<4;i++)for(const side of [-1,1]){
    const x=-825+i*550+side*(52+rnd()*26)+(rnd()-.5)*60,y=near*(70+rnd()*50),lean=side*46;
    const foot=[[x-30,y,0],[x+30,y,0],[x+lean+24,y,420],[x+lean-24,y,420]];
    p.poly(foot,'#8a6b47',0);
    p.line([foot[3],foot[0],foot[1],foot[2]],'#5f452c',15);
  }
  p.poly(body,'#7fb963',0);
  const on=(s,t)=>{ // a place on the near side, t from the hem to the ridge
    const k=Math.min(4.999,t*5),i=Math.floor(k),[a,b]=[hedgeSection[10-i],hedgeSection[9-i]];
    return [s,near*(a[0]+(b[0]-a[0])*(k-i)),a[1]+(b[1]-a[1])*(k-i)];
  };
  if(side){
    const x0=reach(-1),x1=reach(1);
    p.poly([[x0,near*205,265],[x1,near*205,265],[x1,near*312,330],[x1,near*352,580],...along(bows(rnd,x0,x1,310,70)).reverse().map(([x,h])=>[x,near*325,780+h]),[x0,near*352,580],[x0,near*312,330]],'#5c9c57',0);
  }
  // A clump of leaves is a few bows that lean on each other, higher in the middle.
  const clump=(at,w,n,line=14)=>{
    const points=[];
    for(let k=0;k<n;k++)for(let j=0;j<6;j++){
      const t=Math.PI*j/5,u=(k-(n-1)/2)*w*.9,rise=-Math.abs(k-(n-1)/2)*w*.34;
      points.push(at(u-Math.cos(t)*w*.47,rise+Math.sin(t)*w*.5));
    }
    p.line(points,'#33633d',line);
  };
  const rows=[[.2,150,2,.72],[.4,165,3,.8],[.66,185,3,.86],[.9,170,2,.55]];
  if(side)rows.forEach(([t,w,n,often],j)=>{
    const count=j%2?4:5,gap=2040/count;
    for(let i=0;i<count;i++){
      const x=-1020+gap*(i+.5)+(rnd()-.5)*gap*.38,size=w*(.85+rnd()*.3),q=on(x,Math.min(.97,t+(rnd()-.5)*.1));
      if(rnd()>often||Math.abs(x)+size*n*.45>1080||t>.5&&cuts.some(c=>Math.abs(c-x)<230))continue;
      clump((u,v)=>push(q,u,v),size,n);
    }
  });
  // Below a dip the leaves of the nearer shrub stand in front of the other.
  if(side)cuts.forEach((x,i)=>{
    const turn=(i+pattern)%2?1:-1,q=[x,ridge[0],ridge[1]+swell(x)],n=3+(i+pattern)%2,points=[];
    for(let k=0;k<n;k++)for(let j=0;j<(k===n-1?6:5);j++){
      const t=k+j/5,out=Math.sin(Math.PI*j/5)*44;
      points.push(push(q,turn*(t*t*17-out),12-t*112-out*.25));
    }
    p.line(points,'#33633d',16);
  });
  // Beyond the ridge only the upper bows of a few clumps show.
  for(let i=0;i<3;i++){
    const x=-700+i*690+(rnd()-.5)*230;
    if((i+pattern)%3&&cuts.every(c=>Math.abs(c-x)>260))clump((u,v)=>push([x,-near*150,985],u,v),140+rnd()*30,2,12);
  }
  for(const s of [-1,1])if(facing(s))for(const [y,z,w,n] of [[-90,400,150,2],[120,600,165,2],[-70,800,150,2]])
    clump((u,v)=>push([reach(s)-s*60,y+(rnd()-.5)*4,z],u,v),w,n);
  for(const line of outer)p.line(line,'outerStroke',20);
}
// A lawn: short fine blades all over, closer together in some places than in others.
function grass(p){
  const {sides=0,pattern=0}=p.joined||{},rnd=chance(pattern*17+3),r=1250,top=44;
  const right=(q,n,z=0)=>[q[0]+p.dy*n/1.414,q[1]-p.dx*n/1.414,q[2]+z];
  const frame=[[1,0],[0,1],[-1,0],[0,-1]],body=[],outer=[];
  let run=null;
  frame.forEach(([a,b],i)=>{
    const joined=sides&(1<<i),out=r+(joined?6:0),z=a*p.dx+b*p.dy>1e-6?0:top;
    const line=[-r,r].map(t=>[a*out-b*t,b*out+a*t,z]);
    body.push(...line);
    if(joined){run=null;return}
    if(!run)outer.push(run=[]);
    run.push(...line);
  });
  if(outer.length>1&&run===outer.at(-1)&&!(sides&1))outer[0]=[...outer.pop(),...outer[0]];
  else if(outer.length===1&&!sides)outer[0].push(outer[0][0]);
  p.poly(body,'#93c873',0);
  for(let i=0;i<7;i++){
    const x=(rnd()-.5)*1700,y=(rnd()-.5)*1700,w=200+rnd()*190;
    p.poly(p.ring(x,y,top,w,9).map(([u,v,z],k)=>[u+(k%2?34:-26),v+(k%3?-22:30),z]),i%2?'#9fd17d':'#86bd68',0);
  }
  // Short blades side by side, a few to a patch, with quiet ground between the patches.
  const seats=[];
  for(let tries=0;seats.length<17&&tries<3000;tries++){
    const x=(rnd()-.5)*2060,y=(rnd()-.5)*2060;
    if(seats.every(([u,v])=>Math.hypot(u-x,v-y)>430))seats.push([x,y]);
  }
  const blades=[];
  seats.forEach(([x,y],i)=>{
    const n=4+(i+pattern)%3,lean=(rnd()-.4)*30;
    for(let k=0;k<n;k++){
      const u=k-(n-1)/2,deep=(k%2?46:-30)+(rnd()-.5)*46,q=right([x+p.dx*deep/1.414,y+p.dy*deep/1.414,top],u*66+(rnd()-.5)*22);
      if(Math.max(Math.abs(q[0]),Math.abs(q[1]))>1190)continue;
      const h=(108-Math.abs(u)*15)*(.8+rnd()*.4),bend=lean+u*9;
      blades.push([q,right(q,bend*.3,h*.55),right(q,bend,h)]);
    }
  });
  blades.sort(([a],[b])=>a[0]*p.dx+a[1]*p.dy-b[0]*p.dx-b[1]*p.dy)
    .forEach((line,i)=>p.line(line,i%6===4?'#d3e78f':'#478750',9));
  for(const line of outer)p.line(line,'outerStroke',20);
}

// The flat floors of the courts and the playground. What stands on them comes
// as separate drawings, so that people pass in front of a hoop and behind it.
const arc=(x,y,r,from,to,n=24)=>Array.from({length:n+1},(_,i)=>{
  const a=from+(to-from)*i/n;
  return [x+r*Math.cos(a),y+r*Math.sin(a),0];
});
const plate=(p,x,y,w,d,c,line=22)=>p.poly([[x-w/2,y-d/2,0],[x+w/2,y-d/2,0],[x+w/2,y+d/2,0],[x-w/2,y+d/2,0]],c,line);
const mark=(p,path)=>p.line(path,'innerStroke',60);
function basketballFloor(p){
  plate(p,0,0,38000,25000,'buildingFill');
  plate(p,0,0,28000,15000,'buildingFill',60);
  for(const s of [-1,1]){
    const at=x=>s*(14000-x),turn=s<0?0:Math.PI,open=Math.acos(1415/6750);
    plate(p,at(2900),0,5800,4900,'roofFill',60);
    mark(p,arc(at(5800),0,1800,turn-Math.PI/2,turn+Math.PI/2));
    const three=arc(at(1575),0,6750,turn-open,turn+open,36);
    mark(p,[[at(0),three[0][1],0],...three,[at(0),three.at(-1)[1],0]]);
  }
  mark(p,[[0,-7500,0],[0,7500,0]]);
  mark(p,arc(0,0,1800,0,tau));
}
function futsalFloor(p){
  plate(p,0,0,45000,25000,'sidewalkFill');
  plate(p,0,0,40000,20000,'vegetationFill',80);
  mark(p,[[0,-10000,0],[0,10000,0]]);
  mark(p,arc(0,0,3000,0,tau,36));
  p.poly(p.ring(0,0,0,130,12),'innerStroke',0);
  for(const s of [-1,1]){
    const x=s*20000,turn=s<0?0:Math.PI,q=Math.PI/2;
    // The area is a quarter circle of 6 m around each post, joined by a line.
    mark(p,[...arc(x,-s*-1500,6000,turn-q,turn,12),...arc(x,s*-1500,6000,turn,turn+q,12)]);
    p.poly(p.ring(s*14000,0,0,130,12),'innerStroke',0);
  }
}
function playFloor(p){
  const rounded=(x,y,w,d,r)=>[[1,1],[-1,1],[-1,-1],[1,-1]].flatMap(([a,b],i)=>arc(x+a*(w/2-r),y+b*(d/2-r),r,i*Math.PI/2,(i+1)*Math.PI/2,8));
  p.poly(rounded(0,0,16000,12000,2200),'buildingFill');
  p.poly(rounded(-3350,-1900,8500,5400,2000),'roofFill');
  p.poly(rounded(4300,-1300,5600,5400,2000),'roofFill');
}
function basketballHoop(p){
  const rim=()=>{
    const ringAt=(z,r)=>p.ring(0,1225,z,r,16),top=ringAt(3050,225),low=ringAt(2620,140);
    for(let i=0;i<16;i+=2)p.line([top[i],low[(i+1)%16]],'innerStroke',10);
    p.line([...top,top[0]],red,38);
  };
  const board=()=>{
    p.box(-900,800,2900,1800,50,1050,'metalFill',16);
    if(p.sy>0)p.line([[-295,851,3050],[295,851,3050],[295,851,3500],[-295,851,3500],[-295,851,3050]],'innerStroke',30);
  };
  const post=()=>{
    p.box(-230,-1490,0,460,460,110,'metalFill',12);
    p.box(-90,-1350,110,180,180,3200,'metalFill',14);
    for(const z of [2700,3130])stroke(p,[[0,-1200,z],[0,790,z+330]],steel,70);
  };
  for(const part of p.sy>0?[post,board,rim]:[rim,board,post])part();
}
function goal(p){
  const front=520,foot=-520,back=-120,high=2000,x=1540;
  const net=(corners,across,up)=>{
    p.poly(corners,'glassFill',10,1,.35);
    const [a,b,c,d]=corners,mix=(q,r,t)=>q.map((n,i)=>n+(r[i]-n)*t);
    for(let i=1;i<across;i++)p.line([mix(a,b,i/across),mix(d,c,i/across)],'innerStroke',8);
    for(let i=1;i<up;i++)p.line([mix(a,d,i/up),mix(b,c,i/up)],'innerStroke',8);
  };
  const side=s=>net([[s*x,foot,0],[s*x,front,0],[s*x,front,high],[s*x,back,high]],3,5);
  const rear=()=>net([[-x,foot,0],[x,foot,0],[x,back,high],[-x,back,high]],8,5);
  const roof=()=>net([[-x,back,high],[x,back,high],[x,front,high],[-x,front,high]],8,2);
  const frame=()=>stroke(p,[[-x,front,0],[-x,front,high+40],[x,front,high+40],[x,front,0]],paper,80);
  if(p.sy>0){rear();side(-p.sx);side(p.sx);roof();frame();}
  else{frame();side(-p.sx);side(p.sx);rear();roof();}
}
// 1.8 m up and down again at 32 degrees.
function slide(p){
  const tower=-1200,deck=1800;
  const ladder=()=>{
    for(const y of depth(p,[-280,280]))stroke(p,[[-2540,y,0],[tower-600,y,deck],[tower-600,y,deck+650]],steel,50);
    for(let i=1;i<6;i++)stroke(p,[[-2540+740*i/6,-280,deck*i/6],[-2540+740*i/6,280,deck*i/6]],steel,46);
  };
  const house=()=>{
    const posts=farFirst(p,[-1,1].flatMap(a=>[-1,1].map(b=>[tower+a*570,b*570])));
    const post=([x,y])=>p.box(x-45,y-45,0,90,90,3000,'metalFill',12);
    const rail=y=>p.box(tower-525,y-30,deck+80,1050,60,560,'roofFill',14);
    post(posts[0]);rail(-570*p.sy);
    p.box(tower-600,-600,deck-120,1200,1200,120,'metalFill',14);
    post(posts[1]);post(posts[2]);rail(570*p.sy);post(posts[3]);
    const eave=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([a,b])=>[tower+a*760,b*690,3000]);
    for(const i of [0,1,2,3].sort((a,b)=>{
      const near=k=>(eave[k][0]+eave[(k+1)%4][0]-2*tower)*p.dx+(eave[k][1]+eave[(k+1)%4][1])*p.dy;
      return near(a)-near(b);
    }))p.poly([eave[i],eave[(i+1)%4],[tower,0,3500]],'roofFill',16,i%2?.9:1);
  };
  const chute=()=>{
    const path=[[-600,deck],[1960,200],[2460,200]];
    const strip=(y,low,top,c)=>p.poly([...path.map(([x,z])=>[x,y,z+low]),...path.slice().reverse().map(([x,z])=>[x,y,z+top])],c,14);
    for(const y of depth(p,[-200,200]))stroke(p,[[2200,y,0],[2200,y,200]],steel,50);
    strip(-280*p.sy,-60,190,'metalFill');
    p.poly([...path.map(([x,z])=>[x,-280,z]),...path.slice().reverse().map(([x,z])=>[x,280,z])],'glassFill',14);
    strip(280*p.sy,-60,190,'metalFill');
  };
  for(const part of p.sx>0?[ladder,house,chute]:[chute,house,ladder])part();
}
function swing(p){
  const top=2400;
  const legs=x=>{for(const y of depth(p,[-800,800]))stroke(p,[[x,y,0],[x,0,top]],steel,80);};
  const seat=x=>{
    for(const u of [-210,210])p.line([[x+u,0,top],[x+u,0,470]],'innerStroke',22);
    p.box(x-250,-110,420,500,220,50,'roofFill',14);
  };
  const [far,near]=across(p,[-1,1]);
  legs(far*1600);seat(far*750);seat(near*750);
  stroke(p,[[-1600,0,top],[1600,0,top]],steel,90);
  legs(near*1600);
}

module.exports={
  'vehicle.truck':truck,'vehicle.bicycle':bicycle,'vehicle.motorcycle':motorcycle,
  'people.standing':p=>walkingPose(p,'stand'),'people.running':p=>walkingPose(p,'run'),
  'people.sitting':p=>seated(p,false),'people.wheelchair':p=>seated(p,true),'people.stroller':stroller,
  'transit.bus_stop.display':stopDisplay,'transit.bus_stop.platform':platform,
  'transit.taxi_stand':taxiStand,'transit.subway_entrance':subway,
  'street_furniture.fence':fence,'street_furniture.bench':bench,'street_furniture.bin':bin,
  'street_furniture.bike_rack':bikeRack,'street_furniture.planter':planter,
  'street_furniture.basketball_floor':basketballFloor,'street_furniture.futsal_floor':futsalFloor,
  'street_furniture.play_floor':playFloor,'street_furniture.basketball_hoop':basketballHoop,
  'street_furniture.goal':goal,'street_furniture.slide':slide,'street_furniture.swing':swing,
  'landscape.tree_grate':treeGrate,'landscape.tree_support':treeSupport,
  'landscape.hedge':hedge,'landscape.grass':grass
};
