// @vitest-environment jsdom
/** The shell page as the Plugins page renders it: its one-liner, its limits phrase, its two choice rows, and what a save does. */

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { bindSnapshotSelector } from '@deepseek-ai/dsh-client-test-runtime'
import { createSnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SettingsFieldState, SettingsFormShell } from '@deepseek-ai/dsh-client-ui-primitives'
import { ShellCard, type ShellCardProps } from '../src/client/ShellCard.tsx'
import type { ShellCardState } from '../src/client/shell-card-controller.ts'
import { en } from '../src/client/locales.ts'

afterEach(cleanup)

const t = (key: keyof typeof en, params: Record<string, string> = {}) =>
  en[key].replace(/\{(\w+)\}/g, (_match, name: string) => params[name] ?? `{${name}}`)

const settled: SettingsFormShell = { available: true, writable: true, dirty: false, invalid: false, saving: false, failed: false }

function field(text: string, rest: Partial<SettingsFieldState> = {}): SettingsFieldState {
  return { text, overridden: false, invalid: false, ...rest }
}

function renderCard(state: Partial<ShellCardState> = {}, view: 'summary' | 'value' | 'page' = 'page') {
  const store = createSnapshotStore<ShellCardState>({
    ...settled, timeoutMs: field('60000'), maxOutputBytes: field('64000'), ...state,
  })
  const actions = { edit: vi.fn(), resetField: vi.fn(), save: vi.fn(), discard: vi.fn() }
  const props = { ...actions, view, t, useShellCard: bindSnapshotSelector(store) } as ShellCardProps
  render(<ShellCard {...props} />)
  return actions
}

describe('ShellCard', () => {
  it('renders its one-liner alone in the summary view', () => {
    renderCard({}, 'summary')

    expect(document.body.textContent).toBe(en.description)
    expect(screen.queryByRole('radiogroup')).toBeNull()
  })

  it('states both limits in the units people read in the value view, and nothing while a limit is unset', () => {
    renderCard({ timeoutMs: field('120000'), maxOutputBytes: field('64000') }, 'value')
    expect(document.body.textContent).toBe('2 min · 64 KB')
    cleanup()

    renderCard({ timeoutMs: field('1500'), maxOutputBytes: field('1000000') }, 'value')
    expect(document.body.textContent).toBe('1500 ms · 1 MB')
    cleanup()

    renderCard({ timeoutMs: field('45000'), maxOutputBytes: field('700') }, 'value')
    expect(document.body.textContent).toBe('45 s · 700 B')
    cleanup()

    renderCard({ timeoutMs: field(''), maxOutputBytes: field('64000') }, 'value')
    expect(document.body.textContent).toBe('')
  })

  it('says the plugin is not loaded in place of its fields while its namespace is unavailable', () => {
    renderCard({ available: false })

    expect(screen.getByRole('status').textContent).toBe(en.unavailable)
    expect(screen.queryByRole('radiogroup')).toBeNull()
  })

  it('shows its fields at once on its page, without a title of its own', () => {
    renderCard()

    expect(screen.getByRole('radiogroup', { name: en.timeoutMs })).toBeTruthy()
    expect(screen.getByRole('radiogroup', { name: en.maxOutputBytes })).toBeTruthy()
    expect(screen.queryByText(en.title)).toBeNull()
    // The offered choices read in minutes and kilobytes; the stored value is the checked one.
    expect(screen.getAllByRole('radio').map(radio => radio.textContent)).toEqual([
      '30 s', '1 min', '2 min', '5 min', '10 min', '30 min', '16 KB', '32 KB', '64 KB', '128 KB', '256 KB', '1 MB',
    ])
    expect(screen.getByRole('radio', { name: '1 min' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getByRole('radio', { name: '64 KB' }).getAttribute('aria-checked')).toBe('true')
  })

  it('stages an edit instead of writing it', () => {
    const actions = renderCard()

    fireEvent.click(screen.getByRole('radio', { name: '5 min' }))

    expect(actions.edit).toHaveBeenCalledWith('timeoutMs', '300000')
    expect(actions.save).not.toHaveBeenCalled()
  })

  it('offers the reset for an overridden field only, and addresses each field separately', () => {
    const actions = renderCard({ maxOutputBytes: field('64000', { overridden: true }) })

    // One badge and one reset: the timeout is still inherited.
    expect(screen.getAllByText(en.overridden)).toHaveLength(1)
    fireEvent.click(screen.getByRole('radio', { name: '128 KB' }))
    fireEvent.click(screen.getByRole('button', { name: en.reset }))

    expect(actions.edit).toHaveBeenCalledWith('maxOutputBytes', '128000')
    expect(actions.resetField).toHaveBeenCalledWith('maxOutputBytes')
    cleanup()

    // A stored value outside the offered choices stays visible as its own checked choice, in order.
    const timeout = renderCard({ timeoutMs: field('9000', { overridden: true }) })
    expect(screen.getAllByRole('radio').slice(0, 2).map(radio => radio.textContent)).toEqual(['9 s', '30 s'])
    expect(screen.getByRole('radio', { name: '9 s' }).getAttribute('aria-checked')).toBe('true')
    fireEvent.click(screen.getByRole('button', { name: en.reset }))
    expect(timeout.resetField).toHaveBeenCalledWith('timeoutMs')
  })

  it('keeps the save inert until something is staged, offers no discard, and writes the staged edits when saved', () => {
    renderCard()
    expect(screen.getByRole('button', { name: en.save })).toHaveProperty('disabled', true)
    expect(screen.getAllByRole('button')).toHaveLength(1)
    cleanup()

    const actions = renderCard({ dirty: true, timeoutMs: field('9000', { overridden: true }) })
    fireEvent.click(screen.getByRole('button', { name: en.save }))

    expect(actions.save).toHaveBeenCalledOnce()
    expect(actions.discard).not.toHaveBeenCalled()
  })

  it('drops the staged edits when it leaves the page', () => {
    const actions = renderCard({ dirty: true })
    expect(actions.discard).not.toHaveBeenCalled()

    cleanup()

    expect(actions.discard).toHaveBeenCalledOnce()
  })

  it('blocks the save while a stored draft is invalid, reports a save in flight, and a save the deployment refused', () => {
    renderCard({ dirty: true, invalid: true, timeoutMs: field('soon', { invalid: true }) })
    expect(screen.getByRole('button', { name: en.save })).toHaveProperty('disabled', true)
    // A draft no choice matches leaves the row unchecked rather than inventing a choice for it.
    expect(screen.getAllByRole('radio').slice(0, 6).every(radio => radio.getAttribute('aria-checked') === 'false')).toBe(true)
    cleanup()

    renderCard({ dirty: true, saving: true })
    expect(screen.getByRole('button', { name: en.saving })).toHaveProperty('disabled', true)
    cleanup()

    renderCard({ dirty: true, failed: true })
    expect(screen.getByText(en.saveFailed)).toBeTruthy()
    expect(screen.getByRole('radiogroup', { name: en.timeoutMs })).toBeTruthy()
  })

  it('says the document is read-only and disables its controls', () => {
    renderCard({ writable: false })

    expect(screen.getByRole('status')).toHaveProperty('textContent', en.readOnly)
    expect(screen.getAllByRole('radio').every(radio => (radio as HTMLButtonElement).disabled)).toBe(true)
  })
})
