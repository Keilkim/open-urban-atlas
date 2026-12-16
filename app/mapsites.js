// Sites share the street survey's millimetre plane. A click binds the
// outline to a face. A drag makes an independent, editable local lot.
globalThis.AtlasMapSites=(()=>{
'use strict'
const integer=p=>p.slice(0,2).map(n=>Math.round(n)+0)
const contour=ring=>ring.map(integer).filter(([x,y],i,r)=>x!==r.at(i-1)[0]||y!==r.at(i-1)[1])
const contains=(s,p)=>AtlasMapShapes.contains(s.points,p)&&!s.holes?.some(h=>AtlasMapShapes.contains(h,p))
const deg=angle=>angle*Math.PI/180
const hint='길 안쪽을 누르면 구역 전체가 채워져요. 일부만 깔려면 길이나 건물 방향을 따라 끌어 보세요.'
function face(shapes,seed,bounds){
 return AtlasMapBlocks.face(shapes,seed)||(bounds&&AtlasMapBlocks.atCrop(shapes,seed,bounds))
}
function fromFace(block){
 const holes=block.holes.map(contour)
 return {points:contour(block.points),...(holes.length?{holes}:{})}
}
// Older survey files did not store the crop. Recover its boundary only
// when the retained geometry still reaches both mirrored extents.
function legacyBounds(shapes){
 let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity
 for(const s of shapes)if(s.kind!=='site')for(const [x,y] of s.points){
  l=Math.min(l,x);r=Math.max(r,x);t=Math.min(t,y);b=Math.max(b,y)
 }
 if(l<0&&t<0&&Math.abs(l+r)<=1&&Math.abs(t+b)<=1)return [l,t,r,b]
}
function trace(scene,pos){
 const shapes=scene.mapShapes,seed=integer(pos)
 const index=shapes.findIndex(s=>s.kind==='site'&&contains(s,seed))
 const support=AtlasMapOrient.surface(shapes,seed)
 if(support&&(index<0||support.id!==shapes[index].assetId))
  return {issue:'차도와 보도를 벗어나 대지 안쪽을 눌러 주세요.'}
 if(index>=0)return {index,shape:shapes[index]}
 const bounds=scene.mapBounds||(scene.mapSource==='OpenStreetMap'&&legacyBounds(shapes))
 const block=face(shapes,seed,bounds)
 const building=shapes.find(s=>s.kind==='building'&&contains(s,seed))
 const frame=building&&AtlasMapEdits.frame(building)
 let nearest,gap=Infinity
 for(const s of shapes)if(s.kind==='road'){
  const q=AtlasMapFittings.nearest(s,seed),d=q.distance-s.widthMm/2
  if(d<gap){nearest=q;gap=d}
 }
 const angle=frame?.angle??(nearest?(Math.atan2(nearest.v,nearest.u)*180/Math.PI+180)%180:block?.angleDeg??0)
 return {seed,angle,frame,block,bounds}
}
function plan(shapes,state,height,end,finish){
 if(state.issue||state.shape)return state
 const {angle,frame,seed,block}=state
 const base={kind:'site',walkHeightMm:height,axisDeg:angle}
 if(block&&!end)return {bounds:state.bounds,shape:{...base,...fromFace(block),axisDeg:block.angleDeg,seed}}
 const c=Math.cos(deg(angle)),s=Math.sin(deg(angle))
 const [x,y]=end||!frame?seed:[frame.x,frame.y]
 const point=(a,b)=>integer([x+a*c-b*s,y+a*s+b*c])
 let w=(frame?.widthMm??3000)+3000,h=(frame?.depthMm??3000)+3000
 if(end){
  const u=end[0]-x,v=end[1]-y
  w=Math.round((c*u+s*v)/100)*100
  h=Math.round((c*v-s*u)/100)*100
  if(Math.abs(w)<500||Math.abs(h)<500)return {issue:'폭과 깊이가 생기도록 대각선으로 끌어 주세요.'}
 }
 const a=end?0:-w/2,b=end?0:-h/2
 const points=[point(a,b),point(a+w,b),point(a+w,b+h),point(a,b+h)]
 if(!finish)return {shape:{...base,points}}
 // Cut the local rectangle where another road passes through it. Use a
 // point just inside the starting corner to pick the intended side.
 const probe=end?point(Math.sign(w)*5,Math.sign(h)*5):seed
 const clipped=AtlasMapBlocks.face(shapes,probe,points)
 if(!clipped)return {issue:'도로 경계를 정할 수 없어요. 범위를 줄여 다시 그려 주세요.'}
 return {shape:{...base,...fromFace(clipped)}}
}
function follow(before,next,bounds){
 if(!next.some(s=>s.seed))return next
 const old=before.filter(s=>s.kind==='road'),roads=next.filter(s=>s.kind==='road')
 if(old.length===roads.length&&roads.every((s,i)=>s===old[i]||JSON.stringify(s.points)===JSON.stringify(old[i].points)))return next
 const claimed=new Set()
 return next.map(site=>{
  if(!site.seed)return site
  const block=face(next,site.seed,bounds)
  const {holes,seed,...other}=site
  // Keep the last outline when a boundary is removed. Two previously
  // separate blocks must never become a single painted area by deletion.
  if(!block||claimed.has(block)||old.length>roads.length&&JSON.stringify(site.points)!==JSON.stringify(contour(block.points))||
    block.areaMm2>area(site)*2)return {...other,...(holes?{holes}:{})}
  claimed.add(block)
  return AtlasMapShapes.read([{...other,...fromFace(block),axisDeg:block.angleDeg,seed}])[0]
 })
}
function area(shape){
 function ring(points){
  return Math.abs(points.reduce((sum,[x,y],i)=>sum+x*points.at(i-1)[1]-y*points.at(i-1)[0],0))/2
 }
 return ring(shape.points)-(shape.holes||[]).reduce((sum,h)=>sum+ring(h),0)
}
function guide(shape,view,project,scale){
 const path=[shape.points,...shape.holes||[]].map(r=>'M'+r.map(([x,y])=>project([x,y,shape.walkHeightMm],view).join(' ')).join('L')+'Z').join('')
 return '<path data-site="preview" d="'+path+'" stroke="#087964" fill="#087964" fill-rule="evenodd" fill-opacity=".18" stroke-width="'+2/scale+'"/>'
}
// Clip the catalogue's 3 m paving joints to the rings by scanline, in
// the lot frame. No per-tile objects or global SVG clip IDs are needed.
function draw(shape,project,p,budget,terrain){
 const {x,y,angle,widthMm,depthMm}=AtlasMapEdits.frame(shape)
 const c=Math.cos(deg(angle)),s=Math.sin(deg(angle)),h=shape.walkHeightMm*(globalThis.AtlasBearing?.h??1)
 const rings=[shape.points,...shape.holes||[]]
 const pt=(q,z=h)=>{const [u,v]=project(q);return Math.round(u)+' '+Math.round(v-z)}
 let faces='',top='',joints=''
 for(const outline of rings){
  const ring=terrain?AtlasTerrain.sample(terrain,outline,true):outline
  top+='M'+ring.map(q=>pt(q)).join('L')+'Z'
  if(h)for(const [i,q] of ring.entries()){
   const a=ring.at(i-1)
   faces+='M'+[pt(a),pt(q),pt(q,0),pt(a,0)].join('L')+'Z'
  }
 }
 const fill=p.pen.fill||(p.pen.mode==='mono'?p.colors.sidewalkFill:'#ece6d9')
 const local=rings.map(r=>r.map(([u,v])=>[(u-x)*c+(v-y)*s,(v-y)*c-(u-x)*s]))
 for(const k of [0,1]){
  const span=k?depthMm:widthMm
  const point=(a,b)=>[x+c*a-s*b,y+s*a+c*b]
  const stride=3000*Math.max(1,Math.ceil(span/(3000*budget)))
  for(let t=-span/2+stride;t<span/2-1;t+=stride){
   const cuts=[]
   for(const ring of local)for(const [i,a] of ring.entries()){
    const b=ring.at(i-1)
    if((a[k]>t)===(b[k]>t))continue
    cuts.push(a[1-k]+(t-a[k])*(b[1-k]-a[1-k])/(b[k]-a[k]))
   }
   cuts.sort((a,b)=>a-b)
   for(let j=1;j<cuts.length;j+=2){
    const at=u=>k?point(u,t):point(t,u)
    const line=[at(cuts[j-1]),at(cuts[j])]
    joints+='M'+(terrain?AtlasTerrain.sample(terrain,line,false,16):line).map(q=>pt(q)).join('L')
   }
  }
 }
 return '<g data-map-site="" data-angle="'+angle+'">'+p.draw(faces,p.colors.curbFill,.65)+
  p.draw(top,fill,1,true,' fill-rule="evenodd"')+p.draw(joints,'none',.55,false,' stroke-opacity=".42"')+'</g>'
}
return {trace,plan,follow,guide,draw,area,hint}
})()
