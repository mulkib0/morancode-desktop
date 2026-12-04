/**
 * 공식 플러그인의 패키지·모듈 이름(`@deepseek-ai/dsh-*`)을 화면에서 가린다. 이름은 플러그인 화면과 설정의 내장 플러그인
 * 탭에 코드 글꼴로 보이는데, 제목이 이미 무엇인지 말하고 교사가 쓸 일이 없다. 내장 플러그인 카드의 설명(upstream
 * `package.json`의 영어 글)과 행 id도 같은 까닭으로 가린다. DOM의 값은 그대로라 검색·설치·제거에 쓰이는
 * 이름은 바뀌지 않는다. 다른 사람이 만든 플러그인의 이름과 설명은 설치한 것이 무엇인지 알려 주므로 가리지 않는다.
 *
 * 선택자가 기대는 upstream 속성은 `tests/package-ids.client.spec.ts`가 확인한다.
 */
const OFFICIAL_SCOPE = '@deepseek-ai/'

/** 패키지 상세 화면(`PluginManagerPage.tsx`). */
const DETAIL = `[data-plugin-detail^="${OFFICIAL_SCOPE}"]`
/** 구성 요소 한 줄의 상세 화면. 속성 값은 `<패키지>#<행 id>`다. */
const ROW_DETAIL = `[data-plugin-row-detail^="${OFFICIAL_SCOPE}"]`
/** 설정의 내장 플러그인 탭 카드(`PluginInventorySettingsTab.tsx`). */
const INVENTORY = `[data-plugin-module^="${OFFICIAL_SCOPE}"]`

/** 가리는 요소. */
export const PACKAGE_ID_SELECTORS: readonly string[] = [
  // 상세 제목 아래의 패키지 이름.
  `${DETAIL} p:has(> [data-plugin-name])`,
  // 구성 요소 줄의 모듈 이름: 줄 안 코드 가운데 마지막(앞은 행 id).
  `${DETAIL} [data-plugin-row] code:last-of-type`,
  // 설치 출처 줄(`@deepseek-ai/…@버전`). 그 줄뿐이면 칸째 뺀다.
  `${DETAIL} [data-plugin-source] dl > div:has(> dd > code)`,
  `${DETAIL} [data-plugin-source]:has(dl > div:only-child > dd > code)`,
  // 구성 요소 상세의 모듈 이름: 코드가 든 문단 가운데 마지막.
  `${ROW_DETAIL} p:has(> code):not(:has(~ p > code))`,
  // 내장 플러그인 카드를 펼쳤을 때의 모듈 줄(첫 줄).
  `${INVENTORY} dl > div:first-child`,
  // 내장 플러그인 카드의 설명 줄. 카드 단추 안에서 id가 있는 span은 설명뿐이다. 펼친 카드의 설명은 upstream이
  // `.card[data-open='true'] .cardDescription`으로 다시 보이므로 속성 하나를 더해 그보다 세게 한다.
  `${INVENTORY} > button[aria-describedby] > span[id]`,
  // 카드 왼쪽 아래의 행 id.
  `${INVENTORY} > button > span:has(> code)`,
  // 카드를 펼쳤을 때의 행 id.
  `${INVENTORY} [data-loader-entry]`,
  // 레이어가 끈 개발용 행. 제목이 영어로 남아 카드째 뺀다.
  `[data-plugin-module="${OFFICIAL_SCOPE}dsh-harness-dev-context"]`,
]

/** 제목만 남은 카드의 최소 높이를 풀어 제목 위아래 여백을 같게 한다. */
const TITLE_ONLY_CARD = `${INVENTORY} > button{min-height:0}`

/** 테마가 싣는 style 줄. 선택자 하나가 깨져도 나머지는 남도록 규칙을 따로 둔다. */
export const PACKAGE_ID_CSS = PACKAGE_ID_SELECTORS.map(selector => `${selector}{display:none}`).join('') + TITLE_ONLY_CARD
