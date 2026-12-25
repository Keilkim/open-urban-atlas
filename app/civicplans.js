// The public buildings. W, F and B are the half width, the front and the back
// of the ground they take; every sill, step and door is in millimetres.
// Sizes named in a law are given with it, the others are chosen for the drawing.
(function(root){
'use strict'
const {plans}=root.AtlasCivic
const n=Math.round,clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
const upper=(f,{base,step,floors},look)=>floors>1&&f.windows({z:base,step,floors:floors-1,...look})

// 주민센터: a glass entrance two floors high in a white frame, a long ramp and flags.
plans.community_center=(g,{body,units,solar,porch,canopy,flags,box})=>{
 const {w,d,W,F,B,top,base,step,floors}=g
 const y=F-clamp(d*.2,2600,3600),wide=clamp(w*.32,4000,9000),x=-W*.1
 const high=floors>1?base+step*.62:base-250,size=clamp(w*.032,520,1000),side=clamp(w*.012,250,420)
 const main=body(-W,W,B,y,0,top,{face(f){
  if(f.where==='front'){
   const u=W+x,half=wide/2+side
   f.windows({a:400,b:u-half,z:0,pitch:3400,share:.72,h:1700,cols:3})
   f.windows({a:u+half,b:w-400,z:0,pitch:3400,share:.72,h:1700,cols:3})
   if(floors>1)for(const [a,b] of [[300,u-half],[u+half,w-300]])f.windows({a,b,z:base,pitch:4200,share:.86,h:1900,cols:4})
   if(floors>2)f.windows({a:300,b:w-300,z:base+step,step,floors:floors-2,pitch:4200,share:.86,h:1900,cols:4})
   f.glazing(u-half+100,u+half-100,300,high,{bar:.5})
   f.door(u,300,2600)
  }else{
   f.windows({z:0,pitch:4200,share:.55,h:1700,cols:3})
   upper(f,g,{a:300,b:f.span-300,pitch:4200,share:.86,h:1900,cols:4})
  }
  for(let i=1;i<floors;i++)f.band(base+(i-1)*step-120,300,'trim')
 }})
 units(main,{fans:w>=18000?0:1})
 if(w>=18000)solar(W*.12,W*.86,B+(y-B)*.34,B+(y-B)*.9,top)
 porch(x,wide,y,F-y)
 // The frame stands in front of the ramp, which comes in between it and the wall.
 for(const s of [-1,1])box(x+s*(wide/2+side/2)-side/2,x+s*(wide/2+side/2)+side/2,y+1500,F-700,0,high,{fill:'trim',part:'portal'})
 canopy(x-wide/2-side,x+wide/2+side,y,F-700,high,{thick:size*1.8,fill:'trim',face:f=>f.where==='front'&&f.text('주민센터',f.span/2,high+size*.4,size)})
 if(w>=18000)flags(-W+900,F-900,w>=26000?3:2)
 return x
}

// 실내체육관: one big hall with high windows under a wide vault, and a low
// front wing with the way in. The hall is as high as the law's table says.
plans.gymnasium=(g,{body,wing,extrude,porch,canopy,sign})=>{
 const {w,d,W,F,B,top}=g
 const deep=clamp(d*.08,2400,3000),y=F-deep,low=clamp(d*.15,3600,5600),back=y-low,front=4600
 body(-W+500,W-500,B+500,back,0,top,{top:null,face(f){
  const span=f.span,count=Math.max(3,n(span/5200)),bay=span/count
  f.band(0,900,'steel','plinth')
  for(let j=0;j<=count;j++)f.rect(clamp(j*bay-170,0,span-340),900,340,top-900,'trim',.6,'pilaster')
  for(let j=0;j<count;j++)f.rect(j*bay+500,top*.6,bay-1000,top*.24,'pane',.88,'clerestory')
  for(let j=0;j<count;j++){
   for(const r of [1,2,3])f.line(j*bay+500+(bay-1000)*r/4,top*.6,0,top*.24,.6,'mullion')
   f.line(j*bay+500,top*.72,bay-1000,0,.6)
  }
 }})
 const half=(back-B-500)/2+500,mid=(B+back+500)/2,rise=half*.2,arch=[]
 for(let i=0;i<=12;i++){const t=1-i/6;arch.push([mid+half*t,top+450+rise*(1-t*t)])}
 extrude('x',-W,W,[[mid-half,top],[mid+half,top],...arch],{fill:'roof',ends:'trim',out:true,curved:true,ribs:2600,part:'vault'})
 wing(-W+500,W-500,back,y,0,front,{face(f){
  if(f.where!=='front'){f.windows({z:0,h:2200});return}
  const u=f.span/2,half=clamp(w*.16,3600,9000)
  f.windows({a:600,b:u-half-600,z:0,pitch:3600,share:.7,h:2200,cols:3})
  f.windows({a:u+half+600,b:f.span-600,z:0,pitch:3600,share:.7,h:2200,cols:3})
  f.glazing(u-half,u+half,300,front-500)
  for(const s of [-1,1])f.door(u+s*2100,300,2400)
 }})
 const wide=clamp(w*.3,7600,16000)
 porch(0,wide,y,deep)
 canopy(-wide/2-600,wide/2+600,y,F-150,3700,{posts:w>=40000?4:3})
 sign(0,y,front,'체육관',clamp(w*.034,1000,1700))
}
plans.gymnasium.bareRoof=true
// 체육시설의 설치·이용에 관한 법률 시행규칙 별표 1: the ceiling is 12.4, 12.8
// or 13.5 m high in halls of 1,864, 2,196 and 2,472 m2.
plans.gymnasium.high=(w,d)=>w*d<2e9?12400:w*d<2.3e9?12800:13500

// 119안전센터: a row of tall garage doors and a tower for drying hoses.
// 소방청사 부지 및 건축기준에 관한 규정: a garage storey is at least 5 m high,
// engines stand 2 m apart and 1.8 m from the walls, the tower takes 10 x 6 m
// and is 9 or 12 m high.
plans.fire_station=(g,{body,wing,box,units,porch,canopy})=>{
 const {W,F,B,w,top,base,floors}=g
 const y=F-1500,x=W-6000,bays=Math.max(1,Math.floor((w-6000-1600)/4500)),high=floors>1?12000:9000
 const main=body(-W,x,B,y,0,top,{face(f){
  if(f.where==='front'){
   const pitch=f.span/bays
   for(let i=0;i<bays;i++){
    const u=pitch*(i+.5)-1850,h=4300
    f.rect(u-150,0,4000,h+150,'trim',.9,'jamb')
    f.rect(u,0,3700,h,'red',.95,'garage-door')
    for(let j=1;j<6;j++)f.line(u,h*j/6,3700,0,.6)
    f.rect(u+300,h*.5+120,3100,h/6-240,'pane',.7,'storefront')
    f.line(u+1850,h*.5+120,0,h/6-240,.6,'mullion')
   }
   if(floors>1)f.text('119',Math.min(3200,f.span*.2),base+500,1700,6)
   upper(f,g,{a:floors>1?Math.min(6400,f.span*.4):0,b:f.span-400,pitch:3000,share:.7,h:1700})
   return
  }
  f.windows({z:0,pitch:4200,share:.5,sill:2900,h:1300,cols:3})
  upper(f,g,{pitch:3600,share:.6,h:1700})
 }})
 units(main,{fans:1})
 box(-W,x,y,F-300,base-560,base-160,{fill:'red',cap:'roof',part:'canopy',out:true})
 wing(x,W,B,B+10000,0,high,{part:'hose-tower',face(f){
  for(let z=3000;z<=high;z+=3000){
   f.rect(f.span*.24,z-2300,f.span*.52,1500,z===high?'shade':'pane',.85,z===high?'opening':'pane')
   f.band(z-260,180,'trim')
  }
  if(f.where==='front'||f.where==='right')for(const s of [-1,1])f.line(f.span*.12+s*170,3000,0,high-3300,.8,'ladder')
  if(f.where==='front'||f.where==='right')for(let z=3200;z<high-300;z+=420)f.line(f.span*.12-170,z,340,0,.6,'ladder')
 }})
 box(x+400,W-400,B+400,B+9600,high,high+500,{fill:'red',cap:'roof',part:'tower-cap'})
 const lobby=F-2400
 if(lobby-B>11500)wing(x,W,B+10000,lobby,0,3900,{face(f){
  if(f.where==='front'){f.door(1900,150,2000);f.windows({a:3300,b:5800,z:150,pitch:2600,share:.8,h:1500})}
  else f.windows({z:0,h:1500})
 }})
 porch(x+1900,2700,lobby,2100,{rise:150})
 canopy(x+300,W-300,lobby,F-500,3000,{thick:220})
 return x+1900
}

// 지구대·파출소: small, with a lamp over the canopy and a blue band.
plans.police_box=(g,{body,units,porch,canopy,sign,box,round,flags})=>{
 const {w,d,W,F,B,top,base,step,floors}=g
 const y=F-clamp(d*.2,2000,3200),name=w>=30000?'경찰서':floors>2?'지구대':'파출소',large=w>=30000
 const wide=large?9000:3600,x=large?0:-W+wide/2+1100
 const main=body(-W,W,B,y,0,top,{face(f){
  if(f.where==='front'){
   const u=W+x
   f.glazing(u-wide/2,u+wide/2,150,base-700)
   f.door(u,150)
   f.windows({a:u+wide/2+300,b:w-300,z:0,pitch:3000,share:.76,h:1600,cols:3})
   if(large)f.windows({a:300,b:u-wide/2-300,z:0,pitch:3000,share:.76,h:1600,cols:3})
  }else f.windows({z:0,pitch:3200,share:.6,h:1500})
  f.band(base-560,720,'blue','sign-band')
  upper(f,g,{z:base+100,pitch:3000,share:.66,h:step-1900})
 }})
 units(main,{fans:large?2:1,core:w>=11000})
 porch(x,wide,y,F-y,{rise:150,lane:1300})
 const front=F-250,z=base-420,size=clamp(w*.055,640,1100)
 canopy(x-wide/2-500,x+wide/2+(large?500:1500),y,front,z,{posts:2,fill:'blue',thick:360})
 const s=x+(large?0:500)
 sign(s,front-280,z+360,name,size)
 box(s-240,s+240,front-470,front-230,z+360+size*1.6,z+460+size*1.6,{fill:'steel'})
 round(s,front-350,170,z+460+size*1.6,z+860+size*1.6,{fill:'red',tip:.75,part:'lamp'})
 flags(W-1300,F-600,1,6200)
 return x
}

// 경로당: a low house, a deck to sit on and a little pavilion for a porch.
plans.senior_center=(g,{body,gable,porch,sign,box})=>{
 const {w,d,W,F,B,top}=g
 const y=F-clamp(d*.3,2500,3200),wide=Math.min(3600,w*.34),x=0
 body(-W+450,W-450,B+450,y,0,top,{top:null,face(f){
  f.band(0,420,'trim','plinth')
  const u=W-450+x
  if(f.where==='front'){
   f.windows({a:300,b:u-wide/2-150,z:0,pitch:2600,share:.72,sill:600,h:1500,cols:4,frame:'wood'})
   f.windows({a:u+wide/2+150,b:f.span-300,z:0,pitch:2600,share:.72,sill:600,h:1500,cols:4,frame:'wood'})
   f.door(u,150,2000,2100)
  }else f.windows({z:0,pitch:3200,share:.5,h:1200})
  if(g.floors>1)f.windows({z:g.base,step:g.step,floors:g.floors-1,pitch:2800,share:.6,h:1400})
 }})
 gable('x',-W,W,B,y+350,top,(y+350-B)*.21,{ends:'wall',tiles:520})
 porch(x,wide,y,F-y,{rise:150,lane:1300})
 for(const u of [x-wide/2+150,x+wide/2-150])for(const v of [y+700,F-250])
  box(u-90,u+90,v-90,v+90,150,2450,{fill:'wood',part:'post'})
 gable('y',y+350,F,x-wide/2-250,x+wide/2+250,2450,900,{ends:'white',tiles:420,over(k){
  const a=wide/2-250
  if(k.front)k.area([[x-a*.75,F,2620],[x+a*.75,F,2620],[x,F,3280]],'wood',.7,'pediment')
 }})
 sign(x,F-30,1740,'경로당',440)
 const seat=x-wide/2-1900
 if(seat-1000>-W)box(seat-1000,seat+1000,F-2000,F-500,0,430,{fill:'wood',part:'seat',over(k){
  for(let i=1;i<6;i++)k.lines([[[seat-1000,F-2000+i*250,430],[seat+1000,F-2000+i*250,430]]],.5)
 }})
}
plans.senior_center.bareRoof=true

// 공중화장실: a way in on each side behind a screen, one wide door between.
plans.public_toilet=(g,{body,box,extrude})=>{
 const {W,F,B,top}=g,y=F-1900,floor=100,ramp=12*floor
 const wall=top-650,side=Math.min(W-1700,W*.62)
 body(-W+250,W-250,B+250,y,0,wall,{cap:'wall',top:null,face(f){
  f.band(0,360,'trim','plinth')
  if(f.where==='front'){
   const u=W-250
   for(const s of [-1,1])f.rect(u+s*side-650,floor,1300,2150,'shade',.9,'opening')
   f.rect(u-850,floor,1700,2200,'trim',.9,'entry')
   f.rect(u-650,floor,1300,2050,'pane',.8,'door')
   f.line(u+480,900,0,500,1.1,'handle')
  }else f.windows({z:0,pitch:1700,share:.5,sill:wall-900,h:560})
 }})
 // The strip of glass under the roof lets in light and keeps out looks.
 box(-W+350,W-350,B+350,y-100,wall,top-250,{fill:'glass',part:'clerestory',face(f){
  const count=Math.max(3,n(f.span/1100))
  f.rect(0,wall,f.span,400,'pane',.7,'clerestory')
  for(let i=1;i<count;i++)f.line(f.span*i/count,wall,0,400,.6)
 }})
 box(-W,W,B,F-700,top-250,top,{fill:'trim',cap:'roof',part:'roof',out:true,top(k,s){
  k.area([[s.x0+250,s.y0+250,top],[s.x1-250,s.y0+250,top],[s.x1-250,s.y1-250,top],[s.x0+250,s.y1-250,top]],'roof',.6)
 }})
 box(-W,W-ramp,y,F,0,floor,{fill:'slab',part:'landing'})
 extrude('y',y,F,[[W-ramp,0],[W,0],[W-ramp,floor]],{fill:'slab',part:'ramp'})
 for(const [s,person] of [[-1,man],[1,woman]]){
  const x=s*side-s*150
  box(x-1000,x+1000,F-420,F-280,floor,2050,{fill:s<0?'blue':'red',part:'screen',out:true,face:f=>f.where==='front'&&person(f)})
 }
}
plans.public_toilet.bareRoof=true
const figure=(f,parts)=>{
 f.rect(f.span/2-520,520,1040,1340,'white',.7,'sign')
 const u=f.span/2
 f.flush()
 for(const list of parts)f.shape(list.map(([a,z])=>[u+a,z]),'trim')
}
const head=Array.from({length:10},(_,i)=>[115*Math.cos(i*Math.PI/5),1620+115*Math.sin(i*Math.PI/5)])
const man=f=>figure(f,[head,[[-190,1450],[190,1450],[190,1030],[110,1030],[110,620],[-110,620],[-110,1030],[-190,1030]]])
const woman=f=>figure(f,[head,[[-110,1450],[110,1450],[270,900],[110,900],[110,620],[-110,620],[-110,900],[-270,900]]])

// 도서관: a tall reading room held out over the steps, with skylights.
plans.library=(g,{body,units,box,porch,canopy,sign,extrude})=>{
 const {w,d,W,F,B,top,base,floors}=g
 const deep=clamp(d*.2,2400,4200),y=F-deep,tall=floors>1,x1=tall?W*.36:W
 const x=tall?-W*.32:-W*.1,wide=clamp(w*.26,3600,7600)
 const slots=(f,z,h)=>{
  const count=Math.max(2,n(f.span/2100)),bay=f.span/count
  for(let i=0;i<count;i++)f.rect(bay*i+bay*.18,z,bay*.64,h,'pane',.88,'pane')
  for(let i=0;i<count;i++){
   for(let j=1;j<3;j++)f.line(bay*i+bay*.18,z+h*j/3,bay*.64)
   f.line(bay*(i+.5),z,0,h,.55)
  }
 }
 const main=body(-W,W,B,y,0,top,{face(f){
  if(f.where==='front'){
   f.glazing(W+x-wide/2-600,tall?W+x1-300:W+x+wide/2+600,300,base-500)
   if(!tall)for(const [a,b] of [[300,W+x-wide/2-800],[W+x+wide/2+800,w-300]])if(b-a>1500)f.windows({a,b,z:0,pitch:1900,share:.6,sill:600,h:base-1500})
   f.door(W+x,300,Math.min(2600,wide*.6))
   if(tall){
    // Clear of the reading room, which hides the wall beside it from one side.
    const free=Math.max(2600,W-x1-deep),size=clamp(free*.22,420,1500)
    f.text('도서관',w-free/2,top-size*2,size)
    f.windows({a:W+x1+300,b:w-300,z:0,pitch:3000,share:.7,h:1900,cols:3})
   }
   return
  }
  f.windows({z:0,pitch:3600,share:.6,h:1900,cols:3})
  if(!tall)return
  for(let i=1;i<floors;i++)f.band(base+(i-1)*g.step-150,300,'trim')
  f.windows({z:base,step:g.step,floors:floors-1,pitch:2100,share:.6,sill:600,h:g.step-1300})
 }})
 if(tall)box(-W,x1,y,F-300,base,top+500,{out:true,cap:'trim',part:'reading-room',top:(k,s)=>{
  k.area([[s.x0+300,s.y0+300],[s.x1-300,s.y0+300],[s.x1-300,s.y1-300],[s.x0+300,s.y1-300]].map(p=>[...p,s.z1]),'roof',.7,'terrace')
 },face(f){
  if(f.where==='back')return
  f.band(base,380,'trim')
  f.band(top,500,'trim')
  slots(f,base+800,top-base-1300)
 }})
 porch(x,wide,y,deep-(tall?300:0))
 if(!tall)canopy(x-wide/2-400,x+wide/2+400,y,F-300,base-500,{posts:2})
 if(!tall)sign(x,F-640,base-200,'도서관',560)
 // Upright glass faces away from the sun, as in a studio roof.
 const count=clamp(n(w/8000),1,4),from=B+d*.14,to=y-d*.24
 if(tall)for(let i=0;i<count;i++){
  const a=-W+w*(.5+i)/count*.72+w*.02,wide=w*.72/count*.5
  extrude('y',from,to,[[a-wide/2,top],[a+wide/2,top],[a-wide/2,top+1500]],{fill:'glass',cap:'roof',part:'skylight',ends:'trim',out:true})
 }
 units(tall?{...main,x0:W-w*.3}:main,{core:tall&&w>=20000,fans:1})
 return x
}

// 보건소: a green cross on a tall sign, and a canopy that an ambulance fits under.
plans.health_center=(g,{body,units,solar,porch,canopy,sign,box})=>{
 const {w,d,W,F,B,top,base,step,floors}=g
 const y=F-clamp(d*.24,2600,4200),wide=clamp(w*.24,3600,7000),x=w>=20000?-W*.2:-W+wide/2+1800
 const main=body(-W,W,B,y,0,top,{face(f){
  f.band(0,500,'steel','plinth')
  if(f.where==='front'){
   const u=W+x
   f.windows({a:300,b:u-wide/2-200,z:0,pitch:3600,share:.8,h:1600,cols:3})
   f.windows({a:u+wide/2+200,b:w-300,z:0,pitch:3600,share:.8,h:1600,cols:3})
   f.glazing(u-wide/2,u+wide/2,300,base-600)
   f.door(u,300,2600)
  }else f.windows({z:0,pitch:3600,share:.7,h:1600,cols:3})
  f.band(base-420,560,'green','sign-band')
  upper(f,g,{z:base+80,a:200,b:f.span-200,pitch:3600,share:.9,h:step-2100,cols:3})
  for(let i=2;i<floors;i++)f.band(base+(i-1)*step-150,260,'trim')
 }})
 units(main,{fans:w>=20000?0:1})
 if(w>=20000)solar(W*.1,W*.86,B+(y-B)*.34,B+(y-B)*.9,top)
 porch(x,wide,y,F-y,{lane:1500})
 const size=clamp(w*.034,560,1050),lid=base-900
 canopy(x-wide/2-500,x+wide/2+Math.min(4200,W-x-wide/2),y,F-150,lid,{posts:w>=20000?3:2,fill:'green'})
 sign(x,F-420,lid+300,w<20000&&floors<2?'보건지소':'보건소',size)
 const s=clamp(w*.055,900,1700),a=-W+300,z=top+s*.7
 box(a,a+s,y,y+Math.min(700,F-y-600),0,z,{fill:'white',part:'sign-tower',out:true,face(f){
  if(f.where==='back')return
  f.cross(f.span/2,z-s*.55,Math.min(f.span,s)*.72,'green')
 }})
 return x
}

// 우체국: a red band, a red letter box, and a door for the parcel vans.
plans.post_office=(g,{body,units,porch,canopy,sign,box})=>{
 const {w,d,W,F,B,top,base,step}=g
 const y=F-clamp(d*.2,2300,3200),dock=clamp(w*.3,4200,9000),wide=clamp(w*.24,3000,5600),x=-W+wide/2+clamp(w*.08,600,3000)
 const main=body(-W,W,B,y,0,top,{face(f){
  if(f.where==='front'){
   const u=W+x,gates=Math.max(1,Math.floor(dock/4000)),part=dock/gates
   f.glazing(Math.max(250,u-wide/2-500),w-dock-500,150,base-1000)
   f.door(u,150)
   for(let i=0;i<gates;i++){
    const a=w-dock+part*i+200,b=part-500,h=Math.min(3000,base-900)
    f.rect(a,0,b,h,'steel',.9,'shutter')
    for(let j=1;j<9;j++)f.line(a,h*j/9,b,0,.5)
   }
  }else f.windows({z:0,pitch:3400,share:.6,h:1500,cols:3})
  f.band(base-760,900,'red','sign-band')
  upper(f,g,{z:base+100,pitch:3000,share:.68,h:step-1950,cols:3})
 }})
 units(main,{fans:w>=22000?2:1})
 porch(x,wide,y,F-y,{rise:150,lane:1300})
 const size=clamp(w*.055,700,1200),z=base-1050,lid=Math.min(3300,base-700)
 canopy(-W+200,W-dock-200,y,F-700,z,{posts:2,fill:'trim'})
 sign(x+size*.6,F-900,z+300,'우체국',size)
 canopy(W-dock,W-100,y,y+1300,lid,{thick:220})
 const post=Math.min(x+wide/2+2900,W-dock-900)
 box(post,post+560,F-900,F-440,0,1150,{fill:'red',part:'letter-box',face:f=>f.where==='front'&&f.rect(110,820,340,90,'shade',.7,'slot')})
 return x
}

// A yard to play in, behind a low fence with a gap for the way in.
function playground({fence,box,extrude,pave},x,{W,F},wall,back,{swing=false}={}){
 fence([[-W+60,wall],[-W+60,F-60],[x-1200,F-60]])
 fence([[x+1200,F-60],[W-60,F-60],[W-60,wall]])
 const mid=(back+F)/2,a=x+2600,deep=Math.min(2300,(F-back)/2-120)
 // One path from the gate to the door and to the foot of the ramp.
 pave([[x-1500,wall],[x+4600,wall],[x+4600,back],[x+900,back],[x+900,F],[x-900,F],[x-900,back],[x-1500,back]])
 // The ground under what children may fall from is soft.
 box(a-500,W-700,mid-deep,mid+deep,0,40,{fill:'green',part:'soft-floor'})
 const top=1400,run=Math.min(3200,W-700-a-1900)
 for(const u of [a,a+1300])for(const v of [mid-650,mid+650])box(u-50,u+50,v-50,v+50,40,2500,{fill:'wood',part:'post'})
 box(a-60,a+1360,mid-710,mid+710,top-120,top,{fill:'wood',part:'deck'})
 extrude('y',mid-900,mid+900,[[a-250,2500],[a+1550,2500],[a+650,3250]],{fill:'red',ends:'red',part:'pitched-roof',out:true})
 extrude('y',mid-420,mid+420,[[a+1360,top-140],[a+1360+run,60],[a+1360+run,200],[a+1360,top]],{fill:'yellow',cap:'yellow',part:'slide'})
 const left=-W+700,right=x-1500
 if(right-left<2400)return
 if(swing){
  box(left,right,mid-1700,mid+1700,0,40,{fill:'green',part:'soft-floor'})
  for(const u of [left+300,right-300])box(u-50,u+50,mid-50,mid+50,40,2300,{fill:'wood',part:'post'})
  box(left+250,right-250,mid-50,mid+50,2300,2400,{fill:'wood',part:'beam',over(k){
   for(const t of [.33,.67]){
    const u=left+(right-left)*t
    k.lines([[[u-220,mid,2300],[u-220,mid,520]],[[u+220,mid,2300],[u+220,mid,520]]],.7)
    k.area([[u-260,mid-120,520],[u+260,mid-120,520],[u+260,mid+120,520],[u-260,mid+120,520]],'yellow',.8,'seat')
   }
  }})
 }else{
  box(left,right,mid-1500,mid+1500,0,260,{fill:'wood',part:'sand-pit',top(k){
   k.area([[left+200,mid-1300,260],[right-200,mid-1300,260],[right-200,mid+1300,260],[left+200,mid+1300,260]],'sand',.7,'sand')
  }})
 }
}

// 어린이집: a row of little houses behind a yard.
plans.daycare=(g,tools)=>{
 const {body,extrude,porch,canopy,sign}=tools
 const {w,d,W,B,top,base}=g
 // 영유아보육법 시행규칙 별표 1: 3.5 m2 of yard for each child.
 const y=B+d*.42,houses=clamp(n(w/5400),2,5),pitch=w/houses,x=-W+pitch*(Math.floor((houses-1)/2)+.5)
 body(-W,W,B,y,0,top,{top:null,face(f){
  if(f.where==='front'){
   for(let i=0;i<houses;i++){
    const u=pitch*(i+.5)
    if(Math.abs(u-W-x)<1){f.door(u,150,2000);continue}
    f.windows({a:u-pitch*.4,b:u+pitch*.4,z:0,pitch:9000,share:.8,sill:600,h:1700,cols:3,frame:['yellow','green','red'][i%3]})
   }
   upper(f,g,{pitch,share:.42,sill:700,h:1500,frame:'wood'})
  }else{
   f.windows({z:0,pitch:3400,share:.5,h:1400})
   upper(f,g,{pitch:3400,share:.5,h:1400})
  }
  f.band(base-160,260,'trim')
 }})
 for(let i=0;i<houses;i++){
  const a=-W+pitch*i,b=a+pitch
  extrude('y',B,y,[[a,top],[b,top],[(a+b)/2,top+pitch*.34]],{fill:['red','yellow','green'][i%3],ends:'wall',ribs:900,out:true,part:'pitched-roof',over(k){
   if(k.front)k.area(circle((a+b)/2,top+pitch*.12,pitch*.075).map(([u,v])=>[u,y,v]),'pane',.8,'attic-window')
  }})
 }
 porch(x,2700,y,2000,{rise:150,lane:1300})
 canopy(x-1700,x+1700,y,y+1700,2800,{posts:2,thick:220,inset:200})
 sign(x,y+1620,3020,'어린이집',560)
 playground(tools,x,g,y,y+2200)
 return x
}
plans.daycare.bareRoof=true
const circle=(x,y,r)=>Array.from({length:16},(_,i)=>[x+r*Math.cos(i*Math.PI/8),y+r*Math.sin(i*Math.PI/8)])

// 유치원: round windows and a little tower with a pointed roof.
plans.kindergarten=(g,tools)=>{
 const {body,round,porch,canopy,sign,units}=tools
 const {w,d,W,B,top,base,step,floors}=g
 // 고등학교 이하 각급 학교 설립·운영 규정 별표 2: 160 m2 of yard, and
 // 120 m2 and one more for each child from 41 children on.
 const y=B+d*.44,r=clamp(w*.13,1900,3000),x=-W+r*2+1900
 const main=body(-W,W,B,y,0,top,{face(f){
  const rows=Array.from({length:floors},(_,i)=>i?base+(i-1)*step:0)
  const count=Math.max(1,n(f.span/3300)),bay=f.span/count,front=f.where==='front'
  for(const [i,z] of rows.entries())for(let j=0;j<count;j++){
   const u=bay*(j+.5)
   if(front&&(u<W+x+1500&&(i===0||u<r*2+400)))continue
   f.shape(circle(u,z+1750,1050),['yellow','green','red'][(i+j)%3],.7,'frame')
   f.shape(circle(u,z+1750,820),'pane',.8,'pane')
   f.line(u-820,z+1750,1640,0,.6);f.line(u,z+930,0,1640,.6)
  }
  if(front)f.door(W+x,150,2000)
  f.band(base-160,260,'trim')
  f.band(top-300,300,'yellow')
 }})
 units({...main,x0:-W+r*2},{fans:1})
 // The tower grows out of the front wall, and its roof lies half on the flat one.
 const cx=-W+r+260,cy=y+r*.25
 round(cx,cy,r,0,top,{part:'tower',out:true,wall:y,over(k){
  // Each window bends with the wall and ends where that turns out of sight.
  const [low,high]=k.sight
  for(let i=0;i<floors;i++){
   const glass=circle(0,(i?base+(i-1)*step:0)+2000,620).map(([u,v])=>[clamp(u/r,low,high),v])
   if(glass.some(([a])=>a>low&&a<high))k.area(glass.map(([a,v])=>[cx+r*Math.sin(a),cy+r*Math.cos(a),v]),'pane',.9,'pane')
  }
 }})
 round(cx,cy,r+260,top,top+r*1.8,{fill:'red',tip:0,part:'cone',out:true})
 porch(x,2600,y,2000,{rise:150,lane:1300})
 canopy(x-1650,x+1650,y,y+1700,2800,{posts:2,thick:220,inset:200})
 sign(x,y+1620,3020,'유치원',600)
 playground(tools,x,g,y,y+r*1.25+900,{swing:true})
 return x
}

// 박물관·미술관: large closed blocks over a glass hall, with a work of art in front.
plans.museum=(g,{body,wing,units,porch,sign,round,box,extrude})=>{
 const {w,d,W,F,B,top,base,floors}=g
 const y=F-clamp(d*.24,2800,7000),wide=clamp(w*.2,3600,8000),x=-W*.08,tall=floors>1
 if(!tall){
  const main=body(-W,W,B,y,0,top,{face(f){
   const u=W+x
   if(f.where==='front'){f.glazing(u-wide/2,u+wide*.9,300,top-900);f.door(u,300,2200)}
   f.rect(f.where==='front'?f.span*.76:f.span*.42,900,900,top-2000,'pane',.9,'pane')
  }})
  units(main,{core:false,fans:1})
 }else{
  const cut=W*.3
  body(cut,W,B,y,0,top+2600,{face(f){
   if(f.where==='front'||f.where==='right')f.rect(f.span*.68,1200,900,top-1200,'pane',.9,'pane')
   for(let z=base;z<top+2000;z+=base*.62)f.line(0,z,f.span,0,.5,'joint')
  }})
  wing(-W+1400,cut,B+900,y-400,0,base,{top:null,face(f){
   if(f.where==='front'){
    f.glazing(0,f.span,300,base,{pitch:2400,bar:.62})
    f.door(W-1400+x,300,2800)
   }else f.glazing(400,f.span-400,300,base-300,{pitch:2400,bar:0})
  }})
  const lift=[-W,cut,B,y+Math.min(2200,(F-y)*.4)]
  wing(...lift,base,top,{part:'gallery',face(f){
   for(let z=base+1700;z<top;z+=1700)f.line(0,z,f.span,0,.5,'joint')
   if(f.where==='front'){f.rect(f.span*.1,base+1200,f.span*.3,top-base-2400,'pane',.95,'pane');f.line(f.span*.25,base+1200,0,top-base-2400,.6)}
   if(f.where==='front'){const size=clamp(f.span*.06,700,1500);f.text('미술관',f.span*.72,base+900,size)}
  }})
  const count=clamp(n(w*.6/6000),2,5)
  for(let i=0;i<count;i++){
   const a=-W+(cut+W)*(i+.4)/count,b=a+(cut+W)*.42/count
   extrude('y',B+d*.12,y-d*.16,[[a,top],[b,top],[a,top+1700]],{fill:'glass',cap:'roof',ends:'trim',part:'skylight',out:true})
  }
 }
 porch(x,wide,y,Math.min(F-y,4200),{side:tall&&x+wide/2+3600>W*.3?-1:1})
 if(!tall)sign(x-wide*.5-1400,F-300,300,'미술관',620)
 const a=W*.62,z=F-1500
 if(w>=26000){
  box(a-1500,a+1500,z-1000,z+1000,0,350,{fill:'slab',part:'plinth'})
  box(a-1100,a-500,z-300,z+300,350,3600,{fill:'red',part:'sculpture',out:true})
  box(a+300,a+900,z-300,z+300,350,2500,{fill:'yellow',part:'sculpture',out:true})
  round(a+600,z,560,2500,3300,{fill:'blue',part:'sculpture'})
 }
 return x
}

// 문화회관: a glass foyer, the hall behind it, and the high box over the stage
// that scenery is pulled up into.
plans.culture_hall=(g,{body,wing,porch,canopy,sign,units})=>{
 const {w,d,W,F,B,top,base,step,floors}=g
 const y=F-clamp(d*.14,2600,5200),foyer=clamp(d*.24,2600,8000),back=y-foyer,wide=Math.max(4200,w*.36)
 body(-W,W,B,back,0,top,{face(f){
  if(f.where!=='front')f.windows({z:0,step,floors,pitch:5200,share:.24,sill:1300,h:1800,cols:1})
  for(let i=1;i<floors;i++)f.line(0,base+(i-1)*step,f.span,0,.7,'joint')
 }})
 // The doors stand between the posts of the long roof.
 const posts=w>=30000?7:4,bay=(w-1400)/(posts-1),doors=posts>4?[-.5,.5]:[0]
 const deep=back-B,stage=[-w*.24,w*.24,B+deep*.06,B+deep*.54]
 wing(...stage,top,top+Math.max(3200,top*.72),{part:'stage-tower',face(f){
  for(let i=1;i<6;i++)f.line(f.span*i/6,top,0,Math.max(3200,top*.72),.55,'joint')
 }})
 units({x0:w*.24,x1:W,y0:B,y1:back,z1:top},{core:false,fans:2})
 const low=Math.max(base-300,top*.72)
 wing(-W+900,W-900,back,y,0,low,{top:null,face(f){
  if(f.where!=='front'){f.glazing(200,f.span,300,low-300,{pitch:2200,bar:.45});return}
  f.glazing(0,f.span,300,low,{pitch:2200,bar:.45})
  for(const s of doors)f.door(f.span/2+s*bay,300,2800,2700)
  // Bills of what is on, hung inside the glass.
  if(w>=30000)for(const [i,c] of ['yellow','red','green','blue'].entries()){
   const u=f.span*(i<2?.06+i*.11:.72+(i-2)*.11)
   f.rect(u,low*.24,f.span*.085,low*.6,c,.8,'poster')
  }
 }})
 porch(0,wide,y,F-y)
 const over=Math.min(1800,(F-y)*.5)
 canopy(-W+200,W-200,back,y+over,low,{thick:900,fill:'trim',posts,inset:500,face(f){
  if(f.where==='front')f.band(low,900,'trim')
 }})
 const size=clamp(w*.032,560,1500)
 sign(0,y+over-280,low+900,'문화회관',size)
}

// 시청·구청: an office slab, a round council chamber beside it and a wide forecourt of flags.
plans.city_hall=(g,{body,wing,units,solar,porch,canopy,flags,round})=>{
 const {w,d,W,F,B,top,base,step,floors}=g
 const y=F-clamp(d*.2,3600,5600),cut=W*.3,x=-W+(cut+W)/2,wide=clamp(w*.2,7000,12000)
 const name=w<56000?'군청':floors>=12?'구청':'시청'
 const main=body(-W,cut,B,y,0,top,{face(f){
  const front=f.where==='front'
  if(front){
   f.glazing(400,f.span-400,300,base-500,{pitch:2400})
   for(const s of [-1,1])f.door(f.span/2+s*1900,300,2600,2700)
  }else f.windows({z:0,pitch:4200,share:.62,h:2000,cols:3})
  upper(f,g,{a:500,b:f.span-500,pitch:2600,share:.7,sill:800,h:step-1500})
  const count=Math.max(2,n((f.span-1000)/2600))
  for(let i=0;i<=count;i++)f.rect(clamp(500+(f.span-1000)*i/count-130,0,f.span-260),base,260,top-base,'trim',.6,'fin')
  if(front){
   const size=clamp(f.span*.055,1400,2600)
   f.rect(f.span/2-size*1.9,top-size*1.9,size*3.8,size*1.9,'white',.9,'sign')
   f.text(name,f.span/2,top-size*1.45,size)
  }
 }})
 units(main,{fans:2})
 solar(-W+(cut+W)*.42,cut-1500,B+(y-B)*.62,B+(y-B)*.94,top)
 const low=base+step*Math.min(2,Math.max(0,floors-2)),r=Math.min((W-cut)*.4,(y-B)*.34)
 wing(cut,W,B,y,0,low,{face(f){
  f.windows({z:0,pitch:3600,share:.66,h:2000,cols:3})
  upper(f,{...g,floors:Math.min(3,Math.max(1,floors-1))},{pitch:3600,share:.66,h:1800,cols:3})
 }})
 const cx=(cut+W)/2,cy=(B+y)/2
 round(cx,cy,r,low,low+3400,{fill:'glass',ribs:1,part:'council',out:true})
 round(cx,cy,r+500,low+3400,low+3900,{fill:'trim',cap:'roof',part:'council-roof',out:true})
 porch(x,wide,y,F-y,{lane:1500})
 canopy(x-wide/2-1500,x+wide/2+1500,y,F-200,4300,{posts:4,thick:500,inset:600})
 flags(cut+(W-cut)*.3,F-900,3,9000)
 return x
}
})(globalThis)
