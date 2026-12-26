// The blocks a sidewalk is paved with. Rows of blocks follow the length of the walk
// and are counted from one fixed point of the drawing, so that two pieces side by
// side carry on the same rows. The colour of a block comes from its place in them:
// it looks scattered, yet stays the same in every view and after every reload.
(function(root){
'use strict'
// Length and depth of a block in mm. `bond` shifts every other row by half a block.
// `mix` is the share of blocks in each tone, the rest has the colour of the ground.
const kinds={
 mixed:{length:600,depth:300,bond:true,mix:[['dark',.2],['light',.2],['white',.12]]},
 brick:{length:600,depth:300,bond:true,mix:[['dark',.2],['light',.22]]},
 slab:{length:1200,depth:600,bond:true,ends:true,mix:[['dark',.16],['light',.16]]},
 grass:{length:600,depth:600,bond:false,ends:true,hole:95}
}
const usual='mixed'
const of=options=>Object.hasOwn(kinds,options?.paver)?options.paver:usual
const shade=(color,f)=>color.replace(/[0-9a-f]{2}/gi,v=>Math.min(255,Math.round(parseInt(v,16)*f)).toString(16).padStart(2,'0'))
// A drawing in one ink, or in black and white, only has the joints.
function colours(kind,ground,ink,original){
 if(ink.fill||ink.mode==='mono'||!/^#[0-9a-f]{6}$/i.test(ground))return {ground:ink.fill||ground}
 if(kind==='brick')return original?{ground:'#c98672',dark:'#ad6a58',light:'#d9a08e'}:{ground:'#e3bfb1',dark:'#d3a594',light:'#eed4ca'}
 if(kind==='slab')return {ground:shade(ground,.965),dark:shade(ground,.915),light:shade(ground,1.02),seam:shade(ground,.84)}
 if(kind==='grass')return {ground:shade(ground,.93),hole:original?'#8fb573':'#c4dbb0',seam:shade(ground,.84)}
 return {ground:shade(ground,.925),dark:shade(ground,.79),light:shade(ground,1),white:'#ffffff'}
}
function scatter(i,j){
 let h=Math.imul(i+0x3c6ef372|0,0x9e3779b1)
 h=Math.imul(h^h>>>16,0x85ebca6b)
 h=Math.imul((h^h>>>13)+Math.imul(j,0xc2b2ae3d)|0,0x27d4eb2f)
 h=Math.imul(h^h>>>15,0x165667b1)
 return ((h^h>>>16)>>>0)/4294967296
}
// Where a walk counts its blocks from, along itself. The colours come again after
// 36 m, so that walks at the same place in them share one drawing.
const PERIOD=36000
const wrap=(n,m)=>(n%m+m)%m
function start(item){
 if(!item.position||!root.Recipes)return [0,0]
 return root.Recipes.rot(item.position,-(item.rotation||0)).slice(0,2).map(n=>-wrap(Math.round(n),PERIOD))
}
// The blocks of another tone inside a box [left, top, right, bottom], cut to it.
// `from` is where the box counts its blocks from.
function blocks(kind,[l,t,r,b],from=[0,0]){
 const {length,depth,bond,mix,hole}=kinds[kind],found={}
 for(let j=Math.floor((t-from[1])/depth);from[1]+j*depth<b-1;j++){
  const y=from[1]+j*depth,shift=from[0]+(bond&&j&1?length/2:0)
  for(let i=Math.floor((l-shift)/length);shift+i*length<r-1;i++){
   const x=shift+i*length
   let tone=hole?'hole':null
   if(mix){
    let n=scatter(wrap(i,PERIOD/length),wrap(j,PERIOD/depth))
    for(const [name,share] of mix){
     if(n<share){tone=name;break}
     n-=share
    }
   }
   if(!tone)continue
   const box=[Math.max(l,x+(hole||0)),Math.max(t,y+(hole||0)),Math.min(r,x+length-(hole||0)),Math.min(b,y+depth-(hole||0))]
   if(box[2]-box[0]>1&&box[3]-box[1]>1)(found[tone]??=[]).push(box)
  }
 }
 return found
}
// The joints between rows and, for large blocks, between the blocks of a row.
function joints(kind,[l,t,r,b],from=[0,0]){
 const {length,depth,bond,ends}=kinds[kind],lines=[]
 for(let j=Math.floor((t-from[1])/depth);from[1]+j*depth<b-1;j++){
  const y=from[1]+j*depth,shift=from[0]+(bond&&j&1?length/2:0)
  if(y>t+1)lines.push([l,y,r,y])
  if(ends)for(let i=Math.floor((l-shift)/length)+1;shift+i*length<r-1;i++){
   const x=shift+i*length
   if(x>l+1)lines.push([x,Math.max(t,y),x,Math.min(b,y+depth)])
  }
 }
 return lines
}
root.AtlasPavers={kinds:Object.keys(kinds),usual,of,start,colours,blocks,joints}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasPavers
})(globalThis)
