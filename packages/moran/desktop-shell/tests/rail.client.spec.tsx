// @vitest-environment jsdom
/** Rail, strip, status row, and account behaviour of the 10번 sidebar occupant. */
import type { ReactNode } from 'react'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MainPanelId } from '@deepseek-ai/dsh-client-ui-layout/client'
import type { MoranAccountInfo } from '../src/client/account.ts'
import type { MoranSettingsLauncherProps, MoranSidebarProps } from '../src/client/contract.ts'
import { ko, type MoranShellKey } from '../src/client/locales.ts'
import { MoranSidebar } from '../src/client/MoranSidebar.tsx'
import { SettingsLauncher } from '../src/client/SettingsLauncher.tsx'

afterEach(() => { cleanup() })

function t(key: MoranShellKey, params?: Record<string, string>): string {
  return ko[key].replace(/\{(\w+)\}/g, (_m, name: string) => params?.[name] ?? '')
}

const ACCOUNT: MoranAccountInfo = { name: '모란 선생님', role: 'teacher', username: 'moran', organization: null }

interface Options {
  collapsed?: boolean
  drawer?: boolean
  activePanelId?: MainPanelId | null
  panels?: { id: MainPanelId; order: number; label: string }[]
  connection?: 'connected' | 'connecting' | 'disconnected' | undefined
  account?: MoranAccountInfo | null
  withActions?: boolean
  canStart?: boolean
}

function setup(options: Options = {}) {
  const actions = {
    startSession: vi.fn(), toggleSidebar: vi.fn(), selectPanel: vi.fn(), reconnect: vi.fn(),
    signOut: vi.fn(async () => 'cancelled' as const), switchAccount: vi.fn(async () => 'cancelled' as const),
  }
  const rendered: string[] = []
  const renderSlot = (name: string, _owner: object, extra?: { children?: ReactNode }): ReactNode => {
    rendered.push(name)
    return extra?.children ?? <span data-slot={name} />
  }
  const props = {
    collapsed: options.collapsed ?? false,
    width: 284,
    drawer: options.drawer ?? false,
    startSession: actions.startSession,
    toggleSidebar: actions.toggleSidebar,
    selectPanel: actions.selectPanel,
    reconnect: actions.reconnect,
    accountActions: options.withActions === false ? undefined : { signOut: actions.signOut, switchAccount: actions.switchAccount },
    usePanels: <R,>(select: (value: Options['panels'] & object) => R) => select(options.panels ?? []),
    useShortcuts: <R,>(select: (rows: []) => R) => select([]),
    useConnectionState: <R,>(select: (value: Options['connection']) => R) => select('connection' in options ? options.connection : 'connected'),
    useAccount: <R,>(select: (value: MoranAccountInfo | null) => R) => select(options.account === undefined ? ACCOUNT : options.account),
    useAppVersion: <R,>(select: (value: string) => R) => select('1.0.051'),
    usePanelInfo: <R,>(select: (info: { activePanelId: MainPanelId | null }) => R) =>
      select({ activePanelId: options.activePanelId ?? null }),
    useRemoteAccess: () => options.canStart ?? true,
    t,
    renderSlot,
    renderFactorySlot: () => <span data-factory="" />,
  }
  const view = render(<MoranSidebar {...(props as never as MoranSidebarProps)} />)
  return { actions, rendered, view }
}

describe('MoranSidebar rail', () => {
  it('orders the rail as sidebar toggle, New Session, workspaces, panels, settings, account', () => {
    const { rendered } = setup({ panels: [{ id: 'schedules' as MainPanelId, order: 0, label: '예약 작업' }] })
    const rail = screen.getByRole('navigation', { name: '기본 탐색' })
    const names = within(rail).getAllByRole('button').map(button => button.getAttribute('aria-label'))
    expect(names).toEqual(['사이드바 닫기', '새 대화', '작업 폴더', '예약 작업', '계정 메뉴'])
    expect(rendered.indexOf('sidebar.session.action')).toBeLessThan(rendered.indexOf('sidebar.settings'))
    // The brand mark leads the sidebar's name row instead of the rail.
    expect(rendered.indexOf('sidebar.brand.mark')).toBe(rendered.indexOf('sidebar.brand.name') - 1)
    expect(rendered).toEqual(expect.arrayContaining([ 'sidebar.workspaces', 'sidebar.toggle.badge', 'sidebar.footer.action',
    ]))
    // Panel pinning is not part of the 10번 layout.
    expect(rendered).not.toContain('sidebar.panellist.actions')
  })

  it('starts a New Session through the HOC seat', () => {
    const { actions } = setup()
    fireEvent.click(screen.getByRole('button', { name: '새 대화' }))
    expect(actions.startSession).toHaveBeenCalledOnce()
  })

  it('hides New Session when the access snapshot forbids creating Sessions', () => {
    const { rendered } = setup({ canStart: false })
    expect(screen.queryByRole('button', { name: '새 대화' })).toBeNull()
    expect(rendered).not.toContain('sidebar.session.action')
  })

  it('opens the closed sidebar from the workspaces tile', () => {
    const { actions } = setup({ collapsed: true })
    const tile = screen.getByRole('button', { name: '작업 폴더' })
    expect(tile.getAttribute('aria-expanded')).toBe('false')
    fireEvent.click(tile)
    expect(actions.toggleSidebar).toHaveBeenCalledOnce()
    expect(actions.selectPanel).not.toHaveBeenCalled()
  })

  it('returns to the Conversation from a global panel before folding the sidebar', () => {
    const { actions } = setup({ activePanelId: 'schedules' as MainPanelId })
    fireEvent.click(screen.getByRole('button', { name: '작업 폴더' }))
    expect(actions.selectPanel).toHaveBeenCalledWith(null)
    expect(actions.toggleSidebar).not.toHaveBeenCalled()
  })

  it('folds the open sidebar from the workspaces tile when the Conversation shows', () => {
    const { actions } = setup()
    const tile = screen.getByRole('button', { name: '작업 폴더' })
    expect(tile.hasAttribute('data-on')).toBe(true)
    fireEvent.click(tile)
    expect(actions.toggleSidebar).toHaveBeenCalledOnce()
  })

  it('selects a global panel from its tile and marks the active one', () => {
    const { actions } = setup({ panels: [{ id: 'schedules' as MainPanelId, order: 0, label: '예약 작업' }], activePanelId: 'schedules' as MainPanelId })
    const tile = screen.getByRole('button', { name: '예약 작업' })
    expect(tile.getAttribute('aria-current')).toBe('page')
    fireEvent.click(tile)
    expect(actions.selectPanel).toHaveBeenCalledWith('schedules')
  })

  it('toggles the sidebar from the top of the rail in both states', () => {
    const open = setup()
    const closer = screen.getByRole('button', { name: '사이드바 닫기' })
    expect(closer.closest('nav')?.firstElementChild?.contains(closer)).toBe(true)
    fireEvent.click(closer)
    expect(open.actions.toggleSidebar).toHaveBeenCalledOnce()
    cleanup()
    const closed = setup({ collapsed: true })
    const opener = screen.getByRole('button', { name: '사이드바 열기' })
    expect(opener.closest('nav')?.firstElementChild?.contains(opener)).toBe(true)
    fireEvent.click(opener)
    expect(closed.actions.toggleSidebar).toHaveBeenCalledOnce()
  })

  it('makes the folded sidebar inert', () => {
    setup({ collapsed: true })
    expect(screen.getByRole('complementary', { hidden: true }).hasAttribute('inert')).toBe(true)
  })

  it('becomes a modal dialog while the drawer is open', () => {
    setup({ drawer: true })
    expect(screen.getByRole('dialog', { name: '작업 폴더 사이드바' }).getAttribute('aria-modal')).toBe('true')
  })
})

describe('MoranSidebar status and account', () => {
  it('shows the connection state and app version', () => {
    setup()
    expect(screen.getByRole('status').textContent).toBe('연결됨')
    expect(screen.getByText('v1.0.051')).toBeTruthy()
  })

  it('offers a reconnect while disconnected', () => {
    const { actions } = setup({ connection: 'disconnected' })
    const button = screen.getByRole('button', { name: '연결 끊김' })
    fireEvent.click(button)
    expect(actions.reconnect).toHaveBeenCalledOnce()
  })

  it('reads as reconnecting while the loop retries', () => {
    setup({ connection: 'connecting' })
    expect(screen.getByRole('status').textContent).toBe('다시 연결 중')
  })

  it('draws the name, role, and avatar initial', () => {
    setup()
    expect(screen.getByText('모란 선생님')).toBeTruthy()
    expect(screen.getByText('교사')).toBeTruthy()
    expect(screen.getByRole('button', { name: '계정 메뉴' }).textContent).toBe('모')
  })

  it('falls back to the user id and the student badge', () => {
    setup({ account: { name: null, role: 'student', username: 'kim', organization: null } })
    expect(screen.getByText('kim')).toBeTruthy()
    expect(screen.getByText('학생')).toBeTruthy()
    expect(screen.getByRole('button', { name: '계정 메뉴' }).textContent).toBe('k')
  })

  it('draws neither avatar nor name row without window.moran', () => {
    setup({ account: null, withActions: false })
    expect(screen.queryByRole('button', { name: '계정 메뉴' })).toBeNull()
    expect(screen.queryByText('교사')).toBeNull()
  })

  it('switches account and signs out from the avatar menu', async () => {
    const { actions } = setup()
    fireEvent.click(screen.getByRole('button', { name: '계정 메뉴' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: '계정 전환' }))
    expect(actions.switchAccount).toHaveBeenCalledOnce()
    fireEvent.click(screen.getByRole('button', { name: '계정 메뉴' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: '로그아웃' }))
    expect(actions.signOut).toHaveBeenCalledOnce()
  })

  it('logs a refused account action instead of throwing', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    const { actions } = setup()
    actions.signOut.mockRejectedValueOnce(new Error('untrusted sender'))
    fireEvent.click(screen.getByRole('button', { name: '계정 메뉴' }))
    fireEvent.click(await screen.findByRole('menuitem', { name: '로그아웃' }))
    await act(async () => { await Promise.resolve() })
    expect(error).toHaveBeenCalledWith('moran-shell: account action failed', expect.any(Error))
    error.mockRestore()
  })
})

describe('SettingsLauncher', () => {
  it('opens settings and reads as selected while they are open', () => {
    const openSettings = vi.fn()
    const props = { wide: false, settingsOpen: false, openSettings, openOnboarding: vi.fn(), t } as never as MoranSettingsLauncherProps
    const view = render(<SettingsLauncher {...props} />)
    const gear = screen.getByRole('button', { name: '설정' })
    expect(gear.hasAttribute('data-on')).toBe(false)
    fireEvent.click(gear)
    expect(openSettings).toHaveBeenCalledWith()
    view.rerender(<SettingsLauncher {...{ ...props, settingsOpen: true }} />)
    expect(screen.getByRole('button', { name: '설정' }).hasAttribute('data-on')).toBe(true)
  })
})
