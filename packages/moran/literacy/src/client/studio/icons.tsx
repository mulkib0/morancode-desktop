/**
 * 수업 편집 판 · 만들기 창 · 대화 머리 칩의 선 아이콘. 허브 아이콘(`../icons.tsx`)과 같은 꼴(16 격자, 1.3 선, 둥근 끝, currentColor)로
 * 시안의 `book` · `list` · `shield` · `chart` · `grip` · `target` · `pencil` · `globe` · `terminal` 등을 옮겼다.
 */
import type { ReactNode } from 'react'
import { LineGlyph } from '../icons.tsx'

/** 아이콘 경로. */
const PATHS = {
  cap: <>
    <path d="M1.7 6.3 8 3.3l6.3 3L8 9.3z" />
    <path d="M4.3 7.7v2.9c0 .9 1.7 2 3.7 2s3.7-1.1 3.7-2V7.7M14.3 6.3v3.7" />
  </>,
  book: <path d="M2.7 3.3c1.8-.6 3.6-.4 5.3.7v9c-1.7-1.1-3.5-1.3-5.3-.7zM13.3 3.3c-1.8-.6-3.6-.4-5.3.7v9c1.7-1.1 3.5-1.3 5.3-.7z" />,
  list: <path d="M6 4.3h7.3M6 8h7.3M6 11.7h7.3M2.7 4.3h.6M2.7 8h.6M2.7 11.7h.6" />,
  shield: <path d="M8 1.9 3 3.9v3.8c0 3 2.1 5.3 5 6.4 2.9-1.1 5-3.4 5-6.4V3.9z" />,
  chart: <path d="M2.7 13.3h10.6M4.3 13.3V8.7M8 13.3V4.7M11.7 13.3V7" />,
  folder: <path d="M2 4.3c0-.5.4-1 1-1h3l1.3 1.4H13c.6 0 1 .4 1 1v6.6c0 .6-.4 1-1 1H3c-.6 0-1-.4-1-1z" />,
  grip: <>
    <circle cx="6" cy="4" r=".6" /><circle cx="10" cy="4" r=".6" />
    <circle cx="6" cy="8" r=".6" /><circle cx="10" cy="8" r=".6" />
    <circle cx="6" cy="12" r=".6" /><circle cx="10" cy="12" r=".6" />
  </>,
  plus: <path d="M8 3.5v9M3.5 8h9" />,
  target: <>
    <circle cx="8" cy="8" r="5.7" /><circle cx="8" cy="8" r="3" /><circle cx="8" cy="8" r=".6" />
  </>,
  file: <path d="M4 1.9h5l3 3v8.2c0 .6-.4 1-1 1H4c-.6 0-1-.4-1-1V2.9c0-.6.4-1 1-1zM9 1.9v3h3" />,
  pencil: <path d="m10.3 2.7 3 3-7.6 7.6-3.4.4.4-3.4zM9 4l3 3" />,
  eye: <>
    <path d="M1.7 8S4 3.7 8 3.7 14.3 8 14.3 8 12 12.3 8 12.3 1.7 8 1.7 8z" /><circle cx="8" cy="8" r="2" />
  </>,
  globe: <>
    <circle cx="8" cy="8" r="6" /><path d="M2 8h12M8 2c1.7 1.7 2.5 3.7 2.5 6S9.7 12.3 8 14C6.3 12.3 5.5 10.3 5.5 8S6.3 3.7 8 2z" />
  </>,
  terminal: <path d="M2.7 3.3h10.6c.4 0 .7.3.7.7v8c0 .4-.3.7-.7.7H2.7c-.4 0-.7-.3-.7-.7V4c0-.4.3-.7.7-.7zM4.7 6.3 6.7 8l-2 1.7M8.3 10h3" />,
  alert: <>
    <circle cx="8" cy="8" r="6" /><path d="M8 4.8v3.7M8 10.9v.1" />
  </>,
  hand: <path d="M5.7 8.3V4a1 1 0 0 1 2 0v3.3M7.7 7V3a1 1 0 0 1 2 0v4M9.7 7V4a1 1 0 0 1 2 0v5a4 4 0 0 1-4 4h-.3a4 4 0 0 1-3.4-1.8L2.7 9.5a1 1 0 0 1 1.6-1.2L5.7 10" />,
  clock: <>
    <circle cx="8" cy="8" r="6" /><path d="M8 4.7V8l2.3 1.4" />
  </>,
  question: <>
    <circle cx="8" cy="8" r="6" /><path d="M6.3 6.3a1.8 1.8 0 0 1 3.4.7c0 1.3-1.7 1.4-1.7 2.6M8 11.3v.1" />
  </>,
  puzzle: <path d="M6.3 2.7a1.3 1.3 0 0 1 2.7 0v.6h3c.4 0 .7.3.7.7v3h-.6a1.3 1.3 0 0 0 0 2.7h.6v3c0 .4-.3.6-.7.6h-3v-.6a1.3 1.3 0 0 0-2.7 0v.6h-3c-.4 0-.6-.2-.6-.6v-3h.6a1.3 1.3 0 0 0 0-2.7h-.6V4c0-.4.2-.7.6-.7h3z" />,
  check: <path d="m3.3 8.3 3 3 6.4-6.6" />,
  lock: <>
    <rect x="3.3" y="7" width="9.4" height="6.7" rx="1.3" /><path d="M5.3 7V5.3a2.7 2.7 0 0 1 5.4 0V7" />
  </>,
  close: <path d="m4.3 4.3 7.4 7.4M11.7 4.3l-7.4 7.4" />,
  // 시험 · 점검 탭과 답 짚기(U3-test-check).
  play: <><circle cx="8" cy="8" r="6" /><path d="M6.7 5.7v4.6L10.3 8z" /></>,
  checkC: <><circle cx="8" cy="8" r="5.7" /><path d="m5.6 8.1 1.7 1.7 3.2-3.4" /></>,
  flag: <path d="M3.7 13.7V2.7M3.7 3.3h7.6L9.7 6l1.6 2.7H3.7" />,
} satisfies Record<string, ReactNode>

/** 아이콘 이름. */
export type StudioIconName = keyof typeof PATHS

/**
 * 아이콘 하나를 그린다.
 * @param props - 이름과 한 변의 픽셀 크기.
 * @returns 꾸밈용 SVG.
 */
export function StudioIcon({ name, size = 16 }: { readonly name: StudioIconName; readonly size?: number }): ReactNode {
  return <LineGlyph size={size}>{PATHS[name]}</LineGlyph>
}
