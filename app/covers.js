// What a drawing covers on the screen, as plain outlines in its own millimetres. Shade that
// falls on a car or a tree is cut out along them, see wallshade.js. A drawing that comes with
// an outline (app/outlines.js) uses that one. From any other side its largest faces will do.
globalThis.AtlasCovers=(()=>{
'use strict'
const area=s=>{let sum=0;for(let i=0,j=s.length-1;i<s.length;j=i++)sum+=s[j][0]*s[i][1]-s[j][1]*s[i][0];return sum/2}
const numbers=text=>(text.match(/-?\d*\.?\d+(?:e-?\d+)?/g)||[]).map(Number)
const pairs=v=>{const out=[];for(let i=1;i<v.length;i+=2)out.push([v[i-1],v[i]]);return out}
// The closed lines of a path. A curve counts with its ends, there are hardly any.
function lines(d){
 const out=[];let ring=[],x=0,y=0
 for(const [,key,rest] of d.matchAll(/([a-z])([^a-z]*)/gi)){
  const v=numbers(rest),k=key.toUpperCase(),by=key===k?0:1
  if(k==='Z'){if(ring.length)[x,y]=ring[0];continue}
  if(k==='M'&&ring.length){out.push(ring);ring=[]}
  const step={H:1,V:1,C:6,S:4,Q:4,A:7}[k]||2
  for(let i=step-1;i<v.length;i+=step){
   if(k==='H')x=v[i]+by*x
   else if(k==='V')y=v[i]+by*y
   else{x=v[i-1]+by*x;y=v[i]+by*y}
   ring.push([x,y])
  }
 }
 return ring.length?out.concat([ring]):out
}
const oval=(x,y,a,b)=>Array.from({length:16},(_,i)=>[x+a*Math.cos(i*Math.PI/8),y+b*Math.sin(i*Math.PI/8)])
// A thick line is a limb or a branch.
const limb=(points,wide)=>points.slice(1).flatMap((q,i)=>{
 const p=points[i],n=Math.hypot(q[0]-p[0],q[1]-p[1])
 if(n<1)return []
 const u=(q[0]-p[0])/n*wide/2,v=(q[1]-p[1])/n*wide/2,k=.6
 return [[[p[0]-u*k-v,p[1]-v*k+u],[p[0]-u*k+v,p[1]-v*k-u],[q[0]+u*k+v,q[1]+v*k-u],[q[0]+u*k-v,q[1]+v*k+u]]]
})
function gather(node,out,m){
 if(node.nodeType!==1||node.getAttribute('display')==='none')return
 const own=node.transform?.baseVal.consolidate()?.matrix
 if(own){const {a,b,c,d,e,f}=own;m=[m[0]*a+m[2]*b,m[1]*a+m[3]*b,m[0]*c+m[2]*d,m[1]*c+m[3]*d,m[0]*e+m[2]*f+m[4],m[1]*e+m[3]*f+m[5]]}
 const n=key=>Number(node.getAttribute(key))||0,wide=n('stroke-width')
 let rings=[]
 switch(node.localName){
  case 'g':case 'svg':for(const child of node.children)gather(child,out,m);return
  case 'use':{
   const art=document.getElementById(node.getAttribute('href').slice(1)),x=n('x'),y=n('y')
   if(art)gather(art,out,[m[0],m[1],m[2],m[3],m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]])
   return
  }
  case 'polygon':rings=[pairs(numbers(node.getAttribute('points')||''))];break
  case 'path':rings=lines(node.getAttribute('d')||'');break
  case 'rect':{const x=n('x'),y=n('y'),w=n('width'),h=n('height');rings=[[[x,y],[x+w,y],[x+w,y+h],[x,y+h]]];break}
  case 'circle':rings=[oval(n('cx'),n('cy'),n('r'),n('r'))];break
  case 'ellipse':rings=[oval(n('cx'),n('cy'),n('rx'),n('ry'))];break
  case 'polyline':case 'line':
   if(wide<60)return
   rings=limb(node.localName==='line'?[[n('x1'),n('y1')],[n('x2'),n('y2')]]:pairs(numbers(node.getAttribute('points')||'')),wide)
 }
 if(!/^(polyline|line)$/.test(node.localName)&&node.getAttribute('fill')==='none')return
 for(const ring of rings)if(ring.length>2)out.push(ring.map(([x,y])=>[m[0]*x+m[2]*y+m[4],m[1]*x+m[3]*y+m[5]]))
}
const within=(ring,[x,y])=>{
 let on=false
 for(let i=0,j=ring.length-1;i<ring.length;j=i++){
  const [a,b]=ring[i],[c,d]=ring[j]
  if(b>y!==d>y&&x<(c-a)*(y-b)/(d-b)+a)on=!on
 }
 return on
}
// Faces that lie on a larger one add nothing. All run the same way round, so that together
// they fill what they cover once.
function outer(rings,least=300){
 const list=rings.map(ring=>({ring,size:area(ring)})).filter(q=>Math.abs(q.size)>least).sort((p,q)=>Math.abs(q.size)-Math.abs(p.size)),out=[]
 for(const {ring,size} of list)if(!out.some(big=>ring.every(q=>within(big,q))))out.push(size<0?ring.reverse():ring)
 return out
}
const box=rings=>{
 let l=Infinity,t=Infinity,r=-Infinity,b=-Infinity
 for(const ring of rings)for(const [x,y] of ring){if(x<l)l=x;if(x>r)r=x;if(y<t)t=y;if(y>b)b=y}
 return [l,t,r,b]
}
const cover=rings=>rings?.length?{rings,box:box(rings)}:null
const texts=new Map(),nodes=new WeakMap()
function keep(map,key,make){
 if(!map.has(key)){
  if(map.size>400)map.clear()
  map.set(key,cover(make()))
 }
 return map.get(key)
}
// Outlines that come with a drawing: a hole in it runs the other way round.
const given=d=>{
 const rings=lines(d)
 return rings.map(ring=>{
  const inside=rings.filter(big=>big!==ring&&within(big,ring[0])).length%2
  return area(ring)>0===!inside?ring:ring.reverse()
 })
}
const faces=node=>{const out=[];gather(node,out,[1,0,0,1,0,0]);return outer(out)}
let sheet
// A part of the drawing of the scene, as editor.js hands it over. Null while its picture is
// still on the way, or when there is nothing to cut along.
function of(p){
 if(p.html)return keep(texts,p.html,()=>{
  sheet||=document.createElementNS('http://www.w3.org/2000/svg','g')
  sheet.innerHTML=p.html
  const rings=faces(sheet)
  sheet.textContent=''
  return rings
 })
 let node=p.key&&document.getElementById(p.key)
 // A tree of an apartment complex is a picture in the picture of the complex.
 if(node&&p.member!=null)node=document.getElementById(node.querySelector('[data-member="f'+p.member+'"]>use')?.getAttribute('href').slice(1))
 if(!node||node.hasAttribute('data-art-pending'))return null
 return node._outline?keep(texts,node._outline,()=>given(node._outline)):keep(nodes,node,()=>faces(node))
}
return {of,outer,lines}
})()
