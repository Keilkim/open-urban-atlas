// node tools/test_streetlots.js
// Streets in and beside lots. A street that is moved, widened or drawn leaves clean
// ground around it: the lot and its houses stay, nothing is torn, no gap opens.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','bearing','kits','avenue','contacts','striping','ground','slabs','junction','snapping','lots','inks',
 'extrude','facility','daylight','buildings','forecourt','access','constraints','plots','plotedges','strokepath','roadstroke','assembly','roadjoins'])require('../app/'+file)
const P=AtlasPlots,E=AtlasPlotEdges,C=AtlasConstraints,A=AtlasAssembly,S=AtlasRoadStroke,PAVING='sidewalk.paving',ROAD='road.straight',EPS=1
let count=0
const id=()=>'n'+ ++count
const make=(name,code,x,y,options={},turn=0)=>Recipes.create(name,code,x,y,turn,0,options)
// The way the brush stores a lot: strips of 3 m that share a group.
const lot=([l,t,r,b],group,extra={})=>Array.from({length:Math.round((b-t)/3000)},(_,n)=>
 make(group+n,PAVING,(l+r)/2,t+n*3000+1500,{site:true,lengthMm:r-l,walkWidthMm:3000,pavingGroup:group,...extra}))
const walk=(name,y,long=42000)=>make(name,PAVING,0,y,{lengthMm:long,walkWidthMm:3000,pavingGroup:name})
const road=(name,x,y,long=42000,wide=7200,turn=0)=>make(name,ROAD,x,y,{lengthMm:long,roadWidthMm:wide},turn)
// The whole plan turned about the origin, and a point of it.
const spin=(p,k)=>[[p[0],p[1]],[-p[1],p[0]],[-p[0],-p[1]],[p[1],-p[0]]][k].map(n=>n||0)
const turned=(objects,k)=>objects.map(o=>({...o,position:[...spin(o.position,k),o.position[2]],rotation:(o.rotation+k*90)%360}))
const find=(objects,name)=>objects.find(o=>o.instanceId===name)
const seen=(objects,group)=>{
 const plots=P.split(objects)
 return objects.filter(o=>P.isLot(o)&&(!group||o.options.pavingGroup===group)).flatMap(o=>plots.get(o.instanceId).map(p=>p.box))
}
const extent=boxes=>[0,1,2,3].map(i=>Math.round((i<2?Math.min:Math.max)(...boxes.map(b=>b[i]))))
// The extent of a lot in the plan as it was before it was turned.
const shown=(objects,k,group)=>extent(seen(turned(objects,(4-k)%4),group))
const area=boxes=>boxes.reduce((n,b)=>n+P.area(b),0)
const kerb=o=>C.bounds(o)
const apply=(objects,changes)=>objects.map(o=>find(changes,o.instanceId)||o)
const names={fresh:id,group:key=>'new-'+key}
const four=run=>{for(let k=0;k<4;k++)run(k)}
// A street that is moved with what belongs to it, as the editor does it.
function carry(objects,name,by){
 const before=find(objects,name),ids=A.members(objects,before)
 const after={...before,position:[before.position[0]+by[0],before.position[1]+by[1],before.position[2]]}
 const plan=A.plan(objects,before,after,ids)
 assert.ok(plan.changes,plan.message)
 const now=new Map(plan.changes.map(o=>[o.instanceId,o]))
 const carried=[[before,now.get(name)],...objects.filter(o=>o.code===PAVING&&!o.options.site&&now.has(o.instanceId)).map(o=>[o,now.get(o.instanceId)])]
 const lots=E.follow(objects,carried,names)
 return {ids,lots,objects:apply(lots?.objects||objects,plan.changes)}
}
const separate=(objects,what)=>{
 const boxes=seen(objects)
 for(const [n,a] of boxes.entries())for(const b of boxes.slice(0,n))assert.ok(!P.meet(a,b),what+': ground on ground')
}

// A lot of one strip beside a street has no group. It gets one as soon as its side
// follows the kerb with a second strip, and goes on following.
four(k=>{
 for(const [l,r] of [[-12000,12000],[-1500,1500],[-15000,-3000]])for(let by=-500;by>=-15000;by-=500)for(const paved of [false,true]){
  const near=paved?6600:3600,one=make('one',PAVING,(l+r)/2,near+1500,{site:true,lengthMm:r-l,walkWidthMm:3000})
  const objects=turned([road('street',0,0),...(paved?[walk('walk',5100)]:[]),one],k),{objects:now}=carry(objects,'street',spin([0,by],k))
  const [left,top,right,bottom]=shown(now,k),gap=top-(near+by)
  assert.deepEqual([left,right,bottom],[l,r,near+3000],'one strip, '+by)
  assert.ok(gap===0||-by>12000&&top===near,`one strip, street moved ${by}: ${gap} mm left`)
  separate(now,'one strip, '+by)
 }
})

// A street through one lot is moved: not one strip goes along, even where a joint
// between two strips lies exactly on a kerb.
four(k=>{
 for(const top of [-15000,-15600,-14100])for(const by of [-6000,-1300,400,4700]){
  const objects=turned([road('street',0,0),...lot([-15000,top,15000,top+30000],'a')],k)
  const {ids,lots,objects:now}=carry(objects,'street',spin([0,by],k))
  assert.deepEqual([...ids],['street'])
  assert.equal(lots,null)
  assert.deepEqual(now.filter(P.isLot),objects.filter(P.isLot))
  assert.deepEqual(shown(now,k),[-15000,top,15000,top+30000])
 }
})
// With sidewalks these go along, the lot does not.
{
 const objects=[road('street',0,0),walk('w',5100),walk('v',-5100),...lot([-15000,-15600,15000,14400],'a')]
 assert.deepEqual([...A.members(objects,objects[0])].sort(),['street','v','w'])
}
// Lots on both sides: one is cut, the side of the other follows the kerb, and the
// far edges and heights stay.
four(k=>{
 for(const by of [-7000,-3000,-400,1300,4600,8000])for(const walks of [0,3000])for(const height of [0,2000]){
  const e=3600+walks,extra=height?{walkHeightMm:height}:{}
  const objects=turned([road('street',0,0),...(walks?[walk('w',5100),walk('v',-5100)]:[]),
   ...lot([-15000,e,15000,e+15000],'a',extra),...lot([-15000,-e-15000,15000,-e],'b',extra)],k)
  const {lots,objects:now}=carry(objects,'street',spin([0,by],k))
  const what=[k,by,walks,height].join(),below=shown(now,k,'a'),above=shown(now,k,'b')
  assert.ok(lots,what)
  assert.deepEqual(below,[-15000,e+by,15000,e+15000],what)
  assert.deepEqual(above,[-15000,-e-15000,15000,by-e],what)
  separate(now,what)
  assert.equal(area(seen(now)),30000*30000,what+': no ground is lost')
  assert.ok(now.filter(P.isLot).every(o=>(o.options.walkHeightMm||0)===(height||(objects.find(P.isLot).options.walkHeightMm||0))),what)
  assert.equal(new Set(now.map(o=>o.instanceId)).size,now.length,what)
 }
})
// A lot follows only the street that lies right against it, no farther than 12 m,
// and it stops at the next ground on the way.
{
 const near=[road('street',0,0),...lot([-15000,3600,15000,18600],'a')]
 assert.equal(carry(near,'street',[0,-13000]).lots,null)
 assert.deepEqual(shown(carry(near,'street',[0,-12000]).objects,0),[-15000,-8400,15000,18600])
 const apart=[road('street',0,0),...lot([-15000,4600,15000,19600],'a')]
 assert.equal(carry(apart,'street',[0,-3000]).lots,null)
 const met=[road('street',0,0),...lot([-15000,3600,15000,18600],'a'),road('other',0,-12000)]
 assert.deepEqual(shown(carry(met,'street',[0,-1000]).objects,0),[-15000,2600,15000,18600])
 const aside=[road('street',0,0),...lot([-15000,3600,15000,18600],'a')]
 assert.equal(carry(aside,'street',[3000,0]).lots,null,'along itself nothing changes')
 const raised=near.map(o=>P.isLot(o)?{...o,position:[...o.position.slice(0,2),500]}:o)
 assert.equal(carry(raised,'street',[0,-3000]).lots,null,'another level')
}
// What the street would leave of a lot as a strip narrower than a metre is no
// ground of its own. The other lot takes it.
{
 const objects=[road('street',0,0),...lot([-15000,3600,15000,18600],'a'),...lot([-15000,-6600,15000,-3600],'b'),...lot([-15000,-21600,15000,-6600],'c')]
 for(const [by,to] of [[7300,3700],[8100,4500],[8400,3600]]){
  const now=carry(objects,'street',[0,by]).objects
  assert.deepEqual(shown(now,0,'b'),[-15000,-6600,15000,to],by)
  separate(now,by)
  assert.equal(area(seen(now)),30000*33000,by+': no gap')
 }
}

// Wider and narrower: a street through a lot takes more or less of it. The lot, its
// strips and the houses behind stay where they are.
four(k=>{
 for(const roadWidthMm of [4500,6000,8400,9600,13200])for(const walks of [false,true])for(const side of [0,-1,1]){
  const objects=turned([road('street',0,0),...(walks?[walk('w',5100),walk('v',-5100)]:[]),
   ...lot([-15000,-15600,15000,14400],'a'),make('tree','landscape.tree',8000,13700)],k)
  const before=objects[0],plan=C.planWidth(objects,before,{...before,options:{...before.options,roadWidthMm}},{side})
  const what=[k,roadWidthMm,walks,side].join()
  assert.ok(plan.changes,what+' '+plan.message)
  const now=apply(objects,plan.changes)
  assert.deepEqual(now.filter(P.isLot),objects.filter(P.isLot),what)
  assert.deepEqual(find(now,'tree'),find(objects,'tree'),what)
  assert.deepEqual(shown(now,k),[-15000,-15600,15000,14400],what)
 }
})
// A tree at the kerb steps back from the wider street and stays on its lot.
{
 const objects=[road('street',0,0),...lot([-15000,-15600,15000,14400],'a'),make('tree','landscape.tree',8000,4600),make('deep','landscape.tree',2000,12000)]
 const plan=C.planWidth(objects,objects[0],{...objects[0],options:{...objects[0].options,roadWidthMm:11200}})
 const tree=find(plan.changes,'tree')
 assert.ok(tree.position[1]>=5600&&tree.position[1]<=7000,tree.position.join())
 assert.equal(find(plan.changes,'deep'),undefined)
 assert.ok(!plan.changes.some(P.isLot))
}
// A lot of its own beside the street still moves back with its house.
{
 const house=make('house','building.commercial',0,9600)
 const objects=[road('street',0,0),...lot([-15000,3600,15000,18600],'a'),house]
 const plan=C.planWidth(objects,objects[0],{...objects[0],options:{...objects[0].options,roadWidthMm:9200}})
 assert.equal(plan.changes.filter(P.isLot).length,5)
 assert.ok(plan.changes.filter(P.isLot).every(o=>o.position[1]-find(objects,o.instanceId).position[1]===1000))
 assert.equal(find(plan.changes,'house').position[1],10600)
 // With a street right behind the house there is no room for that. Then the lot
 // gives the strip and the house stays, as long as the kerb does not reach it.
 const back=C.bounds(house)[3],front=C.bounds(house)[1]
 const tight=objects.concat(road('rear',0,back+3600)),wider=mm=>C.planWidth(tight,tight[0],{...tight[0],options:{...tight[0].options,roadWidthMm:mm}})
 const cut=wider(9200)
 assert.ok(cut.changes,cut.message)
 assert.ok(!cut.changes.some(o=>P.isLot(o)||o.instanceId==='house'))
 assert.match(wider(2*Math.ceil(front)+1000).message,/건물/)
}
// A house that is pushed to the back of its lot takes the ground along.
four(k=>{
 const pose=y=>turned([make('house','building.commercial',0,y)],k)[0]
 const objects=turned([...lot([-15000,-15600,15000,14400],'a')],k).concat(pose(11000)),from=pose(11000),to=pose(13000)
 const lots=E.support(objects,[[from,to]],0,new Set(['house']),names),far=extent([C.bounds(turned([to],(4-k)%4)[0])])[3]
 assert.ok(far>14400)
 assert.deepEqual(shown(lots.objects,k),[-15000,-15600,15000,far])
 assert.equal(E.support(objects,[[from,pose(11300)]],0,new Set(['house']),names)===null,C.bounds(make('x','building.commercial',0,11300))[3]<=14400)
})

// How far the ground runs on through a point along one axis.
function run(boxes,p,i){
 const line=boxes.filter(b=>p[1-i]>b[1-i]&&p[1-i]<b[3-i]).map(b=>[b[i],b[i+2]]).sort((a,b)=>a[0]-b[0])
 let part=null
 for(const [lo,hi] of line){
  if(part&&lo<=part[1]+EPS)part[1]=Math.max(part[1],hi)
  else if(part&&part[0]<=p[i]&&part[1]>=p[i])break
  else part=[lo,hi]
 }
 return part[1]-part[0]
}
// Only the narrow part of a piece goes. The broad ground beside it stays whole.
four(k=>{
 for(const slit of [300,800,1100]){
  // Two streets that leave a strip between them where they run side by side.
  const objects=turned([...lot([-15000,-9000,15000,9000],'a'),road('one',-6000,-5400,18000,7200),road('two',3000,-1800+slit+3200,24000,6400)],k)
  const boxes=seen(turned(objects,(4-k)%4)),inside=boxes.some(b=>0>b[0]&&0<b[2]&&-1800+slit/2>b[1]&&-1800+slit/2<b[3])
  assert.equal(inside,slit>=P.SLIVER,'strip of '+slit)
  for(const b of boxes)for(const u of [.02,.5,.98])for(const v of [.02,.5,.98]){
   const p=[b[0]+u*(b[2]-b[0]),b[1]+v*(b[3]-b[1])]
   assert.ok([0,1].every(i=>run(boxes,p,i)>=P.SLIVER-EPS),[k,slit,p].join())
  }
 }
})
{
 // A tongue of 800 mm beside a crossing walk, on ground that is broad farther on.
 const objects=[...lot([0,0,24000,12000],'a'),make('w',PAVING,3000,2300,{lengthMm:6000,walkWidthMm:3000})],boxes=seen(objects)
 const at=(x,y)=>boxes.some(b=>x>b[0]&&x<b[2]&&y>b[1]&&y<b[3])
 assert.ok(!at(3000,400),'the tongue is gone')
 assert.ok(at(9000,400)&&at(3000,6500)&&at(23000,11000),'the rest stays')
 assert.equal(area(boxes),24000*12000-6000*3800)
 // Past the end of a walk and a little beyond its far side: the corner goes as well.
 for(const [past,beyond] of [[900,200],[400,200],[800,900]]){
  const over=[...lot([0,0,18000,15000],'a'),make('w',PAVING,past+10000,15000-beyond-1000,{lengthMm:20000,walkWidthMm:2000})]
  assert.equal(area(seen(over)),18000*(13000-beyond),[past,beyond].join())
 }
 const wide=[...lot([0,0,24000,12000],'a'),make('w',PAVING,3000,2700,{lengthMm:6000,walkWidthMm:3000})]
 assert.equal(area(seen(wide)),24000*12000-6000*3000,'1.2 m is ground')
}

// A street in a lot that gets narrower leaves the houses at its kerb where they are,
// like the lot. One that gets wider pushes them back.
four(k=>{
 for(const mm of [150,3000])for(const paved of [false,true])for(const side of [-1,0,1]){
  const back=paved?6600:3600,house=make('house','building.villa',0,back+4500,{buildingType:'piloti',widthMm:9000,depthMm:9000})
  house.position[2]=mm
  const objects=turned([road('street',0,0),...(paved?[walk('walk',5100)]:[]),...lot([-18000,-18000,18000,18000],'a',{walkHeightMm:mm}),house],k)
  const street=find(objects,'street'),at=o=>turned([o],(4-k)%4)[0].position.map(Math.round)
  for(const wide of [3000,6000,9600]){
   const plan=C.planWidth(objects,street,{...street,options:{...street.options,roadWidthMm:wide}},{side}),what=[k,mm,paved,side,wide].join()
   assert.ok(plan.changes,plan.message)
   assert.ok(!plan.changes.some(P.isLot),what+': the lot stays')
   const now=apply(objects,plan.changes),edge=kerb(turned([find(now,'street')],(4-k)%4)[0])[3]
   assert.deepEqual(at(find(now,'house')),[0,Math.max(back,edge+back-3600)+4500,mm],what+': the house')
   if(paved)assert.equal(at(find(now,'walk'))[1],edge+1500,what+': the walk follows the kerb')
  }
 }
})
// Where the lot begins at the kerb it is carried along, and so is what stands on it.
{
 const objects=[road('street',0,0),...lot([-18000,3600,18000,18600],'a'),make('house','building.villa',0,8100,{buildingType:'piloti',widthMm:9000,depthMm:9000})]
 const {changes}=C.planWidth(objects,objects[0],{...objects[0],options:{...objects[0].options,roadWidthMm:6000}})
 assert.deepEqual([find(changes,'a0'),find(changes,'house')].map(o=>o.position[1]),[4500,7500])
}

// Every leg of a bent street closes a narrow gap to the sidewalk or lot beside it.
function draw(points,objects){
 const at=points[0],first=make('',ROAD,...at,{lengthMm:7200,roadWidthMm:7200}),state=S.start(first,objects,true,{slack:900})
 for(const p of points.slice(1))S.extend(state,p)
 return S.plan(state).roads
}
four(k=>{
 for(const bank of ['lot','walk'])for(const gap of [100,200,400,600]){
  const strip=bank==='lot'?lot([-30000,3600,30000,18600],'a'):[walk('w',5100,60000)]
  const objects=turned(strip,k),n=-gap
  const paths={straight:[[-20000,n],[20000,n]],second:[[-20000,-20000],[-20000,n],[20000,n]],
   middle:[[-20000,-20000],[-20000,n],[20000,n],[20000,-20000]]}
  for(const [name,points] of Object.entries(paths)){
   const roads=turned(draw(points.map(p=>spin(p,k)),objects),(4-k)%4),leg=roads.find(o=>o.rotation%180===0&&Math.abs(o.position[1])<3000)
   assert.equal(kerb(leg)[3],3600,[k,bank,gap,name].join())
   assert.equal(roads.length,points.length-1)
   // The legs still meet at the corners.
   for(const o of roads)if(o!==leg)assert.ok(Math.abs(kerb(o)[3]-3600)<=EPS,[name,kerb(o)].join())
  }
 }
})
console.log('PASS streets in lots: moved, widened, far edges, leftovers, houses at the back, tongues, bent legs')
