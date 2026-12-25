// Clearance for a proposed corner fill in the map's millimetre plane.
// Shared edges and tangent points have no area. Ignore floating point noise
// much smaller than the precision of the saved millimetre coordinates.
globalThis.AtlasMapClearance=(()=>{
'use strict'
const eps=1e-6
function bounds(points){
 let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
 for(const [x,y] of points){
  left=Math.min(left,x);right=Math.max(right,x)
  top=Math.min(top,y);bottom=Math.max(bottom,y)
 }
 return {left,right,top,bottom}
}
const xAt=(e,y)=>e.x+(y-e.top)*e.slope
// Between consecutive vertex heights, each filled horizontal span has two
// straight sides. Pair crossings in order to retain concavities in either
// polygon, independent of its winding or an extra closing vertex.
function spans(points){
 const levels=[],edges=[],out=[]
 for(let i=0,j=points.length-1;i<points.length;j=i++){
  let a=points[j],b=points[i]
  levels.push(b[1])
  if(a[1]>b[1])[a,b]=[b,a]
  const dy=b[1]-a[1]
  if(dy>eps)edges.push({x:a[0],top:a[1],bottom:b[1],slope:(b[0]-a[0])/dy})
 }
 levels.sort((a,b)=>a-b)
 for(let i=1;i<levels.length;i++){
  const top=levels[i-1],bottom=levels[i],mid=(top+bottom)/2
  if(bottom-top<=eps)continue
  const cuts=edges.filter(e=>e.top<mid&&e.bottom>mid).sort((a,b)=>xAt(a,mid)-xAt(b,mid))
  for(let j=1;j<cuts.length;j+=2){
   const left=cuts[j-1],right=cuts[j]
   if(xAt(right,mid)-xAt(left,mid)>eps)out.push({top,bottom,left,right})
  }
 }
 return out
}
// A crossing can occur entirely between sample heights. Intersect the two
// linear inequalities to find where both spans overlap in the common y range.
function overlap(a,b){
 const top=Math.max(a.top,b.top),bottom=Math.min(a.bottom,b.bottom)
 if(bottom-top<=eps)return false
 let lo=0,hi=1
 for(const [right,left] of [[a.right,b.left],[b.right,a.left]]){
  const r=xAt(right,top)-xAt(left,top)-eps,s=xAt(right,bottom)-xAt(left,bottom)-eps
  if(r<=0&&s<=0)return false
  if(r<=0)lo=Math.max(lo,r/(r-s))
  if(s<=0)hi=Math.min(hi,r/(r-s))
 }
 return lo<hi
}
function prepare(shapes,hit){
 const sites=[]
 for(const shape of shapes)if(shape.kind==='building')
  sites.push({...bounds(shape.points),points:shape.points,shape})
 sites.sort((a,b)=>a.left-b.left)
 return (polygon,include)=>{
  const {left,right,top,bottom}=bounds(polygon)
  let fill
  for(const site of sites){
   if(site.left>=right-eps)break
   if(site.right<=left+eps||site.bottom<=top+eps||site.top>=bottom-eps)continue
   if(include&&!include(site.shape))continue
   // Only decompose nearby outlines, once per prepared set of buildings.
   fill??=spans(polygon)
   site.spans??=spans(site.points)
   for(const a of fill)for(const b of site.spans){
    if(b.top>=a.bottom-eps)break
    if(overlap(a,b))return hit?hit(site.shape):true
   }
  }
  return false
 }
}
return {prepare,spans,xAt}
})()
