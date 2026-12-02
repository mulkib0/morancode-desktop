/**
 * 레일 칸과 허브의 선 아이콘. `@morancode/desktop-shell`의 `icons.tsx`와 같은 꼴(16 격자, 1.3 선, 둥근 끝, currentColor)로
 * 시안의 `cap` · `users` · `hand` · `bulb` · `share` · `plus` · `arrowUp` · `lock` 아이콘(24 격자)을 옮겼다.
 */
import type { ReactNode } from 'react'

/** 아이콘 경로. */
const PATHS = {
  cap: <>
    <path d="M1.7 6.3 8 3.3l6.3 3L8 9.3z" />
    <path d="M4.3 7.7v2.9c0 .9 1.7 2 3.7 2s3.7-1.1 3.7-2V7.7" />
    <path d="M14.3 6.3v3.7" />
  </>,
  users: <>
    <circle cx="6" cy="5.7" r="2" />
    <path d="M2.3 12.7c.4-2 1.9-3 3.7-3s3.3 1 3.7 3" />
    <path d="M10.3 3.9a2 2 0 0 1 0 3.6M11.7 9.7c1 .4 1.8 1.3 2 2.9" />
  </>,
  hand: <path d="M5.7 8.3V4a1 1 0 0 1 2 0v3.3M7.7 7V3a1 1 0 0 1 2 0v4M9.7 7V4a1 1 0 0 1 2 0v5a4 4 0 0 1-4 4h-.3a4 4 0 0 1-3.4-1.8L2.7 9.5a1 1 0 0 1 1.6-1.2L5.7 10" />,
  bulb: <>
    <path d="M6.3 11.7h3.4M7 13.7h2" />
    <path d="M8 2.3a4 4 0 0 0-2.4 7.2c.3.3.5.7.5 1.1h3.8c0-.4.2-.8.5-1.1A4 4 0 0 0 8 2.3z" />
  </>,
  share: <>
    <path d="M8 10V3M5.3 5.3 8 2.7l2.7 2.6" />
    <path d="M3.3 8.3v4c0 .6.5 1 1 1h7.4c.5 0 1-.4 1-1v-4" />
  </>,
  plus: <path d="M8 3.5v9M3.5 8h9" />,
  arrowUp: <path d="M8 12.7V3.3M4.3 7 8 3.3 11.7 7" />,
  lock: <>
    <rect x="3.7" y="7.3" width="8.6" height="6" rx="1.3" />
    <path d="M5.7 7.3V5.3a2.3 2.3 0 0 1 4.6 0v2" />
  </>,
} satisfies Record<string, ReactNode>

/** 아이콘 이름. */
export type LiteracyIconName = keyof typeof PATHS

/**
 * 아이콘 하나를 그린다.
 * @param props - 이름과 한 변의 픽셀 크기.
 * @returns 꾸밈용 SVG.
 */
export function LiteracyIcon({ name, size = 16 }: { readonly name: LiteracyIconName; readonly size?: number }): ReactNode {
  return <LineGlyph size={size}>{PATHS[name]}</LineGlyph>
}

/**
 * 수업 화면들의 선 아이콘 틀: 16 격자, 1.3 선, 둥근 끝, currentColor. 각 화면의 아이콘 모음이 자기 경로를 넣어 쓴다.
 * @param props - 한 변의 픽셀 크기와 그릴 경로.
 * @returns 꾸밈용 SVG.
 */
export function LineGlyph({ size, children }: { readonly size: number; readonly children: ReactNode }): ReactNode {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.3} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      {children}
    </svg>
  )
}
