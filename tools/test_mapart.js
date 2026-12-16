// node tools/test_mapart.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
for(const file of ['catalog','inks','daylight','striping','roadjoins','mapclearance','mapjoins','mapmarkings',
 'mapart','haebangchon','mapdata','maplayout','mapshapes'])
 require('../app/'+file)
const {parts,height}=AtlasMapArt
const roads=[
 {kind:'road',points:[[-7000,11500],[0,10300],[27000,9600]],widthMm:4600},
 {kind:'road',points:[[0,10300],[-4500,21700]],widthMm:7200}
]
const villa={kind:'building',style:'villa',floors:3,
 points:[[0,0],[9600,-1200],[11200,2300],[5200,3500],[6300,7300],[1400,8200]]}
const house={kind:'building',style:'house',floors:2,
 points:[[14800,0],[25000,700],[24500,6600],[14300,5900]]}
const shapes=AtlasMapShapes.read([...roads,villa,house])
const before=structuredClone(shapes)
const {style,ink}=AtlasInks.preset('diagram')
assert.equal(height(villa),9300)
assert.equal(height({...villa,style:'retail',floors:2}),7500)
assert.equal(height(roads[0]),0)
const camera=(view,[x,y],z=0)=>{
 const [u,v]=[[x,y],[-y,x],[-x,-y],[y,-x]][(view-45)/90]
 return [Math.round((u-v)*.8660254),Math.round((u+v)*.5-z)]
}
for(const view of [45,135,225,315]){
 const list=parts(shapes,view,style,ink)
 assert.equal(list.length,shapes.length)
 for(const [i,part] of list.entries()){
  const shape=shapes[i],road=shape.kind==='road'
  assert.equal(part.mapIndex,i)
  assert.equal(part.owner,null)
  assert.equal(part.code,'map.'+shape.kind)
  assert.equal(part.instanceId,'mapshape/'+i)
  assert.equal(part.ground,road?0:5)
  assert.equal(part.trans,'translate(0 0)')
  assert.ok(part.box.every(Number.isFinite)&&Number.isFinite(part.depth))
  assert.doesNotMatch(part.html,/NaN|Infinity|undefined|<script|href=/)
  const [l,t,w,h]=part.box
  for(const point of shape.points){
   for(const z of [0,height(shape)]){
    const [x,y]=camera(view,point,z)
    assert.ok(l<=x&&x<=l+w&&t<=y&&y<=t+h)
   }
  }
  if(road){
   const [ax,ay,bx,by]=part.html.match(/matrix\(([^)]+)\)/)[1].split(' ').map(Number)
   for(const [x,y] of shape.points){
    assert.deepEqual([Math.round(ax*x+bx*y),Math.round(ay*x+by*y)],camera(view,[x,y]))
   }
   assert.ok(part.html.includes('data-ground="asphalt" stroke="'+style.roadFill+'" stroke-width="'+shape.widthMm+'"'))
  }else{
   assert.match(part.html,/data-room=/)
   assert.ok((part.html.match(/data-part="entry"/g)||[]).length<=1)
   assert.doesNotMatch(AtlasDaylight.bake(part.html,null),/var\(/)
  }
 }
 // Paint both non-interactive outlines before either road, even when
 // the joined polylines have different widths.
 assert.equal(list[0].html.match(/<path pointer-events="none"/g).length,2)
 assert.match(list[0].html,/data-map-return=/)
 assert.doesNotMatch(list[1].html,/<path pointer-events="none"/)
 assert.match(list[1].html,/data-ground="asphalt"[^>]*stroke-linecap="butt"/)
 assert.match(list[1].html,/<circle cx="-4500" cy="21700" r="3600"/)
 assert.match(list[1].html,/data-map-mark="center-line"/)
 assert.doesNotMatch(list[1].html,/stroke-dasharray=/)
 assert.ok(list[0].depth<list[1].depth)
 // All six corners of the L-shaped plan must survive on the roof.
 const cap='M'+villa.points.map(q=>camera(view,q,height(villa)).join(' ')).join(' ')+'Z'
 assert.ok(list[2].html.includes('d="'+cap+'"'))
 const reverse={...villa,points:[...villa.points].reverse()}
 const [flipped]=parts([reverse],view,style,ink)
 assert.deepEqual(flipped.box,list[2].box)
 assert.match(flipped.html,/data-room=/)
 assert.equal(list[3].html.match(/data-part="roof"/g).length,2)
}
assert.deepEqual(shapes,before)
const retail={...house,style:'retail'}
const [shop]=parts([retail],45,style,ink)
assert.match(shop.html,/data-part="storefront"/)
assert.match(shop.html,/data-part="stairwell"/)
const [blank]=parts([retail],45,style,{...ink,innerWidth:0,outerWidth:0})
assert.doesNotMatch(blank.html,/ stroke=/)
retail.floors=5
assert.notEqual(parts([retail],45,style,ink)[0].html,shop.html)
const [safe]=parts([retail],45,{...style,buildingFill:'" onload="alert(1)'})
assert.doesNotMatch(safe.html,/onload/)
const dense={...house,style:'apartment',floors:24,points:[[-1e7,1e7],[1e7,1e7],[1e7,-1e7],[-1e7,-1e7]]}
assert.ok(parts([dense],45,style,ink)[0].html.length<200000)
const data=AtlasMapData.sample()
const crop=AtlasMapShapes.convert(data,{x:160,y:100,w:145,h:130})
for(const {html} of parts(crop.shapes,315,style,ink))assert.doesNotMatch(html,/NaN|Infinity|undefined/)
console.log('PASS · oblique roads and junctions, concave roofs, facades, four views, palette and lighting export')
