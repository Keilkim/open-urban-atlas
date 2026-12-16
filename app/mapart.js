// Original map geometry is in millimetres. Only the camera turns in 90°
// increments. Both the crop preview and the editor use these same SVG paths.
globalThis.AtlasMapArt=(()=>{
'use strict'
const iso=.8660254,n=Math.round
const length=([x,y],[a,b])=>Math.hypot(x-a,y-b)
const pt=([x,y])=>n(x)+' '+n(y)
const path=points=>'M'+points.map(pt).join(' ')
const poly=points=>path(points)+'Z'
const lift=([x,y],z)=>[x,y-z]
const mix=([x,y],[a,b],t)=>[x+(a-x)*t,y+(b-y)*t]
const next=(a,i)=>a[(i+1)%a.length]
const isClockwise=ring=>ring.reduce((v,[x,y],i)=>{
 const [a,b]=next(ring,i)
 return v+x*b-y*a
},0)>0
const hex=(value,fallback)=>typeof value==='string'&&/^#[a-f0-9]{6}$/i.test(value)?value:fallback
const blend=(a,b,t)=>'#'+[1,3,5].map(i=>n(parseInt(a.slice(i,i+2),16)*(1-t)+
 parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,'0')).join('')
function storey(style){
 return style==='retail'?[3900,3600]:style==='office'?[4500,3650]:
  style==='villa'?[3100,3100]:[2950,2950]
}
function height(shape){
 if(shape.kind==='road')return 0
 const [base,step]=storey(shape.style)
 return base+step*(shape.floors-1)
}
function palette(style,ink){
 const fill=hex(ink.fill,null)
 const paint=(k,fallback)=>fill||hex(style[k],fallback)
 const inside=hex(style.innerStroke,'#303941'),outside=hex(style.outerStroke,'#171e25')
 const width=(w,d)=>Number.isFinite(w)?Math.max(0,Math.min(100,w)):d
 const I=width(ink.innerWidth,32),O=width(ink.outerWidth,46)
 const wall=paint('buildingFill','#d6e2f1'),roof=paint('roofFill','#acc0dd')
 const glass=paint('glassFill','#eaf1f9'),window=paint('windowFill','#ffffff')
 const road=paint('roadFill','#e6e5e3'),stripe=paint('laneMarking','#ffffff')
 const mono=ink.mode==='mono'||wall===roof&&roof===window
 const tint=(a,b,f)=>fill||mono?a:blend(a,b,f)
 const shade=t=>tint(wall,inside,t)
 const accent=tint(roof,inside,.44)
 function draw(d,color='none',weight=1,outer=false,extra=''){
  const w=n(weight*(outer?O:I))
  if(!d||(!w&&color==='none'))return ''
  return '<path d="'+d+'" fill="'+color+'"'+(w?' stroke="'+(outer?outside:inside)+
   '" stroke-width="'+w+'" data-stroke="'+(outer?'outerStroke':'innerStroke')+'"':'')+extra+'/>'
 }
 const yellow=ink.mode==='original'&&!fill?'#ffc555':stripe
 return {draw,shade,tint,wall,roof,glass,window,road,stripe,yellow,accent,inside,outside,I,O}
}

// In a concave footprint more than one wall may occupy the same column
// of the image. Compare depth on a shared ray, not at unrelated midpoints.
function facades(ring,base){
 const clockwise=isClockwise(ring)
 const out=[]
 for(let i=0;i<ring.length;i++){
  const j=(i+1)%ring.length
  const [a,b]=clockwise?[base[j],base[i]]:[base[i],base[j]]
  if(b[0]-a[0]>.1)out.push({a,b,span:length(ring[i],ring[j]),i})
 }
 const depth=(e,x)=>e.a[1]+(x-e.a[0])*(e.b[1]-e.a[1])/(e.b[0]-e.a[0])
 const order=[]
 while(out.length){
  const i=out.findIndex(e=>!out.some(f=>{
   if(e===f)return false
   const l=Math.max(e.a[0],f.a[0]),r=Math.min(e.b[0],f.b[0])
   return l<r&&depth(e,(l+r)/2)>depth(f,(l+r)/2)
  }))
  order.push(out.splice(i,1)[0])
 }
 return order
}
// Pick one street-facing entrance in plan coordinates. Turning the camera
// must not relocate the door or create doors on the other walls.
function entrance(ring,[x,y],streets){
 let best=Infinity,u=0,v=0
 for(const [a,b,dx,dy,den] of streets){
  const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/den))
  const rx=a+dx*t-x,ry=b+dy*t-y,d=rx*rx+ry*ry
  if(d<best){best=d;u=rx;v=ry}
 }
 let largest=-Infinity,front=0
 const norm=Math.max(1,Math.hypot(u,v))*(isClockwise(ring)?1:-1)
 for(const [i,a] of ring.entries()){
  const b=next(ring,i),span=length(a,b)
  const facing=((b[1]-a[1])*u-(b[0]-a[0])*v)/(norm*span)
  const score=facing+Math.min(.54,span/22000)
  if(span>2550&&score>largest){largest=score;front=i}
 }
 return front
}
function facade(shape,side,p,limit,front){
 const {a,b,span,i}=side,{draw,shade,window,glass,roof,accent}=p
 const {style,floors}=shape,top=height(shape),[ground,step]=storey(style)
 const dx=(b[0]-a[0])/span,dy=(b[1]-a[1])/span
 const at=(u,z)=>[a[0]+dx*u,a[1]+dy*u-z]
 const line=(u,z,w,h=0)=>'M'+pt(at(u,z))+'l'+pt([dx*w,dy*w-h])
 const rect=(u,z,w,h)=>line(u,z,w)+'v-'+n(h)+'l'+pt([-dx*w,-dy*w])+'Z'
 const face=shade(dy>0?.125:dy<-.25?.015:.055)
 let html=draw(poly([a,b,lift(b,top),lift(a,top)]),face,1,true)
 if(dx<.09||span<1550)return html
 const shop=style==='retail',office=style==='office',apartment=style==='apartment'
 const count=Math.min(14,Math.max(1,n(span/(office?2350:shop?3500:3100))))
 const columns=Math.min(count,Math.max(1,Math.floor(limit/floors))),bay=span/columns
 const rooms=['','','','','']
 let frames='',bands='',sills='',door=''
 // Bound work even for imported kilometre-long walls. Keep the massing
 // and all corners when a very large area exceeds the window budget.
 if(limit<floors)return html+draw(rect(span*.12,top*.15,span*.76,top*.73),glass,.7)
 for(let k=0;k<floors;k++){
  const z=k?ground+(k-1)*step:0,h=k?step:ground
  const storefront=!k&&shop
  if(k)bands+=line(0,z,span)
  for(let j=0;j<columns;j++){
   const entry=!k&&i===front&&j===Math.floor(columns/2)&&span>2550
   const w=entry&&!shop&&!office?Math.min(2100,bay*.64):bay*(office?.91:storefront?.9:apartment?.79:.59)
   const u=bay*(j+.5)-w/2
   const sill=z+(entry?40:storefront?220:office||apartment?440:820)
   const paneHeight=z+h*(storefront?.68:office?.91:.79)-sill
   const circuit=entry||storefront?4:(3*j+7*k+i)%4
   rooms[circuit]+=rect(u,sill,w,paneHeight)
   if(!office&&w>1150)frames+=line(u+w/2,sill,0,paneHeight)
   if(entry||storefront)frames+=line(u,sill+paneHeight*.78,w)
   else if(!office){
    sills+=rect(u-70,sill-110,w+140,110)
    if(apartment)frames+=line(u,sill+580,w)+line(u,sill+720,w)
   }
   if(entry){
    door+=rect(u-90,sill+paneHeight,w+180,145)
    frames+=line(u+w*.5-95,850,0,440)+line(u+w*.5+95,850,0,440)
   }
  }
 }
 html+=draw(bands,'none',.62)
 rooms.forEach((d,k)=>{
  if(d)html+=draw(d,'var(--room'+k+','+(k===4?glass:window)+')',.8,false,' data-room="'+k+'"')
 })
 html+=draw(sills,roof,.58)+draw(frames,'none',.57)
 html+=draw(door,accent,.7,false,' data-part="entry"')
 if(shop){
  html+=draw(rect(0,ground*.7,span,ground*.224),accent,.8,false,' data-part="storefront"')
  let trim=''
  for(let j=0;j<columns;j++)trim+=rect((j+.25)*bay,ground*.78,bay*.5,170)
  html+=draw(trim,window,.55)
 }
 return html+draw(rect(0,top-235,span,235),roof,.77)
}

// A gable requires two opposite, nearly parallel eaves. Keep irregular
// and concave roofs flat so no extra area projects beyond their footprint.
function gable(ring,base,top,p){
 if(ring.length!==4)return ''
 const sides=ring.map((a,i)=>length(a,next(ring,i)))
 if(sides.some((w,i)=>w<2500||Math.abs(w-sides[(i+2)%4])>w*.15))return ''
 for(let i=0;i<4;i++){
  const a=ring[i],b=next(ring,i),c=next(ring,i+1)
  if(Math.abs((a[0]-b[0])*(c[0]-b[0])+(a[1]-b[1])*(c[1]-b[1]))>sides[i]*sides[(i+1)%4]*.2)return ''
 }
 const r=sides[0]<sides[1]?0:1
 const [a,b,c,d]=base.map((_,i)=>lift(base[(i+r)%4],top))
 const rise=Math.min(1600,sides[r]*.21)
 const u=lift(mix(a,b,.5),rise),v=lift(mix(c,d,.5),rise)
 let html=p.draw(poly([a,b,u])+poly([c,d,v]),p.wall,.8)
 for(const [l,m] of [[a,d],[b,c]]){
  const fill=p.tint(p.roof,l[1]>u[1]+rise?p.outside:p.window,.14)
  html+=p.draw(poly([l,m,v,u]),fill,1,true,' data-part="roof"')
  html+=p.draw([.25,.5,.75].map(t=>path([mix(l,u,t),mix(m,v,t)])).join(''),'none',.55)
 }
 return html
}

// A clearance circle around the centroid keeps rooftop equipment inside
// a concave plan. Skip it if the centroid falls outside, or near a wall.
function stairwell(ring,base,top,p){
 const center=points=>points.reduce(([x,y],[a,b])=>[x+a/points.length,y+b/points.length],[0,0])
 const [x,y]=center(ring)
 let inside=false,r=2650,edge=0
 for(let i=0;i<ring.length;i++){
  const a=ring[i],b=next(ring,i),dx=b[0]-a[0],dy=b[1]-a[1]
  if((a[1]>y)!==(b[1]>y)&&x<a[0]+dx*(y-a[1])/dy)inside=!inside
  const t=Math.max(0,Math.min(1,((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy)))
  r=Math.min(r,length([x,y],mix(a,b,t)))
  if(length(a,b)>length(ring[edge],next(ring,edge)))edge=i
 }
 if(!inside||r<1250)return ''
 const o=lift(center(base),top),a=base[edge],b=next(base,edge)
 const span=length(ring[edge],next(ring,edge))
 const dx=(b[0]-a[0])/span,dy=(b[1]-a[1])/span
 // Rotate an in-plane unit vector by 90° in the isometric projection.
 const point=(u,v)=>[o[0]+r*(u*dx-v*dy*iso*2),o[1]+r*(u*dy+v*dx/(iso*2))]
 const corners=[point(-.72,-.5),point(.72,-.5),point(.72,.5),point(-.72,.5)]
 const upper=corners.map(q=>lift(q,Math.min(1500,r*.62)))
 let html=''
 for(let i=0;i<4;i++){
  const l=corners[i],m=next(corners,i)
  if(l[0]<m[0])continue
  html+=p.draw(poly([l,m,next(upper,i),upper[i]]),p.shade(l[1]>m[1]?.16:.03),.85)
  if(l[0]-m[0]>900){
   const vents=[280,390,500].map(h=>path([lift(mix(l,m,.24),h),lift(mix(l,m,.76),h)])).join('')
   html+=p.draw(vents,'none',.78)
  }
 }
 return html+p.draw(poly(upper),p.glass,.9,false,' data-part="stairwell"')
}
function building(shape,base,p,budget,front){
 const top=height(shape),walls=facades(shape.points,base)
 const limit=Math.floor(budget/Math.max(walls.length,1))
 let html=walls.map(w=>facade(shape,w,p,limit,front)).join('')
 const roof=shape.style==='house'&&gable(shape.points,base,top,p)
 if(roof)return html+roof
 const cap=base.map(q=>lift(q,top))
 html+=p.draw(poly(cap),p.roof,1,true,' data-part="roof"')
 if(shape.style!=='house')html+=stairwell(shape.points,base,top,p)
 return html
}
const cache=new WeakMap()
function parts(shapes,view,style={},ink={}){
 const sx=view<180?1:-1,sy=view===45||view===315?1:-1
 const project=([x,y])=>[iso*(sy*x-sx*y),.5*(sx*x+sy*y)]
 const matrix=[sy*iso,.5*sx,-sx*iso,.5*sy,0,0].join(' ')
 const p=palette(style,ink)
 const budget=Math.min(2000,Math.floor(40000/Math.max(1,shapes.length)))
 // Paint the entire road casing first. Every lane then covers the casing
 // at crossings, bends and junctions, including joins of unequal widths.
 const {corners,cuts,edges}=AtlasMapJoins.plan(shapes)
 const casing=new Map(),streets=[],ends=new Map()
 const butt=' stroke-linecap="butt"'
 const cap=([x,y],w,fill)=>'<circle cx="'+x+'" cy="'+y+'" r="'+w/2+'" fill="'+fill+'"/>'
 let dashedLength=0,lastRoad
 for(const [index,shape] of shapes.entries())if(shape.kind==='road'){
  lastRoad=index
  const w=n(shape.widthMm),points=shape.points
  // A terminating branch can be wider than the through street. A round
  // cap there would protrude beyond the opposite bank. Preserve round
  // ends only at the genuinely free end of this path.
  const marks=cuts.get(index)
  const start=marks?.has(0),end=marks?.has(points.length-1)
  if(start||end)ends.set(index,start&&end?null:start?points.at(-1):points[0])
  const key=ends.has(index)?-w:w
  if(p.O)casing.set(key,(casing.get(key)||'')+path(points))
  for(let i=1;i<points.length;i++){
   const [x,y]=points[i-1],dx=points[i][0]-x,dy=points[i][1]-y
   streets.push([x,y,dx,dy,dx*dx+dy*dy])
   if(w>=6000)dashedLength+=Math.hypot(dx,dy)
  }
 }
 p.dashes=dashedLength<1e8
 let first=true
 function road(shape,index){
  let svg='<g transform="matrix('+matrix+')" fill="none">'
  for(const [w,d] of casing)svg+='<path pointer-events="none" d="'+d+'" stroke="'+p.outside+
   '" stroke-width="'+(Math.abs(w)+2*p.O)+'"'+(w<0?butt:'')+'/>'
  casing.clear()
  if(first&&p.O)for(const [i,point] of ends)if(point)
   svg+='<g pointer-events="none">'+cap(point,shapes[i].widthMm+2*p.O,p.outside)+'</g>'
  if(first&&corners.length){
   svg+='<g data-map-joins="" pointer-events="none">'
   for(const {p:origin,r,arc} of corners){
    svg+='<path d="'+poly([origin,...arc])+'" fill="'+p.road+'" data-map-return="'+r+'"/>'
    if(p.O)svg+='<path d="'+path(arc)+'" stroke="'+p.outside+'" stroke-width="'+p.O+'"/>'
   }
   svg+='</g>'
  }
  first=false
  const d=path(shape.points)
  svg+='<path d="'+d+'" data-ground="asphalt" stroke="'+p.road+'" stroke-width="'+n(shape.widthMm)+'"'+
   (ends.has(index)?butt:'')+'/>'
  if(ends.get(index))svg+=cap(ends.get(index),shape.widthMm,p.road)
  if(p.I){
   svg+=AtlasMapMarkings.draw(shape,cuts.get(index),p,edges.get(index))
   if(index===lastRoad)svg+=AtlasMapMarkings.returns(corners,shapes,p)
  }
  return svg+'</g>'
 }
 const colors=JSON.stringify([view,budget,style,ink])
 return shapes.map((shape,index)=>{
  const ring=shape.points,flat=shape.kind==='road',base=ring.map(project)
  const range=(ps,j)=>[Math.min(...ps.map(q=>q[j])),Math.max(...ps.map(q=>q[j]))]
  const [a,b]=range(ring,0),[c,d]=range(ring,1)
  const [l,r]=range(base,0),[t,u]=range(base,1)
  const position=[(a+b)/2,(c+d)/2,0],[x,y]=project(position)
  const radius=flat?shape.widthMm/2:0,pad=n((radius+Math.max(p.I,p.O))*1.23)+3
  const z=height(shape),rise=z+(flat?0:1600)
  let html
  if(flat)html=road(shape,index)
  else{
   const front=entrance(ring,position,streets)
   const key=colors+JSON.stringify([front,shape.style,shape.floors,ring])
   const prev=cache.get(shape)
   if(prev?.key===key)html=prev.html
   else{
    html=building(shape,base,p,budget,front)
    cache.set(shape,{key,html})
   }
  }
  return {instanceId:'mapshape/'+index,mapIndex:index,owner:null,shape,position,x,y,
   code:flat?'map.road':'map.building',rotation:0,angle:view,ground:flat?0:5,depth:flat?index:y,
   options:{heightMm:z,widthMm:b-a+2*radius,depthMm:d-c+2*radius},
   box:[l-pad,t-pad-rise,r-l+2*pad,u-t+2*pad+rise],trans:'translate(0 0)',
   html:'<g class="cityShape" stroke-linejoin="round" stroke-linecap="round">'+html+'</g>'}
 })
}
return {parts,height}
})()
