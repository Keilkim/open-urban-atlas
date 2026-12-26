'use strict'
// The body that every person in the catalogue shares. People face +x. Every part is worked out from its true size in space, so that the
// saved views and a freely turned view show the same body. Lengths in mm.
const line=14,skin='#f3c6a2',paper='#fbf6ea',ink='#283d50'
const both=[-1,1]

function space(p){
  const tilt=Math.atan2(Math.SQRT1_2*p.groundScale,p.lift),view=[p.dx*Math.SQRT1_2*Math.cos(tilt),p.dy*Math.SQRT1_2*Math.cos(tilt),Math.sin(tilt)]
  const flat=([x,y,z])=>[(x*p.dy-y*p.dx)*.8660254,(x*p.dx+y*p.dy)*.5*p.groundScale-z*p.lift]
  // Any point in space that is drawn at this place on the paper.
  const lift=([a,b])=>[p.dy*a/1.7320508,-p.dx*a/1.7320508,-b/p.lift]
  return {view,flat,lift}
}
function hull(points){
  const list=points.slice().sort((a,b)=>a[0]-b[0]||a[1]-b[1]),half=source=>{
    const out=[]
    for(const c of source){
      while(out.length>1){
        const [a,b]=out.slice(-2)
        if((b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])>1e-6)break
        out.pop()
      }
      out.push(c)
    }
    return out.slice(0,-1)
  }
  return [...half(list),...half(list.reverse())]
}
const unit=v=>{const l=Math.hypot(...v)||1;return v.map(n=>n/l)}
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]]
const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
const frame=axis=>{const a=unit(cross(axis,Math.abs(axis[2])<.9?[0,0,1]:[1,0,0]));return [a,cross(axis,a)]}

// An egg: its rim, and a round patch of its skin such as a face or a cap.
function egg(p,centre,radii,colour,w=line){
  const eye=unit(space(p).view.map((v,i)=>v/radii[i])),[a,b]=frame(eye)
  p.poly(Array.from({length:28},(_,i)=>{const t=i*Math.PI/14;return centre.map((c,k)=>c+radii[k]*(a[k]*Math.cos(t)+b[k]*Math.sin(t)))}),colour,w)
}
function patch(p,centre,radii,axis,angle,colour,w=line){
  const eye=unit(space(p).view.map((v,i)=>v/radii[i])),count=48
  axis=unit(axis)
  const [a,b]=frame(axis),[c,d]=frame(eye)
  const edge=Array.from({length:count},(_,i)=>{const t=i*2*Math.PI/count;return axis.map((n,k)=>n*Math.cos(angle)+(a[k]*Math.cos(t)+b[k]*Math.sin(t))*Math.sin(angle))})
  const first=edge.findIndex((n,i)=>dot(n,eye)>=0&&dot(edge.at(i-1),eye)<0)
  let seen=edge
  if(first<0){if(dot(edge[0],eye)<0)return}
  else{
    seen=[]
    for(let i=0;i<count&&dot(edge[(first+i)%count],eye)>=0;i++)seen.push(edge[(first+i)%count])
    // Close it along the rim, on the side that belongs to the patch.
    const turn=n=>Math.atan2(dot(n,d),dot(n,c)),from=turn(seen.at(-1)),to=turn(seen[0]),at=t=>c.map((n,k)=>n*Math.cos(t)+d[k]*Math.sin(t))
    let sweep=((to-from)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)
    if(dot(at(from+sweep/2),axis)<Math.cos(angle))sweep-=2*Math.PI
    const steps=Math.max(1,Math.ceil(Math.abs(sweep)/.2))
    for(let i=0;i<=steps;i++)seen.push(at(from+sweep*i/steps))
  }
  p.poly(seen.map(n=>centre.map((q,k)=>q+radii[k]*n[k])),colour,w)
}
// Clothes: the skin stretched over some level ovals [x, y, z, half depth, half width].
function cloth(p,ovals,colour,w=line,shade=1){
  const {flat}=space(p),points=ovals.flatMap(([x,y,z,rx,ry])=>Array.from({length:24},(_,i)=>{
    const q=[x+rx*Math.cos(i*Math.PI/12),y+ry*Math.sin(i*Math.PI/12),z]
    return [...flat(q),q]
  }))
  p.poly(hull(points).map(q=>q[2]),colour,w,shade)
}
// An arm or a leg: joints [x, y, z, half thickness], one closed shape with round ends.
function limb(p,joints,colour,w=line,shade=1){
  const {flat,lift}=space(p),q=joints.map(j=>({at:flat(j),r:j[3]*1.1}))
  const round=({at:[x,y],r},from,to)=>{
    let turn=to-from
    while(turn<0)turn+=2*Math.PI
    const n=Math.max(1,Math.ceil(turn/.45))
    return Array.from({length:n+1},(_,i)=>[x+r*Math.cos(from+turn*i/n),y+r*Math.sin(from+turn*i/n)])
  }
  const legs=q.slice(1).map((b,i)=>{
    const a=q[i],dx=b.at[0]-a.at[0],dy=b.at[1]-a.at[1],l=Math.hypot(dx,dy)
    return {a,b,l,t:Math.atan2(dy,dx),lean:Math.asin(Math.max(-1,Math.min(1,(a.r-b.r)/(l||1))))}
  })
  // Seen end on, a part has no direction of its own.
  if(legs.some(s=>s.l<Math.abs(s.a.r-s.b.r)+4)){
    p.poly(hull(q.flatMap(c=>round(c,0,2*Math.PI-.01))).map(lift),colour,w,shade)
    return
  }
  const side=s=>{
    const out=[]
    s.forEach((g,i)=>{
      const normal=g.t-Math.PI/2+g.lean,from=[g.a.at[0]+g.a.r*Math.cos(normal),g.a.at[1]+g.a.r*Math.sin(normal)],to=[g.b.at[0]+g.b.r*Math.cos(normal),g.b.at[1]+g.b.r*Math.sin(normal)]
      const next=s[i+1]
      if(i===0)out.push(from)
      if(!next){out.push(to);return}
      const after=next.t-Math.PI/2+next.lean,bend=((after-normal+3*Math.PI)%(2*Math.PI))-Math.PI
      if(bend>=0)out.push(...round(g.b,normal,after))
      else{
        // The hollow of a knee or an elbow: where the two edges meet.
        const start=[next.a.at[0]+next.a.r*Math.cos(after),next.a.at[1]+next.a.r*Math.sin(after)]
        const ux=Math.cos(normal+Math.PI/2),uy=Math.sin(normal+Math.PI/2),vx=Math.cos(after+Math.PI/2),vy=Math.sin(after+Math.PI/2),q=ux*vy-uy*vx
        const k=Math.abs(q)<1e-6?0:((start[0]-to[0])*vy-(start[1]-to[1])*vx)/q
        out.push(k>-g.l&&k<0?[to[0]+ux*k,to[1]+uy*k]:g.b.at)
      }
    })
    return out
  }
  const back=legs.slice().reverse().map(s=>({a:s.b,b:s.a,l:s.l,t:s.t+Math.PI,lean:-s.lean}))
  const first=legs[0],last=legs.at(-1)
  const one=side(legs),two=side(back)
  const tip=round(last.b,last.t-Math.PI/2+last.lean,last.t+Math.PI/2-last.lean),tail=round(first.a,first.t+Math.PI/2-first.lean,first.t-Math.PI/2+first.lean+2*Math.PI)
  p.poly([...one.slice(0,-1),...tip,...two.slice(1,-1),...tail.slice(0,-1)].map(lift),colour,w,shade)
}
const bar=(p,path,colour,w,edge=13)=>{p.line(path,ink,w+edge);p.line(path,colour,w)}
function shoe(p,[x,y,z],colour,pitch=0){
  const c=Math.cos(pitch),s=Math.sin(pitch),at=(u,h,r)=>[x+u*c+h*s,y,Math.max(r*.6,z+h*c-u*s),r]
  const {flat}=space(p),points=[[-52,-48,46],[60,-52,48],[128,-62,38],[0,-6,50]].map(q=>at(...q)).flatMap(([a,b,h,r])=>Array.from({length:14},(_,i)=>{
    const q=[a+r*Math.cos(i*Math.PI/7),b+r*.95*Math.sin(i*Math.PI/7),h]
    return [...flat(q),q]
  }))
  p.poly(hull(points).map(q=>q[2]),colour,line)
}
// Head and hair, or a cap with its peak.
function crown(p,at,r,hair,colours){
  egg(p,at,r,colours.hair)
  if(hair==='cap'){
    patch(p,at,r,[1,0,-.35],1.3,skin)
    patch(p,[at[0],at[1],at[2]+8],[r[0]+8,r[1]+8,r[2]+4],[-.12,0,1],1.36,colours.cap)
    const z=at[2]+30,k=r[0]/96
    if(p.sx>0||Math.abs(p.dx)<.4)p.poly(Array.from({length:13},(_,i)=>{const t=-Math.PI/2+i*Math.PI/12;return [at[0]+(66+100*Math.cos(t))*k,at[1]+86*Math.sin(t)*k,z-12*Math.cos(t)]}),colours.cap,line,.9)
  }else patch(p,at,r,hair==='short'||hair==='grey'?[1,0,-.42]:[1,0,-.5],hair==='short'||hair==='grey'?1.12:1.02,skin)
}
/* look: hair short bob long bun tail grey cap · top jacket coat hood vest · low trousers skirt shorts
   legs, arms: for the right (y<0) and the left (y>0) side. */
function figure(p,o){
  const {x=0,hip=870,lean=0,look={}}=o,near=p.sy>0?1:0,front=p.sx>0
  const colours={hair:'#4a3a37',top:'#e86b36',inner:paper,low:'#3f5470',shoes:'#f4efe2',...look.colours}
  const chest=hip+380,shoulder=hip+490,chin=hip+594,at=z=>x+lean*(z-hip)/490,big=o.big||1
  const head=[at(chin+112)+18+(o.nod||0),0,chin+112*big],r=[96*big,86*big,122*big]
  const seat=o.legs[0].hip||[x,hip]
  const leg=i=>{
    const y=both[i]*(look.low==='skirt'?72:84),g=o.legs[i]
    const [knee,ankle]=[g.knee,g.ankle],bare=look.low==='skirt'||look.low==='shorts'
    if(o.shoes!==false)shoe(p,[ankle[0],y,ankle[1]-10],colours.shoes,g.pitch||0)
    if(bare)limb(p,[[knee[0],y,knee[1],50],[ankle[0],y,ankle[1]+8,34]],look.low==='skirt'?colours.socks||skin:skin)
    if(look.low==='shorts')limb(p,[[seat[0],y,seat[1]-20,88],[knee[0]*.8+seat[0]*.2,y,knee[1]*.8+seat[1]*.2,68]],colours.low)
    else if(look.low!=='skirt')limb(p,[[seat[0],y,seat[1]-20,86],[knee[0],y,knee[1],62],[ankle[0],y,ankle[1]+20,50]],colours.low)
  }
  const arm=i=>{
    const y=both[i],[elbow,hand]=o.arms[i],out=o.arms[i][2]||0
    const s=[at(shoulder-74)+4,y*170,shoulder-76,56],e=[elbow[0],y*(186+out*.5),elbow[1],47],w=[hand[0],y*(178+out),hand[1],37]
    const l=Math.hypot(w[0]-e[0],w[2]-e[2])||1,k=[w[0]+(w[0]-e[0])/l*34,w[1],w[2]+(w[2]-e[2])/l*34]
    egg(p,k,[36,32,40],skin,line)
    limb(p,look.top==='vest'?[s,[(s[0]+e[0])/2,(s[1]+e[1])/2,(s[2]+e[2])/2,52]]:[s,e,w],colours.sleeve||colours.top)
    if(look.top==='vest')limb(p,[[(s[0]+e[0])/2,(s[1]+e[1])/2,(s[2]+e[2])/2,40],e.with(3,38),w.with(3,31)],skin)
  }
  const mane=()=>{
    const z=head[2],hx=head[0]
    if(look.hair==='long')cloth(p,[[hx-30,0,z+40,72,88],[hx-52,0,z-90,64,98],[at(shoulder-120)-72,0,shoulder-130,40,86]],colours.hair)
    if(look.hair==='bob')cloth(p,[[hx-26,0,z+40,78,94],[hx-30,0,z-86,74,102]],colours.hair)
    if(look.hair==='tail')limb(p,[[hx-92,0,z+46,34],[hx-160-(o.wind||0),0,z-20,38],[hx-150-(o.wind||0)*1.6,0,z-150,14]],colours.hair)
    if(look.hair==='bun')egg(p,[hx-78,0,z+96],[50,50,48],colours.hair)
  }
  const skull=()=>crown(p,head,r,look.hair,colours)
  const body=()=>{
    const c=colours.top,b=at(hip+190),low=look.low==='skirt'
    if(low){
      const [front1,back1]=[Math.max(o.legs[0].knee[0],o.legs[1].knee[0]),Math.min(o.legs[0].knee[0],o.legs[1].knee[0])],mid=(front1+back1)/2,z=o.legs[0].knee[1]+(look.hem||40)
      if(!o.sit)cloth(p,[[x,0,hip+150,98,136],[x,0,hip-10,122,160],[mid,0,z,Math.max(128,(front1-back1)/2+72),178]],colours.low)
      else cloth(p,[[x,0,hip+110,100,140],[x-20,0,hip-60,112,160],[front1-10,0,z-10,52,158],[front1-10,0,z-70,52,150]],colours.low)
    }
    const hem=look.top==='coat'?hip-250:hip-30
    const lower=look.top==='coat'?[[x+(o.sit?0:6),0,hem,134,188]]:[]
    limbNeck()
    if(o.sit&&look.top==='coat')lower.length=0
    cloth(p,[...lower,[x,0,Math.max(hem,hip-30),118,158],[b,0,hip+190,102,140],[at(chest),0,chest,112,166],[at(shoulder-40),0,shoulder-34,84,172],[at(shoulder+30)-4,0,shoulder+34,52,66]],c)
    // What tells the front from the back: an open jacket, a hood or a collar.
    const mid=(z,rx)=>[at(z)+rx,0,z]
    if(front){
      if(look.top==='jacket'||look.top==='coat'){
        p.poly([[at(shoulder+26)+44,-46,shoulder+30],[at(shoulder+26)+44,46,shoulder+30],mid(chest-40,112)],colours.inner,8)
        p.line([mid(chest-40,112),mid(hip+190,102),mid(hip-20,118),...(look.top==='coat'&&!o.sit?[[x+136,0,hem+6]]:[])],'#455b65',14)
      }
    }
    if(look.top==='hood'){
      if(front)p.line([mid(shoulder+6,62),mid(chest-10,113)],'#455b65',10)
      else cloth(p,[[at(shoulder)-62,0,shoulder+44,58,92],[at(shoulder)-84,0,shoulder-52,30,74]],c,line,.92)
    }
  }
  const limbNeck=()=>limb(p,[[at(shoulder)+2,0,shoulder-20,50],[head[0]-14,0,chin+44,44]],skin)
  const pack=()=>{
    if(!look.pack)return
    const bx=at(chest)-150
    cloth(p,[[bx,0,hip+160,62,124],[bx-10,0,hip+240,78,132],[bx+4,0,hip+470,66,126],[bx+16,0,hip+510,44,96]],colours.pack||'#367d86')
    if(!front)cloth(p,[[bx-62,0,hip+180,26,92],[bx-66,0,hip+300,24,92]],colours.pack||'#367d86',line,.93)
  }
  const straps=()=>{if(look.pack&&front)for(const y of both)limb(p,[[at(shoulder+4)+40,y*84,shoulder+10,15],[at(chest)+104,y*96,chest-20,15],[at(hip+240)+84,y*116,hip+240,15]],colours.pack||'#367d86',9)}
  const extra=side=>o.extra?.(side,front)
  // From the far side to the near one.
  const f=1-near
  extra('far')
  arm(f)
  if(front){mane();pack()}
  leg(f);leg(near)
  if(front){body();straps()}else{body();pack()}
  skull()
  if(!front)mane()
  extra('middle')
  arm(near)
  extra('near')
}
module.exports={line,skin,paper,ink,both,egg,cloth,limb,bar,shoe,crown,figure}
