// A junction or a roundabout is one set, but it belongs to the streets around it.
// `snap` finds the spot nearest to the hand where the arms carry on the streets
// that are already there. `plan` then makes room: the covered part of a street or
// a sidewalk goes and the rest stays joined. Neither changes the scene it is given.
(function(root){
'use strict'
const ROAD='road.straight',PAVING='sidewalk.paving',FOUR='road.intersection.four_way',CROSS='crossing.assembly'
const STEP=7200,LONGEST=12*STEP,SLAB=3000,GRID=100,EPS=1
// One record holds up to twelve slabs. A narrower rest than this joins the
// slab next to it.
const ROW=12*SLAB,CRUMB=600
// A gap or a stub shorter than this between two streets is a slip, not a plan.
const NEAR=2500
// A street that runs on where the set has no arm is the last resort. Next comes
// a set beside the street that was pointed at.
const DEAD=20000,ASIDE=10000
// How far a free arm of a junction laid as streets reaches from the middle.
const FULL=21000
const WIDTHS=[6000,7200,8400,9600,13200,19200],WALK={min:1800,max:12000}
const is=code=>!!code?.startsWith('road.intersection.')
const walk=o=>o.code===PAVING&&!o.options?.site
const axis=o=>o.rotation%180?1:0
const width=o=>o.options?.roadWidthMm||STEP
const height=o=>o.position[2]||0
const span=(a,b,i)=>Math.min(a[i+2],b[i+2])-Math.max(a[i],b[i])
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n))
const meets=(a,b,slack=EPS)=>span(a,b,0)>slack&&span(a,b,1)>slack
const shared=(a,b)=>a.reduce((sum,p)=>sum+b.reduce((n,q)=>n+Math.max(0,span(p,q,0))*Math.max(0,span(p,q,1)),0),0)
const inside=(b,[x,y])=>x>=b[0]&&x<=b[2]&&y>=b[1]&&y<=b[3]
const strip=(u,lo,hi,n,half)=>u?[n-half,lo,n+half,hi]:[lo,n-half,hi,n+half]

// Arms point along plan axis `u` with sign `s`. Their centre lines may lie `off`
// to the side of the middle, as in the irregular crossing.
function shape(o){
 if(root.AtlasRoundabout?.is(o))return root.AtlasRoundabout.shape(o)
 const {code,rotation=0}=o,{rot}=root.Recipes
 const half=(code===FOUR?width(o):STEP)/2,end=code===FOUR?half+15000:STEP*1.5
 const arms=(code.endsWith('three_way')?[0,1,2]:[0,1,2,3]).map(i=>{
  const [dx,dy]=rot([1,0],i*90+rotation)
  const [ox,oy]=rot([code.endsWith('irregular')&&i%2?2400*(2-i):0,0],rotation)
  return dx?{u:0,s:dx,off:oy}:{u:1,s:dy,off:ox}
 })
 return {half,end,arms}
}
// The ground a set takes up. The corners of a full crossing are sidewalk, so it
// covers its whole square. A roundabout knows its own shape. The other sets are
// only the asphalt of their arms.
function boxes(o,form=shape(o)){
 if(root.AtlasRoundabout?.is(o))return root.AtlasRoundabout.boxes(o,form)
 const p=o.position,{half,end,arms}=form
 if(o.code===FOUR)return [[p[0]-end,p[1]-end,p[0]+end,p[1]+end]]
 return arms.map(({u,s,off})=>strip(u,s>0?p[u]:p[u]-end,s>0?p[u]+end:p[u],p[1-u]+off,half))
}
// The arms as streets for the street brush, which then lines up with them and
// ends where they end. Their own ink keeps them apart from every real street.
function streets(objects){
 return objects.filter(o=>is(o.code)).flatMap(o=>{
  const {end,arms,half:most}=shape(o),p=o.position,lines=new Map()
  for(const {u,s,off,half=most} of arms){
   const line=lines.get(u+'/'+off)||{u,off,lo:0,hi:0,half}
   line.half=Math.max(line.half,half)
   if(s>0)line.hi=end
   else line.lo=-end
   lines.set(u+'/'+off,line)
  }
  return [...lines.values()].map(({u,off,lo,hi,half},i)=>{
   const position=[...p]
   position[u]+=(lo+hi)/2
   position[1-u]+=off
   return {instanceId:o.instanceId+'/arm/'+i,code:ROAD,rotation:u*90,position,ink:{set:o.instanceId,i},options:{lengthMm:hi-lo,roadWidthMm:half*2}}
  })
 })
}
// Only what a stroke adds outside the arms becomes a street.
function outside({roads,remove},arms,first){
 if(!arms.length)return {roads,remove}
 const own=new Set(arms.map(a=>a.instanceId))
 return {remove:remove.filter(id=>!own.has(id)),roads:roads.flatMap(r=>{
  if(!r.ink?.set)return [r]
  const arm=row(arms.find(a=>a.ink.set===r.ink.set&&a.ink.i===r.ink.i)),run=row(r)
  return [[run.lo,Math.min(run.hi,arm.lo)],[Math.max(run.lo,arm.hi),run.hi]].filter(([a,b])=>b-a>=GRID)
   .map(part=>{const {ink:_,...rest}=r;return piece({...rest,...(first.ink?{ink:first.ink}:{}),options:{...first.options}},run.u,part,'')})
 })}
}
// The part of a set that a street runs into.
const under=(o,box)=>boxes(o).sort((a,b)=>shared([b],[box])-shared([a],[box]))[0]
function row(o){
 const u=axis(o),d=(o.options.lengthMm||STEP*(o.options.repeat||1))/2
 return {o,u,n:o.position[1-u],lo:o.position[u]-d,hi:o.position[u]+d,half:width(o)/2}
}
const deck=(r,lo=r.lo,hi=r.hi)=>strip(r.u,lo,hi,r.n,r.half)
function look(o){
 const {lengthMm:_,repeat:_r,intersections:_i,...options}=o.options
 return JSON.stringify([o.rotation,options,o.ink||null])
}
// Between two other sets no street is stored that could run through again. A new one
// is laid from arm to arm, no wider than either of them.
function between(objects,set,fresh){
 const {arms,end,half}=shape(set),p=set.position,made=[]
 const level=objects.filter(o=>o.instanceId!==set.instanceId&&Math.abs(height(o)-height(set))<=10),tips=level.flatMap(links)
 for(const {u,s,off} of arms)if(s<0&&arms.some(a=>a.u===u&&a.off===off&&a.s>0)){
  const n=p[1-u]+off,tip=s=>tips.find(t=>t.u===u&&t.s===-s&&Math.abs(t.n-n)<=10&&Math.abs(t.at-p[u]-s*end)<=10),a=tip(-1),b=tip(1)
  if(!a||!b)continue
  const {version,sha256}=root.ATLAS.items[ROAD],position=[p[0],p[1],height(set)],rules=root.AtlasConstraints
  position[1-u]=n
  const wide=Math.min(a.half,b.half,...arms.filter(q=>q.u===u&&q.off===off).map(q=>q.half??half))*2
  const street=piece({...root.Recipes.create('',ROAD,0,0,u*90,0,{roadWidthMm:wide}),version,sha256,position},u,[a.at,b.at],fresh()),rest=objects.filter(o=>o.instanceId!==set.instanceId)
  if(!rules.check(rest,null,street)&&!rules.roadsideIssue(rest,[street]))made.push(street)
 }
 return made
}
// When a set is lifted off, a street it had parted runs through again, and a
// side street reaches it again. So does one that went on into the arm of another
// set. One that merely ended at the set keeps hold of that end.
function close(rows,set,sets=[]){
 const {arms,end}=shape(set),p=set.position,ends=[],tips=sets.flatMap(links)
 for(const [i,{u,off}] of arms.entries()){
  if(arms.findIndex(a=>a.u===u&&a.off===off)<i)continue
  const at=(s,edge)=>arms.some(a=>a.u===u&&a.off===off&&a.s===s)&&
   rows.find(r=>r.u===u&&Math.abs(r.n-p[1-u]-off)<=10&&Math.abs(r[edge]-p[u]-s*end)<=10)
  const tip=s=>arms.some(a=>a.u===u&&a.off===off&&a.s===s)&&
   tips.find(t=>t.u===u&&t.s===-s&&Math.abs(t.n-p[1-u]-off)<=10&&Math.abs(t.at-p[u]-s*end)<=10)
  const a=at(-1,'hi'),b=at(1,'lo'),next=a?!b&&tip(1):b&&tip(-1)
  if(a&&b&&look(a.o)===look(b.o)){
   a.hi=b.hi
   a.with=b.o
   a.edited=true
   rows.splice(rows.indexOf(b),1)
   ends.push({r:a})
  }else if(next){
   const r=a||b
   r[a?'hi':'lo']=next.at
   r.edited=true
   ends.push({r})
  }else{
   if(a){a.tail=1;ends.push({r:a,s:1})}
   if(b){b.tail=-1;ends.push({r:b,s:-1})}
   // The new street between two other sets.
   const c=!a&&!b&&rows.find(r=>r.u===u&&Math.abs(r.n-p[1-u]-off)<=10&&r.lo<=p[u]-end+10&&r.hi>=p[u]+end-10)
   if(c)ends.push({r:c})
  }
 }
 for(const {r,s} of ends)if(s){
  const other=ends.map(e=>e.r).find(q=>q.u!==r.u)
  if(!other)continue
  const to=other.n+s*other.half
  if(s>0)r.hi=to
  else r.lo=to
  r.edited=true
 }
}
// Everything on this level the set has to get along with.
function survey(objects,entry,origin,closed=origin){
 const rules=root.AtlasConstraints,level=objects.filter(o=>Math.abs(height(o)-height(entry))<=10)
 const rows=level.filter(o=>o.code===ROAD).map(row)
 if(closed)close(rows,closed,level.filter(o=>o.instanceId!==closed.instanceId))
 return {rows,origin,lots:objects.filter(o=>rules.isBuilding(o)&&!(rules.isMountain(o)&&!o.options?.mapAngleDeg)||root.AtlasStreams?.supports(o)),tiles:level.filter(walk),
  sets:level.filter(o=>is(o.code)||o.code==='road.alley'||o.code==='road.curve').map(o=>({o,boxes:is(o.code)?boxes(o):[rules.bounds(o)]}))}
}
// The outer ends of the arms of another set, where this one can be joined on.
function links(o){
 if(!is(o.code))return []
 const {arms,end,half:most}=shape(o),p=o.position
 return arms.map(({u,s,off,half=most})=>({u,s,at:p[u]+s*end,n:p[1-u]+off,half}))
}
// How wide every arm has to be here: like the street that it carries on or like
// the arm of the set it meets.
function meeting(state,entry){
 const form=shape(entry),{arms,end}=form,p=entry.position
 return arms.map(a=>{
  const on=n=>Math.abs(p[1-a.u]+a.off-n)<=EPS
  const met=state.rows.filter(r=>r.u===a.u&&on(r.n)&&runs(p,form,a,r.lo,r.hi))
  for(const s of state.sets)met.push(...links(s.o).filter(l=>{
   const gap=a.s*(l.at-p[a.u])-end
   return l.u===a.u&&l.s===-a.s&&on(l.n)&&gap>-EPS&&gap<NEAR
  }))
  return Math.max(0,...met.map(r=>r.half))
 })
}
// The wider of the sidewalks along the street that each arm carries on.
function beside(walks,entry,halves){
 const {arms,end}=shape(entry),p=entry.position,near=(a,b)=>Math.abs(a-b)<=10
 return arms.map(({u,s},i)=>Math.max(0,...walks.filter(w=>{
  const at=p[u]+s*end,b=w.b
  return halves[i]&&w.u===u&&b[u]<=at+10&&b[u+2]>=at-10&&(near(b[1-u],p[1-u]+halves[i])||near(b[3-u],p[1-u]-halves[i]))
 }).map(({b})=>b[3-u]-b[1-u])))
}
// A sliver of ground beside the set, or a street that ends at a part of it where
// there is no arm, looks like a mistake.
function misfit(cover,box,u){
 let worst=0
 for(const c of cover){
  const gap=[-span(c,box,0),-span(c,box,1)],beside=gap[1-u],ahead=gap[u]
  if(beside>=NEAR||ahead>=NEAR)continue
  if(beside<-EPS&&ahead>-EPS)worst=Math.max(worst,2*NEAR)
  else if(beside>EPS&&ahead<-EPS)worst=Math.max(worst,NEAR)
 }
 return worst
}

// Whether something carries on the arm of a set, or lies where it will run.
const runs=(p,{side,half,end},a,lo,hi)=>a.s>0?hi>p[a.u]+(side??half)&&lo<=p[a.u]+end+EPS:lo<p[a.u]-(side??half)&&hi>=p[a.u]-end-EPS
// What this exact pose does to its surroundings: the parts of each street that
// stay, or the first thing that cannot give way. The cost ranks poses that work.
function judge(state,entry,slack=EPS){
 const form=shape(entry),{half,end,arms,side=half}=form,cover=boxes(entry,form),p=entry.position
 const old=state.origin&&boxes(state.origin)
 // An older drawing may overlap already. Moving it must not make that worse.
 const kept=(list,was=list)=>old&&shared(old,was)+EPS>=shared(cover,list)
 const cuts=[]
 let cost=0,widest=0
 for(const r of state.rows){
  const lines=arms.filter(a=>a.u===r.u&&Math.abs(p[1-r.u]+a.off-r.n)<=slack),box=deck(r)
  if(!lines.length){
   if(!cover.some(c=>meets(c,box)))cost+=misfit(cover,box,r.u)
   else if(kept([box],[r.o,r.with].filter(o=>o&&!state.made?.includes(o)).map(o=>deck(row(o)))))cost+=DEAD
   else return {issue:{o:r.o}}
   if(r.edited)cuts.push({r,keep:[[r.lo,r.hi]]})
   continue
  }
  const lo=lines.some(a=>a.s<0),hi=lines.some(a=>a.s>0)
  const from=p[r.u]-(lo?end:side),to=p[r.u]+(hi?end:side)
  const before=from-r.hi,after=r.lo-to,gap=Math.max(before,after)
  let keep=[[r.lo,r.hi]]
  if(gap>-EPS){
   const side=before>after?1:-1,arm=side>0?lo:hi
   if(gap>EPS){
    if(arm&&r.tail===side&&r.hi-r.lo+gap<=LONGEST)keep=[side>0?[r.lo,from]:[to,r.hi]]
    else if(gap<NEAR)cost+=NEAR
   }
   if(gap<=EPS&&arm||keep[0][1]-keep[0][0]>r.hi-r.lo+EPS)widest=Math.max(widest,r.half)
  }else{
   keep=[[r.lo,from],[to,r.hi]].filter(([a,b])=>b-a>=GRID)
   if(keep.some(([a,b])=>cover.some(c=>meets(c,deck(r,a,b)))))return {issue:{o:r.o}}
   cost+=keep.filter(([a,b])=>b-a<NEAR).length*NEAR
   if(!lo&&r.lo<from-EPS||!hi&&r.hi>to+EPS)cost+=DEAD
   widest=Math.max(widest,r.half)
  }
  if(r.edited||keep.length!==1||keep[0][0]!==r.lo||keep[0][1]!==r.hi)cuts.push({r,keep})
 }
 for(const s of state.sets){
  if(s.boxes.some(b=>cover.some(c=>meets(c,b)))){
   if(!kept(s.boxes))return {issue:{o:s.o}}
   cost+=DEAD
   continue
  }
  let joined=false
  for(const {u,s:dir,at,n,half:wide} of links(s.o)){
   if(!arms.some(a=>a.u===u&&a.s===-dir&&Math.abs(p[1-u]+a.off-n)<=slack))continue
   const gap=dir*(p[u]-at)-end
   if(gap<-EPS||gap>=NEAR)continue
   if(gap>EPS)cost+=NEAR
   joined=true
   widest=Math.max(widest,wide)
  }
  if(!joined)cost+=Math.max(...s.boxes.map(b=>Math.max(misfit(cover,b,0),misfit(cover,b,1))))
 }
 if(widest)cost+=Math.abs(widest-half)
 return {cost,cuts,cover,widest}
}

// Try the spots that make sense around the hand: on the centre line of a street,
// at its end, beside it, against another set and between two buildings. `aside` is
// what the set had to make way for when it ends up clearly away from the hand.
function snap(objects,entry,options){
 return entry.options?.ring==='auto'?sized(objects,entry,options):fit(objects,entry,options)
}
// A new roundabout takes the size that suits the street, and a smaller one where
// that finds no room. The streets it joins may be wider than the one at the hand.
function sized(objects,entry,options){
 const Ring=root.AtlasRoundabout,[x,y]=entry.position,sizes=Object.keys(Ring.sizes)
 const at=ring=>fit(objects,{...entry,options:{...entry.options,ring}},options)
 const near=objects.filter(o=>o.code===ROAD&&Math.abs(height(o)-height(entry))<=10).map(row)
  .filter(r=>{const [a,b,c,d]=deck(r);return x>a-NEAR&&x<c+NEAR&&y>b-NEAR&&y<d+NEAR})
 let ring=Ring.suits(near.length?Math.max(...near.map(r=>r.half*2)):STEP),best=at(ring)
 if(best.issue?.existing)return best
 const more=Ring.suits(best.widest*2||0)
 if(sizes.indexOf(more)>sizes.indexOf(ring)){ring=more;best=at(ring)}
 const wide=best.widest*2||(near.length?Math.max(...near.map(r=>r.half*2)):STEP)
 for(const less of sizes.slice(0,sizes.indexOf(ring)).reverse())if((best.issue||best.aside)&&Ring.sizes[less].streets[1]>=wide){
  const next=at(less)
  if(!next.issue&&(best.issue||!next.aside))best=next
 }
 return best
}
function fit(objects,entry,{origin,snap=true}={}){
 const state=survey(objects,entry,origin),p=entry.position,rules=root.AtlasConstraints
 const taken=!origin&&state.sets.find(s=>s.o.code===entry.code&&s.boxes.some(b=>inside(b,p)))
 if(taken)return {entry,issue:{o:taken.o,existing:taken.o.instanceId}}
 const reach=3*(shape(entry).end+NEAR)
 const near=b=>b[0]<p[0]+reach&&b[2]>p[0]-reach&&b[1]<p[1]+reach&&b[3]>p[1]-reach
 state.rows=state.rows.filter(r=>r.edited||near(deck(r)))
 state.sets=state.sets.filter(s=>s.boxes.some(near))
 state.lots=state.lots.filter(o=>near(rules.bounds(o)))
 const under=state.rows.filter(r=>inside(deck(r),p))
 const Ring=root.AtlasRoundabout,ring=Ring?.is(entry)&&entry.options.ring
 const walks=ring&&state.tiles.map(o=>({u:axis(o),b:rules.bounds(o)}))
 if(ring)entry={...entry,options:Ring.dress(entry.options,[])}
 const widths=new Set([width(entry)])
 if(entry.code===FOUR||ring)for(const w of state.rows.map(r=>r.half*2).concat(state.sets.filter(s=>s.o.code===FOUR).map(s=>width(s.o))))
  widths.add(WIDTHS.reduce((a,b)=>Math.abs(b-w)<Math.abs(a-w)?b:a))
 // A roundabout has room for some widths only. A new one has three arms where
 // exactly three streets meet.
 if(ring)for(const w of [...widths])if(!Ring.fits(ring,w)){
  widths.delete(w)
  widths.add(clamp(w,...Ring.sizes[ring].streets))
 }
 const spots=[],turns=/three_way|irregular/.test(entry.code)||entry.options.legs===3?[0,90,180,270]:[0]
 const poses=turns.map((turn,i)=>({turn,extra:i?SLAB+i*GRID:0}))
 // After R the next direction that fits is the one that was meant.
 if(ring&&!origin&&!entry.options.legs)for(const turn of [0,90,180,270])poses.push({turn,extra:-1,legs:3})
 for(const w of widths)for(const {turn,extra,legs} of poses){
  const pose={...entry,rotation:(entry.rotation+turn)%360,options:{...entry.options,...(legs?{legs}:{})}}
  if(w!==width(entry))pose.options.roadWidthMm=w
  const {arms,end,half,side:closed=half}=shape(pose),lines=[0,1].map(i=>new Map([[p[i],1]]))
  // Next to a building an arm needs its walk as well, if it has one.
  const strip=entry.code===FOUR&&rules.crossingStrips(pose)[1],side=strip?(strip[2]-strip[0])/2:ring?half+SLAB:half
  const offer=(i,n,weight=1)=>{
   if(Math.abs(n-p[i])<=end+NEAR&&!(lines[i].get(n)<=weight))lines[i].set(n,weight)
  }
  const size=(i,s)=>arms.some(a=>a.u===i&&a.s===s)?end:closed
  const flush=(i,lo,hi)=>{offer(i,lo-size(i,1));offer(i,hi+size(i,-1))}
  for(const r of state.rows){
   for(const a of arms)if(a.u===r.u)offer(1-r.u,r.n-a.off,.7)
   flush(1-r.u,r.n-r.half,r.n+r.half)
   flush(r.u,r.lo,r.hi)
   offer(r.u,r.lo+size(r.u,-1));offer(r.u,r.hi-size(r.u,1))
  }
  for(const s of state.sets){
   for(const {u,n} of links(s.o))for(const a of arms)if(a.u===u)offer(1-u,n-a.off,.7)
   for(const b of s.boxes)for(const i of [0,1])flush(i,b[i],b[i+2])
  }
  for(const o of state.lots){
   const b=rules.bounds(o)
   for(const i of [0,1]){
    flush(i,b[i],b[i+2])
    for(const a of arms)if(a.u!==i){offer(i,b[i]-side-a.off);offer(i,b[i+2]+side-a.off)}
   }
  }
  const along=(r,x,y)=>arms.some(a=>a.u===r.u&&Math.abs((r.u?x:y)+a.off-r.n)<=EPS)
  // Streets hold it a little, but not where it was taken from.
  const left=(x,y)=>origin&&x===origin.position[0]&&y===origin.position[1]
  for(const [x,c] of lines[0])for(const [y,d] of lines[1]){
   const [a,b]=left(x,y)?[1,1]:[c,d]
   spots.push({pose,x,y,legs,cost:extra+a*Math.abs(x-p[0])+b*Math.abs(y-p[1])+(!under.length||under.some(r=>along(r,x,y))?0:ASIDE)})
  }
 }
 spots.sort((a,b)=>a.cost-b.cost)
 let best,least=Infinity,refused,wall
 for(const spot of spots){
  if(spot.cost>=least)break
  const pose={...spot.pose,position:[spot.x,spot.y,height(entry)]}
  if(ring){
   const halves=meeting(state,pose)
   if(spot.legs&&halves.filter(Boolean).length!==spot.legs)continue
   pose.options=Ring.dress(pose.options,halves,beside(walks,pose,halves))
  }
  const result=judge(state,pose)
  if(!result.issue){
   // Without snapping the exact spot is kept whenever it is free.
   const cost=spot.cost+(snap||result.cost>=DEAD?result.cost:0)
   if(cost>=least)continue
   const house=rules.check(state.lots,origin,pose)
   if(!house){best={...result,pose};least=cost;continue}
   result.issue={o:state.lots.find(o=>o.instanceId===house.blockerId)}
  }
  refused??=result.issue
  if(result.issue.o.code!==ROAD)wall??=result.issue.o
 }
 if(!best)return {entry,issue:refused}
 const {pose,cover,cuts}=best,q=pose.position
 // Cut slabs keep a length in whole decimetres. Moving the set by half of that
 // cannot be seen, but it saves a hairline gap where the sidewalk goes on.
 for(const i of [0,1])if(q[i]===p[i]){
  let shift=Math.round(q[i])-q[i]
  if(snap)for(const b of state.tiles.map(rules.bounds)){
   const c=cover.find(c=>meets(c,b)&&(c[i]>b[i]+EPS||c[i+2]<b[i+2]-EPS))
   if(!c)continue
   const m=((c[i]>b[i]+EPS?c[i]:c[i+2])-b[i])%GRID
   shift=m>GRID/2?GRID-m:-m
   break
  }
  q[i]+=shift
 }
 const aside=Math.hypot(q[0]-p[0],q[1]-p[1])>=NEAR?wall:undefined
 const arms=shape(pose).arms,aligned=cuts.map(c=>c.r).filter(r=>arms.some(a=>a.u===r.u&&Math.abs(q[1-r.u]+a.off-r.n)<=EPS))
 return {entry:pose,aside,widest:best.widest,lines:aligned.map(r=>[r.lo,r.hi].map(x=>r.u?[r.n,x,height(entry)]:[x,r.n,height(entry)]))}
}

// Cut a hole into a rectangle: first the two ends at full width, then what is
// left beside the hole.
function minus(b,c,u){
 if(!meets(b,c))return [b]
 const v=1-u,rest=[],lo=Math.max(b[u],c[u]),hi=Math.min(b[u+2],c[u+2])
 if(lo>b[u]+EPS)rest.push([b[u],lo,b[v],b[v+2]])
 if(hi<b[u+2]-EPS)rest.push([hi,b[u+2],b[v],b[v+2]])
 if(c[v]>b[v]+EPS)rest.push([lo,hi,b[v],c[v]])
 if(c[v+2]<b[v+2]-EPS)rest.push([lo,hi,c[v+2],b[v+2]])
 return rest.map(([a,z,n,m])=>u?[n,a,m,z]:[a,n,z,m])
}
// The slabs along one strip, counted from the end that was there before.
function slabs(mm,most=ROW){
 if(mm<GRID)return []
 const rest=mm%SLAB,whole=mm-rest,last=rest&&rest<CRUMB&&whole?SLAB+rest:rest,sizes=[]
 for(let left=mm-last;left>0;left-=most)sizes.push(Math.min(left,most))
 return last?sizes.concat(last):sizes
}
// The sidewalk around a set or a street. Whole slabs stay whole and the cut one meets the
// edge, to the millimetre. What is too narrow to walk along is laid crosswise, and crumbs go.
// `lost` collects what is too small for a slab of its own, for join().
function trim(o,cover,fresh,lost){
 const u=axis(o),whole=root.AtlasConstraints.bounds(o),result=[]
 // Between edges on fractions of a millimetre it is rounded down, never on to them.
 const floor=mm=>Math.floor(mm+.01)
 const {lengthMm:_,repeat:_r,...options}=o.options
 let rest=[whole]
 for(const c of cover)rest=rest.flatMap(b=>minus(b,c,u))
 for(const b of rest){
  const turned=floor(b[3-u]-b[1-u])<WALK.min,a=turned?1-u:u,v=1-a
  if(lost&&floor(b[v+2]-b[v])<WALK.min)lost.push({o,b})
  for(let n=b[v],left=floor(b[v+2]-b[v]);left>=WALK.min;){
   const deep=left>WALK.max?Math.min(WALK.max,left-WALK.min):left,odd=deep%GRID>0||options.site&&deep!==SLAB
   // Count slabs from the end that was there before, towards the cut.
   const back=Math.abs(b[a]-whole[a])>EPS
   let at=back?b[a+2]:b[a]
   for(const size of slabs(floor(b[a+2]-b[a]),odd?WALK.max:ROW)){
    const position=[0,0,o.position[2]],next={...options}
    position[a]=at+(back?-size:size)/2
    position[v]=left>WALK.max||n>b[v]?n+deep/2:(b[v]+b[v+2])/2
    at+=back?-size:size
    if(size%SLAB||odd)next.lengthMm=size
    else next.repeat=size/SLAB
    if(deep!==(options.walkWidthMm||SLAB))next.walkWidthMm=deep
    result.push({...o,instanceId:result.length?fresh():o.instanceId,position,options:next,
     rotation:turned?(o.rotation+90)%360:o.rotation})
   }
   n+=deep
   left-=deep
  }
 }
 return result
}
// One slab of sidewalk in this place, or null if none has that size.
function slabOn(o,b){
 const {lengthMm:_,repeat:_r,walkWidthMm:_w,...options}=o.options
 for(const u of [axis(o),1-axis(o)]){
  const long=Math.floor(b[u+2]-b[u]+.01),wide=Math.floor(b[3-u]-b[1-u]+.01)
  if(wide<WALK.min||wide>WALK.max||long<GRID||long>WALK.max)continue
  if(long!==SLAB||wide%GRID)options.lengthMm=long
  if(wide!==SLAB)options.walkWidthMm=wide
  return {...o,position:[(b[0]+b[2])/2,(b[1]+b[3])/2,o.position[2]],rotation:u===axis(o)?o.rotation:(o.rotation+90)%360,options}
 }
 return null
}
// The rests that trim() found too small go to the slab next to them in the same
// strip, or make one together. So no bare patch stays beside a house. `taken` are
// the boxes that are not free any more. Null if there is nothing to join.
function join(objects,lost,taken,fresh){
 const {bounds,partCount}=root.AtlasConstraints,edited=[],close=(a,b)=>Math.abs(a-b)<=EPS
 const beside=(a,b)=>[0,1].some(u=>close(a[1-u],b[1-u])&&close(a[3-u],b[3-u])&&(close(a[u+2],b[u])||close(b[u+2],a[u])))
 const both=(a,b)=>a.map((n,i)=>i<2?Math.min(n,b[i]):Math.max(n,b[i]))
 const kin=(a,b)=>Math.abs(height(a)-height(b))<=10&&(a.options.pavingGroup||a.instanceId)===(b.options.pavingGroup||b.instanceId)
 const rests=lost.flatMap(({o,b})=>taken.reduce((rest,c)=>rest.flatMap(q=>minus(q,c,axis(o))),[b]).map(b=>({o,b})))
  .filter(({b})=>b[2]-b[0]>=GRID&&b[3]-b[1]>=GRID)
 let list=objects
 for(let i=0;i<rests.length;i++)for(let k=i+1;k<rests.length;k++)if(kin(rests[i].o,rests[k].o)&&beside(rests[i].b,rests[k].b)){
  rests[i]={...rests[i],b:both(rests[i].b,rests[k].b)}
  rests.splice(k,1)
  k=i
 }
 for(const {o,b} of rests){
  let old=null,next=slabOn(o,b)
  if(next)next.instanceId=fresh()
  else for(const q of list)if(walk(q)&&kin(o,q)&&beside(bounds(q),b)&&(next=slabOn(q,both(bounds(q),b)))){old=q;break}
  if(!next)continue
  const then=old?list.map(q=>q===old?next:q):list.concat(next)
  if(old&&root.AtlasMounts?.splitSupport(then,old,[next]))continue
  list=then
  edited.push([old,next])
 }
 return edited.length&&partCount(list)<=10000?{objects:list,edited}:null
}
function piece(o,u,[lo,hi],instanceId){
 const {lengthMm:_,repeat:_r,intersections:_i,...options}=o.options,position=[...o.position],mm=Math.round(hi-lo)
 position[u]=(lo+hi)/2
 if(mm%STEP||mm>LONGEST)options.lengthMm=mm
 else options.repeat=mm/STEP
 return {...o,instanceId,position,options}
}
const bare=({options:{lengthMm:_,repeat:_r,pavingGroup:_g,...options},ink},turn)=>JSON.stringify([turn,options,ink||null])
// Sidewalks that ran up to a set. Between two of them the strip is laid through
// again, and a single one keeps up with the set as long as it still stands
// beside it. Slabs that had been cut become part of the new run, and so does what
// was left beside the arms of a strip wider than theirs.
function mend(tiles,set,cover=[]){
 const {bounds}=root.AtlasConstraints,gaps=[],runs=[],used=new Set()
 const list=tiles.map(o=>({o,b:bounds(o)})),near=(a,b)=>Math.abs(a-b)<=10
 for(const c of boxes(set))for(const u of [0,1]){
  const v=1-u,turned=o=>(axis(o)===u?o.rotation:o.rotation+90)%180
  const along=list.filter(({o,b})=>b[v]<c[v+2]-10&&b[v+2]>c[v]+10&&
   (axis(o)===u||!o.options.lengthMm&&!(o.options.repeat>1)&&(o.options.walkWidthMm||SLAB)===SLAB))
  const heads=along.filter(({b})=>near(b[u],c[u+2]))
  const edge=(b,sign)=>cover.filter(n=>n[v]<b[v+2]-10&&n[v+2]>b[v]+10).map(n=>sign>0?n[u]:n[u+2])
  // A short slab that nothing carries on may be such a rest, laid crosswise.
  const lone=({b})=>b[u+2]-b[u]<WALK.min&&!list.some(({b:n})=>near(n[v],b[v])&&near(n[v+2],b[v+2])&&(near(n[u],b[u+2])||near(n[u+2],b[u])))
  const lay=(from,lo,hi,host)=>{if(hi-lo>=GRID)gaps.push({from,lo,hi,host,u,rank:host.b[v+2]-host.b[v]-(lone(host)?1e6:0)})}
  for(const tail of along.filter(({b})=>near(b[u+2],c[u]))){
   const i=heads.findIndex(({o,b})=>near(b[v],tail.b[v])&&near(b[v+2],tail.b[v+2])&&bare(o,turned(o))===bare(tail.o,turned(tail.o)))
   if(i>=0){
    const [head]=heads.splice(i,1)
    lay([tail,head],tail.b[u+2],head.b[u],tail)
   }else{
    const to=Math.min(...edge(tail.b,1).filter(x=>x>tail.b[u+2]))
    if(to<c[u+2])lay([tail],tail.b[u+2],to,tail)
   }
  }
  for(const head of heads){
   const to=Math.max(...edge(head.b,-1).filter(x=>x<head.b[u]))
   if(to>c[u])lay([head],to,head.b[u],head)
  }
 }
 for(let {from,lo,hi,host,u} of gaps.sort((a,b)=>b.rank-a.rank)){
  if(from.some(t=>used.has(t.o)))continue
  const {repeat:_,...options}=host.o.options,group=options.pavingGroup,near=host.b[1-u],far=host.b[3-u]
  from=from.filter(t=>t.o.options.lengthMm)
  for(const t of from){lo=Math.min(lo,t.b[u]);hi=Math.max(hi,t.b[u+2])}
  const left=t=>!from.includes(t)&&!used.has(t.o)&&group&&t.o.options.pavingGroup===group&&
   t.b[1-u]>=near-EPS&&t.b[3-u]<=far+EPS&&t.b[3-u]-t.b[1-u]<far-near-EPS&&t.b[u]<hi-EPS&&t.b[u+2]>lo+EPS
  for(let t;(t=list.find(left));from.push(t)){lo=Math.min(lo,t.b[u]);hi=Math.max(hi,t.b[u+2])}
  for(const t of from)used.add(t.o)
  const position=[...host.o.position]
  position[u]=(lo+hi)/2
  runs.push({from:from.map(t=>t.o),tile:{...host.o,position,rotation:axis(host.o)===u?host.o.rotation:(host.o.rotation+90)%360,
   options:{...options,lengthMm:hi-lo}}})
 }
 return runs
}
// Lay the mended strips around the set, the streets, the slabs that lie there and
// whatever stands there.
function relay(runs,cover,rows,scene,fresh,swap){
 const rules=root.AtlasConstraints,extra=[],laid=[]
 for(const {tile,from} of runs){
  const host={...tile,instanceId:from[0]?.instanceId??fresh()},b=rules.bounds(host)
  const rest=scene.filter(o=>!from.includes(o)&&!swap.has(o)).concat(laid)
  const slabs=rest.filter(o=>walk(o)&&Math.abs(height(o)-height(host))<=10)
  const free=trim(host,cover.concat([...rows.map(r=>deck(r)),...slabs.map(rules.bounds)].filter(d=>meets(d,b))),fresh)
  const parts=free.filter(o=>!rules.check(rest,null,o))
  for(const [i,o] of from.entries())swap.set(o,i?[]:parts)
  if(!from.length)extra.push(...parts)
  laid.push(...parts)
 }
 return extra
}
// Ground details that only make sense on the street or the sidewalk they were on.
const flat=/^(crossing\.|curb\.|sidewalk\.(tactile|border|driveway|corner_cut)|drainage\.(?!manhole)|road\.island|traffic_control\.marking)/
// The whole scene with the set in this exact place, or what is in the way. `ids`
// are the things that travel with a set that is being moved.
function plan(objects,entry,options={}){
 const {origin}=options
 const result=arrange(objects,entry,options,origin)
 // Closing up the old street can get in the way of a small step to the side.
 return result.issue&&origin?arrange(objects,entry,options):result
}
function arrange(objects,entry,{origin,ids,fresh,slack=EPS,shapes},closed){
 const rules=root.AtlasConstraints,G=root.AtlasGround,M=root.AtlasMounts,S=root.AtlasSnap
 const travels=o=>origin&&(o.instanceId===origin.instanceId||ids?.has(o.instanceId))
 const group=objects.filter(travels),rest=objects.filter(o=>!travels(o)),made=closed?between(rest,closed,fresh):[]
 let others,state,result
 // A new street that finds no room beside the set is not laid.
 for(;;){
  others=rest.concat(made)
  state={...survey(others,entry,origin,closed),made}
  result=judge(state,entry,slack)
  const at=made.indexOf(result.issue?.o)
  if(at<0)break
  made.splice(at,1)
 }
 const {issue,cuts,cover}=result
 if(issue)return {issue}
 const solid=o=>!o||rules.isBuilding(o)&&!rules.isMountain(o)||root.AtlasStreams?.supports(o)||o.code.startsWith('road.')&&o.code!=='road.island'||o.code===PAVING
 const block=({blockerId,message})=>({o:objects.find(o=>o.instanceId===blockerId),message})
 const old=origin&&boxes(origin),swap=new Map(),streets=[],laid=[],removed=[]
 for(const {r,keep} of cuts){
  const whole=keep.map((k,i)=>piece(r.o,r.u,k,i?r.with?.instanceId??fresh():r.o.instanceId)),parts=whole.flatMap(o=>stored(o,state.rows,fresh))
  const [first]=whole
  if(first&&keep.length===1&&keep[0][1]-keep[0][0]>rules.bounds(r.o)[r.u+2]-rules.bounds(r.o)[r.u]+EPS){
   // A street only grows after the set, or closes behind it, over free ground.
   const rest=others.filter(o=>o!==r.o&&o!==r.with)
   if(rules.check(rest.concat(r.o),r.o,first)){
    if(!r.with)continue
    return {issue:{o:r.o}}
   }
  }
  swap.set(r.o,parts);streets.push(...parts)
  if(!made.includes(r.o))removed.push(r.o)
  if(r.with){swap.set(r.with,[]);removed.push(r.with)}
 }
 streets.push(...made.filter(o=>!swap.has(o)))
 // What a cut leaves of a street right inside another one is no street any more.
 const decks=streets.concat(others.filter(o=>o.code===ROAD&&!swap.has(o)&&Math.abs(height(o)-height(entry))<=10))
 const within=o=>decks.some(q=>axis(q)!==axis(o)&&rules.bounds(o).every((n,i)=>i<2?n>=rules.bounds(q)[i]-EPS:n<=rules.bounds(q)[i]+EPS))
 for(const {r} of cuts)if(swap.has(r.o)&&!within(r.o)){
  const gone=swap.get(r.o).filter(within)
  if(!gone.length)continue
  swap.set(r.o,swap.get(r.o).filter(o=>!gone.includes(o)))
  for(const o of gone)streets.splice(streets.indexOf(o),1)
 }
 // The strips are laid around the streets as they will be.
 const relaid=closed?relay(mend(state.tiles,closed,cover),cover,streets.concat(others.filter(o=>o.code===ROAD&&!swap.has(o))).filter(o=>Math.abs(height(o)-height(entry))<=10).map(row),
  others.filter(o=>o.code!==ROAD),fresh,swap):[]
 for(const o of state.tiles)if(swap.has(o)){removed.push(o);laid.push(...swap.get(o))}
 laid.push(...relaid)
 for(const o of state.tiles){
  const b=rules.bounds(o)
  if(swap.has(o)||!cover.some(c=>meets(c,b))||old&&shared(old,[b])+EPS>=shared(cover,[b]))continue
  const parts=trim(o,cover,fresh)
  swap.set(o,parts);removed.push(o);laid.push(...parts)
 }
 const cleared=[],lost=new Set()
 const drop=o=>{if(!lost.has(o.instanceId)){lost.add(o.instanceId);cleared.push(objects.find(q=>q.instanceId===o.instanceId))}}
 // A full crossing brings its own stripes, ramps and signals, a roundabout too.
 // Whatever stood in their place gives way.
 const Ring=root.AtlasRoundabout,ring=Ring?.is(entry)
 const own=entry.code===FOUR||ring?G.expand(entry).parts.flatMap(q=>q.mesh?q.checks:[q])
  .filter(q=>/^(curb\.ramp|sidewalk\.tactile|traffic_control\.signal\.pole)/.test(q.code)).map(rules.base):[]
 for(const o of others){
  if(o.options?.mount||swap.has(o)||Math.abs(height(o)-height(entry))>400)continue
  if(root.AtlasOverpass?.supports(o))continue
  if(flat.test(o.code)){
   // Without stripes of its own a set lets a crossing move aside further down.
   if(o.code===CROSS&&!own.length)continue
   const b=rules.bounds(o)
   if(cover.some(c=>meets(c,b,50))&&!(old&&shared(old,[b])+EPS>=shared(cover,[b])))drop(o)
  }else if(own.length&&rules.roadside(o)&&own.some(c=>meets(c,rules.base(o))))drop(o)
 }
 let next=others.flatMap(o=>swap.get(o)||[o]).concat(relaid).filter(o=>!lost.has(o.instanceId))
  .map(o=>({...o,options:{...o.options},position:[...o.position]}))
 let moved=[entry]
 for(;;){
  const scene=origin?next.concat(origin):next
  let hit=rules.check(scene,origin,entry)||rules.roadsideIssue(scene,[entry])
  if(!hit&&group.length>1&&ring&&(!Ring.is(origin)||JSON.stringify(origin.options)!==JSON.stringify(entry.options))){
   // In another size everything keeps its part of the ring, if it still fits there.
   moved=[entry]
   for(const o of group)if(o.instanceId!==entry.instanceId){
    const to=Ring.is(origin)?Ring.follow(origin,entry,o):o
    if(rules.check(next.concat(moved),o,to)||rules.roadsideIssue(next.concat(moved),[to]))drop(o)
    else moved.push(to)
   }
  }else if(!hit&&group.length>1){
   const all=root.AtlasAssembly.plan(next.concat(group),origin,entry,new Set(group.map(o=>o.instanceId)))
   if(all.message)hit=all
   else{
    // What stands clear of a set that turns on the spot stays where it is.
    const updates=new Map(all.changes.map(o=>[o.instanceId,o]))
    moved=group.map(o=>o.instanceId===entry.instanceId?entry:updates.get(o.instanceId)||o)
   }
  }
  if(!hit)break
  const blocker=next.find(o=>o.instanceId===hit.blockerId)
  if(solid(blocker))return {issue:block(hit)}
  drop(blocker)
  next=next.filter(o=>o!==blocker)
 }
 // Cars that stood where the ring is now go round it with the rest.
 const driven=[]
 if(ring)for(const o of next.filter(o=>rules.traffic(o)&&!o.options.mount&&Math.abs(height(o)-height(entry))<=10&&Ring.support(entry,o.position))){
  if(o.code!=='road.lane.bike'&&Ring.drives(entry,o))continue
  const to=Ring.drive(entry,o),rest=next.filter(q=>q!==o)
  const fits=o.code!=='road.lane.bike'&&!rules.roadsideIssue(rest.concat(moved),[to])
  next=fits?next.map(q=>q===o?to:q):rest
  if(fits)driven.push(to)
  else drop(o)
 }
 // Everything keeps its place in the drawing order. Only new pieces come last.
 const rank=new Map(objects.map((o,i)=>[o.instanceId,i])),at=o=>rank.get(o.instanceId)??objects.length
 for(const [o,parts] of swap)for(const p of parts)rank.set(p.instanceId,rank.get(o.instanceId))
 next=next.concat(moved).sort((a,b)=>at(a)-at(b))
 const roads=removed.filter(o=>o.code===ROAD)
 if(removed.length){
  root.AtlasIntersections?.rebind(objects,next,roads)
  const now=o=>next.find(q=>q.instanceId===o.instanceId)
  M?.rebindRoads(next,roads,streets.map(now))
  for(const o of removed)if(o.code===PAVING)for(;;){
   // A detail across the cut belongs to neither side of it.
   const seam=M?.splitSupport(next,o,laid.map(now))
   if(!seam)break
   next=next.filter(q=>q.instanceId!==seam.blockerId)
  }
 }
 // A bridge steps aside along its street, with the people on it.
 const way=root.AtlasOverpass?.giveWay(objects,next,cover),shifted=driven.concat(way?.moved||[])
 if(way){
  next=way.objects
  way.lost.concat(way.cleared).forEach(drop)
 }
 // A crossing that has lost its street moves along what is left of it, never on to
 // a street that only crosses there.
 for(const o of S?.lostCrossings(objects,next,true)||[]){
  const v=1-axis(o),place=S.crossingSpot(o,next.filter(q=>q.instanceId!==o.instanceId),{reach:16000,slide:25000,on:r=>axis(r)===axis(o)&&Math.abs(r.position[v]-o.position[v])<=10})
  const spot=place&&{...o,position:place.position.map(Math.round),options:place.options}
  const fits=spot&&!S.overlappingCrossing(spot,next)&&!cover.some(c=>meets(c,rules.bounds(spot)))
  next=fits?next.map(q=>q.instanceId===o.instanceId?spot:q):next.filter(q=>q.instanceId!==o.instanceId)
  if(fits)shifted.push(spot)
  else drop(o)
 }
 const present=new Set(next.map(o=>o.instanceId))
 G.settleMany(next,[...removed,...cleared,...group,...shifted,...streets,...laid,...moved],shapes)
 // Settling also takes away what was fixed to something that is gone.
 const left=new Set(next.map(o=>o.instanceId))
 for(const o of others)if(!swap.has(o)&&!left.has(o.instanceId)&&(o.options?.mount||present.has(o.instanceId)))drop(o)
 // What only closes up where the set was before is neither replaced nor fitted.
 const touches=(o,slack)=>cover.some(c=>meets(c,rules.bounds(o),slack))
 const under=removed.filter(o=>touches(o)),parted=under.filter(o=>o.code===ROAD).length
 return {objects:next,entry:next.find(o=>o.instanceId===entry.instanceId),cleared,shifted,
  streets:parted,slabs:under.length-parted,fitted:parted>0||streets.some(o=>touches(o,-GRID))}
}
// One piece of a street holds twelve slabs. A longer one is stored as several, with
// the seam clear of the streets that cross it.
function stored(one,rows,fresh){
 const u=axis(one),n=one.position[1-u],half=width(one)/2
 const others=rows.filter(r=>r.u!==u&&r.lo<=n+half&&r.hi>=n-half).map(r=>piece(r.o,r.u,[n-STEP,n+STEP],r.o.instanceId))
 return root.AtlasStreetRuns?.split(others.concat(one),fresh).slice(others.length)||[one]
}
// A set that is taken away leaves the streets and sidewalks it had parted in one
// piece again.
function lift(objects,set,fresh){
 const made=between(objects,set,fresh)
 objects=objects.concat(made)
 const level=objects.filter(o=>o!==set&&Math.abs(height(o)-height(set))<=10)
 const rows=level.filter(o=>o.code===ROAD).map(row)
 close(rows,set,level)
 const swap=new Map()
 for(const r of rows)if(r.edited){
  swap.set(r.o,stored(piece(r.o,r.u,[r.lo,r.hi],r.o.instanceId),rows,fresh))
  if(r.with)swap.set(r.with,[])
 }
 for(const o of made)if(!swap.has(o))swap.set(o,[o])
 const streets=[...swap.values()].flat(),roads=swap.size
 const extra=relay(mend(level.filter(walk),set),[],rows,objects.filter(o=>o!==set&&o.code!==ROAD),fresh,swap)
 if(!swap.size&&!extra.length)return null
 const left=settled(objects,set,streets)
 return {removed:[...swap.keys()].filter(o=>!made.includes(o)),added:[...swap.values()].flat().concat(extra),streets,roads,slabs:swap.size-roads+extra.length,
  objects:objects.flatMap(o=>swap.get(o)||(left.has(o)?left.get(o):[o])).concat(extra)}
}
// The cars of a roundabout line up again on the street that takes its place, and
// what grew on its island is gone with it.
function settled(objects,set,streets){
 const Ring=root.AtlasRoundabout,rules=root.AtlasConstraints,left=new Map()
 if(!Ring?.is(set))return left
 const rows=streets.map(row)
 for(const o of objects){
  const r=!o.options?.mount&&rows.find(r=>inside(deck(r),o.position))
  if(!r||Math.abs(height(o)-height(set))>400||!Ring.support(set,o.position))continue
  if(rules.roadside(o))left.set(o,[])
  if(!rules.traffic(o))continue
  const position=[...o.position],{mapAngleDeg:_,...options}=o.options,side=position[1-r.u]<r.n?-1:1
  if(r.half>=3000)position[1-r.u]=r.n+side*r.half/2
  left.set(o,[{...o,position,options,rotation:r.half>=3000?(r.u*90+(side<0===!!r.u?0:180))%360:r.o.rotation}])
 }
 return left
}
// A junction of three, or one whose arms miss each other, is laid as the streets it
// is made of. Each can then be made longer or wider, its corners are rounded as
// between any two streets, and sidewalks and crossings find their place. An arm that
// carries on no street runs on over free ground, so that a crossing fits on it.
const loose=code=>/three_way$|irregular$/.test(code)
function unpack({objects,entry,...plan},fresh){
 const rules=root.AtlasConstraints,{version,sha256}=root.ATLAS.items[ROAD],p=entry.position,{end}=shape(entry)
 const level=o=>Math.abs(height(o)-height(entry))<=10,near=(a,b)=>Math.abs(a-b)<=10
 let rest=objects.filter(o=>o.instanceId!==entry.instanceId)
 const tips=rest.filter(level).flatMap(links),roads=[],gone=[]
 const free=o=>!rules.check(rest.concat(roads),null,o,{stroke:true})&&!rules.roadsideIssue(rest,[o])
 for(const arm of streets([entry])){
  const {u,n,lo,hi}=row(arm),{ink:_,...plain}=arm,span=[lo,hi]
  let source={...plain,instanceId:roads.length?fresh():entry.instanceId,version,sha256,position:[p[0],p[1],height(entry)].map((v,i)=>i===1-u?n:v)}
  for(const i of [0,1]){
   const s=i?1:-1
   if(Math.abs(span[i]-p[u])<end-EPS||tips.some(t=>t.u===u&&t.s===-s&&near(t.n,n)&&near(t.at,span[i])))continue
   const old=rest.filter(o=>o.code===ROAD&&level(o)).map(row).find(r=>r.u===u&&near(r.n,n)&&near(i?r.lo:r.hi,span[i]))
   if(old){
    // The street that was here before stays one street and only gains a branch.
    if(Math.abs(old.half-width(source)/2)>EPS||old.o.options.mapAngleDeg||(i?old.hi:-old.lo)-(i?span[0]:-span[1])>LONGEST)continue
    span[i]=i?old.hi:old.lo
    // Its first part has kept its name.
    if(!gone.includes(source.from))source={...old.o,from:old.o,position:[...old.o.position],options:{...old.o.options}}
    rest=rest.filter(o=>o!==old.o)
    gone.push(old.o)
    continue
   }
   for(let run=FULL;run>=end+600;run-=600){
    const next=[...span]
    next[i]=p[u]+s*run
    if(!free(piece(source,u,next,source.instanceId)))continue
    span[i]=next[i]
    break
   }
  }
  delete source.from
  roads.push(piece(source,u,span,source.instanceId))
 }
 const rank=new Map(objects.map((o,i)=>[o.instanceId,i])),last=rank.get(entry.instanceId),at=o=>rank.get(o.instanceId)??last
 const next=rest.concat(roads).sort((a,b)=>at(a)-at(b))
 if(gone.length){
  root.AtlasIntersections?.rebind(objects,next,gone)
  root.AtlasMounts?.rebindRoads(next,gone,roads)
 }
 return {...plan,entry:roads[0],entries:roads,objects:next}
}
root.AtlasSetFit={is,shape,boxes,snap,plan,lift,loose,unpack,links,streets,outside,under,trim,join}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasSetFit
})(globalThis)
