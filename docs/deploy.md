# 배포 안내

[README](../README.md) · [개발 안내](development.md)

기본 편집, 로컬 사진 변환과 내보내기는 키 없이 브라우저에서 처리합니다. 서버에는 지도 API(`api/map.mjs`)만 있습니다. 에셋 관리에서 만든 세트는 현재 브라우저의 로컬 저장소에 남으므로 별도로 백업하세요.

## GitHub와 Vercel

1. 아래 공개 범위를 검토하고 소스를 GitHub 저장소에 넣습니다.
2. Vercel에서 [GitHub 저장소를 연결](https://vercel.com/docs/git/vercel-for-github)하고 프로젝트 루트에 이 폴더를 지정합니다.
3. [vercel.json](../vercel.json)에 설정한 빌드 명령은 `node tools/build-web.mjs`이고 출력 폴더는 `dist/`입니다. Vercel은 빌드 전에 `package-lock.json`에 따라 패키지를 설치합니다. 웹 빌드는 압축에 esbuild(개발 의존성)를 씁니다. 배포 전 미리보기에서 검색, 회전, JSON 저장과 다시 열기를 확인합니다.
4. 저장소의 [CI](../.github/workflows/test.yml)는 풀 리퀘스트마다 린트, 빌드, Node 테스트와 주요 브라우저 테스트를 실행합니다.

## AI 사진 분석

서버 설정이 필요 없습니다. 방문자가 자신의 API 키를 입력하면 브라우저가 OpenAI 또는 Google Gemini API로 바로 요청합니다. 키는 그 브라우저에만 남고 이 사이트의 서버로 오지 않습니다. 이를 위해 `vercel.json`의 CSP `connect-src`에 `https://api.openai.com`과 `https://generativelanguage.googleapis.com`이 들어 있습니다. 제공사를 바꾸거나 추가하면 CSP, `app/facility.js`의 `ai.providers`, `tools/test_web_security.py`의 기대값을 함께 바꾸세요. 오프라인판은 네트워크를 막으므로 응답 JSON 붙여넣기만 안내합니다.

예전 버전이 읽던 `AI_MODEL`, `AI_API_KEY`, `AI_ACCESS_CODE`, `OPENAI_API_KEY`, `GEMINI_API_KEY` 환경 변수는 더 이상 쓰지 않습니다. Vercel 설정에 남아 있다면 지우세요.

## 지도 서버 설정

`npm ci`로 간편 지도용 서버 라이브러리를 설치합니다. 공개 지도 조회는 로그인 없이 같은 출처에서 `POST /api/map`으로 실행됩니다. `search`는 국내 장소 결과를, `area`는 선별한 OSM 요소를, `tiles`는 간편 지도 GeoJSON을 반환합니다. 응답은 최대 4 MB이며 인스턴스별로 호출 횟수를 제한하고 공개 조회 결과를 잠시 재사용합니다. 초과·장애·시간 제한 시 화면에 오류를 표시하고 기존 선택은 유지합니다.

공개 서버는 소규모 수동 조회용입니다. 상세 조회의 기본 서버는 [FOSSGIS가 운영하는 Overpass](https://overpass-api.de/)(독일)입니다. 자체 서비스를 운영하면 서버 환경 변수 `MAP_PHOTON_URL` 또는 `MAP_NOMINATIM_URL`과 `MAP_OVERPASS_URL`에 해당 HTTPS API 주소를 지정하고 `index.html` 검색창의 전송 대상 안내도 갱신하세요. OSM 재단의 공용 Nominatim은 연결하지 않습니다. 정적 서버만 실행한 경우에는 예제나 지도 파일을 열 수 있습니다.

[국내 장소 목록](../api/_places.json)은 [Geofabrik 대한민국 추출본](https://download.geofabrik.de/asia/south-korea.html)에서 공원·동네·역 등의 명칭과 위치를 추려 만든 자료입니다. [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) · [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)으로 제공합니다. 갱신할 때만 Python 환경에 `osmium`을 설치하고 `python3 tools/build_places.py south-korea-latest.osm.pbf`를 실행하세요. 장소 목록에 경계나 공식 공원 유형은 포함되지 않습니다. `address` 요청은 내부 목록을 건너뛰며 일반 검색과 외부 호출 한도를 공유합니다.

상세 조회가 바쁘거나(429) 시간 초과·장애(502~504)이면 편집기가 `Retry-After` 값(없으면 5, 15, 30초)만큼 기다리며 최대 3번 다시 요청하고, 남은 시간을 화면에 보여 줍니다. 그래도 실패하면 같은 선택으로 간편 지도를 권합니다. 서버는 같은 요청이 동시에 오면 한 번만 조회해 결과를 나누고, 다른 요청은 최대 10초 기다렸다가 처리합니다. 실패하면 함수 로그에 `{"route":"api/map","action":…,"status":…,"cause":…}` 한 줄을 남깁니다. 검색어와 좌표는 기록하지 않습니다.

## 호출 제한

`api/map.mjs`의 호출 제한은 실행 중인 서버 인스턴스마다 따로 계산됩니다. 배포 전체에 한도를 두려면 Vercel 대시보드의 **Firewall**에서 [WAF 속도 제한 규칙](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)을 추가하세요. 예시는 다음과 같습니다.

| 항목 | 값 |
| --- | --- |
| 조건 | Request Path가 `/api/map`과 같음 |
| 동작 | Rate Limit · Fixed Window |
| 기준 | IP |
| 시간 창 / 한도 | 60초 / 20회 |
| 초과 시 | 429 Too Many Requests |

편집기는 429를 받으면 위의 자동 재시도를 거칩니다. Hobby 요금제는 프로젝트당 규칙 수가 제한되므로 현재 한도를 확인하세요.

## 공개되는 파일의 범위

GitHub에서 공유할 파일과 Vercel에서 서비스할 파일의 범위는 다릅니다. 정적 웹 빌드에는 `index.html`, `app/`의 JS와 CSS, `tools/build-web.mjs`, `vercel.json`, `package.json`, `package-lock.json`을 사용합니다. 지도 API에는 `api/map.mjs`와 `api/_tiles.mjs`, `api/_tiledata.mjs`, `api/_places.mjs`, `api/_places.json`이 필요합니다. Vercel의 [업로드 제외 설정](https://vercel.com/docs/deployments/vercel-ignore)은 [.vercelignore](../.vercelignore)에 있습니다. 진단 기록기(`app/trace*.js`, `app/localdiagnostics.js`)는 업로드하지 않습니다.
