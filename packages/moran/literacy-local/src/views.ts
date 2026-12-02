/**
 * 실시간 보기 · 돌아보기 · 미리 채운 수준 집계. moran.school 서버 `lib/literacy/relay.ts`의 `activityMinutes` ·
 * `buildReflection` · `suggestLevels` · `bundleActivityIds`와 같은 규칙이다.
 * @module @morancode/literacy-local/views
 */

import type { ClassAlert, ClassLessonSummary, ClassLevel, ClassMilestone, ReflectionView, SubmissionBundle } from '@morancode/literacy'

/** 단계 사건 한 줄. */
export interface StageRow {
  readonly sessionId: string
  readonly at: string
  readonly activityId: string | null
}

/**
 * 활동별 머문 시간(분)의 중앙값. 같은 대화의 단계 사건을 시각 순으로 놓고 다음 사건까지의 간격을 앞 활동에 준다.
 * 마지막 활동은 끝을 몰라 세지 않고, 한 간격은 60분에서 자른다.
 * @param rows - 단계 사건.
 * @returns 활동 id → 중앙값(소수 첫째 자리) · 학생 수.
 */
export function activityMinutes(rows: readonly StageRow[]): Map<string, { medianMinutes: number; students: number }> {
  const bySession = Map.groupBy(rows, row => row.sessionId)
  const perActivity = new Map<string, number[]>()
  for (const list of bySession.values()) {
    const sorted = list.toSorted((a, b) => Date.parse(a.at) - Date.parse(b.at))
    const totals = new Map<string, number>()
    for (const [index, row] of sorted.entries()) {
      const next = sorted.at(index + 1)
      if (next === undefined || row.activityId === null) continue
      const minutes = Math.min(60, (Date.parse(next.at) - Date.parse(row.at)) / 60_000)
      totals.set(row.activityId, (totals.get(row.activityId) ?? 0) + minutes)
    }
    for (const [activity, minutes] of totals) perActivity.set(activity, [...perActivity.get(activity) ?? [], minutes])
  }
  const result = new Map<string, { medianMinutes: number; students: number }>()
  for (const [activity, values] of perActivity) {
    values.sort((a, b) => a - b)
    const middle = values.slice(Math.floor((values.length - 1) / 2), Math.floor(values.length / 2) + 1)
    const median = middle.reduce((sum, value) => sum + value, 0) / middle.length
    result.set(activity, { medianMinutes: Math.round(median * 10) / 10, students: values.length })
  }
  return result
}

/** 돌아보기 집계의 재료. */
export interface ReflectionInput {
  readonly deploymentId: ReflectionView['deploymentId']
  readonly summary: ClassLessonSummary
  readonly students: number
  readonly started: number
  readonly submitted: number
  readonly stageRows: readonly StageRow[]
  /** 대화별 판정 · 질문 고침 이정표. */
  readonly milestones: readonly { sessionId: string; studentId: string; milestone: ClassMilestone }[]
  /** 제출 묶음(보는 범위가 `submissions`일 때 판정 · 조건을 센다). */
  readonly bundles: readonly { studentId: string; bundle: SubmissionBundle }[]
  readonly alerts: readonly ClassAlert['kind'][]
}

/**
 * 수업 돌아보기 집계. 판정 · 조건은 보는 범위가 `submissions`면 제출 묶음에서, 아니면 이정표에서 센다.
 * 같은 대화 · 같은 활동의 판정 이정표는 마지막 것만 센다.
 * @param input - 재료.
 * @returns 집계.
 */
export function buildReflection(input: ReflectionInput): ReflectionView {
  const minutes = activityMinutes(input.stageRows)
  const source = input.summary.watch === 'submissions' ? 'submissions' : 'milestones'
  const verdicts = { supported: 0, contradicted: 0, unverifiable: 0 }
  const conditionStudents = new Map<string, Set<string>>()
  const addCondition = (condition: string, studentId: string): void => {
    conditionStudents.set(condition, (conditionStudents.get(condition) ?? new Set()).add(studentId))
  }
  if (source === 'milestones') {
    const latest = new Map<string, typeof verdicts>()
    for (const { sessionId, studentId, milestone } of input.milestones) {
      if (milestone.kind === 'verdict_recorded') latest.set(`${sessionId}:${milestone.activityId}`, milestone.verdicts)
      if (milestone.kind === 'question_refined') for (const condition of milestone.conditions) addCondition(condition, studentId)
    }
    for (const v of latest.values()) {
      verdicts.supported += v.supported
      verdicts.contradicted += v.contradicted
      verdicts.unverifiable += v.unverifiable
    }
  } else {
    for (const { studentId, bundle } of input.bundles) {
      for (const verification of bundle.verifications) for (const claim of verification.claims) verdicts[claim.verdict] += 1
      for (const comparison of bundle.questionComparisons) for (const condition of comparison.conditions) addCondition(condition, studentId)
    }
  }
  const alertCounts = new Map<ClassAlert['kind'], number>()
  for (const kind of input.alerts) alertCounts.set(kind, (alertCounts.get(kind) ?? 0) + 1)
  return {
    deploymentId: input.deploymentId,
    students: input.students,
    started: input.started,
    submitted: input.submitted,
    activities: input.summary.activities.map(activity => ({
      activityId: activity.id,
      title: activity.title,
      medianMinutes: minutes.get(activity.id)?.medianMinutes ?? null,
      students: minutes.get(activity.id)?.students ?? 0,
    })),
    verdicts,
    conditions: [...conditionStudents]
      .map(([condition, students]) => ({ condition, students: students.size }))
      .sort((a, b) => b.students - a.students || a.condition.localeCompare(b.condition)),
    alerts: [...alertCounts].map(([kind, count]) => ({ kind, count })),
    source,
  }
}

/**
 * 기록에서 미리 채운 수준. `fromRecord` 기준만, 그 영역을 기르는 활동 가운데 끝낸 비율로 정한다:
 * 전부 → 심화, 절반 이상 → 중간, 그 밖 → 기초. 그 영역 활동이 없으면 채우지 않는다.
 * @param summary - 수업 요약.
 * @param completed - 끝낸 활동 id(`activity_completed` 이정표, 또는 제출 묶음에 기록이 있는 활동).
 * @returns 기준 id → 수준.
 */
export function suggestLevels(summary: ClassLessonSummary, completed: ReadonlySet<string>): Record<string, ClassLevel> {
  const levels: Record<string, ClassLevel> = {}
  for (const criterion of summary.rubric) {
    const related = summary.activities.filter(activity => activity.domains.includes(criterion.domain))
    if (!criterion.fromRecord || related.length === 0) continue
    const ratio = related.filter(activity => completed.has(activity.id)).length / related.length
    levels[criterion.id] = ratio >= 1 ? 'advanced' : ratio >= 0.5 ? 'mid' : 'basic'
  }
  return levels
}

/**
 * 제출 묶음에 기록이 있는 활동.
 * @param bundle - 제출 묶음.
 * @returns 활동 id.
 */
export function bundleActivityIds(bundle: SubmissionBundle): Set<string> {
  const records = [...bundle.predictions, ...bundle.questionComparisons, ...bundle.verifications, ...bundle.criteriaChecks]
  return new Set(records.map(item => item.activityId))
}
