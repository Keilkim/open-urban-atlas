// node tools/test_mapwalkart.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
for(const file of ['catalog','inks','striping','roadjoins','mapclearance','mapjoins','mapmarkings',
 'mappresets','mapwalkart','mapart','haebangchon','mapdata','maplayout','mapshapes'])require('../app/'+file)
const {footprints,preview}=AtlasMapWalkArt
const left={walkWidthMm:3000,walkHeightMm:150},right={walkWidthMm:1800,walkHeightMm:0}
const street=(points,walks={left,right},widthMm=7200)=>({kind:'road',points,walks,widthMm})
const art=(shapes,view=45,{ink,style}=AtlasInks.preset('diagram'))=>AtlasMapArt.parts(shapes,view,style,ink)
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-6,a+' != '+b)
const valid=html=>assert.doesNotMatch(html,/NaN|Infinity|undefined|<script|onload=/)
const slant=street([[0,0],[9000,12000]])
const [west]=footprints([slant],0,'left',left)
const [east]=footprints([slant],0,'right',right)
assert.deepEqual(west,[[2880,-2160],[11880,9840],[14280,8040],[5280,-3960]])
assert.deepEqual(east,[[-2880,2160],[6120,14160],[4680,15240],[-4320,3240]])
const block=AtlasMapClearance.prepare([{kind:'building',points:[[0,7000],[3000,7000],[3000,9000],[0,9000]]}])
assert.equal(block(west),false)
assert.equal(block(east),true)

// The inner tangents meet at matching miters. The outer bank follows
// concentric radii. The closed version also joins the starting vertex.
const bend=street([[0,0],[20000,0],[20000,18000]])
const outer=footprints([bend],0,'left',left)
const inner=footprints([bend],0,'right',right)
assert.deepEqual(inner[0].slice(1,3),[[16400,3600],[14600,5400]])
assert.deepEqual(inner[1][3],[14600,5400])
// Extra survey vertices inside a miter cannot make the strip disappear
// or let an untrimmed straight run spill onto the next leg of asphalt.
const split=street([[0,0],[19500,0],[20000,0],[20000,500],[20000,18000]])
assert.deepEqual(footprints([split],0,'right',right),inner)
assert.deepEqual(split.points[1],[19500,0])
assert.equal(outer.length,3)
outer[1].forEach(([x,y],i,p)=>close(Math.hypot(x-20000,y),i<p.length/2?3600:6600))
const loop=street([...bend.points,[0,18000],[0,0]])
assert.equal(footprints([loop],0,'left',left).length,8)
const short=street([[0,0],[1000,0],[1000,2000]])
assert.deepEqual(footprints([short],0,'right',right),[])
assert.equal(preview([short],0,'right',right,45),'')

// A tee leaves the opposite bank unbroken. The other side terminates at
// the two true tangents. Unequal widths ease together on the return.
const main=street([[-30000,0],[0,0],[30000,0]],{left,right:left})
const branch=street([[0,0],[0,30000]],{left:right})
const tee=[main,branch],before=structuredClone(tee)
const opposite=footprints(tee,0,'left',left)
assert.equal(opposite.length,2)
assert.deepEqual(opposite[0][1],opposite[1][0])
const across=footprints(tee,0,'right',left)
assert.equal(across.length,4)
assert.deepEqual(across[0][1],[-9600,3600])
assert.deepEqual(across[1][0],[9600,3600])
const lone=across.find(r=>r.length>4&&r[0][0]<0)
close(lone[lone.length/2-1][0],-3600)
close(lone[lone.length/2-1][1],9600)
const joined=across.find(r=>r.length>4&&r[0][0]>0)
const arm=footprints(tee,1,'left',right)[1]
const point=joined[joined.length/2]
assert.deepEqual(point,arm[arm.length/2])
close(Math.hypot(point[0]-9600,point[1]-9600),6000-2400)
for(const view of [45,135,225,315]){
 const [owner,second]=art(tee,view)
 const {html}=owner
 valid(html)
 assert.match(html,/data-map-walk="left" data-walk-index="1" data-code="sidewalk.paving"/)
 assert.equal((html.match(/data-map-walk=/g)||[]).length,3)
 assert.ok(html.lastIndexOf('data-map-walk=')<html.indexOf('data-ground="asphalt"'))
 assert.doesNotMatch(second.html,/data-map-walk=/)
 for(const tag of ['pavement','curb-top','curb-face','curved-curb','sharedSeam'])assert.ok(html.includes(tag))
 const guide=preview(tee,1,'left',right,view)
 assert.match(guide,/pointer-events="none"/)
 assert.doesNotMatch(guide,/data-map-walk=/)
 assert.ok(guide.length<html.length/10)
 assert.equal(art(tee,view)[0].html,html)
}
assert.deepEqual(tee,before)

// Across a 4 m alley the 6 m return used to swallow the extra width
// of a 12 m walk, leaving a pointed hole next to the 1.8 m bank.
const size=walkWidthMm=>({walkWidthMm,walkHeightMm:150})
// A wider bank almost reaching the kerb radius must not make a hook
// in the site. Both inner margins stop at their straight tangent lines.
for(const w of [4200,5500,5900,6000]){
 const corner=[street([[30000,0],[0,0]],{left:size(3000)}),street([[0,0],[0,30000]],{left:size(w)})]
 const ends=corner.map((road,i)=>{
  const ring=footprints(corner,i,'left',road.walks.left)[1]
  const inner=w===6000?ring.slice(-1):ring.slice(ring.length/2)
  for(const [x,y] of inner)assert.ok(x>=3600+w-1e-6&&y>=6600-1e-6,[w,x,y])
  return inner[0]
 })
 close(ends[0][0],ends[1][0])
 close(ends[0][1],ends[1][1])
}
const through=[[0,-30000],[0,0],[0,30000]],cross=[[-30000,0],[0,0],[30000,0]]
for(const backwards of [false,true]){
 const side=backwards?'right':'left'
 const line=points=>backwards?points.slice().reverse():points
 const block=[street(line(through),{[side]:size(1800)},4000),street(line(cross),{[side]:size(12000)},4000)]
 const joins=AtlasMapJoins.cached(block)
 const banks=block.flatMap((s,i)=>footprints(block,i,side,s.walks[side]))
 const covered=(x,y)=>banks.some(r=>AtlasMapShapes.contains(r,[x,y]))
 // True width on both sides, full corner and no intrusion into asphalt.
 for(const x of [3900,5500,7500,8800])for(const y of [-13900,-11700,-8100,-7900])
  assert.ok(covered(x,y),[backwards,x,y])
 assert.ok(covered(3700,-14100)&&!covered(3900,-14100))
 const deck=AtlasMapShapes.surface(block,joins)
 for(const ring of banks)assert.ok(deck.contact(ring,1e-6)==null)
 // A lone wide bank fills to its adjacent tangent without crossing it.
 assert.ok(covered(-2100,-13500)&&!covered(-1900,-13500))
 const straights=AtlasMapWalkArt.straights(block,0,side,block[0].walks[side])
 assert.equal(straights.length,2)
 for(const {a,b,width} of straights){
  close(a[0],2000);close(b[0],2000)
  assert.equal(b[1]>a[1],!backwards)
  assert.equal(width,1800)
 }
 for(const view of [45,135,225,315]){
  const result=art(block,view)[0].html
  valid(result)
  assert.match(result,/data-ground="curved-curb"/)
  valid(preview(block,1,side,block[1].walks[side],view))
 }
}
// Do not project the cap across the other carriageway at an acute fork.
for(const angle of [15,22,45,65,90,115,145,165]){
 const t=angle*Math.PI/180
 const pair=[street([[0,0],[45000,0]],{right:size(12000)},4000),
  street([[0,0],[45000*Math.cos(t),45000*Math.sin(t)]],{},4000)]
 const cap=footprints(pair,0,'right',pair[0].walks.right).at(-1)
 assert.equal(cap.length,4)
 assert.ok(AtlasMapShapes.surface(pair,AtlasMapJoins.cached(pair)).contact(cap,1e-6)==null)
}
// A single 3 m module has six staggered rows and three 1 m curb stones.
const unit=street([[0,0],[3000,0]],{left})
const html=art([unit])[0].html
const seams=html.match(/d="([^"]+)" fill="none" stroke="[^"]+" stroke-width="[^"]+" data-stroke="sharedSeam"/)[1]
assert.equal(seams.split('M').length-1,5+3*3+4*3)
const plain=art([street(unit.points,{right})])[0].html
assert.doesNotMatch(plain,/data-ground="curb-/)
const painted=street(unit.points,{left:{...left,ink:{fill:'#abcfed',innerStroke:'#bd3411',outerStroke:'#911187'}}})
const colored=art([painted])[0].html
for(const c of Object.values(painted.walks.left.ink))assert.ok(colored.includes(c))
assert.doesNotMatch(colored,/data-stroke="sharedSeam"/)
valid(art([street(unit.points,{left:{...left,ink:{fill:'" onload="bad',innerStroke:'<script>'}}})])[0].html)
const wide=street([[0,0],[20000000,0]],{left:{...left,walkWidthMm:12000}})
assert.ok(art([wide])[0].html.length<5000)
// Exercise the actual imported winding streets, including narrow alleys.
const data=AtlasMapData.sample()
const district=AtlasMapShapes.convert(data,{x:160,y:100,w:145,h:130}).shapes
 .filter(s=>s.kind==='road').map(s=>({...s,walks:{left,right}}))
for(const part of art(district)){
 valid(part.html)
 assert.ok((part.html.match(/data-map-walk=/g)||[]).length<=2*district.length)
}
console.log('PASS · sidewalk banks, tapered returns, kerbs, original bond, local ink and survey bends')
