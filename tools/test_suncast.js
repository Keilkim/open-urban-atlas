// node tools/test_suncast.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','avenue','buildings','lots','mounts','suncast'])require('../app/'+name)
const {draw}=AtlasSunCast
const views=[45,135,225,315],sun=[[0,0],[1,0],[0,-1],[-1.35,-.8],[.55,1.26]]
const unit=(code,rotation=0,options={})=>({...Recipes.create('id',code,1615,-2600,rotation,150,options),ground:5})
const empty={html:'',box:null}
assert.deepEqual(draw([],45,1,1),empty)
assert.deepEqual(draw([{ground:3}, {...unit('landscape.tree'),mesh:true}],45,-1,1),empty)
assert.deepEqual(draw([unit('people.walking')],45,NaN,0),empty)
const extent=pts=>{
 const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1])
 return [Math.min(...xs),Math.min(...ys),Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)]
}
// Reference projection enumerates all eight 3D box vertices in world space,
// independent of the swept six-corner silhouette in the drawing code.
function expected(p,view,u,v,blocks,h,lift=0){
 const pts=[]
 for(const b of blocks)for(const i of [-.5,.5])for(const j of [-.5,.5])for(const z of [lift,h+lift]){
  const [x,y]=Recipes.rot([b.x+i*b.w,b.y+j*b.d],p.rotation)
  const [a,b2]=Recipes.rot([x+p.position[0]+z*u,y+p.position[1]+z*v],view-45)
  pts.push([Math.round((a-b2)*.8660254),Math.round((a+b2)/2-p.position[2]+lift)])
 }
 return extent(pts)
}
function validate(result){
 const {html,box}=result,points=[]
 assert.match(html,/^<path d="(?:M[ 0-9-]+Z)+"\/>$/)
 for(const [,path] of html.matchAll(/M([ 0-9-]+)Z/g)){
  const xy=path.split(' ').map(Number)
  let winding=0
  for(let i=0;i<xy.length;i+=2){
   points.push([xy[i],xy[i+1]])
   winding+=xy[i]*xy[(i+3)%xy.length]-xy[i+1]*xy[(i+2)%xy.length]
  }
  assert.ok(winding>=0,'Mixed winding cancels intersections in SVG')
 }
 assert.deepEqual(box,extent(points))
}
for(const view of views)for(const rot of [0,90,180,270])for(const [u,v] of sun){
 const building=unit('building.apartment',rot,AtlasLots.preset('complex',{floors:16,widthMm:99000,depthMm:49000}))
 const blocks=AtlasBuildings.blocks(building.options)
 const site=draw([building],view,u,v)
 assert.equal((site.html.match(/M/g)||[]).length,blocks.length)
 assert.deepEqual(site.box,expected(building,view,u,v,blocks,AtlasBuildings.height(building.options)))
 const custom=unit('drawing.local',rot,{widthMm:1050,depthMm:1900,heightMm:4225,liftMm:245})
 custom.position[2]+=245
 assert.deepEqual(draw([custom],view,u,v).box,expected(custom,view,u,v,[{x:0,y:0,w:1050,d:1900}],4225,245))
 const head=Recipes.expand(unit('traffic_control.signal.assembly',rot)).parts.find(p=>p.code.endsWith('.head'))
 assert.deepEqual(draw([{...head,ground:5}],view,u,v).box,expected(head,view,u,v,[{x:0,y:0,w:444,d:475}],880,2920))
 const pole=unit('traffic_control.signal.pole',rot)
 const fitted={...head,owner:'extra',instanceId:'extra',ground:5,options:{mount:{id:pole.instanceId}}}
 assert.deepEqual(draw([pole,fitted],view,u,v),draw([pole,{...head,ground:5}],view,u,v))
 const parts=Object.entries(ATLAS.items).filter(([,m])=>m.design?.dimensions?.[2]>200).map(([c])=>unit(c,rot))
 validate(draw(parts,view,u,v))
}
const tree=unit('landscape.tree')
const a=unit('utility.pole'),b={...a,instanceId:'far',position:[21615,0,350]}
const span=unit('utility.wire',0,{mount:{id:a.instanceId,end:b.instanceId}})
for(const view of views){
 const line=draw([span,{...a,ground:0},{...b,ground:0}],view,.6,-.4)
 validate(line)
 assert.ok(line.box[2]>14000 && line.box[3]>7500)
}
const size=(p,i=2)=>draw([p],45,1,.5,()=>i).box[2]
assert.ok(size(tree,0)<size(tree,3))
assert.ok(Math.abs(size({...tree,options:{heightMm:9412}})-size(tree)*2)<=2)
assert.ok(size(unit('people.walking',0,{size:.68}))<size(unit('people.walking')))
assert.notEqual(size(unit('street_furniture.streetlight')),size(unit('street_furniture.streetlight',180)))
console.log('PASS · sun projections, bounds and winding, 4 views, complex blocks, mounting, trees and child scales')
