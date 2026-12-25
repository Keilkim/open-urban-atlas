// node tools/test_massing.js
// The light drawing of a turning view: the ground is carried as one picture
// and the solids on it are the ones that also cast the shadows.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['bearing','catalog','avenue','buildings','lots','mounts','terrain','suncast','extrude','levels','overpass','massing'])require('../app/'+name)
const {ground,carry,collect,outline,facade}=AtlasMassing,B=AtlasBearing,iso=.8660254
const near=(a,b,limit=1e-6)=>a.forEach((n,i)=>assert.ok(Math.abs(n-b[i])<=limit,a+' '+b))
const apply=([a,b,c,d,e,f],[x,y])=>[a*x+c*y+e,b*x+d*y+f]
// The projection of the editor, written out for a point on the ground.
function project([x,y,z=0],view){
 const [a,b]=B.rot([x,y],view-45)
 return [(a-b)*iso,(a+b)/2*B.g-z*B.h]
}
const cameras=[[45,B.isoPitch],[70,25],[100,60],[200.5,41],[315,80]]
const points=[[0,0],[12000,-3400],[-7000,9100],[350,26000]]
const see=([view,pitch])=>{B.setPitch(pitch);return [view,B.g,B.h]}
for(const camera of cameras){
 const [view,g,h]=see(camera)
 for(const p of points)near(apply(ground(view,g,h),p),project(p,view))
}
// The flat picture drawn for one camera fits any other one, also on a slope.
const land=AtlasTerrain.slope([-30000,-20000,34000,28000],14,130)
const height=(x,y)=>AtlasTerrain.height(land,[x,y])
const slope=[(height(1e6,0)-height(0,0))/1e6,(height(0,1e6)-height(0,0))/1e6,height(0,0)]
for(const plane of [null,slope])for(const a of cameras)for(const b of cameras){
 const from=ground(...see(a),plane),to=ground(...see(b),plane),matrix=carry(from,to)
 for(const p of points){
  near(apply(matrix,apply(from,p)),apply(to,p),1e-4)
  const z=plane?height(...p):0
  near(apply(to,p),project([...p,z],b[0]),1e-3)
 }
}
B.setPitch()
// A house on a slope has a level floor above a wall that reaches down to the ground.
const [cottage]=collect([{...Recipes.create('cottage',AtlasLots.types.retail.code,-9000,12000,0,0,AtlasLots.preset('retail')),ground:5,terrainZ:0}],()=>0,land)
const feet=cottage.feet.map(q=>q[2]),floors=cottage.feet.map(([x,y,z])=>height(x-9000,y+12000)+z)
assert.ok(Math.min(...feet)>-1&&Math.max(...feet)>1000,feet)
near(floors,floors.map(()=>floors[0]),1e-6)
// What stands on the ground is there with its height; what lies on it is not.
const unit=(id,code,x,y,rotation=0,options={},ground=5)=>({...Recipes.create(id,code,x,y,rotation,0,options),ground})
const shop=AtlasLots.types.retail.code,preset=AtlasLots.preset('retail')
const list=[unit('road','road.straight',0,0,0,{lengthMm:12000},1),unit('shop',shop,9000,-2000,90,preset),
 unit('lamp','street_furniture.streetlight',-4000,3000,180),unit('tree','landscape.tree',-9000,0),unit('car','vehicle.car',2000,500,90)]
const solids=collect(list,()=>0,null)
assert.deepEqual(solids.map(s=>s.p.instanceId),['shop','lamp','tree','car'])
const [house,lamp,tree]=solids
assert.equal(house.top,AtlasBuildings.height(preset,AtlasBuildings.blocks(preset)[0]))
assert.equal(lamp.top,ATLAS.items['street_furniture.streetlight'].design.dimensions[2])
assert.ok(tree.shapes.some(s=>s.kind==='crown'&&s.leaves)&&tree.shapes.some(s=>s.kind==='rod'))
// Lower parts come first, so a crown covers its trunk.
for(const s of solids)assert.deepEqual(s.shapes.map(q=>q.low),s.shapes.map(q=>q.low).sort((a,b)=>a-b))
// A footbridge keeps its stairs and rails: every part stands at its own middle,
// and the outline reaches as high as the rails.
{
 const bridge={...Recipes.create('bridge',AtlasOverpass.code,3000,-1000,90,0,{widthMm:3000,roadWidthMm:13200,stairWidthMm:1900}),version:'1'}
 const parts=AtlasOverpass.expand(bridge).parts.map(p=>({...p,ground:5})),kinds=collect(parts,()=>0,null),frame=AtlasOverpass.frame(bridge)
 assert.equal(kinds.length,parts.length)
 const count=kind=>kinds.filter(s=>s.shapes[0].kind===kind).length
 assert.equal(count('flight'),4)
 assert.equal(count('rail'),parts.filter(p=>p.art.kind==='rail').length)
 for(const s of kinds){
  const all=s.p.solid.points.map(q=>B.rot(q,90)),mid=i=>(Math.min(...all.map(q=>q[i]))+Math.max(...all.map(q=>q[i])))/2
  near([s.x,s.y],[3000+mid(0),-1000+mid(1)],1e-6)
  assert.equal(s.shapes[0].h,Math.max(...s.p.solid.points.map(q=>q[2])))
 }
 assert.equal(Math.max(...outline(kinds,[],null,null).map(q=>q[2])),frame.top+1100)
}
// A house of the map has the same winding whichever way it was traced.
const ring=[[1000,1000],[9000,1400],[8600,8000],[1300,7600]]
for(const points of [ring,ring.slice().reverse()]){
 const [s]=collect([{instanceId:'map',code:'building.house',ground:5,position:[5000,4500,0],options:{heightMm:6000},shape:{kind:'building',points,style:'house'}}],()=>0,null)
 const r=s.shapes[0].ring
 let area=0
 r.forEach(([a,b],i)=>{const [c,d]=r[(i+1)%4];area+=a*d-b*c})
 assert.ok(area>0)
 assert.deepEqual(r.map(([x,y])=>[x+5000,y+4500].join()).sort(),ring.map(String).sort())
}
// The outline holds every corner of the shop and the far end of its shadow.
const floor=[[-6000,-6000],[6000,6000]],hull=outline(solids,floor,null,[-1.2,.4]),{w,d}=AtlasBuildings.blocks(preset)[0]
for(const camera of cameras){
 const [view]=see(camera),all=hull.map(p=>project(p,view))
 const [l,t,r,b]=[0,1].map(i=>Math.min(...all.map(p=>p[i]))).concat([0,1].map(i=>Math.max(...all.map(p=>p[i]))))
 for(const i of [-.5,.5])for(const j of [-.5,.5]){
  const [x,y]=Recipes.rot([i*w,j*d],90),top=[9000+x,-2000+y,house.top]
  for(const p of [top,[top[0]-1.2*house.top,top[1]+.4*house.top,0]]){
   const [u,v]=project(p,view)
   assert.ok(u>=l-1&&u<=r+1&&v>=t-1&&v<=b+1,'outside at '+camera)
  }
 }
}
// A landmark keeps its round stages, and the whole of its top stays in the window.
const [mast]=collect([unit('mast','landmark.n_seoul_tower',40000,-30000)],()=>0,null),stages=mast.shapes.filter(q=>q.kind==='tower')
assert.equal(mast.top,236700)
assert.deepEqual(stages.map(q=>q.from[2]),[0,110000,132000,190000])
assert.ok(stages.every(q=>q.tip<q.wide)&&mast.shapes.some(q=>q.kind==='box'))
const [giant]=collect([unit('giant','landmark.lotte_world_tower',-90000,60000)],()=>0,null),crest=giant.shapes.at(-1),reach=outline([giant],[],null,null)
assert.equal(crest.to[2],555000)
for(const camera of cameras){
 const [view]=see(camera),all=reach.map(p=>project(p,view))
 const [l,t,r]=[Math.min(...all.map(p=>p[0])),Math.min(...all.map(p=>p[1])),Math.max(...all.map(p=>p[0]))]
 for(let i=0;i<8;i++){
  const [u,v]=project([-90000+crest.tip/2*Math.cos(i*Math.PI/4),60000+crest.tip/2*Math.sin(i*Math.PI/4),555000],view)
  assert.ok(u>=l&&u<=r&&v>=t,'The top is cut off at '+camera)
 }
}
B.setPitch()
// An own building has the same faces, patches and colours as in its detailed
// drawing, in the same order, from every side.
const paned=(nx,ny,color,lit,s)=>Array.from({length:nx*ny},(_,i)=>({x:(i%nx+(1-s)/2)/nx,y:.05+(Math.floor(i/nx)+(1-s)/2)*.7/ny,w:s/nx,h:.7*s/ny,color,...(lit&&{lit})}))
const windows=paned(3,4,'#5d3527',false,.8).concat(paned(3,4,'#cfe3ea',true,.6),{x:.3,y:.8,w:.4,h:.2,color:'#3d2a20',lit:'#ffd76a'})
const brickwork={kind:'building',widthMm:12000,depthMm:9000,heightMm:21000,color:'#b8654a',profile:[[0,0],[1,0],[1,1],[0,1]],details:windows,
 stretch:{axis:'y',startMm:900,endMm:11400,baseMm:15000,repeatDetails:true},lights:[[.2,.9],[.8,.9]],lightSettings:[null,{color:'#7fd4ff',intensity:150}]}
// A sign on a board, with a mark in the colour of the board: that stays on top.
const board=[[.3,.3,.4,.24,'#aa2211'],[.34,.33,.3,.18,'#e9c04e'],[.4,.36,.1,.1,'#aa2211']].map(([x,y,w,h,color])=>({x,y,w,h,color}))
const gate={...brickwork,stretch:undefined,color:'#9fb7a4',details:[...windows,...board],profile:[[0,.2],[.5,0],[1,.2],[1,1],[.7,1],[.7,.6],[.3,.6],[.3,1],[0,1]],
 faces:{top:{color:'#7d4a3a',details:[{x:.1,y:.3,w:.7,h:.2,color:'#2f3e4a'}]},left:{color:'#e2cfa6',details:paned(2,1,'#6f93a6',true,.5)},back:{color:'#d9c391',details:paned(2,2,'#466a7d',false,.5)}}}
const sees=(at,[x,y])=>{
 let inside=false
 for(let i=0,j=at.length-1;i<at.length;j=i++){const [a,b]=at[i],[c,d]=at[j];if((b>y)!==(d>y)&&x<(c-a)*(y-b)/(d-b)+a)inside=!inside}
 return inside
}
for(const o of [brickwork,gate])for(const ink of [{},{mode:'mono'},{fill:'#d0e0f0'}])for(const [view,pitch] of [...cameras,[135,30],[225,B.isoPitch],[290,70]]){
 B.setPitch(pitch)
 const [sx,sy]=B.camera(view),all=AtlasExtrude.faces(o,ink),near=sy>0?all.front:all.back
 const simple=[...all.order(sx*B.h/B.g).map(i=>all.sides[i]),near].flatMap(f=>[f,...f.patches])
 const drawn=[...AtlasExtrude.draw(o,view,ink).html.matchAll(/<path d="M([^"]+)Z" fill="([^"]+)"/g)].filter(m=>m[2]!=='none')
 assert.equal(simple.length,drawn.length,view)
 drawn.forEach(([,at,color],i)=>{
  assert.equal(simple[i].color,color)
  const v=at.split(' ').map(Number),mine=simple[i].corners.map(p=>project(p,view))
  assert.equal(mine.length,v.length/2)
  for(let j=0;j<v.length;j+=2)assert.ok(mine.some(([x,y])=>Math.hypot(x-v[j],y-v[j+1])<.03),view+' '+i)
 })
 // Put together by colour, the same colour is still on top everywhere.
 const shape=facade(o,ink)[sy>0?'front':'back'],flat=at=>Array.from({length:at.length/3},(_,i)=>[at[3*i],at[3*i+2]])
 const kinds=new Set(near.patches.map(p=>p.color)).size,stacked=o===gate&&sy>0
 assert.equal(shape.runs.length,kinds+(stacked?1:0))
 for(let i=0;i<40;i++)for(let j=0;j<60;j++){
  const at=[(i+.37)*300-6000,(j+.41)*350]
  const last=near.patches.findLast(q=>sees(q.corners.map(([x,,z])=>[x,z]),at))
  assert.equal(shape.runs.findLast(r=>r.parts.some(q=>sees(flat(q.at),at)))?.color,last?.color)
 }
}
B.setPitch()
const [mine]=collect([unit('mine','drawing.1',5000,7000,90,{widthMm:12000,depthMm:9000,heightMm:21000})],()=>0,null,()=>facade(brickwork,{}))
assert.deepEqual([mine.shapes.length,mine.shapes[0].kind,mine.top],[1,'own',21000])
assert.deepEqual(mine.own.lights.map(l=>[l.x,l.y,l.gain,l.color]),[[-3600,4500,1,undefined],[3600,4500,1.5,'#7fd4ff']])
// An own piece of ground on a raised lot is in no catalogue. It has its own faces too.
const [yard]=collect([{...unit('yard','drawing.2',0,0,0,{widthMm:4000,depthMm:3000,heightMm:200,drawingKind:'space'},1),position:[0,0,500],on:{low:0}}],()=>0,null,()=>facade(brickwork,{}))
assert.deepEqual([yard.shapes.map(s=>s.kind),yard.z,yard.top],[['own'],500,200])
assert.ok(outline([],floor,land,null).some(p=>p[2]<Math.min(...land.values)),'The cut side of the terrain is part of the drawing')
console.log('Turning ground, solids, own buildings and outline: PASS')
