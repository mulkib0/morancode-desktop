/**
 * 첫 실행 '알파 안내'(`ui-settings-models` WelcomeNotice)의 MoRan 꼴: 폭 560 상자, 제목 앞 32px 로고 타일, 제목과 본문 사이 14px.
 * upstream 안내의 CSS 모듈 이름은 해시라 안내 본문의 `data-welcome-notice` 속성을 품은 대화상자만 고른다.
 * 같은 OnboardingModal을 쓰는 다른 단계(DeepSeek 키 안내)는 이 속성이 없어 바뀌지 않는다.
 *
 * 타일은 `h2::before`의 면, M 선과 점 고리는 `h2::after`의 마스크다. 색은 desktop-theme의 `--moran-logo-*` 토큰이라
 * 밝음·어두움을 따라가고, 모양은 `logo-paths.ts` 상수에서 만든다(`Logo.tsx` `MoranMark`와 같은 선 굵기·모서리).
 */
import { MARK_DOTS, MARK_GRID, MARK_STROKE } from './logo-paths.ts'

/** 안내 제목 앞 로고 한 변(px). */
const MARK_SIZE = 32

/** `MoranMark`의 타일 모서리 반지름(격자 단위). */
const TILE_RADIUS = 7

/** M 선과 점 고리만 그린 마스크 SVG. 점 안쪽은 비워 아래 타일 색이 보이게 한다(`MoranMark`의 점 채움과 같다). */
const MARK_MASK_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${MARK_GRID} ${MARK_GRID}">`
  + '<g fill="none" stroke="#000" stroke-linecap="round" stroke-linejoin="round">'
  + `<path d="${MARK_STROKE}" stroke-width="1.8"/>`
  + MARK_DOTS.map(([cx, cy, r]) => `<circle cx="${cx}" cy="${cy}" r="${r}" stroke-width="1.5"/>`).join('')
  + '</g></svg>'

/** 안내 대화상자 선택자. */
const DIALOG = '[role="dialog"]:has([data-welcome-notice])'

/** 첫 실행 안내에 싣는 style 본문. */
export const WELCOME_NOTICE_CSS = [
  `${DIALOG}{width:min(560px,100%)}`,
  `${DIALOG} h2{position:relative;display:flex;align-items:center;gap:12px}`,
  `${DIALOG} h2::before{content:'';flex:none;width:${MARK_SIZE}px;height:${MARK_SIZE}px;`
  + `border-radius:${TILE_RADIUS * MARK_SIZE / MARK_GRID}px;background:var(--moran-logo-tile)}`,
  `${DIALOG} h2::after{content:'';position:absolute;left:0;top:50%;width:${MARK_SIZE}px;height:${MARK_SIZE}px;`
  + 'transform:translateY(-50%);background:var(--moran-logo-line);'
  + `mask:url("data:image/svg+xml,${encodeURIComponent(MARK_MASK_SVG)}") center/contain no-repeat}`,
  `${DIALOG} h2+div{margin-top:14px}`,
].join('')
