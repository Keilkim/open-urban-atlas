// node tools/test_strokepath.js
'use strict'
const assert=require('node:assert/strict')
const {route}=require('../app/strokepath')
const W=7200
// A small deterministic generator, so a failure can be replayed.
function random(seed){
 return ()=>{
  seed=(seed*1664525+1013904223)%4294967296
  return seed/4294967296
 }
}
// Sample a polyline every 600 mm and shake each sample like a hand would.
function hand(points,shake=0,seed=1){
 const next=random(seed),path=[points[0].slice()]
 for(let i=1;i<points.length;i++){
  const [x,y]=points[i-1],[u,v]=points[i],n=Math.max(1,Math.round(Math.hypot(u-x,v-y)/600))
  for(let k=1;k<=n;k++)path.push([x+(u-x)*k/n+(next()-.5)*2*shake,y+(v-y)*k/n+(next()-.5)*2*shake])
 }
 path[path.length-1]=points.at(-1).slice()
 return path
}
const draw=(points,options={},shake=0,seed=1)=>route(hand(points,shake,seed),{width:W,slack:900,...options})
const axes=legs=>legs.map(l=>'xy'[l.u]).join('')
const start=legs=>{const {u,n,a}=legs[0];return u?[n,a]:[a,n]}
const end=legs=>{const {u,n,b}=legs.at(-1);return u?[n,b]:[b,n]}
const gap=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])

// Distance from a point to the street that was made of the stroke.
const reach=(legs,[x,y])=>Math.min(...legs.map(({u,n,a,b})=>{
 const [t,v]=u?[y,x]:[x,y],lo=Math.min(a,b),hi=Math.max(a,b)
 return Math.hypot(v-n,t<lo?lo-t:t>hi?t-hi:0)
}))

// Every direction starts at the press and ends under the hand. Only a line
// that hardly leaves its axis is straightened onto it.
for(let deg=0;deg<360;deg+=5)for(const long of [16000,30000,75000]){
 const a=deg*Math.PI/180,q=[long*Math.cos(a),long*Math.sin(a)]
 const legs=draw([[0,0],q],{},80,deg+1)
 assert.deepEqual(start(legs),[0,0])
 const off=Math.min(...q.map(Math.abs)),along=Math.max(...q.map(Math.abs)),limit=Math.max(W/2,along*.15)
 assert.equal(legs.length,off>limit?2:1,deg+' '+long)
 assert.ok(Math.abs(gap(end(legs),q)-(legs.length>1?0:off))<1,deg+' '+long)
}
// Any drawing passes its real corners, however it is slanted. A line that goes
// straight on, or back over itself, has no corner to pass. The way out and back
// is left out, which also moves the corners beside it.
const turning=([a,q,b])=>{
 const d=[q[0]-a[0],q[1]-a[1]],e=[b[0]-q[0],b[1]-q[1]]
 return Math.acos((d[0]*e[0]+d[1]*e[1])/Math.hypot(...d)/Math.hypot(...e))*180/Math.PI
}
const spots=random(77),missed=[]
for(let k=0;k<1500;k++){
 const points=[[0,0]]
 while(points.length<2+k%5){
  const a=spots()*2*Math.PI,long=14000+spots()*26000,[x,y]=points.at(-1)
  points.push([x+long*Math.cos(a),y+long*Math.sin(a)])
 }
 const legs=draw(points,{},120,k+1),note=JSON.stringify([k,points.map(q=>q.map(Math.round)),legs])
 assert.deepEqual(start(legs),[0,0],note)
 assert.ok(legs.length<points.length*2,note)
 for(const [i,l] of legs.entries()){
  assert.ok(legs.length===1||Math.abs(l.b-l.a)>=W*.4,note)
  if(i)assert.ok(l.u!==legs[i-1].u&&l.a===legs[i-1].n&&legs[i-1].b===l.n,note)
 }
 for(let i=1;i<points.length-1;i++){
  const turn=turning(points.slice(i-1,i+2))
  const beside=[i-1,i+1].some(k=>k>0&&k<points.length-1&&turning(points.slice(k-1,k+2))>134)
  if(turn>45&&turn<120&&!beside)missed.push(reach(legs,points[i]))
 }
}
missed.sort((a,b)=>a-b)
assert.ok(missed.length>800&&missed[missed.length>>1]<200&&missed[Math.floor(missed.length*.99)]<W,
 'corners are missed by '+missed[missed.length>>1]+' / '+missed[Math.floor(missed.length*.99)])
// A true diagonal gives one answer, whatever the hand does on the way.
for(const [x,y] of [[1,1],[1,-1],[-1,1],[-1,-1]]){
 const shapes=new Set()
 for(let seed=1;seed<=60;seed++)shapes.add(axes(draw([[0,0],[x*9000,y*9000]],{},150,seed)))
 assert.deepEqual([...shapes],['xy'],'tremor must not pick the direction')
}
// A real corner, sharp or cut round, is kept in the order it was drawn.
for(let seed=1;seed<=40;seed++){
 assert.equal(axes(draw([[0,0],[24000,0],[24000,18000]],{},200,seed)),'xy')
 assert.equal(axes(draw([[0,0],[0,24000],[18000,24000]],{},200,seed)),'yx')
 const arc=Array.from({length:12},(_,i)=>[24000*Math.sin(i*Math.PI/22),24000-24000*Math.cos(i*Math.PI/22)])
 const bow=draw(arc,{},200,seed)
 assert.equal(axes(bow),'xy')
 assert.ok(gap(end(bow),[24000,24000])<1)
}
// A wide curve is one bend per quarter turn, never a staircase.
const arc=(r,from,to,n=40)=>Array.from({length:n+1},(_,i)=>{
 const a=(from+(to-from)*i/n)*Math.PI/180
 return [r*Math.sin(a),r-r*Math.cos(a)]
})
for(const r of [10000,16000,24000,40000,60000])for(let seed=1;seed<=8;seed++){
 assert.equal(axes(draw(arc(r,0,90),{},150,seed)),'xy','quarter '+r)
 assert.equal(axes(draw(arc(r,0,180),{},150,seed)),'xyx','half '+r)
 assert.ok(/^(xyxyx|xyxy|yxyx|yxyxy)$/.test(axes(draw(arc(r,0,360),{},150,seed))),'circle '+r+' '+axes(draw(arc(r,0,360),{},150,seed)))
}
// A Z keeps both corners. A sideways slip narrower than the street does not.
const z=draw([[0,0],[20000,0],[20000,15000],[40000,15000]],{},200,3)
assert.equal(axes(z),'xyx')
assert.ok(Math.abs(z[1].n-20000)<400)
assert.equal(axes(draw([[0,0],[20000,0],[21000,4000],[42000,4000]],{},200,3)),'x')
// Waves up to a few metres do not make corners.
for(let seed=1;seed<=20;seed++){
 const wave=Array.from({length:60},(_,i)=>[i*1000,2500*Math.sin(i/5+seed)-2500*Math.sin(seed)])
 assert.equal(axes(draw(wave,{},150,seed)),'x')
}
// Going back over the line shortens it, also back round a corner.
const back=draw([[0,0],[30000,0],[12000,900]],{},150,4)
assert.equal(axes(back),'x')
assert.ok(Math.abs(end(back)[0]-12000)<1)
const undone=draw([[0,0],[24000,0],[24000,18000],[23500,300],[9000,200]],{},150,5)
assert.equal(axes(undone),'x')
// The hand may wander off to a toolbar or out of the window and come back. The
// street stays where it was, however slanted, bent or long the way out was.
for(const away of [[[-60000,-27000]],[[52000,31000]],[[30000,40000],[60000,40000],[30000,40000]],[[-9000,22000],[-40000,60000],[-9500,21000]]])
 for(let seed=1;seed<=20;seed++){
  const there=draw([[0,0],[30000,0],...away,[30400,300]],{},150,seed)
  assert.equal(axes(there),'x',JSON.stringify([away,seed,there]))
  assert.ok(Math.abs(end(there)[0]-30400)<1)
  const turned=draw([[0,0],[30000,0],[30000,24000],...away.map(([x,y])=>[x,y+24000]),[30300,24400]],{},150,seed)
  assert.equal(axes(turned),'xy',JSON.stringify([away,seed,turned]))
 }
assert.ok(Math.abs(end(undone)[0]-9000)<1)
// A short hook on release, or a false start, is not a corner.
assert.equal(axes(draw([[0,0],[30000,0],[30300,2600]],{},100,6)),'x')
assert.equal(axes(draw([[0,0],[200,2800],[28000,2900]],{},100,7)),'x')
// A block drawn in one go has four sides that close on themselves.
const block=draw([[0,0],[30000,400],[30300,24000],[500,23600],[300,-200]],{},250,8)
assert.equal(axes(block),'xyxy')
// So does a round one, whatever the size and wherever it was begun. An S is
// drawn with both of its bends, and a figure eight without stray branches.
const round=(f,from,n=80)=>Array.from({length:n+1},(_,i)=>f((from+i/n)*2*Math.PI))
for(const [rx,ry] of [[8000,8000],[15000,11000],[45000,30000]])for(let k=0;k<12;k++){
 const ring=draw(round(a=>[rx*Math.cos(a),ry*Math.sin(a)],k/12),{close:6100},200,k+1)
 assert.equal(ring.length,4,[rx,ry,k]+' '+axes(ring))
 for(const [i,l] of ring.entries()){
  assert.ok(Math.abs(l.a-ring.at(i-1).n)<1e-6&&Math.abs(l.n-ring[(i+2)%4].n)>=W-1e-6)
 }
}
for(let seed=1;seed<=10;seed++){
 const s=Array.from({length:41},(_,i)=>{const t=i/40*2*Math.PI;return [i*700,(i<20?-1:1)*7000*Math.abs(Math.sin(t))+i*350]})
 assert.ok(draw(s,{},150,seed).length>2,axes(draw(s,{},150,seed)))
}
for(let k=0;k<12;k++){
 const path=round(a=>[24000*Math.sin(a)+13000*Math.sin(2*a),13000*Math.sin(2*a)-24000*Math.sin(a)],k/12)
 const legs=draw(path,{},150,k+1)
 for(const {u,n,a,b} of legs)for(let t=0;t<=1;t+=.1){
  const at=u?[n,a+(b-a)*t]:[a+(b-a)*t,n]
  assert.ok(Math.min(...path.map(p=>Math.hypot(p[0]-at[0],p[1]-at[1])))<13000,'a branch the hand never drew')
 }
}
// A narrow U never folds onto itself: its free side moves out to clear.
const u=draw([[0,0],[30000,0],[30000,5000],[0,5000]],{},100,9)
assert.equal(axes(u),'xyx')
assert.ok(Math.abs(u[2].n-u[0].n)>=W)
// The caller may prefer how to leave or reach a street on a slanted line.
assert.equal(axes(draw([[0,0],[12000,12000]],{lead:1})),'yx')
assert.equal(axes(draw([[0,0],[12000,12000]],{arrive:0})),'yx')
assert.equal(axes(draw([[0,0],[12000,12000]],{arrive:1})),'xy')
// A hand that clearly bowed to one side wins over that preference.
assert.equal(axes(draw([[0,0],[10000,2000],[12000,12000]],{lead:1})),'xy')
// Growing a stroke by small steps must not flip between two shapes.
for(let seed=1;seed<=20;seed++)for(const deg of [18,20,22,24,45,66,70]){
 const a=deg*Math.PI/180,path=hand([[0,0],[50000*Math.cos(a),50000*Math.sin(a)]],150,seed)
 let last=null,flips=0,shape=''
 for(let k=8;k<=path.length;k++){
  last=route(path.slice(0,k),{width:W,slack:900,last})
  const now=axes(last)
  if(shape&&now!==shape)flips++
  shape=now
 }
 assert.ok(flips<=2,deg+' degrees changed shape '+flips+' times')
}
// A tap or a tiny movement stays one short leg.
assert.equal(draw([[0,0],[0,0]]).length,1)
assert.equal(draw([[0,0],[900,-700]]).length,1)
console.log('PASS · slanted lines, tremor, corners, arcs, slips, retracing, blocks, narrow U, street preferences, steady preview')
