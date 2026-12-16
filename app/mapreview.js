// Candidate assets and field checks for a crop. Keep all positions in the
// original east/south frame, independent of how the editor rotates the scene.
globalThis.AtlasMapReview=(()=>{
'use strict'
const mapped={
 highway:{bus_stop:'transit.bus_stop.assembly',street_lamp:'street_furniture.streetlight',
  traffic_signals:'traffic_control.signal.assembly',cycleway:'road.lane.bike',living_street:'road.alley'},
 amenity:{bench:'street_furniture.bench',waste_basket:'street_furniture.bin',
  bicycle_parking:'street_furniture.bike_rack',taxi:'transit.taxi_stand'},
 building:{house:'building.house',detached:'building.house',apartments:'building.apartment',
  office:'building.office',commercial:'building.commercial',retail:'building.commercial',
  school:'building.school',industrial:'building.industrial',warehouse:'building.industrial',
  construction:'building.construction'},
 barrier:{bollard:'street_furniture.bollard',fence:'street_furniture.fence',hedge:'landscape.hedge'},
 natural:{tree:'landscape.tree'},railway:{subway_entrance:'transit.subway_entrance'},
 emergency:{fire_hydrant:'utility.hydrant'},power:{pole:'utility.pole'},
 man_made:{surveillance:'utility.camera',manhole:'drainage.manhole',street_cabinet:'utility.cabinet'},
 footway:{sidewalk:'sidewalk.paving'},kerb:{lowered:'curb.ramp'},service:{alley:'road.alley'}
}
// Use explicit physical types. A generic building=yes carries no evidence
// of its occupation, and shop names are not individual missing asset types.
const missing={
 highway:{steps:'야외 계단',elevator:'보행자용 승강기'},
 amenity:{parking:'주차장',parking_entrance:'주차장 입구',marketplace:'시장',
  place_of_worship:'종교 시설',post_box:'우체통',toilets:'공중화장실',vending_machine:'자판기',
  charging_station:'전기차 충전기',drinking_water:'음수대',fountain:'분수',recycling:'분리수거 시설'},
 barrier:{wall:'담장',retaining_wall:'옹벽',gate:'출입문',lift_gate:'주차 차단기',handrail:'보행 난간'},
 building:{church:'종교 시설',cathedral:'종교 시설',temple:'종교 시설',garage:'차고',parking:'주차 건물'},
 leisure:{pitch:'운동장',fitness_station:'야외 운동기구',playground:'놀이터'},
 traffic_calming:{hump:'과속방지턱',bump:'과속방지턱'},
 railway:{funicular:'경사 철도'},handrail:{yes:'보행 난간'}
}
function tagsFor(tags,table){
 const result=new Set()
 for(const key of Object.keys(table)){
  const value=tags[key]
  if(typeof value==='string'&&Object.hasOwn(table[key],value))result.add(table[key][value])
 }
 return result
}
function classify(t,add){
 const codes=tagsFor(t,mapped),gaps=tagsFor(t,missing)
 if(globalThis.AtlasMapLayout.storefront(t))codes.add('building.storefront')
 if(t.highway==='crossing'||t.footway==='crossing'){
  if(t.crossing!=='no'&&t.crossing!=='unmarked')codes.add('crossing.assembly')
  if(t.crossing==='traffic_signals')codes.add('traffic_control.signal.assembly')
 }
 if(t.public_transport==='platform'&&t.bus==='yes')codes.add('transit.bus_stop.assembly')
 if(t.highway==='bus_stop'&&t.shelter==='yes')codes.add('transit.bus_stop.shelter')
 const slope=t.incline==='up'||t.incline==='down'||
  /^[+-]?\d+(?:\.\d+)?[%°]?$/.test(t.incline)&&parseFloat(t.incline)!==0
 if(t.highway&&t.highway!=='steps'&&slope)gaps.add('경사진 길')
 for(const code of codes)add(code,null,'tag')
 for(const label of gaps)add(null,label,'tag')
}

// Compare the original outline with a box aligned to its longest wall.
// Testing the clipped or north-aligned box would flag rotated rectangles.
function shape(points,add){
 let twiceArea=0,dx=0,dy=0,len=0
 for(let i=0,j=points.length-1;i<points.length;j=i++){
  const [x,y]=points[i],[u,v]=points[j],d=Math.hypot(x-u,y-v)
  twiceArea+=u*y-v*x
  if(d>len){dx=(x-u)/d;dy=(y-v)/d;len=d}
 }
 const area=Math.abs(twiceArea)/2
 if(area<1)return
 const {w,h}=globalThis.AtlasMapLayout.envelope(points.map(([x,y])=>[x*dx+y*dy,y*dx-x*dy]))
 if(area<w*h*.8)add(null,'비정형 건물 윤곽','shape')
 // Smallest editable lot in AtlasLots is 6 × 5 m.
 if(Math.min(w,h)<5||Math.max(w,h)<6)add(null,'소형 건물 (6 × 5 m 미만)','shape')
}

const at=(s,t)=>[s.x+t*s.dx,s.y+t*s.dy]
const distance=([x,y],[u,v])=>(x-u)**2+(y-v)**2
function nearest(segments,point){
 let best,dist=Infinity
 for(const s of segments){
  const ratio=((point[0]-s.x)*s.dx+(point[1]-s.y)*s.dy)/s.length**2
  const t=Math.max(0,Math.min(1,ratio)),d=distance(point,at(s,t))
  if(d<dist){dist=d;best={s,t}}
 }
 if(dist>50**2)return
 const {s,t}=best
 // Stand back a few metres when the target itself is on the road.
 const camera=at(s,dist<9?t+(t>.5?-1:1)*Math.min(.5,5/s.length):t)
 return {camera,dx:point[0]-camera[0],dy:point[1]-camera[1]}
}
function viewpoints(data,segments,targets){
 const locations=[]
 if(!segments.length||typeof data.lonLat!=='function')return locations
 function add(label,[x,y],dx,dy){
  const [lon,lat]=data.lonLat(x,y)||[]
  if(!Number.isFinite(lat)||!Number.isFinite(lon)||Math.abs(lat)>90||Math.abs(lon)>180)return
  const heading=(Math.round(Math.atan2(dx,-dy)*180/Math.PI)+360)%360
  const viewpoint=lat.toFixed(6)+'%2C'+lon.toFixed(6)
  const url='https://www.google.com/maps/@?api=1&map_action=pano&viewpoint='+viewpoint+'&heading='+heading
  locations.push({label,x,y,lat,lon,heading,url})
 }
 const separation=p=>locations.reduce((d,l)=>Math.min(d,distance(p,[l.x,l.y])),Infinity)
 // Give each kind of missing item a chance before revisiting a kind.
 for(let i=0;i<3;i++)for(const [label,points] of targets){
  if(locations.length>=9||!points[i])continue
  const view=nearest(segments,points[i])
  if(view&&separation(view.camera)>=10**2)add(label,view.camera,view.dx,view.dy)
 }
 // Fill uncovered streets by sampling farthest from the existing queries.
 const samples=[],step=Math.ceil(segments.length/500)
 for(let index=0;index<segments.length;index+=step){
  const s=segments[index]
  const n=Math.min(12,Math.ceil(s.length/35))
  for(let i=0;i<n;i++)samples.push({point:at(s,(i+.5)/n),s})
 }
 while(locations.length<12){
  let best,dist=25**2
  for(const sample of samples){
   const d=separation(sample.point)
   if(d>dist){best=sample;dist=d}
  }
  if(!best)break
  const before=locations.length
  add('도로 주변',best.point,best.s.dx,best.s.dy)
  if(before===locations.length)break
 }
 return locations
}
function scan(data,rect,catalog=globalThis.ATLAS,{free=false}={}){
 const {clip,envelope,roadTypes}=globalThis.AtlasMapLayout
 const box=[rect.x,rect.y,rect.x+rect.w,rect.y+rect.h]
 const inside=([x,y])=>x>=rect.x&&x<=rect.x+rect.w&&y>=rect.y&&y<=rect.y+rect.h
 const matches=new Map(),gaps=new Map(),targets=new Map(),roads=[],paths=[]
 function tally(point){
  return (code,label,basis)=>{
   const item=code&&catalog.items[code]
   const table=item?matches:gaps
   label=item?.nameKo||label||catalog.taxonomy?.find(t=>t.code===code)?.name_ko||code
   if(!table.has(label))table.set(label,{label,count:0,basis,code})
   table.get(label).count++
   if(!item){
    if(!targets.has(label))targets.set(label,[])
    const points=targets.get(label)
    if(points.length<3&&points.every(p=>distance(p,point)>=10**2))points.push(point)
   }
  }
 }
 for(const {point,tags={}} of data.features)if(inside(point))classify(tags,tally(point))
 for(const {points,tags={}} of data.buildings){
  const {x,y}=envelope(points),center=[x,y]
  if(!inside(center))continue
  const add=tally(center)
  classify(tags,add)
  if(!free)shape(points,add)
 }
 for(const {points,tags={}} of data.roads){
  if(tags.tunnel==='yes'||tags.area==='yes')continue
  const walk=tags.highway&&!roadTypes.has(tags.highway)
  let longest
  for(let i=1;i<points.length;i++){
   const pair=clip(points[i-1],points[i],box)
   if(!pair)continue
   const [[x,y],[u,v]]=pair,length=Math.hypot(u-x,v-y)
   if(length<.1)continue
   const s={x,y,dx:u-x,dy:v-y,length}
   if(!longest||s.length>longest.length)longest=s
   if(walk)paths.push(s)
   else roads.push(s)
  }
  if(longest)classify(tags,tally(at(longest,.5)))
 }
 const sorted=table=>[...table.values()].sort((a,b)=>b.count-a.count)
 const queue=sorted(gaps).sort((a,b)=>(a.basis==='shape')-(b.basis==='shape'))
 const locations=viewpoints(data,roads.length?roads:paths,queue.map(g=>[g.label,targets.get(g.label)]))
 return {gaps:sorted(gaps),matches:sorted(matches),locations}
}
return {scan}
})()
