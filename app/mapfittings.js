// A kerb belongs to one bank along the whole surveyed way. A zebra is
// stationed along that way. Neither becomes an axis-aligned grid object.
globalThis.AtlasMapFittings=(()=>{
'use strict'
const paving='sidewalk.paving',zebra='crossing.zebra'
const sideName=side=>side==='left'?'왼쪽':'오른쪽'
const isWalk=key=>key==='left'||key==='right'
const code=(key,road)=>isWalk(key)?paving:road?.crossings?.[key]?.assembly?Recipes.crossing:zebra
const get=(road,key)=>isWalk(key)?road.walks?.[key]:road.crossings?.[key]
function readWalks(input){
 const valid=v=>v&&typeof v==='object'&&!Array.isArray(v)
 const invalid=()=>{throw Error('보도 방향, 폭과 턱 높이를 확인하세요.')}
 if(!valid(input)||!Object.keys(input).length)invalid()
 const walks={}
 for(const [side,raw] of Object.entries(input)){
  if(!isWalk(side)||!valid(raw))invalid()
  const {walkWidthMm,walkHeightMm}=raw
  const walk=AtlasGround.read(paving,{walkWidthMm,walkHeightMm})
  if(Object.hasOwn(raw,'surface'))AtlasMapShapes.readSurface(raw,walk)
  if(Object.hasOwn(raw,'ink'))walk.ink=AtlasInks.readInk(raw.ink)
  if(Object.hasOwn(raw,'gaps')){
   const {gaps}=raw
   if(!Array.isArray(gaps)||!gaps.length||gaps.length>128||gaps.some((g,i)=>!Array.isArray(g)||g.length!==2||
    !g.every(Number.isFinite)||g[0]<(i?gaps[i-1][1]:0)||g[1]<=g[0]||g[1]>1))invalid()
   walk.gaps=gaps.map(g=>[...g])
  }
  walks[side]=walk
 }
 return walks
}
const blocked='횡단보도가 교차로나 길 끝, 급한 굽이, 다른 횡단보도와 겹쳐요. 위치나 폭을 바꿔 주세요.'
function check(shapes){
 const count=shapes.reduce((n,s)=>n+(s.crossings?.length||0),0)
 if(count>500)throw Error('지도에 붙인 횡단보도는 500개까지 저장할 수 있어요.')
 const joins=AtlasMapJoins.cached(shapes)
 for(const [i,s] of shapes.entries())if(s.crossings?.some((c,j)=>!AtlasMapZebra.fits(s,c,joins,i,j)))
  throw Error(blocked)
}
// Edits can widen a neighbouring road or move a shared vertex. Preserve
// the stations that still fit, then resolve each displaced assembly once.
// File loading uses strict check() instead and never moves saved assets.
function refit(shapes){
 if(!shapes.some(s=>s.crossings?.some(c=>c.assembly)))return shapes
 const joins=AtlasMapJoins.cached(shapes)
 let next=shapes
 for(const [i,road] of shapes.entries()){
  if(!road.crossings?.some(c=>c.assembly))continue
  const test={...road,crossings:road.crossings.filter(c=>!c.assembly)},pending=[]
  for(const [j,c] of road.crossings.entries())if(c.assembly){
   if(AtlasMapZebra.fits(test,c,joins,i))test.crossings.push(c)
   else pending.push(j)
  }
  if(!pending.length)continue
  const crossings=road.crossings.slice()
  for(const j of pending){
   const adjusted=AtlasMapZebra.approach(test,crossings[j],joins,i)
   if(!adjusted)throw Error(blocked)
   crossings[j]=adjusted
   test.crossings.push(adjusted)
  }
  if(next===shapes)next=shapes.slice()
  next[i]={...road,crossings}
 }
 return next
}
// A new junction may lie where a crossing is painted. Move that crossing to
// the nearest free place on its own street. Take it away only if none is left.
function clearJunctions(shapes){
 const moved=[],removed=[]
 let next=shapes
 if(!shapes.some(s=>s.crossings?.length))return {shapes,moved,removed}
 const joins=AtlasMapJoins.cached(shapes)
 for(const [i,road] of shapes.entries()){
  const kept=road.crossings?.filter((c,j)=>AtlasMapZebra.fits(road,c,joins,i,j))
  if(!kept||kept.length===road.crossings.length)continue
  const test={...road,crossings:kept},crossings=[]
  for(const c of road.crossings){
   const place=kept.includes(c)?c:AtlasMapZebra.approach(test,c,joins,i,-1,true)
   if(!place){removed.push({road,value:c});continue}
   crossings.push(place)
   if(place===c)continue
   moved.push({road,value:place})
   test.crossings=test.crossings.concat(place)
  }
  if(next===shapes)next=shapes.slice()
  const {crossings:old,...bare}=road
  next[i]=crossings.length?{...bare,crossings}:bare
 }
 return {shapes:next,moved,removed}
}
function change(road,key,value){
 if(isWalk(key)){
  const walks={...road.walks}
  if(value)walks[key]=value
  else delete walks[key]
  return {type:'set',walks:Object.keys(walks).length?walks:null}
 }
 const crossings=[...road.crossings||[]]
 if(value)crossings[key]=value
 else crossings.splice(key,1)
 return {type:'set',crossings:crossings.length?crossings:null}
}
// The walk on one side at this place of the street, unless a house has it
// interrupted there. `half` is a stretch to either side that it has to cover.
function walkAt(road,side,at,half=0){
 const walk=road.walks?.[side]
 return walk?.gaps?.some(([a,b])=>a<at+half&&at-half<b)?undefined:walk
}
// Project onto each finite segment in the world plane. The local tangent,
// not the chord joining the road ends, determines the outward normal.
function nearest({points},[x,y]){
 let best,total=0
 for(let i=1;i<points.length;i++){
  const [a,b]=points[i-1],dx=points[i][0]-a,dy=points[i][1]-b,len=Math.hypot(dx,dy)
  const u=dx/len,v=dy/len
  const along=(x-a)*u+(y-b)*v,offset=(y-b)*u-(x-a)*v
  const t=Math.max(0,Math.min(len,along)),distance=Math.hypot(along-t,offset)
  if(!best||distance<best.distance)best={distance,offset,u,v,x:a+u*t,y:b+v*t,at:total+t}
  total+=len
 }
 best.at/=total
 return best
}
// The kerb a hand means: that of the street it is on, or else the nearest one.
// Along the middle of a street the hand stays on the side it came from.
function kerb(shapes,pos,reach,last){
 let best=null
 for(const [index,road] of shapes.entries()){
  if(road.kind!=='road')continue
  const q=nearest(road,pos),half=road.widthMm/2,gap=q.distance-half
  const rank=gap>0?gap:gap/1e6
  if(gap>reach||best&&rank>=best.rank)continue
  const key=last?.index===index&&Math.abs(q.offset)<half*.3?last.key:q.offset<0?'left':'right'
  best={...q,index,key,gap,rank}
 }
 return best
}
// The street under a crossing. Slightly beside it counts as well.
function find(shapes,pos,pick,draft,slack){
 const assembly=pick===Recipes.crossing
 if(!shapes?.length||draft.site||draft.repeat>1||draft.directionLocked||pick!==zebra&&!assembly)return
 let best,rejected,score=Infinity
 for(const [index,road] of shapes.entries()){
  if(road.kind!=='road')continue
  const q=nearest(road,pos),gap=Math.max(0,q.distance-road.widthMm/2)
  if(gap>slack)continue
  const key=road.crossings?.length||0,value={at:q.at,widthMm:draft.widthMm??3000}
  if(assembly){
   value.assembly=true
   value.signals=draft.signals!==false
   const adjusted=AtlasMapZebra.approach(road,value,AtlasMapJoins.cached(shapes),index)
   if(!adjusted){
    rejected??={index,key,value,issue:key>=24?'한 길에 횡단보도를 24개까지 놓을 수 있어요.':blocked}
    continue
   }
   const [x,y]=AtlasMapZebra.station(road,adjusted.at)
   const rank=Math.hypot(x-pos[0],y-pos[1])
   if(rank<score){
    score=rank
    best={index,key,value:adjusted,adjusted:adjusted!==value}
   }
   continue
  }
  if(q.distance>=score)continue
  score=q.distance
  best={index,key,value}
 }
 if(best&&!assembly){
  const {index,key,value}=best
  if(key>=24)best.issue='한 길에 횡단보도를 24개까지 놓을 수 있어요.'
  else if(!AtlasMapZebra.fits(shapes[index],value,AtlasMapJoins.cached(shapes),index))best.issue=blocked
 }
 return best||rejected
}
function preview(scene,{index,key,value,issue}){
 // What is marked is the walk as it is drawn, with the ways of building sites.
 const open=isWalk(key)&&globalThis.AtlasAccess?.openMap(scene.mapShapes,scene.objects||[])?.[index]
 if(open?.ways&&open.walks[key])value={...value,gaps:open.walks[key].gaps}
 return isWalk(key)?AtlasMapWalkArt.preview(scene.mapShapes,index,key,value,scene.view,scene.terrain):
  AtlasMapZebra.preview(scene.mapShapes[index],value,scene.view,!!issue,scene.terrain)
}
// The centreline may run through a cut at the selected corner. Place
// the width handle on a straight section of actual kerb, keeping both
// ends of the dimension clear of the mitres.
function walkFrame(shapes,index,key,walk,pos){
 const side=key==='left'?-1:1,width=walk.walkWidthMm
 let best,score=Infinity
 for(const {a,b} of AtlasMapWalkArt.straights(shapes,index,key,walk)){
  const dx=b[0]-a[0],dy=b[1]-a[1],length=Math.hypot(dx,dy)
  if(length<1)continue
  const u=dx/length,v=dy/length
  const skew=s=>width*(s[2]*u+s[3]*v)
  const lo=Math.max(0,skew(a)),hi=length+Math.min(0,skew(b))
  if(lo>hi)continue
  const t=Math.max(lo,Math.min(hi,(pos[0]-a[0])*u+(pos[1]-a[1])*v))
  const x=a[0]+u*t-side*v*width/2,y=a[1]+v*t+side*u*width/2
  const distance=Math.hypot(pos[0]-x,pos[1]-y)
  if(distance<score){
   score=distance
   best={position:[x,y,0],direction:[-side*v,side*u]}
  }
 }
 return best
}
// Reuse the paving and crossing handles, in the local road frame.
function grips(road,key,pos,shapes,index){
 const options=get(road,key),walk=isWalk(key)
 let frame
 if(walk){
  frame=shapes&&walkFrame(shapes,index,key,options,pos)
  if(!frame){
   const q=nearest(road,pos),side=key==='left'?-1:1
   const d=(road.widthMm+options.walkWidthMm)/2
   frame={position:[q.x-side*d*q.v,q.y+side*d*q.u,0],direction:[-side*q.v,side*q.u]}
  }
 }else{
  const {x,y,c,s}=AtlasMapZebra.frame(road,options)
  frame={position:[x,y,0],direction:[c,s]}
 }
 const {position,direction}=frame
 const item={code:code(key,road),options,rotation:0,position}
 const axes=AtlasHandles.spans(item).filter(info=>info.key!=='repeat')
 for(const axis of axes)if(axis.axis!==2){
  axis.direction=direction
  if(walk)axis.fixedStart=true
  else axis.centered=true
 }
 return {item,axes}
}
return {readWalks,check,refit,clearJunctions,change,get,code,sideName,isWalk,walkAt,kerb,find,nearest,preview,grips,station:AtlasMapZebra.station,blocked}
})()
