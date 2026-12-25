// Local front-elevation draft. A cutout or a plain background gives the best
// outline. Holes and disconnected objects aren't inferred as separate solids.
(function(root){
'use strict'
const rectangle=()=>[[0,0],[1,0],[1,1],[0,1]]
const unit=n=>Math.max(0,Math.min(1,n))
const hex=rgb=>'#'+rgb.map(c=>Math.round(c).toString(16).padStart(2,'0')).join('')
const contrast=(data,i,[r,g,b])=>Math.max(Math.abs(data[4*i]-r),Math.abs(data[4*i+1]-g),Math.abs(data[4*i+2]-b))

// Average within the most frequent RGB bin so a few bright windows or dark
// edges don't desaturate the material. Keep the unquantized component values.
function dominant(data,indices){
 const bins=new Array(512)
 let best
 for(const i of indices){
  const p=i*4,r=data[p],g=data[p+1],b=data[p+2]
  if(data[p+3]<48)continue
  const bin=bins[(r>>5)*64+(g>>5)*8+(b>>5)]??=[0,0,0,0]
  bin[0]+=r;bin[1]+=g;bin[2]+=b;bin[3]++
  if(!best||bin[3]>best[3])best=bin
 }
 return best?best.slice(0,3).map(c=>c/best[3]):[133,156,155]
}

function foreground({width:w,height:h,data},box,tolerance){
 const edge=[]
 for(let x=0;x<w;x++)edge.push(x,(h-1)*w+x)
 for(let y=1;y<h-1;y++)edge.push(y*w,y*w+w-1)
 const bg=dominant(data,edge)
 const cutout=edge.filter(i=>data[i*4+3]<48).length>edge.length*.1
 // For a busy edge, prefer leaving the crop intact to guessing the subject.
 const plain=!cutout&&edge.filter(i=>contrast(data,i,bg)<=Math.min(48,tolerance)).length>=edge.length*.55
 const mask=new Uint8Array(w*h),queue=new Uint32Array(w*h)
 const [l,t,r,b]=box
 let end=0
 function visit(i){
  if(mask[i]===1){mask[i]=0;queue[end++]=i}
 }
 function flood(start,left,top,right,bottom){
  for(let j=start;j<end;j++){
   const i=queue[j],x=i%w
   if(x>left)visit(i-1)
   if(x+1<right)visit(i+1)
   if(i>=w*(top+1))visit(i-w)
   if(i<w*(bottom-1))visit(i+w)
  }
 }
 // Erase only background connected to the image border. This keeps white
 // panels inside an outline even when the source also has a white margin.
 if(plain){
  for(let i=0;i<mask.length;i++)mask[i]=data[i*4+3]<48||contrast(data,i,bg)<=tolerance?1:2
  for(const i of edge)visit(i)
  flood(0,0,0,w,h)
 }
 for(let i=0;i<mask.length;i++)mask[i]=data[i*4+3]>=48&&(!plain||mask[i])?1:0

 // Keep a span of a single queue rather than allocating one array per speck.
 let first=0,count=0
 end=0
 for(let y=t;y<b;y++)for(let i=y*w+l;i<y*w+r;i++){
  if(!mask[i])continue
  const start=end
  visit(i);flood(start,l,t,r,b)
  if(end-start>count){first=start;count=end-start}
 }
 mask.fill(0)
 // A façade may already fill the image. Treat a field of small, detached
 // features as panels on the full frame rather than isolating one window.
 const area=(r-l)*(b-t)
 if(!count||(!cutout&&(count<area*.002||(end>area*.08&&count<end*.25)))){
  first=count=0
  for(let y=t;y<b;y++)for(let x=l;x<r;x++)queue[count++]=y*w+x
 }
 const pixels=queue.subarray(first,first+count)
 const bounds=[r,b,l,t]
 for(const i of pixels){
  mask[i]=1
  const x=i%w,y=Math.floor(i/w)
  bounds[0]=Math.min(bounds[0],x);bounds[1]=Math.min(bounds[1],y)
  bounds[2]=Math.max(bounds[2],x+1);bounds[3]=Math.max(bounds[3],y+1)
 }
 return {pixels,mask,bounds}
}

// Trace exposed pixel edges, clockwise in image coordinates. Start on the
// upper edge of the first pixel, keeping the solid to the right at each turn.
function outline(mask,w,first){
 const dx=[1,0,-1,0],dy=[0,1,0,-1]
 const startX=first%w,startY=Math.floor(first/w)
 let x=startX,y=startY,dir=0
 const points=[[x,y]]
 const filled=(x,y)=>x>=0&&x<w&&!!mask[y*w+x]
 do{
  x+=dx[dir];y+=dy[dir]
  if(x===startX&&y===startY)break
  const u=x+(dx[dir]-dy[dir]-1)/2,v=y+(dy[dir]+dx[dir]-1)/2
  if(!filled(u,v))dir=(dir+1)%4
  else if(filled(u+dy[dir],v-dx[dir]))dir=(dir+3)%4
  else continue
  points.push([x,y])
 }while(points.length<=mask.length*4)
 return points
}

function simple(points){
 const turn=([x,y],[u,v],[a,b])=>(u-x)*(b-y)-(v-y)*(a-x)
 const n=points.length
 for(let i=0;i<n;i++){
  const a=points[i],b=points[(i+1)%n]
  if(turn(a,b,points[(i+2)%n])===0)return false
  for(let j=i+2;j<n;j++){
   if(!i&&j===n-1)continue
   const c=points[j],d=points[(j+1)%n]
   if([0,1].some(k=>Math.max(a[k],b[k])<Math.min(c[k],d[k])||Math.max(c[k],d[k])<Math.min(a[k],b[k])))continue
   if(turn(a,b,c)*turn(a,b,d)<=0&&turn(c,d,a)*turn(c,d,b)<=0)return false
  }
 }
 return n>=3
}

// Split the segment with the largest remaining deviation first, so a noisy
// roofline can't consume the entire vertex budget before we reach the base.
function simplify(points,threshold){
 // Keep each extremum so the resulting solid spans the intended dimensions.
 let left=0,right=0,bottom=0
 for(let i=1;i<points.length;i++){
  if(points[i][0]<points[left][0])left=i
  if(points[i][0]>points[right][0])right=i
  if(points[i][1]>points[bottom][1])bottom=i
 }
 const keep=new Set([0,left,right,bottom])
 const pending=[]
 function split(start,end){
  const [x,y]=points[start],[a,b]=points[end%points.length]
  const u=a-x,v=b-y
  let error=threshold**2,index
  for(let i=start+1;i<end;i++){
   const dx=points[i][0]-x,dy=points[i][1]-y
   const t=unit((dx*u+dy*v)/(u*u+v*v||1))
   const d=(dx-t*u)**2+(dy-t*v)**2
   if(d>error){index=i;error=d}
  }
  if(index)pending.push({start,index,end,error})
 }
 const anchors=[...keep,points.length].sort((a,b)=>a-b)
 for(let i=1;i<anchors.length;i++)split(anchors[i-1],anchors[i])
 while(pending.length&&keep.size<32){
  pending.sort((a,b)=>a.error-b.error)
  const {start,end,index}=pending.pop()
  keep.add(index);split(start,index);split(index,end)
 }
 return [...keep].sort((a,b)=>a-b).map(i=>points[i])
}

// Look for solid, contrasting rectangular patches (panels, bands, windows).
// Textures are deliberately reduced to a few large marks, never embedded.
function panels({data,width:w},pixels,mask,base,[l,t,r,b]){
 const area=(r-l)*(b-t),minArea=Math.max(2,area*.0015)
 const result=[],queue=new Uint32Array(pixels.length)
 for(const i of pixels)if(data[i*4+3]<48||contrast(data,i,base)<32)mask[i]=0
 for(const seed of pixels){
  if(!mask[seed])continue
  const rgb=data.subarray(4*seed,4*seed+3)
  let x0=r,y0=b,x1=l,y1=t,count=0,red=0,green=0,blue=0
  function take(i){
   if(mask[i]&&contrast(data,i,rgb)<38){mask[i]=0;queue[count++]=i}
  }
  take(seed)
  for(let k=0;k<count;k++){
   const i=queue[k],x=i%w,y=Math.floor(i/w)
   x0=Math.min(x,x0);x1=Math.max(x+1,x1)
   y0=Math.min(y,y0);y1=Math.max(y+1,y1)
   red+=data[4*i];green+=data[4*i+1];blue+=data[4*i+2]
   if(x>l)take(i-1)
   if(x+1<r)take(i+1)
   take(i-w);take(i+w)
  }
  if(count<minArea||count<(x1-x0)*(y1-y0)*.75)continue
  const x=(x0-l)/(r-l),y=(y0-t)/(b-t)
  result.push({x,y,w:Math.min(1-x,(x1-x0)/(r-l)),h:Math.min(1-y,(y1-y0)/(b-t)),
    color:hex([red/count,green/count,blue/count])})
 }
 return result.sort((a,b)=>b.w*b.h-a.w*a.h).slice(0,48)
}

// Pass an ImageData thumbnail. Crop is [left, top, width, height] in the
// source, while profile and detail coordinates are fractions of that crop.
function analyze(image,crop=null,tolerance=32){
 const {width:w,height:h,data}=image
 if(!Number.isInteger(w)||!Number.isInteger(h)||w<1||h<1||data?.length!==w*h*4)throw Error('이미지를 읽을 수 없습니다.')
 const frame=[0,0,w,h]
 if(crop){
  const [x,y,a,b]=crop
  if(crop.length!==4||!crop.every(Number.isFinite)||x<0||y<0||a<=0||b<=0||x+a>1.000001||y+b>1.000001)throw Error('이미지 안에서 영역을 선택하세요.')
  frame[0]=Math.min(w-1,Math.round(w*x));frame[1]=Math.min(h-1,Math.round(h*y))
  frame[2]=Math.max(frame[0]+1,Math.round(w*(x+a)));frame[3]=Math.max(frame[1]+1,Math.round(h*(y+b)))
 }
 const {pixels,mask,bounds}=foreground(image,frame,tolerance)
 const box=crop?frame:bounds
 const [l,t,r,b]=box
 const base=dominant(data,pixels)
 const polygon=simplify(outline(mask,w,pixels[0]),Math.min(r-l,b-t)*.012)
 const profile=simple(polygon)?polygon.map(([x,y])=>[(x-l)/(r-l),(y-t)/(b-t)]):rectangle()
 return {crop:crop?[...crop]:[l/w,t/h,(r-l)/w,(b-t)/h],profile,color:hex(base),
   details:panels(image,pixels,mask,base,box)}
}
root.AtlasTrace={analyze,outline,simplify,simple}
})(typeof window!=='undefined'?window:globalThis)
