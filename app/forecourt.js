// Private apron in the building's local coordinates, in millimetres.
// t=0 touches the facade, t=L touches the public pavement. Ground is z=0.
(function (root) {
  'use strict'
  const lengths={alley:1200,yard:5000,parking:5400,drive:3000,garage:6000}
  const n=Math.round,iso=Math.sqrt(3)/2
  const approach=(type,mm)=>type!=='alley'&&[100,150,200].includes(mm)?mm:0
  const startOfApron=L=>L-Math.min(1350,.48*L)
  function profile(o,road=0){
    const L=o.frontDepthMm??lengths.garage,gate=o.gateWidthMm===3600?1800:1500
    const low=.09*L,high=.84*L,drop=n(Math.min(.295*L,1.1*gate))
    const z=t=>-road-(drop-road)*Math.min(1,Math.max(0,(high-t)/(high-low)))
    return {low,high,drop,z}
  }
  function level(options,x,t,approachDropMm=0){
    const type=options?.frontage
    if(!Object.hasOwn(lengths,type)||Math.abs(x)>(options.gateWidthMm===3600?1800:1500)||t<0)return 0
    const road=approach(type,approachDropMm)
    if(type==='garage')return n(profile(options,road).z(t))||0
    if(!road)return 0
    const L=options.frontDepthMm??lengths[type],start=startOfApron(L)
    return n(-road*Math.max(0,Math.min(1,(t-start)/(L-start))))||0
  }
  function draw(item,angle,style,ink){
    const o=item?.options||{},type=o.frontage
    if(!Number.isFinite(angle)||typeof type!=='string'||!Object.hasOwn(lengths,type))return null
    const {widthMm:w,depthMm:d,frontDepthMm:L=lengths[type]}=o
    if(![w,d,L].every(Number.isFinite)||w<6000||w>108000||d<=0||L<900||L>12000)return null
    const half=w/2,gate=o.gateWidthMm===3600?1800:1500
    const groundScale=root.AtlasBearing?.g??1,lift=root.AtlasBearing?.h??1
    const [u,v]=root.AtlasBearing?.camera(angle)||[angle<180?1:-1,angle===45||angle===315?1:-1]
    const runPerRise=lift/groundScale
    const sx=Math.sign(u)||1,sy=Math.sign(v)||1
    const {innerWidth:I,outerWidth:O,innerStroke:inner,outerStroke:outer}=ink
    const color=(diagram,original,key='sidewalkFill')=>ink.fill||
      (ink.mode==='mono'?(style[key]||'#ffffff'):ink.mode==='original'?original:diagram)
    const slab=color('#e8dfd2','#d7cebf'),stone=color('#f4efe8','#f0e6d8','curbFill')
    const curb=color('#d3c7b7','#baad9c','curbFill'),joint=color('#c7bcac','#9d9387')
    const lane=color('#dfd8ce','#bfbcb5','roadFill'),white=color('#fffdf9','#fff9ec','laneMarking')
    const steel=color('#abb4bd','#70848b','metalFill'),cap=color('#f3f5f5','#d5dede','metalFill')
    const charcoal=color('#525c65','#46535a','metalFill'),reflector=color('#e1b565','#f9b838','laneMarking')
    const result=[]
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
    function point([x,t,z=0]){
      const y=d/2+t,X=n((v*x-u*y)*iso),Y=n((u*x+v*y)/2*groundScale-z*lift)
      x0=Math.min(x0,X);x1=Math.max(x1,X);y0=Math.min(y0,Y);y1=Math.max(y1,Y)
      return X+' '+Y
    }
    const edge=(...pts)=>'M'+pts.map(point).join(' ')
    const face=pts=>edge(...pts)+'Z'
    const rect=(a,b,c,e,z=0)=>face([[a,b,z],[c,b,z],[c,e,z],[a,e,z]])
    function path(data,part,fill='none',k=0,outline=false){
      const width=outline?O:I*k
      if(!data||(!width&&fill==='none'))return
      result.push('<path data-part="'+part+'" d="'+data+'" fill="'+fill+'"'+
        (width?' stroke="'+(outline?outer:inner)+'" stroke-width="'+n(width*100)/100+
        '" data-stroke="'+(outline?'outerStroke':'innerStroke')+'"':'')+'/>')
    }
    const lines=(data,part,k=.55)=>path(data,part,'none',k)
    const lip=Math.min(145,L*.08),end=L-lip
    const road=approach(type,item.approachDropMm)
    const start=road?(type==='garage'?.84*L:startOfApron(L)):end

    // Larger, staggered flags and a continuous sill distinguish this lot
    // from the small rectangular public sidewalk tiles next to it.
    function pavers(a,b,pitch){
      const rows=Math.max(2,n(end/(pitch*.66))),cols=Math.max(1,n((b-a)/pitch))
      const dx=(b-a)/cols,dt=end/rows
      let seams='',inlays=''
      for(let i=0;i<rows;i++){
        const lo=dt*i,hi=lo+dt
        if(i)seams+=edge([a,lo],[b,lo])
        for(let j=0;j<=cols;j++){
          const left=a+dx*(j-(i%2)/2),right=Math.min(left+dx,b)
          if(left>a&&left<b)seams+=edge([left,lo],[left,hi])
          if(left<b&&(i*5+j)%9===3)inlays+=rect(Math.max(a,left),lo,right,hi)
        }
      }
      path(inlays,'inlay',stone)
      lines(seams,'paver-joint',.45)
    }
    // Flush drainage channel across the approach. Slots stay parallel to
    // the direction of travel and do not project above the slab.
    function grate(width,t,depth,z=0){
      const a=width/2,b=depth/2,pairs=n(width/125)
      path(rect(-a,t-b,a,t+b,z),'grate',steel,.84)
      let slots=''
      for(let j=0;j<pairs;j++){
        const x=(j+.5)*width/pairs-a
        slots+=edge([x,t-b*.7,z],[x,t+b*.7,z])
      }
      lines(slots,'grate-slots',.91)
    }
    // The opening at t=L has no sill or crossbar. Its far side exposes
    // the inside curb, while the near shoulder hides the cut edge.
    function apron(){
      const at=(x,t)=>[x,t,level(o,x,t,road)]
      const far=-sx*gate,near=-far
      const wall=[[far,start],[far,L],at(far,L)]
      if(type==='garage')wall.push(at(far,start))
      path(face(wall),'access-curb',joint,.72)
      path(face([at(-gate,start),at(gate,start),at(gate,L),at(-gate,L)]),'road-link',lane)
      const inset=near+u*road*runPerRise
      path(rect(near,start-Math.abs(v)*road*runPerRise,inset,L),'shoulder',slab)
      if(v>0)path(face([[near,L],[inset,L],at(near,L)]),'corner-return',curb,.54)
      lines(edge([near,start],[near,L],at(near,L))+edge(at(far,start),at(far,L)),'cut-edge',.74)
    }
    function paving(){
      if(type==='alley'){
        pavers(-half,half,830)
        path(rect(-half,0,half,Math.min(L*.11,150)),'door-sill',stone,.68)
        return
      }
      if(type==='yard')return pavers(-half,half,1800)
      if(type==='parking')return parking()
      const edge=type==='garage'?gate+240:gate+120
      for(const sign of [-1,1]){
        pavers(sign<0?-half:edge,sign<0?-edge:half,1250)
        path(rect(sign*gate,0,sign*edge,end),'runner',curb,.63)
      }
      if(!road||type==='drive')path(rect(-gate,0,gate,start),'entry',lane,.75)
      if(type==='garage')garage()
      else drive()
    }
    function arrow(project,t,size,part='guidance'){
      const side=size*.43,tip=t-size/2,tail=t+size/2,bend=tip+size*.44
      const shape=[[0,tip],[side,bend],[size*.13,bend],[size*.13,tail],
        [-size*.13,tail],[-size*.13,bend],[-side,bend]]
      path(project(shape),part,white,.52)
    }
    function drive(){
      let bands='',scores=''
      for(const sign of [-1,1]){
        const x=sign*gate
        bands+=rect(x-sign*140,0,x-sign*70,start)
        const inner=sign*gate*.39,outer=sign*gate*.69
        const rows=Math.max(2,n(start/240))
        for(let i=1;i<rows;i++){
          const y=start*i/rows
          scores+=edge([inner,y],[outer,y])
        }
      }
      path(bands,'drive-edge',white,.35)
      lines(scores,'traction',.46)
      grate(2*gate-350,Math.min(325,start*.19),Math.min(175,start*.13))
      arrow(face,start*.59,Math.min(1340,start*.52))
    }

    function parking(){
      const space=half-gate-140,count=Math.floor(space/2300),pitch=space/Math.max(1,count)
      const head=Math.min(390,L*.086),foot=end-Math.min(240,L*.06),line=Math.min(90,L*.045)
      const row=head+Math.min(530,L*.12),depth=Math.min(170,L*.09),height=Math.min(105,L*.055)
      let marks='',stops=[],guide=''
      for(const sign of [-1,1]){
        const inner=sign*gate
        const guideEnd=Math.min(foot,start)
        const dashes=Math.max(2,n(guideEnd/880)),step=guideEnd/dashes
        for(let i=0;i<dashes;i++)guide+=rect(inner-sign*125,(i+.22)*step,inner-sign*58,(i+.74)*step)
        // Keep the central entrance free. A narrow side strip only gets
        // corner marks, not a full-width bay assigned to a tiny space.
        if(!count){
          const a=inner+sign*90,b=sign*(half-140)
          marks+=rect(a,head,b,head+line)+rect(b,head,b-sign*line,head+(foot-head)*.52)
          marks+=rect(b,foot,b-sign*line,foot-(foot-head)*.13)
          stops.push({x:(a+b)/2,w:Math.min(795,space*.61)})
          continue
        }
        for(let i=0;i<=count;i++){
          const x=sign*(gate+pitch*i+(road&&i===0?line/2:0))
          marks+=rect(x-line/2,head,x+line/2,foot)
          if(i===count)continue
          marks+=rect(x,head,x+sign*pitch,head+line)
          const mid=sign*(gate+pitch*(i+.5))
          for(const q of [-1,1])stops.push({x:mid+q*690,w:590})
        }
      }
      path(marks,'parking-mark',white,.45)
      path(guide,'lane-guide',white,.28)
      arrow(face,start*.64,Math.min(1220,start*.43))
      let sides='',tops='',reflectors=''
      for(const {x,w} of stops){
        const a=x-w/2,b=x+w/2,near=row+depth*sy/2,far=row-depth*sy/2,X=x+sx*w/2
        sides+=face([[a,near],[b,near],[b,near,height],[a,near,height]])+
          face([[X,near],[X,far],[X,far,height],[X,near,height]])
        tops+=rect(a,near,b,far,height)
        reflectors+=rect(a+w*.19,near,a+w*.38,far,height)+rect(a+w*.62,near,a+w*.81,far,height)
      }
      path(sides,'stop-face',charcoal,.49)
      path(tops,'wheel-stop',charcoal,.63)
      path(reflectors,'reflector',reflector,.35)
    }

    function garage(){
      const {low,high,drop,z}=profile(o,road)
      const mouth=color('#46535e','#26343b','shadowFill')
      const wall=color('#bbc0c2','#8c989a','curbFill')
      // Follow the viewing ray to the ground before clipping the ramp.
      // Clip there against the actual hole. This makes the near return hide
      // the ramp, also when seen from behind, without per-instance SVG IDs.
      function clipped(coords){
        let pts=coords.map(([x,t,h=0])=>[x-u*h*runPerRise,t-v*h*runPerRise])
        for(const [axis,side,bound] of [[0,-1,-gate],[0,1,gate],[1,-1,0],[1,1,high+Math.abs(v)*road*runPerRise]]){
          if(!pts.length)return ''
          const output=[]
          let p=pts[pts.length-1]
          for(const q of pts){
            const a=(p[axis]-bound)*side,b=(q[axis]-bound)*side
            if((a>0)!==(b>0)){
              const f=a/(a-b)
              output.push([p[0]+f*(q[0]-p[0]),p[1]+f*(q[1]-p[1])])
            }
            if(b<=0)output.push(q)
            p=q
          }
          pts=output
        }
        return pts.length>=3?face(pts):''
      }
      const slope=pts=>clipped(pts.map(([x,t])=>[x,t,z(t)]))
      const band=(a,b,c,e)=>slope([[a,b],[c,b],[c,e],[a,e]])
      const wallX=-sx*gate
      const shoulder=road?[[wallX,high,-road]]:[]
      path(clipped([[wallX,0],[wallX,high],...shoulder,[wallX,low,-drop],[wallX,0,-drop]]),
        'retaining-wall',wall,.83)
      const portal=(a,b,c,e)=>clipped([[a,0,b],[c,0,b],[c,0,e],[a,0,e]])
      if(v>0){
        path(portal(-gate,-drop,gate,0),'garage-mouth',mouth,.89)
        const height=Math.min(200,drop*.16),margin=Math.min(155,drop*.15)
        let stripes='',posts='',shadow=''
        for(let i=-gate;i<gate-145;i+=370)
          stripes+=clipped([[i,0,0],[i+135,0,0],[i+215,0,-height],[i+80,0,-height]])
        for(const sign of [-1,1])posts+=portal(sign*gate,-drop,sign*(gate-margin),-height)
        path(stripes,'header-stripe',reflector,.42)
        path(posts,'jamb',steel,.59)
        if(ink.mode==='mono'||ink.fill){
          for(let i=-gate+margin;i<gate-margin-60;i+=130)
            shadow+=portal(i,-drop,i+48,-height)
          lines(shadow,'opening-shade',.56)
        }
      }
      path(band(-gate,0,gate,low),'landing',charcoal,.52)
      const tones=ink.mode==='original'?
        ['#646f74','#737e82','#828b8d','#90989a','#a0a7a8','#b0b4b4']:
        ['#909da6','#a0abb2','#b0b8bc','#bec4c6','#c9cccd','#d5d6d5']
      const run=high-low
      for(let i=0;i<tones.length;i++){
        const t=low+i*run/tones.length
        path(band(-gate,t,gate,t+run/tones.length),'ramp',
          color(tones[i],tones[i],'roadFill'))
      }
      let edges='',stripes='',scores=''
      const count=Math.max(3,n(run/370))
      for(const s of [-1,1]){
        const x=s*gate
        edges+=band(x-s*135,low,x-s*55,high)
        for(let j=0;j<count;j++){
          const t=low+run*(j+.5)/count,p=run/count
          scores+=band(s*gate*.38,t,s*gate*.75,t+p*.085)
          if(j%2===0)stripes+=band(x-s*135,t-p*.4,x-s*55,t+p*.4)
        }
      }
      path(edges,'ramp-edge',white,.39)
      path(stripes,'hazard',reflector,.43)
      path(scores,'groove',steel,.31)
      arrow(slope,low+run*.79,Math.min(1110,run*.38),'down-arrow')
      grate(2*gate-190-2*road,(high+end)/2,Math.min(235,(end-high)*.62),-road)
      // Above-grade side protection is drawn back to front. At the public
      // pavement the outer lip and the channel stay flush with the surface.
      for(const sign of [-sx,sx]){
        const x=sign*gate,X=sign*(gate+235),front=sx===sign?X:x
        const start=Math.min(110,L*.035),top=Math.min(680,L*.16),toe=Math.min(165,L*.052)
        const elevation=t=>top+(toe-top)*(t-start)/(high-start)
        const a=sy>0?high:start
        path(face([[front,start],[front,high],[front,high,toe],[front,start,top]]),
          'wing',sign===sx?curb:wall,.86)
        path(face([[x,a],[X,a],[X,a,elevation(a)],[x,a,elevation(a)]]),'end-cap',joint,.85)
        path(face([[x,start,top],[X,start,top],[X,high,toe],[x,high,toe]]),'coping',stone,.84)
        const railX=(x+X)/2,h=Math.min(370,L*.116),thickness=Math.min(85,h*.32)
        const along=t=>[railX,t,elevation(t)+h]
        const first=start+(high-start)*.06,last=high-(high-start)*.07
        let posts=''
        const segments=Math.max(1,n((last-first)/1450))
        for(let j=0;j<=segments;j++){
          const t=first+(last-first)*j/segments
          posts+=face([[railX,t,elevation(t)],[railX,t+thickness,elevation(t+thickness)],
            along(t+thickness),along(t)])
        }
        path(posts,'rail-post',steel,.62)
        path(face([along(first),along(last),[railX,last,elevation(last)+h+thickness],
          [railX,first, elevation(first)+h+thickness]]),'handrail',cap,.92)
      }
    }
    if(road){
      const bed=type==='garage'?'':rect(-gate,0,gate,start)
      path(rect(-half,0,-gate,L)+rect(gate,0,half,L)+bed,'private-slab',slab)
      apron()
    }else path(rect(-half,0,half,L),'private-slab',slab)
    paving()
    const threshold=road?rect(-half,end,-gate,L)+rect(gate,end,half,L):rect(-half,end,half,L)
    path(threshold,'threshold',stone,.82)
    let joints=''
    const pieces=Math.max(2,n(w/1450))
    for(let i=1;i<pieces;i++){
      const x=i*w/pieces-half
      if(road&&Math.abs(x)<=gate)continue
      joints+=edge([x,end],[x,L])
    }
    lines(joints,'sill-joint',.64)
    const rim=road?edge([-half,0],[-half,L],[-gate,L])+edge([gate,L],[half,L],[half,0]):
      edge([-half,0],[-half,L],[half,L],[half,0])
    path(rim,'boundary','none',0,true)
    const pad=Math.ceil(Math.max(I,O)/2)+2
    return {html:'<g data-forecourt="'+type+'" stroke-linejoin="round" stroke-linecap="round">'+result.join('')+'</g>',
      box:[x0-pad,y0-pad,x1-x0+pad*2,y1-y0+pad*2]}
  }
  root.AtlasForecourt={draw,level}
})(globalThis)
