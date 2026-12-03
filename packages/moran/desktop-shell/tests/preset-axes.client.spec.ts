/** Mode-map axes counted from a preset's declared composition, and where the map places each preset. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { layoutMap, presetAxes } from '../src/client/preset-axes.ts'

/** The shipped preset declarations; each holds the composition `agentPresets.read` renders, inside the patch rows. */
function shipped(id: string): string {
  return readFileSync(join(import.meta.dirname, `../../../bundle/web-app/presets/${id}.patch.yml`), 'utf8')
}

describe('presetAxes', () => {
  it('counts tool plugins and finds the code executor', () => {
    expect(presetAxes([
      '- id: persona',
      "  name: '@deepseek-ai/dsh-persona'",
      '- id: tool-fs',
      "  name: '@deepseek-ai/dsh-tool-fs'",
      '  config:',
      '    name: not-a-plugin',
      '- id: tool-executor-ptc',
      '  name: "@deepseek-ai/dsh-tool-executor-ptc" # runs code',
      '- id: tool-plugin-manager',
      "  name: '@deepseek-ai/dsh-plugin-manager/tools'",
      "  disabled: !!js \"!ctx.get('pluginManager')\"",
    ].join('\n'))).toEqual({ code: true, tools: 3 })
  })

  it('skips an entry disabled outright and everything under a disabled group', () => {
    expect(presetAxes([
      '- id: tool-executor-ptc',
      "  name: '@deepseek-ai/dsh-tool-executor-ptc'",
      '  disabled: true',
      '- id: delegation',
      '  name: cordis:group',
      '  disabled: true',
      '  config:',
      '    - id: tool-subagent',
      "      name: '@deepseek-ai/dsh-tool-subagent'",
      '- id: tool-web',
      "  name: '@deepseek-ai/dsh-tool-web'",
    ].join('\n'))).toEqual({ code: false, tools: 1 })
  })

  it('reads an empty composition as no tools', () => {
    expect(presetAxes('')).toEqual({ code: false, tools: 0 })
  })

  it('orders the shipped presets as the map shows them: Minimal fewest, Creator most, PTC alone on the code side', () => {
    const [standard, ptc, minimal, cordis] = ['standard', 'ptc', 'minimal', 'cordis'].map(id => presetAxes(shipped(id)))
    expect([standard!.code, ptc!.code, minimal!.code, cordis!.code]).toEqual([false, true, false, false])
    expect(minimal!.tools).toBeLessThan(ptc!.tools)
    expect(ptc!.tools).toBeLessThan(standard!.tools)
    expect(standard!.tools).toBeLessThan(cordis!.tools)
  })
})

describe('layoutMap', () => {
  it('puts code callers on the right half and more tools higher, by rank of the tool count', () => {
    const points = layoutMap([
      { id: 'few', axes: { code: false, tools: 2 } },
      { id: 'many', axes: { code: false, tools: 12 } },
      { id: 'code', axes: { code: true, tools: 11 } },
    ])
    expect(points).toEqual([
      { id: 'few', x: 14, y: 86 },
      { id: 'many', x: 14, y: 14 },
      { id: 'code', x: 60, y: 50 },
    ])
  })

  it('centers a roster whose presets all count the same', () => {
    expect(layoutMap([{ id: 'a', axes: { code: false, tools: 4 } }])).toEqual([{ id: 'a', x: 14, y: 50 }])
  })

  it('alternates presets of the same height sideways, then drops every second one', () => {
    const points = layoutMap([
      { id: 'a', axes: { code: false, tools: 10 } },
      { id: 'b', axes: { code: false, tools: 10 } },
      { id: 'c', axes: { code: false, tools: 10 } },
      { id: 'd', axes: { code: true, tools: 10 } },
    ])
    expect(points.map(point => [point.x, point.y])).toEqual([[14, 50], [30, 50], [14, 57], [60, 50]])
  })
})
