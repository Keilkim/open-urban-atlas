// The editable tree height is a physical length. Keep species and support
// choices on the placement so changing one instance never edits its source.
window.AtlasAvenue=(()=>{
'use strict'
const trees=['landscape.tree','landscape.zelkova','landscape.ginkgo','landscape.plane','landscape.cherry','landscape.sapling']
const isTree=code=>trees.includes(code)
const young='landscape.sapling',support='landscape.tree_support',grate='landscape.tree_grate'
const hasPlate=code=>code===young||code==='landscape.ginkgo'
// Old files may have a separate brace. All new placements use the existing
// drawing of a young tree with four timber braces, straps and a steel grate.
const placeCode=code=>code===support?young:code
const accessory=code=>code===guard?'guard':code===grate?'grate':null
function installation(entry,objects,reach=0){
 const key=accessory(entry.code)
 if(!key)return
 const [x,y,z]=entry.position
 let tree,best=reach
 for(const o of objects){
  if(!isTree(o.code)||Math.abs(z-o.position[2])>250)continue
  const d=Math.hypot(x-o.position[0],y-o.position[1])
  if(d<=best){best=d;tree=o}
 }
 if(tree)return {tree,key,included:!!tree.options[key]||key==='grate'&&hasPlate(tree.code)}
}
// In the reverse order, snap the trunk to an existing empty guard or plate.
// Keep individually painted and vertically offset props independent.
function bases(entry,objects,reach=0){
 if(!isTree(entry.code))return []
 const [x,y,z]=entry.position
 const distance=o=>Math.hypot(x-o.position[0],y-o.position[1])
 return objects.filter(o=>(accessory(o.code)||o.code===support&&entry.code===young)&&
  !o.ink&&!o.options?.liftMm&&Math.abs(z-o.position[2])<=250&&distance(o)<=reach)
  .sort((a,b)=>distance(a)-distance(b))
}
const guard='landscape.tree_guard',strip='landscape.green_strip',shade='street_furniture.shade'
const stairs='transit.subway_stairs',lift='transit.subway_elevator',vent='transit.subway_vent'
const aliases={
 'landscape.tree':'나무 가로수 수목',
 'landscape.zelkova':'가로수 수목 큰 나무 큰 가로수 대형 교목 녹음수',
 'landscape.ginkgo':'가로수 수목 큰 나무 은행 단풍 가을 교목',
 'landscape.plane':'가로수 수목 큰 나무 큰 가로수 플라타너스 양버짐나무 전정',
 'landscape.cherry':'가로수 수목 벚나무 벚꽃 봄 꽃나무',
 'landscape.sapling':'수목 지지대 지지목 지주대 지주목 나무 지지대 어린나무 새끼 나무 나무 작은 가로수 작은 나무 묘목 유목 어린 나무 나무 지주목 목재 지주대 나무 막대 지지대 수목 보호판 가로수 보호대',
 'landscape.tree_grate':'가로수 보호판 가로수 덮개 가로수 보호대 수목 보호틀',
 'landscape.tree_support':'가로수 지지대 가로수 지주목 나무 지주대 나무 막대',
 [guard]:'나무 보호대 수목 보호대 철제 보호 울타리 보호 펜스',
 [strip]:'나무 가로수 화단 띠 화단 띠 녹지 관목 녹지대 조경 식수대',
 [shade]:'횡단보도 그늘 쉼터 그늘막 파라솔 햇빛 가림막 대형 우산 원두막 서초',
 [lift]:'지하철 입구 지하철 출입구 지하철 승강기 지하철 엘리테이터 엘레베이터 경사로 교통약자',
 [stairs]:'지하철 입구 지하철 출입구 지하철 출구 오픈 계단 개방형',
 'transit.subway_entrance':'지하철 입구 지하철 출구 지붕형 캐노피 계단',
 [vent]:'지하철 환기구 지하철 환풍구 공기 환기 시설 환기탑 유리 난간'
}
const codes=[...trees.slice(1),guard,strip,shade,vent,stairs,lift]
const base=code=>window.ATLAS.items[code].design.dimensions[2]
function height(item,variant){
 const {code,options}=item
 if(options?.heightMm)return options.heightMm
 // Preserve the seeded sizes of legacy scenes until the user sets a height.
 return base(code)*(code==='landscape.tree'?[.84,.94,1,1.14][variant]||1:1)
}
function span(item,variant){
 const young=item.code==='landscape.sapling'
 return {axis:2,key:'heightMm',label:'나무 높이',length:height(item,variant),step:100,
  min:young?1800:3000,max:young?6000:15000}
}
function read(code,params){
 const out={}
 if(Object.hasOwn(params,'heightMm')){
  const h=params.heightMm,{min,max}=span({code})
  if(!Number.isInteger(h)||h<min||h>max||h%100)throw Error('나무 높이는 허용 범위 안에서 10 cm 단위로 지정하세요.')
  out.heightMm=h
 }
 if(params.guard===true)out.guard=true
 if(params.grate===true&&!hasPlate(code))out.grate=true
 return out
}
function controls(item,variant){
 const {length,min,max}=span(item,variant)
 return '<label class="row">수목 종류<select id="treeKind">'+trees.map(c=>'<option value="'+c+'" '+(c===item.code?'selected':'')+'>'+window.ATLAS.items[c].nameKo+'</option>').join('')+'</select></label>'+
  '<label class="row">높이 (m)<input id="treeHeight" class="lotNumber" type="number" min="'+min/1000+'" max="'+max/1000+'" step="0.1" value="'+(length/1000).toFixed(1)+'"></label>'+
  '<label class="row">금속 보호대<input type="checkbox" id="treeGuard" '+(item.options?.guard?'checked':'')+'></label>'+
  (hasPlate(item.code)?'':'<label class="row">수목 보호판<input type="checkbox" id="treeGrate" '+(item.options?.grate?'checked':'')+'></label>')+
  '<small>'+(item.code===young?'목재 지주 4개와 보호판 포함<br>':hasPlate(item.code)?'보호판 포함<br>':'')+'주황 손잡이로 10 cm씩 조절</small>'
}
function example(){
 const A=window.ATLAS,R=window.Recipes,objects=[]
 function place(id,code,x,y,rotation=0,options={}){
  const {version,sha256}=A.items[code]
  objects.push({...R.create(id,code,x,y,rotation,0,options),version,sha256})
 }
 place('street','road.straight',0,0,0,{repeat:5,roadWidthMm:7200})
 for(const y of [-11100,-8100,-5100,5100,8100])
  place('walk-'+y,'sidewalk.paving',0,y,0,{repeat:12,walkHeightMm:150})
 place('crossing',R.crossing,-2200,0,0,{widthMm:3600,signals:true})
 place('vent',vent,-10100,-10500)
 place('stairs',stairs,5100,-8800)
 place('lift',lift,10900,-8200)
 place('shade',shade,-2200,-6250)
 place('zelkova','landscape.zelkova',-15500,-5300)
 place('ginkgo','landscape.ginkgo',-9300,-5100)
 place('plane','landscape.plane',15900,-9500)
 place('cherry','landscape.cherry',-15300,5200)
 place('young','landscape.sapling',-7400,5200,0,{heightMm:3800})
 place('guarded','landscape.tree',1900,5300,0,{guard:true,heightMm:4500})
 place('border',strip,11100,4850,0,{repeat:2})
 place('car','vehicle.car',-11100,1700)
 place('taxi','vehicle.taxi',8650,-1600,180)
 place('bench','street_furniture.bench',-11400,5300)
 for(const [i,[code,x,y,r]] of [
  ['walking',-12600,-7450,0],['standing',-2770,-5520,90],['walking',-1580,-5200,90],
  ['walking',1400,-7100,180],['walking',4700,-5900,270],['wheelchair',10900,-5450,270],
  ['walking',-11700,7400,0],['standing',-2100,5410,270],['walking',5120,7000,0],
  ['walking',14400,7950,180],['standing',15300,-6400,90]
 ].entries())place('passer-'+i,'people.'+code,x,y,r)
 window.AtlasGround.settleMany(objects,objects)
 return {...A.scene,...window.AtlasInks.preset('original'),sceneId:'SC-LOCAL',view:45,objects,
  grid:{stepMm:100,visible:false,snap:true}}
}
return {codes,trees,isTree,young,support,grate,hasPlate,placeCode,accessory,installation,bases,guard,strip,shade,lift,stairs,vent,aliases,base,height,span,read,controls,example}
})()
