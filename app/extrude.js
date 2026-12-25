// Front elevations use normalized image coordinates, with the origin at top
// left. Preserve this convention until placing the profile on the +Y face.
(function(root){
'use strict'
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
const next=(p,i)=>p[(i+1)%p.length]
const area=p=>p.reduce((sum,a,i)=>sum+cross(p[0],a,next(p,i)),0)/2
const mix=(a,b,t)=>a.map((v,k)=>v+t*(b[k]-v))

function valid(p){
  const eps=1e-9
  if(!Array.isArray(p)||p.length<3||p.length>32||!p.every(a=>Array.isArray(a)&&a.length===2&&
    a.every(v=>Number.isFinite(v)&&v>=0&&v<=1))||Math.abs(area(p))<=eps)return false
  const side=(a,b,c)=>Math.abs(cross(a,b,c))<=eps?0:Math.sign(cross(a,b,c))
  for(let i=0;i<p.length;i++){
    const a=p[i],b=next(p,i),v=next(p,i+1)
    if(Math.hypot(b[0]-a[0],b[1]-a[1])<=eps)return false
    if(!side(a,b,v)&&(a[0]-b[0])*(v[0]-b[0])+(a[1]-b[1])*(v[1]-b[1])>0)return false
    for(let j=i+2;j<p.length;j++){
      if(!i&&j===p.length-1)continue
      const c=p[j],d=next(p,j)
      if([0,1].some(k=>Math.min(Math.max(a[k],b[k]),Math.max(c[k],d[k]))+eps<
        Math.max(Math.min(a[k],b[k]),Math.min(c[k],d[k]))))continue
      if(side(a,b,c)*side(a,b,d)<=0&&side(c,d,a)*side(c,d,b)<=0)return false
    }
  }
  return true
}

const bands=o=>o.crossStretch?[o.stretch,o.crossStretch]:o.stretch?[o.stretch]:[]
// The lower end of the slopes of a roof, as a part of the height. A wall that
// leans a little is not a roof.
const slope=(a,b)=>Math.abs(a[1]-b[1])>=1e-4&&Math.abs(a[0]-b[0])>=.2*Math.abs(a[1]-b[1])
const eaves=p=>p.reduce((low,a,i)=>slope(a,next(p,i))?Math.max(low,a[1],next(p,i)[1]):low,0)
// Above this line the front has a pitched roof. However wide the wall below it
// grows, the slopes run straight from end to end. Only zones that count their
// bays know this, drawings from before stay as they are.
function roof(o){
  const s=bands(o).find(b=>b.axis==='x'),p=o.profile
  if(!s?.bays)return 0
  const low=eaves(p),from=s.startMm/s.baseMm,to=s.endMm/s.baseMm
  let bent=false
  if(low)for(let i=0;i<p.length;i++){
    const a=p[i],b=next(p,i),[u,v]=a[1]<b[1]?[a,b]:[b,a]
    if(slope(a,b))bent||=Math.min(a[0],b[0])<to-1e-6&&Math.max(a[0],b[0])>from+1e-6
    // A wall that passes the eaves between the two ends would lean.
    if(u[1]<low&&v[1]>=low&&v[0]>.01&&v[0]<.99)return 0
  }
  return bent?low:0
}
function map(o,[x,y]){
  const p=[x*o.widthMm,y*o.heightMm]
  for(const {axis,startMm:a,endMm:b,baseMm:base} of bands(o)){
    const k=axis==='x'?0:1
    if(!k&&y<roof(o))continue
    const delta=(k?o.heightMm:o.widthMm)-base,u=(k?y:x)*base
    p[k]=u+delta*Math.max(0,Math.min(1,(u-a)/(b-a)))
  }
  return p
}
// Back from a place on the wall, in millimetres, to the original front. Whoever
// knows better how high it was there says so.
function unmap(o,wall,row){
  const back=k=>{
    const length=k?o.heightMm:o.widthMm,s=bands(o).find(b=>b.axis===(k?'y':'x')),n=wall[k]
    if(!s)return n/length
    const more=length-s.baseMm,t=Math.max(0,Math.min(1,(n-s.startMm)/(s.endMm+more-s.startMm)))
    return Math.max(0,Math.min(1,(n-more*t)/s.baseMm))
  }
  const y=back(1)
  return [(row??y)<roof(o)?Math.max(0,Math.min(1,wall[0]/o.widthMm)):back(0),y]
}

// Split diagonals where the local scale changes. Both the drawings and the
// downloadable solid must use exactly the same bends.
function splitEdge(o,i){
  const a=o.profile[i],b=next(o.profile,i),cuts=[],straight=Math.min(a[1],b[1])<roof(o)
  const p=[map(o,a)]
  for(const s of bands(o)){
    const k=s.axis==='x'?0:1
    if(a[k]!==b[k]&&(k||!straight))for(const v of [s.startMm,s.endMm])cuts.push((v/s.baseMm-a[k])/(b[k]-a[k]))
  }
  // A diagonal through the crossing of two guides has just one vertex.
  let last=0
  for(const t of cuts.sort((a,b)=>a-b)){
    if(t-last<=1e-10||t>=1-1e-10)continue
    p.push(map(o,mix(a,b,t)));last=t
  }
  p.push(map(o,b))
  return p
}
function contour(o){
  const p=o.profile.flatMap((_,i)=>splitEdge(o,i).slice(0,-1))
  if(area(p)<0)p.reverse()
  return p.filter((a,i)=>Math.abs(cross(a,next(p,i),next(p,i+p.length-2)))>1e-8)
}

// Ear clipping permits concave profiles, including open bays and eaves.
function mesh(o){
  const p=contour(o),n=p.length,vertices=[],triangles=[]
  for(const y of [o.depthMm/2,-o.depthMm/2])
    for(const [x,v] of p)vertices.push([x-o.widthMm/2,y,o.heightMm-v])
  const ring=p.map((_,i)=>i)
  while(ring.length>=3){
    const at=ring.findIndex((a,i)=>{
      const b=next(ring,i),c=next(ring,i+1)
      return cross(p[a],p[b],p[c])>1e-8&&!ring.some(q=>q!==a&&q!==b&&q!==c&&
        cross(p[a],p[b],p[q])>=-1e-8&&cross(p[b],p[c],p[q])>=-1e-8&&cross(p[c],p[a],p[q])>=-1e-8)
    })
    if(at<0)throw Error('외곽선이 겹치는 부분을 확인하세요.')
    const a=ring[at],b=next(ring,at),c=next(ring,at+1)
    triangles.push([a,b,c],[a+n,c+n,b+n])
    ring.splice((at+1)%ring.length,1)
  }
  for(let i=0;i<n;i++){
    const j=(i+1)%n
    triangles.push([j,i,i+n],[i+n,j+n,j])
  }
  return {vertices,triangles}
}

// Clip the elevation to a rectangular colour patch in its own plane. This
// avoids global SVG IDs in repeated copies, thumbnails and exported drawings.
function clip(p,lo,hi){
  for(const k of [0,1])for(const edge of [lo,hi]){
    const output=[]
    const inside=v=>edge===lo?v[k]>=edge[k]:v[k]<=edge[k]
    p.forEach((a,i)=>{
      const b=next(p,i)
      if(inside(a))output.push(a)
      if(inside(a)!==inside(b))output.push(mix(a,b,(edge[k]-a[k])/(b[k]-a[k])))
    })
    p=output
  }
  return p
}

// In the front plane the extrusion projects along (sx,-1). Compare only
// edges spanning a common ray, then paint the most distant strips first.
function visibleSides(p,sx){
  const ray=([x,y])=>x+sx*y
  const edges=p.map((a,i)=>{
    const b=next(p,i),left=ray(a),right=ray(b)
    return {i,left,right,height:r=>a[1]+(b[1]-a[1])*(r-left)/(right-left)}
  }).filter(e=>e.right>e.left+1e-8)
  const order=[]
  while(edges.length){
    const i=edges.findIndex(a=>!edges.some(b=>{
      const lo=Math.max(a.left,b.left),hi=Math.min(a.right,b.right),r=(lo+hi)/2
      return hi>lo&&a.height(r)>b.height(r)
    }))
    order.push(edges.splice(i,1)[0].i)
  }
  return order
}

const hex=(s,defaultColor)=>typeof s==='string'&&/^#[0-9a-f]{6}$/i.test(s)?s:defaultColor
// Convert each photograph (viewed from outside) to a common frame.
// Depth runs from the back towards the front. Apply the stretch in the
// same physical coordinates on the SVG strips and the GLB texture atlas.
function surfacePoint(o,face,x,y,row=y){
  if(face==='top')return [map(o,[x,0])[0]/o.widthMm,y]
  if(face==='left'||face==='right')return [face==='right'?1-x:x,map(o,[0,y])[1]/o.heightMm]
  const u=face==='back'?1-x:x
  return [map(o,[u,row])[0]/o.widthMm,map(o,[u,y])[1]/o.heightMm]
}
function patch(o,face,d){
  // What crosses the eaves goes with the storey that holds most of it.
  const row=d.y+d.h/2,a=surfacePoint(o,face,d.x,d.y,row),b=surfacePoint(o,face,d.x+d.w,d.y+d.h,row)
  return [[Math.min(a[0],b[0]),a[1]],[Math.max(a[0],b[0]),b[1]]]
}
// The storeys that are there once, however many bays there are: the roof, the
// one with the door, a sign in the middle. Doors, small windows and signs keep
// their size there and spread out, the wall between them gives way.
// An entrance stands on the ground, as exactly as a picture of a high house can
// tell. One that is not as wide as a gate is a door.
const entrance=(foot,high,wide,total)=>foot<Math.max(200,.02*total)&&high>=1700&&high<5000&&wide>=550
const doorway=(foot,high,wide,total)=>entrance(foot,high,wide,total)&&wide<1.1*high
function storeys(o,s,list,to){
  const W=s.baseMm,H=bands(o).find(b=>b.axis==='y')?.baseMm||o.heightMm,a=s.startMm/W,b=s.endMm/W,near=.004,out=[]
  const join=(parts,gap,at='at',len='len')=>parts.map(q=>[q[at],q[at]+q[len]]).sort((p,q)=>p[0]-q[0]).reduce((all,[l,r])=>{
    const last=all.at(-1)
    if(last&&l<last[1]+gap)last[1]=Math.max(last[1],r)
    else all.push([l,r])
    return all
  },[])
  const add=(from,till,place,firm)=>{
    const own=list.filter(q=>q.off>=from-near&&q.off+q.deep<=till+near),marks=[]
    // A shop window gives way from end to end, so its panes stay alike.
    const long=join(own.filter(q=>!firm(q)&&q.len>.3&&q.len<.97&&q.deep>.02),0),inner=u=>long.find(([l,r])=>u>l&&u<r)
    const spot=u=>{
      const w=inner(u)
      return w?place(w[0])+(u-w[0])/(w[1]-w[0])*(place(w[1])-place(w[0])):place(u)
    }
    const guides=[...new Set([0,a,b,1].filter(u=>!inner(u)).concat(long.flat()))],solid=join(own.filter(firm),.006)
    for(const [l,r] of solid){
      const size=(r-l)*W,at=l<=near?l*W:r>=1-near?o.widthMm-(1-l)*W:spot((l+r)/2)-size/2
      marks.push([l,at],[r,at+size])
    }
    for(const u of guides)if(!solid.some(([l,r])=>u>l-1e-9&&u<r+1e-9))marks.push([u,place(u)])
    // Too narrow for all of them: then everything gives way.
    const upward=list=>list.sort((p,q)=>p[0]-q[0]),fits=upward(marks).every((m,i)=>!i||m[1]>marks[i-1][1])
    out.push({off:from,deep:till-from,whole:true,marks:fits?marks:upward(guides.map(u=>[u,place(u)])),parts:new Set(own.map(q=>q.index)),
      firm:fits?solid.map(([l,r])=>{
        const held=own.filter(q=>firm(q)&&q.at<r&&q.at+q.len>l)
        return [l,Math.min(...held.map(q=>q.off)),r,Math.max(...held.map(q=>q.off+q.deep))]
      }):[]})
  }
  const small=q=>q.len<=.3&&q.deep>.02,low=roof(o),flat=low||s.repeatDetails?0:eaves(o.profile)
  // The dormers of a roof keep their size, above and below them it is whole. They
  // may reach down over the eaves, unless a window stands beside them.
  const cover=(line,place)=>{
    const up=list.filter(q=>small(q)&&q.off+q.deep/2<line),down=Math.max(line,...up.map(q=>q.off+q.deep))
    const till=list.some(q=>!up.includes(q)&&q.len<.97&&q.off<down-near&&q.off+q.deep>down+near)?line:down
    let from=0
    for(const [t,b] of join(up.filter(q=>q.off+q.deep<=till+near),near,'off','deep')){
      if(t-from>near)add(from,t,place,()=>false)
      add(Math.max(from,t),b,place,small)
      from=b
    }
    if(till-from>1e-6)add(from,till,place,()=>false)
  }
  if(low)cover(low,u=>u*o.widthMm)
  // A dormer on the level part of a roof.
  else if(flat>0&&flat<.9&&list.some(q=>small(q)&&q.off+q.deep/2<flat&&q.at<b-near&&q.at+q.len>a+near))cover(flat,to)
  // A row of doors in the beat of the bays belongs to the bays.
  const beat=(p,q)=>{
    const far=Math.abs(p.at-q.at)*s.bays/(b-a),same=(m,n)=>Math.abs(m-n)<.15*m
    return far>.5&&Math.abs(far-Math.round(far))<.08&&same(p.len,q.len)&&same(p.deep,q.deep)&&Math.abs(p.off-q.off)<.02
  }
  const alone=q=>!s.repeatDetails||!list.some(r=>beat(q,r)),high=q=>q.deep*H,wide=q=>q.len*W,foot=q=>(1-q.off-q.deep)*H
  const doors=list.filter(q=>q.len<.97&&q.at<b-near&&q.at+q.len>a+near&&entrance(foot(q),high(q),wide(q),H)&&alone(q))
  if(doors.length){
    const {off,deep}=doors.reduce((p,q)=>q.off<p.off?q:p)
    const top=Math.min(off,...list.filter(q=>q.len<.97&&q.off+q.deep>off+.3*deep&&q.off>off-.6*deep).map(q=>q.off))
    add(Math.max(low,top-.006),1,to,small)
  }
  const [least,most]=o.kind==='building'?[280,1700]:[100,900]
  // One above the other they are windows.
  const signs=list.filter(q=>q.len<.97&&q.at>=a-near&&q.at+q.len<=b+near&&high(q)>=least&&high(q)<=most&&wide(q)>=2.2*high(q)&&foot(q)>=1100&&alone(q)
    &&!list.some(r=>r!==q&&Math.abs(r.at-q.at)<.01&&Math.abs(r.len-q.len)<.02&&Math.abs(r.off-q.off)>q.deep))
  for(const q of signs){
    const from=Math.max(0,q.off-.006),till=Math.min(1,q.off+q.deep+.006)
    if(!out.some(r=>from<r.off+r.deep&&till>r.off))add(from,till,to,p=>signs.includes(p))
  }
  return out
}
// What runs on over a guide in one piece: a sign, a shop window. It takes its
// own parts along, so its lettering and panes are not printed in every bay.
// Parts that keep the beat of the bays, like the bars of a long window, still
// repeat; letters are too small and too many to have one. Lettering keeps its
// size on a longer board, panes grow with theirs: `marks` pairs a place on the
// original with its millimetre on the wall.
// Only zones laid over counted bays know this, older drawings stay as they are.
function runners(o,name,s){
  const face=name==='front'?o:o.faces?.[name],found=[]
  if(!s?.bays||!face?.details)return found
  const x=s.axis==='x',a=s.startMm/s.baseMm,b=s.endMm/s.baseMm,size=(b-a)/s.bays,near=.004,high=bands(o).find(q=>q.axis==='y')?.baseMm||o.heightMm
  const list=face.details.map((d,index)=>x?{index,at:name==='back'?1-d.x-d.w:d.x,len:d.w,off:d.y,deep:d.h}:{index,at:d.y,len:d.h,off:d.x,deep:d.w})
  const to=u=>map(o,x?[u,1]:[0,u])[x?0:1]
  if(x)found.push(...storeys(o,s,list,to))
  for(const c of list.slice().sort((p,q)=>q.len*q.deep-p.len*p.deep)){
    // What reaches from side to side is the colour of the wall, it goes with the zone.
    if(c.deep>=.97||c.deep<=.008||found.some(r=>r.parts.has(c.index)||r.whole&&c.off<r.off+r.deep-near&&c.off+c.deep>r.off+near)||![a,b].some(g=>c.at<g-.002&&c.at+c.len>g+.002))continue
    const parts=list.filter(q=>q!==c&&q.len*q.deep<c.len*c.deep&&q.at>=c.at-near&&q.at+q.len<=c.at+c.len+near&&q.off>=c.off-near&&q.off+q.deep<=c.off+c.deep+near)
    const beat=!s.repeatDetails?[]:parts.filter(q=>(q.len>.25*size||q.deep>.8*c.deep)&&parts.some(r=>Math.abs(Math.abs(r.at-q.at)-size)<.08*size&&Math.abs(r.len-q.len)<.15*q.len&&Math.abs(r.off-q.off)<.01))
    if(beat.length&&beat.length>=.6*parts.length)continue
    const letters=parts.length&&parts.every(q=>q.deep<.92*c.deep)&&parts.reduce((n,q)=>n+q.len*q.deep,0)<.5*c.len*c.deep
    // From end to end it is a storey, unless it is a board with letters on it.
    if(c.len>=.97&&!(x&&letters&&c.deep*high<1700))continue
    const end=c.at+c.len,marks=[[c.at,to(c.at)],[end,to(end)]]
    if(letters){
      const from=Math.max(c.at,Math.min(...parts.map(q=>q.at))),till=Math.min(end,Math.max(...parts.map(q=>q.at+q.len)))
      const long=(till-from)*s.baseMm,rest=marks[1][1]-marks[0][1]-long,bare=c.len-till+from
      if(rest>0&&bare>1e-6){
        const start=marks[0][1]+rest*(from-c.at)/bare
        marks.splice(1,0,[from,start],[till,start+long])
      }
    }
    found.push({off:c.off,deep:c.deep,marks,parts:new Set(parts.map(q=>q.index))})
  }
  return found
}
// Where a place of the original lands along the marks.
function along(marks,u){
  let i=1
  while(i<marks.length-1&&u>marks[i][0])i++
  const [from,at]=marks[i-1],[to,end]=marks[i]
  return at+(u-from)/Math.max(1e-9,to-from)*(end-at)
}
// Where a lamp hangs, and back: it goes along with its piece of the wall, also
// in the storeys that are there once.
const running=o=>[0,1].map(k=>runners(o,'front',bands(o).find(s=>(s.axis==='x'?0:1)===k)))
function spot(o,at,rows=running(o)){
  return map(o,at).map((mm,k)=>{
    const u=at[k],v=at[1-k],row=rows[k].find(r=>v>=r.off&&v<=r.off+r.deep&&u>=r.marks[0][0]&&u<=r.marks.at(-1)[0])
    return row?along(row.marks,u):mm
  })
}
function unspot(o,wall){
  const rows=running(o),back=(row,k)=>Math.max(0,Math.min(1,along(row.marks.map(([u,mm])=>[mm,u]),wall[k])))
  let best=null
  // Which storey it is depends on the height and the height on the storey: try
  // them, the first that leads back to the hand is the one.
  for(const column of [null,...rows[1]])for(const row of [null,...rows[0]]){
    const y=column?back(column,1):unmap(o,wall)[1],at=[row?back(row,0):unmap(o,wall,y)[0],y]
    const miss=Math.hypot(...spot(o,at,rows).map((mm,k)=>mm-wall[k]))
    if(miss<1)return at
    if(!best||miss<best.miss)best={at,miss}
  }
  return best.at
}
// The door and the sign inside the part that grows: left, top, right and bottom
// in millimetres on the wall. They stay as they are, so a picture can say it.
function kept(o){
  const s=bands(o).find(b=>b.axis==='x')
  if(!s?.bays)return []
  const [a,b]=[s.startMm/s.baseMm,s.endMm/s.baseMm]
  return runners(o,'front',s).flatMap(r=>(r.firm||[]).filter(q=>q[2]>a&&q[0]<b).map(([l,t,e,d])=>[along(r.marks,l),map(o,[0,t])[1],along(r.marks,e),map(o,[0,d])[1]]))
}
// Repeat a whole window bay between fixed ends, keeping the original drawing
// reusable at every size. A door or roof line crossing a guide stays continuous.
// A zone can hold several equal bays: then the bays are counted, not the zone.
function repeatLayout(o){
  const lengths=[o.widthMm,o.heightMm],layout=[]
  for(const s of bands(o)){
    if(!s.bays&&!s.repeatDetails)continue
    const k=s.axis==='x'?0:1,length=lengths[k],span=length-s.startMm-(s.baseMm-s.endMm),bays=s.bays||1
    const copies=Math.max(1,Math.round(span*bays/(s.endMm-s.startMm)))
    const band={k,start:s.startMm/length,span:span/length,copies,count:Math.min(copies,24),bays,own:{front:runners(o,'front',s),back:runners(o,'back',s)}}
    const taken=(name,i)=>band.own[name].some(r=>r.parts.has(i))
    const matches=(face,name)=>face?.details?.some((d,i)=>!taken(name,i)&&bayOf(patch(o,name,d),band))
    if(!s.repeatDetails||!matches(o,'front')&&!matches(o.faces?.back,'back'))band.count=0
    layout.push(band)
  }
  // Bound the total work even if a small motif fills a 120 m facade on two axes.
  const detailCount=Math.max(1,o.details?.length||0,o.faces?.back?.details?.length||0)
  while(layout.length&&layout.reduce((n,b)=>n*(b.count||1)/b.bays,detailCount)>384){
    const longest=layout.reduce((a,b)=>a.count>b.count?a:b)
    if(longest.count<=1)break
    longest.count--
  }
  return layout
}
// The bay of the zone that holds the whole patch, as [bay, 1]. A small window
// between two bays, half way up a stair, belongs to both: [the first, 2]. What
// crosses a guide has none.
function bayOf([lo,hi],{k,start,span,bays}){
  const size=span/bays,low=lo[k]-start,high=hi[k]-start,i=Math.floor((low+high)/2/size),j=Math.floor(low/size+1e-6)
  if(i>=0&&i<bays&&low>=i*size-1e-8&&high<=(i+1)*size+1e-8)return [i,1]
  return low>=-1e-8&&high-low<=size+1e-8&&j+2<=bays&&high<=(j+2)*size+1e-8?[j,2]:null
}
// Every part names its patch, and `across` marks one that runs on over a
// repeated zone in a single piece.
function patches(o,name='front'){
  const face=name==='front'?o:o.faces?.[name]
  if(!face?.details?.length)return []
  const layout=name==='front'||name==='back'?repeatLayout(o):[]
  return face.details.flatMap((d,index)=>{
    const whole=patch(o,name,d)
    let parts=[whole],across=false
    for(const band of layout){
      const {k,start,span,count,bays}=band,owner=band.own[name].find(r=>r.parts.has(index))
      if(owner){
        const from=k?d.y:name==='back'?1-d.x-d.w:d.x,ends=[from,from+(k?d.h:d.w)]
        parts=parts.map(pair=>pair.map((point,j)=>{
          const v=point.slice()
          v[k]=along(owner.marks,ends[j])/(k?o.heightMm:o.widthMm)
          return v
        }))
        across=true
        continue
      }
      if(!count||count===bays&&bays===1)continue
      const held=bayOf(whole,band)
      if(!held){
        across||=whole[1][k]>start+1e-8&&whole[0][k]<start+span-1e-8
        continue
      }
      const [i,wide]=held,at=start+i*span/bays,turns=[]
      for(let j=i;j+wide<=count;j+=bays)turns.push(j)
      parts=parts.flatMap(pair=>turns.map(j=>pair.map(point=>{
        const v=point.slice()
        v[k]=start+((v[k]-at)*bays+j*span)/count
        return v
      })))
    }
    return parts.map(([lo,hi],copy)=>({lo,hi,color:d.color,index,copy,...(d.lit&&{lit:d.lit}),...(across&&{across})}))
  })
}
// The same layout for a photograph of the front: which stretch of the original
// lands where, along the width and along the height. Fractions of the original,
// millimetres on the wall.
function slices(o){
  const layout=repeatLayout(o)
  return [0,1].map(k=>{
    const length=k?o.heightMm:o.widthMm,s=bands(o).find(b=>b.axis===(k?'y':'x'))
    if(!s)return [{from:0,to:1,at:0,end:length}]
    const tail=s.baseMm-s.endMm,span=length-s.startMm-tail,repeat=layout.find(b=>b.k===k)
    const count=repeat?.count||1,bays=repeat?.count?repeat.bays:1,size=(s.endMm-s.startMm)/bays,list=[]
    if(s.startMm)list.push({from:0,to:s.startMm/s.baseMm,at:0,end:s.startMm})
    for(let j=0;j<count;j++){
      const from=s.startMm+j%bays*size
      list.push({from:from/s.baseMm,to:(from+size)/s.baseMm,at:s.startMm+j*span/count,end:s.startMm+(j+1)*span/count,zone:true})
    }
    if(tail)list.push({from:s.endMm/s.baseMm,to:1,at:length-tail,end:length})
    return list
  })
}
// A whole photograph of the front in this layout, as pairs of slices in the order
// in which they are painted. The first layer covers the wall exactly once: storey
// by storey, and in the rows of a door or a sign everything is there once, as in
// `patches`. On top come the columns of what runs on from storey to storey, like
// a tall window: nothing in them is repeated.
function pieces(o){
  const once=s=>s&&{...s,repeatDetails:false},laid=slices(o),plain=slices({...o,stretch:once(o.stretch),crossStretch:once(o.crossStretch)})
  const found=['x','y'].map(axis=>runners(o,'front',bands(o).find(b=>b.axis===axis))),near=1e-6
  const cut=(list,edges)=>list.flatMap(s=>{
    const marks=[s.from,...[...new Set(edges)].filter(v=>v>s.from+near&&v<s.to-near).sort((a,b)=>a-b),s.to],scale=(s.end-s.at)/(s.to-s.from)
    return marks.slice(1).map((to,i)=>({from:marks[i],to,at:s.at+(marks[i]-s.from)*scale,end:s.at+(to-s.from)*scale}))
  }).filter(s=>s.to>s.from+near)
  // One row or column, with the things that run on in it.
  const lay=(k,on)=>{
    const free=[]
    for(const r of on){
      const [from,to]=[r.marks[0][0],r.marks.at(-1)[0]]
      if(!free.some(q=>from<q.to-near&&to>q.from+near))free.push({from,to,marks:r.marks})
    }
    return [...cut(plain[k],free.flatMap(q=>[q.from,q.to])).filter(s=>!free.some(q=>s.from>=q.from-near&&s.to<=q.to+near)),
      ...free.flatMap(({marks})=>marks.slice(1).map(([to,end],i)=>({from:marks[i][0],at:marks[i][1],to,end}))).filter(s=>s.to>s.from+near)]
  }
  // What is wider than a bay stands there once while the windows beside it repeat.
  // In such a row every thing goes where `patches` puts it. Between them goes the
  // wall that is beside them on the photo, so no half of a window is left over.
  const band=repeatLayout(o).find(b=>b.k===0&&b.count),things=o.details.map((d,index)=>({index,from:d.x,to:d.x+d.w,top:d.y,foot:d.y+d.h})).filter(q=>q.to-q.from<.97&&q.to>q.from+near)
  const once_=new Set(band?things.filter(q=>{
    const whole=patch(o,'front',o.details[q.index]),held=bayOf(whole,band)
    return held?held[1]>1:whole[1][0]>band.start+1e-8&&whole[0][0]<band.start+band.span-1e-8
  }).map(q=>q.index):[])
  let drawn=null
  const flow=(on,list)=>{
    drawn??=patches(o)
    const runs=on.map(({marks})=>marks.slice(1).map(([to,end],i)=>({from:marks[i][0],at:marks[i][1],to,end})).filter(s=>s.to>s.from+near)),out=[]
    const free=list.filter(q=>!on.some(r=>q.from>=r.marks[0][0]-near&&q.to<=r.marks.at(-1)[0]+near)),all=[...free,...on.map(r=>({from:r.marks[0][0],to:r.marks.at(-1)[0]}))]
    for(const p of drawn){const q=free.find(t=>t.index===p.index);if(q)runs.push([{from:q.from,to:q.to,at:p.lo[0]*o.widthMm,end:p.hi[0]*o.widthMm}])}
    runs.sort((a,b)=>a[0].at-b[0].at||b.at(-1).end-a.at(-1).end).push([{from:1,to:1,at:o.widthMm,end:o.widthMm}])
    let wall=0,from=0
    for(const run of runs){
      const last=run.at(-1)
      if(last.end<=wall+near&&last.to<1)continue
      const {at,from:to}=run[0],gap=at-wall
      if(gap>near){
        const next=Math.min(1,...all.map(q=>q.from).filter(u=>u>=from-near)),before=Math.max(0,...all.map(q=>q.to).filter(u=>u<=to+near))
        if(from<to-near&&next>=to-near)out.push({from,to,at:wall,end:at})
        else{
          const l=Math.max(0,next-from),r=Math.max(0,to-before),middle=wall+(l+r>near?gap*l/(l+r):0)
          if(middle>wall+near)out.push({from,to:next,at:wall,end:middle})
          if(middle<at-near)out.push({from:r>near?before:Math.max(0,to-.002),to:Math.max(to,.002),at:middle,end:at})
        }
      }
      for(const s of run)if(s.end>wall+near){
        const skip=Math.max(0,wall-s.at)/(s.end-s.at)
        out.push({from:s.from+skip*(s.to-s.from),to:s.to,at:Math.max(s.at,wall),end:s.end});wall=s.end;from=s.to
      }
    }
    return out.filter(s=>s.to>s.from+near)
  }
  const rows=found[0].concat(things.filter(q=>once_.has(q.index)).map(q=>({off:q.top,deep:q.foot-q.top}))).flatMap(r=>[r.off,r.off+r.deep]),known=new Map()
  const row=s=>{
    const on=found[0].filter(r=>s.from>=r.off-near&&s.to<=r.off+r.deep+near),here=things.filter(q=>q.top<s.to-near&&q.foot>s.from+near)
    const mixed=band&&!on.some(r=>r.whole)&&(on.length||here.some(q=>once_.has(q.index))),key=on.map(r=>found[0].indexOf(r)).join()+(mixed?':'+here.map(q=>q.index).join():'')
    if(!known.has(key))known.set(key,mixed?flow(on,here):on.length?lay(0,on):laid[0])
    return known.get(key)
  }
  const out=[]
  for(const y of cut(laid[1],rows))for(const x of row(y))out.push([x,y])
  for(const r of found[1])for(const y of cut(lay(1,[r]),rows))
    for(const x of cut(row(y),[r.off,r.off+r.deep]))if(x.from>=r.off-near&&x.to<=r.off+r.deep+near)out.push([x,y,true])
  return out
}
// A patch that lights up keeps its own colour by day. Only the scene knows how
// bright the rooms are: it sets the variable, see daylight.js. Neighbouring
// rooms hang on different circuits, so a lit front does not look printed.
const circuits=[3,4,2,3,4,3,2]
function shine({lit,index=0,copy=0},own){
  if(!lit)return own
  const hue=lit===true?'':'-'+lit.slice(1),circuit=lit===true?circuits[(index*3+copy*5)%7]:3
  return 'var(--lit'+circuit+'-'+own.slice(1)+hue+','+own+')'
}
const sideName=(dx,dy)=>Math.abs(dx)>=Math.abs(dy)?(dx>0?'top':'bottom'):dy>0?'right':'left'
// The colour of the walls, or the one colour that an ink gives to everything.
function wallColors(o,ink){
  const override=ink.fill||(ink.mode==='mono'?'#ffffff':'')
  const base=hex(override||o.color,'#94afc1')
  const tint=f=>override?base:base.replace(/[0-9a-f]{2}/gi,s=>{
    const v=parseInt(s,16)
    return Math.round(f>1?v+(255-v)*(f-1):v*f).toString(16).padStart(2,'0')
  })
  return {override,base,tint}
}
// The strip behind edge i of the contour with what is painted on it. A corner is
// a point of the edge and its depth, from 0 at the back to 1 at the front.
function strip(o,p,i,{override,base,tint}){
  const j=(i+1)%p.length,dx=p[j][0]-p[i][0],dy=p[j][1]-p[i][1]
  const name=sideName(dx,dy),face=override?null:o.faces?.[name],patches=[]
  if(!face)return {color:tint(.78+.41*dx/Math.hypot(dx,dy)),patches}
  const roof=name==='top',k=roof?0:1,span=roof?o.widthMm:o.heightMm
  const start=p[i][k]/span,end=p[j][k]/span
  const corner=(u,v)=>[mix(p[i],p[j],((roof?u:v)-start)/(end-start)),roof?v:u]
  for(const [index,detail] of face.details.entries()){
    const [lo,hi]=patch(o,name,detail)
    lo[k]=Math.max(lo[k],Math.min(start,end))
    hi[k]=Math.min(hi[k],Math.max(start,end))
    if(hi[k]>lo[k])patches.push({lo,hi,color:shine({lit:detail.lit,index},hex(detail.color,base)),
      corners:[corner(...lo),corner(hi[0],lo[1]),corner(...hi),corner(lo[0],hi[1])]})
  }
  return {color:hex(face.color,base),patches}
}
// All faces with their corners in space, [x, y, height] in millimetres, for a
// drawing that turns in every frame, see massing.js. `order` names the strips
// that are seen, the far ones first. It takes the direction that `draw` uses.
function faces(o,ink={}){
  const colors=wallColors(o,ink),{override,base,tint}=colors,p=contour(o)
  const at=([u,v],t)=>[u-o.widthMm/2,(t-.5)*o.depthMm,o.heightMm-v]
  const front=(name,t,color)=>({color,corners:p.map(a=>at(a,t)),patches:patches(o,name).flatMap(d=>{
    const [lo,hi]=[d.lo,d.hi].map(([u,v])=>[u*o.widthMm,v*o.heightMm]),part=clip(p,lo,hi)
    return part.length<3||area(part)<1e-8?[]:[{lo,hi,color:shine(d,override?base:hex(d.color,base)),corners:part.map(a=>at(a,t))}]
  })})
  return {
    front:front('front',1,base),
    back:front('back',0,override?base:hex(o.faces?.back?.color,tint(.93))),
    sides:p.map((a,i)=>{
      const b=next(p,i),{color,patches}=strip(o,p,i,colors)
      return {color,corners:[at(a,1),at(b,1),at(b,0),at(a,0)],patches:patches.map(d=>({...d,corners:d.corners.map(([q,t])=>at(q,t))}))}
    }),
    order:sx=>visibleSides(p,sx)
  }
}
function draw(o,angle,ink={}){
  const [sx,sy]=root.AtlasBearing?.camera(angle)||[angle<180?1:-1,angle===45||angle===315?1:-1]
  const groundScale=root.AtlasBearing?.g??1,lift=root.AtlasBearing?.h??1
  const frontSide=Math.sign(sy)||1
  const p=contour(o),out=[],sides=visibleSides(p,sx*lift/groundScale)
  const colors=wallColors(o,ink),{override,base,tint}=colors
  const inner=hex(ink.innerStroke,'#303941'),outer=hex(ink.outerStroke,'#171e25')
  const I=ink.innerWidth??Math.min(22,o.widthMm/75,o.heightMm/75)
  const O=ink.outerWidth??I*1.5
  const project=([u,v],sign=1)=>{
    const x=u-o.widthMm/2,y=sign*frontSide*o.depthMm/2
    return [Math.sqrt(3)/2*(sy*x-sx*y),(sx*x+sy*y)/2*groundScale+v*lift-o.heightMm*lift]
  }
  const front=p.map(a=>project(a)),back=p.map(a=>project(a,-1))
  const pt=a=>a.map(n=>Math.round(n*100)/100).join(' ')
  const path=points=>'M'+points.map(pt).join(' ')+'Z'
  const fill=(points,color)=>out.push('<path d="'+path(points)+'" fill="'+color+'"/>')
  function line(d,isOuter,width=isOuter?O:I){
    if(width&&d)out.push('<path d="'+d+'" fill="none" stroke="'+(isOuter?outer:inner)+
      '" stroke-width="'+Math.round(width*100)/100+'" data-stroke="'+(isOuter?'outerStroke':'innerStroke')+'"/>')
  }
  const segment=(a,b)=>'M'+pt(a)+' '+pt(b)
  for(const i of sides){
    const j=(i+1)%p.length,a=front[i],b=front[j],c=back[j],d=back[i]
    const {color,patches}=strip(o,p,i,colors)
    fill([a,b,c,d],color)
    for(const patch of patches)fill(patch.corners.map(([q,t])=>project(q,frontSide*(2*t-1))),patch.color)
    line(segment(c,d),true)
    line(segment(a,d),!sides.includes((i+p.length-1)%p.length))
    line(segment(b,c),!sides.includes(j))
  }
  const face=sy>0?o:sy<0?o.faces?.back:null
  if(sy)fill(front,sy>0||override?base:hex(face?.color,tint(.93)))
  for(const d of sy?patches(o,sy>0?'front':'back'):[]){
    const [lo,hi]=[d.lo,d.hi].map(([u,v])=>[u*o.widthMm,v*o.heightMm])
    const face=clip(p,lo,hi)
    if(face.length<3||area(face)<1e-8)continue
    fill(face.map(a=>project(a)),shine(d,override?base:hex(d.color,base)))
    // A clipped patch can split across an opening. Pair crossings on each
    // original edge to avoid drawing a bridge across the gap.
    let strokes=''
    for(const k of [0,1])for(const edge of [lo,hi]){
      const ends=[]
      face.forEach((a,i)=>{
        const b=next(face,i)
        if(Math.abs(a[k]-edge[k])<1e-7&&Math.abs(b[k]-edge[k])<1e-7)ends.push(a,b)
      })
      ends.sort((a,b)=>a[1-k]-b[1-k])
      for(let i=0;i<ends.length;i+=2)strokes+=segment(project(ends[i]),project(ends[i+1]))
    }
    line(strokes,false,Math.min(I*.55,(hi[0]-lo[0])*.15,(hi[1]-lo[1])*.15))
  }
  front.forEach((a,i)=>line(segment(a,next(front,i)),!sides.includes(i)))
  const pts=front.concat(back),xs=pts.map(a=>a[0]),ys=pts.map(a=>a[1])
  const pad=Math.ceil(Math.max(I,O)/2)+1,x=Math.floor(Math.min(...xs))-pad,y=Math.floor(Math.min(...ys))-pad
  return {html:'<g stroke-linejoin="round" stroke-linecap="round">'+out.join('')+'</g>',
    box:[x,y,Math.ceil(Math.max(...xs))+pad-x,Math.ceil(Math.max(...ys))+pad-y]}
}

// Bake only vector patches. Leave a gutter around each atlas cell to
// avoid bleeding between neighbouring faces when sampling the GLB.
const panels=['front','back','left','right','top','bottom']
const uvPoint=(face,x,y,multi)=>{
  if(!multi)return face==='front'?[(4+504*x)/512,(4+496*y)/512]:[.5,506/512]
  const i=panels.indexOf(face)
  return [(i%3*512+4+504*x)/1536,(Math.floor(i/3)*512+4+504*y)/1024]
}
const roomLight='#ffdf9e'
// With `glow` only what lights up at night is painted, on black.
function texture(o,color,glow=false){
  if(!o.details?.length&&!o.faces||typeof document==='undefined')return null
  if(glow&&![o,...Object.values(o.faces||{})].some(f=>f.details.some(d=>d.lit)))return null
  const canvas=document.createElement('canvas')
  canvas.width=o.faces?1536:512;canvas.height=o.faces?1024:512
  const ctx=canvas.getContext('2d')
  for(const [i,name] of panels.entries()){
    if(i&&!o.faces)break
    const face=name==='front'?o:o.faces?.[name]
    const x=i%3*512,y=Math.floor(i/3)*512
    ctx.fillStyle=glow?'#000000':hex(face?.color,color)
    ctx.fillRect(x,y,512,512)
    for(const {lo:[u,v],hi:[r,b],color:fill,lit} of patches(o,name)){
      ctx.fillStyle=glow?!lit?'#000000':lit===true?roomLight:lit:hex(fill,color)
      const h=o.faces?504:496
      ctx.fillRect(x+4+504*u,y+4+h*v,504*(r-u),h*(b-v))
    }
  }
  return Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]),c=>c.charCodeAt(0))
}

// Dimensions in local millimetres. Measure the beam along the ground
// from directly below the lamp, independent of camera pitch and bearing.
function lightProfile(o,index){
  const {color,intensity=100,aimDeg,reachMm}=o.lightSettings?.[index]||{}
  const [u,v]=spot(o,o.lights[index]),z=o.heightMm-v
  const core=Math.min(145,Math.min(o.widthMm,o.heightMm)*.042)
  const radius=Math.min(3400,core*4+z*.82)
  const directed=aimDeg!=null||reachMm!=null
  const reach=reachMm??(directed?Math.max(100,Math.round(radius/400)*100):radius*.25)
  const yaw=(aimDeg||0)*Math.PI/180
  return {x:u-o.widthMm/2,y:o.depthMm/2,z,core,radius,color:hex(color),gain:intensity/100,
    directed,yaw,reach,dx:Math.sin(yaw)*reach,dy:Math.cos(yaw)*reach}
}
// Rotate glTF's local -Z beam down toward the ground and out from the
// front (+Z) by the chosen angle. This also handles a vertical beam.
function spotRotation({yaw,reach,z}){
  const pitch=reach?Math.atan2(z,reach):Math.PI/2
  const sx=Math.sin(-pitch/2),cx=Math.cos(-pitch/2)
  const sy=Math.sin((Math.PI+yaw)/2),cy=Math.cos((Math.PI+yaw)/2)
  return [cy*sx,sy*cx,-sy*sx,cy*cx]
}
const linearColor=color=>color.slice(1).match(/../g).map(v=>parseInt(v,16)/255)
  .map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4)
// The same conversion places mesh vertices and light anchors in metres,
// with Y up and +Z facing the viewer of the front elevation.
const gltfPoint=([x,y,z])=>[x/1000,z/1000,y/1000]
function glb(o){
  const {vertices,triangles}=mesh(o),color=hex(o.color,'#94afc1'),png=texture(o,color),glow=texture(o,color,true)
  const pos=[],uv=[],normals=[]
  for(const [a,b,c] of triangles){
    // Reverse winding after exchanging Y and Z.
    const tri=[a,c,b].map(i=>vertices[i])
    const points=tri.map(gltfPoint)
    const u=points[1].map((x,k)=>x-points[0][k]),v=points[2].map((x,k)=>x-points[0][k])
    const n=u.map((_,i)=>next(u,i)*next(v,i+1)-next(u,i+1)*next(v,i))
    const normal=n.map(x=>x/Math.hypot(...n))
    const face=n[2]?(n[2]>0?'front':'back'):sideName(n[1],n[0])
    for(let i=0;i<3;i++){
      const [x,y,z]=tri[i]
      pos.push(...points[i]);normals.push(...normal)
      if(png){
        const depth=y/o.depthMm+.5
        uv.push(...uvPoint(face,face==='left'||face==='right'?depth:x/o.widthMm+.5,
          face==='top'?depth:1-z/o.heightMm,!!o.faces))
      }
    }
  }
  const chunks=[],bufferViews=[],accessors=[],attributes={}
  let size=0
  function append(data){
    const index=bufferViews.length
    bufferViews.push({buffer:0,byteOffset:size,byteLength:data.byteLength})
    size+=data.byteLength
    chunks.push(data)
    return index
  }
  function attribute(key,data,type){
    attributes[key]=accessors.length
    const floats=new Float32Array(data)
    const a={bufferView:append(floats),componentType:5126,count:pos.length/3,type}
    if(key==='POSITION'){
      const bounds=fn=>[0,1,2].map(k=>fn(...floats.filter((_,i)=>i%3===k)))
      a.min=bounds(Math.min);a.max=bounds(Math.max)
    }
    accessors.push(a)
  }
  attribute('POSITION',pos,'VEC3')
  attribute('NORMAL',normals,'VEC3')
  const pbr={metallicFactor:0,roughnessFactor:.85}
  const model={asset:{version:'2.0',generator:'Open Urban Atlas'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes,material:0}]}],materials:[{pbrMetallicRoughness:pbr}],accessors,bufferViews}
  if(o.lights?.length){
    // Unmodified lamps keep the historical glTF defaults (white, 1 cd).
    const ext='KHR_lights_punctual'
    const lights=[]
    model.extensionsUsed=[ext]
    model.extensions={[ext]:{lights}}
    model.nodes[0].children=o.lights.map((_,light)=>{
      const profile=lightProfile(o,light)
      const {x,y,z,gain,color,directed,reach,radius}=profile
      const node={translation:gltfPoint([x,y,z]),extensions:{[ext]:{light}}}
      const lamp={type:directed?'spot':'point'}
      if(color)lamp.color=linearColor(color)
      if(gain!==1)lamp.intensity=gain
      if(directed){
        node.rotation=spotRotation(profile)
        const distance=Math.hypot(z,reach)
        lamp.spot={outerConeAngle:Math.atan2(radius,distance)}
        lamp.range=(distance+radius)/1000
      }
      lights.push(lamp)
      return model.nodes.push(node)-1
    })
  }
  if(png){
    attribute('TEXCOORD_0',uv,'VEC2')
    model.images=[{mimeType:'image/png',bufferView:append(png)}]
    model.samplers=[{wrapS:33071,wrapT:33071,magFilter:9729,minFilter:9729}]
    model.textures=[{sampler:0,source:0}]
    pbr.baseColorTexture={index:0}
    if(glow){
      model.images.push({mimeType:'image/png',bufferView:append(glow)})
      model.textures.push({sampler:0,source:1})
      Object.assign(model.materials[0],{emissiveTexture:{index:1},emissiveFactor:[1,1,1]})
    }
  }else{
    pbr.baseColorFactor=linearColor(color).concat(1)
  }
  model.buffers=[{byteLength:size}]
  const json=new TextEncoder().encode(JSON.stringify(model))
  const align=n=>Math.ceil(n/4)*4,j=align(json.length),b=align(size)
  const header=new Uint32Array([0x46546c67,2,28+j+b,j,0x4e4f534a])
  return new Blob([header,json,new Uint8Array(j-json.length).fill(32),new Uint32Array([b,0x004e4942]),
    ...chunks,new Uint8Array(b-size)],{type:'model/gltf-binary'})
}

root.AtlasExtrude={valid,bands,eaves,doorway,pieces,map,unmap,spot,unspot,kept,splitEdge,contour,mesh,draw,faces,glb,patches,slices,repeatLayout,lightProfile,roomLight}
})(globalThis)
