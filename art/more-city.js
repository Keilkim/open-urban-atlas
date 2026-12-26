'use strict';

// Modular facades share a local horizontal axis and vertical z axis.
// Thin trim is painted on that plane so distant walls stay behind windows.
const ink='#374f58', sea='#247c80', deep='#12595c', mint='#67c9ad', blue='#297fa8';
const white='#fff6df', sand='#f5d2a2', sun='#ffbd46', red='#d25a39', coral='#ee8455';
const steel='metalFill', glass='windowFill', wall='buildingFill', roof='roofFill';
const sin=Math.sin, cos=Math.cos, tau=2*Math.PI;

function face(p,axis,plane) {
  const x=axis==='x', sign=x?p.sx:p.sy;
  const V=(u,z,out=0)=>x?[plane+sign*out,u,z]:[u,plane+sign*out,z];
  const poly=(vertices,c,w=0)=>p.poly(vertices.map(pt=>V(...pt)),c,w);
  const R=(u,z,w,h,c,l=0,out=0)=>poly([[u,z,out],[u+w,z,out],[u+w,z+h,out],[u,z+h,out]],c,l);
  const L=(pts,c,w)=>p.line(pts.map(v=>V(...v)),c,w);
  const T=(u,z,text,size,c,out=0)=>p.text(...V(u,z,out),text,size,c,axis);
  const B=(u,z,w,h,d,c,line=18)=>p.box(...V(u,z,sign<0?d:0),x?d:w,x?w:d,h,c,line);
  const disk=(u,z,r,c,w=0,n=18)=>poly(Array.from({length:n},(_,j)=>[u+r*cos(tau*j/n),z+r*sin(tau*j/n)]),c,w);
  return {R,L,T,B,disk,poly};
}
const front=(p,d)=>face(p,'y',p.sy*d/2);
const side=(p,w)=>face(p,'x',p.sx*w/2);
function pane(f,u,z,w,h,n,t=35,c=glass) {
  f.R(u,z,w,h,c,t);
  f.R(u,z+h*.86,w,h*.14,c===glass?'#548691':'#cca46b');
  f.poly([[u+w*.08,z],[u+w*.3,z+h*.86],[u+w*.45,z+h*.86],[u+w*.23,z]],c===glass?'#b9ebdf':'#ffeaac');
  for(let i=1;i<n;i++) f.L([[u+w*i/n,z],[u+w*i/n,z+h]],ink,t);
}
function entry(f,x,w,h,d) {
  f.R(x-w/2,0,w,h,deep,39);
  pane(f,x-w*.39,140,w*.78,h-295,2,60);
  f.R(x+92,670,60,490,white);
  f.B(x-w*.62,h+18,w*1.24,184,d,white,36);
}
function flatRoof(p,w,d,z) {
  p.box(-w/2,-d/2,z,w,d,195,white,53);
  p.box(-w/2+171,-d/2+171,z+195,w-342,d-342,42,roof,40);
}
function lift(p,x,y,z,w,d,h) {
  p.box(x,y,z,w,d,h-169,wall,32);
  const f=face(p,'y',p.sy>0?y+d:y);
  if(p.sy>0) f.R(x+w*.31,z,w*.38,h*.77,sea,33);
  else for(let i=0;i<3;i++) f.R(x+w*.2,z+h*(.3+i*.1),w*.6,h*.045,ink);
  p.box(x-96,y-96,z+h-169,w+192,d+192,169,steel,32);
}
// Seams of the roof about `seam` apart.
function gable(p,w,d,eave,top,color,shadow,seam) {
  const x=w/2,y=d/2,t=top-76,seams=Math.round(w/seam);
  for(const s of [-p.sy,p.sy]) {
    p.poly([[-x,0,t],[x,0,t],[x,s*y,eave],[-x,s*y,eave]],s>0?color:shadow,48);
    for(let i=1;i<seams;i++){
      const u=w*i/seams-x;
      p.line([[u,0,t],[u,s*y,eave]],shadow,36);
    }
  }
  for(const s of [-1,1])p.line([[p.sx*x,0,t],[p.sx*x,s*y,eave]],white,110);
  p.line([[-x,0,t],[x,0,t]],shadow,147);
}
function apartment(p) {
  p.box(-10000,-4650,0,20000,9300,34104,wall,91);
  const f=front(p,9300), g=side(p,20000);
  // Each strip is drawn once; vertical mullions span several storeys.
  g.R(-4440,0,2340,34104,'#649c9d');
  g.R(-2100,0,286,34104,sun);
  g.T(875,28430,'103',2430,deep);
  for(let i=0;i<12;i++)g.R(-4020,670+i*2840,1520,1690,glass,62);
  for(const sign of [-1,1]) {
    const x=sign*5410-3810;
    f.R(x,0,7620,34104,p.sy>0?'#d7dfce':'#e5b687');
    for(let i=0;i<12;i++) {
      const z=i*2840;
      f.R(x+196,z+624,7228,1780,(i+(sign>0?3:0))%9===0?'#ffd688':glass,69);
      f.R(x+196,z+2048,7228,324,'#608e99');
      f.R(x-90,z+70,7800,325,white,37);
    }
    for(let j=1;j<6;j++) f.R(x+1210*j,0,j===3?267:82,34104,j===3?white:ink);
  }
  f.R(-1360,0,2720,34104,sea,60);
  for(let i=1;i<12;i++)f.R(-845,i*2840+505,1690,1680,'#b4e1d9',42);
  if(p.sy>0)entry(f,0,2610,2720,300);
  else f.R(-980,0,1970,2400,deep,72);
  flatRoof(p,20600,9900,34104);
  lift(p,-2350,-1460,34341,4700,2920,1759);
}
function house(p) {
  const {widthMm,depthMm,heightMm}=p.size,w=widthMm-600,d=depthMm-720,floors=1+Math.round((heightMm-4590)/2750);
  const wallTop=2780+(floors-1)*2750;
  p.box(-w/2,-d/2,0,w,d,wallTop,wall,53);
  for(const [f,u,main] of [[front(p,d),w/2,true],[side(p,w),d/2,false]]) {
    const isFront=main&&p.sy>0;
    f.R(-u,0,u*2,2680,main?'#d37954':'#a45239',28);
    f.R(-u,0,u*2,302,'#957f72');
    f.B(-u,2640,u*2,176,185,white,36);
    const n=Math.max(2,Math.round(2*u/(main?3880:3050))),bay=2*u/n,hw=bay-(main?1570:1280);
    for(let i=0;i<n;i++) {
      const at=-u+(i+.5)*bay,left=at-hw/2,last=i===n-1;
      for(let k=1;k<floors;k++){
        const z=(k-1)*2750;
        pane(f,left,3300+z,hw,1510,3,51);
        f.B(left-115,3180+z,hw+230,140,166,sand);
      }
      if(isFront&&last) entry(f,at,1670,2180,326);
      else pane(f,left,708,hw,1340,2,50,last?'#ffcb6b':glass);
    }
    f.R(-u,wallTop-240,u*2,240,deep);
  }
  const g=side(p,w);
  g.poly([[-d/2,wallTop],[0,wallTop+1734],[d/2,wallTop]],'#e2b782',45);
  g.disk(0,wallTop+610,314,glass,66);
  g.L([[-294,wallTop+610],[294,wallTop+610]],white,48);
  gable(p,widthMm,depthMm,wallTop-20,heightMm,'#376d7c','#224953',760);
}
function office(p) {
  p.box(-6900,-5460,0,13800,10920,24850,ink,84);
  for(const [f,half,bays] of [[front(p,10920),6900,8],[side(p,13800),5460,6]]) {
    f.R(-half+150,0,2*half-300,24850,glass);
    const tone=bays===6?'#548995':'#61a6af';
    for(let j=0;j<bays;j++){
      const x=-half+j*half*2/bays, w=half*2/bays;
      if(j%3===0)f.R(x,0,w,24850,tone);
    }
    f.poly([[-half*.87,0],[-half*.14,24850],[half*.17,24850],[-half*.56,0]],'#b8e7df');
    for(let i=0;i<8;i++) {
      f.R(-half,i*3100,2*half,540,ink);
      f.R(-half,i*3100+555,2*half,122,'#b0cabe');
      if(i%3===1)f.R(-half+half*2/bays,i*3100+680,2*half/bays,2300,'#f5d291');
    }
    for(let i=1;i<bays;i++)f.R(-half+2*half*i/bays-74,0,148,24850,ink);
    f.R(half-566,0,475,24850,white);
    if(bays===8&&p.sy===1)entry(f,0,3570,2520,140);
  }
  flatRoof(p,14100,11200,24850);
  lift(p,-5600,-3320,25087,5460,3410,1313);
  for(let i=0;i<2;i++) {
    p.box(1720,480+i*1470,25087,3390,1160,795,white,54);
    for(let j=0;j<2;j++)p.cyl(2640+1520*j,1060+i*1470,25882,374,94,steel,32);
  }
}
function school(p) {
  const {widthMm,depthMm,heightMm}=p.size,w=widthMm-500,d=depthMm-720,floors=Math.round((heightMm-1200)/3300),top=3300*floors;
  p.box(-w/2,-d/2,0,w,d,top,'#ce7353',72);
  const f=front(p,d),s=side(p,w);
  // The stair stands in the middle, with rows of classrooms on both sides.
  const wing=w/2-2400,rooms=Math.max(1,Math.round(wing/8800)),room=wing/rooms,ends=Math.max(2,Math.round(d/4240));
  for(let i=0;i<floors;i++){
    const z=i*3300;
    f.R(-w/2,z,w,420,sand);
    s.R(-d/2,z,d,420,'#eab282');
    for(const sign of [-1,1])for(let j=0;j<rooms;j++){
      const wide=room-1500,x=(2400+room*(j+.5)-80)*sign-wide/2;
      pane(f,x,z+930,wide,1790,Math.max(3,Math.round(wide/1217)),75);
      f.B(x-90,z+804,wide+180,141,156,white);
    }
    for(let j=0;j<ends;j++)pane(s,(j-(ends-1)/2)*(d/ends-40)-1290,z+1100,2580,1550,2,77);
  }
  f.B(-2400,0,4800,top,201,wall,65);
  const center=front(p,d+402);
  if(p.sy>0){
    entry(center,0,3160,2610,147);
    center.R(-1820,3190,3640,1240,deep);
    center.T(0,3810,'학교',820,white);
    for(let i=0;i<(floors>3?floors-2:0);i++)pane(center,-1330,4880+i*2160,2660,1580,3,70);
    if(floors>2){
      const z=top-2320;
      center.disk(0,z,1610,deep,42,32);center.disk(0,z,1420,white,59,32);
      for(let i=0;i<12;i++){
        const a=tau*i/12;
        center.L([[1190*cos(a),z+1190*sin(a)],[1310*cos(a),z+1310*sin(a)]],ink,75);
      }
      center.L([[-570,z+490],[0,z],[850,z+600]],ink,132);
      center.disk(0,z,148,coral);
    }
  } else for(let i=0;i<floors;i++)pane(center,-1390,950+i*3300,2780,1530,2,80);
  flatRoof(p,widthMm,depthMm,top);
  lift(p,-2160,-1560,top+237,4320,2950,963);
}
// The still picture of a public building. The ones that people place are drawn
// by app/civic.js.
function hall(p) {
  p.box(-15000,-10000,0,30000,16800,12000,wall,72);
  const y=-1600;
  const windows=(g,shift,span,count)=>{
    for(let i=0;i<3;i++){
      g.R(shift-span/2,i*4000+3700,span,300,steel,30);
      for(let j=0;j<count;j++)pane(g,shift+span*((j+.14)/count-.5),i*4000+1000,span*.72/count,1900,3,40);
    }
  };
  const F=face(p,'y',y+p.sy*8400),S=face(p,'x',p.sx*15000);
  windows(F,0,30000,7);
  windows(S,y,16800,4);
  if(p.sy>0){
    p.box(-4600,6800,0,9200,2900,300,'sidewalkFill',36);
    F.R(-4300,300,8600,5200,glass,60);
    entry(F,0,2600,2900,60);
    for(const x of [-4900,4500])p.box(x,6800,0,400,2500,6400,steel,45);
    p.box(-4900,6800,6400,9800,2500,1500,steel,60);
    face(p,'y',9300).T(0,7150,'주민센터',900,'#374f58',8);
  }
  p.box(-14600,-9600,12000,29200,16000,0,roof,36);
  lift(p,-9000,-6400,12000,4600,3600,2300);
}
function industrial(p) {
  const {widthMm,depthMm,heightMm}=p.size,w=widthMm-660,d=depthMm-700,eave=heightMm-2110,up=eave-5790;
  p.box(-w/2,-d/2,0,w,d,eave,'#adc7c6',56);
  const f=front(p,d),s=side(p,w),ribs=Math.round(w/819),sideRibs=Math.round(d/825);
  for(let i=1;i<ribs;i++) f.R(-w/2+i*Math.round(w/ribs),0,64,eave,'#77969d');
  for(let i=1;i<sideRibs;i++) s.R(-d/2+i*Math.round(d/sideRibs),0,55,eave,'#6e8d99');
  s.R(-d/2,0,d,741,ink);
  f.R(-w/2,0,w,741,ink);
  const doors=Math.max(1,Math.round(w/7100)),apart=Math.round(w/doors)-270;
  for(let j=0;j<doors;j++){
    const x=(j-(doors-1)/2)*apart-2420;
    if(p.sy>0){
      f.R(x-230,0,5300,4700,ink,54);
      f.R(x,0,4840,4370,'#7294a4');
      for(let i=1;i<10;i++)f.R(x,i*446,4840,50,'#d9e1ce');
      f.B(x-360,4650,5560,384,282,sun,65);
    }else pane(f,x,3140+up,4840,1310,4,75);
  }
  const wide=d-1740;
  pane(s,-wide/2,3310+up,wide,1260,Math.round(wide/1166),66);
  s.poly([[-d/2,eave],[0,eave+2034],[d/2,eave]],'#96b7b6',41);
  for(let i=0;i<4;i++) s.R(-1020,eave+350+i*162,2040,83,ink);
  gable(p,widthMm,depthMm,eave,heightMm,'#507998','#31586f',1400);
}
function storefront(p){
  p.box(-2850,-275,0,5700,373,3100,ink,33);
  const f=face(p,'y',p.sy>0?98:-275);
  for(const x of [-1800,0,1800]) {
    pane(f,x-842,201,1684,2280,2,47);
    if(x) {
      for(let i=0;i<3;i++){
        const c=[coral,sun,mint];
        for(let j=0;j<6;j++)f.R(x-730+j*258,376+319*i,197,252,c[(i+j)%3],12);
        f.R(x-780,330+i*319,1560,51,ink);
      }
    }
  }
  f.R(94,845,61,462,white,16);
  f.R(-418,1590,836,353,deep);
  f.T(0,1766,'24시',236,white);
  f.R(-2850,2530,5700,477,sea);
  f.R(-2850,2570,5700,94,sun);
  if (p.sy>0)f.B(-2850,2990,5700,110,177,mint);
}
function tank(p) {
  p.cyl(0,0,0,970,145,steel,23);
  p.cyl(0,0,145,975,1830,'#55c2bd',29);
  for(const z of [308,875,1440,1840])p.cyl(0,0,z,1025,100,'#85dbcf',19);
  p.cyl(0,0,1975,933,89,'#54a5ab',17);
  p.cyl(0,0,2064,427,158,deep,14);
  p.cyl(0,0,2222,485,88,'#8bddd1',19);
  p.box(-129,-68,2200,258,136,110,deep,18);
}
function antenna(p) {
  p.box(-414,-409,0,828,818,118,steel);
  for(const x of [-1,1]) for(const y of [-1,1])
    p.line([[337*x,337*y,110],[0,0,719]],ink,43);
  p.cyl(0,0,108,64,2320,steel,15);
  p.cyl(0,0,1930,92,145,coral,16);
  p.box(-990,-36,2383,1980,72,80,steel,17);
  for(let j=0;j<7;j++) {
    const x=j*300-900, h=725-j*65;
    p.line([[x,-h,2463],[x,h,2463]],ink,43);
  }
  p.box(-46,-48,2463,92,96,317,white,16);
}
function stairs(p) {
  p.box(-1460,-1110,0,2920,2220,2350,wall,38);
  const f=front(p,2220), s=side(p,2920);
  if(p.sy>0){
    f.R(-647,0,1294,2090,ink,26);
    f.R(-582,0,1164,2010,sea);
    pane(f,-398,1190,796,545,1,29);
    f.R(359,804,78,239,sun);
    f.B(-713,2110,1426,91,187,white);
  } else pane(f,-790,1120,1580,724,2,39);
  s.R(-655,940,1310,796,ink);
  for(let i=0;i<6;i++) s.R(-610,1010+i*124,1220,55,steel);
  p.box(-1560,-1300,2350,3120,2600,230,roof,35);
}
function railing(p) {
  for(const x of [-1700,-567,567,1700]) {
    p.box(x-85,-80,0,170,160,74,steel,12);
    p.box(x-35,-35,74,70,70,1001,white,13);
  }
  for(let i=1;i<18;i++)if(i%6!==0)p.line([[-1700+i*3400/18,0,204],[-1700+i*3400/18,0,1075]],steel,37);
  p.box(-1740,-31,168,3480,62,80,steel,13);
  p.box(-1785,-59,1075,3570,118,85,deep,17);
}
function airCon(p) {
  for(const x of [-325,325])p.box(x-51,-224,0,102,448,60,steel,11);
  p.box(-458,-214,60,916,428,615,'#ecefe9',14);
  const f=front(p,428), s=side(p,916);
  if(p.sy>0){
    f.disk(-128,374,256,ink,9,32);
    for(let j=0;j<5;j++){
      const a=tau*j/5,pt=(b,r)=>[-128+r*cos(a+b),374+r*sin(a+b)];
      f.poly([pt(0,38),pt(0,214),pt(.73,205),pt(.35,72)],'#7b9799');
    }
    for(let j=0;j<13;j++) {
      const u=(j-6)*36, h=Math.sqrt(246**2-u**2);
      f.L([[u-128,374-h],[u-128,374+h]],'#ccd8d3',9);
    }
    f.disk(-128,374,55,white,9);
    f.R(210,506,179,51,blue);
    for(let j=0;j<5;j++)f.R(212,175+j*51,165,14,ink);
  }else {
    f.R(-401,117,802,476,ink);
    for(let i=0;i<13;i++)f.R(-374+60*i,121,21,466,steel);
  }
  for(let i=0;i<9;i++) s.R(-145,141+i*53,290,24,steel);
  p.box(-466,-223,675,932,446,45,white,13);
}
function awning(p) {
  p.box(-1600,-580,747,3200,95,133,deep,14);
  for(const x of [-1460,1460])p.line([[x,-541,791],[x,-541,120],[x,526,241]],ink,34);
  const cloth=()=>{
    for(let i=0;i<11;i++){
      const a=-1600+3200*i/11,b=a+3200/11, c=i%2?white:coral;
      p.poly([[a,-523,877],[b,-523,877],[b,580,236],[a,580,236]],c,9);
    }
  };
  const edge=()=>{
    for(let i=0;i<11;i++){
      const a=-1600+3200*i/11,b=a+3200/11,c=i%2?white:red;
      p.poly([[a,580,236],[b,580,236],[b,580,65],[(a+b)/2,580,0],[a,580,65]],c,11);
    }
  };
  if(p.sy<0)edge();
  cloth();
  if(p.sy>0)edge();
}
function storeSign(p) {
  p.box(-1755,-123,0,3510,246,930,deep,28);
  const f=front(p,246);
  if(p.sy>0){
    f.R(-1674,77,3348,780,white);
    f.T(365,464,'꽃가게',506,deep);
    for(let i=0;i<6;i++) f.disk(-1100+180*cos(i*tau/6),466+180*sin(i*tau/6),119,coral,0,12);
    f.disk(-1100,466,132,sun,15);
  }else for(const x of [-1390,1390])f.R(x-77,0,154,930,steel,11);
}
function wayfinding(p) {
  p.cyl(0,0,0,200,98,steel,14);
  p.cyl(0,0,98,134,217,deep,13);
  p.cyl(0,0,315,66,2185,ink,12);
  const names=['시장','도서관','공원'];
  for(let j=0;j<3;j++){
    const z=1370+j*347,s=j===1?-1:1;
    p.box(-565,-84,z,1130,168,306,[sea,blue,deep][j],15);
    const f=front(p,168);
    f.T(-95*s,z+153,names[j],176,white);
    f.L([[285*s,z+153],[463*s,z+153]],white,25);
    f.L([[379*s,z+225],[463*s,z+153],[379*s,z+81]],white,25);
  }
  p.cyl(0,0,2395,84,105,sun,13);
}
function address(p) {
  p.box(-310,-27,0,620,54,360,'#215d97',10);
  const f=front(p,54);
  if(p.sy>0){
    f.L([[-282,24],[282,24],[282,333],[-282,333],[-282,24]],white,7);
    f.T(0,254,'한빛길',87,white);
    f.T(0,111,'12',146,white);
  } else for(const x of [-213,213]) f.R(x-21,47,42,269,steel,8);
}
function banner(p) {
  for (const x of [-2250,2250]) p.cyl(x,0,35,50,1095,steel,10);
  for (const z of [66,1024])p.line([[-2250,0,z],[2250,0,z]],deep,57);
  const f=face(p,'y',0);
  f.poly([[-2170,1070],[-820,1016],[900,1037],[2170,1070],[2170,65],[0,0],[-2170,65]],white,24);
  for(const sign of [-1,1]) {
    f.poly([[sign*2190,1058],[sign*1600,1058],[sign*1820,64],[sign*2190,64]],sign<0?coral:mint);
    f.disk(sign*1910,570,97,sun);
  }
  if(p.sy>0) {
    f.T(0,611,'동네 장터',470,deep);
    f.R(-1090,176,2180,81,coral);
  }
  for(const x of [-2170,2170]) for(const z of [73,1028]) f.disk(x,z,42,ink,8);
}
function wire(p) {
  for(let i=-1;i<=1;i++) {
    const path=Array.from({length:25},(_,j)=>{
      const t=j/12-1;
      return [3700*t,i*220,90+i*90+460*t*t];
    });
    p.line(path,i===0?steel:ink,i===0?32:46);
  }
}
function poleBox(p) {
  if(p.sy>0) p.box(-166,-260,0,332,152,940,steel,17);
  p.box(-296,-115,61,592,362,804,'#dce3d7',18);
  const f=face(p,'y',p.sy>0?247:-115);
  if(p.sy>0){
    f.R(-238,117,476,680,white,15);
    f.R(137,360,36,142,ink);
    f.R(-150,584,300,88,sea);
    for(let i=0;i<3;i++)f.R(-155,192+i*47,310,19,steel);
  }
  for(const z of [161,671]) {
    side(p,592).B(-133,z,390,67,14,steel,10);
    if(p.sy>0) f.B(-310,z,620,67,13,steel,10);
  }
  if (p.sy<0) p.box(-166,-260,0,332,152,940,steel,17);
}
function cabinet(p) {
  p.box(-735,-450,0,1470,900,175,'#979f94',22);
  p.box(-683,-409,175,1366,818,1360,'#b3cdc1',23);
  const f=front(p,818),s=side(p,1366);
  for(const x of [-323,323]){
    f.R(x-301,235,602,1246,'#d2decd',16);
    for(let i=0;i<5;i++) f.R(x-196,329+i*65,392,28,'#718a84');
    if(p.sy>0){
      f.R(x-Math.sign(x)*213-23,844,46,182,ink);
      f.R(x-146,1160,292,169,deep);
      f.T(x,1244,'전기',97,white);
    }
  }
  for(let i=0;i<6;i++)s.R(-297,953+i*74,594,30,ink);
  p.box(-716,-434,1535,1432,868,105,sea,17);
}
function hydrant(p) {
  p.cyl(0,0,0,219,110,ink,17);
  p.cyl(0,0,110,189,97,red,14);
  p.cyl(0,0,207,148,35,'#e34030',14);
  p.cyl(0,0,242,166,72,sun,13);
  const outlet=sign=>p.box(sign>0?94:-313,-94,440,219,188,187,red,15);
  outlet(-p.sx);
  p.cyl(0,0,314,148,454,'#e34030',14);
  outlet(p.sx);
  side(p,626).disk(0,535,88,white,15,10);
  p.cyl(0,0,768,210,88,red,15);
  p.cyl(0,0,856,167,92,'#f76847',13);
  p.cyl(0,0,948,77,102,red,14);
}
function camera(p) {
  p.box(-81,-192,0,162,297,59,steel,11);
  p.cyl(0,-66,59,59,94,ink,8);
  p.box(-157,-277,153,314,509,251,'#ebf1df',11);
  const f=face(p,'y',p.sy>0?232:-277),s=side(p,314);
  if(p.sy>0) {
    f.R(-134,176,268,216,ink,11);
    f.disk(0,280,93,steel,6);
    f.disk(0,280,68,'#153946',6);
    f.disk(-25,307,20,'#85d5ee');
  }else f.R(-111,215,222,130,steel,11);
  s.R(-193,313,189,45,sea);
  for(let i=0;i<4;i++)s.R(-185+49*i,212,20,58,ink);
  p.box(-176,-300,404,352,600,48,white,9);
}
function vent(p) {
  p.box(-1420,-985,0,2840,1970,272,'#abab9b',24);
  p.box(-1350,-907,272,2700,1814,1000,ink,20);
  for(const [f,half] of [[front(p,1814),1350],[side(p,2700),907]]) {
    for(let i=0;i<6;i++) f.B(-half+66,345+149*i,2*half-132,75,41,'#99b1ac',12);
    f.B(-37,278,74,982,52,steel,11);
    f.R(-half,272,68,1000,steel);
  }
  p.box(-1418,-975,1272,2836,1950,128,'#bbcec0',23);
}
module.exports={
  'building.apartment':apartment, 'building.house':house, 'building.office':office,
  'building.school':school, 'building.public':hall, 'building.industrial':industrial, 'building.storefront':storefront,
  'building.rooftop.tank':tank, 'building.rooftop.antenna':antenna,
  'building.rooftop.stairs':stairs, 'building.rooftop.railing':railing,
  'building.air_conditioner':airCon, 'building.awning':awning,
  'signage.store':storeSign, 'signage.wayfinding':wayfinding,
  'signage.address':address, 'signage.banner':banner,
  'utility.wire':wire, 'utility.pole_attachment':poleBox,
  'utility.cabinet':cabinet, 'utility.hydrant':hydrant,
  'utility.camera':camera, 'utility.vent':vent
};
