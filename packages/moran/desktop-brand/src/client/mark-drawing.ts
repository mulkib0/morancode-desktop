/**
 * 로고 타일 그리기(진행 표시 2번)의 모양과 움직임. 대화 진행 표시(`RunningMark.tsx`)와 부팅 화면(`../boot-mark.ts`)이
 * 같은 SVG 클래스와 CSS를 쓴다. 색은 `--moran-logo-tile`·`--moran-logo-line` 토큰이다. 움직임을 줄이는 설정이면
 * 다 그린 로고로 멈춰 있다. DOM을 쓰지 않아 Host 쪽에서도 불러온다.
 */
import { MARK_DOTS, MARK_GRID, MARK_STROKE } from './logo-paths.ts'

/** 점 하나가 앞 점보다 늦게 맺히는 시간(초). */
export const DOT_STEP_S = 0.25

/** 타일 모서리 반지름(격자 단위). */
export const MARK_TILE_RADIUS = 7

/** SVG 요소에 붙이는 클래스. 전역 이름이라 Host가 넣는 부팅 style 줄도 같은 이름을 고른다. */
export const MARK_CLASS = {
  face: 'moran-mark-face',
  line: 'moran-mark-line',
  dot: 'moran-mark-dot',
} as const

/** M 선이 지나는 점 좌표를 선 순서대로 늘어놓은 것. */
const STROKE_POINTS = [...MARK_STROKE.matchAll(/(\d+) (\d+)/g)].map(([, x, y]) => `${x} ${y}`)

/** 선 순서로 늘어놓은 점 다섯. 맺히는 늦춤은 `DOT_STEP_S`씩 늘고, SVG 안 순서가 곧 CSS의 `nth-of-type` 순서다. */
export const DRAWN_DOTS: readonly (readonly [number, number, number])[] = [...MARK_DOTS]
  .sort(([ax, ay], [bx, by]) => STROKE_POINTS.indexOf(`${ax} ${ay}`) - STROKE_POINTS.indexOf(`${bx} ${by}`))

const dot = `.${MARK_CLASS.dot}`
const line = `.${MARK_CLASS.line}`

/** 타일 면·선·점의 색과 굵기, 선 긋기·점 맺힘 3초 되풀이. 점의 늦춤 앞 구간은 `backwards`로 크기 0을 지킨다. */
export const MARK_DRAWING_CSS = [
  `.${MARK_CLASS.face}{fill:var(--moran-logo-tile)}`,
  `${line}{fill:none;stroke:var(--moran-logo-line);stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}`,
  `${dot}{fill:var(--moran-logo-tile);stroke:var(--moran-logo-line);stroke-width:1.5;transform-box:fill-box;transform-origin:center}`,
  '@media (prefers-reduced-motion:no-preference){',
  `${line}{stroke-dasharray:100;animation:moran-mark-draw 3s cubic-bezier(.65,0,.35,1) infinite}`,
  `${dot}{animation:moran-mark-pop 3s cubic-bezier(.2,.8,.2,1) infinite backwards}`,
  ...DRAWN_DOTS.map((_, index) => `${dot}:nth-of-type(${String(index + 1)}){animation-delay:${String(index * DOT_STEP_S)}s}`),
  '}',
  '@keyframes moran-mark-draw{0%{stroke-dashoffset:100}45%,80%{stroke-dashoffset:0}100%{stroke-dashoffset:-100}}',
  '@keyframes moran-mark-pop{0%,8%{scale:0}18%{scale:1.3}26%,82%{scale:1}95%,100%{scale:0}}',
].join('')

/**
 * 움직이는 로고 타일의 SVG 마크업. 부팅 화면처럼 React 밖에서 그릴 때 쓴다.
 * @param className - `<svg>`에 붙일 클래스.
 * @returns 보조 기술에서 숨긴 `<svg>` 한 개.
 */
export function markDrawingSvg(className: string): string {
  return `<svg class="${className}" viewBox="0 0 ${String(MARK_GRID)} ${String(MARK_GRID)}" aria-hidden="true" focusable="false">`
    + `<rect class="${MARK_CLASS.face}" width="${String(MARK_GRID)}" height="${String(MARK_GRID)}" rx="${String(MARK_TILE_RADIUS)}"/>`
    + `<path class="${MARK_CLASS.line}" d="${MARK_STROKE}" pathLength="100"/>`
    + DRAWN_DOTS.map(([cx, cy, r]) => `<circle class="${MARK_CLASS.dot}" cx="${String(cx)}" cy="${String(cy)}" r="${String(r)}"/>`).join('')
    + '</svg>'
}
