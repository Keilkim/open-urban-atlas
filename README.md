# Open Urban Atlas

[편집기 열기](https://open-urban-atlas.vercel.app) · [시설물 기여하기](contributions/README.md) · [연결 분석](docs/24-analysis.md)

한국의 거리와 시설물을 그리는 브라우저 편집기입니다. 도로와 보도, 턱낮춤을 그리고 가로수와 지하철 시설을 놓을 수 있습니다. 사진이나 스케치에서 윤곽을 따고 치수를 입력해 나만의 에셋을 만들 수도 있습니다.

## 바로 사용하기

- 개발 중에는 프로젝트의 `index.html`을 Chrome에서 엽니다. `app/`과 원본 미리보기용 `assets/`를 함께 둡니다.
- 오프라인에서 파일 하나로 쓰려면 `python3 -B tools/portable.py`로 `Open-Urban-Atlas.html`을 만듭니다. Python 표준 라이브러리만 사용합니다.
- **새 장면**으로 시작하거나 **예제 열기**로 서울 사거리를 불러옵니다. 화면이 좁으면 **⋯** 안에 예제와 에셋 관리, 사진 라벨링, 도움말이 있습니다.
- **/** 를 누르면 에셋을 검색할 수 있습니다. 도로는 끄는 방향을 따릅니다. 스냅을 켜면 지하철 시설과 건물 등이 주변 도로와 보도에 맞춰집니다. **R**로 배치 중이거나 선택한 물체의 방향을 직접 바꾸세요. 화면 전체를 다른 방향에서 보려면 **장면 시점**을 엽니다. **Ctrl/⌘ + Z**와 **Ctrl/⌘ + Y**로 최근 100단계까지 되돌리거나 다시 실행합니다.
- **저장 → 장면 JSON 저장**으로 작업 파일을 내려받습니다. 다른 기기에서도 **열기**로 이어서 편집할 수 있습니다. 장면을 자동 저장하거나 기기 사이에서 동기화하지 않습니다.

## 물체 간 연결 분석

**연결 분석**에서 이웃 물체와 부품 간 관계를 확인하거나 연결이 없는 물체를 찾아 캔버스에서 선택하세요. 편집용 장면 JSON을 유지하면서 별도의 분석 JSON과 PostgreSQL·SQLite용 SQL을 저장할 수 있습니다. 분석은 기기 안에서 실행합니다.

여러 장면을 함께 보려면 `node tools/analyze.mjs scenes/station.json scenes/layers.json > atlas.sql`을 실행합니다. [관계의 의미와 사용법](docs/24-analysis.md) · [SQL 조회 예시](tools/analysis-queries.sql)

## 직접 만든 시설물

**이미지로 만들기 → 시설물 저장**으로 한 개의 도면을 `.facility.json` 파일로 보관합니다. 다른 장면에서 **열기**를 누르면 기존 장면을 유지한 채 시설물을 확인하고 배치할 수 있습니다. 원본 사진과 배치 위치는 포함되지 않습니다.

[시설물 기여 방법](contributions/README.md)에 따라 GitHub에서 제안할 수 있습니다. 제안 파일은 빌드 대상에서 제외됩니다. 소유자가 검토한 도형을 `app/approved.js`에 등록해 배포하면 공용 시설물 분류에 표시됩니다. [소유자 설정과 용량 측정 결과](docs/23-facilities.md)를 참고하세요.

## GitHub와 Vercel에서 운영하기

편집, 그림 변환과 내보내기를 브라우저에서 처리합니다. 서버 함수, 별도의 BFF, Supabase, 로그인, 서비스 키가 필요하지 않습니다. 사진과 장면 파일은 편집기가 서버로 전송하지 않습니다. 에셋 관리에서 만든 세트는 현재 브라우저의 로컬 저장소에 남으므로 별도로 백업하세요.

1. 아래 공개 범위를 검토하고 소스를 GitHub 저장소에 넣습니다.
2. Vercel에서 [GitHub 저장소를 연결](https://vercel.com/docs/git/vercel-for-github)하고 프로젝트 루트에 이 폴더를 지정합니다.
3. [vercel.json](vercel.json)에 설정한 명령은 `node tools/build-web.mjs`이고 출력 폴더는 `dist/`입니다. 별도 패키지 설치가 없습니다. 배포 전 미리보기에서 검색, 회전, JSON 저장과 다시 열기를 확인합니다.

로컬에서도 같은 빌드를 확인할 수 있습니다. 저장소 루트에서 실행하고 브라우저로 [로컬 편집기](http://127.0.0.1:8080/)를 엽니다.

```sh
node tools/build-web.mjs
python3 -m http.server 8080 --bind 127.0.0.1 --directory dist
```

웹 빌드는 필요한 그림을 HTTP로 요청하므로 `dist/index.html`을 직접 더블클릭하면 그림을 읽을 수 없습니다. 정적 서버에는 `dist/`의 내용만 올립니다. Vercel의 [업로드 제외 설정](https://vercel.com/docs/deployments/vercel-ignore)은 [.vercelignore](.vercelignore)에 따로 두었습니다.

## 구조와 검증

| 파일 | 역할 |
| --- | --- |
| `index.html`, `app/interface.js`, `app/interface.css` | 화면 구성, 키보드 조작과 화면 폭에 맞춘 메뉴 |
| `app/editor.js`, `app/palette.js` | 장면 상태, 편집 동작과 에셋 선택 |
| `app/artwork.js`, `app/inks.js` | 필요한 그림을 한 번씩 읽고 색과 선을 적용합니다. 실패한 요청은 다시 시도할 수 있습니다. |
| `tools/build-web.mjs` | 웹용 CSS와 스크립트를 묶고 그림 데이터를 종류와 용량에 따라 분리합니다. 파일 내용이 바뀌면 URL도 바뀝니다. |
| `tools/portable.py` | 같은 소스의 그림 데이터를 압축해 오프라인용 파일 하나로 만듭니다. |

자동 검증에는 Python Playwright와 Chrome이 필요합니다. 두 빌드를 먼저 만든 뒤 `python3 -B tools/test_web.py`로 첫 화면 용량, 요청 실패 복구 및 네 방향 그림을 확인합니다. `python3 -B tools/test_interface.py`는 로컬판과 오프라인판의 검색, 메뉴와 도구 배치를 확인합니다.

## 공개 범위와 라이선스

현재 공개한 편집기는 개발 중인 작업본입니다. 코드 라이선스는 미정입니다. 도형 113종은 각 `assets/*/*/LICENSES.json`에서 콘텐츠 라이선스가 비어 있고 권리와 개인정보 검토가 대기 상태입니다. 그림 데이터는 `app/`과 웹·오프라인 빌드에도 들어갑니다. 도형은 가상 설계 예시이며 현장 실측이나 검증을 거친 공식 데이터셋으로 발행하지 않았습니다.

`.gitignore`는 현장 조사표, 개인 장면 출력물과 빌드 결과 등을 제외합니다. GitHub에서 공유할 파일과 Vercel에서 서비스할 파일의 범위는 다릅니다. 웹 빌드에는 `index.html`, `app/`의 JS와 CSS, `tools/build-web.mjs`, `vercel.json`만 필요합니다.
