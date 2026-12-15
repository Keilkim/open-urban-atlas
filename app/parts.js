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
const button=(id,title,active)=>'<button data-choice="'+id+'"'+(active==null?'':' aria-pressed="'+active+'"')+'>'+title+'</button>'
const lowerKey=side=>side<0?'lowerA':'lowerB'
function geometry(item,selection){
 const {kind,i,side}=selection,standalone=item.code===R.crossing
 const g=G.settings(item),a=G.arm(item,i)
 const turn=(item.rotation+i*90)%360
 const world=p=>R.rot(p,turn).map((n,j)=>n+item.position[j])
 const sections=[],axes=[],labels=[]
 let x=a.center,y=0,z=0,title,shape,hint='',active=true
 const width=(key,length,step,min,max,label)=>axes.push({key,axis:0,length,step,min,max,label,centered:true})
 if(kind==='walk'){
  title='횡단 '+(i+1)
  active=a.enabled
  shape=rect(a.widthMm,g.h*2)
  if(active){
   width('widthMm',a.widthMm,600,2400,4200,'횡단 폭')
   hint='몸체를 도로 방향으로 끌어 이동 · 양 끝은 횡단 폭'
  }
  for(const s of [-1,1]){
   const k=s<0?'A':'B'
   const up=G.arm(item,(i+(s<0?3:0))%4).walkHeightMm
   labels.push({name:k,position:world([a['center'+k]??a.center,s*(a.h+1050),up/2])})
   sections.push(button('choose'+k,k+' 턱',!!up&&a[lowerKey(s)]&&(active||a['manual'+k])))
  }
  sections.push(button('enabled',active?'숨기기':'표시'))
 }else if(kind==='ramp'){
  const key=side<0?'widthAMm':'widthBMm',w=standalone?g.w:a[key]
  const bank=side<0?'A':'B'
  x=standalone?0:a['center'+bank]??a.center;y=side*(a.h+1050)
  shape=rect(w,1500)
  title=(side<0?'A':'B')+' 턱낮춤'
  const raised=standalone||G.arm(item,(i+(side<0?3:0))%4).walkHeightMm>0
  active=standalone||a[lowerKey(side)]&&raised&&(a.enabled||a['manual'+bank])
  if(active)width(standalone?'widthMm':key,w,300,600,standalone?12000:4200,'낮춤 폭')
  if(standalone){
   hint='끌거나 폭을 조절하면 턱낮춤이 횡단보도에서 분리됩니다.'
   sections.push(button('detach','턱 분리'))
  }else{
   if(raised)sections.push(button('slope',active?'턱 유지':'낮추기'))
   else sections.push(button('bank','평면 보도'))
   if(a['manual'+bank]&&a.enabled)sections.push(button('follow','다시 연결'))
   sections.push(button('walk','횡단'))
   hint=raised?'몸체를 끌어 이쪽 턱만 이동 · 초록 손잡이는 낮춤 폭':'평면 보도에는 낮출 단차가 없습니다.'
  }
 }else if(kind==='paving'){
  x=y=(g.h+g.end)/2
  title='보도 '+(i+1)
  const length=a.walkHeightMm
  axes.push({key:'walkHeightMm',length,axis:2,label:'보도 높이',values:G.allowed(item.code,'walkHeightMm'),extra:true})
  const edge=[...Array.from({length:25},(_,j)=>G.contour(g.r*(1-j/12),0,g))]
  shape=[[g.end,g.h],...edge,[g.h,g.end],[g.end,g.end]].map(([u,v])=>[u-x,v-y,length])
  sections.push(button('height',length?length+' mm':'평면'))
  hint='주황 손잡이를 위아래로 끌어 이쪽 보도만 높이 조절'
  const count=item.options.cuts?.filter(c=>c.i===i).length
  if(count){
   sections.push(button('clearCuts','수동 낮춤 삭제'))
   hint='이 보도에 직접 그린 턱낮춤 '+count+'곳을 지울 수 있습니다. 횡단보도 자동 낮춤은 유지됩니다.'
  }
 }else{
  const ramp=kind==='diagonalRamp',d=root.AtlasStriping.entry(g.h,g.r,g.corner)
  x=y=ramp?d+800:0
  title=ramp?'대각 턱낮춤':'대각 횡단 '+(i+1)
  const key=ramp?'lowerD':'diagonalEnabled'
  active=a[key]
  shape=rect(ramp?1700:2*d*Math.SQRT2,a.dw).map(([u,v])=>[(u-v)*Math.SQRT1_2,(u+v)*Math.SQRT1_2])
  sections.push(button(key,ramp?(active?'턱 유지':'낮추기'):(active?'숨기기':'표시')))
  if(!ramp&&active){
   sections.push(button('diagA','A 턱'),button('diagB','B 턱'))
   for(const s of [1,-1])labels.push({name:s>0?'A':'B',position:world([s*(d+800),s*(d+800),0])})
  }
  if(ramp)sections.push(button('diagonal','대각 횡단'))
  hint='선택한 대각 방향만 바꿉니다.'
 }
 const target={...item,rotation:turn,position:world([x,y,z])}
 const points=shape.map(([u,v,h=0])=>world([u+x,v+y,h+z]))
 const next=!standalone&&kind!=='ramp'&&kind!=='diagonalRamp'
 const controls=(next?button('next',title+' ›'):'<span>'+title+'</span>')+sections.join('')+button('parent','전체')
 return {a,kind,points,target,axes,active,controls,hint,labels}
}
function drag(item,selection,info,sign,dx,dy,view,scale,project,step){
 const {target,a}=geometry(item,selection),index=selection.i
 const delta=H.delta(target,info?.axis||0,dx,dy,view,scale,project)
 const next={...item,position:[...item.position],options:{...item.options}}
 if(info){
  const value=H.resized(target,info,sign,delta,dy).options[info.key]
  if(value!==info.length)G.editArm(next,index,{[info.key]:value})
  return {next,label:H.label(next,{...info,length:value})}
 }
 const offset=Math.round(delta/step)*step
 const k=selection.kind==='ramp'?(selection.side<0?'A':'B'):''
 const key='setback'+k+'Mm'
 const value=Math.min(a['max'+k],Math.max(a['min'+k],a[key]+offset))
 if(value!==a[key])G.editArm(next,index,{[key]:value})
 return {next,label:(k?k+' 턱 위치 ':'횡단 위치 ')+value/1000+' m'}
}
root.AtlasParts={hit,geometry,drag}
})(globalThis)
