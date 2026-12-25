// OSM XML, Overpass JSON and WGS84 GeoJSON share a local, north-up drawing
// plane. Retain the inverse transform for inspection links at original points.
window.AtlasMapData=(()=>{
'use strict'
const maxBytes=15_000_000
const classes=new Set(('highway building building:part amenity shop tourism office leisure craft place public_transport '+
 'barrier natural man_made railway power emergency entrance historic traffic_sign crossing information '+
 'landuse water waterway aeroway boundary route sport parking advertising industrial healthcare '+
 'traffic_calming handrail kerb footway service park:entrance').split(' '))
const keys=new Set([...classes,...('building:levels height roof:shape roof:levels sidewalk incline surface lanes '+
 'indoor location level direction width est_width oneway lit crossing:markings traffic_signals cycleway bridge tunnel layer '+
 'bus shelter bench tactile_paving wheelchair step_count material area').split(' ')])
const list=v=>Array.isArray(v)?v:[]
const record=v=>v&&typeof v==='object'&&!Array.isArray(v)
const valid=([x,y])=>Number.isFinite(x)&&Number.isFinite(y)&&Math.abs(x)<=180&&Math.abs(y)<=90
const same=(a,b)=>a[0]===b[0]&&a[1]===b[1]
const osmId=v=>typeof v==='string'&&/^(node|way|relation)\/\d+$/.test(v)
const osmRef=v=>typeof v==='string'||Number.isSafeInteger(v)?String(v):null
const mentionsOSM=v=>typeof v==='string'&&/openstreetmap|\bosm\b|overpass/i.test(v)
function tooLarge(){throw Error('지도 데이터가 너무 많아요. 더 작은 구역을 선택하세요.')}
function invalid(){throw Error('위치를 읽을 수 없는 지도예요. 경도, 위도 순서로 저장한 파일이 필요해요.')}
function tagsOf(raw){
 const tags={}
 if(record(raw))for(const [key,value] of Object.entries(raw)){
  if(keys.has(key)&&(typeof value==='string'||Number.isFinite(value)||typeof value==='boolean'))
   tags[key]=String(value).slice(0,80)
 }
 return tags
}
// A multipolygon may be assembled from open ways in either direction. Omit
// an incomplete relation as a unit so a missing inner way cannot fill a lake.
function stitch(parts){
 const ends=new Map(),pending=new Set(parts),rings=[]
 const key=p=>p[0]+','+p[1]
 for(const points of parts){
  for(const p of [points[0],points.at(-1)]){
   const k=key(p)
   if(!ends.has(k))ends.set(k,[])
   ends.get(k).push(points)
  }
 }
 for(const start of parts){
  if(!pending.delete(start))continue
  const ring=start.slice()
  while(!same(ring[0],ring.at(-1))){
   const list=ends.get(key(ring.at(-1)))
   let next
   do{next=list.pop()}while(next&&!pending.delete(next))
   if(!next)return
   if(!same(next[0],ring.at(-1)))next=next.slice().reverse()
   if(ring.length+next.length>4001)tooLarge()
   ring.push(...next.slice(1))
  }
  if(ring.length<4)return
  rings.push(ring)
 }
 return rings
}
function overpass(elements,add){
 if(elements.length>50000)tooLarge()
 const nodes=new Map(),ways=new Map(),used=new Map()
 for(const e of elements){
  if(osmRef(e?.id)==null)continue
  if(e.type==='node')nodes.set(osmRef(e.id),[e.lon,e.lat])
  if(e.type==='way')ways.set(osmRef(e.id),e)
 }
 let count=0
 function coordinates(e){
  const geom=Array.isArray(e?.geometry),refs=list(geom?e.geometry:e?.nodes)
  count+=refs.length
  if(refs.length>4000||count>100000)tooLarge()
  const points=refs.map(p=>geom?p&&[p.lon,p.lat]:nodes.get(osmRef(p)))
  if(points.length>=2&&points.every(Boolean))return points
 }
 for(const e of elements){
  if(e?.type!=='relation'||!['multipolygon','boundary'].includes(e.tags?.type))continue
  const area=window.AtlasParkImport?.describe(e.tags,true)
  if(!area)continue
  const outer=[],inner=[],refs=[]
  let complete=true
  for(const m of list(e.members)){
   if(!m||m.type==='node'||!['outer','inner','',undefined].includes(m.role))continue
   const ref=osmRef(m.ref)
   const part=m.type==='way'&&coordinates(Array.isArray(m.geometry)?m:ways.get(ref))
   if(!part){complete=false;break}
   if(!part.every(valid))invalid()
   if(m.role==='inner')inner.push(part)
   else{outer.push(part);refs.push(ref)}
  }
  if(!complete||!outer.length)continue
  const shells=stitch(outer),holes=stitch(inner)
  if(!shells||!holes)continue
  const pieces=shells.map(points=>({points,holes:[]}))
  if(holes.length*shells.length>100000)tooLarge()
  for(const hole of holes){
   const parents=pieces.filter(p=>window.AtlasParkImport.contains(p,hole[0]))
   if(parents.length!==1){complete=false;break}
   parents[0].holes.push(hole)
  }
  if(!complete)continue
  for(const ref of refs)used.set(ref,area.kind)
  for(const [i,p] of pieces.entries())
   add('Polygon','relation/'+e.id+'-'+i,tagsOf(e.tags),p.points,p.holes,area)
 }
 for(const [i,e] of elements.entries()){
  if(!record(e?.tags))continue
  const tags=tagsOf(e.tags)
  if(!Object.keys(tags).some(k=>classes.has(k)))continue
  const id=osmRef(e.id)??'item-'+i
  if(e.type==='node')add('Point','node/'+id,tags,[[e.lon,e.lat]])
  if(e.type!=='way')continue
  const points=coordinates(e)
  // A cropped/partial way can be missing nodes. Never bridge a gap or
  // close a polygon across unknown geometry.
  if(!points)continue
  const area=tags.building||tags.area==='yes'||!tags.highway&&same(points[0],points.at(-1))
  const land=area&&window.AtlasParkImport?.describe(e.tags,true)
  if(land&&used.get(id)===land.kind)continue
  add(area?'Polygon':'LineString','way/'+id,tags,points,[],land)
 }
}
function geojson(input,add,openFreeMap){
 const rows=input.type==='FeatureCollection'?list(input.features):[input]
 if(rows.length>50000)tooLarge()
 let osm=openFreeMap||[input.source,input.copyright,input.attribution,input.generator].some(mentionsOSM)
 for(const [i,e] of rows.entries()){
  const g=e?.type==='Feature'?e.geometry:e
  if(!record(g)||typeof g.type!=='string'||!Array.isArray(g.coordinates))continue
  const props=e.properties||{},raw=record(props.tags)?props.tags:props
  const key=e.id??props['@id']??props.id
  if(osmId(key)||osmId(props['@id'])||props.osm_id!=null||mentionsOSM(props.source)||mentionsOSM(raw.source))osm=true
  const id=typeof key==='string'&&/^[\w./-]{1,80}$/.test(key)?key:'feature/'+i
  const tags=tagsOf(raw)
  const type=g.type.replace(/^Multi/,'')
  const parts=g.type===type?[g.coordinates]:g.coordinates
  if(!['LineString','Polygon','Point'].includes(type))continue
  if(parts.length>10000)tooLarge()
  const land=type==='Polygon'&&window.AtlasParkImport?.describe(raw,osm)
  // UPIS exports include plazas and infrastructure alongside parks. Do
  // not turn polygons with an unhandled facility designation into houses.
  const planned=type==='Polygon'&&Object.keys(raw).some(k=>
   /^(FIG_.*_CD|DGM_?AR_?CODE|도형.*코드|시설종류|시설세분|공원구분|공원유형)$/i.test(k)||
   typeof raw[k]==='string'&&/^UQT\d{3}$/i.test(raw[k]))
  const category=raw.kind||raw.type
  if(type==='LineString'&&!tags.highway&&window.AtlasParkImport?.pathKinds.has(category))tags.highway=category
  if(type==='Point'&&category==='entrance')tags['park:entrance']='yes'
  // Only infer roads/footprints for plain geometry. A park or a waterway
  // should not silently become a building or road.
  if(!land&&!planned&&!Object.keys(tags).some(k=>classes.has(k))&&!raw.type&&!raw.class&&!raw.category&&!raw.kind){
   if(type==='LineString')tags.highway='unclassified'
   if(type==='Polygon')tags.building='yes'
  }
  parts.forEach((part,index)=>{
   const points=type==='Point'?[part]:type==='Polygon'?list(part)[0]:part
   add(type,parts.length>1?id+'-'+index:id,tags,points,land?list(part).slice(1):[],land)
  })
 }
 return osm
}
function parse(input,bbox=input?.bbox,scale){
 if(!record(input))throw Error('OSM 또는 GeoJSON 파일을 선택하세요.')
 if(input.remark&&Array.isArray(input.elements))throw Error('OSM 조회가 끝나지 않았어요. 더 작은 구역으로 다시 시도하세요.')
 const rows=[]
 let left=Infinity,top=-Infinity,right=-Infinity,bottom=Infinity,total=0
 function add(type,id,tags,points,holes=[],land){
  if(!Array.isArray(points))invalid()
  if(holes.length>128)tooLarge()
  for(const h of holes){
   if(!Array.isArray(h)||h.length<4||!Array.isArray(h[0])||!Array.isArray(h.at(-1))||!same(h[0],h.at(-1)))invalid()
   total+=h.length
   if(h.length>4000||total>100000)tooLarge()
   if(!h.every(p=>Array.isArray(p)&&valid(p)))invalid()
  }
  total+=points.length
  if(total>100000||points.length>4000||rows.length>=10000)tooLarge()
  const building=type==='Polygon'&&tags.building&&tags.building!=='no'
  const road=type==='LineString'&&tags.highway&&tags.highway!=='no'
  if(!points.length||road&&points.length<2||building&&points.length<4)return
  if(!building&&!road&&!land&&!Object.keys(tags).some(k=>classes.has(k)))return
  for(const p of points){
   if(!Array.isArray(p)||!valid(p))invalid()
   left=Math.min(left,p[0]);right=Math.max(right,p[0])
   top=Math.max(top,p[1]);bottom=Math.min(bottom,p[1])
  }
  if(building&&!same(points[0],points.at(-1)))return
  if(land&&(points.length<4||!same(points[0],points.at(-1))))invalid()
  if(!/^[\w./-]{1,90}$/.test(id))id='feature/'+rows.length
  rows.push({id,tags,points,building,road,type,holes,land})
 }
 const over=Array.isArray(input.elements)
 if(over)overpass(input.elements,add)
 const openFreeMap=input.openFreeMap===true||input.provider==='OpenFreeMap'
 const osm=over||geojson(input,add,openFreeMap)
 if(!rows.length)throw Error('지도에 도로, 건물, 시설이 없어요. OSM 파일이라면 위치를 포함해 내보내세요.')
 if(bbox!=null){
  if(!Array.isArray(bbox)||bbox.length!==4)invalid()
  ;[left,bottom,right,top]=bbox
  if(!valid([left,bottom])||!valid([right,top])||left>right||bottom>top)invalid()
 }
 const lat=(top+bottom)/2
 if(Math.abs(lat)>89)invalid()
 // Local WGS84 scale for short neighbourhood distances.
 const rad=lat*Math.PI/180
 const [sx,sy]=scale||[111412.84*Math.cos(rad)-93.5*Math.cos(3*rad),111132.92-559.82*Math.cos(2*rad)]
 const width=(right-left)*sx,height=(top-bottom)*sy
 const w=Math.max(40,width),h=Math.max(40,height)
 const dx=(w-width)/2,dy=(h-height)/2
 if(w>20000||h>20000)throw Error('가로와 세로가 각각 20 km 이내인 지도를 선택하세요.')
 const project=([x,y])=>[(x-left)*sx+dx,(top-y)*sy+dy]
 const result={w,h,osm,roads:[],buildings:[],features:[],areas:[],project,
  lonLat:(x,y)=>[left+(x-dx)/sx,top-(y-dy)/sy]}
 if(openFreeMap)result.openFreeMap=true
 for(const {id,tags,points,building,road,type,land,holes} of rows){
  const local=points.map(project)
  if(land&&!building)result.areas.push({...land,points:local.slice(0,-1),holes:holes.map(h=>h.slice(0,-1).map(project))})
  if(building||road){
   result[building?'buildings':'roads'].push({id,tags,points:local})
  }else{
   // Retain the inspection point separately from the drawing geometry.
   const n=local.length>1&&same(local[0],local.at(-1))?local.length-1:local.length
   let x=0,y=0
   for(let i=0;i<n;i++){x+=local[i][0];y+=local[i][1]}
   x/=n;y/=n
   if(x>=0&&x<=w&&y>=0&&y<=h)result.features.push({id,tags,isPoint:type==='Point',point:[x,y]})
  }
 }
 return result
}
function parseXML(text){
 if(typeof text!=='string'||text.length>maxBytes||/<!\s*(?:doctype|entity)/i.test(text))
  throw Error('일반 OSM XML 파일을 선택하세요.')
 const root=new DOMParser().parseFromString(text,'application/xml').documentElement
 if(root.tagName!=='osm'||root.querySelector('parsererror'))throw Error('OSM XML 형식을 확인하세요.')
 if(root.childElementCount>50000)tooLarge()
 const elements=[]
 let bbox
 const num=(node,key)=>Number(node.getAttribute(key)?.trim()||NaN)
 for(const node of root.children){
  const type=node.tagName
  if(type==='bounds')bbox=['minlon','minlat','maxlon','maxlat'].map(k=>num(node,k))
  if(type!=='node'&&type!=='way'&&type!=='relation')continue
  const e={type,id:node.getAttribute('id'),tags:Object.create(null)}
  if(type==='node'){e.lon=num(node,'lon');e.lat=num(node,'lat')}
  else if(type==='relation')e.members=[]
  else e.nodes=[]
  for(const part of node.children){
   if(part.tagName==='tag')e.tags[part.getAttribute('k')]=part.getAttribute('v')
   if(part.tagName==='nd'&&type==='way')e.nodes.push(part.getAttribute('ref'))
   if(part.tagName==='member'&&type==='relation')e.members.push({
    type:part.getAttribute('type'),ref:part.getAttribute('ref'),role:part.getAttribute('role')||''})
  }
  elements.push(e)
 }
 return parse({elements},bbox)
}
function sample(){
 const {bbox,rows}=window.ATLAS_HAEBANGCHON
 const elements=rows.map(([id,tags,coords])=>{
  const geometry=[]
  for(let i=0;i<coords.length;i+=2)geometry.push({lon:bbox[0]+coords[i]/1e7,lat:bbox[3]-coords[i+1]/1e7})
  return geometry.length===1?{type:'node',id,tags,...geometry[0]}:{type:'way',id,tags,geometry}
 })
 // Match the scale used for the original 415.48 × 399.564 m study.
 return parse({elements},bbox,[88400,110990])
}
return {parse,parseXML,sample,maxBytes}
})()
