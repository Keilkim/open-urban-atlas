// New surface details derive their coordinates from real road and paving hosts.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','kits','avenue','inks','striping','contacts','roadjoins','sidecorners',
 'lots','forecourt','access','ground','constraints','cornercuts','frontage','modulerow',
 'extrude','facility','daylight','buildings','mounts','scene','analysis'])require('../app/'+file)
const M=AtlasMounts,G=AtlasGround
const zebra='crossing.zebra',bus='road.lane.bus',deck='crossing.raised_deck'
const road='road.straight',tile='sidewalk.paving',line='sidewalk.tactile.line',dot='sidewalk.tactile.dot'
const border='sidewalk.border',opening='drainage.curb_opening',inlet='drainage.inlet'
const crack='micro_detail.paving_crack',patch='micro_detail.patch',stain='micro_detail.stain'
const bolt='micro_detail.fastener'
function item(id,code,x=0,y=0,r=0,z=0,options={}){
 const {version,sha256}=ATLAS.items[code]
 return {...R.create(id,code,x,y,r,z,options),version,sha256}
}
const decode=objects=>AtlasScene.decode({...ATLAS.scene,objects}).objects
const at=(h,p)=>R.rot(p,h.rotation).map((n,i)=>n+h.position[i])
function fit(c,h,q,options={},scene=[h],rotation){
 const host=G.attach(h,G.context(scene))
 const m=M.contact(c,host,at(host,q),45,scene,rotation)
 if(!m)return
 const pos=M.pose(c,m,host,null,options)
 return pos&&{...item('piece',c,0,0,0,0,{...options,mount:m}),...pos}
}
for(const code of [zebra,bus,deck,line,dot,border,opening,inlet,crack,patch,stain,bolt]){
 assert.ok(M.label(code))
 assert.equal(M.accepts(code,undefined),false)
 assert.equal(M.accepts(code,item('a','people.walking')),false)
 assert.throws(()=>M.read(code,{id:'a',x:Infinity,y:10,face:0}))
 assert.throws(()=>M.read(code,{id:'a',x:90,y:10,face:30}))
 assert.deepEqual(decode([item('legacy',code)]),[item('legacy',code)])
}
for(const turn of [0,90,180,270]){
 const h=item('road',road,2000,-6000,turn,200,{lengthMm:13200})
 for(const side of [-1,1]){
  const inletPart=fit(inlet,h,[0,side*3520])
  assert.deepEqual(inletPart.position,at(h,[0,side*3360]))
  const lane=fit(bus,h,[1230,side*1400])
  assert.equal(lane.options.widthMm,13200)
  assert.deepEqual(lane.position,at(h,[0,side*2000]))
  assert.equal(lane.rotation,(turn+(side<0?180:0))%360)
  assert.deepEqual(decode([h,lane,inletPart].map((o,i)=>i===2?{...o,instanceId:'inlet'}:o))[1],lane)
  const [x,y,z]=at(h,[0,side*5100])
  const p=item('s',tile,x,y,turn,z)
  assert.equal(fit(opening,p,[0,-side*1400,150]),undefined)
  const mouth=fit(opening,p,[0,-side*1400,150],{},[p,h])
  assert.deepEqual(mouth.position,at(p,[0,-side*1350]))
  assert.deepEqual(decode([p,h,mouth]),[p,h,mouth])
  const lowered=item('ramp','curb.ramp',...at(h,[0,side*4650]).slice(0,2),(turn+(side>0?180:0))%360,z)
  assert.equal(fit(opening,p,[0,-side*1400,150],{},[p,h,lowered]),undefined)
  const strip=fit(border,p,[0,-side*1400,150])
  assert.deepEqual(strip.position,at(p,[0,-side*1260]))
  assert.equal(fit(border,p,[0,0,150]),undefined)
  for(const code of [line,dot,crack,patch,stain]){
   const part=fit(code,p,[0,0,150])
   assert.deepEqual(part.position,at(p,[0,0,150]))
   assert.deepEqual(decode([p,part]),[p,part])
   const moved={...p,rotation:(turn+90)%360,position:[-122,688,900],options:{walkHeightMm:100}}
   const scene=[moved,part]
   M.follow(scene)
   assert.deepEqual(scene[1].position,[-122,688,1000])
   assert.equal(scene[1].rotation,(turn+90)%360)
   scene.shift()
   M.follow(scene)
   assert.equal(scene.length,0)
  }
 }
 assert.equal(fit(inlet,h,[0,0]),undefined)
 assert.equal(fit(opening,h,[0,3600]),undefined)
 assert.equal(fit(dot,h,[0,0]),undefined)
 const bars=fit(zebra,h,[400,2200],{widthMm:3000})
 assert.equal(bars.rotation,turn)
 assert.deepEqual(bars.position,at(h,[400,0]))
 assert.equal(bars.options.roadWidthMm,7200)
 assert.ok(M.sizeIssue([h,bars],{...h,options:{lengthMm:2100}}))
 const wide={...h,options:{...h.options,roadWidthMm:9600}}
 const scene=[wide,bars]
 M.follow(scene)
 assert.equal(scene[1].options.roadWidthMm,9600)
 assert.deepEqual(decode(scene),scene)
 const wider={...bars,options:{...bars.options,widthMm:3600},position:at(h,[700,0])}
 assert.equal(M.sizeIssue([h,bars],wider),undefined)
 assert.equal(wider.options.mount.x,700)
 assert.deepEqual(decode([h,wider]),[h,wider])
 const narrow={...h,options:{roadWidthMm:3000}}
 assert.equal(fit(deck,narrow,[0,0]),undefined)
 assert.equal(fit(bus,narrow,[0,0]),undefined)
 assert.deepEqual(fit(deck,h,[0,0]).position,h.position)
 const j=item('j',R.junction,0,0,turn,0)
 assert.equal(fit(opening,j,[9300,3700]),undefined)
 assert.deepEqual(fit(opening,j,[14200,3700,150]).position,at(j,[14200,3750]))
 assert.deepEqual(fit(inlet,j,[3410,-13300]).position,at(j,[3360,-13300]))
 assert.equal(fit(inlet,j,[3410,0]),undefined)
 assert.deepEqual(fit(zebra,j,[0,12200]).position,at(j,[0,12200]))
 assert.equal(fit(line,j,[0,12200]),undefined)
 assert.deepEqual(fit(line,j,[14200,-5400,150]).position,at(j,[14200,-5400,150]))
}
const p=item('p',tile),q=item('q',tile,3000,0,90)
// A road can be drawn across a formerly unobstructed pavement. Check
// individual taps, continuous strokes, reverse placement and moving a road.
for(const kind of ['road.lane.bike','road.alley',R.junction,road]){
 const deck=item('asphalt',kind),placed=fit(dot,p,[0,0,150])
 const clear=item('asphalt',kind,23000)
 const initial=[p,placed,clear],snapshot=JSON.stringify(initial)
 assert.equal(fit(dot,p,[0,0,150],{},[p,deck]),undefined)
 assert.ok(M.fitTactile([item('path',line,0,0,0,150)],[p,deck]))
 assert.equal(M.surfaceIssue([p,placed,deck])?.blockerId,placed.instanceId)
 assert.equal(M.surfaceIssue(initial,[deck])?.blockerId,placed.instanceId)
 assert.equal(M.surfaceIssue(initial),null)
 assert.equal(JSON.stringify(initial),snapshot)
 // An alley or a junction may not cover the sidewalk itself, with or without blocks.
 if(kind!==road)assert.equal(AtlasConstraints.check([p,placed],null,deck)?.blockerId,kind==='road.lane.bike'?placed.instanceId:p.instanceId)
}
for(const y of [1199,1200]){
 const bike=item('edge','road.lane.bike',0,y)
 assert.equal(!!fit(dot,p,[0,0,150],{},[p,bike]),y===1200)
 assert.equal(!!AtlasConstraints.check([p,fit(line,p,[0,0,150])],null,bike),y===1199)
}
const abc=Array.from({length:10},(_,i)=>item('s'+i,i===3?dot:line,-1200+i*600,0,90,150,{repeat:1}))
assert.equal(M.fitTactile(abc,[p,q]),null)
assert.deepEqual(abc.map(o=>o.options.mount.id),['p','p','p','p','p','q','q','q','q','q'])
assert.deepEqual(decode([p,q,...abc]),[p,q,...abc])
assert.ok(M.fitTactile(abc,[p]))
const pole=item('pole','utility.pole')
const plate=fit(bolt,pole,[0,0])
assert.deepEqual(decode([pole,plate]),[pole,plate])
assert.equal(fit(bolt,p,[0,0]),undefined)
const old=item('old',road),extra=item('new',road,3600,0,0,0,{repeat:2})
for(const code of [zebra,deck,crack,inlet,bus]){
 const part=fit(code,old,[0,3430])
 const street=[extra,part]
 M.rebindRoads(street,[old],[extra])
 M.follow(street)
 assert.equal(street[1].options.mount.id,'new')
 if(code!==bus)assert.deepEqual(street[1].position,part.position)
 else assert.equal(street[1].options.widthMm,14400)
}
for(const turn of [0,90,180,270]){
 const curve=item('curve','road.curve',0,0,turn,0)
 for(const radius of [4100,10800])for(let i=0;i<=18;i++){
  const angle=i*Math.PI/36
  const grate=fit(inlet,curve,[radius*Math.cos(angle)-5550,radius*Math.sin(angle)-5550])
  assert.ok(grate)
  assert.deepEqual(decode([curve,grate]),[curve,grate])
  for(const a of [-385,385])for(const b of [-240,240]){
   const [x,y]=R.rot(at(grate,[a,b]),-turn).map(n=>n+5550)
   assert.ok(x>=-.001&&y>=-.001)
   assert.ok(Math.hypot(x,y)>=3899.999&&Math.hypot(x,y)<=11100.001)
  }
 }
 assert.equal(fit(inlet,curve,[-5550,-5550]),undefined)
 assert.equal(fit(inlet,curve,[-5550,1950]),undefined)
 const main=item('main',road,...R.rot([-7200,0],turn).slice(0,2),turn,0,{lengthMm:21600})
 const side=item('side',road,...R.rot([0,7200],turn).slice(0,2),(turn+90)%360,0,{lengthMm:21600})
 for(const y of [-3360,3360]){
  const grate=fit(inlet,main,[7200,y])
  const world=[main,grate,side]
  assert.equal(M.surfaceIssue(world),null)
  M.follow(world)
  assert.equal(world.length,3)
  const next=world[1]
  assert.notDeepEqual(next.position,grate.position)
  for(const a of [-385,385])for(const b of [-240,240]){
   const hit=G.support(G.attach(main,G.context(world)),at(next,[a,b]))
   assert.ok(hit)
  }
  assert.deepEqual(decode(world),world)
  world.pop()
  M.follow(world)
  assert.deepEqual(world[1].position,grate.position)
 }
}
const elevated=item('bank',tile,0,5100),mouth=fit(opening,elevated,[0,-1300,150],{},[old,elevated])
assert.equal(M.surfaceIssue([old,elevated,mouth]),null)
const flush={...elevated,options:{walkHeightMm:0}}
assert.equal(M.surfaceIssue([old,elevated,mouth],[flush]).blockerId,'piece')
const proposal={...extra,instanceId:''},bars=fit(zebra,old,[0,0],{widthMm:3000})
assert.equal(M.surfaceIssue([proposal,bars],[],[old],[proposal]),null)
assert.equal(proposal.instanceId,'')
assert.equal(bars.options.mount.id,'old')
assert.equal(M.surfaceIssue([old,bars],[{...old,options:{lengthMm:600}}]).blockerId,'piece')
console.log('PASS · surface contacts, four axes, flush curb and slope refusal, tactile rows, host resize, deletion, road rebind and scene import')
