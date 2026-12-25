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

// What is drawn keeps clear of whatever covers the canvas, from every side and
// in every size of the window, and as large as if nothing lay there if it can.
{
 const street=(a,b)=>[[-a,-b],[a,-b],[a,b],[-a,b]].map(([x,y])=>[(x-y)*.866,(x+y)/2])
 const cross=[...street(30000,3600),...street(3600,30000)],long=street(60000,3600),tower=[...street(8000,8000),...street(8000,8000).map(([x,y])=>[x,y-50000])]
 const boxOf=points=>{const [l,t,r,b]=[0,1].map(i=>Math.min(...points.map(p=>p[i]))).concat([0,1].map(i=>Math.max(...points.map(p=>p[i]))));return [l,t,r-l,b-t]}
 for(const [W,H] of [[1068,784],[779,640],[390,570],[1622,1014]])for(const points of [cross,long,long.map(([x,y])=>[-x,y]),tower]){
  const box=boxOf(points),plain=View.fit(box,W,H,55),light=[W-236,H-246,W-10,H-64],panel=[W-274,10,W-10,H-180],notes=[W*.2,H-130,W*.8,H]
  const wide=W>700?[[light],[notes],[light,notes],[panel,light]]:[[notes],[[0,H*.6,W*.55,H]]]
  for(const covers of wide){
   const {scale,offset}=View.fit(box,W,H,55,points,covers),at=points.map(p=>p.map((v,i)=>v*scale+offset[i]))
   // Inside the margins, and a line runs between the drawing and every cover.
   for(const [x,y] of at)assert.ok(x>27&&x<W-27&&y>72.9&&y<H-72.9,'outside '+[x,y])
   for(const [l,t,r,b] of covers)assert.ok(Array.from({length:12},(_,i)=>i*Math.PI/6).some(a=>{
    const [u,v]=[Math.cos(a),Math.sin(a)]
    return Math.max(...at.map(p=>p[0]*u+p[1]*v))<=Math.min(...[[l,t],[r,t],[r,b],[l,b]].map(p=>p[0]*u+p[1]*v))+.01
   }),'under '+[l,t,r,b])
   assert.ok(scale<=plain.scale&&scale>plain.scale*.5,scale/plain.scale)
  }
  assert.deepEqual(View.fit(box,W,H,55,points,[[10,10,300,64],[10,H-60,300,H]]),plain,'Bars in the margins change nothing')
 }
 // A small thing only steps aside.
 const lamp=street(300,300),aside=View.fit(boxOf(lamp),800,600,55,lamp,[[380,250,800,600]])
 near(aside.scale,View.fit(boxOf(lamp),800,600,55).scale)
}

// The part of a ring that a window shows, whatever way round either of them is.
{
 const window=[[0,0],[10,0],[10,10],[0,10]],ring=[[-20,4],[30,4],[30,6],[-20,6]]
 for(const w of [window,[...window].reverse()])for(const r of [ring,[...ring].reverse()]){
  const seen=View.clip(r,w)
  assert.deepEqual([Math.min(...seen.map(p=>p[0])),Math.max(...seen.map(p=>p[0])),Math.min(...seen.map(p=>p[1])),Math.max(...seen.map(p=>p[1]))],[0,10,4,6])
  assert.deepEqual(View.centre(seen),[5,5])
 }
 assert.deepEqual(View.clip([[20,20],[30,20],[30,30]],window),[])
 assert.equal(View.meets([0,0,5,5],[4,4,5,5]),true)
 assert.equal(View.meets([0,0,5,5],[5,0,5,5]),false)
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

// A brush near an edge pulls the paper, harder the closer it gets.
{
 const box={left:100,top:0,right:900,bottom:600},at=(x,y)=>View.edge([x,y],box,30)
 assert.deepEqual(at(500,300),[0,0])
 assert.deepEqual(at(130,300),[0,0])
 near(at(115,300)[0],.5)
 assert.deepEqual(at(20,300),[1,0])
 assert.deepEqual(at(900,700),[-1,-1])
}

// A view counts as the automatic fit only until the user moves it.
{
 const fitted=View.fit([0,0,40000,40000],1000,700,0)
 assert.equal(View.same({...fitted},fitted),true)
 assert.equal(View.same({scale:fitted.scale,offset:View.pan(fitted.offset,3,0)},fitted),false)
 assert.equal(View.same(View.zoom(fitted,1.25,[500,350],[1e-4,1]),fitted),false)
 assert.equal(View.same(null,fitted),false)
}

// One wheel event serves trackpads and mice. These are values browsers send.
{
 const send=(deltaX,deltaY,wheelDeltaY,more={})=>({deltaMode:0,deltaX,deltaY,wheelDeltaY,timeStamp:0,...more})
 const read=(event,ratio)=>View.wheel(event,null,ratio)
 const pans=(event,ratio)=>assert.deepEqual(read(event,ratio).pan,[-event.deltaX,-event.deltaY],JSON.stringify(event))
 const zooms=(event,factor,ratio)=>{
  const answer=read(event,ratio)
  assert.equal(answer.pan,undefined,JSON.stringify(event))
  near(answer.factor,factor,1e-6)
 }
 // Trackpads: a Mac counts exactly three per pixel, Windows one.
 for(const [dx,dy] of [[0,1],[0,-4],[3,-2],[25,0],[-7,40],[0,17]])pans(send(dx,dy,-3*dy))
 pans(send(0,4/1.1,-12),2.2)
 pans(send(0,-6.5,6))
 pans(send(0,2,-2))
 // Wheels: Windows and Linux notches, a slow and a fast Mac notch, the same
 // with the page zoomed to 110 %, part of a notch, and lines in Firefox.
 zooms(send(0,-100,120),Math.exp(.15))
 zooms(send(0,120,-120),Math.exp(-.18))
 zooms(send(0,-200,240),Math.exp(.3))
 zooms(send(0,4.000244140625,-12),Math.exp(-.045))
 zooms(send(0,-68.00048828125,204),Math.exp(.045*68.00048828125/30))
 zooms(send(0,4.000244140625/1.1,-12),Math.exp(-.045),2.2000000476837)
 zooms(send(0,-25,30),Math.exp(.045))
 zooms({...send(0,3,-120),deltaMode:1},Math.exp(-.1485))
 // Shift turns a wheel sideways.
 pans({...send(100,0,0),shiftKey:true})
 // Pinching reports a hundredth of the logarithm of the scale. A real wheel
 // with Ctrl zooms at its ordinary speed, and so does scrolling with Command.
 zooms(send(0,-100*Math.log(1.03),120,{ctrlKey:true}),1.03)
 zooms(send(0,-100,120,{ctrlKey:true}),Math.exp(.15))
 zooms(send(0,-10,30,{metaKey:true}),Math.exp(.015))
 assert.equal(View.wheel(send(0,0,0)).factor,1)

 // A flick passes the exact numbers of a wheel without starting to zoom, also
 // when Command is pressed while it still glides. A pause ends it.
 let last=null,moved=0
 for(const [i,dy] of [2,9,24,40,80,120,81,40,12,3].entries()){
  last=View.wheel(send(0,dy,-3*dy,{timeStamp:i*16,metaKey:i>6}),last)
  moved+=last.pan[1]
 }
 assert.equal(moved,-411)
 assert.equal(View.wheel(send(0,-100,120,{timeStamp:200}),last).pan[1],100)
 assert.ok(View.wheel(send(0,-100,120,{timeStamp:400}),last).factor>1)
 // Pinching right after a swipe zooms, and a half line in a run of notches too.
 near(View.wheel(send(0,-10,30,{timeStamp:160,ctrlKey:true}),last).factor,Math.exp(.1))
 const slow=View.wheel(send(0,4.000244140625,-12))
 near(View.wheel(send(0,20,-60,{timeStamp:90}),slow).factor,Math.exp(-.03))
}
console.log('PASS · fit clear of the panels, clipping, cursor-anchored zoom with limits, pan, trackpad and wheel, centred resize and fitted-view detection')
