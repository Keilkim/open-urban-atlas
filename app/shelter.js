// Insert a person between railings, or a trunk between the two halves of a
// guard, without moving their anchors. All coordinates here are in mm.
window.AtlasShelter=(()=>{
'use strict'
const shelter='transit.bus_stop.shelter',bench='street_furniture.bench'
const A=window.AtlasAvenue
function layers(code,angle,tilted=window.AtlasBearing?.tilted){
 const baked=window.AtlasShelterParts[code]
 return baked&&(!tilted&&baked[angle]||window.AtlasMapModels.draw(code,angle)?.layers)
}
const openSide=angle=>angle<90||angle>=270
function faces(id,code,angle,stroke,parts=layers(code,angle)){
 // Split the outside stroke too. The visible lower edge of the bench
 // belongs behind a passenger viewed through the opening.
 const {edges}=parts
 const face=(key,names)=>{
  const html=names.map(name=>'<use href="#'+id+'-part-'+name+'"/>').join('')
  const d=edges?names.map(name=>edges[name]).join(''):''
  const line=stroke?'<path d="'+d+'" fill="none"'+stroke+'/>':''
  return '<g class="cityShape" id="'+id+'-'+key+'" stroke-linejoin="round" stroke-linecap="round">'+html+line+'</g>'
 }
 let rear=['rear'],front=['front']
 if(code===shelter){
  const open=openSide(angle)
  rear=open?['far','back','bench']:['far']
  front=open?['near','roof']:['bench','back','near','roof']
 }else if(code===A.shade){
  rear=['post'];front=['canopy']
 }
 return '<defs>'+face('rear',rear)+face('front',front)+'</defs>'
}
function overlaps([x,y,w,h],[a,b,u,v]){
 return x<a+u&&a<x+w&&y<b+v&&b<y+h
}
const stands=stop=>window.AtlasSizes?.stand[stop.code]
function bucket(stop,item){
 const [a,b,z]=stop.position,[u,v,h]=item.position
 const [x,y]=(window.AtlasBearing||window.Recipes).rot([u-a,v-b],-stop.rotation-(stop.options?.mapAngleDeg||0))
 const side=stop.angle<180?x:-x,open=openSide(stop.angle)
 const floor=stands(stop)
 if(floor!=null){
  if(h-z>=floor&&window.AtlasGround.support(stop,item.position))return 'inside'
  // Beside a long floor the middle point says nothing about who is in front.
  const [w,d]=window.ATLAS.items[stop.code].design.dimensions,across=open?y:-y
  const X=(stop.options?.widthMm||w)/2,Y=(stop.options?.depthMm||d)/2
  const near=side>X||across>Y,far=side<-X||across<-Y
  return near===far?undefined:near?'front':'behind'
 }
 if(stop.code===A.guard){
  if(A.isTree(item.code)&&Math.hypot(x,y)<500)return 'inside'
  return
 }
 if(!item.code.startsWith('people.'))return
 if(stop.code===A.shade){
  if(Math.hypot(x,y)<=2250&&h-z<2350)return stop.angle<180?'inside':'behind'
  return
 }
 if(stop.code===A.lift||stop.code===A.stairs){
  return window.AtlasGround.support(stop,item.position)?'inside':undefined
 }
 // Local +Y is the open side. The rear glass and end posts sit slightly
 // inside the roof overhang (see art/mobility.js).
 if(h-z>=2280)return 'front'
 if(Math.abs(x)<=2080&&y>=-617&&y<=800)return 'inside'
 // Only override the ordinary depth order when a long wall spans both
 // sides of the person's projected depth. Diagonal corners need no change.
 const near=side>2080||(open?y>800:y< -617)
 const far=side< -2080||(open?y< -617:y>800)
 if(near!==far)return near?'front':'behind'
}
function layer(stop,face){
 return {...stop,instanceId:stop.instanceId+'/'+face,key:stop.key+'-'+face}
}
function passenger(stop,item){
 if(stop.code!==A.stairs||item.position[2]>=stop.position[2])return item
 // Below grade the two nearest edges of the stair opening occlude the
 // figure. Project their common corner in the figure's own SVG space.
 const sx=stop.angle<180?1:-1,sy=openSide(stop.angle)?1:-1
 const u=sx*1600,v=sy>0?2100:-3000,k=item.options.size||1
 const [a,b]=window.AtlasBearing?.camera(stop.angle)||[sx,sy]
 const groundScale=window.AtlasBearing?.g??1
 const x=(stop.x-item.x+(b*u-a*v)*.8660254)/k
 const y=(stop.y-item.y+(a*u+b*v)/2*groundScale)/k
 const id='stair-cut-'+item.instanceId.replaceAll('/','.')
 // The two clipping edges recede along the stair's own ground axes.
 const left=[x-b*sx*17320.508,y-Math.abs(a)*10000*groundScale]
 const right=[x+a*sy*17320.508,y-Math.abs(b)*10000*groundScale]
 const outline=[[x,y],left,[left[0],y-30000],[right[0],y-30000],right]
 const clip='<clipPath id="'+id+'"><path d="M'+outline.map(p=>p.join(' ')).join('L')+'Z"/></clipPath>'
 return {...item,html:clip+'<use href="#'+item.key+'" clip-path="url(#'+id+')"/>'}
}
function order(list){
 // Whoever sits on a bench is drawn between its seat and what covers them, and goes
 // with it wherever it is drawn. The bench in a bus shelter is a part of that.
 const rows=new Map(),moved=new Set()
 if(list.some(p=>p.code===bench))for(const p of list){
  const host=p.code==='people.sitting'&&p.options?.mount&&list.find(o=>o.instanceId===p.options.mount.id)
  if(host?.code!==bench||!layers(host.code,host.angle))continue
  if(!rows.has(host))rows.set(host,[])
  rows.get(host).push(p)
  moved.add(p)
 }
 const whole=p=>rows.has(p)?[layer(p,'rear'),...rows.get(p),layer(p,'front')]:[p]
 const stops=list.filter(p=>p.code!==bench&&layers(p.code,p.angle))
 if(!stops.length&&!rows.size)return list
 const groups=new Map()
 const floors=stops.some(stop=>stands(stop)!=null)
 for(const person of list){
  if(moved.has(person))continue
  if(!rows.has(person)&&!person.code.startsWith('people.')&&!A.isTree(person.code)&&(!floors||person.ground<5||stops.includes(person)))continue
  let match,slot
  for(const stop of stops){
   if(!overlaps(stop.box,person.box))continue
   const where=bucket(stop,rows.has(person)?{...person,code:'people.sitting'}:person)
   if(where==='inside'){match=stop;slot=where;break}
   if(where==='front'&&person.depth<=stop.depth||where==='behind'&&person.depth>=stop.depth){
    match=stop;slot=where
   }
  }
  if(!match)continue
  if(!groups.has(match))groups.set(match,{behind:[],inside:[],front:[]})
  groups.get(match)[slot].push(...rows.has(person)?whole(person):[passenger(match,person)])
  moved.add(person)
 }
 if(!moved.size)return list
 const result=[]
 for(const p of list){
  if(moved.has(p))continue
  const group=groups.get(p)
  if(!group){result.push(...whole(p));continue}
  result.push(...group.behind)
  if(group.inside.length){
   result.push(layer(p,'rear'),...group.inside,layer(p,'front'))
  }else result.push(p)
  result.push(...group.front)
 }
 return result
}
return {layers,faces,order}
})()
