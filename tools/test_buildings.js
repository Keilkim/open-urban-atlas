// node tools/test_buildings.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.ATLAS={colors:require('../art/pen').colors}
require('../app/inks')
require('../app/buildings')
const {draw,blocks,height}=globalThis.AtlasBuildings
const {preset,effective}=globalThis.AtlasInks
const angles=[45,135,225,315]
const types={
  piloti:['villa',7600,6000,4,3100,2950,'column','parking-line','lobby','baluster'],
  retail:['commercial',8000,6000,2,3900,3600,'storefront','awning','shop-sign'],
  office:['office',14100,11200,7,4500,3650,'curtain-wall','mullion','canopy'],
  officetel:['office',16000,10500,10,4000,3050,'bay','louver','storefront'],
  apartment:['apartment',20600,9900,12,2950,2950,'balcony','stair-core','block-number'],
  complex:['apartment',54000,36000,12,2950,2950,'block-number','walk','tree','courtyard','promenade']
}
let checks=0
function parts(html,part){return html.split('data-part="'+part+'"').length-1}

// Verify the bounds against the actual path commands, including compact
// relative façade paths. A viewport that clips a canopy can pass a bbox
// check against the building footprint alone.
function validate(result,type){
  const {html,box}=result
  assert.ok(html.startsWith('<g data-building="'+type+'"'))
  assert.doesNotMatch(html,/NaN|Infinity|undefined|null|<(text|image|use|script)\b|url\(/)
  assert.ok(box.every(Number.isInteger))
  const [x0,y0,w,h]=box
  assert.ok(x0<0&&y0<0&&w>0&&h>0)
  for(const [,data,attr] of html.matchAll(/<path d="([^"]+)"([^>]*)\/>/g)){
    let x,y
    const pad=Number(attr.match(/stroke-width="([\d.]+)"/)?.[1]||0)/2
    assert.match(data,/^M[-\d MlvZ]+$/)
    for(const [,op,values] of data.matchAll(/([Mlv])([\d -]+)/g)){
      const list=values.trim().split(' ').map(Number)
      for(let i=0;i<list.length;){
        if(op==='M'){x=list[i++];y=list[i++]}
        if(op==='l'){x+=list[i++];y+=list[i++]}
        if(op==='v')y+=list[i++]
        if(!(x>=x0+pad&&x<=x0+w-pad&&y>=y0+pad&&y<=y0+h-pad))
          assert.fail(type+' clipped path at '+[x,y]+' in '+box)
      }
    }
  }
  checks++
}
function plan(options){
  const b=blocks(options)
  const {widthMm:w,depthMm:d,buildingType:t}=options
  if(t==='complex')assert.ok(b.length>=2)
  else assert.deepEqual(b,[{x:0,y:0,w,d}])
  for(let i=0;i<b.length;i++){
    const a=b[i]
    assert.ok(a.w>0&&a.d>0&&Math.abs(a.x)*2+a.w<=w&&Math.abs(a.y)*2+a.d<=d)
    for(const c of b.slice(i+1)){
      assert.ok(Math.abs(a.x-c.x)*2>a.w+c.w||Math.abs(a.y-c.y)*2>a.d+c.d)
    }
  }
  return b.length
}
for(const [type,[family,widthMm,depthMm,floors,base,step,...details]] of Object.entries(types)){
  const code='building.'+family,site=type==='complex'
  const standard={buildingType:type,widthMm,depthMm,floors}
  const scene=preset('diagram'),ink=effective(scene,code)
  const render=(options,angle=45,paint=ink)=>draw({code,options},angle,scene.style,paint)
  assert.equal(height(standard),base+(floors-1)*step)
  assert.deepEqual(blocks({buildingType:type}),blocks(standard))
  const initial=render(standard)
  for(const detail of details)assert.ok(parts(initial.html,detail)>0,type+' '+detail)
  const sizes=[
    standard,
    {buildingType:type,widthMm:site?36000:6000,depthMm:site?22000:5000,floors:site?4:1},
    {buildingType:type,widthMm:site?108000:60000,depthMm:site?80000:38000,floors:24},
    {buildingType:type,widthMm:site?79053:10241,depthMm:site?46997:5165,floors:5}
  ]
  for(const dimensions of sizes){
    const before=JSON.stringify(dimensions),count=plan(dimensions)
    const signatures=new Set()
    for(const angle of angles){
      const result=render(dimensions,angle)
      validate(result,type)
      assert.equal(parts(result.html,'block'),count)
      assert.equal(parts(result.html,'outline'),count)
      assert.ok(result.html.length<260000)
      assert.ok((result.html.match(/<path /g)||[]).length<520)
      signatures.add(result.html)
    }
    assert.ok(signatures.size>=2)
    assert.equal(JSON.stringify(dimensions),before)
  }
  for(const mode of ['diagram','mono','original']){
    const sample=preset(mode)
    for(const angle of angles){
      const answer=draw({code,options:standard},angle,sample.style,effective(sample,code))
      validate(answer,type)
      assert.ok(answer.html.includes('fill="'+sample.style.roofFill+'"'))
      if(mode==='mono')assert.doesNotMatch(answer.html,/fill="(?!none"|#ffffff")/)
    }
    sample.style.roofFill='#c9aa23'
    assert.ok(draw({code,options:standard},45,sample.style,effective(sample,code)).html.includes('#c9aa23'))
    const paint={fill:'#ab1234',innerStroke:'#123456',outerStroke:'#de4567'}
    for(const [innerWidth,outerWidth] of [[0,0],[0,100],[100,0],[64,47]]){
      const result=render(standard,315,effective(sample,code,{...paint,innerWidth,outerWidth}))
      validate(result,type)
      assert.doesNotMatch(result.html,/fill="(?!none"|#ab1234")/)
      assert.equal(result.html.includes('data-stroke="innerStroke"'),!!innerWidth)
      assert.equal(result.html.includes('data-stroke="outerStroke"'),!!outerWidth)
      assert.equal(result.html.includes('#123456'),!!innerWidth)
      assert.equal(result.html.includes('#de4567'),!!outerWidth)
    }
  }
  assert.deepEqual(render(standard),initial)
  console.log(type,Buffer.byteLength(initial.html)+' bytes, '+(initial.html.match(/<path /g)||[]).length+' paths')
}
for(const widthMm of [36000,54000,77999,78000,108000])for(const depthMm of [22000,45999,46000,80000]){
  assert.equal(plan({buildingType:'complex',widthMm,depthMm}),(widthMm>=78000?3:2)*(depthMm>=46000?2:1))
}
// Vehicle entrances reserve a centred clear path. Project the feet of
// piloti supports and the bottom edges of pedestrian doors back to plan.
for(const type of ['piloti','retail','office','officetel','apartment']){
  const [family,,depthMm,floors]=types[type],code='building.'+family
  const scene=preset('diagram')
  for(const frontage of ['drive','garage'])for(const gateWidthMm of [3000,3600])
    for(const widthMm of [6000,7600,16000,24000])for(const view of angles){
      const options={buildingType:type,widthMm,depthMm,floors,frontage,gateWidthMm}
      const result=draw({code,options},view,scene.style,effective(scene,code))
      validate(result,type)
      const sx=view<180?1:-1,sy=view===45||view===315?1:-1
      const unproject=(X,Y)=>sy*Number(X)/Math.sqrt(3)+sx*Number(Y)
      const minimum=gateWidthMm/2+230
      if(type==='piloti'){
        assert.ok(parts(result.html,'column')>=2)
        assert.equal(parts(result.html,'lobby'),1)
        for(const [,a,b,c,d] of result.html.matchAll(/<path d="M(-?\d+) (-?\d+) [^"]+" [^>]+data-part="(?:column|lobby)"[^>]*\/><path d="M(-?\d+) (-?\d+) /g)){
          const left=unproject(a,b),right=unproject(c,d)
          assert.ok(left*right>0&&Math.min(Math.abs(left),Math.abs(right))>=minimum)
        }
      }else if(sy>0){
        assert.equal(parts(result.html,frontage==='drive'?'vehicle-door':'garage-plinth'),1)
        const sides=new Set()
        for(const [,data] of result.html.matchAll(/<path d="([^"]+)" [^>]*data-part="entry"/g)){
          for(const [,a,b,dx,dy] of data.matchAll(/M(-?\d+) (-?\d+)l(-?\d+) (-?\d+)/g)){
            const left=unproject(a,b),right=left+unproject(dx,dy)
            assert.ok(left*right>0&&Math.min(Math.abs(left),Math.abs(right))>=minimum)
            sides.add(Math.sign(left))
          }
        }
        assert.equal(sides.size,2)
      }
    }
}
assert.equal(draw({},45),null)
assert.equal(draw({options:{buildingType:'__proto__'}},45),null)
assert.equal(draw({options:{buildingType:'office'}},0),null)
assert.deepEqual(blocks({}),[])
console.log(checks+' drawings verified')
