// A straight street can be stored in several pieces, as every stroke over 86.4 m
// is. For the person who drew it, it is one street. The streets that form a
// corner, a T or a crossing with it belong together as well: when it is moved,
// their ends and the sidewalks along them follow, so that nothing comes apart.
(function(root){
'use strict'
const ROAD='road.straight',PAVING='sidewalk.paving',STEP=7200,LONGEST=12*STEP,SLAB=3000,EPS=10
// A gap or a stub shorter than this between two streets is a slip, not a plan.
const NEAR=2500
// A narrower rest than this joins the slab next to it, see setfit.js.
const CRUMB=600,WALK={min:1800,max:12000}
// How long a street can be made with its grips or its number.
const MOST=300000,LEAST=100
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n))
const axis=o=>o.rotation%180?1:0
const width=o=>o.options.roadWidthMm||STEP
const size=o=>o.options.lengthMm||STEP*(o.options.repeat||1)
const height=o=>o.position[2]||0
const street=o=>o.code===ROAD&&!o.options.mapAngleDeg
const walk=o=>o.code===PAVING&&!o.options.site&&!o.options.mapAngleDeg
const bounds=o=>root.AtlasConstraints.bounds(o)
const span=(a,b,i)=>Math.min(a[i+2],b[i+2])-Math.max(a[i],b[i])
const meets=(a,b)=>span(a,b,0)>EPS&&span(a,b,1)>EPS
const near=(a,b)=>Math.abs(a-b)<=EPS
// The box from lo to hi along axis u and from a to z across it.
const strip=(u,lo,hi,a,z)=>u?[a,lo,z,hi]:[lo,a,hi,z]

// The pieces of the street that `road` belongs to at this width, in order. This is
// what a width, a colour or a class is set for. See chain() for all of the street.
const stored=(objects,road)=>{
 const o=objects.find(o=>o.instanceId===road.instanceId)
 return o&&o.position.every((n,i)=>n===road.position[i])&&o.rotation===road.rotation&&size(o)===size(road)?o:road
}
function run(objects,road){
 if(!road||!street(road))return road?[road]:[]
 road=stored(objects,road)
 const u=axis(road),level=objects.filter(o=>street(o)&&near(height(o),height(road)))
 const {list}=root.AtlasConstraints.inLine(level,road)
 if(!list.length)return [road]
 const row=list.concat(road).map(o=>({o,b:bounds(o)})).sort((p,q)=>p.b[u]-q.b[u]),i=row.findIndex(r=>r.o===road)
 const joined=(p,q)=>near(p.b[u+2],q.b[u])
 let from=i,to=i
 while(from>0&&joined(row[from-1],row[from]))from--
 while(to<row.length-1&&joined(row[to],row[to+1]))to++
 return row.slice(from,to+1).map(r=>r.o)
}
// All of the street that `road` belongs to, in order. A part of it can have another
// width, which goes on in the same line or with one side set back. A street that
// joins where the width changes parts them.
function chain(objects,road){
 const line=run(objects,road)
 if(!road||!street(road))return line
 const u=axis(road),v=1-u,level=objects.filter(o=>street(o)&&near(height(o),height(road))).map(o=>({o,b:bounds(o)}))
 const within=(a,b)=>a[v]>=b[v]-EPS&&a[v+2]<=b[v+2]+EPS
 for(const i of [0,1])for(;;){
  const last=line.at(-i),b=bounds(last),x=b[i?u+2:u]
  const next=level.find(({o,b:c})=>axis(o)===u&&!line.includes(o)&&near(c[i?u:u+2],x)&&(within(b,c)||within(c,b)))
  if(!next||level.some(({o,b:c})=>axis(o)!==u&&c[u]<=x+EPS&&c[u+2]>=x-EPS&&Math.max(span(c,b,v),span(c,next.b,v))>=-EPS))break
  line.splice(i?line.length:0,0,...run(objects,next.o))
 }
 return line
}
// The parts of a street, each with its own width.
function parts(line){
 const v=1-axis(line[0]),list=[]
 for(const o of line){
  const last=list.at(-1)?.[0]
  if(last&&width(last)===width(o)&&near(last.position[v],o.position[v]))list.at(-1).push(o)
  else list.push([o])
 }
 return list
}
const ground=line=>{
 const u=axis(line[0]),b=bounds(line[0])
 return strip(u,...ends(line),b[1-u],b[3-u])
}
function ends(line){
 const u=axis(line[0]),list=line.map(bounds)
 return [Math.min(...list.map(b=>b[u])),Math.max(...list.map(b=>b[u+2]))]
}
function sized(o,lo,hi){
 const u=axis(o),{lengthMm:_,repeat:_r,...options}=o.options,position=[...o.position],mm=Math.round(hi-lo)
 position[u]=(lo+hi)/2
 if(mm%STEP||mm>LONGEST)options.lengthMm=mm
 else options.repeat=mm/STEP
 return {...o,position,options}
}
// The whole street as one piece in the name of `road`, for what is shown and
// measured. It can be longer than a piece that is stored.
const whole=(line,road=line[0])=>line.length<2?road:sized(road,...ends(line))
// The scene with every street in one piece, to line things up with.
function joined(objects){
 const streets=objects.filter(street),done=new Set()
 return objects.flatMap(o=>{
  if(!street(o))return [o]
  if(done.has(o))return []
  const line=run(streets,o)
  for(const q of line)done.add(q)
  return [whole(line,o)]
 })
}
// The pieces of a street with other ends. The seams stay where they are. A new
// one keeps clear of the mouths in `across`.
function cut(line,lo,hi,{fresh,across=[]}){
 const u=axis(line[0]),last=line.length-1
 let parts=line.map((o,i)=>{
  const b=bounds(o)
  return {o,from:b[u],to:b[u+2],lo:i?Math.max(b[u],lo):lo,hi:i<last?Math.min(b[u+2],hi):hi}
 }).filter(p=>p.hi-p.lo>EPS)
 // What is hardly left of a piece goes to the next one.
 for(const [i,next] of [[0,1],[parts.length-1,parts.length-2]])if(parts.length>1&&parts[i].hi-parts[i].lo<1000){
  const p=parts[i],q=parts[next],low=Math.min(p.lo,q.lo),high=Math.max(p.hi,q.hi)
  if(high-low<=LONGEST){
   q.lo=low;q.hi=high
   parts=parts.filter(r=>r!==p)
  }else if(next>i){p.hi=q.lo=low+STEP}
  else{p.lo=q.hi=high-STEP}
 }
 return parts.flatMap(p=>{
  if(p.hi-p.lo<=LONGEST)return [near(p.lo,p.from)&&near(p.hi,p.to)?p.o:sized(p.o,p.lo,p.hi)]
  // It grew at one end. Count from the other.
  const back=p.lo<p.from-EPS&&p.hi<=p.to+EPS,seams=[]
  let at=back?p.hi:p.lo
  const far=back?p.lo:p.hi,s=back?-1:1
  while(s*(far-at)>LONGEST){
   let step=Math.min(LONGEST,Math.floor(s*(far-at)/STEP-1)*STEP)
   for(let n=step;n>=LONGEST/2;n-=STEP)if(!across.some(([a,z])=>at+s*n>a-STEP&&at+s*n<z+STEP)){step=n;break}
   at+=s*step
   seams.push(at)
  }
  const marks=[p.lo,...seams.sort((a,b)=>a-b),p.hi]
  return marks.slice(1).map((hi,i)=>{
   const piece=sized(p.o,marks[i],hi)
   if(i===(back?marks.length-2:0))return piece
   const {intersections:_,...options}=piece.options
   return {...piece,instanceId:fresh(),options}
  })
 })
}
const across=(objects,line)=>{
 const u=axis(line[0]),box=strip(u,-Infinity,Infinity,line[0].position[1-u]-width(line[0])/2,line[0].position[1-u]+width(line[0])/2)
 return objects.filter(o=>street(o)&&axis(o)!==u&&near(height(o),height(line[0]))).map(bounds).filter(b=>span(b,box,1-u)>=-EPS).map(b=>[b[u],b[u+2]])
}
// The scene with this street in one piece, so that every rule sees one street.
function weld(objects,line,road){
 if(line.length<2)return {objects,road:line[0]}
 const one=whole(line,road),own=new Set(line)
 const next=objects.flatMap(o=>o===road?[one]:own.has(o)?[]:[o])
 root.AtlasMounts?.rebindRoads(next,line,[one])
 return {objects:next,road:one}
}
// And in pieces again. `one` is the street in `objects` as it is now. With `keep`
// its name stays with the piece that is nearest to where it was, for the selection.
function part(objects,line,one,{fresh,keep}){
 const [lo,hi]=ends([one]),u=axis(one),home=line.find(o=>o.instanceId===one.instanceId).position[u]
 let pieces=cut(line,lo,hi,{fresh,across:across(objects,line)})
 if(keep&&!pieces.some(o=>o.instanceId===one.instanceId)){
  const next=pieces.reduce((a,b)=>Math.abs(b.position[u]-home)<Math.abs(a.position[u]-home)?b:a)
  pieces=pieces.map(o=>o===next?{...o,instanceId:one.instanceId}:o)
 }
 const next=objects.flatMap(o=>o===one?pieces:[o])
 if(pieces.length>1||pieces[0].instanceId!==one.instanceId)root.AtlasMounts?.rebindRoads(next,[one],pieces)
 return {objects:next,pieces}
}
// Every street that got longer than a piece can be, in pieces.
function split(objects,fresh){
 let list=objects
 for(const o of objects)if(street(o)&&size(o)>LONGEST)list=part(list,[o],o,{fresh}).objects
 return list
}
const patch=(objects,changes)=>{
 const now=new Map(changes.map(o=>[o.instanceId,o]))
 return objects.map(o=>now.get(o.instanceId)||o)
}
// The street with its ends at lo and hi. What is fixed to it keeps its place on
// the ground, and small things make room as for a street that is drawn.
// `lay(objects,before,after,ids)` is the one of carry.js with the rules of the scene.
function stretch(objects,line,road,lo,hi,{fresh,lay,keep}){
 const widths=parts(line)
 if(widths.length>1)return reach(objects,widths,road,lo,hi,{fresh,lay,keep})
 const {objects:base,road:one}=weld(objects,line,road),next=sized(one,lo,hi)
 let held=base.slice()
 root.AtlasMounts?.rebindRoads(held,[one],[next])
 const off=base.filter((o,i)=>o.options.mount?.id===one.instanceId&&held[i]===o)
 if(off.length){
  const lost=new Set(off.map(o=>o.instanceId))
  held=held.filter(o=>!lost.has(o.instanceId)&&!lost.has(o.options.mount?.id))
 }
 const plan=lay(held,one,next,new Set([one.instanceId]))
 if(plan.message)return plan
 const laid=patch(plan.base||held,plan.changes),now=laid.find(o=>o.instanceId===one.instanceId)
 const {objects:done,pieces}=part(laid,line,now,{fresh,keep})
 return {objects:done,pieces,off,cleared:off.concat(plan.cleared||[]),sliced:plan.sliced||[],shifted:plan.shifted||[],
  slabs:plan.slabs||0,lost:off.concat(plan.lost||[]),edited:line.concat(pieces)}
}

// The same for a street of several widths. Only the parts at its ends get longer or
// shorter. One that lies beyond the new end goes, and hardly a metre of one is no part.
function reach(objects,widths,road,lo,hi,{fresh,lay,keep}){
 const u=axis(road),at=widths.map(ends),plan={off:[],cleared:[],sliced:[],shifted:[],lost:[],edited:[],pieces:[],slabs:0}
 let from=at.findIndex(([,z])=>z-lo>=1000),to=at.findLastIndex(([a])=>hi-a>=1000)
 if(from<0)from=at.length-1
 if(to<0)to=0
 if(from>to)from=to=at.reduce((best,[a,z],i)=>Math.min(z,hi)-Math.max(a,lo)>Math.min(at[best][1],hi)-Math.max(at[best][0],lo)?i:best,0)
 let list=objects
 const set=(line,a,z)=>{
  const now=line.map(o=>list.find(q=>q.instanceId===o.instanceId)),named=now.find(o=>o.instanceId===road.instanceId)
  const done=stretch(list,now,named||now[0],a,z,{fresh,lay,keep:keep&&!!named})
  if(done.message)return done
  list=done.objects
  for(const key of ['off','cleared','sliced','shifted','lost','edited'])plan[key].push(...done[key])
  plan.slabs+=done.slabs
  return done
 }
 const order=widths.map((_,i)=>i).sort((i,j)=>(i>=from&&i<=to)-(j>=from&&j<=to))
 for(const i of order){
  const stays=i>=from&&i<=to,[a,z]=at[i],now=!stays?i<from?[z-LEAST,z]:[a,a+LEAST]:[i===from?lo:a,i===to?hi:z]
  if(stays&&near(now[0],a)&&near(now[1],z)){plan.pieces.push(...widths[i]);continue}
  const done=set(widths[i],...now)
  if(done.message)return done
  if(stays){plan.pieces.push(...done.pieces);continue}
  const gone=new Set(done.pieces.map(o=>o.instanceId)),off=list.filter(o=>gone.has(o.options.mount?.id))
  for(const o of off)gone.add(o.instanceId)
  plan.off.push(...off)
  list=list.filter(o=>!gone.has(o.instanceId))
 }
 // The name that is selected goes to what is left.
 const id=road.instanceId
 if(keep&&!list.some(o=>o.instanceId===id)){
  const next=plan.pieces.reduce((a,b)=>Math.abs(b.position[u]-road.position[u])<Math.abs(a.position[u]-road.position[u])?b:a),old=next.instanceId
  list=list.map(o=>{
   const {mount,intersections}=o.options,options=mount?.id===old?{...o.options,mount:{...mount,id}}:
    intersections?.some(r=>r.roadId===old)?{...o.options,intersections:intersections.map(r=>r.roadId===old?{...r,roadId:id}:r)}:o.options
   return o.instanceId===old?{...o,options,instanceId:id}:options===o.options?o:{...o,options}
  })
  plan.edited.push(list.find(o=>o.instanceId===id))
 }
 return {...plan,objects:list}
}

// How far a sidewalk lies beside a street, or Infinity if it lies elsewhere.
function gap(b,deck,u){
 const v=1-u
 if(span(b,deck,u)<=EPS)return Infinity
 const d=Math.max(b[v]-deck[v+2],deck[v]-b[v+2])
 return d<-EPS?Infinity:Math.max(0,d)
}
// The sidewalks that lie along a street, row after row outwards from its kerbs.
function rows(cells,deck,u){
 const v=1-u,mid=(deck[v]+deck[v+2])/2,found=[]
 const list=cells.map(c=>({c,d:gap(c.b,deck,u),s:Math.sign((c.b[v]+c.b[v+2])/2-mid)})).filter(r=>r.d<Infinity).sort((p,q)=>p.d-q.d)
 for(const r of list){
  const inner=r.s>0?v:v+2,outer=r.s>0?v+2:v
  if(r.d<=EPS||found.some(q=>q.s===r.s&&near(q.c.b[outer],r.c.b[inner])&&span(q.c.b,r.c.b,u)>EPS))found.push(r)
 }
 return found.map(r=>r.c)
}
// One after the other in the same strip along axis u.
const follows=(a,b,u)=>near(a.b[1-u],b.b[1-u])&&near(a.b[3-u],b.b[3-u])&&(near(a.b[u+2],b.b[u])||near(b.b[u+2],a.b[u]))
// What a street is joined to. `lines` are the streets across it: `side` tells to
// which side one goes that ends here, 0 if it runs through or if this one ends at
// it. `held` are the streets that this one ends at, one for either end. `strips`
// are the sidewalks along them that end at this street, `banks` those along this
// one that end at them. `goes` and `stays` are the ids of the sidewalks along this
// one and along the others. Null without any.
function read(objects,road){
 if(!road||!street(road))return null
 road=stored(objects,road)
 const line=chain(objects,road),u=axis(road),v=1-u,[lo,hi]=ends(line)
 const decks=parts(line).map(ground),level=o=>near(height(o),height(road))
 const on=b=>decks.filter(d=>span(b,d,0)>=-EPS&&span(b,d,1)>=-EPS).sort((p,q)=>span(b,q,u)-span(b,p,u))[0]
 const others=objects.filter(o=>street(o)&&level(o)&&axis(o)!==u&&on(bounds(o)))
 const lines=[],held=[null,null]
 for(const o of others){
  if(lines.some(l=>l.line.includes(o)))continue
  const row=run(objects,o),[a,z]=ends(row),b=strip(v,a,z,bounds(o)[u],bounds(o)[u+2]),deck=on(bounds(o))
  // Two corners that only touch are no junction.
  if(!(lo<=b[u]+EPS&&hi>=b[u+2]-EPS||a<=deck[v]+EPS&&z>=deck[v+2]-EPS))continue
  const [low,high]=[a,z].map(n=>n>=deck[v]-EPS&&n<=deck[v+2]+EPS)
  if(low&&high)continue
  const at={line:row,b,deck,side:low?1:high?-1:0}
  lines.push(at)
  if(lo>=b[u]-EPS&&lo<=b[u+2]+EPS&&hi>b[u+2]+EPS)held[0]=at
  if(hi>=b[u]-EPS&&hi<=b[u+2]+EPS&&lo<b[u]-EPS)held[1]=at
 }
 if(!lines.length)return null
 const found={road,line,u,v,lo,hi,decks,lines,held,range:[-Infinity,Infinity],walls:[null,null],strips:[],banks:[],goes:new Set(),stays:new Set()}
 sidewalks(objects,found,level)
 room(objects,found,level)
 return found
}
// Sidewalks belong to the street that they lie nearest to. One in the corner of
// both goes with this street if its strip goes on there. If the strip goes on along
// the other one, also across this street, it stays.
function sidewalks(objects,{decks,u,v,lo,hi,lines,held,strips,banks,goes,stays},level){
 const cells=objects.filter(o=>walk(o)&&level(o)).map(o=>({o,b:bounds(o)}))
 if(!cells.length)return
 const theirs=lines.map(()=>[]),mine=[],corner=[],away=b=>Math.min(...decks.map(d=>gap(b,d,u)))
 for(const c of cells){
  const d=away(c.b),e=lines.map(l=>gap(c.b,l.b,v)),i=e.indexOf(Math.min(...e))
  if(d===Infinity&&e[i]===Infinity)continue
  if(e[i]<d-EPS)theirs[i].push(c)
  else if(d<e[i]-EPS)mine.push(c)
  else corner.push({c,i})
 }
 for(const {c,i} of corner)(mine.some(m=>follows(m,c,u))||!theirs[i].some(t=>near(t.b[u],c.b[u])&&near(t.b[u+2],c.b[u+2]))?mine:theirs[i]).push(c)
 const own=[...new Set(decks.flatMap(d=>rows(mine,d,u)))]
 // Round the outside of a corner there are some that lie beside neither.
 const beyond=c=>away(c.b)===Infinity&&lines.every(l=>gap(c.b,l.b,v)===Infinity)&&
  theirs.some(list=>list.some(t=>near(t.b[u],c.b[u])&&near(t.b[u+2],c.b[u+2])))
 for(const m of own)for(const c of cells)if(!own.includes(c)&&follows(m,c,u)&&beyond(c))own.push(c)
 for(const c of own)goes.add(c.o.instanceId)
 const kept=[]
 for(const [i,l] of lines.entries()){
  const along=rows(theirs[i],l.b,v)
  // A strip can go on beyond the end of its street.
  for(let n=0;n<along.length;n++)for(const c of cells)if(!along.includes(c)&&!own.includes(c)&&away(c.b)===Infinity&&follows(along[n],c,v))along.push(c)
  for(const c of along)stays.add(c.o.instanceId)
  kept.push(along)
  for(const list of beside(along,u)){
   const [a,z]=[list[0].b[u],list[0].b[u+2]]
   if(l.side||Math.min(hi,z)-Math.max(lo,a)>EPS)strips.push(parted(l,list,v,l.side,own.filter(c=>Math.min(c.b[u+2],z)-Math.max(c.b[u],a)>EPS).map(c=>c.b),l.deck))
  }
 }
 // And how the sidewalks along this street are parted by the ones across.
 for(const list of beside(own,v))for(const [i,l] of lines.entries()){
  const [a,z]=[list[0].b[v],list[0].b[v+2]],side=held[0]===l?1:held[1]===l?-1:0
  // Round the outside of a corner it ends where the sidewalk of the other one does.
  const least=Math.min(l.b[v+2],z)-Math.max(l.b[v],a)>EPS?EPS:-2*EPS
  if(side||least>0)banks.push(parted(l,list,u,side,kept[i].filter(c=>Math.min(c.b[v+2],z)-Math.max(c.b[v],a)>least).map(c=>c.b),l.b))
 }
 for(const list of [strips,banks])for(let n=list.length-1;n>=0;n--)if(!list[n])list.splice(n,1)
}
// Cells by the strip they lie in, each strip in order. `i` is the axis across them.
function beside(cells,i){
 const strips=new Map()
 for(const c of cells){
  const key=[c.b[i],c.b[i+2]].map(Math.round).join('/')
  if(!strips.has(key))strips.set(key,[])
  strips.get(key).push(c)
 }
 return [...strips.values()].map(list=>list.sort((p,q)=>p.b[1-i]-q.b[1-i]))
}
// Where a strip along axis w ends at the street `at`, or how it is parted by it.
// The sidewalks of that street in `boxes` belong to the gap. Under a street that was
// drawn across it later the strip goes on, and is seen up to the kerb.
function parted(at,list,w,side,boxes,deck){
 const zone=[Math.min(deck[w],...boxes.map(b=>b[w])),Math.max(deck[w+2],...boxes.map(b=>b[w+2]))]
 const close=n=>n>=zone[0]-NEAR&&n<=zone[1]+NEAR,first=list[0],last=list.at(-1)
 const [under,beyond]=zone.map(n=>!side&&list.find(c=>c.b[w]<n-EPS&&c.b[w+2]>n+EPS))
 const below=side>0?null:side?close(last.b[w+2])&&last:under||list.filter(c=>c.b[w+2]<=zone[0]+EPS&&close(c.b[w+2])).at(-1)
 const above=side<0?null:side?close(first.b[w])&&first:beyond||list.find(c=>c.b[w]>=zone[1]-EPS&&close(c.b[w]))
 if(!below&&!above)return null
 return {at,side,w,low:below&&!under?below.b[w+2]:zone[0],high:above&&!beyond?above.b[w]:zone[1],below:below?.o.instanceId,above:above?.o.instanceId,
  ids:list.map(c=>c.o.instanceId),a:list[0].b[1-w],z:list[0].b[3-w]}
}
// How far the street can go to either side, and what is in the way there, if it is
// not the length of the others. A street that ends at this one is never used up,
// and none is pulled through a building or a junction set.
function room(objects,{u,v,line,lines,range,walls},level){
 const rules=root.AtlasConstraints,stop=(s,mm,wall=null)=>{
  const i=s>0?1:0
  if(mm>=s*range[i])return
  range[i]=s*Math.max(0,mm)
  walls[i]=wall
 }
 const streets=objects.filter(o=>street(o)&&level(o)).map(o=>({o,b:bounds(o)}))
 const solid=objects.filter(o=>rules.isBuilding(o)||o.code.startsWith('road.intersection.')&&level(o)).map(o=>({o,b:bounds(o)}))
 const along=streets.filter(({o})=>axis(o)===u&&!line.includes(o))
 for(const {line:row,b,deck,side} of lines){
  const edge=s=>s>0?deck[v+2]:deck[v]
  if(side){
   // Up to the end of the arm, or to the next street that hangs on it.
   const kerb=edge(side),face=c=>side*((side>0?c[v]:c[v+2])-kerb)
   const stops=along.filter(({b:c})=>span(c,b,u)>=-EPS&&face(c)>EPS).map(({b:c})=>face(c))
   const left=Math.max(0,Math.min(side*((side>0?b[v+2]:b[v])-kerb),...stops))
   stop(side,left-Math.min(NEAR,left))
  }
  for(const s of side?[-side]:[-1,1]){
   // It only gets longer where this street goes past its end. One in the same
   // line takes over there, one beside it is in the way.
   const end=s>0?b[v+2]:b[v],from=s*Math.max(s*end,s*edge(s))
   const goes=chain(objects,row[0]),beside=streets.filter(({o,b:c})=>axis(o)===v&&!row.includes(o)&&!(near(c[u],b[u])&&near(c[u+2],b[u+2])))
   for(const {o,b:c} of solid.concat(beside)){
    const face=s>0?c[v]:c[v+2]
    if(span(c,b,u)>EPS&&s*(face-from)>=-EPS)stop(s,s*(face-edge(s)),goes.includes(o)?'width':o)
   }
  }
 }
}
// Where the street goes for a hand that moves it by [x,y]. A street that ends at
// others keeps to them: it only goes across, and a slip of the hand along it
// counts for nothing. With `free` only what cannot be done is held back. `stop`
// tells why it does not go as far as the hand, `wall` what is in the way. The others
// are followed up to where they get another width.
function hold({u,v,lo,hi,held,range,walls},by,{free=false}={}){
 const to=[...by],e=by[u],d=clamp(by[v],...range)
 let stop='',wall=null
 if(d!==by[v]){
  to[v]=d
  wall=walls[d>by[v]?0:1]
  stop='end'
  if(wall==='width'){stop=wall;wall=null}
 }
 if(held[0]&&held[1]){
  if(e&&(free||Math.abs(e)>=NEAR&&Math.abs(e)>Math.abs(by[v])))stop=stop||'along'
  to[u]=0
 }else if(!free&&(held[0]||held[1])){
  if(Math.abs(e)<=Math.abs(by[v])/2)to[u]=0
  else{
   const i=held[0]?0:1,c=held[i].b,at=(i?hi:lo)+e,[a,z]=[c[u],c[u+2]]
   // Neither a slit nor a stub stays at the corner.
   const kerb=at<a?a:at>z?z:at
   if(Math.abs(kerb-at)<NEAR)to[u]=e+kerb-at
  }
 }
 return {by:to,stop,wall}
}
// Whether the street may come to lie there without tearing itself off.
const fits=({u,v,held,range},by)=>by[v]>=range[0]-1&&by[v]<=range[1]+1&&!(held[0]&&held[1]&&Math.abs(by[u])>1)

const minus=(list,b)=>list.flatMap(([lo,hi])=>b[1]<=lo+EPS||b[0]>=hi-EPS?[[lo,hi]]:[[lo,b[0]],[b[1],hi]].filter(([a,z])=>z-a>EPS))
// The slabs of a strip from `from` to `to`, whichever way that goes.
function slabs(from,to){
 const s=Math.sign(to-from),mm=Math.floor(Math.abs(to-from)+.01),rest=mm%SLAB,sizes=Array(Math.floor(mm/SLAB)).fill(SLAB)
 if(rest&&rest<CRUMB&&sizes.length)sizes[sizes.length-1]+=rest
 else if(rest)sizes.push(rest)
 let at=from
 return sizes.map(n=>{
  const box=[Math.min(at,at+s*n),Math.max(at,at+s*n)]
  at+=s*n
  return box
 })
}
// Sidewalks keep their distance from a street that comes to lie `d` further along
// them: they go on where it was and end where it is now. `by` is how far the
// strips themselves have been moved.
function relay(objects,strips,d,{fresh,by=[0,0]}){
 const rules=root.AtlasConstraints,edited=[],rows=strips.map(s=>new Set(s.ids))
 let list=objects
 const swap=(o,parts)=>{
  for(const row of rows)if(row.has(o.instanceId))for(const q of parts)row.add(q.instanceId)
  const next=list.flatMap(q=>q===o?parts:[q]),seam=root.AtlasMounts?.splitSupport(next,o,parts)
  edited.push(o,...parts)
  list=seam?next.filter(q=>q.instanceId!==seam.blockerId):next
 }
 for(const [i,{side,w,low,high,below,above,...s}] of strips.entries()){
  const x=1-w,a=s.a+by[x],z=s.z+by[x],hole=[low+by[w],high+by[w]],row=rows[i]
  if(z-a<WALK.min||z-a>WALK.max)continue
  const host=list.find(o=>o.instanceId===(d>0?below:above))
  if(host){
   const from=d>0?hole[0]:hole[1],to=d>0?Math.min(from+d,above?hole[1]:Infinity):Math.max(from+d,below?hole[0]:-Infinity)
   const box=strip(w,Math.min(from,to),Math.max(from,to),a,z)
   const wall=o=>walk(o)||street(o)&&axis(o)!==w||rules.isBuilding(o)||o.code.startsWith('road.intersection.')||o.code==='water.stream'
   const open=list.filter(wall).map(bounds).filter(b=>meets(b,box)).reduce((rest,b)=>minus(rest,[b[w],b[w+2]]),[[box[w],box[w+2]]])
   const lay=(lo,hi,id)=>{
    const {lengthMm:_,repeat:_r,walkWidthMm:_w,...options}=host.options,position=[0,0,height(host)]
    position[w]=(lo+hi)/2
    position[x]=(a+z)/2
    if(hi-lo!==SLAB)options.lengthMm=hi-lo
    if(Math.round(z-a)!==SLAB)options.walkWidthMm=Math.round(z-a)
    const square=hi-lo===SLAB&&!options.walkWidthMm
    return {...host,instanceId:id,position,options,rotation:square||axis(host)===w?host.rotation:(host.rotation+90)%360}
   }
   const b=bounds(host),long=Math.round(b[w+2]-b[w])
   for(const [lo,hi] of open){
    // An odd slab at the end is laid anew together with what is added, and one more
    // where that leaves a crumb.
    const next=near(d>0?lo:hi,from)
    let tail=next?long%SLAB:0
    if(next&&tail+hi-lo<CRUMB)tail=Math.min(long,tail+SLAB)
    const gone=tail>=long-EPS
    const sizes=d>0?slabs(lo-tail,hi):slabs(hi+tail,lo),more=sizes.map(([p,q],n)=>lay(p,q,gone&&!n?host.instanceId:fresh()))
    if(sizes.length)swap(list.find(o=>o.instanceId===host.instanceId),(gone?[]:tail?[slab(host,d>0?b[w]:b[w]+tail,d>0?b[w+2]-tail:b[w+2],w)]:[host]).concat(more))
    if(tail)break
   }
  }
  // What lies behind the end of a street that ends here goes as well.
  const cover=strip(w,side>0?-Infinity:hole[0]+d,side<0?Infinity:hole[1]+d,a,z)
  for(const o of list.filter(o=>row.has(o.instanceId)&&meets(bounds(o),cover))){
   const b=bounds(o),parts=root.AtlasSetFit.trim(o,[b.map((n,i)=>i<2?Math.max(n,cover[i]):Math.min(n,cover[i]))],fresh)
   swap(o,parts)
   // A crumb becomes part of the slab next to it.
   for(const part of parts){
    const p=bounds(part),next=p[w+2]-p[w]<CRUMB&&list.find(q=>q!==part&&row.has(q.instanceId)&&follows({b:bounds(q)},{b:p},w))
    const q=next&&bounds(next)
    if(!q||q[w+2]-q[w]>2*SLAB)continue
    swap(part,[])
    swap(next,[slab(next,Math.min(p[w],q[w]),Math.max(p[w+2],q[w+2]),w)])
   }
  }
 }
 return {objects:list,edited}
}
// A strip of sidewalk with other ends along axis u.
function slab(o,lo,hi,u){
 const {lengthMm:_,repeat:_r,...options}=o.options,position=[...o.position],mm=Math.round(hi-lo)
 position[u]=(lo+hi)/2
 if(axis(o)!==u)return {...o,position,options:{...o.options,walkWidthMm:mm}}
 if(mm%SLAB)options.lengthMm=mm
 else options.repeat=mm/SLAB
 return {...o,position,options}
}
// The streets that it is still joined to there. One that it was taken away from
// stays as it is.
const still=({u,lo,hi,lines},by)=>new Set(lines.filter(({b})=>lo+by[u]<=b[u+2]+EPS&&hi+by[u]>=b[u]-EPS))
// Put in one line with a street that comes from the other side of the one both end
// at, a street ends at the kerb there, as one that is drawn does. The rest was under
// the street across. Between two streets that can be so at both ends. Answers the
// scene and the street with those ends, before and after the move, or null if
// nothing lies on each other.
function meet(objects,before,after){
 if(!street(before)||before.rotation!==after.rotation)return null
 const line=run(objects,before),u=axis(before),v=1-u,by=[0,1].map(i=>after.position[i]-before.position[i]),[lo,hi]=ends(line)
 const mid=after.position[v],own=strip(u,lo+by[u],hi+by[u],mid-width(after)/2,mid+width(after)/2)
 const others=objects.filter(o=>street(o)&&!line.includes(o)&&near(height(o),height(before))).map(o=>({o,b:bounds(o)}))
 const mates=others.filter(({o,b})=>axis(o)===u&&meets(b,own))
 if(!mates.length||mates.some(({o})=>!near(o.position[v],mid)))return null
 const to=[own[u],own[u+2]]
 for(const {b} of mates){
  const deck=others.find(({o,b:c})=>axis(o)!==u&&span(c,b,v)>EPS&&Math.min(own[u+2],b[u+2])<=c[u+2]+NEAR&&Math.max(own[u],b[u])>=c[u]-NEAR)?.b
  if(!deck)return null
  if(own[u]+own[u+2]>deck[u]+deck[u+2])to[0]=Math.max(to[0],deck[u+2],b[u+2])
  else to[1]=Math.min(to[1],deck[u],b[u])
 }
 const cuts=new Map()
 for(const old of new Set([line[0],line.at(-1)])){
  const b=bounds(old),part=[old===line[0]?to[0]-by[u]:b[u],old===line.at(-1)?to[1]-by[u]:b[u+2]]
  if(part[1]-part[0]<1000)return null
  cuts.set(old.instanceId,sized(old,...part))
 }
 const list=objects.map(o=>cuts.get(o.instanceId)||o),bound=list.slice()
 root.AtlasMounts?.rebindRoads(bound,line.filter(o=>cuts.has(o.instanceId)),[...cuts.values()])
 if(list.some((o,i)=>cuts.has(o.options.mount?.id)&&bound[i]===o))return null
 const cut=cuts.get(before.instanceId),c=cut&&bounds(cut)
 return {objects:bound,before:cut||before,after:cut?sized(after,c[u]+by[u],c[u+2]+by[u]):after}
}
// The scene around a street that is moved by [x,y], before it arrives itself:
// the streets across it end where it will be. `ids` is what travels with it.
// Null if nothing has to follow, a message if something cannot.
function follow(objects,tied,by,ids,{fresh,lay}){
 const {u,v}=tied,d=by[v]
 if(!fits(tied,by))return {message:'이어진 차도가 끊어져요. 조금 덜 옮겨 보세요.'}
 const moved=still(tied,by)
 if(!d||!moved.size)return null
 const own=objects.filter(o=>ids.has(o.instanceId)),plan={cleared:[],sliced:[],shifted:[],lost:[],edited:[],slabs:0,streets:0}
 let list=objects.filter(o=>!ids.has(o.instanceId))
 const s=Math.sign(d)
 for(const {line,b,deck,side} of moved){
  const end=[b[v],b[v+2]],kerb=d+(s>0?deck[v+2]:deck[v])
  if(side)end[side>0?0:1]+=d
  else if(s>0)end[1]=Math.max(end[1],kerb)
  else end[0]=Math.min(end[0],kerb)
  // It does not run into the next one in the same line.
  if(!side||side===-s)for(const o of list)if(street(o)&&axis(o)===v&&!line.includes(o)&&near(height(o),height(tied.road))){
   const c=bounds(o)
   if(!near(c[u],b[u])||!near(c[u+2],b[u+2]))continue
   if(s>0&&c[v]>=b[v+2]-EPS)end[1]=Math.min(end[1],Math.max(b[v+2],c[v]))
   if(s<0&&c[v+2]<=b[v]+EPS)end[0]=Math.max(end[0],Math.min(b[v],c[v+2]))
  }
  if(near(end[0],b[v])&&near(end[1],b[v+2]))continue
  const old=line.map(o=>list.find(q=>q.instanceId===o.instanceId)),low=side>0||!side&&s<0
  const done=stretch(list,old,low?old[0]:old.at(-1),...end,{fresh,lay})
  if(done.message)return done
  list=done.objects
  for(const key of ['cleared','sliced','shifted','lost','edited'])plan[key].push(...done[key])
  plan.slabs+=done.slabs
  plan.streets++
 }
 const laid=relay(list,tied.strips.filter(s=>moved.has(s.at)),d,{fresh})
 list=laid.objects
 plan.edited.push(...laid.edited)
 // Everything keeps its place in the list.
 const rank=new Map(objects.map((o,i)=>[o.instanceId,i])),order=new Map()
 let last=-1
 for(const o of list){
  const i=rank.get(o.instanceId)
  if(i!==undefined)last=i
  order.set(o,i??last+.5)
 }
 for(const o of own)order.set(o,rank.get(o.instanceId))
 return {...plan,objects:list.concat(own).sort((p,q)=>order.get(p)-order.get(q))}
}
// A move of the street together with what follows it, as one plan.
function carry(objects,tied,before,after,ids,{fresh,lay}){
 const by=[0,1].map(i=>after.position[i]-before.position[i])
 const way=tied&&after.rotation===before.rotation?follow(objects,tied,by,ids,{fresh,lay}):null
 if(way?.message)return way
 let plan=lay(way?.objects||objects,before,after,ids)
 if(plan.message)return plan
 // Moved along itself, its own sidewalks still end at the streets across.
 const e=tied&&after.rotation===before.rotation?by[tied.u]:0,moved=e&&still(tied,by),banks=e?tied.banks.filter(s=>moved.has(s.at)):[]
 if(banks.length){
  const had=new Set(plan.changes.map(o=>o.instanceId)),laid=relay(patch(plan.base||way?.objects||objects,plan.changes),banks,-e,{fresh,by})
  if(laid.edited.length)plan={...plan,base:laid.objects,changes:laid.objects.filter(o=>had.has(o.instanceId)),tied:laid.edited}
 }
 if(!way)return plan
 const both=key=>way[key].concat(plan[key]||[]),shifted=new Map()
 // What stepped aside twice went from its first place to its last, if it still stands.
 for(const [from,to] of both('shifted'))shifted.set(to.instanceId,[shifted.get(to.instanceId)?.[0]||from,to])
 for(const o of plan.cleared||[])shifted.delete(o.instanceId)
 return {...plan,base:plan.base||way.objects,cleared:both('cleared'),sliced:both('sliced'),shifted:[...shifted.values()],lost:both('lost'),
  slabs:way.slabs+(plan.slabs||0),tied:way.edited.concat(plan.tied||[]),streets:way.streets}
}
root.AtlasStreetRuns={MOST,run,chain,parts,ground,ends,whole,joined,weld,split,stretch,read,hold,fits,meet,follow,carry}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasStreetRuns
})(globalThis)
