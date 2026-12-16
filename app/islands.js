// Optional channelization at rounded corners. These are derived drawing
// suggestions, not legal thresholds, swept-path checks or median refuges.
(function(global){
'use strict'
const R=global.Recipes,G=global.AtlasGround,S=global.AtlasStriping
const height=150
const key=(ids,sx,sy)=>ids.join('/')+'/traffic-island/'+sx+'/'+sy

// Round the three noses inside the original triangle. All vertices, including
// the control points, stay on the clear side of the turning channel.
function rounded(lo,w,d){
 const v=[[lo,lo],[lo+w,lo],[lo,lo+d]],points=[]
 for(let i=0;i<3;i++){
  const p=v[i],cut=Math.min(Math.min(w,d)*.2,i===0?320:720)
  const toward=q=>{
   const k=cut/Math.hypot(q[0]-p[0],q[1]-p[1])
   return p.map((a,j)=>a+(q[j]-a)*k)
  }
  const a=toward(v[(i+2)%3]),b=toward(v[(i+1)%3])
  for(let j=0;j<=5;j++){
   const t=j/5,u=1-t
   points.push(p.map((n,k)=>u*u*a[k]+2*t*u*n+t*t*b[k]))
  }
 }
 return points
}

function plan(objects,layout){
 const list=[],byId=new Map(objects.map(o=>[o.instanceId,o]))
 const network=layout?.network
 let blocks
 const enabled=o=>o&&o.options?.trafficIslands!==false&&S.lanes((o.options?.roadWidthMm||7200)/2)>=3
 function add({x,y,z,sx,sy,r,ids},limit=5000){
  // Coordinates u,v increase away from the intersection on either axis.
  // Reserve the two inner lanes plus a 500 mm offset on each approach.
  // The line u+v=lo+hi is tangent to a circle about (r,r) outside the
  // curb return by 3.6 m. Clip long islands before the crossing approach.
  const lo=-2700,hi=Math.min(limit,2*r-Math.SQRT2*(r+3600)-lo)
  if(hi-lo<2600)return
  // Each approach can limit its own local axes. Taking the tighter
  // limit keeps both road settings intact when the other one changes.
  const size=axis=>(hi-lo)*Math.min(...ids.map(id=>{
   const o=byId.get(id),along=(o.rotation%180?1:0)===axis
   return o.options[along?'islandLengthPct':'islandWidthPct']??100
  }))/100
  const w=size(0),depth=size(1)
  // A road already clips the paving beneath its return. For everything
  // else, test the actual proposed triangle against the object's plan box.
  blocks??=objects.flatMap(o=>{
   const id=o.instanceId
   if(network?.covered?.has(id))return []
   const clipped=network?.masks?.has(id)||network?.curves?.has(id)
   return [{id,z:o.position[2],box:global.AtlasConstraints.bounds(o),clipped}]
  })
  for(const b of blocks){
   if(ids.includes(b.id)||b.z<z||b.z>=z+height||b.clipped&&ids.length===2)continue
   const [a,c,d,e]=b.box
   const u=sx*((sx>0?a:d)-x),v=sy*((sy>0?c:e)-y)
   if(u+d-a>=lo&&v+e-c>=lo&&Math.max(0,u-lo)/w+Math.max(0,v-lo)/depth<=1)return
  }
  const world=([u,v])=>[x+sx*u,y+sy*v,z]
  const center=lo+(w+depth-Math.hypot(w,depth))/2
  const points=rounded(lo,w,depth).map(world)
  if(sx*sy<0)points.reverse()
  const owner=ids[0],instanceId=key(ids,sx,sy)
  list.push({owner,instanceId,ids,position:world([center,center]),points})
 }
 for(const o of objects){
  if(o.code!==R.junction||!enabled(o))continue
  const g=G.settings(o)
  if(g.corner!=='round'||g.diagonal||g.arms?.some(a=>a.diagonalEnabled))continue
  const [cx,cy,z]=o.position
  for(let i=0;i<4;i++){
   const [sx,sy]=R.rot([1,1],o.rotation+i*90)
   const edge=j=>{
    const a=g.arms?.[j]
    return a&&!a.enabled?Infinity:(a?.center??g.center)-g.h-(a?.widthMm??g.w)/2
   }
   add({x:cx+sx*g.h,y:cy+sy*g.h,z,sx,sy,r:g.r,ids:[o.instanceId]},
    Math.min(edge(i),edge((i+1)%4))-500)
  }
 }
 if(network){
  const junctions=new Set(network.nodes.filter(n=>!n.scramble&&n.kind!=='bend'&&n.ids.every(id=>enabled(byId.get(id)))).map(n=>n.ids.join('/')))
  for(const corner of network.corners)if(junctions.has(corner.ids.join('/')))add(corner)
 }
 return list
}

// Mark only the approach feeding a visible island. Never write derived
// arrows to scene options or the cached ground contact plan.
function attach(o,islands){
 const has=id=>islands.some(i=>i.instanceId===id)
 if(o.code===R.junction){
  const islandArms=[0,90,180,270].map(turn=>{
   const [sx,sy]=R.rot([1,-1],o.rotation+turn)
   return has(key([o.instanceId],sx,sy))
  })
  if(islandArms.some(Boolean))return {...o,options:{...o.options,islandArms}}
 }
 if(o.code===R.crossing&&o.approaches){
  const approaches=o.approaches.map(a=>a.rightCorner&&has(key(...a.rightCorner))?{...a,rightOnly:true}:a)
  return {...o,approaches}
 }
 return o
}

// Generate in plan coordinates so changing either dimension preserves
// circular ends, the 150 mm kerb and the size of the paving joints.
function capsule(item,project,view,style,ink){
 const {position,rotation,options}=item
 const [w,d]=G.islandAxes.map(a=>(options[a.key]??a.length)/2)
 const r=Math.min(w,d),a=w-r,b=d-r
 const world=(u,v)=>R.rot([u,v,0],rotation).map((x,i)=>position[i]+x)
 function contour(radius){
  const points=[]
  for(let i=0;i<4;i++)for(let j=0;j<=9;j++){
   const t=(i+j/9)*Math.PI/2
   points.push(world((i===0||i===3?a:-a)+radius*Math.cos(t),(i<2?b:-b)+radius*Math.sin(t)))
  }
  return points
 }
 const shape=draw({...item,points:contour(r),inset:contour(r-150)},project,view,style,ink)
 const xy=(u,v)=>project(world(u,v),view).map((n,i)=>+(n-(i?height:0)).toFixed(2)).join(' ')
 const span=(x,max)=>Math.sqrt(Math.max(0,(r-150)**2-Math.max(0,Math.abs(x)-max)**2))
 let joints=''
 for(let y=150-d,row=0;y<d-150;y+=300,row++){
  const end=Math.min(d-150,y+300),edge=a+span(y,b)
  if(row)joints+='M'+xy(-edge,y)+'L'+xy(edge,y)
  for(let x=150-w+(row%2?300:600);x<w-150;x+=600){
   const t=b+span(x,a),u=Math.max(-t,y),v=Math.min(t,end)
   if(v>u)joints+='M'+xy(x,u)+'L'+xy(x,v)
  }
 }
 const lines='<path d="'+joints+'" fill="none" stroke="'+style.sharedSeam+'" stroke-width="'+Math.min(12,ink.innerWidth)+'"/>'
 return {...shape,...item,angle:(view+rotation)%360,html:shape.html+lines}
}
function draw(island,project,view,style,ink){
 const {instanceId,owner,position,points}=island
 const [x,y]=project(position,view),base=points.map(p=>project(p,view))
 const top=base.map(([u,v])=>[u,v-height])
 // Follow the far edge at curb height and the near edge at ground level.
 const xs=base.map(p=>p[0]),ys=base.map(p=>p[1])
 const a=Math.min(...xs),b=Math.max(...xs),c=Math.min(...ys)-height,d=Math.max(...ys)
 const i=xs.indexOf(a),j=xs.indexOf(b)
 const chain=(pts,l,r)=>l<=r?pts.slice(l,r+1):[...pts.slice(l),...pts.slice(0,r+1)]
 const rim=chain(top,i,j).concat(chain(base,j,i))
 const inset=island.inset?island.inset.map(p=>{const [u,v]=project(p,view);return [u,v-height]}):
  top.map(([u,v])=>[x+.82*(u-x),y-height+.82*(v-y+height)])
 const polygon=(pts,fill,stroke,width)=>'<polygon points="'+pts.map(([u,v])=>+u.toFixed(2)+' '+ +v.toFixed(2)).join(' ')+
  '" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+width+'"/>'
 const curb=ink.fill||style.curbFill,pad=Math.max(ink.innerWidth,ink.outerWidth)
 const html='<g data-ground="traffic-island" stroke-linejoin="round">'+
  polygon(rim,curb,ink.outerStroke,ink.outerWidth)+polygon(top,curb,ink.innerStroke,ink.innerWidth)+
  polygon(inset,ink.fill||style.sidewalkFill,ink.innerStroke,ink.innerWidth*.65)+'</g>'
 return {instanceId,owner,position,code:'road.island',options:{},rotation:0,ground:2.5,depth:y+position[2],
  x,y,html,box:[a-pad,c-pad,b-a+2*pad,d-c+2*pad],trans:'translate(0 0)'}
}
global.AtlasIslands={plan,attach,draw,capsule}
})(globalThis)
