# daliyTaro

한국어 타로 앱이다. 서버와 로그인 없이 브라우저에서만 돌고, 한 번 열어 두면 인터넷이 끊겨도 쓸 수 있다.

- **오늘의 카드**: 하루에 한 장을 뽑아 전반, 연애, 일, 금전 풀이를 읽는다.
- **세 장 뽑기**: 질문을 적고 뒤집힌 78장에서 과거, 현재, 미래의 세 장을 고른다.
- **기록**: 뽑은 결과를 기기에 저장해 다시 보고 지운다. 2,000개까지 저장한다.
- **도감**: 카드 78장의 정방향과 역방향 풀이를 모두 볼 수 있다.

기록과 질문은 쓰는 사람의 브라우저(localStorage)에만 있고 밖으로 보내지 않는다. 그래서 다른 기기나 다른 브라우저로 옮겨지지 않는다.

## 개발

Node 24.2 이상이 필요하다. 저장소 폴더에서 실행한다.

```sh
npm ci
npm run dev
```

`npm run dev`가 알려 주는 주소를 브라우저로 연다. 개발 서버에서는 서비스 워커를 등록하지 않으므로 오프라인 사용과 업데이트 안내는 빌드한 앱에서 확인한다.

| 폴더 | 내용 |
|---|---|
| `src/` | 앱. 화면은 `features/`, 뽑기 규칙은 `domain/`, 저장은 `storage/`, 풀이를 고르는 곳은 `interpretation/` |
| `content/ko/` | 해석 문장과 핵심어 |
| `assets/`, `public/` | 그림의 원본과 배포용 파일 |
| `e2e/`, `scripts/` | 브라우저 시험, 검사와 변환 도구 |

## 빌드

```sh
npm run build
npm run preview
```

빌드 결과는 `dist/` 폴더에 나온다. `npm run preview`는 그 폴더를 배포했을 때처럼 하위 경로(`http://127.0.0.1:4180/sub/path/`)에 띄운다.

## 게이트

배포하기 전에 모든 검사를 한 번에 실행한다. 처음 한 번은 시험용 브라우저를 받아 둔다.

```sh
npx playwright install chromium
npm test
```

통과하면 아래 10줄이 나오고 종료 코드가 0이다.

```
GATE tests
PASS typecheck
PASS lint
PASS assets
PASS content
PASS unit
PASS build
PASS budget
PASS e2e
RESULT PASS
```

실패하면 `FAIL unit :: <시험 이름>`처럼 실패한 것의 이름이 나온다. 까닭은 `.gate/last/` 폴더의 로그와 보고서(`unit.json`, `e2e.json`, `lint.json`)에, 걸린 시간은 `timings.log`에 있다. 그림, 글꼴, 해석, 용량 검사는 그 스크립트를 `--detail`로 다시 실행하면 잰 값까지 나온다. 540초를 넘겨도 실패다. `npm` 없이 `node`만 있으면 `node scripts/gate/tests.mjs`로 실행한다.

네트워크가 필요한 검사는 게이트에 없다. 배포에 들어가는 패키지의 알려진 취약점은 `npm audit --omit=dev`로 따로 본다.

### WebKit 시험

Safari와 같은 계열인 WebKit으로 네 기능의 온라인 흐름을 시험하는 설정이 따로 있다. 먼저 빌드한 뒤 실행한다.

```sh
npx playwright install webkit
npm run build
npm run e2e:webkit
```

Linux에서는 시스템 라이브러리가 더 필요할 수 있다. 모자라면 무엇을 설치할지 알리고 실패한다. 이 설정은 아직 실제 WebKit에서 통과를 확인하지 못했다. 개발한 PC에 `libavif16`이 없어 WebKit이 시작되지 않았다.

## 배포

앱은 GitHub Pages의 <https://garliccook.github.io/daliyTaro/>에 있다. `main`에 올리면 `.github/workflows/deploy.yml`이 게이트를 실행하고, 통과한 빌드만 올린다. 실패하면 사이트는 이전 버전으로 남고, 까닭은 그 실행의 `gate-logs` 파일에 있다.

저장소 이름을 바꾸면 주소도 바뀐다. 이미 설치한 앱은 옛 주소를 열므로 다시 설치해야 한다.

다른 곳에 올리려면 `dist/` 안의 파일을 모두 정적 호스트에 올리면 된다. 서버 프로그램이나 주소 바꾸기(rewrite) 설정은 필요 없다.

- **HTTPS여야 한다.** 아니면 서비스 워커가 등록되지 않아 오프라인에서 열 수 없고, 앱으로 설치할 수 없는 브라우저도 있다.
- **하위 경로에 올리면 주소가 `/`로 끝나야 한다.** `https://example.com/tarot/`는 되고, `https://example.com/tarot`은 파일을 윗폴더에서 찾으므로 열리지 않는다. 호스트가 `/`를 붙여 다시 보내 주면 괜찮다.
- **새 버전도 폴더째 바꿔 올린다.** 쓰던 사람의 앱은 다시 화면에 보일 때와 60분마다 새 버전을 확인하고, "새 버전이 있어요."라고 알린다. 업데이트를 누르거나 이 앱을 연 창을 모두 닫을 때까지는 옛 버전으로 돈다. 올리기 전에 `package.json`의 `version`을 올리면 "앱 정보" 화면에 그 번호가 보인다.
- **도메인을 바꾸면 기록이 따라가지 않는다.** 브라우저가 기록을 도메인마다 따로 보관하기 때문이다.

처음 열 때 약 5.3 MB를 받아 둔다.

## 해석 고치기

문장은 `content/ko/`의 `major.json`, `wands.json`, `cups.json`, `swords.json`, `pentacles.json`에 있다. 카드마다 정방향(`upright`)과 역방향(`reversed`)에 일곱 칸이 있다. 쓰는 기준은 `content/GUIDE.md`에 있다.

```sh
node scripts/content/check.mjs --detail
node scripts/content/preview.mjs --daily major-00:reversed
node scripts/fonts/subset.mjs
node scripts/fonts/check.mjs
```

1. `content/check.mjs`는 길이, 말투, 되풀이를 검사한다. 걸린 것이 있으면 `pentacles-14.reversed.money length`처럼 나온다. 왜 걸렸는지는 `--detail`이 알린다.
2. `content/preview.mjs`는 화면에서 읽는 순서대로 이어 보여 준다. 세 장은 `--past major-00 --present cups-08 --future swords-10`처럼 적는다.
3. `fonts/subset.mjs`는 글꼴에 없는 글자를 새로 썼을 때 글꼴 파일을 다시 만든다. 빠진 글자가 없으면 아무것도 바꾸지 않는다. 화면의 문구를 고쳤을 때도 실행한다.
4. `fonts/check.mjs`는 화면에 나올 글자가 글꼴에 모두 있는지 검사한다.

기록에는 카드만 저장하고 문장은 저장하지 않는다. 해석을 고치면 예전 기록의 풀이도 새 문장으로 보인다.

## 기록의 저장 형식

기록은 localStorage의 `daliytaro:store` 하나에 JSON으로 들어 있고, 맨 앞에 형식 번호(`schemaVersion`)가 있다.

- **형식을 바꿀 때**는 `src/storage/migrations.ts`의 `MIGRATIONS` 끝에 옛 문서를 새 문서로 바꾸는 함수를 더한다. 번호는 저절로 하나 오르고, 쓰던 사람의 기록은 새 버전을 처음 열 때 바뀐다. 이미 배포한 함수는 고치지 않는다.
- **읽을 수 없는 문서**는 지우지 않고 `daliytaro:store:corrupt:<시각>`에 원본을 그대로 옮겨 둔다. 3개까지 두며, 브라우저 개발자 도구의 저장소 화면에서 볼 수 있다. 앱의 `모두 지우기`는 이 백업을 지우지 않는다.

## 그림 고치기

| 고칠 것 | 고치는 파일 | 그다음에 실행할 명령 |
|---|---|---|
| 카드 뒷면 | `assets/card-back.svg` | `node scripts/images/build.mjs` |
| 앱 아이콘 | `assets/app-icon.svg` | `node scripts/images/icons.mjs` |
| 카드 앞면의 화질과 자르는 폭 | `scripts/images/rules.mjs`의 `OUTPUT` | `node scripts/images/build.mjs` |

고친 뒤에는 두 명령으로 검사한다. 걸린 것이 없으면 아무것도 나오지 않는다.

```sh
node scripts/images/check.mjs
node scripts/images/icons.mjs --check
```

- 카드 앞면의 원본 78장은 `assets/cards-original/`에 있다. `npm run images:fetch`는 없거나 달라진 원본만 Wikimedia Commons에서 다시 받는다.
- 앞면이 이름과 맞는지는 `node scripts/images/contact-sheet.mjs`가 `test-results/cards/`에 만드는 대조표로 본다.
- 검사는 원본이 `assets/cards-manifest.json`에 적힌 Commons 파일과 같은지 본다. 다른 그림으로 바꾸려면 이 목록과 `scripts/images/rules.mjs`의 이름 규칙, 이용 조건도 함께 고쳐야 한다.

## 지원 브라우저

| 브라우저 | 지원하는 버전 |
|---|---|
| iPhone, iPad의 Safari | 16.4 이상 |
| Mac의 Safari | 16.4 이상 |
| Chrome, Edge, Firefox, Samsung Internet | 최근 2년 안에 나온 버전 |

앱에는 AVIF 그림과 서비스 워커가 필요하다. 카드 그림은 AVIF로만 있어서 AVIF가 없으면 보이지 않는다. 서비스 워커가 없으면 오프라인에서 열 수 없을 뿐, 온라인에서는 네 기능이 모두 된다.

두 기능을 처음 지원한 버전은 다음과 같다. 모두 2026-12-25에 확인했다.

| 브라우저 | AVIF(정지 그림) | 서비스 워커 |
|---|---|---|
| iPhone, iPad의 Safari | 16.0 | 11.3 |
| Mac의 Safari | 16.1(macOS Ventura 이상), 16.4(Big Sur, Monterey) | 11.1 |
| Chrome | 85 | 45 |
| Edge | 121 | 17 |
| Firefox | 93 | 44(사생활 보호 창은 138) |
| Samsung Internet | 14.0 | 4 |

- [caniuse: AVIF](https://caniuse.com/avif), [caniuse: Service Workers](https://caniuse.com/serviceworkers): 위 표의 버전.
- [WebKit: Safari 16.0의 새 기능](https://webkit.org/blog/13152/webkit-features-in-safari-16-0/): iOS 16의 Safari부터 정지 AVIF 그림을 지원하고, macOS Ventura와 iPadOS에는 그해 10월에 들어간다.
- [WebKit: Safari 16.4의 새 기능](https://webkit.org/blog/13966/webkit-features-in-safari-16-4/): 16.4부터 macOS Monterey와 Big Sur에서도 AVIF를 지원하고, 움직이는 그림과 필름 그레인까지 된다.
- [WebKit: Workers at Your Service](https://webkit.org/blog/8090/workers-at-your-service/): iOS의 서비스 워커는 iOS 11.3에 들어왔고 Safari, `SFSafariViewController`를 쓰는 앱, 홈 화면에 추가한 웹 앱에서만 된다. 2018년 글이라 다른 앱의 내장 브라우저가 지금 어떤지는 확인하지 못했다.
- [Vite: build.target](https://vite.dev/config/build-options.html#build-target): 이 저장소의 Vite 8은 코드를 Chrome 111, Edge 111, Firefox 114, Safari 16.4, iOS 16.4에 맞춰 만든다.

iOS 16.0~16.3에는 AVIF와 서비스 워커가 이미 있다. 그래도 16.4부터 지원하는 까닭은 빌드한 코드의 문법이 16.4에 맞춰져 있기 때문이다. 2년 전인 2024년 12월의 Chrome 131, Edge 131, Firefox 133, Samsung Internet 27은 위의 모든 조건보다 새 버전이다.

실제로 시험한 브라우저는 Playwright 1.63.0의 Chromium뿐이다. Safari, Firefox, Samsung Internet과 실제 iPhone에서는 아직 확인하지 않았다.

## iPhone에서 기록 보관

기록을 오래 두려면 **처음부터 홈 화면에 추가해 그 앱에서만 쓴다.** Safari에서 쓰던 기록은 홈 화면 앱으로 옮겨지지 않고, Safari에 둔 기록은 한동안 쓰지 않으면 지워질 수 있다. iPad도 같다.

| 항목 | 현재 상태 | 근거 | 확인한 날 |
|---|---|---|---|
| 홈 화면 앱의 저장소 분리 | 홈 화면 앱과 Safari는 저장소를 함께 쓰지 않는다. WebKit 개발자는 2022년에 의도한 동작이라고 답했다 | [WebKit 버그 181849](https://bugs.webkit.org/show_bug.cgi?id=181849), [WebKit: Tracking Prevention](https://webkit.org/tracking-prevention/) | 2026-12-26 |
| 7일 삭제 | Safari에서 그 사이트를 누르거나 입력하지 않은 채 Safari를 쓴 날이 7일이 되면, 사이트가 스크립트로 저장한 것을 모두 지운다. 이 앱의 기록(LocalStorage)과 오프라인용 파일(서비스 워커)이 모두 들어간다 | [WebKit: Full Third-Party Cookie Blocking and More](https://webkit.org/blog/10218/full-third-party-cookie-blocking-and-more/), [WebKit: Tracking Prevention](https://webkit.org/tracking-prevention/) | 2026-12-26 |
| 홈 화면 앱은 7일 삭제에서 빠지는지 | 빠진다. 홈 화면 앱의 도메인은 이 삭제를 늘 건너뛴다 | [WebKit: Tracking Prevention](https://webkit.org/tracking-prevention/)의 "Home Screen Web Application Domain Exempt From ITP" | 2026-12-26 |
| `navigator.storage.persist()` | Safari 17부터의 정책이다. 허락되면 저장 공간이 모자랄 때의 자동 삭제에서 빠질 수 있다. 허락할지는 홈 화면 앱으로 열었는지 같은 조건을 보고 WebKit이 정한다. 이 앱은 설치된 앱에서 첫 기록을 저장했을 때 한 번 요청한다 | [WebKit: Updates to Storage Policy](https://webkit.org/blog/14403/updates-to-storage-policy/) | 2026-12-26 |
| Safari 탭에서 `persist()`가 7일 삭제를 막는지 | 확인하지 못함. 답을 적은 WebKit 문서를 찾지 못했다. 막지 못했다는 사용자의 글은 [WebKit 버그 209563](https://bugs.webkit.org/show_bug.cgi?id=209563)에 있다 | 없음 | 2026-12-26 |

iOS 26부터는 홈 화면에 추가할 때 웹 앱으로 열기(Open as Web App)를 끌 수 있고, 끄면 앱이 아니라 브라우저에서 열린다([WebKit: Safari 26.0의 새 기능](https://webkit.org/blog/17333/webkit-features-in-safari-26-0/), 2026-12-26에 확인). 켜 둔 채로 추가한다.

앱의 "홈 화면 앱" 안내도 이 내용과 같다. 위의 상태는 문서로만 확인했고 실제 iPhone에서는 시험하지 않았다.

## 출처와 라이선스

- **카드 앞면**: 라이더-웨이트-스미스 타로의 1909년 "Roses & Lilies" 판본. 그림은 Pamela Colman Smith, 스캔은 Saskia Jansen이고 [Wikimedia Commons](https://commons.wikimedia.org/)에서 받았다. 퍼블릭 도메인(PD-old-70-expired)이다. 78장의 원본 주소는 `public/ATTRIBUTION.txt`에 있다.
- **카드 뒷면과 앱 아이콘**: 이 앱을 위해 새로 그렸다.
- **해석**: A. E. Waite의 *The Pictorial Key to the Tarot*(1910)를 기준으로 우리말로 새로 썼다.
- **글꼴**: 제목은 Song Myung, 본문은 Gowun Dodum이다. 둘 다 SIL Open Font License 1.1이며 필요한 글자만 남겨 쓴다. 전문은 `public/FONT-LICENSES.txt`에 있다.

두 텍스트 파일은 배포본에도 들어 있고, 앱의 "앱 정보" 화면에서 열 수 있다. 카드와 풀이는 오락과 성찰을 위한 것이며 의료, 법률, 투자 판단을 대신하지 않는다.
