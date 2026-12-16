// Only surveyed point features become placements. Never substitute a way's
// centroid, a stop on the driving line, or a guessed position near a corner.
globalThis.AtlasMapAssets=(()=>{
'use strict'
const maxObjects=300
const types=[
 ['highway','street_lamp','street_furniture.streetlight'],
 ['amenity','bench','street_furniture.bench'],
 ['amenity','waste_basket','street_furniture.bin'],
 ['amenity','bicycle_parking','street_furniture.bike_rack'],
 ['amenity','taxi','transit.taxi_stand'],
 ['barrier','bollard','street_furniture.bollard'],
 ['natural','tree','landscape.tree'],
 ['power','pole','utility.pole'],
 ['emergency','fire_hydrant','utility.hydrant'],
 ['railway','subway_entrance','transit.subway_entrance'],
 ['man_made','street_cabinet','utility.cabinet'],
 ['man_made','manhole','drainage.manhole']
]
function codes(t){
 if(t.area==='yes'||t.indoor==='yes'||t.location==='underground'||t.tunnel==='yes'||t.bridge==='yes'||
  t.layer!=null&&Number(t.layer)!==0||t.level!=null&&Number(t.level)!==0||
  t.public_transport==='stop_position'||t.highway==='traffic_signals')return []
 if(t.highway==='bus_stop'||t.public_transport==='platform'&&t.bus==='yes'){
  // A platform tag does not verify a roof, timetable display or raised slab.
  const sign='transit.bus_stop.sign'
  return t.shelter==='yes'?['transit.bus_stop.shelter',sign]:[sign]
 }
 const match=types.find(([key,value])=>t[key]===value)
 return match?[match[2]]:[]
}
// Direction tags are clockwise from north. At zero turn the catalogue
// front (+Y) faces south. Retain a surveyed front through later street edits.
const compass='N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW'.split(' ')
function align(item,shapes,direction){
 const name=String(direction??'').trim().toUpperCase(),i=compass.indexOf(name)
 const bearing=i>=0?i*22.5:/^\d{1,3}(?:\.\d+)?$/.test(name)?Number(name):NaN
 const measured=bearing<=360
 const pose=measured?AtlasMapOrient.split(bearing+180):AtlasMapOrient.orient(item,shapes)
 if(!pose)return
 item.rotation=pose.rotation
 if(pose.mapAngleDeg)item.options.mapAngleDeg=pose.mapAngleDeg
 if(measured)item.options.directionLocked=true
 else if(pose.roadId)item.options.mapRoadId=pose.roadId
}
function place(data,crop,shapes=[]){
 const {x,y,w,h}=crop
 const objects=[],bases=[],ids=new Set()
 if(![x,y,w,h].every(Number.isFinite)||w<=0||h<=0||Math.max(w,h)>20000)return objects
 const inBuilding=AtlasMapClearance.prepare(shapes)
 let deck
 for(const feature of data.features||[]){
  if(objects.length>=maxObjects)break
  if(feature?.isPoint!==true||!Array.isArray(feature.point))continue
  const {id,point:[u,v],tags}=feature
  if(!Number.isFinite(u)||!Number.isFinite(v)||u<x||u>x+w||v<y||v>y+h||ids.has(id))continue
  const choices=codes(tags||{})
  if(!choices.length)continue
  const px=Math.round((u-x-w/2)*1000)+0,py=Math.round((v-y-h/2)*1000)+0
  for(const code of choices){
   const item=ATLAS.items[code]
   if(!item)continue
   const o=Recipes.create('map-asset-'+(objects.length+1),code,px,py,0)
   align(o,shapes,tags.direction)
   // Use the same installed bases as the editor. A lamp arm or tree crown
   // can extend above a lane. A pole, bench or trunk cannot obstruct one.
   const box=AtlasConstraints.base(o)
   if(box[0]>=box[2]||box[1]>=box[3])continue
   const ring=AtlasConstraints.footprint(o,box)
   if(ring.some(([a,b])=>Math.abs(a)>w*500||Math.abs(b)>h*500))continue
   if(inBuilding(ring)||bases.some(overlap=>overlap(ring)))continue
   deck??=AtlasMapShapes.surface(shapes,AtlasMapJoins.cached(shapes))
   if(deck.contact(ring,1e-6)!=null)continue
   objects.push({...o,version:item.version,sha256:item.sha256})
   bases.push(AtlasMapClearance.prepare([{kind:'building',points:ring}]))
   if(id!=null)ids.add(id)
   break
  }
 }
 return objects
}
return {place,maxObjects}
})()
