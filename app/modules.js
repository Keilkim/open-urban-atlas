// Authored lengths are in millimetres. The workspace grid locates the first
// anchor only. All later centres are measured from that anchor, never rounded
// back to the workspace grid.
(function(root){
'use strict'
const Path=root.AtlasModulePath,Row=root.AtlasModuleRow
const paving='sidewalk.paving',board=600
const supports=c=>Path.supports(c)||Row.supports(c)
const step=c=>root.ATLAS.items[c].design.dimensions[0]
const cm=n=>n>=1000?n/1000+' m':n/10+' cm'
const length=n=>Number((n/1000).toFixed(3))+' m'
function badge(c){
 if(Path.supports(c))return '60 × 60 cm · 이어 깔기'
 return cm(step(c))+' 단위 · 이어 놓기'
}
function label(c,count=1){
 const n=step(c)
 return (Path.supports(c)?'60 × 60 cm':cm(n)+' 단위')+' · '+count+'칸'+(count>1&&!Path.supports(c)?' · '+length(n*count):'')
}
function guide(c){
 if(Path.supports(c))return c.endsWith('.line')?'드래그를 따라 돌기가 나란히 놓이고 꺾이는 칸은 점형으로 바뀝니다.':'드래그하면 빈 칸에만 점형 블록이 놓입니다.'
 if(c===Row.bike)return '차도나 보도를 따라 끌어 이어 놓으세요. 자전거와 화살표는 '+length(step(c)*Row.markEvery)+'마다 표시합니다.'
 if(c==='drainage.trench')return '차도나 보도 방향에 맞춰집니다. 길게 끌면 같은 간격으로 이어집니다.'
 return '첫 칸에서 끌어 길이를 정하세요. 반대로 끌면 줄어듭니다.'
}
// Moving or copying a cell must not stack it over an occupied one.
// A brush can cross occupied cells instead, handled in its stroke planner.
function conflict(item,objects){
 const {code,position}=item
 if(!supports(code))return
 const a=root.AtlasConstraints.bounds(item)
 for(const other of objects){
  if(other.instanceId===item.instanceId||other.position[2]!==position[2])continue
  if(other.code!==code&&!(Path.supports(code)&&Path.supports(other.code))&&
   !(code.startsWith('curb.straight.')&&other.code.startsWith('curb.straight.')))continue
  const b=root.AtlasConstraints.bounds(other)
  if(a[0]<b[2]&&b[0]<a[2]&&a[1]<b[3]&&b[1]<a[3])
   return {blockerId:other.instanceId,message:'이미 채운 칸과 겹칩니다. 빈 칸이나 줄 끝으로 옮기세요.'}
 }
}
const siteFence='street_furniture.construction_fence',siteGate='street_furniture.construction_gate'
function join(candidate,targets,reach){
 const {code,position:p,options}=candidate
 if(!supports(code)&&code!==siteGate)return
 const tactile=Path.supports(code),n=step(code)
 let best,score=Infinity
 function offer(o,q,rotation,label,penalty=0){
  const d=Math.hypot(p[0]-q[0],p[1]-q[1])+penalty
  if(d>=score)return
  score=d
  best={targetId:o.instanceId,rotation,position:q,label,guide:[o.position,q]}
 }
 for(const o of targets){
  if((candidate.instanceId&&o.instanceId===candidate.instanceId)||Math.abs(p[2]-o.position[2])>300)continue
  const a=o.position
  if(tactile){
   // Count complete 600 mm cells in the available width. Prefer a laid
   // path even if its grid started outside this particular square.
   const tile=o.code===paving
   if(!tile&&!Path.supports(o.code))continue
   const box=root.AtlasConstraints.bounds(o)
   const gap=tile?0:board*1.5
   if(p[0]<box[0]-gap||p[0]>box[2]+gap||p[1]<box[1]-gap||p[1]>box[3]+gap)continue
   const cell=i=>{
    const at=box[i]+board/2+Math.floor((p[i]-box[i])/board)*board
    return tile?Math.max(box[i]+board/2,Math.min(box[i+2]-board/2,at)):at
   }
   const q=[cell(0),cell(1),p[2]]
   const label=tile?'보도 한 칸에 5 × '+Math.floor((o.options.walkWidthMm??3000)/board)+'칸':'기존 점자블록에 맞춤'
   offer(o,q,candidate.rotation,label,tile?board:0)
   continue
  }
  const joint=code===siteFence&&o.code===siteGate||code===siteGate&&o.code===siteFence
  if(!joint&&(o.code!==code||code===siteGate))continue
  const axis=o.rotation%180?1:0,across=1-axis
  const raw=p[axis]-a[axis],dir=raw<0?-1:1
  if(options.directionLocked&&candidate.rotation%180!==o.rotation%180)continue
  const count=o.options.repeat||1,edge=count*step(o.code)/2
  const delta=p[across]-a[across]
  if(code===Row.bike){
   // The full path width is a continuous target at every zoom. Outside
   // that width allow a second parallel lane to meet the first edge.
   const width=root.ATLAS.items[code].design.dimensions[1]
   if(Math.abs(delta)>width/2){
    if(Math.abs(delta)<=width&&Math.abs(raw)<edge&&candidate.rotation%180===o.rotation%180){
     const q=[...p];q[across]=a[across]+Math.sign(delta)*width
     offer(o,q,candidate.rotation,'자전거 통행로 나란히')
    }
    continue
   }
  }else if(Math.abs(delta)>Math.min(reach,n*.4))continue
  const rotation=options.directionLocked?candidate.rotation:o.rotation
  const q=[...a];q[2]=p[2]
  if(joint){
   // Align a single gate to the end of a wall or continue from either jamb.
   const end=edge+n*(options.repeat||1)/2
   if(Math.abs(Math.abs(raw)-end)>reach)continue
   q[axis]+=dir*end
   offer(o,q,rotation,'공사장 입구와 울타리 연결')
  }else if(Math.abs(raw)<edge&&!(options.repeat>1)){
   q[axis]=a[axis]-edge+(Math.floor((raw+edge)/n)+.5)*n
   offer(o,q,rotation,'기존 칸에서 이어 놓기')
  }else{
   const end=edge+n*(options.repeat||1)/2
   if(Math.abs(Math.abs(raw)-end)>Math.max(n/2,Math.min(reach,n*.7)))continue
   q[axis]+=dir*end
   offer(o,q,rotation,'끝에서 이어 놓기',.01)
  }
 }
 return best
}
// Outline the actual cell under the cursor, independent of camera or zoom.
// Tactile blocks show faint neighbours so the next snap is visible too.
function outline(item,project,view,scale){
 if(!supports(item.code)&&item.code!==paving)return ''
 const [w,d]=root.AtlasSnap.size(item)
 const [x,y,z]=item.position
 function cell(cx,cy){
  const corners=[[-1,-1],[1,-1],[1,1],[-1,1]].map(([u,v])=>project([cx+u*w/2,cy+v*d/2,z],view))
  return 'M'+corners.map(p=>p.join(' ')).join('L')+'Z'
 }
 let guide=''
 if(Path.supports(item.code)&&w===board&&w*scale>7){
  guide=[[-1,0],[1,0],[0,1],[0,-1]].map(([u,v])=>cell(x+u*w,y+v*d)).join('')
 }else if(Row.supports(item.code)&&!(item.options.repeat>1)){
  guide=item.rotation%180?cell(x,y-d)+cell(x,y+d):cell(x-w,y)+cell(x+w,y)
 }
 return '<g data-module="'+step(item.code)+'" stroke="#097569" fill="none" stroke-width="'+1.5/scale+'">'+
  (guide?'<path d="'+guide+'" opacity=".4" stroke-dasharray="'+3/scale+' '+3/scale+'"/>':'')+
  '<path d="'+cell(x,y)+'" fill="#19ad91" fill-opacity=".08"/></g>'
}
root.AtlasModules={supports,step,badge,label,guide,join,outline,conflict}
})(globalThis)
