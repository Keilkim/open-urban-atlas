// Keep the original map geometry in millimetres as the camera turns.
// Both the crop preview and the editor use these same SVG paths.
globalThis.AtlasMapArt=(()=>{
'use strict'
const iso=.8660254,n=Math.round
const length=([x,y],[a,b])=>Math.hypot(x-a,y-b)
const pt=([x,y])=>n(x)+' '+n(y)
const path=points=>'M'+points.map(pt).join(' ')
const poly=points=>path(points)+'Z'
const lift=([x,y],z)=>[x,y-z*(globalThis.AtlasBearing?.h??1)]
const mix=([x,y],[a,b],t)=>[x+(a-x)*t,y+(b-y)*t]
const next=(a,i)=>a[(i+1)%a.length]
const isClockwise=ring=>ring.reduce((v,[x,y],i)=>{
 const [a,b]=next(ring,i)
 return v+x*b-y*a
},0)>0
const hex=(value,fallback)=>typeof value==='string'&&/^#[a-f0-9]{6}$/i.test(value)?value:fallback
const blend=(a,b,t)=>'#'+[1,3,5].map(i=>n(parseInt(a.slice(i,i+2),16)*(1-t)+
 parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,'0')).join('')
function options(shape){
 return {buildingType:shape.style==='villa'?'piloti':shape.style,floors:shape.floors}
}
function storey(shape){
 const spec=AtlasBuildings.spec(options(shape))
 return spec?[spec.base,spec.step]:[2950,2950]
}
function height(shape){
 if(shape.kind==='site')return shape.walkHeightMm
 if(shape.kind==='road')return 0
 return AtlasBuildings.height(options(shape))||shape.floors*2950
}
function palette(style,ink){
 const fill=hex(ink.fill,null)
 const paint=(k,fallback)=>fill||hex(style[k],fallback)
 const inside=hex(ink.innerStroke,'#303941'),outside=hex(ink.outerStroke,'#171e25')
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
 const colors={buildingFill:wall,roofFill:roof,glassFill:glass,windowFill:window,
  metalFill:paint('metalFill','#f7f9fc'),sidewalkFill:paint('sidewalkFill','#f1f0ee'),
  curbFill:paint('curbFill','#ffffff'),sharedSeam:hex(style.sharedSeam,'#e6e5e3')}
 const pen={mode:ink.mode,fill,innerWidth:I,outerWidth:O,innerStroke:inside,outerStroke:outside}
 return {draw,shade,tint,wall,roof,glass,window,road,stripe,yellow,accent,inside,outside,I,O,colors,pen}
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
 const {style,floors}=shape,top=height(shape),[ground,step]=storey(shape)
 const {g=1,h:vertical=1}=globalThis.AtlasBearing||{}
 const dx=(b[0]-a[0])/span,dy=(b[1]-a[1])/span
 const at=(u,z)=>[a[0]+dx*u,a[1]+dy*u-z*vertical]
 const line=(u,z,w,h=0)=>'M'+pt(at(u,z))+'l'+pt([dx*w,dy*w-h*vertical])
 const rect=(u,z,w,h)=>line(u,z,w)+'v-'+n(h*vertical)+'l'+pt([-dx*w,-dy*w])+'Z'
 const face=shade(dy>0?.125:dy<-.25*g?.015:.055)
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
 const rise=Math.min(1740,sides[r]*.265)
 const u=lift(mix(a,b,.5),rise),v=lift(mix(c,d,.5),rise)
 const original=p.pen.mode==='original'&&!p.pen.fill
 const planes=[[a,d],[b,c]].sort(([l],[m])=>l[1]-m[1])
 let html=''
 for(const [i,[l,m]] of planes.entries()){
  const fill=original?(i?'#376d7c':'#224953'):p.roof
  html+=p.draw(poly([l,m,v,u]),fill,1,true,' data-part="roof"')
  let seams=''
  const count=Math.min(24,Math.max(4,n(sides[1-r]/740)))
  for(let j=1;j<count;j++)seams+=path([mix(l,m,j/count),mix(u,v,j/count)])
  html+=p.draw(seams,'none',.57,false,' data-part="seam"')
 }
 const [l,m,peak]=u[1]>v[1]?[a,b,u]:[c,d,v]
 html+=p.draw(poly([l,m,peak]),original?'#e2b782':p.wall,.9)
 if(Math.abs(l[0]-m[0])>850){
  const radius=Math.min(314,rise*.18),span=sides[r]
  const at=(x,z)=>lift(mix(l,m,.5+x/span),rise*.35+z)
  const window=Array.from({length:16},(_,i)=>at(radius*Math.cos(i*Math.PI/8),radius*Math.sin(i*Math.PI/8)))
  html+=p.draw(poly(window),p.window,.9,false,' data-part="attic-window"')
  html+=p.draw(path([at(-radius,0),at(radius,0)]),'none',.72)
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
 // Rotate by 90 degrees on the ground plane before foreshortening.
 const aspect=iso*2/(globalThis.AtlasBearing?.g??1)
 const point=(u,v)=>[o[0]+r*(u*dx-v*dy*aspect),o[1]+r*(u*dy+v*dx/aspect)]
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
// Align only the parking and roof equipment with the frontage. A window
// belongs to one measured edge, even on a skewed or recessed wall.
function planFor(ring,base,walls,front,project){
 const a=ring[front],b=next(ring,front),span=length(a,b)*(isClockwise(ring)?1:-1)
 const u=(a[0]-b[0])/span,v=(a[1]-b[1])/span
 const local=ring.map(([x,y])=>[x*u+y*v,y*u-x*v])
 const range=i=>[Math.min(...local.map(p=>p[i])),Math.max(...local.map(p=>p[i]))]
 const [l,r]=range(0),[t,h]=range(1),cx=(l+r)/2,cy=(t+h)/2
 const block={x:0,y:0,w:r-l,d:h-t}
 const origin=project([cx*u-cy*v,cx*v+cy*u])
 const rectangular=local.length===4&&local.every(([x,y])=>
  Math.min(Math.abs(x-l),Math.abs(x-r))<.01&&Math.min(Math.abs(y-t),Math.abs(y-h))<.01)
 // A test of the four corners would miss a narrow recess. Require the
 // centre to be inside and every surveyed edge to miss the open box.
 function fits(x,y,w,d){
  x+=cx;y+=cy
  if(x-w/2<l||x+w/2>r||y-d/2<t||y+d/2>h)return false
  if(rectangular)return true
  let inside=false
  for(const [i,[a,b]] of local.entries()){
   const [c,e]=next(local,i)
   if((b>y)!==(e>y)&&x<a+(c-a)*(y-b)/(e-b))inside=!inside
   if(Math.abs(a+c-2*x)>=w+Math.abs(c-a)||Math.abs(b+e-2*y)>=d+Math.abs(e-b))continue
   if(2*Math.abs((c-a)*(y-b)-(e-b)*(x-a))<w*Math.abs(e-b)+d*Math.abs(c-a))return false
  }
  return inside
 }
 // Keep the catalogue positions where possible. At a recess, move a
 // stairwell or plant room to the nearest patch of clear roof instead.
 function place(q,occupied,margin=130,limit=Infinity){
  let best,score=limit
  function test(x,y){
   const dist=Math.hypot(x-q.x,y-q.y)
   if(dist>=score||occupied.some(a=>Math.abs(x-a.x)<(q.w+a.w)/2+margin&&
    Math.abs(y-a.y)<(q.d+a.d)/2+margin)||!fits(x,y,q.w,q.d))return
   best={...q,x,y}
   score=dist
  }
  test(q.x,q.y)
  if(best)return best
  if(Number.isFinite(limit)){
   for(const radius of [550,850,1200])for(let i=0;i<16;i++)
    test(q.x+radius*Math.cos(i*Math.PI/8),q.y+radius*Math.sin(i*Math.PI/8))
  }else{
   const w=Math.max(0,block.w-q.w-300),d=Math.max(0,block.d-q.d-300)
   for(let j=-4;j<=4;j++)for(let i=-4;i<=4;i++)test(i*w/8,j*d/8)
  }
  return best
 }
 function supports(solids){
  for(const [i,[x,y]] of local.entries()){
   const [x1,y1]=next(local,i),count=Math.ceil(Math.hypot(x1-x,y1-y)/5400)
   for(let j=0;j<count;j++){
    const q={x:x+(x1-x)*j/count-cx,y:y+(y1-y)*j/count-cy,w:440,d:440}
    const column=place(q,solids,520,1350)
    if(column)solids.push(column)
   }
  }
 }
 return {origin,axis:[u,v],base,walls,front,block,rectangular,fits,place,supports}
}
function building(shape,base,p,budget,front,view,project){
 const top=height(shape),walls=facades(shape.points,base)
 // Keep high-detail catalogue paths for buildings of ordinary scale.
 // Large districts and long industrial perimeters have a fixed budget.
 const bays=walls.reduce((sum,w)=>sum+Math.ceil(w.span/1800),0)
 if(shape.floors*bays<=budget&&walls.length<=16){
  const plan=planFor(shape.points,base,walls,front,project)
  const {w,d}=plan.block
  if(w>=2500&&d>=2500&&w<=60000&&d<=60000){
   plan.height=top
   if(shape.style==='house')plan.gable=gable(shape.points,base,top,p)
   return AtlasBuildings.draw({options:options(shape)},view,p.colors,p.pen,plan).html
  }
 }
 const limit=Math.floor(budget/Math.max(walls.length,1))
 let html=walls.map(w=>facade(shape,w,p,limit,front)).join('')
 const roof=shape.style==='house'&&gable(shape.points,base,top,p)
 if(roof)return html+roof
 const cap=base.map(q=>lift(q,top))
 html+=p.draw(poly(cap),p.roof,1,true,' data-part="roof"')
 if(shape.style!=='house')html+=stairwell(shape.points,base,top,p)
 return html
}
// A stroke has a constant screen width. Trace both banks on the terrain
// instead, with a common winding through overlapping bends and round caps.
function ribbon(points,radius,start,end,drape){
 let d=''
 const circle=([x,y])=>poly(Array.from({length:24},(_,i)=>{
  const t=i*Math.PI/12
  return drape([x+radius*Math.cos(t),y+radius*Math.sin(t)])
 }))
 if(!start)d+=circle(points[0])
 for(let i=1;i<points.length;i++){
  const a=points[i-1],b=points[i],k=radius/length(a,b)
  const dx=(a[1]-b[1])*k,dy=(b[0]-a[0])*k
  const side=sign=>drape.line(...[a,b].map(([x,y])=>[x+sign*dx,y+sign*dy]))
  d+=poly(side(-1).concat(side(1).reverse()))
  if(i<points.length-1||!end)d+=circle(b)
 }
 return d
}
// Preview the full width on both sides of the road. Even a short drag
// can move one bank onto a different slope from its centreline.
function roadGuide(shape,terrain,view){
 const project=q=>AtlasTerrain.project(terrain,q,view)
 project.line=(a,b)=>AtlasTerrain.sample(terrain,[a,b]).map(project)
 return ribbon(shape.points,shape.widthMm/2,false,false,project)
}
const cache=new WeakMap()
function parts(shapes,view,style={},ink={},asset,walkContacts,terrain){
 const [sx,sy]=globalThis.AtlasBearing?.camera(view)||[view<180?1:-1,view===45||view===315?1:-1]
 const {g=1,h=1}=globalThis.AtlasBearing||{}
 const project=([x,y])=>[iso*(sy*x-sx*y),.5*g*(sx*x+sy*y)]
 const matrix=[sy*iso,.5*g*sx,-sx*iso,.5*g*sy,0,0].join(' ')
 const scene={style,ink,terrain}
 // The road group already applies the camera matrix. Moving a plan point
 // back along the view ray shifts only its projected Y.
 const drape=terrain&&(([x,y])=>{
  const z=AtlasTerrain.height(terrain,[x,y])*h/g
  return [x-sx*z,y-sy*z]
 })
 if(drape){
  const limit=Math.max(2,Math.min(64,Math.floor(40000/shapes.reduce((n,s)=>n+s.points.length,0))))
  drape.line=(a,b)=>AtlasTerrain.sample(terrain,[a,b],false,limit).map(drape)
 }
 const surface=q=>terrain?AtlasTerrain.project(terrain,q,view):project(q)
 const custom=(code,local)=>palette(style,globalThis.AtlasInks?.effective(scene,code,local)||
  {innerStroke:style.innerStroke,outerStroke:style.outerStroke,...ink,...local})
 const common=custom('')
 const pens=shapes.map(s=>s.ink?custom(AtlasMapPresets.code(s),s.ink):common)
 const budget=Math.min(2000,Math.floor(40000/Math.max(1,shapes.length)))
 // Paint the entire road casing first. Every lane then covers the casing
 // at crossings, bends and junctions, including joins of unequal widths.
 const joins=AtlasMapJoins.cached(shapes)
 const {corners,cuts,edges}=joins
 const casing=new Map(),streets=[],ends=new Map()
 const butt=' stroke-linecap="butt"'
 const cap=([x,y],w,fill)=>'<circle cx="'+x+'" cy="'+y+'" r="'+w/2+'" fill="'+fill+'"/>'
 let dashedLength=0,lastRoad
 for(const [index,shape] of shapes.entries())if(shape.kind==='road'){
  lastRoad=index
  const w=n(shape.widthMm),points=shape.points,p=pens[index]
  // A terminating branch can be wider than the through street. A round
  // cap there would protrude beyond the opposite bank. Preserve round
  // ends only at the genuinely free end of this path.
  const marks=cuts.get(index)
  const start=marks?.has(0),end=marks?.has(points.length-1)
  if(start||end)ends.set(index,start&&end?null:start?points.at(-1):points[0])
  if(p.O){
   const ww=w+2*p.O,flat=ends.has(index),key=[ww,flat,p.outside].join('/')
   if(!casing.has(key))casing.set(key,{w:ww,flat,color:p.outside,d:''})
   casing.get(key).d+=drape?ribbon(points,ww/2,start,end,drape):path(points)
  }
  for(let i=1;i<points.length;i++){
   const [x,y]=points[i-1],dx=points[i][0]-x,dy=points[i][1]-y
   streets.push([x,y,dx,dy,dx*dx+dy*dy])
   if(w>=6000)dashedLength+=Math.hypot(dx,dy)
  }
 }
 for(const p of pens)p.dashes=dashedLength<1e8
 let first=true
 function road(shape,index){
  const p=pens[index]
  // Place all walks below every asphalt path, including roads that cross
  // without a shared vertex. The walk itself records its owning street.
  let svg=first&&shapes.some(s=>s.walks)?AtlasMapWalkArt.draw(shapes,joins,view,scene,custom,walkContacts):''
  svg+='<g transform="matrix('+matrix+')" fill="none">'
  for(const {w,d,color,flat} of casing.values())svg+='<path pointer-events="none" d="'+d+'" '+
   (drape?'fill="'+color+'"':'stroke="'+color+'" stroke-width="'+w+'"'+(flat?butt:''))+'/>'
  casing.clear()
  if(first&&!drape)for(const [i,point] of ends){
   const {O,outside}=pens[i]
   if(point&&O)svg+='<g pointer-events="none">'+cap(point,shapes[i].widthMm+2*O,outside)+'</g>'
  }
  if(first&&corners.length){
   svg+='<g data-map-joins="" pointer-events="none">'
   for(const {p:origin,r,arc,ids} of corners){
    const [a,b]=ids.map(i=>pens[i])
    function corner(segment,q){
     const curve=drape?segment.map(drape):segment
     svg+='<path d="'+poly([drape?drape(origin):origin,...curve])+'" fill="'+q.road+'" data-map-return="'+r+'"/>'
     if(q.O)svg+='<path d="'+path(curve)+'" stroke="'+q.outside+'" stroke-width="'+q.O+'"/>'
    }
    if(a.road===b.road&&a.O===b.O&&a.outside===b.outside)corner(arc,a)
    else{
     const half=Math.floor(arc.length/2)
     corner(arc.slice(0,half+1),a)
     corner(arc.slice(half),b)
    }
   }
   svg+='</g>'
  }
  first=false
  if(drape){
   const marks=cuts.get(index)
   const d=ribbon(shape.points,shape.widthMm/2,marks?.has(0),marks?.has(shape.points.length-1),drape)
   svg+='<path d="'+d+'" data-ground="asphalt" fill="'+p.road+'"/>'
  }else{
   const d=path(shape.points)
   svg+='<path d="'+d+'" data-ground="asphalt" stroke="'+p.road+'" stroke-width="'+n(shape.widthMm)+'"'+
    (ends.has(index)?butt:'')+'/>'
   if(ends.get(index))svg+=cap(ends.get(index),shape.widthMm,p.road)
  }
  // Before the entrance of a building site the walk is as low as the street.
  for(const way of shape.ways||[]){
   const ring=globalThis.AtlasAccess.wayRing(shape,way,undefined,p.O+60)
   svg+='<path d="'+poly(drape?ring.map(drape):ring)+'" data-ground="asphalt" data-site-way="" fill="'+p.road+'"/>'
  }
  svg+=AtlasMapMarkings.draw(shape,cuts.get(index),p,edges.get(index),drape)
  if(index===lastRoad)svg+=AtlasMapMarkings.returns(corners,shapes,i=>pens[i],drape)
  if(shape.crossings?.length)svg+=AtlasMapZebra.draw(shape,scene,view,joins,index,asset)
  return svg+'</g>'
 }
 const colors=JSON.stringify([view,g,h,budget,style,ink])
 return shapes.map((shape,index)=>{
  const ring=shape.points,flat=shape.kind==='road',site=shape.kind==='site',base=ring.map(project),p=pens[index]
  const range=(ps,j)=>[Math.min(...ps.map(q=>q[j])),Math.max(...ps.map(q=>q[j]))]
  const [a,b]=range(ring,0),[c,d]=range(ring,1)
  const foundation=terrain&&!flat&&!site?AtlasTerrain.foundation(terrain,ring,view):null
  const outline=terrain&&!foundation?AtlasTerrain.sample(terrain,ring,site).map(surface):base
  const [l,r]=range(base,0),[t,u]=range(outline,1)
  const position=[(a+b)/2,(c+d)/2,0],[x,y]=project(position)
  const walk=Math.max(shape.walks?.left?.walkWidthMm||0,shape.walks?.right?.walkWidthMm||0)
  const assembly=shape.crossings?.some(c=>c.assembly)
  const radius=flat?shape.widthMm/2+walk:0
  const pad=n(((flat?radius+(assembly?3000:0):860)+Math.max(p.I,p.O))*(terrain&&flat?1.85:1.23))+3
  const z=height(shape),rise=(z+(assembly?4700:flat||site?0:1940))*h
  let html
  if(flat)html=road(shape,index)
  else if(site)html=AtlasMapSites.draw(shape,surface,p,budget,terrain)
  else{
   const front=entrance(ring,position,streets)
   const key=colors+JSON.stringify([front,shape.style,shape.floors,ring,shape.ink])
   const prev=cache.get(shape)
   if(prev?.key===key)html=prev.html
   else{
    html=building(shape,base,p,budget,front,view,project)
    cache.set(shape,{key,html})
   }
  }
  const dz=(foundation?.z??0)*h
  if(foundation){
   const wall=p.draw(foundation.d,p.tint(p.colors.curbFill,p.inside,.16),.68,true,' data-foundation=""')
   html=wall+'<g transform="translate(0 '+(-dz)+')">'+html+'</g>'
  }
  return {instanceId:'mapshape/'+index,mapIndex:index,owner:null,shape,position,x,y:y-dz,
   code:AtlasMapPresets.code(shape),rotation:0,angle:view,ground:site?-2:flat?0:5,depth:flat?index:y,
   options:{heightMm:z,widthMm:b-a+2*radius,depthMm:d-c+2*radius},
   box:[l-pad,t-pad-rise-dz,r-l+2*pad,u-t+2*pad+rise+dz-(foundation?.low??0)*h],trans:'translate(0 0)',
   html:'<g class="cityShape" stroke-linejoin="round" stroke-linecap="round">'+html+'</g>'}
 })
}
return {parts,height,roadGuide}
})()
