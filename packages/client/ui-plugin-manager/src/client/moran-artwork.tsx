/**
 * MoRanCode line artwork for the official plugins the Plugins page lists. Every glyph follows the MoRan
 * mark: round-capped lines on a 32 grid, joined by hollow dots. Lines take the link ink and dots the
 * page surface, so the theme decides both colours and the artwork follows light and dark without
 * per-theme files.
 */

import type { ReactNode } from 'react'
import css from './PluginManagerPage.module.css'

/** One glyph: the line path and its dots as `[cx, cy, r]` on the 32 grid. */
type Glyph = readonly [path: string, dots: readonly (readonly [number, number, number])[]]

const GLYPHS: Readonly<Record<string, Glyph>> = {
  subagent: ['M16 8 V15 L8 23 M16 15 L24 23', [[16, 8, 2.6], [8, 23, 2.4], [24, 23, 2.4]]],
  'agent-loop': ['M11.5 7.5 C8.8 7.5 8.8 9.3 8.8 11.4 V13.2 C8.8 14.8 7.9 15.8 6.2 16 C7.9 16.2 8.8 17.2 8.8 18.8 V20.6 C8.8 22.7 8.8 24.5 11.5 24.5 M20.5 7.5 C23.2 7.5 23.2 9.3 23.2 11.4 V13.2 C23.2 14.8 24.1 15.8 25.8 16 C24.1 16.2 23.2 17.2 23.2 18.8 V20.6 C23.2 22.7 23.2 24.5 20.5 24.5', [[12.6, 16, 1.5], [16, 16, 1.5], [19.4, 16, 1.5]]],
  shell: ['M7.5 9.5 L14 16 L7.5 22.5 M17 23 H24', [[24.5, 23, 2.2]]],
  'web-search': ['M16 6 A10 10 0 1 1 16 26 A10 10 0 1 1 16 6 Z M6 16 H26 M16 6 C12.4 9.5 12.4 22.5 16 26 M16 6 C19.6 9.5 19.6 22.5 16 26', [[26, 16, 1.9]]],
  voice: ['M4.8 16 H8.6 L11.6 8.8 L16 23.2 L20 11 L23 16 H27.2', [[4.8, 16, 2], [27.2, 16, 2]]],
  index: ['M10 10 H22 M10 10 V22 M22 17.5 V26.5 M17.5 22 H26.5', [[10, 10, 2.6], [22, 10, 2.6], [10, 22, 2.6]]],
  review: ['M16 5.5 L25 9 V15.5 C25 20.5 21.2 24.6 16 26.5 C10.8 24.6 7 20.5 7 15.5 V9 Z M11.6 15.6 L14.9 18.9 L20.2 13.4', [[20.4, 13.2, 1.9]]],
  forge: ['M10 8 V24 M22 24 V14.6 C22 11.9 20.4 10.5 17.8 10.5 H15 M17.4 8 L14.9 10.5 L17.4 13', [[10, 8, 2.4], [10, 24, 2.4], [22, 24, 2.4]]],
  worktree: ['M10 8 V24 M22 9 V12.5 C22 17.5 10 16 10 21', [[10, 8, 2.4], [10, 24, 2.4], [22, 9, 2.4]]],
  terminal: ['M7 7.5 H25 Q26.8 7.5 26.8 9.3 V22.7 Q26.8 24.5 25 24.5 H7 Q5.2 24.5 5.2 22.7 V9.3 Q5.2 7.5 7 7.5 Z M10 12.6 L13.6 16 L10 19.4 M16.4 19.4 H21', [[21.2, 19.4, 1.5]]],
  search: ['M19.4 19.4 L25 25 M21 14 A7 7 0 1 1 7 14 A7 7 0 1 1 21 14 Z', [[25, 25, 2.2]]],
  naming: ['M8 10 H22 M8 16 H24 M8 22 H17', [[24, 10, 2.2]]],
  translate: ['M6.5 23 L10.5 10 L14.5 23 M8 19 H13 M18.5 16 H26.5 M23.5 13 L26.5 16 L23.5 19', [[18.5, 16, 1.9]]],
  cua: ['M9 6.5 V22.5 L13.2 18.6 L16.2 25 L19 23.8 L16.1 17.6 H22 Z', [[24.5, 8, 1.8]]],
  ralph: ['M24.5 16 A8.5 8.5 0 1 1 16 7.5 M13.3 4.8 L16 7.5 L13.3 10.2', [[24.5, 16, 2.2]]],
  liveshare: ['M9 16 L23 9 M9 16 L23 23', [[9, 16, 2.6], [23, 9, 2.4], [23, 23, 2.4]]],
  recs: ['M15 6 C15.6 12 17 14.4 23 15 C17 15.6 15.6 18 15 24 C14.4 18 13 15.6 7 15 C13 14.4 14.4 12 15 6 Z', [[23.5, 7.5, 1.8]]],
  devtools: ['M11 10 L5.5 16 L11 22 M21 10 L26.5 16 L21 22 M18 8 L14 24', []],
  import: ['M6 18 V24.5 H26 V18 M16 6 V18 M11 13 L16 18 L21 13', [[16, 6, 1.8]]],
  badge: ['M11.8 17.8 L10 26 L16 23.2 L22 26 L20.2 17.8 M21.5 12.5 A5.5 5.5 0 1 1 10.5 12.5 A5.5 5.5 0 1 1 21.5 12.5 Z', [[16, 12.5, 1.6]]],
  literacy: ['M4 12.5 L16 6.5 L28 12.5 L16 18.5 Z M9.5 15.5 V21 C9.5 23.2 12.4 25 16 25 C19.6 25 22.5 23.2 22.5 21 V15.5 M28 12.5 V20', [[28, 21.6, 2]]],
}

/** Official settings entries and official bundles, by registration id or npm package name, to their glyph. */
const GLYPH_FOR: Readonly<Record<string, string>> = {
  'subagent': 'subagent',
  'agent-loop': 'agent-loop',
  'shell': 'shell',
  'web-search': 'web-search',
  '@deepseek-ai/dsh-experimental-voice-input-bundle': 'voice',
  '@deepseek-ai/dsh-experimental-plugin-market-bundle': 'index',
  '@deepseek-ai/dsh-experimental-auto-review': 'review',
  '@deepseek-ai/dsh-experimental-forge-bundle': 'forge',
  '@deepseek-ai/dsh-experimental-terminal-bundle': 'terminal',
  '@deepseek-ai/dsh-experimental-session-search': 'search',
  '@deepseek-ai/dsh-experimental-session-titles-bundle': 'naming',
  '@deepseek-ai/dsh-experimental-tool-worktree': 'worktree',
  '@deepseek-ai/dsh-experimental-cot-translation-bundle': 'translate',
  '@deepseek-ai/dsh-cua-bundle': 'cua',
  '@deepseek-ai/dsh-experimental-ralph-bundle': 'ralph',
  '@deepseek-ai/dsh-experimental-liveshare': 'liveshare',
  '@deepseek-ai/dsh-personalized-recommendations': 'recs',
  '@deepseek-ai/dsh-experimental-inspector-profile': 'devtools',
  '@deepseek-ai/dsh-deepseek-chat-import': 'import',
  '@deepseek-ai/dsh-experimental-badge-skill-bundle': 'badge',
  '@morancode/literacy': 'literacy',
  '@deepseek-ai/dsh-subagent-codex': 'subagent',
  '@deepseek-ai/dsh-subagent-claude-code': 'subagent',
}

/**
 * The MoRan artwork for an official entry or bundle.
 * @param key - the settings registration id or the bundle's npm package name.
 * @param size - rendered width and height in px.
 * @returns the glyph, or undefined when the key has no MoRan artwork and the caller keeps its own.
 */
export function moranArtwork(key: string, size: number): ReactNode {
  const name = GLYPH_FOR[key]
  const glyph = name === undefined ? undefined : GLYPHS[name]
  if (glyph === undefined) return undefined
  const [path, dots] = glyph
  return (
    <svg className={css.moranArt} width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" focusable="false">
      <path className={css.moranLine} d={path} />
      {dots.length > 0 ? <g className={css.moranDot}>{dots.map(([cx, cy, r]) => <circle key={`${cx}-${cy}`} cx={cx} cy={cy} r={r} />)}</g> : null}
    </svg>
  )
}
