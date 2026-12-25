// The big picture of the drawing dialog. Everything about a building is said
// with the hand on the picture itself: its corners, its size, the part that
// grows and what shines at night. The controller (drawing.js) owns the drawing
// and its history, this file only paints and follows the hand.
window.AtlasStage=(()=>{
'use strict'
const E=window.AtlasExtrude,B=window.AtlasBays,St=window.AtlasStraighten,Facility=window.AtlasFacility
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
const copy=value=>JSON.parse(JSON.stringify(value))
const grid=n=>Math.round(n/100)*100
const px=n=>Math.round(n*10)/10
const metres=n=>(Math.round(n/100)/10).toFixed(1).replace(/\.0$/,'')+' m'
const still=()=>window.matchMedia('(prefers-reduced-motion: reduce)').matches
const coarse=()=>window.matchMedia('(pointer: coarse)').matches
const xAxis=axis=>axis==='x'
const sizeKey=axis=>xAxis(axis)?'widthMm':'heightMm'
const icons={
 lock:'M-3.6-.6h7.2v5.4h-7.2zM-2.2-.6v-1.7a2.2 2.2 0 0 1 4.4 0v1.7',
 right:'M-7 0H6M1-5l5 5-5 5',left:'M7 0H-6M-1-5l-5 5 5 5',up:'M0 7V-6M-5-1l5-5 5 5'
}
const personMm=520
const text=(x,y,value,more='')=>'<text x="'+px(x)+'" y="'+px(y)+'" text-anchor="middle" '+more+'>'+value+'</text>'
const rect=(x,y,w,h,more='')=>'<rect x="'+px(x)+'" y="'+px(y)+'" width="'+px(Math.max(0,w))+'" height="'+px(Math.max(0,h))+'" '+more+'/>'
const path=(d,more='')=>'<path d="'+d+'" '+more+'/>'

// Resistance past a limit instead of a wall.
const rubber=(over,reach)=>over*reach*.55/(reach+.55*over)

// --- painting the front -----------------------------------------------------
function paintFront(ctx,o,f,photo){
 const {left,top,k}=f,W=o.widthMm*k,H=o.heightMm*k
 ctx.save()
 ctx.beginPath()
 E.contour(o).forEach(([x,y],i)=>ctx[i?'lineTo':'moveTo'](left+x*k,top+y*k))
 ctx.closePath()
 if(photo){
  ctx.clip()
  const w=photo.width,h=photo.height
  for(const [x,y] of E.pieces(o)){
   const sx=x.from*w,sy=y.from*h,sw=(x.to-x.from)*w,sh=(y.to-y.from)*h
   // Half a pixel over the edge, or hairlines show between the pieces.
   if(sw>0&&sh>0)ctx.drawImage(photo,sx,sy,sw,sh,left+x.at*k-.4,top+y.at*k-.4,(x.end-x.at)*k+.8,(y.end-y.at)*k+.8)
  }
 }else{
  ctx.fillStyle=o.color;ctx.fill();ctx.clip()
  for(const {lo,hi,color} of E.patches(o)){
   ctx.fillStyle=color
   ctx.fillRect(left+lo[0]*W,top+lo[1]*H,(hi[0]-lo[0])*W,(hi[1]-lo[1])*H)
  }
 }
 ctx.restore()
}
// The same front after dark, with every lit window.
function paintNight(ctx,o,f,photo){
 const {left,top,k}=f,W=o.widthMm*k,H=o.heightMm*k
 paintFront(ctx,o,f,photo)
 ctx.save()
 ctx.beginPath()
 E.contour(o).forEach(([x,y],i)=>ctx[i?'lineTo':'moveTo'](left+x*k,top+y*k))
 ctx.closePath();ctx.clip()
 ctx.globalCompositeOperation='multiply';ctx.fillStyle='#46567d';ctx.fillRect(left,top,W,H)
 ctx.globalCompositeOperation='source-over';ctx.globalAlpha=.22;ctx.fillStyle='#0c1730';ctx.fillRect(left,top,W,H)
 ctx.globalAlpha=1
 const box=d=>[left+d.lo[0]*W,top+d.lo[1]*H,(d.hi[0]-d.lo[0])*W,(d.hi[1]-d.lo[1])*H],lit=[],signs=[]
 const written=new Set(photo?B.openings(o).filter(p=>p.role==='sign').map(p=>p.index):[])
 for(const d of E.patches(o)){
  const [x,y,w,h]=box(d)
  if(signs.some(q=>x>=q[0]-1&&y>=q[1]-1&&x+w<=q[2]+1&&y+h<=q[3]+1))continue
  if(d.lit&&written.has(d.index)){
   // A sign that shines shows its own lettering.
   const c=d.lit===true?E.roomLight:d.lit
   ctx.shadowColor=c;ctx.shadowBlur=clamp(h*.6,6,22);ctx.fillStyle=c;ctx.fillRect(x,y,w,h);ctx.shadowBlur=0
   // A reading is a pixel or two too large. Do not light up the wall around it.
   ctx.save();ctx.beginPath();ctx.rect(x+1.5,y+1.5,w-3,h-3);ctx.clip();paintFront(ctx,o,f,photo)
   ctx.globalCompositeOperation='soft-light';ctx.fillStyle=c;ctx.fillRect(x,y,w,h);ctx.restore()
   signs.push([x,y,x+w,y+h])
  }else if(d.lit){
   const c=d.lit===true?E.roomLight:d.lit
   ctx.shadowColor=c;ctx.shadowBlur=clamp(Math.min(w,h)*.5,4,18)
   ctx.fillStyle=c;ctx.fillRect(x,y,w,h);ctx.shadowBlur=0
   const g=ctx.createLinearGradient(0,y,0,y+h)
   g.addColorStop(0,'rgba(255,255,255,.34)');g.addColorStop(1,'rgba(255,170,60,.16)');ctx.fillStyle=g;ctx.fillRect(x,y,w,h)
   lit.push([x,y,x+w,y+h])
  }else if(lit.some(q=>x>=q[0]-1&&y>=q[1]-1&&x+w<=q[2]+1&&y+h<=q[3]+1)){
   // Bars and letters stand dark in front of the light.
   ctx.fillStyle=window.AtlasDaylight.nightColor(d.color);ctx.fillRect(x,y,w,h)
  }
 }
 ctx.restore()
}
function figure(x,ground,k,color){
 return '<g data-person="" transform="translate('+px(x)+' '+px(ground)+') scale('+k.toFixed(5)+')" fill="'+color+'">'+
  '<circle cy="-1560" r="140"/><path d="M-215-1330q0-60 70-60h290q70 0 70 60v560q0 45-45 45t-45-45v-430h-20V-60q0 60-60 60t-60-60v-620h-10v620q0 60-60 60t-60-60v-1140h-20v430q0 45-45 45t-45-45z"/></g>'
}
// A small picture of the front for the two ways to grow.
function thumb(canvas,o,photo){
 const W=canvas.clientWidth||150,H=canvas.clientHeight||92,d=window.devicePixelRatio||1
 canvas.width=W*d;canvas.height=H*d
 const ctx=canvas.getContext('2d'),k=Math.min((W-10)/o.widthMm,(H-10)/o.heightMm)
 ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,W,H)
 paintFront(ctx,o,{k,left:(W-o.widthMm*k)/2,top:H-5-o.heightMm*k},photo)
}

function create(host,api){
 const canvas=host.querySelector('canvas'),svg=host.querySelector('svg'),bubble=host.querySelector('.bubble'),loupe=host.querySelector('.loupe')
 const ctx=canvas.getContext('2d')
 let step='photo',drag=null,cam=null,held=null,frame=0,motion=0,points=false
 let axis='x',lamp=-1,patch=-1,vertex=-1,pulled=false,hoverTimer
 let shown=null // the drawing on the stage: its own size, or a try
 const room=()=>[host.clientWidth,host.clientHeight]
 // A phone on its side is wide, but there is hardly any height.
 const low=()=>host.clientHeight<300,narrow=()=>host.clientWidth<560||low()
 const state=()=>api.state()

 // --- the camera of the stage -----------------------------------------------
 function fitted(o){
  const [W,H]=room(),of=low()?{size:[70,20,70,30],stretch:[90,28,90,40],light:[110,14,110,20],plan:[110,14,60,32]}:
   narrow()?{size:[36,46,58,34],stretch:[52,48,42,44],light:[22,46,22,34],plan:[40,46,24,40]}:
   {size:[64,54,96,46],stretch:[104,60,104,62],light:[40,52,40,54],plan:[80,52,60,54]}
  const pad=step==='photo'?[14,14,14,14]:of[step==='plan'||o.kind==='space'?'plan':step].slice()
  if(step==='stretch'&&o.extend==='left')[pad[0],pad[2]]=[pad[2],pad[0]]
  // The person stands on the left, as large as the building makes them.
  const [w,h]=extent(o),beside=step==='size'&&o.kind!=='space'?personMm:0,k=Math.max(1e-6,Math.min((W-pad[0]-pad[2])/(w+beside),(H-pad[1]-pad[3])/h))
  const left=pad[0]+beside*k+(W-pad[0]-pad[2]-(w+beside)*k)/2,flat=step==='photo'||o.kind==='space'
  return {k,left,bottom:flat?pad[1]+(H-pad[1]-pad[3]+h*k)/2:H-pad[3]}
 }
 const extent=o=>step==='photo'?[api.photo().width,api.photo().height]:o.kind==='space'?[o.widthMm,o.depthMm]:[o.widthMm,o.heightMm]
 const view=(o=shown)=>{const [w,h]=extent(o);return {...cam,w:w*cam.k,h:h*cam.k,top:cam.bottom-h*cam.k,right:cam.left+w*cam.k}}
 // After a gesture the picture finds its place again. A new gesture stops it.
 function settle(){
  cancelAnimationFrame(motion)
  const from=cam,to=fitted(shown)
  if(!from||still()||Math.abs(from.k/to.k-1)<.002&&Math.abs(from.left-to.left)<1&&Math.abs(from.bottom-to.bottom)<1){cam=to;return}
  const start=performance.now()
  const move=now=>{
   const t=Math.min(1,(now-start)/220),e=1-(1-t)**4
   cam={k:from.k+(to.k-from.k)*e,left:from.left+(to.left-from.left)*e,bottom:from.bottom+(to.bottom-from.bottom)*e}
   paint()
   if(t<1)motion=requestAnimationFrame(move)
  }
  motion=requestAnimationFrame(move)
 }
 // While a side is pulled the other side stays where it is. What no longer
 // fits makes the whole picture smaller, the hand does not have to stop.
 function follow(o){
  const [W,H]=room(),[w,h]=extent(o),{k,left,bottom,right,turned}=held,edge=26
  const next=Math.min(k,turned?(right-edge)/w:(W-edge-left)/w,(bottom-edge)/h)
  cam={k:next,left:turned?right-w*next:left,bottom:Math.min(bottom,H-20)}
 }

 // --- drawing ---------------------------------------------------------------
 function draw({animate=false}={}){
  if(!host.clientWidth||!state()?.o&&step!=='photo'||step==='photo'&&!api.photo())return clear()
  shown=base(state().o)
  cancelAnimationFrame(motion);motion=0
  if(animate&&cam&&step!=='photo')settle()
  else cam=step==='photo'?fitted(null):fitted(shown)
  paint()
 }
 // The part that grows is chosen on the drawing as it was made. A copy that was
 // stretched in the scene shows its present size everywhere else.
 function base(o){
  if(step!=='stretch'||!o)return o
  const {x,y}=B.base(o)
  return {...o,widthMm:x,heightMm:y}
 }
 function clear(){
  cancelAnimationFrame(motion);motion=0;clearTimeout(hoverTimer);held=null
  ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,canvas.width,canvas.height);svg.replaceChildren();hide()
 }
 function paint(){
  const [W,H]=room(),d=Math.min(2.5,window.devicePixelRatio||1)
  if(canvas.width!==Math.round(W*d)||canvas.height!==Math.round(H*d)){canvas.width=Math.round(W*d);canvas.height=Math.round(H*d)}
  ctx.setTransform(d,0,0,d,0,0);ctx.clearRect(0,0,W,H)
  svg.setAttribute('viewBox','0 0 '+W+' '+H)
  const active=svg.contains(document.activeElement)?document.activeElement.dataset.key:null
  svg.innerHTML=(shown?.kind==='space'&&step!=='photo'?plan:layers[step])(W,H)
  if(active)svg.querySelector('[data-key="'+CSS.escape(active)+'"]')?.focus({preventScroll:true})
  if(step!=='light'&&!(shown?.kind==='space'&&step==='plan'))hide()
 }
 const outline=(o,f)=>'M'+E.contour(o).map(([x,y])=>px(f.left+x*f.k)+' '+px(f.top+y*f.k)).join('L')+'Z'
 function ground(W,H,f,night){
  ctx.fillStyle=night?'#101a30':'#dfe2e6';ctx.fillRect(0,f.bottom,W,H-f.bottom)
  ctx.fillStyle=night?'#26344f':'#c3c8ce';ctx.fillRect(0,f.bottom,W,1)
 }
 const knob=(x,y,key,label,inner,more='')=>'<g data-grab="'+key+'" data-key="'+key+more.replace(/[^a-z0-9]+/gi,'')+'" '+more+' tabindex="0" role="button" aria-label="'+label+'" transform="translate('+px(x)+' '+px(y)+')">'+
  '<circle class="hit" r="'+(coarse()?23:16)+'"/>'+inner+'</g>'
 const dot='<circle class="dot" r="8.5"/>'

 const layers={
  // Where the building is on the photo.
  photo(W,H){
   const p=api.photo(),f=view(),{left,top,w,h}=f
   ctx.fillStyle='#fff';ctx.fillRect(left,top,w,h)
   ctx.drawImage(p.canvas,left,top,w,h)
   const q=state().corners.map(([x,y])=>[left+x*w,top+y*h]),d='M'+q.map(c=>c.map(px).join(' ')).join('L')+'Z'
   const names=['왼쪽 위','오른쪽 위','오른쪽 아래','왼쪽 아래'],sides=['위쪽','오른쪽','아래쪽','왼쪽']
   if(drag?.corner!=null)magnify(q,p,f)
   return path('M'+px(left)+' '+px(top)+'h'+px(w)+'v'+px(h)+'h'+px(-w)+'Z'+d,'class="veil" fill-rule="evenodd"')+path(d,'class="quad"')+
    q.map((a,i)=>{
     const b=q[(i+1)%4],mid=[(a[0]+b[0])/2,(a[1]+b[1])/2],turn=Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI
     return path('M'+a.map(px).join(' ')+'L'+b.map(px).join(' '),'class="grabLine" data-grab="edge" data-i="'+i+'"')+
      knob(...mid,'edge',sides[i]+' 변',rect(-13,-3.5,26,7,'rx="3.5" class="bar" transform="rotate('+px(turn)+')"'),'data-i="'+i+'"')
    }).join('')+
    q.map((c,i)=>knob(...c,'corner',names[i]+' 모서리',dot,'data-i="'+i+'"')).join('')
  },
  // How big it is, next to a person.
  size(W,H){
   const o=shown,f=view()
   ground(W,H,f);paintFront(ctx,o,f,api.front())
   const d=outline(o,f),{left,right,top,bottom,k}=f,small=narrow(),beside=Math.max(personMm/2*k,left-(small?28:38)-personMm/2*k)
   if(points)return path(d,'class="outline"')+vertices(o,f)
   // The handles sit on the box around it. Show that box where the outline leaves it.
   let marks=o.profile.length===4&&o.profile.flat().every(n=>n===0||n===1)?'':rect(left,top,right-left,bottom-top,'class="frame"')
   if(o.kind==='building'){
    const floors=api.floors(),unit=(bottom-top)/floors
    const first=floors>1?B.heightOf(1)/B.heightOf(floors)*(bottom-top):unit,rest=floors>1?(bottom-top-first)/(floors-1):0
    for(let i=0;i<floors;i++){
     const y=bottom-(i?first+(i-1)*rest:0),tall=i?rest:first
     if(i)marks+=path('M'+px(right)+' '+px(y)+'h7','class="tick"')
     if(tall>13||i===floors-1||(i+1)%5===0&&rest*5>13)marks+=text(right+(small?16:22),y-tall/2+4,(i+1)+'층','class="note" text-anchor="start"').replace('text-anchor="middle" ','')
    }
   }
   const showW=text((left+right)/2,bottom+(small?21:27),'폭 '+metres(o.widthMm),'class="measure"')
   const showH='<g transform="translate('+px(left-(small?9:14))+' '+px((top+bottom)/2)+') rotate(-90)">'+text(0,0,'높이 '+metres(o.heightMm),'class="measure"')+'</g>'
   return path(d,'class="outline"')+marks+showW+showH+figure(beside,bottom,k,'#4b5563')+
    path('M'+px(right)+' '+px(top)+'V'+px(bottom),'class="grabLine ew" data-grab="wide"')+path('M'+px(left)+' '+px(top)+'H'+px(right),'class="grabLine ns" data-grab="high"')+
    knob(right,(top+bottom)/2,'wide','폭 '+metres(o.widthMm),rect(-3.5,-15,7,30,'rx="3.5" class="bar"'),'data-way="ew"')+
    knob((left+right)/2,top,'high','높이 '+metres(o.heightMm),rect(-15,-3.5,30,7,'rx="3.5" class="bar"'),'data-way="ns"')+
    knob(right,top,'both','전체 크기',dot,'data-way="both"')
  },
  // What grows and what stays.
  stretch(W,H){
   const o=shown,f=view(),{left,right,top,bottom,k}=f,small=narrow()
   ground(W,H,f);paintFront(ctx,o,f,api.front())
   const bands=E.bands(o),active=bands.find(b=>b.axis===axis)||bands[0]
   const zone=b=>{const now=o[sizeKey(b.axis)],from=xAxis(b.axis)?left:top;return [from+b.startMm*k,from+(now-b.baseMm+b.endMm)*k]}
   let out='<defs><pattern id="stageHatch" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><path d="M0 0V9" class="hatch"/></pattern><clipPath id="stageFront">'+path(outline(o,f))+'</clipPath></defs>'
   if(active){
    const [a,b]=zone(active),x=xAxis(active.axis)
    const area=x?[a,top,b-a,bottom-top]:[left,a,right-left,b-a]
    // What stays steps back, what grows stays bright. So do a door and a sign in
    // the middle of it: they are as large as before.
    const box=(l,t,r,b)=>'M'+px(l)+' '+px(t)+'H'+px(r)+'V'+px(b)+'H'+px(l)+'Z',grows=box(area[0],area[1],area[0]+area[2],area[1]+area[3])
    const kept=x?E.kept(o).map(([l,t,r,b_])=>[Math.max(a,left+l*k),top+t*k,Math.min(b,left+r*k),top+b_*k]).filter(([l,t,r,b_])=>r-l>3&&b_-t>3):[],islands=kept.map(q=>box(...q)).join('')
    out+='<g clip-path="url(#stageFront)">'+path(box(left,top,right,bottom)+grows+islands,'class="stay" fill-rule="evenodd"')+
     path(grows+islands,'fill="url(#stageHatch)" class="hatched" fill-rule="evenodd"')+
     rect(...area,'class="zone" data-grab="zone" data-axis="'+active.axis+'" data-side="body" style="cursor:'+(x?'ew':'ns')+'-resize"')+
     kept.filter(([l,t,r,b_])=>r-l>16&&b_-t>16).map(([l,t,r,b_])=>'<g class="island" transform="translate('+px((l+r)/2)+' '+px((t+b_)/2)+')"><circle r="8"/>'+path(icons.lock,'class="lock"')+'</g>').join('')+'</g>'
   }
   out+=path(outline(o,f),'class="outline"')
   for(const b of bands)out+=ruler(b,b===active,zone(b),f,small,o.extend==='left')
   const side=o.extend==='left'?left:right,way=o.extend==='left'?'left':'right'
   out+=knob(side,(top+bottom)/2,'pull','옆으로 끌어 넓혀 보기','<circle class="pull" r="17"/>'+path(icons[way],'class="arrow"'),'data-axis="x"')+
    knob((left+right)/2,top,'pull','위로 끌어 높여 보기','<circle class="pull" r="17"/>'+path(icons.up,'class="arrow"'),'data-axis="y"')
   if(drag?.trial)out+=balloon(drag.trial==='x'?[side+(way==='left'?26:-26),(top+bottom)/2]:[(left+right)/2,top+44],api.tell(o,drag.trial),W,drag.trial==='x'?(way==='left'?'start':'end'):'middle')
   else if(!pulled&&!small)out+=text(side+(way==='left'?-26:26),(top+bottom)/2+4.5,'끌어 보세요','class="nudge"').replace('"middle"',way==='left'?'"end"':'"start"')
   return out
  },
  // What shines after dark.
  light(W,H){
   const o=shown,f=view(),{left,top,k,bottom}=f
   const sky=ctx.createLinearGradient(0,0,0,H);sky.addColorStop(0,'#0b1530');sky.addColorStop(1,'#23365c')
   ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);ground(W,H,f,true);paintNight(ctx,o,f,api.front())
   let out='<defs>',bulbs=''
   for(const [i,p] of (o.lights||[]).entries()){
    const [x,y]=E.spot(o,p),X=left+x*k,Y=top+y*k,{gain,color,radius,dx,core}=E.lightProfile(o,i),c=color||'#ffd671'
    out+='<radialGradient id="stageGlow'+i+'"><stop stop-color="#fffbe8"/><stop offset=".25" stop-color="'+c+'" stop-opacity=".7"/><stop offset="1" stop-color="'+c+'" stop-opacity="0"/></radialGradient>'
    bulbs+='<ellipse cx="'+px(X+dx*k)+'" cy="'+px(bottom+5)+'" rx="'+px(radius*k)+'" ry="'+px(Math.min(16,radius*k*.16))+'" fill="url(#stageGlow'+i+')" opacity="'+Math.min(1,gain)+'"/>'+
     knob(X,Y,'lamp','등 '+(i+1)+' · Enter로 색과 밝기 바꾸기','<circle r="'+px(clamp(core*k*9,20,64)*Math.sqrt(gain))+'" fill="url(#stageGlow'+i+')" opacity="'+Math.min(1,gain)+'" pointer-events="none"/>'+
      (i===lamp?'<circle class="chosen" r="12"/>':'')+'<circle class="bulb" r="6" fill="'+(gain?c:'#33415c')+'"/>','data-i="'+i+'"')
   }
   out+='</defs>'+path(outline(o,f),'class="wall" data-grab="wall"')
   // While everything is dark nothing shows where to press.
   const list=panes(o,f),dark=!o.lights&&!list.some(p=>p.lit)
   for(const p of list)out+=rect(p.x,p.y,p.w,p.h,'class="pane'+(p.lit?' lit':dark?' hint':'')+'" rx="1.5" data-grab="pane" data-i="'+p.i+'" data-key="pane'+p.key+'" role="switch" aria-checked="'+!!p.lit+'" aria-label="'+p.name+'" tabindex="'+(p.first?0:-1)+'"')
   out+=bulbs
   if(drag?.box){const [a,b,c,d]=drag.box;out+=rect(a,b,c-a,d-b,'class="lasso"')}
   return out
  }
 }
 // The border of a plot, as far as no other plot lies on it.
 function rim(list,i){
  const {x,y,w,h}=list[i],tiny=.002
  return [[0,x,x+w,y],[0,x,x+w,y+h],[1,y,y+h,x],[1,y,y+h,x+w]].flatMap(([up,a,b,at])=>list.slice(i+1).reduce((free,d)=>{
   const [lo,hi,from,to]=up?[d.y,d.y+d.h,d.x,d.x+d.w]:[d.x,d.x+d.w,d.y,d.y+d.h]
   return at<from+tiny||at>to-tiny?free:free.flatMap(([p,q])=>[[p,Math.min(q,lo)],[Math.max(p,hi),q]].filter(([m,n])=>n-m>tiny))
  },[[a,b]]).map(([p,q])=>up?[at,p,at,q]:[p,at,q,at]))
 }
 // The photo of a floor, with the colours a hand has changed. A pencil plan is
 // coloured in like with a marker.
 function paintFloor(face,{left,top,w,h}){
  const front=api.front(),read=front&&api.plots(),plots=face.details||[]
  const fill=(d,color,to=ctx,x=left,y=top)=>{to.fillStyle=color;to.fillRect(x+d.x*w,y+d.y*h,d.w*w,d.h*h)},all={x:0,y:0,w:1,h:1}
  if(front)ctx.drawImage(front,left,top,w,h)
  if(!front||read.drawn){
   const d=window.devicePixelRatio||1,sheet=document.createElement('canvas'),g=sheet.getContext('2d')
   sheet.width=Math.max(1,w*d);sheet.height=Math.max(1,h*d);g.scale(d,d)
   fill(all,face.color,g,0,0)
   for(const p of plots)fill(p,p.color,g,0,0)
   if(front)ctx.globalCompositeOperation='multiply'
   ctx.drawImage(sheet,left,top,w,h)
   ctx.globalCompositeOperation='source-over'
   return
  }
  const key=d=>[d.x,d.y,d.w,d.h,d.color].join(),now=new Set(plots.map(key)),then=new Set(read.details.map(key)),gone=read.details.filter(d=>!now.has(key(d)))
  if(face.color===read.color&&!gone.length&&plots.length===then.size)return
  // What has left its place leaves the ground behind. A plot below it cannot be
  // seen on the photo either.
  if(face.color!==read.color)fill(all,face.color)
  else for(const d of gone)fill(d,face.color)
  for(const p of plots){
   if(then.has(key(p))&&!gone.some(d=>d.x<p.x+p.w&&d.x+d.w>p.x&&d.y<p.y+p.h&&d.y+d.h>p.y))ctx.drawImage(front,p.x*front.width,p.y*front.height,p.w*front.width,p.h*front.height,left+p.x*w,top+p.y*h,p.w*w,p.h*h)
   else fill(p,p.color)
  }
 }
 // The floor of a square or a garden, seen from above.
 function plan(W,H){
  const o=shown,f=view(),{left,top,w,h,k,right,bottom}=f,face=o.faces?.top||o,small=narrow()
  paintFloor(face,f)
  let out=rect(left,top,w,h,'class="outline"')
  if(!api.site())out+=text((left+right)/2,bottom+(small?21:27),'폭 '+metres(o.widthMm),'class="measure"')+
   '<g transform="translate('+px(left-(small?9:14))+' '+px((top+bottom)/2)+') rotate(-90)">'+text(0,0,'깊이 '+metres(o.depthMm),'class="measure"')+'</g>'
  if(step==='size')return out+figure(left+w*.5,top+h*.5+850*k,k,'#4b5563')+
   path('M'+px(right)+' '+px(top)+'V'+px(bottom),'class="grabLine ew" data-grab="wide"')+path('M'+px(left)+' '+px(top)+'H'+px(right),'class="grabLine ns" data-grab="high"')+
   knob(right,(top+bottom)/2,'wide','폭 '+metres(o.widthMm),rect(-3.5,-15,7,30,'rx="3.5" class="bar"'),'data-way="ew"')+
   knob((left+right)/2,top,'high','깊이 '+metres(o.depthMm),rect(-15,-3.5,30,7,'rx="3.5" class="bar"'),'data-way="ns"')+knob(right,top,'both','전체 크기',dot,'data-way="both"')
  const lines=(face.details||[]).flatMap((_,i)=>rim(face.details,i)).map(([a,b,c,e])=>'M'+px(left+a*w)+' '+px(top+b*h)+'L'+px(left+c*w)+' '+px(top+e*h)).join('')
  out+=path(lines,'class="rim under"')+path(lines,'class="rim"')
  for(const [i,d] of (face.details||[]).entries()){
   const X=left+d.x*w,Y=top+d.y*h,u=d.w*w,v=d.h*h
   out+=rect(X,Y,u,v,'class="plot'+(i===patch?' chosen':'')+'" data-grab="patch" data-space-patch="'+i+'" data-i="'+i+'" data-key="patch'+i+'" tabindex="0" role="button" aria-label="구획 '+(i+1)+'"')
   if(i===patch)out+=[[X,Y,'nw'],[X+u,Y,'ne'],[X+u,Y+v,'se'],[X,Y+v,'sw']].map(([a,b,c])=>'<g data-grab="resize" data-i="'+i+'" data-way="'+c+'" transform="translate('+px(a)+' '+px(b)+')"><circle class="hit" r="'+(coarse()?23:13)+'"/>'+dot.replace('8.5','6.5')+'</g>').join('')
  }
  if(drag?.box){const [a,b,c,d]=drag.box;out+=rect(a,b,c-a,d-b,'class="lasso"')}
  return out
 }
 function ruler(b,active,[a,z],{left,right,top,bottom},small,flip){
  const x=xAxis(b.axis),off=small?17:24,lo=x?left:top,hi=x?right:bottom,line=x?bottom+off:flip?right+off:left-off,out_=flip?14:-14
  const at=(n,m)=>x?px(n)+' '+px(m):px(m)+' '+px(n)
  let out='<g class="ruler'+(active?' active':'')+'" data-axis="'+b.axis+'">'
  out+=path('M'+at(lo,line)+'L'+at(hi,line),'class="base"')+path('M'+at(a,line)+'L'+at(z,line),'class="grow"')
  for(const n of [lo,hi])out+=path('M'+at(n,line-4)+'L'+at(n,line+4),'class="base"')
  const label=(from,to,word,grow)=>{
   const long=to-from,mid=(from+to)/2
   if(long<18)return ''
   const icon=grow?path(x?'M-6 0H6M-3-3l-3 3 3 3M3-3l3 3-3 3':'M0-6V6M-3-3l3-3 3 3M-3 3l3 3 3-3','class="way"'):path(icons.lock,'class="lock"')
   const wordy=long>(grow?74:66)
   const place=x?'translate('+px(mid)+' '+px(line+16)+')':'translate('+px(line+out_)+' '+px(mid)+') rotate(-90)'
   return '<g class="'+(grow?'grows':'stays')+'" transform="'+place+'">'+'<g transform="translate('+(wordy?grow?-30:-23:0)+' 0)'+(x?'':wordy?'':'')+'">'+(x||!grow?icon:path('M-6 0H6M-3-3l-3 3 3 3M3-3l3 3-3 3','class="way"'))+'</g>'+(wordy?text(grow?10:9,4.2,word):'')+'</g>'
  }
  out+=label(lo,a,'그대로')+label(a,z,'늘어나요',true)+label(z,hi,'그대로')
  if(!active)out+=rect(...(x?[left,line-9,right-left,34]:[line-(flip?8:26),top,34,bottom-top]),'class="other" data-grab="axis" data-axis="'+b.axis+'"')
  else for(const [n,side] of [[a,'start'],[z,'end']]){
   const name=(x?['왼쪽','오른쪽']:['위','아래'])[side==='start'?0:1]+' 경계'
   out+=path('M'+at(n,x?top:flip?left:right)+'L'+at(n,line),'class="edge"')+path('M'+at(n,x?top:flip?left:right)+'L'+at(n,line),'class="grabLine '+(x?'ew':'ns')+'" data-grab="zone" data-axis="'+b.axis+'" data-side="'+side+'"')+
    knob(x?n:line,x?line:n,'zone',name+' '+metres(side==='start'?b.startMm:b.baseMm-b.endMm),x?rect(-6.5,-11,13,22,'rx="6.5" class="grip"'):rect(-11,-6.5,22,13,'rx="6.5" class="grip"'),'data-axis="'+b.axis+'" data-side="'+side+'" style="cursor:'+(x?'ew':'ns')+'-resize"')
  }
  return out+'</g>'
 }
 function balloon([x,y],words,W,anchor){
  const wide=words.length*8.2+26,l=clamp(anchor==='start'?x:anchor==='end'?x-wide:x-wide/2,6,W-wide-6)
  return '<g class="balloon" pointer-events="none">'+rect(l,y-15,wide,30,'rx="15"')+text(l+wide/2,y+4.5,words)+'</g>'
 }
 function vertices(o,f){
  const spot=([x,y])=>[f.left+x*f.k,f.top+y*f.k],at=o.profile.map(p=>spot(E.map(o,p)))
  return at.map((_,i)=>path('M'+E.splitEdge(o,i).map(p=>spot(p).map(px).join(' ')).join('L'),'class="grabLine add" data-grab="side" data-i="'+i+'"')).join('')+
   at.map((p,i)=>knob(...p,'point','점 '+(i+1),'<circle class="dot'+(i===vertex?' chosen':'')+'" r="'+(i===vertex?7.5:6)+'"/>','data-i="'+i+'"')).join('')
 }
 // Around the finger nothing can be seen. Show that place enlarged beside it.
 function magnify(q,p,f){
  const [x,y]=q[drag.corner],size=132,zoom=3,W=f.W||host.clientWidth
  loupe.hidden=false
  const d=window.devicePixelRatio||1
  loupe.width=loupe.height=size*d
  const g=loupe.getContext('2d');g.setTransform(d,0,0,d,0,0)
  g.fillStyle='#c9ced4';g.fillRect(0,0,size,size)
  const s=f.w/p.width,part=size/zoom/s
  g.imageSmoothingEnabled=false
  g.drawImage(p.canvas,(x-f.left)/s-part/2,(y-f.top)/s-part/2,part,part,0,0,size,size)
  g.strokeStyle='#fff';g.lineWidth=4;g.beginPath()
  const n=drag.corner,to=j=>[(q[j][0]-x)*zoom+size/2,(q[j][1]-y)*zoom+size/2]
  const line=()=>{g.beginPath();g.moveTo(...to((n+3)%4));g.lineTo(size/2,size/2);g.lineTo(...to((n+1)%4));g.stroke()}
  line();g.strokeStyle='#0b5cb8';g.lineWidth=2;line()
  g.beginPath();g.arc(size/2,size/2,5,0,7);g.fillStyle='#fff';g.fill();g.stroke()
  const above=y>size+44
  loupe.style.transform='translate('+px(clamp(x-size/2,4,W-size-4))+'px,'+px(above?y-size-34:y+40)+'px)'
 }

 // --- windows ---------------------------------------------------------------
 const roleName={window:'창문',door:'문',sign:'간판'}
 function panes(o,f){
  const {left,top,k}=f,W=o.widthMm*k,H=o.heightMm*k,found=new Map(),list=[]
  if(o.hideDetails)return list
  for(const p of B.openings(o))found.set(p.index,p)
  const all=E.patches(o)
  for(const d of all){
   const p=found.get(d.index)
   if(!p)continue
   // The whole door is easier to hit than the glass in it.
   const {lo,hi}=p.role==='door'&&all.find(q=>q.index===p.frame&&q.copy===d.copy)||d
   list.push({i:d.index,key:d.index+'-'+d.copy,role:p.role,lit:d.lit,x:left+lo[0]*W,y:top+lo[1]*H,w:(hi[0]-lo[0])*W,h:(hi[1]-lo[1])*H})
  }
  const rows=[]
  for(const p of list.slice().sort((a,b)=>b.y+b.h-a.y-a.h)){
   const row=rows.find(r=>Math.abs(r[0].y+r[0].h/2-p.y-p.h/2)<r[0].h*.5)
   if(row)row.push(p);else rows.push([p])
  }
  for(const [r,row] of rows.entries())for(const [c,p] of row.sort((a,b)=>a.x-b.x).entries())p.name=p.role==='window'?'아래에서 '+(r+1)+'번째 줄 '+(c+1)+'번째 창문':roleName[p.role]
  if(list.length)list[0].first=true
  return list
 }
 function paneAt(x,y,list){
  let best=null
  for(const p of list){
   const slack=coarse()?6:2
   if(x>=p.x-slack&&y>=p.y-slack&&x<=p.x+p.w+slack&&y<=p.y+p.h+slack&&(!best||p.w*p.h<best.w*best.h))best=p
  }
  return best
 }
 function setPane(index,on){
  const d=state().o.details[index]
  if(!d||!!d.lit===on)return false
  if(on)d.lit=B.shineOf(d,B.openings(state().o).find(p=>p.index===index)?.role)
  else delete d.lit
  return true
 }

 // --- gestures --------------------------------------------------------------
 // Every step says what a press on something means. It gets the drawing before
 // the gesture back when the browser takes the pointer away.
 const local=e=>{const r=host.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]}
 function toWall([x,y]){const f=view(shown);return [(x-f.left)/f.k,(y-f.top)/f.k]}
 const starts={
  corner(data,p){
   const i=+data.i,from=state().corners.map(c=>c.slice()),{w,h}=view()
   return {corner:i,photo:true,move(q){
    const next=from.map(c=>c.slice())
    next[i]=[clamp(from[i][0]+(q[0]-p[0])/w,0,1),clamp(from[i][1]+(q[1]-p[1])/h,0,1)]
    if(St.usable(next))state().corners=next
   }}
  },
  edge(data,p){
   const i=+data.i,j=(i+1)%4,from=state().corners.map(c=>c.slice()),{w,h}=view()
   // A side moves straight in or out, a hand is never that exact.
   const flat=Math.abs(from[i][1]-from[j][1])*h<Math.abs(from[i][0]-from[j][0])*w
   return {photo:true,move(q){
    const dx=flat?0:(q[0]-p[0])/w,dy=flat?(q[1]-p[1])/h:0,next=from.map(c=>c.slice())
    for(const n of [i,j])next[n]=[clamp(from[n][0]+dx,0,1),clamp(from[n][1]+dy,0,1)]
    if(St.usable(next))state().corners=next
   }}
  },
  wide:(data,p)=>resize(p,1,0),
  high:(data,p)=>resize(p,0,1),
  both:(data,p)=>resize(p,1,1),
  pull(data,p){
   if(data.axis!==axis&&E.bands(shown).some(b=>b.axis===data.axis)){axis=data.axis;api.axis(axis)}
   const o=shown,k=cam.k,way=data.axis,horizontal=xAxis(way),key=sizeKey(way),from=o[key],turned=horizontal&&o.extend==='left'
   const least=Facility.minSize(o,key),most=Math.min(Facility.max,Math.max(from*5,from+20000))
   held={...cam,right:cam.left+o.widthMm*k,turned}
   return {trial:way,only:true,move(q){
    let n=from+(horizontal?(q[0]-p[0])*(turned?-1:1):p[1]-q[1])/k
    if(n<least)n=least-rubber(least-n,least)*.5
    if(n>most)n=most+rubber(n-most,most)
    n=Math.max(100,n)
    drag.now=n
    shown=tried(o,key,n);follow(shown);api.live(shown)
   },up(){pulled=true;spring(o,key,drag.now??from)}}
  },
  zone(data,p){
   if(data.axis!==axis){axis=data.axis;api.axis(axis)}
   const o=state().o,s=E.bands(o).find(b=>b.axis===data.axis)
   if(!s)return null
   const size=s.baseMm,i=xAxis(data.axis)?0:1,k=cam.k,stops=[0,...B.gaps(o,data.axis),size],{startMm,endMm}=s
   const catches=n=>{const best=stops.slice().sort((a,b)=>Math.abs(a-n)-Math.abs(b-n))[0];return Math.abs(best-n)*k<11?best:grid(n)}
   return {move(q,e){
    const by=(q[i]-p[i])/k,free=n=>e.altKey?grid(n):catches(n)
    let a=startMm,b=endMm
    if(data.side==='body'){
     const long=endMm-startMm,at=clamp(startMm+by,0,size-long),near=free(at),far=free(at+long)
     a=Math.abs(near-at)<=Math.abs(far-at-long)?near:far-long
     a=clamp(grid(a),0,size-long);b=a+long
    }else if(data.side==='start')a=clamp(free(startMm+by),0,endMm-100)
    else b=clamp(free(endMm+by),startMm+100,size)
    api.zone(data.axis,a,b)
   }}
  },
  axis(data){axis=data.axis;api.axis(axis);return null},
  lamp(data,p){
   const i=+data.i,o=state().o,from=E.spot(o,o.lights[i]),k=cam.k,again=lamp===i&&!bubble.hidden
   lamp=i
   return {still:true,move(q){
    if(drag.still&&Math.hypot(q[0]-p[0],q[1]-p[1])<5)return
    drag.still=false;hide()
    moveLamp(i,[from[0]+(q[0]-p[0])/k,from[1]+(q[1]-p[1])/k])
   },up(){if(drag.still&&again)leave();else drag.open=true}}
  },
  pane(data){
   const list=panes(shown,view()),on=!state().o.details[+data.i].lit
   leave();setPane(+data.i,on)
   let last=null
   return {move(q){
    // A quick hand skips pixels, not windows.
    const a=last||q,n=Math.max(1,Math.ceil(Math.hypot(q[0]-a[0],q[1]-a[1])/4))
    for(let i=1;i<=n;i++){const p=paneAt(a[0]+(q[0]-a[0])*i/n,a[1]+(q[1]-a[1])*i/n,list);if(p)setPane(p.i,on)}
    last=q
   }}
  },
  wall(data,p){
   if(lamp>=0){leave();paint();return null}
   return {move(q){
    if(!drag.box&&Math.hypot(q[0]-p[0],q[1]-p[1])<8)return
    drag.box=[Math.min(p[0],q[0]),Math.min(p[1],q[1]),Math.max(p[0],q[0]),Math.max(p[1],q[1])]
   },up(){if(drag.box)lightBox(drag.box);else drag.open=addLamp(toWall(p))}}
  },
  patch(data,p){
   patch=+data.i
   const d=state().o.faces.top.details[patch],from={...d},{w,h}=view()
   return {still:true,move(q){
    if(drag.still&&Math.hypot(q[0]-p[0],q[1]-p[1])<4)return
    drag.still=false;hide()
    d.x=clamp(from.x+(q[0]-p[0])/w,0,1-d.w);d.y=clamp(from.y+(q[1]-p[1])/h,0,1-d.h)
   },up(){drag.open=true}}
  },
  resize(data,p){
   const d=state().o.faces.top.details[+data.i],{w,h}=view(),l=d.x,t=d.y,r=d.x+d.w,b=d.y+d.h,least=.01
   return {move(q){
    const dx=(q[0]-p[0])/w,dy=(q[1]-p[1])/h
    hide()
    if(data.way.includes('w')){d.x=clamp(l+dx,0,r-least);d.w=r-d.x}else d.w=clamp(d.w=r-l+dx,least,1-l)
    if(data.way.includes('n')){d.y=clamp(t+dy,0,b-least);d.h=b-d.y}else d.h=clamp(b-t+dy,least,1-t)
   },up(){drag.open=true}}
  },
  floor(data,p){
   if(patch>=0){leave();paint()}
   return {move(q){
    if(!drag.box&&Math.hypot(q[0]-p[0],q[1]-p[1])<8)return
    drag.box=[Math.min(p[0],q[0]),Math.min(p[1],q[1]),Math.max(p[0],q[0]),Math.max(p[1],q[1])]
   },up(){
    if(!drag.box)return
    const f=view(),[a,b,c,d]=drag.box,x=clamp((a-f.left)/f.w,0,1),y=clamp((b-f.top)/f.h,0,1),r=clamp((c-f.left)/f.w,0,1),e=clamp((d-f.top)/f.h,0,1)
    if(r-x>.01&&e-y>.01)drag.open=api.addPatch({x,y,w:r-x,h:e-y})
   }}
  },
  point(data,p){
   vertex=+data.i
   const o=state().o,from=E.map(o,o.profile[vertex]),k=cam.k
   return {move(q,e){movePoint(vertex,[from[0]+(q[0]-p[0])/k,from[1]+(q[1]-p[1])/k],!e.altKey)},up(){api.fitOutline()}}
  },
  side(data,p){
   const o=state().o
   if(o.profile.length>=32){api.warn('점은 32개까지 추가할 수 있어요. 먼저 점을 삭제하세요.');return null}
   const at=toWall(p),profile=copy(o.profile)
   profile.splice(+data.i+1,0,E.unmap(o,at.map((n,i)=>clamp(n,0,i?o.heightMm:o.widthMm))))
   if(!E.valid(profile))return null
   o.profile=profile;vertex=+data.i+1
   return {move(q,e){movePoint(vertex,toWall(q),!e.altKey)},up(){api.fitOutline()}}
  }
 }
 function movePoint(i,wall,snap){
  const o=state().o,to=wall.map((n,j)=>clamp(snap?grid(n):n,0,j?o.heightMm:o.widthMm)),profile=copy(o.profile)
  profile[i]=E.unmap(o,to)
  if(E.valid(profile)){o.profile=profile;api.warn();return true}
  api.warn('점이 겹치거나 선이 엇갈려요. 다른 곳으로 옮겨 주세요.')
  return false
 }
 function resize(p,horizontal,vertical){
  const o=state().o,k=cam.k,[w,h]=extent(o)
  held={...cam}
  return {resize:true,move(q){
   let dx=(q[0]-p[0])/k*horizontal,dy=(p[1]-q[1])/k*vertical
   if(horizontal&&vertical){const t=(dx*w+dy*h)/(w*w+h*h);dx=w*t;dy=h*t}
   api.resize(horizontal?w+dx:null,vertical?h+dy:null,horizontal&&vertical)
   shown=base(state().o);follow(shown)
  }}
 }
 // Let go, and the try is over: back to the real size from where the hand was.
 function spring(o,key,now){
  cancelAnimationFrame(motion)
  const to=o[key],done=()=>{shown=base(state().o);held=null;api.live(null);if(!still())settle();else cam=fitted(shown);paint()}
  if(still()){done();return}
  let speed=0,last
  const move=t=>{
   const dt=Math.min(.03,(t-(last??t))/1000)
   last=t
   const k=(2*Math.PI/.26)**2,c=2*Math.sqrt(k)
   for(let i=0;i<4;i++){speed+=(k*(to-now)-c*speed)*dt/4;now+=speed*dt/4}
   if(Math.abs(to-now)<20&&Math.abs(speed)<400){motion=0;done();return}
   shown=tried(o,key,Math.max(100,now));follow(shown);api.live(shown);paint()
   motion=requestAnimationFrame(move)
  }
  motion=requestAnimationFrame(move)
 }
 // The size a hand is trying out. Below what stays nothing can shrink.
 function tried(o,key,n){
  const least=Facility.minSize(o,key)
  return {...o,[key]:Math.max(n,Math.min(least,o[key])*.9)}
 }

 // --- lamps -----------------------------------------------------------------
 function onWall(o,wall){
  const p=E.unspot(o,wall)
  return wall.every(Number.isFinite)&&wall[0]>=0&&wall[1]>=0&&wall[0]<=o.widthMm&&wall[1]<=o.heightMm&&Facility.onFace(o.profile,p)?p:null
 }
 const crowded=(o,wall,skip)=>(o.lights||[]).some((q,i)=>{const a=E.spot(o,q);return i!==skip&&Math.hypot(a[0]-wall[0],a[1]-wall[1])*cam.k<13})
 function addLamp(wall){
  const o=state().o,p=onWall(o,wall),n=o.lights?.length||0,what=o.kind==='building'?'건물':'시설물'
  if(!p){api.warn(what+' 위를 눌러야 등을 달 수 있어요.');return false}
  if(n>=Facility.maxLights){api.warn('등은 '+Facility.maxLights+'개까지 달 수 있어요. 창문은 더 켤 수 있어요.');return false}
  if(crowded(o,wall,-1)){api.warn('다른 등에서 조금 더 떨어진 곳을 눌러 주세요.');return false}
  o.lights=[...(o.lights||[]),p]
  if(o.lightSettings)o.lightSettings=[...o.lightSettings,null]
  lamp=n
  return true
 }
 function moveLamp(i,wall){
  const o=state().o,at=[clamp(wall[0],0,o.widthMm),clamp(wall[1],0,o.heightMm)],p=onWall(o,at)
  if(!p||crowded(o,at,i))return false
  o.lights=o.lights.map((q,j)=>j===i?p:q)
  return true
 }
 function removeLamp(i=lamp){
  const o=state().o
  if(!o.lights?.[i])return
  o.lights=o.lights.filter((_,j)=>j!==i)
  if(o.lightSettings){o.lightSettings=o.lightSettings.filter((_,j)=>j!==i);if(!o.lightSettings.some(Boolean))delete o.lightSettings}
  if(!o.lights.length)delete o.lights
  leave()
 }
 // Around windows: switch them on. Around bare wall: here is a window that was
 // not found.
 function lightBox([a,b,c,d]){
  const o=state().o,f=view(),list=panes(shown,f).filter(p=>p.x+p.w*.5>=a&&p.x+p.w*.5<=c&&p.y+p.h*.5>=b&&p.y+p.h*.5<=d)
  if(list.length){const on=list.some(p=>!o.details[p.i].lit);for(const p of list)setPane(p.i,on);return}
  const lo=E.unspot(o,toWall([a,b]).map((n,i)=>clamp(n,0,i?o.heightMm:o.widthMm))),hi=E.unspot(o,toWall([c,d]).map((n,i)=>clamp(n,0,i?o.heightMm:o.widthMm)))
  const w=hi[0]-lo[0],h=hi[1]-lo[1]
  if(w*o.widthMm<250||h*o.heightMm<250)return
  if(!Facility.onFace(o.profile,[lo[0]+w/2,lo[1]+h/2])){api.warn('건물 위에 네모를 그려 주세요.');return}
  if(o.details.length>=Facility.maxDetails){api.warn('창문은 '+Facility.maxDetails+'개까지 넣을 수 있어요.');return}
  o.details=[...o.details,{x:lo[0],y:lo[1],w,h,color:api.colourAt(lo,hi),lit:true}]
  delete o.hideDetails
 }

 // --- the bubble beside a lamp or a plot ------------------------------------
 function hide(){bubble.hidden=true}
 function leave(){lamp=patch=-1;hide()}
 function open(){
  const f=view(shown),o=shown
  let at,side
  if(shown.kind==='space'){
   const d=o.faces?.top?.details[patch]
   if(!d)return hide()
   at=[f.left+(d.x+d.w/2)*f.w,f.top+d.y*f.h,f.top+(d.y+d.h)*f.h];side=[f.left+d.x*f.w,f.left+(d.x+d.w)*f.w]
  }else{
   if(!o.lights?.[lamp])return hide()
   const [x,y]=E.spot(o,o.lights[lamp]),X=f.left+x*f.k,Y=f.top+y*f.k
   at=[X,Y-16,Y+16];side=[X-16,X+16]
  }
  api.bubble(shown.kind==='space'?patch:lamp)
  bubble.hidden=false
  const [W,H]=room(),w=bubble.offsetWidth,h=bubble.offsetHeight,above=at[1]-h-10>=4,below=at[2]+h+10<=H-4
  // Above it, below it, or beside it where the stage is low.
  const [l,r]=side,beside=!above&&!below&&(l-w-10>=6?l-w-10:r+w+10<=W-6?r+10:null)
  const x=beside||clamp(at[0]-w/2,6,Math.max(6,W-w-6)),y=clamp(beside?(at[1]+at[2]-h)/2:above||!below?at[1]-h-10:at[2]+10,4,Math.max(4,H-h-4))
  bubble.style.left=px(x)+'px';bubble.style.top=px(y)+'px'
  bubble.style.transformOrigin=px(clamp(at[0]-x,0,w))+'px '+px(clamp((at[1]+at[2])/2-y,0,h))+'px'
 }

 // --- pointer and keys ------------------------------------------------------
 host.onpointerdown=e=>{
  if(drag||e.button!==0||e.target.closest('.bubble,button,input,select,label,summary'))return
  if(step==='photo'?!api.photo():!state()?.o)return
  if(motion){cancelAnimationFrame(motion);motion=0;if(step==='photo')cam=fitted(null);else{shown=base(state().o);cam=fitted(shown)}held=null;api.live(null)}
  const hit=e.target.closest('[data-grab]'),p=local(e),before=copy(state()),wasOpen=!bubble.hidden
  const kind=hit?.dataset.grab||(step==='light'?'wall':step==='plan'?'floor':null)
  if(step==='size'&&points&&!hit){vertex=-1;paint();return}
  if(!kind||!starts[kind])return
  api.warn()
  const next=starts[kind](hit?.dataset||{},p,e)
  e.preventDefault()
  host.focus({preventScroll:true})
  if(!next){paint();return}
  host.setPointerCapture(e.pointerId)
  drag={id:e.pointerId,before,wasOpen,...next}
  host.dataset.dragging=kind
  if(kind==='corner'||kind==='pane'||kind==='point'||kind==='side'||kind==='lamp'||kind==='patch')redraw()
 }
 const redraw=()=>{if(!drag?.trial){shown=base(state().o);if(!drag?.resize&&step!=='photo'&&!drag)cam=fitted(shown)}paint()}
 host.onpointermove=e=>{
  if(drag?.id!==e.pointerId)return
  drag.last=e
  // One picture per frame, however many events arrive.
  frame||=requestAnimationFrame(()=>{frame=0;if(drag?.last)step_(drag.last)})
 }
 function step_(e){
  drag.last=null
  drag.move(local(e),e);redraw()
  if(!drag.only&&!drag.photo)api.live(state().o)
 }
 // A tap ends with a click where the finger was. The bubble that has just opened
 // there must not take it for a press on one of its buttons.
 let tapped=false
 host.addEventListener('pointerdown',()=>{tapped=false},true)
 host.addEventListener('click',e=>{if(tapped&&e.detail){e.preventDefault();e.stopPropagation()}tapped=false},true)
 host.onpointerup=e=>{
  if(drag?.id!==e.pointerId)return
  cancelAnimationFrame(frame);frame=0
  if(drag.last||e.type==='pointerup')step_(e)
  drag.up?.(local(e),e)
  const {before,open:show,only,resize:sized,photo}=drag
  release()
  if(only)return
  api.commit(before,{photo})
  if(sized)settle()
  if(show){tapped=true;open()}
 }
 // The browser takes the pointer away, or Esc does: as if nothing had been pulled.
 function stop(){
  if(!drag)return false
  const {before,only}=drag
  cancelAnimationFrame(frame);frame=0
  release()
  if(only){held=null;shown=base(state().o);api.live(null);draw()}else api.back(before)
  return true
 }
 host.onpointercancel=stop
 // A try still has to find its way back from where it was held.
 function release(){if(!drag.only)held=null;drag=null;loupe.hidden=true;delete host.dataset.dragging}
 host.onkeydown=e=>{
  if(drag||e.ctrlKey||e.metaKey||e.target.closest('.bubble,input,select,textarea'))return
  const way={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key],press=e.key==='Enter'||e.key===' ',wipe=e.key==='Delete'||e.key==='Backspace'
  const {grab,i,side,way:direction}=e.target.closest('[data-grab]')?.dataset||{}
  if(e.key==='Escape'&&(lamp>=0||patch>=0||points&&vertex>=0)){e.preventDefault();e.stopPropagation();leave();vertex=-1;paint();return}
  if(!way&&!press&&!wipe||!grab&&!(points&&wipe))return
  const act=(fn,after)=>{e.preventDefault();const before=copy(state());api.warn();if(fn()===false){paint();return}api.commit(before,{photo:grab==='corner'||grab==='edge',key:true});after?.()}
  const s=state(),fast=e.shiftKey?10:1
  if(points&&wipe){act(()=>dropPoint());return}
  if((grab==='corner'||grab==='edge')&&way)act(()=>{
   const {w,h}=view(),next=s.corners.map(c=>c.slice()),list=grab==='corner'?[+i]:[+i,(+i+1)%4]
   for(const n of list)next[n]=[clamp(next[n][0]+way[0]*fast/w,0,1),clamp(next[n][1]+way[1]*fast/h,0,1)]
   if(!St.usable(next))return false
   s.corners=next
  })
  else if(['wide','high','both'].includes(grab)&&way){
   const [w,h]=extent(s.o),grow=(way[0]||-way[1])*100*fast,t=grow/(direction==='ns'?h:w)
   act(()=>api.resize(direction==='ns'?null:w*(1+t),direction==='ew'?null:h*(1+t),direction==='both'))
  }else if(grab==='zone'&&way){
   const data=e.target.closest('[data-grab]').dataset,b=E.bands(s.o).find(q=>q.axis===data.axis),move=(xAxis(data.axis)?way[0]:way[1])*100*fast
   if(move)act(()=>api.zone(data.axis,side==='start'?clamp(b.startMm+move,0,b.endMm-100):b.startMm,side==='end'?clamp(b.endMm+move,b.startMm+100,b.baseMm):b.endMm))
  }else if(grab==='pull'&&way){
   // One storey or one bay at a time, for as long as the key is down.
   e.preventDefault()
   const data=e.target.closest('[data-grab]').dataset,key=sizeKey(data.axis),o=base(s.o),now=shown[key]
   const n=clamp(now+(xAxis(data.axis)?way[0]*(o.extend==='left'?-1:1):-way[1])*500*fast,Facility.minSize(o,key),Math.min(Facility.max,o[key]*5))
   drag={trial:data.axis,only:true};held={...cam,right:cam.left+shown.widthMm*cam.k,turned:data.axis==='x'&&o.extend==='left'};shown={...o,[key]:n};follow(shown);api.live(shown);paint();drag=null
   clearTimeout(hoverTimer);hoverTimer=setTimeout(()=>{if(!drag&&step==='stretch')spring(o,key,shown[key])},900)
  }else if(grab==='pane'){
   if(press)act(()=>setPane(+i,!s.o.details[+i].lit))
   else if(way){
    e.preventDefault()
    const list=panes(shown,view()),me=list.find(p=>'pane'+p.key===e.target.dataset.key)
    if(!me)return
    const ahead=list.filter(p=>p!==me).map(p=>{const dx=p.x+p.w/2-me.x-me.w/2,dy=p.y+p.h/2-me.y-me.h/2,on=dx*way[0]+dy*way[1],off=Math.abs(dx*way[1])+Math.abs(dy*way[0]);return {p,on,cost:on+2.5*off}}).filter(q=>q.on>2).sort((a,b)=>a.cost-b.cost)[0]
    if(ahead)svg.querySelector('[data-key="pane'+ahead.p.key+'"]')?.focus({preventScroll:true})
   }
  }else if(grab==='lamp'){
   if(press){e.preventDefault();lamp=+i;paint();open();bubble.querySelector('button,input')?.focus()}
   else if(wipe)act(()=>removeLamp(+i),()=>host.focus({preventScroll:true}))
   else act(()=>{const at=E.spot(s.o,s.o.lights[+i]);return moveLamp(+i,[at[0]+way[0]*100*fast,at[1]+way[1]*100*fast])})
  }else if(grab==='patch'){
   const d=s.o.faces.top.details[+i]
   if(press){e.preventDefault();patch=+i;paint();open();bubble.querySelector('button,input')?.focus()}
   else if(wipe)act(()=>{api.dropPatch(+i);leave()})
   else act(()=>{patch=+i;d.x=clamp(d.x+way[0]*.01*fast,0,1-d.w);d.y=clamp(d.y+way[1]*.01*fast,0,1-d.h)})
  }else if(grab==='point'&&way)act(()=>{
   vertex=+i
   const at=E.map(s.o,s.o.profile[vertex])
   if(!movePoint(vertex,[at[0]+way[0]*100*fast,at[1]+way[1]*100*fast],true))return false
   api.fitOutline()
  })
 }
 function dropPoint(){
  const o=state().o,profile=o.profile.filter((_,i)=>i!==vertex)
  if(vertex<0||profile.length<3)return false
  if(!E.valid(profile)){api.warn('이 점을 지우면 선이 엇갈려요. 점을 옮겨 보세요.');return false}
  o.profile=profile;vertex=-1;api.fitOutline()
 }
 new ResizeObserver(()=>{if(!drag)draw()}).observe(host)
 return {draw,open,leave,hide,stop,thumb,removeLamp,dropPoint,addLamp,
  set step(value){if(step!==value){step=value;leave();vertex=-1;cam=null}},get step(){return step},
  set axis(value){axis=value},get axis(){return axis},
  set lamp(value){lamp=value},get lamp(){return lamp},set patch(value){patch=value},get patch(){return patch},
  get vertex(){return vertex},set points(value){points=value;vertex=-1},get points(){return points},
  get busy(){return !!drag},get frame(){return cam&&{...view()}}}
}
return {create,paintFront,paintNight,metres}
})()
