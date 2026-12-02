/**
 * 실시간 보기의 선 아이콘. 허브 `icons.tsx`와 같은 꼴(16 격자, 1.3 선, 둥근 끝, currentColor)로
 * 시안의 `users` · `hand` · `alertC` · `bulb` · `clock` · `pause` · `check` · `x`와 '다시 켜기'의 `play`를 옮겼다.
 */

import type { ReactNode } from 'react'
import { LineGlyph } from '../icons.tsx'

const PATHS = {
  users: <>
    <circle cx="6" cy="5.7" r="2" />
    <path d="M2.3 12.7c.4-2 1.9-3 3.7-3s3.3 1 3.7 3" />
    <path d="M10.3 3.9a2 2 0 0 1 0 3.6M11.7 9.7c1 .4 1.8 1.3 2 2.9" />
  </>,
  hand: <path d="M5.7 8.3V4a1 1 0 0 1 2 0v3.3M7.7 7V3a1 1 0 0 1 2 0v4M9.7 7V4a1 1 0 0 1 2 0v5a4 4 0 0 1-4 4h-.3a4 4 0 0 1-3.4-1.8L2.7 9.5a1 1 0 0 1 1.6-1.2L5.7 10" />,
  alertC: <><circle cx="8" cy="8" r="5.7" /><path d="M8 5v3.4M8 10.8h.01" /></>,
  bulb: <>
    <path d="M6.3 11.7h3.4M7 13.7h2" />
    <path d="M8 2.3a4 4 0 0 0-2.4 7.2c.3.3.5.7.5 1.1h3.8c0-.4.2-.8.5-1.1A4 4 0 0 0 8 2.3z" />
  </>,
  clock: <><circle cx="8" cy="8" r="5.7" /><path d="M8 5v3l2 1.3" /></>,
  pause: <path d="M6 4.3v7.4M10 4.3v7.4" />,
  play: <path d="M5.3 3.8v8.4l6.7-4.2z" />,
  check: <path d="m3.5 8.3 2.8 2.7 6.2-6.3" />,
  x: <path d="m4.5 4.5 7 7M11.5 4.5l-7 7" />,
} satisfies Record<string, ReactNode>

/** 아이콘 이름. */
export type LiveIconName = keyof typeof PATHS

/**
 * 아이콘 하나를 그린다.
 * @param props - 이름과 한 변의 픽셀 크기.
 * @returns 꾸밈용 SVG.
 */
export function LiveIcon({ name, size = 16 }: { readonly name: LiveIconName; readonly size?: number }): ReactNode {
  return <LineGlyph size={size}>{PATHS[name]}</LineGlyph>
}
