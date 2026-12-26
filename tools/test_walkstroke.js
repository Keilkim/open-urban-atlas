// node tools/test_walkstroke.js
// Sidewalks and lots as a hand draws them: where the cells land, what they
// join, what they leave out, and that every cell can be saved and edited.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','kits','avenue','inks','striping','contacts','roadjoins','sidecorners','bendwalks',
 'lots','forecourt','access','ground','constraints','plots','cornercuts','frontage','modulerow',
 'extrude','facility','daylight','buildings','mounts','scene','paving','snapping','slabs','handles',
 'strokepath','walkstroke'])require('../app/'+file)
const W=AtlasWalkStroke,G=AtlasGround,C=AtlasConstraints
const paving='sidewalk.paving',ROAD='road.straight'
function item(id,code,[x,y,z=0],rotation=0,options={}){
 const {version,sha256}=ATLAS.items[code]
 return {...R.create(id,code,x,y,rotation,z,options),version,sha256}
}
const road=(id,at,rotation,lengthMm,options={})=>item(id,ROAD,at,rotation,{lengthMm,...options})
const walk=(id,at,rotation=0,options={})=>item(id,paving,at,rotation,options)
// One sample every 400 mm along the given corners, like a real pointer.
function draw(objects,points,{options={},rotation=0,...rest}={}){
 const state=W.start(objects,walk('new',points[0],rotation,options),points[0],
  {slack:1700,step:100,corners:G.context(objects).network.corners,bends:G.context(objects).network.bends,...rest})
 for(let i=1;i<points.length;i++){
  const [p,q]=[points[i-1],points[i]],n=Math.max(1,Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])/400))
  for(let k=1;k<=n;k++){W.extend(state,p.map((v,j)=>v+(q[j]-v)*k/n));W.plan(state)}
 }
 return W.plan(state)
}
const boxes=plan=>plan.tiles.map(C.bounds)
const hull=rows=>[0,1,2,3].map(i=>(i<2?Math.min:Math.max)(...rows.map(b=>b[i])))
const size=b=>(b[2]-b[0])*(b[3]-b[1])
const meet=(a,b)=>Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]))
const total=rows=>rows.reduce((sum,b)=>sum+size(b),0)
const ring=(cells,name)=>{
 const [l,t,r,b]=hull(cells)
 assert.equal(total(cells),(r-l)*(b-t)-(r-l-6000)*(b-t-6000),name)
}
let count=0
const add=(objects,plan)=>objects.concat(plan.tiles.map(o=>item('n'+ ++count,paving,o.position,o.rotation,o.options)))
// Cells never lie on each other, on a street or a building, and they reopen.
function sound(objects,plan){
 const rows=boxes(plan)
 for(const [i,b] of rows.entries()){
  for(const other of rows.slice(0,i))assert.ok(meet(b,other)<1000,'cells overlap')
  for(const o of objects){
   if(o.options.site!==plan.tiles[i].options.site&&o.code===paving||plan.tiles[i].options.site&&o.code!==paving)continue
   if([ROAD,paving].includes(o.code)||C.isBuilding(o))assert.ok(meet(b,C.bounds(o))<1000,'on '+o.instanceId)
  }
 }
 const next=add(objects,plan)
 assert.deepEqual(AtlasScene.decode({...ATLAS.scene,objects:next}).objects,next)
 for(const o of next.slice(objects.length))assert.equal(C.check(objects,null,o),null)
 return next
}

// A straight drag in any direction is one straight strip along its nearer axis:
// about as long as the hand went that way, 3 m wide and under the press.
for(let angle=0;angle<360;angle+=15)for(const length of [4000,9500,26000]){
 const p=[120,-340],q=p.map((v,i)=>v+Math.round(length*(i?Math.sin:Math.cos)(angle*Math.PI/180)))
 const plan=draw([],[p,q])
 sound([],plan)
 const far=q.map((v,i)=>Math.abs(v-p[i])),along=Math.max(...far),wide=[0,1].map(u=>new Set(boxes(plan).map(b=>b[1-u])).size===1),u=length<4500||wide[0]!==wide[1]?wide[far[1]>far[0]?1:0]?far[1]>far[0]?1:0:wide[1]?1:0:far[1]>far[0]?1:0
 assert.equal(new Set(boxes(plan).map(b=>b[1-u])).size,1,'one straight strip '+angle+' '+length)
 q[1-u]=p[1-u]
 assert.ok(total(boxes(plan))/1e6>.75*3*(along/1000)&&total(boxes(plan))/1e6<3*(along/1000)+20,angle+' '+length)
 for(const at of [p,q])assert.ok(boxes(plan).some(b=>at.every((v,i)=>v>=b[i]-1700&&v<=b[i+2]+1700)),angle+' '+length)
 assert.ok(plan.tiles.every(o=>o.options.repeat===1&&!o.options.lengthMm))
}
// A click is one cell. Its position follows the snap step and Alt keeps it free.
assert.deepEqual(boxes(draw([],[[640,-220]])),[[-900,-1700,2100,1300]])
assert.deepEqual(boxes(draw([],[[640,-220]],{step:1200})),[[-300,-1500,2700,1500]])
// A strip keeps its middle on a coarse grid and is still made of whole cells.
for(const step of [100,300,600,1200]){
 const list=boxes(draw([],[[-12000,0],[12000,0]],{step}))
 assert.equal(list.length,9,step+' mm grid')
 assert.ok(list.every(b=>b[1]===-1500&&b[3]===1500),step+' mm grid')
}
assert.deepEqual(boxes(draw([],[[641,-223]],{snap:false})),[[-859,-1723,2141,1277]])
// The plan depends on the path only: drawing back undraws, and it is repeatable.
{
 const there=draw([],[[0,0],[12000,0]]),back=draw([],[[0,0],[21000,0],[12000,0]])
 assert.deepEqual(back.tiles,there.tiles)
 assert.equal(draw([],[[0,0],[21000,0],[200,0]]).tiles.length,1)
}
// A fast flick has two samples only and still gives a complete strip.
{
 const state=W.start([],walk('new',[0,0]),[0,0],{slack:1700})
 W.extend(state,[42000,300])
 assert.equal(W.plan(state).tiles.length,15)
}

for(const turn of [0,90,180,270]){
 const at=([x,y])=>R.rot([x,y,0],turn).slice(0,2),line=points=>points.map(at)
 // Boxes in the frame of the unrotated scene.
 const local=plan=>plan.tiles.map(o=>{
  const b=C.bounds(o),[x,y]=R.rot([b[0],b[1],0],-turn),[u,v]=R.rot([b[2],b[3],0],-turn)
  return [Math.min(x,u),Math.min(y,v),Math.max(x,u),Math.max(y,v)].map(n=>Math.round(n)||0)
 })
 const main=road('main',at([0,0]),turn,60000)
 // Pressed beside the street, on the kerb or in the lane, straight or drifting.
 for(const side of [1,-1])for(const from of [-3000,-1500,0,900,1500,2500])for(const to of [-3000,0,1500,2500]){
  const plan=draw([main],line([[-9000,side*(3600+from)],[9000,side*(3600+to)]]))
  sound([main],plan)
  if((from+to)/2< -2500)continue
  for(const b of local(plan))assert.deepEqual([b[1],b[3]],side>0?[3600,6600]:[-6600,-3600],turn+' '+side+' '+from+' '+to)
  const [l,,r]=hull(local(plan))
  assert.ok(l<=-9000&&r>=9000&&r-l<=24000)
 }
 // Far away from the kerb the strip stays where the hand is.
 assert.deepEqual(hull(local(draw([main],line([[-9000,9100],[9000,9100]])))).filter((_,i)=>i%2),[7600,10600])
 // A click in the lane goes to the kerb beside it, in the middle it does not.
 assert.deepEqual(local(draw([main],line([[60,2800]])))[0].filter((_,i)=>i%2),[3600,6600])
 const wide=road('wide',at([0,0]),turn,60000,{roadWidthMm:19200})
 assert.deepEqual(draw([wide],line([[0,0]])).issue,{asphalt:true})

 // A side street cuts the strip from kerb to kerb and it goes on behind it.
 const side=road('side',at([0,15600]),(turn+90)%360,24000),tee=[main,side]
 let plan=draw(tee,line([[-14000,5300],[14000,4800]]))
 let rows=sound(tee,plan)
 assert.equal(local(plan).filter(b=>b[2]<=-3600).length,4)
 assert.equal(local(plan).filter(b=>b[0]>=3600).length,4)
 assert.ok(local(plan).some(b=>b[2]===-3600)&&local(plan).some(b=>b[0]===3600))
 // Stopping in front of it keeps the near side only, flush with its kerb.
 plan=draw(tee,line([[-14000,5300],[-1500,5300]]))
 assert.deepEqual(hull(local(plan)),[-15600,3600,-3600,6600])
 // Along the side street the same stroke turns at the corner without a gap.
 plan=draw(tee,line([[-5000,22000],[-5200,5000],[-15000,5100]]))
 sound(tee,plan)
 assert.equal(total(local(plan)),9e6*plan.tiles.length)
 assert.ok(local(plan).some(b=>b[2]===-3600&&b[1]===3600))
 // The other side of the same corner joins what is already there.
 plan=draw(rows,line([[-5000,21000],[-5000,8600]]))
 rows=sound(rows,plan)
 assert.deepEqual([hull(local(plan))[1],hull(local(plan))[2]],[6600,-3600])

 // Both sides of a bend: flush with all four kerbs and closed at the corner.
 const bend=[road('a',at([-12000,0]),turn,31200),road('b',at([0,12000]),(turn+90)%360,31200)]
 for(const j of [0,700,-700]){
  const inner=draw(bend,line([[-16000+j,5100-j],[-5100-j,5100+j],[-5100+j,16000]]))
  let next=sound(bend,inner)
  const outer=draw(next,line([[-16000,-5100+j],[5100+j,-5100-j],[5100-j,16000+j]]))
  next=sound(next,outer)
  assert.ok(local(inner).some(b=>b.join()==='-6600,3600,-3600,6600'))
  assert.ok(local(outer).some(b=>b[0]<=3600&&b[2]===6600&&b[1]===-6600))
  for(const b of local(inner))assert.ok(b[1]===3600||b[2]===-3600)
  for(const b of local(outer))assert.ok(b[3]===-3600||b[0]===3600)
 }

 // A building is left out, the rest is laid. A small yard narrows the strip.
 const house=item('house','building.house',at([0,8600]),turn),hb=C.bounds(house)
 plan=draw([main,house],line([[-15000,5100],[15000,5100]]))
 sound([main,house],plan)
 assert.deepEqual(plan.skipped.map(s=>s.id),['house'])
 assert.ok(meet(plan.skipped[0].box,hb)>0)
 assert.ok(local(plan).some(b=>b[2]<0)&&local(plan).some(b=>b[0]>0))
 const depth=[1,3].map(i=>Math.round(R.rot([hb[i-1],hb[i],0],-turn)[1])).sort((a,b)=>a-b)[0]
 const back=item('back','building.house',at([0,8600+3600+2300-depth]),turn)
 plan=draw([main,back],line([[-2000,4600],[2000,4600]]))
 sound([main,back],plan)
 assert.deepEqual(hull(local(plan)).filter((_,i)=>i%2),[3600,5900])
 assert.deepEqual(plan.skipped,[])
 const inside=draw([house],line([[0,8600]]))
 assert.deepEqual(inside.issue,{blockerId:'house',solid:true})

 // An old strip that keeps off the kerb: the stroke closes the gap exactly.
 for(const gap of [100,340,1500,1799,1800,2450,2900]){
  const old=[-2,-1,0,1,2].map(i=>walk('o'+i,at([i*3000,3600+gap+1500]),turn))
  const scene=[main,...old]
  plan=draw(scene,line([[-7000,3600+gap/2],[7000,3600+gap/2]]))
  sound(scene,plan)
  assert.deepEqual(hull(local(plan)),[-7500,3600,7500,3600+gap],turn+' '+gap)
  assert.equal(total(local(plan)),15000*gap)
  // Afterwards the same stroke finds nothing to do.
  assert.deepEqual(draw(add(scene,plan),line([[-7000,3600+gap/2],[7000,3600+gap/2]])).issue,{existing:true})
 }
 // A hole of an odd length between two walks takes one fitting cell.
 for(const hole of [400,1300,3000,4100]){
  const scene=[main,walk('l',at([-1500,5100]),turn),walk('r',at([hole+1500,5100]),turn)]
  plan=draw(scene,line([[hole/2,5000]]))
  assert.deepEqual(local(plan),[[0,3600,hole,6600]])
  sound(scene,plan)
 }
 // Going on from the end of a strip keeps its row, its grid and its width.
 for(const width of [1800,4500]){
  const old=walk('old',at([0,3600+width/2]),turn,{walkWidthMm:width,repeat:3})
  plan=draw([main,old],line([[4200,3600+width/2],[12500,3600+width/2]]))
  assert.deepEqual(hull(local(plan)),[4500,3600,13500,3600+width])
  assert.ok(plan.tiles.every(o=>o.options.walkWidthMm===width))
 }
 // The second row lies against the first one.
 plan=draw(rows,line([[-14000,8300],[-9000,8300]]))
 assert.deepEqual(hull(local(plan)).filter((_,i)=>i%2),[6600,9600])
 // Repainting lays nothing twice.
 assert.deepEqual(draw(rows,line([[-13000,5100],[-6000,5100]])).issue,{existing:true})
}

// With an unsteady hand four strokes make a clean ring: no gap, no stub. So
// does a single one around the block, wherever it begins and whichever way.
{
 let seed=9
 const shake=n=>{seed=(seed*1103515245+12345)&0x7fffffff;return Math.round((seed/0x7fffffff*2-1)*n)}
 for(let run=0;run<60;run++){
  const x=9000+shake(3000),y=8000+shake(2500),c=[[-x,-y],[x,-y],[x,y],[-x,y]]
  let rows=[]
  for(let i=0;i<4;i++)rows=sound(rows,draw(rows,[c[i],c[(i+1)%4]].map(p=>p.map(v=>v+shake(700)))))
  ring(rows.map(C.bounds),'ring '+run)
  const dir=run%4<2?1:-1,at=k=>c[(k*dir+8)%4],mid=at(0).map((v,i)=>v+(at(1)[i]-v)*(run%2?.2+run/100:0))
  const once=draw([],[mid,at(1),at(2),at(3),at(4),mid].map(p=>p.map(v=>v+shake(1100))))
  sound([],once)
  ring(boxes(once),'one stroke '+run)
 }
 for(const d of [5000,6000,8000,10000])for(let from=0;from<8;from++){
  const turn=Array.from({length:41},(_,i)=>(from/8+i/40)*2*Math.PI).map(a=>[Math.cos(a)*d/2,Math.sin(a)*d/2])
  const cells=boxes(draw([],turn)),[l,t,r,b]=hull(cells)
  assert.ok(Math.min(r-l,b-t)>=d-2000&&Math.max(r-l,b-t)<=d+4100,'circle '+d+' '+[l,t,r,b])
  for(const p of turn)assert.ok(cells.some(q=>p.every((v,i)=>v>=q[i]-700&&v<=q[i+2]+700)),'circle '+d+' loses the hand')
 }
}
// The kerb around a wide junction is complete, also behind the first row.
for(const [roadClass,widths] of [['local',[6000,7200,13200,19200]],['collector',[7200,19200]],['minor',[7200,13200]],['major',[7200,9600,19200]]]){
 for(const roadWidthMm of widths){
  const rows=[road('h',[0,0],0,80000,{roadClass,roadWidthMm}),road('v',[0,0],90,80000,{roadClass,roadWidthMm})]
  const {corners}=G.context(rows).network,k=roadWidthMm/2+1500,radius=corners[0].r
  const plan=draw(rows,[[k+24000,k],[k,k],[k,k+24000]])
  sound(rows,plan)
  let length=0
  for(const o of plan.tiles){
   const [l,t,r,b]=C.bounds(o),turned=o.rotation%180
   for(const {rim} of AtlasSideCorners.curbs(AtlasSideCorners.local(o,corners),(turned?b-t:r-l)/2,(turned?r-l:b-t)/2))
    for(let i=1;i<rim.length;i++)length+=Math.hypot(...rim[i].map((v,j)=>v-rim[i-1][j]))
  }
  assert.ok(Math.abs(length-radius*Math.PI/2)<4,roadClass+' '+roadWidthMm+' '+length)
  // Cells that nobody could see or select are not created.
  const next=add(rows,plan)
  assert.equal(G.context(next).network.covered.size,0)
 }
}

// An area and a lot fill the dragged rectangle from the pressed corner.
for(const site of [false,true])for(const [w,h] of [[9000,6000],[-9000,6000],[12400,-8000],[-16000,-3500]]){
 const options=site?{site:true}:{},plan=draw([],[[100,200],[100+w,200+h]],{options,area:true})
 sound([],plan)
 const b=hull(boxes(plan)),want=[w,h].map(n=>Math.sign(n)*3000*Math.round(Math.abs(n)/3000))
 assert.deepEqual(b,[Math.min(100,100+want[0]),Math.min(200,200+want[1]),Math.max(100,100+want[0]),Math.max(200,200+want[1])])
 assert.equal(total(boxes(plan)),size(b))
 assert.deepEqual(plan.box,b)
 if(site)assert.equal(plan.tiles.length,Math.abs(want[1])/3000)
}
// R turns the rows of an area. A strip and a single row keep their own length.
for(const rotation of [0,90]){
 const turns=(points,options)=>[...new Set(draw([],points,{rotation,...options}).tiles.map(o=>o.rotation))]
 assert.deepEqual(turns([[0,0],[9000,6000]],{area:true}),[rotation])
 assert.deepEqual(turns([[0,0],[9000,2000]],{area:true}),[0])
 assert.deepEqual(turns([[0,0],[2000,9000]],{area:true}),[90])
 assert.deepEqual(turns([[0,0],[9000,0]]),[0])
 assert.deepEqual(turns([[0,0],[0,9000]]),[90])
 assert.deepEqual(turns([[0,0]]),[rotation])
}
{
 // Edges of a lot go to a kerb, a walk or another lot close to the release.
 const main=road('main',[0,0],0,60000),strip=[-2,-1,0,1,2].map(i=>walk('w'+i,[i*3000,5100]))
 for(const off of [-1200,-300,0,400,1200])for(const [scene,edge] of [[[main],3600],[[main,...strip],6600],[[walk('lot',[0,20000],0,{site:true,repeat:6})],18500]]){
  const far=edge===18500?edge-11000:edge+11300
  const plan=draw(scene,[[-6000,far],[6000,edge+off]],{options:{site:true}})
  const b=hull(boxes(plan))
  sound(scene,plan)
  assert.equal(edge===18500?b[3]:b[1],edge,edge+' '+off)
  assert.equal(total(boxes(plan)),size(b))
 }
 // Lots run on under streets and walks, never under each other.
 const plan=draw([main,...strip],[[-12000,-9000],[12000,12000]],{options:{site:true}})
 assert.equal(total(boxes(plan)),24e3*21e3)
 assert.equal(plan.issue,null)
 const old=walk('lot',[0,0],0,{site:true,repeat:2}),around=draw([old],[[-6000,-6000],[6000,6000]],{options:{site:true}})
 sound([old],around)
 assert.equal(total(boxes(around))+size(C.bounds(old)),144e6)
 assert.deepEqual(draw([old],[[-1000,-500],[1000,500]],{options:{site:true}}).issue,{existing:true})
 // An area of sidewalk leaves out streets, buildings and what is there.
 const house=item('house','building.house',[-9000,14000]),scene=[main,...strip,house]
 const area=draw(scene,[[-18000,3600],[12000,21600]],{area:true})
 sound(scene,area)
 assert.deepEqual(area.skipped.map(s=>s.id),['house'])
 assert.equal(total(boxes(area)),30e3*18e3-total(strip.map(C.bounds))-meet(C.bounds(house),[-18000,3600,12000,21600]))
}
// A lot that is moved meets its neighbours with its outline, whichever row the
// hand holds. A street cuts it, and on another lot it either stops or joins it.
{
 const main=road('main',[0,0],0,60000),strip=[-2,-1,0,1,2].map(i=>walk('w'+i,[i*3000,5100]))
 const lot=[0,1,2].map(i=>walk('l'+i,[300,20000+3000*i],0,{site:true,repeat:4})),start=hull(lot.map(C.bounds))
 for(const [scene,edge,label] of [[[main],3600,'차도에 맞춤'],[[main,...strip],6600,'보도에 맞춤']])for(const off of [-1000,-300,0,250,1000]){
  const {shift,label:text}=W.dock(lot,[0,edge+off-start[1]],scene,{reach:1100})
  assert.equal(start[1]+shift[1],edge)
  assert.equal(text,label)
 }
 // Beside a walk its ends line up with those of the walk, not with the joints
 // between its cells.
 assert.deepEqual(W.dock(lot,[1500,6900-start[1]],[main,...strip],{reach:1100}).shift,[1200,6600-start[1]])
 const long=strip.concat([3,4].map(i=>walk('w'+i,[i*3000,5100])))
 assert.deepEqual(W.dock(lot,[900,6900-start[1]],[main,...long],{reach:1100}).shift,[900,6600-start[1]])
 const other=walk('other',[300,40000],0,{site:true,repeat:6})
 for(const over of [-900,0,900,1400]){
  const {shift,label}=W.dock(lot,[0,38500+over-start[3]],[other],{reach:1000})
  assert.equal(start[3]+shift[1],38500)
  assert.equal(label,'대지에 맞춤')
 }
 // Farther inside another lot the hand decides, and the two become one.
 assert.equal(W.dock(lot,[0,38500+2500-start[3]],[other],{reach:1000}).shift[1],41000-start[3])
 assert.equal(W.dock(lot,[0,44000-start[3]],[other,walk('o2',[300,43000],0,{site:true,repeat:6})],{reach:1000}).shift[1],44000-start[3])
 // Away from everything its corner goes to the snap grid.
 assert.deepEqual(W.dock(lot,[130,270],[main],{step:1000,reach:1100}).shift,[-300,500])
 assert.equal(W.dock(lot,[130,270],[main],{step:1000,reach:1100}).label,'')
}
// Strips, areas and scribbles drawn close together, as in a scene that is being
// worked on. Every stroke keeps the rules above or gives a reason to lay nothing.
{
 let seed=9,strokes=0
 const random=()=>(seed=(Math.imul(seed,1103515245)+12345)&0x7fffffff)/0x7fffffff
 const between=(a,b)=>a+(b-a)*random(),any=list=>list[Math.floor(random()*list.length)]
 for(let scene=0;scene<60;scene++){
  const rows=[]
  for(let i=Math.floor(between(0,4));i>0;i--){
   const o=road('street'+i,[0,1].map(()=>Math.round(between(-150,150))*100),any([0,90]),any([24000,43200]),{roadWidthMm:any([5400,7200,10800])})
   if(!rows.some(r=>r.rotation===o.rotation&&meet(C.bounds(r),C.bounds(o))))rows.push(o)
  }
  let objects=rows
  for(let i=0;i<12;i++){
   const points=[[between(-15000,15000),between(-15000,15000)]]
   for(let k=Math.floor(between(0,6));k>0;k--){
    const p=points.at(-1).slice(),u=any([0,1])
    p[u]+=between(-18000,18000)
    p[1-u]+=between(-900,900)
    points.push(p)
   }
   const plan=draw(objects,points,{area:random()<.2,snap:random()<.9,slack:any([400,1700,3000])})
   assert.ok(plan.tiles.length||plan.issue,'no reason given at '+points)
   objects=sound(objects,plan)
   strokes++
  }
 }
 assert.equal(strokes,720)
}

// Capacity: the plan stops at the limits of a scene and says so.
{
 const rows=Array.from({length:2997},(_,i)=>item('p'+i,'people.walking',[i*10,90000]))
 const plan=draw(rows,[[0,0],[30000,0]])
 assert.equal(plan.tiles.length,3)
 assert.deepEqual(plan.issue,{full:true})
 assert.deepEqual(draw([],[[0,0],[400000,400000]],{options:{site:true}}).issue,{full:true})
}
// Options and colours belong to each cell, the seed stays as it was.
{
 const seed=walk('new',[0,0],0,{walkHeightMm:100}),ink={fill:'#bdd6c5'}
 seed.ink=ink
 const state=W.start([],seed,[0,0],{slack:1700}),before=JSON.stringify(seed)
 W.extend(state,[9000,0])
 const {tiles}=W.plan(state)
 tiles[0].ink.fill='#fff';tiles[0].options.walkHeightMm=0
 assert.equal(tiles[1].options.walkHeightMm,100)
 assert.deepEqual(tiles[1].ink,ink)
 assert.ok(tiles.every(o=>!Object.hasOwn(o,'instanceId')))
 assert.equal(JSON.stringify(seed),before)
}
// Between two walks, or a walk and a lot, there is a gap of any width. A press
// in it fills one cell from side to side, a stroke fills it as far as the walks
// go, in both directions of the plan, with both brushes and either way of drawing.
for(const turn of [0,90])for(const gap of [130,400,728,1370,1799,2100,2550,2900])for(const pair of ['ww','wl','ll']){
 const at=([x,y])=>turn?[-y,x]:[x,y],site=k=>pair[k]==='l'?{site:true}:{}
 const scene=[walk('a',at([0,0]),turn,{repeat:5,...site(0)}),walk('b',at([0,3000+gap]),turn,{repeat:5,...site(1)})]
 const mid=1500+gap/2,brushes=pair==='ww'?[[{},{area:true}],[{},{}]]:pair==='wl'?[[{},{area:true}],[{},{}],[{site:true},{}]]:[[{site:true},{}]]
 for(const [options,mode] of brushes){
  const back=b=>turn?[b[1],-b[2],b[3],-b[0]]:b,name=[turn,gap,pair,JSON.stringify([options,mode])].join(' ')
  const filled=(from,to)=>hull(boxes(draw(scene,[at([from,mid]),at([to,mid])],{options,...mode})).map(back))
  assert.deepEqual(filled(0,0),[-1500,1500,1500,1500+gap],'press '+name)
  for(const [from,to] of [[-6900,6900],[7100,-7000]]){
   const plan=draw(scene,[at([from,mid]),at([to,mid])],{options,...mode})
   assert.deepEqual(hull(boxes(plan).map(back)),[-7500,1500,7500,1500+gap],'stroke '+name)
   assert.equal(total(boxes(plan)),15000*gap,name)
   sound(scene,plan)
  }
 }
}
// A lot drawn right behind a sidewalk ends where the sidewalk ends, both ways,
// but not at a joint between two of its cells.
for(const turn of [0,90])for(const cells of [1,5]){
 const at=([x,y])=>turn?[-y,x]:[x,y],scene=cells>1?[walk('a',at([0,0]),turn,{repeat:5})]:[-2,-1,0,1,2].map(i=>walk('a'+i,at([3000*i,0]),turn))
 const drawn=(p,q)=>hull(boxes(draw(scene,[at(p),at(q)],{options:{site:true}})).map(b=>turn?[b[1],-b[2],b[3],-b[0]]:b))
 assert.deepEqual(drawn([-6800,1800],[7100,9900]),[-7500,1500,7500,10500],'behind '+turn)
 assert.deepEqual(drawn([-4000,1800],[4900,9900]),[-4000,1500,5000,10500],'joints '+turn+' '+cells)
 assert.deepEqual(drawn([-6000,1500],[6000,10500]),[-6000,1500,6000,10500],'the hand is far from the end '+turn)
}
// Drawn along a street, an area and a lot are one row at its kerb: from right beside it
// however far the hand drifts onto the asphalt, back again, and on both sides.
for(const turn of [0,90,180,270])for(const site of [false,true])for(const start of [200,300,600,1000,1400])for(const drift of [500,1000,1600,2400,3300])for(const back of [false,true]){
 const at=p=>R.rot(p,turn).slice(0,2).map(Math.round),main=road('main',[0,0],turn,60000),points=[[-9000,-3600-start],[9000,-3600+drift]].map(at)
 const plan=draw([main],back?points.reverse():points,site?{options:{site:true}}:{area:true}),name=[turn,site,start,drift,back].join()
 assert.ok(plan.tiles.length,'nothing laid '+name)
 const own=at([0,-1]),i=own[0]?0:1,s=own[i],b=hull(boxes(plan))
 // On the side of the street it ends exactly at the kerb. A lot may run on below it.
 const kerb=s>0?b[i]:-b[i+2],far=s>0?b[i+2]:-b[i]
 assert.ok(site?kerb<=3600:kerb===3600,'a gap at the kerb '+name)
 assert.ok(far>=5000,'what is seen is a strip of ground '+name)
 if(start+drift<=3000)assert.deepEqual([kerb,far],[3600,6600],name)
 if(!site)sound([main],plan)
}
// Begun on a sidewalk or right beside it, a lot ends at the lot next to it and not at
// a joint between two slabs that lies a little before it.
for(const turn of [0,90])for(const off of [-80,-30,0,40,90])for(const x of [-1200,0,900]){
 const at=([x,y])=>turn?[-y,x]:[x,y],first=walk('lot',at([0,0]),turn,{site:true,repeat:6}),path=[0,1,2,3,4,5].map(i=>walk('w'+i,at([0,-8900+3000*i]),90+turn))
 const b=hull(boxes(draw([first,...path],[at([x,1500+100+off]),at([x+9000,10400])],{options:{site:true}})).map(b=>turn?[b[1],-b[2],b[3],-b[0]]:b))
 assert.equal(b[1],1500,[turn,off,x].join())
}
// The bare ground outside a bend. One press covers all of it, for a lot below the edge
// of the street and for a walk with a strip along both streets. Drawn away from the
// corner or back to it, the ground comes along.
for(const turn of [0,90,180,270])for(const width of [6000,7200,12000]){
 const at=p=>R.rot(p,turn).slice(0,2).map(Math.round),h=width/2,b=[...at([h,-h]),...at([h,-h])]
 const streets=[road('in',at([h-15000,0]),turn,30000,{roadWidthMm:width}),road('out',at([0,15000-h]),(90+turn)%360,30000,{roadWidthMm:width})]
 const [c]=G.context(streets).network.bends,wedge=(1-Math.PI/4)*c.a*c.b,area=polygons=>polygons.reduce((sum,ring)=>sum+Math.abs(ring.reduce((n,[x,y],i)=>{const [u,v]=ring[(i+1)%ring.length];return n+x*v-y*u},0))/2,0)
 const show=objects=>{const {plots}=G.context(objects);return objects.filter(AtlasPlots.isLot).flatMap(o=>plots.get(o.instanceId))}
 assert.equal(b[0],c.x+c.sx*c.a)
 for(const depth of [250,900,c.a*.24])for(const options of [{},{site:true}])for(const mode of options.site?[{}]:[{},{area:true}]){
  const p=at([h-depth,-h+depth]),name=[turn,width,depth,JSON.stringify([options,mode])].join()
  const press=draw(streets,[p],{options,...mode}),next=add(streets,press)
  assert.ok(press.tiles.length&&!press.issue,'refused '+name)
  assert.deepEqual(AtlasScene.decode({...ATLAS.scene,objects:next}).objects,next)
  if(options.site)assert.ok(Math.abs(area(AtlasPlots.trace(show(next)).rings)-wedge)<wedge*.01,'the whole ground '+name)
  else{
   sound(streets,press)
   assert.deepEqual(G.context(next).network.bends[0].paved?.reach,[c.a,c.b],'paved up to the curve '+name)
  }
  assert.ok(G.surface(next,[...p,0]).z===150,name)
  // Pressed again there is nothing left to lay.
  assert.equal(draw(next,[p],{options,...mode}).tiles.length,0,'twice '+name)
  if(!options.site&&!mode.area)continue
  const far=at([h+9000,-h-9000])
  for(const path of [[p,far],[far,p]]){
   const drawn=draw(streets,path,{options,...mode}),all=add(streets,drawn),spot=at([h-c.a*.2,-h+c.a*.2])
   assert.ok(drawn.tiles.length&&!drawn.issue,name)
   assert.equal(G.surface(all,[...spot,0]).z,150,'the corner comes along '+name)
   assert.equal(G.surface(all,[...at([h+8000,-h-8000]),0]).z,150,name)
  }
 }
}
console.log('PASS strips along the hand, kerbs, side streets, bends, rings, gaps, buildings, wide returns, areas, lots and limits, strips beside a kerb, corners of bends')
