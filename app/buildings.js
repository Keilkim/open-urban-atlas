// Local x follows the street frontage. The entrance faces +y.
// All dimensions and projected stroke widths are in millimetres.
(function (root) {
  'use strict'
  const types = {
    piloti:    [7600,6000,4,3100,2950],
    retail:    [8000,6000,2,3900,3600],
    office:    [14100,11200,7,4500,3650],
    officetel: [16000,10500,10,4000,3050],
    apartment: [20600,9900,12,2950,2950],
    complex:   [54000,36000,12,2950,2950],
    // Public buildings, drawn by civic.js
    community_center:[30000,20000,3,4200,3900],
    library:         [32000,20000,3,4500,4200],
    gymnasium:       [52000,36000,1,12400,3600],
    fire_station:    [26000,19000,2,5500,3600],
    police_box:      [14000,10000,2,3800,3600],
    senior_center:   [12000,9000,1,2800,2800],
    public_toilet:   [8000,6000,1,3600,2800],
    health_center:   [32000,18000,3,4200,3800],
    post_office:     [16000,13000,2,4300,3800],
    daycare:         [16000,19000,2,3300,3200],
    kindergarten:    [18000,20500,2,3500,3400],
    museum:          [45000,28000,2,5000,8000],
    culture_hall:    [50000,36000,3,5000,4500],
    city_hall:       [60000,24000,10,4800,3900]
  }
  const Civic=root.AtlasCivic
  const clamp=(v,a,b)=>Math.max(a,Math.min(b,v))
  const n=Math.round,iso=Math.sqrt(3)/2
  function spec(options={}){
    const type=options.buildingType
    if(typeof type!=='string'||!Object.hasOwn(types,type))return null
    const [width,depth,count,low,step]=types[type],site=type==='complex'
    const w=clamp(n(options.widthMm)||width,site?36000:6000,site?108000:60000)
    const d=clamp(n(options.depthMm)||depth,site?22000:5000,site?80000:type==='gymnasium'?42000:38000)
    const floors=clamp(n(options.floors)||count,site?4:1,24)
    const base=Civic?.plans[type]?.high?.(w,d)||low
    const top=base+(floors-1)*step
    return {type,w,d,floors,base,step,top}
  }
  // Occupied storeys only, excluding parapets and rooftop equipment.
  const height=(options,block)=>block?.floors?spec(options).step*block.floors:spec(options)?.top||0
  // Manual layouts use local coordinates. Resizing scales the plan, leaving
  // tree heights and furniture dimensions in real millimetres. Block indices
  // remain stable for fittings already mounted on a wall or roof.
  function grid({w,d},layout){
    const count=layout?.blocks.length
    const cols=count?(count%3?2:3):w>=78000?3:2
    const rows=count?count/cols:d>=46000?2:1
    return {cols,rows,dx:w/cols,dy:d/rows}
  }
  const scaled=({w,d},layout,p)=>({...p,x:n(p.x*w/layout.widthMm),y:n(p.y*d/layout.depthMm)})
  function blocks(options){
    const config=spec(options)
    if(!config)return []
    const {type,w,d}=config
    if(type!=='complex')return [{x:0,y:0,w,d}]
    const layout=options.compound
    if(layout)return layout.blocks.map(b=>({...scaled(config,layout,b),
      w:n(b.w*w/layout.widthMm),d:n(b.d*d/layout.depthMm)}))
    const {cols,rows,dx,dy}=grid(config)
    const result=[],bw=Math.min(28600,n(dx*.725)),bd=Math.min(15500,n(dy*.48))
    for(let j=0;j<rows;j++)for(let i=0;i<cols;i++)
      result.push({x:n((i+.5)*dx-w/2),y:n((j+.42)*dy-d/2),w:bw,d:bd})
    return result
  }
  // One plan drives the isometric drawing and the overhead editing view.
  function courtyard(options){
    const config=spec(options),{w,d}=config,layout=options.compound
    const list=blocks(options),{cols,rows,dx,dy}=grid(config,layout)
    const entrance={x:n(dx-w/2),y:n(d/2-1550)},fixtures=[],paths=[]
    const path=(part,x,y,w,d)=>paths.push({part,x,y,w,d})
    const tree=(x,y,r)=>fixtures.push({code:'landscape.tree',x:n(x),y:n(y),rotation:0,
      heightMm:Math.max(3000,n(r*.032)*100)})
    for(let j=0;j<rows;j++){
      const y=(j+.82)*dy-d/2
      path('walk',0,y,w-2300,2300)
      for(let i=0;i<cols;i++){
        const b=list[j*cols+i],x=b.x,near=b.y+b.d/2
        if(y-1150>near)path('access',x,(near+y-1150)/2,2250,y-1150-near)
        const depth=Math.min(3300,dy*.08)
        for(const s of [-1,1]){
          const mid=(i+.5+s*.256)*dx-w/2,cy=y+1450+depth/2
          let left=mid-dx*.125,right=mid+dx*.125
          if(cy+depth/2>entrance.y-1450){
            if(mid<entrance.x)right=Math.min(right,entrance.x-3650)
            else left=Math.max(left,entrance.x+5450)
          }
          const length=right-left,cx=(left+right)/2
          if(length<800)continue
          path('garden',cx,cy,length,depth)
          const count=Math.max(1,n(length/3660))
          for(let k=0;k<count;k++)tree(cx+length*((k+.5)/count-.5),cy,Math.min(length/count*.45,depth*.6,1090+(i+k+j)*97))
        }
      }
    }
    for(let i=1;i<cols;i++){
      const x=i*dx-w/2
      path('promenade',x,0,2400,d)
      for(let j=0;j<rows;j++)path('junction',x,(j+.82)*dy-d/2,2400,2300)
      for(let j=0;j<rows*3;j++)for(const s of [-1,1]){
        const xOffset=(dx-list[0].w)/4+500
        tree(x+s*xOffset,(j+.28)*dy/3-d/2,Math.min(1260,dx*.05))
      }
    }
    const gate=layout?layout.gate&&scaled(config,layout,layout.gate):entrance
    const items=layout?layout.fixtures.map(p=>scaled(config,layout,p)):fixtures
    return {paths,plan:{widthMm:w,depthMm:d,blocks:list,gate,fixtures:items}}
  }
  // What stands under the open ground floor of a villa: the stairs and the columns around them.
  const apart=(p,core)=>Math.abs(p.x-core.x)>=core.w/2+250||Math.abs(p.y-core.y)>=core.d/2+250
  function pillars({x,y,w,d},o,vehicle=['drive','garage'].includes(o.frontage)){
    const gate=o.gateWidthMm===3600?1800:1500
    const cd=Math.min(d*.43,3650),cw=Math.min(w*.34,3400,vehicle?w/2-gate-350:w)
    const core={x:vehicle?x-w/2+cw/2+80:x,y:y+d/2-cd/2-490,w:cw,d:cd},across=[],columns=[]
    const nx=Math.max(2,n(w/5150)+1),ny=Math.max(2,n(d/5700)+1)
    if(vehicle){
      const run=w/2-gate-870,count=run<1050?0:Math.ceil(run/5150)
      for(const sign of [-1,1])for(let i=0;i<=count;i++)across.push(x+sign*(w/2-380-(count?run*i/count:0)))
    }else for(let i=0;i<nx;i++)across.push(x+(i/(nx-1)-.5)*(w-760))
    for(const px of across)for(let j=0;j<ny;j++)columns.push({x:px,y:y+(j/(ny-1)-.5)*(d-760),w:440,d:440})
    return {core,columns}
  }
  // Both drawing and host-aware placement use the same terrace equipment.
  function roofFeatures({x,y,w,d},type){
    // Those of a public building are part of its own solids, see civic.js.
    if(Civic?.has(type))return []
    const site=type==='complex'
    const tower=type==='apartment'||site,plant=type==='office'||type==='officetel'
    const cw=Math.min(tower?3980:4520,w*.32),cd=Math.min(3650,d*.34)
    const count=tower?Math.max(1,n(w/21400)):1
    const features=[]
    for(let i=0;i<count;i++){
      const cx=tower?x+w*((i+.5)/count-.5):x-w*.19,cy=y-d*.125
      features.push({x:cx,y:cy,w:cw,d:cd,h:plant?1940:1480})
    }
    if(!site||w>18000){
      const sw=Math.min(plant?3650:2420,w*.26),sd=Math.min(1560,d*.21)
      const rows=plant&&d>=8500?2:1
      for(let i=0;i<rows;i++)features.push({
        x:x+w*(count>1?0:.23),y:y+d*.18-i*(sd+350),w:sw,d:sd,h:plant?860:610,vent:true
      })
    }
    return features
  }
  function draw(item,angle,style,ink,asset,plan){
    // Map footprints and catalogue fixture callbacks both use slot five.
    if(asset&&typeof asset==='object'){plan=asset;asset=null}
    const house=plan&&item.options.buildingType==='house'
    const g=house?{type:'house',base:2950,step:2950,floors:item.options.floors,top:plan.height}:spec(item.options)
    if(!g||!Number.isFinite(angle)||!ink)return null
    const {type,w,d,base,step}=g,site=type==='complex'
    let {floors,top}=g
    const vehicle=!site&&['drive','garage'].includes(item.options.frontage)
    const gate=item.options.gateWidthMm===3600?1800:1500
    const access=f=>vehicle&&f.front&&f.sign>0&&f.span===w
    // A surveyed footprint has its own frontage axis. Project equipment
    // in that frame, and use each wall's actual tangent for its windows.
    const [X,Y]=root.AtlasBearing?.camera(angle)||[angle<180?1:-1,angle===45||angle===315?1:-1]
    const groundScale=root.AtlasBearing?.g??1,lift=root.AtlasBearing?.h??1
    const runPerRise=lift/groundScale
    const [u,v]=plan?plan.axis:[1,0]
    const bx=(X*u+Y*v)*.5,by=(Y*u-X*v)*.5
    const sx=Math.sign(bx)||1,sy=Math.sign(by)||1
    const ax=2*iso*by,ay=-2*iso*bx
    const [ox,oy]=plan?plan.origin:[0,0]
    const {innerWidth:I,outerWidth:O,innerStroke:inner,outerStroke:outer}=ink
    const original=ink.mode==='original'&&!ink.fill
    const paint=key=>ink.fill||style[key]||'#ffffff'
    let wall=paint('buildingFill')
    const roof=paint('roofFill'),pane=paint('windowFill')
    const glass=paint('glassFill'),steel=paint('metalFill'),white=ink.fill||'#ffffff'
    const tint=(c,f)=>original?c.replace(/[0-9a-f]{2}/gi,v=>n(parseInt(v,16)*f).toString(16).padStart(2,'0')):c
    const accent=original?'#397986':roof,trim=original?'#fff5df':steel
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
    const output=[]
    function screen(x,y){
      const X=n(x),Y=n(y)
      x0=Math.min(x0,X);x1=Math.max(x1,X);y0=Math.min(y0,Y);y1=Math.max(y1,Y)
      return X+' '+Y
    }
    const project=(x,y,z=0)=>screen(ox+ax*x+ay*y,oy+bx*x*groundScale+by*y*groundScale-z*lift)
    const footprint=z=>'M'+plan.base.map(([x,y])=>screen(x,y-z*lift)).join(' ')+'Z'
    function path(data,fill='none',scale=0,part='',out=false,room=null){
      const width=out?O:I*scale
      if(!data||(!width&&fill==='none'&&room===null))return
      if(plan&&room!==null)fill='var(--room'+room+','+fill+')'
      output.push('<path d="'+data+'" fill="'+fill+'"'+(part?' data-part="'+part+'"':'')+
        (room===null?'':' data-room="'+room+'"')+
        (width?' stroke="'+(out?outer:inner)+'" stroke-width="'+n(width*100)/100+
          '" data-stroke="'+(out?'outerStroke':'innerStroke')+'"':'')+'/>')
    }
    const poly=pts=>'M'+pts.map(p=>project(...p)).join(' ')+'Z'
    const ring=(x,y,w,d,z=0)=>poly([[x-w/2,y-d/2,z],[x+w/2,y-d/2,z],[x+w/2,y+d/2,z],[x-w/2,y+d/2,z]])
    function prism(x,y,w,d,z,h,color,part='',outline=false,cap=color){
      const X=x+sx*w/2,Y=y+sy*d/2,L=x-sx*w/2,B=y-sy*d/2,t=z+h
      const a=project(X,B,z),b=project(X,Y,z),c=project(L,Y,z)
      const A=project(X,B,t),C=project(L,Y,t),E=project(X,Y,t),F=project(L,B,t)
      path('M'+[a,b,E,A].join(' ')+'Z',tint(color,.84),.78,part)
      path('M'+[c,b,E,C].join(' ')+'Z',tint(color,.94),.78)
      path('M'+[A,F,C,E].join(' ')+'Z',cap,.78)
      if(outline)path('M'+[a,b,c,C,F,A].join(' ')+'Z','none',0,'',true)
    }

    // Combine many panes of the same material into one path. Face coordinates
    // run from the left of the actual wall, not the left of the screen.
    function facade(b,front,side){
      const span=side?side.span:front?b.w:b.d,sign=side?1:front?sy:sx
      const dx=side?(side.b[0]-side.a[0])/span:front?ax:ay
      const dy=side?(side.b[1]-side.a[1])/span:(front?bx:by)*groundScale
      // Positive r points out from the wall. Unproject the plan tangent
      // before its quarter turn, then apply the current slope again.
      const point=side?(u,z,r=0)=>screen(side.a[0]+dx*u-2*iso*dy*r/groundScale,side.a[1]+dy*u+dx*r*groundScale/(2*iso)-z*lift):
        (u,z,r=0)=>front?project(b.x+u-span/2,b.y+sy*(b.d/2+r),z):
        project(b.x+sx*(b.w/2+r),b.y+u-span/2,z)
      const batch=new Map()
      function add(data,fill,scale,part,room=null){
        if(!I&&fill==='none'&&room===null)return
        const key=part+fill+scale+'-'+room
        if(!batch.has(key))batch.set(key,{fill,scale,part,room,data:[]})
        batch.get(key).data.push(data)
      }
      function rect(u,z,w,h,c,k=.65,part='pane'){
        const a=n(dx*w),dyWall=n(dy*w)
        // Bucket neighbouring windows into a few fixed circuits for night views.
        const hash=n(u*17+z*29+b.x*5+b.y*7+(front?1:13)+sign*3)
        const room=['door','storefront','entry'].includes(part)?4:
          ['pane','stair-window','clerestory','office-light'].includes(part)?[3,0,1,2,0,3,1][Math.abs(hash)%7]:null
        add('M'+point(u,z)+'l'+a+' '+dyWall+'v-'+n(h*lift)+'l'+(-a)+' '+(-dyWall)+'Z',c,k,part,room)
      }
      function line(u,z,w,h=0,k=.58,part='frame'){
        if(I)add('M'+point(u,z)+(w?'l'+n(dx*w)+' '+n(dy*w-h*lift):'v'+n(-h*lift)),'none',k,part)
      }
      function flush(){
        for(const {data,fill,scale,part,room} of batch.values())path(data.join(''),fill,scale,part,false,room)
        batch.clear()
      }
      return {span,sign,front,point,rect,line,flush}
    }
    function entry(f,u,w,h){
      const {rect,line}=f
      rect(u,0,w,h,glass,.97,'entry')
      rect(u+120,65,w-240,h-450,pane,.78,'door')
      line(u+w/2,65,0,h-450,.9,'door-frame')
      for(const s of [-1,1])line(u+w/2+s*115,820,0,480,1,'handle')
    }
    // Front doors and their canopies stay in the wings, clear of the
    // retaining walls. A basement entrance opens below the solid plinth.
    function vehicleFront(f){
      const {span,rect,line,point,flush}=f
      const middle=span/2,low=item.options.frontage==='garage'
      const depth=type==='office'?820:460
      const clearance=gate+265,side=middle-clearance
      const max=type==='office'?3940:2040
      const size=Math.min(max,side*.92),margin=Math.min(160,size*.08)
      const height=type==='office'?3000:2460
      const a=middle-gate,b=middle+gate
      const c=original?'#324c58':ink.mode==='diagram'&&!ink.fill?'#889eaf':roof
      rect(a,0,b-a,height,low?wall:c,.9,low?'garage-plinth':'vehicle-door')
      if(low){
        rect(a+220,height*.53,b-a-440,height*.32,glass,.82,'clerestory')
        for(const dx of [-1,0,1])line(middle+dx*(gate-220)/2,height*.53,0,height*.32)
        rect(a,0,b-a,330,steel,.77,'plinth-base')
      }else{
        for(let j=1;j<=6;j++)line(a,200+j*(height-200)/7,b-a)
        rect(a,0,b-a,125,steel,.56,'gate-sill')
      }
      for(const s of [-1,1]){
        const u=middle+s*(clearance+Math.min(280,(side-size)/2)+size/2)-size/2
        rect(u,0,size,height,trim,.95,'portal')
        entry(f,u+margin,size-2*margin,height-160)
        flush()
        path('M'+[point(u,height),point(u+size,height),point(u+size,height,depth),
          point(u,height,depth)].join(' ')+'Z',glass,.8,'canopy')
        path('M'+[point(u,height,depth),point(u+size,height,depth),
          point(u+size,height-130,depth),point(u,height-130,depth)].join(' ')+'Z',steel,.8)
      }
    }
    // Hand-drawn 약국 and 카페 signs. Reading direction stays left to right
    // even when an elevation is viewed from the other side of the street.
    function shopSign(f,u,z,w,index){
      const s=Math.min(56,w/24)
      const direction=plan?1:f.front?sy:-sx
      const at=([a,b])=>f.point(u+direction*s*(a-10),z+(5-b)*s)
      const pharmacy=[[[7,0],[7,6]],[[7,1],[9,1]],[[7,4],[9,4]],[[1,7],[7,7],[7,10]],
        [[12,0],[19,0],[19,4]],[[11,4],[20,4]],[[15.5,4],[15.5,7]],[[12,7],[19,7],[19,10]]]
      const cafe=[[[0,1],[5,1],[5,5],[1,9]],[[0,5],[5,5]],[[7,0],[7,10]],[[7,5],[9,5]],
        [[11,1],[16,1]],[[12,1],[12,9]],[[15,1],[15,9]],[[11,9],[16,9]],[[16,5],[18,5]],
        [[18,0],[18,10]],[[20,0],[20,10]]]
      const sign=index%2?cafe:pharmacy
      if(!(index%2))sign.push(Array.from({length:13},(_,k)=>[2.6+2.45*Math.cos(k*Math.PI/6),3+2.45*Math.sin(k*Math.PI/6)]))
      path(sign.map(seg=>'M'+seg.map(at).join(' ')).join(''),'none',1,'shop-sign')
    }
    // Divided doors, projecting striped awnings and signboards.
    function shops(f,highRise=false){
      const {span,front,sign,rect,line,point,flush}=f
      const main=front&&sign>0,count=Math.max(1,n(span/4250)),pitch=span/count
      const signColors=original?['#397986','#ca694c','#54718e']:[accent,steel,wall]
      const signs=[]
      for(let j=0;j<count;j++){
        const u=j*pitch+155,w=pitch-310,banner=signColors[j%3]
        const h=base-1190,door=Math.min(1620,w*.46)
        rect(u,115,w,h-115,glass,.92,'storefront')
        for(let i=1;i<4;i++)line(u+w*i/4,115,0,h-115,.65)
        line(u,h-455,w)
        const doorX=u+((j%2)?w-door-80:80)
        if((main||(!plan&&!front&&j===0))&&(!access(f)||Math.abs(doorX+door/2-span/2)>gate+2600+door/2))
          entry(f,doorX,door,Math.min(h-180,2350))
        rect(u,h+100,w,870,banner,.92,'sign')
        const left=u+w*.17,mid=h+530
        if(j%2===0){
          rect(left-230,mid-75,460,150,white,.32,'mark')
          rect(left-75,mid-230,150,460,white,.32,'mark')
        }else{
          rect(left-175,mid-175,350,350,white,.65,'mark')
          line(left-95,mid,190,0,.8,'lettering')
        }
        if(main&&!highRise&&(!access(f)||Math.abs(u+w/2-span/2)>gate+2600+w/2))signs.push([u,w,h,banner,j])
        else if(main&&!highRise)signs.push([u,w,h,null,j])
        else {
          line(u+w*.31,mid+86,w*.5,0,1,'lettering')
          line(u+w*.31,mid-79,w*.32,0,.64,'lettering')
        }
      }
      flush()
      for(const [u,w,h,col,j] of signs){
        shopSign(f,u+w*.58,h+530,w*.61,j)
        if(!col)continue
        const a=point(u,h),b=point(u+w,h),c=point(u+w,h-205,565),e=point(u,h-205,565)
        path('M'+[a,b,c,e].join(' ')+'Z',col,.83,'awning')
        path('M'+[e,c,point(u+w,h-340,565),point(u,h-340,565)].join(' ')+'Z',trim,.8)
        let stripes=''
        const count=Math.max(3,n(w/580))
        for(let j=0;j<count;j++){
          const x=u+j*w/count,r=x+w/count*.44
          stripes+='M'+[point(x,h),point(r,h),point(r,h-205,565),point(x,h-205,565)].join(' ')+'Z'
        }
        path(stripes,white,.37,'stripe')
      }
    }
    function retail(f){
      const {rect,line,span,flush}=f
      if(floors>1){
        const count=Math.max(2,n(span/2850)),pitch=span/count
        for(let i=1;i<floors;i++){
          const z=base+(i-1)*step
          rect(0,z,span,200,trim,.75,'lintel')
          for(let j=0;j<count;j++){
            const u=j*pitch+205,w=pitch-410
            rect(u,z+690,w,2290,pane,.84)
            line(u,z+2320,w)
            for(const r of [.31,.69])line(u+w*r,z+690,0,1630)
            rect(u-60,z+560,w+120,130,steel,.65,'sill')
          }
        }
        flush()
      }
      shops(f)
    }
    function office(f){
      const {span,rect,line,flush,point}=f
      const count=Math.max(3,n(span/1650)),pitch=(span-300)/count
      rect(150,140,span-300,top-240,glass,.92,'curtain-wall')
      for(let j=0;j<count;j++)if(j%5===1||j%5===2)
        rect(150+j*pitch,140,pitch,top-240,pane,0,'reflection')
      for(let i=1;i<floors;i++){
        const z=base+(i-1)*step
        for(let j=0;j<count;j+=2)
          rect(175+j*pitch,z+260,Math.min(2,count-j)*pitch-50,step-690,'none',0,'office-light')
        rect(150,z-380,span-300,610,accent,.78,'spandrel')
        line(150,z-600,span-300)
      }
      for(let j=1;j<count;j++){
        const u=150+j*pitch
        if(j%4===0)rect(u-68,140,136,top-240,steel,.56,'fin')
        else line(u,140,0,top-240,.8,'mullion')
      }
      line(150,2880,span-300,0,.9)
      flush()
      if(f.front&&!access(f)){
        const w=Math.min(span*.52,4800),u=(span-w)/2
        rect(u,0,w,3180,trim,1,'portal')
        entry(f,u+240,w-480,2870)
        flush()
        const a=u-280,b=u+w+280
        path('M'+[point(a,3190),point(b,3190),point(b,3190,860),point(a,3190,860)].join(' ')+'Z',glass,.9,'canopy')
        path('M'+[point(a,3190,860),point(b,3190,860),point(b,3020,860),point(a,3020,860)].join(' ')+'Z',steel,.9)
      }
    }
    function officetel(f){
      const {span,rect,line,flush}=f
      const count=Math.max(2,n(span/2320)),pitch=(span-280)/count
      for(let j=0;j<count&&floors>1;j++){
        const u=140+j*pitch,w=pitch-205
        const service=(j%4===3||j===count-1)
        rect(u,base,w,top-base,service?accent:glass,.75,'bay')
        for(let i=1;i<floors;i++){
          const z=base+(i-1)*step
          if(service){
            rect(u+w*.16,z+400,w*.68,790,steel,.7,'louver')
            for(let k=1;k<4;k++)line(u+w*.16,z+400+k*198,w*.68)
            rect(u+w*.16,z+1490,w*.68,1040,glass)
          }else{
            rect(u+95,z+620,w-190,2070,pane,.74)
            line(u+95,z+1360,w-190)
            line(u+w*.64,z+1360,0,1330,.74)
          }
        }
      }
      flush()
      shops(f,true)
    }
    function blockNumber(f,mid,z,size,id){
      const glyphs=['abcdef','bc','abdeg','abcdg','bcfg','acdfg','acdefg']
      const segments=[[0,2,1,0],[1,2,0,-1],[1,1,0,-1],[0,0,1,0],[0,0,0,1],[0,1,0,1],[0,1,1,0]]
      const sign=plan?1:-sx
      for(let i=0;i<3;i++){
        const x=mid+sign*(1.55*i-2.05)*size
        for(const key of glyphs[[1,0,id][i]]){
          const [u,v,dx,dz]=segments[key.charCodeAt(0)-97]
          f.line(x+sign*u*size,z+size*v,sign*dx*size,dz*size,1,'block-number')
        }
      }
    }
    function residential(f,villa=false,id=1){
      const {span,front,rect,line,flush}=f
      const start=villa?1:0
      if(start===floors)return
      const full=front&&f.sign>0
      const groups=front?Math.max(1,n(span/(villa?13200:21400))):1
      const bay=span/groups,core=front?Math.min(villa?1760:3140,bay*.25):0
      for(let k=0;k<groups;k++){
        const mid=(k+.5)*bay,ground=start?base:0
        if(front){
          const size=core*.6
          rect(mid-core/2,ground,core,top-ground,accent,.98,'stair-core')
          for(let i=1;i<floors;i++){
            const z=base+(i-1)*step
            rect(mid-size/2,z+460,size,1660,glass,.86,'stair-window')
            line(mid-size/2,z+1080,size)
          }
          if(!villa&&(!access(f)||Math.abs(mid-span/2)>gate+2600+core*.42))
            entry(f,mid-core*.42,core*.84,2420)
        }else if(!villa){
          // A mostly solid gable with one recessed service shaft.
          const shaft=Math.min(span*.32,3700),u=span*.13
          rect(u,0,shaft,top,accent,.85,'service')
          rect(u+shaft+175,0,210,top,trim,.55,'reveal')
          for(let i=0;i<floors;i++){
            const z=i*step
            rect(u+shaft*.22,z+740,shaft*.56,1440,glass,.84)
            line(u+shaft*.5,z+740,0,1440)
          }
          if(floors>=3)blockNumber(f,span*.735,top-3850,Math.min(1120,span*.09),id)
          if(span<9500)continue
        }
        const length=front?(bay-core)/2:(villa?bay:bay*.44)
        const count=Math.max(1,n(length/(villa?3070:5350)))
        for(let side=0;side<(front?2:1);side++){
          const begin=front?bay*k+side*(length+core):span-length
          for(let j=0;j<count;j++){
            const pitch=length/count,edge=villa?pitch*.135:full?170:pitch*.14
            const u=begin+pitch*j+edge,w=pitch-2*edge
            for(let i=start;i<floors;i++){
              if(!front&&!villa&&floors>=3&&i>=floors-2)continue
              const z=i?base+(i-1)*step:0
              const sill=full?435:920,h=full?1970:1390
              rect(u,z+sill,w,h,pane,.94)
              const cols=Math.max(2,n(w/1250))
              for(let q=1;q<cols;q++)line(u+w*q/cols,z+sill,0,h,.67)
              if(full){
                if(!villa)line(u,z+1960,w)
                rect(u-55,z+210,w+110,225,trim,.85,'balcony')
                line(u,z+1000,w,0,.98,'rail')
                if(villa){
                  for(let r=0;r<5;r++)line(u+w*r/4,z+435,0,565,.52,'baluster')
                }
              }else{
                rect(u-50,z+805,w+100,115,trim,.64,'sill')
                if(villa&&(j+i)%2===0){
                  const left=u+w*.48,width=Math.min(w*.52,840)
                  rect(left,z+180,width,500,steel,.75,'condenser')
                  for(const v of [335,480])line(left+85,z+v,width-170)
                }
              }
            }
          }
        }
      }
      flush()
    }

    // A through-view at grade. Ground markings, columns and enclosed stairs
    // are separate solids, then the first slab bridges the entire bay.
    function parking(b){
      const {x,y,w,d}=b,z=base-240
      path(plan?footprint(0):ring(x,y,w,d),paint('sidewalkFill'),.88,'parking')
      let marks=''
      const slots=Math.max(2,n((w-500)/2560))
      for(let i=0;i<=slots;i++){
        const u=x-(w-500)/2+i*(w-500)/slots
        if(vehicle&&Math.abs(u-x)<gate+425)continue
        const a=y+d/2-300,b=y+d/2-Math.min(4800,d-400)
        if(!plan||plan.fits(u,(a+b)/2,30,a-b))marks+='M'+project(u,a)+' '+project(u,b)
      }
      if(vehicle)for(const s of [-1,1]){
        const u=x+s*gate
        marks+='M'+project(u,y+d/2)+' '+project(u,y-d/2+250)
      }
      path(marks,'none',.62,'parking-line')
      const plain=pillars(b,item.options,vehicle),core=plan?plan.place(plain.core,[]):plain.core
      const solids=core?[core]:[]
      if(plan&&!plan.rectangular)plan.supports(solids)
      else for(const p of plain.columns){
        // A column entirely behind the soffit cannot appear in this projection.
        if(plan?!plan.fits(p.x,p.y,440,440):
          w/2-(p.x-x)*sx>2*Math.abs(bx)*z*runPerRise+220&&d/2-(p.y-y)*sy>2*Math.abs(by)*z*runPerRise+220)continue
        if(!core||apart(p,core))solids.push(p)
      }
      for(const p of solids.sort(order)){
        const stair=p===core
        prism(p.x,p.y,p.w,p.d,0,z,stair?wall:trim,stair?'lobby':'column',true)
        if(stair){
          const f=facade(p,true),width=Math.min(p.w*.74,1770)
          entry(f,(p.w-width)/2,width,2250)
          f.flush()
        }else{
          const col=original?'#e1a446':roof
          for(const side of [true,false]){
            const f=facade(p,side)
            f.rect(0,450,440,250,col,.55,'guard')
            f.flush()
          }
        }
      }
    }
    function rooftop(b){
      const {x,y,w,d}=b
      if(!plan||plan.rectangular){
        path(ring(x,y,w-405,d-405,top),roof,.82,'terrace')
        path(ring(x,y,w-790,d-790,top),roof,.57,'parapet')
      }
      const features=[]
      for(const target of roofFeatures(b,type)){
        const q=plan&&!plan.rectangular?plan.place(target,features):target
        if(q)features.push(q)
      }
      for(const q of features.sort(order)){
        const exposed=(w-q.w)/2+(q.x-x)*sx<2*Math.abs(bx)*q.h*runPerRise||
          (d-q.d)/2+(q.y-y)*sy<2*Math.abs(by)*q.h*runPerRise
        prism(q.x,q.y,q.w,q.d,top,q.h,q.vent?steel:wall,q.vent?'air-unit':'roof-core',exposed,trim)
        if(q.vent){
          const r=q.d*.34,count=q.w>=q.d*1.75?2:1
          for(let i=0;i<count;i++){
            const cx=q.x+q.w*((i+.5)/count-.5)
            path(poly(Array.from({length:10},(_,k)=>[cx+r*Math.cos(k*Math.PI/5),q.y+r*Math.sin(k*Math.PI/5),top+q.h])),
              accent,.7,'fan')
          }
        }else{
          const f=facade(q,true)
          f.rect(q.w*.15,top+300,q.w*.7,q.h*.46,glass,.82,'grille')
          for(let j=1;j<3;j++)f.line(q.w*.15,top+300+q.h*.46*j/3,q.w*.7)
          f.flush()
          path(ring(q.x,q.y,q.w-270,q.d-270,top+q.h),roof,.7,'cap')
        }
      }
    }
    // The catalogue house (art/more-city.js) has fixed-size elevations.
    // Keep its brick plinth, paired windows, sill bands and covered entry
    // while fitting the available bays on each measured face.
    function houseFront(f){
      const {span,rect,line,point,flush}=f
      const count=Math.max(1,n(span/3650)),pitch=span/count
      const door=f.front&&span>2550?Math.floor(count/2):-1
      rect(0,0,span,base-165,original?(f.front?'#d37954':'#a45239'):wall,.7,'brick')
      rect(0,0,span,302,original?'#957f72':steel,.42,'plinth')
      for(let i=0;i<floors;i++){
        const z=i*step
        if(i)rect(0,z-165,span,176,white,.82,'lintel')
        for(let j=0;j<count;j++){
          if(i===0&&j===door)continue
          const w=pitch*.59,left=pitch*(j+.5)-w/2
          const bottom=z+(i?560:708),h=i?1510:1340
          rect(left,bottom,w,h,pane,.95)
          rect(left,bottom+h*.86,w,h*.14,original?'#548691':glass,.55,'transom')
          if(i)rect(left-105,bottom-130,w+210,130,original?'#f5d2a2':trim,.7,'sill')
          const cols=i?3:2
          for(let k=1;k<cols;k++)line(left+w*k/cols,bottom,0,h,.85,'mullion')
        }
      }
      rect(0,top-240,span,240,original?'#12595c':roof,.95,'eave')
      if(door<0)return
      const w=Math.min(1670,pitch*.72),x=(door+.5)*pitch
      entry(f,x-w/2,w,2180)
      flush()
      const l=x-.62*w,r=x+.62*w
      path('M'+[point(l,2380),point(r,2380),point(r,2380,326),point(l,2380,326)].join(' ')+'Z',white,.82,'canopy')
      path('M'+[point(l,2380,326),point(r,2380,326),point(r,2196,326),point(l,2196,326)].join(' ')+'Z',trim,.8)
    }
    function elevation(f,villa,number){
      if(house)houseFront(f)
      else if(type==='retail')retail(f)
      else if(type==='office')office(f)
      else if(type==='officetel')officetel(f)
      else residential(f,villa,number)
      f.flush()
    }
    function surveyed(b){
      const villa=type==='piloti',bottom=villa?base-240:0
      if(villa)parking(b)
      for(const side of plan.walls){
        const {a,b:end,span,i}=side
        const wallPoint=(q,z)=>screen(q[0],q[1]-z*lift)
        path('M'+[wallPoint(a,bottom),wallPoint(end,bottom),wallPoint(end,top),wallPoint(a,top)].join(' ')+'Z',
          tint(wall,end[1]>a[1]?.94:.84),1,'shell',true)
        if(end[0]-a[0]<span*.05||span<1600)continue
        const f=facade(b,i===plan.front,side)
        if(villa)f.rect(0,bottom,span,240,trim,.91,'beam')
        elevation(f,villa,1)
      }
      if(plan.gable)output.push(plan.gable)
      else{
        path(footprint(top),plan.rectangular&&!house?trim:roof,1,'roof',true)
        if(!house)rooftop(b)
      }
    }
    function building(b){
      floors=b.floors||g.floors
      top=height(item.options,b)
      wall=ink.fill||b.fill||paint('buildingFill')
      output.push('<g data-part="block" data-member="b'+(b.number-1)+'">')
      const villa=type==='piloti',bottom=villa?base-240:0
      if(villa)parking(b)
      prism(b.x,b.y,b.w,b.d,bottom,top-bottom,wall,'shell',false,trim)
      for(const front of [false,true]){
        // At an exact diagonal one facade is edge-on. Don't stack its
        // doors, signs and windows into a single vertical line.
        if(!(front?by:bx))continue
        const f=facade(b,front)
        if(villa)f.rect(0,bottom,f.span,240,trim,.91,'beam')
        elevation(f,villa,b.number)
        if(!villa&&access(f))vehicleFront(f)
      }
      const X=b.x+sx*b.w/2,Y=b.y+sy*b.d/2,L=b.x-sx*b.w/2,B=b.y-sy*b.d/2
      path(poly([[X,B,bottom],[X,Y,bottom],[L,Y,bottom],[L,Y,top],[L,B,top],[X,B,top]]),'none',0,'outline',true)
      rooftop(b)
      output.push('</g>')
    }

    const order=(a,b)=>(a.x-b.x)*bx+(a.y-b.y)*by
    function fixture(p){
      const {x,y,code,rotation,heightMm}=p
      const [u,v]=project(x,y).split(' ').map(Number)
      const facing=root.AtlasBearing?.normal(angle+rotation)??(angle+rotation)%360,m=root.ATLAS?.items?.[code]
      const size=heightMm&&m?heightMm/m.design.dimensions[2]:1
      const view=!root.AtlasBearing?.tilted&&m?.views[facing]||root.AtlasMapModels?.draw(code,facing)
      if(view){
        const [a,b,width,depth]=view.bounds
        x0=Math.min(x0,Math.floor(u+a*size));x1=Math.max(x1,Math.ceil(u+(a+width)*size))
        y0=Math.min(y0,Math.floor(v+b*size));y1=Math.max(y1,Math.ceil(v+(b+depth)*size))
      }
      const art=asset?asset(code,facing):view?.body||root.VIEWS?.[code]?.[facing]||''
      output.push('<g data-part="'+(heightMm?'tree':'fixture')+'" data-member="f'+p.index+
        '" data-code="'+code+'" transform="translate('+u+' '+v+') scale('+size+')">'+art+'</g>')
    }
    // A shared gate spans the 2.4 m promenade. Both column shoes and
    // the glazed guard room stand outside the clear pedestrian route.
    function portal({x,y}){
      wall=paint('buildingFill')
      const booth={x:x+3640,y,w:2100,d:1800}
      const posts=[-1,1].map(s=>({x:x+s*1900,y,w:860,d:1350}))
      output.push('<g data-part="complex-entrance" data-member="gate">')
      for(const q of [...posts,booth].sort(order)){
        if(q===booth){
          prism(q.x,y,q.w,q.d,0,2580,wall,'guard-booth',true)
          for(const front of [true,false]){
            const f=facade(q,front),span=f.span
            if(!front&&sx>0)f.rect(85,35,span/2-85,2340,trim,.9,'booth-door')
            f.rect(110,870,span-220,1440,glass,.85,'entry')
            f.line(span/2,870,0,1440)
            f.line(110,2010,span-220)
            if(!front&&sx>0)f.line(span/2-210,740,130,0,1,'handle')
            f.flush()
          }
          prism(q.x,y,2300,2030,2580,190,accent,'booth-eave',true,trim)
        }else{
          prism(q.x,y,1100,1620,0,350,steel,'gate-base')
          prism(q.x,y,q.w,q.d,350,3450,trim,'gate-pillar',true)
          const f=facade(q,true)
          f.rect(235,560,390,3020,accent,.8,'gate-inlay')
          f.rect(330,2550,200,780,pane,.7,'entry')
          f.flush()
        }
      }
      const lintel={x:x+900,y,w:8400,d:2320}
      prism(lintel.x,y,lintel.w,lintel.d,3800,720,accent,'gate-canopy',true,roof)
      path(ring(x,y,2500,1440,4520),glass,.82,'gate-skylight')
      const f=facade(lintel,true)
      f.rect(0,3880,lintel.w,90,trim,.5,'gate-trim')
      // Three stepped bars form the same small tower motif on both faces.
      for(const [i,h] of [200,360,280].entries())f.rect(3040+i*195,4050,145,h,trim,.6,'gate-mark')
      f.flush()
      output.push('</g>')
    }
    let sitePlan,ground=''
    if(plan)surveyed(plan.block)
    else if(site){
      const {paths,plan}=courtyard(item.options)
      sitePlan=plan
      path(ring(0,0,w,d),paint('sidewalkFill'),0,'courtyard',true)
      for(const {part,x,y,w,d} of paths){
        const garden=part==='garden'
        const color=garden?original?'#c5d9a7':paint('glassFill'):paint('curbFill')
        path(ring(x,y,w,d),color,part==='junction'?0:garden?.58:.65,part)
      }
      ground=output.splice(0).join('')
      const objects=plan.blocks.map((b,i)=>({...b,number:i+1}))
      if(plan.gate)objects.push({...plan.gate,portal:true})
      objects.push(...plan.fixtures.map((p,index)=>({...p,index})))
      for(const member of objects.sort(order)){
        if(member.code)fixture(member)
        else if(member.portal)portal(member)
        else building(member)
      }
    }else if(Civic?.has(type)){
      // Its paved ground is painted before the shadows, everything else after them.
      const from=output.push('<g data-part="block">'),paved=()=>{ground=output.splice(from).join('')}
      Civic.draw(g,{paved,bx,by,rise:.5*groundScale/lift,project,path,poly,facade,tint,original,
        mono:!!ink.fill||ink.mode==='mono',colours:{wall,roof,pane,glass,steel,trim,white,slab:paint('sidewalkFill')}})
      output.push('</g>')
    }else building({x:0,y:0,w,d,number:1})
    const pad=Math.ceil(Math.max(I,O)/2)+3
    const wrap=body=>'<g data-building="'+type+'" stroke-linejoin="round" stroke-linecap="round">'+body+'</g>'
    const solids=output.join('')
    return {
      html:wrap(ground+solids),
      ...(ground?{sitePlan,ground:wrap(ground),solids:wrap(solids)}:{}),
      box:[x0-pad,y0-pad,x1-x0+pad*2,y1-y0+pad*2]
    }
  }
  // The walls and the roof that fittings hang on, and what already stands there.
  const host=options=>Civic?.has(options.buildingType)?[Civic.body(spec(options))]:
    blocks(options).map(b=>({...b,top:height(options,b)}))
  const equipment=(options,block)=>Civic?.has(options.buildingType)?Civic.roof(spec(options)):roofFeatures(block,options.buildingType)
  root.AtlasBuildings={draw,blocks,height,spec,roofFeatures,
    pillars:(b,o)=>{const {core,columns}=pillars(b,o);return {core,columns:columns.filter(p=>apart(p,core))}},courtyard,host,equipment}
})(globalThis)
