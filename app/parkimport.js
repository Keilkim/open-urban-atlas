// Survey geometries stay in the map's metre frame until the user chooses a
// crop. Only read()'s public drawing parameters can enter a saved scene.
globalThis.AtlasParkImport=(()=>{
'use strict'
const widths={path:1500,footway:2000,track:3000,steps:1800,pedestrian:4000,cycleway:2500,bridleway:2500}
const pathKinds=new Set(Object.keys(widths))
const areaKinds=new Set(['park','wood','grass','water','playground','pitch','reserve','facility','protected'])
const record=v=>v&&typeof v==='object'&&!Array.isArray(v)
const int=(v,min,max)=>Number.isSafeInteger(v)&&v>=min&&v<=max
const safe=(v,n)=>typeof v==='string'&&v.length>0&&v.length<=n&&!/[\x00-\x1f\x7f-\x9f]/.test(v)
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1]
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
const signed=r=>r.reduce((v,p,i)=>v+cross(r[0],r.at(i-1),p),0)
const flag=v=>v!=null&&!/^(no|false|0|)$/i.test(v)
function invalid(){throw Error('공원과 산책로의 좌표, 경계 또는 속성을 확인하세요.')}
function limit(){throw Error('공원과 산책로가 너무 복잡합니다. 더 작은 구역을 선택하세요.')}
function inside(r,[x,y]){
 let hit=false
 for(let i=0,j=r.length-1;i<r.length;j=i++){
  const [u,v]=r[i],[a,b]=r[j]
  if((v>y)!==(b>y)&&x<(a-u)*(y-v)/(b-v)+u)hit=!hit
 }
 return hit
}
function contains(area,p){
 return inside(area.points,p)&&!area.holes?.some(r=>inside(r,p))
}
// Sweep edges along x, testing only pairs with overlapping boxes. Reject
// self-intersection, boundary contact and nested holes before measuring areas.
function validArea({points,holes=[]}){
 const edges=[]
 for(const [i,r] of [points,...holes].entries()){
  if(r.length<3||!signed(r))return false
  if(i&&(!inside(points,r[0])||holes.some(h=>r!==h&&inside(h,r[0]))))return false
  for(let k=0;k<r.length;k++){
   const a=r.at(k-1),b=r[k],c=r[(k+1)%r.length]
   if(same(a,b)||!cross(a,b,c)&&(b[0]-a[0])*(c[0]-b[0])+(b[1]-a[1])*(c[1]-b[1])<0)return false
   edges.push({a,b,x:Math.min(a[0],b[0]),u:Math.max(a[0],b[0]),y:Math.min(a[1],b[1]),v:Math.max(a[1],b[1])})
  }
 }
 edges.sort((a,b)=>a.x-b.x)
 for(let i=0;i<edges.length;i++){
  const e=edges[i],{a,b}=e
  for(let j=i+1;j<edges.length&&edges[j].x<=e.u;j++){
   const {a:c,b:d,y,v}=edges[j]
   if(v<e.y||y>e.v||a===d||b===c)continue
   if(Math.sign(cross(a,b,c))*Math.sign(cross(a,b,d))<=0&&
      Math.sign(cross(c,d,a))*Math.sign(cross(c,d,b))<=0)return false
  }
 }
 return true
}
function read(plan){
 if(!record(plan)||![plan.areas,plan.paths,plan.entrances].every(Array.isArray))invalid()
 if(plan.areas.length>1200||plan.paths.length>2000||plan.entrances.length>2000)limit()
 const ids=new Set()
 let count=0
 function point(p){
  if(++count>45000)limit()
  if(!Array.isArray(p)||p.length!==2||!int(p[0],-1e7,1e7)||!int(p[1],-1e7,1e7))invalid()
  return [p[0],p[1]]
 }
 function line(points){
  if(!Array.isArray(points)||points.length<2)invalid()
  if(points.length>4096)limit()
  const out=Array.from(points,point)
  if(out.some((p,i)=>i&&same(p,out[i-1])))invalid()
  return out
 }
 function item(row,path){
  if(!record(row))invalid()
  const {id,kind}=row
  if(typeof id!=='string'||!/^[a-zA-Z0-9_-]{1,80}$/.test(id)||ids.has(id)||
     !(path?pathKinds:areaKinds).has(kind))invalid()
  ids.add(id)
  const result={id,kind,points:line(row.points)}
  function copy(key,test){
   if(!Object.hasOwn(row,key))return
   if(!test(row[key]))invalid()
   result[key]=row[key]
  }
  if(path){
   if(!int(row.widthMm,200,30000))invalid()
   result.widthMm=row.widthMm
   copy('surface',v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,40}$/.test(v))
   copy('incline',v=>safe(v,20))
   copy('layer',v=>int(v,-10,10))
   for(const k of ['bridge','tunnel','crossing'])copy(k,v=>v===true)
  }else{
   if(Object.hasOwn(row,'holes')){
    if(!Array.isArray(row.holes)||row.holes.length>128)invalid()
    if(row.holes.length)result.holes=Array.from(row.holes,line)
   }
   if(!validArea(result))invalid()
   copy('name',v=>safe(v,80))
   copy('type',v=>safe(v,40))
   copy('source',v=>['osm','plan','local'].includes(v))
   copy('facilityMm2',v=>int(v,0,4e14))
   for(const k of ['clipped','proposed'])copy(k,v=>v===true)
  }
  return result
 }
 return {areas:Array.from(plan.areas,r=>item(r,false)),paths:Array.from(plan.paths,r=>item(r,true)),
  entrances:Array.from(plan.entrances,point)}
}

// UPIS UQ153 uses UQT200 as the parent. Do not assign a legal subtype
// from a display name, polygon size, or a different vintage of numeric codes.
// https://data.seoul.go.kr/dataList/OA-21129/S/1/datasetView.do
const codes={UQT205:'소공원',UQT210:'어린이공원',UQT220:'근린공원'}
const names=['국가도시공원','소공원','어린이공원','근린공원','근린생활권 근린공원','도보권 근린공원',
 '도시지역권 근린공원','광역권 근린공원','역사공원','문화공원','수변공원','묘지공원','체육공원',
 '도시농업공원','방재공원','조례로 정하는 공원']
const compact=s=>s.toLowerCase().replace(/[\s:_()·-]/g,'')
function fields(raw){
 const row=new Map()
 for(const [k,v] of Object.entries(raw)){
  if(typeof v==='string'||typeof v==='number')row.set(compact(k),String(v).trim())
 }
 return (...keys)=>keys.map(k=>row.get(compact(k))).find(v=>v)
}
function metadata(get){
 const result={}
 const name=get('공원명','공원명칭','시설명','라벨명','LBL_NM','DGM_NM','parkName','name:ko','name','명칭')
 if(safe(name,80))result.name=name
 const category=get('공원세분','공원세부유형','공원구분','공원유형','공원종류','공원분류','시설세분','parkType','parkClass','legalType',
  '법정유형','시설의세분','도형중분류명','시설구분','세분','종류','type','class','kind')
 const code=get('FIG_ATRB_CD','FIG_MCLS_CD','FIG_MCL_CD','FIG_MID_CD','DGM_AR_CODE','도형속성코드',
  '도형중분류코드','공원구분코드','공원코드','시설코드','parkCode','code')?.toUpperCase()
 const token=compact(category||'')
 const type=names.find(n=>compact(n)===token)||names.find(n=>n.endsWith(' 근린공원')&&
  (compact(n).split('근린공원')[0]===token||'근린공원'+compact(n).split('근린공원')[0]===token))
 if(type)result.type=type
 else if(Object.hasOwn(codes,code))result.type=codes[code]
 else if(Object.hasOwn(codes,category))result.type=codes[category]
 const size=get('공원시설부지면적','공원시설부지면적㎡','시설부지면적','시설부지면적㎡','공원시설면적','공원시설면적㎡',
  '시설면적','시설면적㎡','facilityAreaM2','facilityM2')
 const mm=get('facilityMm2')
 if(size||mm){
  const area=mm?Number(mm):Math.round(Number(size.replaceAll(',',''))*1e6)
  if(int(area,0,4e14))result.facilityMm2=area
 }
 if(result.type||/^UQT2\d\d$/.test(code)||get('FIG_LCLS_CD','FIG_LCL_CD','FIG_LRG_CD','도형대분류코드')==='UQT200'||
    category==='공원'||category==='도시공원'||get('시설종류','시설분류')==='공원')result.source='plan'
 return result
}
function describe(raw,osm=false){
 const get=fields(raw),meta=metadata(get)
 const {leisure,natural,landuse,waterway,boundary}=raw
 let kind
 if(raw.area==='no')return
 if(get('공원구분','공원유형','구역명','용도구역','type','kind')==='도시자연공원구역'){
  kind='reserve';meta.source='plan'
 }
 else if(meta.source||leisure==='park'||leisure==='garden'||landuse==='recreation_ground')kind='park'
 else if(natural==='wood'||landuse==='forest')kind='wood'
 else if(natural==='grassland'||['grass','meadow','village_green'].includes(landuse))kind='grass'
 else if(natural==='water'||raw.water||waterway==='riverbank'||['reservoir','basin'].includes(landuse))kind='water'
 else if(leisure==='playground'||leisure==='pitch')kind=leisure
 else if(leisure==='nature_reserve'||['national_park','protected_area'].includes(boundary))kind='protected'
 else if(['fitness_station','sports_centre','swimming_pool'].includes(leisure))kind='facility'
 else if(areaKinds.has(raw.kind))kind=raw.kind
 else if(areaKinds.has(raw.type))kind=raw.type
 if(!kind)return
 if(flag(raw.proposed)||get('상태')==='계획')meta.proposed=true
 return {kind,source:osm?'osm':'local',...meta}
}

// Intersect each ring with the crop. Cancel opposing runs on the four crop
// edges before tracing rings: a clipped bay can split into two islands, and
// a cut through a hole must produce a notch instead of an enclosed hole.
function clipRing(points,box){
 for(let i=0;i<4&&points.length;i++){
  const axis=i%2,k=box[i],keep=p=>i<2?p[axis]>=k:p[axis]<=k
  const out=[]
  let a=points.at(-1)
  for(const b of points){
   if(keep(a)!==keep(b)){
    const t=(k-a[axis])/(b[axis]-a[axis])
    const d=a[1-axis]+t*(b[1-axis]-a[1-axis])
    out.push(axis?[d,k]:[k,d])
   }
   if(keep(b))out.push(b)
   a=b
  }
  points=out
 }
 return points
}
function cropArea(area,box,project){
 const rings=[area.points,...area.holes||[]],edges=new Map(),borders=box.map(()=>new Map())
 const bounds=project(box).concat(project(box.slice(2)))
 const clipped=rings.some(r=>r.some(([x,y])=>x<box[0]-1e-6||x>box[2]+1e-6||y<box[1]-1e-6||y>box[3]+1e-6))
 function edge(a,b){
  const k=a.join()
  if(!edges.has(k))edges.set(k,[])
  edges.get(k).push(b)
 }
 for(const [i,source] of rings.entries()){
  const points=clipRing(source,box).map(project)
  if(points.length<3)continue
  const twice=signed(points)
  if(!twice)continue
  if((twice<0)!==!!i)points.reverse()
  for(let j=0;j<points.length;j++){
   const a=points.at(j-1),b=points[j]
   if(same(a,b))continue
   const k=bounds.findIndex((n,index)=>a[index%2]===n&&b[index%2]===n)
   if(k<0){edge(a,b);continue}
   const map=borders[k],t=1-k%2
   map.set(a[t],(map.get(a[t])||0)+1)
   map.set(b[t],(map.get(b[t])||0)-1)
  }
 }
 for(const [i,map] of borders.entries()){
  const at=v=>i%2?[v,bounds[i]]:[bounds[i],v]
  let from,depth=0
  for(const [to,delta] of [...map].sort((a,b)=>a[0]-b[0])){
   if(depth>0)edge(at(from),at(to))
   if(depth<0)edge(at(to),at(from))
   depth+=delta;from=to
  }
 }
 const pieces=[],holes=[]
 for(const [key,list] of edges)while(list.length){
  const ring=[key.split(',').map(Number)]
  let p=list.pop()
  while(!same(p,ring[0])){
   ring.push(p)
   if(ring.length>4096)limit()
   p=edges.get(p.join())?.pop()
   if(!p)invalid()
  }
  if(!signed(ring))continue
  if(signed(ring)<0)holes.push(ring)
  else pieces.push({...area,points:ring,holes:[],...clipped&&{clipped:true}})
 }
 for(const hole of holes){
  const owner=pieces.find(a=>inside(a.points,hole[0]))
  if(!owner)invalid()
  owner.holes.push(hole)
 }
 return pieces
}
function settings(tags){
 const kind=tags.highway
 const size=(tags.width||tags.est_width||'').toString().trim().match(/^(\d*\.?\d+)\s*(cm|mm|m|ft|')?$/i)
 const unit=size?.[2]?.toLowerCase()
 const mm=size?Math.round(Number(size[1])*(unit==='cm'?10:unit==='mm'?1:unit==='ft'||unit==="'"?304.8:1000)):0
 const item={kind,widthMm:mm?Math.min(30000,Math.max(200,mm)):widths[kind]}
 const surface=tags.surface||tags.material
 if(typeof surface==='string'&&/^[a-zA-Z0-9_-]{1,40}$/.test(surface))item.surface=surface
 if(safe(tags.incline,20))item.incline=tags.incline
 if(flag(tags.bridge))item.bridge=true
 if(flag(tags.tunnel))item.tunnel=true
 if(tags.crossing!=='no'&&(tags.footway==='crossing'||flag(tags.crossing)))item.crossing=true
 if(tags.layer!=null&&int(Number(tags.layer),-10,10))item.layer=Number(tags.layer)
 return item
}
const gate=t=>flag(t['park:entrance'])||flag(t.entrance)||/^(gate|entrance|kissing_gate|swing_gate|lift_gate)$/.test(t.barrier)
function atGate(r,p){
 // OSM building entrances are frequent. Only accept generic gates within
 // two metres of an actual park boundary, including an inner boundary.
 return r.some((b,i)=>{
  const a=r.at(i-1),dx=b[0]-a[0],dy=b[1]-a[1],x=p[0]-a[0],y=p[1]-a[1]
  const t=Math.max(0,Math.min(1,(dx*x+dy*y)/(dx*dx+dy*dy||1)))
  return (x-t*dx)**2+(y-t*dy)**2<=4
 })
}
function convert(data,crop){
 const {x,y,w,h}=crop
 if(![x,y,w,h].every(Number.isFinite)||w<=0||h<=0||Math.max(w,h)>20000)invalid()
 const box=[x,y,x+w,y+h],areas=[],paths=[],entrances=[]
 const project=([u,v])=>[Math.round((u-x-w/2)*1000)+0,Math.round((v-y-h/2)*1000)+0]
 const parks=[]
 for(const a of data.areas||[]){
  if(!a.points?.length)continue
  if(a.kind==='park'||a.kind==='reserve'||a.kind==='protected')parks.push(a)
  for(const piece of cropArea(a,box,project)){
   areas.push({...piece,id:'area-'+(areas.length+1)})
   if(areas.length>1200)limit()
  }
 }
 for(const {points,tags} of data.roads||[]){
  if(!pathKinds.has(tags?.highway)||tags.area==='yes')continue
  const options=settings(tags)
  let part=[]
  function flush(){
   if(part.length>=2)paths.push({...options,id:'path-'+(paths.length+1),points:part})
   if(paths.length>2000)limit()
   part=[]
  }
  for(let i=1;i<points.length;i++){
   const segment=globalThis.AtlasMapLayout.clip(points[i-1],points[i],box)
   if(!segment){flush();continue}
   const [a,b]=segment.map(project)
   if(same(a,b))continue
   if(part.length&&(!same(part.at(-1),a)||part.length>=4096))flush()
   if(!part.length)part.push(a)
   part.push(b)
  }
  flush()
 }
 const seen=new Set()
 for(const {point,tags,isPoint} of data.features||[]){
  if(!isPoint||!gate(tags)||tags.entrance==='no'||tags.building&&tags.building!=='no')continue
  if(point[0]<x||point[1]<y||point[0]>x+w||point[1]>y+h)continue
  if(!flag(tags['park:entrance'])&&tags.entrance!=='park'&&
     !parks.some(p=>atGate(p.points,point)||p.holes?.some(h=>atGate(h,point))))continue
  const local=project(point),key=local.join()
  if(!seen.has(key)){entrances.push(local);seen.add(key)}
  if(entrances.length>2000)limit()
 }
 return read({areas,paths,entrances})
}

// A CSV is a register, not a polygon. A name alone cannot identify a park.
// Match once using WGS84 coordinates inside the boundary and a compatible
// name. Never construct a radius from the reported area or overwrite a tie.
function csvRows(text){
 if(typeof text!=='string'||text.length>15000000)limit()
 text=text.replace(/^\uFEFF/,'')
 const out=[]
 let row=[],value='',quoted=false
 for(let i=0;i<=text.length;i++){
  const c=text[i]
  if(c==='"'){
   if(quoted&&text[i+1]==='"'){value+='"';i++}
   else quoted=!quoted
  }else if(!quoted&&(c===','||c==='\r'||c==='\n'||c==null)){
   row.push(value.trim());value=''
   if(row.length>256||out.length>50000)limit()
   if(c!==','){
    if(row.some(Boolean))out.push(row)
    row=[]
   }
  }else value+=c
 }
 if(quoted||out.length<2)throw Error('표의 열 제목, 따옴표와 행을 확인하세요.')
 return out
}
const matchesName=(a,b)=>!a||!b||compact(a)===compact(b)
function register(base,text){
 const [keys,...rows]=csvRows(text)
 const areas=base.areas.slice(),matches=new Map()
 const parks=areas.map((a,i)=>({a,i})).filter(({a})=>a.kind==='park')
 if(!parks.length)throw Error('공원 경계가 있는 지도를 먼저 여세요. 표만으로는 경계를 만들 수 없습니다.')
 for(const values of rows){
  const get=fields(Object.fromEntries(keys.map((k,i)=>[k,values[i]])))
  const lon=Number(get('경도','longitude','lon','lng','WGS84경도')),lat=Number(get('위도','latitude','lat','WGS84위도'))
  if(!(Math.abs(lon)<=180&&Math.abs(lat)<=90))continue
  const p=base.project([lon,lat])
  if(p[0]<0||p[1]<0||p[0]>base.w||p[1]>base.h)continue
  const info=metadata(get)
  if(!info.type&&info.facilityMm2==null)continue
  const candidates=parks.filter(({a})=>matchesName(a.name,info.name)&&contains(a,p))
  if(candidates.length!==1)continue
  const {i}=candidates[0]
  matches.set(i,matches.has(i)?null:info)
 }
 let count=0
 for(const [i,info] of matches)if(info){
  areas[i]={...areas[i],...info,source:'plan'}
  count++
 }
 if(!count)throw Error('일치하는 공원이 없습니다. 공원명·공원구분·경도·위도와 경계 안의 위치를 확인하세요.')
 return {data:{...base,areas},note:'공원 '+count+'곳 연결 · 미연결 '+(rows.length-count)+'행'}
}
function overlay(base,extra){
 if(typeof extra==='string')return register(base,extra)
 const project=p=>base.project(extra.lonLat(...p))
 const inBox=points=>!points.every(p=>p[0]<0)&&!points.every(p=>p[0]>base.w)&&
  !points.every(p=>p[1]<0)&&!points.every(p=>p[1]>base.h)
 const areas=base.areas.slice(),roads=base.roads.slice(),features=base.features.slice()
 let count=0
 for(const a of extra.areas){
  const points=a.points.map(project)
  if(!inBox(points))continue
  const land={...a,points,holes:a.holes.map(h=>h.map(project))}
  // Take the planning boundary when it overlaps an unambiguous matching
  // survey. Distinct parks, even with identical names, keep separate rings.
  let target=-1
  if(a.kind==='park'){
   const matches=areas.map((b,i)=>({b,i})).filter(({b})=>b.kind==='park'&&matchesName(a.name,b.name)&&
     (contains(b,points[0])||contains(land,b.points[0])||same(points[0],b.points[0])))
   if(matches.length===1)target=matches[0].i
  }
  if(target<0)areas.push(land)
  else{
   const b=areas[target]
   areas[target]=b.source==='plan'&&a.source!=='plan'?{...land,...b}:{...b,...land}
  }
  count++
 }
 for(const r of extra.roads){
  if(!pathKinds.has(r.tags.highway))continue
  const points=r.points.map(project)
  if(inBox(points)){roads.push({...r,points});count++}
 }
 for(const f of extra.features){
  if(!f.isPoint||!gate(f.tags)&&f.tags.natural!=='tree'&&!['bench','waste_basket'].includes(f.tags.amenity))continue
  const point=project(f.point)
  if(inBox([point])){features.push({...f,point});count++}
 }
 if(!count)throw Error('현재 지도와 겹치는 공원, 숲, 산책로 또는 시설이 없습니다.')
 if(areas.length+roads.length+features.length>10000||
    areas.reduce((n,r)=>n+r.points.length+r.holes.reduce((s,h)=>s+h.length,0),0)+
    roads.reduce((n,r)=>n+r.points.length,0)>100000)limit()
 return {data:{...base,osm:base.osm||extra.osm,...(extra.openFreeMap===true?{openFreeMap:true}:{}),areas,roads,features},note:'지도에 '+count+'개 항목 반영'}
}
return {convert,read,describe,contains,overlay,pathKinds}
})()
