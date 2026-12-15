// Scramble crossing in the local road plane. All lengths are in millimetres.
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

  const api = {diagonals, diagonalWidth, entry};
  root.AtlasStriping = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(globalThis);
