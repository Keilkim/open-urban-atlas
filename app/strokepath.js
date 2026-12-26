// A freehand path becomes a few straight legs along the plan axes. The first
// leg starts at the press and the last one ends at the hand. A line that was
// drawn straight stays straight, along the nearer axis. Only a turn of the hand,
// or a street that waits beside its end, makes a corner.
(function(root){
'use strict'
// The hand may drift this far to the side of a long straight line.
const SLOPE=.15
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x))

// Douglas-Peucker. Keep only the points that shape the path, by index.
function corners(path,slack){
 if(path.length<3)return path.map((_,i)=>i)
 const keep=new Set([0,path.length-1]),stack=[[0,path.length-1]]
 while(stack.length){
  const [i,j]=stack.pop(),[x,y]=path[i],dx=path[j][0]-x,dy=path[j][1]-y,q=dx*dx+dy*dy
  let far=slack,at=0
  for(let k=i+1;k<j;k++){
   const t=q?clamp(((path[k][0]-x)*dx+(path[k][1]-y)*dy)/q,0,1):0
   const d=Math.hypot(path[k][0]-x-t*dx,path[k][1]-y-t*dy)
   if(d>far){far=d;at=k}
  }
  if(at){keep.add(at);stack.push([i,at],[at,j])}
 }
 return [...keep].sort((a,b)=>a-b)
}
const simplify=(path,slack)=>corners(path,slack).map(i=>path[i])

// A way out that comes straight back over itself adds nothing, however far it
// went. Leave it out, so that the hand can wander off and return.
function settled(path,slack){
 const near=([x,y],a,b)=>{
  const dx=b[0]-a[0],dy=b[1]-a[1],t=clamp(((x-a[0])*dx+(y-a[1])*dy)/(dx*dx+dy*dy||1),0,1)
  return Math.hypot(x-a[0]-t*dx,y-a[1]-t*dy)<slack
 }
 const returns=([a,b,c])=>{
  const u=[b[0]-a[0],b[1]-a[1]],v=[c[0]-b[0],c[1]-b[1]]
  return u[0]*v[0]+u[1]*v[1]< -.7*Math.hypot(...u)*Math.hypot(...v)&&(near(c,a,b)||near(a,b,c))
 }
 for(;;){
  const at=corners(path,slack),kept=[]
  for(const i of at){
   kept.push(i)
   while(kept.length>2&&returns(kept.slice(-3).map(i=>path[i])))kept.splice(-2,1)
  }
  if(kept.length===at.length)return {path,at}
  const next=new Map(at.map((i,k)=>[i,at[k+1]]))
  path=kept.flatMap((i,k)=>next.get(i)===kept[k+1]?path.slice(i,kept[k+1]):[path[i]])
 }
}

// The line most of a piece was drawn on, weighted by the distance covered.
function median(rows){
 const total=rows.reduce((sum,[,w])=>sum+w,0)
 let sum=0
 for(const [n,w] of rows.sort((a,b)=>a[0]-b[0]))if((sum+=w)>=total/2)return n
}
const line=(path,u,i,j)=>median(path.slice(i,j).map((p,k)=>{
 const q=path[i+k+1]
 return [(p[1-u]+q[1-u])/2,Math.abs(q[u]-p[u])+1e-6]
}))

// Which side of its chord a piece was drawn on: 1 if a corner taken along X
// first lies there, -1 for Y first and 0 for a line without a clear bulge.
function bulge(path,i,j,tolerance){
 const p=path[i],q=path[j],d=[q[0]-p[0],q[1]-p[1]],span=Math.hypot(...d)
 let area=0,length=0
 for(let k=i+1;k<=j;k++){
  const w=Math.hypot(path[k][0]-path[k-1][0],path[k][1]-path[k-1][1])
  const [x,y]=[0,1].map(n=>(path[k][n]+path[k-1][n])/2-p[n])
  area+=w*(d[0]*y-d[1]*x)/span
  length+=w
 }
 const bow=length?area/length:0
 return Math.abs(bow)>Math.max(tolerance/3,span*.07)?-Math.sign(bow)*Math.sign(d[0]*d[1]):0
}

// A real corner turns within about one strip. A point on a wide curve doesn't.
function sharp(path,at,reach){
 const [x,y]=path[at]
 const arm=step=>{
  let k=at
  do k+=step
  while(path[k+step]&&Math.hypot(path[k][0]-x,path[k][1]-y)<reach)
  return [path[k][0]-x,path[k][1]-y]
 }
 const a=arm(-1),b=arm(1)
 return a[0]*b[0]+a[1]*b[1]>-.8*Math.hypot(...a)*Math.hypot(...b)
}

// Follow every corner the hand made with as few bends as possible. A piece
// close to an axis takes that axis. A slanted piece takes both, and the turn
// goes where its neighbours, the drawn bulge or the streets at the ends want
// it. One piece may span a whole curve, but never a corner.
function moves(path,at,{tolerance,lead,arrive,last}){
 const end=at.length-1
 const pieces=(from,to)=>{
  const i=at[from],j=at[to],p=path[i],q=path[j],d=[q[0]-p[0],q[1]-p[1]],size=d.map(Math.abs)
  const inner=at.slice(from+1,to).map(k=>path[k])
  const side=bulge(path,i,j,tolerance),options=[]
  // Only a stroke without any corner may drift with its length. Between two
  // corners a drift moves one of them. The shape that is already on screen
  // keeps a small advantage.
  const whole=from===0&&to===end,ease=whole&&last?last.length===1?1.1:last.length===2?.85:1:1
  for(const u of [0,1]){
   const n=line(path,u,i,j),limit=ease*Math.max(tolerance,whole?SLOPE*size[u]:0)
   const bump=inner.reduce((far,v)=>{
    const t=d[u]?(v[u]-p[u])/d[u]:0,on=clamp(t,0,1)
    return Math.max(far,Math.abs(v[1-u]-p[1-u]-d[1-u]*on)+Math.abs(v[u]-p[u]-d[u]*on))
   },0)
   const turned=whole&&last?.length===1&&last[0].u!==u?1.3:1
   options.push({cost:turned*Math.max(size[1-u]*tolerance/limit,bump),list:[{u,d:d[u],n,w:size[u],a:p[u],b:q[u],i,j}]})
   if(!size[0]||!size[1])continue
   let cost=tolerance
   if(side)cost+=side===(u?-1:1)?0:tolerance*.6
   if(from===0&&lead!==null&&lead!==u)cost+=tolerance*.3
   if(to===end&&arrive!==null&&arrive===u)cost+=tolerance*.2
   if(from===0&&last?.length>1&&last[0].u!==u)cost+=tolerance*.1
   if(u!==(size[1]>size[0]*1.3?1:0))cost+=tolerance*.05
   // Cutting across a wide curve is fine as long as it stays between its ends
   // and bulges towards the corner. The other half of an S needs its own.
   const away=(d[0]*d[1]>0?1:-1)*(u?1:-1)/Math.hypot(...d)
   cost+=inner.reduce((far,v)=>{
    const out=[0,1].map(i=>Math.max(0,Math.min(p[i],q[i])-v[i],v[i]-Math.max(p[i],q[i])))
    const back=away*(d[1]*(v[0]-p[0])-d[0]*(v[1]-p[1]))
    return Math.max(far,Math.hypot(...out)+.15*Math.min(Math.abs(v[1-u]-p[1-u]),Math.abs(v[u]-q[u]))+Math.max(0,back-tolerance/4))
   },0)
   options.push({cost,list:[{u,d:d[u],n:p[1-u],w:size[u]/2,a:p[u],b:q[u],i,j,split:true},
    {u:1-u,d:d[1-u],n:q[u],w:size[1-u]/2,a:p[1-u],b:q[1-u],i,j,split:true}]})
  }
  return options
 }
 const best=[new Map([['',{cost:0,list:[]}]])]
 for(let to=1;to<=end;to++){
  best[to]=new Map()
  for(let from=to-1;from>=0&&from>=to-8;from--){
   if(from<to-1&&sharp(path,at[from+1],tolerance))break
   for(const {cost,list} of pieces(from,to))for(const way of best[from].values()){
    const prev=way.list.at(-1),tail=list.at(-1)
    // Coming back beside the way out takes two bends.
    const turns=!prev?0:prev.u!==list[0].u?1:prev.d*list[0].d<0&&Math.abs(prev.n-list[0].n)>=tolerance?2:0
    let total=way.cost+cost+turns*tolerance
    // A turn may be put on either side of a slanted piece. The side that runs
    // over an earlier part of the stroke would cut a corner off the drawing.
    for(const t of list)for(const e of way.list)if(t.u===e.u&&(t.split||e.split)&&Math.abs(t.n-e.n)<tolerance)
     total+=Math.max(0,Math.min(Math.max(t.a,t.b),Math.max(e.a,e.b))-Math.max(Math.min(t.a,t.b),Math.min(e.a,e.b)))
    const id=tail.u+'/'+Math.sign(tail.d)+'/'+!!tail.split
    if(total<(best[to].get(id)?.cost??Infinity))best[to].set(id,{cost:total,list:way.list.concat(list)})
   }
  }
 }
 return [...best[end].values()].sort((a,b)=>a.cost-b.cost)[0].list
}

function trace(drawn,{width,slack=0,lead=null,arrive=null,last=null}){
 const tolerance=Math.max(width/2,slack),{path,at}=settled(drawn,tolerance),p=path[0],q=path.at(-1)
 const legs=[]
 for(const {u,d,n,w,i,j} of moves(path,at,{tolerance,lead,arrive,last})){
  const prev=legs.at(-1)
  // Out and back on one axis is either a correction or a narrow U. Going back
  // over the line shortens it. Coming back beside it adds a second side.
  if(prev?.u===u&&(prev.d*d>=0||Math.abs(median(prev.rows)-n)<tolerance)){
   prev.rows.push([n,w+1e-6]);prev.d+=d;prev.j=j
  }else{
   if(prev?.u===u)legs.push({u:1-u,d:0,rows:[]})
   legs.push({u,d,rows:[[n,w+1e-6]],i,j})
  }
 }
 // A narrow U turns where the hand was farthest out on these two sides. Another
 // part of the same stroke may well reach farther.
 for(const [i,leg] of legs.entries())leg.n=leg.rows.length?median(leg.rows):
  turning(path.slice(legs[i-1].i,legs[i+1].j+1),legs[i-1])
 const a=i=>i?legs[i-1].n:p[legs[0].u],b=i=>i<legs.length-1?legs[i+1].n:q[legs[i].u]
 const pin=()=>{
  legs[0].n=p[1-legs[0].u]
  if(legs.length>1)legs.at(-1).n=q[1-legs.at(-1).u]
 }
 pin()
 // Making room for one side can undo another. Settle for a few rounds only.
 for(let changed=true,round=0;changed&&legs.length>1&&round<24;round++){
  changed=false
  // A hook at either end that is shorter than the strip is wide is a slip.
  if(Math.abs(b(0)-a(0))<tolerance*.85){
   legs.shift();pin()
   changed=true
   continue
  }
  if(Math.abs(b(legs.length-1)-a(legs.length-1))<tolerance*.85){
   legs.pop();pin()
   changed=true
   continue
  }
  // Two parallel legs need a full strip between their centre lines.
  for(let i=1;i<legs.length-1;i++){
   const one=legs[i-1],two=legs[i+1],gap=two.n-one.n
   if(Math.abs(gap)>=width-1e-6)continue
   const back=(b(i-1)-a(i-1))*(b(i+1)-a(i+1))<0
   if(back&&Math.abs(gap)>=tolerance){
    // A narrow U keeps its shape. Its later side moves out to clear the
    // other, never by more than keeps the hand on the strip.
    if(i>1&&i+1===legs.length-1)one.n=two.n-Math.sign(gap)*width
    else two.n=one.n+Math.sign(gap)*width
    changed=true
    continue
   }
   const long=Math.abs(b(i+1)-a(i+1))>Math.abs(b(i-1)-a(i-1))
   const n=i===1?one.n:i===legs.length-2||long?two.n:one.n
   legs.splice(i-1,3,{u:one.u,n})
   changed=true
   break
  }
  if(changed)continue
  // Coming back over an earlier leg of the same stroke means the same street.
  for(let j=2;j<legs.length;j++)for(let i=0;i<j-1;i++){
   if(legs[i].u!==legs[j].u||legs[i].n===legs[j].n||Math.abs(legs[i].n-legs[j].n)>=width/2)continue
   if(Math.max(a(j),b(j))<Math.min(a(i),b(i))||Math.min(a(j),b(j))>Math.max(a(i),b(i)))continue
   legs[j].n=legs[i].n
   changed=true
  }
 }
 // While the hand has hardly moved there is no direction to change.
 if(legs.length===1&&last?.length===1&&Math.hypot(q[0]-p[0],q[1]-p[1])<slack/2)legs[0]={u:last[0].u,n:p[1-last[0].u]}
 return legs.map(({u,n},i)=>({u,n,a:a(i),b:b(i)}))
}

// How far the hand went from the nearest leg.
const stray=(path,legs)=>path.reduce((far,p)=>Math.max(far,legs.reduce((near,{u,n,a,b})=>
 Math.min(near,Math.hypot(p[1-u]-n,p[u]-clamp(p[u],Math.min(a,b),Math.max(a,b)))),Infinity)),0)

// A closed loop has no beginning. Its corners belong where the hand turned, not
// where it happened to start, so look at it from every side and keep the
// plainest shape. The first and the last leg then meet in a corner as well.
function ring(drawn,{width,slack=0}){
 const tolerance=Math.max(width/2,slack)
 // A few evenly spread points are enough to tell the sides apart.
 const path=simplify(drawn,width/48).flatMap((p,i,all)=>{
  const q=all[i+1],n=q?Math.ceil(Math.hypot(q[0]-p[0],q[1]-p[1])/tolerance):1
  return Array.from({length:n},(_,k)=>k?p.map((v,j)=>v+(q[j]-v)*k/n):p)
 })
 const at=corners(path,tolerance),far=[]
 for(const [k,i] of at.slice(0,-1).entries()){
  const j=at[k+1],long=Math.hypot(path[j][0]-path[i][0],path[j][1]-path[i][1])
  far.push([long,i+j>>1],[long*.9,i])
 }
 let best=null
 for(const [,k] of far.sort((a,b)=>b[0]-a[0]).slice(0,8)){
  if(!k)continue
  const legs=trace([...path.slice(k),...path.slice(0,k+1)],{width,slack}),head=legs[0],tail=legs.at(-1)
  if(legs.length<5||head.u!==tail.u||(head.b-head.a)*(tail.b-tail.a)<=0)continue
  legs.pop()
  head.a=tail.a
  if(legs.some((leg,i)=>Math.abs(leg.n-legs[(i+2)%legs.length].n)<width-1e-6))continue
  const cost=legs.length*tolerance+stray(path,legs)
  if(!best||cost<best.cost)best={cost,legs}
 }
 return best?.legs
}

// Nearly between the axes the direction that is already on screen, or that of the
// street it leaves, stays: a trembling hand must not make the strip jump.
function direct(drawn,{width,slack=0,lead=null,arrive=null,last=null}){
 if(arrive!==null)return null
 const tolerance=Math.max(width/2,slack),{path,at}=settled(drawn,tolerance)
 if(at.length!==2||bulge(path,0,path.length-1,tolerance))return null
 const p=path[0],q=path.at(-1),size=[0,1].map(i=>Math.abs(q[i]-p[i])),held=last?.length===1?last[0].u:lead
 const u=held!==null&&size[held]*1.3>=size[1-held]?held:size[1]>size[0]?1:0
 return [{u,n:p[1-u],a:p[u],b:q[u]}]
}

// `width` is the strip being drawn and `slack` the reach of an unsteady hand,
// both in plan mm. `lead` and `arrive` name the axis the first or last leg
// should take when the path itself does not decide, for example to leave a
// street at a right angle. `last` is the previous result of the same stroke.
// A stroke that ends within `close` of its start is a loop.
function route(drawn,options){
 const plain=direct(drawn,options)
 if(plain)return plain
 const {width,close=0,lead=null,arrive=null}=options,p=drawn[0],q=drawn.at(-1)
 const loop=close&&lead===null&&arrive===null&&p.every((n,i)=>Math.abs(q[i]-n)<=close&&
  Math.max(...drawn.map(v=>v[i]))-Math.min(...drawn.map(v=>v[i]))>=width)
 return loop&&ring(drawn,options)||trace(drawn,options)
}
function turning(path,{u,d}){
 let far=-Infinity
 for(const p of path)far=Math.max(far,Math.sign(d)*p[u])
 return Math.sign(d)*far
}
root.AtlasStrokePath={route,simplify,settled}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasStrokePath
})(globalThis)
