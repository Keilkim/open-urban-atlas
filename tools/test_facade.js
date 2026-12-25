'use strict'
// Reading a building out of a picture: where it stands, how it is laid flat, and
// which windows, door and sign are on it. Pictures are painted here, pixel by pixel.
const assert=require('assert/strict'),path=require('path')
for(const f of ['recipes','bearing','tracing','extrude','facility','daylight','buildings','bays','straighten','facade'])require(path.join(__dirname,'../app',f+'.js'))
const {AtlasFacade:F,AtlasStraighten:St,AtlasBays:B,AtlasFacility:Facility}=globalThis

let seed=7
const random=()=>(seed=(seed*16807)%2147483647)/2147483647
const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16))
function sheet(width,height,color,grain=0){
 const data=new Uint8ClampedArray(width*height*4),at={width,height,data}
 at.fill=(c,x,y,w,h)=>{const [r,g,b]=rgb(c);for(let j=Math.max(0,Math.round(y));j<Math.min(height,Math.round(y+h));j++)for(let i=Math.max(0,Math.round(x));i<Math.min(width,Math.round(x+w));i++)data.set([r,g,b,255],4*(j*width+i));return at}
 at.grain=n=>{for(let i=0;i<width*height;i++)if(data[4*i+3]){const d=(random()-.5)*2*n;for(let c=0;c<3;c++)data[4*i+c]+=d}return at}
 if(color)at.fill(color,0,0,width,height)
 return at
}
// Four rows of four windows over a shop with a sign and a door.
function front(w=430,h=645,{wall='#b5653f',glass='#33475a',lit=()=>false}={}){
 const s=sheet(w,h,wall),u=w/430
 for(let r=0;r<4;r++)for(let k=0;k<4;k++){
  const x=(43+k*86)*u,y=(50+r*110)*u
  s.fill('#f1ede4',x,y,58*u,80*u).fill(lit(r,k)?'#ffd98a':glass,x+6*u,y+6*u,46*u,68*u)
  if(!lit(r,k))s.fill('#f1ede4',x+27*u,y+6*u,4*u,68*u)
 }
 s.fill('#f6f2e6',30*u,500*u,240*u,36*u)
 for(let i=0;i<6;i++)s.fill('#24508f',(95+i*18)*u,508*u,13*u,20*u)
 s.fill('#f1ede4',30*u,546*u,240*u,90*u).fill('#2f4452',38*u,554*u,224*u,74*u)
 return s.fill('#3d2a20',300*u,546*u,74*u,99*u).fill('#7f9aa6',312*u,556*u,50*u,46*u)
}
// Put a flat picture into another one between four corners.
function hang(on,s,corners){
 const inside=q=>q[0]>=0&&q[1]>=0&&q[0]<1&&q[1]<1
 for(let y=0;y<on.height;y++)for(let x=0;x<on.width;x++){
  const [u,v]=St.locate(corners,[(x+.5)/on.width,(y+.5)/on.height])
  if(!inside([u,v]))continue
  const p=4*(Math.floor(v*s.height)*s.width+Math.floor(u*s.width))
  if(s.data[p+3])on.data.set(s.data.subarray(p,p+4),4*(y*on.width+x))
 }
 return on
}
function sky(w,h,ground){
 const s=sheet(w,h,'#ffffff')
 for(let y=0;y<h;y++){const t=y/h;for(let x=0;x<w;x++)s.data.set(y<ground*h?[95+105*t,150+70*t,210+25*t,255]:[128,126,122,255],4*(y*w+x))}
 return s
}
const near=(a,b,limit,what)=>a.forEach((p,i)=>assert(Math.hypot(p[0]-b[i][0],p[1]-b[i][1])<limit,`${what}: corner ${i} at ${p.map(n=>n.toFixed(3))}, wanted ${b[i].map(n=>n.toFixed(3))}`))
const roles=o=>B.openings(o).reduce((n,p)=>({...n,[p.role]:(n[p.role]||0)+1}),{})
// What comes out is a drawing the file format accepts, and nothing but rectangles.
function accepted(model){
 const clean=Facility.read(model)
 assert(clean.details.every(d=>Object.keys(d).every(k=>['x','y','w','h','color','lit'].includes(k))))
 assert(Facility.serialize(clean).length<65536)
 return clean
}

// --- laying a slanted wall flat ---
{
 const corners=[[.2,.25],[.72,.1],[.76,.93],[.17,.86]]
 for(const p of [[0,0],[1,0],[.3,.8],[.5,.5]]){const back=St.locate(corners,St.place(corners,p));assert(Math.hypot(back[0]-p[0],back[1]-p[1])<1e-9)}
 near([[0,0],[1,0],[1,1],[0,1]].map(p=>St.place(corners,p)),corners,1e-9,'unit square')
 assert(St.usable(corners));assert(!St.usable([corners[0],corners[2],corners[1],corners[3]]),'crossed corners')
 assert(St.upright(St.whole()));assert(!St.upright(corners))
 // A camera in front of a wall of 10 by 13 metres, turned and looking up.
 const W=1600,H=1200,turn=.6,up=.22,f=1.05*W
 const eye=([X,Y])=>{const x=X*Math.cos(turn);let z=-X*Math.sin(turn);const y=Y*Math.cos(up)+z*Math.sin(up);z=-Y*Math.sin(up)+z*Math.cos(up)+24;return [(W/2+f*x/z)/W,(H/2+f*y/z)/H]}
 const seen=[[-5,-6.5],[5,-6.5],[5,6.5],[-5,6.5]].map(eye)
 assert(Math.abs(St.aspect(seen,W,H)-10/13)<.005,'the true proportions of a slanted wall')
 const flat=St.flatten(hang(sheet(320,240,'#808080'),front(200,300),corners),corners,100,150)
 assert.deepEqual([flat.width,flat.height],[100,150])
 const at=4*(4*100+4);assert(F.far(flat.data,at,rgb('#b5653f'),0)<8,'the wall is where it belongs')
}

// --- a straight photo ---
{
 const on=sheet(600,750,'#e9edf0');on.fill('#b9bcbd',0,735,600,15);hang(on,front(),[[85/600,90/750],[515/600,90/750],[515/600,735/750],[85/600,735/750]]).grain(7)
 const seen=F.look(on)
 assert(seen.found&&!seen.cut&&!seen.outline)
 near(seen.corners,[[85/600,.12],[515/600,.12],[515/600,.98],[85/600,.98]],.006,'straight')
 const raw=F.read(on,seen),{model,floors}=B.prepare(raw),clean=accepted(model)
 assert(Math.abs(raw.ratio-430/645)<.01)
 assert.equal(clean.kind,'building');assert.equal(floors,5);assert.equal(clean.heightMm,B.heightOf(5))
 assert(Math.abs(clean.widthMm/clean.heightMm-430/645)<.02);assert(clean.depthMm>=3000&&clean.depthMm<=11000)
 assert.deepEqual(roles(clean),{window:17,sign:1,door:1})
 // The windows of a photo stand in line again.
 const upper=B.openings(clean).filter(p=>p.role==='window'&&p.y<.7),places=k=>new Set(upper.map(p=>p[k]*1000|0))
 assert.equal(upper.length,16);assert.equal(places('x').size,4);assert.equal(places('y').size,4)
 // Two columns in the middle and every upper storey repeat, the shop does not.
 const [x,y]=[clean.stretch,clean.crossStretch]
 assert.deepEqual([x.axis,x.repeatDetails,x.bays,y.axis,y.repeatDetails,y.bays],['x',true,2,'y',true,4])
 assert(y.endMm<clean.heightMm*.78)
 assert(clean.details.filter(d=>d.y>.76&&d.h<.05&&d.w<.05).length===6,'six letters on the sign')
}

// --- from the pavement, with sky and street around it ---
{
 const corners=[[.33,.2],[.69,.07],[.72,.9],[.31,.88]],on=hang(sky(800,600,.84),front(430,560),corners).grain(6),seen=F.look(on)
 assert(seen.found);near(seen.corners,corners,.012,'slanted')
 const {model,floors}=B.prepare(F.read(on,seen)),n=roles(accepted(model))
 assert.equal(model.kind,'building');assert.equal(floors,5);assert(n.window>=16&&n.sign===1,JSON.stringify(n))
}

// --- a pale wall that melts into a pale sky ---
{
 const on=sheet(750,600,'#c9d2d8');for(let y=0;y<600;y++)for(let x=0;x<750;x++)on.data.set([150+62*y/560,175+42*y/560,205+15*y/560,255],4*(y*750+x))
 on.fill('#8d8a86',0,555,750,45).fill('#d5d8da',90,75,570,480)
 for(let r=0;r<5;r++)for(let i=0;i<10;i++)on.fill('#3a5366',105+i*54,95+r*85,51,48)
 on.grain(5)
 const seen=F.look(on);assert(seen.found);near(seen.corners,[[.12,.125],[.88,.125],[.88,.925],[.12,.925]],.02,'pale wall')
 const {model}=B.prepare(F.read(on,seen));assert.equal(roles(accepted(model)).window,50,'a ribbon of glass is many windows')
}

// --- a tower whose top row of windows sits right under a thin cornice ---
{
 // The cornice has nearly the colour of the sky, the heads of the windows are the clearer edge.
 const on=sheet(550,750,'#a9b3bd');on.fill('#aaaaaa',0,725,550,25).fill('#e4e0d8',75,60,400,665).fill('#b7b1a6',75,60,400,9)
 for(let r=0;r<12;r++)for(let k=0;k<8;k++)on.fill('#4a5d6b',87+k*48,80+r*52,36,29)
 on.fill('#5b5248',250,692,55,33).grain(4)
 const seen=F.look(on);assert(seen.found)
 near(seen.corners,[[75/550,.08],[475/550,.08],[475/550,725/750],[75/550,725/750]],.013,'tower')
 const {model,floors}=B.prepare(F.read(on,seen)),upper=B.openings(accepted(model)).filter(p=>p.role==='window'&&p.y<.9)
 assert.equal(floors,13);assert.equal(upper.length,96);assert(Math.min(...upper.map(p=>p.y))>.012,'some wall stays above the windows')
}

// --- a car stands before the house, or sticks out beside it ---
for(const [name,x,y,w,h] of [['right',455,690,110,38],['left',40,690,110,38],['before',250,690,110,38],['far',490,690,95,38],['van',430,560,130,165]])for(const ground of ['#e9edf0','#9db9d6']){
 const corners=[[85/600,.12],[515/600,.12],[515/600,.98],[85/600,.98]],on=sheet(600,750,ground);on.fill('#b9bcbd',0,735,600,15);hang(on,front(),corners)
 on.fill('#c33a2f',x,y,w,h).fill('#25323b',x+15,y-28,w-40,28).fill('#191919',x+25,718,24,17).fill('#191919',x+w-25,718,24,17).grain(5)
 const what='a car '+name+' on '+ground,seen=F.look(on);assert(seen.found&&!seen.outline,what);near(seen.corners,corners,.015,what)
 const {model,floors}=B.prepare(F.read(on,seen)),clean=accepted(B.light(model,'some')),H=clean.heightMm
 assert.equal(floors,5,what)
 for(const p of B.openings(clean)){
  assert((1-p.y-p.h)*H>=150||p.high>=900,'wheels and bumpers are no windows')
  if((p.x<.006||p.x+p.w>.994)&&p.y>.8&&!p.shop)assert(!clean.details[p.index].lit,'nobody sits in the car by day or night')
 }
 assert(clean.details.filter(d=>d.lit).length>4,what)
}

// --- a line drawing on white paper ---
{
 const on=sheet(600,750,'#fcfbf8'),line=(x,y,w,h)=>on.fill('#3a3836',x,y,w,h),box=(x,y,w,h,t=3)=>{line(x,y,w,t);line(x,y+h-t,w,t);line(x,y,t,h);line(x+w-t,y,t,h)}
 box(110,110,380,540,4);line(60,650,480,3)
 for(let r=0;r<3;r++)for(let k=0;k<3;k++)box(150+k*108,150+r*120,76,80)
 box(150,540,150,90);box(350,540,72,112)
 const seen=F.look(on);assert(seen.found&&seen.paper)
 near(seen.corners,[[110/600,110/750],[490/600,110/750],[490/600,652/750],[110/600,652/750]],.012,'line drawing')
 const {model,floors}=B.prepare(F.read(on,seen)),clean=accepted(model)
 assert.equal(floors,4);assert.deepEqual(roles(clean),{window:10,door:1})
 const glass=clean.details[B.openings(clean).find(p=>p.role==='window').index].color
 assert(F.far(rgb(glass),0,rgb(clean.color),0)>40,'windows without a colour get one')
}

// --- a photo taken at night ---
{
 const dark=c=>c,on=sheet(600,750,'#141d33');on.fill('#1a1d26',0,735,600,15)
 const s=front(430,645,{lit:(r,k)=>r===k})
 for(let i=0;i<s.width*s.height;i++){const warm=s.data[4*i]===255&&s.data[4*i+2]===138;if(!warm)for(let c=0;c<3;c++)s.data[4*i+c]=s.data[4*i+c]*.36+[6,8,18][c]}
 hang(on,s,[[85/600,.12],[515/600,.12],[515/600,.98],[85/600,.98]]).grain(4)
 const seen=F.look(on);assert(seen.found&&seen.dark,dark('found at night'))
 const {model}=B.prepare(F.read(on,seen)),clean=accepted(model),lit=clean.details.filter(d=>d.lit)
 assert.equal(lit.length,4,'windows that shine on the photo shine in the drawing')
 assert(F.luma(rgb(clean.color))>80,'the wall gets its daylight back')
}

// --- a pitched roof is a roof, not a wall seen from the side ---
{
 const wall=[[20,220],[280,220]],roofs={
  uneven:[[280,85],[115,15],[20,85]],gable:[[280,85],[150,15],[20,85]],low:[[280,60],[150,30],[20,60]],
  shedRight:[[280,90],[20,30]],shedLeft:[[280,30],[20,90]],mansard:[[280,90],[240,30],[60,30],[20,90]],
  tower:[[280,100],[200,100],[200,20],[120,20],[120,100],[20,100]]
 }
 const within=(q,x,y)=>{let odd=false;q.forEach(([a,b],i)=>{const [c,d]=q[(i+1)%q.length];if(b>y!==d>y&&x<a+(y-b)*(c-a)/(d-b))odd=!odd});return odd}
 for(const [name,roof] of Object.entries(roofs))for(const mode of ['cut','sky','paper']){
  const on=mode==='cut'?sheet(300,240):sheet(300,240,mode==='sky'?'#bcd3ea':'#ffffff'),q=wall.concat(roof)
  if(mode==='sky')on.fill('#8f9298',0,215,300,25)
  for(let y=0;y<240;y++)for(let x=0;x<300;x++){
   const own=within(q,x+.5,y+.5),edge=mode==='paper'&&own&&[[-2,0],[2,0],[0,-2],[0,2]].some(([a,b])=>!within(q,x+.5+a,y+.5+b))
   if(edge)on.fill('#333333',x,y,1,1);else if(own&&mode!=='paper')on.fill('#b9785a',x,y,1,1)
  }
  for(const [x,y,w,h] of [[50,120,36,40],[110,120,36,40],[215,120,36,40],[165,160,34,60]]){on.fill(mode==='paper'?'#333333':'#33485a',x,y,w,h);if(mode==='paper')on.fill('#ffffff',x+2,y+2,w-4,h-4)}
  const seen=F.look(on),top=Math.min(...q.map(p=>p[1]))/240,what=mode+' '+name
  assert(seen.found&&seen.outline,what)
  near(seen.corners,[[20/300,top],[280/300,top],[280/300,220/240],[20/300,220/240]],.03,what)
  const {model,floors}=B.prepare(F.read(on,seen)),clean=accepted(model)
  assert.deepEqual([floors,roles(clean)],[2,{window:3,door:1}],what)
  // Every corner of the roof is a corner of the drawing.
  for(const [x,y] of roof){const at=[(x-20)/260,(y/240-top)/(220/240-top)];assert(clean.profile.some(p=>Math.hypot(p[0]-at[0],p[1]-at[1])<.05),`${what}: no corner at ${at.map(n=>n.toFixed(2))} in ${JSON.stringify(clean.profile)}`)}
  assert(clean.profile.length<=q.length+2,`${what}: ${clean.profile.length} corners`)
 }
}

// --- things without windows, cut out of their background ---
{
 const on=sheet(600,380);for(const [c,...r] of [['#3d4b57',30,45,540,22],['#46545f',60,67,16,277],['#46545f',520,67,16,277],['#9fc9d6',76,100,444,165],['#8a6a4b',165,280,270,17],['#46545f',190,297,12,47],['#46545f',395,297,12,47]])on.fill(c,...r)
 const seen=F.look(on);assert(seen.found&&seen.cut&&seen.outline)
 const {model,floors}=B.prepare(F.read(on,seen)),clean=accepted(model)
 assert.equal(clean.kind,undefined);assert.equal(floors,1);assert(clean.heightMm>=2000&&clean.heightMm<=3000,String(clean.heightMm))
 assert(clean.profile.length>4&&clean.profile.length<=32,'the outline follows the thing')
 assert(!clean.stretch?.repeatDetails,'glass between posts grows, it does not repeat')
}

// --- nothing to find ---
for(const on of [sheet(300,200,'#ffffff'),sheet(40,400,'#334455').grain(20),sheet(300,200)]){
 const seen=F.look(on),clean=accepted(B.prepare(F.read(on,seen)).model)
 assert(clean.widthMm>=100&&clean.heightMm>=100)
}
assert.equal(F.look(sheet(300,200,'#ffffff')).found,false)
// --- walls that are muted or dark, hardly lighter than their glass ---
{
 const corners=[[85/600,.12],[515/600,.12],[515/600,.98],[85/600,.98]]
 const photo=(wall,glass,shine)=>{
  const s=front(430,645,{wall,glass})
  if(shine)for(let y=0;y<645;y++)for(let x=0;x<430;x++){const k=shine(x/430,y/645);for(let c=0;c<3;c++)s.data[4*(y*430+x)+c]*=k}
  return hang(sheet(600,750,'#dfe5ea').fill('#b9bcbd',0,735,600,15),s,corners).grain(6)
 }
 const even=()=>1,dusk=(x,y)=>1-.3*y,side=x=>.8+.3*x,house=(x,y)=>x+y*.5<.55?.74:1
 for(const [k,[wall,glass]] of [['#788c78','#4a5f6e'],['#829150','#46606f'],['#828282','#465c70'],['#46505f','#7d8fa0'],['#5c5e62','#2c3a46'],['#8a9682','#96acbc']].entries())for(const shine of [even,[dusk,side,house][k%3]]){
  const what=[wall,glass,shine.name].join(' '),on=photo(wall,glass,shine),seen=F.look(on);assert(seen.found,what)
  const {model,floors}=B.prepare(F.read(on,seen)),clean=accepted(model)
  assert.equal(floors,5,what);assert.deepEqual(roles(clean),{window:17,sign:1,door:1},what)
 }
 // The same photo for a side of the house, where there is room for fewer things.
 const on=photo('#788c78','#4a5f6e'),small=F.read(on,F.look(on),{most:24}),upper=small.details.filter(d=>d.y<.7&&d.w>.05)
 assert(small.details.length<=24&&small.details.length>10,String(small.details.length))
 assert(small.details.some(d=>d.y+d.h>.99&&d.h>.1&&d.x>.6&&d.w<.25),'the door stands on the ground')
 assert.equal(new Set(upper.map(d=>Math.round(d.y*50))).size,4,'no storey goes without windows')
 // Neighbours grow together, over the wall between them but never over the door.
 const many=sheet(700,400,'#b5653f'),door=[330,290,44,110]
 for(let r=0;r<3;r++)for(let k=0;k<9;k++)if(r<2||k!==4)many.fill('#33475a',20+k*76,30+r*130,40,60)
 many.fill('#2a1c14',...door).grain(3)
 const wide=F.read(many,F.look(many),{most:24}).details,sill=wide.filter(d=>d.y>.68),way=wide.find(d=>d.y+d.h>.99&&d.h>.2)
 assert(wide.length<=24&&new Set(wide.filter(d=>d.h<.2).map(d=>Math.round(d.y*20))).size===3,JSON.stringify(wide))
 assert(way&&!sill.some(d=>d!==way&&d.x<way.x&&d.x+d.w>way.x+way.w),'the door stays free')
 assert(wide.filter(d=>d.w>.15).every(d=>F.far(rgb(d.color),0,rgb('#33475a'),0)<20),'long panes are glass, not wall')
}

// --- a grey tower with a dark edge along the roof, right above the windows ---
{
 const on=sheet(400,1000,'#dfe5ea');on.fill('#8b8b88',0,975,400,25).fill('#96a0aa',90,40,220,935).fill('#696e73',90,40,220,26)
 for(let r=0;r<18;r++)for(let k=0;k<3;k++)on.fill('#d8dcde',103+k*72,66+r*50,50,30).fill('#465a6e',105+k*72,68+r*50,46,26)
 on.grain(5)
 const seen=F.look(on);assert(seen.found);near(seen.corners,[[.225,.04],[.775,.04],[.775,.975],[.225,.975]],.02,'grey tower')
 const raw=F.read(on,seen),clean=accepted(B.prepare(raw).model),edge=raw.details.find(d=>d.w>.97&&d.y<.005)
 assert(edge&&edge.h<.04,'the edge of the roof is a band of its own')
 const windows=B.openings(clean).filter(p=>p.role==='window')
 assert.equal(windows.length,54);assert(Math.max(...windows.map(p=>p.h))<1.3*Math.min(...windows.map(p=>p.h)),'all windows are equally high')
}

console.log('PASS · corners of straight, slanted, pale, drawn and night pictures; pitched roofs cut out, before a sky and on paper; windows in line, door, sign, letters and lit panes; muted, dark and shaded walls; a side with few things; true proportions of a slanted wall')
