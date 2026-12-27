// What lies below the street is seen through an opening in it. The opening itself
// is a picture on the ground, painted before all streets, so that a street across
// it becomes a bridge. Whatever stands down there is painted right after it and
// clipped to the opening. What of that reaches above the street is painted once
// more among everything else.
(function(root){
'use strict'
const LEVEL=-2
const loop=ring=>'M'+ring.map(q=>q.map(n=>n.toFixed(1)).join(' ')).join('L')+'Z'
// The page may show the same stream on a card or in the hand as well.
const name=p=>'pit-'+String(p.owner||p.instanceId).replace(/[^\w-]/g,'.')+(p.copy?'-'+p.copy:'')
// The holes on the screen of openings that go on into one another.
function groups(beds,project){
 const left=new Map(beds.map(p=>[p.owner,p])),list=[]
 for(const first of beds){
  const group=[],queue=[first]
  for(const p of queue)if(left.delete(p.owner)){
   group.push(p)
   for(const id of p.bed.joined)if(left.has(id))queue.push(left.get(id))
  }
  if(group.length)list.push({id:name(first)+'-all',beds:group,
   path:group.flatMap(p=>root.AtlasStreams.holes(p)).map(ring=>loop(ring.map(project))).join('')})
 }
 return list
}
const wrap=(p,id)=>'<g clip-path="url(#'+id+')"><g transform="'+p.trans+'">'+(p.html||'<use href="#'+p.key+'"/>')+'</g></g>'
// How much of something is higher than the street, and the outline on the screen
// of what is in front of the edge there: [height, half width, half height].
function rises(p,z){
 const A=root.AtlasAvenue,{g,h}=root.AtlasBearing,[w=0,,own=0]=root.ATLAS.items[p.code]?.design?.dimensions||[]
 const top=p.options?.heightMm||own,up=z-p.position[2]
 if(top<=up)return null
 const flat=r=>[up,r*Math.sqrt(1.5),r*Math.SQRT1_2*g]
 if(!A?.isTree(p.code))return {up,oval:flat(200)}
 // The crown of a tree is about an ellipsoid and takes the upper half of it.
 const r=w*top/own*.55,half=top/4,at=(up-top+half)/half
 const tall=Math.hypot(r*Math.SQRT1_2*g,half*h)
 return {up,oval:at*tall<-half*h?[top-half,r*Math.sqrt(1.5),tall]:flat(r*Math.sqrt(1-at*at))}
}
function sink(list,project){
 const beds=list.filter(p=>p.bed)
 if(!beds.length)return list
 const L=root.AtlasLevels,out=[],taken=new Set()
 for(const {id,beds:group,path} of groups(beds,q=>project(q))){
  const z=group[0].position[2]
  const own=new Set(group.map(p=>p.owner)),low=list.filter(p=>!p.bed&&!taken.has(p)&&(p.sunk?own.has(p.owner):
   !p.solid&&p.position?.[2]<z-50&&group.some(bed=>root.AtlasStreams.contains(bed,p.position))))
  for(const p of low)taken.add(p)
  out.push({...group[0],bed:null,opening:{beds:group,path},instanceId:id,code:group[0].code,ground:LEVEL+.5,depth:-1,trans:'translate(0 0)',html:'<clipPath id="'+id+'"><path d="'+path+'"/></clipPath>'})
  const sorted=low.filter(p=>p.ground<5).concat(L.order(low.filter(p=>p.ground>=5).sort((a,b)=>a.depth-b.depth)))
  sorted.forEach((p,i)=>out.push({...p,ground:LEVEL+.5,depth:i,pit:id,uncut:{ground:p.ground,html:p.html,trans:p.trans},trans:'translate(0 0)',html:wrap(p,id)}))
  for(const p of low){
   const over=!p.sunk&&p.ground>=5&&rises(p,z)
   if(over)out.push({...L.upper(p,over.up,over.oval),pit:id})
  }
 }
 return list.filter(p=>!taken.has(p)).concat(out)
}
root.AtlasOpenings={sink,loop,name}
})(globalThis)
