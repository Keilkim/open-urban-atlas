// A driveway replaces the full public paving strip up to the property line.
// Local +Y points toward the street. The caller applies the world transform.
(function(root){
'use strict'
function draw(item,angle,style,ink){
  if(!item?.through||!Number.isFinite(angle)||(!root.AtlasBearing&&![45,135,225,315].includes(angle)))return null
  const half=(item.options?.widthMm||3000)/2,H=Math.max(0,item.ramp?.height??0)
  const front=1050,rear=front-(item.options.walkWidthMm||3000),kerb=300
  const groundScale=root.AtlasBearing?.g??1,lift=root.AtlasBearing?.h??1
  const [dx,dy]=root.AtlasBearing?.camera(angle)||[angle<180?1:-1,angle===45||angle===315?1:-1]
  const sx=Math.sign(dx)||1
  const road=ink.fill||style.roadFill,stone=ink.fill||style.curbFill
  const {innerWidth:I,outerWidth:O,innerStroke:inner,outerStroke:outer}=ink
  const shade=ink.mode==='original' ? .76 : .89
  const wall=(ink.fill||ink.mode==='mono')?stone:stone.replace(/[0-9a-f]{2}/gi,
    c=>Math.round(parseInt(c,16)*shade).toString(16).padStart(2,'0'))
  const parts=[]
  let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
  function point(x,y,z=0){
    const u=+((dy*x-dx*y)*.8660254).toFixed(2),v=+((dx*x+dy*y)/2*groundScale-z*lift).toFixed(2)
    x0=Math.min(x0,u);x1=Math.max(x1,u);y0=Math.min(y0,v);y1=Math.max(y1,v)
    return u+' '+v
  }
  function face(kind,points,color){
    parts.push('<polygon data-ground="'+kind+'" points="'+points.join(' ')+'" fill="'+color+'"/>')
  }
  function line(points,width,color,role){
    if(width>0)parts.push('<path d="M'+points.join('L')+'" fill="none" stroke="'+color+
      '" stroke-width="'+(+width.toFixed(2))+'" data-stroke="'+role+'"/>')
  }
  const rim=(x,z)=>[point(x,rear,z),point(x,front,z)]
  // At the far end the raised pavement projects above the road plane.
  // Cover its former edge with the road colour, with no transverse stroke.
  if(H&&dy){
    const far=dy>0?rear:front
    face('driveway-cover',[point(-half,far),point(half,far),point(half,far,H),point(-half,far,H)],road)
  }
  face('driveway',[point(-half,rear),point(half,rear),point(half,front),point(-half,front)],road)
  for(const side of [-sx,sx]){
    const x=side*half,back=side*(half+kerb)
    if(!H){
      line(rim(x,0),I*.65,inner,'innerStroke')
      continue
    }
    const lip=rim(x,H),outside=rim(back,H)
    // The wall faces into the opening, so only the far curb exposes a riser.
    if(side*dx<0){
      const foot=rim(x,0)
      face('curb-face',[...foot,lip[1],lip[0]],wall)
      line(foot,O,outer,'outerStroke')
    }
    face('curb-top',[...lip,outside[1],outside[0]],stone)
    for(let y=rear+900;y<front;y+=900)
      line([point(x,y,H),point(back,y,H)],I*.56,inner,'innerStroke')
    line(outside,I*.84,inner,'innerStroke')
    line(lip,O*.85,outer,'outerStroke')
  }
  const pad=Math.ceil(Math.max(I,O)/2)+1
  return {html:'<g stroke-linejoin="round" stroke-linecap="butt">'+parts.join('')+'</g>',
    box:[Math.floor(x0)-pad,Math.floor(y0)-pad,Math.ceil(x1)-Math.floor(x0)+2*pad,Math.ceil(y1)-Math.floor(y0)+2*pad]}
}
root.AtlasDriveway={draw}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasDriveway
})(globalThis)
