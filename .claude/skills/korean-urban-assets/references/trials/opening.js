/* eslint-disable */
// Trial. Proves that an opening is a few faces painted at one ground level: -2 is before all ground,
// so a road across it becomes the bridge; 4.2 is on top of a sidewalk that nothing crosses (level).
// What stands in it is clipped at the near edge; its part above the street is painted once more.
()=>{
const B=AtlasBearing,L=AtlasLevels,O=AtlasOverpass,BIG=60000
function hull(points){
 const pts=[...points].sort((a,b)=>a[0]-b[0]||a[1]-b[1])
 const half=list=>{
  const out=[]
  for(const p of list){
   while(out.length>1){const [a,b]=out.slice(-2);if((b[0]-a[0])*(p[1]-a[1])-(b[1]-a[1])*(p[0]-a[0])>0)break;out.pop()}
   out.push(p)
  }
  return out.slice(0,-1)
 }
 return half(pts).concat(half(pts.reverse()))
}
window.spikeCuts=[];window.spikeSolids=[];window.spikeOwnsSolids=true
const prior=window.AtlasSpike
let serial=0
window.AtlasSpike=(list,view,{flatProject,scene,Ink})=>{
 if(prior)list=prior(list,view,{flatProject,scene,Ink})
 if(!spikeCuts.length&&!spikeSolids.length)return list
 const S=q=>flatProject(q,view),d=pts=>'M'+pts.map(p=>p.map(v=>v.toFixed(1)).join(' ')).join('L')+'Z'
 const [dx,dy]=B.camera(view),eye=[dx,dy,B.g/B.h],style=scene.style
 const unit=(p,ground=5)=>{
  const angle=B.normal(view+B.angle(p)),[x,y]=S(p.position),shape=O.draw(p,angle,p.tint?{...style,...p.tint}:style,Ink.effective(scene,'crossing.footbridge')),[a,b,w,h]=shape.box
  return {...p,x,y,angle,ground,depth:y+p.position[2]*B.h,html:shape.html,trans:'translate('+x+' '+y+')',box:[x+a,y+b,w,h]}
 }
 const solids=spikeSolids.map(s=>unit({instanceId:s.id,owner:s.id,code:'crossing.footbridge',options:{},rotation:s.rotation||0,position:s.position,solid:s.solid,art:s.art,tint:s.tint}))
 let out=list.concat(solids.filter(p=>!p.instanceId.startsWith('under-'))),under=[]
 for(const cut of spikeCuts){
  const at=([x,y,z])=>{const [u,v]=B.rot([x,y,0],cut.rotation||0);return [u+cut.position[0],v+cut.position[1],z]}
  const inside=p=>{const [x,y]=B.rot([p[0]-cut.position[0],p[1]-cut.position[1],0],-(cut.rotation||0));return cut.has(x,y)}
  const rim=cut.rim.map(at).map(S),open=cut.sheet?cut.sheet.map(at).map(S):hull(rim),far=cut.reach?cut.reach.map(at).map(S):rim,swept=hull(far.concat(far.map(([x,y])=>[x,y-BIG])))
  const level=cut.level??-2,id='cut'+(++serial),clip=(name,ring)=>'<clipPath id="'+id+name+'"><path d="'+d(ring)+'"/></clipPath>'
  const mid=at([...cut.middle,1500]);let faces=''
  const shown=cut.faces.map(f=>({...f,ring:f.ring.map(at)})).filter(f=>{
   const [a,b,c]=f.ring,u=b.map((v,i)=>v-a[i]),w=c.map((v,i)=>v-a[i])
   let n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]]
   const dot=(p,q)=>p[0]*q[0]+p[1]*q[1]+p[2]*q[2]
   // A face looks towards the middle of the opening, unless it says where it looks (a quay looks at the water).
   if(dot(n,f.out?[...B.rot([f.out[0],f.out[1],0],cut.rotation||0).slice(0,2),0]:mid.map((v,i)=>v-a[i]))<0)n=n.map(v=>-v)
   return dot(n,eye)>1e-6
  }).sort((a,b)=>{const k=f=>f.ring.reduce((s,q)=>s+q[0]*dx+q[1]*dy,0)/f.ring.length;return (a.layer||0)-(b.layer||0)||k(a)-k(b)})
  for(const f of shown){
   faces+='<path d="'+d(f.ring.map(S))+'" fill="'+f.fill+'" stroke="'+style.innerStroke+'" stroke-width="'+(f.edge??26)+'" stroke-linejoin="round"/>'
   for(const line of f.lines||[])faces+='<path d="M'+line.map(at).map(S).map(p=>p.map(v=>v.toFixed(1)).join(' ')).join('L')+'" fill="none" stroke="'+(f.lineColor||style.innerStroke)+'" stroke-width="'+(f.lineWidth||18)+'" stroke-linecap="round"/>'
  }
  under.push({instanceId:id,owner:id,code:'crossing.footbridge',options:{},position:[...cut.position,0],ground:level,depth:0,trans:'translate(0 0)',
   html:clip('o',open)+'<g clip-path="url(#'+id+'o)">'+faces+'</g><path d="'+d(open)+'" fill="none" stroke="'+style.outerStroke+'" stroke-width="'+(cut.edge??46)+'" stroke-linejoin="round"/>',
   box:[Math.min(...open.map(p=>p[0])),Math.min(...open.map(p=>p[1])),1,1]})
  // Things that stand in the cut, together with the decks over it.
  const low=out.filter(p=>p.ground>=5&&!p.solid&&p.position[2]<-50&&inside(p.position))
  out=out.filter(p=>!low.includes(p))
  const decks=solids.filter(p=>p.instanceId.startsWith('under-'))
  const inked=p=>'<g transform="'+p.trans+'">'+(p.html||'<use href="#'+p.key+'"/>')+'</g>'
  L.order(low.concat(decks).sort((a,b)=>a.depth-b.depth)).forEach((p,i)=>under.push({...p,solid:undefined,ground:level+.5,depth:i,trans:'translate(0 0)',
   html:clip('s'+i,swept)+'<g clip-path="url(#'+id+'s'+i+')">'+inked(p)+'</g>'}))
  low.forEach((p,i)=>{
   const dims=ATLAS.items[p.code].design.dimensions,top=p.position[2]+dims[2]
   if(top+Math.abs(p.slope||0)*dims[0]/2<=0)return
   // Outline of the part above street level, taken from the volume itself.
   const tree=p.code.startsWith('landscape.'),boxes=tree?[[500,500,0]]:[[dims[0]*1.1,dims[1]*1.1,0]]
   // A crown is round: a box around it would reach down over the trunk.
   const crown=[]
   if(tree)for(let a=0;a<12;a++)for(let b=0;b<=6;b++){
    const u=a*Math.PI/6,v=b*Math.PI/6-Math.PI/2,r=dims[0]*.62,k=dims[2]*.42
    crown.push(S([p.position[0]+r*Math.cos(u)*Math.cos(v),p.position[1]+r*Math.sin(u)*Math.cos(v),Math.max(0,p.position[2]+dims[2]*.64+k*Math.sin(v))]))
   }
   const rings=boxes.map(([w,h,z0])=>{
    const pts=[]
    for(let i=0;i<=16;i++)for(const y of [-h/2,h/2]){
     const x=w*(i/16-.5),[u,v]=B.rot([x,y,0],B.angle(p)),lift=(p.slope||0)*x
     const z1=top+lift+(p.slope?40:300),low=Math.max(z0,p.position[2]+lift)
     if(z1>low)pts.push(S([p.position[0]+u,p.position[1]+v,low]),S([p.position[0]+u,p.position[1]+v,z1]))
    }
    return hull(pts)
   }).concat(tree?[hull(crown)]:[])
   out.push({...p,instanceId:p.instanceId+'/up',above:-p.position[2],trans:'translate(0 0)',
    html:'<clipPath id="'+id+'u'+i+'"><path d="'+rings.map(d).join('')+'"/></clipPath><g clip-path="url(#'+id+'u'+i+')">'+inked(p)+'</g>'})
  })
 }
 return out.concat(under)
}
}
