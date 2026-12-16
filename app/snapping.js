// Module dimensions and contacts are calculated in world millimetres, before projection.
(function (global) {
'use strict'
const ROAD='road.straight', JUNCTION='road.intersection.four_way', CROSSING='crossing.assembly', ZEBRA='crossing.zebra'
const PAVING='sidewalk.paving', BORDER='sidewalk.border', RAMP='curb.ramp'
const widths=[3000,4500,6000,7200,8400,9600,13200,19200]
const kerbs={
  'curb.straight.high':['high','high'], 'curb.straight.low':['low','low'],
  'curb.transition.left':['high','low'], 'curb.transition.right':['low','high']
}
// Also allow the geometry functions to run in Node without loading the entire catalogue.
const tiles={
  [ROAD]:[7200,7200], [PAVING]:[3000,3000], [BORDER]:[2400,480],
  'sidewalk.tactile.dot':[600,600], 'sidewalk.tactile.line':[600,600],
  'drainage.trench':[1800,300]
}
const axis=r=>[[1,0],[0,1],[-1,0],[0,-1]][((r/90)%4+4)%4]
const roadWidth=o=>{
  const w=o.options?.roadWidthMm
  return widths.includes(w)||Number.isInteger(w)&&global.AtlasGround?.dragWidth?.(w)===w?w:7200
}
const lengthToExit=o=>roadWidth(o)/2+15000
const isRoad=c=>c===ROAD||c===JUNCTION
const isCrossing=c=>c===CROSSING||c===ZEBRA
const isKerb=c=>Object.hasOwn(kerbs,c)
const edgeModule=c=>isKerb(c)||c===PAVING||c===BORDER
// Leave space between grid lines even when the grid is very fine.
function grid(n,step){
  if(!(step>0))return n
  const line=Math.round(n/step)*step||0
  return Math.abs(line-n)<=Math.min(step*.1,45)?line:n
}
const gridPoint=([x,y,z=0],step)=>[grid(x,step),grid(y,step),z]
const labelWidth=w=>(w/1000)+' m'
const point=([x,y],r,u,v,z)=>{
  const [a,b]=axis(r)
  return [x+a*u-b*v,y+b*u+a*v,z]
}
const segment=(origin,r,u,span,z)=>[point(origin,r,u,-span/2,z),point(origin,r,u,span/2,z)]

function localSize(o){
  const {code,options:opt={}}=o
  if(code.startsWith('drawing.'))return [opt.widthMm,opt.depthMm]
  const width=roadWidth(o)
  if(code===JUNCTION)return [width+30000,width+30000]
  if(code===ROAD&&opt.lengthMm!=null)return [opt.lengthMm,width]
  if(isCrossing(code))return [opt.widthMm||3000,width]
  if(code===RAMP)return [opt.widthMm||1800,1500]
  const m=global.ATLAS?.items?.[code]
  const base=m?.design?.dimensions||tiles[code]||(isKerb(code)?[1200,300]:null)
  if(!base){
    // Auxiliary recipes have no declared footprint. Bound their expanded parts instead.
    if(m?.recipeId&&global.Recipes){
      const parts=global.Recipes.expand({...o,position:[0,0,0],rotation:0}).parts
      let w=0,d=0
      for(const p of parts){
        const [a,b]=size(p)
        w=Math.max(w,2*Math.abs(p.position[0])+a)
        d=Math.max(d,2*Math.abs(p.position[1])+b)
      }
      if(w&&d)return [w,d]
    }
    return [1000,1000]
  }
  const repeat=m?.stretchPolicy?.mode==='tile'||(!m&&code!==BORDER&&
    (Object.hasOwn(tiles,code)||code.startsWith('curb.straight.')))
  const count=repeat?Math.min(12,Math.max(1,Math.trunc(opt.repeat)||1)):1
  const scale=global.AtlasAvenue?.isTree(code)&&opt.heightMm?opt.heightMm/base[2]:opt.size>0?opt.size:1
  const length=code===ROAD?7200:opt.widthMm||base[0]
  return [length*count*scale,(code===ROAD?width:code===PAVING?opt.walkWidthMm||3000:code==='road.island'?opt.depthMm||base[1]:opt.buildingType?opt.depthMm:base[1])*scale]
}

function size(o){
  const [w,d]=localSize(o)
  return o.rotation%180?[d,w]:[w,d]
}

// Follow the two lines through the pointer to their exposed edges. A paved
// strip may be one long repeat, many square tiles, or several adjacent rows.
// Do not use the bounding rectangle of a whole L-shaped paving group.
function walkRun(point,objects){
  const rows=[[],[]]
  let host
  for(const o of objects){
    if(o.code!==PAVING||o.options?.site)continue
    const [x,y,z=0]=o.position,[w,d]=size(o),top=z+(o.options?.walkHeightMm??150)
    const b=[x-w/2,y-d/2,x+w/2,y+d/2]
    const hitX=b[0]<=point[0]&&point[0]<=b[2],hitY=b[1]<=point[1]&&point[1]<=b[3]
    if(hitX&&hitY&&(!host||top>host.top||top===host.top&&o.instanceId<host.o.instanceId))host={o,top}
    if(hitY)rows[0].push({lo:b[0],hi:b[2],top})
    if(hitX)rows[1].push({lo:b[1],hi:b[3],top})
  }
  if(!host)return null
  const bounds=[]
  for(const u of [0,1]){
    let start=-Infinity,end=-Infinity
    for(const {lo,hi,top} of rows[u].sort((a,b)=>a.lo-b.lo)){
      if(top!==host.top)continue
      if(lo>end+1){
        if(end>=point[u])break
        start=lo
      }
      end=Math.max(end,hi)
    }
    bounds[u]=start
    bounds[u+2]=end
  }
  const x=bounds[2]-bounds[0],y=bounds[3]-bounds[1]
  return {bounds,host:host.o,top:host.top,axis:x>1.25*y?0:y>1.25*x?1:null}
}

// A bare zebra and a crossing kit paint the same band. Compare their
// footprints even across a road seam, allowing bands to meet edge to edge.
function crossingArea(a,b){
  if(Math.abs(a.position[2]-b.position[2])>.01)return 0
  const left=size(a),right=size(b)
  let area=1
  for(let i=0;i<2;i++){
    const distance=Math.abs(a.position[i]-b.position[i])
    const length=Math.min(left[i],right[i],(left[i]+right[i])/2-distance)
    if(length<.01)return 0
    area*=length
  }
  return area
}
function overlappingCrossing(item,objects,before,originals){
  for(const other of objects){
    if(!isCrossing(other.code)||other.instanceId===item.instanceId)continue
    const area=crossingArea(item,other)
    if(!area)continue
    // An old drawing can already have overlapping paint. Keep it editable
    // and allow users to separate the two bands in stages.
    if(!before||area>crossingArea(before,originals?.get(other.instanceId)||other)+.001)return other
  }
}

// Painted bands can meet while a signal base would stand on the neighbouring
// slope. Reserve the same mast slot even when sidewalks are drawn last.
function signalConflict(item,objects,before,originals){
  const G=global.AtlasGround
  if(!G?.expand||!G.support)return
  const peers=objects.filter(o=>o.code===CROSSING&&o.instanceId!==item.instanceId&&
    Math.abs(o.position[2]-item.position[2])<.01)
  if(!peers.length)return
  const gap=(a,b)=>Math.hypot(a.position[0]-b.position[0],a.position[1]-b.position[1])-
    ((a.options.widthMm||3000)+(b.options.widthMm||3000))/2
  const conflicts=(a,b,layout)=>{
    const v=a.rotation%180?0:1
    const needsSlot=(signal,walk)=>signal.options.signals!==false&&walk.options.lowering!=='off'
    // The mast centre is 1450 mm beyond the stripe with a 190 mm base
    // radius. A raised sidewalk adds a 1200 mm shoulder on the other cut.
    if(a.rotation%180===b.rotation%180&&Math.abs(a.position[v]-b.position[v])<.01&&
       roadWidth(a)===roadWidth(b)&&gap(a,b)<1450+190+1200&&
       (needsSlot(a,b)||needsSlot(b,a)))return true
    const first=G.attach(a,layout),second=G.attach(b,layout)
    function obstructs(root,other){
      return G.expand(root).parts.some(part=>{
        if(part.code!=='traffic_control.signal.pole')return false
        const p=part.position,axis=other.rotation%180?1:0
        const edge=[...p]
        edge[axis]+=Math.sign(other.position[axis]-p[axis])*190
        return G.support(other,edge)?.priority===4
      })
    }
    return obstructs(first,second)||obstructs(second,first)
  }
  let layout
  for(const other of peers){
    if(item.rotation%180!==other.rotation%180||gap(item,other)>2900)continue
    layout??=G.context(objects.filter(o=>o.instanceId!==item.instanceId).concat(item))
    if(!conflicts(item,other,layout))continue
    const oldPeer=originals?originals.get(other.instanceId):other
    if(before&&oldPeer&&gap(before,oldPeer)<=gap(item,other)&&
       conflicts(before,oldPeer,G.context(originals?[...originals.values()]:objects)))continue
    return other
  }
}

// The whole painted width needs straight pavement. Join collinear modules
// before checking the ends, and exclude the openings at bends and junctions.
// The placement hint and the fit below must agree on usable roads.
const hasRoad=objects=>objects.some(o=>o.code===ROAD)
function crossingFit(candidate,objects,step=0,tolerance=0,checkJoins=true,network){
  const p=candidate.position,half=(candidate.options?.widthMm||3000)/2
  let best,score=Infinity
  for(const road of objects){
    if(road.code!==ROAD)continue
    const r=road.rotation||0,u=r%180?1:0,v=1-u,q=road.position
    const [length,width]=localSize(road),across=Math.abs(p[v]-q[v])
    if(across>width/2+tolerance||Math.abs(p[u]-q[u])>length/2||across>=score)continue
    const center=q[u]+grid(p[u]-q[u],step)
    let lo=q[u]-length/2,hi=q[u]+length/2
    if(checkJoins)network??=global.AtlasGround?.context(objects).network
    // Only look for a neighbouring module if a stripe crosses an end.
    const deck=[road]
    if(center-half<lo||center+half>hi){
      const more=[]
      for(const other of objects){
        if(other===road||other.code!==ROAD||(other.rotation||0)%180!==r%180||
          other.position[v]!==q[v]||other.position[2]!==q[2]||roadWidth(other)!==width)continue
        const mid=other.position[u],d=localSize(other)[0]/2
        const distance=Math.max(0,Math.abs(mid-center)-d)
        if(distance<=half+tolerance)more.push({lo:mid-d,hi:mid+d,distance,other})
      }
      // Check nearest edges first so short connecting pieces are not skipped.
      for(const part of more.sort((a,b)=>a.distance-b.distance)){
        if(part.hi<lo-10||part.lo>hi+10)continue
        lo=Math.min(lo,part.lo);hi=Math.max(hi,part.hi);deck.push(part.other)
      }
    }
    for(const tile of deck){
      const join=network?.byId.get(tile.instanceId)
      if(!join)continue
      const dir=tile.rotation>=180?-1:1
      for(const cut of join.edges){
        const a=tile.position[u]+dir*cut.from,b=tile.position[u]+dir*cut.to
        if(center<(a+b)/2)hi=Math.min(hi,a,b)
        else lo=Math.max(lo,a,b)
      }
    }
    if(hi-lo<2*half)continue
    const along=Math.max(lo+half,Math.min(hi-half,center)),shift=Math.abs(along-center)
    if(shift>tolerance||across+shift>=score)continue
    score=across+shift
    const position=[...q]
    position[u]=along
    best={targetId:road.instanceId,position,rotation:r,options:{...candidate.options,roadWidthMm:width},
      label:'횡단보도 · 차도 '+labelWidth(width),guide:segment(position,r,0,width,q[2])}
  }
  return best
}

// A crossing can straddle the seam between two straight modules. Compare
// the entire supporting deck before and after an edit, not a single host ID.
// A different corner radius at a nearby junction must never delete a kit.
function lostCrossings(before,after,checkJoins=false){
  const walks=before.filter(o=>o.code===CROSSING)
  if(!walks.length)return []
  const roads=before.filter(o=>o.code===ROAD),next=after.filter(o=>o.code===ROAD)
  // Deletion cares only about the supporting deck. During road edits,
  // use the whole network for corner cuts, but only the aligned deck for
  // support. A perpendicular street cannot take over an existing crossing.
  const oldJoins=checkJoins?global.AtlasGround?.context(roads).network:undefined
  const newJoins=checkJoins?global.AtlasGround?.context(next).network:undefined
  const supported=(walk,all,network)=>{
    const v=walk.rotation%180?0:1
    const aligned=all.filter(o=>o.rotation%180===walk.rotation%180&&roadWidth(o)===roadWidth(walk)&&
      o.position[v]===walk.position[v]&&o.position[2]===walk.position[2])
    return crossingFit(walk,aligned,0,0,checkJoins,network)
  }
  const updates=new Map(after.filter(o=>o.code===CROSSING).map(o=>[o.instanceId,o]))
  return walks.filter(o=>updates.has(o.instanceId)&&supported(o,roads,oldJoins)&&!supported(updates.get(o.instanceId),next,newJoins))
}

function resolve(candidate,objects,step=100,reach=600){
  const {position:[x,y,z=0],rotation=0,code}=candidate
  const options={...candidate.options}
  const result={position:gridPoint(candidate.position,step),rotation,options,label:''}
  if(!(step>0))return result
  if(code===RAMP)return (reach>0&&global.AtlasCurbBrush?.snap(candidate,objects,step,reach))||result
  if(code===global.AtlasAvenue?.guard){
    let dist=Math.min(reach,650)
    for(const tree of objects)if(global.AtlasAvenue.isTree(tree.code)){
      const [a,b]=tree.position,d=Math.hypot(x-a,y-b)
      if(d<=dist){dist=d;result.position=[a,b,z];result.label='가로수 중심';result.targetId=tree.instanceId}
    }
  }
  if(!(reach>0)||!(isRoad(code)||edgeModule(code)||isCrossing(code)))return result

  const [length,depth]=localSize(candidate)
  let best=null, score=Infinity, adjacentHeight,targetId
  // An exact end contact beats a generic side alignment within the same neighbourhood.
  function offer(position,r,guide,label,roadWidthMm,priority=0,distance=Math.hypot(x-position[0],y-position[1])){
    if(distance>reach)return
    const rank=distance+priority*(reach+1)
    if(rank>=score)return
    score=rank
    const opts={...options}
    if(roadWidthMm)opts.roadWidthMm=roadWidthMm
    if((code===PAVING||isKerb(code))&&options.walkHeightMm==null&&adjacentHeight!=null)
      opts.walkHeightMm=adjacentHeight
    best={position,rotation:r,guide,label,options:opts,targetId}
  }

  for(const target of objects){
    if(target===candidate||(candidate.instanceId!=null&&target.instanceId===candidate.instanceId))continue
    const {code:c,rotation:r=0,position:origin}=target
    targetId=target.instanceId
    adjacentHeight=c===JUNCTION||c===PAVING||isKerb(c)?target.options?.walkHeightMm:undefined
    if(code===ROAD&&c===PAVING){
      // Road laid after the sidewalk. Preserve the chosen road width.
      const [a,b]=axis(r),[long,wide]=localSize(target)
      const u=(x-origin[0])*a+(y-origin[1])*b
      const v=(y-origin[1])*a-(x-origin[0])*b
      const sign=v<0?-1:1,edge=sign*wide/2
      if(Math.abs(u)<=long/2+length/2){
        const along=grid(u,step),offset=edge+sign*depth/2
        offer(point(origin,r,along,offset,z),r,[point(origin,r,-long/2,edge,z),point(origin,r,long/2,edge,z)],'보도 옆 차도',null,2,Math.abs(v-offset))
      }
      continue
    }
    if(isRoad(code)){
      if(!isRoad(c))continue
      const w=roadWidth(target)
      if(code===JUNCTION&&(w<6000||!widths.includes(w)))continue
      const arm=c===JUNCTION?lengthToExit(target):localSize(target)[0]/2
      const extension=code===JUNCTION?w/2+15000:length/2
      // A straight module has two ends. A junction has one exit per local direction.
      for(const turn of (c===JUNCTION?[0,90,180,270]:[0,180])){
        const dir=(r+turn)%360
        const center=point(origin,dir,arm+extension,0,z)
        const angle=code===JUNCTION?rotation:c===JUNCTION?dir:r
        const label=(c===JUNCTION?'사거리 출구':'도로 연결')+' · '+labelWidth(w)
        offer(center,angle,segment(origin,dir,arm,w,z),label,w)
      }
      continue
    }

    if(c===ROAD){
      const [long,w]=localSize(target),[a,b]=axis(r)
      const u=(x-origin[0])*a+(y-origin[1])*b
      const v=(y-origin[1])*a-(x-origin[0])*b
      const along=Math.min(long/2,Math.max(-long/2,grid(u,step)))
      if(isCrossing(code)){
        // A crossing binds to the deck under the cursor, even far from its centreline.
        if(Math.abs(u)<=long/2&&Math.abs(v)<=w/2&&Math.abs(v)<score){
          score=Math.abs(v)
          best={targetId,position:point(origin,r,along,0,z),rotation:r,options:{...options,roadWidthMm:w},
            label:'횡단보도 · 차도 '+labelWidth(w),guide:segment(origin,r,along,w,z)}
        }
      }else{
        const sign=v<0?-1:1,side=sign*w/2
        const offset=side+sign*depth/2
        const delta=Math.hypot(Math.max(0,Math.abs(u)-long/2),v-offset)
        const guide=[point(origin,r,-long/2,side,z),point(origin,r,long/2,side,z)]
        const facing=code.startsWith('curb.transition.')&&sign>0?(r+180)%360:r
        offer(point(origin,r,along,offset,z),facing,guide,isKerb(code)?'차도 옆 연석':'차도 옆 보도',null,1,delta)
      }
      continue
    }

    if(!edgeModule(code))continue
    if(c===JUNCTION){
      // The junction already owns its kerbs and paving. Continue them beyond an exit.
      if(code!==PAVING&&code!=='curb.straight.high')continue
      const end=lengthToExit(target)
      for(const turn of [0,90,180,270]){
        const dir=(r+turn)%360
        for(const side of [-1,1]){
          const corner=(turn/90+(side<0?3:0))%4
          adjacentHeight=target.options?.arms?.[corner]?.walkHeightMm??target.options?.walkHeightMm
          const offset=side*(roadWidth(target)+depth)/2
          const joint=point(origin,dir,end,offset,z)
          offer(point(joint,dir,length/2,0,z),dir,segment(joint,dir,0,depth,z),
            code===PAVING?'사거리 보도 연결':'사거리 연석 연결')
        }
      }
      continue
    }

    const kerb=isKerb(code)
    if(kerb?!isKerb(c):c!==code)continue
    const [long,wide]=localSize(target)
    for(const sign of [-1,1]){
      if(kerb&&kerbs[c][sign>0?1:0]!==kerbs[code][sign>0?0:1])continue
      const joint=sign*long/2
      offer(point(origin,r,joint+sign*length/2,0,z),r,segment(origin,r,joint,Math.min(depth,wide),z),
        kerb?'연석 연결':'보도 연결')
      if(code===PAVING){
        const normal=(r+90)%360
        offer(point(origin,r,0,sign*(wide+depth)/2,z),r,
          segment(origin,normal,sign*wide/2,Math.min(long,length),z),'보도 나란히')
      }
    }
  }
  return best||result
}

const api={resolve,size,grid,gridPoint,walkRun,crossingFit,overlappingCrossing,signalConflict,lostCrossings,hasRoad}
global.AtlasSnap=api
if(typeof module!=='undefined'&&module.exports)module.exports=api
})(typeof window!=='undefined'?window:globalThis)
