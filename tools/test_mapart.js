// node tools/test_mapart.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
for(const file of ['catalog','inks','buildings','daylight','striping','roadjoins','mapclearance','mapjoins','mapmarkings',
 'lots','mappresets','mapart','haebangchon','mapdata','maplayout','mapshapes'])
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
assert.equal(height(villa),9000)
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
  assert.equal(part.code,['road.straight','road.straight','building.villa','building.house'][i])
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
 // The rectangular grid would strand an L-shaped upper storey on just
 // one column. All column feet must lie within the surveyed footprint, clear of the recess.
 const columns=[...list[2].html.matchAll(/<path d="M([^"]+)Z"[^>]+data-part="column"/g)]
 assert.ok(columns.length>=4)
 assert.match(list[2].html,/data-part="lobby"/)
 assert.match(list[2].html,/data-part="roof-core"/)
 const footprint=villa.points.map(q=>camera(view,q))
 for(const [,d] of columns){
  const [x,y,u,v]=d.split(' ').map(Number)
  for(const [a,b] of [[x,y],[u,v]]){
   let inside=false
   for(const [k,[l,t]] of footprint.entries()){
    const [r,h]=footprint[(k+1)%footprint.length]
    if((t>b)!==(h>b)&&a<l+(r-l)*(b-t)/(h-t))inside=!inside
   }
   assert.ok(inside)
  }
 }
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
assert.match(shop.html,/data-part="roof-core"/)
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
// A rotated rectangular lot, with the street on its local +Y side.
// Each visible elevation must use the actual catalogue fittings. The
// front canopy and balcony appear only when looking towards the entrance.
const lot=[[0,0],[14400,3600],[12000,13200],[-2400,9600]]
const route={kind:'road',points:[[-6000,16500],[16000,22000]],widthMm:7200}
const original=AtlasInks.preset('original')
for(const [type,asset,front,detail] of [
 ['villa','piloti','baluster','column'],['retail','retail','awning','storefront'],
 ['office','office','canopy','curtain-wall'],['officetel','officetel','door','louver'],
 ['apartment','apartment','balcony','stair-window'],['house','house','canopy','transom']
]){
 const shape={kind:'building',style:type,floors:4,points:lot}
 const z=asset==='house'?11800:AtlasBuildings.height({buildingType:asset,floors:4})
 assert.equal(height(shape),z)
 for(const view of [45,135,225,315]){
  const [part]=parts([shape,route],view,original.style,original.ink)
  const {html}=part
  assert.equal(part.options.heightMm,z)
  assert.ok(html.includes('data-building="'+asset+'"'))
  assert.ok(html.includes('data-part="'+detail+'"')||type==='apartment'&&html.includes('data-part="service"'))
  assert.equal(html.includes('data-part="'+front+'"'),view===45||view===315)
  assert.doesNotMatch(html,/undefined|NaN|Infinity|<script/)
  assert.doesNotMatch(AtlasDaylight.bake(html,null),/var\(/)
  if(asset!=='house'){
   for(const name of ['terrace','parapet','roof-core','fan'])
    assert.ok(html.includes('data-part="'+name+'"'))
   const cap='M'+lot.map(q=>camera(view,q,z).join(' ')).join(' ')+'Z'
   assert.ok(html.includes('d="'+cap+'"'))
  }else{
   assert.match(html,/data-part="attic-window"/)
   assert.match(html,/data-part="seam"/)
  }
 }
}
const local={fill:'#abcdef',outerStroke:'#321abc',innerStroke:'#f03214',outerWidth:69,innerWidth:55}
const office={kind:'building',style:'office',floors:3,points:lot,ink:local}
const localRoad={...route,ink:{...local,fill:'#345678'},centerLine:false,edgeLines:'right'}
for(const mode of ['mono','diagram','original']){
 const scene=AtlasInks.preset(mode)
 const [building,street]=parts([office,localRoad],45,scene.style,scene.ink)
 assert.match(building.html,/fill="#abcdef"/)
 assert.match(building.html,/stroke="#321abc" stroke-width="69"/)
 assert.match(building.html,/stroke="#f03214" stroke-width="55"/)
 assert.doesNotMatch(building.html,/#345678/)
 assert.match(street.html,/stroke="#345678" stroke-width="7200"/)
 assert.match(street.html,/stroke="#321abc" stroke-width="7338"/)
 assert.match(street.html,/stroke="#f03214"/)
 assert.doesNotMatch(street.html,/edge-left|center-line|lane-divider/)
 assert.match(street.html,/edge-right/)
}
const isolated={...office,ink:{...local}}
const prior=parts([isolated],45,style,ink)[0].html
isolated.ink.fill='#031425'
const recolored=parts([isolated],45,style,ink)[0].html
assert.notEqual(prior,recolored)
assert.match(recolored,/#031425/)
assert.doesNotMatch(recolored,/#abcdef/)
const narrow={...roads[0],ink:{fill:'#aa1100',outerWidth:0}}
const broad={...roads[1],ink:{fill:'#449911',outerStroke:'#98231a',outerWidth:87}}
const [first,second]=parts([narrow,broad],45,style,ink)
assert.match(first.html,/fill="#aa1100" data-map-return=/)
assert.match(first.html,/fill="#449911" data-map-return=/)
assert.match(first.html,/stroke="#98231a" stroke-width="7374"/)
assert.doesNotMatch(first.html,/<path pointer-events="none"[^>]*stroke-width="4600"/)
assert.match(second.html,/stroke="#449911" stroke-width="90" pointer-events="none" data-map-mark="edge-curve"/)
assert.doesNotMatch(parts([{...office,ink:{fill:'" onload="bad',innerStroke:'<script>'}}],45,style,ink)[0].html,/onload|<script/)
console.log('PASS · surveyed outlines, catalogue elevations, oblique roads, individual ink, four views and lighting export')
