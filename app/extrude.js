// Front elevations use normalized image coordinates, with the origin at top
// left. Preserve this convention until placing the profile on the +Y face.
(function(root){
'use strict'
const cross=(a,b,c)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0])
const next=(p,i)=>p[(i+1)%p.length]
const area=p=>p.reduce((sum,a,i)=>sum+cross(p[0],a,next(p,i)),0)/2
const mix=(a,b,t)=>a.map((v,k)=>v+t*(b[k]-v))

function valid(p){
  const eps=1e-9
  if(!Array.isArray(p)||p.length<3||p.length>32||!p.every(a=>Array.isArray(a)&&a.length===2&&
    a.every(v=>Number.isFinite(v)&&v>=0&&v<=1))||Math.abs(area(p))<=eps)return false
  const side=(a,b,c)=>Math.abs(cross(a,b,c))<=eps?0:Math.sign(cross(a,b,c))
  for(let i=0;i<p.length;i++){
    const a=p[i],b=next(p,i),v=next(p,i+1)
    if(Math.hypot(b[0]-a[0],b[1]-a[1])<=eps)return false
    if(!side(a,b,v)&&(a[0]-b[0])*(v[0]-b[0])+(a[1]-b[1])*(v[1]-b[1])>0)return false
    for(let j=i+2;j<p.length;j++){
      if(!i&&j===p.length-1)continue
      const c=p[j],d=next(p,j)
      if([0,1].some(k=>Math.min(Math.max(a[k],b[k]),Math.max(c[k],d[k]))+eps<
        Math.max(Math.min(a[k],b[k]),Math.min(c[k],d[k]))))continue
      if(side(a,b,c)*side(a,b,d)<=0&&side(c,d,a)*side(c,d,b)<=0)return false
    }
  }
  return true
}

function map(o,[x,y]){
  const p=[x*o.widthMm,y*o.heightMm]
  if(o.stretch){
    const {axis,startMm:a,endMm:b,baseMm:base}=o.stretch,k=axis==='x'?0:1
    const delta=(k?o.heightMm:o.widthMm)-base,u=(k?y:x)*base
    p[k]=u+delta*Math.max(0,Math.min(1,(u-a)/(b-a)))
  }
  return p
}

// Split diagonals where the local scale changes. Both the drawings and the
// downloadable solid must use exactly the same bends.
function splitEdge(o,i){
  const a=o.profile[i],b=next(o.profile,i),s=o.stretch,k=s?.axis==='x'?0:1
  const p=[map(o,a)]
  if(s&&a[k]!==b[k]){
    const cuts=[s.startMm,s.endMm].map(v=>(v/s.baseMm-a[k])/(b[k]-a[k]))
    for(const t of cuts.sort((a,b)=>a-b))if(t>1e-10&&t<1-1e-10)p.push(map(o,mix(a,b,t)))
  }
  p.push(map(o,b))
  return p
}
function contour(o){
  const p=o.profile.flatMap((_,i)=>splitEdge(o,i).slice(0,-1))
  if(area(p)<0)p.reverse()
  return p.filter((a,i)=>Math.abs(cross(a,next(p,i),next(p,i+p.length-2)))>1e-8)
}

// Ear clipping permits concave profiles, including open bays and eaves.
function mesh(o){
  const p=contour(o),n=p.length,vertices=[],triangles=[]
  for(const y of [o.depthMm/2,-o.depthMm/2])
    for(const [x,v] of p)vertices.push([x-o.widthMm/2,y,o.heightMm-v])
  const ring=p.map((_,i)=>i)
  while(ring.length>=3){
    const at=ring.findIndex((a,i)=>{
      const b=next(ring,i),c=next(ring,i+1)
      return cross(p[a],p[b],p[c])>1e-8&&!ring.some(q=>q!==a&&q!==b&&q!==c&&
        cross(p[a],p[b],p[q])>=-1e-8&&cross(p[b],p[c],p[q])>=-1e-8&&cross(p[c],p[a],p[q])>=-1e-8)
    })
    if(at<0)throw Error('외곽선이 겹치는 부분을 확인하세요.')
    const a=ring[at],b=next(ring,at),c=next(ring,at+1)
    triangles.push([a,b,c],[a+n,c+n,b+n])
    ring.splice((at+1)%ring.length,1)
  }
  for(let i=0;i<n;i++){
    const j=(i+1)%n
    triangles.push([j,i,i+n],[i+n,j+n,j])
  }
  return {vertices,triangles}
}

// Clip the elevation to a rectangular colour patch in its own plane. This
// avoids global SVG IDs in repeated copies, thumbnails and exported drawings.
function clip(p,lo,hi){
  for(const k of [0,1])for(const edge of [lo,hi]){
    const output=[]
    const inside=v=>edge===lo?v[k]>=edge[k]:v[k]<=edge[k]
    p.forEach((a,i)=>{
      const b=next(p,i)
      if(inside(a))output.push(a)
      if(inside(a)!==inside(b))output.push(mix(a,b,(edge[k]-a[k])/(b[k]-a[k])))
    })
    p=output
  }
  return p
}

// In the front plane the extrusion projects along (sx,-1). Compare only
// edges spanning a common ray, then paint the most distant strips first.
function visibleSides(p,sx){
  const ray=([x,y])=>x+sx*y
  const edges=p.map((a,i)=>{
    const b=next(p,i),left=ray(a),right=ray(b)
    return {i,left,right,height:r=>a[1]+(b[1]-a[1])*(r-left)/(right-left)}
  }).filter(e=>e.right>e.left+1e-8)
  const order=[]
  while(edges.length){
    const i=edges.findIndex(a=>!edges.some(b=>{
      const lo=Math.max(a.left,b.left),hi=Math.min(a.right,b.right),r=(lo+hi)/2
      return hi>lo&&a.height(r)>b.height(r)
    }))
    order.push(edges.splice(i,1)[0].i)
  }
  return order
}

const hex=(s,defaultColor)=>typeof s==='string'&&/^#[0-9a-f]{6}$/i.test(s)?s:defaultColor
// Convert each photograph (viewed from outside) to a common frame.
// Depth runs from the back towards the front. Apply the stretch in the
// same physical coordinates on the SVG strips and the GLB texture atlas.
function surfacePoint(o,face,x,y){
  if(face==='top')return [map(o,[x,0])[0]/o.widthMm,y]
  if(face==='left'||face==='right')return [face==='right'?1-x:x,map(o,[0,y])[1]/o.heightMm]
  const [u,v]=map(o,[face==='back'?1-x:x,y])
  return [u/o.widthMm,v/o.heightMm]
}
function patch(o,face,d){
  const a=surfacePoint(o,face,d.x,d.y),b=surfacePoint(o,face,d.x+d.w,d.y+d.h)
  return [[Math.min(a[0],b[0]),a[1]],[Math.max(a[0],b[0]),b[1]]]
}
const sideName=(dx,dy)=>Math.abs(dx)>=Math.abs(dy)?(dx>0?'top':'bottom'):dy>0?'right':'left'
function draw(o,angle,ink={}){
  const [sx,sy]=root.AtlasBearing?.camera(angle)||[angle<180?1:-1,angle===45||angle===315?1:-1]
  const groundScale=root.AtlasBearing?.g??1,lift=root.AtlasBearing?.h??1
  const frontSide=Math.sign(sy)||1
  const p=contour(o),out=[],sides=visibleSides(p,sx*lift/groundScale)
  const override=ink.fill||(ink.mode==='mono'?'#ffffff':'')
  const base=hex(override||o.color,'#94afc1')
  const tint=f=>override?base:base.replace(/[0-9a-f]{2}/gi,s=>{
    const v=parseInt(s,16)
    return Math.round(f>1?v+(255-v)*(f-1):v*f).toString(16).padStart(2,'0')
  })
  const inner=hex(ink.innerStroke,'#303941'),outer=hex(ink.outerStroke,'#171e25')
  const I=ink.innerWidth??Math.min(22,o.widthMm/75,o.heightMm/75)
  const O=ink.outerWidth??I*1.5
  const project=([u,v],sign=1)=>{
    const x=u-o.widthMm/2,y=sign*frontSide*o.depthMm/2
    return [Math.sqrt(3)/2*(sy*x-sx*y),(sx*x+sy*y)/2*groundScale+v*lift-o.heightMm*lift]
  }
  const front=p.map(a=>project(a)),back=p.map(a=>project(a,-1))
  const pt=a=>a.map(n=>Math.round(n*100)/100).join(' ')
  const path=points=>'M'+points.map(pt).join(' ')+'Z'
  const fill=(points,color)=>out.push('<path d="'+path(points)+'" fill="'+color+'"/>')
  function line(d,isOuter,width=isOuter?O:I){
    if(width&&d)out.push('<path d="'+d+'" fill="none" stroke="'+(isOuter?outer:inner)+
      '" stroke-width="'+Math.round(width*100)/100+'" data-stroke="'+(isOuter?'outerStroke':'innerStroke')+'"/>')
  }
  const segment=(a,b)=>'M'+pt(a)+' '+pt(b)
  for(const i of sides){
    const j=(i+1)%p.length,a=front[i],b=front[j],c=back[j],d=back[i]
    const dx=p[j][0]-p[i][0],dy=p[j][1]-p[i][1]
    const name=sideName(dx,dy),face=o.faces?.[name]
    fill([a,b,c,d],face&&!override?hex(face.color,base):tint(.78+.41*dx/Math.hypot(dx,dy)))
    if(face&&!override){
      const roof=name==='top',k=roof?0:1,span=roof?o.widthMm:o.heightMm
      const start=p[i][k]/span,end=p[j][k]/span
      const point=(u,v)=>project(mix(p[i],p[j],((roof?u:v)-start)/(end-start)),frontSide*(2*(roof?v:u)-1))
      for(const detail of face.details){
        const [lo,hi]=patch(o,name,detail)
        lo[k]=Math.max(lo[k],Math.min(start,end))
        hi[k]=Math.min(hi[k],Math.max(start,end))
        if(hi[k]<=lo[k])continue
        fill([point(...lo),point(hi[0],lo[1]),point(...hi),point(lo[0],hi[1])],hex(detail.color,base))
      }
    }
    line(segment(c,d),true)
    line(segment(a,d),!sides.includes((i+p.length-1)%p.length))
    line(segment(b,c),!sides.includes(j))
  }
  const face=sy>0?o:sy<0?o.faces?.back:null
  if(sy)fill(front,sy>0||override?base:hex(face?.color,tint(.93)))
  for(const d of face?.details||[]){
    const [lo,hi]=patch(o,sy>0?'front':'back',d).map(([u,v])=>[u*o.widthMm,v*o.heightMm])
    const face=clip(p,lo,hi)
    if(face.length<3||area(face)<1e-8)continue
    fill(face.map(a=>project(a)),override?base:hex(d.color,base))
    // A clipped patch can split across an opening. Pair crossings on each
    // original edge to avoid drawing a bridge across the gap.
    let strokes=''
    for(const k of [0,1])for(const edge of [lo,hi]){
      const ends=[]
      face.forEach((a,i)=>{
        const b=next(face,i)
        if(Math.abs(a[k]-edge[k])<1e-7&&Math.abs(b[k]-edge[k])<1e-7)ends.push(a,b)
      })
      ends.sort((a,b)=>a[1-k]-b[1-k])
      for(let i=0;i<ends.length;i+=2)strokes+=segment(project(ends[i]),project(ends[i+1]))
    }
    line(strokes,false,Math.min(I*.55,(hi[0]-lo[0])*.15,(hi[1]-lo[1])*.15))
  }
  front.forEach((a,i)=>line(segment(a,next(front,i)),!sides.includes(i)))
  const pts=front.concat(back),xs=pts.map(a=>a[0]),ys=pts.map(a=>a[1])
  const pad=Math.ceil(Math.max(I,O)/2)+1,x=Math.floor(Math.min(...xs))-pad,y=Math.floor(Math.min(...ys))-pad
  return {html:'<g stroke-linejoin="round" stroke-linecap="round">'+out.join('')+'</g>',
    box:[x,y,Math.ceil(Math.max(...xs))+pad-x,Math.ceil(Math.max(...ys))+pad-y]}
}

// Bake only vector patches. Leave a gutter around each atlas cell to
// avoid bleeding between neighbouring faces when sampling the GLB.
const panels=['front','back','left','right','top','bottom']
const uvPoint=(face,x,y,multi)=>{
  if(!multi)return face==='front'?[(4+504*x)/512,(4+496*y)/512]:[.5,506/512]
  const i=panels.indexOf(face)
  return [(i%3*512+4+504*x)/1536,(Math.floor(i/3)*512+4+504*y)/1024]
}
function texture(o,color){
  if(!o.details?.length&&!o.faces||typeof document==='undefined')return null
  const canvas=document.createElement('canvas')
  canvas.width=o.faces?1536:512;canvas.height=o.faces?1024:512
  const ctx=canvas.getContext('2d')
  for(const [i,name] of panels.entries()){
    if(i&&!o.faces)break
    const face=name==='front'?o:o.faces?.[name]
    const x=i%3*512,y=Math.floor(i/3)*512
    ctx.fillStyle=hex(face?.color,color)
    ctx.fillRect(x,y,512,512)
    for(const d of face?.details||[]){
      const [[u,v],[r,b]]=patch(o,name,d)
      ctx.fillStyle=hex(d.color,color)
      const h=o.faces?504:496
      ctx.fillRect(x+4+504*u,y+4+h*v,504*(r-u),h*(b-v))
    }
  }
  return Uint8Array.from(atob(canvas.toDataURL('image/png').split(',')[1]),c=>c.charCodeAt(0))
}

function glb(o){
  const {vertices,triangles}=mesh(o),color=hex(o.color,'#94afc1'),png=texture(o,color)
  const pos=[],uv=[],normals=[]
  for(const [a,b,c] of triangles){
    // glTF uses metres, Y up, +Z front. Reverse winding after exchanging Y and Z.
    const tri=[a,c,b].map(i=>vertices[i])
    const points=tri.map(([x,y,z])=>[x/1000,z/1000,y/1000])
    const u=points[1].map((x,k)=>x-points[0][k]),v=points[2].map((x,k)=>x-points[0][k])
    const n=u.map((_,i)=>next(u,i)*next(v,i+1)-next(u,i+1)*next(v,i))
    const normal=n.map(x=>x/Math.hypot(...n))
    const face=n[2]?(n[2]>0?'front':'back'):sideName(n[1],n[0])
    for(let i=0;i<3;i++){
      const [x,y,z]=tri[i]
      pos.push(...points[i]);normals.push(...normal)
      if(png){
        const depth=y/o.depthMm+.5
        uv.push(...uvPoint(face,face==='left'||face==='right'?depth:x/o.widthMm+.5,
          face==='top'?depth:1-z/o.heightMm,!!o.faces))
      }
    }
  }
  const chunks=[],bufferViews=[],accessors=[],attributes={}
  let size=0
  function append(data){
    const index=bufferViews.length
    bufferViews.push({buffer:0,byteOffset:size,byteLength:data.byteLength})
    size+=data.byteLength
    chunks.push(data)
    return index
  }
  function attribute(key,data,type){
    attributes[key]=accessors.length
    const floats=new Float32Array(data)
    const a={bufferView:append(floats),componentType:5126,count:pos.length/3,type}
    if(key==='POSITION'){
      const bounds=fn=>[0,1,2].map(k=>fn(...floats.filter((_,i)=>i%3===k)))
      a.min=bounds(Math.min);a.max=bounds(Math.max)
    }
    accessors.push(a)
  }
  attribute('POSITION',pos,'VEC3')
  attribute('NORMAL',normals,'VEC3')
  const pbr={metallicFactor:0,roughnessFactor:.85}
  const model={asset:{version:'2.0',generator:'Open Urban Atlas'},scene:0,scenes:[{nodes:[0]}],nodes:[{mesh:0}],
    meshes:[{primitives:[{attributes,material:0}]}],materials:[{pbrMetallicRoughness:pbr}],accessors,bufferViews}
  if(png){
    attribute('TEXCOORD_0',uv,'VEC2')
    model.images=[{mimeType:'image/png',bufferView:append(png)}]
    model.samplers=[{wrapS:33071,wrapT:33071,magFilter:9729,minFilter:9729}]
    model.textures=[{sampler:0,source:0}]
    pbr.baseColorTexture={index:0}
  }else{
    const rgb=color.slice(1).match(/../g).map(v=>parseInt(v,16)/255)
    pbr.baseColorFactor=rgb.map(c=>c<=.04045?c/12.92:((c+.055)/1.055)**2.4).concat(1)
  }
  model.buffers=[{byteLength:size}]
  const json=new TextEncoder().encode(JSON.stringify(model))
  const align=n=>Math.ceil(n/4)*4,j=align(json.length),b=align(size)
  const header=new Uint32Array([0x46546c67,2,28+j+b,j,0x4e4f534a])
  return new Blob([header,json,new Uint8Array(j-json.length).fill(32),new Uint32Array([b,0x004e4942]),
    ...chunks,new Uint8Array(b-size)],{type:'model/gltf-binary'})
}

root.AtlasExtrude={valid,map,splitEdge,contour,mesh,draw,glb}
})(globalThis)
