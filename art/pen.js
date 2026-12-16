// Shared by the four saved views and the live map. All lengths are in mm.
const colors = {
  outerStroke:'#344854',innerStroke:'#455b65',sharedSeam:'#a7b4b8',
  buildingFill:'#f8e6c6',windowFill:'#83c8cf',roofFill:'#bdcfce',
  roadFill:'#657580',laneMarking:'#fffdf1',sidewalkFill:'#e4e4db',
  curbFill:'#becacb',tactileFill:'#ffbf26',metalFill:'#859ca3',glassFill:'#a2dde2',
  vegetationFill:'#6cb681',shadowFill:'#243947'
}
function shade(input,f=1) {
  let c=colors[input] || input
  if(!/^#[a-f0-9]{6}$/i.test(c))throw Error('Invalid color '+input)
  return '#'+c.slice(1).match(/../g).map(k=>Math.min(255,Math.round(parseInt(k,16)*f)).toString(16).padStart(2,'0')).join('')
}
const n=x=>+x.toFixed(1)
function pen(view,layers,scaleX=1) {
  // Rotate in the ground plane before applying the isometric projection.
  // dx,dy point towards the viewer in plan. Keep the discrete signs for
  // picking a wall or post, including when a face is exactly edge-on.
  const t=view*Math.PI/180,quarter=view%90===45
  const sx=view<180?1:-1,sy=view<90||view>=270?1:-1
  const dx=quarter?sx:view%180===0?0:Math.SQRT2*Math.sin(t)
  const dy=quarter?sy:view%180===90?0:Math.SQRT2*Math.cos(t)
  const groundScale=globalThis.AtlasBearing?.g??1,lift=globalThis.AtlasBearing?.h??1
  const parts=[], points=[]
  function project(x,y,z=0) {
    x*=scaleX
    const pt=[n((x*dy-y*dx)*.8660254),n((x*dx+y*dy)*.5*groundScale-z*lift)]
    if(!pt.every(Number.isFinite))throw Error('Invalid vertex')
    points.push(pt)
    return pt
  }
  function paint(c,f=1,prop='fill'){
    return prop+'="'+shade(c,f)+'"'+(colors[c]?' data-'+prop+'="'+c+'" data-'+prop+'-shade="'+f+'"':'')
  }
  function poly(v,c,w=22,f=1,opacity=1){
    parts.push('<polygon points="'+v.map(q=>project(...q).join(',')).join(' ')+'" '+paint(c,f)+(w?' '+paint('outerStroke',1,'stroke')+' stroke-width="'+w+'"':'')+(opacity<1?' opacity="'+opacity+'"':'')+'/>')
  }
  function line(v,c='innerStroke',w=22){
    parts.push('<polyline points="'+v.map(q=>project(...q).join(',')).join(' ')+'" fill="none" '+paint(c,1,'stroke')+' stroke-width="'+w+'"/>')
  }
  function box(x,y,z,w,d,h,c,l=22){
    const x1=x+w,y1=y+d,t=z+h, X=sx>0?x1:x,Y=sy>0?y1:y
    if(h){
      poly([[X,y,z],[X,y1,z],[X,y1,t],[X,y,t]],c,l,.77)
      poly([[x,Y,z],[x1,Y,z],[x1,Y,t],[x,Y,t]],c,l,.9)
    }
    poly([[x,y,t],[x1,y,t],[x1,y1,t],[x,y1,t]],c,l)
  }
  function ring(x,y,z,r,N=20){
    return Array.from({length:N},(_,j)=>[x+Math.cos(j*2*Math.PI/N)*r,y+Math.sin(j*2*Math.PI/N)*r,z])
  }
  function cyl(x,y,z,r,h,c,l=22){
    const t=z+h,a=Math.atan2(dy,dx/scaleX)
    const half=Array.from({length:13},(_,j)=>[x+Math.cos(a-Math.PI/2+j*Math.PI/12)*r,y+Math.sin(a-Math.PI/2+j*Math.PI/12)*r,z])
    if(h){
      const top=half.map(([x,y])=>[x,y,t])
      poly([...half,...top.slice().reverse()],c,l,.82)
      poly([...half.slice(2,6),...top.slice(2,6).reverse()],c,0,.95)
    }
    poly(ring(x,y,t,r,24),c,l)
  }
  function text(x,y,z,value,size,c,axis='y'){
    const [a,b]=project(x,y,z)
    const [u,v]=axis==='y'?project(x+1000,y,z):project(x,y+1000,z)
    points.pop() // the reference axis lies outside the glyph bounds
    const k=Math.sign(u-a)
    if(!k)return
    const width=quarter&&scaleX===1?'.866':Math.abs(u-a)/1000
    const str=String(value).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;')
    parts.push('<text text-anchor="middle" dominant-baseline="central" transform="matrix('+width+' '+(k*(v-b)/1000)+' 0 '+lift+' '+a+' '+b+')" font-size="'+size+'" font-family="Apple SD Gothic Neo,Malgun Gothic,sans-serif" font-weight="800" '+paint(c)+'>'+str+'</text>')
  }
  function finish(){
    let minX=Infinity,minY=Infinity,maxX=-Infinity,maxY=-Infinity
    for(const [x,y] of points){minX=Math.min(x,minX);maxX=Math.max(x,maxX);minY=Math.min(y,minY);maxY=Math.max(y,maxY)}
    const bounds=[Math.floor(minX)-80,Math.floor(minY)-80,Math.ceil(maxX-minX)+162,Math.ceil(maxY-minY)+162]
    const body='<g stroke-linejoin="round" stroke-linecap="round">'+parts.join('')+'</g>'
    const svg='<svg xmlns="http://www.w3.org/2000/svg" viewBox="'+bounds.join(' ')+'" width="800" height="'+n(800*bounds[3]/bounds[2])+'">'+body+'</svg>\n'
    return {bounds,body,svg}
  }
  // Record the first SVG child of a logical part without emitting extra markup.
  const layer=layers?name=>{layers[name]=parts.length}:undefined
  return {box,poly,cyl,text,line,ring,view,sx,sy,dx,dy,groundScale,lift,runPerRise:lift/groundScale,finish,layer}
}
module.exports={pen,colors,shade}
