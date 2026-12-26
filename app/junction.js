// Surface paths in local plan coordinates. Only the road-facing edge that faces
// the camera gets a vertical surface. A flush entrance has no vertical edge.
(function(global){
'use strict'
const G=global.AtlasGround,R=global.Recipes,S=global.AtlasStriping
const rect=(x1,y1,x2,y2,z=0)=>[[x1,y1,z],[x2,y1,z],[x2,y2,z],[x1,y2,z]]
const n=v=>+v.toFixed(2)
// Clip a convex face or an open joint line against one plane in local mm.
function clip(points,keep,closed){
 const out=[]
 let a=closed?points.at(-1):points[0],da=keep(a)
 for(const b of points){
  const db=keep(b)
  if(da*db<0)out.push(a.map((x,i)=>x+(b[i]-x)*da/(da-db)))
  if(db>=0)out.push(b)
  a=b
  da=db
 }
 return out.length>=(closed?3:2)?[out]:[]
}
// The perpendicular ramp rises over 1500 mm after a 300 mm flat lip.
// Its far wing is also a plane, rising over 1200 mm. A short leg can
// put the join on that wing, so split there before comparing heights.
function joined(points,pad,y,closed){
 let pieces=[points]
 for(const [end,width] of Object.entries(pad.joins)){
  // A standalone ramp is drawn after a half turn, reversing the local X axis.
  const s=+end,corner=s>0?pad.lo:pad.hi
  const along=p=>s*(p[0]-corner)-300-1500*p[2]/pad.height
  const across=p=>p[1]-y-width
  pieces=pieces.flatMap(part=>{
   if(part.every(p=>along(p)>=0))return [part]
   if(!part.some(p=>across(p)>0))return clip(part,along,closed)
   const wing=p=>along(p)+across(p)*1500/1200
   if(!part.some(p=>across(p)<0))return clip(part,wing,closed)
   return [...clip(part,p=>-across(p),closed).flatMap(q=>clip(q,along,closed)),
           ...clip(part,across,closed).flatMap(q=>clip(q,wing,closed))]
  })
 }
 // A split for the height comparison is not a visible pavement joint.
 // Reunite adjacent pieces sharing the same edge before stroking the rim.
 if(closed&&pieces.length>1){
  const same=(a,b)=>a.every((n,i)=>Math.abs(n-b[i])<1e-6)
  const ring=(p,i)=>p.slice(i+1).concat(p.slice(0,i))
  for(let i=pieces.length-1;i>0;i--){
   const b=pieces[i]
   for(let edge=0;edge<b.length;edge++){
    const p=b[edge],q=b[(edge+1)%b.length],a=pieces[i-1]
    const k=a.findIndex((r,t)=>same(q,r)&&same(p,a[(t+1)%a.length]))
    if(k<0)continue
    pieces[i-1]=ring(a,k).concat(ring(b,edge))
    pieces.splice(i,1)
    break
   }
  }
 }
 return pieces
}
function draw(root,angle,style,ink,projectPlan){
 const customRamp=root.ramp&&G.landing(root,-1)
 const slab=customRamp?null:global.AtlasSlabs.draw(root.ramp?{...root,options:{...root.options,walkHeightMm:0}}:root,angle,style,ink,root.contacts)
 if(slab)return slab
 const junction=root.code===R.junction,g=G.settings(root)
 const {h,end:L,w,dw}=g
 const paint=k=>ink.fill||style[k],road=paint('roadFill'),walk=paint('sidewalkFill'),curb=paint('curbFill')
 const original=ink.mode==='original'&&!ink.fill
 const {innerStroke:inner,outerStroke:outer,innerWidth:I,outerWidth:O}=ink
 const tone=(color,f)=>ink.fill?ink.fill:color.replace(/[0-9a-f]{2}/gi,v=>Math.round(parseInt(v,16)*f).toString(16).padStart(2,'0'))
 const surface=[]
 let turn=0,x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
 const rot=global.AtlasBearing?.rot||R.rot
 const groundScale=global.AtlasBearing?.g??1,lift=global.AtlasBearing?.h??1
 function project([x,y,z=0]){
  const [a,b]=rot([x,customRamp?y-h-1050:y],(angle-45+turn)%360)
  // A surveyed street supplies its actual tangent before projection.
  // Keep the same heights and winding tests for the kerb and ramp faces.
  const [u,v]=projectPlan?projectPlan(a,b,z):[n((a-b)*.8660254),n((a+b)*.5*groundScale-z*lift)]
  x0=Math.min(x0,u);x1=Math.max(x1,u);y0=Math.min(y0,v);y1=Math.max(y1,v)
  return [u,v]
 }
 function path(points,fill='none',stroke=inner,width=0,closed=false,kind=''){
  if(!width&&fill==='none')return
  const coords=points.map(project).map(q=>q.join(' ')).join(' ')
  surface.push('<path d="M'+coords+(closed?'Z':'')+'" fill="'+fill+'"'+
   (width?' stroke="'+stroke+'" stroke-width="'+n(width)+'"':'')+
   (kind?' data-ground="'+kind+'"':'')+'/>')
 }
 const face=(points,fill,kind)=>path(points,fill,null,0,true,kind)
 const line=(points,width=I,stroke=inner)=>path(points,'none',stroke,width)
 const stripe=(points,kind='zebra',fill=paint('laneMarking'),width=O*.77)=>{
  path(points,fill,outer,width,true,kind)
 }
 function begin(part,i,side){
  surface.push('<g data-part="'+part+'"'+(i==null?'':' data-arm="'+i+'"')+
   (side==null?'':' data-side="'+side+'"')+'>')
 }
 const finish=()=>surface.push('</g>')
 function street(){
  const index=turn/90,arm=g.arms?.[index]
  const regular=arm?.enabled??g.regular,c=arm?.center??g.center,w=arm?.widthMm??g.w
  const stop=regular?c+w/2+2000:h+Math.max(2000,g.r+100)
  const start=regular?c+w/2+160:stop+460
  if(junction){
   for(const s of [-1,1]){
    const n=S.lanes(h)
    if(root.options.centerLines!==false)for(let j=1;j<n;j++){
     const y=s*j*h/n
     const from=s<0?stop+300:start
     if(L-from>100)stripe(rect(from,y-55,L,y+55,3),'lane-divider',paint('laneMarking'),I*.42)
    }
    for(const [off,d] of [[93,47],[h-300,45]]){
     const lines=root.options.edgeLines||'both'
     if(off===93?root.options.centerLines===false:lines!=='both'&&lines!==(s<0?'left':'right'))continue
     const y=s*off
     const ends=rect(start,y-d,L,y+d)
     face(ends,original&&off===93?'#ffc555':paint('laneMarking'))
     for(const yy of [y-d,y+d])line([[start,yy],[L,yy]],I*(original ? .25 : .5))
    }
   }
  }
  if(regular){
   if(junction)begin('walk',index)
   // Include unpainted gaps in the hit area. Only the stripes are visible.
   face(rect(c-w/2,-h+200,c+w/2,h-200,3),'transparent')
   const {bars,arrows}=S.crossing(h,w),at=points=>points.map(([x,y])=>[c+x,y,3])
   // Yellow near schools. A drawing in one ink keeps its paper white.
   const color=root.options.zebraColor==='yellow'&&!ink.fill&&ink.mode!=='mono'?'#ffcf4a':undefined
   for(const points of bars)stripe(at(points),'zebra',color)
   for(const points of arrows)stripe(at(points),'zebra-arrow',color,O*.52)
   if(junction)finish()
  }
  if(root.code==='crossing.zebra')return
  const arms=junction?[{side:1,end:L,least:2400,rightOnly:root.options.islandArms?.[index],
   arrows:root.options.turnArrows!==false&&root.options.centerLines!==false}]:
   root.approaches??[-1,1].map(side=>({side,end:stop+300,arrows:false}))
  for(const arm of arms){
   const marks=S.approach({...arm,half:h,stop:Math.min(stop,arm.end-300)})
   for(const {kind,points} of marks){
    const polygon=arm.side<0?points.map(([x,y,z])=>[-x,-y,z]):points
    stripe(polygon,kind,paint('laneMarking'),O*(kind==='stop' ? .72 : .52))
   }
  }
 }
 // The high plateau, two triangular side slopes and the central ramp share vertices.
 function approach(x,y,side,pad){
  const a=pad?.lo??(x-w/2),b=pad?.hi??(x+w/2),H=pad?.height??g.H
  const row=(u,d,z)=>side?[y+d,u,z]:[u,y+d,z]
  const band=(left,right,d,z)=>[row(left,d,z),row(right,d,z)]
  const near=band(a,b,300,0),far=band(a,b,1800,H)
  const panel=[...near,far[1],far[0]]
  const shoulders=[row(pad?.left??(a-1200),300,H),row(pad?.right??(b+1200),300,H)]
  function section(points,fill,stroke,width,kind){
   const closed=!!kind
   for(const part of pad?.joins?joined(points,pad,y,closed):[points])
    path(part,fill,stroke,width,closed,kind)
  }
  for(let i=0;i<2;i++)if(shoulders[i][side?1:0]!==near[i][side?1:0])
   section([shoulders[i],near[i],far[i]],tone(walk,.965),inner,I*.58,'wing')
  section(panel,curb,inner,I*.84,'slope')
  const seam=ink.fill?inner:style.sharedSeam
  for(let j=1;j<5;j++)section(band(a,b,300+300*j,H*j/5),'none',seam,I*.42)
  for(let u=a+600;u<b;u+=600)section([row(u,300,0),row(u,1800,H)],'none',seam,I*.42)
 }
 function curbFace(outerRow,innerRow){
  const foot=outerRow.map(([a,b])=>[a,b,0])
  let first=-1
  for(let i=0;i<outerRow.length;i++){
   const visible=i+1<outerRow.length&&project(outerRow[i+1])[0]>project(outerRow[i])[0]&&
     (outerRow[i][2]>0||outerRow[i+1][2]>0)
   if(visible&&first<0)first=i
   if(!visible&&first>=0){
    const bottom=foot.slice(first,i+1)
    face([...outerRow.slice(first,i+1),...bottom.slice().reverse()],tone(curb,original ? .76 : .89),'curb-face')
    line(bottom,O,outer)
    first=-1
   }
  }
  face(outerRow.concat(innerRow.slice().reverse()),curb,'curb-top')
  line(outerRow,O*.85,outer)
  line(innerRow,I*.84)
 }
 // The same station, inset and height function supply every outline vertex,
 // paving seam and mounted anchor, including the wings at the two ends.
 function freeApproaches(local){
  const C=global.AtlasCornerCuts,end=C.limit(local)
  const pt=(s,d)=>C.point(local,Math.max(-end,Math.min(end,s)),d)
  const row=(a,b,d)=>{
   const n=Math.ceil(Math.abs(b-a)/120)||1
   return Array.from({length:n+1},(_,j)=>pt(a+(b-a)*j/n,d))
  }
  const edge=(s,w=0)=>Array.from({length:11},(_,j)=>pt(s+w*(1-j/10),300+150*j))
  for(const {lo,hi} of local.cuts){
   const kind=local.full&&lo<=0&&hi>=0?'corner':'manual'
   for(const [s,w] of [[lo,-C.wing],[hi,C.wing]]){
    if(Math.abs(s)===end)continue
    path([...row(s+w,s,300),...edge(s),...edge(s,w).reverse()],tone(walk,.965),inner,I*.58,true,kind+'-wing')
   }
   path([...row(lo,hi,300),...edge(hi),...row(hi,lo,1800),...edge(lo).reverse()],
    curb,inner,I*.84,true,kind+'-slope')
   const seam=ink.fill?inner:style.sharedSeam
   for(let d=600;d<1800;d+=300)line(row(lo,hi,d),I*.42,seam)
   for(let s=lo+600;s<hi;s+=600)line(edge(s),I*.42,seam)
  }
 }
 function corner(){
  const i=turn/90,local=G.sector(g,i),H=local.H
  const C=global.AtlasCornerCuts,manual=H&&local.cuts?.length
  const diagonal=g.arms?.[i].diagonalEnabled??g.diagonal
  const side=local.sides||Array(2).fill({center:g.center,w,lower:g.regular})
  const dist=(p,d)=>[...p,G.profile(d,Math.max(...p),p[0]-p[1],local)]
  const chain=d=>{
   const knots=new Set([0,g.r,Math.max(0,g.r-d),Math.max(0,g.r+(Math.SQRT2-2)*d)])
   if(g.corner==='round')for(let i=1;i<24;i++)knots.add(g.r*i/24)
   for(const arm of side)if(arm.lower)
    for(const s of [-1,1])for(const extra of [0,1200])knots.add(arm.center+s*(arm.w/2+extra)-h-d)
   if(diagonal)for(const k of [0,120,240,360,480])knots.add((dw/2+k)*Math.SQRT2)
   const u=[...knots].filter(t=>t>0).sort((a,b)=>a-b)
   const points=[L-h-d,...u.slice().reverse(),0,...u.map(t=>-t),h+d-L]
   if(manual){
    const end=C.limit(local)
    // Sample overlapping wings as well as their ends. A short raised lip
    // can remain between two cuts even when their shoulders meet.
    for(const {lo,hi} of local.cuts)for(let t=0;t<=C.wing;t+=120){
     for(const s of [lo-t,hi+t])if(Math.abs(s)<end)points.push(C.diagonal(local,s,d))
    }
    points.sort((a,b)=>b-a)
   }
   return points.map(t=>dist(G.contour(t,d,g),d))
  }
  const front=chain(0),back=H?chain(300):front
  const edge=manual?[...[0,300,1800].map(d=>dist([h+d,L],d)),[L,L,H],
    ...[1800,300,0].map(d=>dist([L,h+d],d))]:[[h,L,H],[L,L,H],[L,h,H]]
  // The outer block is a top surface. There is no cutaway wall across the street.
  begin('paving',i)
  face([...back,...edge],walk,'pavement')
  if(H)pave(H)
  if(local.lower)side.forEach(({center,w,lower},j)=>{
   if(!lower)return
   begin('ramp',(i+j)%4,j?-1:1)
   approach(center,h,j,{lo:center-w/2,hi:center+w/2,height:H})
   finish()
  })
  if(diagonal&&local.lower&&local.diagonal){
   const half=dw/2*Math.SQRT2,run=half+480*Math.SQRT2
   const ring=(d,t)=>G.diagonalRamp(t,(d-300)/1500,local)
   const boundary=(d,a,b)=>Array.from({length:25},(_,i)=>ring(d,a+(b-a)*i/24))
   begin('diagonalRamp',i)
   for(const s of [-1,1]){
    const wing=[...boundary(300,s*half,s*run),ring(1800,s*half)]
    path(wing,tone(walk,.96),inner,I*.52,true,'diagonal-wing')
   }
   path([...boundary(300,-half,half),...boundary(1800,half,-half)],curb,inner,I*.75,true,'diagonal-slope')
   for(let d=600;d<1800;d+=300)line(boundary(d,-half,half),I*.42,ink.fill?inner:style.sharedSeam)
   finish()
  }
  if(manual)freeApproaches(local)
  if(diagonal){
   const half=dw/2*Math.SQRT2
   // Tactile landing stays on the level pavement behind the sloping apron.
   const a=G.contour(half,1800,g),station=(a[0]+a[1])/2+310
   const p=(u,v,z=H+18)=>[station+(v-u)*Math.SQRT1_2,station+(v+u)*Math.SQRT1_2,z]
   const cells=Math.floor(dw/300),start=-cells*150
   for(let j=0;j<cells;j++){
    const x=start+300*j
    path([p(x,-150),p(x+300,-150),p(x+300,150),p(x,150)],paint('tactileFill'),inner,I*.64,true,'diagonal-dots')
    for(const u of [70,150,230])for(const v of [-80,0,80])
     line([p(x+u,v, H+26),p(x+u+1,v,H+26)],I*.91)
   }
  }
  if(H)curbFace(front,back)
  else line(front,I*.6)
  if(H)for(let u=h+3000;u<L;u+=1200)if(u>=h+g.r)for(const side of [0,1]){
   const point=d=>dist(side?[h+d,u]:[u,h+d],d)
   line([point(0),point(300)],I*.64)
  }
  line(edge,O,outer)
  finish()
 }
 // The walk along both kerbs of a corner is paved, the ground behind it is not.
 function pave(z){
  const P=global.AtlasPavers
  if(!P)return
  const kind=P.of(root.options),tones=P.colours(kind,walk,ink,original),b=h+300,e=h+3000,r=g.r,c=h+r
  const kept=([x1,y1])=>{
   // The corner of the block that is nearest to the bend.
   const u=Math.max(0,c-x1),v=Math.max(0,c-y1)
   return !r||!u||!v||(g.corner==='round'?Math.hypot(u,v)<=r-300:u+v<=r-300*Math.SQRT2)
  }
  const areas=[[b,b,L,e],[b,e,e,L]]
  if(tones.ground!==walk){
   const ring=[]
   for(let i=0;i<=24;i++){
    const t=i/24*Math.PI/2
    ring.push(g.corner==='round'&&r?[c-(r-300)*Math.cos(t),c-(r-300)*Math.sin(t)]:null)
   }
   const bend=g.corner==='round'&&r?ring:g.corner==='bevel'?[[b,h+r+300*(Math.SQRT2-1)],[h+r+300*(Math.SQRT2-1),b]]:[[b,b]]
   face([[b,L],...bend,[L,b],[L,e],[e,e],[e,L]].map(p=>[...p,z]),tones.ground,'paver')
  }
  for(const area of areas)for(const [tone,list] of Object.entries(P.blocks(kind,area)))if(tones[tone])
   surface.push('<path d="'+list.filter(kept).map(([x1,y1,x2,y2])=>'M'+[[x1,y1],[x2,y1],[x2,y2],[x1,y2]].map(p=>project([...p,z]).join(' ')).join('L')+'Z').join('')+'" fill="'+tones[tone]+'" data-ground="paver"/>')
  line([[L,e,z],[e,e,z],[e,L,z]],I*.7)
  const seam=ink.fill?inner:tones.seam||style.sharedSeam
  for(const area of areas)for(const [x1,y1,x2,y2] of P.joints(kind,area))if(kept([x1,y1])&&kept([x2,y2]))line([[x1,y1,z],[x2,y2,z]],I*.42,seam)
 }
 function standalone(){
  const src=G.landing(root,turn===0?1:-1)
  if(!src)return
  const pad=turn===0?src:{...src,left:-src.right,right:-src.left,lo:-src.hi,hi:-src.lo}
  // Mitre the two flat lips. At a tile boundary a collapsed shoulder
  // contributes no vertical stub and no triangular wing.
  if(pad.joins?.[1])pad.left=pad.lo
  if(pad.joins?.[-1])pad.right=pad.hi
  const row=d=>{
   const high=pad.hi-(pad.joins?.[-1]?d:0),low=pad.lo+(pad.joins?.[1]?d:0)
   const points=[[high,h+d,0],[low,h+d,0]]
   if(pad.right>pad.hi)points.unshift([pad.right,h+d,pad.height])
   if(pad.left<pad.lo)points.push([pad.left,h+d,pad.height])
   return points
  }
  if(!customRamp)begin('ramp',null,turn===0?1:-1)
  approach(0,h,false,pad)
  curbFace(row(0),row(300))
  if(!customRamp)finish()
 }
 if(customRamp){turn=180;standalone()}
 else if(junction){
  face(rect(-L,-L,L,L),road,'asphalt')
  for(turn=0;turn<360;turn+=90)street()
  turn=0
  const bars=(g.arms?g.arms.some(a=>a.diagonalEnabled):g.diagonal)?S.diagonals(h,g.r,g.corner,w):[]
  for(let i=0;i<2;i++)if(g.arms?.[i].diagonalEnabled??g.diagonal){
   begin('diagonal',i)
   // AtlasStriping returns each stripe rotated successively by 90°.
   // Opposing quadrants form one independently selectable diagonal.
   // Fill only the gaps within each half. The central diamond still selects the hub.
   if(bars.length)for(const j of [i,i+2]){
    const first=bars[j],last=bars[bars.length-4+j]
    face([first[0],last[1],last[2],first[3]],'transparent')
   }
   for(let j=i;j<bars.length;j+=2)stripe(bars[j],'diagonal')
   finish()
  }
  for(turn=0;turn<360;turn+=90){
   corner()
   line([[L,-h],[L,h]],O*.85,outer)
  }
 }else{
  street()
  for(turn=0;turn<360;turn+=180)standalone()
 }
 return {html:'<g stroke-linecap="round" stroke-linejoin="round">'+surface.join('')+'</g>',box:[x0-70,y0-70,x1-x0+140,y1-y0+140]}
}
global.AtlasJunction={draw}
})(globalThis)
