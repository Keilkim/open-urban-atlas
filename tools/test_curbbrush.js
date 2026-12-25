// node tools/test_curbbrush.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','inks','constraints','lots','access','contacts','striping','ground','slabs','junction','cornercuts','snapping','curbbrush'])require('../app/'+file)
const B=AtlasCurbBrush,G=AtlasGround,C=AtlasCornerCuts
const road='road.straight',paving='sidewalk.paving',ramp='curb.ramp',angles=[0,90,180,270]
const obj=(id,code,x,y,opt={},angle=0,z=0)=>R.create(id,code,x,y,angle,z,opt)
const click=h=>B.plan(h,h)
let cases=0
for(const angle of angles){
 const at=(x,y,z=0)=>R.rot([x,y,z],angle).map((n,i)=>n+[300,-700,0][i])
 function place(id,code,x,y,opt={},turn=0,z=0){
  const [u,v]=at(x,y)
  return obj(id,code,u,v,opt,(angle+turn)%360,z)
 }
 // The tile's local axes need not agree with the street's. The ramp low
 // end must face the street and take its grade even on a translated plan.
 for(const roadWidthMm of [3000,4500,...G.choices.roadWidthMm])for(const side of [-1,1])for(const turn of angles){
  const edge=side*roadWidthMm/2,depth=turn%180?3000:1500
  const items=[place('r',road,0,0,{roadWidthMm},0,50),
   place('p',paving,0,edge+side*depth,{walkHeightMm:150,repeat:2},turn,100)]
  const orig=JSON.stringify(items),state=B.prepare(items)
  assert.equal(state.edges.length,1)
  const pick=(x,d=0)=>B.hit(state,at(x,edge+side*d),100)
  const h=pick(308),stroke=click(h),{entry}=stroke.parts[0]
  assert.deepEqual(entry,place('',ramp,300,edge+side*1050,{widthMm:1800,walkHeightMm:200},side>0?180:0,50))
  assert.deepEqual(stroke.ids,['p'])
  assert.equal(stroke.length,1800)
  assert.ok(stroke.paths[0].every(p=>p[2]===250))
  assert.deepEqual(click(pick(300,1050)).parts[0].entry,entry)
  assert.equal(pick(300,-101),null)
  assert.equal(pick(300,1500),null)
  assert.ok(B.valid(items,entry))
  assert.ok(B.valid([...items,entry],entry))
  const half=turn%180?1500:3000
  assert.equal(B.maxWidth(items,entry),2*(half-300))
  assert.equal(B.maxWidth(items,entry,-side),half+600)
  assert.equal(B.maxWidth(items,entry,side),half+1200)
  for(const bad of [{rotation:(entry.rotation+180)%360},{position:at(300,edge+side*1050,39)},
   {position:at(300,edge+side*1061,50)},{position:at(2800,edge+side*1050,50)}])
   assert.ok(!B.valid(items,{...entry,...bad}))
  for(const [d,z] of [[0,50],[1050,150],[1800,250]])
   assert.equal(G.surface([...items,entry],at(300,edge+side*d)).z,z)
  const a=pick(-1200),b=pick(1200)
  assert.deepEqual(B.plan(a,b),B.plan(b,a))
  assert.equal(B.plan(a,b).length,2400)
  assert.equal(B.plan(a,pick(-1100)).length,600)
  const max=B.plan(h,h,90000)
  assert.equal(max.length,turn%180?3000:6000)
  assert.ok(B.valid(items,max.parts[0].entry))
  assert.equal(JSON.stringify(items),orig)
  cases++
 }
 // A right-angle drag must reach the same physical corner in both directions.
 for(const side of [-1,1])for(const end of [-1,1]){
  const tile=place('p',paving,0,5100*side)
  const roads=[place('r',road,0,0),place('v',road,end*5100,side*5100,{},90)]
  for(const items of [[tile],[tile,...roads]]){
   // Both leg lengths need rounding. The shared corner must stay fixed.
   const state=B.prepare(items),a=B.hit(state,at(-100*end,side*3600),10)
   const b=B.hit(state,at(end*1500,side*5800),10,100,a)
   const plan=B.plan(a,b),back=B.plan(b,a)
   assert.deepEqual(plan.parts,back.parts.reverse())
   assert.equal(plan.length,3600)
   assert.deepEqual(plan.parts.map(p=>p.length),[1500,2100])
   for(const part of plan.parts){
    assert.ok(B.valid(items,part.entry))
    assert.ok(part.guide.some(p=>p.every((n,i)=>n===at(end*1500,side*3600,150)[i])))
   }
   // The deeper cut wins where two ramps overlap. The other leg must not
   // raise the street lip again, even when it is later in drawing order.
   const cuts=plan.parts.map(({entry},i)=>({...entry,instanceId:'cut'+i}))
   for(const order of [cuts,cuts.slice().reverse()]){
    const scene=[...items,...order]
    for(const [dx,dy,z] of [[900,0,0],[0,900,0],[600,900,30],[900,600,30],[1200,1200,90]]){
     const p=at(end*(1500-dx),side*(3600+dy))
     assert.equal(G.surface(scene,p).z,z)
    }
    const walker=place('walker','people.walking',end*600,side*3600,{},0,150)
    G.settleMany([...scene,walker],order)
    assert.equal(walker.position[2],0)
   }
  }
 }
 for(const cornerStyle of G.choices.cornerStyle)for(let i=0;i<4;i++){
  const j=place('hub',R.junction,0,0,{cornerStyle,lowering:'off'})
  const state=B.prepare([j]),g=G.settings(j)
  const pos=(s,k=i)=>at(...R.rot(C.point(g,s,0),90*k))
  const mid=B.hit(state,pos(0),1),a=B.hit(state,pos(-3500),1),b=B.hit(state,pos(4200),1,100,a)
  assert.equal(B.hit(state,pos(0),10,100,null,{straightOnly:true}),null)
  assert.equal(B.hit(state,pos(0,i+1),10,100,a),null)
  assert.equal(B.plan(a,B.hit(state,pos(0,i+1),10)),null)
  const plan=B.plan(a,b)
  assert.equal(plan.before,j)
  assert.equal(plan.length,7700)
  assert.deepEqual(plan.ids,['hub'])
  assert.deepEqual(plan.after.options.cuts,[{i,lo:-3500,hi:4200}])
  assert.deepEqual(B.plan(b,a),plan)
  assert.deepEqual(click(mid).after.options.cuts,[{i,lo:-900,hi:900}])
  assert.equal(j.options.cuts,undefined)
  assert.equal(B.hit(B.prepare([plan.after]),pos(0),1),null)
  for(const p of plan.paths[0])assert.equal(G.support(plan.after,p).z,0)
 }
}

// The outside of standalone paving is eligible only while no roads exist.
const lone=obj('lone',paving,0,0),outer=[0,-1500],inside=[300,1500]
const cut=click(B.hit(B.prepare([lone]),outer,50)).parts[0].entry
assert.ok(B.valid([lone],cut))
// Recover each polygon's world vertices from opposite SVG views. All four
// projections of the joined ramps must agree in plan.
const ink=AtlasInks.preset('diagram')
function faces(item,angle){
 const {html}=AtlasJunction.draw(item,angle,ink.style,AtlasInks.effective(ink,ramp))
 assert.doesNotMatch(html,/NaN|Infinity|undefined/)
 return [...html.matchAll(/<path d="M([^"]+)Z"[^>]*data-ground="(slope|wing|curb-top)"/g)]
  .map(([,coords,kind])=>({kind,p:coords.split(' ').map(Number)}))
}
function polygons(item,angle){
 const back=faces(item,angle+180)
 return faces(item,angle).map(({kind,p},i)=>{
  assert.equal(back[i].kind,kind)
  const poly=[]
  for(let k=0;k<p.length;k+=2){
   const sum=p[k+1]-back[i].p[k+1],diff=p[k]/.8660254,z=-(p[k+1]+back[i].p[k+1])/2
   const q=R.rot([(sum+diff)/2,(sum-diff)/2,z],item.rotation-angle+45)
   poly.push(q.map((n,t)=>Math.round(n+item.position[t])||0))
  }
  return poly
 })
}
function contains(poly,x,y){
 let within=false,a=poly.at(-1)
 for(const b of poly){
  if((a[1]>y)!==(b[1]>y)&&x<a[0]+(b[0]-a[0])*(y-a[1])/(b[1]-a[1]))within=!within
  a=b
 }
 return within
}
const bare=B.prepare([lone])
let pairs=0
for(let dx=600;dx<=3000;dx+=300)for(let dy=600;dy<=3000;dy+=300){
 // At 3000 the cursor is on two lips. Pick the intended incident edge.
 const first=B.hit(bare,[1500-Math.min(dx,2900),-1500],10)
 const last=B.hit(bare,[1500,Math.min(dy,2900)-1500],10)
 const stroke=B.plan({...first,station:1500-dx},{...last,station:dy-1500})
 const ramps=stroke.parts.map(({entry},i)=>({...entry,instanceId:'s'+i}))
 const scene=[lone,...ramps],layout=G.context(scene)
 const panels=ramps.flatMap(o=>{
  const item=G.attach(o,layout)
  assert.ok(item.ramp.joins)
  const vertices=polygons(item,45)
  assert.deepEqual(polygons(item,135),vertices)
  return vertices
 })
 for(const panel of panels)for(const p of panel)
  assert.ok(Math.abs(G.surface(scene,p,null,layout).z-p[2])<=1,p.join(','))
 // Sample inside the pavement, avoiding the diagonal and the 300 mm joints.
 const inCut=(s,d,length)=>d<1800&&s<length+Math.min(1200,3000-length)*Math.min(1,(1800-d)/1500)
 for(let u=53;u<3000;u+=200)for(let v=117;v<3000;v+=200){
  const x=1500-u,y=v-1500
  const covers=panels.filter(poly=>contains(poly,x,y)).length
  assert.equal(covers,inCut(u,v,dx)||inCut(v,u,dy)?1:0,[dx,dy,u,v].join(','))
 }
 pairs++
}
const single=G.attach(cut,G.context([lone,cut]))
assert.equal(single.ramp.joins,undefined)
assert.deepEqual(faces(single,45).map(p=>p.kind),['wing','wing','slope','curb-top'])
const raised=obj('higher',paving,0,0,{walkHeightMm:200})
assert.equal(G.surface([raised,lone],[0,0]).z,200)
assert.equal(G.surface([lone,raised],[0,0]).z,200)
for(const code of [road,'road.curve',R.junction]){
 const detached=[lone,obj('far',code,50000,0)]
 assert.equal(B.hit(B.prepare(detached),outer,50),null)
 assert.ok(!B.valid(detached,cut))
}
for(const opt of [{site:true},{walkHeightMm:0}])assert.equal(B.prepare([{...lone,options:opt}]).edges.length,0)
const partial=B.prepare([lone,obj('next',paving,600,3000)])
assert.equal(B.hit(partial,inside,20),null)
assert.equal(click(B.hit(partial,[-1200,1500],20)).length,600)
assert.equal(B.plan(null,null),null)
assert.equal(B.hit(B.prepare([]),outer,10),null)

const street=obj('r',road,0,0,{repeat:2}),left=obj('l',paving,-1500,5100),right=obj('p',paving,1500,5100)
const lane=[street,left,right],at=(s,x)=>B.hit(s,[x,3600],20),span=B.prepare(lane)
assert.deepEqual(B.plan(at(span,-1800),at(span,1800)).ids,['l','p'])
assert.equal(B.hit(span,[127,3600],20,0).station,127)
assert.equal(B.hit(span,[127,3600],20,200).station,127)
assert.equal(B.hit(span,[189,3600],20,200).station,200)
const long=[obj('road',road,0,0,{repeat:12}),...[-36000,0,36000].map((x,i)=>obj('strip'+i,paving,x,5100,{repeat:12}))]
const full=B.prepare(long),whole=B.plan(at(full,43200),at(full,-43200))
assert.equal(whole.length,86400)
assert.ok(B.valid(long,whole.parts[0].entry))
assert.deepEqual(whole.ids,['strip0','strip1','strip2'])
for(const other of [{...right,position:[1511,5100,0]},{...right,options:{walkHeightMm:100}}]){
 const split=B.prepare([street,left,other])
 assert.equal(B.plan(at(split,-1800),at(split,1800)),null)
}
const opposite=B.prepare([...lane,obj('south',paving,0,-5100)])
assert.equal(B.plan(at(opposite,0),B.hit(opposite,[0,-3600],20)),null)
assert.equal(B.prepare([left,{...street,position:[0,0,150]}]).edges.length,0)

// An automatic landing blocks its full width. Turning off lowering restores
// that edge without creating a detached ramp anywhere else.
const crossing=obj('x',R.crossing,0,0,{widthMm:2400})
const auto=B.prepare([...lane,crossing])
assert.equal(at(auto,0),null)
assert.equal(B.plan(at(auto,-1800),at(auto,1800)),null)
assert.equal(click(at(auto,1300)).length,1800)
assert.ok(at(B.prepare([...lane,{...crossing,options:{lowering:'off'}}]),0))

const existing=(id,x)=>obj(id,ramp,x,4650,{widthMm:1800},180)
const old=existing('old',0),state=B.prepare([...lane,old])
assert.equal(at(state,0),null)
assert.ok(B.hit(state,[0,3600],20,100,null,{includeOccupied:true}).occupied)
assert.ok(!B.valid([...lane,old],existing('other',500)))
// A crossing added later adopts the manual cut rather than blocking it.
assert.ok(B.valid([...lane,old,crossing],old))
assert.deepEqual(B.snap(existing('old',300),[...lane,old,crossing],0,600).position,[300,4650,0])
const stray=obj('legacy',ramp,50000,50000)
const remaining=[old,stray]
G.settleMany(remaining,[left,right])
assert.deepEqual(remaining,[stray])
const replacement=[old,lone,stray,{...left,instanceId:'newLeft'},right]
G.settleMany(replacement,[left,replacement[3]])
assert.ok(replacement.includes(old))

const start=at(state,1800),finish=B.hit(state,[0,3600],50,100,start)
assert.equal(B.plan(start,finish,1800,false),null)
const extended=B.plan(start,finish).parts[0]
assert.deepEqual(extended.replace,[old])
assert.equal(extended.length,2700)
assert.ok(B.valid(lane,extended.entry))

// Rounding the merged length up to a 300 mm module can reach another cut.
// In either object order the resulting ramp must fit its remaining neighbours.
const next=existing('next',1900)
for(const items of [[...lane,old,next],[...lane,next,old]]){
 assert.equal(B.maxWidth(items,old),1800)
 assert.equal(B.maxWidth(items,old,-1),1800)
 assert.equal(B.maxWidth(items,old,1),3900)
 const part=click(at(B.prepare(items),-1600)).parts[0]
 assert.ok(part.replace.includes(old))
 assert.ok(B.valid(items.filter(o=>!part.replace.includes(o)),part.entry))
}
const lots=AtlasLots.example().objects,bank=B.prepare(lots)
assert.equal(B.hit(bank,[13200,-3000],10),null)
assert.equal(B.hit(bank,[16200,-3000],10),null)
for(const x of [17600,-4800]){
 const h=B.hit(bank,[x,-3000],10)
 assert.ok(h)
 const withCut=G.context([...lots,click(h).parts[0].entry])
 assert.ok(withCut.entries.get('site-garage').ramp.through)
}
// A dropped kerb that is let go anywhere stays on the nearest kerb that has room
// for it. Without `far` it is only taken from right beside one.
let moved=0
for(const angle of angles){
 const at=(x,y)=>R.rot([x,y,0],angle).map((n,i)=>n+[300,-700,0][i])
 const place=(id,code,x,y,opt={},turn=0)=>obj(id,code,...at(x,y).slice(0,2),opt,(angle+turn)%360)
 const street=[place('r',road,0,0,{lengthMm:30000}),place('n',paving,0,-5100,{lengthMm:30000}),place('s',paving,0,5100,{lengthMm:30000})]
 const cut=(id,x,side=1,widthMm=1800)=>({...place(id,ramp,x,side*4650,{widthMm,walkHeightMm:150},side>0?180:0)})
 const go=(x,y,objects,far=60000,widthMm=1800)=>B.snap({...cut('moved',0,1,widthMm),position:at(x,y)},objects,100,300,far)
 const is=(result,x,side)=>{
  assert.deepEqual(result?.position.map(Math.round),cut('',x,side).position.map(Math.round))
  assert.equal(result.rotation,cut('',x,side).rotation)
  moved++
 }
 is(go(3000,4650,street),3000,1)
 assert.equal(go(3000,9000,street,0),null)
 is(go(3000,9000,street),3000,1)
 is(go(3000,40000,street),3000,1)
 assert.equal(go(3000,40000,street,20000),null)
 // On the street it goes to the near kerb, past the end to the last spot.
 is(go(-4000,-900,street),-4000,-1)
 is(go(-4000,900,street),-4000,1)
 is(go(22000,6000,street),14100,1)
 // Beside one that is there already, on the side of the hand.
 for(const side of [-1,1]){
  const spot=go(2000+side*200,4650,[...street,cut('old',2000)]),apart=Math.abs(R.rot(spot.position.map((n,i)=>n-at(2000,4650)[i]),-angle)[0])
  assert.ok(apart>=2400-50&&apart<=2500,apart)
  assert.ok(B.valid([...street,cut('old',2000)],{...cut('moved',0),...spot}))
  moved++
 }
 // Wider than any free stretch of kerb: there is no spot.
 const full=[-12000,-6000,0,6000,12000].map(x=>cut('c'+x,x,1,4800)),south=[street[0],street[2],...full]
 assert.equal(go(1000,4650,south,60000,3600),null)
}
console.log('PASS · '+moved+' dropped kerbs that were let go away from their kerb')
console.log('PASS · '+cases+' street orientations and widths, '+pairs+' square joins in four views, junction strokes, detached paving, protected landings and merged ramps')
