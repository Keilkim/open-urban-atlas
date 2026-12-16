// Read-only snapshot shared by the editor and the batch export. A scene ID
// labels a project, not a unique file. Node IDs are local to each snapshot.
globalThis.AtlasAnalysis=(()=>{
'use strict'
const G=globalThis.AtlasGround
const road='road.straight',walk='sidewalk.paving',eps=10
const near=(a,b)=>Math.abs(a-b)<=eps
const axis=o=>o.rotation%180===0?0:1
const height=o=>o.position[2]
const logicalTypes={left:'curb.transition.left',low:'curb.straight.low',right:'curb.transition.right',
 ramp:'curb.ramp',bars:'crossing.zebra',landing:'sidewalk.paving'}
function logicalCode(id){
 const suffix=id.split('/').pop().replace(/^[AB]-/,'')
 return Object.hasOwn(logicalTypes,suffix)?logicalTypes[suffix]:'mesh.segment'
}

// Centerlines may cross inside the asphalt or a stem can stop at the
// edge of the through road. Two square end tiles touching side by side
// without a through arm still count only as neighbours.
function roadsConnect(a,p,b,q){
 const u=axis(a),v=1-u
 const meets=i=>Math.min(p[i+2],q[i+2])+eps>=Math.max(p[i],q[i])
 if(!meets(u)||!meets(v))return false
 if(axis(b)===u)return near(a.position[v],b.position[v])
 const onA=b.position[u]>=p[u]-eps&&b.position[u]<=p[u+2]+eps
 const onB=a.position[v]>=q[v]-eps&&a.position[v]<=q[v+2]+eps
 const throughA=p[u]<q[u]-eps||p[u+2]>q[u+2]+eps
 const throughB=q[v]<p[v]-eps||q[v+2]>p[v+2]+eps
 return onA&&onB||onA&&throughA||onB&&throughB
}

// Sidewalks require a shared edge of positive length. Walking access
// is supplied by the recipe only.
function contacts(objects,link){
 const tiles=objects.filter(o=>o.code===walk||o.code===road)
 const rows=tiles.map(o=>({o,b:globalThis.AtlasConstraints.bounds(o)})).sort((l,r)=>l.b[0]-r.b[0])
 for(let i=0;i<rows.length;i++){
  const {o:a,b:p}=rows[i]
  for(let j=i+1;j<rows.length&&rows[j].b[0]<=p[2]+eps;j++){
   const {o:b,b:q}=rows[j]
   if(!near(height(a),height(b)))continue
   if(a.code===road&&b.code===road&&roadsConnect(a,p,b,q)){
    const [first,second]=[a.instanceId,b.instanceId].sort()
    link(first,second,'connected','geometry')
    continue
   }
   for(const u of [0,1]){
    const v=1-u
    if(!near(p[u+2],q[u])&&!near(q[u+2],p[u]))continue
    if(Math.min(p[v+2],q[v+2])<=Math.max(p[v],q[v]))continue
    const [first,second]=[a.instanceId,b.instanceId].sort()
    link(first,second,'adjacent','geometry')
   }
  }
 }
 const marks=objects.filter(o=>o.code==='crossing.zebra'||o.code==='crossing.assembly')
 for(const {o,b} of rows)if(o.code===road){
  const u=axis(o),v=1-u
  for(const m of marks){
   if(axis(m)!==u||!near(m.position[v],o.position[v])||!near(height(m),height(o)))continue
   const x=m.position[u],half=(m.options.widthMm||3000)/2
   if(x+half>b[u]&&x-half<b[u+2])link(m.instanceId,o.instanceId,'over-road','geometry')
  }
 }
}
function build(scene){
 const items=globalThis.ATLAS.items,objects=scene.objects
 const nodes=new Map(),edges=[],seen=new Set(),checks=new Map()
 function add(node){
  if(nodes.has(node.id))throw Error('중복된 분석 ID '+node.id)
  nodes.set(node.id,node)
 }
 function physical(o,ownerId,kind){
  const code=o.code,m=items[code]||scene.drawings?.[code]
  add({id:o.instanceId,ownerId,kind,code,
   name:o.options?.site?'대지 바닥':globalThis.AtlasLots?.types[o.options?.buildingType]?.name||m?.nameKo||code,
   position:[...o.position],rotation:o.rotation,options:structuredClone(o.options||{}),
   version:o.version??m?.version??null,sha256:o.sha256??m?.sha256??null})
 }
 function link(a,b,type,basis){
  if(a===b)return
  const key=[type,a,b].join('|')
  if(seen.has(key))return
  seen.add(key)
  edges.push({a,b,type,basis})
 }
 const layout=G.context(objects)
 for(const o of objects)physical(o,o.instanceId,'object')
 for(const o of objects){
  const attached=G.attach(o,layout)
  const {parts,relations}=G.expand(attached)
  for(const p of parts){
   if(p.instanceId!==o.instanceId)physical(p,o.instanceId,'part')
   for(const check of p.checks||[])checks.set(check.instanceId,check)
  }
  for(const edge of relations)link(edge.a,edge.b,edge.type,edge.basis)
  if(attached.entry?.ramp&&attached.entry.roadId)
   link(attached.entry.ramp.instanceId,attached.entry.roadId,'adjacent','geometry')
 }
 for(const {owner,instanceId,position,ids} of globalThis.AtlasScramble?.plan(objects,layout)||[]){
  physical({instanceId,position,code:globalThis.Recipes.crossing,rotation:0,options:{crossingMode:'scramble'}},owner,'part')
  for(const id of ids)link(instanceId,id,'over-road','generated')
 }
 // Generated islands are children, like the pieces in a crossing. Keep
 // them out of the editable object count and expose both approach links.
 for(const island of globalThis.AtlasIslands?.plan(objects,layout)||[]){
  const {owner,instanceId,position,ids,points}=island
  physical({instanceId,position,code:'road.island',rotation:0,options:{outlineMm:points}},owner,'part')
  for(const id of ids)link(instanceId,id,'supported-by','generated')
 }
 // Some crossing features are drawn into one continuous mesh. Keep these
 // endpoints explicit without treating them as extra placements or guessing XYZ.
 for(const {a,b} of edges)for(const id of [a,b])if(!nodes.has(id)){
  const ownerId=id.split('/')[0],owner=nodes.get(ownerId)
  if(!owner||owner.kind!=='object'||id===ownerId)throw Error('소유 물체가 없는 연결 '+id)
  const feature=checks.get(id),code=feature?.code||logicalCode(id)
  add({id,ownerId,kind:'logical',code,name:items[code]?.nameKo||'접속 구간',
   position:feature?[...feature.position]:null,rotation:feature?.rotation??null,
   options:structuredClone(feature?.options??null),version:null,sha256:null})
 }
 // Match the editor's foundation rule, including stacked platforms. A
 // projection onto a different floor is not evidence of actual support.
 const terrain=objects.filter(o=>!G.hasPlatform(o))
 for(const o of objects)if(G.mounted(o.code)&&!o.options?.mount){
  const bank=layout.entries?.get(o.instanceId)
  const base=G.foundation(G.hasPlatform(o)?terrain:objects,o,bank,layout)
  const id=base.id||bank?.id
  if(id&&Math.abs(height(o)-(o.options.liftMm||0)-base.z)<=1){
   if(!nodes.has(id))throw Error('설치면을 찾을 수 없습니다 '+id)
   link(o.instanceId,id,'supported-by','surface')
  }
 }
 contacts(objects,link)
 return {sceneId:scene.sceneId,schemaVersion:scene.schemaVersion,rendererVersion:scene.rendererVersion,
  nodes:[...nodes.values()],edges}
}

// Collapse child references for browsing, retaining every underlying edge.
// Multiple types and directions between a pair contribute only one neighbour.
function index(graph){
 const nodes=new Map(graph.nodes.map(n=>[n.id,n]))
 const objects=new Map(graph.nodes.filter(n=>n.kind==='object').map(node=>
  [node.id,{node,neighbours:new Map(),internal:[],children:[]}]))
 for(const n of graph.nodes)if(n.kind!=='object')objects.get(n.ownerId).children.push(n)
 let pairs=0
 for(const edge of graph.edges){
  const a=nodes.get(edge.a).ownerId,b=nodes.get(edge.b).ownerId
  if(a===b){objects.get(a).internal.push(edge);continue}
  if(!objects.get(a).neighbours.has(b))pairs++
  for(const [from,to] of [[a,b],[b,a]]){
   const map=objects.get(from).neighbours
   if(!map.has(to))map.set(to,[])
   map.get(to).push(edge)
  }
 }
 return {nodes,objects,pairs}
}
return {build,index}
})()
