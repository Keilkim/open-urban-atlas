'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','contacts','striping','ground','constraints','roadjoins','sidecorners','slabs','paving','roadstroke','curbbrush'])require('../app/'+name)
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
// Two staggered tees on opposite sides do not consume each other's
// kerb. Widening one must not flatten the turns on the far side.
for(const angle of [0,90,180,270]){
 const arm=(id,x,y,dir=0,len=48000)=>{
  const [a,b]=R.rot([x,y],angle)
  return road(id,a,b,(angle+dir)%360,len)
 }
 const trunk=arm('m',0,0),left=arm('l',-5500,-7200,270,21600),right=arm('r',5500,7200,90,21600)
 const resolve=(...arms)=>J.resolve([trunk,...arms]).nodes.map(n=>n.radius).sort((a,b)=>a-b)
 assert.deepEqual(resolve(left,right),[6000,6000])
 right.options.roadWidthMm=13200
 assert.deepEqual(resolve(right,left),[6000,9000])
 // The other side has a tee between two mouths on the same kerb.
 // The outer two must still share their intervening 14.8 m.
 const a=arm('a',-11000,-7200,270,21600),b=arm('b',11000,-7200,270,21600)
 a.options.roadClass=b.options.roadClass='collector'
 assert.deepEqual(resolve(a,arm('c',0,7200,90,21600),b),[6000,7400,7400])
 assert.deepEqual(resolve(left,arm('d',5500,-7200,270,21600)),[1900,1900])
}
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
const style={roadFill:'#ccc',laneMarking:'#fff',sidewalkFill:'#f1f0ee',curbFill:'#ffffff'}
// The wider incident road drives both halves of a return. Keep the
// nominal class reference intact even when nearby ends cap the drawing.
for(const [width,radius] of [[6000,6000],[7200,6000],[8400,6600],[9600,7200],[13200,9000],[19200,12000]]){
 for(const [kind,count] of [['bend',1],['tee',2],['cross',4]])for(const horizontal of [true,false]){
  const arm=(id,r,own,other,through)=>{
   const low=through?-30000:-other/2
   const mid=(low+30000)/2
   const o=road(id,r?0:mid,r?mid:0,r,30000-low)
   o.options.roadWidthMm=own
   return o
  }
  const a=horizontal?width:6000,b=horizontal?6000:width
  const roads=[arm('a',0,a,b,kind!=='bend'),arm('b',90,b,a,kind==='cross')]
  const network=J.resolve(roads)
  assert.equal(network.corners.length,count)
  assert.equal(network.nodes[0].kind,kind)
  assert.equal(network.nodes[0].target,6000)
  assert.equal(network.nodes[0].radius,radius)
  for(const o of roads){
   const joins=network.byId.get(o.instanceId)
   assert.ok(joins.arcs.every(arc=>arc.r===radius))
   assert.ok(joins.edges.every(edge=>edge.from>=-o.options.lengthMm/2&&edge.to<=o.options.lengthMm/2))
   for(const angle of [45,135,225,315]){
    const drawing=AtlasSlabs.draw({...o,joins},angle,style,ink)
    assert.ok(!/NaN|Infinity/.test(drawing.html)&&drawing.box.every(Number.isFinite))
   }
  }
  // Paint both banks of the positive quadrant and measure the visible
  // curb across every clipped tile, including the interior row.
  const x=b/2+1500,y=a/2+1500
  const tile=R.create('t','sidewalk.paving',x+15000,y)
  const state=AtlasPaving.start(roads,tile)
  state.corners=network.corners
  let length=0
  for(const p of [[x,y],[x,y+15000]])for(const t of AtlasPaving.extend(state,p).tiles){
   const curves=AtlasSideCorners.local(t,network.corners)
   for(const {rim} of AtlasSideCorners.curbs(curves,1500,1500))
    for(let j=1;j<rim.length;j++)length+=Math.hypot(...rim[j].map((v,i)=>v-rim[j-1][i]))
  }
  assert.ok(Math.abs(length-radius*Math.PI/2)<3,kind+' '+width+' curb length: '+length)
 }
}
{
 const major=road('major',0,0,90,80000,'major')
 major.options.roadWidthMm=19200
 const network=J.resolve([major,main])
 const [node]=network.nodes
 assert.equal(node.target,15000)
 assert.equal(node.preferred,21000)
 assert.equal(node.radius,14400)
}
for(const dx of [-1,1])for(const dy of [-1,1])for(const width of G.allowed('road.straight','roadWidthMm')){
 const s=AtlasRoadStroke.start(road('a',0,0,0),[])
 s.first.options={roadWidthMm:width}
 const leg=width>9600?2200:14400
 AtlasRoadStroke.extend(s,[dx*leg,0])
 AtlasRoadStroke.extend(s,[dx*leg,dy*leg])
 const {roads}=AtlasRoadStroke.plan(s)
 roads[1].instanceId='b'
 const network=J.resolve(roads)
 assert.equal(network.nodes[0].kind,'bend')
 for(const o of roads)for(const angle of [45,135,225,315]){
  const {box,html}=AtlasSlabs.draw({...o,joins:network.byId.get(o.instanceId)},angle,style,ink)
  assert.ok(html.includes('road-bend')&&!/NaN|Infinity/.test(html)&&box.every(Number.isFinite))
 }
}

// A second street cutting through pre-existing paving used to erase one bank
// of a repeated row but leave its lines on the asphalt. Test the projected
// geometry rather than relying on a later SVG layer to cover the mistake.
for(const turn of [0,90,180,270])for(const side of [-1,1]){
 const at=(x,y)=>R.rot([x,side*y],turn)
 const item=(id,x,y,repeat=1,r=0)=>R.create(id,'sidewalk.paving',...at(x,y).slice(0,2),(turn+r)%360,0,{repeat})
 const street=road('m',0,0,turn),branch=road('b',0,0,(turn+90)%360)
 const tile=item('row',0,5100,9),before=[street,tile],objects=[...before,branch]
 const snapshot=JSON.stringify(objects)
 const layout=G.context(objects),shaped=G.attach(tile,layout)
 const draw=(tile,angle)=>AtlasSlabs.draw(tile,angle,style,ink,tile.contacts).html
 for(const angle of [45,135,225,315]){
  const html=draw(shaped,angle)
  assert.equal(html.match(/data-ground="pavement"/g)?.length,2)
  for(const [,d] of html.matchAll(/<path d="([^"]+)"[^>]+data-stroke="innerStroke"/g)){
   for(const line of d.split('M').slice(1)){
    const xs=line.split('L').map(pair=>{
     const [x,y]=pair.split(' ').map(Number),dx=x/(2*.8660254)
     return R.rot([y+150+dx,y+150-dx],45-angle)[0]
    })
    assert.ok(xs.every(x=>x>=3599.98)||xs.every(x=>x<=-3599.98),'paving joint crosses asphalt')
   }
  }
 }
 const spans=AtlasCurbBrush.prepare(objects).edges.map(e=>[e.lo,e.hi])
 assert.deepEqual(spans,[[-13500,-9600],[9600,13500]])
 assert.equal(G.surface(objects,at(3100,6200)).z,0)
 assert.equal(G.surface(objects,at(12500,6200)).z,150)
 assert.equal(G.surface(before,at(3100,6200)).z,150)
 assert.equal(G.attach(tile,G.context(before)).mask,undefined)
 assert.equal(JSON.stringify(objects),snapshot)

 // The same regression on single tiles left a long outer stroke running
 // through the mouth of a T junction, including across the opposite view.
 const row=Array.from({length:9},(_,i)=>item('t'+i,(i-4)*3000,5100))
 const stem=road('v',...at(0,7200).slice(0,2),(turn+90)%360,21600)
 const tee=[...row,street,stem]
 const state=G.context(tee)
 assert.equal(state.network.nodes[0].kind,'tee')
 assert.equal(state.network.covered.has('t4'),true)
 for(const i of [3,5]){
  const o=G.attach(row[i],state)
  assert.equal(o.mask.panels.length,1)
  assert.equal(o.mask.panels[0][2]-o.mask.panels[0][0],900)
 }
 // A larger turn can consume entire tiles outside the two straight decks.
 // They should disappear from both SVG and placement without being deleted.
 const wider=G.context([street,road('m2',0,0,(turn+90)%360,48000,'major'),...row])
 for(const i of [2,3,4,5,6]){
  const o=G.attach(row[i],wider)
  assert.equal(G.expand(o).parts.length,0)
  assert.equal(G.support(o,o.position),null)
 }
}
const tile=(id,x,y,r=0,walkHeightMm=150)=>R.create(id,'sidewalk.paving',x,y,r,0,{walkHeightMm})
for(const r of [0,90,180,270]){
 const center=tile('m',0,0),above=tile('a',0,-3000,r),below=tile('b',0,3000,r)
 const draw=objects=>AtlasSlabs.draw(G.attach(center,G.context(objects)),45,style,ink).html
 const strip=draw([center,above,below])
 assert.doesNotMatch(strip,/outerStroke/)
 assert.match(draw([center,above,tile('b',0,3000,r,100)]),/outerStroke/)
 assert.match(draw([center,above]),/outerStroke/)
}
console.log('PASS · L/T/X, 8 widths, 4 road classes, paving seams, curb visibility, grade restoration, short arms and separate levels')
