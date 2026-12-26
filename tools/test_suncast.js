// node tools/test_suncast.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['sizes','mountains','catalog','avenue','buildings','lots','mounts','suncast','striping','roadjoins',
 'mapclearance','mapjoins','mapmarkings','mappresets','mapart'])require('../app/'+name)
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
 assert.deepEqual(draw([{...head,ground:5}],view,u,v).box,expected(head,view,u,v,[{x:0,y:0,w:444,d:325}],880,2920))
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

// An offset, tilted L has a large recess that a bounding-box shadow would
// cover. The same vertices may have either winding after a manual edit.
const world=([x,y])=>[16000+x-y*.25,-5300+y+x*.25]
const ring=[[0,0],[20000,0],[20000,5000],[5000,5000],[5000,20000],[0,20000]].map(world)
function casts(html,[x,y]){
 for(const [,path] of html.matchAll(/M([ 0-9-]+)Z/g)){
  const coords=path.split(' ').map(Number)
  let inside=false
  for(let i=0,j=coords.length-2;i<coords.length;j=i,i+=2){
   const a=coords[i],b=coords[i+1],c=coords[j],d=coords[j+1]
   if((b>y)!==(d>y)&&x<a+(c-a)*(y-b)/(d-b))inside=!inside
  }
  if(inside)return true
 }
 return false
}
for(const view of views)for(const points of [ring,ring.slice().reverse()]){
 const shape={kind:'building',points,style:'villa',floors:1}
 const [house,road]=AtlasMapArt.parts([shape,{kind:'road',points:ring.slice(0,2),widthMm:4200}],view)
 assert.deepEqual(draw([{...road,ground:5}],view,1,1),empty)
 function project(p){
  const [a,b]=Recipes.rot(p,view-45)
  return [Math.round((a-b)*.8660254),Math.round((a+b)/2)]
 }
 for(const [dx,dy] of sun){
  const result=draw([road,house],view,dx,dy)
  validate(result)
  const h=AtlasMapArt.height(shape)
  const roof=points.map(([x,y])=>[x+h*dx,y+h*dy])
  assert.deepEqual(result.box,extent(points.concat(roof).map(project)))
  assert.ok(casts(result.html,project(world([2000,12000]))))
  assert.ok(!casts(result.html,project(world([14000,14000]))))
  if(!dx&&!dy)assert.equal((result.html.match(/M/g)||[]).length,1)
 }
 // For a long shadow, a location between the base and projected roof
 // must still be covered by a swept wall.
 const long=draw([house],view,3,0)
 validate(long)
 assert.ok(casts(long.html,project(world([7500,12000]))))
}
console.log('PASS · sun projections, bounds and winding, 4 views, map footprints, complex blocks, mounting, trees and child scales')
