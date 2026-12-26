// Independent ground pieces share world coordinates with adjoining tiles.
// Return local projected coordinates only. The editor places the group.
(function (root) {
  'use strict';
  const edges = {
    'curb.straight.high': [1, 1],
    'curb.straight.low': [0, 0],
    'curb.transition.left': [1, 0],
    'curb.transition.right': [0, 1]
  };
  const siteFill = '#ece6d9';

  // Divide a shared edge into disjoint runs before painting. The shoulder
  // of a crossing can continue across the seam between two road modules.
  function edgeRuns(contacts, axis, sign, half, height,gaps,shared) {
    const spans=[], holes=[], limits=new Set([-half, half]);
    function span(target, {from,to}, pad, baseZ) {
      const a=Math.max(-half,Math.min(from,to)-pad);
      const b=Math.min(half,Math.max(from,to)+pad);
      if (!(b>a)) return;
      limits.add(a); limits.add(b);
      target.push({a,b,baseZ});
    }
    if(axis==='y')for(const gap of gaps)span(holes,gap,0);
    for(const edge of shared)if(edge.axis===axis&&edge.sign===sign)span(holes,edge,0);
    for (const c of contacts) {
      if(c.axis!==axis || c.sign!==sign) continue;
      span(spans,c,0,c.baseZ??0);
      for(const cut of c.cuts || []) span(holes,cut,1200);
    }
    const points=Array.from(limits).sort((a,b)=>a-b), runs=[];
    for (let i=1; i<points.length; i++) {
      const a=points[i-1], b=points[i];
      const covers=s=>s.a<=a && s.b>=b;
      // Rounding can leave a run of no length, which a round line end shows as a dot.
      if (b-a<1e-6 || holes.some(covers)) continue;
      const roads=spans.filter(covers);
      const baseZ=roads.length ? Math.max(...roads.map(s=>s.baseZ)) : null;
      if (baseZ!==null && height<=baseZ) continue; // The road already draws the flush edge.
      const last=runs[runs.length-1];
      if(last && last.b===a && last.baseZ===baseZ) last.b=b;
      else runs.push({a,b,baseZ});
    }
    return runs;
  }

  function draw(item, angle, style, ink, contacts=[]) {
    const {code, options = {}} = item;
    const road = code === 'road.straight', paving = code === 'sidewalk.paving';
    const ramp = code === 'curb.ramp', curb = Object.hasOwn(edges, code);
    const bus = code === 'road.lane.bus', bike = code === 'road.lane.bike';
    if (!(road || paving || ramp || curb || bus || bike)) return null;
    if (!Number.isFinite(angle) || (!root.AtlasBearing && ![45,135,225,315].includes(angle))) return null;
    const groundScale=root.AtlasBearing?.g??1,lift=root.AtlasBearing?.h??1;
    const [vx,vy]=root.AtlasBearing?.camera(angle)||[angle<180?1:-1,angle===45||angle===315?1:-1];

    const repeat = Math.max(1, Math.min(12, Math.trunc(options.repeat) || 1));
    const roadWidth = options.roadWidthMm || 7200;
    // Private ground can stand far above the street, with walls down to it.
    const high = paving && options.site === true && options.walkHeightMm > 200;
    const rise = high || [0,100,150,200].includes(options.walkHeightMm) ? options.walkHeightMm : 150;
    const unit = road ? 7200 : paving ? 3000 : ramp ? (options.widthMm || 1800) : 1200;
    const x = (bike ? 4800 : bus ? options.widthMm || 7200 : (road || paving) && options.lengthMm || repeat * unit) / 2;
    const y = road ? roadWidth / 2 : bike ? 900 : bus ? 1600 : paving ? (options.walkWidthMm||3000)/2 : ramp ? 750 : 150;
    const {innerWidth: inside, outerWidth: outside, innerStroke: inner, outerStroke: outer} = ink;
    const original = ink.mode === 'original' && !ink.fill;
    // A sidewalk is paved with blocks, a lot is not.
    const blocks=paving&&!options.site&&root.AtlasPavers,paver=blocks&&blocks.of(options);
    const tones=blocks&&blocks.colours(paver,style.sidewalkFill,ink,original);
    const fill = tones ? tones.ground : ink.fill || (road ? style.roadFill : paving ? options.site && ink.mode!=='mono' ? siteFill : style.sidewalkFill : style.curbFill);
    const parts = [];
    const joins=item.joins, trims=joins?.trims||[];
    const gaps=[...(item.gaps||[]),...(joins?.edges||[])];
    const curves=item.curves||[],corner=root.AtlasSideCorners;
    // `round`: a piece of a lot that ends at the outer kerb of a bend.
    const {panels,shared=[],rims,fills=[],round}=item.mask||{},around=root.AtlasBendWalks;
    const lowered=paving&&rise?curves.filter(c=>c.lowered):[];
    let limits=panels;
    let clipping=!!(curves.length||panels||round);
    function openRuns(cuts){
      const runs=[];
      let a=-x;
      for(const {from,to} of [...cuts].sort((a,b)=>a.from-b.from)){
        if(from>a&&a<x)runs.push([a,Math.min(from,x)]);
        a=Math.max(a,to);
      }
      if(a<x)runs.push([a,x]);
      return runs;
    }
    let left=Infinity, top=Infinity, right=-Infinity, bottom=-Infinity;

    // Screen-space stroke widths stay constant across every length and slope.
    // Clip in plan space, then project. The same clipping plane is used
    // for the top surface, paving joints and vertical sides.
    function point(u,v,z=0){return clipping?[u,v,z]:project(u,v,z)}
    function clipped(vertices,kind){
      if(round&&!(vertices=around.clip(vertices,round)).length)return [];
      return corner.fragments(vertices,limits,curves).map(part=>{
        const surface=lowered.length?corner.drape(part,lowered,rise):part;
        if(kind==='curb-face'&&surface.every(p=>p[2]===0))return [];
        return surface.map(p=>project(...p));
      });
    }
    function project(u, v, z = 0) {
      const X = +((vy*u-vx*v)*0.8660254).toFixed(2), Y = +((vx*u+vy*v)/2*groundScale-z*lift).toFixed(2);
      left=Math.min(left,X); right=Math.max(right,X);
      top=Math.min(top,Y); bottom=Math.max(bottom,Y);
      return X+' '+Y;
    }
    function face(vertices, color, shade=1, kind='') {
      if(!ink.fill && shade<1)
        color=color.replace(/[0-9a-f]{2}/gi,v=>Math.round(parseInt(v,16)*shade).toString(16).padStart(2,'0'));
      for(const poly of clipping?clipped(vertices,kind):[vertices]){
        if(poly.length<3)continue;
        parts.push('<polygon points="'+poly.join(' ')+'" fill="'+color+'"'+
          (kind?' data-ground="'+kind+'"':'')+'/>');
      }
    }
    function lines(segments, color, width, role) {
      if(clipping)segments=segments.flatMap(clipped).filter(s=>s.length>=2);
      if (!width || !segments.length) return;
      const d = segments.map(s=>'M'+s.join('L')).join('');
      parts.push('<path d="'+d+'" fill="none" stroke="'+color+'" stroke-width="'+
        (+width.toFixed(2))+'" data-stroke="'+role+'"/>');
    }
    // Many small blocks of one colour in one path. Only those that a curve or
    // another piece of ground may cut are clipped.
    function tiles(list,color){
      const cut=[],whole=[];
      const free=([l,t,r,b])=>!clipping||!round&&!curves.some(c=>Math.min(c.x,c.x+c.sx*c.r)<r&&Math.max(c.x,c.x+c.sx*c.r)>l&&Math.min(c.y,c.y+c.sy*c.r)<b&&Math.max(c.y,c.y+c.sy*c.r)>t)&&
        (!panels||panels.some(p=>p[0]<=l&&p[1]<=t&&p[2]>=r&&p[3]>=b));
      for(const [l,t,r,b] of list){
        if(free([l,t,r,b]))whole.push('M'+project(l,t,rise)+'L'+project(r,t,rise)+'L'+project(r,b,rise)+'L'+project(l,b,rise)+'Z');
        else for(const poly of clipped([[l,t,rise],[r,t,rise],[r,b,rise],[l,b,rise]]))if(poly.length>2)cut.push('M'+poly.join('L')+'Z');
      }
      if(whole.length||cut.length)parts.push('<path d="'+whole.join('')+cut.join('')+'" fill="'+color+'" data-ground="paver"/>');
    }
    const outline = segments => lines(segments, outer, outside, 'outerStroke');
    const detail = (segments, scale=1) => lines(segments, inner, inside*scale, 'innerStroke');
    const slab = (v1, v2, z1 = 0, z2 = z1) =>
      [point(-x,v1,z1),point(x,v1,z1),point(x,v2,z2),point(-x,v2,z2)];

    if (bike) {
      // Each segment remains selectable. Draw only longitudinal edges so
      // adjoining segments read as a continuous painted lane in every view.
      const base=ink.fill||(original?'#408d7c':ink.mode==='mono'?style.roadFill:'#c1dfd4');
      const paint=original?style.laneMarking:inner;
      face(slab(-y,y),base,1,'bike-lane');
      for(const sign of [-1,1]){
        const stripe=slab(sign*810-35,sign*810+35);
        face(stripe,style.laneMarking,1,'bike-edge');
        detail([[stripe[0],stripe[1]],[stripe[2],stripe[3]]],.48);
      }
      if(options.bikeMark!==false){
        const wheel=x=>Array.from({length:25},(_,i)=>{
          const t=i*Math.PI/12;
          return point(x+322*Math.cos(t),182+322*Math.sin(t));
        });
        const path=pts=>pts.map(([u,v])=>point(u,v));
        const weight=original?65:2*inside;
        lines([wheel(-1230),wheel(20),
          path([[-1230,182],[-855,-235],[-604,182],[-1230,182]]),
          path([[-938,-394],[-855,-235],[-182,-235],[-604,182]]),
          path([[-1100,-394],[-772,-394]]),
          path([[20,182],[-258,-437],[-68,-437]])],paint,weight,'bike-symbol');
        lines([1040,1415].map(u=>path([[u,-360],[u+310,0],[u,360]])),paint,weight*1.6,'bike-arrow');
      }
    } else if (bus) {
      // Paint on the existing road. Scaling a solid catalogue tile would
      // produce a second kerb and stretch the bus symbol at every length.
      const base=ink.fill||(original?'#b85450':ink.mode==='mono'?style.roadFill:'#d6dee5');
      const paint=style.laneMarking;
      face(slab(-1350,1350),base,1,'bus-lane');
      for(const s of [-1,1]){
        const stripe=slab(s*1440-56,s*1440+56);
        face(stripe,original?'#4faff8':paint);
        detail([[stripe[0],stripe[1]],[stripe[2],stripe[3]]],.65);
      }
      const stamps=Math.max(1,Math.floor(2*x/12000));
      const size=Math.min(1,x/2750);
      for(let i=0;i<stamps;i++){
        const at=x*((2*i+1)/stamps-1);
        const stamp=(path,color=paint)=>{
          const pts=path.map(([a,b])=>point(at+a*size,b*size));
          face(pts,color,1,'bus-symbol');
          detail([[...pts,pts[0]]],.6);
        };
        stamp([[-2020,-680],[-670,-680],[-530,-515],[-530,515],[-670,680],[-2020,680]]);
        stamp([[-1460,-545],[-810,-545],[-810,545],[-1460,545]],base);
        for(const s of [-1,1]){
          stamp([[-1250,s*680],[-1250,s*826],[-992,s*826],[-992,s*680]]);
          stamp([[-2200,s*340],[-2020,s*340],[-2020,s*520],[-2200,s*520]]);
        }
        stamp([[600,-115],[1650,-115],[1650,-445],[2580,0],[1650,445],[1650,115],[600,115]]);
      }
    } else if (road) {
      const [a,b,c,d] = slab(-y,y);
      if(!trims.length)face([a,b,c,d],fill,1,'asphalt');
      else for(const [lo,hi] of openRuns(trims))
        face([point(lo,-y),point(hi,-y),point(hi,y),point(lo,y)],fill,1,'asphalt');
      const edgeLines=options.edgeLines??(roadWidth<6000?'none':'both');
      const centers=options.centerLines??(roadWidth>=6000);
      const yellow=ink.fill || (original?'#ffc555':style.laneMarking);
      if (!options.unmarked) {
        const marks=[];
        // Contacts are merged, local intervals. Only paint the remaining
        // runs, leaving the asphalt and the continuous road outline intact.
        const runs=openRuns([...contacts,...trims,...(joins?.centers||[])]);
        for (const sign of [-1,1]) {
          const side = sign<0 ? 'left' : 'right';
          const lanes=root.AtlasStriping?.lanes(y)||1;
          if(centers)for(let j=1;j<lanes;j++){
            const mid=sign*j*y/lanes;
            for(const [lo,hi] of runs)for(let from=lo;from<hi;from+=8000){
              const to=Math.min(from+3000,hi);
              if(to-from<100)continue;
              const p=point(from,mid-55),q=point(to,mid-55),r=point(to,mid+55),s=point(from,mid+55);
              face([p,q,r,s],ink.fill||style.laneMarking,1,'lane-divider');
              marks.push([p,q],[s,r]);
            }
          }
          for (const [offset,half,center] of [[y-300,45,false],[93,47,true]]) {
            if (center ? !centers : edgeLines!=='both' && edgeLines!==side) continue;
            const mid=sign*offset;
            const strokes=center?runs:openRuns([...contacts,...trims,...gaps.filter(c=>c.sign===sign)]);
            for (const [lo,hi] of strokes) {
              const p=point(lo,mid-half),q=point(hi,mid-half),r=point(hi,mid+half),s=point(lo,mid+half);
              face([p,q,r,s], ink.fill || (center && original ? '#ffc555' : style.laneMarking),
                1,center?'center-line':'edge-'+side);
              marks.push([p,q],[s,r]);
            }
          }
        }
        detail(marks, original ? .25 : .55);
      }
      // No transverse border or end cap across joined lanes.
      if(!gaps.length)outline([[a,b],[d,c]]);
      else for(const sign of [-1,1]){
        outline(openRuns([...trims,...gaps.filter(c=>c.sign===sign)]).map(([a,b])=>[point(a,sign*y),point(b,sign*y)]));
      }
      if(joins)root.AtlasRoadJoins.draw(item,y,{point,face,outline,detail,fill,white:ink.fill||style.laneMarking,
        yellow,edges:edgeLines,centers});
    } else if (paving || ramp) {
      // A ramp is a single sloping surface embedded in the sidewalk.
      // Its front (+Y) lies exactly on the road plane, including joint lines.
      const height = v=>ramp ? rise*(y-v)/(2*y) : rise;
      const [a,b,c,d] = slab(-y,y,rise,height(y));
      const runs=openRuns(gaps);
      // Seen from some sides a wall inside a curve stands behind its own ground.
      const curbColor=ink.fill||style.curbFill,bent=rims?around.curbs(item.mask,x,y):[];
      // The wall below a round kerb, as far as it faces the viewer.
      const wall=({rim,sx,sy,z,lowered})=>{
        if(lowered||z>=rise)return;
        const top=p=>point(...p,rise),floor=p=>point(...p,z),joints=[],edges=[],arc=[0];
        for(let i=1;i<rim.length;i++)arc.push(arc[i-1]+Math.hypot(rim[i][0]-rim[i-1][0],rim[i][1]-rim[i-1][1]));
        // The outward normal to the arc faces the road.
        const hidden=i=>sx*vx*Math.abs(rim[i][1]-rim[i-1][1])+sy*vy*Math.abs(rim[i][0]-rim[i-1][0])>=0;
        // The straight wall that the curve leaves or reaches may face away. In the
        // middle of a curve the next piece of the lot goes on with it.
        const facing=([u,v],i)=>{
          const across=Math.abs(Math.abs(u)-x)<1,along=Math.abs(Math.abs(v)-y)<1;
          const on=e=>e.axis==='x'?across&&e.sign===Math.sign(u)&&v>=e.from-1&&v<=e.to+1:along&&e.sign===Math.sign(v)&&u>=e.from-1&&u<=e.to+1;
          return shared.some(on)?!hidden(i):across?u*vx>0:v*vy>0;
        };
        const metre=arc.at(-1)/Math.max(1,Math.round(arc.at(-1)/1000));
        let shown=rim.length>1&&facing(rim[0],1);
        for(let i=1;i<rim.length;i++){
          const a=rim[i-1],b=rim[i];
          if(high&&hidden(i)===shown)edges.push([top(a),floor(a)]);
          shown=!hidden(i);
          if(!shown)continue;
          face([top(a),top(b),floor(b),floor(a)],curbColor,original?.76:.89,'curved-curb-face');
          outline([[floor(a),floor(b)]]);
          // The joints of a high wall go on round the corner.
          if(high)for(let n=Math.ceil(arc[i-1]/metre-1e-6);n*metre<arc[i]-1;n++){
            const k=(n*metre-arc[i-1])/(arc[i]-arc[i-1]),at=[a[0]+(b[0]-a[0])*k,a[1]+(b[1]-a[1])*k];
            joints.push([top(at),floor(at)]);
          }
        }
        if(high&&rim.length>1){
          if(shown!==facing(rim.at(-1),rim.length-1))edges.push([top(rim.at(-1)),floor(rim.at(-1))]);
          detail(joints,.68);
          lines(edges,outer,outside*.85,'outerStroke');
        }
      };
      if(round){clipping=false;for(const run of bent)wall(run);clipping=true}
      if(!gaps.length)face([a,b,c,d],ramp&&!rise?(ink.fill||style.sidewalkFill):fill,1,ramp&&rise?'slope':'pavement');
      else for(const [lo,hi] of runs)
        face([point(lo,-y,rise),point(hi,-y,rise),point(hi,y,rise),point(lo,y,rise)],fill,1,'pavement');
      const boxes=runs.map(([lo,hi])=>[lo,-y,hi,y]);
      // Rows are counted from the middle of the drawing, along this walk.
      const start=tones&&blocks.start(item);
      if(tones){
        for(const box of boxes)for(const [tone,list] of Object.entries(blocks.blocks(paver,box,start)))if(tones[tone])
          tiles(list,tones[tone]);
      }
      // A lot strip of a free size is one row, however deep it is.
      const deep = options.lengthMm ? 2*y : 3000;
      const joints=[], row = ramp ? 300 : options.site ? deep : 500, pitch = ramp ? 300 : options.site ? 3000 : 750;
      // A lot in pieces keeps the joints of the whole.
      if(item.grain){
        for(const v of item.grain.v)joints.push([point(-x,v,rise),point(x,v,rise)]);
        for(const u of item.grain.u)joints.push([point(u,-y,rise),point(u,y,rise)]);
      }else if(tones){
        for(const box of boxes)for(const [a,b,c,d] of blocks.joints(paver,box,start))joints.push([point(a,b,rise),point(c,d,rise)]);
      }else for(let v=-y, j=0; v<y; v+=row,j++) {
        const end=Math.min(y,v+row), z=height(v), next=height(end);
        if (j) for(const [lo,hi] of runs)joints.push([point(lo,v,z),point(hi,v,z)]);
        const step=!ramp && j%2 ? pitch/2 : pitch;
        for(let u=-x+step; u<x; u+=pitch)
          if(!gaps.some(c=>u>=c.from&&u<=c.to))joints.push([point(u,v,z),point(u,end,next)]);
      }
      // Continue the brick bond across equal-height tiles. One owner draws
      // the light joint, and neither owner outlines the internal boundary.
      for(const {axis,sign,from,to,draw,stagger} of shared)if(draw&&!tones){
        if(axis==='y'){
          for(const [a,b] of runs){
            const lo=Math.max(from,a),hi=Math.min(to,b);
            if(hi>lo)joints.push([point(lo,sign*y,rise),point(hi,sign*y,rise)]);
          }
        }else if(!gaps.some(c=>sign*x>=c.from&&sign*x<=c.to)){
          const seam=(a,b)=>joints.push([point(sign*x,a,rise),point(sign*x,b,rise)]);
          if(!stagger)seam(from,to);
          else for(let v=-y;v<y;v+=2*row){
            const a=Math.max(from,v),b=Math.min(to,v+row);
            if(b>a)seam(a,b);
          }
        }
      }
      // The next block of the lot is drawn after this one. Reach a little below
      // it, or what lies behind them both shines through the joint.
      if(high)for(const {axis,sign,from,to} of shared){
        const side=axis==='y'?y:x, near=side-40, far=side+40;
        if(sign*(axis==='y'?vy:vx)<=0)continue;
        face([[from,near],[to,near],[to,far],[from,far]].map(([u,n])=>
          axis==='y'?point(u,sign*n,rise):point(sign*n,u,rise)),fill,1,'pavement');
      }
      const seams=joints=>inside && !ink.fill && inner===style.innerStroke && ink.mode!=='mono'?
        lines(joints,style.sharedSeam,inside*.57,'sharedSeam'):detail(joints,.44);
      if(tones?.seam)lines(joints,tones.seam,inside*.57,'sharedSeam');
      else seams(joints);
      if (paving) {
        // Contact coordinates are already local to this pavement, including
        // the road elevation. Only the side facing the viewer is exposed.
        const exposed=lowered.length?(panels||[[-x,-y,x,y]]).flatMap(([l,t,r,b])=>
          runs.map(([a,c])=>[Math.max(l,a),t,Math.min(r,c),b]).filter(p=>p[0]<p[2])):null;
        if(lowered.length){
          // The apron spans multiple pavers. Clip in plan to this tile's
          // exposed pavement, then drape its surface and contour joints.
          limits=exposed;
          const pairs=chain=>chain.slice(1).map((p,i)=>[chain[i],p])
            .filter(([a,b])=>a[0]!==b[0]||a[1]!==b[1]);
          for(const c of lowered){
            const slope=corner.apron(c,rise);
            face(slope.top,curbColor,1,'corner-slope');
            detail(pairs(slope.rear),.84);
            detail(slope.joints.flatMap(pairs),.44);
          }
          limits=panels;
        }
        const sides=shared.filter(edge=>edge.axis==='y');
        const turning=sides.some(edge=>edge.turns)&&sides.every(edge=>edge.sign===sides[0].sign);
        for(const axis of ['x','y']) for(const sign of [-1,1]) {
          const alongX=axis==='y', half=alongX?x:y;
          if(!alongX&&gaps.some(c=>sign*x>=c.from&&sign*x<=c.to))continue;
          const visible=sign*(alongX?vy:vx)>0;
          const at=(u,inset=0,z=rise)=>alongX?point(u,sign*(y-inset),z):point(sign*(x-inset),u,z);
          const runs=edgeRuns(contacts,axis,sign,half,rise,gaps,shared);
          for(const c of curves){
            if(Math.abs((alongX?c.y:c.x)-sign*(alongX?y:x))>.01)continue;
            const origin=alongX?c.x:c.y,end=origin+(alongX?c.sx:c.sy)*c.r;
            const lo=Math.min(origin,end),hi=Math.max(origin,end);
            for(const part of runs.slice()){
              if(part.b<=lo||part.a>=hi)continue;
              if(part.b>hi)runs.push({...part,a:hi});
              part.b=lo;
            }
          }
          for(const {a,b,baseZ} of runs) {
            if(b<=a)continue;
            const rim=[at(a),at(b)];
            if(baseZ===null) {
              // The open end of a strip stays light. Where the strip turns, its
              // end is the outer side of the next one.
              if((alongX||turning)&&!options.site)outline([rim]);
              else detail([rim],.38);
              continue;
            }
            const back=[at(a,300),at(b,300)];
            if(visible) {
              const floor=[at(a,0,baseZ),at(b,0,baseZ)];
              face([...rim,floor[1],floor[0]],curbColor,original ? .76 : .89,'curb-face');
              outline([floor]);
            }
            face([...rim,back[1],back[0]],curbColor,1,'curb-top');
            lines([rim],outer,outside*.85,'outerStroke');
            detail([back],.84);
            // Keep the joints local to the exposed curb. A landing or a
            // clipped corner may interrupt the run anywhere within a slab.
            const joints=[],count=Math.max(1,Math.round((b-a)/1000));
            for(let i=0;i<count;i++){
              const u=a+i*(b-a)/count;
              const section=[at(u,300),at(u)];
              // Cut round, a high wall keeps its joints upright.
              if(high&&visible)joints.push([at(u),at(u,0,baseZ)]);
              else if(visible)section.push(at(u,0,baseZ));
              joints.push(section);
            }
            detail(joints,.68);
          }
          // Where a wall turns there is an edge, where it meets another a crease.
          if(high&&visible)for(const c of contacts){
            if(c.axis!==axis||c.sign!==sign||c.baseZ>=rise)continue;
            for(const [i,u] of [c.from,c.to].entries()){
              if(!c.ends[i]||!runs.some(r=>Math.abs((i?r.b:r.a)-u)<1))continue;
              const edge=[[at(u),at(u,0,c.baseZ)]];
              if(c.ends[i]===1)lines(edge,outer,outside*.85,'outerStroke');
              else detail(edge);
            }
          }
        }
        if(clipping||rims){
          clipping=false;
          for(const bend of fills){
            face(around.area(bend).map(p=>point(...p,rise)),fill,1,'pavement');
            seams(around.joints(bend).map(line=>line.map(p=>point(...p,rise))));
          }
          for(const run of corner.curbs(curves,x,y,exposed).concat(bent)){
            if(run.z>=rise)continue;
            if(!round)wall(run);
            const top=p=>point(...p,run.lowered?run.z:rise),{rim,back}=run;
            face(run.top.map(top),curbColor,1,run.lowered?'lowered-curb':'curved-curb');
            if(rim.length>1)lines([rim.map(top)],outer,outside*.85,'outerStroke');
            if(back.length>1)detail([back.map(top)],.84);
          }
        }
      } else if(rise)outline([[a,b,c,d,a]]);
    } else {
      const [hLeft,hRight]=edges[code].map(n=>n*rise);
      const sx = Math.sign(vx)||1, sy = Math.sign(vy)||1;
      const near = [point(-x,sy*y,hLeft),point(x,sy*y,hRight)];
      const far = [point(-x,-sy*y,hLeft),point(x,-sy*y,hRight)];
      const base = [point(-x,sy*y),point(x,sy*y)];
      const end = sx>0 ? 1 : 0, other = 1-end;
      const foot = point(sx*x,-sy*y);
      const visibleEnd = vx!==0 && (sx>0 ? hRight : hLeft)>0;
      // Only exposed faces participate in the silhouette. At a lowered end
      // the visible side is triangular and there is no artificial kerb step.
      if (vy && (hLeft || hRight)) face([base[0],base[1],near[1],near[0]],fill,original ? .86 : 1);
      if (visibleEnd) face([near[end],far[end],foot,base[end]],fill,original ? .78 : 1);
      face([far[0],far[1],near[1],near[0]],fill);
      outline([far,base]);
      const seams=[[far[other],near[other],base[other]],[far[end],near[end]]];
      for(let i=1;i<repeat;i++){
        const u=-x+i*unit,h=hLeft+(hRight-hLeft)*i/repeat;
        seams.push([point(u,-sy*y,h),point(u,sy*y,h),point(u,sy*y)]);
      }
      if (hLeft || hRight) seams.push(near);
      if (visibleEnd) seams.push([far[end],foot,base[end],near[end]]);
      detail(seams,.67);
    }

    if(!Number.isFinite(left))return {html:'',box:[0,0,0,0]};
    const pad=Math.ceil(Math.max(inside,outside)/2)+1;
    const box=[Math.floor(left)-pad,Math.floor(top)-pad,
      Math.ceil(right)-Math.floor(left)+2*pad,Math.ceil(bottom)-Math.floor(top)+2*pad];
    return {html:'<g stroke-linecap="round" stroke-linejoin="round">'+parts.join('')+'</g>',box};
  }

  root.AtlasSlabs={draw,siteFill};
})(globalThis);
