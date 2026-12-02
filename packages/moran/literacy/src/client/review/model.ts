/**
 * 검토 · 돌아보기 화면의 순수 계산: 배포 이름, 다음 검토할 제출, 기록 수, 돌아보기 막대 · 강조 문장.
 */

import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots'
import type { ClassLevel, ClassSubmission, CriterionFill, ReflectionView, ReviewDeployment, SubmissionBundle, SubmissionId } from '@morancode/literacy/types'

/** 이 화면들의 번역 함수. */
export type ReviewT = TranslateNS<'literacyReview'>

/** 수준 세 가지, 낮은 것부터. */
export const LEVELS: readonly ClassLevel[] = ['basic', 'mid', 'advanced']

/** 한 줄 피드백 한도(서버 계약 §7). */
export const COMMENT_MAX = 200

/** 질문 다듬기에서 더하는 조건. 이 밖의 조건 이름은 그대로 보인다. */
const CONDITIONS = ['target', 'length', 'evidence', 'format'] as const

/**
 * 배포 고르기에 보일 이름.
 * @param entry - 배포.
 * @param t - 번역 함수.
 * @returns '수업 · 반' 또는 '수업 · 코드로만'.
 */
export function deploymentLabel(entry: ReviewDeployment, t: ReviewT): string {
  return t('deployment.label', { lesson: entry.lessonTitle, version: entry.deployment.versionLabel, classes: classesLabel(entry, t) })
}

/**
 * 배포의 반 이름.
 * @param entry - 배포.
 * @param t - 번역 함수.
 * @returns 반 이름들 또는 '코드로만'.
 */
export function classesLabel(entry: ReviewDeployment, t: ReviewT): string {
  const classes = entry.deployment.classrooms.map(item => item.name).join(', ')
  return classes === '' ? t('deployment.codeOnly') : classes
}

/**
 * 지금 제출 다음의 검토 전 제출. 목록 끝이면 처음부터 찾는다.
 * @param submissions - 목록.
 * @param current - 지금 제출 id.
 * @returns 다음 제출 id. 없으면 `null`.
 */
export function nextPending(submissions: readonly ClassSubmission[], current: SubmissionId | null): SubmissionId | null {
  const index = submissions.findIndex(item => item.id === current)
  const order = [...submissions.slice(index + 1), ...submissions.slice(0, index + 1)]
  return order.find(item => item.feedback === null && item.id !== current)?.id ?? null
}

/** 제출 묶음의 기록 수. */
export interface RecordCounts {
  /** 예측. */
  readonly predictions: number
  /** 질문 비교. */
  readonly questions: number
  /** 검증한 주장. */
  readonly claims: number
  /** 배운 점이 있는지. */
  readonly reflection: boolean
  /** 대화 메시지. */
  readonly transcript: number
}

/**
 * 제출 묶음의 기록 수를 센다.
 * @param bundle - 제출 묶음.
 * @returns 기록 수.
 */
export function recordCounts(bundle: SubmissionBundle): RecordCounts {
  return {
    predictions: bundle.predictions.length,
    questions: bundle.questionComparisons.length,
    claims: bundle.verifications.reduce((sum, item) => sum + item.claims.length, 0),
    reflection: bundle.reflection.trim() !== '',
    transcript: bundle.transcript.length,
  }
}

/**
 * 기준마다 고른 수준의 처음 값.
 * @param criteria - 기준 처음 값.
 * @returns 기준 id → 수준(고르지 않은 기준은 빠진다).
 */
export function initialLevels(criteria: readonly CriterionFill[]): Record<string, ClassLevel> {
  const levels: Record<string, ClassLevel> = {}
  for (const item of criteria) if (item.level !== null) levels[item.criterion.id] = item.level
  return levels
}

/**
 * 조건 이름.
 * @param condition - 조건 id.
 * @param t - 번역 함수.
 * @returns 화면 글.
 */
export function conditionLabel(condition: string, t: ReviewT): string {
  const known = CONDITIONS.find(item => item === condition)
  return known === undefined ? condition : t(`condition.${known}`)
}

/** 막대 하나. */
export interface Bar {
  /** 이름. */
  readonly label: string
  /** 0~1 너비. */
  readonly ratio: number
  /** 오른쪽 값 글. */
  readonly value: string
}

/**
 * 활동마다 머문 시간 막대. 가장 긴 활동이 꽉 찬다.
 * @param view - 돌아보기.
 * @param t - 번역 함수.
 * @returns 막대(시간 자료가 없는 활동은 '–').
 */
export function timeBars(view: ReflectionView, t: ReviewT): Bar[] {
  const longest = Math.max(1, ...view.activities.map(item => item.medianMinutes ?? 0))
  return view.activities.map(item => ({
    label: item.title,
    ratio: (item.medianMinutes ?? 0) / longest,
    value: item.medianMinutes === null ? '–' : t('reflection.minutes', { minutes: Math.round(item.medianMinutes) }),
  }))
}

/**
 * 더한 조건 막대. 낸 학생 수(없으면 가장 많은 조건)가 꽉 찬다.
 * @param view - 돌아보기.
 * @param t - 번역 함수.
 * @returns 막대.
 */
export function conditionBars(view: ReflectionView, t: ReviewT): Bar[] {
  const full = Math.max(1, view.submitted, ...view.conditions.map(item => item.students))
  return view.conditions.map(item => ({
    label: conditionLabel(item.condition, t),
    ratio: item.students / full,
    value: t('reflection.students', { count: item.students }),
  }))
}

/**
 * 판정 합계.
 * @param view - 돌아보기.
 * @returns 주장 수.
 */
export function verdictTotal(view: ReflectionView): number {
  const { supported, contradicted, unverifiable } = view.verdicts
  return supported + contradicted + unverifiable
}

/**
 * 반 전체 흐름에서 강조할 문장(시안 `.insight`). 자료가 없는 문장은 빠진다.
 * @param view - 돌아보기.
 * @param t - 번역 함수.
 * @returns 문장.
 */
export function insights(view: ReflectionView, t: ReviewT): string[] {
  const lines: string[] = []
  const evidence = view.conditions.find(item => item.condition === 'evidence')?.students ?? 0
  const counted = view.source === 'submissions' ? view.submitted : view.started
  if (counted > 0 && view.conditions.length > 0) lines.push(t('insight.evidence', { total: counted, count: evidence }))
  const slowest = view.activities.reduce<ReflectionView['activities'][number] | null>(
    (best, item) => item.medianMinutes !== null && (best === null || item.medianMinutes > (best.medianMinutes as number)) ? item : best,
    null,
  )
  if (slowest !== null) lines.push(t('insight.slowest', { activity: slowest.title, minutes: Math.round(slowest.medianMinutes as number) }))
  const unverifiable = view.verdicts.unverifiable
  if (unverifiable > 0) lines.push(t('insight.unverifiable', { count: unverifiable }))
  const answerOnly = view.alerts.find(item => item.kind === 'answer_only')?.count ?? 0
  if (answerOnly > 0) lines.push(t('insight.answerOnly', { count: answerOnly }))
  return lines
}
