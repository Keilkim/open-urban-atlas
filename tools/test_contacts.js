// node tools/test_contacts.js
'use strict'
const assert=require('node:assert/strict')
const R=require('../app/recipes')
const contacts=require('../app/contacts')
require('../app/slabs')
assert.equal(globalThis.AtlasContacts,contacts)
const {resolve}=contacts
const road='road.straight',paving='sidewalk.paving',cross='crossing.assembly',ramp='curb.ramp'
const obj=(id,code,x=0,y=0,options={},rotation=0,z=0)=>R.create(id,code,x,y,rotation,z,options)
const span=(from,to)=>({from,to})
const rotations=[0,90,180,270]
let checks=0

// Work in a translated road frame. The crossing centre is beyond a single
// road module, so getting a hit also verifies the repeated road footprint.
for(const roadWidthMm of [6000,7200,8400,9600])for(const angle of rotations){
  function at(id,code,x,y,turn,options,z=25){
    const [u,v]=R.rot([x,y],angle)
    return obj(id,code,1234+u,-4749+v,options,(angle+turn)%360,z)
  }
  const street=at('r',road,0,0,0,{roadWidthMm,repeat:2})
  for(const side of [-1,1])for(const turn of rotations){
    const parallel=turn%180===0,depth=parallel?3000:6000,half=parallel?3000:1500
    const axis=parallel?'y':'x',sign=turn<180?-side:side
    const tangent=turn===0||turn===270?1:-1
    const tile=at('p',paving,5200,side*(roadWidthMm+depth)/2,turn,{repeat:2,walkHeightMm:200},70)
    const from=tangent>0?-half:-Math.min(half,2000)
    const to=tangent>0?Math.min(half,2000):half
    const offset=-500*tangent
    const contact=radius=>({axis,sign,from,to,baseZ:-45,cuts:[span(offset-radius,offset+radius)]})
    for(const dir of [-1,1]){
      const walk=at('c',cross,4700,0,dir>0?0:180,{roadWidthMm,widthMm:2400})
      const input=[walk,tile,street],before=JSON.stringify(input)
      const result=resolve(input)
      const found={height:245,depth,id:'p',start:dir*500-half,end:dir*500+half}
      assert.deepEqual(result.crossings.get('c'),{
        negative:side*dir<0?found:null,positive:side*dir>0?found:null
      })
      assert.deepEqual(result.paving.get('p'),[contact(1200)])
      assert.deepEqual(result.roads.get('r'),[span(2400,7000)])
      assert.equal(JSON.stringify(input),before)
      checks++
    }
    const slope=at('a',ramp,4700,side*(roadWidthMm/2+1050),side===1?180:0,{})
    assert.deepEqual(resolve([tile,street,slope]).paving.get('p'),[contact(900)])
    assert.deepEqual(resolve([tile,slope]).ramps.get('a'),{
      height:245,depth,id:'p',start:-side*500-half,end:-side*500+half
    })
    checks++
  }
}

const r=obj('r',road),walk=obj('c',cross)
const a=obj('a',paving,0,5100),b=obj('b',paving,0,-5100)
const cuts=(items,id='a')=>resolve(items).paving.get(id)[0].cuts
const ends=(...items)=>resolve([walk,...items]).crossings.get('c')
assert.deepEqual(resolve([]),{paving:new Map(),crossings:new Map(),ramps:new Map(),roads:new Map()})
assert.deepEqual(ends(r,obj('j',R.junction)),{negative:null,positive:null})
assert.equal(resolve([walk,a,b]).paving.size,0)
assert.deepEqual(ends(a,b),{
  negative:{height:150,depth:3000,id:'b',start:-1500,end:1500},
  positive:{height:150,depth:3000,id:'a',start:-1500,end:1500}
})
assert.equal(ends(obj('short',paving,0,4500)).positive.depth,2400)
assert.equal(ends(obj('miss',paving,0,5111)).positive,null)
assert.equal(ends(obj('behind',paving,0,2100)).positive,null)
assert.equal(ends(obj('side',paving,1511,5100)).positive,null)

// A laterally continuous strip may include a different surface base, provided
// the absolute top matches. Gaps and changes of elevation bound the result.
const left=obj('left',paving,-3000,5100,{walkHeightMm:100},0,50)
const right=obj('right',paving,3000,5100)
const right2=obj('right2',paving,6000,5100)
const far=obj('far',paving,-6100,5100)
const high=obj('high',paving,9000,5100,{walkHeightMm:200})
const next=obj('next',paving,12000,5100)
const tiles=[next,right2,high,right,far,left,a]
assert.deepEqual(ends(...tiles).positive,{height:150,depth:3000,id:'a',start:-4500,end:7500})
assert.deepEqual(ends(...tiles.slice().reverse()).positive,ends(...tiles).positive)
assert.equal(ends(a,obj('near',paving,3010,5100)).positive.end,4510)
assert.equal(ends(a,obj('gap',paving,3011,5100)).positive.end,1500)
assert.deepEqual(cuts([r,walk,a,right],'right'),[span(-4500,-1500)])
assert.deepEqual(cuts([r,walk,a,left],'left'),[span(1500,4500)])
assert.deepEqual(cuts([r,walk,a]),[span(-1500,1500)])
assert.deepEqual(cuts([r,a,obj('off',cross,0,0,{lowering:'off'})]),[])
const flush=obj('a',paving,0,5100,{},0,-150)
assert.equal(ends(flush).positive.height,0)
assert.deepEqual(cuts([r,walk,flush]),[])

// A straight road's two short ends and point contacts cannot create a kerb.
for(const tile of [obj('end',paving,5100,0),obj('point',paving,5100,5100),
                   obj('gap',paving,0,5111),obj('overlap',paving,0,5089)])
  assert.equal(resolve([r,tile]).paving.size,0)
for(const y of [5090,5110])assert.equal(resolve([r,obj('a',paving,0,y)]).paving.size,1)
const long=obj('long',paving,3600,5100,{repeat:4})
const more=obj('r2',road,7200,0)
assert.deepEqual(resolve([more,long,r]).paving.get('long'),[
  {axis:'y',sign:-1,from:-6000,to:6000,baseZ:0,cuts:[]}
])
const upper=obj('upper',road,7200,0,{},0,40)
assert.deepEqual(resolve([long,r,upper]).paving.get('long'),[
  {axis:'y',sign:-1,from:-6000,to:0,baseZ:0,cuts:[]},
  {axis:'y',sign:-1,from:0,to:6000,baseZ:40,cuts:[]}
])
const vertical=obj('v',road,5100,5100,{},90)
assert.deepEqual(resolve([a,r,vertical]).paving.get('a').map(c=>[c.axis,c.sign]),[['x',1],['y',-1]])
const slope=obj('s',ramp,0,4650,{widthMm:2400},180)
assert.deepEqual(resolve([a,right,right2,slope]).ramps.get('s'),{
  height:150,depth:3000,id:'a',start:-7500,end:1500
})
assert.equal(resolve([flush,slope]).ramps.get('s').height,0)
assert.equal(resolve([a,{...slope,position:[0,4639,0]}]).ramps.size,0)
assert.equal(resolve([a,{...slope,position:[0,4661,0]}]).ramps.size,0)
assert.equal(resolve([a,{...slope,position:[1511,4650,0]}]).ramps.size,0)
assert.deepEqual(cuts([r,a,slope]),[span(-1200,1200)])
// A hand-placed kerb cut replaces the automatic one on this side only.
assert.deepEqual(cuts([r,a,slope,walk]),[span(-1200,1200)])
assert.equal(resolve([r,a,slope,walk]).crossings.get(walk.instanceId).positive.manual,true)
assert.deepEqual(cuts([r,a,walk]),[span(-1500,1500)])
assert.deepEqual(cuts([r,a,{...slope,rotation:0}]),[])
assert.deepEqual(cuts([r,a,{...slope,position:[0,4661,0]}]),[])
assert.deepEqual(cuts([r,a,{...slope,position:[0,4660,0]}]),[span(-1200,1200)])

// Cut only collinear road markings. Clip to both joined modules and merge
// overlapping crossings without suppressing the rest of a repeated road.
const atJoin=obj('join',cross,3600,0,{widthMm:4200},180)
const joined=resolve([r,atJoin,more]).roads
assert.deepEqual(joined.get('r'),[span(400,3600)])
assert.deepEqual(joined.get('r2'),[span(-3600,-400)])
assert.deepEqual(resolve([walk,r,atJoin]).roads.get('r'),[span(-2600,3600)])
for(const other of [obj('off',cross,0,11),obj('perp',cross,0,0,{},90),
                    obj('raised',cross,0,0,{},0,100),obj('far',cross,6200,0)])
  assert.equal(resolve([r,other]).roads.size,0)
const repeated=obj('rep',road,0,0,{repeat:3})
const stops=resolve([repeated,obj('x',cross,6000,10),obj('y',cross,-6000,0)]).roads.get('rep')
assert.deepEqual(stops,[span(-8600,-3400),span(3400,8600)])
const style={roadFill:'#777777',laneMarking:'#ffffff'}
const ink={mode:'original',innerWidth:20,outerWidth:30,innerStroke:'#333333',outerStroke:'#222222'}
for(const angle of rotations){
  // Projected polygons must also stop at the cut, including both edge lines.
  const draw=(item,holes)=>AtlasSlabs.draw(item,angle+45,style,ink,holes).html
  const html=draw(repeated,stops)
  const data=[...html.matchAll(/<polygon points="([^"]+)"[^>]*data-ground="([^"]+)"/g)]
  function ranges(kind){
    return data.filter(row=>row[2]===kind).map(row=>{
      const xy=row[1].split(' ').map(Number),xs=[]
      for(let i=0;i<xy.length;i+=2){
        const d=xy[i]/(2*.8660254),y=xy[i+1]
        xs.push(Math.round(R.rot([y+d,y-d],360-angle)[0]))
      }
      return [Math.min(...xs),Math.max(...xs)]
    })
  }
  const kept=[[-10800,-8600],[-3400,3400],[8600,10800]]
  assert.deepEqual(ranges('asphalt'),[[-10800,10800]])
  assert.deepEqual(ranges('edge-left'),kept)
  assert.deepEqual(ranges('edge-right'),kept)
  assert.deepEqual(ranges('center-line'),[...kept,...kept])
  assert.doesNotMatch(draw(r,[span(-3600,3600)]),/center-line|edge-|innerStroke/)
  assert.doesNotMatch(draw({...r,options:{centerLines:false,edgeLines:'left'}},joined.get('r')),/center-line|edge-right/)
}
console.log('PASS • 도로·포장 회전 및 반복 '+checks+'건, 연속 보도·단차·경사로·접촉 허용오차·4시점 차선 절단')
