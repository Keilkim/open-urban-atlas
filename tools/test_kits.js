// node tools/test_kits.js
'use strict'
const assert=require('node:assert/strict')
const {createHash}=require('node:crypto')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
require('../app/catalog')
require('../app/kits')
const {items,expand}=AtlasKits
const versions=new Set()
assert.deepEqual(Object.keys(items).sort(),['kit.bike','kit.bus','kit.metro','kit.shade','kit.taxi','kit.tree'])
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
const kits=Object.keys(items).map((key,i)=>versioned(R.create('set'+i,key,i*25000,0,90,200,{directionLocked:true,liftMm:200})))
AtlasKits.install(ATLAS)
for(const kit of kits){
 const code=kit.code,meta=ATLAS.items[code]
 assert.equal(ATLAS.taxonomy.filter(t=>t.code===code&&t.kind==='recipe').length,1)
 assert.deepEqual(meta.dependencies,Object.fromEntries(meta.layout.map(([,k])=>[k,ATLAS.items[k].sha256])))
 assert.equal(G.mounted(code),true)
 assert.deepEqual(G.expand(kit),expand(kit))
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
assert.throws(()=>AtlasScene.decode({...scene,objects:[{...kits[0],sha256:'0'.repeat(64)}]}),/해시/)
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

const fs=require('node:fs'),path=require('node:path')
const tmp=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'ua-group-'))
try{
 const file=path.join(tmp,'kits.json')
 fs.writeFileSync(file,JSON.stringify(scene))
 const run=(...flags)=>require('node:child_process').execFileSync(process.execPath,[path.join(__dirname,'analyze.mjs'),...flags,file],{encoding:'utf8'})
 assert.deepEqual(JSON.parse(run('--json')),[{key:'kits',graph}])
 assert.match(run(),/kit\.metro/)
}finally{fs.rmSync(tmp,{recursive:true,force:true})}
console.log('PASS · 6 kits, components, layout hashes, turns, road edits, metro heights, scene, graph and CLI')
