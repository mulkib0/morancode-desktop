/**
 * 수업 대화 사건을 서버 계약의 중계 사건(`RelayEvent`)으로 바꾼다. 순수 함수다.
 * 보는 범위(`watch`)와 상관없이 단계와 알림은 늘 올라가고, 이정표는 서버 계약에 있는 종류만 올라간다.
 * @module @morancode/literacy/runtime/relay
 */

import type { SessionEvent } from '@deepseek-ai/dsh-session'
import type { ClassAlert, ClassMilestone, RelayEvent } from '../classroom/model.ts'
import type { BoundActivity, LessonAlert, LessonCard, LessonSessionState } from './model.ts'

/** 중계 사건 본문(`clientEventId` · `at`을 뺀 것). */
type RelayBody = RelayEvent extends infer E ? E extends RelayEvent ? Omit<E, 'clientEventId' | 'at'> : never : never

/**
 * 막 남긴 세션 사건 하나를 중계 사건으로 바꾼다.
 * @param state - 사건을 접은 뒤의 수업 상태.
 * @param event - 막 남긴 사건.
 * @param sessionId - 세션 id(`clientEventId` 앞머리).
 * @returns 올릴 사건. 올리지 않는 사건이면 `undefined`.
 */
export function relayEventOf(state: LessonSessionState, event: SessionEvent, sessionId: string): RelayEvent | undefined {
  const body = relayBodyOf(state, event)
  return body === undefined ? undefined : { ...body, clientEventId: `${sessionId}:${event.seq}`, at: new Date(event.time).toISOString() }
}

function relayBodyOf(state: LessonSessionState, event: SessionEvent): RelayBody | undefined {
  const activityId = (order: number): string => (state.binding.activities[order - 1] as BoundActivity).id
  const current = state.activity === null ? null : activityId(state.activity)
  switch (event.type) {
    case 'literacy/stage':
      return { type: 'stage', stage: state.stage, activityId: current }
    case 'literacy/activity':
      return event.data.action === 'start'
        ? { type: 'stage', stage: state.stage, activityId: activityId(event.data.activity) }
        : { type: 'milestone', milestone: { kind: 'activity_completed', activityId: activityId(event.data.activity) } }
    case 'literacy/card': {
      const milestone = milestoneOf(activityId(event.data.activity), event.data.card)
      return milestone === undefined ? undefined : { type: 'milestone', milestone }
    }
    case 'literacy/alert':
      return { type: 'alert', alert: alertOf(event.data) }
    default:
      return undefined
  }
}

function milestoneOf(activityId: string, card: LessonCard): ClassMilestone | undefined {
  switch (card.kind) {
    case 'prediction':
      return { kind: 'prediction_saved', activityId }
    case 'comparison':
      return { kind: 'compared', activityId, newPoints: card.unexpected.length, needsCheck: card.toCheck.length }
    case 'question-refine':
      return { kind: 'question_refined', activityId, conditions: [...card.conditions] }
    case 'verification': {
      const count = (verdict: string): number => card.claims.filter(claim => claim.verdict === verdict).length
      return { kind: 'verdict_recorded', activityId, verdicts: { supported: count('supported'), contradicted: count('wrong'), unverifiable: count('check-source') } }
    }
    case 'criteria-check': {
      const met = card.results.filter(result => result.met).length
      return { kind: 'criteria_checked', activityId, met, unmet: card.results.length - met }
    }
    case 'reflection':
      return { kind: 'reflection_saved', activityId }
    case 'work-division':
    case 'criteria-plan':
      return undefined
  }
}

function alertOf(alert: LessonAlert): ClassAlert {
  switch (alert.kind) {
    case 'risk':
      return { kind: 'risk' }
    case 'repeated-answer':
      return { kind: 'answer_only', count: Number(alert.detail) }
    case 'idle':
      return { kind: 'idle', minutes: Number(alert.detail) }
    case 'help':
      return { kind: 'help' }
  }
}
