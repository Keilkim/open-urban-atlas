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
  function approach({half,stop,end,left=true,right=true,through=true,arrows=true,warning=false,rightOnly=false}) {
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
      if (arrows && half>=3000 && length>=3500 && (left||right||through)) {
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
  const api = {diagonals,diagonalWidth,entry,lanes,approach,roadType};
  root.AtlasStriping = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
