import type { SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/** Why one session's composer is inert. */
export interface ComposerBlock {
  /** Localized placeholder owned by the plugin that raised the block. */
  readonly reason: string
}

/** The registry face other plugins reach through `ctx.conversation.placeholders`. */
export interface ComposerPlaceholders {
  /**
   * Set or clear this session's composer placeholder. A live composer shows it
   * instead of its own default text; the Hero, a missing Workspace, and a raised
   * block keep their own placeholders.
   * @param sessionId - Session whose composer is affected.
   * @param text - Localized placeholder owned by the caller, or undefined to clear it.
   */
  set(sessionId: SessionId, text: string | undefined): void
  /**
   * Resolve the observable placeholder for one Session.
   * @param sessionId - Session to observe.
   * @returns Identity-stable placeholder store.
   */
  storeFor(sessionId: SessionId): SnapshotStore<string | undefined>
}

/** The registry face other plugins reach through `ctx.conversation.refusals`. */
export interface ComposerRefusals {
  /**
   * Claim a Host prompt-refusal reason (`session/prompt-refused` details `reason`) whose
   * localized explanation the caller shows itself. While any claim on a reason is held, the
   * composer does not announce that refusal in its own failure toast; other refusals keep it.
   * @param reason - Refusal reason the caller presents.
   * @returns Disposer that releases this claim.
   */
  claim(reason: string): () => void
  /** Reasons with at least one held claim. */
  readonly claimed: SnapshotStore<ReadonlySet<string>>
}

/** The registry face other plugins reach through `ctx.conversation.blocks`. */
export interface ComposerBlocks {
  /**
   * Raise or clear this session's block.
   * @param sessionId - Session whose composer is affected.
   * @param block - Block to raise, or undefined to clear it.
   */
  set(sessionId: SessionId, block: ComposerBlock | undefined): void
  /**
   * Resolve the observable block state for one Session.
   * @param sessionId - Session to observe.
   * @returns Identity-stable block store.
   */
  storeFor(sessionId: SessionId): SnapshotStore<ComposerBlock | undefined>
  /**
   * Drop one Session's store.
   * @param sessionId - Session being released.
   */
  forget(sessionId: SessionId): void
}
