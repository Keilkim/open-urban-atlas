// Photos of the other sides, and drawings to try the dialog with. The pixels
// stay in this page: only an analysis the person starts may read the JPEGs.
window.AtlasPhotos=(()=>{
'use strict'
const Facility=window.AtlasFacility,most=24
const path=(d,cube='M14 2 25 7.500V18.500L14 24 3 18.500V7.500ZM3 7.500 14 13l11-5.500M14 13v11')=>'<svg viewBox="0 0 28 26" aria-hidden="true"><path d="'+cube+'"/><path class="face" d="'+d+'"/></svg>'
// Nobody sees the back of a cube. An arrow comes from behind.
const shapes={left:path('M3 7.500 14 13V24L3 18.500Z'),right:path('M14 13 25 7.500V18.500L14 24Z'),top:path('M14 2 25 7.500 14 13 3 7.500Z'),
 back:path('M17.500 10.500 25.200 9.100 23.300 7.200 27.200 3.300 24.700.800 20.800 4.700 18.900 2.800Z','M11 8.500 19.500 12.750V20.500L11 24.500 2.500 20.500V12.750ZM2.500 12.750 11 17l8.500-4.250M11 17v7.500')}
// The wall of that side, found and laid flat like the front: the door stands on the
// ground and the street stays out. A roof is seen from above, it fills its photo.
// The straightened wall is all that is kept of the picture.
function wall(side,canvas){
 const F=window.AtlasFacade,St=window.AtlasStraighten,{width,height}=canvas
 const pixels=canvas.getContext('2d',{willReadFrequently:true}).getImageData(0,0,width,height),seen=side==='top'?null:F.look(pixels)
 const {color,details}=seen?F.read(pixels,seen,{most}):window.AtlasTrace.analyze(pixels)
 const ratio=seen?.found?St.ratio(seen.corners,width,height):width/height,w=Math.max(1,Math.round(512*Math.min(1,ratio))),h=Math.max(1,Math.round(512*Math.min(1,1/ratio)))
 const flat=document.createElement('canvas')
 flat.width=w;flat.height=h
 if(seen?.found)flat.getContext('2d').putImageData(new ImageData(St.flatten(pixels,seen.corners,w,h).data,w,h),0,0)
 else flat.getContext('2d').drawImage(canvas,0,0,w,h)
 return {canvas:flat,surface:{color,details:details.slice(0,most)}}
}
const jpeg=canvas=>{
 const flat=document.createElement('canvas')
 flat.width=canvas.width;flat.height=canvas.height
 const ctx=flat.getContext('2d')
 ctx.fillStyle='#fff';ctx.fillRect(0,0,flat.width,flat.height);ctx.drawImage(canvas,0,0)
 return flat.toDataURL('image/jpeg',.9).split(',')[1]
}
// Small slots for the sides. `change(side,surface|null)` puts the colours and
// large shapes of a side into the drawing.
function attach(host,{thumbnail,change,warn}){
 const slots=new Map()
 for(const [side,label] of Object.entries(Facility.faces)){
  const row=document.createElement('div')
  row.className='faceSlot'
  row.innerHTML='<input hidden type="file" accept="image/jpeg,image/png,image/webp" data-face-file="'+side+'">'+
   '<button data-face="'+side+'"><span class="swatch">'+shapes[side]+'</span><b>'+label+'</b></button>'+
   '<button class="clear" data-clear-face="'+side+'" aria-label="'+label+' 사진 지우기" hidden>×</button>'
  const [input,button,clear]=row.children
  const slot={side,label,input,button,clear,swatch:button.firstChild,canvas:null,token:null}
  slots.set(side,slot)
  button.onclick=()=>input.click()
  input.onchange=()=>{const file=input.files[0];input.value='';if(file)add(side,file)}
  clear.onclick=()=>{slot.canvas=null;change(side,null);button.focus()}
  host.append(row)
 }
 async function add(side,file){
  const slot=slots.get(side)
  if(!slot)return
  const token=slot.token=Symbol()
  slot.button.disabled=true
  warn()
  try{
   const picture=await thumbnail(file,side==='top'?512:1200)
   if(slot.token!==token)return
   const {canvas,surface}=wall(side,picture)
   slot.canvas=canvas
   change(side,surface)
  }catch(error){if(slot.token===token)warn(slot.label+' · '+error.message)}
  finally{if(slot.token===token){slot.token=null;slot.button.disabled=false}}
 }
 // Show what the drawing has. An undo also takes a side away again.
 function sync(faces={}){
  for(const {side,label,button,clear,swatch,token} of slots.values()){
   const face=faces[side],shown=face?JSON.stringify(face):''
   clear.hidden=!face
   button.setAttribute('aria-label',label+(face?' 사진 바꾸기':' 사진 고르기'))
   button.disabled=!!token
   if(swatch.dataset.face===shown)continue
   swatch.dataset.face=shown
   const rect=(x,y,w,h,c)=>'<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" fill="'+c+'"/>'
   swatch.innerHTML=face?'<svg viewBox="0 0 1 1" preserveAspectRatio="none" aria-hidden="true">'+rect(0,0,1,1,face.color)+face.details.map(d=>rect(d.x,d.y,d.w,d.h,d.color)).join('')+'</svg>':shapes[side]
  }
 }
 return {add,sync,jpeg,
  clear(){for(const slot of slots.values()){slot.canvas=slot.token=null;slot.button.disabled=false}},
  get pending(){return [...slots.values()].some(s=>s.token)},
  entries:(faces={})=>[...slots.values()].filter(s=>s.canvas&&faces[s.side]).map(s=>({face:s.side,data:jpeg(s.canvas)}))}
}
// A picture of a front to try the dialog with, painted here.
function sample(){
 const canvas=document.createElement('canvas'),W=canvas.width=900,H=canvas.height=1120,ctx=canvas.getContext('2d')
 const fill=(c,...box)=>{ctx.fillStyle=c;ctx.fillRect(...box)}
 const sky=ctx.createLinearGradient(0,0,0,H);sky.addColorStop(0,'#a9c9e6');sky.addColorStop(1,'#e9f1f6')
 ctx.fillStyle=sky;ctx.fillRect(0,0,W,H);fill('#a9adaf',0,1050,W,70);fill('#8f9497',0,1050,W,5)
 // The brick wall with its courses.
 fill('#b5664a',130,110,640,942)
 for(let y=122;y<1052;y+=12)fill('rgba(70,30,20,.10)',130,y,640,2)
 fill('#8c4630',118,96,664,26);fill('#d9c7ae',130,786,640,12)
 for(let r=0;r<4;r++)for(let c=0;c<4;c++){
  const x=178+c*150,y=168+r*152
  fill('#efe8dc',x,y,94,106);fill(['#3f5868','#47616f','#3b5262'][(r*2+c)%3],x+8,y+8,78,90)
  fill('rgba(255,255,255,.14)',x+8,y+8,30,90);fill('#efe8dc',x+44,y+8,6,90);fill('#cdbda5',x-6,y+106,106,8)
 }
 fill('#f4efe4',166,814,372,56);fill('#efe8dc',166,884,372,168)
 for(let i=0;i<3;i++){fill('#33474f',178+i*120,896,108,126);fill('rgba(255,255,255,.12)',178+i*120,896,36,126)}
 fill('#4a3226',600,868,116,184);fill('#7e98a3',618,886,80,92);fill('#d9b36a',694,966,8,22)
 ctx.fillStyle='#8c3b27';ctx.font='700 40px system-ui, sans-serif';ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText('동네 책방',352,844)
 return canvas
}
// Finished drawings to look at. No photo, no request.
function example(subject){
 const patch=(x,y,w,h,color,lit)=>({x,y,w,h,color,...(lit&&{lit})})
 const common={nameKo:'밤 조명 매점',profile:[[0,0],[1,0],[1,1],[0,1]],color:'#35776d',details:[]}
 if(subject==='space')return {...common,nameKo:'연못 정원',kind:'space',color:'#94bb79',
  widthMm:12000,heightMm:100,depthMm:9000,faces:{top:{color:'#94bb79',details:[
   patch(0,.35,1,.24,'#f4dbaf'),patch(.38,0,.18,1,'#f4dbaf'),
   patch(.32,.27,.3,.4,'#ddc9b7'),patch(.35,.32,.24,.3,'#65b8ca')]}}}
 return {...common,widthMm:3600,heightMm:2500,depthMm:1800,
  stretch:{axis:'x',baseMm:3600,startMm:400,endMm:2300},
  details:[patch(0,.04,1,.13,'#ffce68',true),patch(.075,.26,.54,.4,'#acded3',true),
   patch(.065,.66,.56,.06,'#ece1be'),patch(.72,.25,.21,.75,'#8abbb8')],
  lights:[[.16,.15],[.48,.15],[.84,.15]],
  lightSettings:[{color:'#ffc672',aimDeg:-25,reachMm:1700},null,{color:'#a9ddff',aimDeg:35,reachMm:2300}]}
}
return {attach,sample,example,jpeg}
})()
