/**
 * 배포 · 받기 창의 선 아이콘. 허브 `icons.tsx`와 같은 꼴(16 격자, 1.3 선, 둥근 끝, currentColor)로 시안의
 * `link` · `copy` · `lock` · `checkC` · `minusC` · `eye` 아이콘(24 격자)을 옮겼다.
 */

import type { ReactNode } from 'react'
import { LineGlyph } from '../icons.tsx'

const PATHS = {
  check: <path d="m3.3 8.3 3 3 6.4-6.6" />,
  link: <>
    <path d="M6.7 9.3a2.7 2.7 0 0 0 3.8 0l2-2a2.7 2.7 0 0 0-3.8-3.8l-.9.9" />
    <path d="M9.3 6.7a2.7 2.7 0 0 0-3.8 0l-2 2a2.7 2.7 0 0 0 3.8 3.8l.9-.9" />
  </>,
  copy: <>
    <rect x="5.3" y="5.3" width="8" height="8" rx="1.5" />
    <path d="M10.7 5.3V3.7c0-.6-.5-1-1-1H3.7c-.6 0-1 .4-1 1v6c0 .5.4 1 1 1h1.6" />
  </>,
  lock: <>
    <rect x="3.3" y="7" width="9.4" height="6.7" rx="1.4" />
    <path d="M5.3 7V5a2.7 2.7 0 0 1 5.4 0v2" />
  </>,
  checkC: <>
    <circle cx="8" cy="8" r="5.7" />
    <path d="m5.7 8.2 1.6 1.6 3-3.3" />
  </>,
  minusC: <>
    <circle cx="8" cy="8" r="5.7" />
    <path d="M5.3 8h5.4" />
  </>,
  eye: <>
    <path d="M1.7 8S4 3.7 8 3.7 14.3 8 14.3 8 12 12.3 8 12.3 1.7 8 1.7 8z" />
    <circle cx="8" cy="8" r="2" />
  </>,
} satisfies Record<string, ReactNode>

/** 아이콘 이름. */
export type ClassIconName = keyof typeof PATHS

/**
 * 아이콘 하나를 그린다.
 * @param props - 이름과 한 변의 픽셀 크기.
 * @returns 꾸밈용 SVG.
 */
export function ClassIcon({ name, size = 16 }: { readonly name: ClassIconName; readonly size?: number }): ReactNode {
  return <LineGlyph size={size}>{PATHS[name]}</LineGlyph>
}
