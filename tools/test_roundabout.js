// node tools/test_roundabout.js
// A roundabout: which way traffic goes, files of before, its size for a street,
// how streets end at it when the size changes, and who stands where on it.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','sizes','bearing','kits','levels','overpass','roundabout','avenue','contacts','striping','ground','slabs','junction','snapping','lots',
 'inks','extrude','facility','suncast','daylight','buildings','forecourt','access','constraints','plots','islands','assembly','cornercuts','intersections','frontage','mounts','roadjoins',
 'sidecorners','paving','handles','alignment','scene','strokepath','roadstroke','setfit','modules','maporient','shelves','palette','bendwalks','terraces'])require('../app/'+file)
const Ring=AtlasRoundabout,G=AtlasGround,S=AtlasSetFit,C=AtlasConstraints,{rot}=R
const item=(id,code,x,y,z=0,rotation=0,options={})=>{
 const {version,sha256}=ATLAS.items[code]
 return {...R.create(id,code,x,y,rotation,z,options),version,sha256}
}
const open=objects=>AtlasScene.decode({...ATLAS.scene,objects}).objects
let n=0
const fresh=()=>'new'+n++
const street=(id,x,y,rotation,lengthMm,roadWidthMm=7200)=>item(id,'road.straight',x,y,0,rotation,{lengthMm,roadWidthMm})
const cross=(a=7200,b=a)=>[street('h',0,0,0,100000,a),street('v',0,0,90,100000,b)]
const place=(objects,x=700,y=-900,options={ring:'auto'})=>{
 const {entry,issue}=S.snap(objects,item('set',Ring.CODE,x,y,0,0,options))
 return issue?{issue}:{entry,...S.plan(objects,entry,{fresh,slack:1})}
}
const change=(objects,to)=>{
 const origin=objects.find(Ring.is),entry=Ring.reshape(origin,to,G.context(objects).mouths.get(origin.instanceId))
 if(entry.message)return entry
 const ids=new Set([origin.instanceId,...C.trafficOn(objects,origin).map(o=>o.instanceId)])
 return S.plan(objects,entry,{origin,ids,fresh,slack:1000})
}
// Counter-clockwise on the screen, where x to y is clockwise.
const left=([x,y],[dx,dy])=>x*dy-y*dx<0

// 도로교통법 제25조의2제1항. The arrows of the old picture and of every size.
const old=item('old',Ring.CODE,0,0),arrows=R.expand(old).parts.filter(p=>p.code==='traffic_control.marking.arrow')
assert.equal(arrows.length,4)
for(const {position,rotation} of arrows)assert.ok(left(position,rot([1,0],rotation)))
const {style}=ATLAS.scene,ink=AtlasInks.effective(ATLAS.scene,Ring.CODE)
for(const ring of Object.keys(Ring.sizes))for(const angle of [45,135,200,315]){
 const {html,box}=Ring.draw({...old,options:{ring,roadWidthMm:Ring.sizes[ring].streets[0]}},angle,style,ink)
 assert.ok(!html.includes('NaN')&&box.every(Number.isFinite))
 const shafts=[...html.matchAll(/<path d="M([^"]*)Z"[^>]*data-ground="arrow-straight"/g)].map(m=>m[1].split('L').map(p=>p.split(' ').map(Number)))
 assert.equal(shafts.length,4*Ring.sizes[ring].lanes)
 for(const line of shafts)assert.ok(left(line[0],[0,1].map(i=>line[8][i]-line[0][i])),ring+' at '+angle)
}

// Every set of an older file opens with either of its older fingerprints. An old
// roundabout has no size and keeps its picture.
const before={
 'crossing.assembly':'3c87b62b231a8c6b16e9df27c0a9138983fd92438ff3ad46af62d4d1b4eb4743',
 'road.intersection.four_way':'547998bc72d98787e019285b6fd7a9527e93ff6f44cd5b1196b973e64db13c31',
 'road.intersection.three_way':'1bc7f9b5203d8f95316381be21a2a68c54f97275f657965f8fcb619b5fa03071',
 'road.intersection.roundabout':'e546a35dc92316a9eb4a8107689b524d744edd2cc10f62c7dcb8a10d9369116c',
 'road.intersection.irregular':'95e324a9cd58f0820775c559c56275aaa1ca9d007b22142b5fd3a4913400d96f',
 'crossing.refuge':'0cd6e78478749787211e2dae1615ab8e247b0df2c9080ab8690e030eb1fc0235',
 'traffic_control.signal.assembly':'74c0b7c9f4960dc833bb33c86ba90fdfbb439913cce41b3cd26640285e99be24',
 'transit.bus_stop.assembly':'79148c5870307db09e8bd0db0bfc7a61b8f70efbe362650a02121771df9d013f',
 'people.accompanied_child':'8bb91304ed628cf645bd4b11dcb163239b62d99969e21e7821dcc7e6ebca81a1'
}
for(const [code,sha256] of Object.entries(before)){
 const now=item('a',code,3000,4000,0,90)
 assert.deepEqual(open([{...now,sha256}]),open([now]),code)
 assert.throws(()=>open([{...now,sha256:'0'.repeat(64)}]),/버전/)
}
assert.ok(!Ring.is(old)&&S.shape(old).end===10800)
for(const options of [{ring:'huge'},{ring:'auto'},{ring:'small',legs:5},{ring:'small',roadWidthMm:19200},{ring:'double'},{ring:'small',armWidthsMm:[7200,7200]},{ring:'small',armWidthsMm:[7200,9600,7200,7200]},
 {ring:'small',armWalksMm:[3000,3000,3000,9000]}])
 assert.throws(()=>open([{...old,options}]),/회전교차로/)

// The size follows the street, and three streets get three arms.
const tee=[street('h',0,0,0,100000),street('v',0,28800,90,50400)]
for(const [objects,ring,legs] of [[cross(6000),'mini'],[cross(),'small'],[cross(9600),'single'],[cross(13200,7200),'double'],[tee,'small',3],[[],'small']]){
 const {entry,objects:scene}=place(objects),{end}=Ring.sizes[ring]
 assert.equal(entry.options.ring,ring)
 assert.equal(entry.options.legs,legs)
 if(objects.length)assert.deepEqual(entry.position,[0,0,0])
 assert.deepEqual(open(scene),scene,'saving changes nothing')
 // Streets end where the arms do.
 for(const o of scene.filter(o=>o.code==='road.straight')){
  const b=C.bounds(o),i=o.rotation%180?1:0
  assert.equal(Math.min(Math.abs(b[i]),Math.abs(b[i+2])),end)
 }
 assert.deepEqual(G.context(scene).mouths.get('set').map(m=>m.street),(legs?[0,1,2]:[0,1,2,3]).map(()=>objects.length>0))
}
// A house in the corner leaves room for a smaller one only.
const villa=item('villa','building.villa',18500,18500,0,0,AtlasLots.preset(AtlasLots.choice('building.villa')))
assert.equal(place([...cross(9600),villa]).entry.options.ring,'single')
assert.notEqual(place([...cross(9600),{...villa,position:[13500,13500,0]}]).entry.options.ring,'single')

// A tree may stand on the green of an island, but not where lorries drive.
for(const [ring,x,free] of [['small',0,false],['single',0,true],['single',7800,false],['double',2000,true]]){
 const objects=place([],0,0,{ring}).objects,tree=item('tree','landscape.tree',x,0,100)
 assert.equal(!C.check(objects,null,tree)&&!C.roadsideIssue(objects,[tree]),free,ring+' '+x)
}

// Another size cuts the streets again or lets them grow, and leads back.
{
 let scene=place(cross()).objects
 const first=scene
 for(const ring of ['single','mini','double','small']){
  const next=change(scene,{ring})
  assert.ok(!next.issue&&!next.message,ring)
  scene=next.objects
  const ends=scene.filter(o=>o.code==='road.straight').map(o=>C.bounds(o)).map(b=>Math.min(...b.map(Math.abs).filter(v=>v>10000)))
  assert.deepEqual(ends,[1,1,1,1].map(()=>Ring.sizes[ring].end))
 }
 const where=list=>list.filter(o=>o.code==='road.straight').map(o=>C.bounds(o).join()).sort()
 assert.deepEqual(where(scene),where(first))
 assert.deepEqual(scene.find(Ring.is).options,{ring:'small'})
 // An arm goes only where no street is.
 assert.match(change(scene,{legs:3}).message,/차도/)
 const entry=change(scene.filter(o=>o.code!=='road.straight'||o.position[0]>=0),{legs:3}).objects.find(Ring.is)
 assert.equal(entry.options.legs,3)
 assert.ok(S.shape(entry).arms.every(a=>a.u||a.s>0))
}

// Every arm is as wide as its street and the sidewalk as wide as the one that comes
// in. Whatever the size, no slab lies on another or on the set, and none is lost.
for(const [main,side,walk,across=walk] of [[7200,7200,3000],[13200,7200,3000],[7200,7200,4500],[13200,7200,4500,3000],[13200,9600,8000]]){
 const slabs=[],lay=(turn,half,other,walk)=>{
  for(const s of [-1,1])for(const t of [-1,1])for(let a=other;a<other+36000;a+=3000){
   const [x,y]=rot([t*(a+1500),s*(half+walk/2)],turn)
   slabs.push(item('w'+slabs.length,'sidewalk.paving',x,y,0,turn,{pavingGroup:'g',...(walk===3000?{}:{walkWidthMm:walk})}))
  }
 }
 lay(0,main/2,side/2+across,walk);lay(90,side/2,main/2,across)
 const paved=list=>list.filter(o=>o.code==='sidewalk.paving').map(o=>C.bounds(o)),area=b=>(b[2]-b[0])*(b[3]-b[1])
 const shared=(a,b)=>[0,1].reduce((n,i)=>n*Math.max(0,Math.min(a[i+2],b[i+2])-Math.max(a[i],b[i])),1)
 const before=paved(slabs).reduce((n,b)=>n+area(b),0)
 let scene=place([...cross(main,side),...slabs]).objects
 const first=scene.find(Ring.is).options
 assert.deepEqual(first.armWidthsMm,main===side?undefined:[main,side,main,side])
 assert.deepEqual(first.armWalksMm,walk>3000||across>3000?[walk,across,walk,across].map(w=>Math.min(w,6000)):undefined)
 for(const ring of ['mini','single','double','small',first.ring]){
  scene=change(scene,{ring}).objects
  const list=paved(scene),set=S.boxes(scene.find(Ring.is))
  list.forEach((a,i)=>assert.ok(!set.concat(list.slice(0,i)).some(b=>shared(a,b)>1),ring+' '+walk))
 }
 assert.deepEqual(scene.find(Ring.is).options,first)
 const lifted=paved(S.lift(scene,scene.find(Ring.is),fresh).objects)
 assert.ok(Math.abs(lifted.reduce((n,b)=>n+area(b),0)-before)<1e4,'all of the sidewalk is back')
}
// A street that is drawn towards an arm clicks to it, and one that is wider than the
// size allows does not pull the kerb off the ground of the set.
{
 const set=place(cross(13200,7200)).objects.find(Ring.is),{end}=Ring.sizes.double
 const near=AtlasSnap.resolve(street('n',400,end+10300,90,20000),[set],100)
 assert.deepEqual(near.position.slice(0,2),[0,end+10000])
 const wide=[13200,7200,13200,7200].map(w=>({half:w/2,street:true,walks:[3000,3000]}))
 const rim=Ring.outline({...set,options:{ring:'small'},mouths:wide}).filter(p=>Math.max(...p.map(Math.abs))>20000)
 assert.ok(rim.length&&rim.every(p=>Math.min(...p.map(Math.abs))<=7800))
}

// From one arm to the next the kerb, and the edge of the sidewalk behind it, bend one
// way only, whatever widths meet. Round a closed side they follow the ring.
{
 const turns=line=>{
  const list=line.filter((p,i)=>!i||Math.hypot(p[0]-line[i-1][0],p[1]-line[i-1][1])>50)
  return list.slice(1,-1).map((q,i)=>{
   const p=list[i],r=list[i+2],a=[q[0]-p[0],q[1]-p[1]],b=[r[0]-q[0],r[1]-q[1]]
   return Math.atan2(a[0]*b[1]-a[1]*b[0],a[0]*b[0]+a[1]*b[1])
  })
 }
 let least=Infinity
 for(const [ring,z] of Object.entries(Ring.sizes))for(const roadWidthMm of [6000,7200,8400,9600,13200,19200].filter(w=>Ring.fits(ring,w)))
  for(const arm of [roadWidthMm,4000,3000])for(const walk of [3000,4500,6000])for(const legs of [4,3]){
   const options={ring,roadWidthMm,...(legs===3?{legs}:{}),armWidthsMm:[roadWidthMm,arm,roadWidthMm,arm].slice(0,legs),armWalksMm:[walk,3000,walk,3000].slice(0,legs)}
   const f=Ring.frame({options}),name=JSON.stringify(options)
   for(const {line,arms} of f.corners)if((arms[1]-arms[0]+4)%legs===1&&!(legs===3&&arms[0]===2)){
    // Only a sidewalk that grows may bend back a little on its outer edge.
    assert.ok(Math.max(...turns(line.map(q=>q.p)))<.002,'kerb '+name)
    assert.ok(Math.max(...turns(line.map(q=>q.o)))<.1,'edge '+name)
    if(walk===3000)assert.ok(Math.max(...turns(line.map(q=>q.o)))<.002,'edge '+name)
    assert.ok(line.every(q=>Math.hypot(...q.p)>z.outer/2+499),'ring '+name)
   }
   for(const side of f.sides.flat()){
    least=Math.min(least,side.y(f.c1)-(side.lanes>1?z.split:0))
    assert.ok(side.line.every((q,i)=>!i||q.p[0]<=side.line[i-1].p[0]))
   }
  }
 assert.ok(least>1500)
}

// The ground on it, in every size: island, lanes, sidewalk and lowered kerbs.
for(const ring of Object.keys(Ring.sizes))for(const legs of [undefined,3])for(const rotation of [0,270]){
 const {outer,island,end,streets,apron}=Ring.sizes[ring],mm=Math.max(7200,streets[0])
 const o=item('r',Ring.CODE,1000,2000,0,rotation,{ring,...(legs?{legs}:{}),roadWidthMm:mm})
 const at=(x,y)=>rot([x,y],rotation).slice(0,2).map((v,i)=>v+o.position[i]),floor=(x,y)=>G.support(o,at(x,y))
 const mid=(outer+island)/4,K=outer/2+500
 assert.equal(floor(0,0).z,apron?250:100)
 assert.equal(floor(mid*.6,mid*.8).label,'차도')
 assert.equal(floor(K*.6+900,K*.8+1200).z,150)
 assert.equal(floor(end-100,mm/2+1500).label,'보도')
 assert.equal(floor(end+100,0),undefined)
 if(legs)assert.equal(floor(0,-K-1500).label,'보도')
 // A crossing starts 6 m behind the yield line. Its kerb is down to the street.
 const {checks}=Ring.expand(o).parts[0],ramps=checks.filter(q=>q.code==='curb.ramp')
 assert.equal(ramps.length,2*(legs||4))
 for(const q of ramps){
  const p=q.position.map((v,i)=>v-(o.position[i]||0)),across=Math.abs(p[0])>Math.abs(p[1])?1:0
  assert.equal(Math.abs(p[1-across])-outer/2,8100)
  p[across]-=900*Math.sign(p[across])
  assert.ok(G.support(o,p.map((v,i)=>v+(o.position[i]||0))).z<60)
 }
 const turn=(a,q)=>[q*Math.cos(a*Math.PI/180),q*Math.sin(a*Math.PI/180)]
 for(let a=0;a<360;a+=15){
  const p=turn(a,mid),{ring:round,heading}=Ring.lane(o,p.map((v,i)=>v+o.position[i]))
  assert.ok(round&&left(p,turn(heading,1)))
 }
 // What it takes from the lots below lies inside its round edge.
 for(const b of Ring.boxes(o)){
  assert.ok(b.every(v=>v%100===0))
  assert.ok((b[2]-b[0])*(b[3]-b[1])-Ring.covered(o,b)<5e4)
 }
}

// Cars in the way go round with the rest, and line up again without the ring.
{
 const cars=[item('car','vehicle.car',2000,1800),item('taxi','vehicle.taxi',-9000,-1800,0,180)],{objects,entry,shifted}=place([...cross(),...cars])
 assert.deepEqual(shifted.map(o=>o.instanceId).sort(),['car','taxi'])
 for(const o of objects.filter(C.traffic))assert.ok(Ring.drives(entry,o))
 assert.ok(!Ring.drives(entry,{...objects.find(o=>o.instanceId==='car'),rotation:90,options:{}}))
 const rest=S.lift(objects,objects.find(Ring.is),fresh).objects
 for(const o of rest.filter(C.traffic).filter(o=>rest.some(r=>r.code==='road.straight'&&C.trafficOn([r,o],r).length)))assert.equal(o.options.mapAngleDeg,undefined)
}
// The wall of a raised lot stands exactly where the sidewalk ends, in every size,
// with three arms and four, turned any way.
{
 const area=ring=>Math.abs(ring.reduce((n,[x,y],i)=>{const [u,v]=ring[(i+1)%ring.length];return n+x*v-y*u},0))/2
 const inside=(ring,[x,y])=>ring.reduce((odd,[a,b],i)=>{const [c,d]=ring[(i+1)%ring.length];return b>y!==d>y&&x<(c-a)*(y-b)/(d-b)+a?!odd:odd},false)
 const gap=(ring,[x,y])=>Math.min(...ring.map(([a,b],i)=>{
  const [c,d]=ring[(i+1)%ring.length],t=Math.max(0,Math.min(1,((x-a)*(c-a)+(y-b)*(d-b))/((c-a)**2+(d-b)**2||1)))
  return Math.hypot(x-a-t*(c-a),y-b-t*(d-b))
 }))
 let seed=7
 const random=()=>(seed=seed*16807%2147483647)/2147483647
 for(const [i,ring] of Object.keys(Ring.sizes).entries())for(const [legs,turn] of [[4,0],[3,i*90],[3,i*90+180]]){
  const options={ring,legs,roadWidthMm:Ring.sizes[ring].streets[0]},set=item('r',Ring.CODE,0,0,0,turn%360,options),W=11000,N=Math.ceil(Ring.sizes[ring].end/W)+1,lots=[]
  for(let i=-N;i<N;i++)for(let j=-N;j<N;j++)lots.push(item('l'+i+'_'+j,'sidewalk.paving',(i+.5)*W,(j+.5)*W,0,0,{site:true,pavingGroup:'g',lengthMm:W,walkWidthMm:W,walkHeightMm:2000}))
  const objects=[set,...lots],plan=G.context(objects),edge=Ring.outline(set),blocks=[...plan.terraces.values()].flat(),name=[ring,legs,turn].join(' ')
  // As much ground as there is around the set.
  const ground=blocks.reduce((n,{options:{lengthMm:w,walkWidthMm:h},mask})=>{
   const sides=[[-w,-h],[w,-h],[w,h],[-w,h]].map(p=>p.map(n=>n/2))
   return n+area(mask?.round?AtlasBendWalks.clip(sides,mask.round):sides)
  },0)
  assert.ok(Math.abs(ground+area(edge)-4*N*N*W*W)<2e5,name+' '+Math.round(ground+area(edge)-4*N*N*W*W))
  for(let k=0;k<60;k++){
   const p=[0,1].map(()=>(random()-.5)*2*N*W)
   if(gap(edge,p)>30)assert.equal(G.surface(objects,[...p,0],null,plan).z===2000,!inside(edge,p),name+' '+p)
  }
 }
}

console.log('Roundabout: counter-clockwise, older files, sizes for streets, resizing, floors and cars')
