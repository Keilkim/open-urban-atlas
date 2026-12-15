'use strict'

const tau=2*Math.PI
const sample=(count,point)=>Array.from({length:count+1},(_,i)=>point(i/count))
const band=(a,b)=>[...a,...b.slice().reverse()]
const steel='#465d62', silver='#afc4c1', enamel='#35625d'

function shade(p){
  const x=-2350
  p.layer?.('post')
  p.box(x-200,-200,0,400,400,68,steel,13)
  for(const u of [-143,143])for(const v of [-143,143]){
    p.poly(p.ring(x+u,v,72,24,6),silver,7)
  }
  p.cyl(x,0,68,134,115,steel,11)
  p.cyl(x,0,183,103,58,silver,8)
  p.cyl(x,0,241,80,729,steel,13)
  p.cyl(x,0,970,94,190,'#698486',10)
  p.cyl(x,0,1160,96,44,'#83cfad',6)
  const pivot=2490
  p.cyl(x,0,1204,80,pivot-1304,steel,13)
  p.cyl(x,0,pivot-100,101,100,'#718b8c',11)
  // Folding winding handle on the street side of the mast.
  if(p.sy>0){
    p.box(x-60,64,1000,120,105,115,steel,10)
    p.poly([[x-32,170,1065],[x+29,170,1074],[x+110,170,877],[x+49,170,867]],silver,9)
    p.box(x+48,158,840,68,133,69,steel,10)
  }

  p.layer?.('canopy')
  // The sides are long enough to read from the pavement. Give each edge a
  // slight rise between the tips and pull it in toward the centre of the roof.
  const ribs=8, step=tau/ribs
  function panel(i,r,z,bow){
    const a=i*step, u=Math.cos(a),v=Math.sin(a)
    return sample(10,t=>{
      const b=4*t*(1-t),d=r*Math.cos(step/2)-b*bow,s=r*(2*t-1)*Math.sin(step/2)
      return [u*d-v*s,v*d+u*s,z+b*bow]
    })
  }
  const hem=i=>panel(i,2250,2550,84)
  const lower=(pts,h)=>pts.map(([x,y,z])=>[x,y,z-h])
  for(let i=0;i<ribs;i++){
    const a=i*step
    if(Math.cos(a)*p.sx+Math.sin(a)*p.sy<.01)continue
    const top=hem(i)
    p.poly(band(top,lower(top,200)),'#21957e',14)
    p.poly(band(lower(top,157),lower(top,180)),'#e5ffe8',0)
    if(i===2||i===6)p.text(0,2000*p.sy,2546,'서리풀원두막',114,'#ffffff')
  }
  const mint=['#56c7a6','#63d4b1','#76dcb9','#5bceab','#48bda0','#43b79c','#50c6a4','#68d5b3']
  for(let i=0;i<ribs;i++){
    const edge=hem(i),ridge=panel(i,990,2900,20)
    p.poly([[0,0,3120],ridge[0],...edge,ridge.at(-1)],mint[i],12)
    p.poly(band(panel(i,1950,2633.33,64),edge),mint[i],0,.94)
    p.line([[0,0,3120],ridge[0],edge[0]],'#277e72',13)
  }
  // A raised vent and ferrule gather the ribs at the crown.
  for(let i=0;i<ribs;i++){
    const edge=panel(i,447,3065,12)
    p.poly([[0,0,3180],...edge],mint[i],8)
  }
  p.cyl(0,0,3140,116,86,steel,10)
  // A tangent-continuous arch over the fabric. Offset along each section's
  // normal to keep the section thickness constant all the way to the hub.
  function arm(offset){
    return sample(32,t=>{
      const a=Math.PI*t, h=3590-(t<.5?pivot:3220), s=Math.sin(a), c=Math.cos(a)
      const k=offset/Math.hypot(1175*s,h*c)
      return [-1175*(1+c)-k*h*c,0,3590-h*(1-s)+k*1175*s]
    })
  }
  p.poly(band(arm(60),arm(-60)),steel,15)
  p.poly(band(arm(33),arm(8)),'#8ba9a8',0)
}

function treeGuard(p){
  const radius=560, eye=Math.atan2(p.sy,p.sx)
  // Each rail is an open annulus. Separate the inner wall on the far side
  // from the outer one on the near side so a planted trunk can sit between.
  for(const side of [-1,1]){
    p.layer?.(side<0?'rear':'front')
    function rail(z,h,w){
      const arc=(r,z)=>sample(20,t=>{
        const a=eye+(t-.5)*Math.PI
        return [side*r*Math.cos(a),side*r*Math.sin(a),z]
      })
      const r=radius+side*w/2
      p.poly(band(arc(r,z),arc(r,z+h)),enamel,8,side<0 ? .82 : 1)
      p.poly(band(arc(r,z+h),arc(radius-side*w/2,z+h)),'#79a09a',7)
    }
    const bars=[]
    for(let i=0;i<12;i++){
      // A quarter-pitch offset keeps the back bars visible in isometric views.
      const a=(i+.25)*tau/12,x=radius*Math.cos(a),y=radius*Math.sin(a)
      const depth=p.sx*x+p.sy*y
      if(side*depth>0)bars.push({x,y,depth,foot:i%3===0})
    }
    for(const {x,y,foot} of bars.sort((a,b)=>a.depth-b.depth)){
      if(foot){
        p.cyl(x,y,0,90,35,steel,8)
        for(const d of [-71,71])p.poly(p.ring(x+d*y/radius,y-d*x/radius,36,11,6),silver,4)
        p.cyl(x,y,35,54,68,enamel,6)
      }
      p.cyl(x,y,foot?103:157,foot?29:19,foot?843:789,enamel,7)
    }
    rail(123,66,60)
    rail(780,36,46)
    rail(930,70,76)
  }
}

module.exports={'street_furniture.shade':shade,'landscape.tree_guard':treeGuard}
