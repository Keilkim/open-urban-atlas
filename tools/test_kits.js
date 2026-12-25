// node tools/test_kits.js
'use strict'
const assert=require('node:assert/strict')
const {createHash}=require('node:crypto')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
require('../app/catalog')
require('../app/kits')
const {items,expand,isYard}=AtlasKits
const versions=new Set()
assert.deepEqual(Object.keys(items).sort(),['kit.basketball','kit.bike','kit.bus','kit.futsal','kit.metro','kit.playground','kit.shade','kit.taxi','kit.tree'])
assert.equal(expand(R.create('outside','__proto__',0,0)),null)
const views=[0,90,180,270]
for(const [key,item] of Object.entries(items)){
 assert.equal(item.categoryCode,key)
 assert.equal(item.recipeId,key)
 assert.ok(item.aliases&&item.description&&item.nameKo)
 assert.ok(['landscape','street_furniture','transit'].includes(item.category))
 assert.equal(item.version,'1')
 assert.equal(item.sha256,createHash('sha256').update(JSON.stringify(item.layout)).digest('hex'),key+' layout needs a new digest')
 assert.ok(!versions.has(item.sha256));versions.add(item.sha256)
 const [width,depth,height]=item.design.dimensions
 const expected=expand(R.create('set',key,0,0)).parts
 assert.ok(expected.length>=3)
 assert.equal(expected.length,item.layout.length)
 const ids=new Set(expected.map(o=>o.instanceId))
 assert.equal(ids.size,expected.length)
 let tallest=0
 for(const p of expected){
  const meta=ATLAS.items[p.code]
  assert.ok(meta&&!meta.recipeId&&meta.views,'Kits can only use ordinary catalogue items')
  assert.ok(!/^(building|road|sidewalk|curb|traffic_control)\./.test(p.code))
  assert.ok(views.includes(p.rotation))
  const [w,d,h]=meta.design.dimensions
  const [x,y,z]=p.position
  assert.ok(2*Math.abs(x)+(p.rotation%180?d:w)<=width,key+'/'+p.code+' exceeds width')
  assert.ok(2*Math.abs(y)+(p.rotation%180?w:d)<=depth,key+'/'+p.code+' exceeds depth')
  assert.equal(z,0)
  tallest=Math.max(tallest,h)
 }
 assert.equal(tallest,height)
 for(const turn of views){
  const root=R.create('set',key,-4170,8310,turn,350,{liftMm:200})
  const original=structuredClone(root)
  const result=expand(root)
  const {parts,relations}=result
  assert.deepEqual(root,original)
  assert.equal(parts.length,expected.length)
  for(const [i,p] of parts.entries()){
   const origin=expected[i]
   assert.equal(p.instanceId,origin.instanceId)
   assert.equal(p.code,origin.code)
   assert.deepEqual(p.options,{})
   assert.equal(p.owner,root.instanceId)
   assert.equal(p.rotation,(turn+origin.rotation)%360)
   const [x,y]=origin.position
   const [dx,dy]=[[x,y],[-y,x],[-x,-y],[y,-x]][turn/90]
   assert.deepEqual(p.position,[-4170+dx,8310+dy,350])
  }
  const linked=new Set([parts[0].instanceId])
  for(const edge of relations){
   assert.equal(edge.basis,'generated')
   assert.ok(ids.has(edge.a)&&ids.has(edge.b)&&edge.a!==edge.b)
  }
  for(let pass=0;pass<parts.length;pass++)for(const {a,b} of relations){
   if(linked.has(a))linked.add(b)
   if(linked.has(b))linked.add(a)
  }
  assert.deepEqual(linked,ids)
  const saved=structuredClone(result)
  parts[0].position[0]+=10000
  parts[1].options.liftMm=300
  relations.length=0
  assert.deepEqual(expand(root),saved,'Detaching a copy must not mutate its template')
 }
}
const metro=expand(R.create('station','kit.metro',0,0)).parts
const [stairs,lift,guide]=metro
assert.equal(stairs.rotation,270)
assert.equal(lift.rotation,90)
const gap=lift.position[0]-4050-(stairs.position[0]+3300)
assert.equal(gap,3900)
assert.ok(guide.position[1]+200<=-1300)
const bike=expand(R.create('parking','kit.bike',0,0))
for(const {a,b,type} of bike.relations)if(type==='attached'){
 const bicycle=bike.parts.find(o=>o.instanceId===a)
 const rack=bike.parts.find(o=>o.instanceId===b)
 assert.equal(bicycle.rotation,90)
 assert.equal(bicycle.position[1]+560,rack.position[1])
 assert.ok([-877,-292,292,877].includes(bicycle.position[0]-rack.position[0]))
}
// Runtime integration uses the same catalogue and geometry in the editor and CLI.
for(const name of ['avenue','inks','striping','contacts','roadjoins','sidecorners','lots','forecourt',
 'access','ground','constraints','cornercuts','frontage','extrude','facility','daylight','buildings','mounts','scene','analysis'])require('../app/'+name)
const G=AtlasGround
const versioned=o=>({...o,version:ATLAS.items[o.code].version,sha256:ATLAS.items[o.code].sha256})
const road=R.create('street','road.straight',0,5100,0,0,{repeat:4,roadWidthMm:7200})
const walk=R.create('walk','sidewalk.paving',0,0,0,0,{repeat:8,walkHeightMm:150})
const kits=Object.keys(items).map((key,i)=>versioned(R.create('set'+i,key,i*25000,0,90,200,{...isYard(key)?{}:{directionLocked:true},liftMm:200})))
AtlasKits.install(ATLAS)
for(const kit of kits){
 const code=kit.code,meta=ATLAS.items[code]
 assert.equal(ATLAS.taxonomy.filter(t=>t.code===code&&t.kind==='recipe').length,1)
 assert.deepEqual(meta.dependencies,Object.fromEntries(meta.layout.map(([,k])=>[k,ATLAS.items[k].sha256])))
 assert.equal(G.mounted(code),true)
 assert.deepEqual(G.expand(kit),expand(kit))
 if(isYard(code))continue
 const root=R.create('fixture',code,0,0)
 assert.equal(AtlasFrontage.orient({...root,options:{directionLocked:true}},[road]),null)
 for(const angle of views){
  const street={...road,position:R.rot(road.position,angle),rotation:angle}
  assert.equal(AtlasFrontage.orient(root,[street]).rotation,angle)
 }
 const widthPlan=AtlasConstraints.planWidth([road,walk,root],road,{...road,options:{...road.options,roadWidthMm:8400}})
 assert.deepEqual(widthPlan.changes.find(o=>o.instanceId==='fixture').position,[0,-600,0])
}
const scene={...ATLAS.scene,objects:kits}
const loaded=AtlasScene.decode(scene)
assert.deepEqual(loaded.objects,kits)
assert.throws(()=>AtlasScene.decode({...scene,objects:[{...kits[0],sha256:'0'.repeat(64)}]}),/다른 버전/)
const parking=kits.find(o=>o.code==='kit.bike')
const crowded=Array.from({length:2001},(_,i)=>({...parking,instanceId:'b'+i}))
assert.throws(()=>AtlasScene.decode({...scene,objects:crowded}),/부품/)
const graph=AtlasAnalysis.build(loaded)
assert.equal(graph.nodes.length,kits.length+kits.reduce((n,o)=>n+items[o.code].layout.length,0))
assert.deepEqual(graph.edges,kits.flatMap(o=>expand(o).relations))

// Re-grade the platform before its passengers, in any world orientation.
for(const angle of views){
 const station=R.create('station','kit.metro',0,0,angle,0,{liftMm:100})
 const pavement={...walk,rotation:angle}
 const passenger=(name,x)=>R.create(name,'people.standing',...R.rot([x,0],angle).slice(0,2))
 const group=[passenger('stairs',-6000),passenger('ramp',3200),passenger('lift',5250),passenger('open',0),station,pavement]
 G.settle(group,null,pavement)
 assert.deepEqual(group.map(o=>o.position[2]),[-800,400,550,150,250,0])
 const snapshot=AtlasAnalysis.build({...scene,objects:group})
 const supports=snapshot.edges.filter(e=>e.type==='supported-by')
 assert.deepEqual(supports.map(e=>[e.a,e.b]),[['stairs','station'],['ramp','station'],['lift','station'],['open','walk'],['station','walk']])
 group.splice(4,1)
 G.settle(group,station,null)
 assert.deepEqual(group.map(o=>o.position[2]),[150,150,150,150,0])
}

// Two sets do not interlock, two canopies do not hang in each other, and nothing
// is put down inside a lift or on subway stairs. What an old drawing already has
// may be moved, as long as it does not get worse.
{
 const C=AtlasConstraints,lift='transit.subway_elevator',stairs='transit.subway_stairs',shade='street_furniture.shade',bench='street_furniture.bench'
 const at=(code,x,y,z=0,turn=0,id='b')=>({...R.create(id,code,x,y,turn),position:[x,y,z]})
 for(const code of [...Object.keys(items),shade])for(const angle of views){
  const [w,d]=ATLAS.items[code].design.dimensions,first=at(code,0,0,0,angle,'a'),place=(x,y)=>at(code,...R.rot([x,y],angle).slice(0,2),0,angle)
  for(const [x,y] of [[0,0],[0,d-20],[w-20,0],[w/2,d/2]])assert.equal(C.check([first],null,place(x,y))?.blockerId,'a',code+' inside another one at '+[x,y])
  for(const [x,y] of [[0,d],[w,0],[-w,d]])assert.equal(C.check([first],null,place(x,y)),null,code+' flush beside another one')
  const old=place(0,d-900)
  assert.equal(C.check([first,old],old,place(0,d-600)),null,code+' may be pulled out of an old overlap')
  assert.equal(C.check([first,old],old,{...old,options:{...old.options,directionLocked:true}}),null)
  assert.ok(C.check([first,old],old,place(0,d-1200)),code+' may not be pushed further in')
 }
 // A court or a playground keeps its ground like a building. People walk on it.
 for(const code of Object.keys(items).filter(isYard)){
  const [w,d]=ATLAS.items[code].design.dimensions,court=(y,o={})=>({...at(code,0,y,0,0,'a'),...o}),edge=1500+d/2
  assert.equal(AtlasFrontage.orient(court(0),[road]),null,code+' has no front')
  assert.equal(C.check([walk],null,court(edge)),null,code+' beside a sidewalk')
  assert.equal(C.check([walk],null,court(edge-100))?.blockerId,'walk',code+' on a sidewalk')
  assert.equal(C.check([road],null,court(5100))?.blockerId,'street',code+' on a street')
  assert.equal(C.check([court(0)],null,at('building.villa',w/2,0,0,0,'house'))?.blockerId,'a','a house on '+code)
  assert.match(C.check([court(0)],null,at('landscape.tree',0,0)).message,new RegExp(items[code].nameKo),'a tree on '+code)
  for(const who of ['people.walking','people.running'])assert.equal(C.check([court(0)],null,at(who,0,0)),null,who+' on '+code)
  const wider=C.planWidth([road,walk,court(-edge)],road,{...road,options:{...road.options,roadWidthMm:9600}})
  assert.deepEqual(wider.changes.find(o=>o.instanceId==='a').position,[0,-edge-1200,0],code+' steps back with the sidewalk')
 }
 // A bench still goes into the room that a set leaves open, and under a canopy.
 assert.equal(C.check([at('kit.shade',0,0,0,0,'a')],null,at(bench,-900,1500)),null)
 assert.equal(C.check([at(shade,0,0,0,0,'a')],null,at(bench,0,0)),null)
 for(const [code,y,z] of [[bench,2000,150],[lift,1100,219],['kit.bus',1000,225],['landscape.tree',0,300]])
  assert.equal(C.check([at(lift,0,0,0,0,'a')],null,at(code,0,y,z))?.blockerId,'a',code+' on the ramp of a lift')
 assert.equal(C.check([at(stairs,0,0,0,0,'a')],null,at(bench,0,-1000,-1500))?.blockerId,'a','a bench on the steps')
 assert.equal(C.check([at(stairs,0,0,0,0,'a')],null,at('people.walking',0,-1000,-1500)),null,'people use them')
 assert.equal(G.foundation([at(lift,0,0,0,0,'a')],at(lift,0,1100)).z,0,'a lift stands on the ground, not on the ramp of another one')
}

const fs=require('node:fs'),path=require('node:path')
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'ua-group-'))
try{
 const file=path.join(tmp,'kits.json')
 fs.writeFileSync(file,JSON.stringify(scene))
 const run=(...flags)=>require('node:child_process').execFileSync(process.execPath,[path.join(__dirname,'analyze.mjs'),...flags,file],{encoding:'utf8'})
 assert.deepEqual(JSON.parse(run('--json')),[{key:'kits',graph}])
 assert.match(run(),/kit\.metro/)
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
console.log('PASS · 9 kits, courts and playground, components, layout hashes, turns, road edits, metro heights, scene, graph and CLI')
