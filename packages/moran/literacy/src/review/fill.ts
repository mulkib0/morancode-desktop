/**
 * 검토 화면의 평가 기준 처음 값(채움 규칙). 선생님은 언제든 바꿀 수 있고, 돌려줄 때 고른 값만 서버에 간다.
 *
 * 1. 피드백을 이미 돌려준 제출은 돌려준 수준을 그대로 고른다(`filled: 'feedback'`).
 * 2. `fromRecord` 기준('기록에서 채움')은 서버가 준 `suggestedLevels`를 고른다. 서버 규칙: 그 기준의 영역을 기르는 활동 가운데
 *    끝낸 비율이 전부면 심화, 절반 이상이면 중간, 그 밖은 기초. 끝냈다는 근거는 `activity_completed` 이정표이거나 제출 묶음에
 *    그 활동의 기록(예측 · 질문 비교 · 검증 · 기준 확인)이 있는 것이다.
 * 3. 서버가 수준을 주지 않았으면(그 영역의 활동이 요약에 없는 경우 등) 같은 비율 규칙을 제출 묶음의 기록만으로 센다.
 *    그 영역의 활동도 없으면 고르지 않는다.
 * 4. 기록으로 확인할 수 없는 기준은 고르지 않는다(`null`).
 *
 * 근거(`evidence`)는 `fromRecord` 기준마다 그 영역의 활동과, 제출 묶음에 그 활동의 기록이 있는지를 보인다.
 * @module @morancode/literacy/review/fill
 */

import type { ClassActivitySummary, ClassLevel, ClassSubmissionDetail, SubmissionBundle } from '../classroom/model.ts'
import type { CriterionFill } from './model.ts'

/**
 * 제출 묶음에 기록이 있는 활동 id.
 * @param bundle - 제출 묶음.
 * @returns 활동 id.
 */
export function recordedActivities(bundle: SubmissionBundle): ReadonlySet<string> {
  return new Set([
    ...bundle.predictions.map(item => item.activityId),
    ...bundle.questionComparisons.map(item => item.activityId),
    ...bundle.verifications.map(item => item.activityId),
    ...bundle.criteriaChecks.map(item => item.activityId),
  ])
}

/**
 * 끝낸 비율을 수준으로.
 * @param done - 끝낸 활동 수.
 * @param total - 활동 수(1 이상).
 * @returns 전부 심화 · 절반 이상 중간 · 그 밖 기초.
 */
export function levelOfRatio(done: number, total: number): ClassLevel {
  const ratio = done / total
  return ratio >= 1 ? 'advanced' : ratio >= 0.5 ? 'mid' : 'basic'
}

/**
 * 기준마다 처음 값을 정한다.
 * @param detail - 제출 전체(평가 기준 · 서버 제안 · 피드백).
 * @param activities - 그 버전 요약의 활동. 요약을 찾지 못했으면 빈 목록.
 * @returns rubric 순서의 처음 값.
 */
export function fillCriteria(detail: ClassSubmissionDetail, activities: readonly ClassActivitySummary[]): CriterionFill[] {
  const recorded = recordedActivities(detail.bundle)
  return detail.rubric.map((criterion): CriterionFill => {
    const related = criterion.fromRecord ? activities.filter(activity => activity.domains.includes(criterion.domain)) : []
    const evidence = related.map(activity => ({ activityId: activity.id, title: activity.title, done: recorded.has(activity.id) }))
    const returned = detail.feedback?.levels[criterion.id]
    if (returned !== undefined) return { criterion, level: returned, filled: 'feedback', evidence }
    if (!criterion.fromRecord) return { criterion, level: null, filled: null, evidence }
    const suggested = detail.suggestedLevels[criterion.id]
    if (suggested !== undefined) return { criterion, level: suggested, filled: 'record', evidence }
    if (related.length === 0) return { criterion, level: null, filled: null, evidence }
    return { criterion, level: levelOfRatio(evidence.filter(item => item.done).length, related.length), filled: 'record', evidence }
  })
}
