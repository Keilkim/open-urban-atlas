// A shelf describes what to show, never what a pointer should draw.
// Only the cards below it start a placement.
window.AtlasShelves=(()=>{
'use strict'
const shelves=[
 ['all','전체', '<rect x="4" y="4" width="12" height="12" rx="4" fill="#468ded"/><circle cx="26" cy="10" r="6.5" fill="#ffb54a"/><path fill="#59ad74" d="M3 30l6-11q1-2 2 0l6 11q1 2-1 2H4q-2 0-1-2Z"/><rect x="20" y="20" width="12" height="12" rx="4" fill="#a17ae0"/>'],
 ['road','길', '<path fill="#89c877" d="M1 28 14 5h8l13 23-3 4H4Z"/><path fill="#485d78" d="M4 31 15 5h6l11 26Z"/><path stroke="#fff" stroke-width="1.5" d="m8 29 8-23m4 0 8 23"/><path stroke="#ffce59" stroke-width="2.3" d="M18 27v-5m0-4v-4m0-4V8"/>'],
 ['building','건물','<path fill="#73b6f9" d="M15 5 31 2v28H15Z"/><path fill="#407bca" d="m31 2 3 4v24h-3Z"/><path stroke="#fff" stroke-width="2.7" d="M20 9h1m5 0h1m-7 6h1m5 0h1m-1 6h1"/><path fill="#ffca73" d="M4 18h17v13H4Z"/><path d="m2 19 10-9 11 9" fill="#f37d56" stroke="#d95f42" stroke-width="2.5"/><path fill="#855340" d="M10 24h5v7h-5Z"/>'],
 ['nature','나무','<ellipse cx="18" cy="30" rx="15" ry="3" fill="#bedb9c"/><path fill="#268379" d="m25 5-8 13h3l-5 8h19l-5-8h3Z"/><path stroke="#8c5740" stroke-width="3" d="M25 25v5"/><path fill="#54ae61" d="M6 12a8 8 0 0 1 16 2 7 7 0 0 1-4 12H8a7.5 7.5 0 0 1-2-14Z"/><circle cx="12" cy="12" r="7" fill="#80ca64"/><path stroke="#805737" stroke-width="3" d="M13 31V18m0 5-4-4m4 6 5-5"/>'],
 ['transit','교통','<path stroke="#334766" stroke-width="5" d="M9 26v5m18-5v5"/><rect x="4" y="4" width="28" height="25" rx="6" fill="#438de8"/><rect x="7" y="10" width="22" height="10" rx="2" fill="#223d66"/><path d="M9 12h11l-7 6H9Z" fill="#8fc6e6"/><path stroke="white" stroke-width="2" d="M14 7h8"/><path stroke="#ffdb7e" stroke-width="3.2" d="M9 24h2m14 0h2"/>'],
 ['people','사람','<path stroke="#425477" stroke-width="4.5" d="M9 24v7m6-7v7m8-7v7m5-7v7"/><rect x="19" y="13" width="14" height="13" rx="6" fill="#ed8155"/><circle cx="26" cy="9" r="5.5" fill="#cc8761"/><path d="M20 9a6 6 0 0 1 12 0l-6-3Z" fill="#674839"/><path d="M3 24V13a9 9 0 0 1 18 0v11Z" fill="#577fcf"/><circle cx="12" cy="9" r="6.5" fill="#ffcd94"/><path fill="#533e4e" d="M5 9a7 7 0 0 1 14 0l-8-3-6 4Z"/><path stroke="#a9caff" stroke-width="2.5" d="M8 21h8"/>'],
 ['stuff','시설','<path stroke="#4c6378" stroke-width="2.8" d="M27 31V10m-3 21h6M7 24v7m13-7v7"/><path fill="#ffd067" stroke="#cf8f37" stroke-width="1.6" d="M22 7h10l-2 8h-6Z"/><path fill="#456280" d="m20 8 7-6 7 6Z"/><path fill="#bd6636" d="M2 22h23v4H2Z"/><path fill="#efa454" d="M4 13h19v7H4Zm0 8h19l2 2H2Z"/><path stroke="#b9744a" stroke-width="1" d="M4 16.5h19"/>'],
 ['kits','세트','<path fill="#ae94ea" d="M2 17 18 8l16 9v7l-16 9L2 24Z"/><path fill="#7653c5" d="m18 26 16-9v7l-16 9Z"/><path fill="#d8cbfb" d="m2 17 16-9 16 9-16 9Z"/><path fill="#ffbb58" d="M6 9h13v10H6Z"/><path fill="#e67554" d="m4 10 8-8 9 8Z"/><path stroke="#925333" stroke-width="3" d="M12 15v4m13-2v3"/><circle cx="25" cy="12" r="6" fill="#58ad6a"/>']
]
const first={
 all:['road.straight','sidewalk.paving','building.commercial','landscape.sapling','vehicle.bus','people.walking','street_furniture.streetlight','street_furniture.bench','crossing.assembly','curb.ramp','road.intersection.four_way','building.villa'],
 road:['road.straight','sidewalk.paving','crossing.assembly','curb.ramp','road.intersection.four_way','sidewalk.tactile.line','sidewalk.tactile.dot','crossing.zebra'],
 building:['building.house','building.villa','building.commercial','building.apartment','building.office','building.school'],
 nature:['landscape.sapling','landscape.zelkova','landscape.ginkgo','landscape.cherry','landscape.plane','landscape.tree','landscape.green_strip','landscape.hedge'],
 transit:['vehicle.bus','vehicle.car','vehicle.taxi','vehicle.bicycle','transit.bus_stop.assembly','transit.subway_entrance','transit.subway_elevator','transit.subway_vent'],
 people:['people.walking','people.standing','people.accompanied_child','people.wheelchair'],
 stuff:['street_furniture.streetlight','street_furniture.bench','street_furniture.shade','street_furniture.bin','street_furniture.fence','street_furniture.bollard'],
 kits:['road.intersection.four_way','crossing.assembly','kit.bus','kit.tree','kit.metro','kit.shade','kit.bike','kit.taxi']
}
const families={road:'road',sidewalk:'road',curb:'road',crossing:'road',traffic_control:'road',
 building:'building',landscape:'nature',transit:'transit',vehicle:'transit',people:'people'}
function matches(shelf,code,group){
 if(shelf==='all')return true
 if(shelf==='kits')return !!ATLAS.items[code]?.recipeId
 if(code==='street_furniture.planter')return shelf==='nature'
 if(code==='traffic_control.signal.assembly'&&shelf==='transit')return true
 return (families[group]||'stuff')===shelf
}
function order(shelf,code){
 if(code.startsWith('drawing.')||code.startsWith('community.'))return -1
 const index=first[shelf].indexOf(code)
 return index<0?100:index
}
function init(node,select){
 node.innerHTML=shelves.map(([key,title,svg])=>
  '<button type="button" data-shelf="'+key+'" aria-pressed="false" aria-controls="tiles"'+(key==='kits'?' id="kitFilter"':'')+'>'+
  '<svg width="32" height="32" viewBox="0 0 36 36" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+svg+'</svg>'+title+'</button>').join('')
 node.onclick=e=>{
  const button=e.target.closest('button')
  if(button)select(button.dataset.shelf)
 }
}
function sync(node,shelf){
 for(const button of node.children)button.setAttribute('aria-pressed',String(button.dataset.shelf===shelf))
}
// This is a drawing mode for paving, not a standalone asset in scene files.
function siteCard(active){
 return '<button class="siteCard'+(active?' active':'')+'" data-brush="site" aria-pressed="'+active+'" title="끌어서 대지 채우기">'+
  '<svg viewBox="0 0 100 62" aria-hidden="true"><path d="m4 29 46-25 46 25-46 25Z" fill="#f6f2e8" stroke="#a37330" stroke-dasharray="4 3"/>'+
  '<path d="m4 29 46 25 46-25v5L50 59 4 34Z" fill="#e7dbbe" stroke="#a37330"/>'+
  '<path d="m27 17 46 25m-23-12L27 42m23-12 23-13" stroke="#c1a777"/><path d="M4 29h.1M50 4h.1M96 29h.1M50 54h.1" stroke="#ad7620" stroke-width="5" stroke-linecap="round"/></svg>'+
  '<span>대지 바닥</span></button>'
}
return {matches,order,init,sync,siteCard}
})()
