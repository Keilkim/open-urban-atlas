// node tools/test_streams.js
// A stream cuts the lots it runs through, is crossed by bridges, passes what
// cannot be a bridge, and everyone stays on their own level.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','sizes','bearing','kits','levels','overpass','streams','avenue','contacts','striping','ground','slabs','junction','snapping','lots',
 'inks','extrude','facility','daylight','buildings','forecourt','access','constraints','plots','terraces','openings','streamart','islands','assembly','cornercuts','intersections','frontage','mounts','roadjoins',
 'sidecorners','paving','handles','alignment','scene','strokepath','roadstroke','walkstroke','setfit','freespot','streamplan'])require('../app/'+file)
const G=AtlasGround,L=AtlasLevels,P=AtlasPlots,C=AtlasConstraints,B=AtlasBearing,S=AtlasStreams
const item=(id,code,[x,y,z=0],rotation=0,options={})=>{
 const {version,sha256}=ATLAS.items[code]
 return {...R.create(id,code,x,y,rotation,z,options),version,sha256}
}
const lot=(id,x,y)=>item(id,'sidewalk.paving',[x,y],0,{repeat:10,walkWidthMm:3000,site:true,pavingGroup:'lot'})
const lots=Array.from({length:10},(_,i)=>lot('lot'+i,0,-13500+3000*i))
const stream=(at=[0,1000],rotation=0,options={})=>item('stream','water.stream',at,rotation,options)
const street=(at,rotation,lengthMm=50000)=>item('road','road.straight',at,rotation,{lengthMm,roadWidthMm:7200})
const walkway=(id,at,rotation,repeat=12,walkWidthMm=2000)=>item(id,'sidewalk.paving',at,rotation,{repeat,walkWidthMm,walkHeightMm:150})
let made=0
const fresh=()=>'new-'+ ++made
const ids=list=>list.map(o=>o.instanceId)
const left=objects=>[...G.context(objects).plots.values()].flat().map(p=>p.box)
const total=rows=>rows.reduce((n,b)=>n+(b[2]-b[0])*(b[3]-b[1]),0)/1e6

// The lot opens where the stream runs and closes when it moves on.
const river=stream(),box=C.bounds(river)
assert.deepEqual(box,[-15000,-7000,15000,9000])
assert.equal(total(left(lots)),900)
assert.equal(total(left(lots.concat(river))),900-30*16)
assert.ok(left(lots.concat(river)).every(b=>!P.meet(b,box)))
assert.equal(total(left(lots.concat(stream([0,40000])))),900)
assert.equal(total(left(lots.concat(stream([0,0],90)))),900-30*16)
// A strip under one metre between the stream and the edge of the lot is no ground.
assert.equal(total(left(lots.concat(stream([0,6500])))),900-30*16.5)
assert.equal(total(left(lots.concat(stream([0,6000])))),900-30*16)

// A street that crosses is a bridge: whole, not refused, and it refuses nothing.
const road=street([4000,0],90),walk=walkway('walk',[8600,0],90)
const plain=G.context([road]).network,over=G.context(lots.concat(river,road)).network
assert.deepEqual(over.byId.get('road'),plain.byId.get('road'))
assert.equal(C.check(lots.concat(river),null,road),null)
assert.equal(C.check(lots.concat(road),null,river),null)
assert.deepEqual(AtlasFreeSpot.taken([river],road),[])
// A house keeps out of it, and it is not drawn through a house.
const house=item('house','building.house',[-8000,0])
assert.match(C.check([river],null,house).message,/하천/)
assert.match(C.check([house],null,river).message,/건물/)
assert.deepEqual(AtlasFreeSpot.taken([river],house),[box])
// Ground that does not reach from bank to bank is no bridge.
for(const [why,wrong] of [
 ['a street along it',street([0,0],0)],
 ['a street that ends over it',street([0,-12000],90,24000)],
 ['a sidewalk along it',walkway('walk',[0,0],0)],
 ['a sidewalk that ends over it',walkway('walk',[0,-9000],90,6)],
 ['an alley',item('road','road.alley',[0,0],90)]
]){
 assert.deepEqual(ids(S.misfits(river,[river,wrong])),[wrong.instanceId],why)
 assert.match(C.streamIssue([river],[river,wrong],[wrong]).message,/하천과 겹쳐요/,why)
}
// Below a street it would be left over the water when the street goes.
for(const y of [0,8900]){
 const strip=walkway('walk',[0,y],0,8)
 assert.deepEqual(ids(S.misfits(river,[river,road,strip])),['walk'],'a sidewalk that runs on below a street '+y)
}
for(const good of [walk,walkway('walk',[0,0],90),walkway('walk',[0,10500],0)])assert.deepEqual(S.misfits(river,[river,good]),[])
// One that has always lain there may stay, but not turn or move on it.
const old=walkway('walk',[0,0],0),objects=[river,old]
assert.equal(C.streamIssue(objects,objects,[old]),null)
const moved={...old,position:[500,0,0]}
assert.ok(C.streamIssue(objects,[river,moved],[moved]))

// What stays open beside the bridge, and the rails around it.
const {open,rails,flights,closed,through}=S.cut(river,lots.concat(river,road,walk))
assert.deepEqual(open,[[-15000,-8000,400,8000],[9600,-8000,15000,8000]])
assert.deepEqual(rails.filter(r=>r.deck).map(r=>[r.from[0],r.z]),[[500,0],[9500,150]])
assert.deepEqual(flights.map(f=>f.side),[-1,1],'one flight of stairs on each walk')
assert.deepEqual([closed,through],[[false,false],[false,false]],'it leaves the drawing at both ends')
assert.deepEqual(S.cut(river,[river,walkway('walk',[16000,1000],90)]).closed,[false,true],'a sidewalk across its end closes it')
assert.deepEqual(S.cut(river,[river,walkway('walk',[16000,-8000],90,2)]).closed,[false,true],'and so does one that covers a part of it')
const next=(depthMm,x=30000)=>({...stream([x,1000],0,{depthMm}),instanceId:'next'})
assert.deepEqual(S.cut(river,[river,next(16000)]).through,[false,true],'two of the same width are one')
// Otherwise a wall stands between them, with one rail on it: that of the wider one.
const ends=c=>c.rails.filter(r=>!r.deck&&!r.rim).length
for(const other of [next(10000),{...next(16000),options:{walk:'one'}},{...stream([8000+15000,1000],90),instanceId:'next'}]){
 const both=[river,other],[a,b]=both.map(o=>S.cut(o,both))
 assert.deepEqual([a.through,b.through,a.joined,b.joined],[[false,false],[false,false],[],[]])
 assert.equal(a.closed[1],true)
 assert.equal(ends(a)+ends(b),other.rotation?0:1,'the wall beside a stream has its rail already')
}
// Between a wide bridge and the end there is still room for the stairs.
assert.equal(S.cut(stream([0,0],0,{widthMm:32000}),[street([0,0],90),walkway('a',[-5100,0],90,12,3000),walkway('b',[5100,0],90,12,3000)]).flights.length,2)
// Narrow ones have no walk below and no stairs.
assert.deepEqual([S.cut(stream([0,0],0,{depthMm:5000,walk:'none'}),[]).flights,S.shape(stream([0,0],0,{walk:'one'})).sides],[[],[-1]])

// Stepping stones lead from one walk to the other: 0.3 to 0.6 m, 0.1 m apart (KDS 34 50 45).
for(let depthMm=4000;depthMm<=40000;depthMm+=1000){
 const {ford,a,b}=S.cut(stream([0,0],0,{depthMm,walk:'stones'}),[])
 assert.ok(Math.abs(ford[0][1]-a)<.01&&Math.abs(ford.at(-1)[3]-b)<.01,'from edge to edge '+depthMm)
 for(const [i,[,y0,,y1]] of ford.entries()){
  assert.ok(y1-y0>=300&&y1-y0<=600,'a stone of '+(y1-y0))
  if(i)assert.ok(Math.abs(y0-ford[i-1][3]-100)<.01)
 }
}
assert.deepEqual(S.cut(river,[]).ford,[])

// Everyone stays on their own level, with a lot around the stream and without.
for(const site of [[],lots]){
 const scene=site.concat(river,road,walk)
 const z=(code,x,y,from)=>G.foundation(scene,item('who',code,[x,y,from])).z
 for(const [name,who,x,y,from,to] of [
  ['walks off the edge onto the walk','people.walking',-8000,7000,0,-3000],
  ['a tree on the walk','landscape.zelkova',-8000,7000,0,-3000],
  ['a car does not go down','vehicle.car',-8000,7000,0,site.length?150:0],
  ['on the bridge','people.walking',4000,1000,0,0],
  ['on its sidewalk','people.walking',8600,6000,150,150],
  ['stepping up to its sidewalk','people.walking',8600,6000,0,150],
  ['a car on the bridge','vehicle.car',4000,1000,0,0],
  ['below the bridge','people.walking',4000,7000,-3000,-3000],
  ['beside the stream','people.walking',-8000,11000,0,site.length?150:0],
  ['up from the walk','people.walking',-8000,11000,-3000,site.length?150:0]
 ])assert.equal(z(who,x,y,from),to,name+(site.length?' in a lot':''))

 // Pointing at the drawing finds what is seen there, from every side.
 for(const view of [45,135,225,315]){
  const [dx,dy]=B.camera(view),slope=B.g/B.h
  const at=(x,y,h)=>L.pick(scene,'people.walking',n=>[x+dx*(n-h)/slope,y+dy*(n-h)/slope,n])?.map(Math.round)
  assert.deepEqual(at(4000,1000,0),[4000,1000,0],'the bridge '+view)
  assert.deepEqual(at(8600,1000,150),[8600,1000,150],'its sidewalk '+view)
  // The wall in front hides the walk behind it.
  const near=dy>0?6700:-4700,far=dy>0?-4700:6700
  assert.deepEqual(at(-8000,far,-3000),[-8000,far,-3000],'the far walk '+view)
  assert.ok(at(-8000,near,-3000)?.[2]>=0,'behind the near wall '+view)
 }
}
// Nothing stands on the water. Whoever can goes to the walk, or up to the bank.
const all=[river,road,walk]
const ashore=(code,at,scene=all)=>S.ashore(scene,item('who',code,at))
assert.equal(ashore('people.walking',[-8000,7000,-3000]),undefined,'well placed')
assert.deepEqual(ashore('people.walking',[-8000,2000,-3400]).slice(1),[6400,-3000])
assert.deepEqual(ashore('people.walking',[-8000,2000,0]).slice(1),[6400,-3000])
assert.equal(ashore('people.walking',[4000,2000,0]),undefined,'on the bridge')
const narrow=stream([0,0],0,{depthMm:5000,walk:'none'})
assert.deepEqual(ashore('people.walking',[0,1000,0],[narrow]),[0,2700,0],'without a walk up to the street')
// Next to stepping stones a person stands on them, a bench on the walk.
const crossed=[stream([0,1000],0,{walk:'stones'})]
assert.deepEqual(ashore('people.walking',[1000,2000,-3400],crossed),[100,2000,-3250])
assert.equal(ashore('people.walking',[0,2000,-3250],crossed),undefined)
assert.equal(ashore('street_furniture.bench',[0,2000,-3250],crossed)[2],-3000)
// Tall trees keep out from under a bridge, people do not.
const tree=ashore('landscape.zelkova',[4000,7000,-3000]),half=ATLAS.items['landscape.zelkova'].design.dimensions[0]/4
assert.ok(tree[0]<=400-half||tree[0]>=9600+half)
assert.equal(ashore('people.walking',[4000,7000,-3000]),undefined)

// Drawn over what is there: a sidewalk beside it loses its edge, a person goes
// down, a house is passed, a street stays.
{
 const edge=walkway('edge',[0,9500],0),who=item('who','people.walking',[-3000,3000]),before=[road,edge,who,house]
 assert.deepEqual(ids(S.walls(river,before)),['house'])
 const {entry,aside}=S.snap(before,river,{reach:500})
 assert.equal(aside.instanceId,'house')
 const plan=S.plan(before,entry,{fresh})
 assert.equal(plan.issue,undefined)
 assert.deepEqual([S.misfits(entry,plan.objects),S.walls(entry,plan.objects)],[[],[]])
 assert.ok(plan.objects.some(o=>o.instanceId==='road'))
 for(const o of plan.objects)assert.ok(!o.code.startsWith('people.')||!S.afloat(plan.objects,o))
 assert.deepEqual(before[2].position,[-3000,3000,0],'the scene it is given stays as it is')
}
// On a raised lot everyone is on its level. What the water takes goes down on the walk,
// up on the bank, or away, and nothing stays in the air or in the ground.
for(const high of [150,2000]){
 const hill=lots.map(o=>({...o,options:{...o.options,walkHeightMm:high}})),on=(id,code,x,y,z=high)=>item(id,code,[x,y,z])
 const find=(list,id)=>list.find(o=>o.instanceId===id)?.position,bare={depthMm:10000,walk:'none'},said=' on a lot of '+high+' mm'
 const drawn=S.plan([...hill,on('car','vehicle.car',5000,2000),on('tree','landscape.zelkova',-6000,1000),on('edge','street_furniture.bench',0,5200)],stream([0,0],0,bare),{fresh})
 assert.deepEqual(ids(drawn.cleared),['car','tree'],'over the water'+said)
 assert.deepEqual(find(drawn.objects,'edge'),[0,5320,high],'too close to the edge'+said)
 // The walk is taken away, and whoever stood on it is up on the lot.
 const from=stream([0,0]),up=S.plan([...hill,from,on('man','people.standing',5000,-6000,-3000)],stream([0,0],0,{walk:'none'}),{origin:from,fresh})
 assert.deepEqual(find(up.objects,'man'),[5000,-8200,high],'up from the walk'+said)
 // The lot itself is moved until its bench comes over the water.
 const narrow=stream([0,7000],0,{depthMm:5000,walk:'none'}),base=y=>item('base','sidewalk.paving',[0,y],0,{site:true,lengthMm:12000,walkWidthMm:9000,walkHeightMm:high})
 const settle=(code,y,...more)=>{
  const now=[narrow,base(4000),on('x',code,0,y),...more]
  G.settleMany(now,[base(0),now[1],now[2]])
  return now[2].position
 }
 assert.deepEqual(settle('street_furniture.bench',5500),[0,4180,high],'back on the lot'+said)
 // On the nearer bank stands a house, so it goes to the other one.
 const next=item('next','building.villa',[0,13300],0,{buildingType:'piloti',widthMm:9000,depthMm:7000})
 assert.deepEqual(settle('landscape.zelkova',7500),[0,10400,0],'on the other bank'+said)
 assert.deepEqual(settle('landscape.zelkova',7500,next),[0,3600,high],'not in the house'+said)
}
// The bounds of the junctions with open corners, of a bus stop and of signals are a
// point. They still keep off the water like everything else.
for(const code of ['three_way','irregular','roundabout','four_way'].map(c=>'road.intersection.'+c)){
 const set=item('set',code,[0,0]),wet=stream([2000,3000])
 assert.match(C.streamIssue([wet],[wet,set],[set])?.message||'',/하천과 겹쳐요/,code+' is put on the water')
 assert.deepEqual(ids(S.walls(wet,[set])),['set'],code)
 assert.equal(S.plan([set],wet,{fresh}).issue?.o,set,code+' is not taken away by a stream')
 assert.deepEqual(ids(S.walls(stream([8500,0],90,{depthMm:4000,walk:'none'}),[set])),['set'],'a stream over one arm of '+code)
}
for(const code of ['transit.bus_stop.assembly','traffic_control.signal.assembly','transit.bus_stop.shelter'])
 assert.deepEqual(ids(S.plan([item('x',code,[0,0])],stream([0,0]),{fresh}).cleared),['x'],code+' over the water')
{
 const stop=S.plan([item('x','transit.bus_stop.assembly',[3000,-8200])],stream([0,0]),{fresh}).objects[0]
 assert.ok(C.base(stop)[3]<=-8000,'the whole bus stop is on the bank')
}
// The corner of a crossroads is paved ground, not only its two streets.
{
 const cross=item('cross','road.intersection.four_way',[0,0],0,{roadWidthMm:7200,widthMm:3000}),corner=stream([17000,15000],0,{widthMm:20000})
 assert.ok(AtlasPlots.takes(cross).every(b=>!P.meet(b,C.bounds(corner))),'clear of the two streets')
 assert.deepEqual(ids(S.misfits(corner,[corner,cross])),['cross'])
 assert.deepEqual(ids(S.walls(corner,[cross])),['cross'])
}
// A traffic island lies on a bridge, but not on the water.
{
 const island=item('island','road.island',[0,1000]),wide=item('road','road.straight',[0,0],90,{lengthMm:50000,roadWidthMm:13200})
 assert.match(C.check([river],null,island)?.message||'',/물 위에는/)
 assert.equal(C.check([river,wide],null,island),null)
 assert.deepEqual(ids(S.plan([island],river,{fresh}).cleared),['island'])
 assert.deepEqual(S.plan([wide,island],river,{fresh}).cleared,[])
}
// Pulled from bank to bank of a lot it starts and ends at its edges, both ways.
for(const [from,to] of [[[-14800,0],[14700,300]],[[14800,0],[-14700,300]],[[0,-14800],[200,14700]]]){
 const {entry}=S.stretch(lots,stream(),from,to,{reach:500}),b=C.bounds(entry),i=Math.abs(to[0]-from[0])>1000?0:1
 assert.deepEqual([b[i],b[i+2]],[-15000,15000])
}
// Pulled over a house it ends in front of it, pressed on the house it begins behind it.
{
 const [l,,r]=C.bounds(house),reach=(from,to)=>C.bounds(S.stretch([house],stream(),from,to,{reach:500}).entry)
 assert.ok(reach([-30000,0],[15000,0])[2]<=l&&reach([-30000,0],[15000,0])[2]>l-100)
 assert.ok(reach([-8000,0],[15000,0])[0]>=r&&reach([-8000,0],[15000,0])[0]<r+100)
}
// Pulled on from the end of another one it goes on in the same way, as it does up to one.
for(const rotation of [0,180])for(const [from,to] of [[[16000,-2500],[30000,0]],[[30000,-2500],[13000,0]],[[-14000,3000],[-26000,3000]]]){
 const first=stream([0,1000],rotation,{depthMm:10000,walk:'one'}),{entry}=S.stretch([first],{...stream(),instanceId:'next'},from,to,{reach:500})
 assert.equal(S.cut(first,[first,entry]).through.filter(Boolean).length,1,[from,to]+' '+rotation)
}
// A walk on one side is on the far one, from wherever it is drawn.
for(const view of [45,135,225,315])for(const to of [[20000,0],[0,20000]]){
 const eye=B.camera(view),{entry}=S.stretch([],stream([0,0],0,{walk:'one'}),[0,0],to,{eye}),[x,y]=S.world(entry,[0,-6000]).map((n,i)=>n-entry.position[i])
 assert.ok(x*eye[0]+y*eye[1]<0,view+' '+to)
}
// Moving the stream takes along who is in it, and only them.
const folk=[item('wader','people.walking',[-8000,7000,-3000]),item('driver','people.walking',[4000,1000,0])]
assert.deepEqual(ids(L.riders([river,road,...folk],river)),['wader'])
{
 const {objects:now}=S.plan([river,road,...folk],stream([0,4000]),{origin:river,fresh})
 assert.deepEqual(now.filter(o=>o.code.startsWith('people.')).map(o=>o.position),[[-8000,10000,-3000],[4000,1000,0]])
}
// A bridge that goes elsewhere moves the stairs. What stood there steps aside.
{
 const long=stream([0,1000],0,{widthMm:47600}),wood=[-15000,0].map((x,i)=>item('tree'+i,'landscape.sapling',[x,-6000,-3000]))
 const now=[long,street([12000,0],90),...wood.map(o=>({...o,position:[...o.position]}))]
 const bad=()=>ids(now.slice(2).filter(o=>S.afloat(now,o)))
 assert.equal(bad().length,1,'stairs where a tree stands')
 G.settleMany(now,[street([-12000,0],90),now[1]])
 assert.deepEqual(bad(),[])
}
// A footbridge keeps its stairs and piers off the water.
{
 const bridge=y=>item('foot','crossing.footbridge',[4000,y],90,{roadWidthMm:7200})
 assert.ok(S.beneath(bridge(1000),[river,road]))
 assert.equal(S.beneath(bridge(20000),[river,road]),undefined)
 const wide=[walkway('a',[-1100,0],90,20,3000),walkway('b',[9100,0],90,20,3000)]
 const foot={...bridge(1000),options:{roadWidthMm:7200,stairWidthMm:1500}},all=[river,road,...wide,foot],moved=walkway('a',[-9000,0],90,20,3000)
 assert.equal(S.beneath(foot,all),undefined,'on the sidewalks of the bridge')
 assert.match(AtlasConstraints.streamIssue(all,[river,road,moved,wide[1],foot],[moved]).message,/육교를 먼저/)
}
// A raised lot moves the stairs out over the sidewalk, and there they count.
{
 const foot=item('foot','crossing.footbridge',[0,0],0,{widthMm:3000,roadWidthMm:7200,stairWidthMm:1500,stairA:'right',stairB:'right'})
 const wet=stream([4000,9500],0,{widthMm:8000,depthMm:5000,walk:'none'}),along=item('along','sidewalk.paving',[0,4600],0,{repeat:12,walkWidthMm:2000,walkHeightMm:150})
 const town=high=>[street([0,0],0),along,...[-10000,0,10000].map((x,i)=>item('hill'+i,'sidewalk.paving',[x,11600],0,{site:true,pavingGroup:'hill',lengthMm:10000,walkWidthMm:12000,walkHeightMm:high})),foot]
 for(const [high,found] of [[150,undefined],[3000,'stream']]){
  const all=town(high).concat(wet)
  assert.equal(S.beneath(foot,all)?.instanceId,found,'stairs beside a lot of '+high+' mm')
  assert.deepEqual(ids(S.walls(wet,all)),found?['foot']:[])
  assert.equal(!!AtlasOverpass.issue(foot,all),!!found)
 }
 // Their own place on flat ground stays free as well, for when the lot is lowered.
 const O=AtlasOverpass,all=town(3000),[bare,up]=[foot,O.among(all)(foot)].map(o=>O.legs(o).find(b=>b[1]>0&&b[2]>3000))
 assert.ok(up[2]<bare[2]-3000,'shorter on the lot')
 const pool=stream([bare[2]-500,(bare[1]+bare[3])/2],0,{widthMm:2000,depthMm:4000,walk:'none'})
 assert.equal(S.beneath(foot,all.concat(pool))?.instanceId,'stream')
 // No lift comes down in the water, also where the stream has cut the sidewalk off.
 const lift={...foot,options:{...foot.options,lift:true}},dry=[street([0,0],0),lift],{towers}=O.frame({...foot,options:{...foot.options,liftA:true,liftB:true}})
 assert.deepEqual([O.adapt(lift,dry).options.liftA,O.adapt(lift,dry).options.liftB],[true,true])
 const at=towers.find(t=>t.side>0),brook=stream([at.turn*(at.a+at.e)/2,(at.near+at.back)/2+1000],0,{widthMm:4000,depthMm:4000,walk:'none'})
 assert.deepEqual([O.adapt(lift,dry.concat(brook)).options.liftA,O.adapt(lift,dry.concat(brook)).options.liftB],[true,undefined])
}
// What a new stream pushes back stands on the ground there, and keeps its extra height.
{
 const behind=walkway('walk',[0,6200],0),wet=stream([0,0],0,{depthMm:10000,walk:'none'}),bench=item('bench','street_furniture.bench',[0,5100])
 assert.equal(S.plan([behind,bench],wet,{fresh}).objects.find(o=>o.instanceId==='bench').position[2],150)
 // One stays where it is above the walk, the other steps on to it.
 for(const y of [-6500,-4000]){
  const high=item('high','people.standing',[0,y,800],0,{liftMm:800}),down=S.plan([high],stream([0,0]),{fresh}).objects.find(o=>o.instanceId==='high')
  assert.equal(down?.position[2],-2200,'from '+y)
 }
}

// When a part of a bridge is deleted, what is left of it ends at the bank. The
// paint on it stays where it is, or goes with what it was on.
{
 const M=AtlasMounts,part=(id,y)=>({...street([0,y],90,20000),instanceId:id}),far=part('far',11000)
 const paint=(id,x)=>{
  const mount={id:'far',x,y:1800,face:0},pose=M.pose('traffic_control.marking.arrow',mount,G.attach(far,G.context([far])),null,{})
  return item(id,'traffic_control.marking.arrow',pose.position,pose.rotation,{mount})
 }
 const kept=paint('kept',5000),lost=paint('lost',-7000),slab=walkway('slab',[5000,12000],90,7),before=[river,part('near',-9000),far,kept,lost,slab]
 const now=S.retreat(before,before.filter(o=>o.instanceId!=='near'),fresh),find=id=>now.find(o=>o.instanceId===id)
 assert.deepEqual(S.misfits(river,now),[])
 assert.deepEqual(C.bounds(find('far')),[-3600,9000,3600,21000])
 assert.equal(find('lost'),undefined)
 assert.deepEqual(M.pose(kept.code,find('kept').options.mount,G.attach(find('far'),G.context(now)),null,{}).position,kept.position)
 assert.ok(now.filter(o=>o.code==='sidewalk.paving').every(o=>C.bounds(o)[1]>=9000))
 // A whole bridge stays as it is.
 const whole=[river,road,slab]
 assert.deepEqual(S.retreat(whole.concat(house),[river,road],fresh),[river,road])
}

// From every angle there is a whole picture. The water is seen, and its shade.
const ink=AtlasInks.effective({...ATLAS.scene,...AtlasInks.preset('diagram')},'water.stream',{}),{style}=AtlasInks.preset('diagram')
for(const [depthMm,walk] of [[4000,'none'],[16000,'both'],[16000,'stones'],[40000,'one'],[10000,'other']])for(let view=0;view<360;view+=15){
 const one=stream([0,1000],0,{depthMm,walk}),{parts}=S.expand(S.attach(one,[one,road])),bed=parts.find(p=>p.bed)
 const {html,box:[,,w,h]}=S.draw(bed,view,style,ink)
 assert.ok(w>0&&h>0&&!/NaN|undefined/.test(html),depthMm+' at '+view)
 assert.ok(html.includes('fill="#cfe2ef"'),'no water: '+depthMm+' at '+view)
 for(const p of parts)if(p.art)assert.ok(p.solid.points?.length||p.solid,p.instanceId)
}
{
 const {parts}=S.expand(S.attach(river,[river,road])),lit=S.shade(parts.filter(p=>p.bed),p=>p,-.5,-.3)
 assert.ok(lit.path&&lit.floors&&!/NaN/.test(lit.path+lit.floors))
}
// Sizes are saved, defaults are not.
const wide=stream([0,0],0,{depthMm:19000,walk:'one'})
assert.deepEqual(AtlasScene.decode({...ATLAS.scene,objects:[wide]}).objects,[wide])
assert.deepEqual(AtlasScene.decode({...ATLAS.scene,objects:[stream([0,0],0,{depthMm:16000})]}).objects[0].options,{})
console.log('Stream tests passed.')
