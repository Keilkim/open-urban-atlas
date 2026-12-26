// Crosswalks in two staggered rows, and junctions that are laid as streets.
const assert=require('node:assert/strict')
const S=require('../app/striping.js')
const box=p=>[0,1].map(i=>Math.min(...p.map(q=>q[i]))).concat([0,1].map(i=>Math.max(...p.map(q=>q[i]))))
for(const half of [2000,3000,3600,4200,4800,6600,9600])for(const width of [3000,4200,6000]){
 const {bars,arrows}=S.crossing(half,width),b=bars.map(box)
 const left=b.filter(q=>q[2]<=0),right=b.filter(q=>q[0]>=0)
 assert.equal(left.length+right.length,b.length)
 assert.equal(left.length,right.length)
 assert.equal(arrows.length,2)
 for(const q of b){
  assert.ok(Math.abs(q[3]-q[1]-450)<1e-6)
  assert.ok(q[1]>=-half+200-1e-6&&q[3]<=half-200+1e-6,'inside the roadway')
  assert.ok(Math.abs(q[2]-q[0]-width/2)<1e-6)
 }
 // One and a half bars between two bars, and each row in the gaps of the other.
 for(const row of [left,right]){
  row.sort((p,q)=>p[1]-q[1])
  for(let i=1;i<row.length;i++)assert.ok(Math.abs(row[i][1]-row[i-1][3]-675)<1e-6)
 }
 for(const p of left)for(const q of right)assert.ok(Math.min(p[3],q[3])<=Math.max(p[1],q[1])+1e-6,'staggered '+half)
 for(const a of arrows.map(box))for(const q of b)
  assert.ok(Math.min(a[2],q[2])<=Math.max(a[0],q[0])+1e-6||Math.min(a[3],q[3])<=Math.max(a[1],q[1])+1e-6,'an arrow stands free of the bars '+half)
}
// Narrower than 4 m: one row across, no arrows.
for(const half of [1500,1800,1999]){
 const {bars,arrows}=S.crossing(half,3000)
 assert.equal(arrows.length,0)
 for(const q of bars.map(box))assert.deepEqual([q[0],q[2]],[-1500,1500])
}
console.log('ok crosswalk stripes: two staggered rows with arrows, one row on a narrow street')
