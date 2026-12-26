// node tools/test_sitegate.js
// The entrance of a building site stands in its fence, and the sidewalk between
// it and the street is open, whichever of them is drawn first.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['sizes','bearing','catalog','mapmodels','kits','levels','overpass','roundabout','streams','avenue','shelterparts','shelter','inks','striping','contacts','roadjoins','sidecorners','bendwalks',
 'lots','buildings','forecourt','access','ground','snapping','constraints','setfit','cornercuts','frontage','modulerow','extrude',
 'facility','daylight','mounts','handles','scene'])require('../app/'+name)

const G=AtlasGround,M=AtlasMounts,C=AtlasConstraints
const fence=M.siteFence,gate=M.siteGate,road='road.straight',walk='sidewalk.paving'
const make=(id,code,x,y,rotation=0,options={})=>({...Recipes.create(id,code,x,y,rotation,0,options),version:ATLAS.items[code].version,sha256:ATLAS.items[code].sha256})
const turned=(list,angle)=>list.map(o=>({...o,position:[...Recipes.rot(o.position.slice(0,2),angle),o.position[2]],rotation:(o.rotation+angle)%360}))
const parts=(objects,id)=>G.expand(G.attach(objects.find(o=>o.instanceId===id),G.context(objects))).parts
const near=(a,b)=>a.forEach((n,i)=>assert.ok(Math.abs(n-b[i])<1,a+' is not '+b))
// A fence along y=0, a sidewalk and a street before it.
const site=(more=[],{sign=1,walkTurn=0,roadTurn=0,mount=0}={})=>[
 make('f',fence,0,0,0,{repeat:9}),make('g',gate,mount,0,0,{mount:{id:'f',x:mount}}),
 make('w',walk,0,sign*3500,walkTurn,{repeat:12,walkWidthMm:3000}),make('r',road,0,sign*8600,roadTurn,{lengthMm:43200}),...more]

// 1. It hangs on a fence of three panels or more, and nowhere else.
assert.equal(M.label(gate),'공사장 울타리')
for(const [n,yes] of [[1,false],[2,false],[3,true],[12,true]])assert.equal(M.accepts(gate,make('f',fence,0,0,0,{repeat:n})),yes)
for(const code of [road,walk,'building.house','street_furniture.fence','landscape.hedge'])assert.equal(M.accepts(gate,make('x',code,0,0)),false)

// 2. In all four directions the sidewalk is open for the whole width, on either side.
let open=0
for(const angle of [0,90,180,270])for(const sign of [1,-1])for(const walkTurn of [0,180])for(const roadTurn of [0,180])for(const mount of [0,-2400,7200]){
 const objects=turned(site([],{sign,walkTurn,roadTurn,mount}),angle)
 const at=(x,y)=>[...Recipes.rot([x,y],angle),0],z=(x,y)=>G.surface(objects,at(x,y)).z
 for(const u of [-2900,0,2900])for(const y of [2100,3500,4900])assert.equal(z(mount+u,sign*y),0,'closed at '+[angle,sign,u,y])
 for(const u of [-3400,3400])assert.equal(z(mount+u,sign*3500),150,'too wide')
 assert.equal(z(mount,sign*8600),0)
 const [own,pad]=parts(objects,'g')
 assert.equal(own.rotation,(angle+(sign<0?180:0))%360,'the lettering looks to the street')
 assert.ok(pad.through)
 near(pad.position,at(mount,sign*(5000-1050)))
 // The lines of kerb and street end at the opening.
 for(const id of ['w','r']){
  const [gap,more]=G.attach(objects.find(o=>o.instanceId===id),G.context(objects)).gaps
  assert.ok(!more&&Math.abs(gap.to-gap.from-6000)<1)
  const o=objects.find(o=>o.instanceId===id),middle=Recipes.rot([(gap.from+gap.to)/2,0],o.rotation)[angle%180?1:0]+o.position[angle%180?1:0]
  assert.ok(Math.abs(middle-at(mount,0)[angle%180?1:0])<1,id+' is open elsewhere')
 }
 // Three panels are gone, and come back with the entrance.
 assert.equal(parts(objects,'f').length,6)
 assert.equal(parts(objects.filter(o=>o.code!==gate),'f').length,9)
 open++
}
// The order does not matter, and without a street everything stays closed.
assert.equal(G.surface(site().reverse(),[0,3500,0]).z,0)
assert.equal(G.surface(site().filter(o=>o.code!==road),[0,3500,0]).z,150)
// Two strips one behind the other, square tiles, tiles that were turned.
const strips=site().filter(o=>o.code!==walk).map(o=>o.code===road?{...o,position:[0,11600,0]}:o)
const twice=strips.concat(make('a',walk,0,3500,0,{repeat:12,walkWidthMm:3000}),make('b',walk,0,6500,180,{repeat:12,walkWidthMm:3000}))
for(const y of [2100,4900,5100,7900])assert.equal(G.surface(twice,[0,y,0]).z,0,'second strip '+y)
for(const turn of [0,90,180,270]){
 const tiles=site().filter(o=>o.code!==walk).concat([-4500,-1500,1500,4500].map((x,i)=>make('t'+i,walk,x,3500,turn)))
 for(const x of [-2900,0,2900])assert.equal(G.surface(tiles,[x,3500,0]).z,0,'tile turned by '+turn)
}

// Tactile paving that was there before comes down with it, and goes up again.
const laid=[-3300,300,6300].map((x,i)=>({...make('p'+i,'sidewalk.tactile.line',x,3500,0,{mount:{id:'w',x,y:0,face:0}}),position:[x,3500,150]}))
for(const [list,heights] of [[site(),[150,0,150]],[site().filter(o=>o.code!==gate),[150,150,150]]]){
 const objects=list.concat(laid)
 M.follow(objects)
 assert.deepEqual(objects.slice(-3).map(o=>o.position[2]),heights)
}

// 3. What would close the way is refused, on both sides. A car and a person are not.
const free=site()
const cross=Recipes.crossing
for(const [code,x,y,options] of [['landscape.zelkova',0,3500],['street_furniture.streetlight',2000,3500],['street_furniture.bollard',0,3500],['street_furniture.bench',0,3000],
 ['building.house',0,3500],[cross,0,8600,{widthMm:3000}],['curb.ramp',1000,3950]]){
 const o=make('n',code,x,y,0,options),beside={...o,position:[13000,y,0]}
 assert.equal(C.gateIssue(free,[o])?.blockerId,'g',code+' may not stand before the entrance')
 assert.equal(C.gateIssue(free,[beside]),null,code+' may stand beside it')
 const without=free.filter(o=>o.code!==gate).concat(o),entry=free.find(o=>o.code===gate)
 assert.equal(C.gateIssue(without,[entry])?.blockerId,'n','no entrance behind '+code)
 // An older drawing with the thing in the way can still be edited.
 assert.equal(C.gateIssue(free.concat(o),[make('m','landscape.tree',13000,3500)]),null)
}
for(const code of ['vehicle.truck','vehicle.car','people.walking'])if(ATLAS.items[code])assert.equal(C.gateIssue(free,[make('n',code,0,3500)]),null)
// The sidewalk of a junction is one piece with it and cannot be opened.
const hub=make('n','road.intersection.four_way',0,20500,0,{roadWidthMm:7200}),bare=free.slice(0,2)
assert.equal(C.gateIssue(bare,[hub])?.blockerId,'g')
assert.equal(C.gateIssue([bare[0],hub],[bare[1]])?.blockerId,'n')
assert.equal(C.gateIssue(bare,[{...hub,position:[0,45000,0]}]),null)

// 4. The hand: the panel under it, free places beside another entrance or a tree.
const wall=make('f',fence,0,0,0,{repeat:12}),hand=(x,objects=[wall],self)=>M.contact(gate,wall,[x,0,0],45,objects,0,self)
assert.equal(hand(0).x%2400===0||Math.abs(hand(0).x%2400)===1200,true)
assert.equal(hand(-1e5).x,-10800)
assert.equal(hand(1e5).x,10800)
const second=[wall,make('g',gate,1200,0,0,{mount:{id:'f',x:1200}})]
assert.ok(Math.abs(hand(1200,second).x-1200)>=7200)
assert.equal(hand(1200,second,'g').x,1200,'it is not in its own way')
const tree=[wall,make('r',road,0,8600,0,{lengthMm:43200}),make('t','landscape.zelkova',1200,3500)]
assert.ok(!C.gateIssue(tree,[make('g',gate,hand(1200,tree).x,0,0,{mount:hand(1200,tree)})]),'it goes beside a tree')

// A tree in the way sends it to the next free panels, and the hand is told so. At the
// ends of a fence it takes the last three panels, which is no detour.
const why=(x,objects,self)=>M.gateDetour(wall,[x,0,0],45,objects,self,hand(x,objects,self).x)
assert.equal(why(1200,tree),'느티나무가 앞을 막아요.')
assert.equal(why(1200,second),'다른 입구가 있어요.')
for(const x of [-1e5,-13200,-1200,1e5])assert.equal(why(x,[wall]),'')
// What is opened has to be free, also where a wide sidewalk runs on behind the fence.
// The bare ground of the site behind it is nobody's way.
for(const angle of [0,90,180,270])for(const code of ['landscape.sapling','landscape.zelkova','street_furniture.bench','building.house']){
 const wide=(y,x=0)=>turned([make('f',fence,0,3000,0,{repeat:11}),make('g',gate,0,3000,0,{mount:{id:'f',x:0}}),
  make('w',walk,0,3000,0,{repeat:14,walkWidthMm:6000}),make('r',road,0,9600,0,{lengthMm:42000}),make('n',code,x,y)],angle)
 for(const [y,x,shut] of [[1000,0,true],[5000,0,true],[-6000,0,false],[1000,11000,false]]){
  const list=wide(y,x),issue=C.gateIssue(list.filter(o=>o.code!==gate),[list[1]])
  assert.equal(issue?.blockerId,shut?'n':undefined,[code,angle,x,y].join(' '))
 }
}
// A fence on a sidewalk stands on it, wherever its entrance is. It does not sink into the way.
for(const angle of [0,90,180,270])for(const y of [600,1500,2900])for(const x of [0,-2400,4800,9600]){
 const list=turned([make('f',fence,0,y,0,{repeat:11}),make('g',gate,x,y,0,{mount:{id:'f',x}}),
  make('w',walk,0,1500,0,{repeat:14,walkWidthMm:3000}),make('r',road,0,6600,0,{lengthMm:42000})],angle)
 assert.equal(G.foundation(list,list[0]).z,150,[angle,y,x].join(' '))
 assert.equal(G.surface(list,[...Recipes.rot([x,1500],angle),0]).z,0)
}

// 5. Longer, shorter, moved, deleted, saved.
const grown={...free[0],position:[2400,0,0],options:{repeat:11}},kept=M.holdGates(free,free[0],grown)
assert.equal(kept.changes[0].options.mount.x,-2400)
near(kept.changes[0].position,[0,0,0])
assert.ok(M.holdGates(free,free[0],{...free[0],position:[-9600,0,0],options:{repeat:1}}).message)
assert.ok(M.holdGates(free,free[0],{...free[0],position:[-7200,0,0],options:{repeat:3}}).message)
const moved=free.map(o=>o.code===fence?{...o,position:[4800,0,0]}:o)
M.follow(moved)
near(moved[1].position,[4800,0,0])
// The preview of a move shows the entrance as well, and changes nothing yet.
const was=JSON.stringify(free),carried=M.riders(free,[{...free[0],position:[4800,0,0]}])
assert.deepEqual(carried.map(o=>o.instanceId),['g'])
near(carried[0].position,[4800,0,0])
assert.equal(JSON.stringify(free),was)
assert.deepEqual(M.riders(free,[make('n',fence,0,-9000,0,{repeat:4})]),[])
const gone=free.filter(o=>o.code!==fence)
M.follow(gone)
assert.ok(!gone.some(o=>o.code===gate))
const load=objects=>AtlasScene.decode({...ATLAS.scene,objects})
const scene=load(free)
assert.deepEqual(load(scene.objects).objects,scene.objects)
assert.equal(scene.objects.find(o=>o.code===gate).options.mount.x,0)
assert.throws(()=>load(gone.concat(free[1])),/부착할 대상/)
// One of an older file stands by itself, and its street is open as well.
const old=load(free.map(o=>o.code===gate?{...o,options:{}}:o).filter(o=>o.code!==fence))
assert.equal(G.surface(old.objects,[0,3500,0]).z,0)
console.log('PASS · entrances of building sites:',open,'open sidewalks in four directions, strips and tiles, what stands in the way, the hand, resized and moved fences, saved and older files')
