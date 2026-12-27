// node tools/test_sitting.js
// Sitting down on a bench, getting up as the same person, and the saved seat.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['sizes','bearing','catalog','mapmodels','kits','levels','overpass','roundabout','streams','avenue','shelterparts','shelter','inks','striping','contacts','roadjoins','sidecorners','bendwalks',
 'lots','buildings','forecourt','access','ground','snapping','constraints','setfit','cornercuts','frontage','modulerow','extrude',
 'facility','daylight','mounts','handles','scene'])require('../app/'+name)

const G=AtlasGround,M=AtlasMounts,S=AtlasSizes
const bench='street_furniture.bench',sitter='people.sitting'
const make=(id,code,x,y,rotation=0,options={})=>({...Recipes.create(id,code,x,y,rotation,0,options),version:ATLAS.items[code].version,sha256:ATLAS.items[code].sha256})
const near=(a,b)=>a.forEach((n,i)=>assert.ok(Math.abs(n-b[i])<.01,a+' is not '+b))

// Everyone who can sit does so with the same clothes on and gets up as they were.
const host=make('b',bench,5000,-2000,90)
for(const code of ['people.walking','people.standing','people.running'])
 for(const look of S.axes(code)?.find(a=>a.key==='look').values||[undefined]){
  const own=S.axes(code)?.find(a=>a.key==='look')
  const person=make('p',code,0,0,180,look&&look!==own.length?{look}:{}),seated=M.sit(person,host,1)
  assert.equal(seated.code,sitter)
  assert.equal(seated.sha256,ATLAS.items[sitter].sha256)
  assert.ok(S.axes(sitter)[0].values.includes(seated.options.look),code+' '+look)
  assert.deepEqual(seated.options.mount,{id:'b',seat:1,was:code})
  // The bench faces -x here, and whoever sits there looks the same way.
  assert.equal(seated.rotation,180)
  near(seated.position,[4955,-2000,0])
  const up=M.rise(seated)
  assert.deepEqual([up.code,up.sha256,up.options],[code,person.sha256,person.options],code+' '+look)
  // From seat to seat they stay who they were.
  assert.equal(M.sit(seated,host,2).options.mount.was,code)
 }
// Someone who sat on a block sits on one again, in clothes changed meanwhile.
const block=M.rise({...M.sit(make('p',sitter,0,0,0,{look:'suit'}),host,0)})
assert.deepEqual([block.code,block.options],[sitter,{look:'suit'}])
const changed=M.sit(make('p','people.walking',0,0),host,0)
changed.options.look='senior'
assert.deepEqual(M.rise(changed).options,{look:'senior'})
for(const code of [bench,'vehicle.bicycle','people.pram','people.dog'])assert.equal(M.sits({code}),false,code)
// In another pose they wear the same, and a phone is for those who stand.
for(const look of S.axes('people.walking')[0].values){
 let who=make('p','people.walking',0,0,0,look==='pack'?{}:{look})
 for(const code of ['people.standing',sitter,'people.walking'])who=M.posed(who,code)
 assert.deepEqual([who.code,who.options],['people.walking',look==='pack'?{}:{look}],look)
}

// Those who come with others, a pram, a dog or on wheels: how many places they take, where
// they stand, and that they get up as they were.
const wide=make('w',bench,0,0),stop=make('t','transit.bus_stop.shelter',0,0)
const places={'people.senior':[[0,1,2],[0,1,2,3]],'people.children':[[0,1],[0,1,2]],'people.accompanied_child':[[0,1],[0,1,2]],'people.family3':[[0],[0,1]],
 'people.family4':[[0],[0,1]],'people.dog_walker':[[0,1,2],[0,1,2,3]],'people.stroller':[[-1,2],[-1]],'people.wheelchair':[[-1,3],[-1]]}
const seatsOf={'people.senior':1,'people.children':2,'people.accompanied_child':2,'people.family3':3,'people.family4':4,'people.dog_walker':1,'people.stroller':1,'people.wheelchair':0}
for(const [code,[onBench,atStop]] of Object.entries(places)){
 assert.deepEqual(M.freeRows(code,wide,[],''),onBench,code)
 assert.deepEqual(M.freeRows(code,stop,[],''),atStop,code)
 const item=make('p',code,900,900,270,{})
 for(const seat of onBench){
  const seated=M.sit(item,wide,seat),{parts}=G.expand(seated)
  assert.equal(seated.code,code);assert.equal(seated.rotation,90)
  assert.equal(parts.filter(p=>p.code===sitter).length,seatsOf[code],code)
  assert.ok(parts.every(p=>p.owner==='p'&&p.options.mount.id==='w'),code)
  // Whoever sits is on the seat and does not share the place of anyone else.
  const along=parts.filter(p=>p.code===sitter).map(p=>p.position[0]).sort((a,b)=>a-b)
  for(const x of along)assert.ok(Math.abs(x)<=650,code+' sits at '+x)
  for(let i=1;i<along.length;i++)assert.ok(along[i]-along[i-1]>=380,code+' '+along)
  for(const p of parts)if(p.code==='people.pram'||p.code==='people.wheelchair')assert.ok(Math.abs(p.position[0])>=900+275&&Math.sign(p.position[0])===(seat<0?-1:1),code+' '+p.position)
  assert.deepEqual(M.read(code,{...seated.options.mount,more:1}),{id:'w',seat})
  const up=M.rise(seated);assert.deepEqual([up.code,up.options],[code,{}])
  // Turned with a bench along a street that is not at a right angle.
  const skew=M.sit(item,{...wide,options:{mapAngleDeg:20}},seat),far=G.expand(skew).parts
  parts.forEach((p,i)=>near(AtlasBearing.rot(p.position,20),far[i].position))
 }
}
const full=[wide,M.sit(make('a','people.accompanied_child',0,0),wide,1)]
assert.deepEqual(['people.senior','people.children','people.family3','people.stroller','people.wheelchair'].map(c=>M.freeRows(c,wide,full,'').join()),['0','','','-1','-1,3'])
assert.deepEqual(M.freeRows('people.children',wide,full,'a'),[0,1])
assert.deepEqual(M.freeRows('people.wheelchair',wide,full,'',(host,i)=>i>0),[3])
assert.equal(M.rise(host),host)

// The seat nearest to the hand that is free, on the bench that is in front.
const at=([x,y])=>()=>[x,y,0],flat=make('b',bench,0,0),taken=n=>({...M.sit(make('q'+n,'people.walking',0,0),flat,n)})
assert.equal(M.seatAt(at([-500,0]),[flat],[]).seat,0)
assert.equal(M.seatAt(at([-500,0]),[flat],[taken(0)]).seat,1)
assert.equal(M.seatAt(at([-500,0]),[flat],[taken(0)],'q0').seat,0)
assert.deepEqual([0,1,2].map(taken).length&&M.seatAt(at([0,0]),[flat],[0,1,2].map(taken)).full,true)
assert.equal(M.seatAt(at([0,900]),[flat],[]),undefined)
assert.equal(M.seatAt(at([0,400]),[flat],[],'',100).seat,1)
assert.equal(M.seatAt(at([0,0]),[make('k','street_furniture.bin',0,0)],[]),undefined)

// They follow the bench, one in a set too, go with it, and get up from what is no bench.
const scene=[flat,taken(2),make('s','kit.shade',0,6000)]
scene.push(M.sit(make('r','people.standing',0,0),G.expand(scene[2]).parts.find(p=>p.instanceId==='s/seat'),0))
scene[0]={...flat,position:[1000,3000,0],rotation:180};scene[2]={...scene[2],position:[0,9000,0]}
M.follow(scene)
near(scene[1].position,[395,2955,0]);assert.equal(scene[1].rotation,270)
near(scene[3].position,[-1505,8685,0])
const swapped=[{...flat,...{code:'street_furniture.bin'}},taken(1)]
M.follow(swapped)
assert.equal(swapped[1].code,'people.walking');assert.ok(!swapped[1].options.mount)
const gone=[taken(1)];M.follow(gone);assert.equal(gone.length,0)

// What a file says about a seat is read strictly.
const read=raw=>M.read(sitter,raw)
assert.deepEqual(read({id:'b',seat:2,was:'people.walking',more:1}),{id:'b',seat:2,was:'people.walking'})
for(const raw of [{id:'b'},{id:'b',seat:9},{id:'b',seat:1.5},{id:'b',seat:1,was:'people.wheelchair'},{seat:1},null])assert.throws(()=>read(raw))
for(const raw of [{id:'b'},{id:'b',seat:9},{id:'b',seat:-2},{id:'b',seat:.5}])assert.throws(()=>M.read('people.wheelchair',raw))
assert.throws(()=>M.follow([flat,{...M.sit(make('c','people.wheelchair',0,0),flat,3),options:{mount:{id:'b',seat:1}}}],true))
assert.throws(()=>M.follow([flat,{...taken(1),options:{mount:{id:'b',seat:3}}}],true))

// Purple is for what belongs to a thing, green for what lies on the ground.
const tied=(code,mount={id:'x'})=>M.bonded({code,options:{mount}})
for(const code of [sitter,'traffic_control.signal.head','signage.store','utility.camera','micro_detail.fastener'])assert.ok(tied(code),code)
for(const code of ['crossing.zebra','sidewalk.tactile.line','traffic_control.marking.arrow','road.lane.bus'])assert.ok(!tied(code),code)
assert.ok(!M.bonded({code:sitter,options:{}}))
console.log('Sitting down, getting up and saved seats verified')
