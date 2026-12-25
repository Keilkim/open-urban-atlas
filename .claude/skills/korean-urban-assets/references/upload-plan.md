# 보내기 · 검토 · 알림 계획

2026-12-25에 조사한 **계획**이다. 아직 만들지 않았고 주인이 승인하지도 않았다. 만들기 전에 "주인이 정할 것"부터 확인한다. 가격과 제한은 자주 바뀌므로 그 단계에 들어갈 때 해당 출처를 다시 연다. `[G1]` 같은 표시는 맨 아래 출처다.

## 한눈에

1. 앱 오른쪽 위에 **종**(새 소식), 휴대폰은 아래 가운데에 **카메라 단추**.
2. 글과 그림 파일은 **비공개 GitHub 저장소의 이슈**가 된다. 운영자에게 배정되므로 휴대폰 알림이 온다.
3. 사진은 **비공개 파일 저장소(Vercel Blob, 서울)**에 넣고 늦어도 30일 뒤 지운다. 공개하지 않는다.
4. 운영자는 **따로 잠근 두 번째 사이트**에서 보고 승인한다. 승인하면 풀 리퀘스트가 생기고 검사를 통과하면 병합, 배포된다.
5. 소식은 앱 안의 파일 `app/news.js` 하나다. 서버가 없어도 되므로 종을 가장 먼저 만들 수 있다.

돈을 벌지 않는 동안은 월 0원으로 된다(Vercel Hobby, GitHub Free, Upstash Free).

## 주인이 정할 것 (앞쪽이 추천)

1. 사진: **비공개, 30일 안에 삭제** / 공개도 허용
2. 운영자 주소: **지금은 `이름-desk.vercel.app`** / 도메인을 사서 `desk.우리도메인`
3. 개인정보·삭제 요청을 받을 공개 연락처: **이 프로젝트 전용 새 주소** / 개인 주소
4. 만 14세 미만: **그리기는 가능, 사진 보내기는 불가** / 보호자 동의 절차를 만든다
5. 하루 제한: **브라우저 5개, 같은 인터넷 40개, 사이트 전체 100개(그중 사진 25장)**
6. 휴대폰 아랫줄: **카메라 가운데, 해 오른쪽, 확대 단추는 숨김** / 확대 단추를 남기고 카메라를 작게
7. 보낸 그림의 이용 조건: **지금처럼 MIT 또는 Apache-2.0** / 판매를 막는 조건
8. 요금제: **수입이 없는 동안 Hobby** / Pro(1인 월 20달러). Hobby는 비상업용만 된다 [V1]

## 만드는 순서 (한 단계씩 따로 쓸모가 있다)

1. **종과 소식.** 서버도 개인정보도 없다. 글은 손으로 쓴다. 휴대폰 아랫줄과 해 위치도 이때 바꾼다.
2. **글과 그림 보내기.** `POST /api/wish`. 운영자는 GitHub 앱에서 읽고 지금 있는 `tools/review-facility.mjs`로 승인한다. 쿠키와 주소 횟수를 쓰므로 개인정보 안내창이 이때 필요하다.
3. **카메라와 사진.** 동의, Blob, 보기와 지우기만 되는 운영자 화면. 아래 "법률 상담" 답을 받은 뒤 켠다.
4. **쓰는 운영자 화면.** 승인 한 번에 끝내기, 상태, 소식 쓰기, 보낸 사람의 종에 결과 표시.
5. **필요할 때만.** 봇 막기, 도메인, 유료 요금제.

## 저장을 이렇게 나눈 이유

| 방법 | 판단 |
|---|---|
| 저장소에 파일로 커밋 | 쓰지 않는다. 지워도 기록과 사본에 남는데 [G5], 법은 복구되지 않게 지우라고 한다(개인정보 보호법 제21조②). 동시에 쓰면 409가 난다 [G2] |
| **비공개 저장소의 이슈** | 글과 그림 파일에 쓴다. 그림 파일은 1~3 KB다. 라벨이 상태가 되고 배정하면 휴대폰 알림이 간다 [G9] |
| 이슈에 사진 붙이기 | API로 하는 방법이 문서에 없다 [G6][G7] |
| **비공개 Blob** | 사진에 쓴다. `ttlDays`로 스스로 지워진다. 다음 UTC 자정에 지우므로 30일을 지키려면 29로 둔다 [V5] |

- 무료 Blob은 1 GB, 한 달 쓰기 2,000번이고 기한이 있는 올리기는 두 번으로 센다. 넘으면 30일 잠긴다 [V4]. 그래서 사진은 하루 25장이다(한 달 약 1,550번, 0.44 GB).
- **공개 저장소에 바로 올리지 않는다.** 올리는 순간 공개되고, 불법 사진이면 운영자 이름으로 퍼진 것이 된다.
- 공개 사이트의 열쇠: 비공개 저장소에만 설치한 GitHub App, 권한은 이슈 읽기·쓰기만. 토큰은 1시간짜리다 [G10].

## 운영자 사이트

- 같은 코드의 `desk/` 폴더를 두 번째 Vercel 프로젝트로 배포한다. Vercel Authentication을 **All Deployments**로 켜면 무료에서도 주소 전체가 잠긴다 [V8].
- 두 번째 자물쇠로 운영자의 GitHub 로그인을 한 번 더 받는다(두 번째 GitHub App, 8시간 토큰, `state`+PKCE [G12]). Vercel 잠금이 실수로 풀려도 못 들어온다.
- 본 사이트 안의 주소(`/admin`)로 만들지 않는다. 실수 하나로 받은 것이 모두 보인다.
- 함정: 루트 `.vercelignore`는 허용 목록이라 `desk/.vercelignore`를 따로 두어야 한다 [V11].
- 먼저 할 일: Hobby는 내용을 AI 학습에 쓸 수 있으므로 Team Settings → Data Preferences에서 끈다 [V1][V14].

## 하루 5개 제한

- 로그인이 없으면 **사람**당 5개는 막을 수 없다. **브라우저**당 5개(무작위 쿠키), 인터넷 주소당 40개(학교는 한 주소를 같이 쓴다), 전체 100개로 막는다. 쿠키를 지우면 5개가 더 생기지만 전체 제한은 못 넘는다.
- `api/trial.mjs`의 `network()`, `identity()`, `redis()`와 세는 스크립트를 `api/_quota.mjs`로 옮겨 같이 쓴다. `trial.mjs`의 동작과 시험은 그대로 둔다. 저장에 실패하면 한 번을 돌려준다.
- 멈춤 스위치: 운영자 화면에서 켜는 Redis 표시 하나. 배포 없이 바로 멈춘다.
- 방화벽: Hobby는 규칙 하나를 준다 [V16]. `/api/` 전체에 건다.
- 봇 막기는 피해가 보이면 BotID Basic(무료 [V17])을 붙인다. Turnstile은 바깥 스크립트를 허용해야 해서 [C1] 뒤로 둔다.

## 휴대폰

- 사진 입력은 둘로 나눈다. "지금 찍기"는 `capture="environment"`, "앨범에서"는 그 속성이 없는 것. 앞의 것만 두면 안드로이드에서 있는 사진을 못 고르고 [P1][P2], 뒤의 것만 두면 안드로이드 14·15에서 카메라가 안 나올 수 있다 [P3].
- `Permissions-Policy: camera=()`는 그대로 두어도 된다. 파일 입력에는 걸리지 않는다 [P4][P5].
- `accept="image/jpeg,image/png,image/webp"`를 지킨다. `image/heic`를 넣지 않아야 사파리가 알아서 바꿔 준다 [P6].
- 캔버스에 다시 그려 긴 변 1600 px, 품질 0.8로 줄인다. 4.2~5.7 MB 사진이 0.42~0.57 MB가 되고 위치 정보가 사라진다(실제 휴대폰 사진 3장으로 확인). 서버는 `upload-checks.mjs`의 `cleanPhoto`로 다시 검사한다.
- 카카오톡 안에서는 촬영 뒤 크기 0이나 새로고침 사례가 있다 [K1][K2]. 카메라를 열기 전에 글을 저장하고, 크기 0이면 "사진을 못 읽었어요. 앨범에서 골라 보세요."라고 알린다.
- 자리: 확대 단추와 100 mm 칸을 숨기고, **카메라는 아래 가운데, 해는 오른쪽 아래 혼자**, 위 줄의 지도는 ⋯ 안으로, 그 자리에 종. 390x844, 360x740, 320x568에서 겹치지 않는 것을 시안으로 확인했다.

## 알림

- `app/news.js`: `window.AtlasNews={"posts":[…],"wishes":{…}}`. 글자만, HTML은 넣지 않는다. `app/approved.js`와 같은 엄격한 형식이다.
- 빨간 점: 가장 새 글 번호가 `localStorage.atlasNewsSeen`보다 크거나, 내 영수증에 결과가 생겼을 때. 첫 방문은 모두 본 것으로 친다. 들어가자마자 뜨는 화면은 없다.
- 팝업은 제목·날짜·꼬리표(새 그림 / 고친 것 / 새 기능) 목록이고, 누르면 같은 팝업 안에서 자세히 보인다. 글에 에셋을 적으면 단추로 그 에셋이 열린다.
- 오프라인 한 파일 판에서도 그대로 된다. 만든 날까지의 소식만 보이고 보내기는 숨긴다.

## 승인

- 운영자 화면은 받은 그림을 우리 코드로 그려서 보여 준다. "승인하고 알리기"는 보여 준 글의 SHA-256을 함께 보내고, 서버는 이슈를 다시 읽어 같은지 확인한 뒤 `contributions/<id>.facility.json`, `app/approved.js`, `app/news.js`를 한 커밋으로 올린다.
- `tools/review-facility.mjs`의 순수한 절반을 `tools/registry.mjs`로 옮겨 명령과 운영자 화면이 같이 쓴다. 시험판은 원래 명령과 같은 결과를 냈다(8단계).
- 함정: `main`은 코드 소유자 승인이 필요하고 자기 풀 리퀘스트는 스스로 승인할 수 없다 [G14]. 자동 병합은 영원히 기다리므로 관리자 예외를 "For pull requests only"로 두고 [G15] 직접 병합을 부른다.
- 상태 라벨: 받음 → 만들 예정 → 추가함 / 이번엔 안 함. 내려받아 고친 그림을 올려 그 판을 승인할 수도 있다. "내리기"는 같은 길로 되돌린다.

## 주고받는 모양

```
POST /api/wish      같은 출처만, Content-Type: application/json, x-atlas-request: wish
 {v:1, kind:"words"|"drawing"|"photo", text:"<=300", facility?:"<=48 KB", photo?:"base64 jpeg", ok:{…}}
 ok: words {} | drawing {licence:true} | photo {age14:true, privacy:"<안내 판번호>", abroad:true}
 201 {state:"received", receipt:{id, n, key}, left:4}
 429 {state:"today"|"network"|"full"|"photosFull"}   503 {state:"closed"|"unavailable"}   400|413 {state:"invalid"}
DELETE /api/wish {id,n,key}   사진을 지우고 이슈 글을 비운다

운영자 (Vercel 로그인 + GitHub 로그인)
GET /api/inbox?state=   GET /api/photo?n=41   POST /api/inbox {n,state,reason?}   DELETE /api/inbox {n}
POST /api/publish {approve?:{n,id,sha256,replace}, remove?, post?, wishes?}   POST /api/stop {closed}
```

이슈 글은 코드 울타리 안에 넣어 멘션·링크·추적 그림이 작동하지 않게 한다(`fence`). 개인 저장소의 이슈는 소유자만 지울 수 있다 [G16]. 봇은 글을 비우기만 하고, 완전한 삭제는 운영자 화면에서 한다.

## 더하고 고칠 파일

- 더함: `app/news.js` `app/bell.js` `app/bell.css` `app/wish.js` `app/wish.css` `api/wish.mjs` `api/_quota.mjs` `api/_github.mjs` `tools/registry.mjs` `desk/` 와 시험 `tools/test_wish.mjs` `tools/test_registry.mjs` `tools/test_bell.py`
- 고침: `index.html` `app/interface.js` `app/interface.css` `app/photos.js`(줄이는 크기를 매개변수로) `api/trial.mjs` `tools/review-facility.mjs` `vercel.json` `.vercelignore` `.github/CODEOWNERS` `package.json`(`@vercel/blob`) `docs/deploy.md` `docs/23-facilities.md` `contributions/README.md` `SECURITY.md`
- 웹 빌드는 `index.html`과 `app/*.js|css`만 받는다. 개인정보 안내는 새 페이지가 아니라 창으로 만든다. CSP는 바뀌지 않는다.
- 설정값(공개 사이트): `ATLAS_WISH_SECRET` `ATLAS_WISH_DAILY`(`100,25`) `INBOX_APP_ID` `INBOX_INSTALLATION_ID` `INBOX_APP_KEY` `INBOX_REPO`, 이미 있는 Upstash 두 개. 하나라도 없으면 보내기를 숨긴다.
- 설정값(운영자): `DESK_CLIENT_ID` `DESK_CLIENT_SECRET` `DESK_OWNER_ID` `DESK_SECRET` `INBOX_REPO` `SITE_REPO`.

## 지킬 법

| 무엇 | 조항 | 우리가 할 일 |
|---|---|---|
| 얼굴은 개인정보 | 개인정보 보호법 제2조 | 얼굴과 번호판을 문질러 가리게 하고, 사진은 공개하지 않는다 |
| 동의 네 가지(목적, 항목, 기간, 거부할 권리) | 제15조② | 첫 사진 앞에 모두 보여 준다 |
| 동의는 나눠서 | 제22조① | 한꺼번에 묶지 않는다. 거부해도 그리기는 다 된다(제22조⑤) |
| 외국 회사 보관 | 제28조의8① | Vercel과 GitHub(미국)를 적고 따로 표시하게 한다 |
| 만 14세 미만 | 제22조의2① | 사진을 받지 않는다. "만 14세 이상이에요" 표시 |
| 제때 지우기 | 제21조 | 사진 30일, 글 6개월, 횟수 기록 자정 |
| 처리방침과 연락처 | 제30조①, 시행령 제31조② | 앱 안의 창 하나 |
| 화장실·탈의실 | 제25조의2② | 찍지 말라고 적고, 오면 바로 지운다 |
| 삭제 요청 | 정보통신망법 제44조의2②, 저작권법 제103조 | 사이트에 연락처 하나 |
| 건물 그리기 | 저작권법 제35조② | 밖에 늘 있는 건물은 그려도 된다. 벽화는 다시 그리지 않는다 |
| 보낸 그림 | 저작권법 제46조③ | 공개 이용 조건으로 받아야 다른 사람도 쓴다 |

**이미 빠진 것:** 방문자용 개인정보 안내가 앱에 없다. 무료 AI 체험도 쿠키와 주소 횟수를 쓰고 사진을 우리 서버로 넘기므로 켜기 전에 같은 안내창이 필요하다.

**법률 상담이 필요한 것:** 돈을 벌지 않는 개인도 개인정보처리자인지, 스스로 누르는 나이 표시로 충분한지, 동의하지 않은 행인이 찍힌 사진, 14~18세가 혼자 공개 이용 조건을 줄 수 있는지, 판매를 허용하는 조건과 저작권법 제35조②4호가 부딪치는지, 범죄 사진이 왔을 때 할 일.

첫 사진 화면 문구 초안:

> 사람 얼굴이나 번호판은 문질러서 가려 주세요. 화장실·탈의실은 찍지 마세요.
> ☐ 만 14세 이상이에요.
> ☐ 사진과 글을 운영자가 봐도 돼요. 새 그림을 만들 때 참고만 하고 공개하지 않아요. 사진은 늦어도 30일, 글은 늦어도 6개월 뒤 지워요.
> ☐ 미국 회사 Vercel과 GitHub의 저장 공간에 맡겨도 돼요. [자세히]
> 동의하지 않아도 그리기는 모두 쓸 수 있어요. 사진만 보낼 수 없어요.

## 악용 대비

| 경우 | 대비 |
|---|---|
| 한 사람이 쏟아붓는다 | 브라우저 5, 인터넷 40, 전체 100, 멈춤 스위치. 최악이어도 하루치가 찰 뿐 요금은 늘지 않는다 |
| 음란·불법 사진 | 비공개. 운영자 화면은 누르기 전까지 흐리게 보여 준다 |
| 사진인 척하는 파일 | JPEG 구조·크기·화소 검사, `image/jpeg`+`nosniff`로만 보낸다 |
| 해로운 그림 파일 | `AtlasFacility.parse`, 48 KB, 아는 항목만. 코드로 실행하지 않는다 |
| 검토와 승인 사이에 바꿔치기 | 보여 준 글의 해시가 같아야 한다 |
| 남의 것을 지우려는 가짜 영수증 | 128비트 번호와 HMAC(`validReceipt`) |
| 공개 사이트의 열쇠가 샌다 | 비공개 저장소의 이슈만 건드릴 수 있다. 폐기하고 새로 만든다 |

## 해 본 것과 안 해 본 것

- 해 봄: 승인 결과 비교 8단계, 실제 휴대폰 사진 3장 줄이기, `upload-checks.mjs` 자체 시험, 휴대폰 화면 시안 세 크기.
- **안 해 봄:** 실제 휴대폰과 카카오톡, 실제 GitHub·Vercel·Blob·Redis 호출, BotID와 우리 CSP, 이슈 권한만 있는 App이 라벨과 배정을 할 수 있는지([G4]는 권한이 없으면 조용히 빠진다고 한다. 안 되면 봇이 운영자를 멘션한다), 운영자 토큰으로 승인 규칙을 넘어 병합하기.
- 요금과 무료 한도(Vercel, Blob, Upstash, GitHub)는 공식 페이지에서 두 번 확인했다. 카카오톡 사례는 한 번만 확인했다.

## 출처 (모두 2026-12-25에 읽음)

- G1 https://docs.github.com/en/rest/using-the-rest-api/rate-limits-for-the-rest-api
- G2 https://docs.github.com/en/rest/repos/contents
- G4 https://docs.github.com/en/rest/issues/issues
- G5 https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/removing-sensitive-data-from-a-repository
- G6 https://docs.github.com/en/get-started/writing-on-github/working-with-advanced-formatting/attaching-files
- G7 https://docs.github.com/en/rest/issues/artifacts
- G9 https://docs.github.com/en/subscriptions-and-notifications/get-started/configuring-notifications
- G10 https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-an-installation-access-token-for-a-github-app
- G12 https://docs.github.com/en/apps/creating-github-apps/authenticating-with-a-github-app/generating-a-user-access-token-for-a-github-app
- G14 https://docs.github.com/en/pull-requests/collaborating-with-pull-requests/reviewing-changes-in-pull-requests/approving-a-pull-request-with-required-reviews
- G15 https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/creating-rulesets-for-a-repository
- G16 https://docs.github.com/en/issues/tracking-your-work-with-issues/administering-issues/deleting-an-issue
- V1 https://vercel.com/legal/terms · V2(무료 한도) https://vercel.com/docs/plans/hobby · V3(요청 4.5 MB) https://vercel.com/docs/functions/limitations
- V4 https://vercel.com/docs/vercel-blob/usage-and-pricing · V5 https://vercel.com/docs/vercel-blob/using-blob-sdk · V6(비공개 저장소) https://vercel.com/docs/vercel-blob/private-storage
- V8 https://vercel.com/docs/deployment-protection · V11 https://vercel.com/docs/deployments/vercel-ignore · V14 https://vercel.com/changelog/updates-to-terms-of-service-march-2026
- V16 https://vercel.com/docs/vercel-firewall/vercel-waf/rate-limiting · V17 https://vercel.com/docs/botid
- C1 https://developers.cloudflare.com/turnstile/reference/content-security-policy/ · U1(무료 한도) https://upstash.com/docs/redis/overall/billing
- P1 https://web.dev/articles/media-capturing-images · P2 https://chromium.googlesource.com/chromium/src/+/refs/heads/main/ui/android/java/src/org/chromium/ui/base/SelectFileDialog.java
- P3 https://blog.addpipe.com/html-file-input-accept-video-camera-option-is-missing-android-14-15/ · P4 https://developer.mozilla.org/en-US/docs/Web/HTTP/Reference/Headers/Permissions-Policy/camera
- P5 https://www.w3.org/TR/html-media-capture/ · P6 https://bugs.webkit.org/show_bug.cgi?id=267277
- K1 https://devtalk.kakao.com/t/144415 · K2 https://devtalk.kakao.com/t/149850
- 법령: https://www.law.go.kr/법령/개인정보보호법 · https://www.law.go.kr/법령/개인정보보호법시행령 · https://www.law.go.kr/법령/정보통신망이용촉진및정보보호등에관한법률 · https://www.law.go.kr/법령/저작권법
