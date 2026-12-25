'use strict'
// Seoul landmarks at full scale, in mm. The heights in landmark.json follow
// published figures. Plan widths are drawing proportions, not surveys.
//
// These bodies curve and taper, and the camera turns freely. Each face is
// culled by its own projection instead of the two fixed walls of a box.
const tau=Math.PI*2
const M=1000
const gold='#dca646',goldDark='#8f6420',timber='#a34a34',beam='#3f8073',tile='#66757d'
const plaster='#efe9da',gateway='#2c3a42',copper='#8fb8ab',titanium='#c9d3d9'

function kit(p){
  const X=(x,y)=>(x*p.dy-y*p.dx)*.8660254
  const Y=(x,y,z)=>(x*p.dx+y*p.dy)*.5*p.groundScale-z*p.lift
  // Rounded, so that walls at one depth keep their order whatever the last digit of
  // a cosine is. That digit differs between processors.
  const near=(x,y)=>Math.round((x*p.dx+y*p.dy)*100)/100
  const length=Math.hypot(p.dx,p.dy)
  // Positive when a face, listed counterclockwise from outside, looks at us.
  function visible(v){
    let sum=0
    for(let i=0,j=v.length-1;i<v.length;j=i++)
      sum+=X(...v[j])*Y(...v[i])-X(...v[i])*Y(...v[j])
    return sum>1
  }
  // Light falls from the left of the screen, as on the catalogue's boxes.
  // Steps of .02 keep the number of separate paints small.
  function light(a,b){
    const u=b[1]-a[1],v=a[0]-b[0],k=Math.hypot(u,v)*length||1
    return Math.round((.835-.13*(u*p.dy-v*p.dx)/k)*50)/50
  }
  const mix=(a,b,t)=>a.map((n,i)=>n+(b[i]-n)*t)
  // A patch of a four-sided face. u runs along the base and v up the wall.
  function patch([a,b,c,d],u0,u1,v0,v1){
    const at=(u,v)=>mix(mix(a,b,u),mix(d,c,u),v)
    return [at(u0,v0),at(u1,v0),at(u1,v1),at(u0,v1)]
  }
  // Join matching plan rings from the ground up. detail receives every wall
  // that is in view, after its own fill has been drawn.
  function loft(rings,color,{line=0,cap=color,detail,capLine=line}={}){
    const count=rings[0].length
    for(let k=1;k<rings.length;k++){
      const walls=[]
      for(let i=0;i<count;i++){
        const j=(i+1)%count,q=[rings[k-1][i],rings[k-1][j],rings[k][j],rings[k][i]]
        if(visible(q))walls.push({q,i,at:near((q[0][0]+q[1][0])/2,(q[0][1]+q[1][1])/2)})
      }
      walls.sort((a,b)=>a.at-b.at)
      for(const {q,i} of walls){
        const c=typeof color==='function'?color(k-1,i):color,f=light(q[0],q[1])
        p.poly(q,c,line,f)
        detail?.(q,k-1,i,f)
      }
    }
    if(cap)p.poly(rings.at(-1),cap,capLine)
  }
  const block=(x,y,w,d,z)=>[[x-w/2,y-d/2,z],[x+w/2,y-d/2,z],[x+w/2,y+d/2,z],[x-w/2,y+d/2,z]]
  const oval=(x,y,rx,ry,z,n=28,e=1)=>Array.from({length:n},(_,i)=>{
    const c=Math.cos((i+.5)*tau/n),s=Math.sin((i+.5)*tau/n)
    return [x+rx*Math.sign(c)*Math.abs(c)**e,y+ry*Math.sign(s)*Math.abs(s)**e,z]
  })
  const byDepth=(list,x=q=>q[0],y=q=>q[1])=>[...list].sort((a,b)=>near(x(a),y(a))-near(x(b),y(b)))
  return {visible,light,patch,loft,block,oval,near,byDepth,mix}
}

// Rows of glass on one wall, leaving the floor edges between them.
function rows(p,K,q,f,n,{color='windowFill',gap=.3,inset=.02,line=0}={}){
  for(let i=0;i<n;i++)p.poly(K.patch(q,inset,1-inset,(i+gap/2)/n,(i+1-gap/2)/n),color,line,f)
}

function lotte(p){
  const K=kit(p),line=430
  const half=z=>{
    const profile=[[0,35.5],[90,35],[180,33.5],[270,31],[350,27.8],[420,24],[470,20.4],[515,16.4],[555,12]]
    const i=Math.max(1,profile.findIndex(q=>q[0]>=z)),[a,x]=profile[i-1],[b,y]=profile[i]
    return (x+(y-x)*(z-a)/(b-a))*M
  }
  const ring=z=>K.oval(0,0,half(z),half(z),z*M,20,.56)
  const levels=[0,14,70,127,184,241,298,355,411,466]
  // The seam rises up the middle of the front and back walls.
  const seam=i=>i===4||i===14
  K.loft(levels.map(ring),(k,i)=>k===0?'roofFill':seam(i)?'metalFill':'glassFill',{cap:'roofFill',detail(q,k,i,f){
    if(!k)return
    if(!seam(i)){
      rows(p,K,q,f,4,{gap:.42,inset:0})
      if(i%5===2)p.poly(K.patch(q,.94,1,0,1),'metalFill',0,f)
    }
    p.poly(K.patch(q,0,1,.95,1),'roofFill',0,f)
  }})
  // Two shells close towards each other but leave the lantern open between them.
  const shell=(sign,z)=>{
    const r=half(z),gap=(1.5+Math.max(0,z-466)*.055)*M
    const arc=Array.from({length:9},(_,i)=>{
      const t=-Math.PI/2+i*Math.PI/8,c=Math.cos(t),s=Math.sin(t)
      return [gap+(r-gap)*Math.abs(c)**.56,r*Math.sign(s)*Math.abs(s)**.56,z*M]
    })
    return sign>0?arc:arc.map(([x,y,h])=>[-x,-y,h])
  }
  for(const sign of p.dx>=0?[-1,1]:[1,-1])
    K.loft([466,488,510,533,555].map(z=>shell(sign,z)),(k,i)=>i===8?'roofFill':'glassFill',{cap:'metalFill',capLine:line/2,detail(q,k,i,f){
      if(i===8)return
      const [a,b,c,d]=q
      // The steel diagonals of the lantern.
      p.poly(K.patch(q,.12,.88,.16,.84),'windowFill',0,f)
      p.line((i+k)%2?[a,c]:[b,d],'innerStroke',line*.8)
    }})
}

function namsan(p){
  const K=kit(p),line=170
  const round=(r,z)=>K.oval(0,0,r*M,r*M,z*M,28)
  // The plaza at the foot of the tower.
  K.loft([round(21,0),round(21,5.2)],'buildingFill',{cap:'sidewalkFill',capLine:line,detail:(q,k,i,f)=>p.poly(K.patch(q,.1,.9,.16,.8),'windowFill',0,f)})
  K.loft([round(16,5.2),round(16,10.4)],'buildingFill',{cap:'roofFill',capLine:line,detail:(q,k,i,f)=>p.poly(K.patch(q,.1,.9,.16,.8),'windowFill',0,f)})
  K.loft([round(8.4,10.4),round(7.2,15.5)],'roofFill',{capLine:line})
  K.loft([round(5.6,15.5),round(5.1,60),round(4.9,104)],'buildingFill',{cap:null,detail(q,k,i,f){
    if(i%7===3)p.poly(K.patch(q,.28,.72,0,1),'metalFill',0,f)
  }})
  // The observatory widens in decks above the shaft.
  K.loft([round(4.9,103),round(11.2,110.5)],'metalFill',{cap:null})
  const deck=(r,z,h,s=r)=>K.loft([round(r,z),round(s,z+h)],'windowFill',{cap:null,detail:(q,k,i,f)=>p.poly(K.patch(q,0,.1,0,1),'roofFill',0,f)})
  const slab=(r,z,h)=>K.loft([round(r,z),round(r,z+h)],'buildingFill',{capLine:line})
  slab(12.4,110.5,1.5);deck(11.6,112,3.4)
  slab(13.4,115.4,1.5);deck(12.6,116.9,3.4)
  slab(13.4,120.3,1.5);deck(11.8,121.8,3.4,11.2)
  slab(12,125.2,1.4);deck(8.8,126.6,3.2,8.4)
  slab(9.4,129.8,1.3)
  K.loft([round(6.4,131.1),round(5.2,135.7)],'metalFill',{cap:'roofFill',capLine:line})
  // 101 m of mast in narrowing sections with service rings.
  const mast=(r,z,top,color,s=r)=>K.loft([K.oval(0,0,r*M,r*M,z*M,12),K.oval(0,0,s*M,s*M,top*M,12)],color,{capLine:line/2})
  mast(3.1,135.7,150,'metalFill',2.8)
  mast(4.2,150,151.4,'roofFill')
  mast(2.6,151.4,168,'buildingFill')
  mast(3.6,168,169.2,'roofFill')
  mast(2,169.2,187,'#d9694a',1.8)
  mast(2.8,187,188,'roofFill')
  mast(1.5,188,204,plaster,1.3)
  mast(1.1,204,219,'#d9694a',.9)
  mast(.55,219,236.7,plaster,.3)
}

function sixtyThree(p){
  const K=kit(p),line=240
  // The long side narrows until the 39th floor, then rises straight.
  const width=z=>23.5+12.5*Math.max(0,1-z/158)**1.7
  const ring=z=>{
    const w=width(z)*M,a=w*.42,d=15.5*M,e=7.5*M
    return [[w,-e,z*M],[w,e,z*M],[a,d,z*M],[-a,d,z*M],[-w,e,z*M],[-w,-e,z*M],[-a,-d,z*M],[a,-d,z*M]]
  }
  K.loft([K.block(0,0,78*M,46*M,0),K.block(0,0,78*M,46*M,9*M)],'buildingFill',{line,cap:'roofFill',detail:(q,k,i,f)=>rows(p,K,q,f,2,{gap:.4})})
  const levels=[9,27,45,63,81,99,117,135,158,181,204,227,243]
  K.loft(levels.map(ring),gold,{cap:goldDark,capLine:line,detail(q,k,i,f){
    for(let j=0;j<5;j++)p.poly(K.patch(q,0,1,(j+.62)/5,(j+1)/5),goldDark,0,f)
    const n=i%2?3:4
    for(let j=0;j<n;j++)p.poly(K.patch(q,(j+.12)/n,(j+.34)/n,0,1),'#f3cf7c',0,f)
    p.poly(K.patch(q,0,.022,0,1),'#f8e2a6',0,f)
  }})
  K.loft([K.block(0,0,34*M,17*M,243*M),K.block(0,0,34*M,17*M,249*M)],goldDark,{line,cap:'roofFill'})
}

function trade(p){
  const K=kit(p),line=230
  K.loft([K.block(0,0,64*M,50*M,0),K.block(0,0,64*M,50*M,12*M)],'buildingFill',{line,cap:'roofFill',detail:(q,k,i,f)=>rows(p,K,q,f,2,{gap:.36})})
  // Mirrored slabs climb in opposite directions.
  const steps=[[12,96,0],[96,118,5.5],[118,140,11],[140,162,16.5],[162,184,22],[184,206,27.5],[206,228,33]]
  for(const s of p.dy>=0?[-1,1]:[1,-1])for(const [z,top,cut] of steps){
    const w=52-cut,x=s*cut/2
    K.loft([K.block(x*M,s*9.5*M,w*M,19*M,z*M),K.block(x*M,s*9.5*M,w*M,19*M,top*M)],'glassFill',{line,cap:'roofFill',detail(q,k,i,f){
      rows(p,K,q,f,Math.round((top-z)/7.4),{gap:.42,inset:0})
      const n=Math.max(2,Math.round((i%2?19:w)/6.5))
      for(let j=0;j<=n;j++)p.poly(K.patch(q,Math.max(0,j/n-.012),Math.min(1,j/n+.012),0,1),'metalFill',0,f)
    }})
  }
}

function jongno(p){
  const K=kit(p),line=170
  // A bowed glass front between three round cores.
  const plan=z=>{
    const arc=Array.from({length:13},(_,i)=>{
      const t=i*Math.PI/12
      return [28*M*Math.cos(t),(2+16*Math.sin(t))*M,z*M]
    })
    return [[-28*M,-15*M,z*M],[28*M,-15*M,z*M],...arc]
  }
  const cores=[[-23,-10.5],[23,-10.5],[0,12.5]].map(q=>q.map(n=>n*M))
  K.loft([plan(0),plan(9),plan(37),plan(65),plan(92)],k=>k?'glassFill':'roofFill',{cap:'roofFill',capLine:line,detail(q,k,i,f){
    if(!k)return p.poly(K.patch(q,.06,.94,.1,.86),'windowFill',0,f)
    rows(p,K,q,f,7,{gap:.4,inset:0})
    const n=i===0?9:i===1||i===14?4:1
    for(let j=0;j<n;j++)p.poly(K.patch(q,j/n,(j+.12)/n,0,1),'metalFill',0,f)
  }})
  for(const [x,y] of K.byDepth(cores))
    K.loft([K.oval(x,y,4.6*M,4.6*M,92*M,16),K.oval(x,y,4.6*M,4.6*M,123*M,16)],'buildingFill',{line:0,detail(q,k,i,f){
      if(i%4===1)p.poly(K.patch(q,.3,.7,.03,.97),'windowFill',0,f)
    }})
  // 64 × 40 m, 11.5 m deep, lifted clear of the roof below it.
  const cloud=(k,z)=>K.oval(0,0,32*M*k,20*M*k,z*M,36,.9)
  K.loft([cloud(.8,122.5),cloud(1,125)],'metalFill',{cap:null})
  K.loft([cloud(1,125),cloud(1,126.6)],'buildingFill',{capLine:line})
  K.loft([cloud(.93,126.6),cloud(.93,130.6)],'windowFill',{cap:null,detail:(q,k,i,f)=>p.poly(K.patch(q,0,.14,0,1),'metalFill',0,f)})
  K.loft([cloud(1,130.6),cloud(1,132)],'buildingFill',{cap:'roofFill',capLine:line})
  K.loft([cloud(.52,132),cloud(.5,134)],'metalFill',{cap:'roofFill',capLine:line})
}

function assembly(p){
  const K=kit(p),line=130
  const solid=(w,d,z,h,color,options)=>K.loft([K.block(0,0,w*M,d*M,z*M),K.block(0,0,w*M,d*M,(z+h)*M)],color,{line,...options})
  solid(122,81,0,2.4,'curbFill',{cap:'sidewalkFill'})
  solid(116,75,2.4,2.4,'curbFill',{cap:'sidewalkFill'})
  // 24 square columns: eight along each front and four more on each flank.
  const xs=Array.from({length:8},(_,i)=>-52.5+i*15),ys=[-19.8,-6.6,6.6,19.8]
  const columns=[...xs.flatMap(x=>[[x,-33],[x,33]]),...ys.flatMap(y=>[[-52.5,y],[52.5,y]])]
  const shaft=([x,y])=>K.loft([K.block(x*M,y*M,2.7*M,2.7*M,4.8*M),K.block(x*M,y*M,2.7*M,2.7*M,37.3*M)],plaster,{line:line*.7})
  const front=([x,y])=>Math.abs(y)===33?y*p.dy>0||x*p.dx>0&&Math.abs(x)===52.5:x*p.dx>0
  for(const c of K.byDepth(columns.filter(c=>!front(c))))shaft(c)
  solid(96,57,4.8,32.5,'buildingFill',{detail(q,k,i,f){
    const n=i%2?8:14
    for(let j=0;j<n;j++)for(let row=0;row<5;row++)
      p.poly(K.patch(q,(j+.2)/n,(j+.8)/n,(row+.2)/5,(row+.8)/5),'windowFill',0,f)
    p.poly(K.patch(q,.42,.58,0,.2),i%2?'windowFill':'roofFill',0,f)
  }})
  for(const c of K.byDepth(columns.filter(front)))shaft(c)
  solid(116,76,37.3,4.2,'buildingFill',{cap:'sidewalkFill'})
  solid(92,58,41.5,2.4,'buildingFill',{cap:'roofFill'})
  // The dome is 64 m wide at its foot and 20 m high.
  const round=(r,z)=>K.oval(0,0,r*M,r*M,z*M,32)
  K.loft([round(32,43.9),round(32,48)],plaster,{cap:'roofFill',capLine:line,detail:(q,k,i,f)=>p.poly(K.patch(q,.2,.8,.18,.82),'windowFill',0,f)})
  const dome=Array.from({length:7},(_,i)=>{
    const t=i*Math.PI/12.6
    return round(32*Math.cos(t),48+20*Math.sin(t))
  })
  K.loft(dome,copper,{line:0,capLine:0,detail:(q,k,i,f)=>p.poly(K.patch(q,0,.07,0,1),'#6f9c90',0,f)})
}

// A hipped tile roof with a concave slope and rising corners. The upper edge
// is either a ridge or the wall of the next storey.
function hip(p,K,w,d,z,upperW,upperD,rise,lift){
  const steps=3,cells=6,faces=[]
  const height=(t,u)=>z+rise*(.56*t+.44*t*t)+lift*Math.abs(u)**3*(1-t)**2
  const at=(side,u,t)=>{
    const a=(w+(upperW-w)*t)/2,b=(d+(upperD-d)*t)/2,h=height(t,u)
    return side===0?[a*u,-b,h]:side===1?[a,b*u,h]:side===2?[-a*u,b,h]:[-a,-b*u,h]
  }
  for(let side=0;side<4;side++)for(let k=0;k<steps;k++)for(let i=0;i<cells;i++){
    const u0=i*2/cells-1,u1=(i+1)*2/cells-1,t0=k/steps,t1=(k+1)/steps
    const q=[at(side,u0,t0),at(side,u1,t0),at(side,u1,t1),at(side,u0,t1)]
    if(K.visible(q))faces.push({q,side,k,at:K.near((q[0][0]+q[2][0])/2,(q[0][1]+q[2][1])/2)})
  }
  faces.sort((a,b)=>a.at-b.at)
  for(const {q,side,k} of faces){
    const f=K.light(...[[[-1,-1],[1,-1]],[[1,-1],[1,1]],[[1,1],[-1,1]],[[-1,1],[-1,-1]]][side])+.1
    p.poly(q,tile,0,Math.round(f*50)/50)
    for(let j=1;j<4;j++)p.poly(K.patch(q,j/4-.035,j/4+.035,0,1),'#87969d',0,f)
    // Round tile ends form a pale line along the eaves.
    if(!k)p.poly(K.patch(q,0,1,0,.13),plaster,0,f)
  }
  // The four hips carry a plastered ridge.
  for(const [a,b] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
    const pts=Array.from({length:steps+1},(_,i)=>{
      const t=i/steps
      return [a*(w+(upperW-w)*t)/2,b*(d+(upperD-d)*t)/2,height(t,1)+90]
    })
    const mid=pts[1],facing=K.near(a,b)
    if(facing>-1.2||Math.abs(mid[2])<0)p.line(pts,plaster,240)
  }
}

function gate(p,{base,arches,hall,bays,upper,ridge}){
  const K=kit(p),line=46
  const [bw,bd,bh]=base,[w,d]=hall,[uw,ud]=upper
  const solid=(sw,sd,z,h,color,options)=>K.loft([K.block(0,0,sw,sd,z),K.block(0,0,sw,sd,z+h)],color,{line,...options})
  // Coursed stone, with the arched way through its long walls.
  K.loft([K.block(0,0,bw,bd,0),K.block(0,0,bw-700,bd-700,bh)],'curbFill',{line,cap:'sidewalkFill',detail(q,k,i,f){
    const n=6
    for(let r=1;r<n;r++)p.poly(K.patch(q,0,1,r/n-.008,r/n+.008),'#8d9b9e',0,f)
    for(let r=0;r<n;r++)for(let j=0,m=i%2?6:15;j<m;j++)
      p.poly(K.patch(q,(j+(r%2)/2+.02)/m,(j+(r%2)/2+.045)/m,r/n,(r+1)/n),'#8d9b9e',0,f)
    if(i%2)return
    const flip=i===2?-1:1
    for(const [x,span,top] of arches){
      const arch=(s,h)=>{
        const spring=h-s/2,pts=[[x-s/2,0],[x+s/2,0]]
        for(let j=0;j<=10;j++)pts.push([x+s/2*Math.cos(j*Math.PI/10),spring+s/2*Math.sin(j*Math.PI/10)])
        return pts.map(([a,h])=>{
          const g=K.patch(q,.5+flip*a/bw,.5+flip*a/bw,h/bh,h/bh)[0]
          return g
        })
      }
      p.poly(arch(span+1100,top+550),'#dfe4df',line,f)
      p.poly(arch(span,top),gateway,line)
    }
  }})
  // Brick parapet around the terrace.
  const wall=(x,y,ww,wd)=>K.loft([K.block(x,y,ww,wd,bh),K.block(x,y,ww,wd,bh+1150)],'#b9a08c',{line:line*.7,cap:tile})
  const rails=[[0,-(bd/2-750),bw-1100,420],[0,bd/2-750,bw-1100,420],[-(bw/2-750),0,420,bd-1500],[bw/2-750,0,420,bd-1500]]
  const ahead=([x,y])=>K.near(x,y)>0
  for(const r of K.byDepth(rails.filter(r=>!ahead(r))))wall(...r)
  function storey(sw,sd,z,h,nx,ny){
    solid(sw,sd,z,h,timber,{detail(q,k,i,f){
      const n=i%2?ny:nx
      for(let j=0;j<n;j++){
        p.poly(K.patch(q,(j+.13)/n,(j+.87)/n,.1,.72),'windowFill',0,f)
        for(let s=1;s<4;s++)p.poly(K.patch(q,(j+.13+s*.185-.012)/n,(j+.13+s*.185+.012)/n,.1,.72),timber,0,f)
        p.poly(K.patch(q,(j+.13)/n,(j+.87)/n,.38,.42),timber,0,f)
      }
      // Painted beams and bracket sets below the eaves.
      p.poly(K.patch(q,0,1,.78,1),beam,0,f)
      const m=n*3
      for(let j=0;j<m;j++)p.poly(K.patch(q,(j+.28)/m,(j+.72)/m,.84,1),'#d98b62',0,f)
    }})
  }
  const [lowerWall,lowerRise,upperWall,upperRise]=ridge.heights
  let z=bh
  solid(w+1500,d+1500,z,320,'curbFill',{cap:'sidewalkFill'})
  z+=320
  storey(w,d,z,lowerWall,bays[0],bays[1]);z+=lowerWall
  hip(p,K,w+ridge.eaves*2,d+ridge.eaves*2,z-520,uw+300,ud+300,lowerRise+520,720);z+=lowerRise-160
  storey(uw,ud,z,upperWall,bays[0],bays[1]);z+=upperWall
  hip(p,K,uw+ridge.eaves*2,ud+ridge.eaves*2,z-520,ridge.length,260,upperRise+520,760);z+=upperRise
  K.loft([K.block(0,0,ridge.length+500,420,z-160),K.block(0,0,ridge.length+500,420,z+440)],plaster,{line:line*.7,cap:tile})
  for(const s of p.dx>=0?[-1,1]:[1,-1])
    K.loft([K.block(s*(ridge.length/2+100),0,620,520,z-160),K.block(s*(ridge.length/2+100),0,420,420,z+1000)],tile,{line:line*.7})
  // The name board hangs under the upper eaves, facing the street.
  const y=ud/2+ridge.eaves*.45,board=[[1200,y,z-upperRise-1500],[-1200,y,z-upperRise-1500],[-1200,y+350,z-upperRise-350],[1200,y+350,z-upperRise-350]]
  if(K.visible(board)&&p.dy>0){
    p.poly(board,gateway,line)
    p.poly(K.patch(board,.08,.92,.14,.86),'#d8b04c',0)
    p.poly(K.patch(board,.12,.88,.22,.78),gateway,0)
  }
  for(const r of K.byDepth(rails.filter(ahead)))wall(...r)
}
const sungnyemun=p=>gate(p,{base:[29000,12000,6400],arches:[[0,4900,4700]],hall:[19600,7600],bays:[5,2],upper:[18000,6200],
  ridge:{length:12200,eaves:2500,heights:[3500,2050,2750,3060]}})
const gwanghwamun=p=>gate(p,{base:[34500,14500,7900],arches:[[0,5400,5600],[-9900,4400,4900],[9900,4400,4900]],hall:[23200,8900],bays:[3,2],upper:[20800,7000],
  ridge:{length:14400,eaves:2900,heights:[3900,2350,2900,3510]}})

function ddp(p){
  const K=kit(p),line=90
  // Each shell is swept along a bent spine. Its section leans out over a
  // recessed glass storey, then folds back into a low, off-centre ridge.
  const section=[[-.8,0],[-.84,.17],[-1,.36],[-.9,.66],[-.56,.9],[-.08,1],[.44,.9],[.86,.62],[1,.34],[.84,.17],[.8,0]]
  const sample=(keys,t)=>{
    const n=keys.length-1,i=Math.min(n-1,Math.floor(t*n)),u=t*n-i
    const [a,b,c,d]=[keys[Math.max(0,i-1)],keys[i],keys[i+1],keys[Math.min(n,i+2)]]
    return b.map((_,k)=>.5*(2*b[k]+(c[k]-a[k])*u+(2*a[k]-5*b[k]+4*c[k]-d[k])*u*u+(3*b[k]-a[k]-3*c[k]+d[k])*u*u*u))
  }
  function shell(keys,count,seed,lawn){
    const at=Array.from({length:count+1},(_,i)=>sample(keys,i/count))
    const rings=at.map(([x,y,w,h],i)=>{
      const [a,b]=[at[Math.max(0,i-1)],at[Math.min(count,i+1)]],l=Math.hypot(b[0]-a[0],b[1]-a[1])
      const u=(b[1]-a[1])/l,v=(a[0]-b[0])/l,t=i/count
      const end=Math.sqrt(Math.max(.11,1-Math.abs(2*t-1)**7))
      return section.map(([s,z])=>[(x+u*w*s*end)*M,(y+v*w*s*end)*M,Math.max(0,h*z*(.35+.65*end))*M])
    })
    const faces=[]
    for(let i=0;i<count;i++)for(let j=0;j<section.length-1;j++){
      const q=[rings[i][j],rings[i][j+1],rings[i+1][j+1],rings[i+1][j]]
      if(K.visible(q))faces.push({q,i,j,at:K.near((q[0][0]+q[2][0])/2,(q[0][1]+q[2][1])/2)+q[1][2]*.02})
    }
    // Close whichever blunt end faces the camera.
    for(const cap of [rings[0].toReversed(),rings.at(-1)])if(K.visible(cap))
      faces.push({q:cap,cap:true,at:K.near(cap[5][0],cap[5][1])})
    faces.sort((a,b)=>a.at-b.at)
    const span=i=>lawn&&i>lawn[0]&&i<lawn[1]?Math.sin((i-lawn[0])/(lawn[1]-lawn[0])*Math.PI)**.6*.94:0
    for(const {q,i,j,cap} of faces){
      if(cap){p.poly(q,titanium,line*.3,.8);continue}
      // Use the lower edge for walls. The roof stays close to full light.
      const wall=j<5?j<3?1:.45:j>6?1:.45
      const f=j<5?K.light(q[3],q[0]):K.light(q[1],q[2])
      const shade=Math.round((f*wall+(1-wall)*1.02+.04)*50)/50
      const foot=j===0||j===section.length-2
      const a=span(i),b=span(i+1),grass=(j===4||j===5)&&a+b>0
      p.poly(q,foot?'windowFill':titanium,foot?0:line*.3,foot?f:shade)
      if(foot)p.poly(K.patch(q,0,1,0,.12),'roofFill',0,f)
      // The roof garden widens and closes along the ridge.
      else if(grass){
        const at=(u,v)=>K.patch(q,u,u,v,v)[0]
        p.poly(j===4?[at(1-a,0),at(1,0),at(1,1),at(1-b,1)]:[at(0,0),at(a,0),at(b,1),at(0,1)],'vegetationFill',0,shade)
      }
      // A scatter of perforated panels lets light out after dark.
      else if((i*37+j*53+seed)%11<2)p.poly(K.patch(q,.2,.8,.24,.76),'windowFill',0,shade)
    }
  }
  // x, y, half width and height along the two spines, in metres.
  const shells=[
    {at:[-28,16],draw:()=>shell([[-124,-34,16,14],[-88,4,30,22],[-36,26,35,29],[24,27,29,25],[74,37,22,19],[116,54,13,12]],26,3,[8,16])},
    {at:[52,-30],draw:()=>shell([[-22,-46,12,11],[14,-38,23,18],[56,-30,30,23],[94,-14,21,17],[122,10,10,10]],18,5)}
  ]
  for(const s of K.byDepth(shells,q=>q.at[0],q=>q.at[1]))s.draw()
}

module.exports={
  'landmark.lotte_world_tower':lotte,'landmark.n_seoul_tower':namsan,'landmark.building_63':sixtyThree,
  'landmark.trade_tower':trade,'landmark.jongno_tower':jongno,'landmark.national_assembly':assembly,
  'landmark.sungnyemun':sungnyemun,'landmark.gwanghwamun':gwanghwamun,'landmark.ddp':ddp
}
