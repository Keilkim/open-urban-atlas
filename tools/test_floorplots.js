'use strict'
// Reading the plots of a floor out of a picture: lawns, paths, ponds, a pencil
// plan. Pictures are painted here, pixel by pixel.
const assert=require('assert/strict'),path=require('path')
for(const f of ['tracing','extrude','facility','straighten','facade','floorplots'])require(path.join(__dirname,'../app',f+'.js'))
const {AtlasFloorPlots:Plots,AtlasStraighten:St,AtlasFacade:F,AtlasFacility:Facility}=globalThis

let seed=11
const random=()=>(seed=(seed*16807)%2147483647)/2147483647
function sheet(width,height,color){
 const data=new Uint8ClampedArray(width*height*4),at={width,height,data}
 const dot=(c,i,j)=>{if(i>=0&&j>=0&&i<width&&j<height)data.set([...c,255],4*(j*width+i))}
 at.fill=(c,x,y,w,h)=>{const p=F.rgb(c);for(let j=Math.round(y);j<y+h;j++)for(let i=Math.round(x);i<x+w;i++)dot(p,i,j);return at}
 at.disc=(c,x,y,r)=>{const p=F.rgb(c);for(let j=Math.floor(y-r);j<=y+r;j++)for(let i=Math.floor(x-r);i<=x+r;i++)if(Math.hypot(i-x,j-y)<=r)dot(p,i,j);return at}
 at.frame=(c,x,y,w,h,t)=>at.fill(c,x,y,w,t).fill(c,x,y+h-t,w,t).fill(c,x,y,t,h).fill(c,x+w-t,y,t,h)
 at.grain=n=>{for(let i=0;i<width*height;i++)if(data[4*i+3]){const d=(random()-.5)*2*n;for(let c=0;c<3;c++)data[4*i+c]+=d}return at}
 return color?at.fill(color,0,0,width,height):at
}
const read=(s,corners=St.whole())=>{
 const o=Plots.read(s,corners)
 // It becomes a floor the file format accepts.
 Facility.read({nameKo:'바닥',kind:'space',profile:[[0,0],[1,0],[1,1],[0,1]],color:o.color,details:[],faces:{top:{color:o.color,details:o.details}},widthMm:10000,heightMm:100,depthMm:8000})
 return o
}
const close=(d,[x,y,w,h],limit=.012)=>Math.max(Math.abs(d.x-x),Math.abs(d.y-y),Math.abs(d.w-w),Math.abs(d.h-h))<limit
const like=(color,want)=>F.far(F.rgb(color),0,F.rgb(want),0)<14
const has=(o,color,box,limit)=>assert(o.details.some(d=>like(d.color,color)&&close(d,box,limit)),`${color} ${box} in ${JSON.stringify(o.details)}`)
const lawn='#8db274',sand='#dcd3c2',water='#6fb7c9',wood='#b9793f'

// Two paths cross under a pond. Each is one plot from end to end, the pond lies
// on both and the decks on the lawn.
{
 const s=sheet(900,600,lawn).fill(sand,0,240,900,100).fill(sand,390,0,120,600).fill(water,320,200,260,180).fill(wood,50,60,150,90).fill(wood,700,430,150,90).grain(9),o=read(s)
 assert.equal(o.details.length,5,JSON.stringify(o.details))
 assert(like(o.color,lawn)&&Math.abs(o.ratio-1.5)<.01)
 has(o,sand,[0,.4,1,.1667]);has(o,sand,[390/900,0,120/900,1]);has(o,water,[320/900,200/600,260/900,180/600]);has(o,wood,[50/900,.1,150/900,.15])
 assert(o.details.findIndex(d=>like(d.color,water))>o.details.findLastIndex(d=>like(d.color,sand)),'the pond lies above the paths')
}
// The colour around everything lies below everything: beds in a paved square.
{
 const s=sheet(900,600,sand)
 for(const [x,y] of [[40,40],[480,40],[40,320],[480,320]])s.fill(lawn,x,y,380,240)
 const o=read(s.grain(6))
 assert(like(o.color,sand));assert.equal(o.details.length,4)
 has(o,lawn,[40/900,40/600,380/900,240/600])
}
// What stands in a row with gaps stays apart, a pool in its rim are two plots.
{
 const s=sheet(960,640,'#cfcac0')
 for(let i=0;i<6;i++)s.fill('#6f9a57',70+i*145,60,85,70)
 const o=read(s.fill('#98a4ac',500,260,380,300).fill(water,560,320,260,180).grain(7))
 assert.equal(o.details.filter(d=>like(d.color,'#6f9a57')).length,6)
 assert.equal(o.details.length,8)
 assert(o.details.findIndex(d=>like(d.color,water))>o.details.findIndex(d=>like(d.color,'#98a4ac')))
}
// Something round is one plot about as large, not a staircase. Lines of a court
// are none.
{
 const o=read(sheet(800,600,lawn).disc(water,400,300,150).grain(8))
 assert.equal(o.details.length,1);const [d]=o.details,share=d.w*800*d.h*600/(Math.PI*150**2)
 assert(share>.8&&share<1.15&&Math.abs(d.x+d.w/2-.5)<.02&&Math.abs(d.y+d.h/2-.5)<.02,JSON.stringify(d))
 const court=read(sheet(900,600,'#3f7f56').fill('#b1543c',90,80,720,440).frame('#f3f1ea',90,80,720,440,7).fill('#f3f1ea',447,80,7,440).grain(5))
 assert.equal(court.details.length,1);has(court,'#b1543c',[90/900,80/600,.8,440/600],.03)
}
// Pencil on paper: what the lines enclose, in colours that tell it apart.
{
 const s=sheet(900,660,'#fbfaf6'),ink='#4a4a4e'
 s.frame(ink,60,60,780,540,4)
 for(const [x,y,w,h] of [[60,60,280,200],[560,60,280,200],[60,380,280,220],[560,380,280,220],[400,280,100,90]])s.frame(ink,x,y,w,h,4)
 const o=read(s)
 assert.equal(o.drawn,true);assert.equal(o.details.length,5,JSON.stringify(o.details))
 assert(new Set(o.details.slice(0,4).map(d=>d.color)).size===4&&like(o.color,'#fbfaf6'))
 assert(o.details.some(d=>close(d,[400/900,280/660,100/900,90/660],.02)))
}
// A coloured plan with outlines gives its plots, not the lines around them.
{
 const s=sheet(800,800,'#ffffff').fill('#e9dcc0',48,48,704,704).frame('#333333',48,48,704,704,5)
 for(const [x,y] of [[90,90],[470,90],[90,470],[470,470]])s.fill('#a7cf8e',x,y,240,240).frame('#333333',x,y,240,240,5)
 const o=read(s)
 assert.equal(o.details.length,5,JSON.stringify(o.details));assert(!o.details.some(d=>like(d.color,'#333333')))
 has(o,'#e9dcc0',[.06,.06,.88,.88],.02)
}
// Seen from the side it is laid flat first.
{
 const flat=sheet(600,400,sand).fill(lawn,60,40,220,320).fill(water,340,100,200,200),corners=[[.2,.2],[.85,.12],[.95,.9],[.08,.82]]
 const s=sheet(900,700,'#555a60')
 for(let y=0;y<s.height;y++)for(let x=0;x<s.width;x++){
  const [u,v]=St.locate(corners,[(x+.5)/s.width,(y+.5)/s.height])
  if(u>=0&&v>=0&&u<1&&v<1){const p=4*(Math.floor(v*400)*600+Math.floor(u*600));s.data.set(flat.data.subarray(p,p+4),4*(y*s.width+x))}
 }
 const o=read(s,corners)
 assert.equal(o.details.length,2);has(o,lawn,[.1,.1,220/600,.8],.02);has(o,water,[340/600,.25,200/600,.5],.02)
}
// Nothing to see, very little to see, very much to see.
{
 assert.deepEqual(read(sheet(300,200,lawn)).details,[])
 assert.deepEqual(read(sheet(40,30)).details,[])
 read(sheet(3,900,lawn));read(sheet(900,3,sand));read(sheet(1,1,sand))
 const s=sheet(700,500,lawn)
 for(let i=0;i<160;i++)s.fill('#'+Array.from({length:3},()=>(40+Math.floor(random()*200)).toString(16).padStart(2,'0')).join(''),random()*660,random()*470,10+random()*90,10+random()*90)
 const o=read(s.grain(12))
 assert(o.details.length>3&&o.details.length<=24)
 assert(o.details.every((d,i)=>d.x>=0&&d.y>=0&&d.x+d.w<=1+1e-9&&d.y+d.h<=1+1e-9&&d.w>0&&d.h>0&&/^#[0-9a-f]{6}$/.test(d.color)))
}
console.log('PASS · paths under a pond, beds in a square, planters apart, round and pencilled plots, outlines left out, a slanted floor, odd pictures')
