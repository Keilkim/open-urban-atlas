// A public building is a handful of solids. civicplans.js lists them once per
// type, and the drawing, its shadow and the plain view while the camera turns
// all read that list. Local x follows the street and the entrance faces +y.
(function(root){
'use strict'
const n=Math.round
const plans={}
const has=type=>typeof type==='string'&&Object.hasOwn(plans,type)
// Soft colours that tell the types apart, [diagram, original].
const soft={
 red:['#efb9ae','#d2654c'],green:['#b9d8c2','#4f9a72'],blue:['#8fa9d3','#3f66a5'],
 yellow:['#f3dfa4','#e6b84a'],wood:['#ecdcc2','#c99f6c'],sand:['#f3ead6','#e6d3a8'],shade:['#8d9db0','#324c58']
}

// Strokes of the Korean letters in a box of one by one, y down.
const ring=(x,y,r)=>Array.from({length:13},(_,i)=>[x+r*Math.cos(i*Math.PI/6),y+r*Math.sin(i*Math.PI/6)])
const legs=(y,z)=>[[[.5,y],[.5,z],[0,1]],[[.5,z],[1,1]]]
const consonants={
 ㄱ:[[[0,0],[1,0],[1,1]]],ㄴ:[[[0,0],[0,1],[1,1]]],ㄷ:[[[1,0],[0,0],[0,1],[1,1]]],
 ㄹ:[[[0,0],[1,0],[1,.5],[0,.5],[0,1],[1,1]]],ㅁ:[[[0,0],[1,0],[1,1],[0,1],[0,0]]],
 ㅂ:[[[0,0],[0,1],[1,1],[1,0]],[[0,.5],[1,.5]]],ㅅ:legs(0,.35),ㅇ:[ring(.5,.5,.5)],
 ㅈ:[[[0,0],[1,0]],...legs(0,.4)],ㅊ:[[[.3,0],[.7,0]],[[0,.25],[1,.25]],...legs(.25,.5)],
 ㅌ:[[[1,0],[0,0],[0,1],[1,1]],[[0,.5],[1,.5]]],
 ㅍ:[[[0,0],[1,0]],[[0,1],[1,1]],[[.28,0],[.28,1]],[[.72,0],[.72,1]]],
 ㅎ:[[[.3,0],[.7,0]],[[0,.25],[1,.25]],ring(.5,.7,.3)]
}
const upright={
 ㅣ:[[[.5,0],[.5,1]]],ㅏ:[[[.4,0],[.4,1]],[[.4,.5],[1,.5]]],ㅓ:[[[.7,0],[.7,1]],[[.1,.5],[.7,.5]]],
 ㅕ:[[[.7,0],[.7,1]],[[.1,.36],[.7,.36]],[[.1,.64],[.7,.64]]],
 ㅐ:[[[.2,0],[.2,1]],[[.2,.5],[.8,.5]],[[.8,0],[.8,1]]],ㅔ:[[[.5,0],[.5,1]],[[0,.5],[.5,.5]],[[1,0],[1,1]]]
}
const flat={
 ㅗ:[[[0,.8],[1,.8]],[[.5,0],[.5,.8]]],ㅜ:[[[0,.2],[1,.2]],[[.5,.2],[.5,1]]],
 ㅠ:[[[0,.2],[1,.2]],[[.32,.2],[.32,1]],[[.68,.2],[.68,1]]]
}
const joined={ㅘ:['ㅗ','ㅏ'],ㅚ:['ㅗ','ㅣ'],ㅝ:['ㅜ','ㅓ'],ㅟ:['ㅜ','ㅣ']}
const heads=[...'ㄱㄲㄴㄷㄸㄹㅁㅂㅃㅅㅆㅇㅈㅉㅊㅋㅌㅍㅎ'],middles=[...'ㅏㅐㅑㅒㅓㅔㅕㅖㅗㅘㅙㅚㅛㅜㅝㅞㅟㅠㅡㅢㅣ']
const tails=['','ㄱ','','','ㄴ','','','ㄷ','ㄹ','','','','','','','','ㅁ','ㅂ','','ㅅ','','ㅇ','ㅈ','ㅊ','','ㅌ','ㅍ','ㅎ']
const digits={1:[[[.1,.2],[.4,0],[.4,1]]],9:[ring(.35,.3,.3),[[.65,.3],[.6,.7],[.3,1]]]}
function letter(c){
 if(digits[c])return {wide:.85,strokes:digits[c]}
 const k=c.charCodeAt(0)-0xac00,middle=middles[Math.floor(k/28)%21],tail=tails[k%28]
 const [low,side]=joined[middle]||(flat[middle]?[middle]:[null,middle])
 const strokes=[],put=(list,x,y,w,h)=>strokes.push(...list.map(s=>s.map(([u,v])=>[x+u*w,y+v*h])))
 put(consonants[heads[Math.floor(k/588)]],low&&!side?.18:.04,0,low&&!side?.64:.5,low?tail?.34:.5:tail?.54:.9)
 if(low)put(flat[low],0,tail?.4:.56,side?.62:1,tail?.22:.4)
 if(side)put(upright[side],.64,0,.36,tail?.6:1)
 if(tail)put(consonants[tail],.18,.68,.68,.32)
 return {wide:1.2,strokes}
}
function word(text){
 let x=0
 const strokes=[]
 for(const c of text){
  const {wide,strokes:list}=letter(c)
  strokes.push(...list.map(s=>s.map(([u,v])=>[x+u,v])))
  x+=wide
 }
 return {width:x-.2,strokes}
}

// The solids of a building of this size. `box` takes the two ends on each axis,
// so that two volumes which touch share exactly the same plane.
function plan(g){
 const solids=[],paving=[]
 const pave=points=>paving.push(points.map(p=>[...p,0]))
 const box=(x0,x1,y0,y1,z0,z1,look={})=>{
  const s={x0,x1,y0,y1,z0,z1,fill:'wall',...look}
  solids.push(s)
  return s
 }
 // A convex outline, counter-clockwise, drawn out along x or y: a pitched roof,
 // a vault or a ramp.
 function extrude(axis,from,to,outline,look){
  const [t0,t1,z0,z1]=[0,1].flatMap(i=>[Math.min(...outline.map(p=>p[i])),Math.max(...outline.map(p=>p[i]))])
  return axis==='x'?box(from,to,t0,t1,z0,z1,{axis,outline,...look}):box(t0,t1,from,to,z0,z1,{axis,outline,...look})
 }
 // `wall` cuts it off where it comes out of the front of a building.
 const round=(x,y,r,z0,z1,{wall=y-r,...look})=>box(x-r,x+r,wall,y+r,z0,z1,{round:r,tip:1,...look})
 // The walls that carry signs and, unless the roof is pitched, what stands on it.
 const body=(x0,x1,y0,y1,z0,z1,look)=>box(x0,x1,y0,y1,z0,z1,{main:true,out:true,cap:'trim',top:terrace,...look})
 const wing=(x0,x1,y0,y1,z0,z1,look)=>box(x0,x1,y0,y1,z0,z1,{out:true,cap:'trim',top:terrace,...look})
 function units(s,{core=true,fans=2}={}){
  const w=s.x1-s.x0,d=s.y1-s.y0,x=(s.x0+s.x1)/2,y=(s.y0+s.y1)/2,z=s.z1
  const at=(u,v,a,b,h,look)=>box(u-a/2,u+a/2,v-b/2,v+b/2,z,z+h,look)
  if(core)at(x-w*.26,y-d*.16,Math.min(4600,w*.24),Math.min(3800,d*.32),2300,{cap:'trim',part:'roof-core',top:terrace,face:f=>f.vent(z)})
  const a=Math.min(2400,w*.16),b=Math.min(1700,d*.2)
  for(let i=0;i<Math.min(fans,n(w/9000));i++)at(x+w*.2+i*(a+500),y-d*.1,a,b,760,{fill:'steel',part:'air-unit',top:fan})
 }
 // Rows of solar panels, which most public roofs carry.
 function solar(x0,x1,y0,y1,z){
  const rows=Math.max(1,Math.floor((y1-y0)/2400))
  for(let i=0;i<rows;i++){
   const y=y0+(y1-y0)*(i+.5)/rows-700
   extrude('x',x0,x1,[[y,z+150],[y+1400,z+150],[y,z+850]],{fill:'steel',cap:'blue',part:'solar',ribs:1100})
  }
 }
 // A low fence of posts and rails, open to look through.
 function fence(points,high=1000){
  for(let i=1;i<points.length;i++){
   const [[a,b],[c,e]]=points.slice(i-1,i+1),count=Math.max(1,n(Math.hypot(c-a,e-b)/420))
   const at=(t,z)=>[a+(c-a)*t,b+(e-b)*t,z]
   box(Math.min(a,c)-20,Math.max(a,c)+20,Math.min(b,e)-20,Math.max(b,e)+20,0,high,{bare:true,over(k){
    k.lines([[at(0,high-120),at(1,high-120)],[at(0,250),at(1,250)]],1,'fence')
    k.lines(Array.from({length:count+1},(_,j)=>[at(j/count,0),at(j/count,high)]),.9,'fence')
   }})
  }
 }
 // Every door has a way in without steps: a ramp of 1:12 at least 1.2 m wide
 // with a handrail (장애인등편의법 시행규칙 별표 1 제12호). Steps lead up in front.
 function porch(x,wide,y,deep,{rise=300,side=1,lane=1400}={}){
  const steps=rise>150,front=y+deep-(steps?320:0),a=x+side*wide/2,b=a+side*12*rise
  box(x-wide/2,x+wide/2,y,front,0,rise,{fill:'slab',part:'landing'})
  if(steps)box(x-wide/2,x+wide/2,front,front+320,0,rise/2,{fill:'slab',part:'step'})
  extrude('y',y+60,y+60+lane,side>0?[[a,0],[b,0],[a,rise]]:[[b,0],[a,0],[a,rise]],{fill:'slab',part:'ramp',over(k){
   const Y=y+60+lane,at=(t,z)=>[a+(b-a)*t,Y,rise*(1-t)+z]
   k.lines([[at(0,850),at(1,850)],[at(0,480),at(1,480)],...[0,.5,1].map(t=>[at(t,0),at(t,850)])],1.5,'handrail')
  }})
 }
 function canopy(x0,x1,y0,y1,z,{posts=0,inset=300,thick=300,...look}={}){
  for(let i=0;i<posts;i++){
   const x=x0+inset+(x1-x0-2*inset)*(posts>1?i/(posts-1):.5),y=y1-inset
   const floor=solids.find(s=>s.part==='landing'&&s.x0<x&&x<s.x1&&s.y0<y&&y<s.y1)
   box(x-110,x+110,y-110,y+110,floor?.z1||0,z,{fill:'steel',part:'post'})
  }
  return box(x0,x1,y0,y1,z,z+thick,{fill:'steel',cap:'roof',part:'canopy',out:true,...look})
 }
 // A board with a name. The white ones are lit from inside at night.
 function sign(x,front,z,text,size,fill='white'){
  const half=(word(text).width+.8)*size/2
  box(x-half,x+half,front-140,front,z,z+size*1.6,{fill,part:'sign',face(f){
   if(f.where!=='front')return
   if(fill==='white')f.rect(0,z,f.span,size*1.6,'white',.78,'storefront')
   f.text(text,f.span/2,z+size*.3,size)
  }})
 }
 function flags(x,y,count,high=7200){
  for(let i=0;i<count;i++){
   const u=x+i*1500
   box(u-45,u+45,y-45,y+45,0,high,{fill:'steel',part:'flagpole'})
   box(u+45,u+1250,y-12,y+12,high-980,high-130,{fill:['white','green','blue'][i%3],part:'flag'})
  }
 }
 // A pitched roof over a rectangle, with its ridge along one axis.
 function gable(axis,from,to,a,b,z,rise,{ends='wall',tiles=900,...look}={}){
  const edge=180
  return extrude(axis,from,to,[[a,z],[b,z],[b,z+edge],[(a+b)/2,z+edge+rise],[a,z+edge]],
   {fill:'roof',ends,out:true,part:'pitched-roof',ribs:tiles,...look})
 }
 const {w,d}=g
 const door=plans[g.type]({...g,W:w/2,F:d/2,B:-d/2},{box,extrude,round,body,wing,units,solar,fence,pave,porch,canopy,sign,flags,gable})
 const main=solids.find(s=>s.main)
 // The strip from the front wall to the street is paved. A fenced yard has a path
 // instead and shows the ground it stands on.
 if(!paving.length)pave([[-w/2,main.y1],[w/2,main.y1],[w/2,d/2],[-w/2,d/2]])
 return {solids,paving,door:door||0,body:main}
}
const terrace=(k,{x0,x1,y0,y1,z1})=>{
 for(const [e,scale] of [[200,.82],[400,.57]])k.area([[x0+e,y0+e],[x1-e,y0+e],[x1-e,y1-e],[x0+e,y1-e]].map(p=>[...p,z1]),'roof',scale,'terrace')
}
const fan=(k,{x0,x1,y0,y1,z1})=>{
 const r=Math.min(x1-x0,y1-y0)*.34
 k.area(ring((x0+x1)/2,(y0+y1)/2,r).slice(1).map(p=>[...p,z1]),'roof',.7,'fan')
}

// From far to near. Two solids that are apart along x, y or z have an order
// along that axis. If the axes disagree the two never meet on the screen.
function order(list,bx,by){
 const sides=[['x0','x1',bx],['y0','y1',by],['z0','z1',1]].filter(([,,v])=>Math.abs(v)>1e-6)
 const over=(p,q)=>{
  let far=false,near=false
  for(const [lo,hi,v] of sides){
   if(p[hi]<=q[lo]+1)v>0?near=true:far=true
   else if(q[hi]<=p[lo]+1)v>0?far=true:near=true
  }
  return near&&!far
 }
 // What still lies behind each solid. One with nothing behind it is next.
 const behind=new Map(list.map(q=>[q,new Set(list.filter(p=>p!==q&&over(p,q)))])),result=[]
 while(behind.size){
  const next=[...behind.keys()].find(q=>!behind.get(q).size)||behind.keys().next().value
  behind.delete(next)
  for(const set of behind.values())set.delete(next)
  result.push(next)
 }
 return result
}
// Each solid is convex, so its own visible faces never cover one another.
function faces(s){
 const {x0,x1,y0,y1,z0,z1}=s
 if(s.round){
  const x=(x0+x1)/2,y=y1-s.round,lean=s.round*(1-s.tip),high=z1-z0
  const at=(i,z,r)=>[x+r*Math.cos(i*Math.PI/10),Math.max(y0,y+r*Math.sin(i*Math.PI/10)),z]
  const list=Array.from({length:20},(_,i)=>{
   const p=at(i,z0,s.round),q=at(i+1,z0,s.round),a=q[1]-p[1],b=p[0]-q[0],k=high/Math.hypot(a,b)
   return {curved:true,points:[p,q,at(i+1,z1,s.round*s.tip),at(i,z1,s.round*s.tip)],normal:[k*a,k*b,lean]}
  })
  if(s.tip)list.push({cap:true,normal:[0,0,1],points:list.map(q=>q.points[3])})
  return list
 }
 const outline=s.outline||[[y0,z0],[y1,z0],[y1,z1],[y0,z1]],along=s.axis!=='y'
 const [e0,e1]=along?[x0,x1]:[y0,y1],at=([t,z],e)=>along?[e,t,z]:[t,e,z]
 const list=outline.map((p,i)=>{
  const q=outline[(i+1)%outline.length],t=q[1]-p[1],z=p[0]-q[0]
  return {cap:z>0,rim:[p,q],points:[at(p,e0),at(q,e0),at(q,e1),at(p,e1)],normal:along?[0,t,z]:[t,0,z],curved:s.curved&&z>0}
 })
 for(const [e,sign] of [[e0,-1],[e1,1]])list.push({end:true,points:outline.map(p=>at(p,e)),normal:along?[sign,0,0]:[0,sign,0]})
 return list
}
// The line around points on a plane. A shadow and the outer line of a solid are both that.
function hull(points){
 const list=points.toSorted((p,q)=>p[0]-q[0]||p[1]-q[1])
 const half=list=>{
  const out=[]
  for(const q of list){
   while(out.length>1){
    const [a,b]=out.slice(-2)
    if((b[0]-a[0])*(q[1]-a[1])-(b[1]-a[1])*(q[0]-a[0])>0)break
    out.pop()
   }
   out.push(q)
  }
  return out.slice(0,-1)
 }
 return half(list).concat(half(list.reverse()))
}
// A soft floor as thin as a mat is ground: it casts no shadow and is painted before the shadows.
const mat=s=>!s.bare&&!s.round&&s.z0===0&&s.z1<=60
// Everything of a building that light falls on, see wallshade.js.
const stands=g=>plan(g).solids.filter(s=>!s.bare&&!mat(s))
const corners=g=>stands(g).map(s=>faces(s).flatMap(q=>q.points))
// Simple boxes for the view that turns. A roof or a dome is cut
// into three layers.
function boxes(g){
 return plan(g).solids.filter(s=>!s.bare).flatMap(s=>{
  const {x0,x1,y0,y1,z0,z1,axis,outline,round}=s
  if(!outline&&!(round&&s.tip<1))return [{x0,x1,y0,y1,z0,z1}]
  return [0,1,2].map(i=>{
   const low=z0+(z1-z0)*i/3,high=z0+(z1-z0)*(i+1)/3,mid=(low+high)/2
   if(round){
    const r=round*(1-(1-s.tip)*(i+.5)/3),x=(x0+x1)/2,y=(y0+y1)/2
    return {x0:x-r,x1:x+r,y0:y-r,y1:y+r,z0:low,z1:high}
   }
   const cut=[]
   outline.forEach(([t,z],j)=>{
    const [u,v]=outline[(j+1)%outline.length]
    if(z!==v&&(z-mid)*(v-mid)<=0)cut.push(t+(u-t)*(mid-z)/(v-z))
   })
   const a=Math.min(...cut),b=Math.max(...cut)
   return axis==='x'?{x0,x1,y0:a,y1:b,z0:low,z1:high}:{x0:a,x1:b,y0,y1,z0:low,z1:high}
  })
 }).map(({x0,x1,y0,y1,z0,z1})=>({x:(x0+x1)/2,y:(y0+y1)/2,w:x1-x0,d:y1-y0,z:z0,h:z1}))
}
function body(g){
 const {x0,x1,y0,y1,z1}=plan(g).body
 return {x:n((x0+x1)/2),y:n((y0+y1)/2),w:n(x1-x0),d:n(y1-y0),top:n(z1)}
}
// What already stands on the roof of the main volume, for fittings placed there.
function roof(g){
 const {solids,body:b}=plan(g)
 return solids.filter(s=>s!==b&&s.z1>b.z1&&s.x0<b.x1&&s.x1>b.x0&&s.y0<b.y1&&s.y1>b.y0)
  .map(s=>({x:(s.x0+s.x1)/2,y:(s.y0+s.y1)/2,w:s.x1-s.x0,d:s.y1-s.y0,h:s.z1-b.z1}))
}
const door=g=>has(g.type)?plan(g).door:0
// A vault, a tiled roof and a thin slab carry no tanks or antennas.
const bareRoof=type=>has(type)&&!!plans[type].bareRoof

function draw(g,kit){
 const {bx,by,rise,project,path,poly,facade,colours,mono,original,tint}=kit
 const colour=name=>colours[name]||(mono?colours.roof:soft[name][+original])
 const text=(f,value,u,z,size,scale=size/330)=>{
  const {width,strokes}=word(value),turn=f.front?f.sign:-f.sign
  f.flush()
  path(strokes.map(s=>'M'+s.map(([a,b])=>f.point(u+turn*(a-width/2)*size,z+(1-b)*size)).join(' ')).join(''),'none',scale,'lettering')
 }
 // The painters that civicplans.js uses on a wall. u runs along the wall, z is up.
 function wall(f){
  const rect=(u,z,w,h,c,scale=.7,part='panel')=>f.rect(u,z,w,h,colour(c),scale,part)
  const {line,span}=f
  return {...f,rect,span,where:f.front?f.sign>0?'front':'back':f.sign>0?'right':'left',
   text:(value,u,z,size,scale)=>text(f,value,u,z,size,scale),
   shape:(points,c,scale=.6,part='mark')=>path('M'+points.map(p=>f.point(...p)).join(' ')+'Z',colour(c),scale,part),
   band:(z,h,c,part='band')=>rect(0,z,span,h,c,.75,part),
   door(u,z,w=2200,h=2500){
    rect(u-w/2-130,z,w+260,h+150,'trim',.9,'entry')
    rect(u-w/2,z,w,h,'pane',.8,'door')
    line(u,z,0,h,.9,'door-frame')
    for(const s of [-1,1])line(u+s*130,z+850,0,500,1,'handle')
   },
   glazing(a,b,z,top,{pitch=1500,bar=.74,part='storefront'}={}){
    rect(a,z,b-a,top-z,'glass',.9,part)
    const count=Math.max(1,n((b-a)/pitch))
    for(let i=1;i<count;i++)line(a+(b-a)*i/count,z,0,top-z,.65,'mullion')
    if(bar)line(a,z+(top-z)*bar,b-a)
    f.flush()
   },
   // Even bays of windows between a and b, floor by floor.
   cross(u,z,size,c){
    const a=size/2,b=size/6
    this.shape([[-b,-a],[b,-a],[b,-b],[a,-b],[a,b],[b,b],[b,a],[-b,a],[-b,b],[-a,b],[-a,-b],[-b,-b]].map(([x,y])=>[u+x,z+y]),c,.7,'cross')
   },
   windows({a=0,b=span,z,step=0,floors=1,pitch=3200,share=.62,sill=900,h=1500,cols=2,part='pane',frame}){
    const count=Math.max(1,n((b-a)/pitch)),bay=(b-a)/count,w=bay*share
    const each=paint=>{for(let i=0;i<floors;i++)for(let j=0;j<count;j++)paint(a+bay*(j+.5)-w/2,z+i*step+sill)}
    if(frame)each((u,v)=>rect(u-130,v-130,w+260,h+260,frame,.7,'frame'))
    else each((u,v)=>rect(u-60,v-120,w+120,120,'trim',.6,'sill'))
    each((u,v)=>rect(u,v,w,h,'pane',.84,part))
    each((u,v)=>{for(let q=1;q<cols;q++)line(u+w*q/cols,v,0,h,.62,'mullion')})
    f.flush()
   },
   vent(z){
    rect(span*.15,z+350,span*.7,1000,'glass',.8,'grille')
    for(let j=1;j<4;j++)line(span*.15,z+350+250*j,span*.7)
   }}
 }
 // A round wall is seen from a quarter turn left to a quarter turn right of the viewer.
 const facing=Math.atan2(bx,by)
 const k={front:by>1e-6,sight:[facing-Math.PI/2,facing+Math.PI/2],
  area:(points,c,scale=.7,part='')=>path(poly(points),colour(c),scale,part),
  lines:(list,scale=.7,part='')=>path(list.map(l=>'M'+l.map(p=>project(...p)).join(' ')).join(''),'none',scale,part)}
 const seen=([a,b,c])=>a*bx+b*by+c*rise>1e-6
 // The ribs of a metal roof and the rows of a tiled one follow its slope.
 function ribs(s,visible){
  if(s.round){k.lines(visible.filter(q=>q.curved).slice(1).map(q=>[q.points[0],q.points[3]]),.6,'mullion');return}
  const along=s.axis==='x',[e0,e1]=along?[s.x0,s.x1]:[s.y0,s.y1],count=Math.max(2,n((e1-e0)/s.ribs))
  const at=([t,z],e)=>along?[e,t,z]:[t,e,z],list=[]
  for(const {rim,cap} of visible)if(cap&&rim[0][0]!==rim[1][0])
   for(let i=1;i<count;i++)list.push(rim.map(p=>at(p,e0+(e1-e0)*i/count)))
  k.lines(list,.5,'rib')
 }
 const silhouette=visible=>'M'+hull(visible.flatMap(q=>q.points.map(p=>project(...p).split(' ').map(Number)))).map(p=>p.join(' ')).join(' ')+'Z'
 function solid(s){
  if(s.bare){s.over(k);return}
  const visible=faces(s).filter(q=>seen(q.normal)),paint=colour(s.fill)
  const shade=({normal:[a,b],end,cap})=>cap?colour(s.cap||s.fill):tint(end&&s.ends?colour(s.ends):paint,Math.abs(a)>Math.abs(b)?.84:.94)
  const curved=visible.filter(q=>q.curved)
  if(curved.length)path(curved.map(q=>poly(q.points)).join(''),shade({...curved[0],cap:!s.round}),0,s.part)
  for(const q of visible)if(!q.curved)path(poly(q.points),shade(q),s.line??.78,s.part)
  if(s.ribs)ribs(s,visible)
  if(s.face)for(const front of [false,true]){
   if(Math.abs(front?by:bx)<1e-6)continue
   const f=facade({x:(s.x0+s.x1)/2,y:(s.y0+s.y1)/2,w:s.x1-s.x0,d:s.y1-s.y0},front)
   s.face(wall(f))
   f.flush()
  }
  s.top?.(k,s)
  if(s.out||s.round)path(silhouette(visible),'none',s.out?0:.78,s.main?'outline':'',!!s.out)
  s.over?.(k)
 }
 const {solids,paving}=plan(g)
 for(const points of paving)k.area(points,'slab',.6,'apron')
 for(const s of solids)if(mat(s))solid(s)
 kit.paved?.()
 for(const s of order(solids.filter(s=>!mat(s)),bx,by))solid(s)
}
root.AtlasCivic={plans,has,order,boxes,stands,faces,corners,hull,body,roof,door,bareRoof,draw}
})(globalThis)
