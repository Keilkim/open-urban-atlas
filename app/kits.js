// Standalone street fixtures, in millimetres. Local +Y faces the roadway.
// Each row is [part ID, catalogue code, x, y, turn, neighbour ID, relation].
// No generated paving or recursive recipes. All parts share the mounting plane.
globalThis.AtlasKits=(()=>{
'use strict'
const items=Object.create(null)
function kit(key,category,nameKo,description,aliases,dimensions,layout,sha256){
 const code='kit.'+key
 items[code]={nameKo,description,aliases,category,categoryCode:code,recipeId:code,
  version:'1',sha256,design:{unit:'mm',dimensions},widthChoicesMm:[],layout}
}
kit('bus','transit','버스 대기 쉼터','정류장 표지 · 도착 안내 · 벤치 · 화분',
 '버스정류장 정거장 버스승강장 버스쉼터 버스승차장 정류장쉼터 대기공간 버스정보단말기 의자',
 [6200,1600,2600],[
  ['seat','street_furniture.bench',-550,-400],
  ['planter','street_furniture.planter',-2450,-400,0,'seat'],
  ['display','transit.bus_stop.display',1270,-400,0,'seat'],
  ['sign','transit.bus_stop.sign',2750,700,0,'display']
 ],'7384c22f380aa749f91abed7c2c7fc1d423d11cae33f583faf5cc58aa4c02081')
kit('shade','street_furniture','그늘 쉼터','서리풀원두막 · 벤치 · 화분 · 가로등',
 '쉼터 그늘막 그늘쉼터 파라솔 휴게 휴식 휴게시설 정자 우산 원두막 횡단보도 의자',
 [6600,4600,5641],[
  ['shade','street_furniture.shade',-700,0],
  ['seat','street_furniture.bench',-900,-360,0,'shade'],
  ['planter','street_furniture.planter',970,-360,0,'seat'],
  ['lamp','street_furniture.streetlight',3000,0,0,'shade']
 ],'a709d71af64b4a4c983f822576821e380f728106ba0a1aa83b88c81e5f257959')
kit('tree','landscape','가로수와 벤치','은행나무 · 보호판 · 보호대 · 벤치 · 화분',
 '가로수 수목 나무 나무그늘 공원 가로수보호대 보호틀 휴게 휴식 쉼터 꽃 화단 의자',
 [6800,4000,7600],[
  ['tree','landscape.ginkgo',-1100,0],
  ['grate','landscape.tree_grate',-1100,0,0,'tree'],
  ['guard','landscape.tree_guard',-1100,0,0,'grate','attached'],
  ['seat','street_furniture.bench',800,100,0,'tree'],
  ['planter','street_furniture.planter',2700,100,0,'seat']
 ],'d52b174b577b60b3536dfd8e94997d4d53d14b94472e9274f4c5c3b7ff692fcc')
// Wheels sit in actual rack slots (front axle 560 mm ahead of the bicycle origin).
kit('bike','street_furniture','자전거 주차장','거치대 2개 · 자전거 3대',
 '자전거보관소 자전거보관대 자전거주차 자전거거치대 따릉이 자전거대여소 바이크',
 [5200,2000,1110],[
  ['west','street_furniture.bike_rack',-1300,500],
  ['east','street_furniture.bike_rack',1300,500,0,'west'],
  ['bike1','vehicle.bicycle',-2177,-60,90,'west','attached'],
  ['bike2','vehicle.bicycle',-1008,-60,90,'west','attached'],
  ['bike3','vehicle.bicycle',2177,-60,90,'east','attached']
 ],'58b4324d76ca997307d3472161eaae0ca4fa0a6a28ec1818815f6bbfa528a938')
// Both entrances run along X and open into the 3900 mm gap.
// The sign stands at the back of that space, clear of both entry axes.
kit('metro','transit','지하철역 출입시설','계단 입구 · 엘리베이터 · 안내판',
 '지하철 역앞 역입구 지하철역입구 지하철입구 지하철출입구 지하철출구 지하철역출구 전철역 승강기 엘레베이터 경사로 지하철역',
 [18600,3800,4400],[
  ['stairs','transit.subway_stairs',-6000,0,270],
  ['lift','transit.subway_elevator',5250,0,90,'stairs'],
  ['guide','signage.wayfinding',-800,-1600,0,'stairs']
 ],'4d26ca825c3d8f74f93ac622b3ce5e53239dcaae93f416ab69cf5a1de05c32f7')
kit('taxi','transit','택시 승차대','택시 표지 · 벤치 2개 · 가로등 · 휴지통',
 '택시 정류장 택시승강장 승차장 승하차 대기공간 쓰레기통 의자',
 [7200,3000,5641],[
  ['sign','transit.taxi_stand',3200,1020],
  ['seat1','street_furniture.bench',-1830,-640,0,'lamp'],
  ['seat2','street_furniture.bench',350,-640,0,'seat1'],
  ['bin','street_furniture.bin',2270,-640,0,'seat2'],
  ['lamp','street_furniture.streetlight',-3350,-400,0,'sign']
 ],'36d3b3160c174d388842fbdf5ef7204d5be7ec0dfe38c6ac20d994344de8cffd')
// Extend only the runtime catalogue. The source asset bundle stays reproducible.
function install(atlas){
 for(const [code,item] of Object.entries(items)){
  if(Object.hasOwn(atlas.items,code))continue
  const dependencies=Object.fromEntries(item.layout.map(([,part])=>[part,atlas.items[part].sha256]))
  atlas.items[code]={...item,dependencies,state:'draft',verification:'concept',published:false}
  atlas.taxonomy.push({code,name_ko:item.nameKo,kind:'recipe',definition:item.description,
   exclude_or_distinguish:'개별 시설물로 분리해 위치와 방향을 조절할 수 있습니다.',
   required_attributes:'',photo_protocol:'concept_only',priority:'P1'})
 }
}
function expand(root){
 const kit=items[root.code]
 if(!kit)return null
 const owner=root.instanceId,relations=[],R=globalThis.Recipes
 const parts=kit.layout.map(([id,code,x,y,turn=0,neighbour,type='adjacent'])=>{
  const position=R.rot([x,y,0],root.rotation).map((v,i)=>root.position[i]+v)
  const part=R.create(owner+'/'+id,code,position[0],position[1],(root.rotation+turn)%360,position[2])
  if(neighbour)relations.push({type,a:part.instanceId,b:owner+'/'+neighbour,basis:'generated'})
  return {...part,owner}
 })
 return {parts,relations}
}
if(globalThis.ATLAS&&globalThis.Recipes)install(globalThis.ATLAS)
return {items,expand,install}
})()
