// node tools/test_analysis.js
'use strict'
const assert=require('node:assert/strict')
const fs=require('node:fs')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','contacts','striping','lots','forecourt','access','ground','constraints',
 'snapping','assembly','avenue','cornercuts','buildings','mounts','analysis'])require('../app/'+name)
const G=AtlasGround
const sceneOf=objects=>({...ATLAS.scene,sceneId:'SC-LOCAL',objects,view:45})
const signature=({type,a,b})=>JSON.stringify([type,a,b])
const generated=graph=>graph.edges.filter(e=>e.basis==='generated')
const freeze=value=>{
 if(value&&typeof value==='object'&&!Object.isFrozen(value)){
  for(const child of Object.values(value))freeze(child)
  Object.freeze(value)
 }
 return value
}

// The renderer can produce the root as a part, or produce only its children.
// Mesh features mentioned in relations have IDs but no independent placement.
function verify(scene,counts){
 const before=structuredClone(scene)
 const graph=AtlasAnalysis.build(scene)
 assert.deepEqual(scene,before,'Analysis must not edit the source scene')
 for(const key of ['sceneId','schemaVersion','rendererVersion'])assert.equal(graph[key],scene[key])
 const nodes=new Map(graph.nodes.map(n=>[n.id,n]))
 assert.equal(nodes.size,graph.nodes.length,'Duplicate graph ID')
 const ids=scene.objects.map(o=>o.instanceId)
 const roots=graph.nodes.filter(n=>n.kind==='object')
 const parts=graph.nodes.filter(n=>n.kind==='part')
 const logical=graph.nodes.filter(n=>n.kind==='logical')
 assert.deepEqual(roots.map(n=>n.id),ids,'Preserve every placement in scene order')
 assert.deepEqual([roots.length,parts.length,logical.length,generated(graph).length],counts)
 for(const node of graph.nodes){
  assert(['object','part','logical'].includes(node.kind))
  assert.equal(nodes.get(node.ownerId)?.kind,'object',node.id)
  if(node.kind==='object')assert.equal(node.ownerId,node.id)
  else assert(node.id.startsWith(node.ownerId+'/'),node.id)
  assert(node.position===null||Array.isArray(node.position)&&node.position.length===3&&node.position.every(Number.isFinite))
  assert([null,0,90,180,270].includes(node.rotation))
  assert(node.options===null||node.options&&typeof node.options==='object'&&!Array.isArray(node.options))
  for(const key of ['version','sha256'])assert(node[key]===null||typeof node[key]==='string',node.id+' '+key)
 }
 for(const e of graph.edges){
  assert(nodes.has(e.a)&&nodes.has(e.b),signature(e))
  assert.notEqual(e.a,e.b,signature(e))
  assert(typeof e.type==='string'&&e.type&&typeof e.basis==='string'&&e.basis)
 }
 const index=AtlasAnalysis.index(graph)
 assert.deepEqual([...index.objects.keys()],ids)
 let internal=0,external=0,degree=0
 for(const [id,row] of index.objects){
  internal+=row.internal.length
  degree+=row.neighbours.size
  for(const [to,links] of row.neighbours){
   assert.notEqual(to,id)
   assert.deepEqual(index.objects.get(to).neighbours.get(id),links)
   external+=links.length
  }
 }
 assert.equal(degree,2*index.pairs)
 assert.equal(internal+external/2,graph.edges.length)
 const context=G.context(scene.objects),expected=[],endpoints=new Set()
 function placement(item,kind){
  const node=nodes.get(item.instanceId)
  assert.equal(node?.kind,kind,item.instanceId)
  assert.equal(node.code,item.code)
  assert.deepEqual(node.position,item.position,item.instanceId)
  assert.equal(node.rotation,item.rotation)
  if(kind==='object')assert.deepEqual(node.options,item.options)
 }
 for(const root of scene.objects){
  placement(root,'object')
  const expanded=G.expand(G.attach(root,context))
  for(const part of expanded.parts)if(part.instanceId!==root.instanceId){
   placement(part,'part')
   assert.equal(nodes.get(part.instanceId).ownerId,root.instanceId)
  }
  for(const edge of expanded.relations){
   expected.push(signature(edge))
   endpoints.add(edge.a);endpoints.add(edge.b)
  }
 }
 assert.deepEqual(generated(graph).map(signature).sort(),expected.sort(),'Preserve direction and generated edge type')
 for(const n of logical)assert(endpoints.has(n.id),n.id)
 return graph
}

// Root objects, non-root parts, logical mesh endpoints, generated relations.
// The optional kiosk scene is a local export excluded by .gitignore.
const fixtures={
 block:[58,2,0,9],diagram:[47,72,36,80],frontage:[24,3,0,7],intersection:[47,72,36,80],
 layers:[14,18,5,20],paving:[18,0,0,1],scramble:[47,72,44,84],shelter:[4,0,0,0],
 station:[32,23,9,25],street:[70,2,0,1],widths:[32,57,27,73]
}
if(fs.existsSync(__dirname+'/../scenes/kiosk.json'))fixtures.kiosk=[8,0,0,0]
const supports={block:37,diagram:45,frontage:21,intersection:40,layers:9,paving:0,
 scramble:45,shelter:3,station:25,street:57,widths:18,kiosk:6}
for(const [name,counts] of Object.entries(fixtures)){
 const scene=freeze(require('../scenes/'+name+'.json'))
 const graph=verify(scene,counts)
 if(['diagram','intersection','scramble'].includes(name))
  assert(graph.edges.some(e=>e.basis==='surface'&&e.type==='supported-by'&&e.a==='i-12'&&e.b==='i-1'))
 assert.equal(graph.edges.filter(e=>e.basis==='surface'&&e.type==='supported-by').length,supports[name],name)
 // Imported relations can be missing, stale or deliberately forged.
 const forged=[{type:'attached',a:'not-real',b:scene.objects[0].instanceId,basis:'generated'}]
 const changed=AtlasAnalysis.build({...scene,view:(scene.view+90)%360,relations:forged})
 assert.deepEqual(changed.nodes,graph.nodes,name+' nodes changed with camera')
 assert.deepEqual(changed.edges,graph.edges,name+' trusted stored relations or used camera coordinates')
}

// Each lot has two relations to its pavement and one via a generated entry
// to the road. Index those as two neighbours, retaining all three links.
const lots=AtlasAnalysis.index(AtlasAnalysis.build(require('../scenes/frontage.json')))
for(const id of ['site-drive','site-garage']){
 const row=lots.objects.get(id)
 assert.equal(row.neighbours.size,2)
 assert.deepEqual(row.neighbours.get('public').map(e=>e.type).sort(),['adjacent','supported-by'])
 assert.equal(row.neighbours.get('street')[0].a,id+'/entry')
 assert.equal(row.internal[0].b,id+'/entry')
}

// Positive shared segments, road end alignment and overlapping markings
// depend on the world axes. Neither a corner nor a different level suffices.
for(const turn of [0,90,180,270]){
 const road=R.create('a','road.straight',0,0,turn)
 function geometry(code,x,y,angle=0,z=0){
  const [u,v]=R.rot([x,y],turn)
  const other=R.create('b',code,u,v,(angle+turn)%360,z)
  return AtlasAnalysis.build(sceneOf([other,road])).edges.filter(e=>e.basis==='geometry').map(e=>e.type)
 }
 assert.deepEqual(geometry(road.code,7200,0,180),['connected'])
 assert.deepEqual(geometry(road.code,7200,0,90),['adjacent'])
 assert.deepEqual(geometry('sidewalk.paving',0,5100),['adjacent'])
 assert.deepEqual(geometry('sidewalk.paving',5100,5100),[])
 assert.deepEqual(geometry(road.code,7200,0,0,100),[])
 assert.deepEqual(geometry('crossing.zebra',0,0),['over-road'])
 assert.deepEqual(geometry('crossing.zebra',0,0,90),[])
 assert.deepEqual(geometry('crossing.zebra',5100,0),[])
}

// Elevated platform, raised pavement and intentional lift are cumulative.
// A coincident anchor at a different z is not a passenger on the platform.
const stop=R.create('stop','transit.bus_stop.assembly',0,0,90,250,{liftMm:50})
const passenger=R.create('passenger','people.walking',0,0,0,425,{liftMm:25})
const pad=R.create('tile','sidewalk.paving',0,0,0,0,{walkHeightMm:200})
const floating=R.create('high','people.walking',0,0,0,580)
const station=verify(sceneOf([passenger,floating,stop,pad]),[4,4,0,3])
assert.deepEqual(station.edges.filter(e=>e.basis==='surface').map(e=>[e.a,e.b]).sort(),
 [['passenger','stop'],['stop','tile']])

// Reuse the same array and object identities. Adding a manual ramp replaces
// the generated landing. Moving the pavement away must remove both contacts.
const walk=R.create('walk','sidewalk.paving',0,5100,0,0,{repeat:4})
const scene=sceneOf([R.create('road','road.straight',0,0),R.create('stripe',R.crossing,0,0),walk])
const auto=verify(scene,[3,9,5,11])
assert(generated(auto).some(e=>e.a==='stripe/B-ramp'&&e.b==='stripe/bars'&&e.type==='pedestrian-access'))
scene.objects.push(R.create('ramp','curb.ramp',0,4650,180,0,{widthMm:3000}))
const manual=verify(scene,[4,9,1,9])
assert(!manual.nodes.some(n=>n.id==='stripe/B-ramp'))
assert(generated(manual).some(e=>e.a==='ramp'&&e.b==='walk'&&e.type==='adjacent'))
walk.position[1]=15100
walk.options.repeat=6
const afterMove=verify(scene,[4,0,0,0])
const original=auto.nodes.find(n=>n.id==='walk')
assert.equal(original.options.repeat,4)
assert.deepEqual(original.position,[0,5100,0])
assert.equal(afterMove.nodes.find(n=>n.id==='walk').options.repeat,6)

// These recipes replace each root with children in the rendering layer.
const recipes=['transit.bus_stop.assembly','crossing.refuge','road.intersection.three_way',
 'road.intersection.roundabout','traffic_control.signal.assembly','road.intersection.irregular','people.accompanied_child']
const kit=sceneOf(recipes.map((code,i)=>R.create('kit-'+i,code,i*50000,1000,90,150)))
const kitGraph=verify(kit,[7,38,0,25])
assert.deepEqual(kitGraph.nodes.find(n=>n.id==='kit-0/roof').position,[240,560,300])

// Scene-local models have no catalogue hash. Two placements of one model
// must keep distinct IDs, sizes and poses even with object-like keys.
const size={widthMm:1800,heightMm:2400,depthMm:600}
const model={...size,nameKo:'가로 매점',color:'#448855',profile:[[0,0],[1,0],[1,1],[0,1]],details:[]}
const custom=sceneOf([R.create('constructor','drawing.1',0,0,90,0,size),
 R.create('__proto__','drawing.1',4000,0,180,0,{...size,widthMm:3000})])
custom.drawings={'drawing.1':model}
for(const n of verify(custom,[2,0,0,0]).nodes){
 assert.equal(n.name,model.nameKo)
 assert.equal(n.sha256,null)
}
verify(sceneOf([]),[0,0,0,0])
// The command reads what the editor draws: a stream, a footbridge and a roundabout with
// a size of its own.
{
 for(const name of ['bearing','words','inks','sizes','kits','levels','overpass','roundabout','streams','streamplan','plots','plotedges','terraces','bendwalks','islands','roadjoins','sidecorners',
  'intersections','scramble','frontage','modulerow','extrude','facility','daylight','setfit','scene'])require('../app/'+name)
 const put=(id,code,x,y,turn=0,options={})=>{const {version,sha256}=ATLAS.items[code];return {...R.create(id,code,x,y,turn,0,options),version,sha256}}
 const town=AtlasScene.decode(sceneOf([put('street','road.straight',0,0,0,{lengthMm:60000,roadWidthMm:9600}),put('stream','water.stream',-15000,0,90),
  put('bridge',AtlasOverpass.code,12000,0,0,{widthMm:3000,roadWidthMm:9600,stairWidthMm:1500}),put('ring','road.intersection.roundabout',80000,0,0,{ring:'small',roadWidthMm:9600})]))
 const dir=fs.mkdtempSync(require('node:path').join(require('node:os').tmpdir(),'ua-town-'))
 let run
 try{
  fs.writeFileSync(dir+'/town.json',JSON.stringify(town))
  run=require('node:child_process').spawnSync(process.execPath,[__dirname+'/analyze.mjs','--json',dir+'/town.json'],{encoding:'utf8'})
 }finally{fs.rmSync(dir,{recursive:true,force:true})}
 assert.equal(run.status,0,run.stderr)
 const [{graph}]=JSON.parse(run.stdout)
 assert.deepEqual(graph,JSON.parse(JSON.stringify(AtlasAnalysis.build(town))))
 for(const id of ['stream','bridge','ring'])assert.ok(graph.nodes.filter(n=>n.ownerId===id).length>1,id+' has parts')
}
console.log('PASS · '+Object.keys(fixtures).length+' scenes, generated relations, owner IDs, camera independence, surfaces, neighbour counts, live contacts, recipes and custom drawings')
