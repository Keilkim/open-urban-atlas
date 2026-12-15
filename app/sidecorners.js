// Match the two 16-segment road returns without projecting or rounding world
// coordinates. The tile, its joints and the curb all use the same arc chords.
(function(root){
'use strict'
const EPS=1e-6,WIDTH=300,STEPS=32,step=Math.PI/(2*STEPS)
const circle=Array.from({length:STEPS+1},(_,i)=>[
 i===STEPS?0:Math.cos(i*step),Math.sin(i*step)
])
const normals=Array.from({length:STEPS},(_,i)=>[Math.cos((i+.5)*step),Math.sin((i+.5)*step)])
const chord=Math.cos(step/2)
function rotate(x,y,angle){
 switch(angle){
  case 90:return [y,-x]
  case 180:return [-x,-y]
  case 270:return [-y,x]
  default:return [x,y]
 }
}

// Transform just the corners overlapping the tile. Infinite extensions of a
// chord must never cut across to the opposite side of a street.
function local(item,corners){
 if(item.code!=='sidewalk.paving'||item.options?.site||!corners?.length)return []
 const [X,Y,Z=0]=item.position
 const w=1500*Math.max(1,Math.min(12,Math.trunc(item.options?.repeat)||1)),h=1500
 const found=[]
 for(const c of corners){
  const z=(c.z??0)-Z,r=c.r
  if(Math.abs(z)>EPS||!(r>0))continue
  const [x,y]=rotate(c.x-X,c.y-Y,item.rotation)
  const [sx,sy]=rotate(c.sx,c.sy,item.rotation)
  const u=-sx*x,v=-sy*y
  if(u+w<=EPS||v+h<=EPS||u-w>=r-EPS||v-h>=r-EPS)continue
  // A tile deep inside the block can overlap the bounding square while
  // lying entirely behind the back of the curb. Keep the ordinary slab.
  const radius=Math.max(0,r-WIDTH)*chord
  if((r-u+w)**2+(r-v+h)**2<radius**2-EPS)continue
  found.push({x:x||0,y:y||0,sx,sy,r,z})
 }
 return found
}

const same=(a,b)=>a.every((x,i)=>Math.abs(x-b[i])<=EPS)
// One half-plane for a closed roof or an open two-point segment. The third
// component can be a height or a boundary label, interpolated at every cut.
function cut(points,line,nx,ny,d){
 // Most joints satisfy every plane except the one cutting their end.
 let inside=0
 for(const p of points)if(nx*p[0]+ny*p[1]+d>=-EPS)inside++
 if(!inside)return []
 if(inside===points.length)return points
 const out=[]
 function append(p){
  if(!out.length||!same(out[out.length-1],p))out.push(p)
 }
 let a=line?points[0]:points[points.length-1]
 let da=nx*a[0]+ny*a[1]+d
 for(const b of points){
  const db=nx*b[0]+ny*b[1]+d
  if(da<-EPS&&db>EPS||da>EPS&&db<-EPS){
   const t=da/(da-db)
   append(a.map((x,i)=>x+(b[i]-x)*t))
  }
  if(db>=-EPS)append(b)
  a=b;da=db
 }
 if(!line&&out.length>1&&same(out[0],out[out.length-1]))out.pop()
 return out.length<(line?2:3)?[]:out
}
function clip(vertices,corners){
 let points=vertices
 const line=points.length===2
 for(const {x,y,sx,sy,r} of corners){
  if(!points.length)break
  if(points.every(p=>sx*(p[0]-x)<-EPS)||points.every(p=>sy*(p[1]-y)<-EPS)||
     points.every(p=>sx*(p[0]-x)>=r-EPS)||points.every(p=>sy*(p[1]-y)>=r-EPS))continue
  // Existing tiles may straddle the road edge if the road was drawn later.
  points=cut(points,line,sx,0,-sx*x)
  if(points.length)points=cut(points,line,0,sy,-sy*y)
  const cx=x+sx*r,cy=y+sy*r
  for(const [u,v] of normals){
   if(!points.length)break
   points=cut(points,line,sx*u,sy*v,r*chord-sx*u*cx-sy*v*cy)
  }
 }
 return points
}

function curbs(corners,xHalf,yHalf){
 const runs=[]
 for(const {x,y,sx,sy,r,z=0} of corners){
  const arc=(radius,kind)=>circle.map(([u,v])=>[x+sx*(r-u*radius),y+sy*(r-v*radius),kind])
  // Clip the complete strip, not just its rim. At a seam the two arcs exit
  // at different angles, and a tile can contain a piece of only one of them.
  const back=r>WIDTH?arc(r-WIDTH,1).reverse():[[x+sx*r,y+sy*r,.5]]
  let poly=arc(r,0).concat(back)
  for(const [u,v,d] of [[1,0,xHalf],[-1,0,xHalf],[0,1,yHalf],[0,-1,yHalf]]){
   poly=cut(poly,false,u,v,d)
   if(!poly.length)break
  }
  if(!poly.length)continue
  const xy=([u,v])=>[u,v]
  // Clipping may wrap the rim around the start of the polygon. Both arcs
  // advance monotonically in signed X and in the opposite direction in Y.
  const trace=kind=>poly.filter(p=>Math.abs(p[2]-kind)<EPS)
    .sort((a,b)=>sx*(a[0]-b[0])-sy*(a[1]-b[1])).map(xy)
  runs.push({top:poly.map(xy),rim:trace(0),back:trace(1),sx,sy,z})
 }
 return runs
}

function level([X,Y],corners){
 let result=null
 for(const {x,y,sx,sy,r} of corners){
  const u=sx*(X-x),v=sy*(Y-y)
  if(u<0||u>r||v<0||v>r)continue
  const inset=r-Math.hypot(r-u,r-v)
  if(inset<-EPS)return 'road'
  if(inset<WIDTH-EPS)result='curb'
 }
 return result
}
root.AtlasSideCorners={local,clip,curbs,level}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasSideCorners
})(globalThis)
