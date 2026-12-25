// What a front is made of, read from its own patches: windows in rows and
// columns, the door, the sign. Everything the drawing dialog proposes comes from
// here, for a photo, an AI draft and an opened file alike.
(function(root){
'use strict'
const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n))
const step=100,round=n=>Math.round(n/step)*step
const sum=list=>list.reduce((a,b)=>a+b,0)
const keys={x:['x','w'],y:['y','h']}
const band=(o,axis)=>root.AtlasExtrude.bands(o).find(b=>b.axis===axis)
// The size at which the patches were drawn, before any stretching.
const base=o=>({x:band(o,'x')?.baseMm||o.widthMm,y:band(o,'y')?.baseMm||o.heightMm})

const rgb=c=>c.slice(1).match(/../g).map(v=>parseInt(v,16))
const matches=(a,b)=>{const p=rgb(a),q=rgb(b);return p.every((v,i)=>Math.abs(v-q[i])<12)}
// Which patches can light up. A frame gives way to the glass in it, trims and
// the colour of a whole storey are wall. On street furniture everything is
// smaller, a sign may top it off and a pane may be most of it.
function openings(o){
 const {x:W,y:H}=base(o),house=o.kind==='building',least=house?180:90
 const list=o.details.map((d,index)=>({index,x:d.x,y:d.y,w:d.w,h:d.h,wide:d.w*W,high:d.h*H,area:d.w*d.h}))
 const within=(a,b)=>a!==b&&a.area<b.area&&a.x>=b.x-.004&&a.y>=b.y-.004&&a.x+a.w<=b.x+b.w+.004&&a.y+a.h<=b.y+b.h+.004
 const thin=p=>Math.min(p.wide,p.high)<least
 const long=p=>p.wide>=2.2*p.high&&p.high>=(house?280:100)&&p.high<=(house?1700:900)&&(1-p.y-p.h)*H>(house?300:1100)
 const solid=list.filter(p=>!thin(p))
 const framed=(p,f)=>!!f&&['x','y'].every((k,i)=>{const n=i?'h':'w',a=p[k]-f[k],b=f[k]+f[n]-p[k]-p[n];return a>0&&b>0&&Math.abs(a-b)<.12*f[n]&&p[n]>.6*f[n]})
 const alike=p=>solid.filter(q=>Math.abs(q.w-p.w)<.06&&Math.abs(q.high-p.high)<.25*p.high)
 for(const p of solid){
  const door=root.AtlasExtrude.doorway((1-p.y-p.h)*H,p.high,p.wide,H)
  // From end to end it is a storey or a cornice, seven times as high as wide a post.
  if(p.w>.97||p.area>(house?.55:.85)||house&&p.y<.01&&long(p)||p.high>7*p.wide||!house&&p.wide>7*p.high&&!long(p))continue
  // Low things on the ground are steps, tubs of flowers and parked cars.
  const under=(1-p.y-p.h)*H
  if(house&&under<150&&p.high<900)continue
  // The lettering of a sign belongs to the sign, the glass to its frame.
  if(solid.some(b=>long(b)&&within(p,b)&&p.area<.35*b.area))continue
  if(p.role===null)continue
  // A patch in the colour of the wall is wall again, like the gap beside a car,
  // unless there is a frame all around it.
  if(!o.details[p.index].lit&&matches(o.details[p.index].color,o.color)&&!framed(p,list[p.frame]))continue
  const parts=solid.filter(c=>within(c,p)&&!long(c))
  // A door keeps its glass. It is the glass that shines.
  if(door&&parts.length<3){p.role='door';p.frame=p.index;for(const c of parts){c.role=null;p.index=c.index}continue}
  if(sum(parts.map(c=>c.area))>.35*p.area){for(const c of parts)c.frame??=p.index;continue}
  if(long(p)&&alike(p).length<2)p.role='sign'
  else{p.role='window';p.shop=house&&(p.w>=.3&&under<1500||under<600&&p.high>=1700&&p.wide>=1000)}
 }
 return list.filter(p=>p.role)
}

// Openings that stand above one another (axis x) or side by side (axis y).
function tracks(list,axis){
 const [at,size]=keys[axis],mid=p=>p[at]+p[size]/2,out=[]
 for(const p of list.slice().sort((a,b)=>mid(a)-mid(b))){
  const last=out.at(-1)
  if(last&&mid(p)-last.mid<.4*Math.min(last.size,p[size])){
   last.items.push(p)
   last.mid=sum(last.items.map(mid))/last.items.length
   last.lo=Math.min(last.lo,p[at]);last.hi=Math.max(last.hi,p[at]+p[size])
   last.size=last.hi-last.lo
  }else out.push({mid:mid(p),lo:p[at],hi:p[at]+p[size],size:p[size],items:[p]})
 }
 return out
}
// The longest run of equal openings at equal distances.
function longest(all){
 let best=null
 for(let i=0;i<all.length;i++)for(let j=i+1;j<all.length;j++){
  const run=all.slice(i,j+1),pitch=(run.at(-1).mid-run[0].mid)/(j-i)
  if(run.some((t,k)=>k&&Math.abs(t.mid-run[k-1].mid-pitch)>.14*pitch||Math.abs(t.size-run[0].size)>.3*run[0].size||t.size>.97*pitch))break
  if(!best||run.length>best.run.length)best={all,run,pitch}
 }
 return best
}
// Rows first: the glass of a shop has a rhythm of its own and would disturb the
// columns of the windows above it.
function rhythm(o,axis){
 const found=openings(o).filter(p=>p.role==='window'),shops=found.filter(p=>p.shop),upper=found.filter(p=>!shops.some(s=>p.y+p.h/2>s.y&&p.x+p.w/2>s.x&&p.x+p.w/2<s.x+s.w))
 const windows=upper.length>1?upper:found
 let rows=tracks(windows,'y')
 if(rows.some(t=>t.items.length>1))rows=rows.filter(t=>t.items.length>1||rows.length<3)
 const upright=longest(rows)
 if(axis==='y')return upright
 const most=rows.reduce((a,b)=>!a||b.items.length>a.items.length?b:a,null)
 let columns=tracks(upright?upright.run.flatMap(t=>t.items):most?.items||[],'x')
 if(columns.some(t=>t.items.length>1))columns=columns.filter(t=>t.items.length>1||columns.length<3)
 return longest(columns)
}

// Rows of windows, and one more storey below them for the door and the shop. A
// shop is high: it only counts twice when two rows of its own stand in it.
function floors(o){
 const rows=rhythm(o,'y'),stand=openings(o).filter(p=>p.role!=='sign')
 if(!rows)return clamp(tracks(stand,'y').length,1,6)
 const {run,pitch}=rows,edge=run.at(-1).hi,below=(1-edge)/pitch,above=run[0].lo/pitch
 let own=0,end=-1
 for(const p of stand.filter(p=>p.y>=edge-.01).sort((a,b)=>a.y-b.y)){if(p.y>end-.01)own++;end=Math.max(end,p.y+p.h)}
 const under=below<.75?0:Math.max(1,own,below>2.7?Math.round((below-.35)/1.2):1)
 return clamp(run.length+under+(above>1.35?Math.round(above-.6):0),1,40)
}
// The same storeys as the buildings of the app: a higher ground floor, then even
// ones.
function storey(){
 const s=root.AtlasBuildings?.spec({buildingType:'officetel'})
 return s?[s.base,s.step]:[4000,3050]
}
const heightOf=count=>{const [first,next]=storey();return round(first+next*(count-1))}
const floorsOf=height=>{const [first,next]=storey();return clamp(Math.round((height-first)/next)+1,1,40)}
// The storeys of a picture whose size is not known yet. What counts as a door
// or a sign depends on the size, so go round until both agree.
function storeys(o){
 const {x,y}=base(o),plain={...o,kind:'building',stretch:undefined,crossStretch:undefined}
 const rows=tracks(o.details.filter(d=>d.w<.6&&d.h<.6),'y').filter(t=>t.items.length>1).length
 let count=Math.max(1,rows)
 for(const seen=new Set();!seen.has(count);){
  seen.add(count)
  const heightMm=heightOf(count)
  count=floors({...plain,heightMm,widthMm:heightMm*x/y})
 }
 return count
}

// Where the wall begins: under the eaves, and under a cornice or the edge of the
// roof that runs along there.
function wallTop(o){
 let low=root.AtlasExtrude.eaves(o.profile)
 if(low>.9)low=0
 for(const d of o.details.slice().sort((a,b)=>a.y-b.y))if(d.w>.9&&d.y<=low+.02&&d.y+d.h>low&&d.y+d.h<low+.1)low=d.y+d.h
 return low
}
// Whether something between the windows, like a stair, would be cut by two bays.
function cuts(o,run,startMm,bay){
 const size=base(o).x,all=run.flatMap(t=>t.items),top=Math.min(...all.map(p=>p.y)),bottom=Math.max(...all.map(p=>p.y+p.h))
 const near=o.details.filter(d=>d.w*size<=bay&&d.h>.01&&d.y<bottom&&d.y+d.h>top)
 return run.some((_,i)=>i&&near.some(d=>d.x*size<startMm+i*bay-60&&(d.x+d.w)*size>startMm+i*bay+60))
}
// Windows that keep a rhythm of their own, as the glass of a shop does, row by
// row: [left, right] in millimetres with their frames.
function apart(o,found){
 const size=base(o).x,known=new Set(found.all.flatMap(t=>t.items.map(p=>p.index)))
 return tracks(openings(o).filter(p=>p.role==='window'&&!known.has(p.index)),'y').map(t=>t.items.map(p=>{
  const {x,w}=o.details[p.frame??p.index]
  return [x*size,(x+w)*size]
 }).sort((a,b)=>a[0]-b[0])).filter(row=>row.length>1)
}
// How unequal their gaps get when these bays repeat. 0 is even, .7 twice as wide.
function uneven(rows,startMm,bay,count){
 const end=startMm+count*bay
 return Math.max(0,...rows.map(row=>{
  const near=row.filter(([l,r])=>r>startMm+1&&l<end-1),bays=Array.from({length:count},(_,i)=>near.filter(([l,r])=>l>=startMm+i*bay-1&&r<=startMm+(i+1)*bay+1))
  if(!near.length)return 0
  if(!bays.some(b=>b.length)){
   // None repeats: they grow with the wall, the ones in the middle the most.
   const grown=row.map(([l,r])=>r-l+Math.max(0,Math.min(r,end)-Math.max(l,startMm)))
   return 1.5*Math.log(Math.max(...grown)/Math.min(...grown))
  }
  // One of them repeats and its neighbour stays: the last gap is what is left over.
  if(sum(bays.map(b=>b.length))<near.length)return 3
  const gaps=row.slice(1).map((p,i)=>p[0]-row[i][1]).sort((a,b)=>a-b),usual=gaps[gaps.length>>1]
  return Math.max(0,...bays.map((b,i)=>{
   const j=(i+1)%count,next=bays[j]
   return b.length&&next.length?Math.abs(Math.log((startMm+(i+1)*bay-b.at(-1)[1]+next[0][0]-startMm-j*bay+100)/(Math.max(0,usual)+100))):0
  }))
 }))
}
// Lay a zone of `count` bays over the run, on the 100 mm grid. It may move a
// little so that no door stands in it, no sign is printed twice and the edge of
// the roof stays out.
function lay(o,axis,pitch,run,{door=1000,sign=500,rows=[]}={}){
 const size=base(o)[axis],[at,len]=keys[axis],count=run.length,usual=round(count*pitch*size)
 if(usual/count<step)return null
 const middle=(run[0].mid+run.at(-1).mid)/2*size,reach=.45*pitch*size,top=axis==='y'?wallTop(o)*size:0
 const others=openings(o).filter(p=>p.role!=='window').map(p=>({role:p.role,lo:p[at]*size,hi:(p[at]+p[len])*size}))
 // A door that stands there once may well reach in by the width of its frame.
 const slack=door<1000?60:1
 const place=(length,shops)=>{
  const bay=length/count,ideal=middle-length/2
  let best=null
  for(let s=Math.max(0,round(ideal-reach));s<=ideal+reach&&s+length<=size;s+=step){
   const room=Math.min(...run.map((t,i)=>Math.min(t.lo*size-s-i*bay,s+(i+1)*bay-t.hi*size)))
   if(room<0)continue
   const harm=sum(others.filter(p=>p.lo<s+length-slack&&p.hi>s+slack).map(p=>p.role==='door'?door:
    p.lo>=s&&p.hi<=s+length&&Math.floor((p.lo-s)/bay)===Math.floor((p.hi-s-1)/bay)?sign:2))+(axis==='x'&&cuts(o,run,s,bay)?12:0)
   const cost=harm*1e4+Math.abs(s-ideal)-Math.min(room,150)+8*Math.max(0,top-s)+(shops?2000*uneven(rows,s,bay,count)+Math.abs(length-usual):0)
   if(!best||cost<best.cost)best={cost,harm,startMm:s,endMm:s+length}
  }
  return best
 }
 const plain=place(usual)
 if(!plain||!rows.length||uneven(rows,plain.startMm,usual/count,count)<.6)return plain
 // A slightly wider or narrower zone often ends in the wall between two shop windows.
 let best=null
 for(let length=round(.9*usual);length<=1.1*usual;length+=step){
  const zone=place(length,true)
  if(zone&&(!best||zone.cost<best.cost))best=zone
 }
 return best&&best.harm<=plain.harm?best:plain
}
// Where nothing has an edge, stretching does not show: the glass between two
// posts, the plain part of a wall.
function plainZone(o,axis,low=0){
 const size=base(o)[axis],[at,len]=keys[axis],k=axis==='x'?0:1
 const edges=[low,1,...o.profile.map(p=>p[k]),...o.details.flatMap(d=>[d[at],d[at]+d[len]])].filter(n=>n>=low&&n<=1).sort((a,b)=>a-b)
 let from=low+.25*(1-low),to=low+.75*(1-low),most=.12
 for(let i=1;i<edges.length;i++)if(edges[i]-edges[i-1]>most&&!(edges[i-1]===low&&edges[i]===1)){
  most=edges[i]-edges[i-1];from=edges[i-1];to=edges[i]
 }
 // Something stays at both ends, otherwise there is nothing to hold on to.
 const startMm=Math.max(Math.ceil(from*size/step-1e-6)*step,Math.min(step,size-2*step))
 const endMm=Math.min(Math.floor(to*size/step+1e-6)*step,size-step)
 return startMm>=0&&endMm-startMm>=step?{startMm,endMm}:null
}
// A house without a beat still has a wall. Roofs run straight over it and doors
// stand in it once (see extrude.js), so here only the parts below the eaves
// count, and across the front a door is no obstacle.
const below=(o,low)=>openings(o).filter(p=>p.y+p.h/2>low).map(p=>{const {x,y,w,h}=o.details[p.frame??p.index];return {...p,x,y,w,h}})
const onGrid=(a,b,size)=>{
 const startMm=Math.max(step,Math.ceil(a*size/step-1e-6)*step),endMm=Math.min(size-step,Math.floor(b*size/step+1e-6)*step)
 return {startMm,endMm,room:endMm-startMm}
}
// One row of windows is a storey, one column of them a bay: another one can be
// added as long as there is wall enough around it.
function lone(o,axis,low){
 const size=base(o)[axis],found=below(o,low),y=axis==='y',[least,usual,most]=y?[1900,storey()[1],4600]:[1800,3000,5200]
 const list=y?found:found.filter(p=>p.role==='window'),all=tracks(list,axis)
 if(!y&&(all.length>1||list.length<2))return null
 const wall=y?[low,1]:sides(o)
 let best=null
 for(const [i,t] of all.entries()){
  if(t.items.some(p=>p.role!=='window'))continue
  const rest=all.filter((_,j)=>j!==i),over=Math.max(wall[0],...rest.filter(q=>q.mid<t.mid).map(q=>q.hi)),next=Math.min(wall[1],...rest.filter(q=>q.mid>t.mid).map(q=>q.lo))
  // A strip of the wall stays at both ends.
  const edge=y?0:.12*(wall[1]-wall[0]),from=(over===wall[0]?over+edge:over)*size,to=(next===wall[1]?next-edge:next)*size
  const up=t.lo*size-from,down=to-t.hi*size,high=t.size*size,bay=round(Math.min(up+high+down-step,most,Math.max(usual,1.5*high)))
  if(up<0||down<0||bay<least||bay<1.2*high)continue
  // The grid must not cut the window.
  const at=round(t.lo*size-(bay-high)*up/Math.max(1,up+down)),first=Math.max(step,Math.ceil((t.hi*size-bay)/step-.01)*step),final=Math.min(size-step-bay,Math.floor(t.lo*size/step+.01)*step)
  if(first>final)continue
  const startMm=clamp(at,first,final)
  const worth=t.items.length-.1*i
  if(!best||worth>best.worth)best={worth,startMm,endMm:startMm+bay}
 }
 return best&&{startMm:best.startMm,endMm:best.endMm}
}
// The walls below the roof, from side to side.
function sides(o){
 const low=root.AtlasExtrude.eaves(o.profile),x=o.profile.filter(p=>p[1]>=low-1e-6).map(p=>p[0])
 return [Math.min(...x),Math.max(...x)]
}
// The plain wall between two windows, else beside them: that is where nobody
// sees that it grew.
function wallZone(o,axis,low){
 const size=base(o)[axis],[at,len]=keys[axis],x=axis==='x',found=below(o,low)
 const block=found.filter(p=>!x||p.role==='window').map(p=>[p[at],p[at]+p[len]]).sort((a,b)=>a[0]-b[0]).reduce((all,[l,r])=>{
  const last=all.at(-1)
  if(last&&l<last[1]+.002)last[1]=Math.max(last[1],r)
  else all.push([l,r])
  return all
 },[])
 const [from,to]=x?sides(o):[low,1],doors=found.filter(p=>p.role==='door'),spans=[]
 if(!block.length&&(!x||!doors.length))return null
 if(!block.length)spans.push([from+.15*(to-from),to-.15*(to-from),1])
 else{
  const third=n=>n/3,[first]=block[0],last=block.at(-1)[1]
  // Above the windows the wall grows best, a cornice keeps its place on top.
  spans.push(x?[from+third(first-from),first,.4]:[from+Math.max(step/size,.25*(first-from)),first,1])
  for(let i=1;i<block.length;i++){
   const [a,b]=[block[i-1][1],block[i][0]]
   spans.push([a,b,x&&doors.some(p=>p.x<b&&p.x+p.w>a)?1.5:1])
  }
  if(x)spans.push([last,to-third(to-last),.4])
  else if((1-last)*size>400)spans.push([last,1-.25*(1-last),.4])
 }
 // A pilaster or a string course ends such a stretch of wall.
 const used=new Set(found.map(p=>p.frame??p.index)),trims=o.details.filter((d,i)=>!used.has(i)&&(x?d.h>.5&&d.w<.97:d.w>.5&&d.h<.97)&&d.y+d.h/2>low)
 let best=null
 for(const least of [Math.max(x?200:300,.03*size),step])if(!best)for(const [a,b,weight] of spans){
  const cuts=[a,...trims.flatMap(d=>[d[at],d[at]+d[len]]).filter(n=>n>a&&n<b).sort((p,q)=>p-q),b]
  for(let i=1;i<cuts.length;i++){
   if(trims.some(d=>Math.min(d.w,d.h)<.05&&d[at]<=cuts[i-1]+1e-9&&d[at]+d[len]>=cuts[i]-1e-9))continue
   const zone=onGrid(cuts[i-1],cuts[i],size),worth=zone.room*weight
   if(zone.room>=least&&(!best||worth>best.worth))best={...zone,worth}
  }
 }
 return best&&{startMm:best.startMm,endMm:best.endMm}
}
// A first proposal for one direction. The windows in the middle repeat; the
// corners, the storey with the door and the sign, and the roof stay.
function propose(o,axis){
 const baseMm=base(o)[axis],found=rhythm(o,axis),low=wallTop(o),house=o.kind==='building'
 let best=null
 if(found){
  const {run,pitch}=found,n=run.length,rows=Math.max(...run.map(t=>t.items.length)),windows=run.flatMap(t=>t.items)
  // Under several storeys the door stands on its own ground. Beside the only
  // row of windows it would be in the way.
  const free=axis==='x'&&house&&(n>2||rows>1)&&!openings(o).some(p=>p.role==='door'&&windows.filter(q=>q.y<p.y+p.h&&q.y+q.h>p.y).length>1)
  const costs=axis==='x'&&house?{door:free?3:1000,sign:3,rows:apart(o,found)}:{}
  for(let i=0;i<n;i++)for(let j=i;j<n;j++){
   const part=run.slice(i,j+1),zone=lay(o,axis,pitch,part,costs)
   if(!zone||zone.harm>=500)continue
   const corner=axis==='x'&&n>2?(i>0)+(j<n-1):0
   const worth=(j-i+1)*10+corner*11-zone.harm-4*Math.abs((part[0].mid+part.at(-1).mid)/2-.5)
   if(!best||worth>best.worth)best={...zone,worth,bays:j-i+1}
  }
 }
 if(!best&&house){const zone=lone(o,axis,low);best=zone&&{...zone,bays:1}}
 if(best){
  const {startMm,endMm,bays}=best
  return {axis,startMm,endMm,baseMm,repeatDetails:true,bays}
 }
 const zone=house&&wallZone(o,axis,low)||plainZone(o,axis,axis==='y'&&house?low:0)
 return zone&&{axis,...zone,baseMm,bays:1}
}
// The number of equal bays in a zone that was drawn by hand. With 1 the whole
// zone repeats as it is.
function baysIn(o,axis,startMm,endMm){
 const size=base(o)[axis],inside=(rhythm(o,axis)?.all||[]).filter(t=>t.lo*size>=startMm-1&&t.hi*size<=endMm+1)
 const n=inside.length,bay=(endMm-startMm)/n
 return n>1&&n<=24&&inside.every((t,i)=>t.lo*size>=startMm+i*bay-1&&t.hi*size<=startMm+(i+1)*bay+1)&&!(axis==='x'&&cuts(o,inside,startMm,bay))?n:1
}
// Places where the edge of a zone snaps: between two windows, and half a gap
// beside the first and the last one.
function gaps(o,axis){
 const size=base(o)[axis],found=rhythm(o,axis),out=new Set()
 const all=found?found.all:tracks(openings(o),axis)
 for(let i=1;i<all.length;i++)if(all[i].lo>=all[i-1].hi)out.add(round((all[i-1].hi+all[i].lo)/2*size))
 if(found)for(const n of [found.run[0].mid-found.pitch/2,found.run.at(-1).mid+found.pitch/2])out.add(round(n*size))
 return [...out].filter(n=>n>0&&n<size).sort((a,b)=>a-b)
}

// How far back it goes, as long as nobody has said.
const deep=(kind,widthMm)=>kind==='building'?clamp(round(widthMm*.75),3000,11000):clamp(round(widthMm*.35),200,2000)
// Nobody knows the size of a building in a photo, but its storeys can be counted.
// Anything else is measured against the person beside it.
function measure(o,ratio,kind,count){
 const heightMm=kind==='building'?heightOf(count):round(clamp(ratio>=.3?Math.min(2600,4200/ratio):4000,300,6000))
 const widthMm=clamp(round(heightMm*ratio),kind==='building'?1000:200,120000)
 return {...o,widthMm,heightMm,depthMm:deep(kind,widthMm)}
}
// Rows of windows, or a door with a window or a sign, make a building.
function guess(o,ratio){
 const probe=measure({...o,kind:'building',stretch:undefined,crossStretch:undefined},ratio,'building',2),found=openings(probe)
 const windows=found.filter(p=>p.role==='window').length,rows=rhythm(probe,'y'),columns=rhythm(probe,'x')
 if(rows?.run.length>1&&windows>=4||columns&&windows>=3)return 'building'
 return found.some(p=>p.role==='door')&&found.length>1?'building':'facility'
}
const names={building:'내 건물',facility:'내 시설물',space:'내 바닥'}
// Everything a drawing needs before anybody has answered a question.
// What covers the front down to the eaves is the roof. The slopes behind it are
// not in the picture, they have the same colour.
function roof(o){
 const low=root.AtlasExtrude.eaves(o.profile)
 if(low<.06||low>.9)return null
 const cover=o.details.filter(d=>d.w>.6&&d.y<.02&&d.y+d.h>.7*low&&d.y+d.h<1.4*low).at(-1)
 return cover&&!matches(cover.color,o.color)?cover.color:null
}
function prepare(front,{kind,floors:count}={}){
 const {ratio,profile,color,details}=front
 const o={nameKo:'',widthMm:3000,heightMm:3000,depthMm:3000,profile,color,details}
 const type=kind||guess(o,ratio)
 const plain=measure(o,ratio,type,1),storeys_=type==='building'?count||storeys(plain):1
 let next=measure(plain,ratio,type,storeys_)
 next.nameKo=names[type]
 if(type==='building')next.kind='building'
 if(type!=='space'){
  const tiles=roof(next)
  next=zones(next)
  if(tiles)next.faces={top:{color:tiles,details:[]}}
 }
 return {model:next,floors:storeys_}
}
// Lay both proposals into a drawing. x comes first, as the file format wants it.
function zones(o){
 const {stretch:_a,crossStretch:_b,...rest}=o,x=propose(rest,'x'),y=propose(rest,'y'),list=[x,y].filter(Boolean)
 return {...rest,...(list[0]&&{stretch:list[0]}),...(list[1]&&{crossStretch:list[1]})}
}

// A sign shines in its own colour, a window in the light of the room behind it.
const shineOf=(d,role)=>role==='sign'&&Math.max(...rgb(d.color))>110?d.color:true
// What comes in from the side at the height of the street is more likely a car
// or a tree than a window or a door. A person can still light it.
const before=(p,o)=>o.kind==='building'&&p.role!=='sign'&&!p.shop&&(p.x<.006||p.x+p.w>.994)&&(1-p.y-p.h/2)*base(o).y<3800
// all | some | none, for the front and for the sides that have windows.
function light(o,mode,seed=0){
 const next=(details,found)=>details.map((d,index)=>{
  const {lit,...rest}=d,p=found.find(q=>q.index===index)
  if(!p||mode==='none'||mode==='some'&&before(p,o))return rest
  // Somebody is always in the shop.
  const noise=Math.sin((index+1)*12.9898+(seed+1)*78.233)*43758.5453
  return mode==='all'||p.role!=='window'||p.shop||noise-Math.floor(noise)<.46?{...rest,lit:shineOf(d,p.role)}:rest
 })
 const out={...o,details:next(o.details,openings(o))}
 for(const key of ['left','right','back'])if(o.faces?.[key]){
  const side={...o,...o.faces[key],widthMm:key==='back'?o.widthMm:o.depthMm,stretch:undefined,crossStretch:undefined}
  out.faces={...out.faces,[key]:{...o.faces[key],details:next(o.faces[key].details,openings(side))}}
 }
 return out
}
root.AtlasBays={roof,openings,tracks,rhythm,floors,storeys,heightOf,floorsOf,propose,plainZone,baysIn,gaps,measure,deep,guess,prepare,zones,shineOf,light,base,band}
})(typeof window!=='undefined'?window:globalThis)
