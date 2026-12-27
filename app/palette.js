// The palette reports the available editing controls, not whether a drawing can be rotated.
(() => {
  'use strict';
  const angles = [45, 135, 225, 315];
  const special = new Map([
    ['road.straight', '끌어서 그리기'],
    ['sidewalk.paving', '끌어서 깔기'],
    ['curb.straight.high', '길이·높이 조절'],
    ['curb.ramp', '경계 따라 끌기'],
    ['road.island', '길이·폭 조절'],
    ['crossing.zebra', '노면만 · 끌어 폭 조절'],
    ['crossing.assembly', '신호·턱 연동'],
    ['crossing.footbridge', '폭 5단계 · 길에 맞춤'],
    ['road.intersection.four_way', '스크램블·턱낮춤'],
    ['road.intersection.roundabout', '크기 조절']
  ]);

  function adjustment(code) {
    if (/^(drawing|community|library)\./.test(code)) return '폭·높이·깊이';
    if (window.AtlasAvenue.isTree(code)) return '종류·높이 조절';
    if (window.AtlasLots?.choice(code)) return '폭·깊이·층수';
    // Another look alone, as of a person, is no size.
    const sized = window.AtlasSizes?.axes(code)?.filter((a, _, all) => all.some(b => b.axis !== null));
    if (sized?.length) return sized.map(a => a.label).filter(Boolean).slice(0, 2).join('·') + ' 조절';
    return special.get(code) || (window.ATLAS.items[code]?.stretchPolicy?.mode === 'tile' ? '길이 조절' : '');
  }

  // People change with the place they are put in, other things in size or not at all.
  const shifts = code => window.AtlasMounts?.sits({code}) ? code === 'people.wheelchair' ? '벤치 옆에 나란히' : '벤치에 앉아요' : '';
  const kind = code => shifts(code) ? 'shape' : adjustment(code) ? 'dynamic' : 'fixed';

  const bus = 'transit.bus_stop.assembly';
  // What people call things. An exact word comes first, and Enter takes it.
  const everyday = {
    'road.straight': '도로 길 찻길 차길 차도 거리 길거리 대로 큰길 아스팔트 커브길',
    'road.alley': '골목 골목길 뒷골목 뒷길 샛길 좁은길',
    'sidewalk.paving': '인도 보도 보행로 보행자도로 산책로 걷는길 인도블록',
    'sidewalk.tactile.line': '노란블록 시각장애인블록',
    'crossing.assembly': '횡단보도 건널목',
    'curb.ramp': '턱 턱낮춤 경사로 연석 경계석',
    'road.intersection.four_way': '교차로 사거리 네거리 십자로',
    'road.intersection.three_way': '삼거리 세거리',
    'road.intersection.roundabout': '로터리 회전로터리 라운드어바웃',
    'road.intersection.irregular': '오거리',
    'building.construction': '공사 공사중 공사중건물 공사건물 공사현장 공사장건물',
    'street_furniture.construction_fence': '가림막 공사가림막 공사장가림막 공사장울타리',
    'street_furniture.construction_gate': '공사장출입구 공사장입구 공사출입구',
    'road.island': '교통섬 분리대 중앙분리대',
    'road.lane.bike': '자전거도로 자전거길 자전거전용도로',
    'road.lane.bus': '버스차로 버스전용차로',
    'building.house': '집 주택 단독주택 전원주택 가정집 양옥',
    'building.villa': '빌라 원룸 연립 연립주택 다세대 다세대주택 다가구',
    'building.apartment': '아파트',
    'building.commercial': '건물 가게 상가 상점 매장 점포 마트 슈퍼 편의점 식당 음식점 카페 커피숍 약국 빵집 상가건물 가겟집',
    'building.office': '회사 사무실 오피스 빌딩 사옥 고층건물 고층빌딩 유리빌딩 오피스빌딩',
    'building.school': '학교 초등학교 중학교 고등학교',
    'building.industrial': '공장 창고 물류창고',
    'building.public': '공공건물 공공건축물 공공시설 공공기관 관공서',
    'building.air_conditioner': '에어컨 에어컨실외기',
    'vehicle.car': '차 자동차 승용차 자가용',
    'vehicle.truck': '트럭 화물차 짐차 용달차',
    'vehicle.motorcycle': '오토바이 스쿠터 바이크',
    'vehicle.bus': '버스 시내버스 마을버스',
    'people.walking': '사람 행인 보행자 인물 앉은사람 서있는사람',
    'people.accompanied_child': '아이 꼬마 엄마 아빠 보호자',
    'people.children': '어린이 아이들 친구 초등학생',
    'people.senior': '할머니 할아버지 어르신 노인',
    'people.family3': '가족 세식구 3가족 삼인가족',
    'people.family4': '네식구 4가족 사인가족',
    'people.running': '달리기 조깅 러닝 뛰는사람',
    'people.wheelchair': '휠체어 장애인',
    'people.stroller': '유모차 아기',
    'people.dog_walker': '개 강아지 반려견 애견 산책 개산책 강아지산책',
    'landscape.tree': '나무 가로수 가로수나무 가로수목',
    'landscape.cherry': '벚꽃 벚나무 꽃나무',
    'landscape.grass': '잔디 잔디밭 풀 풀밭',
    'landscape.hedge': '덤불 관목',
    'landscape.mountain': '언덕 동산 뒷산 야산 숲 산타일 등산 바위산 산지 구릉',
    'landscape.green_strip': '화단 꽃밭 녹지',
    'street_furniture.planter': '화분 꽃',
    'street_furniture.bench': '의자 벤치',
    'street_furniture.bin': '쓰레기통 휴지통 분리수거 분리수거함 재활용',
    'street_furniture.streetlight': '가로등 보안등 조명 전등',
    'street_furniture.bollard': '말뚝 차단봉',
    'street_furniture.fence': '울타리 펜스 휀스 난간 담장 담 가드레일',
    'street_furniture.shade': '정자 원두막 파라솔 그늘막',
    'utility.pole': '전봇대 전신주 전주',
    'utility.wire': '전선 전깃줄',
    'utility.cabinet': '배전함 분전함 전기함 변압기',
    'utility.camera': '카메라 cctv 감시카메라',
    'drainage.manhole': '맨홀',
    'drainage.inlet': '빗물받이 하수구 배수구',
    'traffic_control.signal.assembly': '신호등 신호 신호기',
    'traffic_control.signal.pole': '신호등기둥 신호기둥',
    'traffic_control.sign': '표지판 표지 교통표지 교통표지판 도로표지판',
    'traffic_control.marking.arrow': '화살표',
    'signage.wayfinding': '안내판 이정표 길안내',
    'signage.store': '간판',
    'signage.banner': '플래카드',
    [bus]: '정류장 버스정류장 버스승강장',
    'kit.metro': '지하철 전철',
    'kit.taxi': '택시정류장 택시승강장',
    'transit.subway_elevator': '엘리베이터 엘레베이터 엘베 승강기',
    'transit.subway_stairs': '계단 지하도',
    'transit.subway_vent': '환기구 환풍구',
    'water.stream': '강 물'
  };
  // A lot is a brush with a card of its own, not an entry of the catalogue.
  const lotNames = '대지 땅 부지 터 토지 필지 택지 바닥 공터 빈터 빈땅 마당 집터 건물터 언덕 단 계단식 옹벽 축대'.split(' ');
  const extras = {
    'road.straight': '도로 그리기 차도 그리기 자동차 도로 찻길 큰길',
    'sidewalk.paving': '인도 깔기 보도 깔기 보도 더 깔기 보행자 도로 걷는 길 산책로',
    'vehicle.car': '자동차 자가용 승용 자동차',
    'building.commercial': '가게 상점 상가 놓기 편의점 카페 식당 음식점 매장',
    'building.villa': '집 주택 원룸 다세대 다가구',
    'building.house': '집 주택',
    'vehicle.truck': '트럭 용달차',
    'vehicle.motorcycle': '오토바이 스쿠터',
    'people.accompanied_child': '아이 어린이 꼬마 엄마 아빠 가족 동행',
    'people.children': '아이 어린이 꼬마 학생',
    'people.family3': '아이 어린이 엄마 아빠 부모',
    'people.family4': '아이 어린이 엄마 아빠 부모 가족',
    'traffic_control.sign': '표지판 교통 표지판',
    'road.intersection.roundabout': '로터리 초소형 회전교차로 소형 회전교차로 1차로형 2차로형',
    'utility.pole': '전봇대 전신주',
    'utility.camera': 'cctv 감시 카메라',
    'drainage.grate': '하수구 배수구 빗물받이',
    'street_furniture.bin': '휴지통',
    'landscape.sapling': '가로수 심기 나무 심기',
    'street_furniture.streetlight': '가로등 놓기',
    'people.walking': '사람 놓기 걷는 사람 앉은 사람 서 있는 사람 할머니 할아버지 어르신 노인 학생',
    [bus]: '버스 승강장 버스 쉘터 버스 쉼터 버스 정거장',
    'transit.bus_stop.shelter': '버스 쉘터 승강장 차양막 버스 쉼터',
    'street_furniture.shade': '차양막 파라솔 그늘 쉼터',
    'curb.ramp': '보도 턱 낮춤 경사로',
    'traffic_control.signal.assembly': '횡단보도 신호등 보행자 신호등 보행 신호기 보행자 신호기 보행 신호등',
    'traffic_control.signal.head': '보행등 보행자 등기구',
    'street_furniture.construction_fence': '가설 울타리 가림막 가설 펜스 공사장 펜스 공사장 휀스 공사장 가림막 방음벽',
    'street_furniture.construction_gate': '공사장 출입구 가설 대문 공사장 출입문 공사 차량 출입구 공사장 게이트',
    'building.construction': '공사장 건물 공사중인 건물 신축 공사 건설 현장 건축 중인 건물 건물 골조 비계 가림망',
    'landmark.lotte_world_tower': '롯데타워 잠실 초고층 랜드마크 특수건물 시그니처',
    'landmark.n_seoul_tower': '남산타워 남산서울타워 서울타워 엔서울타워 전망대 랜드마크 특수건물 시그니처',
    'landmark.building_63': '육삼빌딩 63시티 63스퀘어 여의도 랜드마크 특수건물 시그니처',
    'landmark.trade_tower': '코엑스 무역센터 삼성동 랜드마크 특수건물 시그니처',
    'landmark.jongno_tower': '종각 탑클라우드 랜드마크 특수건물 시그니처',
    'landmark.national_assembly': '국회 여의도 돔 랜드마크 특수건물 시그니처',
    'landmark.sungnyemun': '남대문 성문 한옥 문화재 랜드마크 특수건물 시그니처',
    'landmark.gwanghwamun': '경복궁 궁궐 성문 한옥 문화재 랜드마크 특수건물 시그니처',
    'landmark.ddp': 'DDP 동대문 디자인 플라자 랜드마크 특수건물 시그니처',
    'crossing.assembly': '횡단보도 신호등 건널목 횡단보도 놓기',
    'street_furniture.bench': '의자',
    'street_furniture.fence': '울타리 안전펜스 안전휀스 보호휀스 보행자 난간',
    'sidewalk.tactile.line': '유도 블록 선형 유도블럭 시각장애인 보행 유도 점자 길',
    'sidewalk.tactile.dot': '노란 블록 점형 경고블록 점자 경고 블럭',
    'drainage.trench': '배수로 트렌치 배수 트렌치 트랜치',
    'street_furniture.bike_rack': '자전거 주차 따릉이',
    'vehicle.bicycle': '자전거 타는 사람 자전거 탑승자 자전거 라이더',
    'road.lane.bike': '자전거도로 자전거 동선 자전거길 자전거 전용도로',
    'road.intersection.four_way': '교차로 스크램블 대각선 횡단보도 코너 턱낮춤'
  };
  const compact = text => text.toLowerCase().replace(/\s+/g,'')
    .replace(/그룹|묶음|세트/g,'조합').replaceAll('블럭','블록')
    .replace(/도시철도|지하철역|전철역/g,'지하철').replace(/정거장|정류소/g,'정류장')
    .replace(/[345]거리/g,way=>({3:'삼',4:'사',5:'오'})[way[0]]+'거리');
  const words = Object.fromEntries(Object.entries(everyday).map(([code,list]) => [code,list.split(' ').map(compact)]));
  const commonNames = Object.fromEntries(Object.entries(words).flatMap(([code,list]) => list.map(word => [word,code])));
  // '나무 심기' and '도로 그리기' mean the thing itself.
  const bare = q => q.replace(/(그리기|깔기|놓기|심기|짓기|세우기|만들기)$/,'') || q;

  // Order exact labels first so Enter always selects the visible first match.
  function rank(code, query, label, terms) {
    if (!query) return 0;
    const item = window.ATLAS.items[code];
    const q = compact(query);
    if (commonNames[bare(q)] === code) return 0;
    if (compact(label) === q) return .5;
    // Keep 지하철역 출입시설 ahead of broader matches such as 지하철 환기구.
    if (label.toLowerCase().replace(/\s+/g,'').startsWith(query.toLowerCase().replace(/\s+/g,''))) return 1;
    if (compact(label).includes(q)) return 1.5;
    const fields = [label,...terms,item?.aliases,item?.description,extras[code],...(words[code]||[]),...Object.keys(window.AtlasSizes?.kinds[code]||{})].filter(Boolean).map(compact);
    const kit = window.AtlasShelves.isKit(code);
    if (kit) fields.push('조합');
    if (fields.some(v=>v.includes(q))) return 2;
    const parts = query.toLowerCase().split(/\s+/).map(compact);
    if (q.includes('조합') && kit) {
      const term = q.replace('조합','');
      if (fields.some(v=>v.includes(term))) return 3;
    }
    return parts.every(w=>fields.some(v=>v.includes(w))) ? 3 : -1;
  }
  // Where the card for a lot stands among the others, on the same scale.
  function lot(query) {
    const q = bare(compact(query));
    if (lotNames.includes(q)) return 0;
    if (lotNames[0].startsWith(q)) return 1;
    return lotNames.some(name => name.startsWith(q) || name.length > 1 && q.startsWith(name)) ? 2 : -1;
  }
  // The keys of a word on a Korean keyboard. 버스 is qjtm, also when the
  // keyboard was on English, and one wrong letter is one wrong key.
  const first = 'r R s e E f a q Q t T d w W c z x v g'.split(' ');
  const middle = 'k o i O j p u P h hk ho hl y n nj np nl b m ml l'.split(' ');
  const last = ' r R rt s sw sg e f fr fa fq ft fx fv fg a q qt t T d w c z x v g'.split(' ');
  const single = 'r R rt s sw sg e E f fr fa fq ft fx fv fg a q Q qt t T d w W c z x v g'.split(' ').concat(middle);
  const keys = text => text.replace(/[가-힣]/g, c => {
    const n = c.charCodeAt(0) - 0xac00;
    return first[Math.floor(n / 588)] + middle[Math.floor(n % 588 / 28)] + last[n % 28];
  }).replace(/[ㄱ-ㅣ]/g, c => single[c.charCodeAt(0) - 0x3131]).toLowerCase();
  // At most one key more, less or other.
  function near(a, b) {
    let i = 0;
    while (i < a.length && a[i] === b[i]) i++;
    return a.slice(i + 1) === b.slice(i + 1) || a.slice(i) === b.slice(i + 1) || a.slice(i + 1) === b.slice(i);
  }
  // The word that was meant by one that finds nothing, or ''. `names` are those
  // on the cards, `terms` lists of other words for them.
  function meant(query, names, terms = []) {
    const all = [...Object.values(everyday), ...lotNames, ...names, ...terms, ...Object.values(extras)].filter(Boolean);
    const list = [...new Set(all.flatMap(text => text.split(/[\s·]+/)).concat(names.filter(Boolean)).map(compact))].filter(word => word.length > 1);
    const typed = list.map(word => [word, keys(word)]);
    const guess = text => {
      const q = keys(text);
      let part = '';
      if (q.length > 1) for (const [word, other] of typed) if (other.includes(q)) for (let i = 0; i < word.length; i++) {
        if (!keys(word.slice(i)).startsWith(q)) continue;
        let end = i + 1;
        while (keys(word.slice(i, end)).length < q.length) end++;
        const piece = word.slice(i, end);
        if (keys(piece) === q) return piece;
        // The last syllable is still being typed. The start of a word counts most.
        if (!part || !i && part.i) part = {i, piece};
      }
      if (part) return part.piece;
      return text.length > 1 && q.length > 3 && typed.find(([, other]) => near(q, other))?.[0] || '';
    };
    const whole = guess(bare(compact(query)));
    if (whole) return whole;
    const parts = query.split(/\s+/).filter(Boolean).map(compact);
    const words = parts.map(part => list.some(word => word.includes(part)) ? part : guess(part));
    return parts.length > 1 && words.every(Boolean) ? words.join(' ') : '';
  }
  function components(code) {
    if (code === bus) return '승강장 · 지붕 · 정류장 표지 · 도착 안내';
    if (code === 'crossing.footbridge' || code === 'water.stream' || window.AtlasKits?.isYard(code)) return '';
    return window.ATLAS.items[code]?.layout ? window.ATLAS.items[code].description : '';
  }
  function badge(code) {
    const avenue=window.AtlasAvenue;
    if (code==='vehicle.bicycle') return '<span class="paletteBadge">사람 태우기 가능</span>';
    const mount=window.AtlasMounts?.label(code)
    if (mount) return '<span class="paletteBadge">' + mount + '에 설치</span>';
    if (window.AtlasModules.supports(code)) return '<span class="paletteBadge">'+window.AtlasModules.badge(code)+'</span>';
    if (code==='sidewalk.paving') return '<span class="paletteBadge">폭 3 m · 선과 영역</span>';
    if (code===avenue.young) return '<span class="paletteBadge">지주·보호판 포함</span>';
    if (avenue.accessory(code)) return '<span class="paletteBadge">나무 위에 놓아 연결</span>';
    if (components(code)) {
      const count = window.ATLAS.items[code].layout?.length || 4;
      return '<span class="paletteBadge">' + count + '개 · 분리 가능</span>';
    }
    const label = shifts(code) || adjustment(code);
    return '<span class="paletteBadge' + (label ? ' adjustable' : '') + '">' + (label || '고정형') + '</span>';
  }

  function update(angle) {
    for (const button of document.querySelectorAll('#paletteDirections button[data-angle]')) {
      button.setAttribute('aria-pressed', String(Number(button.dataset.angle) === Number(angle)));
    }
  }

  function init(onDirection, onFilter) {
    const items=Object.values(window.ATLAS.items)
    const kits=Object.keys(window.ATLAS.items).filter(window.AtlasShelves.isKit).length
    document.getElementById('assetSummary').textContent='그림 '+(items.length-kits)+'종과 세트 '+kits+'종이 있어요.'
    const row = document.getElementById('paletteDirections');
    const filter = document.getElementById('motionFilter');
    filter.onchange = () => onFilter?.();
    row.setAttribute('role', 'group');
    row.setAttribute('aria-label', '장면 시점');
    // Each button stands where north points in that view, as on the dial.
    row.innerHTML = angles.map(angle => `
      <button type="button" data-angle="${angle}" title="장면 시점 ${angle}°" aria-pressed="false">
        <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
          <g transform="rotate(${angle - 90} 12 12)" fill="currentColor">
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

  window.AtlasPalette = {init, update, badge, rank, lot, meant, components, dynamic: code => Boolean(adjustment(code)), kind};
})();
