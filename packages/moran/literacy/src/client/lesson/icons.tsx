/**
 * 수업 대화 화면의 선 아이콘. 허브 `icons.tsx`와 같은 꼴(16 격자, 1.3 선, 둥근 끝, currentColor)로
 * 시안의 `target` · `check` · `checkC` · `chevR` · `eye` · `pencil` · `sparkle` · `split` · `clip` · `xC` · `circle` · `list` · `clock`을 옮겼다.
 */

import type { ReactNode } from 'react'
import { LineGlyph } from '../icons.tsx'

const PATHS = {
  cap: <><path d="M1.7 6.3 8 3.3l6.3 3L8 9.3z" /><path d="M4.3 7.7v2.9c0 .9 1.7 2 3.7 2s3.7-1.1 3.7-2V7.7" /><path d="M14.3 6.3v3.7" /></>,
  target: <><circle cx="8" cy="8" r="5.7" /><circle cx="8" cy="8" r="3" /><circle cx="8" cy="8" r=".6" /></>,
  check: <path d="m3.5 8.3 2.8 2.7 6.2-6.3" />,
  checkC: <><circle cx="8" cy="8" r="5.7" /><path d="m5.6 8.1 1.7 1.7 3.2-3.4" /></>,
  xC: <><circle cx="8" cy="8" r="5.7" /><path d="m6 6 4 4M10 6l-4 4" /></>,
  circle: <circle cx="8" cy="8" r="5.7" />,
  chevR: <path d="m6.3 4 4 4-4 4" />,
  eye: <><path d="M1.7 8S4 3.7 8 3.7 14.3 8 14.3 8 12 12.3 8 12.3 1.7 8 1.7 8z" /><circle cx="8" cy="8" r="1.8" /></>,
  pencil: <path d="M10.3 2.9a1.4 1.4 0 0 1 2 2L5.7 11.5l-2.7.7.7-2.7z" />,
  sparkle: <path d="M8 2.3c.4 2.6 1.1 3.3 3.7 3.7-2.6.4-3.3 1.1-3.7 3.7-.4-2.6-1.1-3.3-3.7-3.7 2.6-.4 3.3-1.1 3.7-3.7zM12 10c.2 1.2.6 1.6 1.8 1.8-1.2.2-1.6.6-1.8 1.8-.2-1.2-.6-1.6-1.8-1.8 1.2-.2 1.6-.6 1.8-1.8z" />,
  split: <path d="M8 2.7v10.6M2.7 4.3h3.6v7.4H2.7zM9.7 4.3h3.6v7.4H9.7z" />,
  clip: <path d="m12.6 7.6-4.7 4.7a2.7 2.7 0 0 1-3.8-3.8l5-5a1.8 1.8 0 0 1 2.5 2.5l-5 5a.9.9 0 0 1-1.2-1.2l4.6-4.6" />,
  file: <><path d="M9.3 2H4.7c-.5 0-1 .5-1 1v10c0 .5.5 1 1 1h6.6c.5 0 1-.5 1-1V5z" /><path d="M9.3 2v3h3" /></>,
  list: <path d="M6 4.3h7.3M6 8h7.3M6 11.7h7.3M2.8 4.3h.1M2.8 8h.1M2.8 11.7h.1" />,
  clock: <><circle cx="8" cy="8" r="5.7" /><path d="M8 5v3l2 1.3" /></>,
  globe: <><circle cx="8" cy="8" r="5.7" /><path d="M2.3 8h11.4M8 2.3c1.6 1.6 2.3 3.6 2.3 5.7S9.6 12.1 8 13.7C6.4 12.1 5.7 10 5.7 8S6.4 3.9 8 2.3z" /></>,
  terminal: <path d="m3.3 5 2.7 3-2.7 3M7.7 11h5" />,
  tool: <path d="M9.9 2.7a3 3 0 0 0-3.6 3.9L2.7 10.2a1.3 1.3 0 0 0 1.9 1.9l3.6-3.6a3 3 0 0 0 3.9-3.6L10.4 6.6 9 6.4l-.2-1.4z" />,
} satisfies Record<string, ReactNode>

/** 아이콘 이름. */
export type LessonIconName = keyof typeof PATHS

/**
 * 아이콘 하나를 그린다.
 * @param props - 이름과 한 변의 픽셀 크기.
 * @returns 꾸밈용 SVG.
 */
export function LessonIcon({ name, size = 16 }: { readonly name: LessonIconName; readonly size?: number }): ReactNode {
  return <LineGlyph size={size}>{PATHS[name]}</LineGlyph>
}
