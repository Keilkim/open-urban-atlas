// Keep the catalogue's four authored rotations intact. An optional residual
// belongs to this placement in the east/south world, independent of the camera.
globalThis.AtlasBearing=(()=>{
'use strict'
function normal(deg){return deg>0&&deg<360&&deg%90===0?deg:Math.round((deg%360+360)%360*1e6)/1e6%360}
function angle(item){return normal((item.rotation||0)+(item.options?.mapAngleDeg||0))}
function rot(point,deg){
 if(deg%90===0)return Recipes.rot(point,deg)
 const [x,y,z=0]=point
 const a=deg*Math.PI/180,c=Math.cos(a),s=Math.sin(a)
 const u=x*c-y*s,v=x*s+y*c
 return [Math.abs(u)<1e-12?0:u,Math.abs(v)<1e-12?0:v,z]
}
const camera=view=>rot([1,1],45-view)
// The original recipes position children on a quarter-turned local plan.
// Rotate their anchors together around the parent's installation point.
function parts(root,plan){
 const delta=root.options?.mapAngleDeg
 if(!delta)return plan
 const [x,y]=root.position
 plan.parts=plan.parts.map(p=>{
  if(p.instanceId===root.instanceId)return p
  const [u,v,z]=p.position,[a,b]=rot([u-x,v-y],delta)
  return {...p,position:[x+a,y+b,z],options:{...p.options,mapAngleDeg:delta}}
 })
 return plan
}
// Orthographic camera. At the isometric elevation all three world axes
// have equal projected lengths. Keep the original constants at that stop.
const isoPitch=Math.atan(1/Math.SQRT2)*180/Math.PI
let pitch=isoPitch,g=1,h=1
function setPitch(degrees=isoPitch){
 if(degrees===pitch)return
 pitch=degrees
 const a=pitch*Math.PI/180
 g=pitch===isoPitch?1:Math.sin(a)*Math.sqrt(3)
 h=pitch===isoPitch?1:Math.cos(a)*Math.sqrt(1.5)
}
function isometric(draw){
 const old=pitch
 if(old===isoPitch)return draw()
 setPitch()
 try{return draw()}finally{setPitch(old)}
}
const meets=(p,q)=>p[0]<q[0]+q[2]&&q[0]<p[0]+p[2]&&p[1]<q[1]+q[3]&&q[1]<p[1]+p[3]
// Which parts of a list meet a box on the drawing, by their place in the list. The
// parts are sorted into squares first: a long street has hundreds of bridge and lot
// parts, and to compare each with all others at every step of the hand is too slow.
const SQUARE=12000
function finder(list){
 const squares=new Map(),large=[]
 const span=([x,y,w,h])=>[Math.floor(x/SQUARE),Math.floor(y/SQUARE),Math.floor((x+w)/SQUARE),Math.floor((y+h)/SQUARE)]
 const wide=([l,t,r,b])=>!((r-l+1)*(b-t+1)<100)
 list.forEach((p,i)=>{
  const at=span(p.box),[l,t,r,b]=at
  if(wide(at))large.push(i)
  else for(let x=l;x<=r;x++)for(let y=t;y<=b;y++){
   const key=x*1e6+y,some=squares.get(key)
   if(some)some.push(i)
   else squares.set(key,[i])
  }
 })
 const last=new Int32Array(list.length)
 let turn=0
 return box=>{
  const at=span(box),[l,t,r,b]=at,found=[]
  if(wide(at))return list.flatMap((p,i)=>meets(p.box,box)?[i]:[])
  turn++
  const look=i=>{
   if(last[i]===turn)return
   last[i]=turn
   if(meets(list[i].box,box))found.push(i)
  }
  large.forEach(look)
  for(let x=l;x<=r;x++)for(let y=t;y<=b;y++)squares.get(x*1e6+y)?.forEach(look)
  return found.sort((a,b)=>a-b)
 }
}
return {normal,angle,rot,camera,parts,finder,isoPitch,setPitch,isometric,
 get pitch(){return pitch},get tilted(){return pitch!==isoPitch},get g(){return g},get h(){return h}}
})()
