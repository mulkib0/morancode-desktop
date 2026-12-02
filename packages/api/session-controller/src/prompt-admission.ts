/**
 * Prompt admission policies: Host plugins that own a Session rule (for example a lesson that
 * locks its composer) refuse new prompts for that Session where the Session controller admits them.
 * @module @deepseek-ai/dsh-api-session-controller/prompt-admission
 */

import type { MessageSource } from '@deepseek-ai/dsh-llm'
import type { Session } from '@deepseek-ai/dsh-session'
import { RemoteError } from '@deepseek-ai/dsh-typert-protocol'

/** One prompt a caller asks a Session to admit, as an admission policy sees it. */
export interface PromptAdmissionRequest {
  /** Session that would receive the prompt. */
  readonly session: Session
  /** Message source the accepted prompt would record: `user` for new content, `retry` for an empty continuation. */
  readonly source: MessageSource
}

/** Why a policy refuses one prompt. */
export interface PromptRefusal {
  /** Stable machine-routable reason owned by the policy, such as `literacy/composer-locked`. */
  readonly reason: string
  /** Guidance shown to the person who sent the prompt, written in the policy's product language. */
  readonly message: string
}

/**
 * Decide whether one Session admits one prompt. Runs synchronously before attachment admission
 * and again immediately before the prompt enters the Agent inbox; a thrown error refuses the prompt.
 * @param request - Session and message source of the prompt.
 * @returns a refusal, or undefined to admit.
 */
export type PromptAdmissionPolicy = (request: PromptAdmissionRequest) => PromptRefusal | undefined

/** Registered admission policies, consulted in registration order. */
export class PromptAdmission {
  private readonly policies = new Set<{ readonly policy: PromptAdmissionPolicy }>()

  /**
   * Add one policy.
   * @param policy - decision for every later prompt.
   * @returns the disposer that removes exactly this registration.
   */
  add(policy: PromptAdmissionPolicy): () => void {
    const entry = { policy }
    this.policies.add(entry)
    return () => { this.policies.delete(entry) }
  }

  /**
   * Refuse a prompt when any policy refuses it.
   * @param request - Session and message source of the prompt.
   * @throws `RemoteError` `session/prompt-refused` carrying the first refusal's message and reason.
   */
  check(request: PromptAdmissionRequest): void {
    for (const { policy } of this.policies) {
      const refusal = policy(request)
      if (refusal === undefined) continue
      throw new RemoteError('session/prompt-refused', refusal.message, { sessionId: request.session.id, reason: refusal.reason })
    }
  }
}
