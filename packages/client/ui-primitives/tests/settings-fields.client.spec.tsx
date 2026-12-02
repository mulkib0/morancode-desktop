// @vitest-environment jsdom

import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { SettingsChoiceField, SettingsSecretField, SettingsValueField } from '../src/settings-form/fields.tsx'

afterEach(cleanup)

const frame = {
  id: 'field',
  label: 'Command timeout',
  hint: 'How long one command may run.',
  overriddenLabel: 'Overridden',
  resetLabel: 'Reset to default',
  invalidLabel: 'Enter a number.',
  disabled: false,
  overridden: false,
  invalid: false,
}

describe('SettingsValueField', () => {
  it('stages every keystroke without writing', () => {
    const onEdit = vi.fn()
    render(<SettingsValueField {...frame} text="60000" onEdit={onEdit} onReset={vi.fn()} />)

    fireEvent.change(screen.getByLabelText('Command timeout'), { target: { value: '9000' } })

    expect(onEdit).toHaveBeenCalledWith('9000')
  })

  it('renders the staged text it is given rather than a draft of its own', () => {
    const { rerender } = render(<SettingsValueField {...frame} text="60000" onEdit={vi.fn()} onReset={vi.fn()} />)
    expect(screen.getByLabelText('Command timeout')).toHaveProperty('value', '60000')

    rerender(<SettingsValueField {...frame} text="9000" onEdit={vi.fn()} onReset={vi.fn()} />)

    expect(screen.getByLabelText('Command timeout')).toHaveProperty('value', '9000')
  })

  it('offers the reset only while an override would stand', () => {
    const onReset = vi.fn()
    const { rerender } = render(<SettingsValueField {...frame} text="9000" onEdit={vi.fn()} onReset={onReset} />)
    expect(screen.queryByRole('button', { name: 'Reset to default' })).toBeNull()

    rerender(<SettingsValueField {...frame} overridden text="9000" onEdit={vi.fn()} onReset={onReset} />)
    fireEvent.click(screen.getByRole('button', { name: 'Reset to default' }))

    expect(screen.getByText('Overridden')).toBeTruthy()
    expect(onReset).toHaveBeenCalledOnce()
  })

  it('replaces the hint with the reason an invalid draft cannot be saved', () => {
    render(<SettingsValueField {...frame} invalid text="soon" onEdit={vi.fn()} onReset={vi.fn()} />)

    expect(screen.getByText('Enter a number.')).toBeTruthy()
    expect(screen.queryByText('How long one command may run.')).toBeNull()
    expect(screen.getByLabelText('Command timeout').getAttribute('aria-invalid')).toBe('true')
  })

  it('hints a numeric keypad and renders a placeholder when asked', () => {
    render(
      <SettingsValueField
        {...frame}
        numeric
        placeholder="https://api.deepseek.com"
        text=""
        onEdit={vi.fn()}
        onReset={vi.fn()}
      />,
    )
    const input = screen.getByLabelText('Command timeout')

    expect(input.getAttribute('inputmode')).toBe('numeric')
    expect(input).toHaveProperty('placeholder', 'https://api.deepseek.com')
  })

  it('disables the control and its reset while the document is read-only', () => {
    render(<SettingsValueField {...frame} disabled overridden text="9000" onEdit={vi.fn()} onReset={vi.fn()} />)

    expect(screen.getByLabelText('Command timeout')).toHaveProperty('disabled', true)
    expect(screen.getByRole('button', { name: 'Reset to default' })).toHaveProperty('disabled', true)
  })
})

describe('SettingsSecretField', () => {
  const secret = {
    id: 'key',
    label: 'API key',
    hint: 'Stored outside the settings file.',
    disabled: false,
  }

  it('stages the draft and never renders it', () => {
    const onEdit = vi.fn()
    render(
      <SettingsSecretField
        {...secret}
        text=""
        configured={false}
        stateLabel="No key is configured."
        onEdit={onEdit}
      />,
    )
    const input = screen.getByLabelText('API key')

    fireEvent.change(input, { target: { value: 'ds-secret' } })

    expect(onEdit).toHaveBeenCalledWith('ds-secret')
    expect(input).toHaveProperty('type', 'password')
  })

  it('reports the configured state the Host holds', () => {
    const { rerender } = render(
      <SettingsSecretField
        {...secret}
        text=""
        configured={false}
        stateLabel="No key is configured."
        onEdit={vi.fn()}
      />,
    )
    expect(screen.getByText('No key is configured.')).toBeTruthy()

    rerender(
      <SettingsSecretField
        {...secret}
        text="ds-secret"
        configured
        stateLabel="A key is configured."
        onEdit={vi.fn()}
      />,
    )

    expect(screen.getByText('A key is configured.')).toBeTruthy()
    expect(screen.getByLabelText('API key')).toHaveProperty('value', 'ds-secret')
  })

  it('disables the control when it is told to', () => {
    render(
      <SettingsSecretField
        {...secret}
        disabled
        text=""
        configured
        stateLabel="A key is configured."
        onEdit={vi.fn()}
      />,
    )

    expect(screen.getByLabelText('API key')).toHaveProperty('disabled', true)
  })
})

describe('SettingsChoiceField', () => {
  const choices = [{ text: '60000', label: '1 min' }, { text: '120000', label: '2 min' }, { text: '300000', label: '5 min' }]
  const { invalid: _invalid, invalidLabel: _invalidLabel, ...base } = frame

  it('names its radio group by the label, checks the staged choice, and stages a picked one without writing', () => {
    const onEdit = vi.fn()
    render(<SettingsChoiceField {...base} choices={choices} text="120000" onEdit={onEdit} onReset={vi.fn()} />)

    const group = screen.getByRole('radiogroup', { name: 'Command timeout' })
    expect(group.getAttribute('aria-describedby')).toBe('field-hint')
    expect(screen.getByText('How long one command may run.').id).toBe('field-hint')
    expect(screen.getByRole('radio', { name: '2 min' }).getAttribute('aria-checked')).toBe('true')
    expect(screen.getAllByRole('radio').map(radio => radio.tabIndex)).toEqual([-1, 0, -1])
    fireEvent.click(screen.getByRole('radio', { name: '5 min' }))
    expect(onEdit).toHaveBeenCalledExactlyOnceWith('300000')
    expect(screen.queryByText('Overridden')).toBeNull()
  })

  it('moves the choice with the arrow keys, wrapping at both ends, and ignores other keys', () => {
    const onEdit = vi.fn()
    render(<SettingsChoiceField {...base} choices={choices} text="60000" onEdit={onEdit} onReset={vi.fn()} />)

    const first = screen.getByRole('radio', { name: '1 min' })
    fireEvent.keyDown(first, { key: 'ArrowLeft' })
    expect(onEdit).toHaveBeenLastCalledWith('300000')
    expect(document.activeElement).toBe(screen.getByRole('radio', { name: '5 min' }))
    fireEvent.keyDown(first, { key: 'ArrowUp' })
    fireEvent.keyDown(first, { key: 'ArrowRight' })
    expect(onEdit).toHaveBeenLastCalledWith('120000')
    fireEvent.keyDown(first, { key: 'ArrowDown' })
    fireEvent.keyDown(first, { key: 'Enter' })
    expect(onEdit).toHaveBeenCalledTimes(4)
  })

  it('lets the first choice take focus when none is staged, and offers the reset for an override', () => {
    const onReset = vi.fn()
    render(<SettingsChoiceField {...base} overridden choices={choices} text="" onEdit={vi.fn()} onReset={onReset} />)

    expect(screen.getAllByRole('radio').map(radio => radio.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false'])
    expect(screen.getAllByRole('radio').map(radio => radio.tabIndex)).toEqual([0, -1, -1])
    expect(screen.getByText('Overridden')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Reset to default' }))
    expect(onReset).toHaveBeenCalledOnce()
  })

  it('disables every choice and the reset on a read-only document', () => {
    render(<SettingsChoiceField {...base} disabled overridden choices={choices} text="60000" onEdit={vi.fn()} onReset={vi.fn()} />)

    expect(screen.getAllByRole('radio').every(radio => (radio as HTMLButtonElement).disabled)).toBe(true)
    expect(screen.getByRole('button', { name: 'Reset to default' })).toHaveProperty('disabled', true)
  })
})
