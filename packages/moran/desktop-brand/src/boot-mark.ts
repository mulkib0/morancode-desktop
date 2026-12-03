/**
 * MoRanCode 부팅 화면(부팅 시안 1번 '타일 그리기'). upstream `boot-page.ts`의 카드 위에 Host 주입 줄로 그린다.
 *
 * - html 줄: 72px 로고 타일(`mark-drawing.ts`, 대화 진행 표시와 같은 모양·움직임). `#root`가 비었거나
 *   부팅 화면이 진행 중(`[data-dsh-boot-spinner]`가 있음)일 때만 보여, 부팅 화면이 떨어지면 같이 사라진다.
 * - style 줄: upstream 글자 로고·스피너를 숨기고, 진행 글은 화면 읽기 프로그램에만 남긴다. 실패 때(스피너가
 *   빠진 카드)는 선이 가운데 점에서 멈춘 회색 로고와 `--err` 고리를 왼쪽 위에, upstream 실패 목록을 오른쪽에 둔다.
 *   목록이 짧으면 로고 높이 가운데에 서고, 창보다 길면 목록 안에서 스크롤하며 제목은 위에 붙어 남는다.
 *   upstream CSS 모듈 이름은 해시라 카드 구조(`[data-dsh-boot] > div > div`)로 고른다.
 * - script 줄: `globalThis.__DSH_BOOT_COPY__`(upstream `boot-page.ts`가 읽는 부팅 문구)를 ko·en 가운데 하나로 둔다.
 *   부팅 때 `<html lang>`은 index.html의 `en`이라 쓰지 않는다. 데스크톱 로케일 다리(`__DSH_LOCALE__`)가 알려 주는
 *   저장된 언어를 따르고, 저장된 언어가 없으면 desktop-ko가 고르는 한국어다.
 *
 * 부팅 때는 desktop-theme 토큰이 아직 없어 색은 `desktop-theme/TOKENS.md`의 값을 옮겨 둔다. 밝음·어두움은
 * ui-theme 부팅 줄이 붙이는 `body[data-ds-dark-theme]`를 따른다.
 */
import type { IndexInjection } from '@deepseek-ai/dsh-host-webserver'
import { MARK_GRID, MARK_STROKE } from './client/logo-paths.ts'
import { DRAWN_DOTS, MARK_DRAWING_CSS, MARK_TILE_RADIUS, markDrawingSvg } from './client/mark-drawing.ts'

/** 부팅 화면이 쓰는 정본 색(`desktop-theme/TOKENS.md`). */
interface BootPalette {
  bg: string
  fg: string
  fg2: string
  fg3: string
  /** 로고 타일 테두리: 밝음은 `--line2`, 어두움은 `--fg3`(시안 공통 CSS). */
  tileBorder: string
  sel: string
  err: string
  accent: string
  logoTile: string
  logoLine: string
}

const LIGHT: BootPalette = {
  bg: '#ffffff', fg: '#0f1115', fg2: '#61666b', fg3: '#81858c', tileBorder: 'rgba(0,0,0,.14)', sel: 'rgba(38,49,72,.08)',
  err: '#c43a31', accent: '#b7465a', logoTile: '#f6f1f2', logoLine: '#b7465a',
}

const DARK: BootPalette = {
  bg: '#2a2d32', fg: '#f1f3f5', fg2: '#b0b5bc', fg3: '#90959c', tileBorder: '#90959c', sel: 'rgba(255,255,255,.08)',
  err: '#f0786e', accent: '#eb7d94', logoTile: '#101010', logoLine: '#eb7d94',
}

/** 부팅 문구. upstream `boot-page.ts`의 `BootCopy` 키를 채운다. 제품 이름은 고유 이름이라 두 언어가 같다. */
const BOOT_COPY = {
  ko: { loading: 'MoRanCode 준비 중', failed: '일부 기능을 불러오지 못했어요', reload: '다시 열기' },
  en: { loading: 'Starting MoRanCode', failed: 'Some features failed to load', reload: 'Reopen' },
} as const

/** 로고 타일 한 변(px). */
const MARK_SIZE = 72
/** 실패 때 로고와 글 사이(px). */
const FAIL_GAP = 20
/** 실패 때 글 칸 최대 폭(px). upstream `.failed`의 480을 로고 자리 밖에서 지킨다. */
const MAX_TEXT_WIDTH = 480
/** 실패 때 선이 멈추는 점(선 순서, 0부터): 가운데 점. 선은 길의 절반(`pathLength` 50)까지 그린다. */
const STOPPED_DOT = 2
/** 1px 타일 테두리를 격자 단위로 옮긴 굵기. */
const TILE_BORDER = MARK_GRID / MARK_SIZE

/** 오버레이 클래스. */
const OVERLAY = 'moran-boot'
/** 높인 선택자 머리: upstream CSS 모듈(`.boot`, `body[data-ds-dark-theme] .boot`)보다 늦게 실려도 이긴다. */
const BOOT = 'html body [data-dsh-boot]'
const DARK_BOOT = 'html body[data-ds-dark-theme] [data-dsh-boot]'
/** 스피너가 빠진 카드: 실패 목록을 그린 부팅 화면. */
const FAILED = `${BOOT}:not(:has([data-dsh-boot-spinner]))`
const DARK_FAILED = `${DARK_BOOT}:not(:has([data-dsh-boot-spinner]))`
/** 실패 목록(카드의 둘째 칸, 첫 칸은 글자 로고). */
const REPORT = (failed: string): string => `${failed} > div > div:last-child`

/**
 * 선이 가운데 점에서 멈춘 실패 로고. 그린 선·점은 회색, 멈춘 점만 `--err` 고리, 남은 두 점은 없다.
 * `background-image`로 쓰므로 색을 값으로 넣는다.
 * @param palette - 밝음 또는 어두움 색.
 * @returns `url("data:…")` 값.
 */
function stoppedMarkUrl(palette: BootPalette): string {
  const half = TILE_BORDER / 2
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${String(MARK_GRID)} ${String(MARK_GRID)}">`
    + `<rect x="${String(half)}" y="${String(half)}" width="${String(MARK_GRID - TILE_BORDER)}" height="${String(MARK_GRID - TILE_BORDER)}"`
    + ` rx="${String(MARK_TILE_RADIUS - half)}" fill="${palette.logoTile}" stroke="${palette.tileBorder}" stroke-width="${String(TILE_BORDER)}"/>`
    + `<path d="${MARK_STROKE}" pathLength="100" stroke-dasharray="50 100" fill="none" stroke="${palette.fg3}"`
    + ' stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>'
    + DRAWN_DOTS.slice(0, STOPPED_DOT + 1).map(([cx, cy, r], index) => `<circle cx="${String(cx)}" cy="${String(cy)}" r="${String(r)}"`
      + ` fill="${palette.logoTile}" stroke="${index === STOPPED_DOT ? palette.err : palette.fg3}" stroke-width="1.5"/>`).join('')
    + '</svg>'
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`
}

/** 한 판(밝음·어두움)의 색 변수. upstream 부팅 카드의 `--dsh-boot-*` 변수에 정본 색을 넣는다. */
function paletteRules(boot: string, failed: string, overlay: string, palette: BootPalette): string {
  return `${boot}{color-scheme:${palette === DARK ? 'dark' : 'light'};--dsh-boot-bg:${palette.bg};--dsh-boot-label-primary:${palette.fg};`
    + `--dsh-boot-label-secondary:${palette.fg2};--dsh-boot-label-tertiary:${palette.fg3}}`
    + `${overlay}{--moran-logo-tile:${palette.logoTile};--moran-logo-line:${palette.logoLine}}`
    + `${overlay} .moran-mark-face{stroke:${palette.tileBorder}}`
    + `${REPORT(failed)}{background-image:${stoppedMarkUrl(palette)}}`
    + `${boot} [data-dsh-boot-reload]:hover{background:${palette.sel}}`
    + `${boot} [data-dsh-boot-reload]:focus-visible{outline:2px solid ${palette.accent};outline-offset:2px}`
}

/** 부팅 화면 style 줄 본문. */
export const BOOT_MARK_CSS = [
  MARK_DRAWING_CSS,
  `.${OVERLAY}{position:fixed;inset:0;z-index:1;display:none;place-items:center;pointer-events:none}`,
  `body:has(#root:empty) .${OVERLAY},body:has([data-dsh-boot-spinner]) .${OVERLAY}{display:grid}`,
  `.${OVERLAY} svg{display:block;width:${String(MARK_SIZE)}px;height:${String(MARK_SIZE)}px;overflow:visible}`,
  `.${OVERLAY} .moran-mark-face{stroke-width:1;vector-effect:non-scaling-stroke}`,
  `${BOOT} > div > div:first-child,${BOOT} [data-dsh-boot-spinner]{display:none}`,
  `${BOOT} [data-dsh-boot-spinner] + div{position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%);white-space:nowrap}`,
  `${REPORT(FAILED)}{box-sizing:border-box;min-height:${String(MARK_SIZE)}px;padding-left:${String(MARK_SIZE + FAIL_GAP)}px;padding-right:12px;`
  + 'justify-content:safe center;align-items:flex-start;gap:4px;word-break:keep-all;'
  + `max-width:min(${String(MAX_TEXT_WIDTH + MARK_SIZE + FAIL_GAP)}px,calc(100vw - 48px));max-height:calc(100vh - 48px);overflow:auto;background:left top/${String(MARK_SIZE)}px ${String(MARK_SIZE)}px no-repeat}`,
  `${REPORT(FAILED)} > div:first-child{position:sticky;top:0;align-self:stretch;background:var(--dsh-boot-bg);`
  + 'padding-bottom:6px;font-weight:400;font-size:14px;line-height:20px}',
  `${REPORT(FAILED)} > div{overflow-wrap:anywhere}`,
  `${BOOT} [data-dsh-boot-reload]{flex:none;margin-top:8px;height:28px;padding:0 12px;border:0;border-radius:8px;background:none;`
  + 'font:inherit;font-size:13px;color:var(--dsh-boot-label-primary);'
  + 'box-shadow:inset 0 0 0 1px var(--dsh-boot-label-tertiary);cursor:pointer}',
  paletteRules(BOOT, FAILED, `.${OVERLAY}`, LIGHT),
  paletteRules(DARK_BOOT, DARK_FAILED, `body[data-ds-dark-theme] .${OVERLAY}`, DARK),
].join('')

/**
 * 부팅 문구를 고르는 script 줄 본문. 다리의 답이 오기 전에는 한국어로 둔다. 데스크톱은 줄을 부팅 카드가 그려진 뒤에
 * 받으므로, 이미 그려진 진행 글도 고른 문구로 바꾼다.
 */
export const BOOT_COPY_SCRIPT = `(() => {
  const copy = ${JSON.stringify(BOOT_COPY)}
  const use = (preference) => {
    const chosen = typeof preference !== 'string' || /^ko(-|$)/i.test(preference) ? copy.ko : copy.en
    globalThis.__DSH_BOOT_COPY__ = chosen
    const hint = globalThis.document?.querySelector('[data-dsh-boot-spinner] + div')
    if (hint) hint.textContent = chosen.loading
  }
  use(null)
  globalThis.__DSH_LOCALE__?.read().then(value => { use(value?.preference) }, () => {})
})()`

/** 부팅 화면 주입 줄: style, 오버레이 html, 문구 script. */
export const BOOT_MARK_INJECTIONS: readonly IndexInjection[] = [
  { kind: 'style', text: BOOT_MARK_CSS },
  { kind: 'html', placement: 'body', html: `<div class="${OVERLAY}" aria-hidden="true">${markDrawingSvg('moran-boot-mark')}</div>` },
  { kind: 'script', placement: 'body', text: BOOT_COPY_SCRIPT },
]
