// node tools/test_roadstroke.js
'use strict'
const assert=require('node:assert/strict')
const R=require('../app/recipes')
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
assert.deepEqual(path(Array.from({length:145},(_,i)=>[i*100,i*95])),[straight])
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
assert.equal(span(run([[3599,0]]).roads[0]),7200)
assert.equal(span(run([[3600,0]]).roads[0]),14400)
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
 assert.equal(AtlasRoadJoins.resolve([main,cross(6300)]).nodes[0].kind,'cross')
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
console.log('PASS · continuous turns, retracing, diagonal jitter, six widths, T/X snapping, collinear joins, custom styles, long drags')
