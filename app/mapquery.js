// One Overpass query for the hosted map API and the direct file:// lookup,
// so both import the same kinds of features from the same area.
// Keep tags consumed by mapdata.js, parkimport.js and the asset review.
// Select complete ways and relation geometries. Cropping individual vertices
// would lose paths crossing the box and the holes of multipolygons.
globalThis.AtlasMapQuery=(()=>{
'use strict'
const classes=('highway building building:part amenity shop tourism office leisure craft place public_transport '+
 'barrier natural man_made railway power emergency entrance historic traffic_sign crossing information '+
 'landuse water waterway aeroway boundary route sport parking advertising industrial healthcare '+
 'traffic_calming handrail kerb footway service park:entrance').split(' ')
const details=('type name name:ko proposed building:levels height roof:shape roof:levels sidewalk incline surface lanes '+
 'indoor location level direction width est_width oneway lit crossing:markings traffic_signals cycleway bridge tunnel layer '+
 'bus shelter bench tactile_paving wheelchair step_count material area').split(' ')
const tags=[...classes,...details]
const land=['[leisure]','[natural~"^(wood|water|grassland)$"]','[water]',
 '[landuse~"^(forest|grass|meadow|village_green|recreation_ground|reservoir|basin)$"]',
 '[waterway=riverbank]','[boundary~"^(protected_area|national_park)$"]']
// bbox is [west,south,east,north] in degrees.
function overpass([w,s,e,n]){
 const nodesAndWays=classes.filter(k=>k!=='boundary').map(k=>'node["'+k+'"];way["'+k+'"];').join('')
 return '[out:json][timeout:20][bbox:'+[s,w,n,e].map(v=>v.toFixed(7)).join(',')+'];('+
  nodesAndWays+'way'+land.at(-1)+';'+
  land.map(filter=>'rel[type~"^(multipolygon|boundary)$"]'+filter+';').join('')+');out geom;'
}
return {classes,tags,overpass}
})()
if(typeof module!=='undefined')module.exports=globalThis.AtlasMapQuery
