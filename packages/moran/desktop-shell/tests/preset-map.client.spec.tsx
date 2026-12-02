// @vitest-environment jsdom
/** The agent-preset mode map keeps every action of the section it shadows: default, help, viewer, and Creator mode. */
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { AgentPresetSectionState } from '@deepseek-ai/dsh-client-ui-agent-preset/client'
import type { MoranPresetMapProps } from '../src/client/contract.ts'
import { en } from '../src/client/locales.ts'
import { PresetMap } from '../src/client/PresetMap.tsx'

afterEach(() => { cleanup(); vi.restoreAllMocks() })

const COMPOSITIONS: Record<string, string> = {
  standard: "- id: a\n  name: '@deepseek-ai/dsh-tool-fs'\n- id: b\n  name: '@deepseek-ai/dsh-tool-web'",
  cordis: "- id: a\n  name: '@deepseek-ai/dsh-tool-fs'\n- id: b\n  name: '@deepseek-ai/dsh-tool-web'\n- id: c\n  name: '@deepseek-ai/dsh-tool-cordis'",
  ptc: "- id: a\n  name: '@deepseek-ai/dsh-tool-fs'\n- id: b\n  name: '@deepseek-ai/dsh-tool-executor-ptc'",
  minimal: "- id: a\n  name: '@deepseek-ai/dsh-tool-fs'",
  mine: "- id: a\n  name: '@deepseek-ai/dsh-tool-fs'\n- id: b\n  name: '@deepseek-ai/dsh-tool-web'",
}

/** The help reader the shadowed section's face hands over: shipped presets have an entry, the dialog names its page. */
function guide() {
  return {
    find: vi.fn((id: string, trust: string) => trust === 'system' && id !== 'odd'
      ? { name: 'presetStandardName', intro: 'guideStandardIntro', explanation: 'guideStandardExplanation', usage: 'guideStandardUsage' } as const
      : undefined),
    Dialog: ({ guide: entry, initialPage, onClose }: { guide: { name: string }; initialPage: string; onClose: () => void }) =>
      <div role="dialog" aria-label={`${entry.name} ${initialPage}`}><button type="button" onClick={onClose}>close</button></div>,
    trapTab: vi.fn(),
  }
}

const ROSTER: AgentPresetSectionState['rows'] = [
  { id: 'standard', isDefault: true }, { id: 'ptc', isDefault: false }, { id: 'minimal', isDefault: false },
  { id: 'cordis', isDefault: false }, { id: 'mine', name: 'Mine', isDefault: false },
]

function setup({ rows = ROSTER, codingTools = true, creator = true, read = async (id: string) => COMPOSITIONS[id] }: {
  rows?: AgentPresetSectionState['rows']
  codingTools?: boolean
  creator?: boolean
  read?: (id: string) => Promise<string | undefined>
} = {}) {
  const store = createSnapshotStore<AgentPresetSectionState>({ status: 'ready', error: null, saving: false, rows, view: null })
  const developerTools = createSnapshotStore(codingTools)
  const actions = {
    load: vi.fn(async () => {}),
    view: vi.fn(async (id: string) => { store.set({ ...store.getSnapshot(), view: { id, title: id, content: COMPOSITIONS[id] ?? '' } }) }),
    closeView: vi.fn(() => { store.set({ ...store.getSnapshot(), view: null }) }),
    makeDefault: vi.fn(async () => {}),
    startCreatorDraft: vi.fn(),
    readComposition: vi.fn(read),
    close: vi.fn(),
    guide: guide(),
  }
  const props = {
    ...actions,
    ...(creator ? {} : { startCreatorDraft: undefined }),
    useAgentPresetSection: <R,>(select: (value: AgentPresetSectionState) => R) => select(store.getSnapshot()),
    useDeveloperTools: <R,>(select: (value: boolean) => R) => select(developerTools.getSnapshot()),
    resolveText: (text: { readonly en: string }) => text.en,
    mapText: (key: keyof typeof en) => en[key],
    t: (key: string) => key,
  }
  const view = render(<PresetMap {...(props as never as MoranPresetMapProps)} />)
  const rerender = () => { view.rerender(<PresetMap {...(props as never as MoranPresetMapProps)} />) }
  return { ...actions, store, developerTools, rerender }
}

function point(id: string): HTMLButtonElement {
  const found = document.querySelector<HTMLButtonElement>(`[data-agent-preset-id="${id}"]`)
  if (found === null) throw new Error(`no point for ${id}`)
  return found
}

describe('PresetMap', () => {
  it('places each preset by its composition under the four axis labels', async () => {
    setup()
    const map = screen.getByRole('group', { name: 'nav' })
    for (const key of ['presetMap.axMore', 'presetMap.axLess', 'presetMap.axDirect', 'presetMap.axCode'] as const) {
      expect(within(map).getByText(en[key])).toBeTruthy()
    }
    await waitFor(() => { expect(map.querySelectorAll('[data-agent-preset-id]')).toHaveLength(5) })
    expect(point('ptc').style.left).toBe('60%')
    expect(point('cordis').style.top).toBe('14%')
    expect(point('minimal').style.top).toBe('86%')
    expect(point('standard').style.left).toBe('14%')
    // Mine counts the same as Standard, so it steps aside instead of covering it.
    expect(point('mine').style.left).toBe('30%')
  })

  it('shows the new-chat default first and makes another preset the default from its detail', async () => {
    const actions = setup()
    await waitFor(() => { expect(point('standard').getAttribute('aria-pressed')).toBe('true') })
    expect(point('standard').getAttribute('aria-label')).toBe('presetStandardName · inUse')
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('presetStandardName')
    expect(screen.getByText('inUse')).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'setDefault' })).toBeNull()

    fireEvent.click(point('mine'))
    expect(point('mine').getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('Mine')
    expect(screen.getByText('noDescription')).toBeTruthy()
    // A preset of one's own has no shipped help.
    expect(screen.queryByRole('button', { name: 'modeExplanation: Mine' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'setDefault' }))
    expect(actions.makeDefault).toHaveBeenCalledWith('mine')
  })

  it('opens the shipped help on either page through the face\'s reader, and the composition viewer', async () => {
    const actions = setup()
    fireEvent.click(screen.getByRole('button', { name: 'howToUse: presetStandardName' }))
    expect(screen.getByRole('dialog', { name: 'presetStandardName usage' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'close' }))
    expect(screen.queryByRole('dialog')).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'modeExplanation: presetStandardName' }))
    expect(screen.getByRole('dialog', { name: 'presetStandardName explanation' })).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'close' }))
    expect(actions.guide.find).toHaveBeenCalledWith('standard', 'system')

    fireEvent.click(screen.getByRole('button', { name: 'view: presetStandardName' }))
    expect(actions.view).toHaveBeenCalledWith('standard')
    actions.rerender()
    const viewer = screen.getByRole('dialog', { name: 'view · presetStandardName' })
    expect(viewer.querySelector('pre')?.textContent).toBe(COMPOSITIONS.standard)
    fireEvent.keyDown(viewer, { key: 'Tab' })
    expect(actions.guide.trapTab).toHaveBeenCalledOnce()
    fireEvent.keyDown(viewer, { key: 'Escape' })
    expect(actions.closeView).toHaveBeenCalled()
  })

  it('starts Creator mode and closes settings, and offers it only with a flow and the cordis preset', () => {
    const actions = setup()
    fireEvent.click(screen.getByRole('button', { name: 'creatorDraft' }))
    expect(actions.startCreatorDraft).toHaveBeenCalledOnce()
    expect(actions.close).toHaveBeenCalledOnce()
    cleanup()
    setup({ creator: false })
    expect(screen.queryByRole('button', { name: 'creatorDraft' })).toBeNull()
    cleanup()
    setup({ rows: ROSTER.filter(row => row.id !== 'cordis') })
    expect(screen.queryByRole('button', { name: 'creatorDraft' })).toBeNull()
  })

  it('leaves PTC and Minimal off the map while Coding Tools are off', async () => {
    setup({ codingTools: false })
    await waitFor(() => { expect(document.querySelectorAll('[data-agent-preset-id]')).toHaveLength(3) })
    expect(document.querySelector('[data-agent-preset-id="ptc"]')).toBeNull()
    expect(document.querySelector('[data-agent-preset-id="minimal"]')).toBeNull()
  })

  it('lists a preset whose composition could not be read below the map, still pickable', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    setup({ read: async id => id === 'mine' ? undefined : id === 'ptc' ? Promise.reject(new Error('gone')) : COMPOSITIONS[id] })
    const map = screen.getByRole('group', { name: 'nav' })
    await waitFor(() => { expect(within(map.parentElement!.parentElement!).getAllByRole('button', { name: 'Mine' })).toHaveLength(1) })
    expect(map.querySelector('[data-agent-preset-id="mine"]')).toBeNull()
    expect(map.querySelector('[data-agent-preset-id="ptc"]')).toBeNull()
    fireEvent.click(point('mine'))
    expect(screen.getByRole('heading', { level: 3 }).textContent).toBe('Mine')
  })

  it('reads each composition once even when the roster reloads', async () => {
    const actions = setup()
    await waitFor(() => { expect(actions.readComposition).toHaveBeenCalledTimes(5) })
    act(() => { actions.store.set({ ...actions.store.getSnapshot(), rows: [...ROSTER] }) })
    actions.rerender()
    expect(actions.readComposition).toHaveBeenCalledTimes(5)
  })

  it('names a broken preset and still lets its declaration be read', async () => {
    const actions = setup({ rows: [{ id: 'standard', isDefault: true }, { id: 'odd', name: 'Odd', isDefault: false, broken: 'missing plugin' }] })
    fireEvent.click(await waitFor(() => point('odd')))
    expect(screen.getByRole('alert').textContent).toBe('brokenBadge missing plugin')
    expect(screen.queryByRole('button', { name: 'setDefault' })).toBeNull()
    fireEvent.click(screen.getByRole('button', { name: 'view: Odd' }))
    expect(actions.view).toHaveBeenCalledWith('odd')
  })

  it('loads the roster on mount and closes the viewer on unmount', () => {
    const actions = setup()
    expect(actions.load).toHaveBeenCalledOnce()
    cleanup()
    expect(actions.closeView).toHaveBeenCalledOnce()
  })
})
