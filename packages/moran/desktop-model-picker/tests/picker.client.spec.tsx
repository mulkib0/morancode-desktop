// @vitest-environment jsdom
/** 41번 선택기 화면 동작: 알약·판, 선택, 다시 읽기, 빈 목록, 키보드, 자식 칸, 프로바이더 묶음·검색, 모델 제공자 추가. */
import type { ReactNode } from 'react'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest'
import type { ModelCatalog, ModelSelection } from '@deepseek-ai/dsh-api-session-controller/types'
import { PickerCatalog, type CatalogReadResult, type Observable } from '../src/client/catalog.ts'
import type { ModelPickerProps, SelectOutcome } from '../src/client/contract.ts'
import { ko, type ModelPickerKey } from '../src/client/locales.ts'
import { ModelPicker } from '../src/client/ModelPicker.tsx'

beforeEach(() => {
  // jsdom has no canvas; the header draws nothing but still mounts.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null)
  window.matchMedia = ((query: string) => ({
    matches: query.includes('reduce'), media: query, addEventListener: () => {}, removeEventListener: () => {},
  })) as never
  // jsdom has no scrollIntoView (same stand-in as ui-model-selection's model-select spec).
  const descriptor = Object.getOwnPropertyDescriptor(Element.prototype, 'scrollIntoView')
  Object.defineProperty(Element.prototype, 'scrollIntoView', { configurable: true, writable: true, value: vi.fn() })
  onTestFinished(() => {
    if (descriptor === undefined) Reflect.deleteProperty(Element.prototype, 'scrollIntoView')
    else Object.defineProperty(Element.prototype, 'scrollIntoView', descriptor)
  })
})
afterEach(() => { cleanup(); vi.restoreAllMocks() })

function t(key: ModelPickerKey, params?: Record<string, string>): string {
  return ko[key].replace(/\{(\w+)\}/g, (_m, name: string) => params?.[name] ?? '')
}

const NAMES: Record<string, string> = { ultrafast: 'Ultrafast', fast: 'Fast', basic: 'Basic', deep: 'Deep', superdeep: 'SuperDeep' }

function catalogOf(ids: readonly string[], def: string): ModelCatalog {
  return {
    default: { provider: 'moran', model: def },
    routableProviders: ['moran'],
    groups: ids.length === 0 ? [] : [{ id: 'moran', name: 'MoRan', models: ids.map(id => ({ id, name: NAMES[id] ?? id })) }],
    failures: [],
  }
}

class Projection implements Observable<unknown> {
  private listeners = new Set<() => void>()
  constructor(private value: unknown) {}
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  getSnapshot = () => this.value
  set(value: unknown): void { this.value = value; for (const l of this.listeners) l() }
}

/** 설정에 모델 탭이 있는지 알리는 값(고정). */
function fixed(value: boolean): Observable<boolean> {
  return { subscribe: () => () => {}, getSnapshot: () => value }
}

/** MoRan 모델 뒤에 다른 프로바이더 묶음을 붙인 카탈로그. */
function mixedCatalog(moran: readonly string[], others: Record<string, readonly string[]>, def = moran[0] ?? ''): ModelCatalog {
  return {
    ...catalogOf(moran, def),
    groups: [
      ...catalogOf(moran, def).groups,
      ...Object.entries(others).map(([name, models]) => ({
        id: name.toLowerCase(), name, models: models.map(model => ({ id: model.toLowerCase(), name: model })),
      })),
    ],
  }
}

interface Setup {
  /** 설정에 모델 탭이 있는지. */
  providerSettings?: boolean
  /** 모델 탭 열기의 결과. */
  opens?: boolean
  ids?: readonly string[]
  def?: string
  read?: () => Promise<CatalogReadResult>
  outcome?: SelectOutcome
  locked?: boolean
  next?: ModelSelection | null
  /** 투영의 모델 잠금(선생님이 정한 모델). */
  pinned?: { provider: string; model: string }
}

async function setup(options: Setup = {}) {
  let ids = options.ids ?? ['ultrafast', 'fast', 'basic', 'deep', 'superdeep']
  let def = options.def ?? 'basic'
  const read = vi.fn(options.read ?? (async (): Promise<CatalogReadResult> => ({ ok: true, value: catalogOf(ids, def) })))
  const catalog = new PickerCatalog(read)
  await catalog.load()
  const projection = new Projection({
    lastUsed: null, next: options.next ?? null, ...options.pinned === undefined ? {} : { locked: options.pinned },
  })
  const select = vi.fn(async (selection: ModelSelection): Promise<SelectOutcome> => {
    const outcome = 'outcome' in options ? options.outcome : { ok: true as const }
    if (outcome?.ok === true) projection.set({ lastUsed: null, next: selection })
    return outcome
  })
  const reload = vi.fn(() => { void catalog.refresh() })
  const addProvider = vi.fn(() => options.opens ?? true)
  const slotCalls: { name: string; owner: Record<string, unknown> }[] = []
  const renderSlot = ((name: string, owner: Record<string, unknown>, opts?: { fallback?: ReactNode }): ReactNode => {
    slotCalls.push({ name, owner })
    if (name === 'conversation.input.model.options') return <button type="button" role="switch" aria-checked="false">팀 모드</button>
    return opts?.fallback ?? null
  }) as ModelPickerProps['renderSlot']
  const props = {
    locked: options.locked ?? false,
    available: true,
    catalog,
    selection: projection,
    reload,
    providerSettings: fixed(options.providerSettings ?? false),
    addProvider,
    select,
    renderSlot,
    t,
  } as never as ModelPickerProps
  const view = render(<div data-composer-card=""><ModelPicker {...props} /></div>)
  return {
    view, catalog, projection, select, reload, read, slotCalls, addProvider,
    pill: () => screen.getByRole('button', { name: /현재 모델|모델/ }),
    setCatalog: (nextIds: readonly string[], nextDefault: string) => { ids = nextIds; def = nextDefault },
  }
}

const panel = () => screen.getByRole('dialog')
const options = () => within(panel()).getAllByRole('option')

describe('ModelPicker', () => {
  it('선생님이 정한 모델은 알약을 잠그고 자물쇠·안내를 보이며 판을 열지 않는다', async () => {
    const b = await setup({ next: { provider: 'moran', model: 'deep' }, pinned: { provider: 'moran', model: 'deep' } })
    const pill = b.pill() as HTMLButtonElement
    expect(pill.disabled).toBe(true)
    expect(pill.title).toBe(ko.locked)
    expect(pill.hasAttribute('data-pinned')).toBe(true)
    expect(pill.querySelector('rect')).not.toBeNull()
    fireEvent.click(pill)
    fireEvent.keyDown(pill, { key: 'ArrowDown' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(b.select).not.toHaveBeenCalled()
  })

  it('잠금이 오면 열린 판을 닫고, 풀리면 다시 열 수 있다', async () => {
    const b = await setup({ next: { provider: 'moran', model: 'deep' } })
    fireEvent.click(b.pill())
    expect(screen.getByRole('dialog')).toBeTruthy()
    act(() => { b.projection.set({ lastUsed: null, next: { provider: 'moran', model: 'deep' }, locked: { provider: 'moran', model: 'deep' } }) })
    expect(screen.queryByRole('dialog')).toBeNull()
    act(() => { b.projection.set({ lastUsed: null, next: { provider: 'moran', model: 'deep' } }) })
    expect((b.pill() as HTMLButtonElement).disabled).toBe(false)
    expect(b.pill().querySelector('rect')).toBeNull()
  })

  it('알약은 지금 모델 이름·단계·마침표를 보이고 스크린 리더 이름을 준다', async () => {
    const b = await setup()
    const pill = b.pill()
    expect(pill.getAttribute('aria-label')).toBe('현재 모델: Basic, 모델 선택')
    expect(pill.getAttribute('aria-haspopup')).toBe('listbox')
    expect(pill.getAttribute('data-tier')).toBe('3')
    expect(pill.textContent).toBe('Basic')
    expect(pill.querySelector('svg circle')).not.toBeNull()
    expect(pill.querySelector('i')?.getAttribute('style')).toContain('--s: 4.5px')
  })

  it('판은 이름 줄을 카탈로그 순서로 그리고 고른 줄을 표시한다', async () => {
    await setup()
    fireEvent.click(screen.getByRole('button', { name: /현재 모델/ }))
    expect(screen.getByRole('listbox').getAttribute('aria-label')).toBe('모델')
    expect(options().map(o => o.getAttribute('aria-label'))).toEqual(['Ultrafast', 'Fast', 'Basic', 'Deep', 'SuperDeep'])
    expect(options().map(o => o.getAttribute('data-tier'))).toEqual(['1', '2', '3', '3', '4'])
    expect(options().map(o => o.getAttribute('aria-selected'))).toEqual(['false', 'false', 'true', 'false', 'false'])
    // 합성어 마디에 가운뎃점.
    expect(options()[0]!.querySelectorAll('i')).toHaveLength(2)
    expect(options()[2]!.querySelectorAll('i')).toHaveLength(1)
    expect(panel().querySelector('[data-led]')?.getAttribute('data-led')).toBe('Basic')
  })

  it('모델이 넷이면 단계 1·2·3·4로 그린다', async () => {
    await setup({ ids: ['ultrafast', 'basic', 'deep', 'superdeep'] })
    fireEvent.click(screen.getByRole('button', { name: /현재 모델/ }))
    expect(options().map(o => o.getAttribute('data-tier'))).toEqual(['1', '2', '3', '4'])
  })

  it('줄을 누르면 고르고 판을 닫아 포커스를 알약으로 돌린다', async () => {
    const b = await setup()
    fireEvent.click(b.pill())
    await act(async () => { fireEvent.click(options()[3]!) })
    expect(b.select).toHaveBeenCalledWith({ provider: 'moran', model: 'deep' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(b.pill())
    expect(b.pill().getAttribute('aria-label')).toBe('현재 모델: Deep, 모델 선택')
  })

  it('이미 고른 줄을 누르면 Host에 보내지 않고 닫는다', async () => {
    const b = await setup()
    fireEvent.click(b.pill())
    fireEvent.click(options()[2]!)
    expect(b.select).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('고르기가 거절되면 판을 열어 둔 채 알리고 원래 모델로 돌아간다', async () => {
    const b = await setup({ outcome: { ok: false, error: { code: 'session/writer-held', message: 'held' } } })
    fireEvent.click(b.pill())
    await act(async () => { fireEvent.click(options()[0]!) })
    expect(screen.getByRole('alert').textContent).toBe(ko['error.sessionInUse'])
    expect(screen.getByRole('dialog')).not.toBeNull()
    expect(b.pill().getAttribute('aria-label')).toBe('현재 모델: Basic, 모델 선택')
  })

  it('llm/models-updated로 카탈로그를 다시 읽으면 아직 고르지 않은 대화는 새 기본값을 따른다', async () => {
    const b = await setup({ def: 'ultrafast' })
    expect(b.pill().textContent).toBe('Ultrafast')
    b.setCatalog(['ultrafast', 'basic', 'deep', 'superdeep'], 'basic')
    await act(async () => { await b.catalog.refresh() })
    expect(b.pill().textContent).toBe('Basic')
    expect(b.pill().getAttribute('data-tier')).toBe('2')
  })

  it('대화에 기록된 선택은 기본값이 바뀌어도 그대로다', async () => {
    const b = await setup({ def: 'ultrafast', next: { provider: 'moran', model: 'deep' } })
    b.setCatalog(['ultrafast', 'basic', 'deep'], 'basic')
    await act(async () => { await b.catalog.refresh() })
    expect(b.pill().textContent).toBe('Deep')
  })

  it('불러오는 중에는 알약이 바쁨을 알리고 판에 상태 문구를 보인다', async () => {
    let resolve: (r: CatalogReadResult) => void = () => {}
    const catalog = new PickerCatalog(() => new Promise((r) => { resolve = r }))
    void catalog.load()
    const props = {
      locked: false, available: true, catalog, selection: undefined, reload: vi.fn(), providerSettings: fixed(true), addProvider: vi.fn(),
      select: vi.fn(), renderSlot: () => null, t,
    }
    render(<ModelPicker {...(props as never as ModelPickerProps)} />)
    const pill = screen.getByRole('button')
    expect(pill.getAttribute('aria-busy')).toBe('true')
    expect(pill.getAttribute('aria-label')).toBe(ko.loading)
    fireEvent.click(pill)
    expect(within(panel()).getByRole('status').textContent).toBe(ko.loading)
    await act(async () => { resolve({ ok: true, value: catalogOf(['basic'], 'basic') }) })
    expect(pill.getAttribute('aria-label')).toBe('현재 모델: Basic, 모델 선택')
  })

  it('목록이 비면 Host 안내와 다시 시도를 보인다', async () => {
    const failed: ModelCatalog = { ...catalogOf([], 'basic'), failures: [{ id: 'moran', name: 'MoRan', message: 'MoRan 로그인이 만료됐어요. 앱에서 다시 로그인해 주세요.' }] }
    const b = await setup({ read: async () => ({ ok: true, value: failed }) })
    expect(b.pill().textContent).toBe(ko['pill.fallback'])
    fireEvent.click(b.pill())
    const status = within(panel()).getByRole('status')
    expect(status.textContent).toContain(ko['error.load'])
    expect(status.textContent).toContain('MoRan 로그인이 만료됐어요.')
    expect(screen.queryByRole('listbox')).toBeNull()
    fireEvent.click(within(status).getByRole('button', { name: ko.retry }))
    expect(b.reload).toHaveBeenCalled()
  })

  it('실패도 안내도 없이 비면 빈 목록 문구를 보인다', async () => {
    const b = await setup({ ids: [] })
    fireEvent.click(b.pill())
    expect(within(panel()).getByRole('status').textContent).toContain(ko.empty)
  })

  it('키보드: ↓로 열고 ↑↓·Home·End로 옮기고 Enter로 고르고 Esc로 닫는다', async () => {
    const b = await setup()
    b.pill().focus()
    fireEvent.keyDown(b.pill(), { key: 'ArrowDown' })
    const list = screen.getByRole('listbox')
    expect(document.activeElement).toBe(list)
    const active = () => document.getElementById(list.getAttribute('aria-activedescendant')!)?.getAttribute('aria-label')
    expect(active()).toBe('Basic')
    fireEvent.keyDown(list, { key: 'ArrowDown' })
    expect(active()).toBe('Deep')
    fireEvent.keyDown(list, { key: 'End' })
    expect(active()).toBe('SuperDeep')
    fireEvent.keyDown(list, { key: 'ArrowDown' })
    expect(active()).toBe('Ultrafast')
    fireEvent.keyDown(list, { key: 'Home' })
    fireEvent.keyDown(list, { key: 'ArrowUp' })
    expect(active()).toBe('SuperDeep')
    fireEvent.keyDown(list, { key: 'f' })
    expect(active()).toBe('Fast')
    fireEvent.keyDown(panel(), { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(b.pill())
    fireEvent.keyDown(b.pill(), { key: 'ArrowUp' })
    await act(async () => { fireEvent.keyDown(screen.getByRole('listbox'), { key: 'Enter' }) })
    expect(b.select).not.toHaveBeenCalled()
    fireEvent.click(b.pill())
    const again = screen.getByRole('listbox')
    fireEvent.keyDown(again, { key: 'ArrowUp' })
    await act(async () => { fireEvent.keyDown(again, { key: 'Enter' }) })
    expect(b.select).toHaveBeenCalledWith({ provider: 'moran', model: 'fast' })
    expect(document.activeElement).toBe(b.pill())
  })

  it('Tab은 판 안에서만 돈다(목록 ↔ 자식 칸의 토글)', async () => {
    const b = await setup()
    fireEvent.click(b.pill())
    const list = screen.getByRole('listbox')
    const toggle = within(panel()).getByRole('switch')
    toggle.focus()
    fireEvent.keyDown(toggle, { key: 'Tab' })
    expect(document.activeElement).toBe(list)
    fireEvent.keyDown(list, { key: 'Tab', shiftKey: true })
    expect(document.activeElement).toBe(toggle)
  })

  it('판 밖을 누르면 닫는다', async () => {
    const b = await setup()
    fireEvent.click(b.pill())
    fireEvent.mouseDown(document.body)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('자식 칸 .label·.options를 소유자 값과 함께 그린다', async () => {
    const b = await setup()
    fireEvent.click(b.pill())
    const labels = b.slotCalls.filter(c => c.name === 'conversation.input.model.label')
    expect(labels.some(c => c.owner['placement'] === 'trigger' && c.owner['selected'] === true)).toBe(true)
    expect(labels.filter(c => c.owner['placement'] === 'option').length).toBeGreaterThanOrEqual(5)
    const opts = b.slotCalls.find(c => c.name === 'conversation.input.model.options')!
    expect(opts.owner['locked']).toBe(false)
    expect(typeof opts.owner['dismiss']).toBe('function')
    act(() => { (opts.owner['reportFailure'] as (m: string) => void)('팀 모드를 켜지 못했어요') })
    expect(screen.getByRole('alert').textContent).toBe('팀 모드를 켜지 못했어요')
    act(() => { (opts.owner['dismiss'] as () => void)() })
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('잠긴 입력창에서는 알약이 열리지 않는다', async () => {
    const b = await setup({ locked: true })
    expect(b.pill().hasAttribute('disabled')).toBe(true)
  })

  it('추론 강도를 알리는 모델이면 판에 강도 줄을 보이고 고른 강도를 보낸다', async () => {
    const value: ModelCatalog = {
      ...catalogOf([], 'deep'),
      groups: [{ id: 'moran', name: 'MoRan', models: [{ id: 'deep', name: 'Deep', reasoning: { efforts: [{ id: 'low', name: 'Low' }, { id: 'high', name: 'High' }], defaultEffort: 'high' } }] }],
    }
    const b = await setup({ read: async () => ({ ok: true, value }) })
    fireEvent.click(b.pill())
    const group = screen.getByRole('radiogroup', { name: ko['effort.label'] })
    expect(within(group).getAllByRole('radio').map(r => r.getAttribute('aria-checked'))).toEqual(['false', 'true'])
    await act(async () => { fireEvent.click(within(group).getByRole('radio', { name: 'Low' })) })
    expect(b.select).toHaveBeenCalledWith({ provider: 'moran', model: 'deep', reasoningEffort: 'low' })
  })

  it('다른 프로바이더 모델은 MoRan 뒤의 묶음에 단계 없이 놓인다', async () => {
    const value: ModelCatalog = {
      ...catalogOf(['basic'], 'basic'),
      groups: [...catalogOf(['basic'], 'basic').groups, { id: 'other', name: 'Other', models: [{ id: 'x', name: 'Xmodel' }] }],
    }
    const b = await setup({ read: async () => ({ ok: true, value }) })
    fireEvent.click(b.pill())
    const group = within(screen.getByRole('listbox')).getByRole('group', { name: 'Other' })
    const row = within(group).getByRole('option')
    expect(row.getAttribute('data-tier')).toBe('none')
    expect(row.querySelector('i')).toBeNull()
  })
  it('MoRan 모델만 있으면 묶음 제목도 검색칸도 없다', async () => {
    const b = await setup({ providerSettings: true })
    fireEvent.click(b.pill())
    expect(within(screen.getByRole('listbox')).queryByRole('group')).toBeNull()
    expect(screen.queryByRole('combobox')).toBeNull()
    expect(document.activeElement).toBe(screen.getByRole('listbox'))
  })

  it('다른 프로바이더가 있으면 MoRan을 앞세워 프로바이더마다 제목 달린 묶음으로 나눈다', async () => {
    const b = await setup({ read: async () => ({ ok: true, value: mixedCatalog(['ultrafast', 'basic'], { Other: ['Xmodel'] }, 'basic') }) })
    fireEvent.click(b.pill())
    const groups = within(screen.getByRole('listbox')).getAllByRole('group')
    expect(groups.map(group => group.getAttribute('aria-label'))).toEqual(['MoRan', 'Other'])
    // 첫 제목만 위 구분선이 없다.
    expect(groups.map(group => group.firstElementChild?.hasAttribute('data-first'))).toEqual([true, false])
    expect(groups.map(group => group.firstElementChild?.textContent)).toEqual(['MoRan', 'Other'])
    expect(within(groups[0]!).getAllByRole('option').map(o => o.getAttribute('data-tier'))).toEqual(['1', '4'])
    expect(within(groups[1]!).getAllByRole('option').map(o => o.getAttribute('data-tier'))).toEqual(['none'])
    // 줄이 넷 이하라 검색칸은 없다.
    expect(screen.queryByRole('combobox')).toBeNull()
  })

  it('MoRan 모델이 없고 프로바이더가 하나면 제목 없이 단계 없는 줄만 놓는다', async () => {
    const b = await setup({ read: async () => ({ ok: true, value: mixedCatalog([], { Other: ['Alpha', 'Beta'] }) }) })
    expect(b.pill().textContent).toBe(ko['pill.fallback'])
    expect(b.pill().getAttribute('aria-haspopup')).toBe('listbox')
    fireEvent.click(b.pill())
    const group = within(screen.getByRole('listbox')).getByRole('group', { name: 'Other' })
    expect(group.querySelector('[data-first]')).toBeNull()
    expect(group.textContent).toBe('AlphaBeta')
    expect(options().map(o => o.getAttribute('data-tier'))).toEqual(['none', 'none'])
  })

  it('MoRan 모델 없이 프로바이더가 둘이면 첫 묶음 제목이 목록의 첫 제목이다', async () => {
    const b = await setup({ read: async () => ({ ok: true, value: mixedCatalog([], { One: ['Alpha'], Two: ['Beta'] }) }) })
    fireEvent.click(b.pill())
    const groups = within(screen.getByRole('listbox')).getAllByRole('group')
    expect(groups.map(group => group.getAttribute('aria-label'))).toEqual(['One', 'Two'])
    expect(groups.map(group => group.firstElementChild?.hasAttribute('data-first'))).toEqual([true, false])
  })

  it('줄이 넷을 넘으면 검색칸에 포커스를 두고, 검색어로 줄을 거르고 빈 묶음을 숨긴다', async () => {
    const value = mixedCatalog(['ultrafast', 'basic', 'deep', 'superdeep'], { Other: ['Deeper', 'Xmodel'] }, 'basic')
    const b = await setup({ read: async () => ({ ok: true, value }) })
    fireEvent.click(b.pill())
    const search = screen.getByRole('combobox', { name: ko['search.placeholder'] })
    expect(document.activeElement).toBe(search)
    expect(search.getAttribute('aria-controls')).toBe(screen.getByRole('listbox').id)
    const active = () => document.getElementById(search.getAttribute('aria-activedescendant')!)?.getAttribute('aria-label')
    expect(active()).toBe('Basic')
    expect(screen.queryByRole('button', { name: ko['search.clear'] })).toBeNull()

    fireEvent.change(search, { target: { value: '  DEEP ' } })
    // 묶음 안에서 앞에서부터 맞는 줄이 먼저다. 단계는 거르기 전 자리의 것.
    expect(options().map(o => o.getAttribute('aria-label'))).toEqual(['Deep', 'SuperDeep', 'Deeper'])
    expect(options().map(o => o.getAttribute('data-tier'))).toEqual(['3', '4', 'none'])
    expect(active()).toBe('Deep')
    // 머리는 거르기와 상관없이 지금 모델을 보인다.
    expect(panel().querySelector('[data-led]')?.getAttribute('data-led')).toBe('Basic')

    // Home·End와 글자는 검색칸의 것이라 줄을 옮기지 않는다.
    fireEvent.keyDown(search, { key: 'End' })
    fireEvent.keyDown(search, { key: 's' })
    expect(active()).toBe('Deep')
    fireEvent.keyDown(search, { key: 'ArrowUp' })
    expect(active()).toBe('Deeper')
    fireEvent.keyDown(search, { key: 'ArrowDown' })
    fireEvent.keyDown(search, { key: 'ArrowDown' })
    expect(active()).toBe('SuperDeep')

    fireEvent.change(search, { target: { value: 'xm' } })
    expect(within(screen.getByRole('listbox')).getAllByRole('group').map(group => group.getAttribute('aria-label'))).toEqual(['Other'])
    expect(within(screen.getByRole('listbox')).getByRole('group').firstElementChild?.hasAttribute('data-first')).toBe(true)
    await act(async () => { fireEvent.keyDown(search, { key: 'Enter' }) })
    expect(b.select).toHaveBeenCalledWith({ provider: 'other', model: 'xmodel' })
  })

  it('검색어에 맞는 모델이 없으면 알리고, 지우기 단추가 검색어를 비워 포커스를 검색칸에 돌린다', async () => {
    const value = mixedCatalog(['ultrafast', 'basic', 'deep', 'superdeep'], { Other: ['Xmodel'] }, 'basic')
    const b = await setup({ read: async () => ({ ok: true, value }) })
    fireEvent.click(b.pill())
    const search = screen.getByRole('combobox')
    fireEvent.change(search, { target: { value: 'zzz' } })
    expect(screen.queryByRole('listbox')).toBeNull()
    expect(within(panel()).getByRole('status').textContent).toBe(ko['search.empty'])
    expect(search.getAttribute('aria-expanded')).toBe('false')
    expect(search.hasAttribute('aria-activedescendant')).toBe(false)
    // 줄이 없으면 ↓와 Enter는 아무것도 고르지 않는다.
    fireEvent.keyDown(search, { key: 'ArrowDown' })
    fireEvent.keyDown(search, { key: 'Enter' })
    expect(b.select).not.toHaveBeenCalled()
    const clear = screen.getByRole('button', { name: ko['search.clear'] })
    clear.focus()
    fireEvent.click(clear)
    expect(options()).toHaveLength(5)
    expect(document.activeElement).toBe(search)
    // 다시 열면 검색어가 비어 있다.
    fireEvent.change(search, { target: { value: 'deep' } })
    fireEvent.keyDown(panel(), { key: 'Escape' })
    fireEvent.click(b.pill())
    expect(screen.getByRole<HTMLInputElement>('combobox').value).toBe('')
  })

  it('모델이 하나도 없고 설정에 모델 탭이 있으면 알약이 모델 제공자 추가가 되어 그 탭을 연다', async () => {
    const b = await setup({ ids: [], providerSettings: true })
    expect(b.pill().textContent).toBe(ko['provider.add'])
    expect(b.pill().getAttribute('aria-label')).toBe(ko['provider.add'])
    expect(b.pill().getAttribute('aria-haspopup')).toBe('dialog')
    fireEvent.click(b.pill())
    expect(b.addProvider).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('모델 탭을 열 곳이 없으면 판을 열어 길을 알리고, 판 안의 단추로 다시 열 수 있다', async () => {
    const b = await setup({ ids: [], providerSettings: true, opens: false })
    fireEvent.click(b.pill())
    expect(screen.getByRole('alert').textContent).toBe(ko['provider.hint'])
    const status = within(panel()).getByRole('status')
    expect(status.textContent).toContain(ko.empty)
    b.addProvider.mockReturnValue(true)
    fireEvent.click(within(status).getByRole('button', { name: ko['provider.add'] }))
    expect(b.addProvider).toHaveBeenCalledTimes(2)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('불러오지 못한 프로바이더가 있으면 알약은 모델 제공자 추가가 되지 않는다', async () => {
    const failed: ModelCatalog = { ...catalogOf([], 'basic'), failures: [{ id: 'other', name: 'Other', message: 'offline' }] }
    const b = await setup({ read: async () => ({ ok: true, value: failed }), providerSettings: true })
    expect(b.pill().textContent).toBe(ko['pill.fallback'])
    fireEvent.click(b.pill())
    expect(b.addProvider).not.toHaveBeenCalled()
    expect(within(within(panel()).getByRole('status')).getByRole('button', { name: ko['provider.add'] })).toBeTruthy()
  })

  it('카탈로그 읽기가 실패하면 알약은 모델 제공자 추가가 되지 않는다', async () => {
    const b = await setup({ read: async () => ({ ok: false, error: { code: 'x', message: 'down' } }), providerSettings: true })
    expect(b.pill().textContent).toBe(ko['pill.fallback'])
  })

  it('모델이 있을 때는 목록 아래 모델 제공자 추가 줄이 모델 탭을 열고 판을 닫는다', async () => {
    const b = await setup({ providerSettings: true })
    fireEvent.click(b.pill())
    fireEvent.click(within(panel()).getByRole('button', { name: ko['provider.add'] }))
    expect(b.addProvider).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('dialog')).toBeNull()
    // 설정 창이 포커스를 가져가므로 알약으로 돌리지 않는다.
    expect(document.activeElement).not.toBe(b.pill())
  })

  it('목록 아래 줄로도 열 곳이 없으면 판 안에 길을 알린다', async () => {
    const b = await setup({ providerSettings: true, opens: false })
    fireEvent.click(b.pill())
    fireEvent.click(within(panel()).getByRole('button', { name: ko['provider.add'] }))
    expect(screen.getByRole('alert').textContent).toBe(ko['provider.hint'])
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('설정에 모델 탭이 없으면 모델 제공자 추가를 보이지 않는다', async () => {
    const b = await setup({ ids: [] })
    expect(b.pill().textContent).toBe(ko['pill.fallback'])
    fireEvent.click(b.pill())
    expect(within(panel()).queryByRole('button', { name: ko['provider.add'] })).toBeNull()
    expect(b.addProvider).not.toHaveBeenCalled()
  })
  it('다른 프로바이더의 모델을 고르면 알약과 머리는 단계 표시 없이 이름을 보인다', async () => {
    const value: ModelCatalog = { ...mixedCatalog(['basic'], { Other: ['Xmodel'] }), default: { provider: 'other', model: 'xmodel' } }
    const b = await setup({ read: async () => ({ ok: true, value }) })
    expect(b.pill().getAttribute('aria-label')).toBe('현재 모델: Xmodel, 모델 선택')
    expect(b.pill().getAttribute('data-tier')).toBe('none')
    expect(b.pill().querySelector('i')).toBeNull()
    fireEvent.click(b.pill())
    expect(panel().querySelector('[data-led]')?.getAttribute('data-led')).toBe('Xmodel')
    expect(within(within(screen.getByRole('listbox')).getByRole('group', { name: 'Other' })).getByRole('option').getAttribute('aria-selected')).toBe('true')
  })

  it('열린 알약을 다시 누르면 닫고, 목록에서 Space로도 고른다', async () => {
    const b = await setup({ ids: ['ultrafast', 'basic', 'deep', 'superdeep'] })
    fireEvent.click(b.pill())
    fireEvent.click(b.pill())
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(document.activeElement).toBe(b.pill())
    fireEvent.click(b.pill())
    const list = screen.getByRole('listbox')
    fireEvent.keyDown(list, { key: 'ArrowDown' })
    await act(async () => { fireEvent.keyDown(list, { key: ' ' }) })
    expect(b.select).toHaveBeenCalledWith({ provider: 'moran', model: 'deep' })
  })
})
