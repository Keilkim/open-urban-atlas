// A front is hardly ever photographed straight on. Four corners on the photo are
// enough to lay it flat, on this device. Corners run clockwise from the top
// left, in fractions of the picture.
(function(root){
'use strict'
const whole=()=>[[0,0],[1,0],[1,1],[0,1]]
// The projective map that takes the unit square to four corners.
function matrix([[x0,y0],[x1,y1],[x2,y2],[x3,y3]]){
 const sx=x0-x1+x2-x3,sy=y0-y1+y2-y3,dx1=x1-x2,dx2=x3-x2,dy1=y1-y2,dy2=y3-y2
 const det=dx1*dy2-dx2*dy1
 const g=(sx*dy2-dx2*sy)/det,h=(dx1*sy-sx*dy1)/det
 return [x1-x0+g*x1,x3-x0+h*x3,x0,y1-y0+g*y1,y3-y0+h*y3,y0,g,h,1]
}
const invert=([a,b,c,d,e,f,g,h,i])=>[e*i-f*h,c*h-b*i,b*f-c*e,f*g-d*i,a*i-c*g,c*d-a*f,d*h-e*g,b*g-a*h,a*e-b*d]
function apply([a,b,c,d,e,f,g,h,i],[u,v]){
 const k=g*u+h*v+i
 return [(a*u+b*v+c)/k,(d*u+e*v+f)/k]
}
// From the photo to the flat front and back.
const place=(corners,point)=>apply(matrix(corners),point)
const locate=(corners,point)=>apply(invert(matrix(corners)),point)
const turn=([a,b],[c,d],[e,f])=>(c-a)*(f-b)-(d-b)*(e-a)
// No crossed sides, no corner pushed in, and something left to look at.
const usable=corners=>corners.every((p,i)=>p.every(Number.isFinite)&&turn(p,corners[(i+1)%4],corners[(i+2)%4])>.0008)
const upright=c=>[[0,3,0],[1,2,0],[0,1,1],[3,2,1]].every(([i,j,k])=>Math.abs(c[i][k]-c[j][k])<.0025)
// A part of the flat front as four corners on the photo.
const part=(corners,[x,y,w,h])=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]].map(p=>place(corners,p))

// Width by height of the real wall. A slanted view tells the focal length, and
// that gives the true proportions (Zhang and He, whiteboard scanning). Without
// enough perspective the lengths of the sides have to do.
function aspect(corners,W,H){
 const p=corners.map(([x,y])=>[x*W,y*H]),side=(i,j)=>Math.hypot(p[i][0]-p[j][0],p[i][1]-p[j][1])
 const plain=(side(0,1)+side(3,2))/(side(0,3)+side(1,2))
 const [m1,m2,m4,m3]=p.map(([x,y])=>[x-W/2,y-H/2,1])
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]],dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]
 const c14=cross(m1,m4),k2=dot(c14,m3)/dot(cross(m2,m4),m3),k3=dot(c14,m2)/dot(cross(m3,m4),m2)
 const n2=m2.map((v,i)=>k2*v-m1[i]),n3=m3.map((v,i)=>k3*v-m1[i])
 const f2=-(n2[0]*n3[0]+n2[1]*n3[1])/(n2[2]*n3[2]),size=Math.max(W,H)
 if(!(Math.abs(n2[2])>.02&&Math.abs(n3[2])>.02&&f2>(.45*size)**2&&f2<(6*size)**2))return plain
 const length=n=>Math.sqrt((n[0]**2+n[1]**2)/f2+n[2]**2),true_=length(n2)/length(n3)
 return Math.max(plain*.6,Math.min(plain*1.7,true_))
}

// Width by height, whether the corners stand straight or not.
const ratio=(c,W,H)=>Math.max(.03,Math.min(33,upright(c)?(c[1][0]-c[0][0]+c[2][0]-c[3][0])*W/((c[3][1]-c[0][1]+c[2][1]-c[1][1])*H):aspect(c,W,H)))

// Read the wall between the corners as a picture of w by h. Transparent parts
// stay transparent and do not darken the edge beside them.
function flatten({width:W,height:H,data},corners,w,h){
 const m=matrix(corners),out=new Uint8ClampedArray(w*h*4)
 const reach=Math.max(Math.hypot((corners[1][0]-corners[0][0])*W,(corners[1][1]-corners[0][1])*H)/w,
  Math.hypot((corners[3][0]-corners[0][0])*W,(corners[3][1]-corners[0][1])*H)/h)
 const n=Math.max(1,Math.min(3,Math.round(reach)))
 for(let y=0,at=0;y<h;y++)for(let x=0;x<w;x++,at+=4){
  let r=0,g=0,b=0,alpha=0
  for(let s=0;s<n*n;s++){
   const u=(x+(s%n+.5)/n)/w,v=(y+((s/n|0)+.5)/n)/h,k=m[6]*u+m[7]*v+1
   const px=(m[0]*u+m[1]*v+m[2])/k*W-.5,py=(m[3]*u+m[4]*v+m[5])/k*H-.5
   const X=Math.floor(px),Y=Math.floor(py),fx=px-X,fy=py-Y
   for(let c=0;c<4;c++){
    const i=X+(c&1),j=Y+(c>>1),share=(c&1?fx:1-fx)*(c>>1?fy:1-fy)
    if(!share||i<-1||j<-1||i>W||j>H)continue
    const q=4*(Math.max(0,Math.min(H-1,j))*W+Math.max(0,Math.min(W-1,i))),a=share*data[q+3]
    r+=a*data[q];g+=a*data[q+1];b+=a*data[q+2];alpha+=a
   }
  }
  if(!alpha)continue
  out[at]=r/alpha;out[at+1]=g/alpha;out[at+2]=b/alpha;out[at+3]=alpha/(n*n)
 }
 return {width:w,height:h,data:out}
}
root.AtlasStraighten={whole,matrix,apply,place,locate,usable,upright,part,aspect,ratio,flatten}
})(typeof window!=='undefined'?window:globalThis)
