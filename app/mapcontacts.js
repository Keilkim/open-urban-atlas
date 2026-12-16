// Review only. Imported geometry does not own, move or delete catalogue
// placements. Use installed bases, not the visible canopy of a tree or lamp.
globalThis.AtlasMapContacts=(()=>{
'use strict'
const rect=([x,y,u,v])=>[[x,y],[u,y],[u,v],[x,v]]
function prepare(shapes,joins=AtlasMapJoins.plan(shapes)){
 const deck=AtlasMapShapes.surface(shapes,joins)
 const inBuilding=AtlasMapClearance.prepare(shapes)
 const buildings=AtlasMapShapes.overlaps(shapes,deck)
 const C=AtlasConstraints
 function check(o){
  if(o.options?.mount||Math.abs(o.position[2])>200)return
  const vehicle=o.code.startsWith('vehicle.')
  const paving=o.code==='sidewalk.paving'&&!o.options?.site
  const house=C.isBuilding(o)
  if(!vehicle&&!paving&&!house&&!C.roadside(o))return
  const boxes=house?C.buildingBodies(o):[C.base(o)]
  for(const box of boxes){
   if(box[2]<=box[0]||box[3]<=box[1])continue
   const polygon=rect(box)
   const id=o.instanceId
   if(inBuilding(polygon))return {id,issue:'지도 건물과 겹침'}
   const road=deck.contact(polygon,1e-6)
   if(road==null)continue
   if(!vehicle)return {id,road,issue:'차도와 겹침'}
   // Entirely off-street vehicles may be parked. Only flag straddling.
   if(!deck.supports(box))return {id,road,issue:'차도 경계에 걸침'}
  }
 }
 function assets(objects){
  const hits=[]
  for(const o of objects){
   const hit=check(o)
   if(hit)hits.push(hit)
  }
  return hits
 }
 return {buildings,assets,check}
}
return {prepare}
})()
