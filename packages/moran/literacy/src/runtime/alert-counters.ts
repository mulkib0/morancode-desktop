/**
 * 알림 셈을 세션 사건에서 접는 Host 전용 projection `literacyAlertCounters`. 앱을 다시 켜도 '답만 거듭 요구' 횟수와
 * 오래 멈춤 타이머가 처음부터 세지 않게, 런타임은 기억 대신 이 상태를 읽는다. Client view는 없다.
 *
 * 크기: 활동 수(수업이 정한다)만큼의 횟수와 시각 하나.
 * @module @morancode/literacy/runtime/alert-counters
 */

import type { ProjectionDefinition } from '@deepseek-ai/dsh-session-projection'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import { z, type ZodType } from 'zod'

/** projection 키. */
export const ALERT_COUNTERS_KEY = 'literacyAlertCounters'

/** 수업 대화의 알림 셈. 수업 대화가 아니면 `null`. */
export interface AlertCountersState {
  /** 학생이 마지막으로 말하거나 카드를 남긴 시각(Unix ms). 그 전이면 수업에 묶인 시각. 오래 멈춤은 여기서부터 잰다. */
  readonly lastStudentAt: number
  /** `lastStudentAt` 뒤에 오래 멈춤 알림을 이미 냈는지. 낸 뒤에는 학생이 다시 움직일 때까지 타이머를 걸지 않는다. */
  readonly idleRaised: boolean
  /** 활동 번호(시작 전이면 `"0"`)마다 '답만 달라'를 센 수. */
  readonly answerDemands: Readonly<Record<string, number>>
}

const stateSchema: ZodType<AlertCountersState | null> = z.object({
  lastStudentAt: z.number(),
  idleRaised: z.boolean(),
  answerDemands: z.record(z.string(), z.number().int().min(0)),
}).nullable()

/**
 * '답만 달라' 셈의 열쇠.
 * @param activity - 활동 번호. 시작한 활동이 없으면 `null`.
 * @returns `answerDemands`의 열쇠.
 */
export function answerDemandKey(activity: number | null): string {
  return String(activity ?? 0)
}

/**
 * 사건 하나를 접는다.
 * @param state - 앞 상태. 수업 대화가 아니면 `null`.
 * @param event - 다음 사건.
 * @returns 다음 상태. 관계없는 사건이면 같은 참조.
 */
export function applyAlertCounterEvent(state: AlertCountersState | null, event: SessionEvent): AlertCountersState | null {
  if (event.type === 'literacy/lesson-bound') return state ?? { lastStudentAt: event.time, idleRaised: false, answerDemands: {} }
  if (state === null) return state
  switch (event.type) {
    case 'user/message':
      return event.data.source.kind === 'user' ? { ...state, lastStudentAt: event.time, idleRaised: false } : state
    case 'literacy/card':
      return { ...state, lastStudentAt: event.time, idleRaised: false }
    case 'literacy/answer-demand': {
      const key = answerDemandKey(event.data.activity)
      return { ...state, answerDemands: { ...state.answerDemands, [key]: (state.answerDemands[key] ?? 0) + 1 } }
    }
    case 'literacy/alert':
      return event.data.kind === 'idle' ? { ...state, idleRaised: true } : state
    default:
      return state
  }
}

/** projection 정의. 세션 머리에서는 늘 `null`로 시작하고 `literacy/lesson-bound`가 상태를 연다. */
export const alertCountersDefinition = {
  key: ALERT_COUNTERS_KEY,
  stateSchema,
  init: () => null,
  apply: applyAlertCounterEvent,
  stateVersion: 1,
} satisfies ProjectionDefinition<typeof ALERT_COUNTERS_KEY, AlertCountersState | null>
