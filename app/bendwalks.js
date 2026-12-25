// A street turns in a curve while the walks outside it are straight. Pave the
// ground between them once walks run along both sides of the bend. Like the
// rounded inside of a corner, this is derived and never stored in a scene.
(function(root){
'use strict'
const EPS=10,WIDTH=300,LEAST=1000,ARC=32,ROW=500,PITCH=750,FAR=1e7
const rotate=(x,y,angle)=>root.AtlasSideCorners.rotate(x,y,angle)
const height=o=>(o.position[2]||0)+(o.options.walkHeightMm??150)

// The outer edge of a bend is a quarter of an ellipse. `sx` and `sy` point from
// its centre to the square corner, `a` and `b` are its reach along x and y.
function bends(roads,joins){
 return roads.filter(road=>!road.u).flatMap(({id,p,dir,h,nodes})=>(joins.get(id)?.arcs||[]).filter(arc=>arc.kind==='bend'&&!arc.shared).map(({mid,cross,r,along,sign})=>{
  const sx=-along*dir,sy=-sign*dir,x=p[0]+mid*dir
  return {x:x-sx*(cross+r),y:p[1]-sy*(h+r),z:p[2],sx,sy,a:2*cross+r,b:2*h+r,
   ids:nodes.find(n=>n.node.kind==='bend'&&Math.abs(n.t-x)<1)?.node.ids||[id]}
 }))
}
// The same bend in the frame of a walk. `from` and `to` are a stretch of the
// curve, which begins above the centre and ends beside it.
function local({x:u,y:v,sx:i,sy:j,a:m,b:n,from,to,line,low,full},{position:[x,y],rotation}){
 const turned=rotation%180,[X,Y]=rotate(u-x,v-y,rotation),[sx,sy]=rotate(i,j,rotation),[a,b]=turned?[n,m]:[m,n]
 return {x:X,y:Y,sx,sy,a,b,...(line?{line:turned?line.map(([u,v])=>[v,u]).reverse():line,low,full}:{}),
  ...(from===undefined?{}:turned?{from:1-to,to:1-from}:{from,to})}
}
// Which walks touch the straight side of the bend square, seen from its corner,
// and how far they follow it without a gap.
function beside(c,v,walks){
 const k=1-v,s=[c.sx,c.sy],size=[c.a,c.b],line=[c.x,c.y][v]+s[v]*size[v],corner=[c.x,c.y][k]+s[k]*size[k]
 const rows=walks.filter(w=>w.z===c.z&&Math.abs((s[v]>0?w.box[v]:w.box[v+2])-line)<=EPS).map(w=>{
  const [p,q]=[w.box[k],w.box[k+2]].map(n=>(corner-n)*s[k])
  return {w,from:Math.max(0,Math.min(p,q)),to:Math.min(size[k],Math.max(p,q))}
 }).filter(r=>r.to-r.from>EPS).sort((a,b)=>a.from-b.from)
 let end=0
 const near=rows.filter(r=>r.from<=end+EPS&&(end=Math.max(end,r.to)))
 return {near,end,corner,v,k,s}
}
function layout(objects,roads,joins,masks,covered){
 const list=bends(roads,joins)
 if(!list.length)return list
 const walks=objects.filter(o=>o.code==='sidewalk.paving'&&!o.options.site&&!o.options.mapAngleDeg&&!covered.has(o.instanceId)&&!masks.get(o.instanceId)?.panels).map(o=>{
  const long=(o.options.lengthMm||3000*(o.options.repeat||1))/2,wide=(o.options.walkWidthMm||3000)/2
  const [w,h]=o.rotation%180?[wide,long]:[long,wide],[x,y,z]=o.position
  return {o,z,box:[x-w,y-h,x+w,y+h],height:o.options.walkHeightMm??150}
 })
 for(const c of list){
  c.walks=walks.filter(w=>w.z===c.z)
  const sides=[beside(c,1,walks),beside(c,0,walks)],all=sides.flatMap(side=>side.near)
  if(sides.some(side=>side.end<LEAST)||all.some(r=>r.w.height!==all[0].w.height))continue
  const mask=o=>{
   if(!masks.has(o.instanceId))masks.set(o.instanceId,{shared:[]})
   return masks.get(o.instanceId)
  }
  // The straight kerb gives way to the round one.
  for(const {near,end,corner,v,k,s} of sides)for(const {w:{o,box}} of near){
   const m=mask(o),[dx,dy]=rotate(k,v,o.rotation),[tx,ty]=rotate(v,k,o.rotation),dir=tx||ty
   const ends=[corner,corner-s[k]*end],lo=Math.max(box[k],Math.min(...ends)),hi=Math.min(box[k+2],Math.max(...ends)),mid=o.position[k]
   m.shared.push({axis:dx?'x':'y',sign:-s[v]*(dx||dy),from:dir>0?lo-mid:mid-hi,to:dir>0?hi-mid:mid-lo,draw:true,bend:true})
   ;(m.rims??=[]).push(local(c,o))
  }
  // One walk paints the ground in between and answers for clicks on it.
  const {o}=sides[0].near[0].w,[X,Y]=[sides[0].end,sides[1].end],m=mask(o)
  ;(m.fills??=[]).push({...local(c,o),reach:o.rotation%180?[Y,X]:[X,Y]})
  c.paved={reach:[X,Y],height:all[0].w.height}
 }
 return list
}
// The kerb now runs along the curve. Nothing can be lowered where it was.
function trim(contacts,masks){
 for(const [id,{shared}] of masks)lift(contacts,id,shared.filter(edge=>edge.bend))
}
function lift(contacts,id,gone){
 if(!gone.length||!contacts.has(id))return
 contacts.set(id,gone.reduce((rows,cut)=>rows.flatMap(c=>c.axis!==cut.axis||c.sign!==cut.sign||c.to<=cut.from||c.from>=cut.to?[c]:
  [{...c,to:cut.from},{...c,from:cut.to}].filter(part=>part.to-part.from>EPS)),contacts.get(id)))
}

// A curve can also be a `line` of points, counted from the centre: always further
// away along x and never further along y. The sidewalk of a roundabout ends in one.
// Here is how far out it runs along one axis at a distance along the other. Where it
// runs straight along an axis for a while, the ground begins at the near end of that.
function across(line,n,i=0){
 const list=i?line.slice().reverse():line,k=list.findLastIndex(p=>p[i]<=n+1e-6),p=list[k],q=list[k+1]
 return !p?FAR:q?p[1-i]+(q[1-i]-p[1-i])*Math.max(0,n-p[i])/(q[i]-p[i]):p[1-i]
}
// The same place as a share of the line, from 0 to 1: the `last` one of several.
function share(line,n,i=0,last=false){
 const steps=line.length-1,s=i?-1:1
 if(last){
  const k=line.findLastIndex(p=>s*p[i]<=s*n+1e-6)
  return k<0?0:k===steps?1:(k+Math.max(0,n-line[k][i],line[k][i]-n)/Math.abs(line[k+1][i]-line[k][i]))/steps
 }
 const k=line.findIndex(p=>s*p[i]>=s*n-1e-6)
 return k<0?1:k?(k-Math.abs(line[k][i]-n)/Math.abs(line[k][i]-line[k-1][i]))/steps:0
}
// The curve in the same straight steps in which the street is drawn.
function arc({x,y,sx,sy,a,b,line,from=0,to=1},out=0){
 const STEPS=line?line.length-1:ARC
 const at=i=>{
  if(line){
   const [p,q]=line[Math.max(0,i-1)],[r,s]=line[Math.min(STEPS,i+1)],n=Math.hypot(r-p,q-s)
   return [x+sx*(line[i][0]+out*(q-s)/n),y+sy*(line[i][1]+out*(r-p)/n)]
  }
  const t=i*Math.PI/2/STEPS,u=Math.sin(t),v=Math.cos(t),n=Math.hypot(u/a,v/b)
  return [x+sx*(a*u+out*u/a/n),y+sy*(b*v+out*v/b/n)]
 }
 const stops=[from*STEPS,to*STEPS],points=[]
 for(let i=Math.floor(stops[0])+1;i<stops[1]-1e-6;i++)points.push(at(i))
 const end=n=>{const i=Math.floor(n),k=n-i;return k<1e-6?at(i):at(i).map((p,j)=>p+(at(i+1)[j]-p)*k)}
 return [end(stops[0]),...points,end(stops[1])]
}
// The rectangle of a fill: from the square corner as far as the walks go.
function box({x,y,sx,sy,a,b,reach}){
 const u=x+sx*a,v=y+sy*b,U=u-sx*reach[0],V=v-sy*reach[1]
 return [Math.min(u,U),Math.min(v,V),Math.max(u,U),Math.max(v,V)]
}
const clipped=(points,area)=>root.AtlasSideCorners.fragments(points,[area],[])[0]||[]
const area=c=>clipped([[c.x+c.sx*c.a,c.y+c.sy*c.b],...arc(c)],box(c))
// Bricks as on the walks, up to the curve.
function joints({x,y,sx,sy,a,b,reach}){
 const lines=[],at=(i,j)=>[x+sx*(a-i),y+sy*(b-j)]
 // How deep the ground is, measured from the corner along one of its sides.
 const deep=(n,size,other)=>other*(1-Math.sqrt(Math.max(0,1-(1-n/size)**2)))
 for(let j=0;j<reach[1];j+=ROW){
  const long=Math.min(reach[0],deep(j,b,a))
  if(j&&long>EPS)lines.push([at(0,j),at(long,j)])
  for(let i=j/ROW%2?PITCH/2:PITCH;i<reach[0];i+=PITCH){
   const end=Math.min(j+ROW,reach[1],deep(i,a,b))
   if(end-j>EPS)lines.push([at(i,j),at(i,end)])
  }
 }
 return lines
}
// Round kerb pieces: the one along the fill, and what reaches into each walk.
function curbs({rims=[],fills=[]},w,h){
 return [...rims.map(c=>[c,[-w,-h,w,h]]),...fills.map(c=>[c,box(c)])].flatMap(([c,area])=>{
  const strip=arc(c).map(p=>[...p,0]).concat(arc(c,WIDTH).reverse().map(p=>[...p,1])),part=clipped(strip,area)
  if(part.length<3)return []
  const trace=kind=>part.filter(p=>Math.abs(p[2]-kind)<1e-6).sort((a,b)=>c.sx*(a[0]-b[0])-c.sy*(a[1]-b[1])).map(([x,y])=>[x,y])
  return [{top:part.map(([x,y])=>[x,y]),rim:trace(0),back:trace(1),sx:c.sx,sy:c.sy,z:c.low||0,lowered:false}]
 })
}
// A lot runs on below the streets and shows again outside the curve of a bend. Cut
// at the middle of the curve that ground is a plain rectangle in the corner and one
// on either side of it, each with half of the curve.
function plots({x,y,sx,sy,a,b}){
 const u=Math.ceil(a*Math.SQRT1_2),v=Math.ceil(b*Math.SQRT1_2)
 return [[u,v,a,b],[0,v,u,b],[u,0,a,v]].map(([l,t,r,d])=>
  [x+Math.min(sx*l,sx*r),y+Math.min(sy*t,sy*d),x+Math.max(sx*l,sx*r),y+Math.max(sy*t,sy*d)])
}
// The stretch of the curve that runs through a rectangle. It is null where the
// rectangle is all street, and has no length where it is all ground.
function stretch([l,t,r,d],{x,y,sx,sy,a,b,line}){
 const [u,U]=sx>0?[l-x,r-x]:[x-r,x-l],[v,V]=sy>0?[t-y,d-y]:[y-d,y-t],turn=n=>Math.asin(Math.max(0,Math.min(1,n)))*2/Math.PI
 if(line){
  if(V<across(line,U)+1)return null
  if(v>across(line,Math.max(0,u))-1)return {from:0,to:0}
  return {from:Math.max(share(line,u,0,true),share(line,V,1,true)),to:Math.min(share(line,U),share(line,v,1))}
 }
 if(Math.hypot(U/a,V/b)<1.0001)return null
 if(Math.hypot(Math.max(0,u)/a,Math.max(0,v)/b)>1-1e-4)return {from:0,to:0}
 return {from:Math.max(turn(u/a),1-turn(V/b)),to:Math.min(turn(U/a),1-turn(v/b))}
}
// What a level rectangle, an upright one or a line along the plan has outside the curve.
function clip(points,c){
 const {cut,fragments}=root.AtlasSideCorners,{x,y,sx,sy,a,b,line}=c
 const along=[0,1].find(i=>points.every(p=>Math.abs(p[1-i]-points[0][1-i])<.01))
 if(along!==undefined){
  const [p]=points,[s,at,size,n]=along?[sy,y,b,(p[0]-x)*sx/a]:[sx,x,a,(p[1]-y)*sy/b]
  const reach=line?across(line,along?n*a:n*b,1-along):size*Math.sqrt(1-Math.max(0,Math.min(1,n))**2)
  return cut(points,points.length===2,along?0:s,along?s:0,-s*at-reach)
 }
 const far=2*(a+b),z=points[0].slice(2),range=[0,1].flatMap(i=>[Math.min(...points.map(p=>p[i])),Math.max(...points.map(p=>p[i]))])
 const [u,v]=line?[line[0][0],line.at(-1)[1]]:[0,0]
 const out=arc({...c,from:0,to:1}).concat([[x+sx*far,y+sy*v],[x+sx*far,y+sy*far],[x+sx*u,y+sy*far]]).map(p=>[...p,...z])
 return fragments(out,[[range[0],range[2],range[1],range[3]]],[])[0]||[]
}
const band=c=>arc(c).concat(arc(c,WIDTH).reverse())
// What lies within the width of a kerb of a rectangle, found in squares of 12 m.
function nearby(items){
 const cells=new Map(),each=([l,t,r,b],visit)=>{
  for(let i=Math.floor((l-WIDTH)/12e3);i<=Math.floor((r+WIDTH)/12e3);i++)for(let j=Math.floor((t-WIDTH)/12e3);j<=Math.floor((b+WIDTH)/12e3);j++)visit(i*1e5+j)
 }
 for(const item of items)each(item.box,key=>cells.has(key)?cells.get(key).push(item):cells.set(key,[item]))
 return a=>{
  const found=new Set()
  each(a,key=>{for(const item of cells.get(key)||[]){
   const {box:b}=item
   if(a[0]<=b[2]+WIDTH&&b[0]<=a[2]+WIDTH&&a[1]<=b[3]+WIDTH&&b[1]<=a[3]+WIDTH)found.add(item)
  }})
  return found
 }
}
// The kerb of a curve is wide enough to reach from its own piece into the next ones.
function edge(pieces){
 const bent=pieces.filter(p=>p.bend),near=bent.length?nearby(pieces):null
 for(const w of bent){
  const strip=band(w.bend)
  for(const p of near(w.box))if(height(p)===height(w)&&clipped(strip,p.box).length>2)(p.mask.rims??=[]).push(local(w.bend,p))
 }
}
// Where the ground of a lot follows a bend, its neighbours no longer lie at the
// street. Their straight kerb goes, and the round one begins in them.
function border(plots,walks,masks,contacts){
 const pieces=[...plots.values()].flat(),ground=pieces.filter(p=>p.turn)
 if(!ground.length)return
 edge(pieces)
 const near=nearby(ground)
 for(const {o,box} of walks.concat(pieces.map(o=>({o,box:o.box})))){
  const gone=[]
  for(const w of near(box))if(w!==o&&height(w)>=height(o)&&Math.abs((w.position[2]||0)-(o.position[2]||0))<=EPS)for(const n of [0,1,2,3]){
   const v=n%2,k=1-v,lo=Math.max(box[k],w.box[k]),hi=Math.min(box[k+2],w.box[k+2]),mid=o.position[k]
   if(Math.abs(box[n]-w.box[(n+2)%4])>EPS||hi-lo<=EPS)continue
   const [dx,dy]=rotate(k,v,o.rotation),[tx,ty]=rotate(v,k,o.rotation),dir=tx||ty
   gone.push({axis:dx?'x':'y',sign:(n<2?-1:1)*(dx||dy),from:dir>0?lo-mid:mid-hi,to:dir>0?hi-mid:mid-lo})
   if(!w.bend||o.box||height(w)!==height(o)||clipped(band(w.bend),box).length<3)continue
   if(!masks.has(o.instanceId))masks.set(o.instanceId,{shared:[]})
   ;(masks.get(o.instanceId).rims??=[]).push(local(w.bend,o))
  }
  lift(contacts,o.instanceId,gone)
 }
}
// What lies at this point of the outside: null means the street or beyond.
function level([x,y],fills){
 for(const c of fills){
  const [l,t,r,b]=box(c)
  if(x<l||x>r||y<t||y>b)continue
  const u=(x-c.x)/c.a,v=(y-c.y)/c.b,q=Math.hypot(u,v)
  if(q>=1)return (q-1)*Math.min(c.a,c.b)<WIDTH?'curb':'walk'
 }
 return null
}
// Outside the curve but inside the square of a bend, in plan coordinates.
const outside=([x,y],list=[])=>list.some(c=>{
 const u=(x-c.x)*c.sx/c.a,v=(y-c.y)*c.sy/c.b
 return u>=0&&v>=0&&u<=1&&v<=1&&(c.line?v*c.b>=across(c.line,u*c.a):Math.hypot(u,v)>=1)
})
root.AtlasBendWalks={across,layout,trim,area,joints,curbs,level,outside,arc,local,beside,box,plots,stretch,clip,edge,border,LEAST}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasBendWalks
})(globalThis)
