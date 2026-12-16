// node tools/test_mapbuildings.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const name of ['bearing','catalog','mapmodels','avenue','inks','lots','buildings','forecourt','access',
 'striping','contacts','ground','constraints','mounts','extrude','suncast','daylight'])require('../app/'+name)
const scene=AtlasInks.preset('diagram'),code='building.office',ink=AtlasInks.effective(scene,code)
const B=AtlasBuildings,M=AtlasMounts
const close=(a,b,tolerance=.001)=>a.forEach((value,i)=>assert.ok(Math.abs(value-b[i])<=tolerance,[a,b].join(' != ')))
function turn([x,y],degrees){
 const t=degrees*Math.PI/180
 return [x*Math.cos(t)-y*Math.sin(t),x*Math.sin(t)+y*Math.cos(t)]
}
function project(x,y,z,angle){
 const [u,v]=turn([x,y],angle-45)
 return [(u-v)*Math.sqrt(3)/2,(u+v)/2-z]
}
const drawing={widthMm:6300,depthMm:2200,heightMm:3780,profile:[[0,0],[1,0],[1,1],[0,1]],lights:[[.5,.5]]}
const complex=AtlasLots.preset('complex')
complex.compound=B.courtyard(complex).plan
complex.compound.fixtures=[{x:4500,y:9800,rotation:90,code:'street_furniture.bench'}]
for(const view of [45,135,225,315])for(const mapAngleDeg of [-45,-22.63,8.75,44.99,45]){
 const o={...AtlasLots.preset('office',{frontage:'garage'}),mapAngleDeg}
 const h=R.create('tower',code,2400,-3200,270,150,o)
 const rotation=h.rotation+mapAngleDeg,angle=AtlasBearing.normal(view+rotation)
 const world=(x,y)=>turn([x,y],rotation).map((v,i)=>v+h.position[i])
 const {widthMm:w,depthMm:d,frontDepthMm:L}=o
 const building=B.draw(h,angle,scene.style,ink)
 const court=AtlasForecourt.draw(h,angle,scene.style,ink)
 assert.doesNotMatch(building.html+court.html,/NaN|Infinity|undefined/)
 const slab=court.html.match(/data-part="private-slab" d="M([^Z]+)Z"/)[1].split(' ').map(Number)
 const expected=[[-w/2,d/2],[w/2,d/2],[w/2,d/2+L],[-w/2,d/2+L]].flatMap(([x,y])=>project(x,y,0,angle))
 close(slab,expected,.501)
 assert.ok([0,2].some(i=>building.html.includes(expected.slice(i,i+2).map(Math.round).join(' '))))
 assert.equal(AtlasGround.support(h,world(0,d/2+1700)).z,h.position[2]+AtlasForecourt.level(o,0,1700))
 assert.equal(AtlasGround.support(h,world(w/2+1,d/2+1700)),undefined)
 // Cast an independent ray from the middle of the visible wall down to grade.
 const [u,v]=turn([1,1],45-angle),side=Math.abs(u)>Math.abs(v)
 const [x,y]=side?[Math.sign(u)*w/2,0]:[0,Math.sign(v)*d/2]
 const sign='signage.address',pick=[...world(x-3200*u,y-3200*v),h.position[2]]
 const mount=M.contact(sign,h,pick,view,[h])
 assert.equal(mount.face,side?(u>0?270:90):(v>0?0:180))
 close([mount.z,mount.x],[3200,0])
 const options={mount},part=M.pose(sign,mount,h,null,options)
 const depth=ATLAS.items[sign].design.dimensions[1]
 close(part.position.slice(0,2),world(x+Math.sign(x)*depth/2,y+Math.sign(y)*depth/2))
 assert.equal(options.mapAngleDeg,mapAngleDeg)
 const objects=[h,{...part,instanceId:'sign',code:sign,options}]
 h.options={...o,mapAngleDeg:0}
 M.follow(objects,true)
 assert.equal(objects[1].options.mapAngleDeg,undefined)
 close(objects[1].position.slice(0,2),turn(part.position.map((v,i)=>v-h.position[i]),-mapAngleDeg).map((v,i)=>v+h.position[i]))
 // Shadow bounds must match the eight projected corners of the actual block.
 const sun=AtlasSunCast.draw([{...h,options:o,ground:5}],view,.8,-.35)
 const corners=[]
 for(const a of [-w/2,w/2])for(const b of [-d/2,d/2])for(const z of [0,B.height(o)]){
  const [x,y]=world(a,b)
  corners.push(project(x+.8*z,y-.35*z,150,view).map(Math.round))
 }
 const xs=corners.map(p=>p[0]),ys=corners.map(p=>p[1]),left=Math.min(...xs),top=Math.min(...ys)
 close(sun.box,[left,top,Math.max(...xs)-left,Math.max(...ys)-top],1)
 const group=B.draw({options:complex},angle,scene.style,ink)
 const fixture=group.html.match(/data-code="street_furniture.bench" transform="translate\(([^)]+)\)/)
 close(fixture[1].split(' ').map(Number),project(4500,9800,0,angle),.501)
 assert.ok(group.html.includes(AtlasMapModels.draw('street_furniture.bench',angle+90).body))
 const custom=AtlasExtrude.draw(drawing,angle,ink)
 assert.doesNotMatch(custom.html,/NaN|Infinity|undefined/)
 const [lamp]=AtlasDaylight.drawingLights(drawing,angle)
 close(lamp.source,project(0,1100,1890,angle))
 assert.equal(lamp.front,v>1e-10)
}
// Towers line up exactly along the ray. Both facades hit, only the second
// block is visible. The saved local anchor belongs to that block.
const estate=R.create('estate','building.apartment',0,0,0,0,{...complex,mapAngleDeg:45})
const eye=turn([-17000,complex.compound.blocks[0].y],45)
assert.equal(M.contact('signage.address',estate,eye,45,[estate]).block,1)
console.log('PASS · angled storefronts, garage support, wall picking, shadows, compound fixtures and custom lights')
