// node tools/test_mapwalkfit.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','kits','avenue','inks','striping','contacts','roadjoins','sidecorners',
 'lots','forecourt','access','ground','constraints','cornercuts','frontage','modulerow','extrude',
 'facility','daylight','buildings','mounts','scene','haebangchon','mapdata','maplayout',
 'mapshapes','mapclearance','mapjoins','mapedits','mapassets','mappresets','mapzebra','mapfittings','mapwalkfit',
 'mapcontacts','mapwalkart','mapmarkings','mapblocks','mapsites','maporient','mapart'])require('../app/'+name)
const B=AtlasMapBlocks,W=AtlasMapWalkFit,value={walkWidthMm:3000,walkHeightMm:150}
const turned=(x,y,degrees=0)=>{
 const t=degrees*Math.PI/180
 return [Math.round(x*Math.cos(t)-y*Math.sin(t))+0,Math.round(x*Math.sin(t)+y*Math.cos(t))+0]
}
const road=(points,widthMm=6000)=>({kind:'road',points,widthMm})
const house=(l,t,r,b,degrees=0)=>({kind:'building',floors:2,style:'house',points:[[l,t],[r,t],[r,b],[l,b]].map(p=>turned(...p,degrees))})
const close=(a,b,by=1)=>assert.ok(Math.abs(a-b)<=by,a+' is not '+b)
// Every piece of paving in a plan, checked against every house in it.
function clear(shapes){
 const hit=AtlasMapClearance.prepare(shapes)
 for(const [i,s] of shapes.entries())for(const side of ['left','right'])if(s.walks?.[side])
  for(const ring of AtlasMapWalkArt.footprints(shapes,i,side,s.walks[side]))assert.equal(hit(ring),false,i+side)
}

// One street of 60 m, turned by any angle. What stands behind the walk is no
// matter. A house at the kerb gets a gap, with a little room at both ends.
for(const degrees of [0,17,90,213]){
 const street=road([turned(0,0,degrees),turned(60000,0,degrees)])
 const at=(...houses)=>[street,...houses.map(h=>house(...h,degrees))]
 const fit=(shapes,options)=>W.fit(shapes,0,'right',value,options)
 assert.deepEqual(fit(at([0,6000,60000,15000])),{walk:value,blocked:0})
 const {walk,blocked}=fit(at([20000,3500,30000,12000]))
 assert.equal(blocked,1)
 assert.equal(walk.walkWidthMm,3000)
 assert.equal(walk.gaps.length,1)
 close(walk.gaps[0][0]*60000,19800,3)
 close(walk.gaps[0][1]*60000,30200,3)
 // The other side has nothing in its way.
 assert.deepEqual(W.fit(at([20000,3500,30000,12000]),0,'left',value),{walk:value,blocked:0})
 // Houses all along leave room for a narrower walk, unless the width is given.
 const row=at([0,5305,60000,15000])
 assert.deepEqual(fit(row),{walk:{...value,walkWidthMm:2300},blocked:0})
 assert.deepEqual(fit(row,{exact:true}),{walk:null,blocked:1})
 // At the kerb there is no room at all.
 assert.deepEqual(fit(at([0,3400,60000,15000])),{walk:null,blocked:1})
 // A short stretch between two houses is no sidewalk.
 const pair=fit(at([10000,3300,20000,12000],[22000,3300,30000,12000])).walk
 assert.equal(pair.gaps.length,1)
 clear(AtlasMapEdits.modify(row,0,AtlasMapFittings.change(row[0],'right',fit(row).walk)))
}

// Around a block the corners stay clear as well, and what is asked twice adds
// nothing. A house taken away lets the brush close the gap.
const ring=(w,h,degrees=0)=>{
 const p=[[-w,-h],[w,-h],[w,h],[-w,h]].map(q=>turned(...q,degrees))
 return p.map((a,i)=>road([a,p[(i+1)%4]]))
}
for(const degrees of [0,22]){
 const plan=AtlasMapShapes.read([...ring(27000,22000,degrees),
  house(-23500,-18500,-15000,-10000,degrees),house(5000,-18000,14000,-11000,degrees),house(19000,2000,30000-7000,9000,degrees)])
 const site=B.face(plan,[0,0]),first=B.perimeter(plan,site,value)
 assert.equal(first.added,4)
 assert.ok(first.blocked>=2)
 clear(first.shapes)
 assert.ok(first.banks.every(b=>b.fresh))
 const again=B.perimeter(first.shapes,site,value)
 assert.equal(again.shapes,first.shapes)
 assert.ok(!again.banks.some(b=>b.fresh))
 const gone=first.shapes.filter(s=>s.kind!=='building'),filled=B.perimeter(gone,B.face(gone,[0,0]),value)
 assert.equal(filled.added,0)
 assert.ok(filled.filled>=2)
 assert.ok(filled.shapes.every(s=>!s.walks?.right?.gaps))
 // The file keeps the gaps.
 const doc=AtlasMapPresets.save(AtlasScene.decode({...ATLAS.scene,objects:[],mapShapes:first.shapes}))
 assert.deepEqual(AtlasScene.decode(doc).mapShapes.map(s=>s.walks),AtlasMapPresets.identify(first.shapes,[]).map(s=>s.walks))
}

// A walk from the palette of houses, given as outlines, counts just as much.
{
 const plan=[road([[0,0],[60000,0]])],solids=[[[20000,3500],[30000,3500],[30000,9000],[20000,9000]]]
 assert.equal(W.fit(plan,0,'right',value,{solids}).walk.gaps.length,1)
 const {shapes}=B.pave(plan,[B.whole(plan,0,'right')],value,{solids})
 assert.equal(shapes[0].walks.right.gaps.length,1)
}

// The hand: a press means the nearest kerb, a stroke the sides it ran along,
// also from well inside the block and with a tremble.
{
 const plan=AtlasMapShapes.read(ring(27000,22000,22)),at=(x,y)=>turned(x,y,22)
 const brush=(round,from)=>B.brush(plan,at(...from),{reach:12000,px:70,round})
 const sides=state=>B.wanted(state).map(w=>w.source).sort()
 assert.deepEqual(sides(brush(true,[0,0])),[0,1,2,3])
 assert.deepEqual(sides(brush(false,[0,0])),[])
 assert.deepEqual(sides(brush(false,[3000,-13000])),[0])
 // On the asphalt the half under the hand counts.
 assert.deepEqual(B.wanted(brush(false,[3000,-21000])).map(w=>w.part.key),['right'])
 assert.deepEqual(B.wanted(brush(false,[3000,-23000])).map(w=>w.part.key),['left'])
 const stroke=(round,...points)=>{
  const state=brush(round,points[0])
  for(const [i,[x,y]] of points.entries())if(i)for(let k=1;k<=20;k++){
   const [u,v]=points[i-1]
   B.extend(state,at(u+(x-u)*k/20+(k%2?150:-150),y===v?y+(k%3)*300:v+(y-v)*k/20))
  }
  return sides(state)
 }
 for(const round of [true,false]){
  assert.deepEqual(stroke(round,[-20000,-15000],[18000,-15000]),[0])
  assert.deepEqual(stroke(round,[-20000,-16000],[21000,-16000],[21000,15000]),[0,1])
  // Backwards and beyond the corner.
  assert.deepEqual(stroke(round,[26000,-17000],[-26000,-17000]),[0])
 }
 // A hand that hardly moves still means a press.
 const still=brush(true,[0,0])
 for(let i=0;i<30;i++)B.extend(still,at(i%2*200,i%3*200))
 assert.deepEqual(sides(still),[0,1,2,3])
}

// Edits of a street keep its gaps where the houses are.
{
 const plan=AtlasMapShapes.read([road([[0,0],[60000,0]]),house(20000,3500,30000,12000)])
 const {shapes}=B.pave(plan,[B.whole(plan,0,'right')],value)
 const span=(shapes,i=0)=>shapes[i].walks.right.gaps[0].map(t=>t*AtlasMapEdits.frame(shapes[i]).lengthMm)
 close(span(shapes)[0],19800,3)
 // A pulled end: the gap keeps its distance from the end that stays.
 const longer=AtlasMapEdits.modify(shapes,0,{type:'end',side:1,keep:1,point:[90000,0]})
 close(span(longer)[0],19800,3)
 const shorter=AtlasMapEdits.modify(shapes,0,{type:'end',side:-1,keep:1,point:[10000,0]})
 close(span(shorter)[0],9800,3)
 // A wider street, and a bent one, are measured anew.
 for(const edit of [{type:'resize',widthMm:6600},{type:'vertex',vertex:1,dx:0,dy:-4000}]){
  const next=AtlasMapEdits.modify(shapes,0,edit)
  const {shapes:kept}=W.renew(shapes,next)
  assert.equal(kept[0].walks.right.walkWidthMm,3000)
  clear(kept)
 }
 // A walk that was clear gets a gap when its street moves to a house.
 const far=AtlasMapShapes.read([road([[0,-9000],[60000,-9000]]),house(20000,3500,30000,12000)])
 const whole=B.pave(far,[B.whole(far,0,'right')],value).shapes
 assert.ok(!whole[0].walks.right.gaps)
 const moved=W.renew(whole,AtlasMapEdits.modify(whole,0,{type:'move',dx:0,dy:9000}))
 assert.equal(moved.blocked,1)
 clear(moved.shapes)
 // One that ran into a house before is the owner's own business.
 const old=[{...plan[0],walks:{right:value}},plan[1]]
 assert.equal(W.renew(old,AtlasMapEdits.modify(old,0,{type:'move',dx:500,dy:0})).shapes[0].walks.right.gaps,undefined)
 // A walk that is there needs no cut of its street. A new one on the other side
 // cuts it at the corners of the block, and the pieces share out the gaps.
 const streets=[road([[-60000,0],[60000,0]]),road([[-20000,0],[-20000,30000],[20000,30000],[20000,0]])]
 const both=AtlasMapShapes.read([...streets,house(-50000,-12000,-40000,-3500),house(-5000,-12000,5000,-3500)])
 const outside=B.pave(both,[B.whole(both,0,'left')],value).shapes
 assert.equal(outside[0].walks.left.gaps.length,2)
 const inside=B.perimeter(outside,B.face(outside,[0,15000]),value)
 clear(inside.shapes)
 const pieces=inside.shapes.filter(s=>s.walks?.left&&!s.points[0][1]&&!s.points.at(-1)[1]).map(s=>[s.points[0][0],s.walks.left.gaps?.map(g=>g.map(t=>
  Math.round(s.points[0][0]+t*AtlasMapEdits.frame(s).lengthMm)))]).sort((a,b)=>a[0]-b[0])
 assert.deepEqual(pieces,[[-60000,[[-50200,-39800]]],[-20000,[[-5200,5200]]],[20000,undefined]])
 const again=B.perimeter(inside.shapes,B.face(inside.shapes,[0,15000]),value)
 assert.equal(again.shapes,inside.shapes)
}
console.log('PASS · sidewalks between houses: gaps, widths, corners, strokes, files and later edits')
