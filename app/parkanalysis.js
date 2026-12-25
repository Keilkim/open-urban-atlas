// Read-only planning aids. Geometry is in millimetres, reports in metres.
// 공원녹지법 제2조·제15조·제25조의2, 시행규칙 제6조·제9조·제11조·제14조의2
// (2026-08-27 시행). https://www.law.go.kr/LSW/flDownload.do?flSeq=168759681
// https://www.law.go.kr/LSW/flDownload.do?flSeq=168759695
globalThis.AtlasParkAnalysis=(()=>{
'use strict'
const neighbourhood='일상적인 휴식·놀이·운동·학습 공간을 계획하고 도로·광장·공원관리시설을 확인하세요.'
const regional='주말 휴양·학습·체험을 위한 시설과 도로·광장·공원관리시설을 확인하세요.'
const guides=new Map()
function add(type,minM2,reachM,maxPct,guide,minPct=null){
 guides.set(type,{type,minM2,reachM,maxPct,minPct,guide})
}
add('소공원',null,null,20,'조경·긴 의자·놀이·체력단련시설을 검토하세요. 편익시설은 음수장·공중전화실, 도서관은 1층·33 m² 이하로 한정돼요.')
add('어린이공원',1500,250,60,'어린이 이용을 고려해 놀이·운동시설을 배치하세요. 편익시설은 화장실·음수장·공중전화실로 한정돼요.')
add('근린공원',null,null,40,'근린공원은 이용권역에 따라 규모와 유치거리가 달라져요. 결정조서에서 세부 유형을 확인하세요.')
add('근린생활권 근린공원',10000,500,40,neighbourhood)
add('도보권 근린공원',30000,1000,40,neighbourhood)
add('도시지역권 근린공원',100000,null,40,regional)
add('광역권 근린공원',1000000,null,40,regional)
add('역사공원',null,null,null,'역사 자원의 보호·관람·안내에 알맞은 시설을 검토하세요.')
add('문화공원',null,null,null,'문화 자원의 보호·이용·관람에 필요한 시설을 검토하세요.')
add('수변공원',null,null,40,'하천·호수 등과 접하는 입지와 수질 보호를 확인하세요. 일반음식점은 제외돼요.')
add('묘지공원',100000,null,null,'자연녹지지역 입지와 묘지 이용자를 위한 휴식공간을 확인하세요. 시설부지 비율은 하한이에요.',20)
add('체육공원',10000,null,50,'체력단련시설을 포함해 세 종목 이상의 운동시설을 계획하세요. 동물놀이터 등은 조례도 확인하세요.')
add('도시농업공원',10000,null,40,'도시농업 실습·체험시설을 검토하세요. 시설부지 면적 산정에서 도시텃밭은 제외해요.')
add('방재공원',null,null,40,'재난 대피·구호 거점을 위한 입지, 대피 공간과 재난관리시설을 검토하세요.')
add('조례로 정하는 공원',null,null,null,'해당 지자체 조례에서 주제공원의 종류와 설치기준을 확인하세요.')
add('국가도시공원',1000000,null,null,'국토교통부장관의 지정과 부지 소유권 등 요건을 확인하세요. 시설부지 기준에는 별도 완화 규정이 있어요.')
const types=[...guides.keys()]
const rule=type=>guides.get(type)||{type:'미확인',minM2:null,reachM:null,maxPct:null,minPct:null,
 guide:'도시·군관리계획 결정조서와 지형도면에서 법정 유형과 경계를 확인하세요.'}

const overflow=Symbol('too many geometric comparisons')
function budget(limit){
 return (n=1)=>{if((limit-=n)<0)throw overflow}
}
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const mix=(a,b,t)=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]
const cross=(x,y,u,v)=>x*v-y*u
function edge(a,b){
 return {a,b,l:Math.min(a[0],b[0]),t:Math.min(a[1],b[1]),r:Math.max(a[0],b[0]),d:Math.max(a[1],b[1])}
}
const touches=(p,q,m=0)=>p.l<=q.r+m&&p.r>=q.l-m&&p.t<=q.d+m&&p.d>=q.t-m
function bounds(points){
 let l=Infinity,t=l,r=-l,d=-l
 for(const [x,y] of points){
  l=Math.min(l,x);r=Math.max(r,x)
  t=Math.min(t,y);d=Math.max(d,y)
 }
 return {l,t,r,d}
}
function edges(ring,visit){
 for(let i=0;i<ring.length;i++)visit(edge(ring.at(i-1),ring[i]))
}
function intersect({a,b},{a:c,b:d}){
 const x=b[0]-a[0],y=b[1]-a[1],u=d[0]-c[0],v=d[1]-c[1]
 const det=cross(x,y,u,v)
 if(!det)return
 const k=c[0]-a[0],h=c[1]-a[1],t=cross(k,h,u,v)/det,s=cross(k,h,x,y)/det
 if(t>=-1e-9&&t<=1+1e-9&&s>=-1e-9&&s<=1+1e-9)return mix(a,b,Math.max(0,Math.min(1,t)))
}
function ringArea(points){
 let sum=0
 for(let i=0;i<points.length;i++){
  const [x,y]=points.at(i-1),[u,v]=points[i]
  sum+=x*v-y*u
 }
 return Math.abs(sum)/2
}
const areaOf=a=>ringArea(a.points)-(a.holes||[]).reduce((n,r)=>n+ringArea(r),0)

// The vertical order of polygon edges cannot change between two consecutive
// vertices or intersections. Integrating the covered span at each midpoint
// gives the exact union inside the park, including courtyards, without a grid.
function facilityArea(area,areas,warnings,found){
 const box=bounds(area.points)
 const sites=areas.filter(a=>['facility','playground','pitch'].includes(a.kind)&&touches(box,bounds(a.points)))
 if(!sites.length)return null
 const count=budget(800000),events=new Set(),lines=[]
 for(const [id,s] of [area,...sites].entries()){
  for(const ring of [s.points,...s.holes||[]])edges(ring,e=>{
   events.add(e.l);events.add(e.r)
   if(e.l!==e.r)lines.push({...e,id})
  })
 }
 lines.sort((a,b)=>a.l-b.l)
 for(let i=0;i<lines.length;i++){
  const a=lines[i]
  for(let j=i+1;j<lines.length&&lines[j].l<a.r;j++){
   count()
   const b=lines[j]
   if(a.id===b.id||!touches(a,b))continue
   const p=intersect(a,b)
   if(p)events.add(p[0])
  }
 }
 const xs=[...events].sort((a,b)=>a-b),inside=new Map()
 const filled=Array(sites.length+1).fill(0)
 let overlap=false,total=0,start=0,active=[]
 for(let i=1;i<xs.length;i++){
  const w=xs[i]-xs[i-1],x=xs[i-1]+w/2
  while(start<lines.length&&lines[start].l<x)active.push(lines[start++])
  count(active.length)
  active=active.filter(e=>e.r>x)
  const crossings=active.map(({a,b,id})=>({id,y:a[1]+(b[1]-a[1])*(x-a[0])/(b[0]-a[0])}))
  crossings.sort((a,b)=>a.y-b.y)
  let prev=0
  inside.clear()
  for(const {id,y} of crossings){
   if(inside.has(0)&&inside.size>1&&y>prev){
    count(inside.size)
    const amount=(y-prev)*w
    total+=amount
    if(inside.size>2)overlap=true
    for(const k of inside.keys())filled[k]+=amount
   }
   if(!inside.delete(id))inside.set(id,true)
   prev=y
  }
 }
 if(total<.01)return null
 for(const [i,s] of sites.entries())if(filled[i+1]>.01)found.push(s)
 if(overlap)warnings.push('겹친 시설부지는 한 번만 계산했어요.')
 if(sites.some((a,i)=>filled[i+1]>.01&&filled[i+1]<areaOf(a)-.01))
  warnings.push('공원 경계를 걸친 시설부지는 경계 안쪽만 계산했어요.')
 warnings.push('시설부지·놀이터·운동장 도형만 합산한 추정치예요. 공원 내 도로·광장 등 누락된 시설과 산정 예외를 확인하세요.')
 return total/1e6
}

// Use the land-use drawing and explicit catalogue codes. A car is not a
// parking facility, and a point inside a park is not a measured site area.
function reviewFacilities(area,objects,found,warnings){
 const small=area.type==='소공원',box=bounds(area.points)
 const count=budget(800000),size=area.points.length+(area.holes||[]).reduce((n,r)=>n+r.length,0)
 const fixtures=new Set()
 const names=found.filter(a=>a.kind==='facility').map(a=>(a.name||'').replaceAll(/\s/g,''))
 if(names.some(n=>/^(공영|노외|자동차)?주차장$/.test(n)))
  warnings.push('주차장으로 표시된 시설부지가 있어요. '+area.type+'의 일반 편익시설 목록에 주차장은 없어요. 설치 근거를 확인하세요.')
 if(found.some(a=>a.kind==='pitch')||names.some(n=>['축구장','풋살장','운동장'].includes(n)))
  warnings.push(small?'운동장이 공원 안에 포함돼요. 소공원의 운동시설은 철봉 등 체력단련시설에 한정되므로 운동장 용도를 확인하세요.':
   '운동장이 포함되어 있어요. 어린이가 이용하기에 알맞은 규모인지, 놀이공간과 동선이 겹치는지 확인하세요.')
 if(!globalThis.AtlasParkImport)return
 for(const o of objects){
  if(!['street_furniture.bench','street_furniture.shade','street_furniture.streetlight'].includes(o.code)||
      fixtures.has(o.code)||!touches(box,edge(o.position,o.position)))continue
  count(size)
  if(AtlasParkImport.contains(area,o.position))fixtures.add(o.code)
 }
 if(fixtures.has('street_furniture.shade'))
  warnings.push('가로 그늘막이 있어요. 시행규칙 별표 1의 조경시설인 그늘시렁 등에 해당하는지 형태와 용도를 확인하세요.')
 if(!small&&found.some(a=>a.kind==='playground')){
  if(!fixtures.has('street_furniture.bench'))
   warnings.push('놀이터가 있고 공원 안에 배치된 벤치가 없어요. 놀이공간을 볼 수 있는 곳에 보호자용 벤치를 검토하세요.')
  if(!fixtures.has('street_furniture.streetlight'))
   warnings.push('놀이터가 있는 공원에 가로등이 표시되지 않았어요. 야간 출입구와 보행로의 조명을 확인하세요.')
 }
}
function check(area,scene={}){
 const areaM2=Math.max(0,areaOf(area))/1e6,r=rule(area.type),warnings=[]
 if(area.kind&&area.kind!=='park')return {areaM2,facilityM2:null,pct:null,manual:false,rule:r,warnings}
 const manual=Number.isFinite(area.facilityMm2)&&area.facilityMm2>=0
 const review=['소공원','어린이공원'].includes(area.type)
 let facilityM2=manual?area.facilityMm2/1e6:null
 const found=[]
 if(!manual||review)try{
  const estimate=facilityArea(area,scene.parkPlan?.areas||[],manual?[]:warnings,found)
  if(!manual)facilityM2=estimate
  if(facilityM2==null)warnings.push('공원시설 부지면적을 입력하거나 시설부지를 그리세요.')
 }catch(e){
  if(e!==overflow)throw e
  warnings.push(manual?'시설부지 경계가 복잡해 종류별 검토를 생략했어요.':'시설부지 경계가 복잡해 자동 산정을 중단했어요. 면적을 직접 입력하세요.')
 }
 if(review)try{
  reviewFacilities(area,scene.objects||[],found,warnings)
 }catch(e){
  if(e!==overflow)throw e
  warnings.push('공원 경계가 복잡해 개별 시설물 검토를 중단했어요.')
 }
 const pct=facilityM2!=null&&areaM2?facilityM2*100/areaM2:null
 if(area.source==='osm')warnings.push('OSM 경계와 공원명만으로 법정 유형과 결정면적을 확정할 수 없어요.')
 if(area.clipped)warnings.push('공원 경계가 잘려 있어요. 전체 공원 자료로 규모와 시설 비율을 다시 확인하세요.')
 else{
  if(r.minM2&&areaM2<r.minM2)warnings.push('일반 면적 기준에 미달해요. 관련 예외와 결정조서를 확인하세요.')
  if(pct!=null){
   if(pct>100+1e-8)warnings.push('시설부지 입력값이 공원 전체 면적을 초과해요.')
   if(r.maxPct!=null&&pct>r.maxPct+1e-8)warnings.push('공원시설 부지면적 비율이 일반 상한을 초과해요.')
   if(r.minPct!=null&&pct<r.minPct-1e-8)warnings.push('공원시설 부지면적 비율이 일반 하한에 미달해요.')
  }
 }
 return {areaM2,facilityM2,pct,manual,rule:r,warnings}
}

// Local bounding box index. All intersection, connector and source searches
// share a work budget so a crop with many overlapping ways fails as a whole.
function index(rows,count){
 if(!rows.length)return ()=>{}
 function tree(list){
  const box={l:Infinity,t:Infinity,r:-Infinity,d:-Infinity}
  for(const p of list){
   box.l=Math.min(box.l,p.l);box.r=Math.max(box.r,p.r)
   box.t=Math.min(box.t,p.t);box.d=Math.max(box.d,p.d)
  }
  if(list.length<=8)return {...box,list}
  const horizontal=box.r-box.l>box.d-box.t
  list.sort(horizontal?(a,b)=>a.l+a.r-b.l-b.r:(a,b)=>a.t+a.d-b.t-b.d)
  const n=list.length>>1
  return {...box,left:tree(list.slice(0,n)),right:tree(list.slice(n))}
 }
 const root=tree(rows.slice())
 return (box,margin,visit)=>{
  function query(node){
   count()
   if(!touches(node,box,margin))return
   if(node.list){
    count(node.list.length)
    for(const item of node.list)if(touches(item,box,margin))visit(item)
   }else{query(node.left);query(node.right)}
  }
  query(root)
 }
}
function project(p,{a,b}){
 const u=b[0]-a[0],v=b[1]-a[1]
 const k=((p[0]-a[0])*u+(p[1]-a[1])*v)/(u*u+v*v||1)
 return mix(a,b,Math.max(0,Math.min(1,k)))
}
// Closest points lie at a crossing or at the projection of an endpoint.
function closest(a,b){
 const hit=intersect(a,b)
 if(hit)return {from:hit,to:hit,length:0}
 let best
 function tryPair(from,to){
  const length=dist(from,to)
  if(!best||length<best.length)best={from,to,length}
 }
 for(const p of [a.a,a.b])tryPair(p,project(p,b))
 for(const p of [b.a,b.b])tryPair(project(p,a),p)
 return best
}
function offset(points,normals,shift){
 return points.map(([x,y],i)=>{
  const a=normals[i-1]||normals[i],b=normals[i]||a
  const ratio=shift/Math.max(.5,1+a[0]*b[0]+a[1]*b[1])
  return [x+ratio*(a[0]+b[0]),y+ratio*(a[1]+b[1])]
 })
}
function geometry(scene,plan){
 const ways=[],barriers=[],buildings=[]
 let inferredRoads=0,excluded=0
 function line(points,meta={}){
  const layer=meta.layer||(meta.bridge?1:meta.tunnel?-1:0)
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i]
   if(dist(a,b)<.1)continue
   if(ways.length>=70000)throw overflow
   ways.push({...edge(a,b),layer,id:ways.length,meta,cuts:[a,b],
    first:i===1,last:i===points.length-1})
  }
 }
 for(const p of plan.paths||[]){
  if(['cycleway','bridleway'].includes(p.kind)){excluded++;continue}
  line(p.points,p)
 }
 for(const water of plan.areas||[])if(water.kind==='water'){
  for(const ring of [water.points,...water.holes||[]])edges(ring,e=>barriers.push({...e,water:true}))
 }
 function road({points,widthMm=7200,walks,crossings,roadClass}){
  if(!walks?.left&&!walks?.right&&widthMm<6000&&(!roadClass||roadClass==='local')){
   line(points,{kind:'shared'})
   inferredRoads++
  }else for(let i=1;i<points.length;i++)barriers.push(edge(points[i-1],points[i]))
  if(!walks&&!crossings?.length)return
  const along=[0],normals=[]
  for(let i=1;i<points.length;i++){
   const a=points[i-1],b=points[i],len=dist(a,b)||1
   along.push(along.at(-1)+len)
   normals.push([(a[1]-b[1])/len,(b[0]-a[0])/len])
  }
  const bank=side=>(widthMm+(walks?.[side]?.walkWidthMm||0))/2
  if(walks?.left)line(offset(points,normals,-bank('left')),{kind:'walk'})
  if(walks?.right)line(offset(points,normals,bank('right')),{kind:'walk'})
  for(const c of crossings||[]){
   const at=c.at*along.at(-1)
   let i=0
   while(i+2<along.length&&at>along[i+1])i++
   const p=mix(points[i],points[i+1],(at-along[i])/(along[i+1]-along[i]))
   const end=d=>[p[0]+normals[i][0]*d,p[1]+normals[i][1]*d]
   line([end(-bank('left')),end(bank('right'))],{crossing:true})
  }
 }
 function building(id,points){
  const b=bounds(points)
  buildings.push({id,points,point:[(b.l+b.r)/2,(b.t+b.d)/2]})
 }
 for(const [i,s] of (scene.mapShapes||[]).entries()){
  if(s.kind==='road')road(s)
  if(s.kind==='building')building(s.assetId||s.id||'mapshape/'+i,s.points)
 }
 for(const o of scene.objects||[]){
  const opt=o.options||{},[x,y]=o.position
  const angle=((o.rotation||0)+(opt.mapAngleDeg||0))*Math.PI/180,c=Math.cos(angle),s=Math.sin(angle)
  const point=(u,v)=>[x+c*u-s*v,y+s*u+c*v]
  const width=opt.roadWidthMm||7200
  if(o.code==='road.straight'||o.code==='road.alley'){
   const [w,d]=globalThis.ATLAS?.items?.[o.code]?.design?.dimensions||(o.code==='road.alley'?[6000,3600]:[7200,7200])
   const length=opt.lengthMm||w*(opt.repeat||1)
   road({points:[point(-length/2,0),point(length/2,0)],widthMm:opt.roadWidthMm||d,roadClass:opt.roadClass})
  }else if(o.code==='sidewalk.paving'&&!opt.site){
   const a=(opt.lengthMm||3000*(opt.repeat||1))/2,b=(opt.walkWidthMm||3000)/2
   line([point(-a,0),point(a,0)],{kind:'walk'})
   for(let u=opt.lengthMm?0:1500-a;u<a;u+=opt.lengthMm||3000)line([point(u,-b),point(u,b)],{kind:'walk'})
  }else if(['crossing.zebra','crossing.assembly'].includes(o.code)){
   line([point(0,-width/2-1500),point(0,width/2+1500)],{crossing:true})
  }else if(o.code==='road.intersection.four_way'&&globalThis.AtlasGround){
   for(let i=0;i<4;i++){
    const a=AtlasGround.arm(o,i),pad=a.h+1500
    const pos=(u,v)=>point(...Recipes.rot([u,v],i*90).slice(0,2))
    barriers.push(edge(pos(0,0),pos(a.end,0)))
    for(const k of [-pad,pad])line([pos(pad,k),pos(a.end,k)],{kind:'walk'})
    if(a.enabled)line([pos(a.center,-pad),pos(a.center,pad)],{crossing:true})
    if(i<2&&a.diagonalEnabled)line([pos(-pad,-pad),pos(pad,pad)],{crossing:true})
   }
  }else if(globalThis.AtlasRoundabout?.is(o)){
   const {ways:own,barriers:middle}=AtlasRoundabout.network(o)
   for(const {points,...tags} of own)line(points,tags)
   for(const [a,b] of middle)barriers.push(edge(a,b))
  }else if(globalThis.AtlasConstraints?.isBuilding(o)??/^building\.(house|villa|commercial|apartment|office|industrial|school|construction)$/.test(o.code)){
   const dims=globalThis.ATLAS?.items?.[o.code]?.design?.dimensions
   const a=(opt.widthMm||dims?.[0]||0)/2,b=(opt.depthMm||dims?.[1]||0)/2
   building(o.instanceId,[point(-a,-b),point(a,-b),point(a,b),point(-a,b)])
  }
 }
 return {ways,barriers,buildings,inferredRoads,excluded}
}

// Multi-source Dijkstra. The two scenarios use exactly the same graph and
// building anchors. Only the available park entrances change.
function distances(nodes,seeds){
 const cost=new Float64Array(nodes.length).fill(Infinity),next=[],owner=[],heap=[]
 function relax(id,value,prev,gate){
  if(value>=cost[id])return
  cost[id]=value;next[id]=prev;owner[id]=gate
  let i=heap.length
  while(i&&heap[(i-1)>>1].value>value){
   heap[i]=heap[(i-1)>>1];i=(i-1)>>1
  }
  heap[i]={id,value}
 }
 for(const gate of seeds)relax(gate.id,gate.cost,-1,gate)
 while(heap.length){
  const {id,value}=heap[0],tail=heap.pop()
  if(heap.length){
   let i=0
   while(2*i+1<heap.length){
    let j=2*i+1
    if(j+1<heap.length&&heap[j+1].value<heap[j].value)j++
    if(tail.value<=heap[j].value)break
    heap[i]=heap[j];i=j
   }
   heap[i]=tail
  }
  if(value!==cost[id])continue
  for(const [other,w] of nodes[id].links)relax(other,value+w,id,owner[id])
 }
 return {cost,next,owner}
}

const key=p=>Math.round(p[0])+','+Math.round(p[1])
function grade(incline){
 const m=String(incline||'').trim().match(/^[+-]?(\d+(?:\.\d+)?)\s*(%|°)?$/)
 if(!m)return null
 return m[2]==='°'?Math.abs(Math.tan(Number(m[1])*Math.PI/180)):Number(m[1])/100
}

function network(scene,plan,report){
 const {ways,barriers,buildings,inferredRoads,excluded}=geometry(scene,plan)
 const parks=(plan.areas||[]).filter(a=>a.kind==='park'),notes=report.warnings
 const count=budget(6000000),samples=budget(300000)
 const search=index(ways,count),obstacles=index(barriers,count)
 const terrain=scene.terrain&&globalThis.AtlasTerrain
 const height=p=>terrain?.height(scene.terrain,p)||0
 const walls=[]
 for(const b of buildings)edges(b.points,e=>walls.push({...e,building:b}))
 const blocks=index(walls,count)
 function blocked(line,crossing=false){
  let hit=false
  obstacles(line,0,e=>{
   if(!hit&&(!crossing||e.water)&&intersect(line,e))hit=true
  })
  return hit
 }
 // Do not attach an entrance through a wall, across a stream or through the
 // central reservation of a divided road. A marked crossing is its own edge.
 function connector(from,to,building){
  if(dist(from,to)<.5)return true
  const line=edge(from,to)
  if(blocked(line))return false
  let hit=false
  blocks(line,0,e=>{
   if(!hit&&building!==e.building&&intersect(line,e))hit=true
  })
  return !hit
 }
 const countCuts=budget(250000)
 function cut(e,p){
  countCuts()
  e.cuts.push(p)
 }
 // At-grade crossings and T junctions subdivide the actual segments.
 // A bridge or tunnel meets the surface only where its ends join a way.
 for(const a of ways)search(a,0,b=>{
  if(b.id<=a.id||a.layer!==b.layer)return
  const p=intersect(a,b)
  if(p){cut(a,p);cut(b,p);return}
  for(const v of [a.a,a.b])if(dist(v,project(v,b))<.5)cut(b,v)
  for(const v of [b.a,b.b])if(dist(v,project(v,a))<.5)cut(a,v)
 })
 const entrances=plan.entrances||[],gates=[],anchors=[]
 const gateIndex=index(entrances.map(p=>edge(p,p)),count)
 function nearest(segments,radius,building,hits){
  let best
  for(const side of segments)search(side,radius,way=>{
   if(way.layer)return
   const pair=closest(side,way)
   if(pair.length>radius||best&&pair.length>=best.length&&(!hits||pair.length>.5))return
   if(way.meta.crossing&&Math.min(dist(pair.to,way.a),dist(pair.to,way.b))>.5)return
   if(!connector(pair.from,pair.to,building))return
   const result={...pair,way}
   if(hits&&pair.length<=.5)hits.set(key(pair.to),result)
   if(!best||pair.length<best.length)best=result
  })
  return best
 }
 function connect(pair,park,estimated){
  if(!pair)return
  cut(pair.way,pair.to)
  gates.push({...pair,park,estimated})
 }
 let noGate=0,unmatched=0
 const assigned=new Set()
 for(const area of parks){
  const sides=[],given=new Map(),start=gates.length
  for(const ring of [area.points,...area.holes||[]])edges(ring,e=>{
   // A straight line created by the crop is not evidence of an entrance.
   const clipped=area.clipped&&scene.mapBounds?.some((value,i)=>e.a[i%2]===value&&e.b[i%2]===value)
   if(!clipped&&ring===area.points)sides.push(e)
   gateIndex(e,2500,p=>{
    if(dist(p.a,project(p.a,e))<=2500)given.set(key(p.a),p)
   })
  })
  if(given.size){
   for(const gate of given.values()){
    assigned.add(key(gate.a))
    const pair=nearest([gate],20000)
    if(!pair)unmatched++
    connect(pair,area,false)
   }
  }else{
   const hits=new Map()
   const best=nearest(sides,12000,null,hits)
   if(hits.size)for(const pair of hits.values())connect(pair,area,true)
   else connect(best,area,true)
  }
  if(start===gates.length)noGate++
 }
 for(const b of buildings){
  const sides=[]
  edges(b.points,e=>sides.push(e))
  const pair=nearest(sides,20000,b)
  if(pair)cut(pair.way,pair.to)
  anchors.push(pair)
 }
 const nodes=[],ids=new Map(),ends=new Map()
 function node(p,layer=0){
  const k=key(p)+'/'+layer
  if(!ids.has(k)){
   ids.set(k,nodes.length)
   nodes.push({point:p,links:[]})
  }
  return ids.get(k)
 }
 function link(a,b,w){
  if(a===b||!Number.isFinite(w))return
  nodes[a].links.push([b,w]);nodes[b].links.push([a,w])
 }
 function end(p,layer){
  const id=node(p,layer),k=key(p)
  if(ends.has(k))link(id,ends.get(k),0)
  else ends.set(k,id)
 }
 let unknown=0
 // The grade threshold is a scenario filter, not an accessibility ruling.
 // Sample the terrain along long spans as well as at the two ends.
 function length(a,b,meta={}){
  const run=dist(a,b),g=grade(meta.incline)
  if(report.stepFree&&meta.kind==='steps')return Infinity
  if(!run)return 0
  const n=terrain&&!meta.bridge&&!meta.tunnel?Math.ceil(run/10000):1
  samples(n)
  let z=height(a),sum=0
  for(let i=1;i<=n;i++){
   const next=height(mix(a,b,i/n)),dx=run/n
   const rise=Math.max(Math.abs(next-z),dx*(g||0))
   if(report.stepFree&&rise>dx*.08+.001)return Infinity
   sum+=Math.hypot(dx,rise);z=next
  }
  return sum
 }
 for(const e of ways){
  if(e.meta.incline&&grade(e.meta.incline)==null)unknown++
  if(e.first)end(e.a,e.layer)
  if(e.last)end(e.b,e.layer)
  e.cuts.sort((p,q)=>dist(e.a,p)-dist(e.a,q))
  let a=e.a
  for(const b of e.cuts){
   if(key(a)===key(b))continue
   if(e.layer||!blocked(edge(a,b),e.meta.crossing))link(node(a,e.layer),node(b,e.layer),length(a,b,e.meta))
   a=b
  }
 }
 const seeds=[]
 for(const g of gates){
  const cost=length(g.from,g.to)
  if(Number.isFinite(cost))seeds.push({id:node(g.to),cost,park:g.park,entry:g.from,estimated:g.estimated})
 }
 report.entrances=seeds.length
 report.estimated=seeds.filter(s=>s.estimated).length
 const baseline=seeds.filter(s=>!s.park.proposed)
 const after=distances(nodes,seeds)
 const before=baseline.length===seeds.length?after:distances(nodes,baseline)
 const round=mm=>Number.isFinite(mm)?Math.round(mm)/1000:null
 const routes=budget(300000)
 for(const [i,{id,point}] of buildings.entries()){
  const pair=anchors[i],row={id,point,route:[],beforeM:null,distanceM:null,parkId:null,covered:false,gained:false}
  report.buildings.push(row)
  if(!pair)continue
  const d=length(pair.from,pair.to),start=ids.get(key(pair.to)+'/0')
  if(start==null||!Number.isFinite(d))continue
  row.beforeM=round(before.cost[start]+d)
  row.distanceM=round(after.cost[start]+d)
  if(row.distanceM==null)continue
  const seed=after.owner[start]
  row.parkId=seed.park.id
  row.covered=row.distanceM<=report.limitM
  row.gained=row.covered&&(row.beforeM==null||row.beforeM>report.limitM)
  function append(p){
   if(!row.route.length||dist(row.route.at(-1),p)>.5){
    routes()
    row.route.push(p)
   }
  }
  append(pair.from)
  for(let j=start;j!==-1;j=after.next[j])append(nodes[j].point)
  append(seed.entry)
 }
 if(!buildings.length)notes.push('분석 범위에 건물이 없어요.')
 if(!parks.length)notes.push('기존 또는 계획 공원 경계가 필요해요.')
 if(!ways.length)notes.push('보행로·보도·보행 가능한 골목이 없어요.')
 if(assigned.size<entrances.length)notes.push('공원 경계에서 2.5m를 넘는 출입구는 제외했어요.')
 if(noGate||unmatched)notes.push('보행망과 이어지지 않은 공원 '+noGate+'곳, 연결하지 못한 출입구 '+unmatched+'곳이 있어요.')
 if(report.estimated)notes.push('출입구가 없는 공원은 경계와 길의 교점 또는 12m 이내 최단 연결점을 출입구로 추정했어요.')
 if(inferredRoads)notes.push('보도가 없는 폭 6m 미만 국지도로를 보행 가능한 골목으로 추정했어요.')
 if(excluded)notes.push('보행 허용 여부가 확인되지 않은 자전거길·승마길은 제외했어요.')
 if(report.stepFree)notes.push('계단과 경사 8% 초과 구간을 제외한 탐색이에요. 실제 무장애 통행 여부는 별도 확인이 필요해요.')
 if(!terrain||unknown)notes.push('경사 수치가 없는 곳은 '+(terrain?'입력 지형':'평지')+'으로 추정해요.')
 if(scene.mapBounds||parks.some(p=>p.clipped))notes.push('선택 범위 밖의 공원과 경로가 빠져 도달 가능한 건물이 적게 나올 수 있어요.')
 notes.push('건물 외곽과 출입구에서 20m 이내의 가까운 길까지 연결을 추정했어요. 지도에 없는 출입 제한과 통행 여건을 확인하세요.')
 report.total=buildings.length
 report.existing=report.buildings.filter(b=>b.beforeM!=null&&b.beforeM<=report.limitM).length
 report.covered=report.buildings.filter(b=>b.covered).length
 report.gained=report.covered-report.existing
 report.missing=report.total-report.covered
 report.unlinked=report.buildings.filter(b=>b.distanceM==null).length
 return report
}
function analyze(scene,{limitM=500,stepFree=false}={}){
 const make=()=>({total:0,existing:0,covered:0,gained:0,missing:0,unlinked:0,entrances:0,estimated:0,
  limitM:Number.isFinite(limitM)&&limitM>=0?limitM:500,stepFree:!!stepFree,warnings:[],buildings:[]})
 try{return network(scene,scene.parkPlan||{},make())}
 catch(e){
  if(e!==overflow)throw e
  return {...make(),incomplete:true,warnings:['보행망이 복잡해 계산을 중단했어요. 구역을 줄여 다시 분석하세요.']}
 }
}
return {types,rule,check,analyze,areaOf}
})()
