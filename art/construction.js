// Site elevations face +Y. The gateway and the fence share a centreline.
'use strict'
const blue='#236786',teal='#288d90',steel='#647d8d',cream='#f5f5e9',amber='#ffb639'

function fence(p){
  p.box(-1200,-42,72,2400,84,2260,'#e5eceb',12)
  for(const x of [-600,0,600]){
    p.line([[x,42*p.sy,92],[x,42*p.sy,2320]],'innerStroke',12)
    p.line([[x+26,42*p.sy,92],[x+26,42*p.sy,2320]],cream,15)
  }
  if(p.sy>0){
    p.poly([[-1200,45,100],[-1200,45,535],[1200,45,535],[1200,45,100]],blue,0)
    p.poly([[-1200,46,340],[-370,46,340],[350,46,670],[1200,46,670],
      [1200,46,770],[350,46,770],[-370,46,440],[-1200,46,440]],teal,10)
    for(const x of [-925,675])p.box(x,46,1040,250,10,80,amber,4)
  }else{
    for(const z of [400,1830])p.box(-1200,-105,z,2400,63,94,'metalFill',9)
    p.line([[-1125,-106,400],[1125,-106,1830]],steel,44)
  }
  for(const x of [-1200,1120])p.box(x,-120,0,80,225,2380,'metalFill',10)
  p.box(-1200,-120,0,2400,240,108,'curbFill',12)
  p.box(-1200,-120,2328,2400,240,72,blue,12)
}

function gate(p){
  for(const s of [-p.sx,p.sx]){
    const x=3300*s,y=400*p.sy
    p.box(x-300,-400,0,600,800,4800,'metalFill',18)
    p.box(x-300,-400,0,600,800,1270,'#283e4a',13)
    for(const z of [0,400,800])p.poly([[x-292,y,z],[x+292,y,z+215],
      [x+292,y,z+420],[x-292,y,z+205]],amber,9)
    p.box(x-300,-400,1310,600,800,125,blue,9)
    if(p.sy>0){
      p.box(x-230,400,1590,460,60,1280,blue,10)
      Array.from(s>0?'서행':'공사중').forEach((letter,i)=>p.text(x,462,2620-i*390,letter,307,cream))
    }
  }
  p.box(-3600,-400,4800,7200,800,710,blue,22)
  p.box(-3600,-400,5510,7200,800,70,'metalFill',12)
  const y=401*p.sy
  if(p.sy>0){
    p.text(0,y,5155,'공사 차량 출입구',436,cream)
    for(const s of [-1,1]){
      const x=s*2700
      p.poly([[x-270,y,4890],[x+270,y,4890],[x+270,y,5420],[x-270,y,5420]],cream,7)
      p.poly([[-62,-196],[62,-196],[62,-62],[196,-62],[196,62],[62,62],[62,196],
        [-62,196],[-62,62],[-196,62],[-196,-62],[-62,-62]].map(([u,z])=>[x+u,y,5155+z]),'#179363',8)
    }
  }else p.text(0,y,5155,'보행자 주의',436,cream)
  for(const x of [-3300,3300])p.cyl(x,0,5580,98,120,amber,8)
}

// Render each storey from the far columns forward, then wrap the two
// visible elevations with independent scaffolds and translucent mesh.
function frame(p){
  const concrete='#c5c9c5',shadow='#75818b',wood='#bc855a'
  const posts=[]
  for(const x of [-6300,-2100,2100,6300])for(const y of [-3900,0,3900])
    posts.push({x,y})
  posts.push({x:0,y:0,core:true})
  posts.sort((a,b)=>(a.x-b.x)*p.sx+(a.y-b.y)*p.sy)
  const slab=z=>p.box(-6700,-4300,z,13400,8600,300,'roofFill',28)
  slab(0)
  for(let floor=0;floor<3;floor++){
    const z=300+floor*3100
    for(const {x,y,core} of posts){
      if(core){
        p.box(-1520,-1340,z,3040,2680,2800,'buildingFill',22)
        p.box(-680,1340*p.sy-8,z,1360,16,2150,shadow,13)
      }else p.box(x-230,y-230,z,460,460,2800,concrete,18)
    }
    slab(z+2800)
  }
  const top=9600
  for(const {x,y,core} of posts){
    if(core){
      for(const [a,b] of [[-3350,540],[1890,-2110]]){
        for(let i=0;i<3;i++)p.box(a,b+260*i,top,2300,220,230,wood,14)
        for(const dx of [390,1910])p.box(a+dx,b,top+230,80,740,28,steel,5)
      }
      continue
    }
    for(const dx of [-150,150])p.line([[x+dx,y,top],[x+dx,y,10900]],'#a25c3e',37)
    for(const z of [10020,10580])p.line([[x-150,y,z],[x+150,y,z]],'#a25c3e',25)
  }
  for(const front of [true,false]){
    const at=front?(u,z)=>[u,p.sy*4740,z]:(u,z)=>[p.sx*7140,u,z]
    const bays=front?6:4,start=-1200*bays
    for(let i=0;i<bays;i++){
      const a=start+i*2400,b=a+2400
      if(i%2)for(const z of [3400,6500])
        p.line([at(a,z),at(b,z+3100)],steel,48)
      if(i>0)p.poly([at(a,3400),at(b,3400),at(b,10400),at(a,10400)],'glassFill',10,1,.54)
    }
    for(let i=0;i<=bays;i++){
      const u=start+i*2400
      p.line([at(u,0),at(u,10700)],steel,62)
    }
    for(const z of [3400,4950,6500,8050,9600,10100,10600])
      p.line([at(start,z),at(-start,z)],z>9600?amber:steel,54)
    if(front&&p.sy>0){
      p.poly([at(-2600,6980),at(2600,6980),at(2600,7780),at(-2600,7780)],cream,19)
      p.text(0,4741,7380,'안 전 제 일',570,teal)
    }
  }
}

module.exports={
  'street_furniture.construction_fence':fence,
  'street_furniture.construction_gate':gate,
  'building.construction':frame
}
