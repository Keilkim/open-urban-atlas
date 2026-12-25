// Review only. Imported geometry does not own, move or delete catalogue
// placements. Use installed bases, not the visible canopy of a tree or lamp.
globalThis.AtlasMapContacts=(()=>{
'use strict'
function prepare(shapes,joins=AtlasMapJoins.cached(shapes)){
 const deck=AtlasMapShapes.surface(shapes,joins)
 const inBuilding=AtlasMapClearance.prepare(shapes)
 const buildings=AtlasMapShapes.overlaps(shapes,deck)
 // Keep the actual curved outline for reviewing building conflicts.
 // Walking on a connected pavement is expected. Only flag incompatible paving,
 // buildings and vehicles that intrude on it.
 const strips=[]
 for(const [road,s] of shapes.entries())if(s.walks)
  for(const [side,walk] of Object.entries(s.walks))
   AtlasMapWalkArt.footprints(shapes,road,side,walk,joins,(points,heightAt)=>{
    strips.push({kind:'building',points,road,side,z:heightAt?null:walk.walkHeightMm})
   })
 const inWalk=strips.length?AtlasMapClearance.prepare(strips,p=>p):null
 if(inWalk){
  const known=new Set(buildings.map(b=>b.index))
  for(const [index,s] of shapes.entries())if(s.kind==='building'&&!known.has(index)){
   const hit=inWalk(s.points)
   if(hit)buildings.push({index,road:hit.road,side:hit.side})
  }
 }
 const C=AtlasConstraints
 // `gone` are the houses that drawn buildings stand in the place of.
 function check(o,gone){
  if(o.options?.mount||Math.abs(o.position[2])>200)return
  const vehicle=o.code.startsWith('vehicle.')
  const paving=o.code==='sidewalk.paving'&&!o.options?.site
  const house=C.isBuilding(o)
  if(!vehicle&&!paving&&!house&&!C.roadside(o))return
  // What the app itself lets stand there is no conflict.
  const passes=globalThis.AtlasMapRoom?.passes(o)||[]
  const boxes=house?C.buildingBodies(o):[C.base(o)]
  for(const box of boxes){
   if(box[2]<=box[0]||box[3]<=box[1])continue
   const polygon=C.footprint(o,box)
   const id=o.instanceId
   if(!passes.includes('house')&&inBuilding(polygon,gone?.size?s=>!gone.has(s):null))return {id,issue:'지도 건물과 겹침'}
   if(passes.includes('street'))continue
   const road=deck.contact(polygon,1e-6)
   if(road==null){
    const z=inWalk&&paving&&o.position[2]+(o.options.walkHeightMm??AtlasGround.defaults.walkHeightMm)
    const walk=(house||vehicle||paving)&&inWalk?.(polygon,paving?s=>s.z!==z:null)
    if(walk)return {id,road:walk.road,issue:'보도와 겹침'}
    continue
   }
   if(!vehicle)return {id,road,issue:'차도와 겹침'}
   // Entirely off-street vehicles may be parked. Only flag straddling.
   if(!deck.supports(box,polygon))return {id,road,issue:'차도 경계에 걸침'}
  }
 }
 function assets(objects){
  const hits=[],gone=globalThis.AtlasMapRoom?.replaced(shapes,objects)
  for(const o of objects){
   const hit=check(o,gone)
   if(hit)hits.push(hit)
  }
  return hits
 }
 return {buildings,assets,check}
}
return {prepare}
})()
