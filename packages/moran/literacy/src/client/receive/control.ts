/**
 * 학생 받기 창들의 상태와 동작: 수업 추가 확인 창, 수업 코드 창, 열기 실패 알림. '수업 추가'는 열린 수업이면 Host가 추가 ·
 * 내려받기 · 수업 대화 열기를 한 번에 하고(`openReceivedLesson`), 열리기 전 수업이면 추가만 기록한다.
 */

import type { RemoteResult } from '@deepseek-ai/dsh-api-remotes/client'
import { createSnapshotStore, type SnapshotStore } from '@deepseek-ai/dsh-client-store'
import type { SessionId } from '@deepseek-ai/dsh-session/types'
import type { RemoteFailure } from '@deepseek-ai/dsh-typert-protocol'
import type { DeploymentId, DeploySchedule, InboxItem, ReceivedLessonOpened } from '@morancode/literacy/types'

/** 받기 창이 부르는 Remote. */
export interface ReceiveRemote {
  /** 받은 수업을 추가하고 새 수업 대화를 연다(`literacyDeploy`). */
  openReceivedLesson(deploymentId: DeploymentId): Promise<RemoteResult<ReceivedLessonOpened>>
  /** 추가만 기록한다(`literacyClassroom`). */
  addLesson(deploymentId: DeploymentId): Promise<RemoteResult<InboxItem>>
  /** 수업 코드를 등록한다(`literacyClassroom`). */
  redeemCode(code: string): Promise<RemoteResult<InboxItem>>
}

/** 받기 창 상태. `opened`는 열 때마다 늘어 입력을 비운다. */
export type ReceiveState =
  | { readonly kind: 'closed'; readonly opened: number }
  /** 수업 추가 확인 창. */
  | { readonly kind: 'confirm'; readonly opened: number; readonly item: InboxItem; readonly schedule: DeploySchedule }
  /** 수업 코드 창. */
  | { readonly kind: 'code'; readonly opened: number; readonly schedule: DeploySchedule }
  /** 허브 '시작'이 수업을 열지 못했다. */
  | { readonly kind: 'failed'; readonly opened: number; readonly error: RemoteFailure }

/** 받기 창 상태와 동작. */
export interface ReceiveControl {
  /** 창 상태. */
  readonly state: SnapshotStore<ReceiveState>
  /**
   * 수업 추가 확인 창을 연다.
   * @param item - 받은 수업.
   * @param schedule - 교시 표.
   */
  review(item: InboxItem, schedule: DeploySchedule): void
  /**
   * 수업 코드 창을 연다.
   * @param schedule - 교시 표.
   */
  enterCode(schedule: DeploySchedule): void
  /**
   * 수업 코드를 등록하고 그 수업의 확인 창으로 넘어간다.
   * @param code - 넣은 코드.
   * @returns 실패. 성공이면 `null`.
   */
  redeem(code: string): Promise<RemoteFailure | null>
  /**
   * 확인 창의 '수업 추가'. 열린 수업이면 첫 수업 대화를 연다.
   * @param item - 받은 수업.
   * @returns 실패. 성공이면 `null`.
   */
  add(item: InboxItem): Promise<RemoteFailure | null>
  /**
   * 추가한 수업의 새 수업 대화를 연다(허브 '시작'). 실패하면 알림 창을 연다.
   * @param deploymentId - 받은 배포.
   */
  start(deploymentId: DeploymentId): Promise<void>
  /** 창을 닫는다. */
  close(): void
}

/** 받기 동작이 쓰는 것. */
export interface ReceiveHost {
  /** 받기 Remote. */
  readonly remote: ReceiveRemote
  /** 연 수업 대화로 옮긴다. */
  readonly openSession: (sessionId: SessionId) => void
  /** 받은 수업 목록이 바뀐 뒤 허브를 다시 읽는다. */
  readonly changed: () => void
}

/**
 * 받기 창 상태를 만든다.
 * @param host - Remote · 대화 열기 · 허브 다시 읽기.
 * @returns 상태와 동작.
 */
export function createReceiveControl(host: ReceiveHost): ReceiveControl {
  const state = createSnapshotStore<ReceiveState>({ kind: 'closed', opened: 0 }, { flush: 'sync' })
  const next = (): number => state.getSnapshot().opened + 1
  const open = async (deploymentId: DeploymentId): Promise<RemoteFailure | null> => {
    const result = await host.remote.openReceivedLesson(deploymentId)
    if (!result.ok) return result.error
    host.changed()
    host.openSession(result.value.sessionId)
    return null
  }
  const close = (): void => { state.set({ kind: 'closed', opened: state.getSnapshot().opened }) }
  return {
    state,
    review(item, schedule) { state.set({ kind: 'confirm', opened: next(), item, schedule }) },
    enterCode(schedule) { state.set({ kind: 'code', opened: next(), schedule }) },
    async redeem(code) {
      const now = state.getSnapshot()
      if (now.kind !== 'code') return null
      const result = await host.remote.redeemCode(code)
      if (!result.ok) return result.error
      host.changed()
      state.set({ kind: 'confirm', opened: next(), item: result.value, schedule: now.schedule })
      return null
    },
    async add(item) {
      if (item.locked) {
        const result = await host.remote.addLesson(item.deploymentId)
        if (!result.ok) return result.error
        host.changed()
        close()
        return null
      }
      const error = await open(item.deploymentId)
      if (error === null) close()
      return error
    },
    async start(deploymentId) {
      const error = await open(deploymentId)
      if (error !== null) state.set({ kind: 'failed', opened: next(), error })
    },
    close,
  }
}
