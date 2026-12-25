// Scene coordinates are millimetres. Quarter turns let us compare all edges on
// two world axes, then convert the result to the receiving tile's coordinates.
(function(global){
'use strict'
const EPS=10,TRANSITION=1200
const frames=[
  {u:0,v:1,sign:[1,1]}, {u:1,v:0,sign:[-1,1]},
  {u:0,v:1,sign:[-1,-1]}, {u:1,v:0,sign:[1,-1]}
]
const frame=obj=>frames[(((obj.rotation||0)/90)%4+4)%4]
const repeat=o=>Math.min(12,Math.max(1,Math.trunc(o.repeat)||1))
const width=o=>(o.roadWidthMm||7200)/2
const z=obj=>obj.position[2]||0
const byStart=(a,b)=>a.from-b.from
function byEdge(a,b){
  if(a.axis!==b.axis)return a.axis==='x'?-1:1
  return a.sign-b.sign||a.baseZ-b.baseZ||byStart(a,b)
}

// Coalesce neighbouring road segments and overlapping cuts, preserving gaps.
function merge(rows){
  if(rows.length<2)return
  rows.sort(rows[0].axis?byEdge:byStart)
  let count=0
  for(const row of rows){
    const last=rows[count-1]
    if(last&&last.axis===row.axis&&last.sign===row.sign&&last.baseZ===row.baseZ&&row.from<=last.to+EPS)
      last.to=Math.max(last.to,row.to)
    else rows[count++]=row
  }
  rows.length=count
}

function addRoad(road,tiles,walks,roads){
  const {u,v,sign}=frame(road),o=road.options||{},p=road.position
  const half=width(o),length=(o.lengthMm??7200*repeat(o))/2
  for(const tile of tiles){
    const d=p[v]-tile.p[v]
    if(Math.abs(Math.abs(d)-half-tile.half[v])>EPS)continue
    const x=(p[u]-tile.p[u])*tile.sign[u]
    const from=Math.max(-tile.half[u],x-length),to=Math.min(tile.half[u],x+length)
    if(to<=from)continue
    tile.contacts.push({axis:v===tile.x?'x':'y',sign:Math.sign(d)*tile.sign[v],
      from,to,baseZ:z(road)-tile.z,cuts:[]})
  }
  // Cut the longitudinal lines around the walk. An assembly also clears
  // its two roadside inlets. Stop bars run between centre and edge lines.
  const cuts=[]
  for(const walk of walks){
    if(frame(walk).u!==u||Math.abs(walk.position[v]-p[v])>EPS||Math.abs(z(walk)-z(road))>EPS)continue
    const x=(walk.position[u]-p[u])*sign[u],half=(walk.options?.widthMm||3000)/2+(walk.code==='crossing.zebra'?160:1100)
    const from=Math.max(-length,x-half),to=Math.min(length,x+half)
    if(to>from)cuts.push({from,to})
  }
  if(cuts.length){
    merge(cuts)
    roads.set(road.instanceId,cuts)
  }
}

// Keep a cut's original endpoints in each tile's local coordinates. A partial
// overlap must not introduce a new transition at the seam between two tiles.
function cut(tile,u,v,normal,center,half){
  const axis=v===tile.x?'x':'y',sign=normal*tile.sign[v]
  const x=(center-tile.p[u])*tile.sign[u]
  const from=x-half,to=x+half
  for(const edge of tile.contacts){
    // Send the same unpadded cut to a neighbour touched only by the shoulder.
    // AtlasSlabs applies the actual transition and clips against the tile.
    if(edge.axis===axis&&edge.sign===sign&&from-TRANSITION<edge.to&&to+TRANSITION>edge.from)
      edge.cuts.push({from,to})
  }
}

// Compare the openings along the same continuous kerb, in crossing coordinates.
// A manual ramp is authoritative even when its centre is a grid step off.
function matchRamps(root,side,edge,half,bank,ramps){
  const {u,v,sign}=frame(root),outward=side*sign[v],near=[]
  for(const {ramp,pad} of ramps){
    const axis=frame(ramp),p=ramp.position
    if(axis.u!==u||axis.sign[v]!==-outward||Math.abs(p[v]-edge-outward*1050)>EPS||
       Math.abs(z(ramp)-z(root))>EPS||pad.height+z(ramp)!==bank.height+z(root))continue
    const x=(p[u]-root.position[u])*sign[u],dir=axis.sign[u]*sign[u]
    const radius=(ramp.options?.widthMm||1800)/2
    const a=Math.max(-radius,pad.start)*dir,b=Math.min(radius,pad.end)*dir
    const lo=Math.max(bank.start,x+Math.min(a,b)),hi=Math.min(bank.end,x+Math.max(a,b))
    if(hi<=lo)continue
    near.push({lo,hi,pad,x,dir})
    const left=Math.max(-half,lo),right=Math.min(half,hi)
    if(right>left&&(!bank.opening||right-left>bank.opening.hi-bank.opening.lo)){
      bank.manual=true
      bank.opening={lo:left,hi:right}
    }
  }
  // Advance a mast outwards past consecutive cuts, independent of scene order.
  if(!near.some(({lo,hi})=>lo<half+2900&&hi> -half-2900))return
  bank.manualSpans=near.map(({lo,hi})=>({lo,hi})).sort((a,b)=>side*(a.lo-b.lo))
  if(bank.manual||root.options?.lowering==='off')return
  // Separate openings may share a short gap. Split the two shoulders at
  // its midpoint, using each ramp's local axis for both rendering and Z.
  function limit(surface,direction,point){
    if(direction<0)surface.leftLimit=Math.max(surface.leftLimit??surface.start,point)
    else surface.rightLimit=Math.min(surface.rightLimit??surface.end,point)
  }
  for(const {lo,hi,x,dir,pad} of near){
    const direction=lo>=half?1:-1,end=direction>0?lo:hi
    if(Math.abs(end)-half>=2*TRANSITION)continue
    const mid=(end+direction*half)/2
    limit(bank,direction,mid)
    limit(pad,-direction*dir,(mid-x)*dir)
  }
}

function landing(root,tiles,side,manualRamps=[]){
  const {u,v,sign}=frame(root),o=root.options||{},p=root.position
  // Ramp +Y is the low end, 300 mm behind the road edge. Its landing
  // extends in -Y, just like the negative side of a crossing.
  const ramp=root.code==='curb.ramp',outward=side*sign[v]
  const edge=p[v]+sign[v]*(ramp?750+300:side*width(o))
  const half=(o.widthMm||(ramp?1800:3000))/2
  const spans=[]
  let hit=null
  for(const tile of tiles){
    const depth=(tile.p[v]-edge)*outward+tile.half[v]
    const gap=depth-2*tile.half[v]
    if(depth<=0||gap>EPS||ramp&&gap<-EPS)continue
    const x=(tile.p[u]-p[u])*sign[u],r=tile.half[u]
    const row={tile,from:x-r,to:x+r,depth,gap:Math.max(0,Math.abs(x)-r)}
    spans.push(row)
    if(row.gap>EPS)continue
    // Prefer an exact hit over a tolerance match, then the highest surface.
    if(!hit||row.gap<hit.gap||row.gap===hit.gap&&tile.top>hit.tile.top)hit=row
  }
  if(!hit)return null
  // Find the continuous strip containing the centre of this crossing. A gap
  // or a change in surface elevation ends the strip, even on a long street.
  spans.sort(byStart)
  let start,end,first
  for(let i=0;i<spans.length;i++){
    const row=spans[i]
    if(row.tile.top!==hit.tile.top)continue
    if(start===undefined||row.from>end+EPS){
      if(end>=hit.from)break
      first=i
      start=row.from
      end=row.to
    }else end=Math.max(end,row.to)
  }
  const height=hit.tile.top-z(root)
  const bank={height,depth:hit.depth,id:hit.tile.id,start,end}
  if(height>0&&manualRamps.length)matchRamps(root,side,edge,half,bank,manualRamps)
  // A strip too narrow for the slope keeps its kerb, see landing() in ground.js.
  if(height>0&&hit.depth>=1800&&!bank.manual&&o.lowering!=='off'){
    for(let i=first;i<spans.length&&spans[i].from<=end;i++){
      const row=spans[i],tile=row.tile
      if(tile.top!==hit.tile.top||Math.abs(row.depth-2*tile.half[v])>EPS)continue
      cut(tile,u,v,-outward,p[u],half)
    }
  }
  return bank
}

// Two low ends sharing the same pavement corner carve one continuous slope.
// Match the low vertex, the grade and the quadrant containing the pavement.
// Keep this derived geometry on the contacts so moving either ramp unjoins it.
function joinEnds(slopes,ramps){
  const ends=new Map()
  for(const ramp of slopes){
    const pad=ramps.get(ramp.instanceId)
    if(!pad||pad.height<=0)continue
    const {u,v,sign}=frame(ramp),length=ramp.options?.widthMm||1800
    for(const side of [-1,1]){
      if(Math.abs((side<0?pad.start:pad.end)-side*length/2)>EPS)continue
      const corner=[],inward=[]
      corner[u]=ramp.position[u]+side*sign[u]*length/2
      corner[v]=ramp.position[v]+sign[v]*1050
      inward[u]=-side*sign[u]
      inward[v]=-sign[v]
      const key=[...corner,...inward,z(ramp),pad.height].join('/')
      const other=ends.get(key)
      if(other&&other.u!==u){
        pad.joins??={}
        other.pad.joins??={}
        pad.joins[side]=other.length
        other.pad.joins[other.side]=length
      }else ends.set(key,{pad,u,side,length})
    }
  }
}

function resolve(objects){
  const paving=new Map(),crossings=new Map(),ramps=new Map(),roads=new Map()
  const streets=[],tiles=[],walks=[],slopes=[],markings=[]
  for(const obj of objects){
    switch(obj.code){
      case 'road.straight': streets.push(obj);break
      case 'crossing.assembly': walks.push(obj);break
      case 'crossing.zebra': markings.push(obj);break
      case 'curb.ramp': slopes.push(obj);break
      case 'sidewalk.paving': {
        const {u,sign}=frame(obj),o=obj.options||{},half=[1500,1500]
        half[u]=(o.lengthMm??3000*repeat(o))/2
        half[1-u]=(o.walkWidthMm||3000)/2
        tiles.push({id:obj.instanceId,p:obj.position,z:z(obj),top:z(obj)+(o.walkHeightMm??150),
          x:u,sign,half,contacts:[]})
      }
    }
  }
  const paint=walks.concat(markings)
  for(const road of streets)addRoad(road,tiles,paint,roads)
  for(const tile of tiles){
    if(!tile.contacts.length)continue
    merge(tile.contacts)
    paving.set(tile.id,tile.contacts)
  }
  const manualRamps=[]
  for(const slope of slopes){
    const pad=landing(slope,tiles,-1)
    if(pad)ramps.set(slope.instanceId,pad)
    if(pad?.height>0&&pad.depth>=1800)manualRamps.push({ramp:slope,pad})
  }
  for(const cross of walks)crossings.set(cross.instanceId,{
    negative:landing(cross,tiles,-1,manualRamps),positive:landing(cross,tiles,1,manualRamps)
  })
  if(slopes.length>1)joinEnds(slopes,ramps)
  for(const contacts of paving.values())for(const edge of contacts)merge(edge.cuts)
  return {paving,crossings,ramps,roads}
}

global.AtlasContacts={resolve}
if(typeof module!=='undefined'&&module.exports)module.exports=global.AtlasContacts
})(typeof window!=='undefined'?window:globalThis)
