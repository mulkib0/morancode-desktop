/** Props composition of the MoRan sidebar shell, its window-chrome seat, and its settings launcher. */
import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type {
  InjectFace, PropsLocale, PropsRenderFactories, PropsRenderSlots, PropsRuntime,
} from '@deepseek-ai/dsh-client-ui-slots'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { SidebarPanelMetadata } from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { ShortcutCatalogEntry } from '@deepseek-ai/dsh-client-shortcuts/client'
import type { ConnectionState } from '@deepseek-ai/dsh-client-connection/client'
import type { QuotaNoticeOwnerProps } from '@deepseek-ai/dsh-client-ui-chat/client'
import type { MoranAccountInfo, MoranDesktopApi } from './account.ts'
import type { MoranShellKey } from './locales.ts'

declare module '@deepseek-ai/dsh-client-ui-slots' {
  interface LocaleNamespaceMap {
    /** MoRan sidebar shell controls. */
    'moran-shell': MoranShellKey
  }
}

/** Registrant-private callbacks and sources shared by the sidebar, its leading seat, and the rail settings launcher. */
export type MoranShellInjected = {
  /** Start a New Session through the Workspace UI's shared action (current Session Workspace, then recent Workspace). */
  startSession: () => void
  /** Toggle the sidebar column through the layout service. */
  toggleSidebar: () => void
  /** Select a global panel, or return to the Conversation with null. */
  selectPanel: (id: MainPanelId | null) => void
  /** Ask the Connection loop to reconnect now. */
  reconnect: () => void
  /** Sign-out and switch-account actions of the Desktop shell; undefined in browsers. */
  accountActions: Pick<MoranDesktopApi, 'signOut' | 'switchAccount'> | undefined
  /** Reactive sources bound to selector hooks. */
  hooks: {
    panels: ObservableSnapshot<readonly SidebarPanelMetadata[]>
    shortcuts: ObservableSnapshot<readonly ShortcutCatalogEntry[]>
    connectionState: ObservableSnapshot<ConnectionState | undefined>
    /** The run's account; null in browsers and until the Desktop bridge answers. */
    account: ObservableSnapshot<MoranAccountInfo | null>
    /** Display app version (`1.0.051`): the Desktop shell's answer once the bridge responds, else the build-time copy. */
    appVersion: ObservableSnapshot<string>
  }
}

/** Child seats this shell declares; the same set ui-sidebar declares upstream (tests/slot-contract.spec.ts compares them). */
export type MoranShellChildSlot =
  | 'sidebar.brand.mark'
  | 'sidebar.brand.name'
  | 'sidebar.toggle.badge'
  | 'sidebar.panellist.actions'
  | 'sidebar.workspaces'
  | 'sidebar.settings'
  | 'sidebar.footer.action'
  | 'sidebar.session.action'

/** Full props of the `sidebar` occupant. */
export type MoranSidebarProps =
  PropsRuntime<'sidebar'>
  & PropsRenderSlots<MoranShellChildSlot>
  & PropsRenderFactories
  & InjectFace<MoranShellInjected>
  & PropsLocale<'moran-shell'>

/** Full props of the rail settings launcher (`settings.launcher`, declared by ui-settings-general). */
export type MoranSettingsLauncherProps =
  PropsRuntime<'settings.launcher'>
  & PropsLocale<'moran-shell'>

/** Props of the budget exhausted card: the claimed `QUOTA` notice and the locale seat. */
export type MoranBudgetCardProps =
  PropsRuntime<'shell.quota-notice'>
  & { matched: QuotaNoticeOwnerProps }
  & PropsLocale<'moran-shell'>
