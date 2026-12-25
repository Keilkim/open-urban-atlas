// The paving follows each surveyed bank in plan, before camera projection.
// A section [x,y,u,v] starts on the asphalt edge and points into the walk.
globalThis.AtlasMapWalkArt=(()=>{
'use strict'
const cache=new WeakMap(),arcs=new WeakMap(),code='sidewalk.paving'
const sideOf=sign=>sign<0?'left':'right'
const path=points=>'M'+points.join('L')
const band=(a,b)=>path(a)+'L'+b.slice().reverse().join('L')+'Z'
const at=([x,y,u,v,width=Infinity],d)=>[x+Math.min(d,width)*u,y+Math.min(d,width)*v]
function bank(road,sign,cuts,{walkWidthMm:width,gaps},steps,strip){
 const half=road.widthMm/2
 for(const points of AtlasMapMarkings.runs(road.points,cuts,null,gaps).paths){
  let {list,closed}=AtlasMapMarkings.segments(points)
  // On the inside the two edges meet at a miter. The available pavement
  // can narrow to a triangle if two miters meet on a very short leg.
  function turn(a,i){
   const b=list[i+1]||(closed?list[0]:null)
   if(!b)return {trim:0}
   const sin=a.x*b.y-a.y*b.x,cos=a.x*b.x+a.y*b.y
   if(sign*sin<0)return {trim:0,angle:Math.atan2(sin,cos)}
   return {trim:sign*sin/Math.max(1e-10,1+cos)}
  }
  let turns=list.map(turn)
  const startAt=i=>(i?turns[i-1]:closed?turns.at(-1):null)?.trim||0
  // A collinear survey point can sit inside a corner setback. Measure the
  // miter on the whole straight run, never on that last tiny segment.
  if(list.length>2&&list.some(({length},i)=>length<(startAt(i)+turns[i].trim)*(half+width))){
   const same=(a,b)=>Math.abs(a.x*b.y-a.y*b.x)<1e-10&&a.x*b.x+a.y*b.y>0
   const join=(a,b)=>({...a,b:b.b,length:a.length+b.length})
   const lines=[]
   for(const s of list){
    if(lines.length&&same(lines.at(-1),s))lines.push(join(lines.pop(),s))
    else lines.push(s)
   }
   if(closed&&lines.length>1&&same(lines.at(-1),lines[0]))lines[0]=join(lines.pop(),lines[0])
   list=lines
   turns=list.map(turn)
  }
  let phase=0
  for(const [i,{a,b,x,y,length}] of list.entries()){
   const start=startAt(i)
   const {trim:end,angle}=turns[i]
   const w=start+end?Math.min(width,length/(start+end)-half):width
   const nx=-sign*y,ny=sign*x
   if(w>0){
    function edge([l,t],k){
     const u=nx+k*x,v=ny+k*y
     return [l+half*u,t+half*v,u,v]
    }
    phase=strip([edge(a,start),edge(b,-end)],w,phase)
   }
   // On the outside the measured radius begins at the round stroke join.
   if(angle){
    const count=Math.max(1,Math.ceil(Math.abs(angle)*steps))
    const arc=Array.from({length:count+1},(_,j)=>{
     const theta=angle*j/count,c=Math.cos(theta),s=Math.sin(theta)
     const u=c*nx-s*ny,v=s*nx+c*ny
     return [b[0]+half*u,b[1]+half*v,u,v]
    })
    phase=strip(arc,width,phase,true)
   }
  }
 }
}

// Handle stations use the same trimmed tangents as the visible paving.
// A rounded return is not a good direction reference for changing width.
function straights(shapes,index,side,walk,joins=AtlasMapJoins.cached(shapes)){
 const sign=side==='left'?-1:1,out=[]
 bank(shapes[index],sign,joins.edges.get(index)?.[sign],walk,1,([a,b],width,phase,curve)=>{
  if(!curve)out.push({a,b,width})
  return phase
 })
 return out
}

// A radial offset collapses to the centre once a bank is wider than
// the return radius. Continue the excess as paving, without a second
// kerb. The far edge joins the outer lines of the two straight runs.
function extension(arc,end,walk,other,r,x,y,strip){
 const extra=walk.walkWidthMm-r,gap=r-(other?.walkWidthMm??0)
 if(extra<=0||gap<=0)return
 const near=arc[end?arc.length-1:0],far=arc[end?0:arc.length-1]
 const u=(x-near[0])/r,v=(y-near[1])/r,a=(x-far[0])/r,b=(y-far[1])/r
 const cos=u*a+v*b,sin=Math.abs(a*v-b*u)
 // At a fork the far edge may already cross the wide tangent.
 // End this patch there instead of extending it into the other road.
 const excess=cos<0?Math.min(extra,-gap/cos):extra
 const p=x-gap*a,q=y-gap*b
 // Intersect the width lines in plan. A reverse or very long miter at
 // an acute fork would paint a spike, so bevel those joins instead.
 const length=(excess+gap*cos)/sin
 const miter=length>0&&length<=2*excess&&gap+excess*cos>1e-6
 const dx=miter?(u-cos*a)*length/sin:(x+excess*u-p)/2
 const dy=miter?(v-cos*b)*length/sin:(y+excess*v-q)/2
 const d=Math.hypot(dx,dy)
 if(!(d>1e-6))return
 const h=walk.walkHeightMm
 strip([[p,q,dx/d,dy/d,d,other?.walkHeightMm??h],[x,y,u,v,excess,h]],
  Math.max(d,excess),0,false,true)
}

// Carry a lone walk to the next tangent. When both approaches have
// paving, share the arc. Never offset through the centre of a tight turn.
function corner({arc,center:[x,y],r},end,walk,other,steps,strip){
 const middle=Math.floor(arc.length/2)
 const part=end?arc.slice(other?middle:0).reverse():arc.slice(0,other?middle+1:arc.length)
 const stride=Math.max(1,Math.floor(20/steps))
 const full=walk.walkWidthMm>=r||other?.walkWidthMm>=r
 // The halves share the same width and level at their meeting point.
 // Ease in from both tangents, including the transition to a flush walk.
 const sections=part.map(([a,b],i)=>{
  const t=.5*i/(part.length-1),k=t*t*(3-2*t)
  const mix=key=>other?walk[key]+k*(other[key]-walk[key]):walk[key]
  let width=full?r:mix('walkWidthMm')
  if(!full&&other&&other.walkWidthMm!==walk.walkWidthMm){
   // Near the return radius, interpolation alone lets the inner edge
   // curl back past the wider bank. Bound its radius by a rounded box
   // (fourth-power superellipse) with both remaining tangent lengths.
   const u=r-walk.walkWidthMm,v=r-other.walkWidthMm
   const sin2=Math.sin(t*Math.PI/2)**2
   const limit=1/Math.sqrt(Math.hypot((1-sin2)/(u*u),sin2/(v*v)))
   width=Math.max(width,r-limit)
  }
  return [a,b,(x-a)/r,(y-b)/r,width,mix('walkHeightMm')]
 }).filter((_,i)=>i%stride===0||i===part.length-1)
 strip(sections,Math.max(...sections.map(s=>s[4])),0,true)
 if(full)extension(arc,end,walk,other,r,x,y,strip)
}

function strips(shapes,index,side,walk,joins,steps,strip){
 const sign=side==='left'?-1:1
 bank(shapes[index],sign,joins.edges.get(index)?.[sign],walk,steps,strip)
 for(const {arc,end} of returns(joins).get(index+side)||[])
  if(reaches(shapes[index],walk,arc,end,joins))corner(arc,end,walk,neighbour(shapes,arc,1-end,joins),steps,strip)
}
// Where a walk starts after a junction, in mm along its street, and which way
// it goes from there.
function approach({points},{ids,ends,sides},end,joins){
 const sign=sides[end],dir=end?-sign:sign,trim=joins.edges.get(ids[end])?.[sign]?.get(ends[end])
 let at=0,length=0
 for(let i=1;i<points.length;i++){
  length+=Math.hypot(points[i][0]-points[i-1][0],points[i][1]-points[i-1][1])
  if(i===ends[end])at=length
 }
 return {at,x:at+dir*(trim?.[dir>0?'after':'before']||0),dir,length}
}
// A walk that leaves out the last stretch before a junction stays away from
// the corner as well.
function reaches(road,walk,arc,end,joins){
 if(!walk?.gaps)return !!walk
 const {x,dir,length}=approach(road,arc,end,joins),t=(x+dir)/length
 return !walk.gaps.some(([a,b])=>a<t&&t<b)
}
function neighbour(shapes,arc,end,joins){
 const road=shapes[arc.ids[end]],walk=road.walks?.[sideOf(arc.sides[end])]
 return reaches(road,walk,arc,end,joins)?walk:undefined
}
// A return between unlike kerbs shares the renderer's height samples.
// Interpolate between the radial sections bracketing the anchor.
function slope(samples,[x,y]){
 const side=([a,b,u,v])=>(x-a)*v-(y-b)*u
 let d=side(samples[0])
 for(let i=1;i<samples.length;i++){
  const e=side(samples[i])
  if(d*e<=0){
   const z=samples[i-1][5]
   return Math.round(z+(samples[i][5]-z)*d/(d-e||1))
  }
  d=e
 }
 return Math.round((Math.abs(d)<Math.abs(side(samples[0]))?samples.at(-1):samples[0])[5])
}
// The edge index must use precisely the same chords as the painted paths.
// Otherwise a coarser arc in a large map is hidden by its own footprint.
function detail(shapes){
 let segments=0
 for(const road of shapes)if(road.walks)segments+=Object.keys(road.walks).length*road.points.length
 return Math.min(20,12000/segments)
}
function outline(samples,width){
 const points=samples.map(s=>at(s,0)).concat(samples.map(s=>at(s,width)).reverse())
 return points.filter(([x,y],i)=>{
  const [u,v]=points.at(i-1)
  return Math.hypot(x-u,y-v)>1e-6
 })
}
// The corners that a walk goes round, each with its paving at a given width.
function corners(shapes,index,side,joins=AtlasMapJoins.cached(shapes)){
 return (returns(joins).get(index+side)||[]).map(({arc,end})=>({
  ...approach(shapes[index],arc,end,joins),other:arc.ids[1-end]+sideOf(arc.sides[1-end]),
  rings(walk,other=neighbour(shapes,arc,1-end,joins)){
   const list=[]
   corner(arc,end,walk,other,20,(samples,width)=>{list.push(outline(samples,width));return 0})
   return list
  }
 }))
}
function footprints(shapes,index,side,walk,joins=AtlasMapJoins.cached(shapes),collect,steps=20){
 const rings=[]
 strips(shapes,index,side,walk,joins,steps,(samples,width)=>{
  const ring=outline(samples,width)
  if(ring.length>=3){
   const heightAt=collect&&samples[0][5]!==samples.at(-1)[5]?p=>slope(samples,p):null
   rings.push(collect?collect(ring,heightAt):ring)
  }
  return 0
 })
 return rings
}

function render(shapes,index,side,walk,view,joins,budget,p){
 const [sx,sy]=globalThis.AtlasBearing?.camera(view)||[view<180?1:-1,view===45||view===315?1:-1]
 const rise=walk.walkHeightMm,{g=1,h=1}=globalThis.AtlasBearing||{}
 const project=([x,y],z=rise)=>Math.round(.8660254*(sy*x-sx*y))+' '+
  Math.round(.5*g*(sx*x+sy*y)-h*(z+(budget.terrain?AtlasTerrain.height(budget.terrain,[x,y]):0)))
 let top='',rim='',outer='',joints='',back='',blocks='',base=''
 const curbs=['',''],faces=['',''],ends=new Map()
 // Stroke only the runs that border open ground. Compute intersections
 // with the unprojected strips, including partial and oblique contacts.
 function boundary(a,b,inside,za,zb){
  if(za!==zb||!budget.contacts)return null
  const runs=budget.contacts.exposed(a,b,inside,za)
  return runs&&runs.map(pair=>path(pair.map(q=>project(q,za)))).join('')
 }
 function strip(samples,w,phase,curve=false,extension=false){
  if(budget.terrain&&!curve&&!extension)
   samples=AtlasTerrain.sample(budget.terrain,samples,false,Math.max(2,Math.ceil(budget.steps*2)))
  const row=(v,z)=>samples.map(s=>project(at(s,v),z??s[5]))
  const front=row(0),rear=row(w)
  // Keep the winding of all patches consistent in a compound SVG path.
  const [a,b]=samples
  const facing=(b[0]-a[0])*a[3]-(b[1]-a[1])*a[2]
  const surface=(a,b)=>facing<0?band(b,a):band(a,b)
  top+=surface(front,rear)
  if(!p){outer+=path(rear);return 0}
  const height=s=>s[5]??rise
  let start=0
  for(let i=1;i<samples.length;i++){
   const a=samples[i-1],b=samples[i]
   const run=boundary(at(a,w),at(b,w),at(a,0),height(a),height(b))
   if(run===null)continue
   if(i-start>1)outer+=path(rear.slice(start,i))
   outer+=run
   start=i
  }
  if(rear.length-start>1)outer+=path(rear.slice(start))
  for(const i of [0,front.length-1]){
   const a=samples[i],b=i?samples[i-1]:samples[1]
   const key=front[i]+' '+rear[i]
   if(ends.has(key))ends.delete(key)
   else ends.set(key,boundary(at(a,0),at(a,w),at(b,0),height(a),height(a))??path([front[i],rear[i]]))
  }
  const curb=!extension&&(rise||samples.at(-1)[5])?Math.min(w,300):0
  const lengths=[0],visible=[]
  for(let i=1;i<samples.length;i++){
   const a=samples[i-1],b=samples[i],dx=b[0]-a[0],dy=b[1]-a[1]
   lengths.push(lengths[i-1]+Math.hypot(dx,dy))
   visible.push(facing*(sy*dx-sx*dy)<0)
  }
  const length=lengths.at(-1)
  if(curb){
   const inside=row(curb),floor=row(0,0)
   rim+=path(front)
   back+=path(inside)
   curbs[+curve]+=surface(front,inside)
   for(const [i,show] of visible.entries())if(show){
    faces[+curve]+=band(front.slice(i,i+2),floor.slice(i,i+2))
    base+=path(floor.slice(i,i+2))
   }
  }
  // As in slabs.js, 500 mm rows stagger at half the 750 mm pitch.
  // Batch all joints of a walk in one path. Limit detail by scene, so a
  // kilometre-long street or very dense survey cannot inflate the SVG.
  const cost=Math.ceil(w/500)*(samples.length+Math.ceil(length/750))
  if(cost<=budget.left&&p.I){
   budget.left-=cost
   let i=1
   function joint(u,v,end,stone){
    while(i<lengths.length-1&&lengths[i]<u)i++
    const a=samples[i-1],b=samples[i]
    const t=(u-lengths[i-1])/(lengths[i]-lengths[i-1]||1)
    const s=a.map((n,j)=>n+t*(b[j]-n))
    const pts=[project(at(s,v),s[5]),project(at(s,end),s[5])]
    if(stone&&visible[i-1])pts.push(project(at(s,end),0))
    return path(pts)
   }
   if(!walk.surface)for(let v=0;v<w;v+=500){
    if(v>curb)joints+=path(row(v))
    i=1
    let u=(v%1000?375:750)-phase
    if(u<=0)u+=750
    for(;u<length;u+=750)
     joints+=joint(u,Math.max(curb,v),Math.min(v+500,w),false)
   }
   if(curb){
    i=1
    const n=Math.max(1,Math.round(length/1000))
    for(let k=0;k<n;k++)blocks+=joint(k*length/n,curb,0,true)
   }
  }
  return (phase+length)%750
 }
 strips(shapes,index,side,walk,joins,budget.steps,strip)
 if(!top)return ''
 if(!p)return '<g data-walk-guide="'+side+'" pointer-events="none"><path d="'+top+'" fill="#147668" fill-opacity=".28"/>'+
  '<path d="'+outer+'" fill="none" stroke="#147668" stroke-width="2" vector-effect="non-scaling-stroke"/></g>'
 const group='<g data-map-walk="'+side+'" data-walk-index="'+index+'" data-code="'+code+'"'
 const {colors,pen,draw}=p,shade=pen.mode==='original'?.76:.89
 const stone=colors.curbFill
 const face=pen.fill||stone.replace(/[0-9a-f]{2}/gi,s=>Math.round(parseInt(s,16)*shade).toString(16).padStart(2,'0'))
 const fill=(d,color,kind)=>draw(d,color,0,false,' data-ground="'+kind+'"')
 const seam=joints&&colors.sharedSeam&&p.I&&!pen.fill&&pen.mode!=='mono'&&!walk.ink?.innerStroke?
  '<path d="'+joints+'" fill="none" stroke="'+colors.sharedSeam+'" stroke-width="'+
   +(p.I*.57).toFixed(2)+'" data-stroke="sharedSeam"/>':draw(joints,'none',.44)
 const attr=walk.surface?' data-map-surface="'+walk.surface+'"':''
 const material=walk.surface&&pen.mode!=='mono'&&AtlasMapShapes.surfaces[walk.surface][1]
 return group+attr+'>'+fill(top,pen.fill||material||colors.sidewalkFill,'pavement')+seam+
  fill(faces[0],face,'curb-face')+fill(faces[1],face,'curved-curb-face')+
  fill(curbs[0],stone,'curb-top')+fill(curbs[1],stone,'curved-curb')+
  draw(outer+base,'none',1,true)+draw(rim,'none',.85,true)+draw(back,'none',.84)+draw(blocks,'none',.68)+
  draw([...ends.values()].join(''),'none',.38)+'</g>'
}

function returns(joins){
 if(arcs.has(joins))return arcs.get(joins)
 const byBank=new Map()
 for(const arc of joins.corners)for(const [end,i] of arc.ids.entries()){
  const key=i+sideOf(arc.sides[end])
  if(!byBank.has(key))byBank.set(key,[])
  byBank.get(key).push({arc,end})
 }
 arcs.set(joins,byBank)
 return byBank
}
function draw(shapes,joins,view,scene,custom,contacts=globalThis.AtlasMapWalkJoins?.plan(shapes)){
 const banks=[]
 for(const [i,road] of shapes.entries())if(road.walks){
  for(const side of ['left','right'])if(road.walks[side]){
   banks.push([i,side,road.walks[side]])
  }
 }
 const key=JSON.stringify([view,globalThis.AtlasBearing?.pitch,scene.style,scene.ink,banks])
 const prev=cache.get(joins)
 if(prev?.key===key&&prev.contacts===contacts&&prev.terrain===scene.terrain)return prev.html
 const budget={contacts,left:40000,steps:detail(shapes),terrain:scene.terrain}
 let html=''
 for(const [i,side,walk] of banks)html+=render(shapes,i,side,walk,view,joins,budget,custom(code,walk.ink))
 cache.set(joins,{key,html,contacts,terrain:scene.terrain})
 return html
}
function preview(shapes,index,side,walk,view,terrain){
 const joins=AtlasMapJoins.cached(shapes)
 return render(shapes,index,side,walk,view,joins,{steps:6,terrain})
}
return {draw,preview,footprints,corners,straights,detail}
})()
