// A wooded hill. app/mountains.js works out where its trees and rocks are, this
// only draws them, the far ones first. Everything turns towards the viewer, so a
// tree is a flat shape. The outer line runs around all of a mountain and not
// around each piece of it.
'use strict'
const tau=Math.PI*2
const leaves=['#6cb681','#62ab77','#7dbe80','#58a06f'],autumn=['#e2a04a','#d9793f','#c95f3f','#8db06a'],needles=['#4c9474','#43896b','#569d78','#3f8066']
const bush='#4b9468',bushAutumn='#94834a',meadow='#a9cf86',stone=['#c9cdc6','#b9beb9','#d6d8d0','#c0c4c1']
function chance(seed){
  let n=Math.imul(seed+1,2654435761)>>>0
  return ()=>{
    n=(n+0x6d2b79f5)>>>0
    let t=Math.imul(n^n>>>15,1|n)
    t=t+Math.imul(t^t>>>7,61|t)^t
    return ((t^t>>>14)>>>0)/4294967296
  }
}
function mountain(p){
  const {plate,hill,trees,near,ground,rim}=globalThis.AtlasMountains.look(p.joined,p.size)
  const flat=([x,y,z=0])=>[(x*p.dy-y*p.dx)*.866,(x*p.dx+y*p.dy)*.5*p.groundScale-z*p.lift]
  // A step across the picture, to the right and up.
  const push=(q,right,up)=>[q[0]+p.dy*right/1.732,q[1]-p.dx*right/1.732,q[2]+up/p.lift]
  const depth=q=>q[0]*p.dx+q[1]*p.dy
  // The outline of a tree or rock seen from here, and the bushes below it.
  function shape([x,y,h,r,kind,tone,seed]){
    const rnd=chance(seed*17+tone),turn=rnd()*tau,points=[],q=[x,y,h]
    let middle,add
    if(kind===1){
      // A conifer in three tiers with drooping tips.
      const tall=r*2.55,wide=r*.86,right=[],left=[]
      middle=push(q,0,tall*.42)
      add=(u,v)=>push(q,u*wide,v*tall)
      for(const [u,v] of [[1,.04],[.52,.3],[.8,.34],[.38,.6],[.56,.65],[.2,.86]]){right.push(add(u,v));left.unshift(add(-u,v+.02))}
      points.push(add(.42,-.03),add(.7,-.05),...right,add(0,1.04),...left,add(-.7,-.05),add(-.36,-.02),add(0,-.09))
    }else if(kind===2){
      // A block of granite with a flat shoulder.
      const wide=r*1.02,tall=r*1.05
      middle=push(q,0,tall*.4)
      add=(u,v)=>push(q,u*wide,v*tall)
      const a=rnd()*.22,b=rnd()*.2,mirror=rnd()<.5?-1:1
      for(const [u,v] of [[-1,-.5],[-1.04,.15],[-.72,.62+b],[-.2,1+a],[.28,.92+a],[.6,.5+b],[1,.28],[1.05,-.5]])points.push(add(u*mirror,v))
    }else{
      // A round crown of leafy bows.
      middle=push(q,0,r*.95)
      add=(u,v)=>push(middle,u*r,v*r*.93)
      const bows=7+seed%2,steps=5
      for(let k=0;k<bows*steps;k++){
        const a=turn+tau*k/(bows*steps),bow=.9+.13*Math.abs(Math.sin((a-turn)*bows/2)),lean=1+.05*Math.sin(3*a+seed)
        points.push(add(Math.cos(a)*bow*lean,Math.sin(a)*bow*lean*(Math.sin(a)<0?.86:1)))
      }
    }
    return {q,r,kind,tone,seed,points,add,rnd}
  }
  const all=trees.map(shape).sort((a,b)=>depth(a.q)-depth(b.q))
  // Meadow at the foot, with the outer line where the mountain ends.
  const [l,t,r,b]=plate
  p.poly([[l,t,0],[r,t,0],[r,b,0],[l,b,0]],meadow,0)
  for(const line of rim)p.line(line.map(q=>[...q,0]),'outerStroke',34)
  // The hill itself, in flat faces that catch the light differently.
  const n=Math.round(Math.sqrt(hill.length))-1,at=(i,j)=>[l+(r-l)*i/n,t+(b-t)*j/n,hill[j*(n+1)+i]],faces=[]
  const dark=trees.some(q=>q[5]>3)?bushAutumn:bush
  for(let i=0;i<n;i++)for(let j=0;j<n;j++){
    const c=[at(i,j),at(i+1,j),at(i+1,j+1),at(i,j+1)]
    if(c.every(q=>q[2]<=0))continue
    // Halved along the shorter way across, so that a ridge stays one line.
    const split=Math.abs(c[0][2]-c[2][2])<=Math.abs(c[1][2]-c[3][2])?[[0,1,2],[0,2,3]]:[[0,1,3],[1,2,3]]
    for(const [e,f,g] of split){
      const [u,v,w]=[c[e],c[f],c[g]],m=[v.map((k,x)=>k-u[x]),w.map((k,x)=>k-u[x])]
      const [nx,ny,nz]=[m[0][1]*m[1][2]-m[0][2]*m[1][1],m[0][2]*m[1][0]-m[0][0]*m[1][2],m[0][0]*m[1][1]-m[0][1]*m[1][0]]
      // Only what looks towards the viewer, lighter on the left.
      if(nx*p.dx+ny*p.dy+nz*1.1*Math.sign(nz)<=0)continue
      const side=(nx*p.dy-ny*p.dx)*Math.sign(nz)/Math.hypot(nx,ny,nz)
      faces.push({points:[u,v,w],far:depth(u)+depth(v)+depth(w),light:side<-.2?1.06:side>.2?.88:.97})
    }
  }
  faces.sort((a,b)=>a.far-b.far)
  for(const f of faces)p.poly(f.points,dark,0,f.light)
  for(const s of all){
    const fall=s.tone>3
    if(s.kind===2){
      const c=stone[s.tone%4]
      p.poly(s.points,c,12)
      const side=s.points[3]===undefined?1:flat(s.points[0])[0]<flat(s.points.at(-1))[0]?1:-1
      p.poly([s.add(-.2*side,1),s.add(.28*side,.92),s.add(.6*side,.5),s.add(1*side,.28),s.add(1.02*side,-.45),s.add(.12*side,-.5),s.add(.02*side,.3)],c,0,.84)
      p.line([s.add(-.2*side,.98),s.add(.02*side,.3),s.add(.12*side,-.5)],'innerStroke',9)
      p.line([s.add(-.66*side,.4),s.add(-.5*side,.02),s.add(-.58*side,-.3)],'innerStroke',7)
    }else if(s.kind===1){
      const c=needles[s.tone%4]
      p.poly(s.points,c,12)
      p.poly([s.add(0,1.02),s.add(.2,.86),s.add(.5,.65),s.add(.34,.6),s.add(.74,.34),s.add(.48,.3),s.add(.92,.05),s.add(.4,-.02),s.add(.1,.3)],c,0,.86)
      p.line([s.add(-.62,.33),s.add(-.3,.25),s.add(-.02,.3)],'#2f6b52',9)
      p.line([s.add(-.4,.63),s.add(-.16,.57),s.add(.04,.61)],'#2f6b52',9)
    }else{
      const c=(fall?autumn:leaves)[s.tone%4]
      p.poly(s.points,c,12)
      const lean=(s.rnd()-.5)*.16
      p.poly([s.add(-.78,.08),s.add(-.7,.42),s.add(-.42,.72),s.add(-.06,.84),s.add(.28,.74),s.add(.36,.52),s.add(.08,.5+lean),s.add(-.12,.3),s.add(-.36,.34+lean),s.add(-.5,.06)],c,0,1.12)
      const line=fall?'#8a4f2c':'#3f8258'
      p.line([s.add(-.1+lean,-.12),s.add(.06+lean,-.22),s.add(.2+lean,-.1),s.add(.36+lean,-.2)],line,10)
      if(s.seed%3)p.line([s.add(.3,.3+lean),s.add(.44,.2+lean),s.add(.58,.28+lean)],line,9)
    }
  }
  // What of these outlines no other tree of the mountain and none of its ground is behind.
  const others=near.map(shape),polygons=[...ground.map(([l,t,r,b])=>[[l,t,0],[r,t,0],[r,b,0],[l,b,0]]),...faces.map(f=>f.points),...all.map(s=>s.points),...others.map(s=>s.points)].map(points=>{
    const ring=points.map(flat),x=ring.map(q=>q[0]),y=ring.map(q=>q[1])
    return {points,ring,box:[Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)]}
  })
  const hidden=([x,y],own)=>polygons.some(({points,ring,box})=>{
    if(points===own||x<box[0]||x>box[2]||y<box[1]||y>box[3])return false
    let inside=false
    for(let i=0,j=ring.length-1;i<ring.length;j=i++)
      if(ring[i][1]>y!==ring[j][1]>y&&x<(ring[j][0]-ring[i][0])*(y-ring[i][1])/(ring[j][1]-ring[i][1])+ring[i][0])inside=!inside
    return inside
  })
  for(const {points} of all){
    let run=null
    for(let i=0;i<points.length;i++){
      const a=points[i],b=points[(i+1)%points.length],[u,v]=[flat(a),flat(b)]
      if(hidden([(u[0]+v[0])/2,(u[1]+v[1])/2],points)){if(run)p.line(run,'outerStroke',34);run=null;continue}
      if(!run)run=[a]
      run.push(b)
    }
    if(run)p.line(run,'outerStroke',34)
  }
}
module.exports={'landscape.mountain':mountain}
