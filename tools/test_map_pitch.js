// node tools/test_map_pitch.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','bearing','inks','buildings','striping','ground','constraints','slabs','junction',
 'roadjoins','mapclearance','mapjoins','mapmarkings','mapcrossing','mapzebra','mapfittings','mapshapes',
 'mapwalkart','maplayout','mapedits','mappresets','mapart','mapsites','terrain','suncast','avenue','extrude','daylight'])
 require('../app/'+name)
const T=AtlasTerrain,B=AtlasBearing,iso=.8660254,bounds=[-30000,-20000,30000,20000]
const near=(a,b,eps=.01)=>assert.ok(Math.abs(a-b)<eps,[a,b])
const slope=T.slope(bounds,30,80),steep=T.slope(bounds,60,225)
const hill=T.parse('[[10,12,15],[11,15,16],[12,11,10]]',bounds)
const walk={walkWidthMm:3000,walkHeightMm:150}
const road={kind:'road',widthMm:7200,points:[[0,0],[20820,27760]],walks:{left:walk,right:walk},
 crossings:[{at:.5,widthMm:3000,assembly:true,signals:true},{at:.8,widthMm:3000}]}
const building={kind:'building',style:'house',floors:2,points:[[-14000,6000],[-4000,6000],[-4000,14000],[-14000,14000]]}
const site={kind:'site',axisDeg:0,walkHeightMm:100,points:[[4000,-6000],[14000,-6000],[14000,-14000],[4000,-14000]]}
const shapes=[road,building,site],{style,ink}=AtlasInks.preset('diagram')
const render=(view,t)=>AtlasMapArt.parts(shapes,view,style,ink,()=> 'fixture',null,t)
const lamp={widthMm:6300,depthMm:2200,heightMm:3780,lights:[[.5,.5]]}
function checkGround(t,view){
 const [x,y,z]=[11000,-5500,150],[u,v]=T.project(t,[x,y,z],view)
 const dx=u/(2*iso),dy=(v+z*B.h)/B.g
 const ray=B.rot([dy+dx,dy-dx,z],45-view)
 T.unproject(t,ray,view).forEach((n,i)=>near(n,[x,y,z][i]))
 const start=T.project(t,[x,y+900,z],view),end=T.project(t,[x,y+3900,z],view)
 const item={position:[x,y,z],options:{}},axis={direction:[0,1],axis:1,length:1800}
 near(T.gripTravel(t,view,item,axis,1,end[0]-start[0],end[1]-start[1]),3000)
 if(t?.percent){
  const [a,b,c,d]=T.groundMatrix(t,[x,y],view)
  const [i,j]=T.project(null,[1700,600],view),[m,n]=T.project(t,[x+1700,y+600,z],view)
  near(a*i+c*j,m-u);near(b*i+d*j,n-v)
 }
}
function checkCrossing(html,view){
 // The crossing cancels its parent road's camera matrix. Its upright signal
 // heads remain 2920 mm above their own pole bases, even on a slope.
 const matrix=html.match(/data-map-crossing="0"[^>]*matrix\(([^)]+)\)/)[1]
 const [a,b,c,d]=matrix.split(' ').map(Number)
 const [sx,sy]=B.camera(view)
 near(iso*(sy*a-sx*b),1);near(.5*B.g*(sx*a+sy*b),0)
 near(iso*(sy*c-sx*d),0);near(.5*B.g*(sx*c+sy*d),1)
 const anchors=[...html.matchAll(/data-code="traffic_control\.signal\.(?:pole|head)"[^>]*translate\(([-\d.]+) ([-\d.]+)\)/g)]
 assert.equal(anchors.length,4)
 const [u,v]=T.project(null,[Recipes.signalReach*.6,Recipes.signalReach*.8],view)
 for(const i of [0,2]){
  const [,x,y]=anchors[i],[,p,q]=anchors[i+1]
  near(Math.abs(p-x),Math.abs(u),.02);near(Math.abs(q-y+2920*B.h),Math.abs(v),.02)
 }
}
for(const view of [0,37.35,90,225,318.55]){
 const original=render(view,slope),bed=T.part(slope,view)
 for(const pitch of [15,50,80,B.isoPitch]){
  B.setPitch(pitch)
  for(const t of pitch<B.isoPitch?[null]:[null,slope,steep,hill])checkGround(t,view)
  const source=AtlasDaylight.drawingLights(lamp,view)[0].source
  const light=T.project(null,[0,1100,1890],view)
  source.forEach((n,i)=>near(n,light[i]))
  const t=pitch<B.isoPitch?null:slope
  const parts=render(view,t),shadow=AtlasSunCast.draw(parts,view,.5,.2,()=>0,t)
  assert.ok(parts.concat(shadow).every(p=>p.box.every(Number.isFinite)&&!/NaN|Infinity|undefined/.test(p.html)))
  checkCrossing(parts[0].html,view)
  assert.ok(parts[0].html.includes('data-map-crossing="1"'))
  if(!t)continue
  const walkPath=s=>s.html.match(/<g data-map-walk="left"[\s\S]*?<\/g>/)[0]
  assert.equal(T.part(slope,view).html!==bed.html,B.tilted)
  assert.equal(walkPath(parts[0])!==walkPath(original[0]),B.tilted)
  parts.forEach((p,i)=>assert.equal(p.html!==original[i].html,B.tilted))
  assert.ok(parts[1].html.includes('data-foundation='))
  const [x,y]=T.project(t,[3600,0],view)
  assert.ok(AtlasMapArt.roadGuide(road,t,view).startsWith('M'+Math.round(x)+' '+Math.round(y)))
 }
}
console.log('PASS · pitched map terrain, drags, crossings, buildings, lighting and camera caches')
