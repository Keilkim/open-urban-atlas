// The picture of a stream: a few flat faces with thin lines on them, for the page
// and, while the view turns, for the canvas of massing.js.
(function(root){
'use strict'
const S=root.AtlasStreams,O=root.AtlasOpenings
const colors={water:'#cfe2ef',ripple:'#7fa6bf',wall:'#edebe6',dark:'#d8d4cb',light:'#f8f6f1',warm:'#e4dccd',mortar:'#bdb7ab',seam:'#a59f92',side:'#e3e0da',joint:'#d5d1c9'}
// Always the same ripples and stones in the same place.
const noise=n=>{const v=Math.sin(n*127.1)*43758.5453;return v-Math.floor(v)}
// Courses of stone, half a metre high, below a cap. `along` counts from a fixed
// place in the plan, so that nothing slides while an end is pulled.
const course=500,block=1000,cap=200
function courses(place,from,to,phase,low){
 const lines=[[place(from,-cap),place(to,-cap)]]
 for(let z=-cap,row=0;z>low+100;z-=course,row++){
  const next=Math.max(low,z-course)
  if(next>low)lines.push([place(from,next),place(to,next)])
  for(let a=Math.ceil((from+phase)/block-row%2/2)*block+row%2*block/2-phase;a<to;a+=block)if(a>from)lines.push([place(a,z),place(a,next)])
 }
 return lines
}
// The stones of a wall: their joints and those that have a tone of their own.
// Squared blocks in courses, round field stones in mortar, or squared stones set
// on their corner between ribs of concrete, as below many a Korean road.
const tones=['dark','light','warm']
function stones(kind,place,from,to,phase,low){
 const made=[]
 if(kind==='natural'){
  // Rows of stones of uneven length. Every corner is cut off twice, so none is square.
  const rows=Math.max(1,Math.round((-cap-low)/430)),high=(-cap-low)/rows
  for(let row=0;row<rows;row++){
   const z=low+row*high
   for(let k=Math.floor((from+phase)/620)-1;k*620-phase<to;k++){
    const edge=n=>n*620+(noise(n*3.7+row*11.3)-.5)*330+(row%2)*310-phase,l=edge(k)+28,r=edge(k+1)-28,seed=k*7.1+row*3.3
    if(r<=from||l>=to)continue
    const up=z+high-26-noise(seed+2)*46,down=z+20+noise(seed+4)*40,w=r-l,h=up-down
    const ring=[[.0,.34],[.1,.1],[.32,0],[.72,.03],[.93,.16],[1,.5],[.95,.82],[.7,1],[.3,.97],[.07,.78]]
     .map(([x,y],i)=>[Math.max(from,Math.min(to,l+w*Math.max(0,Math.min(1,x+(noise(seed+i)-.5)*.07)))),Math.max(low,down+h*Math.max(0,Math.min(1,y+(noise(seed+i+20)-.5)*.1)))])
    made.push({ring:ring.map(q=>place(...q)),fill:[...tones,'wall','wall'][Math.floor(noise(seed+9)*5)]})
   }
  }
  return {lines:[[place(from,-cap),place(to,-cap)]],stones:made,ground:'mortar'}
 }
 if(kind==='diamond'){
  // A cap and a foot of concrete, a rib every six metres.
  const d=330,top=-cap-150,foot=low+150,lines=[[place(from,top),place(to,top)]],ribs=[]
  if(foot<top)lines.push([place(from,foot),place(to,foot)])
  for(let a=Math.ceil((from+phase)/6000)*6000-phase;a<to;a+=6000)if(a>from+300&&a<to-300){
   ribs.push(a)
   for(const s of [-120,120])lines.push([place(a+s,foot),place(a+s,top)])
  }
  const cut=(x,z)=>[Math.max(from,Math.min(to,x)),Math.max(foot,Math.min(top,z))]
  for(let j=0;top-j*d>foot-d;j++)for(let i=Math.floor((from+phase)/(2*d))-1;i*2*d-phase<to+d;i++){
   const x=i*2*d+(j%2)*d-phase,z=top-j*d
   if(x+d<=from||x-d>=to||ribs.some(a=>Math.abs(a-x)<d+120))continue
   // Cut along the edges of the field, a corner beyond them is dropped.
   const ring=clip([[x-d,z],[x,z-d],[x+d,z],[x,z+d]],from,to,foot,top)
   if(ring.length<3)continue
   const n=noise(i*5.3+j*17.9)
   made.push({ring:ring.map(q=>place(...cut(...q))),fill:n<.2?'dark':n<.4?'light':n<.52?'warm':'wall'})
  }
  return {lines,stones:made}
 }
 const lines=courses(place,from,to,phase,low)
 for(let z=-cap,row=0;z>low+100;z-=course,row++){
  const next=Math.max(low,z-course)
  for(let k=Math.floor((from+phase)/block-row%2/2);k*block+row%2*block/2-phase<to;k++){
   const n=noise(k*3.1+row*7.7),a=Math.max(from,k*block+row%2*block/2-phase),b=Math.min(to,k*block+row%2*block/2-phase+block)
   if(n<.45&&b>a)made.push({ring:[[a,z],[b,z],[b,next],[a,next]].map(q=>place(...q)),fill:tones[Math.floor(n/.15)],plain:true})
  }
 }
 return {lines,stones:made}
}
function clip(ring,x0,x1,z0,z1){
 for(const [i,n,s] of [[0,x0,1],[0,x1,-1],[1,z0,1],[1,z1,-1]])ring=ring.flatMap((p,k)=>{
  const q=ring[(k+1)%ring.length],a=(p[i]-n)*s,b=(q[i]-n)*s,t=a/(a-b)
  return [...a>=0?[p]:[],...a>=0!==b>=0?[[p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t]]:[]]
 })
 return ring
}
function ripples(from,to,a,b,phase,z){
 const lines=[],rows=Math.max(1,Math.round((b-a)/2600)),step=3400
 for(let row=0;row<rows;row++)for(let k=Math.floor((from+phase)/step);k*step-phase<to;k++){
  const seed=k*17+row*5.3,x=k*step-phase+noise(seed)*1400,y=a+(row+.2+.6*noise(seed+1))*(b-a)/rows
  lines.push([[Math.max(from,x),y,z],[Math.min(to,x+700+noise(seed+2)*1300),y,z]])
 }
 return lines.filter(([p,q])=>q[0]>p[0])
}
// Every face that the eye sees, from back to front, in local mm. `eye` looks from
// there. An open end shows the stream going on behind it as far as one can see.
function faces(p,eye){
 const c=p.bed,{x,half,wall,sides,a,b,water,closed,ford}=c,{walk}=S,list=[]
 const reach=-water*Math.abs(eye[0])/eye[2]+100,[X0,X1]=closed.map((shut,i)=>(i?1:-1)*(shut?x-half+wall:x+reach))
 const phase=root.AtlasBearing.rot([1,0,0],root.AtlasBearing.angle(p)).reduce((sum,n,i)=>sum+n*(i<2?p.position[i]:0),0)
 const flat=(x0,x1,y0,y1,z,fill,more)=>({ring:[[x0,y0,z],[x1,y0,z],[x1,y1,z],[x0,y1,z]],fill,...more})
 const upright=(y,low,high,{lines=[],stones=[],ground='wall'}={})=>({ring:[[X0,y,low],[X1,y,low],[X1,y,high],[X0,y,high]],fill:ground,line:'seam',lines,stones})
 list.push(flat(X0,X1,a,b,water,'water',{line:'ripple',lines:ripples(X0,X1,a,b,phase,water),bold:true}))
 // The far side, the stepping stones, the near side.
 const far=eye[1]<0?1:-1
 for(const s of [far,-far]){
  const dry=sides.includes(s),edge=s<0?a:b,back=s*wall,foot=dry?walk:water,seen=s*eye[1]<0
  if(dry){
   if(seen)list.push(upright(edge,water,walk))
   const rim=edge+s*350,joints=[[[X0,rim,walk],[X1,rim,walk]]]
   for(let n=Math.ceil((X0+phase)/1500)*1500-phase;n<X1;n+=1500)joints.push([[n,edge,walk],[n,back,walk]])
   list.push(flat(X0,X1,Math.min(edge,back),Math.max(edge,back),walk,'path',{line:'joint',lines:joints}))
  }
  if(seen)list.push(upright(back,foot,0,stones(c.face,(u,z)=>[u,back,z],X0,X1,phase,foot)))
  if(s===far)for(const [x0,y0,x1,y1] of far>0?[...ford].reverse():ford){
   const top=water+S.stone.up,u=eye[0]<0?x0:x1,v=eye[1]<0?y0:y1
   for(const [p,q] of [[[u,y0],[u,y1]],[[x0,v],[x1,v]]])list.push({ring:[[...p,water],[...q,water],[...q,top],[...p,top]],fill:'side'})
   list.push(flat(x0,x1,y0,y1,top,'cap'))
  }
 }
 closed.forEach((shut,i)=>{
  const e=i?1:-1,u=i?X1:X0
  if(!shut||e*eye[0]>=0)return
  const ring=[[u,-wall,0],[u,-wall,sides.includes(-1)?walk:water],[u,a,sides.includes(-1)?walk:water],[u,a,water],[u,b,water],[u,b,sides.includes(1)?walk:water],[u,wall,sides.includes(1)?walk:water],[u,wall,0]]
  const {ground,...rest}=stones(c.face,(n,z)=>[u,n,z],-wall,wall,0,sides.length?walk:water)
  list.push({ring,fill:ground||'side',line:'seam',...rest})
 })
 return list
}
// The stone caps of the walls and what closes a narrow gap between two bridges.
const tops=c=>[...c.stones.map(b=>['cap',b]),...c.lids.map(b=>['lid',b])].map(([fill,[x0,y0,x1,y1]])=>({fill,ring:[[x0,y0,0],[x1,y0,0],[x1,y1,0],[x0,y1,0]]}))
// Its outline on the ground, open where another stream goes on from it.
function outline(p){
 const {x,pits,through:[left,right]}=p.bed
 return pits.flatMap(([x0,y0,x1,y1])=>{
  const [a,b,c,d]=[[x0,y0],[x1,y0],[x1,y1],[x0,y1]],end=left&&x0<1-x?[]:[a]
  return right&&x1>x-1?[[a,b],[c,d,...end]]:[[a,b,c,d,...end]]
 })
}
const holes=p=>p.bed.pits.map(([x0,y0,x1,y1])=>[[x0,y0],[x1,y0],[x1,y1],[x0,y1]].map(q=>S.world(p,q)))
// Where the sun does not come: `floors` and `path` are outlines on the screen.
// (dx, dy) is how far the light goes sideways on a millimetre of depth. It comes in
// through the open parts, so what it reaches down there is their outline, moved.
function shade(beds,project,dx,dy){
 const P=root.AtlasPlots,draw=(p,rings)=>rings.map(ring=>O.loop(ring.map(q=>project(S.world(p,q))))).join('')
 let path='',floors=''
 for(const p of beds){
  const {x,wall,sides,a,b,water,closed}=p.bed,light=root.AtlasBearing.rot([dx,dy],-root.AtlasBearing.angle(p)),far=12000
  const pits=beds.flatMap(q=>q.bed.pits.map(([x0,y0,x1,y1])=>S.inward(p,[...S.world(q,[x0,y0]).slice(0,2),...S.world(q,[x1,y1]).slice(0,2)])))
  // Beyond an open end it goes on, and so does the light.
  for(const [i,shut] of closed.entries())if(!shut)for(const r of pits)if(Math.abs(r[i*2]-(i?x:-x))<1&&!pits.some(q=>Math.abs(q[2-i*2]-r[i*2])<1))r[i*2]+=(i?1:-1)*far
  const X=closed.map((shut,i)=>(i?1:-1)*(shut?x-p.bed.half+wall:x+far)),dark=[]
  const flat=(y0,y1,z)=>{
   const ring=([l,t,r,d])=>[[l,t,z],[r,t,z],[r,d,z],[l,d,z]],box=[X[0],y0,X[1],y1]
   floors+=draw(p,[ring(box)])
   dark.push(...P.carve(box,pits.map(r=>r.map((n,i)=>n-light[i%2]*z))).map(ring))
  }
  // A wall across axis v at `at`, facing `face`. Slanted along the light its lit
  // parts are rectangles again.
  const upright=(v,at,face,[from,to],top,foot)=>{
   const u=1-v,by=light[v],run=light[u],lit=by*face>=0?[]:pits.map(r=>{
    const t=[r[v],r[v+2]].map(n=>(at-n)/by).sort((m,n)=>m-n)
    return [r[u],t[0],r[u+2],t[1]]
   })
   for(const [l,t,r,d] of P.carve([from-far,-top,to+far,-foot],lit)){
    const ring=[[l+run*t,t],[r+run*t,t],[r+run*d,d],[l+run*d,d]].map(([n,z])=>[Math.max(from,Math.min(to,n)),z])
    dark.push(ring.map(([n,z])=>v?[n,at,-z]:[at,n,-z]))
   }
  }
  flat(a,b,water)
  for(const s of [-1,1]){
   const dry=sides.includes(s)
   if(dry){flat(...(s<0?[-wall,a]:[b,wall]),S.walk);upright(1,s<0?a:b,-s,X,S.walk,water)}
   upright(1,s*wall,-s,X,0,dry?S.walk:water)
  }
  closed.forEach((shut,i)=>shut&&upright(0,X[i],i?-1:1,[-wall,wall],0,water))
  path+=draw(p,dark)
 }
 return {path,floors,depth:beds[0].bed.sides.length?-S.walk:-beds[0].bed.water}
}
function sorted(stones=[]){
 const sets=new Map()
 for(const q of stones)sets.get(q.fill)?.push(q)||sets.set(q.fill,[q])
 return sets
}
function paints(style,ink){
 const mono=ink.mode==='mono',wall=ink.fill||null
 const own={path:style.sidewalkFill,cap:wall||style.curbFill,lid:wall||style.sidewalkFill}
 for(const [k,v] of Object.entries(colors))own[k]=mono?k==='seam'||k==='joint'||k==='ripple'?ink.innerStroke:'#ffffff':wall&&['wall','side','mortar',...tones].includes(k)?wall:v
 return own
}
// The ground around the openings of a stream, as flat pieces in the scene: light comes past them only.
function lids(beds){
 const p=beds[0],far=12000
 const pits=beds.flatMap(q=>q.bed.pits.map(([x0,y0,x1,y1])=>S.inward(p,[...S.world(q,[x0,y0]).slice(0,2),...S.world(q,[x1,y1]).slice(0,2)])))
 for(const q of beds){
  // Beyond an open end the stream goes on, and so does the light.
  for(const [i,shut] of q.bed.closed.entries())if(!shut){
   const [u,v]=S.local(p,S.world(q,[(i?1:-1)*q.bed.x,0]))
   for(const r of pits)for(const k of [0,1,2,3]){
    const at=k%2?v:u,other=k%2?u:v
    if(Math.abs(r[k]-at)<1&&other>r[1-k%2]&&other<r[3-k%2]&&!pits.some(o=>Math.abs(o[(k+2)%4]-r[k])<1&&other>o[1-k%2]&&other<o[3-k%2]))r[k]+=(k<2?-1:1)*far
   }
  }
 }
 const l=Math.min(...pits.map(r=>r[0])),t=Math.min(...pits.map(r=>r[1])),r=Math.max(...pits.map(r=>r[2])),b=Math.max(...pits.map(r=>r[3]))
 return root.AtlasPlots.carve([l-far*2,t-far*2,r+far*2,b+far*2],pits).map(([x0,y0,x1,y1])=>[[x0,y0,0],[x1,y0,0],[x1,y1,0],[x0,y1,0]].map(q=>S.world(p,q)))
}
const eyeOf=(p,view)=>{
 const B=root.AtlasBearing,[dx,dy]=B.camera(B.normal(view+B.angle(p)))
 return [dx,dy,B.g/B.h]
}
const cache=new Map()
// All of it lies around the origin of the stream, like any other drawing.
function draw(p,view,style,ink){
 const B=root.AtlasBearing,turn=B.normal(view+B.angle(p)),key=JSON.stringify([O.name(p),turn,B.pitch,p.position,p.bed,ink,style.sidewalkFill,style.curbFill])
 if(cache.has(key))return cache.get(key)
 const [dx,dy]=B.camera(turn),paint=paints(style,ink),{innerWidth:I,outerWidth:W}=ink
 const at=([x,y,z=0])=>[(x*dy-y*dx)*.8660254,(x*dx+y*dy)*.5*B.g-z*B.h],id=O.name(p),pits=p.bed.pits.map(([x0,y0,x1,y1])=>O.loop([[x0,y0],[x1,y0],[x1,y1],[x0,y1]].map(at))).join('')
 // Stones of one tone share one path.
 const set=f=>[...sorted(f.stones)].map(([fill,list])=>'<path d="'+list.map(q=>O.loop(q.ring.map(at))).join('')+'" fill="'+paint[fill]+'"'+(list[0].plain?'':' stroke="'+paint.seam+'" stroke-width="'+I*.45+'"')+'/>').join('')
 const face=f=>'<path d="'+O.loop(f.ring.map(at))+'" fill="'+paint[f.fill]+'" stroke="'+ink.innerStroke+'" stroke-width="'+I*.8+'"/>'+set(f)+
  (f.lines?.length?'<path d="'+f.lines.map(l=>'M'+l.map(q=>at(q).map(n=>n.toFixed(1)).join(' ')).join('L')).join('')+'" fill="none" stroke="'+paint[f.line]+'" stroke-width="'+I*(f.bold?.5:.4)+'"/>':'')
 const corners=[[-p.bed.x,-p.bed.half],[p.bed.x,-p.bed.half],[p.bed.x,p.bed.half],[-p.bed.x,p.bed.half]].map(at),xs=corners.map(q=>q[0]),ys=corners.map(q=>q[1])
 const x=Math.min(...xs)-W,y=Math.min(...ys)-W
 const result={html:'<g stroke-linejoin="round" stroke-linecap="round"><clipPath id="'+id+'"><path d="'+pits+'"/></clipPath>'+tops(p.bed).map(face).join('')+
  '<g clip-path="url(#'+id+')">'+faces(p,eyeOf(p,view)).map(face).join('')+'</g><path d="'+outline(p).map(line=>line.map((q,i)=>(i?'L':'M')+at(q).map(n=>n.toFixed(1)).join(' ')).join('')).join('')+'" fill="none" stroke="'+ink.outerStroke+'" stroke-width="'+W+'"/></g>',
  box:[x,y,Math.max(...xs)+W-x,Math.max(...ys)+W-y]}
 if(cache.size>=48)cache.delete(cache.keys().next().value)
 cache.set(key,result)
 return result
}
Object.assign(S,{sorted,faces,tops,holes,outline,shade,lids,paints,eyeOf,draw})
})(globalThis)
