// The palette reports the available editing controls, not whether a drawing can be rotated.
(() => {
  'use strict';
  const angles = [45, 135, 225, 315];
  const special = new Map([
    ['road.straight', '끌어서 코너 연결'],
    ['sidewalk.paving', '드래그 연속 배치'],
    ['curb.straight.high', '길이·높이 조절'],
    ['curb.ramp', '경계 따라 끌기'],
    ['road.island', '길이·폭 조절'],
    ['crossing.zebra', '노면만 · 끌어 폭 조절'],
    ['crossing.assembly', '신호·턱 연동'],
    ['road.intersection.four_way', '스크램블·턱낮춤']
  ]);

  function adjustment(code) {
    if (code.startsWith('drawing.')||code.startsWith('community.')) return '폭·높이·깊이';
    if (window.AtlasAvenue.isTree(code)) return '종류·높이 조절';
    if (window.AtlasLots?.choice(code)) return '폭·깊이·층수';
    return special.get(code) || (window.ATLAS.items[code]?.stretchPolicy?.mode === 'tile' ? '길이 조절' : '');
  }

  const bus = 'transit.bus_stop.assembly';
  const extras = {
    [bus]: '버스 승강장 버스 쉘터 버스 쉼터 버스 정거장',
    'transit.bus_stop.shelter': '버스 쉘터 승강장 차양막 버스 쉼터',
    'street_furniture.shade': '차양막 파라솔 그늘 쉼터',
    'curb.ramp': '보도 턱 낮춤 경사로',
    'traffic_control.signal.assembly': '횡단보도 신호등 보행자 신호등 보행 신호기 보행자 신호기 보행 신호등',
    'traffic_control.signal.head': '보행등 보행자 등기구',
    'street_furniture.construction_fence': '가설 울타리 가림막 가설 펜스 공사장 펜스 공사장 휀스 공사장 가림막 방음벽',
    'street_furniture.construction_gate': '공사장 출입구 가설 대문 공사장 출입문 공사 차량 출입구 공사장 게이트',
    'building.construction': '공사장 건물 공사중인 건물 신축 공사 건설 현장 건축 중인 건물 건물 골조 비계 가림망',
    'crossing.assembly': '횡단보도 신호등 건널목',
    'street_furniture.bench': '의자',
    'street_furniture.fence': '울타리 안전펜스 안전휀스 보호휀스 보행자 난간',
    'sidewalk.tactile.line': '유도 블록 선형 유도블럭 시각장애인 보행 유도 점자 길',
    'sidewalk.tactile.dot': '점형 경고블록 점자 경고 블럭',
    'drainage.trench': '배수로 트렌치 배수 트렌치 트랜치',
    'street_furniture.bike_rack': '자전거 주차 따릉이',
    'vehicle.bicycle': '자전거 타는 사람 자전거 탑승자 자전거 라이더',
    'road.lane.bike': '자전거도로 자전거 동선 자전거길 자전거 전용도로',
    'road.intersection.four_way': '교차로 스크램블 대각선 횡단보도 코너 턱낮춤'
  };
  const compact = text => text.toLowerCase().replace(/\s+/g,'')
    .replace(/그룹|묶음|세트/g,'조합').replaceAll('블럭','블록')
    .replace(/도시철도|지하철역|전철역/g,'지하철').replaceAll('정거장','정류장');

  // Order exact labels first so Enter always selects the visible first match.
  function rank(code, query, label, terms) {
    if (!query) return 0;
    const item = window.ATLAS.items[code];
    const q = compact(query);
    if (compact(label) === q) return 0;
    // Keep 지하철역 출입시설 ahead of broader matches such as 지하철 환기구.
    if (label.toLowerCase().replace(/\s+/g,'').startsWith(query.toLowerCase().replace(/\s+/g,''))) return 1;
    if (compact(label).includes(q)) return 1.5;
    const fields = [label,...terms,item?.aliases,item?.description,extras[code]].filter(Boolean).map(compact);
    if (item?.recipeId) fields.push('조합');
    if (fields.some(v=>v.includes(q))) return 2;
    const words = query.toLowerCase().split(/\s+/).map(compact);
    if (q.includes('조합') && item?.recipeId) {
      const term = q.replace('조합','');
      if (fields.some(v=>v.includes(term))) return 3;
    }
    return words.every(w=>fields.some(v=>v.includes(w))) ? 3 : -1;
  }
  function components(code) {
    if (code === bus) return '승강장 · 지붕 · 정류장 표지 · 도착 안내';
    return window.ATLAS.items[code]?.layout ? window.ATLAS.items[code].description : '';
  }
  function badge(code) {
    const avenue=window.AtlasAvenue;
    if (code==='vehicle.bicycle') return '<span class="paletteBadge">사람 태우기 가능</span>';
    const mount=window.AtlasMounts?.label(code)
    if (mount) return '<span class="paletteBadge">' + mount + '에 설치</span>';
    if (window.AtlasModules.supports(code)) return '<span class="paletteBadge">'+window.AtlasModules.badge(code)+'</span>';
    if (code==='sidewalk.paving') return '<span class="paletteBadge">3 × 3 m · 영역과 선</span>';
    if (code===avenue.young) return '<span class="paletteBadge">지주·보호판 포함</span>';
    if (avenue.accessory(code)) return '<span class="paletteBadge">나무 위에 놓아 연결</span>';
    if (components(code)) {
      const count = window.ATLAS.items[code].layout?.length || 4;
      return '<span class="paletteBadge">' + count + '개 · 분리 가능</span>';
    }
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
      onDirection(angle);
    };
    update(45);
  }

  window.AtlasPalette = {init, update, badge, rank, components, dynamic: code => Boolean(adjustment(code))};
})();
