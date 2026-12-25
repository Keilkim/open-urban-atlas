// node tools/test_bendwalks.js
// Walks along both outer sides of a bend also pave the ground up to its curve.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','bearing','inks','contacts','striping','ground','constraints','roadjoins','sidecorners','bendwalks','slabs','plots','terraces','plotedges'])require('../app/'+name)
const G=AtlasGround,J=AtlasRoadJoins,B=AtlasBendWalks
const near=(a,b,by,what)=>assert.ok(Math.abs(a-b)<=by,`${what}: ${a} != ${b}`)
const LENGTH=24000
// A street that comes from the left, turns at the origin and leaves downwards,
// with a walk along its outside. `turn` rotates everything.
function scene({turn=0,width=7200,along=LENGTH,up=LENGTH,z=0,walk={},flip=0}={}){
 const h=width/2,at=(x,y)=>R.rot([x,y],turn).slice(0,2).map(Math.round)
 const road=(id,x,y,r,lengthMm)=>R.create(id,'road.straight',...at(x,y),(r+turn)%360,z,{lengthMm,roadWidthMm:width})
 const tile=(id,x,y,r,lengthMm,options)=>R.create(id,'sidewalk.paving',...at(x,y),(r+turn+flip)%360,z,{lengthMm,...options})
 return [
  road('in',h-LENGTH/2,0,0,LENGTH),road('out',0,LENGTH/2-h,90,LENGTH),
  ...along?[tile('top',h-along/2,-h-1500,0,along,walk)]:[],
  ...up?[tile('side',h+1500,up/2-h,90,up)]:[],
  tile('corner',h+1500,-h-1500,0,3000)]
}
const resolve=objects=>{const net=J.resolve(objects);return {net,of:id=>net.masks.get(id)}}
const fills=objects=>[...J.resolve(objects).masks].flatMap(([id,m])=>(m.fills||[]).map(f=>[id,f]))
const polygon=points=>Math.abs(points.reduce((sum,[x,y],i)=>{const [u,v]=points[(i+1)%points.length];return sum+x*v-y*u},0))/2
const long=line=>line.slice(1).reduce((sum,p,i)=>sum+Math.hypot(p[0]-line[i][0],p[1]-line[i][1]),0)

for(const width of [3000,6000,7200,9600,13200])for(const turn of [0,90,180,270])for(const flip of [0,180]){
 const objects=scene({turn,width,flip}),h=width/2,{net,of}=resolve(objects),name=[width,turn,flip].join('/')
 assert.deepEqual(net.nodes.map(n=>n.kind),['bend'],name)
 assert.equal(net.bends.length,1,name)
 const r=net.nodes[0].radius,reach=width+r,found=fills(objects)
 // One walk paints it: nothing is laid twice.
 assert.equal(found.length,1,name)
 near(polygon(B.area(found[0][1])),(1-Math.PI/4)*reach*reach,reach*reach*.001,name+' area')
 // The kerb follows the whole curve once, without a gap or an overlap.
 let kerb=0
 for(const o of objects.slice(2)){
  const mask=of(o.instanceId)
  if(!mask?.rims)continue
  for(const run of B.curbs(mask,(o.options.lengthMm||3000)/2,1500))kerb+=long(run.rim)
 }
 near(kerb,Math.PI/2*reach,reach*.004,name+' kerb')
 // The bricks stay on the ground that is left.
 for(const line of B.joints(found[0][1]))for(const [x,y] of line){
  const c=found[0][1]
  assert.ok(Math.hypot((x-c.x)/c.a,(y-c.y)/c.b)>1-1e-6,name+' joint on the street')
 }
 // Standing on it is like standing on the walk beside it.
 const spot=q=>{const k=h-reach+reach*q*Math.SQRT1_2;return R.rot([k,-k],turn).slice(0,2)}
 for(const [q,z,label] of [[.95,0,'차도'],[1+150/reach,150,'경계석'],[1+600/reach,150,'보도']]){
  const s=G.surface(objects,[...spot(q),0])
  assert.equal(s.z,z,name+' '+q)
  assert.equal(s.label,label,name+' '+q)
 }
 // The straight kerb is gone, so no ramp can be cut into it.
 const paving=G.context(objects).paving
 for(const o of objects.slice(2))for(const e of (of(o.instanceId)?.shared||[]).filter(e=>e.bend))
  for(const c of paving.get(o.instanceId)||[])
   assert.ok(c.axis!==e.axis||c.sign!==e.sign||Math.min(c.to,e.to)-Math.max(c.from,e.from)<=10,name+' contact in front of the bend')
}

// Both sides need a walk, at one height, that follows the bend from its corner.
assert.equal(fills(scene()).length,1)
assert.equal(fills(scene({along:0})).length,0,'one side only')
assert.equal(fills(scene({up:0})).length,0,'one side only')
assert.equal(fills(scene({along:800})).length,0,'too short to matter')
assert.equal(fills(scene({walk:{walkHeightMm:0}})).length,0,'two heights')
assert.equal(fills(scene({walk:{site:true}})).length,0,'a lot is not a walk')
assert.equal(fills(scene().map(o=>o.instanceId==='top'?{...o,position:[o.position[0]-1500,o.position[1],0]}:o)).length,0,'a gap at the corner')
assert.equal(fills(scene().map(o=>o.instanceId==='top'?{...o,position:[o.position[0],o.position[1]-300,0]}:o)).length,0,'not at the kerb')
// A raised street carries its walks and the corner between them.
const raised=scene({z:600})
assert.equal(fills(raised).length,1)
assert.equal(G.surface(raised,[2800,-2800,600]).z,750)
// Where a walk ends early the ground is paved as far as it goes.
{
 const full=fills(scene())[0][1],part=fills(scene({along:6000}))[0][1]
 assert.deepEqual(part.reach,[6000,full.reach[1]])
 assert.ok(polygon(B.area(part))<polygon(B.area(full)))
 const objects=scene({along:6000})
 assert.equal(G.surface(objects,[2800,-2800,0]).z,150)
 assert.equal(G.surface(objects,[-6000,-3500,0]).z,0)
}
// The same corner from several short tiles instead of long strips.
{
 const tiles=Array.from({length:8},(_,i)=>[R.create('t'+i,'sidewalk.paving',2100-3000*i,-5100,0,0,{}),R.create('s'+i,'sidewalk.paving',5100,-2100+3000*i,0,0,{})]).flat()
 const objects=scene({along:0,up:0}).concat(tiles),found=fills(objects),r=J.resolve(objects).nodes[0].radius
 assert.equal(found.length,1)
 near(polygon(B.area(found[0][1])),(1-Math.PI/4)*(7200+r)**2,(7200+r)**2*.001,'tiles')
}

// What stands there comes down with the pavement and goes back up with it.
{
 const pole=R.create('pole','street_furniture.bollard',2800,-2800,0,150,{}),full=scene().concat(pole)
 const height=(list,changes)=>{
  const objects=structuredClone(list)
  G.settleMany(objects,changes)
  return objects.find(o=>o.instanceId==='pole').position[2]
 }
 const side=full.find(o=>o.instanceId==='side'),open=full.filter(o=>o!==side)
 assert.equal(height(open,[side]),0,'the corner opens again')
 const low=full.map(o=>o===pole?{...o,position:[2800,-2800,0]}:o)
 assert.equal(height(low,[side]),150,'and closes again')
}

// Every view draws the filled corner with its round kerb.
{
 const ink={innerWidth:15,outerWidth:30,innerStroke:'#777',outerStroke:'#222',mode:'original'},{style}=AtlasInks.preset('diagram'),objects=scene(),bare=scene({up:0}),[[owner]]=fills(objects)
 const draw=(list,id,view)=>AtlasSlabs.draw(G.attach(list.find(o=>o.instanceId===id),G.context(list)),view,style,ink)
 for(const view of [45,135,225,315]){
  const {html,box}=draw(objects,owner,view)
  assert.doesNotMatch(html,/NaN|undefined|Infinity/)
  assert.ok(box.every(Number.isFinite))
  assert.ok(html.length>draw(bare,owner,view).html.length,'view '+view)
  // Both outer sides of the corner tile are outlined. An open end is not.
  const heavy=list=>draw(list,'corner',view).html.split('data-stroke="outerStroke"').length-1
  assert.equal(heavy(objects),2,'view '+view)
 }
}
// A lot is cut by the asphalt as it is drawn, not by the rectangles it is stored in:
// it fills the ground outside a bend and gives way to the round corner inside it.
const P=AtlasPlots,RIM=1-Math.PI/4
const lot=(id,[l,t,r,b],options={})=>R.create(id,'sidewalk.paving',(l+r)/2,(t+b)/2,0,0,{site:true,lengthMm:r-l,walkWidthMm:b-t,walkHeightMm:150,...options})
const seen=objects=>{const {plots}=G.context(objects);return objects.filter(P.isLot).flatMap(o=>plots.get(o.instanceId))}
const area=tiles=>P.trace(tiles).rings.reduce((sum,ring)=>sum+polygon(ring),0)
const within=(ring,[x,y])=>ring.reduce((on,[a,b],i)=>{const [c,d]=ring[(i+1)%ring.length];return b>y!==d>y&&x<(c-a)*(y-b)/(d-b)+a?!on:on},false)
const square=objects=>[...P.split(objects).values()].flat().reduce((sum,p)=>sum+P.area(p.box),0)
// The lines around the lots, those at the asphalt included.
const outline=tiles=>P.trace(tiles).lines.reduce((sum,line)=>sum+long(line),0)
const street=(id,x,y,rotation,lengthMm,roadWidthMm)=>R.create(id,'road.straight',x,y,rotation,0,{lengthMm,roadWidthMm})
for(const width of [3000,6000,7200,13200])for(const turn of [0,90,180,270])for(const mm of [150,3000]){
 const roads=scene({turn,width,along:0,up:0}).slice(0,2),name=['lot',width,turn,mm].join('/')
 // In three strips, so that one of them ends in the curve.
 const rows=[[-17000,-17000,17000,-2000],[-17000,-2000,17000,1000],[-17000,1000,17000,17000]].map((b,i)=>lot('l'+i,b,{walkHeightMm:mm,pavingGroup:'a'}))
 const objects=[...roads,...rows],net=G.context(objects).network,[c]=net.bends,[inside]=net.corners,tiles=seen(objects)
 const outer=RIM*c.a*c.b,inner=RIM*inside.r**2
 near(area(tiles),square(objects)+outer-inner,(outer+inner)*.004,name+' area')
 near(AtlasPlotEdges.read(objects,rows[0],G.context(objects).plots).ground,area(tiles),1,name+' area as shown')
 // The ground, seen from above, is where it is drawn and nowhere else.
 for(const [k,on] of [[1.03,true],[.97,false],[1.2,true]])for(const t of [.15,.5,.85]){
  const p=[c.x+c.sx*c.a*k*Math.sin(t*Math.PI/2),c.y+c.sy*c.b*k*Math.cos(t*Math.PI/2)]
  assert.equal(G.surface(objects,[...p,0]).z,on?mm:0,name+' '+[k,t])
  assert.equal(tiles.filter(o=>o.box[0]<p[0]&&p[0]<o.box[2]&&o.box[1]<p[1]&&p[1]<o.box[3]&&(!o.mask.round||B.outside(p,[c]))).length,on?1:0,name+' one piece')
 }
 // Every wall and every edge of a raised lot stands where the flat one ends.
 if(mm>200){
  const blocks=[...G.context(objects).terraces.values()].flat()
  near(area(blocks),area(tiles),1e6,name+' blocks')
  near(outline(blocks),outline(tiles),20,name+' edges')
 }
 // Taking a street away gives the lot back whole.
 assert.equal(square([roads[0],...rows]),area(seen([roads[0],...rows])))
}
// Where streets meet or cross, the lot is as round as a walk would be.
for(const [name,roads,corners] of [['T',[street('a',0,0,0,60000,7200),street('b',0,13200,90,33600,7200)],2],['X',[street('a',0,0,0,60000,7200),street('b',0,0,90,60000,6000)],4]]){
 const objects=[...roads,lot('l',[-18000,-18000,18000,18000])],net=G.context(objects).network,tiles=seen(objects)
 assert.equal(net.corners.length,corners,name)
 const cut=RIM*net.corners.reduce((sum,c)=>sum+c.r**2,0)
 near(area(tiles),square(objects)-cut,cut*.004,name)
 assert.ok(tiles.some(p=>p.curves)&&!tiles.some(p=>p.curves?.some(q=>q.lowered)),name+' no ramp in a lot')
 // A strip of the lot between the street and a walk beside it ends at the round kerb.
 // A rest of it that would lie wholly on the asphalt is gone.
 const c=net.corners.find(c=>c.sx>0),deep=c.sy*17000-c.y
 for(const gap of [1200,2000,3400]){
  const strip=objects.concat(R.create('w','sidewalk.paving',c.x+gap+1500,c.y+deep/2,90,0,{lengthMm:Math.abs(deep)})),left=seen(strip)
  for(const [u,v] of [[300,300],[900,600],[gap-100,200],[gap-100,700],[300,2500]]){
   const on=u<c.r&&v<c.r&&Math.hypot(c.r-u,c.r-v)>c.r,p=[c.x+u,c.y+c.sy*v]
   assert.equal(G.surface(strip,[...p,0]).z,on?0:150,[name,gap,u,v].join())
   for(const o of left)if(on)assert.ok(P.trace([o]).rings.every(ring=>!within(ring,p)),[name,gap,u,v].join())
  }
 }
}
// A lot that only lies in the corner of a bend is pulled by its two straight sides.
{
 const roads=scene({along:0,up:0}).slice(0,2),only=lot('only',[-3500,-3600,3600,3500]),objects=roads.concat(only)
 const c=G.context(objects).network.bends[0],read=AtlasPlotEdges.read(objects,only,G.context(objects).plots)
 assert.deepEqual(new Set(read.sides.map(q=>[q.i,q.s,q.at].join())),new Set(['0,1,3600','1,-1,-3600']),'no grip on the asphalt')
 assert.equal(AtlasPlotEdges.box(read),null,'it is no rectangle')
}
// Lots along both streets, or a lot and a walk, close the corner between them. The
// ground is not stored, so it is gone with one of them.
{
 const roads=scene({along:0,up:0}).slice(0,2),above=lot('above',[-15000,-9600,9600,-3600]),side=lot('side',[3600,-3600,9600,15000]),step=lot('side',[3600,-3600,9600,15000],{walkHeightMm:3000})
 const c=G.context(roads.concat(above,side)).network.bends[0],outer=RIM*c.a*c.b
 near(area(seen(roads.concat(above,side))),24600*6000+6000*18600+outer,outer*.004,'two lots')
 assert.equal(area(seen(roads.concat(above))),24600*6000,'one side only')
 assert.equal(G.surface(roads.concat(above,side),[2800,-2800,0]).z,150)
 assert.equal(G.surface(roads.concat(above),[2800,-2800,0]).z,0)
 // Between two heights it belongs to the lower one: nothing rises by itself.
 assert.equal(G.surface(roads.concat(above,step),[2800,-2800,0]).z,150)
 const walks=scene({along:0}).slice(2,3),mixed=roads.concat(above,walks)
 near(area(seen(mixed)),24600*6000+outer,outer*.004,'a lot and a walk')
 // Two walks have the ground themselves, and a lot below them gets none of it.
 const all=scene().concat(lot('below',[-15000,-15000,15000,15000])),[[,fill]]=fills(all)
 assert.equal(fills(all).length,1)
 assert.ok(!seen(all).some(p=>p.turn),'the walks have it')
 near(polygon(B.area(fill)),outer,outer*.004,'fill')
}
// Lots, walks and heights thrown over a bend: ground never lies on ground or on the
// asphalt, and only strips too narrow to stand on stay bare.
{
 let seed=20261225,bare=0,full=0
 const random=()=>{seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,seed|1);t=t+Math.imul(t^t>>>7,t|61)^t;return((t^t>>>14)>>>0)/4294967296}
 const pick=(a,b,step=100)=>Math.round((a+random()*(b-a))/step)*step
 for(let n=0;n<240;n++){
  const width=pick(3000,14400,600),turn=n%4*90,objects=scene({turn,width,along:n%5?0:pick(3000,20000),up:n%7?0:pick(3000,20000)})
  if(n%5||n%7)objects.pop()
  const roads=objects.slice(0,2)
  for(let i=0,rows=1+Math.floor(random()*5);i<rows;i++){
   const l=pick(-20000,12000),t=pick(-20000,12000)
   objects.push(lot('l'+i,[l,t,l+pick(1800,20000),t+pick(1800,9000)],{walkHeightMm:random()<.5?150:pick(300,3000),...(random()<.4?{pavingGroup:'a'}:{})}))
  }
  const layout=G.context(objects),{network}=layout,[c]=network.bends,inside=network.corners,tiles=seen(objects)
  const lots=objects.filter(P.isLot),rings=tiles.map(o=>P.trace([o]).rings),walls=layout.terraces?[...layout.terraces.values()].flat():[]
  const boxes=roads.concat(objects.filter(o=>o.code==='sidewalk.paving'&&!o.options.site)).map(AtlasConstraints.bounds)
  const street=p=>boxes.slice(0,2).some(b=>P.meet(b,[p[0]-1,p[1]-1,p[0]+1,p[1]+1]))&&!B.outside(p,[c])||
   inside.some(q=>{const u=q.sx*(p[0]-q.x),v=q.sy*(p[1]-q.y);return u>=0&&v>=0&&u<q.r&&v<q.r&&Math.hypot(q.r-u,q.r-v)>q.r})
  for(let k=0;k<150;k++){
   const p=[c.x+c.sx*c.a*(random()*1.6-.4),c.y+c.sy*c.b*(random()*1.6-.4)],on=rings.filter(r=>r.some(ring=>within(ring,p))).length,name=[n,p].join()
   // Right at the kerb the curve and its chords differ by a few millimetres.
   if(Math.abs(Math.hypot((p[0]-c.x)/c.a,(p[1]-c.y)/c.b)-1)<.002||inside.some(q=>Math.abs(Math.hypot(q.r-q.sx*(p[0]-q.x),q.r-q.sy*(p[1]-q.y))-q.r)<20))continue
   assert.ok(on<=(street(p)?0:1),'ground on ground or on the street '+name)
   if(!street(p)&&lots.some(o=>{const [l,t,r,b]=AtlasConstraints.bounds(o);return p[0]>l&&p[0]<r&&p[1]>t&&p[1]<b})&&!boxes.slice(2).some(([l,t,r,b])=>p[0]>l&&p[0]<r&&p[1]>t&&p[1]<b)&&!c.paved){on?full++:bare++}
  }
  for(const view of [45,225])for(const o of tiles.filter(o=>!G.raised(o)).concat(walls)){
   const {html,box}=AtlasSlabs.draw(o.mask?G.attach(o,layout):o,view,AtlasInks.preset('diagram').style,{innerWidth:15,outerWidth:30,innerStroke:'#777',outerStroke:'#222',mode:'original'})
   assert.doesNotMatch(html,/NaN|undefined|Infinity/)
   assert.ok(box.every(Number.isFinite))
  }
 }
 assert.ok(full>2000&&bare<full*.02,'leftovers are rare: '+[bare,full])
}
console.log('PASS · bends paved up to the curve: five widths, four turns, heights, partial walks, contacts, settling, four views, lots at bends and corners')
