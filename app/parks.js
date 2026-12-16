// The planning overlay is independent of the catalogue. A proposed tree or
// bench, however, is a normal editable placement just like a surveyed one.
globalThis.AtlasParks=(()=>{
'use strict'
const areas={park:'공원',wood:'숲',grass:'잔디',water:'수면',playground:'놀이터',pitch:'운동장',facility:'시설부지',reserve:'도시자연공원구역',protected:'보호구역'}
const paths={path:'산책로',footway:'보행로',track:'임도',steps:'계단',pedestrian:'보행자길',cycleway:'자전거길',bridleway:'승마길'}
const surfaces={wood:'목재 데크',ground:'흙',dirt:'흙길',earth:'흙바닥',unpaved:'비포장',gravel:'자갈',fine_gravel:'잔자갈',sand:'모래',grass:'잔디',asphalt:'아스팔트',concrete:'콘크리트',paving_stones:'블록',paved:'포장'}
const fills={park:'#d9eacb',wood:'#9cc99d',grass:'#c1dea3',water:'#99cee3',playground:'#f5ce9b',pitch:'#9fcec1',facility:'#d4c8b4',reserve:'#e5f2db',protected:'#dde7cf'}
const ranks=['protected','reserve','park','grass','wood','facility','playground','pitch','water']
const sorted=plan=>plan.areas.slice().sort((a,b)=>ranks.indexOf(a.kind)-ranks.indexOf(b.kind))
const pathColor=p=>p.kind==='steps'?'#e1ddd3':p.surface==='wood'?'#dbb184':
 ['ground','dirt','earth','sand','unpaved','gravel','fine_gravel'].includes(p.surface)?'#dfc99e':
 p.surface==='grass'?'#c0d89c':p.kind==='cycleway'?'#eeb4a7':p.kind==='track'?'#e4cca0':'#fff5da'
const inside=(a,p)=>AtlasMapShapes.contains(a.points,p)&&!a.holes?.some(h=>AtlasMapShapes.contains(h,p))
const dist=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1])
const mix=([x,y],[u,v],t)=>[x+(u-x)*t,y+(v-y)*t]
const rings=a=>[a.points,...a.holes||[]]
function bounds(points){
 let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity
 for(const [x,y] of points){l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y)}
 return [l,t,r,b]
}
const line=ps=>'M'+ps.map(p=>Math.round(p[0])+' '+Math.round(p[1])).join('L')
function part(plan,view,terrain,ink={}){
 const mono=ink.mode==='mono'
 let l=Infinity,t=l,r=-l,b=-l,detail=24000,extra=40000,pad=200
 // Sample long edges so that even a two-node path follows a loaded grid.
 const point=p=>{
  const [x,y]=AtlasTerrain.project(terrain,p,view)
  l=Math.min(l,x);t=Math.min(t,y);r=Math.max(r,x);b=Math.max(b,y)
  return [x,y]
 }
 function project(ps,close){
  if(!terrain)return ps.map(point)
  const out=[]
  for(let i=0;i<ps.length;i++){
   const a=ps[i],q=ps[(i+1)%ps.length]
   out.push(point(a))
   if(!close&&i===ps.length-1)break
   const count=Math.min(1+extra,256,Math.ceil(dist(a,q)/2000))
   for(let j=1;j<count;j++){out.push(point(mix(a,q,j/count)));extra--}
  }
  return out
 }
 let html='<g data-park-plan="" fill-rule="evenodd" stroke-linejoin="round" stroke-linecap="round">'
 for(const area of sorted(plan)){
  const fill=mono?'#ffffff':fills[area.kind]
  const stroke=mono?'#23292b':area.kind==='water'?'#477e99':area.proposed?'#247860':'#688f76'
  const d=rings(area).map(ps=>line(project(ps,true))+'Z').join('')
  html+='<path data-park-area="'+area.kind+'" d="'+d+'" fill="'+fill+'" stroke="'+stroke+'" stroke-width="'+(area.kind==='park'?115:60)+'"'+(area.proposed?' stroke-dasharray="620 320"':'')+'/>'
 }
 for(const p of plan.paths){
  const w=p.widthMm,wood=p.surface==='wood',steps=p.kind==='steps'
  pad=Math.max(pad,w)
  const d=line(project(p.points,false))
  const edge=mono?'#333a3e':steps?'#7d7567':wood?'#996e41':'#ad9f81'
  const color=mono?'#ffffff':pathColor(p)
  html+='<g data-park-path="'+p.kind+'" fill="none"'+(p.tunnel?' opacity=".45"':'')+'>'
  html+='<path d="'+d+'" stroke="'+edge+'" stroke-width="'+(w+110)+'"/><path d="'+d+'" stroke="'+color+'" stroke-width="'+w+'"/>'
  let marks=''
  if(steps||wood)for(let i=1;i<p.points.length&&detail>0;i++){
   const a=p.points[i-1],q=p.points[i],m=dist(a,q)
   const n=Math.min(1024,detail,Math.ceil(m/(steps?380:560)))
   if(!m)continue
   const x=(a[1]-q[1])*w*.47/m,y=(q[0]-a[0])*w*.47/m
   for(let j=0;j<n;j++){
    const [u,v]=mix(a,q,(j+.5)/n)
    marks+=line([point([u-x,v-y]),point([u+x,v+y])])
   }
   detail-=n
  }
  if(marks)html+='<path d="'+marks+'" stroke="'+edge+'" stroke-width="'+(steps?90:48)+'"/>'
  if(['gravel','fine_gravel','unpaved'].includes(p.surface))html+='<path d="'+d+'" stroke="'+edge+'" stroke-width="105" stroke-dasharray="40 440"/>'
  html+='</g>'
 }
 for(const e of plan.entrances){
  const [x,y]=point(e)
  html+='<circle data-park-entry="" cx="'+x+'" cy="'+y+'" r="460" fill="white" stroke="#1b755f" stroke-width="145"/>'
  pad=Math.max(pad,600)
 }
 if(!Number.isFinite(l))return
 return {code:'park.plan',owner:null,instanceId:'park/plan',ground:-.75,depth:0,x:0,y:0,
  position:[0,0,0],box:[l-pad,t-pad,r-l+pad*2,b-t+pad*2],trans:'translate(0 0)',html:html+'</g>',options:{}}
}
function nearest(p,a,b){
 const x=b[0]-a[0],y=b[1]-a[1]
 const t=Math.max(0,Math.min(1,((p[0]-a[0])*x+(p[1]-a[1])*y)/(x*x+y*y||1)))
 return mix(a,b,t)
}
// Group blockers by envelope and bound the sampling work independently
// of input size. Do not fill holes or overwrite surveyed placements.
function plant(scene,selected,spacing=6,mode='trees',limit=120){
 const plan=scene.parkPlan
 if(!plan||!selected.length)return []
 const R=AtlasConstraints,added=[],ids=new Set((scene.mapShapes||[]).map(o=>o.assetId))
 const solids=[],lanes=[],existing=[]
 const cost=a=>rings(a).reduce((sum,ring)=>sum+ring.length,0)
 const blocker=a=>solids.push({a,box:bounds(a.points),vertices:cost(a)})
 const lane=(p,margin=0)=>lanes.push({p,box:bounds(p.points),r:p.widthMm/2+margin})
 for(const a of plan.areas)if(['water','playground','pitch','facility'].includes(a.kind))blocker(a)
 for(const p of plan.paths)lane(p)
 for(const s of scene.mapShapes||[]){
  if(s.kind==='building')blocker(s)
  if(s.kind==='road')lane(s,Math.max(0,...Object.values(s.walks||{}).map(w=>w.walkWidthMm||0)))
 }
 for(const o of scene.objects){
  ids.add(o.instanceId)
  if(o.options.mount||o.options.site)continue
  if(AtlasAvenue.isTree(o.code))existing.push(o.position)
  else blocker({points:R.footprint(o,R.base(o))})
 }
 limit=Math.min(limit,3000-scene.objects.length,10000-R.partCount(scene.objects))
 const trees=['landscape.zelkova','landscape.tree','landscape.plane','landscape.cherry']
 let seed=scene.seed||17,serial=0,budget=9000000
 const random=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296
 const near=([x,y],[l,t,r,b],d)=>x>=l-d&&x<=r+d&&y>=t-d&&y<=b+d
 const clear=(p,ps,r,closed)=>{
  budget-=ps.length
  for(let i=closed?0:1;i<ps.length;i++)if(dist(p,nearest(p,ps.at(i-1),ps[i]))<r)return false
  return true
 }
 function available(a,vertices,p,r){
  budget-=solids.length+lanes.length+existing.length+vertices+plan.entrances.length
  if(!inside(a,p)||!rings(a).every(ps=>clear(p,ps,r,true)))return false
  if(existing.some(o=>dist(p,o)<Math.max(2600,spacing*680))||plan.entrances.some(o=>dist(p,o)<2200))return false
  for(const {a:s,box,vertices} of solids)if(near(p,box,r)){
   budget-=vertices
   if(inside(s,p)||!rings(s).every(ps=>clear(p,ps,r,true)))return false
  }
  for(const {p:s,box,r:w} of lanes)if(near(p,box,w+r)&&!clear(p,s.points,w+r,false))return false
  return true
 }
 function add(code,p,options={},rot=0){
  const item=ATLAS.items[code]
  let id
  do{id='park-auto-'+(++serial)}while(ids.has(id))
  ids.add(id)
  const o=Recipes.create(id,code,...p,rot,0,options)
  added.push({...o,version:item.version,sha256:item.sha256})
  existing.push(p)
 }
 // Share the placement limit across separate woods by net surface area.
 // A narrow strip on one tile must not exhaust the limit for the whole park.
 const weights=selected.map(area=>Math.max(0,AtlasParkAnalysis.areaOf(area)))
 let remaining=weights.reduce((sum,value)=>sum+value,0)
 for(const [index,area] of selected.entries()){
  const weight=weights[index]
  const quota=remaining>0?Math.round((limit-added.length)*weight/remaining):0
  remaining-=weight
  if(quota<=0)continue
  const [l,t,r,b]=bounds(area.points),w=r-l,h=b-t,vertices=cost(area)
  for(const c of area.id)seed=Math.imul(seed^c.charCodeAt(0),16777619)
  const step=Math.max(2500,spacing*1000,Math.sqrt(w*h/1600))
  const amount=Math.max(1,Math.round(w*h/(step*step)))
  const target=added.length+Math.min(quota,mode==='rest'?Math.min(20,Math.max(2,Math.ceil(amount/6))):amount)
  for(let i=0;i<Math.min(6000,amount*7+32)&&added.length<target;i++){
   if(added.length>=limit||budget<0)return added
   const p=[Math.round(l+random()*w),Math.round(t+random()*h)]
   if(!available(area,vertices,p,mode==='rest'?1400:950))continue
   if(mode==='rest'){
    const code=added.length%3===2?'street_furniture.streetlight':'street_furniture.bench'
    let best=Infinity,heading=0
    for(const s of lanes){
     if(!near(p,s.box,Math.min(20000,best)))continue
     budget-=s.p.points.length
     for(let j=1;j<s.p.points.length;j++){
      const q=nearest(p,s.p.points[j-1],s.p.points[j]),d=dist(p,q)
      if(d<best){best=d;heading=Math.atan2(p[0]-q[0],q[1]-p[1])*180/Math.PI}
     }
    }
    const {rotation,mapAngleDeg}=AtlasMapOrient.split(heading)
    add(code,p,mapAngleDeg?{mapAngleDeg,directionLocked:true}:{},rotation)
   }else{
    const code=trees[Math.floor(random()*trees.length)]
    add(code,p,{heightMm:Math.round(38+random()*49)*100},90*Math.floor(random()*4))
   }
  }
 }
 return added
}
function forest(scene){return plant(scene,scene.parkPlan.areas.filter(a=>a.kind==='wood'),5)}
return {areas,paths,surfaces,fills,sorted,inside,dist,mix,rings,bounds,line,part,pathColor,plant,forest}
})()
