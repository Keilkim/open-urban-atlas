// OpenFreeMap planet tiles use the OpenMapTiles schema (CC BY).
// https://openmaptiles.org/schema/ · https://openfreemap.org/
// Decode only the categories the editor can draw. No original IDs or arbitrary
// label text are forwarded from the vector tile's attribute dictionaries.
import {VectorTile,classifyRings} from '@mapbox/vector-tile'
import {PbfReader} from 'pbf'
import '../app/mapregion.js'

const roads=new Set(['primary','secondary','tertiary','motorway','trunk','service','track','living_street',
 'residential','unclassified','path','footway','steps','cycleway','bridleway','pedestrian'])
const amenities=new Set(['bench','waste_basket','bicycle_parking','taxi','toilets','drinking_water','parking','fountain'])
const layers=['building','transportation','landcover','landuse','park','water','poi']
function properties(name,type,p){
 const c=p.class,s=p.subclass
 if(name==='poi'&&type===1){
  if(p.indoor===1||p.indoor==='yes'||Number(p.level)||Number(p.layer))return
  const key=s||c
  if(key==='bus_stop'||key==='street_lamp')return {highway:key}
  if(key==='subway_entrance')return {railway:key}
  if(key==='tree')return {natural:key}
  if(key==='gate'||key==='lift_gate'||key==='bollard')return {barrier:key}
  if(amenities.has(key))return {amenity:key}
 }
 if(name==='transportation'&&type===2){
  const highway=c==='minor'?'unclassified':c==='path'&&roads.has(s)?s:c
  if(!roads.has(highway)||p.indoor===1||p.indoor==='yes')return
  const tags={highway}
  if(p.brunnel==='bridge'||p.brunnel==='tunnel')tags[p.brunnel]='yes'
  if(Number.isInteger(p.layer)&&Math.abs(p.layer)<=10)tags.layer=p.layer
  if(typeof p.surface==='string'&&/^[a-z_]{1,32}$/.test(p.surface))tags.surface=p.surface
  if(p.service==='alley')tags.service='alley'
  if(p.oneway===1)tags.oneway='yes'
  return tags
 }
 if(type!==3)return
 if(name==='building'){
  if(p.hide_3d===true||p.hide_3d===1||p.render_min_height>0)return
  const height=p.render_height
  return {building:'yes',...Number.isFinite(height)&&height>0&&height<1000&&{height}}
 }
 if(name==='water')return {natural:'water'}
 if(name==='park'&&['national_park','nature_reserve','protected_area'].includes(c))return {leisure:'nature_reserve'}
 if(name!=='landcover'&&name!=='landuse'&&name!=='park')return
 const kind=s||c
 if(['park','garden','recreation_ground'].includes(kind)||name==='park'){
  const label=p['name:ko']||p.name
  return {leisure:'park',...typeof label==='string'&&label.length<=80&&{name:label}}
 }
 if(kind==='pitch'||kind==='playground'||kind==='fitness_station')return {leisure:kind}
 if(kind==='forest'||c==='wood')return {natural:'wood'}
 if(c==='grass'||kind==='grassland'||kind==='meadow')return {landuse:'grass'}
}
function large(){throw new RangeError('Vector tile data limit exceeded')}
function invalid(){throw new Error('Invalid vector tile data')}
const rad=Math.PI/180
const northing=lat=>(1-Math.asinh(Math.tan(lat*rad))/Math.PI)/2
const round=x=>Math.round(x*1e8)/1e8
export function decodeTiles(tiles,bbox){
 if(!Array.isArray(tiles)||!Array.isArray(bbox)||bbox.length!==4||!bbox.every(Number.isFinite))invalid()
 const [west,south,east,north]=bbox
 if(!(west>=-180&&west<east&&east<=180&&south>=-85&&south<north&&north<=85))invalid()
 if(tiles.length>9||(east-west)*Math.cos((south+north)*rad/2)>.02||north-south>.02)large()
 const features=[],seen=new Set(),loaded=new Set()
 let bytes=0,inspected=0,decoded=0,points=0,work=0
 for(const tile of tiles){
  const {x,y,z}=tile||{},n=2**z
  if(![x,y,z].every(Number.isInteger)||z<0||z>22||x<0||x>=n||y<0||y>=n||
     z!==tiles[0].z||!(tile.bytes instanceof Uint8Array))invalid()
  const id=x+','+y
  if(!tile.bytes.length||loaded.has(id))continue
  loaded.add(id)
  bytes+=tile.bytes.length
  if(bytes>12000000||tile.bytes.length>4000000)large()
  const reader=new PbfReader(tile.bytes)
  const document=new VectorTile(reader)
  if(reader.pos!==tile.bytes.length)invalid()
  for(const name of layers){
   const layer=document.layers[name]
   if(!layer)continue
   const k=layer.extent
   if(!Number.isInteger(k)||k<1||k>65536)invalid()
   if((inspected+=layer.length)>120000)large()
   const l=Math.max(0,((west+180)/360*n-x)*k),r=Math.min(k,((east+180)/360*n-x)*k)
   const t=Math.max(0,(northing(north)*n-y)*k),b=Math.min(k,(northing(south)*n-y)*k)
   if(l>=r||t>=b)continue
   const fence={ring:[[0,0],[k,0],[k,k],[0,k]]}
   function project([u,v]){
    return [round((x+u/k)/n*360-180),round(Math.atan(Math.sinh(Math.PI*(1-2*(y+v/k)/n)))/rad)]
   }
   function emit(type,coordinates,properties){
    const key=JSON.stringify([coordinates,properties])
    if(seen.has(key))return
    seen.add(key)
    if(features.length>=10000)large()
    features.push({type:'Feature',geometry:{type,coordinates},properties})
   }
   for(let i=0;i<layer.length;i++){
    const f=layer.feature(i),tags=properties(name,f.type,f.properties)
    if(!tags)continue
    const geometry=f.loadGeometry()
    for(const line of geometry){
     if((decoded+=line.length)>600000||line.length>12000)large()
     for(const p of line)if(!Number.isFinite(p.x)||!Number.isFinite(p.y)||Math.abs(p.x)>k*4||Math.abs(p.y)>k*4)invalid()
    }
    const groups=f.type===3?classifyRings(geometry):geometry.map(ps=>[ps])
    for(const group of groups){
     if(!group.length||!group[0].length)continue
     const ps=group[0].map(p=>[p.x,p.y])
     if(ps.every(([u])=>u<l)||ps.every(([u])=>u>r)||ps.every(([,v])=>v<t)||ps.every(([,v])=>v>b))continue
     if(f.type===1){
      const [u,v]=ps[0]
      if(u>=l&&u<=r&&v>=t&&v<=b&&u<k&&v<k){
       if(++points>100000)large()
       emit('Point',project(ps[0]),tags)
      }
      continue
     }
     // Discard the MVT buffer only at tile edges, not at the user's crop.
     // The client needs the original park perimeter to flag partial areas.
     const field=f.type===2?'roads':'areas'
     const part={points:ps,holes:group.slice(1).map(h=>h.map(p=>[p.x,p.y]))}
     let pieces=[part]
     if(ps.some(([u,v])=>u<0||u>k||v<0||v>k)){
      if((work+=ps.length)>100000)large()
      pieces=globalThis.AtlasMapRegion.clip({[field]:pieces},fence)[field]
     }
     for(const piece of pieces){
      if(f.type===2){
       if(piece.points.length<2||piece.points.every(([u])=>u===k)||piece.points.every(([,v])=>v===k))continue
       if(piece.points.length>4000||(points+=piece.points.length)>100000)large()
       emit('LineString',piece.points.map(project),tags)
      }else{
       const rings=[]
       if(piece.holes.length>128)large()
       for(const path of [piece.points,...piece.holes]){
        const ring=path.map(project)
        if(ring.length<3)continue
        if(ring[0][0]!==ring.at(-1)[0]||ring[0][1]!==ring.at(-1)[1])ring.push(ring[0])
        if(ring.length>4000||(points+=ring.length)>100000)large()
        rings.push(ring)
       }
       if(rings.length)emit('Polygon',rings,tags)
      }
     }
    }
   }
  }
 }
 return {type:'FeatureCollection',source:'OpenStreetMap via OpenFreeMap / OpenMapTiles',bbox,features}
}
