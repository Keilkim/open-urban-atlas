// node tools/test_mapregion.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
for(const file of ['catalog','inks','maplayout','mapshapes','mapdata','haebangchon','parkimport','mapregion'])require('../app/'+file)
const {clip,valid}=AtlasMapRegion
const rect=(x,y,w,h)=>[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]
const closed=r=>r.concat([r[0]])
const circle=(x,y,r,n=64)=>Array.from({length:n},(_,i)=>[x+r*Math.cos(i*2*Math.PI/n),y+r*Math.sin(i*2*Math.PI/n)])
const size=r=>Math.abs(r.reduce((sum,[x,y],i)=>sum+x*r.at(i-1)[1]-y*r.at(i-1)[0],0)/2)
const area=items=>items.reduce((n,a)=>n+size(a.points)-(a.holes||[]).reduce((m,r)=>m+size(r),0),0)
const near=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,a+' vs '+b)
const box={x:0,y:0,w:100,h:100}
const U=[[0,0],[100,0],[100,100],[80,100],[80,25],[20,25],[20,100],[0,100]]
const full=rect(0,0,100,100),island=rect(2,2,10,10)
const bridge=rect(-10,45,120,10)
const road=points=>({tags:{highway:'residential'},points})
const building=points=>({tags:{building:'house'},points:closed(points)})
const poi=point=>({tags:{natural:'tree'},point,isPoint:true})
const park=(points,holes=[])=>({kind:'park',source:'osm',name:'공원',points,holes})
const data={...box,lonLat:(x,y)=>[x,y],project:p=>p,osm:true,
 roads:[road([[-20,50],[120,50]]),road([[30,95],[70,95]]),road([[0,0],[100,0]])],
 buildings:[building(bridge),building(rect(2,2,10,10)),building(rect(30,80,20,10))],
 features:[poi([1,1]),poi([30,60]),poi([20,75]),poi([80,25]),poi([101,0])],
 areas:[park(full,[island])]}
for(const ring of [rect(0,0,1,1),U,closed(U),U.slice().reverse(),circle(0,0,20),closed(circle(0,0,3))])
 assert.equal(valid(ring),true)
for(const ring of [undefined,null,{},[],[[1,1],[2,2]],rect(0,0,.9,100),circle(0,0,20,65),
 [[0,0],[10,50],[0,30],[20,0]],[[0,0],[5,0],[3,0],[4,3]],[[0,0],[1,0],[1,1]],
 [[0,0],[20,0],[20,40],[0,0],[10,5]],[[0,0],[1,0],[1,0],[1,10]],[[0,0],[10,0],[10,10],[5,0],[0,10]],
 [[0,0],[2,0],[Infinity,2]],[[0,0],[2,0],['1',2]],[[0,0],[2,0],[1,2,0]]])assert.equal(valid(ring),false)
assert.equal(clip(data,box),data)
assert.throws(()=>clip(data,{ring:[[0,0],[1,1]]}),/선택/)
const before=JSON.stringify(data)
for(const ring of [U,U.slice().reverse(),closed(U)]){
 const crop={...box,ring}
 const out=clip(data,crop)
 for(const k of ['lonLat','project','osm','w','h'])assert.equal(out[k],data[k])
 assert.deepEqual(out.roads.map(r=>r.points),[[[0,50],[20,50]],[[80,50],[100,50]],[[0,0],[100,0]]])
 assert.deepEqual(out.features.map(f=>f.point),[[1,1],[20,75],[80,25]])
 assert.equal(out.buildings.length,3)
 near(area(out.buildings),500)
 for(const b of out.buildings)assert.deepEqual(b.points[0],b.points.at(-1))
 assert.equal(out.areas.length,1)
 assert.equal(out.areas[0].holes.length,1)
 assert.equal(out.areas[0].clipped,true)
 near(area(out.areas),size(U)-100)
 const plan=AtlasParkImport.convert(out,crop)
 assert.equal(plan.areas[0].clipped,true)
 near(area(plan.areas),area(out.areas)*1e6)
 const shapes=AtlasMapShapes.convert(out,crop)
 assert.deepEqual(shapes.stats,{roads:3,buildings:3,skipped:0})
 assert.deepEqual(AtlasMapShapes.read(shapes.shapes),shapes.shapes)
 out.features[0].tags.natural='water'
 out.buildings[0].points[0][0]=1000
 out.areas[0].holes[0][0][1]=-1000
 assert.equal(JSON.stringify(data),before)
}

// Oblique crop, long crossing edge with both ends outside, tangent street,
// coincident return edge and a cut ending exactly on a concave vertex.
const triangle=[[0,0],[100,0],[0,100]]
const out=clip({roads:[
 road([[-100,50],[120,50]]),road([[10,90],[90,10]]),road([[-1,1],[1,-1]]),
 road([[-10,40],[20,40],[40,20],[40,70],[0,80]])
],areas:[park(full)],buildings:[building(full)]},{ring:triangle})
assert.equal(out.roads.length,4)
assert.deepEqual(out.roads[0].points,[[0,50],[50,50]])
assert.deepEqual(out.roads[1].points,[[10,90],[90,10]])
near(area(out.areas),5000)
near(area(out.buildings),5000)
assert.equal(clip({roads:[road([[0,0],[20,25],[40,40]])]},{ring:U}).roads.length,1)

// Split an outer shell by cutting through a lake. A selection matching a
// hole or land immediately outside a shared edge produces no parcel.
const donut={areas:[park(full,[rect(30,30,40,40)])]}
const split=clip(donut,{ring:rect(0,45,100,10)})
assert.equal(split.areas.length,2)
assert.ok(split.areas.every(a=>!a.holes.length&&a.clipped))
near(area(split.areas),600)
const notch=clip(donut,{ring:rect(0,0,50,100)})
assert.equal(notch.areas[0].holes.length,0)
near(area(notch.areas),4200)
for(const r of [rect(30,30,40,40),rect(35,35,20,20),rect(100,0,10,100),rect(100,100,10,10)])
 assert.deepEqual(clip(donut,{ring:r}).areas,[])
const untouched=clip(donut,{ring:full.slice().reverse()})
assert.equal(untouched.areas[0].clipped,undefined)
near(area(untouched.areas),8400)
const pieces=clip({areas:[park(U)]},{ring:bridge})
assert.equal(pieces.areas.length,2)
near(area(pieces.areas),400)

// A circle enclosing no source vertices still cuts through the polygon.
// Compare the planar, clipped area to the same 64-vertex selection.
const disc=circle(50,50,40)
const clipped=clip({areas:[park(full)],features:[poi([10,10]),poi([50,50]),poi([90,50])],
 roads:[road([[0,50],[100,50]])]},{ring:disc})
near(area(clipped.areas),size(disc))
assert.equal(clipped.areas[0].points.length,64)
assert.equal(clipped.features.length,2)
near(clipped.roads[0].points[0][0],10)
near(clipped.roads[0].points.at(-1)[0],90)
const hbc=AtlasMapData.sample()
const crop={x:20,y:20,w:360,h:360,ring:circle(200,200,180)}
const extract=clip(hbc,crop)
assert.ok(extract.buildings.length>300&&extract.buildings.length<hbc.buildings.length)
assert.ok(extract.roads.length&&extract.features.length&&extract.areas.length)
const scene=AtlasMapShapes.convert(extract,crop)
const parkPlan=AtlasParkImport.convert(extract,crop)
for(const a of [...scene.shapes,...parkPlan.paths,...parkPlan.areas]){
 for(const p of a.points)assert.ok(Math.hypot(...p)<180001)
}
assert.deepEqual(AtlasMapShapes.read(scene.shapes),scene.shapes)
assert.deepEqual(AtlasParkImport.read(parkPlan),parkPlan)
console.log('PASS · concave/circular crops, boundary vertices, islands, notch, clipped roads and buildings, Haebangchon')
