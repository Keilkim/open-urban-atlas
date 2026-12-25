// node tools/test_streetruns.js
// A street in several pieces is one street, and what ends at it follows it.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','bearing','kits','avenue','contacts','striping','ground','slabs','junction','snapping','lots',
 'inks','extrude','facility','daylight','buildings','forecourt','access','constraints','plots','islands','assembly','cornercuts','intersections','frontage','mounts','roadjoins',
 'sidecorners','scene','strokepath','roadstroke','setfit','freespot','carry','streetruns'])require('../app/'+file)
const C=AtlasConstraints,Runs=AtlasStreetRuns,PAVING='sidewalk.paving',ROAD='road.straight',ARROW='traffic_control.marking.arrow'
let turn=0
// Everything is also tried in the other three directions.
const at=(x,y)=>R.rot([x,y],turn).slice(0,2).map(n=>n||0)
const make=(id,code,x,y,rotation=0,options={})=>R.create(id,code,...at(x,y),(rotation+turn)%360,0,options)
const street=(id,[l,t,r,b],options={})=>{
 const long=r-l>=b-t
 return make(id,ROAD,(l+r)/2,(t+b)/2,long?0:90,{lengthMm:long?r-l:b-t,roadWidthMm:long?b-t:r-l,...options})
}
const cells=(group,[l,t,r,b])=>{
 const list=[]
 for(let x=l;x<r;x+=3000)for(let y=t;y<b;y+=3000)list.push(make(group+list.length,PAVING,x+1500,y+1500,0,{pavingGroup:group}))
 return list
}
const get=(list,id)=>list.find(o=>o.instanceId===id)
// Bounds in the frame of the first direction, in metres.
const box=o=>{
 const [l,t,r,b]=C.bounds(o),[p,q]=[[l,t],[r,b]].map(c=>R.rot(c,(360-turn)%360))
 return [Math.min(p[0],q[0]),Math.min(p[1],q[1]),Math.max(p[0],q[0]),Math.max(p[1],q[1])].map(n=>Math.round(n)/1000||0)
}
const kinds=list=>AtlasRoadJoins.resolve(list).nodes.map(n=>n.kind).sort().join()
const names=list=>(list||[]).map(o=>o.instanceId).sort().join()
const freeze=o=>{if(o&&typeof o==='object'&&!Object.isFrozen(o)){Object.freeze(o);Object.values(o).forEach(freeze)}return o}
// The checks of the editor that do not need a page.
function plan(objects,before,after,ids){
 const found=AtlasAssembly.plan(objects,before,after,ids)
 if(found.message)return found
 const updates=new Map(found.changes.map(o=>[o.instanceId,o])),then=objects.map(o=>updates.get(o.instanceId)||o)
 const [lost]=AtlasSnap.lostCrossings(objects,then,true)
 return lost?{blockerId:lost.instanceId,message:'횡단보도'}:AtlasMounts.surfaceIssue(objects,found.changes)||found
}
let count=0
function move(objects,id,...by){
 freeze(objects)
 count++
 const before=get(objects,id),tied=Runs.read(objects,before),held=tied?Runs.hold(tied,at(...by)):{by:at(...by)}
 const after={...before,position:before.position.map((n,i)=>n+(held.by[i]||0))}
 let n=0
 const fresh=()=>'new'+n++
 const found=Runs.carry(objects,tied,before,after,AtlasAssembly.members(objects,before),{fresh,lay:(list,a,b,ids)=>AtlasCarry.lay(list,a,b,ids,{plan,fresh})})
 if(found.message)return {...found,held,then:objects}
 const updates=new Map(found.changes.map(o=>[o.instanceId,o])),then=(found.base||objects).map(o=>updates.get(o.instanceId)||o)
 assert.equal(new Set(then.map(o=>o.instanceId)).size,then.length,'every id once')
 for(const o of then)if(o.options.mount)assert.ok(get(then,o.options.mount.id),'mounted on something that exists')
 return {...found,held,then}
}
// No sidewalk on another one or under a street.
function clean(list,label){
 const ground=list.filter(o=>o.code===ROAD||o.code===PAVING&&!o.options.site)
 ground.forEach((a,i)=>ground.slice(0,i).forEach(b=>{
  if(a.code===ROAD&&b.code===ROAD&&a.rotation%180!==b.rotation%180)return
  const [p,q]=[C.bounds(a),C.bounds(b)]
  assert.ok(Math.min(p[2],q[2])-Math.max(p[0],q[0])<2||Math.min(p[3],q[3])-Math.max(p[1],q[1])<2,label+': '+a.instanceId+' on '+b.instanceId)
 }))
}
// The stretches that the sidewalks take between x or y = lo and hi, joined.
function strip(list,axis,lo,hi){
 const rows=list.filter(o=>o.code===PAVING&&!o.options.site).map(box).filter(b=>b[1-axis]===lo&&b[3-axis]===hi).map(b=>[b[axis],b[axis+2]]).sort((a,b)=>a[0]-b[0]),out=[]
 for(const [a,b] of rows)if(out.length&&Math.abs(out.at(-1)[1]-a)<.002)out.at(-1)[1]=b
 else out.push([a,b])
 return out.map(r=>r.join('..')).join(' ')
}
const DISTANCES=[300,700,1500,2500,3400,3600,5000,8000,12000,15000]

for(turn of [0,90,180,270]){
 // Pieces that lie end to end at one width are one street, wherever another one
 // joins. A gap ends it. Another width ends the part that a width is set for.
 {
  const a=street('a',[0,-3600,86400,3600]),b=street('b',[86400,-3600,105000,3600]),far=street('far',[105200,-3600,120000,3600]),slim=street('slim',[-9000,-3000,0,3000])
  const list=[far,b,slim,a],ids=(scene,o)=>names(Runs.run(scene,o))
  for(const o of [a,b])assert.equal(ids(list,o),'a,b')
  assert.equal(ids(list,far),'far');assert.equal(ids(list,slim),'slim')
  const whole=Runs.whole(Runs.run(list,b),b)
  assert.deepEqual(box(whole),[0,-3.6,105,3.6]);assert.equal(whole.instanceId,'b')
  assert.equal(ids(list.concat(street('t',[83000,-3600,90200,20000])),a),'a,b','a street that joins at the seam')
  assert.equal(ids(list.concat(street('t',[40000,-3600,47200,20000])),a),'a,b')
  assert.equal(ids(list.concat(street('t',[83000,3700,90200,20000])),a),'a,b','one that ends before it')
  const members=AtlasAssembly.members([...list,make('car','vehicle.sedan',5000,1700),...cells('w',[3000,3600,99000,6600])],b)
  assert.ok(members.has('a')&&members.has('car')&&members.has('w0')&&!members.has('far')&&members.has('slim'))
  const moved=move(list,'b',0,9000)
  assert.deepEqual([box(get(moved.then,'a')),box(get(moved.then,'b')),box(get(moved.then,'slim'))],[[0,5.4,86.4,12.6],[86.4,5.4,105,12.6],[-9,6,0,12]])
 }
 // A part with another width is still the same street, also with one side set back.
 // Not one that only touches a corner, and not where another street joins there.
 {
  const l=street('l',[-30000,-3600,-6000,3600]),m=street('m',[-6000,-6000,6000,6000]),e=street('e',[6000,-3600,30000,3600]),
   bay=street('bay',[30000,-3600,42000,6600]),off=street('off',[42000,3000,60000,10200])
  const list=[bay,m,l,e,off],ids=(scene,o)=>Runs.chain(scene,o).map(o=>o.instanceId).sort().join()
  for(const o of [l,m,e,bay])assert.equal(ids(list,o),'bay,e,l,m')
  assert.equal(ids(list,off),'off');assert.equal(names(Runs.run(list,m)),'m','its width is its own')
  assert.deepEqual(Runs.ends(Runs.chain(list,m)).map(Math.abs).sort(),[30000,42000])
  assert.equal(ids(list.concat(street('t',[2400,-3600,9600,20000])),l),'l,m','a street that joins where the width changes')
  assert.equal(ids(list.concat(street('t',[-3600,-3600,3600,20000])),l),'bay,e,l,m')
 }
 // A corner: the other street gets longer or shorter by as much, whatever the
 // distance, and the sidewalks inside and outside of it stay whole.
 const bend=()=>[street('s',[-3600,-3600,32400,3600]),street('t',[-3600,-3600,3600,32400]),
  ...cells('in',[3600,3600,30600,6600]),...cells('in-',[3600,6600,6600,30600]).map(o=>({...o,options:{pavingGroup:'in'}})),
  ...cells('out',[-6600,-6600,29400,-3600]),...cells('out-',[-6600,-3600,-3600,29400]).map(o=>({...o,options:{pavingGroup:'out'}}))]
 for(const mm of DISTANCES)for(const d of [mm,-mm])for(const slip of [0,1300]){
  const {then,streets,cleared,held}=move(bend(),'s',Math.min(slip,mm/2),d),m=d/1000,label='bend by '+[slip,d]
  assert.deepEqual(held.by.map(n=>n||0),at(0,d),label+': a slip along it counts for nothing')
  assert.deepEqual(box(get(then,'s')),[-3.6,m-3.6,32.4,m+3.6].map(n=>Math.round(n*1000)/1000),label)
  assert.deepEqual(box(get(then,'t')),[-3.6,Math.round(d-3600)/1000,3.6,32.4],label)
  assert.equal(kinds(then),'bend',label)
  assert.equal(streets,1);assert.equal(names(cleared),'')
  clean(then,label)
  const mm3=n=>Math.round(n*1000)/1000
  assert.equal(strip(then,1,3.6,6.6),mm3(m+3.6)+'..'+Math.max(30.6,mm3(m+6.6)),label)
  assert.equal(strip(then,1,-6.6,-3.6),mm3(m-6.6)+'..29.4',label)
  assert.equal(strip(then,0,mm3(m+3.6),mm3(m+6.6)),'3.6..30.6',label)
 }
 // A T: the branch follows the through street, and the other way round it slides
 // along with the sidewalks on both sides of its mouth.
 const tee=()=>[street('s',[-30000,-3600,30000,3600]),street('t',[-3600,-3600,3600,30000]),
  ...cells('l',[-27600,3600,-3600,6600]),...cells('l-',[-6600,6600,-3600,27600]).map(o=>({...o,options:{pavingGroup:'l'}})),
  ...cells('r',[3600,3600,27600,6600]),...cells('r-',[3600,6600,6600,27600]).map(o=>({...o,options:{pavingGroup:'r'}})),...cells('f',[-27600,-6600,26400,-3600])]
 for(const mm of DISTANCES)for(const d of [mm,-mm]){
  const up=move(tee(),'s',0,d),side=move(tee(),'t',d,0),m=n=>Math.round(d+n*1000)/1000
  assert.deepEqual(box(get(up.then,'t')),[-3.6,m(-3.6),3.6,30]);assert.equal(kinds(up.then),'tee');clean(up.then,'tee '+d)
  assert.equal(strip(up.then,1,3.6,6.6),m(3.6)+'..27.6');assert.equal(strip(up.then,0,m(-6.6),m(-3.6)),'-27.6..26.4')
  assert.deepEqual(box(get(side.then,'s')),[-30,-3.6,30,3.6]);assert.equal(kinds(side.then),'tee');clean(side.then,'branch '+d)
  assert.equal(strip(side.then,0,3.6,6.6),'-27.6..'+m(-3.6)+' '+m(3.6)+'..27.6','the sidewalk closes behind the branch')
  assert.equal(strip(side.then,0,-6.6,-3.6),'-27.6..26.4')
 }
 // The branch was drawn across a sidewalk, which goes on hidden below it. That comes
 // to light as it is, and nothing is laid on it.
 for(const mm of [700,1500,2500,4000,8000])for(const d of [mm,-mm])for(const at of [0,-1700,900]){
  const under=[street('s',[-34000,-3600,34000,3600]),...cells('w',[-30000,3600,30000,6600]),street('t',[at-3600,-3600,at+3600,24000])]
  const {then}=move(under,'t',d,0),walks=then.filter(o=>o.code===PAVING).map(box),[l,h]=[at+d-3600,at+d+3600].map(n=>n/1000)
  walks.forEach((a,i)=>walks.slice(0,i).forEach(b=>assert.ok(Math.min(a[2],b[2])-Math.max(a[0],b[0])<.002,'one layer of sidewalk '+[at,d])))
  const seen=strip(then,0,3.6,6.6).split(' ').map(r=>r.split('..').map(Number)).flatMap(([a,b])=>[[a,Math.min(b,l)],[Math.max(a,h),b]]).filter(([a,b])=>b-a>.002)
  assert.deepEqual(seen,[[-30,l],[h,30]],'it closes behind the branch '+[at,d])
 }
 // Near the end of that sidewalk a single slab is left beyond the branch. It stays there,
 // and all of the strip is back when the branch goes back.
 for(const [at,d] of [[15700,9400],[15700,10500],[17000,9000],[12000,13500]])for(const s of [1,-1]){
  const x=s<0?[-31500,28500]:[-28500,31500]
  const under=[street('s',[-34000,-3600,34000,3600]),...cells('w',[x[0],3600,x[1],6600]),street('t',[s*at-3600,-3600,s*at+3600,24000])]
  const there=move(under,'t',s*d,0).then,back=move(there,'t',-s*d,0).then,label='there and back at the end of a sidewalk '+[s*at,s*d]
  const [l,h]=[s*at-3600,s*at+3600].map(n=>n/1000)
  const seen=strip(back,0,3.6,6.6).split(' ').map(r=>r.split('..').map(Number)).flatMap(([a,b])=>[[a,Math.min(b,l)],[Math.max(a,h),b]]).filter(([a,b])=>b-a>.002)
  assert.deepEqual(seen,[[x[0]/1000,l],[h,x[1]/1000]],label)
 }
 // A street with a wider part moves in one piece, with the sidewalks along each width
 // and the ends of the branch, on whichever part the branch stands.
 for(const at of [-20000,0,20000])for(const id of ['l','m','e'])for(const d of [700,3000,-5000,9000]){
  const w=at?3600:6000,list=[street('l',[-30000,-3600,-6000,3600]),street('m',[-6000,-6000,6000,6000]),street('e',[6000,-3600,30000,3600]),street('t',[at-3600,-w,at+3600,30000]),
   ...cells('a',[-30000,-6600,-6000,-3600]),...cells('b',[-6000,-9000,6000,-6000]),...cells('c',[6000,-6600,30000,-3600]),
   ...cells('p',[at-6600,w,at-3600,w+15000]),...cells('q',[at+3600,w,at+6600,w+15000])]
  const {then,streets}=move(list,id,0,d),m=n=>Math.round(d+n*1000)/1000,label='wider part '+[at,id,d]
  assert.deepEqual(['l','m','e','t'].map(id=>box(get(then,id))),[[-30,m(-3.6),-6,m(3.6)],[-6,m(-6),6,m(6)],[6,m(-3.6),30,m(3.6)],[at/1000-3.6,m(-w/1000),at/1000+3.6,30]],label)
  assert.equal(streets,1);assert.equal(kinds(then),'tee',label);clean(then,label)
  assert.equal(strip(then,0,m(-6.6),m(-3.6)),'-30..-6 6..30',label);assert.equal(strip(then,0,m(-9),m(-6)),'-6..6',label)
  assert.equal(strip(then,1,at/1000+3.6,at/1000+6.6).split(' ').at(-1),m(w/1000)+'..'+(w+15000)/1000,label)
 }
 // Along a street the branch goes as far as its width does.
 {
  const list=[street('l',[-30000,-3600,-6000,3600]),street('m',[-6000,-6000,6000,6000]),street('t',[-23600,-3600,-16400,30000])],{held,then}=move(list,'t',20000,0)
  assert.deepEqual([held.stop,held.wall,box(get(then,'t'))],['width',null,[-13.2,-3.6,-6,30]]);assert.equal(kinds(then),'tee')
 }
 // Moved along itself, a street leaves the sidewalks at the mouth where they are.
 for(const e of [700,1300,-1300,5000]){
  const {then,held}=move(tee(),'s',e,0)
  assert.deepEqual(held.by.map(n=>n||0),at(e,0));clean(then,'along '+e)
  assert.equal(strip(then,0,3.6,6.6),(e-27600)/1000+'..-3.6 3.6..'+(e+27600)/1000)
 }
 // Pushed past the end of the street that it crosses, it pulls that end along.
 {
  const cross=[street('s',[-20000,-3600,20000,3600]),street('t',[-3600,-9000,3600,9000])],{then}=move(cross,'s',0,15000)
  assert.deepEqual(box(get(then,'t')),[-3.6,-9,3.6,18.6])
  assert.deepEqual(box(get(move(cross,'s',0,3000).then,'t')),[-3.6,-9,3.6,9])
 }
 // Between two others the middle one only goes across. They never vanish.
 const ush=(...more)=>[street('s',[-17600,-3600,17600,3600]),street('l',[-17600,-3600,-10400,25000]),street('r',[10400,-3600,17600,25000]),...more]
 {
  const drift=move(ush(),'s',1300,8000)
  assert.deepEqual(['s','l','r'].map(id=>box(get(drift.then,id))),[[-17.6,4.4,17.6,11.6],[-17.6,4.4,-10.4,25],[10.4,4.4,17.6,25]])
  assert.equal(kinds(drift.then),'bend,bend')
  assert.equal(move(ush(),'s',9000,0).held.stop,'along')
  const far=move(ush(),'s',0,40000)
  assert.equal(far.held.stop,'end');assert.equal(far.held.wall,null)
  assert.deepEqual(box(get(far.then,'s')),[-17.6,15.3,17.6,22.5]);assert.equal(kinds(far.then),'bend,bend')
  // The next street on them is an end as well.
  const next=move(ush(street('p',[-30000,14000,30000,21200])),'s',0,40000)
  assert.deepEqual(box(get(next.then,'s')),[-17.6,4.3,17.6,11.5]);assert.equal(kinds(next.then),'bend,bend,cross,cross')
  // A house in the way of one of them holds the street back.
  const house=make('h','building.villa',14000,-20000,0,AtlasLots.preset('piloti')),wall=move(ush(house),'s',0,-40000)
  assert.equal(wall.held.wall.instanceId,'h');assert.ok(get(wall.then,'h'))
  assert.equal(box(get(wall.then,'s'))[1],box(house)[3]);assert.equal(kinds(wall.then),'bend,bend')
 }
 // Taken away along itself it comes off, and the other one stays as it was. A slit
 // that is no more than a slip closes.
 {
  const list=bend().slice(0,2),off=move(list,'s',14000,1000),slit=move(list,'s',9000,1000)
  assert.deepEqual(box(get(off.then,'t')),[-3.6,-3.6,3.6,32.4]);assert.deepEqual(box(get(off.then,'s')),[10.4,-2.6,46.4,4.6])
  assert.deepEqual(box(get(slit.then,'s')),[3.6,-2.6,39.6,4.6]);assert.equal(kinds(slit.then),'bend')
 }
 // Where the other one gets longer small things make room, and what stands on a part
 // that goes away goes with it. Nothing else on it moves.
 {
  const things=[make('tree','landscape.ginkgo',0,-8000),make('near','vehicle.sedan',-1800,1000,90),make('far','vehicle.sedan',-1800,20000,90),
   make('zebra','crossing.assembly',0,14000,90,{widthMm:4000,roadWidthMm:7200})]
  const away=move([...bend(),...things],'s',0,-9000)
  assert.equal(names(away.cleared),'tree');assert.deepEqual(get(away.then,'far').position,things[2].position)
  const back=move([...bend(),...things],'s',0,12000)
  assert.equal(names(back.cleared),'near')
  assert.ok(back.shifted.some(([o])=>o.instanceId==='zebra'),'a crossing slides along its street')
  assert.ok(box(get(back.then,'zebra'))[1]>15.6)
 }
 // A long one gets a new piece instead of one that no file can hold, and loses the
 // pieces that it does not need. What is fixed to it keeps its place.
 {
  const s=street('s',[-20000,-3600,20000,3600]),t=street('t',[-3600,-3600,3600,82000]),mark=make('arrow',ARROW,-1800,60000,90,{mount:{id:'t',x:0,y:0,face:0}})
  const [x,y]=R.rot(mark.position.map((n,i)=>n-t.position[i]),(360-t.rotation)%360)
  mark.options={mount:{id:'t',x,y,face:0}}
  const {then}=move([s,t,mark],'s',0,-12000),line=Runs.run(then,get(then,'t'))
  assert.equal(line.length,2)
  assert.deepEqual(box(Runs.whole(line)),[-3.6,-15.6,3.6,82]);assert.ok(line.every(o=>(o.options.lengthMm||7200*o.options.repeat)<=86400))
  const place=list=>{const m=get(list,'arrow').options.mount,host=get(list,m.id);return R.rot([m.x,m.y],host.rotation).slice(0,2).map((n,i)=>Math.round(n+host.position[i]))}
  assert.deepEqual(place(then),mark.position.slice(0,2).map(Math.round),'the arrow stays on the ground')
  const again=move(then,'s',0,60000)
  assert.deepEqual(box(Runs.whole(Runs.run(again.then,get(again.then,line[0].instanceId)||get(again.then,line[1].instanceId)))),[-3.6,44.4,3.6,82])
  assert.deepEqual(place(again.then),mark.position.slice(0,2).map(Math.round))
 }
}
turn=0
// The length of a street in pieces is set as a whole. The name that is selected
// stays, even if its piece is no longer needed.
{
 const a=street('a',[0,-3600,86400,3600]),b=street('b',[86400,-3600,105000,3600],{unmarked:true}),list=[a,b]
 let n=0
 const pull=(lo,hi,road=b)=>Runs.stretch(list,Runs.run(list,road),road,lo,hi,{fresh:()=>'new'+n++,lay:plan,keep:true}).objects
 assert.deepEqual(pull(0,110000).map(box),[[0,-3.6,86.4,3.6],[86.4,-3.6,110,3.6]])
 assert.deepEqual(pull(0,40000).map(o=>[o.instanceId,...box(o)]),[['b',0,-3.6,40,3.6]])
 const long=pull(0,300000)
 assert.deepEqual([box(long[0])[0],box(long.at(-1))[2]],[0,300]);assert.equal(Runs.run(long,long[0]).length,long.length)
 assert.ok(long.every(o=>o.options.lengthMm===undefined||o.options.lengthMm<=86400)&&long[0].options.unmarked===undefined&&long.at(-1).options.unmarked)
}
// So is that of one with a wider part. Its ends move, and a part that lies beyond the
// new end goes. What is fixed to that part is in the way.
{
 const list=[street('l',[-30000,-3600,-6000,3600]),street('m',[-6000,-6000,6000,6000]),street('e',[6000,-3600,30000,3600])]
 let n=0
 const pull=(lo,hi,id='l',more=[])=>Runs.stretch(list.concat(more),Runs.chain(list,get(list,id)),get(list,id),lo,hi,{fresh:()=>'new'+n++,lay:plan,keep:true})
 const rows=(...args)=>pull(...args).objects.map(o=>[o.instanceId,...box(o)]).sort((a,b)=>a[1]-b[1])
 assert.deepEqual(rows(-32000,31000),[['l',-32,-3.6,-6,3.6],['m',-6,-6,6,6],['e',6,-3.6,31,3.6]])
 assert.deepEqual(rows(-30000,2000),[['l',-30,-3.6,-6,3.6],['m',-6,-6,2,6]])
 assert.deepEqual(rows(-30000,6400),[['l',-30,-3.6,-6,3.6],['m',-6,-6,6.4,6]],'hardly a metre is no part')
 assert.deepEqual(rows(10000,30000),[['l',10,-3.6,30,3.6]],'the name that is selected stays')
 assert.deepEqual(rows(-2000,2000,'e'),[['e',-2,-6,2,6]])
 const arrow=make('arrow',ARROW,20000,-1800,0,{mount:{id:'e',x:2000,y:-1800,face:0}})
 assert.deepEqual(names(pull(-30000,2000,'l',[arrow]).off),'arrow')
 const long=rows(-150000,30000)
 assert.deepEqual([long.length,long[0][1],long.at(-1)[3]],[4,-150,30]);assert.equal(new Set(long.map(r=>r[0])).size,4)
}
// The corner of the last round: a street that ends at the one in the hand does not
// pull it back to where it was.
{
 const s=street('s',[-24000,-3600,3600,3600]),t=street('t',[-3600,-3600,3600,20000])
 for(const d of [700,2000,3400]){
  const road={...s,position:[s.position[0],s.position[1]+d,0]},options={reach:1200,from:s.position}
  const {shift}=AtlasRoadStroke.dock(road,[C.bounds(road)],[t],{...options,follow:new Set(['t'])})
  assert.deepEqual(shift.map(n=>n||0),[0,0])
 }
}
// Two side streets that are brought in line share the asphalt of the street between
// them. The one in the hand ends at its kerb, and its far end stays where it is.
for(turn of [0,90,180,270]){
 const main=street('m',[-40000,-3600,40000,3600]),up=street('u',[-3600,-30000,3600,3600])
 const low=[street('a',[-23600,-3600,-16400,30000]),street('b',[-23600,30000,-16400,50000])]
 for(const id of ['a','b'])for(const past of [0,1000]){
  const list=[main,up,...low],before=get(list,id),[x,y]=at(20000,-past),after={...before,position:[before.position[0]+x,before.position[1]+y,0]}
  assert.equal(Runs.meet(list,before,{...before,position:[before.position[0]+at(9000,0)[0],before.position[1]+at(9000,0)[1],0]}),null,'nothing to do elsewhere')
  const met=Runs.meet(freeze(list),before,after)
  assert.deepEqual(box(get(met.objects,'a')),[-23.6,3.6+past/1000,-16.4,30])
  assert.deepEqual(box(get(met.objects,'b')),[-23.6,30,-16.4,50])
  assert.equal(met.before,get(met.objects,id))
  assert.deepEqual(box(met.after),id==='a'?[-3.6,3.6,3.6,30-past/1000]:[-3.6,30-past/1000,3.6,50-past/1000])
  const ids=new Set(['a','b']),done=plan(met.objects,met.before,met.after,ids)
  assert.ok(!done.message,done.message)
 }
 // Half in front of each other they are left to the snapping.
 const [x,y]=at(17000,0),a=low[0]
 assert.equal(Runs.meet([main,up,...low],a,{...a,position:[a.position[0]+x,a.position[1]+y,0]}),null)
}
// A street between two others comes in line with one side street above and one below,
// in one piece or in two, and ends at both kerbs.
for(turn of [0,90,180,270]){
 const upper=street('m1',[-40000,-15600,40000,-8400]),lower=street('m2',[-40000,10400,40000,17600])
 const up=street('u',[4400,-36000,11600,-8400]),down=street('d',[4400,10400,11600,38000])
 for(const mine of [[street('a',[-11600,-15600,-4400,17600])],[street('a',[-11600,-15600,-4400,2000]),street('b',[-11600,2000,-4400,17600])]])for(const {instanceId:id} of mine){
  const list=[upper,lower,up,down,...mine],before=get(list,id),[x,y]=at(16000,0),after={...before,position:[before.position[0]+x,before.position[1]+y,0]}
  const met=Runs.meet(freeze(list),before,after),parts=mine.map(o=>box(get(met.objects,o.instanceId)))
  assert.deepEqual([Math.min(...parts.map(b=>b[1])),Math.max(...parts.map(b=>b[3]))],[-8.4,10.4])
  const done=plan(met.objects,met.before,met.after,new Set(mine.map(o=>o.instanceId)))
  assert.ok(!done.message,done.message)
 }
}
turn=0
console.log('PASS · streets in several pieces, '+count+' moves in four directions with corners, branches, crossings, sidewalks, houses, trees and long streets')
