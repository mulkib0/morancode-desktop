/**
 * 돌아보기 · 선생님께 내기 화면의 순수 함수: 돌아보기 물음 고르기, 창의 확인 줄, 낼 수 있는 때.
 */

import type { LessonSessionState, SubmissionCounts, SubmissionPart } from '@morancode/literacy/types'

/**
 * 돌아보기 물음: 활동 안내 글에서 물음표로 끝나는 줄. 없으면 안내 글 전체가 물음 하나다.
 * @param card - 활동 안내 글(`## 안내`).
 * @param fallback - 안내 글이 비었을 때의 물음(활동 이름).
 * @returns 물음, 하나 이상.
 */
export function reflectionPrompts(card: string, fallback: string): string[] {
  const lines = card.split('\n').map(line => line.replace(/^\s*(?:[-*+]|\d+[.)])\s+/u, '').trim()).filter(line => line !== '')
  const questions = lines.filter(line => /[?？]$/u.test(line))
  if (questions.length > 0) return questions
  const whole = lines.join(' ')
  return [whole === '' ? fallback : whole]
}

/** 창의 확인 줄 하나. */
export interface CheckRow {
  /** 칸. */
  readonly part: SubmissionPart
  /** 수(배운 점은 1). 검증은 주장 수다. */
  readonly count: number
}

/**
 * 낼 것이 있는 칸의 확인 줄, 묶음 순서대로.
 * @param counts - 낼 것 수.
 * @returns 줄. 빈 칸은 빠진다.
 */
export function checkRows(counts: SubmissionCounts): CheckRow[] {
  const rows: CheckRow[] = [
    { part: 'predictions', count: counts.predictions },
    { part: 'questionComparisons', count: counts.questionComparisons },
    { part: 'verifications', count: counts.claims },
    { part: 'criteriaChecks', count: counts.criteriaChecks },
    { part: 'reflection', count: counts.reflection ? 1 : 0 },
  ]
  return rows.filter(row => row.count > 0)
}

/**
 * 선생님께 내기 칸을 보일 때: 마지막 활동을 마쳤다.
 * @param state - 수업 대화 상태.
 * @returns 보이면 `true`.
 */
export function lessonFinished(state: LessonSessionState): boolean {
  return state.activities.length > 0 && state.activities[state.activities.length - 1] === 'done'
}
