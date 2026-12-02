/**
 * Claimed starts: how a plugin that draws its own start content for a blank
 * Session keeps the shell from covering it with the blank home Hero.
 *
 * The shell cannot read the plugins that would know (the dependency runs
 * plugin → ui-conversation), so a claimant pushes here and the header and
 * main panel read their own Session's store. Other Sessions keep the Hero.
 */

import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ConversationStarts } from './contract/conversation-starts.ts'

/** The per-session claimed-start registry (one instance per plugin fiber). */
export class ConversationStartRegistry implements ConversationStarts {
  private readonly stores = new Map<SessionId, SnapshotStore<boolean>>()
  private readonly counts = new Map<SessionId, number>()

  /** @inheritdoc */
  claim(sessionId: SessionId): () => void {
    this.adjust(sessionId, 1)
    let released = false
    return () => {
      if (released) return
      released = true
      this.adjust(sessionId, -1)
    }
  }

  /** @inheritdoc */
  storeFor(sessionId: SessionId): SnapshotStore<boolean> {
    const existing = this.stores.get(sessionId)
    if (existing !== undefined) return existing
    const created = createSnapshotStore(false)
    this.stores.set(sessionId, created)
    return created
  }

  private adjust(sessionId: SessionId, delta: number): void {
    const count = (this.counts.get(sessionId) ?? 0) + delta
    if (count === 0) this.counts.delete(sessionId)
    else this.counts.set(sessionId, count)
    const store = this.storeFor(sessionId)
    if (store.getSnapshot() !== count > 0) store.set(count > 0)
  }
}
