/**
 * Composer blocks: the one way another plugin stops a session's input.
 *
 * The composer cannot read the plugins that would know — the dependency runs
 * ui-model-selection → ui-conversation, never back — so a blocker pushes here and the
 * bar reads its own session's store. A block carries the localized reason it
 * exists, because the plugin that raised it owns that copy; the composer only
 * knows how to render an inert textarea with a placeholder, exactly as it
 * already does for a session with no workspace.
 *
 * This is an affordance, not enforcement: the Host refuses a prompt it cannot
 * route regardless of what any client disables.
 */

import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { ComposerBlock, ComposerBlocks, ComposerPlaceholders, ComposerRefusals } from '../contract/composer-blocks.ts'

/** The per-session composer-block registry (one instance per plugin fiber). */
export class ComposerBlockRegistry implements ComposerBlocks {
  private readonly stores = new Map<SessionId, SnapshotStore<ComposerBlock | undefined>>()

  /** @inheritdoc */
  set(sessionId: SessionId, block: ComposerBlock | undefined): void {
    const store = this.storeFor(sessionId)
    const current = store.getSnapshot()
    if (current?.reason === block?.reason) return
    store.set(block)
  }

  /** @inheritdoc */
  storeFor(sessionId: SessionId): SnapshotStore<ComposerBlock | undefined> {
    const existing = this.stores.get(sessionId)
    if (existing !== undefined) return existing
    const created = createSnapshotStore<ComposerBlock | undefined>(undefined)
    this.stores.set(sessionId, created)
    return created
  }

  /** @inheritdoc */
  forget(sessionId: SessionId): void {
    this.stores.delete(sessionId)
  }
}

/** The per-session composer-placeholder registry (one instance per plugin fiber). */
export class ComposerPlaceholderRegistry implements ComposerPlaceholders {
  private readonly stores = new Map<SessionId, SnapshotStore<string | undefined>>()

  /** @inheritdoc */
  set(sessionId: SessionId, text: string | undefined): void {
    const store = this.storeFor(sessionId)
    if (store.getSnapshot() !== text) store.set(text)
  }

  /** @inheritdoc */
  storeFor(sessionId: SessionId): SnapshotStore<string | undefined> {
    const existing = this.stores.get(sessionId)
    if (existing !== undefined) return existing
    const created = createSnapshotStore<string | undefined>(undefined)
    this.stores.set(sessionId, created)
    return created
  }
}

/** The prompt-refusal claim registry (one instance per plugin fiber). */
export class ComposerRefusalRegistry implements ComposerRefusals {
  private readonly counts = new Map<string, number>()
  /** @inheritdoc */
  readonly claimed = createSnapshotStore<ReadonlySet<string>>(new Set())

  /** @inheritdoc */
  claim(reason: string): () => void {
    this.counts.set(reason, (this.counts.get(reason) ?? 0) + 1)
    this.publish()
    let held = true
    return () => {
      if (!held) return
      held = false
      const left = (this.counts.get(reason) ?? 1) - 1
      if (left === 0) this.counts.delete(reason)
      else this.counts.set(reason, left)
      this.publish()
    }
  }

  private publish(): void {
    this.claimed.set(new Set(this.counts.keys()))
  }
}
