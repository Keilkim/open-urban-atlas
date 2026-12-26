// node tools/test_roadstroke.js
'use strict'
const assert=require('node:assert/strict')
const R=require('../app/recipes')
require('../app/strokepath')
const S=require('../app/roadstroke')
require('../app/roadjoins')
const road=(id='new',x=0,y=0,r=0,options={},z=0)=>R.create(id,'road.straight',x,y,r,z,options)
function run(path,objects=[],first=road(),snap=true){
 const before=JSON.stringify([first,objects,path])
 const state=S.start(first,objects,snap)
 for(const p of path)S.extend(state,p)
 const result=S.plan(state)
 assert.deepEqual(S.plan(state),result,'a preview must not consume its input')
 assert.equal(JSON.stringify([first,objects,path]),before)
 return result
}
const span=o=>o.options.lengthMm||o.options.repeat*7200
const range=o=>{
 const x=o.position[o.rotation%180?1:0]
 return [x-span(o)/2,x+span(o)/2]
}
const shape=o=>[...o.position,o.rotation,span(o)]
const path=points=>run(points).roads.map(shape)
const single=run([],[],road('a',639,102,270)).roads
assert.equal(single.length,1)
assert.deepEqual(shape(single[0]),[639,102,0,270,7200])
for(const angle of [0,90,180,270]){
 const points=[0,1800,9100,14400].map(t=>R.rot([t,0],angle))
 const [a]=run(points).roads
 assert.deepEqual(a.position,R.rot([7200,0],angle).map(n=>n||0))
 assert.equal(a.rotation,angle)
 assert.deepEqual(a.options,{repeat:3})
}
const x=[14400,0],y=[14400,14400],back=[0,14400]
const straight=[7200,0,0,0,21600],down=[14400,7200,0,90,21600]
assert.deepEqual(path([x,y]),[straight,down])
assert.deepEqual(path([x,y,x]),[straight])
assert.deepEqual(path([x,y,back,y,x]),[straight])
assert.deepEqual(path([x,y,back,[0,0],x]),[straight,down,[7200,14400,0,180,21600],[0,7200,0,270,21600]])
assert.deepEqual(path([[200,0],[100,14400]]),[[0,7200,0,90,21600]])
assert.deepEqual(path([[7200,500],[10300,-350],[14400,410]]),[straight])
// A slanted line that was drawn straight stays straight. It must not depend on
// which of two nearly equal axes a trembling hand happens to favour.
for(const k of [.95,1,1.05]){
 const roads=path(Array.from({length:145},(_,i)=>[i*100,i*100*k]))
 assert.equal(roads.length,1,'no corner on a straight line '+k)
 assert.ok(roads[0][roads[0][3]%180?0:1]===0,'it starts under the press')
}
const sampled=Array.from({length:144},(_,i)=>[14400,i*100+100])
assert.deepEqual(path([x,...sampled]),[straight,down])
for(const width of [3000,4500,6000,7200,8400,9600]){
 const first=road('head',101,13,0,{roadWidthMm:width})
 const {roads:[a,b,c]}=run([[12099,8],[12100,15600],[-4800,15600]],[],first)
 assert.equal(a.instanceId,'head')
 assert.equal(b.instanceId,'')
 assert.equal(c.instanceId,'')
 assert.equal(range(a)[1],b.position[0]+width/2)
 assert.deepEqual(range(b),[a.position[1]-width/2,c.position[1]+width/2])
 assert.equal(range(c)[1],b.position[0]+width/2)
 assert.ok([a,b,c].every(r=>r.options.roadWidthMm===width))
 assert.ok([a,b,c].every(r=>!('lengthMm' in r.options&&'repeat' in r.options)))
}

for(const width of [3000,4500,6000,7200,8400,9600]){
 const first=road('head',0,0,0,{roadWidthMm:width})
 const {roads}=run([x,y,back,[0,0]],[],first)
 assert.equal(roads.length,4)
 for(const leg of roads)assert.deepEqual(range(leg),[-width/2,14400+width/2])
}
const main=road('main',0,0,0,{repeat:3,roadWidthMm:9600})
const branch=(from,to,snap=true,objects=[main])=>run([to],objects,road('new',...from),snap).roads[0]
assert.deepEqual(run([], [main],road('new',0,0,90)),{roads:[],remove:[]})
assert.deepEqual(run([[0,1000]], [main]),{roads:[],remove:[]})
// The street ends where the hand stopped, not at the next whole module. Only
// a hand that is already close to a whole module is drawn to it.
for(const [to,mm] of [[3600,10800],[5000,12200],[6800,14000],[6900,14400],[7500,14400],[7600,14800]])
 assert.equal(span(run([[to,0]]).roads[0]),mm,to)
const t=branch([0,-20000],[0,-3200])
assert.equal(range(t)[1],4800)
assert.equal(range(branch([0,2600],[0,20000]))[0],-4800)
assert.equal(branch([10700,-20000],[10700,0]).position[0],7200)
assert.equal(branch([10700,-20000],[10700,0],false).position[0],10700)
assert.equal(branch([10700,-20000],[10700,0],true,[{...main,position:[0,0,80]}]).position[0],10700)
const crossed=branch([0,-14400],[0,14400])
assert.deepEqual(range(crossed),[-18000,18000])
// A through stroke passes an open end without either pointer endpoint
// touching the original street. Do not keep a 30 cm phantom fourth arm.
for(const side of [-1,1])for(const dir of [-1,1]){
 const cross=(n,snap=true)=>branch([side*n,dir*14400],[side*n,-dir*14400],snap)
 const edge=cross(6900)
 assert.equal(edge.position[0],side*7200)
 assert.deepEqual(range(edge),[-18000,18000])
 assert.equal(AtlasRoadJoins.resolve([main,edge]).nodes[0].kind,'tee')
 assert.equal(cross(6900,false).position[0],side*6900)
 // Nor a stub of up to half a street, 0.9 to 3.4 m. A longer arm is meant.
 for(const n of [6300,5800,5300,4800,3800])
  assert.deepEqual([cross(n).position[0],AtlasRoadJoins.resolve([main,cross(n)]).nodes[0].kind],[side*7200,'tee'],n)
 assert.equal(cross(3300).position[0],side*3300)
 assert.equal(AtlasRoadJoins.resolve([main,cross(3300)]).nodes[0].kind,'cross')
 // With its end below the new street there is no arm, and nothing moves.
 assert.equal(cross(9000).position[0],side*9000)
}
// Two streets that end about here become clean corners both.
{
 const pair=[road('one',0,0,0,{lengthMm:21600}),road('two',500,20000,0,{lengthMm:21600})]
 for(const n of [5000,6200,7000]){
  const both=run([[n,34000]],pair,road('new',n,-14000)).roads[0]
  assert.equal(both.position[0],7700,n)
  assert.ok(AtlasRoadJoins.resolve([...pair,both]).nodes.every(o=>o.kind==='tee'))
 }
}

const old=road('old',0,0,0,{repeat:2})
assert.deepEqual(run([], [old]),{roads:[],remove:[]})
const joined=run([[18000,0]],[old],road('fresh',7300,240))
assert.deepEqual(joined.remove,['old'])
assert.equal(joined.roads[0].instanceId,'old')
assert.equal(joined.roads[0].position[1],0)
assert.equal(range(joined.roads[0])[0],-7200)
assert.equal(run([[18000,0]],[old],road('fresh',7300,240),false).remove.length,0)
const chain=run([[14400,0]],[road('far',21600),road('near',-7200)])
assert.equal(chain.roads.length,1)
assert.equal(chain.roads[0].options.repeat,5)
assert.deepEqual(chain.remove.sort(),['far','near'])
for(const patch of [{roadWidthMm:6000},{roadClass:'major'},{edgeLines:'none'},{centerLines:false}]){
 const custom={...old,options:{...old.options,...patch}}
 const result=run([x],[custom])
 assert.deepEqual(result.remove,[])
 assert.deepEqual(range(result.roads[0]),[7200,18000])
}
assert.deepEqual(run([x],[{...old,ink:{fill:'#123456'}}]).remove,[])
const left=road('left',0,0,0,{edgeLines:'left'})
const right=road('right',14400,0,180,{edgeLines:'right'})
assert.deepEqual(run([[0,0]],[left],right).remove,['left'])
const long=run([[200000,0]])
assert.ok(long.roads.length>1)
for(const [i,o] of long.roads.entries()){
 assert.ok(span(o)>=100&&span(o)<=86400)
 if(i>0)assert.equal(range(long.roads[i-1])[1],range(o)[0])
}

// Closing a loop in several strokes should have exactly the same four
// bends as a single gesture, including when the last bank is a little short.
for(const angle of [0,90,180,270]){
 const xy=(x,y)=>R.rot([x,y],angle).slice(0,2)
 const end=(id,x,y,r=0)=>road(id,...xy(x,y),(angle+r)%360)
 const place=(existing,id,from,...points)=>{
  const {roads,remove}=run(points.map(pt=>xy(...pt)),existing,end(id,...from))
  return existing.filter(o=>!remove.includes(o.instanceId)).concat(roads.map((o,i)=>({...o,instanceId:o.instanceId||id+i})))
 }
 const nodes=objects=>globalThis.AtlasRoadJoins.resolve(objects).nodes
 const corners=objects=>{
  const net=nodes(objects)
  assert.equal(net.length,4)
  assert.ok(net.every(n=>n.kind==='bend'&&n.radius>=5000))
 }
 const start=[-9400,-9400],right=[9400,-9400],bottom=[9400,9400]
 const elbow=place([],'e',start,right,bottom)
 const u=place(elbow,'u',[9100,9100],[-9300,9100])
 corners(place(u,'l',[-9000,9200],[-9000,-8900]))
 corners(place(elbow,'z',[9200,9400],[-9100,9400],[-9100,-9300]))
 corners(place([],'o',start,right,bottom,[-8400,9300],[-8400,-10500]))
 corners(place([],'p',start,right,bottom,[-10500,9400],[-10500,-8100]))
 const line=place([],'a',start,right)
 assert.equal(nodes(place(line,'b',[9000,-9000],bottom))[0].kind,'bend')
 assert.equal(nodes(place(line,'c',[0,-9400],[0,9400]))[0].kind,'tee')
 assert.equal(nodes(place(line,'d',[0,-19200],[0,9400]))[0].kind,'cross')
 const neighbor=place([],'n',[8100,0],[15300,0])
 const connected=place(neighbor,'k',[-9400,0],[1000,-300])
 assert.equal(connected.length,1)
 assert.equal(span(connected[0]),31900)

 // The file splits a long road into runs of at most 86.4 m. A seam must
 // neither truncate the arc nor turn a real branch into two elbows.
 const corner=place([],'corner',[-6900,-9000],[43500,-9000],[43500,9000])
 const extended=place(corner,'more',[-6900,-9000],[-43000,-9000])
 assert.equal(nodes(extended).length,1)
 assert.equal(nodes(extended)[0].radius,6000)
 const through=extended.filter(o=>(o.rotation-angle)%180===0)
 assert.equal(through.length,2)
 const seam=Math.min(...through.map(o=>range(o)[1]))
 const atSeam=R.rot(angle%180?[0,seam]:[seam,0],-angle)[0]
 const tee=place(extended,'stem',[atSeam,-9000],[atSeam,15000])
 assert.deepEqual(nodes(tee).map(n=>n.kind).sort(),['bend','tee'])
 const four=place(extended,'vertical',[atSeam,-24000],[atSeam,15000])
 assert.deepEqual(nodes(four).map(n=>n.kind).sort(),['bend','cross'])
}
// A slanted stroke across a street makes one plain junction where the hand
// crossed, never a second carriageway squeezed against the first.
{
 const through=R.create('through','road.straight',0,0,0,0,{lengthMm:36000})
 const cross=(points,options)=>{
  const state=S.start(R.create('new','road.straight',...points[0],0,0,{}),[through],true,{slack:900,step:100,...options})
  for(const p of points.slice(1))S.extend(state,p)
  const {roads,remove}=S.plan(state),objects=[through].filter(o=>!remove.includes(o.instanceId))
   .concat(roads.map((o,i)=>({...o,instanceId:o.instanceId||'part'+i})))
  return {objects,nodes:globalThis.AtlasRoadJoins.resolve(objects).nodes}
 }
 for(const degrees of [30,45,60,90,120,135,150])for(const wobble of [0,250]){
  const [c,s]=[Math.cos(degrees*Math.PI/180),Math.sin(degrees*Math.PI/180)]
  const points=Array.from({length:41},(_,i)=>{const t=-13000+650*i,w=wobble*Math.sin(i*1.7);return [2000+t*c-w*s,t*s+w*c]})
  const {objects,nodes}=cross(points)
  assert.equal(objects.length,2,degrees+'°')
  assert.deepEqual(nodes.map(n=>n.kind),['cross'],degrees+'°')
  assert.ok(Math.abs(nodes[0].x-2000)<900,degrees+'° meets at '+nodes[0].x)
 }
 // A hand that first runs beside the street and then turns means both parts.
 const beside=cross([[-14000,-11000],[-6000,-11000],[8000,-11000],[8000,-4000],[8000,12000]])
 assert.equal(beside.objects.length,3)
 assert.deepEqual(beside.nodes.map(n=>n.kind).sort(),['bend','cross'])
 // With a fixed direction the hand only sets the length.
 for(const [axis,rotation] of [[0,0],[1,90]]){
  const {objects}=cross([[-9000,-30000],[2000,-26000],[4000,-15000]],{axis})
  assert.equal(objects.length,2)
  assert.equal(objects[1].rotation%180,rotation)
 }
 // Going on from an open end lines up with it, also from half a street aside.
 for(const aside of [-3000,-1200,900,3000]){
  const {objects}=cross([[22000,aside],[33000,aside],[44000,aside]])
  assert.equal(objects.length,1,aside+' mm aside')
 }
}
// A stroke that runs into itself keeps the longest part that does not. Nothing
// would be left of it if the whole stroke were refused.
{
 const C=require('../app/constraints'),number=roads=>roads.map((o,i)=>({...o,instanceId:o.instanceId||'part'+i}))
 const clash=({roads})=>number(roads).some((o,i,all)=>C.check(all.slice(0,i),null,o,{stroke:true}))
 const fit=points=>{
  const state=S.start(road('new',...points[0]),[],true,{slack:900,step:100})
  for(const p of points.slice(1))S.extend(state,p)
  return {whole:S.plan(state),...S.fit(state,plan=>({issue:clash(plan)?{self:true}:null}))}
 }
 const total=roads=>roads.reduce((sum,o)=>sum+span(o),0)
 for(const [points,mm] of [
  [[[0,0],[-13738,-3313],[-3768,-5781],[6861,-5113],[-1299,-10923],[-3768,-521]],75000],
  [[[0,0],[-11431,14156],[6708,22650],[-7011,33217],[3083,15119],[-4250,9457],[1759,3410]],110000],
 ])for(const path of [points,points.slice().reverse()]){
  const {whole,roads,issue,trimmed}=fit(path)
  assert.ok(clash({roads:whole.roads})||path!==points)
  assert.equal(issue,null)
  assert.ok(!clash({roads}))
  assert.equal(!!trimmed,clash({roads:whole.roads}))
  assert.ok(total(roads)>mm,'kept '+total(roads))
 }
 // A loop closes into one block, wherever on it the hand began.
 for(const [rx,ry] of [[9000,9000],[20000,14000]])for(let k=0;k<24;k++){
  const at=i=>{const a=(k/24+i/40)*2*Math.PI;return [Math.round(rx*Math.cos(a)),Math.round(ry*Math.sin(a))]}
  const {roads,issue}=fit(Array.from({length:40},(_,i)=>at(i)))
  assert.equal(issue,null)
  assert.equal(roads.length,4,'start '+k)
  const plan=globalThis.AtlasRoadJoins.resolve(roads.map((o,i)=>({...o,instanceId:'side'+i})))
  assert.deepEqual(plan.nodes.map(n=>n.kind),['bend','bend','bend','bend'],'start '+k)
 }
 // A narrow way back is spread to the width of the street instead.
 for(const gap of [4000,5000,6500]){
  const {roads,trimmed}=fit([[0,0],[40000,0],[40000,gap],[12000,gap]])
  assert.ok(!trimmed)
  assert.equal(roads.length,3)
  assert.equal(Math.abs(roads[2].position[1]-roads[0].position[1]),7200)
 }
}
console.log('PASS · continuous turns, retracing, diagonal jitter, six widths, T/X snapping, collinear joins, slanted crossings, fixed direction, custom styles, long drags, strokes that run into themselves')
