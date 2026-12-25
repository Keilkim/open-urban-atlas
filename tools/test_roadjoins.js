'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','contacts','striping','ground','access','constraints','plots','roadjoins','sidecorners','slabs','paving','strokepath','roadstroke','walkstroke','curbbrush'])require('../app/'+name)
const G=AtlasGround,J=AtlasRoadJoins
// The strip that a hand draws along both kerbs of a corner.
function bank(roads,corners,[x,y],length){
 const points=[[x+length,y],[x,y],[x,y+length]],first=R.create('t','sidewalk.paving',...points[0])
 const state=AtlasWalkStroke.start(roads,first,points[0],{slack:1700,corners})
 for(const p of points.slice(1))AtlasWalkStroke.extend(state,p)
 return AtlasWalkStroke.plan(state).tiles
}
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
 const steps=bank(roads,net.corners,[5100,5100],15400)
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
  let length=0
  for(const t of bank(roads,network.corners,[b/2+1500,a/2+1500],15000)){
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
 // The shortest turn that is still drawn as a turn on a wide street.
 const leg=width>9600?width*.6:14400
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
// A house keeps the ground below it: the corner it stands in is as sharp as that
// takes and no sharper, and all other corners stay as they were.
{
 let seed=20261225
 const random=()=>{seed=Math.imul(seed^seed>>>15,seed|1);seed^=seed+Math.imul(seed^seed>>>7,seed|61);return((seed^seed>>>14)>>>0)/4294967296}
 const pick=list=>list[Math.floor(random()*list.length)],side=()=>pick([-1,1,1]),C=AtlasConstraints
 const kinds=[['building.villa',{buildingType:'piloti',widthMm:7600,depthMm:6000,frontDepthMm:3000}],['building.house',{buildingType:'house',widthMm:4200,depthMm:5000}],
  ['building.public',{buildingType:'library',widthMm:16000,depthMm:9000}],['landmark.sungnyemun',{}],['drawing.1',{drawingKind:'building',widthMm:5000,depthMm:8000}]]
 const shapes={bend:[[0,24000,0,24000]],tee:[[-24000,24000,0,24000]],cross:[[-24000,24000,-24000,24000]]}
 // How far the asphalt of a round corner reaches in under a house.
 const under=(c,o,r)=>{
  let most=-Infinity
  const ring=C.footprint(o)
  for(let i=0;i<=40;i++)for(let j=0;j<=40;j++){
   const at=k=>ring[0][k]+(ring[1][k]-ring[0][k])*i/40+(ring[3][k]-ring[0][k])*j/40
   const u=c.sx*(at(0)-c.x),v=c.sy*(at(1)-c.y)
   if(u>0&&v>0&&u<r&&v<r)most=Math.max(most,Math.hypot(r-u,r-v)-r)
  }
  return most
 }
 let sharp=0,same=0
 for(let n=0;n<900;n++){
  const [kind,[[l,r,t,b]]]=pick(Object.entries(shapes)),wide=[pick([7200,13200,19200]),pick([7200,9600])],dir=[pick([0,180]),pick([90,270])]
  const start=(lo,other)=>lo||-other/2,X=start(l,wide[1]),Y=start(t,wide[0])
  const roads=[road('a',(X+r)/2,0,dir[0],r-X),road('b',0,(Y+b)/2,dir[1],b-Y)]
  roads.forEach((o,i)=>{o.options.roadWidthMm=wide[i]})
  const free=J.resolve(roads),houses=[]
  assert.equal(free.nodes[0].kind,kind)
  for(let i=0;i<1+random()*3;i++){
   const [code,options]=pick(kinds),o=R.create('h'+i,code,side()*Math.round(60+random()*70)*100,side()*Math.round(60+random()*70)*100,pick([0,90,180,270]),pick([0,150,3000]),{...options})
   if(random()<.3)o.options.mapAngleDeg=pick([-30,20,45])
   if(roads.some(q=>C.overlapArea(q,o)>.001))continue
   houses.push(o)
  }
  const now=J.resolve([...roads,...houses]),find=c=>now.corners.find(d=>d.x===c.x&&d.y===c.y&&d.sx===c.sx&&d.sy===c.sy)?.r||0
  assert.deepEqual(now.nodes,free.nodes)
  for(const c of free.corners){
   const size=find(c),deep=r=>Math.max(...houses.map(o=>under(c,o,r)),-Infinity)
   assert.ok(size<=c.r&&deep(size)<=10,[kind,c.r,size,deep(size)].join())
   if(size===c.r){same++;continue}
   sharp++
   // Fifteen centimetres rounder and the curve is below the house.
   const more=houses.some(o=>{
    const at=C.footprint(o).map(p=>[c.sx*(p[0]-c.x),c.sy*(p[1]-c.y)])
    return at.some(([u,v])=>u>=0&&v>=0&&u+v+Math.sqrt(2*u*v)<size+150)||at.some(([u,v],i)=>{
     const [a,b]=at[(i+1)%4],cross=[[u,a,v,b],[v,b,u,a]].some(([m,n,p,q])=>(m<0)!==(n<0)&&p+(q-p)*-m/(n-m)>=0&&p+(q-p)*-m/(n-m)<size+150)
     return cross
    })
   })
   assert.ok(more,'a corner of '+c.r+' is '+size+' for no reason')
  }
  // Both streets draw the same corners, and crossings keep clear of the whole curve.
  for(const o of roads){
   const join=now.byId.get(o.instanceId),before=free.byId.get(o.instanceId)
   assert.deepEqual(join.edges.map(({full,from,to,sign})=>({from,to,sign,...full})),before.edges)
   for(const arc of join.arcs)assert.ok(arc.r===0||now.corners.some(c=>c.r===arc.r))
   assert.ok(!/NaN|Infinity/.test(AtlasSlabs.draw({...o,joins:join},45,style,ink).html))
  }
 }
 assert.ok(sharp>100&&same>500,[sharp,same].join())
}
{
 // One house at a crossing, right at both kerbs, near them, and gone again.
 const C=AtlasConstraints,villa=(x,y,z=0,options={})=>R.create('villa','building.villa',x,y,0,z,{buildingType:'piloti',widthMm:8000,depthMm:6000,frontDepthMm:3000,...options})
 const site=R.create('site','sidewalk.paving',0,0,0,0,{site:true,lengthMm:40000,walkWidthMm:40000,walkHeightMm:150}),streets=[main,stroke,site]
 const radii=(...more)=>[[-1,-1],[1,-1],[1,1],[-1,1]].map(([sx,sy])=>G.context([...streets,...more]).network.corners.find(c=>c.sx===sx&&c.sy===sy)?.r||0)
 assert.deepEqual(radii(),[6000,6000,6000,6000])
 for(const z of [150,3000,12000])assert.deepEqual(radii(villa(7600,6600,z)),[6000,6000,0,6000])
 assert.deepEqual(radii(villa(8600,7600)),[6000,6000,3400,6000])
 assert.deepEqual(radii(villa(10600,9600)),[6000,6000,6000,6000])
 // The yard in front of a house belongs to it.
 assert.deepEqual(radii(villa(-8600,-10600)),[3400,6000,6000,6000])
 assert.deepEqual(radii(villa(-8600,-10600,0,{frontDepthMm:0})),[6000,6000,6000,6000])
 // What hangs on a wall or a deck is no house on this ground.
 assert.deepEqual(radii(villa(7600,6600,0,{mount:{id:'x'}})),[6000,6000,6000,6000])
 // A tree has a place in the corner of the lot beside the house, and none without it.
 const box=[3900,6100,4500,6700]
 assert.ok(C.asphalt(streets)(box))
 assert.equal(C.asphalt([...streets,villa(8600,7600)])(box),undefined)
 // Whoever stands there goes down when the house leaves and up when it comes.
 const guard=R.create('guard','people.standing',4100,6400,0,150),house=villa(8600,7600,150),scene=[...streets,guard,house]
 G.settle(scene,null,house)
 assert.equal(guard.position[2],150)
 scene.pop()
 G.settle(scene,house,null)
 assert.equal(guard.position[2],0)
 scene.push(house)
 G.settle(scene,null,house)
 assert.equal(guard.position[2],150)
 // A small house whose middle lies on the asphalt of a very round corner gets its lot back.
 const wide=[road('h2',0,0,0,48000,'major'),road('v2',0,0,90,48000,'major'),site],small=villa(5700,5700,0,{widthMm:4000,depthMm:4000,frontDepthMm:0})
 assert.equal(G.surface(wide,small.position).z,0)
 assert.equal(G.foundation(wide,small).z,150)
 // The hand sees which corners a house would change before it is put down.
 const {corners}=G.context(streets).network
 assert.equal(J.narrowed(corners,[villa(10600,9600)]),'')
 assert.equal(J.narrowed(corners,[villa(8600,7600)]).split(',').filter(r=>r==='3400').length,1)
 assert.equal(J.narrowed(corners,[tile('t',8600,7600)]),'')
}
{
 // A long street is stored in pieces. Wherever their joint lies, its corners are
 // those of the street in one piece, and one of the pieces draws each curve.
 const style={outerStroke:'#223',innerStroke:'#223',roadFill:'#778',laneMarking:'#fff'},ink={mode:'original',innerWidth:.7,outerWidth:1.1}
 const plain=({byId,corners,nodes})=>({corners:corners.map(({ids,...c})=>c),nodes:nodes.map(({kind,radius,target})=>[kind,radius,target])})
 for(const angle of [0,90,180,270])for(const flip of [0,180])for(const across of [false,true])for(let seam=-16000;seam<=16000;seam+=1000){
  const at=(id,x,y,dir,len)=>road(id,...R.rot([x,y],angle).slice(0,2),(angle+dir)%360,len)
  const lo=-60000,hi=60000,one=at('one',0,0,0,hi-lo),pair=[at('p',(lo+seam)/2,0,0,seam-lo),at('q',(seam+hi)/2,0,flip,hi-seam)]
  const side=[at('s',0,across?0:8000,90,across?48000:23200)],label=[angle,flip,across,seam].join()
  const whole=J.resolve([one,...side]),parts=J.resolve([...pair,...side])
  assert.deepEqual(plain(parts),plain(whole),label)
  assert.deepEqual(parts.byId.get('s'),whole.byId.get('s'),label)
  const joins=pair.map(o=>parts.byId.get(o.instanceId)),own=joins.flatMap(j=>j?.arcs.filter(a=>!a.shared)||[])
  assert.equal(own.length,whole.byId.get('one').arcs.length,label)
  assert.equal(joins.flatMap(j=>j?.info||[]).length,1,label)
  // Together the pieces have the kerb line and the centre line of the whole one.
  const u=angle%180?1:0,open=(o,key)=>(o.joins?.[key]||[]).map(({from,to,sign})=>{
   const dir=o.rotation>=180?-1:1,half=o.options.lengthMm/2,[a,b]=[from,to].map(n=>o.position[u]+dir*Math.max(-half,Math.min(half,n)))
   return b===a?null:[Math.min(a,b),Math.max(a,b),(sign||0)*(u?-dir:dir)||0]
  }).filter(Boolean)
  const joined=rows=>rows.sort((a,b)=>a[2]-b[2]||a[0]-b[0]).reduce((list,r)=>{
   const last=list.at(-1)
   if(last?.[2]===r[2]&&last[1]>=r[0])last[1]=Math.max(last[1],r[1])
   else list.push([...r])
   return list
  },[])
  for(const key of ['edges','centers','trims'])assert.deepEqual(joined(pair.flatMap((o,i)=>open({...o,joins:joins[i]},key))),joined(open({...one,joins:whole.byId.get('one')},key)),label+' '+key)
  for(const [i,o] of pair.entries())assert.ok(!/NaN|Infinity/.test(AtlasSlabs.draw({...o,joins:joins[i]},45,style,ink).html))
 }
 // A street also runs on where its width changes right beside the mouth. The corner
 // on that side has no room for a curve.
 for(const angle of [0,90,180,270])for(const wide of [12000,6000]){
  const at=(id,x,y,dir,lengthMm,roadWidthMm=7200)=>R.create(id,'road.straight',...R.rot([x,y],angle).slice(0,2),(angle+dir)%360,0,{lengthMm,roadWidthMm})
  const {nodes,corners,byId}=J.resolve([at('l',-15000,0,0,30000),at('m',10000,0,0,20000,wide),at('t',-3600,10700,90,28600)])
  assert.deepEqual(nodes.map(n=>[n.kind,n.radius,n.target]),[['tee',6000,6000]]);assert.deepEqual(corners.map(c=>c.r),[6000]);assert.ok(!byId.has('m'))
 }
 // An edit in a file stays where it is.
 const l=road('l',-20000,0,0,40000),r=road('r',20000,0,0,40000),s=road('s',0,8000,90,23200)
 r.options.intersections=[{roadId:'s',fullCorners:[0]}]
 assert.deepEqual(J.resolve([l,r,s]).nodes.map(n=>n.ids),[['r','s']])
}
{
 // No example scene has a house on a round corner, so none of them changes.
 const fs=require('node:fs'),path=require('node:path'),dir=path.join(__dirname,'../scenes')
 for(const file of fs.readdirSync(dir).filter(f=>f.endsWith('.json'))){
  const {objects}=JSON.parse(fs.readFileSync(path.join(dir,file),'utf8'))
  assert.deepEqual(J.resolve(objects).corners,J.resolve(objects.filter(o=>!AtlasConstraints.isBuilding(o))).corners,file)
 }
}
console.log('PASS · L/T/X, 8 widths, 4 road classes, paving seams, curb visibility, grade restoration, short arms, separate levels and houses at the corner')
