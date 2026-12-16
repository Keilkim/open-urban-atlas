// Building variants stay attached to the four existing catalogue families.
// Dimensions are editable design parameters in millimetres, not survey data.
(function (root) {
'use strict'
const rot=(p,r)=>(root.AtlasBearing||root.Recipes).rot(p,r)
function kind(family,name,shape,front,depth,levels,aliases){
 return {code:'building.'+family,name,shape,limits:{widthMm:front,depthMm:depth,floors:levels},aliases}
}
const types={
 piloti:kind('villa','필로티 빌라','열린 1층 주차 공간과 기둥',[6000,24000,7600],[5000,20000,6000],[3,7,4],'빌라 다세대 필로티 저층 공동주택'),
 retail:kind('commercial','가로 상가','폭에 맞춰 나뉘는 점포와 쇼윈도',[6000,60000,8000],[5000,38000,6000],[1,6,2],'상가 넓은 상가 가로 상가 점포 근린상가'),
 office:kind('office','업무용 빌딩','유리 외벽과 층별 수직 프레임',[7000,50000,14100],[6000,36000,11200],[2,24,7],'업무용 건물 빌딩 사무실 오피스'),
 officetel:kind('office','오피스텔','촘촘한 창호와 저층 상업부',[8000,42000,16000],[6000,30000,10500],[3,24,10],'오피스텔 주거형'),
 apartment:kind('apartment','아파트 동','발코니와 계단실이 이어지는 한 동',[10000,60000,20600],[7000,24000,9900],[4,24,12],'아파트 동 판상형'),
 complex:kind('apartment','아파트 단지','대지 크기에 맞춰 동과 안마당 배치',[36000,108000,54000],[22000,80000,36000],[4,24,12],'아파트 단지 공동주택단지')
}
const keys=Object.keys(types)
const fronts={
 none:['건물만',0],alley:['골목 앞 포장',1200],parking:['앞마당 주차',5400],
 drive:['차량 진입부',3000],garage:['지하주차장',6000]
}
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
function choice(code,query=''){
 const candidates=families.get(code)
 if(!candidates)return null
 const q=query.replace(/\s/g,'')
 return (q&&candidates.find(t=>types[t].name.replace(/\s/g,'').includes(q)))||candidates[0]
}
function aliases(code){
 return (families.get(code)||[]).map(t=>types[t].aliases).join(' ')
}
function preset(buildingType,previous={}){
 const options={buildingType}
 for(const [key,[min,max,d]] of Object.entries(types[buildingType].limits)){
  const value=previous[key]
  options[key]=value>=min&&value<=max?value:d
 }
 if(previous.liftMm!=null)options.liftMm=previous.liftMm
 setFront(options,previous.frontage??(buildingType==='piloti'?'drive':buildingType==='retail'?'alley':'none'))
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
 if(typeof type!=='string'||!families.get(code)?.includes(type))throw Error('건물 분류와 형태가 일치하지 않습니다.')
 for(const [key,[min,max]] of Object.entries(types[type].limits)){
  const n=raw[key]
  if(!Number.isInteger(n)||n<min||n>max)throw Error('건물 치수 또는 층수의 허용 범위를 확인하세요.')
 }
 if(raw.frontage!=null&&(typeof raw.frontage!=='string'||!Object.hasOwn(fronts,raw.frontage))||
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
const metre=n=>+(n/1000).toFixed(3)
function size(o){
 return metre(o.widthMm)+' × '+metre(o.depthMm+(o.frontDepthMm||0))+' m'
}
function summary(o){
 const count=o.buildingType==='complex'?root.AtlasBuildings.blocks(o).length+'동 · ':''
 return count+size(o)+' · '+o.floors+'층'
}
// Dragging defines two plan corners, including when the front is rotated.
// Never grow the selected lot beyond the rectangle the user actually drew.
function fit(origin,last,item){
 const angle=item.rotation+(item.options.mapAngleDeg||0)
 const [dx,dy]=rot([last[0]-origin[0],last[1]-origin[1]],-angle)
 const o={...item.options},rule=types[o.buildingType].limits
 const front=o.frontDepthMm||0
 o.widthMm=Math.abs(Math.round(dx));o.depthMm=Math.abs(Math.round(dy))-front
 const [x,y]=rot([dx/2,dy/2-front/2],angle)
 const entry={...item,position:[origin[0]+x,origin[1]+y,0],options:o}
 const errors=[]
 for(const [key,label] of [['widthMm','폭'],['depthMm','깊이']]){
  const [min,max]=rule[key]
  const extra=key==='depthMm'?front:0
  if(o[key]<min||o[key]>max)errors.push(label+' '+metre(min+extra)+'~'+metre(max+extra)+' m')
 }
 return {entry,message:errors.length?'그린 영역 '+size(o)+' · '+errors.join(', ')+'로 맞춰 주세요.':''}
}
function controls(o,existing){
 if(!o.buildingType)return '<button id="editLot" class="wide">건물 크기 편집 시작</button><small>기존 원본을 편집 가능한 형태로 바꿉니다.</small>'
 const t=types[o.buildingType]
 const f=o.frontDepthMm||0
 const frontOptions=Object.entries(fronts).map(([key,[label]])=>'<option value="'+key+'" '+(key===o.frontage?'selected':'')+'>'+label+'</option>').join('')
 const gate=vehicle(o)?'<label class="row">진입 폭<select id="gateWidth">'+[3000,3600].map(v=>'<option value="'+v+'" '+(o.gateWidthMm===v?'selected':'')+'>'+v/1000+' m</option>').join('')+'</select></label>'+
  '<label class="row">보도 접점<select id="passage"><option value="over">보도 유지</option><option value="cut" '+(o.passage==='cut'?'selected':'')+'>차도 연결</option></select></label>'+
  (o.passage==='cut'?'<small>보도를 끊고 차도 높이로 이어집니다.</small>':'<label class="row">보도 턱 자동 낮춤<input type="checkbox" id="curbAccess" '+(o.curbAccess!==false?'checked':'')+'></label>'):''
 const options=keys.map(k=>'<option value="'+k+'" '+(k===o.buildingType?'selected':'')+'>'+types[k].name+'</option>').join('')
 const field=(key,label,id,unit=1000)=>{
  const [min,max]=t.limits[key]
  return '<label class="row">'+label+'<input type="number" class="lotNumber" id="'+id+'" data-dimension="'+key+'" min="'+min/unit+'" max="'+max/unit+'" step="'+(unit===1?1:0.1)+'" value="'+o[key]/unit+'"></label>'
 }
 return '<section class="lotForm"><label class="row">건물 형태<select id="buildingType">'+options+'</select></label>'+
  '<small>'+t.shape+'</small>'+
  '<label class="row">앞 바닥<select id="frontage">'+frontOptions+'</select></label>'+
  (f?'<small>사유지 '+metre(f)+' m · 보도와 별도</small>':'')+gate+
  '<div class="lotGuide">'+(existing?'<b>대지 '+summary(o)+'</b><br>몸체를 끌어 이동 · 초록은 폭, 파랑은 깊이, 주황은 층수':'클릭해 배치하거나 드래그해 대지를 그리세요.')+'</div>'+
  '<details class="exactSize"><summary>세부 치수</summary>'+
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
root.AtlasLots={amenities,maxFixtures,bases,planIssue,types,fronts,choice,aliases,preset,read,fit,controls,size,summary,setFront,vehicle,example}
})(globalThis)
