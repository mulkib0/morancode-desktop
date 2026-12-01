// @vitest-environment jsdom
/** The `sidebar.panel.icon` factory draws the one icon registered for the requested panel. */
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FactoryComponentPropsOf } from '@deepseek-ai/dsh-client-ui-slots'
import { PanelIcon } from '../src/client/PanelIcon.tsx'

afterEach(() => { cleanup() })

describe('PanelIcon', () => {
  it('renders only the requested panel at the caller size and selection state', () => {
    const renderSlot = vi.fn((_name: string, owner: { size: number; active: boolean }, extra: { only: string }) => (
      <span data-testid="icon">{`${extra.only}:${owner.size}:${owner.active}`}</span>
    ))
    const props = { id: 'schedules', size: 18, active: true, renderSlot } as never as FactoryComponentPropsOf<'sidebar.panel.icon'>
    render(<PanelIcon {...props} />)
    expect(screen.getByTestId('icon').textContent).toBe('schedules:18:true')
    expect(renderSlot).toHaveBeenCalledWith('sidebar.panellist', { size: 18, active: true }, { only: 'schedules' })
  })
})
