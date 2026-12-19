'use strict'
const assert=require('node:assert/strict')
require('../app/viewport')
const View=globalThis.AtlasViewport
const near=(a,b,eps=1e-9)=>assert.ok(Math.abs(a-b)<=eps,a+' ≠ '+b)

// Fitting centres the plan box and respects the minimum plan size.
{
 const {scale,offset}=View.fit([0,0,50000,30000],1200,800,200)
 near(scale,Math.min(1000/50000,654/30000))
 near(offset[0]+25000*scale,600)
 near(offset[1]+15000*scale,400)
 const tiny=View.fit([0,0,10,10],1200,800,0)
 near(tiny.scale,Math.min(1200/25000,654/18500),1e-12)
}

// Zooming keeps the plan point under the cursor in place and clamps.
{
 const before={scale:.02,offset:[100,50]}
 const cursor=[400,300]
 const plan=[(cursor[0]-before.offset[0])/before.scale,(cursor[1]-before.offset[1])/before.scale]
 const after=View.zoom(before,2,cursor,[.001,1])
 near(after.scale,.04)
 near(plan[0]*after.scale+after.offset[0],cursor[0])
 near(plan[1]*after.scale+after.offset[1],cursor[1])
 near(View.zoom(before,1000,cursor,[.001,.05]).scale,.05)
 near(View.zoom(before,1e-6,cursor,[.001,.05]).scale,.001)
}

// Panning and resizing keep the scale and move the offset only.
{
 assert.deepEqual(View.pan([10,20],-5,7),[5,27])
 // Growing the canvas by 200×100 keeps the old centre at the new centre.
 assert.deepEqual(View.resize([10,20],[800,600],[1000,700]),[110,70])
 assert.deepEqual(View.resize([10,20],[800,600],[800,600]),[10,20])
}

// A view counts as the automatic fit only until the user moves it.
{
 const fitted=View.fit([0,0,40000,40000],1000,700,0)
 assert.equal(View.same({...fitted},fitted),true)
 assert.equal(View.same({scale:fitted.scale,offset:View.pan(fitted.offset,3,0)},fitted),false)
 assert.equal(View.same(View.zoom(fitted,1.25,[500,350],[1e-4,1]),fitted),false)
 assert.equal(View.same(null,fitted),false)
}
console.log('PASS · fit, cursor-anchored zoom with limits, pan, centred resize and fitted-view detection')
