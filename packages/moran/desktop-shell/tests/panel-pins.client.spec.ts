/** In-memory pin choices of the rail's panel tiles. */
import { describe, expect, it, vi } from 'vitest'
import { FIXED_PANEL_ID, PanelPins } from '../src/client/panel-pins.ts'

describe('panel pins', () => {
  it('starts with every panel pinned and unpins and pins one at a time', () => {
    const pins = new PanelPins()
    const listener = vi.fn()
    pins.unpinned.subscribe(listener)
    expect(pins.unpinned.getSnapshot()).toEqual([])
    pins.setPinned('schedules', false)
    pins.setPinned('usage', false)
    expect(pins.unpinned.getSnapshot()).toEqual(['schedules', 'usage'])
    pins.setPinned('schedules', true)
    expect(pins.unpinned.getSnapshot()).toEqual(['usage'])
    expect(listener).toHaveBeenCalledTimes(3)
  })

  it('keeps the snapshot when a request changes nothing', () => {
    const pins = new PanelPins()
    pins.setPinned('schedules', false)
    const before = pins.unpinned.getSnapshot()
    pins.setPinned('schedules', false)
    pins.setPinned('usage', true)
    expect(pins.unpinned.getSnapshot()).toBe(before)
  })

  it('never unpins the Plugins panel', () => {
    const pins = new PanelPins()
    pins.setPinned(FIXED_PANEL_ID, false)
    expect(pins.unpinned.getSnapshot()).toEqual([])
  })
})
