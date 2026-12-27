// The solids of the landmarks that art/landmark.js draws, for the shadows on their own
// walls and roofs. The drawing keeps only the faces it shows, so the measures stand here
// once more. tools/test_landmarkshade.js compares every face with the drawing.
globalThis.AtlasLandmarks=(()=>{
'use strict'
const tau=Math.PI*2,M=1000
const block=(x,y,w,d,z)=>[[x-w/2,y-d/2,z],[x+w/2,y-d/2,z],[x+w/2,y+d/2,z],[x-w/2,y+d/2,z]]
const oval=(x,y,rx,ry,z,n=28,e=1)=>Array.from({length:n},(_,i)=>{
 const c=Math.cos((i+.5)*tau/n),s=Math.sin((i+.5)*tau/n)
 return [x+rx*Math.sign(c)*Math.abs(c)**e,y+ry*Math.sign(s)*Math.abs(s)**e,z]
})
// The direction a face looks to, also of one that is not quite flat.
function normal(at){
 const n=[0,0,0]
 for(let i=0,j=at.length-1;i<at.length;j=i++){
  const [a,b,c]=at[j],[d,e,f]=at[i]
  n[0]+=(b-e)*(c+f);n[1]+=(c-f)*(a+d);n[2]+=(a-d)*(b+e)
 }
 return n
}
// Where its corners do not lie in one plane, a face takes a shadow as two flat halves.
function face(at){
 const n=normal(at),long=Math.hypot(...n)
 if(at.length!==4||at.every(q=>Math.abs(q.reduce((s,v,i)=>s+(v-at[0][i])*n[i],0))<long*3))return {at,n}
 return {at,n,halves:[[at[0],at[1],at[2]],[at[0],at[2],at[3]]].map(at=>({at,n:normal(at)}))}
}
// A body between plan rings that match from the ground up, one solid for every step.
// `edges` joins its corners by number: round both rings and up between them.
function loft(rings,cap=true){
 const list=[],n=rings[0].length,edges=rings[0].flatMap((_,i)=>[[i,(i+1)%n],[i+n,(i+1)%n+n],[i,i+n]])
 for(let k=1;k<rings.length;k++){
  const [low,high]=[rings[k-1],rings[k]],faces=low.map((a,i)=>{const j=(i+1)%low.length;return face([a,low[j],high[j],high[i]])})
  if(cap&&k===rings.length-1)faces.push(face(high))
  list.push({at:low.concat(high),faces,edges})
 }
 return list
}
const upright=(x,y,w,d,z,top)=>loft([block(x,y,w,d,z),block(x,y,w,d,top)])
const metres=(x,y,w,d,z,top)=>upright(...[x,y,w,d,z,top].map(n=>n*M))
const round=(r,z,n)=>oval(0,0,r*M,r*M,z*M,n)
// A dome is drawn as one round body: `round` says where it looks to at the corners of a face,
// so that the edge of its shade runs on from face to face. Its steps do not shade each other.
function dome(r,z,h,n){
 const out=([x,y,q])=>[x/r/r,y/r/r,(q-z*M)/h/h]
 return loft(Array.from({length:7},(_,i)=>{const t=i*Math.PI/12.6;return round(r*Math.cos(t),z+h*Math.sin(t),n)}))
  .map(s=>({...s,slope:'dome',faces:s.faces.map(f=>({...f,round:f.at.map(out)}))}))
}

function lotte([dx]){
 const profile=[[0,35.5],[90,35],[180,33.5],[270,31],[350,27.8],[420,24],[470,20.4],[515,16.4],[555,12]]
 const half=z=>{
  const i=Math.max(1,profile.findIndex(q=>q[0]>=z)),[a,x]=profile[i-1],[b,y]=profile[i]
  return (x+(y-x)*(z-a)/(b-a))*M
 }
 const shell=(sign,z)=>{
  const r=half(z),gap=(1.5+Math.max(0,z-466)*.055)*M
  return Array.from({length:9},(_,i)=>{
   const t=-Math.PI/2+i*Math.PI/8,c=Math.cos(t),s=Math.sin(t)
   return [sign*(gap+(r-gap)*Math.abs(c)**.56),sign*r*Math.sign(s)*Math.abs(s)**.56,z*M]
  })
 }
 return [...loft([0,14,70,127,184,241,298,355,411,466].map(z=>oval(0,0,half(z),half(z),z*M,20,.56))),
  ...(dx>=0?[-1,1]:[1,-1]).flatMap(sign=>loft([466,488,510,533,555].map(z=>shell(sign,z))))]
}
function namsan(){
 const part=(r,z,top,s=r,cap=true,n)=>loft([round(r,z,n),round(s,top,n)],cap)
 const deck=(r,z,h,s)=>part(r,z,z+h,s,false),slab=(r,z,h)=>part(r,z,z+h)
 return [...part(21,0,5.2),...part(16,5.2,10.4),...part(8.4,10.4,15.5,7.2),
  ...loft([round(5.6,15.5),round(5.1,60),round(4.9,104)],false),...part(4.9,103,110.5,11.2,false),
  ...slab(12.4,110.5,1.5),...deck(11.6,112,3.4),...slab(13.4,115.4,1.5),...deck(12.6,116.9,3.4),
  ...slab(13.4,120.3,1.5),...deck(11.8,121.8,3.4,11.2),...slab(12,125.2,1.4),...deck(8.8,126.6,3.2,8.4),
  ...slab(9.4,129.8,1.3),...part(6.4,131.1,135.7,5.2),
  ...[[3.1,135.7,150,2.8],[4.2,150,151.4],[2.6,151.4,168],[3.6,168,169.2],[2,169.2,187,1.8],[2.8,187,188],
   [1.5,188,204,1.3],[1.1,204,219,.9],[.55,219,236.7,.3]].flatMap(([r,z,top,s])=>part(r,z,top,s,true,12))]
}
function sixtyThree(){
 const ring=z=>{
  const w=(23.5+12.5*Math.max(0,1-z/158)**1.7)*M,a=w*.42,d=15.5*M,e=7.5*M
  return [[w,-e,z*M],[w,e,z*M],[a,d,z*M],[-a,d,z*M],[-w,e,z*M],[-w,-e,z*M],[-a,-d,z*M],[a,-d,z*M]]
 }
 return [...metres(0,0,78,46,0,9),...loft([9,27,45,63,81,99,117,135,158,181,204,227,243].map(ring)),...metres(0,0,34,17,243,249)]
}
function trade([,dy]){
 const steps=[[12,96,0],[96,118,5.5],[118,140,11],[140,162,16.5],[162,184,22],[184,206,27.5],[206,228,33]]
 return [...metres(0,0,64,50,0,12),...(dy>=0?[-1,1]:[1,-1]).flatMap(s=>steps.flatMap(([z,top,cut])=>metres(s*cut/2,s*9.5,52-cut,19,z,top)))]
}
function jongno(toward,far){
 const plan=z=>[[-28*M,-15*M,z*M],[28*M,-15*M,z*M],...Array.from({length:13},(_,i)=>{
  const t=i*Math.PI/12
  return [28*M*Math.cos(t),(2+16*Math.sin(t))*M,z*M]
 })]
 const cloud=(k,z)=>oval(0,0,32*M*k,20*M*k,z*M,36,.9),part=(k,z,top,s=k,cap=true)=>loft([cloud(k,z),cloud(s,top)],cap)
 return [...loft([0,9,37,65,92].map(plan)),
  ...far([[-23,-10.5],[23,-10.5],[0,12.5]]).flatMap(([x,y])=>loft([92,123].map(z=>oval(x*M,y*M,4.6*M,4.6*M,z*M,16)))),
  ...part(.8,122.5,125,1,false),...part(1,125,126.6),...part(.93,126.6,130.6,.93,false),...part(1,130.6,132),...part(.52,132,134,.5)]
}
function assembly([dx,dy],far){
 const solid=(w,d,z,h)=>metres(0,0,w,d,z,z+h),columns=[]
 for(let i=0;i<8;i++)columns.push([-52.5+i*15,-33],[-52.5+i*15,33])
 for(const y of [-19.8,-6.6,6.6,19.8])columns.push([-52.5,y],[52.5,y])
 const front=([x,y])=>Math.abs(y)===33?y*dy>0||x*dx>0&&Math.abs(x)===52.5:x*dx>0
 const shafts=some=>far(columns.filter(some)).flatMap(([x,y])=>metres(x,y,2.7,2.7,4.8,37.3))
 return [...solid(122,81,0,2.4),...solid(116,75,2.4,2.4),...shafts(c=>!front(c)),...solid(96,57,4.8,32.5),...shafts(front),
  ...solid(116,76,37.3,4.2),...solid(92,58,41.5,2.4),...loft([round(32,43.9,32),round(32,48,32)]),...dome(32,48,20,32)]
}
// A tiled roof sags and lifts its corners. Each of its four slopes is three strips, and no
// strip shades its own slope: `slope` names it.
function hip(far,w,d,z,upperW,upperD,rise,lift){
 const at=(side,u,t)=>{
  const a=(w+(upperW-w)*t)/2,b=(d+(upperD-d)*t)/2,h=z+rise*(.56*t+.44*t*t)+lift*Math.abs(u)**3*(1-t)**2
  return side===0?[a*u,-b,h]:side===1?[a,b*u,h]:side===2?[-a*u,b,h]:[-a,-b*u,h]
 }
 const strips=[]
 for(let side=0;side<4;side++)for(let k=0;k<3;k++){
  const edge=t=>Array.from({length:7},(_,i)=>at(side,i/3-1,t)),low=edge(k/3),high=edge((k+1)/3)
  strips.push({slope:z+'/'+side,middle:at(side,0,(k+.5)/3),at:low.concat(high),
   faces:low.slice(1).map((b,i)=>face([low[i],b,high[i+1],high[i]]))})
 }
 return far(strips,s=>s.middle)
}
function gate([bw,bd,bh],[w,d],[uw,ud],{length,eaves,heights:[lowerWall,lowerRise,upperWall,upperRise]}){
 return ([dx,dy],far)=>{
  const rails=[[0,-(bd/2-750),bw-1100,420],[0,bd/2-750,bw-1100,420],[-(bw/2-750),0,420,bd-1500],[bw/2-750,0,420,bd-1500]]
  const ahead=([x,y])=>x*dx+y*dy>0,fence=some=>far(rails.filter(some)).flatMap(q=>upright(...q,bh,bh+1150))
  const list=[...loft([block(0,0,bw,bd,0),block(0,0,bw-700,bd-700,bh)]),...fence(q=>!ahead(q)),...upright(0,0,w+1500,d+1500,bh,bh+320)]
  let z=bh+320
  list.push(...upright(0,0,w,d,z,z+lowerWall));z+=lowerWall
  list.push(...hip(far,w+eaves*2,d+eaves*2,z-520,uw+300,ud+300,lowerRise+520,720));z+=lowerRise-160
  list.push(...upright(0,0,uw,ud,z,z+upperWall));z+=upperWall
  list.push(...hip(far,uw+eaves*2,ud+eaves*2,z-520,length,260,upperRise+520,760));z+=upperRise
  list.push(...upright(0,0,length+500,420,z-160,z+440))
  for(const s of dx>=0?[-1,1]:[1,-1]){
   const x=s*(length/2+100)
   list.push(...loft([block(x,0,620,520,z-160),block(x,0,420,420,z+1000)]))
  }
  return [...list,...fence(ahead)]
 }
}
// Shells swept along a bent spine. A slice is its recessed foot and the body that leans out over it.
function ddp(toward,far){
 const section=[[-.8,0],[-.84,.17],[-1,.36],[-.9,.66],[-.56,.9],[-.08,1],[.44,.9],[.86,.62],[1,.34],[.84,.17],[.8,0]]
 const sample=(keys,t)=>{
  const n=keys.length-1,i=Math.min(n-1,Math.floor(t*n)),u=t*n-i
  const [a,b,c,d]=[keys[Math.max(0,i-1)],keys[i],keys[i+1],keys[Math.min(n,i+2)]]
  return b.map((_,k)=>.5*(2*b[k]+(c[k]-a[k])*u+(2*a[k]-5*b[k]+4*c[k]-d[k])*u*u+(3*b[k]-a[k]-3*c[k]+d[k])*u*u*u))
 }
 const shell=(keys,count)=>{
  const at=Array.from({length:count+1},(_,i)=>sample(keys,i/count)),list=[]
  const rings=at.map(([x,y,w,h],i)=>{
   const [a,b]=[at[Math.max(0,i-1)],at[Math.min(count,i+1)]],l=Math.hypot(b[0]-a[0],b[1]-a[1])
   const u=(b[1]-a[1])/l,v=(a[0]-b[0])/l,end=Math.sqrt(Math.max(.11,1-Math.abs(2*i/count-1)**7))
   return section.map(([s,z])=>[(x+u*w*s*end)*M,(y+v*w*s*end)*M,Math.max(0,h*z*(.35+.65*end))*M])
  })
  for(let i=0;i<count;i++){
   const [a,b]=[rings[i],rings[i+1]],strip=j=>face([a[j],a[j+1],b[j+1],b[j]]),middle=[5].map(j=>[(a[j][0]+b[j][0])/2,(a[j][1]+b[j][1])/2])[0]
   const ends=[...i?[]:[face(a.toReversed())],...i<count-1?[]:[face(b)]]
   list.push({middle,at:[0,1,9,10].flatMap(j=>[a[j],b[j]]),faces:[0,9].map(strip)},
    {middle,at:a.slice(1,10).concat(b.slice(1,10)),faces:[1,2,3,4,5,6,7,8].map(strip).concat(ends)})
  }
  return far(list,s=>s.middle)
 }
 return far([{at:[-28,16],list:()=>shell([[-124,-34,16,14],[-88,4,30,22],[-36,26,35,29],[24,27,29,25],[74,37,22,19],[116,54,13,12]],26)},
  {at:[52,-30],list:()=>shell([[-22,-46,12,11],[14,-38,23,18],[56,-30,30,23],[94,-14,21,17],[122,10,10,10]],18)}],s=>s.at).flatMap(s=>s.list())
}
const all={
 lotte_world_tower:lotte,n_seoul_tower:namsan,building_63:sixtyThree,trade_tower:trade,jongno_tower:jongno,national_assembly:assembly,
 sungnyemun:gate([29000,12000,6400],[19600,7600],[18000,6200],{length:12200,eaves:2500,heights:[3500,2050,2750,3060]}),
 gwanghwamun:gate([34500,14500,7900],[23200,8900],[20800,7000],{length:14400,eaves:2900,heights:[3900,2350,2900,3510]}),ddp
}
const plan=code=>code?.startsWith?.('landmark.')&&Object.hasOwn(all,code.slice(9))?all[code.slice(9)]:null
// The solids in the coordinates of the landmark, from far to near as they are drawn.
function solids(code,toward){
 const depth=([x,y])=>Math.round((x*toward[0]+y*toward[1])*100)/100
 return plan(code)(toward,(list,at=q=>q)=>list.slice().sort((a,b)=>depth(at(a))-depth(at(b))))
}
return {has:code=>!!plan(code),solids}
})()
