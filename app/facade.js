// From a picture to a front: where the building stands in it, and what is on the
// wall. Reads a small copy of the pixels on this device and keeps none of them.
(function(root){
'use strict'
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
const median=list=>list.length?list.slice().sort((a,b)=>a-b)[list.length>>1]:0
const far=(a,i,b,j)=>Math.max(Math.abs(a[i]-b[j]),Math.abs(a[i+1]-b[j+1]),Math.abs(a[i+2]-b[j+2]))
const hex=c=>'#'+c.map(v=>clamp(Math.round(v),0,255).toString(16).padStart(2,'0')).join('')
const rgb=c=>[1,3,5].map(i=>parseInt(c.slice(i,i+2),16))
const luma=c=>.3*c[0]+.59*c[1]+.11*c[2]
// Turn up the light without bleaching what is bright already.
const lighter=(v,k)=>255*(1-(1-v/255)**k)

// Averaging takes the grain out of a photo and the pencil out of a wall.
function shrink({width:W,height:H,data},size){
 const k=Math.min(1,size/Math.max(W,H)),w=Math.max(1,Math.round(W*k)),h=Math.max(1,Math.round(H*k))
 const out=new Uint8ClampedArray(w*h*4)
 for(let y=0,at=0;y<h;y++){
  const top=Math.floor(y*H/h),end=Math.max(top+1,Math.floor((y+1)*H/h))
  for(let x=0;x<w;x++,at+=4){
   const left=Math.floor(x*W/w),right=Math.max(left+1,Math.floor((x+1)*W/w))
   let r=0,g=0,b=0,a=0
   for(let j=top;j<end;j++)for(let i=left,p=4*(j*W+left);i<right;i++,p+=4){
    const t=data[p+3];r+=t*data[p];g+=t*data[p+1];b+=t*data[p+2];a+=t
   }
   if(a){out[at]=r/a;out[at+1]=g/a;out[at+2]=b/a;out[at+3]=a/((end-top)*(right-left))}
  }
 }
 return {width:w,height:h,data:out}
}
// Grow (value 1) or shrink (value 0) a mask by r pixels, rows then columns.
function spread(mask,w,h,r,value){
 for(const [n,m,a,b] of [[h,w,w,1],[w,h,1,w]]){
  const next=mask.slice()
  for(let i=0;i<n;i++)for(let j=0,run=-1;j<m;j++){
   const p=i*a+j*b
   if(mask[p]===value){for(let k=Math.max(run+1,j-r);k<=Math.min(m-1,j+r);k++)next[i*a+k*b]=value;run=Math.min(m-1,j+r)}
  }
  mask=next
 }
 return mask
}
const opened=(mask,w,h,r)=>spread(spread(mask,w,h,r,0),w,h,r,1)
// With room around the picture, or everything near its edge would close as well.
function closed(mask,w,h,r){
 const W=w+2*r,H=h+2*r,out=new Uint8Array(w*h)
 let wide=new Uint8Array(W*H)
 for(let y=0;y<h;y++)wide.set(mask.subarray(y*w,(y+1)*w),(y+r)*W+r)
 wide=spread(spread(wide,W,H,r,1),W,H,r,0)
 for(let y=0;y<h;y++)out.set(wide.subarray((y+r)*W+r,(y+r)*W+r+w),y*w)
 return out
}
// Connected parts of a mask with their boxes, the largest first.
function parts(mask,w,h){
 const seen=new Uint8Array(w*h),queue=new Uint32Array(w*h),out=[]
 for(let s=0;s<mask.length;s++){
  if(!mask[s]||seen[s])continue
  let end=0,l=w,t=h,r=0,b=0
  queue[end++]=s;seen[s]=1
  for(let k=0;k<end;k++){
   const i=queue[k],x=i%w,y=(i-x)/w
   if(x<l)l=x;if(x>=r)r=x+1;if(y<t)t=y;if(y>=b)b=y+1
   if(x&&mask[i-1]&&!seen[i-1]){seen[i-1]=1;queue[end++]=i-1}
   if(x+1<w&&mask[i+1]&&!seen[i+1]){seen[i+1]=1;queue[end++]=i+1}
   if(y&&mask[i-w]&&!seen[i-w]){seen[i-w]=1;queue[end++]=i-w}
   if(y+1<h&&mask[i+w]&&!seen[i+w]){seen[i+w]=1;queue[end++]=i+w}
  }
  out.push({pixels:queue.slice(0,end),l,t,r,b,area:end})
 }
 return out.sort((a,b)=>b.area-a.area)
}
// Everything a mask encloses belongs to it.
function filled(mask,w,h){
 const out=new Uint8Array(w*h).fill(1),queue=[]
 const visit=i=>{if(out[i]&&!mask[i]){out[i]=0;queue.push(i)}}
 for(let x=0;x<w;x++){visit(x);visit((h-1)*w+x)}
 for(let y=0;y<h;y++){visit(y*w);visit(y*w+w-1)}
 while(queue.length){
  const i=queue.pop(),x=i%w
  if(x)visit(i-1);if(x+1<w)visit(i+1);if(i>=w)visit(i-w);if(i<w*(h-1))visit(i+w)
 }
 return out
}
const paint=(list,size)=>{const m=new Uint8Array(size);for(const p of list)for(const i of p.pixels)m[i]=1;return m}

// The colour that covers the most, from a coarse table. Its true mean, not the
// middle of the bin.
function dominant(data,pixels){
 const bins=new Map()
 let best=null
 for(const i of pixels){
  const p=4*i
  if(data[p+3]<48)continue
  const key=(data[p]>>4)<<8|(data[p+1]>>4)<<4|data[p+2]>>4
  let bin=bins.get(key)
  if(!bin)bins.set(key,bin=[0,0,0,0])
  bin[0]+=data[p];bin[1]+=data[p+1];bin[2]+=data[p+2];bin[3]++
 }
 // A colour on the edge of two bins counts for both.
 for(const [key,bin] of bins){
  const sum=bin.slice()
  for(const d of [1,-1,16,-16,256,-256]){const near=bins.get(key+d);if(near)for(let k=0;k<4;k++)sum[k]+=near[k]}
  if(!best||sum[3]>best[3])best=sum
 }
 return best?best.slice(0,3).map(v=>v/best[3]):[150,160,165]
}

// The change across a few pixels, on softened values. A pale wall in front of a
// pale sky shows up here while the grain of a photo does not.
function edges({width:w,height:h,data}){
 const soft=new Float32Array(w*h*3),out=new Float32Array(w*h)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++)for(let c=0;c<3;c++){
  let sum=0,n=0
  for(let j=Math.max(0,y-1);j<=Math.min(h-1,y+1);j++)for(let i=Math.max(0,x-1);i<=Math.min(w-1,x+1);i++){sum+=data[4*(j*w+i)+c];n++}
  soft[3*(y*w+x)+c]=sum/n
 }
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const l=3*(y*w+Math.max(0,x-2)),r=3*(y*w+Math.min(w-1,x+2)),t=3*(Math.max(0,y-2)*w+x),b=3*(Math.min(h-1,y+2)*w+x)
  out[y*w+x]=Math.max(far(soft,l,soft,r),far(soft,t,soft,b))
 }
 return out
}
// What reaches in from the border: sky, pavement, the paper of a drawing, the
// wall of the neighbour.
function surroundings(image){
 const {width:w,height:h,data}=image
 const label=new Int32Array(w*h).fill(-1),queue=new Uint32Array(w*h),regions=[],border=[]
 for(let x=0;x<w;x++)border.push(x,(h-1)*w+x)
 for(let y=1;y<h-1;y++)border.push(y*w,y*w+w-1)
 const paper=dominant(data,border),light=luma(paper)>205&&border.filter(i=>far(data,4*i,paper,0)<26).length>border.length*.7
 const change=edges(image),guard=new Uint8Array(w*h)
 // On paper a pencil line may have gaps. Keep a little away from every stroke.
 if(light)for(let i=0;i<guard.length;i++)guard[i]=far(data,4*i,paper,0)>=26?1:0
 const strokes=light?spread(guard,w,h,2,1):guard
 for(const strict of light?[true,false]:[false])for(const start of border){
  if(label[start]>=0||strict&&strokes[start])continue
  // Tiles and leaves are rough all over, a sky is smooth: what counts as an
  // edge depends on the neighbourhood of the first pixel.
  const X=start%w,Y=(start-X)/w,near=[]
  for(let y=Math.max(0,Y-14);y<=Math.min(h-1,Y+14);y+=2)for(let x=Math.max(0,X-14);x<=Math.min(w-1,X+14);x+=2)near.push(change[y*w+x])
  near.sort((a,b)=>a-b)
  const limit=clamp(3+1.35*near[Math.floor(near.length*.8)],6.5,30),id=regions.length
  let end=0,middle=0
  const visit=n=>{if(label[n]<0&&change[n]<=limit&&!(strict&&strokes[n])){label[n]=id;queue[end++]=n}}
  label[start]=id;queue[end++]=start
  for(let k=0;k<end;k++){
   const i=queue[k],x=i%w,y=(i-x)/w
   if(x>w*.3&&x<w*.7&&y>h*.3&&y<h*.7)middle++
   if(x)visit(i-1);if(x+1<w)visit(i+1);if(y)visit(i-w);if(y+1<h)visit(i+w)
  }
  regions.push({id,area:end,middle})
 }
 const skip=new Set()
 return {light,paper,
  mask(){
   const around=new Uint8Array(w*h)
   for(let i=0;i<around.length;i++)around[i]=label[i]>=0&&!skip.has(label[i])?1:0
   // An edge is a few pixels wide. Half of it belongs to either side.
   const grown=spread(around,w,h,light?3:2,1)
   return light?around.map((v,i)=>v||grown[i]&&far(data,4*i,paper,0)<26?1:0):grown
  },
  // The wall itself can run out of the picture. Then it is not surroundings.
  giveBack(){
   const next=regions.filter(r=>!skip.has(r.id)).sort((a,b)=>b.middle-a.middle||b.area-a.area)[0]
   if(!next||next.middle<w*h*.02)return false
   skip.add(next.id)
   return true
  }}
}

const turn=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
// The convex outline of a mask, clockwise on the screen.
function hull(mask,w,h){
 const points=[]
 for(let y=0;y<h;y++){
  let l=-1,r=-1
  for(let x=0;x<w;x++)if(mask[y*w+x]){if(l<0)l=x;r=x}
  if(l>=0)points.push([l,y],[l,y+1],[r+1,y],[r+1,y+1])
 }
 points.sort((a,b)=>a[0]-b[0]||a[1]-b[1])
 const chain=list=>{
  const out=[]
  for(const p of list){while(out.length>1&&turn(out.at(-2),out.at(-1),p)<=0)out.pop();out.push(p)}
  return out.slice(0,-1)
 }
 return points.length<3?[]:chain(points).concat(chain(points.reverse()))
}
// Leave out the side that adds the least until four are left.
function fourSides(polygon){
 let p=polygon.slice()
 while(p.length>4){
  let best=null
  for(let i=0;i<p.length;i++){
   const n=p.length,a=p[(i+n-1)%n],b=p[i],c=p[(i+1)%n],d=p[(i+2)%n]
   const ux=b[0]-a[0],uy=b[1]-a[1],vx=c[0]-d[0],vy=c[1]-d[1],det=ux*vy-uy*vx
   if(det>=-1e-9&&det<=1e-9)continue
   const s=((d[0]-a[0])*vy-(d[1]-a[1])*vx)/det
   if(s<1)continue
   const meet=[a[0]+s*ux,a[1]+s*uy],t=((d[0]-a[0])*uy-(d[1]-a[1])*ux)/det
   if(-t<1&&t<1)continue
   const added=Math.abs(turn(b,meet,c))/2
   if(!best||added<best.added)best={i,meet,added}
  }
  if(!best)return null
  const next=p.slice(),j=(best.i+1)%p.length
  next[best.i]=best.meet;next.splice(j,1)
  p=next
 }
 return p.length===4?p:null
}
// Start with the corner nearest to the top left of the box.
function ordered(quad){
 const xs=quad.map(p=>p[0]),ys=quad.map(p=>p[1]),l=Math.min(...xs),r=Math.max(...xs),t=Math.min(...ys),b=Math.max(...ys)
 const ideal=[[l,t],[r,t],[r,b],[l,b]]
 const cost=s=>ideal.reduce((n,q,i)=>n+Math.hypot(q[0]-quad[(i+s)%4][0],q[1]-quad[(i+s)%4][1]),0)
 const s=[0,1,2,3].sort((a,b)=>cost(a)-cost(b))[0]
 return [0,1,2,3].map(i=>quad[(i+s)%4])
}
const inside=(q,x,y)=>q.every((a,i)=>turn(a,q[(i+1)%4],[x,y])>=0)
// How well a quadrilateral covers a mask, 0..1.
function match(quad,mask,w,h){
 let both=0,either=0
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const a=inside(quad,x+.5,y+.5),b=mask[y*w+x]
  if(a&&b)both++
  if(a||b)either++
 }
 return either?both/either:0
}
// Move every side onto the strongest edge beside it. A lamp or a gutter on the
// way is left out, so it does not tilt the line.
function settle(quad,{width:w,height:h,data},reach){
 const value=(x,y,c)=>{const X=clamp(Math.floor(x),0,w-1),Y=clamp(Math.floor(y),0,h-1),p=4*(Y*w+X);return data[p+3]<48?-60:data[p+c]}
 const lines=quad.map((a,i)=>{
  const b=quad[(i+1)%4],dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy),nx=dy/length,ny=-dx/length
  // The line that agrees with the most of the side, no further in than `low`.
  const fit=low=>{
   let points=[],n=0
   for(let s=.06;s<.94;s+=Math.max(.004,1/length)){
    const x=a[0]+dx*s,y=a[1]+dy*s
    let best=0,most=9
    n++
    for(let d=low;d<=reach;d+=.5){
     let change=0
     for(let c=0;c<3;c++)change=Math.max(change,Math.abs(value(x+nx*(d+.6),y+ny*(d+.6),c)+value(x+nx*(d+1.6),y+ny*(d+1.6),c)-
      value(x+nx*(d-.6),y+ny*(d-.6),c)-value(x+nx*(d-1.6),y+ny*(d-1.6),c))/2)
     // The outermost clear edge is the building, one further in is a cornice.
     if(change>most*(d>0?.8:1.05)){most=Math.max(most,change);best=d}
    }
    if(most>9)points.push([s*length,best])
   }
   if(points.length<8)return null
   let k=0,m=0
   for(let round=0;round<6;round++){
    // A median line first, least squares on what agrees with it.
    const n=points.length,mx=points.reduce((v,p)=>v+p[0],0)/n,my=round?points.reduce((v,p)=>v+p[1],0)/n:median(points.map(p=>p[1]))
    const low=points.reduce((v,p)=>v+(p[0]-mx)**2,0)
    k=round?points.reduce((v,p)=>v+(p[0]-mx)*(p[1]-my),0)/low:0;m=my-k*mx
    const off=points.map(p=>Math.abs(p[1]-k*p[0]-m)),limit=Math.max(.8,2.5*median(off)),next=points.filter((_,q)=>off[q]<=limit)
    if(next.length<8)break
    if(next.length===points.length&&round)break
    points=next
   }
   return {k,m,share:points.length/n}
  }
  let line=fit(-reach)
  if(!line)return [a,b]
  // The heads of a row of windows are a clear edge too, but only where there is
  // a window. The end of the wall goes all the way.
  const inward=line.m+line.k*length/2
  if(inward<-1.5&&line.share<.86){const outer=fit(inward+1.5);if(outer&&outer.share>line.share+.1)line=outer}
  const {k,m}=line
  const at=(s,d)=>[a[0]+dx/length*s+nx*d,a[1]+dy/length*s+ny*d]
  return [at(0,m),at(length,k*length+m)]
 })
 return quad.map((_,i)=>{
  const [a,b]=lines[(i+3)%4],[c,d]=lines[i],ux=b[0]-a[0],uy=b[1]-a[1],vx=d[0]-c[0],vy=d[1]-c[1],det=ux*vy-uy*vx
  if(Math.abs(det)<1e-6)return quad[i]
  const s=((c[0]-a[0])*vy-(c[1]-a[1])*vx)/det
  return [a[0]+s*ux,a[1]+s*uy]
 })
}
// Four sides by majority: a tree or a car in front hides a part of an edge, the
// rest of it still lies on one line.
function byMajority(mask,w,h){
 const edges=[[],[],[],[]]
 for(let y=0;y<h;y++){
  let l=-1,r=-1
  for(let x=0;x<w;x++)if(mask[y*w+x]){if(l<0)l=x;r=x+1}
  if(l>=0){edges[3].push([y+.5,l]);edges[1].push([y+.5,r])}
 }
 for(let x=0;x<w;x++){
  let t=-1,b=-1
  for(let y=0;y<h;y++)if(mask[y*w+x]){if(t<0)t=y;b=y+1}
  if(t>=0){edges[0].push([x+.5,t]);edges[2].push([x+.5,b])}
 }
 const lines=edges.map(points=>{
  let best=null
  const n=points.length
  for(let i=0;i<n;i+=Math.max(1,n>>5))for(let j=i+Math.max(4,n>>3);j<n;j+=Math.max(1,n>>5)){
   const [a,p]=points[i],[b,q]=points[j],k=(q-p)/(b-a)
   if(Math.abs(k)>.8)continue
   let count=0
   for(const [u,v] of points)if(Math.abs(v-p-k*(u-a))<1.4)count++
   if(!best||count>best.count)best={count,k,m:p-k*a,share:count/n}
  }
  return best
 })
 if(lines.some(l=>!l||l.share<.3))return null
 // Rows give x from y, columns give y from x.
 const meet=(flat,steep)=>{const x=(steep.k*flat.m+steep.m)/(1-steep.k*flat.k);return [x,flat.k*x+flat.m]}
 const [top,right,bottom,left]=lines
 return [meet(top,left),meet(top,right),meet(bottom,right),meet(bottom,left)]
}
// A ground floor or a roof of another colour still belongs to the building.
function extend(quad,body,w,h){
 const covered=([a,b],[c,d])=>{
  let n=0
  for(let i=1;i<40;i++){const x=Math.floor(a+(c-a)*i/40),y=Math.floor(b+(d-b)*i/40);if(x>=0&&y>=0&&x<w&&y<h&&body[y*w+x])n++}
  return n/39
 }
 const q=quad.map(p=>p.slice())
 for(const [i,j,from,to] of [[3,2,0,1],[0,1,3,2]]){
  const move=n=>[[q[i][0]+(quad[i][0]-quad[from][0])*n,q[i][1]+(quad[i][1]-quad[from][1])*n],[q[j][0]+(quad[j][0]-quad[to][0])*n,q[j][1]+(quad[j][1]-quad[to][1])*n]]
  let far_=0
  for(let n=.012;n<.7;n+=.012){if(covered(...move(n))<.86)break;far_=n}
  if(far_>.02){const [a,b]=move(far_);q[i]=a;q[j]=b}
 }
 return q
}

// The share of every side that lies on an edge of the picture.
function held(quad,{width:w,height:h,data}){
 const value=(x,y,c)=>{const p=4*(clamp(Math.floor(y),0,h-1)*w+clamp(Math.floor(x),0,w-1));return data[p+3]<48?-60:data[p+c]}
 return quad.map((a,i)=>{
  const b=quad[(i+1)%4],length=Math.hypot(b[0]-a[0],b[1]-a[1]),nx=(b[1]-a[1])/length,ny=(a[0]-b[0])/length
  // Where the picture ends nothing can be seen. That speaks neither for nor against.
  if([a,b].every(p=>p[0]<2)||[a,b].every(p=>p[1]<2)||[a,b].every(p=>p[0]>w-2)||[a,b].every(p=>p[1]>h-2))return .6
  let n=0,seen=0
  for(let s=.03;s<.98;s+=.02){
   const x=a[0]+(b[0]-a[0])*s,y=a[1]+(b[1]-a[1])*s
   let most=0
   for(let d=-2;d<=2;d++)for(let c=0;c<3;c++)most=Math.max(most,Math.abs(value(x+nx*(d+1.5),y+ny*(d+1.5),c)-value(x+nx*(d-1.5),y+ny*(d-1.5),c)))
   n++;if(most>14)seen++
  }
  return seen/n
 })
}
// A pitched roof and a wall seen from the side look alike. What is on the wall
// knows better: seen between the right corners its rows and columns are level.
// The larger the result, the fewer lines hold all edges. 0 without any.
function lined(quad,{width:w,height:h,data},mask){
 const St=root.AtlasStraighten,m=St.matrix(quad.map(([x,y])=>[x/w,y/h])),own=spread(mask,w,h,4,0),n=120,k=72
 const side=(a,b)=>Math.hypot(quad[a][0]-quad[b][0],quad[a][1]-quad[b][1])
 let out=1
 for(const across of [false,true]){
  const d=1.3/((across?side(0,1)+side(3,2):side(0,3)+side(1,2))/2),sums=new Float32Array(n)
  let all=0,count=0,close=0
  for(let i=3;i<n-3;i++)for(let j=2;j<k-2;j++){
   const [a,b]=[-d,d].map(e=>{
    const u=(j+.5)/k,v=(i+.5)/n+e,[p,q]=St.apply(m,across?[v,u]:[u,v]),x=Math.floor(p*w),y=Math.floor(q*h)
    return x<0||y<0||x>=w||y>=h||!own[y*w+x]?-1:4*(y*w+x)
   })
   const change=a<0||b<0?0:Math.min(60,far(data,a,data,b))
   if(change>14){sums[i]+=change;all+=change;count++}
  }
  if(count<60)return 0
  for(let i=0;i<n-1;i++)close+=(sums[i]+sums[i+1])**2
  out*=close/all**2
 }
 return out
}
// A pale wall in front of a pale sky runs into it, and a drawing may have no
// outline at all. Then the windows are what is left: the wall is around them.
function around_(list,image){
 const {width:w,height:h,data}=image,like=list.filter(p=>p.area>list[0].area*.2)
 if(like.length<4)return null
 let l=Math.min(...like.map(p=>p.l)),t=Math.min(...like.map(p=>p.t)),r=Math.max(...like.map(p=>p.r)),b=Math.max(...like.map(p=>p.b))
 if((r-l)*(b-t)<list[0].area*2.5||(r-l)*(b-t)<w*h*.06)return null
 const own=new Uint8Array(w*h),wall=[]
 for(const p of list)for(const i of p.pixels)own[i]=1
 const wide=spread(own,w,h,2,1)
 for(let y=t;y<b;y++)for(let x=l;x<r;x++)if(!wide[y*w+x])wall.push(y*w+x)
 if(wall.length<40)return null
 const colour=dominant(data,wall),limit=clamp(2.2*median(wall.map(i=>far(data,4*i,colour,0)))+4,9,22)
 const same=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&far(data,4*(y*w+x),colour,0)<=limit
 const line=(n,upright,from,to)=>{let k=0;for(let i=from;i<to;i++)if(upright?same(n,i):same(i,n))k++;return k/(to-from)}
 // Without an edge to stop at half a gap stays on every side.
 const gap=Math.max(3,Math.round(Math.max(w,h)*.02)),reach=Math.round(Math.max(r-l,b-t)*.3)
 const grow=(at,by,upright,from,to)=>{
  let n=0
  while(n<reach&&line(at+by*(n+1),upright,from,to)>.72)n++
  const end=at+by*(n+1)
  return n<reach&&end>=0&&end<(upright?w:h)?n:Math.min(n,gap)
 }
 const L=l-grow(l,-1,true,t,b),R=r-1+grow(r-1,1,true,t,b)+1,T=t-grow(t,-1,false,l,r),B=b-1+grow(b-1,1,false,l,r)+1
 return [[L,T],[R,T],[R,B],[L,B]]
}

// Where the building stands: four corners, and its outline when it is no
// rectangle. `found` is false when the picture did not tell.
function look(photo){
 const image=shrink(photo,400),{width:w,height:h,data}=image,size=w*h
 let clear=0,rim=0
 for(let x=0;x<w;x++)for(const y of [0,h-1]){rim++;if(data[4*(y*w+x)+3]<48)clear++}
 for(let y=0;y<h;y++)for(const x of [0,w-1]){rim++;if(data[4*(y*w+x)+3]<48)clear++}
 const cut=clear>rim*.1
 // The hour of the photo, from what is around the building. At night a dark wall
 // hardly differs from the pavement: turn up the light before looking for edges.
 const sky=[]
 for(let x=0;x<w;x+=3)sky.push(luma([...data.slice(4*x,4*x+3)]))
 for(let y=0;y<h*.6;y+=3)for(const x of [0,w-1])sky.push(luma([...data.slice(4*(y*w+x),4*(y*w+x)+3)]))
 const dark=!cut&&median(sky)<70
 if(dark)for(let i=0;i<data.length;i++)if(i%4<3)data[i]=lighter(data[i],2.4)
 const around=cut?null:surroundings(image),r=Math.max(1,Math.round(Math.max(w,h)/170))
 let body=null,mask,list
 do{
  mask=new Uint8Array(size)
  const outside=around?.mask()
  for(let i=0;i<size;i++)mask[i]=cut?data[4*i+3]>=48?1:0:outside[i]?0:1
  mask=filled(cut?closed(mask,w,h,Math.round(Math.max(w,h)*.02)):mask,w,h)
  // Wires, poles and the ground line of a sketch are thinner than a house.
  const solid=cut?mask:opened(mask,w,h,r)
  list=parts(solid,w,h);body=list[0]||null
  if(body?.area>size*.06)break
 }while(around?.giveBack())
 const whole={corners:[[0,0],[1,0],[1,1],[0,1]],found:false,cut,paper:!!around?.light&&around.paper,dark}
 const part=quad=>quad.map(([x,y])=>[clamp(x/w,0,1),clamp(y/h,0,1)]),near=Math.max(3,Math.max(w,h)*.013)
 if(!cut&&list.length&&(!body||body.area<size*.3)){
  const quad=around_(list,image)
  if(quad)return {...whole,corners:part(settle(quad,image,near)),found:true}
 }
 if(!body||body.area<size*.03)return whole
 const quadOf=m=>{
  const q=fourSides(hull(m,w,h))
  return q&&ordered(q)
 }
 const shape=paint([body],size),choices=[],offer=(quad,fit)=>{
  if(!quad||fit<.8||!root.AtlasStraighten.usable(part(quad)))return
  const sides=cut?[1]:held(quad,image)
  choices.push({quad,fit,worth:fit+.5*Math.min(...sides)+.5*sides.reduce((a,b)=>a+b)/sides.length})
 }
 const quad=quadOf(shape),plain=quad?match(quad,shape,w,h):0
 if(plain>=.9)offer(quad,plain)
 // On paper and before a white sky only what sticks out at the side is left out,
 // so a pitched roof stays on.
 const pale=!cut&&around.light
 if(!cut&&(!pale&&plain<.9||quad&&Math.min(...held(quad,image))<.75)){
  // Trees, cars and clouds blur the outline. The colour of the wall shows it.
  const centre=[...body.pixels].filter(i=>{const x=i%w/w,y=Math.floor(i/w)/h;return x>.25&&x<.75&&y>.2&&y<.8})
  const wall=dominant(data,centre.length>50?centre:body.pixels),same=new Uint8Array(size)
  for(const i of body.pixels)if(far(data,4*i,wall,0)<34)same[i]=1
  const walls=parts(opened(closed(same,w,h,1),w,h,1),w,h),kept=walls.filter(p=>p.area>walls[0].area*.12)
  if(kept.length){
   const seen=filled(closed(paint(kept,size),w,h,Math.round(Math.max(w,h)*.02)),w,h)
   for(const next of [quadOf(seen),byMajority(seen,w,h)])if(next&&!(pale&&Math.max(next[0][1],next[1][1])>body.t+near*1.5))offer(extend(next,shape,w,h),match(next,seen,w,h))
  }
 }
 // Nothing but wall from edge to edge: the picture is the front already.
 if(body.area>size*.985)return whole
 const best=choices.sort((a,b)=>b.worth-a.worth)[0]
 const {l,t,r:right,b}=body,box=[[l,t],[right,t],[right,b],[l,b]],outline={mask:shape,width:w,height:h}
 // A house has a handful of corners, a wall behind a tree has very many.
 const T=root.AtlasTrace,turns=T.simplify(T.outline(shape,w,body.pixels[0]),Math.max(2.2,Math.min(w,h)*.012)).length
 const off=best?Math.max(...best.quad.map((p,i)=>Math.hypot(p[0]-box[i][0],p[1]-box[i][1]))):0
 let level=off<near*1.5
 if(!level){const leaning=lined(best.quad,image,shape),flat=lined(box,image,shape);level=flat?flat>1.5*leaning:turns>4&&turns<15&&plain<.97}
 const roof=level&&turns<15&&body.area<.96*(right-l)*(b-t)
 if(best&&!roof&&(!level||off<near*1.5))return {...whole,corners:part(settle(best.quad,image,near)),found:true}
 return {...whole,corners:part(box),found:body.area>size*.08,outline:roof||plain<.93?outline:null}
}

// --- What is on the wall ----------------------------------------------------
const pane=[164,186,198],leaf=[142,112,88],daylight=[222,231,236]
const boxOf=p=>({l:p.l,t:p.t,r:p.r,b:p.b})
const wide=b=>b.r-b.l,high=b=>b.b-b.t
const within=(a,b,n=1)=>a.l>=b.l-n&&a.t>=b.t-n&&a.r<=b.r+n&&a.b<=b.b+n

// The wall is hardly ever lit evenly. Its colour in a coarse grid, and between
// the grid points something in between. From cell to cell the light changes
// little, so every cell is compared with its neighbours: that follows a wall
// from sun into shade and does not take the glass of a muted front for wall.
function shade(flat,inside,base){
 const {width:w,height:h,data}=flat,nx=5,ny=7,grid=[],open=new Map()
 const cells=Array.from({length:nx*ny},(_,k)=>{
  const i=k%nx,j=(k-i)/nx,list=[]
  for(let y=Math.floor(j*h/ny);y<(j+1)*h/ny;y++)for(let x=Math.floor(i*w/nx);x<(i+1)*w/nx;x++)if(y<h&&x<w&&inside[y*w+x])list.push(y*w+x)
  return list
 })
 const beside=k=>[...(k%nx?[k-1]:[]),...(k%nx<nx-1?[k+1]:[]),k-nx,k+nx].filter(n=>n>=0&&n<nx*ny)
 // Dark glass may be close to a dark wall. What is closest to the wall beside it wins.
 const like=(k,c)=>{const some=n=>cells[k].filter(i=>far(data,4*i,c,0)<n),own=some(16);return own.length>w*h/nx/ny*.05?own:some(30)}
 const offer=(k,c,near)=>open.set(k,{c,near,own:like(k,c)})
 for(const k of cells.keys())offer(k,base,true)
 // The cell that shows the most of the wall comes first, then what lies beside it.
 while(open.size){
  let best=null
  for(const [k,it] of open)if(it.near&&(!best||it.own.length>best.own.length))best={k,...it}
  const {k,c,own}=best
  if(open.size===nx*ny)for(const it of open.values())it.near=false
  open.delete(k)
  grid[k]=own.length>w*h/nx/ny*.08?dominant(data,own):c
  for(const n of beside(k))if(open.has(n)){
   const known=beside(n).filter(m=>grid[m])
   offer(n,[0,1,2].map(q=>known.reduce((v,m)=>v+grid[m][q],0)/known.length),true)
  }
 }
 const out=new Float32Array(w*h*3)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const u=clamp((x+.5)/w*nx-.5,0,nx-1),v=clamp((y+.5)/h*ny-.5,0,ny-1),i=Math.min(nx-2,Math.floor(u)),j=Math.min(ny-2,Math.floor(v)),a=u-i,b=v-j
  for(let c=0;c<3;c++)out[3*(y*w+x)+c]=(grid[j*nx+i][c]*(1-a)+grid[j*nx+i+1][c]*a)*(1-b)+(grid[(j+1)*nx+i][c]*(1-a)+grid[(j+1)*nx+i+1][c]*a)*b
 }
 return out
}
// The shadow of the house opposite: a large part of the wall that comes in from
// its border and is darker in all colours alike. It is no storey and no window.
function shadows(flat,inside,base){
 const {width:w,height:h,data}=flat,mask=new Uint8Array(w*h),out=[]
 const deep=Math.min(95,.55*luma(base))
 for(let i=0;i<w*h;i++)if(inside[i]){
  // In the shade red, green and blue lose the same share, glass has a hue of its own.
  const lost=[0,1,2].map(c=>(base[c]-data[4*i+c])/Math.max(24,base[c])),most=Math.max(...lost),by=most*luma(base)
  if(by>=20&&by<deep&&Math.min(...lost)>.5*most)mask[i]=1
 }
 for(const p of parts(opened(mask,w,h,2),w,h)){
  // A door or a pipe cuts pieces off. They have the colour of the first.
  if(p.area<w*h*(out.length?.003:.05))break
  const solid=p.area/(wide(p)*high(p)),colour=dominant(data,p.pixels)
  if(p.l>2&&p.t>2&&p.r<w-2&&p.b<h-2||(out.length?far(colour,0,out[0].colour,0)>24:wide(p)>w*.96&&solid>.5||solid>.8&&wide(p)<w*.5))continue
  out.push({zone:spread(paint([p],w*h),w,h,3,1),colour})
 }
 return out
}
// Pixels that are not wall.
function strange(flat,inside,wall){
 const {width:w,height:h,data}=flat,list=[],off=new Float32Array(w*h),out=new Uint8Array(w*h)
 for(let i=0;i<w*h;i++)if(inside[i])list.push(i)
 const base=wall||dominant(data,list),even=shade(flat,inside,base)
 for(const i of list)off[i]=far(data,4*i,even,3*i)
 for(const {zone,colour} of shadows(flat,inside,base))for(const i of list)if(zone[i])off[i]=Math.min(off[i],far(data,4*i,colour,0))
 // How rough the wall itself is. Windows are large and must not have a say in
 // it, or the more of them there are the fewer are found.
 const rough=(use,share,by)=>{
  const bins=new Uint32Array(1024)
  let n=0,at=0
  for(const i of list)if(use(i)){bins[Math.floor(off[i]*4)]++;n++}
  for(n=Math.floor(n*share);at<1023&&n>=bins[at];at++)n-=bins[at]
  return at/4*by+8
 }
 const first=clamp(rough(()=>true,.4,2.6),18,30)
 for(const i of list)if(off[i]>first)out[i]=1
 const large=spread(opened(out,w,h,2),w,h,4,1),limit=clamp(rough(i=>!large[i]&&off[i]<48,.85,1.45),18,44)
 for(const i of list)out[i]=off[i]>limit?1:0
 return {base,mask:out,limit}
}
// Damp and dirt have no edge. What was built has one, on most of its outline.
function crisp({l,t,r,b},{width:w,height:h,data},limit){
 let n=0,seen=0
 const at=(x,y)=>4*(clamp(Math.round(y),0,h-1)*w+clamp(Math.round(x),0,w-1)),least=Math.max(9,limit*.45)
 const test=(x,y,dx,dy)=>{
  if(x-3*dx<0||y-3*dy<0||x-3*dx>w-1||y-3*dy>h-1)return
  let most=0
  for(const d of [-1,1])most=Math.max(most,far(data,at(x+(d+2)*dx,y+(d+2)*dy),data,at(x+(d-2)*dx,y+(d-2)*dy)))
  n++;if(most>least)seen++
 }
 for(let k=.1;k<.95;k+=.1){test(l+k*(r-l),t,0,1);test(l+k*(r-l),b-1,0,-1);test(l,t+k*(b-t),1,0);test(r-1,t+k*(b-t),-1,0)}
 return seen>=n*.3
}
// Cornices, ledges and a ground floor of another material run from end to end.
function storeysOf(mask,inside,w,h){
 const out=[],edge=Math.max(2,Math.round(w*.012))
 let from=-1
 for(let y=0;y<=h;y++){
  let n=0,all=0,l=0,r=0
  if(y<h){
   let a=-1,b=-1
   for(let x=0;x<w;x++)if(inside[y*w+x]){if(a<0)a=x;b=x;all++;if(mask[y*w+x])n++}
   for(let k=0;k<edge&&all;k++){l+=mask[y*w+a+k]?1:0;r+=mask[y*w+b-k]?1:0}
  }
  const full=all&&n>all*.84&&l>=edge*.5&&r>=edge*.5
  if(full&&from<0)from=y
  if(!full&&from>=0){if(y-from>1)out.push({l:0,r:w,t:from,b:y});from=-1}
 }
 return out
}
// Rectangular things: windows, doors, signs, posts.
function things(mask,w,h){
 const out=[],least=Math.max(16,w*h*.00035)
 const take=(m,r)=>{
  for(const p of parts(r?opened(m,w,h,r):m,w,h)){
   if(p.area<least||wide(p)<4||high(p)<4)continue
   const own=paint([p],w*h),solid=filled(own,w,h),b=boxOf(p)
   const row=y=>{let n=0;for(let x=b.l;x<b.r;x++)n+=solid[y*w+x];return n<.15*wide(b)},col=x=>{let n=0;for(let y=b.t;y<b.b;y++)n+=solid[y*w+x];return n<.15*high(b)}
   // The dark line at the foot of a wall sticks out of the door beside it.
   while(high(b)>4&&row(b.t))b.t++
   while(high(b)>4&&row(b.b-1))b.b--
   while(wide(b)>4&&col(b.l))b.l++
   while(wide(b)>4&&col(b.r-1))b.r--
   let area=0
   for(let y=b.t;y<b.b;y++)for(let x=b.l;x<b.r;x++)area+=solid[y*w+x]
   if(area>=.62*wide(b)*high(b)){out.push({...b,pixels:p.pixels});continue}
   // Windows on one string: a wire, a ledge, a branch. Cut the string.
   if(r<4)take(own,r+1)
  }
 }
 take(closed(mask,w,h,1),1)
 return out
}
// A line drawing has no colours to go by. What the strokes enclose is a window
// or a door, what encloses others is wall.
function enclosed(flat,paper,inside){
 const {width:w,height:h,data}=flat,stroke=new Uint8Array(w*h),dark=[]
 for(let i=0;i<w*h;i++){
  const mark=far(data,4*i,paper,0)>30,x=i%w,y=(i-x)/w
  if(!inside[i]||mark||!x||!y||x===w-1||y===h-1)stroke[i]=1
  if(inside[i]&&mark)dark.push(i)
 }
 const thick=closed(stroke,w,h,2),free=thick.map(v=>v?0:1),cells=new Uint8Array(w*h)
 const ink=dark.length?dominant(data,dark.filter(i=>far(data,4*i,paper,0)>70)):[70,70,70]
 for(const p of parts(free,w,h)){
  if(p.area<w*h*.0003)continue
  const own=paint([p],w*h),solid=filled(own,w,h)
  let area=0
  for(let i=0;i<solid.length;i++)area+=solid[i]
  const rim=p.l<3||p.t<3||p.r>w-3
  if(rim||area-p.area>area*.1||p.area>w*h*.35||area<.55*wide(p)*high(p))continue
  for(const i of p.pixels)cells[i]=1
 }
 const r=Math.max(2,Math.round(Math.max(w,h)*.007)),joined=closed(cells,w,h,r)
 return {ink,stroke,boxes:parts(joined,w,h).filter(p=>wide(p)>5&&high(p)>5).map(p=>({l:p.l-1,t:p.t-1,r:p.r+1,b:p.b+1,pixels:p.pixels}))}
}

// Windows of one kind stand in line and are equally large. A photo of them never
// is, so put them back. On the ground a door may be as large as the window beside it.
function tidy(list,w,h){
 const kinds=[],foot=b=>h-b.b<h*.02
 for(const b of list){
  const kind=kinds.find(k=>foot(k[0])===foot(b)&&!(k[0].tone&&b.tone&&far(k[0].tone,0,b.tone,0)>60)&&Math.abs(wide(k[0])-wide(b))<.2*wide(k[0])+1.5&&Math.abs(high(k[0])-high(b))<.2*high(k[0])+1.5)
  if(kind)kind.push(b);else kinds.push([b])
 }
 for(const kind of kinds)if(kind.length>1){
  const W=median(kind.map(wide)),H=median(kind.map(high))
  for(const b of kind){b.kind=kind;const x=(b.l+b.r)/2,y=(b.t+b.b)/2;b.l=x-W/2;b.r=x+W/2;b.t=y-H/2;b.b=y+H/2}
  for(const [a,z,size] of [['l','r',W],['t','b',H]]){
   const groups=[]
   for(const b of kind.slice().sort((p,q)=>p[a]-q[a])){
    const g=groups.at(-1)
    if(g&&b[a]-g.at(-1)[a]<Math.max(2.5,size*.22))g.push(b);else groups.push([b])
   }
   const places=groups.map(g=>median(g.map(b=>b[a])))
   // Nearly equal distances are equal distances.
   const n=places.length,step=(places.at(-1)-places[0])/(n-1)
   const even=n>2&&places.every((p,i)=>Math.abs(p-places[0]-i*step)<Math.max(1.6,step*.06))
   groups.forEach((g,i)=>{const at=even?places[0]+i*step:places[i];for(const b of g){b[a]=at;b[z]=at+size}})
  }
 }
 for(const b of list){b.kind=b.kind||[b];b.l=Math.max(0,b.l);b.t=Math.max(0,b.t);b.r=Math.min(w,b.r);b.b=Math.min(h,b.b);if(h-b.b<h*.012)b.b=h}
 return kinds
}
// What all windows of a kind have in common: a curtain or a reflection is in one
// of them, the frame and the bars are in every one.
function common({width:w,data},kind,n=26){
 const some=kind.slice(0,25),out=new Uint8ClampedArray(n*n*4)
 for(let j=0;j<n;j++)for(let i=0;i<n;i++)for(let c=0;c<3;c++){
  out[4*(j*n+i)+c]=median(some.map(b=>{
   const x=clamp(Math.floor(b.l+(i+.5)/n*wide(b)),0,w-1),y=clamp(Math.floor(b.t+(j+.5)/n*high(b)),0,data.length/4/w-1)
   return data[4*(y*w+x)+c]
  }));out[4*(j*n+i)+3]=255
 }
 return out
}
function inner(cells,n=26){
 const core=[],all=[]
 for(let j=0;j<n;j++)for(let i=0;i<n;i++){all.push(j*n+i);if(i>2&&j>2&&i<n-3&&j<n-3)core.push(j*n+i)}
 const glass=dominant(cells,core),own=i=>far(cells,4*i,glass,0)<30
 const col=i=>{let k=0;for(let j=5;j<n-5;j++)if(own(j*n+i))k++;return k/(n-10)},row=j=>{let k=0;for(let i=5;i<n-5;i++)if(own(j*n+i))k++;return k/(n-10)}
 const share=core.filter(own).length/core.length
 let l=0,r=n-1,t=0,b=n-1
 while(l<6&&col(l)<.5)l++
 while(r>n-7&&col(r)<.5)r--
 while(t<6&&row(t)<.5)t++
 while(b>n-9&&row(b)<.5)b--
 const rim=all.filter(k=>{const i=k%n,j=(k-i)/n;return (i<l||i>r||j<t||j>b)&&!own(k)})
 const bars=(line,from,to)=>{
  const out=[]
  for(let i=from+2;i<=to-2;i++)if(line(i)<.42){let e=i;while(e<to-1&&line(e+1)<.42)e++;if(e-i<4)out.push([i/n,(e+1)/n]);i=e+1}
  return out.length<=6?out:[]
 }
 const posts=share>.4?bars(col,l,r):[],rails=share>.4?bars(row,t,b):[]
 const barCells=all.filter(k=>{const i=k%n/n,j=Math.floor(k/n)/n;return posts.some(p=>i>=p[0]-1e-6&&i<p[1])||rails.some(p=>j>=p[0]-1e-6&&j<p[1])})
 return {glass,share,frame:rim.length>n?dominant(cells,rim):null,box:[l/n,t/n,(r+1)/n,(b+1)/n],posts,rails,bar:barCells.length?dominant(cells,barCells):null}
}

// Upright bars across a strip, as pairs of fractions.
function postsOf({width:w,height:h,data}){
 const top=Math.floor(h*.25),end=Math.ceil(h*.75),line=new Float32Array(w*3),out=[]
 for(let x=0;x<w;x++)for(let c=0;c<3;c++){let n=0;for(let y=top;y<end;y++)n+=data[4*(y*w+x)+c];line[3*x+c]=n/(end-top)}
 const base=[0,1,2].map(c=>median(Array.from({length:w},(_,x)=>line[3*x+c]))),off=Array.from({length:w},(_,x)=>far(line,3*x,base,0))
 const limit=Math.max(14,3.5*median(off))
 for(let x=Math.round(w*.012);x<w*.988;x++)if(off[x]>limit){let e=x;while(e<w&&off[e]>limit*.6)e++;if(e-x<w*.05)out.push([x/w,e/w]);x=e}
 return out
}

// The colour that covers the most may be a pane: the glass of a bus stop, a
// poster. Then what runs along the outline is the body.
function bodyOf({width:w,height:h,data},inside,base){
 const core=spread(inside,w,h,3,0),rim=[],own=new Uint8Array(w*h)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const i=y*w+x
  if(!inside[i]||data[4*i+3]<48)continue
  if(far(data,4*i,base,0)<40)own[i]=1
  if(!core[i]||x<3||y<3||x>=w-3||y>=h-3)rim.push(i)
 }
 const share=rim.filter(i=>own[i]).length/rim.length
 if(!(share<=.35))return base
 const all=parts(opened(own,w,h,1),w,h),solid=p=>p.area>=.8*wide(p)*high(p),[pane_,...rest]=all
 // Many plain rectangles of one colour that nowhere reach the outline are the
 // windows of a front that has more glass than wall.
 const large=pane_?all.filter(p=>p.area>.3*pane_.area):[],windows=large.length>3&&large.filter(solid).length>.8*large.length
 if(!pane_||!windows&&(share>.12||!solid(pane_)||rest.reduce((n,p)=>n+p.area,0)>.25*pane_.area))return base
 // The stroke around a drawing is no body, a post or a roof is thicker.
 const body=dominant(data,rim),thick=opened(inside.map((v,i)=>v&&data[4*i+3]>=48&&far(data,4*i,body,0)<40?1:0),w,h,2)
 return thick.reduce((n,v)=>n+v,0)>.03*w*h?body:base
}

// More windows than fit: neighbours on one storey become one long pane, so that
// no storey and no end of the wall goes without. `first` is where to see what they
// look like, between them there is wall.
function joined(kinds,room){
 const all=kinds.flat()
 let out=all
 for(let n=2;out.length>room&&n<=all.length;n++)out=kinds.flatMap(kind=>{
  const rows=new Map()
  // A door between two windows keeps them apart.
  const apart=(a,b)=>all.some(c=>c.l<b.l&&c.r>a.r&&c.t<a.b&&c.b>a.t&&!kind.includes(c))
  for(const b of kind.slice().sort((p,q)=>p.l-q.l)){
   const at=Math.round(b.t),row=rows.get(at)||[],last=row.at(-1)
   if(last&&last.length<n&&!apart(last.at(-1),b))last.push(b);else row.push([b])
   rows.set(at,row)
  }
  return [...rows.values()].flat().map(([a,...more])=>({l:a.l,t:a.t,r:more.at(-1)?.r??a.r,b:a.b,tone:a.tone,...(more.length&&{first:{l:a.l,t:a.t,r:a.r,b:a.b}})}))
 })
 return out
}
// Make a drawing of the wall between the corners. Everything in it is a plain
// coloured rectangle, the photo itself stays out of it. The side of a house has
// room for fewer of them than its front: `most`.
function read(photo,seen,{most=0}={}){
 const St=root.AtlasStraighten,{corners}=seen,W=photo.width,H=photo.height
 const ratio=St.ratio(corners,W,H)
 const w=clamp(Math.round(ratio>=1?480:480*ratio),40,480),h=clamp(Math.round(ratio>=1?480/ratio:480),40,480),size=w*h
 const flat=St.flatten(photo,corners,w,h),{data}=flat
 let inside=new Uint8Array(size).fill(1),profile=[[0,0],[1,0],[1,1],[0,1]]
 if(seen.cut||seen.outline){
  const m=St.matrix(corners),o=seen.outline
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
   let v=data[4*(y*w+x)+3]>=48
   if(o){const [a,b]=St.apply(m,[(x+.5)/w,(y+.5)/h]);v=!!o.mask[clamp(Math.floor(b*o.height),0,o.height-1)*o.width+clamp(Math.floor(a*o.width),0,o.width-1)]}
   inside[y*w+x]=v?1:0
  }
  const [main]=parts(inside,w,h),T=root.AtlasTrace
  // Corners that were moved by hand say where the building is.
  if(main&&main.area>size*.5){
   const own=filled(paint([main],size),w,h)
   const points=T.simplify(T.outline(own,w,main.pixels[0]),Math.min(w,h)*.014).map(([x,y])=>[x/w,y/h])
   // In a photo the foot of a wall is lost in the pavement. It stands on it.
   const snap=k=>{
    const values=[...new Set(points.map(p=>p[k]))].sort((a,b)=>a-b),to=new Map(),end=k&&!seen.cut?.955:.98
    let last=-1
    for(const v of values){const next=v<.02?0:v>end?1:last>=0&&v-last<.018?last:v;to.set(v,next);last=next}
    for(const p of points)p[k]=to.get(p[k])
   }
   snap(0);snap(1)
   // A wall or a flat roof is level although its corners came out round.
   for(const [i,p] of points.entries()){
    const q=points[(i+1)%points.length],dx=Math.abs(p[0]-q[0])*w,dy=Math.abs(p[1]-q[1])*h
    for(const [k,small,long,size_] of [[0,dx,dy,w],[1,dy,dx,h]])if(small&&small<Math.max(3,size_*.025)&&long>5*small)p[k]=q[k]=[p[k],q[k]].find(n=>!n||n===1)??(p[k]+q[k])/2
   }
   // One at a time: of two points on one place one has to stay.
   const clean=points.slice()
   for(let i=0;i<clean.length&&clean.length>2;){
    const a=clean.at(i-1),b=clean[(i+1)%clean.length]
    if(Math.abs(turn(a,clean[i],b))>1e-5)i++;else{clean.splice(i,1);i=Math.max(0,i-1)}
   }
   if(clean.length>2&&root.AtlasExtrude.valid(clean)){profile=clean;inside=own}else inside.fill(1)
  }else if(!seen.cut)inside.fill(1)
 }
 const all=[]
 for(let i=0;i<size;i++)if(inside[i]&&data[4*i+3]>=48)all.push(i)
 let base=bodyOf(flat,inside,dominant(data,all))
 // A photo taken at night is dark all over. The drawing gets its daylight back.
 const lift=seen.dark?clamp(112/Math.max(18,luma(base)),1,3.2):1,bright=v=>lighter(v,lift),raw=lift>1?data.slice():data
 if(lift>1){for(let i=0;i<data.length;i++)if(i%4<3)data[i]=bright(data[i]);base=base.map(bright)}
 const drawn=!!seen.paper&&far(base,0,seen.paper,0)<22&&luma(base)>190
 const patches=[],norm=(b,color,more)=>{
  const x=clamp(b.l/w,0,1),y=clamp(b.t/h,0,1),r=clamp(b.r/w,0,1),e=clamp(b.b/h,0,1)
  if(r-x>.002&&e-y>.002)patches.push({x,y,w:r-x,h:e-y,color:hex(color),...more})
 }
 const meanOf=(b,mask,from=data)=>{
  const list=[]
  for(let y=Math.max(0,Math.floor(b.t));y<Math.min(h,b.b);y++)for(let x=Math.max(0,Math.floor(b.l));x<Math.min(w,b.r);x++){const i=y*w+x;if(inside[i]&&(!mask||mask[i]))list.push(i)}
  return dominant(from,list)
 }
 let boxes=[],walls=[{l:0,t:0,r:w,b:h}],ink=null
 if(drawn){
  const found=enclosed(flat,base,inside)
  ink=found.ink;boxes=found.boxes
  for(const b of storeysOf(found.stroke,inside,w,h))if(b.t>h*.01&&b.b<h*.985&&high(b)<h*.02)norm(b,ink)
  if(luma(base)>240)base=base.map(v=>v*.965)
 }else{
  // The wall first, then once more inside every storey that has its own colour.
  const visit=(box,depth)=>{
   const part=new Uint8Array(size)
   for(let y=box.t;y<box.b;y++)for(let x=box.l;x<box.r;x++)part[y*w+x]=inside[y*w+x]&&data[4*(y*w+x)+3]>=48?1:0
   const {mask,limit}=strange(flat,part,depth?null:base),levels=storeysOf(mask,part,w,h)
   for(const b of levels){
    const thick=high(b)>h*.045&&high(b)<h*.8,colour=meanOf(b)
    let same=0,seen_=0,l=w,r=0
    for(let i=b.t*w;i<b.b*w;i++)if(part[i]){const x=i%w;if(x<l)l=x;if(x>=r)r=x+1;seen_++;if(far(data,4*i,colour,0)<34)same++}
    // Where the outline steps in, the storey does, too.
    if(same>seen_*.5)norm({...b,l:l>w*.02?l:0,r:r<w*.98?r:w},colour)
    if(thick&&depth<2){walls.push(b);visit(b,depth+1)}
    for(let i=b.t*w;i<b.b*w;i++)mask[i]=0
   }
   boxes.push(...things(mask,w,h).filter(b=>crisp(b,flat,limit)))
  }
  // Holes in a cut-out picture: a solid has none, daylight stands for them.
  if(seen.cut){const solid=inside.map((_,i)=>data[4*i+3]>=48?1:0),whole=filled(solid,w,h);for(const b of things(whole.map((v,i)=>v&&inside[i]&&!solid[i]?1:0),w,h))norm(b,daylight)}
  visit(walls[0],0)
 }
 // A closer look at one part of the wall.
 const zoom=(b,W_)=>{
  const f=St.flatten(photo,St.part(corners,[b.l/w,b.t/h,wide(b)/w,high(b)/h]),W_,Math.max(8,Math.round(W_*high(b)/wide(b))))
  if(lift>1)for(let i=0;i<f.data.length;i++)if(i%4<3)f.data[i]=bright(f.data[i])
  return f
 }
 // A ribbon of glass is many windows side by side.
 boxes=drawn?boxes:boxes.flatMap(b=>{
  if(wide(b)<2.6*high(b)||wide(b)<w*.3)return [b]
  const cuts=postsOf(zoom(b,720)),marks=[-.004,...cuts.flat(),1.004],panes=[]
  for(let i=0;i<marks.length;i+=2)panes.push([marks[i],marks[i+1]])
  const usual=median(panes.map(q=>q[1]-q[0])),kept=panes.filter(q=>q[1]-q[0]>usual*.4)
  if(kept.length<4||usual*wide(b)<5)return [b]
  return kept.map(([p,q])=>({...b,l:b.l+clamp(p,0,1)*wide(b),r:b.l+clamp(q,0,1)*wide(b)}))
 })
 // The stroke around a coloured drawing is no post.
 boxes=boxes.filter(b=>!(Math.min(wide(b),high(b))<Math.max(w,h)*.016&&(wide(b)>w*.5||high(b)>h*.3)&&(b.l<w*.03||b.r>w*.97||b.t<h*.02||b.b>h*.98))||seen.cut)
 // One box inside another of nearly its size is the same thing.
 boxes=boxes.filter((b,i)=>wide(b)*high(b)<size*.9&&!boxes.some((c,j)=>j<i&&within(b,c)&&within(c,b)))
 const middle=b=>({l:b.l+wide(b)*.2,r:b.r-wide(b)*.2,t:b.t+high(b)*.2,b:b.b-high(b)*.2}),ground=b=>h-b.b<h*.02,tall=b=>high(b)>1.15*wide(b)
 for(const b of boxes)if(!drawn&&ground(b))b.tone=meanOf(middle(b))
 let kinds=tidy(boxes,w,h)
 if(most&&boxes.length+patches.length>most)kinds=tidy(joined(kinds,Math.max(1,most-patches.length)),w,h)
 const looks=new Map(kinds.map(kind=>[kind,inner(common(flat,kind.map(b=>b.first||b)))]))
 // Frames and bars make a window look like one. When there are very many
 // windows the plain glass has to do.
 const worth=(look,level)=>1+(level&&(look.frame||drawn)?1:0)+(level>1?look.posts.length+look.rails.length:0)
 let level=2
 while(level&&kinds.reduce((n,kind)=>n+kind.length*worth(looks.get(kind),level),patches.length)>(most||112))level--
 const parts_=[],put=(b,color,more)=>parts_.push([b,color,more])
 for(const kind of kinds){
  const look=looks.get(kind),alone=kind.length===1&&!kind[0].first
  const mid=kind.map(b=>middle(b.first||b)),own=mid.map(b=>meanOf(b))
  // A window that shines on a night photo shines in the drawing, too.
  const warm=mid.map(b=>{const c=seen.dark?meanOf(b,null,raw):[0,0,0];return luma(c)>100&&c[0]>c[2]+25})
  const cold=own.filter((_,i)=>!warm[i]),glass=drawn?pane:cold.length?[0,1,2].map(c=>median(cold.map(v=>v[c]))):[70,88,102]
  kind.forEach((b,at)=>{
   if(drawn){
    const door=ground(b)&&tall(b)
    // The space between two lines under the roof.
    if(wide(b)>w*.85){put(b,base.map(v=>v*.9));return}
    put(b,ink)
    const t=Math.max(1,Math.min(wide(b),high(b))*.05),g={l:b.l+t,t:b.t+t,r:b.r-t,b:door?b.b:b.b-t}
    put(g,door?leaf:glass)
    if(level>1&&!door)bars(g,look,ink)
    return
   }
   const lit=warm[at],other=Math.abs(luma(own[at])-luma(glass))>45,color=!alone&&!lit&&!other?glass:lit?glass:alone?look.glass:own[at]
   const sign=alone&&wide(b)>2.2*high(b)&&!ground(b),big=alone&&wide(b)*high(b)>size*.004
   if(big&&(sign||look.share<.62||ground(b)&&tall(b))){
    // Letters on a sign, the glass in a door.
    const part=new Uint8Array(size)
    for(let y=Math.floor(b.t)+1;y<b.b-1;y++)for(let x=Math.floor(b.l)+1;x<b.r-1;x++)part[y*w+x]=1
    const found=strange(flat,part)
    // A door and the car before it look like one thing with a lot of wall in it.
    if(sign||far(found.base,0,base,0)>=20)put(b,found.base)
    if(sign&&level>1){
     const f=zoom(b,420),k=wide(b)/420,look_=strange(f,new Uint8Array(f.width*f.height).fill(1))
     const letters=parts(opened(look_.mask,f.width,f.height,1),f.width,f.height).filter(c=>high(c)>f.height*.22&&high(c)<f.height*.92&&wide(c)<f.width*.3&&c.area>30)
     if(letters.length>1&&letters.length<17){
      const t=median(letters.map(c=>c.t)),e=median(letters.map(c=>c.b)),ink_=dominant(f.data,letters.flatMap(c=>[...c.pixels]))
      for(const c of letters)put({l:b.l+(c.l+1)*k,r:b.l+(c.r-1)*k,t:b.t+t*k,b:b.t+e*k},ink_)
      return
     }
    }
    const list=things(found.mask,w,h).filter(c=>wide(c)*high(c)<wide(b)*high(b)*.8).sort((p,q)=>wide(q)*high(q)-wide(p)*high(p))
    for(const c of list.slice(0,sign?14:6))put(c,meanOf(c,found.mask))
    return
   }
   // What has the colour of the wall is wall, no frame around something.
   const rimmed=look.frame&&look.share>.4&&Math.min(wide(b),high(b))>9,framed=level&&rimmed&&far(look.frame,0,base,0)>=14,[x0,y0,x1,y1]=look.box
   const g=rimmed?{l:b.l+x0*wide(b),t:b.t+y0*high(b),r:b.l+x1*wide(b),b:b.t+y1*high(b)}:b
   if(framed)put(b,look.frame)
   if(framed||lit||far(color,0,base,0)>=14)put(g,color,lit&&{lit:true})
   if(level>1)bars(b,look,look.bar)
  })
 }
 function bars(b,look,color){
  const [x0,y0,x1,y1]=drawn?[0,0,1,1]:look.box
  for(const [p,q] of look.posts)put({l:b.l+p*wide(b),r:b.l+q*wide(b),t:b.t+y0*high(b),b:b.t+y1*high(b)},color)
  for(const [p,q] of look.rails)put({t:b.t+p*high(b),b:b.t+q*high(b),l:b.l+x0*wide(b),r:b.l+x1*wide(b)},color)
 }
 for(const [b,color,more] of parts_)norm(b,color,more)
 // Letters and door panes are the first to go.
 const least=most&&patches.length>most?patches.map(d=>d.w*d.h).sort((a,b)=>b-a)[most-1]:0
 return {ratio,profile,color:hex(base),details:patches.filter(d=>d.w*d.h>=least).slice(0,most||root.AtlasFacility.maxDetails),boxes:boxes.length,drawn}
}

root.AtlasFacade={look,read,shrink,parts,dominant,spread,opened,closed,filled,paint,far,hex,rgb,luma,median}
})(typeof window!=='undefined'?window:globalThis)
