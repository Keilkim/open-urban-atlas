// The words on screen: one name per thing and one way to write a size. The
// catalogue keeps the names it was reviewed with, a search still finds those.
globalThis.AtlasWords=(()=>{
'use strict'
const names={
 'road.straight':'차도','sidewalk.paving':'보도','curb.ramp':'턱낮춤',
 'crossing.assembly':'횡단보도','crossing.zebra':'횡단보도 줄무늬',
 'building.commercial':'가로 상가','building.villa':'필로티 빌라','building.office':'업무용 빌딩'
}
// Names that the palette, hints and older instructions used before.
const former={
 'road.straight':'연속 차도','sidewalk.paving':'보도블록','crossing.assembly':'횡단보도 세트','crossing.zebra':'횡단보도 단품'
}
const {items,taxonomy}=globalThis.ATLAS
for(const row of taxonomy)if(names[row.code])row.name_ko=names[row.code]
for(const [code,name] of Object.entries(names)){
 const item=items[code]
 item.aliases=[item.aliases,item.nameKo,former[code]].filter(Boolean).join(' ')
 item.nameKo=name
}
// Metres with at most one decimal. Curbs and gaps stay below a metre.
const size=mm=>Math.abs(mm)<1000?Math.round(mm)/10+' cm':Math.round(mm/100)/10+' m'
// A height above the street, such as a curb.
const rise=mm=>mm?'턱 '+size(mm):'턱 없음'
// A typed number outside its limits is set to the nearest one. This is the
// sentence that says so, and nothing for a number within them.
const limit=(label,n,min,max,unit='')=>n>max||n<min?
 globalThis.AtlasConstraints.josa(label,'는','은')+' '+(n>max?max+unit+'까지예요.':min+unit+'부터예요.'):''
return {size,rise,limit}
})()
