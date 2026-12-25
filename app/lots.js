// Building variants stay attached to the five existing catalogue families.
// Dimensions are editable design parameters in millimetres, not survey data.
(function (root) {
'use strict'
const rot=(p,r)=>(root.AtlasBearing||root.Recipes).rot(p,r)
// Ready sizes are a name and [width, depth, floors, who it is for]. The first
// one is what a card places.
function kind(family,name,shape,front,depth,levels,aliases,sizes={}){
 return {code:'building.'+family,name,shape,limits:{widthMm:front,depthMm:depth,floors:levels},aliases,sizes}
}
const types={
 piloti:kind('villa','필로티 빌라','열린 1층 주차 공간과 기둥',[6000,24000,7600],[5000,20000,6000],[3,7,4],'빌라 다세대 필로티 저층 공동주택'),
 retail:kind('commercial','가로 상가','폭에 맞춰 나뉘는 점포와 쇼윈도',[6000,60000,8000],[5000,38000,6000],[1,6,2],'상가 넓은 상가 가로 상가 점포 근린상가'),
 office:kind('office','업무용 빌딩','유리 외벽과 층별 수직 프레임',[7000,50000,14100],[6000,36000,11200],[2,24,7],'업무용 건물 빌딩 사무실 오피스'),
 officetel:kind('office','오피스텔','촘촘한 창호와 저층 상업부',[8000,42000,16000],[6000,30000,10500],[3,24,10],'오피스텔 주거형'),
 apartment:kind('apartment','아파트 동','발코니와 계단실이 이어지는 한 동',[10000,60000,20600],[7000,24000,9900],[4,24,12],'아파트 동 판상형'),
 complex:kind('apartment','아파트 단지','대지 크기에 맞춰 동과 안마당 배치',[36000,108000,54000],[22000,80000,36000],[4,24,12],'아파트 단지 공동주택단지'),
 community_center:kind('public','주민센터','두 층 높이 현관과 긴 경사로, 국기 게양대',[12000,50000,30000],[10000,38000,20000],[1,6,3],
  '주민센터 동사무소 행정복지센터 주민자치센터 읍사무소 면사무소 동주민센터',
  {'동 주민센터':[30000,20000,3],'읍·면사무소':[24000,14000,2],'복합 청사':[36000,24000,4]}),
 library:kind('public','도서관','길고 높은 창이 늘어선 열람실',[10000,60000,32000],[8000,38000,20000],[1,6,3],
  '도서관 공공도서관 열람실 독서실 책',
  {'공공도서관':[32000,20000,3],'작은도서관':[12000,9000,1],'대표도서관':[60000,36000,5]}),
 // 체육시설의 설치·이용에 관한 법률 시행규칙 별표 1: 1,864, 2,196 and 2,472 m2,
 // each around a court of 24 x 46 m.
 gymnasium:kind('public','체육관','큰 지붕과 높은 창으로 된 한 층짜리 경기장',[30000,60000,52000],[20000,42000,36000],[1,1,1],
  '체육관 실내체육관 생활체육관 구민체육관 시민체육관 국민체육센터 스포츠센터 강당 운동',
  {'작게':[52000,36000,1,'인구 10만 명이 안 되는 시·군'],'보통':[60000,36600,1,'인구 10만~15만 명 도시'],'크게':[60000,41200,1,'인구 15만 명이 넘는 도시']}),
 fire_station:kind('public','119안전센터','큰 차고 문이 나란하고 옆에 훈련탑이 있어요',[17000,60000,26000],[15000,30000,19000],[1,6,2],
  '소방서 119안전센터 소방파출소 소방 119 소방관 안전센터',
  {'안전센터':[26000,19000,2],'큰 안전센터':[30500,20000,3],'소방서':[39500,22000,4]}),
 police_box:kind('public','파출소','파란 띠를 두른 작은 건물과 지붕 위 경광등',[8000,50000,14000],[7000,30000,10000],[1,8,2],
  '파출소 지구대 경찰서 치안센터 경찰',
  {'파출소':[14000,10000,2],'지구대':[16000,11000,3],'경찰서':[45000,22000,5]}),
 health_center:kind('public','보건소','초록 십자 간판과 넓은 현관 지붕',[14000,60000,32000],[9000,38000,18000],[1,8,3],
  '보건소 보건지소 보건진료소 진료소 병원 의원',
  {'보건소':[32000,18000,3],'보건지소':[16000,10000,1]}),
 post_office:kind('public','우체국','빨간 띠와 우체통, 택배차가 닿는 문',[12000,50000,16000],[9000,30000,13000],[1,6,2],
  '우체국 우편취급국 택배 우편 우정',
  {'동네 우체국':[16000,13000,2],'큰 우체국':[30000,20000,4]}),
 senior_center:kind('public','경로당','정자 같은 현관과 평상이 있는 낮은 집',[9000,24000,12000],[7500,16000,9000],[1,2,1],
  '경로당 노인정 마을회관 노인회관 노인복지관 어르신 쉼터 정자',
  {'보통':[12000,9000,1],'아파트 경로당':[14000,9000,1],'마을 경로당':[10000,8000,1]}),
 // 영유아보육법 시행규칙 별표 1: 4.29 m2 of rooms and 3.5 m2 of yard for a child.
 daycare:kind('public','어린이집','집 모양 지붕이 이어지고 앞에 놀이터가 있어요',[12000,36000,16000],[15000,34000,19000],[1,3,2],
  '어린이집 유아원 놀이방 보육 국공립어린이집',
  {'50명':[16000,19000,2],'100명':[22000,28000,2]}),
 // 고등학교 이하 각급 학교 설립·운영 규정 별표 1, 2: rooms of 5 m2 for a child
 // up to 40, 80 m2 and 3 m2 more for each beyond, and a yard.
 kindergarten:kind('public','유치원','동그란 창과 뾰족 지붕 탑, 앞마당 놀이터',[14000,40000,18000],[16000,34000,20500],[1,3,2],
  '유치원 병설유치원 유아 학교',
  {'80명':[18000,20500,2],'40명':[17000,18500,2],'150명':[25000,25000,2]}),
 museum:kind('public','미술관·박물관','창이 적은 큰 덩어리를 유리 로비 위에 띄운 건물',[14000,60000,45000],[11000,38000,28000],[1,3,2],
  '미술관 박물관 전시관 기념관 갤러리 전시장 역사관',
  {'미술관':[45000,28000,2],'작은 전시관':[16000,12000,1],'시립 미술관':[60000,36000,3]}),
 culture_hall:kind('public','문화회관','유리 로비와 높은 무대 상자',[14000,60000,50000],[12000,38000,36000],[1,4,3],
  '문화회관 문예회관 공연장 극장 소극장 콘서트홀 아트센터 예술회관 영화관',
  {'문화회관':[50000,36000,3],'소극장':[16000,14000,2]}),
 city_hall:kind('public','시청·구청','높은 사무동과 둥근 의회, 국기 게양대',[40000,60000,60000],[18000,38000,24000],[3,18,10],
  '시청 구청 군청 도청 시청사 청사 관청 의회 시의회',
  {'시청':[60000,24000,10],'군청':[50000,24000,4],'구청':[60000,24000,12]}),
 public_toilet:kind('public','공중화장실','양쪽 입구를 가림벽으로 가린 작은 건물',[6000,20000,8000],[5000,12000,6000],[1,1,1],
  '화장실 공중화장실 공공화장실 공원화장실 변소 개방화장실',
  {'보통':[8000,6000,1],'작게':[6500,5500,1],'크게':[12000,7000,1]})
}
const keys=Object.keys(types)
const isPublic=type=>types[type]?.code==='building.public'
// The menu in the order that a beginner looks for things.
const menu=[['집',['piloti','apartment','complex']],['가게·사무실',['retail','office','officetel']],['공공건물',keys.filter(isPublic)]]
// Types with a card of their own. The first type of a family always has one.
const cards=['complex','library','gymnasium','fire_station']
const fronts={
 none:['건물만',0],alley:['골목 앞 포장',1200],yard:['앞마당',5000],parking:['앞마당 주차',5400],
 drive:['차량 진입부',3000],garage:['지하주차장',6000]
}
// A public building keeps its own front free: the way in has no room for a drive.
const frontsOf=type=>Object.keys(fronts).filter(key=>isPublic(type)?!['drive','garage'].includes(key):key!=='yard')
const firstFront={piloti:'drive',retail:'alley',fire_station:'yard',museum:'yard',culture_hall:'yard',city_hall:'yard'}
const vehicle=o=>['parking','drive','garage'].includes(o.frontage)
function setFront(o,frontage){
 o.frontage=frontage
 o.frontDepthMm=fronts[frontage][1]
 if(vehicle(o)){o.gateWidthMm??=3000;o.curbAccess??=true;o.passage??='over'}
 else{delete o.gateWidthMm;delete o.curbAccess;delete o.passage}
}
const families=new Map()
for(const type of keys){
 const c=types[type].code
 if(!families.has(c))families.set(c,[])
 families.get(c).push(type)
}
const tight=text=>text.replace(/\s/g,'')
// Names of sizes that are words for a building, unlike 작게 or 50명.
const sizeWords=type=>Object.keys(types[type].sizes).filter(name=>!/^(작게|보통|크게|\d)/.test(name))
const anyPublic=['공공건물','공공건축물','공공시설','공공기관','관공서']
// The types that a word can mean, a name before the other words for it.
function matches(code,query){
 const q=tight(query),list=families.get(code)||[]
 if(!q)return []
 if(code==='building.public'&&q.length>1&&anyPublic.some(word=>word.startsWith(q)))return list
 const named=list.filter(t=>tight(types[t].name).includes(q))
 return named.concat(list.filter(t=>!named.includes(t)&&tight([types[t].aliases,...sizeWords(t)].join(' ')).includes(q)))
}
function choice(code,query=''){
 return matches(code,query)[0]||families.get(code)?.[0]||null
}
function aliases(code){
 return (families.get(code)||[]).map(t=>[types[t].aliases,...sizeWords(t)].join(' ')).join(' ')
}
const sizeOf=([widthMm,depthMm,floors])=>({widthMm,depthMm,floors})
// 소방서 and 경찰서 are sizes of a type. A search for one names and places that size.
const askedSize=(type,query)=>query&&sizeWords(type).find(name=>tight(name)===tight(query))
function asked(type,query=''){
 const name=askedSize(type,query)
 return name?sizeOf(types[type].sizes[name]):{}
}
const title=(type,query='')=>askedSize(type,query)||types[type].name
const sizeName=o=>Object.entries(types[o.buildingType].sizes).find(([,[w,d,floors]])=>w===o.widthMm&&d===o.depthMm&&floors===o.floors)?.[0]
function preset(buildingType,previous={}){
 const options={buildingType},from=previous.buildingType
 // A library is not a police box of the same size, so a change to or from a
 // public building starts with the usual size of the new one.
 const keep=!from||from===buildingType||!isPublic(from)&&!isPublic(buildingType)
 for(const [key,[min,max,d]] of Object.entries(types[buildingType].limits)){
  const value=keep?previous[key]:null
  options[key]=value>=min&&value<=max?value:d
 }
 if(previous.liftMm!=null)options.liftMm=previous.liftMm
 setFront(options,frontsOf(buildingType).includes(previous.frontage)?previous.frontage:firstFront[buildingType]||'none')
 if(vehicle(options)){
  options.gateWidthMm=previous.gateWidthMm??3000
  options.curbAccess=previous.curbAccess!==false
  options.passage=previous.passage??'over'
 }
 return options
}
const amenities=['street_furniture.bench','street_furniture.planter','street_furniture.bike_rack',
 'street_furniture.bin','street_furniture.shade','landscape.hedge','people.walking','people.standing','vehicle.bicycle']
const maxFixtures=96
// Read only catalogue codes and dimensions. This also runs in the offline
// analysis tool, which has no DOM or editor state.
function readPlan(raw){
 const fail=()=>{throw Error('단지 안의 동, 정문 또는 시설 배치를 확인하세요.')}
 const numeric=(v,min,max)=>Number.isInteger(v)&&v>=min&&v<=max
 const {widthMm:w,depthMm:d,blocks,gate,fixtures}=raw||{}
 if(!numeric(w,36000,108000)||!numeric(d,22000,80000)||!Array.isArray(blocks)||
  ![2,3,4,6].includes(blocks.length)||!Array.isArray(fixtures)||fixtures.length>maxFixtures)fail()
 function point(p){
  if(!numeric(p?.x,-w/2,w/2)||!numeric(p?.y,-d/2,d/2))fail()
  return {x:p.x,y:p.y}
 }
 const list=blocks.map(b=>{
  const pos=point(b)
  if(!numeric(b.w,6000,60000)||!numeric(b.d,5000,38000))fail()
  if(b.floors!=null&&!numeric(b.floors,4,24))fail()
  if(b.fill!=null&&!(typeof b.fill==='string'&&/^#[0-9a-f]{6}$/i.test(b.fill)))fail()
  return {...pos,w:b.w,d:b.d,...(b.floors?{floors:b.floors}:{}),...(b.fill?{fill:b.fill}:{})}
 })
 const items=fixtures.map(f=>{
  const pos=point(f),{code,rotation}=f,tree=root.AtlasAvenue.isTree(code)
  if(!tree&&!amenities.includes(code)||![0,90,180,270].includes(rotation))fail()
  const item={code,...pos,rotation}
  if(tree){
   item.heightMm=root.AtlasAvenue.read(code,f).heightMm
   if(!item.heightMm)fail()
  }
  return item
 })
 const plan={widthMm:w,depthMm:d,blocks:list,gate:gate===null?null:point(gate),fixtures:items}
 if(planIssue(plan))fail()
 return plan
}
function bases(plan){
 const boxes=plan.blocks.map((b,i)=>({...b,key:'b'+i}))
 if(plan.gate)boxes.push({key:'gate',x:plan.gate.x+900,y:plan.gate.y,w:8400,d:2320})
 for(const [i,p] of plan.fixtures.entries()){
  // A tree's canopy can hang over a path. Reserve only the trunk and pit.
  const [w,d]=p.heightMm?[960,960]:root.ATLAS.items[p.code].design.dimensions
  boxes.push({key:'f'+i,x:p.x,y:p.y,w:p.rotation%180?d:w,d:p.rotation%180?w:d})
 }
 return boxes
}
function planIssue(plan){
 const list=bases(plan)
 for(const [i,a] of list.entries()){
  if(2*Math.abs(a.x)+a.w>plan.widthMm+2||2*Math.abs(a.y)+a.d>plan.depthMm+2||
    a.w>60000||a.d>38000||a.key[0]==='b'&&(a.w<6000||a.d<5000))return '단지 크기 안에 들어오도록 배치해 주세요.'
  for(let j=0;j<i;j++){
   const b=list[j]
   if(Math.abs(a.x-b.x)*2<a.w+b.w-2&&Math.abs(a.y-b.y)*2<a.d+b.d-2)return '다른 동이나 시설과 겹쳐요. 빈 곳으로 옮겨 주세요.'
  }
 }
 return ''
}
function read(code,raw){
 if(!Object.hasOwn(raw,'buildingType'))return {}
 const type=raw.buildingType
 if(typeof type!=='string'||!families.get(code)?.includes(type))throw Error('건물 분류와 형태가 일치하지 않아요.')
 for(const [key,[min,max]] of Object.entries(types[type].limits)){
  const n=raw[key]
  if(!Number.isInteger(n)||n<min||n>max)throw Error('건물 치수 또는 층수의 허용 범위를 확인하세요.')
 }
 if(raw.frontage!=null&&(typeof raw.frontage!=='string'||!frontsOf(type).includes(raw.frontage))||
    raw.frontDepthMm!=null&&raw.frontDepthMm!==fronts[raw.frontage]?.[1]||
    raw.gateWidthMm!=null&&![3000,3600].includes(raw.gateWidthMm)||
    raw.passage!=null&&!['over','cut'].includes(raw.passage)||
    raw.curbAccess!=null&&typeof raw.curbAccess!=='boolean')throw Error('건물 앞 바닥이나 차량 진입 폭을 확인하세요.')
 const options=preset(type,{...raw,frontage:raw.frontage??'none'})
 if(type==='complex'&&Object.hasOwn(raw,'compound')){
  options.compound=readPlan(raw.compound)
  const issue=planIssue(root.AtlasBuildings.courtyard(options).plan)
  if(issue)throw Error(issue)
 }
 return options
}
const metre=n=>Math.round(n/100)/10
function size(o){
 return metre(o.widthMm)+' × '+metre(o.depthMm+(o.frontDepthMm||0))+' m'
}
function summary(o){
 const count=o.buildingType==='complex'?root.AtlasBuildings.blocks(o).length+'동 · ':''
 return count+size(o)+' · '+o.floors+'층'
}
// Dragging defines two plan corners, including when the front is rotated. The
// pressed corner stays put. A rectangle that is too small or too large for this
// kind of building gives the nearest size that can be built, and a message.
function fit(origin,last,item){
 const angle=item.rotation+(item.options.mapAngleDeg||0)
 const [dx,dy]=rot([last[0]-origin[0],last[1]-origin[1]],-angle)
 const o={...item.options},rule=types[o.buildingType].limits
 const front=o.frontDepthMm||0,drawn=[Math.abs(Math.round(dx)),Math.abs(Math.round(dy))-front]
 let message=''
 for(const [i,key] of ['widthMm','depthMm'].entries()){
  const [min,max]=rule[key]
  o[key]=Math.max(min,Math.min(max,drawn[i]))
  if(o[key]!==drawn[i])message=drawn[i]<min?'가장 작은 크기예요':message||'가장 큰 크기예요'
 }
 // An exact rectangle keeps its middle, even between two whole millimetres.
 const w=o.widthMm===drawn[0]?dx:(dx<0?-1:1)*o.widthMm
 const d=o.depthMm===drawn[1]?dy:(dy<0?-1:1)*(o.depthMm+front)
 const [x,y]=rot([w/2,d/2-front/2],angle)
 return {entry:{...item,position:[origin[0]+x,origin[1]+y,0],options:o},message}
}
function controls(o,existing){
 if(!o.buildingType)return '<button id="editLot" class="wide">건물 크기 편집 시작</button><small>기존 원본을 편집 가능한 형태로 바꿔요.</small>'
 const t=types[o.buildingType]
 const f=o.frontDepthMm||0
 const option=(key,label,chosen)=>'<option value="'+key+'" '+(chosen?'selected':'')+'>'+label+'</option>'
 const frontOptions=frontsOf(o.buildingType).map(key=>option(key,fronts[key][0],key===o.frontage)).join('')
 const gate=vehicle(o)?'<label class="row">진입 폭<select id="gateWidth">'+[3000,3600].map(v=>'<option value="'+v+'" '+(o.gateWidthMm===v?'selected':'')+'>'+v/1000+' m</option>').join('')+'</select></label>'+
  '<label class="row">보도 접점<select id="passage"><option value="over">보도 유지</option><option value="cut" '+(o.passage==='cut'?'selected':'')+'>차도 연결</option></select></label>'+
  (o.passage==='cut'?'<small>보도를 끊고 차도 높이로 이어져요.</small>':'<label class="row">보도 턱낮춤<input type="checkbox" id="curbAccess" '+(o.curbAccess!==false?'checked':'')+'></label>'):''
 const options=menu.map(([label,list])=>'<optgroup label="'+label+'">'+list.map(k=>option(k,types[k].name,k===o.buildingType)).join('')+'</optgroup>').join('')
 const sizes=Object.keys(t.sizes),own=sizeName(o),note=t.sizes[own]?.[3]
 const field=(key,label,id,unit=1000)=>{
  const [min,max]=t.limits[key]
  if(min===max)return ''
  return '<label class="row">'+label+'<input type="number" class="lotNumber" id="'+id+'" data-dimension="'+key+'" min="'+min/unit+'" max="'+max/unit+'" step="'+(unit===1?1:0.1)+'" value="'+o[key]/unit+'"></label>'
 }
 return '<section class="lotForm"><label class="row">건물 형태<select id="buildingType">'+options+'</select></label>'+
  '<small>'+t.shape+'</small>'+
  (sizes.length?'<label class="row">크기<select id="lotSize">'+(own?'':option('','직접 정함',true))+sizes.map(name=>option(name,name,name===own)).join('')+'</select></label>'+
   (note?'<small>'+note+' 크기예요</small>':''):'')+
  '<label class="row">앞 바닥<select id="frontage">'+frontOptions+'</select></label>'+
  (f?'<small>사유지 '+metre(f)+' m · 보도와 별도</small>':'')+gate+
  // The size stands in the heading until the fields below it are opened.
  '<details class="exactSize"><summary>세부 치수'+(existing?'<span>'+summary(o)+'</span>':'')+'</summary>'+
  field('widthMm','정면 폭 (m)','lotWidth')+field('depthMm','건물 깊이 (m)','lotDepth')+field('floors','층수','lotFloors',1)+
  (existing?'':'<small>폭 '+metre(t.limits.widthMm[0])+'~'+metre(t.limits.widthMm[1])+' m · 총 깊이 '+metre(t.limits.depthMm[0]+f)+'~'+metre(t.limits.depthMm[1]+f)+' m</small>')+
  '</details></section>'
}
// A single editable street. The property edges meet the public paving at y=-6000.
function example(){
 const objects=[],A=root.ATLAS
 function place(id,code,x,y,z,rotation=0,options={}){
  const {version,sha256}=A.items[code]
  objects.push({...root.Recipes.create(id,code,x,y,rotation,z,options),version,sha256})
 }
 place('street','road.straight',0,0,0,0,{roadWidthMm:6000,repeat:5,edgeLines:'both',centerLines:false})
 place('public','sidewalk.paving',0,-4500,0,0,{repeat:12,walkHeightMm:150})
 place('flat','sidewalk.paving',0,4500,0,0,{repeat:12,walkHeightMm:0})
 for(const [type,frontage,x,widthMm,depthMm,floors] of [
   ['piloti','drive',-13800,8400,6600,4],['retail','alley',-4800,9000,6000,2],
   ['piloti','parking',4050,8100,6300,4],['officetel','garage',13200,9600,7500,6]]){
  const o=preset(type,{frontage,widthMm,depthMm,floors,gateWidthMm:frontage==='garage'?3600:3000})
  if(frontage==='garage')o.passage='cut'
  place('site-'+frontage,types[type].code,x,-6000-depthMm/2-o.frontDepthMm,150,0,o)
 }
 place('parked','vehicle.car',6750,-8560,150,90)
 place('car','vehicle.car',-1800,1360,0)
 place('bench','street_furniture.bench',-11500,4700,0,180)
 for(const x of [-16000,-7200,9400,15800])place('tree-'+x,'landscape.tree',x,4650,0)
 for(const [i,x] of [-16700,-8550,-5550,-4450,-1250,7750,9350,16600].entries())
  place('passer-'+i,i%2?'people.walking':'people.standing',x,-5150+i%3*430,150,i%2?0:180)
 place('walk-1','people.walking',4300,4250,0)
 place('walk-2','people.standing',-675,4700,0)
 return {...A.scene,...root.AtlasInks.preset('diagram'),sceneId:'SC-LOCAL',view:45,objects}
}
root.AtlasLots={cards,matches,asked,title,sizeOf,isPublic,amenities,maxFixtures,bases,planIssue,types,fronts,choice,aliases,preset,read,fit,controls,size,summary,setFront,vehicle,example}
})(globalThis)
