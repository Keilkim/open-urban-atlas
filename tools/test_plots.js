// node tools/test_plots.js
// Ground never lies on ground. However streets, walks, junctions and lots are thrown
// over each other, what is left of the lots is compared with a count of every square.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','bearing','kits','avenue','contacts','striping','ground','slabs','junction','snapping','lots','inks',
 'extrude','facility','daylight','buildings','forecourt','access','constraints','plots'])require('../app/'+file)
const P=AtlasPlots,C=AtlasConstraints,PAVING='sidewalk.paving'
let seed=20261225,count=0
const random=()=>{seed=Math.imul(seed^seed>>>15,seed|1);seed^=seed+Math.imul(seed^seed>>>7,seed|61);return((seed^seed>>>14)>>>0)/4294967296}
const pick=(a,b)=>Math.round((a+random()*(b-a))/100)*100
const make=(code,[l,t,r,b],options,turned=false)=>({instanceId:'o'+ ++count,code,position:[(l+r)/2,(t+b)/2,0],rotation:turned?90:0,
 options:{...options,...(code==='road.straight'?{lengthMm:turned?b-t:r-l,roadWidthMm:turned?r-l:b-t}:{lengthMm:turned?b-t:r-l,walkWidthMm:turned?r-l:b-t})}})
const lot=(box,options={},turned)=>make(PAVING,box,{site:true,...options},turned)
const freeze=o=>{Object.values(o).forEach(v=>v&&typeof v==='object'&&freeze(v));return Object.freeze(o)}
const inside=(b,x,y)=>x>b[0]&&x<b[2]&&y>b[1]&&y<b[3]
// The plane cut along every edge that occurs: each cell is wholly in or out of a box.
function cells(boxes){
 const cuts=[0,1].map(i=>[...new Set(boxes.flatMap(b=>[b[i],b[i+2]]))].sort((a,b)=>a-b)),out=[]
 for(let i=1;i<cuts[0].length;i++)for(let j=1;j<cuts[1].length;j++){
  const b=[cuts[0][i-1],cuts[1][j-1],cuts[0][i],cuts[1][j]]
  out.push({b,x:(b[0]+b[2])/2,y:(b[1]+b[3])/2,size:(b[2]-b[0])*(b[3]-b[1])})
 }
 return out
}

for(let n=0;n<400;n++){
 const some=()=>{const l=pick(-20000,20000),t=pick(-20000,20000);return [l,t,l+pick(200,15000),t+pick(200,15000)]}
 const box=some(),holes=Array.from({length:Math.floor(random()*5)},some),parts=P.carve(box,holes)
 for(const c of cells([box,...holes,...parts])){
  const wanted=inside(box,c.x,c.y)&&!holes.some(h=>inside(h,c.x,c.y))?1:0
  assert.equal(parts.filter(p=>inside(p,c.x,c.y)).length,wanted,JSON.stringify([box,holes,parts]))
 }
}

let dropped=0,shown=0
for(let n=0;n<500;n++){
 const objects=[],rooms=1+Math.floor(random()*4)
 for(let i=0;i<rooms;i++){
  const l=pick(-20000,10000),t=pick(-20000,10000),w=pick(1800,16000),turned=random()<.4
  const options={...(random()<.6?{pavingGroup:'g'+n+'/'+i}:{}),...(random()<.3?{walkHeightMm:0}:{})}
  for(let row=0,rows=1+Math.floor(random()*4);row<rows;row++)
   objects.push(lot(turned?[l+row*3000,t,l+row*3000+3000,t+w]:[l,t+row*3000,l+w,t+row*3000+3000],options,turned))
 }
 for(let i=0,streets=Math.floor(random()*4);i<streets;i++){
  const x=pick(-18000,18000),y=pick(-18000,18000),half=pick(1500,9600),long=pick(3000,24000),turned=random()<.5
  objects.push(make(random()<.7?'road.straight':PAVING,turned?[x-half,y-long,x+half,y+long]:[x-long,y-half,x+long,y+half],{},turned))
 }
 if(random()<.3)objects.push(Recipes.create('hub'+n,'road.intersection.four_way',pick(-15000,15000),pick(-15000,15000),0,0,{}))
 objects.sort(()=>random()-.5)
 freeze(objects)
 const plan=P.split(objects),lots=objects.filter(P.isLot),pieces=lots.flatMap(o=>plan.get(o.instanceId))
 const taken=objects.filter(P.covers).flatMap(P.takes),bounds=lots.map(o=>C.bounds(o))
 for(const [i,o] of lots.entries())for(const p of plan.get(o.instanceId)){
  assert.equal(p.owner,o.instanceId)
  assert.ok(p.box.every((v,k)=>k<2?v>=bounds[i][k]-1:v<=bounds[i][k]+1),'a piece stays in its lot')
  C.bounds(p).forEach((v,k)=>assert.ok(Math.abs(v-p.box[k])<1.01,'a piece is drawn where it is'))
 }
 const missing=[],rank=o=>(o.options.walkHeightMm??150)*1e6+lots.indexOf(o)
 for(const c of cells([...bounds,...taken,...pieces.map(p=>p.box)])){
  const on=pieces.filter(p=>inside(p.box,c.x,c.y)),covered=taken.some(b=>inside(b,c.x,c.y))
  const under=lots.filter((_,i)=>inside(bounds[i],c.x,c.y))
  assert.ok(on.length<=(covered?0:1),'ground on ground at '+[c.x,c.y])
  shown+=on.length?c.size:0
  if(!on.length){if(under.length&&!covered)missing.push(c);continue}
  // Of several lots the raised one is seen, then the one that came later.
  assert.equal(on[0].owner,under.reduce((a,b)=>rank(b)>rank(a)?b:a).instanceId)
 }
 // Only strips too narrow to stand on are left out.
 for(const c of missing){
  dropped+=c.size
  const top=lots.filter((_,i)=>inside(bounds[i],c.x,c.y)).reduce((a,b)=>rank(b)>rank(a)?b:a)
  const parts=P.carve(C.bounds(top),taken.concat(lots.filter(o=>rank(o)>rank(top)).map(o=>C.bounds(o))))
  const part=parts.find(b=>inside(b,c.x,c.y))
  assert.ok(Math.min(part[2]-part[0],part[3]-part[1])<P.SLIVER,'a usable part of a lot is missing: '+part)
 }
 // The outline runs exactly where ground meets something else.
 const lengths=boxes=>P.borders(boxes).reduce((sum,b)=>sum+b.hi-b.lo,0)
 const boxes=pieces.map(p=>p.box),grid=cells(boxes)
 const at=(x,y)=>boxes.some(b=>inside(b,x,y))
 let around=0
 for(const c of grid)if(at(c.x,c.y))for(const i of [0,1])for(const s of [-1,1]){
  const edge=s<0?c.b[i]:c.b[i+2]
  if(!(i?at(c.x,edge+s*.4):at(edge+s*.4,c.y)))around+=c.b[3-i]-c.b[1-i]
 }
 assert.ok(Math.abs(lengths(boxes)-around)<=2*boxes.length,[n,lengths(boxes),around].join())
}
assert.ok(dropped<shown*.01,'leftovers are rare: '+dropped/shown)

// Taking the street away gives the lot back as it was drawn.
const whole=lot([0,0,12000,9000]),across=make('road.straight',[-6000,1000,20000,8200],{})
assert.deepEqual(P.split([whole,across]).get(whole.instanceId).map(p=>p.box),[[0,8200,12000,9000]].filter(b=>b[3]-b[1]>=P.SLIVER).concat([[0,0,12000,1000]]).filter(b=>b[3]-b[1]>=P.SLIVER))
assert.deepEqual(P.split([whole]).get(whole.instanceId).map(p=>p.box),[[0,0,12000,9000]])
// Lots that look alike become one, a raised and a flat one do not.
const a=lot([0,0,9000,3000],{pavingGroup:'a'}),b=lot([20000,0,29000,3000],{pavingGroup:'b'}),flat=lot([8000,4000,14000,7000],{pavingGroup:'c',walkHeightMm:0})
const bridge=lot([6000,0,24000,3000]),found=P.hosts([C.bounds(bridge)],[a,b,flat])
assert.deepEqual(found.map(o=>o.options.pavingGroup).sort(),['a','b'])
const joined=P.unite([a,b,flat,bridge],[bridge],found,'one')
assert.deepEqual(joined.map(o=>o.options.pavingGroup),['one','one','c','one'])
assert.deepEqual([a,b].map(o=>o.options.pavingGroup),['a','b'],'what is passed in stays')
console.log('PASS · 400 cut rectangles, 500 heaps of lots, streets, walks and junctions counted square by square, borders, joining')
