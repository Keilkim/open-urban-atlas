// node tools/test_intersections.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','inks','striping','contacts','ground','constraints','roadjoins','strokepath','roadstroke',
 'cornercuts','sidecorners','intersections','scramble','islands','lots','avenue','scene'])require('../app/'+file)
const G=AtlasGround,I=AtlasIntersections,J=AtlasRoadJoins,code='road.straight',all=[0,1,2,3]
const road=(id,x,y,r,lengthMm=86400,roadWidthMm=7200)=>{
 const {version,sha256}=ATLAS.items[code]
 return {...R.create(id,code,x,y,r,0,{lengthMm,roadWidthMm}),version,sha256}
}
const pair=(a=0,b=90,width=7200)=>[road('main',0,0,a,86400,width),
 road('west',-18000,0,b,72000,width),road('east',18000,0,b,72000,width)]
const node=(objects,id)=>J.resolve(objects).nodes.find(n=>n.ids[1]===id)
function edit(objects,id,indices,on=true,mode){
 const n=node(objects,id)
 return objects.map(o=>o.instanceId===n.ids[0]?I.edit(o,n,indices,on,mode):o)
}
const mode=(objects,id,value)=>edit(objects,id,[],true,value)
const lowered=(objects,id)=>J.resolve(objects).corners.filter(c=>c.ids[1]===id&&c.lowered).map(I.sector).sort()
const decode=objects=>AtlasScene.decode(JSON.parse(JSON.stringify({...ATLAS.scene,objects}))).objects
const paint=objects=>AtlasScramble.plan(objects,G.context(objects))
const islands=objects=>AtlasIslands.plan(objects,G.context(objects))

// A point at the centre selects either participating road. The curved lip
// and its pavement target one world quadrant regardless of stroke direction.
for(const a of [0,180])for(const b of [90,270]){
 const objects=pair(a,b),[main,west,east]=objects
 west.options.roadWidthMm=9600
 const network=J.resolve(objects)
 assert.deepEqual(network.nodes.map(n=>n.kind),['cross','cross'])
 const hit=(o,p)=>I.hit(o,p,network,objects)
 for(const n of network.nodes){
  const {x,y,z,ids,radius}=n,branch=x<0?west:east
  for(const o of [main,branch])assert.deepEqual(hit(o,[x,y,z]),{ids,corner:null})
  assert.equal(hit(x<0?east:west,[x,y,z]),undefined)
  assert.equal(hit(main,[x,y,z+150]),undefined)
  for(const i of all){
   const [sx,sy]=R.rot([1,1],90*i)
   const lip=radius*(1-Math.SQRT1_2)
   const u=x+sx*(branch.options.roadWidthMm/2+lip),v=y+sy*(3600+lip)
   const tile=R.create('tile','sidewalk.paving',u,v)
   assert.deepEqual(hit(main,[u,v,z]),{ids,corner:i})
   assert.deepEqual(hit(tile,[u+sx*700,v+sy*700,z]),{ids,corner:i})
   assert.equal(hit({...tile,options:{site:true}},[u,v,z]),undefined)
   assert.equal(hit(tile,[x,y,z]),undefined)
  }
 }
 assert.equal(hit(main,[0,0,0]),undefined)
 assert.equal(hit(null,[18000,0,0]),undefined)
}

// Standard curb choices are restored when leaving scramble mode. Even an
// explicit empty set in scramble mode must survive saving and reopening.
const original=pair(),snapshot=JSON.stringify(original)
const custom=edit(edit(original,'west',[3,0]),'east',[1])
const scrambled=mode(custom,'west','scramble')
assert.deepEqual(lowered(scrambled,'west'),all)
assert.deepEqual(lowered(scrambled,'east'),[1])
assert.deepEqual(paint(scrambled).map(p=>p.ids),[['main','west']])
const layout=G.context(scrambled).network
for(const c of layout.corners.filter(c=>c.ids[1]==='west')){
 assert.equal(c.extendX,3300)
 assert.equal(c.extendY,3300)
}
for(const arm of paint(scrambled)[0].arms){
 const target=scrambled[arm.axis]
 assert.deepEqual(I.hit(target,arm.center,layout,scrambled),{ids:['main','west'],corner:null})
}
const partial=edit(scrambled,'west',[1,3],false)
assert.deepEqual(lowered(partial,'west'),[0,2])
const none=edit(partial,'west',all,false)
assert.deepEqual(decode(none),none)
assert.deepEqual(lowered(decode(none),'west'),[])
const normal=mode(decode(none),'west','standard')
assert.deepEqual(lowered(normal,'west'),[0,3])
assert.deepEqual(lowered(normal,'east'),[1])
assert.deepEqual(paint(normal),[])
// Actual pedestrian height follows the edited return and its straight apron.
const paving=[R.create('curve','sidewalk.paving',-23100,5100),R.create('apron','sidewalk.paving',-29100,5100)]
assert.deepEqual(I.hit(paving[1],[-29100,4650,0],layout,scrambled),{ids:['main','west'],corner:1})
const d=3600+6000-4950*Math.SQRT1_2
for(const point of [[-18000-d,d,0],[-29100,4650,0]]){
 assert.equal(G.surface([...normal,...paving],point).z,150)
 assert.equal(G.surface([...scrambled,...paving],point).z,75)
 assert.equal(G.surface([...partial,...paving],point).z,150)
}
assert.deepEqual(edit(edit(normal,'west',all,false),'east',all,false),original)
assert.equal(JSON.stringify(original),snapshot)
const walker=R.create('walker','people.walking',-29100,4650,0,75)
const survivors=[scrambled[0],scrambled[2],...paving,walker]
G.settle(survivors,scrambled[1],null)
I.rebind(scrambled,survivors,[scrambled[1]])
assert.equal(walker.position[2],150)

// A pre-existing zebra extends the two adjacent ramps. Paint on a different
// level, on a different axis or well down the block must not stretch them.
const marks=[R.create('z','crossing.zebra',-5300,0,180,0,{widthMm:3600}),
 R.create('over',R.crossing,-18000,14300,90,150),R.create('far',R.crossing,-18000,-25900,90)]
const marked=[...scrambled,...marks]
assert.equal(paint(marked)[0].arms.length,3)
for(const c of J.resolve(marked).corners.filter(c=>c.ids[1]==='west')){
 assert.equal(c.extendX,c.sx>0?4900:3300)
 assert.equal(c.extendY,3300)
}
const large=mode([road('main',0,0,0,86400,19200),road('east',0,0,90,86400,19200)],'east','scramble')
for(const p of [[24800,9200,0],[-9200,-24800,0]]){
 assert.deepEqual(I.hit(large[0],p,J.resolve(large),large),{ids:['main','east'],corner:null})
}
const wide=pair(180,270,19200),one=mode(wide,'east','scramble')
assert.equal(islands(wide).length,8)
assert.deepEqual(islands(one).map(o=>o.ids[1]),Array(4).fill('west'))
assert.deepEqual(islands(mode(one,'west','scramble')),[])
assert.deepEqual(islands(mode(one,'east','standard')),islands(wide))
const tee=[original[0],road('stem',0,7200,90,21600)]
assert.deepEqual(mode(tee,'stem','scramble'),tee)

// Exercise the real stroke union, including reused IDs, new IDs after a
// length split and the case where the vertical road gets a new owner.
function merge(previous,stroke){
 const before=JSON.stringify(previous)
 const {roads,remove}=AtlasRoadStroke.plan(AtlasRoadStroke.start(stroke,previous))
 const removed=previous.filter(o=>remove.includes(o.instanceId))
 const next=previous.filter(o=>!removed.includes(o))
 for(const o of roads)next.push({...o,instanceId:o.instanceId||'tail'})
 I.rebind(previous,next,removed)
 assert.equal(JSON.stringify(previous),before)
 return next
}
const halves=[road('left',-18000,0,0,30000),road('right',18000,0,0,30000),...original.slice(1)]
const both=edit(mode(halves,'east','scramble'),'west',[3])
const joined=merge(both,road('bridge',0,0,0,7200))
assert.deepEqual(paint(joined).map(p=>p.ids),[['left','east']])
assert.deepEqual(lowered(joined,'west'),[3])
assert.deepEqual(decode(joined),joined)
const northSouth=[original[0],road('top',18000,-22500,90,15000),road('bottom',18000,9000,90,36000)]
const through=merge(mode(northSouth,'bottom','scramble'),road('link',18000,-12000,90,7200))
assert.deepEqual(paint(through).map(p=>p.ids),[['main','top']])
assert.deepEqual(through[0].options.intersections,[{roadId:'top',scramble:true}])
const split=merge(scrambled,road('extra',46800,0,0,7200))
assert.deepEqual(new Set(split.find(o=>o.instanceId==='main').options.intersections),new Set(scrambled[0].options.intersections))
assert.equal(split.find(o=>o.instanceId==='tail').options.intersections,undefined)

const [host,west,east]=scrambled,after=[host,east]
I.rebind(scrambled,after,[west])
assert.deepEqual(after[0].options.intersections,[{roadId:'east',fullCorners:[1]}])
assert.deepEqual(paint(after),[])
assert.deepEqual(lowered(after,'east'),[1])
const last=[after[0]]
I.rebind(after,last,[east])
assert.deepEqual(last,[original[0]])
const moved=[host,east,road('new',-24000,0,90)]
I.rebind(scrambled,moved,[west])
assert.deepEqual(paint(moved),[])
assert.deepEqual(lowered(moved,'new'),[])

const read=intersections=>G.read(code,{intersections})
const row={roadId:'r_1-a',scramble:true}
assert.deepEqual(read([{...row,fullCorners:[3,0],scrambleCorners:[]}]),
 {intersections:[{...row,fullCorners:[0,3],scrambleCorners:[]}]})
assert.deepEqual(read([{roadId:'unused',scramble:false,fullCorners:[]}]),{})
assert.deepEqual(G.read('sidewalk.paving',{intersections:[row]}),{})
for(const bad of [null,{},[null],[row,row],[{}],[{...row,scramble:'true'}],[{...row,scramble:1}],
 Array.from({length:3001},(_,i)=>({roadId:String(i),scramble:true}))])assert.throws(()=>read(bad))
for(const roadId of [null,1,'','x/y','abc.','a'.repeat(81)])assert.throws(()=>read([{...row,roadId}]))
for(const key of ['fullCorners','scrambleCorners'])for(const value of [null,4,[1,1],[-1],[4],[0.2],['2']])
 assert.throws(()=>read([{...row,[key]:value}]))
console.log('PASS · drawn intersections, hit targets, independent scrambles, islands, merges, splits, deletion and scene validation')
