import type { ObservableSnapshot } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'

/** The registry face other plugins reach through `ctx.conversation.starts`. */
export interface ConversationStarts {
  /**
   * Claim one blank Session's start: while any claim holds, the shell renders
   * the Session header and the docked composer instead of the blank home Hero,
   * and the claiming plugin draws the start content itself (for example in
   * `conversation.input.dock`). Claims are counted per Session.
   * @param sessionId - Session whose blank start the caller draws.
   * @returns Disposer that releases this claim.
   */
  claim(sessionId: SessionId): () => void
  /**
   * Resolve whether a claim currently holds for one Session.
   * @param sessionId - Session to observe.
   * @returns Identity-stable store, `true` while at least one claim holds.
   */
  storeFor(sessionId: SessionId): ObservableSnapshot<boolean>
}
