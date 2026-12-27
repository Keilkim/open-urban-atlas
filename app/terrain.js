// A local height field shares the crop's east/south millimetre coordinates.
// Keep object Z values relative to their supports, including on save and undo.
globalThis.AtlasTerrain=(()=>{
'use strict'
const maxBytes=5_000_000,maxSide=512,iso=.8660254
const n=Math.round,deg=Math.PI/180
const clamp=(x,a,b)=>Math.min(b,Math.max(a,x))
const finite=(v,max)=>Number.isFinite(v)&&Math.abs(v)<=max
function invalid(){
 throw Error('높이 격자를 확인하세요. 가로와 세로가 각각 2~512칸인 숫자 표가 필요해요.')
}
function extent(b){
 if(!Array.isArray(b)||b.length!==4||!Array.from(b).every(x=>finite(x,2e7))||b[2]-b[0]<1||b[3]-b[1]<1)
  throw Error('지형을 적용할 구역을 확인하세요.')
 return b.slice()
}
function size(cols,rows){
 if(![cols,rows].every(k=>Number.isInteger(k)&&k>=2&&k<=maxSide))invalid()
}
function slope(bounds,percent,azimuth){
 const [l,t,r,b]=extent(bounds)
 if(!Number.isFinite(percent)||percent<0||percent>60||!finite(azimuth,360))
  throw Error('경사도는 0~60%, 오르막 방향은 북쪽부터 시계 방향으로 0~360°를 입력하세요.')
 azimuth=(azimuth+360)%360
 const u=Math.sin(azimuth*deg)*percent/100,v=-Math.cos(azimuth*deg)*percent/100
 const x=u*(r-l)/2,y=v*(b-t)/2
 return {bounds:[l,t,r,b],cols:2,rows:2,values:[-x-y,x-y,y-x,x+y].map(v=>n(v)+0),
  originM:0,percent,azimuth}
}
function read(raw){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))invalid()
 const {cols,rows,values,originM}=raw,bounds=extent(raw.bounds)
 size(cols,rows)
 if(!Array.isArray(values)||values.length!==cols*rows||!finite(originM,12000))invalid()
 if(Object.hasOwn(raw,'percent')||Object.hasOwn(raw,'azimuth')){
  const plane=slope(bounds,raw.percent,raw.azimuth)
  if(cols!==2||rows!==2||originM!==0||plane.values.some((v,i)=>values[i]!==v))invalid()
  return plane
 }
 for(const v of values)if(!Number.isSafeInteger(v)||!finite(v+originM*1000,12_000_001))invalid()
 return {bounds,cols,rows,values:values.slice(),originM}
}
function interpolate(values,cols,i,j,x,y){
 const a=j*cols+i,b=a+cols
 const u=values[a]*(1-x)+values[a+1]*x
 return u*(1-y)+(values[b]*(1-x)+values[b+1]*x)*y
}
function grid(bounds,cols,rows,metres,missing){
 size(cols,rows)
 if(metres.length!==cols*rows)invalid()
 for(const z of metres){
  if(z===missing||z===null)throw Error('빈 높이값이 있어요. 결측값을 채운 뒤 다시 불러오세요.')
  if(!finite(z,12000))invalid()
 }
 const x=(cols-1)/2,y=(rows-1)/2
 const originM=n(1000*interpolate(metres,cols,Math.floor(x),Math.floor(y),x%1,y%1))/1000
 return {bounds,cols,rows,values:metres.map(z=>n(z*1000)-n(originM*1000)),originM}
}
// The user supplies a DEM already cropped to this drawing. Register the
// outermost sample centres to the chosen rectangle. Discard georeferencing.
function parse(text,bounds){
 bounds=extent(bounds)
 if(typeof text!=='string'||text.length>maxBytes)throw Error('5 MB 이하의 높이 파일을 선택하세요.')
 text=text.trim()
 if(text.startsWith('[')||text.startsWith('{')){
  let data
  try{data=JSON.parse(text)}catch{invalid()}
  const table=Array.isArray(data)?data:data.heights??data.values
  if(!Array.isArray(table))invalid()
  if(!Array.isArray(table[0])){
   if(data.originM!=null)return read({...data,bounds})
   return grid(bounds,data.cols,data.rows,table,data.nodata)
  }
  const cols=table[0].length,rows=table.length
  size(cols,rows)
  if(!table.every(r=>Array.isArray(r)&&r.length===cols))invalid()
  return grid(bounds,cols,rows,table.flat(),data.nodata)
 }
 const header=Object.create(null)
 const tokens=text.matchAll(/\S+/g)
 const number=s=>{
  if(!s||s.length>64||!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(s))invalid()
  return Number(s)
 }
 let entry=tokens.next()
 while(!entry.done){
  const name=entry.value[0].toLowerCase()
  if(!/^(?:ncols|nrows|[xy]ll(?:corner|center)|cellsize|nodata_value)$/.test(name))break
  if(name in header)invalid()
  header[name]=number(tokens.next().value?.[0])
  if(!Number.isFinite(header[name]))invalid()
  entry=tokens.next()
 }
 const {ncols,nrows,cellsize,nodata_value=-9999}=header
 size(ncols,nrows)
 if(!(cellsize>0)||!['corner','center'].some(k=>'xll'+k in header&&'yll'+k in header))invalid()
 const values=[]
 while(!entry.done){
  if(values.length>=ncols*nrows)invalid()
  values.push(number(entry.value[0]))
  entry=tokens.next()
 }
 return grid(bounds,ncols,nrows,values,nodata_value)
}

const cache=new WeakMap()
function info(t){
 let meta=cache.get(t)
 if(meta)return meta
 const [l,a,r,b]=t.bounds
 let min=Infinity,max=-Infinity
 for(const v of t.values){min=Math.min(min,v);max=Math.max(max,v)}
 const dx=(t.cols-1)/(r-l),dy=(t.rows-1)/(b-a)
 const plane=t.percent!=null
 meta={l,a,r,b,min,max,dx,dy,plane,cx:(l+r)/2,cy:(a+b)/2,
  gx:plane?Math.sin(t.azimuth*deg)*t.percent/100:0,
  gy:plane?-Math.cos(t.azimuth*deg)*t.percent/100:0}
 cache.set(t,meta)
 return meta
}
function height(t,[x,y]){
 if(!t)return 0
 const m=info(t)
 if(m.plane)return (x-m.cx)*m.gx+(y-m.cy)*m.gy
 const u=clamp((x-m.l)*m.dx,0,t.cols-1),v=clamp((y-m.a)*m.dy,0,t.rows-1)
 const i=Math.min(t.cols-2,Math.floor(u)),j=Math.min(t.rows-2,Math.floor(v))
 return interpolate(t.values,t.cols,i,j,u-i,v-j)
}
function camera(view){
 return globalThis.AtlasBearing?.camera(view)||
  [Math.SQRT2*Math.sin(view*deg),Math.SQRT2*Math.cos(view*deg)]
}
function project(t,[x,y,z=0],view){
 const [sx,sy]=camera(view),{g=1,h=1}=globalThis.AtlasBearing||{}
 return [iso*(sy*x-sx*y),.5*g*(sx*x+sy*y)-h*(z+height(t,[x,y]))]
}
// p is the pointer ray's intersection with the original horizontal plane.
// Solve for height along the ray. A bounded search also handles a sharp ridge.
function unproject(t,p,view){
 if(!t)return p
 const [x,y,z=0]=p,[sx,sy]=camera(view),m=info(t)
 // A height difference h in projection moves the ground intersection
 // along the viewing ray by h/g. Keep the bisection in terrain mm.
 const {g=1,h=1}=globalThis.AtlasBearing||{},ray=h/g
 const at=d=>[x+d*ray*sx,y+d*ray*sy,z]
 if(m.plane)return at(height(t,p)/(1-ray*(sx*m.gx+sy*m.gy)))
 let l=m.min,r=m.max
 for(let i=0;i<32&&r-l>.005;i++){
  const d=(l+r)/2
  if(height(t,at(d))>d)l=d
  else r=d
 }
 return at((l+r)/2)
}
// Follow the real end of a dimension, ignoring handle padding. Reconstruct
// the pointer ray at its new location, then measure travel along the same
// screen axis as on flat ground. Changes of grade can occur mid-drag.
function gripTravel(t,view,item,info,side,dx,dy){
 const [u,v]=info.direction||AtlasBearing.rot([1,0],AtlasBearing.angle(item)+info.axis*90)
 const front=info.axis===1&&side>0?item.options.frontDepthMm||0:0
 const d=side?(info.pivot||0)+side*info.length/2+front:0
 const x=item.position[0]+d*u,y=item.position[1]+d*v
 const {g=1,h=1}=globalThis.AtlasBearing||{}
 const [sx,sy]=camera(view),a=dx/(2*iso),b=(dy-h*height(t,[x,y]))/g
 const end=unproject(t,[x+sy*a+sx*b,y-sx*a+sy*b],view)
 const [px,py]=project(null,[end[0]-x,end[1]-y],view)
 const [ux,uy]=project(null,[u,v],view)
 return (px*ux+py*uy)/(ux*ux+uy*uy)
}
// Match long street edges, paths and foundation walls to the DEM. Keep a
// hard cap per segment so a very dense drawing has bounded rendering work.
function steps(t,a,b,limit=48){
 if(!t||t.percent!=null)return 1
 const m=info(t)
 return clamp(Math.ceil(Math.max(Math.abs(b[0]-a[0])*m.dx,Math.abs(b[1]-a[1])*m.dy)*2),1,limit)
}
function sample(t,points,closed=false,limit=48){
 if(!t||t.percent!=null)return points
 const out=[]
 for(let i=0;i<points.length;i++){
  const a=points[i],b=points[i+1]||(closed?points[0]:null)
  out.push(a)
  if(!b)break
  const count=steps(t,a,b,limit)
  for(let j=1;j<count;j++)out.push(a.map((v,k)=>v+(b[k]-v)*j/count))
 }
 return out
}
const pt=([x,y])=>n(x)+' '+n(y)
const path=points=>'M'+points.map(pt).join('L')
const poly=points=>path(points)+'Z'
// Buildings have a single level floor. Trace the exposed foundation from
// the high edge down to the ground, including intermediate survey samples.
function foundation(t,ring,view){
 const samples=sample(t,ring,true,24),base=samples.map(q=>project(null,q,view))
 const h=samples.map(q=>height(t,q))
 let z=-Infinity,low=Infinity,area=0
 for(const [i,[x,y]] of samples.entries()){
  const [a,b]=samples.at(i-1)
  z=Math.max(z,h[i]);low=Math.min(low,h[i]);area+=a*y-b*x
 }
 const faces=[],lift=globalThis.AtlasBearing?.h??1
 if(z-low>1)for(let i=0;i<base.length;i++){
  const j=(i+1)%base.length,[x,y]=base[i],[u,v]=base[j]
  if((u-x)*area>=0||z-Math.min(h[i],h[j])<.5)continue
  const face=poly([[x,y-z*lift],[u,v-z*lift],[u,v-h[j]*lift],[x,y-h[i]*lift]])
  faces.push({face,front:(y+v)/2})
 }
 const d=faces.sort((a,b)=>a.front-b.front).map(f=>f.face).join('')
 return {z,low,d}
}

function part(t,view){
 const m=info(t)
 const {g=1,h:lift=1}=globalThis.AtlasBearing||{}
 if(m.view===view&&m.g===g&&m.lift===lift&&m.part)return m.part
 const {l,a,r,b,min,max}=m,[sx,sy]=camera(view)
 const w=r-l,h=b-a,range=max-min
 // An adaptive contour interval preserves detail in a short hillside crop
 // while keeping a regional DEM within the same SVG cost.
 const s=Math.max(500,range/12),power=10**Math.floor(Math.log10(s))
 const step=power*[1,2,5,10].find(k=>k*power>=s)
 const nx=Math.min(40,Math.max(12,t.cols-1)),ny=Math.min(40,Math.max(12,t.rows-1))
 const stroke=clamp(Math.max(w,h)/2800,12,1200)
 const foot=min-Math.max(550,Math.min(w,h)*.02)
 let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
 function screen(x,y,z){
  const u=iso*(sy*x-sx*y),v=.5*g*(sx*x+sy*y)-z*lift
  left=Math.min(left,u);right=Math.max(right,u);top=Math.min(top,v);bottom=Math.max(bottom,v)
  return [u,v]
 }
 const nodes=Array.from({length:ny+1},(_,j)=>Array.from({length:nx+1},(_,i)=>{
  const x=l+w*i/nx,y=a+h*j/ny,z=height(t,[x,y])
  return {z,p:screen(x,y,z),x,y}
 }))
 const sides=[nodes[0],nodes.map(row=>row.at(-1)),nodes.at(-1).slice().reverse(),nodes.map(row=>row[0]).reverse()]
 const rim=sides.flatMap(edge=>edge.slice(1).map(node=>node.p))
 const contour=['',''],shading=new Map()
 for(let i=1;i<=ny;i++)for(let j=1;j<=nx;j++){
  const cell=[nodes[i-1][j-1],nodes[i-1][j],nodes[i][j],nodes[i][j-1]]
  const [v0,v1,v2,v3]=cell.map(q=>q.z)
  const low=Math.min(v0,v1,v2,v3),high=Math.max(v0,v1,v2,v3)
  const dx=(v1+v2-v0-v3)*nx/(2*w),dy=(v2+v3-v1-v0)*ny/(2*h)
  const tone=clamp(n(3+(v0+v1+v2+v3-4*min)*1.35/(range||1)+(dx+dy)*5),0,12)
  shading.set(tone,(shading.get(tone)||'')+poly(cell.map(q=>q.p)))
  for(let k=Math.ceil(low/step);k*step<high;k++){
   const points=[],level=k*step
   for(let j=0;j<4;j++){
    const {z,p}=cell[j],other=cell.at(j-1)
    if((z>level)===(other.z>level))continue
    const f=(level-z)/(other.z-z)
    points.push(p.map((v,u)=>v+f*(other.p[u]-v)))
   }
   if(points.length===4&&(v0>level)!==((v0+v1+v2+v3)/4>level))points.push(points.shift())
   for(let j=1;j<points.length;j+=2)contour[+(k%5===0)]+=path(points.slice(j-1,j+1))
  }
 }
 let html='<g class="cityShape" data-terrain="" pointer-events="none" stroke-linejoin="round" stroke-linecap="round">'
 for(const [i,edge] of sides.entries()){
  if([-sy,sx,sy,-sx][i]<1e-7)continue
  const down=edge.slice().reverse().map(({x,y})=>screen(x,y,foot))
  html+='<path d="'+poly(edge.map(q=>q.p).concat(down))+'" fill="'+(i%2?'#c8c8b9':'#ddd9c9')+
   '" stroke="#909886" stroke-width="'+stroke+'"/>'
 }
 html+='<path d="'+poly(rim)+'" fill="#e7ecdf"/>'
 for(const [tone,d] of shading){
  const fill='#'+[216+tone*2,223+tone*2,208+tone*2].map(k=>k.toString(16)).join('')
  html+='<path d="'+d+'" fill="'+fill+'" stroke="'+fill+'" stroke-width="'+stroke*.35+'"/>'
 }
 for(const [i,d] of contour.entries())if(d)
  html+='<path data-contour-mm="'+(i?step*5:step)+'" d="'+d+'" stroke="#72866f" fill="none" stroke-opacity="'+
   (i?.54:.34)+'" stroke-width="'+stroke*(i?1.25:.75)+'"/>'
 html+='<path d="'+poly(rim)+'" fill="none" stroke="#94a289" stroke-width="'+stroke+'"/></g>'
 m.view=view;m.g=g;m.lift=lift
 return m.part={instanceId:'/terrain',code:'terrain',owner:null,options:{},position:[0,0,0],x:0,y:0,
  angle:view,ground:-10,depth:0,box:[left-stroke,top-stroke,right-left+2*stroke,bottom-top+2*stroke],
  trans:'translate(0 0)',html}
}

// Tangent of the surface in screen space. Use the same contact transform
// for a projected road tile and its markings, centred on their own anchors.
function gradient(t,[x,y]){
 const m=info(t)
 if(m.plane)return [m.gx,m.gy]
 const dx=(height(t,[x+500,y])-height(t,[x-500,y]))/1000
 const dy=(height(t,[x,y+500])-height(t,[x,y-500]))/1000
 const f=Math.max(1,Math.hypot(dx,dy)/.65)
 return [dx/f,dy/f]
}
function groundMatrix(t,point,view){
 const [gx,gy]=gradient(t,point),[sx,sy]=camera(view)
 const {g=1,h=1}=globalThis.AtlasBearing||{}
 return [1,(gy*sx-gx*sy)*h/(2*iso),0,1-(gx*sx+gy*sy)*h/g]
}
// Catalogue vehicles are already projected. Fit the projected longitudinal
// axis to the two axle heights, while retaining the perpendicular dimension.
function vehicleMatrix(t,p,view){
 const [x,y]=p.position,angle=(p.angle-view)*deg,dx=Math.cos(angle),dy=Math.sin(angle)
 const half=(globalThis.ATLAS?.items[p.code]?.design.dimensions[0]||4200)*.32
 const front=height(t,[x+dx*half,y+dy*half]),back=height(t,[x-dx*half,y-dy*half])
 const pitch=clamp((front-back)/(2*half),-.65,.65)
 const {g=1,h=1}=globalThis.AtlasBearing||{}
 const [a,b]=camera(p.angle),u=iso*b,v=a*.5*g
 const c=1/Math.hypot(1,pitch),norm=u*u+v*v
 const ax=u*(c-1)/norm,ay=(v*(c-1)-pitch*c*h)/norm
 return [1+ax*u,ay*u,ax*v,1+ay*v]
}
function lot(t,p,view){
 const {code,options:o,position:[x,y]}=p
 if(!o.buildingType&&!globalThis.AtlasConstraints?.isBuilding(p))return
 const dims=globalThis.ATLAS?.items[code]?.design.dimensions
 const w=(o.widthMm||dims?.[0])/2,h=(o.depthMm||dims?.[1])/2
 if(!(w>0&&h>0))return
 const angle=((p.rotation||0)+(o.mapAngleDeg||0))*deg,c=Math.cos(angle),s=Math.sin(angle)
 const ring=[[-w,-h],[w,-h],[w,h],[-w,h]].map(([a,b])=>[x+c*a-s*b,y+s*a+c*b])
 return {...foundation(t,ring,view),ring}
}
function place(t,p,view,root=p,find){
 if(!t)return p
 const {code,position,x,y,options:o,ground}=p
 const host=o.mount&&find?.(o.mount.id)
 if(code==='utility.wire'&&host){
  const end=find(o.mount.end)
  if(end){
   const pole=q=>({...q,position:[q.position[0],q.position[1],q.position[2]+height(t,q.position)]})
   const color=p.html.match(/stroke="(#[0-9a-f]{6})"/i)?.[1]||'#344854'
   return {...p,...AtlasMounts.wireShape(pole(host),pole(end),(v,a)=>project(null,v,a),view,color)}
  }
 }
 let anchor=position
 if(host&&ground>=5)anchor=host.position
 else if(root.code==='traffic_control.signal.assembly')anchor=root.position
 else if(code==='traffic_control.signal.head'||code==='traffic_control.signal.countdown'){
  const angle=(p.angle-view)*deg,offset=globalThis.Recipes?.signalReach||540
  anchor=[position[0]-Math.cos(angle)*offset,position[1]-Math.sin(angle)*offset]
 }
 const support=ground>=5&&lot(t,host||p,view)
 const terrainZ=support?support.z:height(t,anchor)
 const lift=globalThis.AtlasBearing?.h??1,z=terrainZ*lift
 const unit={...p,y:y-z,terrainZ,trans:'translate(0 '+(-z)+') '+p.trans}
 const [l,a,w,h]=p.box
 unit.box=[l,a-z,w,h]
 if(support?.d&&!host&&!p.sitePlan&&p.key){
  // Reuse the existing symbol and local transformation. The wall skirt is
  // already in world screen coordinates and needs only the support offset.
  unit.html='<path data-foundation="" d="'+support.d+'" fill="#c3c3bb" stroke="#858786" stroke-width="30" transform="translate('+
   (-x)+' '+(z-y)+')"/><use href="#'+p.key+'"/>'
  unit.box[3]+=z-support.low*lift
  unit.paved=false
 }
 const vehicle=code.startsWith('vehicle.')
 if(ground<5||vehicle||code==='landscape.grass'){
  const M=vehicle?vehicleMatrix(t,p,view):groundMatrix(t,position,view)
  const [aa,bb,cc,dd]=M,e=x-aa*x-cc*y,f=y-z-bb*x-dd*y
  unit.trans='matrix('+[...M,e,f].join(' ')+') '+p.trans
  const corners=[[l,a],[l+w,a],[l,a+h],[l+w,a+h]]
  const xs=corners.map(([u,v])=>aa*u+cc*v+e),ys=corners.map(([u,v])=>bb*u+dd*v+f)
  unit.box=[Math.min(...xs),Math.min(...ys),Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)]
  if(vehicle)unit.vehicleMatrix=M
 }
 return unit
}
return {maxBytes,read,parse,slope,height,project,unproject,gripTravel,steps,sample,foundation,lot,part,place,groundMatrix}
})()
