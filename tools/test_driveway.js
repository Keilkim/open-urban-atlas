// node tools/test_driveway.js
'use strict'
const assert=require('node:assert/strict')
const {rot}=require('../app/recipes')
const {draw}=require('../app/driveway')
assert.equal(draw,globalThis.AtlasDriveway.draw)
const item=(widthMm,height)=>({code:'curb.ramp',through:true,options:{widthMm},ramp:{height}})
const colors={roadFill:'#e6e5e3',curbFill:'#fdfdfd'}
const paint={mode:'diagram',innerWidth:32,outerWidth:46,innerStroke:'#313940',outerStroke:'#161922'}
const iso=.8660254
function xy(s){
  const numbers=s.match(/-?[\d.]+/g).map(Number)
  return Array.from({length:numbers.length/2},(_,i)=>numbers.slice(i*2,i*2+2))
}
function contains(vertices,[x,y]){
  // The drawing rounds projected coordinates to 0.01 mm.
  const gaps=vertices.map(([a,b],i)=>{
    const [c,d]=vertices[(i+1)%vertices.length]
    return ((c-a)*(y-b)-(d-b)*(x-a))/Math.hypot(c-a,d-b)
  })
  return gaps.every(d=>d>=-.02)||gaps.every(d=>d<=.02)
}
let count=0
for(const width of [3000,3600])for(const H of [0,100,150,200])for(const angle of [45,135,225,315]){
  const project=(x,y,z=0)=>{
    const [a,b]=rot([x,y],angle-45)
    return [+((a-b)*iso).toFixed(2),(a+b)/2-z]
  }
  const root=item(width,H),half=width/2
  const {html,box}=draw(root,angle,colors,paint)
  assert.doesNotMatch(html,/NaN|undefined|Infinity|<image|<mask/)
  const faces=[...html.matchAll(/<polygon data-ground="([^"]+)" points="([^"]+)" fill="([^"]+)"\/>/g)]
    .map(([,kind,s,fill])=>({kind,points:xy(s),fill}))
  const byKind=k=>faces.filter(f=>f.kind===k)
  const deck=byKind('driveway')
  assert.equal(deck.length,1)
  assert.equal(deck[0].fill,colors.roadFill)
  assert.deepEqual(deck[0].points,[project(-half,-1950),project(half,-1950),project(half,1050),project(-half,1050)])
  assert.equal(byKind('curb-top').length,H?2:0)
  assert.equal(byKind('curb-face').length,H?1:0)
  if(H){
    const x=angle<180?-half:half
    assert.deepEqual(byKind('curb-face')[0].points,[
      project(x,-1950),project(x,1050),project(x,1050,H),project(x,-1950,H)
    ])
    for(const side of [-1,1]){
      const centre=project(side*(half+150),-450,H)
      assert.ok(byKind('curb-top').some(f=>contains(f.points,centre)&&f.fill===colors.curbFill))
    }
  }
  // The entire previous paving surface and kerb must disappear from view,
  // including their projected edges at the old elevation and at the road base.
  for(const z of [0,H])for(let x=-half;x<=half;x+=150)for(let y=-1950;y<=1050;y+=150)
    assert.ok(faces.some(f=>contains(f.points,project(x,y,z))),[width,H,angle,x,y,z].join(','))
  const [l,t,w,h]=box
  for(const f of faces)for(const [x,y] of f.points)
    assert.ok(x>=l&&y>=t&&x<=l+w&&y<=t+h)
  for(const [,path] of html.matchAll(/<path d="([^"]+)"/g)){
    const [[x,y],[u,v]]=xy(path)
    const a=(u-x)/(2*iso),b=v-y
    const [dx,dy]=rot([b+a,b-a],405-angle)
    assert.ok(Math.abs(dx)<=300.02&&Math.abs(dy)<=3000.02,'transverse line across the opening')
  }
  const mono=draw(root,angle,colors,{...paint,mode:'mono',fill:'#fafafa',innerWidth:0}).html
  assert.doesNotMatch(mono,/data-stroke="innerStroke"|fill="#(?!fafafa)/)
  const detail=draw(root,angle,colors,{...paint,outerWidth:0}).html
  assert.doesNotMatch(detail,/data-stroke="outerStroke"/)
  assert.match(detail,/stroke="#313940"/)
  count++
}
assert.equal(draw({},45,colors,paint),null)
assert.equal(draw(item(3000,150),0,colors,paint),null)
console.log('PASS • 차량 진입부 '+count+'개 조합, 보도 전체 피복·연석 면 방향·열린 양끝·선 설정')
