// Resolve in plan coordinates. Camera angle only affects drawing the guides.
(function(root){
'use strict'
const surface=code=>/^(?:road\.|crossing\.|sidewalk\.(?:paving|border|driveway|corner_cut)|landscape\.grass)/.test(code)
const junction=code=>code.startsWith('road.intersection.')
const center=(b,i)=>(b[i]+b[i+2])/2

function footprint(item){
  // A front court extends one side of a lot. Its centre differs from the
  // building anchor. Size handles rotated repeats, drawings and scaled trees.
  if(root.AtlasConstraints?.isBuilding(item))return root.AtlasConstraints.bounds(item)
  const [x,y]=item.position,[w,d]=root.AtlasSnap.size(item)
  return [x-w/2,y-d/2,x+w/2,y+d/2]
}

function resolve(candidate,objects,step=100,reach=250){
  if(!(step>0&&reach>0)||junction(candidate.code))return null
  const [x,y,z=0]=candidate.position
  const a=candidate.outline||footprint(candidate),ground=surface(candidate.code),matches=[null,null]
  const area=(a[2]-a[0])*(a[3]-a[1])
  // Limit both the sideways pull and the length of a search along the line.
  // Otherwise distant rows across a large scene can attract the cursor.
  const radius=Math.min(reach,600),range=Math.min(12000,Math.max(4500,radius*28))
  // A 3.6–3.8 m entrance centred on a standard 3 m walk would block
  // 30–40 cm of the roadway. Prefer the actual kerb to the tile centre.
  const station=candidate.code.startsWith('transit.subway_')||candidate.code==='kit.metro'||
    candidate.code==='transit.bus_stop.assembly'||candidate.code==='transit.bus_stop.platform'
  let pavement,lots
  const wholes=new Map()
  for(const t of objects){
    if(t===candidate||candidate.instanceId!=null&&candidate.instanceId===t.instanceId)continue
    // What crosses above the street is no guide for what lies below it.
    if(junction(t.code)||root.AtlasLevels?.has(t)||Math.abs(z-(t.position[2]||0))>300)continue
    // A fixture on continuous paving can meet the outside edge. Individual
    // 3 m tile centres and hidden joints should never pull it off course.
    const walk=t.code==='sidewalk.paving'&&!t.options?.site&&(!ground||candidate.code==='road.lane.bike')&&
      !candidate.options?.buildingType
    if(walk&&pavement===undefined)pavement=root.AtlasSnap.walkRun(candidate.position,objects)
    if(walk&&pavement&&t!==pavement.host)continue
    const b=walk&&pavement?pavement.bounds:footprint(t)
    // Nor does the joint between two strips of a lot, which is not even drawn.
    // It has the middle of the whole lot instead.
    const lot=t.code==='sidewalk.paving'&&!!t.options?.site&&!t.options.mapAngleDeg&&!!root.AtlasPlots
    if(lot)lots??=objects.filter(o=>root.AtlasPlots.isLot(o)&&!o.options.mapAngleDeg).map(o=>({o,b:footprint(o)}))
    const joint=k=>lot&&!root.AtlasPlots.ends({o:t,b},lots,k),group=lot&&t.options.pavingGroup
    if(group&&!wholes.has(group)){
      const all=lots.filter(({o})=>o.options.pavingGroup===group&&Math.abs((o.position[2]||0)-(t.position[2]||0))<=10).map(r=>r.b)
      wholes.set(group,[0,1,2,3].map(k=>(k<2?Math.min:Math.max)(...all.map(q=>q[k]))))
    }
    const whole=wholes.get(group)||b
    if(station&&t.code==='road.straight'){
      const u=t.rotation%180?1:0,v=1-u
      const sign=candidate.position[v]<t.position[v]?-1:1
      const edge=b[sign<0?v:v+2],delta=edge-a[sign<0?v+2:v]
      if(a[u]<b[u+2]&&a[u+2]>b[u]&&sign*(candidate.position[v]-edge)>0&&
        sign*delta>=0&&sign*delta<=Math.max(400+Math.abs(z-t.position[2]),radius)+Math.min(60,step/2)){
        matches[v]={id:t.instanceId,delta,at:edge,mid:false,score:-1,b}
      }
    }
    const targetArea=(b[2]-b[0])*(b[3]-b[1])
    if(ground!==surface(t.code)&&(ground?area>4*targetArea:targetArea>4*area))continue
    for(let i=0;i<2;i++){
      const j=1-i
      const gap=Math.max(0,a[j]-b[j+2],b[j]-a[j+2])
      if(gap>range)continue
      // On very narrow props keep a free interval between successive snaps.
      // An intentional hit on a coarse grid intersection takes priority
      // over a nearby parallel line which would pull the prop off that grid.
      const coordinate=candidate.position[i]
      const gridGap=Math.abs(coordinate-Math.round(coordinate/step)*step)
      const onGrid=step>100&&gridGap<=Math.min(45,step*.05)
      const limit=Math.min(onGrid?gridGap:radius,Math.max(60,Math.min(a[i+2]-a[i],b[i+2]-b[i])*.35))
      function offer(from,to,mid,precision=limit){
        const delta=to-from
        if(Math.abs(delta)>precision||!mid&&joint(to===b[i]?i:i+2))return
        const best=matches[i]
        const score=Math.abs(delta)+gap*limit*.12/range
        if(best&&(score>best.score||score===best.score&&(!mid||best.mid)))return
        matches[i]={id:t.instanceId,delta,at:to,mid,score,b:mid?whole:b}
      }
      if(!walk)offer(center(a,i),center(whole,i),true)
      offer(a[i],b[i],false)
      offer(a[i+2],b[i+2],false)
      offer(a[i],b[i+2],false)
      offer(a[i+2],b[i],false)
      // Allow a pole or other centred fixture to sit exactly at an end.
      // Keep these extra stops narrow so the main alignments remain easy to find.
      if(!ground){
        const precise=Math.min(90,limit*.5)
        for(const side of [i,i+2]){
          offer(center(a,i),b[side],false,precise)
          if(!walk)offer(a[side],center(whole,i),true,precise)
        }
      }
    }
  }
  if(!matches[0]&&!matches[1])return null
  const position=root.AtlasSnap.gridPoint([x,y,z],step),ids=new Set(),lines=[],labels=[]
  for(let i=0;i<2;i++){
    const m=matches[i]
    if(m)position[i]=candidate.position[i]+m.delta
  }
  // The other axis can have snapped to a different neighbour. Span both
  // final footprints, including any grid adjustment on an unmatched axis.
  for(let i=0;i<2;i++){
    const m=matches[i]
    if(!m)continue
    const j=1-i,d=position[j]-candidate.position[j]
    const point=q=>i?[q,m.at,z]:[m.at,q,z]
    lines.push([point(Math.min(a[j]+d,m.b[j])),point(Math.max(a[j+2]+d,m.b[j+2]))])
    if(m.id!=null)ids.add(m.id)
    labels.push(m.mid?'가운데':'끝선')
  }
  return {position,lines,ids:[...ids],label:[...new Set(labels)].join(' · ')+' 맞춤'}
}

// Keep editing effects off shared symbols and out of scene data.
const lit=new Map()
function dim(node){
  const old=lit.get(node)
  if(old==null)node.removeAttribute('filter')
  else node.setAttribute('filter',old)
  node.removeAttribute('data-aligned')
  lit.delete(node)
}
function clear(keep){
  for(const node of [...lit.keys()])if(!keep?.has(node))dim(node)
  root.document?.getElementById('alignmentGuide')?.replaceChildren()
}

function show(result,project,view,scale){
  const guide=root.document?.getElementById('alignmentGuide')
  if(!result||!guide||!(scale>0)){clear();return}
  const ids=new Set(result.ids||[]),glowing=new Map()
  if(result.targetId!=null)ids.add(result.targetId)
  // The street under a crossing in the hand glows as green as its own outline, and
  // the tree that a guard will belong to is purple.
  // Pink is for things that it only lines up with or faces. The ground below
  // it has a line of its own, so it does not glow as well.
  for(const id of result.except||[])ids.delete(id)
  if(ids.size)for(const node of root.document.querySelectorAll('#draw .unit[data-id]')){
    if(!ids.has(node.dataset.id)||result.partId&&node.atlasPart!==result.partId)continue
    const factor=Number(node.getAttribute('transform')?.match(/scale\(([\d.]+)/)?.[1])||1
    const px=1/(scale*factor),[near,far]=result.bond?['#7c3aed','#a78bfa']:result.host?['#0f9d58','#4fc98d']:['#ff187d','#ff4e9a']
    glowing.set(node,'drop-shadow(0 0 '+1.6*px+'px '+near+') drop-shadow(0 0 '+3.5*px+'px '+far+')')
  }
  // What glows already is left alone, so that a hand that moves on over the
  // same ground does not have it painted anew at every step.
  clear(glowing)
  for(const [node,filter] of glowing){
    if(!lit.has(node)){
      lit.set(node,node.getAttribute('filter'))
      node.setAttribute('data-aligned','true')
    }
    if(node.getAttribute('filter')!==filter)node.setAttribute('filter',filter)
  }
  // What is about to go steps back, so that it does not stand in what comes.
  if(result.leaving?.length)for(const node of root.document.querySelectorAll('#draw .unit[data-id]'))if(result.leaving.includes(node.atlasPart)){
    lit.set(node,node.getAttribute('filter'))
    node.setAttribute('filter','opacity(.12)')
  }
  const lines=result.lines||(result.guide?[result.guide]:[])
  for(const [a,b] of lines){
    const [x,y]=project(a,view),[u,v]=project(b,view)
    const length=Math.hypot(u-x,v-y)
    if(!(length>0))continue
    const pad=26/(scale*length),dx=(u-x)*pad,dy=(v-y)*pad
    const path=root.document.createElementNS('http://www.w3.org/2000/svg','path')
    path.setAttribute('d','M'+(x-dx)+' '+(y-dy)+'L'+(u+dx)+' '+(v+dy))
    path.setAttribute('stroke','#e21779')
    path.setAttribute('stroke-width',1.7/scale)
    path.setAttribute('stroke-dasharray',6/scale+' '+5/scale)
    path.setAttribute('stroke-linecap','round')
    path.setAttribute('fill','none')
    guide.append(path)
  }
}

root.AtlasAlignment={resolve,show,clear}
if(typeof module!=='undefined'&&module.exports)module.exports=root.AtlasAlignment
})(typeof window!=='undefined'?window:globalThis)
