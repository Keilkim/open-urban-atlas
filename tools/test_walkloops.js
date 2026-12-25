// node tools/test_walkloops.js
// Sidewalks that turn corners: loops drawn by hand around a block close without
// a gap, and they stay closed when a street or the walk gets another width.
'use strict'
const assert=require('node:assert/strict')
globalThis.window=globalThis
const R=globalThis.Recipes=require('../app/recipes')
for(const file of ['catalog','kits','avenue','inks','striping','contacts','roadjoins','sidecorners',
 'lots','forecourt','access','ground','constraints','plots','cornercuts','frontage','modulerow',
 'extrude','facility','daylight','buildings','mounts','scene','paving','snapping','slabs','handles',
 'strokepath','walkstroke'])require('../app/'+file)
const W=AtlasWalkStroke,G=AtlasGround,C=AtlasConstraints,P=AtlasPaving
const paving='sidewalk.paving'
let count=0
function item(id,code,[x,y],rotation=0,options={}){
 const {version,sha256}=ATLAS.items[code]
 return {...R.create(id,code,x,y,rotation,0,options),version,sha256}
}
const road=(id,at,rotation,lengthMm)=>item(id,'road.straight',at,rotation,{lengthMm})
// One stroke through the given corners, saved like the editor saves it.
function draw(objects,points,rotation=0){
 const state=W.start(objects,item('new',paving,points[0],rotation),points[0],
  {slack:1700,step:100,corners:G.context(objects).network.corners})
 for(let i=1;i<points.length;i++){
  const [p,q]=[points[i-1],points[i]],n=Math.max(1,Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])/400))
  for(let k=1;k<=n;k++)W.extend(state,p.map((v,j)=>v+(q[j]-v)*k/n))
 }
 const {tiles}=W.plan(state),pavingGroup='stroke'+ ++count
 return objects.concat(tiles.map((o,i)=>item(pavingGroup+'-'+i,paving,o.position,o.rotation,{...o.options,...(tiles.length>1?{pavingGroup}:{})})))
}
const walks=objects=>objects.filter(o=>o.code===paving)
const size=b=>(b[2]-b[0])*(b[3]-b[1])
const meet=(a,b)=>Math.max(0,Math.min(a[2],b[2])-Math.max(a[0],b[0]))*Math.max(0,Math.min(a[3],b[3])-Math.max(a[1],b[1]))
const total=rows=>rows.reduce((sum,b)=>sum+size(b),0)
const hull=rows=>[0,1,2,3].map(i=>(i<2?Math.min:Math.max)(...rows.map(b=>b[i])))
// No cell lies on another cell or on a street, and the scene can be saved.
function sound(objects,note){
 const cells=walks(objects).map(C.bounds)
 for(const [i,b] of cells.entries()){
  for(const other of cells.slice(0,i))assert.ok(meet(b,other)<1000,note+' cells overlap')
  for(const o of objects)if(o.code==='road.straight')assert.ok(meet(b,C.bounds(o))<1000,note+' on '+o.instanceId)
 }
 assert.deepEqual(AtlasScene.decode({...ATLAS.scene,objects}).objects,objects)
 return cells
}
// The walk fills the block from kerb to kerb around one free yard.
function closed(objects,[l,t,r,b],[left,top,right,bottom],note){
 const cells=sound(objects,note),yard=[l+left,t+top,r-right,b-bottom]
 assert.deepEqual(hull(cells),[l,t,r,b],note)
 assert.ok(Math.abs(total(cells)-size([l,t,r,b])+size(yard))<2e4,note+' open')
 assert.ok(cells.every(cell=>meet(cell,yard)<1000),note+' in the yard')
}
function apply(objects,plan,note){
 assert.ok(!plan.message,note+' '+plan.message)
 const next=new Map(plan.changes.map(o=>[o.instanceId,o]))
 return objects.map(o=>next.get(o.instanceId)||o)
}

const widths=[[9600,0],[9600,1],[9600,-1],[6000,0],[12000,1]]
for(const [w,h] of [[36000,30000],[41300,27700],[29900,33100]]){
 const X=w/2,Y=h/2,x=X-5200,y=Y-5300
 const streets=[road('t',[0,-Y],0,w+7200),road('b',[0,Y],0,w+7200),road('l',[-X,0],90,h+7200),road('r',[X,0],90,h+7200)]
 const box=[3600-X,3600-Y,X-3600,Y-3600],even=[3000,3000,3000,3000]
 for(const phase of [0,1700,2600]){
  const p=[[-x+phase,-y],[x,-y],[x,y],[-x,y],[-x,-y]],round=p.concat([[-x+phase+400,-y]])
  const paths={one:[round],back:[round.slice().reverse()],two:[p.slice(0,3),p.slice(2)],four:[0,1,2,3].map(i=>p.slice(i,i+2))}
  for(const [name,strokes] of Object.entries(paths)){
   const note=[w,h,phase,name].join(' '),objects=strokes.reduce((rows,path)=>draw(rows,path),streets)
   closed(objects,box,even,note)
   // A street that gets wider or narrower takes the walk beside it along. The
   // other three sides stay at their kerbs.
   for(const [k,id] of ['t','b','l','r'].entries()){
    const [roadWidthMm,side]=widths[(k+phase/100)%widths.length],old=objects.find(o=>o.instanceId===id)
    const next=apply(objects,C.planWidth(objects,old,{...old,options:{...old.options,roadWidthMm}},{side}),note+' '+id)
    const corners=G.context(next).network.corners.filter(c=>Math.abs(c.x)<X&&Math.abs(c.y)<Y)
    const now=[0,1].flatMap(f=>['x','y'].map(v=>(f?Math.max:Math.min)(...corners.map(c=>c[v]))))
    const edge={t:1,b:3,l:0,r:2}[id]
    assert.deepEqual(now.filter((_,i)=>i!==edge),box.filter((_,i)=>i!==edge),note)
    closed(next,now,even,note+' '+id+' '+roadWidthMm)
   }
   // One side of the loop gets another width and stays at its kerb.
   for(const tile of [walks(objects)[2],walks(objects).at(-3)])for(const walkWidthMm of [2000,4500]){
    const next=apply(objects,P.planWidth(objects,tile,{...tile,options:{...tile.options,walkWidthMm}}),note)
    const i=[0,1,2,3].find(i=>closes(next,box,even.map((n,k)=>k===i?walkWidthMm:n),note))
    assert.notEqual(i,undefined,note+' '+walkWidthMm)
   }
  }
 }
}
function closes(...args){
 try{closed(...args);return true}catch{return false}
}

// A number in the inspector is the width of the whole stroke, around a bend and
// on both sides of a side street. A grip only pulls the line that it is on.
for(const turn of [0,90,180,270]){
 const at=(x,y)=>R.rot([x,y,0],turn).slice(0,2)
 const spin=[0,90].map(n=>(n+turn)%360)
 const bend=[road('a',at(-14000,0),spin[1],40000),road('b',at(4000,-16400),spin[0],43200)]
 const tee=[road('m',at(0,-7000),spin[0],40000),road('s',at(0,8000),spin[1],30000)]
 for(const [name,scene,path] of [
  ['free',[],[at(0,0),at(20000,0)]],
  ['bend',bend,[at(-9000,9000),at(-8600,-11000),at(9000,-11200)]],
  ['tee',tee,[at(-13000,-1500),at(13000,-1500)]],
  ['u',[],[at(0,0),at(20000,0),at(20000,16000),at(0,16000)]]
 ]){
  const objects=draw(scene,path),cells=walks(objects),old=total(cells.map(C.bounds))
  for(const tile of [cells[0],cells.at(-1)])for(const walkWidthMm of [2000,4500]){
   const note=[turn,name,walkWidthMm].join(' '),after={...tile,options:{...tile.options,walkWidthMm}}
   const next=apply(objects,P.planWidth(objects,tile,after),note),now=sound(next,note)
   assert.ok(walks(next).every(o=>o.options.walkWidthMm===walkWidthMm),note)
   assert.ok(Math.abs(total(now)/old-walkWidthMm/3000)<.001,note)
   // The streets are not touched by a number.
   assert.deepEqual(next.filter(o=>o.code!==paving),scene,note)
  }
  // The outer grip moves its own line with the corner cell in it, and also the
  // part behind a side street.
  const tile=cells.at(-1),u=tile.rotation%180?1:0,line=cells.filter(o=>o.position[1-u]===tile.position[1-u])
  const outward=name==='tee'||name==='bend'?at(0,1)[1-u]:1,local=R.rot([0,1],tile.rotation)[1-u]
  const next=apply(objects,P.planWidth(objects,tile,{...tile,options:{...tile.options,walkWidthMm:4500}},outward*local),name)
  sound(next,name)
  assert.deepEqual(walks(next).filter(o=>o.options.walkWidthMm===4500).map(o=>o.instanceId),line.map(o=>o.instanceId),turn+' '+name)
 }
 // Rows side by side are an area: the typed width belongs to one row.
 const rows=[0,1].flatMap(j=>[0,1,2].map(i=>item('p'+j+i,paving,at(i*3000,j*3000),turn,{pavingGroup:'area'})))
 const next=apply(rows,P.planWidth(rows,rows[4],{...rows[4],options:{...rows[4].options,walkWidthMm:4000}}),'area')
 assert.deepEqual(next.map(o=>o.options.walkWidthMm),[undefined,undefined,undefined,4000,4000,4000])
 assert.deepEqual(next.slice(0,3),rows.slice(0,3))
}
console.log('PASS loops drawn in one to four strokes, street and walk widths around them, one width per stroke')
