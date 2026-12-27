'use strict'
// Everyone on foot, in a wheelchair, behind a pram or with a dog. Lengths in mm.
const {line,both,egg,cloth,limb,bar,figure}=require('./figure')
const dark='#2f3a46',steel='#73929a'
const looks={
  pack:{hair:'short',top:'jacket',pack:true,colours:{top:'#e86b36',low:'#405878',sleeve:'#f68846'}},
  long:{hair:'long',top:'coat',colours:{top:'#7f97d8',low:'#404965',hair:'#5b4037',shoes:'#e9a644'}},
  suit:{hair:'short',top:'jacket',colours:{top:'#4d617b',low:'#3b4b60',shoes:'#5d4a42'}},
  skirt:{hair:'bob',top:'jacket',low:'skirt',colours:{top:'#f0c064',low:'#b4574b',hair:'#3d3436',shoes:'#f4efe2'}},
  senior:{hair:'grey',top:'jacket',colours:{top:'#8aa38c',low:'#6b6257',hair:'#c4c9cc',shoes:'#5d4a42'}},
  kid:{hair:'cap',top:'hood',pack:true,colours:{top:'#f2b233',low:'#3f6f8f',cap:'#e45941',pack:'#5b7fc4'}},
  girl:{hair:'tail',top:'hood',low:'skirt',pack:true,colours:{top:'#ef8f86',low:'#5a7fae',hair:'#5b4037',pack:'#e9b44c',socks:'#fbf6ea'}},
  running:{hair:'cap',top:'vest',low:'shorts',colours:{top:'#eb6549',low:'#354e62',cap:'#48918f'}},
  read:{hair:'bob',top:'hood',colours:{top:'#aa86c4',low:'#3e5675',hair:'#3d3436'}},
  wheelchair:{hair:'short',top:'jacket',colours:{top:'#f4a542',low:'#3e5675'}},
  stroller:{hair:'bun',top:'coat',colours:{top:'#46a393',low:'#404965'}},
  dog:{hair:'tail',top:'hood',colours:{top:'#e9b44c',low:'#4a5d73',hair:'#5b4037'}}
}
const step=(x,hip=870)=>({x,hip,legs:[{knee:[x+118,500],ankle:[x+262,112],pitch:-.3},{knee:[x+8,465],ankle:[x-238,176],pitch:.62}],
  arms:[[[x-120,1145],[x-190,945]],[[x+62,1130],[x+205,975]]],lean:36})
const still=x=>({x,legs:[{knee:[x+12,474],ankle:[x+4,96]},{knee:[x+32,478],ankle:[x+50,96]}],
  arms:[[[x-14,1100],[x+36,890]],[[x-14,1100],[x+36,890]]]})
// The same body made smaller, with lines as thick as on the others.
function smaller(p,k){
  const at=([x,y,z])=>[x*k,y*k,z*k]
  return {...p,poly:(v,...rest)=>p.poly(v.map(at),...rest),line:(v,c,w)=>p.line(v.map(at),c,w>40?w*k:w),
    box:(x,y,z,w,d,h,...rest)=>p.box(x*k,y*k,z*k,w*k,d*k,h*k,...rest)}
}
const child=name=>name==='kid'||name==='girl'
// Hand in hand: the arm of a grown-up hangs a little out, a child reaches up for it.
const holds=(hand,side)=>hand==='both'||hand===(side<0?'right':'left')
const clasp=(x,small)=>small?[[x+14,1196],[x+44,1218],166]:[[x+4,1080],[x+30,806],64]
// Things in the hands. side: -1 the right hand, 1 the left one.
const held=(p,side,draw)=>part=>{if(part===(p.sy*side>0?'near':'far'))draw()}
const bag=(p,x,y,z,w,d,h,colour)=>{p.box(x-w/2,y-d/2,z,w,d,h,colour,10);p.line([[x-w*.24,y,z+h],[x-w*.1,y,z+h+72],[x+w*.1,y,z+h+72],[x+w*.24,y,z+h]],'#6d4a34',24)}
const cane=(p,x,y,top)=>limb(p,[[x-34,y,top-6,13],[x+22,y,top+12,13],[x+36,y,top-40,13],[x+62,y,14,12]],'#8a5a3c',9)

function walker(p){
  const x=-6,name=p.size?.look||'pack',look=looks[name],pose=step(x)
  const hand=p.size?.hand,hold=(arms,small)=>arms.map((arm,i)=>holds(hand,both[i])?clasp(x,small):arm)
  if(child(name)){
    const q=smaller(p,.66)
    figure(q,{...pose,look,big:1.3,arms:hold([[[x-130,1140],[x-250,985]],[[x+80,1140],[x+250,1050]]],true)})
    return
  }
  pose.arms=hold(pose.arms)
  if(name==='long'&&!holds(hand,-1))pose.extra=held(p,-1,()=>bag(p,x-190,-206,618,250,96,240,'#f0c064'))
  if(name==='suit'&&!holds(hand,-1))pose.extra=held(p,-1,()=>bag(p,x-190,-206,622,330,84,236,'#8a5a3c'))
  if(name==='senior')Object.assign(pose,{lean:92,nod:16,legs:[{knee:[x+92,484],ankle:[x+168,108],pitch:-.2},{knee:[x+8,470],ankle:[x-150,138],pitch:.4}],
    arms:[[[x-60,1130],[x-90,930]],[[x+70,1110],[x+250,960]]],extra:held(p,1,()=>cane(p,x+276,176,930))})
  figure(p,{...pose,look})
}
function standing(p){
  const x=-20,name=p.size?.look||'phone',pose=still(x)
  if(name==='phone'){
    const phone=held(p,-1,()=>p.box(x+250,-172,1218,16,68,136,dark,8)),shopping=held(p,1,()=>bag(p,x+30,178,540,230,104,250,'#f0c064'))
    figure(p,{...pose,look:looks.long,nod:14,arms:[[[x+72,1110],[x+232,1215],-40],pose.arms[1]],extra(part){phone(part);shopping(part)}})
  }else if(child(name))figure(smaller(p,.66),{...pose,look:looks[name],big:1.3})
  else if(name==='senior')figure(p,{...pose,look:looks.senior,lean:70,nod:14,arms:[pose.arms[0],[[x+70,1110],[x+232,960]]],extra:held(p,1,()=>cane(p,x+258,176,930))})
  else figure(p,{...pose,look:looks[name]})
}
function running(p){
  const x=-10
  figure(p,{x,lean:120,look:looks.running,hip:880,
    legs:[{knee:[x-70,512],ankle:[x-420,462],pitch:1.35},{knee:[x+250,682],ankle:[x+190,286],pitch:.05}],
    arms:[[[x+150,1070],[x+330,1190],-10],[[x-120,1110],[x-80,910],10]]})
}
function sitter(p,look,seat,feet,more={}){
  const x=-150
  figure(p,{x,hip:seat+85,sit:true,look,
    legs:both.map(()=>({hip:[x+20,seat+82],knee:[x+400,seat+78],ankle:[x+430,feet+96]})),
    arms:[[[x+50,seat+330],[x+262,seat+186]],[[x+50,seat+330],[x+262,seat+186]]],...more})
}
// Alone, someone sits on a block. On a bench its seat, 480 mm high, takes that place
// and the backpack comes off. The feet of a child do not reach the ground.
function sitting(p){
  const {look='read',seat='block'}=p.size||{},high=seat==='block'?440:480
  if(seat==='block')p.box(-330,-215,0,400,430,high,'#c9cfcf',line)
  const own={...looks[look],...(seat==='block'?{}:{pack:false})},k=.66
  if(child(look))sitter(smaller(p,k),own,high/k,high/k-420,{big:1.3})
  else sitter(p,own,high,0)
}

function ring(x,y,z,r,n=30){return Array.from({length:n+1},(_,i)=>[x+r*Math.cos(i*2*Math.PI/n),y,z+r*Math.sin(i*2*Math.PI/n)])}
function wheel(p,x,y,r,w,spokes){
  if(spokes){
    for(let i=0;i<spokes;i++){const a=2*Math.PI*i/spokes;p.line([[x,y,r],[x+(r-w)*Math.cos(a),y,r+(r-w)*Math.sin(a)]],steel,9)}
    bar(p,ring(x,y,r,r-w/2),dark,w,8)
  }else{p.poly(ring(x,y,r,r-w/2,20),dark,w);p.poly(ring(x,y,r,r*.5,16),'#dae9e8',8)}
}
function wheelchair(p){
  const near=p.sy,seat=470,front=p.sx>0
  const side=s=>{
    // Frame, armrest and handle of one side.
    const y=s*262
    bar(p,[[-330,y,seat+520],[-330,y,seat+20],[110,y,seat+20],[250,y,190]],steel,34)
    bar(p,[[-330,y,seat+230],[90,y,seat+230],[90,y,seat+20]],dark,30)
    bar(p,[[-330,y,seat+500],[-450,y,seat+500]],dark,40)
  }
  const wheels=s=>{
    wheel(p,300,s*250,88,44)
    wheel(p,-150,s*306,300,34,14)
  }
  wheels(-near);side(-near)
  const back=()=>p.box(-352,-246,seat+60,40,492,400,'#2f7480',10)
  if(front)back()
  p.box(-330,-246,seat-40,440,492,62,'#38505f',10)
  p.box(262,-170,96,190,340,26,steel,9)
  sitter(p,looks.wheelchair,seat+14,112,{arms:[[[-110,seat+300],[92,seat+262],52],[[-110,seat+300],[92,seat+262],52]]})
  if(!front)back()
  side(near);wheels(near)
}
function pram(p){
  const near=p.sy
  const side=s=>{
    const y=s*232
    wheel(p,170,y,118,40);wheel(p,690,y,96,40)
    bar(p,[[-160,y,1020],[-60,y,930],[690,y,150]],steel,32)
    bar(p,[[170,y,130],[560,y,560]],steel,28)
  }
  side(-near)
  bar(p,[[-160,-232,1020],[-160,232,1020]],dark,40)
  const shell=()=>{
    cloth(p,[[430,0,400,180,150],[440,0,470,300,196],[450,0,690,370,214]],'#d9764f')
    cloth(p,[[450,0,690,370,214]],'#7a5b57')
    cloth(p,[[560,0,650,230,190],[620,0,742,190,176],[700,0,760,90,150]],'#ffd9a0')
  }
  const hood=()=>{
    const rib=[[84,690],[92,820],[150,935],[250,1000],[360,1006],[450,960]]
    const wall=s=>p.poly([...rib.map(([x,z])=>[x,s*214,z]),[330,s*214,690]],'#f29056',line,.92)
    const strips=rib.slice(1).map((b,i)=>[rib[i],b])
    wall(-near)
    for(const [i,[a,b]] of (p.sx>0?strips:strips.slice().reverse()).entries())
      p.poly([[a[0],-214,a[1]],[b[0],-214,b[1]],[b[0],214,b[1]],[a[0],214,a[1]]],i%2?'#f29056':'#ffa96d',line)
    wall(near)
  }
  if(p.sx>0){hood();shell()}else{shell();hood()}
  side(near)
}
// The pram by itself, its middle in the origin.
function parked(p){
  const at=([x,y,z])=>[x-313,y,z]
  pram({...p,poly:(v,...rest)=>p.poly(v.map(at),...rest),line:(v,...rest)=>p.line(v.map(at),...rest)})
}
function stroller(p){
  const hands=[[-520,1112],[-250,1026],40]
  const parent=()=>figure(p,{...step(-560),look:looks.stroller,arms:[hands,hands]})
  if(p.sx>0){parent();pram(p)}else{pram(p);parent()}
}
// Three dogs. jindo: pricked ears, a tail curled over its back, 480 mm at the
// shoulder. small: a white lap dog of 260 mm. big: a retriever of 580 mm.
const breeds={jindo:{k:1,coat:'#f3dcae'},small:{k:.56,coat:'#ffffff'},big:{k:1.2,coat:'#e3b26a'}}
function dog(pen0,x,y,kind){
  const {k,coat}=breeds[kind],p=smaller(pen0,k),near=p.sy,front=p.sx>0,fluff=kind==='small'?1.25:1,at=(u,v,z,r)=>[x/k+u,y/k+v,z,r]
  const leg=(u,v,back)=>limb(p,[at(u,v,300,(back?52:46)*fluff),at(u+(back?-34:6),v,170,30*fluff),at(u+(back?-6:12),v,34,25*fluff),at(u+(back?26:44),v,26,24)],coat)
  const tail=()=>limb(p,kind==='big'?[at(-238,0,450,36),at(-350,0,430,44),at(-450,0,470,24)]:kind==='small'?[at(-220,0,470,44),at(-250,0,590,64)]:
    [at(-238,0,452,34),at(-268,0,560,42),at(-190,0,612,40),at(-140,0,548,24)],coat)
  const ear=s=>kind==='jindo'?p.poly([at(300,s*28,690),at(290,s*82,668),at(300,s*66,776)].map(q=>q.slice(0,3)),coat,line,s===near?1:.92):
    limb(p,[at(306,s*78,664,28),at(298,s*104,566,32)],coat,line,.92)
  const head=()=>{
    limb(p,[at(190,0,452,80),at(296,0,574,62)],coat)
    if(!front)limb(p,[at(360,0,592,46),at(452,0,566,28)],coat)
    ear(-near)
    egg(p,at(330,0,612).slice(0,3),[92*fluff,84*fluff,86*fluff],coat)
    ear(near)
    if(front){
      limb(p,[at(366,0,590,48),at(456,0,566,29)],'#fff3da')
      egg(p,at(486,0,574).slice(0,3),[16,18,15],dark,6)
    }
  }
  leg(-190,-near*62,true);leg(170,-near*58,false)
  if(front)tail();else head()
  limb(p,[at(-196,0,398,92*fluff),at(0,0,392,94*fluff),at(178,0,404,102*fluff)],coat)
  if(!front)tail()
  leg(-190,near*62,true);leg(170,near*58,false)
  if(front)head()
  return at(236,0,520).slice(0,3).map(n=>n*k)
}
// The same dogs waiting at someone's feet. The lead goes up to the hand of whoever
// sits behind them, 560 mm back and 300 mm to the left, see app/recipes.js.
function dogsit(pen0){
  const kind=pen0.size?.dog||'jindo',{k,coat}=breeds[kind],p=smaller(pen0,k),near=p.sy,front=p.sx>0,fluff=kind==='small'?1.25:1,q=(u,v,z,r)=>[u,v,z,r*fluff]
  const foreleg=v=>limb(p,[q(150,v,330,44),q(166,v,170,30),q(166,v,32,25),q(200,v,25,24)],coat)
  const haunch=s=>{egg(p,[-84,s*74,136],[122,58*fluff,120],coat);limb(p,[q(-40,s*96,40,30),q(60,s*98,26,26)],coat)}
  const tail=()=>limb(p,kind==='jindo'?[q(-196,0,120,36),q(-268,0,230,42),q(-214,0,318,40),q(-160,0,280,22)]:[q(-190,0,60,38),q(-330,40,44,34),q(-420,96,40,22)],coat)
  const ear=s=>kind==='jindo'?p.poly([[196,s*28,776],[186,s*82,754],[196,s*66,862]],coat,line,s===near?1:.92):limb(p,[[202,s*78,750,28],[194,s*104,652,32]],coat,line,.92)
  const head=()=>{
    if(!front)limb(p,[[256,0,678,46],[348,0,652,28]],coat)
    ear(-near)
    egg(p,[226,0,698],[92*fluff,84*fluff,86*fluff],coat)
    ear(near)
    if(front){
      limb(p,[[262,0,676,48],[352,0,652,29]],'#fff3da')
      egg(p,[382,0,660],[16,18,15],dark,6)
    }
  }
  const body=()=>{
    cloth(p,[[-104,0,60,120,108*fluff],[-66,0,240,120,104*fluff],[66,0,420,96,98*fluff],[130,0,560,78,78*fluff]],coat)
    bar(p,Array.from({length:9},(_,i)=>[134+72*Math.cos(Math.PI*(front?-.5+i/8:.5+i/8)),72*fluff*Math.sin(Math.PI*(front?-.5+i/8:.5+i/8)),584-10*(front?1:-1)]),'#c8503c',20,10)
  }
  const neck=[134*k,-40*k,590*k],hand=[-448,-112,672],lead=()=>pen0.line(Array.from({length:9},(_,i)=>hand.map((a,j)=>a+(neck[j]-a)*i/8-(j===2?4*90*(i/8)*(1-i/8):0))),'#c8503c',24)
  if(front)tail()
  else{lead();head();foreleg(-near*56);foreleg(near*56)}
  haunch(-near)
  if(front)foreleg(-near*56)
  body()
  haunch(near)
  if(front){foreleg(near*56);head();lead()}else tail()
}
function dogwalk(p){
  const x=-520,kind=p.size?.dog||'jindo',look={jindo:looks.dog,small:looks.skirt,big:looks.pack}[kind]
  const owner=()=>figure(p,{...step(x),look,arms:[[[x+80,1120],[x+265,1025],-20],[[x-110,1140],[x-170,935]]]})
  const {k}=breeds[kind],neck=[340+236*k,-70,520*k]
  const pet=()=>dog(p,340,-70,kind)
  const hand=[x+300,-158,1020],lead=()=>p.line(Array.from({length:9},(_,i)=>hand.map((a,j)=>a+(neck[j]-a)*i/8-(j===2?4*170*(i/8)*(1-i/8):0))),'#c8503c',24)
  if(p.sx>0){owner();pet();lead()}else{pet();lead();owner()}
}
module.exports={'people.walking':walker,'people.standing':standing,'people.running':running,'people.sitting':sitting,
  'people.wheelchair':wheelchair,'people.stroller':stroller,'people.dog_walker':dogwalk,'people.pram':parked,'people.dog':dogsit,
  'people.senior':p=>walker({...p,size:{look:'senior'}})}
