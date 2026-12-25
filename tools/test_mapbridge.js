// node tools/test_mapbridge.js
// A footbridge over a street of an imported map: its angle, its place, its sidewalk
// and what an edit of that street does to it.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','sizes','bearing','kits','levels','overpass','avenue','contacts','inks','striping','ground','slabs','junction','snapping','lots',
 'extrude','facility','daylight','buildings','access','constraints','plots','terraces','frontage','roadjoins','setfit','mapclearance','mapjoins','mapmarkings','mappresets',
 'mapwalkart','mapzebra','mapcrossing','mapbridge','maplayout','mapshapes','mapfittings','maporient','mapedits','mapcontacts','maproom','scene'])require('../app/'+file)
const O=AtlasOverpass,C=AtlasConstraints
const turned=(points,a=22)=>points.map(([x,y])=>{
 const t=a*Math.PI/180
 return [x*Math.cos(t)-y*Math.sin(t),x*Math.sin(t)+y*Math.cos(t)].map(Math.round)
})
const walk=walkWidthMm=>({walkWidthMm,walkHeightMm:150})
const road=(id,points,widthMm,left,right=left)=>({kind:'road',assetId:'map-'+id,points:turned(points),widthMm,walks:{left:walk(left),right:walk(right)}})
const house=(id,x,y)=>({kind:'building',assetId:'map-'+id,points:turned([[x,y],[x+9000,y],[x+9000,y+8000],[x,y+8000]]),floors:3,style:'villa'})
const main=road(1,[[-60000,0],[-30000,0],[20000,0],[40000,8000],[60000,22000]],13200,4500)
const side=road(2,[[-30000,0],[-30000,-40000]],8000,2000)
const map=[main,side]
const bridge={...(({version,sha256})=>({version,sha256}))(ATLAS.items[O.code]),...R.create('bridge',O.code,0,0,0,0,{widthMm:3000,lift:true})}
const put=(at,shapes=map,rotation=0,objects=[])=>{
 const [position]=turned([at]),found=O.fit({...bridge,position:[...position,0],rotation},objects,100,9000,15000,shapes)
 return found&&{...bridge,position:found.position,rotation:found.rotation,options:found.options}
}
const near=(o,at)=>Math.hypot(...turned([at])[0].map((n,i)=>n-o.position[i]))

// Across the street at its real angle, and saving keeps all of it.
const first=put([0,1500])
assert.ok(near(first,[0,0])<3)
assert.deepEqual(first.options,{widthMm:3000,lift:true,mapAngleDeg:22,mapRoadId:'map-1',roadWidthMm:13200,
 stairWidthMm:1900,stairA:'right',stairB:'right',liftA:true,liftB:true,footA:150,footB:150})
assert.ok(!O.issue(first,[],map))
assert.deepEqual(AtlasScene.decode({...ATLAS.scene,objects:[first],mapShapes:map}).objects,[first])
// A bridge that was turned by half keeps its two sides.
assert.equal(put([0,0],map,180).rotation,180)
// Not in a junction and not on a bend, but on the straight piece beside it.
for(const at of [[-30000,0],[20000,0],[40000,8000]]){
 const o=put(at)
 assert.ok(near(o,at)>900&&near(o,at)<15010&&!O.issue(o,[],map),String(at))
}
assert.equal(put([0,20000]),null,'too far from a street')
// A short lane or one between houses gets none, and the message says what is wrong.
const lane=[road(3,[[-1500,0],[1500,0]],6000,2000)]
assert.equal(put([0,0],lane),null)
assert.match(O.issue(bridge,[],lane).message,/곧고 빈 곳이 없어요/)
assert.match(O.issue({...bridge,position:[0,20000,0]},[],lane).message,/차도의 곧은 곳을 누르면/)
// Two metres of sidewalk have no room for a lift. The panel can say why.
const small=put([-30000,-25000])
assert.ok(small.options.lift&&!small.options.liftA&&!small.options.liftB)
assert.match(O.missing(small,[],map),/^보도 폭이 4.1 m보다 좁아서/)
// Houses of the map stay where they are. The stairs turn away from them or the bridge moves on.
const walls=[...map,house(4,3000,8000)]
const aside=put([0,0],walls)
assert.equal(AtlasMapRoom.issue(walls,aside,{objects:[]}),null)
assert.ok(aside.options.stairB==='left'||near(aside,[0,0])>500)

// The street gets wider or turns: the bridge and whoever is on it come along.
const person={...R.create('p','people.walking',...turned([[0,-1500]])[0],0,5250),version:1}
const follow=(shapes,hosts=id=>shapes.filter(s=>s.assetId===id))=>O.followMap([first,person],shapes,hosts)
const wide={...main,widthMm:19200}
assert.equal(follow([wide,side]).objects[0].options.roadWidthMm,19200)
assert.ok(O.issue(first,[],[wide,side]),'it would not fit any longer')
assert.deepEqual(follow(map).objects,[first,person],'nothing changes without need')
const shifted={...main,points:main.points.map(([x,y])=>[x+1000,y-3000])}
const along=follow([shifted])
assert.ok(!O.issue(along.objects[0],[],[shifted]))
assert.deepEqual(along.objects[1].position.map((n,i)=>n-person.position[i]),along.objects[0].position.map((n,i)=>n-first.position[i]))
assert.match(along.note,/함께 옮겼어요/)
assert.deepEqual(along.edited,[first,along.objects[0]],'who is below its stairs now finds the floor again')
// Two bridges side by side: when a new street comes below one of them, it goes
// aside, but not into the other one, in whatever order the two are listed.
const second={...put([-22000,0],[main],0,[first]),instanceId:'second'}
const crossed=[{...main,points:turned([[-60000,0],[0,0],[20000,0],[40000,8000],[60000,22000]])},road(5,[[0,-30000],[0,0],[0,30000]],9600,3000)]
assert.ok(!C.inBridge(first,second))
for(const pair of [[first,second],[second,first]]){
 const {objects}=O.followMap(pair,crossed,id=>crossed.filter(s=>s.assetId===id))
 assert.ok(near(objects.find(o=>o.instanceId==='bridge'),[0,0])>9000&&!C.inBridge(...objects)&&objects.every(o=>!O.issue(o,objects,crossed)))
 assert.deepEqual(objects.find(o=>o.instanceId==='second').position,second.position)
}
// Without its street it goes, and it never moves over to another one.
const gone=follow([side])
assert.ok(gone.objects.length===1&&gone.riders.has('p')&&/지웠어요/.test(gone.note))
// Things keep out of the stairs here too.
const [x,y]=turned([[5500,8000]])[0]
assert.match(C.check([first],null,{...bridge,...R.create('t','landscape.tree',x,y,0,150)})?.message||'',/육교와 겹쳐요/)
// A lot beside it that is raised above the deck turns its stairs, as on a drawn street.
{
 const straight=[{...road(5,[],8000,2000),points:[[-30000,0],[30000,0]]}],mine={...bridge,options:{widthMm:3000,mapRoadId:'map-5',roadWidthMm:8000,stairWidthMm:1500,stairA:'right',stairB:'right',footA:150,footB:150}}
 const lots=walkHeightMm=>[6500,16500].map((x,i)=>R.create('lot'+i,'sidewalk.paving',x,12000,0,0,{site:true,pavingGroup:'hill',lengthMm:10000,walkWidthMm:12000,walkHeightMm}))
 assert.deepEqual(O.refit([...lots(150),mine],lots(8000),straight).map(o=>o.options.stairB),['left'])
}
// Another street of the map gets wider, far away. A bridge whose stairs were turned by
// hand stays just as it is, also where another place would suit it better.
{
 const straight=(id,y,widthMm,mm)=>({...road(id,[],widthMm,mm),points:[[-70000,y],[70000,y]]}),mouth={...road(8,[],6000,2000),points:[[10100,0],[10100,60000]]}
 const before=[straight(6,0,13200,3000),straight(7,80000,8000,2000),mouth],after=[before[0],{...before[1],widthMm:9600},mouth]
 for(const [widthMm,lift] of [[3000,true],[3000,false],[4500,true]]){
  const spot=O.fit({...bridge,position:[16700,0,0],options:{widthMm,lift}},[],100,9000,15000,before),placed={...bridge,position:spot.position,rotation:spot.rotation,options:spot.options}
  const mine=O.flip(placed)
  assert.notEqual(mine.options.stairA+mine.options.stairB,placed.options.stairA+placed.options.stairB)
  const way=O.followMap([mine],after,id=>after.filter(s=>s.assetId===id),before)
  assert.deepEqual(way.objects,[mine],widthMm+' '+lift)
  assert.equal(way.edited.length,0)
  // Its own street is another matter.
  const own=[{...before[0],widthMm:16200},before[1],mouth],fitted=O.followMap([mine],own,id=>own.filter(s=>s.assetId===id),before).objects[0]
  assert.equal(fitted.options.roadWidthMm,16200)
  assert.ok(!O.issue(fitted,[],own))
 }
}
console.log('PASS · footbridge over a street of a map: angle, straight piece, sidewalk, houses and edits of the street')
