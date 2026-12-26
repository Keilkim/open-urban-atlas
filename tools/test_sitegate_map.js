// node tools/test_sitegate_map.js
// The entrance of a building site on a street of an imported map: at any angle the walk
// before it is open, while the map itself is never changed.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['sizes','bearing','catalog','mapmodels','kits','levels','overpass','roundabout','streams','streamplan','avenue','shelterparts','shelter','inks','striping','contacts','roadjoins','sidecorners','bendwalks',
 'lots','buildings','forecourt','access','ground','snapping','constraints','setfit','cornercuts','frontage','modulerow','extrude','facility','daylight','mounts','handles',
 'maplayout','mapshapes','mapjoins','mapclearance','mapmarkings','mapwalkart','mapzebra','mapcrossing','mapfittings','maporient','mapwalkjoins'])require('../app/'+name)

const G=AtlasGround,M=AtlasMounts,C=AtlasConstraints,A=AtlasAccess
const fence=M.siteFence,gate=M.siteGate
const spin=([x,y],deg)=>{const a=deg*Math.PI/180;return [x*Math.cos(a)-y*Math.sin(a),x*Math.sin(a)+y*Math.cos(a)]}
const make=(id,code,x,y,deg=0,options={})=>{
 const {rotation,mapAngleDeg}=AtlasMapOrient.split(deg),[u,v]=spin([x,y],deg),{version,sha256}=ATLAS.items[code]
 return {...Recipes.create(id,code,u,v,rotation,0,{...options,...mapAngleDeg?{mapAngleDeg}:{}}),version,sha256}
}
const walk=()=>({walkWidthMm:3000,walkHeightMm:150})
// A street along y=0, a walk at y=2..5 m and the fence behind it.
const street=(deg,{points=[[-30000,0],[30000,0]],widthMm=4000,sides=['left','right'],...more}={})=>
 ({kind:'road',assetId:'map-1',widthMm,points:points.map(p=>spin(p,deg)),walks:Object.fromEntries(sides.map(s=>[s,walk()])),...more})
const site=(deg,y=8300,x=0)=>[make('f',fence,0,y,deg,{repeat:9}),make('g',gate,x,y,deg,{mount:{id:'f',x}})]
const level=(shapes,objects,x,y,deg)=>AtlasMapOrient.surface(A.openMap(shapes,objects),spin([x,y],deg))?.z

// 1. At any angle, on either side, drawn from either end.
let open=0
for(const deg of [0,12.5,41.33,45,90,133,180,222.21,270,318.4])for(const side of [1,-1])for(const back of [false,true])for(const x of [0,-2400,7200]){
 const points=[[-30000,0],[30000,0]],shapes=[street(deg,{points:back?points.reverse():points})],was=JSON.stringify(shapes),objects=site(deg,side*8300,x),name=[deg,side,back,x].join(' ')
 const c=A.mapEntry(objects[1],shapes)
 assert.ok(c?.open&&!c.blocker,name)
 assert.ok(Math.abs(c.far-6300)<1,name)
 for(const [u,z] of [[-3100,150],[-2900,0],[0,0],[2900,0],[3100,150]])for(const v of [2100,3500,4900])assert.equal(level(shapes,objects,x+u,side*v,deg),z,[name,u,v].join(' '))
 // The walk on the other side stays whole, and so does the map.
 assert.equal(level(shapes,objects,x,-side*3500,deg),150,name)
 assert.equal(JSON.stringify(shapes),was,name)
 assert.equal(A.openMap(shapes,objects),A.openMap(shapes,objects),'kept while nothing changes')
 assert.equal(A.openMap(shapes,objects.slice(0,1)),shapes,'without an entrance it is the map itself')
 open++
}
// 2. Which street is the one in front.
const at=(shapes,y=8300,deg=0)=>A.mapEntry(make('g',gate,0,y,deg),shapes)
assert.equal(at([street(0)],14100),null,'more than 12 m off')
assert.ok(at([street(0)],13900).open)
assert.equal(at([street(90)]),null,'it runs across')
assert.ok(at([street(20)],9000).open,'nearly parallel')
assert.equal(at([street(0,{points:[[5000,0],[30000,0]]})]),null,'it ends before the entrance')
assert.equal(at([street(0,{sides:['left']})]).open,false,'no walk on this side')
assert.equal(A.openMap([street(0,{sides:['left']})],site(0)).length,1)
const house={kind:'building',assetId:'b',points:[[-9000,5500],[9000,5500],[9000,7500],[-9000,7500]]}
assert.equal(at([street(0),house]),null,'a house of the map stands between')
const bend=street(0,{points:[[-30000,-6000],[-12000,-1500],[0,0],[12000,-1500],[30000,-6000]]})
assert.ok(at([bend]).open)
assert.equal(level([bend],site(0),0,3500,0),0)
// Two entrances, and a walk that already leaves a stretch out.
const two=[...site(0,8300,-7200),make('h',gate,7200,8300,0,{mount:{id:'f',x:7200}})]
for(const x of [-7200,7200])assert.equal(level([street(0)],two,x,3500,0),0)
assert.equal(level([street(0)],two,0,3500,0),150)
const worn=street(0);worn.walks.right.gaps=[[.1,.2],[.45,.5]]
assert.deepEqual(A.openMap([worn],site(0))[0].walks.right.gaps.map(g=>g.map(n=>+n.toFixed(3))),[[.1,.2],[.45,.55]])

// 3. What stands in the way.
for(const deg of [0,41.33,222.21]){
 const shapes=[street(deg)],objects=site(deg)
 for(const code of ['landscape.sapling','landscape.zelkova','street_furniture.bench'])for(const [x,y,shut] of [[0,3500,true],[0,6500,true],[0,12000,false],[9000,3500,false]]){
  const thing=make('n',code,x,y,deg),name=[deg,code,x,y].join(' ')
  assert.equal(C.gateIssue(objects,[thing],shapes)?.blockerId,shut?'g':undefined,name)
  assert.equal(C.gateIssue([objects[0],thing],[objects[1]],shapes)?.blockerId,shut?'n':undefined,name)
 }
 for(const assembly of [true,false]){
  const crossed=[street(deg,{crossings:[{at:.5,widthMm:3000,...assembly?{assembly,signals:true}:{}}]})]
  assert.match(C.gateIssue(objects.slice(0,1),[objects[1]],crossed).message,/횡단보도/)
  assert.equal(level(crossed,objects,2500,3500,deg),150,'the walk by a crossing stays')
  const beside=[street(deg,{crossings:[{at:.8,widthMm:3000,...assembly?{assembly,signals:true}:{}}]})]
  assert.equal(C.gateIssue(objects.slice(0,1),[objects[1]],beside),null)
 }
}
const joined=[street(0,{points:[[-30000,0],[0,0],[30000,0]]}),{...street(0,{points:[[0,0],[0,30000]]}),assetId:'map-2'}]
assert.match(C.gateIssue(site(0,8300,4800).slice(0,1),[site(0,8300,4800)[1]],joined)?.message||'',/모퉁이/)
// The walk round the corner stays whole. Beside it the way is narrower, at least 4 m.
const cut=AtlasMapJoins.cached(joined).edges.get(0)[1].get(1).after
for(const [shift,width] of [[3000,6000],[2000,4998],[1100,4098],[900,0]]){
 const objects=site(0,8300,cut+shift),c=A.mapEntry(objects[1],joined)
 assert.equal(!!c.open,width>0,shift+' '+JSON.stringify(c))
 if(width)assert.ok(Math.abs((c.to-c.from)*60000-width)<5,shift+' '+(c.to-c.from)*60000)
 for(let x=-9000;x<cut;x+=250)for(const y of [2200,3500,4900,7000])assert.equal(level(joined,objects,x,y,0),AtlasMapOrient.surface(joined,[x,y])?.z,'corner '+x+' '+y)
 assert.equal(level(joined,objects,cut+shift+2500,3500,0),width?0:150)
}
// The hand finds the next free panels, and is told why.
const wall=site(0)[0],tree=make('n','landscape.sapling',0,3500),list=[wall,tree],m=M.contact(gate,wall,[0,8300,0],45,list,0,undefined,[street(0)])
assert.ok(Math.abs(m.x)>3000)
assert.equal(M.gateDetour(wall,[0,8300,0],45,list,undefined,m.x,[street(0)]),'어린 가로수가 앞을 막아요.')

// 4. Heights: who walks there steps down and up again, the fence stays where it is.
for(const deg of [0,41.33]){
 const shapes=[street(deg)],person=make('p','people.walking',0,3500,deg),near=make('f',fence,0,3500,deg,{repeat:9})
 person.position[2]=150
 const objects=[...site(deg),person]
 G.settleMany(objects,[objects[1]],shapes)
 assert.equal(objects[2].position[2],0)
 const next=objects.map(o=>o.instanceId==='f'?{...o,position:[...spin([12000,8300],deg),0]}:o)
 G.settleMany(next,[objects[0],next[0]],shapes)
 assert.equal(next[2].position[2],150,'the way has gone along with the fence')
 // A fence on the walk itself.
 near.position[2]=150
 const on=[near,{...make('g',gate,0,3500,deg,{mount:{id:'f',x:0}}),position:[...near.position]}]
 G.settleMany(on,on,shapes)
 assert.deepEqual(on.map(o=>o.position[2]),[150,150])
}
// 5. Another width of the street, no walk, no street.
for(const widthMm of [4000,6000,9000])assert.equal(level([street(0,{widthMm})],site(0),0,widthMm/2+1500,0),0)
assert.equal(A.openMap([],site(0)).length,0)
assert.equal(A.openMap(undefined,site(0)),undefined)
// The ground of the way reaches from the kerb to the back of the walk.
const ring=A.wayRing(street(0),A.mapEntry(site(0)[1],[street(0)]))
for(const [i,[lo,hi]] of [[-3000,3000],[2000,5000]].entries()){
 assert.ok(Math.abs(Math.min(...ring.map(p=>p[i]))-lo)<1&&Math.abs(Math.max(...ring.map(p=>p[i]))-hi)<1,ring.join(' '))
}
console.log('PASS · entrances on streets of a map:',open,'open walks at ten angles, bends, junctions, crossings, houses and trees in the way, heights, the map unchanged')
