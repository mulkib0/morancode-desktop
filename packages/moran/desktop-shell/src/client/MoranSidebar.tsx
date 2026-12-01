/**
 * Occupant of the layout-owned `sidebar` slot in the 10번 layout: one grey
 * face holding a 52px icon rail and a 232px sidebar under a strip as tall as
 * the macOS traffic lights need (0px elsewhere). The sidebar toggle tops the
 * rail in both states, so collapsing never moves it. The
 * column is the rail alone while collapsed (ui-layout keeps a 52px track), so
 * only the sidebar part folds. Child seats ui-sidebar declared upstream
 * render in their 10번 places: brand mark and name (sidebar top),
 * the New Session HOC (rail), the workspace browser (the only scroller),
 * settings (rail, through the `settings.launcher` tile this package
 * registers) with the update badge on it, and footer actions in the status
 * row. `sidebar.panellist.actions` (panel pinning) is declared but not drawn.
 */
import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import { focusWithoutRing, isBehindModal, Menu, Tooltip, useModalLayer } from '@deepseek-ai/dsh-client-ui-primitives'
import type { SectionScroller, SidebarSectionHookContext } from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type { InjectFace, PropsLocale, PropsRenderFactories, PropsRenderSlots, PropsRuntime } from '@deepseek-ai/dsh-client-ui-slots'
import type { MoranShellInjected, MoranSidebarProps } from './contract.ts'
import { accountInitial } from './account.ts'
import { ShellIcon } from './icons.tsx'
import css from './MoranSidebar.module.css'

/** The workspace browser owns its scroller; nothing above it in the sidebar scrolls away first. */
const STATIC_SCROLLER: SectionScroller = { bindScrollerRef: () => {} }

/** Hook context handed to the `sidebar.workspaces` occupant on every render. */
const SECTION_HOOK_CONTEXT: SidebarSectionHookContext = { useSectionScroller: () => STATIC_SCROLLER }

type ShellTranslate = PropsLocale<'moran-shell'>['t']

/** Whether the page runs under the Windows Desktop caption row. */
function windowsTitlebar(): boolean {
  return document.documentElement.hasAttribute('data-windows-titlebar')
}

/**
 * One rail tile: a 36px button with a tooltip beside the rail.
 * @param props - accessible name, pressed/selected state, extra ARIA, and the glyph.
 * @returns the tile.
 */
function RailTile({ label, on, shortcutKeys, onClick, children, ...aria }: {
  label: string
  on?: boolean
  shortcutKeys?: readonly string[] | undefined
  onClick: () => void
  children: ReactNode
  'aria-expanded'?: boolean
  'aria-controls'?: string
  'aria-current'?: 'page' | undefined
  'aria-keyshortcuts'?: string | undefined
}) {
  return (
    <Tooltip label={label} shortcutKeys={shortcutKeys} delayMs={500} side={windowsTitlebar() ? 'bottom' : 'right'} portal>
      <button type="button" className={css.tile} data-on={on === true || undefined} aria-label={label} onClick={onClick} {...aria}>
        {children}
      </button>
    </Tooltip>
  )
}

/** The rail tile for one global panel; it subscribes only to its own selection state. */
function PanelTile({ id, label, usePanelInfo, selectPanel, renderFactorySlot }: {
  id: MainPanelId
  label: string
  selectPanel: MoranShellInjected['selectPanel']
} & Pick<PropsRuntime<'sidebar'>, 'usePanelInfo'> & PropsRenderFactories) {
  const active = usePanelInfo(info => info.activePanelId === id)
  return (
    <RailTile label={label} on={active} aria-current={active ? 'page' : undefined} onClick={() => { selectPanel(id) }}>
      {renderFactorySlot('sidebar.panel.icon', { id, size: 18, active })}
    </RailTile>
  )
}

/**
 * Avatar tile at the rail foot; opens sign-out and switch-account.
 * @param props - the account initial, Desktop actions, and copy.
 * @returns the avatar and its menu.
 */
function AccountTile({ initial, actions, t }: {
  initial: string
  actions: NonNullable<MoranShellInjected['accountActions']>
  t: ShellTranslate
}) {
  const [open, setOpen] = useState(false)
  const run = (action: 'switch' | 'signOut'): void => {
    setOpen(false)
    const result = action === 'switch' ? actions.switchAccount() : actions.signOut()
    // The shell shows its own confirmation and restarts on confirm; a rejection means the main process refused this frame.
    result.catch((error: unknown) => { console.error('moran-shell: account action failed', error) })
  }
  return (
    <Menu
      open={open}
      onClose={() => { setOpen(false) }}
      side="top"
      align="start"
      portal
      listClassName={css.accountMenu}
      autoFocus
      items={[
        { id: 'switch', label: t('account.switch') },
        { id: 'signOut', label: t('account.signOut') },
      ]}
      onSelect={(id) => { run(id === 'switch' ? 'switch' : 'signOut') }}
      anchor={(
        <Tooltip label={t('account.menu')} delayMs={500} side="right" portal disabled={open}>
          <button type="button" className={css.tile} aria-label={t('account.menu')} aria-haspopup="menu" aria-expanded={open}
            data-on={open || undefined} onClick={() => { setOpen(value => !value) }}>
            <span className={css.avatar} aria-hidden="true">{initial}</span>
          </button>
        </Tooltip>
      )}
    />
  )
}

type StatusRowProps =
  Pick<InjectFace<MoranShellInjected>, 'useConnectionState' | 'useAppVersion' | 'reconnect'>
  & PropsRenderSlots<'sidebar.footer.action'>
  & { readonly t: ShellTranslate }

/** Connection state, footer actions, and the app version: the 32px row above the account. */
function StatusRow({ useConnectionState, useAppVersion, reconnect, renderSlot, t }: StatusRowProps) {
  const state = useConnectionState(value => value)
  const version = useAppVersion(value => value)
  const tone = state === 'disconnected' ? 'error' : state === 'connecting' ? 'warning' : 'ok'
  const label = state === 'disconnected'
    ? t('connection.disconnected')
    : state === 'connecting' ? t('connection.connecting') : t('connection.connected')
  const status = (
    <>
      <i className={css.statusDot} data-tone={tone} aria-hidden="true" />
      <span>{label}</span>
    </>
  )
  return (
    <div className={css.statusRow}>
      {state === 'disconnected'
        ? (
          <Tooltip label={t('connection.reconnect')} delayMs={300} side="top" portal>
            <button type="button" className={css.status} data-tone={tone} onClick={() => { reconnect() }}>{status}</button>
          </Tooltip>
        )
        // Before the first outcome the row reads as connected: the frame only renders after boot connected once.
        : <span className={css.status} data-tone={tone} role="status">{status}</span>}
      <span className={css.footerActions}>{renderSlot('sidebar.footer.action', { wide: true })}</span>
      <span className={css.badge}>{t('version.badge', { version })}</span>
    </div>
  )
}

/**
 * Render the sidebar column.
 * @param props - Layout owner state, declared child renderers, injected callbacks, and the locale seat.
 * @returns the sidebar element tree.
 */
export function MoranSidebar(props: MoranSidebarProps) {
  const {
    collapsed, width, drawer, startSession, toggleSidebar, selectPanel, reconnect, accountActions,
    usePanels, useShortcuts, useConnectionState, useAccount, useAppVersion, usePanelInfo, useRemoteAccess, t, renderSlot, renderFactorySlot,
  } = props
  const panels = usePanels(snapshot => snapshot)
  const account = useAccount(value => value)
  const toggleShortcut = useShortcuts(rows => rows.find(row => row.id === 'sidebar.left.toggle'))
  const newShortcut = useShortcuts(rows => rows.find(row => row.id === 'session.new'))
  const activePanelId = usePanelInfo(info => info.activePanelId)
  const canStartSession = useRemoteAccess('session/create')
  const sideId = useId()
  const windows = windowsTitlebar()
  const toggleLabel = collapsed ? t('toggle.open') : t('toggle.collapse')
  // The face keeps its expanded width while the track folds to the rail, so
  // the column clips the sidebar instead of reflowing it mid-slide.
  const expandedWidth = useRef(width)
  if (drawer || !collapsed) expandedWidth.current = width

  const column = useRef<HTMLDivElement>(null)
  useModalLayer(column, drawer && !collapsed, toggleSidebar)
  // Closing with focus inside the folding part returns focus to the control that reopens it.
  const lastFocus = useRef<Element | null>(null)
  useLayoutEffect(() => {
    const root = column.current
    if (!collapsed || root === null || lastFocus.current === null || lastFocus.current !== document.activeElement) return
    if (!root.querySelector(`[id="${sideId}"]`)?.contains(lastFocus.current)
      && !lastFocus.current.hasAttribute('data-sidebar-toggle')) return
    const opener = root.querySelector<HTMLElement>('[data-sidebar-workspaces] button')
    if (opener != null && !isBehindModal(opener)) focusWithoutRing(opener, { preventScroll: true })
  }, [collapsed, sideId])

  const toggle = (
    <Tooltip label={toggleLabel} shortcutKeys={toggleShortcut?.keys} delayMs={500} side={windows ? 'bottom' : 'right'} portal>
      <button
        type="button"
        data-sidebar-toggle=""
        data-modal-autofocus={drawer || undefined}
        className={css.stripButton}
        aria-label={toggleLabel}
        aria-keyshortcuts={toggleShortcut?.aria}
        aria-expanded={!collapsed}
        aria-controls={sideId}
        onClick={() => { toggleSidebar() }}
      >
        <ShellIcon name="panel" size={16} />
      </button>
    </Tooltip>
  )

  const openWorkspaces = (): void => {
    if (collapsed) toggleSidebar()
    else if (activePanelId !== null) selectPanel(null)
    else toggleSidebar()
  }

  return (
    <div
      ref={column}
      className={css.root}
      style={{ width: expandedWidth.current } satisfies CSSProperties}
      data-moran-shell=""
      data-collapsed={collapsed || undefined}
      data-drawer={drawer || undefined}
      role={drawer && !collapsed ? 'dialog' : undefined}
      aria-modal={drawer && !collapsed ? true : undefined}
      aria-label={drawer && !collapsed ? t('sidebar.label') : undefined}
      data-shortcut-modal={drawer && !collapsed ? 'sidebar' : undefined}
      onFocusCapture={(event) => { lastFocus.current = event.target }}
    >
      {/* Under the macOS traffic lights at (21, 21) the strip clears them; elsewhere it is empty and 0px tall. */}
      <div className={css.strip} data-window-drag="" />

      <nav className={css.rail} aria-label={t('rail.label')}>
        <span className={css.slot} data-window-drag="">{toggle}</span>
        {canStartSession && renderSlot('sidebar.session.action', { wide: false }, {
          children: (
            <RailTile label={t('session.new')} shortcutKeys={newShortcut?.keys} aria-keyshortcuts={newShortcut?.aria}
              onClick={() => { startSession() }}>
              <ShellIcon name="plus" size={18} />
            </RailTile>
          ),
        })}
        <span data-sidebar-workspaces="" className={css.tileSeat}>
          <RailTile label={t('workspaces')} on={!collapsed} aria-expanded={!collapsed} aria-controls={sideId} onClick={openWorkspaces}>
            <ShellIcon name="folder" size={18} />
          </RailTile>
        </span>
        {panels.length > 0 && (
          <div className={css.panels} role="group" aria-label={t('panels.label')}>
            {panels.map(({ id, label }) => (
              <PanelTile key={id} id={id} label={label} usePanelInfo={usePanelInfo} selectPanel={selectPanel}
                renderFactorySlot={renderFactorySlot} />
            ))}
          </div>
        )}
        <span className={css.spacer} />
        <span className={css.settingsSeat}>
          {renderSlot('sidebar.settings', { wide: false })}
          <span className={css.badgeSeat}>{renderSlot('sidebar.toggle.badge', {})}</span>
        </span>
        {account !== null && accountActions !== undefined && (
          <span className={css.slot}>
            <AccountTile initial={accountInitial(account)} actions={accountActions} t={t} />
          </span>
        )}
      </nav>

      <aside id={sideId} className={css.side} aria-label={t('sidebar.label')} {...{ inert: collapsed ? '' : undefined }}>
        <div className={css.wordmark} data-window-drag="">
          {renderSlot('sidebar.brand.mark', { size: 24 })}
          {renderSlot('sidebar.brand.name', {})}
        </div>
        <div className={css.workspaces}>
          {renderSlot('sidebar.workspaces', {
            wide: true,
            expandSidebar: () => { if (collapsed) toggleSidebar() },
          }, { hookContext: SECTION_HOOK_CONTEXT })}
        </div>
        <StatusRow
          useConnectionState={useConnectionState} useAppVersion={useAppVersion} reconnect={reconnect} renderSlot={renderSlot} t={t}
        />
        {account !== null && (
          <div className={css.whoami}>
            <span className={css.name}>{account.name ?? account.username}</span>
            <span className={css.badge}>{account.role === 'teacher' ? t('role.teacher') : t('role.student')}</span>
          </div>
        )}
      </aside>
    </div>
  )
}
