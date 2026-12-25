// node tools/test_extrude.js
'use strict'
const assert=require('node:assert/strict')
require('../app/extrude')
const {valid,contour,map,splitEdge,mesh,draw,glb}=globalThis.AtlasExtrude
const rect=[[0,0],[1,0],[1,1],[0,1]]
const arch=[[0,0],[1,0],[1,1],[.75,1],[.75,.4],[.25,.4],[.25,1],[0,1]]
const box={widthMm:2400,depthMm:600,heightMm:3200,profile:rect,color:'#3da493',
  details:[{x:.1,y:.55,w:.8,h:.3,color:'#fdb325'}]}
const stretch={axis:'x',startMm:300,endMm:2000,baseMm:2400}
const wide={...box,profile:[[0,0],[1,.5],[1,1],[0,1]],stretch,widthMm:5800}
const tall={...wide,stretch:{...stretch,axis:'y'},heightMm:4100}
for(const invalid of [null,{},[],rect.slice(0,2),[...rect,rect[0]],Array(33).fill([0,0]),
  [[0,0],[1,1],[1,0],[0,1]],[[0,0],[.1,.1],[1,1]],[[0,0],[.9,0],[.8,0],[1,1],[0,1]],
  [[0,0],[1,0],[1,1],[.5,0],[0,1]],[[0,0],[1.01,0],[1,1]],[[0,0],[NaN,1],[1,1]]])
  assert.equal(valid(invalid),false)
assert.deepEqual(map(wide,[.125,0]),[300,0])
assert.deepEqual(map(wide,[.5,1]),[3000,3200])
assert.deepEqual(map(wide,[.875,1]),[5500,3200])
assert.deepEqual(map(tall,[1,.125]),[5800,300])
assert.deepEqual(map(tall,[0,.5]),[0,2100])
assert.deepEqual(map(tall,[0,.875]),[0,3800])
assert.equal(contour(wide).length,6)
assert.deepEqual(splitEdge(wide,0).map(v=>v.map(Math.round)),[[0,0],[300,200],[5400,1333],[5800,1600]])
assert.equal(contour(tall).length,5)
assert.equal(contour({...wide,profile:rect}).length,4)

const dot=(a,b)=>a.reduce((n,x,i)=>n+x*b[i],0)
const sub=(a,b)=>a.map((x,i)=>x-b[i])
const cross=([x,y,z],[u,v,w])=>[y*w-z*v,z*u-x*w,x*v-y*u]
function near(a,b){assert.ok(Math.abs(a-b)<1e-6*Math.max(1,Math.abs(a)),a+' ≠ '+b)}
function check(o){
  const saved=JSON.stringify(o)
  assert.ok(valid(o.profile))
  const p=contour(o),{vertices,triangles}=mesh(o)
  assert.equal(vertices.length,2*p.length)
  assert.equal(triangles.length,4*p.length-4)
  const edges=new Set()
  let volume=0
  for(const triangle of triangles){
    const [a,b,c]=triangle.map(i=>vertices[i]),normal=cross(sub(b,a),sub(c,a))
    assert.ok(Math.hypot(...normal)>0)
    if(a[1]===b[1]&&b[1]===c[1])assert.ok(a[1]*normal[1]>0)
    volume+=dot(a,cross(b,c))/6
    triangle.forEach((a,i)=>{
      const b=triangle[(i+1)%3]
      assert.ok(!edges.has(a+':'+b))
      edges.add(a+':'+b)
    })
  }
  for(const edge of edges)assert.ok(edges.has(edge.split(':').reverse().join(':')))
  const area=p.reduce((sum,[x,y],i)=>{
    const [u,v]=p[(i+1)%p.length]
    return sum+(x*v-u*y)/2
  },0)
  near(volume,area*o.depthMm)
  for(const angle of [45,135,225,315]){
    const {box:[x,y,w,h],html}=draw(o,angle)
    assert.doesNotMatch(html,/url\(|NaN|Infinity|undefined|<image|<script/)
    assert.equal(html.includes('#fdb325'),[45,315].includes(angle))
    assert.match(html,/data-stroke="innerStroke"/)
    assert.match(html,/data-stroke="outerStroke"/)
    for(const [,spec] of html.matchAll(/<path d="([^"]+)"/g)){
      for(const [,a,b] of spec.matchAll(/([-\d.]+) ([-\d.]+)/g))
        assert.ok(+a>=x&&+a<=x+w&&+b>=y&&+b<=y+h)
    }
    assert.doesNotMatch(draw(o,angle,{mode:'mono'}).html,/fill="(?!none|#ffffff)/)
    assert.doesNotMatch(draw(o,angle,{fill:'#af581e',innerWidth:0,outerWidth:0}).html,
      /fill="(?!#af581e)|stroke-width=/)
  }
  assert.equal(JSON.stringify(o),saved)
}
for(const o of [box,wide,tall,{...box,profile:arch},{...box,profile:[...arch].reverse()},
  {...box,profile:[[0,0],[.3,0],[1,0],[1,1],[0,1]]}])check(o)

const faces=Object.fromEntries(['left','right','top','back'].map((key,i)=>[key,{
  color:'#a0000'+i,details:[{x:.1,y:.2,w:.3,h:.4,color:'#d0000'+i}]
}]))
for(const angle of [45,135,225,315]){
  const {html}=draw({...box,faces,widthMm:5700,stretch},angle)
  const visible=[angle<180?'right':'left','top',...([135,225].includes(angle)?['back']:[])]
  for(const [name,face] of Object.entries(faces)){
    assert.equal(html.includes(face.color),visible.includes(name))
    assert.equal(html.includes(face.details[0].color),visible.includes(name))
  }
}

async function checkGlb(o,expectedLights=[]){
  const result=glb(o),data=Buffer.from(await result.arrayBuffer())
  assert.equal(result.type,'model/gltf-binary')
  assert.equal(data.toString('ascii',0,4),'glTF')
  assert.equal(data.readUInt32LE(4),2)
  assert.equal(data.readUInt32LE(8),data.length)
  const length=data.readUInt32LE(12),offset=28+length
  assert.equal(data.toString('ascii',16,20),'JSON')
  const model=JSON.parse(data.toString('utf8',20,20+length))
  assert.equal(data.readUInt32LE(offset-8),data.length-offset)
  assert.equal(data.toString('ascii',offset-4,offset),'BIN\x00')
  const root=model.nodes[model.scenes[model.scene].nodes[0]]
  assert.equal(root.mesh,0)
  if(expectedLights.length){
    const ext='KHR_lights_punctual'
    assert.deepEqual(model.extensionsUsed,[ext])
    assert.ok(!model.extensionsRequired?.includes(ext))
    const lights=model.extensions[ext].lights
    assert.equal(lights.length,expectedLights.length)
    assert.equal(root.children.length,lights.length)
    expectedLights.forEach((location,i)=>{
      const node=model.nodes[root.children[i]]
      assert.equal(node.extensions[ext].light,i)
      assert.equal(lights[i].type,'point')
      location.forEach((n,k)=>near(node.translation[k],n))
    })
  }else{
    assert.equal(model.extensionsUsed,undefined)
    assert.equal(model.extensions,undefined)
    assert.equal(model.nodes.length,1)
  }
  const attr=model.meshes[0].primitives[0].attributes
  const read=(key,i)=>{
    const acc=model.accessors[attr[key]],view=model.bufferViews[acc.bufferView]
    return [0,1,2].map(k=>data.readFloatLE(offset+view.byteOffset+i*12+k*4))
  }
  const {vertices,triangles}=mesh(o)
  assert.equal(model.accessors[attr.POSITION].count,triangles.length*3)
  triangles.forEach(([a,b,c],i)=>{
    const xyz=[a,c,b].map((index,j)=>{
      const [x,y,z]=vertices[index],pt=read('POSITION',i*3+j)
      ;[x,z,y].forEach((v,k)=>near(v/1000,pt[k]))
      return pt
    })
    const n=cross(sub(xyz[1],xyz[0]),sub(xyz[2],xyz[0]))
    for(const j of [0,1,2]){
      const normal=read('NORMAL',i*3+j)
      near(Math.hypot(...normal),1)
      near(dot(n,normal),Math.hypot(...n))
      if(xyz.every(p=>p[2]>0))near(normal[2],1)
    }
  })
}
// Independent physical coordinates for the two fixed ends and the moving
// middle, including contraction to the shortest allowed central segment.
const lamps=[[.125,.25],[.5,.25],[.875,.25]]
Promise.all([
  checkGlb({...wide,profile:arch}),
  checkGlb({...wide,profile:arch,lights:lamps},[[-2.6,2.4,.3],[.1,2.4,.3],[2.6,2.4,.3]]),
  checkGlb({...box,stretch:{...stretch,endMm:2100},widthMm:700,lights:lamps},
    [[-.05,2.4,.3],[0,2.4,.3],[.05,2.4,.3]]),
  checkGlb({...tall,profile:rect,depthMm:1300,lights:lamps.map(([x,y])=>[y,x])},
    [[-1.45,3.8,.65],[-1.45,2,.65],[-1.45,.3,.65]])
]).then(()=>console.log('PASS · profile validation, stretch bands, four projections, mesh, GLB axes, normals and lamp positions'))
