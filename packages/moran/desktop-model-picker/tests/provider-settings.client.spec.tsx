// @vitest-environment jsdom
/** 설정의 모델 탭을 여는 문, 온보딩 단계, 로그인 없이 연 실행의 판정과 첫 안내. */
import { cleanup, render } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ModelCatalog } from '@deepseek-ai/dsh-api-session-controller/types'
import type { CatalogState, Observable } from '../src/client/catalog.ts'
import {
  guideFirstRun, MODELS_SECTION, ProviderSettingsDoor, ProviderSettingsStep, readLocalMode, type ProviderSettingsStepProps,
} from '../src/client/provider-settings.ts'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

class Source<T> implements Observable<T> {
  private listeners = new Set<() => void>()
  constructor(private value: T) {}
  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  getSnapshot = () => this.value
  set(value: T): void { this.value = value; for (const listener of [...this.listeners]) listener() }
  get watched(): number { return this.listeners.size }
}

function catalogWith(models: readonly string[], failures: ModelCatalog['failures'] = []): CatalogState {
  return {
    status: 'ready',
    error: null,
    value: {
      default: null as never,
      routableProviders: [],
      groups: models.length === 0 ? [{ id: 'empty', name: 'Empty', models: [] }] : [{ id: 'other', name: 'Other', models: models.map(id => ({ id, name: id })) }],
      failures,
    },
  }
}

describe('ProviderSettingsDoor', () => {
  it('이벤트를 들은 쪽이 열면 온보딩 단계를 부르지 않는다', () => {
    const door = new ProviderSettingsDoor(() => true)
    const opener = vi.fn()
    door.attach(opener)
    expect(door.open()).toBe(true)
    expect(opener).not.toHaveBeenCalled()
  })

  it('들은 쪽이 없으면 걸려 있는 온보딩 단계로 열고, 그것도 없으면 열지 못했다고 알린다', () => {
    const door = new ProviderSettingsDoor(() => false)
    expect(door.open()).toBe(false)
    const opener = vi.fn()
    const detach = door.attach(opener)
    expect(door.open()).toBe(true)
    expect(opener).toHaveBeenCalledTimes(1)
    detach()
    expect(door.open()).toBe(false)
  })

  it('미뤄 둔 열기는 단계가 걸릴 때 한 번 열고, 거두면 열지 않는다', () => {
    const door = new ProviderSettingsDoor(() => false)
    door.openWhenPossible()
    const first = vi.fn()
    door.attach(first)
    expect(first).toHaveBeenCalledTimes(1)
    const second = vi.fn()
    door.attach(second)
    expect(second).not.toHaveBeenCalled()

    const cancelled = new ProviderSettingsDoor(() => false)
    cancelled.openWhenPossible()
    cancelled.cancel()
    const opener = vi.fn()
    cancelled.attach(opener)
    expect(opener).not.toHaveBeenCalled()
  })

  it('지금 열 수 있으면 미루지 않는다', () => {
    const door = new ProviderSettingsDoor(() => true)
    door.openWhenPossible()
    const opener = vi.fn()
    door.attach(opener)
    expect(opener).not.toHaveBeenCalled()
  })

  it('먼저 건 단계가 풀려도 나중에 건 단계는 남는다', () => {
    const door = new ProviderSettingsDoor(() => false)
    const first = vi.fn()
    const second = vi.fn()
    const detachFirst = door.attach(first)
    door.attach(second)
    detachFirst()
    expect(door.open()).toBe(true)
    expect(second).toHaveBeenCalledTimes(1)
    expect(first).not.toHaveBeenCalled()
  })
})

describe('ProviderSettingsStep', () => {
  it('아무것도 그리지 않고, 올라와 있는 동안 문에 모델 탭 열기를 건다', () => {
    const door = new ProviderSettingsDoor(() => false)
    const openSection = vi.fn()
    const props = { door, openSection, stepId: 'moran-model-providers', complete: vi.fn() } as never as ProviderSettingsStepProps
    const view = render(<ProviderSettingsStep {...props} />)
    expect(view.container.innerHTML).toBe('')
    expect(door.open()).toBe(true)
    expect(openSection).toHaveBeenCalledWith(MODELS_SECTION)
    view.unmount()
    expect(door.open()).toBe(false)
  })
})

describe('readLocalMode', () => {
  it('다리가 있고 account()가 null이면 로그인 없이 연 실행이다', async () => {
    await expect(readLocalMode({ moran: { account: async () => null } })).resolves.toBe(true)
    await expect(readLocalMode({ moran: { account: async () => ({ username: 'kim' }) } })).resolves.toBe(false)
  })

  it('다리가 없거나 꼴이 다르면 아니다', async () => {
    await expect(readLocalMode({})).resolves.toBe(false)
    await expect(readLocalMode({ moran: null })).resolves.toBe(false)
    await expect(readLocalMode({ moran: 'x' })).resolves.toBe(false)
    await expect(readLocalMode({ moran: {} })).resolves.toBe(false)
    await expect(readLocalMode({ moran: { account: 1 } })).resolves.toBe(false)
  })

  it('다리가 읽기를 거절하면 남기고 아니라고 본다', async () => {
    const logged = vi.spyOn(console, 'error').mockImplementation(() => {})
    await expect(readLocalMode({ moran: { account: () => Promise.reject(new Error('untrusted sender')) } })).resolves.toBe(false)
    expect(logged).toHaveBeenCalledTimes(1)
  })
})

describe('guideFirstRun', () => {
  function bench(state: CatalogState, tab: boolean) {
    const catalog = new Source<CatalogState>(state)
    const providerSettings = new Source(tab)
    const door = new ProviderSettingsDoor(() => false)
    const opener = vi.fn()
    door.attach(opener)
    const stop = guideFirstRun({ catalog, providerSettings, door })
    return { catalog, providerSettings, door, opener, stop }
  }

  it('모델도 실패도 없고 모델 탭이 있으면 한 번 연다', () => {
    const b = bench(catalogWith([]), true)
    expect(b.opener).toHaveBeenCalledTimes(1)
    b.catalog.set(catalogWith([]))
    b.providerSettings.set(true)
    expect(b.opener).toHaveBeenCalledTimes(1)
  })

  it('카탈로그를 받을 때까지, 그리고 모델 탭이 등록될 때까지 기다린다', () => {
    const b = bench({ status: 'loading', value: null, error: null }, false)
    expect(b.opener).not.toHaveBeenCalled()
    b.catalog.set({ status: 'error', value: null, error: 'x' })
    b.catalog.set({ status: 'ready', value: null, error: null })
    b.catalog.set(catalogWith([]))
    expect(b.opener).not.toHaveBeenCalled()
    b.providerSettings.set(true)
    expect(b.opener).toHaveBeenCalledTimes(1)
  })

  it('모델이 있거나 불러오지 못한 프로바이더가 있으면 열지 않고 그만 본다', () => {
    const withModels = bench(catalogWith(['a']), true)
    expect(withModels.opener).not.toHaveBeenCalled()
    expect(withModels.catalog.watched).toBe(0)
    expect(withModels.providerSettings.watched).toBe(0)
    const withFailure = bench(catalogWith([], [{ id: 'p', name: 'P', message: 'offline' }]), true)
    expect(withFailure.opener).not.toHaveBeenCalled()
    expect(withFailure.catalog.watched).toBe(0)
  })

  it('미뤄 둔 열기는 모델이 생기면 거둔다', () => {
    const catalog = new Source<CatalogState>(catalogWith([]))
    const providerSettings = new Source(true)
    const door = new ProviderSettingsDoor(() => false)
    guideFirstRun({ catalog, providerSettings, door })
    catalog.set(catalogWith(['a']))
    const opener = vi.fn()
    door.attach(opener)
    expect(opener).not.toHaveBeenCalled()
  })

  it('그만두면 미뤄 둔 열기를 거두고 더 보지 않는다', () => {
    const catalog = new Source<CatalogState>({ status: 'loading', value: null, error: null })
    const providerSettings = new Source(true)
    const door = new ProviderSettingsDoor(() => false)
    const stop = guideFirstRun({ catalog, providerSettings, door })
    stop()
    expect(catalog.watched).toBe(0)
    catalog.set(catalogWith([]))
    const opener = vi.fn()
    door.attach(opener)
    expect(opener).not.toHaveBeenCalled()

    // 한 알림이 여럿에게 가는 동안 그만둬도 남은 부름은 아무것도 하지 않는다.
    const late = new Source<CatalogState>({ status: 'loading', value: null, error: null })
    const lateDoor = new ProviderSettingsDoor(() => false)
    let stopLate = (): void => {}
    late.subscribe(() => { stopLate() })
    stopLate = guideFirstRun({ catalog: late, providerSettings, door: lateDoor })
    late.set(catalogWith([]))
    const lateOpener = vi.fn()
    lateDoor.attach(lateOpener)
    expect(lateOpener).not.toHaveBeenCalled()
  })
})
