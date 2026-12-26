// node tools/build_silhouettes.js code [code …]   writes app/outlines.js for these drawings only
// node tools/build_silhouettes.js --compare code … prints how far the stored outlines are from it
// The same outer outlines and inner edges as tools/build_outlines.py, without a
// geometry library. Run it after tools/build_pack.py. Other drawings are left alone.
'use strict'
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict')
const app=name=>path.join(__dirname,'../app',name)
const read=name=>{const window={};vm.runInNewContext(fs.readFileSync(app(name),'utf8'),{window});return window}
const python=fs.readFileSync(path.join(__dirname,'build_outlines.py'),'utf8')
const listed=(name,code)=>new RegExp(name+' = [({][^)}]*"'+code.replaceAll('.','\\.')+'"').test(python)
const near=/^(people|vehicle|street_furniture|landscape)\./
const attr=(tag,name)=>tag.match(new RegExp(' '+name+'="([^"]*)"'))?.[1]
const numbers=text=>text.trim().split(/\s+/).map(q=>q.split(',').map(Number))

function structural(code,width){
 if(listed('LINE_ONLY',code)||code==='street_furniture.planter')return width
 return (listed('STRUCTURAL',code)||near.test(code))&&width>=24?width:0
}
function capsule([ax,ay],[bx,by],r){
 const t=Math.atan2(by-ay,bx-ax),arc=(x,y,from)=>Array.from({length:9},(_,i)=>[x+r*Math.cos(from+i*Math.PI/8),y+r*Math.sin(from+i*Math.PI/8)])
 return [...arc(bx,by,t-Math.PI/2),...arc(ax,ay,t+Math.PI/2)]
}
const box=points=>{
 let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity
 for(const [x,y] of points){a=Math.min(a,x);b=Math.min(b,y);c=Math.max(c,x);d=Math.max(d,y)}
 return [a,b,c,d]
}
function inside(points,x,y){
 let odd=false
 for(let i=0,j=points.length-1;i<points.length;j=i++){
  const [ax,ay]=points[i],[bx,by]=points[j]
  if((ay>y)!==(by>y)&&x<(bx-ax)*(y-ay)/(by-ay)+ax)odd=!odd
 }
 return odd
}
// Every edge is cut where another one meets it. A piece belongs to the outline
// when exactly one of its two sides is covered.
function union(shapes){
 const list=shapes.map(points=>({points,box:box(points)}))
 const edges=list.flatMap(({points})=>points.map((a,i)=>[a,points[(i+1)%points.length]])).filter(([a,b])=>Math.hypot(a[0]-b[0],a[1]-b[1])>1e-6)
 const covered=(x,y)=>list.some(({points,box:[a,b,c,d]})=>x>=a&&x<=c&&y>=b&&y<=d&&inside(points,x,y))
 const cell=60,grid=new Map(),cuts=edges.map(()=>[0,1])
 const cells=([[ax,ay],[bx,by]],each)=>{
  for(let i=Math.floor(Math.min(ax,bx)/cell);i<=Math.floor(Math.max(ax,bx)/cell);i++)
   for(let j=Math.floor(Math.min(ay,by)/cell);j<=Math.floor(Math.max(ay,by)/cell);j++)each(i+','+j)
 }
 edges.forEach((edge,n)=>cells(edge,key=>grid.get(key)?.push(n)??grid.set(key,[n])))
 const at=(n,[x,y])=>{
  const [[ax,ay],[bx,by]]=edges[n],dx=bx-ax,dy=by-ay,l=Math.hypot(dx,dy),t=((x-ax)*dx+(y-ay)*dy)/(l*l)
  if(t>0&&t<1&&Math.abs((x-ax)*dy-(y-ay)*dx)/l<1e-4)cuts[n].push(t)
 }
 edges.forEach((edge,n)=>{
  const seen=new Set()
  cells(edge,key=>{for(const m of grid.get(key))if(m>n)seen.add(m)})
  const [[ax,ay],[bx,by]]=edge
  for(const m of seen){
   const [[cx,cy],[dx,dy]]=edges[m],q=(bx-ax)*(dy-cy)-(by-ay)*(dx-cx)
   at(n,edges[m][0]);at(n,edges[m][1]);at(m,edge[0]);at(m,edge[1])
   if(Math.abs(q)<1e-9)continue
   const t=((cx-ax)*(dy-cy)-(cy-ay)*(dx-cx))/q,u=((cx-ax)*(by-ay)-(cy-ay)*(bx-ax))/q
   if(t>0&&t<1&&u>0&&u<1){cuts[n].push(t);cuts[m].push(u)}
  }
 })
 const name=([x,y])=>Math.round(x*500)+','+Math.round(y*500),out=new Map(),seen=new Set()
 edges.forEach(([a,b],n)=>{
  const list=cuts[n].sort((p,q)=>p-q),point=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]
  for(let i=1;i<list.length;i++){
   let p=point(list[i-1]),q=point(list[i])
   const l=Math.hypot(q[0]-p[0],q[1]-p[1])
   if(name(p)===name(q))continue
   const nx=-(q[1]-p[1])/l*.004,ny=(q[0]-p[0])/l*.004,x=(p[0]+q[0])/2,y=(p[1]+q[1])/2
   const left=covered(x+nx,y+ny),right=covered(x-nx,y-ny)
   if(left===right)continue
   if(!left)[p,q]=[q,p]
   const key=name(p)+'>'+name(q)
   if(seen.has(key))continue
   seen.add(key)
   out.get(name(p))?.push([p,q])??out.set(name(p),[[p,q]])
  }
 })
 const rings=[]
 for(const start of out.values())while(start.length){
  let [p,q]=start.pop()
  const ring=[p]
  for(let steps=0;steps<1e5&&name(q)!==name(ring[0]);steps++){
   ring.push(q)
   const next=out.get(name(q))
   if(!next?.length)break
   // At a point where two loops touch, keep to the outer one.
   const from=Math.atan2(p[1]-q[1],p[0]-q[0]),turn=([,r])=>((Math.atan2(r[1]-q[1],r[0]-q[0])-from)%(2*Math.PI)+2*Math.PI)%(2*Math.PI)
   next.sort((a,b)=>turn(a)-turn(b))
   ;[p,q]=next.pop()
  }
  if(ring.length>2)rings.push(ring)
 }
 return rings
}
const area=r=>r.reduce((sum,[x,y],i)=>sum+x*r[(i+1)%r.length][1]-r[(i+1)%r.length][0]*y,0)/2
function simplify(ring,tolerance){
 const far=(a,b)=>{
  let best=0,at=-1
  const [ax,ay]=ring[a],[bx,by]=ring[b%ring.length],l=Math.hypot(bx-ax,by-ay)
  for(let i=a+1;i<b;i++){
   const [x,y]=ring[i],d=l?Math.abs((x-ax)*(by-ay)-(y-ay)*(bx-ax))/l:Math.hypot(x-ax,y-ay)
   if(d>best){best=d;at=i}
  }
  return best>tolerance?[...far(a,at),at,...far(at,b)]:[]
 }
 let half=0
 ring.forEach(([x,y],i)=>{if(Math.hypot(x-ring[0][0],y-ring[0][1])>Math.hypot(ring[half][0]-ring[0][0],ring[half][1]-ring[0][1]))half=i})
 return [0,...far(0,half),half,...far(half,ring.length)].map(i=>ring[i])
}
const coord=v=>Math.abs(v)>=.05?String(+v.toFixed(1)):'0'
function draw(points,closed){
 const list=points.map(([x,y])=>coord(x)+' '+coord(y)).filter((p,i,a)=>p!==a[i-1])
 if(list.length>1&&list[0]===list.at(-1)){list.pop();closed=true}
 return list.length<(closed?3:2)?'':'M'+list[0]+'L'+list.slice(1).join(' ')+(closed?'Z':'')
}
function away([x,y],[[ax,ay],[bx,by]]){
 const dx=bx-ax,dy=by-ay,t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(dx*dx+dy*dy||1)))
 return Math.hypot(x-ax-t*dx,y-ay-t*dy)
}
function outline(code,body){
 const shapes=[],strokes=new Map()
 let index=0
 for(const [tag,kind] of body.matchAll(/<(polygon|polyline)\b[^>]*>/g)){
  const points=numbers(attr(tag,'points')),width=Number(attr(tag,'stroke-width')||0)
  if(kind==='polyline'){
   const w=structural(code,width)
   if(w)for(let i=1;i<points.length;i++)shapes.push(capsule(points[i-1],points[i],w/2))
   continue
  }
  if(attr(tag,'stroke')&&attr(tag,'stroke')!=='none'&&width>0)strokes.set(index,points)
  index++
  if(listed('SLABS',code)&&attr(tag,'data-fill')!=='roadFill')continue
  if(attr(tag,'fill')==='none'||Number(attr(tag,'opacity')||1)<=0)continue
  shapes.push(points)
 }
 const frames=listed('FRAMES',code)
 const rings=union(shapes).filter(r=>Math.abs(area(r))>.01)
 const shells=rings.filter(r=>area(r)>0)
 const solid=shells.filter(r=>!shells.some(s=>s!==r&&area(s)>area(r)&&inside(s,(r[0][0]+r[1][0])/2,(r[0][1]+r[1][1])/2))),shown=frames?rings:solid
 assert(solid.length,code)
 const edge=shown.flatMap(r=>r.map((a,i)=>[a,r[(i+1)%r.length]])),cell=40,grid=new Map()
 for(const e of edge){
  const [[ax,ay],[bx,by]]=e
  for(let i=Math.floor((Math.min(ax,bx)-2)/cell);i<=Math.floor((Math.max(ax,bx)+2)/cell);i++)
   for(let j=Math.floor((Math.min(ay,by)-2)/cell);j<=Math.floor((Math.max(ay,by)+2)/cell);j++){
    const key=i+','+j;grid.get(key)?.push(e)??grid.set(key,[e])
   }
 }
 const distance=([x,y])=>Math.min(9,...(grid.get(Math.floor(x/cell)+','+Math.floor(y/cell))||[]).map(e=>away([x,y],e)))
 const inner={}
 for(const [n,points] of strokes){
  const pieces=[]
  let piece=[],shared=0
  points.forEach((a,i)=>{
   const b=points[(i+1)%points.length],l=Math.hypot(b[0]-a[0],b[1]-a[1]),steps=Math.max(1,Math.ceil(l)),at=t=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t]
   let before=distance(a)
   if(before>1&&!piece.length)piece=[a]
   for(let k=1;k<=steps;k++){
    const now=distance(at(k/steps))
    if(distance(at((k-.5)/steps))<.02)shared+=l/steps
    if((now>1)!==(before>1)){
     let lo=(k-1)/steps,hi=k/steps
     for(let j=0;j<12;j++){const mid=(lo+hi)/2;if((distance(at(mid))>1)===(before>1))lo=mid;else hi=mid}
     if(now>1)piece=[at(hi)]
     else{piece.push(at(lo));pieces.push(piece);piece=[]}
    }
    before=now
   }
   if(before>1)piece.push(b)
  })
  // The last piece goes on where the first one began.
  if(piece.length){
   if(pieces.length&&distance(points[0])>1)pieces[0]=[...piece,...pieces[0].slice(1)]
   else pieces.push(piece)
  }
  if(shared<.5)continue
  inner[n]=pieces.filter(q=>q.length>1&&q.reduce((sum,b,i)=>sum+(i?Math.hypot(b[0]-q[i-1][0],b[1]-q[i-1][1]):0),0)>.1).map(q=>draw(q)).join('')
 }
 const [x0,y0,x1,y1]=box(solid.flat()),tolerance=Math.min(3,Math.max(.1,Math.hypot(x1-x0,y1-y0)*.00038))
 return {path:shown.map(r=>draw(simplify(r,tolerance),true)).join(''),inner,area:solid.reduce((sum,r)=>sum+area(r),0)}
}
module.exports={outline,union,area,simplify}
if(require.main===module){
 const codes=process.argv.slice(2).filter(a=>!a.startsWith('--')),compare=process.argv.includes('--compare')
 const {VIEWS}=read('views.js'),{OUTLINES,INNER_EDGES}=read('outlines.js')
 for(const code of codes){
  assert(VIEWS[code],code)
  const made={},edges={}
  for(const angle of ['45','135','225','315']){
   const o=outline(code,VIEWS[code][angle])
   made[angle]=o.path;edges[angle]=o.inner
   if(!compare)continue
   const loops=d=>d.split('M').slice(1).map(s=>s.replace('Z','').replace('L',' ').trim().split(' ').map(Number)).map(v=>v.filter((_,i)=>i%2===0).map((x,i)=>[x,v[i*2+1]]))
   const a=loops(o.path),b=loops(OUTLINES[code][angle]),size=list=>list.reduce((sum,r)=>sum+Math.abs(area(r)),0)
   const off=(p,q)=>Math.max(...p.flat().map(point=>Math.min(...q.flatMap(r=>r.map((c,i)=>away(point,[c,r[(i+1)%r.length]]))))))
   const keys=o=>Object.keys(o).join(' '),length=o=>Object.values(o).join('').length
   console.log(code,angle,'loops',a.length,b.length,'area',(size(a)/size(b)).toFixed(5),'farthest mm',Math.max(off(a,b),off(b,a)).toFixed(2),
    'inner',keys(o.inner)===keys(INNER_EDGES[code][angle])?'same':'made '+keys(o.inner)+' | stored '+keys(INNER_EDGES[code][angle]),length(o.inner),length(INNER_EDGES[code][angle]))
  }
  if(!compare){OUTLINES[code]=made;INNER_EDGES[code]=edges}
 }
 if(!compare)fs.writeFileSync(app('outlines.js'),Object.entries({OUTLINES,INNER_EDGES}).map(([k,v])=>'window.'+k+'='+JSON.stringify(v)+';\n').join(''))
}
