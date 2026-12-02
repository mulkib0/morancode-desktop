/**
 * 학생 성장 지도 계산(시안 `SMAP`: 영역마다 [점수, 이번에 더한 것])과 선생님 피드백 줄. 순수 함수다.
 *
 * 계산 규칙(README "성장 지도" 절):
 * - 낸 수업 하나는 그 수업이 기른 영역(`ClassSubmission.domains`)마다 점수를 더한다.
 * - 더하는 점수는 피드백 수준으로 정한다: 기초 5 · 중간 10 · 심화 15. 수준은 기준별 수준 값(기초 1 · 중간 2 · 심화 3)의 평균을 반올림한 것이고,
 *   기준이 하나도 없는 피드백은 기초로 센다.
 * - 피드백을 아직 받지 않은 제출은 기초 점수(5)를 '이번에 더한 것'으로 따로 센다. 피드백이 오면 그 수준 점수가 바탕 점수로 들어간다.
 * - 영역 점수는 0~100으로 자른다(바탕 + 이번에 더한 것 ≤ 100). 수준 글은 합의 `growthLevel`(34 · 67 경계)이다.
 */

import type { ClassFeedback, ClassLevel, ClassSubmission, DeploymentId, DomainId } from '@morancode/literacy/types'

/** 영역 순서. */
const DOMAIN_ORDER: readonly DomainId[] = ['d1', 'd2', 'd3', 'd4']

/** 피드백 수준마다 더하는 점수. */
export const LEVEL_POINTS: Readonly<Record<ClassLevel, number>> = { basic: 5, mid: 10, advanced: 15 }

/** 피드백을 기다리는 제출이 더하는 점수(기초와 같다). */
export const PENDING_POINTS = LEVEL_POINTS.basic

const LEVEL_VALUE: Readonly<Record<ClassLevel, number>> = { basic: 1, mid: 2, advanced: 3 }
const LEVELS: readonly ClassLevel[] = ['basic', 'mid', 'advanced']

/** 영역 하나의 성장. */
export interface GrowthDomain {
  /** 피드백을 받은 제출로 쌓인 바탕 점수(0~100). */
  readonly score: number
  /** 피드백을 기다리는 제출이 더한 점수. `score + added ≤ 100`. */
  readonly added: number
}

/** 낸 제출 하나: 허브 '오늘 한 수업'이 받은 수업과 배포 id로 맞춘다. */
export interface SubmittedLesson {
  readonly deploymentId: DeploymentId
  /** 낸 때(ISO). */
  readonly submittedAt: string
}

/** 성장 지도 값. */
export interface GrowthView {
  /** 영역별 성장. */
  readonly domains: Readonly<Record<DomainId, GrowthDomain>>
  /** 이번에 더해진 영역(피드백을 기다리는 제출이 기른 영역), 영역 순. */
  readonly added: readonly DomainId[]
  /** 낸 제출, 받은 순서. */
  readonly submitted: readonly SubmittedLesson[]
}

/**
 * 피드백 하나의 수준: 기준별 수준 값의 평균을 반올림한다.
 * @param feedback - 돌려받은 피드백.
 * @returns 수준. 기준이 없으면 기초.
 */
export function feedbackLevel(feedback: ClassFeedback): ClassLevel {
  const values = Object.values(feedback.levels).map(level => LEVEL_VALUE[level])
  if (values.length === 0) return 'basic'
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length
  return LEVELS[Math.round(mean) - 1] as ClassLevel
}

/**
 * 낸 수업들의 성장 지도.
 * @param submissions - 내 제출(`me/submissions`).
 * @returns 성장 지도. 낸 수업이 없으면 `null`.
 */
export function growthOf(submissions: readonly ClassSubmission[]): GrowthView | null {
  if (submissions.length === 0) return null
  const score: Record<DomainId, number> = { d1: 0, d2: 0, d3: 0, d4: 0 }
  const added: Record<DomainId, number> = { d1: 0, d2: 0, d3: 0, d4: 0 }
  for (const submission of submissions) {
    const target = submission.feedback === null ? added : score
    const points = submission.feedback === null ? PENDING_POINTS : LEVEL_POINTS[feedbackLevel(submission.feedback)]
    for (const domain of new Set(submission.domains)) target[domain] += points
  }
  const domains = {} as Record<DomainId, GrowthDomain>
  for (const domain of DOMAIN_ORDER) {
    const base = Math.min(100, score[domain])
    domains[domain] = { score: base, added: Math.min(100 - base, added[domain]) }
  }
  return {
    domains,
    added: DOMAIN_ORDER.filter(domain => domains[domain].added > 0),
    submitted: submissions.map(submission => ({ deploymentId: submission.deploymentId, submittedAt: submission.submittedAt })),
  }
}

/** 선생님 피드백 한 줄의 값. 글은 화면이 사전으로 만든다. */
export interface FeedbackEntry {
  /** 제출 id(목록 key). */
  readonly id: string
  /** 한 줄 피드백. 비었으면 수준만 돌려준 것이다. */
  readonly comment: string
  /** 수업 이름. */
  readonly lesson: string
  /** 피드백 수준. */
  readonly level: ClassLevel
  /** 돌려준 때(ISO). */
  readonly returnedAt: string
  /** 돌려준 선생님 이름. 서버가 주지 않으면 `null`. */
  readonly reviewer: string | null
}

/**
 * 돌려받은 피드백, 최근 것부터.
 * @param submissions - 내 제출.
 * @returns 피드백 줄.
 */
export function feedbackEntries(submissions: readonly ClassSubmission[]): FeedbackEntry[] {
  return submissions
    .flatMap(submission => submission.feedback === null ? [] : [{
      id: submission.id,
      comment: submission.feedback.comment.trim(),
      lesson: submission.lessonTitle,
      level: feedbackLevel(submission.feedback),
      returnedAt: submission.feedback.returnedAt,
      reviewer: submission.feedback.reviewerName ?? null,
    }])
    .sort((left, right) => right.returnedAt.localeCompare(left.returnedAt))
}
