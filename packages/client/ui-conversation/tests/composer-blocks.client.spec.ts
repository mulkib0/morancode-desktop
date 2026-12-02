import { describe, expect, it, vi } from 'vitest'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import { ComposerBlockRegistry, ComposerPlaceholderRegistry, ComposerRefusalRegistry } from '../src/client/input/blocks.ts'

const SESSION = 'blocked-session' as SessionId

describe('ComposerBlockRegistry', () => {
  it('republishes only when the copy changes', () => {
    const registry = new ComposerBlockRegistry()
    const listener = vi.fn()
    const store = registry.storeFor(SESSION)
    store.subscribe(listener)

    registry.set(SESSION, { reason: 'select a model first' })
    expect(store.getSnapshot()).toEqual({ reason: 'select a model first' })
    expect(listener).toHaveBeenCalledTimes(1)

    // Identical copy: no publication at all.
    registry.set(SESSION, { reason: 'select a model first' })
    expect(listener).toHaveBeenCalledTimes(1)

    registry.set(SESSION, undefined)
    expect(store.getSnapshot()).toBeUndefined()

    registry.forget(SESSION)
    expect(registry.storeFor(SESSION).getSnapshot()).toBeUndefined()
  })
})

describe('ComposerPlaceholderRegistry', () => {
  it('republishes only when the text changes and clears with undefined', () => {
    const registry = new ComposerPlaceholderRegistry()
    const listener = vi.fn()
    const store = registry.storeFor(SESSION)
    expect(registry.storeFor(SESSION)).toBe(store)
    store.subscribe(listener)
    registry.set(SESSION, 'What would a student say?')
    registry.set(SESSION, 'What would a student say?')
    expect(store.getSnapshot()).toBe('What would a student say?')
    expect(listener).toHaveBeenCalledTimes(1)
    registry.set(SESSION, undefined)
    expect(store.getSnapshot()).toBeUndefined()
    expect(listener).toHaveBeenCalledTimes(2)
  })
})

describe('ComposerRefusalRegistry', () => {
  it('holds a reason while any claim on it is held, and a released claim releases once', () => {
    const registry = new ComposerRefusalRegistry()
    const first = registry.claim('lesson/paused')
    const second = registry.claim('lesson/paused')
    expect(registry.claimed.getSnapshot().has('lesson/paused')).toBe(true)
    first()
    first()
    expect(registry.claimed.getSnapshot().has('lesson/paused')).toBe(true)
    second()
    expect(registry.claimed.getSnapshot().size).toBe(0)
  })
})
