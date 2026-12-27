// A shelf describes what to show, never what a pointer should draw.
// Cards and explicit action buttons start a placement.
window.AtlasShelves=(()=>{
'use strict'
const shelves=[
 ['all','기본','all'],['road','길','road'],['building','건물','building'],['landmark','명소','landmark'],['nature','나무','tree'],
 ['transit','교통','bus'],['people','사람','people'],['stuff','시설','bench'],['kits','세트','layers']
]
const first={
 all:['road.straight','sidewalk.paving','road.intersection.four_way','building.commercial','building.villa','landscape.sapling','people.walking'],
 road:['road.straight','sidewalk.paving','water.stream','crossing.assembly','crossing.footbridge','curb.ramp','road.intersection.four_way'],
 building:['building.house','building.villa','building.commercial','building.apartment','building.office','building.school','building.construction','street_furniture.construction_fence','street_furniture.construction_gate','building.public'],
 landmark:['landmark.lotte_world_tower','landmark.n_seoul_tower','landmark.building_63','landmark.gwanghwamun','landmark.sungnyemun','landmark.ddp','landmark.national_assembly','landmark.trade_tower','landmark.jongno_tower'],
 nature:['landscape.mountain','landscape.sapling','landscape.zelkova','landscape.ginkgo','landscape.cherry','landscape.plane','landscape.tree','landscape.green_strip','landscape.hedge'],
 transit:['vehicle.bus','vehicle.car','vehicle.taxi','vehicle.bicycle','transit.bus_stop.assembly','transit.subway_entrance','transit.subway_elevator','transit.subway_vent'],
 // Who, never how: whether they stand or sit follows from where they are put.
 people:['people.walking','people.senior','people.children','people.accompanied_child','people.family3','people.family4','people.stroller','people.dog_walker','people.wheelchair','people.running'],
 stuff:['street_furniture.streetlight','street_furniture.bench','street_furniture.shade','street_furniture.bin','street_furniture.fence','street_furniture.bollard'],
 kits:['road.intersection.four_way','crossing.assembly','kit.bus','kit.tree','kit.metro','kit.shade','kit.bike','kit.taxi','kit.playground','kit.basketball','kit.futsal']
}
const families={road:'road',water:'road',sidewalk:'road',curb:'road',crossing:'road',traffic_control:'road',
 building:'building',landmark:'landmark',landscape:'nature',transit:'transit',vehicle:'transit',people:'people'}
// These parts still belong to the catalogue and to scenes created in older
// versions. Only the street geometry creates new ones.
const automatic=code=>!!code&&(code.startsWith('curb.')&&code!=='curb.ramp'||
 code==='sidewalk.corner_cut'||code==='sidewalk.driveway')
const details=[
 'road.lane.bus','crossing.zebra','crossing.raised_deck',
 'traffic_control.marking.arrow','traffic_control.marking.stop_line',
 'traffic_control.marking.center_line','traffic_control.marking.lane_line','traffic_control.marking.safety_zone',
 'sidewalk.tactile.line','sidewalk.tactile.dot','sidewalk.border',
 'drainage.curb_opening','drainage.inlet',
 'micro_detail.paving_crack','micro_detail.patch','micro_detail.stain','micro_detail.fastener'
]
// The poses and companions of people are no cards of their own.
const poses=['people.standing','people.sitting','people.pram','people.dog']
function available(code,query=''){
 if(poses.includes(code))return false
 // The floor of a court belongs to its set.
 if(automatic(code)||code.endsWith('_floor')||code==='landscape.tree_support'||code==='road.curve')return false
 return !!query.trim()||!details.includes(code)&&(code==='street_furniture.construction_gate'||!window.AtlasMounts.label(code))
}
function basic(code){return first.all.includes(code)||/^(drawing|community|library)\./.test(code)}
function additions(host){
 if(!host||host.options?.mount)return []
 const walk=host.code==='sidewalk.paving'&&!host.options?.site
 const tools=Object.keys(ATLAS.items).filter(code=>{
  if(!window.AtlasMounts.accepts(code,host))return false
  if(['traffic_control.marking.center_line','traffic_control.marking.lane_line','micro_detail.fastener','micro_detail.patch','micro_detail.stain','micro_detail.paving_crack'].includes(code))return false
  if(code==='drainage.curb_opening'&&walk)
   return host.contacts?.some(edge=>edge.baseZ<(host.options.walkHeightMm??150))
  if(code==='road.lane.bus'||code==='crossing.raised_deck'){
   const [length,width]=ATLAS.items[code].design.dimensions
   const span=host.options.lengthMm||7200*(host.options.repeat||1)
   return (host.options.roadWidthMm||7200)>=width&&span>=(code==='road.lane.bus'?3000:length)
  }
  return true
 })
 if(host.code==='road.intersection.four_way'||walk&&(host.options.walkHeightMm??150)>0)tools.unshift('curb.ramp')
 if(host.code==='road.straight')tools.unshift('sidewalk.paving','crossing.assembly')
 if(walk||['road.straight','road.alley','road.intersection.four_way'].includes(host.code))tools.push('road.lane.bike','drainage.trench')
 if(host.code==='road.lane.bike')tools.push('vehicle.bicycle')
 return tools
}
// A set is put together from other drawings. A bridge is one thing.
// Several people who belong together are one card, not a set to take apart.
const isKit=code=>!code.startsWith('people.')&&Object.keys(ATLAS.items[code]?.dependencies||{}).length>0
function matches(shelf,code,group){
 if(shelf==='all')return true
 if(shelf==='kits')return isKit(code)
 if(code==='street_furniture.planter')return shelf==='nature'
 if(code.startsWith('street_furniture.construction_')&&shelf==='building')return true
 if(code==='traffic_control.signal.assembly'&&shelf==='transit')return true
 return (families[group]||'stuff')===shelf
}
function order(shelf,code){
 if(/^(drawing|community|library)\./.test(code))return -1
 const index=first[shelf].indexOf(code)
 return index<0?100:index
}
function init(node,select){
 node.innerHTML=shelves.map(([key,title,icon])=>
  '<button type="button" data-shelf="'+key+'" aria-pressed="false" aria-controls="tiles"'+(key==='kits'?' id="kitFilter"':'')+'>'+
  AtlasInterface.icon(icon)+title+'</button>').join('')
 node.onclick=e=>{
  const button=e.target.closest('button')
  if(button)select(button.dataset.shelf)
 }
}
function sync(node,shelf){
 for(const button of node.children)button.setAttribute('aria-pressed',String(button.dataset.shelf===shelf))
}
// Shortcuts follow the current selection. A user can start in any order.
const actions={
 road:['road','차도 그리기','road','road.straight'],
 walk:['walk','보도 깔기','road','sidewalk.paving'],
 moreWalk:['walk','보도 더 깔기','road','sidewalk.paving'],
 lower:['ramp','턱낮춤','road','curb.ramp'],
 drive:['drive','진입로 내기'],
 restoreWalk:['walk','보도 복원'],
 block:['walk','안쪽 보도 깔기'],
 shop:['building','상가 놓기','building','building.commercial'],
 tree:['tree','가로수 심기','nature','landscape.sapling'],
 light:['lamp','가로등 놓기','stuff','street_furniture.streetlight'],
 people:['people','사람 놓기','people','people.walking'],
 crossing:['zebra','횡단보도 놓기','road','crossing.assembly']
}
// `mapped` means that the streets of a map are there as well.
function following(objects,anchor,block,mapped=false){
 const {code,options}=anchor
 if(code==='curb.ramp')return ['walk']
 const street=code==='road.straight'
 const walk=code==='sidewalk.paving'&&!options.site
 const building=AtlasConstraints.isBuilding(anchor)
 const junction=code==='road.intersection.four_way'||globalThis.AtlasRoundabout?.is(anchor)
 const tree=code.startsWith('landscape.')
 const crossing=code==='crossing.assembly'||code==='crossing.footbridge'
 if(!street&&!walk&&!options.site&&!building&&!junction&&!tree&&!crossing)return []
 const hasRoad=mapped||objects.some(o=>o.code==='road.straight'||o.code==='road.intersection.four_way'||globalThis.AtlasRoundabout?.is(o))
 const hasWalk=mapped||objects.some(o=>o.code==='sidewalk.paving'&&!o.options.site||o.code==='road.intersection.four_way'||globalThis.AtlasRoundabout?.is(o))
 const built=objects.some(AtlasConstraints.isBuilding)
 if(street)return [block?'block':'walk','crossing']
 if(crossing&&!mapped&&!objects.some(o=>o.code==='road.straight'))return ['road']
 if(options.site&&!built)return ['shop',hasRoad?'walk':'road']
 if(building&&!hasRoad)return hasWalk?['road','tree']:['road','walk']
 if(building&&!hasWalk)return ['walk']
 if(walk&&!hasRoad)return ['road',built?'tree':'shop']
 if(crossing&&!hasWalk)return ['walk']
 if(tree)return ['light','people']
 return [built?'tree':'shop',built?'light':'tree']
}
// This is a drawing mode for paving, not a standalone asset in scene files.
function siteCard(active){
 return '<button class="siteCard'+(active?' active':'')+'" data-brush="site" aria-pressed="'+active+'" title="끌어서 대지 채우기">'+
  '<svg viewBox="0 0 100 62" aria-hidden="true"><path d="m4 29 46-25 46 25-46 25Z" fill="#fafafa" stroke="#42484d" stroke-dasharray="4 3"/>'+
  '<path d="m4 29 46 25 46-25v5L50 59 4 34Z" fill="#e0e1e2" stroke="#42484d"/>'+
  '<path d="m27 17 46 25m-23-12L27 42m23-12 23-13" stroke="#a4aab1"/><path d="M4 29h.1M50 4h.1M96 29h.1M50 54h.1" stroke="#303941" stroke-width="5" stroke-linecap="round"/></svg>'+
  '<span>대지</span></button>'
}
return {matches,isKit,order,init,sync,siteCard,automatic,available,basic,additions,actions,following}
})()
