// The palette reports the available editing controls, not whether a drawing can be rotated.
(() => {
  'use strict';
  const angles = [45, 135, 225, 315];
  const special = new Map([
    ['road.straight', '끌어서 코너 연결'],
    ['sidewalk.paving', '드래그 연속 배치'],
    ['curb.straight.high', '길이·높이 조절'],
    ['curb.ramp', '경계 따라 끌기'],
    ['crossing.zebra', '노면만 · 폭 조절'],
    ['crossing.assembly', '신호·턱 연동'],
    ['road.intersection.four_way', '폭·코너 조절']
  ]);

  function adjustment(code) {
    if (code.startsWith('drawing.')||code.startsWith('community.')) return '폭·높이·깊이';
    if (window.AtlasAvenue.isTree(code)) return '종류·높이 조절';
    if (window.AtlasLots?.choice(code)) return '폭·깊이·층수';
    return special.get(code) || (window.ATLAS.items[code]?.stretchPolicy?.mode === 'tile' ? '길이 조절' : '');
  }

  function badge(code) {
    const label = adjustment(code);
    return '<span class="paletteBadge' + (label ? ' adjustable' : '') + '">' + (label || '고정형') + '</span>';
  }

  function update(angle) {
    for (const button of document.querySelectorAll('#paletteDirections button[data-angle]')) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.angle) === Number(angle)));
    }
  }

  function init(onDirection, onFilter) {
    const items=Object.values(window.ATLAS.items)
    const assets=items.filter(m=>m.assetId),concepts=assets.filter(m=>m.verification==='concept').length
    document.getElementById('assetSummary').textContent='미검증 도형 '+(assets.length-concepts)+'종 · 창작 '+concepts+'종 · 조합 '+(items.length-assets.length)+'종'
    const row = document.getElementById('paletteDirections');
    const filter = document.getElementById('motionFilter');
    filter.onchange = () => onFilter?.();
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', '장면 시점');
    // View labels count counterclockwise. SVG's Y axis points down.
    row.innerHTML = angles.map(angle => `
      <button type="button" data-angle="${angle}" title="장면 시점 ${angle}°" aria-pressed="false">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <g transform="rotate(${-angle} 12 12)" fill="currentColor">
            <circle cx="3.5" cy="12" r="2.4"/>
            <path d="M4 12H21M14.5 5.5 21 12l-6.5 6.5" fill="none" stroke="currentColor"
                  stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
          </g>
        </svg>${angle}°
      </button>`).join('');
    row.onclick = event => {
      const button = event.target.closest('button[data-angle]');
      if (!button) return;
      const angle = Number(button.dataset.angle);
      update(angle);
      onDirection(angle);
    };
    update(45);
  }

  window.AtlasPalette = {init, update, badge, dynamic: code => Boolean(adjustment(code))};
})();
