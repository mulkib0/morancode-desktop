// @vitest-environment jsdom
/** The shell replaces ui-sidebar's `sidebar` row: it must declare the same child seats and register its seats through slot injection. */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { Context, type Fiber } from '@deepseek-ai/cordis'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { PropsRenderSlots } from '@deepseek-ai/dsh-client-ui-slots'
import { SlotRegistry } from '@deepseek-ai/dsh-client-ui-renderer/client'
import { LocaleRuntime } from '@deepseek-ai/dsh-client-locale/client'
import type { UseSectionScroller } from '@deepseek-ai/dsh-client-ui-sidebar/client'
import { apply, inject, SIDEBAR_CHILDREN } from '../src/client/index.ts'
import type { MoranShellInjected } from '../src/client/contract.ts'
import { MoranSidebar } from '../src/client/MoranSidebar.tsx'
import { SettingsLauncher } from '../src/client/SettingsLauncher.tsx'
import { MORAN_APP_VERSION } from '../src/client/app-version.ts'
import { TOKEN_REJECTED_CODE } from '../src/client/reauth.ts'

/** Child seats ui-sidebar declares for `sidebar`, read from its source so an upstream addition fails here. */
function upstreamSidebarChildren(): Record<string, string> {
  const source = readFileSync(join(import.meta.dirname, '../../../client/ui-sidebar/src/client/index.ts'), 'utf8')
  const start = source.indexOf("name: 'sidebar',")
  const block = source.slice(source.indexOf('children: {', start), source.indexOf('inject: injectProps', start))
  return Object.fromEntries([...block.matchAll(/'([\w.]+)': \{ kind: '(\w+)'/g)].map(([, name, kind]) => [name as string, kind as string]))
}

/** Declaring stubs: the registry requires a component that consumes the seats it declares; these never render. */
function RootStub({ renderSlot }: PropsRenderSlots<'sidebar' | 'shell.leading'>): null {
  void renderSlot
  return null
}

function SettingsStub({ renderSlot }: PropsRenderSlots<'settings.launcher'>): null {
  void renderSlot
  return null
}

const owners = new Set<Fiber>()
afterEach(async () => {
  try {
    for (const owner of owners) await owner.dispose()
  } finally {
    owners.clear()
    delete window.moran
  }
})

async function bench() {
  const root = new Context()
  let ctx: Context | undefined
  const owner = root.plugin((owned: Context) => { ctx = owned })
  owners.add(owner)
  await owner.await()
  if (ctx === undefined) throw new Error('the shell fixture owner did not activate')
  await ctx.plugin(SlotRegistry).await()
  const layout = { toggleSidebar: vi.fn(), selectPanel: vi.fn() }
  const uiWorkspace = { startSession: vi.fn() }
  const connection = { state: createSnapshotStore<'connected' | 'disconnected' | 'connecting' | undefined>('connected'), reconnect: vi.fn() }
  ctx.provide('shortcuts', { catalog: createSnapshotStore([]) } as never)
  ctx.provide('layout', layout)
  ctx.provide('uiWorkspace', uiWorkspace as never)
  ctx.provide('connection', connection as never)
  const sessionSources: { resolve(binding: unknown): unknown }[] = []
  ctx.provide('uiSession', { provide: (descriptor: { resolve(binding: unknown): unknown }) => { sessionSources.push(descriptor); return () => {} } } as never)
  ctx.provide('locale', new LocaleRuntime(ctx))
  const slots = ctx.get('slots') as SlotRegistry
  slots.register({ name: 'root', children: {
    'sidebar': { kind: 'single', scope: 'root' },
    'shell.leading': { kind: 'single', scope: 'root' },
  } }, RootStub)
  return { ctx, slots, layout, uiWorkspace, connection, sessionSources }
}

describe('desktop-shell slot contract', () => {
  it('declares every child seat ui-sidebar declares, with the same kinds', () => {
    const upstream = upstreamSidebarChildren()
    expect(Object.keys(upstream).length).toBeGreaterThan(0)
    expect(Object.fromEntries(Object.entries(SIDEBAR_CHILDREN).map(([name, spec]) => [name, spec.kind]))).toEqual(upstream)
  })

  it('declares the services it uses', () => {
    expect(inject).toEqual(['slots', 'layout', 'locale', 'shortcuts', 'uiWorkspace', 'connection', 'uiSession'])
  })

  it('registers the sidebar, its seats, the leading opener, and the rail settings launcher', async () => {
    const b = await bench()
    const fiber = b.ctx.plugin({ inject: [...inject], apply })
    await fiber.await()
    expect(b.slots.entries('sidebar')).toHaveLength(1)
    expect(b.slots.entries('sidebar')[0]!.component).toBe(MoranSidebar)
    expect(b.slots.entries('sidebar')[0]!.locale).toBe('moran-shell')
    for (const name of Object.keys(SIDEBAR_CHILDREN) as (keyof typeof SIDEBAR_CHILDREN)[]) {
      expect(b.slots.spec(name)).toMatchObject({ kind: SIDEBAR_CHILDREN[name].kind, scope: 'root' })
    }
    expect(b.slots.spec('sidebar.panellist')).toEqual({ kind: 'list', scope: 'root' })
    const section = b.slots.spec('sidebar.workspaces') as { inject: { hooks: { sectionScroller: (s: never, c: { useSectionScroller: UseSectionScroller }) => UseSectionScroller } } }
    const useSectionScroller: UseSectionScroller = () => ({ bindScrollerRef: () => {} })
    expect(section.inject.hooks.sectionScroller({} as never, { useSectionScroller })).toBe(useSectionScroller)
    // The rail's own toggle serves both states, so the frame's shell.leading seat stays empty.
    expect(b.slots.entries('shell.leading')).toEqual([])

    // settings.launcher is declared by ui-settings-general's settings shell; the tile waits for it.
    expect(b.slots.entries('settings.launcher')).toEqual([])
    b.slots.register({ name: 'sidebar.settings', children: { 'settings.launcher': { kind: 'single', scope: 'root' } } }, SettingsStub)
    await vi.waitFor(() => { expect(b.slots.entries('settings.launcher')).toHaveLength(1) })
    expect(b.slots.entries('settings.launcher')[0]!.component).toBe(SettingsLauncher)
    expect(b.slots.entries('settings.launcher')[0]!.options.priority).toBe(-10)

    await fiber.dispose()
    expect(b.slots.entries('sidebar')).toEqual([])
    expect(b.slots.entries('shell.leading')).toEqual([])
    expect(b.slots.entries('settings.launcher')).toEqual([])
  })

  it('routes the injected actions to layout, Workspace UI, and connection services', async () => {
    const b = await bench()
    await b.ctx.plugin({ inject: [...inject], apply }).await()
    const injected = (b.slots.entries('sidebar')[0]!.inject as () => MoranShellInjected)()
    injected.startSession()
    injected.toggleSidebar()
    injected.selectPanel(null)
    injected.reconnect()
    expect(b.uiWorkspace.startSession).toHaveBeenCalledWith()
    expect(b.layout.toggleSidebar).toHaveBeenCalledOnce()
    expect(b.layout.selectPanel).toHaveBeenCalledWith(null)
    expect(b.connection.reconnect).toHaveBeenCalledOnce()
    expect(injected.hooks.connectionState).toBe(b.connection.state)
  })

  it('has no account and no account actions without window.moran', async () => {
    const b = await bench()
    await b.ctx.plugin({ inject: [...inject], apply }).await()
    const injected = (b.slots.entries('sidebar')[0]!.inject as () => MoranShellInjected)()
    expect(injected.accountActions).toBeUndefined()
    expect(injected.hooks.account.getSnapshot()).toBeNull()
    expect(injected.hooks.appVersion.getSnapshot()).toBe(MORAN_APP_VERSION)
    expect(b.sessionSources).toEqual([])
  })

  it('reads the account once from window.moran and forwards the restart actions', async () => {
    const api = {
      account: vi.fn(async () => ({ name: '모란 선생님', role: 'teacher' as const, username: 'moran', organization: null })),
      signOut: vi.fn(async () => 'cancelled' as const),
      switchAccount: vi.fn(async () => 'restarting' as const),
      reauthenticate: vi.fn(async () => 'cancelled' as const),
      appVersion: vi.fn(async () => '9.9.9'),
    }
    window.moran = api
    const b = await bench()
    await b.ctx.plugin({ inject: [...inject], apply }).await()
    const injected = (b.slots.entries('sidebar')[0]!.inject as () => MoranShellInjected)()
    await vi.waitFor(() => { expect(injected.hooks.account.getSnapshot()?.name).toBe('모란 선생님') })
    expect(api.account).toHaveBeenCalledOnce()
    await expect(injected.accountActions?.signOut()).resolves.toBe('cancelled')
    await expect(injected.accountActions?.switchAccount()).resolves.toBe('restarting')
    await vi.waitFor(() => { expect(injected.hooks.appVersion.getSnapshot()).toBe('9.9.9') })
  })

  it('asks the shell to sign in again only for a live token-rejected turn', async () => {
    const api = {
      account: vi.fn(async () => null),
      signOut: vi.fn(async () => 'cancelled' as const),
      switchAccount: vi.fn(async () => 'cancelled' as const),
      reauthenticate: vi.fn(async () => 'cancelled' as const),
      appVersion: vi.fn(async () => '1.0.051'),
    }
    window.moran = api
    const b = await bench()
    await b.ctx.plugin({ inject: [...inject], apply }).await()
    expect(b.sessionSources).toHaveLength(1)
    type Change = { kind: string; entries: { event: unknown }[] }
    const events = createSnapshotStore<{ change: Change }>({ change: { kind: 'replace', entries: [] } })
    const binding = { ctx: b.ctx, eventSource: events }
    const turnEnd = (code: string) => ({ event: { type: 'turn/end', data: { turn: 1, reason: { kind: 'error', error: { message: 'x', code } } } } })
    expect(b.sessionSources[0]!.resolve(binding)).toEqual({})
    b.sessionSources[0]!.resolve(binding)
    events.set({ change: { kind: 'replace', entries: [turnEnd(TOKEN_REJECTED_CODE)] } })
    events.set({ change: { kind: 'append', entries: [turnEnd('QUOTA')] } })
    expect(api.reauthenticate).not.toHaveBeenCalled()
    events.set({ change: { kind: 'append', entries: [turnEnd(TOKEN_REJECTED_CODE)] } })
    expect(api.reauthenticate).toHaveBeenCalledOnce()
  })
})
