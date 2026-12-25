// node tools/test_search.js
// Everyday words lead to the thing a person means. The best match stands first,
// because that is the card Enter takes.
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs'),path=require('node:path')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','bearing','kits','avenue','contacts','striping','ground','modules','mounts','lots','sizes','levels','streams','shelves','palette'])
 require('../app/'+file)
const P=AtlasPalette,items=ATLAS.items
const codes=Object.keys(items).filter(code=>AtlasShelves.available(code,'x'))
const best=query=>{
 const found=codes.map(code=>[code,P.rank(code,query,items[code].nameKo,[items[code].nameKo])]).filter(([,rank])=>rank>=0).sort((a,b)=>a[1]-b[1])
 assert.ok(!found[1]||found[1][1]>found[0][1],query+' has two best matches: '+found.slice(0,3).map(f=>f[0]))
 return found[0]?.[0]
}
const wanted={
 'road.straight':['도로','찻길','길','차도','도로 그리기'],
 'sidewalk.paving':['인도','보도','인도블럭','보도 깔기'],
 'road.intersection.four_way':['교차로','사거리','네거리'],
 'road.intersection.roundabout':['로터리'],
 'building.house':['집','주택','단독주택','집 짓기'],
 'building.office':['회사','빌딩'],
 'building.commercial':['가게','건물','편의점'],
 'traffic_control.sign':['표지판','교통 표지판'],
 'crossing.assembly':['횡단보도','건널목'],
 'curb.ramp':['턱낮춤','턱','경사로'],
 'landscape.tree':['나무','나무 심기'],
 'utility.pole':['전봇대'],
 'utility.camera':['CCTV'],
 'street_furniture.bin':['휴지통'],
 'vehicle.motorcycle':['오토바이'],
 'kit.metro':['지하철','지하철역','전철역'],
 'transit.bus_stop.assembly':['정류장','버스 정류장','버스 정거장'],
 'water.stream':['하천','강','물']
}
for(const [code,queries] of Object.entries(wanted))for(const query of queries)assert.equal(best(query),code,query)
assert.equal(best('없는이름'),undefined)

// Everyday words that are no name in the catalogue.
for(const [query,code] of Object.entries({
 '4거리':'road.intersection.four_way','3거리':'road.intersection.three_way','버스 정류소':'transit.bus_stop.assembly',
 '가로수나무':'landscape.tree','상가건물':'building.commercial','고층빌딩':'building.office','노란 블록':'sidewalk.tactile.line',
 '에어컨':'building.air_conditioner','신호등 기둥':'traffic_control.signal.pole','엘베':'transit.subway_elevator','바이크':'vehicle.motorcycle'
}))assert.equal(best(query),code,query)

// Only when a word finds nothing: the other keyboard language, a syllable that
// is still being typed, or one wrong letter.
const names=codes.map(code=>items[code].nameKo),terms=codes.map(code=>items[code].aliases)
const meant=query=>{
 assert.equal(best(query),undefined,query+' finds something by itself')
 return P.meant(query,names,terms)
}
for(const [query,word] of Object.entries({
 qjtm:'버스',QJTM:'버스',skan:'나무',rkfhtn:'가로수',tkrjfl:'사거리','63qlfeld':'63빌딩','qjtm wjdfbwkd':'버스정류장','ㅊㅊㅅㅍ':'cctv',
 '벤ㅊ':'벤치','가롣':'가로등',
 '밴치':'벤치','벤취':'벤치','팬스':'펜스','횡단보드':'횡단보도','신호들':'신호등','신호동':'신호등','가로둥':'가로등','건널묵':'건널목',
 '밴치 놓기':'벤치','가로수 밴치':'가로수 벤치'
})){
 assert.equal(meant(query),word,query)
 assert.ok(best(word),word+' leads to a card')
}
// The start of a word that is typed counts more than its middle.
assert.equal(P.meant('eo',['무대','대지']),'대')
for(const query of ['하늘','컴퓨터','냉장고','없는이름','zzz','ㄱ','ㅏ','?'])assert.equal(meant(query),'',query)
assert.equal(P.meant('밴치',[undefined,'나무']),'벤치')
assert.equal(P.meant('쟈근집',['작은집']),'','two wrong letters are another word')
assert.equal(P.meant('작은짐',['작은집']),'작은집','names the user gave count too')

// Lots are no entry of the catalogue. Their card ranks on the same scale.
for(const word of ['대지','땅','부지','터','토지','땅 만들기'])assert.equal(P.lot(word),0,word)
assert.ok(P.lot('대')>0&&P.lot('대지 바닥')>0)
for(const word of ['터널','지하철','도로','벤치'])assert.equal(P.lot(word),-1,word)

// One word, one thing: a second entry would silently win.
const source=fs.readFileSync(path.join(__dirname,'../app/palette.js'),'utf8')
const table=source.match(/const everyday = (\{[\s\S]*?\n {2}\});/)[1]
const everyday=new Function('bus','return '+table)('transit.bus_stop.assembly'),seen=new Map()
for(const [code,list] of Object.entries(everyday)){
 assert.ok(codes.includes(code),code+' has no card')
 for(const word of list.split(' ')){
  assert.ok(!seen.has(word),word+' stands for '+seen.get(word)+' and '+code)
  seen.set(word,code)
  assert.equal(best(word),code,word)
 }
}
console.log('PASS ·',seen.size,'everyday words lead to',Object.keys(everyday).length,'things, lots included')
