// Markings for imported streets, in the same local mm as their asphalt.
// The parent applies one camera transform to both pavement and paint.
globalThis.AtlasMapMarkings=(()=>{
'use strict'
const distance=([x,y],[u,v])=>Math.hypot(u-x,v-y)
const same=(a,b)=>distance(a,b)<1e-5
const coords=([x,y])=>Math.round(x)+' '+Math.round(y)

// A junction can cover several short segments near a bend. Merge exclusions
// along the entire path before calculating the offsets of the open runs.
function runs(points,cuts,crossings,missing){
 const at=[0]
 for(let i=1;i<points.length;i++)at.push(at[i-1]+distance(points[i-1],points[i]))
 const length=at.at(-1),closed=same(points[0],points.at(-1)),gaps=[]
 for(const [i,{before=0,after=0}] of cuts||[]){
  if(at[i]==null||before+after<=0)continue
  const a=at[i]-before,b=at[i]+after
  gaps.push([a,b])
  if(closed&&a<0)gaps.push([length+a,length])
  if(closed&&b>length)gaps.push([0,b-length])
 }
 // Interrupt paint only, preserving the actual carriageway and pavement.
 for(const {at,widthMm,assembly} of crossings||[]){
  const h=widthMm/2+(assembly?1100:160)
  gaps.push([Math.max(0,at*length-h),Math.min(length,at*length+h)])
 }
 // A sidewalk leaves out the stretch in front of a house at the kerb.
 for(const [a,b] of missing||[])gaps.push([a*length,b*length])
 if(!gaps.length)return {length,paths:[points]}
 const paths=[]
 let start=0,i=1
 function point(d){
  const [x,y]=points[i-1],[u,v]=points[i]
  const t=(d-at[i-1])/(at[i]-at[i-1])
  return [x+(u-x)*t,y+(v-y)*t]
 }
 gaps.sort((a,b)=>a[0]-b[0])
 gaps.push([length,length])
 for(const [end,until] of gaps){
  if(end>start){
   while(at[i]<=start)i++
   const path=[point(start)]
   while(at[i]<end)path.push(points[i++])
   path.push(point(end))
   paths.push(path)
  }
  start=Math.max(start,until)
 }
 if(closed&&paths.length>1&&same(paths[0][0],paths.at(-1).at(-1))){
  paths[0]=paths.pop().slice(0,-1).concat(paths[0])
 }
 return {length,paths}
}

function segments(points){
 const list=[]
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],length=distance(a,b)
  if(length>1e-5)list.push({a,b,length,x:(b[0]-a[0])/length,y:(b[1]-a[1])/length})
 }
 return {list,closed:same(points[0],points.at(-1))}
}
// The outside of a turn is a circular arc, like the asphalt's round join.
// On the inside, trim each tangent to its intersection with the next one.
// Skip inverted pieces at hairpins instead of painting a spike off the road.
function offset({list,closed},side,drape){
 const joins=[]
 for(let i=0;i<list.length;i++){
  const a=list[i],b=list[i+1]||(closed?list[0]:null)
  if(!b)break
  const cross=a.x*b.y-a.y*b.x,dot=a.x*b.x+a.y*b.y
  const trim=dot<-.999999?Infinity:Math.max(0,side*cross/(1+dot))
  const arc=side*cross<-.001?'A'+Math.abs(side)+' '+Math.abs(side)+' 0 0 '+Number(cross>0)+' ':''
  joins.push({trim,arc})
 }
 let path='',connected=false,first
 for(const [i,s] of list.entries()){
  const prior=i?joins[i-1]:closed?joins.at(-1):null
  const start=prior?.trim||0,end=joins[i]?.trim||0
  if(start+end>=s.length){connected=false;continue}
  const shift=([x,y],t)=>[x-side*s.y+t*s.x,y+side*s.x+t*s.y]
  const p=shift(s.a,start),q=shift(s.b,-end)
  const a=coords(drape?drape(p):p),b=coords(drape?drape(q):q)
  if(!i)first=a
  if(!connected)path+='M'+a
  else if(prior.arc)path+=prior.arc+a
  path+='L'+(drape?drape.line(p,q).slice(1).map(coords).join('L'):b)
  connected=true
 }
 if(closed&&connected&&first&&joins.at(-1).arc)path+=joins.at(-1).arc+first
 return path
}

function edge(shape,sign){
 const mode=shape.edgeLines??(shape.widthMm<6000?'none':'both')
 return mode==='both'||mode===(sign<0?'left':'right')
}
function draw(shape,cuts,palette,edges,drape){
 const {widthMm,points}=shape
 if(shape.kind!=='road'||points.length<2)return ''
 const centers=shape.centerLine??(widthMm>=6000)
 if(!centers&&!edge(shape,1)&&!edge(shape,-1))return ''
 const {paths,length}=runs(points,cuts,shape.crossings)
 if(!paths.length&&!edges)return ''
 const curves=paths.map(segments)
 const half=widthMm/2,lanes=globalThis.AtlasStriping.lanes(half)
 const {stripe,yellow=stripe,inside,I}=palette
 const detail=Math.round(I*(yellow===stripe ? .55 : .25))
 let html=''
 function paint(kind,side,width,color,dashed=false,lines=curves){
  const d=lines.map(curve=>offset(curve,side,drape)).join('')
  if(!d)return
  const path='<path d="'+d+'" fill="none" stroke-linecap="butt" stroke-linejoin="round"'+
   (dashed?' stroke-dasharray="3000 5000"':'')
  if(inside&&detail)html+=path+' stroke="'+inside+'" stroke-width="'+(width+detail)+'"/>'
  html+=path+' stroke="'+color+'" stroke-width="'+width+'" data-map-mark="'+kind+'"/>'
 }
 for(const sign of [-1,1]){
  if(centers)paint('center-line',sign*93,94,yellow)
  // At a tee the unbroken bank has no cuts. The other bank stops
  // exactly where the curved stripe becomes tangent to its edge.
  if(edge(shape,sign)){
   const bank=edges?runs(points,edges[sign],shape.crossings).paths.map(segments):curves
   paint(sign<0?'edge-left':'edge-right',sign*(half-300),90,stripe,false,bank)
  }
  // Native SVG dashes keep the markup proportional to the point count.
  if(centers&&palette.dashes!==false&&length<1e8)for(let i=1;i<lanes;i++)
   paint('lane-divider',sign*i*half/lanes,110,stripe,true)
 }
 return html
}
// Each half of the return inherits its own street's bank, including
// the direction of the way in the source data and its local ink.
function returns(corners,shapes,palette,drape){
 const paths=new Map()
 for(const {arc,center:[x,y],r,ids,sides} of corners){
  const colors=ids.map((i,j)=>{
   const p=typeof palette==='function'?palette(i):palette
   return edge(shapes[i],sides[j])?p.stripe:null
  })
  if(!colors[0]&&!colors[1])continue
  const points=arc.map(([u,v])=>{
   const p=[u+(u-x)*300/r,v+(v-y)*300/r]
   return coords(drape?drape(p):p)
  })
  function paint(c,ps){
   if(c)paths.set(c,(paths.get(c)||'')+'M'+ps.join('L'))
  }
  if(colors[0]===colors[1])paint(colors[0],points)
  else{
   const half=Math.floor(points.length/2)
   paint(colors[0],points.slice(0,half+1))
   paint(colors[1],points.slice(half))
  }
 }
 let html=''
 for(const [c,d] of paths)
  html+='<path d="'+d+'" stroke="'+c+'" stroke-width="90" pointer-events="none" data-map-mark="edge-curve"/>'
 return html
}
return {draw,returns,runs,segments,offset}
})()
