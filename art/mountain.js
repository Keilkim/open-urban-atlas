// A wooded hill with granite at its top. app/mountains.js works out the ground, the
// trees and the rocks, this only draws them, the far ones first. Everything turns
// towards the viewer, so a tree is made of flat shapes: a cloud of leaves on a trunk,
// the layers of a fir, or the pads of a red pine. Its form shows by light and shade,
// which app/inks.js keeps as greys in the drawing in lines: a colour that is new here
// has to be added there. The outer line runs around all of a mountain and not around
// each piece of it.
'use strict'
const tau=Math.PI*2,LINE=17,GAP=600
const leaves=['#6cb681','#62ab77','#7dbe80','#58a06f'],autumn=['#e9a83f','#dd8240','#cf6444','#9ab566'],needles=['#4c9474','#43896b','#569d78','#3f8066']
const grass='#79b47c',grassAutumn='#a89f62',meadow='#a9cf86',meadowAutumn='#c9c480',stone=['#d3d6cf','#c9cdc6','#dcded7','#cdd1ca']
const granite='#d5d8d1',step=f=>Math.round(Math.max(.7,Math.min(1.1,f))*20)/20
const bark='#8d644c',redBark='#b8694a'
// The pads of a red pine, the far ones first: [right, up, half width, half height] in crown radii.
const pads=[[.5,1.28,.6,.34],[-.55,1.5,.62,.36],[.34,1.86,.6,.36],[-.12,2.2,.5,.34]]
const layers=[[.32,1.34,.92],[.98,1.98,.7],[1.62,2.7,.46]]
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
  const {plate,hill,rock=[],off=[],land=[],trees,near,ground,rim}=globalThis.AtlasMountains.look(p.joined,p.size)
  const flat=([x,y,z=0])=>[(x*p.dy-y*p.dx)*.866,(x*p.dx+y*p.dy)*.5*p.groundScale-z*p.lift]
  // A step across the picture, to the right and up.
  const push=(q,right,up)=>[q[0]+p.dy*right/1.732,q[1]-p.dx*right/1.732,q[2]+up/p.lift]
  const depth=q=>q[0]*p.dx+q[1]*p.dy
  // A cloud of leaves: how far it reaches to every side, as the edge of a few circles.
  const cloud=(rnd,lobes,core)=>{
    const turn=rnd()*tau,round=[[0,0,core],...Array.from({length:lobes},(_,k)=>{
      const n=turn+tau*(k+(rnd()-.5)*.3)/lobes,d=.56+rnd()*.1
      return [Math.cos(n)*d,Math.sin(n)*d,.35+rnd()*.09]
    })]
    return n=>{
      const [c,s]=[Math.cos(n),Math.sin(n)]
      return round.reduce((far,[x,y,r])=>{const b=x*c+y*s,q=b*b-x*x-y*y+r*r;return q<0?far:Math.max(far,b+Math.sqrt(q))},0)
    }
  }
  // The outlines a tree or rock is made of, seen from here.
  function shape([x,y,h,r,kind,tone,seed]){
    const rnd=chance(seed*17+tone),q=[x,y,h],side=rnd()<.5?-1:1,add=(u,v)=>push(q,u*r,v*r),parts=[]
    const tuft=(a,b,w,t,lobes,count,core=.7)=>{
      const reach=cloud(rnd,lobes,core),at=(i,j)=>add(a+i*w,b+j*t),on=(n,k=1,i=0,j=0)=>{const e=reach(n)*k;return at(Math.cos(n)*e+i,Math.sin(n)*e+j)}
      parts.push({points:Array.from({length:count},(_,k)=>on(tau*k/count)),at,on,count})
    }
    if(kind===2){
      // A block of granite: a top that catches the light, a front and a dark side.
      const a=rnd()*.2,b=rnd()*.16,at=(u,v)=>add(u*side,v)
      parts.push({at,points:[[-1.05,-.2],[-.98,.34],[-.6,.72+b],[-.05,.98+a],[.5,.8+a],[.96,.4+b],[1.08,-.16],[.3,-.36]].map(([u,v])=>at(u,v)),
        top:[[-.98,.34],[-.6,.72+b],[-.05,.98+a],[.5,.8+a],[.22,.44],[-.42,.3]].map(([u,v])=>at(u,v)),
        dark:(side>0?[[.5,.8+a],[.96,.4+b],[1.08,-.16],[.3,-.36],[.22,.44]]:[[-1.05,-.2],[-.98,.34],[-.42,.3],[-.5,-.29]]).map(([u,v])=>at(u,v)),
        cracks:[[[-.42,.3],[-.5,-.29]],[[.22,.44],[.3,-.36]]].map(l=>l.map(([u,v])=>at(u,v)))})
    }else if(kind===1&&seed%5<2&&r>900){
      for(const [u,v,w,t] of pads)tuft(u*side,v,w,t,6,18,.72)
    }else if(kind===1){
      // Layers of drooping boughs, the lowest first.
      for(const [low,top,wide] of layers)
        parts.push({low,top,wide,points:[[0,top],[wide*.42,low+(top-low)*.46],[wide,low],[wide*.55,low-.13],[0,low-.19],[-wide*.55,low-.13],[-wide,low],[-wide*.42,low+(top-low)*.46]].map(([u,v])=>add(u,v))})
    }else if(r<900)tuft(0,.5,.98,.74,7,22)
    else tuft(0,1.3,1,.96+rnd()*.1,8,30)
    // The trunk as an outline as well: [right, up, half width] from the ground up.
    const bend=side*.14,pine=kind===1&&parts.length===pads.length
    const stem=kind===2||r<900&&kind===0?null:pine?[[0,-.05,.1],[bend,.7,.08],[-bend*.3,1.4,.065],[bend*.6,2.1,.04]]:[[0,-.06,.1],[0,.5,.08]]
    const wood=stem&&[...stem.map(([u,v,w])=>add(u-w,v)),...stem.slice().reverse().map(([u,v,w])=>add(u+w,v))]
    return {q,r,kind,tone,seed,add,side,parts,rnd,wood,pine}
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
  const n=Math.round(Math.sqrt(hill.length))-1,at=(i,j)=>{const [u,v]=off[j*(n+1)+i]||[0,0];return [l+(r-l)*i/n+u,t+(b-t)*j/n+v,hill[j*(n+1)+i]]},faces=[]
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
      const up=Math.abs(nz)/Math.hypot(nx,ny,nz),bare=!!rock[j*n+i]
      faces.push({points:[u,v,w],bare,far:depth(u)+depth(v)+depth(w),ends:[e,f,g].map(k=>[[i,j],[i+1,j],[i+1,j+1],[i,j+1]][k].join()),light:step(bare?.6+up*.44-side*.38:.9-side*.22)})
    }
  }
  faces.sort((a,b)=>a.far-b.far)
  for(const f of faces)p.poly(f.points,f.bare?granite:fallen?grassAutumn:grass,0,f.light)
  // How high the ground is, on this piece and beside it.
  const [u,v]=[(r-l)/2,(b-t)/2],slope=(i,j,[a,c,d,e])=>(a*(1-i)+c*i)*(1-j)+(e*(1-i)+d*i)*j
  const top=(x,y)=>{
    const i=(x-l)/(r-l)*n,j=(y-t)/(b-t)*n,k=Math.min(n-1,Math.floor(i)),m=Math.min(n-1,Math.floor(j))
    if(i>=0&&i<=n&&j>=0&&j<=n)return slope(i-k,j-m,[at(k,m),at(k+1,m),at(k+1,m+1),at(k,m+1)].map(q=>q[2]))
    const c=(x-l)/u-1,d=(y-t)/v-1,cell=land.find(q=>c>=q[0]&&c<=q[0]+1&&d>=q[1]&&d<=q[1]+1)
    return cell?slope(c-cell[0],d-cell[1],cell.slice(2)):0
  }
  // The open rock has a line where it breaks and where it ends, and a crack here and there.
  const beside=new Map()
  for(const f of faces)if(f.bare)f.ends.forEach((a,k)=>{
    const b=f.ends[(k+1)%3],key=[a,b].sort().join('|')
    beside.set(key,[...beside.get(key)||[],[f,k]])
  })
  for(const [[f,k],other] of beside.values()){
    const line=[f.points[k],f.points[(k+1)%3]]
    if(!other?faces.some(q=>q!==f&&q.ends.includes(f.ends[k])&&q.ends.includes(f.ends[(k+1)%3]))||f.ends[k].split(',').some((c,m)=>(+c===0||+c===n)&&f.ends[(k+1)%3].split(',')[m]===c)===false:Math.abs(f.light-other[0].light)>.09)p.line(line,'innerStroke',other?10:14)
  }
  for(const [k,f] of faces.entries())if(f.bare&&k%7===0){
    const [a,b]=f.points.slice().sort((q,r)=>r[2]-q[2]),low=f.points.reduce((q,r)=>r[2]<q[2]?r:q),at=(t,w)=>a.map((c,i)=>(c+(b[i]-c)*w)*(1-t)+low[i]*t)
    if(a[2]-low[2]>500)p.line([at(.08,.3),at(.45,.42),at(.8,.2)],'innerStroke',9)
  }
  // Which way the ground falls: trees on the side away from the light are darker.
  const away=([x,y])=>top(x-p.dy*700,y+p.dx*700)-top(x+p.dy*700,y-p.dx*700)
  const onRock=([x,y])=>!!rock[Math.min(n-1,Math.floor((y-t)/(b-t)*n))*n+Math.min(n-1,Math.floor((x-l)/(r-l)*n))]
  // Shade below every tree.
  for(const {kind,q,r} of all){
    const wide=kind===1?.66:.8,edge=ground.find(b=>q[0]>=b[0]&&q[0]<=b[2]&&q[1]>=b[1]&&q[1]<=b[3])||plate
    p.poly(Array.from({length:12},(_,k)=>[0,1].map(i=>Math.max(edge[i]+150,Math.min(edge[i+2]-150,q[i]+wide*r*[Math.cos,Math.sin][i](k*tau/12))))).map(([x,y])=>[x,y,top(x,y)]),onRock(q)?granite:fallen?grassAutumn:grass,0,.7)
  }
  for(const s of all){
    const {add,parts,rnd,wood,pine}=s,fall=s.tone>3
    if(s.kind===2){
      const c=stone[s.tone%4],[{points,top,dark,cracks}]=parts
      p.poly(points,c,LINE,.9)
      p.poly(top,c,0)
      p.poly(dark,c,0,.78)
      for(const l of cracks)p.line(l,'innerStroke',12)
      continue
    }
    if(wood)p.poly(wood,pine?redBark:bark,10)
    const c=(s.kind===1?needles:fall?autumn:leaves)[s.tone%4],fell=away(s.q),f=fell>700?.9:fell>150?.95:1,dim=step(f-.2)
    for(const {points,on,low,top,wide} of parts){
      p.poly(points,c,LINE,f)
      if(low!==undefined){
        // The side away from the light.
        p.poly([[0,top],[wide*.42,low+(top-low)*.46],[wide,low],[wide*.55,low-.13],[0,low-.19],[wide*.12,low+(top-low)*.4]].map(([u,v])=>add(u,v)),c,0,dim)
        continue
      }
      // Shade along the lower right, light at the upper left, a leafy bow or two between them.
      const arc=(from,to,n,k,i,j)=>Array.from({length:n+1},(_,m)=>on(from+(to-from)*m/n,k,i,j))
      p.poly([...arc(-2.5,.75,pine?7:12,1,0,0),...arc(.75,-2.5,pine?6:9,.74,-.13,.19)],c,0,dim)
      if(pine)continue
      p.poly([...arc(1.5,3.1,5,.88,0,0),...arc(3.1,1.5,4,.56,-.12,.12)],c,0,step(f+.1))
      // The bows of the shaded leaves, and a short one in the light.
      if(s.r>=900){
        const from=-2.2+rnd()*.5
        p.line(arc(from,from+1.25,7,.74,-.13,.19),'innerStroke',10)
        p.line(arc(1.75+rnd()*.3,2.65,4,.56,-.12,.12),'innerStroke',9)
      }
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
    // None around a gap so small that there are leaves on every side of it.
    const shut=line=>{
      const [x,y]=flat(line[line.length>>1])
      return Array.from({length:8},(_,k)=>[x+GAP*Math.cos(k*tau/8),y+GAP*Math.sin(k*tau/8)]).every(q=>polygons.some(c=>within(q,c)))
    }
    const end=()=>{if(run&&!shut(run))p.line(run,'outerStroke',34);run=null}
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
