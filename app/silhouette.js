// The outer contour of a drawn thing as one path, whatever it is made of. The
// shapes are filled into a small mask, whose border is then followed.
(function(root){
'use strict'
const pad=3
let sheet
const matrix=node=>node.transform?.baseVal.consolidate()?.matrix
function paint(g,node,ink){
 if(node.nodeType!==1||node.getAttribute('display')==='none')return
 const own={...ink}
 for(const key of ['fill','stroke','stroke-width'])if(node.hasAttribute(key))own[key]=node.getAttribute(key)
 g.save()
 const m=matrix(node)
 if(m)g.transform(m.a,m.b,m.c,m.d,m.e,m.f)
 const n=key=>Number(node.getAttribute(key))||0
 let path
 switch(node.tagName){
  case 'use':{
   g.translate(n('x'),n('y'))
   const art=document.getElementById(node.getAttribute('href').slice(1))
   if(art)paint(g,art,own)
   break
  }
  case 'path':path=new Path2D(node.getAttribute('d'));break
  case 'polygon':path=new Path2D('M'+node.getAttribute('points')+'Z');break
  case 'polyline':path=new Path2D('M'+node.getAttribute('points'));break
  case 'line':path=new Path2D('M'+n('x1')+' '+n('y1')+'L'+n('x2')+' '+n('y2'));break
  case 'rect':path=new Path2D();path.rect(n('x'),n('y'),n('width'),n('height'));break
  case 'circle':path=new Path2D();path.arc(n('cx'),n('cy'),n('r'),0,7);break
  case 'ellipse':path=new Path2D();path.ellipse(n('cx'),n('cy'),n('rx'),n('ry'),0,0,7);break
  case 'g':case 'symbol':case 'svg':for(const child of node.children)paint(g,child,own)
 }
 if(path){
  if(own.fill!=='none')g.fill(path,node.getAttribute('fill-rule')||'nonzero')
  if(own.stroke&&own.stroke!=='none'){g.lineWidth=Number(own['stroke-width'])||1;g.stroke(path)}
 }
 g.restore()
}
// Follow the border of each filled patch once, the filled side on the right.
function rings(on,w,h){
 const seen=new Uint8Array(w*h),out=[]
 for(let y=1;y<h;y++)for(let x=1;x<w;x++){
  if(!on(x,y)||on(x,y-1)||seen[y*w+x])continue
  const ring=[]
  let px=x,py=y,dx=1,dy=0
  do{
   if(dx===1)seen[py*w+px]=1
   ring.push([px,py])
   px+=dx;py+=dy
   // The two cells ahead of this corner, left and right of the way.
   const left=on(px+(dx-1+dy)/2|0,py+(dy-1-dx)/2|0),right=on(px+(dx-1-dy)/2|0,py+(dy-1+dx)/2|0)
   if(left)[dx,dy]=[dy,-dx]
   else if(!right)[dx,dy]=[-dy,dx]
  }while(px!==x||py!==y||dx!==1)
  out.push(ring)
 }
 return out
}
const area=r=>Math.abs(r.reduce((s,[x,y],i)=>{const [u,v]=r[(i+1)%r.length];return s+x*v-u*y},0)/2)
// Drop the steps of the mask but keep the corners of the thing.
function plain(points,slack){
 const keep=new Uint8Array(points.length),stack=[[0,points.length-1]]
 keep[0]=keep[points.length-1]=1
 while(stack.length){
  const [a,b]=stack.pop(),[ax,ay]=points[a],dx=points[b][0]-ax,dy=points[b][1]-ay,len=Math.hypot(dx,dy)
  let far=slack,at=0
  for(let i=a+1;i<b;i++){
   const x=points[i][0]-ax,y=points[i][1]-ay,off=len?Math.abs(x*dy-y*dx)/len:Math.hypot(x,y)
   if(off>far){far=off;at=i}
  }
  if(at){keep[at]=1;stack.push([a,at],[at,b])}
 }
 return points.filter((_,i)=>keep[i])
}
// A finer mask gives straighter long edges, for example round a whole street.
function trace(node,most=360){
 const box=node.getBBox()
 if(!(box.width>0||box.height>0))return ''
 const s=(most-2*pad)/Math.max(box.width,box.height)
 const w=Math.ceil(box.width*s)+2*pad,h=Math.ceil(box.height*s)+2*pad
 sheet||=document.createElement('canvas').getContext('2d',{willReadFrequently:true})
 sheet.canvas.width=w;sheet.canvas.height=h
 sheet.lineJoin=sheet.lineCap='round'
 sheet.setTransform(s,0,0,s,pad-box.x*s,pad-box.y*s)
 for(const child of node.children)paint(sheet,child,{})
 const {data}=sheet.getImageData(0,0,w,h)
 const on=(x,y)=>x>=0&&y>=0&&x<w&&y<h&&data[(y*w+x)*4+3]>90
 // The first ring round a patch is its outside. Holes stay unmarked.
 const all=rings(on,w,h),big=Math.max(0,...all.map(area))
 return all.filter(r=>area(r)>=big*.02).map(r=>{
  const half=r.length>>1,line=[...plain(r.slice(0,half+1),1.1),...plain([...r.slice(half),r[0]],1.1).slice(1,-1)]
  return 'M'+line.map(([x,y])=>Math.round((x-pad)/s+box.x)+' '+Math.round((y-pad)/s+box.y)).join('L')+'Z'
 }).join('')
}
root.AtlasSilhouette={trace}
})(window)
