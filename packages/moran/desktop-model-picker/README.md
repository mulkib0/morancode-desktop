# @morancode/desktop-model-picker

MoRanCode Desktop 대화 입력창의 모델 선택기(41번 '다섯 모두')다. 레이어가 끈 upstream `ui-model-selection` 행 대신 `conversation.input.model` 칸을 맡고, 같은 자식 칸 `.label`·`.options`를 선언하며, `/model` 명령을 등록한다.

- 닫힌 알약: 하프톤 공 + 모델 이름 + 단계 마침표. 열린 판: 폭 304, 머리 92(점 글자 이름·하프톤 구·빛망울), 그 아래 이름 줄(합성어 마디에 가운뎃점, 끝에 단계 마침표).
- 단계 색(`--moran-tier-1`~`4`, `desktop-theme`이 내보낸다)과 마침표 크기는 카탈로그 목록에서의 자리로 고른다(`src/client/tier.ts`). 모델 개수를 가정하지 않는다. `desktop-models`가 `ultrafast, basic, deep, superdeep` 네 개를 이 순서로 주므로(사용자 결정 2026-11-30) 단계 1~4가 자리마다 하나씩 맞는다. MoRan 프로바이더(`moran`) 밖의 모델은 그 뒤에 단계 없는 줄로 놓는다.
- 지금 모델은 대화의 `modelSelection` 투영이고, 기록이 없으면 카탈로그 `default`다. 카탈로그는 Host 세대마다 한 벌(`src/client/catalog.ts`)이고 `llm/models-updated` 등 upstream과 같은 신호(`src/client/seat.ts`)에 다시 읽는다.
- 글꼴은 CSS 변수 `--moran-picker-font` 하나로 바꾼다. 사용자 결정(2026-12-01): Fredoka Light. `desktop-theme`이 `'Fredoka', var(--dsw-font-family)`로 내보내 영문은 Fredoka, 한글은 앱 글꼴(KoPub)로 그린다. 변수가 없으면 앱 글꼴이다.
- 점 그림 계산은 리브랜딩 시트 `template.html`의 `led`·`ball`·`paintPicker`를 옮긴 `src/client/dots.ts`다.

## Model Experience

모델 요청에 닿는 것은 없다. 고른 모델은 upstream과 같은 `session/selectModel`로 Host에 기록된다.

## Known Limitations and Deferred Work

- 모델 설명(`description`)은 알약 `title`과 `/model` 목록에만 보인다. 판의 이름 줄은 시안대로 이름만 그린다.
- 판 안 검색은 없다(시안에 없고 MoRan 모델은 여섯 개 아래). 글자를 치면 그 글자로 시작하는 줄로 옮긴다.
