// Crosswalk paint for a four-arm intersection formed by two editable roads.
// All distances and stripe vertices remain in the road plane, in mm.
(function(root){
'use strict'
const R=root.Recipes,S=root.AtlasStriping
const half=o=>(o.options.roadWidthMm??7200)/2
const at=(n,axis)=>axis?n.y:n.x
const width=3000,pad=160
function arms(objects,node,nodes=[]){
 if(node.kind!=='cross')return []
 const roads=node.ids.map(id=>objects.find(o=>o.instanceId===id))
 if(roads.some(o=>!o))return []
 const result=[]
 for(const axis of [0,1]){
  const other=1-axis,mid=at(node,axis),{low,high}=node.streets[axis]
  const tangent=half(roads[other])+node.radius
  for(const sign of [-1,1]){
   // Two neighbours share the space between their curve tangents. Do
   // not assign the same strip of road to both sets of crossings.
   let room=sign>0?high-mid:mid-low
   for(const next of nodes){
    if(next.streets[axis]!==node.streets[axis])continue
    const distance=sign*(at(next,axis)-mid)
    if(distance<=0)continue
    const crossing=objects.find(o=>o.instanceId===next.ids[other])
    if(crossing)room=Math.min(room,(distance-half(crossing)-next.radius+tangent)/2)
   }
   const lo=tangent+300,hi=Math.min(lo+width,room-pad)
   if(hi-lo<1800)continue
   const occupied=objects.some(o=>{
    if(o.code!==R.crossing&&o.code!=='crossing.zebra')return false
    if((o.rotation%180?1:0)!==axis||Math.abs(o.position[2]-node.z)>10||
      Math.abs(o.position[other]-at(node,other))>10)return false
    const d=sign*(o.position[axis]-mid),w=(o.options.widthMm||width)/2
    return d>0&&d-w<=tangent+6000&&(d<=room||d-w<=hi)
   })
   if(!occupied)result.push({axis,sign,lo,hi})
  }
 }
 return result
}

// The road renderer consumes intervals in each road's signed local frame.
// Clear the approach through the far stripe and keep the surface continuous.
function cutPaint(roads,byId,node,walks){
 for(const axis of [0,1]){
  const cross=node.streets[1-axis]
  for(const road of roads)if(node.streets[axis].parts.some(o=>o.id===road.id)){
   const join=byId.get(road.id),mid=(at(node,axis)-road.p[axis])*road.dir,tangent=cross.h+node.radius
   const end=sign=>{
    const walk=walks.find(a=>a.axis===axis&&a.sign===sign)
    return walk?walk.hi+pad:tangent
   }
   join.centers.push({from:mid-end(-road.dir),to:mid+end(road.dir)})
   for(const a of walks)if(a.axis===axis){
    const s=a.sign*road.dir
    const from=mid+s*(tangent-1),to=mid+s*(a.hi+pad)
    for(const sign of [-1,1])join.edges.push({from:Math.min(from,to),to:Math.max(from,to),sign})
   }
   for(const arc of join.arcs)if(arc.mid===mid)arc.scramble=true
  }
 }
}

// Each diagonal joins opposite curb bisectors. Keeping the short sides
// parallel to the tangent puts every point on the asphalt, even if the
// carriageway widths differ. Taper the last stripe at very sharp corners. A
// house can make one corner less round than the others.
function diagonals(node,hx,hy,corners){
 const bars=[]
 for(const sx of [-1,1])for(const sy of [-1,1]){
  const r=corners.find(c=>c.sx===sx&&c.sy===sy)?.r||0
  const x=S.entry(hx,r,'round'),y=S.entry(hy,r,'round')
  const length=Math.hypot(x,y),edge=S.diagonalWidth(width)/2*length/(x+y)
  const start=edge/Math.min(x,y),count=Math.max(1,Math.round((1-start)*length/800))
  const point=(t,sign)=>{
   const d=sign>0?Math.min(edge,hy+r-y*t):-Math.min(edge,hx+r-x*t)
   return [node.x+sx*(x*t-d),node.y+sy*(y*t+d),node.z]
  }
  for(let j=0;j<count;j++){
   const a=start+(j+.25)*(1-start)/count,b=start+(j+.75)*(1-start)/count
   bars.push([point(a,-1),point(b,-1),point(b,1),point(a,1)])
  }
 }
 return bars
}

function straight(node,walk,h){
 const {axis,sign,lo,hi}=walk
 const count=Math.max(3,Math.round(2*h/800)),step=(2*h-400)/(count-.5)
 const point=(station,across)=>axis?[node.x+across,node.y+sign*station,node.z]:
   [node.x+sign*station,node.y+across,node.z]
 const points=[]
 for(let i=0;i<count;i++){
  const a=-h+200+i*step,b=a+step/2
  points.push([point(lo,a),point(hi,a),point(hi,b),point(lo,b)])
 }
 return {...walk,points,center:point((lo+hi)/2,0),depth:2*h}
}
function plan(objects,layout){
 const nodes=layout?.network?.nodes||[],list=[]
 for(const n of nodes){
  if(!n.scramble||n.kind!=='cross')continue
  const roads=n.ids.map(id=>objects.find(o=>o.instanceId===id))
  if(roads.some(o=>!o))continue
  const walks=n.scrambleArms??arms(objects,n,nodes)
  list.push({instanceId:n.ids.join('/')+'/scramble',owner:n.ids[0],ids:n.ids,position:[n.x,n.y,n.z],
   diagonals:diagonals(n,half(roads[1]),half(roads[0]),layout.network.corners.filter(c=>c.ids===n.ids)),
   arms:walks.map(a=>straight(n,a,half(roads[a.axis])))})
 }
 return list
}
function draw(overlay,project,view,style,ink){
 const {instanceId,owner,position,diagonals,arms}=overlay
 const [x,y]=project(position,view),stroke=ink.outerWidth*.77
 let l=Infinity,r=-Infinity,t=Infinity,b=-Infinity
 const point=p=>{
  const [u,v]=project(p,view)
  l=Math.min(l,u);r=Math.max(r,u);t=Math.min(t,v);b=Math.max(b,v)
  return +u.toFixed(2)+' '+ +v.toFixed(2)
 }
 const stripe=(points,kind)=>'<polygon data-ground="'+kind+'" points="'+points.map(point).join(' ')+'"/>'
 const html='<g data-ground="scramble" stroke-linejoin="round" stroke="'+ink.outerStroke+
  '" stroke-width="'+stroke+'" fill="'+(ink.fill||style.laneMarking)+'">'+
  diagonals.map(p=>stripe(p,'diagonal')).join('')+
  arms.flatMap(a=>a.points.map(p=>stripe(p,'zebra'))).join('')+'</g>'
 const checks=arms.map(a=>({code:'crossing.zebra',position:a.center,rotation:90*a.axis,
  options:{widthMm:a.hi-a.lo,depthMm:a.depth}}))
 return {instanceId,owner,position,code:R.crossing,generated:true,mesh:true,members:['crossing.zebra'],checks,
  options:{},rotation:0,ground:1.9,depth:y+position[2],x,y,html,
  box:[l-stroke,t-stroke,r-l+2*stroke,b-t+2*stroke],trans:'translate(0 0)'}
}
root.AtlasScramble={arms,cutPaint,plan,draw}
})(globalThis)
