/**
 * 수업 대화 사건(`literacy/*`)을 접는 projection `literacyLesson`. 상태가 곧 Client view다.
 * 접기는 순수하고, 관계없는 사건에는 같은 상태 참조를 돌려준다. 값의 검증은 사건을 남기는 쪽(`runtime.ts`)이 한다.
 *
 * 크기: 활동 · 단계 수는 수업이 정한다. 카드는 (활동, 종류)마다 마지막 하나만 두고, 이정표 · 알림 · 힌트는
 * 사건 수만큼 자란다(한 수업 대화에서 수십 개 수준).
 * @module @morancode/literacy/runtime/projection
 */

import type { ProjectionDefinition } from '@deepseek-ai/dsh-session-projection'
import type { SessionEvent } from '@deepseek-ai/dsh-session'
import type { ActivityStatus, ClaimVerdict, ComposerLock, LessonBinding, LessonCard, LessonClassControl, LessonMilestone, LessonSessionState } from './model.ts'
import { lessonStateSchema } from './schema.ts'

/** projection 키. */
export const LESSON_PROJECTION_KEY = 'literacyLesson'

/**
 * 묶인 수업의 첫 상태.
 * @param binding - `literacy/lesson-bound` 값.
 * @returns 아무 활동도 시작하지 않은 상태.
 */
export function initialLessonState(binding: LessonBinding): LessonSessionState {
  return withComposerLock({
    binding,
    stage: 0,
    activity: null,
    activities: binding.activities.map((): ActivityStatus => 'pending'),
    cards: [],
    milestones: [],
    alerts: [],
    hints: [],
    classControl: { paused: false, toolGrants: [] },
    composerLock: null,
    teacherView: binding.scope.teacherView,
  })
}

/**
 * 사건 하나를 접는다.
 * @param state - 앞 상태. 수업 대화가 아니면 `null`.
 * @param event - 다음 사건.
 * @returns 다음 상태. 관계없는 사건이면 같은 참조.
 */
export function applyLessonEvent(state: LessonSessionState | null, event: SessionEvent): LessonSessionState | null {
  if (event.type === 'literacy/lesson-bound') return state ?? initialLessonState(event.data)
  if (state === null) return state
  switch (event.type) {
    case 'literacy/activity':
      return event.data.action === 'start' ? startActivity(state, event.data.activity) : completeActivity(state, event.data.activity)
    case 'literacy/stage':
      return { ...state, stage: event.data.stage }
    case 'literacy/card':
      return withComposerLock({
        ...state,
        cards: [
          ...state.cards.filter(item => item.activity !== event.data.activity || item.card.kind !== event.data.card.kind),
          { activity: event.data.activity, time: event.time, card: event.data.card },
        ],
        milestones: [...state.milestones, milestoneOf(event.data.activity, event.time, event.data.card)],
      })
    case 'literacy/alert':
      return { ...state, alerts: [...state.alerts, { time: event.time, value: event.data }] }
    case 'literacy/hint':
      return { ...state, hints: [...state.hints, { time: event.time, value: { text: event.data.text, activity: state.activity } }] }
    case 'literacy/class-control':
      return applyClassControl(state, event.data)
    default:
      return state
  }
}

/** projection 정의. 세션 머리에서는 늘 `null`로 시작하고 `literacy/lesson-bound`가 상태를 연다. */
export const lessonProjectionDefinition = {
  key: LESSON_PROJECTION_KEY,
  stateSchema: lessonStateSchema,
  init: () => null,
  apply: applyLessonEvent,
  wire: { viewSchema: lessonStateSchema, view: state => state, summary: false },
  stateVersion: 1,
} satisfies ProjectionDefinition<typeof LESSON_PROJECTION_KEY, LessonSessionState | null>

function applyClassControl(state: LessonSessionState, control: LessonClassControl): LessonSessionState {
  const { classControl } = state
  switch (control.kind) {
    case 'pause':
    case 'resume':
      return withComposerLock({ ...state, classControl: { ...classControl, paused: control.kind === 'pause' } })
    case 'goto-activity':
      return startActivity(state, control.activity)
    case 'tool-on':
      return classControl.toolGrants.includes(control.tool)
        ? state
        : { ...state, classControl: { ...classControl, toolGrants: [...classControl.toolGrants, control.tool].sort() } }
    case 'tool-off':
      return { ...state, classControl: { ...classControl, toolGrants: classControl.toolGrants.filter(tool => tool !== control.tool) } }
    case 'clear':
      return withComposerLock({ ...state, classControl: { paused: false, toolGrants: [] } })
  }
}

function startActivity(state: LessonSessionState, activity: number): LessonSessionState {
  const bound = state.binding.activities[activity - 1]
  if (bound === undefined) return state
  return withComposerLock({
    ...state,
    activity,
    stage: bound.stage,
    activities: state.activities.map((status, index) => index === activity - 1 && status !== 'done' ? 'active' : status),
  })
}

function completeActivity(state: LessonSessionState, activity: number): LessonSessionState {
  if (state.binding.activities[activity - 1] === undefined) return state
  return { ...state, activities: state.activities.map((status, index) => index === activity - 1 ? 'done' : status) }
}

/**
 * 입력창 잠금을 다시 계산한다: 반 전체 AI 멈춤이 먼저, 그다음 지금 활동(시작 전이면 활동 1)이 '예측 먼저'인데
 * 그 활동의 예측 카드가 없으면 잠근다.
 */
function withComposerLock(state: LessonSessionState): LessonSessionState {
  const lock = composerLockOf(state)
  return lock === state.composerLock ? state : { ...state, composerLock: lock }
}

function composerLockOf(state: LessonSessionState): ComposerLock | null {
  if (state.classControl.paused) return 'class-paused'
  const current = state.activity ?? 1
  const activity = state.binding.activities[current - 1]
  if (activity?.kind !== 'predict-first') return null
  return state.cards.some(item => item.activity === current && item.card.kind === 'prediction') ? null : 'predict-first'
}

function milestoneOf(activity: number, time: number, card: LessonCard): LessonMilestone {
  switch (card.kind) {
    case 'prediction':
      return { kind: 'prediction', time, activity, text: card.text }
    case 'comparison':
      return { kind: 'comparison', time, activity, unexpected: card.unexpected.length, toCheck: card.toCheck.length }
    case 'question-refine':
      return { kind: 'question-refine', time, activity, conditions: card.conditions }
    case 'verification': {
      const counts: Record<ClaimVerdict, number> = { 'supported': 0, 'wrong': 0, 'check-source': 0 }
      for (const claim of card.claims) counts[claim.verdict]++
      return { kind: 'verification', time, activity, counts }
    }
    case 'work-division':
      return { kind: 'work-division', time, activity, tasks: card.tasks.length }
    case 'criteria-plan':
      return { kind: 'criteria-plan', time, activity, criteria: card.criteria.length }
    case 'criteria-check':
      return { kind: 'criteria-check', time, activity, met: card.results.filter(result => result.met).length, total: card.results.length }
    case 'reflection':
      return { kind: 'reflection', time, activity, text: card.answers.map(answer => answer.text).join('\n') }
  }
}
