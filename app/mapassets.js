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
// Catalogue fronts face local +Y. Only the orientation is approximated:
// align to the closest street in quarter turns without snapping the anchor.
function facing(roads,x,y,direction){
 // Geographic bearings run clockwise from north. The catalogue's front
 // faces south at zero rotation in the east/south map frame.
 const name=['N','NE','E','SE','S','SW','W','NW'].indexOf(direction)
 const bearing=name>=0?name*45:/^\d{1,3}(?:\.\d+)?$/.test(direction)?Number(direction):NaN
 if(bearing<=360)return (Math.round(bearing/90)+2)%4*90
 let best=Infinity,rotation=0
 for(const {points} of roads)for(let i=1;i<points.length;i++){
  const [a,b]=points[i-1],dx=points[i][0]-a,dy=points[i][1]-b
  const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy)))
  const u=a+t*dx-x,v=b+t*dy-y,d=u*u+v*v
  if(d<best){
   best=d
   rotation=Math.abs(u)>Math.abs(v)?(u>0?270:90):(v<0?180:0)
  }
 }
 return rotation
}
function place(data,crop,shapes=[]){
 const {x,y,w,h}=crop
 const objects=[],bases=[],ids=new Set()
 if(![x,y,w,h].every(Number.isFinite)||w<=0||h<=0||Math.max(w,h)>20000)return objects
 const roads=shapes.filter(o=>o.kind==='road')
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
  const angle=facing(roads,px,py,tags.direction)
  for(const code of choices){
   const item=ATLAS.items[code]
   if(!item)continue
   const o=Recipes.create('map-asset-'+(objects.length+1),code,px,py,angle)
   // Use the same installed bases as the editor. A lamp arm or tree crown
   // can extend above a lane. A pole, bench or trunk cannot obstruct one.
   const [a,b,c,d]=AtlasConstraints.base(o)
   if(a< -w*500||c>w*500||b< -h*500||d>h*500||a>=c||b>=d)continue
   if(bases.some(([l,t,r,s])=>l<c&&a<r&&t<d&&b<s))continue
   const ring=[[a,b],[c,b],[c,d],[a,d]]
   if(inBuilding(ring))continue
   deck??=AtlasMapShapes.surface(shapes,AtlasMapJoins.cached(shapes))
   if(deck.contact(ring,1e-6)!=null)continue
   objects.push({...o,version:item.version,sha256:item.sha256})
   bases.push([a,b,c,d])
   if(id!=null)ids.add(id)
   break
  }
 }
 return objects
}
return {place,maxObjects}
})()
