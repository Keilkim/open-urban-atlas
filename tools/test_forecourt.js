// node tools/test_forecourt.js
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
globalThis.ATLAS={colors:require('../art/pen').colors}
require('../app/inks')
require('../app/forecourt')
const {draw,level}=AtlasForecourt
const angles=[45,135,225,315]
const lengths={alley:1200,parking:5400,drive:3000,garage:6000}
const details={
  alley:['door-sill','paver-joint'],
  parking:['parking-mark','lane-guide','wheel-stop','guidance'],
  drive:['drive-edge','traction','guidance','grate'],
  garage:['handrail','coping','ramp','grate','down-arrow','retaining-wall']
}
const recessed=new Set(['garage-mouth','retaining-wall','jamb','header-stripe','opening-shade',
  'landing','ramp','ramp-edge','hazard','groove','down-arrow'])
const code='building.office'
let checks=0
function verify(options,view,mode,override={}){
  const {widthMm:w,depthMm:d,frontage,frontDepthMm:L,gateWidthMm:gate}=options
  const scene=AtlasInks.preset(mode),ink=AtlasInks.effective(scene,code,override)
  const {html,box}=draw({code,options},view,scene.style,ink)
  const [left,top,W,H]=box
  const sx=view<180?1:-1,sy=view===45||view===315?1:-1
  assert.ok(html.startsWith('<g data-forecourt="'+frontage+'"'))
  assert.doesNotMatch(html,/NaN|Infinity|undefined|null|<(text|image|use|script)\b|url\(/)
  assert.equal(html.includes('data-stroke="innerStroke"'),!!ink.innerWidth)
  assert.equal(html.includes('data-stroke="outerStroke"'),!!ink.outerWidth)
  assert.ok(W>0&&H>0&&box.every(Number.isInteger))
  assert.ok(html.length<140000)
  const parts=new Set()
  for(const [,part,data,fill,attr] of html.matchAll(/<path data-part="([^"]+)" d="([^"]+)" fill="([^"]+)"([^>]*)\/>/g)){
    parts.add(part)
    const pad=Number(attr.match(/stroke-width="([\d.]+)"/)?.[1]||0)/2
    if(fill!=='none'){
      if(override.fill)assert.equal(fill,override.fill)
      else if(mode==='mono')assert.equal(fill,'#ffffff')
    }
    assert.match(data,/^M[ MZ\d-]+$/)
    for(const [,a,b] of data.matchAll(/(-?\d+) (-?\d+)/g)){
      const X=+a,Y=+b
      if(!(X>=left+pad&&X<=left+W-pad&&Y>=top+pad&&Y<=top+H-pad))
        assert.fail('clipped '+part+' at '+[X,Y])
      // Invert the camera onto z=0. Negative-depth faces must remain
      // confined to the hole, including at the two back-facing angles.
      const x=sy*X/Math.sqrt(3)+sx*Y,t=sy*Y-sx*X/Math.sqrt(3)-d/2
      if(recessed.has(part))assert.ok(Math.abs(x)<=gate/2+1&&t>=-1&&t<=.84*L+1,part)
      if(part==='private-slab')assert.ok(Math.abs(Math.abs(x)-w/2)<1&&(Math.abs(t)<1||Math.abs(t-L)<1))
      if(part==='threshold')assert.ok(t>=L-Math.min(145,.08*L)-1&&t<=L+1)
      if(part==='stop-face'||part==='wheel-stop')assert.ok(Math.abs(x)>=gate/2-1)
    }
  }
  assert.ok(parts.has('private-slab')&&parts.has('threshold'))
  if(ink.innerWidth)for(const key of details[frontage])assert.ok(parts.has(key),key)
  if(frontage==='garage')assert.equal(parts.has('garage-mouth'),sy>0)
  checks++
  return html
}
for(const [frontage,length] of Object.entries(lengths)){
  for(const gateWidthMm of [3000,3600])for(const view of angles){
    for(const [widthMm,depthMm,frontDepthMm] of [[6000,5000,900],[7600,6000,length],[14123,10851,length],[108000,80000,12000]]){
      const options=Object.freeze({widthMm,depthMm,frontDepthMm,gateWidthMm,frontage})
      for(const mode of ['diagram','mono','original'])verify(options,view,mode)
      if(frontage!=='garage')assert.equal(level(options,0,300),0)
    }
    const standard={frontage,widthMm:7600,depthMm:6000,frontDepthMm:length,gateWidthMm}
    for(const [innerWidth,outerWidth] of [[0,0],[0,100],[100,0],[85,37]]){
      const html=verify(standard,view,'diagram',{fill:'#123456',innerStroke:'#ee1234',outerStroke:'#eefeda',innerWidth,outerWidth})
      assert.equal(html.includes('#ee1234'),!!innerWidth)
      assert.equal(html.includes('#eefeda'),!!outerWidth)
    }
  }
  const scene=AtlasInks.preset('diagram'),ink=AtlasInks.effective(scene,code)
  const options={frontage,widthMm:7600,depthMm:6000,gateWidthMm:3600}
  const implicit=draw({code,options},45,scene.style,ink)
  assert.deepEqual(implicit,draw({code,options:{...options,frontDepthMm:length}},45,scene.style,ink))
  console.log(frontage,Buffer.byteLength(implicit.html)+' bytes')
}
for(const gateWidthMm of [3000,3600]){
  const o={frontage:'garage',gateWidthMm,frontDepthMm:6000}
  const bottom=gateWidthMm===3000?-1650:-1770
  assert.equal(level(o,0,-1),0)
  assert.equal(level(o,0,0),bottom)
  assert.equal(level(o,gateWidthMm/2,540),bottom)
  assert.equal(level(o,0,2790),bottom/2)
  for(const s of [-1,1])assert.equal(level(o,s*(gateWidthMm/2+1),540),0)
  for(const t of [5040,5600,6000])assert.equal(level(o,0,t),0)
  for(let t=1;t<=6000;t++)assert.ok(level(o,0,t)>=level(o,0,t-1))
}
// Road-linked approaches. Check both depths and the projected geometry:
// the open edge must be at the road level, with no raised tread over it.
function coords(html,part){
  const result=[]
  for(const [,name,data] of html.matchAll(/<path data-part="([^"]+)" d="([^"]+)"/g)){
    if(name!==part)continue
    for(const path of data.split('M').slice(1)){
      const values=path.replace(/Z$/,'').split(' ').map(Number),pts=[]
      for(let i=0;i<values.length;i+=2)pts.push([values[i],values[i+1]])
      result.push(pts)
    }
  }
  return result
}
for(const [frontage,length] of Object.entries(lengths))for(const gateWidthMm of [3000,3600]){
  for(const L of [900,length,12000])for(const view of angles){
    const options=Object.freeze({widthMm:14100,depthMm:11500,frontDepthMm:L,frontage,gateWidthMm})
    const scene=AtlasInks.preset('diagram'),ink=AtlasInks.effective(scene,code)
    const render=approachDropMm=>draw({code,options,approachDropMm},view,scene.style,ink)
    const unchanged=render()
    assert.deepEqual(render(0),unchanged)
    const sx=view<180?1:-1,sy=view===45||view===315?1:-1
    const gate=gateWidthMm/2
    const at=(x,t,z)=>[Math.round((sy*x-sx*(t+5750))*Math.sqrt(3)/2),
      Math.round((sx*x+sy*(t+5750))/2-z)]
    for(const drop of [100,150,200]){
      const {html,box}=render(drop),[left,top,w,h]=box
      checks++
      assert.doesNotMatch(html,/NaN|undefined|Infinity/)
      if(frontage==='alley'){
        assert.equal(html,unchanged.html)
        assert.equal(level(options,0,L,drop),0)
        continue
      }
      const z=(t,x=0)=>level(options,x,t,drop)
      const garage=frontage==='garage',start=garage?.84*L:L-Math.min(1350,.48*L)
      const upper=garage?-drop:0
      assert.equal(z(start),upper)
      assert.equal(z(L),-drop)
      assert.equal(z(L,gate),-drop)
      for(const sign of [-1,1])assert.equal(z(L,sign*(gate+1)),0)
      assert.deepEqual(coords(html,'road-link'),[[at(-gate,start,upper),at(gate,start,upper),
        at(gate,L,-drop),at(-gate,L,-drop)]])
      for(const part of ['threshold','boundary','sill-joint']){
        for(const path of coords(html,part)){
          const xs=path.map(([X,Y])=>sy*X/Math.sqrt(3)+sx*Y)
          assert.ok(xs.every(x=>x>=gate-1)||xs.every(x=>x<=-gate+1),part+' bridges the opening')
        }
      }
      if(garage){
        const low=.09*L,bottom=level(options,0,0)
        assert.equal(z(0),bottom)
        assert.equal(z(low),bottom)
        for(let i=0;i<=16;i++){
          const t=low+(start-low)*i/16
          assert.ok(Math.abs(z(t)-(bottom+(-drop-bottom)*i/16))<=.501)
        }
        assert.equal(z((start+L)/2),-drop)
        const edges=coords(html,'ramp').at(-1)
        assert.ok(edges.some(([,Y],i)=>Math.abs(sy*Y-sx*edges[i][0]/Math.sqrt(3)-5750-start-sy*drop)<1))
        for(const part of ['grate','grate-slots']){
          for(const [X,Y] of coords(html,part).flat()){
            const t=sy*(Y-drop)-sx*X/Math.sqrt(3)-5750
            assert.ok(t>=start-1&&t<=L+1&&z(t)===-drop)
          }
        }
      }else{
        assert.equal(z(0),0)
        assert.equal(z((start+L)/2),-drop/2)
        assert.deepEqual(coords(html,'wheel-stop'),coords(unchanged.html,'wheel-stop'))
      }
      for(const [,a,b] of html.matchAll(/(-?\d+) (-?\d+)/g)){
        const X=+a,Y=+b
        assert.ok(X>=left&&Y>=top&&X<=left+w&&Y<=top+h)
      }
    }
  }
}
for(const frontage of [undefined,'none','__proto__'])assert.equal(draw({options:{frontage}},45),null)
for(const frontDepthMm of [NaN,0,899,12001,Infinity])
  assert.equal(draw({options:{frontage:'garage',frontDepthMm,widthMm:9000,depthMm:8800}},45),null)
console.log(checks+' forecourts verified')
