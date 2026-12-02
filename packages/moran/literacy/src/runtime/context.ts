/**
 * 수업 진행을 모델에 알리는 runtime context 글. 수업 프리셋의 `lesson-scope` 행이 `ctx.systemPrompt.context()`로
 * 등록하고, 에이전트 루프는 바뀐 글을 `user/message`(source `runtime-context`)로 세션에 남긴다.
 * 글은 projection 상태에서만 만든다(같은 로그 → 같은 글).
 * @module @morancode/literacy/runtime/context
 */

import type { Agent } from '@deepseek-ai/dsh-agent'
import type { LessonCardKind, LessonSessionState, TaskOwner } from './model.ts'
import { LESSON_PLAN_SECTION } from './preset.ts'

/** 모델이 runtime context로 보는 카드 종류. 나머지 카드는 학생의 평가 기록이라 모델에 넣지 않는다. */
export const MODEL_VISIBLE_CARD_KINDS: readonly LessonCardKind[] = ['prediction', 'work-division', 'criteria-plan']

/** runtime context 등록 이름. */
export const LESSON_CONTEXT_NAME = 'literacy:lesson'

/** runtime context 순서(시스템 프롬프트 레지스트리의 작업 폴더 · 샌드박스 다음). */
export const LESSON_CONTEXT_ORDER = 150

/** 계획 모드 안내 runtime context 등록 이름(계획 묶음 안의 `lesson-scope` 행). */
export const LESSON_PLAN_CONTEXT_NAME = 'literacy:plan'

/** 계획 안내 runtime context 순서(수업 진행 다음). */
export const LESSON_PLAN_CONTEXT_ORDER = 160

const OWNER: Readonly<Record<TaskOwner, string>> = { me: 'the student', together: 'together', ai: 'you (AI)' }

/**
 * 수업 진행 글을 만든다.
 * @param state - projection 상태. 수업 대화가 아니면 `null`.
 * @returns 모델에 주는 글. 수업 대화가 아니면 빈 글(아무것도 넣지 않는다).
 */
export function renderLessonContext(state: LessonSessionState | null): string {
  if (state === null) return ''
  const { binding } = state
  const lines = [`Lesson progress: stage ${state.stage + 1} of ${binding.stages.length}, "${binding.stages[state.stage]}".`]
  const activity = state.activity === null ? undefined : binding.activities[state.activity - 1]
  if (activity === undefined) {
    lines.push('The student has not started an activity yet.')
  } else {
    lines.push(`Current activity ${activity.order} of ${binding.activities.length}: "${activity.name}" (${activity.kind}).`)
    lines.push('', 'Teacher instructions for this activity:', activity.prompt)
  }
  for (const item of state.cards) {
    if (item.activity !== state.activity) continue
    switch (item.card.kind) {
      case 'prediction':
        lines.push('', 'The student\'s prediction, written before asking you:', item.card.text)
        break
      case 'work-division':
        lines.push('', 'How the student divided the work:', ...item.card.tasks.map(task => `- ${task.task}: ${OWNER[task.owner]}`))
        break
      case 'criteria-plan':
        lines.push('', 'Completion criteria the student set:', ...item.card.criteria.map(criterion => `- ${criterion}`))
        if (item.card.plan.length > 0) lines.push(`Plan (${item.card.approved ? 'approved' : 'not approved yet'}):`, ...item.card.plan.map(step => `- ${step}`))
        break
      default:
        break
    }
  }
  if (state.hints.length > 0) lines.push('', 'Hints from the teacher, to pass on when they help:', ...state.hints.map(hint => `- ${hint.value.text}`))
  if (state.classControl.paused) {
    lines.push('', 'The teacher has paused AI for the whole class. Do not help with the task; ask the student to look at the teacher.')
  }
  return lines.join('\n')
}

/** 에이전트 하나의 계획 모드 상태를 읽는 서비스(`ctx.planMode`). */
export interface PlanModeReader {
  /**
   * @param agent - 에이전트.
   * @returns 기록된 상태 `active`와, 다음 단계에 적용될 고른 상태 `pending`(없으면 생략).
   */
  get(agent: Agent): { active: boolean; pending?: boolean }
}

/**
 * 계획 모드 안내 runtime context 글.
 * @param agent - 조립하는 에이전트. 진단 조립처럼 에이전트가 없으면 빈 글.
 * @param planMode - 계획 묶음의 계획 모드 서비스.
 * @returns 이번 단계가 계획 모드면(고른 상태가 있으면 그것, 없으면 기록된 상태) `LESSON_PLAN_SECTION`, 아니면 빈 글.
 */
export function renderPlanContext(agent: Agent | undefined, planMode: PlanModeReader): string {
  if (agent === undefined) return ''
  const mode = planMode.get(agent)
  return (mode.pending ?? mode.active) ? LESSON_PLAN_SECTION : ''
}
