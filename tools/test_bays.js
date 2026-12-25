// node tools/test_bays.js — what the drawing dialog proposes from the patches of a front
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['extrude','facility','daylight','buildings','bays'])require('../app/'+name)
const E=AtlasExtrude,F=AtlasFacility,B=AtlasBays,D=AtlasDaylight
const rect=[[0,0],[1,0],[1,1],[0,1]],glass='#223344'
const patch=(x,y,w,h,color=glass)=>({x,y,w,h,color})

// Four rows of four windows over a shop with a sign and a door.
const house={nameKo:'상가',kind:'building',widthMm:9100,heightMm:13200,depthMm:7000,profile:rect,color:'#b8654a',details:[
 patch(0,0,1,.035,'#8d4a35'),
 ...[0,1,2,3].flatMap(r=>[0,1,2,3].map(c=>patch(.076+c*.235,.083+r*.167,.144,.109))),
 patch(.06,.78,.38,.22,'#2f3d46'),patch(.5,.76,.44,.0625,'#f7f7f2'),patch(.606,.844,.227,.156,'#3a2b22')]}
const roles=B.openings(house).reduce((n,p)=>({...n,[p.role]:(n[p.role]||0)+1}),{})
assert.deepEqual(roles,{window:17,sign:1,door:1})
assert.equal(B.rhythm(house,'x').run.length,4)
assert.equal(B.rhythm(house,'y').run.length,4)
// The storeys do not depend on the size that was guessed before.
for(const heightMm of [2400,6000,13200,30000])assert.equal(B.storeys({...house,heightMm,widthMm:heightMm*.69}),5)
assert.equal(B.heightOf(5),16200)
for(const n of [1,2,5,12,30])assert.equal(B.floorsOf(B.heightOf(n)),n)

const x=B.propose(house,'x'),y=B.propose(house,'y')
assert.equal(x.repeatDetails,true)
assert.equal(y.bays,4)
const door=house.details.at(-1),W=house.widthMm
// The bays in the middle repeat, one stays at each corner. The storey with the
// door and the sign stays below.
assert.equal(x.bays,2)
assert.ok(x.startMm>=(.076+.144)*W-1&&x.endMm<=(.076+3*.235)*W+1)
assert.ok(y.endMm<=.76*house.heightMm+1)
const model=F.read({...house,stretch:x,crossStretch:y})
assert.deepEqual(F.parse(F.serialize(model)),model)
// At its own size a front looks exactly as it was drawn.
const own=o=>E.patches(o).map(({lo,hi,color})=>[...lo,...hi].map(n=>Math.round(n*1e6)).join()+color).sort()
assert.deepEqual(own(model),own(house))

// Growing by whole bays keeps every window as wide and as far from the next one.
const spread=(o,color=glass)=>{
 const list=E.patches(o).filter(p=>p.color===color),at=(k,L)=>[...new Set(list.map(p=>Math.round(p.lo[k]*L)))].sort((a,b)=>a-b)
 return {count:list.length,columns:at(0,o.widthMm),rows:at(1,o.heightMm),wide:Math.round((list[0].hi[0]-list[0].lo[0])*o.widthMm)}
}
const pitchX=(x.endMm-x.startMm)/(x.bays||1),pitchY=(y.endMm-y.startMm)/y.bays
const grown={...model,widthMm:W+3*pitchX,heightMm:model.heightMm+2*pitchY}
const before=spread(model),after=spread(grown)
assert.equal(after.columns.length,7)
assert.equal(after.rows.length,6)
assert.equal(after.count,42)
assert.ok(Math.abs(after.wide-before.wide)<=2)
for(const line of [after.columns,after.rows])for(let i=2;i<line.length;i++)assert.ok(Math.abs(line[i]-2*line[i-1]+line[i-2])<=60,line.join())
// However wide the house gets, there is one door as large as before and one sign.
for(const more of [0,1,2,3,7]){
 const wide={...model,widthMm:W+more*pitchX},found=spread(wide,door.color)
 assert.equal(found.count,1)
 assert.ok(Math.abs(found.wide-door.w*W)<=1)
 assert.equal(spread(wide,'#f7f7f2').count,1)
}
// Smaller by one storey: a row less, the rest where it was.
assert.equal(spread({...model,heightMm:model.heightMm-pitchY}).rows.length,3)
for(let mm=B.base(model).y-3*pitchY;mm<60000;mm+=700)assert.ok(E.patches({...model,heightMm:Math.round(mm/100)*100}).every(p=>
 p.lo.concat(p.hi).every(n=>n>=-1e-9&&n<=1+1e-9)&&p.hi[1]>p.lo[1]))

// The photo is cut into the same pieces as the drawing.
const [across,up]=E.slices(grown)
for(const [list,length] of [[across,grown.widthMm],[up,grown.heightMm]]){
 assert.equal(list[0].at,0)
 assert.ok(Math.abs(list.at(-1).end-length)<1e-6)
 list.forEach((s,i)=>i&&assert.ok(Math.abs(s.at-list[i-1].end)<1e-6))
}
assert.equal(across.filter(s=>s.zone).length,(x.bays||1)+3)
assert.deepEqual(E.slices({...house})[0],[{from:0,to:1,at:0,end:W}])
for(const p of E.patches(grown).filter(p=>p.color===glass)){
 const d=grown.details[p.index],s=across.find(s=>p.lo[0]*grown.widthMm>=s.at-1&&p.hi[0]*grown.widthMm<=s.end+1)
 const there=s.at+(d.x-s.from)/(s.to-s.from)*(s.end-s.at)
 assert.ok(Math.abs(there-p.lo[0]*grown.widthMm)<2)
}

const middle=n=>Math.round((.076+.072+.235*(n+.5))*W/100)*100
// A shop front runs on below the bays: a board with letters, a window with bars,
// a long window with a bar in every bay.
const ink='#1b3a5c',bar='#f0f0ea',board=[.05,.755,.86,.06]
const shop={...house,details:[
 ...[0,1,2,3].flatMap(r=>[0,1,2,3].map(c=>patch(.076+c*.235,.083+r*.167,.144,.109))),
 patch(...board,'#f7f7f2'),...[0,1,2,3,4].map(i=>patch(.3+i*.06,.77,.04,.03,ink)),
 patch(.06,.84,.6,.14,'#2f3d46'),patch(.255,.84,.012,.14,bar),patch(.455,.84,.012,.14,bar),
 patch(.72,.84,.2,.16,'#3a2b22')]}
const zoneX={axis:'x',startMm:middle(0),endMm:middle(2),baseMm:W,repeatDetails:true,bays:2}
const shopfront=F.read({...shop,stretch:zoneX}),wideShop={...shopfront,widthMm:W+3*2100}
const spans=(o,color)=>E.patches(o).filter(p=>p.color===color).map(p=>[p.lo[0]*o.widthMm,p.hi[0]*o.widthMm])
assert.equal(spans(wideShop,glass).length,4*7)
assert.equal(spans(wideShop,'#f7f7f2').length,1)
// Five letters as large as before and as far apart, their place on the board kept.
const letters=spans(wideShop,ink),was=spans(shopfront,ink),[[l,r]]=spans(wideShop,'#f7f7f2'),[[l0,r0]]=spans(shopfront,'#f7f7f2')
assert.equal(letters.length,5)
letters.forEach(([a,b],i)=>{
 assert.ok(Math.abs(b-a-.04*W)<1)
 assert.ok(!i||Math.abs(a-letters[i-1][0]-.06*W)<1)
})
assert.ok(Math.abs((letters[0][0]-l)/(r-letters[4][1])-(was[0][0]-l0)/(r0-was[4][1]))<.01)
// Letters are not bars: two of them as far apart as the bays change nothing.
const crowded=F.read({...shop,details:[patch(...board,'#f7f7f2'),...Array.from({length:12},(_,i)=>patch(.2+i*.0588,.77,.04,.03,ink))],stretch:zoneX})
assert.equal(spans({...crowded,widthMm:W+3*2100},ink).length,12)
// The bars of the shop window move apart with it and stay thin, no bar is added.
const bars=spans(wideShop,bar),[[a1,b1]]=spans(wideShop,'#2f3d46')
assert.equal(bars.length,2)
bars.forEach(([a,b],i)=>{
 assert.ok(Math.abs(((a+b)/2-a1)/(b1-a1)-[.335,.6683][i])<.002)
 assert.ok(Math.abs(b-a-.012*W)<1)
})
// Bars in the beat of the bays belong to the bays: one more with each of them.
const long=F.read({...shop,details:[patch(.02,.3,.96,.2,'#2f3d46'),...[0,1,2,3].map(c=>patch(.145+c*.235,.3,.012,.2,bar))],stretch:zoneX})
assert.equal(spans({...long,widthMm:W+3*2100},bar).length,7)
// One bay is counted, too: a saved drawing grows like it did when it was tried.
const single=F.read({...shop,stretch:{axis:'x',startMm:middle(0),endMm:middle(1),baseMm:W,repeatDetails:true,bays:1}})
assert.equal(single.stretch.bays,1)
assert.deepEqual(F.parse(F.serialize(single)),single)
assert.equal(spans({...single,widthMm:W+3*2100},ink).length,5)
// A drawing from before keeps its look: whatever fits the zone is repeated.
const older=F.read({...shop,stretch:{axis:'x',startMm:1500,endMm:7600,baseMm:W,repeatDetails:true}})
assert.equal(spans({...older,widthMm:1500+2*6100+1500},ink).length,10)
// The photo follows: the wall is covered once and the letters are where they are drawn.
// Also where a sign crosses the bays and the glass below it the guide of the other zone.
const low={axis:'y',startMm:Math.round(.86*house.heightMm/100)*100,endMm:Math.round(.95*house.heightMm/100)*100,baseMm:house.heightMm,repeatDetails:true,bays:1}
const both=F.read({...wideShop,crossStretch:low})
// The first layer covers it, what is painted on top never leaves the wall.
const layers=o=>{
 const list=E.pieces(o)
 for(const [x,y] of list){
  assert.ok(x.to>x.from&&x.end>x.at&&y.to>y.from&&y.end>y.at)
  assert.ok(x.at>-.01&&x.end<o.widthMm+.01&&y.at>-.01&&y.end<o.heightMm+.01)
 }
 return list.filter(p=>!p[2])
}
for(const o of [shopfront,wideShop,grown,{...wideShop,crossStretch:y,heightMm:20000},both,{...both,heightMm:15300}]){
 const list=layers(o)
 assert.ok(Math.abs(list.reduce((n,[x,y])=>n+(x.end-x.at)*(y.end-y.at),0)/(o.widthMm*o.heightMm)-1)<1e-6)
 for(const [u,v] of [[.013,.021],[.271,.413],[.507,.781],[.741,.913],[.983,.977]])
  assert.equal(list.filter(([x,y])=>u*o.widthMm>=x.at&&u*o.widthMm<x.end&&v*o.heightMm>=y.at&&v*o.heightMm<y.end).length,1)
}
const at=(o,u,v)=>layers(o).filter(([x,y])=>u>=x.from&&u<x.to&&v>=y.from&&v<y.to).map(([x,y])=>[x.at+(u-x.from)/(x.to-x.from)*(x.end-x.at),y.at+(v-y.from)/(y.to-y.from)*(y.end-y.at)])
for(const o of [wideShop,both])for(const [i,[a,b]] of letters.entries()){
 const found=at(o,.32+i*.06,.785)
 assert.equal(found.length,1)
 assert.ok(Math.abs(found[0][0]-(a+b)/2)<1)
}
assert.equal(at(wideShop,.076+.235*1.3,.1).length,3)

// A stair window runs on through every new storey, on the drawing and on the photo.
// It stands between two bays and is not cut by them.
const pale='#8899aa',stairs=F.read(B.zones({...house,details:[...house.details,patch(.46,.04,.08,.68,pale)]}))
assert.equal(B.baysIn(stairs,'x',model.stretch.startMm,model.stretch.endMm),1)
assert.equal(B.baysIn(model,'x',model.stretch.startMm,model.stretch.endMm),2)
for(const o of [stairs,{...stairs,heightMm:stairs.heightMm+3*pitchY},{...stairs,widthMm:W+2*pitchX,heightMm:stairs.heightMm+2*pitchY}]){
 const panes=E.patches(o).filter(p=>p.color===pale),pieces=E.pieces(o)
 assert.equal(new Set(panes.map(p=>p.lo[1])).size,1)
 for(const {lo,hi} of panes)assert.ok(Math.abs((hi[0]-lo[0])*o.widthMm/(.08*W)-1)<.12)
 layers(o)
 for(const {lo,hi} of panes)for(let i=1;i<20;i++){
  const u=(lo[0]+hi[0])/2*o.widthMm,v=(lo[1]+(hi[1]-lo[1])*i/20)*o.heightMm
  const [x,y]=pieces.findLast(([x,y])=>u>=x.at&&u<x.end&&v>=y.at&&v<y.end)
  const [s,t]=[[x,u],[y,v]].map(([p,n])=>p.from+(n-p.at)/(p.end-p.at)*(p.to-p.from))
  assert.ok(s>.46&&s<.54&&t>.04-1e-6&&t<.72+1e-6)
 }
}

// Small stair windows half way between the storeys come with every new one.
const steps=F.read({...house,details:[...house.details,...[0,1,2].map(i=>patch(.46,.083+.0545+.167*(i+.5)-.02,.08,.04,pale))],stretch:x,crossStretch:y})
assert.deepEqual([0,1,2,5,-1].map(n=>E.patches({...steps,heightMm:steps.heightMm+n*pitchY}).filter(p=>p.color===pale).length),[3,3,4,6,2])

// A zone drawn by hand: equal bays where the windows allow it, one block else.
assert.equal(B.baysIn(model,'x',middle(0),middle(2)),2)
assert.equal(B.baysIn(model,'x',middle(0),middle(1)),1)
assert.equal(B.baysIn(model,'x',middle(0),middle(2)+900),1)
for(const n of [0,1,2])assert.ok(B.gaps(model,'x').some(g=>Math.abs(g-middle(n))<=100))

// Nothing repeats on a shelter: the glass between the posts grows.
const shelter={nameKo:'정류장',widthMm:4000,heightMm:2600,depthMm:1500,color:'#445566',
 profile:[[0,0],[1,0],[1,.1],[.95,.1],[.95,1],[.92,1],[.92,.1],[.08,.1],[.08,1],[.05,1],[.05,.1],[0,.1]],details:[]}
assert.deepEqual(B.propose(shelter,'x'),{axis:'x',startMm:400,endMm:3600,baseMm:4000,bays:1})
F.read({...shelter,stretch:B.propose(shelter,'x')})
for(const o of [shelter,house,{...house,details:[]},{...house,widthMm:300,heightMm:200,details:[]},{...shelter,widthMm:100,heightMm:100}])
 for(const axis of ['x','y']){
  const s=B.propose(o,axis)
  if(s)F.read({...o,stretch:s})
 }

// Small houses without a beat, under every kind of roof: the wall between the
// windows gives way, a storey is added above the door, the roof stays whole.
const roofs={flat:rect,gable:[[0,.35],[.5,0],[1,.35],[1,1],[0,1]],shed:[[0,0],[1,.22],[1,1],[0,1]],
 mansard:[[0,.28],[.16,0],[.84,0],[1,.28],[1,1],[0,1]],
 overhang:[[0,.36],[.5,0],[1,.36],[.96,.36],[.96,1],[.04,1],[.04,.36]]}
const wood='#6b4428',small=(x,y,w,h)=>patch(x,y,w,h)
const fronts={two:[small(.13,.48,.17,.19),small(.7,.48,.17,.19),patch(.42,.69,.16,.31,wood)],
 dormer:[small(.44,.17,.12,.12),small(.13,.48,.17,.19),small(.7,.48,.17,.19),patch(.42,.69,.16,.31,wood)],
 four:[...[.42,.61].flatMap(y=>[0,1,2,3].map(i=>small(.06+i*.25,y,.13,.12))),patch(.42,.82,.13,.18,wood)],
 one:[small(.15,.6,.24,.2),patch(.65,.64,.17,.36,wood)]}
for(const [roof,profile] of Object.entries(roofs))for(const [kind,list] of Object.entries(fronts)){
 if(kind==='dormer'&&(roof==='flat'||roof==='shed'))continue
 const name=roof+' '+kind,o={...house,widthMm:kind==='four'?14000:8500,heightMm:kind==='four'?13200:7100,profile,details:[
  ...(roof==='flat'?[]:[patch(0,0,1,Math.max(...profile.flatMap(([,y])=>y<1?[y]:[])),'#a5483a')]),...list]}
 const model=F.read(B.zones(o)),{stretch:x,crossStretch:y}=model,door=list.at(-1)
 assert.ok(x.axis==='x'&&y.axis==='y',name)
 assert.deepEqual(own(model),own(o),name)
 // The proposal stays out of the roof, and off the only door of a small house.
 assert.ok(y.startMm>=Math.max(...profile.flatMap(([,y])=>y<1?[y]:[]))*o.heightMm-1,name)
 assert.ok(y.endMm<=(1-door.h)*o.heightMm+1,name)
 for(const [more,higher] of [[-300,0],[0,3100],[700,0],[2600,6200],[7300,900],[20000,12000]]){
  const big=F.read({...model,widthMm:Math.max(F.minSize(model,'widthMm'),model.widthMm+more),heightMm:model.heightMm+higher}),at=JSON.stringify([name,more,higher])
  const list=E.patches(big),mm=(p,k)=>[p.lo[k],p.hi[k]].map(v=>v*(k?big.heightMm:big.widthMm))
  // One door, on the ground, as large as it was.
  const doors=list.filter(p=>p.color===wood)
  assert.equal(doors.length,1,at)
  const [l,r]=mm(doors[0],0),[t,b]=mm(doors[0],1)
  if(more>=0)assert.ok(Math.abs(r-l-door.w*model.widthMm)<1,at)
  assert.ok(Math.abs(b-t-door.h*model.heightMm)<20&&Math.abs(b-big.heightMm)<1,at)
  // Windows keep their size, too: only whole bays and storeys are added.
  for(const p of list.filter(p=>p.color===glass)){
   const [a,c]=mm(p,0),[e,f]=mm(p,1),d=big.details[p.index]
   if(more>=0)assert.ok((c-a)/(d.w*model.widthMm)>.74&&(c-a)/(d.w*model.widthMm)<1.34,at)
   assert.ok((f-e)/(d.h*model.heightMm)>.66&&(f-e)/(d.h*model.heightMm)<1.5,at)
   assert.ok(c<l+1||a>r-1||f<t+1,at)
  }
  // Slopes run from end to end without a bend.
  for(let i=0;i<profile.length;i++){
   const [a,c]=[profile[i],profile[(i+1)%profile.length]]
   if(a[0]!==c[0]&&a[1]!==c[1])assert.equal(E.splitEdge(big,i).length,2,at)
  }
  if(roof==='gable')assert.ok(Math.abs(E.map(big,[.5,0])[0]-big.widthMm/2)<1,at)
  // The photo is laid the same way, everywhere once.
  const pieces=layers(big)
  assert.ok(Math.abs(pieces.reduce((n,[x,y])=>n+(x.end-x.at)*(y.end-y.at),0)/(big.widthMm*big.heightMm)-1)<1e-6,at)
  const there=pieces.filter(([x,y])=>door.x+door.w/2>=x.from&&door.x+door.w/2<x.to&&.93>=y.from&&.93<y.to)
  assert.equal(there.length,1,at)
  assert.ok(Math.abs(there[0][0].at+(door.x+door.w/2-there[0][0].from)/(there[0][0].to-there[0][0].from)*(there[0][0].end-there[0][0].at)-(l+r)/2)<1,at)
  for(const p of list.filter(p=>p.color===glass)){
   const d=big.details[p.index],[a,c]=mm(p,0),[e,f]=mm(p,1)
   assert.ok(pieces.some(([x,y])=>(a+c)/2>=x.at&&(a+c)/2<=x.end&&(e+f)/2>=y.at&&(e+f)/2<=y.end&&
    Math.abs(x.from+((a+c)/2-x.at)/(x.end-x.at)*(x.to-x.from)-d.x-d.w/2)<.004&&Math.abs(y.from+((e+f)/2-y.at)/(y.end-y.at)*(y.to-y.from)-d.y-d.h/2)<.004),at)
  }
 }
 // A house with two rows of its own beat or a free row gets storeys, not a high wall.
 if(kind!=='one')assert.ok(E.patches({...model,heightMm:model.heightMm+6200}).filter(p=>p.color===glass).length>list.filter(d=>d.color===glass).length,name)
}
// A gate in a high house is wider than a door, and there once as well. A stair
// that is glass from the ground to the roof does not stop the storeys above it.
const gate='#5a4632',tower={...house,widthMm:25000,heightMm:40600,details:[
 ...Array.from({length:12},(_,r)=>r).flatMap(r=>[0,1,2,3,4,5,6,7].map(c=>patch(.03+c*.12,.01+r*.077,.09,.05))),patch(.43,.95,.14,.05,gate)]}
const block=F.read(B.zones(tower)),blockWide={...block,widthMm:43000,heightMm:52000}
assert.ok(block.stretch.bays>3)
for(const o of [block,blockWide]){
 const gates=E.patches(o).filter(p=>p.color===gate)
 assert.equal(gates.length,1)
 assert.ok(Math.abs((gates[0].hi[0]-gates[0].lo[0])*o.widthMm-.14*25000)<1)
 assert.equal(layers(o).filter(([x,y])=>.5>=x.from&&.5<x.to&&.97>=y.from&&.97<y.to).length,1)
 assert.equal(E.kept(o).length,1)
}
assert.equal(spread({...block,widthMm:25000+3*(block.stretch.endMm-block.stretch.startMm)/block.stretch.bays}).columns.length,11)
const glassStair=F.read(B.zones({...house,details:[...house.details.slice(0,-3),patch(.47,.06,.07,.94,pale)]}))
assert.ok(E.patches({...glassStair,heightMm:glassStair.heightMm+6400}).filter(p=>p.color===glass).length>16)
assert.ok(E.patches({...glassStair,widthMm:W+4*pitchX}).filter(p=>p.color===glass).length>16)
// A lamp beside the door or on a sign goes along with it, and a hand finds it there.
const lamps=[[door.x+door.w/2,.82],[.52,.79],[.3,.5],[.02,.9]]
for(const o of [model,grown,{...model,widthMm:W+5300},{...grown,widthMm:W-900}])for(const p of lamps){
 const wall=E.spot(o,p),back=E.unspot(o,wall)
 assert.ok(Math.abs(back[0]-p[0])<1e-6&&Math.abs(back[1]-p[1])<1e-6)
 const [x,y]=E.unmap(o,E.map(o,p))
 assert.ok(Math.abs(x-p[0])<1e-6&&Math.abs(y-p[1])<1e-6)
}
const [over]=E.spot(grown,lamps[0]),[leaf]=E.patches(grown).filter(p=>p.color===door.color)
assert.ok(Math.abs(over-(leaf.lo[0]+leaf.hi[0])/2*grown.widthMm)<1)
// Drawings from before know nothing of this: their zone moves everything in it.
const oldHouse=F.read({...house,widthMm:12500,profile:roofs.gable,details:fronts.two,stretch:{axis:'x',startMm:2700,endMm:5800,baseMm:8500}})
assert.ok(!('bays' in oldHouse.stretch))
assert.deepEqual(E.splitEdge(oldHouse,0).length,3)
const [plainDoor]=E.patches(oldHouse).filter(p=>p.color===wood)
assert.ok(Math.abs((plainDoor.hi[0]-plainDoor.lo[0])*12500-.16*8500*7100/3100)<1)

// The slopes behind the front have the colour that covers it down to the eaves.
// A gable that is wall, a flat roof and a dormer say nothing about them.
for(const [name,profile] of Object.entries(roofs)){
 const low=E.eaves(profile),read=(...top)=>B.prepare({ratio:1.2,profile,color:'#e8dcc4',details:[...top,...fronts.two]},{kind:'building'}).model.faces
 assert.deepEqual(read(patch(0,0,1,low||.3,'#a5483a')),low?{top:{color:'#a5483a',details:[]}}:undefined,name)
 for(const other of [[],[patch(0,0,1,low||.3,'#e6dac2')],[patch(.4,0,.2,low||.3,'#a5483a')]])assert.equal(read(...other),undefined,name)
}
// A bus stop: its glass and its sign shine, its bench and its roof do not.
const stop={...shelter,details:[patch(.02,0,.3,.06,'#e8a13a'),patch(0,.1,1,.03,'#5d6f7d'),patch(.08,.2,.84,.5,'#9fc9d6'),patch(.25,.8,.5,.05,'#8a6a4b')]}
assert.deepEqual(B.openings(stop).map(p=>[p.index,p.role]),[[0,'sign'],[2,'window']])
assert.deepEqual(B.light(stop,'all').details.map(d=>!!d.lit),[true,false,true,false])

// Light: the mark is optional, survives a file and changes nothing by day.
const some=B.light(model,'some'),all=B.light(model,'all'),none=B.light(all,'none')
assert.deepEqual(none,model)
const lit=o=>o.details.filter(d=>d.lit).length
assert.ok(lit(some)>4&&lit(some)<16)
assert.equal(lit(all),19)
assert.equal(all.details.at(-2).lit,'#f7f7f2')
assert.equal(all.details.at(-1).lit,true)
assert.ok(!all.details[0].lit)
assert.notDeepEqual(B.light(model,'some',1),some)
// The glass of a shop is no sign, however low it is. It shines whenever some of the windows do.
{
 const front={kind:'building',nameKo:'상가',widthMm:23000,heightMm:19300,depthMm:9000,profile:[[0,0],[1,0],[1,1],[0,1]],color:'#d5d8da',details:[
  ...Array.from({length:60},(_,i)=>({x:.027+i%12*.0793,y:.042+Math.floor(i/12)*.178,w:.0735,h:.102,color:glass})),
  {x:.027,y:.92,w:.946,h:.08,color:glass},{x:.464,y:.923,w:.073,h:.077,color:'#8ca4af'}]}
 const found=B.openings(front),shop=found.find(p=>p.w>.9)
 assert.deepEqual([shop.role,shop.shop],['window',true]);assert(!found.some(p=>p.role==='sign'))
 for(let seed=0;seed<6;seed++)assert(B.light(front,'some',seed).details[60].lit)
 // It does not disturb the beat of the windows above either.
 const x=B.propose(front,'x');assert(x.bays>=8&&x.repeatDetails,JSON.stringify(x));assert.equal(B.floors(front),6)
 // A tub of flowers and what sticks in from the side of the street stay dark.
 const street={...front,details:[...front.details.slice(0,60),{x:.1,y:.975,w:.06,h:.025,color:'#c13b2e'},{x:.94,y:.86,w:.06,h:.06,color:glass}]}
 assert(!B.openings(street).some(p=>p.index===60),'a tub is no window')
 for(let seed=0;seed<6;seed++)assert(!B.light(street,'some',seed).details[61].lit)
 assert(B.light(street,'all').details[61].lit,'a person can still light it')
 // So does every tall pane of a shop, however many there are beside its door.
 const small={...front,widthMm:9800,heightMm:4000,details:[patch(.04,.4,.2,.52),patch(.27,.4,.2,.52),patch(.54,.36,.14,.64,'#6b8792'),patch(.74,.4,.2,.52)]}
 assert.deepEqual(B.openings(small).map(p=>[p.role,!!p.shop]),[['window',true],['window',true],['door',false],['window',true]])
 for(let seed=0;seed<6;seed++)assert.deepEqual(B.light(small,'some',seed).details.map(d=>!!d.lit),[true,true,true,true])
}
// The frame of the door may reach a hand's breadth into the bays: both corners stay.
{
 const W=11700,H=16200,at=(x,y,w,h,color)=>patch(x/W,y/H,w/W,h/H,color)
 const front={...house,widthMm:W,heightMm:H,details:[...[0,1,2,3].flatMap(r=>[0,1,2,3].map(c=>at(1230+c*2332,420+r*2880,1890,2360))),at(890,13830,5940,1880,'#324450'),at(7890,13400,2160,2800,'#6b8792')]}
 const x=B.propose(front,'x')
 assert.deepEqual([x.startMm,x.endMm,x.bays],[3200,7900,2])
}
// Three shop windows under three columns, each with a rhythm of its own.
{
 const at=(x,y,w,h,color)=>patch(x/10900,y/16200,w/10900,h/16200,color)
 const front={...house,widthMm:10900,heightMm:16200,details:[at(0,12500,10900,780,'#205040'),
  ...[0,1,2,3].flatMap(r=>[624,4244,7863].map(x=>at(x,1000+r*2900,2328,1750))),...[388,3721,7053].map(x=>at(x,13570,3037,2630,'#405060'))]}
 const panes=o=>E.patches(o).filter(p=>p.color==='#405060').map(({lo,hi})=>[lo[0]*o.widthMm,hi[0]*o.widthMm]).sort((a,b)=>a[0]-b[0])
 const gaps=o=>panes(o).slice(1).map((p,i)=>p[0]-panes(o)[i][1])
 // Whatever the picture shows at a place of the wall, the drawing has it there.
 const agree=(o,what)=>{
  const pieces=E.pieces(o),y=14900,own=panes(o),old=panes(front)
  for(let u=60;u<o.widthMm-60;u+=40){
   if(own.flat().some(e=>Math.abs(e-u)<45))continue
   const [x]=pieces.findLast(([x,q])=>u>=x.at&&u<x.end&&y>=q.at&&y<q.end),from=(x.from+(u-x.at)/(x.end-x.at)*(x.to-x.from))*10900
   assert.equal(old.some(([l,r])=>from>l&&from<r),own.some(([l,r])=>u>l&&u<r),`${what}: photo and drawing differ at ${u}`)
  }
 }
 const x=B.propose(front,'x')
 assert.equal(x.bays,1);assert.ok(panes(front).every(([l,r])=>r<=x.startMm||l>=x.endMm||l>=x.startMm&&r<=x.endMm),'no edge of the zone cuts a shop window')
 for(const widthMm of [10900,12900,14700,18800,23000,30100]){
  const o={...front,widthMm,stretch:x},g=gaps(o)
  assert.ok(Math.max(...g)-Math.min(...g)<120,`${widthMm}: gaps of ${g.map(Math.round)}`)
  agree(o,widthMm)
 }
 // A zone that a hand put across a shop window: the picture still tells the truth.
 for(const [startMm,endMm] of [[3600,7200],[3000,6900],[2000,8000],[4500,9900]])for(const widthMm of [8300,14700,18800,24000])
  agree({...front,widthMm,stretch:{...x,startMm,endMm}},[startMm,endMm,widthMm].join())
}
// Glass in the colour of the wall is a window all the same when a frame runs
// around it, and wall when nothing does.
{
 const wall='#5d6a78',rows=[0,1,2].flatMap(r=>[0,1,2].map(c=>[.1+c*.3,.08+r*.3])),plain={...house,color:wall}
 const panes=rows.map(([x,y])=>patch(x+.02,y+.015,.16,.13,wall)),frames=rows.map(([x,y])=>patch(x,y,.2,.16,'#f1ede4'))
 assert.equal(B.openings({...plain,details:rows.flatMap((_,i)=>[frames[i],panes[i]])}).filter(p=>p.role==='window').length,9)
 assert.equal(B.openings({...plain,details:panes}).length,0)
}
assert.deepEqual(F.parse(F.serialize(all)),all)
assert.deepEqual(F.read({...model,details:model.details.map(d=>({...d,lit:false}))}),model)
for(const bad of ['yes',5,{},null,'#12','url(#x)'])assert.throws(()=>F.read({...house,details:[{...house.details[0],lit:bad}]}))
assert.equal(F.read({...house,stretch:{axis:'x',startMm:1000,endMm:3000,baseMm:9100,bays:1}}).stretch.bays,1)
for(const bad of [0,25,1.5,'2',null])assert.throws(()=>F.read({...house,stretch:{...x,bays:bad}}))
assert.throws(()=>F.read({...house,stretch:{axis:'x',startMm:1000,endMm:3000,baseMm:9100,bays:2}}))
assert.throws(()=>F.read({...house,details:Array(F.maxDetails+1).fill(house.details[0])}))
assert.ok(F.serialize({...all,details:Array(F.maxDetails).fill({...all.details[2],x:.123456,y:.654321}),
 faces:Object.fromEntries(Object.keys(F.faces).map(k=>[k,{color:glass,details:Array(24).fill(all.details[2])}]))}).length<F.maxBytes)

globalThis.AtlasInks={current:()=>({mode:'original'})}
const plain=E.draw(model,45).html,shining=E.draw(all,45).html
assert.equal(D.bake(shining,null),plain)
assert.equal(D.plain(shining),plain)
assert.match(shining,/fill="var\(--lit[2-4]-223344,#223344\)"/)
assert.match(shining,/fill="var\(--lit3-f7f7f2-f7f7f2,#f7f7f2\)"/)
const scene=environment=>({view:45,style:{windowFill:'#445566',laneMarking:'#ffffff'},drawings:{'drawing.1':all},environment})
const item={x:0,y:0,angle:45,code:'drawing.1',instanceId:'a',html:shining,options:F.sizes(all)}
const vars=environment=>D.lighting(scene(environment),[item],()=>[0,0]).vars
const colour=(text,key)=>text.match(new RegExp('--'+key+':(#[0-9a-f]{6})'))?.[1]
const luma=c=>parseInt(c.slice(1,3),16)+parseInt(c.slice(3,5),16)+parseInt(c.slice(5),16)
const key=shining.match(/--(lit[2-4]-223344)/)[1]
// Off by day, warm at night, and as bright as the windows of the scene are set.
assert.equal(colour(vars({...D.presets.day,shadow:0}),key),glass)
const night=vars({...D.presets.night,shadow:0}),dim=vars({...D.presets.night,shadow:0,windows:30}),dark=vars({...D.presets.night,shadow:0,windows:0})
assert.ok(luma(colour(night,key))>450)
assert.ok(luma(colour(dim,key))<luma(colour(night,key))-120)
assert.equal(colour(dark,key),D.nightColor(glass))
assert.ok(luma(colour(night,'lit3-f7f7f2-f7f7f2'))>600)
const fx=D.lighting(scene({...D.presets.night,shadow:0}),[item],()=>[0,0]),baked=D.bake(shining,fx)
assert.doesNotMatch(baked,/var\(/)
assert.ok(baked.includes('fill="'+colour(night,key)+'"'))
assert.doesNotMatch(D.night(shining),/var\(|%/)
console.log('PASS · rows, columns, storeys, equal bays, door and sign once, small houses under every roof, lettering, photo pieces, shop windows with a rhythm of their own, lamps, lit windows by day and night')
