/**
 * 카드 동작을 Remote `literacyLesson`과 화면 서비스에 잇는다. 상태는 부를 때마다 projection에서 다시 읽는다.
 */

import type { RemoteResult } from '@deepseek-ai/dsh-typert-protocol'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type {
  LessonActivityRequest, LessonCardRequest, LessonSessionState,
} from '@morancode/literacy/types'
import type { LessonActions, LessonTab } from './registry.ts'

/** 카드 동작이 부르는 Remote 메서드. */
export interface LessonRemote {
  submitCard(request: LessonCardRequest): Promise<RemoteResult<LessonSessionState>>
  recordActivity(request: LessonActivityRequest): Promise<RemoteResult<LessonSessionState>>
}

/** `createLessonActions`가 받는 값. */
export interface LessonActionHost {
  /** Remote `literacyLesson`. */
  readonly remote: LessonRemote
  /** 대화 id. */
  readonly sessionId: SessionId
  /** 지금 수업 상태를 읽는다. 수업 대화가 아니면 `null` 또는 `undefined`. */
  readonly state: () => LessonSessionState | null | undefined
  /** 오른쪽 판 수업 탭을 연다. */
  readonly openTab: (tab: LessonTab) => void
  /** 작업 폴더 파일을 연다. */
  readonly openFile: (path: string) => void
  /** 입력창에 초안을 넣는다. */
  readonly draft: (text: string) => void
}

/**
 * 한 대화의 카드 동작을 만든다.
 * @param host - Remote와 화면 서비스.
 * @returns 카드 동작.
 */
export function createLessonActions(host: LessonActionHost): LessonActions {
  const { remote, sessionId } = host
  const record = async (activity: number, action: 'start' | 'complete'): Promise<boolean> =>
    (await remote.recordActivity({ sessionId, activity, action })).ok
  return {
    async submit(card) {
      const activity = host.state()?.activity
      if (activity === undefined || activity === null) return false
      return (await remote.submitCard({ sessionId, activity, card })).ok
    },
    async advance() {
      const state = host.state()
      if (state === null || state === undefined || state.activity === null) return false
      const current = state.activity
      if (!await record(current, 'complete')) return false
      return current >= state.binding.activities.length || await record(current + 1, 'start')
    },
    start: activity => record(activity, 'start'),
    openTab: host.openTab,
    openFile: host.openFile,
    draft: host.draft,
  }
}
