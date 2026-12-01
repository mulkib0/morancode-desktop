/**
 * MoRan sidebar shell (배치 10번). Replaces the disabled ui-sidebar row:
 * declares the `sidebar` occupant with every child seat ui-sidebar declared,
 * and the `sidebar.panel.icon` factory, so the workspace browser, settings, and brand fillers attach to this shell
 * instead. It also occupies `settings.launcher` with the rail's gear tile, and claims the `QUOTA` quota notice
 * (`shell.quota-notice`) with the budget exhausted card.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import { resolveSlotLabel } from '@deepseek-ai/dsh-client-ui-slots'
import type { ConnectionHandle } from '@deepseek-ai/dsh-client-connection/client'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { SidebarPanelMetadata, SidebarSectionInjected } from '@deepseek-ai/dsh-client-ui-sidebar/client'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
// Type-only: pulls the SlotRegistry service merge (ctx.slots).
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
// Type-only: pulls the Session root standard-props merge.
import type {} from '@deepseek-ai/dsh-client-ui-session/client'
// Type-only: pulls the shortcuts (ctx.shortcuts) and Workspace UI (ctx.uiWorkspace) Context merges.
import type {} from '@deepseek-ai/dsh-client-shortcuts/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
// Type-only: pulls the `settings.launcher` SlotMap entry.
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
// Type-only: pulls the `shell.quota-notice` SlotMap entry.
import type {} from '@deepseek-ai/dsh-client-ui-chat/client'
import { BudgetCard } from './BudgetCard.tsx'
import { loadAccount, type MoranAccountInfo } from './account.ts'
import { MORAN_APP_VERSION } from './app-version.ts'
import { watchTokenRejection } from './reauth.ts'
import type { MoranShellInjected } from './contract.ts'
import { MoranSidebar } from './MoranSidebar.tsx'
import { PanelIcon } from './PanelIcon.tsx'
import { SettingsLauncher } from './SettingsLauncher.tsx'
import { de, en, es, fr, ja, ko, pt, ru, zh } from './locales.ts'

/** Dictionary namespace owned by this plugin. */
const NS = 'moran-shell'

/** The section occupant receives the scroller hook from each render's hookContext. */
const SIDEBAR_SECTION_INJECT: SidebarSectionInjected = {
  hooks: { sectionScroller: (_standard, { useSectionScroller }) => useSectionScroller },
}

/**
 * Child seats of `sidebar`, in ui-sidebar's declaration order
 * (packages/client/ui-sidebar/src/client/index.ts). tests/slot-contract.spec.ts
 * fails when upstream declares a seat this list lacks.
 */
export const SIDEBAR_CHILDREN = {
  'sidebar.brand.mark': { kind: 'single', scope: 'root' },
  'sidebar.brand.name': { kind: 'single', scope: 'root' },
  'sidebar.toggle.badge': { kind: 'single', scope: 'root' },
  'sidebar.panellist.actions': { kind: 'list', scope: 'root' },
  'sidebar.workspaces': { kind: 'single', scope: 'root', inject: SIDEBAR_SECTION_INJECT },
  'sidebar.settings': { kind: 'single', scope: 'root' },
  'sidebar.footer.action': { kind: 'list', scope: 'root' },
  'sidebar.session.action': { kind: 'hoc', scope: 'root' },
} as const

/**
 * Priority of the rail settings tile in `settings.launcher`: below the
 * default so it also shadows ui-settings-account's launcher if that row is
 * ever re-enabled (lowest renders).
 */
const SETTINGS_LAUNCHER_PRIORITY = -10

/** Required services. */
export const inject = ['slots', 'layout', 'locale', 'shortcuts', 'uiWorkspace', 'connection', 'uiSession']

/**
 * Register the sidebar occupant, its panel-icon factory, the leading seat, and the rail settings tile.
 * @param ctx - Client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ko, ja, es, fr, de, ru, pt }), 'moran-shell: dictionaries')
  const connection = ctx.get('connection') as ConnectionHandle
  const panels = createSnapshotStore<readonly SidebarPanelMetadata[]>([])
  const syncPanels = (): void => {
    panels.set(ctx.slots.entriesOfSlot('sidebar.panellist').map(({ options }) => {
      // The list registration requires an id; StoredEntry erases the slot kind.
      const id = options.id as MainPanelId
      return { id, order: options.order ?? 0, label: resolveSlotLabel(options.label) ?? id }
    }).sort((a, b) => a.order - b.order))
  }
  ctx.effect(() => ctx.slots.subscribe('sidebar.panellist', syncPanels), 'moran-shell: panel entries')
  ctx.effect(() => ctx.locale.subscribe(syncPanels), 'moran-shell: panel labels')

  const bridge = window.moran
  const account = createSnapshotStore<MoranAccountInfo | null>(null)
  if (bridge !== undefined) loadAccount(bridge, (value) => { account.set(value) })
  const appVersion = createSnapshotStore<string>(MORAN_APP_VERSION)
  bridge?.appVersion().then((value) => { appVersion.set(value) }, (error: unknown) => {
    // Keep the build-time copy: both come from apps/desktop/scripts/moran-app.mjs.
    console.error('moran-shell: app version bridge failed', error)
  })
  if (bridge !== undefined) watchTokenRejection(ctx, bridge)

  const injectProps = (): MoranShellInjected => ({
    startSession: () => { ctx.uiWorkspace.startSession() },
    toggleSidebar: () => { ctx.layout.toggleSidebar() },
    selectPanel: (id) => { ctx.layout.selectPanel(id) },
    reconnect: () => { connection.reconnect() },
    accountActions: bridge === undefined
      ? undefined
      : { signOut: () => bridge.signOut(), switchAccount: () => bridge.switchAccount() },
    hooks: { panels, shortcuts: ctx.shortcuts.catalog, connectionState: connection.state, account, appVersion },
  })
  ctx.slots.inject('sidebar', function* () {
    yield ctx.slots.registerFactory({
      name: 'sidebar.panel.icon', scope: 'root',
      children: { 'sidebar.panellist': { kind: 'list', scope: 'root' } },
    }, PanelIcon)
    yield ctx.slots.register({
      name: 'sidebar',
      locale: NS,
      children: SIDEBAR_CHILDREN,
      inject: injectProps,
    }, MoranSidebar)
  })
  ctx.slots.inject('settings.launcher', () => ctx.slots.register({
    name: 'settings.launcher',
    locale: NS,
    priority: SETTINGS_LAUNCHER_PRIORITY,
  }, SettingsLauncher))
  // 게이트웨이 402는 desktop-models가 `QUOTA`로 알린다. ui-chat이 새로 붙은 실패만 알림으로 내놓으므로 기록을 다시 읽어도 뜨지 않는다.
  ctx.slots.inject('shell.quota-notice', () => ctx.slots.register({
    name: 'shell.quota-notice',
    locale: NS,
    select: owner => owner.code === 'QUOTA' ? owner : null,
  }, BudgetCard))
  syncPanels()
}
