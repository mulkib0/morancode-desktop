/** 점 그림 계산, 카탈로그 저장소(다시 읽기), 줄 목록(단계·다른 프로바이더·선택). */
import type { ModelCatalog } from '@deepseek-ai/dsh-api-session-controller/types'
import { describe, expect, it, vi } from 'vitest'
import { PickerCatalog, type CatalogReadResult } from '../src/client/catalog.ts'
import { ballDots, bokehField, canLed, ledMatrix, sphereDots, sphereSpec } from '../src/client/dots.ts'
import { buildView, MORAN_PROVIDER, projectedSelection } from '../src/client/rows.ts'

const ALIASES = ['ultrafast', 'fast', 'basic', 'deep', 'superdeep'] as const
const NAMES: Record<string, string> = { ultrafast: 'Ultrafast', fast: 'Fast', basic: 'Basic', deep: 'Deep', superdeep: 'SuperDeep' }

function catalogOf(ids: readonly string[], extra: ModelCatalog['groups'] = [], def = 'basic'): ModelCatalog {
  return {
    default: { provider: MORAN_PROVIDER, model: def },
    routableProviders: [MORAN_PROVIDER],
    groups: [{ id: MORAN_PROVIDER, name: 'MoRan', models: ids.map(id => ({ id, name: NAMES[id] ?? id })) }, ...extra],
    failures: [],
  }
}

describe('dots', () => {
  it('점 글자는 글자마다 5칸 + 사이 1칸, 높이 7', () => {
    expect(ledMatrix('BASIC').width).toBe(5 * 6 - 1)
    expect(ledMatrix('SuperDeep').width).toBe(9 * 6 - 1)
    expect(ledMatrix('A').height).toBe(7)
  })

  it('알파벳·숫자는 모두 그릴 수 있고 한글은 건너뛴다', () => {
    for (const ch of 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789') expect(canLed(ch)).toBe(true)
    expect(canLed('기본')).toBe(false)
    expect(ledMatrix('기본 Deep').width).toBe(4 * 6 - 1)
  })

  it('작은 공은 시안처럼 지름 12에 4×4 격자 안의 점들이다', () => {
    const dots = ballDots(12, 4)
    expect(dots.length).toBeGreaterThan(8)
    for (const dot of dots) {
      expect(dot.cx).toBeGreaterThan(0)
      expect(dot.cx).toBeLessThan(12)
      expect(dot.r).toBeLessThanOrEqual(3 * 0.55)
    }
    // 빛이 왼쪽 위에서 들어 그쪽 점이 오른쪽 아래보다 작다.
    const topLeft = dots.find(d => d.cx === 4.5 && d.cy === 1.5)!
    const bottomRight = dots.find(d => d.cx === 7.5 && d.cy === 10.5)!
    expect(topLeft.r).toBeLessThan(bottomRight.r)
  })

  it('머리 구는 단계가 깊을수록 크고, 고른 직후에는 물결로 점 크기가 바뀐다', () => {
    expect(sphereSpec(4).radius).toBeGreaterThan(sphereSpec(1).radius)
    const still = sphereDots(244, 46, sphereSpec(2))
    const wave = sphereDots(244, 46, sphereSpec(2), 100)
    expect(still.length).toBeGreaterThan(20)
    expect(wave.map(d => d.r)).not.toEqual(still.map(d => d.r))
  })

  it('빛망울은 같은 씨앗이면 같은 배치이고 색 번호는 고른 단계 안이다', () => {
    expect(bokehField('41basic', 2, 10)).toEqual(bokehField('41basic', 2, 10))
    for (const b of bokehField('41deep', 3, 13)) expect(b.color).toBeLessThan(3)
  })
})

describe('PickerCatalog', () => {
  it('읽기는 한 번에 하나만 돌고 받은 뒤에는 다시 읽지 않는다', async () => {
    const read = vi.fn(async (): Promise<CatalogReadResult> => ({ ok: true, value: catalogOf(ALIASES) }))
    const catalog = new PickerCatalog(read)
    await Promise.all([catalog.load(), catalog.load()])
    await catalog.load()
    expect(read).toHaveBeenCalledTimes(1)
    expect(catalog.getSnapshot().status).toBe('ready')
  })

  it('refresh는 새 값이 올 때까지 옛 값을 두고, 새 기본 모델을 알린다', async () => {
    let def = 'ultrafast'
    const catalog = new PickerCatalog(async () => ({ ok: true, value: catalogOf(ALIASES, [], def) }))
    await catalog.load()
    const seen: string[] = []
    catalog.subscribe(() => { seen.push(`${catalog.getSnapshot().status}:${catalog.getSnapshot().value?.default.model}`) })
    def = 'basic'
    await catalog.refresh()
    expect(seen).toEqual(['idle:ultrafast', 'loading:ultrafast', 'ready:basic'])
  })

  it('실패는 상태에 남기고 거절하지 않는다. 옛 응답은 새 세대를 덮지 않는다', async () => {
    const resolvers: ((r: CatalogReadResult) => void)[] = []
    const catalog = new PickerCatalog(() => new Promise((resolve) => { resolvers.push(resolve) }))
    const first = catalog.load()
    const second = catalog.reset()
    resolvers[1]!({ ok: false, error: { code: 'llm/failed', message: 'offline' } })
    await second
    resolvers[0]!({ ok: true, value: catalogOf(ALIASES) })
    await first
    expect(catalog.getSnapshot()).toEqual({ value: null, status: 'error', error: 'llm/failed: offline' })
  })
})

describe('buildView', () => {
  it('MoRan 모델 넷이면 단계 1·2·3·4, 다섯이면 1·2·3·3·4', () => {
    expect(buildView(catalogOf(['ultrafast', 'basic', 'deep', 'superdeep']), null).tiered.map(r => r.mark?.tier)).toEqual([1, 2, 3, 4])
    expect(buildView(catalogOf(ALIASES), null).tiered.map(r => r.mark?.tier)).toEqual([1, 2, 3, 3, 4])
  })

  it('카탈로그 순서를 그대로 쓰고 이름을 합성어로 나눈다', () => {
    const view = buildView(catalogOf(ALIASES), null)
    expect(view.tiered.map(r => r.model.id)).toEqual([...ALIASES])
    expect(view.tiered.map(r => r.parts)).toEqual([['Ultra', 'fast'], ['Fast', ''], ['Basic', ''], ['Deep', ''], ['Super', 'Deep']])
  })

  it('다른 프로바이더는 MoRan 뒤에 단계 없는 줄로 놓는다', () => {
    const view = buildView(catalogOf(['basic'], [{ id: 'other', name: 'Other', models: [{ id: 'x1', name: 'UltraX' }] }]), { provider: 'other', model: 'x1' })
    expect(view.rows.map(r => r.key)).toEqual([JSON.stringify(['moran', 'basic']), JSON.stringify(['other', 'x1'])])
    expect(view.others[0]!.rows[0]!.mark).toBeUndefined()
    expect(view.others[0]!.rows[0]!.parts).toEqual(['UltraX', ''])
    expect(view.selected?.model.id).toBe('x1')
  })

  it('MoRan 그룹이 없으면 첫 그룹에 단계를 붙인다', () => {
    const view = buildView({ ...catalogOf([]), groups: [{ id: 'p', name: 'P', models: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }] }] }, null)
    expect(view.tiered.map(r => r.mark?.tier)).toEqual([1, 4])
  })

  it('빈 카탈로그와 실패를 그대로 넘긴다', () => {
    const failed: ModelCatalog = { ...catalogOf([]), groups: [], failures: [{ id: 'moran', name: 'MoRan', message: 'MoRan 로그인이 만료됐어요.' }] }
    const view = buildView(failed, { provider: 'moran', model: 'basic' })
    expect(view.rows).toEqual([])
    expect(view.selected).toBeUndefined()
    expect(view.failures).toHaveLength(1)
    expect(buildView(null, null).rows).toEqual([])
  })

  it('추론 강도 기본값을 고를 값에 싣는다', () => {
    const view = buildView({ ...catalogOf([]), groups: [{ id: 'moran', name: 'MoRan', models: [{ id: 'deep', name: 'Deep', reasoning: { efforts: [{ id: 'high', name: 'High' }], defaultEffort: 'high' } }] }] }, null)
    expect(view.rows[0]!.selection).toEqual({ provider: 'moran', model: 'deep', reasoningEffort: 'high' })
  })
})

describe('projectedSelection', () => {
  it('투영이 없으면 undefined, 기록이 없으면 null, 있으면 선택', () => {
    expect(projectedSelection(undefined)).toBeUndefined()
    expect(projectedSelection({ lastUsed: null, next: null })).toBeNull()
    expect(projectedSelection({ lastUsed: null, next: { provider: 'moran', model: 'deep' } })).toEqual({ provider: 'moran', model: 'deep' })
    expect(projectedSelection({ next: { provider: 'moran', model: 'deep', reasoningEffort: 'high' } })).toEqual({ provider: 'moran', model: 'deep', reasoningEffort: 'high' })
    expect(projectedSelection({ next: { provider: 1 } })).toBeNull()
    expect(projectedSelection('x')).toBeNull()
  })
})
