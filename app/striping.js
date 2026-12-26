// Crossings and turn markings in the local road plane. All lengths are in millimetres.
(function (root) {
  'use strict';

  const diagonalWidth = width => Math.min(2400, Math.max(1800, 1000 + width / 3));

  // The first point on the sidewalk along x = y. For a round corner
  // the centre is (half + radius, half + radius) and the arc faces inward.
  function entry(half, radius, corner) {
    if (corner === 'round') return half + radius * (1 - Math.SQRT1_2);
    if (corner === 'bevel') return half + radius / 2;
    return half;
  }

  function diagonals(half, radius, corner, width) {
    const reach = Math.SQRT2 * entry(half, radius, corner);
    const edge = diagonalWidth(width) / 2;
    const run = reach - edge;
    if (!(run > 0)) return [];

    // Along the NE diagonal, axial distance s and lateral offset t obey
    // s > edge >= |t|. Each bar therefore stays in its own quadrant.
    // The central diamond is empty. The tangent s = reach lies entirely
    // on the roadway side of each supported corner, even for a tight arc.
    const count = Math.max(1, Math.round(run / 800));
    const step = run / count;
    const point = (s, t) => [(s - t) * Math.SQRT1_2, (s + t) * Math.SQRT1_2];
    const bars = [];
    for (let i = 0; i < count; i++) {
      // Half paint, half gap, with a quarter step of space at both ends.
      const a = edge + (i + 0.25) * step;
      const b = edge + (i + 0.75) * step;
      let bar = [point(a,-edge), point(b,-edge), point(b,edge), point(a,edge)];
      for (let turn = 0; turn < 4; turn++) {
        bars.push(bar);
        bar = bar.map(([x,y]) => [-y,x]);
      }
    }
    return bars;
  }

  // 532 of the road marking table: bars of 45 cm with one and a half times that
  // between them, in two rows. Each row fills the gaps of the other one and begins
  // with an arrow, on the right hand of those who start there. A roadway narrower
  // than 4 m has a single row. x runs along the street, y from kerb to kerb.
  const bar = 450, pitch = 1125, single = 2000;
  function crossing(half, width) {
    const from = -half+200, length = 2*half-400, w = width/2;
    const rect = (x1,y1,x2,y2) => [[x1,y1],[x2,y1],[x2,y2],[x1,y2]];
    if (half < single) {
      const count = Math.max(2, Math.floor((length-bar)/pitch)+1), spare = (length-bar-(count-1)*pitch)/2;
      return {bars:Array.from({length:count}, (_,i) => rect(-w,from+spare+i*pitch,w,from+spare+i*pitch+bar)), arrows:[]};
    }
    // The rows are the same turned half round. Where the first bar stands
    // decides whether the bars of one row meet the gaps of the other.
    let start = (length-bar-pitch/2)/2;
    start -= pitch/2*Math.floor((start-1150)/(pitch/2));
    if (Math.abs(((length-2*start-bar)/pitch%1+1)%1-.5) > 1e-6) start += pitch/2;
    const bars = [], arrows = [];
    for (let y = start; y+bar <= length+1e-6; y += pitch) bars.push(rect(-w,from+y,0,from+y+bar));
    const a = from+Math.max(100,(start-900)/2), x = -w/2, tip = a+900;
    arrows.push([[x-70,a],[x+70,a],[x+70,tip-420],[x+230,tip-420],[x,tip],[x-230,tip-420],[x-70,tip-420]]);
    const turned = list => list.map(points => points.map(([u,v]) => [-u,-v]));
    return {bars:[...bars,...turned(bars)], arrows:[...arrows,...turned(arrows)]};
  }

  // The road templates assume two-way traffic. Lane combinations illustrate
  // available exits. Actual traffic permissions must be checked on site.
  const lanes = half => half >= 9600 ? 3 : half >= 6600 ? 2 : 1;
  function directions(count, left, right, through) {
    if (!through) {
      if (!left || !right) return Array(count).fill(left ? 'left' : 'right');
      return count === 1 ? ['left-right'] : count === 2 ? ['left','right'] : ['left','left-right','right'];
    }
    if (count === 1) return [left === right ? 'straight' : left ? 'straight-left' : 'straight-right'];
    const result = Array(count).fill('straight');
    if (left) result[0] = count === 2 ? 'straight-left' : 'left';
    if (right) result[count-1] = 'straight-right';
    return result;
  }

  // Plan view, from +X looking towards -X. In this editor +Y is down,
  // so the inbound half is -Y and a left turn points towards +Y.
  // Draw the shaft and branch as one continuous polygon to avoid seams.
  function arrow(kind) {
    const straight = kind.startsWith('straight');
    const side = s => {
      if (!kind.includes(s>0 ? 'left' : 'right')) return [[5000,s*75], [straight?2200:1820,s*75]];
      const a = straight ? 3550 : 1100;
      const edge = [[5000,75],[a+780,75],[a+572,127],[a+420,253],[a+324,425],
        [a+300,560],[a+1100,560],[a,1070],[a-1100,560],[a-300,560],
        [a-180,350],[a-30,181],[a+175,75]];
      return edge.map(([x,y])=>[x,s*y]);
    };
    const crown = straight ? [[2200,300],[0,0],[2200,-300]] : [];
    return [...side(1),...crown,...side(-1).reverse()];
  }

  // "stop" is the edge of the bar facing the crossing, "end" the last
  // clear station before another marking, a junction or the end of the road.
  // `least` is how short an arrow of 5 m may be drawn where there is little room.
  function approach({half,stop,end,left=true,right=true,through=true,arrows=true,warning=false,rightOnly=false,least=3500}) {
    const marks = [], count = lanes(half);
    if (stop + 300 > end) return marks;
    const near = -150, far = -half+365;
    marks.push({kind:'stop',points:[[stop,near],[stop+300,near],[stop+300,far],[stop,far]].map(p=>[...p,3])});
    const gap = Math.max(400,Math.min(2000,end-stop-5450));
    const start = stop+300+gap, length = Math.min(5000,end-start-150);
    const kinds = directions(count,left,right,through);
    if (rightOnly && right && count >= 3) {
      kinds[count-1] = 'right';
      if (!through && left) kinds[count-2] = 'left';
    }
    for (let i=0; i<count; i++) {
      const y = -(i+.5)*half/count;
      if (arrows && half>=3000 && length>=least && (left||right||through)) {
        const points = arrow(kinds[i]).map(([x,v])=>[start+x*length/5000,y+v,3]);
        marks.push({kind:'arrow-'+kinds[i],points});
      }
      // 529. Keep the complete 5 m diamond inside the clear approach.
      // Its nearest tip is 50 m before the zebra, not before the stop bar.
      const x=stop-2000+50000;
      if (warning && half>=3000 && end>=x+5000) {
        const ring=(d,r)=>[[x+2500-d,y,3],[x+2500,y-r,3],[x+2500+d,y,3],[x+2500,y+r,3],[x+2500-d,y,3]];
        marks.push({kind:'crossing-ahead',points:[...ring(2500,700),...ring(1570,440).reverse()]});
      }
    }
    return marks;
  }

  const roadType = width => width < 6000 ? '골목' : '왕복 '+(2*lanes(width/2))+'차로';
  const api = {crossing,diagonals,diagonalWidth,entry,lanes,approach,roadType};
  root.AtlasStriping = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
