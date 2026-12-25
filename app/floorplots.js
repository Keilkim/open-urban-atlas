// From a picture of a floor to its plots: rectangles of one colour that lie on
// each other. A path runs on under what stands on it, a pond lies on its rim, a
// round bed counts as one plot. Reads a small copy of the pixels on this device
// and keeps none of them.
(function(root){
'use strict'
const cells=72,fine=5,most=24,none=255
// Plots that were only drawn with a pencil still have to be told apart.
const pencil=['#94bb79','#e6c998','#b7c3c9','#c79b72']

// The rectangle of cells with the largest sum.
function largest(score,w,h){
 const line=new Float32Array(w)
 let best=null
 for(let t=0;t<h;t++){
  line.fill(0)
  for(let b=t;b<h;b++)for(let x=0,sum=0,from=0;x<w;x++){
   line[x]+=score[b*w+x]
   if(sum<=0){sum=0;from=x}
   sum+=line[x]
   if(!best||sum>best.sum)best={sum,l:from,r:x+1,t,b:b+1}
  }
 }
 return best
}
const area=p=>(p.r-p.l)*(p.b-p.t)
// Large plots lie below small ones.
function lay(list,ground,w,h){
 const now=new Uint8Array(w*h).fill(ground)
 for(const p of list.slice().sort((a,b)=>area(b)-area(a)))for(let y=p.t;y<p.b;y++)now.fill(p.tone,y*w+p.l,y*w+p.r)
 return now
}
// The few colours a picture is made of.
function palette({data},size,F){
 const tones=[]
 let left=Array.from({length:size},(_,i)=>i).filter(i=>data[4*i+3]>=48)
 const all=left.length
 while(tones.length<10&&left.length>all*.012){
  const tone=F.dominant(data,left),rest=left.filter(i=>F.far(data,4*i,tone,0)>=30)
  if(rest.length===left.length)break
  if(!tones.some(t=>F.far(t,0,tone,0)<24))tones.push(tone)
  left=rest
 }
 return tones
}
function nearest(data,i,tones){
 if(data[4*i+3]<48)return none
 let best=0,least=Infinity
 for(let k=0;k<tones.length;k++){
  const t=tones[k],d=(data[4*i]-t[0])**2+(data[4*i+1]-t[1])**2+(data[4*i+2]-t[2])**2
  if(d<least){least=d;best=k}
 }
 return best
}
// What pencil lines enclose on a sheet of paper.
function drawn({width:W,height:H,data},paper,F){
 const strokes=new Uint8Array(W*H)
 for(let i=0;i<strokes.length;i++)if(data[4*i+3]>=48&&F.far(data,4*i,paper,0)>34)strokes[i]=1
 const free=F.closed(strokes,W,H,2).map(v=>v?0:1),[,...rooms]=F.parts(free,W,H)
 return rooms.filter(p=>p.area>W*H*.004&&p.area>.5*area(p)).slice(0,most).map((p,i)=>({x:p.l/W,y:p.t/H,w:(p.r-p.l)/W,h:(p.b-p.t)/H,color:pencil[i%pencil.length]}))
}

function read(photo,corners){
 const F=root.AtlasFacade,St=root.AtlasStraighten,ratio=St.ratio(corners,photo.width,photo.height)
 const w=Math.max(8,Math.round(ratio>=1?cells:cells*ratio)),h=Math.max(8,Math.round(ratio>=1?cells/ratio:cells)),size=w*h
 const W=w*fine,H=h*fine,flat=St.flatten(photo,corners,W,H),{data}=flat
 const tones=palette(F.shrink(flat,Math.max(w,h)),size,F)
 if(!tones.length)return {ratio,color:'#d9cfbf',details:[]}
 // Every cell has the colour of most of its pixels, so no blurred edge becomes
 // a plot of its own.
 const exact=new Uint8Array(W*H),label=new Uint8Array(size)
 for(let i=0;i<exact.length;i++)exact[i]=nearest(data,i,tones)
 const votes=new Uint8Array(256),count=new Uint32Array(tones.length)
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  votes.fill(0)
  let best=none
  for(let j=0;j<fine;j++)for(let i=0;i<fine;i++){const k=exact[(y*fine+j)*W+x*fine+i];if(++votes[k]>votes[best]||best===none)best=k}
  label[y*w+x]=best
  if(best!==none)count[best]++
 }
 const masks=tones.map((_,k)=>label.map(v=>v===k?1:0)),whole=masks.map(m=>F.filled(m,w,h)),held=whole.map(m=>m.reduce((n,v)=>n+v,0))
 // What encloses everything lies below everything.
 const ground=held.map((n,k)=>k).sort((a,b)=>(held[b]>size*.97)-(held[a]>size*.97)||count[b]-count[a])[0],base=tones[ground]
 // The rest is no more than lines: a plan on paper.
 if(F.luma(base)>195&&count[ground]>size*.8){
  const details=drawn(flat,base,F)
  if(details.length)return {ratio,color:F.hex(base),details,drawn:true}
 }
 const region=new Uint32Array(size),sizes=[0]
 for(const m of masks)for(const p of F.parts(m,w,h)){for(const i of p.pixels)region[i]=sizes.length;sizes.push(p.area)}
 const limit=Math.max(6,size*.0035),given=new Uint8Array(size),score=new Float32Array(size)
 // How to look for the next plot of a colour. A rim may go below what it
 // encloses, else what is right already counts against it, and `only` one part
 // of the colour counts where several would run into each other.
 const way=tones.map(()=>({rim:true,only:0}))
 let list=[],now=lay(list,ground,w,h),top=[]
 for(let round=0;round<120&&list.length<most;round++){
  for(let k=0;k<tones.length;k++)if(!top[k]){
   const {rim,only}=way[k]
   let open=0
   for(let i=0;i<size;i++){
    const v=label[i],right=now[i]===v
    score[i]=v===none?0:v===k?right||given[i]||only&&region[i]!==only?0:(open++,1):rim&&whole[k][i]?0:right?-1:-.15
   }
   top[k]=open<limit?{sum:0}:{...largest(score,w,h),tone:k}
  }
  const best=top.reduce((a,b)=>b.sum>a.sum?b:a)
  if(best.sum<limit)break
  const trial=[...list,best],after=lay(trial,ground,w,h),won=new Map()
  let gain=0,lost=0
  for(let i=0;i<size;i++){
   const was=now[i]===label[i],is=after[i]===label[i]
   gain+=is-was
   if(was&&!is)lost++
   if(is&&!was&&label[i]===best.tone)won.set(region[i],(won.get(region[i])||0)+1)
  }
  const wide=best.r-best.l,high=best.b-best.t,large=[...won].filter(([id,n])=>n>=.1*sizes[id]).sort((a,b)=>b[1]-a[1]),mine=way[best.tone]
  // What lies side by side with a gap stays apart.
  if(large.length>1&&!mine.only&&lost>.04*area(best)){
   mine.only=large[0][0];top[best.tone]=null
   continue
  }
  // Lines on the ground are no plots, unless they are paths from end to end, and
  // the slivers left around something round are none either.
  if(gain>=limit&&large.length&&(Math.min(wide,high)>1||wide>.9*w||high>.9*h)){
   list=trial;now=after;top=[]
   for(const m of way)Object.assign(m,{rim:true,only:0})
   continue
  }
  top[best.tone]=null
  if(mine.rim){Object.assign(mine,{rim:false,only:0});continue}
  Object.assign(mine,{rim:true,only:0})
  for(let y=best.t;y<best.b;y++)for(let x=best.l;x<best.r;x++)if(label[y*w+x]===best.tone)given[y*w+x]=1
 }
 list.sort((a,b)=>area(b)-area(a))
 // The cells found the plots, the pixels know where exactly they end.
 const edge=(p,from,size_,at)=>{
  const [lo,hi]=[Math.max(0,from-fine-1),Math.min(size_,from+fine+1)],first=at==='l'||at==='t',across=at==='l'||at==='r'
  const [a,b]=(across?[p.t,p.b]:[p.l,p.r]).map((v,i)=>v*fine+(i?-2:2)),line=[]
  for(let n=lo;n<hi;n++){let sum=0;for(let m=a;m<b;m++)sum+=exact[across?m*W+n:n*W+m]===p.tone?1:-1;line.push(sum)}
  let best=from,most_=-Infinity
  for(let n=lo;n<=hi;n++){
   const own=(first?line.slice(n-lo):line.slice(0,n-lo)).reduce((s,v)=>s+v,0)-(n===from?0:.5)
   if(own>most_){most_=own;best=n}
  }
  const v=best/size_
  return v<.012?0:v>.988?1:v
 }
 const tidy=n=>Math.round(n*1e4)/1e4
 const details=list.map(p=>{
  const l=edge(p,p.l*fine,W,'l'),r=edge(p,p.r*fine,W,'r'),t=edge(p,p.t*fine,H,'t'),b=edge(p,p.b*fine,H,'b'),own=[]
  for(let y=p.t*fine;y<p.b*fine;y++)for(let x=p.l*fine;x<p.r*fine;x++)if(exact[y*W+x]===p.tone)own.push(y*W+x)
  return {x:tidy(l),y:tidy(t),w:tidy(r-l),h:tidy(b-t),color:F.hex(F.dominant(data,own))}
 }).filter(d=>d.w>.004&&d.h>.004)
 // The line around a plot is no plot of its own.
 const covers=(a,b)=>a.x<b.x+.02&&a.y<b.y+.02&&a.x+a.w>b.x+b.w-.02&&a.y+a.h>b.y+b.h-.02
 return {ratio,color:F.hex(base),details:details.filter((d,i)=>!details.some((c,j)=>j>i&&covers(c,d)))}
}
root.AtlasFloorPlots={read}
})(typeof window!=='undefined'?window:globalThis)
