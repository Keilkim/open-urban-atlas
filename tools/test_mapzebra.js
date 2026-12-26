// node tools/test_mapzebra.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.Recipes=require('../app/recipes')
for(const name of ['catalog','inks','striping','ground','slabs','junction','roadjoins','mapclearance',
 'mapjoins','mapmarkings','mapzebra','mappresets','mapart'])require('../app/'+name)
const {read,fits,draw,preview,station,frame}=AtlasMapZebra
const road=(points,widthMm=7200)=>({kind:'road',points,widthMm})
const crossing=(at=.5,widthMm=3000)=>({at,widthMm})
const middle=crossing(),scene=AtlasInks.preset('diagram')
const ink={outerWidth:28,outerStroke:'#ae8522',fill:'#f1abef'}
const local={...middle,ink}
assert.deepEqual(read([]),[])
assert.deepEqual(read([{...local,position:[0,0],svg:'fake'}]),[local])
assert.deepEqual(read(Array(24).fill(middle)),Array(24).fill(middle))
for(const invalid of [null,{},'x',[{}],[null],[[]],new Array(1),Array(25).fill(middle),
 [{...middle,ink:{fill:'url(#evil)'}}],[{...middle,ink:null}]])assert.throws(()=>read(invalid))
for(const at of [-1,1.0001,NaN,'0.5',null,Infinity])assert.throws(()=>read([crossing(at)]))
for(const width of [0,500,2800,3000.1,5000,'3000',NaN])assert.throws(()=>read([crossing(.5,width)]))

const diagonal=road([[0,0],[6000,8000]])
assert.deepEqual(station(diagonal,.5),[3000,4000])
assert.deepEqual(station(diagonal,1),[6000,8000])
assert.equal(fits(diagonal,crossing(.149)),false)
assert.match(preview(diagonal,crossing(0),45,true),/translate\(0 0\).*#b33a25/)
assert.equal(fits(diagonal,crossing(.15)),true)
assert.equal(fits(diagonal,crossing(.85)),true)
assert.equal(fits(diagonal,crossing(.851)),false)
assert.equal(fits(road([[0,0],[2900,0]]),middle),false)
const placed={...diagonal,crossings:[middle]}
assert.equal(fits(placed,middle),false)
assert.equal(fits(placed,middle,null,0,0),true)
assert.equal(fits(placed,crossing(.8)),true)
assert.equal(fits(placed,crossing(.7999)),false)
const full={...road([[0,0],[200000,0]]),crossings:Array.from({length:24},(_,i)=>crossing(.02+i*.03))}
assert.equal(fits(full,crossing(.9)),false)
assert.equal(fits(full,crossing(.9),null,0,1),true)
const tee=[road([[-30000,0],[0,0],[30000,0]]),road([[0,0],[0,30000]])]
const joins=AtlasMapJoins.plan(tee)
for(const at of [.4,.5,.6])assert.equal(fits(tee[0],crossing(at),joins,0),false)
for(const at of [.25,.75])assert.equal(fits(tee[0],crossing(at),joins,0),true)
assert.equal(fits(tee[1],crossing(.20),joins,1),false)
assert.equal(fits(tee[1],crossing(.65),joins,1),true)

// A survey vertex in a mild curve is a valid placement, a sharp bend
// would push bars outside the kerb. On either side use the local tangent.
const bend=road([[0,0],[9000,0],[9000,21000]])
assert.deepEqual(station(bend,.5),[9000,6000])
assert.equal(frame(bend,middle).s,1)
assert.equal(frame(bend,crossing(.2)).c,1)
assert.equal(fits(bend,crossing(.3)),false)
const aroundCorner={...bend,crossings:[crossing(.2)]}
assert.equal(fits(aroundCorner,crossing(.4)),false)
assert.equal(fits(aroundCorner,crossing(.5)),true)
assert.equal(fits(road([[0,0],[9000,0],[0,0]]),middle),false)
const curve=road([[-9000,500],[0,0],[9000,500]])
assert.ok(fits(curve,middle))
assert.equal(frame(curve,middle).c,1)
const warped=road([[0,0],[600,400],[1200,0],[1600,0],[2200,-400],[2800,0]])
assert.equal(fits(warped,middle),false)
const turn=road(bend.points.map(([x,y])=>[y*2+300,2000-x*2]))
assert.deepEqual(station(turn,.5),[12300,-16000])
assert.equal(frame(turn,middle).c,1)

assert.equal(draw(diagonal,scene),'')
assert.doesNotMatch(AtlasMapArt.parts([placed],45)[0].html,/NaN|Infinity|undefined/)
const art=draw(placed,scene)
assert.match(art,/data-map-crossing="0" data-code="crossing.zebra" transform="matrix\(0.6 0.8 -0.8 0.6 3000 4000\)/)
assert.match(art,/fill="transparent"/)
assert.equal(art.match(/data-ground="zebra"/g).length,10)
assert.equal(art.match(/data-ground="zebra-arrow"/g).length,2)
const custom=draw({...diagonal,crossings:[crossing(.2),{...local,at:.8}]},scene)
assert.match(custom,/data-map-crossing="1"/)
assert.match(custom,/fill="#f1abef" stroke="#ae8522"/)
assert.match(custom,/fill="#ffffff" stroke="#171e25"/)
for(const mode of ['original','diagram','mono'])for(const width of Recipes.widthsFor('crossing.zebra')){
 const style=AtlasInks.preset(mode)
 const before=structuredClone(style)
 const host={...road([[0,0],[12000,16000]]),crossings:[crossing(.5,width)]}
 const root={code:'crossing.zebra',options:{widthMm:width,roadWidthMm:host.widthMm}}
 const native=AtlasJunction.draw(root,45,style.style,AtlasInks.effective(style,root.code)).html
 assert.ok(draw(host,style).includes(native))
 assert.deepEqual(style,before)
}
const straight={...road([[0,0],[20000,0]]),crossings:[middle]}
for(const view of [45,135,225,315]){
 const [{html}]=AtlasMapArt.parts([straight],view,scene.style,scene.ink)
 assert.match(html,/data-map-crossing="0"/)
 assert.match(html,/d="M0 -93L8340 -93M11660 -93L20000 -93"/)
 assert.match(html,/d="M0 3300L8340 3300M11660 3300L20000 3300"/)
 assert.doesNotMatch(html,/NaN|Infinity|undefined/)
 const ghost=preview(diagonal,middle,view)
 assert.match(ghost,/^<path d="M/)
 assert.doesNotMatch(ghost,/NaN|Infinity|undefined/)
 assert.notEqual(ghost,preview(diagonal,middle,view,true))
}
console.log('PASS · native zebra art, street tangents, width, junction returns, exclusion gaps and crossing limits')
