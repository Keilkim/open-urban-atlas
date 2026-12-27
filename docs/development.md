# 개발 안내

[README](../README.md) · [배포 안내](deploy.md) · [기여 방법](../CONTRIBUTING.md)

## 준비

- Node.js 20.3 이상(CI는 22)과 `npm ci`
- 브라우저 테스트에는 Chrome과 Python 3.9 이상이 필요합니다. `pip install -r requirements-dev.txt`로 Playwright를 설치하세요.
- 편집기는 모듈 번들러 없이 `index.html`이 순서대로 읽는 일반 스크립트입니다. 각 파일은 `window.Atlas…` 전역으로 기능을 내보냅니다. 새 스크립트는 **소문자 이름**(`app/[a-z]+.js`)으로 만들고 `index.html`의 순서에 추가하세요. 오프라인 빌드가 이 형식만 포함합니다.
- 웹 빌드는 `apiKey=…`, `secret:…`처럼 비밀값으로 보이는 코드를 거부합니다. 변수 이름을 지을 때 참고하세요.

## 새 컴퓨터에서 이어서 하기

저장소는 공개와 비공개 **두 개**입니다. 비공개 저장소는 공개 저장소 안의 `private/`에 둡니다. 공개 저장소는 이 폴더를 무시하므로 두 저장소에 따로 커밋하고 따로 푸시합니다.

```sh
git clone https://github.com/Keilkim/open-urban-atlas.git
cd open-urban-atlas
npm ci
npm run private                # 소유자만: 비공개 자료를 private/에 받거나 갱신하고, 올리지 않은 작업이 있으면 알려 줍니다
```

- 비공개 자료를 받으려면 먼저 `gh auth login`처럼 GitHub에 소유자 계정으로 로그인해 두세요.
- 기획 문서, 조사 자료, 작업 원칙은 `private/`에만 씁니다. 비밀 키는 어느 저장소에도 넣지 않습니다.
- 편집기는 `index.html`을 브라우저로 열면 바로 실행됩니다. 로컬에 따로 둘 설정 파일은 없습니다.
- 운영 배포 방법은 [배포 안내](deploy.md)에 있습니다.

## 자주 쓰는 명령

```sh
npm ci
npm run lint                   # ESLint 정확성 규칙만 검사합니다
npm test                       # tools/test_*.js, tools/test_*.mjs 전체
npm test -- map                # 이름에 map이 들어간 테스트만
npm run test:browser           # 두 빌드를 만들고 tools/test_*.py 전체를 여러 개씩 동시에 실행
npm run test:browser -- walk   # 이름에 walk가 들어간 브라우저 테스트만
npm run build                  # dist/ 웹 빌드
python3 -B tools/portable.py   # 오프라인 단일 파일 Open-Urban-Atlas.html
```

## 브라우저 테스트

두 빌드를 먼저 만든 뒤 실행합니다. CI는 아래 첫 네 개를 실행합니다.

```sh
python3 -B tools/test_web.py              # 첫 화면 용량, 요청 실패 복구, 네 방향 그림, 지연 로딩
python3 -B tools/test_web_security.py     # CSP와 격리 헤더, 모든 정적 파일의 무결성
python3 -B tools/test_first_steps.py      # 첫 편집, 검색, 우클릭과 현재 화면 PNG
python3 -B tools/test_interface.py        # 로컬판과 오프라인판의 검색, 메뉴와 도구 배치
python3 -B tools/test_autosave.py         # 자동 저장, 폴더 저장, 복구
python3 -B tools/test_history.py          # 실행 취소와 다시 실행
python3 -B tools/test_orbit.py            # 나침반, 24개 시점, 기본 시점 복귀, 중간 각도의 지도 편집과 저장
python3 -B tools/test_free_orbit.py       # 휠 버튼·오른쪽 버튼·두 손가락으로 돌리기, 회전 스냅
python3 -B tools/test_angles.py           # 여러 방향과 기울기에서 그리기, 놓기, 옮기기, 크기 조절
python3 -B tools/test_moving.py           # 아무 데나 끌어다 놓아도 자리를 찾고 겹치지 않는지
python3 -B tools/test_move_words.py       # 옮기다가 지워진 것과 숨은 신호등 지주를 모두 알려 주는지
python3 -B tools/test_move_foretold.py    # 놓기 전 문구가 지워질 것, 넓어질 대지, 숨을 신호등 지주를 실제 결과대로 예고하는지
python3 -B tools/test_place_foretold.py   # 새로 놓거나 복사할 때 숨을 신호등 지주를 누르기 전, 누르는 중, 놓은 뒤에 모두 알려 주는지
python3 -B tools/test_daylight.py         # 해와 달, 하루 띠, 밝기, 빛 끄기, 접기, 파일과 그림 저장
python3 -B tools/test_massing.py          # 물체가 많은 그림을 돌리거나 빛을 바꾸는 동안, 평지와 경사지, 높은 대지
python3 -B tools/test_camera.py           # 화면 이동과 확대, 선택과 끌기, 막대 아래로 긋기, 제자리 회전
python3 -B tools/test_map_sites.py        # 대지 경계, 긴 원본 도로 분리, 횡단보도와 기존 연결
python3 -B tools/test_map_perimeter.py    # 전체 둘레와 한 변, 지형 표면과 폭, JSON과 SVG
python3 -B tools/test_map_street.py       # 지도 위에 그린 차도, 길 끝 잇기, 길가 보도, 휴대전화
python3 -B tools/test_walkwidth.py        # 직각 도로의 안쪽 보도와 변별 폭 변경
python3 -B tools/test_sizes.py            # 길이와 폭 입력, 초점과 실행 취소
python3 -B tools/test_terrace.py          # 대지 높이, 네 방향의 벽과 앞뒤, 그림자, 저장과 내보내기, 휴대전화
python3 -B tools/test_streams.py          # 하천 그리기, 다리, 산책로에 내려서기, 옮기기와 다시 열기
python3 -B tools/test_meetings.py         # 하천, 육교, 회전교차로, 공공건물, 높은 대지가 함께 있는 그림, 그릴 수 없는 파일과 경사
python3 -B tools/test_phone.py            # 휴대전화에서 속성 패널과 손잡이, 버튼과 글자 크기
python3 -B tools/test_assetlight.py       # 조명 배치·편집·장면 내보내기
python3 -B tools/test_mapbrowse.py        # 장소 검색, 영역 선택, 자동 재시도와 간편 지도
python3 -B tools/test_studio.py           # 사진 한 장으로 내 건물 만들기, 네 단계와 터치, 장면에 놓기
python3 -B tools/test_ai_browser.py       # 모의 체험, 개인 키 직접 요청, 실패 뒤 바로 만들기
python3 -B tools/test_trial_badge.py      # HTTPS 체험 안내, 다음 날 갱신, 오프라인 무전송
python3 -B tools/test_drawing_kinds.py    # 건물·시설물·바닥, 대지 구획, 높이 변경과 복구
python3 -B tools/test_deformation.py      # 창문 반복, 폭과 높이의 늘어나는 곳, 그림과 GLB 비교
python3 -B tools/test_facility.py         # 시설물 파일 교환과 내가 만든 것
python3 -B tools/test_faces.py            # 면별 사진, 장면 저장과 재사용
python3 -B tools/test_portable_security.py
```

나머지 `tools/test_*.py`는 기능별 브라우저 시나리오입니다. 바꾼 기능의 이름으로 찾아 실행하세요.

## 구조

| 파일 | 역할 |
| --- | --- |
| `index.html`, `app/interface.js`, `app/interface.css` | 화면 구성, 키보드 조작과 화면 폭에 맞춘 메뉴 |
| `app/editor.js`, `app/palette.js` | 장면 상태, 편집 동작과 에셋 선택 |
| `app/history.js`, `app/viewport.js` | 실행 취소 기록(단계 수와 용량 한도)과 화면 맞춤·확대·이동 계산. `editor.js`에서 떼어 낸 순수 함수입니다. |
| `app/library.js`, `app/aikeys.js` | 이 기기의 ‘내가 만든 것’ 보관(IndexedDB)과 AI 키 보관(탭 또는 기기) |
| `app/drawing.js`, `app/stage.js`, `app/turntable.js` | ‘내 건물 만들기’ 대화상자. `drawing.js`가 단계와 실행 취소를 맡고, `stage.js`는 큰 그림 위의 손잡이와 창문을, `turntable.js`는 돌려 보는 완성 모습을 그립니다. |
| `app/facade.js`, `app/straighten.js`, `app/bays.js`, `app/floorplots.js` | 사진에서 건물 자리와 벽, 창문을 읽고 네 모서리로 폅니다. `bays.js`는 층수와 늘어나는 곳, 켜질 창문을 제안하고, `floorplots.js`는 위에서 본 바닥 그림을 구획으로 나눕니다. 모두 기기 안에서 계산하며 사진을 남기지 않습니다. |
| `app/extrude.js` | 정면 윤곽을 입체로 만들고 늘어나는 곳에 창문과 층을 이어 붙입니다. 장면, 대화상자, SVG와 GLB가 같은 함수를 씁니다. |
| `app/standing.js` | 다 만든 건물이 설 빈자리를 화면 가운데에서부터 찾고 정면을 길로 돌립니다. |
| `app/facility.js`, `app/drawingai.js`, `app/photos.js` | 시설물 형식 검증, AI 요청과 응답 변환, 다른 면 사진과 예시 |
| `api/trial.mjs` | 선택형 AI 체험, 한국 시간 기준 일일 한도와 외부 응답 검증 |
| `app/orbit.js`, `app/touchview.js`, `app/massing.js` | 시점 돌리기와 회전 스냅, 두 손가락 동작. 물체가 많은 장면은 도는 동안과 시간대·밝기를 바꾸는 동안 캔버스에 간단한 덩어리로 그립니다. 직접 만든 건물은 `extrude.js`가 준 면 그대로 그려서 색, 창, 불빛이 같습니다. |
| `app/daylight.js`, `app/lightpanel.js` | 하루의 해와 달 길, 빛의 색 계산과 오른쪽 아래 빛 조절 |
| `app/plots.js`, `app/plotedges.js` | 대지에서 차도·보도가 차지한 자리를 잘라 내고 겹친 대지를 하나로 합칩니다. 변 손잡이로 크기를 바꿉니다. 저장 파일에는 처음 그린 네모만 남습니다. |
| `app/wallshade.js`, `app/covers.js` | 서 있는 것에 떨어지는 그림자를 계산합니다. 건물, 명소, 대지, 산, 육교는 벽과 지붕의 면마다, 나무와 사람 같은 그림은 `covers.js`가 구한 그림의 바깥선 안에서 그림자가 닿는 곳을 구합니다. 도는 동안의 간단한 모양에도 같은 그림자가 쓰입니다. |
| `app/terraces.js` | 턱보다 높은 대지를 옆면이 곧은 블록으로 나눕니다. 각 벽이 닿는 바닥, 건물과 블록을 그리는 순서, 윗면에서 끝나는 빛과 그림자, 커서가 가리키는 높이를 계산합니다. 높은 대지가 없으면 아무 일도 하지 않습니다. |
| `app/levels.js`, `app/overpass.js` | 육교의 부피와 바닥 높이를 계산합니다. 부피로 그리는 순서를 정하고 손이 가리킨 바닥에 사람을 세웁니다. 차도나 교차로를 새로 그리면 육교가 같은 길을 따라 비켜섭니다. 승강기는 보도에 자리가 있는 쪽에만 두고, 편집할 때마다 자리를 다시 확인합니다. |
| `app/mapbridge.js` | 지도에서 불러온 차도에서 육교가 설 곧은 구간을 찾습니다. 교차로와 굽은 곳은 건너뜁니다. |
| `app/civic.js`, `app/civicplans.js` | 공공건물 14종. `civicplans.js`에는 종류마다 부피와 창문, 간판이 있고, `civic.js`가 그 부피로 그림과 그림자, 도는 동안의 간단한 덩어리를 만듭니다. 이름, 찾는 말, 크기는 `app/lots.js`에 있습니다. |
| `app/roundabout.js` | 회전교차로의 크기표와 모양, 바닥 높이, 차로 방향을 계산합니다. 자리를 찾고 차도를 자르는 일은 `setfit.js`가 다른 교차로와 똑같이 합니다. `ring` 값이 없는 예전 회전교차로는 `recipes.js`의 그림을 씁니다. |
| `app/streams.js`, `app/openings.js`, `app/streamart.js`, `app/streamplan.js` | 하천. `streams.js`가 벽과 산책로, 계단, 난간의 자리를 둘레의 땅을 보고 정하고, `openings.js`가 땅에 난 구멍으로 아래쪽을 보여 줍니다. `streamart.js`는 그림과 그늘, `streamplan.js`는 다리가 되는 길과 비켜야 하는 것을 가립니다. 저장 파일에는 하천 하나만 남고 다리와 난간은 그릴 때마다 다시 정합니다. |
| `app/mapquery.js` | Overpass 태그 목록과 쿼리. 지도 API와 오프라인 지도 파일 해석이 같이 씁니다. |
| `app/mounts.js` | 시설별 부착 위치, 연결된 부품 이동과 복원 |
| `app/mapstroke.js`, `app/mapwalkfit.js` | 지도 위에 그은 획을 곧은 차도와 교차로로 바꾸고, 보도가 건물을 덮지 않도록 폭과 빈 구간을 정합니다. |
| `app/maporient.js`, `app/bearing.js` | 지도 위의 방향을 계산하고 각 부품을 기준점 주위로 돌립니다. |
| `app/mapmodels.js` | [제작 소스](../art/)에서 생성한 함수로 에셋을 배치 각도에 맞춰 투영합니다. |
| `app/artwork.js`, `app/inks.js` | 필요한 그림을 한 번씩 읽고 색과 선을 적용합니다. 실패한 요청은 다시 시도할 수 있습니다. |
| `tools/build-web.mjs` | 웹용 CSS와 스크립트를 묶고 그림 데이터를 종류와 용량에 따라 분리합니다. 파일 내용이 바뀌면 URL도 바뀝니다. |
| `tools/portable.py` | 같은 소스의 그림 데이터를 압축해 오프라인용 파일 하나로 만듭니다. |
| `tools/run-tests.mjs` | Node 테스트를 각각 별도 프로세스로 실행하고 실패를 모아 보여 줍니다. |

두 빌드를 먼저 만든 뒤 `python3 -B tools/test_web.py`로 첫 화면 용량, 요청 실패 복구 및 네 방향 그림을 확인합니다. `python3 -B tools/test_interface.py`는 로컬판과 오프라인판의 검색, 메뉴와 도구 배치를 확인합니다. `python3 -B tools/test_orbit.py`는 나침반과 24개 시점, 기본 시점 복귀, 중간 각도에서의 지도 편집과 저장을 확인합니다.

## 웹 빌드

장소 검색부터 지도 가져오기까지 실행하려면 `npm ci` 후 `npm run preview:map`을 실행하고 [지도 편집기](http://127.0.0.1:18731/#map)를 엽니다. 이 미리보기는 내 컴퓨터에서만 접속할 수 있고 지도 API만 포함합니다. 종료하려면 터미널에서 Ctrl+C를 누르세요.

로컬에서도 같은 빌드를 확인할 수 있습니다. 저장소 루트에서 실행하고 브라우저로 [로컬 편집기](http://127.0.0.1:8080/)를 엽니다.

```sh
node tools/build-web.mjs
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

웹 빌드는 필요한 그림을 HTTP로 요청하므로 `dist/index.html`을 직접 더블클릭하면 그림을 읽을 수 없습니다. 정적 서버에는 `dist/`의 내용만 올립니다. 웹에서 장소 검색과 구역 조회를 사용하려면 [지도 API](../api/map.mjs)도 같은 출처에 배포해야 합니다. [하루 1회 체험](deploy.md#하루-1회-체험)도 별도 서버 설정이 필요합니다. Vercel의 [업로드 제외 설정](https://vercel.com/docs/deployments/vercel-ignore)은 [.vercelignore](../.vercelignore)에 따로 두었습니다.

`build-web.mjs`는 스크립트를 순서대로 합친 뒤 esbuild로 압축하고(최상위 전역 이름은 유지), 압축한 결과로 문법을 다시 확인한 다음 무결성 해시를 붙입니다. 사진 라벨링(`app/label.js`)과 에셋 관리(`app/manager.js`)는 웹판에서 처음 열 때 무결성을 확인하며 따로 받습니다. 오프라인판은 모두 즉시 포함합니다. 빌드가 끝나면 첫 화면과 지연 로딩 파일의 크기(gzip)를 출력합니다.

## 에셋 제작 코드

에셋 제작 코드를 수정하면 `node tools/build_mapmodels.js`로 `app/mapmodels.js`를 갱신하고 `node tools/build_mapmodels.js --check`로 원본과 일치하는지 확인하세요. `node tools/test_maporient.js`와 `node tools/test_mapassets.js`로 굽은 길의 방향과 시설물 배치를 검사합니다.

## 보안 검사

```sh
node tools/test_build_guard.mjs
node tools/test_facility_ai.js
node tools/test_scene_validation.js
python3 -B tools/test_ai_browser.py
python3 -B tools/test_web_security.py
python3 -B tools/test_portable_security.py
```

## 진단 기록: 내 조작에서 막힌 곳 살펴보기

개인 기기에서만 사용하세요. `python3 -B tools/portable.py --diagnostics`로 만든 `Open-Urban-Atlas.html`을 열면 진단이 시작됩니다. 프로젝트의 `index.html`을 직접 여는 경우, 같은 폴더에 빈 `.atlas-diagnostics-enabled.txt` 파일을 만든 뒤 다시 열면 켜집니다. 이 파일을 지우고 다시 열면 꺼집니다. 웹 빌드와 일반 배포 파일(`python3 -B tools/portable.py`)에는 기록기가 들어가지 않습니다.

1. 상단의 **기록 중**을 누르면 시간순으로 조작과 그 결과가 나옵니다. **확인할 장면**에서 한 건을 고른 후 **직전 과정 보기**를 누르면 그 전 동작부터 재생됩니다. 같은 곳을 반복해서 누르거나 바로 실행 취소한 경우는 살펴볼 단서입니다. 정상적인 배치 제한도 함께 표시됩니다.
2. 마우스·터치 경로, 편집 명령, 도구와 선택 상태, 물체 수 변화, 오류 종류를 기록합니다. 도면 축소본은 화면에 있는 벡터 도형과 도구 위치를 단순화한 그림입니다. 복잡한 장면에서는 일부가 생략될 수 있고, 연속 조작은 모든 순간의 그림을 남기지 않습니다. 다른 창, 원본 사진, 검색어나 직접 입력한 문구는 기록하지 않습니다.
3. 작업마다 최근 240개 동작과 최대 16개 축소본을 보관합니다. 같은 브라우저 프로필에서 **이번 작업**을 누르면 지난 24시간의 이전 작업을 최대 3개까지 볼 수 있습니다. 보관 기한은 열거나 기록을 쓸 때 확인합니다. **이 탭만**으로 표시되면 새로고침 전에 **기록 내려받기**로 저장하세요. **폴더에 자동 저장**을 사용하면 지정한 폴더의 `atlas-trace-…json`을 주기적으로 갱신합니다. 탭을 닫으면 폴더 연결이 끝납니다.
4. **기록 중지**는 다음에 열 때도 유지됩니다. **이 브라우저에 기록 보관**을 해제하면 브라우저 보관본을 지우고 이 탭의 메모리만 씁니다. **기록 모두 지우기**는 진단 기록만 지웁니다. 직접 저장한 파일과 도면은 그대로 남습니다. 기록은 외부로 전송되지 않으며 **내보낼 때 축소본 포함**을 해제하면 그림을 제외하고 내려받습니다.

진단용 HTML의 조작, 보관 한도, 화면 검사와 외부 요청 여부는 `python3 -B tools/test_trace.py`로 확인합니다. 기록 복구와 일반 빌드 제외 검사는 `python3 -B tools/test_trace_recovery.py`로 실행합니다.
