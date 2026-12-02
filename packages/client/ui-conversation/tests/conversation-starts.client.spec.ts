import { describe, expect, it, vi } from 'vitest'
import { SessionId } from '@deepseek-ai/dsh-session/types'
import { ConversationStartRegistry } from '../src/client/conversation-starts.ts'

const A = SessionId('start-a')
const B = SessionId('start-b')

describe('ConversationStartRegistry', () => {
  it('holds a start while any claim holds, per Session, and releases each claim once', () => {
    const starts = new ConversationStartRegistry()
    const store = starts.storeFor(A)
    expect(starts.storeFor(A)).toBe(store)
    expect(store.getSnapshot()).toBe(false)
    const listener = vi.fn()
    store.subscribe(listener)
    const first = starts.claim(A)
    const second = starts.claim(A)
    expect(store.getSnapshot()).toBe(true)
    expect(listener).toHaveBeenCalledTimes(1)
    expect(starts.storeFor(B).getSnapshot()).toBe(false)
    first()
    first()
    expect(store.getSnapshot()).toBe(true)
    second()
    expect(store.getSnapshot()).toBe(false)
    expect(listener).toHaveBeenCalledTimes(2)
  })
})
