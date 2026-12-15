'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','contacts','striping','ground','constraints','roadjoins','sidecorners','slabs','paving','roadstroke'])require('../app/'+name)
const G=AtlasGround,J=AtlasRoadJoins
const road=(id,x,y,rotation,lengthMm=48000,roadClass='local',z=0)=>
 R.create(id,'road.straight',x,y,rotation,z,{lengthMm,roadClass})
const main=road('h',0,0,0)
const stroke=road('v',0,0,90)
const tee=road('side',0,7200,90,21600)
assert.equal(J.resolve([main,tee]).nodes[0].kind,'tee')
assert.equal(J.resolve([main,road('over',0,0,90,48000,'local',150)]).nodes.length,0)
assert.equal(J.resolve([main,road('near',0,14600,90,21000)]).nodes.length,0)
const close=J.resolve([main,road('a',-6000,0,90),road('b',6000,0,90)])
assert.deepEqual(close.nodes.map(n=>n.radius),[2400,2400])
assert.throws(()=>G.read('road.straight',{lengthMm:-1}))
assert.throws(()=>G.read('road.straight',{roadClass:'unknown'}))
for(const [kind,r] of [['local',6000],['collector',10000],['minor',12000],['major',15000]]){
 const roads=[main,road('v',0,0,90,48000,kind)]
 const net=J.resolve(roads)
 assert.equal(net.nodes[0].kind,'cross')
 assert.equal(net.nodes[0].radius,r)
 assert.equal(net.corners.length,4)
 const tile=R.create('p','sidewalk.paving',20500,5100,0,0,{})
 J.alignPaving(tile,net,main.instanceId)
 assert.equal(tile.position[0],20100)
 const state=AtlasPaving.start(roads,tile)
 state.corners=net.corners
 const steps=[[5100,5100],[5100,20100]].flatMap(pt=>AtlasPaving.extend(state,pt).tiles)
 assert.ok(steps.length)
 let length=0
 for(const t of steps){
  const curves=AtlasSideCorners.local(t,net.corners)
  for(const {rim} of AtlasSideCorners.curbs(curves,1500,1500)){
   for(let i=1;i<rim.length;i++)length+=Math.hypot(...rim[i].map((v,j)=>v-rim[i-1][j]))
  }
 }
 assert.ok(Math.abs(length-r*Math.PI/2)<3,kind+' '+length+' / '+r*Math.PI/2)
}
const atCorner=R.create('pad','sidewalk.paving',5100,5100,0,0,{walkHeightMm:150})
const area=[main,stroke,atCorner]
assert.equal(G.surface(area,[3700,3700,0]).z,0)
assert.equal(G.surface(area,[6400,6400,0]).z,150)
const buried=R.create('buried','sidewalk.paving',0,5100)
const withWalk=[main,buried,stroke]
assert.equal(G.surface(withWalk,buried.position).z,0)
assert.equal(G.expand(G.attach(buried,G.context(withWalk))).parts.length,0)
assert.equal(G.surface([main,buried],buried.position).z,150)
const person=R.create('ped','people.walking',3700,3700,0,150,{})
const distant=R.create('other','people.walking',9500,10000,0,241,{})
area.push(person,distant)
G.settle(area,null,stroke)
assert.equal(person.position[2],0)
assert.equal(distant.position[2],241)
G.settle(area.filter(o=>o!==stroke),stroke,null)
assert.equal(person.position[2],150)
const ink={innerWidth:15,outerWidth:30,innerStroke:'#777',outerStroke:'#222',mode:'original'}
const style={roadFill:'#ccc',laneMarking:'#fff'}
for(const dx of [-1,1])for(const dy of [-1,1])for(const width of [3000,4500,6000,7200,8400,9600]){
 const s=AtlasRoadStroke.start(road('a',0,0,0),[])
 s.first.options={roadWidthMm:width}
 AtlasRoadStroke.extend(s,[dx*14400,0])
 AtlasRoadStroke.extend(s,[dx*14400,dy*14400])
 const {roads}=AtlasRoadStroke.plan(s)
 roads[1].instanceId='b'
 const network=J.resolve(roads)
 assert.equal(network.nodes[0].kind,'bend')
 for(const o of roads)for(const angle of [45,135,225,315]){
  const {box,html}=AtlasSlabs.draw({...o,joins:network.byId.get(o.instanceId)},angle,style,ink)
  assert.ok(html.includes('road-bend')&&!/NaN|Infinity/.test(html)&&box.every(Number.isFinite))
 }
}
console.log('PASS · L/T/X, elbow widths, 4 road classes, paving continuity, grade restoration, short arms and separate levels')
