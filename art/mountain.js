// A wooded hill. app/mountains.js works out where its trees and rocks are, this
// only draws them, the far ones first. Everything turns towards the viewer, so a
// tree is made of flat shapes: tufts of leaves on a trunk, the layers of a fir, or
// the pads of a red pine. The outer line runs around all of a mountain and not
// around each piece of it.
'use strict'
const tau=Math.PI*2
const leaves=['#6cb681','#62ab77','#7dbe80','#58a06f'],autumn=['#e9a83f','#dd8240','#cf6444','#9ab566'],needles=['#4c9474','#43896b','#569d78','#3f8066']
const grass='#8cc487',grassAutumn='#b9b471',meadow='#a9cf86',meadowAutumn='#c9c480',stone=['#c9cdc6','#b9beb9','#d6d8d0','#c0c4c1']
const bark='#8d644c',redBark='#b8694a'
// Tufts of a round crown, the far ones first: [right, up, half width, half height, light] in crown radii.
const tufts=[[0,.02,.9,.76,.84],[-.56,-.2,.52,.42,.93],[.55,-.26,.53,.42,.89],[.1,.47,.62,.46,1.05],[-.12,-.02,.6,.43,1]]
const shrub=[[.42,.3,.56,.4,.9],[-.4,.34,.6,.46,.97],[.05,.6,.6,.42,1.05]]
const pads=[[.02,1.84,.74,.44,.84],[.56,1.5,.58,.34,.9],[-.6,1.62,.62,.36,.95],[.42,1.98,.62,.36,.99],[-.24,2.2,.62,.37,1.04],[.14,2.52,.46,.32,1.09]]
const layers=[[.1,1,.98,.9],[.72,1.55,.8,.95],[1.28,2.08,.6,1.01],[1.78,2.64,.4,1.07]]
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
  const {plate,hill,land=[],trees,near,ground,rim}=globalThis.AtlasMountains.look(p.joined,p.size)
  const flat=([x,y,z=0])=>[(x*p.dy-y*p.dx)*.866,(x*p.dx+y*p.dy)*.5*p.groundScale-z*p.lift]
  // A step across the picture, to the right and up.
  const push=(q,right,up)=>[q[0]+p.dy*right/1.732,q[1]-p.dx*right/1.732,q[2]+up/p.lift]
  const depth=q=>q[0]*p.dx+q[1]*p.dy
  // The outlines a tree or rock is made of, seen from here.
  function shape([x,y,h,r,kind,tone,seed]){
    const rnd=chance(seed*17+tone),q=[x,y,h],side=rnd()<.5?-1:1,add=(u,v)=>push(q,u*r,v*r),parts=[]
    // Leafy bows around a tuft, flat below when it is a pad.
    const tuft=([u,v,w,t,light],bows,pad)=>{
      const turn=rnd()*tau,a=u*side+(rnd()-.5)*.12,b=v+(rnd()-.5)*.1,points=[],at=(i,j)=>add(a+i*w,b+j*t),steps=[.86,.99,.95]
      for(let k=0;k<bows*3;k++){
        const n=tau*k/(bows*3),s=Math.sin(n),e=steps[k%3]*(1+.05*Math.sin(3*n+turn))
        points.push(at(Math.cos(n)*e,s*e*(pad&&s<0?.55:1)))
      }
      parts.push({points,at,light,bows,pad})
    }
    if(kind===2){
      // A block of granite with a flat shoulder.
      const a=rnd()*.22,b=rnd()*.2,at=(u,v)=>add(u*side,v)
      parts.push({at,light:1,points:[[-1,-.3],[-1.04,.2],[-.72,.66+b],[-.2,1.02+a],[.28,.94+a],[.6,.54+b],[1,.32],[1.05,-.3]].map(([u,v])=>at(u,v))})
    }else if(kind===1&&seed%5<3&&r>1100){
      for(const row of pads)tuft(row,8,true)
    }else if(kind===1){
      // Layers of drooping boughs, the lowest first.
      for(const [low,top,wide,light] of layers){
        const points=[add(0,top),add(wide*.5,(low+top)/2+.02),add(wide,low+.03)],n=7
        for(let k=1;k<n*2;k++)points.push(add(wide*(1-k/n),low+(k%2?.02:-.1)-.07*Math.cos((k/n-1)*Math.PI/2)))
        points.push(add(-wide,low+.03),add(-wide*.5,(low+top)/2+.02))
        parts.push({points,low,top,wide,light})
      }
    }else if(r<1150)for(const row of shrub)tuft(row,8)
    else for(const row of tufts)tuft([row[0],row[1]+1.42,...row.slice(2)],row===tufts[0]?11:9)
    // The trunk as an outline as well: [right, up, half width] from the ground up.
    const bend=side*.12,stem=kind===2?null:parts[0].pad?kind===1&&[[0,-.04,.13],[bend,.6,.105],[-bend*.3,1.3,.085],[bend*.8,2.1,.05]]:
      kind===1?[[0,-.06,.09],[0,.3,.08]]:parts.length>3&&[[0,-.05,.155],[0,.3,.09],[0,1,.07]]
    const wood=stem&&[...stem.map(([u,v,w])=>add(u-w,v)),...stem.slice().reverse().map(([u,v,w])=>add(u+w,v))]
    const dim=stem&&[...stem.map(([u,v,w])=>add(u+w*.15,v)),...wood.slice(stem.length)]
    return {q,r,kind,tone,seed,add,side,parts,rnd,wood,dim,bend}
  }
  const outline=points=>{
    const ring=points.map(flat),x=ring.map(q=>q[0]),y=ring.map(q=>q[1])
    return {points,ring,box:[Math.min(...x),Math.min(...y),Math.max(...x),Math.max(...y)]}
  }
  const meet=(a,b)=>a[0]<=b[2]&&b[0]<=a[2]&&a[1]<=b[3]&&b[1]<=a[3]
  const all=trees.map(shape).sort((a,b)=>depth(a.q)-depth(b.q))
  // Meadow at the foot, with the outer line where the mountain ends.
  const [l,t,r,b]=plate,fallen=trees.some(q=>q[5]>3)
  p.poly([[l,t,0],[r,t,0],[r,b,0],[l,b,0]],fallen?meadowAutumn:meadow,0)
  for(const line of rim)p.line(line.map(q=>[...q,0]),'outerStroke',34)
  // The hill itself, in flat faces that catch the light differently.
  const n=Math.round(Math.sqrt(hill.length))-1,at=(i,j)=>[l+(r-l)*i/n,t+(b-t)*j/n,hill[j*(n+1)+i]],faces=[]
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
      faces.push({points:[u,v,w],far:depth(u)+depth(v)+depth(w),light:side<-.2?1.03:side>.2?.91:.97})
    }
  }
  faces.sort((a,b)=>a.far-b.far)
  for(const f of faces)p.poly(f.points,fallen?grassAutumn:grass,0,f.light)
  // How high the ground is, on this piece and beside it.
  const [u,v]=[(r-l)/2,(b-t)/2],slope=(i,j,[a,c,d,e])=>(a*(1-i)+c*i)*(1-j)+(e*(1-i)+d*i)*j
  const top=(x,y)=>{
    const i=(x-l)/(r-l)*n,j=(y-t)/(b-t)*n,k=Math.min(n-1,Math.floor(i)),m=Math.min(n-1,Math.floor(j))
    if(i>=0&&i<=n&&j>=0&&j<=n)return slope(i-k,j-m,[at(k,m),at(k+1,m),at(k+1,m+1),at(k,m+1)].map(q=>q[2]))
    const c=(x-l)/u-1,d=(y-t)/v-1,cell=land.find(q=>c>=q[0]&&c<=q[0]+1&&d>=q[1]&&d<=q[1]+1)
    return cell?slope(c-cell[0],d-cell[1],cell.slice(2)):0
  }
  // Shade below every tree, then grass and fallen leaves between them.
  for(const {kind,seed,tone,side,q,r} of all){
    const wide=kind===1?.6:.74,edge=ground.find(b=>q[0]>=b[0]&&q[0]<=b[2]&&q[1]>=b[1]&&q[1]<=b[3])||plate
    p.poly(Array.from({length:14},(_,k)=>[0,1].map(i=>Math.max(edge[i]+150,Math.min(edge[i+2]-150,q[i]+wide*r*[Math.cos,Math.sin][i](k*tau/14))))).map(([x,y])=>[x,y,top(x,y)]),fallen?grassAutumn:grass,0,.8)
    // A place beside the tree on the ground, or none past the edge of the mountain.
    const beside=(right,down)=>{
      const [x,y]=[q[0]+(p.dy*right/1.732+p.dx*down/p.groundScale)*r,q[1]+(p.dy*down/p.groundScale-p.dx*right/1.732)*r]
      return x>edge[0]+250&&x<edge[2]-250&&y>edge[1]+250&&y<edge[3]-250?[x,y,top(x,y)]:null
    }
    const tuft=kind!==2&&seed%2&&beside(side*(1.12+seed%7*.03),0)
    if(tuft)p.line([[-190,20],[-110,-150],[0,130],[80,-150],[210,40]].map(([u,v])=>push(tuft,u,v)),fallen?'#8d8a4c':'#5c9a68',11)
    if(tone>3&&kind===0)for(const k of [-1,1]){
      const leaf=beside(k*(.55+seed%5*.09),.3)
      if(leaf)p.poly([[-120,0],[0,80],[130,20],[0,-85]].map(([u,v])=>push(leaf,u,v)),autumn[(tone+k+4)%4],0)
    }
  }
  for(const s of all){
    const {add,parts,rnd,wood,dim,bend}=s,fall=s.tone>3
    if(s.kind===2){
      const c=stone[s.tone%4],[{points,at}]=parts
      p.poly(points,c,12)
      p.poly([at(-.2,1.02),at(.28,.95),at(.6,.54),at(1,.32),at(1.03,-.28),at(.12,-.32),at(.02,.36)],c,0,.82)
      p.poly([at(-1,-.26),at(-1,.2),at(-.7,.63),at(-.44,.3),at(-.52,-.28)],c,0,.93)
      p.line([at(-.2,1),at(.02,.36),at(.12,-.3)],'innerStroke',9)
      p.line([at(-.66,.44),at(-.5,.1),at(-.56,-.22)],'innerStroke',7)
      p.line([at(.3,.62),at(.46,.38),at(.44,.12)],'innerStroke',7)
      continue
    }
    // A bough to every tuft or pad, then the trunk with its darker side.
    if(s.kind===1&&parts[0].pad)for(const {at} of parts.slice(1))p.line([add(bend*.3,1.02),add(bend*.2,1.3),at(0,-.2)],redBark,.075*s.r)
    else if(s.kind===0&&wood)for(const k of [-1,1])p.line([add(0,.42),add(k*.2,.78),add(k*.46,1.12)],bark,.09*s.r)
    if(wood){
      const c=s.kind===1&&parts[0].pad?redBark:bark
      p.poly(wood,c,10)
      p.poly(dim,c,0,.81)
    }
    const c=(s.kind===1?needles:fall?autumn:leaves)[s.tone%4],line=s.kind===1?'#2f6b52':fall?'#9c5a30':'#3f8258'
    for(const [i,{points,at,light,bows,pad,low,top,wide}] of parts.entries()){
      p.poly(points,c,10,light*.93)
      if(low!==undefined){
        // The side away from the light, and a bough or two.
        p.poly([add(0,top),add(wide*.5,(low+top)/2+.02),add(wide,low+.03),add(wide*.72,low-.1),add(wide*.4,low-.02),add(wide*.16,low-.16),add(wide*.1,(low+top)/2)],c,0,light*.78)
        p.poly([add(-.02,top-.05),add(-wide*.46,(low+top)/2),add(-wide*.86,low+.06),add(-wide*.5,low+.14),add(-wide*.3,(low+top)/2-.02),add(-wide*.12,(low+top)/2+.06)],c,0,light*1.08)
        if(i<3)p.line([add(-wide*.5,low+.06),add(-wide*.34,low+.14),add(-wide*.2,low+.05),add(-wide*.05,low+.13)],line,8)
        continue
      }
      // Light on the upper left of a tuft, with an edge of leaves of its own.
      const m=bows*3,rim=Array.from({length:Math.floor(m*.46)},(_,k)=>points[Math.floor(m*.1)+k]),k=pad?.1:0
      p.poly([...rim,at(-.72,.1+k),at(-.5,.24+k),at(-.3,.08+k),at(-.06,.28+k),at(.18,.14+k),at(.4,.34+k)],c,0,light*1.1)
      if(i&&!pad)p.line([at(-.2,-.36),at(-.06,-.5),at(.1,-.34),at(.26,-.46),at(.42,-.28)],line,8)
      if(i>1&&rnd()<.6)p.line([at(-.44,.5),at(-.3,.38),at(-.14,.54)],fall?'#f7d79a':s.kind===1?'#8cc7a0':'#c4e29e',9)
    }
  }
  // What of these outlines nothing else of the mountain and none of its ground is behind.
  const lines=s=>[...s.wood?[s.wood]:[],...s.parts.map(c=>c.points)].map(outline)
  const own=all.flatMap(lines)
  if(!own.length)return
  const seen=[0,1,2,3].map(i=>Math[i<2?'min':'max'](...own.map(o=>o.box[i])))
  const others=near.filter(([x,y,h,r])=>{const [u,v]=flat([x,y,h]);return meet([u-1.3*r,v-3*r,u+1.3*r,v+.5*r],seen)}).flatMap(q=>lines(shape(q)))
  const slopes=land.flatMap(([i,j,a,c,d,e])=>{
    const k=[[l+(i+1)*u,t+(j+1)*v,a],[l+(i+2)*u,t+(j+1)*v,c],[l+(i+2)*u,t+(j+2)*v,d],[l+(i+1)*u,t+(j+2)*v,e]]
    return [[k[0],k[1],k[2]],[k[0],k[2],k[3]]].map(outline)
  })
  const polygons=[...ground.map(([l,t,r,b])=>outline([[l,t,0],[r,t,0],[r,b,0],[l,b,0]])),...faces.map(f=>outline(f.points)),...slopes,...own,...others].filter(q=>meet(q.box,seen))
  const within=([x,y],{ring,box})=>{
    if(x<box[0]||x>box[2]||y<box[1]||y>box[3])return false
    let inside=false
    for(let i=0,j=ring.length-1;i<ring.length;j=i++)
      if(ring[i][1]>y!==ring[j][1]>y&&x<(ring[j][0]-ring[i][0])*(y-ring[i][1])/(ring[j][1]-ring[i][1])+ring[i][0])inside=!inside
    return inside
  }
  for(const o of own){
    const over=polygons.filter(q=>q!==o&&meet(q.box,o.box)),count=o.points.length
    let run=null
    const end=()=>{if(run)p.line(run,'outerStroke',34);run=null}
    for(let i=0;i<count;i++){
      // In short steps, so that a line ends where the next tree begins.
      const j=(i+1)%count,[a,b,u,v]=[o.points[i],o.points[j],o.ring[i],o.ring[j]],steps=Math.max(1,Math.ceil(Math.hypot(u[0]-v[0],u[1]-v[1])/130))
      const on=k=>a.map((c,j)=>c+(b[j]-c)*k/steps)
      for(let k=0;k<steps;k++){
        const mid=u.map((c,j)=>c+(v[j]-c)*(k+.5)/steps)
        if(over.some(q=>within(mid,q))){end();continue}
        // One line for a straight side, not one for each step.
        if(run&&k&&run.straight)run.pop()
        if(!run)run=[on(k)]
        run.push(on(k+1))
        run.straight=true
      }
      if(run)run.straight=false
    }
    end()
  }
}
module.exports={'landscape.mountain':mountain}
