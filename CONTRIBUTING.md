# 기여 방법

Open Urban Atlas에 관심을 가져 주셔서 고맙습니다. 코드 수정, 버그 제보, 시설물 도면 제안을 모두 환영합니다.

## 라이선스

이 저장소의 코드는 [MIT](LICENSE-MIT) 또는 [Apache-2.0](LICENSE-APACHE) 중 하나를 골라 쓸 수 있습니다. 풀 리퀘스트로 보내는 코드와 `.facility.json` 도면은 별도로 밝히지 않는 한 같은 조건(`MIT OR Apache-2.0`)으로 제공하는 것으로 봅니다. 다른 사람의 저작물이나 출처가 불분명한 사진·그림은 넣지 마세요.

## 시설물 도면 제안

편집기에서 저장한 `.facility.json`을 제안하는 절차는 [contributions/README.md](contributions/README.md)에 있습니다. 공개 저장소에서는 검토 중인 파일과 글도 공개됩니다. 사진, 전체 장면, 개인 정보는 첨부하지 마세요.

## 코드 수정

1. `main`에서 브랜치를 만들고 작업합니다.
2. 준비와 구조는 [개발 안내](docs/development.md)를 보세요. 편집기는 번들러 없이 `index.html`이 순서대로 읽는 일반 스크립트입니다. 새 스크립트는 소문자 이름으로 만들고 `index.html`에 추가합니다.
3. 보내기 전에 다음을 실행합니다.

   ```sh
   npm ci
   npm run lint
   npm test
   npm run build
   ```

   화면이나 저장 동작을 바꿨다면 관련 브라우저 테스트(`python3 -B tools/test_….py`)도 실행하세요. 풀 리퀘스트마다 CI가 린트, 빌드, Node 테스트와 주요 브라우저 테스트를 실행합니다.
4. 풀 리퀘스트 본문에 바뀐 동작, 확인한 방법, 화면이 바뀌었다면 전후 모습을 적어 주세요.

`app/`, `index.html`, 빌드와 배포 설정은 [CODEOWNERS](.github/CODEOWNERS)에 따라 소유자 검토를 거칩니다.

## 버그와 제안

GitHub 이슈에 재현 순서, 브라우저와 운영체제, 기대한 동작과 실제 동작을 적어 주세요. 장면 JSON을 첨부할 때는 개인 정보가 없는지 먼저 확인하세요. 보안 문제는 이슈로 올리지 말고 [SECURITY.md](SECURITY.md)의 방법으로 알려 주세요.
