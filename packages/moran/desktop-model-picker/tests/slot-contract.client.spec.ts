// @vitest-environment jsdom
/**
 * The picker replaces ui-model-selection's `conversation.input.model` row: it must declare the
 * same child seats, follow the same Host catalog signals, and register the `/model` command.
 * The upstream lists are read from ui-model-selection's source so an upstream addition fails here.
 * It also covers the plugin wiring of Settings → Models: the add-provider controls, the
 * `settings.onboarding` step, and the first-run guide of a Desktop run without a MoRan sign-in.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Context, type Fiber } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ModelCatalog } from '@deepseek-ai/dsh-api-session-controller/types'
import type { CommandContribution, CommandCurrentValue, PopupSelectSpec } from '@deepseek-ai/dsh-client-ui-commands/client'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import type { ModelPickerInjected } from '../src/client/contract.ts'
import { apply, inject } from '../src/client/index.ts'
import { ModelPicker } from '../src/client/ModelPicker.tsx'
import { en } from '../src/client/locales.ts'
import { MODELS_SECTION, OPEN_SETTINGS_EVENT, PROVIDER_STEP_ID, ProviderSettingsStep } from '../src/client/provider-settings.ts'
import { CATALOG_SIGNALS, MODEL_SEAT_CHILDREN } from '../src/client/seat.ts'

const UPSTREAM = join(import.meta.dirname, '../../../client/ui-model-selection/src/client')

function upstreamSeatChildren(): Record<string, Record<string, unknown>> {
  const source = readFileSync(join(UPSTREAM, 'index.ts'), 'utf8')
  const start = source.indexOf("name: 'conversation.input.model',")
  const block = source.slice(source.indexOf('children: {', start), source.indexOf('inject:', start))
  return Object.fromEntries([...block.matchAll(/'([\w.]+)': (\{[^}]*\})/g)].map(([, name, body]) => [
    name as string,
    Object.fromEntries([...(body as string).matchAll(/(\w+): ('?)(\w+)\2/g)].map(([, key, , value]) => [key as string, value === 'true' ? true : value])),
  ]))
}

function upstreamSignals(): string[] {
  const source = readFileSync(join(UPSTREAM, 'service.ts'), 'utf8')
  return [...source.matchAll(/\$on\('([\w/-]+)'/g)].map(([, name]) => name as string)
}

const CATALOG: ModelCatalog = {
  default: { provider: 'moran', model: 'basic' },
  routableProviders: ['moran'],
  groups: [{ id: 'moran', name: 'MoRan', models: [{ id: 'ultrafast', name: 'Ultrafast' }, { id: 'basic', name: 'Basic', description: '기본' }, { id: 'deep', name: 'Deep' }] }],
  failures: [{ id: 'other', name: 'Other', message: 'offline' }],
}

/** A Host with no model and no failed provider: what a run without a MoRan sign-in starts with. */
const EMPTY: ModelCatalog = { default: null as never, routableProviders: [], groups: [], failures: [] }

const owners = new Set<Fiber>()
afterEach(async () => {
  for (const owner of owners) await owner.dispose()
  owners.clear()
  Reflect.deleteProperty(window, 'moran')
})

async function bench(
  catalog: ModelCatalog = CATALOG,
  projected: unknown = { lastUsed: null, next: { provider: 'moran', model: 'deep' } },
) {
  const root = new Context()
  let ctx: Context | undefined
  const owner = root.plugin((owned: Context) => { ctx = owned })
  owners.add(owner)
  await owner.await()
  if (ctx === undefined) throw new Error('the picker fixture owner did not activate')
  await ctx.plugin(SlotRegistry).await()
  const listeners = new Map<string, (() => void)[]>()
  const sessionRemote = {
    modelCatalog: vi.fn(async () => ({ ok: true as const, value: catalog })),
    selectModel: vi.fn(async () => ({ ok: true as const, value: {} })),
  }
  const remote = {
    session: sessionRemote,
    $on: (name: string, listener: () => void) => {
      listeners.set(name, [...listeners.get(name) ?? [], listener])
      return () => {}
    },
  }
  ctx.provide('remote', remote as never)
  ctx.reflect.provide('remote.session', sessionRemote)
  const projection = { subscribe: () => () => {}, getSnapshot: () => projected }
  ctx.provide('sessions', {
    binding: (id: string) => id === 'parent' ? { session: { projections: { faceOf: () => projection } } } : undefined,
    subagentAddress: (id: string) => id === 'child' ? { parentSessionId: 'parent', childSessionId: id } : undefined,
  } as never)
  ctx.provide('locale', new LocaleRuntime(ctx))
  let contribution: CommandContribution | undefined
  let current: CommandCurrentValue | undefined
  ctx.provide('commandUi', {
    register: (c: CommandContribution) => { contribution = c; return () => { contribution = undefined } },
    showCurrent: (c: CommandCurrentValue) => { current = c; return () => { current = undefined } },
  } as never)
  const slots = ctx.get('slots') as SlotRegistry
  slots.register({
    name: 'root',
    children: {
      'conversation.input.model': { kind: 'single', scope: 'session' },
      'settings.section': { kind: 'list', scope: 'root' },
      'settings.onboarding': { kind: 'list', scope: 'root' },
    },
  } as never, () => null)
  const emit = (name: string) => { for (const listener of listeners.get(name) ?? []) listener() }
  /** Register the Models section the way ui-settings-models does. */
  const addModelsSection = () => slots.register({ name: 'settings.section', id: MODELS_SECTION } as never, () => null)
  /** Stand in for the settings launcher owner: open on the picker's event. */
  const opened = vi.fn((_section: string) => true)
  const listenForOpen = () => ctx!.on(OPEN_SETTINGS_EVENT, opened)
  return {
    ctx, slots, sessionRemote, emit, contribution: () => contribution, current: () => current, addModelsSection, opened, listenForOpen,
  }
}

type Face = { inject: (sessionId: string) => ModelPickerInjected }

describe('desktop-model-picker slot contract', () => {
  it('declares exactly the child seats ui-model-selection declares', () => {
    const upstream = upstreamSeatChildren()
    expect(Object.keys(upstream)).toHaveLength(2)
    expect(MODEL_SEAT_CHILDREN).toEqual(upstream)
  })

  it('follows every Host signal ui-model-selection reloads the catalog on', () => {
    const upstream = upstreamSignals()
    expect(upstream).toContain('llm/models-updated')
    expect([...CATALOG_SIGNALS].sort()).toEqual([...upstream].sort())
  })

  it('declares the services it uses', () => {
    expect(inject).toEqual(['slots', 'locale', 'remote', 'remote.session', 'sessions'])
  })

  it('registers the seat with its children and a session-bound inject face', async () => {
    const b = await bench()
    const fiber = b.ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    const entries = b.slots.entries('conversation.input.model')
    expect(entries).toHaveLength(1)
    expect(entries[0]!.component).toBe(ModelPicker)
    expect(entries[0]!.locale).toBe('moran-model-picker')
    for (const [name, spec] of Object.entries(MODEL_SEAT_CHILDREN)) {
      expect(b.slots.spec(name as keyof typeof MODEL_SEAT_CHILDREN)).toMatchObject({ kind: spec.kind, scope: spec.scope })
    }
    const face = (entries[0] as never as { inject: (sessionId: string) => ModelPickerInjected }).inject('parent')
    expect(face.available).toBe(true)
    expect(face.selection?.getSnapshot()).toEqual({ lastUsed: null, next: { provider: 'moran', model: 'deep' } })
    await expect(face.select({ provider: 'moran', model: 'basic' })).resolves.toEqual({ ok: true })
    expect(b.sessionRemote.selectModel).toHaveBeenCalledWith({ sessionId: 'parent', provider: 'moran', model: 'basic' })
    const child = (entries[0] as never as { inject: (sessionId: string) => ModelPickerInjected }).inject('child')
    expect(child.available).toBe(false)
    await expect(child.select({ provider: 'moran', model: 'basic' })).resolves.toBeUndefined()
    await fiber.dispose()
    expect(b.slots.entries('conversation.input.model')).toHaveLength(0)
  })

  it('reads the catalog again on llm/models-updated', async () => {
    const b = await bench()
    const fiber = b.ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    await vi.waitFor(() => { expect(b.sessionRemote.modelCatalog).toHaveBeenCalledTimes(1) })
    b.emit('llm/models-updated')
    await vi.waitFor(() => { expect(b.sessionRemote.modelCatalog).toHaveBeenCalledTimes(2) })
  })

  it('registers /model over the same catalog and the Session selection', async () => {
    const b = await bench()
    await b.ctx.plugin({ inject: [...inject], apply }).await()
    await vi.waitFor(() => { expect(b.contribution()).toBeDefined() })
    const command = b.contribution()!
    expect(command.name).toBe('model')
    expect(command.available({ sessionId: 'child' } as never)).toBe(false)
    const ui = command.ui as PopupSelectSpec
    const options = await ui.options({ sessionId: 'parent' } as never, new AbortController().signal)
    expect(options.map(o => o.label)).toEqual(['Ultrafast', 'Basic', 'Deep', 'Other'])
    expect(options.find(o => o.active === true)?.label).toBe('Deep')
    expect(options[1]!.detail).toBe('기본')
    await ui.onSelect(options[0]!, { sessionId: 'parent' } as never)
    expect(b.sessionRemote.selectModel).toHaveBeenCalledWith({ sessionId: 'parent', provider: 'moran', model: 'ultrafast' })
  })
  it('shows the current model and its tier dot on the /model menu row until disposed', async () => {
    const b = await bench()
    const fiber = b.ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    await vi.waitFor(() => { expect(b.current()?.current({ sessionId: 'parent' } as never)).toBeDefined() })
    const value = b.current()!
    expect(value.name).toBe('model')
    expect(value.current({ sessionId: 'parent' } as never)).toEqual({ label: 'Deep', dot: 'var(--moran-tier-4)' })
    expect(value.current({ sessionId: 'child' } as never)).toBeUndefined()
    await fiber.dispose()
    expect(b.current()).toBeUndefined()
  })

  it('offers only the locked model in /model when the Session is locked', async () => {
    const b = await bench(CATALOG, { lastUsed: null, next: { provider: 'moran', model: 'basic' }, locked: { provider: 'moran', model: 'basic' } })
    await b.ctx.plugin({ inject: [...inject], apply }).await()
    await vi.waitFor(() => { expect(b.contribution()).toBeDefined() })
    const ui = b.contribution()!.ui as PopupSelectSpec
    const options = await ui.options({ sessionId: 'parent' } as never, new AbortController().signal)
    expect(options.map(o => o.label)).toEqual(['Basic', 'Other'])
    expect(options[0]!.active).toBe(true)
  })

  it('offers no add-provider row in /model for a locked Session without its model', async () => {
    const b = await bench(EMPTY, { lastUsed: null, next: null, locked: { provider: 'moran', model: 'basic' } })
    b.addModelsSection()
    await b.ctx.plugin({ inject: [...inject], apply }).await()
    await vi.waitFor(() => { expect(b.contribution()).toBeDefined() })
    const ui = b.contribution()!.ui as PopupSelectSpec
    expect(await ui.options({ sessionId: 'parent' } as never, new AbortController().signal)).toEqual([])
  })

  it('reports whether Settings has a Models section and opens it through the event', async () => {
    const b = await bench()
    await b.ctx.plugin({ inject: [...inject], apply }).await()
    const face = (b.slots.entries('conversation.input.model')[0] as never as Face).inject('parent')
    const changed = vi.fn()
    const off = face.providerSettings.subscribe(changed)
    expect(face.providerSettings.getSnapshot()).toBe(false)
    const remove = b.addModelsSection()
    await vi.waitFor(() => { expect(changed).toHaveBeenCalled() })
    expect(face.providerSettings.getSnapshot()).toBe(true)
    // Nothing listens and no onboarding step is mounted: the picker shows its hint.
    expect(face.addProvider()).toBe(false)
    b.listenForOpen()
    expect(face.addProvider()).toBe(true)
    expect(b.opened).toHaveBeenCalledWith(MODELS_SECTION)
    remove()
    expect(face.providerSettings.getSnapshot()).toBe(false)
    off()
  })

  it('registers a settings.onboarding step that hands the shell opener to the same door', async () => {
    const b = await bench()
    const fiber = b.ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    const steps = b.slots.entries('settings.onboarding')
    expect(steps).toHaveLength(1)
    expect(steps[0]!.component).toBe(ProviderSettingsStep)
    expect(steps[0]!.options).toMatchObject({ id: PROVIDER_STEP_ID, order: 100 })
    const { door } = (steps[0] as never as { inject: () => { door: { attach: (opener: () => void) => () => void } } }).inject()
    const opener = vi.fn()
    door.attach(opener)
    const face = (b.slots.entries('conversation.input.model')[0] as never as Face).inject('parent')
    expect(face.addProvider()).toBe(true)
    expect(opener).toHaveBeenCalledTimes(1)
    await fiber.dispose()
    expect(b.slots.entries('settings.onboarding')).toHaveLength(0)
  })

  it('offers add-provider in /model while the catalog has no model', async () => {
    const b = await bench(EMPTY)
    await b.ctx.plugin({ inject: [...inject], apply }).await()
    await vi.waitFor(() => { expect(b.contribution()).toBeDefined() })
    const ui = b.contribution()!.ui as PopupSelectSpec
    // Without a Models section there is nowhere to add one.
    expect(await ui.options({ sessionId: 'parent' } as never, new AbortController().signal)).toEqual([])
    b.addModelsSection()
    const options = await ui.options({ sessionId: 'parent' } as never, new AbortController().signal)
    expect(options.map(o => o.label)).toEqual([en['provider.add']])
    await expect(Promise.resolve().then(() => ui.onSelect(options[0]!, { sessionId: 'parent' } as never))).rejects.toThrow(en['provider.hint'])
    b.listenForOpen()
    await ui.onSelect(options[0]!, { sessionId: 'parent' } as never)
    expect(b.opened).toHaveBeenCalledWith(MODELS_SECTION)
    expect(b.sessionRemote.selectModel).not.toHaveBeenCalled()
  })

  it('opens Settings → Models once when a Desktop run without a MoRan sign-in has no model', async () => {
    Object.defineProperty(window, 'moran', { configurable: true, value: { account: async () => null } })
    const b = await bench(EMPTY)
    b.addModelsSection()
    b.listenForOpen()
    await b.ctx.plugin({ inject: [...inject], apply }).await()
    await vi.waitFor(() => { expect(b.opened).toHaveBeenCalledTimes(1) })
    b.emit('llm/models-updated')
    await vi.waitFor(() => { expect(b.sessionRemote.modelCatalog).toHaveBeenCalledTimes(2) })
    expect(b.opened).toHaveBeenCalledTimes(1)
  })

  it('does not open Settings in a browser, with a signed-in account, or when the catalog has models', async () => {
    const browser = await bench(EMPTY)
    browser.addModelsSection()
    browser.listenForOpen()
    await browser.ctx.plugin({ inject: [...inject], apply }).await()
    Object.defineProperty(window, 'moran', { configurable: true, value: { account: async () => ({ username: 'kim' }) } })
    const signedIn = await bench(EMPTY)
    signedIn.addModelsSection()
    signedIn.listenForOpen()
    await signedIn.ctx.plugin({ inject: [...inject], apply }).await()
    Object.defineProperty(window, 'moran', { configurable: true, value: { account: async () => null } })
    const withModels = await bench()
    withModels.addModelsSection()
    withModels.listenForOpen()
    await withModels.ctx.plugin({ inject: [...inject], apply }).await()
    await vi.waitFor(() => { expect(withModels.sessionRemote.modelCatalog).toHaveBeenCalled() })
    await new Promise((resolve) => { setTimeout(resolve, 0) })
    expect(browser.opened).not.toHaveBeenCalled()
    expect(signedIn.opened).not.toHaveBeenCalled()
    expect(withModels.opened).not.toHaveBeenCalled()
  })

  it('stops the first-run guide with the plugin, before or after the bridge answers', async () => {
    let answer: (account: null) => void = () => {}
    Object.defineProperty(window, 'moran', { configurable: true, value: { account: () => new Promise<null>((resolve) => { answer = resolve }) } })
    const early = await bench(EMPTY)
    early.listenForOpen()
    const earlyFiber = early.ctx.plugin({ inject: [...inject], apply })
    await earlyFiber.await()
    await earlyFiber.dispose()
    answer(null)
    await new Promise((resolve) => { setTimeout(resolve, 0) })
    early.addModelsSection()
    expect(early.opened).not.toHaveBeenCalled()

    // Disposed while the guide still waits for the Models section: a later registration opens nothing.
    Object.defineProperty(window, 'moran', { configurable: true, value: { account: async () => null } })
    const late = await bench(EMPTY)
    late.listenForOpen()
    const lateFiber = late.ctx.plugin({ inject: [...inject], apply })
    await lateFiber.await()
    await vi.waitFor(() => { expect(late.sessionRemote.modelCatalog).toHaveBeenCalled() })
    await new Promise((resolve) => { setTimeout(resolve, 0) })
    await lateFiber.dispose()
    late.addModelsSection()
    expect(late.opened).not.toHaveBeenCalled()
  })
})
