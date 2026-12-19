# 보안 정책

## 취약점 제보

보안 문제는 공개 이슈로 올리지 마세요. GitHub의 [비공개 취약점 제보](https://github.com/Keilkim/open-urban-atlas/security/advisories/new)로 알려 주세요. 다음 내용이 있으면 확인이 빨라집니다.

- 영향을 받는 화면이나 파일(웹판, 오프라인판, 지도 API 등)
- 재현 순서와 필요한 입력 파일
- 예상되는 영향

제보를 받으면 확인 결과와 조치 계획을 같은 경로로 알려 드립니다. 수정이 배포되기 전까지 내용을 공개하지 말아 주세요.

## 범위

- 웹판(`index.html`과 `app/`)과 오프라인 단일 파일(`tools/portable.py`)
- 지도 API(`api/map.mjs`와 보조 파일)
- 웹 빌드(`tools/build-web.mjs`)와 배포 설정(`vercel.json`, `.vercelignore`)

AI 사진 분석은 방문자가 입력한 키로 브라우저에서 OpenAI 또는 Google Gemini에 직접 요청합니다. 제공사 쪽 문제는 각 제공사에 알려 주세요. 키가 이 사이트나 장면 파일, 로그로 새어 나가는 경로를 찾았다면 위 방법으로 제보해 주세요.

## 지원 버전

`main` 브랜치와 현재 배포된 웹판만 지원합니다.
