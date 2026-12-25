# 배포 안내

[README](../README.md) · [개발 안내](development.md)

기본 편집, 로컬 사진 변환과 내보내기는 키 없이 브라우저에서 처리합니다. 장소 조회에는 지도 API(`api/map.mjs`), 운영자 부담의 사진 분석 체험에는 별도 API(`api/trial.mjs`)를 씁니다. 에셋 관리에서 만든 세트는 현재 브라우저의 로컬 저장소에 남으므로 별도로 백업하세요.

## GitHub와 Vercel

1. 아래 공개 범위를 검토하고 소스를 GitHub 저장소에 넣습니다.
2. Vercel에서 [GitHub 저장소를 연결](https://vercel.com/docs/git/vercel-for-github)하고 프로젝트 루트에 이 폴더를 지정합니다.
3. [vercel.json](../vercel.json)에 설정한 빌드 명령은 `node tools/build-web.mjs`이고 출력 폴더는 `dist/`입니다. Vercel은 빌드 전에 `package-lock.json`에 따라 패키지를 설치합니다. 웹 빌드는 압축에 esbuild(개발 의존성)를 씁니다. 배포 전 미리보기에서 검색, 회전, JSON 저장과 다시 열기를 확인합니다.
4. 저장소의 [CI](../.github/workflows/test.yml)는 풀 리퀘스트마다 린트, 빌드, Node 테스트와 주요 브라우저 테스트를 실행합니다.

## AI 사진 분석

**개인 키**를 이용할 때는 서버 설정이 필요 없습니다. 방문자가 자신의 API 키를 입력하면 브라우저가 OpenAI 또는 Google Gemini API로 바로 요청합니다. 키는 그 브라우저에만 남고 이 사이트의 서버로 오지 않습니다. 이를 위해 `vercel.json`의 CSP `connect-src`에 `https://api.openai.com`과 `https://generativelanguage.googleapis.com`이 들어 있습니다. 제공사를 바꾸거나 추가하면 CSP, `app/facility.js`의 `ai.providers`, `tools/test_web_security.py`의 기대값을 함께 바꾸세요. 오프라인판에서는 네트워크를 차단합니다. 이때도 **바로 만들기**는 그대로 동작하고, **다른 방법**에서 외부 AI의 답을 붙여 넣을 수 있습니다.

예전 버전이 읽던 `AI_MODEL`, `AI_API_KEY`, `AI_ACCESS_CODE`, `OPENAI_API_KEY`, `GEMINI_API_KEY` 환경 변수는 더 이상 쓰지 않습니다. Vercel 설정에 남아 있다면 지우세요.

### 하루 1회 체험

웹판에서 운영자가 비용을 부담하는 선택 기능입니다. 기본값은 꺼짐입니다. Vercel 서버 환경에 아래 다섯 값을 모두 지정하고 그 환경을 다시 배포하면 **내 건물 → AI로 만들기**에 체험이 표시됩니다. 정적 파일이나 브라우저 설정에 값을 넣지 마세요. 미리보기는 운영과 별도 저장소·키를 쓰거나 꺼 두세요.

| 서버 환경 변수 | 용도 |
| --- | --- |
| `ATLAS_TRIAL_OPENAI_KEY` | 사진 입력이 가능한 [GPT-5.4 mini](https://developers.openai.com/api/docs/models/gpt-5.4-mini)용 별도 프로젝트 키 |
| `ATLAS_TRIAL_SECRET` | 사용량 식별에 쓸 무작위 비밀값. 32자 이상으로 생성하고 같은 배포의 인스턴스에서 공유 |
| `ATLAS_TRIAL_DAILY_LIMIT` | 사이트 전체의 하루 분석 시도 수. 1~9999 사이 정수. 비용과 트래픽을 고려해 작게 시작 |
| `UPSTASH_REDIS_REST_URL` | [Upstash Redis REST](https://upstash.com/docs/redis/features/restapi) 주소. `https://이름.upstash.io` 형식 |
| `UPSTASH_REDIS_REST_TOKEN` | 위 저장소의 쓰기 가능한 REST 토큰 |

#### 활성화 확인

1. [OpenAI 프로젝트의 Limits](https://help.openai.com/en/articles/9186755-managing-projects-in-the-api-platform)에서 월 예산과 알림을 정하세요. 비용 알림과 별도로 사이트에서 허용할 분석 시도 수를 설정하세요. 하루 분석 시도 수는 호출 횟수를 제한하며 사진 수와 응답 길이에 따라 요금이 달라집니다.
2. 체험용 Upstash Redis와 위의 환경 변수 다섯 개를 같은 배포 환경에 연결합니다. [경로별 호출 제한](#호출-제한)을 설정한 뒤 해당 환경에 배포합니다.
3. HTTPS에서 **내 건물** 버튼에 **오늘 무료 1회**가 뜨는지 확인합니다. 설정값이나 신뢰할 IP가 없으면 체험이 꺼지고, 저장소에 연결할 수 없으면 잠시 후 재시도 안내가 나옵니다. 개인 키와 **바로 만들기**는 계속 사용할 수 있습니다.
4. 로컬에서는 `node tools/test_trial.mjs`와 빌드 후 `python3 -B tools/test_trial_badge.py`, `python3 -B tools/test_ai_browser.py`로 외부 호출 없이 모의 검사합니다. 실제 연결은 별도 미리보기에서 공개 가능한 사진으로 한 번 분석한 뒤 재시도 제한, 자정 갱신과 비용을 확인하세요. 실제 분석에는 요금이 발생합니다.
5. 체험을 중단하려면 전용 키를 비활성화하고 환경 변수를 제거한 뒤 다시 배포하세요.

#### 전송과 한도

HTTPS 웹판은 시작 후 여유가 생기거나 **AI로 만들기**를 열면 같은 출처의 `POST /api/trial`에 `status`로 한도를 확인합니다. 이때 체험 서버는 한국 시간 자정까지 유효한 임의의 `__Host-atlas-trial` 쿠키를 설정합니다. 탭에는 상태와 날짜만 임시 보관합니다. 상태 확인에는 사진을 보내지 않으며 분석 횟수를 쓰지 않습니다. 다른 탭의 사용이나 공용 한도 소진으로 표시와 실제 사용 가능 여부가 달라질 수 있습니다.

사용자가 **하루 한 번 무료**에서 **AI로 만들기**를 누르면 `analyze`로 대상 종류와 방향별 JPEG 축소본(1~5장, 긴 변 최대 512 px)을 보냅니다. 파일명과 원본 메타데이터는 넣지 않습니다. 서버는 고정된 요청문으로 OpenAI에 전송하고 검증한 도면만 반환합니다. 모델·주소·키·자유 입력 요청문을 클라이언트가 지정할 수 없습니다.

| 적용 범위 | 한국 시간 자정까지 | 유의점 |
| --- | --- | --- |
| 익명 브라우저 쿠키 | 분석 성공 1회 | 로그인 없이 동작하며 기기·프로필마다 기회가 달라집니다. 개인을 식별하지 않습니다. |
| IPv4 주소 또는 IPv6 /64 | 시도 5회 | 같은 네트워크에서는 한도를 공유합니다. IPv4로 매핑된 IPv6 주소는 해당 IPv4와 합산합니다. |
| 사이트 전체 | `ATLAS_TRIAL_DAILY_LIMIT`회 시도 | 여러 서버 인스턴스에서 한도를 공유합니다. 소진하면 모든 방문자의 신규 체험이 중단됩니다. |

서버는 분석 때마다 [Redis EVAL](https://upstash.com/docs/redis/sdks/ts/commands/scripts/eval)로 한도를 한 번에 확인하고 예약합니다. 제공사 오류나 결과 검증 실패 시 브라우저 기회만 돌려줍니다. 네트워크와 전체 시도 수는 그대로 둡니다. 저장소 통신이 끊기거나 요청이 중단되면 예약이 만료 때까지 남을 수 있습니다. 저장소 오류 시 새 분석을 보내지 않습니다.

앱 서버는 사진과 도면을 파일이나 데이터베이스에 저장하지 않으며 요청 본문을 로그에 쓰지 않습니다. OpenAI 요청에는 `store: false`를 지정합니다. 호스팅과 AI 제공사의 처리·보관 정책은 별도입니다. Redis에는 날짜별로 쿠키와 [Vercel에서 전달한 IP](https://vercel.com/docs/headers/request-headers#x-vercel-forwarded-for)의 네트워크 범위를 각각 HMAC으로 변환한 식별자와 사용량, 만료 시각을 둡니다. IP 원문이나 사진은 넣지 않습니다.

## 지도 서버 설정

`npm ci`로 간편 지도용 서버 라이브러리를 설치합니다. 공개 지도 조회는 로그인 없이 같은 출처에서 `POST /api/map`으로 실행됩니다. `search`는 국내 장소 결과를, `area`는 선별한 OSM 요소를, `tiles`는 간편 지도 GeoJSON을 반환합니다. 응답은 최대 4 MB이며 인스턴스별로 호출 횟수를 제한하고 공개 조회 결과를 잠시 재사용합니다. 초과·장애·시간 제한 시 화면에 오류를 표시하고 기존 선택은 유지합니다.

공개 서버는 소규모 수동 조회용입니다. 상세 조회는 VK Maps의 Overpass(러시아)에 먼저 묻고, 실패하거나 8초 안에 오지 않으면 [Private.coffee가 운영하는 Overpass](https://overpass.private.coffee/)(오스트리아)에도 묻습니다. 두 서버가 모두 바쁘다고 바로 답하면 2초 뒤 한 번 더 묻습니다. 둘 다 앱에서 쓰는 것을 허용합니다. Private.coffee는 초당 10건이 넘는 큰 작업을 미리 알려 달라고 합니다. `MAP_OVERPASS_URL`을 지정하면 그 서버에만 묻습니다. 20초 안에 응답하지 않으면 편집기가 같은 구역을 간편 지도로 엽니다. 자체 서비스를 운영하면 서버 환경 변수 `MAP_PHOTON_URL` 또는 `MAP_NOMINATIM_URL`과 `MAP_OVERPASS_URL`에 해당 HTTPS API 주소를 지정하고 `index.html` 검색창의 전송 대상 안내도 갱신하세요. OSM 재단의 공용 Nominatim은 연결하지 않습니다. 정적 서버만 실행한 경우에는 예제나 지도 파일을 열 수 있습니다.

[국내 장소 목록](../api/_places.json)은 [Geofabrik 대한민국 추출본](https://download.geofabrik.de/asia/south-korea.html)에서 공원·동네·역 등의 명칭과 위치를 추려 만든 자료입니다. [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright) · [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/)으로 제공합니다. 갱신할 때만 Python 환경에 `osmium`을 설치하고 `python3 tools/build_places.py south-korea-latest.osm.pbf`를 실행하세요. 장소 목록에 경계나 공식 공원 유형은 포함되지 않습니다. `address` 요청은 내부 목록을 건너뛰며 일반 검색과 외부 호출 한도를 공유합니다.

상세 조회가 바쁘거나(429) 장애(502~504)이거나 20초 안에 끝나지 않으면 편집기가 같은 구역의 간편 지도를 요청합니다. 간편 지도도 실패하면 `Retry-After` 값(없으면 5, 15, 30초)만큼 기다리며 최대 3번 다시 요청하고, 남은 시간을 화면에 보여 줍니다. 서버는 같은 요청이 동시에 오면 한 번만 조회해 결과를 나누고, 다른 요청은 최대 10초 기다렸다가 처리합니다. 실패하면 함수 로그에 `{"route":"api/map","action":…,"status":…,"cause":…}` 한 줄을 남깁니다. 검색어와 좌표는 기록하지 않습니다.

## 호출 제한

`api/map.mjs`의 호출 제한은 실행 중인 서버 인스턴스마다 따로 계산됩니다. 배포 전체에 한도를 두려면 Vercel 대시보드의 **Firewall**에서 [WAF 속도 제한 규칙](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting)을 추가하세요. 예시는 다음과 같습니다.

| 항목 | 지도 조회 | 무료 체험 |
| --- | --- | --- |
| 조건 | Request Path가 `/api/map`과 같음 | Request Path가 `/api/trial`과 같음 |
| 동작 | Rate Limit · Fixed Window | Rate Limit · Fixed Window |
| 기준 | IP | IP |
| 시간 창 / 한도 | 60초 / 20회 | 60초 / 10회 |
| 초과 시 | 429 Too Many Requests | 429 Too Many Requests |

지도 조회는 429를 받으면 위의 자동 재시도를 거칩니다. 무료 체험은 상태 확인과 분석 요청 모두 방화벽의 호출 수에 들어갑니다. 공용 네트워크에서 동시에 접속하는 인원을 고려해 조정하세요. [Hobby는 속도 제한 규칙을 프로젝트당 하나만 설정할 수 있습니다](https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting#limits). 두 경로 중 우선 적용할 경로를 정하세요.

## 공개되는 파일의 범위

GitHub에서 공유할 파일과 Vercel에서 서비스할 파일의 범위는 다릅니다. 정적 웹 빌드에는 `index.html`, `app/`의 JS와 CSS, `tools/build-web.mjs`, `vercel.json`, `package.json`, `package-lock.json`을 사용합니다. AI 체험에는 `api/trial.mjs`, `app/facility.js`, `app/extrude.js`가 필요합니다. 지도 API에는 `api/map.mjs`와 `api/_tiles.mjs`, `api/_tiledata.mjs`, `api/_places.mjs`, `api/_places.json`이 필요합니다. Vercel의 [업로드 제외 설정](https://vercel.com/docs/deployments/vercel-ignore)은 [.vercelignore](../.vercelignore)에 있습니다. 진단 기록기(`app/trace*.js`, `app/localdiagnostics.js`)는 업로드하지 않습니다.
