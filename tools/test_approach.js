// Check travel direction in the road plane, independent of camera angle.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','inks','striping','contacts','ground','slabs','junction','snapping','roadjoins'])require('../app/'+name)
const S=AtlasStriping,G=AtlasGround,preset=AtlasInks.preset('diagram')
const draw=(o,v=45)=>AtlasJunction.draw(o,v,preset.style,AtlasInks.effective(preset,o.code)).html
const count=(html,tag)=>html.split('data-ground="'+tag).length-1
const rotations=[0,90,180,270]
const road=(id,x,y,r,width,lengthMm)=>R.create(id,'road.straight',x,y,r,0,{roadWidthMm:width,lengthMm})
const directions=[
 [6000,['straight']],[7200,['straight']],[8400,['straight']],[9600,['straight']],
 [13200,['straight-left','straight-right']],[19200,['left','straight','straight-right']]
]
for(const [width,expected] of directions){
 const half=width/2,lane=half/expected.length
 const specs={half,stop:3500,end:16600}
 const [stop,...arrows]=S.approach(specs)
 assert.equal(stop.kind,'stop')
 assert.ok(stop.points.every(([x,y])=>x>=3500&&x<=3800&&y<0&&y>-half))
 assert.deepEqual(arrows.map(o=>o.kind),expected.map(s=>'arrow-'+s))
 for(const [j,{points,kind}] of arrows.entries()){
  assert.ok(points.every(([x,y,z])=>x>=5800&&x<=10800&&y< -lane*j&&y> -lane*(j+1)&&z===3))
  const offsets=points.map(p=>p[1]+(j+.5)*lane)
  assert.equal(Math.max(...offsets)>1000,kind.includes('left'))
  assert.equal(Math.min(...offsets)<-1000,kind.includes('right'))
 }
 assert.equal(S.approach({...specs,end:5200}).length,1)
 assert.equal(S.approach({...specs,end:3600}).length,0)
 const item=road('r',0,0,0,width,48000)
 const q=R.create('w',R.crossing,1000,100,90)
 assert.equal(AtlasSnap.resolve(q,[item]).options.roadWidthMm,width)
 assert.equal(G.read(item.code,item.options).roadWidthMm,width)
 assert.deepEqual(AtlasSnap.size(item),[48000,width])
 assert.equal(count(draw(item),'lane-divider'),12*(expected.length-1))
 const hub=R.create('j',R.junction,0,0,0,0,{roadWidthMm:width})
 for(const r of rotations){
  const html=draw(hub,r+45)
  assert.equal(count(html,'stop'),4)
  assert.equal(count(html,'lane-divider'),8*(expected.length-1))
  assert.equal(count(html,'arrow-'),4*expected.length)
  assert.doesNotMatch(html,/NaN|undefined|Infinity/)
 }
 G.editArm(hub,0,{setbackMm:11500})
 assert.equal(count(draw(hub),'arrow-'),3*expected.length)
 hub.options.centerLines=false
 assert.doesNotMatch(draw(hub),/data-ground="(arrow-|lane-divider)/)
}
const forWalk=(walk,...streets)=>G.attach(walk,G.context([walk,...streets]))
for(const r of rotations){
 const origin=R.rot([12300,0],r)
 const q=R.create('walk',R.crossing,origin[0],origin[1],r,0,{roadWidthMm:13200})
 const base=road('base',0,0,r,13200,60000)
 const through=road('cross',0,0,(r+90)%360,7200,60000)
 for(const side of [-1,1]){
  const [x,y]=R.rot([0,side*11700],r)
  const arm=road('branch',x,y,(r+90)%360,7200,36600)
  const attached=forWalk(q,base,arm),opts=attached.approaches
  assert.equal(opts.length,1)
  assert.equal(opts[0].left,side>0)
  assert.equal(opts[0].right,side<0)
  assert.equal(opts[0].through,true)
  const html=draw(attached)
  assert.equal(count(html,'stop'),1)
  assert.equal(count(html,'arrow-straight-left'),Number(side>0))
  assert.equal(count(html,'arrow-straight-right'),Number(side<0))
 }
 assert.deepEqual(forWalk({...q,position:[0,0,0]},base,through).approaches,[])
 const bare={...base,options:{...base.options,centerLines:false}}
 assert.equal(count(draw(forWalk(q,bare,through)),'arrow-'),0)
 const x=forWalk(q,base,through)
 const flip=forWalk({...q,rotation:(r+180)%360},base,through)
 assert.equal(x.approaches[0].side,1)
 assert.equal(flip.approaches[0].side,-1)
 assert.equal(count(draw(x),'arrow-'),2)
 const off=forWalk({...q,options:G.read(R.crossing,{...q.options,turnArrows:false})},base,through)
 assert.equal(count(draw(off),'arrow-'),0)
 assert.equal(count(draw(off),'stop'),1)
 for(const j of rotations){
  const stop=o=>draw(o,(j+45+o.rotation)%360).match(/<path [^>]*data-ground="stop"/)[0]
  assert.equal(stop(x),stop(flip))
 }
 const stem=road('stem',origin[0],origin[1],r,13200,31800)
 const atT=forWalk(q,stem,through)
 assert.equal(atT.approaches[0].through,false)
 assert.equal(count(draw(atT),'arrow-left'),1)
 assert.equal(count(draw(atT),'arrow-right'),1)
 const single=forWalk(q,base)
 assert.equal(count(draw(single),'stop'),2)
 assert.equal(count(draw(single),'arrow-'),0)
 assert.doesNotMatch(draw({...single,code:'crossing.zebra'}),/data-ground="(stop|arrow-|crossing-ahead)/)
}
const long=road('long',0,0,0,19200,86400)
const walk=R.create('walk',R.crossing,-20000,0,0,0,{roadWidthMm:19200,signals:false})
const warning=o=>count(draw(o),'crossing-ahead')
assert.equal(warning(forWalk(walk,long)),3)
assert.equal(warning(forWalk({...walk,options:{roadWidthMm:19200,signals:true}},long)),0)
assert.equal(warning(forWalk({...walk,position:[0,0,0]},long)),0)
assert.equal(warning(forWalk(walk,long,road('v',18000,0,90,7200,60000))),0)
assert.equal(warning(forWalk(walk,long,{...walk,position:[13000,0,0],instanceId:'other'})),0)
assert.equal(warning(forWalk(walk,road('a',-16000,0,0,19200,40000),road('b',19000,0,0,19200,30000))),0)
assert.equal(warning(forWalk(walk,road('a',-16000,0,0,19200,40000),road('b',24000,0,0,19200,40000))),3)
assert.equal(warning(forWalk(walk,road('a',-16000,0,0,19200,40000),road('b',24100,0,0,19200,40000))),0)
console.log('PASS · inbound stops and turns, 2/4/6 lanes, T/X orientations, setback clipping, clear 50 m warnings')
