# MoRanCode 테마 토큰 짝

`@morancode/desktop-theme`이 `ctx.theme.overrideTokens`로 덮는 토큰의 표다. 값의 정본은 코드다: 밝은 값 `src/client/palette.ts`, 어두운 값 `src/client/palette-dark.ts`(사용자 확정 2026-12-01), 짝 `src/client/tokens.ts`. 디자인 정본은 리브랜딩 시트(`morancode/.review/orchestration/dsh-rebrand-a01-detail/template.html`의 `:root` 토큰과 "기초" 절)다.

덮는 수: upstream 토큰 84개(색 57, 모서리·글꼴·굵기 27)와 MoRan 전용 `--moran-*` 11개, 모두 95개. 덮은 값은 `<body>` 인라인 스타일로 들어가 어떤 시트보다 세다. upstream 이름이 사라지면 덮기가 조용히 빠지므로 `tests/moran-theme-tokens.client.spec.ts`가 이름마다 upstream 테마 시트(`packages/client/ui-theme/src/styles/*.css`)에 있는지 확인한다.

## 색

"어두움" 열은 사용자 확정(2026-12-01): 시안 면 2번 · 로고 0번 · 로즈 6번이다(`.review/아티팩트/MoRanCode Desktop 어두운 화면 시안/`, 벌 번호 → 값은 `work/p4-dark/토큰-후보.md`). 면·글자·선·상태 바탕·띄운 판은 2번(판:바탕 약 1.5:1), 로고 타일은 0번, 로즈·로고 선·단계 색은 6번이고, 강조 배지 바탕은 6번 로즈 14% + 2번 판으로 섞었다. `palette-dark.ts` 한 파일만 바꾸면 통째로 갈린다.

| 디자인 이름 | 밝음 | 어두움 | upstream 토큰 | 쓰이는 대표 자리 |
|---|---|---|---|---|
| 바탕 `--bg` | `#ffffff` | `#2a2d32` | `--dsw-alias-bg-base`, `--dsw-specific-input-major` | 본문 바탕, 메뉴·카드·대화상자·입력창. 시트는 뜨는 것도 바탕색에 선과 그림자로 띄우므로 upstream 어두운 판의 '뜰수록 밝게' 단계를 두지 않는다 |
| 띄운 판 `raised` | `#ffffff` | `#33363c` | `--dsw-alias-bg-layer-1`·`-2`·`-3`, `--dsw-menu-surface-fill`, `--dsw-specific-menu` | 메뉴·선택기·대화상자 판(`--dsw-menu-surface-fill`은 입력창 `/`·`@` 메뉴와 오른쪽 클릭 메뉴, `--dsw-specific-menu`는 예약·작업 팝오버). 밝은 화면은 바탕과 같고 어두운 화면은 한 단계 밝다 |
| 옅은 면 `--side` | `#f9fafb` | `#34373d` | `--dsw-alias-card-fill`, `--dsw-alias-markdown-code-block`, `-code-block-banner` | 카드 머리, 코드 블록 |
| 회색 한 면 `--fill2` | `#f3f4f6` | `#35383e` | `--dsw-alias-card-fill-hover`, `--dsw-alias-markdown-inline-code`, `--dsw-alias-bg-module-platform` | 카드 올림, 인라인 코드, 설정 고르기 칸 |
| 흐린 면 `--fill` | `#ebeef2` | `#40434a` | `--dsw-specific-bubble`, `--dsw-specific-sidebar-nav-item-active`, `--dsw-alias-interactive-bg-hover-solid` | 내 말풍선, 설정 판의 고른 목록 줄, 단단한 올림 |
| 레일·사이드바 `--chrome` | `#f3f4f6` | `#070809` | `--dsw-specific-sidebar-fill`, `--dsw-specific-sidebar-tint` | 사이드바 면, macOS 사이드바 |
| (반투명 끔) | `transparent` | `transparent` | `--dsw-specific-sidebar-wash-top`·`-top-clear`·`-bottom`·`-bottom-clear` | macOS 사이드바 위·아래 그라데이션 |
| 글자 `--fg` | `#0f1115` | `#f1f3f5` | `--dsw-alias-label-primary`, `--dsw-alias-label-primary-bluish`, `--dsw-alias-brand-text` | 본문 글자, 홈 Preview 배지 글자 |
| 보조 글자 `--fg2` | `#61666b` | `#b0b5bc` | `--dsw-alias-label-secondary` | 설명, 기반 줄 |
| 흐린 글자 `--fg3` | `#81858c` | `#90959c` | `--dsw-alias-label-tertiary` | 자리 문구, 아이콘 |
| 주 단추 `--primary` | `#0f1115` | `#f1f3f5` | `--dsw-alias-brand-primary`(→ `button-primary-fill`) | 검은 주 단추 |
| 흰 글자를 얹는 주 단추 | `#0f1115` | `#7f848c` | `--dsw-alias-button-info-fill`, `-info-hover`(88% 섞음) | 보내기 단추(파랑 → 검정) |
| 선 `--line` | `rgba(0,0,0,.10)` | `rgba(255,255,255,.10)` | `--dsw-alias-border-l2` | 나눔 선 |
| 올림 `--sel` | `rgba(38,49,72,.08)` | `rgba(255,255,255,.08)` | `--dsw-alias-interactive-bg-hover` | 줄·단추 올림(upstream 밝은 값 .06) |
| 뜨는 것 테두리 `--line2` | `rgba(0,0,0,.14)` | `rgba(255,255,255,.16)` | `--dsw-alias-border-l3` | 메뉴·카드 테두리 |
| 포인트 로즈 `--accent` | `#b7465a` | `#eb7d94` | `--dsw-alias-link`, `--dsw-alias-state-business-primary`, `--dsw-alias-trajectory-accent`, `--dsw-alias-brand-primary-new-colorprimary-new-color`, `--dsw-alias-label-deep-diving`, `--dsw-alias-chart-messages` | 링크, 포커스 고리(`:focus-visible` 기본색), 진행·선택 표시, 생각 중 글자, 문맥 사용량 막대 |
| 로즈 섞음 | 로즈 24% / 40% | 같음 | `--dsw-alias-bg-document-selection`, `--dsw-alias-label-deep-diving-shimmer` | PDF 글자 선택, 생각 중 반짝임 |
| 진한 로즈 `--accent-strong` | `#8e2a3e` | `#f6a4b3` | `--dsw-alias-chart-tools` | 문맥 사용량의 도구 계열 |
| 짙은 면 위 로즈 | `#e0667b` | `#e0667b` | `--dsw-alias-toast-action` | 토스트 동작 단추(토스트 면은 두 판 모두 짙다) |
| 강조 배지 바탕 `--tile` | `#f6f1f2` | `#453840` | `--dsw-alias-state-business-tertiary`, `--dsw-specific-sidebar-nav-item-active-accent`, `--dsw-specific-bubble-highlight` | 홈 Preview 배지, 질문 선택, 강조 배지 |
| 연결됨·완료 `--ok` / `--ok-bg` | `#1f7a4d` / `#edf7f1` | `#4fc08a` / `#2e3f3d` | `--dsw-alias-state-success-primary`, `-success-secondary`(75% 섞음), `-success-tertiary`, `--dsw-alias-state-done-primary` | 연결 점, 완료 표시 |
| 경고 `--warn` / `--warn-bg` | `#8a5a00` / `#fbf3df` | `#e2b04a` / `#403d35` | `--dsw-alias-state-warn-label`, `-warn-primary`, `-warn-secondary`(75% 섞음), `-warn-tertiary` | 승인 대기, 경고 띠 |
| 끊김·오류 `--err` | `#c43a31` | `#f0786e` | `--dsw-alias-state-error-primary`, `-error-secondary`(80% 섞음), `--dsw-alias-interactive-bg-hover-danger`(10%) | 오류 글자, 위험 동작 올림 |

upstream 밝은 판에서 `--dsw-static-deepseek-*`·`--dsw-static-blue-*`를 가리키던 alias는 모두 위 표에서 덮인다(테스트가 확인한다). 팔레트 계단(`--dsw-static-*`) 자체는 덮지 않는다.

## MoRan 전용 토큰

| 이름 | 밝음 | 어두움 | 쓰는 곳 |
|---|---|---|---|
| `--moran-tier-1`~`4` | `#f0a01f` `#ee6a3a` `#db3a69` `#84205a` | `#ffc04a` `#ff8a5c` `#ff5f8c` `#c65aa6` | 모델 선택기 안의 단계 색(`desktop-model-picker`)만 |
| `--moran-logo-tile` | `#f6f1f2` | `#101010` | 로고 타일(`desktop-brand`) |
| `--moran-logo-line` | `#b7465a` | `#eb7d94` | 로고 선(`desktop-brand`) |
| `--moran-fill` | `#ebeef2` | `#40434a` | 레일 계정 아바타·사이드바 버전·역할 배지 바탕(`desktop-shell`) |
| `--moran-picked-row` | `#f3f4f6` | `#40434a` | 모델 선택기 판 위 고른 줄의 바탕(`desktop-model-picker`). 어두운 화면은 판(`#33363c`)과 1.15:1 넘게 벌린다(사용자 결정 2026-12-01) |
| `--moran-composer-mesh-blue` | `rgb(86,134,254)` | 같음 | 입력창 시안 08 파랑 번짐·보내기 단추 그라디언트(`ui-conversation` `InputBar.module.css`, 사용자 디자인 세션 확정) |
| `--moran-composer-mesh-pink` | `#f472b6` | 같음 | 같은 자리의 분홍 |
| `--moran-picker-font` | `'Fredoka', var(--dsw-font-family)` | 같음 | 모델 선택기 알약·판의 영문 모델 이름(`desktop-model-picker`). 사용자 결정(2026-12-01): Fredoka Light. 한글은 앱 글꼴로 넘어간다 |

## 모서리

| 토큰 | upstream | MoRan | 시트 단계 |
|---|---|---|---|
| `--dsw-radius-xs` | 4 | **6** | 배지 |
| `--dsw-radius-sm` | 8 | 8 | 단추·입력 |
| `--dsw-radius-md` | 12 | 12 | 카드·목록 행·큰 단추 |
| `--dsw-radius-lg` | 16 | 16 | 말풍선·알림 카드 |
| `--dsw-radius-xl` | 20 | 20 | 입력창 |
| `--dsw-radius-panel` | 28 | **20** | upstream은 가장 둥근 요소인 입력창 카드(`InputBar.module.css:70,108`)에 쓴다. 시트의 입력창 20. 같은 토큰을 쓰는 모달·설정 판도 20이 된다(시트 알림 카드 16과 다름) |
| `--dsw-corner-shape` | `superellipse(1.5)` | **`round`** | 시트는 원호 모서리로 그렸다 |

CSS에 리터럴로 적힌 모서리(`border-radius: 10px` 11곳 등)는 토큰이 아니라서 바뀌지 않는다.

## 글꼴과 굵기

| 토큰 | 값 | 까닭 |
|---|---|---|
| `--dsh-font-family-text-default` | `'KoPubWorld Dotum', -apple-system, …, sans-serif` | 기본 글꼴 목록만 바꾼다. `--dsw-font-family`는 `var(--dsh-font-family-text, 기본)`이라 설정의 사용자 글꼴이 계속 앞에 온다(`--dsw-font-family`를 덮으면 사용자 글꼴이 무시된다) |
| `--dsw-font-family-brand` | `var(--dsh-font-family-text-default)` | DeepSeek 브랜드 글자 Montserrat 대신 같은 한 벌 |
| 굵기 합성 9개와 그 `-font-weight` 9개 | 600·700 → 500 | `markdown-h1`~`h4`, `markdown-base-strong(-italic)`, `markdown-small-strong(-italic)`, `xl-24`. 크기·줄 높이는 upstream 값 그대로이고 테스트가 upstream 값과 굵기만 다른지 확인한다 |
| 코드 글꼴(`--dsh-font-family-code-default`, `--ds-font-family-code`) | 건드리지 않음 | |

가짜 굵게 막기는 토큰이 아니라 KoPub `@font-face`가 맡는다(`font-face-plugin.ts`): face의 `font-weight`를 `100 900` 범위로 선언해 CSS 리터럴 `font-weight`(231곳)가 무엇을 요청해도 Medium 한 벌이 그대로 쓰이고, `body { font-synthesis-weight: none }`으로 다른 글꼴로 넘어간 글자도 굵기를 합성하지 않는다.

같은 style 요소에 Fredoka Light(`font-weight: 300`, latin, OFL `fonts/Fredoka-OFL.txt`) face도 등록한다. 빈 대화 화면 'MoRanCode Preview' 글자(`ui-conversation` `HeroShell.module.css`의 `.previewBadge`)가 토큰 없이 `'Fredoka'` 이름으로 쓰고, 모델 선택기가 `--moran-picker-font`로 쓴다. face에 latin 글자만 있어 한글은 다음 글꼴(KoPub)로 넘어간다.

## 한국어 어절 줄바꿈

토큰이 아니라 글꼴 face와 같은 style 요소에 든 규칙 두 줄이다(`src/client/korean-wrap.ts`, 사용자 결정 2026-12-01). 화면 언어가 `ko`일 때 `body`에 `word-break: keep-all`과 `overflow-wrap: break-word`를 주어 upstream 글이 낱말 중간에서 꺾이지 않게 하고, 줄보다 긴 낱말은 그 안에서 꺾는다. `pre`·`code`·`kbd`·`samp`·xterm은 브라우저 기본값으로 되돌린다. 두 규칙 모두 `:where()`라 우선순위가 0이어서 upstream이 요소에 직접 준 값이 이긴다.
