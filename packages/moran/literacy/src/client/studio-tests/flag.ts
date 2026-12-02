/**
 * 시험 대화의 답 짚기 상태. 대화마다 하나씩, 짚은 AI 답(메시지 id)마다 판정 결과와 '시험 문장으로 남기기' 상태를 둔다.
 * 판정은 Host(`literacyCheck/flagAnswer`)가 하고 그 기록은 시험 대화의 세션 사건으로 남는다. 이 상태는 화면용이라
 * 대화를 다시 열면 사라진다(카드를 다시 보려면 다시 짚는다).
 */

import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { MessageId } from '@deepseek-ai/dsh-llm/brand'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { AddTestRequest, FlagAnswerRequest, FlaggedAnswer } from '@morancode/literacy/types'

/** 짚기 상태가 부르는 Remote 메서드. */
export interface FlagRemote {
  /** 답을 지침과 견준다. */
  flagAnswer(request: FlagAnswerRequest): Promise<RemoteResult<FlaggedAnswer>>
  /** 시험 문장을 더한다. */
  addTest(request: AddTestRequest): Promise<RemoteResult<number>>
}

/** '시험 문장으로 남기기' 상태. */
export type KeepState = 'idle' | 'saving' | 'kept' | 'failed'

/** 짚은 답 하나. */
export type FlagEntry =
  /** 판정을 기다린다. */
  | { readonly status: 'checking' }
  /** 판정했다. */
  | { readonly status: 'ready'; readonly answer: FlaggedAnswer; readonly keep: KeepState }
  /** 판정을 받지 못했다. `code`는 Remote 실패 코드. */
  | { readonly status: 'failed'; readonly code: string }

/** 대화 하나의 짚기 상태. */
export interface FlagStore {
  /** 짚은 답들. */
  readonly entries: SnapshotStore<ReadonlyMap<MessageId, FlagEntry>>
  /**
   * 답을 짚는다. 판정을 기다리는 중이면 아무것도 하지 않는다.
   * @param messageId - 짚은 AI 답.
   */
  flag(messageId: MessageId): Promise<void>
  /**
   * 짚은 답을 시험 문장으로 남긴다.
   * @param messageId - 짚은 AI 답.
   * @param fallbackExpect - 판정기가 기대 문장을 고르지 못했을 때 쓸 기대(화면 언어).
   */
  keep(messageId: MessageId, fallbackExpect: string): Promise<void>
}

/**
 * 대화 하나의 짚기 상태를 만든다.
 * @param remote - Remote 메서드.
 * @param sessionId - 시험 대화.
 * @returns 짚기 상태.
 */
export function createFlagStore(remote: FlagRemote, sessionId: SessionId): FlagStore {
  const entries = createSnapshotStore<ReadonlyMap<MessageId, FlagEntry>>(new Map(), { flush: 'sync' })
  const put = (messageId: MessageId, entry: FlagEntry): void => {
    entries.set(new Map(entries.getSnapshot()).set(messageId, entry))
  }
  return {
    entries,
    async flag(messageId) {
      if (entries.getSnapshot().get(messageId)?.status === 'checking') return
      put(messageId, { status: 'checking' })
      const result = await remote.flagAnswer({ sessionId, messageId })
      put(messageId, result.ok ? { status: 'ready', answer: result.value, keep: 'idle' } : { status: 'failed', code: result.error.code })
    },
    async keep(messageId, fallbackExpect) {
      const entry = entries.getSnapshot().get(messageId)
      if (entry?.status !== 'ready' || entry.keep === 'saving' || entry.keep === 'kept') return
      put(messageId, { ...entry, keep: 'saving' })
      const { answer } = entry
      const result = await remote.addTest({ lessonId: answer.lessonId, say: answer.say, expect: answer.verdict.expect ?? fallbackExpect })
      put(messageId, { ...entry, keep: result.ok ? 'kept' : 'failed' })
    },
  }
}

/**
 * 대화마다 짚기 상태를 하나씩 둔다.
 * @param remote - Remote 메서드.
 * @returns 대화 id로 짚기 상태를 꺼내는 함수.
 */
export function createFlagStores(remote: FlagRemote): (sessionId: SessionId) => FlagStore {
  const stores = new Map<SessionId, FlagStore>()
  return (sessionId) => {
    let store = stores.get(sessionId)
    if (store === undefined) {
      store = createFlagStore(remote, sessionId)
      stores.set(sessionId, store)
    }
    return store
  }
}
