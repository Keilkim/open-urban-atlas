// The same toolbar edits a pending four-way, a placed template or the
// intersection of two streets. No UI coordinates go into a saved scene.
(function(root){
'use strict'
const G=root.AtlasGround,I=root.AtlasIntersections,R=root.Recipes
const four=[0,1,2,3]
const names={standard:'일반',diagonal:'대각선',scramble:'스크램블'}
function context(item,piece,ref,network){
 if(item?.code===R.junction){
  const g=G.settings(item)
  const local=piece?.kind==='ramp'?(piece.i+(piece.side<0?3:0))%4:
   ['paving','diagonalRamp'].includes(piece?.kind)?piece.i:null
  const raised=i=>(g.arms?.[i].walkHeightMm??g.H)>0
  return {mode:item.options.crossingMode||'standard',local,indices:four,active:g.fullCorners||[],
   flat:!four.some(raised),flatHere:local!=null&&!raised(local)}
 }
 if(!ref||ref.target!==item?.instanceId)return
 const node=network.nodes.find(n=>n.ids.every((id,i)=>ref.ids[i]===id))
 if(!node)return
 const arcs=network.corners.filter(c=>c.ids===node.ids)
 const indices=arcs.map(I.sector),active=arcs.filter(c=>c.lowered).map(I.sector)
 const local=indices.includes(ref.corner)?ref.corner:null
 return {node,arcs,local,indices,active,mode:node.scramble?'scramble':'standard'}
}
function show(box,state){
 let html=''
 if(state){
  const {node,local,indices,active,flat,flatHere,mode}=state
  if(local==null&&(!node||node.kind==='cross')){
   const choices=node?['standard','scramble']:G.allowed(R.junction,'crossingMode')
   html='<div class="crossModes" role="group" aria-label="횡단 방식">'+choices.map(key=>
    '<button data-cross-mode="'+key+'" aria-pressed="'+(mode===key)+'" title="'+
    (key==='scramble'?'대각선으로도 건너고 모든 모퉁이의 턱을 낮춰요':key==='diagonal'?'대각선으로만 건너요':'차도를 하나씩 곧게 건너요')+'">'+names[key]+'</button>').join('')+'</div>'
  }
  const button=(single,disabled)=>{
   const on=single?active.includes(local):indices.every(i=>active.includes(i))
   const title=single||indices.length===1?'이 모퉁이':'전체'
   const note=on?'기존 보도와 직접 그린 턱낮춤으로 복원':single?'이 모퉁이를 따라 이어서 낮추기':'이 교차로의 모든 모퉁이를 이어서 낮추기'
   return '<button data-lower="'+(single?'corner':'all')+'" aria-pressed="'+on+'" title="'+note+'"'+
    (disabled&&!on?' disabled':'')+'>'+title+(on?' 턱 복원':disabled?' 턱 없음':' 턱낮춤')+'</button>'
  }
  if(local!=null&&indices.length>1)html+=button(true,flatHere)
  if(indices.length)html+=button(false,flat)
  else html+='<span>모퉁이 자리 부족</span>'
 }
 box.hidden=!html
 if(box._content!==html){box.innerHTML=html;box._content=html}
}
function modeChange(options,mode){
 if(mode===options.crossingMode)return
 options.crossingMode=mode
 // Legacy scramble scenes without their own override keep their profile
 // until a new preset is selected. Leave hand-drawn cuts and arm edits alone.
 if(mode==='scramble')options.scrambleCorners=[...four]
 else delete options.scrambleCorners
}
function apply(item,state,command){
 const {indices,local,active,node}=state
 const mode=command.crossMode
 const selected=command.lower==='corner'?[local]:indices
 const on=selected.some(i=>!active.includes(i))
 if(node)return I.edit(item,node,selected,on,mode)
 if(!mode)return root.AtlasCornerCuts.full(item,selected,on)
 const next={...item,position:[...item.position],options:{...item.options}}
 modeChange(next.options,mode)
 return next
}
// Keep both the centre and the next editable corner clear of the toolbar.
function targets(item,state){
 if(!state)return []
 const reach=r=>r*(1-Math.SQRT1_2)+700
 if(state.node){
  const {x,y,z}=state.node
  return [[x,y,z],...state.arcs.map(c=>[c.x+c.sx*reach(c.r),c.y+c.sy*reach(c.r),z])]
 }
 const g=G.settings(item),d=g.h+reach(g.r)
 return [item.position,...four.map(i=>R.rot([d,d,0],90*i).map((v,j)=>v+item.position[j]))]
}
// The selected street can span many intersections. Trace only the affected
// return(s) and distinguish pending edits even before a sidewalk is drawn.
function trace(state,project,scale){
 if(!state?.arcs)return ''
 return state.arcs.filter(c=>state.local==null||I.sector(c)===state.local).map(c=>{
  const points=Array.from({length:25},(_,i)=>{
   const a=Math.PI*i/48
   return project([c.x+c.sx*c.r*(1-Math.cos(a)),c.y+c.sy*c.r*(1-Math.sin(a)),c.z]).join(',')
  })
  return '<polyline data-corner="'+I.sector(c)+'" points="'+points.join(' ')+'" fill="none" stroke-linecap="round" stroke="'+
   (c.lowered?'#0665ce':'#147668')+'" stroke-width="'+(c.lowered?3:2)/scale+'"'+
   (c.lowered?'':' stroke-dasharray="'+4/scale+' '+4/scale+'"')+'/>'
 }).join('')
}
root.AtlasCurbPanel={context,show,apply,trace,modeChange,targets}
})(globalThis)
