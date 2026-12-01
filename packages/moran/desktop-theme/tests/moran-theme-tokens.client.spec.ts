/**
 * MoRan 테마가 덮는 upstream 토큰 이름이 upstream 스타일에 실제로 있는지 확인한다.
 * 이름이 사라지거나 바뀌면 overrideTokens는 아무 오류 없이 효과만 잃으므로, upstream 태그를
 * 올릴 때 이 검사가 먼저 깨져서 알려 준다.
 */
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { DARK } from '../src/client/palette-dark.ts'
import { LIGHT } from '../src/client/palette.ts'
import { buildOverrides, COLOR_TOKENS, FIXED_TOKENS, MORAN_TOKENS } from '../src/client/tokens.ts'

const STYLES = join(import.meta.dirname, '../../../client/ui-theme/src/styles')

/** upstream 테마 시트가 선언하는 사용자 정의 속성 → 마지막으로 선언한 값(밝은 판이 먼저 나온다). */
function upstreamDeclarations(): Map<string, string[]> {
  const declared = new Map<string, string[]>()
  for (const file of readdirSync(STYLES).filter(name => name.endsWith('.css'))) {
    const css = readFileSync(join(STYLES, file), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '')
    for (const match of css.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
      const [, name = '', value = ''] = match
      declared.set(name, [...declared.get(name) ?? [], value.replace(/\s+/g, ' ').trim()])
    }
  }
  return declared
}

const declared = upstreamDeclarations()
const overrides = buildOverrides(LIGHT, DARK)

/** WCAG 상대 휘도(#rrggbb). */
const luminance = (hex: string): number => {
  const n = Number.parseInt(hex.slice(1), 16)
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => {
    const c = v / 255
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  }) as [number, number, number]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
/** WCAG 대비율. */
const contrast = (a: string, b: string): number => {
  const [x, y] = [luminance(a), luminance(b)]
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05)
}

describe('MoRan 테마 토큰', () => {
  it('덮는 upstream 토큰 이름이 모두 upstream 테마 시트에 있다', () => {
    const upstreamNames = [...Object.keys(COLOR_TOKENS), ...Object.keys(FIXED_TOKENS)]
    expect(upstreamNames.length).toBeGreaterThan(0)
    expect(upstreamNames.filter(name => !declared.has(name))).toEqual([])
  })

  it('MoRan 전용 토큰은 --moran- 이름이고 upstream과 겹치지 않는다', () => {
    for (const name of Object.keys(MORAN_TOKENS)) {
      expect(name.startsWith('--moran-')).toBe(true)
      expect(declared.has(name)).toBe(false)
    }
  })

  it('굵기 합성 토큰은 upstream 값에서 굵기만 500으로 바꾼 것이다', () => {
    const composites = Object.entries(FIXED_TOKENS).filter(([name]) => name.startsWith('--dsw-font-') && name !== '--dsw-font-family-brand')
    expect(composites.length).toBeGreaterThan(0)
    for (const [name, value] of composites) {
      const upstream = declared.get(name) ?? []
      expect(upstream, name).toHaveLength(1)
      expect(upstream[0]?.replace(/\b[6-7]00\b/, '500'), name).toBe(value)
    }
    // 600·700 굵기를 싣는 합성 토큰이 upstream에 새로 생기면 여기서 알린다.
    const heavy = [...declared].filter(([name, values]) => name.startsWith('--dsw-font-')
      && values.some(value => /^(italic )?[6-9]00\b/.test(value) || /^[6-9]00$/.test(value)))
    expect(heavy.map(([name]) => name).filter(name => FIXED_TOKENS[name] === undefined)).toEqual([])
  })

  it('밝은 판과 어두운 판 값이 모든 토큰에 있다', () => {
    const names = Object.keys(overrides)
    expect(names).toHaveLength(Object.keys(COLOR_TOKENS).length + Object.keys(MORAN_TOKENS).length + Object.keys(FIXED_TOKENS).length)
    for (const name of names) {
      expect(overrides[name]?.light, name).toBeTruthy()
      expect(overrides[name]?.dark, name).toBeTruthy()
    }
  })

  it('로즈가 강조 토큰에 들어가고 파란 강조가 남지 않는다', () => {
    expect(overrides['--dsw-alias-link']).toEqual({ light: '#b7465a', dark: '#eb7d94' })
    expect(overrides['--dsw-alias-state-business-primary']).toEqual({ light: '#b7465a', dark: '#eb7d94' })
    expect(overrides['--dsw-specific-sidebar-fill']).toEqual({ light: '#f3f4f6', dark: '#070809' })
    // upstream 밝은 판에서 deepseek·blue 팔레트를 가리키는 alias는 모두 덮는다.
    const blueAliases = [...declared].filter(([name, values]) => name.startsWith('--dsw-alias-')
      && /--dsw-static-(deepseek|blue)-/.test(values[0] ?? '')).map(([name]) => name)
    expect(blueAliases.length).toBeGreaterThan(0)
    expect(blueAliases.filter(name => overrides[name] === undefined)).toEqual([])
  })

  it('어두운 화면은 사용자 확정 값이고 글·로즈·단계 색이 대비 기준을 넘는다', () => {
    // 시안 면 2번 · 로고 0번 · 로즈 6번(2026-12-01). 띄운 판(메뉴·선택기·대화상자)은 본문 판보다 한 단계 밝다.
    expect(overrides['--dsw-alias-bg-base']).toEqual({ light: '#ffffff', dark: '#2a2d32' })
    expect(overrides['--dsw-alias-bg-layer-1']).toEqual({ light: '#ffffff', dark: '#33363c' })
    expect(overrides['--moran-logo-tile']?.dark).toBe('#101010')
    for (const text of [DARK.fg, DARK.fg2, DARK.accent]) {
      expect(contrast(text, DARK.bg), text).toBeGreaterThanOrEqual(4.5)
      expect(contrast(text, DARK.raised), text).toBeGreaterThanOrEqual(4.5)
    }
    for (const tier of [DARK.tier1, DARK.tier2, DARK.tier3, DARK.tier4]) {
      expect(contrast(tier, DARK.raised), tier).toBeGreaterThanOrEqual(3)
    }
    expect(contrast(DARK.bg, DARK.chrome)).toBeGreaterThanOrEqual(1.4)
  })

  it('선택기에서 고른 줄은 어두운 판과 벌어지고 밝은 값은 그대로다', () => {
    // 사용자 결정(2026-12-01): 어두운 화면의 고른 줄 바탕을 한 단계 밝힌다. 밝은 화면은 card-fill-hover와 같은 값.
    expect(overrides['--moran-picked-row']).toEqual({ light: '#f3f4f6', dark: '#40434a' })
    expect(overrides['--moran-picked-row']?.light).toBe(overrides['--dsw-alias-card-fill-hover']?.light)
    expect(contrast(DARK.pickedRow, DARK.raised)).toBeGreaterThanOrEqual(1.15)
    for (const text of [DARK.fg, DARK.fg2]) {
      expect(contrast(text, DARK.pickedRow), text).toBeGreaterThanOrEqual(4.5)
    }
  })

  it('upstream 팔레트 계단(--dsw-static-*)을 값으로 쓰지 않는다', () => {
    expect(JSON.stringify(overrides)).not.toContain('--dsw-static-')
  })
})
