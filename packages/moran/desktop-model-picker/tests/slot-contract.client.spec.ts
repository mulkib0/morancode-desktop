// @vitest-environment jsdom
/**
 * The picker replaces ui-model-selection's `conversation.input.model` row: it must declare the
 * same child seats, follow the same Host catalog signals, and register the `/model` command.
 * The upstream lists are read from ui-model-selection's source so an upstream addition fails here.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Context, type Fiber } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ModelCatalog } from '@deepseek-ai/dsh-api-session-controller/types'
import type { CommandContribution, PopupSelectSpec } from '@deepseek-ai/dsh-client-ui-commands/client'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import type { ModelPickerInjected } from '../src/client/contract.ts'
import { apply, inject } from '../src/client/index.ts'
import { ModelPicker } from '../src/client/ModelPicker.tsx'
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

const owners = new Set<Fiber>()
afterEach(async () => {
  for (const owner of owners) await owner.dispose()
  owners.clear()
})

async function bench() {
  const root = new Context()
  let ctx: Context | undefined
  const owner = root.plugin((owned: Context) => { ctx = owned })
  owners.add(owner)
  await owner.await()
  if (ctx === undefined) throw new Error('the picker fixture owner did not activate')
  await ctx.plugin(SlotRegistry).await()
  const listeners = new Map<string, (() => void)[]>()
  const sessionRemote = {
    modelCatalog: vi.fn(async () => ({ ok: true as const, value: CATALOG })),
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
  const projection = { subscribe: () => () => {}, getSnapshot: () => ({ lastUsed: null, next: { provider: 'moran', model: 'deep' } }) }
  ctx.provide('sessions', {
    binding: (id: string) => id === 'parent' ? { session: { projections: { faceOf: () => projection } } } : undefined,
    subagentAddress: (id: string) => id === 'child' ? { parentSessionId: 'parent', childSessionId: id } : undefined,
  } as never)
  ctx.provide('locale', new LocaleRuntime(ctx))
  let contribution: CommandContribution | undefined
  ctx.provide('commandUi', { register: (c: CommandContribution) => { contribution = c; return () => { contribution = undefined } } } as never)
  const slots = ctx.get('slots') as SlotRegistry
  slots.register({ name: 'root', children: { 'conversation.input.model': { kind: 'single', scope: 'session' } } } as never, () => null)
  const emit = (name: string) => { for (const listener of listeners.get(name) ?? []) listener() }
  return { ctx, slots, sessionRemote, emit, contribution: () => contribution }
}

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
})
