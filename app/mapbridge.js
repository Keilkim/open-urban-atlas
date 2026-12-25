// A footbridge over a street of an imported map. The deck needs a straight piece
// of it away from junctions. Whether the stairs and the lifts have room there is
// for overpass.js to say, which looks at the same ground.
globalThis.AtlasMapBridge=(()=>{
'use strict'
// How far the middle of a street may leave the straight line below a deck, the
// narrowest street that a bridge crosses, and the step from one try to the next.
const SLACK=150,LEAST=3000,STEP=1000
const angle=o=>o.rotation+(o.options.mapAngleDeg||0)
// The street under the hand, or the nearest one within `reach` of its kerb.
function under(shapes,position,reach,only=()=>true){
 let best
 for(const [index,road] of shapes.entries()){
  if(road.kind!=='road'||!only(road)||road.widthMm<LEAST)continue
  const q=AtlasMapFittings.nearest(road,position),gap=q.distance-road.widthMm/2
  if(gap<=reach&&(!best||gap<best.gap))best={index,gap,at:q.at}
 }
 return best
}
// The places for a deck of this width along that street, the nearest one first.
function* places(shapes,item,{index,at},far){
 const road=shapes[index],{along,length,point}=AtlasMapZebra.measure(road),half=(item.options.widthMm||3000)/2+100
 const closed=AtlasMapZebra.gaps(AtlasMapJoins.cached(shapes),index,along)
 for(let way=0;way<=far;way+=STEP)for(const side of way?[-1,1]:[1]){
  const d=at*length+side*way,[lo,hi]=[d-half,d+half]
  if(lo<0||hi>length||closed.some(([a,b])=>lo<b&&hi>a))continue
  const a=point(lo),b=point(hi),[x,y]=point(d),span=Math.hypot(b[0]-a[0],b[1]-a[1]),c=(b[0]-a[0])/span,s=(b[1]-a[1])/span
  if([a,b,...road.points.filter((p,i)=>along[i]>lo&&along[i]<hi)].some(([u,v])=>Math.abs((u-x)*s-(v-y)*c)>SLACK))continue
  // Half a turn of the street must not swap the two sides of a bridge.
  let turn=Math.atan2(s,c)*180/Math.PI
  if(Math.cos((turn-angle(item))*Math.PI/180)<0)turn+=180
  const {rotation,mapAngleDeg}=AtlasMapOrient.split(turn,item.rotation),{mapAngleDeg:_old,...options}=item.options
  if(mapAngleDeg)options.mapAngleDeg=mapAngleDeg
  yield {way,position:[Math.round(x),Math.round(y),0],rotation,options:{...options,mapRoadId:road.assetId,roadWidthMm:road.widthMm}}
 }
}
// Whether it still lies across the street it was put on.
function holds(item,shapes){
 const road=shapes?.find(s=>s.kind==='road'&&s.assetId===item.options.mapRoadId)
 if(!road||road.widthMm!==item.options.roadWidthMm)return false
 const q=AtlasMapFittings.nearest(road,item.position),turn=Math.atan2(q.v,q.u)-angle(item)*Math.PI/180
 return q.distance<SLACK&&Math.abs(Math.sin(turn))<.1
}
return {under,places,holds}
})()
