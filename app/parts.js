// A junction retains one scene ID. A local selection addresses one arm,
// one side of a landing or one corner in the junction's own coordinate frame.
(function(root){
'use strict'
const R=root.Recipes,G=root.AtlasGround,H=root.AtlasHandles
function hit(item,el){
 const node=el.closest('[data-part]')
 if(!node||!item||node.closest('.unit')?.dataset.id!==item.instanceId)return null
 if(item.code!==R.junction&&item.code!==R.crossing)return null
 const {part,arm=0,side=1}=node.dataset
 return {kind:part,i:Number(arm),side:Number(side)}
}
const rect=(w,d)=>[[-w/2,-d/2],[w/2,-d/2],[w/2,d/2],[-w/2,d/2]]
const button=(id,title)=>'<button data-choice="'+id+'">'+title+'</button>'
// The whole junction can restore individual overrides that can no longer
// be picked on the canvas. Omit ramps whose crossing or raised bank is absent.
function hiddenParts(item){
 const rows=item.options.arms
 if(item.code!==R.junction||!rows)return []
 const {arms}=G.settings(item),hidden=[]
 for(const [i,a] of arms.entries()){
  const add=(key,title)=>{
   if(rows[i]?.[key]===false)hidden.push({i,key,title:(i+1)+'번 '+title})
  }
  add('enabled','횡단보도')
  if(i<2)add('diagonalEnabled','대각 횡단보도')
  if((a.enabled||a.manualA)&&arms[(i+3)%4].walkHeightMm)add('lowerA','A 턱낮춤')
  if((a.enabled||a.manualB)&&a.walkHeightMm)add('lowerB','B 턱낮춤')
  if(a.diagonalEnabled&&a.walkHeightMm)add('lowerD','대각 턱낮춤')
 }
 return hidden
}
function geometry(item,selection){
 const {kind,i,side}=selection,standalone=item.code===R.crossing
 const g=G.settings(item),a=G.arm(item,i)
 const turn=(item.rotation+i*90)%360
 const world=p=>R.rot(p,turn).map((n,j)=>n+item.position[j])
 const sections=[],axes=[]
 let x=a.center,y=0,z=0,title,shape,hint='',active=true
 const width=(key,length,step,min,max,label)=>axes.push({key,axis:0,length,step,min,max,label})
 if(kind==='walk'){
  title=(i+1)+'번 횡단보도'
  active=a.enabled
  shape=rect(a.widthMm,g.h*2)
  if(active){
   width('widthMm',a.widthMm,600,2400,4200,'횡단 폭')
   hint='끌면 옮겨지고, 초록 손잡이로 횡단 폭을 바꿔요.'
  }
  sections.push(button('enabled',active?'숨기기':'표시'))
 }else if(kind==='ramp'){
  const key=side<0?'widthAMm':'widthBMm',w=standalone?g.w:a[key]
  const bank=side<0?'A':'B'
  x=standalone?0:a['center'+bank]??a.center;y=side*(a.h+1050)
  shape=rect(w,1500)
  title=(standalone?'':(i+1)+'번 ')+bank+' 턱낮춤'
  active=standalone||a['active'+bank]
  if(active)width(standalone?'widthMm':key,w,300,600,standalone?12000:4200,'낮춤 폭')
  if(standalone){
   hint='끌거나 폭을 조절하면 턱낮춤이 횡단보도에서 분리돼요.'
   sections.push(button('detach','턱 분리'))
  }else{
   sections.push(button('slope',active?'턱 유지':'낮추기'))
   if(a['manual'+bank]&&a.enabled)sections.push(button('follow','다시 연결'))
   hint=active?'끌면 이쪽 턱만 옮겨지고, 초록 손잡이로 낮춤 폭을 바꿔요.':'낮추기를 누르면 이쪽 턱을 다시 낮춰요.'
  }
 }else if(kind==='paving'){
  x=y=(g.h+g.end)/2
  title=(i+1)+'번 보도'
  const length=a.walkHeightMm
  axes.push({key:'walkHeightMm',length,axis:2,label:'보도 높이',values:G.allowed(item.code,'walkHeightMm'),extra:true})
  const edge=[...Array.from({length:25},(_,j)=>G.contour(g.r*(1-j/12),0,g))]
  shape=[[g.end,g.h],...edge,[g.h,g.end],[g.end,g.end]].map(([u,v])=>[u-x,v-y,length])
  sections.push(button('height',length?'턱 '+length/10+' cm':'턱 없음'))
  hint='주황 손잡이를 위아래로 끌면 이쪽 보도만 높이가 바뀌어요.'
  const count=item.options.cuts?.filter(c=>c.i===i).length
  if(count){
   sections.push(button('clearCuts','수동 낮춤 삭제'))
   hint='이 보도에 직접 그린 턱낮춤 '+count+'곳을 지울 수 있어요. 횡단보도 자동 낮춤은 유지돼요.'
  }
 }else{
  const ramp=kind==='diagonalRamp',d=root.AtlasStriping.entry(g.h,g.r,g.corner)
  x=y=ramp?d+800:0
  title=(i+1)+'번 '+(ramp?'대각 턱낮춤':'대각 횡단보도')
  const key=ramp?'lowerD':'diagonalEnabled'
  active=a[key]
  shape=rect(ramp?1700:2*d*Math.SQRT2,a.dw).map(([u,v])=>[(u-v)*Math.SQRT1_2,(u+v)*Math.SQRT1_2])
  sections.push(button(key,ramp?(active?'턱 유지':'낮추기'):(active?'숨기기':'표시')))
  hint='선택한 대각 방향만 바꿔요.'
 }
 const target={...item,rotation:turn,position:world([x,y,z])}
 const points=shape.map(([u,v,h=0])=>world([u+x,v+y,h+z]))
 const controls='<span>'+title+'</span>'+sections.join('')
 return {a,kind,points,target,axes,active,controls,hint}
}
function drag(item,selection,info,sign,dx,dy,view,scale,project,step,symmetric=false){
 const {target,a}=geometry(item,selection),index=selection.i
 const delta=H.delta(target,info?.axis||0,dx,dy,view,scale,project)
 const next={...item,position:[...item.position],options:{...item.options}}
 if(info){
  const grip=symmetric&&info.axis===0?{...info,centered:true}:info
  const value=H.resized(target,grip,sign,delta,dy).options[info.key]
  if(value!==info.length){
   const patch={[info.key]:value}
   if(info.axis===0){
    const bank=selection.kind==='ramp'?(selection.side<0?'A':'B'):''
    const key='setback'+bank+'Mm'
    // An independent ramp must remember its new centre. A linked one
    // keeps following its crossing after a symmetric width adjustment.
    const center=a[key]+(symmetric?0:sign*(value-info.length)/2)
    if(!symmetric)patch[key]=center
    const result=G.editArm(next,index,patch)
    if(result[key]!==center)return {next:item,label:'모퉁이에 여유 자리가 부족해요.'}
   }else G.editArm(next,index,patch)
  }
  return {next,label:H.label(next,{...info,length:value})+(grip.centered?' · 양쪽 대칭':'')}
 }
 const offset=root.AtlasSnap.grid(Math.round(delta),step)
 const k=selection.kind==='ramp'?(selection.side<0?'A':'B'):''
 const key='setback'+k+'Mm'
 const value=Math.min(a['max'+k],Math.max(a['min'+k],a[key]+offset))
 if(value!==a[key])G.editArm(next,index,{[key]:value})
 return {next,label:(k?k+' 턱 위치 ':'횡단 위치 ')+value/1000+' m'}
}
root.AtlasParts={hit,geometry,drag,hiddenParts}
})(globalThis)
