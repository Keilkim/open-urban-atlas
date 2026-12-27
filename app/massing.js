// A light drawing for the moment the view turns. Some hundred objects take far
// longer than a frame to draw in detail from another side. Until the view rests
// the ground is turned as the one flat picture it is, which is exact, and what
// stands on it is shown as simple solids in its own colours.
globalThis.AtlasMassing=(()=>{
'use strict'
const iso=.8660254,tau=Math.PI*2,rad=Math.PI/180
// Where a plan point [x,y] comes to lie on the screen: [a*x+c*y+e, b*x+d*y+f].
function ground(view,g,h=1,slope=null){
 const t=(view-45)*rad,c=Math.cos(t),s=Math.sin(t)
 const m=[iso*(c-s),g/2*(c+s),-iso*(s+c),g/2*(c-s),0,0]
 // A plane slope lifts every point by an amount that is linear in the plan.
 if(slope){m[1]-=h*slope[0];m[3]-=h*slope[1];m[5]=-h*slope[2]}
 return m
}
// The matrix that carries a drawing of the ground from one camera to another.
function carry(from,to){
 const [a,b,c,d,e,f]=from,det=a*d-b*c
 const [A,B,C,D,E,F]=to
 const m=[(A*d-C*b)/det,(B*d-D*b)/det,(C*a-A*c)/det,(D*a-B*c)/det]
 return [...m,E-m[0]*e-m[2]*f,F-m[1]*e-m[3]*f]
}
const blend=(a,b,t)=>'#'+[1,3,5].map(i=>Math.round(parseInt(a.slice(i,i+2),16)*(1-t)+parseInt(b.slice(i,i+2),16)*t).toString(16).padStart(2,'0')).join('')
const white='#ffffff',cutTones=['#ddd9c9','#c8c8b9']
// An own building as a handful of shapes: its faces from extrude.js, where the
// patches of one colour are put together. One that lies on top of another colour
// stays on top of it.
function facade(o,ink){
 const {front,back,sides,order}=AtlasExtrude.faces(o,ink)
 function shape({color,corners,patches}){
  const runs=[]
  for(const {lo,hi,color,corners} of patches){
   const covers=q=>[0,1].every(k=>q.lo[k]<hi[k]-1e-6&&lo[k]<q.hi[k]-1e-6)
   let i=runs.length-1
   while(i>=0&&runs[i].color!==color)i=runs[i].parts.some(covers)?-1:i-1
   if(i<0)i=runs.push({color,parts:[],thin:Infinity})-1
   runs[i].parts.push({lo,hi,at:corners.flat()})
   runs[i].thin=Math.min(runs[i].thin,hi[0]-lo[0],hi[1]-lo[1])
  }
  return {color,at:corners.flat(),runs}
 }
 return {front:shape(front),back:shape(back),sides:sides.map(shape),order,single:!!ink.fill||ink.mode==='mono',lights:(o.lights||[]).map((_,i)=>AtlasExtrude.lightProfile(o,i))}
}
// Collect what stands on the ground, once, in plan coordinates.
function collect(list,variant,terrain,own=()=>null){
 // Whoever stands below the street is not flat either, see openings.js.
 const over=new Set(list.filter(p=>p.above).map(p=>p.instanceId))
 list=list.filter(p=>!p.above).map(p=>p.pit?{...p,ground:5,over:over.has(p.instanceId+'/above')}:p)
 const solids=[],hosts=new Map(list.map(p=>[p.instanceId,p]))
 let now
 function open(p,[x,y,z],angle,k){
  const c=Math.cos(angle*rad)*k,s=Math.sin(angle*rad)*k,mount=p.options?.mount
  now={p,x,y,z,k,c,s,at:[x,y],angle,shapes:[],reach:0,top:0,own:own(p)}
  // What hangs on a wall or stands on a roof is painted with its building.
  const host=mount?.block!=null&&hosts.get(mount.id)
  if(host)Object.assign(now,{at:host.position,on:p.code.startsWith('building.rooftop.')?1:angle})
  else if(/^traffic_control\.signal\.(head|countdown)$/.test(p.code))now.at=[x-Recipes.signalReach*c,y-Recipes.signalReach*s]
  solids.push(now)
  const base=terrain&&!mount&&!p.shape&&AtlasTerrain.lot(terrain,p,45)
  if(base&&base.z-base.low>1)now.feet=base.ring.map(q=>[q[0]-x,q[1]-y,base.z-AtlasTerrain.height(terrain,q)])
 }
 function add(shape,low,reach,top){
  now.shapes.push({...shape,low})
  now.reach=Math.max(now.reach,reach*now.k);now.top=Math.max(now.top,top*now.k)
 }
 AtlasSunCast.draw(list,45,0,0,variant,terrain,{
  // A house stands level, on the highest ground below it.
  place:(p,at,angle,k)=>open(p,p.terrainZ==null?at:[at[0],at[1],p.position[2]+p.terrainZ],angle,k),
  box:(x,y,w,d,h,z=0)=>add({kind:now.own?'own':'box',x,y,w,d,h,z,x0:x-w/2,x1:x+w/2,y0:y-d/2,y1:y+d/2,z0:z,z1:h},z,Math.hypot(Math.abs(x)+w/2,Math.abs(y)+d/2),h),
  // The round stages of a tower are rods as well, but wide ones.
  rod(from,to,wide,tip){
   const tower=wide>2500
   add({kind:tower?'tower':'rod',from,to,wide,tip,width:(wide+tip)/2,x:from[0],y:from[1],r:tower?wide/2:0},Math.min(from[2],to[2]),
    Math.max(Math.hypot(from[0],from[1]),Math.hypot(to[0],to[1]))+(tower?wide/2:0),Math.max(from[2],to[2]))
  },
  // The stairs and the rails of a footbridge keep the coordinates of the bridge.
  part:(art,x,y,w,d,h,z)=>add({kind:art.kind,art,ox:x,oy:y,x:0,y:0,w,d,h,z},z,Math.hypot(w,d)/2,h),
  crown:(x,y,z,r,h,leaves)=>add({kind:'crown',x,y,z,r,h,leaves},z-h,Math.hypot(x,y)+r,z+h),
  house(p,h){
   const ring=p.shape.points,[x,y]=p.position
   open(p,[x,y,terrain?AtlasTerrain.foundation(terrain,ring,45).z:0],0,1)
   let area=0
   ring.forEach(([a,b],i)=>{const [c,d]=ring[(i+1)%ring.length];area+=a*d-b*c})
   add({kind:'house',ring:(area>0?ring:ring.slice().reverse()).map(([a,b])=>[a-x,b-y]),h},0,Math.max(...ring.map(([a,b])=>Math.hypot(a-x,b-y))),h)
  }
 })
 // A raised lot stands there with its walls, and what lies on it has risen too.
 for(const p of list)if(p.raised){
  const {position:[x,y],foot:{z},outline:ring}=p,from=([a,b])=>[a-x,b-y]
  open(p,[x,y,z],0,1)
  add({kind:'block',ring:ring.map(from),walls:AtlasTerraces.faces(p).map(({a,b,low})=>({a:from(a),b:from(b),low})),h:p.top-z},0,
   Math.max(...ring.map(q=>Math.hypot(...from(q)))),p.top-z)
 }else if((p.on||p.lifted)&&!p.part&&p.ground<5){
  // An own space is in no catalogue. It is painted with its own faces.
  const [w,d,h]=ATLAS.items[p.code]?.design?.dimensions||[],o=p.options
  open(p,p.position,AtlasBearing.angle(p),1)
  if(now.own)add({kind:'own',x:0,y:0,w:o.widthMm,d:o.depthMm,h:o.heightMm,z:0},0,Math.hypot(o.widthMm,o.depthMm)/2,o.heightMm)
  else add({kind:'box',x:0,y:0,w:o.widthMm||w,d:o.depthMm||d,h:p.ground<5?10:h,z:0},0,Math.hypot(o.widthMm||w,o.depthMm||d)/2,h)
 }
 for(const s of solids)s.shapes.sort((a,b)=>a.low-b.low)
 // Who stands on a footbridge is painted with its deck.
 const decks=solids.filter(s=>s.p.art?.kind==='deck')
 if(decks.length)for(const s of solids)if(!s.p.solid&&s.z>2000){
  const deck=decks.find(({p})=>{
   const {a,y0,y1,z1}=p.art,[x,y]=AtlasOverpass.local(p,[s.x,s.y])
   return Math.abs(p.position[2]+z1-s.z)<50&&Math.abs(x)<=a&&y>=y0&&y<=y1
  })
  if(deck)Object.assign(s,{at:deck.at,on:1})
 }
 return solids
}
// Raised lots are drawn between what stands around them, as in terraces.js.
function units(solids){
 const hosts=new Map(solids.map(s=>[s.p.instanceId,s.p]))
 return solids.map(s=>({s,raised:s.p.raised,top:s.p.top,position:s.p.position,options:s.p.options,rotation:s.p.rotation,
  foot:s.p.foot||AtlasTerraces.foot(s.p,id=>hosts.get(id))}))
}
// The light and the shadows on the top of a raised lot, out of its drawing.
function cast(html='',colours){
 const shadow=html.match(/<g data-shadow="sun" fill="([^"]+)" opacity="([^"]+)"><path d="([^"]+)"/)
 return {shadow:shadow&&{fill:shadow[1],alpha:+shadow[2],path:new Path2D(shadow[3])},
  pools:[...html.matchAll(/<ellipse cx="([^"]+)" cy="([^"]+)" rx="([^"]+)" ry="([^"]+)" fill="url\(#(\w+)\)" opacity="([^"]+)"/g)]
   .map(([,x,y,rx,ry,kind,alpha])=>({box:[x-rx,y-ry,2*rx,2*ry],colour:kind==='shopPool'?colours.room:kind==='lightPool'?colours.light:'#'+kind.slice(9),alpha:+alpha}))}
}
// The points in space that bound the drawing from every side, for fitting it
// into the window: the ground, every solid and the end of its shadow.
function outline(solids,floor,terrain,sun){
 const hull=[],level=(x,y)=>terrain?AtlasTerrain.height(terrain,[x,y]):0
 const rest=(x,y)=>hull.push([x,y,level(x,y)])
 for(const [x,y] of floor)rest(x,y)
 if(terrain){
  const [l,t,r,b]=terrain.bounds,foot=Math.min(...terrain.values)-Math.max(550,Math.min(r-l,b-t)*.02)
  for(const [x,y] of [[l,t],[r,t],[r,b],[l,b]]){rest(x,y);hull.push([x,y,foot])}
 }
 for(const s of solids)for(const q of s.shapes){
  const r=q.r*.76,[low,high]=q.from?[q.from[2],q.to[2]]:q.kind==='crown'?[q.z-q.h,q.z+q.h]:[q.z||0,q.h]
  const ring=r?[[q.x-r,q.y-r],[q.x+r,q.y-r],[q.x+r,q.y+r],[q.x-r,q.y+r]]:q.from?[q.from,q.to]:
   q.ring||[[-1,-1],[1,-1],[1,1],[-1,1]].map(([i,j])=>[q.x+i*q.w/2,q.y+j*q.d/2])
  for(const [u,v] of ring){
   const x=s.x+s.c*u-s.s*v,y=s.y+s.s*u+s.c*v,h=high*s.k
   hull.push([x,y,s.z+low*s.k],[x,y,s.z+h])
   if(sun)rest(x+sun[0]*h,y+sun[1]*h)
  }
 }
 return hull
}
// The shades of the material that covers most of a picture, the widest one first.
// Light and dark shades of one material count together: they differ by a factor.
const hue=/#[0-9a-f]{6}/i,rgb=c=>c.slice(1).match(/../g).map(v=>parseInt(v,16))
function shades(map,reach){
 const all=[...map].map(([c,n])=>{const v=rgb(c),top=Math.max(...v,1);return {c,n,top,v:v.map(x=>x/top)}})
 let own=[],sum=0
 for(const p of all){
  const near=all.filter(q=>Math.hypot(...p.v.map((x,i)=>x-q.v[i]))<=reach),n=near.reduce((s,q)=>s+q.n,0)
  if(n>sum){sum=n;own=near}
 }
 return own.sort((a,b)=>b.n-a.n)
}
function tones(p){
 if(p.tone)return {body:p.tone,leaf:p.tone,limb:p.tone,panes:0}
 const fills=new Map(),limbs=new Map()
 let walls=1,panes=0
 const sum=[0,0,0]
 const weigh=(map,colour,n)=>{const c=colour?.match(hue)?.[0].toLowerCase();if(c)map.set(c,(map.get(c)||0)+n)}
 // The trees and gates of a compound only name their drawing by its code.
 const art=document.getElementById(p.key)||document.querySelector('#libraryArt [id^="shape-'+p.code.replaceAll('.','-')+'-"]')
 if(p.html)for(const [,c] of p.html.matchAll(/ fill="([^"]+)"/g))weigh(fills,c,1)
 else for(const el of art?.querySelectorAll('polygon,polyline')||[]){
  const v=(el.getAttribute('points')||'').split(/[ ,]+/).map(Number)
  if(el.localName==='polyline'){
   const w=Number(el.getAttribute('stroke-width'))
   if(w>=75)weigh(limbs,el.getAttribute('stroke'),w)
   continue
  }
  let area=0
  for(let i=0;i<v.length;i+=2)area+=v[i]*v[(i+3)%v.length]-v[i+1]*v[(i+2)%v.length]
  // Tyres, glass and shaded undersides do not stand for the whole thing.
  const colour=el.getAttribute('fill')||'',[r,g,b]=rgb(colour.match(hue)?.[0]||'#000000').map(v=>v/255)
  weigh(fills,colour,Math.abs(area)*(.1+(.3*r+.6*g+.1*b)**2))
  ;[r,g,b].forEach((v,i)=>{sum[i]+=Math.abs(area)*v*255})
  // Windows are painted on the walls and are lit by themselves at night.
  if(colour.startsWith('var(--room'))panes+=Math.abs(area)
  else walls+=Math.abs(area)
 }
 // A person is told by the clothes, though all skin together covers more.
 const own=shades(fills,p.code.startsWith('people.')?0:.06)
 // A solid darkens its own sides, so it starts from the shade in the light.
 const body=own.filter(q=>q.n*2>own[0].n).sort((a,b)=>b.top-a.top)[0]?.c||white
 return {body,leaf:own[0]?.c||body,limb:shades(limbs,0)[0]?.c||body,panes:Math.min(1,panes/walls),
  // Walls, frames and glass together, as a facade far away looks.
  all:'#'+sum.map(v=>Math.round(Math.min(255,v/(walls+panes))).toString(16).padStart(2,'0')).join('')}
}
function attach(canvas,draw,{inkOf,variant,model}){
 const sheet=document.createElement('canvas'),ctx=sheet.getContext('2d')
 sheet.id='masses';sheet.hidden=true
 canvas.after(sheet)
 const swatches=new Map(),facades=new Map(),resolved=new Map()
 let state=null
 function own(p){
  const o=model(p)
  if(!o)return null
  const ink=inkOf(p),key=JSON.stringify([o,ink.fill,ink.mode])
  if(!facades.has(key))facades.set(key,facade(o,ink))
  return facades.get(key)
 }
 // An own building has as many colours as its owner likes. A window that lights
 // up names the circuit it hangs on, see extrude.js.
 function colour(c){
  if(!resolved.has(c)){
   const [,key,day]=/^var\(--([^,]+),(.+)\)$/.exec(c)||[c,'',c],light=state.light?.c
   resolved.set(c,!light?day:key?light.lit[key]||light.shine(key):light.fills[c]||light.tone(c))
  }
  return resolved.get(c)
 }
 function paintOf(scene,p,light){
  const ink=inkOf(p),style=scene.style,o=p.options||{}
  const lit=c=>light?light.c.fills[c]||light.c.tone(c):c
  // A landmark has thicker lines and keeps its shaded sides in a diagram, see inks.js.
  const landmark=p.code.startsWith('landmark.'),gain=landmark&&(ink.mode!=='original'||ink.fill)?AtlasInks.strokeGain(p.code):1
  const flat=(ink.mode!=='original'||ink.fill)&&!(landmark&&ink.mode!=='mono')
  const base={line:lit(ink.outerStroke),inner:lit(ink.innerStroke),O:ink.outerWidth*gain,I:ink.innerWidth*gain}
  const shade=(c,f)=>'#'+rgb(c).map(v=>Math.min(255,Math.round(v*f)).toString(16).padStart(2,'0')).join(''),tinted=(c,f)=>flat?c:shade(c,f)
  // A raised lot has the colours of slabs.js.
  if(p.raised){
   const kerb=ink.fill||style.curbFill
   return {...base,top:lit(ink.fill||(ink.mode==='mono'?style.sidewalkFill:AtlasSlabs.siteFill)),kerb:lit(kerb),
    wall:lit(ink.fill?kerb:shade(kerb,flat?.89:.76)),cast:cast(light?.tops.get(p.instanceId),light?.c)}
  }
  // A part of a footbridge, see draw() in overpass.js.
  if(p.art){
   const {kind,top}=p.art,part=(role,f=1)=>lit(ink.mode==='original'?shade(ink.fill||style[role],f):ink.fill||style[role])
   const side={deck:'metalFill',flight:'metalFill',tower:'glassFill'}[kind]||'curbFill'
   return {...base,sides:[part(side,.77),part(side,.9)],top:part({deck:'sidewalkFill',tower:'roofFill'}[kind]||top||'curbFill'),
    riser:part('metalFill',.77),tread:part('sidewalkFill'),glass:part('glassFill')}
  }
  if((o.buildingType||p.shape)&&p.ground>=5){
   const take=(key,other)=>(ink.fill||style[key]||other).toLowerCase()
   const wall=take('buildingFill','#d6e2f1'),roof=take('roofFill','#acc0dd'),glass=take('glassFill','#eaf1f9'),pane=take('windowFill',white)
   const shaded=t=>ink.fill||ink.mode==='mono'?wall:blend(wall,ink.innerStroke,t)
   // The brick house of buildings.js keeps its slate roof in every palette.
   const house=o.buildingType==='house'||p.shape?.style==='house'
   const brick=house&&!flat&&{slate:['#224953','#376d7c'].map(lit),gable:lit('#e2b782'),brick:['#a45239','#d37954'].map(lit)}
   return {...base,...brick,building:true,top:lit(roof),sign:lit(flat?roof:'#397986'),glass:lit(glass),
    trim:lit(flat?take('metalFill','#c9d3dc'):'#fff5df'),steel:lit(take('metalFill','#c9d3dc')),plain:lit(ink.fill||white),
    posts:[.84,.94].map(f=>lit(tinted(flat?take('metalFill','#c9d3dc'):'#fff5df',f))),guard:lit(flat?roof:'#e1a446'),units:[.84,.94].map(f=>lit(tinted(take('metalFill','#c9d3dc'),f))),
    // The private strip between the front and the street, see forecourt.js.
    court:[['#e8dfd2','#d7cebf','sidewalkFill'],['#dfd8ce','#bfbcb5','roadFill']].map(([diagram,original,key])=>
     lit(ink.fill||(ink.mode==='mono'?take(key,white):ink.mode==='original'?original:diagram))),
    signs:(flat?[roof,take('metalFill','#c9d3dc'),wall]:['#397986','#ca694c','#54718e']).map(lit),
floor:lit(take('sidewalkFill','#e8e6e0')),
    sides:p.shape?[.125,.015,.055].map(t=>lit(shaded(t))):[tinted(wall,.84),tinted(wall,.94)].map(lit),
    rooms:light?light.c.rooms:Array(5).fill(pane),lit:!!light&&scene.environment.windows>0,day:!!light}
  }
  if(model(p))return base
  const key=JSON.stringify([p.code,variant(p),ink,p.tone])
  if(!swatches.has(key))swatches.set(key,tones(p))
  const {body,leaf,limb,panes,all}=swatches.get(key)
  const floors=light&&scene.environment.windows&&panes>.1?Math.min(9000,panes*18000):0
  // The walls of a landmark cover more than its roof, so its colour is theirs.
  // Without lit windows they are seen together with their glass.
  const sides=landmark&&!floors&&all!=='#000000'?[.88,1.02].map(f=>lit(tinted(blend(body,all,.6),f))):(landmark?[.82,1]:[.84,.94]).map(f=>lit(tinted(body,f)))
  return {...base,top:lit(body),leaf:lit(leaf),sides,limb:lit(limb),floors,glow:light?.c.rooms[2]}
 }
 const slopeOf=t=>{
  if(!t)return null
  const at=(x,y)=>AtlasTerrain.height(t,[x,y]),z=at(0,0)
  return [(at(1e6,0)-z)/1e6,(at(0,1e6)-z)/1e6,z]
 }
 // An even slope is one flat picture as well. Uneven ground is not, nor is the
 // level yard of an apartment complex on a slope.
 const fits=(terrain,list)=>!terrain||terrain.percent!=null&&!list.some(p=>p.sitePlan||p.raised)
 // The shade on walls and roofs, as wallshade.js puts it on the finished drawing. It is worked out
 // in the scene for each face when that is first seen, and holds for every camera.
 function sunlight(scene,light){
  const e=light&&scene.environment,dark=e?.shadow&&globalThis.AtlasWallShade?e.shadow*.0065*(1-e.windows*.007):0,sun=e?[e.sunX,e.sunY].join():''
  if(dark&&state.sun!==sun){
   state.sun=sun
   state.fall=AtlasWallShade.plain(state.list,state.drawn.view,-e.sunX*.014,-e.sunY*.014,variant,scene.terrain,scene.drawings)
   for(const s of state.solids){s.known=new Map();s.near=null}
   for(const w of state.wells)w.known=new Map()
  }
  state.dark=dark
  for(const s of state.solids)s.dim=null
 }
 // The colours of everything, also when only the light has changed.
 function paint(scene,light){
  const lamps=light&&scene.environment.lamps
  resolved.clear()
  state.light=light
  for(const s of state.solids){
   s.paint=paintOf(scene,s.p,light)
   s.lamps=lamps?lampsOf(s,lamps,light.c.light):[]
  }
  const lit=c=>light?light.c.fills[c]||light.c.strokes[c]||light.c.tone(c):c
  state.sides=state.slope?cuts(scene.terrain,lit):[]
  for(const w of state.wells)w.beds=w.opening.beds.map(p=>{
   const ink=inkOf(p),paint=AtlasStreams.paints(scene.style,ink)
   for(const k in paint)paint[k]=lit(paint[k])
   return {p,paint,line:lit(ink.innerStroke),outer:lit(ink.outerStroke),I:ink.innerWidth,O:ink.outerWidth}
  })
  state.plinth=['#c3c3bb','#858786'].map(lit)
  sunlight(scene,light)
 }
 // `drawn` is the camera that the detailed drawing on the screen belongs to.
 function build({scene,list,light,drawn,floor}){
  if(facades.size>99)facades.clear()
  const {terrain}=scene,slope=slopeOf(terrain),solids=collect(list,variant,terrain,own),e=light&&scene.environment
  const hull=outline(solids,floor,terrain,e?.shadow?[-e.sunX*.014,-e.sunY*.014]:null)
  state={list,solids,slope,hull,drawn,wells:list.filter(p=>p.opening).map(p=>({id:p.instanceId,opening:p.opening})),
   from:ground(drawn.view,drawn.g,drawn.h,slope),dim:canvas.classList.contains('mapRoadView'),blocks:list.some(p=>p.raised)&&units(solids)}
  paint(scene,light)
  const windows=solids.reduce((n,s)=>n+(s.paint.building?s.shapes.reduce((m,q)=>m+(q.h||0)*(s.reach||0)/4e6,0):0),0)
  state.fine=windows<4000
 }
 // The points that bound what is drawn from every side, without its shadows.
 const reach=({scene,list,floor})=>outline(collect(list,variant,scene.terrain,own),floor,scene.terrain,null)
 // What stands on the ground is taken out of the page, and not only hidden there:
 // a colour of the light is worked out for every line of it, seen or not.
 function clear(){
  const sides=[...draw.querySelectorAll('[data-terrain]>path')].filter(n=>cutTones.includes(n.getAttribute('fill')))
  state.order=[...draw.children]
  state.sidesOff=sides
  for(const n of state.order)if(n.tall)n.remove()
  for(const n of sides)n.setAttribute('display','none')
 }
 function restore(){
  let next=null
  for(const n of state.order.reverse()){
   if(n.tall)draw.insertBefore(n,next)
   if(n.parentNode===draw)next=n
  }
  for(const n of state.sidesOff)n.removeAttribute('display')
 }
 // The cut sides of a terrain model stand upright below the edge of the
 // ground, so they are drawn here and not carried with its flat picture.
 function cuts({bounds:[l,t,r,b],values},lit){
  const foot=Math.min(...values)-Math.max(550,Math.min(r-l,b-t)*.02),width=Math.min(1200,Math.max(12,Math.max(r-l,b-t)/2800))
  return [[l,t,r,t,0,-1],[r,t,r,b,1,0],[r,b,l,b,0,1],[l,b,l,t,-1,0]].map(([x,y,u,v,i,j],k)=>
   ({x,y,u,v,i,j,foot,width,fill:lit(cutTones[k%2]),line:lit('#909886')}))
 }
 // The lamps that shine through the drawing, as in daylight.js. One on the front of
 // an own building is not seen from behind.
 function lampsOf({p,own},lamps,light){
  if(p.code==='street_furniture.streetlight')return [{x:0,y:1443,z:5450,r:980+lamps*11,power:lamps/100,spot:glow(light)}]
  return own?own.lights.filter(l=>l.gain).map(({x,y,z,core,color,gain})=>
   ({x,y,z,r:core*9*Math.sqrt(gain),core,power:Math.min(1,lamps*gain/100),spot:glow(color||light)})):[]
 }
 const spots=new Map()
 function glow(colour){
  if(spots.has(colour))return spots.get(colour)
  const spot=document.createElement('canvas'),c=spot.getContext('2d')
  spot.width=spot.height=128
  const g=c.createRadialGradient(64,64,0,64,64,64)
  for(const [at,k] of [[0,'ff'],[.18,'c2'],[.6,'40'],[1,'00']])g.addColorStop(at,(at?colour:'#fffef5')+k)
  c.fillStyle=g;c.fillRect(0,0,128,128)
  if(spots.size>15)spots.clear()
  spots.set(colour,spot)
  return spot
 }
 function box(view,g,h){
  const [a,b,c,d]=ground(view,g)
  let l=Infinity,t=Infinity,r=-Infinity,u=-Infinity
  for(const [x,y,z] of state.hull){
   const X=a*x+c*y,Y=b*x+d*y-z*h
   l=Math.min(l,X);r=Math.max(r,X);t=Math.min(t,Y);u=Math.max(u,Y)
  }
  return [l-100,t-100,r-l+200,u-t+200]
 }
 function show(view,g,h,scale,offset){
  const m=ground(view,g),{solids,slope,from,fine}=state
  if(!state.order)clear()
  state.eye=[...m.slice(0,4),h]
  draw.setAttribute('transform','matrix('+carry(from,ground(view,g,h,slope)).join(' ')+')')
  const ratio=Math.min(2,window.devicePixelRatio||1),W=canvas.clientWidth,H=canvas.clientHeight
  if(sheet.width!==Math.round(W*ratio)||sheet.height!==Math.round(H*ratio)){sheet.width=Math.round(W*ratio);sheet.height=Math.round(H*ratio)}
  sheet.hidden=false
  ctx.setTransform(1,0,0,1,0,0)
  ctx.clearRect(0,0,sheet.width,sheet.height)
  ctx.setTransform(scale*ratio,0,0,scale*ratio,offset[0]*ratio,offset[1]*ratio)
  ctx.lineJoin=ctx.lineCap='round'
  ctx.globalAlpha=state.dim?.12:1
  const [a,b,c,d]=m
  for(const {x,y,u,v,i,j,foot,width,fill:colour,line} of state.sides){
   if(b*i+d*j<1e-7)continue
   const X=a*x+c*y,Y=b*x+d*y,U=a*u+c*v,V=b*u+d*v,z=(x,y)=>(slope[0]*x+slope[1]*y+slope[2])*h
   trace(X,Y-z(x,y),U,V-z(u,v),U,V-foot*h,X,Y-foot*h);fill(colour);stroke(line,width)
  }
  for(const s of solids){
   s.depth=b*s.at[0]+d*s.at[1]
   // A pier has the same middle as the deck that lies on it, and comes first.
   if(s.p.art)s.depth+=(s.shapes[0]?.low||0)*1e-5
   if(s.on!=null)s.depth+=s.on===1||Math.cos((view+s.on)*rad)>1e-8?1:-1
  }
  solids.sort((p,q)=>p.depth-q.depth)
  for(const w of state.wells)well(w,view,m,h,()=>{for(const s of solids)if(s.p.pit===w.id)stand(s)})
  for(const s of state.blocks?between(state.blocks,view,m,h):solids){
   if(!s.p.pit)stand(s)
   else if(s.p.over){
    // What of it reaches above the street.
    ctx.save();ctx.beginPath();ctx.rect(a*s.x+c*s.y-3e4,b*s.x+d*s.y-9e4,6e4,9e4);ctx.clip()
    stand(s)
    ctx.restore()
   }
  }
  function stand(s){
   const X=a*s.x+c*s.y,Y=b*s.x+d*s.y-s.z*h,r=s.reach*1.3+100
   const u=X*scale+offset[0],v=Y*scale+offset[1]
   if(u+r*scale<0||u-r*scale>W||v+r*scale<0||v-(r+s.top*h)*scale>H)return
   if(s.feet)plinth(s.feet.map(([x,y,z])=>[X+a*x+c*y,Y+b*x+d*y,z*h]))
   const ax=a*s.c+c*s.s,ay=b*s.c+d*s.s,bx=c*s.c-a*s.s,by=d*s.c-b*s.s
   solid(s,X,Y,ax,ay,bx,by,s.k*h,g,h,fine,scale)
   for(const {x,y,z,r,core,power,spot} of s.lamps){
    if(core&&by<=0)continue
    const m=X+ax*x+bx*y,n=Y+ay*x+by*y-z*s.k*h
    ctx.globalAlpha=power;ctx.drawImage(spot,m-r,n-r,2*r,2*r)
    if(core){ctx.beginPath();ctx.arc(m,n,core,0,tau);fill('#fffbe3')}
    ctx.globalAlpha=state.dim?.12:1
   }
  }
 }
 function between(units,view,[a,b,c,d],h){
  for(const u of units){
   const {s}=u,X=a*s.x+c*s.y,Y=b*s.x+d*s.y-s.z*h,r=s.reach*1.3+100
   u.box=[X-r,Y-r-s.top*h,2*r,2*r+s.top*h]
  }
  units.sort((p,q)=>p.s.depth-q.s.depth)
  return AtlasTerraces.weave(units.filter(u=>!u.raised),units.filter(u=>u.raised),AtlasBearing.camera(view)).map(u=>u.s)
 }
 // An opening is no flat picture. Its walls and floors are painted here and, through
 // the opening, whoever stands down there.
 function well({beds,id,known},view,[a,b,c,d],h,stand){
  const S=AtlasStreams,path=(p,ring)=>ring.forEach((q,i)=>{
   const [x,y,z=0]=p?S.world(p,q):q,X=a*x+c*y,Y=b*x+d*y-z*h
   i?ctx.lineTo(X,Y):ctx.moveTo(X,Y)
  })
  const face=({p,paint,line,I},f)=>{
   ctx.beginPath();path(p,f.ring);ctx.closePath();fill(paint[f.fill]);stroke(line,I*.8)
   for(const [tone,list] of S.sorted(f.stones)){
    ctx.beginPath();for(const q of list){path(p,q.ring);ctx.closePath()}
    fill(paint[tone]);if(!list[0].plain)stroke(paint.seam,I*.45)
   }
   if(!f.lines)return
   ctx.beginPath();for(const l of f.lines)path(p,l)
   stroke(paint[f.line],I*(f.bold?.5:.4))
  }
  const lit=({p},f)=>{
   if(!state.dark||f.ring.length<3)return
   const world=f.ring.map(q=>S.world(p,q)),n=normal(world,([x,y,z])=>x*b+y*d+z*.5)
   if(n)shade(known,world,n,null,id,1)
  }
  const within=(list,paint)=>{
   ctx.save();ctx.beginPath()
   for(const {p} of list)for(const ring of S.holes(p)){path(null,ring);ctx.closePath()}
   ctx.clip();paint();ctx.restore()
  }
  for(const bed of beds)for(const f of S.tops(bed.p.bed))face(bed,f)
  for(const bed of beds)within([bed],()=>{for(const f of S.faces(bed.p,S.eyeOf(bed.p,view))){face(bed,f);lit(bed,f)}})
  within(beds,stand)
  for(const {p,outer,O} of beds){
   ctx.beginPath();for(const line of S.outline(p))path(p,line)
   stroke(outer,O)
  }
 }
 // How a flat face looks, of the two ways the one that is seen.
 function normal([p,q,...rest],seen){
  const r=rest.at(-1),u=q.map((v,i)=>v-p[i]),w=r.map((v,i)=>v-p[i]),n=[u[1]*w[2]-u[2]*w[1],u[2]*w[0]-u[0]*w[2],u[0]*w[1]-u[1]*w[0]],long=Math.hypot(...n)
  return long?n.map(v=>v/long*(seen(n)<0?-1:1)):null
 }
 function tint(k=1){
  const alpha=ctx.globalAlpha
  ctx.globalAlpha=alpha*state.dark*k;fill('#0b1731');ctx.globalAlpha=alpha
 }
 // The shade on one face, given by its corners in the scene. `away` is how dark a face is that
 // looks away from the light.
 function shade(known,world,n,self,pit,away=.42,within=null){
  const key=world[0].join()+world[2].join()+n.map(v=>Math.round(v*9)).join()
  let found=known.get(key)
  if(!found)known.set(key,found=state.fall.turned(n)?[world]:Object.assign(state.fall.on(world,n,self,pit),{cast:true}))
  if(!found.length||!found.cast&&!away)return
  const [a,b,c,d,h]=state.eye
  if(within){ctx.save();ctx.beginPath();within();ctx.clip()}
  ctx.beginPath()
  for(const ring of found){
   ring.forEach(([x,y,z],i)=>{const X=a*x+c*y,Y=b*x+d*y-z*h;i?ctx.lineTo(X,Y):ctx.moveTo(X,Y)})
   ctx.closePath()
  }
  tint(found.cast?1:away)
  if(within)ctx.restore()
 }
 // The colours of something small that stands in the shade as a whole.
 const dusk=(paint,k)=>{
  const deep=c=>typeof c==='string'&&/^#[0-9a-f]{6}$/i.test(c)?blend(c,'#0b1731',k):Array.isArray(c)?c.map(deep):c
  return Object.fromEntries(Object.entries(paint).map(([key,c])=>[key,deep(c)]))
 }
 // The wall below a level floor, down to the ground on the sides that are seen.
 function plinth(ring){
  ring.forEach(([x,y,z],i)=>{
   const [u,v,w]=ring[(i+1)%4]
   if(u<x){trace(x,y,u,v,u,v+w,x,y+z);fill(state.plinth[0]);stroke(state.plinth[1],30)}
  })
 }
 function fill(colour){if(ctx.fillStyle!==colour)ctx.fillStyle=colour;ctx.fill()}
 function stroke(colour,width){if(!width)return;ctx.strokeStyle=colour;ctx.lineWidth=width;ctx.stroke()}
 function trace(...points){
  ctx.beginPath()
  for(let i=0;i<points.length;i+=2)i?ctx.lineTo(points[i],points[i+1]):ctx.moveTo(points[0],points[1])
  ctx.closePath()
 }
 // Rows of windows on a wall that starts at a point of the screen and runs
 // along [dx,dy] for every millimetre of its length.
 function openings(x,y,dx,dy,span,bottom,top,lift,paint,type,seed,fine){
  if(Math.abs(dx)<.08||span<1500)return
  const spec=AtlasBuildings.spec({buildingType:type})||{base:2950,step:2950},shop=type==='retail'||type==='officetel',office=type==='office'
  const rooms=['','','','',''].map(()=>[])
  const count=fine?Math.min(14,Math.max(1,Math.round(span/(office?2350:shop?3500:3100)))):1,bay=span/count
  const share=office?.91:type==='apartment'||type==='complex'?.79:fine?.59:.86
  for(let k=0,z=0;z<top-500;k++){
   const height=k?spec.step:spec.base,ceiling=Math.min(top,z+height)
   if(z>=bottom){
    const front=!k&&shop,sill=z+(front?220:office?440:820),head=z+(ceiling-z)*(front?.66:office?.91:.79)
    if(head-sill>300)for(let j=0;j<count;j++){
     const w=bay*(front?.92:share),u=bay*(j+.5)-w/2
     rooms[front?4:(3*j+7*k+seed)%4].push(u,w,sill,head)
    }
    if(front){
     bar(x,y,dx,dy,0,span,z+(ceiling-z)*.72,z+(ceiling-z)*.94,lift)
     fill(paint.sign)
    }
   }
   z+=height
  }
  rooms.forEach((list,i)=>{
   if(!list.length)return
   ctx.beginPath()
   for(let j=0;j<list.length;j+=4)quad(x,y,dx,dy,list[j],list[j+1],list[j+2],list[j+3],lift)
   fill(paint.lit||i<4?paint.rooms[i]:paint.glass)
   stroke(paint.inner,paint.I*.7)
  })
 }
 function quad(x,y,dx,dy,u,w,z,t,lift){
  const X=x+dx*u,Y=y+dy*u,P=X+dx*w,Q=Y+dy*w
  ctx.moveTo(X,Y-z*lift);ctx.lineTo(P,Q-z*lift);ctx.lineTo(P,Q-t*lift);ctx.lineTo(X,Y-t*lift);ctx.closePath()
 }
 function bar(x,y,dx,dy,u,w,z,t,lift){ctx.beginPath();quad(x,y,dx,dy,u,w,z,t,lift)}
 // [ax,ay] and [bx,by] are the object's own two axes on the screen.
 function solid(s,X,Y,ax,ay,bx,by,lift,g,h,fine,scale){
  const type=s.p.options?.buildingType||s.p.shape?.style,civic=globalThis.AtlasCivic?.has(type)
  const id=s.p.instanceId,landmark=s.p.code.startsWith('landmark.'),hill=s.p.code==='landscape.mountain'
  // Large things have shade on their faces. Of small ones each part is in the shade or not.
  const large=state.dark&&s.p.mapIndex==null&&(type||landmark||hill||s.own||s.p.raised||s.p.art||/^building\.[a-z]+$/.test(s.p.code))
  let paint=s.paint
  const px=(x,y)=>X+ax*x+bx*y,py=(x,y,z)=>Y+ay*x+by*y-z*lift
  const inScene=([x,y,z])=>[s.x+s.c*x-s.s*y,s.y+s.s*x+s.c*y,s.z+z*s.k],seen=([x,y,z])=>x*ay+y*by+z*g*g*s.k/(2*h)
  function lay(points,within){
   if(!large)return
   const n=normal(points,seen)
   if(n)shade(s.known,points.map(inScene),[(s.c*n[0]-s.s*n[1])/s.k,(s.s*n[0]+s.c*n[1])/s.k,n[2]],landmark||hill||s.p.raised||s.p.art?id:null,s.p.pit,hill?0:.42,within)
  }
  const level=({x,y,w,d},z)=>lay([[x-w/2,y-d/2,z],[x+w/2,y-d/2,z],[x+w/2,y+d/2,z],[x-w/2,y+d/2,z]])
  // A small thing, or a part of it, in its colour for the light or for the shade.
  function tone(q,i){
   if(!state.dark||large&&!(hill&&!q.w)||s.p.mapIndex!=null)return s.paint
   const r=s.reach
   s.near??=state.fall.any([[-r,-r],[r,-r],[r,r],[-r,r]].flatMap(([x,y])=>[[s.x+x,s.y+y,s.z],[s.x+x,s.y+y,s.z+s.top]]),id,s.p.pit)||s.p.options?.mount?.block!=null
   if(!s.near)return s.paint
   if(!s.known.has(i)){
    const o=s.p.options||{},wall=o.mount?.block!=null&&o.mount.face!=null&&s.p.code!=='building.rooftop.railing'
    const at=q.from?q.from.map((v,k)=>(v+q.to[k])/2):q.kind==='crown'?[q.x,q.y,q.z]:[q.x||0,q.y||0,((q.z||0)+q.h)/2]
    s.known.set(i,wall&&state.fall.turned([-s.s/s.k,s.c/s.k,0])?.42:state.fall.dark(inScene(at),id,s.p.pit)?1:0)
   }
   const k=s.known.get(i)
   return k?(s.dim||={})[k]||=dusk(s.paint,state.dark*k):s.paint
  }
  // The lit floors of a tower are bands all around it.
  function floors(low,high,band){
   if(!paint.floors)return
   ctx.beginPath()
   for(let z=low+6000;z+paint.floors<high;z+=12000)band(z,z+paint.floors)
   fill(paint.glow)
  }
  function ring(points){
   points.forEach((q,i)=>{const u=px(q[0],q[1]),v=py(...q);i?ctx.lineTo(u,v):ctx.moveTo(u,v)})
   ctx.closePath()
  }
  // One wall of a building of buildings.js, from the left end of the real wall.
  // What has the same colour is one path, and later layers lie on top.
  function elevation({x,y,w,d},front){
   const sign=(front?by:ay)>=0?1:-1,span=front?w:d,[dx,dy]=front?[ax,ay]:[bx,by]
   const at=front?[x-w/2,y+sign*d/2]:[x+sign*w/2,y-d/2],X0=px(...at),Y0=py(...at,0),layers=new Map(),lines=new Map()
   // The rooms that are lit at night are the ones of the finished drawing.
   const room=(u,z)=>[3,0,1,2,0,3,1][Math.abs(Math.round(u*17+z*29+x*5+y*7+(front?1:13)+sign*3))%7]
   const rect=(u,z,w,h,colour,k=.65)=>{
    const key=colour+k
    if(!layers.has(key))layers.set(key,{colour,k,at:[]})
    layers.get(key).at.push(u,w,z,z+h)
   }
   const pane=(u,z,w,h,colour,k,r=room(u,z))=>rect(u,z,w,h,colour&&!paint.day?colour:paint.rooms[r],k)
   const line=(u,z,w,h=0,k=.58)=>{if(!lines.has(k))lines.set(k,[]);lines.get(k).push(u,z,u+w,z+h)}
   function show(){
    for(const {colour,k,at} of layers.values()){
     ctx.beginPath()
     for(let i=0;i<at.length;i+=4)quad(X0,Y0,dx,dy,at[i],at[i+1],at[i+2],at[i+3],lift)
     fill(colour);stroke(paint.inner,paint.I*k)
    }
    // Lines that are far thinner than a pixel cost time and show nothing.
    for(const [k,at] of lines)if(paint.I*k*scale>.08){
     ctx.beginPath()
     for(let i=0;i<at.length;i+=4){
      ctx.moveTo(X0+dx*at[i],Y0+dy*at[i]-at[i+1]*lift)
      ctx.lineTo(X0+dx*at[i+2],Y0+dy*at[i+2]-at[i+3]*lift)
     }
     stroke(paint.inner,paint.I*k)
    }
    layers.clear();lines.clear()
   }
   return {span,front,main:front&&sign>0,x:X0,y:Y0,dx,dy,rect,pane,line,show}
  }
  function door(f,u,w,h){
   f.pane(u,0,w,h,paint.glass,.97,4)
   f.pane(u+120,65,w-240,h-450,null,.78,4)
   f.line(u+w/2,65,0,h-450,.9)
  }
  // The homes of a villa or an apartment house: the dark strip of the stairs,
  // the windows beside it and the balconies on the front.
  function homes(f,{base,step,floors},villa){
   const {span,front,main,rect,pane,line}=f,start=villa?1:0
   if(villa)rect(0,base-240,span,240,paint.trim,.91)
   const groups=front?Math.max(1,Math.round(span/(villa?13200:21400))):1
   const bay=span/groups,core=front?Math.min(villa?1760:3140,bay*.25):0,top=base+(floors-1)*step
   for(let k=0;k<groups;k++){
    const mid=(k+.5)*bay,ground=start?base:0,size=core*.6
    if(front){
     rect(mid-core/2,ground,core,top-ground,paint.sign,.98)
     for(let i=1;i<floors;i++)pane(mid-size/2,base+(i-1)*step+460,size,1660,paint.glass,.86)
     if(!villa)door(f,mid-core*.42,core*.84,2420)
    }else if(!villa){
     const shaft=Math.min(span*.32,3700),u=span*.13
     rect(u,0,shaft,top,paint.sign,.85)
     rect(u+shaft+175,0,210,top,paint.trim,.55)
     for(let i=0;i<floors;i++)pane(u+shaft*.22,i*step+740,shaft*.56,1440,paint.glass,.84)
     if(span<9500)continue
    }
    const length=front?(bay-core)/2:villa?bay:bay*.44,count=Math.max(1,Math.round(length/(villa?3070:5350)))
    for(let side=0;side<(front?2:1);side++){
     const begin=front?bay*k+side*(length+core):span-length,pitch=length/count,edge=villa?pitch*.135:main?170:pitch*.14
     for(let j=0;j<count;j++)for(let i=start;i<floors;i++){
      if(!front&&!villa&&floors>=3&&i>=floors-2)continue
      const z=i?base+(i-1)*step:0,u=begin+pitch*j+edge,w=pitch-2*edge,sill=main?435:920,h=main?1970:1390
      pane(u,z+sill,w,h,null,.94)
      const cols=Math.max(2,Math.round(w/1250))
      for(let q=1;q<cols;q++)line(u+w*q/cols,z+sill,0,h,.67)
      if(main){
       rect(u-55,z+210,w+110,225,paint.trim,.85)
       line(u,z+1000,w,0,.98)
       if(villa)for(let r=0;r<5;r++)line(u+w*r/4,z+435,0,565,.52)
      }else{
       rect(u-50,z+805,w+100,115,paint.trim,.64)
       if(villa&&(j+i)%2===0)rect(u+w*.48,z+180,Math.min(w*.52,840),500,paint.steel,.75)
      }
     }
    }
   }
   f.show()
  }
  // Shops at street level under the windows of the floors above.
  function stores(f,{base,step,floors}){
   const {span,front,main,rect,pane,line}=f,colours=paint.signs
   if(floors>1){
    const count=Math.max(2,Math.round(span/2850)),pitch=span/count
    for(let i=1;i<floors;i++){
     const z=base+(i-1)*step
     rect(0,z,span,200,paint.trim,.75)
     for(let j=0;j<count;j++){
      const u=j*pitch+205,w=pitch-410
      pane(u,z+690,w,2290,null,.84)
      line(u,z+2320,w)
      for(const r of [.31,.69])line(u+w*r,z+690,0,1630)
      rect(u-60,z+560,w+120,130,paint.steel,.65)
     }
    }
   }
   const count=Math.max(1,Math.round(span/4250)),pitch=span/count,h=base-1190
   for(let j=0;j<count;j++){
    const u=j*pitch+155,w=pitch-310,wide=Math.min(1620,w*.46)
    pane(u,115,w,h-115,paint.glass,.92,4)
    for(let i=1;i<4;i++)line(u+w*i/4,115,0,h-115)
    line(u,h-455,w)
    if(main||!front&&!j)door(f,u+(j%2?w-wide-80:80),wide,Math.min(h-180,2350))
    rect(u,h+100,w,870,colours[j%3],.92)
   }
   f.show()
   // The striped awnings over the shops stand out from the front.
   if(main)for(let j=0;j<count;j++){
    const {x,y,dx,dy}=f,u=j*pitch+155,w=pitch-310,at=(u,z,r=0)=>[x+dx*u+bx*r,y+dy*u+by*r-z*lift]
    const strip=(u,w,z,t,r,o)=>{const [a,b,c,d]=[at(u,z,r),at(u+w,z,r),at(u+w,t,o),at(u,t,o)];ctx.moveTo(...a);ctx.lineTo(...b);ctx.lineTo(...c);ctx.lineTo(...d);ctx.closePath()}
    ctx.beginPath();strip(u,w,h,h-205,0,565);fill(colours[j%3]);stroke(paint.inner,paint.I*.83)
    ctx.beginPath();strip(u,w,h-205,h-340,565,565);fill(paint.trim);stroke(paint.inner,paint.I*.8)
    const stripes=Math.max(3,Math.round(w/580))
    ctx.beginPath()
    for(let i=0;i<stripes;i++)strip(u+i*w/stripes,w/stripes*.44,h,h-205,0,565)
    fill(paint.plain)
   }
  }
  function prism({x,y,w,d,h:t,z},face=paint,plan=null,bare=false){
   const sx=ay>=0?1:-1,sy=by>=0?1:-1
   const x1=x+sx*w/2,x0=x-sx*w/2,y1=y+sy*d/2,y0=y-sy*d/2
   const A=px(x1,y0),B=px(x1,y1),C=px(x0,y1),D=px(x0,y0)
   const p=py(x1,y0,0),q=py(x1,y1,0),r=py(x0,y1,0),e=py(x0,y0,0),lo=z*lift,hi=t*lift
   trace(A,p-lo,B,q-lo,B,q-hi,A,p-hi);fill(face.sides[0])
   trace(C,r-lo,B,q-lo,B,q-hi,C,r-hi);fill(face.sides[1])
   floors(z,t,(u,v)=>{quad(A,p,B-A,q-p,0,1,u,v,lift);quad(C,r,B-C,q-r,0,1,u,v,lift)})
   trace(A,p-hi,D,e-hi,C,r-hi,B,q-hi);fill(face.top)
   if(plan){
    const show=type==='retail'?stores:homes
    for(const front of [false,true])if(Math.abs(front?ax:bx)>.02)show(elevation({x,y,w,d},front),plan,type==='piloti')
   }else if(paint.building&&face===paint){
    // Windows run from the left end of each wall on the screen.
    const wall=(u,v,m,n,span)=>u<m?openings(u,v,(m-u)/span,(n-v)/span,span,z,t,lift,paint,type,1,fine):openings(m,n,(u-m)/span,(v-n)/span,span,z,t,lift,paint,type,2,fine)
    wall(A,p,B,q,d);wall(C,r,B,q,w)
   }
   ctx.beginPath()
   ctx.moveTo(A,p-hi);ctx.lineTo(B,q-hi);ctx.lineTo(C,r-hi);ctx.moveTo(B,q-hi);ctx.lineTo(B,q-lo)
   stroke(paint.inner,paint.I*.78)
   if(large){
    lay([[x1,y0,z],[x1,y1,z],[x1,y1,t],[x1,y0,t]])
    lay([[x0,y1,z],[x1,y1,z],[x1,y1,t],[x0,y1,t]])
    if(!bare)level({x,y,w,d},t)
   }
   trace(A,p-lo,B,q-lo,C,r-lo,C,r-hi,D,e-hi,A,p-hi)
   stroke(paint.line,paint.O)
  }
  function lot(q){
   if(civic){prism(q,q.z||q.h<2600||Math.min(q.w,q.d)<2400?{sides:paint.sides,top:paint.top}:paint);return}
   const {x,y,w,d,h:t}=q,villa=type==='piloti',bottom=villa?2860:0,near=(m,n)=>(m.x-n.x)*ay+(m.y-n.y)*by
   const spec=fine&&['piloti','apartment','complex','retail'].includes(type)&&AtlasBuildings.spec({buildingType:type})
   const way=s.p.options?.frontage,gate=s.p.options?.gateWidthMm===3600?1800:1500
   // On level ground it is in the picture below, with the shadows on it.
   if(way&&s.shapes.length===1&&(!s.p.paved||s.p.on)){
    const depth=s.p.options.frontDepthMm??({alley:1200,parking:5400,drive:3000,garage:6000}[way]||0)
    const strip=(u,colour)=>{ctx.beginPath();ring([[x-u,y+d/2,0],[x+u,y+d/2,0],[x+u,y+d/2+depth,0],[x-u,y+d/2+depth,0]]);fill(colour);stroke(paint.inner,paint.I*.75)}
    strip(w/2,paint.court[0])
    if(['drive','garage'].includes(way))strip(gate,paint.court[1])
    level({x,y:y+(d+depth)/2,w,d:depth},0)
   }
   // The villa stands on columns over its parking, with the stairs among them.
   if(villa){
    ctx.beginPath();ring([[x-w/2,y-d/2,0],[x+w/2,y-d/2,0],[x+w/2,y+d/2,0],[x-w/2,y+d/2,0]]);fill(paint.floor);stroke(paint.inner,paint.I*.88)
    level(q,0)
    const {core,columns}=AtlasBuildings.pillars(q,s.p.options),posts=[{...core,stairs:true},...columns]
    for(const f of posts.sort(near)){
     prism({...f,h:bottom,z:0},f.stairs?{sides:paint.sides,top:paint.top}:{sides:paint.posts,top:paint.trim})
     if(!fine)continue
     for(const front of f.stairs?[true]:[true,false])if(front?by:ay){
      const e=elevation(f,front),width=Math.min(f.w*.74,1770)
      if(f.stairs)door(e,(f.w-width)/2,width,2250)
      else e.rect(0,450,440,250,paint.guard,.55)
      e.show()
     }
    }
   }
   prism({x,y,w,d,h:t,z:bottom},spec?{...paint,top:paint.trim}:paint,spec&&{...spec,floors:Math.round((t-spec.base)/spec.step)+1},!!spec)
   // The roof lies within a light rim, and so does the one of the stairs.
   const flat=({x,y,w,d},k,z)=>{
    ctx.beginPath();ring([[x-w/2+k,y-d/2+k,z],[x+w/2-k,y-d/2+k,z],[x+w/2-k,y+d/2-k,z],[x-w/2+k,y+d/2-k,z]])
    fill(paint.top);stroke(paint.inner,paint.I*.82)
   }
   if(spec){flat(q,202,t);level(q,t)}
   for(const f of AtlasBuildings.roofFeatures({x,y,w,d},type).sort(near)){
    const {x,y,w,d,vent}=f,top=t+f.h
    prism({x,y,w,d,h:top,z:t},{sides:vent?paint.units:paint.sides,top:vent?paint.steel:spec?paint.trim:paint.top},null,!!spec)
    if(!spec)continue
    if(vent)for(let i=0,n=w>=d*1.75?2:1;i<n;i++){
     ctx.beginPath();ring(Array.from({length:10},(_,k)=>[x+w*((i+.5)/n-.5)+d*.34*Math.cos(k*Math.PI/5),y+d*.34*Math.sin(k*Math.PI/5),top]))
     fill(paint.sign);stroke(paint.inner,paint.I*.7)
    }else flat(f,135,top)
    level(f,top)
    if(!vent){
     if(!by)continue
     const e=elevation(f,true)
     e.rect(w*.15,t+300,w*.7,f.h*.46,paint.glass,.82);e.show()
    }
   }
  }
  // Stairs and rails of a footbridge, as overpass.js draws them.
  function flight({art:{turn,y0,y1,u0,z0,count,h:t,profile},ox,oy}){
   const run=300,X=u=>turn*u-ox,rise=g*g*s.k/(2*h),seen=(x,y,z)=>x*ay+y*by+z*rise>1e-6
   const back=y0-oy,front=y1-oy,faces=[]
   const area=profile.reduce((n,[x,z],i)=>{const [u,w]=profile[(i+1)%profile.length];return n+x*w-u*z},0)
   const round=area<0?profile.slice().reverse():profile
   round.forEach(([x,z],i)=>{
    const [u,w]=round[(i+1)%round.length],a=w-z,b=x-u,n=Math.hypot(a,b)
    if(n>1&&b/n<=.5&&seen(a,0,b))faces.push([[[x-ox,back,z],[x-ox,front,z],[u-ox,front,w],[u-ox,back,w]],paint.sides[0]])
   })
   if(Math.abs(by)>1e-6)faces.push([round.map(([x,z])=>[x-ox,by>0?front:back,z]),paint.sides[1]])
   if(paint.O){ctx.beginPath();for(const [at] of faces)ring(at);stroke(paint.line,paint.O)}
   if(seen(turn*t,0,run)){
    const far=by>0?back:front,u1=u0+(count-1)*run,z1=z0-(count-1)*t,risers=turn*ay>0
    ctx.beginPath();ring([[X(u0),far,z0],[X(u1),far,z1],[X(u1),far,z1-t],[X(u0),far,z0-t]]);fill(paint.sides[1])
    // Steps smaller than a pixel or two are one slope of their colours.
    if(run*scale<1.5){ctx.beginPath();ring([[X(u0),back,z0],[X(u0),front,z0],[X(u1),front,z1],[X(u1),back,z1]]);fill(paint.tread)}
    else for(let i=1;i<=count;i++){
     const k=risers?i:count+1-i,x=X(u0+(k-1)*run),u=X(u0+k*run),z=z0-k*t
     if(risers){ctx.beginPath();ring([[x,back,z],[x,front,z],[x,front,z+t],[x,back,z+t]]);fill(paint.riser);stroke(paint.inner,paint.I*.55)}
     if(k<count){ctx.beginPath();ring([[x,back,z],[x,front,z],[u,front,z],[u,back,z]]);fill(paint.tread);stroke(paint.inner,paint.I*.55)}
    }
    lay([[X(u0),back,z0],[X(u0),front,z0],[X(u1),front,z1],[X(u1),back,z1]])
   }
   for(const [at,colour] of faces){ctx.beginPath();ring(at);fill(colour);lay(at);stroke(paint.inner,paint.I)}
  }
  function rail({art:{floor,hand,high=1100},ox,oy}){
   const at=floor.map(([x,y,z])=>[x-ox,y-oy,z]),up=k=>at.map(([x,y,z])=>[x,y,z+k]),alpha=ctx.globalAlpha
   const line=points=>points.forEach((q,i)=>i?ctx.lineTo(px(q[0],q[1]),py(...q)):ctx.moveTo(px(q[0],q[1]),py(...q)))
   ctx.beginPath();ring([...up(90),...up(high).reverse()]);ctx.globalAlpha=alpha*.45;fill(paint.glass);ctx.globalAlpha=alpha
   ctx.beginPath();line(up(90));if(hand)line(up(hand));stroke(paint.inner,paint.I*.8)
   ctx.beginPath()
   at.forEach((q,i)=>{
    const next=at[i+1],run=next&&Math.hypot(next[0]-q[0],next[1]-q[1]),post=q=>line([q,[q[0],q[1],q[2]+high]])
    if(!i||!next||run>600)post(q)
    for(let k=1,n=Math.ceil((run||0)/1600);k<n;k++)post(q.map((v,j)=>v+(next[j]-v)*k/n))
   })
   stroke(paint.inner,paint.I*1.2)
   ctx.beginPath();line(up(high));stroke(paint.line,Math.max(paint.O*1.5,40))
  }
  function rod({from,to,width}){
   const x=px(from[0],from[1]),y=py(...from),u=px(to[0],to[1]),v=py(...to),w=width*s.k*1.1
   ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v)
   stroke(paint.line,w+paint.O)
   if(w>60)stroke(paint.limb||paint.top,w)
  }
  // A round stage of a tower, narrower at the top, with one side in the shade.
  function tower({from,to,wide,tip}){
   const middle=from.map((v,i)=>(v+to[i])/2),spot='tower'+middle[2]
   if(state.dark&&!s.known.has(spot))s.known.set(spot,state.fall.dark(inScene(middle),id))
   const shady=s.known?.get(spot)
   const x=px(from[0],from[1]),lo=py(...from),hi=py(...to),a=iso*Math.SQRT1_2*s.k,b=g*Math.SQRT1_2/2*s.k
   for(const side of [1,-1]){
    ctx.beginPath()
    ctx.moveTo(x,hi)
    ctx.ellipse(x,lo,wide*a,wide*b,0,Math.PI/2,side>0?0:Math.PI,side>0)
    ctx.lineTo(x+side*tip*a,hi)
    ctx.closePath()
    fill(paint.sides[side>0?0:1])
    if(!state.dark)continue
    // One half of it looks away from the light, or all of it stands in the shade.
    const [a1,b1,c1,d1]=state.eye,right=Math.hypot(a1,c1)*Math.SQRT2,near=Math.hypot(b1,d1)*Math.SQRT2
    if(shady)tint()
    else if(state.fall.turned([side*a1/right+b1/near,side*c1/right+d1/near,0]))tint(.42)
   }
   const [u,v,low]=from,at=z=>wide+(tip-wide)*(z-low)/(to[2]-low)
   floors(low,to[2],(z,t)=>{
    ctx.moveTo(x-at(z)*a,py(u,v,z))
    ctx.ellipse(x,py(u,v,z),at(z)*a,at(z)*b,0,Math.PI,0,true)
    ctx.ellipse(x,py(u,v,t),at(t)*a,at(t)*b,0,0,Math.PI)
    ctx.closePath()
   })
   ctx.beginPath()
   ctx.ellipse(x,hi,tip*a,tip*b,0,0,tau)
   fill(paint.top)
   ctx.moveTo(x-wide*a,lo)
   ctx.ellipse(x,lo,wide*a,wide*b,0,Math.PI,0,true)
   stroke(paint.inner,paint.I)
   ctx.beginPath()
   ctx.moveTo(x-wide*a,lo);ctx.lineTo(x-tip*a,hi)
   ctx.moveTo(x+wide*a,lo);ctx.lineTo(x+tip*a,hi)
   stroke(paint.line,paint.O)
  }
  // An own building as extrude.js draws it: the strips behind its outline from far
  // to near, then the front, or from the other side the back.
  function own({front,back,sides,order,single}){
   const near=by<0?back:front,[a,b,c,d]=by<0?[9,6,3,0]:[0,3,6,9]
   const list=order(2*ay*h/(g*g*s.k)),seen=i=>list.includes((i+sides.length)%sides.length)
   function ring(at){
    for(let i=0;i<at.length;i+=3){
     const x=px(at[i],at[i+1]),y=py(at[i],at[i+1],at[i+2])
     i?ctx.lineTo(x,y):ctx.moveTo(x,y)
    }
    ctx.closePath()
   }
   function face({color,at,runs},line=0){
    ctx.beginPath();ring(at);fill(colour(color))
    for(const {color,parts,thin} of runs){
     ctx.beginPath()
     for(const part of parts)ring(part.at)
     fill(colour(color))
     // Where all is of one colour only the lines show the windows.
     const width=Math.min(line,thin*.15)
     if(single||width*scale>.2)stroke(paint.inner,width)
    }
    const points=[]
    for(let i=0;i<at.length;i+=3)points.push(at.slice(i,i+3))
    lay(points,points.length>4?()=>ring(at):null)
   }
   function lines(at,edges){
    for(const outer of [true,false]){
     ctx.beginPath()
     for(const [i,j,free] of edges)if(free===outer){
      ctx.moveTo(px(at[i],at[i+1]),py(at[i],at[i+1],at[i+2]))
      ctx.lineTo(px(at[j],at[j+1]),py(at[j],at[j+1],at[j+2]))
     }
     stroke(outer?paint.line:paint.inner,outer?paint.O:paint.I)
    }
   }
   for(const i of list){
    face(sides[i])
    lines(sides[i].at,[[c,d,true],[a,d,!seen(i-1)],[b,c,!seen(i+1)]])
   }
   if(Math.abs(by)>1e-6)face(near,paint.I*.55)
   lines(near.at,sides.map((_,i)=>[i*3,(i+1)%sides.length*3,!seen(i)]))
  }
  function crown(q){
   const x=px(q.x,q.y),y=py(q.x,q.y,q.z),rx=q.r*s.k*iso*Math.SQRT2,ry=Math.hypot(q.r*s.k*g*Math.SQRT1_2,q.h*s.k*h)
   ctx.beginPath()
   if(!q.leaves)ctx.ellipse(x,y,rx,ry,0,0,tau)
   else for(let i=0;i<40;i++){
    const k=1+.06*Math.sin(i*tau/8)+.04*Math.cos(i*tau*9/40)-(i%2)*.06,t=i*tau/40
    const u=x+k*rx*Math.cos(t),v=y+k*ry*Math.sin(t)
    i?ctx.lineTo(u,v):ctx.moveTo(u,v)
   }
   ctx.closePath()
   fill(paint.leaf);stroke(paint.line,paint.O)
  }
  // A raised lot: its walls with a joint about every metre, the kerb around its
  // top, and the light and the shadows there. These were worked out for the view
  // that the page shows, so they are carried over at their height.
  function block({ring,walls,h:t}){
   const hi=t*lift,seen=walls.map(({a,b,low})=>({x:px(...b),y:py(...b,low),u:px(...a),v:py(...a,low),up:hi-low*lift,face:[[...b,low],[...a,low],[...a,t],[...b,t]],n:Math.max(1,Math.round(Math.hypot(a[0]-b[0],a[1]-b[1])/1000))}))
    .filter(w=>w.u-w.x>.1).sort((p,q)=>p.y+p.v-q.y-q.v)
   for(const {x,y,u,v,up,n,face} of seen){
    trace(x,y,u,v,u,v-up,x,y-up);fill(paint.wall)
    ctx.beginPath()
    for(let i=0;i<n;i++){const X=x+(u-x)*i/n,Y=y+(v-y)*i/n;ctx.moveTo(X,Y);ctx.lineTo(X,Y-up)}
    stroke(paint.inner,paint.I*.68)
    lay(face)
    ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(u,v);stroke(paint.line,paint.O)
   }
   const top=ring.flatMap(([x,y])=>[px(x,y),py(x,y,t)])
   trace(...top);fill(paint.top)
   const rim=walls.map(({a,b})=>{
    const k=300/Math.max(1,Math.hypot(b[0]-a[0],b[1]-a[1])),inside=([x,y])=>[x-(b[1]-a[1])*k,y+(b[0]-a[0])*k]
    return [a,b,inside(b),inside(a)].map(([x,y])=>[px(x,y),py(x,y,t)])
   })
   for(const [from,to,end,start] of rim){
    trace(...from,...to,...end,...start);fill(paint.kerb)
    ctx.beginPath();ctx.moveTo(...start);ctx.lineTo(...end);stroke(paint.inner,paint.I*.84)
   }
   const {shadow,pools}=paint.cast,alpha=ctx.globalAlpha
   if(shadow||pools.length){
    const z=s.z+t,{view,g,h:rise}=state.drawn,at=([a,b,c,d],h)=>[a,b,c,d,0,-z*h]
    ctx.save()
    trace(...top);ctx.clip()
    ctx.transform(...carry(at(ground(view,g),rise),at([ax,ay,bx,by],h)))
    if(shadow){ctx.globalAlpha=alpha*shadow.alpha;ctx.fillStyle=shadow.fill;ctx.fill(shadow.path)}
    for(const {box,colour,alpha:k} of pools){ctx.globalAlpha=alpha*k;ctx.drawImage(glow(colour),...box)}
    ctx.restore()
   }
   ctx.beginPath()
   for(const [from,to] of rim){ctx.moveTo(...from);ctx.lineTo(...to)}
   stroke(paint.line,paint.O*.85)
  }
  // A house with the outline of the map, its walls from back to front.
  function house({ring,h:t}){
   const at=ring.map(([x,y])=>[px(x,y),py(x,y,0)]),n=ring.length,walls=[]
   for(let i=0;i<n;i++){
    const j=(i+1)%n,[x,y]=at[j],[u,v]=at[i]
    if(u-x>.1)walls.push({x,y,u,v,i,span:Math.hypot(ring[i][0]-ring[j][0],ring[i][1]-ring[j][1])})
   }
   walls.sort((p,q)=>p.y+p.v-q.y-q.v)
   const hi=t*lift
   for(const w of walls){
    const dx=(w.u-w.x)/w.span,dy=(w.v-w.y)/w.span
    trace(w.x,w.y,w.u,w.v,w.u,w.v-hi,w.x,w.y-hi)
    fill(paint.sides[dy>0?0:dy<-.25*g?1:2])
    if(paint.brick){bar(w.x,w.y,dx,dy,0,w.span,0,2785,lift);fill(paint.brick[+(dy<=0)]);trace(w.x,w.y,w.u,w.v,w.u,w.v-hi,w.x,w.y-hi)}
    stroke(paint.line,paint.O)
    openings(w.x,w.y,dx,dy,w.span,0,t,lift,paint,type==='villa'?'piloti':type,w.i,fine)
   }
   if(type==='house'&&gable(ring,at,hi,lift))return
   trace(...at.flatMap(([x,y])=>[x,y-hi]))
   fill(paint.top);stroke(paint.line,paint.O)
  }
  // Only four square corners carry a pitched roof, see mapart.js.
  function gable(ring,at,hi,lift){
   if(ring.length!==4)return false
   const side=i=>[ring[(i+1)%4][0]-ring[i][0],ring[(i+1)%4][1]-ring[i][1]],length=i=>Math.hypot(...side(i%4))
   for(let i=0;i<4;i++){
    const [a,b]=side(i),[c,d]=side((i+1)%4)
    if(length(i)<2500||Math.abs(length(i)-length(i+2))>length(i)*.15||Math.abs(a*c+b*d)>length(i)*length(i+1)*.2)return false
   }
   const r=length(0)<length(1)?0:1,rise=Math.min(1740,length(r)*.265)*lift
   const [a,b,c,d]=[0,1,2,3].map(i=>{const [x,y]=at[(i+r)%4];return [x,y-hi]})
   const u=[(a[0]+b[0])/2,(a[1]+b[1])/2-rise],v=[(c[0]+d[0])/2,(c[1]+d[1])/2-rise]
   for(const [i,[l,m]] of [[a,d],[b,c]].sort(([p],[q])=>p[1]-q[1]).entries()){
    trace(...l,...m,...v,...u);fill(paint.slate?paint.slate[i]:paint.top);stroke(paint.inner,paint.I)
   }
   const [l,m,peak]=u[1]>v[1]?[a,b,u]:[c,d,v]
   trace(...l,...m,...peak);fill(paint.gable||paint.sides[2]);stroke(paint.inner,paint.I)
   return true
  }
  const shapes=civic?AtlasCivic.order(s.shapes,ay,by):paint.building&&s.shapes.length>1?s.shapes.slice().sort((p,q)=>(p.x-q.x)*ay+(p.y-q.y)*by):s.shapes
  for(const [i,q] of shapes.entries()){
   paint=tone(q,i)
   if(q.kind==='rod')rod(q)
   else if(q.kind==='tower')tower(q)
   else if(q.kind==='crown')crown(q)
   else if(q.kind==='own')own(s.own)
   else if(q.kind==='house')house(q)
   else if(q.kind==='block')block(q)
   else if(q.kind==='flight')flight(q)
   else if(q.kind==='rail')rail(q)
   else if(paint.building)lot(q)
   else prism(q)
  }
 }
 function hide(){
  if(!state)return
  if(state.order)restore()
  state=null
  sheet.hidden=true
  sheet.width=sheet.height=0
  draw.removeAttribute('transform')
 }
 return {fits,build,reach,paint,box,show,hide,forget(){swatches.clear();facades.clear()},get shown(){return !!state}}
}
return {attach,ground,carry,collect,outline,facade}
})()
