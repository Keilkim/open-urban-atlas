// The finished building in the round, with a person beside it. It turns with the
// hand and comes to rest on one of the four directions of the scene.
window.AtlasTurntable=(()=>{
'use strict'
const E=window.AtlasExtrude,Bearing=window.AtlasBearing
// daylight.js is loaded after this file.
const light_=()=>window.AtlasDaylight
const angles=[45,135,225,315]
const still=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches
const round=n=>Math.round(n*10)/10
// The same projection as the scene, always at its standard height.
function projector(angle){
 const [sx,sy]=Bearing.camera(angle)
 return (x,y,z=0)=>[.8660254*(sy*x-sx*y),(sx*x+sy*y)/2-z]
}
// 1.7 m tall, drawn upright on the screen at a point of the ground.
function person([x,y],night){
 const c=night?'#8fa3c4':'#4b5563'
 return '<g data-person="" transform="translate('+round(x)+' '+round(y)+')" fill="'+c+'"><ellipse cy="10" rx="330" ry="150" opacity=".18"/>'+
  '<circle cy="-1560" r="140"/><path d="M-215-1330q0-60 70-60h290q70 0 70 60v560q0 45-45 45t-45-45v-430h-20V-60q0 60-60 60t-60-60v-620h-10v620q0 60-60 60t-60-60v-1140h-20v430q0 45-45 45t-45-45z"/></g>'
}
const glow=(id,color)=>'<radialGradient id="'+id+'"><stop stop-color="#fffad9"/><stop offset=".28" stop-color="'+(color||'#ffd671')+
 '" stop-opacity=".75"/><stop offset="1" stop-color="'+(color||'#ffad43')+'" stop-opacity="0"/></radialGradient>'
// Lamps and their light on the ground. `power` 0 shows the lamps alone.
function lamps(o,angle,power,prefix){
 let defs='',floor='',bulbs=''
 const reach=[]
 if(o.lights)for(const [i,light] of light_().drawingLights(o,angle).entries()){
  const {source:[x,y],pool:[u,v],front,core,radius,color,gain}=light,id=prefix+i
  if(power&&gain){
   defs+=glow(id,color)
   floor+='<ellipse cx="'+round(u)+'" cy="'+round(v)+'" rx="'+round(radius)+'" ry="'+round(radius*.577)+'" fill="url(#'+id+')" opacity="'+Math.min(1,.7*gain*power)+'"/>'
   reach.push([u-radius,v-radius*.577,u+radius,v+radius*.577])
  }
  if(!front)continue
  if(power&&gain)bulbs+='<circle cx="'+round(x)+'" cy="'+round(y)+'" r="'+round(core*8*Math.sqrt(gain))+'" fill="url(#'+id+')" opacity="'+Math.min(1,gain*power)+'"/>'
  bulbs+='<circle data-lamp="'+i+'" cx="'+round(x)+'" cy="'+round(y)+'" r="'+round(core)+'" fill="'+(power?'#fffce4':color||'#ffc24d')+'" opacity="'+(power?Math.min(1,gain):1)+'"/>'
 }
 return {defs:defs&&'<defs>'+defs+'</defs>',floor,bulbs,reach}
}
function solid(o,angle,night){
 return Bearing.isometric(()=>{
  const {html,box}=E.draw(o,angle),light=lamps(o,angle,night?1:0,'turnGlow'+(angle|0)+'-')
  return {box,light,html:night?light_().night(html):light_().plain(html)}
 })
}
// The four directions as separate pictures, for files.
function views(o,night=false){
 return angles.map(a=>{
  const {box:[x,y,w,h],light,html}=solid(o,a,night)
  let [l,t,r,b]=[x,y,x+w,y+h]
  if(night){
   const pad=Math.min(w,h)*.15
   l-=pad;t-=pad;r+=pad;b+=pad
   for(const q of light.reach){l=Math.min(l,q[0]);t=Math.min(t,q[1]);r=Math.max(r,q[2]);b=Math.max(b,q[3])}
  }
  const view=[l,t,r-l,b-t].map(round)
  return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+view.join(' ')+'">'+light.defs+
   (night?'<rect x="'+view[0]+'" y="'+view[1]+'" width="'+view[2]+'" height="'+view[3]+'" fill="#182740"/>':'')+light.floor+html+light.bulbs+'</svg>'
 })
}
function sheet(o,night){
 const content=views(o,night).map((svg,i)=>{
  const x=i%2*600,y=Math.floor(i/2)*500
  return svg.replace('<svg ','<svg x="'+(x+35)+'" y="'+(y+20)+'" width="530" height="410" ')+
   '<text x="'+(x+300)+'" y="'+(y+470)+'" font-size="22" text-anchor="middle" fill="#1f2328">'+angles[i]+'°</text>'
 }).join('')
 return new Blob(['<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="1000" viewBox="0 0 1200 1000" font-family="Arial,Apple SD Gothic Neo,Malgun Gothic,sans-serif">'+content+'</svg>'],{type:'image/svg+xml'})
}

// host: a focusable element that holds one <svg>.
function create(host){
 let model,night=false,angle=45,target=45,frame,drag
 const svg=host.querySelector('svg')
 function draw(){
  if(!model)return
  const {html,light}=solid(model,angle,night),{widthMm:w,heightMm:h,depthMm:d}=model
  // One frame for all directions, otherwise the building breathes as it turns.
  const r=Math.hypot(w,d)/2,floor=model.kind==='space',tall=Math.max(h,floor?1900:1900)
  const point=projector(angle),[sx,sy]=Bearing.camera(angle)
  const at=floor?[0,0]:[Math.sign(sx||1)*(sx*sy<0?w/2+900:w/2-Math.min(700,w/2)),Math.sign(sy||1)*(sx*sy<0?d/2-Math.min(700,d/2):d/2+900)]
  const here=point(at[0],at[1],floor?h:0)
  const pad=Math.max(700,r*.07),L=-1.2247*r-pad,T=-tall-.7071*r-pad,R=-L,B=.7071*r+pad+(floor?0:400)
  svg.setAttribute('viewBox',[L,T,R-L,B-T].map(round).join(' '))
  const ground='<ellipse cx="0" cy="0" rx="'+round(1.16*r+500)+'" ry="'+round(.67*r+290)+'" fill="'+(night?'#1d2c47':'#e8eaed')+'"/>'
  svg.innerHTML=light.defs+ground+light.floor+html+light.bulbs+person(here,night)
  host.classList.toggle('night',night)
 }
 function rest(){
  cancelAnimationFrame(frame)
  let last,speed=0
  if(still()){angle=target;draw();return}
  const turn=now=>{
   const dt=Math.min(.032,(now-(last??now))/1000)
   last=now
   // Critically damped, from wherever the hand let go.
   const k=(2*Math.PI/.3)**2,c=2*Math.sqrt(k)
   for(let i=0;i<4;i++){speed+=(k*(target-angle)-c*speed)*dt/4;angle+=speed*dt/4}
   if(Math.abs(target-angle)<.3&&Math.abs(speed)<4){angle=target=(target%360+360)%360;draw();return}
   draw();frame=requestAnimationFrame(turn)
  }
  frame=requestAnimationFrame(turn)
 }
 function turn(steps){target=Math.round((target-45)/90)*90+45+steps*90;rest()}
 host.onpointerdown=e=>{
  if(drag||e.button!==0||e.target.closest('button'))return
  cancelAnimationFrame(frame)
  host.setPointerCapture(e.pointerId)
  drag={id:e.pointerId,x:e.clientX,from:angle,last:[[e.timeStamp,e.clientX]]}
 }
 host.onpointermove=e=>{
  if(drag?.id!==e.pointerId)return
  drag.last.push([e.timeStamp,e.clientX]);if(drag.last.length>5)drag.last.shift()
  angle=drag.from-(e.clientX-drag.x)*180/Math.max(220,host.clientWidth)
  draw()
 }
 host.onpointerup=host.onpointercancel=e=>{
  if(drag?.id!==e.pointerId)return
  // A flick carries on to the next direction.
  const [t,x]=drag.last[0],speed=e.type==='pointerup'&&e.timeStamp-t<120?(e.clientX-x)/Math.max(8,e.timeStamp-t):0
  drag=null
  target=Math.round((angle-speed*60-45)/90)*90+45
  rest()
 }
 host.onkeydown=e=>{
  const way={ArrowLeft:1,ArrowRight:-1}[e.key]
  if(!way||e.target.closest('button'))return
  e.preventDefault();cancelAnimationFrame(frame)
  angle=target=((Math.round((target-45)/90)*90+45+way*90)%360+360)%360
  draw()
 }
 return {turn,show(next,dark=false){model=next;night=dark;draw()},clear(){model=null;cancelAnimationFrame(frame);svg.replaceChildren();angle=target=45},
  get angle(){return target}}
}
return {create,views,sheet,projector,person,angles}
})()
