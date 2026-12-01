/**
 * Line icons of the 10번 layout (dsh-rebrand-rail-layouts/template.html
 * `#i-*` symbols): 16-unit grid, 1.3 stroke, round caps, drawn in currentColor.
 * `more` and `user` are not in the template; they follow the same grid and stroke.
 */
import type { ReactNode } from 'react'

/** Icon paths keyed by the template's symbol names. */
const PATHS = {
  plus: <path d="M8 3.5v9M3.5 8h9" />,
  folder: <path d="M2 4.5a1 1 0 0 1 1-1h3.2l1.3 1.5H13a1 1 0 0 1 1 1V12a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z" />,
  gear: <>
    <circle cx="8" cy="8" r="2.2" />
    <path d="M6.8 1.8h2.4l.4 1.8 1.3.6 1.6-1 1.7 1.7-1 1.6.6 1.3 1.8.4v2.4l-1.8.4-.6 1.3 1 1.6-1.7 1.7-1.6-1-1.3.6-.4 1.8H6.8l-.4-1.8-1.3-.6-1.6 1-1.7-1.7 1-1.6-.6-1.3-1.8-.4V6.8l1.8-.4.6-1.3-1-1.6 1.7-1.7 1.6 1 1.3-.6z" />
  </>,
  x: <path d="M4 4l8 8M12 4l-8 8" />,
  // Spans the grid like folder and gear; the 2.5-unit gutters keep the four cells from merging at 18px.
  more: <>
    <rect x="2" y="2" width="4.5" height="4.5" rx="1.1" />
    <rect x="9.5" y="2" width="4.5" height="4.5" rx="1.1" />
    <rect x="2" y="9.5" width="4.5" height="4.5" rx="1.1" />
    <path d="M11.75 9.5v4.5M9.5 11.75h4.5" />
  </>,
  user: <>
    <circle cx="8" cy="5.7" r="2.4" />
    <path d="M3.3 13.2a4.7 4.7 0 0 1 9.4 0" />
  </>,
  panel: <>
    <rect x="2" y="2.5" width="12" height="11" rx="2.5" />
    <path d="M6 2.5v11" />
  </>,
} satisfies Record<string, ReactNode>

/** Name of one layout icon. */
export type ShellIconName = keyof typeof PATHS

/**
 * Draw one layout icon.
 * @param props - icon name and square edge in pixels.
 * @returns a decorative SVG.
 */
export function ShellIcon({ name, size }: { name: ShellIconName; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth={1.3}
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">
      {PATHS[name]}
    </svg>
  )
}
