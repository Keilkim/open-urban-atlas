// Match the two 16-segment road returns without projecting or rounding world
// coordinates. The tile, its joints and the curb all use the same arc chords.
(function(root){
'use strict'
const EPS=1e-6,WIDTH=300,DEPTH=1800,WING=1200,STEPS=32,step=Math.PI/(2*STEPS)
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

// A long row may straddle both banks of a street. Split its footprint in
// plan coordinates before cutting each bank against its own curved corner.
function subtract([a,b,c,d],x,y,X,Y){
 if(X<=a||x>=c||Y<=b||y>=d)return [[a,b,c,d]]
 const left=Math.max(a,x),right=Math.min(c,X),parts=[]
 if(left>a)parts.push([a,b,left,d])
 if(right<c)parts.push([right,b,c,d])
 if(y>b)parts.push([left,b,right,y])
 if(Y<d)parts.push([left,Y,right,d])
 return parts
}
// Slabs are whole millimetres long, so one that closes a gap between two walks can
// stop short of its neighbour by less than that. Nobody sees such a crack, only the
// outlines on both sides of it. A gap of a millimetre or more stays a gap.
const SAME=1
function meeting(edges){
 const pairs=[]
 for(const rows of edges.values()){
  let pair=null,from=-Infinity
  for(const {at,side,edge} of rows.sort((a,b)=>a.at-b.at)){
   if(at-from>=SAME){pairs.push(pair=[[],[]]);from=at}
   pair[side].push(edge)
  }
 }
 return pairs
}
function layout(objects,roads,corners){
 const masks=new Map(),curves=new Map(),covered=new Set(),edges=new Map()
 for(const tile of objects){
  const {code,instanceId:id,position:p,rotation:r,options:o}=tile
  if(code!=='sidewalk.paving'||o.site)continue
  const w=(o.lengthMm||3000*(o.repeat||1))/2,h=(o.walkWidthMm||3000)/2,u=r%180?1:0
  const mask={shared:[]}
  for(const road of roads){
   const {u:along,v:normal}=road
   const length=along===u?w:h,depth=normal===u?w:h
   if(road.p[2]!==p[2]||road.low>=p[along]+length||road.high<=p[along]-length||
      Math.abs(road.p[normal]-p[normal])>=depth+road.h)continue
   const [x,y]=rotate(road.p[0]-p[0],road.p[1]-p[1],r)
   const half=(road.high-road.low)/2,parallel=u===road.u
   const a=parallel?half:road.h,b=parallel?road.h:half
   mask.panels=(mask.panels||[[-w,-h,w,h]]).flatMap(box=>subtract(box,x-a,y-b,x+a,y+b))
   if(!mask.panels.length){covered.add(id);break}
  }
  if(covered.has(id))continue
  const arcs=local(tile,corners)
  if(arcs.length){
   const top=[[-w,-h],[w,-h],[w,h],[-w,h]]
   if(!fragments(top,mask.panels,arcs).some(part=>part.length>=3)){
    covered.add(id)
    continue
   }
   curves.set(id,arcs)
  }
  if(mask.panels)masks.set(id,mask)
  // Match opposing edges at the same top elevation, even for a rotated
  // tile touching only part of a longer row. A real step keeps its outline.
  for(const v of [0,1]){
   const k=1-v,normal=v===u?w:h,along=v===u?h:w
   // World normal v and tangent k expressed in each tile's local axes.
   const [dx,dy]=rotate(k,v,r),[tx,ty]=rotate(v,k,r)
   for(const sign of [-1,1]){
    const key=[v,p[2]+(o.walkHeightMm??150)].join('/')
    const edge={id,mask,axis:dx?'x':'y',sign:sign*(dx||dy),dir:tx||ty,
     mid:p[k],lo:p[k]-along,hi:p[k]+along,draw:sign>0}
    if(!edges.has(key))edges.set(key,[])
    edges.get(key).push({at:p[v]+sign*normal,side:sign>0?1:0,edge})
   }
  }
 }
 for(const [left,right] of meeting(edges)){
  if(!left.length||!right.length)continue
  const order=(a,b)=>a.lo-b.lo
  right.sort(order)
  let start=0
  for(const a of left.sort(order)){
   while(start<right.length&&right[start].hi<=a.lo)start++
   for(let i=start;i<right.length&&right[i].lo<a.hi;i++){
    const b=right[i],lo=Math.max(a.lo,b.lo),hi=Math.min(a.hi,b.hi)
    if(hi<=lo)continue
    for(const {id,mask,mid,axis,sign,dir,draw} of [a,b]){
     const from=dir>0?lo-mid:mid-hi,to=dir>0?hi-mid:mid-lo
     mask.shared.push({axis,sign,from,to,draw,stagger:axis==='x'&&a.axis===b.axis,turns:axis==='y'&&a.axis!==b.axis})
     masks.set(id,mask)
    }
   }
  }
 }
 return {masks,curves,covered}
}

// Transform just the corners overlapping the tile. Infinite extensions of a
// chord must never cut across to the opposite side of a street.
function local(item,corners){
 if(item.code!=='sidewalk.paving'||item.options?.site||!corners?.length)return []
 const [X,Y,Z=0]=item.position
 const w=(item.options?.lengthMm||3000*Math.max(1,Math.min(12,Math.trunc(item.options?.repeat)||1)))/2,h=(item.options?.walkWidthMm||3000)/2
 const found=[]
 for(const c of corners){
  const z=(c.z??0)-Z,r=c.r
  if(Math.abs(z)>EPS||!(r>0))continue
  const [x,y]=rotate(c.x-X,c.y-Y,item.rotation)
  const [sx,sy]=rotate(c.sx,c.sy,item.rotation)
  const u=-sx*x,v=-sy*y
  if(u+w<=EPS||v+h<=EPS)continue
  if(c.lowered){
   // Straight extensions can continue the apron across a tile boundary.
   // They are measured along the world roads; convert to tile axes once.
   const turn=item.rotation%180
   const extendX=(turn?c.extendY:c.extendX)??0,extendY=(turn?c.extendX:c.extendY)??0
   const end=Math.max(r,DEPTH)+WING
   if(u-w>=end+extendX||v-h>=end+extendY||inset(u-w,v-h,r)>=DEPTH)continue
   found.push({x:x||0,y:y||0,sx,sy,r,z,lowered:true,extendX,extendY})
   continue
  }
  if(u-w>=r-EPS||v-h>=r-EPS)continue
  // A tile deep inside the block can overlap the bounding square while
  // lying entirely behind the back of the curb. Keep the ordinary slab.
  const radius=Math.max(0,r-WIDTH)*chord
  if((r-u+w)**2+(r-v+h)**2<radius**2-EPS)continue
  found.push({x:x||0,y:y||0,sx,sy,r,z})
 }
 return found
}

// Signed distance from the road. Beyond each tangent the normal is simply
// the shorter coordinate, even if the turning radius is less than the run.
function inset(u,v,r){
 return u>=r||v>=r?Math.min(u,v):r-Math.hypot(r-u,r-v)
}
function height([X,Y],corners,H){
 let result
 for(const {x,y,sx,sy,r,lowered,extendX=0,extendY=0} of corners){
  if(!lowered)continue
  const u=sx*(X-x),v=sy*(Y-y)
  const d=inset(u,v,r)
  if(d< -EPS||d>=DEPTH)continue
  // When the inset circle collapses, the two aprons meet on a mitre.
  const side=Math.max(0,Math.max(u-extendX,v-extendY)-Math.max(r,d))
  const ratio=Math.max(0,d-WIDTH)/(DEPTH-WIDTH)+side/WING
  if(ratio<1)result=Math.min(result??H,H*ratio)
 }
 return result
}

// A long paving joint can enter and leave the ramp with both ends still
// on the plateau. Split at the same stations on both sides of every seam,
// keeping only changes of gradient. Leave vertical faces' feet in place.
function drape(points,corners,H){
 const top=p=>p[2]===H?[p[0],p[1],height(p,corners,H)??H]:p
 const out=[]
 for(let i=0;i<points.length;i++){
  const a=points[i],b=points[(i+1)%points.length]
  out.push(top(a))
  if(points.length===2&&i||a[2]!==H||b[2]!==H)continue
  const alongX=a[1]===b[1]
  if(!alongX&&a[0]!==b[0])continue
  const axis=alongX?0:1,lo=Math.min(a[axis],b[axis]),hi=Math.max(a[axis],b[axis])
  if(hi-lo<EPS)continue
  const stations=new Set()
  for(const {x,y,sx,sy,r,extendX=0,extendY=0} of corners){
   const fixed=alongX?sy*(a[1]-y):sx*(a[0]-x)
   const end=Math.max(r,DEPTH)+WING,across=alongX?extendY:extendX
   if(fixed< -EPS||fixed>end+across)continue
   const start=alongX?x:y,s=alongX?sx:sy,extend=alongX?extendX:extendY
   const left=Math.max(0,s*((s>0?lo:hi)-start))
   const right=Math.min(end+extend,s*((s>0?hi:lo)-start))
   if(left>=right)continue
   const add=t=>{
    const n=start+s*t
    if(n>lo+EPS&&n<hi-EPS)stations.add(n)
   }
   for(let t=Math.ceil(left/150)*150;t<=right;t+=150)add(t)
   for(const d of [WIDTH,DEPTH]){
    if(fixed<r&&d<r&&fixed>=d)add(r-Math.sqrt((r-d)**2-(r-fixed)**2))
    else add(d)
   }
   const tangent=Math.max(r,fixed)+extend
   add(tangent)
   add(tangent+WING*(1-Math.max(0,fixed-WIDTH)/(DEPTH-WIDTH)))
   // A transverse edge reaches the plateau earlier inside the taper.
   const wing=fixed-r-across
   if(wing>0&&wing<WING)add(DEPTH-wing/WING*(DEPTH-WIDTH))
  }
  const sign=Math.sign(b[axis]-a[axis])
  let last=out.at(-1),prev=last
  for(const t of [...stations].sort((a,b)=>sign*(a-b)).concat(b[axis])){
   const q=top(alongX?[t,a[1],H]:[a[0],t,H])
   if(Math.abs((q[2]-last[2])*(last[axis]-prev[axis])-(last[2]-prev[2])*(t-last[axis]))>EPS){
    out.push(last)
    prev=last
   }
   last=q
  }
 }
 return out
}

// Each chain follows a constant inset, from the Y approach across the
// circular return to the X approach. Wings close on the far landing.
function apron(c,H){
 const {x,y,sx,sy,r,extendX=0,extendY=0}=c
 const at=(u,v)=>[x+sx*u,y+sy*v,H]
 const row=d=>{
  const mid=Math.max(r,d),wing=WING*(DEPTH-d)/(DEPTH-WIDTH)
  const arc=r>d?circle.map(([u,v])=>at(r-u*(r-d),r-v*(r-d))):[at(d,d)]
  return [at(d,mid+extendY+wing),at(d,mid+extendY),...arc,at(mid+extendX,d),at(mid+extendX+wing,d)]
 }
 const rows=[WIDTH,600,900,1200,1500,DEPTH]
 if(r>WIDTH&&r<DEPTH&&!rows.includes(r))rows.push(r)
 const chains=rows.sort((a,b)=>a-b).map(row)
 const first=chains[0],last=chains.at(-1),middle=chains.slice(1,-1)
 return {
  top:[...first,...middle.map(row=>row.at(-1)),...last.slice().reverse(),...middle.map(row=>row[0]).reverse()],
  rear:[...chains.map(row=>row[0]),...last,...chains.map(row=>row.at(-1)).reverse()],
  joints:middle
 }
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

function fragments(points,panels,corners){
 if(!panels)return [clip(points,corners)]
 const parts=[],line=points.length===2
 for(const [x,y,X,Y] of panels){
  let part=cut(points,line,1,0,-x)
  if(part.length)part=cut(part,line,-1,0,X)
  if(part.length)part=cut(part,line,0,1,-y)
  if(part.length)part=cut(part,line,0,-1,Y)
  if(part.length)parts.push(clip(part,corners))
 }
 return parts
}

function curbs(corners,xHalf,yHalf,panels){
 const runs=[]
 for(const {x,y,sx,sy,r,z=0,lowered=false} of corners){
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
  for(const part of lowered&&panels?fragments(poly,panels,[]):[poly]){
   const trace=kind=>part.filter(p=>Math.abs(p[2]-kind)<EPS)
     .sort((a,b)=>sx*(a[0]-b[0])-sy*(a[1]-b[1])).map(xy)
   runs.push({top:part.map(xy),rim:trace(0),back:trace(1),sx,sy,z,lowered})
  }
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
root.AtlasSideCorners={rotate,local,cut,clip,curbs,level,layout,fragments,height,drape,apron}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasSideCorners
})(globalThis)
